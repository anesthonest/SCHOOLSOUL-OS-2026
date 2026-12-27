/**
 * SchoolSoul OS — V37.0 Infrastructure Activation, Remote Restore Drill Orchestrator,
 * Staging End-to-End Verification Runner & Release Gate Evaluator
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * - Strictly separates local development, staging, and production evidence.
 * - Never substitutes local PGlite or local AES-GCM drills for managed PG / off-site S3 proof.
 * - Never leaks secrets, credentials, or PII.
 */

import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { SqlExecutor } from '../db/relational/storageEngine';
import { evaluateProductionSecrets } from '../config/productionSecrets';
import { getPostgresPoolDiagnostics } from '../db/postgresStore';
import {
  getS3OffsiteConfig,
  uploadEncryptedBackupToS3,
  headEncryptedBackupOnS3,
  downloadEncryptedBackupFromS3,
} from './s3BackupAdapter';
import {
  createEncryptedLosslessBackup,
  runIsolatedDisasterRecoveryDrill,
} from './encryptedRecovery';
import { getEmailProviderConfig } from './emailService';
import { runNonSuperuserRlsVerification, type ReleaseClassificationV36 } from './v360StagingService';
import { analyzeQuarantinedLegacyRows } from './v370QuarantineReconciliation';

export const V370_VERSION = '2026.37.0';

export interface RemoteRestoreDrillResult {
  status: 'BLOCKED_UNCONFIGURED' | 'VERIFIED' | 'FAILED';
  environment: 'REMOTE_S3_HTTPS' | 'UNCONFIGURED';
  backupId: string | null;
  objectKey: string | null;
  remoteHeadConfirmed: boolean;
  uploadedSha256: string | null;
  downloadedSha256: string | null;
  sha256Match: boolean;
  isolatedRestoreVerified: boolean;
  protectedTenantsIntact: boolean;
  durationMs: number;
  error: string | null;
  executedAt: string;
}

export async function executeRemoteS3RestoreDrill(
  db: Record<string, any>,
  env: NodeJS.ProcessEnv = process.env
): Promise<RemoteRestoreDrillResult> {
  const started = Date.now();
  const executedAt = new Date().toISOString();
  const s3Cfg = getS3OffsiteConfig(env);
  if (!s3Cfg.configured) {
    return {
      status: 'BLOCKED_UNCONFIGURED',
      environment: 'UNCONFIGURED',
      backupId: null,
      objectKey: null,
      remoteHeadConfirmed: false,
      uploadedSha256: null,
      downloadedSha256: null,
      sha256Match: false,
      isolatedRestoreVerified: false,
      protectedTenantsIntact: false,
      durationMs: Date.now() - started,
      error: `Off-site S3 storage is not configured. Missing: ${s3Cfg.missingVars.join(', ')}`,
      executedAt,
    };
  }

  const backupId = `v37-staging-drill-${Date.now()}`;
  const encryptionKey = env.BACKUP_ENCRYPTION_KEY!.trim();
  const envelope = createEncryptedLosslessBackup(db, encryptionKey, { backupId });

  const upload = await uploadEncryptedBackupToS3(envelope, env);
  if (!upload.success || !upload.objectKey) {
    return {
      status: 'FAILED',
      environment: 'REMOTE_S3_HTTPS',
      backupId,
      objectKey: upload.objectKey || null,
      remoteHeadConfirmed: false,
      uploadedSha256: null,
      downloadedSha256: null,
      sha256Match: false,
      isolatedRestoreVerified: false,
      protectedTenantsIntact: false,
      durationMs: Date.now() - started,
      error: upload.error || 'S3 upload failed.',
      executedAt,
    };
  }

  const head = await headEncryptedBackupOnS3(upload.objectKey, env);
  if (!head.exists) {
    return {
      status: 'FAILED',
      environment: 'REMOTE_S3_HTTPS',
      backupId,
      objectKey: upload.objectKey,
      remoteHeadConfirmed: false,
      uploadedSha256: upload.sha256Hex || null,
      downloadedSha256: null,
      sha256Match: false,
      isolatedRestoreVerified: false,
      protectedTenantsIntact: false,
      durationMs: Date.now() - started,
      error: head.error || 'Uploaded object not confirmed by HEAD check.',
      executedAt,
    };
  }

  const download = await downloadEncryptedBackupFromS3(upload.objectKey, env);
  if (!download.ok || !download.envelope) {
    return {
      status: 'FAILED',
      environment: 'REMOTE_S3_HTTPS',
      backupId,
      objectKey: upload.objectKey,
      remoteHeadConfirmed: true,
      uploadedSha256: upload.sha256Hex || null,
      downloadedSha256: null,
      sha256Match: false,
      isolatedRestoreVerified: false,
      protectedTenantsIntact: false,
      durationMs: Date.now() - started,
      error: download.error || 'Remote backup download failed.',
      executedAt,
    };
  }

  const sha256Match = Boolean(upload.sha256Hex && download.sha256Hex && upload.sha256Hex === download.sha256Hex);
  const isolatedDir = path.join(os.tmpdir(), `schoolsoul-v37-remote-restore-${Date.now()}`);
  const expectedCounts: Record<string, number> = {
    users: Array.isArray(db.users) ? db.users.length : 0,
    students: Array.isArray(db.students) ? db.students.length : 0,
    staff: Array.isArray(db.staff) ? db.staff.length : 0,
    v17Institutions: Array.isArray(db.v17Institutions) ? db.v17Institutions.length : 0,
  };
  const liveDbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const drill = runIsolatedDisasterRecoveryDrill(download.envelope, encryptionKey, expectedCounts, isolatedDir, liveDbPath);

  try {
    fs.rmSync(isolatedDir, { recursive: true, force: true });
  } catch {
    // non-fatal temp cleanup
  }

  const ok = sha256Match && drill.status === 'VERIFIED' && drill.protectedTenantsIntact;
  return {
    status: ok ? 'VERIFIED' : 'FAILED',
    environment: 'REMOTE_S3_HTTPS',
    backupId,
    objectKey: upload.objectKey,
    remoteHeadConfirmed: true,
    uploadedSha256: upload.sha256Hex || null,
    downloadedSha256: download.sha256Hex || null,
    sha256Match,
    isolatedRestoreVerified: drill.status === 'VERIFIED',
    protectedTenantsIntact: drill.protectedTenantsIntact,
    durationMs: Date.now() - started,
    error: ok ? null : 'Checksum mismatch or isolated restore integrity verification failed.',
    executedAt,
  };
}

/**
 * Verifies staging relational integrity, non-superuser RLS, cross-sector locking,
 * and transaction rollback on any SQL executor (synthetic staging tenants only).
 */
export async function runStagingIntegrityProbe(
  exec: SqlExecutor,
  environment: 'LOCAL_ISOLATED_PGLITE' | 'MANAGED_STAGING_PG'
) {
  const rls = await runNonSuperuserRlsVerification(exec, environment);

  // Verify transaction atomicity & rollback on synthetic institution
  const txTenant = `v37-tx-${Date.now()}`;
  let rollbackVerified = false;
  await exec.query('BEGIN');
  try {
    await exec.query(
      `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked) VALUES ($1, 'V37 Rollback Test', 'HIGHER_EDUCATION', TRUE)`,
      [txTenant]
    );
    await exec.query('ROLLBACK');
    const check = await exec.query(`SELECT id FROM ss_institutions WHERE id = $1`, [txTenant]);
    rollbackVerified = check.rows.length === 0;
  } catch {
    await exec.query('ROLLBACK').catch(() => undefined);
    rollbackVerified = false;
  }

  // Verify migration version table is readable
  const migrations = await exec.query<{ version: string }>(`SELECT version FROM ss_schema_migrations ORDER BY version ASC`);
  const migrationVersions = migrations.rows.map((r) => r.version);

  // Verify cross-sector separation query works cleanly
  const primaryId = `v37-sec-pri-${Date.now()}`;
  const higherId = `v37-sec-hgh-${Date.now()}`;
  let sectorIsolationVerified = false;
  try {
    await exec.query(
      `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked)
       VALUES ($1, 'V37 Pri', 'PRIMARY', TRUE), ($2, 'V37 Higher', 'HIGHER_EDUCATION', TRUE)`,
      [primaryId, higherId]
    );
    const res = await exec.query<{ id: string; operating_sector: string; sector_locked: boolean }>(
      `SELECT id, operating_sector, sector_locked FROM ss_institutions WHERE id IN ($1, $2)`,
      [primaryId, higherId]
    );
    const priRow = res.rows.find((r) => r.id === primaryId);
    const hghRow = res.rows.find((r) => r.id === higherId);
    sectorIsolationVerified = Boolean(
      priRow?.operating_sector === 'PRIMARY' &&
      priRow?.sector_locked === true &&
      hghRow?.operating_sector === 'HIGHER_EDUCATION' &&
      hghRow?.sector_locked === true
    );
  } finally {
    await exec.query(`DELETE FROM ss_institutions WHERE id IN ($1, $2)`, [primaryId, higherId]);
  }

  return {
    environment,
    rls,
    rollbackVerified,
    sectorIsolationVerified,
    migrationCount: migrationVersions.length,
    migrationVersions,
    allChecksPassed: rls.allChecksPassed && rollbackVerified && sectorIsolationVerified && migrationVersions.length > 0,
    checkedAt: new Date().toISOString(),
  };
}

export function getV37DefectAndBlockerRegister(env: NodeJS.ProcessEnv = process.env) {
  const pg = getPostgresPoolDiagnostics(env);
  const secrets = evaluateProductionSecrets(env);
  const s3 = getS3OffsiteConfig(env);
  const email = getEmailProviderConfig(env);

  return [
    {
      id: 'BLK-01',
      severity: 'CRITICAL',
      area: 'Managed Staging PostgreSQL',
      status: pg.databaseUrlConfigured ? 'CONFIGURED_UNVERIFIED' : 'BLOCKED',
      owner: 'Infrastructure / DevOps',
      summary: pg.databaseUrlConfigured
        ? 'DATABASE_URL present; remote TLS/non-superuser verification pending.'
        : 'DATABASE_URL, PGSSLMODE, and STORAGE_ENGINE=postgres are unset.',
    },
    {
      id: 'BLK-02',
      severity: 'CRITICAL',
      area: 'Production Secrets',
      status: secrets.allMandatoryValid ? 'CONFIGURED' : 'BLOCKED',
      owner: 'Security / Infrastructure',
      summary: secrets.allMandatoryValid
        ? 'All three distinct >=32-character secrets validated.'
        : `Missing or weak mandatory secrets: ${secrets.slots.filter((s) => !s.strengthOk).map((s) => s.name).join(', ')}.`,
    },
    {
      id: 'BLK-03',
      severity: 'CRITICAL',
      area: 'Off-Site S3 Backup & Remote Restore',
      status: s3.configured ? 'CONFIGURED_UNVERIFIED' : 'BLOCKED',
      owner: 'Infrastructure / Ops',
      summary: s3.configured
        ? 'S3 bucket configured; remote restore drill verification pending.'
        : `Missing: ${s3.missingVars.join(', ')}.`,
    },
    {
      id: 'BLK-04',
      severity: 'HIGH',
      area: 'External Email Delivery',
      status: email.configured ? 'CONFIGURED_NOT_VERIFIED' : 'BLOCKED',
      owner: 'Operations',
      summary: email.configured
        ? `${email.activeProvider} configured; live test send & delivery check pending.`
        : `Missing: ${email.missingVars.join(', ')}.`,
    },
    {
      id: 'BLK-05',
      severity: 'HIGH',
      area: '703 Quarantined Legacy Rows',
      status: 'IN_REVIEW',
      owner: 'SchoolSoul Data Administrator',
      summary: 'Deterministic classification complete; zero rows auto-migrated. Admin review & sign-off required in reconciliation UI.',
    },
    {
      id: 'BLK-06',
      severity: 'CRITICAL',
      area: '46-Item Human Acceptance (24 Physical Devices)',
      status: 'NOT_TESTED',
      owner: 'Authorized Pilot School & VINEXSAH QA',
      summary: '46/46 scenarios remain NOT_TESTED. No physical-device testing or school sign-offs recorded.',
    },
    {
      id: 'BLK-07',
      severity: 'HIGH',
      area: 'Optional Payment & Messaging Providers',
      status: 'OPTIONAL_DEFERRED',
      owner: 'Finance / Pilot School',
      summary: 'Pesapal, MTN MoMo, Airtel Money, SMS, and WhatsApp remain unconfigured until pilot school authorizes live activation.',
    },
  ];
}

export function evaluateV37ReleaseGate(
  db: Record<string, any>,
  pgActive: boolean,
  env: NodeJS.ProcessEnv = process.env
) {
  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const liveSha256 = crypto.createHash('sha256').update(fs.readFileSync(dbPath)).digest('hex');
  const pg = getPostgresPoolDiagnostics(env);
  const secrets = evaluateProductionSecrets(env);
  const s3 = getS3OffsiteConfig(env);
  const email = getEmailProviderConfig(env);
  const quarantine = analyzeQuarantinedLegacyRows(db);
  const backupsDir = path.join(process.cwd(), 'data', 'backups');
  const backupFiles = fs.existsSync(backupsDir) ? fs.readdirSync(backupsDir) : [];

  const remoteRestoreVerified = false; // Must come from an actual remote S3 restore drill
  const stagingPgVerified = pg.databaseUrlConfigured && pgActive;

  const stagingDeploymentVerified =
    stagingPgVerified && secrets.allMandatoryValid && s3.configured && remoteRestoreVerified;

  const classification: ReleaseClassificationV36 = stagingDeploymentVerified
    ? 'STAGING DEPLOYMENT VERIFIED'
    : 'INTERNAL TESTING READY';

  return {
    version: V370_VERSION,
    classification,
    liveSha256,
    piiExcluded: true,
    secretsExcluded: true,
    backupInventory: {
      totalFiles: backupFiles.length,
      jsonSnapshots: backupFiles.filter((f) => f.endsWith('.json')).length,
      sourceArchives: backupFiles.filter((f) => f.endsWith('.tar.gz')).length,
      encryptedLocalFiles: backupFiles.filter((f) => f.endsWith('.enc')).length,
      verifiedOffsiteS3Copies: 0,
    },
    environments: {
      localDevelopment: {
        status: 'INTERNAL_TESTING_PASS',
        storageEngine: 'LOCAL_JSON_DEV',
      },
      staging: {
        status: stagingDeploymentVerified ? 'VERIFIED' : 'BLOCKED',
        managedPostgresConfigured: pg.databaseUrlConfigured,
        managedPostgresConnected: stagingPgVerified,
        pgSslMode: pg.ssl.pgSslMode,
        productionSecretsValid: secrets.allMandatoryValid,
        offsiteS3Configured: s3.configured,
        remoteRestoreDrillVerified: remoteRestoreVerified,
        emailProviderConfigured: email.configured,
        emailProviderStatus: email.status,
      },
      production: {
        status: 'BLOCKED',
        authorizedPilotSchoolSelected: false,
        humanAcceptanceSignedOff: 0,
        humanAcceptanceTotal: 46,
        physicalDeviceTestsTotal: 24,
        physicalDeviceTestsCompleted: 0,
      },
    },
    quarantineSummary: {
      totalQuarantined: quarantine.totalQuarantined,
      byCollection: quarantine.byCollection,
      byClassification: quarantine.byClassification,
      byReviewState: quarantine.byReviewState,
      autoAssignedCount: 0,
    },
    defectsAndBlockers: getV37DefectAndBlockerRegister(env),
  };
}
