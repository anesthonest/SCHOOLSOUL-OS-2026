import http from 'http';
import fs from 'fs';
import path from 'path';
import express from 'express';
import { readServerDB, writeServerDB, initServerDatabase } from '../db/store';
import { authenticateJWT, generateJWT } from '../middleware/authMiddleware';
import studentsRouter from '../routes/students';
import { academicsRouter } from '../routes/academics';
import { financeRouter } from '../routes/finance';
import attendanceRouter from '../routes/attendance';
import { reportsRouter } from '../routes/reports';
import { staffRouter } from '../routes/staff';
import { regulationsRouter } from '../routes/regulations';
import rolesRouter from '../routes/roles';
import settingsRouter from '../routes/settings';
import { workspaceRouter, searchRouter } from '../routes/workspace';
import { checkRouteAccess } from '../../src/security/accessControl';
import { getMobileBottomNavConfig } from '../../src/components/layout/MobileBottomNav';

export interface Feedback12TestResult {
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

export async function runSchoolFeedback12Suite(): Promise<Feedback12TestResult[]> {
  const results: Feedback12TestResult[] = [];
  const assert = (cond: boolean, category: string, id: string, name: string, details: string) => {
    results.push({ category, id, name, status: cond ? 'PASS' : 'FAIL', details });
  };

  console.log('\n================================================================');
  console.log('📋 RUNNING SCHOOL FEEDBACK 12-FEATURE & ALL-ROLES AUDIT SUITE');
  console.log('================================================================\n');

  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const preTestRaw = fs.existsSync(dbPath) ? fs.readFileSync(dbPath, 'utf-8') : null;
  let server: http.Server | null = null;

  try {
    await initServerDatabase();

    const app = express();
    app.use(express.json({ limit: '10mb' }));
    app.use(authenticateJWT);
    app.use('/api/students', studentsRouter);
    app.use('/api/academics', academicsRouter);
    app.use('/api/finance', financeRouter);
    app.use('/api/attendance', attendanceRouter);
    app.use('/api/reports', reportsRouter);
    app.use('/api/staff', staffRouter);
    app.use('/api/regulations', regulationsRouter);
    app.use('/api/roles', rolesRouter);
    app.use('/api/settings', settingsRouter);
    app.use('/api/workspace', workspaceRouter);
    app.use('/api/search', searchRouter);

    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // =========================================================================
    // SEED ISOLATED MULTI-TENANT SANDBOX (SCHOOL A + SCHOOL B + ALL 10 ROLES)
    // =========================================================================
    const db = readServerDB();
    const schoolA = 'sch-fb12-alpha';
    const schoolB = 'sch-fb12-beta';
    const now = new Date().toISOString();

    db.schoolProfile = {
      ...(db.schoolProfile || {}),
      schoolName: db.schoolProfile?.schoolName || 'St. Jude Feedback Verification Academy',
      telephone: db.schoolProfile?.telephone || '+256 772 411 800',
      physicalAddress: db.schoolProfile?.physicalAddress || 'Plot 14, Kampala Road, Uganda',
      academicYear: '2026',
      academicTerm: 'Term 1',
    };
    db.settings = {
      ...(db.settings || {}),
      enableALevelCombinations: true,
    };

    const seededUsers = [
      { id: 'fb12-u-owner-a', schoolId: schoolA, username: 'fb12_owner_a', fullName: 'Owner Alpha', role: 'School Owner', status: 'Active' },
      { id: 'fb12-u-admin-a', schoolId: schoolA, username: 'fb12_admin_a', fullName: 'Admin Alpha', role: 'Administrator', status: 'Active' },
      { id: 'fb12-u-head-a', schoolId: schoolA, username: 'fb12_head_a', fullName: 'Headteacher Alpha', role: 'Headteacher', status: 'Active' },
      { id: 'fb12-u-deputy-a', schoolId: schoolA, username: 'fb12_deputy_a', fullName: 'Deputy Alpha', role: 'Deputy Headteacher', status: 'Active' },
      { id: 'fb12-u-dos-a', schoolId: schoolA, username: 'fb12_dos_a', fullName: 'DOS Alpha', role: 'Academic Administrator', status: 'Active' },
      { id: 'fb12-u-hod-a', schoolId: schoolA, username: 'fb12_hod_a', fullName: 'HOD Alpha', role: 'Department Head', status: 'Active' },
      { id: 'fb12-u-reg-a', schoolId: schoolA, username: 'fb12_reg_a', fullName: 'Registrar Alpha', role: 'Registrar', status: 'Active' },
      { id: 'fb12-u-bursar-a', schoolId: schoolA, username: 'fb12_bursar_a', fullName: 'Bursar Alpha', role: 'Bursar', status: 'Active' },
      { id: 'fb12-u-accountant-a', schoolId: schoolA, username: 'fb12_accountant_a', fullName: 'Accountant Alpha', role: 'Accountant', status: 'Active' },
      { id: 'fb12-u-ct-a', schoolId: schoolA, username: 'fb12_ct_a', fullName: 'Class Teacher Alpha', role: 'Class Teacher', status: 'Active' },
      { id: 'fb12-u-teacher-a', schoolId: schoolA, username: 'fb12_teacher_a', fullName: 'Subject Teacher Alpha', role: 'Teacher', status: 'Active' },
      {
        id: 'fb12-u-parent-a',
        schoolId: schoolA,
        username: 'fb12_parent_a',
        fullName: 'Parent Mukasa',
        role: 'Parent',
        email: 'mukasa.parent@fb12.ug',
        phone: '+256772555101',
        linkedChildrenIds: ['fb12-stu-a1'],
        status: 'Active',
      },
      {
        id: 'fb12-u-student-a',
        schoolId: schoolA,
        username: 'ADM-FB12-001',
        fullName: 'Namazzi Sarah',
        role: 'Student',
        matchedStudentId: 'fb12-stu-a1',
        studentIdOrLin: 'LIN-FB12-A1',
        status: 'Active',
      },
      { id: 'fb12-u-other-a', schoolId: schoolA, username: 'fb12_other_a', fullName: 'Other Staff Alpha', role: 'Other Staff', status: 'Active' },
      { id: 'fb12-u-head-b', schoolId: schoolB, username: 'fb12_head_b', fullName: 'Headteacher Beta', role: 'Headteacher', status: 'Active' },
    ];

    db.users = (db.users || []).filter((u: any) => !String(u.id || '').startsWith('fb12-u-'));
    for (const u of seededUsers) {
      db.users.push({ email: `${u.username}@fb12.ug`, passwordHash: 'test', createdAt: now, updatedAt: now, ...u } as any);
    }

    db.students = (db.students || []).filter((s: any) => !String(s.id || '').startsWith('fb12-stu-'));
    db.students.unshift(
      {
        id: 'fb12-stu-a1',
        schoolId: schoolA,
        studentId: 'LIN-FB12-A1',
        admissionNumber: 'ADM-FB12-001',
        firstName: 'Sarah',
        middleName: 'Joy',
        lastName: 'Namazzi',
        fullName: 'Sarah Joy Namazzi',
        gender: 'Female',
        dateOfBirth: '2008-05-14',
        classGrade: 'Senior 5',
        stream: 'North',
        residenceType: 'Boarding',
        houseOrDorm: 'Mandela Hall',
        nationalIdOrBirthCert: 'CF080514FB12A1',
        status: 'Active',
        guardianName: 'Parent Mukasa',
        guardianPhone: '+256772555101',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'fb12-stu-a2',
        schoolId: schoolA,
        studentId: 'LIN-FB12-A2',
        admissionNumber: 'ADM-FB12-002',
        firstName: 'Daniel',
        lastName: 'Okello',
        fullName: 'Daniel Okello',
        gender: 'Male',
        dateOfBirth: '2010-09-21',
        classGrade: 'Senior 1',
        stream: 'East',
        residenceType: 'Day',
        status: 'Active',
        guardianName: 'Grace Okello',
        guardianPhone: '+256701333444',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'fb12-stu-b1',
        schoolId: schoolB,
        studentId: 'LIN-FB12-B1',
        admissionNumber: 'ADM-FB12-B001',
        firstName: 'Beta',
        lastName: 'Learner',
        fullName: 'Beta Learner',
        gender: 'Male',
        dateOfBirth: '2009-01-10',
        classGrade: 'Senior 5',
        stream: 'South',
        residenceType: 'Day',
        status: 'Active',
        createdAt: now,
        updatedAt: now,
      }
    );

    db.guardians = (db.guardians || []).filter((g: any) => !String(g.id || '').startsWith('fb12-gdn-'));
    db.guardians.unshift(
      {
        id: 'fb12-gdn-1',
        schoolId: schoolA,
        studentId: 'fb12-stu-a1',
        linkedStudentIds: ['fb12-stu-a1'],
        fullName: 'Parent Mukasa',
        relationship: 'Father',
        phoneNumber: '+256772555101',
        email: 'mukasa.parent@fb12.ug',
        residentialAddress: 'Ntinda, Kampala',
        isPrimaryContact: true,
        isEmergencyContact: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'fb12-gdn-b1',
        schoolId: schoolB,
        studentId: 'fb12-stu-b1',
        linkedStudentIds: ['fb12-stu-b1'],
        fullName: 'Beta Confidential Guardian',
        relationship: 'Mother',
        phoneNumber: '+256799000999',
        residentialAddress: 'Gulu City',
        isPrimaryContact: true,
        createdAt: now,
        updatedAt: now,
      }
    );

    db.schoolClasses = (db.schoolClasses || []).filter((c: any) => !String(c.id || '').startsWith('fb12-cls-'));
    db.schoolClasses.push(
      { id: 'fb12-cls-s1', schoolId: schoolA, classCode: 'S1', className: 'Senior 1', level: 'Lower Secondary', streams: ['North', 'East'] },
      { id: 'fb12-cls-s5', schoolId: schoolA, classCode: 'S5', className: 'Senior 5', level: 'Upper Secondary (A-Level)', streams: ['North', 'Sciences'] }
    );

    db.feeStructures = (db.feeStructures || []).filter((f: any) => !String(f.id || '').startsWith('fb12-fs-'));
    db.feeStructures.unshift({
      id: 'fb12-fs-s5',
      schoolId: schoolA,
      title: 'Senior 5 Boarding Fees 2026',
      academicYear: '2026',
      term: 'Term 1',
      classGrade: 'Senior 5',
      residenceType: 'All',
      items: [{ itemName: 'Tuition & Boarding', amountUGX: 1200000, isMandatory: true }],
      totalMandatoryAmountUGX: 1200000,
      status: 'Active',
      createdAt: now,
      updatedAt: now,
    });

    db.staff = (db.staff || []).filter((st: any) => !String(st.id || '').startsWith('fb12-stf-'));
    db.staff.unshift({
      id: 'fb12-stf-1',
      schoolId: schoolA,
      staffNumber: 'STF-FB12-01',
      fullName: 'Subject Teacher Alpha',
      username: 'fb12_teacher_a',
      linkedUserId: 'fb12-u-teacher-a',
      department: 'Sciences',
      designation: 'Senior Biology & Physics Teacher',
      employmentStatus: 'Active',
      joiningDate: '2025-02-01',
      createdAt: now,
      updatedAt: now,
    });

    writeServerDB(db);

    const tokens = {
      ownerA: generateJWT(seededUsers[0]),
      adminA: generateJWT(seededUsers[1]),
      headA: generateJWT(seededUsers[2]),
      deputyA: generateJWT(seededUsers[3]),
      dosA: generateJWT(seededUsers[4]),
      hodA: generateJWT(seededUsers[5]),
      registrarA: generateJWT(seededUsers[6]),
      bursarA: generateJWT(seededUsers[7]),
      accountantA: generateJWT(seededUsers[8]),
      classTeacherA: generateJWT(seededUsers[9]),
      teacherA: generateJWT(seededUsers[10]),
      parentA: generateJWT(seededUsers[11]),
      studentA: generateJWT(seededUsers[12]),
      otherStaffA: generateJWT(seededUsers[13]),
      headB: generateJWT(seededUsers[14]),
    };

    // =========================================================================
    // FEATURE 1: STUDENT REGISTRATION, DUPLICATE BLOCK & PROMOTE/TRANSFER
    // =========================================================================
    const createStuRes = await apiReq(baseUrl, 'POST', '/api/students', tokens.registrarA, {
      firstName: 'Kato',
      middleName: 'Emmanuel',
      lastName: 'Bwanika',
      gender: 'Male',
      dateOfBirth: '2011-04-12',
      classGrade: 'Senior 1',
      stream: 'North',
      residenceType: 'Boarding',
      houseOrDorm: 'Nkrumah House',
      nationalIdOrBirthCert: 'CM110412FB12NEW',
      guardianName: 'Martha Bwanika',
      guardianPhone: '+256772888999',
      guardianRelationship: 'Mother',
      guardianAddress: 'Mukono Municipality',
    });
    const createdStu = createStuRes.data?.student;

    const dupStuRes = await apiReq(baseUrl, 'POST', '/api/students', tokens.registrarA, {
      firstName: 'Kato',
      middleName: 'Emmanuel',
      lastName: 'Bwanika',
      gender: 'Male',
      dateOfBirth: '2011-04-12',
      classGrade: 'Senior 1',
      nationalIdOrBirthCert: 'CM110412FB12NEW',
    });

    const promoRes = await apiReq(baseUrl, 'POST', '/api/students/promote', tokens.dosA, {
      studentIds: [createdStu?.id],
      action: 'PROMOTE',
      targetClass: 'Senior 2',
      targetStream: 'East',
      academicYear: '2026',
      reason: 'Term transition verification',
    });

    assert(
      createStuRes.status === 201 &&
        createdStu?.middleName === 'Emmanuel' &&
        createdStu?.houseOrDorm === 'Nkrumah House' &&
        dupStuRes.status === 409 &&
        dupStuRes.data?.code === 'DUPLICATE_STUDENT' &&
        promoRes.status === 200 &&
        promoRes.data?.students?.[0]?.classGrade === 'Senior 2',
      'Feature 1 - Student Registration',
      'FB12-F01',
      'Detailed Student Intake, Duplicate Guard & Class Promotion',
      `Create=${createStuRes.status}, DupBlock=${dupStuRes.status}(${dupStuRes.data?.code}), PromotedTo=${promoRes.data?.students?.[0]?.classGrade}`
    );

    // =========================================================================
    // FEATURE 2: LEARNER SUBJECTS MANAGEMENT & SUBJECT ENROLMENT
    // =========================================================================
    const subjRes = await apiReq(baseUrl, 'POST', '/api/academics/subjects', tokens.dosA, {
      subjectCode: 'PHY-A',
      subjectName: 'Physics',
      department: 'Sciences',
      classification: 'Core',
      educationLevel: 'Upper Secondary (A-Level)',
      teacherIds: ['fb12-stf-1'],
    });
    const subjectId = subjRes.data?.subject?.id;

    const enrRes = await apiReq(baseUrl, 'POST', `/api/academics/subjects/${subjectId}/enrolments`, tokens.dosA, {
      studentIds: ['fb12-stu-a1', 'fb12-stu-a2'],
      academicYear: '2026',
      term: 'Term 1',
    });
    const firstEnrId = enrRes.data?.enrolled?.[0]?.id;

    const listEnrRes = await apiReq(baseUrl, 'GET', `/api/academics/subjects/${subjectId}/enrolments?activeOnly=true`, tokens.teacherA);
    const dropEnrRes = await apiReq(baseUrl, 'DELETE', `/api/academics/subjects/${subjectId}/enrolments/${firstEnrId}`, tokens.dosA);

    assert(
      subjRes.status === 201 &&
        enrRes.status === 201 &&
        (enrRes.data?.enrolled || []).length === 2 &&
        listEnrRes.status === 200 &&
        dropEnrRes.status === 200,
      'Feature 2 - Subject Enrolments',
      'FB12-F02',
      'Create Subject, Bulk-Enrol Learners, View Roster & Drop Enrolment',
      `Subj=${subjRes.status}, Enrol=${enrRes.data?.enrolled?.length}, Drop=${dropEnrRes.status}`
    );

    // =========================================================================
    // FEATURE 3: A-LEVEL COMBINATIONS, TRANSFER HISTORY & OPTIONAL TOGGLE
    // =========================================================================
    const invalidComboRes = await apiReq(baseUrl, 'POST', '/api/academics/combinations', tokens.dosA, {
      code: 'BAD1',
      name: 'Single Principal Invalid',
      principalSubjects: ['Physics'],
    });

    const pcmRes = await apiReq(baseUrl, 'POST', '/api/academics/combinations', tokens.dosA, {
      code: 'PCM/ICT',
      name: 'Physics, Chemistry, Mathematics & Subsidiary ICT',
      track: 'Sciences',
      principalSubjects: ['Physics', 'Chemistry', 'Mathematics'],
      subsidiarySubjects: ['Sub-ICT', 'General Paper'],
      eligibleClasses: ['Senior 5', 'Senior 6'],
    });
    const pemRes = await apiReq(baseUrl, 'POST', '/api/academics/combinations', tokens.dosA, {
      code: 'PEM/ENT',
      name: 'Physics, Economics, Mathematics & Entrepreneurship',
      track: 'Sciences',
      principalSubjects: ['Physics', 'Economics', 'Mathematics'],
      subsidiarySubjects: ['General Paper'],
    });

    const assignComboRes = await apiReq(baseUrl, 'POST', '/api/academics/combination-enrolments', tokens.dosA, {
      studentId: 'fb12-stu-a1',
      combinationId: pcmRes.data?.combination?.id,
      academicYear: '2026',
      term: 'Term 1',
    });
    const oldComboEnrId = assignComboRes.data?.enrolment?.id;

    const changeComboRes = await apiReq(baseUrl, 'POST', `/api/academics/combination-enrolments/${oldComboEnrId}/change`, tokens.dosA, {
      newCombinationId: pemRes.data?.combination?.id,
      reason: 'Learner opted for Economics instead of Chemistry',
    });

    const summaryComboRes = await apiReq(baseUrl, 'GET', '/api/academics/combinations/reports/enrolment-summary?academicYear=2026', tokens.headA);

    // Test optional module toggle (disable -> blocked, re-enable -> restored)
    await apiReq(baseUrl, 'PUT', '/api/settings', tokens.adminA, { enableALevelCombinations: false });
    const disabledComboAttempt = await apiReq(baseUrl, 'POST', '/api/academics/combinations', tokens.dosA, {
      code: 'HED/ICT',
      name: 'History, Economics, Divinity',
      principalSubjects: ['History', 'Economics', 'Divinity'],
    });
    await apiReq(baseUrl, 'PUT', '/api/settings', tokens.adminA, { enableALevelCombinations: true });

    assert(
      invalidComboRes.status === 400 &&
        pcmRes.status === 201 &&
        pemRes.status === 201 &&
        assignComboRes.status === 201 &&
        changeComboRes.status === 200 &&
        changeComboRes.data?.previousEnrolment?.isActive === false &&
        changeComboRes.data?.newEnrolment?.combinationCode === 'PEM/ENT' &&
        summaryComboRes.data?.totalActiveEnrolments === 1 &&
        disabledComboAttempt.status === 400,
      'Feature 3 - A-Level Combinations',
      'FB12-F03',
      'A-Level Combinations, Combination Change History & Optional Toggle',
      `Invalid=${invalidComboRes.status}, Transfer=${changeComboRes.data?.newEnrolment?.combinationCode}, DisabledBlock=${disabledComboAttempt.status}`
    );

    // =========================================================================
    // FEATURE 4: SCHOOL-WIDE PARENT & GUARDIAN CONTACTS DIRECTORY
    // =========================================================================
    const parentBlockedDir = await apiReq(baseUrl, 'GET', '/api/students/guardians', tokens.parentA);
    const studentBlockedDir = await apiReq(baseUrl, 'GET', '/api/students/guardians', tokens.studentA);
    const staffViewDir = await apiReq(baseUrl, 'GET', '/api/students/guardians?classGrade=Senior%205', tokens.classTeacherA);

    const addGdnRes = await apiReq(baseUrl, 'POST', '/api/students/guardians', tokens.registrarA, {
      fullName: 'Auntie Prossy Namukasa',
      relationship: 'Guardian',
      phoneNumber: '+256752444555',
      email: 'prossy@fb12.ug',
      residentialAddress: 'Kampala Central',
      studentIds: ['fb12-stu-a1'],
      isEmergencyContact: true,
    });
    const newGdnId = addGdnRes.data?.guardian?.id;

    const editGdnRes = await apiReq(baseUrl, 'PUT', `/api/students/guardians/${newGdnId}`, tokens.registrarA, {
      phoneNumber: '+256752444556',
    });
    const exportDirRes = await apiReq(baseUrl, 'GET', '/api/students/guardians/export', tokens.headA);
    const delGdnRes = await apiReq(baseUrl, 'DELETE', `/api/students/guardians/${newGdnId}`, tokens.registrarA);

    assert(
      parentBlockedDir.status === 403 &&
        studentBlockedDir.status === 403 &&
        staffViewDir.status === 200 &&
        (staffViewDir.data?.guardians || []).some((g: any) => g.id === 'fb12-gdn-1') &&
        !(staffViewDir.data?.guardians || []).some((g: any) => g.id === 'fb12-gdn-b1') &&
        addGdnRes.status === 201 &&
        editGdnRes.data?.guardian?.phoneNumber === '+256752444556' &&
        exportDirRes.status === 200 &&
        delGdnRes.status === 200,
      'Feature 4 - Parent Contacts Directory',
      'FB12-F04',
      'Parent Contacts Directory CRUD, Export & Student/Parent Access Block',
      `ParentBlock=${parentBlockedDir.status}, StudentBlock=${studentBlockedDir.status}, StaffExport=${exportDirRes.status}`
    );

    // =========================================================================
    // FEATURE 5 & 6: FEES & PAYMENTS LEDGER + SCHOOL-BRANDED RECEIPT VERIFICATION
    // =========================================================================
    const cashPayRes = await apiReq(baseUrl, 'POST', '/api/finance/payments', tokens.bursarA, {
      studentId: 'fb12-stu-a1',
      amountPaidUGX: 500000,
      paymentMethod: 'Cash',
      transactionReference: 'FB12-CASH-9001',
      academicYear: '2026',
      term: 'Term 1',
      notes: 'First installment',
    });
    const cashPayId = cashPayRes.data?.payment?.id;
    const receipt = cashPayRes.data?.receipt;

    const dupRefPay = await apiReq(baseUrl, 'POST', '/api/finance/payments', tokens.bursarA, {
      studentId: 'fb12-stu-a1',
      amountPaidUGX: 100000,
      paymentMethod: 'Bank Deposit',
      transactionReference: 'FB12-CASH-9001',
    });

    const immutablePut = await apiReq(baseUrl, 'PUT', `/api/finance/payments/${cashPayId}`, tokens.adminA, { amountPaidUGX: 1 });
    const immutableDel = await apiReq(baseUrl, 'DELETE', `/api/finance/payments/${cashPayId}`, tokens.adminA);

    const momoPendingRes = await apiReq(baseUrl, 'POST', '/api/finance/payments', tokens.bursarA, {
      studentId: 'fb12-stu-a1',
      amountPaidUGX: 200000,
      paymentMethod: 'MTN Mobile Money',
      mobileMoneyNumber: '0772111222',
      transactionReference: 'FB12-MOMO-PENDING',
    });

    const unverifiedSettleFail = await apiReq(baseUrl, 'POST', `/api/finance/payments/${momoPendingRes.data?.payment?.id}/verify-settle`, tokens.headA, {});
    const verifiedSettleOk = await apiReq(baseUrl, 'POST', `/api/finance/payments/${momoPendingRes.data?.payment?.id}/verify-settle`, tokens.headA, {
      simulateProviderCallback: true,
      providerReference: 'MOMO-CONFIRMED-772',
    });

    // Receipt verification by Linked Parent + School Branding check
    const verifyParentRcpt = await apiReq(baseUrl, 'GET', `/api/finance/receipts/verify/${receipt?.verificationCode}`, tokens.parentA);

    // Reversal Separation of Duties (Bursar requests, Bursar CANNOT self-approve, Headteacher approves)
    const revReqRes = await apiReq(baseUrl, 'POST', `/api/finance/payments/${cashPayId}/request-reversal`, tokens.bursarA, {
      reason: 'Duplicate teller entry test reversal',
    });
    const adjId = revReqRes.data?.adjustment?.id;
    const selfApproveBlocked = await apiReq(baseUrl, 'POST', `/api/finance/adjustments/${adjId}/review`, tokens.bursarA, {
      decision: 'APPROVE',
    });
    const headApproveRev = await apiReq(baseUrl, 'POST', `/api/finance/adjustments/${adjId}/review`, tokens.headA, {
      decision: 'APPROVE',
    });

    assert(
      cashPayRes.status === 201 &&
        Boolean(receipt?.schoolName) &&
        Boolean(receipt?.amountInWords) &&
        receipt?.remainingBalanceUGX === 700000 &&
        dupRefPay.status === 409 &&
        immutablePut.status === 403 &&
        immutableDel.status === 403 &&
        momoPendingRes.data?.receiptIssued === false &&
        unverifiedSettleFail.status === 402 &&
        verifiedSettleOk.status === 200 &&
        Boolean(verifiedSettleOk.data?.receipt?.receiptNumber) &&
        verifyParentRcpt.data?.authentic === true &&
        selfApproveBlocked.status === 403 &&
        headApproveRev.data?.payment?.status === 'Reversed',
      'Feature 5 & 6 - Fees & Receipts',
      'FB12-F05-06',
      'Fee Payments, Mobile Money Settlement Guard, Branded Receipts & Reversal SoD',
      `Rcpt=${receipt?.receiptNumber}, Bal=${receipt?.remainingBalanceUGX}, UnverifiedMoMo=${unverifiedSettleFail.status}, ReversalSoD=${selfApproveBlocked.status}->${headApproveRev.status}`
    );

    // =========================================================================
    // FEATURE 8: STUDENT ATTENDANCE, DUPLICATE GUARD & CORRECTION SoD
    // =========================================================================
    const attDate = '2026-06-15';
    const attSave1 = await apiReq(baseUrl, 'POST', '/api/attendance/students/batch', tokens.classTeacherA, {
      records: [
        {
          studentId: 'fb12-stu-a1',
          studentName: 'Sarah Joy Namazzi',
          classGrade: 'Senior 5',
          stream: 'North',
          date: attDate,
          session: 'Morning',
          status: 'Absent',
        },
        {
          studentId: 'fb12-stu-a2',
          studentName: 'Daniel Okello',
          classGrade: 'Senior 1',
          stream: 'East',
          date: attDate,
          session: 'Morning',
          status: 'Present',
        },
      ],
    });

    const attDupBlock = await apiReq(baseUrl, 'POST', '/api/attendance/students/batch', tokens.classTeacherA, {
      records: [
        {
          studentId: 'fb12-stu-a1',
          studentName: 'Sarah Joy Namazzi',
          classGrade: 'Senior 5',
          date: attDate,
          session: 'Morning',
          status: 'Present',
        },
      ],
    });

    const corrReq = await apiReq(baseUrl, 'POST', '/api/attendance/correction-requests', tokens.classTeacherA, {
      studentId: 'fb12-stu-a1',
      date: attDate,
      session: 'Morning',
      requestedStatus: 'Authorised Absence',
      reason: 'Parent submitted verified clinic note',
    });
    const corrId = corrReq.data?.correction?.id;

    // SoD: even Deputy Headteacher cannot approve own request; here ClassTeacher requested -> Deputy approves
    const selfCorrRes = await apiReq(baseUrl, 'POST', '/api/attendance/correction-requests', tokens.deputyA, {
      studentId: 'fb12-stu-a2',
      date: attDate,
      session: 'Morning',
      requestedStatus: 'Late',
      reason: 'Gate log showed late arrival',
    });
    const deputySelfApprove = await apiReq(baseUrl, 'POST', `/api/attendance/correction-requests/${selfCorrRes.data?.correction?.id}/review`, tokens.deputyA, {
      decision: 'APPROVE',
    });
    const headApproveCorr = await apiReq(baseUrl, 'POST', `/api/attendance/correction-requests/${corrId}/review`, tokens.headA, {
      decision: 'APPROVE',
    });

    const attSummaryRes = await apiReq(baseUrl, 'GET', `/api/attendance/summary?fromDate=${attDate}&toDate=${attDate}`, tokens.headA);
    const attRegisterRes = await apiReq(baseUrl, 'GET', `/api/attendance/register?classGrade=Senior%205&fromDate=${attDate}&toDate=${attDate}`, tokens.classTeacherA);

    assert(
      attSave1.status === 200 &&
        attSave1.data?.count === 2 &&
        attDupBlock.status === 409 &&
        deputySelfApprove.status === 403 &&
        headApproveCorr.data?.correction?.status === 'APPROVED' &&
        attSummaryRes.status === 200 &&
        attRegisterRes.status === 200,
      'Feature 8 - Attendance Tracking',
      'FB12-F08',
      'Batch Attendance, Duplicate Guard, Correction SoD & Register Grid',
      `Batch=${attSave1.status}, Dup=${attDupBlock.status}, SelfApprove=${deputySelfApprove.status}, Approved=${headApproveCorr.data?.correction?.status}`
    );

    // =========================================================================
    // FEATURE 9A & 9B: DOWNLOADABLE CLASS LISTS, MARK SHEETS & REPORT CARDS
    // =========================================================================
    const classListWithGdn = await apiReq(baseUrl, 'GET', '/api/academics/class-lists?classGrade=Senior%205&includeGuardians=true', tokens.classTeacherA);
    const s5Row = (classListWithGdn.data?.rows || []).find((r: any) => r.id === 'fb12-stu-a1');

    const sheetRes = await apiReq(baseUrl, 'POST', '/api/academics/mark-sheets', tokens.teacherA, {
      academicYear: '2026',
      term: 'Term 1',
      classGrade: 'Senior 5',
      stream: 'ALL',
      subjectId,
      examTitle: 'End of Term 1 Physics',
      assessmentType: 'End of Term Exam',
      maxScore: 100,
    });
    const sheetId = sheetRes.data?.markSheet?.id;
    const initialNullScore = sheetRes.data?.markSheet?.entries?.[0]?.score === null;

    // Score > maxScore rejected cleanly; valid 0 vs 86 saved cleanly
    const overMaxRes = await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${sheetId}/scores`, tokens.teacherA, {
      entries: [{ studentId: 'fb12-stu-a1', score: 115 }],
    });
    const validScoreRes = await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${sheetId}/scores`, tokens.teacherA, {
      entries: [{ studentId: 'fb12-stu-a1', score: 86, comment: 'Strong experimental analysis' }],
    });
    const submitSheetRes = await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${sheetId}/submit`, tokens.teacherA);
    const approveSheetRes = await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${sheetId}/approve`, tokens.dosA, {
      lockImmediately: true,
    });
    const lockedEditFail = await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${sheetId}/scores`, tokens.teacherA, {
      entries: [{ studentId: 'fb12-stu-a1', score: 50 }],
    });
    const reopenSheetRes = await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${sheetId}/reopen`, tokens.dosA, {
      reason: 'DOS approved moderation check',
    });

    const genRcRes = await apiReq(baseUrl, 'POST', '/api/academics/report-cards/generate', tokens.dosA, {
      classGrade: 'Senior 5',
      term: 'Term 1',
      academicYear: '2026',
    });
    const parentRcRes = await apiReq(baseUrl, 'GET', '/api/academics/report-cards', tokens.parentA);

    assert(
      classListWithGdn.status === 200 &&
        s5Row?.guardianPhone === '+256772555101' &&
        initialNullScore &&
        overMaxRes.status === 400 &&
        validScoreRes.status === 200 &&
        submitSheetRes.data?.markSheet?.status === 'Submitted' &&
        approveSheetRes.data?.markSheet?.status === 'Locked' &&
        lockedEditFail.status === 403 &&
        reopenSheetRes.data?.markSheet?.status === 'Draft' &&
        genRcRes.status === 200 &&
        (parentRcRes.data?.reportCards || []).some((c: any) => c.studentId === 'fb12-stu-a1' && c.averageScore === 86),
      'Feature 9 - Class Lists & Mark Sheets',
      'FB12-F09',
      'Class Lists w/ Guardians, Null-Missing Marks, Sheet Lock/Reopen & Report Cards',
      `NullInit=${initialNullScore}, OverMax=${overMaxRes.status}, LockEdit=${lockedEditFail.status}, ParentAvg=${parentRcRes.data?.reportCards?.[0]?.averageScore}`
    );

    // =========================================================================
    // FEATURE 7: 8-CATEGORY REPORT DESIGNER & SAVED TEMPLATES
    // =========================================================================
    const metaRes = await apiReq(baseUrl, 'GET', '/api/reports/metadata', tokens.headA);
    const tplRes = await apiReq(baseUrl, 'POST', '/api/reports/templates', tokens.dosA, {
      name: 'Senior 5 Physics Marks Summary',
      category: 'Academic',
      selectedFields: ['admissionNumber', 'studentName', 'subjectName', 'rawScore', 'grade'],
      filters: { classGrade: 'Senior 5', subjectId, academicYear: '2026', term: 'Term 1' },
    });
    const tplCopyRes = await apiReq(baseUrl, 'POST', `/api/reports/templates/${tplRes.data?.template?.id}/duplicate`, tokens.dosA);
    const runReportRes = await apiReq(baseUrl, 'POST', '/api/reports/generate', tokens.dosA, {
      templateId: tplRes.data?.template?.id,
    });
    const bursarMetaRes = await apiReq(baseUrl, 'GET', '/api/reports/metadata', tokens.bursarA);

    assert(
      metaRes.status === 200 &&
        (metaRes.data?.categories || []).length === 8 &&
        tplRes.status === 201 &&
        tplCopyRes.status === 201 &&
        runReportRes.status === 200 &&
        (runReportRes.data?.report?.rows || []).length >= 1 &&
        (bursarMetaRes.data?.categories || []).includes('Finance'),
      'Feature 7 - Reports Designer',
      'FB12-F07',
      '8-Category Reports Designer, Template Duplication & Live DB Queries',
      `Categories=${metaRes.data?.categories?.length}, Rows=${runReportRes.data?.report?.rows?.length}`
    );

    // =========================================================================
    // FEATURE 10: STAFF PROFILES, RESPONSIBILITY LIFECYCLE & ESCALATION GUARD
    // =========================================================================
    const createStaffRes = await apiReq(baseUrl, 'POST', '/api/staff', tokens.headA, {
      fullName: 'Ms. Grace Nambi',
      department: 'Humanities',
      designation: 'History Teacher',
      phone: '+256772123456',
      isAdmin: true,
      role: 'Administrator',
    });
    const newStaffId = createStaffRes.data?.staff?.id;

    const assignRespRes = await apiReq(baseUrl, 'POST', `/api/staff/${newStaffId}/responsibilities`, tokens.headA, {
      responsibilityType: 'Class Teacher',
      title: 'Senior 2 Class Teacher',
      classGrade: 'Senior 2',
      stream: 'East',
    });
    const respId = assignRespRes.data?.responsibility?.id;

    const editRespRes = await apiReq(baseUrl, 'PUT', `/api/staff/responsibilities/${respId}`, tokens.headA, {
      title: 'Senior 2 East Class Teacher',
    });
    const endRespRes = await apiReq(baseUrl, 'PUT', `/api/staff/responsibilities/${respId}/end`, tokens.headA, {});
    const teacherDashRes = await apiReq(baseUrl, 'GET', '/api/staff/me/dashboard', tokens.teacherA);

    assert(
      createStaffRes.status === 201 &&
        createStaffRes.data?.staff?.role === undefined &&
        createStaffRes.data?.staff?.isAdmin === undefined &&
        assignRespRes.status === 201 &&
        editRespRes.data?.responsibility?.title === 'Senior 2 East Class Teacher' &&
        endRespRes.data?.responsibility?.isActive === false &&
        teacherDashRes.status === 200 &&
        teacherDashRes.data?.profile?.id === 'fb12-stf-1',
      'Feature 10 - Staff & Responsibilities',
      'FB12-F10',
      'Staff HR Profile Decoupling, Duty Lifecycle & Teacher Dashboard',
      `StaffCreate=${createStaffRes.status}, EndActive=${endRespRes.data?.responsibility?.isActive}, DashProfile=${teacherDashRes.data?.profile?.staffNumber}`
    );

    // =========================================================================
    // FEATURE 11 & 12: ROLES & PERMISSIONS + SCHOOL REGULATIONS AUDIENCE/ACK
    // =========================================================================
    const customRoleRes = await apiReq(baseUrl, 'POST', '/api/roles', tokens.headA, {
      name: 'House Warden FB12',
      description: 'Dormitory welfare & evening attendance officer',
      permissions: [{ module: 'Attendance Engine', actions: ['View', 'Create'] }],
    });
    const updateRoleRes = await apiReq(baseUrl, 'PUT', `/api/roles/${customRoleRes.data?.role?.id}`, tokens.headA, {
      permissions: [
        { module: 'Attendance Engine', actions: ['View', 'Create'] },
        { module: 'School Regulations', actions: ['View'] },
      ],
    });

    const draftRegRes = await apiReq(baseUrl, 'POST', '/api/regulations', tokens.headA, {
      title: 'Internal Admin Finance Circular',
      category: 'Finance',
      content: 'Admin circular not yet published to parents.',
      audience: ['Administration'],
      status: 'Draft',
    });

    const parentRegRes = await apiReq(baseUrl, 'POST', '/api/regulations', tokens.headA, {
      title: 'Term 1 Boarding & Visiting Hours Policy',
      category: 'Boarding',
      content: 'Visiting day is held every first Sunday of the month from 10:00 AM to 5:00 PM.',
      audience: ['Parents', 'Students'],
      requiresAcknowledgement: true,
      status: 'Published',
    });
    const pubRegId = parentRegRes.data?.regulation?.id;

    const editRegRes = await apiReq(baseUrl, 'PUT', `/api/regulations/${pubRegId}`, tokens.headA, {
      content: 'Updated visiting hours: 9:30 AM to 5:00 PM on first Sunday.',
      changeNote: 'Extended morning arrival by 30 minutes',
    });

    const parentViewRegs = await apiReq(baseUrl, 'GET', '/api/regulations', tokens.parentA);
    const parentAckRes = await apiReq(baseUrl, 'POST', `/api/regulations/${pubRegId}/acknowledge`, tokens.parentA);
    const regHistRes = await apiReq(baseUrl, 'GET', `/api/regulations/${pubRegId}/history`, tokens.headA);

    assert(
      customRoleRes.status === 201 &&
        updateRoleRes.status === 200 &&
        draftRegRes.status === 201 &&
        parentRegRes.status === 201 &&
        editRegRes.data?.regulation?.version === 2 &&
        (parentViewRegs.data?.regulations || []).some((r: any) => r.id === pubRegId) &&
        !(parentViewRegs.data?.regulations || []).some((r: any) => r.id === draftRegRes.data?.regulation?.id) &&
        parentAckRes.status === 201 &&
        (regHistRes.data?.history || []).length >= 2 &&
        (regHistRes.data?.acknowledgements || []).length >= 1,
      'Feature 11 & 12 - Roles & Regulations',
      'FB12-F11-12',
      'Custom Role Permissions, Regulation Audience Filtering, History & Acknowledgement',
      `Role=${customRoleRes.status}, RegVer=${editRegRes.data?.regulation?.version}, ParentVisiblePubOnly=${!(parentViewRegs.data?.regulations || []).some((r: any) => r.id === draftRegRes.data?.regulation?.id)}`
    );

    // =========================================================================
    // CROSS-TENANT ISOLATION + ALL 14 ROLES WORKSPACE & NAVIGATION CHECK
    // =========================================================================
    const roleDashCalls = await Promise.all([
      apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokens.ownerA),
      apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokens.adminA),
      apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokens.headA),
      apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokens.deputyA),
      apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokens.dosA),
      apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokens.hodA),
      apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokens.registrarA),
      apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokens.bursarA),
      apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokens.accountantA),
      apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokens.classTeacherA),
      apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokens.teacherA),
      apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokens.parentA),
      apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokens.studentA),
      apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokens.otherStaffA),
    ]);
    const all14RolesOk = roleDashCalls.every((r) => r.status === 200 && r.data?.success === true);
    const [ownerD, adminD, headD, deputyD, dosD, hodD, regD, bursarD, acctD] = roleDashCalls.map((r) => r.data);
    const distinctViewsOk =
      ownerD?.user?.specificRoleView === 'SCHOOL_OWNER' &&
      adminD?.user?.specificRoleView === 'ADMINISTRATOR' &&
      headD?.user?.specificRoleView === 'HEADTEACHER' &&
      deputyD?.user?.specificRoleView === 'DEPUTY_HEADTEACHER' &&
      dosD?.user?.specificRoleView === 'DOS' &&
      hodD?.user?.specificRoleView === 'DEPARTMENT_HEAD' &&
      bursarD?.user?.specificRoleView === 'BURSAR' &&
      acctD?.user?.specificRoleView === 'ACCOUNTANT' &&
      regD?.user?.specificRoleView === 'REGISTRAR' &&
      Array.isArray(deputyD?.assignedResponsibilities) &&
      Array.isArray(bursarD?.assignedResponsibilities);

    assert(
      all14RolesOk && distinctViewsOk,
      'Restoration & Role Separation',
      'FB12-REST-01',
      '14 Distinct Role Workspace Payloads & Real Staff Responsibilities Hydration',
      `All14OK=${all14RolesOk}, Owner=${ownerD?.user?.specificRoleView}, Admin=${adminD?.user?.specificRoleView}, Deputy=${deputyD?.user?.specificRoleView}, HOD=${hodD?.user?.specificRoleView}, Accountant=${acctD?.user?.specificRoleView}`
    );

    const roleNavFailures: string[] = [];
    for (const u of seededUsers.filter((usr) => usr.schoolId === schoolA)) {
      const cfg = getMobileBottomNavConfig(u.role, u as any);
      const r2 = checkRouteAccess(u as any, u.role, cfg.secondRoute);
      const r4 = checkRouteAccess(u as any, u.role, cfg.fourthRoute);
      if (!r2.allowed || !r4.allowed) {
        roleNavFailures.push(`${u.role}:${cfg.secondRoute}(${r2.allowed})/${cfg.fourthRoute}(${r4.allowed})`);
      }
    }
    const sidebarSource = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'layout', 'Sidebar.tsx'), 'utf-8');
    const dashboardSource = fs.readFileSync(path.join(process.cwd(), 'src', 'pages', 'Dashboard.tsx'), 'utf-8');
    const bannerSource = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'dashboard', 'WorkspaceHeaderBanner.tsx'), 'utf-8');

    const expected10Levels = [
      'LEVEL 1: SCHOOL OVERVIEW',
      'LEVEL 2: ADMISSIONS & PEOPLE',
      'LEVEL 3: ACADEMIC STRUCTURE',
      'LEVEL 4: TEACHING & LEARNING',
      'LEVEL 5: STUDENT DEVELOPMENT',
      'LEVEL 6: SCHOOL OPERATIONS',
      'LEVEL 7: COMMUNICATION',
      'LEVEL 8: FINANCE & COMMERCE',
      'LEVEL 9: REPORTING & INTELLIGENCE',
      'LEVEL 10: SYSTEM ADMINISTRATION',
    ];
    const has10Levels =
      expected10Levels.every((lvlName) => sidebarSource.includes(lvlName)) &&
      sidebarSource.includes('User Guide') &&
      sidebarSource.includes('My Profile') &&
      sidebarSource.includes('VINEXSAH TECHNOLOGIES');

    const hasRestoredDashboardUi =
      dashboardSource.includes('dashboard-system-info-cards') &&
      bannerSource.includes('dashboard-commercial-value-btn') &&
      bannerSource.includes('dashboard-v9-engagement-btn') &&
      bannerSource.includes('dashboard-sync-btn') &&
      bannerSource.includes('dashboard-settings-btn');

    assert(
      roleNavFailures.length === 0 && has10Levels && hasRestoredDashboardUi,
      'Restoration & Mobile Nav RBAC',
      'FB12-NAV-01',
      '5-Item MobileBottomNav Zero-403 RBAC Alignment & 10-Level Sidebar + Dashboard Restoration',
      `NavFailures=${roleNavFailures.length === 0 ? 'None' : roleNavFailures.join(',')}, Sidebar10Levels=${has10Levels}, RestoredDashboardUI=${hasRestoredDashboardUi}`
    );

    const crossTenantStuRead = await apiReq(baseUrl, 'GET', '/api/students/fb12-stu-a1', tokens.headB);
    const crossTenantComboUpdate = await apiReq(baseUrl, 'PUT', `/api/academics/combinations/${pcmRes.data?.combination?.id}`, tokens.headB, {
      name: 'Tampered',
    });

    assert(
      all14RolesOk && crossTenantStuRead.status === 404 && crossTenantComboUpdate.status === 403,
      'RBAC & Tenant Security',
      'FB12-SEC-01',
      'All 14 Roles Workspace Access + Strict Cross-Tenant Isolation (School B -> School A)',
      `All14RolesOK=${all14RolesOk}, CrossStu=${crossTenantStuRead.status}, CrossCombo=${crossTenantComboUpdate.status}`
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
