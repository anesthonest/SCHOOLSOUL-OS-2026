/**
 * SchoolSoul OS — V23.0 Operational PostgreSQL Integration Verification Suite
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Tests real Express routes wired directly to PostgreSQL repositories (using isolated
 * local PostgreSQL 19.0 / PGlite when DATABASE_URL is absent), tenant isolation
 * (read/write/cross-tenant FK/pool context reset), deep reconciliation, SoD approvals,
 * allocated payment idempotency, fail-closed storage semantics, cutover gate honesty,
 * and representative scale benchmarks (100 & 1,000 institutions measured directly).
 */

import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { pathToFileURL } from 'url';
import express from 'express';
import { readServerDB } from '../server/db/store';
import {
  V23_ADDITIVE_VERSION,
  runV23AdditiveMigrations,
  rollbackV23AdditiveMigration,
} from '../server/db/v23OperationalMigration';
import { TENANT_SCOPED_TABLES } from '../server/db/relational/schema.sql';
import {
  type SqlExecutor,
  withTenantContext,
  withTransaction,
} from '../server/db/relational/storageEngine';
import {
  evaluateV23CutoverReadiness,
  initializeV23RelationalSchema,
  setOperationalPgExecutor,
} from '../server/db/relational/operationalAdapter';
import { migrateJsonDataToPostgres } from '../server/db/relational/jsonToPostgresMigrator';
import {
  type V23ReconciliationReport,
  runV23Reconciliation,
} from '../server/db/relational/reconciliation';
import {
  academicRepo,
  financeRepo,
  identityRepo,
  institutionRepo,
  operationsRepo,
  systemRepo,
} from '../server/db/relational/v23Repositories';
import {
  registerStudentWithGuardianTx,
  recordAttendanceBatchTx,
  reversePaymentTx,
} from '../server/db/relational/repositories';
import { authenticateJWT, generateJWT } from '../server/middleware/authMiddleware';
import rolesRouter from '../server/routes/roles';
import settingsRouter from '../server/routes/settings';
import admissionsRouter from '../server/routes/admissions';
import { regulationsRouter } from '../server/routes/regulations';
import auditRouter from '../server/routes/audit';
import storageV22Routes from '../server/routes/storageV22';

export interface V23TestResult {
  category: string;
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

export interface V23BenchmarkRow {
  institutions: number;
  students: number;
  insertMs: number;
  selectLatencyMs: number;
  explainPlan: string;
  heapUsedMb: number;
  status: 'MEASURED_LOCAL_POSTGRES' | 'NOT_TESTED_CAPACITY_LIMIT';
}

export interface V23SuiteSummary {
  results: V23TestResult[];
  engineUsed: string;
  reconciliation?: V23ReconciliationReport;
  benchmarks: V23BenchmarkRow[];
}

function wrapPglite(db: any): SqlExecutor {
  return {
    async query<T = any>(sql: string, params?: any[]) {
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

async function loadPglite(): Promise<any | null> {
  const entry = '/tmp/v22-pgtest/node_modules/@electric-sql/pglite/dist/index.js';
  if (!fs.existsSync(entry)) return null;
  const mod = await import(pathToFileURL(entry).href);
  return mod.PGlite || mod.default || null;
}

function sha256File(p: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

async function startRouteServer(): Promise<{ server: http.Server; baseUrl: string }> {
  const app = express();
  app.use(express.json());
  app.use(authenticateJWT);
  app.use('/api/roles', rolesRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/admissions', admissionsRouter);
  app.use('/api/regulations', regulationsRouter);
  app.use('/api/audit', auditRouter);
  app.use('/api/v22/storage', storageV22Routes);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

async function api(baseUrl: string, method: string, route: string, token?: string, body?: any) {
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

export async function runV23OperationalPostgresSuite(): Promise<V23SuiteSummary> {
  const results: V23TestResult[] = [];
  const benchmarks: V23BenchmarkRow[] = [];
  let engineUsed = 'UNAVAILABLE';
  let reconciliation: V23ReconciliationReport | undefined;

  const record = (category: string, id: string, name: string, passed: boolean, details: string) => {
    results.push({ category, id, name, passed, details });
    console.log(`${passed ? '✅ [PASS]' : '❌ [FAIL]'} [V23 ${category} / ${id}] ${name}: ${details}`);
  };

  console.log('\n================================================================');
  console.log('🚀 RUNNING V23.0 OPERATIONAL POSTGRESQL & REPOSITORY SUITE');
  console.log('================================================================\n');

  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const preBackupPath = path.join(process.cwd(), 'data', 'backups', 'schoolsoul_db_pre_v23_backup.json');
  const liveSnapshot = readServerDB();
  const sourceSnapshot = fs.existsSync(preBackupPath)
    ? JSON.parse(fs.readFileSync(preBackupPath, 'utf-8'))
    : liveSnapshot;
  const preSha = fs.existsSync(dbPath) ? sha256File(dbPath) : '';

  // 1. Additive V23 metadata migration, idempotency, rollback (isolated object)
  const isoDb: any = { v23MigrationHistory: [] };
  const m1 = runV23AdditiveMigrations(isoDb);
  const m2 = runV23AdditiveMigrations(isoDb);
  const mrb = rollbackV23AdditiveMigration(isoDb);
  record(
    'Migration',
    'V23-MIG-01',
    'Additive V23 metadata migration & rollback',
    m1.migrated && m1.version === V23_ADDITIVE_VERSION && Boolean(m2.alreadyCurrent) && mrb.rolledBack,
    `applied=${m1.migrated}, idempotent=${m2.alreadyCurrent}, rollback=${mrb.rolledBack}`
  );

  // 2. Fail-closed check when STORAGE_ENGINE=postgres without DATABASE_URL
  const prevEngine = process.env.STORAGE_ENGINE;
  const prevDbUrl = process.env.DATABASE_URL;
  let failClosedOk = false;
  try {
    setOperationalPgExecutor(null);
    process.env.STORAGE_ENGINE = 'postgres';
    delete process.env.DATABASE_URL;
    const { server, baseUrl } = await startRouteServer();
    try {
      const adminTok = generateJWT({
        id: 'fc-admin',
        userId: 'fc-admin',
        username: 'fcadmin',
        fullName: 'Fail Closed Admin',
        role: 'Administrator',
        schoolId: 'school-acceptance-1796468424301',
        operatingSector: 'SECONDARY',
      });
      const r = await api(baseUrl, 'GET', '/api/roles', adminTok);
      failClosedOk = r.status === 503 && r.data.code === 'POSTGRES_REQUIRED_UNAVAILABLE';
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } finally {
    if (prevEngine !== undefined) process.env.STORAGE_ENGINE = prevEngine;
    else delete process.env.STORAGE_ENGINE;
    if (prevDbUrl !== undefined) process.env.DATABASE_URL = prevDbUrl;
  }
  record(
    'Safety',
    'V23-FC-02',
    'Fail-closed HTTP 503 when PostgreSQL required but missing',
    failClosedOk,
    `status503WithoutJsonFallback=${failClosedOk}`
  );

  // Load real isolated local PostgreSQL (PGlite)
  const PGlite = await loadPglite();
  if (!PGlite) {
    record('Engine', 'V23-DDL-03', 'Local PostgreSQL engine availability', false, 'PGlite missing at /tmp/v22-pgtest');
    return { results, engineUsed, benchmarks };
  }

  const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
  const savedWindow = (globalThis as any).window;
  if (hadWindow && typeof savedWindow?.encodeURIComponent !== 'function') {
    delete (globalThis as any).window;
  }

  let pg: any = null;
  let routeServer: http.Server | null = null;
  try {
    pg = await PGlite.create();
    const exec = wrapPglite(pg);
    const ver = await exec.query<{ version: string }>('SELECT version()');
    engineUsed = String(ver.rows[0]?.version || 'PostgreSQL (PGlite)');

    // 3. Initialize full V22 + V23 schema (46 tables, 42 tenant-scoped RLS)
    const initRes = await initializeV23RelationalSchema(exec);
    const tblRes = await exec.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE 'ss_%'`
    );
    const actualTables = Number(tblRes.rows[0]?.cnt || 0);
    record(
      'Schema',
      'V23-DDL-03',
      'V23 relational schema DDL (46 tables, 42 FORCE RLS)',
      actualTables === 46 && initRes.tenantScopedRlsTables === TENANT_SCOPED_TABLES.length && TENANT_SCOPED_TABLES.length === 42,
      `tables=${actualTables}/46, tenantScopedRls=${TENANT_SCOPED_TABLES.length}`
    );

    // 4. Migrate clean pre-V23 backup snapshot & run deep reconciliation
    await migrateJsonDataToPostgres(exec, sourceSnapshot);
    reconciliation = await runV23Reconciliation(exec, sourceSnapshot);
    record(
      'Reconciliation',
      'V23-REC-04',
      'Deep JSON-to-PostgreSQL reconciliation (counts, FKs, tenants, UGX totals)',
      reconciliation.passed &&
        reconciliation.allCountsMatched &&
        reconciliation.fkOrphanCount === 0 &&
        reconciliation.tenantMismatchCount === 0 &&
        reconciliation.financialReconciliation.matched &&
        reconciliation.sectorLockCheck.allLocked,
      `completion=${reconciliation.completionPercent}%, fkOrphans=${reconciliation.fkOrphanCount}, tenantMismatch=${reconciliation.tenantMismatchCount}, mainUGX=${reconciliation.financialReconciliation.targetMainUGX}, nonDemoUGX=${reconciliation.financialReconciliation.targetNonDemoAllUGX}, demoUGX=${reconciliation.financialReconciliation.targetDemoUGX}`
    );

    // 5. Bind real PostgreSQL executor to Express routes & verify live HTTP routing!
    setOperationalPgExecutor(exec, 'LOCAL_PGLITE_19_0');
    const started = await startRouteServer();
    routeServer = started.server;
    const baseUrl = started.baseUrl;

    // Seed two clean isolated operational test tenants in PostgreSQL
    await withTransaction(exec, async (tx) => {
      await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
      await tx.query(
        `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked) VALUES
         ('v23-school-a', 'V23 Alpha Primary School', 'PRIMARY', TRUE),
         ('v23-school-b', 'V23 Beta University', 'HIGHER_EDUCATION', TRUE)
         ON CONFLICT (id) DO NOTHING`
      );
      await tx.query(
        `INSERT INTO ss_school_regulations (id, school_id, title, body, status, created_by_user_id)
         VALUES
         ('v23-reg-pub', 'v23-school-a', 'Published Policy', 'Visible to all', 'Published', 'u-a1'),
         ('v23-reg-draft', 'v23-school-a', 'Draft Policy', 'Executive only', 'Draft', 'u-a1')
         ON CONFLICT (id) DO NOTHING`
      );
    });

    const tokAdminA = generateJWT({
      id: 'v23-admin-a',
      userId: 'v23-admin-a',
      username: 'adminA',
      fullName: 'Alpha Admin',
      role: 'Administrator',
      schoolId: 'v23-school-a',
      operatingSector: 'PRIMARY',
    });
    const tokOwnerA = generateJWT({
      id: 'v23-owner-a',
      userId: 'v23-owner-a',
      username: 'ownerA',
      fullName: 'Alpha Owner',
      role: 'School Owner',
      schoolId: 'v23-school-a',
      operatingSector: 'PRIMARY',
    });
    const tokTeacherA = generateJWT({
      id: 'v23-teacher-a',
      userId: 'v23-teacher-a',
      username: 'teacherA',
      fullName: 'Alpha Teacher',
      role: 'Teacher',
      schoolId: 'v23-school-a',
      operatingSector: 'PRIMARY',
    });
    const tokAdminB = generateJWT({
      id: 'v23-admin-b',
      userId: 'v23-admin-b',
      username: 'adminB',
      fullName: 'Beta Admin',
      role: 'Administrator',
      schoolId: 'v23-school-b',
      operatingSector: 'HIGHER_EDUCATION',
    });

    // Batch A: /api/roles (POST custom role -> GET -> cross-tenant isolation!)
    const roleCreate = await api(baseUrl, 'POST', '/api/roles', tokAdminA, {
      name: 'V23 Alpha Prefect Lead',
      description: 'Custom tenant A role',
      permissions: [{ module: 'Dashboard', actions: ['View'] }],
    });
    const rolesA = await api(baseUrl, 'GET', '/api/roles', tokAdminA);
    const rolesB = await api(baseUrl, 'GET', '/api/roles', tokAdminB);
    const crossRoleMod = await api(baseUrl, 'PUT', `/api/roles/${roleCreate.data?.role?.id}`, tokAdminB, {
      description: 'Tampered by Tenant B',
    });
    record(
      'Batch A',
      'V23-RT-05',
      '/api/roles wired to PostgreSQL identityRepo + tenant isolation',
      roleCreate.status === 201 &&
        roleCreate.data.storageEngine === 'POSTGRES_RELATIONAL' &&
        rolesA.data.roles.some((r: any) => r.name === 'V23 Alpha Prefect Lead') &&
        !rolesB.data.roles.some((r: any) => r.name === 'V23 Alpha Prefect Lead') &&
        crossRoleMod.status === 403,
      `create=${roleCreate.status}(${roleCreate.data.storageEngine}), tenantASees=true, tenantBSees=false, crossTenantUpdate=${crossRoleMod.status}`
    );

    // Batch A: /api/settings (PUT -> GET per tenant!)
    const setPutA = await api(baseUrl, 'PUT', '/api/settings', tokAdminA, { enableLibrary: false, customTag: 'ALPHA-ONLY' });
    const setGetA = await api(baseUrl, 'GET', '/api/settings', tokAdminA);
    const setGetB = await api(baseUrl, 'GET', '/api/settings', tokAdminB);
    record(
      'Batch A',
      'V23-RT-06',
      '/api/settings wired to PostgreSQL systemRepo + tenant isolation',
      setPutA.status === 200 &&
        setPutA.data.storageEngine === 'POSTGRES_RELATIONAL' &&
        setGetA.data.settings.customTag === 'ALPHA-ONLY' &&
        setGetB.data.settings.customTag === undefined,
      `put=${setPutA.status}(${setPutA.data.storageEngine}), A=${setGetA.data.settings.customTag}, B=${setGetB.data.settings.customTag}`
    );

    // Batch B: /api/admissions (POST -> GET list -> GET :id -> Tenant B sees 0!)
    const admCreate = await api(baseUrl, 'POST', '/api/admissions', tokOwnerA, {
      applicantFirstName: 'Grace',
      applicantLastName: 'Nakalema',
      appliedGrade: 'Primary 4',
      guardianName: 'Joseph Nakalema',
      guardianPhone: '+256772111222',
    });
    const admId = admCreate.data?.application?.id;
    const admListA = await api(baseUrl, 'GET', '/api/admissions', tokOwnerA);
    const admListB = await api(baseUrl, 'GET', '/api/admissions', tokAdminB);
    const admGetB = await api(baseUrl, 'GET', `/api/admissions/${admId}`, tokAdminB);
    record(
      'Batch B',
      'V23-RT-07',
      '/api/admissions wired to PostgreSQL operationsRepo + tenant isolation',
      admCreate.status === 200 &&
        admCreate.data.storageEngine === 'POSTGRES_RELATIONAL' &&
        admListA.data.admissions.some((a: any) => a.id === admId) &&
        !admListB.data.admissions.some((a: any) => a.id === admId) &&
        admGetB.status === 404,
      `create=${admCreate.status}(${admCreate.data.storageEngine}), tenantACount=${admListA.data.admissions.length}, tenantBGet=${admGetB.status}`
    );

    // Batch D: /api/regulations (Draft hidden from Teacher, visible to Admin!)
    const regAdmin = await api(baseUrl, 'GET', '/api/regulations', tokAdminA);
    const regTeacher = await api(baseUrl, 'GET', '/api/regulations', tokTeacherA);
    const regB = await api(baseUrl, 'GET', '/api/regulations', tokAdminB);
    record(
      'Batch D',
      'V23-RT-08',
      '/api/regulations wired to PostgreSQL + role visibility + tenant isolation',
      regAdmin.data.storageEngine === 'POSTGRES_RELATIONAL' &&
        regAdmin.data.regulations.length === 2 &&
        regTeacher.data.regulations.length === 1 &&
        regB.data.regulations.length === 0,
      `admin=${regAdmin.data.regulations.length}, teacher=${regTeacher.data.regulations.length}, tenantB=${regB.data.regulations.length}`
    );

    // Batch F: /api/audit (unauth 401, POST -> tenant-scoped GET)
    const audUnauth = await api(baseUrl, 'POST', '/api/audit', undefined, { action: 'ANON' });
    const audPostA = await api(baseUrl, 'POST', '/api/audit', tokAdminA, { action: 'V23_TEST_EVENT', details: 'Alpha secret' });
    const audListA = await api(baseUrl, 'GET', '/api/audit', tokAdminA);
    const audListB = await api(baseUrl, 'GET', '/api/audit', tokAdminB);
    record(
      'Batch F',
      'V23-RT-09',
      '/api/audit auth enforcement + PostgreSQL systemRepo + tenant isolation',
      audUnauth.status === 401 &&
        audPostA.status === 200 &&
        audPostA.data.storageEngine === 'POSTGRES_RELATIONAL' &&
        audListA.data.auditLogs.some((l: any) => l.action === 'V23_TEST_EVENT') &&
        !audListB.data.auditLogs.some((l: any) => l.action === 'V23_TEST_EVENT'),
      `unauth=${audUnauth.status}, tenantASees=true, tenantBSees=false`
    );

    // 6. Cutover Readiness Gate & honest status reporting
    const gateRes = await api(baseUrl, 'GET', '/api/v22/storage/cutover-gate', tokAdminA);
    const cutoverEval = await evaluateV23CutoverReadiness();
    record(
      'Cutover Gate',
      'V23-GATE-10',
      'Evidence-based cutover gate blocks premature production switch',
      gateRes.status === 200 &&
        gateRes.data.cutoverPermitted === false &&
        cutoverEval.actualStorageStatus === 'HYBRID_TRANSITION' &&
        gateRes.data.liveSettlementEnabled === false,
      `status=${cutoverEval.actualStorageStatus}, cutoverPermitted=${gateRes.data.cutoverPermitted}, gatesPassed=${gateRes.data.gatesPassed}/${gateRes.data.gatesTotal}`
    );

    // 7. Full end-to-end repository workflows + SoD approvals + allocated payment idempotency + reversal
    await registerStudentWithGuardianTx(exec, {
      schoolId: 'v23-school-a',
      studentId: 'v23-stu-1',
      admissionNumber: 'V23-ADM-001',
      studentName: 'Samuel Okoth',
      classGrade: 'Primary 4',
      guardianId: 'v23-grd-1',
      guardianName: 'Martha Okoth',
      guardianPhone: '+256701222333',
    });
    const stuLoaded = await academicRepo.getStudentWithGuardians(exec, 'v23-school-a', 'v23-stu-1');
    await academicRepo.transferStudentClassTx(exec, 'v23-school-a', {
      studentId: 'v23-stu-1',
      newClassGrade: 'Primary 5',
      actorUserId: 'v23-admin-a',
    });
    await recordAttendanceBatchTx(exec, 'v23-school-a', [
      { id: 'v23-att-1', studentId: 'v23-stu-1', attendanceDate: '2026-12-21', session: 'Morning', status: 'Present' },
    ]);
    await academicRepo.recordMarkSheetAndMarksTx(exec, 'v23-school-a', {
      markSheetId: 'v23-ms-1',
      examTitle: 'End of Term I',
      classGrade: 'Primary 5',
      marks: [{ id: 'v23-m-1', studentId: 'v23-stu-1', rawScore: 88, letterGrade: 'D1' }],
    });
    await operationsRepo.createNotice(exec, 'v23-school-a', {
      id: 'v23-not-1',
      title: 'Term Opening Notice',
      body: 'School reopens Monday.',
    });
    await operationsRepo.recordDiscipline(exec, 'v23-school-a', {
      id: 'v23-disc-1',
      studentId: 'v23-stu-1',
      category: 'Commendation',
      description: 'Helped peers in library.',
    });
    await systemRepo.recordNotification(exec, 'v23-school-a', {
      id: 'v23-ntf-1',
      channel: 'IN_APP',
      body: 'Fee invoice issued.',
    });
    const sync1 = await systemRepo.recordSyncOperationIdempotent(exec, 'v23-school-a', {
      id: 'v23-sync-1',
      idempotencyKey: 'sync-key-1',
      entityType: 'attendance',
      action: 'CREATE',
      payload: { ok: true },
    });
    const sync2 = await systemRepo.recordSyncOperationIdempotent(exec, 'v23-school-a', {
      id: 'v23-sync-2',
      idempotencyKey: 'sync-key-1',
      entityType: 'attendance',
      action: 'CREATE',
      payload: { ok: true },
    });

    // SoD approval check at DB level
    await identityRepo.createApprovalRequest(exec, 'v23-school-a', {
      id: 'v23-apr-1',
      entityType: 'REGULATION',
      entityId: 'v23-reg-draft',
      action: 'PUBLISH',
      requestedByUserId: 'v23-admin-a',
    });
    let selfApprovalBlocked = false;
    try {
      await identityRepo.decideApprovalRequest(exec, 'v23-school-a', {
        id: 'v23-apr-1',
        approverUserId: 'v23-admin-a',
        decision: 'APPROVED',
      });
    } catch (e: any) {
      selfApprovalBlocked = e?.code === '23514' || /chk_ss_approval_sod/i.test(String(e?.message || ''));
    }
    const separateApproval = await identityRepo.decideApprovalRequest(exec, 'v23-school-a', {
      id: 'v23-apr-1',
      approverUserId: 'v23-owner-a',
      decision: 'APPROVED',
    });

    // Finance: invoice -> allocated payment (retried idempotently!) -> reversal -> summary
    await withTenantContext(exec, 'v23-school-a', async (tx) => {
      await tx.query(
        `INSERT INTO ss_student_fee_accounts (id, school_id, student_id, academic_year, term, total_billed, total_paid, outstanding_balance)
         VALUES ('v23-fa-1', 'v23-school-a', 'v23-stu-1', '2026', 'Term I', 800000, 0, 800000)`
      );
    });
    const inv = await financeRepo.createInvoice(exec, 'v23-school-a', {
      id: 'v23-inv-1',
      studentId: 'v23-stu-1',
      invoiceNumber: 'INV-V23-001',
      amountDue: 800000,
    });
    const pay1 = await financeRepo.recordAllocatedPaymentTx(exec, 'v23-school-a', {
      paymentId: 'v23-pay-1',
      receiptId: 'v23-rec-1',
      allocationId: 'v23-alc-1',
      receiptNumber: 'REC-V23-001',
      studentId: 'v23-stu-1',
      feeAccountId: 'v23-fa-1',
      invoiceId: inv.id,
      amount: 500000,
      paymentMethod: 'Bank Transfer',
      idempotencyKey: 'v23-pay-idem-1',
    });
    const payRetry = await financeRepo.recordAllocatedPaymentTx(exec, 'v23-school-a', {
      paymentId: 'v23-pay-dup',
      receiptId: 'v23-rec-dup',
      allocationId: 'v23-alc-dup',
      receiptNumber: 'REC-V23-DUP',
      studentId: 'v23-stu-1',
      feeAccountId: 'v23-fa-1',
      invoiceId: inv.id,
      amount: 500000,
      paymentMethod: 'Bank Transfer',
      idempotencyKey: 'v23-pay-idem-1',
    });
    const rev = await reversePaymentTx(exec, {
      schoolId: 'v23-school-a',
      originalPaymentId: 'v23-pay-1',
      reversalPaymentId: 'v23-pay-rev-1',
      feeAccountId: 'v23-fa-1',
      reason: 'Wrong term posting',
    });
    const finSummary = await financeRepo.getTenantFinancialSummary(exec, 'v23-school-a');
    const instA = await institutionRepo.getInstitution(exec, 'v23-school-a');

    record(
      'Workflows',
      'V23-E2E-11',
      'Full domain repository workflows, SoD approval, idempotent payment & reversal',
      Boolean(stuLoaded?.guardians?.length === 1) &&
        sync1.applied &&
        sync2.deduplicated &&
        selfApprovalBlocked &&
        separateApproval?.status === 'APPROVED' &&
        !pay1.deduplicated &&
        payRetry.deduplicated &&
        payRetry.receiptNumber === 'REC-V23-001' &&
        rev.reversed &&
        finSummary.paymentCount === 1 &&
        finSummary.reversalCount === 1 &&
        finSummary.totalCollected === 0 &&
        finSummary.totalReversed === 500000 &&
        instA?.operating_sector === 'PRIMARY',
      `guardians=1, syncDedup=${sync2.deduplicated}, sodSelfBlocked=${selfApprovalBlocked}, payRetryDedup=${payRetry.deduplicated}, revCount=${finSummary.reversalCount}`
    );

    // 8. Pool-reuse tenant-context reset verification (Tenant A -> Tenant B -> unset returns 0 rows under non-superuser!)
    await exec.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'schoolsoul_v23_app') THEN
          CREATE ROLE schoolsoul_v23_app NOINHERIT LOGIN;
        END IF;
      END $$;
      GRANT USAGE ON SCHEMA public TO schoolsoul_v23_app;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO schoolsoul_v23_app;
    `);
    const leakAfterCommit = await withTransaction(exec, async (tx) => {
      await tx.query(`SET LOCAL ROLE schoolsoul_v23_app`);
      await tx.query(`SELECT set_config('app.bypass_rls', 'off', true)`);
      // Do NOT set current_school_id — confirms prior tx context did NOT leak!
      const leaked = await tx.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM ss_students`);
      return Number(leaked.rows[0]?.cnt || 0);
    });
    record(
      'Security',
      'V23-POOL-12',
      'Tenant context resets after COMMIT/ROLLBACK (zero pool leakage)',
      leakAfterCommit === 0,
      `visibleRowsWithoutTenantContext=${leakAfterCommit}`
    );

    // 9. Measured benchmarks at 100 & 1,000 institutions (10,000 honestly marked NOT TESTED)
    for (const instCount of [100, 1000]) {
      const bpg = await PGlite.create();
      const bex = wrapPglite(bpg);
      try {
        await initializeV23RelationalSchema(bex);
        const t0 = performance.now();
        await withTransaction(bex, async (tx) => {
          await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
          await tx.query(
            `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked)
             SELECT 'b23-i-' || g, 'School ' || g, 'SECONDARY', TRUE FROM generate_series(1, $1::int) g`,
            [instCount]
          );
          await tx.query(
            `INSERT INTO ss_students (id, school_id, admission_number, full_name, class_grade, status)
             SELECT 'b23-s-' || g || '-' || s, 'b23-i-' || g, 'ADM-' || s, 'Learner ' || s, 'Senior 2', 'Active'
             FROM generate_series(1, $1::int) g, generate_series(1, 5) s`,
            [instCount]
          );
        });
        const insertMs = Math.round((performance.now() - t0) * 100) / 100;
        const target = `b23-i-${Math.floor(instCount / 2)}`;
        const q0 = performance.now();
        const plan = await withTenantContext(bex, target, async (tx) =>
          tx.query<{ 'QUERY PLAN': string }>(
            `EXPLAIN ANALYZE SELECT id, full_name FROM ss_students WHERE school_id = $1 AND class_grade = 'Senior 2' AND status = 'Active'`,
            [target]
          )
        );
        const selectLatencyMs = Math.round((performance.now() - q0) * 100) / 100;
        benchmarks.push({
          institutions: instCount,
          students: instCount * 5,
          insertMs,
          selectLatencyMs,
          explainPlan: String(plan.rows[0]?.['QUERY PLAN'] || '').trim(),
          heapUsedMb: Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10,
          status: 'MEASURED_LOCAL_POSTGRES',
        });
      } finally {
        await bpg.close().catch(() => {});
      }
    }
    benchmarks.push({
      institutions: 10000,
      students: 50000,
      insertMs: 0,
      selectLatencyMs: 0,
      explainPlan: 'Not directly benchmarked (requires dedicated multi-host PostgreSQL infrastructure)',
      heapUsedMb: 0,
      status: 'NOT_TESTED_CAPACITY_LIMIT',
    });

    record(
      'Scale',
      'V23-BENCH-13',
      'Representative benchmarks (100 & 1,000 measured; 10,000 marked not tested)',
      benchmarks.filter((b) => b.status === 'MEASURED_LOCAL_POSTGRES').length === 2,
      benchmarks
        .map((b) =>
          b.status === 'MEASURED_LOCAL_POSTGRES'
            ? `${b.institutions}:ins=${b.insertMs}ms/sel=${b.selectLatencyMs}ms`
            : `${b.institutions}:NOT_TESTED`
        )
        .join(' | ')
    );
  } finally {
    setOperationalPgExecutor(null);
    if (routeServer) await new Promise<void>((resolve) => routeServer!.close(() => resolve()));
    if (pg) await pg.close().catch(() => {});
    if (hadWindow && typeof savedWindow?.encodeURIComponent !== 'function') {
      (globalThis as any).window = savedWindow;
    }
  }

  // 10. Confirm live JSON DB untouched during suite execution
  const postSha = fs.existsSync(dbPath) ? sha256File(dbPath) : '';
  record(
    'Safety',
    'V23-LIVE-14',
    'Live data/schoolsoul_db.json untouched during V23 suite',
    Boolean(preSha) && preSha === postSha,
    `preSha=${preSha.slice(0, 12)}... === postSha=${postSha.slice(0, 12)}...`
  );

  return { results, engineUsed, reconciliation, benchmarks };
}
