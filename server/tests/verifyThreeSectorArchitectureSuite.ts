import http from 'http';
import fs from 'fs';
import path from 'path';
import express from 'express';
import { readServerDB, writeServerDB, initServerDatabase } from '../db/store';
import { authenticateJWT, generateJWT } from '../middleware/authMiddleware';
import { sectorRouter, rulesEngineRouter } from '../routes/sectorRules';
import { higherEdRouter } from '../routes/higherEd';
import { regulationsRouter } from '../routes/regulations';
import admissionsRouter from '../routes/admissions';
import studentsRouter from '../routes/students';
import { academicsRouter } from '../routes/academics';
import attendanceRouter from '../routes/attendance';
import { financeRouter } from '../routes/finance';
import settingsRouter from '../routes/settings';
import { workspaceRouter } from '../routes/workspace';
import { computeSectorGrade } from '../../src/services/sectorConfig';

export interface ThreeSectorSuiteResult {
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

export async function runThreeSectorArchitectureSuite(): Promise<ThreeSectorSuiteResult[]> {
  const results: ThreeSectorSuiteResult[] = [];
  const assert = (cond: boolean, category: string, id: string, name: string, details: string) => {
    results.push({ category, id, name, status: cond ? 'PASS' : 'FAIL', details });
  };

  console.log('\n================================================================');
  console.log('🏛️ RUNNING 31-STEP THREE-SECTOR ARCHITECTURE E2E ACCEPTANCE SUITE');
  console.log('================================================================\n');

  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const preTestRaw = fs.existsSync(dbPath) ? fs.readFileSync(dbPath, 'utf-8') : null;
  let server: http.Server | null = null;

  try {
    await initServerDatabase();

    const app = express();
    app.use(express.json({ limit: '10mb' }));
    app.use(authenticateJWT);
    app.use('/api/sector', sectorRouter);
    app.use('/api/rules-engine', rulesEngineRouter);
    app.use('/api/higher-ed', higherEdRouter);
    app.use('/api/regulations', regulationsRouter);
    app.use('/api/admissions', admissionsRouter);
    app.use('/api/students', studentsRouter);
    app.use('/api/academics', academicsRouter);
    app.use('/api/attendance', attendanceRouter);
    app.use('/api/finance', financeRouter);
    app.use('/api/settings', settingsRouter);
    app.use('/api/workspace', workspaceRouter);

    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // Isolated temporary institution IDs so real school-ug-001 records remain untouched
    const PRIMARY_SCHOOL = 'temp-inst-primary-31';
    const SECONDARY_SCHOOL = 'temp-inst-secondary-31';
    const HE_SCHOOL = 'temp-inst-highered-31';
    const now = new Date().toISOString();

    const dbSeed = readServerDB();
    const seedUsers = [
      { id: '3s-pri-admin', schoolId: PRIMARY_SCHOOL, username: '3s_pri_admin', fullName: 'Primary Headteacher', role: 'Administrator', status: 'Active' },
      { id: '3s-pri-teacher', schoolId: PRIMARY_SCHOOL, username: '3s_pri_teacher', fullName: 'Primary Teacher', role: 'Teacher', status: 'Active' },
      { id: '3s-pri-parent', schoolId: PRIMARY_SCHOOL, username: '3s_pri_parent', fullName: 'Mama Kato Primary', role: 'Parent', status: 'Active', phone: '+256701111111' },

      { id: '3s-sec-admin', schoolId: SECONDARY_SCHOOL, username: '3s_sec_admin', fullName: 'Secondary Headteacher', role: 'Administrator', status: 'Active' },
      { id: '3s-sec-bursar', schoolId: SECONDARY_SCHOOL, username: '3s_sec_bursar', fullName: 'Secondary Bursar', role: 'Bursar', status: 'Active' },
      { id: '3s-sec-parent', schoolId: SECONDARY_SCHOOL, username: '3s_sec_parent', fullName: 'Parent Secondary', role: 'Parent', status: 'Active', phone: '+256702222222' },

      { id: '3s-he-admin', schoolId: HE_SCHOOL, username: '3s_he_admin', fullName: 'University Vice Chancellor', role: 'Administrator', status: 'Active' },
      { id: '3s-he-reg', schoolId: HE_SCHOOL, username: '3s_he_reg', fullName: 'University Registrar', role: 'Academic Registrar', status: 'Active' },
      { id: '3s-he-student', schoolId: HE_SCHOOL, username: '3s_he_student', fullName: 'Sarah Namukasa Uni', role: 'Student', status: 'Active', matchedStudentId: '' },
    ];
    dbSeed.users = (dbSeed.users || []).filter((u: any) => !String(u.id || '').startsWith('3s-'));
    for (const u of seedUsers) {
      dbSeed.users.push({ email: `${u.username}@test.ug`, passwordHash: 'hash', createdAt: now, updatedAt: now, ...u } as any);
    }
    writeServerDB(dbSeed);

    const tokPriAdmin = generateJWT({ id: '3s-pri-admin', username: '3s_pri_admin', role: 'Administrator', schoolId: PRIMARY_SCHOOL, fullName: 'Primary Headteacher' });
    const tokPriTeacher = generateJWT({ id: '3s-pri-teacher', username: '3s_pri_teacher', role: 'Teacher', schoolId: PRIMARY_SCHOOL, fullName: 'Primary Teacher' });
    const tokPriParent = generateJWT({ id: '3s-pri-parent', username: '3s_pri_parent', role: 'Parent', schoolId: PRIMARY_SCHOOL, fullName: 'Mama Kato Primary' });

    const tokSecAdmin = generateJWT({ id: '3s-sec-admin', username: '3s_sec_admin', role: 'Administrator', schoolId: SECONDARY_SCHOOL, fullName: 'Secondary Headteacher' });
    const tokSecBursar = generateJWT({ id: '3s-sec-bursar', username: '3s_sec_bursar', role: 'Bursar', schoolId: SECONDARY_SCHOOL, fullName: 'Secondary Bursar' });
    const tokSecParent = generateJWT({ id: '3s-sec-parent', username: '3s_sec_parent', role: 'Parent', schoolId: SECONDARY_SCHOOL, fullName: 'Parent Secondary' });

    const tokHeAdmin = generateJWT({ id: '3s-he-admin', username: '3s_he_admin', role: 'Administrator', schoolId: HE_SCHOOL, fullName: 'University Vice Chancellor' });
    const tokHeReg = generateJWT({ id: '3s-he-reg', username: '3s_he_reg', role: 'Academic Registrar', schoolId: HE_SCHOOL, fullName: 'University Registrar' });
    const tokHeStudent = generateJWT({ id: '3s-he-student', username: '3s_he_student', role: 'Student', schoolId: HE_SCHOOL, fullName: 'Sarah Namukasa Uni' });

    // =========================================================================
    // SECTOR 1: PRIMARY SCHOOL MANAGEMENT SYSTEM (TESTS 1 - 10)
    // =========================================================================
    // 1. Primary config & dashboard
    const pCfg = await apiReq(baseUrl, 'PUT', '/api/sector/config', tokPriAdmin, {
      educationSector: 'PRIMARY',
      institutionSubType: 'NURSERY_PRIMARY',
      supportedSectors: ['PRIMARY'],
      academicPeriodSystem: 'TERMS',
      gradingModel: 'PRIMARY_COMPETENCY_AND_PLE',
      enableALevelCombinations: false,
    });
    const pDash = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokPriAdmin);
    assert(
      pCfg.status === 200 &&
        pDash.status === 200 &&
        pDash.data?.sectorConfig?.sector === 'PRIMARY' &&
        pDash.data?.sectorInsights?.sector === 'PRIMARY' &&
        !pDash.data?.permittedCoreOperations?.some((op: any) => op.id === 'a-level-combinations'),
      'Primary Sector (1-10)',
      '3S-PRI-01',
      'Primary Institution Sector Config & Dedicated Dashboard Insights',
      `Sector=${pDash.data?.sectorConfig?.sector}, Insights=${pDash.data?.sectorInsights?.sector}`
    );

    // 2. Nursery & Primary classes
    const pClsBaby = await apiReq(baseUrl, 'POST', '/api/academics/classes', tokPriAdmin, {
      className: 'Baby Class',
      classCode: 'NUR-BABY',
      level: 'Nursery',
      curriculumType: 'Primary Thematic',
      streams: ['Sunflower'],
    });
    const pClsP7 = await apiReq(baseUrl, 'POST', '/api/academics/classes', tokPriAdmin, {
      className: 'Primary 7',
      classCode: 'P7',
      level: 'Primary',
      curriculumType: 'Primary Thematic',
      streams: ['Alpha'],
    });
    const pClsList = await apiReq(baseUrl, 'GET', '/api/academics/classes', tokPriAdmin);
    assert(
      pClsBaby.status === 201 &&
        pClsP7.status === 201 &&
        (pClsList.data?.classes || []).length === 2,
      'Primary Sector (1-10)',
      '3S-PRI-02',
      'Nursery & Primary Class Structure Creation',
      `ClassesCount=${(pClsList.data?.classes || []).length}`
    );

    // 3. Enroll pupils & guardian
    const pPupil1 = await apiReq(baseUrl, 'POST', '/api/students', tokPriAdmin, {
      firstName: 'Kato',
      lastName: 'Isaac',
      classGrade: 'Primary 7',
      stream: 'Alpha',
      dateOfBirth: '2014-05-10',
      gender: 'Male',
      guardianName: 'Mama Kato Primary',
      guardianPhone: '+256701111111',
    });
    const pPupil2 = await apiReq(baseUrl, 'POST', '/api/students', tokPriAdmin, {
      firstName: 'Namono',
      lastName: 'Joy',
      classGrade: 'Baby Class',
      stream: 'Sunflower',
      dateOfBirth: '2022-03-11',
      gender: 'Female',
    });
    const pGuard = await apiReq(baseUrl, 'POST', '/api/students/guardians', tokPriAdmin, {
      fullName: 'Mama Kato Primary',
      phoneNumber: '+256701111111',
      relationship: 'Mother',
      studentIds: [pPupil1.data?.student?.id],
      isPrimaryContact: true,
    });
    assert(
      pPupil1.status === 201 && pPupil2.status === 201 && pGuard.status === 201,
      'Primary Sector (1-10)',
      '3S-PRI-03',
      'Nursery & Primary Pupil Enrolment + Guardian Linking',
      `Pupil1=${pPupil1.data?.student?.id}, Pupil2=${pPupil2.data?.student?.id}`
    );

    // 4. Primary Learning Areas / Subjects
    const pSubj = await apiReq(baseUrl, 'POST', '/api/academics/subjects', tokPriAdmin, {
      subjectCode: 'LIT101',
      subjectName: 'Literacy I & English',
      department: 'Lower & Upper Primary',
      classification: 'Core',
      curriculumType: 'Primary Thematic',
      educationLevel: 'Primary',
      classIds: [pClsP7.data?.classItem?.id],
    });
    const pSubjEnrol = await apiReq(baseUrl, 'POST', `/api/academics/subjects/${pSubj.data?.subject?.id}/enrolments`, tokPriAdmin, {
      studentIds: [pPupil1.data?.student?.id],
    });
    assert(
      pSubj.status === 201 && pSubjEnrol.status === 201,
      'Primary Sector (1-10)',
      '3S-PRI-04',
      'Primary Learning Area Creation & Pupil Enrolment',
      `Subject=${pSubj.data?.subject?.subjectCode}`
    );

    // 5. Primary Assessment & PLE grading
    const pMs = await apiReq(baseUrl, 'POST', '/api/academics/mark-sheets', tokPriAdmin, {
      classGrade: 'Primary 7',
      stream: 'ALL',
      subjectId: pSubj.data?.subject?.id,
      examTitle: 'Term 1 PLE Mock',
      term: 'Term 1',
      academicYear: '2026',
      maxScore: 100,
    });
    const pScores = await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${pMs.data?.markSheet?.id}/scores`, tokPriAdmin, {
      entries: [{ studentId: pPupil1.data?.student?.id, score: 88, comment: 'Excellent literacy competency' }],
    });
    const pSubmit = await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${pMs.data?.markSheet?.id}/submit`, tokPriAdmin, {});
    const pPleGrade = computeSectorGrade(88, 100, 'PRIMARY_COMPETENCY_AND_PLE', 50);
    assert(
      (pMs.status === 200 || pMs.status === 201) && pScores.status === 200 && pSubmit.status === 200 && pPleGrade.letterGrade === 'D1',
      'Primary Sector (1-10)',
      '3S-PRI-05',
      'Primary Continuous Competency & PLE Mark Sheet Grading',
      `Score=88, Grade=${pPleGrade.letterGrade}`
    );

    // 6. Primary Daily Roll Call & Duplicate Guard
    const todayStr = new Date().toISOString().split('T')[0];
    const pAtt1 = await apiReq(baseUrl, 'POST', '/api/attendance/students/batch', tokPriTeacher, {
      records: [
        {
          studentId: pPupil1.data?.student?.id,
          studentName: pPupil1.data?.student?.fullName,
          classGrade: 'Primary 7',
          stream: 'Alpha',
          date: todayStr,
          session: 'Morning',
          status: 'Present',
        },
      ],
    });
    const pAttDup = await apiReq(baseUrl, 'POST', '/api/attendance/students/batch', tokPriTeacher, {
      records: [
        {
          studentId: pPupil1.data?.student?.id,
          studentName: pPupil1.data?.student?.fullName,
          classGrade: 'Primary 7',
          stream: 'Alpha',
          date: todayStr,
          session: 'Morning',
          status: 'Absent',
        },
      ],
    });
    assert(
      pAtt1.status === 200 && pAttDup.status === 409,
      'Primary Sector (1-10)',
      '3S-PRI-06',
      'Primary Daily Roll Call Recording & Duplicate Guard',
      `First=${pAtt1.status}, Dup=${pAttDup.status}`
    );

    // 7. Primary Fee Structure, Pupil Fee Account & Payment Receipt
    const pFeeStruct = await apiReq(baseUrl, 'POST', '/api/finance/fee-structures', tokPriAdmin, {
      title: 'Primary Term 1 Tuition',
      classGrade: 'Primary 7',
      term: 'Term 1',
      academicYear: '2026',
      items: [{ name: 'Tuition & Lunch', amountUGX: 450000, isMandatory: true }],
    });
    const pAssignFee = await apiReq(baseUrl, 'POST', `/api/finance/accounts/${pPupil1.data?.student?.id}/assign-fee`, tokPriAdmin, {
      totalBilledUGX: 450000,
      feeStructureId: pFeeStruct.data?.feeStructure?.id,
      term: 'Term 1',
      academicYear: '2026',
    });
    const pPay = await apiReq(baseUrl, 'POST', '/api/finance/payments', tokPriAdmin, {
      studentId: pPupil1.data?.student?.id,
      amountPaidUGX: 300000,
      paymentMethod: 'Cash',
      term: 'Term 1',
      academicYear: '2026',
    });
    assert(
      pFeeStruct.status === 201 &&
        pAssignFee.status === 200 &&
        (pPay.status === 200 || pPay.status === 201) &&
        Boolean(pPay.data?.receipt?.receiptNumber),
      'Primary Sector (1-10)',
      '3S-PRI-07',
      'Primary Fee Structure, Pupil Account Billing & Receipt Generation',
      `Receipt=${pPay.data?.receipt?.receiptNumber}`
    );

    // 8. Primary Progress Report Card generation
    const pRep = await apiReq(baseUrl, 'POST', '/api/academics/report-cards/generate', tokPriAdmin, {
      classGrade: 'Primary 7',
      term: 'Term 1',
      academicYear: '2026',
    });
    assert(
      pRep.status === 200 && (pRep.data?.reportCards || []).length >= 1,
      'Primary Sector (1-10)',
      '3S-PRI-08',
      'Primary Pupil Progress Report Card Generation',
      `Generated=${(pRep.data?.reportCards || []).length}`
    );

    // 9. Primary SchoolSoul Rules lifecycle
    const pRule = await apiReq(baseUrl, 'POST', '/api/regulations', tokPriAdmin, {
      title: 'Primary Assembly & Uniform Code',
      category: 'Conduct & Welfare',
      content: 'All Nursery and P1-P7 pupils observe morning roll call at 8:00 AM.',
      audience: ['Parents', 'Students'],
      requiresAcknowledgement: true,
      sectorScope: 'PRIMARY',
      status: 'Published',
    });
    const pRuleAck = await apiReq(baseUrl, 'POST', `/api/regulations/${pRule.data?.regulation?.id}/acknowledge`, tokPriParent, {});
    assert(
      pRule.status === 201 && pRuleAck.status === 201,
      'Primary Sector (1-10)',
      '3S-PRI-09',
      'Primary SchoolSoul Rules Publication & Parent Acknowledgement',
      `Rule=${pRule.status}, Ack=${pRuleAck.status}`
    );

    // 10. Primary Parent Isolation & RBAC
    const pParOwnAcc = await apiReq(baseUrl, 'GET', `/api/finance/accounts/${pPupil1.data?.student?.id}/statement`, tokPriParent);
    const pParPeerAcc = await apiReq(baseUrl, 'GET', `/api/finance/accounts/${pPupil2.data?.student?.id}/statement`, tokPriParent);
    const pParMutateMark = await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${pMs.data?.markSheet?.id}/scores`, tokPriParent, {
      entries: [{ studentId: pPupil1.data?.student?.id, score: 99 }],
    });
    assert(
      pParOwnAcc.status === 200 && pParPeerAcc.status === 403 && pParMutateMark.status === 403,
      'Primary Sector (1-10)',
      '3S-PRI-10',
      'Primary Parent Linked-Pupil Scoping & Peer/Mark-Sheet 403 Guard',
      `Own=${pParOwnAcc.status}, Peer=${pParPeerAcc.status}, MutateMarks=${pParMutateMark.status}`
    );

    // =========================================================================
    // SECTOR 2: SECONDARY SCHOOL MANAGEMENT SYSTEM (TESTS 11 - 20)
    // =========================================================================
    // 11. O-Level vs O/A-Level separation & Secondary Dashboard
    await apiReq(baseUrl, 'PUT', '/api/sector/config', tokSecAdmin, {
      educationSector: 'SECONDARY',
      institutionSubType: 'O_LEVEL',
      supportedSectors: ['SECONDARY'],
      academicPeriodSystem: 'TERMS',
      gradingModel: 'UGANDA_UNEB_AND_CBC',
      enableALevelCombinations: false,
    });
    const sDashOLevel = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokSecAdmin);
    await apiReq(baseUrl, 'PUT', '/api/sector/config', tokSecAdmin, {
      educationSector: 'SECONDARY',
      institutionSubType: 'O_AND_A_LEVEL',
      supportedSectors: ['SECONDARY'],
      academicPeriodSystem: 'TERMS',
      gradingModel: 'UGANDA_UNEB_AND_CBC',
      enableALevelCombinations: true,
    });
    const sDashBoth = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokSecAdmin);
    assert(
      sDashOLevel.data?.campusServices?.enableALevelCombinations === false &&
        !sDashOLevel.data?.permittedCoreOperations?.some((op: any) => op.id === 'a-level-combinations') &&
        sDashBoth.data?.campusServices?.enableALevelCombinations === true &&
        sDashBoth.data?.sectorInsights?.sector === 'SECONDARY',
      'Secondary Sector (11-20)',
      '3S-SEC-11',
      'Secondary O-Level Separation vs O & A-Level Combined Mode',
      `OLevelComboEnabled=${sDashOLevel.data?.campusServices?.enableALevelCombinations}, BothComboEnabled=${sDashBoth.data?.campusServices?.enableALevelCombinations}`
    );

    // 12. O-Level & A-Level Classes
    const sClsS1 = await apiReq(baseUrl, 'POST', '/api/academics/classes', tokSecAdmin, {
      className: 'Senior 1',
      classCode: 'S1',
      level: 'Lower Secondary',
      curriculumType: 'Ugandan CBC (NCDC)',
      streams: ['East'],
    });
    const sClsS5 = await apiReq(baseUrl, 'POST', '/api/academics/classes', tokSecAdmin, {
      className: 'Senior 5',
      classCode: 'S5',
      level: 'Upper Secondary',
      curriculumType: 'Ugandan UNEB Traditional',
      streams: ['Science'],
    });
    assert(
      sClsS1.status === 201 && sClsS5.status === 201,
      'Secondary Sector (11-20)',
      '3S-SEC-12',
      'Secondary O-Level (S1) & A-Level (S5) Class Structure Creation',
      `S1=${sClsS1.status}, S5=${sClsS5.status}`
    );

    // 13. Register S1 & S5 students
    const sStu1 = await apiReq(baseUrl, 'POST', '/api/students', tokSecAdmin, {
      firstName: 'Okello',
      lastName: 'Brian',
      classGrade: 'Senior 1',
      stream: 'East',
      dateOfBirth: '2012-06-15',
      gender: 'Male',
      guardianPhone: '+256702222222',
    });
    const sStu5 = await apiReq(baseUrl, 'POST', '/api/students', tokSecAdmin, {
      firstName: 'Achieng',
      lastName: 'Fiona',
      classGrade: 'Senior 5',
      stream: 'Science',
      dateOfBirth: '2008-09-20',
      gender: 'Female',
    });
    await apiReq(baseUrl, 'POST', '/api/students/guardians', tokSecAdmin, {
      fullName: 'Parent Secondary',
      phoneNumber: '+256702222222',
      relationship: 'Father',
      studentIds: [sStu1.data?.student?.id],
      isPrimaryContact: true,
    });
    assert(
      sStu1.status === 201 && sStu5.status === 201,
      'Secondary Sector (11-20)',
      '3S-SEC-13',
      'O-Level & A-Level Student Registration with Guardian Link',
      `S1=${sStu1.data?.student?.id}, S5=${sStu5.data?.student?.id}`
    );

    // 14. Secondary Subjects & A-Level Combination
    const sSubjPhy = await apiReq(baseUrl, 'POST', '/api/academics/subjects', tokSecAdmin, {
      subjectCode: 'PHY501',
      subjectName: 'Physics',
      department: 'Natural Sciences',
      classification: 'Core',
      curriculumType: 'Ugandan UNEB Traditional',
      educationLevel: 'Upper Secondary',
      classIds: [sClsS1.data?.classItem?.id, sClsS5.data?.classItem?.id],
    });
    const sCombo = await apiReq(baseUrl, 'POST', '/api/academics/combinations', tokSecAdmin, {
      code: 'PCM/ICT',
      name: 'Physics, Chemistry, Mathematics & Subsidiary ICT',
      track: 'Sciences',
      principalSubjects: ['Physics', 'Chemistry', 'Mathematics'],
      subsidiarySubjects: ['Sub-ICT', 'General Paper'],
      eligibleClasses: ['Senior 5', 'Senior 6'],
    });
    assert(
      sSubjPhy.status === 201 && sCombo.status === 201,
      'Secondary Sector (11-20)',
      '3S-SEC-14',
      'Secondary Subject & A-Level Principal Combination Creation',
      `Subject=${sSubjPhy.data?.subject?.subjectCode}, Combo=${sCombo.data?.combination?.code}`
    );

    // 15. A-Level Combination Placement & Student Roster
    const sComboEnr = await apiReq(baseUrl, 'POST', '/api/academics/combination-enrolments', tokSecAdmin, {
      studentId: sStu5.data?.student?.id,
      combinationId: sCombo.data?.combination?.id,
      academicYear: '2026',
      term: 'Term 1',
    });
    const sComboRoster = await apiReq(baseUrl, 'GET', `/api/academics/combinations/${sCombo.data?.combination?.id}/students`, tokSecAdmin);
    assert(
      sComboEnr.status === 201 &&
        sComboRoster.status === 200 &&
        (sComboRoster.data?.students || []).some((st: any) => st.studentId === sStu5.data?.student?.id),
      'Secondary Sector (11-20)',
      '3S-SEC-15',
      'Senior 5 A-Level Combination Enrolment & Roster Retrieval',
      `RosterCount=${(sComboRoster.data?.students || []).length}`
    );

    // 16. Secondary Mark Sheets & UNEB/CBC Grading
    const sMs = await apiReq(baseUrl, 'POST', '/api/academics/mark-sheets', tokSecAdmin, {
      classGrade: 'Senior 1',
      stream: 'ALL',
      subjectId: sSubjPhy.data?.subject?.id,
      examTitle: 'Term 1 Mid-Term CBC',
      term: 'Term 1',
      academicYear: '2026',
      maxScore: 100,
    });
    await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${sMs.data?.markSheet?.id}/scores`, tokSecAdmin, {
      entries: [{ studentId: sStu1.data?.student?.id, score: 86 }],
    });
    await apiReq(baseUrl, 'POST', `/api/academics/mark-sheets/${sMs.data?.markSheet?.id}/submit`, tokSecAdmin, {});
    const unebD1 = computeSectorGrade(86, 100, 'UGANDA_UNEB_AND_CBC', 45);
    const unebC6 = computeSectorGrade(47, 100, 'UGANDA_UNEB_AND_CBC', 45);
    assert(
      (sMs.status === 200 || sMs.status === 201) && unebD1.letterGrade === 'D1' && unebC6.letterGrade === 'C6',
      'Secondary Sector (11-20)',
      '3S-SEC-16',
      'Secondary Mark Sheet Entry & UNEB/CBC Grading Scale',
      `UNEB86=${unebD1.letterGrade}, UNEB47=${unebC6.letterGrade}`
    );

    // 17. Daily Attendance + Lesson Attendance multi-subject safety
    const sAttDaily = await apiReq(baseUrl, 'POST', '/api/attendance/students/batch', tokSecAdmin, {
      records: [
        {
          studentId: sStu1.data?.student?.id,
          studentName: sStu1.data?.student?.fullName,
          classGrade: 'Senior 1',
          stream: 'East',
          date: todayStr,
          session: 'Morning',
          status: 'Present',
        },
      ],
    });
    const sAttLesson1 = await apiReq(baseUrl, 'POST', '/api/attendance/students/batch', tokSecAdmin, {
      records: [
        {
          studentId: sStu1.data?.student?.id,
          studentName: sStu1.data?.student?.fullName,
          classGrade: 'Senior 1',
          stream: 'East',
          date: todayStr,
          session: 'Lesson',
          subject: 'Physics',
          status: 'Present',
        },
      ],
    });
    const sAttLesson2 = await apiReq(baseUrl, 'POST', '/api/attendance/students/batch', tokSecAdmin, {
      records: [
        {
          studentId: sStu1.data?.student?.id,
          studentName: sStu1.data?.student?.fullName,
          classGrade: 'Senior 1',
          stream: 'East',
          date: todayStr,
          session: 'Lesson',
          subject: 'Mathematics',
          status: 'Late',
        },
      ],
    });
    assert(
      sAttDaily.status === 200 && sAttLesson1.status === 200 && sAttLesson2.status === 200,
      'Secondary Sector (11-20)',
      '3S-SEC-17',
      'Secondary Daily Roll Call + Multi-Subject Lesson Attendance Coexistence',
      `Daily=${sAttDaily.status}, PhyLesson=${sAttLesson1.status}, MathLesson=${sAttLesson2.status}`
    );

    // 18. Secondary Bursary, Tuition Payment & Receipt Verification
    await apiReq(baseUrl, 'POST', `/api/finance/accounts/${sStu1.data?.student?.id}/assign-fee`, tokSecBursar, {
      totalBilledUGX: 800000,
      term: 'Term 1',
      academicYear: '2026',
    });
    const sBursary = await apiReq(baseUrl, 'POST', '/api/finance/scholarships', tokSecBursar, {
      studentId: sStu1.data?.student?.id,
      discountType: 'Merit Bursary',
      discountValueType: 'Fixed Amount',
      value: 200000,
      term: 'Term 1',
      academicYear: '2026',
    });
    const sPay = await apiReq(baseUrl, 'POST', '/api/finance/payments', tokSecBursar, {
      studentId: sStu1.data?.student?.id,
      amountPaidUGX: 400000,
      paymentMethod: 'Cash',
      term: 'Term 1',
      academicYear: '2026',
    });
    const sVerifyRec = await apiReq(
      baseUrl,
      'GET',
      `/api/finance/receipts/verify/${encodeURIComponent(sPay.data?.receipt?.verificationCode || sPay.data?.receipt?.receiptNumber)}`,
      tokSecBursar
    );
    assert(
      sBursary.status === 201 &&
        (sPay.status === 200 || sPay.status === 201) &&
        sVerifyRec.status === 200 &&
        sVerifyRec.data?.authentic === true,
      'Secondary Sector (11-20)',
      '3S-SEC-18',
      'Secondary Bursary Discount, Fee Payment & Receipt Verification',
      `ReceiptVerified=${sVerifyRec.data?.authentic}`
    );

    // 19. Secondary O-Level & A-Level Report Cards
    const sRepO = await apiReq(baseUrl, 'POST', '/api/academics/report-cards/generate', tokSecAdmin, {
      classGrade: 'Senior 1',
      term: 'Term 1',
      academicYear: '2026',
    });
    const sRepA = await apiReq(baseUrl, 'POST', '/api/academics/report-cards/generate', tokSecAdmin, {
      classGrade: 'Senior 5',
      term: 'Term 1',
      academicYear: '2026',
    });
    assert(
      sRepO.status === 200 && sRepA.status === 200,
      'Secondary Sector (11-20)',
      '3S-SEC-19',
      'O-Level & A-Level Report Card Generation Coexistence',
      `O_Cards=${(sRepO.data?.reportCards || []).length}, A_Cards=${(sRepA.data?.reportCards || []).length}`
    );

    // 20. Secondary RBAC separation
    const secBursarMs = await apiReq(baseUrl, 'POST', '/api/academics/mark-sheets', tokSecBursar, {
      classGrade: 'Senior 1',
      subjectId: sSubjPhy.data?.subject?.id,
      examTitle: 'Hack Exam',
    });
    const secParentPeer = await apiReq(baseUrl, 'GET', `/api/finance/accounts/${sStu5.data?.student?.id}/statement`, tokSecParent);
    const secParentOwn = await apiReq(baseUrl, 'GET', `/api/finance/accounts/${sStu1.data?.student?.id}/statement`, tokSecParent);
    assert(
      secBursarMs.status === 403 && secParentPeer.status === 403 && secParentOwn.status === 200,
      'Secondary Sector (11-20)',
      '3S-SEC-20',
      'Secondary Bursar Academic 403 & Parent Linked-Student Isolation',
      `BursarMarks=${secBursarMs.status}, ParentPeer=${secParentPeer.status}, ParentOwn=${secParentOwn.status}`
    );

    // =========================================================================
    // SECTOR 3: HIGHER EDUCATION & TVET MANAGEMENT SYSTEM (TESTS 21 - 31)
    // =========================================================================
    // 21. University/TVET Config + ECTS & CU toggle + Dashboard insights
    const hCfgEcts = await apiReq(baseUrl, 'PUT', '/api/sector/config', tokHeAdmin, {
      educationSector: 'HIGHER_EDUCATION',
      institutionSubType: 'UNIVERSITY',
      supportedSectors: ['HIGHER_EDUCATION'],
      academicPeriodSystem: 'SEMESTERS',
      gradingModel: 'ECTS_GRADING',
      creditUnitLabel: 'ECTS',
      enableHigherEdRoles: true,
      enableALevelCombinations: false,
    });
    const hRulesEcts = await apiReq(baseUrl, 'PUT', '/api/rules-engine', tokHeAdmin, {
      creditUnitLabel: 'ECTS',
      minCreditsPerSemester: 3,
      maxCreditsPerSemester: 24,
      graduationMinimumCredits: 8,
    });
    const hDash = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokHeAdmin);
    assert(
      hCfgEcts.status === 200 &&
        hRulesEcts.status === 200 &&
        hDash.data?.sectorInsights?.sector === 'HIGHER_EDUCATION' &&
        hDash.data?.sectorInsights?.creditUnitLabel === 'ECTS',
      'Higher Ed & TVET (21-31)',
      '3S-HE-21',
      'University/TVET Config, ECTS Credit Unit Label & Dedicated Dashboard',
      `Sector=${hDash.data?.sectorInsights?.sector}, Unit=${hDash.data?.sectorInsights?.creditUnitLabel}`
    );

    // 22. Campuses, Faculties & Departments
    const hCampus = await apiReq(baseUrl, 'POST', '/api/higher-ed/campuses', tokHeReg, {
      code: 'MAIN-UNI',
      name: 'Main University Campus',
      location: 'Kampala',
      isMain: true,
    });
    const hFaculty = await apiReq(baseUrl, 'POST', '/api/higher-ed/faculties', tokHeReg, {
      code: 'SCI',
      name: 'Faculty of Science & Engineering',
      campusId: hCampus.data?.campus?.id,
    });
    const hDept = await apiReq(baseUrl, 'POST', '/api/academics/departments', tokHeAdmin, {
      name: 'Department of Software Engineering',
      code: 'SWE',
    });
    assert(
      hCampus.status === 201 && hFaculty.status === 201 && hDept.status === 201,
      'Higher Ed & TVET (21-31)',
      '3S-HE-22',
      'University Campuses, Faculties & Departments Creation',
      `Campus=${hCampus.status}, Faculty=${hFaculty.status}, Dept=${hDept.status}`
    );

    // 23. GPA 5.0 & ECTS Programmes
    const hProgGpa = await apiReq(baseUrl, 'POST', '/api/higher-ed/programmes', tokHeReg, {
      programmeCode: 'BSE-GPA',
      programmeName: 'BSc Software Engineering',
      facultyId: hFaculty.data?.faculty?.id,
      facultyName: hFaculty.data?.faculty?.name,
      awardLevel: 'Bachelor Degree',
      durationYears: 4,
      minimumCredits: 8,
      gradingModel: 'HIGHER_ED_GPA_5_0',
    });
    const hProgEcts = await apiReq(baseUrl, 'POST', '/api/higher-ed/programmes', tokHeReg, {
      programmeCode: 'MDS-ECTS',
      programmeName: 'MSc Data Systems (ECTS)',
      facultyId: hFaculty.data?.faculty?.id,
      facultyName: hFaculty.data?.faculty?.name,
      awardLevel: 'Masters Degree',
      durationYears: 2,
      minimumCredits: 8,
      gradingModel: 'ECTS_GRADING',
    });
    assert(
      hProgGpa.status === 201 && hProgEcts.status === 201,
      'Higher Ed & TVET (21-31)',
      '3S-HE-23',
      'GPA 5.0 & ECTS Academic Programmes Creation',
      `Prog1=${hProgGpa.data?.programme?.programmeCode}, Prog2=${hProgEcts.data?.programme?.programmeCode}`
    );

    // 24. Course Catalogue with prerequisites
    const hCrs1 = await apiReq(baseUrl, 'POST', '/api/higher-ed/courses', tokHeReg, {
      courseCode: 'SWE1101',
      courseTitle: 'Programming Fundamentals',
      creditUnits: 4,
      programmeId: hProgGpa.data?.programme?.id,
      programmeName: hProgGpa.data?.programme?.programmeName,
      studyLevel: 'Year 1 - Semester 1',
      prerequisites: [],
    });
    const hCrs2 = await apiReq(baseUrl, 'POST', '/api/higher-ed/courses', tokHeReg, {
      courseCode: 'SWE2101',
      courseTitle: 'Distributed Systems',
      creditUnits: 4,
      programmeId: hProgGpa.data?.programme?.id,
      programmeName: hProgGpa.data?.programme?.programmeName,
      studyLevel: 'Year 2 - Semester 1',
      prerequisites: ['SWE1101'],
    });
    const hCrs3 = await apiReq(baseUrl, 'POST', '/api/higher-ed/courses', tokHeReg, {
      courseCode: 'SWE1102',
      courseTitle: 'Computer Architecture',
      creditUnits: 4,
      programmeId: hProgGpa.data?.programme?.id,
      programmeName: hProgGpa.data?.programme?.programmeName,
      studyLevel: 'Year 1 - Semester 1',
      prerequisites: [],
    });
    assert(
      hCrs1.status === 201 && hCrs2.status === 201 && hCrs3.status === 201,
      'Higher Ed & TVET (21-31)',
      '3S-HE-24',
      'Course Catalogue & Prerequisite Dependency Creation',
      `Courses=[SWE1101, SWE2101(prereq:SWE1101), SWE1102]`
    );

    // 25. Admissions -> Offer -> Accepted -> Matriculation
    const hAdm = await apiReq(baseUrl, 'POST', '/api/admissions', tokHeReg, {
      applicantFirstName: 'Sarah',
      applicantLastName: 'Namukasa Uni',
      dateOfBirth: '2004-08-09',
      gender: 'Female',
      appliedGrade: 'Year 1 - Semester 1',
      educationSector: 'HIGHER_EDUCATION',
      programmeId: hProgGpa.data?.programme?.id,
      programmeName: hProgGpa.data?.programme?.programmeName,
      status: 'Enquiry',
    });
    await apiReq(baseUrl, 'PUT', `/api/admissions/${hAdm.data?.application?.id}`, tokHeReg, { status: 'Offer Issued', stage: 'Offer' });
    await apiReq(baseUrl, 'PUT', `/api/admissions/${hAdm.data?.application?.id}`, tokHeReg, { status: 'Accepted', stage: 'Accepted' });
    const hEnroll = await apiReq(baseUrl, 'POST', `/api/admissions/${hAdm.data?.application?.id}/enroll`, tokHeReg, {
      classGrade: 'Year 1 - Semester 1',
      stream: 'Full-Time',
      programmeId: hProgGpa.data?.programme?.id,
      programmeName: hProgGpa.data?.programme?.programmeName,
    });
    const heStu = hEnroll.data?.student;
    // Link self-service student user to enrolled university student
    const dbHeLink = readServerDB();
    const heStuUsr = (dbHeLink.users || []).find((u: any) => u.id === '3s-he-student');
    if (heStuUsr && heStu) {
      heStuUsr.matchedStudentId = heStu.id;
      heStuUsr.studentIdOrLin = heStu.admissionNumber;
      writeServerDB(dbHeLink);
    }
    assert(
      hAdm.status === 200 && hEnroll.status === 200 && heStu?.programmeId === hProgGpa.data?.programme?.id,
      'Higher Ed & TVET (21-31)',
      '3S-HE-25',
      'Higher-Ed Admissions Offer, Acceptance & Matriculation into Programme',
      `Student=${heStu?.id}, RegNo=${heStu?.admissionNumber}`
    );

    // 26. Student Self-Service Registration: prereq block, credit cap block, add & drop
    const selfPrereqBlock = await apiReq(baseUrl, 'POST', '/api/higher-ed/registrations', tokHeStudent, {
      studentId: heStu.id,
      courseId: hCrs2.data?.course?.id,
      academicYear: '2026',
      semester: 'Semester 1',
    });
    await apiReq(baseUrl, 'PUT', '/api/rules-engine', tokHeAdmin, { maxCreditsPerSemester: 6, minCreditsPerSemester: 3, graduationMinimumCredits: 8 });
    const selfAdd1 = await apiReq(baseUrl, 'POST', '/api/higher-ed/registrations', tokHeStudent, {
      studentId: heStu.id,
      courseId: hCrs1.data?.course?.id,
      academicYear: '2026',
      semester: 'Semester 1',
    });
    const selfCapBlock = await apiReq(baseUrl, 'POST', '/api/higher-ed/registrations', tokHeStudent, {
      studentId: heStu.id,
      courseId: hCrs3.data?.course?.id,
      academicYear: '2026',
      semester: 'Semester 1',
    });
    await apiReq(baseUrl, 'PUT', '/api/rules-engine', tokHeAdmin, { maxCreditsPerSemester: 24, minCreditsPerSemester: 3, graduationMinimumCredits: 8 });
    const selfAdd3 = await apiReq(baseUrl, 'POST', '/api/higher-ed/registrations', tokHeStudent, {
      studentId: heStu.id,
      courseId: hCrs3.data?.course?.id,
      academicYear: '2026',
      semester: 'Semester 1',
    });
    const selfDrop3 = await apiReq(baseUrl, 'POST', `/api/higher-ed/registrations/${selfAdd3.data?.registration?.id}/drop`, tokHeStudent, {
      defer: false,
    });
    assert(
      selfPrereqBlock.status === 400 &&
        selfPrereqBlock.data?.code === 'PREREQUISITE_NOT_MET' &&
        selfAdd1.status === 201 &&
        selfCapBlock.status === 400 &&
        selfCapBlock.data?.code === 'CREDIT_LIMIT_EXCEEDED' &&
        selfDrop3.status === 200 &&
        selfDrop3.data?.registration?.status === 'Dropped',
      'Higher Ed & TVET (21-31)',
      '3S-HE-26',
      'Student Self-Service Registration (Prerequisite Block, Credit Cap Block, Add & Drop)',
      `Prereq=${selfPrereqBlock.data?.code}, Cap=${selfCapBlock.data?.code}, Drop=${selfDrop3.data?.registration?.status}`
    );

    // 27. Course Grading & GPA 5.0 computation
    const g1 = await apiReq(baseUrl, 'POST', `/api/higher-ed/registrations/${selfAdd1.data?.registration?.id}/grade`, tokHeReg, { score: 85 });
    const reg2 = await apiReq(baseUrl, 'POST', '/api/higher-ed/registrations', tokHeStudent, {
      studentId: heStu.id,
      courseId: hCrs2.data?.course?.id,
      academicYear: '2026',
      semester: 'Semester 2',
    });
    const g2 = await apiReq(baseUrl, 'POST', `/api/higher-ed/registrations/${reg2.data?.registration?.id}/grade`, tokHeReg, { score: 75 });
    assert(
      g1.status === 200 && g1.data?.computed?.gradePoint === 5.0 && reg2.status === 201 && g2.data?.computed?.gradePoint === 4.5,
      'Higher Ed & TVET (21-31)',
      '3S-HE-27',
      'Course Grading & GPA 5.0 Quality Point Computation',
      `GP1=${g1.data?.computed?.gradePoint}, GP2=${g2.data?.computed?.gradePoint}`
    );

    // 28. ECTS_GRADING verification & ECTS Transcript label
    const ectsA = computeSectorGrade(92, 100, 'ECTS_GRADING', 40);
    const ectsB = computeSectorGrade(82, 100, 'ECTS_GRADING', 40);
    const ectsC = computeSectorGrade(76, 100, 'ECTS_GRADING', 40);
    const ectsE = computeSectorGrade(55, 100, 'ECTS_GRADING', 40);
    const ectsFx = computeSectorGrade(44, 100, 'ECTS_GRADING', 40);
    const ectsF = computeSectorGrade(38, 100, 'ECTS_GRADING', 40);
    assert(
      ectsA.letterGrade === 'A' &&
        ectsB.letterGrade === 'B' &&
        ectsC.letterGrade === 'C' &&
        ectsE.letterGrade === 'E' &&
        ectsFx.letterGrade === 'FX' &&
        ectsF.letterGrade === 'F' &&
        ectsF.passed === false,
      'Higher Ed & TVET (21-31)',
      '3S-HE-28',
      'ECTS Grading Scale (A–F / FX) Verification',
      `92=${ectsA.letterGrade}, 82=${ectsB.letterGrade}, 76=${ectsC.letterGrade}, 55=${ectsE.letterGrade}, 44=${ectsFx.letterGrade}, 38=${ectsF.letterGrade}`
    );

    // 29. Degree Audit, Graduation Eligibility Roster, Official Transcript & Signed Document
    const hAudit = await apiReq(baseUrl, 'GET', `/api/higher-ed/students/${heStu.id}/degree-audit`, tokHeStudent);
    const hGradRoster = await apiReq(baseUrl, 'GET', '/api/higher-ed/graduation-eligibility', tokHeReg);
    const hTranscript = await apiReq(baseUrl, 'GET', `/api/higher-ed/transcript/${heStu.id}`, tokHeStudent);
    const hDoc = await apiReq(baseUrl, 'POST', '/api/higher-ed/documents', tokHeReg, {
      studentId: heStu.id,
      documentType: 'Official Academic Transcript',
      summaryTitle: 'BSc Software Engineering Verified Transcript',
    });
    assert(
      hAudit.status === 200 &&
        hAudit.data?.audit?.eligibleForGraduation === true &&
        hAudit.data?.audit?.cgpa === 4.75 &&
        hAudit.data?.audit?.creditUnitLabel === 'ECTS' &&
        hGradRoster.status === 200 &&
        (hGradRoster.data?.candidates || []).some((c: any) => c.studentId === heStu.id && c.eligibleForGraduation === true) &&
        hTranscript.status === 200 &&
        Boolean(hTranscript.data?.verificationCode) &&
        hDoc.status === 201,
      'Higher Ed & TVET (21-31)',
      '3S-HE-29',
      'Degree Audit, Graduation Eligibility Roster & Official Transcript Verification',
      `CGPA=${hAudit.data?.audit?.cgpa}, Unit=${hAudit.data?.audit?.creditUnitLabel}, Eligible=${hAudit.data?.audit?.eligibleForGraduation}`
    );

    // 30. Higher Ed Tuition, Scholarship & Receipt Verification
    await apiReq(baseUrl, 'POST', `/api/finance/accounts/${heStu.id}/assign-fee`, tokHeAdmin, {
      totalBilledUGX: 1500000,
      term: 'Semester 1',
      academicYear: '2026',
    });
    const hSchol = await apiReq(baseUrl, 'POST', '/api/finance/scholarships', tokHeAdmin, {
      studentId: heStu.id,
      discountType: 'Vice Chancellor Merit Grant',
      discountValueType: 'Percentage',
      value: 20,
      term: 'Semester 1',
      academicYear: '2026',
    });
    const hPay = await apiReq(baseUrl, 'POST', '/api/finance/payments', tokHeAdmin, {
      studentId: heStu.id,
      amountPaidUGX: 600000,
      paymentMethod: 'Cash',
      term: 'Semester 1',
      academicYear: '2026',
    });
    assert(
      hSchol.status === 201 && (hPay.status === 200 || hPay.status === 201) && Boolean(hPay.data?.receipt?.receiptNumber),
      'Higher Ed & TVET (21-31)',
      '3S-HE-30',
      'University Tuition Billing, Merit Scholarship & Receipt Issuance',
      `Receipt=${hPay.data?.receipt?.receiptNumber}`
    );

    // 31. Research Supervision, Internships, TVET Workshop + Strict Cross-Tenant Isolation
    const hRes = await apiReq(baseUrl, 'POST', '/api/higher-ed/research', tokHeReg, {
      studentId: heStu.id,
      title: 'Distributed Academic Ledger Architecture',
      supervisorName: 'Prof. Ssemogerere D.',
      stage: 'Proposal Approved',
    });
    const hInt = await apiReq(baseUrl, 'POST', '/api/higher-ed/internships', tokHeReg, {
      studentId: heStu.id,
      hostOrganization: 'Kampala Cloud Hub',
      competencyOutcome: 'Competent',
    });
    const hTvet = await apiReq(baseUrl, 'POST', '/api/higher-ed/tvet-workshops', tokHeReg, {
      code: 'MECH-01',
      workshopName: 'CNC & Mechatronics Lab',
      tradeArea: 'Engineering',
      capacity: 25,
    });
    // Cross-tenant isolation: Primary admin MUST NOT access Higher-Ed student transcript, audit, or courses
    const xTenantAudit = await apiReq(baseUrl, 'GET', `/api/higher-ed/students/${heStu.id}/degree-audit`, tokPriAdmin);
    const xTenantCourses = await apiReq(baseUrl, 'GET', '/api/higher-ed/courses', tokPriAdmin);
    assert(
      hRes.status === 201 &&
        hInt.status === 201 &&
        hTvet.status === 201 &&
        (xTenantAudit.status === 403 || xTenantAudit.status === 404) &&
        (xTenantCourses.status === 403 || (xTenantCourses.data?.courses || []).length === 0),
      'Higher Ed & TVET (21-31)',
      '3S-HE-31',
      'Research, Internships, TVET Workshop & Cross-Tenant Isolation',
      `Research=${hRes.status}, Intern=${hInt.status}, TVET=${hTvet.status}, CrossTenantAudit=${xTenantAudit.status}`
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
