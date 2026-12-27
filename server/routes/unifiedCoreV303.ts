/**
 * SchoolSoul OS V30.3 — Unified Core API Router (`/api/core`)
 *
 * Exposes reusable, tenant-, sector-, and role-enforced Mother System endpoints
 * while preserving every existing V26/V27/V28/V29 route untouched.
 */

import { Router, type Response } from 'express';
import { readServerDB, mutateServerDB } from '../db/store';
import {
  rateLimiter,
  requireAuth,
  resolveTenantSchoolId,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { isSectorFailure, resolveAuthoritativeSectorStrict } from '../services/sectorResolution';
import {
  buildThreeDomainReconciliation,
  buildUnifiedApprovalQueue,
  buildUnifiedOperationsSummary,
  classifyCoreRole,
  getCommunicationsProviderStatus,
  performScopedUnifiedSearch,
  validateBulkStudentRegistrationBatch,
} from '../services/unifiedCoreEngine';
import { detectTimetableConflicts } from '../services/timetableSolver';
import { runMinimizedAiCompletion } from '../services/aiProviderService';
import { evaluatePostgresOperationalState } from '../db/relational/postgresState';
import { resolveEffectiveSchemaVersion } from '../db/relational/v305SchemaAndMigration';

const router = Router();
router.use(requireAuth);
router.use(rateLimiter(180, 60_000));

router.get('/system/storage-state', async (_req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const pgState = await evaluatePostgresOperationalState();
  const schema = resolveEffectiveSchemaVersion(db);
  res.json({ success: true, postgres: pgState, schema });
});

function resolveStrictSectorOrRespond(db: any, schoolId: string, res: Response) {
  const sectorRes = resolveAuthoritativeSectorStrict(db, schoolId);
  if (isSectorFailure(sectorRes)) {
    res.status(sectorRes.httpStatus).json({
      success: false,
      code: sectorRes.code,
      error: sectorRes.message,
      conflictingFields: sectorRes.conflictingFields,
      invalidFields: sectorRes.invalidFields,
    });
    return null;
  }
  return sectorRes.sector;
}

// GET /api/core/operations-summary — Single low-bandwidth role/sector-scoped dashboard snapshot
router.get('/operations-summary', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const result = buildUnifiedOperationsSummary(db, schoolId, req.user);
  if (!result.ok) {
    return res.status(result.failure.httpStatus).json({
      success: false,
      code: result.failure.code,
      error: result.failure.message,
    });
  }
  res.json({ success: true, ...result.data });
});

// GET /api/core/approval-queue — Aggregated staff approval queue (403 for students/parents)
router.get('/approval-queue', (req: AuthenticatedRequest, res) => {
  const roleInfo = classifyCoreRole(req.user?.role);
  if (!roleInfo.isStaff) {
    return res.status(403).json({
      success: false,
      error: 'Approval queue is restricted to authorized school staff.',
    });
  }
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const sector = resolveStrictSectorOrRespond(db, schoolId, res);
  if (!sector) return;
  const items = buildUnifiedApprovalQueue(db, schoolId, sector, roleInfo);
  res.json({ success: true, schoolId, sector, count: items.length, items });
});

// GET /api/core/search?q=... — Tenant-, role-, and sector-scoped cross-module search
router.get('/search', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const sector = resolveStrictSectorOrRespond(db, schoolId, res);
  if (!sector) return;
  const q = String(req.query.q || '');
  const limit = Number(req.query.limit || 10);
  const payload = performScopedUnifiedSearch(db, schoolId, req.user, q, limit);
  res.json({ success: true, schoolId, sector, ...payload });
});

// GET /api/core/automation/timetable-conflicts — Reuses canonical timetableSolver
router.get('/automation/timetable-conflicts', (req: AuthenticatedRequest, res) => {
  const roleInfo = classifyCoreRole(req.user?.role);
  if (!roleInfo.isStaff) {
    return res.status(403).json({ success: false, error: 'Timetable conflict diagnostics require staff access.' });
  }
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const sector = resolveStrictSectorOrRespond(db, schoolId, res);
  if (!sector) return;
  const slots = (Array.isArray(db.timetableSlots) ? db.timetableSlots : []).filter(
    (s: any) => s && s.schoolId === schoolId
  );
  const conflicts = detectTimetableConflicts(slots);
  res.json({
    success: true,
    schoolId,
    sector,
    slotsEvaluated: slots.length,
    conflictCount: conflicts.length,
    publishBlocked: conflicts.length > 0,
    conflicts,
  });
});

// POST /api/core/automation/bulk-students/validate — Pure dry-run validator (zero DB mutation)
router.post('/automation/bulk-students/validate', (req: AuthenticatedRequest, res) => {
  const roleInfo = classifyCoreRole(req.user?.role);
  if (!roleInfo.isStaff) {
    return res.status(403).json({ success: false, error: 'Bulk registration validation requires authorized staff access.' });
  }
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const sector = resolveStrictSectorOrRespond(db, schoolId, res);
  if (!sector) return;
  const check = validateBulkStudentRegistrationBatch(db, schoolId, sector, req.body?.rows);
  if (!check.ok) {
    return res.status(check.status).json({ success: false, error: check.error });
  }
  res.json({ success: true, ...check });
});

// GET /api/core/finance/reconciliation — Strictly separated 3-domain financial reconciliation
router.get('/finance/reconciliation', (req: AuthenticatedRequest, res) => {
  const roleInfo = classifyCoreRole(req.user?.role);
  if (!roleInfo.isFinance) {
    return res.status(403).json({
      success: false,
      error: 'Financial reconciliation is restricted to Bursar, Accountant, and Institutional Leadership.',
    });
  }
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const sector = resolveStrictSectorOrRespond(db, schoolId, res);
  if (!sector) return;
  const recon = buildThreeDomainReconciliation(db, schoolId);
  res.json({ success: true, schoolId, sector, ...recon });
});

// GET /api/core/communications/status — Honest external channel status
router.get('/communications/status', (req: AuthenticatedRequest, res) => {
  const roleInfo = classifyCoreRole(req.user?.role);
  if (!roleInfo.isStaff) {
    return res.status(403).json({ success: false, error: 'Communications provider status is restricted to staff.' });
  }
  res.json({
    success: true,
    channels: getCommunicationsProviderStatus(),
  });
});

// POST /api/core/communications/send — Reusable dispatch center (fail-closed honest delivery reporting)
router.post('/communications/send', (req: AuthenticatedRequest, res) => {
  const roleInfo = classifyCoreRole(req.user?.role);
  if (!roleInfo.isStaff) {
    return res.status(403).json({ success: false, error: 'Sending announcements requires authorized staff access.' });
  }
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const sector = resolveStrictSectorOrRespond(db, schoolId, res);
  if (!sector) return;

  const { channel, audience, subject, message, consentVerified } = req.body || {};
  const allowedChannels = new Set(['IN_APP', 'EMAIL', 'SMS', 'WHATSAPP', 'EMERGENCY_ALERT']);
  const ch = String(channel || 'IN_APP').toUpperCase();
  if (!allowedChannels.has(ch)) {
    return res.status(400).json({ success: false, error: 'Invalid channel.' });
  }
  const cleanSubject = String(subject || '').trim();
  const cleanMessage = String(message || '').trim();
  if (!cleanSubject || !cleanMessage) {
    return res.status(400).json({ success: false, error: 'subject and message are required.' });
  }
  if (ch !== 'IN_APP' && ch !== 'EMERGENCY_ALERT' && consentVerified !== true) {
    return res.status(400).json({
      success: false,
      code: 'CONSENT_REQUIRED',
      error: 'External channel dispatch requires explicit `consentVerified: true`.',
    });
  }

  const chStatus = getCommunicationsProviderStatus().find((c) => c.channel === ch)!;
  const dispatchId = `COMM-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();

  mutateServerDB((d: any) => {
    if (!Array.isArray(d.v303CommunicationsLog)) d.v303CommunicationsLog = [];
    d.v303CommunicationsLog.unshift({
      id: dispatchId,
      schoolId,
      sector,
      channel: ch,
      audience: String(audience || 'ALL_STAFF').toUpperCase(),
      subject: cleanSubject.slice(0, 160),
      messagePreview: cleanMessage.slice(0, 240),
      consentVerified: Boolean(consentVerified),
      deliveryStatus: chStatus.status === 'CONFIGURED_READY' ? 'QUEUED_PROVIDER' : chStatus.status,
      senderId: req.user?.id || 'unknown',
      senderRole: req.user?.role || 'unknown',
      createdAt: now,
    });
    if (!Array.isArray(d.auditLogs)) d.auditLogs = [];
    d.auditLogs.unshift({
      id: `audit-comm-${Date.now()}`,
      schoolId,
      userId: req.user?.id || 'unknown',
      action: 'CORE_COMMUNICATION_DISPATCH',
      details: `${ch} communication (${dispatchId}) status=${chStatus.status} audience=${audience || 'ALL_STAFF'}.`,
      timestamp: now,
    });
  });

  res.status(201).json({
    success: true,
    dispatchId,
    channel: ch,
    deliveryStatus: chStatus.status === 'CONFIGURED_READY' ? 'QUEUED_PROVIDER' : chStatus.status,
    note: chStatus.note,
    fabricatedExternalDelivery: false,
  });
});

// POST /api/core/ai/briefing — Privacy-safe, role/sector-scoped AI briefing (blocks autonomous actions)
const BLOCKED_AUTONOMOUS_ACTIONS = new Set([
  'approve_admission',
  'modify_grade',
  'authorize_payment',
  'impose_discipline',
  'publish_results',
  'delete_student',
]);

router.post('/ai/briefing', async (req: AuthenticatedRequest, res) => {
  const roleInfo = classifyCoreRole(req.user?.role);
  if (!roleInfo.isStaff) {
    return res.status(403).json({
      success: false,
      error: 'Institutional AI briefings are restricted to authorized school staff.',
    });
  }
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const sector = resolveStrictSectorOrRespond(db, schoolId, res);
  if (!sector) return;

  const { mode, query, requestedAction } = req.body || {};
  if (requestedAction && BLOCKED_AUTONOMOUS_ACTIONS.has(String(requestedAction).toLowerCase())) {
    return res.status(403).json({
      success: false,
      code: 'AI_AUTONOMOUS_DECISION_BLOCKED',
      error: `Autonomous AI action '${requestedAction}' is prohibited. Human approval is mandatory.`,
    });
  }

  const cleanMode = String(mode || 'executive_briefing').toLowerCase();
  if (cleanMode === 'financial_summary' && !roleInfo.isFinance) {
    return res.status(403).json({
      success: false,
      error: 'Financial AI briefings are restricted to Bursar, Accountant, and Institutional Leadership.',
    });
  }

  const summaryRes = buildUnifiedOperationsSummary(db, schoolId, req.user);
  if (!summaryRes.ok) {
    return res.status(summaryRes.failure.httpStatus).json({
      success: false,
      code: summaryRes.failure.code,
      error: summaryRes.failure.message,
    });
  }

  const deterministicSnapshot = {
    sector,
    mode: cleanMode,
    counts: summaryRes.data.counts,
    sectorMetrics: summaryRes.data.sectorMetrics,
    approvalQueueCount: summaryRes.data.approvalQueueCount,
    financeReconciliation: cleanMode === 'financial_summary' ? summaryRes.data.financeReconciliation : undefined,
    privacyPolicy: 'Safeguarding, medical records, emails, phones, and national IDs are excluded prior to AI dispatch.',
  };

  // Skip outbound LLM call during dry/test mode to avoid unintended latency or external traffic
  if (req.body?.deterministicOnly === true) {
    return res.json({
      success: true,
      aiGenerated: false,
      humanApprovalRequired: true,
      autonomousActionsBlocked: true,
      safeguardingExcluded: true,
      deterministicSnapshot,
      text: null,
    });
  }

  const aiResult = await runMinimizedAiCompletion({
    schoolId,
    userId: String(req.user?.id || 'unknown'),
    featureKey: `core_briefing_${cleanMode}`,
    systemInstruction:
      'You are SchoolSoul OS executive assistant. Summarize ONLY the minimized operational metrics provided. Never invent student names, grades, or payments. Always remind staff that human approval is required for consequential decisions.',
    contextText: JSON.stringify(deterministicSnapshot, null, 2),
    userQuery: String(query || `Provide a concise ${cleanMode.replace(/_/g, ' ')} for this ${sector} institution.`).slice(0, 600),
    timeoutMs: 8000,
  });

  res.json({
    success: true,
    aiGenerated: aiResult.aiGenerated,
    providerStatus: aiResult.providerStatus,
    fallbackUsed: aiResult.fallbackUsed,
    piiMinimized: aiResult.piiMinimized,
    redactedFieldsCount: aiResult.redactedFieldsCount,
    humanApprovalRequired: true,
    autonomousActionsBlocked: true,
    safeguardingExcluded: true,
    deterministicSnapshot,
    text: aiResult.text,
  });
});

export default router;
