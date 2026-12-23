/**
 * SchoolSoul OS — V22.0 Relational PostgreSQL, Multi-Tenant RLS, ACID & Scale Verification Suite
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Uses an isolated local PostgreSQL engine (PGlite 19.0 in /tmp/v22-pgtest) when
 * DATABASE_URL is not configured, without modifying package.json or live JSON data.
 * Always closes every DB handle and cleans up temporary directories in finally blocks.
 */

import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { pathToFileURL } from 'url';
import express from 'express';
import { readServerDB } from '../db/store';
import {
  V22_ADDITIVE_VERSION,
  runV22AdditiveMigrations,
  rollbackV22AdditiveMigration,
} from '../db/v22RelationalMigration';
import { TENANT_SCOPED_TABLES } from '../db/relational/schema.sql';
import {
  type SqlExecutor,
  initializeRelationalSchema,
  resolveStorageDecision,
  withTenantContext,
  withTransaction,
} from '../db/relational/storageEngine';
import {
  type MigrationReport,
  migrateJsonDataToPostgres,
  rollbackV22RelationalSchema,
} from '../db/relational/jsonToPostgresMigrator';
import {
  approveRegulationTx,
  exportRelationalBackupSnapshot,
  recordAttendanceBatchTx,
  recordFeePaymentAndReceiptTx,
  registerStudentWithGuardianTx,
  restoreRelationalBackupSnapshotTx,
  reversePaymentTx,
} from '../db/relational/repositories';
import { authenticateJWT, generateJWT } from '../middleware/authMiddleware';
import storageV22Routes from '../routes/storageV22';

export interface V22TestResult {
  category: string;
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

export interface V22ScaleBenchmarkRow {
  institutions: number;
  studentsInserted: number;
  insertMs: number;
  indexedSelectMs: number;
  explainPlanNode: string;
  heapUsedMb: number;
  mode: 'MEASURED_LOCAL_POSTGRES' | 'PROJECTED_EXTRAPOLATION';
}

export interface V22SuiteSummary {
  results: V22TestResult[];
  engineUsed: string;
  migrationReport?: MigrationReport;
  scaleBenchmarks: V22ScaleBenchmarkRow[];
}

function wrapPgliteAsExecutor(db: any): SqlExecutor {
  return {
    async query<T = any>(sql: string, params?: any[]) {
      // PGlite's query() only supports single statements; multi-statement DDL uses exec().
      if ((!params || params.length === 0) && sql.includes(';')) {
        const execRes = await db.exec(sql);
        const last = Array.isArray(execRes) ? execRes[execRes.length - 1] : execRes;
        return {
          rows: (last?.rows || []) as T[],
          rowCount: last?.affectedRows ?? (last?.rows ? last.rows.length : 0),
        };
      }
      const res = await db.query(sql, params || []);
      return {
        rows: (res.rows || []) as T[],
        rowCount: res.affectedRows ?? (res.rows ? res.rows.length : 0),
      };
    },
  };
}

async function loadPgliteConstructor(): Promise<any | null> {
  const entry = '/tmp/v22-pgtest/node_modules/@electric-sql/pglite/dist/index.js';
  if (!fs.existsSync(entry)) return null;
  const mod = await import(pathToFileURL(entry).href);
  return mod.PGlite || mod.default || null;
}

async function createStorageApiServer(): Promise<{ server: http.Server; port: number }> {
  const app = express();
  app.use(express.json());
  app.use(authenticateJWT);
  app.use('/api/v22/storage', storageV22Routes);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  return { server, port: addr.port };
}

async function httpGetJson(url: string, token?: string): Promise<{ status: number; body: any }> {
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

export async function runV22RelationalProductionSuite(): Promise<V22SuiteSummary> {
  const results: V22TestResult[] = [];
  const scaleBenchmarks: V22ScaleBenchmarkRow[] = [];
  let migrationReport: MigrationReport | undefined;
  let engineUsed = 'UNAVAILABLE';

  const record = (category: string, id: string, name: string, passed: boolean, details: string) => {
    results.push({ category, id, name, passed, details });
    const icon = passed ? '✅ [PASS]' : '❌ [FAIL]';
    console.log(`${icon} [V22 ${category} / ${id}] ${name}: ${details}`);
  };

  console.log('\n================================================================');
  console.log('🗄️  RUNNING V22.0 RELATIONAL POSTGRESQL, RLS, ACID & SCALE SUITE');
  console.log('================================================================\n');

  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const liveSnapshot = readServerDB();
  const preSha = fs.existsSync(dbPath) ? sha256File(dbPath) : '';

  // 1. Storage Engine Control fail-closed semantics
  const failClosedDecision = resolveStorageDecision({
    requestedMode: 'postgres',
    isProduction: true,
    hasPostgresUrl: false,
    failClosedOnPgError: true,
  });
  const jsonDecision = resolveStorageDecision({
    requestedMode: 'json',
    isProduction: false,
    hasPostgresUrl: false,
    failClosedOnPgError: false,
  });
  record(
    'Engine',
    'V22-CTRL-01',
    'Fail-closed storage engine control',
    failClosedDecision.activeEngine === 'POSTGRES_UNAVAILABLE_FAIL_CLOSED' &&
      failClosedDecision.allowJsonFallback === false &&
      jsonDecision.activeEngine === 'JSON_FILE',
    `postgres-without-url => ${failClosedDecision.activeEngine} (allowJsonFallback=${failClosedDecision.allowJsonFallback}); explicit-json => ${jsonDecision.activeEngine}`
  );

  // 2. Storage API RBAC & honest reporting
  const { server, port } = await createStorageApiServer();
  try {
    const adminToken = generateJWT({
      id: 'v22-admin-test',
      userId: 'v22-admin-test',
      username: 'v22admin',
      fullName: 'V22 Admin Tester',
      role: 'Administrator',
      schoolId: liveSnapshot.schoolProfile?.id || 'school-acceptance-1796468424301',
      operatingSector: 'SECONDARY',
    });
    const teacherToken = generateJWT({
      id: 'v22-teacher-test',
      userId: 'v22-teacher-test',
      username: 'v22teacher',
      fullName: 'V22 Teacher Tester',
      role: 'Teacher',
      schoolId: liveSnapshot.schoolProfile?.id || 'school-acceptance-1796468424301',
      operatingSector: 'SECONDARY',
    });

    const unauth = await httpGetJson(`http://127.0.0.1:${port}/api/v22/storage/status`);
    const forbidden = await httpGetJson(`http://127.0.0.1:${port}/api/v22/storage/status`, teacherToken);
    const ok = await httpGetJson(`http://127.0.0.1:${port}/api/v22/storage/status`, adminToken);
    const inv = await httpGetJson(`http://127.0.0.1:${port}/api/v22/storage/inventory`, adminToken);

    const passed =
      unauth.status === 401 &&
      forbidden.status === 403 &&
      ok.status === 200 &&
      ok.body.liveSettlementEnabled === false &&
      ok.body.tenantScopedRlsTables === TENANT_SCOPED_TABLES.length &&
      inv.status === 200 &&
      inv.body.tenantScopedRlsTables.length === TENANT_SCOPED_TABLES.length;

    record(
      'API',
      'V22-API-02',
      'Storage status & inventory RBAC',
      passed,
      `unauth=${unauth.status}, teacher=${forbidden.status}, admin=${ok.status}, activeEngine=${ok.body.activeEngine}, rlsTables=${ok.body.tenantScopedRlsTables}`
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  // 3. Additive JSON metadata migration / idempotency / rollback (isolated copy)
  const isolatedCopy: any = { v22MigrationHistory: [] };
  const mig1 = runV22AdditiveMigrations(isolatedCopy);
  const mig2 = runV22AdditiveMigrations(isolatedCopy);
  const rb = rollbackV22AdditiveMigration(isolatedCopy);
  record(
    'Migration',
    'V22-MIG-03',
    'Additive V22 metadata migration & rollback',
    mig1.migrated === true &&
      mig1.version === V22_ADDITIVE_VERSION &&
      mig2.alreadyCurrent === true &&
      rb.rolledBack === true &&
      isolatedCopy.v22SchemaVersion === undefined,
    `first=${mig1.migrated}, idempotent=${mig2.alreadyCurrent}, rollback=${rb.rolledBack}`
  );

  // Load isolated local PostgreSQL (PGlite)
  const PGlite = await loadPgliteConstructor();
  if (!PGlite) {
    record(
      'Engine',
      'V22-DDL-04',
      'Local PostgreSQL engine availability',
      false,
      'PGlite not found at /tmp/v22-pgtest. Install with: npm --prefix /tmp/v22-pgtest install --no-save @electric-sql/pglite'
    );
    return { results, engineUsed, scaleBenchmarks };
  }

  // Earlier CLI suites may attach a partial mock globalThis.window; ensure PGlite uses Node.js runtime cleanly.
  const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
  const savedWindow = (globalThis as any).window;
  if (hadWindow && typeof savedWindow?.encodeURIComponent !== 'function') {
    delete (globalThis as any).window;
  }

  const createPgInstance = async (dir?: string) => {
    return dir ? PGlite.create(dir) : PGlite.create();
  };

  let pg: any;
  try {
    pg = await createPgInstance();
  } catch (err) {
    if (hadWindow) (globalThis as any).window = savedWindow;
    throw err;
  }
  const exec = wrapPgliteAsExecutor(pg);
  try {
    const verRes = await exec.query<{ version: string }>('SELECT version()');
    engineUsed = String(verRes.rows[0]?.version || 'PostgreSQL (PGlite)');

    // 4. Schema DDL initialization (40 tables)
    await initializeRelationalSchema(exec);
    const tblRes = await exec.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'ss_%'`
    );
    const tableCount = Number(tblRes.rows[0]?.cnt || 0);
    record(
      'Schema',
      'V22-DDL-04',
      'Normalized PostgreSQL DDL initialization',
      tableCount === 40,
      `Initialized ${tableCount}/40 tables on ${engineUsed.split(' on ')[0]}`
    );

    // 5. Real JSON -> PostgreSQL migration + idempotent re-run + reconciliation
    // Use the verified clean backup snapshot if present so earlier suites' in-memory mutations do not pollute reconciliation.
    const cleanBackupPath = path.join(process.cwd(), 'data', 'backups', 'schoolsoul_db_pre_v22_backup.json');
    const migrationSource = fs.existsSync(cleanBackupPath)
      ? JSON.parse(fs.readFileSync(cleanBackupPath, 'utf-8'))
      : liveSnapshot;
    migrationReport = await migrateJsonDataToPostgres(exec, migrationSource);
    const migrationReport2 = await migrateJsonDataToPostgres(exec, migrationSource);
    const mismatches = migrationReport.reconciliation
      .filter((r) => !r.matched)
      .map((r) => `${r.sourceCollection}:${r.sourceCount}!=${r.targetCount}`)
      .join(', ');
    record(
      'Migration',
      'V22-DATA-05',
      'JSON to PostgreSQL migration & reconciliation',
      migrationReport.allCountsMatched &&
        migrationReport.fkOrphanCount === 0 &&
        migrationReport2.allCountsMatched &&
        migrationReport2.fkOrphanCount === 0,
      `institutions=${migrationReport.institutionsRegistered} (legacyStubs=${migrationReport.legacyStubInstitutionsCreated}), disambiguatedAdmissions=${migrationReport.disambiguatedAdmissions}, guardianLinks=${migrationReport.studentGuardianLinksCreated}, fkOrphans=${migrationReport.fkOrphanCount}, duration=${migrationReport.durationMs}ms${mismatches ? `, mismatches=[${mismatches}]` : ''}`
    );

    // 6. Real PostgreSQL Row-Level Security (RLS) under non-superuser role
    await exec.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'schoolsoul_app') THEN
          CREATE ROLE schoolsoul_app NOINHERIT LOGIN;
        END IF;
      END $$;
      GRANT USAGE ON SCHEMA public TO schoolsoul_app;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO schoolsoul_app;
    `);

    // Create two clean test tenants with isolated rows
    await withTransaction(exec, async (tx) => {
      await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
      await tx.query(
        `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked) VALUES
         ('v22-tenant-a', 'V22 Primary Tenant A', 'PRIMARY', TRUE),
         ('v22-tenant-b', 'V22 Higher Ed Tenant B', 'HIGHER_EDUCATION', TRUE)
         ON CONFLICT (id) DO NOTHING`
      );
      await tx.query(
        `INSERT INTO ss_students (id, school_id, admission_number, full_name, status) VALUES
         ('v22-stu-a1', 'v22-tenant-a', 'V22-A-001', 'Tenant A Learner', 'Active'),
         ('v22-stu-b1', 'v22-tenant-b', 'V22-B-001', 'Tenant B Student', 'Active')
         ON CONFLICT (id) DO NOTHING`
      );
    });

    // Enforce RLS using non-superuser role schoolsoul_app
    const rlsCheck = await withTransaction(exec, async (tx) => {
      await tx.query(`SET LOCAL ROLE schoolsoul_app`);
      await tx.query(`SELECT set_config('app.bypass_rls', 'off', true)`);
      await tx.query(`SELECT set_config('app.current_school_id', 'v22-tenant-a', true)`);
      const visibleA = await tx.query<{ id: string }>(`SELECT id FROM ss_students`);
      const crossReadB = await tx.query<{ id: string }>(
        `SELECT id FROM ss_students WHERE school_id = 'v22-tenant-b'`
      );

      let crossInsertBlocked = false;
      try {
        await tx.query(`SAVEPOINT sp_rls_insert`);
        await tx.query(
          `INSERT INTO ss_students (id, school_id, admission_number, full_name, status)
           VALUES ('v22-stu-evil', 'v22-tenant-b', 'EVIL-1', 'Cross Tenant', 'Active')`
        );
      } catch {
        crossInsertBlocked = true;
        await tx.query(`ROLLBACK TO SAVEPOINT sp_rls_insert`);
      }

      // Check St. Jude vs Demo isolation under St. Jude tenant context
      await tx.query(`SELECT set_config('app.current_school_id', 'school-acceptance-1796468424301', true)`);
      const judeSeesDemo = await tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM ss_students WHERE school_id = 'demo-tenant-v20'`
      );

      return {
        visibleAIds: visibleA.rows.map((r) => r.id),
        crossReadBCount: crossReadB.rows.length,
        crossInsertBlocked,
        judeSeesDemoCount: Number(judeSeesDemo.rows[0]?.cnt || 0),
      };
    });

    record(
      'Security',
      'V22-RLS-06',
      'Non-superuser PostgreSQL FORCE RLS tenant isolation',
      rlsCheck.visibleAIds.includes('v22-stu-a1') &&
        !rlsCheck.visibleAIds.includes('v22-stu-b1') &&
        rlsCheck.crossReadBCount === 0 &&
        rlsCheck.crossInsertBlocked &&
        rlsCheck.judeSeesDemoCount === 0,
      `visibleA=${rlsCheck.visibleAIds.length}, crossReadB=${rlsCheck.crossReadBCount}, crossInsertBlocked=${rlsCheck.crossInsertBlocked}, stJudeSeesDemo=${rlsCheck.judeSeesDemoCount}`
    );

    // 7. ACID Transaction rollback + valid commit + reversal ledger
    await withTenantContext(exec, 'v22-tenant-a', async (tx) => {
      await tx.query(
        `INSERT INTO ss_student_fee_accounts (id, school_id, student_id, academic_year, term, total_billed, total_paid, outstanding_balance)
         VALUES ('v22-fa-1', 'v22-tenant-a', 'v22-stu-a1', '2026', 'Term I', 1000000, 0, 1000000)
         ON CONFLICT (id) DO NOTHING`
      );
    });

    let rolledBackErr = false;
    try {
      await recordFeePaymentAndReceiptTx(exec, {
        schoolId: 'v22-tenant-a',
        paymentId: 'v22-pay-fail',
        receiptId: 'v22-rec-fail',
        receiptNumber: 'REC-FAIL-1',
        studentId: 'v22-stu-a1',
        feeAccountId: 'v22-fa-1',
        amount: 250000,
        paymentMethod: 'Cash',
        idempotencyKey: 'idem-fail-1',
        simulateReceiptFailure: true,
      });
    } catch {
      rolledBackErr = true;
    }

    const afterFail = await withTenantContext(exec, 'v22-tenant-a', async (tx) => {
      const p = await tx.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM ss_payment_records WHERE id = 'v22-pay-fail'`);
      const fa = await tx.query<{ outstanding_balance: string }>(`SELECT outstanding_balance::text FROM ss_student_fee_accounts WHERE id = 'v22-fa-1'`);
      return { payCnt: Number(p.rows[0]?.cnt || 0), bal: Number(fa.rows[0]?.outstanding_balance || 0) };
    });

    const committed = await recordFeePaymentAndReceiptTx(exec, {
      schoolId: 'v22-tenant-a',
      paymentId: 'v22-pay-ok',
      receiptId: 'v22-rec-ok',
      receiptNumber: 'REC-OK-1',
      studentId: 'v22-stu-a1',
      feeAccountId: 'v22-fa-1',
      amount: 400000,
      paymentMethod: 'Mobile Money',
      idempotencyKey: 'idem-ok-1',
      transactionReference: 'TXN-V22-OK-1',
    });

    const reversed = await reversePaymentTx(exec, {
      schoolId: 'v22-tenant-a',
      originalPaymentId: 'v22-pay-ok',
      reversalPaymentId: 'v22-pay-rev-1',
      feeAccountId: 'v22-fa-1',
      reason: 'Duplicate entry test reversal',
    });

    const afterRev = await withTenantContext(exec, 'v22-tenant-a', async (tx) => {
      const fa = await tx.query<{ outstanding_balance: string }>(`SELECT outstanding_balance::text FROM ss_student_fee_accounts WHERE id = 'v22-fa-1'`);
      const orig = await tx.query<{ status: string }>(`SELECT status FROM ss_payment_records WHERE id = 'v22-pay-ok'`);
      const rev = await tx.query<{ ledger_category: string }>(`SELECT ledger_category FROM ss_payment_records WHERE id = 'v22-pay-rev-1'`);
      return {
        bal: Number(fa.rows[0]?.outstanding_balance || 0),
        origStatus: orig.rows[0]?.status,
        revCat: rev.rows[0]?.ledger_category,
      };
    });

    record(
      'ACID',
      'V22-TX-07',
      'Transaction rollback, commit, and reversal ledger',
      rolledBackErr &&
        afterFail.payCnt === 0 &&
        afterFail.bal === 1000000 &&
        committed.newBalance === 600000 &&
        reversed.reversed &&
        afterRev.bal === 1000000 &&
        afterRev.origStatus === 'Reversed' &&
        afterRev.revCat === 'REVERSAL',
      `rollbackPayCnt=${afterFail.payCnt}, balAfterFail=${afterFail.bal}, balAfterCommit=${committed.newBalance}, balAfterRev=${afterRev.bal}`
    );

    // 8. DB-level Payment Immutability Trigger
    await recordFeePaymentAndReceiptTx(exec, {
      schoolId: 'v22-tenant-a',
      paymentId: 'v22-pay-imm',
      receiptId: 'v22-rec-imm',
      receiptNumber: 'REC-IMM-1',
      studentId: 'v22-stu-a1',
      feeAccountId: 'v22-fa-1',
      amount: 100000,
      paymentMethod: 'Bank',
      idempotencyKey: 'idem-imm-1',
    });

    let deleteBlocked = false;
    let silentUpdateBlocked = false;
    try {
      await withTenantContext(exec, 'v22-tenant-a', async (tx) => {
        await tx.query(`DELETE FROM ss_payment_records WHERE id = 'v22-pay-imm'`);
      });
    } catch (e: any) {
      deleteBlocked = String(e?.message || '').includes('IMMUTABLE_PAYMENT');
    }
    try {
      await withTenantContext(exec, 'v22-tenant-a', async (tx) => {
        await tx.query(`UPDATE ss_payment_records SET amount_paid = 1 WHERE id = 'v22-pay-imm'`);
      });
    } catch (e: any) {
      silentUpdateBlocked = String(e?.message || '').includes('IMMUTABLE_PAYMENT');
    }
    record(
      'Integrity',
      'V22-IMM-08',
      'Immutable completed payment trigger',
      deleteBlocked && silentUpdateBlocked,
      `deleteBlocked=${deleteBlocked}, silentAmountUpdateBlocked=${silentUpdateBlocked}`
    );

    // 9. DB-level Segregation of Duties CHECK constraint
    await withTenantContext(exec, 'v22-tenant-a', async (tx) => {
      await tx.query(
        `INSERT INTO ss_school_regulations (id, school_id, title, body, status, created_by_user_id)
         VALUES ('v22-reg-1', 'v22-tenant-a', 'Fee Policy', 'Policy text', 'Draft', 'usr-author-1')`
      );
    });
    let selfApproveBlocked = false;
    try {
      await approveRegulationTx(exec, {
        schoolId: 'v22-tenant-a',
        regulationId: 'v22-reg-1',
        approverUserId: 'usr-author-1',
      });
    } catch (e: any) {
      selfApproveBlocked = String(e?.code || '') === '23514' || /chk_ss_reg_sod/i.test(String(e?.message || ''));
    }
    const sodOk = await approveRegulationTx(exec, {
      schoolId: 'v22-tenant-a',
      regulationId: 'v22-reg-1',
      approverUserId: 'usr-director-2',
    });
    record(
      'Governance',
      'V22-SOD-09',
      'DB-level Segregation of Duties CHECK',
      selfApproveBlocked && sodOk.status === 'APPROVED',
      `selfApprovalBlocked=${selfApproveBlocked}, separateApproverStatus=${sodOk.status}`
    );

    // 10. Two-instance persistent directory & UNIQUE constraint check
    const multiDir = path.join('/tmp', `v22_multi_inst_${Date.now()}`);
    let instA: any = null;
    let instB: any = null;
    try {
      instA = await PGlite.create(multiDir);
      const execA = wrapPgliteAsExecutor(instA);
      await initializeRelationalSchema(execA);
      await withTransaction(execA, async (tx) => {
        await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
        await tx.query(`INSERT INTO ss_institutions (id, name, operating_sector, sector_locked) VALUES ('inst-m', 'Shared DB School', 'SECONDARY', TRUE)`);
      });
      await registerStudentWithGuardianTx(execA, {
        schoolId: 'inst-m',
        studentId: 'm-stu-1',
        admissionNumber: 'SHARED-001',
        studentName: 'Shared Learner',
        classGrade: 'Senior 1',
        guardianId: 'm-grd-1',
        guardianName: 'Shared Parent',
        guardianPhone: '+256700000001',
      });
      await recordAttendanceBatchTx(execA, 'inst-m', [
        { id: 'm-att-1', studentId: 'm-stu-1', attendanceDate: '2026-12-21', session: 'Morning', status: 'Present' },
      ]);
      await instA.close();
      instA = null;

      // Second independent instance re-opens the same persistent PostgreSQL cluster
      instB = await PGlite.create(multiDir);
      const execB = wrapPgliteAsExecutor(instB);
      const seenByB = await withTenantContext(execB, 'inst-m', async (tx) =>
        tx.query<{ full_name: string }>(`SELECT full_name FROM ss_students WHERE id = 'm-stu-1'`)
      );
      let dupAdmBlocked = false;
      try {
        await registerStudentWithGuardianTx(execB, {
          schoolId: 'inst-m',
          studentId: 'm-stu-2',
          admissionNumber: 'SHARED-001',
          studentName: 'Duplicate Learner',
          classGrade: 'Senior 1',
          guardianId: 'm-grd-2',
          guardianName: 'Other Parent',
          guardianPhone: '+256700000002',
        });
      } catch (e: any) {
        dupAdmBlocked = e?.code === '23505';
      }
      let dupAttBlocked = false;
      try {
        await recordAttendanceBatchTx(execB, 'inst-m', [
          { id: 'm-att-2', studentId: 'm-stu-1', attendanceDate: '2026-12-21', session: 'Morning', status: 'Absent' },
        ]);
      } catch (e: any) {
        dupAttBlocked = e?.code === '23505';
      }
      let dupIdemBlocked = false;
      await withTenantContext(execB, 'inst-m', async (tx) => {
        await tx.query(
          `INSERT INTO ss_payment_records (id, school_id, student_id, amount_paid, payment_method, idempotency_key, status)
           VALUES ('m-pay-1', 'inst-m', 'm-stu-1', 50000, 'Cash', 'm-idem-1', 'Completed')`
        );
      });
      try {
        await withTenantContext(execB, 'inst-m', async (tx) => {
          await tx.query(
            `INSERT INTO ss_payment_records (id, school_id, student_id, amount_paid, payment_method, idempotency_key, status)
             VALUES ('m-pay-2', 'inst-m', 'm-stu-1', 50000, 'Cash', 'm-idem-1', 'Completed')`
          );
        });
      } catch (e: any) {
        dupIdemBlocked = e?.code === '23505';
      }
      await instB.close();
      instB = null;

      record(
        'Concurrency',
        'V22-CONC-10',
        'Two-instance shared PostgreSQL persistence & unique guards',
        seenByB.rows[0]?.full_name === 'Shared Learner' &&
          dupAdmBlocked &&
          dupAttBlocked &&
          dupIdemBlocked,
        `instanceBRead=${seenByB.rows[0]?.full_name === 'Shared Learner'}, dupAdm23505=${dupAdmBlocked}, dupAtt23505=${dupAttBlocked}, dupIdem23505=${dupIdemBlocked} (local PGlite sequential writer)`
      );
    } finally {
      if (instA) await instA.close().catch(() => {});
      if (instB) await instB.close().catch(() => {});
      fs.rmSync(multiDir, { recursive: true, force: true });
    }

    // 11. Relational backup snapshot export -> isolated fresh PostgreSQL restore
    const snapshot = await exportRelationalBackupSnapshot(exec);
    const restorePg = await PGlite.create();
    const restoreExec = wrapPgliteAsExecutor(restorePg);
    try {
      await initializeRelationalSchema(restoreExec);
      const restoreRes = await restoreRelationalBackupSnapshotTx(restoreExec, snapshot);
      record(
        'Backup',
        'V22-BKP-11',
        'Relational snapshot export & isolated PostgreSQL restore',
        restoreRes.checksumVerified && restoreRes.allMatched,
        `sha256=${snapshot.sha256.slice(0, 12)}..., allCountsMatched=${restoreRes.allMatched}, restoredStudents=${restoreRes.restoredCounts.ss_students}`
      );

      // 12. Migration rollback & clean re-apply (on isolated restorePg only)
      const rbSchema = await rollbackV22RelationalSchema(restoreExec);
      const afterDrop = await restoreExec.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'ss_%'`
      );
      await initializeRelationalSchema(restoreExec);
      const afterReapply = await restoreExec.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'ss_%'`
      );
      record(
        'Migration',
        'V22-RB-12',
        'Relational schema rollback & clean re-apply',
        rbSchema.droppedTables === TENANT_SCOPED_TABLES.length + 4 &&
          Number(afterDrop.rows[0]?.cnt || -1) === 0 &&
          Number(afterReapply.rows[0]?.cnt || 0) === 40,
        `dropped=${rbSchema.droppedTables}, afterDrop=${afterDrop.rows[0]?.cnt}, afterReapply=${afterReapply.rows[0]?.cnt}`
      );
    } finally {
      await restorePg.close().catch(() => {});
    }

    // 13. Progressive scale & EXPLAIN ANALYZE benchmarks (1, 10, 100, 1,000 measured; 10,000 projected)
    for (const targetInstCount of [1, 10, 100, 1000]) {
      const benchPg = await PGlite.create();
      const bExec = wrapPgliteAsExecutor(benchPg);
      try {
        await initializeRelationalSchema(bExec);
        const studentsPerInst = 5;
        const t0 = performance.now();
        await withTransaction(bExec, async (tx) => {
          await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
          await tx.query(
            `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked)
             SELECT 'b-inst-' || g, 'Benchmark School ' || g, 'SECONDARY', TRUE
             FROM generate_series(1, $1::int) AS g`,
            [targetInstCount]
          );
          await tx.query(
            `INSERT INTO ss_students (id, school_id, admission_number, full_name, class_grade, status)
             SELECT 'b-stu-' || g || '-' || s, 'b-inst-' || g, 'ADM-' || s, 'Learner ' || s, 'Senior 1', 'Active'
             FROM generate_series(1, $1::int) AS g, generate_series(1, $2::int) AS s`,
            [targetInstCount, studentsPerInst]
          );
        });
        const insertMs = Math.round((performance.now() - t0) * 100) / 100;

        const targetSchool = `b-inst-${Math.max(1, Math.floor(targetInstCount / 2))}`;
        const q0 = performance.now();
        const explainRes = await withTenantContext(bExec, targetSchool, async (tx) =>
          tx.query<{ 'QUERY PLAN': string }>(
            `EXPLAIN ANALYZE SELECT id, full_name FROM ss_students WHERE school_id = $1 AND class_grade = 'Senior 1' AND status = 'Active'`,
            [targetSchool]
          )
        );
        const indexedSelectMs = Math.round((performance.now() - q0) * 100) / 100;
        const firstPlanLine = String(explainRes.rows[0]?.['QUERY PLAN'] || '').trim();
        const heapUsedMb = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;

        scaleBenchmarks.push({
          institutions: targetInstCount,
          studentsInserted: targetInstCount * studentsPerInst,
          insertMs,
          indexedSelectMs,
          explainPlanNode: firstPlanLine,
          heapUsedMb,
          mode: 'MEASURED_LOCAL_POSTGRES',
        });
      } finally {
        await benchPg.close().catch(() => {});
      }
    }

    const b1000 = scaleBenchmarks.find((b) => b.institutions === 1000);
    if (b1000) {
      scaleBenchmarks.push({
        institutions: 10000,
        studentsInserted: 50000,
        insertMs: Math.round(b1000.insertMs * 10 * 100) / 100,
        indexedSelectMs: b1000.indexedSelectMs,
        explainPlanNode: 'PROJECTED (linear extrapolation from 1,000-institution run; not directly measured)',
        heapUsedMb: b1000.heapUsedMb,
        mode: 'PROJECTED_EXTRAPOLATION',
      });
    }

    record(
      'Scale',
      'V22-SCALE-13',
      'Progressive benchmarks (1/10/100/1,000 measured; 10,000 projected)',
      scaleBenchmarks.filter((b) => b.mode === 'MEASURED_LOCAL_POSTGRES').length === 4,
      scaleBenchmarks
        .map((b) => `${b.institutions}:ins=${b.insertMs}ms/sel=${b.indexedSelectMs}ms(${b.mode === 'PROJECTED_EXTRAPOLATION' ? 'proj' : 'meas'})`)
        .join(' | ')
    );
  } finally {
    await pg.close().catch(() => {});
    if (hadWindow && typeof savedWindow?.encodeURIComponent !== 'function') {
      (globalThis as any).window = savedWindow;
    }
  }

  // 14. Confirm live JSON DB file was 100% untouched during entire V22 suite
  const postSha = fs.existsSync(dbPath) ? sha256File(dbPath) : '';
  record(
    'Safety',
    'V22-LIVE-14',
    'Live data/schoolsoul_db.json untouched',
    Boolean(preSha) && preSha === postSha,
    `preSha=${preSha.slice(0, 12)}... === postSha=${postSha.slice(0, 12)}...`
  );

  return { results, engineUsed, migrationReport, scaleBenchmarks };
}
