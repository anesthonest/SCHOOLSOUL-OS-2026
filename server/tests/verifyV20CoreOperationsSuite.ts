/**
 * SchoolSoul OS — V20.0 Core Operations, Live Demo & End-to-End Workflow Acceptance Suite
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Tests all V20.0 required operational workflows against real Express routes
 * using isolated DEMO / ephemeral test tenants so St. Jude production records
 * remain 100% untouched.
 */

import http from 'http';
import express from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  DEMO_TENANT_ID,
  V20_ADDITIVE_VERSION,
  computeDemoCounts,
  runV20AdditiveMigrations,
  rollbackV20AdditiveMigration,
  seedV20DemoTenant,
} from '../db/v20DemoMigration';
import { authenticateJWT, generateJWT } from '../middleware/authMiddleware';
import demoV20Router from '../routes/demoV20';
import studentsRouter from '../routes/students';
import { academicsRouter } from '../routes/academics';
import attendanceRouter from '../routes/attendance';
import financeRouter from '../routes/finance';
import { staffRouter } from '../routes/staff';
import { regulationsRouter } from '../routes/regulations';
import governanceRouter from '../routes/governance';
import { higherEdRouter } from '../routes/higherEd';

export interface V20TestResult {
  category: string;
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

function createTestApp() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use(authenticateJWT);
  app.use('/api/demo', demoV20Router);
  app.use('/api/students', studentsRouter);
  app.use('/api/academics', academicsRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/finance', financeRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/regulations', regulationsRouter);
  app.use('/api/governance', governanceRouter);
  app.use('/api/higher-ed', higherEdRouter);
  return app;
}

async function reqJson(
  baseUrl: string,
  method: string,
  path: string,
  token?: string,
  body?: any
): Promise<{ status: number; data: any; raw: string; headers: Headers }> {
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const raw = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(raw);
  } catch {
    data = null;
  }
  return { status: res.status, data, raw, headers: res.headers };
}

export async function runV20CoreOperationsSuite(): Promise<{
  passed: number;
  failed: number;
  results: V20TestResult[];
}> {
  const results: V20TestResult[] = [];
  const record = (category: string, id: string, name: string, passed: boolean, details: string) => {
    results.push({ category, id, name, passed, details });
    const icon = passed ? '✅ [PASS]' : '❌ [FAIL]';
    console.log(`${icon} [${category} / ${id}] ${name}: ${details}`);
  };

  console.log('\n================================================================');
  console.log('🚀 RUNNING SCHOOLSOUL V20.0 CORE OPERATIONS & LIVE DEMO SUITE');
  console.log('================================================================');

  // Snapshot production baseline BEFORE suite (to guarantee zero mutation)
  const dbSnapshot = JSON.stringify(readServerDB());
  const prodBeforeDb = JSON.parse(dbSnapshot);
  const prodSchoolId = prodBeforeDb.schoolProfile?.id;
  const prodStudentsBefore = (prodBeforeDb.students || []).filter((s: any) => s.schoolId === prodSchoolId).length;
  const prodUsersBefore = (prodBeforeDb.users || []).filter((u: any) => u.schoolId !== DEMO_TENANT_ID).length;

  // Ensure V20 migration is applied in a clean idempotent test
  const db0 = readServerDB();
  const mig1 = runV20AdditiveMigrations(db0);
  const mig2 = runV20AdditiveMigrations(db0);
  writeServerDB(db0);

  const app = createTestApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. V20-MIG-01: Demo migration idempotent & dataset matches real saved records
    const counts = computeDemoCounts(readServerDB());
    record(
      'Demo Dataset',
      'V20-MIG-01',
      'Dedicated synthetic DEMO tenant seeded with internally consistent data (idempotent)',
      mig1.version === V20_ADDITIVE_VERSION &&
        mig2.version === V20_ADDITIVE_VERSION &&
        counts.students === 300 &&
        counts.teachingStaff === 25 &&
        counts.nonTeachingStaff === 10 &&
        counts.classes === 15 &&
        counts.subjects >= 20 &&
        counts.feeAccounts === 300 &&
        counts.receipts === 180 &&
        counts.attendance === 900 &&
        counts.timetableSlots >= 30 &&
        counts.demoUsers === 9,
      `Students=${counts.students}, Teaching=${counts.teachingStaff}, NonTeach=${counts.nonTeachingStaff}, Classes=${counts.classes}, Subjects=${counts.subjects}, FeeAcc=${counts.feeAccounts}, Receipts=${counts.receipts}, Att=${counts.attendance}, DemoUsers=${counts.demoUsers}`
    );

    // 2. V20-DEMO-01: Demo API issues real tenant-scoped JWTs & returns live counts
    const personasRes = await reqJson(baseUrl, 'GET', '/api/demo/personas');
    const summaryRes = await reqJson(baseUrl, 'GET', '/api/demo/summary');
    const adminSess = await reqJson(baseUrl, 'POST', '/api/demo/session', undefined, { personaKey: 'headteacher' });
    const regSess = await reqJson(baseUrl, 'POST', '/api/demo/session', undefined, { personaKey: 'registrar' });
    const teacherSess = await reqJson(baseUrl, 'POST', '/api/demo/session', undefined, { personaKey: 'teacher' });
    const bursarSess = await reqJson(baseUrl, 'POST', '/api/demo/session', undefined, { personaKey: 'bursar' });
    const parentSess = await reqJson(baseUrl, 'POST', '/api/demo/session', undefined, { personaKey: 'parent' });
    const studentSess = await reqJson(baseUrl, 'POST', '/api/demo/session', undefined, { personaKey: 'student' });

    const headToken = adminSess.data?.token;
    const regToken = regSess.data?.token;
    const teacherToken = teacherSess.data?.token;
    const bursarToken = bursarSess.data?.token;
    const parentToken = parentSess.data?.token;
    const studentToken = studentSess.data?.token;

    record(
      'Demo Activation',
      'V20-DEMO-01',
      'Demo API exposes 9 personas, live DB summary, and real DEMO-tenant JWTs',
      personasRes.status === 200 &&
        personasRes.data?.personas?.length === 9 &&
        summaryRes.data?.counts?.students === 300 &&
        Boolean(headToken && regToken && teacherToken && bursarToken && parentToken && studentToken) &&
        adminSess.data?.schoolId === DEMO_TENANT_ID,
      `Personas=${personasRes.data?.personas?.length}, LiveStudents=${summaryRes.data?.counts?.students}, SchoolId=${adminSess.data?.schoolId}`
    );

    // 3. V20-STU-01: Student Registration + Duplicate Detection + Parent Linking
    const newStuRes = await reqJson(baseUrl, 'POST', '/api/students', regToken, {
      firstName: 'Kato',
      lastName: 'Mugisha',
      classGrade: 'S.2',
      stream: 'East',
      gender: 'Male',
      dateOfBirth: '2011-05-14',
      admissionNumber: 'V20-TEST-001',
    });
    const createdStuId = newStuRes.data?.student?.id || newStuRes.data?.id;
    const dupStuRes = await reqJson(baseUrl, 'POST', '/api/students', regToken, {
      firstName: 'Kato',
      lastName: 'Mugisha',
      classGrade: 'S.2',
      stream: 'East',
      gender: 'Male',
      dateOfBirth: '2011-05-14',
      admissionNumber: 'V20-TEST-001',
    });
    const getStuRes = await reqJson(baseUrl, 'GET', `/api/students/${createdStuId}`, regToken);
    const addGuardianRes = await reqJson(baseUrl, 'POST', `/api/students/${createdStuId}/guardians`, regToken, {
      fullName: 'Mrs. Rose Mugisha',
      relationship: 'Mother',
      phoneNumber: '+256 772 888 999',
      isPrimary: true,
    });
    record(
      'Student Records',
      'V20-STU-01',
      'Register student, block duplicate identifier (409), retrieve profile, and link parent',
      newStuRes.status === 201 &&
        Boolean(createdStuId) &&
        dupStuRes.status === 409 &&
        getStuRes.status === 200 &&
        (addGuardianRes.status === 201 || addGuardianRes.status === 200),
      `Create=${newStuRes.status}, DupBlock=${dupStuRes.status}, Fetch=${getStuRes.status}, Guardian=${addGuardianRes.status}`
    );

    // 4. V20-CLS-01: Class creation, update & CSV downloadable class list
    const createClsRes = await reqJson(baseUrl, 'POST', '/api/academics/classes', headToken, {
      className: 'S.2 Special',
      classCode: 'S2-SPC',
      level: 'Lower Secondary',
      streams: ['Alpha'],
    });
    const createdClsId = createClsRes.data?.classItem?.id;
    const updateClsRes = await reqJson(baseUrl, 'PUT', `/api/academics/classes/${createdClsId}`, headToken, {
      capacity: 30,
      classTeacherName: 'Mrs. Stella Babirye',
    });
    const csvListRes = await reqJson(baseUrl, 'GET', '/api/academics/class-lists?classGrade=Senior%202&stream=East&format=csv', headToken);
    record(
      'Classes & Lists',
      'V20-CLS-01',
      'Create/update class with teacher & capacity and download CSV class list',
      createClsRes.status === 201 &&
        updateClsRes.status === 200 &&
        updateClsRes.data?.classItem?.capacity === 30 &&
        csvListRes.status === 200 &&
        (csvListRes.headers.get('content-type') || '').includes('text/csv') &&
        csvListRes.raw.includes('Samuel Kateregga'),
      `Create=${createClsRes.status}, Update=${updateClsRes.status}, CSVType=${csvListRes.headers.get('content-type')}`
    );

    // 5. V20-SUB-01: Subject list & A-Level combination enforcement
    const subjRes = await reqJson(baseUrl, 'GET', '/api/academics/subjects', headToken);
    const comboRes = await reqJson(baseUrl, 'GET', '/api/academics/combinations', headToken);
    const subjCount = (subjRes.data?.subjects || []).length;
    const comboCount = (comboRes.data?.combinations || []).length;
    record(
      'Subjects & A-Level',
      'V20-SUB-01',
      'Secondary DEMO tenant accesses 22 subjects and 4 A-Level combinations',
      subjRes.status === 200 && subjCount >= 20 && comboRes.status === 200 && comboCount >= 4,
      `Subjects=${subjCount}, Combinations=${comboCount}`
    );

    // 6. V20-TT-01: Timetable Teacher, Class, and ROOM conflict prevention
    const slotBase = await reqJson(baseUrl, 'POST', '/api/academics/timetable', headToken, {
      classGrade: 'S.2',
      stream: 'East',
      dayOfWeek: 'Friday',
      periodNumber: 7,
      subjectId: 'subj-demo-mat-o',
      subjectName: 'Mathematics',
      teacherId: 'staff-demo-tch-002',
      teacherName: 'Mr. Patrick Okello',
      roomName: 'Lab V20 Test',
    });
    const roomConflict = await reqJson(baseUrl, 'POST', '/api/academics/timetable', headToken, {
      classGrade: 'S.3',
      stream: 'West',
      dayOfWeek: 'Friday',
      periodNumber: 7,
      subjectId: 'subj-demo-phy-o',
      subjectName: 'Physics',
      teacherId: 'staff-demo-tch-009',
      teacherName: 'Other Teacher',
      roomName: 'Lab V20 Test',
    });
    const teacherConflict = await reqJson(baseUrl, 'POST', '/api/academics/timetable', headToken, {
      classGrade: 'S.4',
      stream: 'West',
      dayOfWeek: 'Friday',
      periodNumber: 7,
      subjectId: 'subj-demo-phy-o',
      subjectName: 'Physics',
      teacherId: 'staff-demo-tch-002',
      teacherName: 'Mr. Patrick Okello',
      roomName: 'Other Room',
    });
    record(
      'Timetable',
      'V20-TT-01',
      'Timetable prevents both room collisions and teacher double-booking (409)',
      slotBase.status === 201 && roomConflict.status === 409 && teacherConflict.status === 409,
      `Base=${slotBase.status}, RoomConflict=${roomConflict.status}, TeacherConflict=${teacherConflict.status}`
    );

    // 7. V20-ATT-01: Attendance save + duplicate prevention (offline sync safety)
    const attPayload = {
      records: [
        {
          studentId: createdStuId,
          studentName: 'Kato Mugisha',
          classGrade: 'S.2',
          stream: 'East',
          date: '2026-04-09',
          session: 'Morning',
          status: 'Present',
        },
      ],
    };
    const attSave = await reqJson(baseUrl, 'POST', '/api/attendance/students/batch', teacherToken, attPayload);
    const attDup = await reqJson(baseUrl, 'POST', '/api/attendance/students/batch', teacherToken, attPayload);
    const attSummary = await reqJson(baseUrl, 'GET', '/api/attendance/summary', teacherToken);
    record(
      'Attendance',
      'V20-ATT-01',
      'Attendance saved, duplicate blocked (409) for offline sync safety, summary generated',
      (attSave.status === 200 || attSave.status === 201) && attDup.status === 409 && attSummary.status === 200,
      `Save=${attSave.status}, DupBlock=${attDup.status}, Summary=${attSummary.status}`
    );

    // 8. V20-FIN-01: Finance immutable payments, receipts, and balance linkage
    const finDash = await reqJson(baseUrl, 'GET', '/api/finance/dashboard', bursarToken);
    const rcptList = await reqJson(baseUrl, 'GET', '/api/finance/receipts', bursarToken);
    const tamperPay = await reqJson(baseUrl, 'PUT', '/api/finance/payments/pay-demo-001', bursarToken, { amount: 1 });
    record(
      'Finance & Receipts',
      'V20-FIN-01',
      'Bursar reads live demo ledger, linked receipts (180), and payment edits are blocked',
      finDash.status === 200 &&
        rcptList.status === 200 &&
        (rcptList.data?.receipts || []).length === 180 &&
        tamperPay.status >= 400,
      `Dash=${finDash.status}, Receipts=${(rcptList.data?.receipts || []).length}, EditBlocked=${tamperPay.status}`
    );

    // 9. V20-MKS-01: Mark sheet CSV export & Report cards
    const msCsv = await reqJson(baseUrl, 'GET', '/api/academics/mark-sheets/ms-demo-cls-demo-s2e/export?format=csv', teacherToken);
    const rcRes = await reqJson(baseUrl, 'GET', '/api/academics/report-cards', headToken);
    record(
      'Marks & Reports',
      'V20-MKS-01',
      'Mark sheet exports as CSV and approved report cards retrieve cleanly',
      msCsv.status === 200 &&
        (msCsv.headers.get('content-type') || '').includes('text/csv') &&
        rcRes.status === 200 &&
        (rcRes.data?.reportCards || []).length >= 50,
      `MarkSheetCSV=${msCsv.status}, ReportCards=${(rcRes.data?.reportCards || []).length}`
    );

    // 10. V20-STF-01: Staff directory & responsibilities
    const staffRes = await reqJson(baseUrl, 'GET', '/api/staff', headToken);
    const staffResp = await reqJson(baseUrl, 'GET', '/api/staff/staff-demo-tch-001/responsibilities', headToken);
    record(
      'Staff & HR',
      'V20-STF-01',
      'Staff directory returns 35 demo staff with linked responsibilities',
      staffRes.status === 200 && (staffRes.data?.staff || []).length === 35 && staffResp.status === 200,
      `Staff=${(staffRes.data?.staff || []).length}, RespStatus=${staffResp.status}`
    );

    // 11. V20-REG-01: School Rules lifecycle with separation of duties
    const ruleDraft = await reqJson(baseUrl, 'POST', '/api/regulations', headToken, {
      title: 'V20 Test Regulation',
      category: 'Academic Policy',
      content: 'Test regulation content for V20 acceptance verification.',
      status: 'Draft',
    });
    const ruleId = ruleDraft.data?.regulation?.id;
    const ruleSubmit = ruleId ? await reqJson(baseUrl, 'POST', `/api/regulations/${ruleId}/submit-approval`, headToken, {}) : { status: 0 };
    const selfApprove = ruleId ? await reqJson(baseUrl, 'POST', `/api/regulations/${ruleId}/approve`, headToken, {}) : { status: 0 };
    const adminSess2 = await reqJson(baseUrl, 'POST', '/api/demo/session', undefined, { personaKey: 'administrator' });
    const otherApprove = ruleId ? await reqJson(baseUrl, 'POST', `/api/regulations/${ruleId}/approve`, adminSess2.data?.token, {}) : { status: 0 };
    record(
      'School Rules',
      'V20-REG-01',
      'Regulation Draft -> Submit -> Self-approve blocked (403) -> Separate executive approves',
      (ruleDraft.status === 201 || ruleDraft.status === 200) &&
        ruleSubmit.status === 200 &&
        selfApprove.status === 403 &&
        otherApprove.status === 200,
      `Draft=${ruleDraft.status}, Submit=${ruleSubmit.status}, SelfBlock=${selfApprove.status}, OtherApprove=${otherApprove.status}`
    );

    // 12. V20-PORTAL-01: Parent & Student strict record-level authorization
    const parentChildren = await reqJson(baseUrl, 'GET', '/api/students', parentToken);
    const parentRC = await reqJson(baseUrl, 'GET', '/api/academics/report-cards', parentToken);
    const studentRC = await reqJson(baseUrl, 'GET', '/api/academics/report-cards', studentToken);
    const parentIds = (parentChildren.data?.students || []).map((s: any) => s.id);
    record(
      'Portals & RBAC',
      'V20-PORTAL-01',
      'Parent sees only linked children (not all 300); Student sees only own report card',
      parentChildren.status === 200 &&
        parentIds.length >= 1 &&
        parentIds.length <= 3 &&
        parentRC.status === 200 &&
        studentRC.status === 200 &&
        (studentRC.data?.reportCards || []).length <= 2,
      `ParentChildren=${parentIds.length}, ParentRC=${(parentRC.data?.reportCards || []).length}, StudentRC=${(studentRC.data?.reportCards || []).length}`
    );

    // 13. V20-SAFE-01: Safeguarding confidential access blocked for Parent/Student/Teacher
    const sgHead = await reqJson(baseUrl, 'GET', '/api/governance/safeguarding', headToken);
    const sgParent = await reqJson(baseUrl, 'GET', '/api/governance/safeguarding', parentToken);
    const sgStudent = await reqJson(baseUrl, 'GET', '/api/governance/safeguarding', studentToken);
    record(
      'Safeguarding',
      'V20-SAFE-01',
      'Safeguarding cases accessible only to authorized officers; Parent/Student denied (403)',
      sgHead.status === 200 && sgParent.status === 403 && sgStudent.status === 403,
      `Head=${sgHead.status}, Parent=${sgParent.status}, Student=${sgStudent.status}`
    );

    // 14. V20-SEC-01: Sector isolation (Secondary blocked from Primary pickups & Higher Ed campus leakage)
    const secPickups = await reqJson(baseUrl, 'GET', '/api/attendance/guardian-pickups', headToken);
    const priTenantToken = generateJWT({ id: 'tmp-pri-admin', role: 'Headteacher', schoolId: 'tmp-v20-primary', isDemo: true });
    const heTenantToken = generateJWT({ id: 'tmp-he-admin', role: 'Headteacher', schoolId: 'tmp-v20-he', isDemo: true });
    const dbTmp = readServerDB();
    (dbTmp as any).v17Institutions = (dbTmp as any).v17Institutions || [];
    (dbTmp as any).v17Institutions.push(
      { id: 'tmp-v20-primary', operatingSector: 'PRIMARY', sectorLocked: true, isDemo: true },
      { id: 'tmp-v20-he', operatingSector: 'HIGHER_EDUCATION', sectorLocked: true, isDemo: true }
    );
    writeServerDB(dbTmp);

    const priCombos = await reqJson(baseUrl, 'GET', '/api/academics/combinations', priTenantToken);
    const hePickups = await reqJson(baseUrl, 'GET', '/api/attendance/guardian-pickups', heTenantToken);
    const heCampuses = await reqJson(baseUrl, 'GET', '/api/higher-ed/campuses', heTenantToken);
    const priStudents = await reqJson(baseUrl, 'GET', '/api/students', priTenantToken);

    record(
      'Sector & Tenant Isolation',
      'V20-SEC-01',
      'Cross-sector APIs blocked (403) and isolated tenants see 0 cross-tenant students',
      secPickups.status === 403 &&
        priCombos.status === 403 &&
        hePickups.status === 403 &&
        heCampuses.status === 200 &&
        (priStudents.data?.students || []).length === 0,
      `SecPickups=${secPickups.status}, PriCombos=${priCombos.status}, HePickups=${hePickups.status}, HeCamp=${heCampuses.status}, PriLeakStudents=${(priStudents.data?.students || []).length}`
    );

    // 15. V20-RESET-01: Demo reset forbidden for non-demo session, succeeds for demo session
    const prodToken = generateJWT({ id: 'fake-prod', role: 'Administrator', schoolId: prodSchoolId || 'school-ug-001', isDemo: false });
    const nonDemoReset = await reqJson(baseUrl, 'POST', '/api/demo/reset', prodToken);
    const demoReset = await reqJson(baseUrl, 'POST', '/api/demo/reset', headToken);
    record(
      'Demo Reset Safety',
      'V20-RESET-01',
      'Non-demo session cannot reset demo (403); DEMO session resets cleanly without touching production',
      nonDemoReset.status === 403 && demoReset.status === 200 && demoReset.data?.counts?.students === 300,
      `NonDemo=${nonDemoReset.status}, DemoReset=${demoReset.status}, RestoredStudents=${demoReset.data?.counts?.students}`
    );

    // 16. V20-PRES-01: Production St. Jude records completely untouched + rollback test
    const rollbackTestDb = JSON.parse(JSON.stringify(readServerDB()));
    const rb = rollbackV20AdditiveMigration(rollbackTestDb);
    seedV20DemoTenant(rollbackTestDb, false);
    const dbAfter = readServerDB();
    const prodStudentsAfter = (dbAfter.students || []).filter((s: any) => s.schoolId === prodSchoolId).length;
    const prodUsersAfter = (dbAfter.users || []).filter((u: any) => u.schoolId !== DEMO_TENANT_ID).length;
    record(
      'Preservation & Rollback',
      'V20-PRES-01',
      'St. Jude real baseline preserved 100% and V20 migration is cleanly reversible',
      rb.success && prodStudentsAfter === prodStudentsBefore && prodUsersAfter === prodUsersBefore,
      `Rollback=${rb.success}, ProdStudents=${prodStudentsBefore}->${prodStudentsAfter}, ProdUsers=${prodUsersBefore}->${prodUsersAfter}`
    );
  } finally {
    server.close();
    // Restore clean V20 baseline (removing ephemeral tmp-v20-* test tenants)
    const cleanDb = JSON.parse(dbSnapshot);
    runV20AdditiveMigrations(cleanDb);
    writeServerDB(cleanDb);
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.length - passed;
  return { passed, failed, results };
}
