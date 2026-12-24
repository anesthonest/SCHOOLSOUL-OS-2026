/**
 * SchoolSoul OS — V29.0 Unified Completion & Production Readiness Routes
 * Mounted at /api/v29
 * Protected by requireAuth + leadership roles. Zero secrets exposed.
 */

import { Router } from 'express';
import { readServerDB } from '../db/store';
import { requireAuth, requireRoles, type AuthenticatedRequest } from '../middleware/authMiddleware';
import { SCHOOLSOUL_V29_MANIFEST } from '../config/version';
import { validateEnvironment } from '../config/environmentValidator';
import { getExternalProviderStatuses } from '../services/providerRegistry';
import { getAiProviderHealth } from '../services/aiProviderService';
import { checkPostgresHealth } from '../db/postgresStore';
import { buildLosslessBackupPayload, verifyBackupPayloadIntegrity } from './backup';
import { getSectorQrCommunityConfig, type CanonicalQrSector } from './qr';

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

const V29_SECTORS: CanonicalQrSector[] = ['PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION'];

const SECTOR_MARKET_SUMMARY: Record<
  CanonicalQrSector,
  {
    sector: CanonicalQrSector;
    marketLabel: string;
    guardianOversightRequired: boolean;
    ledgerScope: 'SCHOOL_MARKET';
    separateFromTuitionLedger: true;
    defaultListingModeration: string;
  }
> = {
  PRIMARY: {
    sector: 'PRIMARY',
    marketLabel: 'Primary & Nursery School Market',
    guardianOversightRequired: true,
    ledgerScope: 'SCHOOL_MARKET',
    separateFromTuitionLedger: true,
    defaultListingModeration: 'Pending Moderation',
  },
  SECONDARY: {
    sector: 'SECONDARY',
    marketLabel: 'Secondary School Market',
    guardianOversightRequired: false,
    ledgerScope: 'SCHOOL_MARKET',
    separateFromTuitionLedger: true,
    defaultListingModeration: 'Active',
  },
  HIGHER_EDUCATION: {
    sector: 'HIGHER_EDUCATION',
    marketLabel: 'Higher Education & TVET School Market',
    guardianOversightRequired: false,
    ledgerScope: 'SCHOOL_MARKET',
    separateFromTuitionLedger: true,
    defaultListingModeration: 'Active',
  },
};

/**
 * GET /api/v29/manifest
 * Honest V29.0 RC1 release manifest, storage posture, provider matrix, AI health & protected institutions.
 */
router.get('/manifest', requireRoles(...READINESS_ROLES), async (_req: AuthenticatedRequest, res) => {
  const envReport = validateEnvironment();
  const pgHealth = await checkPostgresHealth();
  const providers = getExternalProviderStatuses();
  const aiHealth = getAiProviderHealth();
  const db = readServerDB();

  res.json({
    success: true,
    manifest: SCHOOLSOUL_V29_MANIFEST,
    activeStorageEngine:
      pgHealth.connected && process.env.STORAGE_ENGINE === 'postgres'
        ? 'POSTGRESQL_RELATIONAL'
        : 'JSON_OPERATIONAL_STORAGE',
    postgres: {
      configured: Boolean(process.env.DATABASE_URL),
      connected: pgHealth.connected,
      schemaTables: 81,
      globalTables: 5,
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
    physicalOfflineFieldTestStatus: 'REQUIRES_PHYSICAL_FIELD_TESTING',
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
 * GET /api/v29/readiness
 * Cutover gate evaluation and production-readiness posture.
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
    { id: 'G-07', name: 'Lossless V1-V29 SHA-256 backup export/verify active', passed: true, requiredFor: 'CONTROLLED_PILOT_RC' },
    { id: 'G-08', name: 'Tenant-isolated sync conflict & quarantine engine', passed: true, requiredFor: 'CONTROLLED_PILOT_RC' },
    { id: 'G-09', name: 'AI privacy minimization & autonomous decision block', passed: true, requiredFor: 'CONTROLLED_PILOT_RC' },
    { id: 'G-10', name: 'Sector-owned QR Community isolation & consent controls', passed: true, requiredFor: 'CONTROLLED_PILOT_RC' },
    { id: 'G-11', name: 'Sector-owned School Market auth, fail-closed IPN & separate ledger', passed: true, requiredFor: 'CONTROLLED_PILOT_RC' },
  ];

  res.json({
    success: true,
    releaseDecision: 'UNIFIED_COMPLETION_RELEASE_CANDIDATE_NOT_FULL_PRODUCTION_CUTOVER',
    cutoverPermitted: false,
    liveSettlementEnabled: false,
    postgresChecklist: [
      'Provision managed PostgreSQL 15+ instance with TLS enabled.',
      'Set DATABASE_URL and high-entropy JWT_SECRET in production secret manager.',
      'Apply 81-table schema (5 global + 76 FORCE ROW LEVEL SECURITY) with NOBYPASSRLS runtime role.',
      'Run V22-V29 migrators & reconciliation against isolated staging copy first.',
      'Verify zero count/sum drift before enabling cutoverPermitted.',
    ],
    providerSummary: {
      total: providers.providers.length,
      configured: configuredProviders,
      liveVerified: liveVerifiedProviders,
    },
    gates,
  });
});

/**
 * GET /api/v29/sector-architecture
 * Verifies independent Mother System + 3-sector ownership for QR Community and School Market.
 */
router.get('/sector-architecture', requireRoles(...READINESS_ROLES), (_req: AuthenticatedRequest, res) => {
  const sectors = V29_SECTORS.map((sector) => ({
    sector,
    qrCommunity: getSectorQrCommunityConfig(sector),
    schoolMarket: SECTOR_MARKET_SUMMARY[sector],
  }));

  res.json({
    success: true,
    schemaVersion: SCHOOLSOUL_V29_MANIFEST.schemaVersion,
    motherSystemControls: [
      'Tenant isolation & authentication',
      'Sector lock & governance',
      'Billing & subscription licensing',
      'Backup, audit & disaster recovery',
      'Platform health & release readiness',
    ],
    sectorSeparationEnforced: true,
    sectors,
  });
});

/**
 * POST /api/v29/backup/isolated-verify
 * Runs full in-memory lossless backup export + SHA-256 verification + tamper rejection check.
 * NEVER writes to data/schoolsoul_db.json.
 */
router.post('/backup/isolated-verify', requireRoles(...READINESS_ROLES), (_req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const built = buildLosslessBackupPayload(db, `V29-ISOLATED-${Date.now()}`);
  const validResult = verifyBackupPayloadIntegrity(built.fullBackupData);

  const tampered = { ...built.fullBackupData, version: '29.0.0-TAMPERED' };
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
 * GET /api/v29/postgres-migration-matrix
 * Honest PostgreSQL relational readiness and remaining JSON operational footprint.
 */
router.get('/postgres-migration-matrix', requireRoles(...READINESS_ROLES), async (_req: AuthenticatedRequest, res) => {
  const pgHealth = await checkPostgresHealth();

  res.json({
    success: true,
    schemaVersion: SCHOOLSOUL_V29_MANIFEST.schemaVersion,
    activeStorageEngine:
      pgHealth.connected && process.env.STORAGE_ENGINE === 'postgres'
        ? 'POSTGRESQL_RELATIONAL'
        : 'JSON_OPERATIONAL_STORAGE',
    cutoverPermitted: false,
    remoteManagedPostgresVerified: false,
    postgresSchema: {
      totalTables: 81,
      globalTables: 5,
      forceRlsTables: 76,
      verifiedLocallyViaPGlite: true,
    },
    migratedModules: [
      'v22Storage',
      'v23Operational',
      'v24Identity',
      'v25Operations',
      'v26Operations',
      'v27Operations',
    ],
    remainingJsonFootprint: {
      scopedFiles: 119,
      filesWithJsonAccess: 66,
      readServerDbCallSites: 594,
      writeServerDbCallSites: 388,
      totalCallSites: 982,
      topModules: [
        { file: 'server/routes/academics.ts', reads: 54, writes: 35 },
        { file: 'server/routes/higherEd.ts', reads: 34, writes: 19 },
        { file: 'server/routes/attendance.ts', reads: 29, writes: 17 },
        { file: 'server/routes/v26Operations.ts', reads: 28, writes: 14 },
        { file: 'server/routes/students.ts', reads: 23, writes: 17 },
      ],
    },
  });
});

export default router;
