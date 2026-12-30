/**
 * SchoolSoul Production PostgreSQL Storage Adapter
 * Provides high-performance connection pooling, automatic schema creation,
 * tenant isolation indexes, and asynchronous state synchronization for Render Cloud.
 */

import fs from 'fs';
import { Pool, type PoolConfig } from 'pg';

let pgPool: Pool | null = null;
let isInitialized = false;
let lastDbError: string | null = null;
let lastDbErrorAt: string | null = null;

export interface PgSslResolution {
  pgSslMode: string;
  sslEnabled: boolean;
  rejectUnauthorized: boolean | null;
  caConfigured: boolean;
}

export function resolvePgSslConfig(
  databaseUrl: string,
  env: NodeJS.ProcessEnv = process.env
): { sslOption: PoolConfig['ssl']; meta: PgSslResolution } {
  const urlLower = (databaseUrl || '').toLowerCase();
  const explicitMode = (env.PGSSLMODE || '').trim().toLowerCase();
  let mode = explicitMode;
  if (!mode) {
    if (urlLower.includes('sslmode=verify-full')) mode = 'verify-full';
    else if (urlLower.includes('sslmode=verify-ca')) mode = 'verify-ca';
    else if (urlLower.includes('sslmode=disable')) mode = 'disable';
    else if (
      urlLower.includes('sslmode=require') ||
      urlLower.includes('render.com') ||
      urlLower.includes('neon.tech') ||
      urlLower.includes('supabase.co') ||
      env.NODE_ENV === 'production'
    ) {
      mode = 'require';
    } else {
      mode = 'prefer';
    }
  }

  if (mode === 'disable') {
    return {
      sslOption: false,
      meta: { pgSslMode: 'disable', sslEnabled: false, rejectUnauthorized: null, caConfigured: false },
    };
  }

  if (mode === 'prefer' && !urlLower.includes('sslmode=') && env.NODE_ENV !== 'production') {
    return {
      sslOption: undefined,
      meta: { pgSslMode: 'prefer', sslEnabled: false, rejectUnauthorized: null, caConfigured: false },
    };
  }

  const rootCertEnv = (env.PGSSLROOTCERT || '').trim();
  const caConfigured = rootCertEnv.length > 0;
  let caPem: string | undefined;
  if (caConfigured) {
    if (rootCertEnv.includes('BEGIN CERTIFICATE')) {
      caPem = rootCertEnv.replace(/\\n/g, '\n');
    } else {
      try {
        if (fs.existsSync(rootCertEnv)) {
          caPem = fs.readFileSync(rootCertEnv, 'utf8');
        }
      } catch {
        // Leave caPem undefined; verification error surfaces safely on connect
      }
    }
  }

  const strictVerify = mode === 'verify-full' || mode === 'verify-ca' || Boolean(caPem);
  const sslObj: Exclude<PoolConfig['ssl'], boolean | undefined> = {
    rejectUnauthorized: strictVerify,
    ...(caPem ? { ca: caPem } : {}),
  };

  return {
    sslOption: sslObj,
    meta: {
      pgSslMode: mode,
      sslEnabled: true,
      rejectUnauthorized: strictVerify,
      caConfigured,
    },
  };
}

export function redactDatabaseError(err: unknown): string {
  const raw = String((err as any)?.message || err || 'Database error');
  return raw
    .replace(/postgres(?:ql)?:\/\/[^\s@]+@[^\s/]+/gi, 'postgresql://[REDACTED]')
    .replace(/\b(password|passwd|secret|token)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]')
    .slice(0, 200);
}

let pgMigrationPool: Pool | null = null;

export function getMigrationPostgresPool(): Pool | null {
  const url = (process.env.DATABASE_MIGRATION_URL || '').trim();
  if (!url || !url.startsWith('postgres')) {
    return getPostgresPool();
  }
  if (!pgMigrationPool) {
    try {
      const { sslOption } = resolvePgSslConfig(url);
      pgMigrationPool = new Pool({
        connectionString: url,
        max: 4,
        idleTimeoutMillis: 15000,
        connectionTimeoutMillis: 10000,
        ...(sslOption !== undefined ? { ssl: sslOption } : {}),
      });
    } catch (e: any) {
      lastDbError = redactDatabaseError(e);
      lastDbErrorAt = new Date().toISOString();
      return null;
    }
  }
  return pgMigrationPool;
}

export async function verifyRuntimeRoleSecurity(exec: {
  query: <T = any>(sql: string, params?: any[]) => Promise<{ rows: T[] }>;
}): Promise<{
  roleName: string;
  isSuperuser: boolean;
  hasBypassRls: boolean;
  canCreateRole: boolean;
  canCreateDb: boolean;
  leastPrivilegeOk: boolean;
}> {
  const res = await exec.query<{
    rolname: string;
    rolsuper: boolean;
    rolbypassrls: boolean;
    rolcreaterole: boolean;
    rolcreatedb: boolean;
  }>(`
    SELECT rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb
    FROM pg_roles
    WHERE rolname = current_user
    LIMIT 1
  `);
  const row = res.rows?.[0];
  if (!row) {
    return {
      roleName: 'unknown',
      isSuperuser: true,
      hasBypassRls: true,
      canCreateRole: false,
      canCreateDb: false,
      leastPrivilegeOk: false,
    };
  }
  return {
    roleName: row.rolname,
    isSuperuser: Boolean(row.rolsuper),
    hasBypassRls: Boolean(row.rolbypassrls),
    canCreateRole: Boolean(row.rolcreaterole),
    canCreateDb: Boolean(row.rolcreatedb),
    leastPrivilegeOk: !row.rolsuper && !row.rolbypassrls,
  };
}

export function getPostgresPoolDiagnostics(env: NodeJS.ProcessEnv = process.env) {
  const rawUrl = (env.DATABASE_URL || '').trim();
  const migrationUrl = (env.DATABASE_MIGRATION_URL || '').trim();
  const urlConfigured = rawUrl.startsWith('postgres');
  const ssl = resolvePgSslConfig(rawUrl, env).meta;
  let targetHostRedacted = 'UNCONFIGURED';
  if (urlConfigured) {
    try {
      const parsed = new URL(rawUrl);
      targetHostRedacted = parsed.hostname ? `configured (${parsed.hostname.split('.').slice(-2).join('.')})` : 'configured';
    } catch {
      targetHostRedacted = 'configured (invalid URL format)';
    }
  }
  return {
    databaseUrlConfigured: urlConfigured,
    migrationUrlSeparate: Boolean(migrationUrl && migrationUrl.startsWith('postgres') && migrationUrl !== rawUrl),
    storageEngineRequested: (env.STORAGE_ENGINE || 'auto').trim().toLowerCase(),
    targetHost: targetHostRedacted,
    ssl,
    poolActive: Boolean(pgPool),
    poolLimits: { max: 20, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000 },
    poolCounts: pgPool
      ? { total: pgPool.totalCount, idle: pgPool.idleCount, waiting: pgPool.waitingCount }
      : { total: 0, idle: 0, waiting: 0 },
    schemaInitialized: isInitialized,
    lastDbError: lastDbError ? redactDatabaseError(lastDbError) : null,
    lastDbErrorAt,
  };
}

export function getPostgresPool(): Pool | null {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl || !databaseUrl.startsWith('postgres')) {
    return null;
  }

  if (!pgPool) {
    try {
      const { sslOption } = resolvePgSslConfig(databaseUrl);
      const config: PoolConfig = {
        connectionString: databaseUrl,
        max: 20, // Connection pool limit for managed staging/prod Postgres
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
        ...(sslOption !== undefined ? { ssl: sslOption } : {}),
      };

      pgPool = new Pool(config);

      pgPool.on('error', (err) => {
        console.error('Unexpected PostgreSQL Pool Error:', redactDatabaseError(err));
        lastDbError = redactDatabaseError(err);
        lastDbErrorAt = new Date().toISOString();
      });
    } catch (e: any) {
      console.error('Failed to initialize PostgreSQL Pool:', redactDatabaseError(e));
      lastDbError = redactDatabaseError(e);
      lastDbErrorAt = new Date().toISOString();
      return null;
    }
  }

  return pgPool;
}

export async function initializePostgresSchema(): Promise<boolean> {
  const pool = getPostgresPool();
  if (!pool) {
    return false;
  }

  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 1. Key-Value & Collection Store
      await client.query(`
        CREATE TABLE IF NOT EXISTS schoolsoul_state (
          key VARCHAR(128) PRIMARY KEY,
          data JSONB NOT NULL,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
      `);

      // 2. Dedicated Audit Log Table for High-Throughput Compliance
      await client.query(`
        CREATE TABLE IF NOT EXISTS schoolsoul_audit_events (
          id VARCHAR(128) PRIMARY KEY,
          school_id VARCHAR(128),
          user_id VARCHAR(128),
          action VARCHAR(128) NOT NULL,
          details JSONB,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_audit_school ON schoolsoul_audit_events(school_id);
        CREATE INDEX IF NOT EXISTS idx_audit_created ON schoolsoul_audit_events(created_at);
      `);

      // 3. Dedicated Financial & Pesapal Transactions Table
      await client.query(`
        CREATE TABLE IF NOT EXISTS schoolsoul_payments (
          id VARCHAR(128) PRIMARY KEY,
          school_id VARCHAR(128) NOT NULL,
          invoice_id VARCHAR(128),
          merchant_reference VARCHAR(128) UNIQUE NOT NULL,
          tracking_id VARCHAR(128),
          provider VARCHAR(64) NOT NULL,
          amount NUMERIC(14, 2) NOT NULL,
          currency VARCHAR(16) NOT NULL,
          status VARCHAR(32) NOT NULL,
          signature_sha256 VARCHAR(256),
          metadata JSONB,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_pay_school ON schoolsoul_payments(school_id);
        CREATE INDEX IF NOT EXISTS idx_pay_merchant_ref ON schoolsoul_payments(merchant_reference);
        CREATE INDEX IF NOT EXISTS idx_pay_tracking_id ON schoolsoul_payments(tracking_id);
        CREATE INDEX IF NOT EXISTS idx_pay_status ON schoolsoul_payments(status);
      `);

      // 4. Dedicated Digital Community & Safeguarding Tables
      await client.query(`
        CREATE TABLE IF NOT EXISTS schoolsoul_community_groups (
          id VARCHAR(128) PRIMARY KEY,
          school_id VARCHAR(128) NOT NULL,
          type VARCHAR(64) NOT NULL,
          visibility VARCHAR(32) NOT NULL,
          status VARCHAR(32) NOT NULL,
          data JSONB NOT NULL,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_comm_groups_school ON schoolsoul_community_groups(school_id);
        CREATE INDEX IF NOT EXISTS idx_comm_groups_type ON schoolsoul_community_groups(type);

        CREATE TABLE IF NOT EXISTS schoolsoul_community_messages (
          id VARCHAR(128) PRIMARY KEY,
          client_message_id VARCHAR(128),
          school_id VARCHAR(128) NOT NULL,
          group_id VARCHAR(128) NOT NULL,
          sender_id VARCHAR(128) NOT NULL,
          status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
          data JSONB NOT NULL,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_comm_msgs_school ON schoolsoul_community_messages(school_id);
        CREATE INDEX IF NOT EXISTS idx_comm_msgs_group ON schoolsoul_community_messages(group_id);
        CREATE INDEX IF NOT EXISTS idx_comm_msgs_client_id ON schoolsoul_community_messages(client_message_id);

        CREATE TABLE IF NOT EXISTS schoolsoul_community_reports (
          id VARCHAR(128) PRIMARY KEY,
          school_id VARCHAR(128) NOT NULL,
          target_type VARCHAR(64) NOT NULL,
          target_id VARCHAR(128) NOT NULL,
          reported_by VARCHAR(128) NOT NULL,
          status VARCHAR(32) NOT NULL,
          data JSONB NOT NULL,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_comm_reports_school ON schoolsoul_community_reports(school_id);
        CREATE INDEX IF NOT EXISTS idx_comm_reports_status ON schoolsoul_community_reports(status);
      `);

      await client.query('COMMIT');
      isInitialized = true;
      lastDbError = null;
      console.log('✅ PostgreSQL Production Schema & Multi-Tenant Indexes Verified on Render.');
      return true;
    } catch (err: any) {
      await client.query('ROLLBACK');
      console.error('PostgreSQL Schema Initialization Error:', err);
      lastDbError = err.message;
      return false;
    } finally {
      client.release();
    }
  } catch (e: any) {
    console.error('PostgreSQL Connection Error during initialization:', e);
    lastDbError = e.message;
    return false;
  }
}

export async function saveStateToPostgres(key: string, data: any): Promise<boolean> {
  const pool = getPostgresPool();
  if (!pool) return false;

  try {
    const query = `
      INSERT INTO schoolsoul_state (key, data, updated_at)
      VALUES ($1, $2, CURRENT_TIMESTAMP)
      ON CONFLICT (key)
      DO UPDATE SET data = EXCLUDED.data, updated_at = CURRENT_TIMESTAMP;
    `;
    await pool.query(query, [key, JSON.stringify(data)]);
    return true;
  } catch (err: any) {
    console.error(`Failed to save state [${key}] to PostgreSQL:`, err);
    lastDbError = err.message;
    return false;
  }
}

export async function loadStateFromPostgres(key: string): Promise<any | null> {
  const pool = getPostgresPool();
  if (!pool) return null;

  try {
    const res = await pool.query('SELECT data FROM schoolsoul_state WHERE key = $1', [key]);
    if (res.rows.length > 0) {
      return res.rows[0].data;
    }
    return null;
  } catch (err: any) {
    console.error(`Failed to load state [${key}] from PostgreSQL:`, err);
    lastDbError = err.message;
    return null;
  }
}

export async function checkPostgresHealth(): Promise<{
  connected: boolean;
  poolActive: boolean;
  totalCount?: number;
  idleCount?: number;
  waitingCount?: number;
  error?: string | null;
}> {
  const pool = getPostgresPool();
  if (!pool) {
    return {
      connected: false,
      poolActive: false,
      error: 'DATABASE_URL not configured (using local storage)',
    };
  }

  try {
    const client = await pool.connect();
    try {
      const res = await client.query('SELECT NOW() as current_time, 1 as active');
      return {
        connected: Boolean(res.rows[0]?.active),
        poolActive: true,
        totalCount: pool.totalCount,
        idleCount: pool.idleCount,
        waitingCount: pool.waitingCount,
        error: null,
      };
    } finally {
      client.release();
    }
  } catch (err: any) {
    return {
      connected: false,
      poolActive: true,
      error: err.message || lastDbError,
    };
  }
}

export async function closePostgresPool(): Promise<void> {
  if (pgMigrationPool) {
    try {
      await pgMigrationPool.end();
      pgMigrationPool = null;
    } catch (err) {
      console.error('Error closing PostgreSQL migration pool during shutdown:', redactDatabaseError(err));
    }
  }
  if (pgPool) {
    try {
      await pgPool.end();
      pgPool = null;
    } catch (err) {
      console.error('Error closing PostgreSQL pool during shutdown:', redactDatabaseError(err));
    }
  }
}
