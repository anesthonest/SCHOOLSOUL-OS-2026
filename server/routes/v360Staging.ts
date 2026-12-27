/**
 * SchoolSoul OS — V36.0 Staging Deployment, Quarantine, Pilot Onboarding & 6-State Acceptance API
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Strictly authenticated, admin-gated, zero-secret, zero-PII endpoints.
 * Never mutates data/schoolsoul_db.json and separates local dev, staging, and production status.
 */

import { Router, type Response } from 'express';
import {
  requireAuth,
  requireRoles,
  resolveTenantSchoolId,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { readServerDB } from '../db/store';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { V350_CHECKLIST_META } from '../services/v350OperationalService';
import {
  V360_PILOT_ONBOARDING_STEPS,
  V360_VERSION,
  buildLegacyQuarantineManifest,
  buildMinimumPilotProviderMatrix,
  evaluateV36ReleaseGate,
  recordAcceptanceExecution,
  type AcceptanceExecutionRecord,
} from '../services/v360StagingService';

const router = Router();

const STAGING_ADMIN_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'ICT Administrator',
  'Super Administrator',
];

const sessionAcceptanceExecutions: AcceptanceExecutionRecord[] = [];

router.get('/gate-status', requireAuth, requireRoles(...STAGING_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const pgActive = Boolean(resolveOperationalPgExecutor());
  return res.json({
    success: true,
    readOnly: true,
    sourceMutated: false,
    ...evaluateV36ReleaseGate(db, pgActive),
  });
});

router.get('/quarantine-manifest', requireAuth, requireRoles(...STAGING_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  return res.json({
    success: true,
    readOnly: true,
    sourceMutated: false,
    ...buildLegacyQuarantineManifest(db),
  });
});

router.get('/pilot-onboarding/steps', requireAuth, requireRoles(...STAGING_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    version: V360_VERSION,
    pilotSchoolAuthorized: false,
    steps: V360_PILOT_ONBOARDING_STEPS.map((s) => ({
      ...s,
      status: 'PENDING_AUTHORIZATION',
    })),
  });
});

router.get('/provider-minimum-matrix', requireAuth, requireRoles(...STAGING_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    readOnly: true,
    secretsExcluded: true,
    ...buildMinimumPilotProviderMatrix(),
  });
});

router.get('/acceptance-execution', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
  const counts = {
    NOT_TESTED: 0,
    IN_PROGRESS: 0,
    BLOCKED: 0,
    PASSED: 0,
    FAILED: 0,
    SIGNED_OFF: 0,
  };
  const latestByScenario = new Map<string, AcceptanceExecutionRecord>();
  for (const r of sessionAcceptanceExecutions) {
    if (!latestByScenario.has(r.scenarioId)) latestByScenario.set(r.scenarioId, r);
  }
  const items = V350_CHECKLIST_META.map((meta) => {
    const rec = latestByScenario.get(meta.id);
    const state = rec?.state || 'NOT_TESTED';
    counts[state]++;
    return {
      ...meta,
      state,
      testerName: rec?.testerName || '',
      testerRole: rec?.testerRole || '',
      deviceUsed: rec?.deviceUsed || '',
      browserUsed: rec?.browserUsed || '',
      actualResult: rec?.actualResult || '',
      evidenceRef: rec?.evidenceRef || '',
      defectNotes: rec?.defectNotes || '',
      signedOffAt: rec?.signedOffAt || null,
    };
  });
  return res.json({
    success: true,
    version: V360_VERSION,
    totalItems: items.length,
    counts,
    items,
  });
});

router.post('/acceptance-execution/record', requireAuth, requireRoles(...STAGING_ADMIN_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const exec = resolveOperationalPgExecutor();
  const out = await recordAcceptanceExecution(exec, sessionAcceptanceExecutions, schoolId, {
    scenarioId: String(req.body?.scenarioId || '').trim(),
    state: String(req.body?.state || '').trim().toUpperCase() as any,
    testerName: req.body?.testerName,
    testerRole: req.body?.testerRole,
    deviceUsed: req.body?.deviceUsed,
    browserUsed: req.body?.browserUsed,
    actualResult: req.body?.actualResult,
    evidenceRef: req.body?.evidenceRef,
    defectNotes: req.body?.defectNotes,
    isAutomated: Boolean(req.body?.isAutomated),
  });
  if (!out.ok) {
    return res.status(out.status).json({ success: false, error: out.error });
  }
  return res.status(out.status).json({
    success: true,
    storage: exec ? 'POSTGRES_RELATIONAL' : 'SESSION_EXECUTION_STORE',
    record: out.record,
  });
});

export default router;
