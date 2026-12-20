import http from 'http';
import fs from 'fs';
import path from 'path';
import express from 'express';
import { readServerDB, writeServerDB, initServerDatabase } from '../db/store';
import { CURRENT_SCHEMA_VERSION, runServerMigrations, rollbackLastMigration } from '../db/migrations';
import { authenticateJWT, generateJWT } from '../middleware/authMiddleware';
import { workspaceRouter, searchRouter } from '../routes/workspace';
import { academicsRouter } from '../routes/academics';
import { financeRouter } from '../routes/finance';
import studentsRouter from '../routes/students';
import rolesRouter from '../routes/roles';
import { runAccessControlIntegritySuite, checkRouteAccess } from '../../src/security/accessControl';

export interface V8TestResult {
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

export async function runV8UnifiedWorkspaceSuite(): Promise<V8TestResult[]> {
  const results: V8TestResult[] = [];
  const assert = (cond: boolean, category: string, id: string, name: string, details: string) => {
    results.push({ category, id, name, status: cond ? 'PASS' : 'FAIL', details });
  };

  console.log('\n================================================================');
  console.log('🧭 RUNNING SCHOOLSOUL OS V8.0 UNIFIED WORKSPACE & RBAC AUDIT SUITE');
  console.log('================================================================\n');

  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const preTestRaw = fs.existsSync(dbPath) ? fs.readFileSync(dbPath, 'utf-8') : null;

  let server: http.Server | null = null;

  try {
    await initServerDatabase();

    // =========================================================================
    // 1. SCHEMA 2026.8.0 IDEMPOTENT MIGRATION & NON-DESTRUCTIVE ROLLBACK
    // =========================================================================
    const preMigDb = readServerDB();
    const initialStudents = (preMigDb.students || []).length;
    const initialUsers = (preMigDb.users || []).length;

    runServerMigrations(preMigDb);
    const migIdem = runServerMigrations(preMigDb);
    const verApplied = preMigDb.schemaVersion;
    const rbRes = rollbackLastMigration(preMigDb);
    const studentsAfterRb = (preMigDb.students || []).length;
    const usersAfterRb = (preMigDb.users || []).length;
    const migReapply = runServerMigrations(preMigDb);
    writeServerDB(preMigDb);

    assert(
      verApplied === CURRENT_SCHEMA_VERSION &&
        migIdem.migrated === false &&
        rbRes.success &&
        studentsAfterRb === initialStudents &&
        usersAfterRb === initialUsers &&
        preMigDb.schemaVersion === CURRENT_SCHEMA_VERSION &&
        migReapply.migrated === true,
      'Migration & Schema',
      'V8-MIG-01',
      'Schema 2026.8.0 Idempotent Migration & Non-Destructive Rollback',
      `Applied=${verApplied}, Idem=${!migIdem.migrated}, Rollback=${rbRes.rolledBackVersion}, Preserved=${studentsAfterRb} students & ${usersAfterRb} users.`
    );

    // =========================================================================
    // BOOT EPHEMERAL EXPRESS APP WITH AUTH, WORKSPACE, SEARCH & CORE ROUTES
    // =========================================================================
    const app = express();
    app.use(express.json({ limit: '10mb' }));
    app.use(authenticateJWT);
    app.use('/api/workspace', workspaceRouter);
    app.use('/api/search', searchRouter);
    app.use('/api/students', studentsRouter);
    app.use('/api/academics', academicsRouter);
    app.use('/api/finance', financeRouter);
    app.use('/api/roles', rolesRouter);

    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // =========================================================================
    // SEED ISOLATED MULTI-TENANT TEST DATA (SCHOOL A & SCHOOL B)
    // =========================================================================
    const db = readServerDB();
    const schoolA = 'sch-v8-alpha';
    const schoolB = 'sch-v8-beta';
    const now = new Date().toISOString();

    const v8Users = [
      { id: 'v8-u-owner-a', schoolId: schoolA, username: 'v8_owner_a', fullName: 'Director Alpha', role: 'School Owner', status: 'Active' },
      { id: 'v8-u-head-a', schoolId: schoolA, username: 'v8_head_a', fullName: 'Headteacher Alpha', role: 'Headteacher', status: 'Active' },
      { id: 'v8-u-dos-a', schoolId: schoolA, username: 'v8_dos_a', fullName: 'DOS Alpha', role: 'Academic Administrator', status: 'Active' },
      { id: 'v8-u-bursar-a', schoolId: schoolA, username: 'v8_bursar_a', fullName: 'Bursar Alpha', role: 'Bursar', status: 'Active' },
      { id: 'v8-u-classteacher-a', schoolId: schoolA, username: 'v8_ct_a', fullName: 'Class Teacher Alpha', role: 'Class Teacher', status: 'Active' },
      { id: 'v8-u-teacher-multi-a', schoolId: schoolA, username: 'v8_teacher_multi_a', fullName: 'Multi-Role Teacher Alpha', role: 'Teacher', status: 'Active' },
      { id: 'v8-u-student-a1', schoolId: schoolA, username: 'ADM-V8-A001', fullName: 'Namono Ruth', role: 'Student', status: 'Active' },
      { id: 'v8-u-parent-linked', schoolId: schoolA, username: 'v8_parent_linked', fullName: 'Kato Parent', role: 'Parent', email: 'kato.parent@v8.ug', phone: '+256772800111', linkedChildrenIds: ['v8-stu-a1'], status: 'Active' },
      { id: 'v8-u-parent-unlinked', schoolId: schoolA, username: 'v8_parent_unlinked', fullName: 'Unlinked Parent', role: 'Parent', email: 'unlinked@v8.ug', phone: '+256700999888', linkedChildrenIds: [], status: 'Active' },
      { id: 'v8-u-staff-a', schoolId: schoolA, username: 'v8_staff_a', fullName: 'Warden Support Alpha', role: 'Other Staff', status: 'Active' },
      { id: 'v8-u-head-b', schoolId: schoolB, username: 'v8_head_b', fullName: 'Headteacher Beta', role: 'Headteacher', status: 'Active' },
    ];

    db.users = (db.users || []).filter((u: any) => !String(u.id || '').startsWith('v8-u-'));
    for (const u of v8Users) {
      db.users.push({ email: `${u.username}@v8test.ug`, passwordHash: 'test', createdAt: now, updatedAt: now, ...u } as any);
    }

    db.students = (db.students || []).filter((s: any) => !String(s.id || '').startsWith('v8-stu-'));
    db.students.unshift(
      {
        id: 'v8-stu-a1',
        schoolId: schoolA,
        studentId: 'LIN-V8-A1',
        admissionNumber: 'ADM-V8-A001',
        firstName: 'Ruth',
        lastName: 'Namono',
        fullName: 'Namono Ruth',
        gender: 'Female',
        dateOfBirth: '2009-03-11',
        classGrade: 'Senior 5',
        stream: 'East',
        residenceType: 'Boarding',
        status: 'Active',
        guardianName: 'Kato Parent',
        guardianPhone: '+256772800111',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'v8-stu-a2',
        schoolId: schoolA,
        studentId: 'LIN-V8-A2',
        admissionNumber: 'ADM-V8-A002',
        firstName: 'Ssemakula',
        lastName: 'Isaac',
        fullName: 'Ssemakula Isaac',
        gender: 'Male',
        dateOfBirth: '2009-07-22',
        classGrade: 'Senior 5',
        stream: 'West',
        residenceType: 'Day',
        status: 'Active',
        guardianName: 'Other Guardian',
        guardianPhone: '+256752111222',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'v8-stu-b1',
        schoolId: schoolB,
        studentId: 'LIN-V8-B1',
        admissionNumber: 'ADM-V8-B001',
        firstName: 'Achieng',
        lastName: 'Miriam',
        fullName: 'Achieng Miriam',
        gender: 'Female',
        dateOfBirth: '2010-01-19',
        classGrade: 'Senior 4',
        stream: 'Main',
        residenceType: 'Day',
        status: 'Active',
        createdAt: now,
        updatedAt: now,
      }
    );

    db.guardians = (db.guardians || []).filter((g: any) => !String(g.id || '').startsWith('v8-g-'));
    db.guardians.unshift({
      id: 'v8-g-1',
      schoolId: schoolA,
      studentId: 'v8-stu-a1',
      userId: 'v8-u-parent-linked',
      fullName: 'Kato Parent',
      phoneNumber: '+256772800111',
      email: 'kato.parent@v8.ug',
      relationship: 'Father',
    });

    db.staff = (db.staff || []).filter((st: any) => !String(st.id || '').startsWith('v8-staff-'));
    db.staff.unshift({
      id: 'v8-staff-multi-1',
      schoolId: schoolA,
      linkedUserId: 'v8-u-teacher-multi-a',
      username: 'v8_teacher_multi_a',
      fullName: 'Multi-Role Teacher Alpha',
      designation: 'Senior Mathematics Teacher',
      department: 'Mathematics',
      status: 'Active',
      createdAt: now,
    });

    db.staffResponsibilities = (db.staffResponsibilities || []).filter((r: any) => !String(r.id || '').startsWith('v8-resp-'));
    db.staffResponsibilities.unshift({
      id: 'v8-resp-ct-1',
      schoolId: schoolA,
      staffId: 'v8-staff-multi-1',
      responsibilityType: 'Class Teacher',
      title: 'Senior 5 East Class Teacher',
      classGrade: 'Senior 5',
      stream: 'East',
      subjectName: 'Mathematics',
      isActive: true,
    });

    db.feeReceipts = (db.feeReceipts || []).filter((r: any) => !String(r.id || '').startsWith('v8-rcp-'));
    db.feeReceipts.unshift(
      {
        id: 'v8-rcp-a1',
        schoolId: schoolA,
        receiptNumber: 'RCP-V8-A1',
        studentId: 'v8-stu-a1',
        studentName: 'Namono Ruth',
        amountPaidUGX: 450000,
        paymentMethod: 'MTN Mobile Money',
        verificationCode: 'V8-VER-A1',
        status: 'ISSUED',
      },
      {
        id: 'v8-rcp-a2',
        schoolId: schoolA,
        receiptNumber: 'RCP-V8-A2',
        studentId: 'v8-stu-a2',
        studentName: 'Ssemakula Isaac',
        amountPaidUGX: 300000,
        paymentMethod: 'Cash',
        verificationCode: 'V8-VER-A2',
        status: 'ISSUED',
      }
    );

    db.reportCards = (db.reportCards || []).filter((rc: any) => !String(rc.id || '').startsWith('v8-rep-'));
    db.reportCards.unshift(
      {
        id: 'v8-rep-a1',
        schoolId: schoolA,
        studentId: 'v8-stu-a1',
        studentName: 'Namono Ruth',
        classGrade: 'Senior 5',
        term: 'Term I',
        academicYear: '2026',
        averageScore: 84,
        overallGrade: 'A',
      },
      {
        id: 'v8-rep-a2',
        schoolId: schoolA,
        studentId: 'v8-stu-a2',
        studentName: 'Ssemakula Isaac',
        classGrade: 'Senior 5',
        term: 'Term I',
        academicYear: '2026',
        averageScore: 71,
        overallGrade: 'B',
      }
    );

    db.studentFeeAccounts = (db.studentFeeAccounts || []).filter((a: any) => !String(a.studentId || '').startsWith('v8-stu-'));
    db.studentFeeAccounts.unshift({
      id: 'v8-acc-a1',
      schoolId: schoolA,
      studentId: 'v8-stu-a1',
      studentName: 'Namono Ruth',
      totalBilledUGX: 900000,
      netBilledUGX: 900000,
      totalPaidUGX: 450000,
      outstandingBalanceUGX: 450000,
      status: 'Partial',
    });

    writeServerDB(db);

    const tokOwnerA = generateJWT({ id: 'v8-u-owner-a', username: 'v8_owner_a', role: 'School Owner', schoolId: schoolA, fullName: 'Director Alpha' });
    const tokHeadA = generateJWT({ id: 'v8-u-head-a', username: 'v8_head_a', role: 'Headteacher', schoolId: schoolA, fullName: 'Headteacher Alpha' });
    const tokDosA = generateJWT({ id: 'v8-u-dos-a', username: 'v8_dos_a', role: 'Academic Administrator', schoolId: schoolA, fullName: 'DOS Alpha' });
    const tokBursarA = generateJWT({ id: 'v8-u-bursar-a', username: 'v8_bursar_a', role: 'Bursar', schoolId: schoolA, fullName: 'Bursar Alpha' });
    const tokClassTeacherA = generateJWT({ id: 'v8-u-classteacher-a', username: 'v8_ct_a', role: 'Class Teacher', schoolId: schoolA, fullName: 'Class Teacher Alpha' });
    const tokMultiTeacherA = generateJWT({ id: 'v8-u-teacher-multi-a', username: 'v8_teacher_multi_a', role: 'Teacher', schoolId: schoolA, fullName: 'Multi-Role Teacher Alpha' });
    const tokStudentA1 = generateJWT({ id: 'v8-u-student-a1', username: 'ADM-V8-A001', role: 'Student', schoolId: schoolA, fullName: 'Namono Ruth' });
    const tokParentLinked = generateJWT({ id: 'v8-u-parent-linked', username: 'v8_parent_linked', role: 'Parent', schoolId: schoolA, fullName: 'Kato Parent' });
    const tokParentUnlinked = generateJWT({ id: 'v8-u-parent-unlinked', username: 'v8_parent_unlinked', role: 'Parent', schoolId: schoolA, fullName: 'Unlinked Parent' });
    const tokOtherStaffA = generateJWT({ id: 'v8-u-staff-a', username: 'v8_staff_a', role: 'Other Staff', schoolId: schoolA, fullName: 'Warden Support Alpha' });
    const tokHeadB = generateJWT({ id: 'v8-u-head-b', username: 'v8_head_b', role: 'Headteacher', schoolId: schoolB, fullName: 'Headteacher Beta' });

    // =========================================================================
    // 2. ALL 9 ROLE WORKSPACE PAYLOADS + MULTI-ROLE TEACHER CHECK
    // =========================================================================
    const roleProbes = [
      { label: 'School Owner', token: tokOwnerA, expectedType: 'SCHOOL_OWNER_ADMIN' },
      { label: 'Headteacher', token: tokHeadA, expectedType: 'HEADTEACHER' },
      { label: 'DOS', token: tokDosA, expectedType: 'DOS' },
      { label: 'Bursar', token: tokBursarA, expectedType: 'BURSAR' },
      { label: 'Class Teacher', token: tokClassTeacherA, expectedType: 'CLASS_TEACHER' },
      { label: 'Multi-Role Teacher', token: tokMultiTeacherA, expectedType: 'CLASS_TEACHER' },
      { label: 'Student', token: tokStudentA1, expectedType: 'STUDENT' },
      { label: 'Parent', token: tokParentLinked, expectedType: 'PARENT' },
      { label: 'Other Staff', token: tokOtherStaffA, expectedType: 'OTHER_STAFF' },
    ];

    const workspaceResults: Record<string, any> = {};
    let allWorkspacesOk = true;
    for (const p of roleProbes) {
      const r = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', p.token);
      workspaceResults[p.label] = r;
      if (r.status !== 200 || r.data?.user?.workspaceType !== p.expectedType) {
        allWorkspacesOk = false;
      }
    }

    const multiTeacherData = workspaceResults['Multi-Role Teacher']?.data;
    const isMultiTeacherOk =
      multiTeacherData?.user?.isMultiRole === true &&
      Array.isArray(multiTeacherData?.user?.roleBadges) &&
      multiTeacherData.user.roleBadges.includes('Class Teacher') &&
      multiTeacherData?.teachingSummary?.isClassTeacher === true;

    // Verify A-Level toggle controls core operation visibility
    const dbForToggle = readServerDB();
    dbForToggle.settings = dbForToggle.settings || {};
    dbForToggle.settings.enableALevelCombinations = false;
    writeServerDB(dbForToggle);
    const wsALevelOff = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokDosA);
    const hiddenWhenOff = !(wsALevelOff.data?.permittedCoreOperations || []).some((op: any) => op.id === 'a-level-combinations');
    dbForToggle.settings.enableALevelCombinations = true;
    writeServerDB(dbForToggle);
    const wsALevelOn = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokDosA);
    const shownWhenOn = (wsALevelOn.data?.permittedCoreOperations || []).some((op: any) => op.id === 'a-level-combinations');

    assert(
      allWorkspacesOk && isMultiTeacherOk && hiddenWhenOff && shownWhenOn,
      'Unified Workspaces',
      'V8-WS-01',
      'All 9 Role Workspaces, Multi-Role Teacher Assignment & A-Level Toggle',
      `9/9 Workspaces=${allWorkspacesOk}, MultiRole=${isMultiTeacherOk}, ALevelToggle=(off:${hiddenWhenOff},on:${shownWhenOn}).`
    );

    // =========================================================================
    // 3. PARENT ZERO-LEAK & LINKED-CHILD ISOLATION
    // =========================================================================
    const unlinkedWs = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokParentUnlinked);
    const unlinkedStudents = await apiReq(baseUrl, 'GET', '/api/students', tokParentUnlinked);
    const unlinkedStuDetail = await apiReq(baseUrl, 'GET', '/api/students/v8-stu-a1', tokParentUnlinked);
    const unlinkedFeeStmt = await apiReq(baseUrl, 'GET', '/api/finance/accounts/v8-stu-a1/statement', tokParentUnlinked);
    const unlinkedReports = await apiReq(baseUrl, 'GET', '/api/academics/report-cards?studentId=v8-stu-a1', tokParentUnlinked);

    const linkedWs = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokParentLinked);
    const linkedStudents = await apiReq(baseUrl, 'GET', '/api/students', tokParentLinked);
    const linkedOwnDetail = await apiReq(baseUrl, 'GET', '/api/students/v8-stu-a1', tokParentLinked);
    const linkedOtherDetail = await apiReq(baseUrl, 'GET', '/api/students/v8-stu-a2', tokParentLinked);
    const linkedOwnStmt = await apiReq(baseUrl, 'GET', '/api/finance/accounts/v8-stu-a1/statement', tokParentLinked);
    const linkedOtherStmt = await apiReq(baseUrl, 'GET', '/api/finance/accounts/v8-stu-a2/statement', tokParentLinked);
    const linkedReports = await apiReq(baseUrl, 'GET', '/api/academics/report-cards?studentId=v8-stu-a1', tokParentLinked);

    const unlinkedZeroLeak =
      (unlinkedWs.data?.linkedChildren || []).length === 0 &&
      (unlinkedStudents.data?.students || []).length === 0 &&
      unlinkedStuDetail.status === 403 &&
      unlinkedFeeStmt.status === 403 &&
      unlinkedReports.status === 403;

    const linkedIsolated =
      (linkedWs.data?.linkedChildren || []).length === 1 &&
      linkedWs.data?.linkedChildren[0]?.id === 'v8-stu-a1' &&
      (linkedStudents.data?.students || []).length === 1 &&
      linkedOwnDetail.status === 200 &&
      linkedOtherDetail.status === 403 &&
      linkedOwnStmt.status === 200 &&
      linkedOtherStmt.status === 403 &&
      linkedReports.status === 200 &&
      (linkedReports.data?.reportCards || []).every((c: any) => c.studentId === 'v8-stu-a1');

    assert(
      unlinkedZeroLeak && linkedIsolated,
      'Parent Isolation',
      'V8-PAR-01',
      'Unlinked Parent Zero-Leak & Linked Parent Multi-Endpoint Isolation',
      `UnlinkedZeroLeak=${unlinkedZeroLeak}, LinkedIsolated=${linkedIsolated} (own=${linkedOwnDetail.status}, peer=${linkedOtherDetail.status}).`
    );

    // =========================================================================
    // 4. STUDENT STRICT SELF-SCOPE
    // =========================================================================
    const stuSelfList = await apiReq(baseUrl, 'GET', '/api/students', tokStudentA1);
    const stuOwnDetail = await apiReq(baseUrl, 'GET', '/api/students/v8-stu-a1', tokStudentA1);
    const stuPeerDetail = await apiReq(baseUrl, 'GET', '/api/students/v8-stu-a2', tokStudentA1);
    const stuPeerFee = await apiReq(baseUrl, 'GET', '/api/finance/accounts/v8-stu-a2/statement', tokStudentA1);
    const stuPeerReports = await apiReq(baseUrl, 'GET', '/api/academics/report-cards?studentId=v8-stu-a2', tokStudentA1);

    assert(
      (stuSelfList.data?.students || []).length === 1 &&
        stuSelfList.data?.students[0]?.id === 'v8-stu-a1' &&
        stuOwnDetail.status === 200 &&
        stuPeerDetail.status === 403 &&
        stuPeerFee.status === 403 &&
        stuPeerReports.status === 403,
      'Student Isolation',
      'V8-STU-01',
      'Student Strict Own-Record Scoping Across Student, Finance & Report APIs',
      `SelfList=${stuSelfList.data?.students?.length}, Own=${stuOwnDetail.status}, PeerStu=${stuPeerDetail.status}, PeerFee=${stuPeerFee.status}, PeerRep=${stuPeerReports.status}.`
    );

    // =========================================================================
    // 5. CROSS-ROLE & CROSS-TENANT SECURITY BOUNDARIES
    // =========================================================================
    const bursarMarkSheets = await apiReq(baseUrl, 'GET', '/api/academics/mark-sheets', tokBursarA);
    const bursarSubjPost = await apiReq(baseUrl, 'POST', '/api/academics/subjects', tokBursarA, {
      subjectCode: 'BIO-V8',
      subjectName: 'Biology',
      department: 'Sciences',
    });
    const dosRecordPay = await apiReq(baseUrl, 'POST', '/api/finance/payments', tokDosA, {
      studentId: 'v8-stu-a1',
      amountPaidUGX: 50000,
      paymentMethod: 'Cash',
    });
    const teacherRecordPay = await apiReq(baseUrl, 'POST', '/api/finance/payments', tokMultiTeacherA, {
      studentId: 'v8-stu-a1',
      amountPaidUGX: 50000,
      paymentMethod: 'Cash',
    });
    const staffStudents = await apiReq(baseUrl, 'GET', '/api/students', tokOtherStaffA);
    const staffMarks = await apiReq(baseUrl, 'GET', '/api/academics/mark-sheets', tokOtherStaffA);
    const staffFinanceAcc = await apiReq(baseUrl, 'GET', '/api/finance/accounts', tokOtherStaffA);
    const staffReceipts = await apiReq(baseUrl, 'GET', '/api/finance/receipts', tokOtherStaffA);
    const schoolBReadsA = await apiReq(baseUrl, 'GET', '/api/students/v8-stu-a1', tokHeadB);

    assert(
      bursarMarkSheets.status === 403 &&
        bursarSubjPost.status === 403 &&
        dosRecordPay.status === 403 &&
        teacherRecordPay.status === 403 &&
        staffStudents.status === 403 &&
        staffMarks.status === 403 &&
        staffFinanceAcc.status === 403 &&
        staffReceipts.status === 403 &&
        (schoolBReadsA.status === 404 || schoolBReadsA.status === 403),
      'Cross-Role & Tenant Security',
      'V8-SEC-01',
      'Cross-Role Separation of Duties & Cross-Tenant Block',
      `BursarMarks=${bursarMarkSheets.status}, DOSPay=${dosRecordPay.status}, TeacherPay=${teacherRecordPay.status}, OtherStaff=(stu:${staffStudents.status},fin:${staffFinanceAcc.status}), SchoolB=${schoolBReadsA.status}.`
    );

    // =========================================================================
    // 6. PERMISSION-AWARE UNIVERSAL SEARCH
    // =========================================================================
    const srchTeacher = await apiReq(baseUrl, 'GET', '/api/search/universal?q=Namono', tokMultiTeacherA);
    const srchStaff = await apiReq(baseUrl, 'GET', '/api/search/universal?q=Namono', tokOtherStaffA);
    const srchBursar = await apiReq(baseUrl, 'GET', '/api/search/universal?q=RCP-V8-A1', tokBursarA);
    const srchLinkedParent = await apiReq(baseUrl, 'GET', '/api/search/universal?q=Ssemakula', tokParentLinked);
    const srchLinkedParentOwn = await apiReq(baseUrl, 'GET', '/api/search/universal?q=Namono', tokParentLinked);
    const srchUnlinkedParent = await apiReq(baseUrl, 'GET', '/api/search/universal?q=Namono', tokParentUnlinked);
    const srchCrossTenant = await apiReq(baseUrl, 'GET', '/api/search/universal?q=Namono', tokHeadB);

    const teacherNoFinance = !(srchTeacher.data?.results || []).some((r: any) => r.category === 'Receipts' || r.category === 'Payments');
    const staffNoSensitive = !(srchStaff.data?.results || []).some((r: any) => ['Students', 'Receipts', 'Payments', 'Reports'].includes(r.category));
    const bursarFindsReceipt = (srchBursar.data?.results || []).some((r: any) => r.category === 'Receipts' && r.title.includes('RCP-V8-A1'));
    const parentPeerBlocked = (srchLinkedParent.data?.total || 0) === 0;
    const parentOwnFound = (srchLinkedParentOwn.data?.results || []).some((r: any) => r.id === 'v8-stu-a1');
    const unlinkedSearchEmpty = (srchUnlinkedParent.data?.total || 0) === 0;
    const crossTenantEmpty = (srchCrossTenant.data?.total || 0) === 0;

    assert(
      teacherNoFinance &&
        staffNoSensitive &&
        bursarFindsReceipt &&
        parentPeerBlocked &&
        parentOwnFound &&
        unlinkedSearchEmpty &&
        crossTenantEmpty,
      'Universal Search',
      'V8-SRCH-01',
      'Permission-Aware Universal Search Scoping & Zero Cross-Tenant Leakage',
      `TeacherNoFin=${teacherNoFinance}, StaffNoSens=${staffNoSensitive}, BursarRcp=${bursarFindsReceipt}, ParentOwn=${parentOwnFound}/Peer=${parentPeerBlocked}, CrossTenantEmpty=${crossTenantEmpty}.`
    );

    // =========================================================================
    // 7. CLIENT ROUTE MATRIX & ACCESS CONTROL INTEGRITY AUDIT
    // =========================================================================
    const integrity = runAccessControlIntegritySuite();
    const roleMatrixChecks = [
      { role: 'Academic Administrator', allow: ['academics-hub', 'academic-structure', 'subject-management', 'a-level-combinations', 'class-lists-mark-sheets', 'report-cards'], deny: ['backup', 'roles'] },
      { role: 'Class Teacher', allow: ['students', 'class-lists-mark-sheets', 'student-attendance', 'report-cards', 'academics-hub', 'teacher-gradebook'], deny: ['finance-hub', 'backup', 'users', 'staff-hr'] },
      { role: 'Bursar', allow: ['finance-hub', 'fee-structures', 'student-fee-accounts', 'payment-processing', 'receipts-management'], deny: ['teacher-gradebook', 'backup', 'users'] },
      { role: 'Accountant', allow: ['finance-hub', 'budget-management', 'income-expenditure', 'financial-reports'], deny: ['teacher-gradebook', 'backup', 'users'] },
      { role: 'Parent', allow: ['parent-portal', 'student-fee-accounts', 'receipts-management', 'report-cards', 'student-attendance', 'v25-learnguard'], deny: ['finance-hub', 'backup', 'users', 'settings', 'teacher-gradebook'] },
      { role: 'Student', allow: ['v9-student-portfolio', 'subject-management', 'report-cards', 'student-attendance', 'v25-learnguard'], deny: ['parent-portal', 'finance-hub', 'backup', 'users', 'settings'] },
      { role: 'Other Staff', allow: ['dashboard', 'daily-operations', 'staff-attendance-leave', 'policy-centre', 'help-centre'], deny: ['finance-hub', 'users', 'settings', 'backup', 'class-lists-mark-sheets'] },
    ];

    let matrixViolations = 0;
    for (const tc of roleMatrixChecks) {
      const mockU: any = { id: `m-${tc.role}`, fullName: tc.role, username: tc.role, role: tc.role, status: 'Active' };
      for (const v of tc.allow) {
        if (!checkRouteAccess(mockU, tc.role, v).allowed) matrixViolations++;
      }
      for (const v of tc.deny) {
        if (checkRouteAccess(mockU, tc.role, v).allowed) matrixViolations++;
      }
    }

    assert(
      integrity.failedTests === 0 && integrity.passedTests >= 19 && matrixViolations === 0,
      'Frontend RBAC Matrix',
      'V8-RBAC-01',
      'Client ROUTE_SECURITY_MATRIX & Access Control Integrity Suite',
      `IntegritySuite=${integrity.passedTests}/${integrity.totalTests}, RoleMatrixViolations=${matrixViolations}.`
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
