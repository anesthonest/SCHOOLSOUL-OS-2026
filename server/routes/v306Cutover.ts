/**
 * SchoolSoul OS — V30.6 Complete Migration Inventory, Registry & Cutover Gate Router
 * Mounted at /api/v306 — strictly authenticated and admin-gated.
 */

import { Router, type Response } from 'express';
import { requireAuth, requireRoles, type AuthenticatedRequest } from '../middleware/authMiddleware';
import {
  AUTHORITATIVE_MIGRATION_REGISTRY,
  V306_EXPECTED_TABLES,
  V306_EXPECTED_FORCE_RLS,
  V306_RELATIONAL_VERSION,
} from '../db/relational/v306MigrationRegistry';
import {
  evaluateV306CutoverGate,
  setCutoverApproval,
} from '../db/relational/v306CutoverGate';
import { auditRouteStorageCoverage } from '../db/relational/v304MigrationTooling';
import { V306_ALL_REPOSITORIES } from '../db/relational/v306Repositories';

const router = Router();
const ADMIN_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'ICT Administrator',
  'Super Administrator',
];

router.get('/migrations/registry', requireAuth, requireRoles(...ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  res.json({
    success: true,
    targetRelationalVersion: V306_RELATIONAL_VERSION,
    legacyJsonMarker: '2026.9.0',
    expectedTables: V306_EXPECTED_TABLES,
    expectedForceRls: V306_EXPECTED_FORCE_RLS,
    totalMigrations: AUTHORITATIVE_MIGRATION_REGISTRY.length,
    migrations: AUTHORITATIVE_MIGRATION_REGISTRY,
  });
});

router.get('/routes/inventory', requireAuth, requireRoles(...ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  const audit = auditRouteStorageCoverage();
  res.json({
    success: true,
    repositoriesAvailable: V306_ALL_REPOSITORIES,
    ...audit,
  });
});

router.get('/cutover/status', requireAuth, requireRoles(...ADMIN_ROLES), async (_req: AuthenticatedRequest, res: Response) => {
  const report = await evaluateV306CutoverGate();
  res.json({ success: true, ...report });
});

router.post('/cutover/approve', requireAuth, requireRoles('Super Administrator', 'School Owner', 'Administrator'), async (req: AuthenticatedRequest, res: Response) => {
  const note = String(req.body?.note || '').trim();
  const report = await evaluateV306CutoverGate();
  if (report.status !== 'READY_FOR_APPROVED_CUTOVER' && report.status !== 'OPERATIONAL') {
    return res.status(409).json({
      success: false,
      code: 'CUTOVER_GATE_NOT_READY',
      status: report.status,
      error: `Cannot approve cutover while gate status is ${report.status}. All prerequisite checks must PASS first.`,
    });
  }
  const approvedBy = String(req.user?.username || req.user?.id || 'authorized-admin');
  const approval = setCutoverApproval({ approvedBy, note: note || 'Explicit administrative cutover approval recorded.' });
  return res.json({
    success: true,
    approval,
    status: 'READY_FOR_APPROVED_CUTOVER',
    note: 'Approval recorded. Cutover never activates automatically; operator must set STORAGE_ENGINE=postgres during controlled window.',
  });
});

export default router;
