/**
 * SchoolSoul OS — V37.0 Infrastructure Activation, 703-Row Reconciliation & Email Verification Suite
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Strictly non-destructive: never mutates data/schoolsoul_db.json.
 */

import assert from 'assert';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { resolvePgSslConfig, getPostgresPoolDiagnostics } from '../server/db/postgresStore';
import { buildSigV4Headers } from '../server/services/s3BackupAdapter';
import {
  analyzeQuarantinedLegacyRows,
  recordQuarantineDecision,
  getQuarantineDecisionAuditTrail,
  __resetQuarantineDecisionsForTests,
} from '../server/services/v370QuarantineReconciliation';
import {
  queueAndSendEmail,
  getEmailProviderConfig,
  __resetEmailQueueForTests,
} from '../server/services/emailService';
import {
  executeRemoteS3RestoreDrill,
  evaluateV37ReleaseGate,
  runStagingIntegrityProbe,
} from '../server/services/v370InfrastructureService';
import { runV306Migrations } from '../server/db/relational/v306MigrationRegistry';
import type { SqlExecutor } from '../server/db/relational/storageEngine';

const require = createRequire(import.meta.url);
const LIVE_DB_PATH = path.join(process.cwd(), 'data', 'schoolsoul_db.json');

function sha256File(p: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

async function run() {
  const results: Array<{ id: string; name: string; pass: boolean; detail: string }> = [];
  const startHash = sha256File(LIVE_DB_PATH);
  const db = JSON.parse(fs.readFileSync(LIVE_DB_PATH, 'utf8'));

  // V37-01: SSL Resolution & Pool Diagnostics Redaction
  try {
    const dis = resolvePgSslConfig('postgresql://u:p@localhost:5432/db', { PGSSLMODE: 'disable' } as any);
    assert.strictEqual(dis.meta.sslEnabled, false);
    const vf = resolvePgSslConfig('postgresql://u:p@pg.example.com:5432/db', { PGSSLMODE: 'verify-full' } as any);
    assert.strictEqual(vf.meta.sslEnabled, true);
    assert.strictEqual(vf.meta.rejectUnauthorized, true);
    const reqMode = resolvePgSslConfig('postgresql://u:p@pg.example.com:5432/db?sslmode=require', { NODE_ENV: 'production' } as any);
    assert.strictEqual(reqMode.meta.sslEnabled, true);
    const diag = getPostgresPoolDiagnostics({ DATABASE_URL: 'postgresql://secretuser:supersecret@db.staging.internal:5432/ss', PGSSLMODE: 'verify-full' } as any);
    assert.strictEqual(JSON.stringify(diag).includes('supersecret'), false);
    assert.strictEqual(JSON.stringify(diag).includes('secretuser'), false);
    assert.strictEqual(diag.ssl.pgSslMode, 'verify-full');
    results.push({ id: 'V37-01', name: 'SSL modes & redacted PG diagnostics', pass: true, detail: 'disable/require/verify-full honored; credentials redacted' });
  } catch (e: any) {
    results.push({ id: 'V37-01', name: 'SSL modes & redacted PG diagnostics', pass: false, detail: e.message });
  }

  // V37-02: Isolated PGlite Staging Integrity Probe (non-superuser RLS + rollback + sector isolation)
  try {
    let PGlite: any;
    for (const c of ['@electric-sql/pglite', '/tmp/v22-pgtest/node_modules/@electric-sql/pglite']) {
      try { PGlite = require(c).PGlite; if (PGlite) break; } catch {}
    }
    if (!PGlite) throw new Error('@electric-sql/pglite not found. Run npm install.');
    const pg = new PGlite();
    await pg.waitReady;
    const exec: SqlExecutor = {
      async query<T = any>(text: string, params?: any[]) {
        if (!params || params.length === 0) {
          if (text.includes(';') && !text.trim().toUpperCase().startsWith('DO ')) {
            await pg.exec(text);
            return { rows: [] as T[], rowCount: 0 };
          }
          const r = await pg.query(text);
          return { rows: (r.rows || []) as T[], rowCount: r.affectedRows ?? (r.rows?.length || 0) };
        }
        const r = await pg.query(text, params);
        return { rows: (r.rows || []) as T[], rowCount: r.affectedRows ?? (r.rows?.length || 0) };
      },
    };
    await runV306Migrations(exec);
    const probe = await runStagingIntegrityProbe(exec, 'LOCAL_ISOLATED_PGLITE');
    assert.strictEqual(probe.allChecksPassed, true);
    assert.strictEqual(probe.rls.roleIsSuperuser, false);
    assert.strictEqual(probe.rls.roleCanBypassRls, false);
    assert.strictEqual(probe.rls.missingContextSelectRowCount, 0);
    assert.strictEqual(probe.rls.tenantACrossReadCount, 0);
    assert.strictEqual(probe.rls.tenantACrossUpdateAffectedRows, 0);
    assert.strictEqual(probe.rls.tenantACrossDeleteAffectedRows, 0);
    assert.strictEqual(probe.rls.tenantACrossInsertBlocked, true);
    assert.strictEqual(probe.rollbackVerified, true);
    assert.strictEqual(probe.sectorIsolationVerified, true);
    await pg.close();
    results.push({
      id: 'V37-02',
      name: 'Isolated PGlite staging probe (RLS, rollback, sector)',
      pass: true,
      detail: `role=${probe.rls.runtimeRole} migrations=${probe.migrationCount} rollback=ok sector=ok`,
    });
  } catch (e: any) {
    results.push({ id: 'V37-02', name: 'Isolated PGlite staging probe (RLS, rollback, sector)', pass: false, detail: e.message });
  }

  // V37-03: S3 remote restore drill honest BLOCKED_UNCONFIGURED + HEAD/GET SigV4 headers
  try {
    const drill = await executeRemoteS3RestoreDrill(db, {} as any);
    assert.strictEqual(drill.status, 'BLOCKED_UNCONFIGURED');
    assert.strictEqual(drill.remoteHeadConfirmed, false);
    assert.strictEqual(drill.isolatedRestoreVerified, false);
    const headHdrs = buildSigV4Headers({
      method: 'HEAD',
      url: new URL('https://s3.eu-west-2.amazonaws.com/test-bucket/key.enc.json'),
      region: 'eu-west-2',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'SECRETEXAMPLE',
      bodyBuffer: Buffer.alloc(0),
    });
    assert.ok(headHdrs.Authorization.startsWith('AWS4-HMAC-SHA256 '));
    assert.ok(headHdrs['x-amz-date']);
    results.push({ id: 'V37-03', name: 'S3 remote restore honest block & SigV4 HEAD', pass: true, detail: 'BLOCKED_UNCONFIGURED when unset; SigV4 HEAD signed' });
  } catch (e: any) {
    results.push({ id: 'V37-03', name: 'S3 remote restore honest block & SigV4 HEAD', pass: false, detail: e.message });
  }

  // V37-04: Full 703-row legacy quarantine reconciliation + guardrails + audit trail
  try {
    __resetQuarantineDecisionsForTests();
    const analysis = analyzeQuarantinedLegacyRows(db);
    assert.strictEqual(analysis.totalQuarantined, 703);
    assert.strictEqual(analysis.autoAssignedCount, 0);
    const classSum = Object.values(analysis.byClassification).reduce((s, n) => s + n, 0);
    assert.strictEqual(classSum, 703);
    assert.strictEqual(analysis.byCollection.users, 2);
    assert.strictEqual(analysis.byCollection.staffProfiles, 2);
    assert.strictEqual(analysis.byCollection.auditLogs, 663);
    assert.strictEqual(analysis.byCollection.notifications, 36);

    // Ensure passwordHash is redacted on quarantined users
    const qUser = analysis.records.find((r) => r.collection === 'users');
    assert.ok(qUser);
    assert.strictEqual(qUser!.sanitizedOriginal.passwordHash, '[REDACTED]');

    // Reject approving migration of UNRESOLVED_OWNERSHIP
    const unresolvedRes = await recordQuarantineDecision(
      null,
      'default',
      {
        collection: 'staffProfiles',
        recordId: analysis.records.find((r) => r.collection === 'staffProfiles')!.id,
        decision: 'APPROVED',
        finalClassification: 'UNRESOLVED_OWNERSHIP',
        reviewerName: 'Test Admin',
        reviewerRole: 'Administrator',
        evidenceNote: 'Attempt to approve unresolved record should fail.',
      },
      db
    );
    assert.strictEqual(unresolvedRes.ok, false);
    assert.strictEqual(unresolvedRes.status, 400);

    // Reject approving tenant migration onto protected institution
    const protRec = analysis.records.find((r) => r.candidateTenantIsProtected && r.proposedClassification === 'VERIFIED_TENANT_OWNERSHIP');
    assert.ok(protRec);
    const protRes = await recordQuarantineDecision(
      null,
      'default',
      {
        collection: protRec!.collection,
        recordId: protRec!.id,
        decision: 'APPROVED',
        finalClassification: 'VERIFIED_TENANT_OWNERSHIP',
        reviewerName: 'Test Admin',
        reviewerRole: 'Administrator',
        evidenceNote: 'Attempt to migrate to protected institution must fail.',
      },
      db
    );
    assert.strictEqual(protRes.ok, false);
    assert.strictEqual(protRes.status, 403);

    // Record valid KEEP_QUARANTINED decision and verify immutable audit trail
    const keepRes = await recordQuarantineDecision(
      null,
      'default',
      {
        collection: 'users',
        recordId: qUser!.id,
        decision: 'KEEP_QUARANTINED',
        finalClassification: 'UNRESOLVED_OWNERSHIP',
        reviewerName: 'Synthetic Unit Test Reviewer',
        reviewerRole: 'Administrator',
        evidenceNote: 'Unit test verifying immutable audit trail creation only.',
      },
      db
    );
    assert.strictEqual(keepRes.ok, true);
    assert.strictEqual(getQuarantineDecisionAuditTrail().length, 1);
    __resetQuarantineDecisionsForTests();

    results.push({
      id: 'V37-04',
      name: '703-row reconciliation, redaction & guardrails',
      pass: true,
      detail: JSON.stringify(analysis.byClassification),
    });
  } catch (e: any) {
    results.push({ id: 'V37-04', name: '703-row reconciliation, redaction & guardrails', pass: false, detail: e.message });
  }

  // V37-05: Email provider honest states, idempotency, retry & non-transient stop
  try {
    __resetEmailQueueForTests();
    const uncfg = getEmailProviderConfig({} as any);
    assert.strictEqual(uncfg.configured, false);
    assert.strictEqual(uncfg.status, 'BLOCKED_UNCONFIGURED');

    const blocked = await queueAndSendEmail(
      { schoolId: 'test', to: 'admin@example.com', templateKey: 'ADMIN_TEST', idempotencyKey: 'idem-blocked' },
      {} as any
    );
    assert.strictEqual(blocked.ok, false);
    assert.strictEqual(blocked.record.status, 'BLOCKED_UNCONFIGURED');

    // Mock transient 503 then 200 acceptance (still PROVIDER_ACCEPTED, NOT DELIVERED_CONFIRMED)
    let calls = 0;
    const mockFetch: any = async () => {
      calls++;
      if (calls === 1) return { ok: false, status: 503, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ id: 'msg_test_123' }) };
    };
    const envWithResend = { RESEND_API_KEY: 're_test_key_placeholder', RESEND_FROM_EMAIL: 'no-reply@schoolsoul.test' } as any;
    const sent = await queueAndSendEmail(
      { schoolId: 'test', to: 'admin@example.com', templateKey: 'ADMIN_TEST', idempotencyKey: 'idem-retry' },
      envWithResend,
      mockFetch
    );
    assert.strictEqual(sent.ok, true);
    assert.strictEqual(sent.record.status, 'PROVIDER_ACCEPTED');
    assert.strictEqual(sent.record.attempts, 2);

    // Duplicate suppression
    const dup = await queueAndSendEmail(
      { schoolId: 'test', to: 'admin@example.com', templateKey: 'ADMIN_TEST', idempotencyKey: 'idem-retry' },
      envWithResend,
      mockFetch
    );
    assert.strictEqual(dup.deduplicated, true);
    assert.strictEqual(calls, 2);

    // Non-transient 401 stops immediately after 1 attempt
    let calls401 = 0;
    const fail401 = await queueAndSendEmail(
      { schoolId: 'test', to: 'admin@example.com', templateKey: 'ADMIN_TEST', idempotencyKey: 'idem-401' },
      envWithResend,
      (async () => {
        calls401++;
        return { ok: false, status: 401, json: async () => ({}) };
      }) as any
    );
    assert.strictEqual(fail401.ok, false);
    assert.strictEqual(calls401, 1);

    __resetEmailQueueForTests();
    results.push({ id: 'V37-05', name: 'Email adapter states, idempotency & retries', pass: true, detail: 'BLOCKED/retry/dedup/401-stop all verified' });
  } catch (e: any) {
    results.push({ id: 'V37-05', name: 'Email adapter states, idempotency & retries', pass: false, detail: e.message });
  }

  // V37-06: Honest release gate & byte-identical DB hash
  try {
    const gate = evaluateV37ReleaseGate(db, false, {} as any);
    assert.strictEqual(gate.classification, 'INTERNAL TESTING READY');
    assert.strictEqual(gate.environments.staging.status, 'BLOCKED');
    assert.strictEqual(gate.defectsAndBlockers.length, 7);
    const endHash = sha256File(LIVE_DB_PATH);
    assert.strictEqual(endHash, startHash);
    results.push({ id: 'V37-06', name: 'Honest release gate & zero DB mutation', pass: true, detail: `classification=${gate.classification} sha256=${endHash.slice(0, 12)}...` });
  } catch (e: any) {
    results.push({ id: 'V37-06', name: 'Honest release gate & zero DB mutation', pass: false, detail: e.message });
  }

  let passed = 0;
  for (const r of results) {
    console.log(`[${r.pass ? 'PASS' : 'FAIL'}] ${r.id} ${r.name} — ${r.detail}`);
    if (r.pass) passed++;
  }
  console.log(`\nV37.0 Suite Summary: ${passed}/${results.length} PASSED`);
  if (passed !== results.length) process.exit(1);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
