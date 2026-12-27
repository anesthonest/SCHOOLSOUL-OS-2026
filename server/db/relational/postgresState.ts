/**
 * SchoolSoul OS — V30.5 Operational PostgreSQL State Classifier & Query Timeout Guard
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Distinguishes strictly between:
 *   DATABASE_NOT_CONFIGURED | DATABASE_UNAVAILABLE | MIGRATIONS_PENDING | SCHEMA_MISMATCH | DATABASE_READY
 * Never silently falls back to JSON in production when PostgreSQL fails.
 */

import { getPostgresPool } from '../postgresStore';
import { getStorageControlConfig, type SqlExecutor } from './storageEngine';
import { inspectPostgresSchemaHealth } from './v304MigrationTooling';

export type PostgresOperationalState =
  | 'DATABASE_NOT_CONFIGURED'
  | 'DATABASE_UNAVAILABLE'
  | 'MIGRATIONS_PENDING'
  | 'SCHEMA_MISMATCH'
  | 'DATABASE_READY';

export interface PostgresStateReport {
  state: PostgresOperationalState;
  allowJsonFallback: boolean;
  configuredMode: string;
  isProduction: boolean;
  hasDatabaseUrl: boolean;
  reachable: boolean;
  expectedTables: number;
  actualTables: number;
  expectedForceRlsTables: number;
  actualForceRlsTables: number;
  migrationVersions: string[];
  requiredMigrationVersion: string;
  poolMetrics: {
    totalCount: number;
    idleCount: number;
    waitingCount: number;
  } | null;
  error: string | null;
  evaluatedAt: string;
}

export const V305_EXPECTED_TABLES = 86; // 81 (V22-V27) + 5 additive V30.5 tables
export const V305_EXPECTED_FORCE_RLS = 81; // 76 (V22-V27) + 5 additive V30.5 tenant-scoped tables
export const V305_RELATIONAL_VERSION = '2026.30.5';

export async function executeWithQueryTimeout<T>(
  exec: SqlExecutor,
  sql: string,
  params: any[] = [],
  timeoutMs = 10000
): Promise<{ rows: T[]; rowCount: number | null }> {
  const safeTimeout = Math.max(500, Math.min(60000, Math.floor(timeoutMs)));
  let timer: NodeJS.Timeout | undefined;
  try {
    const queryPromise = exec.query<T>(sql, params);
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        const err: any = new Error(`Database query exceeded timeout of ${safeTimeout}ms.`);
        err.code = 'PG_QUERY_TIMEOUT';
        reject(err);
      }, safeTimeout);
    });
    return await Promise.race([queryPromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function evaluatePostgresOperationalState(
  execOverride?: SqlExecutor | null
): Promise<PostgresStateReport> {
  const cfg = getStorageControlConfig();
  const base = {
    configuredMode: cfg.requestedMode,
    isProduction: cfg.isProduction,
    hasDatabaseUrl: cfg.hasPostgresUrl,
    expectedTables: V305_EXPECTED_TABLES,
    expectedForceRlsTables: V305_EXPECTED_FORCE_RLS,
    requiredMigrationVersion: V305_RELATIONAL_VERSION,
    evaluatedAt: new Date().toISOString(),
  };

  if (!execOverride && !cfg.hasPostgresUrl) {
    return {
      ...base,
      state: 'DATABASE_NOT_CONFIGURED',
      allowJsonFallback: !cfg.failClosedOnPgError,
      reachable: false,
      actualTables: 0,
      actualForceRlsTables: 0,
      migrationVersions: [],
      poolMetrics: null,
      error: cfg.failClosedOnPgError
        ? 'STORAGE_ENGINE=postgres requires DATABASE_URL. Silent fallback to JSON is prohibited.'
        : 'DATABASE_URL is not configured in this environment.',
    };
  }

  let exec: SqlExecutor | null = execOverride || null;
  let poolMetrics: PostgresStateReport['poolMetrics'] = null;
  if (!exec) {
    const pool = getPostgresPool();
    if (!pool) {
      return {
        ...base,
        state: 'DATABASE_UNAVAILABLE',
        allowJsonFallback: false,
        reachable: false,
        actualTables: 0,
        actualForceRlsTables: 0,
        migrationVersions: [],
        poolMetrics: null,
        error: 'PostgreSQL pool failed to initialize.',
      };
    }
    poolMetrics = {
      totalCount: pool.totalCount,
      idleCount: pool.idleCount,
      waitingCount: pool.waitingCount,
    };
    exec = {
      async query<T = any>(sql: string, params?: any[]) {
        const res = await pool.query(sql, params);
        return { rows: res.rows as T[], rowCount: res.rowCount };
      },
    };
  }

  try {
    const health = await inspectPostgresSchemaHealth(exec);
    if (!health.reachable) {
      return {
        ...base,
        state: 'DATABASE_UNAVAILABLE',
        allowJsonFallback: false,
        reachable: false,
        actualTables: 0,
        actualForceRlsTables: 0,
        migrationVersions: [],
        poolMetrics,
        error: 'PostgreSQL ping probe failed.',
      };
    }

    if (health.migrationVersions.length === 0 || !health.migrationVersions.includes(V305_RELATIONAL_VERSION)) {
      return {
        ...base,
        state: 'MIGRATIONS_PENDING',
        allowJsonFallback: false,
        reachable: true,
        actualTables: health.tableCount,
        actualForceRlsTables: health.forceRlsCount,
        migrationVersions: health.migrationVersions,
        poolMetrics,
        error: `Required migration ${V305_RELATIONAL_VERSION} has not been applied yet.`,
      };
    }

    if (health.tableCount < V305_EXPECTED_TABLES || health.forceRlsCount < V305_EXPECTED_FORCE_RLS) {
      return {
        ...base,
        state: 'SCHEMA_MISMATCH',
        allowJsonFallback: false,
        reachable: true,
        actualTables: health.tableCount,
        actualForceRlsTables: health.forceRlsCount,
        migrationVersions: health.migrationVersions,
        poolMetrics,
        error: `Schema mismatch: found ${health.tableCount}/${V305_EXPECTED_TABLES} tables and ${health.forceRlsCount}/${V305_EXPECTED_FORCE_RLS} FORCE RLS tables.`,
      };
    }

    return {
      ...base,
      state: 'DATABASE_READY',
      allowJsonFallback: false,
      reachable: true,
      actualTables: health.tableCount,
      actualForceRlsTables: health.forceRlsCount,
      migrationVersions: health.migrationVersions,
      poolMetrics,
      error: null,
    };
  } catch (err: any) {
    return {
      ...base,
      state: 'DATABASE_UNAVAILABLE',
      allowJsonFallback: false,
      reachable: false,
      actualTables: 0,
      actualForceRlsTables: 0,
      migrationVersions: [],
      poolMetrics,
      error: String(err?.message || 'PostgreSQL health inspection failed.'),
    };
  }
}
