import assert from 'assert';
import http from 'http';
import express from 'express';
import {
  computeFileSha256,
  createIsolatedTestEnv,
  LIVE_DB_FILE,
} from '../server/tests/helpers/isolatedTestEnv';

interface CheckResult {
  id: string;
  name: string;
  pass: boolean;
  detail: string;
}

const EXPECTED_BASELINE_SHA256 = process.env.EXPECTED_BASELINE_SHA256 || '0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64';

async function startTempServer(app: express.Express): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function run() {
  const results: CheckResult[] = [];
  const record = (id: string, name: string, pass: boolean, detail: string) => {
    results.push({ id, name, pass, detail });
    console.log(`${pass ? 'PASS' : 'FAIL'} [${id}] ${name} — ${detail}`);
  };

  const preHash = computeFileSha256(LIVE_DB_FILE);
  assert.strictEqual(preHash, EXPECTED_BASELINE_SHA256, `Unexpected pre-run live DB hash: ${preHash}`);

  const isolated = createIsolatedTestEnv({ prefix: 'schoolsoul-v45-suite-', copyLiveDb: true });
  let appServer: http.Server | null = null;

  try {
    const storeMod = await import('../server/db/store');
    const authMod = await import('../server/middleware/authMiddleware');
    const flwMod = await import('../server/services/flutterwaveService');
    const v25Mod = await import('../server/routes/v25Operations');
    const v26Mod = await import('../server/routes/v26Operations');
    const v306Mod = await import('../server/routes/v306OperationsHub');

    const PRI = 'school-v45-primary';
    const SEC = 'school-v45-secondary';
    const HE = 'school-v45-highered';

    storeMod.mutateServerDB((db: any) => {
      db.v17Institutions = Array.isArray(db.v17Institutions) ? db.v17Institutions : [];
      db.v17Institutions.push(
        { id: PRI, schoolId: PRI, schoolName: 'V45 Primary School', educationSector: 'PRIMARY', sectorLocked: true, isDemo: false },
        { id: SEC, schoolId: SEC, schoolName: 'V45 Secondary School', educationSector: 'SECONDARY', sectorLocked: true, isDemo: false },
        { id: HE, schoolId: HE, schoolName: 'V45 TVET & University', educationSector: 'HIGHER_EDUCATION', sectorLocked: true, isDemo: false }
      );
      db.users = Array.isArray(db.users) ? db.users : [];
      db.users.push(
        { id: 'u-v45-pri-admin', username: 'v45_pri_admin', fullName: 'Pri Head', role: 'Administrator', schoolId: PRI, status: 'Active' },
        { id: 'u-v45-sec-admin', username: 'v45_sec_admin', fullName: 'Sec Head', role: 'Administrator', schoolId: SEC, status: 'Active' },
        { id: 'u-v45-sec-bursar', username: 'v45_sec_bursar', fullName: 'Sec Bursar', role: 'Bursar', schoolId: SEC, status: 'Active' },
        { id: 'u-v45-he-admin', username: 'v45_he_admin', fullName: 'HE Registrar', role: 'Administrator', schoolId: HE, status: 'Active' },
        { id: 'u-v45-he-student', username: 'v45_he_student', fullName: 'Alice Student', role: 'Student', schoolId: HE, status: 'Active', matchedStudentId: 'stu-v45-he-1' },
        { id: 'u-v45-sec-parent', username: 'v45_sec_parent', fullName: 'Sec Parent', role: 'Parent', schoolId: SEC, status: 'Active', linkedChildrenIds: ['stu-v45-sec-1'] }
      );
      db.students = Array.isArray(db.students) ? db.students : [];
      db.students.push(
        { id: 'stu-v45-pri-1', schoolId: PRI, studentId: 'LIN-P1', admissionNumber: 'PRI-01', fullName: 'Ben Pupil', classGrade: 'Primary 7', status: 'Active' },
        { id: 'stu-v45-sec-1', schoolId: SEC, studentId: 'LIN-S1', admissionNumber: 'SEC-01', fullName: 'Cara Student', classGrade: 'Senior 3', status: 'Active' },
        { id: 'stu-v45-he-1', schoolId: HE, studentId: 'LIN-H1', admissionNumber: 'HE-01', fullName: 'Alice Student', classGrade: 'Year 2', programmeName: 'Diploma in Electrical Engineering', status: 'Active' },
        { id: 'stu-v45-he-2', schoolId: HE, studentId: 'LIN-H2', admissionNumber: 'HE-02', fullName: 'Other Student', classGrade: 'Year 2', status: 'Active' }
      );
      db.courseRegistrations = Array.isArray(db.courseRegistrations) ? db.courseRegistrations : [];
      db.courseRegistrations.push({
        id: 'cr-v45-1',
        schoolId: HE,
        studentId: 'stu-v45-he-1',
        courseCode: 'EE201',
        courseName: 'Power Systems',
        semester: 'Semester 1',
        academicYear: '2026',
        creditUnits: 4,
        status: 'Completed',
        letterGrade: 'A',
        gradePoint: 5.0,
        passed: true,
      });
      db.studentFeeAccounts = Array.isArray(db.studentFeeAccounts) ? db.studentFeeAccounts : [];
      db.studentFeeAccounts.push({
        id: 'fa-v45-he',
        schoolId: HE,
        studentId: 'stu-v45-he-1',
        totalBilledUGX: 1200000,
        netBilledUGX: 1200000,
        currency: 'UGX',
      });
      db.paymentRecords = Array.isArray(db.paymentRecords) ? db.paymentRecords : [];
      db.paymentRecords.push(
        { id: 'pay-v45-he-fee', schoolId: HE, studentId: 'stu-v45-he-1', amountUGX: 1200000, ledgerScope: 'SCHOOL_FEES', status: 'Completed' },
        { id: 'pay-v45-he-mkt', schoolId: HE, studentId: 'stu-v45-he-1', amountUGX: 50000, ledgerScope: 'SCHOOL_MARKET', status: 'Completed' }
      );
      db.timetableSlots = Array.isArray(db.timetableSlots) ? db.timetableSlots : [];
      db.timetableSlots.push({
        id: 'tt-v45-he',
        schoolId: HE,
        classGrade: 'Year 2',
        dayOfWeek: 'Tuesday',
        startTime: '10:00',
        endTime: '12:00',
        subjectName: 'Power Systems',
        roomName: 'Workshop 3',
      });
    });

    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use(authMod.authenticateJWT);
    app.use('/api/v25', v25Mod.default);
    app.use('/api/v26', v26Mod.default);
    app.use('/api/v306/ops', v306Mod.default);

    const started = await startTempServer(app);
    appServer = started.server;
    const base = started.baseUrl;

    const tokPri = authMod.generateJWT({ id: 'u-v45-pri-admin', username: 'v45_pri_admin', role: 'Administrator', schoolId: PRI });
    const tokSec = authMod.generateJWT({ id: 'u-v45-sec-admin', username: 'v45_sec_admin', role: 'Administrator', schoolId: SEC });
    const tokBursar = authMod.generateJWT({ id: 'u-v45-sec-bursar', username: 'v45_sec_bursar', role: 'Bursar', schoolId: SEC });
    const tokHe = authMod.generateJWT({ id: 'u-v45-he-admin', username: 'v45_he_admin', role: 'Administrator', schoolId: HE });
    const tokHeStudent = authMod.generateJWT({ id: 'u-v45-he-student', username: 'v45_he_student', role: 'Student', schoolId: HE });
    const tokSecParent = authMod.generateJWT({ id: 'u-v45-sec-parent', username: 'v45_sec_parent', role: 'Parent', schoolId: SEC });

    const reqJson = async (urlPath: string, token: string, opts: RequestInit = {}) => {
      const res = await fetch(`${base}${urlPath}`, {
        ...opts,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...(opts.headers || {}),
        },
      });
      const json = await res.json().catch(() => ({}));
      return { status: res.status, json };
    };

    // 1. Flutterwave fail-closed (no fake simulated successful redirect link)
    {
      const savedPayFlag = process.env.PAYMENTS_ENABLED;
      process.env.PAYMENTS_ENABLED = 'false';
      const flw = new flwMod.FlutterwavePaymentProvider();
      const res = await flw.createPayment({
        schoolId: SEC,
        invoiceId: 'INV-TEST-1',
        amount: 500000,
        currency: 'UGX',
        countryCode: 'UG',
        customerEmail: 'parent@example.org',
        customerName: 'Test Parent',
      } as any);
      process.env.PAYMENTS_ENABLED = savedPayFlag;
      record(
        'V45-PAY-01',
        'Flutterwave fails closed when PAYMENTS_ENABLED=false with zero fake checkout link',
        res.success === false && res.status === 'FAILED' && !String(res.redirectUrl || '').includes('status=successful'),
        `success=${res.success}, status=${res.status}, err=${res.errorMessage}`
      );
    }

    // 2. Enriched Student Portal (own-only, CGPA, timetable, NOT_RECORDED attendance, 3-ledger separation, PDF URLs)
    {
      const sp = await reqJson('/api/v306/ops/portal/student', tokHeStudent);
      const onlyFees = (sp.json.recentPayments || []).every((p: any) => p.ledgerScope !== 'SCHOOL_MARKET' && p.ledgerScope !== 'SAAS_SUBSCRIPTION');
      record(
        'V45-STU-01',
        'Enriched Student Portal returns own profile, CGPA, timetable, honest NOT_RECORDED attendance & isolated school fees',
        sp.status === 200 &&
        sp.json.profile?.id === 'stu-v45-he-1' &&
        sp.json.attendance?.state === 'NOT_RECORDED' &&
        sp.json.attendance?.ratePct === null &&
        sp.json.cgpa === 5 &&
        sp.json.earnedCredits === 4 &&
        sp.json.timetable?.length === 1 &&
        sp.json.fees?.outstandingBalanceUGX === 0 &&
        Boolean(sp.json.fees?.statementPdfUrl) &&
        Boolean(sp.json.fees?.clearancePdfUrl) &&
        Boolean(sp.json.transcriptPdfUrl) &&
        onlyFees,
        `status=${sp.status}, cgpa=${sp.json.cgpa}, credits=${sp.json.earnedCredits}, att=${sp.json.attendance?.state}, bal=${sp.json.fees?.outstandingBalanceUGX}, feeOnly=${onlyFees}`
      );
    }

    // 3. Primary Meals/Transport & PLE Practice Readiness (+ sector boundary enforcement)
    {
      const mPost = await reqJson('/api/v25/primary/meals-transport', tokPri, {
        method: 'POST',
        body: JSON.stringify({ type: 'MEAL', studentId: 'stu-v45-pri-1', routeOrMealPlan: 'Lunch Plan', status: 'Served' }),
      });
      const mBlockSec = await reqJson('/api/v25/primary/meals-transport', tokSec);
      const pPost = await reqJson('/api/v26/primary/ple-readiness', tokPri, {
        method: 'POST',
        body: JSON.stringify({ studentId: 'stu-v45-pri-1', academicYear: '2026', term: 'Term I', subjectScores: { Math: 82 }, practiceAggregate: 8, readinessBand: 'READY' }),
      });
      const pBlockHe = await reqJson('/api/v26/primary/ple-readiness', tokHe);
      record(
        'V45-PRI-01',
        'Primary meals/transport & internal PLE readiness persist and block non-Primary sectors (403)',
        mPost.status === 201 && mBlockSec.status === 403 && pPost.status === 201 && pPost.json.officialUnebConnected === false && pBlockHe.status === 403,
        `meal=${mPost.status}, mealSecBlock=${mBlockSec.status}, ple=${pPost.status}(uneb=${pPost.json.officialUnebConnected}), pleHeBlock=${pBlockHe.status}`
      );
    }

    // 4. Secondary Boarding Roll Call, House Points & Pocket Money (+ sector boundary enforcement)
    {
      const ba = await reqJson('/api/v25/boarding/attendance', tokSec, {
        method: 'POST',
        body: JSON.stringify({ studentId: 'stu-v45-sec-1', status: 'Present' }),
      });
      const hp = await reqJson('/api/v25/boarding/house-points', tokSec, {
        method: 'POST',
        body: JSON.stringify({ houseName: 'Crane House', points: 10, reason: 'Cleanliness' }),
      });
      const pm = await reqJson('/api/v25/boarding/pocket-money', tokBursar, {
        method: 'POST',
        body: JSON.stringify({ studentId: 'stu-v45-sec-1', type: 'DEPOSIT', amount: 50000 }),
      });
      const bSummary = await reqJson('/api/v25/boarding/summary', tokSec);
      const bBlockPri = await reqJson('/api/v25/boarding/summary', tokPri);
      record(
        'V45-SEC-01',
        'Secondary boarding roll call, house points & pocket money persist and block non-Secondary sectors (403)',
        ba.status === 201 && hp.status === 201 && pm.status === 201 &&
        bSummary.json.attendanceLogs?.length === 1 &&
        bSummary.json.housePoints?.length === 1 &&
        bSummary.json.pocketMoney?.length === 1 &&
        bBlockPri.status === 403,
        `ba=${ba.status}, hp=${hp.status}, pm=${pm.status}, priBlock=${bBlockPri.status}`
      );
    }

    // 5. Higher Ed & TVET Practical Competency Assessments (+ sector boundary enforcement)
    {
      const tPost = await reqJson('/api/v26/higher-ed/tvet-assessments', tokHe, {
        method: 'POST',
        body: JSON.stringify({ studentId: 'stu-v45-he-1', moduleOrUnit: 'Domestic Wiring Lab', competencyStatus: 'COMPETENT', equipmentUsed: 'Multimeter Kit' }),
      });
      const tGet = await reqJson('/api/v26/higher-ed/tvet-assessments', tokHe);
      const tBlockSec = await reqJson('/api/v26/higher-ed/tvet-assessments', tokSec);
      record(
        'V45-HE-01',
        'Higher Ed/TVET practical competency assessments persist and block non-HE sectors (403)',
        tPost.status === 201 && tGet.json.records?.length === 1 && tBlockSec.status === 403,
        `create=${tPost.status}, count=${tGet.json.records?.length}, secBlock=${tBlockSec.status}`
      );
    }

    // 6. Shared Finance Reconciliation (RBAC + variance calculation + ledger scope)
    {
      const rOk = await reqJson('/api/v26/finance/reconciliations', tokBursar, {
        method: 'POST',
        body: JSON.stringify({ ledgerScope: 'SCHOOL_FEES', accountLabel: 'Stanbic Main', statementDate: '2026-02-28', statementBalance: 1500000, cashbookBalance: 1500000 }),
      });
      const rDiff = await reqJson('/api/v26/finance/reconciliations', tokBursar, {
        method: 'POST',
        body: JSON.stringify({ ledgerScope: 'SCHOOL_MARKET', accountLabel: 'MTN MoMo Wallet', statementDate: '2026-02-28', statementBalance: 250000, cashbookBalance: 200000 }),
      });
      const rParentBlocked = await reqJson('/api/v26/finance/reconciliations', tokSecParent);
      record(
        'V45-FIN-01',
        'Finance reconciliations compute exact variance, tag ledgerScope, and block parents (403)',
        rOk.status === 201 && rOk.json.reconciliation?.status === 'RECONCILED' &&
        rDiff.status === 201 && rDiff.json.reconciliation?.variance === 50000 && rDiff.json.reconciliation?.status === 'DISCREPANCY_OPEN' &&
        rParentBlocked.status === 403,
        `ok=${rOk.json.reconciliation?.status}, diffVar=${rDiff.json.reconciliation?.variance}(${rDiff.json.reconciliation?.status}), parentBlock=${rParentBlocked.status}`
      );
    }

    // 7. Shared Communications (honest PROVIDER_NOT_CONFIGURED, simulatedDelivery=false)
    {
      const cStatus = await reqJson('/api/v25/providers/status', tokSec);
      const cSend = await reqJson('/api/v25/communications/send', tokSec, {
        method: 'POST',
        body: JSON.stringify({ channel: 'SMS', recipientContact: '+256700000000', messageBody: 'Meeting reminder' }),
      });
      record(
        'V45-COM-01',
        'Communications adapter reports honest unconfigured state and never simulates delivery',
        cStatus.status === 200 && cSend.status === 201 && cSend.json.simulatedDelivery === false && cSend.json.deliveryStatus === 'PROVIDER_NOT_CONFIGURED',
        `status=${cStatus.status}, send=${cSend.status}, sim=${cSend.json.simulatedDelivery}, delivery=${cSend.json.deliveryStatus}`
      );
    }

    // 8. Protected Institutions Remain SECONDARY & Intact
    {
      const dbNow = storeMod.readServerDB() as any;
      const insts = dbNow.v17Institutions || [];
      const p1 = insts.find((i: any) => i.id === 'school-acceptance-1796468424301');
      const p2 = insts.find((i: any) => i.id === 'demo-tenant-v20');
      const bothSafe =
        (!p1 || (p1.educationSector || p1.sector) === 'SECONDARY') &&
        (!p2 || (p2.educationSector || p2.sector) === 'SECONDARY');
      record('V45-GOV-01', 'Protected institutions remain SECONDARY and untouched', bothSafe, `p1=${p1?.educationSector || p1?.sector || 'absent'}, p2=${p2?.educationSector || p2?.sector || 'absent'}`);
    }
  } finally {
    if (appServer) {
      await new Promise<void>((r) => appServer!.close(() => r()));
    }
    isolated.cleanup();
  }

  const postHash = computeFileSha256(LIVE_DB_FILE);
  record('V45-SAFE-01', 'Live data/schoolsoul_db.json SHA-256 unchanged after V45 suite', postHash === EXPECTED_BASELINE_SHA256, `postHash=${postHash}`);

  const passed = results.filter((r) => r.pass).length;
  const failed = results.length - passed;
  console.log(`\n=== V45 FULL-SYSTEM SUITE: ${passed}/${results.length} PASS (${failed} FAIL) ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('V45 suite crashed:', err);
  process.exit(1);
});
