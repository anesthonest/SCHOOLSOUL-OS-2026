import http from 'http';
import fs from 'fs';
import path from 'path';
import express from 'express';
import { readServerDB, writeServerDB, initServerDatabase } from '../db/store';
import { runV13AdditiveMigrations, rollbackV13AdditiveMigration, V13_ADDITIVE_VERSION } from '../db/migrations';
import { authenticateJWT, generateJWT } from '../middleware/authMiddleware';
import aiIntelligenceRouter from '../routes/aiIntelligence';
import syncRouter from '../routes/sync';
import { regulationsRouter } from '../routes/regulations';
import { sectorRouter } from '../routes/sectorRules';
import admissionsRouter from '../routes/admissions';
import attendanceRouter from '../routes/attendance';
import { academicsRouter } from '../routes/academics';
import { higherEdRouter } from '../routes/higherEd';
import { sponsorshipRouter } from '../routes/sponsorshipBridge';
import { workspaceRouter } from '../routes/workspace';

export interface V13UpgradeSuiteResult {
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

export async function runV13UpgradeSuite(): Promise<V13UpgradeSuiteResult[]> {
  const results: V13UpgradeSuiteResult[] = [];
  const assert = (cond: boolean, category: string, id: string, name: string, details: string) => {
    results.push({ category, id, name, status: cond ? 'PASS' : 'FAIL', details });
  };

  console.log('\n================================================================');
  console.log('🏛️  RUNNING SCHOOLSOUL V13.0 UNIVERSAL THREE-SECTOR UPGRADE SUITE');
  console.log('================================================================\n');

  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const preTestRaw = fs.existsSync(dbPath) ? fs.readFileSync(dbPath, 'utf-8') : null;
  let server: http.Server | null = null;

  try {
    await initServerDatabase();

    const app = express();
    app.use(express.json({ limit: '10mb' }));
    app.use(authenticateJWT);
    app.use('/api/ai', aiIntelligenceRouter);
    app.use('/api/sync', syncRouter);
    app.use('/api/regulations', regulationsRouter);
    app.use('/api/sector', sectorRouter);
    app.use('/api/admissions', admissionsRouter);
    app.use('/api/attendance', attendanceRouter);
    app.use('/api/academics', academicsRouter);
    app.use('/api/higher-ed', higherEdRouter);
    app.use('/api/sponsorship', sponsorshipRouter);
    app.use('/api/workspace', workspaceRouter);

    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const PRI_SCHOOL = 'temp-v13-primary';
    const SEC_SCHOOL = 'temp-v13-secondary';
    const HE_SCHOOL = 'temp-v13-highered';
    const now = new Date().toISOString();

    const dbSeed = readServerDB();
    dbSeed.schoolProfile = {
      ...(dbSeed.schoolProfile || {}),
      id: SEC_SCHOOL,
      schoolName: 'SchoolSoul V13 Test Institution',
      educationSector: 'SECONDARY',
      supportedSectors: ['PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION'],
    } as any;

    const seedUsers = [
      { id: 'v13-pri-admin', schoolId: PRI_SCHOOL, username: 'v13_pri_admin', fullName: 'Pri Admin', role: 'Administrator', status: 'Active' },
      { id: 'v13-pri-teacher', schoolId: PRI_SCHOOL, username: 'v13_pri_teacher', fullName: 'Pri Teacher', role: 'Teacher', status: 'Active' },
      { id: 'v13-pri-parent', schoolId: PRI_SCHOOL, username: 'v13_pri_parent', fullName: 'Pri Parent', role: 'Parent', status: 'Active', phone: '+256701300111', linkedChildrenIds: ['v13-stu-pri-1'] },
      { id: 'v13-sec-admin', schoolId: SEC_SCHOOL, username: 'v13_sec_admin', fullName: 'Sec Admin', role: 'Administrator', status: 'Active' },
      { id: 'v13-sec-head', schoolId: SEC_SCHOOL, username: 'v13_sec_head', fullName: 'Sec Headteacher', role: 'Headteacher', status: 'Active' },
      { id: 'v13-sec-warden', schoolId: SEC_SCHOOL, username: 'v13_sec_warden', fullName: 'Sec Warden', role: 'Warden', status: 'Active' },
      { id: 'v13-sec-student', schoolId: SEC_SCHOOL, username: 'v13_sec_student', fullName: 'Sec Student', role: 'Student', status: 'Active', matchedStudentId: 'v13-stu-sec-1' },
      { id: 'v13-he-admin', schoolId: HE_SCHOOL, username: 'v13_he_admin', fullName: 'HE Admin', role: 'Administrator', status: 'Active' },
      { id: 'v13-he-lect', schoolId: HE_SCHOOL, username: 'v13_he_lect', fullName: 'Dr. Lecturer', role: 'Lecturer', status: 'Active' },
      { id: 'v13-he-stu', schoolId: HE_SCHOOL, username: 'v13_he_stu', fullName: 'HE Student', role: 'Student', status: 'Active', matchedStudentId: 'v13-stu-he-1' },
    ];
    dbSeed.users = (dbSeed.users || []).filter((u: any) => !String(u.id || '').startsWith('v13-'));
    for (const u of seedUsers) {
      dbSeed.users.push({ email: `${u.username}@test.ug`, passwordHash: 'hash', createdAt: now, updatedAt: now, ...u } as any);
    }

    dbSeed.students = (dbSeed.students || []).filter((s: any) => !String(s.id || '').startsWith('v13-'));
    dbSeed.students.push(
      {
        id: 'v13-stu-pri-1',
        studentId: 'STU-V13-P1',
        admissionNumber: 'PRI13-001',
        schoolId: PRI_SCHOOL,
        firstName: 'Namukasa',
        lastName: 'Chloe',
        fullName: 'Namukasa Chloe',
        classGrade: 'Primary 7',
        stream: 'A',
        guardianUserId: 'v13-pri-parent',
        guardianPhone: '+256701300111',
        status: 'Active',
        createdAt: now,
      } as any,
      {
        id: 'v13-stu-pri-2',
        studentId: 'STU-V13-P2',
        admissionNumber: 'PRI13-002',
        schoolId: PRI_SCHOOL,
        firstName: 'Kizza',
        lastName: 'Noah',
        fullName: 'Kizza Noah',
        classGrade: 'Baby Class',
        stream: 'B',
        status: 'Active',
        createdAt: now,
      } as any,
      {
        id: 'v13-stu-sec-1',
        studentId: 'STU-V13-S1',
        admissionNumber: 'SEC13-001',
        schoolId: SEC_SCHOOL,
        firstName: 'Okello',
        lastName: 'Brian',
        fullName: 'Okello Brian',
        classGrade: 'Senior 3',
        stream: 'North',
        userId: 'v13-sec-student',
        status: 'Active',
        createdAt: now,
      } as any,
      {
        id: 'v13-stu-he-1',
        studentId: 'STU-V13-HE1',
        admissionNumber: 'HE13-001',
        schoolId: HE_SCHOOL,
        firstName: 'Tendo',
        lastName: 'Miriam',
        fullName: 'Tendo Miriam',
        classGrade: 'Year 2 - Semester 1',
        programmeName: 'Diploma in Electrical Engineering',
        userId: 'v13-he-stu',
        status: 'Active',
        createdAt: now,
      } as any
    );

    dbSeed.institutionalRulesConfig = (dbSeed.institutionalRulesConfig || []).filter((r: any) => !String(r.schoolId || '').startsWith('temp-v13-'));
    dbSeed.institutionalRulesConfig.push(
      {
        id: 'rules-v13-pri',
        schoolId: PRI_SCHOOL,
        educationSector: 'PRIMARY',
        institutionSubType: 'NURSERY_PRIMARY',
        passMarkPercent: 40,
      } as any,
      {
        id: 'rules-v13-he',
        schoolId: HE_SCHOOL,
        educationSector: 'HIGHER_EDUCATION',
        requireFeeClearanceForExams: true,
        requireFeeClearanceForTranscripts: true,
        creditUnitLabel: 'CU',
        passMarkPercent: 50,
      } as any
    );

    dbSeed.studentFeeAccounts = (dbSeed.studentFeeAccounts || []).filter((f: any) => !String(f.studentId || '').startsWith('v13-'));
    dbSeed.studentFeeAccounts.push({
      id: 'fee-v13-he-1',
      schoolId: HE_SCHOOL,
      studentId: 'v13-stu-he-1',
      feePerCreditUGX: 150000,
      sponsorName: 'Mastercard Foundation Scholars',
      bursaryDiscountUGX: 450000,
      totalPaidUGX: 200000,
      totalBilledUGX: 900000,
      outstandingBalanceUGX: 250000,
    } as any);

    dbSeed.courseRegistrations = (dbSeed.courseRegistrations || []).filter((c: any) => !String(c.studentId || '').startsWith('v13-'));
    dbSeed.courseRegistrations.push(
      { id: 'creg-v13-1', schoolId: HE_SCHOOL, studentId: 'v13-stu-he-1', courseCode: 'DEE201', courseTitle: 'Power Systems I', creditUnits: 3, score: 88, status: 'Completed' } as any,
      { id: 'creg-v13-2', schoolId: HE_SCHOOL, studentId: 'v13-stu-he-1', courseCode: 'DEE202', courseTitle: 'Workshop Practice II', creditUnits: 3, score: 42, status: 'Retake Required' } as any
    );

    dbSeed.settings = { ...(dbSeed.settings || {}), allowRuleSelfApproval: false };
    writeServerDB(dbSeed);

    const tokPriAdmin = generateJWT({ id: 'v13-pri-admin', username: 'v13_pri_admin', role: 'Administrator', fullName: 'Pri Admin', schoolId: PRI_SCHOOL });
    const tokPriTeacher = generateJWT({ id: 'v13-pri-teacher', username: 'v13_pri_teacher', role: 'Teacher', fullName: 'Pri Teacher', schoolId: PRI_SCHOOL });
    const tokPriParent = generateJWT({ id: 'v13-pri-parent', username: 'v13_pri_parent', role: 'Parent', fullName: 'Pri Parent', schoolId: PRI_SCHOOL });
    const tokSecAdmin = generateJWT({ id: 'v13-sec-admin', username: 'v13_sec_admin', role: 'Administrator', fullName: 'Sec Admin', schoolId: SEC_SCHOOL });
    const tokSecHead = generateJWT({ id: 'v13-sec-head', username: 'v13_sec_head', role: 'Headteacher', fullName: 'Sec Headteacher', schoolId: SEC_SCHOOL });
    const tokSecWarden = generateJWT({ id: 'v13-sec-warden', username: 'v13_sec_warden', role: 'Warden', fullName: 'Sec Warden', schoolId: SEC_SCHOOL });
    const tokSecStu = generateJWT({ id: 'v13-sec-student', username: 'v13_sec_student', role: 'Student', fullName: 'Sec Student', schoolId: SEC_SCHOOL });
    const tokHeAdmin = generateJWT({ id: 'v13-he-admin', username: 'v13_he_admin', role: 'Administrator', fullName: 'HE Admin', schoolId: HE_SCHOOL });
    const tokHeStu = generateJWT({ id: 'v13-he-stu', username: 'v13_he_stu', role: 'Student', fullName: 'HE Student', schoolId: HE_SCHOOL });

    // =========================================================================
    // 1. AI ROUTE SECURITY & LIVE TENANT GROUNDING
    // =========================================================================
    const aiUnauth = await apiReq(baseUrl, 'POST', '/api/ai/query', undefined, { prompt: 'Summarize learners' });
    const aiPriAdmin = await apiReq(baseUrl, 'POST', '/api/ai/query', tokPriAdmin, { prompt: 'Give enrollment and fee telemetry' });
    const aiParent = await apiReq(baseUrl, 'POST', '/api/ai/query', tokPriParent, { prompt: 'Show my child summary' });

    assert(
      aiUnauth.status === 401 &&
        aiPriAdmin.status === 200 &&
        aiPriAdmin.data?.requiresHumanReview === true &&
        aiPriAdmin.data?.dataSourcesCited?.[0]?.count === 2 &&
        !String(aiPriAdmin.data?.text || '').includes('1,240') &&
        aiParent.status === 200 &&
        aiParent.data?.requiresHumanReview === true &&
        aiParent.data?.dataSourcesCited?.[0]?.count === 1,
      'AI Intelligence Hardening',
      'V13-AI-01',
      'Auth Guard, Live Tenant Telemetry & Parent Self-Scoping with Human Review Flag',
      `Unauth=${aiUnauth.status}, AdminCount=${aiPriAdmin.data?.dataSourcesCited?.[0]?.count}, AdminHR=${aiPriAdmin.data?.requiresHumanReview}, ParentCount=${aiParent.data?.dataSourcesCited?.[0]?.count}`
    );

    // =========================================================================
    // 2. OFFLINE SYNC RBAC, CROSS-TENANT REJECTION & DUPLICATE PREVENTION
    // =========================================================================
    const syncCrossTenant = await apiReq(baseUrl, 'POST', '/api/sync/push', tokPriAdmin, {
      items: [{ entity: 'student', action: 'CREATE', payload: { id: 'sync-x-1', schoolId: SEC_SCHOOL, fullName: 'Intruder' } }],
    });
    const syncStuPush = await apiReq(baseUrl, 'POST', '/api/sync/push', tokSecStu, {
      items: [{ entity: 'student', action: 'CREATE', payload: { id: 'sync-stu-attempt', fullName: 'Self Elevated' } }],
    });
    const syncValidPush = await apiReq(baseUrl, 'POST', '/api/sync/push', tokPriAdmin, {
      items: [
        {
          entity: 'student',
          action: 'CREATE',
          payload: { id: 'v13-sync-stu-dup', schoolId: PRI_SCHOOL, admissionNumber: 'SYNC-V13-001', fullName: 'Synced Pupil' },
        },
        {
          entity: 'student',
          action: 'CREATE',
          payload: { id: 'v13-sync-stu-dup-2', schoolId: PRI_SCHOOL, admissionNumber: 'SYNC-V13-001', fullName: 'Duplicate Pupil' },
        },
      ],
    });
    const syncParentPull = await apiReq(baseUrl, 'GET', '/api/sync/pull', tokPriParent);

    assert(
      syncCrossTenant.status === 403 &&
        syncStuPush.status === 403 &&
        syncValidPush.status === 200 &&
        syncValidPush.data?.processedCount === 1 &&
        syncValidPush.data?.skippedDuplicates === 1 &&
        syncParentPull.status === 200 &&
        (syncParentPull.data?.students || []).length === 1 &&
        (syncParentPull.data?.students || [])[0]?.id === 'v13-stu-pri-1',
      'Offline Sync Security',
      'V13-SYNC-01',
      'Cross-Tenant 403, Student Mutation Block, Offline Duplicate Prevention & Parent Pull Scoping',
      `XTenant=${syncCrossTenant.status}, StuPush=${syncStuPush.status}, Processed=${syncValidPush.data?.processedCount}, Skipped=${syncValidPush.data?.skippedDuplicates}, PullStudents=${(syncParentPull.data?.students || []).length}`
    );

    // =========================================================================
    // 3. SCHOOLSOUL RULES SEPARATION OF DUTIES + CONFIGURABLE OVERRIDE
    // =========================================================================
    const ruleCreate = await apiReq(baseUrl, 'POST', '/api/regulations', tokSecAdmin, {
      code: 'SEC-V13-SOD',
      title: 'Evening Prep Silence Protocol',
      category: 'Conduct & Welfare',
      content: 'All learners observe silent prep from 7:00 PM to 9:30 PM.',
      sectorScope: 'SECONDARY',
      status: 'Pending Approval',
    });
    const ruleId = ruleCreate.data?.regulation?.id;
    const selfApproveBlocked = await apiReq(baseUrl, 'POST', `/api/regulations/${ruleId}/approve`, tokSecAdmin, {});
    const secondOfficerApprove = await apiReq(baseUrl, 'POST', `/api/regulations/${ruleId}/approve`, tokSecHead, {});

    // Enable institutional toggle allowRuleSelfApproval=true & verify self-approval permitted when explicitly configured
    const cfgEnableSelf = await apiReq(baseUrl, 'PUT', '/api/sector/config', tokSecAdmin, {
      educationSector: 'SECONDARY',
      supportedSectors: ['PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION'],
      allowRuleSelfApproval: true,
    });
    const ruleCreate2 = await apiReq(baseUrl, 'POST', '/api/regulations', tokSecAdmin, {
      code: 'SEC-V13-SELF',
      title: 'Emergency Gate Procedure',
      category: 'Safeguarding',
      content: 'Visitors log ID at main security desk.',
      sectorScope: 'SECONDARY',
      status: 'Pending Approval',
    });
    const selfApproveAllowed = await apiReq(
      baseUrl,
      'POST',
      `/api/regulations/${ruleCreate2.data?.regulation?.id}/approve`,
      tokSecAdmin,
      {}
    );
    await apiReq(baseUrl, 'PUT', '/api/sector/config', tokSecAdmin, {
      educationSector: 'SECONDARY',
      supportedSectors: ['PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION'],
      allowRuleSelfApproval: false,
    });

    assert(
      ruleCreate.status === 201 &&
        selfApproveBlocked.status === 403 &&
        selfApproveBlocked.data?.code === 'SELF_APPROVAL_BLOCKED' &&
        secondOfficerApprove.status === 200 &&
        secondOfficerApprove.data?.regulation?.status === 'Published' &&
        cfgEnableSelf.status === 200 &&
        (cfgEnableSelf.data?.supportedSectors || []).length >= 1 &&
        selfApproveAllowed.status === 200 &&
        selfApproveAllowed.data?.regulation?.status === 'Published',
      'SchoolSoul Rules Governance',
      'V13-RULES-SOD',
      'Non-Self-Approval Blocked (403) by Default, Second Approver Succeeds, Toggleable via allowRuleSelfApproval',
      `Blocked=${selfApproveBlocked.status}/${selfApproveBlocked.data?.code}, SecondApp=${secondOfficerApprove.status}, ToggleAllowed=${selfApproveAllowed.status}`
    );

    // =========================================================================
    // 4. SECTOR 1 (PRIMARY): GUARDIAN PICKUPS, SICK-BAY & NURSERY COMPETENCIES
    // =========================================================================
    const pk1 = await apiReq(baseUrl, 'POST', '/api/attendance/guardian-pickups', tokPriTeacher, {
      studentId: 'v13-stu-pri-1',
      guardianName: 'Mrs. Sarah Namukasa',
      guardianPhone: '+256701300111',
      relationship: 'Mother',
      verificationMethod: 'National ID Verified',
    });
    const pk2 = await apiReq(baseUrl, 'POST', '/api/attendance/guardian-pickups', tokPriTeacher, {
      studentId: 'v13-stu-pri-2',
      guardianName: 'Mr. Paul Kizza',
      relationship: 'Father',
    });
    const pkParent = await apiReq(baseUrl, 'GET', '/api/attendance/guardian-pickups', tokPriParent);

    const sb1 = await apiReq(baseUrl, 'POST', '/api/attendance/sick-bay', tokPriTeacher, {
      studentId: 'v13-stu-pri-1',
      symptoms: 'Mild fever and headache',
      temperatureCelsius: '37.9',
      guardianNotified: true,
    });
    const sbClear = await apiReq(baseUrl, 'PUT', `/api/attendance/sick-bay/${sb1.data?.visit?.id}`, tokPriTeacher, {
      clearanceStatus: 'Cleared to Class',
    });

    const nc1 = await apiReq(baseUrl, 'POST', '/api/academics/nursery-competencies', tokPriTeacher, {
      studentId: 'v13-stu-pri-1',
      languageLiteracy: 'Exceeding',
      numeracyDiscovery: 'Proficient',
      pleReadinessStatus: 'P.7 Ready',
      teacherObservation: 'Strong composition and numeracy mastery.',
    });
    await apiReq(baseUrl, 'POST', '/api/academics/nursery-competencies', tokPriTeacher, {
      studentId: 'v13-stu-pri-2',
      languageLiteracy: 'Developing',
      numeracyDiscovery: 'Developing',
      pleReadinessStatus: 'Not Applicable',
    });
    const ncParent = await apiReq(baseUrl, 'GET', '/api/academics/nursery-competencies', tokPriParent);

    assert(
      pk1.status === 201 &&
        pk2.status === 201 &&
        pkParent.status === 200 &&
        (pkParent.data?.pickups || []).length === 1 &&
        sb1.status === 201 &&
        sbClear.status === 200 &&
        sbClear.data?.visit?.clearanceStatus === 'Cleared to Class' &&
        nc1.status === 201 &&
        ncParent.status === 200 &&
        (ncParent.data?.records || []).length === 1 &&
        (ncParent.data?.records || [])[0]?.studentId === 'v13-stu-pri-1',
      'Primary Sector Operations',
      'V13-PRI-01',
      'Guardian Pickup Verification, Sick-Bay Visit & Clearance, Nursery Competencies & Parent Isolation',
      `PickupsParent=${(pkParent.data?.pickups || []).length}, SickClear=${sbClear.data?.visit?.clearanceStatus}, CompetenciesParent=${(ncParent.data?.records || []).length}`
    );

    // =========================================================================
    // 5. SECTOR 2 (SECONDARY): DORMITORIES, BED ALLOCATION & EXEAT DUAL CONTROL
    // =========================================================================
    const dormRes = await apiReq(baseUrl, 'POST', '/api/academics/boarding/dormitories', tokSecWarden, {
      name: 'Nile Wing House',
      gender: 'Boys',
      levelScope: 'O_LEVEL',
      capacity: 40,
    });
    const dormId = dormRes.data?.dormitory?.id;
    const allocRes = await apiReq(baseUrl, 'POST', '/api/academics/boarding/allocate', tokSecWarden, {
      dormitoryId: dormId,
      studentId: 'v13-stu-sec-1',
      bedNumber: 'NW-12B',
    });
    const exeatReq = await apiReq(baseUrl, 'POST', '/api/academics/boarding/exeat', tokSecWarden, {
      studentId: 'v13-stu-sec-1',
      reason: 'Scheduled Dental Review',
      destination: 'Kampala Dental Clinic',
      escortGuardian: 'Mr. David Okello',
    });
    const exeatId = exeatReq.data?.pass?.id;
    const exeatSelfBlocked = await apiReq(baseUrl, 'PUT', `/api/academics/boarding/exeat/${exeatId}/review`, tokSecWarden, {
      status: 'Approved',
    });
    const exeatSecondApproved = await apiReq(baseUrl, 'PUT', `/api/academics/boarding/exeat/${exeatId}/review`, tokSecHead, {
      status: 'Approved',
      reviewNote: 'Parent ID verified at bursar gate.',
    });

    const dbCheckSec = readServerDB();
    const secStuAfter = (dbCheckSec.students || []).find((s: any) => s.id === 'v13-stu-sec-1') as any;

    assert(
      dormRes.status === 201 &&
        allocRes.status === 201 &&
        secStuAfter?.residenceType === 'Boarding' &&
        secStuAfter?.houseOrDorm === 'Nile Wing House' &&
        secStuAfter?.bedNumber === 'NW-12B' &&
        exeatReq.status === 201 &&
        exeatSelfBlocked.status === 403 &&
        exeatSecondApproved.status === 200 &&
        exeatSecondApproved.data?.pass?.status === 'Approved',
      'Secondary Boarding Operations',
      'V13-SEC-01',
      'Dormitory Creation, Bed Allocation Passport Sync & Exeat Dual-Control Approval',
      `Dorm=${dormRes.status}, Alloc=${allocRes.status}/${secStuAfter?.bedNumber}, ExeatSelf=${exeatSelfBlocked.status}, ExeatHead=${exeatSecondApproved.status}`
    );

    // =========================================================================
    // 6. SECTOR 3 (HIGHER ED & TVET): INTAKES, TVET ASSETS, LOGBOOKS & FEES
    // =========================================================================
    const admMay = await apiReq(baseUrl, 'POST', '/api/admissions', tokHeAdmin, {
      applicantFirstName: 'Amina',
      applicantLastName: 'Nanteza',
      appliedGrade: 'Year 1 - Semester 1',
      programmeName: 'National Diploma in Civil Engineering',
      academicIntake: 'May',
    });
    await apiReq(baseUrl, 'POST', '/api/admissions', tokHeAdmin, {
      applicantFirstName: 'Peter',
      applicantLastName: 'Ssemakula',
      appliedGrade: 'Year 1 - Semester 1',
      programmeName: 'BSc Computer Science',
      academicIntake: 'September',
    });
    const filterMay = await apiReq(baseUrl, 'GET', '/api/admissions?intake=May', tokHeAdmin);
    const enrollMay = await apiReq(baseUrl, 'POST', `/api/admissions/${admMay.data?.application?.id}/enroll`, tokHeAdmin, {
      programmeName: 'National Diploma in Civil Engineering',
    });

    const tvetGood = await apiReq(baseUrl, 'POST', '/api/higher-ed/tvet-assets', tokHeAdmin, {
      workshopName: 'Electrical Lab 1',
      assetCode: 'EL-MM-01',
      itemName: 'Fluke Digital Multimeter',
      assetType: 'Equipment',
      totalQuantity: 5,
      condition: 'Good',
    });
    const tvetBroken = await apiReq(baseUrl, 'POST', '/api/higher-ed/tvet-assets', tokHeAdmin, {
      workshopName: 'Electrical Lab 1',
      assetCode: 'EL-OS-99',
      itemName: 'Faulty Oscilloscope',
      assetType: 'Equipment',
      totalQuantity: 1,
      condition: 'Out of Service',
    });
    const checkoutBroken = await apiReq(baseUrl, 'POST', `/api/higher-ed/tvet-assets/${tvetBroken.data?.asset?.id}/checkout`, tokHeAdmin, {
      borrowerName: 'Tendo Miriam',
      quantity: 1,
      action: 'Checked Out',
    });
    const checkoutOk = await apiReq(baseUrl, 'POST', `/api/higher-ed/tvet-assets/${tvetGood.data?.asset?.id}/checkout`, tokHeAdmin, {
      borrowerName: 'Tendo Miriam',
      quantity: 2,
      action: 'Checked Out',
    });
    const returnOk = await apiReq(baseUrl, 'POST', `/api/higher-ed/tvet-assets/${tvetGood.data?.asset?.id}/checkout`, tokHeAdmin, {
      borrowerName: 'Tendo Miriam',
      quantity: 2,
      action: 'Returned',
    });

    const internCreate = await apiReq(baseUrl, 'POST', '/api/higher-ed/internships', tokHeAdmin, {
      studentId: 'v13-stu-he-1',
      hostOrganization: 'Umeme Engineering Depot',
      industrySupervisor: 'Eng. Kato',
    });
    const internId = internCreate.data?.internship?.id;
    const logbookRes = await apiReq(baseUrl, 'POST', `/api/higher-ed/internships/${internId}/logbook`, tokHeStu, {
      weekLabel: 'Week 1',
      activitiesCompleted: 'Tested 3-phase transformer relays and logged safety parameters.',
      hoursLogged: 40,
    });
    const internReview = await apiReq(baseUrl, 'PUT', `/api/higher-ed/internships/${internId}/review`, tokHeAdmin, {
      assessmentScore: 88,
      competencyOutcome: 'Distinction',
      supervisorRemarks: 'Excellent diagnostic precision.',
    });

    const standingRoster = await apiReq(baseUrl, 'GET', '/api/higher-ed/academic-standing-roster', tokHeAdmin);
    const finStanding = await apiReq(baseUrl, 'GET', '/api/higher-ed/students/v13-stu-he-1/financial-standing', tokHeAdmin);

    assert(
      admMay.status === 200 &&
        (filterMay.data?.admissions || []).every((a: any) => a.academicIntake === 'May') &&
        enrollMay.status === 200 &&
        enrollMay.data?.student?.academicIntake === 'May' &&
        checkoutBroken.status === 400 &&
        checkoutOk.status === 201 &&
        checkoutOk.data?.asset?.availableQuantity === 3 &&
        returnOk.status === 201 &&
        returnOk.data?.asset?.availableQuantity === 5 &&
        logbookRes.status === 201 &&
        internReview.status === 200 &&
        internReview.data?.internship?.assessmentScore === 88 &&
        standingRoster.status === 200 &&
        standingRoster.data?.summary?.retakePendingCount >= 1 &&
        finStanding.status === 200 &&
        finStanding.data?.registeredCredits === 6 &&
        finStanding.data?.examFeeHoldActive === true &&
        finStanding.data?.transcriptFeeHoldActive === true,
      'Higher Ed & TVET Operations',
      'V13-HE-01',
      'Multi-Intake Admissions, TVET Tool Checkout/Safety Guard, Logbook Review, Standing Roster & Credit Tuition Hold',
      `MayEnroll=${enrollMay.data?.student?.academicIntake}, BrokenBlk=${checkoutBroken.status}, ToolQty=${checkoutOk.data?.asset?.availableQuantity}->${returnOk.data?.asset?.availableQuantity}, Score=${internReview.data?.internship?.assessmentScore}, Credits=${finStanding.data?.registeredCredits}`
    );

    // =========================================================================
    // 7. MOTHER SYSTEM: MULTI-CAMPUS, SPONSORSHIP 200[], & V13 MIGRATION ROLLBACK
    // =========================================================================
    const multiCampus = await apiReq(baseUrl, 'GET', '/api/workspace/multi-campus', tokSecAdmin);
    const sponsorSafe = await apiReq(baseUrl, 'GET', '/api/sponsorship/matching/non-existent-student-v13', tokSecAdmin);
    const dashRes = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokSecAdmin);

    const dbMig = readServerDB();
    const stuCountBefore = (dbMig.students || []).length;
    const migApplied = runV13AdditiveMigrations(dbMig);
    const migRolled = rollbackV13AdditiveMigration(dbMig);
    const migReapplied = runV13AdditiveMigrations(dbMig);
    const stuCountAfter = (dbMig.students || []).length;

    assert(
      multiCampus.status === 200 &&
        Array.isArray(multiCampus.data?.campuses) &&
        Array.isArray(multiCampus.data?.supportedSectors) &&
        sponsorSafe.status === 200 &&
        Array.isArray(sponsorSafe.data) &&
        dashRes.status === 200 &&
        Boolean(dashRes.data?.sectorInsights) &&
        migRolled.success === true &&
        migReapplied.version === V13_ADDITIVE_VERSION &&
        stuCountAfter === stuCountBefore &&
        (migApplied.version === V13_ADDITIVE_VERSION),
      'Mother System & Migration',
      'V13-SYS-01',
      'Multi-Campus Overview, Sponsorship Non-404 Fix, Sector Insights & Reversible V13 Additive Migration',
      `MultiCampus=${multiCampus.status}, Sponsor200=${sponsorSafe.status}, Rollback=${migRolled.success}, Reapply=${migReapplied.migrated}, DataPreserved=${stuCountAfter === stuCountBefore}`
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
