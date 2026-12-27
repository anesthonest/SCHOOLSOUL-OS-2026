/**
 * SchoolSoul OS — V34.0 Controlled Pilot Execution & Final Deployment Gate API
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Strictly authenticated, admin-gated, read-only, zero-PII, zero-secret endpoints.
 * Never mutates data/schoolsoul_db.json and never fabricates external readiness.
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
  V340_GATE_VERSION,
  classifyAllIdentityFindings,
  evaluateControlledPilotGate,
  evaluateProvidersStatus,
  validatePilotTenantCandidate,
} from '../services/v340PilotGateService';

const router = Router();

const GATE_ADMIN_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'ICT Administrator',
  'Super Administrator',
];

router.get('/gate-status', requireAuth, requireRoles(...GATE_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const activePgExecutorConnected = Boolean(resolveOperationalPgExecutor());
  return res.json({
    success: true,
    readOnly: true,
    sourceMutated: false,
    activePgExecutorConnected,
    ...evaluateControlledPilotGate(db),
  });
});

router.get('/identity-classification', requireAuth, requireRoles(...GATE_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  return res.json({
    success: true,
    readOnly: true,
    sourceMutated: false,
    ...classifyAllIdentityFindings(db),
  });
});

router.get('/providers-status', requireAuth, requireRoles(...GATE_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    version: V340_GATE_VERSION,
    readOnly: true,
    secretsExcluded: true,
    providers: evaluateProvidersStatus(),
  });
});

router.post('/pilot-tenant/validate', requireAuth, requireRoles(...GATE_ADMIN_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const schoolId = String(req.body?.schoolId || '').trim();
  const check = validatePilotTenantCandidate(schoolId);
  return res.status(check.allowed ? 200 : 400).json({
    success: check.allowed,
    version: V340_GATE_VERSION,
    schoolId,
    ...check,
  });
});

export default router;
