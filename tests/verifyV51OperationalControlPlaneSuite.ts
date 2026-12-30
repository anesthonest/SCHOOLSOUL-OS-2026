/**
 * SchoolSoul OS — V51 Operational Control Plane, Automation & Pilot Readiness Suite
 * Fully isolated: never touches live data/schoolsoul_db.json or protected tenants.
 */

import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import { createIsolatedTestEnv } from '../server/tests/helpers/isolatedTestEnv';

const PROTECTED_1 = 'school-acceptance-1796468424301';
const PROTECTED_2 = 'demo-tenant-v20';
const LIVE_DB_PATH = path.resolve(process.cwd(), 'data', 'schoolsoul_db.json');

interface CheckResult {
  id: string;
  label: string;
  status: 'PASS' | 'FAIL';
  detail: string;
}

const results: CheckResult[] = [];
function record(id: string, label: string, status: 'PASS' | 'FAIL', detail: string) {
  results.push({ id, label, status, detail });
  console.log(`${status} [${id}] ${label} — ${detail}`);
}

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

async function main() {
  const preHash = sha256File(LIVE_DB_PATH);
  const env = createIsolatedTestEnv({ prefix: 'schoolsoul-v51-' });
  const SEC = 'school-v51-pilot-sec';
  const OTHER = 'school-v51-other-tenant';

  const origEncKey = process.env.BACKUP_ENCRYPTION_KEY;
  const origCommSecret = process.env.COMM_WEBHOOK_SECRET;
  const origStorageEngine = process.env.STORAGE_ENGINE;
  const origDatabaseUrl = process.env.DATABASE_URL;
  const origPaymentsEnabled = process.env.PAYMENTS_ENABLED;

  let server: http.Server | null = null;

  try {
    process.env.PAYMENTS_ENABLED = 'false';
    delete process.env.BACKUP_ENCRYPTION_KEY;
    delete process.env.COMM_WEBHOOK_SECRET;

    const storeMod = await import('../server/db/store');
    const authMod = await import('../server/middleware/authMiddleware');
    const healthMod = await import('../server/routes/health');
    const backupMod = await import('../server/routes/backup');
    const auditMod = await import('../server/routes/audit');
    const v25Mod = await import('../server/routes/v25Operations');
    const workerMod = await import('../server/services/backgroundWorker');
    const storageMod = await import('../server/db/relational/storageEngine');

    // Seed isolated test data (NEVER uses protected IDs)
    storeMod.mutateServerDB((db: any) => {
      db.schoolProfile = { id: SEC, name: 'V51 Pilot Secondary', isConfigured: true };
      db.v17Institutions = [
        { id: SEC, name: 'V51 Pilot Secondary', educationSector: 'SECONDARY', operatingSector: 'SECONDARY', sectorLocked: true, isDemo: true, environment: 'DEMO' },
        { id: OTHER, name: 'V51 Other College', educationSector: 'HIGHER_EDUCATION', operatingSector: 'HIGHER_EDUCATION', sectorLocked: true, isDemo: true, environment: 'DEMO' },
        // Synthetic placeholder records for isolated DR drill verification only (NOT live protected records)
        { id: PROTECTED_1, name: 'Isolated Placeholder 1', educationSector: 'SECONDARY', operatingSector: 'SECONDARY', sectorLocked: true },
        { id: PROTECTED_2, name: 'Isolated Placeholder 2', educationSector: 'SECONDARY', operatingSector: 'SECONDARY', sectorLocked: true },
      ];
      db.users = [
        { id: 'usr-v51-head', schoolId: SEC, username: 'head-v51', fullName: 'V51 Headteacher', role: 'Headteacher', active: true },
        { id: 'usr-v51-bursar', schoolId: SEC, username: 'bursar-v51', fullName: 'V51 Bursar', role: 'Bursar', active: true },
        { id: 'usr-v51-parent', schoolId: SEC, username: 'parent-v51', fullName: 'V51 Parent', role: 'Parent', active: true },
        { id: 'usr-v51-other', schoolId: OTHER, username: 'head-other-v51', fullName: 'Other Head', role: 'Headteacher', active: true },
      ];
      db.students = [
        { id: 'stu-v51-1', schoolId: SEC, firstName: 'Grace', lastName: 'Namukasa', fullName: 'Grace Namukasa', updatedAt: '2026-12-20T12:00:00.000Z', status: 'ACTIVE' },
        { id: 'stu-v51-2', schoolId: SEC, firstName: 'Samuel', lastName: 'Kato', fullName: 'Samuel Kato', updatedAt: '2026-12-10T08:00:00.000Z', status: 'ACTIVE' },
      ];
      db.auditLogs = [];
      db.backgroundJobs = [];
      db.backupHistory = [];
      db.backupFailureAlerts = [];
      db.communicationPreferences = [
        { schoolId: SEC, contact: '+256772999888', optOut: true, blockedChannels: ['SMS'] },
      ];
      db.communicationMessages = [
        {
          id: 'comm-v51-1',
          schoolId: SEC,
          channel: 'SMS',
          providerName: 'SMS_PROVIDER',
          providerStatus: 'ACTIVE',
          deliveryStatus: 'QUEUED',
          recipientContact: '+256772111222',
          messageBody: 'SENSITIVE_SECRET_BODY_DO_NOT_LOG',
          createdAt: new Date().toISOString(),
        },
      ];
      db.marketOrders = [{ id: 'mkt-ord-v51', schoolId: SEC, totalAmount: 45000, status: 'PENDING', ledgerScope: 'SCHOOL_MARKET' }];
      db.billingInvoices = [{ id: 'saas-inv-v51', schoolId: SEC, amount: 250000, status: 'PENDING', ledgerScope: 'SAAS_SUBSCRIPTION' }];
      db.paymentRecords = [
        { id: 'pay-fee-1', schoolId: SEC, amount: 500000, ledgerScope: 'SCHOOL_FEES', status: 'COMPLETED', merchantReference: 'REF-FEE-1', createdAt: new Date().toISOString() },
        { id: 'pay-mkt-1', schoolId: SEC, amount: 45000, ledgerScope: 'SCHOOL_MARKET', marketOrderId: 'mkt-ord-v51', status: 'COMPLETED', merchantReference: 'REF-MKT-1', createdAt: new Date().toISOString() },
        { id: 'pay-saas-1', schoolId: SEC, amount: 250000, ledgerScope: 'SAAS_SUBSCRIPTION', subscriptionId: 'saas-inv-v51', status: 'PENDING', merchantReference: 'REF-DUP-1', createdAt: new Date(Date.now() - 30 * 3600 * 1000).toISOString() },
        { id: 'pay-exc-1', schoolId: SEC, amount: 120000, status: 'COMPLETED', merchantReference: 'REF-DUP-1', createdAt: new Date().toISOString() }, // missing scope + duplicate ref
      ];
      db.syncQueue = [
        { id: 'sync-older', collection: 'students', recordId: 'stu-v51-1', clientUpdatedAt: '2026-12-19T12:00:00.000Z', status: 'PENDING' },
        { id: 'sync-newer', collection: 'students', recordId: 'stu-v51-2', clientUpdatedAt: '2026-12-25T12:00:00.000Z', status: 'PENDING' },
      ];
    });

    const app = express();
    app.use(
      express.json({
        limit: '25mb',
        verify: (req: any, _res, buf) => {
          req.rawBody = buf.toString('utf8');
        },
      })
    );
    app.use(authMod.authenticateJWT);
    app.use('/api', healthMod.default);
    app.use('/api/backup', backupMod.default);
    app.use('/api/audit', auditMod.default);
    app.use('/api/v25', v25Mod.default);

    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as any;
    const base = `http://127.0.0.1:${addr.port}`;

    const headToken = authMod.generateJWT({ id: 'usr-v51-head', schoolId: SEC, username: 'head-v51', role: 'Headteacher' });
    const bursarToken = authMod.generateJWT({ id: 'usr-v51-bursar', schoolId: SEC, username: 'bursar-v51', role: 'Bursar' });
    const parentToken = authMod.generateJWT({ id: 'usr-v51-parent', schoolId: SEC, username: 'parent-v51', role: 'Parent' });
    const otherToken = authMod.generateJWT({ id: 'usr-v51-other', schoolId: OTHER, username: 'head-other-v51', role: 'Headteacher' });

    async function req(urlPath: string, opts: { method?: string; token?: string; body?: any; headers?: Record<string, string> } = {}) {
      const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
      if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
      const rawBody = opts.body !== undefined ? (typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body)) : undefined;
      const res = await fetch(`${base}${urlPath}`, { method: opts.method || 'GET', headers, body: rawBody });
      const text = await res.text();
      let data: any = null;
      try { data = JSON.parse(text); } catch { data = text; }
      return { status: res.status, data, rawText: text };
    }

    // V51-01: Operational Control Plane RBAC, standardized states, zero secret leaks
    const cpUnauth = await req('/api/health/control-plane');
    const cpParent = await req('/api/health/control-plane', { token: parentToken });
    const cpHead = await req('/api/health/control-plane', { token: headToken });
    const cpBursar = await req('/api/health/control-plane', { token: bursarToken });
    const allowedStates = new Set(['ACTIVE', 'HEALTHY', 'DEGRADED', 'NOT_CONFIGURED', 'BLOCKED', 'FAILED', 'UNKNOWN']);
    const comps = cpHead.data?.components || {};
    const allStatesValid = ['database', 'backup', 'objectStorage', 'malwareScanner', 'payments', 'communications', 'ai', 'backgroundJobs', 'runtime']
      .every((k) => allowedStates.has(comps[k]?.state));
    const secretLeaked = /BACKUP_ENCRYPTION_KEY|COMM_WEBHOOK_SECRET|passwordHash/i.test(cpHead.rawText);
    if (
      cpUnauth.status === 401 &&
      cpParent.status === 403 &&
      cpHead.status === 200 &&
      cpBursar.status === 200 &&
      allStatesValid &&
      !secretLeaked &&
      comps.backup?.automatedCloudBackupActive === false &&
      comps.payments?.state === 'BLOCKED'
    ) {
      record('V51-01', 'Control plane RBAC, standardized states & secret safety', 'PASS',
        `unauth=401, parent=403, head/bursar=200, overall=${cpHead.data.overallState}, backup=${comps.backup.state}, payments=${comps.payments.state}`);
    } else {
      record('V51-01', 'Control plane RBAC, standardized states & secret safety', 'FAIL',
        `statuses=${cpUnauth.status}/${cpParent.status}/${cpHead.status}/${cpBursar.status}, valid=${allStatesValid}, leak=${secretLeaked}`);
    }

    // V51-02: Background job durability, idempotency & overlap lock
    let releaseLock!: () => void;
    const lockGate = new Promise<void>((r) => { releaseLock = r; });
    workerMod.backgroundWorker.registerCustomHandler('slow_lock_test', async () => {
      await lockGate;
      return { status: 'COMPLETED', summary: 'Slow lock test finished.' };
    });
    const slowP = workerMod.backgroundWorker.executeJob('CUSTOM', {
      schoolId: SEC,
      idempotencyKey: 'idem-v51-lock',
      payload: { handlerName: 'slow_lock_test' },
    });
    await new Promise((r) => setTimeout(r, 30));
    const overlapRes = await workerMod.backgroundWorker.executeJob('CUSTOM', {
      schoolId: SEC,
      payload: { handlerName: 'slow_lock_test' },
    });
    releaseLock();
    const slowRes = await slowP;
    const dupRes = await workerMod.backgroundWorker.executeJob('CUSTOM', {
      schoolId: SEC,
      idempotencyKey: 'idem-v51-lock',
      payload: { handlerName: 'slow_lock_test' },
    });
    workerMod.backgroundWorker.unregisterCustomHandler('slow_lock_test');
    if (
      slowRes.accepted &&
      slowRes.job.status === 'COMPLETED' &&
      overlapRes.locked === true &&
      overlapRes.job.failureClass === 'CONCURRENCY_CONFLICT' &&
      dupRes.duplicate === true &&
      dupRes.accepted === false
    ) {
      record('V51-02', 'Job durability, overlap lock & idempotency dedup', 'PASS',
        `slow=${slowRes.job.status}, overlap=${overlapRes.job.failureClass}, duplicate=${dupRes.duplicate}`);
    } else {
      record('V51-02', 'Job durability, overlap lock & idempotency dedup', 'FAIL',
        JSON.stringify({ slow: slowRes.job.status, locked: overlapRes.locked, dup: dupRes.duplicate }));
    }

    // V51-03: Bounded retries, DEAD_LETTER transition & tenant isolation
    let failAttempts = 0;
    workerMod.backgroundWorker.registerCustomHandler('flaky_job', async (ctx) => {
      failAttempts++;
      if (ctx.attempt < 3) {
        return { status: 'FAILED', failureClass: 'TRANSIENT_ERROR', retryable: true, summary: 'Simulated transient error' };
      }
      return { status: 'COMPLETED', summary: 'Recovered on attempt 3' };
    });
    const flaky1 = await workerMod.backgroundWorker.executeJob('CUSTOM', {
      schoolId: SEC,
      maxAttempts: 2,
      payload: { handlerName: 'flaky_job' },
    });
    const crossTenantRetry = await req(`/api/health/jobs/${flaky1.job.jobId}/retry`, { method: 'POST', token: otherToken });
    const retryToDead = await req(`/api/health/jobs/${flaky1.job.jobId}/retry`, { method: 'POST', token: headToken });
    const retryBlocked = await req(`/api/health/jobs/${flaky1.job.jobId}/retry`, { method: 'POST', token: headToken });
    const manualOverride = await req(`/api/health/jobs/${flaky1.job.jobId}/retry`, {
      method: 'POST',
      token: headToken,
      body: { forceManualOverride: true },
    });
    workerMod.backgroundWorker.unregisterCustomHandler('flaky_job');
    if (
      flaky1.job.status === 'RETRY_PENDING' &&
      crossTenantRetry.status === 404 &&
      retryToDead.data?.job?.status === 'DEAD_LETTER' &&
      retryBlocked.status === 409 &&
      manualOverride.status === 200 &&
      manualOverride.data?.job?.status === 'COMPLETED'
    ) {
      record('V51-03', 'Bounded retries, DEAD_LETTER queue & tenant isolation', 'PASS',
        `first=${flaky1.job.status}, crossTenant=404, exhausted=DEAD_LETTER, blocked=409, override=COMPLETED`);
    } else {
      record('V51-03', 'Bounded retries, DEAD_LETTER queue & tenant isolation', 'FAIL',
        JSON.stringify({ first: flaky1.job.status, cross: crossTenantRetry.status, dead: retryToDead.data?.job?.status, blocked: retryBlocked.status, ov: manualOverride.data?.job?.status }));
    }

    // V51-04: Conflict-safe offline sync reconcile
    const syncRes = await req('/api/health/jobs/trigger', {
      method: 'POST',
      token: headToken,
      body: { jobType: 'OFFLINE_SYNC_RECONCILE' },
    });
    const dbAfterSync: any = storeMod.readServerDB();
    const olderItem = dbAfterSync.syncQueue.find((s: any) => s.id === 'sync-older');
    const newerItem = dbAfterSync.syncQueue.find((s: any) => s.id === 'sync-newer');
    if (
      syncRes.status === 201 &&
      olderItem?.status === 'CONFLICT_REVIEW' &&
      newerItem?.status === 'PROCESSED' &&
      (dbAfterSync.conflictRecords || []).length >= 1
    ) {
      record('V51-04', 'Conflict-safe offline sync queue processing', 'PASS',
        `older=CONFLICT_REVIEW, newer=PROCESSED, conflicts=${dbAfterSync.conflictRecords.length}`);
    } else {
      record('V51-04', 'Conflict-safe offline sync queue processing', 'FAIL',
        JSON.stringify({ older: olderItem?.status, newer: newerItem?.status, conflicts: (dbAfterSync.conflictRecords || []).length }));
    }

    // V51-05: Automated backup scheduler fail-closed & encrypted execution
    const bkNoKey = await req('/api/health/jobs/trigger', {
      method: 'POST',
      token: headToken,
      body: { jobType: 'SCHEDULED_BACKUP', force: true },
    });
    const dbAfterNoKey: any = storeMod.readServerDB();
    const encKey = 'v51-test-backup-encryption-key-material-64chars-ok-1234567890';
    process.env.BACKUP_ENCRYPTION_KEY = encKey;
    const bkWithKey = await req('/api/health/jobs/trigger', {
      method: 'POST',
      token: headToken,
      body: { jobType: 'SCHEDULED_BACKUP', force: true },
    });
    if (
      bkNoKey.data?.job?.status === 'SKIPPED_NOT_CONFIGURED' &&
      bkNoKey.data?.job?.failureClass === 'ENCRYPTION_KEY_MISSING' &&
      (dbAfterNoKey.backupFailureAlerts || []).length >= 1 &&
      bkWithKey.data?.job?.status === 'COMPLETED' &&
      bkWithKey.data?.job?.metadata?.storageTier === 'LOCAL_ONLY' &&
      bkWithKey.data?.job?.metadata?.restoreTested === false &&
      bkWithKey.data?.job?.metadata?.deletedAnyBackup === false
    ) {
      record('V51-05', 'Scheduled backup fail-closed & AES-256-GCM execution', 'PASS',
        `noKey=SKIPPED_NOT_CONFIGURED, withKey=COMPLETED (LOCAL_ONLY, restoreTested=false, deletedAnyBackup=false)`);
    } else {
      record('V51-05', 'Scheduled backup fail-closed & AES-256-GCM execution', 'FAIL',
        JSON.stringify({ noKey: bkNoKey.data?.job, withKey: bkWithKey.data?.job }));
    }

    // V51-06: Isolated restore drill lifecycle stages
    const encCreate = await req('/api/backup/encrypted-create', { method: 'POST', token: headToken, body: {} });
    const drillRes = await req('/api/backup/drill-isolated', {
      method: 'POST',
      token: headToken,
      body: { envelope: encCreate.data?.envelope, expectedCounts: { students: 2 } },
    });
    if (
      encCreate.status === 201 &&
      drillRes.status === 200 &&
      drillRes.data?.lifecycleStage === 'INDEPENDENTLY_VALIDATED' &&
      drillRes.data?.stages?.prepared === true &&
      drillRes.data?.stages?.attempted === true &&
      drillRes.data?.stages?.completed === true &&
      drillRes.data?.stages?.independentlyValidated === true &&
      drillRes.data?.drill?.isolatedAuditChainIntact === true &&
      drillRes.data?.liveDatabaseUntouched === true
    ) {
      record('V51-06', 'Isolated restore drill lifecycle stages & audit check', 'PASS',
        `stage=${drillRes.data.lifecycleStage}, auditChainIntact=true, liveUntouched=true`);
    } else {
      record('V51-06', 'Isolated restore drill lifecycle stages & audit check', 'FAIL',
        JSON.stringify({ create: encCreate.status, drill: drillRes.status, data: drillRes.data }));
    }

    // V51-07: Communication callback HMAC, dedup, lifecycle guard & opt-out preference
    const cbNoSecret = await req('/api/v25/communications/callback/SMS', {
      method: 'POST',
      body: { messageId: 'comm-v51-1', status: 'SUBMITTED' },
    });
    const commSecret = 'v51-comm-webhook-secret-minimum-32-chars-ok';
    process.env.COMM_WEBHOOK_SECRET = commSecret;
    const sign = (bodyObj: any) =>
      crypto.createHmac('sha256', commSecret).update(JSON.stringify(bodyObj)).digest('hex');

    const cbBadSig = await req('/api/v25/communications/callback/SMS', {
      method: 'POST',
      headers: { 'x-schoolsoul-signature': 'deadbeef' },
      body: { messageId: 'comm-v51-1', status: 'SUBMITTED' },
    });
    const pSub = { messageId: 'comm-v51-1', eventId: 'evt-1', status: 'SUBMITTED', providerMessageId: 'prov-99' };
    const cbSub = await req('/api/v25/communications/callback/SMS', {
      method: 'POST',
      headers: { 'x-schoolsoul-signature': sign(pSub) },
      body: pSub,
    });
    const pDel = { messageId: 'comm-v51-1', eventId: 'evt-2', status: 'DELIVERED' };
    const cbDel = await req('/api/v25/communications/callback/SMS', {
      method: 'POST',
      headers: { 'x-schoolsoul-signature': sign(pDel) },
      body: pDel,
    });
    const cbDup = await req('/api/v25/communications/callback/SMS', {
      method: 'POST',
      headers: { 'x-schoolsoul-signature': sign(pDel) },
      body: pDel,
    });
    const pReg = { messageId: 'comm-v51-1', eventId: 'evt-3', status: 'QUEUED' };
    const cbReg = await req('/api/v25/communications/callback/SMS', {
      method: 'POST',
      headers: { 'x-schoolsoul-signature': sign(pReg) },
      body: pReg,
    });
    const optOutSend = await req('/api/v25/communications/send', {
      method: 'POST',
      token: headToken,
      body: { channel: 'SMS', recipientContact: '+256772999888', messageBody: 'Should be blocked' },
    });
    const dbAfterComm: any = storeMod.readServerDB();
    const leakedBody = (dbAfterComm.auditLogs || []).some((a: any) =>
      String(a.details || '').includes('SENSITIVE_SECRET_BODY_DO_NOT_LOG')
    );
    if (
      cbNoSecret.status === 503 &&
      cbBadSig.status === 401 &&
      cbSub.data?.deliveryStatus === 'SUBMITTED' &&
      cbDel.data?.deliveryStatus === 'DELIVERED' &&
      cbDup.data?.isDuplicate === true &&
      cbReg.data?.transitioned === false &&
      cbReg.data?.deliveryStatus === 'DELIVERED' &&
      optOutSend.status === 403 &&
      optOutSend.data?.code === 'RECIPIENT_OPTED_OUT' &&
      !leakedBody
    ) {
      record('V51-07', 'Comms HMAC callback, dedup, lifecycle & opt-out guard', 'PASS',
        `noSecret=503, badSig=401, QUEUED->SUBMITTED->DELIVERED, dup=true, regBlocked=true, optOut=403, bodyLogged=false`);
    } else {
      record('V51-07', 'Comms HMAC callback, dedup, lifecycle & opt-out guard', 'FAIL',
        JSON.stringify({ noSecret: cbNoSecret.status, badSig: cbBadSig.status, sub: cbSub.data, del: cbDel.data, dup: cbDup.data, reg: cbReg.data, optOut: optOutSend.status, leakedBody }));
    }

    // V51-08: Concurrent audit-chain writes (10 parallel POST /api/audit)
    const parallelWrites = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        req('/api/audit', {
          method: 'POST',
          token: headToken,
          body: { action: `CONCURRENT_TEST_${idx}`, details: `Parallel entry ${idx} secret=supersecret123` },
        })
      )
    );
    const all200 = parallelWrites.every((r) => r.status === 200 && r.data?.log?.entryHash);
    const verifyChain = await req('/api/audit/verify-chain', { token: headToken });
    const dbAfterAudit: any = storeMod.readServerDB();
    const foundConcurrent = (dbAfterAudit.auditLogs || []).filter((l: any) =>
      String(l.action || '').startsWith('CONCURRENT_TEST_')
    );
    const redactedOk = foundConcurrent.every((l: any) => !String(l.details || '').includes('supersecret123'));
    if (
      all200 &&
      foundConcurrent.length === 10 &&
      redactedOk &&
      verifyChain.status === 200 &&
      verifyChain.data?.chainIntact === true &&
      verifyChain.data?.sequentialLinksVerified >= 9 &&
      (verifyChain.data?.brokenLinks || []).length === 0
    ) {
      record('V51-08', 'Concurrent audit-chain mutex & sequential prevHash integrity', 'PASS',
        `writes=10/10, chained=${verifyChain.data.chainedEntriesChecked}, links=${verifyChain.data.sequentialLinksVerified}, intact=true, redacted=true`);
    } else {
      record('V51-08', 'Concurrent audit-chain mutex & sequential prevHash integrity', 'FAIL',
        JSON.stringify({ all200, count: foundConcurrent.length, redactedOk, verify: verifyChain.data }));
    }

    // V51-09: Payment ops monitoring & strict 3-ledger classification in control plane
    const cpFinal = await req('/api/health/control-plane', { token: bursarToken });
    const pm = cpFinal.data?.components?.payments?.metrics;
    if (
      pm &&
      pm.paymentsEnabled === false &&
      pm.byLedger?.SCHOOL_FEES === 1 &&
      pm.byLedger?.SCHOOL_MARKET === 1 &&
      pm.byLedger?.SAAS_SUBSCRIPTION === 1 &&
      pm.byLedger?.UNCLASSIFIED_EXCEPTION === 1 &&
      pm.manualReviewQueueCount === 1 &&
      pm.duplicateRefCount === 1 &&
      pm.delayedPendingCount === 1
    ) {
      record('V51-09', 'Control plane 3-ledger payment ops & exception queues', 'PASS',
        `FEES=1, MKT=1, SAAS=1, UNCLASSIFIED=1, manualReview=1, dupRef=1, delayed=1, enabled=false`);
    } else {
      record('V51-09', 'Control plane 3-ledger payment ops & exception queues', 'FAIL', JSON.stringify(pm));
    }

    // V51-10: PostgreSQL fail-closed + live protected tenants + live DB SHA-256 unchanged
    process.env.STORAGE_ENGINE = 'postgres';
    delete process.env.DATABASE_URL;
    const pgCfg = storageMod.getStorageControlConfig();
    const pgDec = storageMod.resolveStorageDecision(pgCfg);
    let pgThrew = false;
    try {
      await storageMod.verifyRequiredPostgresOrThrow();
    } catch {
      pgThrew = true;
    }

    const liveRaw = JSON.parse(fs.readFileSync(LIVE_DB_PATH, 'utf-8'));
    const p1 = (liveRaw.v17Institutions || []).find((i: any) => i.id === PROTECTED_1);
    const p2 = (liveRaw.v17Institutions || []).find((i: any) => i.id === PROTECTED_2);
    const protectedOk =
      Boolean(p1 && p1.operatingSector === 'SECONDARY' && p1.educationSector === 'SECONDARY' && p1.sectorLocked === true) &&
      Boolean(p2 && p2.operatingSector === 'SECONDARY' && p2.educationSector === 'SECONDARY' && p2.sectorLocked === true);
    const postHash = sha256File(LIVE_DB_PATH);

    if (
      pgDec.activeEngine === 'POSTGRES_UNAVAILABLE_FAIL_CLOSED' &&
      pgDec.allowJsonFallback === false &&
      pgThrew &&
      protectedOk &&
      postHash === preHash
    ) {
      record('V51-10', 'PG fail-closed, protected tenants & live DB SHA-256', 'PASS',
        `pgFailClosed=true, protectedBothSecondaryLocked=true, sha256=${postHash.slice(0, 16)}...`);
    } else {
      record('V51-10', 'PG fail-closed, protected tenants & live DB SHA-256', 'FAIL',
        JSON.stringify({ pgDec, pgThrew, protectedOk, hashMatch: postHash === preHash }));
    }
  } finally {
    if (server) {
      await new Promise<void>((r) => server!.close(() => r()));
    }
    if (origEncKey === undefined) delete process.env.BACKUP_ENCRYPTION_KEY; else process.env.BACKUP_ENCRYPTION_KEY = origEncKey;
    if (origCommSecret === undefined) delete process.env.COMM_WEBHOOK_SECRET; else process.env.COMM_WEBHOOK_SECRET = origCommSecret;
    if (origStorageEngine === undefined) delete process.env.STORAGE_ENGINE; else process.env.STORAGE_ENGINE = origStorageEngine;
    if (origDatabaseUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = origDatabaseUrl;
    if (origPaymentsEnabled === undefined) delete process.env.PAYMENTS_ENABLED; else process.env.PAYMENTS_ENABLED = origPaymentsEnabled;
    env.cleanup();
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nV51 Summary: ${passed}/${results.length} PASS, ${failed} FAIL`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('V51 suite fatal error:', err);
  process.exit(1);
});
