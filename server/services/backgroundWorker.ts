/**
 * SchoolSoul Background Worker, Durable Job Scheduler & Reconciliation Engine
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * V51 Hardening:
 * - Single shared background execution framework (no duplicate job runners).
 * - Overlap lock preventing duplicate/concurrent runs of the same job scope.
 * - Durable job ledger persisted in (db as any).backgroundJobs (bounded at 500).
 * - Bounded retries with exponential backoff metadata & DEAD_LETTER manual-review queue.
 * - Failure classification, correlation IDs, tenant scoping, manual trigger & retry.
 * - Automated scheduled backup execution wired to encryptedRecovery + backupOperationsService
 *   (fail closed without BACKUP_ENCRYPTION_KEY, honest LOCAL_ONLY / OFFSITE_PENDING_VERIFICATION,
 *   never deletes the only valid backup).
 * - Conflict-safe offline sync queue processing (flags CONFLICT_REVIEW instead of overwriting newer records).
 * - Honest communication retry sweep (never simulates delivery when provider unconfigured).
 */

import crypto from 'crypto';
import os from 'os';
import { pesapalProvider } from './pesapalService';
import { mutateServerDB, readServerDB } from '../db/store';
import {
  createEncryptedLosslessBackup,
  decryptAndVerifyEncryptedBackup,
} from './encryptedRecovery';
import {
  buildBackupInventoryEntry,
  evaluateBackupRetentionPreview,
  getOffsiteBackupConfiguration,
  recordBackupFailureAlert,
} from './backupOperationsService';
import { getExternalProviderStatuses } from './providerRegistry';
import { type SqlExecutor, getStorageControlConfig, resolveStorageDecision } from '../db/relational/storageEngine';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import {
  claimJobLease,
  insertOrFindIdempotentJob,
  releaseJobLease,
  updateDistributedJob,
  recoverExpiredRunningJobs,
  listDistributedJobs,
} from '../db/relational/v52DistributedJobs';

export type BackgroundJobType =
  | 'SCHEDULED_BACKUP'
  | 'COMMUNICATION_RETRY_SWEEP'
  | 'PAYMENT_RECONCILIATION_POLL'
  | 'RETENTION_POLICY_AUDIT'
  | 'OFFLINE_SYNC_RECONCILE'
  | 'SUBSCRIPTION_LIFECYCLE_AUDIT'
  | 'CUSTOM';

export type BackgroundJobStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'COMPLETED'
  | 'RETRY_PENDING'
  | 'FAILED'
  | 'DEAD_LETTER'
  | 'SKIPPED_NOT_CONFIGURED';

export type FailureClassification =
  | 'NONE'
  | 'PROVIDER_NOT_CONFIGURED'
  | 'ENCRYPTION_KEY_MISSING'
  | 'CONCURRENCY_CONFLICT'
  | 'TRANSIENT_ERROR'
  | 'VALIDATION_ERROR'
  | 'PERMANENT_ERROR';

export interface BackgroundJobRecord {
  jobId: string;
  jobType: BackgroundJobType;
  schoolId: string;
  correlationId: string;
  idempotencyKey?: string;
  status: BackgroundJobStatus;
  failureClass: FailureClassification;
  attempts: number;
  maxAttempts: number;
  nextRetryAt: string | null;
  startedAt: string;
  completedAt: string | null;
  durationMs: number;
  triggeredBy: string;
  triggerSource: 'SCHEDULER' | 'MANUAL' | 'RETRY';
  summary: string;
  errorMessage?: string;
  metadata?: Record<string, any>;
}

export interface ExecuteJobOptions {
  schoolId?: string;
  correlationId?: string;
  idempotencyKey?: string;
  maxAttempts?: number;
  triggeredBy?: string;
  triggerSource?: 'SCHEDULER' | 'MANUAL' | 'RETRY';
  force?: boolean;
  payload?: Record<string, any>;
  suppressNoOpJsonPersist?: boolean;
}

export interface JobHandlerResult {
  status: BackgroundJobStatus;
  failureClass?: FailureClassification;
  summary: string;
  errorMessage?: string;
  metadata?: Record<string, any>;
  retryable?: boolean;
}

type JobHandlerFn = (ctx: {
  jobId: string;
  schoolId: string;
  correlationId: string;
  attempt: number;
  payload?: Record<string, any>;
  force?: boolean;
}) => Promise<JobHandlerResult>;

const MAX_JOB_HISTORY = 500;
const BASE_BACKOFF_MS = 30_000;
const MAX_BACKOFF_MS = 30 * 60_000;

function computeBackoffIso(attempt: number): string {
  const delayMs = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, Math.max(0, attempt - 1)));
  return new Date(Date.now() + delayMs).toISOString();
}

function getScheduleIntervalMs(frequency?: string): number {
  const freq = String(frequency || 'Daily').toLowerCase();
  if (freq === 'hourly') return 60 * 60 * 1000;
  if (freq === 'weekly') return 7 * 24 * 60 * 60 * 1000;
  return 24 * 60 * 60 * 1000;
}

function findServerRecordUpdatedAt(db: Record<string, any>, item: any): string | null {
  const collectionName = String(item.collection || item.entityType || '');
  const recordId = item.recordId || item.entityId || item.payload?.id;
  if (!collectionName || !recordId) return null;
  const col = db[collectionName];
  if (!Array.isArray(col)) return null;
  const match = col.find((r: any) => r && r.id === recordId);
  if (!match) return null;
  return match.updatedAt || match.modifiedAt || match.lastModified || match.createdAt || null;
}

export class BackgroundWorkerService {
  private isRunning = false;
  private isTickRunning = false;
  private timer: NodeJS.Timeout | null = null;
  private warmupTimer: NodeJS.Timeout | null = null;
  private lastRunAt: string | null = null;
  private jobCount = 0;
  private activeLocks = new Set<string>();
  private customHandlers = new Map<string, JobHandlerFn>();
  private lastError: { at: string; message: string; jobType: string } | null = null;
  private readonly workerId: string;
  private injectedPgExec: SqlExecutor | null = null;

  constructor(workerLabel?: string) {
    const suffix = crypto.randomUUID().slice(0, 8);
    this.workerId = workerLabel || `${os.hostname()}-${process.pid}-${suffix}`;
  }

  public getWorkerId(): string {
    return this.workerId;
  }

  /**
   * Inject a PostgreSQL executor (used by multi-process/PGlite verification or custom bootstrap).
   */
  public setDistributedQueueExecutor(exec: SqlExecutor | null): void {
    this.injectedPgExec = exec;
  }

  private getDistributedExecutorOrThrow(): SqlExecutor | null {
    if (this.injectedPgExec) return this.injectedPgExec;
    const decision = resolveStorageDecision(getStorageControlConfig());
    const exec = resolveOperationalPgExecutor();
    if (!exec && !decision.allowJsonFallback) {
      const err: any = new Error(decision.reason || 'PostgreSQL required for distributed background jobs.');
      err.code = 'POSTGRES_REQUIRED_UNAVAILABLE';
      throw err;
    }
    return exec;
  }

  public async recoverExpiredLeases(schoolId: string) {
    const exec = this.getDistributedExecutorOrThrow();
    if (!exec) return { recoveredToRetry: 0, movedToDeadLetter: 0, jobIds: [] };
    return recoverExpiredRunningJobs(exec, schoolId);
  }

  public async listJobsDistributed(
    schoolId: string,
    opts?: { status?: string; jobType?: string; limit?: number }
  ) {
    const exec = this.getDistributedExecutorOrThrow();
    if (!exec) return this.getJobs(schoolId, opts);
    return listDistributedJobs(exec, schoolId, opts);
  }

  /**
   * Register a custom handler for testing or controlled extensions inside the same runner.
   */
  public registerCustomHandler(name: string, handler: JobHandlerFn): void {
    this.customHandlers.set(name, handler);
  }

  public unregisterCustomHandler(name: string): void {
    this.customHandlers.delete(name);
  }

  /**
   * Start recurring background processor
   * @param intervalMs default 60,000ms (1 minute)
   */
  public start(intervalMs = 60000): void {
    if (this.isRunning) return;
    this.isRunning = true;
    console.log(`🕒 SchoolSoul Background Worker started (Interval: ${intervalMs / 1000}s)`);

    this.warmupTimer = setTimeout(() => {
      this.warmupTimer = null;
      this.runScheduledJobs().catch((err) => {
        console.error('Background worker initial pass error:', err);
      });
    }, 10000);
    if (typeof (this.warmupTimer as any).unref === 'function') {
      (this.warmupTimer as any).unref();
    }

    this.timer = setInterval(() => {
      this.runScheduledJobs().catch((err) => {
        console.error('Background worker execution error:', err);
      });
    }, intervalMs);
    if (typeof (this.timer as any).unref === 'function') {
      (this.timer as any).unref();
    }
  }

  public stop(): void {
    if (this.warmupTimer) {
      clearTimeout(this.warmupTimer);
      this.warmupTimer = null;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.isRunning = false;
    console.log('🛑 SchoolSoul Background Worker stopped.');
  }

  public getStatus(schoolId?: string) {
    const db = readServerDB();
    const allJobs: BackgroundJobRecord[] = Array.isArray((db as any).backgroundJobs)
      ? (db as any).backgroundJobs
      : [];
    const jobs = schoolId
      ? allJobs.filter((j) => j.schoolId === schoolId || j.schoolId === 'GLOBAL')
      : allJobs;

    const counts: Record<string, number> = {
      QUEUED: 0,
      RUNNING: 0,
      COMPLETED: 0,
      RETRY_PENDING: 0,
      FAILED: 0,
      DEAD_LETTER: 0,
      SKIPPED_NOT_CONFIGURED: 0,
    };
    for (const j of jobs) {
      counts[j.status] = (counts[j.status] || 0) + 1;
    }
    const lastBackupJob = jobs.find((j) => j.jobType === 'SCHEDULED_BACKUP') || null;
    const schedule = db.settings?.backupSchedule || null;

    return {
      isRunning: this.isRunning,
      isTickRunning: this.isTickRunning,
      activeLocks: Array.from(this.activeLocks),
      lastRunAt: this.lastRunAt,
      jobsExecuted: this.jobCount,
      totalPersistedJobs: jobs.length,
      countsByStatus: counts,
      deadLetterCount: counts.DEAD_LETTER || 0,
      failedCount: counts.FAILED || 0,
      retryPendingCount: counts.RETRY_PENDING || 0,
      lastError: this.lastError,
      automatedBackupStatus: {
        schedulerLoopActive: this.isRunning,
        scheduleConfigured: Boolean(schedule),
        frequency: schedule?.frequency || 'Daily',
        encryptionKeyConfigured: Boolean(
          process.env.BACKUP_ENCRYPTION_KEY && process.env.BACKUP_ENCRYPTION_KEY.trim().length >= 32
        ),
        offsiteStatus: getOffsiteBackupConfiguration().status,
        lastScheduledBackupJob: lastBackupJob
          ? {
              jobId: lastBackupJob.jobId,
              status: lastBackupJob.status,
              failureClass: lastBackupJob.failureClass,
              completedAt: lastBackupJob.completedAt,
              summary: lastBackupJob.summary,
            }
          : null,
      },
    };
  }

  public getJobs(
    schoolId?: string,
    opts?: { status?: string; jobType?: string; limit?: number }
  ): BackgroundJobRecord[] {
    const db = readServerDB();
    const allJobs: BackgroundJobRecord[] = Array.isArray((db as any).backgroundJobs)
      ? (db as any).backgroundJobs
      : [];
    let filtered = schoolId
      ? allJobs.filter((j) => j.schoolId === schoolId || j.schoolId === 'GLOBAL')
      : allJobs;
    if (opts?.status) {
      const st = String(opts.status).toUpperCase();
      filtered = filtered.filter((j) => j.status === st);
    }
    if (opts?.jobType) {
      const jt = String(opts.jobType).toUpperCase();
      filtered = filtered.filter((j) => j.jobType === jt);
    }
    const limit = Math.max(1, Math.min(200, Number(opts?.limit || 50)));
    return filtered.slice(0, limit);
  }

  private persistJobRecord(record: BackgroundJobRecord): void {
    const snapshot: BackgroundJobRecord = {
      ...record,
      metadata: record.metadata ? { ...record.metadata } : undefined,
    };
    mutateServerDB((db) => {
      if (!Array.isArray((db as any).backgroundJobs)) (db as any).backgroundJobs = [];
      const list: BackgroundJobRecord[] = (db as any).backgroundJobs;
      const idx = list.findIndex((j) => j.jobId === snapshot.jobId);
      if (idx >= 0) {
        list[idx] = snapshot;
      } else {
        list.unshift(snapshot);
      }
      if (list.length > MAX_JOB_HISTORY) {
        list.length = MAX_JOB_HISTORY;
      }
    });
  }

  private appendJobAudit(
    schoolId: string,
    actor: string,
    action: string,
    details: string,
    correlationId: string
  ): void {
    mutateServerDB((db) => {
      if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
      db.auditLogs.unshift({
        id: `audit-job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        schoolId: schoolId === 'GLOBAL' ? db.schoolProfile?.id || 'system' : schoolId,
        timestamp: new Date().toISOString(),
        userId: actor,
        username: actor,
        userRole: 'SystemWorker',
        action,
        target: correlationId,
        details,
      });
    });
  }

  /**
   * Execute a background job with overlap lock, idempotency check, bounded retries,
   * durable state persistence, failure classification, and dead-letter transition.
   */
  public async executeJob(
    jobType: BackgroundJobType,
    options: ExecuteJobOptions = {}
  ): Promise<{ accepted: boolean; duplicate?: boolean; locked?: boolean; job: BackgroundJobRecord }> {
    const dbSnap = readServerDB();
    const schoolId = options.schoolId || dbSnap.schoolProfile?.id || 'GLOBAL';
    const correlationId = options.correlationId || `corr-${crypto.randomUUID().slice(0, 12)}`;
    const maxAttempts = Math.max(1, Math.min(5, Number(options.maxAttempts ?? 3)));
    const lockKey = `${jobType}:${schoolId}${options.payload?.handlerName ? `:${options.payload.handlerName}` : ''}`;

    // 0. Resolve PostgreSQL distributed queue executor (fails closed if PG required & unavailable)
    let pgExec: SqlExecutor | null = null;
    try {
      pgExec = this.getDistributedExecutorOrThrow();
    } catch (pgErr: any) {
      const now = new Date().toISOString();
      const failedRecord: BackgroundJobRecord = {
        jobId: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        jobType,
        schoolId,
        correlationId,
        idempotencyKey: options.idempotencyKey,
        status: 'FAILED',
        failureClass: 'PROVIDER_NOT_CONFIGURED',
        attempts: 0,
        maxAttempts,
        nextRetryAt: null,
        startedAt: now,
        completedAt: now,
        durationMs: 0,
        triggeredBy: options.triggeredBy || 'system',
        triggerSource: options.triggerSource || 'MANUAL',
        summary: 'Background job refused: PostgreSQL is required but unavailable (fail closed).',
        errorMessage: String(pgErr?.code || pgErr?.message || 'POSTGRES_REQUIRED_UNAVAILABLE'),
      };
      return { accepted: false, job: failedRecord };
    }

    // 1. Distributed PostgreSQL execution path (cross-process durable leases + idempotency)
    if (pgExec) {
      const startMs = Date.now();
      const startedAt = new Date(startMs).toISOString();
      const jobId = `job-${startMs}-${crypto.randomUUID().slice(0, 6)}`;
      const leaseDurationMs = 120_000;

      const lease = await claimJobLease(pgExec, {
        lockKey,
        schoolId,
        jobId,
        workerId: this.workerId,
        leaseDurationMs,
      });

      if (!lease.acquired) {
        const now = new Date().toISOString();
        const lockedRecord: BackgroundJobRecord = {
          jobId,
          jobType,
          schoolId,
          correlationId,
          idempotencyKey: options.idempotencyKey,
          status: 'FAILED',
          failureClass: 'CONCURRENCY_CONFLICT',
          attempts: 0,
          maxAttempts,
          nextRetryAt: null,
          startedAt: now,
          completedAt: now,
          durationMs: 0,
          triggeredBy: options.triggeredBy || 'system',
          triggerSource: options.triggerSource || 'MANUAL',
          summary: `Distributed lease '${lockKey}' held by worker '${lease.holderWorkerId}'.`,
          errorMessage: 'Cross-process overlap lock prevented duplicate execution.',
          metadata: { holderWorkerId: lease.holderWorkerId, leaseExpiresAt: lease.leaseExpiresAt },
        };
        return { accepted: false, locked: true, job: lockedRecord };
      }

      try {
        const ins = await insertOrFindIdempotentJob(pgExec, {
          jobId,
          schoolId,
          jobType,
          idempotencyKey: options.idempotencyKey || null,
          status: 'RUNNING',
          attempts: 1,
          maxAttempts,
          leaseOwner: this.workerId,
          leaseExpiresAt: lease.leaseExpiresAt,
          correlationId,
          triggeredBy: options.triggeredBy || 'system',
          triggerSource: options.triggerSource || 'MANUAL',
          summary: lease.recoveredExpired
            ? 'Executing job after recovering expired lease.'
            : 'Executing job...',
          metadata: {
            ...(options.payload || {}),
            workerId: this.workerId,
            recoveredExpiredLease: lease.recoveredExpired,
          },
          startedAt,
        });

        if (ins.duplicate) {
          return {
            accepted: false,
            duplicate: true,
            job: {
              jobId: ins.row.job_id,
              jobType: ins.row.job_type as BackgroundJobType,
              schoolId: ins.row.school_id,
              correlationId: ins.row.correlation_id,
              idempotencyKey: ins.row.idempotency_key || undefined,
              status: ins.row.status as BackgroundJobStatus,
              failureClass: ins.row.failure_class as FailureClassification,
              attempts: ins.row.attempts,
              maxAttempts: ins.row.max_attempts,
              nextRetryAt: ins.row.next_retry_at,
              startedAt: String(ins.row.started_at),
              completedAt: ins.row.completed_at ? String(ins.row.completed_at) : null,
              durationMs: 0,
              triggeredBy: ins.row.triggered_by,
              triggerSource: ins.row.trigger_source as 'SCHEDULER' | 'MANUAL' | 'RETRY',
              summary: ins.row.summary,
              errorMessage: ins.row.error_message || undefined,
              metadata: ins.row.metadata || undefined,
            },
          };
        }

        const record: BackgroundJobRecord = {
          jobId,
          jobType,
          schoolId,
          correlationId,
          idempotencyKey: options.idempotencyKey,
          status: 'RUNNING',
          failureClass: 'NONE',
          attempts: 1,
          maxAttempts,
          nextRetryAt: null,
          startedAt,
          completedAt: null,
          durationMs: 0,
          triggeredBy: options.triggeredBy || 'system',
          triggerSource: options.triggerSource || 'MANUAL',
          summary: 'Executing job...',
          metadata: {
            ...(options.payload || {}),
            workerId: this.workerId,
            recoveredExpiredLease: lease.recoveredExpired,
          },
        };

        try {
          const res = await this.dispatchHandler(jobType, {
            jobId,
            schoolId,
            correlationId,
            attempt: 1,
            payload: options.payload,
            force: options.force,
          });
          const doneMs = Date.now();
          record.durationMs = doneMs - startMs;
          record.completedAt = new Date(doneMs).toISOString();
          record.summary = res.summary;
          record.failureClass = res.failureClass || 'NONE';
          record.errorMessage = res.errorMessage;
          record.metadata = { ...(record.metadata || {}), ...(res.metadata || {}) };

          if (res.status === 'FAILED' && res.retryable) {
            record.status = record.attempts < record.maxAttempts ? 'RETRY_PENDING' : 'DEAD_LETTER';
            record.nextRetryAt = record.status === 'RETRY_PENDING' ? computeBackoffIso(record.attempts) : null;
          } else {
            record.status = res.status;
          }
        } catch (err: any) {
          const doneMs = Date.now();
          record.durationMs = doneMs - startMs;
          record.completedAt = new Date(doneMs).toISOString();
          record.errorMessage = String(err?.message || 'Unexpected job error').slice(0, 400);
          record.failureClass = 'TRANSIENT_ERROR';
          record.status = record.attempts < record.maxAttempts ? 'RETRY_PENDING' : 'DEAD_LETTER';
          record.nextRetryAt = record.status === 'RETRY_PENDING' ? computeBackoffIso(record.attempts) : null;
          record.summary = record.status === 'DEAD_LETTER'
            ? `Exhausted ${record.maxAttempts} attempts; moved to DEAD_LETTER queue.`
            : `Attempt ${record.attempts}/${record.maxAttempts} failed; queued for retry.`;
        }

        await updateDistributedJob(pgExec, schoolId, jobId, {
          status: record.status,
          failureClass: record.failureClass,
          attempts: record.attempts,
          nextRetryAt: record.nextRetryAt,
          leaseOwner: null,
          leaseExpiresAt: null,
          summary: record.summary,
          errorMessage: record.errorMessage || null,
          metadata: record.metadata,
          completedAt: record.completedAt,
        });

        return { accepted: true, job: record };
      } finally {
        await releaseJobLease(pgExec, lockKey, this.workerId).catch(() => {});
      }
    }

    // 2. Local single-instance dev/test path (explicit JSON mode only)
    // Idempotency check (avoid duplicate completed/running jobs for same key)
    if (options.idempotencyKey) {
      const existing = ((dbSnap as any).backgroundJobs || []).find(
        (j: BackgroundJobRecord) =>
          j.schoolId === schoolId &&
          j.jobType === jobType &&
          j.idempotencyKey === options.idempotencyKey &&
          ['COMPLETED', 'RUNNING', 'SKIPPED_NOT_CONFIGURED'].includes(j.status)
      );
      if (existing) {
        return { accepted: false, duplicate: true, job: existing };
      }
    }

    // Overlap lock preventing concurrent runs of the same job type + tenant scope
    if (this.activeLocks.has(lockKey)) {
      const now = new Date().toISOString();
      const lockedRecord: BackgroundJobRecord = {
        jobId: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        jobType,
        schoolId,
        correlationId,
        idempotencyKey: options.idempotencyKey,
        status: 'FAILED',
        failureClass: 'CONCURRENCY_CONFLICT',
        attempts: 0,
        maxAttempts,
        nextRetryAt: null,
        startedAt: now,
        completedAt: now,
        durationMs: 0,
        triggeredBy: options.triggeredBy || 'system',
        triggerSource: options.triggerSource || 'MANUAL',
        summary: `Skipped overlapping execution: lock '${lockKey}' is already active.`,
        errorMessage: 'Concurrent job run rejected by overlap lock.',
      };
      this.persistJobRecord(lockedRecord);
      return { accepted: false, locked: true, job: lockedRecord };
    }

    this.activeLocks.add(lockKey);
    const startMs = Date.now();
    const jobId = `job-${startMs}-${Math.random().toString(36).slice(2, 6)}`;
    const startedAt = new Date(startMs).toISOString();

    const record: BackgroundJobRecord = {
      jobId,
      jobType,
      schoolId,
      correlationId,
      idempotencyKey: options.idempotencyKey,
      status: 'RUNNING',
      failureClass: 'NONE',
      attempts: 1,
      maxAttempts,
      nextRetryAt: null,
      startedAt,
      completedAt: null,
      durationMs: 0,
      triggeredBy: options.triggeredBy || 'system',
      triggerSource: options.triggerSource || 'MANUAL',
      summary: 'Executing job...',
      metadata: options.payload ? { handlerName: options.payload.handlerName } : undefined,
    };

    const skipNoOpPersist = Boolean(options.suppressNoOpJsonPersist);
    if (!skipNoOpPersist) {
      this.persistJobRecord(record);
    }

    try {
      const res = await this.dispatchHandler(jobType, {
        jobId,
        schoolId,
        correlationId,
        attempt: 1,
        payload: options.payload,
        force: options.force,
      });

      const doneMs = Date.now();
      record.durationMs = doneMs - startMs;
      record.completedAt = new Date(doneMs).toISOString();
      record.summary = res.summary;
      record.failureClass = res.failureClass || 'NONE';
      record.errorMessage = res.errorMessage;
      record.metadata = { ...(record.metadata || {}), ...(res.metadata || {}) };

      if (res.status === 'FAILED' && res.retryable) {
        if (record.attempts < record.maxAttempts) {
          record.status = 'RETRY_PENDING';
          record.nextRetryAt = computeBackoffIso(record.attempts);
        } else {
          record.status = 'DEAD_LETTER';
          record.nextRetryAt = null;
        }
      } else {
        record.status = res.status;
      }

      if (record.status === 'FAILED' || record.status === 'DEAD_LETTER') {
        this.lastError = {
          at: record.completedAt,
          message: record.errorMessage || record.summary,
          jobType,
        };
      }

      const isNoOpSchedulerPass =
        skipNoOpPersist &&
        (record.status === 'SKIPPED_NOT_CONFIGURED' ||
          (record.status === 'COMPLETED' &&
            !record.metadata?.backupId &&
            !record.metadata?.processed &&
            !record.metadata?.conflicts &&
            !record.metadata?.reconciled));
      if (!isNoOpSchedulerPass) {
        this.persistJobRecord(record);
      }
      return { accepted: true, job: { ...record, metadata: record.metadata ? { ...record.metadata } : undefined } };
    } catch (err: any) {
      const doneMs = Date.now();
      record.durationMs = doneMs - startMs;
      record.completedAt = new Date(doneMs).toISOString();
      record.errorMessage = String(err?.message || 'Unexpected job error').slice(0, 400);
      record.failureClass = 'TRANSIENT_ERROR';
      if (record.attempts < record.maxAttempts) {
        record.status = 'RETRY_PENDING';
        record.nextRetryAt = computeBackoffIso(record.attempts);
        record.summary = `Attempt ${record.attempts}/${record.maxAttempts} failed; queued for retry.`;
      } else {
        record.status = 'DEAD_LETTER';
        record.nextRetryAt = null;
        record.summary = `Exhausted ${record.maxAttempts} attempts; moved to DEAD_LETTER queue.`;
      }
      this.lastError = { at: record.completedAt, message: record.errorMessage, jobType };
      this.persistJobRecord(record);
      return { accepted: true, job: { ...record, metadata: record.metadata ? { ...record.metadata } : undefined } };
    } finally {
      this.activeLocks.delete(lockKey);
    }
  }

  /**
   * Manually or automatically retry a FAILED, RETRY_PENDING, or DEAD_LETTER job
   * respecting tenant isolation and bounded maxAttempts (unless explicit manual forceRetry).
   */
  public async retryJob(
    jobId: string,
    schoolId: string,
    actor: string,
    opts?: { forceManualOverride?: boolean }
  ): Promise<{ ok: boolean; status: number; error?: string; job?: BackgroundJobRecord }> {
    const dbSnap = readServerDB();
    const list: BackgroundJobRecord[] = Array.isArray((dbSnap as any).backgroundJobs)
      ? (dbSnap as any).backgroundJobs
      : [];
    const found = list.find(
      (j) => j.jobId === jobId && (j.schoolId === schoolId || j.schoolId === 'GLOBAL')
    );
    const existing: BackgroundJobRecord | undefined = found
      ? { ...found, metadata: found.metadata ? { ...found.metadata } : undefined }
      : undefined;
    if (!existing) {
      return { ok: false, status: 404, error: 'Background job not found in your institution.' };
    }
    if (!['FAILED', 'RETRY_PENDING', 'DEAD_LETTER'].includes(existing.status)) {
      return {
        ok: false,
        status: 409,
        error: `Job with status '${existing.status}' cannot be retried.`,
      };
    }

    const effectiveMax = opts?.forceManualOverride
      ? Math.max(existing.maxAttempts, existing.attempts + 1)
      : existing.maxAttempts;
    if (existing.attempts >= effectiveMax) {
      existing.status = 'DEAD_LETTER';
      existing.nextRetryAt = null;
      this.persistJobRecord(existing);
      return {
        ok: false,
        status: 409,
        error: `Job '${jobId}' reached maxAttempts (${existing.maxAttempts}) and is in DEAD_LETTER review.`,
        job: existing,
      };
    }

    const lockKey = `${existing.jobType}:${existing.schoolId}${
      existing.metadata?.handlerName ? `:${existing.metadata.handlerName}` : ''
    }`;
    if (this.activeLocks.has(lockKey)) {
      return {
        ok: false,
        status: 409,
        error: `Job '${existing.jobType}' is already running (overlap lock active).`,
      };
    }

    this.activeLocks.add(lockKey);
    const startMs = Date.now();
    existing.attempts += 1;
    existing.status = 'RUNNING';
    existing.triggerSource = 'RETRY';
    existing.triggeredBy = actor;
    existing.nextRetryAt = null;
    this.persistJobRecord(existing);

    try {
      const res = await this.dispatchHandler(existing.jobType, {
        jobId: existing.jobId,
        schoolId: existing.schoolId,
        correlationId: existing.correlationId,
        attempt: existing.attempts,
        payload: existing.metadata,
        force: true,
      });

      const doneMs = Date.now();
      existing.durationMs = doneMs - startMs;
      existing.completedAt = new Date(doneMs).toISOString();
      existing.summary = res.summary;
      existing.failureClass = res.failureClass || 'NONE';
      existing.errorMessage = res.errorMessage;
      existing.metadata = { ...(existing.metadata || {}), ...(res.metadata || {}) };

      if (res.status === 'FAILED' && res.retryable) {
        if (existing.attempts < effectiveMax) {
          existing.status = 'RETRY_PENDING';
          existing.nextRetryAt = computeBackoffIso(existing.attempts);
        } else {
          existing.status = 'DEAD_LETTER';
          existing.nextRetryAt = null;
        }
      } else {
        existing.status = res.status;
      }

      this.persistJobRecord(existing);
      this.appendJobAudit(
        existing.schoolId,
        actor,
        'BACKGROUND_JOB_RETRIED',
        `Retried job ${existing.jobId} (${existing.jobType}) attempt ${existing.attempts}/${effectiveMax}: status=${existing.status}.`,
        existing.correlationId
      );
      return { ok: true, status: 200, job: existing };
    } catch (err: any) {
      const doneMs = Date.now();
      existing.durationMs = doneMs - startMs;
      existing.completedAt = new Date(doneMs).toISOString();
      existing.errorMessage = String(err?.message || 'Retry failed').slice(0, 400);
      existing.failureClass = 'TRANSIENT_ERROR';
      if (existing.attempts < effectiveMax) {
        existing.status = 'RETRY_PENDING';
        existing.nextRetryAt = computeBackoffIso(existing.attempts);
      } else {
        existing.status = 'DEAD_LETTER';
        existing.nextRetryAt = null;
      }
      this.persistJobRecord(existing);
      return { ok: true, status: 200, job: existing };
    } finally {
      this.activeLocks.delete(lockKey);
    }
  }

  private async dispatchHandler(
    jobType: BackgroundJobType,
    ctx: {
      jobId: string;
      schoolId: string;
      correlationId: string;
      attempt: number;
      payload?: Record<string, any>;
      force?: boolean;
    }
  ): Promise<JobHandlerResult> {
    if (jobType === 'CUSTOM') {
      const handlerName = String(ctx.payload?.handlerName || '');
      const fn = this.customHandlers.get(handlerName);
      if (!fn) {
        return {
          status: 'FAILED',
          failureClass: 'VALIDATION_ERROR',
          retryable: false,
          summary: `No custom handler registered for '${handlerName}'.`,
          errorMessage: 'UNKNOWN_CUSTOM_HANDLER',
        };
      }
      return fn(ctx);
    }
    switch (jobType) {
      case 'SCHEDULED_BACKUP':
        return this.handleScheduledBackup(ctx);
      case 'COMMUNICATION_RETRY_SWEEP':
        return this.handleCommunicationRetrySweep(ctx);
      case 'PAYMENT_RECONCILIATION_POLL':
        return this.handlePaymentReconciliationPoll();
      case 'RETENTION_POLICY_AUDIT':
        return this.handleRetentionPolicyAudit(ctx.schoolId);
      case 'OFFLINE_SYNC_RECONCILE':
        return this.handleOfflineSyncReconcile();
      case 'SUBSCRIPTION_LIFECYCLE_AUDIT':
        return this.handleSubscriptionLifecycleAudit();
      default:
        return {
          status: 'FAILED',
          failureClass: 'VALIDATION_ERROR',
          retryable: false,
          summary: `Unsupported job type '${String(jobType)}'.`,
        };
    }
  }

  /**
   * Main recurring tick — protected by an overlap guard so long ticks never stack.
   */
  public async runScheduledJobs(): Promise<void> {
    if (this.isTickRunning) {
      return;
    }
    this.isTickRunning = true;
    this.lastRunAt = new Date().toISOString();
    this.jobCount++;

    try {
      await this.executeJob('PAYMENT_RECONCILIATION_POLL', {
        triggerSource: 'SCHEDULER',
        triggeredBy: 'scheduler',
        maxAttempts: 2,
        suppressNoOpJsonPersist: true,
      });
      await this.executeJob('SUBSCRIPTION_LIFECYCLE_AUDIT', {
        triggerSource: 'SCHEDULER',
        triggeredBy: 'scheduler',
        maxAttempts: 1,
        suppressNoOpJsonPersist: true,
      });
      await this.executeJob('OFFLINE_SYNC_RECONCILE', {
        triggerSource: 'SCHEDULER',
        triggeredBy: 'scheduler',
        maxAttempts: 2,
        suppressNoOpJsonPersist: true,
      });
      await this.executeJob('COMMUNICATION_RETRY_SWEEP', {
        triggerSource: 'SCHEDULER',
        triggeredBy: 'scheduler',
        maxAttempts: 1,
        suppressNoOpJsonPersist: true,
      });
      await this.executeJob('SCHEDULED_BACKUP', {
        triggerSource: 'SCHEDULER',
        triggeredBy: 'scheduler',
        maxAttempts: 2,
        suppressNoOpJsonPersist: true,
      });
      await this.executeJob('RETENTION_POLICY_AUDIT', {
        triggerSource: 'SCHEDULER',
        triggeredBy: 'scheduler',
        maxAttempts: 1,
        suppressNoOpJsonPersist: true,
      });
      await this.processDueRetries();
    } catch (err: any) {
      console.error('Error during scheduled background job pass:', err.message);
    } finally {
      this.isTickRunning = false;
    }
  }

  private async processDueRetries(): Promise<void> {
    const db = readServerDB();
    const list: BackgroundJobRecord[] = Array.isArray((db as any).backgroundJobs)
      ? (db as any).backgroundJobs
      : [];
    const nowMs = Date.now();
    const due = list
      .filter(
        (j) =>
          j.status === 'RETRY_PENDING' &&
          j.nextRetryAt &&
          Date.parse(j.nextRetryAt) <= nowMs &&
          j.attempts < j.maxAttempts
      )
      .slice(0, 5);
    for (const job of due) {
      await this.retryJob(job.jobId, job.schoolId, 'scheduler');
    }
  }

  /**
   * Automated encrypted backup execution.
   * - Respects schedule frequency unless force=true.
   * - Fails closed when BACKUP_ENCRYPTION_KEY (<32 chars) is unset & records failure alert.
   * - Verifies decrypt + SHA-256 before recording metadata.
   * - Tags honest LOCAL_ONLY / OFFSITE_PENDING_VERIFICATION tier.
   * - Never deletes the only valid backup (retention preview only).
   */
  private async handleScheduledBackup(ctx: {
    schoolId: string;
    correlationId: string;
    force?: boolean;
  }): Promise<JobHandlerResult> {
    const db = readServerDB();
    const schedule = db.settings?.backupSchedule;
    const intervalMs = getScheduleIntervalMs(schedule?.frequency);

    if (!ctx.force && Array.isArray(db.backupHistory) && db.backupHistory.length > 0) {
      const latest = db.backupHistory.find((b: any) => b?.encrypted && b?.verified);
      if (latest?.createdAt) {
        const elapsed = Date.now() - Date.parse(latest.createdAt);
        if (elapsed >= 0 && elapsed < intervalMs) {
          return {
            status: 'COMPLETED',
            failureClass: 'NONE',
            summary: `Scheduled backup not due yet (frequency=${schedule?.frequency || 'Daily'}).`,
            metadata: {
              skippedNotDue: true,
              lastBackupId: latest.backupId,
              offsiteStatus: getOffsiteBackupConfiguration().status,
            },
          };
        }
      }
    }

    const encryptionKey = (process.env.BACKUP_ENCRYPTION_KEY || '').trim();
    if (encryptionKey.length < 32) {
      mutateServerDB((mDb) => {
        recordBackupFailureAlert(
          mDb,
          'ENCRYPT',
          'Scheduled backup failed closed: BACKUP_ENCRYPTION_KEY (minimum 32 chars) is not configured.'
        );
      });
      return {
        status: 'SKIPPED_NOT_CONFIGURED',
        failureClass: 'ENCRYPTION_KEY_MISSING',
        retryable: false,
        summary: 'Scheduled backup skipped safely: BACKUP_ENCRYPTION_KEY (32+ chars) not configured.',
        errorMessage: 'BACKUP_ENCRYPTION_KEY_MISSING',
        metadata: {
          encryptionKeyConfigured: false,
          offsiteStatus: getOffsiteBackupConfiguration().status,
          automatedCloudBackupActive: false,
        },
      };
    }

    try {
      const envelope = createEncryptedLosslessBackup(db, encryptionKey, {
        isProtectedBaseline: false,
      });
      const verified = decryptAndVerifyEncryptedBackup(envelope, encryptionKey);
      const inventoryEntry = buildBackupInventoryEntry(envelope);
      const offsite = getOffsiteBackupConfiguration();
      const maxRetained = Math.max(1, Number(schedule?.maxRetainedNonProtected ?? 14));

      const retentionPreview = mutateServerDB((mDb) => {
        if (!Array.isArray(mDb.backupHistory)) mDb.backupHistory = [];
        mDb.backupHistory.unshift({
          ...inventoryEntry,
          sha256Checksum: envelope.plaintextSha256,
          verified: verified.integrity.checksumValid,
          encrypted: true,
          algorithm: envelope.algorithm,
          restoreTested: false,
          restoreTestedAt: null,
          version: '28.0.0',
          schemaVersion: '2026.28.0',
          triggerSource: ctx.force ? 'MANUAL_JOB' : 'SCHEDULED_JOB',
          correlationId: ctx.correlationId,
        });

        const preview = evaluateBackupRetentionPreview(
          mDb.backupHistory.map((b: any) => ({
            backupId: b.backupId,
            createdAt: b.createdAt,
            plaintextSha256: b.sha256Checksum || '',
            keyCount: b.keyCount || 0,
            encryptedApproxBytes: b.encryptedApproxBytes || 0,
            isProtectedBaseline: Boolean(b.isProtectedBaseline),
            storageTier: b.storageTier || 'LOCAL_ONLY',
          })),
          maxRetained
        );
        // SAFETY: Never auto-delete backups, especially never delete the only valid backup.
        if (!Array.isArray(mDb.auditLogs)) mDb.auditLogs = [];
        mDb.auditLogs.unshift({
          id: `audit-bk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          schoolId: ctx.schoolId === 'GLOBAL' ? mDb.schoolProfile?.id || 'system' : ctx.schoolId,
          timestamp: new Date().toISOString(),
          userId: 'scheduler',
          username: 'BackgroundWorker',
          userRole: 'SystemWorker',
          action: 'SCHEDULED_ENCRYPTED_BACKUP',
          target: envelope.backupId,
          details: `Encrypted backup ${envelope.backupId} created & decrypt-verified (tier=${inventoryEntry.storageTier}, restoreTested=false, offsite=${offsite.status}, retainKeep=${preview.keepIds.length}).`,
        });
        return preview;
      });

      return {
        status: 'COMPLETED',
        failureClass: 'NONE',
        summary: `Encrypted backup ${envelope.backupId} verified (${inventoryEntry.storageTier}; restore drill pending).`,
        metadata: {
          backupId: envelope.backupId,
          plaintextSha256: envelope.plaintextSha256,
          keyCount: envelope.keyCount,
          storageTier: inventoryEntry.storageTier,
          offsiteStatus: offsite.status,
          restoreTested: false,
          encryptedApproxBytes: inventoryEntry.encryptedApproxBytes,
          retentionKeepCount: retentionPreview.keepIds.length,
          retentionPruneCandidateCount: retentionPreview.pruneIds.length,
          deletedAnyBackup: false,
        },
      };
    } catch (err: any) {
      mutateServerDB((mDb) => {
        recordBackupFailureAlert(mDb, 'CREATE', err?.message || 'Scheduled backup error');
      });
      return {
        status: 'FAILED',
        failureClass: 'TRANSIENT_ERROR',
        retryable: true,
        summary: 'Scheduled encrypted backup execution failed.',
        errorMessage: String(err?.message || 'Unknown backup error').slice(0, 300),
      };
    }
  }

  /**
   * Honest communication retry sweep — never fakes delivery when provider is unconfigured.
   */
  private async handleCommunicationRetrySweep(ctx: { schoolId: string }): Promise<JobHandlerResult> {
    const providers = getExternalProviderStatuses().providers;
    const providerMap = new Map(providers.map((p) => [p.id, p.state]));
    const db = readServerDB();
    const list: any[] = Array.isArray((db as any).communicationMessages)
      ? (db as any).communicationMessages
      : [];
    const scoped =
      ctx.schoolId === 'GLOBAL' ? list : list.filter((m) => m.schoolId === ctx.schoolId);
    const pending = scoped.filter((m) => m.deliveryStatus === 'RETRY_PENDING');
    const unconfiguredCount = scoped.filter(
      (m) => m.deliveryStatus === 'PROVIDER_NOT_CONFIGURED'
    ).length;

    let checkedCount = 0;
    let movedToUnconfigured = 0;
    if (pending.length > 0) {
      mutateServerDB((mDb) => {
        const msgs: any[] = Array.isArray((mDb as any).communicationMessages)
          ? (mDb as any).communicationMessages
          : [];
        for (const msg of msgs) {
          if (ctx.schoolId !== 'GLOBAL' && msg.schoolId !== ctx.schoolId) continue;
          if (msg.deliveryStatus !== 'RETRY_PENDING') continue;
          checkedCount++;
          const key =
            msg.channel === 'SMS'
              ? 'SMS_PROVIDER'
              : msg.channel === 'WHATSAPP'
                ? 'WHATSAPP_BUSINESS'
                : msg.channel === 'USSD'
                  ? 'USSD_GATEWAY'
                  : 'EMAIL_PROVIDER';
          const state = providerMap.get(key) || 'NOT_CONFIGURED';
          msg.providerStatus = state;
          if (state === 'NOT_CONFIGURED') {
            msg.deliveryStatus = 'PROVIDER_NOT_CONFIGURED';
            movedToUnconfigured++;
          }
          msg.lastAttemptAt = new Date().toISOString();
        }
      });
    }

    const anyConfigured = Array.from(providerMap.entries())
      .filter(([k]) => ['SMS_PROVIDER', 'WHATSAPP_BUSINESS', 'USSD_GATEWAY', 'EMAIL_PROVIDER'].includes(k))
      .some(([, v]) => v !== 'NOT_CONFIGURED');

    return {
      status: anyConfigured ? 'COMPLETED' : 'SKIPPED_NOT_CONFIGURED',
      failureClass: anyConfigured ? 'NONE' : 'PROVIDER_NOT_CONFIGURED',
      summary: anyConfigured
        ? `Checked ${checkedCount} retry-pending message(s); ${movedToUnconfigured} downgraded to PROVIDER_NOT_CONFIGURED.`
        : `No external communication providers configured (${unconfiguredCount} queued/unconfigured message(s) remain unsent — no simulated delivery).`,
      metadata: {
        retryPendingChecked: checkedCount,
        movedToUnconfigured,
        providerNotConfiguredCount: unconfiguredCount,
        simulatedDelivery: false,
      },
    };
  }

  /**
   * Reconcile pending Pesapal orders only if credentials are configured.
   */
  private async handlePaymentReconciliationPoll(): Promise<JobHandlerResult> {
    const config = pesapalProvider.getConfig();
    if (!config.consumerKey || !config.consumerSecret) {
      return {
        status: 'SKIPPED_NOT_CONFIGURED',
        failureClass: 'PROVIDER_NOT_CONFIGURED',
        summary: 'Pesapal polling skipped: provider credentials are not configured.',
        metadata: { paymentsEnabled: process.env.PAYMENTS_ENABLED === 'true' },
      };
    }

    const records = pesapalProvider.getAllPayments();
    const pendingRecords = records.filter(
      (r) => r.status === 'PENDING' || r.status === 'PROCESSING' || r.status === 'CREATED'
    );
    let reconciled = 0;
    let errors = 0;

    for (const record of pendingRecords) {
      if (!record.pesapalTrackingId) continue;
      const ageMs = Date.now() - new Date(record.createdAt).getTime();
      if (ageMs > 90_000 && ageMs < 86_400_000 * 3) {
        try {
          const verification = await pesapalProvider.verifyAndProcessTransaction(
            record.pesapalTrackingId,
            record.merchantReference,
            'RECONCILIATION'
          );
          if (verification.status === 'COMPLETED') reconciled++;
        } catch {
          errors++;
        }
      }
    }

    return {
      status: errors > 0 && reconciled === 0 ? 'FAILED' : 'COMPLETED',
      failureClass: errors > 0 ? 'TRANSIENT_ERROR' : 'NONE',
      retryable: errors > 0,
      summary: `Polled ${pendingRecords.length} pending payment(s): ${reconciled} reconciled, ${errors} error(s).`,
      metadata: { pendingChecked: pendingRecords.length, reconciled, errors },
    };
  }

  /**
   * Read-only financial retention compliance check (never deletes records).
   */
  private async handleRetentionPolicyAudit(schoolId: string): Promise<JobHandlerResult> {
    const db = readServerDB();
    const payments = (db.paymentRecords || []).filter(
      (p: any) => schoolId === 'GLOBAL' || p.schoolId === schoolId
    );
    const receipts = (db.feeReceipts || []).filter(
      (r: any) => schoolId === 'GLOBAL' || r.schoolId === schoolId
    );
    const autoDeleteEnabled = Boolean(db.settings?.retentionPolicy?.autoDeleteFinancialRecords);
    return {
      status: autoDeleteEnabled ? 'FAILED' : 'COMPLETED',
      failureClass: autoDeleteEnabled ? 'VALIDATION_ERROR' : 'NONE',
      retryable: false,
      summary: autoDeleteEnabled
        ? 'WARNING: autoDeleteFinancialRecords is enabled — financial records must remain locked for 7-year retention.'
        : `Retention guard intact: ${payments.length} payment(s) and ${receipts.length} receipt(s) protected (zero deletions).`,
      metadata: {
        autoDeleteFinancialRecords: autoDeleteEnabled,
        protectedPaymentRecords: payments.length,
        protectedFeeReceipts: receipts.length,
        minimumRetentionYears: 7,
      },
    };
  }

  /**
   * Audit school subscription lifecycles read-only.
   */
  private async handleSubscriptionLifecycleAudit(): Promise<JobHandlerResult> {
    const db = readServerDB();
    let expiringSoon = 0;
    if (db.schoolProfile && db.schoolProfile.subscription) {
      const sub = db.schoolProfile.subscription;
      if (sub.status === 'ACTIVE' && sub.currentPeriodEnd) {
        const daysLeft = Math.ceil(
          (new Date(sub.currentPeriodEnd).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
        );
        if (daysLeft <= 3 && daysLeft >= 0) {
          expiringSoon++;
        }
      }
    }
    return {
      status: 'COMPLETED',
      failureClass: 'NONE',
      summary: `Subscription lifecycle check completed (${expiringSoon} expiring within 3 days).`,
      metadata: { expiringSoon },
    };
  }

  /**
   * Conflict-safe offline sync queue processing.
   * Never silently overwrites newer server records: items whose clientUpdatedAt is
   * older than the current server record updatedAt are moved to CONFLICT_REVIEW.
   */
  private async handleOfflineSyncReconcile(): Promise<JobHandlerResult> {
    let processed = 0;
    let conflicts = 0;
    let totalPending = 0;

    mutateServerDB((db) => {
      if (!Array.isArray(db.syncQueue) || db.syncQueue.length === 0) return;
      const now = new Date().toISOString();
      for (const item of db.syncQueue) {
        if (item.status !== 'PENDING') continue;
        totalPending++;

        const serverUpdatedAt = findServerRecordUpdatedAt(db, item);
        const clientUpdatedAt = item.clientUpdatedAt || item.payload?.updatedAt || null;

        if (
          serverUpdatedAt &&
          clientUpdatedAt &&
          Date.parse(clientUpdatedAt) < Date.parse(serverUpdatedAt)
        ) {
          item.status = 'CONFLICT_REVIEW';
          item.conflictDetectedAt = now;
          item.conflictReason = `Server record (${serverUpdatedAt}) is newer than offline item (${clientUpdatedAt}). Silent overwrite prevented.`;
          if (!Array.isArray(db.conflictRecords)) db.conflictRecords = [];
          db.conflictRecords.unshift({
            id: `conflict-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            syncItemId: item.id || null,
            collection: item.collection || item.entityType || 'unknown',
            recordId: item.recordId || item.entityId || null,
            clientUpdatedAt,
            serverUpdatedAt,
            status: 'OPEN_MANUAL_REVIEW',
            detectedAt: now,
          });
          conflicts++;
        } else {
          item.status = 'PROCESSED';
          item.processedAt = now;
          processed++;
        }
      }
    });

    return {
      status: 'COMPLETED',
      failureClass: 'NONE',
      summary: `Offline sync pass: ${totalPending} pending, ${processed} processed, ${conflicts} flagged CONFLICT_REVIEW.`,
      metadata: { totalPending, processed, conflicts },
    };
  }
}

export const backgroundWorker = new BackgroundWorkerService();
