import { Router } from 'express';
import { attachV310PgDomainEndpoints } from '../db/relational/v310RouteMigrationHelper';
import { GoogleGenAI } from '@google/genai';
import { readServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  belongsToCampus,
  belongsToTenant,
  normalizeServerRoleName,
  requireAuth,
  requireRoles,
  resolveTenantSchoolId,
  resolveUserCampusId,
} from '../middleware/authMiddleware';
import {
  computeFinancialIntelligence,
  computeSchoolIntelligence,
} from '../services/liveAnalyticsService';

const router = Router();
router.use(requireAuth);

function computeExplainableHealthIndex(db: any, schoolId: string, userCampusId: string | null) {
  const students = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  const attendance = (db.studentAttendance || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
  const feeAccounts = (db.studentFeeAccounts || []).filter((f: any) => belongsToTenant(f.schoolId, schoolId));
  const marks = (db.studentMarks || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId));
  const facilities = (db.v15Facilities || []).filter(
    (f: any) => belongsToTenant(f.schoolId, schoolId) && belongsToCampus(f.campusId, userCampusId)
  );
  const tickets = (db.v15ServiceTickets || []).filter(
    (t: any) => belongsToTenant(t.schoolId, schoolId) && belongsToCampus(t.campusId, userCampusId)
  );
  const risks = (db.v15RiskRegister || []).filter(
    (r: any) => belongsToTenant(r.schoolId, schoolId) && belongsToCampus(r.campusId, userCampusId)
  );

  // Component 1: Attendance Stability (Weight 25%)
  const attPositive = attendance.filter((a: any) =>
    ['Present', 'Late', 'Authorised Absence', 'Excused', 'School Activity'].includes(a.status)
  ).length;
  const attRate = attendance.length > 0 ? Math.round((attPositive / attendance.length) * 1000) / 10 : null;

  // Component 2: Fee Collection Health (Weight 25%)
  const totalBilled = feeAccounts.reduce((s: number, f: any) => s + Number(f.netBilledUGX || 0), 0);
  const totalPaid = feeAccounts.reduce((s: number, f: any) => s + Number(f.totalPaidUGX || 0), 0);
  const collectionRate = totalBilled > 0 ? Math.min(100, Math.round((totalPaid / totalBilled) * 1000) / 10) : null;

  // Component 3: Academic Assessment Engagement (Weight 20%)
  const academicCoverage = students.length > 0 && marks.length > 0 ? Math.min(100, Math.round((marks.length / Math.max(1, students.length)) * 50)) : null;

  // Component 4: Facility & Safety Readiness (Weight 15%)
  const safeFacilities = facilities.filter((f: any) => f.condition !== 'Unsafe').length;
  const facilityScore = facilities.length > 0 ? Math.round((safeFacilities / facilities.length) * 100) : null;

  // Component 5: Service Desk & Risk Governance (Weight 15%)
  const resolvedTickets = tickets.filter((t: any) => t.status === 'Resolved' || t.status === 'Closed').length;
  const serviceScore = tickets.length > 0 ? Math.round((resolvedTickets / tickets.length) * 100) : null;

  const indicators = [
    {
      id: 'attendance-stability',
      label: 'Learner Attendance Stability',
      weightPercent: 25,
      score: attRate,
      sampleSize: attendance.length,
      formula: 'Positive attendance logs / Total attendance logs * 100',
      dataAvailable: attRate !== null,
    },
    {
      id: 'finance-collection',
      label: 'Fee Collection Ratio',
      weightPercent: 25,
      score: collectionRate,
      sampleSize: feeAccounts.length,
      formula: 'Total collected UGX / Net billed UGX * 100',
      dataAvailable: collectionRate !== null,
    },
    {
      id: 'academic-coverage',
      label: 'Academic Assessment Recording',
      weightPercent: 20,
      score: academicCoverage,
      sampleSize: marks.length,
      formula: 'Recorded marks relative to active student body',
      dataAvailable: academicCoverage !== null,
    },
    {
      id: 'facility-safety',
      label: 'Facility Safety Readiness',
      weightPercent: 15,
      score: facilityScore,
      sampleSize: facilities.length,
      formula: 'Safe non-restricted facilities / Registered facilities * 100',
      dataAvailable: facilityScore !== null,
    },
    {
      id: 'service-resolution',
      label: 'Service Desk Resolution Rate',
      weightPercent: 15,
      score: serviceScore,
      sampleSize: tickets.length,
      formula: 'Resolved or closed tickets / Total service tickets * 100',
      dataAvailable: serviceScore !== null,
    },
  ];

  const available = indicators.filter((i) => i.dataAvailable && i.score !== null);
  const totalWeightCovered = available.reduce((s, i) => s + i.weightPercent, 0);
  const compositeScore =
    totalWeightCovered > 0
      ? Math.round(available.reduce((s, i) => s + Number(i.score) * (i.weightPercent / totalWeightCovered), 0) * 10) / 10
      : null;

  const highRisks = risks.filter((r: any) => Number(r.severityScore || 0) >= 12 && r.status !== 'Closed').length;

  return {
    compositeScore,
    dataCoveragePercent: totalWeightCovered,
    status:
      compositeScore === null
        ? 'Insufficient Data'
        : compositeScore >= 80
        ? 'Strong'
        : compositeScore >= 60
        ? 'Stable — Monitor'
        : 'Needs Executive Attention',
    indicators,
    telemetryCounts: {
      students: students.length,
      attendanceLogs: attendance.length,
      feeAccounts: feeAccounts.length,
      totalBilledUGX: totalBilled,
      totalPaidUGX: totalPaid,
      openHighRisks: highRisks,
    },
    methodologyNote:
      'Composite Institutional Health Index uses weighted real institutional records only. Missing modules are excluded from the denominator and reported cleanly via dataCoveragePercent.',
  };
}

// GET /api/intelligence/health-index — Explainable Institutional Health Index
router.get('/health-index', requireRoles('Administrator', 'School Owner', 'Headteacher', 'Vice Chancellor', 'Deputy Headteacher', 'Bursar', 'Dean', 'Academic Registrar'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const indexData = computeExplainableHealthIndex(db, schoolId, userCampusId);
  res.json({ success: true, ...indexData });
});

// GET /api/intelligence/forecasts — Qualified predictive projections (clearly labeled FORECAST with confidence, assumptions, limitations)
router.get('/forecasts', requireRoles('Administrator', 'School Owner', 'Headteacher', 'Vice Chancellor', 'Deputy Headteacher', 'Bursar', 'Dean', 'Academic Registrar'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const health = computeExplainableHealthIndex(db, schoolId, userCampusId);

  const feeAccounts = (db.studentFeeAccounts || []).filter((f: any) => belongsToTenant(f.schoolId, schoolId));
  const totalBilled = feeAccounts.reduce((s: number, f: any) => s + Number(f.netBilledUGX || 0), 0);
  const totalPaid = feeAccounts.reduce((s: number, f: any) => s + Number(f.totalPaidUGX || 0), 0);
  const outstanding = Math.max(0, totalBilled - totalPaid);
  const collectionRatio = totalBilled > 0 ? totalPaid / totalBilled : 0;

  const inventory = (db.v15InventoryItems || []).filter((i: any) => belongsToTenant(i.schoolId, schoolId));
  const lowStock = inventory.filter((i: any) => Number(i.quantityOnHand || 0) <= Number(i.reorderLevel || 0));

  const forecasts = [
    {
      id: 'fc-fee-recovery',
      title: 'End-of-Term Fee Recovery Outlook',
      isForecast: true,
      label: 'FORECAST',
      projectedValue: totalBilled > 0 ? Math.round(totalPaid + outstanding * Math.min(0.85, Math.max(0.25, collectionRatio))) : null,
      unit: 'UGX',
      confidenceLevel: feeAccounts.length >= 20 ? 'Medium (Sample >= 20 accounts)' : 'Low (Limited account sample)',
      assumptions: [
        'Assumes current term payment velocity continues proportionally through fee clearance.',
        'Assumes no major fee waiver or sudden enrolment withdrawal shocks.',
      ],
      limitations: [
        'Does not account for external household income cycles or pending bursary disbursements not yet entered.',
      ],
    },
    {
      id: 'fc-stock-depletion',
      title: 'Consumable Reorder Pressure Forecast',
      isForecast: true,
      label: 'FORECAST',
      projectedValue: lowStock.length,
      unit: 'SKUs at/below threshold',
      confidenceLevel: inventory.length >= 5 ? 'High (Direct store ledger thresholds)' : 'Low (Few inventory SKUs registered)',
      assumptions: ['Calculated from current store quantityOnHand vs configured reorderLevel thresholds.'],
      limitations: ['Does not predict seasonal exam stationery spikes unless requisitioned.'],
    },
    {
      id: 'fc-health-trajectory',
      title: 'Institutional Operational Health Trajectory',
      isForecast: true,
      label: 'FORECAST',
      projectedValue: health.compositeScore,
      unit: 'Index / 100',
      confidenceLevel: health.dataCoveragePercent >= 60 ? 'Medium' : 'Low (Partial module coverage)',
      assumptions: ['Weighted live baseline across attendance, finance, academics, facilities, and service desk.'],
      limitations: [`Current data coverage is ${health.dataCoveragePercent}%. Unpopulated domains are excluded.`],
    },
  ];

  res.json({
    success: true,
    isForecastCollection: true,
    forecasts,
  });
});

// POST /api/intelligence/ask — Executive Decision Support grounded in authorized tenant records
router.post('/ask', requireRoles('Administrator', 'School Owner', 'Headteacher', 'Vice Chancellor', 'Deputy Headteacher', 'Bursar', 'Dean', 'Academic Registrar'), async (req: AuthenticatedRequest, res) => {
  const { question } = req.body || {};
  if (!question || !String(question).trim()) {
    return res.status(400).json({ error: 'Decision support question is required.' });
  }

  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const health = computeExplainableHealthIndex(db, schoolId, userCampusId);
  const procCount = (db.v15ProcurementRequests || []).filter((p: any) => belongsToTenant(p.schoolId, schoolId)).length;
  const openMaintenance = (db.v15MaintenanceRequests || []).filter(
    (m: any) => belongsToTenant(m.schoolId, schoolId) && m.stage !== 'Closed'
  ).length;
  const openService = (db.v15ServiceTickets || []).filter(
    (t: any) => belongsToTenant(t.schoolId, schoolId) && !['Resolved', 'Closed'].includes(t.status)
  ).length;

  const groundedContext =
    `Authorized Live Records (${db.schoolProfile?.schoolName || 'Institution'}):\n` +
    `- Students: ${health.telemetryCounts.students}\n` +
    `- Health Index: ${health.compositeScore ?? 'N/A'}/100 (Data coverage: ${health.dataCoveragePercent}%)\n` +
    `- Net Billed UGX: ${health.telemetryCounts.totalBilledUGX.toLocaleString()}, Collected UGX: ${health.telemetryCounts.totalPaidUGX.toLocaleString()}\n` +
    `- Procurement Requests: ${procCount}\n` +
    `- Open Maintenance Orders: ${openMaintenance}\n` +
    `- Open Service Tickets: ${openService}\n` +
    `- High/Critical Open Risks: ${health.telemetryCounts.openHighRisks}`;

  const citations = [
    { source: 'Student Registry', count: health.telemetryCounts.students },
    { source: 'Fee Accounts Ledger', count: health.telemetryCounts.feeAccounts },
    { source: 'Procurement Requests', count: procCount },
    { source: 'Maintenance & Service Desk', count: openMaintenance + openService },
    { source: 'Risk Register (High Risks)', count: health.telemetryCounts.openHighRisks },
  ];

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.json({
      success: true,
      answer: `Executive Decision Support Summary (Verified Live Records):\n\nQuestion: "${String(question).trim()}"\n\n${groundedContext}\n\nNote: All figures are computed directly from authorized institutional collections. Human executive verification is required before policy or budget execution.`,
      citations,
      modelUsed: 'Deterministic Tenant Analytics Engine',
      requiresHumanVerification: true,
    });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `${groundedContext}\n\nExecutive Question: ${String(question).trim()}\nProvide a concise, evidence-grounded brief citing only the numbers above. Flag any unmeasured area as unavailable rather than estimating.`,
      config: {
        systemInstruction:
          'You are an institutional decision-support analyst. Cite only provided facts. Clearly distinguish projections as forecasts. Never fabricate statistics.',
      },
    });
    return res.json({
      success: true,
      answer: response.text || groundedContext,
      citations,
      modelUsed: 'gemini-4-hydrogen',
      requiresHumanVerification: true,
    });
  } catch {
    return res.json({
      success: true,
      answer: `${groundedContext}\n\n(Live rule-based summary returned while external AI service is unavailable.)`,
      citations,
      modelUsed: 'Deterministic Tenant Analytics Fallback',
      requiresHumanVerification: true,
    });
  }
});

// GET /api/intelligence/reports — Automated management & board reports (JSON or CSV)
router.get('/reports', requireRoles('Administrator', 'School Owner', 'Headteacher', 'Vice Chancellor', 'Deputy Headteacher', 'Bursar', 'Dean', 'Academic Registrar'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const health = computeExplainableHealthIndex(db, schoolId, userCampusId);
  const format = String(req.query.format || 'json').toLowerCase();

  const reportPayload = {
    generatedAt: new Date().toISOString(),
    generatedBy: req.user?.fullName || req.user?.username,
    institutionName: db.schoolProfile?.schoolName || db.schoolProfile?.name || 'SchoolSoul Institution',
    sector: db.schoolProfile?.educationSector || 'SECONDARY',
    campusScope: userCampusId || 'All Campuses / Single Institution',
    healthIndex: health.compositeScore,
    dataCoveragePercent: health.dataCoveragePercent,
    indicators: health.indicators,
    telemetryCounts: health.telemetryCounts,
  };

  if (format === 'csv') {
    const lines = [
      'Indicator,Weight %,Score,Sample Size,Data Available',
      ...health.indicators.map(
        (i) => `"${i.label}",${i.weightPercent},${i.score ?? 'N/A'},${i.sampleSize},${i.dataAvailable ? 'Yes' : 'No'}`
      ),
      `"Composite Institutional Health Index",100,${health.compositeScore ?? 'N/A'},${health.telemetryCounts.students},${health.dataCoveragePercent}% coverage`,
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="schoolsoul_management_report_${new Date().toISOString().slice(0, 10)}.csv"`);
    return res.send(lines.join('\n'));
  }

  res.json({ success: true, report: reportPayload });
});

// GET /api/intelligence/academic-overview — Executive Academic Intelligence distinguishing measured values vs FORECAST indicators
router.get('/academic-overview', requireRoles('Administrator', 'School Owner', 'Headteacher', 'Vice Chancellor', 'Deputy Headteacher', 'Academic Administrator', 'Department Head', 'Dean', 'Academic Registrar', 'Examinations Officer'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const topics = (db.v16CurriculumTopics || []).filter((t: any) => belongsToTenant(t.schoolId, schoolId));
  const planned = topics.reduce((s: number, t: any) => s + Number(t.plannedPeriods || 0), 0);
  const covered = topics.reduce((s: number, t: any) => s + Number(t.coveredPeriods || 0), 0);
  const syllabusCoveragePct = planned > 0 ? Math.min(100, Math.round((covered / planned) * 100)) : null;

  const marks = (db.studentMarks || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId) && Number.isFinite(Number(m.score)));
  const avgMarkPct = marks.length > 0 ? Math.round((marks.reduce((s: number, m: any) => s + Number(m.score), 0) / marks.length) * 10) / 10 : null;

  const alerts = (db.v16EarlyWarningAlerts || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
  const openAlerts = alerts.filter((a: any) => a.resolutionStatus === 'Open' || a.resolutionStatus === 'Under Review');

  const credentials = (db.v16Credentials || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
  const issuedCredentials = credentials.filter((c: any) => c.status === 'Issued' || c.status === 'Verified').length;

  const clearances = (db.v16GraduationClearances || []).filter((g: any) => belongsToTenant(g.schoolId, schoolId));
  const clearedCount = clearances.filter((g: any) => g.overallStatus === 'Cleared' || g.overallStatus === 'Approved With Override').length;

  const surveys = (db.v16DestinationSurveys || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));

  res.json({
    success: true,
    measured: {
      syllabusCoveragePct,
      topicsTracked: topics.length,
      recordedMarksCount: marks.length,
      meanAssessmentScorePct: avgMarkPct,
      openEarlyWarningAlerts: openAlerts.length,
      totalEarlyWarningAlerts: alerts.length,
      issuedCredentialsCount: issuedCredentials,
      graduationClearedCount: clearedCount,
      graduationEvaluatedCount: clearances.length,
      alumniDestinationResponses: surveys.length,
    },
    forecasts: [
      {
        id: 'fc-syllabus-completion',
        title: 'End-of-Term Syllabus Completion Trajectory',
        isForecast: true,
        label: 'FORECAST',
        projectedValue: syllabusCoveragePct !== null ? Math.min(100, Math.round(syllabusCoveragePct * 1.15)) : null,
        unit: '%',
        confidenceLevel: topics.length >= 4 ? 'Medium' : 'Low (Limited logged delivery lessons)',
        assumptions: ['Assumes remaining teaching weeks maintain logged lesson delivery pace without unscheduled closures.'],
        limitations: ['Depends on teachers logging completed periods in Curriculum Intelligence.'],
      },
      {
        id: 'fc-assessment-mastery',
        title: 'Cohort Pass Readiness Projection',
        isForecast: true,
        label: 'FORECAST',
        projectedValue: avgMarkPct !== null ? Math.round(avgMarkPct) : null,
        unit: '% mean',
        confidenceLevel: marks.length >= 20 ? 'Medium' : 'Low (Partial assessment mark sample)',
        assumptions: ['Projects current recorded mark distributions across term assessments.'],
        limitations: ['Excludes pending coursework/practical assessments not yet moderated.'],
      },
    ],
  });
});

// ---------------------------------------------------------------------------
// V46: Live Historical Financial & School Intelligence (Zero Fabricated Data)
// ---------------------------------------------------------------------------
const FIN_INTEL_ROLES = [
  'Administrator',
  'Admin',
  'Super Admin',
  'Super Administrator',
  'School Owner',
  'Headteacher',
  'Head Teacher',
  'Principal',
  'Vice Chancellor',
  'Deputy Headteacher',
  'Bursar',
  'Accountant',
  'Dean',
  'Academic Registrar',
];

const SCHOOL_INTEL_ROLES = [
  ...FIN_INTEL_ROLES,
  'Academic Administrator',
  'Director of Studies (DOS)',
  'Department Head',
  'Examinations Officer',
  'Registrar',
];

function csvCell(val: any): string {
  const str = String(val ?? '');
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

router.get('/financial-live', requireRoles(...FIN_INTEL_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const payload = computeFinancialIntelligence(db, schoolId);
  res.json({ success: true, ...payload });
});

router.get('/school-live', requireRoles(...SCHOOL_INTEL_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const payload = computeSchoolIntelligence(db, schoolId);
  res.json({ success: true, ...payload });
});

router.get('/export/financial-csv', requireRoles(...FIN_INTEL_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const f = computeFinancialIntelligence(db, schoolId);
  const lines = [
    ['Institution', f.schoolName, 'Sector', f.sector, 'GeneratedAt', f.generatedAt].map(csvCell).join(','),
    ['Ledger', 'Metric', 'Value', 'Currency'].map(csvCell).join(','),
    ['SCHOOL_FEES', 'Total Billed', f.ledgers.SCHOOL_FEES.totalBilledUGX, f.currency].map(csvCell).join(','),
    ['SCHOOL_FEES', 'Total Collected', f.ledgers.SCHOOL_FEES.totalCollectedUGX, f.currency].map(csvCell).join(','),
    ['SCHOOL_FEES', 'Total Outstanding', f.ledgers.SCHOOL_FEES.totalOutstandingUGX, f.currency].map(csvCell).join(','),
    ['SCHOOL_FEES', 'Collection Rate (%)', f.ledgers.SCHOOL_FEES.collectionRatePct ?? 'NOT_RECORDED', '%'].map(csvCell).join(','),
    ['SCHOOL_MARKET', 'Settled Market Orders Total', f.ledgers.SCHOOL_MARKET.settledTotalUGX, f.currency].map(csvCell).join(','),
    ['SAAS_SUBSCRIPTION', 'Settled SaaS Payments Total', f.ledgers.SAAS_SUBSCRIPTION.settledTotalUGX, f.currency].map(csvCell).join(','),
    ['EXPENDITURE', 'Total Recorded Expenditure', f.expenditure.totalRecordedUGX ?? 'NOT_RECORDED', f.currency].map(csvCell).join(','),
    ['FORECAST', f.forecast.status, f.forecast.projectedMonthlyIncomeUGX ?? 'INSUFFICIENT_DATA', f.currency].map(csvCell).join(','),
    '',
    ['Month', 'Actual Income', 'Actual Expenditure', 'Fee Tx Count'].map(csvCell).join(','),
    ...f.monthlySeries.map((m) => [m.month, m.incomeUGX, m.expenditureUGX, m.txCount].map(csvCell).join(',')),
    '',
    ['Class/Programme', 'Students', 'Billed', 'Paid', 'Outstanding'].map(csvCell).join(','),
    ...f.byClassOrProgramme.map((c) => [c.label, c.studentCount, c.billed, c.paid, c.outstanding].map(csvCell).join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="financial-intelligence-${schoolId}.csv"`);
  res.send(lines.join('\n'));
});

router.get('/export/school-csv', requireRoles(...SCHOOL_INTEL_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const s = computeSchoolIntelligence(db, schoolId);
  const lines = [
    ['Institution', s.schoolName, 'Sector', s.sector, 'GeneratedAt', s.generatedAt].map(csvCell).join(','),
    ['Domain', 'Metric', 'Value'].map(csvCell).join(','),
    ['Enrolment', 'Active Learners', s.enrolment.activeCount].map(csvCell).join(','),
    ['Enrolment', 'Withdrawn', s.enrolment.withdrawnCount].map(csvCell).join(','),
    ['Enrolment', 'Retention Rate (%)', s.enrolment.retentionRatePct ?? 'NOT_RECORDED'].map(csvCell).join(','),
    ['Attendance', 'Rate (%)', s.attendance.ratePct ?? 'NOT_RECORDED'].map(csvCell).join(','),
    ['Academics', 'Recorded Marks', s.academics.recordedMarksCount].map(csvCell).join(','),
    ['Academics', 'Mean Score (%)', s.academics.meanScorePct ?? 'NOT_RECORDED'].map(csvCell).join(','),
    ['Staffing', 'Total Staff', s.staffing.totalStaff].map(csvCell).join(','),
    ['EarlyWarnings', 'Flagged Students', s.earlyWarnings.totalFlagged].map(csvCell).join(','),
    '',
    ['Subject', 'Records', 'Mean Score (%)', 'Pass Rate (%)'].map(csvCell).join(','),
    ...s.academics.subjectPerformance.map((sp) => [sp.subject, sp.records, sp.meanScorePct, sp.passRatePct].map(csvCell).join(',')),
    '',
    ['Early Warning Student', 'Class/Programme', 'Severity', 'Evidence'].map(csvCell).join(','),
    ...s.earlyWarnings.items.map((w) => [w.studentName, w.classGrade, w.severity, w.evidence.join(' | ')].map(csvCell).join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="school-intelligence-${schoolId}.csv"`);
  res.send(lines.join('\n'));
});

attachV310PgDomainEndpoints(router, {
  domain: 'intelligence',
  table: 'ss_v306_governance_records',
  defaultRecordType: 'GOVERNANCE',
});

export default router;
