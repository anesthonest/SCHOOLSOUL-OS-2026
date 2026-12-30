/**
 * SchoolSoul OS — V52 Distributed PostgreSQL Job Leasing & Queue Repository
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Additive forward-only schema (2026.52.0) — preserves all V22–V30.6 DDL checksums untouched.
 * Provides cross-process durable job claiming, lease expiration recovery, cross-process
 * idempotency, bounded retries, dead-letter persistence, and strict FORCE ROW LEVEL SECURITY.
 */

import crypto from 'crypto';
import { type SqlExecutor, withTenantContext } from './storageEngine';
import { buildRlsPoliciesSql } from './schema.sql';

export const V52_RELATIONAL_VERSION = '2026.52.0';
export const V52_TENANT_SCOPED_TABLES = ['ss_background_jobs'] as const;

export const V52_ADDITIVE_DDL_SQL = `
CREATE TABLE IF NOT EXISTS ss_background_jobs (
  job_id VARCHAR(128) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  job_type VARCHAR(64) NOT NULL,
  idempotency_key VARCHAR(160),
  status VARCHAR(32) NOT NULL CHECK (status IN ('QUEUED', 'RUNNING', 'COMPLETED', 'RETRY_PENDING', 'FAILED', 'DEAD_LETTER', 'SKIPPED_NOT_CONFIGURED')),
  failure_class VARCHAR(48) NOT NULL DEFAULT 'NONE',
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_attempts >= 1),
  next_retry_at TIMESTAMPTZ,
  lease_owner VARCHAR(160),
  lease_expires_at TIMESTAMPTZ,
  correlation_id VARCHAR(128) NOT NULL,
  triggered_by VARCHAR(128) NOT NULL DEFAULT 'system',
  trigger_source VARCHAR(24) NOT NULL DEFAULT 'MANUAL' CHECK (trigger_source IN ('SCHEDULER', 'MANUAL', 'RETRY')),
  summary TEXT NOT NULL DEFAULT '',
  error_message TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  started_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_v52_jobs_school_status ON ss_background_jobs(school_id, status, next_retry_at);
CREATE INDEX IF NOT EXISTS idx_v52_jobs_lease ON ss_background_jobs(status, lease_expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_v52_jobs_idempotency
  ON ss_background_jobs(school_id, job_type, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS ss_job_leases (
  lock_key VARCHAR(255) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL,
  job_id VARCHAR(128) NOT NULL,
  worker_id VARCHAR(160) NOT NULL,
  leased_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  lease_expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_v52_leases_expiry ON ss_job_leases(lease_expires_at);
`;

export function getV52MigrationChecksum(): string {
  return crypto.createHash('sha256').update(V52_ADDITIVE_DDL_SQL, 'utf8').digest('hex');
}

/**
 * Applies the additive V52 distributed job tables & RLS policies idempotently.
 */
export async function runV52DistributedJobMigration(exec: SqlExecutor): Promise<{
  version: string;
  sha256Checksum: string;
  tablesAdded: number;
}> {
  const checksum = getV52MigrationChecksum();
  await exec.query('BEGIN');
  try {
    await exec.query(V52_ADDITIVE_DDL_SQL);
    await exec.query(buildRlsPoliciesSql([...V52_TENANT_SCOPED_TABLES]));
    // Close nullable-school_id RLS gap on ss_roles: tenants may read global (school_id IS NULL) + own roles,
    // and may ONLY insert/update/delete roles owned by their authenticated school_id (unless bypass_rls='on').
    await exec.query(`
      ALTER TABLE ss_roles ENABLE ROW LEVEL SECURITY;
      ALTER TABLE ss_roles FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS ss_roles_select_policy ON ss_roles;
      CREATE POLICY ss_roles_select_policy ON ss_roles
        FOR SELECT
        USING (
          school_id IS NULL
          OR school_id = NULLIF(current_setting('app.current_school_id', true), '')
          OR current_setting('app.bypass_rls', true) = 'on'
        );
      DROP POLICY IF EXISTS ss_roles_write_policy ON ss_roles;
      CREATE POLICY ss_roles_write_policy ON ss_roles
        FOR ALL
        USING (
          school_id = NULLIF(current_setting('app.current_school_id', true), '')
          OR current_setting('app.bypass_rls', true) = 'on'
        )
        WITH CHECK (
          school_id = NULLIF(current_setting('app.current_school_id', true), '')
          OR current_setting('app.bypass_rls', true) = 'on'
        );
    `);
    await exec.query(
      `INSERT INTO ss_schema_migrations (version, description)
       VALUES ($1, $2)
       ON CONFLICT (version) DO NOTHING`,
      [V52_RELATIONAL_VERSION, 'V52.0 distributed background jobs and cross-process durable lease tables with FORCE RLS']
    );
    await exec.query(
      `INSERT INTO ss_v306_migration_checksums (version, sha256_checksum, description, status, recovery_hint)
       VALUES ($1, $2, $3, 'APPLIED', $4)
       ON CONFLICT (version) DO NOTHING`,
      [
        V52_RELATIONAL_VERSION,
        checksum,
        'V52.0 distributed job queue (ss_background_jobs with FORCE RLS) and lease coordination (ss_job_leases)',
        'Inspect ss_job_leases and ss_background_jobs; safe additive DDL with zero impact on V22-V30.6 tables.',
      ]
    );
    await exec.query('COMMIT');
    return {
      version: V52_RELATIONAL_VERSION,
      sha256Checksum: checksum,
      tablesAdded: 2,
    };
  } catch (err) {
    try {
      await exec.query('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

export interface DistributedJobRow {
  job_id: string;
  school_id: string;
  job_type: string;
  idempotency_key: string | null;
  status: string;
  failure_class: string;
  attempts: number;
  max_attempts: number;
  next_retry_at: string | null;
  lease_owner: string | null;
  lease_expires_at: string | null;
  correlation_id: string;
  triggered_by: string;
  trigger_source: string;
  summary: string;
  error_message: string | null;
  metadata: Record<string, any>;
  started_at: string;
  completed_at: string | null;
  updated_at: string;
}

function toIso(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val.toISOString();
  const s = String(val).trim();
  if (!s) return null;
  const parsed = Date.parse(s);
  return Number.isNaN(parsed) ? s : new Date(parsed).toISOString();
}

export interface LeaseClaimResult {
  acquired: boolean;
  recoveredExpired: boolean;
  holderWorkerId: string | null;
  leaseExpiresAt: string | null;
}

/**
 * Atomically claims a durable cross-process lease in PostgreSQL.
 * If another active worker holds a non-expired lease, returns acquired=false.
 * If a previous worker crashed and its lease expired, atomically takes over (recoveredExpired=true).
 */
export async function claimJobLease(
  exec: SqlExecutor,
  params: {
    lockKey: string;
    schoolId: string;
    jobId: string;
    workerId: string;
    leaseDurationMs?: number;
  }
): Promise<LeaseClaimResult> {
  const durationMs = Math.max(5_000, Math.min(30 * 60_000, Number(params.leaseDurationMs || 120_000)));
  const expiresAtIso = new Date(Date.now() + durationMs).toISOString();

  // Check if an expired lease exists so we can honestly report recovery
  const prevRes = await exec.query<{ worker_id: string; lease_expires_at: string; is_expired: boolean }>(
    `SELECT worker_id, lease_expires_at, (lease_expires_at <= NOW()) AS is_expired
     FROM ss_job_leases
     WHERE lock_key = $1`,
    [params.lockKey]
  );
  const hadExpired = Boolean(prevRes.rows?.[0]?.is_expired);

  const res = await exec.query<{ worker_id: string; lease_expires_at: string }>(
    `INSERT INTO ss_job_leases (lock_key, school_id, job_id, worker_id, leased_at, heartbeat_at, lease_expires_at)
     VALUES ($1, $2, $3, $4, NOW(), NOW(), $5::timestamptz)
     ON CONFLICT (lock_key) DO UPDATE
       SET job_id = EXCLUDED.job_id,
           worker_id = EXCLUDED.worker_id,
           school_id = EXCLUDED.school_id,
           leased_at = NOW(),
           heartbeat_at = NOW(),
           lease_expires_at = EXCLUDED.lease_expires_at
       WHERE ss_job_leases.lease_expires_at <= NOW()
          OR ss_job_leases.worker_id = EXCLUDED.worker_id
     RETURNING worker_id, lease_expires_at`,
    [params.lockKey, params.schoolId, params.jobId, params.workerId, expiresAtIso]
  );

  if (res.rows && res.rows.length > 0) {
    return {
      acquired: true,
      recoveredExpired: hadExpired,
      holderWorkerId: res.rows[0].worker_id,
      leaseExpiresAt: toIso(res.rows[0].lease_expires_at),
    };
  }

  const holderRes = await exec.query<{ worker_id: string; lease_expires_at: string }>(
    `SELECT worker_id, lease_expires_at FROM ss_job_leases WHERE lock_key = $1`,
    [params.lockKey]
  );
  return {
    acquired: false,
    recoveredExpired: false,
    holderWorkerId: holderRes.rows?.[0]?.worker_id || null,
    leaseExpiresAt: toIso(holderRes.rows?.[0]?.lease_expires_at),
  };
}

export async function heartbeatJobLease(
  exec: SqlExecutor,
  lockKey: string,
  workerId: string,
  leaseDurationMs = 120_000
): Promise<boolean> {
  const expiresAtIso = new Date(Date.now() + Math.max(5_000, leaseDurationMs)).toISOString();
  const res = await exec.query(
    `UPDATE ss_job_leases
     SET heartbeat_at = NOW(), lease_expires_at = $3::timestamptz
     WHERE lock_key = $1 AND worker_id = $2`,
    [lockKey, workerId, expiresAtIso]
  );
  return Boolean((res.rowCount || 0) > 0);
}

export async function releaseJobLease(
  exec: SqlExecutor,
  lockKey: string,
  workerId: string
): Promise<boolean> {
  const res = await exec.query(
    `DELETE FROM ss_job_leases WHERE lock_key = $1 AND worker_id = $2`,
    [lockKey, workerId]
  );
  return Boolean((res.rowCount || 0) > 0);
}

/**
 * Inserts a job record inside tenant RLS context. Enforces cross-process idempotency
 * via unique index on (school_id, job_type, idempotency_key).
 */
export async function insertOrFindIdempotentJob(
  exec: SqlExecutor,
  job: {
    jobId: string;
    schoolId: string;
    jobType: string;
    idempotencyKey?: string | null;
    status: string;
    failureClass?: string;
    attempts: number;
    maxAttempts: number;
    nextRetryAt?: string | null;
    leaseOwner?: string | null;
    leaseExpiresAt?: string | null;
    correlationId: string;
    triggeredBy: string;
    triggerSource: 'SCHEDULER' | 'MANUAL' | 'RETRY';
    summary: string;
    errorMessage?: string | null;
    metadata?: Record<string, any>;
    startedAt: string;
  }
): Promise<{ duplicate: boolean; row: DistributedJobRow }> {
  return withTenantContext(exec, job.schoolId, async (tx) => {
    const res = await tx.query<DistributedJobRow>(
      `INSERT INTO ss_background_jobs (
         job_id, school_id, job_type, idempotency_key, status, failure_class,
         attempts, max_attempts, next_retry_at, lease_owner, lease_expires_at,
         correlation_id, triggered_by, trigger_source, summary, error_message,
         metadata, started_at, updated_at
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18::timestamptz,NOW())
       ON CONFLICT (school_id, job_type, idempotency_key) WHERE idempotency_key IS NOT NULL
       DO NOTHING
       RETURNING *`,
      [
        job.jobId,
        job.schoolId,
        job.jobType,
        job.idempotencyKey || null,
        job.status,
        job.failureClass || 'NONE',
        job.attempts,
        job.maxAttempts,
        job.nextRetryAt || null,
        job.leaseOwner || null,
        job.leaseExpiresAt || null,
        job.correlationId,
        job.triggeredBy,
        job.triggerSource,
        job.summary,
        job.errorMessage || null,
        JSON.stringify(job.metadata || {}),
        job.startedAt,
      ]
    );
    if (res.rows && res.rows.length > 0) {
      return { duplicate: false, row: res.rows[0] };
    }
    const existing = await tx.query<DistributedJobRow>(
      `SELECT * FROM ss_background_jobs
       WHERE school_id = $1 AND job_type = $2 AND idempotency_key = $3
       LIMIT 1`,
      [job.schoolId, job.jobType, job.idempotencyKey]
    );
    return { duplicate: true, row: existing.rows[0] };
  });
}

export async function updateDistributedJob(
  exec: SqlExecutor,
  schoolId: string,
  jobId: string,
  patch: {
    status: string;
    failureClass?: string;
    attempts?: number;
    nextRetryAt?: string | null;
    leaseOwner?: string | null;
    leaseExpiresAt?: string | null;
    summary: string;
    errorMessage?: string | null;
    metadata?: Record<string, any>;
    completedAt?: string | null;
  }
): Promise<DistributedJobRow | null> {
  return withTenantContext(exec, schoolId, async (tx) => {
    const res = await tx.query<DistributedJobRow>(
      `UPDATE ss_background_jobs
       SET status = $3,
           failure_class = COALESCE($4, failure_class),
           attempts = COALESCE($5, attempts),
           next_retry_at = $6,
           lease_owner = $7,
           lease_expires_at = $8,
           summary = $9,
           error_message = $10,
           metadata = COALESCE($11::jsonb, metadata),
           completed_at = $12,
           updated_at = NOW()
       WHERE school_id = $1 AND job_id = $2
       RETURNING *`,
      [
        schoolId,
        jobId,
        patch.status,
        patch.failureClass ?? null,
        patch.attempts ?? null,
        patch.nextRetryAt ?? null,
        patch.leaseOwner ?? null,
        patch.leaseExpiresAt ?? null,
        patch.summary,
        patch.errorMessage ?? null,
        patch.metadata ? JSON.stringify(patch.metadata) : null,
        patch.completedAt ?? null,
      ]
    );
    return res.rows?.[0] || null;
  });
}

/**
 * Safely recovers RUNNING jobs whose worker lease expired (e.g. after crash/restart).
 * Moves them to RETRY_PENDING if attempts remain, or DEAD_LETTER if exhausted.
 */
export async function recoverExpiredRunningJobs(
  exec: SqlExecutor,
  schoolId: string
): Promise<{ recoveredToRetry: number; movedToDeadLetter: number; jobIds: string[] }> {
  return withTenantContext(exec, schoolId, async (tx) => {
    const res = await tx.query<{ job_id: string; status: string }>(
      `UPDATE ss_background_jobs
       SET status = CASE WHEN attempts < max_attempts THEN 'RETRY_PENDING' ELSE 'DEAD_LETTER' END,
           failure_class = 'CONCURRENCY_CONFLICT',
           next_retry_at = CASE WHEN attempts < max_attempts THEN NOW() ELSE NULL END,
           lease_owner = NULL,
           lease_expires_at = NULL,
           summary = 'Recovered expired worker lease after process restart or timeout.',
           updated_at = NOW()
       WHERE school_id = $1
         AND status = 'RUNNING'
         AND lease_expires_at IS NOT NULL
         AND lease_expires_at <= NOW()
       RETURNING job_id, status`,
      [schoolId]
    );
    const rows = res.rows || [];
    return {
      recoveredToRetry: rows.filter((r) => r.status === 'RETRY_PENDING').length,
      movedToDeadLetter: rows.filter((r) => r.status === 'DEAD_LETTER').length,
      jobIds: rows.map((r) => r.job_id),
    };
  });
}

/**
 * Claims the next due retryable job atomically using FOR UPDATE SKIP LOCKED.
 * Safe across multiple concurrent worker processes.
 */
export async function claimNextDueRetryJob(
  exec: SqlExecutor,
  schoolId: string,
  workerId: string,
  leaseDurationMs = 120_000
): Promise<DistributedJobRow | null> {
  const expiresAtIso = new Date(Date.now() + Math.max(5_000, leaseDurationMs)).toISOString();
  return withTenantContext(exec, schoolId, async (tx) => {
    const pick = await tx.query<{ job_id: string }>(
      `SELECT job_id
       FROM ss_background_jobs
       WHERE school_id = $1
         AND status = 'RETRY_PENDING'
         AND attempts < max_attempts
         AND (next_retry_at IS NULL OR next_retry_at <= NOW())
       ORDER BY COALESCE(next_retry_at, started_at) ASC
       LIMIT 1
       FOR UPDATE SKIP LOCKED`,
      [schoolId]
    );
    const jobId = pick.rows?.[0]?.job_id;
    if (!jobId) return null;

    const updated = await tx.query<DistributedJobRow>(
      `UPDATE ss_background_jobs
       SET status = 'RUNNING',
           attempts = attempts + 1,
           lease_owner = $3,
           lease_expires_at = $4::timestamptz,
           next_retry_at = NULL,
           trigger_source = 'RETRY',
           updated_at = NOW()
       WHERE school_id = $1 AND job_id = $2
       RETURNING *`,
      [schoolId, jobId, workerId, expiresAtIso]
    );
    return updated.rows?.[0] || null;
  });
}

export async function listDistributedJobs(
  exec: SqlExecutor,
  schoolId: string,
  opts?: { status?: string; jobType?: string; limit?: number }
): Promise<DistributedJobRow[]> {
  const limit = Math.max(1, Math.min(200, Number(opts?.limit || 50)));
  return withTenantContext(exec, schoolId, async (tx) => {
    const conditions = ['school_id = $1'];
    const params: any[] = [schoolId];
    if (opts?.status) {
      params.push(String(opts.status).toUpperCase());
      conditions.push(`status = $${params.length}`);
    }
    if (opts?.jobType) {
      params.push(String(opts.jobType).toUpperCase());
      conditions.push(`job_type = $${params.length}`);
    }
    params.push(limit);
    const res = await tx.query<DistributedJobRow>(
      `SELECT * FROM ss_background_jobs
       WHERE ${conditions.join(' AND ')}
       ORDER BY started_at DESC
       LIMIT $${params.length}`,
      params
    );
    return res.rows || [];
  });
}
