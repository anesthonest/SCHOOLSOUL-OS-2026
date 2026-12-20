import http from 'http';
import fs from 'fs';
import path from 'path';
import express from 'express';
import { readServerDB, writeServerDB, initServerDatabase } from '../db/store';
import { CURRENT_SCHEMA_VERSION, runServerMigrations, rollbackLastMigration } from '../db/migrations';
import { authenticateJWT, generateJWT } from '../middleware/authMiddleware';
import { academicsRouter } from '../routes/academics';
import { financeRouter } from '../routes/finance';
import attendanceRouter from '../routes/attendance';
import { staffRouter } from '../routes/staff';
import { regulationsRouter } from '../routes/regulations';
import { reportsRouter } from '../routes/reports';
import studentsRouter from '../routes/students';

export interface V7TestResult {
  category: string;
  id: string;
  name: string;
  status: 'PASS' | 'FAIL';
  details: string;
}

async function apiReq(
  baseUrl: string,
  method: string,
  endpoint: string,
  token?: string,
  body?: any
): Promise<{ status: number; data: any }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data };
}

export async function runV7CompleteVerificationSuite(): Promise<V7TestResult[]> {
  const results: V7TestResult[] = [];
  const assert = (cond: boolean, category: string, id: string, name: string, details: string) => {
    results.push({ category, id, name, status: cond ? 'PASS' : 'FAIL', details });
  };

  console.log('\n================================================================');
  console.log('🇺🇬 RUNNING SCHOOLSOUL OS V7.0 COMPLETE OPERATIONS AUDIT SUITE');
  console.log('================================================================\n');

  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const preTestRaw = fs.existsSync(dbPath) ? fs.readFileSync(dbPath, 'utf-8') : null;

  let server: http.Server | null = null;

  try {
    await initServerDatabase();

    // =========================================================================
    // 1. SCHEMA MIGRATION 2026.7.0, IDEMPOTENCY & NON-DESTRUCTIVE ROLLBACK
    // =========================================================================
    const preMigDb = readServerDB();
    const initialStudentCount = (preMigDb.students || []).length;
    const initialUserCount = (preMigDb.users || []).length;

    const mig1 = runServerMigrations(preMigDb);
    const mig2 = runServerMigrations(preMigDb); // Must be idempotent
    const schemaAfterMig = preMigDb.schemaVersion;
    const rollbackRes = rollbackLastMigration(preMigDb);
    const studentsAfterRollback = (preMigDb.students || []).length;
    const usersAfterRollback = (preMigDb.users || []).length;
    const mig3 = runServerMigrations(preMigDb); // Re-apply cleanly
    writeServerDB(preMigDb);

    assert(
      schemaAfterMig === CURRENT_SCHEMA_VERSION &&
        mig2.migrated === false &&
        rollbackRes.success &&
        studentsAfterRollback === initialStudentCount &&
        usersAfterRollback === initialUserCount &&
        preMigDb.schemaVersion === CURRENT_SCHEMA_VERSION &&
        mig3.migrated === true,
      'Migration & Schema',
      'V7-MIG-01',
      'Schema 2026.7.0 Idempotent Migration & Non-Destructive Rollback',
      `Preserved ${initialStudentCount} students & ${initialUserCount} users across migrate->idempotent(migrated=${mig2.migrated})->rollback(${rollbackRes.rolledBackVersion})->reapply.`
    );

    // =========================================================================
    // BOOT EPHEMERAL EXPRESS APP WITH REAL AUTH + ALL V7 ROUTE MODULES
    // =========================================================================
    const app = express();
    app.use(express.json({ limit: '10mb' }));
    app.use(authenticateJWT);
    app.use('/api/students', studentsRouter);
    app.use('/api/academics', academicsRouter);
    app.use('/api/finance', financeRouter);
    app.use('/api/attendance', attendanceRouter);
    app.use('/api/staff', staffRouter);
    app.use('/api/regulations', regulationsRouter);
    app.use('/api/reports', reportsRouter);

    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // Seed two isolated tenant schools + role-separated users directly in test DB
    const db = readServerDB();
    const schoolA = 'sch-v7-alpha';
    const schoolB = 'sch-v7-beta';
    const now = new Date().toISOString();

    const testUsers = [
      { id: 'v7-u-head-a', schoolId: schoolA, username: 'head_a', fullName: 'Headteacher Alpha', role: 'Headteacher', status: 'Active' },
      { id: 'v7-u-dos-a', schoolId: schoolA, username: 'dos_a', fullName: 'DOS Alpha', role: 'Academic Administrator', status: 'Active' },
      { id: 'v7-u-bursar-a', schoolId: schoolA, username: 'bursar_a', fullName: 'Bursar Alpha', role: 'Bursar', status: 'Active' },
      { id: 'v7-u-teacher-a', schoolId: schoolA, username: 'teacher_a', fullName: 'Teacher Alpha', role: 'Teacher', status: 'Active' },
      { id: 'v7-u-student-a', schoolId: schoolA, username: 'student_a', fullName: 'Student Alpha', role: 'Student', status: 'Active' },
      { id: 'v7-u-head-b', schoolId: schoolB, username: 'head_b', fullName: 'Headteacher Beta', role: 'Headteacher', status: 'Active' },
    ];

    db.users = (db.users || []).filter((u: any) => !String(u.id || '').startsWith('v7-u-'));
    for (const u of testUsers) {
      db.users.push({ ...u, email: `${u.username}@test.ug`, passwordHash: 'test', createdAt: now, updatedAt: now } as any);
    }

    // Seed clean tenant students for School A & School B
    db.students = db.students || [];
    db.students.unshift(
      {
        id: 'v7-stu-a1',
        schoolId: schoolA,
        studentId: 'LIN-A1',
        admissionNumber: 'ADM-V7-A001',
        firstName: 'Kato',
        lastName: 'Mugisha',
        fullName: 'Kato Mugisha',
        gender: 'Male',
        dateOfBirth: '2009-04-12',
        classGrade: 'Senior 5',
        stream: 'Sciences',
        residenceType: 'Boarding',
        status: 'Active',
        guardianName: 'Sarah Mugisha',
        guardianPhone: '+256772001122',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'v7-stu-a2',
        schoolId: schoolA,
        studentId: 'LIN-A2',
        admissionNumber: 'ADM-V7-A002',
        firstName: 'Namukasa',
        lastName: 'Grace',
        fullName: 'Namukasa Grace',
        gender: 'Female',
        dateOfBirth: '2009-08-21',
        classGrade: 'Senior 5',
        stream: 'Sciences',
        residenceType: 'Day',
        status: 'Active',
        guardianName: 'Peter Namukasa',
        guardianPhone: '+256752998877',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'v7-stu-b1',
        schoolId: schoolB,
        studentId: 'LIN-B1',
        admissionNumber: 'ADM-V7-B001',
        firstName: 'Okello',
        lastName: 'Denis',
        fullName: 'Okello Denis',
        gender: 'Male',
        dateOfBirth: '2010-02-05',
        classGrade: 'Senior 5',
        stream: 'North',
        residenceType: 'Day',
        status: 'Active',
        createdAt: now,
        updatedAt: now,
      }
    );

    // Seed SaaS billing entry inside School A paymentRecords/financialTransactions to verify financial isolation!
    db.paymentRecords = db.paymentRecords || [];
    db.paymentRecords.unshift({
      id: 'saas-tx-isolation-test',
      schoolId: schoolA,
      ledgerScope: 'SAAS_SUBSCRIPTION',
      amountPaidUGX: 9999999,
      paymentMethod: 'Pesapal',
      transactionReference: 'SAAS-ONLY-9999',
      status: 'Completed',
      date: now.split('T')[0],
      timestamp: now,
    } as any);
    db.financialTransactions = db.financialTransactions || [];
    db.financialTransactions.unshift({
      id: 'saas-cashbook-leak-check',
      schoolId: schoolA,
      ledgerScope: 'SAAS_SUBSCRIPTION',
      transactionType: 'Income',
      category: 'Platform Subscription',
      amountUGX: 9999999,
      description: 'SchoolSoul OS SaaS Plan Renewal',
      date: now.split('T')[0],
      timestamp: now,
    } as any);

    writeServerDB(db);

    const tokHeadA = generateJWT({ id: 'v7-u-head-a', username: 'head_a', role: 'Headteacher', schoolId: schoolA, fullName: 'Headteacher Alpha' });
    const tokDosA = generateJWT({ id: 'v7-u-dos-a', username: 'dos_a', role: 'Academic Administrator', schoolId: schoolA, fullName: 'DOS Alpha' });
    const tokBursarA = generateJWT({ id: 'v7-u-bursar-a', username: 'bursar_a', role: 'Bursar', schoolId: schoolA, fullName: 'Bursar Alpha' });
    const tokTeacherA = generateJWT({ id: 'v7-u-teacher-a', username: 'teacher_a', role: 'Teacher', schoolId: schoolA, fullName: 'Teacher Alpha' });
    const tokStudentA = generateJWT({ id: 'v7-u-student-a', username: 'student_a', role: 'Student', schoolId: schoolA, fullName: 'Student Alpha' });
    const tokHeadB = generateJWT({ id: 'v7-u-head-b', username: 'head_b', role: 'Headteacher', schoolId: schoolB, fullName: 'Headteacher Beta' });

    // =========================================================================
    // 2. RBAC & CROSS-ROLE SECURITY BOUNDARIES
    // =========================================================================
    const unauthRes = await apiReq(baseUrl, 'GET', '/api/finance/dashboard');
    const bursarCreateSubj = await apiReq(baseUrl, 'POST', '/api/academics/subjects', tokBursarA, {
      subjectCode: 'PHY-V7',
      subjectName: 'Physics',
      department: 'Sciences',
    });
    const teacherRevPay = await apiReq(baseUrl, 'POST', '/api/finance/payments/fake-id/request-reversal', tokTeacherA, {
      reason: 'Unauthorized teacher attempt',
    });
    const teacherFinanceReport = await apiReq(baseUrl, 'POST', '/api/reports/generate', tokTeacherA, {
      category: 'Finance',
    });

    assert(
      unauthRes.status === 401 && bursarCreateSubj.status === 403 && teacherRevPay.status === 403 && teacherFinanceReport.status === 403,
      'RBAC & Security',
      'V7-RBAC-01',
      'Unauthenticated Rejection & Cross-Role Permission Boundaries',
      `Unauth=${unauthRes.status}, BursarCreateSubj=${bursarCreateSubj.status}, TeacherReversal=${teacherRevPay.status}, TeacherFinanceReport=${teacherFinanceReport.status}.`
    );

    // =========================================================================
    // 3. DUPLICATE PREVENTION GUARDS & TENANT ISOLATION
    // =========================================================================
    const dupAdmRes = await apiReq(baseUrl, 'POST', '/api/students', tokDosA, {
      firstName: 'Duplicate',
      lastName: 'Student',
      classGrade: 'Senior 5',
      admissionNumber: 'ADM-V7-A001',
    });
    const crossTenantStuUpdate = await apiReq(baseUrl, 'PUT', '/api/students/v7-stu-a1', tokHeadB, {
      stream: 'Tampered',
    });

    const subj1 = await apiReq(baseUrl, 'POST', '/api/academics/subjects', tokDosA, {
      subjectCode: 'MTH-A1',
      subjectName: 'Pure Mathematics',
      department: 'Mathematics',
      educationLevel: 'Upper Secondary (A-Level)',
      curriculumType: 'Ugandan UNEB Traditional',
    });
    const subjDup = await apiReq(baseUrl, 'POST', '/api/academics/subjects', tokDosA, {
      subjectCode: 'MTH-A1',
      subjectName: 'Duplicate Math',
      department: 'Mathematics',
    });

    assert(
      dupAdmRes.status === 409 &&
        crossTenantStuUpdate.status === 403 &&
        subj1.status === 201 &&
        subjDup.status === 400,
      'Duplicates & Isolation',
      'V7-DUP-01',
      'Duplicate Admission/Subject Guards & Cross-Tenant Student Write Block',
      `DupAdmission=${dupAdmRes.status}, CrossTenantPut=${crossTenantStuUpdate.status}, SubjCreate=${subj1.status}, DupSubj=${subjDup.status}.`
    );

    // =========================================================================
    // 4. A-LEVEL COMBINATIONS, ENROLMENT DUPLICATE GUARD & HISTORY PRESERVATION
    // =========================================================================
    const comb1 = await apiReq(baseUrl, 'POST', '/api/academics/combinations', tokDosA, {
      code: 'PCM-V7',
      name: 'Physics, Chemistry, Mathematics',
      track: 'Sciences',
      principalSubjects: ['Physics', 'Chemistry', 'Mathematics'],
      subsidiarySubjects: ['General Paper', 'Sub-ICT'],
    });
    const comb2 = await apiReq(baseUrl, 'POST', '/api/academics/combinations', tokDosA, {
      code: 'BCM-V7',
      name: 'Biology, Chemistry, Mathematics',
      track: 'Sciences',
      principalSubjects: ['Biology', 'Chemistry', 'Mathematics'],
      subsidiarySubjects: ['General Paper', 'Sub-ICT'],
    });
    const comb1Id = comb1.data?.combination?.id;
    const comb2Id = comb2.data?.combination?.id;

    const enr1 = await apiReq(baseUrl, 'POST', '/api/academics/combination-enrolments', tokDosA, {
      studentId: 'v7-stu-a1',
      combinationId: comb1Id,
      academicYear: '2026',
    });
    const enrDup = await apiReq(baseUrl, 'POST', '/api/academics/combination-enrolments', tokDosA, {
      studentId: 'v7-stu-a1',
      combinationId: comb2Id,
      academicYear: '2026',
    });
    const enrTransfer = await apiReq(baseUrl, 'POST', `/api/academics/combination-enrolments/${enr1.data?.enrolment?.id}/change`, tokDosA, {
      newCombinationId: comb2Id,
      reason: 'Learner opted for Biology track',
    });
    const comboSummary = await apiReq(baseUrl, 'GET', '/api/academics/combinations/reports/enrolment-summary?academicYear=2026', tokDosA);
    const crossTenantCombEdit = await apiReq(baseUrl, 'PUT', `/api/academics/combinations/${comb1Id}`, tokHeadB, {
      name: 'Hacked Combo',
    });

    assert(
      comb1.status === 201 &&
        enr1.status === 201 &&
        enrDup.status === 400 &&
        enrTransfer.status === 200 &&
        enrTransfer.data?.previousEnrolment?.isActive === false &&
        enrTransfer.data?.newEnrolment?.combinationCode === 'BCM-V7' &&
        comboSummary.status === 200 &&
        crossTenantCombEdit.status === 403,
      'A-Level Combinations',
      'V7-COMB-01',
      'A-Level Combination Assignment, Duplicate Block, Transfer History & Tenant Guard',
      `Assign=${enr1.status}, DupBlock=${enrDup.status}, Transfer=${enrTransfer.status} (${enrTransfer.data?.newEnrolment?.combinationCode}), CrossTenant=${crossTenantCombEdit.status}.`
    );

    // =========================================================================
    // 5. CLASS LISTS (GUARDIAN GATING) + MARK SHEETS + IMPORT VALIDATION + LOCK/REOPEN + REAL REPORT CARDS
    // =========================================================================
    const classListWithGuardians = await apiReq(baseUrl, 'GET', '/api/academics/class-lists?classGrade=Senior%205&includeGuardians=true', tokDosA);
    const stuRows = classListWithGuardians.data?.rows || [];
    const alphaHasKato = stuRows.some((r: any) => r.id === 'v7-stu-a1' && r.guardianPhone === '+256772001122');
    const alphaLeakedBeta = stuRows.some((r: any) => r.id === 'v7-stu-b1');

    const sheetRes = await apiReq(baseUrl, 'POST', '/api/academics/mark-sheets', tokTeacherA, {
      academicYear: '2026',
      term: 'Term I',
      classGrade: 'Senior 5',
      stream: 'Sciences',
      subjectId: subj1.data?.subject?.id,
      examTitle: 'Midterm Assessment V7',
      assessmentType: 'End of Term Exam',
      maxScore: 100,
    });
    const sheetId = sheetRes.data?.markSheet?.id;

    // Template export check + invalid import rejection (>max, <0, text) + numeric 0 vs blank null distinction
    const tplRes = await apiReq(baseUrl, 'GET', `/api/academics/mark-sheets/${sheetId}/template`, tokTeacherA);
    const importRes = await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${sheetId}/import`, tokTeacherA, {
      rows: [
        { admissionNumber: 'ADM-V7-A001', score: 0, comment: 'Present but scored zero' },
        { admissionNumber: 'ADM-V7-A002', score: 150, comment: 'Invalid over-max' },
        { admissionNumber: 'ADM-V7-A002', score: -5, comment: 'Invalid negative' },
        { admissionNumber: 'ADM-V7-A002', score: 'abc', comment: 'Invalid non-numeric' },
      ],
    });
    const sheetAfterImport = await apiReq(baseUrl, 'GET', `/api/academics/mark-sheets/${sheetId}`, tokTeacherA);
    const katoEntry = (sheetAfterImport.data?.markSheet?.entries || []).find((e: any) => e.studentId === 'v7-stu-a1');
    const graceEntry = (sheetAfterImport.data?.markSheet?.entries || []).find((e: any) => e.studentId === 'v7-stu-a2');

    // Submit by Teacher A -> Self-approve rejected -> DOS A approves & locks -> Edit blocked -> Reopen with reason works
    const submitRes = await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${sheetId}/submit`, tokTeacherA, {});
    const selfApproveRes = await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${sheetId}/approve`, tokTeacherA, { lockImmediately: true });
    const dosApproveRes = await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${sheetId}/approve`, tokDosA, { lockImmediately: true });
    const editLockedRes = await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${sheetId}/scores`, tokTeacherA, {
      entries: [{ studentId: 'v7-stu-a2', score: 84 }],
    });
    const reopenNoReason = await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${sheetId}/reopen`, tokDosA, { reason: 'no' });
    const reopenWithReason = await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${sheetId}/reopen`, tokDosA, {
      reason: 'Moderation correction approved by DOS',
    });
    const editAfterReopen = await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${sheetId}/scores`, tokTeacherA, {
      entries: [{ studentId: 'v7-stu-a2', score: 88, comment: 'Distinction' }],
    });
    const auditLogsRes = await apiReq(baseUrl, 'GET', `/api/academics/mark-sheets/${sheetId}/audit-logs`, tokDosA);

    // Real-marks Report Cards
    const repGenRes = await apiReq(baseUrl, 'POST', '/api/academics/report-cards/generate', tokDosA, {
      classGrade: 'Senior 5',
      term: 'Term I',
      academicYear: '2026',
    });
    const graceCard = (repGenRes.data?.reportCards || []).find((c: any) => c.studentId === 'v7-stu-a2');
    const katoCard = (repGenRes.data?.reportCards || []).find((c: any) => c.studentId === 'v7-stu-a1');

    assert(
      alphaHasKato &&
        !alphaLeakedBeta &&
        tplRes.status === 200 &&
        importRes.status === 200 &&
        importRes.data?.updatedCount === 1 &&
        importRes.data?.rejectedCount === 3 &&
        katoEntry?.score === 0 &&
        graceEntry?.score === null &&
        submitRes.status === 200 &&
        selfApproveRes.status === 403 &&
        dosApproveRes.status === 200 &&
        editLockedRes.status === 403 &&
        reopenNoReason.status === 400 &&
        reopenWithReason.status === 200 &&
        editAfterReopen.status === 200 &&
        (auditLogsRes.data?.auditLogs || []).length >= 3 &&
        graceCard?.averageScore === 88 &&
        katoCard?.averageScore === 0,
      'Academics & Marks',
      'V7-ACA-01',
      'Class Lists, CSV Validation, Null-vs-Zero, Lock/Reopen, Audit Trail & Real Report Cards',
      `Updated=1/Rejected=3, Kato=0/Grace=null, SelfApprove=${selfApproveRes.status}, LockedEdit=${editLockedRes.status}, GraceAvg=${graceCard?.averageScore}%, KatoAvg=${katoCard?.averageScore}%.`
    );

    // =========================================================================
    // 6. FINANCE, SAAS LEDGER ISOLATION, PENDING MOBILE MONEY, RECEIPTS & REVERSAL SoD
    // =========================================================================
    const feeStructRes = await apiReq(baseUrl, 'POST', '/api/finance/fee-structures', tokBursarA, {
      title: 'S.5 Boarding Tuition Term I',
      academicYear: '2026',
      term: 'Term I',
      classGrade: 'Senior 5',
      residenceType: 'Boarding',
      items: [
        { itemName: 'Tuition', amountUGX: 900000, isMandatory: true },
        { itemName: 'Boarding & Meals', amountUGX: 350000, isMandatory: true },
      ],
    });
    await apiReq(baseUrl, 'GET', '/api/finance/accounts', tokBursarA); // Initializes fee accounts

    // Check SaaS subscription isolation on dashboard & cashbook
    const dashBefore = await apiReq(baseUrl, 'GET', '/api/finance/dashboard', tokBursarA);
    const txRes = await apiReq(baseUrl, 'GET', '/api/finance/transactions', tokBursarA);
    const saasLeakedInTx = (txRes.data?.transactions || []).some((t: any) => t.id === 'saas-cashbook-leak-check' || t.ledgerScope === 'SAAS_SUBSCRIPTION');

    // Mobile Money Initiate -> MUST remain Pending Verification with NO receipt; verify without confirmation -> 402
    const momoInitRes = await apiReq(baseUrl, 'POST', '/api/finance/mobile-money/initiate', tokBursarA, {
      studentId: 'v7-stu-a1',
      provider: 'MTN Mobile Money',
      phoneNumber: '+256772123456',
      amountUGX: 250000,
    });
    const pendingMomoId = momoInitRes.data?.payment?.id;
    const prematureVerifyRes = await apiReq(baseUrl, 'POST', `/api/finance/payments/${pendingMomoId}/verify-settle`, tokBursarA, {});

    // Cash payment with idempotencyKey + duplicate reference guard + official receipt check
    const cashPay1 = await apiReq(baseUrl, 'POST', '/api/finance/payments', tokBursarA, {
      studentId: 'v7-stu-a1',
      amountPaidUGX: 500000,
      paymentMethod: 'Cash',
      transactionReference: 'CASH-V7-001',
      idempotencyKey: 'idem-v7-cash-1',
    });
    const cashPayIdemReplay = await apiReq(baseUrl, 'POST', '/api/finance/payments', tokBursarA, {
      studentId: 'v7-stu-a1',
      amountPaidUGX: 500000,
      paymentMethod: 'Cash',
      transactionReference: 'CASH-V7-001',
      idempotencyKey: 'idem-v7-cash-1',
    });
    const cashPayDupRef = await apiReq(baseUrl, 'POST', '/api/finance/payments', tokBursarA, {
      studentId: 'v7-stu-a1',
      amountPaidUGX: 100000,
      paymentMethod: 'Bank Deposit',
      transactionReference: 'CASH-V7-01'.replace('-01', '-001').replace('V7-001', 'V7-001'),
    });
    const receipt1 = cashPay1.data?.receipt;

    // Silent PUT / DELETE on payment must return 403
    const silentPutPay = await apiReq(baseUrl, 'PUT', `/api/finance/payments/${cashPay1.data?.payment?.id}`, tokHeadA, { amountPaidUGX: 1 });
    const silentDelPay = await apiReq(baseUrl, 'DELETE', `/api/finance/payments/${cashPay1.data?.payment?.id}`, tokHeadA);

    // Receipt verify + reprint + cancel reason validation + SoD reversal
    const verifyValidRes = await apiReq(baseUrl, 'GET', `/api/finance/receipts/verify/${receipt1?.verificationCode}`, tokBursarA);
    const reprintRes = await apiReq(baseUrl, 'POST', `/api/finance/receipts/${receipt1?.id}/reprint`, tokBursarA, {});

    // Request reversal by Bursar -> Self-approve rejected -> Headteacher approves -> Balance & receipt reversed!
    const reqRevRes = await apiReq(baseUrl, 'POST', `/api/finance/payments/${cashPay1.data?.payment?.id}/request-reversal`, tokBursarA, {
      reason: 'Incorrect student account credited by cashier',
    });
    const selfRevApprove = await apiReq(baseUrl, 'POST', `/api/finance/adjustments/${reqRevRes.data?.adjustment?.id}/review`, tokBursarA, {
      decision: 'APPROVE',
    });
    const headRevApprove = await apiReq(baseUrl, 'POST', `/api/finance/adjustments/${reqRevRes.data?.adjustment?.id}/review`, tokHeadA, {
      decision: 'APPROVE',
    });
    const verifyAfterReversal = await apiReq(baseUrl, 'GET', `/api/finance/receipts/verify/${receipt1?.verificationCode}`, tokBursarA);

    assert(
      feeStructRes.status === 201 &&
        !saasLeakedInTx &&
        dashBefore.data?.ledgerScope === 'SCHOOL_FEE_OPERATIONS' &&
        momoInitRes.status === 202 &&
        momoInitRes.data?.receiptIssued === false &&
        prematureVerifyRes.status === 402 &&
        cashPay1.status === 201 &&
        cashPayIdemReplay.status === 200 &&
        cashPayIdemReplay.data?.idempotent === true &&
        cashPayDupRef.status === 409 &&
        silentPutPay.status === 403 &&
        silentDelPay.status === 403 &&
        Boolean(receipt1?.amountInWords?.includes('Uganda Shillings')) &&
        verifyValidRes.data?.authentic === true &&
        reprintRes.data?.receipt?.reprintCount === 1 &&
        reqRevRes.status === 201 &&
        selfRevApprove.status === 403 &&
        headRevApprove.status === 200 &&
        headRevApprove.data?.account?.totalPaidUGX === 0 &&
        headRevApprove.data?.account?.outstandingBalanceUGX === 1250000 &&
        verifyAfterReversal.data?.authentic === false &&
        verifyAfterReversal.data?.status === 'REVERSED',
      'Ugandan Finance & Receipts',
      'V7-FIN-01',
      'SaaS Isolation, Unverified MoMo Block, Receipts, Anti-Tamper, Reprint & Reversal SoD',
      `MoMoInit=${momoInitRes.status}/NoReceipt=${!momoInitRes.data?.receiptIssued}, Unverified=${prematureVerifyRes.status}, DupRef=${cashPayDupRef.status}, SelfRev=${selfRevApprove.status}, ReversedBal=${headRevApprove.data?.account?.outstandingBalanceUGX}, PostVerify=${verifyAfterReversal.data?.status}.`
    );

    // =========================================================================
    // 7. ATTENDANCE (AUTHORISED ABSENCE, DUPLICATES, REGISTER, CORRECTION SoD)
    // =========================================================================
    const attDate = '2026-06-15';
    const attBatch1 = await apiReq(baseUrl, 'POST', '/api/attendance/students/batch', tokTeacherA, {
      records: [
        { studentId: 'v7-stu-a1', studentName: 'Kato Mugisha', classGrade: 'Senior 5', stream: 'Sciences', date: attDate, session: 'Morning', status: 'Absent' },
        { studentId: 'v7-stu-a2', studentName: 'Namukasa Grace', classGrade: 'Senior 5', stream: 'Sciences', date: attDate, session: 'Morning', status: 'Authorised Absence', absenceReason: 'Official sports duty' },
      ],
    });
    const attDup = await apiReq(baseUrl, 'POST', '/api/attendance/students/batch', tokTeacherA, {
      records: [
        { studentId: 'v7-stu-a1', studentName: 'Kato Mugisha', classGrade: 'Senior 5', stream: 'Sciences', date: attDate, session: 'Morning', status: 'Present' },
      ],
    });
    const attList = await apiReq(baseUrl, 'GET', `/api/attendance/students?date=${attDate}`, tokTeacherA);
    const katoAttRec = (attList.data?.records || []).find((r: any) => r.studentId === 'v7-stu-a1');
    const corrReq = await apiReq(baseUrl, 'POST', '/api/attendance/correction-requests', tokTeacherA, {
      attendanceRecordId: katoAttRec?.id,
      requestedStatus: 'Authorised Absence',
      reason: 'Parent submitted verified clinic note',
    });
    const corrSelf = await apiReq(baseUrl, 'POST', `/api/attendance/correction-requests/${corrReq.data?.correction?.id}/review`, tokTeacherA, {
      decision: 'APPROVE',
    });
    const corrDos = await apiReq(baseUrl, 'POST', `/api/attendance/correction-requests/${corrReq.data?.correction?.id}/review`, tokDosA, {
      decision: 'APPROVE',
    });
    const attReg = await apiReq(baseUrl, 'GET', '/api/attendance/register?classGrade=Senior%205&month=2026-06', tokDosA);
    const attSum = await apiReq(baseUrl, 'GET', '/api/attendance/summary?classGrade=Senior%205&month=2026-06', tokDosA);

    assert(
      attBatch1.status === 200 &&
        attDup.status === 409 &&
        corrReq.status === 201 &&
        corrSelf.status === 403 &&
        corrDos.status === 200 &&
        attReg.status === 200 &&
        (attSum.data?.totals?.authorisedAbsence || 0) >= 2,
      'Attendance Engine',
      'V7-ATT-01',
      'Authorised Absence, Duplicate Slot Guard, Register Grid & Correction SoD',
      `Batch=${attBatch1.status}, Dup=${attDup.status}, SelfApprove=${corrSelf.status}, DOSApprove=${corrDos.status}, AuthAbsTotal=${attSum.data?.totals?.authorisedAbsence}.`
    );

    // =========================================================================
    // 8. STAFF HR (PRIVILEGE DECOUPLING), REGULATIONS AUDIENCE & CUSTOM REPORTS
    // =========================================================================
    const staffCreateRes = await apiReq(baseUrl, 'POST', '/api/staff', tokHeadA, {
      fullName: 'Okot Emmanuel',
      department: 'Sciences',
      designation: 'Senior Physics Master',
      linkedUserId: 'v7-u-teacher-a',
      isAdmin: true,
      role: 'Administrator',
    });
    const staffId = staffCreateRes.data?.staff?.id;
    const respAssign = await apiReq(baseUrl, 'POST', `/api/staff/${staffId}/responsibilities`, tokHeadA, {
      responsibilityType: 'Class Teacher',
      title: 'Senior 5 Sciences Class Teacher',
      classGrade: 'Senior 5',
      stream: 'Sciences',
    });
    const staffUpdatePrivilegeAttempt = await apiReq(baseUrl, 'PUT', `/api/staff/${staffId}`, tokHeadA, {
      isAdmin: true,
      role: 'Super Administrator',
      permissions: ['ALL'],
    });
    const latestDb = readServerDB();
    const linkedAuthUser = (latestDb.users || []).find((u: any) => u.id === 'v7-u-teacher-a');

    // Regulations audience filter
    const regTeachers = await apiReq(baseUrl, 'POST', '/api/regulations', tokHeadA, {
      title: 'Exam Marking Confidentiality Policy',
      category: 'Examinations & Assessment',
      content: 'Teachers must keep assessment scripts locked until moderation.',
      audience: ['Teachers'],
      requiresAcknowledgement: true,
      status: 'Published',
    });
    const regStudents = await apiReq(baseUrl, 'POST', '/api/regulations', tokHeadA, {
      title: 'Student Uniform & Boarding Conduct',
      category: 'Student Conduct',
      content: 'All learners must observe prep hours from 7:00 PM.',
      audience: ['Students'],
      status: 'Published',
    });
    const studentVisibleRegs = await apiReq(baseUrl, 'GET', '/api/regulations', tokStudentA);
    const teacherAckRes = await apiReq(baseUrl, 'POST', `/api/regulations/${regTeachers.data?.regulation?.id}/acknowledge`, tokTeacherA, {});
    const studentSeesTeacherOnly = (studentVisibleRegs.data?.regulations || []).some((r: any) => r.id === regTeachers.data?.regulation?.id);
    const studentSeesStudentPolicy = (studentVisibleRegs.data?.regulations || []).some((r: any) => r.id === regStudents.data?.regulation?.id);

    // Custom Reporting Designer across all 5 categories returning live DB records
    const catResults: Record<string, { status: number; rows: number }> = {};
    for (const cat of ['Student', 'Academic', 'Attendance', 'Finance', 'Staff']) {
      const r = await apiReq(baseUrl, 'POST', '/api/reports/generate', tokHeadA, { category: cat });
      catResults[cat] = { status: r.status, rows: (r.data?.report?.rows || []).length };
    }
    const tplCreate = await apiReq(baseUrl, 'POST', '/api/reports/templates', tokHeadA, {
      name: 'S.5 Fee Balances Custom View',
      category: 'Finance',
      selectedFields: ['admissionNumber', 'studentName', 'outstandingBalanceUGX'],
      filters: { classGrade: 'Senior 5' },
    });
    const tplDup = await apiReq(baseUrl, 'POST', `/api/reports/templates/${tplCreate.data?.template?.id}/duplicate`, tokHeadA, {});

    assert(
      staffCreateRes.status === 201 &&
        respAssign.status === 201 &&
        staffUpdatePrivilegeAttempt.status === 200 &&
        staffUpdatePrivilegeAttempt.data?.staff?.isAdmin === undefined &&
        staffUpdatePrivilegeAttempt.data?.staff?.role === undefined &&
        linkedAuthUser?.role === 'Teacher' &&
        !studentSeesTeacherOnly &&
        studentSeesStudentPolicy &&
        teacherAckRes.status === 201 &&
        Object.values(catResults).every((c) => c.status === 200 && c.rows > 0) &&
        tplCreate.status === 201 &&
        tplDup.status === 201,
      'Staff HR, Regulations & Reports',
      'V7-OPS-01',
      'Staff Duty Privilege Isolation, Regulation Audience Filtering & 5-Category Live Report Designer',
      `LinkedUserRole=${linkedAuthUser?.role}, StudentSeesTeacherPolicy=${studentSeesTeacherOnly}, Categories=${JSON.stringify(catResults)}, TplDup=${tplDup.status}.`
    );

    return results;
  } finally {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    if (preTestRaw !== null) {
      fs.writeFileSync(dbPath, preTestRaw, 'utf-8');
    }
  }
}
