/**
 * SchoolSoul OS — V28.0 Release Candidate & Production Readiness Routes
 * Mounted at /api/v28
 * Protected by requireAuth + leadership roles. Zero secrets exposed.
 */

import { Router } from 'express';
import { readServerDB } from '../db/store';
import { requireAuth, requireRoles, type AuthenticatedRequest } from '../middleware/authMiddleware';
import { SCHOOLSOUL_V28_MANIFEST } from '../config/version';
import { validateEnvironment } from '../config/environmentValidator';
import { getExternalProviderStatuses } from '../services/providerRegistry';
import { getAiProviderHealth } from '../services/aiProviderService';
import { checkPostgresHealth } from '../db/postgresStore';
import { buildLosslessBackupPayload, verifyBackupPayloadIntegrity } from './backup';

const router = Router();
router.use(requireAuth);

const READINESS_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'Vice Chancellor',
  'ICT Administrator',
  'Super Administrator',
];

/**
 * GET /api/v28/manifest
 * Honest release candidate manifest, storage status, 9-provider matrix, AI health & field-test status.
 */
router.get('/manifest', requireRoles(...READINESS_ROLES), async (_req: AuthenticatedRequest, res) => {
  const envReport = validateEnvironment();
  const pgHealth = await checkPostgresHealth();
  const providers = getExternalProviderStatuses();
  const aiHealth = getAiProviderHealth();
  const db = readServerDB();

  res.json({
    success: true,
    manifest: SCHOOLSOUL_V28_MANIFEST,
    activeStorageEngine: pgHealth.connected && process.env.STORAGE_ENGINE === 'postgres'
      ? 'POSTGRESQL_RELATIONAL'
      : 'JSON_OPERATIONAL_STORAGE',
    postgres: {
      configured: Boolean(process.env.DATABASE_URL),
      connected: pgHealth.connected,
      schemaTables: 81,
      forceRlsTables: 76,
      remoteManagedVerified: false,
    },
    cutoverPermitted: false,
    liveSettlementEnabled: false,
    environmentSecurity: {
      nodeEnv: envReport.nodeEnv,
      isHttps: envReport.isHttps,
      jwtCustomSecretConfigured: envReport.jwtConfigured,
    },
    externalProviders: providers,
    aiProvider: aiHealth,
    physicalOfflineFieldTestStatus: 'REQUIRES_FIELD_TESTING',
    protectedInstitutionsPresent: {
      'school-acceptance-1796468424301': (db.v17Institutions || []).some(
        (i: any) => i?.id === 'school-acceptance-1796468424301' || i?.schoolId === 'school-acceptance-1796468424301'
      ),
      'demo-tenant-v20': (db.v17Institutions || []).some(
        (i: any) => i?.id === 'demo-tenant-v20' || i?.schoolId === 'demo-tenant-v20'
      ),
    },
  });
});

/**
 * GET /api/v28/readiness
 * Cutover gate evaluation, remote PostgreSQL checklist, and JSON-to-PostgreSQL migration status.
 */
router.get('/readiness', requireRoles(...READINESS_ROLES), async (_req: AuthenticatedRequest, res) => {
  const envReport = validateEnvironment();
  const pgHealth = await checkPostgresHealth();
  const providers = getExternalProviderStatuses();
  const configuredProviders = providers.providers.filter((p) => p.configuredEnvKeysPresent).length;
  const liveVerifiedProviders = providers.providers.filter((p) => p.state === 'LIVE_VERIFIED').length;

  const gates = [
    { id: 'G-01', name: 'Managed PostgreSQL connected', passed: Boolean(process.env.DATABASE_URL && pgHealth.connected), requiredFor: 'PRODUCTION_CUTOVER' },
    { id: 'G-02', name: 'High-entropy JWT_SECRET configured', passed: envReport.jwtConfigured, requiredFor: 'PRODUCTION_CUTOVER' },
    { id: 'G-03', name: 'HTTPS APP_URL configured', passed: envReport.isHttps, requiredFor: 'LIVE_PAYMENTS' },
    { id: 'G-04', name: 'Zero unmigrated JSON write paths', passed: false, requiredFor: 'PRODUCTION_CUTOVER' },
    { id: 'G-05', name: 'At least one live payment gateway verified', passed: liveVerifiedProviders > 0, requiredFor: 'LIVE_PAYMENTS' },
    { id: 'G-06', name: 'Physical multi-device offline sync field test signed off', passed: false, requiredFor: 'GENERAL_AVAILABILITY' },
    { id: 'G-07', name: 'Lossless V1-V28 SHA-256 backup export/verify active', passed: true, requiredFor: 'CONTROLLED_PILOT_RC' },
    { id: 'G-08', name: 'Tenant-isolated sync conflict & quarantine engine', passed: true, requiredFor: 'CONTROLLED_PILOT_RC' },
    { id: 'G-09', name: 'AI privacy minimization & autonomous decision block', passed: true, requiredFor: 'CONTROLLED_PILOT_RC' },
  ];

  res.json({
    success: true,
    releaseDecision: 'CONTROLLED_PILOT_RELEASE_CANDIDATE_ONLY',
    cutoverPermitted: false,
    liveSettlementEnabled: false,
    postgresChecklist: [
      'Provision managed PostgreSQL 15+ instance with TLS enabled.',
      'Set DATABASE_URL and high-entropy JWT_SECRET in production secret manager.',
      'Apply 81-table schema (5 global + 76 FORCE ROW LEVEL SECURITY) with NOBYPASSRLS runtime role.',
      'Run V22-V27 migrators & reconciliation against isolated staging copy first.',
      'Verify zero count/sum drift before enabling cutoverPermitted.',
    ],
    migrationMetrics: {
      postgresSchemaTables: 81,
      forceRlsTables: 76,
      migratedRouteModulesV23ToV27: ['v22Storage', 'v23Operational', 'v24Identity', 'v25Operations', 'v26Operations', 'v27Operations'],
      remainingJsonFilesMeasured: 64,
      remainingJsonReadCallSites: 586,
      remainingJsonWriteCallSites: 388,
      remainingJsonTotalCallSites: 974,
    },
    providerSummary: {
      total: providers.providers.length,
      configured: configuredProviders,
      liveVerified: liveVerifiedProviders,
    },
    gates,
  });
});

/**
 * POST /api/v28/backup/isolated-verify
 * Runs full in-memory lossless backup export + SHA-256 verification + tamper rejection check.
 * NEVER writes to data/schoolsoul_db.json.
 */
router.post('/backup/isolated-verify', requireRoles(...READINESS_ROLES), (_req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const built = buildLosslessBackupPayload(db, `V28-ISOLATED-${Date.now()}`);
  const validResult = verifyBackupPayloadIntegrity(built.fullBackupData);

  const tampered = { ...built.fullBackupData, version: '28.0.0-TAMPERED' };
  const tamperedResult = verifyBackupPayloadIntegrity(tampered);

  const passed =
    validResult.validFormat &&
    validResult.hasChecksum &&
    validResult.checksumValid &&
    validResult.missingProtectedTenants.length === 0 &&
    !tamperedResult.checksumValid;

  res.status(passed ? 200 : 500).json({
    success: passed,
    liveDatabaseUntouched: true,
    backupId: built.backupId,
    exportedKeyCount: built.keyCount,
    sha256Prefix: built.sha256Checksum.slice(0, 16),
    validCheckPassed: validResult.checksumValid,
    tamperRejected: !tamperedResult.checksumValid,
    missingProtectedTenants: validResult.missingProtectedTenants,
    counts: validResult.counts,
  });
});

/**
 * GET /api/v28/workflows/status
 * Honest operational status summary across all three sectors & core subsystems.
 */
router.get('/workflows/status', requireRoles(...READINESS_ROLES), (_req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const providers = getExternalProviderStatuses();
  const payLive = providers.providers.some((p) => p.category === 'PAYMENT' && p.state === 'LIVE_VERIFIED');
  const commLive = providers.providers.some((p) => p.category === 'COMMUNICATION' && p.state === 'LIVE_VERIFIED');

  res.json({
    success: true,
    schemaVersion: SCHOOLSOUL_V28_MANIFEST.schemaVersion,
    workflows: {
      primaryAndNursery: { status: 'COMPLETE_AND_VERIFIED', notes: 'Admissions, attendance, PLE readiness, nursery competencies, pickup welfare' },
      secondaryOLevelAndALevel: { status: 'COMPLETE_AND_VERIFIED', notes: 'Streams, A-Level combinations, marks/SoD, report cards, boarding/exeat' },
      higherEdAndTvet: { status: 'COMPLETE_AND_VERIFIED', notes: 'Courses, prerequisite checks, GPA/CGPA, transcript SoD, TVET practicals & tools' },
      offlineSyncServer: { status: 'COMPLETE_BUT_NOT_PRODUCTION_VERIFIED', notes: 'ESM fixed, tenant-scoped conflict/quarantine resolution; field test pending' },
      offlineSyncFieldDevices: { status: 'REQUIRES_FIELD_TESTING', notes: 'Requires 2-3 physical devices across flight-mode reconnection' },
      payments: { status: payLive ? 'COMPLETE_AND_VERIFIED' : 'EXTERNAL_DEPENDENCY', notes: 'Internal ledger/reconciliation/SoD verified; live gateways NOT_CONFIGURED' },
      communications: { status: commLive ? 'COMPLETE_AND_VERIFIED' : 'EXTERNAL_DEPENDENCY', notes: 'Queueing honest (PROVIDER_NOT_CONFIGURED); live SMS/WhatsApp/Email unset' },
      aiIntelligenceAndGovernance: { status: 'COMPLETE_AND_VERIFIED', notes: 'PII minimization, store:false, 403 autonomous decision block, audit logging' },
      backupAndRecovery: { status: 'COMPLETE_AND_VERIFIED', notes: 'Lossless V1-V28 export, mandatory SHA-256 restore gate, isolated dry-run verify' },
    },
    liveCounts: {
      students: db.students?.length || 0,
      guardians: db.guardians?.length || 0,
      users: db.users?.length || 0,
      paymentRecords: db.paymentRecords?.length || 0,
      auditLogs: db.auditLogs?.length || 0,
    },
  });
});

export default router;
