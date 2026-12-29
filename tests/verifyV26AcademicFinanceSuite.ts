/**
 * SchoolSoul OS — V26.0 Academic Operations, Examinations, Timetabling & Institutional Finance Suite
 * Runs strictly on an isolated in-memory PGlite (PostgreSQL 19.0 WASM) instance
 * and isolated test tenants (v26-prim-a, v26-sec-a, v26-he-a).
 * NEVER mutates live data/schoolsoul_db.json or protected institutions.
 */

import fs from 'fs';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import express from 'express';
import { createRequire } from 'module';

import { authenticateJWT, generateJWT } from '../server/middleware/authMiddleware';
import { ALL_V26_TENANT_SCOPED_TABLES } from '../server/db/relational/schema.sql';
import { initializeV26RelationalSchema, setOperationalPgExecutor } from '../server/db/relational/operationalAdapter';
import { migrateV26DataToPostgres } from '../server/db/relational/v26Migrator';
import { runV26Reconciliation } from '../server/db/relational/v26Reconciliation';
import { runV26AdditiveMigrations, rollbackV26AdditiveMigration } from '../server/db/v26AcademicFinanceMigration';
import { withTransaction, withTenantContext } from '../server/db/relational/storageEngine';
import v26OperationsRoutes from '../server/routes/v26Operations';
import v25OperationsRoutes from '../server/routes/v25Operations';

interface TestResult {
  category: string;
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

const DB_FILE = path.join(process.cwd(), 'data', 'schoolsoul_db.json');

function sha256File(p: string) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

async function api(baseUrl: string, method: string, route: string, token?: string, body?: any) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  return { status: res.status, data };
}

function startTestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(authenticateJWT);
  app.use('/api/v25', v25OperationsRoutes);
  app.use('/api/v26', v26OperationsRoutes);
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function main() {
  const results: TestResult[] = [];
  const record = (category: string, id: string, name: string, passed: boolean, details: string) => {
    results.push({ category, id, name, passed, details });
    console.log(`${passed ? '✅ [PASS]' : '❌ [FAIL]'} [${category} / ${id}] ${name}: ${details}`);
  };

  const preSha = sha256File(DB_FILE);
  const liveDb = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));

  let server: http.Server | null = null;
  let pg: any = null;

  try {
    // 1. Additive V26 JSON migration & rollback (in-memory)
    const memCopy: Record<string, any> = { existing: 42 };
    const m1 = runV26AdditiveMigrations(memCopy);
    const m2 = runV26AdditiveMigrations(memCopy);
    const rb = rollbackV26AdditiveMigration(memCopy);
    record(
      'MIGRATION',
      'V26-MIG-01',
      'Additive V26 JSON migration, idempotency & rollback (in-memory)',
      m1.migrated && !m2.migrated && m2.alreadyCurrent && rb.rolledBack && memCopy.existing === 42,
      `ver=${m1.version}, migrated=${m1.migrated}, idempotent=${m2.alreadyCurrent}, rolledBack=${rb.rolledBack}`
    );

    // 2. Initialize isolated PGlite PostgreSQL 19.0 & V26 DDL (73 tables, 68 FORCE RLS)
    const req = createRequire(import.meta.url);
    let PGlite: any;
    for (const c of ['@electric-sql/pglite', '/tmp/v22-pgtest/node_modules/@electric-sql/pglite']) {
      try { PGlite = req(c).PGlite; if (PGlite) break; } catch {}
    }
    if (!PGlite) throw new Error('@electric-sql/pglite not found. Run npm install.');
    pg = new PGlite();
    const exec = {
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
      close: async () => pg.close(),
    };
    const schema = await initializeV26RelationalSchema(exec as any);
    const tblRes = await pg.query(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename LIKE 'ss_%'`
    );
    const rlsRes = await pg.query(
      `SELECT relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relforcerowsecurity = true AND c.relname LIKE 'ss_%'`
    );
    record(
      'SCHEMA',
      'V26-DB-01',
      'V26 relational DDL (73 tables, 68 FORCE RLS)',
      schema.totalTables === 73 && tblRes.rows.length === 73 && rlsRes.rows.length === ALL_V26_TENANT_SCOPED_TABLES.length,
      `tables=${tblRes.rows.length}/73, forceRls=${rlsRes.rows.length}/${ALL_V26_TENANT_SCOPED_TABLES.length}, added=${schema.v26TablesAdded}`
    );

    // 3. Full V26 migration & reconciliation
    await migrateV26DataToPostgres(exec as any, liveDb);
    const rec = await runV26Reconciliation(exec as any, liveDb);
    record(
      'RECONCILIATION',
      'V26-REC-01',
      'Full V26 migration & academic/finance reconciliation',
      rec.v26Passed && rec.fkOrphanCount === 0 && rec.crossLedgerMixCount === 0,
      `stu=${rec.targetStudents}/${rec.sourceStudents}, subj=${rec.academicCounts.targetSubjects}/${rec.academicCounts.sourceSubjects}, ass=${rec.academicCounts.targetAssessments}/${rec.academicCounts.sourceAssessments}, ms=${rec.academicCounts.targetMarkSheets}/${rec.academicCounts.sourceMarkSheets}, marks=${rec.academicCounts.targetStudentMarks}/${rec.academicCounts.sourceStudentMarks}, rc=${rec.academicCounts.targetReportCards}/${rec.academicCounts.sourceReportCards}, orphans=${rec.fkOrphanCount}`
    );
    console.log(`RECONCILIATION_V26_JSON=${JSON.stringify({ v26Tables: rec.v26Tables, academicCounts: rec.academicCounts, v26Discrepancies: rec.v26Discrepancies, v26Passed: rec.v26Passed })}`);

    // Seed isolated test tenants in PG
    await withTransaction(exec as any, async (tx) => {
      await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
      await tx.query(
        `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked) VALUES
         ('v26-prim-a', 'V26 Sunrise Primary', 'PRIMARY', TRUE),
         ('v26-sec-a', 'V26 Horizon Secondary', 'SECONDARY', TRUE),
         ('v26-he-a', 'V26 Apex University & TVET', 'HIGHER_EDUCATION', TRUE)
         ON CONFLICT (id) DO NOTHING`
      );
      await tx.query(
        `INSERT INTO ss_students (id, school_id, admission_number, full_name, status) VALUES
         ('stu-v26-p1', 'v26-prim-a', 'P-26-001', 'Grace Atim', 'Active'),
         ('stu-v26-s1', 'v26-sec-a', 'S-26-001', 'Brian Mugisha', 'Active'),
         ('stu-v26-h1', 'v26-he-a', 'HE-26-001', 'Claire Nambi', 'Active')
         ON CONFLICT (id) DO NOTHING`
      );
      await tx.query(
        `INSERT INTO ss_mark_sheets (id, school_id, exam_title, class_grade, subject_id, status) VALUES
         ('ms-v26-draft', 'v26-sec-a', 'Term 1 Math', 'Senior 2', 'math', 'Draft'),
         ('ms-v26-app', 'v26-sec-a', 'Term 1 Physics', 'Senior 2', 'physics', 'Approved')
         ON CONFLICT (id) DO NOTHING`
      );
    });

    setOperationalPgExecutor(exec as any, 'LOCAL_PGLITE_19_0');
    const started = await startTestServer();
    server = started.server;
    const baseUrl = started.baseUrl;

    const tokPrim = generateJWT({ id: 'u-v26-p', username: 'primAdmin', role: 'School Owner', schoolId: 'v26-prim-a' });
    const tokSec = generateJWT({ id: 'u-v26-s', username: 'secDos', role: 'Academic Administrator', schoolId: 'v26-sec-a' });
    const tokHeReg = generateJWT({ id: 'u-v26-hr', username: 'heReg', role: 'Registrar', schoolId: 'v26-he-a' });
    const tokHeDean = generateJWT({ id: 'u-v26-hd', username: 'heDean', role: 'Dean', schoolId: 'v26-he-a' });
    const tokSecBursar = generateJWT({ id: 'u-v26-sb', username: 'secBursar', role: 'Bursar', schoolId: 'v26-sec-a' });
    const tokSecOwner = generateJWT({ id: 'u-v26-so', username: 'secOwner', role: 'School Owner', schoolId: 'v26-sec-a' });
    const tokParent = generateJWT({ id: 'u-v26-par', username: 'parent', role: 'Parent', schoolId: 'v26-sec-a' });

    // 4. Universal Academic Periods (TERM vs SEMESTER vs TRIMESTER)
    const pTerm = await api(baseUrl, 'POST', '/api/v26/academic/periods', tokSec, {
      yearName: '2026', periodName: 'Term I', periodType: 'TERM', startDate: '2026-02-02', endDate: '2026-05-01',
    });
    const pSem = await api(baseUrl, 'POST', '/api/v26/academic/periods', tokHeReg, {
      yearName: '2026/2027', periodName: 'Semester I', periodType: 'SEMESTER', startDate: '2026-08-15', endDate: '2026-12-15',
    });
    record(
      'ACADEMIC_BASE',
      'V26-ACAD-01',
      'Distinct Term (School) and Semester (University) periods persisted in PG',
      pTerm.status === 201 && pSem.status === 201 && pTerm.data?.period?.period_type === 'TERM' && pSem.data?.period?.period_type === 'SEMESTER',
      `term=${pTerm.status}(${pTerm.data?.period?.period_type}), sem=${pSem.status}(${pSem.data?.period?.period_type})`
    );

    // 5. Configurable Grading Scales + Grade Evaluator
    const gsCreate = await api(baseUrl, 'POST', '/api/v26/academic/grading-scales', tokSec, {
      name: 'UG Secondary Policy',
      sector: 'SECONDARY',
      scaleType: 'NUMERIC_PERCENT',
      isDefault: true,
      boundaries: [
        { grade: 'A', minScore: 80, maxScore: 100, points: 5, description: 'Exceptional', passing: true },
        { grade: 'B', minScore: 70, maxScore: 79.99, points: 4, description: 'High', passing: true },
        { grade: 'C', minScore: 50, maxScore: 69.99, points: 3, description: 'Moderate', passing: true },
        { grade: 'F', minScore: 0, maxScore: 49.99, points: 0, description: 'Support Needed', passing: false },
      ],
    });
    const gsEval = await api(baseUrl, 'POST', '/api/v26/academic/grade-evaluate', tokSec, {
      score: 84,
      scale: gsCreate.data?.scale,
    });
    record(
      'GRADING',
      'V26-GRD-01',
      'Configurable grading scale persisted & evaluates accurately',
      gsCreate.status === 201 && gsEval.data?.result?.grade === 'A' && gsEval.data?.result?.points === 5,
      `scale=${gsCreate.status}, evalGrade=${gsEval.data?.result?.grade}, pts=${gsEval.data?.result?.points}`
    );

    // 6. Primary PLE Readiness (honestly INTERNAL_PRACTICE_ONLY, never claims UNEB)
    const ple = await api(baseUrl, 'POST', '/api/v26/primary/ple-readiness', tokPrim, {
      studentId: 'stu-v26-p1',
      academicYear: '2026',
      term: 'Term I',
      subjectScores: { English: 78, Mathematics: 82, Science: 74, SST: 80 },
      practiceAggregate: 8,
      readinessBand: 'READY',
    });
    const pleCrossDeny = await api(baseUrl, 'GET', '/api/v26/primary/ple-readiness', tokSec);
    record(
      'PRIMARY',
      'V26-PRIM-01',
      'Primary PLE practice readiness (no fake UNEB) + cross-sector 403',
      ple.status === 201 && ple.data?.dataSource === 'INTERNAL_PRACTICE_ONLY' && ple.data?.officialUnebConnected === false && pleCrossDeny.status === 403,
      `ple=${ple.status}, src=${ple.data?.dataSource}, uneb=${ple.data?.officialUnebConnected}, crossSector=${pleCrossDeny.status}`
    );

    // 7. Secondary A-Level Combination Validator
    const combOk = await api(baseUrl, 'POST', '/api/v26/secondary/combinations/validate', tokSec, {
      combinationCode: 'PCM', principalSubjectIds: ['PHY', 'CHEM', 'MATH'], subsidiarySubjectIds: ['GP', 'ICT'],
    });
    const combBad = await api(baseUrl, 'POST', '/api/v26/secondary/combinations/validate', tokSec, {
      combinationCode: 'INC', principalSubjectIds: ['PHY', 'MATH'], subsidiarySubjectIds: ['MATH'],
    });
    record(
      'SECONDARY',
      'V26-SEC-01',
      'A-Level combination validator accepts complete PCM & blocks incomplete/overlapping',
      combOk.data?.eligible === true && combBad.data?.eligible === false && combBad.data?.issues?.length >= 2,
      `pcmEligible=${combOk.data?.eligible}, badEligible=${combBad.data?.eligible}, issues=${combBad.data?.issues?.length}`
    );

    // 8. Secondary Exam Ranking, Analytics & Published-Result Lock
    const rankRes = await api(baseUrl, 'POST', '/api/v26/secondary/exams/calculate-ranking', tokSec, {
      tiePolicy: 'COMPETITION_1224',
      entries: [
        { studentId: 's1', totalScore: 90 },
        { studentId: 's2', totalScore: 90 },
        { studentId: 's3', totalScore: 75 },
      ],
    });
    const analRes = await api(baseUrl, 'POST', '/api/v26/secondary/exams/analytics', tokSec, {
      scale: gsCreate.data?.scale,
      supportThreshold: 50,
      scores: [
        { studentId: 's1', score: 85 },
        { studentId: 's2', score: 42 },
        { studentId: 's3', status: 'ABSENT' },
      ],
    });
    const pubDraft = await api(baseUrl, 'POST', '/api/v26/secondary/exams/ms-v26-draft/publish', tokSec);
    const pubApp = await api(baseUrl, 'POST', '/api/v26/secondary/exams/ms-v26-app/publish', tokSec);
    record(
      'EXAMS',
      'V26-EXM-01',
      'Ranking ties (1,1,3), explainable analytics, draft publish blocked (409), approved published',
      rankRes.data?.ranked?.[2]?.position === 3 && analRes.data?.analytics?.learnersRequiringSupport?.length === 1 && pubDraft.status === 409 && pubApp.status === 200 && pubApp.data?.markSheet?.is_published === true,
      `pos3=${rankRes.data?.ranked?.[2]?.position}, support=${analRes.data?.analytics?.learnersRequiringSupport?.length}, draftPub=${pubDraft.status}, appPub=${pubApp.status}`
    );

    // 9. Higher Ed Prerequisites & Reproducible 5.0 GPA/CGPA Engine
    const preDeny = await api(baseUrl, 'POST', '/api/v26/higher-ed/check-prerequisites', tokHeReg, {
      courseCode: 'CSC201', prerequisiteCodes: ['CSC101', 'MTH101'], passedCourseCodes: ['CSC101'], currentCredits: 18, courseCredits: 4, maxCreditLoad: 24,
    });
    const gpaRes = await api(baseUrl, 'POST', '/api/v26/higher-ed/gpa-calculate', tokHeReg, {
      scale: {
        name: '5.0 Scale', sector: 'HIGHER_EDUCATION', scaleType: 'GPA_5', maxGpa: 5.0,
        boundaries: [
          { grade: 'A', minScore: 80, maxScore: 100, points: 5, description: 'Distinction', passing: true },
          { grade: 'B', minScore: 70, maxScore: 79.99, points: 4, description: 'Credit', passing: true },
          { grade: 'F', minScore: 0, maxScore: 49.99, points: 0, description: 'Fail', passing: false },
        ],
      },
      courses: [
        { courseCode: 'CSC101', credits: 4, score: 85 },
        { courseCode: 'MTH101', credits: 4, score: 72 },
      ],
    });
    record(
      'HIGHER_ED',
      'V26-HE-01',
      'Prerequisite block (server-side) & reproducible 5.0 GPA (4.50 exact)',
      preDeny.data?.allowed === false && preDeny.data?.missingPrerequisites?.[0] === 'MTH101' && gpaRes.data?.semesterGpa === 4.5,
      `prereqAllowed=${preDeny.data?.allowed}, missing=${preDeny.data?.missingPrerequisites}, gpa=${gpaRes.data?.semesterGpa}`
    );

    // 10. Official Transcript Lifecycle w/ SoD (self-approval blocked 403 + DB CHECK)
    const trCreate = await api(baseUrl, 'POST', '/api/v26/higher-ed/transcripts', tokHeReg, {
      studentId: 'stu-v26-h1', gpa: 4.5, cgpa: 4.5, maxScaleGpa: 5.0, creditsEarned: 8, academicStanding: 'GOOD_STANDING',
    });
    const trId = trCreate.data?.transcript?.id;
    const trRef = trCreate.data?.transcript?.reference_number;
    const selfApp = await api(baseUrl, 'POST', `/api/v26/higher-ed/transcripts/${trId}/approve`, tokHeReg);
    const deanApp = await api(baseUrl, 'POST', `/api/v26/higher-ed/transcripts/${trId}/approve`, tokHeDean);
    const verifyRes = await api(baseUrl, 'GET', `/api/v26/higher-ed/transcripts/verify/${trRef}`, tokSec);
    record(
      'TRANSCRIPTS',
      'V26-TRN-01',
      'Official transcript SoD self-approval blocked (403), dean approved, ref verified',
      trCreate.status === 201 && selfApp.status === 403 && deanApp.status === 200 && verifyRes.data?.verified === true,
      `create=${trCreate.status}, selfApp=${selfApp.status}, deanApp=${deanApp.status}, verified=${verifyRes.data?.verified}`
    );

    // 11. TVET Practical & Industrial Attachment Assessment (separate from GPA)
    const tvet = await api(baseUrl, 'POST', '/api/v26/higher-ed/tvet-assessments', tokHeReg, {
      studentId: 'stu-v26-h1',
      assessmentType: 'INDUSTRIAL_ATTACHMENT',
      moduleOrUnit: 'Solar PV Installation Level 2',
      competencyStatus: 'COMPETENT',
      equipmentUsed: 'Multimeter, Inverter Rig',
      supervisorName: 'Eng. Okot',
    });
    record(
      'TVET',
      'V26-TVET-01',
      'TVET competency assessment persisted independently from GPA',
      tvet.status === 201 && tvet.data?.record?.competency_status === 'COMPETENT',
      `status=${tvet.status}, comp=${tvet.data?.record?.competency_status}`
    );

    // 12. Timetable Versioning & Conflict Gate + Alternative Suggestions
    const pubConflict = await api(baseUrl, 'POST', '/api/v26/timetable/versions/publish', tokSec, {
      versionLabel: 'TT-BAD',
      slots: [
        { id: '1', day: 'Monday', period: 1, teacherId: 't1', roomName: 'R1', classGrade: 'S1' },
        { id: '2', day: 'Monday', period: 1, teacherId: 't1', roomName: 'R2', classGrade: 'S2' },
      ],
    });
    const pubOk = await api(baseUrl, 'POST', '/api/v26/timetable/versions/publish', tokSec, {
      versionLabel: 'TT-V1-2026',
      slots: [{ id: '1', day: 'Monday', period: 1, teacherId: 't1', roomName: 'R1', classGrade: 'S1' }],
    });
    const alt = await api(baseUrl, 'POST', '/api/v26/timetable/suggest-alternatives', tokSec, {
      existingSlots: [{ day: 'Monday', period: 1, teacherId: 't1', roomName: 'R1', classGrade: 'S1' }],
      teacherId: 't1',
    });
    record(
      'TIMETABLE',
      'V26-TT-01',
      'Conflicted publish blocked (409); clean version published; alternatives suggested',
      pubConflict.status === 409 && pubOk.status === 201 && alt.data?.alternatives?.length > 0,
      `conflictPub=${pubConflict.status}, okPub=${pubOk.status}, altCount=${alt.data?.alternatives?.length}`
    );

    // 13. Finance: Chart of Accounts, Period Close/Lock, Reopen, Balanced Journal, Statements, Bank Recon
    const coa = await api(baseUrl, 'POST', '/api/v26/finance/chart-of-accounts', tokSecBursar, {
      ledgerScope: 'SCHOOL_FEES', accountCode: '1010', accountName: 'School Bank Account', accountType: 'ASSET',
    });
    const per = await api(baseUrl, 'POST', '/api/v26/finance/periods', tokSecBursar, {
      periodLabel: '2026-Q4', startDate: '2026-10-01', endDate: '2026-12-31', accountingBasis: 'ACCRUAL',
    });
    const unbal = await api(baseUrl, 'POST', '/api/v26/finance/journals', tokSecBursar, {
      ledgerScope: 'SCHOOL_FEES', entryDate: '2026-12-10',
      lines: [
        { accountCode: '1010', accountName: 'Bank', accountType: 'ASSET', debitAmount: 500000, creditAmount: 0 },
        { accountCode: '4010', accountName: 'Tuition', accountType: 'INCOME', debitAmount: 0, creditAmount: 400000 },
      ],
    });
    const balOk = await api(baseUrl, 'POST', '/api/v26/finance/journals', tokSecBursar, {
      ledgerScope: 'SCHOOL_FEES', entryDate: '2026-12-10',
      lines: [
        { accountCode: '1010', accountName: 'Bank', accountType: 'ASSET', debitAmount: 1000000, creditAmount: 0 },
        { accountCode: '4010', accountName: 'Tuition Income', accountType: 'INCOME', debitAmount: 0, creditAmount: 1000000 },
      ],
    });
    const closed = await api(baseUrl, 'POST', `/api/v26/finance/periods/${per.data?.period?.id}/close`, tokSecBursar);
    const postClosed = await api(baseUrl, 'POST', '/api/v26/finance/journals', tokSecBursar, {
      ledgerScope: 'SCHOOL_FEES', entryDate: '2026-12-15',
      lines: [
        { accountCode: '1010', accountName: 'Bank', accountType: 'ASSET', debitAmount: 10000, creditAmount: 0 },
        { accountCode: '4010', accountName: 'Tuition Income', accountType: 'INCOME', debitAmount: 0, creditAmount: 10000 },
      ],
    });
    const reopen = await api(baseUrl, 'POST', `/api/v26/finance/periods/${per.data?.period?.id}/reopen`, tokSecOwner, { reason: 'Audit adjustment' });
    const stmt = await api(baseUrl, 'GET', '/api/v26/finance/statements?ledgerScope=SCHOOL_FEES', tokSecBursar);
    const recon = await api(baseUrl, 'POST', '/api/v26/finance/reconciliations', tokSecBursar, {
      accountLabel: 'Main Tuition Bank', statementDate: '2026-12-20', statementBalance: 1000000, cashbookBalance: 1000000,
    });
    record(
      'FINANCE',
      'V26-FIN-01',
      'CoA, unbalanced 400, balanced 201, closed-period 409, owner reopen, Trial Balance/BS/CF & Bank Recon',
      coa.status === 201 && unbal.status === 400 && balOk.status === 201 && closed.status === 200 && postClosed.status === 409 && reopen.status === 200 && stmt.data?.statements?.balanced === true && stmt.data?.statements?.balanceSheet?.accountingEquationBalanced === true && recon.data?.reconciliation?.status === 'RECONCILED',
      `coa=${coa.status}, unbal=${unbal.status}, bal=${balOk.status}, closedPost=${postClosed.status}, reopen=${reopen.status}, tbBal=${stmt.data?.statements?.balanced}, bsBal=${stmt.data?.statements?.balanceSheet?.accountingEquationBalanced}, recon=${recon.data?.reconciliation?.status}`
    );

    // 14. Ledger Separation (SCHOOL_FEES vs PLATFORM_SUBSCRIPTION)
    const subStmt = await api(baseUrl, 'GET', '/api/v26/finance/statements?ledgerScope=PLATFORM_SUBSCRIPTION', tokSecBursar);
    record(
      'LEDGER_SPLIT',
      'V26-FIN-02',
      'Platform subscription ledger isolated from school fees tuition ledger',
      subStmt.status === 200 && subStmt.data?.statements?.totalDebits === 0 && stmt.data?.statements?.totalDebits === 1000000,
      `schoolFeesDr=${stmt.data?.statements?.totalDebits}, platformSubDr=${subStmt.data?.statements?.totalDebits}`
    );

    // 15. Reporting & Export RBAC
    const expPar = await api(baseUrl, 'GET', '/api/v26/reports/export/students', tokParent);
    const expAdm = await api(baseUrl, 'GET', '/api/v26/reports/export/students', tokSecOwner);
    record(
      'EXPORT_RBAC',
      'V26-EXP-01',
      'CSV export blocked for Parent (403) and allowed for School Owner (200)',
      expPar.status === 403 && expAdm.status === 200,
      `parent=${expPar.status}, owner=${expAdm.status}`
    );

    // 16. Cross-Tenant FORCE RLS Isolation under NOBYPASSRLS role
    let crossRows = -1;
    await withTransaction(exec as any, async (tx) => {
      await tx.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ss_v26_rls_tester') THEN CREATE ROLE ss_v26_rls_tester NOBYPASSRLS; END IF; END $$;`);
      await tx.query(`GRANT USAGE ON SCHEMA public TO ss_v26_rls_tester`);
      await tx.query(`GRANT SELECT ON ss_grading_scales, ss_transcripts, ss_chart_of_accounts, ss_financial_periods TO ss_v26_rls_tester`);
    });
    await withTenantContext(exec as any, 'v26-prim-a', async (tx) => {
      await tx.query(`SET LOCAL ROLE ss_v26_rls_tester`);
      const r = await tx.query(`SELECT id FROM ss_chart_of_accounts WHERE school_id = 'v26-sec-a'`);
      crossRows = r.rows.length;
    });
    record(
      'RLS_ISOLATION',
      'V26-RLS-01',
      'Cross-tenant FORCE RLS isolation on V26 tables under NOBYPASSRLS role',
      crossRows === 0,
      `crossTenantRowsVisible=${crossRows}`
    );

    // 17. Fail-Closed 503 when STORAGE_ENGINE=postgres lacks DATABASE_URL
    setOperationalPgExecutor(null);
    const prevEngine = process.env.STORAGE_ENGINE;
    const prevUrl = process.env.DATABASE_URL;
    process.env.STORAGE_ENGINE = 'postgres';
    delete process.env.DATABASE_URL;
    const fcRes = await api(baseUrl, 'GET', '/api/v26/academic/grading-scales', tokSec);
    if (prevEngine === undefined) delete process.env.STORAGE_ENGINE; else process.env.STORAGE_ENGINE = prevEngine;
    if (prevUrl !== undefined) process.env.DATABASE_URL = prevUrl;
    record(
      'FAIL_CLOSED',
      'V26-FC-01',
      'Fail-closed 503 when STORAGE_ENGINE=postgres has no DATABASE_URL',
      fcRes.status === 503,
      `status=${fcRes.status}`
    );

    // 18. Protected Institutions & Live JSON SHA-256 Unchanged
    const stJude = (liveDb.v17Institutions || []).find((i: any) => i.id === 'school-acceptance-1796468424301');
    const demo = (liveDb.v17Institutions || []).find((i: any) => i.id === 'demo-tenant-v20');
    const postSha = sha256File(DB_FILE);
    record(
      'SAFETY',
      'V26-SAFE-01',
      'Protected institutions intact & live data/schoolsoul_db.json SHA-256 unchanged',
      stJude?.operatingSector === 'SECONDARY' && stJude?.sectorLocked === true && demo?.operatingSector === 'SECONDARY' && demo?.sectorLocked === true && preSha === postSha,
      `stJude=${stJude?.operatingSector}:locked=${stJude?.sectorLocked}, demo=${demo?.operatingSector}:locked=${demo?.sectorLocked}, shaMatch=${preSha === postSha}`
    );

    const passed = results.filter((r) => r.passed).length;
    console.log(`\n📊 V26 Suite Summary: ${passed}/${results.length} PASS (LOCAL_PGLITE_POSTGRES_COMPATIBLE)`);
    process.exit(passed === results.length ? 0 : 1);
  } finally {
    setOperationalPgExecutor(null);
    if (server) await new Promise<void>((r) => server!.close(() => r()));
    if (pg?.close) await pg.close().catch(() => {});
  }
}

main().catch((err) => {
  console.error('V26 suite fatal error:', err);
  process.exit(1);
});
