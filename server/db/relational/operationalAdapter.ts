/**
 * SchoolSoul OS — V23.0 Operational Storage Adapter & Cutover Readiness Gate
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Central runtime boundary preventing unsafe dual-writes or silent JSON fallback:
 * - When an operational PostgreSQL executor is active (managed pg.Pool or test PGlite),
 *   migrated routes read/write exclusively through PostgreSQL repositories with RLS.
 * - When STORAGE_ENGINE=postgres is configured and PostgreSQL is unavailable,
 *   operations FAIL CLOSED with an explicit error (never silently write JSON).
 * - Reports honest runtime status based strictly on measured configuration & evidence.
 */

import { getPostgresPool } from '../postgresStore';
import {
  ALL_V24_TENANT_SCOPED_TABLES,
  TENANT_SCOPED_TABLES,
  V23_ADDITIVE_DDL_SQL,
  V23_RELATIONAL_VERSION,
  V24_ADDITIVE_DDL_SQL,
  V24_RELATIONAL_VERSION,
  V24_TENANT_SCOPED_TABLES,
  V25_ADDITIVE_DDL_SQL,
  V25_RELATIONAL_VERSION,
  V25_TENANT_SCOPED_TABLES,
  ALL_V25_TENANT_SCOPED_TABLES,
  V26_ADDITIVE_DDL_SQL,
  V26_RELATIONAL_VERSION,
  V26_TENANT_SCOPED_TABLES,
  ALL_V26_TENANT_SCOPED_TABLES,
  V27_ADDITIVE_DDL_SQL,
  V27_RELATIONAL_VERSION,
  V27_TENANT_SCOPED_TABLES,
  ALL_V27_TENANT_SCOPED_TABLES,
  buildRlsPoliciesSql,
} from './schema.sql';
import {
  type SqlExecutor,
  createPgPoolExecutor,
  getStorageControlConfig,
  initializeRelationalSchema,
  resolveStorageDecision,
} from './storageEngine';

export type ActualStorageStatus =
  | 'JSON_OPERATIONAL_STORAGE'
  | 'HYBRID_TRANSITION'
  | 'POSTGRES_OPERATIONAL_STORAGE'
  | 'POSTGRES_PRODUCTION_VERIFIED';

export interface MigratedRouteModuleInfo {
  batch: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  routeFile: string;
  mountPath: string;
  repository: string;
  endpointsWired: string[];
}

export const V23_MIGRATED_ROUTE_MODULES: MigratedRouteModuleInfo[] = [
  {
    batch: 'A',
    routeFile: 'server/routes/roles.ts',
    mountPath: '/api/roles',
    repository: 'identityRepo',
    endpointsWired: ['GET /api/roles', 'POST /api/roles', 'PUT /api/roles/:id'],
  },
  {
    batch: 'A',
    routeFile: 'server/routes/settings.ts',
    mountPath: '/api/settings',
    repository: 'systemRepo',
    endpointsWired: ['GET /api/settings', 'PUT /api/settings'],
  },
  {
    batch: 'B',
    routeFile: 'server/routes/admissions.ts',
    mountPath: '/api/admissions',
    repository: 'operationsRepo + academicRepo + identityRepo',
    endpointsWired: ['GET /api/admissions', 'GET /api/admissions/:id', 'POST /api/admissions'],
  },
  {
    batch: 'D',
    routeFile: 'server/routes/regulations.ts',
    mountPath: '/api/regulations',
    repository: 'operationsRepo',
    endpointsWired: ['GET /api/regulations'],
  },
  {
    batch: 'F',
    routeFile: 'server/routes/audit.ts',
    mountPath: '/api/audit',
    repository: 'systemRepo',
    endpointsWired: ['GET /api/audit (tenant-scoped)', 'POST /api/audit (tenant-scoped)'],
  },
  {
    batch: 'F',
    routeFile: 'server/routes/storageV22.ts',
    mountPath: '/api/v22/storage',
    repository: 'operationalAdapter',
    endpointsWired: [
      'GET /api/v22/storage/status',
      'GET /api/v22/storage/inventory',
      'GET /api/v22/storage/v23-status',
      'GET /api/v22/storage/cutover-gate',
    ],
  },
];

export const V24_MIGRATED_ROUTE_MODULES: MigratedRouteModuleInfo[] = [
  {
    batch: 'A',
    routeFile: 'server/middleware/authMiddleware.ts',
    mountPath: 'requireAuth',
    repository: 'v24Repo',
    endpointsWired: ['session jti revocation check', 'password_changed_at invalidation', 'status & membership enforcement'],
  },
  {
    batch: 'A',
    routeFile: 'server/routes/auth.ts',
    mountPath: '/api/auth',
    repository: 'v24Repo',
    endpointsWired: [
      'POST /api/auth/login',
      'POST /api/auth/logout',
      'POST /api/auth/refresh-token',
      'POST /api/auth/change-password',
      'POST /api/auth/reset-password',
      'POST /api/auth/register-request',
      'GET /api/auth/check-status/:identifier',
      'POST /api/auth/recovery/request',
      'POST /api/auth/recovery/verify-otp',
      'POST /api/auth/recovery/complete-reset',
      'GET /api/auth/recovery/requests',
    ],
  },
  {
    batch: 'A',
    routeFile: 'server/routes/users.ts',
    mountPath: '/api/users',
    repository: 'v24Repo',
    endpointsWired: [
      'GET /api/users',
      'POST /api/users',
      'PUT /api/users/:id',
      'PUT /api/users/:id/status',
      'GET /api/users/approval-requests',
      'POST /api/users/approval-requests/:id/approve',
      'POST /api/users/approval-requests/:id/reject',
      'POST /api/users/approval-requests/:id/suspend',
      'POST /api/users/approval-requests/:id/revoke',
    ],
  },
  {
    batch: 'A',
    routeFile: 'server/routes/school.ts',
    mountPath: '/api/school',
    repository: 'v24Repo',
    endpointsWired: [
      'GET /api/school/profile',
      'PUT /api/school/profile',
      'GET /api/school/check-duplicates',
      'GET /api/school/memberships',
      'GET /api/school/headteacher-history',
    ],
  },
  {
    batch: 'A',
    routeFile: 'server/routes/onboardingV17.ts',
    mountPath: '/api/onboarding',
    repository: 'v24Repo',
    endpointsWired: [
      'POST /api/onboarding/register',
      'POST /api/onboarding/verify',
      'POST /api/onboarding/provision',
      'GET /api/onboarding/status/:reference',
    ],
  },
  {
    batch: 'A',
    routeFile: 'server/routes/sectorRules.ts',
    mountPath: '/api/sector',
    repository: 'v24Repo + systemRepo',
    endpointsWired: ['GET /api/sector/config', 'PUT /api/sector/config'],
  },
];

// Measured baseline from Phase 1 automated static audit (excludes tests/).
export const V23_AUDIT_BASELINE = {
  filesWithJsonAccess: 61,
  readServerDbCalls: 519,
  writeServerDbCalls: 354,
  totalJsonCallSites: 873,
  directJsonFileReferences: 4,
};

let injectedExecutor: SqlExecutor | null = null;
let injectedExecutorLabel: string | null = null;

/**
 * Registers an active PostgreSQL executor for operational routes (e.g., managed pg.Pool
 * or an isolated local PGlite instance during V23 integration tests).
 */
export function setOperationalPgExecutor(exec: SqlExecutor | null, label?: string): void {
  injectedExecutor = exec;
  injectedExecutorLabel = exec ? label || 'CUSTOM_POSTGRES_EXECUTOR' : null;
}

export function hasInjectedPgExecutor(): boolean {
  return injectedExecutor !== null;
}

/**
 * Ensures all V22 + V23 tables, trigger, and RLS policies exist on the given executor.
 */
export async function initializeV23RelationalSchema(exec: SqlExecutor): Promise<{
  version: string;
  totalTables: number;
  tenantScopedRlsTables: number;
}> {
  await initializeRelationalSchema(exec);
  await exec.query('BEGIN');
  try {
    await exec.query(V23_ADDITIVE_DDL_SQL);
    // Re-apply RLS across all 42 tenant-scoped tables including V23 tables
    await exec.query(buildRlsPoliciesSql(TENANT_SCOPED_TABLES));
    await exec.query(
      `INSERT INTO ss_schema_migrations (version, description)
       VALUES ($1, $2)
       ON CONFLICT (version) DO NOTHING`,
      [
        V23_RELATIONAL_VERSION,
        'V23.0 operational repositories schema extension (notices, notifications, payment allocations, discipline, system config, SoD approvals)',
      ]
    );
    await exec.query('COMMIT');
  } catch (err) {
    await exec.query('ROLLBACK');
    throw err;
  }
  return {
    version: V23_RELATIONAL_VERSION,
    totalTables: TENANT_SCOPED_TABLES.length + 4,
    tenantScopedRlsTables: TENANT_SCOPED_TABLES.length,
  };
}

/**
 * Ensures all V22 + V23 + V24 tables, additive columns, triggers, and FORCE RLS policies exist.
 */
export async function initializeV24RelationalSchema(exec: SqlExecutor): Promise<{
  version: string;
  totalTables: number;
  globalTables: number;
  tenantScopedRlsTables: number;
  v24TablesAdded: number;
}> {
  await initializeV23RelationalSchema(exec);
  await exec.query('BEGIN');
  try {
    await exec.query(V24_ADDITIVE_DDL_SQL);
    await exec.query(buildRlsPoliciesSql(ALL_V24_TENANT_SCOPED_TABLES));
    await exec.query(
      `INSERT INTO ss_schema_migrations (version, description)
       VALUES ($1, $2)
       ON CONFLICT (version) DO NOTHING`,
      [
        V24_RELATIONAL_VERSION,
        'V24.0 identity, institution & access management schema extension (memberships, sessions, auth events, account requests, recovery, onboarding registrations, verifications, headteacher history, calendar events)',
      ]
    );
    await exec.query('COMMIT');
  } catch (err) {
    await exec.query('ROLLBACK');
    throw err;
  }
  return {
    version: V24_RELATIONAL_VERSION,
    globalTables: 5,
    totalTables: ALL_V24_TENANT_SCOPED_TABLES.length + 5,
    tenantScopedRlsTables: ALL_V24_TENANT_SCOPED_TABLES.length,
    v24TablesAdded: V24_TENANT_SCOPED_TABLES.length + 1,
  };
}

export async function evaluateV24Status() {
  const v23 = await evaluateV23CutoverReadiness();
  return {
    schemaVersion: V24_RELATIONAL_VERSION,
    previousSchemaVersion: V23_RELATIONAL_VERSION,
    configuredMode: v23.configuredMode,
    actualStorageStatus: v23.actualStorageStatus,
    executorSource: v23.executorSource,
    managedPostgresUrlConfigured: v23.managedPostgresUrlConfigured,
    postgresConnected: v23.postgresConnected,
    failClosedEnforced: v23.failClosedEnforced,
    totalRelationalTables: ALL_V24_TENANT_SCOPED_TABLES.length + 5,
    globalTables: 5,
    tenantScopedRlsTables: ALL_V24_TENANT_SCOPED_TABLES.length,
    v24NewTables: V24_TENANT_SCOPED_TABLES.length + 1,
    v23MigratedRouteModulesCount: V23_MIGRATED_ROUTE_MODULES.length,
    v24MigratedRouteModules: V24_MIGRATED_ROUTE_MODULES,
    cutoverGatesPassed: v23.cutoverGates.filter((g) => g.passed).length,
    cutoverGatesTotal: v23.cutoverGates.length,
    cutoverPermitted: v23.cutoverPermitted,
    liveSettlementEnabled: false as const,
    evaluatedAt: new Date().toISOString(),
  };
}

export const V25_MIGRATED_ROUTE_MODULES: MigratedRouteModuleInfo[] = [
  {
    batch: 'B',
    routeFile: 'server/routes/admissions.ts',
    mountPath: '/api/admissions',
    repository: 'operationsRepo + v25StudentRepo',
    endpointsWired: ['GET /', 'GET /:id', 'POST /', 'PUT /:id', 'POST /:id/enroll (atomic)'],
  },
  {
    batch: 'B',
    routeFile: 'server/routes/students.ts',
    mountPath: '/api/students',
    repository: 'v25StudentRepo',
    endpointsWired: [
      'GET /',
      'GET /:id',
      'POST /',
      'PUT /:id',
      'PUT /:id/status',
      'POST /:id/class-transfer',
      'POST /promote',
      'POST /bulk-import',
      'GET /guardians',
      'POST /guardians',
      'POST /:id/digital-id',
      'POST /:id/qr-revoke',
      'POST /verify-qr',
    ],
  },
  {
    batch: 'D',
    routeFile: 'server/routes/attendance.ts',
    mountPath: '/api/attendance',
    repository: 'v25AttendanceRepo',
    endpointsWired: ['GET /students', 'POST /students (bulk + absence alert)', 'GET /summary'],
  },
  {
    batch: 'C',
    routeFile: 'server/routes/academics.ts',
    mountPath: '/api/academics',
    repository: 'timetableSolver + v25OpsRepo',
    endpointsWired: ['POST /timetable/generate', 'GET /timetable/conflicts', 'POST /timetable/approve', 'POST /nursery-competencies', 'POST /boarding/dormitories', 'POST /boarding/exeat', 'PUT /boarding/exeat/:id/review'],
  },
  {
    batch: 'F',
    routeFile: 'server/routes/v25Operations.ts',
    mountPath: '/api/v25',
    repository: 'v25OpsRepo + providerRegistry',
    endpointsWired: [
      'GET /status',
      'GET /providers/status',
      'GET /communications',
      'POST /communications/send',
      'POST /ussd/session',
      'GET /accounting/statements',
      'POST /accounting/journals',
      'GET /boarding/summary',
      'POST /boarding/attendance',
      'POST /boarding/house-points',
      'POST /boarding/pocket-money',
      'GET /primary/meals-transport',
      'POST /primary/meals-transport',
      'GET /export/:entity',
    ],
  },
];

export async function initializeV25RelationalSchema(exec: SqlExecutor): Promise<{
  version: string;
  globalTables: number;
  totalTables: number;
  tenantScopedRlsTables: number;
  v25TablesAdded: number;
}> {
  await initializeV24RelationalSchema(exec);
  await exec.query('BEGIN');
  try {
    await exec.query(V25_ADDITIVE_DDL_SQL);
    await exec.query(buildRlsPoliciesSql(ALL_V25_TENANT_SCOPED_TABLES));
    await exec.query(
      `INSERT INTO ss_schema_migrations (version, description)
       VALUES ($1, $2)
       ON CONFLICT (version) DO NOTHING`,
      [
        V25_RELATIONAL_VERSION,
        'V25.0 market-driven student administration & daily operations extension (docs, timeline, digital IDs, class logs, nursery, dorms, beds, exeats SoD, communications, balanced accounting ledger split)',
      ]
    );
    await exec.query('COMMIT');
  } catch (err) {
    await exec.query('ROLLBACK');
    throw err;
  }
  return {
    version: V25_RELATIONAL_VERSION,
    globalTables: 5,
    totalTables: ALL_V25_TENANT_SCOPED_TABLES.length + 5,
    tenantScopedRlsTables: ALL_V25_TENANT_SCOPED_TABLES.length,
    v25TablesAdded: V25_TENANT_SCOPED_TABLES.length,
  };
}

export async function evaluateV25Status() {
  const v24 = await evaluateV24Status();
  return {
    ...v24,
    schemaVersion: V25_RELATIONAL_VERSION,
    previousSchemaVersion: V24_RELATIONAL_VERSION,
    totalRelationalTables: ALL_V25_TENANT_SCOPED_TABLES.length + 5,
    tenantScopedRlsTables: ALL_V25_TENANT_SCOPED_TABLES.length,
    v25NewTables: V25_TENANT_SCOPED_TABLES.length,
    v25MigratedRouteModules: V25_MIGRATED_ROUTE_MODULES,
    totalDualModeModules: V23_MIGRATED_ROUTE_MODULES.length + V24_MIGRATED_ROUTE_MODULES.length + V25_MIGRATED_ROUTE_MODULES.length,
    evaluatedAt: new Date().toISOString(),
  };
}

export async function initializeV26RelationalSchema(exec: SqlExecutor): Promise<{
  version: string;
  globalTables: number;
  totalTables: number;
  tenantScopedRlsTables: number;
  v26TablesAdded: number;
}> {
  await initializeV25RelationalSchema(exec);
  await exec.query('BEGIN');
  try {
    await exec.query(V26_ADDITIVE_DDL_SQL);
    await exec.query(buildRlsPoliciesSql(ALL_V26_TENANT_SCOPED_TABLES));
    await exec.query(
      `INSERT INTO ss_schema_migrations (version, description)
       VALUES ($1, $2)
       ON CONFLICT (version) DO NOTHING`,
      [
        V26_RELATIONAL_VERSION,
        'V26.0 academic operations, examinations, grading scales, PLE readiness, official transcripts SoD, TVET assessments, timetable versioning, chart of accounts, financial periods, and bank reconciliation',
      ]
    );
    await exec.query('COMMIT');
  } catch (err) {
    await exec.query('ROLLBACK');
    throw err;
  }
  return {
    version: V26_RELATIONAL_VERSION,
    globalTables: 5,
    totalTables: ALL_V26_TENANT_SCOPED_TABLES.length + 5,
    tenantScopedRlsTables: ALL_V26_TENANT_SCOPED_TABLES.length,
    v26TablesAdded: V26_TENANT_SCOPED_TABLES.length,
  };
}

export async function evaluateV26Status() {
  const v25 = await evaluateV25Status();
  return {
    ...v25,
    schemaVersion: V26_RELATIONAL_VERSION,
    previousSchemaVersion: V25_RELATIONAL_VERSION,
    totalRelationalTables: ALL_V26_TENANT_SCOPED_TABLES.length + 5,
    tenantScopedRlsTables: ALL_V26_TENANT_SCOPED_TABLES.length,
    v26NewTables: V26_TENANT_SCOPED_TABLES.length,
    cutoverPermitted: false,
    evaluatedAt: new Date().toISOString(),
  };
}

export async function initializeV27RelationalSchema(exec: SqlExecutor): Promise<{
  version: string;
  globalTables: number;
  totalTables: number;
  tenantScopedRlsTables: number;
  v27TablesAdded: number;
}> {
  await initializeV26RelationalSchema(exec);
  await exec.query('BEGIN');
  try {
    await exec.query(V27_ADDITIVE_DDL_SQL);
    await exec.query(buildRlsPoliciesSql(ALL_V27_TENANT_SCOPED_TABLES));
    await exec.query(
      `INSERT INTO ss_schema_migrations (version, description)
       VALUES ($1, $2)
       ON CONFLICT (version) DO NOTHING`,
      [
        V27_RELATIONAL_VERSION,
        'V27.0 intelligence, early warning rules & alerts, learner interventions, forecast snapshots, AI metadata audit logs, human-confirmed action proposals, and automation rules/jobs queue',
      ]
    );
    await exec.query('COMMIT');
  } catch (err) {
    await exec.query('ROLLBACK');
    throw err;
  }
  return {
    version: V27_RELATIONAL_VERSION,
    globalTables: 5,
    totalTables: ALL_V27_TENANT_SCOPED_TABLES.length + 5,
    tenantScopedRlsTables: ALL_V27_TENANT_SCOPED_TABLES.length,
    v27TablesAdded: V27_TENANT_SCOPED_TABLES.length,
  };
}

export async function evaluateV27Status() {
  const v26 = await evaluateV26Status();
  return {
    ...v26,
    schemaVersion: V27_RELATIONAL_VERSION,
    previousSchemaVersion: V26_RELATIONAL_VERSION,
    totalRelationalTables: ALL_V27_TENANT_SCOPED_TABLES.length + 5,
    tenantScopedRlsTables: ALL_V27_TENANT_SCOPED_TABLES.length,
    v27NewTables: V27_TENANT_SCOPED_TABLES.length,
    cutoverPermitted: false,
    liveSettlementEnabled: false as const,
    evaluatedAt: new Date().toISOString(),
  };
}

/**
 * Returns the active PostgreSQL executor for a request.
 * - If STORAGE_ENGINE=json: returns null (explicit JSON mode).
 * - If an injected executor exists: returns it immediately.
 * - If DATABASE_URL is configured: returns pg.Pool executor (or throws if unavailable and fail-closed).
 * - If STORAGE_ENGINE=postgres and no executor/URL exists: THROWS (fail-closed — never silently falls back).
 */
export function resolveOperationalPgExecutor(): SqlExecutor | null {
  const cfg = getStorageControlConfig();
  if (cfg.requestedMode === 'json' && !injectedExecutor) {
    return null;
  }
  if (injectedExecutor) {
    return injectedExecutor;
  }
  if (cfg.hasPostgresUrl) {
    const pool = getPostgresPool();
    if (!pool) {
      if (cfg.failClosedOnPgError) {
        const err: any = new Error(
          'PostgreSQL is required but connection pool is unavailable. Refusing silent fallback to JSON.'
        );
        err.code = 'POSTGRES_REQUIRED_UNAVAILABLE';
        err.status = 503;
        throw err;
      }
      return null;
    }
    return createPgPoolExecutor();
  }
  if (cfg.requestedMode === 'postgres') {
    const err: any = new Error(
      'STORAGE_ENGINE=postgres requires DATABASE_URL. Refusing silent fallback to JSON.'
    );
    err.code = 'POSTGRES_REQUIRED_UNAVAILABLE';
    err.status = 503;
    throw err;
  }
  return null;
}

export interface V23CutoverGateReport {
  schemaVersion: string;
  configuredMode: string;
  actualStorageStatus: ActualStorageStatus;
  executorSource: string;
  managedPostgresUrlConfigured: boolean;
  postgresConnected: boolean;
  failClosedEnforced: boolean;
  migratedRouteModules: MigratedRouteModuleInfo[];
  unmigratedRouteFileCount: number;
  auditBaseline: typeof V23_AUDIT_BASELINE;
  cutoverGates: Array<{ id: string; name: string; passed: boolean; details: string }>;
  cutoverPermitted: boolean;
  liveSettlementEnabled: false;
  evaluatedAt: string;
}

export async function evaluateV23CutoverReadiness(options?: {
  reconciliationPassed?: boolean;
  tenantIsolationPassed?: boolean;
  financialIntegrityPassed?: boolean;
  backupRestorePassed?: boolean;
  multiInstanceVerified?: boolean;
  regressionPassed?: boolean;
  adminApproved?: boolean;
}): Promise<V23CutoverGateReport> {
  const cfg = getStorageControlConfig();
  const decision = resolveStorageDecision(cfg);

  let postgresConnected = false;
  let executorSource = 'NONE (JSON_FILE)';
  try {
    const exec = resolveOperationalPgExecutor();
    if (exec) {
      const probe = await exec.query<{ ok: number }>('SELECT 1 AS ok');
      postgresConnected = Boolean(probe.rows?.[0]?.ok);
      executorSource = injectedExecutorLabel || (cfg.hasPostgresUrl ? 'MANAGED_PG_POOL' : 'UNKNOWN');
    }
  } catch {
    postgresConnected = false;
    executorSource = 'POSTGRES_UNAVAILABLE_FAIL_CLOSED';
  }

  const migratedFilesCount = V23_MIGRATED_ROUTE_MODULES.length;
  const unmigratedRouteFileCount = Math.max(0, V23_AUDIT_BASELINE.filesWithJsonAccess - migratedFilesCount);
  const allCriticalRoutesMigrated = unmigratedRouteFileCount === 0;

  const cutoverGates = [
    {
      id: 'GATE-01',
      name: 'All critical operational routes migrated',
      passed: allCriticalRoutesMigrated,
      details: `${migratedFilesCount}/${V23_AUDIT_BASELINE.filesWithJsonAccess} files with JSON access wired to V23 repositories (${unmigratedRouteFileCount} remaining).`,
    },
    {
      id: 'GATE-02',
      name: 'No unresolved production JSON write dependencies',
      passed: V23_AUDIT_BASELINE.writeServerDbCalls === 0,
      details: `${V23_AUDIT_BASELINE.writeServerDbCalls} baseline writeServerDB call sites remain across unmigrated modules.`,
    },
    {
      id: 'GATE-03',
      name: 'Source-to-target data reconciliation verified',
      passed: Boolean(options?.reconciliationPassed),
      details: options?.reconciliationPassed
        ? 'Reconciliation verified with zero unexplained discrepancies.'
        : 'Run reconciliation report against target PostgreSQL database.',
    },
    {
      id: 'GATE-04',
      name: 'Tenant isolation & RLS verified',
      passed: Boolean(options?.tenantIsolationPassed),
      details: options?.tenantIsolationPassed
        ? 'Non-superuser FORCE RLS tenant isolation verified.'
        : 'Pending live target verification.',
    },
    {
      id: 'GATE-05',
      name: 'Financial integrity & immutability verified',
      passed: Boolean(options?.financialIntegrityPassed),
      details: options?.financialIntegrityPassed
        ? 'ACID payment, idempotency, reversal, and trigger checks verified.'
        : 'Pending live target verification.',
    },
    {
      id: 'GATE-06',
      name: 'Isolated backup & restore verified',
      passed: Boolean(options?.backupRestorePassed),
      details: options?.backupRestorePassed
        ? 'Snapshot export, SHA-256 verification, and restore verified.'
        : 'Pending live target verification.',
    },
    {
      id: 'GATE-07',
      name: 'Managed remote PostgreSQL URL configured & reachable',
      passed: cfg.hasPostgresUrl && postgresConnected,
      details: cfg.hasPostgresUrl
        ? postgresConnected
          ? 'Managed PostgreSQL reachable.'
          : 'DATABASE_URL configured but health probe failed.'
        : 'DATABASE_URL is not configured in this environment.',
    },
    {
      id: 'GATE-08',
      name: 'Multi-instance networked PostgreSQL contention verified',
      passed: Boolean(options?.multiInstanceVerified),
      details: options?.multiInstanceVerified
        ? 'Verified across multiple networked instances.'
        : 'Requires remote multi-instance PostgreSQL deployment.',
    },
    {
      id: 'GATE-09',
      name: 'Full regression suite passed',
      passed: Boolean(options?.regressionPassed),
      details: options?.regressionPassed ? 'V1–V23 regression passed.' : 'Pending full run confirmation.',
    },
    {
      id: 'GATE-10',
      name: 'Explicit administrator cutover approval',
      passed: Boolean(options?.adminApproved),
      details: options?.adminApproved ? 'Approved.' : 'Requires explicit admin sign-off before cutover.',
    },
  ];

  const cutoverPermitted = cutoverGates.every((g) => g.passed);

  let actualStorageStatus: ActualStorageStatus = 'JSON_OPERATIONAL_STORAGE';
  if (cutoverPermitted && cfg.hasPostgresUrl && postgresConnected) {
    actualStorageStatus = 'POSTGRES_PRODUCTION_VERIFIED';
  } else if (postgresConnected && allCriticalRoutesMigrated) {
    actualStorageStatus = 'POSTGRES_OPERATIONAL_STORAGE';
  } else if (postgresConnected || migratedFilesCount > 0) {
    actualStorageStatus = postgresConnected ? 'HYBRID_TRANSITION' : 'JSON_OPERATIONAL_STORAGE';
  } else if (decision.activeEngine === 'JSON_FILE') {
    actualStorageStatus = 'JSON_OPERATIONAL_STORAGE';
  }

  return {
    schemaVersion: V23_RELATIONAL_VERSION,
    configuredMode: cfg.requestedMode,
    actualStorageStatus,
    executorSource,
    managedPostgresUrlConfigured: cfg.hasPostgresUrl,
    postgresConnected,
    failClosedEnforced: cfg.failClosedOnPgError,
    migratedRouteModules: V23_MIGRATED_ROUTE_MODULES,
    unmigratedRouteFileCount,
    auditBaseline: V23_AUDIT_BASELINE,
    cutoverGates,
    cutoverPermitted,
    liveSettlementEnabled: false,
    evaluatedAt: new Date().toISOString(),
  };
}
