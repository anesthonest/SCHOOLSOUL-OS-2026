/**
 * SchoolSoul OS — V40.0 Staging Readiness, Human Acceptance & Pilot Onboarding API
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Strictly authenticated, administrator-gated, zero-secret, zero-PII routes.
 * Never mutates data/schoolsoul_db.json.
 */

import { Router, type Response } from 'express';
import {
  requireAuth,
  requireRoles,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { readServerDB } from '../db/store';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import {
  buildV40OperationalReadinessMatrix,
  getV40AcceptanceSummary,
  getV40OnboardingSummary,
  getV40ProviderReadinessRegister,
  recordV40AcceptanceResult,
  runV41LiveVerificationChecks,
  updateV40OnboardingStep,
} from '../services/v400ReadinessService';

const router = Router();

const V40_ADMIN_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'ICT Administrator',
  'Super Administrator',
];

router.get('/readiness-matrix', requireAuth, requireRoles(...V40_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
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
    ...buildV40OperationalReadinessMatrix(db, pgActive),
  });
});

router.post('/run-live-checks', requireAuth, requireRoles(...V40_ADMIN_ROLES), async (_req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const snapshot = await runV41LiveVerificationChecks(db);
  return res.json({
    success: true,
    secretsExcluded: true,
    piiExcluded: true,
    sourceMutated: false,
    snapshot,
  });
});

router.get('/provider-register', requireAuth, requireRoles(...V40_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    secretsExcluded: true,
    ...getV40ProviderReadinessRegister(),
  });
});

router.get('/acceptance', requireAuth, requireRoles(...V40_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    ...getV40AcceptanceSummary(),
  });
});

router.post('/acceptance/record', requireAuth, requireRoles(...V40_ADMIN_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const out = recordV40AcceptanceResult({
    scenarioId: String(req.body?.scenarioId || '').trim(),
    decision: String(req.body?.decision || '').trim().toUpperCase() as any,
    environment: req.body?.environment,
    deviceUsed: req.body?.deviceUsed,
    isPhysicalDevice: Boolean(req.body?.isPhysicalDevice),
    isBrowserEmulation: Boolean(req.body?.isBrowserEmulation),
    testerName: req.body?.testerName || req.user?.fullName || '',
    observedResult: req.body?.observedResult,
    evidenceRef: req.body?.evidenceRef,
    defectsIdentified: req.body?.defectsIdentified,
    retestOutcome: req.body?.retestOutcome,
    authorizedSignoff: req.body?.authorizedSignoff,
    isAutomated: Boolean(req.body?.isAutomated),
  });
  if (!out.ok) {
    return res.status(out.status).json({ success: false, error: out.error });
  }
  return res.status(out.status).json({ success: true, entry: out.entry });
});

router.get('/pilot-onboarding', requireAuth, requireRoles(...V40_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    ...getV40OnboardingSummary(),
  });
});

router.post('/pilot-onboarding/:step', requireAuth, requireRoles(...V40_ADMIN_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const out = updateV40OnboardingStep({
    step: Number(req.params.step),
    tenantId: String(req.body?.tenantId || '').trim(),
    status: String(req.body?.status || '').trim().toUpperCase() as any,
    responsiblePerson: String(req.body?.responsiblePerson || '').trim(),
    evidenceRef: String(req.body?.evidenceRef || '').trim(),
    blockingConditions: req.body?.blockingConditions,
    actor: String(req.user?.fullName || req.user?.username || 'Administrator'),
    approvedBy: req.body?.approvedBy,
  });
  if (!out.ok) {
    return res.status(out.status).json({ success: false, error: out.error });
  }
  return res.status(out.status).json({ success: true, record: out.record });
});

export default router;
