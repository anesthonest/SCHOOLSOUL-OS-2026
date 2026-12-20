import http from 'http';
import fs from 'fs';
import path from 'path';
import express from 'express';
import { readServerDB, writeServerDB, initServerDatabase } from '../db/store';
import { authenticateJWT, generateJWT } from '../middleware/authMiddleware';
import { sectorRouter, rulesEngineRouter } from '../routes/sectorRules';
import { higherEdRouter } from '../routes/higherEd';
import { regulationsRouter } from '../routes/regulations';
import studentsRouter from '../routes/students';
import { academicsRouter } from '../routes/academics';
import { workspaceRouter, searchRouter } from '../routes/workspace';

export interface V12UpgradeSuiteResult {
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

export async function runV12UpgradeSuite(): Promise<V12UpgradeSuiteResult[]> {
  const results: V12UpgradeSuiteResult[] = [];
  const assert = (cond: boolean, category: string, id: string, name: string, details: string) => {
    results.push({ category, id, name, status: cond ? 'PASS' : 'FAIL', details });
  };

  console.log('\n================================================================');
  console.log('🚀 RUNNING SCHOOLSOUL V12.0 SECTOR ISOLATION, SEARCH, RBAC & RULES SUITE');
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
    app.use('/api/students', studentsRouter);
    app.use('/api/academics', academicsRouter);
    app.use('/api/workspace', workspaceRouter);
    app.use('/api/search', searchRouter);

    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const PRI_SCHOOL = 'temp-v12-primary';
    const SEC_SCHOOL = 'temp-v12-secondary';
    const HE_SCHOOL = 'temp-v12-highered';
    const now = new Date().toISOString();

    const dbSeed = readServerDB();
    const seedUsers = [
      { id: 'v12-pri-admin', schoolId: PRI_SCHOOL, username: 'v12_pri_admin', fullName: 'Pri Admin', role: 'Administrator', status: 'Active' },
      { id: 'v12-pri-reg', schoolId: PRI_SCHOOL, username: 'v12_pri_reg', fullName: 'Pri Registrar', role: 'Registrar', status: 'Active' },
      { id: 'v12-pri-teacher', schoolId: PRI_SCHOOL, username: 'v12_pri_teacher', fullName: 'Pri Teacher', role: 'Teacher', status: 'Active' },
      { id: 'v12-pri-parent', schoolId: PRI_SCHOOL, username: 'v12_pri_parent', fullName: 'Pri Parent', role: 'Parent', status: 'Active', phone: '+256709000111', linkedChildrenIds: ['v12-stu-pri-1'] },

      { id: 'v12-sec-admin', schoolId: SEC_SCHOOL, username: 'v12_sec_admin', fullName: 'Sec Admin', role: 'Administrator', status: 'Active' },
      { id: 'v12-sec-dos', schoolId: SEC_SCHOOL, username: 'v12_sec_dos', fullName: 'Sec DOS', role: 'Academic Administrator', status: 'Active' },
      { id: 'v12-sec-bursar', schoolId: SEC_SCHOOL, username: 'v12_sec_bursar', fullName: 'Sec Bursar', role: 'Bursar', status: 'Active' },

      { id: 'v12-he-vc', schoolId: HE_SCHOOL, username: 'v12_he_vc', fullName: 'Prof. VC', role: 'Vice Chancellor', status: 'Active' },
      { id: 'v12-he-admin', schoolId: HE_SCHOOL, username: 'v12_he_admin', fullName: 'HE Admin', role: 'Administrator', status: 'Active' },
      { id: 'v12-he-reg', schoolId: HE_SCHOOL, username: 'v12_he_reg', fullName: 'HE Registrar', role: 'Registrar', status: 'Active' },
      { id: 'v12-he-lect', schoolId: HE_SCHOOL, username: 'v12_he_lect', fullName: 'Dr. Lecturer', role: 'Lecturer', status: 'Active' },
      { id: 'v12-he-stu', schoolId: HE_SCHOOL, username: 'v12_he_stu', fullName: 'Uni Student', role: 'Student', status: 'Active', matchedStudentId: 'v12-stu-he-1' },
    ];
    dbSeed.users = (dbSeed.users || []).filter((u: any) => !String(u.id || '').startsWith('v12-'));
    for (const u of seedUsers) {
      dbSeed.users.push({ email: `${u.username}@test.ug`, passwordHash: 'hash', createdAt: now, updatedAt: now, ...u } as any);
    }

    dbSeed.students = (dbSeed.students || []).filter((s: any) => !String(s.id || '').startsWith('v12-'));
    dbSeed.students.push(
      {
        id: 'v12-stu-pri-1',
        studentId: 'STU-V12-P1',
        admissionNumber: 'PRI-2026-001',
        schoolId: PRI_SCHOOL,
        firstName: 'Kato',
        lastName: 'Isaac',
        fullName: 'Kato Isaac',
        classGrade: 'Primary 4',
        stream: 'Alpha',
        guardianPhone: '+256709000111',
        status: 'Active',
        createdAt: now,
      } as any,
      {
        id: 'v12-stu-pri-2',
        studentId: 'STU-V12-P2',
        admissionNumber: 'PRI-2026-002',
        schoolId: PRI_SCHOOL,
        firstName: 'Babirye',
        lastName: 'Grace',
        fullName: 'Babirye Grace',
        classGrade: 'Primary 5',
        stream: 'Beta',
        status: 'Active',
        createdAt: now,
      } as any,
      {
        id: 'v12-stu-he-1',
        studentId: 'STU-V12-HE1',
        admissionNumber: 'UNI-2026-001',
        schoolId: HE_SCHOOL,
        firstName: 'Mugisha',
        lastName: 'Allan',
        fullName: 'Mugisha Allan',
        classGrade: 'Year 2 - Semester 1',
        programmeName: 'BSc Computer Science',
        status: 'Active',
        createdAt: now,
      } as any
    );

    if (!(dbSeed as any).guardians) (dbSeed as any).guardians = [];
    (dbSeed as any).guardians.push({
      id: 'v12-guard-pri-1',
      schoolId: PRI_SCHOOL,
      fullName: 'Pri Parent',
      phoneNumber: '+256709000111',
      relationship: 'Mother',
      studentId: 'v12-stu-pri-1',
      isPrimaryContact: true,
    });

    if (!(dbSeed as any).courseRegistrations) (dbSeed as any).courseRegistrations = [];
    (dbSeed as any).courseRegistrations.push(
      {
        id: 'v12-creg-1',
        schoolId: HE_SCHOOL,
        studentId: 'v12-stu-he-1',
        courseCode: 'CSC1101',
        courseTitle: 'Algorithms',
        creditUnits: 4,
        status: 'Completed',
        passed: true,
        gradePoint: 5.0,
      },
      {
        id: 'v12-creg-2',
        schoolId: HE_SCHOOL,
        studentId: 'v12-stu-he-1',
        courseCode: 'CSC1102',
        courseTitle: 'Databases',
        creditUnits: 4,
        status: 'Completed',
        passed: true,
        gradePoint: 4.5,
      }
    );

    // Seed mixed academic artifacts inside EACH school to guarantee sector filtering suppresses leaks
    if (!(dbSeed as any).aLevelCombinations) (dbSeed as any).aLevelCombinations = [];
    (dbSeed as any).aLevelCombinations.push(
      {
        id: 'v12-combo-pri-leak',
        schoolId: PRI_SCHOOL,
        combinationCode: 'PCM/V12',
        combinationName: 'Physics Chemistry Math Test',
        track: 'Sciences',
        principalSubjects: ['Physics', 'Chemistry', 'Math'],
        isActive: true,
      },
      {
        id: 'v12-combo-sec-real',
        schoolId: SEC_SCHOOL,
        combinationCode: 'PCM/V12',
        combinationName: 'Physics Chemistry Math Test',
        track: 'Sciences',
        principalSubjects: ['Physics', 'Chemistry', 'Math'],
        isActive: true,
      },
      {
        id: 'v12-combo-he-leak',
        schoolId: HE_SCHOOL,
        combinationCode: 'PCM/V12',
        combinationName: 'Physics Chemistry Math Test',
        track: 'Sciences',
        principalSubjects: ['Physics', 'Chemistry', 'Math'],
        isActive: true,
      }
    );

    if (!(dbSeed as any).courseCatalogue) (dbSeed as any).courseCatalogue = [];
    (dbSeed as any).courseCatalogue.push(
      {
        id: 'v12-crs-pri-leak',
        schoolId: PRI_SCHOOL,
        courseCode: 'SWE999',
        courseTitle: 'Distributed Ledger',
        programmeName: 'MSc Distributed Systems',
        creditUnits: 4,
      },
      {
        id: 'v12-crs-he-real',
        schoolId: HE_SCHOOL,
        courseCode: 'SWE999',
        courseTitle: 'Distributed Ledger',
        programmeName: 'MSc Distributed Systems',
        creditUnits: 4,
      }
    );

    if (!(dbSeed as any).academicProgrammes) (dbSeed as any).academicProgrammes = [];
    (dbSeed as any).academicProgrammes.push(
      {
        id: 'v12-prog-pri-leak',
        schoolId: PRI_SCHOOL,
        programmeCode: 'BENG-V12',
        programmeName: 'Bachelor of Software Engineering',
        awardLevel: 'Bachelor',
      },
      {
        id: 'v12-prog-he-real',
        schoolId: HE_SCHOOL,
        programmeCode: 'BENG-V12',
        programmeName: 'Bachelor of Software Engineering',
        awardLevel: 'Bachelor',
      }
    );

    writeServerDB(dbSeed);

    const tokPriAdmin = generateJWT({ id: 'v12-pri-admin', username: 'v12_pri_admin', role: 'Administrator', schoolId: PRI_SCHOOL, fullName: 'Pri Admin' });
    const tokPriReg = generateJWT({ id: 'v12-pri-reg', username: 'v12_pri_reg', role: 'Registrar', schoolId: PRI_SCHOOL, fullName: 'Pri Registrar' });
    const tokPriTeacher = generateJWT({ id: 'v12-pri-teacher', username: 'v12_pri_teacher', role: 'Teacher', schoolId: PRI_SCHOOL, fullName: 'Pri Teacher' });
    const tokPriParent = generateJWT({ id: 'v12-pri-parent', username: 'v12_pri_parent', role: 'Parent', schoolId: PRI_SCHOOL, fullName: 'Pri Parent' });

    const tokSecAdmin = generateJWT({ id: 'v12-sec-admin', username: 'v12_sec_admin', role: 'Administrator', schoolId: SEC_SCHOOL, fullName: 'Sec Admin' });
    const tokSecDos = generateJWT({ id: 'v12-sec-dos', username: 'v12_sec_dos', role: 'Academic Administrator', schoolId: SEC_SCHOOL, fullName: 'Sec DOS' });
    const tokSecBursar = generateJWT({ id: 'v12-sec-bursar', username: 'v12_sec_bursar', role: 'Bursar', schoolId: SEC_SCHOOL, fullName: 'Sec Bursar' });

    const tokHeVc = generateJWT({ id: 'v12-he-vc', username: 'v12_he_vc', role: 'Vice Chancellor', schoolId: HE_SCHOOL, fullName: 'Prof. VC' });
    const tokHeAdmin = generateJWT({ id: 'v12-he-admin', username: 'v12_he_admin', role: 'Administrator', schoolId: HE_SCHOOL, fullName: 'HE Admin' });
    const tokHeReg = generateJWT({ id: 'v12-he-reg', username: 'v12_he_reg', role: 'Registrar', schoolId: HE_SCHOOL, fullName: 'HE Registrar' });
    const tokHeLect = generateJWT({ id: 'v12-he-lect', username: 'v12_he_lect', role: 'Lecturer', schoolId: HE_SCHOOL, fullName: 'Dr. Lecturer' });
    const tokHeStu = generateJWT({ id: 'v12-he-stu', username: 'v12_he_stu', role: 'Student', schoolId: HE_SCHOOL, fullName: 'Uni Student' });

    // =========================================================================
    // PHASE 1: PRIMARY SECTOR SEARCH, ROLE WORKSPACES & PARENT SCOPING
    // =========================================================================
    await apiReq(baseUrl, 'PUT', '/api/sector/config', tokPriAdmin, {
      educationSector: 'PRIMARY',
      institutionSubType: 'NURSERY_PRIMARY',
      supportedSectors: ['PRIMARY'],
      academicPeriodSystem: 'TERMS',
      gradingModel: 'PRIMARY_COMPETENCY_AND_PLE',
      enableALevelCombinations: false,
    });

    const priSearchCombo = await apiReq(baseUrl, 'GET', '/api/search/universal?q=PCM/V12', tokPriAdmin);
    const priSearchCourse = await apiReq(baseUrl, 'GET', '/api/search/universal?q=SWE999', tokPriAdmin);
    const priSearchProg = await apiReq(baseUrl, 'GET', '/api/search/universal?q=BENG-V12', tokPriAdmin);

    const parSearch = await apiReq(baseUrl, 'GET', '/api/search/universal?q=a', tokPriParent);
    const parResults = parSearch.data?.results || [];
    const hasPeerOrStaff = parResults.some((r: any) => r.id === 'v12-stu-pri-2' || r.category === 'Staff');
    const hasLinkedChild = parResults.some((r: any) => r.id === 'v12-stu-pri-1');
    assert(
      parSearch.status === 200 && hasLinkedChild && !hasPeerOrStaff,
      'Universal Search Sector Isolation',
      'V12-SRCH-02',
      'Parent Universal Search Strictly Scoped to Linked Child Only',
      `HasLinked=${hasLinkedChild}, LeakedPeerOrStaff=${hasPeerOrStaff}`
    );

    const dPriReg = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokPriReg);
    const dPriTeacher = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokPriTeacher);
    assert(
      dPriReg.status === 200 &&
        dPriReg.data?.kpis?.some((k: any) => k.label === 'Registered Pupils') &&
        dPriReg.data?.kpis?.some((k: any) => k.label === 'Roll Call Today') &&
        dPriReg.data?.pendingTasks?.some((t: any) => t.title === 'Take or Review Roll Call') &&
        dPriTeacher.status === 200 &&
        dPriTeacher.data?.pendingTasks?.some((t: any) => t.title === 'Take Daily Roll Call') &&
        dPriTeacher.data?.kpis?.some((k: any) => k.label === 'My Subjects & Learning Areas'),
      'Sector-Localized Workspaces',
      'V12-ROLE-01',
      'Primary Registrar & Teacher Workspace Terminology & Roll Call Tasks',
      `RegKPIs=${(dPriReg.data?.kpis || []).map((k: any) => k.label).join('|')}, TeacherTask=${dPriTeacher.data?.pendingTasks?.[0]?.title}`
    );

    // =========================================================================
    // PHASE 2: SECONDARY SECTOR (O-LEVEL vs O/A-LEVEL)
    // =========================================================================
    await apiReq(baseUrl, 'PUT', '/api/sector/config', tokSecAdmin, {
      educationSector: 'SECONDARY',
      institutionSubType: 'O_LEVEL',
      supportedSectors: ['SECONDARY'],
      academicPeriodSystem: 'TERMS',
      gradingModel: 'UGANDA_UNEB_AND_CBC',
      enableALevelCombinations: false,
    });
    const secOLevelSearchCombo = await apiReq(baseUrl, 'GET', '/api/search/universal?q=PCM/V12', tokSecAdmin);
    const dSecDosO = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokSecDos);

    await apiReq(baseUrl, 'PUT', '/api/sector/config', tokSecAdmin, {
      educationSector: 'SECONDARY',
      institutionSubType: 'O_AND_A_LEVEL',
      supportedSectors: ['SECONDARY'],
      academicPeriodSystem: 'TERMS',
      gradingModel: 'UGANDA_UNEB_AND_CBC',
      enableALevelCombinations: true,
    });
    const secALevelSearchCombo = await apiReq(baseUrl, 'GET', '/api/search/universal?q=PCM/V12', tokSecAdmin);
    const dSecDosOA = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokSecDos);

    assert(
      dSecDosO.status === 200 &&
        !dSecDosO.data?.permittedCoreOperations?.some((op: any) => op.id === 'a-level-combinations') &&
        dSecDosOA.status === 200 &&
        dSecDosOA.data?.permittedCoreOperations?.some((op: any) => op.id === 'a-level-combinations') &&
        dSecDosOA.data?.campusServices?.enableALevelCombinations === true,
      'Sector-Localized Workspaces',
      'V12-ROLE-02',
      'Secondary DOS Workspace Guards A-Level Combinations When O-Level Only',
      `OLevelOps=${dSecDosO.data?.permittedCoreOperations?.length}, OALevelComboAllowed=${dSecDosOA.data?.permittedCoreOperations?.some((op: any) => op.id === 'a-level-combinations')}`
    );

    // =========================================================================
    // PHASE 3: HIGHER EDUCATION & TVET SECTOR + UNIVERSAL SEARCH COMPLETION
    // =========================================================================
    await apiReq(baseUrl, 'PUT', '/api/sector/config', tokHeAdmin, {
      educationSector: 'HIGHER_EDUCATION',
      institutionSubType: 'UNIVERSITY',
      supportedSectors: ['HIGHER_EDUCATION'],
      academicPeriodSystem: 'SEMESTERS',
      gradingModel: 'ECTS_GRADING',
      creditUnitLabel: 'ECTS',
      enableALevelCombinations: false,
    });

    const heSearchCombo = await apiReq(baseUrl, 'GET', '/api/search/universal?q=PCM/V12', tokHeAdmin);
    const heSearchCourse = await apiReq(baseUrl, 'GET', '/api/search/universal?q=SWE999', tokHeAdmin);
    const heSearchProg = await apiReq(baseUrl, 'GET', '/api/search/universal?q=BENG-V12', tokHeAdmin);

    assert(
      priSearchCombo.status === 200 &&
        (priSearchCombo.data?.results || []).length === 0 &&
        (priSearchCourse.data?.results || []).length === 0 &&
        (priSearchProg.data?.results || []).length === 0 &&
        (secOLevelSearchCombo.data?.results || []).length === 0 &&
        (secALevelSearchCombo.data?.results || []).some((r: any) => r.category === 'Combinations') &&
        (heSearchCombo.data?.results || []).length === 0 &&
        (heSearchCourse.data?.results || []).some((r: any) => r.category === 'Courses') &&
        (heSearchProg.data?.results || []).some((r: any) => r.category === 'Programmes'),
      'Universal Search Sector Isolation',
      'V12-SRCH-01',
      'Strict Sector Isolation on /api/search/universal (Primary vs O-Level vs A-Level vs Higher Ed)',
      `PriLeak=${priSearchCombo.data?.results?.length}/${priSearchCourse.data?.results?.length}/${priSearchProg.data?.results?.length}, OLevelCombo=${secOLevelSearchCombo.data?.results?.length}, ALevelCombo=${secALevelSearchCombo.data?.results?.length}, HeComboLeak=${heSearchCombo.data?.results?.length}, HeCourse=${heSearchCourse.data?.results?.some((r: any) => r.category === 'Courses')}`
    );

    const dHeReg = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokHeReg);
    const dHeLect = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokHeLect);
    const dHeVc = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokHeVc);
    const dHeStu = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokHeStu);

    assert(
      dHeReg.status === 200 &&
        dHeReg.data?.kpis?.some((k: any) => k.label === 'Pending Matriculations') &&
        dHeReg.data?.kpis?.some((k: any) => k.label === 'Lecture Attendance Today') &&
        dHeLect.status === 200 &&
        dHeLect.data?.pendingTasks?.some((t: any) => t.title === 'Record Lecture / Lab Attendance') &&
        dHeLect.data?.pendingTasks?.some((t: any) => t.title === 'Enter Coursework & Exam Marks') &&
        dHeVc.status === 200 &&
        dHeVc.data?.sectorInsights?.creditUnitLabel === 'ECTS' &&
        dHeVc.data?.kpis?.some((k: any) => k.label === 'Tuition Received') &&
        dHeStu.status === 200 &&
        dHeStu.data?.studentProfile?.degreeAuditSummary?.cgpa === 4.75 &&
        dHeStu.data?.studentProfile?.degreeAuditSummary?.earnedCredits === 8 &&
        dHeStu.data?.kpis?.some((k: any) => String(k.value).includes('CGPA 4.75')),
      'Sector-Localized Workspaces',
      'V12-ROLE-03',
      'Higher-Ed Registrar, Lecturer, Vice Chancellor & Student Degree Audit KPIs',
      `Reg=${dHeReg.data?.kpis?.[1]?.label}, Lect=${dHeLect.data?.pendingTasks?.[0]?.title}, VC_Unit=${dHeVc.data?.sectorInsights?.creditUnitLabel}, StuCGPA=${dHeStu.data?.studentProfile?.degreeAuditSummary?.cgpa}`
    );

    // V12-TVET-01: TVET Workshop & SubType Persistence + Clean Rollback
    const tvetCfg = await apiReq(baseUrl, 'PUT', '/api/sector/config', tokHeAdmin, {
      educationSector: 'HIGHER_EDUCATION',
      institutionSubType: 'TECHNICAL_VOCATIONAL',
      supportedSectors: ['HIGHER_EDUCATION'],
      academicPeriodSystem: 'SEMESTERS',
      gradingModel: 'ECTS_GRADING',
      creditUnitLabel: 'ECTS',
    });
    const tvetCreate = await apiReq(baseUrl, 'POST', '/api/higher-ed/tvet-workshops', tokHeAdmin, {
      code: 'AUTO-V12',
      workshopName: 'Automotive & Welding Bay',
      tradeArea: 'Mechanical Engineering',
      capacity: 30,
    });
    const tvetList = await apiReq(baseUrl, 'GET', '/api/higher-ed/tvet-workshops', tokHeAdmin);
    const restoreUni = await apiReq(baseUrl, 'PUT', '/api/sector/config', tokHeAdmin, {
      educationSector: 'HIGHER_EDUCATION',
      institutionSubType: 'UNIVERSITY',
      supportedSectors: ['HIGHER_EDUCATION'],
    });
    assert(
      tvetCfg.status === 200 &&
        tvetCreate.status === 201 &&
        (tvetList.data?.workshops || []).some((w: any) => w.code === 'AUTO-V12') &&
        restoreUni.status === 200 &&
        restoreUni.data?.institutionSubType === 'UNIVERSITY',
      'TVET & Config Persistence',
      'V12-TVET-01',
      'TVET Workshop Creation, ECTS SubType Persistence & Clean Config Rollback',
      `Cfg=${tvetCfg.status}, Create=${tvetCreate.status}, Workshops=${(tvetList.data?.workshops || []).length}, Restore=${restoreUni.data?.institutionSubType}`
    );

    // =========================================================================
    // PHASE 4: SCHOOLSOUL RULES GOVERNANCE, RBAC 403 & CROSS-TENANT ISOLATION
    // =========================================================================
    const ruleDraftPri = await apiReq(baseUrl, 'POST', '/api/regulations', tokPriAdmin, {
      code: 'PRI-V12-01',
      title: 'Primary Safe Gate Collection Rule',
      category: 'Conduct & Welfare',
      content: 'Nursery and Primary pupils must be picked up by verified guardians.',
      audience: ['Parents', 'Teachers'],
      sectorScope: 'PRIMARY',
      requiresAcknowledgement: true,
      status: 'Draft',
    });
    const ruleIdPri = ruleDraftPri.data?.regulation?.id;
    const rulePubSec = await apiReq(baseUrl, 'POST', '/api/regulations', tokSecAdmin, {
      code: 'SEC-V12-01',
      title: 'Secondary Lab Safety Rule',
      category: 'Laboratory & Safety',
      content: 'All O-Level & A-Level science labs require protective goggles.',
      audience: ['All'],
      sectorScope: 'SECONDARY',
      requiresAcknowledgement: true,
      status: 'Published',
    });
    const rulePubHe = await apiReq(baseUrl, 'POST', '/api/regulations', tokHeAdmin, {
      code: 'UNI-V12-01',
      title: 'University Plagiarism & GPA Integrity Rule',
      category: 'Academic Integrity',
      content: 'All coursework & thesis submissions undergo plagiarism screening.',
      audience: ['Students', 'Teachers'],
      sectorScope: 'HIGHER_EDUCATION',
      requiresAcknowledgement: true,
      status: 'Published',
    });

    const tokPriHead = generateJWT({
      id: 'v12-pri-head',
      username: 'v12prihead',
      role: 'Headteacher',
      fullName: 'V12 Primary Headteacher',
      schoolId: PRI_SCHOOL,
    });
    const ruleSubPri = await apiReq(baseUrl, 'POST', `/api/regulations/${ruleIdPri}/submit-approval`, tokPriAdmin, {});
    const ruleAppPri = await apiReq(baseUrl, 'POST', `/api/regulations/${ruleIdPri}/approve`, tokPriHead, {});
    const ruleAckPri = await apiReq(baseUrl, 'POST', `/api/regulations/${ruleIdPri}/acknowledge`, tokPriParent, {});
    const ruleCompPri = await apiReq(baseUrl, 'GET', '/api/regulations/compliance-report', tokPriAdmin);
    const rulePriFiltered = await apiReq(baseUrl, 'GET', '/api/regulations?sectorScope=PRIMARY', tokPriAdmin);
    const ruleArcPri = await apiReq(baseUrl, 'POST', `/api/regulations/${ruleIdPri}/archive`, tokPriAdmin, {});

    assert(
      ruleDraftPri.status === 201 &&
        rulePubSec.status === 201 &&
        rulePubHe.status === 201 &&
        ruleSubPri.data?.regulation?.status === 'Pending Approval' &&
        ruleAppPri.data?.regulation?.status === 'Published' &&
        ruleAckPri.status === 201 &&
        ruleCompPri.status === 200 &&
        (ruleCompPri.data?.report || []).some((r: any) => r.code === 'PRI-V12-01' && r.acknowledgedCount >= 1) &&
        (rulePriFiltered.data?.regulations || []).every((r: any) => !r.sectorScope || r.sectorScope === 'ALL' || r.sectorScope === 'PRIMARY') &&
        ruleArcPri.data?.regulation?.status === 'Archived',
      'SchoolSoul Rules Governance',
      'V12-RULES-01',
      'SchoolSoul Rules Draft -> Submit -> Approve -> Acknowledge -> Compliance Report -> Archive & Sector Filter',
      `Sub=${ruleSubPri.data?.regulation?.status}, App=${ruleAppPri.data?.regulation?.status}, Ack=${ruleAckPri.status}, Arc=${ruleArcPri.data?.regulation?.status}`
    );

    const unauthCreateTeacher = await apiReq(baseUrl, 'POST', '/api/regulations', tokPriTeacher, {
      title: 'Unauthorized Rule',
      category: 'General',
      content: 'Should fail',
    });
    const unauthCreateParent = await apiReq(baseUrl, 'POST', '/api/regulations', tokPriParent, {
      title: 'Parent Rule Attempt',
      category: 'General',
      content: 'Should fail',
    });
    const unauthCreateBursar = await apiReq(baseUrl, 'POST', '/api/regulations', tokSecBursar, {
      title: 'Bursar Rule Attempt',
      category: 'Finance',
      content: 'Should fail',
    });
    const unauthApproveStu = await apiReq(baseUrl, 'POST', `/api/regulations/${rulePubHe.data?.regulation?.id}/approve`, tokHeStu, {});
    const crossTenantApprove = await apiReq(baseUrl, 'POST', `/api/regulations/${rulePubHe.data?.regulation?.id}/approve`, tokPriAdmin, {});
    const crossTenantArchive = await apiReq(baseUrl, 'POST', `/api/regulations/${rulePubSec.data?.regulation?.id}/archive`, tokHeAdmin, {});
    const crossTenantRead = await apiReq(baseUrl, 'GET', '/api/regulations', tokPriAdmin);
    const leakedHeRule = (crossTenantRead.data?.regulations || []).some((r: any) => r.id === rulePubHe.data?.regulation?.id);

    assert(
      unauthCreateTeacher.status === 403 &&
        unauthCreateParent.status === 403 &&
        unauthCreateBursar.status === 403 &&
        unauthApproveStu.status === 403 &&
        crossTenantApprove.status === 404 &&
        crossTenantArchive.status === 404 &&
        !leakedHeRule,
      'RBAC & Tenant Isolation',
      'V12-RBAC-01',
      'Non-Manager Roles Blocked (403) & Cross-Tenant Rules Mutations/Reads Isolated (404)',
      `TeacherCreate=${unauthCreateTeacher.status}, ParentCreate=${unauthCreateParent.status}, BursarCreate=${unauthCreateBursar.status}, StuApprove=${unauthApproveStu.status}, XApprove=${crossTenantApprove.status}, XArchive=${crossTenantArchive.status}, Leaked=${leakedHeRule}`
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
