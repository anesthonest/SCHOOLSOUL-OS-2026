/**
 * SchoolSoul OS — V21.0 Real School Deployment, Operational Completion,
 * Cross-Sector Verification & Production Readiness Suite
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Tests V21.0 requirements against real Express routes using isolated ephemeral
 * tenants and restores the clean pre-suite DB snapshot in `finally` so
 * St. Jude production records and demo-tenant-v20 remain 100% untouched.
 */

import http from 'http';
import crypto from 'crypto';
import express from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  V21_ADDITIVE_VERSION,
  runV21AdditiveMigrations,
  rollbackV21AdditiveMigration,
} from '../db/v21ProductionReadinessMigration';
import { DEMO_TENANT_ID } from '../db/v20DemoMigration';
import { authenticateJWT, generateJWT } from '../middleware/authMiddleware';
import setupV21Routes from '../routes/setupV21';
import demoV20Router from '../routes/demoV20';
import studentsRouter from '../routes/students';
import { academicsRouter } from '../routes/academics';
import attendanceRouter from '../routes/attendance';
import { financeRouter } from '../routes/finance';
import { higherEdRouter } from '../routes/higherEd';
import governanceRouter from '../routes/governance';
import syncRouter from '../routes/sync';
import backupRouter from '../routes/backup';

export interface V21TestResult {
  category: string;
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

function createV21TestApp() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));
  app.use(authenticateJWT);
  app.use('/api/v21', setupV21Routes);
  app.use('/api/demo', demoV20Router);
  app.use('/api/students', studentsRouter);
  app.use('/api/academics', academicsRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/finance', financeRouter);
  app.use('/api/higher-ed', higherEdRouter);
  app.use('/api/governance', governanceRouter);
  app.use('/api/sync', syncRouter);
  app.use('/api/backup', backupRouter);
  return app;
}

async function reqJson(
  baseUrl: string,
  method: string,
  path: string,
  token?: string,
  body?: any
): Promise<{ status: number; data: any; raw: string }> {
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
  return { status: res.status, data, raw };
}

function seedIsolatedTenant(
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

  const adminId = `${schoolId}-admin`;
  const teacherId = `${schoolId}-teacher`;
  const studentId = `${schoolId}-student-user`;
  const parentId = `${schoolId}-parent`;
  const bursarId = `${schoolId}-bursar`;

  const makeUser = (id: string, role: string, fullName: string, extra: any = {}) => ({
    id,
    schoolId,
    username: id,
    email: `${id}@isolated.test`,
    fullName,
    role,
    status: 'Active',
    operatingSector: sector,
    createdAt: now,
    ...extra,
  });

  db.users.push(
    makeUser(adminId, 'Administrator', `${name} Admin`),
    makeUser(bursarId, 'Bursar', `${name} Bursar`),
    makeUser(teacherId, sector === 'HIGHER_EDUCATION' ? 'Lecturer' : 'Teacher', `${name} Educator`),
    makeUser(studentId, 'Student', `${name} Student`, { linkedStudentId: `${schoolId}-stu-1` }),
    makeUser(parentId, 'Parent', `${name} Parent`, {
      linkedStudentIds: [`${schoolId}-stu-1`, `${schoolId}-stu-2`],
    })
  );

  db.guardians = db.guardians || [];
  db.guardians.push({
    id: `${schoolId}-grd-1`,
    schoolId,
    userId: parentId,
    fullName: `${name} Parent`,
    phone: '+256700000001',
    linkedStudentIds: [`${schoolId}-stu-1`, `${schoolId}-stu-2`],
    createdAt: now,
  });

  db.students.push(
    {
      id: `${schoolId}-stu-1`,
      studentId: `${schoolId}-stu-1`,
      schoolId,
      admissionNumber: `${schoolId.toUpperCase()}-001`,
      firstName: 'First',
      lastName: 'Learner',
      fullName: 'First Learner',
      gender: 'Female',
      classGrade: sector === 'PRIMARY' ? 'Primary 1' : sector === 'SECONDARY' ? 'Senior 1' : 'Year 1',
      stream: 'A',
      status: 'Active',
      createdAt: now,
    },
    {
      id: `${schoolId}-stu-2`,
      studentId: `${schoolId}-stu-2`,
      schoolId,
      admissionNumber: `${schoolId.toUpperCase()}-002`,
      firstName: 'Second',
      lastName: 'Learner',
      fullName: 'Second Learner',
      gender: 'Male',
      classGrade: sector === 'PRIMARY' ? 'Primary 2' : sector === 'SECONDARY' ? 'Senior 2' : 'Year 1',
      stream: 'A',
      status: 'Active',
      createdAt: now,
    },
    {
      id: `${schoolId}-stu-3`,
      studentId: `${schoolId}-stu-3`,
      schoolId,
      admissionNumber: `${schoolId.toUpperCase()}-003`,
      firstName: 'Unrelated',
      lastName: 'Learner',
      fullName: 'Unrelated Learner',
      gender: 'Male',
      classGrade: sector === 'PRIMARY' ? 'Primary 3' : sector === 'SECONDARY' ? 'Senior 3' : 'Year 2',
      stream: 'A',
      status: 'Active',
      createdAt: now,
    }
  );

  const tokenFor = (userObj: any) =>
    generateJWT({
      id: userObj.id,
      userId: userObj.id,
      schoolId,
      username: userObj.username,
      fullName: userObj.fullName,
      role: userObj.role,
      operatingSector: sector,
      linkedStudentIds: userObj.linkedStudentIds,
      linkedStudentId: userObj.linkedStudentId,
    } as any);

  const adminUser = db.users.find((u: any) => u.id === adminId);
  const bursarUser = db.users.find((u: any) => u.id === bursarId);
  const teacherUser = db.users.find((u: any) => u.id === teacherId);
  const studentUser = db.users.find((u: any) => u.id === studentId);
  const parentUser = db.users.find((u: any) => u.id === parentId);

  return {
    schoolId,
    adminToken: tokenFor(adminUser),
    bursarToken: tokenFor(bursarUser),
    teacherToken: tokenFor(teacherUser),
    studentToken: tokenFor(studentUser),
    parentToken: tokenFor(parentUser),
    stu1Id: `${schoolId}-stu-1`,
    stu2Id: `${schoolId}-stu-2`,
    stu3Id: `${schoolId}-stu-3`,
  };
}

export async function runV21ProductionReadinessSuite(): Promise<{
  passed: number;
  failed: number;
  results: V21TestResult[];
}> {
  const results: V21TestResult[] = [];
  const record = (
    category: string,
    id: string,
    name: string,
    passed: boolean,
    details: string
  ) => {
    results.push({ category, id, name, passed, details });
    const icon = passed ? '✅ [PASS]' : '❌ [FAIL]';
    console.log(`${icon} [${category} / ${id}] ${name}: ${details}`);
  };

  console.log('\n================================================================');
  console.log('🚀 RUNNING SCHOOLSOUL V21.0 PRODUCTION READINESS & ACCEPTANCE SUITE');
  console.log('================================================================');

  const preSnapshotRaw = JSON.stringify(readServerDB());
  const preDb = JSON.parse(preSnapshotRaw);
  const prodSchoolId = preDb.schoolProfile?.id || 'school-acceptance-1796468424301';
  const prodStudentsBefore = (preDb.students || []).filter(
    (s: any) => s.schoolId === prodSchoolId
  ).length;
  const demoStudentsBefore = (preDb.students || []).filter(
    (s: any) => s.schoolId === DEMO_TENANT_ID
  ).length;
  const nonDemoUsersBefore = (preDb.users || []).filter(
    (u: any) => u.schoolId !== DEMO_TENANT_ID
  ).length;

  const app = createV21TestApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. V21-MIG-01: Additive, idempotent, reversible rollback & re-apply
    const migDb = readServerDB() as any;
    const m1 = runV21AdditiveMigrations(migDb);
    const m2 = runV21AdditiveMigrations(migDb);
    const rb = rollbackV21AdditiveMigration(migDb);
    const m3 = runV21AdditiveMigrations(migDb);
    writeServerDB(migDb);
    record(
      'Migration',
      'V21-MIG-01',
      '2026.21.0 additive, idempotent & reversible',
      m2.alreadyCurrent === true &&
        rb.rolledBack === true &&
        m3.migrated === true &&
        migDb.v21SchemaVersion === V21_ADDITIVE_VERSION,
      `first=${m1.migrated}, idempotent=${m2.alreadyCurrent}, rollback=${rb.rolledBack}, reapply=${m3.migrated}, ver=${migDb.v21SchemaVersion}`
    );

    // Seed 3 isolated tenants — one per education sector
    const dbSeed = readServerDB() as any;
    const pri = seedIsolatedTenant(dbSeed, 'v21-iso-primary', 'V21 Primary Academy', 'PRIMARY', 'NURSERY_PRIMARY');
    const sec = seedIsolatedTenant(dbSeed, 'v21-iso-secondary', 'V21 Secondary College', 'SECONDARY', 'O_AND_A_LEVEL');
    const he = seedIsolatedTenant(dbSeed, 'v21-iso-highered', 'V21 Polytechnic University', 'HIGHER_EDUCATION', 'UNIVERSITY');
    writeServerDB(dbSeed);

    // 2. V21-SETUP-01: Sector-specific checklists returned accurately
    const priSetup = await reqJson(baseUrl, 'GET', '/api/v21/setup-progress', pri.adminToken);
    const secSetup = await reqJson(baseUrl, 'GET', '/api/v21/setup-progress', sec.adminToken);
    const heSetup = await reqJson(baseUrl, 'GET', '/api/v21/setup-progress', he.adminToken);
    const priKeys = (priSetup.data?.steps || []).map((s: any) => s.key);
    const secKeys = (secSetup.data?.steps || []).map((s: any) => s.key);
    const heKeys = (heSetup.data?.steps || []).map((s: any) => s.key);
    record(
      'Setup Progress',
      'V21-SETUP-01',
      'Sector-tailored setup checklist returned for all 3 sectors',
      priSetup.status === 200 &&
        secSetup.status === 200 &&
        heSetup.status === 200 &&
        priKeys.includes('primary_classes') &&
        secKeys.includes('secondary_classes') &&
        heKeys.includes('faculties_departments'),
      `PRI=${priSetup.status}(${priKeys.length} steps), SEC=${secSetup.status}(${secKeys.length} steps), HE=${heSetup.status}(${heKeys.length} steps)`
    );

    // 3. V21-SETUP-02: Save & resume incomplete setup + auth/RBAC enforcement
    const unauthSetup = await reqJson(baseUrl, 'GET', '/api/v21/setup-progress');
    const teacherPut = await reqJson(baseUrl, 'PUT', '/api/v21/setup-progress', sec.teacherToken, {
      currentStepKey: 'fee_structures',
      notes: 'Unauthorized attempt',
    });
    const saveDraft = await reqJson(baseUrl, 'PUT', '/api/v21/setup-progress', pri.adminToken, {
      currentStepKey: 'pupils_and_guardians',
      notes: 'Finish importing P3 roster tomorrow',
      deferredStepKeys: ['nursery_competencies'],
    });
    const resumeDraft = await reqJson(baseUrl, 'GET', '/api/v21/setup-progress', pri.adminToken);
    record(
      'Setup Progress',
      'V21-SETUP-02',
      'Setup save/resume persists draft and blocks unauthorized users',
      unauthSetup.status === 401 &&
        teacherPut.status === 403 &&
        saveDraft.status === 200 &&
        resumeDraft.data?.savedProgress?.currentStepKey === 'pupils_and_guardians' &&
        resumeDraft.data?.savedProgress?.deferredStepKeys?.includes('nursery_competencies'),
      `unauth=${unauthSetup.status}, teacherPut=${teacherPut.status}, save=${saveDraft.status}, resumed=${resumeDraft.data?.savedProgress?.currentStepKey}`
    );

    // 4. V21-PRI-01: Primary tenant operational workflow (class + competency + pickup)
    const priClass = await reqJson(baseUrl, 'POST', '/api/academics/classes', pri.adminToken, {
      className: 'Primary 1',
      classCode: 'P1',
      level: 'Lower Primary',
      streams: ['A'],
    });
    const priComp = await reqJson(baseUrl, 'GET', '/api/academics/nursery-competencies', pri.adminToken);
    const priPick = await reqJson(baseUrl, 'GET', '/api/attendance/guardian-pickups', pri.adminToken);
    record(
      'Primary Sector',
      'V21-PRI-01',
      'Primary class, competencies & guardian pickup endpoints operational',
      (priClass.status === 200 || priClass.status === 201) &&
        priComp.status === 200 &&
        priPick.status === 200,
      `class=${priClass.status}, competencies=${priComp.status}, pickups=${priPick.status}`
    );

    // 5. V21-PRI-02: Primary blocked from Secondary A-Level
    const priBlockALevel = await reqJson(baseUrl, 'GET', '/api/academics/combinations', pri.adminToken);
    record(
      'Cross-Sector',
      'V21-PRI-02',
      'Primary tenant blocked from Secondary A-Level routes (403)',
      priBlockALevel.status === 403,
      `status=${priBlockALevel.status}`
    );

    // 6. V21-SEC-01: Secondary class + timetable teacher/room conflict detection
    const secClass = await reqJson(baseUrl, 'POST', '/api/academics/classes', sec.adminToken, {
      className: 'Senior 1',
      classCode: 'S1',
      level: 'O-Level',
      streams: ['East'],
    });
    const tt1 = await reqJson(baseUrl, 'POST', '/api/academics/timetable', sec.adminToken, {
      classGrade: 'Senior 1',
      stream: 'East',
      dayOfWeek: 'Monday',
      periodNumber: 1,
      startTime: '08:00',
      endTime: '08:40',
      subjectId: 'sub-math-v21',
      subjectName: 'Mathematics',
      teacherId: `${sec.schoolId}-teacher`,
      teacherName: 'Mr. Okello',
      roomName: 'Room 101',
    });
    const ttConflict = await reqJson(baseUrl, 'POST', '/api/academics/timetable', sec.adminToken, {
      classGrade: 'Senior 2',
      stream: 'West',
      dayOfWeek: 'Monday',
      periodNumber: 1,
      startTime: '08:00',
      endTime: '08:40',
      subjectId: 'sub-phy-v21',
      subjectName: 'Physics',
      teacherId: `${sec.schoolId}-teacher`,
      teacherName: 'Mr. Okello',
      roomName: 'Room 102',
    });
    record(
      'Secondary Sector',
      'V21-SEC-01',
      'Secondary class creation & timetable teacher conflict detection (409)',
      (secClass.status === 200 || secClass.status === 201) &&
        (tt1.status === 200 || tt1.status === 201) &&
        ttConflict.status === 409,
      `class=${secClass.status}, slot1=${tt1.status}, conflict=${ttConflict.status}`
    );

    // 7. V21-SEC-02: Secondary finance structure + immutable payment safeguard
    const fsCreate = await reqJson(baseUrl, 'POST', '/api/finance/fee-structures', sec.bursarToken, {
      title: 'Senior 1 Term 1 Fees',
      classGrade: 'Senior 1',
      term: 'Term I',
      academicYear: '2026',
      items: [{ name: 'Tuition', amountUGX: 950000, isMandatory: true }],
    });
    const payCreate = await reqJson(baseUrl, 'POST', '/api/finance/payments', sec.bursarToken, {
      studentId: sec.stu1Id,
      amountPaidUGX: 400000,
      paymentMethod: 'Cash',
      idempotencyKey: 'v21-pay-idem-001',
    });
    const payId = payCreate.data?.payment?.id || payCreate.data?.id;
    const deleteAttempt = payId
      ? await reqJson(baseUrl, 'DELETE', `/api/finance/payments/${payId}`, sec.bursarToken)
      : { status: 404 };
    record(
      'Secondary Finance',
      'V21-SEC-02',
      'Fee structure created, payment recorded & deletion blocked',
      (fsCreate.status === 200 || fsCreate.status === 201) &&
        (payCreate.status === 200 || payCreate.status === 201) &&
        (deleteAttempt.status === 403 || deleteAttempt.status === 404 || deleteAttempt.status === 405),
      `feeStruct=${fsCreate.status}, payment=${payCreate.status}, deleteBlock=${deleteAttempt.status}`
    );

    // 8. V21-SEC-03: Secondary accesses A-Level, blocked from Primary pickups & nursery
    const secALevel = await reqJson(baseUrl, 'GET', '/api/academics/combinations', sec.adminToken);
    const secBlockPick = await reqJson(baseUrl, 'GET', '/api/attendance/guardian-pickups', sec.adminToken);
    const secBlockComp = await reqJson(baseUrl, 'GET', '/api/academics/nursery-competencies', sec.adminToken);
    record(
      'Cross-Sector',
      'V21-SEC-03',
      'Secondary allows A-Level & blocks Primary pickup/competencies (403)',
      secALevel.status === 200 && secBlockPick.status === 403 && secBlockComp.status === 403,
      `aLevel=${secALevel.status}, pickupBlock=${secBlockPick.status}, nurseryBlock=${secBlockComp.status}`
    );

    // 9. V21-HE-01: Higher Education faculty, programme & course workflow
    const facRes = await reqJson(baseUrl, 'POST', '/api/higher-ed/faculties', he.adminToken, {
      name: 'Faculty of Computing & Engineering',
      code: 'FCE',
    });
    const facId = facRes.data?.id || facRes.data?.faculty?.id;
    const progRes = await reqJson(baseUrl, 'POST', '/api/higher-ed/programmes', he.adminToken, {
      programmeName: 'BSc Software Engineering',
      programmeCode: 'BSSE',
      facultyId: facId,
      awardLevel: 'Bachelor Degree',
      durationYears: 4,
    });
    const progId = progRes.data?.id || progRes.data?.programme?.id;
    const crsRes = await reqJson(baseUrl, 'POST', '/api/higher-ed/courses', he.adminToken, {
      courseCode: 'SE101',
      courseTitle: 'Structured Programming',
      creditUnits: 4,
      programmeId: progId,
    });
    record(
      'Higher Ed & TVET',
      'V21-HE-01',
      'Higher Ed faculty, programme & course creation operational',
      (facRes.status === 200 || facRes.status === 201) &&
        (progRes.status === 200 || progRes.status === 201) &&
        (crsRes.status === 200 || crsRes.status === 201),
      `faculty=${facRes.status}, programme=${progRes.status}, course=${crsRes.status}`
    );

    // 10. V21-HE-02: Higher Ed blocked from Primary & Secondary routes
    const heBlockPick = await reqJson(baseUrl, 'GET', '/api/attendance/guardian-pickups', he.adminToken);
    const heBlockALevel = await reqJson(baseUrl, 'GET', '/api/academics/combinations', he.adminToken);
    record(
      'Cross-Sector',
      'V21-HE-02',
      'Higher Ed tenant blocked from Primary & Secondary routes (403)',
      heBlockPick.status === 403 && heBlockALevel.status === 403,
      `pickupBlock=${heBlockPick.status}, aLevelBlock=${heBlockALevel.status}`
    );

    // 11. V21-SYNC-01: Offline sync push + idempotent duplicate skip + cross-tenant block
    const syncPush1 = await reqJson(baseUrl, 'POST', '/api/sync/push', sec.teacherToken, {
      items: [
        {
          entity: 'attendance',
          action: 'CREATE',
          payload: {
            id: 'v21-sync-att-001',
            studentId: sec.stu1Id,
            date: '2026-12-21',
            status: 'Present',
          },
        },
        {
          entity: 'attendance',
          action: 'CREATE',
          payload: {
            id: 'v21-sync-cross-001',
            schoolId: pri.schoolId,
            studentId: pri.stu1Id,
            date: '2026-12-21',
            status: 'Present',
          },
        },
      ],
    });
    const syncRetry = await reqJson(baseUrl, 'POST', '/api/sync/push', sec.teacherToken, {
      items: [
        {
          entity: 'attendance',
          action: 'CREATE',
          payload: {
            id: 'v21-sync-att-001',
            studentId: sec.stu1Id,
            date: '2026-12-21',
            status: 'Present',
          },
        },
      ],
    });
    record(
      'Offline Sync',
      'V21-SYNC-01',
      'Sync push processes valid item, skips duplicate retry & blocks cross-tenant',
      syncPush1.status === 200 &&
        syncPush1.data?.processedCount === 1 &&
        syncPush1.data?.rejectedCrossTenant === 1 &&
        syncRetry.status === 200 &&
        syncRetry.data?.skippedDuplicates === 1,
      `first(proc=${syncPush1.data?.processedCount}, cross=${syncPush1.data?.rejectedCrossTenant}), retry(dup=${syncRetry.data?.skippedDuplicates})`
    );

    // 12. V21-SYNC-02: Unauthenticated & unauthorized student payment push blocked
    const syncUnauth = await reqJson(baseUrl, 'POST', '/api/sync/push', undefined, { items: [] });
    const syncForgedPay = await reqJson(baseUrl, 'POST', '/api/sync/push', sec.studentToken, {
      items: [
        {
          entity: 'payment',
          action: 'CREATE',
          payload: { id: 'forged-pay-v21', amount: 999999, studentId: sec.stu1Id },
        },
      ],
    });
    record(
      'Offline Sync',
      'V21-SYNC-02',
      'Sync rejects unauthenticated (401) and forged student payment (403)',
      syncUnauth.status === 401 && syncForgedPay.status === 403,
      `unauth=${syncUnauth.status}, forgedPayment=${syncForgedPay.status}`
    );

    // 13. V21-RBAC-01: Safeguarding confidential route blocks unauthorized roles
    const sgTeacher = await reqJson(baseUrl, 'GET', '/api/governance/safeguarding', sec.teacherToken);
    const sgStudent = await reqJson(baseUrl, 'GET', '/api/governance/safeguarding', sec.studentToken);
    record(
      'Security RBAC',
      'V21-RBAC-01',
      'Safeguarding records blocked for Teacher & Student (403)',
      sgTeacher.status === 403 && sgStudent.status === 403,
      `teacher=${sgTeacher.status}, student=${sgStudent.status}`
    );

    // 14. V21-RBAC-02: Parent sees linked children only; Student sees self only
    const parentList = await reqJson(baseUrl, 'GET', '/api/students', sec.parentToken);
    const pIds = (Array.isArray(parentList.data) ? parentList.data : parentList.data?.students || []).map(
      (s: any) => s.id || s.studentId
    );
    const stuUnrelated = await reqJson(baseUrl, 'GET', `/api/students/${sec.stu3Id}`, sec.studentToken);
    record(
      'Security RBAC',
      'V21-RBAC-02',
      'Parent multi-child scoping & Student self-only isolation',
      parentList.status === 200 &&
        pIds.includes(sec.stu1Id) &&
        pIds.includes(sec.stu2Id) &&
        !pIds.includes(sec.stu3Id) &&
        (stuUnrelated.status === 403 || stuUnrelated.status === 404),
      `parentCount=${pIds.length}, hasUnrelated=${pIds.includes(sec.stu3Id)}, stuUnrelated=${stuUnrelated.status}`
    );

    // 15. V21-RBAC-03: Demo reset strictly forbidden for non-demo tenant admin
    const demoResetForbidden = await reqJson(baseUrl, 'POST', '/api/demo/reset', sec.adminToken);
    record(
      'Security RBAC',
      'V21-RBAC-03',
      'Demo reset strictly blocks non-demo admin token (403)',
      demoResetForbidden.status === 403,
      `status=${demoResetForbidden.status}`
    );

    // 16. V21-BKP-01: Isolated in-memory backup verify-restore via /api/v21/backup/verify-restore
    const bkpV21 = await reqJson(baseUrl, 'POST', '/api/v21/backup/verify-restore', sec.adminToken);
    record(
      'Backup & DR',
      'V21-BKP-01',
      'In-memory SHA-256 backup restore check passes with live DB untouched',
      bkpV21.status === 200 &&
        bkpV21.data?.verification?.passed === true &&
        bkpV21.data?.verification?.checksumMatched === true &&
        bkpV21.data?.verification?.liveDatabaseMutated === false,
      `status=${bkpV21.status}, passed=${bkpV21.data?.verification?.passed}, mutated=${bkpV21.data?.verification?.liveDatabaseMutated}`
    );

    // 17. V21-BKP-02: Existing /api/backup/test-restore validates good payload & rejects bad
    const badRestore = await reqJson(baseUrl, 'POST', '/api/backup/test-restore', sec.adminToken, {
      backupPayload: { incomplete: true },
    });
    const basePayload = {
      version: '2026.21.0',
      backupId: 'v21-test-snap',
      schoolProfile: { id: sec.schoolId, name: 'V21 Secondary College' },
      users: [],
      students: [],
      paymentRecords: [],
    };
    const sha256Checksum = crypto.createHash('sha256').update(JSON.stringify(basePayload)).digest('hex');
    const goodRestore = await reqJson(baseUrl, 'POST', '/api/backup/test-restore', sec.adminToken, {
      backupPayload: { ...basePayload, sha256Checksum },
    });
    record(
      'Backup & DR',
      'V21-BKP-02',
      'Sandbox /api/backup/test-restore rejects invalid (400) & verifies valid checksum',
      badRestore.status === 400 &&
        goodRestore.status === 200 &&
        goodRestore.data?.passed === true &&
        goodRestore.data?.liveDatabaseUntouched === true,
      `bad=${badRestore.status}, good=${goodRestore.status}, untouched=${goodRestore.data?.liveDatabaseUntouched}`
    );
  } finally {
    server.close();
    // Always restore clean pre-suite DB snapshot so St. Jude & DEMO stay 100% pure
    writeServerDB(JSON.parse(preSnapshotRaw));
  }

  // 18. V21-PRES-01: Verify exact production & DEMO tenant counts preserved
  const postDb = readServerDB() as any;
  const prodStudentsAfter = (postDb.students || []).filter(
    (s: any) => s.schoolId === prodSchoolId
  ).length;
  const demoStudentsAfter = (postDb.students || []).filter(
    (s: any) => s.schoolId === DEMO_TENANT_ID
  ).length;
  const nonDemoUsersAfter = (postDb.users || []).filter(
    (u: any) => u.schoolId !== DEMO_TENANT_ID
  ).length;
  record(
    'Data Preservation',
    'V21-PRES-01',
    'Production & DEMO tenant counts 100% intact after suite',
    prodStudentsAfter === prodStudentsBefore &&
      demoStudentsAfter === demoStudentsBefore &&
      nonDemoUsersAfter === nonDemoUsersBefore,
    `prodStudents=${prodStudentsAfter}/${prodStudentsBefore}, demoStudents=${demoStudentsAfter}/${demoStudentsBefore}, nonDemoUsers=${nonDemoUsersAfter}/${nonDemoUsersBefore}`
  );

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`\n📊 V21.0 Suite Summary: ${passed}/${results.length} PASS (${failed} FAIL)\n`);
  return { passed, failed, results };
}
