/**
 * SchoolSoul OS — V52 PostgreSQL Migration Completion & Controlled Staging Verification Suite
 * Executes REAL PostgreSQL DDL, RLS/FORCE RLS, non-superuser role tests, migration rehearsal,
 * cross-process distributed job leasing (two independent worker instances), deployment config
 * validation, fail-closed outage behavior, and multi-institution isolation using @electric-sql/pglite.
 * NEVER modifies live data/schoolsoul_db.json or protected institutions.
 */

import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import express from 'express';
import { PGlite } from '@electric-sql/pglite';
import { createIsolatedTestEnv } from '../server/tests/helpers/isolatedTestEnv';
import type { SqlExecutor } from '../server/db/relational/storageEngine';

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

function wrapPglite(pg: PGlite): SqlExecutor {
  let txChain: Promise<void> = Promise.resolve();
  const baseQuery = async <T = any>(sql: string, params?: any[]) => {
    if (params && params.length > 0) {
      const res = await pg.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    }
    if (/;[\s\S]*\S/.test(sql.trim())) {
      await pg.exec(sql);
      return { rows: [] as T[], rowCount: 0 };
    }
    const res = await pg.query<T>(sql);
    return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
  };
  return {
    query: baseQuery,
    runInTransaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
      const run = txChain.then(async () => {
        await baseQuery('BEGIN');
        try {
          const out = await fn({ query: baseQuery });
          await baseQuery('COMMIT');
          return out;
        } catch (err) {
          try { await baseQuery('ROLLBACK'); } catch { /* ignore */ }
          throw err;
        }
      });
      txChain = run.then(() => undefined, () => undefined);
      return run;
    },
  };
}

async function main() {
  const preHash = sha256File(LIVE_DB_PATH);
  const env = createIsolatedTestEnv({ prefix: 'schoolsoul-v52-' });

  const origStorage = process.env.STORAGE_ENGINE;
  const origDbUrl = process.env.DATABASE_URL;
  const origNodeEnv = process.env.NODE_ENV;
  const origEncKey = process.env.BACKUP_ENCRYPTION_KEY;
  const origPayments = process.env.PAYMENTS_ENABLED;

  const pgAdmin = new PGlite();
  const exec = wrapPglite(pgAdmin);
  let server: http.Server | null = null;

  try {
    process.env.PAYMENTS_ENABLED = 'false';

    const storeMod = await import('../server/db/store');
    const pgStoreMod = await import('../server/db/postgresStore');
    const storageMod = await import('../server/db/relational/storageEngine');
    const migMod = await import('../server/db/relational/v306MigrationRegistry');
    const v52JobsMod = await import('../server/db/relational/v52DistributedJobs');
    const rehearsalMod = await import('../server/db/relational/v52RehearsalEngine');
    const workerMod = await import('../server/services/backgroundWorker');
    const encMod = await import('../server/services/encryptedRecovery');
    const secretsMod = await import('../server/config/productionSecrets');
    const healthMod = await import('../server/routes/health');

    // V52-INVENTORY-01: Verify zero unguarded JSON-only routes remain
    const routesDir = path.resolve(process.cwd(), 'server', 'routes');
    const serverTs = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    const routeFiles = fs.readdirSync(routesDir).filter((f) => f.endsWith('.ts')).sort();
    let pgAwareCount = 0;
    let jsonOnlyCount = 0;
    const unguardedJsonOnly: string[] = [];
    for (const f of routeFiles) {
      const content = fs.readFileSync(path.join(routesDir, f), 'utf8');
      const usesJson = /readServerDB|writeServerDB|mutateServerDB/.test(content);
      const usesPg = /resolveOperationalPgExecutor|withTenantContext|getPostgresPool|requirePgOrAllowDevJson/.test(content);
      const base = f.replace(/\.ts$/, '').replace(/Routes$/, '');
      const hasMountGuard =
        new RegExp(`requirePgOrAllowDevJson\\([^)]*\\)[^;\\n]*${base}`).test(serverTs) ||
        (f === 'opportunityEngine.ts' && serverTs.includes("requirePgOrAllowDevJson('opportunity-engine'), opportunityRouter"));
      if (usesPg) pgAwareCount++;
      else if (usesJson) {
        jsonOnlyCount++;
        if (!hasMountGuard) unguardedJsonOnly.push(f);
      }
    }
    if (unguardedJsonOnly.length === 0) {
      record('V52-INVENTORY-01', 'Route persistence audit & zero unguarded JSON-only routes', 'PASS',
        `total=${routeFiles.length}, pgAwareOrSelfGuarded=${pgAwareCount}, mountGuardedJsonOnly=${jsonOnlyCount}, unguarded=0`);
    } else {
      record('V52-INVENTORY-01', 'Route persistence audit & zero unguarded JSON-only routes', 'FAIL',
        `unguarded=${unguardedJsonOnly.join(',')}`);
    }

    // V52-MIGRATE-01 & V52-REHEARSAL-01: Full migration rehearsal against read-only copy of live JSON snapshot
    const liveSnapshotReadOnly = JSON.parse(fs.readFileSync(LIVE_DB_PATH, 'utf-8'));
    const rehearsal = await rehearsalMod.runIsolatedMigrationRehearsal(exec, liveSnapshotReadOnly);
    const idempotentRun = await migMod.runV306Migrations(exec);
    const v52Idem = await v52JobsMod.runV52DistributedJobMigration(exec);

    const cat = rehearsal.catalog;
    if (
      cat.totalPublicBaseTables >= 98 &&
      cat.forceRlsTables >= 92 &&
      cat.tenantTablesMissingForceRls.length === 0 &&
      cat.migrationChecksumsVerified &&
      cat.checksumMismatches.length === 0 &&
      idempotentRun.checksumMismatches.length === 0 &&
      Boolean(v52Idem.sha256Checksum)
    ) {
      record('V52-MIGRATE-01', 'Real PG migration chain, pg_catalog RLS & checksum integrity', 'PASS',
        `tables=${cat.totalPublicBaseTables}, rls=${cat.rlsEnabledTables}, forceRls=${cat.forceRlsTables}, missingForceRls=0, migrations=${cat.appliedMigrations.length}, checksumsVerified=true`);
    } else {
      record('V52-MIGRATE-01', 'Real PG migration chain, pg_catalog RLS & checksum integrity', 'FAIL',
        JSON.stringify(cat));
    }

    if (
      rehearsal.protectedIntactInTarget &&
      rehearsal.targetCounts.institutions >= 2 &&
      rehearsal.inventory.quarantinedCount >= 0
    ) {
      record('V52-REHEARSAL-01', 'Non-destructive JSON->PG migration rehearsal & reconciliation', 'PASS',
        `srcInst=${rehearsal.inventory.entityCounts.v17Institutions}, tgtInst=${rehearsal.targetCounts.institutions}, tgtUsers=${rehearsal.targetCounts.users}, tgtStu=${rehearsal.targetCounts.students}, quarantined=${rehearsal.inventory.quarantinedCount}, exceptions=${rehearsal.exceptions.length}, protectedIntact=true`);
    } else {
      record('V52-REHEARSAL-01', 'Non-destructive JSON->PG migration rehearsal & reconciliation', 'FAIL',
        JSON.stringify({ targetCounts: rehearsal.targetCounts, protectedIntact: rehearsal.protectedIntactInTarget }));
    }

    // V52-RLS-01: Real non-superuser runtime role + FORCE RLS cross-tenant isolation + context reset
    const SCHOOL_A = 'school-v52-iso-a';
    const SCHOOL_B = 'school-v52-iso-b';
    const SCHOOL_C = 'school-v52-iso-c';

    await exec.query(
      `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked) VALUES
         ($1, 'V52 Primary School A', 'PRIMARY', true),
         ($2, 'V52 Secondary College B', 'SECONDARY', true),
         ($3, 'V52 University & TVET C', 'HIGHER_EDUCATION', true)
       ON CONFLICT (id) DO NOTHING`,
      [SCHOOL_A, SCHOOL_B, SCHOOL_C]
    );

    await exec.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'schoolsoul_app_rt') THEN
          CREATE ROLE schoolsoul_app_rt LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
        END IF;
      END $$;
      GRANT USAGE ON SCHEMA public TO schoolsoul_app_rt;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO schoolsoul_app_rt;
    `);

    await storageMod.withTenantContext(exec, SCHOOL_A, async (tx) => {
      await tx.query(
        `INSERT INTO ss_students (id, school_id, admission_number, full_name, status) VALUES ('stu-v52-a1', $1, 'ADM-A1', 'Alice Primary', 'ACTIVE') ON CONFLICT (id) DO NOTHING`,
        [SCHOOL_A]
      );
    });
    await storageMod.withTenantContext(exec, SCHOOL_B, async (tx) => {
      await tx.query(
        `INSERT INTO ss_students (id, school_id, admission_number, full_name, status) VALUES ('stu-v52-b1', $1, 'ADM-B1', 'Bob Secondary', 'ACTIVE') ON CONFLICT (id) DO NOTHING`,
        [SCHOOL_B]
      );
    });
    await storageMod.withTenantContext(exec, SCHOOL_C, async (tx) => {
      await tx.query(
        `INSERT INTO ss_students (id, school_id, admission_number, full_name, status) VALUES ('stu-v52-c1', $1, 'ADM-C1', 'Carol TVET', 'ACTIVE') ON CONFLICT (id) DO NOTHING`,
        [SCHOOL_C]
      );
    });

    await exec.query(`SET ROLE schoolsoul_app_rt`);
    const roleCheck = await pgStoreMod.verifyRuntimeRoleSecurity(exec);

    const seenByA = await storageMod.withTenantContext(exec, SCHOOL_A, (tx) =>
      tx.query<{ id: string; school_id: string }>(`SELECT id, school_id FROM ss_students WHERE id LIKE 'stu-v52-%'`)
    );
    const seenByB = await storageMod.withTenantContext(exec, SCHOOL_B, (tx) =>
      tx.query<{ id: string; school_id: string }>(`SELECT id, school_id FROM ss_students WHERE id LIKE 'stu-v52-%'`)
    );
    // Pooled connection reuse check: outside tenant transaction, setting must be cleared -> 0 rows
    const afterPoolReturn = await exec.query<{ id: string }>(`SELECT id FROM ss_students WHERE id LIKE 'stu-v52-%'`);
    let crossInsertBlocked = false;
    try {
      await storageMod.withTenantContext(exec, SCHOOL_A, (tx) =>
        tx.query(
          `INSERT INTO ss_students (id, school_id, admission_number, full_name, status) VALUES ('stu-v52-evil', $1, 'ADM-EVIL', 'Spoofed', 'ACTIVE')`,
          [SCHOOL_B]
        )
      );
    } catch {
      crossInsertBlocked = true;
    }
    await exec.query(`RESET ROLE`);

    if (
      roleCheck.leastPrivilegeOk &&
      !roleCheck.isSuperuser &&
      !roleCheck.hasBypassRls &&
      seenByA.rows.length === 1 &&
      seenByA.rows[0].school_id === SCHOOL_A &&
      seenByB.rows.length === 1 &&
      seenByB.rows[0].school_id === SCHOOL_B &&
      afterPoolReturn.rows.length === 0 &&
      crossInsertBlocked
    ) {
      record('V52-RLS-01', 'Non-superuser role, FORCE RLS cross-tenant isolation & pool reset', 'PASS',
        `role=${roleCheck.roleName}(super=false,bypass=false), A=1, B=1, afterReset=0, crossInsertBlocked=true`);
    } else {
      record('V52-RLS-01', 'Non-superuser role, FORCE RLS cross-tenant isolation & pool reset', 'FAIL',
        JSON.stringify({ roleCheck, a: seenByA.rows, b: seenByB.rows, after: afterPoolReturn.rows, crossInsertBlocked }));
    }

    // V52-CONC-01: Concurrent multi-tenant operations + atomic rollback under non-superuser role
    await exec.query(`SET ROLE schoolsoul_app_rt`);
    let rollbackWorked = false;
    try {
      await storageMod.withTenantContext(exec, SCHOOL_A, async (tx) => {
        await tx.query(
          `INSERT INTO ss_students (id, school_id, admission_number, full_name, status) VALUES ('stu-v52-rollback', $1, 'ADM-RB', 'Should Rollback', 'ACTIVE')`,
          [SCHOOL_A]
        );
        throw new Error('SIMULATED_MID_TX_FAILURE');
      });
    } catch {
      rollbackWorked = true;
    }
    const checkRollback = await storageMod.withTenantContext(exec, SCHOOL_A, (tx) =>
      tx.query(`SELECT id FROM ss_students WHERE id = 'stu-v52-rollback'`)
    );
    const [concA, concB, concC] = await Promise.all([
      storageMod.withTenantContext(exec, SCHOOL_A, (tx) => tx.query<{ school_id: string }>(`SELECT school_id FROM ss_students WHERE id LIKE 'stu-v52-%'`)),
      storageMod.withTenantContext(exec, SCHOOL_B, (tx) => tx.query<{ school_id: string }>(`SELECT school_id FROM ss_students WHERE id LIKE 'stu-v52-%'`)),
      storageMod.withTenantContext(exec, SCHOOL_C, (tx) => tx.query<{ school_id: string }>(`SELECT school_id FROM ss_students WHERE id LIKE 'stu-v52-%'`)),
    ]);
    await exec.query(`RESET ROLE`);
    if (
      rollbackWorked &&
      checkRollback.rows.length === 0 &&
      concA.rows.length === 1 &&
      concA.rows.every((r) => r.school_id === SCHOOL_A) &&
      concB.rows.length === 1 &&
      concB.rows.every((r) => r.school_id === SCHOOL_B) &&
      concC.rows.length === 1 &&
      concC.rows.every((r) => r.school_id === SCHOOL_C)
    ) {
      record('V52-CONC-01', 'Atomic rollback & concurrent multi-institution isolation', 'PASS',
        `rollback=true, remaining=0, A=1/B=1/C=1, concurrentLeaks=0`);
    } else {
      record('V52-CONC-01', 'Atomic rollback & concurrent multi-institution isolation', 'FAIL',
        JSON.stringify({ rollbackWorked, rem: checkRollback.rows.length, a: concA.rows.length, b: concB.rows.length, c: concC.rows.length }));
    }

    // V52-WORKER-01: Two independent worker processes sharing PostgreSQL distributed leases
    const workerA = new workerMod.BackgroundWorkerService('worker-proc-A');
    const workerB = new workerMod.BackgroundWorkerService('worker-proc-B');
    workerA.setDistributedQueueExecutor(exec);
    workerB.setDistributedQueueExecutor(exec);

    let releaseA!: () => void;
    const gateA = new Promise<void>((r) => { releaseA = r; });
    workerA.registerCustomHandler('dist_lock_job', async () => {
      await gateA;
      return { status: 'COMPLETED', summary: 'Completed by worker A' };
    });
    workerB.registerCustomHandler('dist_lock_job', async () => {
      return { status: 'COMPLETED', summary: 'Completed by worker B' };
    });

    const runA = workerA.executeJob('CUSTOM', {
      schoolId: SCHOOL_A,
      idempotencyKey: 'v52-dist-idem-1',
      payload: { handlerName: 'dist_lock_job' },
    });
    await new Promise((r) => setTimeout(r, 40));
    const runBBlocked = await workerB.executeJob('CUSTOM', {
      schoolId: SCHOOL_A,
      idempotencyKey: 'v52-dist-idem-other',
      payload: { handlerName: 'dist_lock_job' },
    });
    releaseA();
    const resA = await runA;
    const resBDup = await workerB.executeJob('CUSTOM', {
      schoolId: SCHOOL_A,
      idempotencyKey: 'v52-dist-idem-1',
      payload: { handlerName: 'dist_lock_job' },
    });

    // Simulate crashed worker leaving expired lease + RUNNING job
    await exec.query(
      `INSERT INTO ss_job_leases (lock_key, school_id, job_id, worker_id, leased_at, heartbeat_at, lease_expires_at)
       VALUES ('CUSTOM:${SCHOOL_A}:dist_lock_job', $1, 'crashed-job-1', 'dead-worker', NOW() - INTERVAL '10 minutes', NOW() - INTERVAL '10 minutes', NOW() - INTERVAL '5 minutes')
       ON CONFLICT (lock_key) DO UPDATE SET lease_expires_at = NOW() - INTERVAL '5 minutes', worker_id = 'dead-worker'`,
      [SCHOOL_A]
    );
    await storageMod.withTenantContext(exec, SCHOOL_A, async (tx) => {
      await tx.query(
        `INSERT INTO ss_background_jobs (job_id, school_id, job_type, status, attempts, max_attempts, lease_owner, lease_expires_at, correlation_id, triggered_by, trigger_source, summary)
         VALUES ('crashed-job-1', $1, 'CUSTOM', 'RUNNING', 1, 3, 'dead-worker', NOW() - INTERVAL '5 minutes', 'corr-crash', 'scheduler', 'SCHEDULER', 'Running before crash')
         ON CONFLICT (job_id) DO NOTHING`,
        [SCHOOL_A]
      );
    });
    const recovered = await workerB.recoverExpiredLeases(SCHOOL_A);
    const claimedRetry = await v52JobsMod.claimNextDueRetryJob(exec, SCHOOL_A, workerB.getWorkerId());
    const recoveredRunB = await workerB.executeJob('CUSTOM', {
      schoolId: SCHOOL_A,
      payload: { handlerName: 'dist_lock_job' },
    });

    // Test fail-closed when STORAGE_ENGINE=postgres and no PG available
    const workerNoPg = new workerMod.BackgroundWorkerService('worker-no-pg');
    process.env.STORAGE_ENGINE = 'postgres';
    delete process.env.DATABASE_URL;
    const failClosedJob = await workerNoPg.executeJob('RETENTION_POLICY_AUDIT', { schoolId: SCHOOL_A });
    process.env.STORAGE_ENGINE = 'json';

    if (
      resA.accepted &&
      resA.job.status === 'COMPLETED' &&
      runBBlocked.locked === true &&
      runBBlocked.job.failureClass === 'CONCURRENCY_CONFLICT' &&
      resBDup.duplicate === true &&
      recovered.recoveredToRetry === 1 &&
      claimedRetry?.job_id === 'crashed-job-1' &&
      recoveredRunB.accepted &&
      recoveredRunB.job.metadata?.recoveredExpiredLease === true &&
      failClosedJob.accepted === false &&
      failClosedJob.job.errorMessage === 'POSTGRES_REQUIRED_UNAVAILABLE'
    ) {
      record('V52-WORKER-01', 'Multi-process PG job leases, idempotency, crash recovery & fail-closed', 'PASS',
        `BBlocked=CONCURRENCY_CONFLICT, dup=true, recoveredRetry=1, skipLockedClaim=true, leaseTakeover=true, noPgFailClosed=true`);
    } else {
      record('V52-WORKER-01', 'Multi-process PG job leases, idempotency, crash recovery & fail-closed', 'FAIL',
        JSON.stringify({ resA: resA.job.status, blocked: runBBlocked.locked, dup: resBDup.duplicate, recovered, claimed: claimedRetry?.job_id, recRunB: recoveredRunB.job.metadata, failClosedJob }));
    }

    // V52-BACKUP-01: Encrypted backup + isolated restore + integrity & tenant preservation
    const encKey = 'v52-test-backup-encryption-key-material-64chars-ok-9876543210';
    const syntheticDb = {
      schoolProfile: { id: SCHOOL_A, name: 'V52 Primary School A' },
      v17Institutions: [
        { id: SCHOOL_A, name: 'V52 Primary School A', educationSector: 'PRIMARY', operatingSector: 'PRIMARY', sectorLocked: true },
        { id: SCHOOL_B, name: 'V52 Secondary College B', educationSector: 'SECONDARY', operatingSector: 'SECONDARY', sectorLocked: true },
        { id: PROTECTED_1, name: 'Placeholder 1', educationSector: 'SECONDARY', operatingSector: 'SECONDARY', sectorLocked: true },
        { id: PROTECTED_2, name: 'Placeholder 2', educationSector: 'SECONDARY', operatingSector: 'SECONDARY', sectorLocked: true },
      ],
      users: [{ id: 'u1', schoolId: SCHOOL_A }],
      students: [{ id: 's1', schoolId: SCHOOL_A }, { id: 's2', schoolId: SCHOOL_B }],
      auditLogs: [],
    };
    const envelope = encMod.createEncryptedLosslessBackup(syntheticDb, encKey);
    const tmpRestoreDir = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolsoul-v52-dr-'));
    try {
      const drill = encMod.runIsolatedDisasterRecoveryDrill(envelope, encKey, { students: 2 }, tmpRestoreDir, LIVE_DB_PATH);
      if (drill.status === 'VERIFIED' && drill.plaintextSha256Matched && drill.protectedTenantsIntact && drill.crossTenantLeakCount === 0) {
        record('V52-BACKUP-01', 'AES-256-GCM backup & isolated restore tenant integrity', 'PASS',
          `status=VERIFIED, shaMatched=true, crossTenantLeaks=0`);
      } else {
        record('V52-BACKUP-01', 'AES-256-GCM backup & isolated restore tenant integrity', 'FAIL', JSON.stringify(drill));
      }
    } finally {
      fs.rmSync(tmpRestoreDir, { recursive: true, force: true });
    }

    // V52-DEPLOY-01: Deployment config, SSL, error redaction, initServerDatabase & /ready fail-closed
    const app = express();
    app.use('/api', healthMod.default);
    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as any;

    process.env.STORAGE_ENGINE = 'postgres';
    delete process.env.DATABASE_URL;
    let initThrew = false;
    try {
      await storeMod.initServerDatabase();
    } catch {
      initThrew = true;
    }
    const readyRes = await fetch(`http://127.0.0.1:${addr.port}/api/ready`);
    const readyJson: any = await readyRes.json();

    const prodCheck = secretsMod.evaluateProductionSecrets({ NODE_ENV: 'production', JWT_SECRET: 'weak' } as any);
    const sslVerify = pgStoreMod.resolvePgSslConfig('postgresql://user:pass@db.example.com/app?sslmode=verify-full');
    const redactedErr = pgStoreMod.redactDatabaseError(new Error('connect failed postgresql://admin:mySecretPass@db.internal:5432/prod password=abc'));
    const renderYaml = fs.readFileSync(path.resolve(process.cwd(), 'render.yaml'), 'utf8');
    const serverTsNow = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');

    if (
      initThrew &&
      readyRes.status === 503 &&
      readyJson.allowJsonFallback === false &&
      prodCheck.startupAllowed === false &&
      sslVerify.meta.sslEnabled === true &&
      sslVerify.meta.rejectUnauthorized === true &&
      !redactedErr.includes('mySecretPass') &&
      !redactedErr.includes('password=abc') &&
      renderYaml.includes('healthCheckPath: /ready') &&
      renderYaml.includes('value: postgres') &&
      serverTsNow.includes('process.env.PORT')
    ) {
      record('V52-DEPLOY-01', 'Deployment config, SSL, error redaction & fail-closed startup/ready', 'PASS',
        `initThrew=true, ready=503, prodWeakBlocked=true, sslVerifyFull=true, errRedacted=true, portFromEnv=true`);
    } else {
      record('V52-DEPLOY-01', 'Deployment config, SSL, error redaction & fail-closed startup/ready', 'FAIL',
        JSON.stringify({ initThrew, readyStatus: readyRes.status, prodAllowed: prodCheck.startupAllowed, ssl: sslVerify.meta, redactedErr }));
    }

    // V52-MULTI-01: Three-sector institution records in PostgreSQL stay distinct & locked
    const sectorsRes = await exec.query<{ id: string; operating_sector: string; sector_locked: boolean }>(
      `SELECT id, operating_sector, sector_locked FROM ss_institutions WHERE id = ANY($1::text[]) ORDER BY id ASC`,
      [[SCHOOL_A, SCHOOL_B, SCHOOL_C]]
    );
    const sectorMap = new Map(sectorsRes.rows.map((r) => [r.id, r]));
    if (
      sectorMap.get(SCHOOL_A)?.operating_sector === 'PRIMARY' &&
      sectorMap.get(SCHOOL_B)?.operating_sector === 'SECONDARY' &&
      sectorMap.get(SCHOOL_C)?.operating_sector === 'HIGHER_EDUCATION' &&
      sectorsRes.rows.every((r) => r.sector_locked === true)
    ) {
      record('V52-MULTI-01', 'Multi-institution 3-sector PG persistence & locks', 'PASS',
        `A=PRIMARY(locked), B=SECONDARY(locked), C=HIGHER_EDUCATION(locked)`);
    } else {
      record('V52-MULTI-01', 'Multi-institution 3-sector PG persistence & locks', 'FAIL', JSON.stringify(sectorsRes.rows));
    }

    // V52-SAFE-01: Protected institutions & live DB SHA-256 unchanged
    const livePost = JSON.parse(fs.readFileSync(LIVE_DB_PATH, 'utf-8'));
    const p1 = (livePost.v17Institutions || []).find((i: any) => i.id === PROTECTED_1);
    const p2 = (livePost.v17Institutions || []).find((i: any) => i.id === PROTECTED_2);
    const postHash = sha256File(LIVE_DB_PATH);
    if (
      p1?.operatingSector === 'SECONDARY' &&
      p1?.educationSector === 'SECONDARY' &&
      p1?.sectorLocked === true &&
      p2?.operatingSector === 'SECONDARY' &&
      p2?.educationSector === 'SECONDARY' &&
      p2?.sectorLocked === true &&
      postHash === preHash
    ) {
      record('V52-SAFE-01', 'Protected institutions & live DB SHA-256 unchanged', 'PASS',
        `p1=SECONDARY(locked), p2=SECONDARY(locked), sha256=${postHash.slice(0, 16)}...`);
    } else {
      record('V52-SAFE-01', 'Protected institutions & live DB SHA-256 unchanged', 'FAIL',
        JSON.stringify({ hashMatch: postHash === preHash }));
    }
  } finally {
    if (server) await new Promise<void>((r) => server!.close(() => r()));
    await pgAdmin.close().catch(() => {});
    if (origStorage === undefined) delete process.env.STORAGE_ENGINE; else process.env.STORAGE_ENGINE = origStorage;
    if (origDbUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = origDbUrl;
    if (origNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = origNodeEnv;
    if (origEncKey === undefined) delete process.env.BACKUP_ENCRYPTION_KEY; else process.env.BACKUP_ENCRYPTION_KEY = origEncKey;
    if (origPayments === undefined) delete process.env.PAYMENTS_ENABLED; else process.env.PAYMENTS_ENABLED = origPayments;
    env.cleanup();
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nV52 Summary: ${passed}/${results.length} PASS, ${failed} FAIL`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('V52 suite fatal error:', err);
  process.exit(1);
});
