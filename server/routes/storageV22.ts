/**
 * SchoolSoul OS — V22.0 Storage Engine & Relational Inventory API
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Admin / ICT Officer RBAC restricted. Reports active storage engine honestly
 * with zero credential or connection string leakage.
 */

import { Router, type Response } from 'express';
import {
  requireAuth,
  requireRoles,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { getPostgresPool } from '../db/postgresStore';
import {
  ALL_V24_TENANT_SCOPED_TABLES,
  TENANT_SCOPED_TABLES,
  V22_RELATIONAL_VERSION,
  V24_TENANT_SCOPED_TABLES,
} from '../db/relational/schema.sql';
import {
  getStorageControlConfig,
  resolveStorageDecision,
} from '../db/relational/storageEngine';
import {
  V24_MIGRATED_ROUTE_MODULES,
  evaluateV23CutoverReadiness,
  evaluateV24Status,
} from '../db/relational/operationalAdapter';

const router = Router();

const ALLOWED_STORAGE_ROLES = [
  'Administrator',
  'Admin',
  'Super Admin',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'Principal',
  'Vice Chancellor',
  'ICT Officer',
  'ICT Administrator',
];

router.get(
  '/status',
  requireAuth,
  requireRoles(...ALLOWED_STORAGE_ROLES),
  async (_req: AuthenticatedRequest, res: Response) => {

  const config = getStorageControlConfig();
  const decision = resolveStorageDecision(config);

  let postgresConnected = false;
  let postgresProbeError: string | null = null;

  if (config.hasPostgresUrl) {
    try {
      const pool = getPostgresPool();
      if (pool) {
        const probe = await pool.query('SELECT 1 AS ok');
        postgresConnected = Boolean(probe.rows?.[0]?.ok);
      } else {
        postgresProbeError = 'PostgreSQL pool not initialized.';
      }
    } catch {
      postgresProbeError = 'PostgreSQL health probe failed.';
    }
  }

  res.json({
    schemaVersion: V22_RELATIONAL_VERSION,
    requestedMode: config.requestedMode,
    activeEngine: postgresConnected ? 'POSTGRES_RELATIONAL' : decision.activeEngine,
    allowJsonFallback: decision.allowJsonFallback,
    failClosedOnPgError: config.failClosedOnPgError,
    postgresConfigured: config.hasPostgresUrl,
    postgresConnected,
    postgresProbeError,
    reason: decision.reason,
    relationalTablesDefined: TENANT_SCOPED_TABLES.length + 4,
    tenantScopedRlsTables: TENANT_SCOPED_TABLES.length,
    liveSettlementEnabled: false,
    checkedAt: new Date().toISOString(),
  });
});

router.get(
  '/inventory',
  requireAuth,
  requireRoles(...ALLOWED_STORAGE_ROLES),
  async (_req: AuthenticatedRequest, res: Response) => {

  res.json({
    schemaVersion: V22_RELATIONAL_VERSION,
    globalTables: [
      'ss_schema_migrations',
      'ss_institutions',
      'ss_roles',
      'ss_storage_backups',
    ],
    tenantScopedRlsTables: [...TENANT_SCOPED_TABLES],
    databaseConstraints: [
      'FOREIGN KEY referential integrity across institution, student, guardian, attendance, marks, and payment graphs',
      'UNIQUE (school_id, admission_number) on ss_students',
      'UNIQUE (school_id, username) on ss_users',
      'UNIQUE (school_id, student_id, attendance_date, session) on ss_student_attendance',
      'Partial UNIQUE (school_id, idempotency_key) and (school_id, transaction_reference) on ss_payment_records',
      'CHECK (approved_by_user_id IS NULL OR approved_by_user_id <> created_by_user_id) Segregation of Duties on ss_school_regulations',
      'Trigger trg_ss_immutable_payments blocking DELETE or financial field mutation on Completed/Reversed payments',
      'CHECK (approved_by_user_id IS NULL OR approved_by_user_id <> requested_by_user_id) on ss_approval_requests',
      'FORCE ROW LEVEL SECURITY using app.current_school_id across all tenant-scoped tables',
    ],
  });
});

router.get(
  '/v23-status',
  requireAuth,
  requireRoles(...ALLOWED_STORAGE_ROLES),
  async (_req: AuthenticatedRequest, res: Response) => {
    const report = await evaluateV23CutoverReadiness();
    res.json(report);
  }
);

router.get(
  '/v24-status',
  requireAuth,
  requireRoles(...ALLOWED_STORAGE_ROLES),
  async (_req: AuthenticatedRequest, res: Response) => {
    const report = await evaluateV24Status();
    res.json(report);
  }
);

router.get(
  '/v24-setup-summary',
  requireAuth,
  requireRoles(...ALLOWED_STORAGE_ROLES),
  async (_req: AuthenticatedRequest, res: Response) => {
    const report = await evaluateV24Status();
    res.json({
      schemaVersion: report.schemaVersion,
      previousSchemaVersion: report.previousSchemaVersion,
      configuredMode: report.configuredMode,
      actualStorageStatus: report.actualStorageStatus,
      managedPostgresUrlConfigured: report.managedPostgresUrlConfigured,
      postgresConnected: report.postgresConnected,
      totalRelationalTables: ALL_V24_TENANT_SCOPED_TABLES.length + 5,
      tenantScopedRlsTables: ALL_V24_TENANT_SCOPED_TABLES.length,
      v24Tables: ['ss_institution_registrations', ...V24_TENANT_SCOPED_TABLES],
      v24MigratedModulesCount: V24_MIGRATED_ROUTE_MODULES.length,
      v24MigratedModules: V24_MIGRATED_ROUTE_MODULES.map((m) => ({
        routeFile: m.routeFile,
        mountPath: m.mountPath,
        endpointsCount: m.endpointsWired.length,
      })),
      cutoverPermitted: report.cutoverPermitted,
      liveSettlementEnabled: false,
      secretsExposed: false,
      checkedAt: new Date().toISOString(),
    });
  }
);

router.get(
  '/cutover-gate',
  requireAuth,
  requireRoles(...ALLOWED_STORAGE_ROLES),
  async (_req: AuthenticatedRequest, res: Response) => {
    const report = await evaluateV23CutoverReadiness();
    res.json({
      schemaVersion: report.schemaVersion,
      actualStorageStatus: report.actualStorageStatus,
      cutoverPermitted: report.cutoverPermitted,
      gatesPassed: report.cutoverGates.filter((g) => g.passed).length,
      gatesTotal: report.cutoverGates.length,
      cutoverGates: report.cutoverGates,
      unmigratedRouteFileCount: report.unmigratedRouteFileCount,
      auditBaseline: report.auditBaseline,
      liveSettlementEnabled: report.liveSettlementEnabled,
    });
  }
);

export default router;
