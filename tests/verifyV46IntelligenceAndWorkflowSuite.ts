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

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

async function run() {
  const results: CheckResult[] = [];
  const record = (id: string, name: string, pass: boolean, detail: string) => {
    results.push({ id, name, pass, detail });
    console.log(`${pass ? 'PASS' : 'FAIL'} [${id}] ${name} — ${detail}`);
  };

  const preHash = computeFileSha256(LIVE_DB_FILE);
  assert.strictEqual(preHash, EXPECTED_BASELINE_SHA256, `Unexpected pre-run live DB hash: ${preHash}`);

  const isolated = createIsolatedTestEnv({ prefix: 'schoolsoul-v46-suite-', copyLiveDb: true });
  let appServer: http.Server | null = null;

  try {
    const storeMod = await import('../server/db/store');
    const authMod = await import('../server/middleware/authMiddleware');
    const intelMod = await import('../server/routes/intelligence');

    const EMPTY = 'school-v46-empty';
    const SEC = 'school-v46-secondary';
    const PRI = 'school-v46-primary';
    const HE = 'school-v46-highered';

    storeMod.mutateServerDB((db: any) => {
      db.v17Institutions = Array.isArray(db.v17Institutions) ? db.v17Institutions : [];
      db.v17Institutions.push(
        { id: EMPTY, schoolId: EMPTY, schoolName: 'V46 Empty School', educationSector: 'SECONDARY', sectorLocked: true, isDemo: false, currency: 'UGX' },
        { id: SEC, schoolId: SEC, schoolName: 'V46 Secondary College', educationSector: 'SECONDARY', sectorLocked: true, isDemo: false, currency: 'UGX' },
        { id: PRI, schoolId: PRI, schoolName: 'V46 Primary Academy', educationSector: 'PRIMARY', sectorLocked: true, isDemo: false, currency: 'UGX' },
        { id: HE, schoolId: HE, schoolName: 'V46 Institute of Tech', educationSector: 'HIGHER_EDUCATION', sectorLocked: true, isDemo: false, currency: 'UGX' }
      );

      db.users = Array.isArray(db.users) ? db.users : [];
      db.users.push(
        { id: 'u-v46-empty-admin', username: 'v46_empty_admin', fullName: 'Empty Admin', role: 'Administrator', schoolId: EMPTY, status: 'Active' },
        { id: 'u-v46-sec-bursar', username: 'v46_sec_bursar', fullName: 'Sec Bursar', role: 'Bursar', schoolId: SEC, status: 'Active' },
        { id: 'u-v46-sec-head', username: 'v46_sec_head', fullName: 'Sec Head', role: 'Headteacher', schoolId: SEC, status: 'Active' },
        { id: 'u-v46-sec-parent', username: 'v46_sec_parent', fullName: 'Sec Parent', role: 'Parent', schoolId: SEC, status: 'Active' },
        { id: 'u-v46-sec-student', username: 'v46_sec_student', fullName: 'Sec Student', role: 'Student', schoolId: SEC, status: 'Active' },
        { id: 'u-v46-pri-head', username: 'v46_pri_head', fullName: 'Pri Head', role: 'Headteacher', schoolId: PRI, status: 'Active' },
        { id: 'u-v46-he-vc', username: 'v46_he_vc', fullName: 'HE VC', role: 'Vice Chancellor', schoolId: HE, status: 'Active' }
      );

      // Secondary populated students: 1 flagged (low att + low marks + 95d overdue fees), 1 healthy, 1 withdrawn, 1 synthetic
      db.students = Array.isArray(db.students) ? db.students : [];
      db.students.push(
        { id: 'stu-v46-s1', schoolId: SEC, studentId: 'LIN-V46-1', fullName: 'Risk Learner', classGrade: 'Senior 3', status: 'Active', enrolmentDate: '2026-01-10', dataProvenance: 'REAL_INSTITUTIONAL_DATA' },
        { id: 'stu-v46-s2', schoolId: SEC, studentId: 'LIN-V46-2', fullName: 'Healthy Learner', classGrade: 'Senior 3', status: 'Active', enrolmentDate: '2026-01-12', dataProvenance: 'REAL_INSTITUTIONAL_DATA' },
        { id: 'stu-v46-s3', schoolId: SEC, studentId: 'LIN-V46-3', fullName: 'Cleared Late Paid', classGrade: 'Senior 4', status: 'Active', enrolmentDate: '2026-02-01', dataProvenance: 'REAL_INSTITUTIONAL_DATA' },
        { id: 'stu-v46-s4', schoolId: SEC, studentId: 'LIN-V46-4', fullName: 'Withdrawn Learner', classGrade: 'Senior 4', status: 'Withdrawn', enrolmentDate: '2026-01-15', dataProvenance: 'REAL_INSTITUTIONAL_DATA' },
        { id: 'stu-v46-syn', schoolId: SEC, studentId: 'LIN-V46-SYN', fullName: 'Synthetic Demo', classGrade: 'Senior 3', status: 'Active', dataProvenance: 'SYNTHETIC_DEMO_DATA' },
        { id: 'stu-v46-p1', schoolId: PRI, studentId: 'LIN-V46-P1', fullName: 'Primary Pupil', classGrade: 'Primary 7', status: 'Active' },
        { id: 'stu-v46-h1', schoolId: HE, studentId: 'LIN-V46-H1', fullName: 'HE Scholar', classGrade: 'Year 2', programmeName: 'BSc Software Engineering', status: 'Active' }
      );

      // Fee accounts with distinct ageing buckets + 1 synthetic account excluded
      db.studentFeeAccounts = Array.isArray(db.studentFeeAccounts) ? db.studentFeeAccounts : [];
      db.studentFeeAccounts.push(
        { id: 'fa-v46-s1', schoolId: SEC, studentId: 'stu-v46-s1', netBilledUGX: 1000000, dueDate: isoDaysAgo(95), dataProvenance: 'REAL_INSTITUTIONAL_DATA' }, // 90+ bucket
        { id: 'fa-v46-s2', schoolId: SEC, studentId: 'stu-v46-s2', netBilledUGX: 1000000, dueDate: isoDaysAgo(45), dataProvenance: 'REAL_INSTITUTIONAL_DATA' }, // 31-60 bucket
        { id: 'fa-v46-s3', schoolId: SEC, studentId: 'stu-v46-s3', netBilledUGX: 800000, dueDate: isoDaysAgo(100), dataProvenance: 'REAL_INSTITUTIONAL_DATA' }, // fully settled via paymentRecords -> 0 outstanding (NOT flagged!)
        { id: 'fa-v46-syn', schoolId: SEC, studentId: 'stu-v46-syn', netBilledUGX: 99999999, dueDate: isoDaysAgo(120), dataProvenance: 'SYNTHETIC_DEMO_DATA' }
      );

      // Payments: 2 distinct historical months for SCHOOL_FEES + separate SCHOOL_MARKET + SAAS_SUBSCRIPTION + TEST_DATA excluded
      db.paymentRecords = Array.isArray(db.paymentRecords) ? db.paymentRecords : [];
      db.paymentRecords.push(
        { id: 'pay-v46-1', schoolId: SEC, studentId: 'stu-v46-s2', amountUGX: 500000, ledgerScope: 'SCHOOL_FEES', status: 'Completed', paymentDate: '2026-01-15', dataProvenance: 'REAL_INSTITUTIONAL_DATA' },
        { id: 'pay-v46-2', schoolId: SEC, studentId: 'stu-v46-s3', amountUGX: 800000, ledgerScope: 'SCHOOL_FEES', status: 'Completed', paymentDate: '2026-02-20', dataProvenance: 'REAL_INSTITUTIONAL_DATA' },
        { id: 'pay-v46-mkt', schoolId: SEC, studentId: 'stu-v46-s2', amountUGX: 150000, ledgerScope: 'SCHOOL_MARKET', status: 'Completed', paymentDate: '2026-02-22', dataProvenance: 'REAL_INSTITUTIONAL_DATA' },
        { id: 'pay-v46-saas', schoolId: SEC, amountUGX: 300000, ledgerScope: 'SAAS_SUBSCRIPTION', status: 'Completed', paymentDate: '2026-02-25', dataProvenance: 'REAL_INSTITUTIONAL_DATA' },
        { id: 'pay-v46-test', schoolId: SEC, studentId: 'stu-v46-s1', amountUGX: 50000000, ledgerScope: 'SCHOOL_FEES', status: 'Completed', paymentDate: '2026-02-28', dataProvenance: 'TEST_DATA' }
      );

      db.expenses = Array.isArray(db.expenses) ? db.expenses : [];
      db.expenses.push(
        { id: 'exp-v46-1', schoolId: SEC, amountUGX: 200000, date: '2026-01-20', category: 'Utilities' },
        { id: 'exp-v46-2', schoolId: SEC, amountUGX: 300000, date: '2026-02-18', category: 'Supplies' }
      );

      db.budgets = Array.isArray(db.budgets) ? db.budgets : [];
      db.budgets.push({ id: 'bud-v46-1', schoolId: SEC, name: 'Term 1 Ops', allocatedAmountUGX: 900000, spentAmountUGX: 500000 });

      db.v26BankReconciliations = Array.isArray(db.v26BankReconciliations) ? db.v26BankReconciliations : [];
      db.v26BankReconciliations.push(
        { id: 'rec-v46-1', schoolId: SEC, ledgerScope: 'SCHOOL_FEES', status: 'RECONCILED', variance: 0 },
        { id: 'rec-v46-2', schoolId: SEC, ledgerScope: 'SCHOOL_MARKET', status: 'DISCREPANCY_OPEN', variance: 25000 }
      );

      // Attendance: s1 has 1/4 present (25% -> flagged), s2 has 4/4 present (100% -> healthy), 1 synthetic excluded
      db.studentAttendance = Array.isArray(db.studentAttendance) ? db.studentAttendance : [];
      db.studentAttendance.push(
        { id: 'att-v46-1', schoolId: SEC, studentId: 'stu-v46-s1', date: '2026-02-01', status: 'Absent' },
        { id: 'att-v46-2', schoolId: SEC, studentId: 'stu-v46-s1', date: '2026-02-02', status: 'Absent' },
        { id: 'att-v46-3', schoolId: SEC, studentId: 'stu-v46-s1', date: '2026-02-03', status: 'Absent' },
        { id: 'att-v46-4', schoolId: SEC, studentId: 'stu-v46-s1', date: '2026-02-04', status: 'Present' },
        { id: 'att-v46-5', schoolId: SEC, studentId: 'stu-v46-s2', date: '2026-02-01', status: 'Present' },
        { id: 'att-v46-6', schoolId: SEC, studentId: 'stu-v46-s2', date: '2026-02-02', status: 'Present' },
        { id: 'att-v46-7', schoolId: SEC, studentId: 'stu-v46-s2', date: '2026-02-03', status: 'Late' },
        { id: 'att-v46-8', schoolId: SEC, studentId: 'stu-v46-s2', date: '2026-02-04', status: 'Present' },
        { id: 'att-v46-syn', schoolId: SEC, studentId: 'stu-v46-s2', date: '2026-02-05', status: 'Absent', dataProvenance: 'SYNTHETIC_DEMO_DATA' }
      );

      // Marks: s1 mean 30% (< 40% -> flagged), s2 mean 80%, 1 test mark excluded
      db.studentMarks = Array.isArray(db.studentMarks) ? db.studentMarks : [];
      db.studentMarks.push(
        { id: 'mk-v46-1', schoolId: SEC, studentId: 'stu-v46-s1', subjectName: 'Mathematics', score: 25, grade: 'F9' },
        { id: 'mk-v46-2', schoolId: SEC, studentId: 'stu-v46-s1', subjectName: 'English', score: 35, grade: 'F9' },
        { id: 'mk-v46-3', schoolId: SEC, studentId: 'stu-v46-s2', subjectName: 'Mathematics', score: 85, grade: 'D1' },
        { id: 'mk-v46-4', schoolId: SEC, studentId: 'stu-v46-s2', subjectName: 'English', score: 75, grade: 'D2' },
        { id: 'mk-v46-test', schoolId: SEC, studentId: 'stu-v46-s2', subjectName: 'Mathematics', score: 1, dataProvenance: 'TEST_DATA' }
      );

      // Secondary ops records
      db.aLevelCombinations = Array.isArray(db.aLevelCombinations) ? db.aLevelCombinations : [];
      db.aLevelCombinations.push({ id: 'comb-v46-1', schoolId: SEC, code: 'PCM/ICT' });
      db.dormitories = Array.isArray(db.dormitories) ? db.dormitories : [];
      db.dormitories.push({ id: 'dorm-v46-1', schoolId: SEC, name: 'Crane House' });
      db.exeatPasses = Array.isArray(db.exeatPasses) ? db.exeatPasses : [];
      db.exeatPasses.push({ id: 'ex-v46-1', schoolId: SEC, status: 'Approved' });

      // Primary PLE record
      db.v26PleReadinessRecords = Array.isArray(db.v26PleReadinessRecords) ? db.v26PleReadinessRecords : [];
      db.v26PleReadinessRecords.push({ id: 'ple-v46-1', schoolId: PRI, studentId: 'stu-v46-p1', readinessBand: 'READY' });

      // Higher Ed course regs + TVET + internships
      db.courseRegistrations = Array.isArray(db.courseRegistrations) ? db.courseRegistrations : [];
      db.courseRegistrations.push(
        { id: 'cr-v46-1', schoolId: HE, studentId: 'stu-v46-h1', creditUnits: 4, status: 'Completed', gradePoint: 4.5, passed: true },
        { id: 'cr-v46-2', schoolId: HE, studentId: 'stu-v46-h1', creditUnits: 4, status: 'Completed', gradePoint: 1.5, passed: false }
      );
      db.v26TvetAssessments = Array.isArray(db.v26TvetAssessments) ? db.v26TvetAssessments : [];
      db.v26TvetAssessments.push(
        { id: 'tv-v46-1', schoolId: HE, studentId: 'stu-v46-h1', competencyStatus: 'COMPETENT' },
        { id: 'tv-v46-2', schoolId: HE, studentId: 'stu-v46-h1', competencyStatus: 'NOT_YET_COMPETENT' }
      );
      db.internships = Array.isArray(db.internships) ? db.internships : [];
      db.internships.push({ id: 'int-v46-1', schoolId: HE, studentId: 'stu-v46-h1' });
    });

    const app = express();
    app.use(express.json({ limit: '2mb' }));
    app.use(authMod.authenticateJWT);
    app.use('/api/intelligence', intelMod.default);

    const started = await startTempServer(app);
    appServer = started.server;
    const base = started.baseUrl;

    const tokEmpty = authMod.generateJWT({ id: 'u-v46-empty-admin', username: 'v46_empty_admin', role: 'Administrator', schoolId: EMPTY });
    const tokBursar = authMod.generateJWT({ id: 'u-v46-sec-bursar', username: 'v46_sec_bursar', role: 'Bursar', schoolId: SEC });
    const tokHead = authMod.generateJWT({ id: 'u-v46-sec-head', username: 'v46_sec_head', role: 'Headteacher', schoolId: SEC });
    const tokParent = authMod.generateJWT({ id: 'u-v46-sec-parent', username: 'v46_sec_parent', role: 'Parent', schoolId: SEC });
    const tokStudent = authMod.generateJWT({ id: 'u-v46-sec-student', username: 'v46_sec_student', role: 'Student', schoolId: SEC });
    const tokPri = authMod.generateJWT({ id: 'u-v46-pri-head', username: 'v46_pri_head', role: 'Headteacher', schoolId: PRI });
    const tokHe = authMod.generateJWT({ id: 'u-v46-he-vc', username: 'v46_he_vc', role: 'Vice Chancellor', schoolId: HE });

    const reqJson = async (urlPath: string, token: string) => {
      const res = await fetch(`${base}${urlPath}`, { headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json().catch(() => ({}));
      return { status: res.status, json };
    };

    const reqText = async (urlPath: string, token: string) => {
      const res = await fetch(`${base}${urlPath}`, { headers: { Authorization: `Bearer ${token}` } });
      const text = await res.text();
      return { status: res.status, contentType: res.headers.get('content-type') || '', text };
    };

    // 1. Empty tenant: zero fabricated defaults (never 620000000 / 480000000), INSUFFICIENT_DATA forecast, NOT_RECORDED attendance
    {
      const fin = await reqJson('/api/intelligence/financial-live', tokEmpty);
      const sch = await reqJson('/api/intelligence/school-live', tokEmpty);
      const noFakeFin =
        fin.status === 200 &&
        fin.json.dataState === 'NOT_RECORDED' &&
        fin.json.ledgers?.SCHOOL_FEES?.collectionRatePct === null &&
        fin.json.ledgers?.SCHOOL_FEES?.totalBilledUGX === 0 &&
        fin.json.forecast?.status === 'INSUFFICIENT_DATA' &&
        fin.json.forecast?.projectedMonthlyIncomeUGX === null &&
        !JSON.stringify(fin.json).includes('620000000') &&
        !JSON.stringify(fin.json).includes('480000000');
      const noFakeSch =
        sch.status === 200 &&
        sch.json.attendance?.state === 'NOT_RECORDED' &&
        sch.json.attendance?.ratePct === null &&
        sch.json.academics?.state === 'NOT_RECORDED' &&
        sch.json.academics?.meanScorePct === null &&
        sch.json.earlyWarnings?.totalFlagged === 0;
      record(
        'V46-EMPTY-01',
        'Empty tenant returns NOT_RECORDED / INSUFFICIENT_DATA with zero fabricated totals or forecasts',
        noFakeFin && noFakeSch,
        `finState=${fin.json.dataState}, fc=${fin.json.forecast?.status}, att=${sch.json.attendance?.state}, acad=${sch.json.academics?.state}`
      );
    }

    // 2. Strict 3-ledger separation & synthetic/test exclusion
    {
      const fin = await reqJson('/api/intelligence/financial-live', tokBursar);
      const l = fin.json.ledgers;
      const prov = fin.json.provenance;
      record(
        'V46-FIN-LEDGER',
        'Financial intelligence separates 3 ledgers and excludes SYNTHETIC_DEMO_DATA & TEST_DATA',
        fin.status === 200 &&
        l.SCHOOL_FEES.totalBilledUGX === 2800000 &&
        l.SCHOOL_FEES.totalCollectedUGX === 1300000 &&
        l.SCHOOL_FEES.totalOutstandingUGX === 1500000 &&
        l.SCHOOL_MARKET.settledTotalUGX === 150000 &&
        l.SAAS_SUBSCRIPTION.settledTotalUGX === 300000 &&
        prov.accounts.excludedFromRealMetrics === 1 &&
        prov.payments.excludedFromRealMetrics === 1,
        `fees=${l?.SCHOOL_FEES?.totalCollectedUGX}/${l?.SCHOOL_FEES?.totalBilledUGX}, mkt=${l?.SCHOOL_MARKET?.settledTotalUGX}, saas=${l?.SAAS_SUBSCRIPTION?.settledTotalUGX}, excluded=${prov?.accounts?.excludedFromRealMetrics}/${prov?.payments?.excludedFromRealMetrics}`
      );
    }

    // 3. Monthly series, delta, moving-average forecast, fee ageing, budget variance & reconciliations
    {
      const fin = await reqJson('/api/intelligence/financial-live', tokBursar);
      const ok =
        fin.json.monthlySeries?.length === 2 &&
        fin.json.periodComparison?.incomeDeltaPct === 60 &&
        fin.json.forecast?.status === 'AVAILABLE' &&
        fin.json.forecast?.projectedMonthlyIncomeUGX === 650000 &&
        fin.json.feeAgeing?.['90+']?.count === 1 &&
        fin.json.feeAgeing?.['90+']?.amount === 1000000 &&
        fin.json.feeAgeing?.['31-60']?.count === 1 &&
        fin.json.feeAgeing?.['31-60']?.amount === 500000 &&
        fin.json.expenditure?.totalRecordedUGX === 500000 &&
        fin.json.expenditure?.budgetVarianceUGX === 400000 &&
        fin.json.reconciliationSummary?.reconciledCount === 1 &&
        fin.json.reconciliationSummary?.openDiscrepanciesCount === 1 &&
        fin.json.reconciliationSummary?.totalAbsVarianceUGX === 25000;
      record(
        'V46-FIN-HIST',
        'Historical trend, period delta, moving-average forecast, fee ageing, budget variance & reconciliations are exact',
        ok,
        `months=${fin.json.monthlySeries?.length}, delta=${fin.json.periodComparison?.incomeDeltaPct}%, fc=${fin.json.forecast?.projectedMonthlyIncomeUGX}, 90+=${fin.json.feeAgeing?.['90+']?.amount}, exp=${fin.json.expenditure?.totalRecordedUGX}, recOpen=${fin.json.reconciliationSummary?.openDiscrepanciesCount}`
      );
    }

    // 4. Secondary school intelligence + evidence-backed early warnings (paid-off student NOT flagged!)
    {
      const sch = await reqJson('/api/intelligence/school-live', tokHead);
      const flagged = sch.json.earlyWarnings?.items || [];
      const s1Flag = flagged.find((w: any) => w.studentId === 'stu-v46-s1');
      const s2Flag = flagged.find((w: any) => w.studentId === 'stu-v46-s2');
      const s3Flag = flagged.find((w: any) => w.studentId === 'stu-v46-s3');
      record(
        'V46-SCH-WARN',
        'School intelligence computes provenance-clean stats and evidence-backed early warnings (settled student not flagged)',
        sch.status === 200 &&
        sch.json.provenance?.students?.excludedFromRealMetrics === 1 &&
        sch.json.provenance?.attendance?.excludedFromRealMetrics === 1 &&
        sch.json.provenance?.marks?.excludedFromRealMetrics === 1 &&
        sch.json.enrolment?.activeCount === 3 &&
        sch.json.enrolment?.withdrawnCount === 1 &&
        sch.json.attendance?.ratePct === 62.5 &&
        sch.json.academics?.meanScorePct === 55 &&
        sch.json.academics?.sectorIntelligence?.aLevelCombinationsCount === 1 &&
        sch.json.academics?.sectorIntelligence?.dormitoriesCount === 1 &&
        sch.json.academics?.sectorIntelligence?.activeExeatsCount === 1 &&
        sch.json.earlyWarnings?.totalFlagged === 1 &&
        s1Flag?.severity === 'HIGH' &&
        s1Flag?.evidence?.length === 3 &&
        !s2Flag &&
        !s3Flag,
        `att=${sch.json.attendance?.ratePct}%, mean=${sch.json.academics?.meanScorePct}%, flagged=${flagged.length}(s1Ev=${s1Flag?.evidence?.length}, s3Flag=${Boolean(s3Flag)})`
      );
    }

    // 5. Primary & Higher Ed sector-specific intelligence
    {
      const pri = await reqJson('/api/intelligence/school-live', tokPri);
      const he = await reqJson('/api/intelligence/school-live', tokHe);
      const pInt = pri.json.academics?.sectorIntelligence;
      const hInt = he.json.academics?.sectorIntelligence;
      record(
        'V46-SECTOR-INTEL',
        'Primary (PLE, officialUnebConnected=false) and Higher Ed/TVET (CGPA, pass/repeat, TVET, internships) intelligence accurate',
        pri.status === 200 && pInt?.sector === 'PRIMARY' && pInt?.pleReadinessCount === 1 && pInt?.officialUnebConnected === false &&
        he.status === 200 && hInt?.sector === 'HIGHER_EDUCATION' && hInt?.meanCgpa === 3 && hInt?.passedCoursesCount === 1 && hInt?.repeatOrFailedCount === 1 &&
        hInt?.tvetStatusBreakdown?.COMPETENT === 1 && hInt?.tvetStatusBreakdown?.NOT_YET_COMPETENT === 1 && hInt?.internshipsCount === 1,
        `priPle=${pInt?.pleReadinessCount}(uneb=${pInt?.officialUnebConnected}), heCgpa=${hInt?.meanCgpa}, tvetC=${hInt?.tvetStatusBreakdown?.COMPETENT}, int=${hInt?.internshipsCount}`
      );
    }

    // 6. Real CSV exports return 200 text/csv with institution metadata and live numbers
    {
      const fCsv = await reqText('/api/intelligence/export/financial-csv', tokBursar);
      const sCsv = await reqText('/api/intelligence/export/school-csv', tokHead);
      record(
        'V46-CSV-01',
        'Financial and School CSV exports stream real live numbers with institution headers',
        fCsv.status === 200 && fCsv.contentType.includes('text/csv') && fCsv.text.includes('V46 Secondary College') && fCsv.text.includes('1300000') && fCsv.text.includes('SCHOOL_MARKET') &&
        sCsv.status === 200 && sCsv.contentType.includes('text/csv') && sCsv.text.includes('V46 Secondary College') && sCsv.text.includes('Risk Learner') && sCsv.text.includes('Mathematics'),
        `finCsv=${fCsv.status}(${fCsv.text.length}b), schCsv=${sCsv.status}(${sCsv.text.length}b)`
      );
    }

    // 7. Strict RBAC: Parent & Student blocked (403) on all live intelligence & CSV endpoints
    {
      const checks = await Promise.all([
        reqJson('/api/intelligence/financial-live', tokParent),
        reqJson('/api/intelligence/financial-live', tokStudent),
        reqJson('/api/intelligence/school-live', tokParent),
        reqJson('/api/intelligence/school-live', tokStudent),
        reqText('/api/intelligence/export/financial-csv', tokParent),
        reqText('/api/intelligence/export/school-csv', tokStudent),
      ]);
      const all403 = checks.every((c) => c.status === 403);
      record('V46-RBAC-01', 'Parent and Student roles blocked (403) on live analytics and CSV exports', all403, `statuses=${checks.map((c) => c.status).join(',')}`);
    }

    // 8. Protected institutions remain SECONDARY and untouched
    {
      const dbNow = storeMod.readServerDB() as any;
      const insts = dbNow.v17Institutions || [];
      const p1 = insts.find((i: any) => i.id === 'school-acceptance-1796468424301');
      const p2 = insts.find((i: any) => i.id === 'demo-tenant-v20');
      const bothSafe =
        (!p1 || (p1.educationSector || p1.sector) === 'SECONDARY') &&
        (!p2 || (p2.educationSector || p2.sector) === 'SECONDARY');
      record('V46-GOV-01', 'Protected institutions remain SECONDARY and untouched', bothSafe, `p1=${p1?.educationSector || p1?.sector || 'absent'}, p2=${p2?.educationSector || p2?.sector || 'absent'}`);
    }
  } finally {
    if (appServer) {
      await new Promise<void>((r) => appServer!.close(() => r()));
    }
    isolated.cleanup();
  }

  const postHash = computeFileSha256(LIVE_DB_FILE);
  record('V46-SAFE-01', 'Live data/schoolsoul_db.json SHA-256 unchanged after V46 suite', postHash === EXPECTED_BASELINE_SHA256, `postHash=${postHash}`);

  const passed = results.filter((r) => r.pass).length;
  const failed = results.length - passed;
  console.log(`\n=== V46 INTELLIGENCE & WORKFLOW SUITE: ${passed}/${results.length} PASS (${failed} FAIL) ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('V46 suite crashed:', err);
  process.exit(1);
});
