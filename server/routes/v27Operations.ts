/**
 * SchoolSoul OS — V27.0 Intelligence, AI & Operational Automation Routes
 * Mounted at /api/v27
 */

import crypto from 'crypto';
import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  requireAuth,
  requireRoles,
  requireSector,
  normalizeServerRoleName,
  resolveTenantSchoolId,
  belongsToTenant,
  resolveAuthoritativeSector,
  resolveAuthorizedStudentIdsForUser,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { evaluateV27Status, resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { parseStrictSector } from '../services/sectorResolution';
import { v27IntelligenceRepo } from '../db/relational/v27Repositories';
import {
  getAiProviderHealth,
  runMinimizedAiCompletion,
  sha256Hex,
} from '../services/aiProviderService';
import {
  computeFinanceIntelligence,
  computeHigherEdInsights,
  computePrimaryInsights,
  computeSecondaryInsights,
  computeTimetableUtilization,
  evaluateStudentEarlyWarnings,
} from '../services/v27IntelligenceEngine';

const router = Router();
router.use(requireAuth);

const LEADERSHIP_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'Deputy Headteacher',
  'Academic Administrator',
  'Director of Studies',
  'Vice Chancellor',
  'Registrar',
  'Academic Registrar',
  'Dean',
  'Super Administrator',
];
const STAFF_ROLES = [...LEADERSHIP_ROLES, 'Teacher', 'Class Teacher', 'Department Head', 'Lecturer', 'ICT Administrator'];
const FIN_ROLES = ['Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Bursar', 'Accountant', 'Finance Officer', 'Super Administrator'];

const PROHIBITED_AI_ACTIONS = new Set([
  'ADMIT_STUDENT',
  'FINAL_ADMISSION_DECISION',
  'ALTER_GRADE',
  'ALTER_APPROVED_MARKS',
  'FAIL_STUDENT',
  'PROMOTE_STUDENT',
  'EXPEL_STUDENT',
  'DECIDE_DISCIPLINARY_GUILT',
  'AWARD_CREDITS',
  'APPROVE_GRADUATION',
  'PUBLISH_TRANSCRIPT',
  'PUBLISH_OFFICIAL_RESULTS',
  'ISSUE_CREDENTIAL',
  'SETTLE_PAYMENT',
  'EXECUTE_PAYMENT',
  'REVERSE_PAYMENT',
]);

const ALLOWED_ASSISTANT_ACTIONS = new Set([
  'CREATE_FOLLOW_UP_REMINDER',
  'DRAFT_PARENT_NOTICE',
  'FLAG_RECONCILIATION_REVIEW',
  'CREATE_REMEDIAL_TASK',
]);

function pgOr503(res: any) {
  try {
    return { exec: resolveOperationalPgExecutor(), failed: false };
  } catch (err: any) {
    res.status(err?.status || 503).json({
      success: false,
      error: err?.message || 'PostgreSQL unavailable.',
      code: err?.code || 'POSTGRES_REQUIRED_UNAVAILABLE',
    });
    return { exec: null, failed: true };
  }
}

function defaultRules(schoolId: string) {
  return {
    id: `ewr-${schoolId}`,
    schoolId,
    attendanceMinPct: 80,
    consecutiveAbsencesThreshold: 3,
    repeatedLatenessThreshold: 4,
    failingMarkThresholdPct: 50,
    gradeDeclineDeltaPct: 12,
    updatedAt: null,
  };
}

async function resolveTenantSectorPgFirst(exec: any, db: any, schoolId: string): Promise<'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION'> {
  if (exec && schoolId) {
    try {
      const instRes = await exec.query(
        `SELECT operating_sector FROM ss_institutions WHERE id = $1 LIMIT 1`,
        [schoolId]
      );
      const rawPg = instRes.rows?.[0]?.operating_sector;
      const parsed = rawPg ? parseStrictSector(rawPg) : null;
      if (parsed) return parsed;
    } catch {
      // Fall through to strict legacy resolver if institution lookup is unavailable
    }
  }
  return resolveAuthoritativeSector(db, schoolId);
}

async function recordAiAudit(exec: any, db: any, schoolId: string, entry: {
  userId: string;
  userRole: string;
  sector: string;
  featureKey: string;
  provider: string;
  modelName: string;
  promptSha256: string;
  latencyMs: number;
  tokenEstimate: number;
  estimatedCostUsd: number;
  fallbackUsed: boolean;
  aiGenerated: boolean;
  outcomeStatus: string;
}) {
  if (exec) {
    return v27IntelligenceRepo.logAiAudit(exec, schoolId, entry);
  }
  const row = {
    id: `aia-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    schoolId,
    ...entry,
    requiresHumanReview: true,
    piiMinimized: true,
    createdAt: new Date().toISOString(),
  };
  if (!Array.isArray((db as any).v27AiAuditLogs)) (db as any).v27AiAuditLogs = [];
  (db as any).v27AiAuditLogs.unshift(row);
  if ((db as any).v27AiAuditLogs.length > 500) (db as any).v27AiAuditLogs.length = 500;
  writeServerDB(db);
  return row;
}

// ---------------------------------------------------------------------------
// 1. Runtime Status & AI Provider Health
// ---------------------------------------------------------------------------
router.get('/status', requireRoles(...STAFF_ROLES, 'Bursar', 'Accountant'), async (_req, res) => {
  try {
    const status = await evaluateV27Status();
    res.json({
      success: true,
      ...status,
      aiProvider: getAiProviderHealth(),
      externalMessagingProvidersConfigured: false,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/ai/provider-health', (_req: AuthenticatedRequest, res) => {
  res.json({
    success: true,
    ...getAiProviderHealth(),
  });
});

// ---------------------------------------------------------------------------
// 2. Early-Warning Rules, Deterministic Evaluation, Alerts & Interventions
// ---------------------------------------------------------------------------
router.get('/early-warning/rules', requireRoles(...STAFF_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    if (exec) {
      const rules = await v27IntelligenceRepo.getOrDefaultRules(exec, schoolId);
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', rules });
    }
    const existing = ((db as any).v27EarlyWarningRules || []).find((r: any) => belongsToTenant(r.schoolId, schoolId));
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', rules: existing || defaultRules(schoolId) });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put('/early-warning/rules', requireRoles(...LEADERSHIP_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const body = req.body || {};
    if (exec) {
      const rules = await v27IntelligenceRepo.upsertRules(exec, schoolId, body, req.user?.id || 'admin');
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', rules });
    }
    if (!Array.isArray((db as any).v27EarlyWarningRules)) (db as any).v27EarlyWarningRules = [];
    let existing = (db as any).v27EarlyWarningRules.find((r: any) => belongsToTenant(r.schoolId, schoolId));
    if (!existing) {
      existing = defaultRules(schoolId);
      (db as any).v27EarlyWarningRules.push(existing);
    }
    if (body.attendanceMinPct !== undefined) existing.attendanceMinPct = Math.max(40, Math.min(99, Number(body.attendanceMinPct)));
    if (body.consecutiveAbsencesThreshold !== undefined) existing.consecutiveAbsencesThreshold = Math.max(2, Math.min(30, Math.round(Number(body.consecutiveAbsencesThreshold))));
    if (body.repeatedLatenessThreshold !== undefined) existing.repeatedLatenessThreshold = Math.max(2, Math.min(30, Math.round(Number(body.repeatedLatenessThreshold))));
    if (body.failingMarkThresholdPct !== undefined) existing.failingMarkThresholdPct = Math.max(20, Math.min(80, Number(body.failingMarkThresholdPct)));
    if (body.gradeDeclineDeltaPct !== undefined) existing.gradeDeclineDeltaPct = Math.max(5, Math.min(40, Number(body.gradeDeclineDeltaPct)));
    existing.updatedByUserId = req.user?.id || 'admin';
    existing.updatedAt = new Date().toISOString();
    writeServerDB(db);
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', rules: existing });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/early-warning/evaluate', requireRoles(...STAFF_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const sector = await resolveTenantSectorPgFirst(exec, db, schoolId);
    const rules = exec
      ? await v27IntelligenceRepo.getOrDefaultRules(exec, schoolId)
      : ((db as any).v27EarlyWarningRules || []).find((r: any) => belongsToTenant(r.schoolId, schoolId)) || defaultRules(schoolId);

    const students = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId) && s.status !== 'Inactive');
    const attendance = (db.studentAttendance || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
    const marks = (db.studentMarks || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId));

    const evaluated = evaluateStudentEarlyWarnings({
      students,
      attendance,
      marks,
      rules,
      defaultSector: sector,
    });

    const persist = Boolean(req.body?.persist !== false);
    const created: any[] = [];
    if (persist) {
      if (exec) {
        for (const ev of evaluated) {
          const row = await v27IntelligenceRepo.createAlert(exec, schoolId, {
            studentId: ev.studentId,
            sector: ev.sector,
            alertCategory: ev.alertCategory,
            severity: ev.severity,
            title: ev.title,
            evidenceSummary: ev.evidenceSummary,
            indicators: ev.indicators,
          });
          created.push(row);
        }
      } else {
        if (!Array.isArray((db as any).v27IntelligenceAlerts)) (db as any).v27IntelligenceAlerts = [];
        for (const ev of evaluated) {
          const row = {
            id: `ia27-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            schoolId,
            ...ev,
            reviewStatus: 'OPEN',
            createdAt: new Date().toISOString(),
          };
          (db as any).v27IntelligenceAlerts.unshift(row);
          created.push(row);
        }
        writeServerDB(db);
      }
    }

    res.json({
      success: true,
      storageEngine: exec ? 'POSTGRES_RELATIONAL' : 'JSON_OPERATIONAL_STORAGE',
      rulesApplied: rules,
      scannedLearners: students.length,
      flaggedCount: evaluated.length,
      nonPunitiveSupportOnly: true,
      safeguardingExcluded: true,
      alerts: persist ? created : evaluated,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/early-warning/alerts', async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const roleNorm = normalizeServerRoleName(req.user?.role || '');
    const isRestricted = roleNorm === 'student' || roleNorm === 'parent';
    const allowedIds = isRestricted ? Array.from(resolveAuthorizedStudentIdsForUser(db, schoolId, req.user)) : undefined;

    if (exec) {
      const alerts = await v27IntelligenceRepo.listAlerts(exec, schoolId, {
        studentIds: allowedIds,
        category: req.query.category ? String(req.query.category) : undefined,
        status: req.query.status ? String(req.query.status) : undefined,
      });
      return res.json({
        success: true,
        storageEngine: 'POSTGRES_RELATIONAL',
        nonPunitiveSupportOnly: true,
        safeguardingExcluded: true,
        alerts,
      });
    }
    let alerts = ((db as any).v27IntelligenceAlerts || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
    if (allowedIds) {
      const allowedSet = new Set(allowedIds);
      alerts = alerts.filter((a: any) => a.studentId && allowedSet.has(String(a.studentId)));
    }
    res.json({
      success: true,
      storageEngine: 'JSON_OPERATIONAL_STORAGE',
      nonPunitiveSupportOnly: true,
      safeguardingExcluded: true,
      alerts,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.patch('/early-warning/alerts/:id/review', requireRoles(...STAFF_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const reviewStatus = String(req.body?.reviewStatus || 'UNDER_REVIEW').toUpperCase();
    if (!['OPEN', 'UNDER_REVIEW', 'INTERVENTION_ACTIVE', 'RESOLVED', 'DISMISSED'].includes(reviewStatus)) {
      return res.status(400).json({ success: false, error: 'Invalid reviewStatus.' });
    }
    const reviewNotes = String(req.body?.reviewNotes || '').trim();
    if (exec) {
      const alert = await v27IntelligenceRepo.reviewAlert(exec, schoolId, req.params.id, reviewStatus, reviewNotes, req.user?.id || 'staff');
      if (!alert) return res.status(404).json({ success: false, error: 'Alert not found.' });
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', alert });
    }
    const alert = ((db as any).v27IntelligenceAlerts || []).find((a: any) => a.id === req.params.id && belongsToTenant(a.schoolId, schoolId));
    if (!alert) return res.status(404).json({ success: false, error: 'Alert not found.' });
    alert.reviewStatus = reviewStatus;
    alert.reviewNotes = reviewNotes;
    alert.reviewedByUserId = req.user?.id || 'staff';
    alert.reviewedAt = new Date().toISOString();
    writeServerDB(db);
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', alert });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/early-warning/interventions', requireRoles(...STAFF_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { alertId, studentId, interventionType, actionPlan, assignedStaffUserId, followUpDate } = req.body || {};
    if (!studentId || !interventionType || !actionPlan) {
      return res.status(400).json({ success: false, error: 'studentId, interventionType, and actionPlan are required.' });
    }
    if (exec) {
      const intervention = await v27IntelligenceRepo.createIntervention(
        exec,
        schoolId,
        { alertId, studentId, interventionType, actionPlan, assignedStaffUserId, followUpDate },
        req.user?.id || 'staff'
      );
      return res.status(201).json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', intervention });
    }
    const intervention = {
      id: `intv-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      alertId: alertId || null,
      studentId,
      interventionType: String(interventionType),
      actionPlan: String(actionPlan),
      assignedStaffUserId: assignedStaffUserId || null,
      followUpDate: followUpDate || null,
      status: 'ACTIVE',
      createdByUserId: req.user?.id || 'staff',
      createdAt: new Date().toISOString(),
    };
    if (!Array.isArray((db as any).v27LearnerInterventions)) (db as any).v27LearnerInterventions = [];
    (db as any).v27LearnerInterventions.unshift(intervention);
    writeServerDB(db);
    res.status(201).json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', intervention });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ---------------------------------------------------------------------------
// 3. Sector-Specific Intelligence (Enforces Authoritative Sector Isolation)
// ---------------------------------------------------------------------------
router.get('/sector/primary/insights', requireSector('PRIMARY'), requireRoles(...STAFF_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  res.json({ success: true, insights: computePrimaryInsights(db, schoolId) });
});

router.get('/sector/secondary/insights', requireSector('SECONDARY'), requireRoles(...STAFF_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  res.json({ success: true, insights: computeSecondaryInsights(db, schoolId) });
});

router.get('/sector/higher-ed/insights', requireSector('HIGHER_EDUCATION'), requireRoles(...STAFF_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  res.json({ success: true, insights: computeHigherEdInsights(db, schoolId) });
});

// ---------------------------------------------------------------------------
// 4. Financial Intelligence, Anomalies, Forecasts & Grounded Finance Q&A
// ---------------------------------------------------------------------------
router.get('/finance/intelligence', requireRoles(...FIN_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  res.json({ success: true, ...computeFinanceIntelligence(db, schoolId) });
});

router.get('/finance/anomalies', requireRoles(...FIN_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const intel = computeFinanceIntelligence(db, schoolId);
  res.json({
    success: true,
    anomalyCount: intel.anomalies.length,
    anomalies: intel.anomalies,
    advisoryNotice: intel.advisoryNotice,
    liveSettlementEnabled: false,
  });
});

router.post('/finance/forecast', requireRoles(...FIN_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const intel = computeFinanceIntelligence(db, schoolId);
    const horizonLabel = String(req.body?.horizonLabel || intel.forecast.horizonLabel);
    const snap = {
      forecastType: 'FEE_COLLECTION_OUTLOOK',
      horizonLabel,
      baselineValue: intel.forecast.baselineValue,
      projectedValue: intel.forecast.projectedValue,
      unit: intel.forecast.unit,
      coveragePct: intel.forecast.coveragePct,
      confidenceLevel: intel.forecast.confidenceLevel,
      assumptions: intel.forecast.assumptions,
      limitations: intel.forecast.limitations,
    };
    if (exec) {
      const saved = await v27IntelligenceRepo.saveForecastSnapshot(exec, schoolId, snap, req.user?.id || 'bursar');
      return res.status(201).json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', isForecast: true, snapshot: saved });
    }
    const saved = { id: `fcs-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`, schoolId, ...snap, isForecast: true, createdAt: new Date().toISOString() };
    if (!Array.isArray((db as any).v27ForecastSnapshots)) (db as any).v27ForecastSnapshots = [];
    (db as any).v27ForecastSnapshots.unshift(saved);
    writeServerDB(db);
    res.status(201).json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', isForecast: true, snapshot: saved });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/finance/ask', requireRoles(...FIN_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const question = String(req.body?.question || '').trim();
    if (!question) return res.status(400).json({ success: false, error: 'question is required.' });
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const sector = await resolveTenantSectorPgFirst(exec, db, schoolId);
    const intel = computeFinanceIntelligence(db, schoolId);

    const contextText =
      `Finance Snapshot (${sector}):\n` +
      `- Fee Accounts: ${intel.measured.feeAccountsCount}\n` +
      `- Net Billed: UGX ${intel.measured.totalBilledUGX.toLocaleString()}\n` +
      `- Total Collected: UGX ${intel.measured.totalPaidUGX.toLocaleString()}\n` +
      `- Outstanding: UGX ${intel.measured.outstandingUGX.toLocaleString()}\n` +
      `- Collection Rate: ${intel.measured.collectionRatePct}%\n` +
      `- Forecast End-of-Term Collected (Confidence ${intel.forecast.confidenceLevel}): UGX ${intel.forecast.projectedValue.toLocaleString()}\n` +
      `- Advisory Anomalies Flagged: ${intel.anomalies.length}`;

    const aiResult = await runMinimizedAiCompletion({
      schoolId,
      userId: req.user?.id || 'bursar',
      featureKey: 'FINANCE_QA',
      systemInstruction:
        'You are a school finance analyst. Quote ONLY the provided deterministic figures, cite them clearly, mark projections as forecasts, and never accuse fraud or authorize transactions.',
      contextText,
      userQuery: question,
      forceUnavailable: Boolean(req.body?.__forceUnavailable),
    });

    await recordAiAudit(exec, db, schoolId, {
      userId: req.user?.id || 'bursar',
      userRole: req.user?.role || 'Bursar',
      sector,
      featureKey: 'FINANCE_QA',
      provider: aiResult.provider,
      modelName: aiResult.modelName,
      promptSha256: aiResult.promptSha256,
      latencyMs: aiResult.latencyMs,
      tokenEstimate: aiResult.tokenEstimate,
      estimatedCostUsd: aiResult.estimatedCostUsd,
      fallbackUsed: aiResult.fallbackUsed,
      aiGenerated: aiResult.aiGenerated,
      outcomeStatus: aiResult.providerStatus,
    });

    res.json({
      success: true,
      answer: aiResult.ok
        ? aiResult.text
        : `Deterministic Finance Summary (AI provider unavailable: ${aiResult.providerStatus}):\n${contextText}`,
      aiGenerated: aiResult.aiGenerated,
      fallbackUsed: aiResult.fallbackUsed,
      providerStatus: aiResult.providerStatus,
      modelUsed: aiResult.modelName,
      citations: [
        { source: 'studentFeeAccounts', count: intel.measured.feeAccountsCount },
        { source: 'paymentRecords', count: intel.measured.paymentsCount },
        { source: 'v26BankReconciliations', anomalyCount: intel.anomalies.filter((a) => a.type === 'RECONCILIATION_DISCREPANCY').length },
      ],
      requiresHumanReview: true,
      liveSettlementEnabled: false,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ---------------------------------------------------------------------------
// 5. Timetable Utilization & Optimization Rationale
// ---------------------------------------------------------------------------
router.get('/timetable/utilization', requireRoles(...STAFF_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  res.json({ success: true, ...computeTimetableUtilization(db, schoolId) });
});

// ---------------------------------------------------------------------------
// 6. Role-Aware AI Assistant, Human-Confirmed Action Proposals & Audit Log
// ---------------------------------------------------------------------------
router.post('/assistant/query', async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const prompt = String(req.body?.prompt || '').trim();
    if (!prompt) return res.status(400).json({ success: false, error: 'prompt is required.' });

    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const sector = await resolveTenantSectorPgFirst(exec, db, schoolId);
    const roleNorm = normalizeServerRoleName(req.user?.role || '');
    const isRestricted = roleNorm === 'student' || roleNorm === 'parent';
    const isFinanceRole = ['bursar', 'accountant', 'finance officer', 'school owner', 'administrator', 'super administrator'].includes(roleNorm);

    let scopedSummary = '';
    const citations: Array<{ source: string; count: number }> = [];

    if (isRestricted) {
      const authorizedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
      const myAtt = (db.studentAttendance || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId) && authorizedIds.has(String(a.studentId)));
      const myFees = (db.studentFeeAccounts || []).filter((f: any) => belongsToTenant(f.schoolId, schoolId) && authorizedIds.has(String(f.studentId)));
      const myBal = myFees.reduce((s: number, f: any) => s + Number(f.outstandingBalanceUGX || 0), 0);
      scopedSummary =
        `Self/Guardian Minimized Context (${sector}):\n` +
        `- Authorized learner count: ${authorizedIds.size}\n` +
        `- Attendance logs linked to you: ${myAtt.length}\n` +
        `- Linked outstanding fees balance: UGX ${myBal.toLocaleString()}`;
      citations.push({ source: 'Linked Learner Attendance', count: myAtt.length });
      citations.push({ source: 'Linked Fee Statements', count: myFees.length });
    } else {
      const students = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
      const attendance = (db.studentAttendance || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
      const marks = (db.studentMarks || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId));
      scopedSummary =
        `Institutional Minimized Context (Role: ${req.user?.role || 'Staff'} | Sector: ${sector}):\n` +
        `- Enrolled learners: ${students.length}\n` +
        `- Attendance records: ${attendance.length}\n` +
        `- Assessment marks: ${marks.length}`;
      citations.push({ source: 'Students', count: students.length });
      citations.push({ source: 'Attendance', count: attendance.length });
      citations.push({ source: 'Marks', count: marks.length });

      if (isFinanceRole) {
        const fin = computeFinanceIntelligence(db, schoolId);
        scopedSummary += `\n- Fee Collection Rate: ${fin.measured.collectionRatePct}% (UGX ${fin.measured.totalPaidUGX.toLocaleString()} / UGX ${fin.measured.totalBilledUGX.toLocaleString()})`;
        citations.push({ source: 'Fee Accounts', count: fin.measured.feeAccountsCount });
      }
      // Explicitly NEVER inject v15SafeguardingCases into assistant context
    }

    const aiResult = await runMinimizedAiCompletion({
      schoolId,
      userId: req.user?.id || 'user',
      featureKey: 'ROLE_AWARE_ASSISTANT',
      systemInstruction:
        `You are SchoolSoul OS Assistant (${sector} sector). Strictly rely on provided context. ` +
        `Never execute or claim to execute grading, admissions, graduation, expulsion, or payment decisions. ` +
        `Safeguarding records are excluded by policy. Remind users that human review is required.`,
      contextText: scopedSummary,
      userQuery: prompt,
      forceUnavailable: Boolean(req.body?.__forceUnavailable),
    });

    await recordAiAudit(exec, db, schoolId, {
      userId: req.user?.id || 'user',
      userRole: req.user?.role || 'User',
      sector,
      featureKey: 'ROLE_AWARE_ASSISTANT',
      provider: aiResult.provider,
      modelName: aiResult.modelName,
      promptSha256: aiResult.promptSha256,
      latencyMs: aiResult.latencyMs,
      tokenEstimate: aiResult.tokenEstimate,
      estimatedCostUsd: aiResult.estimatedCostUsd,
      fallbackUsed: aiResult.fallbackUsed,
      aiGenerated: aiResult.aiGenerated,
      outcomeStatus: aiResult.providerStatus,
    });

    res.json({
      success: true,
      roleScope: roleNorm,
      sector,
      safeguardingExcluded: true,
      piiMinimized: true,
      aiGenerated: aiResult.aiGenerated,
      fallbackUsed: aiResult.fallbackUsed,
      providerStatus: aiResult.providerStatus,
      modelUsed: aiResult.modelName,
      text: aiResult.ok
        ? aiResult.text
        : `Deterministic Role-Scoped Summary (AI provider unavailable: ${aiResult.providerStatus}):\n${scopedSummary}`,
      citations,
      requiresHumanReview: true,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/assistant/propose-action', requireRoles(...STAFF_ROLES, 'Bursar', 'Accountant'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const actionType = String(req.body?.actionType || '').trim().toUpperCase();
    const summary = String(req.body?.summary || '').trim();
    const payload = req.body?.payload && typeof req.body.payload === 'object' ? req.body.payload : {};

    if (!actionType || !summary) {
      return res.status(400).json({ success: false, error: 'actionType and summary are required.' });
    }

    if (PROHIBITED_AI_ACTIONS.has(actionType)) {
      const blockedReason = `Autonomous AI action "${actionType}" is strictly prohibited. Authorized human staff must execute this decision through the official workflow.`;
      if (exec) {
        await v27IntelligenceRepo.createActionProposal(exec, schoolId, {
          proposedByUserId: req.user?.id || 'user',
          proposedByRole: req.user?.role || 'Staff',
          actionType,
          summary,
          payload,
          status: 'BLOCKED',
          blockedReason,
        });
      }
      return res.status(403).json({
        success: false,
        code: 'AI_AUTONOMOUS_DECISION_BLOCKED',
        error: blockedReason,
        prohibited: true,
      });
    }

    if (!ALLOWED_ASSISTANT_ACTIONS.has(actionType)) {
      return res.status(400).json({
        success: false,
        error: `Unsupported assistant actionType "${actionType}". Allowed: ${Array.from(ALLOWED_ASSISTANT_ACTIONS).join(', ')}.`,
      });
    }

    if (exec) {
      const proposal = await v27IntelligenceRepo.createActionProposal(exec, schoolId, {
        proposedByUserId: req.user?.id || 'user',
        proposedByRole: req.user?.role || 'Staff',
        actionType,
        summary,
        payload,
      });
      return res.status(201).json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', requiresHumanConfirmation: true, proposal });
    }
    const proposal = {
      id: `aip-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      proposedByUserId: req.user?.id || 'user',
      proposedByRole: req.user?.role || 'Staff',
      actionType,
      summary,
      payload,
      status: 'DRAFT',
      createdAt: new Date().toISOString(),
    };
    if (!Array.isArray((db as any).v27AiActionProposals)) (db as any).v27AiActionProposals = [];
    (db as any).v27AiActionProposals.unshift(proposal);
    writeServerDB(db);
    res.status(201).json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', requiresHumanConfirmation: true, proposal });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/assistant/confirm-action/:id', requireRoles(...STAFF_ROLES, 'Bursar', 'Accountant'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const confirm = req.body?.confirm !== false;
    const executionResult = {
      confirmedBy: req.user?.id || 'staff',
      outcome: confirm ? 'CONFIRMED_AND_LOGGED' : 'REJECTED_BY_HUMAN',
      processedAt: new Date().toISOString(),
    };
    if (exec) {
      const updated = await v27IntelligenceRepo.confirmActionProposal(exec, schoolId, req.params.id, confirm, req.user?.id || 'staff', executionResult);
      if (!updated) return res.status(404).json({ success: false, error: 'Draft action proposal not found.' });
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', proposal: updated });
    }
    const proposal = ((db as any).v27AiActionProposals || []).find(
      (p: any) => p.id === req.params.id && belongsToTenant(p.schoolId, schoolId) && p.status === 'DRAFT'
    );
    if (!proposal) return res.status(404).json({ success: false, error: 'Draft action proposal not found.' });
    proposal.status = confirm ? 'CONFIRMED' : 'REJECTED';
    proposal.confirmedByUserId = req.user?.id || 'staff';
    proposal.confirmedAt = new Date().toISOString();
    proposal.executionResult = executionResult;
    writeServerDB(db);
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', proposal });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/assistant/audit', requireRoles(...LEADERSHIP_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    if (exec) {
      const logs = await v27IntelligenceRepo.listAiAudit(exec, schoolId);
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', piiStored: false, logs });
    }
    const logs = ((db as any).v27AiAuditLogs || []).filter((l: any) => belongsToTenant(l.schoolId, schoolId));
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', piiStored: false, logs });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ---------------------------------------------------------------------------
// 7. Operational Automation Rules, Trigger Queue, Dedupe & Retry Tracking
// ---------------------------------------------------------------------------
router.get('/automation/rules', requireRoles(...LEADERSHIP_ROLES, 'Bursar', 'Accountant'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    if (exec) {
      const rules = await v27IntelligenceRepo.listAutomationRules(exec, schoolId);
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', rules });
    }
    const rules = ((db as any).v27AutomationRules || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', rules });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/automation/rules', requireRoles(...LEADERSHIP_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { ruleName, triggerEvent, channel, requiresConsent, frequencyCapPerWeek, cooldownHours } = req.body || {};
    const normChannel = String(channel || 'IN_APP').toUpperCase();
    if (!ruleName || !triggerEvent || !['IN_APP', 'SMS', 'WHATSAPP', 'EMAIL'].includes(normChannel)) {
      return res.status(400).json({ success: false, error: 'ruleName, triggerEvent, and valid channel (IN_APP/SMS/WHATSAPP/EMAIL) are required.' });
    }
    if (exec) {
      const rule = await v27IntelligenceRepo.createAutomationRule(
        exec,
        schoolId,
        {
          ruleName: String(ruleName),
          triggerEvent: String(triggerEvent),
          channel: normChannel as any,
          requiresConsent: requiresConsent !== false,
          frequencyCapPerWeek: frequencyCapPerWeek ? Number(frequencyCapPerWeek) : 3,
          cooldownHours: cooldownHours ? Number(cooldownHours) : 24,
        },
        req.user?.id || 'admin'
      );
      return res.status(201).json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', rule });
    }
    const rule = {
      id: `autr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      ruleName: String(ruleName),
      triggerEvent: String(triggerEvent),
      channel: normChannel,
      requiresConsent: requiresConsent !== false,
      frequencyCapPerWeek: frequencyCapPerWeek ? Number(frequencyCapPerWeek) : 3,
      cooldownHours: cooldownHours ? Number(cooldownHours) : 24,
      isEnabled: true,
      createdByUserId: req.user?.id || 'admin',
      createdAt: new Date().toISOString(),
    };
    if (!Array.isArray((db as any).v27AutomationRules)) (db as any).v27AutomationRules = [];
    (db as any).v27AutomationRules.unshift(rule);
    writeServerDB(db);
    res.status(201).json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', rule });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/automation/trigger', requireRoles(...STAFF_ROLES, 'Bursar', 'Accountant'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { ruleId, triggerEvent, channel, recipientRef, consentVerified, messageSummary, idempotencyKey } = req.body || {};
    const normChannel = String(channel || 'IN_APP').toUpperCase();
    if (!triggerEvent || !recipientRef || !['IN_APP', 'SMS', 'WHATSAPP', 'EMAIL'].includes(normChannel)) {
      return res.status(400).json({ success: false, error: 'triggerEvent, recipientRef, and valid channel are required.' });
    }
    const dedupeKey = String(
      idempotencyKey || sha256Hex(`${schoolId}:${triggerEvent}:${normChannel}:${recipientRef}:${new Date().toISOString().slice(0, 10)}`).slice(0, 32)
    );
    const consentOk = Boolean(consentVerified);
    const summary = String(messageSummary || `Automated ${triggerEvent} notification`).slice(0, 280);

    if (exec) {
      const result = await v27IntelligenceRepo.enqueueAutomationJob(exec, schoolId, {
        ruleId: ruleId || null,
        dedupeKey,
        triggerEvent: String(triggerEvent),
        channel: normChannel as any,
        recipientRef: String(recipientRef),
        consentVerified: consentOk,
        messageSummary: summary,
      });
      return res.status(result.duplicate ? 200 : 201).json({
        success: true,
        storageEngine: 'POSTGRES_RELATIONAL',
        duplicatePrevented: result.duplicate,
        job: result.job,
      });
    }
    if (!Array.isArray((db as any).v27AutomationJobs)) (db as any).v27AutomationJobs = [];
    const existing = (db as any).v27AutomationJobs.find((j: any) => belongsToTenant(j.schoolId, schoolId) && j.dedupeKey === dedupeKey);
    if (existing) {
      return res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', duplicatePrevented: true, job: existing });
    }
    const isExternal = normChannel !== 'IN_APP';
    const deliveryStatus = !isExternal ? 'DELIVERED_IN_APP' : !consentOk ? 'SKIPPED_NO_CONSENT' : 'PROVIDER_NOT_CONFIGURED';
    const providerStatus = !isExternal ? 'INTERNAL_IN_APP' : !consentOk ? 'CONSENT_REQUIRED' : 'NOT_CONFIGURED';
    const job = {
      id: `autoj-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      ruleId: ruleId || null,
      dedupeKey,
      triggerEvent: String(triggerEvent),
      channel: normChannel,
      recipientRef: String(recipientRef),
      consentVerified: consentOk,
      deliveryStatus,
      providerStatus,
      retryCount: 0,
      maxRetries: 3,
      messageSummary: summary,
      errorReason: !isExternal ? null : !consentOk ? 'Consent not verified.' : `${normChannel} provider is not configured.`,
      createdAt: new Date().toISOString(),
    };
    (db as any).v27AutomationJobs.unshift(job);
    writeServerDB(db);
    res.status(201).json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', duplicatePrevented: false, job });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/automation/jobs', requireRoles(...STAFF_ROLES, 'Bursar', 'Accountant'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    if (exec) {
      const jobs = await v27IntelligenceRepo.listAutomationJobs(exec, schoolId);
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', jobs });
    }
    const jobs = ((db as any).v27AutomationJobs || []).filter((j: any) => belongsToTenant(j.schoolId, schoolId));
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', jobs });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/automation/jobs/:id/retry', requireRoles(...LEADERSHIP_ROLES, 'Bursar', 'Accountant'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    if (exec) {
      const out = await v27IntelligenceRepo.retryAutomationJob(exec, schoolId, req.params.id);
      if (out.status !== 200) return res.status(out.status).json({ success: false, error: out.error, job: (out as any).job });
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', job: out.job });
    }
    const job = ((db as any).v27AutomationJobs || []).find((j: any) => j.id === req.params.id && belongsToTenant(j.schoolId, schoolId));
    if (!job) return res.status(404).json({ success: false, error: 'Automation job not found.' });
    if (Number(job.retryCount || 0) >= Number(job.maxRetries || 3)) {
      return res.status(409).json({ success: false, error: `Maximum retry limit (${job.maxRetries || 3}) reached.`, job });
    }
    job.retryCount = Number(job.retryCount || 0) + 1;
    job.lastAttemptAt = new Date().toISOString();
    writeServerDB(db);
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', job });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
