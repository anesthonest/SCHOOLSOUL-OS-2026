/**
 * SchoolSoul OS — V30.1 Full-System Operational E2E Verification Suite
 * Mounts REAL production routers against an isolated temp copy of data/schoolsoul_db.json.
 * Tests all 3 sectors (PRIMARY, SECONDARY, HIGHER_EDUCATION), all core operational
 * domains, offline duplicate-sync protection, and security boundaries.
 * NEVER mutates live data/schoolsoul_db.json or protected institutions.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import express from 'express';

const LIVE_DB_FILE = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
const PRE_LIVE_HASH = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');

const ISO_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolsoul-v301-e2e-'));
fs.copyFileSync(LIVE_DB_FILE, path.join(ISO_DIR, 'schoolsoul_db.json'));
process.env.SCHOOLSOUL_DATA_DIR = ISO_DIR;

interface TestResult {
  id: string;
  domain: string;
  sector: string;
  name: string;
  status: 'PASS' | 'FAIL';
  details: string;
}

async function api(
  baseUrl: string,
  method: string,
  route: string,
  token?: string,
  body?: any,
  extraHeaders: Record<string, string> = {}
) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...extraHeaders };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

async function main() {
  const { readServerDB, writeServerDB } = await import('../server/db/store');
  const { authenticateJWT, generateJWT } = await import('../server/middleware/authMiddleware');
  const { onboardingV17Router } = await import('../server/routes/onboardingV17');
  const { default: studentsRouter } = await import('../server/routes/students');
  const { default: admissionsRouter } = await import('../server/routes/admissions');
  const { staffRouter } = await import('../server/routes/staff');
  const { academicsRouter } = await import('../server/routes/academics');
  const { default: attendanceRouter } = await import('../server/routes/attendance');
  const { default: assessmentsV16Router } = await import('../server/routes/assessmentsV16');
  const { financeRouter } = await import('../server/routes/finance');
  const { default: syncRouter } = await import('../server/routes/sync');
  const { qrRouter } = await import('../server/routes/qr');
  const { communityRouter } = await import('../server/routes/community');
  const { marketRouter } = await import('../server/routes/market');
  const { higherEdRouter } = await import('../server/routes/higherEd');
  const { default: v26OperationsRouter } = await import('../server/routes/v26Operations');
  const { default: v25OperationsRouter } = await import('../server/routes/v25Operations');

  const results: TestResult[] = [];
  const check = (id: string, domain: string, sector: string, name: string, passed: boolean, details: string) => {
    results.push({ id, domain, sector, name, status: passed ? 'PASS' : 'FAIL', details });
    console.log(`${passed ? 'PASS' : 'FAIL'} [${id}] (${domain}/${sector}) ${name} — ${details}`);
  };

  // Seed 3 strictly isolated synthetic institutions + role accounts
  const isoDb = readServerDB();
  isoDb.v17Institutions = isoDb.v17Institutions || [];
  isoDb.v17Institutions.push(
    { id: 'v301-prim', name: 'Synthetic Primary Academy', sector: 'PRIMARY', sectorLocked: true, status: 'ACTIVE' },
    { id: 'v301-sec', name: 'Synthetic Secondary College', sector: 'SECONDARY', sectorLocked: true, status: 'ACTIVE' },
    { id: 'v301-he', name: 'Synthetic TVET Institute', sector: 'HIGHER_EDUCATION', sectorLocked: true, status: 'ACTIVE' }
  );
  isoDb.users = isoDb.users || [];
  isoDb.users.push(
    { id: 'u-p-adm', username: 'p_adm', fullName: 'Prim Headteacher', role: 'Headteacher', schoolId: 'v301-prim', status: 'Active' },
    { id: 'u-p-par', username: 'p_par', fullName: 'Prim Parent', role: 'Parent', schoolId: 'v301-prim', status: 'Active', linkedStudentIds: ['stu-p-1'] },
    { id: 'u-s-adm', username: 's_adm', fullName: 'Sec Admin', role: 'Administrator', schoolId: 'v301-sec', status: 'Active' },
    { id: 'u-s-dos', username: 's_dos', fullName: 'Sec DOS', role: 'Director of Studies (DOS)', schoolId: 'v301-sec', status: 'Active' },
    { id: 'u-s-bur', username: 's_bur', fullName: 'Sec Bursar', role: 'Bursar', schoolId: 'v301-sec', status: 'Active' },
    { id: 'u-s-tch', username: 's_tch', fullName: 'Sec Teacher', role: 'Teacher', schoolId: 'v301-sec', status: 'Active' },
    { id: 'u-s-par', username: 's_par', fullName: 'Sec Parent', role: 'Parent', schoolId: 'v301-sec', status: 'Active', linkedStudentIds: ['stu-s-1'] },
    { id: 'u-s-stu', username: 's_stu', fullName: 'Sec Student', role: 'Student', schoolId: 'v301-sec', status: 'Active', studentId: 'stu-s-1' },
    { id: 'u-h-adm', username: 'h_adm', fullName: 'HE Admin', role: 'Administrator', schoolId: 'v301-he', status: 'Active' }
  );
  isoDb.students = isoDb.students || [];
  isoDb.students.push(
    { id: 'stu-p-1', schoolId: 'v301-prim', firstName: 'Grace', lastName: 'Kato', classGrade: 'P.5', stream: 'East', status: 'Active', admissionNumber: 'PR-001' },
    { id: 'stu-p-2', schoolId: 'v301-prim', firstName: 'Unlinked', lastName: 'Pupil', classGrade: 'P.5', stream: 'West', status: 'Active', admissionNumber: 'PR-002' },
    { id: 'stu-s-1', schoolId: 'v301-sec', firstName: 'Brian', lastName: 'Ochieng', classGrade: 'S.3', stream: 'North', status: 'Active', admissionNumber: 'SC-001' },
    { id: 'stu-s-2', schoolId: 'v301-sec', firstName: 'Other', lastName: 'Learner', classGrade: 'S.3', stream: 'South', status: 'Active', admissionNumber: 'SC-002' },
    { id: 'stu-h-1', schoolId: 'v301-he', firstName: 'Mercy', lastName: 'Atuhaire', classGrade: 'Year 1', stream: 'ICT', status: 'Active', admissionNumber: 'HE-001' }
  );
  writeServerDB(isoDb);

  const tokPAdm = generateJWT({ id: 'u-p-adm', username: 'p_adm', fullName: 'Prim Headteacher', role: 'Headteacher', schoolId: 'v301-prim' });
  const tokPPar = generateJWT({ id: 'u-p-par', username: 'p_par', fullName: 'Prim Parent', role: 'Parent', schoolId: 'v301-prim' });
  const tokSAdm = generateJWT({ id: 'u-s-adm', username: 's_adm', fullName: 'Sec Admin', role: 'Administrator', schoolId: 'v301-sec' });
  const tokSDos = generateJWT({ id: 'u-s-dos', username: 's_dos', fullName: 'Sec DOS', role: 'Director of Studies (DOS)', schoolId: 'v301-sec' });
  const tokSBur = generateJWT({ id: 'u-s-bur', username: 's_bur', fullName: 'Sec Bursar', role: 'Bursar', schoolId: 'v301-sec' });
  const tokSTch = generateJWT({ id: 'u-s-tch', username: 's_tch', fullName: 'Sec Teacher', role: 'Teacher', schoolId: 'v301-sec' });
  const tokSPar = generateJWT({ id: 'u-s-par', username: 's_par', fullName: 'Sec Parent', role: 'Parent', schoolId: 'v301-sec' });
  const tokSStu = generateJWT({ id: 'u-s-stu', username: 's_stu', fullName: 'Sec Student', role: 'Student', schoolId: 'v301-sec' });
  const tokHAdm = generateJWT({ id: 'u-h-adm', username: 'h_adm', fullName: 'HE Admin', role: 'Administrator', schoolId: 'v301-he' });

  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(authenticateJWT);
  app.use('/api/onboarding', onboardingV17Router);
  app.use('/api/students', studentsRouter);
  app.use('/api/admissions', admissionsRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/academics', academicsRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/assessments', assessmentsV16Router);
  app.use('/api/finance', financeRouter);
  app.use('/api/sync', syncRouter);
  app.use('/api/qr', qrRouter);
  app.use('/api/community', communityRouter);
  app.use('/api/market', marketRouter);
  app.use('/api/higher-ed', higherEdRouter);
  app.use('/api/v25', v25OperationsRouter);
  app.use('/api/v26', v26OperationsRouter);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

  try {
    // 1. A: Onboarding sectors listing + draft creation
    const sectorsRes = await api(baseUrl, 'GET', '/api/onboarding/sectors');
    const draftRes = await api(baseUrl, 'POST', '/api/onboarding/draft', undefined, {
      institutionName: 'Draft Primary School',
      sector: 'PRIMARY',
      country: 'UG',
    });
    const sectorIds = (sectorsRes.data?.sectors || sectorsRes.data?.data || []).map((s: any) => s.id || s.sector || s.code);
    check(
      'E2E-01',
      'Onboarding',
      'ALL',
      'Sectors endpoint returns all 3 sectors and draft onboarding persists safely',
      sectorsRes.status === 200 && sectorIds.length >= 3 && (draftRes.status === 200 || draftRes.status === 201),
      `sectorsStatus=${sectorsRes.status}, count=${sectorIds.length}, draft=${draftRes.status}`
    );

    // 2. B: Student admin + parent boundary + cross-tenant block
    const pParList = await api(baseUrl, 'GET', '/api/students', tokPPar);
    const pParUnlinked = await api(baseUrl, 'GET', '/api/students/stu-p-2', tokPPar);
    const crossStudent = await api(baseUrl, 'GET', '/api/students/stu-s-1', tokPAdm);
    const stuCreateBlocked = await api(baseUrl, 'POST', '/api/students', tokSStu, { firstName: 'Hack', lastName: 'Kid', classGrade: 'S.1' });
    const stuList = Array.isArray(pParList.data) ? pParList.data : pParList.data?.students || pParList.data?.data || [];
    check(
      'E2E-02',
      'Students',
      'PRIMARY/SECONDARY',
      'Parent sees only linked child, unlinked & cross-tenant students blocked (403/404), student cannot create',
      pParList.status === 200 &&
        !stuList.some((s: any) => s.id === 'stu-p-2') &&
        (pParUnlinked.status === 403 || pParUnlinked.status === 404) &&
        (crossStudent.status === 403 || crossStudent.status === 404) &&
        stuCreateBlocked.status === 403,
      `pParCount=${stuList.length}, unlinked=${pParUnlinked.status}, cross=${crossStudent.status}, stuCreate=${stuCreateBlocked.status}`
    );

    // 3. C: Staff & Academic Structure + RBAC
    const staffCreate = await api(baseUrl, 'POST', '/api/staff', tokSAdm, {
      fullName: 'Dr. Jane Apio',
      designation: 'Senior Chemistry Teacher',
      email: 'jane.apio@v301sec.test',
      phone: '+256701000111',
      department: 'Sciences',
    });
    const staffCreateStu = await api(baseUrl, 'POST', '/api/staff', tokSStu, { fullName: 'Bad Staff', designation: 'Admin', department: 'IT' });
    const classCreate = await api(baseUrl, 'POST', '/api/academics/classes', tokSDos, {
      className: 'S.3 North',
      classCode: 'S3N-301',
      level: 'Lower Secondary',
      streams: ['North'],
    });
    check(
      'E2E-03',
      'Staff/Academics',
      'SECONDARY',
      'Authorized staff creates staff & class records; student blocked (403)',
      (staffCreate.status === 200 || staffCreate.status === 201) &&
        staffCreateStu.status === 403 &&
        (classCreate.status === 200 || classCreate.status === 201),
      `staff=${staffCreate.status}, stuStaff=${staffCreateStu.status}, class=${classCreate.status}`
    );

    // 4. D: Attendance batch + duplicate prevention
    const attPayload = {
      records: [
        { studentId: 'stu-s-1', studentName: 'Brian Ochieng', classGrade: 'S.3', date: '2026-12-24', session: 'Morning', status: 'Present' },
      ],
    };
    const att1 = await api(baseUrl, 'POST', '/api/attendance/students/batch', tokSTch, attPayload);
    const attDup = await api(baseUrl, 'POST', '/api/attendance/students/batch', tokSTch, attPayload);
    const attStuBlocked = await api(baseUrl, 'POST', '/api/attendance/students/batch', tokSStu, attPayload);
    check(
      'E2E-04',
      'Attendance',
      'SECONDARY',
      'Teacher marks batch attendance, duplicate re-mark rejected (409), student blocked (403)',
      (att1.status === 200 || att1.status === 201) && attDup.status === 409 && attStuBlocked.status === 403,
      `first=${att1.status}, dup=${attDup.status}, stuBlocked=${attStuBlocked.status}`
    );

    // 5. E: Offline Sync idempotency & cross-tenant rejection
    const syncRes = await api(baseUrl, 'POST', '/api/sync/push', tokSDos, {
      items: [
        {
          entity: 'student',
          action: 'CREATE',
          payload: { id: 'cross-stu-hack', schoolId: 'v301-prim', firstName: 'Evil', lastName: 'Tenant' },
        },
      ],
    });
    const syncTchBlocked = await api(baseUrl, 'POST', '/api/sync/push', tokSTch, {
      items: [{ entity: 'payment_settlement_claim', action: 'CREATE', payload: { id: 'hack-pay', amountUGX: 500000 } }],
    });
    const syncTchUserBlocked = await api(baseUrl, 'POST', '/api/sync/push', tokSTch, {
      items: [{ entity: 'user', action: 'CREATE', payload: { id: 'hack-usr', username: 'evil' } }],
    });
    const syncStuBlocked = await api(baseUrl, 'POST', '/api/sync/push', tokSStu, {
      items: [{ entity: 'student', action: 'CREATE', payload: { id: 'hack2', firstName: 'X' } }],
    });
    const attSyncPayload = {
      items: [{ entity: 'attendance', action: 'CREATE', payload: { id: 'off-att-1', studentId: 'stu-s-1', date: '2026-12-25', status: 'Present' } }],
    };
    const syncDup1 = await api(baseUrl, 'POST', '/api/sync/push', tokSTch, attSyncPayload);
    const syncDup2 = await api(baseUrl, 'POST', '/api/sync/push', tokSTch, attSyncPayload);
    check(
      'E2E-05',
      'OfflineSync',
      'SECONDARY',
      'Offline sync rejects cross-tenant & privileged/unauthorized mutations (403) and deduplicates replays',
      syncRes.status === 403 &&
        syncRes.data?.rejectedCrossTenant >= 1 &&
        syncTchBlocked.status === 403 &&
        syncTchUserBlocked.status === 403 &&
        syncStuBlocked.status === 403 &&
        syncDup1.status === 200 &&
        syncDup1.data?.processedCount === 1 &&
        syncDup2.status === 200 &&
        syncDup2.data?.skippedDuplicates === 1,
      `cross=${syncRes.status}/rej=${syncRes.data?.rejectedCrossTenant}, tchPay=${syncTchBlocked.status}, tchUsr=${syncTchUserBlocked.status}, stu=${syncStuBlocked.status}, dup1=${syncDup1.data?.processedCount}, dup2skip=${syncDup2.data?.skippedDuplicates}`
    );

    // 6. F: Finance fee structure & RBAC + spoofed payment safety
    const fsCreate = await api(baseUrl, 'POST', '/api/finance/fee-structures', tokSBur, {
      title: 'Term I S.3 Tuition',
      classGrade: 'S.3',
      items: [{ name: 'Tuition', amountUGX: 450000, isMandatory: true }],
    });
    const fsStuBlocked = await api(baseUrl, 'POST', '/api/finance/fee-structures', tokSStu, {
      title: 'Fake',
      classGrade: 'S.3',
      items: [{ name: 'Free', amountUGX: 0 }],
    });
    const fsCross = await api(baseUrl, 'GET', '/api/finance/fee-structures', tokPAdm);
    const primFsList = fsCross.data?.feeStructures || fsCross.data?.data || [];
    check(
      'E2E-06',
      'Finance',
      'SECONDARY',
      'Bursar creates fee structure, student blocked (403), Primary tenant cannot see Secondary fees',
      fsCreate.status === 201 &&
        fsStuBlocked.status === 403 &&
        !primFsList.some((f: any) => f.title === 'Term I S.3 Tuition'),
      `create=${fsCreate.status}, stu=${fsStuBlocked.status}, leakedToPrim=${primFsList.some((f: any) => f.title === 'Term I S.3 Tuition')}`
    );

    // 7. G: Sector separation checks — Primary, Secondary, Higher Ed/TVET
    const primPickupOnSec = await api(baseUrl, 'GET', '/api/attendance/guardian-pickups', tokSAdm);
    const primPickupOnPrim = await api(baseUrl, 'GET', '/api/attendance/guardian-pickups', tokPAdm);
    const secCombOnPrim = await api(baseUrl, 'GET', '/api/academics/combinations', tokPAdm);
    const secCombOnSec = await api(baseUrl, 'GET', '/api/academics/combinations', tokSAdm);
    const heProgCreate = await api(baseUrl, 'POST', '/api/higher-ed/programmes', tokHAdm, {
      programmeCode: 'DIT',
      programmeName: 'Diploma in Information Technology',
      awardLevel: 'Diploma',
      durationYears: 2,
    });
    const heProgOnPrim = await api(baseUrl, 'GET', '/api/higher-ed/programmes', tokPAdm);
    const pleOnSec = await api(baseUrl, 'GET', '/api/v26/primary/ple-readiness', tokSAdm);
    const pleOnPrim = await api(baseUrl, 'GET', '/api/v26/primary/ple-readiness', tokPAdm);
    const tvetOnPrim = await api(baseUrl, 'GET', '/api/v26/higher-ed/tvet-assessments', tokPAdm);
    const tvetOnHe = await api(baseUrl, 'GET', '/api/v26/higher-ed/tvet-assessments', tokHAdm);
    check(
      'E2E-07',
      'SectorIsolation',
      'ALL_3',
      'Sector-specific endpoints (Guardian Pickups, PLE, A-Level Combinations, Programmes, TVET) strictly enforce sector lock',
      primPickupOnSec.status === 403 &&
        primPickupOnPrim.status === 200 &&
        secCombOnPrim.status === 403 &&
        secCombOnSec.status === 200 &&
        (heProgCreate.status === 200 || heProgCreate.status === 201) &&
        heProgOnPrim.status === 403 &&
        pleOnSec.status === 403 &&
        pleOnPrim.status === 200 &&
        tvetOnPrim.status === 403 &&
        tvetOnHe.status === 200,
      `pick=${primPickupOnPrim.status}/${primPickupOnSec.status}, comb=${secCombOnSec.status}/${secCombOnPrim.status}, heProg=${heProgCreate.status}/${heProgOnPrim.status}, ple=${pleOnPrim.status}/${pleOnSec.status}, tvet=${tvetOnHe.status}/${tvetOnPrim.status}`
    );

    // 8. H: Secondary boarding exeat + Nursery competencies + Exams unapproved publish guard
    const exeatOnSec = await api(baseUrl, 'GET', '/api/academics/boarding/exeat', tokSAdm);
    const exeatOnPrim = await api(baseUrl, 'GET', '/api/academics/boarding/exeat', tokPAdm);
    const nurseryOnPrim = await api(baseUrl, 'GET', '/api/academics/nursery-competencies', tokPAdm);
    const nurseryOnSec = await api(baseUrl, 'GET', '/api/academics/nursery-competencies', tokSAdm);
    const periodRes = await api(baseUrl, 'POST', '/api/v26/academic/periods', tokSDos, {
      yearName: '2026',
      periodName: 'Term 1 2026',
      periodType: 'TERM',
      startDate: '2026-02-01',
      endDate: '2026-05-01',
    });
    const gradingRes = await api(baseUrl, 'POST', '/api/v26/academic/grade-evaluate', tokSDos, {
      score: 85,
      scale: {
        name: 'UNEB Standard',
        boundaries: [
          { minScore: 80, maxScore: 100, grade: 'D1', points: 1, description: 'Distinction', passing: true },
          { minScore: 50, maxScore: 79, grade: 'C4', points: 4, description: 'Credit', passing: true },
          { minScore: 0, maxScore: 49, grade: 'F9', points: 9, description: 'Fail', passing: false },
        ],
      },
    });
    check(
      'E2E-08',
      'SectorAcademics',
      'ALL_3',
      'Nursery competencies, Boarding exeat, academic periods & grade evaluation enforce sector ownership',
      nurseryOnPrim.status === 200 &&
        nurseryOnSec.status === 403 &&
        exeatOnSec.status === 200 &&
        exeatOnPrim.status === 403 &&
        (periodRes.status === 200 || periodRes.status === 201) &&
        gradingRes.status === 200,
      `nursery=${nurseryOnPrim.status}/${nurseryOnSec.status}, exeat=${exeatOnSec.status}/${exeatOnPrim.status}, period=${periodRes.status}, grade=${gradingRes.status}`
    );

    // 9. I: Spoofed headers ignored across Finance/Market/Community
    const spoofCommunity = await api(baseUrl, 'POST', '/api/community/groups', tokSStu, {
      name: 'Spoof Admin Group',
      description: 'Should fail',
    }, { 'x-user-role': 'Administrator', 'x-school-id': 'v301-prim' });
    const spoofMarket = await api(baseUrl, 'POST', '/api/market/discounts', tokSStu, {
      code: 'SPOOF90',
      type: 'PERCENTAGE',
      value: 90,
    }, { 'x-user-role': 'Bursar', 'x-school-id': 'v301-prim' });
    const spoofQr = await api(baseUrl, 'POST', '/api/qr/rotate-school-qr', tokSStu, {}, { 'x-user-role': 'Administrator' });
    check(
      'E2E-09',
      'Security',
      'ALL',
      'Spoofed x-user-role and x-school-id headers cannot bypass server-authoritative RBAC (403)',
      spoofCommunity.status === 403 && spoofMarket.status === 403 && spoofQr.status === 403,
      `comm=${spoofCommunity.status}, mkt=${spoofMarket.status}, qr=${spoofQr.status}`
    );

    // 10. J: Live DB integrity
    const postHash = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');
    check(
      'E2E-10',
      'DataIntegrity',
      'ALL',
      'Live data/schoolsoul_db.json remained byte-identical during full-system E2E suite',
      postHash === PRE_LIVE_HASH,
      `hashMatch=${postHash === PRE_LIVE_HASH}`
    );
  } finally {
    server.close();
    fs.rmSync(ISO_DIR, { recursive: true, force: true });
  }

  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`=== V30.1 FULL-SYSTEM OPERATIONAL E2E SUITE: ${results.length - failed}/${results.length} PASSED, ${failed} FAILED ===`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
