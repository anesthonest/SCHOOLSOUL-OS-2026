/**
 * SchoolSoul OS — V37.0 Infrastructure Activation, Legacy Reconciliation & Email Operations API
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Strictly authenticated, administrator-gated, zero-secret, PII-redacted endpoints.
 * Never mutates data/schoolsoul_db.json.
 */

import { Router, type Response } from 'express';
import {
  requireAuth,
  requireRoles,
  resolveTenantSchoolId,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { readServerDB } from '../db/store';
import { getPostgresPoolDiagnostics } from '../db/postgresStore';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { evaluateProductionSecrets } from '../config/productionSecrets';
import { getOffsiteBackupGovernanceSnapshot, getS3OffsiteConfig, recordOffsiteRestoreAudit } from '../services/s3BackupAdapter';
import {
  EMAIL_TEMPLATES,
  getEmailProviderConfig,
  getEmailQueueSnapshot,
  getEmailRateLimitStatus,
  queueAndSendEmail,
  validateEmailTemplate,
} from '../services/emailService';
import {
  analyzeQuarantinedLegacyRows,
  executeReversibleQuarantineAction,
  getQuarantineArchiveJournal,
  getQuarantineDecisionAuditTrail,
  getQuarantineDispositionSummary,
  recordQuarantineDecision,
  recordSecondPersonApproval,
  type QuarantineClassification,
} from '../services/v370QuarantineReconciliation';
import {
  evaluateV37ReleaseGate,
  executeRemoteS3RestoreDrill,
  getV37DefectAndBlockerRegister,
} from '../services/v370InfrastructureService';

const router = Router();

const V37_ADMIN_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'ICT Administrator',
  'Super Administrator',
];

router.get('/status', requireAuth, requireRoles(...V37_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  let pgActive = false;
  try {
    pgActive = Boolean(resolveOperationalPgExecutor());
  } catch {
    pgActive = false;
  }
  return res.json({
    success: true,
    readOnly: true,
    sourceMutated: false,
    ...evaluateV37ReleaseGate(db, pgActive),
  });
});

router.get('/postgres/diagnostics', requireAuth, requireRoles(...V37_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    secretsExcluded: true,
    diagnostics: getPostgresPoolDiagnostics(),
  });
});

router.get('/secrets/status', requireAuth, requireRoles(...V37_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  const report = evaluateProductionSecrets();
  return res.json({
    success: true,
    secretValuesExposed: false,
    ...report,
  });
});

router.get('/secrets/rotation-policy', requireAuth, requireRoles(...V37_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  const report = evaluateProductionSecrets();
  return res.json({
    success: true,
    secretValuesExposed: false,
    environmentTier: report.environmentTier,
    distinctSecretsVerified: report.distinctSecretsVerified,
    rotationPolicy: report.rotationPolicy,
    slots: report.slots.map((s) => ({
      name: s.name,
      configured: s.configured,
      strengthOk: s.strengthOk,
      rotationPreviousConfigured: s.rotationPreviousConfigured,
    })),
  });
});

router.get('/backup/remote-status', requireAuth, requireRoles(...V37_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    secretsExcluded: true,
    offsite: getS3OffsiteConfig(),
    remoteRestoreDrillVerified: false,
  });
});

router.get('/backup/inventory', requireAuth, requireRoles(...V37_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    secretsExcluded: true,
    offsite: getS3OffsiteConfig(),
    ...getOffsiteBackupGovernanceSnapshot(50),
  });
});

router.post('/backup/remote-restore-drill', requireAuth, requireRoles(...V37_ADMIN_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const actor = String(req.user?.fullName || req.user?.username || 'Administrator').slice(0, 120);
  const result = await executeRemoteS3RestoreDrill(db);
  recordOffsiteRestoreAudit({
    backupId: result.backupId || 'unconfigured',
    objectKey: result.objectKey || 'none',
    authorizedBy: actor,
    targetEnvironment: result.environment,
    outcome: result.status,
    detail: result.error || `sha256Match=${result.sha256Match}, isolatedRestoreVerified=${result.isolatedRestoreVerified}`,
  });
  const statusCode = result.status === 'BLOCKED_UNCONFIGURED' ? 503 : result.status === 'VERIFIED' ? 200 : 500;
  return res.status(statusCode).json({
    success: result.status === 'VERIFIED',
    ...result,
  });
});

// --- Workstream D: 703 Quarantined Legacy Rows Reconciliation ---

router.get('/quarantine/summary', requireAuth, requireRoles(...V37_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const analysis = analyzeQuarantinedLegacyRows(db);
  return res.json({
    success: true,
    readOnly: true,
    sourceMutated: false,
    version: analysis.version,
    totalQuarantined: analysis.totalQuarantined,
    byCollection: analysis.byCollection,
    byClassification: analysis.byClassification,
    byReviewState: analysis.byReviewState,
    protectedInstitutionsUntouched: analysis.protectedInstitutionsUntouched,
    autoAssignedCount: analysis.autoAssignedCount,
    decisionsRecorded: getQuarantineDecisionAuditTrail(500).length,
  });
});

router.get('/quarantine/records', requireAuth, requireRoles(...V37_ADMIN_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const analysis = analyzeQuarantinedLegacyRows(db);
  const collectionFilter = String(req.query.collection || '').trim();
  const classFilter = String(req.query.classification || '').trim();
  const stateFilter = String(req.query.reviewState || '').trim();
  const q = String(req.query.q || '').trim().toLowerCase();
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.min(100, Math.max(10, Number(req.query.pageSize || 25)));

  let filtered = analysis.records;
  if (collectionFilter) filtered = filtered.filter((r) => r.collection === collectionFilter);
  if (classFilter) filtered = filtered.filter((r) => r.proposedClassification === classFilter);
  if (stateFilter) filtered = filtered.filter((r) => r.reviewState === stateFilter);
  if (q) {
    filtered = filtered.filter(
      (r) =>
        r.id.toLowerCase().includes(q) ||
        r.evidenceSummary.toLowerCase().includes(q) ||
        String(r.sanitizedOriginal?.action || r.sanitizedOriginal?.role || r.sanitizedOriginal?.title || '').toLowerCase().includes(q)
    );
  }

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);

  return res.json({
    success: true,
    readOnly: true,
    piiRedacted: true,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    items,
  });
});

router.get('/quarantine/records/:collection/:id', requireAuth, requireRoles(...V37_ADMIN_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const analysis = analyzeQuarantinedLegacyRows(db);
  const key = `${req.params.collection}::${req.params.id}`;
  const record = analysis.records.find((r) => r.key === key);
  if (!record) {
    return res.status(404).json({ success: false, error: `Quarantined record ${key} not found.` });
  }
  const history = getQuarantineDecisionAuditTrail(500).filter((h) => h.recordKey === key);
  return res.json({
    success: true,
    piiRedacted: true,
    record,
    decisionHistory: history,
  });
});

router.post('/quarantine/records/:collection/:id/decision', requireAuth, requireRoles(...V37_ADMIN_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  let exec = null;
  try {
    exec = resolveOperationalPgExecutor();
  } catch {
    exec = null;
  }
  const out = await recordQuarantineDecision(
    exec,
    schoolId,
    {
      collection: req.params.collection,
      recordId: req.params.id,
      decision: String(req.body?.decision || '').trim().toUpperCase() as any,
      finalClassification: String(req.body?.finalClassification || '').trim().toUpperCase() as QuarantineClassification,
      reviewerName: String(req.body?.reviewerName || req.user?.fullName || '').trim(),
      reviewerRole: String(req.user?.role || 'Administrator'),
      evidenceNote: String(req.body?.evidenceNote || '').trim(),
    },
    db
  );
  if (!out.ok) {
    return res.status(out.status).json({ success: false, error: out.error });
  }
  return res.status(out.status).json({
    success: true,
    sourceDbMutated: false,
    audit: out.audit,
  });
});

router.get('/quarantine/audit-trail', requireAuth, requireRoles(...V37_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  const entries = getQuarantineDecisionAuditTrail(200);
  return res.json({
    success: true,
    count: entries.length,
    immutableAppendOnly: true,
    entries,
    archiveJournal: getQuarantineArchiveJournal(100),
  });
});

router.get('/quarantine/disposition', requireAuth, requireRoles(...V37_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  return res.json({
    success: true,
    readOnly: true,
    sourceDbMutated: false,
    ...getQuarantineDispositionSummary(db),
  });
});

router.post('/quarantine/records/:collection/:id/second-approve', requireAuth, requireRoles(...V37_ADMIN_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  let exec = null;
  try {
    exec = resolveOperationalPgExecutor();
  } catch {
    exec = null;
  }
  const out = await recordSecondPersonApproval(
    exec,
    schoolId,
    {
      collection: req.params.collection,
      recordId: req.params.id,
      approverName: String(req.body?.approverName || req.user?.fullName || '').trim(),
      approverRole: String(req.user?.role || 'Administrator'),
      approvalNote: String(req.body?.approvalNote || '').trim(),
    },
    db
  );
  if (!out.ok) {
    return res.status(out.status).json({ success: false, error: out.error });
  }
  return res.status(out.status).json({ success: true, sourceDbMutated: false, audit: out.audit });
});

router.post('/quarantine/records/:collection/:id/archive', requireAuth, requireRoles(...V37_ADMIN_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const out = executeReversibleQuarantineAction({
    collection: req.params.collection,
    recordId: req.params.id,
    action: 'ARCHIVE',
    actorName: String(req.body?.actorName || req.user?.fullName || '').trim(),
    reason: String(req.body?.reason || '').trim(),
    db,
  });
  if (!out.ok) {
    return res.status(out.status).json({ success: false, error: out.error });
  }
  return res.status(out.status).json({ success: true, sourceDbMutated: false, hardDeleted: false, entry: out.entry });
});

router.post('/quarantine/records/:collection/:id/rollback', requireAuth, requireRoles(...V37_ADMIN_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const out = executeReversibleQuarantineAction({
    collection: req.params.collection,
    recordId: req.params.id,
    action: 'ROLLBACK',
    actorName: String(req.body?.actorName || req.user?.fullName || '').trim(),
    reason: String(req.body?.reason || '').trim(),
    db,
  });
  if (!out.ok) {
    return res.status(out.status).json({ success: false, error: out.error });
  }
  return res.status(out.status).json({ success: true, sourceDbMutated: false, entry: out.entry });
});

// --- Workstream E: Email Provider Activation ---

router.get('/email/status', requireAuth, requireRoles(...V37_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    secretsExcluded: true,
    config: getEmailProviderConfig(),
    templates: EMAIL_TEMPLATES.map((t) => ({ key: t.key, label: t.label, subjectTemplate: t.subjectTemplate })),
  });
});

router.get('/email/queue', requireAuth, requireRoles(...V37_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    piiMasked: true,
    ...getEmailQueueSnapshot(50),
  });
});

router.get('/email/rate-limits', requireAuth, requireRoles(...V37_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    ...getEmailRateLimitStatus(),
    templateChecks: EMAIL_TEMPLATES.map((t) => ({
      key: t.key,
      label: t.label,
      ...validateEmailTemplate(t.key, {}),
    })),
  });
});

router.post('/email/test', requireAuth, requireRoles(...V37_ADMIN_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const to = String(req.body?.to || '').trim();
  const idempotencyKey = req.body?.idempotencyKey ? String(req.body.idempotencyKey).trim() : undefined;
  try {
    const out = await queueAndSendEmail({
      schoolId,
      to,
      templateKey: 'ADMIN_TEST',
      variables: { schoolName: String(db.schoolProfile?.name || 'SchoolSoul Staging') },
      idempotencyKey,
    });
    const statusCode = out.record.status === 'BLOCKED_UNCONFIGURED' ? 503 : out.ok ? 200 : 502;
    return res.status(statusCode).json({
      success: out.ok,
      deduplicated: out.deduplicated,
      record: out.record,
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Invalid email test request.' });
  }
});

// --- Workstream I: Defects & Blockers Register ---

router.get('/defects', requireAuth, requireRoles(...V37_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  const register = getV37DefectAndBlockerRegister();
  return res.json({
    success: true,
    count: register.length,
    register,
  });
});

export default router;
