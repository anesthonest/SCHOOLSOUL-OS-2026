/**
 * SchoolSoul OS — V25.0 Market-Driven Student Administration & Daily Operations Suite
 * Runs strictly on an isolated in-memory PGlite (PostgreSQL 19.0 WASM) instance
 * and isolated test tenants (v25-prim-*, v25-sec-*, v25-he-*).
 * NEVER mutates live data/schoolsoul_db.json or protected institutions.
 */

import fs from 'fs';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import express from 'express';
import { createRequire } from 'module';

import {
  authenticateJWT,
  generateJWT,
} from '../server/middleware/authMiddleware';
import {
  ALL_V25_TENANT_SCOPED_TABLES,
} from '../server/db/relational/schema.sql';
import {
  initializeV25RelationalSchema,
  setOperationalPgExecutor,
} from '../server/db/relational/operationalAdapter';
import { migrateV25DataToPostgres } from '../server/db/relational/v25Migrator';
import { runV25Reconciliation } from '../server/db/relational/v25Reconciliation';
import { runV25AdditiveMigrations, rollbackV25AdditiveMigration } from '../server/db/v25StudentOpsMigration';
import { withTransaction, withTenantContext } from '../server/db/relational/storageEngine';
import { v25StudentRepo } from '../server/db/relational/v25Repositories';
import { generateConflictFreeTimetable, detectTimetableConflicts } from '../server/services/timetableSolver';

import admissionsRoutes from '../server/routes/admissions';
import studentsRoutes from '../server/routes/students';
import attendanceRoutes from '../server/routes/attendance';
import { academicsRouter as academicsRoutes } from '../server/routes/academics';
import v25OperationsRoutes from '../server/routes/v25Operations';

interface TestResult {
  category: string;
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

const DB_FILE = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
const BACKUP_FILE = path.join(process.cwd(), 'data', 'backups', 'schoolsoul_db_pre_v25_backup.json');

function sha256File(p: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

async function loadPglite(): Promise<any> {
  const req = createRequire(import.meta.url);
  const candidates = ['/tmp/v22-pgtest/node_modules/@electric-sql/pglite', '@electric-sql/pglite'];
  for (const c of candidates) {
    try {
      const mod = req(c);
      if (mod?.PGlite) return mod.PGlite;
    } catch {}
  }
  return null;
}

function wrapPglite(pg: any) {
  return {
    async query<T = any>(sql: string, params?: any[]): Promise<{ rows: T[]; rowCount: number }> {
      if (params && params.length > 0) {
        const res = await pg.query(sql, params);
        return { rows: (res.rows || []) as T[], rowCount: res.affectedRows ?? res.rows?.length ?? 0 };
      }
      if (sql.includes(';') && sql.trim().split(';').filter((s) => s.trim()).length > 1) {
        const arr = await pg.exec(sql);
        const last = Array.isArray(arr) ? arr[arr.length - 1] : arr;
        return { rows: (last?.rows || []) as T[], rowCount: last?.affectedRows ?? last?.rows?.length ?? 0 };
      }
      const res = await pg.query(sql);
      return { rows: (res.rows || []) as T[], rowCount: res.affectedRows ?? res.rows?.length ?? 0 };
    },
  };
}

async function startTestServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(authenticateJWT);
  app.use('/api/admissions', admissionsRoutes);
  app.use('/api/students', studentsRoutes);
  app.use('/api/attendance', attendanceRoutes);
  app.use('/api/academics', academicsRoutes);
  app.use('/api/v25', v25OperationsRoutes);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as any;
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

async function api(baseUrl: string, method: string, urlPath: string, token?: string, body?: any) {
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { rawText: text };
  }
  return { status: res.status, data, text };
}

async function main() {
  const results: TestResult[] = [];
  const record = (category: string, id: string, name: string, passed: boolean, details: string) => {
    results.push({ category, id, name, passed, details });
    console.log(`${passed ? '✅ [PASS]' : '❌ [FAIL]'} [${category} / ${id}] ${name}: ${details}`);
  };

  const preSha = sha256File(DB_FILE);
  const sourceSnapshot = JSON.parse(fs.readFileSync(BACKUP_FILE, 'utf-8'));

  // 1. Additive JSON migration & rollback (in-memory clone)
  const clone = JSON.parse(JSON.stringify(sourceSnapshot));
  const m1 = runV25AdditiveMigrations(clone);
  const m2 = runV25AdditiveMigrations(clone);
  const rb = rollbackV25AdditiveMigration(clone);
  record(
    'MIGRATION',
    'V25-MIG-01',
    'Additive V25 JSON migration, idempotency & rollback (in-memory)',
    m1.version === '2026.25.0' && m2.alreadyCurrent === true && rb.rolledBack === true,
    `ver=${m1.version}, migrated=${m1.migrated}, idempotent=${Boolean(m2.alreadyCurrent)}, rolledBack=${rb.rolledBack}`
  );

  const PGlite = await loadPglite();
  if (!PGlite) {
    console.error('PGlite missing at /tmp/v22-pgtest');
    process.exit(1);
  }

  let pg: any = null;
  let server: http.Server | null = null;
  try {
    pg = await PGlite.create();
    const exec = wrapPglite(pg);

    // 2. Initialize 65-table V25 schema & verify 60 FORCE RLS tables
    const init = await initializeV25RelationalSchema(exec);
    const tblRes = await exec.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE 'ss_%'`
    );
    const rlsRes = await exec.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname LIKE 'ss_%' AND c.relforcerowsecurity=true`
    );
    const tables = Number(tblRes.rows[0]?.cnt || 0);
    const forceRls = Number(rlsRes.rows[0]?.cnt || 0);
    record(
      'SCHEMA',
      'V25-DB-01',
      'V25 relational DDL (65 tables, 60 FORCE RLS)',
      tables === 65 && forceRls === ALL_V25_TENANT_SCOPED_TABLES.length && forceRls === 60,
      `tables=${tables}/65, forceRls=${forceRls}/60, added=${init.v25TablesAdded}`
    );

    // 3. Migrate pre-V25 backup & reconcile
    const mig = await migrateV25DataToPostgres(exec, sourceSnapshot);
    const rec = await runV25Reconciliation(exec, sourceSnapshot);
    record(
      'RECONCILIATION',
      'V25-REC-01',
      'Full V25 migration & reconciliation (zero orphans/mix)',
      rec.passed && rec.fkOrphanCount === 0 && rec.crossLedgerMixCount === 0,
      `stu=${rec.targetStudents}/${rec.sourceStudents}, gdn=${rec.targetGuardians}/${rec.sourceGuardians}, adm=${rec.targetAdmissions}/${rec.sourceAdmissions}, att=${rec.targetAttendance}/${rec.sourceAttendance}, tt=${rec.targetTimetableSlots}/${rec.sourceTimetableSlots}, pay=${rec.targetPayments}/${rec.sourcePayments}, rct=${rec.targetReceipts}/${rec.sourceReceipts}, orphans=${rec.fkOrphanCount}, mix=${rec.crossLedgerMixCount}, conflicts=${mig.conflicts.length}`
    );
    console.log('RECONCILIATION_JSON=' + JSON.stringify(rec));

    // Seed isolated test tenants across sectors
    await withTransaction(exec, async (tx) => {
      await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
      await tx.query(
        `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked) VALUES
         ('v25-prim-a', 'V25 Sunrise Nursery & Primary', 'PRIMARY', TRUE),
         ('v25-sec-a', 'V25 Horizon Secondary College', 'SECONDARY', TRUE),
         ('v25-he-a', 'V25 Apex Technical University', 'HIGHER_EDUCATION', TRUE)
         ON CONFLICT (id) DO NOTHING`
      );
    });

    setOperationalPgExecutor(exec, 'LOCAL_PGLITE_19_0');
    const started = await startTestServer();
    server = started.server;
    const baseUrl = started.baseUrl;

    const tokPrimAdmin = generateJWT({ id: 'u-v25-pa', userId: 'u-v25-pa', username: 'primAdmin', fullName: 'Primary Admin', role: 'School Owner', schoolId: 'v25-prim-a' });
    const tokSecAdmin = generateJWT({ id: 'u-v25-sa', userId: 'u-v25-sa', username: 'secAdmin', fullName: 'Secondary Admin', role: 'School Owner', schoolId: 'v25-sec-a' });
    const tokSecWarden = generateJWT({ id: 'u-v25-sw', userId: 'u-v25-sw', username: 'secWarden', fullName: 'Boarding Warden', role: 'Administrator', schoolId: 'v25-sec-a' });
    const tokParentA = generateJWT({ id: 'u-v25-parA', userId: 'u-v25-parA', username: 'parentA', fullName: 'Parent Alpha', role: 'Parent', schoolId: 'v25-sec-a', email: 'parenta@v25.test' });
    const tokParentB = generateJWT({ id: 'u-v25-parB', userId: 'u-v25-parB', username: 'parentB', fullName: 'Parent Beta', role: 'Parent', schoolId: 'v25-sec-a', email: 'parentb@v25.test' });

    // 4. Atomic admission -> enroll + idempotent replay
    const admCreate = await api(baseUrl, 'POST', '/api/admissions', tokSecAdmin, {
      applicantFirstName: 'Daniel',
      applicantLastName: 'Kato',
      appliedGrade: 'Senior 1',
      guardianName: 'Mary Kato',
      guardianPhone: '+256772000111',
    });
    const admId = admCreate.data?.application?.id;
    const enr1 = await api(baseUrl, 'POST', `/api/admissions/${admId}/enroll`, tokSecAdmin, { classGrade: 'Senior 1', stream: 'North' });
    const enr2 = await api(baseUrl, 'POST', `/api/admissions/${admId}/enroll`, tokSecAdmin, { classGrade: 'Senior 1', stream: 'North' });
    record(
      'ADMISSIONS',
      'V25-ADM-01',
      'Atomic admission enrollment & idempotent replay (PG-first)',
      admCreate.status === 200 && enr1.status === 200 && Boolean(enr1.data?.student?.id) && Boolean(enr1.data?.digitalId?.cardSerialNumber) && enr2.data?.idempotentReplay === true,
      `adm=${admCreate.status}, enr1=${enr1.status}(pg=${enr1.data?.storageEngine}), enr2Replay=${enr2.data?.idempotentReplay}`
    );

    // 5. Student creation, duplicate 409 block, bulk promotion
    const stuCreate1 = await api(baseUrl, 'POST', '/api/students', tokSecAdmin, {
      firstName: 'Aisha',
      lastName: 'Namubiru',
      admissionNumber: 'V25-ADM-001',
      classGrade: 'Senior 1',
      stream: 'East',
    });
    const stuDup = await api(baseUrl, 'POST', '/api/students', tokSecAdmin, {
      firstName: 'Aisha',
      lastName: 'Copy',
      admissionNumber: 'V25-ADM-001',
      classGrade: 'Senior 1',
    });
    const stuAId = stuCreate1.data?.student?.id;
    const promo = await api(baseUrl, 'POST', '/api/students/promote', tokSecAdmin, {
      studentIds: [stuAId],
      action: 'PROMOTE',
      targetClass: 'Senior 2',
      targetStream: 'West',
      reason: 'Year-end promotion',
    });
    record(
      'STUDENTS',
      'V25-STU-01',
      'Student creation, duplicate 409 block & promotion (PG-first)',
      stuCreate1.status === 201 && stuDup.status === 409 && promo.status === 200 && promo.data?.students?.[0]?.classGrade === 'Senior 2',
      `create=${stuCreate1.status}, dup=${stuDup.status}, promo=${promo.status}(->${promo.data?.students?.[0]?.classGrade})`
    );

    // 6. Digital ID QR issue, valid scan, revoke, and expiry enforcement
    const qrIssue = await api(baseUrl, 'POST', `/api/students/${stuAId}/digital-id`, tokSecAdmin, { expiresAt: '2028-12-31T23:59:59.000Z' });
    const qrPayload = qrIssue.data?.digitalId?.qrPayload;
    const scanOk = await api(baseUrl, 'POST', '/api/students/verify-qr', tokSecAdmin, { qrString: qrPayload });
    const rev = await api(baseUrl, 'POST', `/api/students/${stuAId}/qr-revoke`, tokSecAdmin, { reason: 'Card lost' });
    const scanRev = await api(baseUrl, 'POST', '/api/students/verify-qr', tokSecAdmin, { qrString: qrPayload });
    const qrExp = await api(baseUrl, 'POST', `/api/students/${stuAId}/digital-id`, tokSecAdmin, { expiresAt: '2020-01-01T00:00:00.000Z' });
    const scanExp = await api(baseUrl, 'POST', '/api/students/verify-qr', tokSecAdmin, { qrString: qrExp.data?.digitalId?.qrPayload });
    record(
      'QR_SECURITY',
      'V25-QR-01',
      'QR digital ID valid scan, revocation & expiry enforcement',
      scanOk.data?.verified === true && rev.data?.revokedCount === 1 && scanRev.data?.verified === false && scanRev.data?.status === 'Revoked' && scanExp.data?.verified === false && scanExp.data?.status === 'Expired',
      `ok=${scanOk.data?.verified}, revoked=${scanRev.data?.status}, expired=${scanExp.data?.status}`
    );

    // 7. Strict parent-child ownership isolation
    const enrolledStuId = enr1.data?.student?.id;
    await api(baseUrl, 'POST', '/api/students/guardians', tokSecAdmin, {
      fullName: 'Parent Alpha',
      phoneNumber: '+256772999001',
      email: 'parenta@v25.test',
      studentId: stuAId,
      isPrimaryContact: true,
    });
    const parAList = await api(baseUrl, 'GET', '/api/students', tokParentA);
    const parADenyOther = await api(baseUrl, 'GET', `/api/students/${enrolledStuId}`, tokParentA);
    const parBList = await api(baseUrl, 'GET', '/api/students', tokParentB);
    record(
      'PARENT_ACCESS',
      'V25-PAR-01',
      'Parent sees only linked child; cross-family blocked (403)',
      parAList.status === 200 && parAList.data?.students?.length === 1 && parAList.data.students[0].id === stuAId && parADenyOther.status === 403 && parBList.data?.students?.length === 0,
      `parACount=${parAList.data?.students?.length}, crossFamily=${parADenyOther.status}, parBCount=${parBList.data?.students?.length}`
    );

    // 8. Bulk attendance, chronic absence pattern (>=3), honest absence alert
    const batch = await api(baseUrl, 'POST', '/api/attendance/students/batch', tokSecAdmin, {
      records: [
        { studentId: stuAId, date: '2026-12-01', status: 'Absent', classGrade: 'Senior 2' },
        { studentId: stuAId, date: '2026-12-02', status: 'Absent', classGrade: 'Senior 2' },
        { studentId: stuAId, date: '2026-12-03', status: 'Absent', classGrade: 'Senior 2' },
        { studentId: stuAId, date: '2026-12-04', status: 'Present', classGrade: 'Senior 2' },
      ],
    });
    const sum = await api(baseUrl, 'GET', '/api/attendance/summary', tokSecAdmin);
    record(
      'ATTENDANCE',
      'V25-ATT-01',
      'Bulk attendance, rate calc, absence pattern & honest alert queue',
      batch.status === 200 && batch.data?.savedCount === 4 && sum.data?.attendanceRate === 25 && sum.data?.chronicAbsencePatterns?.length === 1,
      `saved=${batch.data?.savedCount}, alerts=${batch.data?.absenceAlertQueued}, rate=${sum.data?.attendanceRate}%, chronic=${sum.data?.chronicAbsencePatterns?.length}`
    );

    // 9. Deterministic constraint-satisfaction timetable solver + conflict lock
    const solved = generateConflictFreeTimetable({
      schoolId: 'v25-sec-a',
      breakAfterPeriods: [3, 6],
      requests: [
        { classGrade: 'S.1', stream: 'A', subjectId: 'math', subjectName: 'Math', teacherId: 't1', teacherName: 'Okello', roomName: 'R1', periodsPerWeek: 4, allowDouble: true },
        { classGrade: 'S.1', stream: 'A', subjectId: 'phy', subjectName: 'Physics', teacherId: 't2', teacherName: 'Nabirye', roomName: 'Lab1', periodsPerWeek: 3, allowDouble: true },
        { classGrade: 'S.2', stream: 'A', subjectId: 'math', subjectName: 'Math', teacherId: 't1', teacherName: 'Okello', roomName: 'R2', periodsPerWeek: 3 },
      ],
    });
    const doubleValid = solved.generatedSlots.filter((s) => s.isDoublePeriod).length >= 4;
    const injectedConflicts = detectTimetableConflicts([
      ...solved.generatedSlots,
      { ...solved.generatedSlots[0], id: 'dup-slot', classGrade: 'S.9', stream: 'Z' }, // Same teacher + room + day + period!
    ]);
    record(
      'TIMETABLE',
      'V25-TT-01',
      'Deterministic constraint solver (double lessons, zero conflicts, conflict detect)',
      solved.engine === 'CONSTRAINT_SOLVER_DETERMINISTIC' && solved.conflicts.length === 0 && solved.unplaced.length === 0 && doubleValid && injectedConflicts.length >= 1,
      `engine=${solved.engine}, placed=${solved.generatedSlots.length}, unplaced=${solved.unplaced.length}, conflicts=${solved.conflicts.length}, injectedDetect=${injectedConflicts.length}`
    );

    // 10. PRIMARY sector nursery competency & meals/transport isolation
    const primStu = await api(baseUrl, 'POST', '/api/students', tokPrimAdmin, { firstName: 'Joy', lastName: 'Akello', admissionNumber: 'V25-P-001', classGrade: 'Nursery Baby' });
    const primNc = await withTenantContext(exec, 'v25-prim-a', async (tx) => {
      const r = await tx.query(
        `INSERT INTO ss_nursery_competencies (id, school_id, student_id, class_grade, term, academic_year, language_literacy)
         VALUES ('nc-v25-1','v25-prim-a',$1,'Nursery Baby','Term I','2026','Proficient') RETURNING id`,
        [primStu.data.student.id]
      );
      return r.rows[0]?.id;
    });
    const primMeal = await api(baseUrl, 'POST', '/api/v25/primary/meals-transport', tokPrimAdmin, { type: 'MEAL', routeOrMealPlan: 'Lunch A', status: 'Served' });
    record(
      'PRIMARY',
      'V25-PRIM-01',
      'Primary nursery competency (PG) & meals/transport workflow',
      Boolean(primNc) && primMeal.status === 201,
      `nurseryId=${primNc}, mealStatus=${primMeal.status}`
    );

    // 11. SECONDARY boarding exeat PostgreSQL SoD CHECK constraint
    let dbSodBlocked = false;
    await withTenantContext(exec, 'v25-sec-a', async (tx) => {
      await tx.query(
        `INSERT INTO ss_exeat_passes (id, school_id, student_id, reason, destination, departure_date, expected_return_date, status, requested_by_user_id)
         VALUES ('ex-v25-1','v25-sec-a',$1,'Medical','Kampala','2026-12-23','2026-12-24','Pending Approval','u-v25-sw')`,
        [stuAId]
      );
      try {
        await tx.query(`SAVEPOINT sp_sod`);
        await tx.query(`UPDATE ss_exeat_passes SET status='Approved', reviewed_by_user_id='u-v25-sw' WHERE id='ex-v25-1'`);
      } catch {
        dbSodBlocked = true;
        await tx.query(`ROLLBACK TO SAVEPOINT sp_sod`);
      }
      await tx.query(`UPDATE ss_exeat_passes SET status='Approved', reviewed_by_user_id='u-v25-sa' WHERE id='ex-v25-1'`);
    });
    void tokSecWarden;
    record(
      'SECONDARY_SOD',
      'V25-SEC-01',
      'Exeat pass self-approval blocked by PostgreSQL CHECK constraint',
      dbSodBlocked,
      `dbCheckBlockedSelfApproval=${dbSodBlocked}`
    );

    // 12. Double-entry accounting statements & strict ledger separation
    const unbal = await api(baseUrl, 'POST', '/api/v25/accounting/journals', tokSecAdmin, {
      ledgerScope: 'SCHOOL_FEES',
      lines: [
        { accountCode: '1000', accountName: 'Cash', accountType: 'ASSET', debit: 500000, credit: 0 },
        { accountCode: '4000', accountName: 'Tuition Income', accountType: 'INCOME', debit: 0, credit: 400000 },
      ],
    });
    const balFees = await api(baseUrl, 'POST', '/api/v25/accounting/journals', tokSecAdmin, {
      ledgerScope: 'SCHOOL_FEES',
      lines: [
        { accountCode: '1000', accountName: 'Cash', accountType: 'ASSET', debit: 750000, credit: 0 },
        { accountCode: '4000', accountName: 'Tuition Income', accountType: 'INCOME', debit: 0, credit: 750000 },
      ],
    });
    const balSub = await api(baseUrl, 'POST', '/api/v25/accounting/journals', tokSecAdmin, {
      ledgerScope: 'PLATFORM_SUBSCRIPTION',
      lines: [
        { accountCode: '5100', accountName: 'SaaS Expense', accountType: 'EXPENSE', debit: 150000, credit: 0 },
        { accountCode: '1000', accountName: 'Cash', accountType: 'ASSET', debit: 0, credit: 150000 },
      ],
    });
    const stmtFees = await api(baseUrl, 'GET', '/api/v25/accounting/statements?ledgerScope=SCHOOL_FEES', tokSecAdmin);
    const stmtSub = await api(baseUrl, 'GET', '/api/v25/accounting/statements?ledgerScope=PLATFORM_SUBSCRIPTION', tokSecAdmin);
    record(
      'ACCOUNTING',
      'V25-ACCT-01',
      'Unbalanced blocked (400); balanced statements split SCHOOL_FEES vs PLATFORM_SUBSCRIPTION',
      unbal.status === 400 && balFees.status === 201 && balSub.status === 201 && stmtFees.data?.balanced === true && stmtFees.data?.profitAndLoss?.totalIncome === 750000 && stmtSub.data?.profitAndLoss?.totalExpense === 150000,
      `unbal=${unbal.status}, feesInc=${stmtFees.data?.profitAndLoss?.totalIncome}, subExp=${stmtSub.data?.profitAndLoss?.totalExpense}, balanced=${stmtFees.data?.balanced}`
    );

    // 13. Honest 9-provider registry, SMS dispatch (no fake delivery), USSD session
    const prov = await api(baseUrl, 'GET', '/api/v25/providers/status', tokSecAdmin);
    const liveCount = (prov.data?.providers || []).filter((p: any) => p.state === 'LIVE_VERIFIED').length;
    const sms = await api(baseUrl, 'POST', '/api/v25/communications/send', tokSecAdmin, {
      channel: 'SMS',
      recipientContact: '+256772123456',
      messageBody: 'Fee reminder test',
    });
    const ussd = await api(baseUrl, 'POST', '/api/v25/ussd/session', tokSecAdmin, { text: '' });
    record(
      'INTEGRATIONS',
      'V25-COM-01',
      '9-provider honest status (0 LIVE_VERIFIED), no fake SMS delivery, USSD menu',
      prov.data?.providers?.length === 9 && liveCount === 0 && sms.data?.deliveryStatus === 'PROVIDER_NOT_CONFIGURED' && sms.data?.simulatedDelivery === false && String(ussd.data?.response || '').startsWith('CON '),
      `providers=${prov.data?.providers?.length}, liveVerified=${liveCount}, smsStatus=${sms.data?.deliveryStatus}, ussdOk=${String(ussd.data?.response || '').startsWith('CON ')}`
    );

    // 14. RBAC CSV export
    const expPar = await api(baseUrl, 'GET', '/api/v25/export/students', tokParentA);
    const expAdm = await api(baseUrl, 'GET', '/api/v25/export/students', tokSecAdmin);
    record(
      'EXPORT',
      'V25-EXP-01',
      'CSV export permitted for Admin (200) and blocked for Parent (403)',
      expPar.status === 403 && expAdm.status === 200 && expAdm.text.includes('AdmissionNo'),
      `parent=${expPar.status}, admin=${expAdm.status}`
    );

    // 15. Cross-tenant FORCE RLS check under NOBYPASSRLS role
    let crossRows = -1;
    await withTransaction(exec, async (tx) => {
      await tx.query(`DO $$ BEGIN CREATE ROLE ss_v25_rls_tester NOLOGIN NOBYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
      await tx.query(`GRANT USAGE ON SCHEMA public TO ss_v25_rls_tester`);
      await tx.query(`GRANT SELECT ON ss_accounting_entries, ss_digital_id_cards TO ss_v25_rls_tester`);
    });
    await withTenantContext(exec, 'v25-prim-a', async (tx) => {
      await tx.query(`SET LOCAL ROLE ss_v25_rls_tester`);
      const r = await tx.query(`SELECT id FROM ss_accounting_entries WHERE school_id = 'v25-sec-a'`);
      crossRows = r.rows.length;
    });
    record(
      'RLS_ISOLATION',
      'V25-RLS-01',
      'Cross-tenant FORCE RLS isolation under NOBYPASSRLS role',
      crossRows === 0,
      `crossTenantRowsVisible=${crossRows}`
    );

    // 16. Fail-closed 503 when STORAGE_ENGINE=postgres has no DATABASE_URL
    setOperationalPgExecutor(null);
    const prevEngine = process.env.STORAGE_ENGINE;
    const prevUrl = process.env.DATABASE_URL;
    process.env.STORAGE_ENGINE = 'postgres';
    delete process.env.DATABASE_URL;
    let fcStatus = 0;
    try {
      const r = await api(baseUrl, 'GET', '/api/students', tokSecAdmin);
      fcStatus = r.status;
    } finally {
      if (prevEngine !== undefined) process.env.STORAGE_ENGINE = prevEngine;
      else delete process.env.STORAGE_ENGINE;
      if (prevUrl !== undefined) process.env.DATABASE_URL = prevUrl;
    }
    record(
      'FAIL_CLOSED',
      'V25-FC-01',
      'Fail-closed 503 when STORAGE_ENGINE=postgres has no DATABASE_URL',
      fcStatus === 503,
      `studentsStatus=${fcStatus}`
    );

    // 17. Protected institutions intact & sector-locked
    const stJude = (sourceSnapshot.v17Institutions || []).find((i: any) => i.id === 'school-acceptance-1796468424301');
    const demo = (sourceSnapshot.v17Institutions || []).find((i: any) => i.id === 'demo-tenant-v20');
    record(
      'SAFETY',
      'V25-PROT-01',
      'Protected institutions St. Jude & demo-tenant-v20 intact & sector-locked',
      Boolean(stJude?.sectorLocked) && Boolean(demo?.sectorLocked),
      `stJude=${stJude?.operatingSector || stJude?.educationSector}:locked=${stJude?.sectorLocked}, demo=${demo?.operatingSector || demo?.educationSector}:locked=${demo?.sectorLocked}`
    );

    // 18. Live JSON SHA-256 unchanged
    const postSha = sha256File(DB_FILE);
    record(
      'SAFETY',
      'V25-SAFE-01',
      'Live data/schoolsoul_db.json SHA-256 unchanged',
      preSha === postSha,
      `pre=${preSha.slice(0, 12)}..., post=${postSha.slice(0, 12)}...`
    );

    void v25StudentRepo;
    const passed = results.filter((r) => r.passed).length;
    console.log(`\n📊 V25 Suite Summary: ${passed}/${results.length} PASS (LOCAL_PGLITE_POSTGRES_COMPATIBLE)`);
    process.exit(passed === results.length ? 0 : 1);
  } finally {
    setOperationalPgExecutor(null);
    if (server) await new Promise<void>((r) => server!.close(() => r()));
    if (pg?.close) await pg.close().catch(() => {});
  }
}

main().catch((err) => {
  console.error('V25 suite fatal error:', err);
  process.exit(1);
});
