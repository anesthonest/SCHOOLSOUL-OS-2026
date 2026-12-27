/**
 * SchoolSoul OS — V35.0 Operational Activation & Pilot Control API
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Admin-gated, zero-secret, zero-PII operational endpoints.
 * Never mutates data/schoolsoul_db.json and refuses protected/demo/test tenants on lifecycle writes.
 */

import crypto from 'crypto';
import { Router, type Response } from 'express';
import {
  requireAuth,
  requireRoles,
  resolveTenantSchoolId,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { readServerDB } from '../db/store';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import {
  V350_CHECKLIST_META,
  V350_VERSION,
  applyPilotLifecycleTransition,
  buildOperationalMonitoringSnapshot,
  buildProvidersMaturityMatrix,
  buildSecurityReadinessReport,
  type OperationalIncidentRecord,
  type PilotLifecycleAction,
  type PilotLifecycleRecord,
} from '../services/v350OperationalService';

const router = Router();

const OPS_ADMIN_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'ICT Administrator',
  'Super Administrator',
];

const sessionPilotLifecycle: PilotLifecycleRecord[] = [];
const sessionIncidents: OperationalIncidentRecord[] = [];

router.get('/security-readiness', requireAuth, requireRoles(...OPS_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    readOnly: true,
    sourceMutated: false,
    ...buildSecurityReadinessReport(),
  });
});

router.get('/providers-maturity', requireAuth, requireRoles(...OPS_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    version: V350_VERSION,
    readOnly: true,
    secretsExcluded: true,
    providers: buildProvidersMaturityMatrix(),
  });
});

router.get('/acceptance-46', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    version: V350_VERSION,
    totalItems: V350_CHECKLIST_META.length,
    note: 'Preserved V32.0/V34.0 46-item checklist. All items remain NOT_TESTED until executed by real humans.',
    items: V350_CHECKLIST_META.map((item) => ({
      ...item,
      status: 'NOT_TESTED',
      actualResult: '',
      evidence: '',
      tester: '',
      date: '',
      signOff: '',
    })),
  });
});

router.get('/monitoring', requireAuth, requireRoles(...OPS_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const pgActive = Boolean(resolveOperationalPgExecutor());
  return res.json({
    success: true,
    readOnly: true,
    sourceMutated: false,
    ...buildOperationalMonitoringSnapshot(db, pgActive, sessionIncidents),
  });
});

router.get('/pilot-tenants', requireAuth, requireRoles(...OPS_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    version: V350_VERSION,
    pricingModel: '30_DAY_FREE_TRIAL_STUDENT_COUNT',
    records: sessionPilotLifecycle,
  });
});

router.post('/pilot-tenants/:schoolId/lifecycle', requireAuth, requireRoles(...OPS_ADMIN_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  const schoolId = String(req.params.schoolId || '').trim();
  const action = String(req.body?.action || '').trim().toUpperCase() as PilotLifecycleAction;
  const reason = String(req.body?.reason || '').trim();
  const exec = resolveOperationalPgExecutor();

  const out = await applyPilotLifecycleTransition(exec, sessionPilotLifecycle, {
    schoolId,
    action,
    reason,
    actorId: req.user?.id || 'unknown',
    actorRole: req.user?.role || 'Unknown',
  });
  if (!out.ok) {
    return res.status(out.status).json({ success: false, error: out.error });
  }
  return res.status(200).json({
    success: true,
    storage: exec ? 'POSTGRES_RELATIONAL' : 'SESSION_PILOT_CONTROL',
    record: out.record,
  });
});

router.post('/incidents', requireAuth, requireRoles(...OPS_ADMIN_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const severity = String(req.body?.severity || 'SEV-3').toUpperCase();
  const category = String(req.body?.category || 'OTHER').toUpperCase();
  const summary = String(req.body?.summary || '').trim().slice(0, 500);
  if (!summary) {
    return res.status(400).json({ success: false, error: 'Incident summary is required.' });
  }
  const allowedSev = new Set(['SEV-1', 'SEV-2', 'SEV-3']);
  const allowedCat = new Set(['SECURITY', 'DATABASE', 'BACKUP', 'SYNC', 'PAYMENT', 'QR_ABUSE', 'OTHER']);
  const record: OperationalIncidentRecord = {
    id: `inc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    severity: (allowedSev.has(severity) ? severity : 'SEV-3') as OperationalIncidentRecord['severity'],
    category: (allowedCat.has(category) ? category : 'OTHER') as OperationalIncidentRecord['category'],
    summary,
    status: 'OPEN',
    reportedBy: req.user?.id || 'unknown',
    createdAt: new Date().toISOString(),
  };
  sessionIncidents.unshift(record);
  return res.status(201).json({ success: true, record });
});

export default router;
