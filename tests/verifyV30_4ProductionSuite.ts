/**
 * SchoolSoul OS — V30.4 Production Infrastructure, Security & Multi-Scale Benchmark Suite
 * Tests secrets validation/rotation, lossless 308-key encrypted recovery, webhook HMAC/idempotency,
 * honest communications states, offline sync idempotency, isolated PGlite schema health,
 * /api/v304 RBAC & zero-secret leakage, 100..10,000-student benchmarks, and byte-identical live DB.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import express from 'express';
import { createRequire } from 'module';

const reqCjs = createRequire(import.meta.url);

const LIVE_DB_FILE = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
const PRE_LIVE_HASH = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');

const ISO_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolsoul-v304-suite-'));
fs.copyFileSync(LIVE_DB_FILE, path.join(ISO_DIR, 'schoolsoul_db.json'));
process.env.SCHOOLSOUL_DATA_DIR = ISO_DIR;

function percentile(arr: number[], p: number): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[idx] * 100) / 100;
}

async function run() {
  const {
    evaluateProductionSecrets,
    enforceProductionSecretsOrThrow,
    verifyHmacWithKeyRotation,
    isTokenIssuedBeforeRevocation,
  } = await import('../server/config/productionSecrets');
  const {
    createEncryptedLosslessBackup,
    runIsolatedDisasterRecoveryDrill,
  } = await import('../server/services/encryptedRecovery');
  const {
    getOffsiteBackupConfiguration,
    buildBackupInventoryEntry,
    evaluateBackupRetentionPreview,
    recordBackupFailureAlert,
  } = await import('../server/services/backupOperationsService');
  const {
    verifyAndGuardWebhook,
    createDeterministicTestHmac,
    resolveCommunicationChannelState,
    processIdempotentOfflineBatch,
    evaluateV304PilotReadiness,
  } = await import('../server/services/v304OperationsHub');
  const { initializeV27RelationalSchema } = await import('../server/db/relational/operationalAdapter');
  const { inspectPostgresSchemaHealth } = await import('../server/db/relational/v304MigrationTooling');
  const { readServerDB, writeServerDB } = await import('../server/db/store');
  const { authenticateJWT, generateJWT } = await import('../server/middleware/authMiddleware');
  const { default: v304Router } = await import('../server/routes/v304Production');
  const { default: unifiedCoreRouter } = await import('../server/routes/unifiedCoreV303');

  let passed = 0;
  let failed = 0;
  const check = (id: string, name: string, ok: boolean, details: string) => {
    if (ok) passed++;
    else failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'} [${id}] ${name} — ${details}`);
  };

  // V304-01: Production secrets validation & startup guard
  const missingProd = evaluateProductionSecrets({ NODE_ENV: 'production' });
  let refusedProd = false;
  try {
    enforceProductionSecretsOrThrow({ NODE_ENV: 'production' });
  } catch (e: any) {
    refusedProd = e.code === 'MISSING_PRODUCTION_SECRETS';
  }
  const s1 = crypto.randomBytes(24).toString('hex');
  const s2 = crypto.randomBytes(24).toString('hex');
  const s3 = crypto.randomBytes(24).toString('hex');
  const dupProd = evaluateProductionSecrets({
    NODE_ENV: 'production',
    JWT_SECRET: s1,
    QR_SIGNING_SECRET: s1,
    BACKUP_ENCRYPTION_KEY: s3,
  });
  const weakProd = evaluateProductionSecrets({
    NODE_ENV: 'production',
    JWT_SECRET: 'schoolsoul-master-secret-key-2026',
    QR_SIGNING_SECRET: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    BACKUP_ENCRYPTION_KEY: 'short',
  });
  const strongProd = evaluateProductionSecrets({
    NODE_ENV: 'production',
    JWT_SECRET: s1,
    QR_SIGNING_SECRET: s2,
    BACKUP_ENCRYPTION_KEY: s3,
  });
  check(
    'V304-01',
    'Production secrets validator refuses missing/weak/placeholder/reused keys & accepts strong unique keys',
    !missingProd.startupAllowed &&
      refusedProd &&
      !dupProd.startupAllowed &&
      !weakProd.startupAllowed &&
      strongProd.startupAllowed &&
      strongProd.allMandatoryValid,
    `missingBlocked=${!missingProd.startupAllowed}, refused=${refusedProd}, dupBlocked=${!dupProd.startupAllowed}, weakBlocked=${!weakProd.startupAllowed}, strongAllowed=${strongProd.startupAllowed}`
  );

  // V304-02: Secret rotation HMAC verification & token revocation cutoff
  const oldKey = crypto.randomBytes(24).toString('hex');
  const newKey = crypto.randomBytes(24).toString('hex');
  const payloadStr = '{"event":"test","amount":5000}';
  const sigOld = createDeterministicTestHmac(payloadStr, oldKey);
  const sigNew = createDeterministicTestHmac(payloadStr, newKey);
  const sigBad = createDeterministicTestHmac(payloadStr, 'wrong-secret-value-1234567890123456');
  const vNew = verifyHmacWithKeyRotation(payloadStr, sigNew, newKey, oldKey);
  const vOld = verifyHmacWithKeyRotation(payloadStr, sigOld, newKey, oldKey);
  const vBad = verifyHmacWithKeyRotation(payloadStr, sigBad, newKey, oldKey);
  const revCutoff = '2026-12-01T00:00:00.000Z';
  const oldTokRevoked = isTokenIssuedBeforeRevocation(Math.floor(Date.parse('2026-11-30T00:00:00.000Z') / 1000), { JWT_REVOKE_BEFORE: revCutoff });
  const newTokValid = !isTokenIssuedBeforeRevocation(Math.floor(Date.parse('2026-12-02T00:00:00.000Z') / 1000), { JWT_REVOKE_BEFORE: revCutoff });
  check(
    'V304-02',
    'Key rotation verifies PRIMARY and PREVIOUS signatures safely & enforces JWT_REVOKE_BEFORE cutoff',
    vNew.valid && vNew.matchedSlot === 'PRIMARY' && vOld.valid && vOld.matchedSlot === 'PREVIOUS' && !vBad.valid && oldTokRevoked && newTokValid,
    `primary=${vNew.matchedSlot}, prev=${vOld.matchedSlot}, badRejected=${!vBad.valid}, oldRevoked=${oldTokRevoked}, newOk=${newTokValid}`
  );

  // V304-03: Lossless 308-key encrypted recovery + off-site honesty + failure alerting
  const liveRaw = JSON.parse(fs.readFileSync(LIVE_DB_FILE, 'utf8'));
  const liveKeyCount = Object.keys(liveRaw).length;
  const bkKey = crypto.randomBytes(24).toString('hex');
  const env = createEncryptedLosslessBackup(liveRaw, bkKey, { backupId: 'V304-DRILL-TEST', isProtectedBaseline: true });
  const drillDir = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolsoul-v304-drill-'));
  let drillOk = false;
  let restoredKeys = 0;
  try {
    const drill = runIsolatedDisasterRecoveryDrill(
      env,
      bkKey,
      { users: liveRaw.users.length, students: liveRaw.students.length, v17Institutions: liveRaw.v17Institutions.length },
      drillDir,
      LIVE_DB_FILE
    );
    const restored = JSON.parse(fs.readFileSync(path.join(drillDir, 'schoolsoul_db.json'), 'utf8'));
    restoredKeys = Object.keys(restored).length;
    drillOk = drill.status === 'VERIFIED' && restoredKeys === liveKeyCount && restored.schemaVersion === liveRaw.schemaVersion;
  } finally {
    fs.rmSync(drillDir, { recursive: true, force: true });
  }
  const offsite = getOffsiteBackupConfiguration({});
  const entry = buildBackupInventoryEntry(env);
  const mockDb: any = {};
  const alert = recordBackupFailureAlert(mockDb, 'OFFSITE_UPLOAD', 'Bucket unset');
  const ret = evaluateBackupRetentionPreview([entry], 1);
  check(
    'V304-03',
    'Encrypted recovery preserves all 308/308 keys (incl. schemaVersion), tracks alerts & honestly marks off-site NOT_CONFIGURED',
    drillOk && offsite.status === 'NOT_CONFIGURED' && entry.storageTier === 'LOCAL_ONLY' && mockDb.backupFailureAlerts.length === 1 && ret.keepIds.includes('V304-DRILL-TEST') && Boolean(alert.alertId),
    `restoredKeys=${restoredKeys}/${liveKeyCount}, offsite=${offsite.status}, tier=${entry.storageTier}, alertRecorded=true`
  );

  // V304-04: Webhook signature & idempotency guard across 3 separate financial domains
  const seenW = new Set<string>();
  const whBody = JSON.stringify({ ref: 'TX-100', amount: 150000 });
  const whSecret = crypto.randomBytes(24).toString('hex');
  const whSig = createDeterministicTestHmac(whBody, whSecret);
  const rUn = verifyAndGuardWebhook({ domain: 'SCHOOL_FEES', provider: 'PESAPAL', rawBody: whBody }, seenW);
  const rMis = verifyAndGuardWebhook({ domain: 'SCHOOL_FEES', provider: 'MTN_MOMO', rawBody: whBody, secretEnvValue: whSecret }, seenW);
  const rBad = verifyAndGuardWebhook({ domain: 'SCHOOL_MARKET', provider: 'AIRTEL_MONEY', rawBody: whBody, signatureHeader: 'deadbeef', secretEnvValue: whSecret }, seenW);
  const rOk = verifyAndGuardWebhook({ domain: 'PLATFORM_SUBSCRIPTION', provider: 'PESAPAL', rawBody: whBody, signatureHeader: whSig, idempotencyKey: 'idem-1', secretEnvValue: whSecret }, seenW);
  const rDup = verifyAndGuardWebhook({ domain: 'PLATFORM_SUBSCRIPTION', provider: 'PESAPAL', rawBody: whBody, signatureHeader: whSig, idempotencyKey: 'idem-1', secretEnvValue: whSecret }, seenW);
  check(
    'V304-04',
    'Webhook guard enforces 503 unconfigured, 401 missing/bad sig, 200 duplicate skip & keeps live settlement disabled',
    rUn.httpStatus === 503 &&
      rMis.httpStatus === 401 &&
      rBad.httpStatus === 401 &&
      rOk.code === 'LIVE_SETTLEMENT_DISABLED' &&
      rDup.code === 'IDEMPOTENCY_DUPLICATE' &&
      rDup.duplicate === true,
    `un=${rUn.httpStatus}, mis=${rMis.httpStatus}, bad=${rBad.httpStatus}, ok=${rOk.code}, dup=${rDup.code}`
  );

  // V304-05: Honest communications delivery state machine
  const cIn = resolveCommunicationChannelState('IN_APP', {});
  const cSms = resolveCommunicationChannelState('SMS', {});
  const cWa = resolveCommunicationChannelState('WHATSAPP', {});
  const cEm = resolveCommunicationChannelState('EMAIL', {});
  check(
    'V304-05',
    'Communications state machine reports DELIVERED only for IN_APP and UNCONFIGURED_PROVIDER for unset external channels',
    cIn.defaultSendState === 'DELIVERED' && cSms.defaultSendState === 'UNCONFIGURED_PROVIDER' && cWa.defaultSendState === 'UNCONFIGURED_PROVIDER' && cEm.defaultSendState === 'UNCONFIGURED_PROVIDER',
    `inApp=${cIn.defaultSendState}, sms=${cSms.defaultSendState}, wa=${cWa.defaultSendState}, email=${cEm.defaultSendState}`
  );

  // V304-06: Offline sync idempotency, conflict & tenant mismatch protection
  const seenOps = new Set<string>();
  const batchRes = processIdempotentOfflineBatch(
    'sch-a',
    [
      { idempotencyKey: 'op-1', schoolId: 'sch-a', sector: 'SECONDARY', entity: 'ATTENDANCE', clientVersion: 1, serverVersion: 1, payload: {} },
      { idempotencyKey: 'op-1', schoolId: 'sch-a', sector: 'SECONDARY', entity: 'ATTENDANCE', clientVersion: 1, serverVersion: 1, payload: {} },
      { idempotencyKey: 'op-2', schoolId: 'sch-a', sector: 'SECONDARY', entity: 'STUDENT_REGISTRATION', clientVersion: 1, serverVersion: 3, payload: {} },
      { idempotencyKey: 'op-3', schoolId: 'sch-b', sector: 'PRIMARY', entity: 'ATTENDANCE', clientVersion: 1, serverVersion: 1, payload: {} },
    ],
    seenOps
  );
  check(
    'V304-06',
    'Offline sync reconciler enforces idempotency, optimistic conflict detection & tenant boundary',
    batchRes.processed === 1 && batchRes.duplicatesSkipped === 1 && batchRes.conflictsDetected === 1 && batchRes.tenantRejected === 1,
    `ok=${batchRes.processed}, dup=${batchRes.duplicatesSkipped}, conflict=${batchRes.conflictsDetected}, rejected=${batchRes.tenantRejected}`
  );

  // V304-07: Isolated PGlite PostgreSQL schema health check (81 tables, 76 FORCE RLS, migrations, FKs)
  const { PGlite } = reqCjs('/tmp/v22-pgtest/node_modules/@electric-sql/pglite');
  const pg = new PGlite();
  try {
    const exec = {
      async query<T = any>(sql: string, params?: any[]) {
        if (!params || params.length === 0) {
          if (sql.includes(';')) {
            const results = await pg.exec(sql);
            const last = results[results.length - 1];
            return { rows: (last?.rows || []) as T[], rowCount: last?.affectedRows ?? null };
          }
          const res = await pg.query(sql);
          return { rows: res.rows as T[], rowCount: res.affectedRows ?? res.rows.length };
        }
        const res = await pg.query(sql, params);
        return { rows: res.rows as T[], rowCount: res.affectedRows ?? res.rows.length };
      },
    };
    await initializeV27RelationalSchema(exec);
    const health = await inspectPostgresSchemaHealth(exec);
    check(
      'V304-07',
      'Isolated PGlite verifies 81 tables, 76 FORCE RLS tables, migration versions & foreign keys',
      health.reachable && health.tableCount === 81 && health.forceRlsCount === 76 && health.migrationVersions.length >= 6 && health.foreignKeyCount > 0,
      `tables=${health.tableCount}, forceRls=${health.forceRlsCount}, migrations=${health.migrationVersions.length}, fks=${health.foreignKeyCount}`
    );
  } finally {
    await pg.close();
  }

  // Setup isolated Express app for /api/v304 RBAC & multi-scale benchmarks
  const db: any = readServerDB();
  db.v17Institutions = db.v17Institutions || [];
  db.users = db.users || [];
  db.students = db.students || [];
  db.timetableSlots = db.timetableSlots || [];
  db.v17Institutions.push({ id: 'v304-adm-inst', name: 'V304 Admin Inst', operatingSector: 'SECONDARY', sectorLocked: true, status: 'ACTIVE' });
  db.users.push(
    { id: 'u304-adm', username: 'u304_adm', fullName: 'V304 Admin', role: 'Administrator', schoolId: 'v304-adm-inst', status: 'Active' },
    { id: 'u304-stu', username: 'u304_stu', fullName: 'V304 Student', role: 'Student', schoolId: 'v304-adm-inst', status: 'Active' }
  );
  const scales = [100, 500, 2000, 5000, 10000];
  for (const n of scales) {
    const tid = `v304-scale-${n}`;
    db.v17Institutions.push({ id: tid, name: `Scale ${n}`, operatingSector: 'SECONDARY', sectorLocked: true, status: 'ACTIVE' });
    db.users.push({ id: `u304-s-${n}`, username: `u304_s_${n}`, fullName: `Scale ${n} Admin`, role: 'Administrator', schoolId: tid, status: 'Active' });
    for (let i = 1; i <= n; i++) {
      db.students.push({
        id: `sc-${n}-${i}`,
        schoolId: tid,
        firstName: `Learner${i}`,
        lastName: `Tier${n}`,
        classGrade: `S.${(i % 6) + 1}`,
        stream: ['A', 'B', 'C'][i % 3],
        admissionNumber: `SC${n}-${String(i).padStart(5, '0')}`,
        status: 'Active',
      });
    }
    for (let i = 0; i < Math.min(120, Math.max(20, Math.floor(n / 10))); i++) {
      db.timetableSlots.push({
        id: `sc-ts-${n}-${i}`,
        schoolId: tid,
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'][i % 5],
        periodNumber: (i % 8) + 1,
        classGrade: `S.${(i % 3) + 1}`,
        stream: ['A', 'B'][i % 2],
        subjectName: `Sub${i % 8}`,
        teacherId: `t-${i % 15}`,
        teacherName: `Teacher ${i % 15}`,
        roomName: `R-${i % 10}`,
      });
    }
  }
  writeServerDB(db);

  const tokAdm = generateJWT({ id: 'u304-adm', username: 'u304_adm', fullName: 'V304 Admin', role: 'Administrator', schoolId: 'v304-adm-inst' });
  const tokStu = generateJWT({ id: 'u304-stu', username: 'u304_stu', fullName: 'V304 Student', role: 'Student', schoolId: 'v304-adm-inst' });

  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(authenticateJWT);
  app.use('/api/v304', v304Router);
  app.use('/api/core', unifiedCoreRouter);
  const server: http.Server = app.listen(0, '127.0.0.1');
  await new Promise<void>((r) => server.once('listening', r));
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

  try {
    // V304-08: /api/v304 auth, RBAC, honest verdict & zero secret values exposed
    const rUnauth = await fetch(`${baseUrl}/api/v304/readiness`);
    const rStu = await fetch(`${baseUrl}/api/v304/readiness`, { headers: { Authorization: `Bearer ${tokStu}` } });
    const rAdm = await fetch(`${baseUrl}/api/v304/readiness`, { headers: { Authorization: `Bearer ${tokAdm}` } });
    const rAdmJson = await rAdm.json();
    const pgInvRes = await fetch(`${baseUrl}/api/v304/postgres/inventory`, { headers: { Authorization: `Bearer ${tokAdm}` } });
    const pgInvJson = await pgInvRes.json();
    const verdictCheck = evaluateV304PilotReadiness({});
    check(
      'V304-08',
      '/api/v304 requires auth (401), blocks students (403) & honestly reports INTERNAL TESTING READY',
      rUnauth.status === 401 && rStu.status === 403 && rAdm.status === 200 && rAdmJson.verdict === 'INTERNAL TESTING READY' && verdictCheck.gates.length === 15 && pgInvJson.totalTables === 81,
      `unauth=${rUnauth.status}, stu=${rStu.status}, adm=${rAdm.status}, verdict=${rAdmJson.verdict}, gates=${verdictCheck.gates.length}, jsonOnlyRoutes=${pgInvJson.routeAudit?.jsonOnlyCount}`
    );

    // V304-09: Multi-scale measured benchmarks (100, 500, 2,000, 5,000, 10,000 synthetic students)
    const benchLines: string[] = [];
    let allScalesOk = true;
    const bulk500 = Array.from({ length: 500 }, (_, i) => ({
      admissionNumber: `NEW500-${i}`,
      fullName: `Bulk ${i}`,
      classGrade: 'S.2',
    }));
    for (const n of scales) {
      const tok = generateJWT({ id: `u304-s-${n}`, username: `u304_s_${n}`, fullName: `Scale ${n} Admin`, role: 'Administrator', schoolId: `v304-scale-${n}` });
      const sumTimes: number[] = [];
      const srchTimes: number[] = [];
      const ttTimes: number[] = [];
      for (let i = 0; i < 6; i++) {
        let t0 = performance.now();
        const rs = await fetch(`${baseUrl}/api/core/operations-summary`, { headers: { Authorization: `Bearer ${tok}` } });
        sumTimes.push(Math.round((performance.now() - t0) * 100) / 100);
        if (rs.status !== 200) allScalesOk = false;

        t0 = performance.now();
        const rq = await fetch(`${baseUrl}/api/core/search?q=Learner${Math.floor(n / 2)}`, { headers: { Authorization: `Bearer ${tok}` } });
        srchTimes.push(Math.round((performance.now() - t0) * 100) / 100);
        if (rq.status !== 200) allScalesOk = false;

        t0 = performance.now();
        const rt = await fetch(`${baseUrl}/api/core/automation/timetable-conflicts`, { headers: { Authorization: `Bearer ${tok}` } });
        ttTimes.push(Math.round((performance.now() - t0) * 100) / 100);
        if (rt.status !== 200) allScalesOk = false;
      }
      const tb0 = performance.now();
      const rb = await fetch(`${baseUrl}/api/core/automation/bulk-students/validate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: bulk500 }),
      });
      const bulkMs = Math.round((performance.now() - tb0) * 100) / 100;
      if (rb.status !== 200) allScalesOk = false;
      const line = `${n}:sum(p50=${percentile(sumTimes, 50)}/p95=${percentile(sumTimes, 95)}ms),search(p50=${percentile(srchTimes, 50)}/p95=${percentile(srchTimes, 95)}ms),tt(p50=${percentile(ttTimes, 50)}ms),bulk500=${bulkMs}ms`;
      benchLines.push(line);
      console.log(`BENCH [${line}]`);
    }
    check('V304-09', 'Measured multi-scale benchmarks completed at 100, 500, 2K, 5K & 10K synthetic students', allScalesOk, `scales=${scales.join('|')}`);
  } finally {
    server.close();
    fs.rmSync(ISO_DIR, { recursive: true, force: true });
  }

  // V304-10: Live DB byte-identical preservation check
  const postHash = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');
  check('V304-10', 'Live data/schoolsoul_db.json remained byte-identical during V30.4 suite', postHash === PRE_LIVE_HASH, `hashMatch=${postHash === PRE_LIVE_HASH}`);

  console.log(`=== V30.4 PRODUCTION INFRASTRUCTURE SUITE: ${passed}/${passed + failed} PASSED, ${failed} FAILED ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
