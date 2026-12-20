import http from 'http';
import fs from 'fs';
import path from 'path';
import express from 'express';
import { readServerDB, writeServerDB, initServerDatabase } from '../db/store';
import { CURRENT_SCHEMA_VERSION, runServerMigrations, rollbackLastMigration } from '../db/migrations';
import { authenticateJWT, generateJWT } from '../middleware/authMiddleware';
import { sectorRouter, rulesEngineRouter } from '../routes/sectorRules';
import { higherEdRouter } from '../routes/higherEd';
import { regulationsRouter } from '../routes/regulations';
import admissionsRouter from '../routes/admissions';
import studentsRouter from '../routes/students';
import { academicsRouter } from '../routes/academics';
import { workspaceRouter } from '../routes/workspace';
import rolesRouter from '../routes/roles';
import { computeSectorGrade } from '../../src/services/sectorConfig';

export interface V9TestResult {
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

export async function runV9ThreeSectorSuite(): Promise<V9TestResult[]> {
  const results: V9TestResult[] = [];
  const assert = (cond: boolean, category: string, id: string, name: string, details: string) => {
    results.push({ category, id, name, status: cond ? 'PASS' : 'FAIL', details });
  };

  console.log('\n================================================================');
  console.log('🎓 RUNNING SCHOOLSOUL OS V9.0 THREE-SECTOR UNIVERSAL EDUCATION SUITE');
  console.log('================================================================\n');

  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const preTestRaw = fs.existsSync(dbPath) ? fs.readFileSync(dbPath, 'utf-8') : null;

  let server: http.Server | null = null;

  try {
    await initServerDatabase();

    // =========================================================================
    // 1. SCHEMA 2026.9.0 IDEMPOTENT MIGRATION & NON-DESTRUCTIVE ROLLBACK
    // =========================================================================
    const migDb = readServerDB();
    const initialStudents = (migDb.students || []).length;
    const initialUsers = (migDb.users || []).length;
    const initialPayments = (migDb.paymentRecords || []).length;

    runServerMigrations(migDb);
    const migIdem = runServerMigrations(migDb);
    const verApplied = migDb.schemaVersion;
    const rbRes = rollbackLastMigration(migDb);
    const verAfterRb = migDb.schemaVersion;
    const studentsAfterRb = (migDb.students || []).length;
    const usersAfterRb = (migDb.users || []).length;
    const paymentsAfterRb = (migDb.paymentRecords || []).length;
    const migReapply = runServerMigrations(migDb);
    writeServerDB(migDb);

    assert(
      verApplied === CURRENT_SCHEMA_VERSION &&
        verApplied === '2026.9.0' &&
        migIdem.migrated === false &&
        rbRes.success &&
        verAfterRb === '2026.8.0' &&
        studentsAfterRb === initialStudents &&
        usersAfterRb === initialUsers &&
        paymentsAfterRb === initialPayments &&
        migDb.schemaVersion === '2026.9.0' &&
        migReapply.migrated === true,
      'Migration & Schema',
      'V9-MIG-01',
      'V9.0 Schema 2026.9.0 Idempotent Migration & Non-Destructive Rollback',
      `Applied=${verApplied}, RolledBack=${verAfterRb}, Reapplied=${migDb.schemaVersion}, Preserved=${studentsAfterRb} students, ${usersAfterRb} users, ${paymentsAfterRb} payments.`
    );

    // =========================================================================
    // BOOT EPHEMERAL EXPRESS APP WITH ALL V9 ROUTERS
    // =========================================================================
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
    app.use('/api/workspace', workspaceRouter);
    app.use('/api/roles', rolesRouter);

    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // =========================================================================
    // SEED ISOLATED SECTOR-SCOPED TEST TENANTS & ACTORS (SAFE: RESTORED IN FINALLY)
    // =========================================================================
    const db = readServerDB();
    const priTenantId = 'v9-tenant-pri';
    const secTenantId = 'v9-tenant-sec';
    const tenantId = 'v9-tenant-he';
    const now = new Date().toISOString();

    const v9Users = [
      { id: 'v9-u-pri-admin', schoolId: priTenantId, username: 'v9_pri_admin', fullName: 'V9 Primary Admin', role: 'Administrator', status: 'Active' },
      { id: 'v9-u-sec-admin', schoolId: secTenantId, username: 'v9_sec_admin', fullName: 'V9 Secondary Admin', role: 'Administrator', status: 'Active' },
      { id: 'v9-u-admin', schoolId: tenantId, username: 'v9_admin', fullName: 'V9 Institutional Admin', role: 'Administrator', status: 'Active' },
      { id: 'v9-u-registrar', schoolId: tenantId, username: 'v9_registrar', fullName: 'V9 Academic Registrar', role: 'Academic Registrar', status: 'Active' },
      { id: 'v9-u-bursar', schoolId: tenantId, username: 'v9_bursar', fullName: 'V9 Bursar', role: 'Bursar', status: 'Active' },
      { id: 'v9-u-student', schoolId: tenantId, username: 'v9_student', fullName: 'Nakato Grace V9', role: 'Student', status: 'Active', matchedStudentId: '' },
    ];
    db.users = (db.users || []).filter((u: any) => !String(u.id || '').startsWith('v9-u-'));
    for (const u of v9Users) {
      db.users.push({ email: `${u.username}@v9test.ug`, passwordHash: 'test', createdAt: now, updatedAt: now, ...u } as any);
    }
    writeServerDB(db);

    const tokPriAdmin = generateJWT({ id: 'v9-u-pri-admin', username: 'v9_pri_admin', role: 'Administrator', schoolId: priTenantId, fullName: 'V9 Primary Admin' });
    const tokSecAdmin = generateJWT({ id: 'v9-u-sec-admin', username: 'v9_sec_admin', role: 'Administrator', schoolId: secTenantId, fullName: 'V9 Secondary Admin' });
    const tokAdmin = generateJWT({ id: 'v9-u-admin', username: 'v9_admin', role: 'Administrator', schoolId: tenantId, fullName: 'V9 Institutional Admin' });
    const tokRegistrar = generateJWT({ id: 'v9-u-registrar', username: 'v9_registrar', role: 'Academic Registrar', schoolId: tenantId, fullName: 'V9 Academic Registrar' });
    const tokBursar = generateJWT({ id: 'v9-u-bursar', username: 'v9_bursar', role: 'Bursar', schoolId: tenantId, fullName: 'V9 Bursar' });
    const tokStudent = generateJWT({ id: 'v9-u-student', username: 'v9_student', role: 'Student', schoolId: tenantId, fullName: 'Nakato Grace V9' });

    // =========================================================================
    // 2. SECTOR 1 — PRIMARY EDUCATION (NURSERY_PRIMARY)
    // =========================================================================
    const putPrimary = await apiReq(baseUrl, 'PUT', '/api/sector/config', tokPriAdmin, {
      educationSector: 'PRIMARY',
      institutionSubType: 'NURSERY_PRIMARY',
      supportedSectors: ['PRIMARY'],
      academicPeriodSystem: 'TERMS',
      gradingModel: 'PRIMARY_COMPETENCY_AND_PLE',
      enableALevelCombinations: false,
    });
    const getPrimary = await apiReq(baseUrl, 'GET', '/api/sector/config', tokPriAdmin);
    const pleTop = computeSectorGrade(88, 100, 'PRIMARY_COMPETENCY_AND_PLE', 50);
    const pleFail = computeSectorGrade(25, 100, 'PRIMARY_COMPETENCY_AND_PLE', 50);

    assert(
      putPrimary.status === 200 &&
        getPrimary.status === 200 &&
        getPrimary.data?.sector === 'PRIMARY' &&
        getPrimary.data?.subType === 'NURSERY_PRIMARY' &&
        getPrimary.data?.terminology?.learnerSingular === 'Pupil' &&
        getPrimary.data?.terminology?.learnerPlural === 'Pupils' &&
        getPrimary.data?.terminology?.isPrimary === true &&
        getPrimary.data?.terminology?.isHigherEd === false &&
        getPrimary.data?.rulesConfig?.enableALevelCombinations === false &&
        pleTop.letterGrade === 'D1' &&
        pleTop.passed === true &&
        pleFail.letterGrade === 'F9' &&
        pleFail.passed === false,
      'Sector 1: Primary Education',
      'V9-SEC-01',
      'Primary Sector Configuration, Pupil Terminology & PLE Competency Grading',
      `Sector=${getPrimary.data?.sector}, Learner=${getPrimary.data?.terminology?.learnerSingular}, ALevel=${getPrimary.data?.rulesConfig?.enableALevelCombinations}, PLE88=${pleTop.letterGrade}, PLE25=${pleFail.letterGrade}.`
    );

    // =========================================================================
    // 3. SECTOR 2 — SECONDARY EDUCATION (O_AND_A_LEVEL)
    // =========================================================================
    const putSecondary = await apiReq(baseUrl, 'PUT', '/api/sector/config', tokSecAdmin, {
      educationSector: 'SECONDARY',
      institutionSubType: 'O_AND_A_LEVEL',
      supportedSectors: ['SECONDARY'],
      academicPeriodSystem: 'TERMS',
      gradingModel: 'UGANDA_UNEB_AND_CBC',
      enableALevelCombinations: true,
    });
    const getSecondary = await apiReq(baseUrl, 'GET', '/api/sector/config', tokSecAdmin);
    const unebDist = computeSectorGrade(86, 100, 'UGANDA_UNEB_AND_CBC', 45);
    const unebPass = computeSectorGrade(47, 100, 'UGANDA_UNEB_AND_CBC', 45);

    assert(
      putSecondary.status === 200 &&
        getSecondary.status === 200 &&
        getSecondary.data?.sector === 'SECONDARY' &&
        getSecondary.data?.subType === 'O_AND_A_LEVEL' &&
        getSecondary.data?.terminology?.learnerSingular === 'Student' &&
        getSecondary.data?.terminology?.periodSingular === 'Term' &&
        getSecondary.data?.terminology?.isSecondary === true &&
        getSecondary.data?.rulesConfig?.enableALevelCombinations === true &&
        unebDist.letterGrade === 'D1' &&
        unebPass.letterGrade === 'C6' &&
        unebPass.passed === true,
      'Sector 2: Secondary Education',
      'V9-SEC-02',
      'Secondary Sector Configuration, O/A-Level Combinations Flag & UNEB/CBC Grading',
      `Sector=${getSecondary.data?.sector}, ALevel=${getSecondary.data?.rulesConfig?.enableALevelCombinations}, UNEB86=${unebDist.letterGrade}, UNEB47=${unebPass.letterGrade}.`
    );

    // =========================================================================
    // 4. SECTOR 3 — HIGHER EDUCATION & TVET FULL E2E WORKFLOW
    // =========================================================================
    const putHe = await apiReq(baseUrl, 'PUT', '/api/sector/config', tokAdmin, {
      educationSector: 'HIGHER_EDUCATION',
      institutionSubType: 'UNIVERSITY',
      supportedSectors: ['HIGHER_EDUCATION'],
      academicPeriodSystem: 'SEMESTERS',
      gradingModel: 'HIGHER_ED_GPA_5_0',
      enableALevelCombinations: false,
      enableHigherEdRoles: true,
    });
    const getHe = await apiReq(baseUrl, 'GET', '/api/sector/config', tokAdmin);
    const heRolesInDb = (readServerDB().roles || []).map((r: any) => r.name);

    assert(
      putHe.status === 200 &&
        getHe.data?.sector === 'HIGHER_EDUCATION' &&
        getHe.data?.higherEdRolesEnabled === true &&
        getHe.data?.terminology?.isHigherEd === true &&
        getHe.data?.terminology?.periodPlural === 'Semesters' &&
        getHe.data?.terminology?.unitPlural === 'Course Catalogue' &&
        heRolesInDb.includes('Vice Chancellor') &&
        heRolesInDb.includes('Academic Registrar') &&
        heRolesInDb.includes('Dean'),
      'Sector 3: Higher Education & TVET',
      'V9-HE-01',
      'Higher Education Activation, Semester Terminology & Optional Role Catalog',
      `Sector=${getHe.data?.sector}, RolesEnabled=${getHe.data?.higherEdRolesEnabled}, Periods=${getHe.data?.terminology?.periodPlural}.`
    );

    // Create Campus, Faculty, Programme, and Courses
    const campusRes = await apiReq(baseUrl, 'POST', '/api/higher-ed/campuses', tokRegistrar, {
      code: 'MAIN-KLA',
      name: 'Main Campus Kampala',
      location: 'Kampala Central',
      isMain: true,
    });
    const facultyRes = await apiReq(baseUrl, 'POST', '/api/higher-ed/faculties', tokRegistrar, {
      code: 'FCE',
      name: 'Faculty of Computing & Engineering',
      campusId: campusRes.data?.campus?.id,
      deanName: 'Prof. Ssemogerere D.',
    });
    const progRes = await apiReq(baseUrl, 'POST', '/api/higher-ed/programmes', tokRegistrar, {
      programmeCode: 'BSC-CS-V9',
      programmeName: 'Bachelor of Science in Computer Science',
      facultyId: facultyRes.data?.faculty?.id,
      facultyName: facultyRes.data?.faculty?.name,
      awardLevel: 'Bachelor Degree',
      durationYears: 3,
      minimumCredits: 8,
      gradingModel: 'HIGHER_ED_GPA_5_0',
      studyModes: ['Full-Time', 'Weekend'],
    });
    const prog = progRes.data?.programme;

    const crs1Res = await apiReq(baseUrl, 'POST', '/api/higher-ed/courses', tokRegistrar, {
      courseCode: 'CSC1101',
      courseTitle: 'Foundations of Computer Science',
      creditUnits: 4,
      programmeId: prog?.id,
      programmeName: prog?.programmeName,
      facultyId: facultyRes.data?.faculty?.id,
      department: 'Computer Science',
      studyLevel: 'Year 1 - Semester 1',
      classification: 'Core',
      prerequisites: [],
    });
    const crs2Res = await apiReq(baseUrl, 'POST', '/api/higher-ed/courses', tokRegistrar, {
      courseCode: 'CSC2101',
      courseTitle: 'Algorithms & Data Structures',
      creditUnits: 4,
      programmeId: prog?.id,
      programmeName: prog?.programmeName,
      facultyId: facultyRes.data?.faculty?.id,
      department: 'Computer Science',
      studyLevel: 'Year 2 - Semester 1',
      classification: 'Core',
      prerequisites: ['CSC1101'],
    });
    const crs3Res = await apiReq(baseUrl, 'POST', '/api/higher-ed/courses', tokRegistrar, {
      courseCode: 'CSC1102',
      courseTitle: 'Discrete Mathematics',
      creditUnits: 4,
      programmeId: prog?.id,
      programmeName: prog?.programmeName,
      facultyId: facultyRes.data?.faculty?.id,
      department: 'Computer Science',
      studyLevel: 'Year 1 - Semester 1',
      classification: 'Core',
      prerequisites: [],
    });

    assert(
      campusRes.status === 201 &&
        facultyRes.status === 201 &&
        progRes.status === 201 &&
        crs1Res.status === 201 &&
        crs2Res.status === 201 &&
        crs3Res.status === 201 &&
        (crs2Res.data?.course?.prerequisites || []).includes('CSC1101'),
      'Sector 3: Higher Education & TVET',
      'V9-HE-02',
      'Campus, Faculty, Programme & Prerequisite-Linked Course Catalogue Creation',
      `Campus=${campusRes.status}, Faculty=${facultyRes.status}, Programme=${prog?.programmeCode}, Courses=[CSC1101,CSC2101,CSC1102].`
    );

    // Higher-Ed Admissions Workflow: Enquiry -> Offer Issued -> Accepted -> Matriculated (Enroll)
    const admCreate = await apiReq(baseUrl, 'POST', '/api/admissions', tokRegistrar, {
      applicantFirstName: 'Grace',
      applicantLastName: 'Nakato V9',
      dateOfBirth: '2005-04-14',
      gender: 'Female',
      appliedGrade: 'Year 1 - Semester 1',
      residenceType: 'Day',
      status: 'Enquiry',
      stage: 'Enquiry',
      educationSector: 'HIGHER_EDUCATION',
      programmeId: prog?.id,
      programmeName: prog?.programmeName,
      facultyName: facultyRes.data?.faculty?.name,
      campusName: campusRes.data?.campus?.name,
      studyMode: 'Full-Time',
      guardianName: 'Sponsor Mugisha',
      guardianPhone: '+256772123456',
      guardianRelationship: 'Sponsor',
    });
    const appId = admCreate.data?.application?.id;
    const offerRes = await apiReq(baseUrl, 'PUT', `/api/admissions/${appId}`, tokRegistrar, {
      status: 'Offer Issued',
      stage: 'Offer',
    });
    const acceptRes = await apiReq(baseUrl, 'PUT', `/api/admissions/${appId}`, tokRegistrar, {
      status: 'Accepted',
      stage: 'Accepted',
    });
    const enrollRes = await apiReq(baseUrl, 'POST', `/api/admissions/${appId}/enroll`, tokRegistrar, {
      classGrade: 'Year 1 - Semester 1',
      stream: 'Full-Time',
      programmeId: prog?.id,
      programmeName: prog?.programmeName,
      facultyName: facultyRes.data?.faculty?.name,
      campusName: campusRes.data?.campus?.name,
      studyMode: 'Full-Time',
    });
    const enrolledStudent = enrollRes.data?.student;

    // Bind v9-u-student to enrolledStudent so student-scoped RBAC checks match cleanly
    const dbLink = readServerDB();
    const stuUser = (dbLink.users || []).find((u: any) => u.id === 'v9-u-student');
    if (stuUser && enrolledStudent) {
      stuUser.matchedStudentId = enrolledStudent.id;
      stuUser.studentIdOrLin = enrolledStudent.admissionNumber;
      writeServerDB(dbLink);
    }

    assert(
      admCreate.status === 200 &&
        offerRes.status === 200 &&
        offerRes.data?.application?.status === 'Offer Issued' &&
        acceptRes.data?.application?.status === 'Accepted' &&
        enrollRes.status === 200 &&
        Boolean(enrolledStudent?.id) &&
        enrolledStudent?.programmeId === prog?.id,
      'Higher-Ed Admissions',
      'V9-HE-03',
      'Higher-Ed Admissions Lifecycle (Enquiry -> Offer Issued -> Accepted -> Matriculated)',
      `AppId=${appId}, StudentId=${enrolledStudent?.id}, Programme=${enrolledStudent?.programmeName}.`
    );

    // Prerequisite block + Credit-cap block + Grading + GPA 5.0 / 4.0 / TVET Competency + Degree Audit
    const prereqBlock = await apiReq(baseUrl, 'POST', '/api/higher-ed/registrations', tokRegistrar, {
      studentId: enrolledStudent.id,
      courseId: crs2Res.data.course.id,
      academicYear: '2026',
      semester: 'Semester 1',
    });

    const tightCap = await apiReq(baseUrl, 'PUT', '/api/rules-engine', tokAdmin, {
      maxCreditsPerSemester: 6,
      minCreditsPerSemester: 3,
      graduationMinimumCredits: 8,
    });
    const regCrs1 = await apiReq(baseUrl, 'POST', '/api/higher-ed/registrations', tokRegistrar, {
      studentId: enrolledStudent.id,
      courseId: crs1Res.data.course.id,
      academicYear: '2026',
      semester: 'Semester 1',
    });
    const creditCapBlock = await apiReq(baseUrl, 'POST', '/api/higher-ed/registrations', tokRegistrar, {
      studentId: enrolledStudent.id,
      courseId: crs3Res.data.course.id,
      academicYear: '2026',
      semester: 'Semester 1',
    });
    // Restore standard credit cap
    await apiReq(baseUrl, 'PUT', '/api/rules-engine', tokAdmin, {
      maxCreditsPerSemester: 24,
      minCreditsPerSemester: 3,
      graduationMinimumCredits: 8,
    });

    // Grade CSC1101 -> pass (85 => A, 5.0 GP)
    const grade1 = await apiReq(
      baseUrl,
      'POST',
      `/api/higher-ed/registrations/${regCrs1.data.registration.id}/grade`,
      tokRegistrar,
      { score: 85 }
    );
    // Now CSC2101 prerequisite is satisfied -> register & grade (75 => B+, 4.5 GP)
    const regCrs2 = await apiReq(baseUrl, 'POST', '/api/higher-ed/registrations', tokRegistrar, {
      studentId: enrolledStudent.id,
      courseId: crs2Res.data.course.id,
      academicYear: '2026',
      semester: 'Semester 2',
    });
    const grade2 = await apiReq(
      baseUrl,
      'POST',
      `/api/higher-ed/registrations/${regCrs2.data.registration.id}/grade`,
      tokRegistrar,
      { score: 75 }
    );

    const auditRes = await apiReq(
      baseUrl,
      'GET',
      `/api/higher-ed/students/${enrolledStudent.id}/degree-audit`,
      tokRegistrar
    );
    const gpa4Sample = computeSectorGrade(86, 100, 'HIGHER_ED_GPA_4_0', 50);
    const tvetComp = computeSectorGrade(72, 100, 'TVET_COMPETENCY_BASED', 50);
    const tvetNyc = computeSectorGrade(42, 100, 'TVET_COMPETENCY_BASED', 50);

    assert(
      prereqBlock.status === 400 &&
        prereqBlock.data?.code === 'PREREQUISITE_NOT_MET' &&
        tightCap.status === 200 &&
        regCrs1.status === 201 &&
        creditCapBlock.status === 400 &&
        creditCapBlock.data?.code === 'CREDIT_LIMIT_EXCEEDED' &&
        grade1.status === 200 &&
        grade1.data?.computed?.gradePoint === 5.0 &&
        regCrs2.status === 201 &&
        grade2.status === 200 &&
        grade2.data?.computed?.gradePoint === 4.5 &&
        auditRes.status === 200 &&
        auditRes.data?.audit?.earnedCredits === 8 &&
        auditRes.data?.audit?.cgpa === 4.75 &&
        auditRes.data?.audit?.eligibleForGraduation === true &&
        gpa4Sample.gradePoint === 4.0 &&
        tvetComp.letterGrade === 'COMP' &&
        tvetNyc.letterGrade === 'NYC',
      'Course Registration, GPA & Degree Audit',
      'V9-HE-04',
      'Prerequisites, Semester Credit Limit, GPA 5.0/4.0, TVET Competency & Graduation Audit',
      `PrereqBlock=${prereqBlock.data?.code}, CreditCap=${creditCapBlock.data?.code}, CGPA=${auditRes.data?.audit?.cgpa}, GradEligible=${auditRes.data?.audit?.eligibleForGraduation}, TVET=[${tvetComp.letterGrade}/${tvetNyc.letterGrade}].`
    );

    // Research Supervision, Internships, TVET Workshops, Official Transcript & Unified Document
    const resSup = await apiReq(baseUrl, 'POST', '/api/higher-ed/research', tokRegistrar, {
      studentId: enrolledStudent.id,
      title: 'Offline-Resilient Educational Telemetry for East African Campuses',
      researchType: 'Undergraduate Dissertation',
      supervisorName: 'Dr. Mugisha K.',
      stage: 'Data Collection',
      progressPercent: 60,
    });
    const internRes = await apiReq(baseUrl, 'POST', '/api/higher-ed/internships', tokRegistrar, {
      studentId: enrolledStudent.id,
      hostOrganization: 'Kampala Systems Lab',
      industrySupervisor: 'Eng. Namuli',
      academicSupervisor: 'Dr. Mugisha K.',
      competencyOutcome: 'Competent',
    });
    const tvetWs = await apiReq(baseUrl, 'POST', '/api/higher-ed/tvet-workshops', tokRegistrar, {
      code: 'NET-LAB-01',
      workshopName: 'Structured Cabling & Embedded Systems Lab',
      tradeArea: 'ICT & Electronics',
      capacity: 30,
      safetyCompliant: true,
    });
    const transcriptRes = await apiReq(
      baseUrl,
      'GET',
      `/api/higher-ed/transcript/${enrolledStudent.id}`,
      tokRegistrar
    );
    const udocRes = await apiReq(baseUrl, 'POST', '/api/higher-ed/documents', tokRegistrar, {
      studentId: enrolledStudent.id,
      documentType: 'Official Academic Transcript',
      summaryTitle: 'BSc Computer Science Verified Transcript',
      detailsText: `Earned ${auditRes.data?.audit?.earnedCredits} CU with CGPA ${auditRes.data?.audit?.cgpa}`,
    });

    assert(
      resSup.status === 201 &&
        internRes.status === 201 &&
        tvetWs.status === 201 &&
        transcriptRes.status === 200 &&
        String(transcriptRes.data?.verificationCode || '').startsWith('TR-') &&
        udocRes.status === 201 &&
        String(udocRes.data?.document?.verificationHash || '').startsWith('SS-DOC-'),
      'Higher-Ed Research, TVET & Credentials',
      'V9-HE-05',
      'Research Supervision, Internship Placement, TVET Workshop, Verified Transcript & Document Issuance',
      `Research=${resSup.status}, Intern=${internRes.status}, TVET=${tvetWs.status}, Transcript=${transcriptRes.data?.verificationCode}, Doc=${udocRes.data?.document?.verificationHash}.`
    );

    // =========================================================================
    // 5. RULES ENGINE ADVISORY EVALUATION (HUMAN REVIEW REQUIRED, NO AUTO-BLOCK)
    // =========================================================================
    const dbRulesSeed = readServerDB();
    if (!Array.isArray(dbRulesSeed.studentAttendance)) dbRulesSeed.studentAttendance = [];
    dbRulesSeed.studentAttendance.push(
      { id: 'v9-att-1', schoolId: tenantId, studentId: enrolledStudent.id, date: '2026-03-01', status: 'Absent' },
      { id: 'v9-att-2', schoolId: tenantId, studentId: enrolledStudent.id, date: '2026-03-02', status: 'Absent' }
    );
    if (!Array.isArray(dbRulesSeed.studentFeeAccounts)) dbRulesSeed.studentFeeAccounts = [];
    dbRulesSeed.studentFeeAccounts.push({
      id: 'v9-fee-1',
      schoolId: tenantId,
      studentId: enrolledStudent.id,
      outstandingBalanceUGX: 350000,
    });
    writeServerDB(dbRulesSeed);

    const evalRes = await apiReq(baseUrl, 'POST', '/api/rules-engine/evaluate-eligibility', tokRegistrar, {
      studentId: enrolledStudent.id,
    });

    assert(
      evalRes.status === 200 &&
        evalRes.data?.requiresHumanReview === true &&
        evalRes.data?.eligibleByRules === false &&
        Array.isArray(evalRes.data?.flags) &&
        evalRes.data.flags.some((f: any) => f.rule === 'ATTENDANCE_EXAM_THRESHOLD' && f.status === 'REVIEW_REQUIRED') &&
        evalRes.data.flags.some((f: any) => f.rule === 'FEE_CLEARANCE_EXAMS' && f.status === 'REVIEW_REQUIRED') &&
        String(evalRes.data?.decisionNote || '').toLowerCase().includes('human'),
      'Rules Engine Advisory Guardrail',
      'V9-RUL-01',
      'Advisory Eligibility Evaluation Flags Human Review Without Auto-Blocking',
      `HumanReview=${evalRes.data?.requiresHumanReview}, Eligible=${evalRes.data?.eligibleByRules}, Flags=${evalRes.data?.flags?.map((f: any) => `${f.rule}:${f.status}`).join(',')}.`
    );

    // =========================================================================
    // 6. REGULATIONS LIFECYCLE & CROSS-ROLE RBAC BOUNDARIES
    // =========================================================================
    const regDraft = await apiReq(baseUrl, 'POST', '/api/regulations', tokRegistrar, {
      title: 'University Examination Integrity Statute V9',
      category: 'Examinations & Assessment',
      content: 'All candidates must present institutional ID and signed examination cards before entering assessment halls.',
      audience: ['Students', 'Staff'],
      requiresAcknowledgement: true,
      sectorScope: 'HIGHER_EDUCATION',
      status: 'Draft',
    });
    const regId = regDraft.data?.regulation?.id;
    const regSubmit = await apiReq(baseUrl, 'POST', `/api/regulations/${regId}/submit-approval`, tokRegistrar, {});
    const regApprove = await apiReq(baseUrl, 'POST', `/api/regulations/${regId}/approve`, tokAdmin, {
      note: 'Approved by Senate for Semester 1',
    });
    const regAckStudent = await apiReq(baseUrl, 'POST', `/api/regulations/${regId}/acknowledge`, tokStudent, {});
    const regCompliance = await apiReq(baseUrl, 'GET', '/api/regulations/compliance-report', tokAdmin);

    // Cross-role negative RBAC boundary checks
    const studentCreateCourse = await apiReq(baseUrl, 'POST', '/api/higher-ed/courses', tokStudent, {
      courseCode: 'HACK101',
      courseTitle: 'Unauthorized Course',
    });
    const bursarEditRules = await apiReq(baseUrl, 'PUT', '/api/rules-engine', tokBursar, {
      passMarkPercent: 10,
    });
    const studentEditSector = await apiReq(baseUrl, 'PUT', '/api/sector/config', tokStudent, {
      educationSector: 'PRIMARY',
    });
    const bursarPublishReg = await apiReq(baseUrl, 'POST', `/api/regulations/${regId}/approve`, tokBursar, {});

    assert(
      regDraft.status === 201 &&
        regSubmit.status === 200 &&
        regSubmit.data?.regulation?.status === 'Pending Approval' &&
        regApprove.status === 200 &&
        regApprove.data?.regulation?.status === 'Published' &&
        regAckStudent.status === 201 &&
        regCompliance.status === 200 &&
        Array.isArray(regCompliance.data?.report) &&
        studentCreateCourse.status === 403 &&
        bursarEditRules.status === 403 &&
        studentEditSector.status === 403 &&
        bursarPublishReg.status === 403,
      'Regulations & V9 RBAC Boundaries',
      'V9-SEC-RBAC-01',
      'Regulations Approval Lifecycle, Student Acknowledgement & Cross-Role 403 Enforcement',
      `RegLifecycle=[${regDraft.status},${regSubmit.status},${regApprove.status},${regAckStudent.status}], Denied403=[stuCrs:${studentCreateCourse.status},burRules:${bursarEditRules.status},stuSec:${studentEditSector.status},burReg:${bursarPublishReg.status}].`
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
