/**
 * SchoolSoul OS — V22.0 Storage Engine Control & PostgreSQL Executor
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Enforces explicit storage engine selection and fail-safe semantics:
 * - Production with STORAGE_ENGINE=postgres MUST NOT silently fall back to JSON.
 * - Reports active engine honestly (never claims PostgreSQL is active without a verified query).
 */

import { getPostgresPool } from '../postgresStore';
import {
  V22_CORE_DDL_SQL,
  V22_IMMUTABILITY_TRIGGER_SQL,
  V22_RELATIONAL_VERSION,
  V22_TENANT_SCOPED_TABLES,
  buildRlsPoliciesSql,
} from './schema.sql';

export type StorageEngineMode = 'json' | 'postgres' | 'auto';
export type ActiveStorageEngine =
  | 'JSON_FILE'
  | 'POSTGRES_RELATIONAL'
  | 'POSTGRES_UNAVAILABLE_FAIL_CLOSED';

export interface QueryResult<T = any> {
  rows: T[];
  rowCount: number | null;
}

export interface SqlExecutor {
  query<T = any>(sql: string, params?: any[]): Promise<QueryResult<T>>;
  runInTransaction?<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T>;
}

export interface StorageControlConfig {
  requestedMode: StorageEngineMode;
  isProduction: boolean;
  hasPostgresUrl: boolean;
  failClosedOnPgError: boolean;
}

export function getStorageControlConfig(): StorageControlConfig {
  const raw = String(process.env.STORAGE_ENGINE || 'auto').trim().toLowerCase();
  const requestedMode: StorageEngineMode =
    raw === 'postgres' || raw === 'postgresql'
      ? 'postgres'
      : raw === 'json'
      ? 'json'
      : 'auto';
  const isProduction = process.env.NODE_ENV === 'production';
  const hasPostgresUrl = Boolean(
    process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('postgres')
  );
  // Fail closed when postgres is explicitly requested OR in production when DATABASE_URL is configured
  const failClosedOnPgError = requestedMode === 'postgres' || (isProduction && hasPostgresUrl);
  return {
    requestedMode,
    isProduction,
    hasPostgresUrl,
    failClosedOnPgError,
  };
}

export function resolveStorageDecision(config: StorageControlConfig): {
  activeEngine: ActiveStorageEngine;
  allowJsonFallback: boolean;
  reason: string;
} {
  if (config.requestedMode === 'json') {
    return {
      activeEngine: 'JSON_FILE',
      allowJsonFallback: true,
      reason: 'STORAGE_ENGINE=json explicitly configured for development/fallback.',
    };
  }
  if (config.requestedMode === 'postgres') {
    if (!config.hasPostgresUrl) {
      return {
        activeEngine: 'POSTGRES_UNAVAILABLE_FAIL_CLOSED',
        allowJsonFallback: false,
        reason: 'STORAGE_ENGINE=postgres requires DATABASE_URL. Refusing silent fallback to JSON.',
      };
    }
    return {
      activeEngine: 'POSTGRES_RELATIONAL',
      allowJsonFallback: false,
      reason: 'PostgreSQL relational storage explicitly required.',
    };
  }
  if (config.hasPostgresUrl) {
    return {
      activeEngine: 'POSTGRES_RELATIONAL',
      allowJsonFallback: !config.failClosedOnPgError,
      reason: 'DATABASE_URL configured for PostgreSQL relational engine.',
    };
  }
  return {
    activeEngine: 'JSON_FILE',
    allowJsonFallback: true,
    reason: 'No DATABASE_URL configured; operating in single-instance JSON storage mode.',
  };
}

/**
 * Throws a safe, clear error if PostgreSQL is required but unavailable.
 * Never silently degrades to JSON when fail-closed rules apply.
 */
export async function verifyRequiredPostgresOrThrow(): Promise<void> {
  const cfg = getStorageControlConfig();
  const decision = resolveStorageDecision(cfg);
  if (decision.activeEngine === 'POSTGRES_UNAVAILABLE_FAIL_CLOSED') {
    throw new Error(decision.reason);
  }
  if (decision.activeEngine === 'POSTGRES_RELATIONAL') {
    const pool = getPostgresPool();
    if (!pool) {
      throw new Error('PostgreSQL pool could not be initialized. Refusing silent JSON fallback.');
    }
    const res = await pool.query('SELECT 1 AS ok');
    if (!res.rows?.[0]?.ok) {
      throw new Error('PostgreSQL readiness probe failed. Refusing silent JSON fallback.');
    }
  }
}

export function createPgPoolExecutor(): SqlExecutor {
  const pool = getPostgresPool();
  if (!pool) {
    throw new Error('PostgreSQL pool is not configured.');
  }
  return {
    async query<T = any>(sql: string, params?: any[]): Promise<QueryResult<T>> {
      const res = await pool.query(sql, params);
      return { rows: res.rows as T[], rowCount: res.rowCount };
    },
    async runInTransaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      const txExec: SqlExecutor = {
        async query<R = any>(sql: string, params?: any[]): Promise<QueryResult<R>> {
          const res = await client.query(sql, params);
          return { rows: res.rows as R[], rowCount: res.rowCount };
        },
      };
      try {
        await client.query('BEGIN');
        const result = await fn(txExec);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // ignore rollback error on broken socket
        }
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

export async function initializeRelationalSchema(exec: SqlExecutor): Promise<{
  version: string;
  tablesInitialized: boolean;
}> {
  await exec.query('BEGIN');
  try {
    await exec.query(V22_CORE_DDL_SQL);
    await exec.query(V22_IMMUTABILITY_TRIGGER_SQL);
    await exec.query(buildRlsPoliciesSql(V22_TENANT_SCOPED_TABLES));
    await exec.query(
      `INSERT INTO ss_schema_migrations (version, description)
       VALUES ($1, $2)
       ON CONFLICT (version) DO NOTHING`,
      [V22_RELATIONAL_VERSION, 'V22.0 normalized relational schema with RLS and immutable payments']
    );
    await exec.query('COMMIT');
    return { version: V22_RELATIONAL_VERSION, tablesInitialized: true };
  } catch (err) {
    await exec.query('ROLLBACK');
    throw err;
  }
}

export async function withTransaction<T>(
  exec: SqlExecutor,
  fn: (tx: SqlExecutor) => Promise<T>
): Promise<T> {
  if (typeof exec.runInTransaction === 'function') {
    return exec.runInTransaction(fn);
  }
  await exec.query('BEGIN');
  try {
    const result = await fn(exec);
    await exec.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await exec.query('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

/**
 * Executes a scoped callback inside a transaction with PostgreSQL RLS tenant context.
 * Uses parameterized set_config(..., true) so context resets automatically on COMMIT/ROLLBACK.
 */
export async function withTenantContext<T>(
  exec: SqlExecutor,
  schoolId: string,
  fn: (tx: SqlExecutor) => Promise<T>,
  options?: { bypassRls?: boolean }
): Promise<T> {
  return withTransaction(exec, async (tx) => {
    await tx.query(`SELECT set_config('app.bypass_rls', $1, true)`, [
      options?.bypassRls ? 'on' : 'off',
    ]);
    await tx.query(`SELECT set_config('app.current_school_id', $1, true)`, [
      String(schoolId || ''),
    ]);
    return fn(tx);
  });
}
