import { Router, type Request, type Response } from 'express';
import { readServerDB, mutateServerDB } from '../db/store';
import { checkPostgresHealth, getPostgresPoolDiagnostics } from '../db/postgresStore';
import { validateEnvironment } from '../config/environmentValidator';
import { pesapalProvider } from '../services/pesapalService';
import { healthMonitor } from '../services/healthMonitor';
import { resilienceEngine } from '../services/resilienceEngine';
import { getExternalProviderStatuses } from '../services/providerRegistry';
import { getAiProviderHealth } from '../services/aiProviderService';
import { getObjectStorageStatus } from '../services/objectStorageService';
import { getMalwareScannerStatus } from '../services/malwareScannerService';
import { backgroundWorker, type BackgroundJobType } from '../services/backgroundWorker';
import { getOffsiteBackupConfiguration } from '../services/backupOperationsService';
import { resolveTrustedLedgerScope } from '../services/paymentErrorContract';
import { getStorageControlConfig, resolveStorageDecision } from '../db/relational/storageEngine';
import { SCHOOLSOUL_RELEASE_MANIFEST } from '../config/version';
import {
  requireAuth,
  requireRoles,
  resolveTenantSchoolId,
  belongsToTenant,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';

const router = Router();

// Startup timestamp
const startTime = Date.now();

/**
 * Standard Liveness Health Check: /health & /api/health
 * Returns operational status, uptime, memory, version, and sanitized environment state.
 */
router.get(['/health', '/api/health'], async (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const envReport = validateEnvironment();
  const pgHealth = await checkPostgresHealth();
  const uptimeSeconds = Math.floor((Date.now() - startTime) / 1000);
  const role = String(req.user?.role || '').toLowerCase();
  const isPrivileged = Boolean(
    req.user?.id &&
      ['administrator', 'super administrator', 'school owner', 'head teacher', 'headteacher', 'ict administrator', 'ict officer'].includes(role)
  );

  res.json({
    status: 'online',
    system: 'SchoolSoul Production Operating System',
    version: SCHOOLSOUL_RELEASE_MANIFEST.version,
    schemaVersion: SCHOOLSOUL_RELEASE_MANIFEST.schemaVersion,
    relationalSchemaVersion: SCHOOLSOUL_RELEASE_MANIFEST.relationalSchemaVersion,
    buildIdentifier: SCHOOLSOUL_RELEASE_MANIFEST.buildIdentifier,
    freezeStatus: SCHOOLSOUL_RELEASE_MANIFEST.freezeStatus,
    migrationCount: SCHOOLSOUL_RELEASE_MANIFEST.migrationCount,
    expectedPostgresTables: SCHOOLSOUL_RELEASE_MANIFEST.postgresTables,
    expectedForceRlsTables: SCHOOLSOUL_RELEASE_MANIFEST.postgresForceRlsTables,
    cutoverPermitted: SCHOOLSOUL_RELEASE_MANIFEST.cutoverPermitted,
    liveSettlementEnabled: SCHOOLSOUL_RELEASE_MANIFEST.liveSettlementEnabled,
    uptimeSeconds,
    environment: envReport.nodeEnv,
    timestamp: new Date().toISOString(),
    schoolConfigured: Boolean(db.schoolProfile && db.schoolProfile.isConfigured),
    database: {
      type: envReport.databaseType,
      connected: pgHealth.connected || envReport.databaseType === 'LocalPersistentStore',
      postgresActive: pgHealth.connected,
      poolActive: pgHealth.poolActive,
    },
    pesapalGateway: {
      environment: envReport.pesapal.environment,
      status: envReport.pesapal.status,
      paymentsEnabled: envReport.pesapal.paymentsEnabled,
      ipnConfigured: envReport.pesapal.ipnConfigured,
      ipnIdMasked: isPrivileged ? envReport.pesapal.ipnIdMasked : undefined,
    },
    ...(isPrivileged
      ? {
          stats: {
            studentsCount: db.students?.length || 0,
            usersCount: db.users?.length || 0,
            rolesCount: db.roles?.length || 0,
            auditLogsCount: db.auditLogs?.length || 0,
            financialRecordsCount: db.paymentRecords?.length || 0,
          },
          memory: {
            rssMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
            heapUsedMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
          },
        }
      : {}),
  });
});

/**
 * Readiness Probe: /ready & /api/ready
 * Used by Render / container orchestrators to verify traffic can be received.
 */
router.get(['/ready', '/api/ready'], async (req: Request, res: Response) => {
  try {
    const pgHealth = await checkPostgresHealth();
    const envReport = validateEnvironment();
    const storageDecision = resolveStorageDecision(getStorageControlConfig());

    if (
      storageDecision.activeEngine === 'POSTGRES_UNAVAILABLE_FAIL_CLOSED' ||
      ((storageDecision.activeEngine === 'POSTGRES_RELATIONAL' || envReport.databaseType === 'PostgreSQL') &&
        !pgHealth.connected &&
        !storageDecision.allowJsonFallback)
    ) {
      return res.status(503).json({
        ready: false,
        status: 'DEGRADED',
        activeEngine: storageDecision.activeEngine,
        allowJsonFallback: false,
        error: 'PostgreSQL is required but unavailable. Silent JSON fallback is disabled.',
      });
    }

    res.json({
      ready: true,
      status: 'READY',
      activeEngine: storageDecision.activeEngine,
      timestamp: new Date().toISOString(),
      service: 'SchoolSoul Web Service',
    });
  } catch (err: any) {
    res.status(503).json({
      ready: false,
      status: 'UNAVAILABLE',
      error: 'Readiness probe failed.',
    });
  }
});

/**
 * Pesapal Diagnostics & Connectivity Health Check: /api/payments/pesapal/health
 */
router.get(['/payments/pesapal/health', '/billing/pesapal/health'], async (req: AuthenticatedRequest, res: Response) => {
  try {
    const status = await pesapalProvider.getHealthStatus();
    const role = String(req.user?.role || '').toLowerCase();
    const isAdmin = Boolean(
      req.user?.id &&
        ['administrator', 'super administrator', 'school owner', 'head teacher', 'headteacher', 'ict administrator', 'bursar'].includes(role)
    );
    if (!isAdmin) {
      return res.json({
        environment: status.environment,
        paymentsEnabled: status.paymentsEnabled,
        credentialsConfigured: status.credentialsConfigured,
        ipnConfigured: status.ipnConfigured,
        status: status.status,
      });
    }
    res.json(status);
  } catch (err: any) {
    res.status(500).json({
      error: 'Pesapal health check evaluation failed',
    });
  }
});

/**
 * V5 Comprehensive Health Diagnostics: /api/health/diagnostics
 * Adaptive polling with full component breakdown
 */
router.get(
  '/health/diagnostics',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'ICT Administrator', 'ICT Officer', 'Super Administrator'),
  async (req: Request, res: Response) => {
  try {
    const force = req.query.force === 'true';
    const report = await healthMonitor.getHealthReport(force);
    res.json(report);
  } catch (err: any) {
    res.status(500).json({ error: err.message, code: 'DIAGNOSTICS_FAILED' });
  }
});

/**
 * V5 Controlled Self-Healing Trigger: /api/health/self-heal
 * Executes safe Level 1 repairs with verification
 */
router.post('/health/self-heal', requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'ICT Administrator', 'Super Administrator'), async (req: Request, res: Response) => {
  try {
    const { scope } = req.body || {};

    const events = [];
    if (!scope || scope === 'all' || scope === 'cache') {
      const cacheEvent = await resilienceEngine.healCorruptedCache();
      events.push(cacheEvent);
    }
    if (!scope || scope === 'all' || scope === 'worker') {
      const workerEvent = resilienceEngine.healBackgroundWorker();
      events.push(workerEvent);
    }
    if (!scope || scope === 'all' || scope === 'queue') {
      const queueEvent = resilienceEngine.healStuckSyncQueue();
      events.push(queueEvent);
    }
    if (!scope || scope === 'all' || scope === 'storage') {
      const storageEvent = resilienceEngine.healTemporaryStorageDebris();
      events.push(storageEvent);
    }

    res.json({
      success: true,
      healedEventsCount: events.length,
      events,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message, code: 'SELF_HEAL_FAILED' });
  }
});

/**
 * V5 Query Self-Healing Events Log: /api/health/healing-events
 */
router.get(
  '/health/healing-events',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'ICT Administrator', 'ICT Officer', 'Super Administrator'),
  (req: Request, res: Response) => {
  try {
    const events = resilienceEngine.getHealingEvents(100);
    res.json({
      success: true,
      count: events.length,
      events,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get(
  '/health/providers',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'ICT Administrator', 'ICT Officer', 'Super Administrator', 'Bursar'),
  async (_req: Request, res: Response) => {
    try {
      const pgHealth = await checkPostgresHealth();
      const pgDiag = getPostgresPoolDiagnostics();
      const ext = getExternalProviderStatuses();
      res.json({
        success: true,
        evaluatedAt: new Date().toISOString(),
        paymentsEnabled: process.env.PAYMENTS_ENABLED === 'true',
        externalProviders: ext.providers,
        ai: getAiProviderHealth(),
        objectStorage: getObjectStorageStatus(),
        malwareScanner: getMalwareScannerStatus(),
        database: {
          postgresConnected: pgHealth.connected,
          ...pgDiag,
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: 'Provider diagnostics unavailable', code: 'PROVIDER_DIAGNOSTICS_FAILED' });
    }
  }
);

type ControlPlaneState =
  | 'ACTIVE'
  | 'HEALTHY'
  | 'DEGRADED'
  | 'NOT_CONFIGURED'
  | 'BLOCKED'
  | 'FAILED'
  | 'UNKNOWN';

const CONTROL_PLANE_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'ICT Administrator',
  'ICT Officer',
  'Super Administrator',
  'Bursar',
] as const;

const TRIGGERABLE_JOB_TYPES = new Set<BackgroundJobType>([
  'SCHEDULED_BACKUP',
  'COMMUNICATION_RETRY_SWEEP',
  'PAYMENT_RECONCILIATION_POLL',
  'RETENTION_POLICY_AUDIT',
  'OFFLINE_SYNC_RECONCILE',
  'SUBSCRIPTION_LIFECYCLE_AUDIT',
]);

function mapProviderToControlState(rawState?: string): ControlPlaneState {
  const st = String(rawState || '').toUpperCase();
  if (st === 'ACTIVE' || st === 'CONFIGURED_READY' || st === 'HEALTHY') return 'ACTIVE';
  if (st === 'DEGRADED' || st === 'CONFIGURED_NOT_VERIFIED') return 'DEGRADED';
  if (st === 'BLOCKED') return 'BLOCKED';
  if (st === 'FAILED' || st === 'ERROR') return 'FAILED';
  if (st === 'NOT_CONFIGURED' || st === 'UNCONFIGURED') return 'NOT_CONFIGURED';
  return 'UNKNOWN';
}

/**
 * V51 Unified Operational Control Plane: GET /api/health/control-plane
 * Strictly role-gated, tenant-scoped, zero secrets/PII, explicit standardized states.
 */
router.get(
  '/health/control-plane',
  requireAuth,
  requireRoles(...CONTROL_PLANE_ROLES),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const pgHealth = await checkPostgresHealth();
      const pgDiag = getPostgresPoolDiagnostics();
      const storageCfg = getStorageControlConfig();
      const storageDecision = resolveStorageDecision(storageCfg);
      const extProviders = getExternalProviderStatuses();
      const aiHealth = getAiProviderHealth();
      const objStorage = getObjectStorageStatus();
      const malware = getMalwareScannerStatus();
      const offsite = getOffsiteBackupConfiguration();
      const workerStatus = backgroundWorker.getStatus(schoolId);

      // Database state
      const dbState: ControlPlaneState =
        storageDecision.activeEngine === 'POSTGRES_UNAVAILABLE_FAIL_CLOSED'
          ? 'FAILED'
          : storageDecision.activeEngine === 'POSTGRES_RELATIONAL'
            ? pgHealth.connected
              ? 'ACTIVE'
              : 'DEGRADED'
            : 'HEALTHY';

      // Backup & restore drill state
      const backupHistory: any[] = Array.isArray(db.backupHistory) ? db.backupHistory : [];
      const latestBackup = backupHistory[0] || null;
      const verifiedEncrypted = backupHistory.find((b) => b?.encrypted && b?.verified) || null;
      const latestDrill = (Array.isArray(db.v15DisasterRecoveryTests) ? db.v15DisasterRecoveryTests : [])[0] || null;
      const backupAlerts: any[] = Array.isArray((db as any).backupFailureAlerts) ? (db as any).backupFailureAlerts : [];
      const unackAlerts = backupAlerts.filter((a) => !a?.acknowledged).length;

      const backupState: ControlPlaneState = !offsite.encryptionKeyConfigured
        ? 'NOT_CONFIGURED'
        : unackAlerts > 0 && !verifiedEncrypted
          ? 'FAILED'
          : offsite.status === 'CONFIGURED_NOT_VERIFIED'
            ? 'DEGRADED'
            : 'HEALTHY';

      // Payment 3-ledger operational monitoring (strict scope classification)
      const tenantPayments = (db.paymentRecords || []).filter(
        (p: any) => belongsToTenant(p.schoolId, schoolId) || (!p.schoolId && schoolId === db.schoolProfile?.id)
      );
      const paymentMetrics = {
        paymentsEnabled: process.env.PAYMENTS_ENABLED === 'true',
        totalRecords: tenantPayments.length,
        byLedger: {
          SCHOOL_FEES: 0,
          SCHOOL_MARKET: 0,
          SAAS_SUBSCRIPTION: 0,
          UNCLASSIFIED_EXCEPTION: 0,
        },
        pendingCount: 0,
        delayedPendingCount: 0,
        failedCount: 0,
        reversedOrRefundedCount: 0,
        missingOrInvalidScopeCount: 0,
        manualReviewQueueCount: 0,
        duplicateRefCount: 0,
      };
      const seenRefs = new Map<string, number>();
      const delayThresholdMs = 24 * 60 * 60 * 1000;
      const nowMs = Date.now();
      for (const p of tenantPayments) {
        const scopeRes = resolveTrustedLedgerScope(db, {
          schoolId: p.schoolId || schoolId,
          invoiceId: p.invoiceId,
          studentId: p.studentId,
          subscriptionId: p.subscriptionId,
          marketOrderId: p.marketOrderId,
          ledgerScope: p.ledgerScope,
          paymentType: p.paymentType,
          metadata: p.metadata,
        });
        const bucket = scopeRes.ok && scopeRes.ledgerScope ? scopeRes.ledgerScope : 'UNCLASSIFIED_EXCEPTION';
        paymentMetrics.byLedger[bucket] += 1;
        if (!scopeRes.ok) {
          paymentMetrics.missingOrInvalidScopeCount += 1;
          if (!p.reconciliationResolvedAt) paymentMetrics.manualReviewQueueCount += 1;
        }
        const st = String(p.status || '').toUpperCase();
        if (['PENDING', 'PROCESSING', 'CREATED'].includes(st)) {
          paymentMetrics.pendingCount += 1;
          const age = nowMs - Date.parse(p.createdAt || '');
          if (Number.isFinite(age) && age > delayThresholdMs) paymentMetrics.delayedPendingCount += 1;
        } else if (['FAILED', 'DECLINED', 'ERROR'].includes(st)) {
          paymentMetrics.failedCount += 1;
        } else if (['REVERSED', 'REFUNDED', 'CHARGEBACK'].includes(st)) {
          paymentMetrics.reversedOrRefundedCount += 1;
        }
        const ref = String(p.providerReference || p.merchantReference || '').trim();
        if (ref) seenRefs.set(ref, (seenRefs.get(ref) || 0) + 1);
      }
      for (const count of seenRefs.values()) {
        if (count > 1) paymentMetrics.duplicateRefCount += 1;
      }

      const paymentsState: ControlPlaneState = !paymentMetrics.paymentsEnabled
        ? 'BLOCKED'
        : paymentMetrics.manualReviewQueueCount > 0 || paymentMetrics.duplicateRefCount > 0
          ? 'DEGRADED'
          : 'ACTIVE';

      // Communications operational queue
      const tenantMsgs = ((db as any).communicationMessages || []).filter((m: any) =>
        belongsToTenant(m.schoolId, schoolId)
      );
      const commQueue: Record<string, number> = {};
      for (const m of tenantMsgs) {
        const st = String(m.deliveryStatus || 'UNKNOWN').toUpperCase();
        commQueue[st] = (commQueue[st] || 0) + 1;
      }
      const commProviders = extProviders.providers.filter((p) =>
        ['SMS_PROVIDER', 'WHATSAPP_BUSINESS', 'USSD_GATEWAY', 'EMAIL_PROVIDER'].includes(p.id)
      );
      const anyCommConfigured = commProviders.some((p) => p.state !== 'NOT_CONFIGURED');
      const commState: ControlPlaneState = !anyCommConfigured
        ? 'NOT_CONFIGURED'
        : (commQueue.FAILED || 0) > 0
          ? 'DEGRADED'
          : 'ACTIVE';

      // Background jobs state
      const jobsState: ControlPlaneState =
        workerStatus.deadLetterCount > 0
          ? 'DEGRADED'
          : workerStatus.failedCount > 0
            ? 'DEGRADED'
            : workerStatus.isRunning
              ? 'ACTIVE'
              : 'HEALTHY';

      // Offline sync conflict count
      const syncQueue = Array.isArray(db.syncQueue) ? db.syncQueue : [];
      const syncConflicts = syncQueue.filter((s: any) => s?.status === 'CONFLICT_REVIEW').length;
      const syncPending = syncQueue.filter((s: any) => s?.status === 'PENDING').length;

      // Recent system errors count
      const systemErrorsCount = Array.isArray(db.systemErrors) ? db.systemErrors.length : 0;

      // Object storage & malware scanner states
      const objState: ControlPlaneState =
        (objStorage as any)?.configured || (objStorage as any)?.status === 'CONFIGURED'
          ? 'ACTIVE'
          : 'NOT_CONFIGURED';
      const malwareState: ControlPlaneState =
        (malware as any)?.configured || (malware as any)?.status === 'ACTIVE'
          ? 'ACTIVE'
          : 'NOT_CONFIGURED';
      const aiState = mapProviderToControlState((aiHealth as any)?.status || ((aiHealth as any)?.configured ? 'ACTIVE' : 'NOT_CONFIGURED'));

      const overallState: ControlPlaneState =
        dbState === 'FAILED'
          ? 'FAILED'
          : workerStatus.deadLetterCount > 0 || paymentMetrics.manualReviewQueueCount > 0 || syncConflicts > 0
            ? 'DEGRADED'
            : 'HEALTHY';

      res.json({
        success: true,
        evaluatedAt: new Date().toISOString(),
        schoolId,
        overallState,
        allowedStates: ['ACTIVE', 'HEALTHY', 'DEGRADED', 'NOT_CONFIGURED', 'BLOCKED', 'FAILED', 'UNKNOWN'],
        components: {
          database: {
            state: dbState,
            requestedMode: storageCfg.requestedMode,
            activeEngine: storageDecision.activeEngine,
            allowJsonFallback: storageDecision.allowJsonFallback,
            postgresConnected: pgHealth.connected,
            pool: pgDiag,
            expectedTables: SCHOOLSOUL_RELEASE_MANIFEST.postgresTables,
            expectedForceRlsTables: SCHOOLSOUL_RELEASE_MANIFEST.postgresForceRlsTables,
            migrationCount: SCHOOLSOUL_RELEASE_MANIFEST.migrationCount,
            cutoverPermitted: SCHOOLSOUL_RELEASE_MANIFEST.cutoverPermitted,
          },
          backup: {
            state: backupState,
            encryptionKeyConfigured: offsite.encryptionKeyConfigured,
            offsiteStatus: offsite.status,
            automatedCloudBackupActive: false,
            schedulerLoopActive: workerStatus.automatedBackupStatus.schedulerLoopActive,
            scheduleConfigured: workerStatus.automatedBackupStatus.scheduleConfigured,
            frequency: workerStatus.automatedBackupStatus.frequency,
            totalBackupsRecorded: backupHistory.length,
            lastBackupId: latestBackup?.backupId || null,
            lastBackupAt: latestBackup?.createdAt || null,
            lastBackupStorageTier: latestBackup?.storageTier || null,
            lastBackupEncrypted: Boolean(latestBackup?.encrypted),
            lastRestoreDrillAt: latestDrill?.executedAt || null,
            lastRestoreDrillStatus: latestDrill?.status || null,
            lastRestoreDrillStage: latestDrill?.lifecycleStage || null,
            unacknowledgedFailureAlerts: unackAlerts,
          },
          objectStorage: {
            state: objState,
            mode: (objStorage as any)?.mode || (objStorage as any)?.provider || 'LOCAL_DEV_ONLY',
          },
          malwareScanner: {
            state: malwareState,
            engine: (malware as any)?.engine || (malware as any)?.scanner || 'NOT_CONFIGURED',
          },
          payments: {
            state: paymentsState,
            providers: extProviders.providers
              .filter((p) => !['SMS_PROVIDER', 'WHATSAPP_BUSINESS', 'USSD_GATEWAY', 'EMAIL_PROVIDER'].includes(p.id))
              .map((p) => ({ id: p.id, state: mapProviderToControlState(p.state) })),
            metrics: paymentMetrics,
          },
          communications: {
            state: commState,
            providers: commProviders.map((p) => ({ id: p.id, state: mapProviderToControlState(p.state) })),
            totalMessages: tenantMsgs.length,
            queueByStatus: commQueue,
            webhookSecretConfigured: Boolean(process.env.COMM_WEBHOOK_SECRET && process.env.COMM_WEBHOOK_SECRET.trim().length >= 16),
          },
          ai: {
            state: aiState,
            provider: (aiHealth as any)?.provider || 'NONE',
          },
          backgroundJobs: {
            state: jobsState,
            ...workerStatus,
            offlineSyncQueue: {
              pending: syncPending,
              conflictReview: syncConflicts,
            },
          },
          runtime: {
            state: systemErrorsCount > 25 ? 'DEGRADED' : 'HEALTHY',
            uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
            memoryRssMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
            heapUsedMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
            recordedSystemErrors: systemErrorsCount,
            version: SCHOOLSOUL_RELEASE_MANIFEST.version,
          },
        },
      });
    } catch {
      res.status(500).json({
        success: false,
        error: 'Control plane evaluation failed.',
        code: 'CONTROL_PLANE_ERROR',
      });
    }
  }
);

/**
 * V51 Background Job Inspection & Dead-Letter Queue: GET /api/health/jobs
 */
router.get(
  '/health/jobs',
  requireAuth,
  requireRoles(...CONTROL_PLANE_ROLES),
  (req: AuthenticatedRequest, res: Response) => {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const status = req.query.status ? String(req.query.status) : undefined;
    const jobType = req.query.jobType ? String(req.query.jobType) : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    const jobs = backgroundWorker.getJobs(schoolId, { status, jobType, limit });
    res.json({
      success: true,
      schoolId,
      workerStatus: backgroundWorker.getStatus(schoolId),
      jobs,
    });
  }
);

/**
 * V51 Manual Background Job Trigger: POST /api/health/jobs/trigger
 */
router.post(
  '/health/jobs/trigger',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'ICT Administrator', 'Super Administrator'),
  async (req: AuthenticatedRequest, res: Response) => {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const jobType = String(req.body?.jobType || '').toUpperCase() as BackgroundJobType;
    if (!TRIGGERABLE_JOB_TYPES.has(jobType)) {
      return res.status(400).json({
        success: false,
        error: `Invalid jobType. Allowed: ${Array.from(TRIGGERABLE_JOB_TYPES).join(', ')}`,
      });
    }
    const idempotencyKey = req.body?.idempotencyKey ? String(req.body.idempotencyKey).slice(0, 128) : undefined;
    const force = req.body?.force === true;
    const actor = req.user?.username || req.user?.id || 'admin';

    const result = await backgroundWorker.executeJob(jobType, {
      schoolId,
      idempotencyKey,
      triggeredBy: actor,
      triggerSource: 'MANUAL',
      force,
    });

    mutateServerDB((mDb) => {
      if (!Array.isArray(mDb.auditLogs)) mDb.auditLogs = [];
      mDb.auditLogs.unshift({
        id: `audit-trig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        schoolId,
        timestamp: new Date().toISOString(),
        userId: req.user?.id || 'admin',
        username: actor,
        userRole: req.user?.role || 'Administrator',
        action: 'BACKGROUND_JOB_TRIGGERED',
        target: result.job.jobId,
        details: `Manual trigger ${jobType}: accepted=${result.accepted}, duplicate=${Boolean(result.duplicate)}, locked=${Boolean(result.locked)}, status=${result.job.status}.`,
      });
    });

    const httpCode = result.locked ? 409 : result.duplicate ? 200 : 201;
    res.status(httpCode).json({
      success: result.accepted || Boolean(result.duplicate),
      ...result,
    });
  }
);

/**
 * V51 Manual Job Retry / Dead-Letter Requeue: POST /api/health/jobs/:jobId/retry
 */
router.post(
  '/health/jobs/:jobId/retry',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'ICT Administrator', 'Super Administrator'),
  async (req: AuthenticatedRequest, res: Response) => {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const actor = req.user?.username || req.user?.id || 'admin';
    const forceManualOverride = req.body?.forceManualOverride === true;
    const result = await backgroundWorker.retryJob(req.params.jobId, schoolId, actor, {
      forceManualOverride,
    });
    if (!result.ok) {
      return res.status(result.status).json({ success: false, error: result.error, job: result.job });
    }
    res.json({ success: true, job: result.job });
  }
);

export default router;
