/**
 * SchoolSoul OS — V30.3 Unified System Development & Benchmark Suite
 * Tests:
 *  - /api/core auth, role scoping, 3-sector isolation, conflict fail-closed
 *  - Unified operations summary, approval queue, cross-module scoped search
 *  - Timetable conflict detection & bulk student registration dry-run validator
 *  - 3-domain financial reconciliation & universal communications honesty
 *  - AI briefing privacy/RBAC/autonomous-decision blocks
 *  - Real measured performance benchmarks on a synthetic 2,000-student tenant
 *  - Byte-identical preservation of live data/schoolsoul_db.json
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import express from 'express';

const LIVE_DB_FILE = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
const PRE_LIVE_HASH = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');

const ISO_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolsoul-v303-suite-'));
fs.copyFileSync(LIVE_DB_FILE, path.join(ISO_DIR, 'schoolsoul_db.json'));
process.env.SCHOOLSOUL_DATA_DIR = ISO_DIR;

interface TestResult {
  id: string;
  name: string;
  status: 'PASS' | 'FAIL';
  details: string;
}

async function api(baseUrl: string, method: string, route: string, token?: string, body?: any) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const t0 = performance.now();
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const ms = Math.round((performance.now() - t0) * 100) / 100;
  let data: any = null;
  try {
    data = await res.json();
  } catch {}
  return { status: res.status, data, ms };
}

function percentile(arr: number[], p: number): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[idx] * 100) / 100;
}

async function run() {
  const { readServerDB, writeServerDB } = await import('../server/db/store');
  const { authenticateJWT, generateJWT } = await import('../server/middleware/authMiddleware');
  const { default: unifiedCoreRouter } = await import('../server/routes/unifiedCoreV303');

  const results: TestResult[] = [];
  const check = (id: string, name: string, passed: boolean, details: string) => {
    results.push({ id, name, status: passed ? 'PASS' : 'FAIL', details });
    console.log(`${passed ? 'PASS' : 'FAIL'} [${id}] ${name} — ${details}`);
  };

  // Seed 3 clean sector institutions + 1 conflict institution + 1 synthetic 2,000-student benchmark tenant
  const db: any = readServerDB();
  db.v17Institutions = db.v17Institutions || [];
  db.v17Institutions.push(
    { id: 'v303-prim', name: 'V303 Primary', operatingSector: 'PRIMARY', sectorLocked: true, status: 'ACTIVE' },
    { id: 'v303-sec', name: 'V303 Secondary', operatingSector: 'SECONDARY', sectorLocked: true, status: 'ACTIVE' },
    { id: 'v303-he', name: 'V303 Higher Ed', sector: 'HIGHER_EDUCATION', sectorLocked: true, status: 'ACTIVE' },
    { id: 'v303-conf', name: 'V303 Conflict', operatingSector: 'PRIMARY', sector: 'SECONDARY', sectorLocked: true, status: 'ACTIVE' },
    { id: 'v303-bench', name: 'V303 Bench 2K', operatingSector: 'SECONDARY', sectorLocked: true, status: 'ACTIVE' }
  );

  db.users = db.users || [];
  db.users.push(
    { id: 'u303-p-adm', username: 'u303_p_adm', fullName: 'Prim Head', role: 'Headteacher', schoolId: 'v303-prim', status: 'Active' },
    { id: 'u303-s-adm', username: 'u303_s_adm', fullName: 'Sec Admin', role: 'Administrator', schoolId: 'v303-sec', status: 'Active' },
    { id: 'u303-s-bur', username: 'u303_s_bur', fullName: 'Sec Bursar', role: 'Bursar', schoolId: 'v303-sec', status: 'Active' },
    { id: 'u303-s-tch', username: 'u303_s_tch', fullName: 'Sec Teacher', role: 'Teacher', schoolId: 'v303-sec', status: 'Active' },
    { id: 'u303-s-par', username: 'u303_s_par', fullName: 'Sec Parent', role: 'Parent', schoolId: 'v303-sec', status: 'Active', linkedChildrenIds: ['s303-1'] },
    { id: 'u303-s-stu', username: 'u303_s_stu', fullName: 'Sec Student', role: 'Student', schoolId: 'v303-sec', status: 'Active', matchedStudentId: 's303-1' },
    { id: 'u303-h-adm', username: 'u303_h_adm', fullName: 'HE Admin', role: 'Administrator', schoolId: 'v303-he', status: 'Active' },
    { id: 'u303-c-adm', username: 'u303_c_adm', fullName: 'Conf Admin', role: 'Administrator', schoolId: 'v303-conf', status: 'Active' },
    { id: 'u303-b-adm', username: 'u303_b_adm', fullName: 'Bench Admin', role: 'Administrator', schoolId: 'v303-bench', status: 'Active' }
  );

  db.students = db.students || [];
  db.students.push(
    { id: 's303-1', schoolId: 'v303-sec', firstName: 'Alpha', lastName: 'Learner', classGrade: 'S.3', stream: 'A', admissionNumber: 'S303-001', status: 'Active' },
    { id: 's303-2', schoolId: 'v303-sec', firstName: 'Beta', lastName: 'Hidden', classGrade: 'S.3', stream: 'B', admissionNumber: 'S303-002', status: 'Active' },
    { id: 's303-p1', schoolId: 'v303-prim', firstName: 'Primary', lastName: 'Pupil', classGrade: 'P.5', stream: 'E', admissionNumber: 'P303-001', status: 'Active' }
  );
  // Seed 2,000 synthetic students ONLY in isolated temp DB for honest performance benchmarking
  for (let i = 1; i <= 2000; i++) {
    db.students.push({
      id: `bench-stu-${i}`,
      schoolId: 'v303-bench',
      firstName: `Student${i}`,
      lastName: `Cohort${i % 12}`,
      classGrade: `S.${(i % 6) + 1}`,
      stream: ['A', 'B', 'C', 'D'][i % 4],
      admissionNumber: `BN-${String(i).padStart(5, '0')}`,
      status: 'Active',
    });
  }

  db.staff = db.staff || [];
  db.staff.push({ id: 'st303-1', schoolId: 'v303-sec', fullName: 'Teacher Secret', designation: 'Math Teacher' });

  db.marketListings = db.marketListings || [];
  db.marketListings.push(
    { id: 'ml303-pub', schoolId: 'v303-sec', title: 'Public Revision Book', category: 'Books', isPublished: true, moderationStatus: 'Approved' },
    { id: 'ml303-drf', schoolId: 'v303-sec', title: 'Draft Secret Book', category: 'Books', isPublished: false, moderationStatus: 'Pending' }
  );

  db.admissions = db.admissions || [];
  db.admissions.push({ id: 'adm303-1', schoolId: 'v303-sec', applicantName: 'Pending Applicant', status: 'Pending' });

  db.paymentRecords = db.paymentRecords || [];
  db.paymentRecords.push(
    { id: 'pay303-v', schoolId: 'v303-sec', amountUGX: 450000, status: 'VERIFIED', receiptNumber: 'RCT-1' },
    { id: 'pay303-p', schoolId: 'v303-sec', amountUGX: 200000, status: 'PENDING_VERIFICATION' }
  );

  db.marketOrders = db.marketOrders || [];
  db.marketOrders.push(
    { id: 'mo303-v', schoolId: 'v303-sec', orderNumber: 'ORD-1', totalPrice: 30000, platformFee: 500, paymentStatus: 'PAID_VERIFIED' },
    { id: 'mo303-p', schoolId: 'v303-sec', orderNumber: 'ORD-2', totalPrice: 15000, platformFee: 200, paymentStatus: 'PENDING_VERIFICATION' }
  );

  db.subscriptionRecords = db.subscriptionRecords || [];
  db.subscriptionRecords.push(
    { id: 'sub303-1', schoolId: 'v303-sec', amountUGX: 150000, status: 'ACTIVE' }
  );

  db.timetableSlots = db.timetableSlots || [];
  // Seed intentional teacher collision in v303-sec
  db.timetableSlots.push(
    { id: 'ts303-1', schoolId: 'v303-sec', dayOfWeek: 'Monday', periodNumber: 1, classGrade: 'S.1', stream: 'A', subjectName: 'Math', teacherId: 'tch-1', teacherName: 'Mr. Okello', roomName: 'R1' },
    { id: 'ts303-2', schoolId: 'v303-sec', dayOfWeek: 'Monday', periodNumber: 1, classGrade: 'S.2', stream: 'B', subjectName: 'Math', teacherId: 'tch-1', teacherName: 'Mr. Okello', roomName: 'R2' }
  );
  // Seed 120 realistic slots for benchmark tenant
  for (let i = 0; i < 120; i++) {
    db.timetableSlots.push({
      id: `bench-ts-${i}`,
      schoolId: 'v303-bench',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'][i % 5],
      periodNumber: (i % 8) + 1,
      classGrade: `S.${(i % 3) + 1}`,
      stream: ['A', 'B'][i % 2],
      subjectName: `Sub${i % 10}`,
      teacherId: `btch-${i % 15}`,
      teacherName: `Teacher ${i % 15}`,
      roomName: `Room-${i % 12}`,
    });
  }

  writeServerDB(db);

  const tokPAdm = generateJWT({ id: 'u303-p-adm', username: 'u303_p_adm', fullName: 'Prim Head', role: 'Headteacher', schoolId: 'v303-prim' });
  const tokSAdm = generateJWT({ id: 'u303-s-adm', username: 'u303_s_adm', fullName: 'Sec Admin', role: 'Administrator', schoolId: 'v303-sec' });
  const tokSBur = generateJWT({ id: 'u303-s-bur', username: 'u303_s_bur', fullName: 'Sec Bursar', role: 'Bursar', schoolId: 'v303-sec' });
  const tokSTch = generateJWT({ id: 'u303-s-tch', username: 'u303_s_tch', fullName: 'Sec Teacher', role: 'Teacher', schoolId: 'v303-sec' });
  const tokSPar = generateJWT({ id: 'u303-s-par', username: 'u303_s_par', fullName: 'Sec Parent', role: 'Parent', schoolId: 'v303-sec' });
  const tokSStu = generateJWT({ id: 'u303-s-stu', username: 'u303_s_stu', fullName: 'Sec Student', role: 'Student', schoolId: 'v303-sec' });
  const tokHAdm = generateJWT({ id: 'u303-h-adm', username: 'u303_h_adm', fullName: 'HE Admin', role: 'Administrator', schoolId: 'v303-he' });
  const tokCAdm = generateJWT({ id: 'u303-c-adm', username: 'u303_c_adm', fullName: 'Conf Admin', role: 'Administrator', schoolId: 'v303-conf' });
  const tokBAdm = generateJWT({ id: 'u303-b-adm', username: 'u303_b_adm', fullName: 'Bench Admin', role: 'Administrator', schoolId: 'v303-bench' });

  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(authenticateJWT);
  app.use('/api/core', unifiedCoreRouter);
  const server: http.Server = app.listen(0, '127.0.0.1');
  await new Promise<void>((r) => server.once('listening', r));
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

  try {
    // V303-01: Unauthenticated denied
    const un1 = await api(baseUrl, 'GET', '/api/core/operations-summary');
    const un2 = await api(baseUrl, 'GET', '/api/core/search?q=alpha');
    const un3 = await api(baseUrl, 'GET', '/api/core/finance/reconciliation');
    check('V303-01', 'All /api/core routes require authentication (401)', un1.status === 401 && un2.status === 401 && un3.status === 401, `sum=${un1.status}, search=${un2.status}, fin=${un3.status}`);

    // V303-02: Operations summary 3 sectors + student/parent role scoping
    const sumP = await api(baseUrl, 'GET', '/api/core/operations-summary', tokPAdm);
    const sumS = await api(baseUrl, 'GET', '/api/core/operations-summary', tokSAdm);
    const sumH = await api(baseUrl, 'GET', '/api/core/operations-summary', tokHAdm);
    const sumStu = await api(baseUrl, 'GET', '/api/core/operations-summary', tokSStu);
    const sumPar = await api(baseUrl, 'GET', '/api/core/operations-summary', tokSPar);
    check(
      'V303-02',
      'Operations summary scopes by sector & role (no staff queues or finance leaked to student/parent)',
      sumP.data?.sectorMetrics?.sector === 'PRIMARY' &&
        sumS.data?.sectorMetrics?.sector === 'SECONDARY' &&
        sumH.data?.sectorMetrics?.sector === 'HIGHER_EDUCATION' &&
        sumS.data?.financeReconciliation?.domainsStrictlySeparated === true &&
        sumStu.data?.roleScope === 'STUDENT_SCOPED' &&
        !sumStu.data?.financeReconciliation &&
        sumPar.data?.personalSummary?.linkedLearnersCount === 1 &&
        sumStu.data?.approvalQueueCount === 0,
      `p=${sumP.data?.sector}, s=${sumS.data?.sector}, h=${sumH.data?.sector}, stuScope=${sumStu.data?.roleScope}, parLinked=${sumPar.data?.personalSummary?.linkedLearnersCount}`
    );

    // V303-03: Conflicting sector fails closed (409)
    const cSum = await api(baseUrl, 'GET', '/api/core/operations-summary', tokCAdm);
    const cSearch = await api(baseUrl, 'GET', '/api/core/search?q=test', tokCAdm);
    check('V303-03', 'Conflicting sector institution fails closed (409 SECTOR_FIELD_CONFLICT)', cSum.status === 409 && cSum.data?.code === 'SECTOR_FIELD_CONFLICT' && cSearch.status === 409, `sum=${cSum.status}/${cSum.data?.code}, search=${cSearch.status}`);

    // V303-04: Approval queue RBAC + multi-domain aggregation
    const qAdm = await api(baseUrl, 'GET', '/api/core/approval-queue', tokSAdm);
    const qStu = await api(baseUrl, 'GET', '/api/core/approval-queue', tokSStu);
    const domains = new Set((qAdm.data?.items || []).map((i: any) => i.domain));
    check(
      'V303-04',
      'Approval queue aggregates admissions, market moderations & payment verifications; blocks students (403)',
      qAdm.status === 200 && domains.has('ADMISSION') && domains.has('MARKET_MODERATION') && domains.has('PAYMENT_VERIFICATION') && qStu.status === 403,
      `count=${qAdm.data?.count}, domains=${Array.from(domains).join('|')}, stu=${qStu.status}`
    );

    // V303-05: Scoped unified search isolation
    const sParHidden = await api(baseUrl, 'GET', '/api/core/search?q=Beta', tokSPar);
    const sParOwn = await api(baseUrl, 'GET', '/api/core/search?q=Alpha', tokSPar);
    const sStuDraft = await api(baseUrl, 'GET', '/api/core/search?q=Draft', tokSStu);
    const sStuStaff = await api(baseUrl, 'GET', '/api/core/search?q=Secret', tokSStu);
    const sCross = await api(baseUrl, 'GET', '/api/core/search?q=Primary', tokSAdm);
    check(
      'V303-05',
      'Scoped unified search hides unlinked learners, staff, drafts & cross-tenant records',
      (sParHidden.data?.results?.students || []).length === 0 &&
        (sParOwn.data?.results?.students || []).length === 1 &&
        (sStuDraft.data?.results?.marketListings || []).length === 0 &&
        (sStuStaff.data?.results?.staff || []).length === 0 &&
        (sCross.data?.results?.students || []).length === 0,
      `parHid=${sParHidden.data?.results?.students?.length}, parOwn=${sParOwn.data?.results?.students?.length}, stuDraft=${sStuDraft.data?.results?.marketListings?.length}, stuStaff=${sStuStaff.data?.results?.staff?.length}, cross=${sCross.data?.results?.students?.length}`
    );

    // V303-06: Timetable conflict detection
    const ttRes = await api(baseUrl, 'GET', '/api/core/automation/timetable-conflicts', tokSAdm);
    const ttStu = await api(baseUrl, 'GET', '/api/core/automation/timetable-conflicts', tokSStu);
    check('V303-06', 'Timetable conflict detector flags teacher double-booking & blocks publishing', ttRes.status === 200 && ttRes.data?.conflictCount >= 1 && ttRes.data?.publishBlocked === true && ttStu.status === 403, `conflicts=${ttRes.data?.conflictCount}, publishBlocked=${ttRes.data?.publishBlocked}, stu=${ttStu.status}`);

    // V303-07: Bulk student dry-run validator (sector class rules + zero mutation)
    const beforeCount = readServerDB().students.length;
    const bulkRes = await api(baseUrl, 'POST', '/api/core/automation/bulk-students/validate', tokSAdm, {
      rows: [
        { admissionNumber: 'S303-NEW1', fullName: 'Valid Learner', classGrade: 'S.4' },
        { admissionNumber: 'S303-NEW1', fullName: 'Batch Dup', classGrade: 'S.4' },
        { admissionNumber: 'S303-001', fullName: 'Existing Dup', classGrade: 'S.3' },
        { admissionNumber: 'S303-BAD', fullName: 'Wrong Sector Class', classGrade: 'P.5' },
      ],
    });
    const afterCount = readServerDB().students.length;
    check(
      'V303-07',
      'Bulk student dry-run validates sector class formats & duplicates without mutating DB',
      bulkRes.status === 200 &&
        bulkRes.data?.dryRunOnly === true &&
        bulkRes.data?.validCount === 1 &&
        bulkRes.data?.duplicateCount === 2 &&
        bulkRes.data?.invalidCount === 1 &&
        bulkRes.data?.readyToCommit === false &&
        beforeCount === afterCount,
      `valid=${bulkRes.data?.validCount}, dup=${bulkRes.data?.duplicateCount}, inv=${bulkRes.data?.invalidCount}, dbUnchanged=${beforeCount === afterCount}`
    );

    // V303-08: Three-domain financial reconciliation separation + RBAC
    const finRes = await api(baseUrl, 'GET', '/api/core/finance/reconciliation', tokSBur);
    const finTch = await api(baseUrl, 'GET', '/api/core/finance/reconciliation', tokSTch);
    const finStu = await api(baseUrl, 'GET', '/api/core/finance/reconciliation', tokSStu);
    check(
      'V303-08',
      '3-domain reconciliation keeps Fees, Market & Subscriptions separate and blocks non-finance roles (403)',
      finRes.status === 200 &&
        finRes.data?.domainsStrictlySeparated === true &&
        finRes.data?.institutionalFees?.verifiedTotalUGX === 450000 &&
        finRes.data?.institutionalFees?.pendingVerificationUGX === 200000 &&
        finRes.data?.schoolMarket?.verifiedTotalUGX === 30000 &&
        finRes.data?.schoolMarket?.pendingVerificationUGX === 15000 &&
        finRes.data?.platformSubscriptions?.activeOrPaidCount === 1 &&
        finTch.status === 403 &&
        finStu.status === 403,
      `fees=${finRes.data?.institutionalFees?.verifiedTotalUGX}/${finRes.data?.institutionalFees?.pendingVerificationUGX}, mkt=${finRes.data?.schoolMarket?.verifiedTotalUGX}/${finRes.data?.schoolMarket?.pendingVerificationUGX}, sub=${finRes.data?.platformSubscriptions?.activeOrPaidCount}, tch=${finTch.status}, stu=${finStu.status}`
    );

    // V303-09: Universal communications honesty & consent guard
    const cInApp = await api(baseUrl, 'POST', '/api/core/communications/send', tokSAdm, {
      channel: 'IN_APP',
      audience: 'ALL_STAFF',
      subject: 'Staff Meeting',
      message: 'Briefing at 4pm.',
    });
    const cSmsNoConsent = await api(baseUrl, 'POST', '/api/core/communications/send', tokSAdm, {
      channel: 'SMS',
      audience: 'PARENTS',
      subject: 'Notice',
      message: 'Test',
    });
    const cSmsHonest = await api(baseUrl, 'POST', '/api/core/communications/send', tokSAdm, {
      channel: 'SMS',
      audience: 'PARENTS',
      subject: 'Notice',
      message: 'Test',
      consentVerified: true,
    });
    const cStuBlocked = await api(baseUrl, 'POST', '/api/core/communications/send', tokSStu, {
      channel: 'IN_APP',
      subject: 'Spam',
      message: 'Nope',
    });
    check(
      'V303-09',
      'Communications enforces consent, reports UNCONFIGURED_PROVIDER honestly & blocks students (403)',
      cInApp.status === 201 &&
        cInApp.data?.deliveryStatus === 'DELIVERED_IN_APP' &&
        cSmsNoConsent.status === 400 &&
        cSmsNoConsent.data?.code === 'CONSENT_REQUIRED' &&
        cSmsHonest.status === 201 &&
        cSmsHonest.data?.deliveryStatus === 'UNCONFIGURED_PROVIDER' &&
        cSmsHonest.data?.fabricatedExternalDelivery === false &&
        cStuBlocked.status === 403,
      `inApp=${cInApp.data?.deliveryStatus}, noConsent=${cSmsNoConsent.status}, sms=${cSmsHonest.data?.deliveryStatus}, stu=${cStuBlocked.status}`
    );

    // V303-10: AI briefing guardrails (autonomous action block, finance RBAC, privacy flags)
    const aiBlock = await api(baseUrl, 'POST', '/api/core/ai/briefing', tokSAdm, { requestedAction: 'modify_grade' });
    const aiFinTch = await api(baseUrl, 'POST', '/api/core/ai/briefing', tokSTch, { mode: 'financial_summary', deterministicOnly: true });
    const aiSafe = await api(baseUrl, 'POST', '/api/core/ai/briefing', tokSAdm, { mode: 'executive_briefing', deterministicOnly: true });
    check(
      'V303-10',
      'AI briefing blocks autonomous decisions (403), gates financial summary & enforces privacy flags',
      aiBlock.status === 403 &&
        aiBlock.data?.code === 'AI_AUTONOMOUS_DECISION_BLOCKED' &&
        aiFinTch.status === 403 &&
        aiSafe.status === 200 &&
        aiSafe.data?.safeguardingExcluded === true &&
        aiSafe.data?.humanApprovalRequired === true,
      `block=${aiBlock.status}/${aiBlock.data?.code}, finTch=${aiFinTch.status}, safe=${aiSafe.status}/excl=${aiSafe.data?.safeguardingExcluded}`
    );

    // V303-11: Honest measured benchmarks (synthetic 2,000-student institution in isolated DB)
    const sumTimes: number[] = [];
    const searchTimes: number[] = [];
    const ttTimes: number[] = [];
    for (let i = 0; i < 10; i++) {
      sumTimes.push((await api(baseUrl, 'GET', '/api/core/operations-summary', tokBAdm)).ms);
      searchTimes.push((await api(baseUrl, 'GET', '/api/core/search?q=Student199', tokBAdm)).ms);
      ttTimes.push((await api(baseUrl, 'GET', '/api/core/automation/timetable-conflicts', tokBAdm)).ms);
    }
    const bulk500Rows = Array.from({ length: 500 }, (_, i) => ({
      admissionNumber: `BN-NEW-${i}`,
      fullName: `Bulk Learner ${i}`,
      classGrade: 'S.2',
    }));
    const bulkBench = await api(baseUrl, 'POST', '/api/core/automation/bulk-students/validate', tokBAdm, { rows: bulk500Rows });
    const sumP50 = percentile(sumTimes, 50);
    const sumP95 = percentile(sumTimes, 95);
    const srchP50 = percentile(searchTimes, 50);
    const srchP95 = percentile(searchTimes, 95);
    const ttP50 = percentile(ttTimes, 50);
    check(
      'V303-11',
      'Measured 2,000-student benchmarks complete cleanly (operations-summary, search, 120-slot timetable, 500-row bulk)',
      bulkBench.status === 200 && bulkBench.data?.validCount === 500 && sumP95 < 1000 && srchP95 < 1000,
      `sumP50=${sumP50}ms/p95=${sumP95}ms, searchP50=${srchP50}ms/p95=${srchP95}ms, ttP50=${ttP50}ms, bulk500=${bulkBench.ms}ms`
    );

    // V303-12: Live DB byte-identical
    const postHash = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');
    check('V303-12', 'Live data/schoolsoul_db.json remained byte-identical during V30.3 suite', postHash === PRE_LIVE_HASH, `hashMatch=${postHash === PRE_LIVE_HASH}`);
  } finally {
    server.close();
    fs.rmSync(ISO_DIR, { recursive: true, force: true });
  }

  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`=== V30.3 UNIFIED SYSTEM & BENCHMARK SUITE: ${results.length - failed}/${results.length} PASSED, ${failed} FAILED ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
