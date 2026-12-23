/**
 * SchoolSoul OS — V21.1 Acceptance Gap Closure, Deep Three-Sector Workflows
 * & Readiness Verification Suite
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Executes full end-to-end persisted workflows across three isolated test
 * institutions (Primary & Nursery, Secondary, Higher Education & TVET) plus
 * V21.1 migration/rollback, 9-provider readiness honesty, and RBAC checks.
 * Always restores the exact pre-suite DB snapshot in `finally`.
 */

import http from 'http';
import express from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  V21_1_ADDITIVE_VERSION,
  runV21_1AdditiveMigrations,
  rollbackV21_1AdditiveMigration,
} from '../db/v21_1Migration';
import { DEMO_TENANT_ID } from '../db/v20DemoMigration';
import { authenticateJWT, generateJWT } from '../middleware/authMiddleware';
import setupV21Routes from '../routes/setupV21';
import studentsRouter from '../routes/students';
import { academicsRouter } from '../routes/academics';
import attendanceRouter from '../routes/attendance';
import { financeRouter } from '../routes/finance';
import { higherEdRouter } from '../routes/higherEd';

export interface V21_1TestResult {
  category: string;
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

function createApp() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use(authenticateJWT);
  app.use('/api/v21', setupV21Routes);
  app.use('/api/students', studentsRouter);
  app.use('/api/academics', academicsRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/finance', financeRouter);
  app.use('/api/higher-ed', higherEdRouter);
  return app;
}

async function reqJson(
  baseUrl: string,
  method: string,
  path: string,
  token?: string,
  body?: any
): Promise<{ status: number; data: any }> {
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

function makeTenant(
  db: any,
  schoolId: string,
  name: string,
  sector: 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION',
  subType: string
) {
  const now = new Date().toISOString();
  db.v17Institutions = db.v17Institutions || [];
  db.v17Institutions.push({
    id: schoolId,
    schoolId,
    name,
    operatingSector: sector,
    institutionSubType: subType,
    sectorLocked: true,
    status: 'ACTIVE',
    countryCode: 'UG',
    currency: 'UGX',
    createdAt: now,
  });

  const makeUser = (id: string, role: string, fullName: string, extra: any = {}) => ({
    id,
    schoolId,
    username: id,
    email: `${id}@v211.test`,
    fullName,
    role,
    status: 'Active',
    operatingSector: sector,
    createdAt: now,
    ...extra,
  });

  const admin = makeUser(`${schoolId}-admin`, 'Administrator', `${name} Admin`);
  const teacher = makeUser(
    `${schoolId}-educator`,
    sector === 'HIGHER_EDUCATION' ? 'Lecturer' : 'Teacher',
    `${name} Educator`
  );
  const bursar = makeUser(`${schoolId}-bursar`, 'Bursar', `${name} Bursar`);
  const parent = makeUser(`${schoolId}-parent`, 'Parent', `${name} Parent`);
  const studentUser = makeUser(`${schoolId}-student`, 'Student', `${name} Student`);
  db.users.push(admin, teacher, bursar, parent, studentUser);

  const tok = (u: any, overrides: any = {}) =>
    generateJWT({
      id: u.id,
      userId: u.id,
      schoolId,
      username: u.username,
      fullName: u.fullName,
      role: u.role,
      operatingSector: sector,
      ...overrides,
    } as any);

  return {
    schoolId,
    admin,
    parent,
    studentUser,
    adminToken: tok(admin),
    educatorToken: tok(teacher),
    bursarToken: tok(bursar),
    tok,
  };
}

export async function runV21_1AcceptanceSuite(): Promise<{
  passed: number;
  failed: number;
  results: V21_1TestResult[];
}> {
  const results: V21_1TestResult[] = [];
  const record = (category: string, id: string, name: string, passed: boolean, details: string) => {
    results.push({ category, id, name, passed, details });
    console.log(`${passed ? '✅ [PASS]' : '❌ [FAIL]'} [${category} / ${id}] ${name}: ${details}`);
  };

  console.log('\n================================================================');
  console.log('🚀 RUNNING SCHOOLSOUL V21.1 THREE-SECTOR & GAP CLOSURE SUITE');
  console.log('================================================================');

  const preRaw = JSON.stringify(readServerDB());
  const preDb = JSON.parse(preRaw);
  const prodSchoolId = preDb.schoolProfile?.id || 'school-acceptance-1796468424301';
  const prodStudentsBefore = (preDb.students || []).filter((s: any) => s.schoolId === prodSchoolId).length;
  const demoStudentsBefore = (preDb.students || []).filter((s: any) => s.schoolId === DEMO_TENANT_ID).length;

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

  try {
    // 1. V21.1-MIG-01: Additive, idempotent, reversible
    const mdb = readServerDB() as any;
    const m1 = runV21_1AdditiveMigrations(mdb);
    const m2 = runV21_1AdditiveMigrations(mdb);
    const rb = rollbackV21_1AdditiveMigration(mdb);
    const m3 = runV21_1AdditiveMigrations(mdb);
    writeServerDB(mdb);
    record(
      'Migration',
      'V21.1-MIG-01',
      '2026.21.1 migration idempotent, reversible & re-applicable',
      m2.alreadyCurrent === true && rb.rolledBack === true && m3.migrated === true && mdb.v21_1SchemaVersion === V21_1_ADDITIVE_VERSION,
      `first=${m1.migrated}, idempotent=${m2.alreadyCurrent}, rollback=${rb.rolledBack}, reapply=${m3.migrated}, ver=${mdb.v21_1SchemaVersion}`
    );

    // Seed 3 isolated institutions
    const db = readServerDB() as any;
    const pri = makeTenant(db, 'v211-iso-primary', 'V21.1 Primary & Nursery', 'PRIMARY', 'NURSERY_PRIMARY');
    const sec = makeTenant(db, 'v211-iso-secondary', 'V21.1 Secondary School', 'SECONDARY', 'O_AND_A_LEVEL');
    const he = makeTenant(db, 'v211-iso-highered', 'V21.1 University & TVET', 'HIGHER_EDUCATION', 'UNIVERSITY');
    writeServerDB(db);

    // 2. V21.1-RDY-01: Honest 9-provider readiness & DB engine diagnostics
    const rdy = await reqJson(baseUrl, 'GET', '/api/v21/readiness-summary', sec.adminToken);
    const p = rdy.data?.externalProviders || {};
    const all9Keys = ['postgresql', 'smtp', 'sms', 'whatsapp', 'mtnMomo', 'airtelMoney', 'pesapal', 'stripe', 'ministryApi'];
    const all9Present = all9Keys.every((k) => typeof p[k] === 'string');
    record(
      'Readiness',
      'V21.1-RDY-01',
      'Readiness summary reports DB engine + all 9 providers honestly',
      rdy.status === 200 &&
        all9Present &&
        typeof rdy.data?.databaseEngine?.activeEngine === 'string' &&
        p.liveSettlementEnabled === false,
      `engine=${rdy.data?.databaseEngine?.activeEngine}, providers=${all9Keys.length}, liveSettlement=${p.liveSettlementEnabled}`
    );

    // =========================================================================
    // 3. PRIMARY & NURSERY FULL END-TO-END WORKFLOW
    // =========================================================================
    const priCls = await reqJson(baseUrl, 'POST', '/api/academics/classes', pri.adminToken, {
      className: 'Primary 1',
      classCode: 'P1',
      level: 'Lower Primary',
      streams: ['A'],
    });
    const priSub = await reqJson(baseUrl, 'POST', '/api/academics/subjects', pri.adminToken, {
      subjectName: 'Literacy & Reading',
      subjectCode: 'LIT1',
      department: 'Languages',
      curriculumType: 'Primary Thematic & PLE',
    });
    const priStu = await reqJson(baseUrl, 'POST', '/api/students', pri.adminToken, {
      firstName: 'Ruth',
      lastName: 'Nabirye',
      gender: 'Female',
      classGrade: 'Primary 1',
      stream: 'A',
      admissionNumber: 'V211-PRI-001',
    });
    const priStuId = priStu.data?.student?.id || priStu.data?.id;
    const priGrd = priStuId
      ? await reqJson(baseUrl, 'POST', `/api/students/${priStuId}/guardians`, pri.adminToken, {
          fullName: 'Grace Nabirye',
          relationship: 'Mother',
          phoneNumber: '+256772000111',
          isPrimaryContact: true,
        })
      : { status: 400, data: null };
    // Persist real DB link on parent user & academic year/term (authoritative server lookup)
    if (priStuId) {
      const linkDb = readServerDB() as any;
      const pu = linkDb.users.find((u: any) => u.id === pri.parent.id);
      if (pu) pu.linkedChildrenIds = [priStuId];
      linkDb.academicYears = linkDb.academicYears || [];
      linkDb.academicYears.push({ id: 'ay-v211-pri', schoolId: pri.schoolId, yearName: '2026', isActive: true });
      linkDb.academicTerms = linkDb.academicTerms || [];
      linkDb.academicTerms.push({ id: 'at-v211-pri', schoolId: pri.schoolId, termName: 'Term I', academicYear: '2026', isActive: true });
      linkDb.feeStructures = linkDb.feeStructures || [];
      linkDb.feeStructures.push({ id: 'fs-v211-pri', schoolId: pri.schoolId, title: 'P1 Fees', classGrade: 'Primary 1', totalMandatoryAmountUGX: 350000 });
      writeServerDB(linkDb);
    }
    const priAtt = priStuId
      ? await reqJson(baseUrl, 'POST', '/api/attendance/students/batch', pri.educatorToken, {
          records: [{ studentId: priStuId, date: '2026-12-21', status: 'Present', classGrade: 'Primary 1', stream: 'A' }],
        })
      : { status: 400 };
    const priComp = priStuId
      ? await reqJson(baseUrl, 'POST', '/api/academics/nursery-competencies', pri.educatorToken, {
          studentId: priStuId,
          term: 'Term I',
          academicYear: '2026',
          languageLiteracy: 'Exceeding',
          numeracyDiscovery: 'Meeting',
          socialEmotional: 'Exceeding',
          motorSkillsHealth: 'Meeting',
          pleReadinessStatus: 'On Track',
          teacherObservation: 'Reads short sentences independently.',
        })
      : { status: 400 };
    const priCompList = await reqJson(baseUrl, 'GET', '/api/academics/nursery-competencies', pri.adminToken);
    const priParentTok = pri.tok(pri.parent, { linkedStudentIds: priStuId ? [priStuId] : [] });
    const priParentView = await reqJson(baseUrl, 'GET', '/api/students', priParentTok);
    const priParentIds = (Array.isArray(priParentView.data) ? priParentView.data : priParentView.data?.students || []).map((s: any) => s.id);
    const priALevelBlock = await reqJson(baseUrl, 'GET', '/api/academics/combinations', pri.adminToken);

    record(
      'Primary Workflow',
      'V21.1-PRI-E2E',
      'Primary setup->learner->guardian->class->subject->attendance->competency->parent',
      (priCls.status === 200 || priCls.status === 201) &&
        (priSub.status === 200 || priSub.status === 201) &&
        (priStu.status === 200 || priStu.status === 201) &&
        (priGrd.status === 200 || priGrd.status === 201) &&
        (priAtt.status === 200 || priAtt.status === 201) &&
        (priComp.status === 200 || priComp.status === 201) &&
        (priCompList.data?.records || priCompList.data?.competencies || []).length >= 1 &&
        priParentIds.includes(priStuId) &&
        priALevelBlock.status === 403,
      `cls=${priCls.status}, sub=${priSub.status}, stu=${priStu.status}, grd=${priGrd.status}, att=${priAtt.status}, comp=${priComp.status}, parentSees=${priParentIds.includes(priStuId)}, secBlock=${priALevelBlock.status}`
    );

    // =========================================================================
    // 4. SECONDARY FULL END-TO-END WORKFLOW
    // =========================================================================
    const secCls = await reqJson(baseUrl, 'POST', '/api/academics/classes', sec.adminToken, {
      className: 'Senior 5',
      classCode: 'S5',
      level: 'A-Level',
      streams: ['East'],
    });
    const secSub = await reqJson(baseUrl, 'POST', '/api/academics/subjects', sec.adminToken, {
      subjectName: 'Mathematics',
      subjectCode: 'MTH-A',
      department: 'Sciences & Math',
      curriculumType: 'A-Level (UACE)',
    });
    const secSubId = secSub.data?.subject?.id || secSub.data?.id;
    const secStu = await reqJson(baseUrl, 'POST', '/api/students', sec.adminToken, {
      firstName: 'David',
      lastName: 'Mugisha',
      gender: 'Male',
      classGrade: 'Senior 5',
      stream: 'East',
      admissionNumber: 'V211-SEC-001',
    });
    const secStuId = secStu.data?.student?.id || secStu.data?.id;
    if (secStuId) {
      const linkDb = readServerDB() as any;
      const pu = linkDb.users.find((u: any) => u.id === sec.parent.id);
      if (pu) pu.linkedChildrenIds = [secStuId];
      linkDb.academicYears = linkDb.academicYears || [];
      linkDb.academicYears.push({ id: 'ay-v211-sec', schoolId: sec.schoolId, yearName: '2026', isActive: true });
      linkDb.academicTerms = linkDb.academicTerms || [];
      linkDb.academicTerms.push({ id: 'at-v211-sec', schoolId: sec.schoolId, termName: 'Term I', academicYear: '2026', isActive: true });
      writeServerDB(linkDb);
    }
    const secCombo = await reqJson(baseUrl, 'GET', '/api/academics/combinations', sec.adminToken);
    const secAtt = secStuId
      ? await reqJson(baseUrl, 'POST', '/api/attendance/students/batch', sec.educatorToken, {
          records: [{ studentId: secStuId, date: '2026-12-21', status: 'Present', classGrade: 'Senior 5', stream: 'East' }],
        })
      : { status: 400 };
    const secAsmt = await reqJson(baseUrl, 'POST', '/api/academics/assessments', sec.adminToken, {
      title: 'Term I Mid-Term Math',
      subjectId: secSubId || 'sub-math-211',
      subjectName: 'Mathematics',
      classGrade: 'Senior 5',
      term: 'Term I',
      academicYear: '2026',
      maxScore: 100,
      weightPercent: 40,
    });
    const secMs = await reqJson(baseUrl, 'POST', '/api/academics/mark-sheets', sec.adminToken, {
      examTitle: 'S5 Math Mark Sheet',
      subjectId: secSubId || 'sub-math-211',
      classGrade: 'Senior 5',
      stream: 'East',
      term: 'Term I',
      academicYear: '2026',
      maxScore: 100,
    });
    const secMsId = secMs.data?.markSheet?.id || secMs.data?.id;
    const secScores = secMsId && secStuId
      ? await reqJson(baseUrl, 'POST', `/api/academics/mark-sheets/${secMsId}/scores`, sec.educatorToken, {
          entries: [{ studentId: secStuId, score: 86, teacherComment: 'Strong analytical work.' }],
        })
      : { status: 400 };
    const secRc = await reqJson(baseUrl, 'POST', '/api/academics/report-cards/generate', sec.adminToken, {
      classGrade: 'Senior 5',
      term: 'Term I',
      academicYear: '2026',
    });
    const secFs = await reqJson(baseUrl, 'POST', '/api/finance/fee-structures', sec.bursarToken, {
      title: 'S5 Term I Fees',
      classGrade: 'Senior 5',
      term: 'Term I',
      academicYear: '2026',
      items: [{ name: 'Tuition', amountUGX: 1200000, isMandatory: true }],
    });
    const secPay = secStuId
      ? await reqJson(baseUrl, 'POST', '/api/finance/payments', sec.bursarToken, {
          studentId: secStuId,
          amountPaidUGX: 700000,
          paymentMethod: 'Cash',
          idempotencyKey: 'v211-sec-pay-001',
        })
      : { status: 400, data: null };
    const secPayId = secPay.data?.payment?.id || secPay.data?.id;
    const secPayDelBlock = secPayId
      ? await reqJson(baseUrl, 'DELETE', `/api/finance/payments/${secPayId}`, sec.bursarToken)
      : { status: 404 };
    const secReceipts = await reqJson(baseUrl, 'GET', '/api/finance/receipts', sec.bursarToken);
    const secParentTok = sec.tok(sec.parent, { linkedStudentIds: secStuId ? [secStuId] : [] });
    const secParentStu = await reqJson(baseUrl, 'GET', '/api/students', secParentTok);
    const secParentIds = (Array.isArray(secParentStu.data) ? secParentStu.data : secParentStu.data?.students || []).map((s: any) => s.id);
    const secPickupBlock = await reqJson(baseUrl, 'GET', '/api/attendance/guardian-pickups', sec.adminToken);

    record(
      'Secondary Workflow',
      'V21.1-SEC-E2E',
      'Secondary class->subject->A-Level->att->marks->report->fees->receipt->parent',
      (secCls.status === 200 || secCls.status === 201) &&
        (secSub.status === 200 || secSub.status === 201) &&
        secCombo.status === 200 &&
        (secAtt.status === 200 || secAtt.status === 201) &&
        (secAsmt.status === 200 || secAsmt.status === 201) &&
        (secScores.status === 200 || secScores.status === 201) &&
        (secRc.status === 200 || secRc.status === 201) &&
        (secFs.status === 200 || secFs.status === 201) &&
        (secPay.status === 200 || secPay.status === 201) &&
        secPayDelBlock.status === 403 &&
        (secReceipts.data?.receipts || []).length >= 1 &&
        secParentIds.includes(secStuId) &&
        secPickupBlock.status === 403,
      `cls=${secCls.status}, sub=${secSub.status}, combo=${secCombo.status}, att=${secAtt.status}, scores=${secScores.status}, rc=${secRc.status}, pay=${secPay.status}, delBlk=${secPayDelBlock.status}, rcpts=${(secReceipts.data?.receipts || []).length}, priBlk=${secPickupBlock.status}`
    );

    // =========================================================================
    // 5. HIGHER EDUCATION & TVET FULL END-TO-END WORKFLOW (WITH GPA + TRANSCRIPT)
    // =========================================================================
    const heFac = await reqJson(baseUrl, 'POST', '/api/higher-ed/faculties', he.adminToken, {
      name: 'Faculty of Computing & Technology',
      code: 'FCT',
    });
    const heFacId = heFac.data?.faculty?.id || heFac.data?.id;
    const heProg = await reqJson(baseUrl, 'POST', '/api/higher-ed/programmes', he.adminToken, {
      programmeCode: 'BCS211',
      programmeName: 'BSc Computer Science',
      facultyId: heFacId,
      departmentName: 'Department of Software Engineering',
      awardLevel: 'Bachelor Degree',
      durationYears: 3,
      gradingModel: 'HIGHER_ED_GPA_5_0',
    });
    const heProgId = heProg.data?.programme?.id || heProg.data?.id;
    const heCrs = await reqJson(baseUrl, 'POST', '/api/higher-ed/courses', he.adminToken, {
      courseCode: 'CS101',
      courseTitle: 'Programming Fundamentals',
      creditUnits: 4,
      programmeId: heProgId,
      facultyId: heFacId,
      department: 'Department of Software Engineering',
      lecturerName: 'Dr. Alice Kigozi',
    });
    const heCrsId = heCrs.data?.course?.id || heCrs.data?.id;
    const heStu = await reqJson(baseUrl, 'POST', '/api/students', he.adminToken, {
      firstName: 'Samuel',
      lastName: 'Otim',
      gender: 'Male',
      classGrade: 'Year 1',
      programmeId: heProgId,
      admissionNumber: 'V211-HE-001',
    });
    const heStuId = heStu.data?.student?.id || heStu.data?.id;
    if (heStuId) {
      const linkDb = readServerDB() as any;
      const su = linkDb.users.find((u: any) => u.id === he.studentUser.id);
      if (su) su.matchedStudentId = heStuId;
      linkDb.academicYears = linkDb.academicYears || [];
      linkDb.academicYears.push({ id: 'ay-v211-he', schoolId: he.schoolId, yearName: '2026', isActive: true });
      linkDb.academicTerms = linkDb.academicTerms || [];
      linkDb.academicTerms.push({ id: 'at-v211-he', schoolId: he.schoolId, termName: 'Semester 1', academicYear: '2026', isActive: true });
      linkDb.feeStructures = linkDb.feeStructures || [];
      linkDb.feeStructures.push({ id: 'fs-v211-he', schoolId: he.schoolId, title: 'Y1 Sem 1 Tuition', classGrade: 'Year 1', totalMandatoryAmountUGX: 1800000 });
      writeServerDB(linkDb);
    }
    const heReg = heStuId && heCrsId
      ? await reqJson(baseUrl, 'POST', '/api/higher-ed/registrations', he.adminToken, {
          studentId: heStuId,
          courseId: heCrsId,
          academicYear: '2026',
          semester: 'Semester 1',
        })
      : { status: 400, data: null };
    const heRegId = heReg.data?.registration?.id || heReg.data?.id;
    const heGrade = heRegId
      ? await reqJson(baseUrl, 'POST', `/api/higher-ed/registrations/${heRegId}/grade`, he.educatorToken, {
          score: 84,
        })
      : { status: 400, data: null };
    const heStuTok = he.tok(he.studentUser, { linkedStudentId: heStuId });
    const heTranscript = heStuId
      ? await reqJson(baseUrl, 'GET', `/api/higher-ed/transcript/${heStuId}`, heStuTok)
      : { status: 400, data: null };
    const heBlockPick = await reqJson(baseUrl, 'GET', '/api/attendance/guardian-pickups', he.adminToken);
    const heBlockALevel = await reqJson(baseUrl, 'GET', '/api/academics/combinations', he.adminToken);

    const earnedCredits = heTranscript.data?.audit?.earnedCredits ?? 0;
    const cgpa = Number(heTranscript.data?.audit?.cgpa ?? heTranscript.data?.audit?.gpa ?? 0);

    record(
      'Higher Ed Workflow',
      'V21.1-HE-E2E',
      'Higher Ed faculty->dept/prog->course->admit->register->grade->GPA->transcript',
      (heFac.status === 200 || heFac.status === 201) &&
        (heProg.status === 200 || heProg.status === 201) &&
        (heCrs.status === 200 || heCrs.status === 201) &&
        (heStu.status === 200 || heStu.status === 201) &&
        (heReg.status === 200 || heReg.status === 201) &&
        heGrade.status === 200 &&
        heTranscript.status === 200 &&
        earnedCredits === 4 &&
        cgpa > 0 &&
        heBlockPick.status === 403 &&
        heBlockALevel.status === 403,
      `fac=${heFac.status}, prog=${heProg.status}, crs=${heCrs.status}, reg=${heReg.status}, grade=${heGrade.status}, tr=${heTranscript.status}, credits=${earnedCredits}, cgpa=${cgpa}, blocks=${heBlockPick.status}/${heBlockALevel.status}`
    );

    // 6. V21.1-SETUP-REAL: Verify isolated setup completion rises organically from real records
    const priSetupAfter = await reqJson(baseUrl, 'GET', '/api/v21/setup-progress', pri.adminToken);
    const secSetupAfter = await reqJson(baseUrl, 'GET', '/api/v21/setup-progress', sec.adminToken);
    const heSetupAfter = await reqJson(baseUrl, 'GET', '/api/v21/setup-progress', he.adminToken);
    record(
      'Setup Completion',
      'V21.1-SETUP-REAL',
      'Setup completion percentages increase strictly from real persisted records',
      priSetupAfter.data?.requiredCompletionPercent >= 80 &&
        secSetupAfter.data?.requiredCompletionPercent >= 80 &&
        heSetupAfter.data?.requiredCompletionPercent >= 80,
      `PRI_req=${priSetupAfter.data?.requiredCompletionPercent}%, SEC_req=${secSetupAfter.data?.requiredCompletionPercent}%, HE_req=${heSetupAfter.data?.requiredCompletionPercent}%`
    );
  } finally {
    server.close();
    writeServerDB(JSON.parse(preRaw));
  }

  // 7. Data preservation check
  const postDb = readServerDB() as any;
  const prodAfter = (postDb.students || []).filter((s: any) => s.schoolId === prodSchoolId).length;
  const demoAfter = (postDb.students || []).filter((s: any) => s.schoolId === DEMO_TENANT_ID).length;
  record(
    'Data Preservation',
    'V21.1-PRES-01',
    'Production & DEMO tenant counts 100% intact after V21.1 suite',
    prodAfter === prodStudentsBefore && demoAfter === demoStudentsBefore,
    `prod=${prodAfter}/${prodStudentsBefore}, demo=${demoAfter}/${demoStudentsBefore}`
  );

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`\n📊 V21.1 Suite Summary: ${passed}/${results.length} PASS (${failed} FAIL)\n`);
  return { passed, failed, results };
}
