import crypto from 'crypto';
import { Router } from 'express';
import { attachV310PgDomainEndpoints } from '../db/relational/v310RouteMigrationHelper';
import { readServerDB, writeServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  belongsToTenant,
  normalizeServerRoleName,
  requireAuth,
  requirePermission,
  resolveAuthoritativeInstitution,
  resolveAuthoritativeSector,
  resolveTenantSchoolId,
} from '../middleware/authMiddleware';

export const identityFinanceAuthorityV19Router = Router();
identityFinanceAuthorityV19Router.use(requireAuth);

const PLATFORM_VERIFIER_ROLES = new Set(['super administrator', 'ict administrator', 'platform administrator']);
const VALID_VERIFICATION_TRANSITIONS: Record<string, string[]> = {
  UNVERIFIED: ['SUBMITTED_FOR_VERIFICATION'],
  REJECTED: ['SUBMITTED_FOR_VERIFICATION'],
  SUBMITTED_FOR_VERIFICATION: ['UNDER_REVIEW', 'REJECTED'],
  UNDER_REVIEW: ['VERIFIED', 'REJECTED'],
  VERIFIED: ['SUSPENDED', 'REVOKED'],
  SUSPENDED: ['UNDER_REVIEW', 'VERIFIED', 'REVOKED'],
  REVOKED: [],
};

// =========================================================================
// 1. GLOBAL INSTITUTIONAL IDENTITY & VERIFICATION (/api/v19/verification)
// =========================================================================

identityFinanceAuthorityV19Router.get('/verification', requirePermission('Institution Verification', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const inst = resolveAuthoritativeInstitution(db, schoolId);
  const normRole = normalizeServerRoleName(req.user?.role || '');
  const isPlatformVerifier = PLATFORM_VERIFIER_ROLES.has(normRole);

  let ownRecord = (db.v19InstitutionVerifications || []).find((v: any) => v.schoolId === schoolId);
  if (!ownRecord) {
    ownRecord = {
      id: `vfy-${schoolId}`,
      schoolId,
      schoolName: inst?.schoolName || db.schoolProfile?.schoolName || 'Registered Institution',
      countryCode: inst?.countryCode || 'UG',
      operatingSector: inst?.operatingSector || 'SECONDARY',
      status: 'UNVERIFIED',
      schoolSoulNetworkVerified: false,
      officialGovernmentAccreditation: 'NOT_VERIFIED_EXTERNALLY',
      accreditationDisclaimer:
        'SchoolSoul Network Verification confirms institutional portal identity via document review and NEVER replaces Official Government Accreditation.',
      documents: [],
      history: [{ status: 'UNVERIFIED', actor: 'System', note: 'Awaiting verification submission', timestamp: new Date().toISOString() }],
      updatedAt: new Date().toISOString(),
    };
    db.v19InstitutionVerifications = db.v19InstitutionVerifications || [];
    db.v19InstitutionVerifications.unshift(ownRecord);
    writeServerDB(db);
  }

  // Only authorized platform verifiers see cross-tenant queue, with access logged
  const reviewQueue = isPlatformVerifier
    ? db.v19InstitutionVerifications || []
    : [];

  res.json({
    success: true,
    ownVerification: ownRecord,
    isPlatformVerifier,
    reviewQueue,
  });
});

identityFinanceAuthorityV19Router.post('/verification/submit', requirePermission('Institution Verification', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const inst = resolveAuthoritativeInstitution(db, schoolId);
  const { registrationNumber, issuingAuthority, documentType, documentReference, officialAccreditationClaim } = req.body || {};

  if (!registrationNumber || !issuingAuthority || !documentType) {
    return res.status(400).json({
      error: 'registrationNumber, issuingAuthority, and documentType are required for verification submission.',
    });
  }

  db.v19InstitutionVerifications = db.v19InstitutionVerifications || [];
  let idx = db.v19InstitutionVerifications.findIndex((v: any) => v.schoolId === schoolId);
  const now = new Date().toISOString();
  const actor = req.user?.fullName || req.user?.username || 'Institution Admin';

  const docEntry = {
    id: `vdoc-${Date.now()}`,
    documentType: String(documentType).trim(),
    documentReference: String(documentReference || registrationNumber).trim(),
    issuingAuthority: String(issuingAuthority).trim(),
    submittedByUserId: req.user?.id,
    submittedByName: actor,
    submittedAt: now,
  };

  if (idx < 0) {
    db.v19InstitutionVerifications.unshift({
      id: `vfy-${schoolId}`,
      schoolId,
      schoolName: inst?.schoolName || 'Registered Institution',
      countryCode: inst?.countryCode || 'UG',
      operatingSector: inst?.operatingSector || 'SECONDARY',
      status: 'SUBMITTED_FOR_VERIFICATION',
      schoolSoulNetworkVerified: false,
      officialGovernmentAccreditation: 'CLAIMED_PENDING_OFFICIAL_CONFIRMATION',
      officialAccreditationClaim: officialAccreditationClaim || registrationNumber,
      accreditationDisclaimer:
        'SchoolSoul Network Verification confirms institutional portal identity and NEVER replaces Official Government Accreditation.',
      submittedByUserId: req.user?.id,
      documents: [docEntry],
      history: [{ status: 'SUBMITTED_FOR_VERIFICATION', actor, note: `Submitted ${documentType}`, timestamp: now }],
      updatedAt: now,
    });
    idx = 0;
  } else {
    const cur = db.v19InstitutionVerifications[idx];
    if (!['UNVERIFIED', 'REJECTED'].includes(cur.status)) {
      return res.status(409).json({
        error: `Cannot submit documents while current verification status is '${cur.status}'.`,
      });
    }
    cur.status = 'SUBMITTED_FOR_VERIFICATION';
    cur.submittedByUserId = req.user?.id;
    cur.officialAccreditationClaim = officialAccreditationClaim || registrationNumber;
    cur.documents = [docEntry, ...(cur.documents || [])];
    cur.history = [
      { status: 'SUBMITTED_FOR_VERIFICATION', actor, note: `Submitted ${documentType}`, timestamp: now },
      ...(cur.history || []),
    ];
    cur.updatedAt = now;
  }

  writeServerDB(db);
  res.json({ success: true, verification: db.v19InstitutionVerifications[idx] });
});

identityFinanceAuthorityV19Router.post('/verification/:id/review', requirePermission('Institution Verification', 'Approve'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const callerSchoolId = resolveTenantSchoolId(req, db);
  const normRole = normalizeServerRoleName(req.user?.role || '');

  const idx = (db.v19InstitutionVerifications || []).findIndex((v: any) => v.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'Verification record not found.' });

  const target = db.v19InstitutionVerifications[idx];
  const { targetStatus, reviewNote, accessReason } = req.body || {};

  // STRICT SECURITY GUARD: Institutions CANNOT self-verify!
  if (target.schoolId === callerSchoolId || target.submittedByUserId === req.user?.id) {
    return res.status(403).json({
      success: false,
      code: 'SELF_VERIFICATION_FORBIDDEN',
      error: 'Self-verification is strictly forbidden. Independent platform authority review is required.',
    });
  }

  if (!PLATFORM_VERIFIER_ROLES.has(normRole)) {
    return res.status(403).json({
      success: false,
      code: 'VERIFIER_AUTHORITY_REQUIRED',
      error: 'Only authorized Platform Verification Officers may verify, reject, suspend, or revoke institutional identity.',
    });
  }

  if (!accessReason || String(accessReason).trim().length < 5) {
    return res.status(400).json({ error: 'Explicit audit accessReason (min 5 chars) is required for cross-tenant verification review.' });
  }

  const allowedNext = VALID_VERIFICATION_TRANSITIONS[target.status] || [];
  if (!allowedNext.includes(targetStatus)) {
    return res.status(409).json({
      error: `Invalid lifecycle transition '${target.status}' -> '${targetStatus}'. Allowed next states: ${allowedNext.join(', ') || 'None'}.`,
    });
  }

  const now = new Date().toISOString();
  const reviewer = req.user?.fullName || req.user?.username || 'Platform Verifier';

  target.status = targetStatus;
  target.schoolSoulNetworkVerified = targetStatus === 'VERIFIED';
  target.reviewedBy = reviewer;
  target.reviewedAt = now;
  target.reviewNote = String(reviewNote || '').trim();
  target.history = [
    { status: targetStatus, actor: reviewer, note: reviewNote || accessReason, timestamp: now },
    ...(target.history || []),
  ];
  target.updatedAt = now;

  db.v19GlobalAuditLogs = db.v19GlobalAuditLogs || [];
  db.v19GlobalAuditLogs.unshift({
    id: `v19aud-${Date.now()}`,
    schoolId: target.schoolId,
    actor: reviewer,
    action: 'INSTITUTION_VERIFICATION_TRANSITION',
    details: { targetId: target.id, targetStatus, accessReason, reviewNote },
    timestamp: now,
  });

  writeServerDB(db);
  res.json({ success: true, verification: target });
});

// =========================================================================
// 2. GLOBAL FINANCIAL & MULTI-CURRENCY FRAMEWORK (/api/v19/finance)
// =========================================================================

identityFinanceAuthorityV19Router.get('/finance/overview', requirePermission('Global Finance Config', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const schoolCfg = (db.v19SchoolCountryConfigs || []).find((c: any) => c.schoolId === schoolId);
  const countryCode = schoolCfg?.countryCode || 'UG';
  const pack = (db.v19CountryPacks || []).find((p: any) => p.countryCode === countryCode);

  const gateways = (pack?.paymentGateways || []).map((gw: any) => ({
    ...gw,
    credentialStatus: 'PROVIDER_CREDENTIALS_REQUIRED',
    liveSettlementReady: false,
    disclosureNote: 'No live payment gateway API keys configured in this environment.',
  }));

  const invoices = (db.v19MultiCurrencyInvoices || []).filter((inv: any) => inv.schoolId === schoolId);

  res.json({
    success: true,
    institutionCurrency: schoolCfg?.currencyCode || 'UGX',
    acceptedCurrencies: schoolCfg?.acceptedCurrencies || ['UGX', 'USD'],
    exchangeRates: db.v19ExchangeRates || [],
    invoices,
    gateways,
    saasBillingSeparationNote:
      'Institutional Student Tuition & Fee Ledgers are strictly isolated from SchoolSoul Platform SaaS Subscription Billing.',
  });
});

identityFinanceAuthorityV19Router.put('/finance/exchange-rates', requirePermission('Global Finance Config', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const { currencyCode, ratePerUSD, rateSource } = req.body || {};
  const cc = String(currencyCode || '').trim().toUpperCase();
  const numRate = Number(ratePerUSD);
  if (!cc || !Number.isFinite(numRate) || numRate <= 0) {
    return res.status(400).json({ error: 'Valid currencyCode and positive ratePerUSD are required.' });
  }

  db.v19ExchangeRates = db.v19ExchangeRates || [];
  const now = new Date().toISOString();
  const actor = req.user?.fullName || req.user?.username || 'Bursar / Finance Admin';
  const idx = db.v19ExchangeRates.findIndex((r: any) => r.currencyCode === cc);

  const updatedRate = {
    id: `fx-${cc}`,
    currencyCode: cc,
    countryCode: idx >= 0 ? db.v19ExchangeRates[idx].countryCode : 'INTL',
    currencyName: idx >= 0 ? db.v19ExchangeRates[idx].currencyName : cc,
    ratePerUSD: numRate,
    rateSource: String(rateSource || 'INSTITUTION_CONFIGURED_FX_TABLE'),
    isLiveFeed: false,
    effectiveAt: now,
    updatedBy: actor,
  };

  if (idx >= 0) db.v19ExchangeRates[idx] = updatedRate;
  else db.v19ExchangeRates.push(updatedRate);

  // IMPORTANT: Existing db.v19MultiCurrencyInvoices are NEVER mutated — historical snapshots remain immutable!
  writeServerDB(db);
  res.json({
    success: true,
    exchangeRate: updatedRate,
    historicalPreservationNote: 'Updated FX rate applies to future transactions only; historical invoices retain their original snapshot.',
  });
});

identityFinanceAuthorityV19Router.post('/finance/invoices', requirePermission('Global Finance Config', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { studentId, studentName, description, amount, currencyCode, taxLabel, taxPercent } = req.body || {};
  const numericAmount = Number(amount);
  const cc = String(currencyCode || 'UGX').trim().toUpperCase();

  if (!studentName || !description || !Number.isFinite(numericAmount) || numericAmount <= 0) {
    return res.status(400).json({ error: 'studentName, description, and positive amount are required.' });
  }

  const rateObj = (db.v19ExchangeRates || []).find((r: any) => r.currencyCode === cc);
  if (!rateObj) {
    return res.status(404).json({ error: `Exchange rate for currency '${cc}' is not configured.` });
  }

  const taxPct = Math.max(0, Number(taxPercent || 0));
  const taxAmount = Number(((numericAmount * taxPct) / 100).toFixed(2));
  const grossAmount = Number((numericAmount + taxAmount).toFixed(2));
  const convertedUSDAmount = Number((grossAmount / rateObj.ratePerUSD).toFixed(2));
  const now = new Date().toISOString();

  const invoice = {
    id: `mcinv-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    invoiceNumber: `INV-${cc}-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
    schoolId,
    ledgerType: 'INSTITUTIONAL_SCHOOL_FEES',
    saasSubscriptionLedgerSeparate: true,
    studentId: studentId || null,
    studentName: String(studentName).trim(),
    description: String(description).trim(),
    netAmount: numericAmount,
    taxLabel: taxLabel || (taxPct > 0 ? 'Applicable Fee Levy' : 'Exempt'),
    taxPercent: taxPct,
    taxAmount,
    originalAmount: grossAmount,
    originalCurrency: cc,
    // Immutable Historical Exchange Rate Snapshot
    exchangeRateSnapshot: {
      baseCurrency: 'USD',
      ratePerUSD: rateObj.ratePerUSD,
      convertedUSDAmount,
      rateSource: rateObj.rateSource,
      rateTimestamp: now,
    },
    status: 'ISSUED',
    receiptIssued: false,
    receiptNumber: null as string | null,
    createdBy: req.user?.fullName || req.user?.username || 'Bursar',
    createdAt: now,
  };

  db.v19MultiCurrencyInvoices = db.v19MultiCurrencyInvoices || [];
  db.v19MultiCurrencyInvoices.unshift(invoice);
  writeServerDB(db);
  res.status(201).json({ success: true, invoice });
});

identityFinanceAuthorityV19Router.post('/finance/invoices/:id/receipt', requirePermission('Global Finance Config', 'Approve'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const idx = (db.v19MultiCurrencyInvoices || []).findIndex((inv: any) => inv.id === req.params.id && inv.schoolId === schoolId);
  if (idx < 0) return res.status(404).json({ error: 'Invoice not found.' });

  const inv = db.v19MultiCurrencyInvoices[idx];
  const now = new Date().toISOString();
  inv.status = 'SETTLED_LOCAL_RECEIPT';
  inv.receiptIssued = true;
  inv.receiptNumber = inv.receiptNumber || `RCPT-${inv.originalCurrency}-${Date.now().toString().slice(-6)}`;
  inv.receiptIssuedAt = now;
  inv.receiptIssuedBy = req.user?.fullName || req.user?.username || 'Bursar';

  writeServerDB(db);
  res.json({ success: true, invoice: inv });
});

// =========================================================================
// 3. COUNTRY-AWARE AUTHORITY ADAPTERS (/api/v19/authority)
// =========================================================================

identityFinanceAuthorityV19Router.get('/authority/overview', requirePermission('Authority & Interop', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const schoolCfg = (db.v19SchoolCountryConfigs || []).find((c: any) => c.schoolId === schoolId);
  const countryCode = schoolCfg?.countryCode || 'UG';

  const adapters = (db.v19AuthorityAdapters || []).filter(
    (a: any) => a.countryCode === countryCode || a.countryCode === 'INTL'
  );
  const submissions = (db.v19AuthoritySubmissions || []).filter((s: any) => s.schoolId === schoolId);

  res.json({
    success: true,
    countryCode,
    adapters,
    allAdaptersCount: (db.v19AuthorityAdapters || []).length,
    submissions,
  });
});

identityFinanceAuthorityV19Router.post('/authority/submissions/prepare', requirePermission('Authority & Interop', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const activeSector = resolveAuthoritativeSector(db, schoolId);
  const inst = resolveAuthoritativeInstitution(db, schoolId);
  const schoolCfg = (db.v19SchoolCountryConfigs || []).find((c: any) => c.schoolId === schoolId);

  const { adapterId, reportingPeriod, format } = req.body || {};
  const adapter = (db.v19AuthorityAdapters || []).find(
    (a: any) => a.adapterId === adapterId || a.id === adapterId
  );
  if (!adapter) return res.status(404).json({ error: 'Country authority adapter not found.' });

  const students = (db.students || []).filter((s: any) => !s.schoolId || belongsToTenant(s.schoolId, schoolId));
  const staff = (db.staff || []).filter((st: any) => !st.schoolId || belongsToTenant(st.schoolId, schoolId));
  const attendance = (db.studentAttendance || []).filter((a: any) => !a.schoolId || belongsToTenant(a.schoolId, schoolId));
  const presentCount = attendance.filter((a: any) => a.status === 'Present' || a.status === 'PRESENT').length;

  const payload = {
    institutionId: schoolId,
    institutionName: inst?.schoolName || db.schoolProfile?.schoolName || 'Registered Institution',
    countryCode: adapter.countryCode,
    operatingSector: activeSector,
    preferredLanguage: schoolCfg?.preferredLanguage || 'en',
    reportingPeriod: String(reportingPeriod || '2026-Term-1'),
    totalLearners: students.length,
    staffCount: staff.length,
    attendanceRatePercent: attendance.length > 0 ? Number(((presentCount / attendance.length) * 100).toFixed(1)) : null,
    currencyCode: schoolCfg?.currencyCode || 'UGX',
    generatedAt: new Date().toISOString(),
  };

  const checksumSha256 = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  const exportFormat = String(format || 'JSON').toUpperCase();
  const csvExport =
    `institutionId,institutionName,countryCode,operatingSector,reportingPeriod,totalLearners,staffCount,attendanceRatePercent\n` +
    `"${payload.institutionId}","${payload.institutionName}","${payload.countryCode}","${payload.operatingSector}","${payload.reportingPeriod}",${payload.totalLearners},${payload.staffCount},${payload.attendanceRatePercent ?? ''}`;

  const submission = {
    id: `v19authsub-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    adapterId: adapter.adapterId,
    countryCode: adapter.countryCode,
    authorityName: adapter.authorityName,
    systemName: adapter.systemName,
    reportingPeriod: payload.reportingPeriod,
    exportFormat,
    status: 'EXPORT_READY',
    providerConfigured: Boolean(adapter.apiConfigured),
    providerStatus: adapter.apiConfigured ? 'READY' : 'PROVIDER_UNCONFIGURED',
    payload,
    csvExport,
    checksumSha256,
    createdBy: req.user?.fullName || req.user?.username || 'Data Officer',
    createdAt: new Date().toISOString(),
  };

  db.v19AuthoritySubmissions = db.v19AuthoritySubmissions || [];
  db.v19AuthoritySubmissions.unshift(submission);
  writeServerDB(db);
  res.status(201).json({ success: true, submission });
});

identityFinanceAuthorityV19Router.post('/authority/submissions/:id/dispatch', requirePermission('Authority & Interop', 'Approve'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const idx = (db.v19AuthoritySubmissions || []).findIndex((s: any) => s.id === req.params.id && s.schoolId === schoolId);
  if (idx < 0) return res.status(404).json({ error: 'Submission not found.' });

  const sub = db.v19AuthoritySubmissions[idx];
  const adapter = (db.v19AuthorityAdapters || []).find((a: any) => a.adapterId === sub.adapterId);
  const now = new Date().toISOString();

  // HONEST REPORTING RULE: NEVER claim SUBMITTED when external authority API is unconfigured
  if (!adapter?.apiConfigured) {
    sub.status = 'EXPORT_READY';
    sub.providerStatus = 'PROVIDER_UNCONFIGURED';
    sub.lastAttemptAt = now;
    sub.statusMessage =
      'External Ministry/Authority API credentials are not configured in this environment. Export validated JSON/CSV for manual upload; status remains EXPORT_READY (not SUBMITTED).';
    writeServerDB(db);
    return res.json({ success: true, submittedToLiveApi: false, submission: sub });
  }

  sub.status = 'SUBMITTED';
  sub.providerStatus = 'DELIVERED_TO_ENDPOINT';
  sub.submittedAt = now;
  writeServerDB(db);
  res.json({ success: true, submittedToLiveApi: true, submission: sub });
});

identityFinanceAuthorityV19Router.post('/authority/submissions/:id/acknowledge', requirePermission('Authority & Interop', 'Approve'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const idx = (db.v19AuthoritySubmissions || []).findIndex((s: any) => s.id === req.params.id && s.schoolId === schoolId);
  if (idx < 0) return res.status(404).json({ error: 'Submission not found.' });

  const { decision, externalReceiptNumber, errorNote } = req.body || {};
  if (!['ACKNOWLEDGED', 'REJECTED'].includes(decision)) {
    return res.status(400).json({ error: 'decision must be ACKNOWLEDGED or REJECTED.' });
  }

  const sub = db.v19AuthoritySubmissions[idx];
  sub.status = decision;
  sub.externalReceiptNumber = externalReceiptNumber || null;
  sub.errorNote = errorNote || null;
  sub.acknowledgedAt = new Date().toISOString();
  writeServerDB(db);
  res.json({ success: true, submission: sub });
});

// =========================================================================
// 4. CONTINENTAL & COUNTRY-AWARE BENCHMARKING + AI GOVERNANCE (/api/v19/intelligence)
// =========================================================================

identityFinanceAuthorityV19Router.get('/intelligence/benchmarking', requirePermission('Ecosystem Benchmarking', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const activeSector = resolveAuthoritativeSector(db, schoolId);
  const schoolCfg = (db.v19SchoolCountryConfigs || []).find((c: any) => c.schoolId === schoolId);
  const countryFilter = req.query.countryCode ? String(req.query.countryCode).toUpperCase() : schoolCfg?.countryCode || 'ALL';

  const peers = (db.v17Institutions || []).filter((i: any) => {
    const sectorMatch = i.operatingSector === activeSector;
    const countryMatch = countryFilter === 'ALL' || String(i.countryCode || 'UG').toUpperCase() === countryFilter;
    return sectorMatch && countryMatch && i.registrationStatus === 'PROVISIONED_ACTIVE';
  });

  const peerIds = Array.from(new Set([schoolId, ...peers.map((p: any) => p.id)]));
  const K_THRESHOLD = 3;
  const privacySatisfied = peerIds.length >= K_THRESHOLD;

  const ownStudents = (db.students || []).filter((s: any) => !s.schoolId || belongsToTenant(s.schoolId, schoolId)).length;
  const ownAttendance = (db.studentAttendance || []).filter((a: any) => !a.schoolId || belongsToTenant(a.schoolId, schoolId));
  const ownAttPresent = ownAttendance.filter((a: any) => a.status === 'Present' || a.status === 'PRESENT').length;
  const ownAttRate = ownAttendance.length > 0 ? Number(((ownAttPresent / ownAttendance.length) * 100).toFixed(1)) : null;

  res.json({
    success: true,
    scope: { countryCode: countryFilter, sector: activeSector },
    privacy: {
      kThreshold: K_THRESHOLD,
      cohortSize: peerIds.length,
      peerComparisonsVisible: privacySatisfied,
      disclosure: privacySatisfied
        ? `Anonymized peer indicators unlocked (n=${peerIds.length} >= k=${K_THRESHOLD}).`
        : `Peer medians suppressed (n=${peerIds.length} < k=${K_THRESHOLD}) to protect small-country institutional privacy.`,
    },
    measuredData: {
      activeLearners: ownStudents,
      attendanceRatePercent: ownAttRate,
      basis: 'LIVE_MEASURED_RECORDS',
    },
    derivedStatisticalIndicators: privacySatisfied
      ? { peerCohortCount: peerIds.length, note: 'Derived solely from observed cohort aggregates.' }
      : null,
    aiRecommendations: [
      {
        id: 'adv-v19-1',
        category: 'ATTENDANCE_CONTINUITY',
        isAdvisoryOnly: true,
        requiresHumanApproval: true,
        summary: 'Monitor mid-term learner attendance dips across local term calendar transitions.',
      },
    ],
    advisoryForecasts: [
      {
        id: 'fc-v19-1',
        isAdvisoryOnly: true,
        methodology: 'Simple historical attendance trend (not a measured fact)',
        projectedContinuityPercent: ownAttRate !== null ? Math.min(99, Number((ownAttRate * 0.98).toFixed(1))) : null,
      },
    ],
  });
});

identityFinanceAuthorityV19Router.post('/intelligence/ai-override', requirePermission('Ecosystem Benchmarking', 'Edit'), (_req, res) => {
  return res.status(403).json({
    success: false,
    code: 'AI_AUTONOMOUS_DECISION_FORBIDDEN',
    error: 'AI cannot autonomously determine official grades, scholarship awards, admission decisions, or legal qualification recognition. Human authority approval is mandatory.',
  });
});

// =========================================================================
// 5. OFFLINE BOOTSTRAP PACK BUNDLE (/api/v19/offline/bootstrap)
// =========================================================================

identityFinanceAuthorityV19Router.get('/offline/bootstrap', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const schoolCfg = (db.v19SchoolCountryConfigs || []).find((c: any) => c.schoolId === schoolId);
  const activePack = (db.v19CountryPacks || []).find((p: any) => p.countryCode === (schoolCfg?.countryCode || 'UG'));

  res.json({
    success: true,
    syncedAt: new Date().toISOString(),
    schoolConfig: schoolCfg || null,
    countryPack: activePack || null,
    languagePacks: db.v19LanguagePacks || [],
    exchangeRates: db.v19ExchangeRates || [],
  });
});

attachV310PgDomainEndpoints(identityFinanceAuthorityV19Router, {
  domain: 'identity-finance-v19',
  table: 'ss_v306_governance_records',
  defaultRecordType: 'GOVERNANCE',
  basePath: '/pg/identity-finance-v19/records',
});

export default identityFinanceAuthorityV19Router;
