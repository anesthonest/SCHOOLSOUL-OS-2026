/**
 * SchoolSoul OS — V30.4 Operational Backup Inventory, Off-site Readiness & Recovery Monitor
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Strictly honest:
 * - Never classifies local filesystem storage as off-site backup.
 * - Reports off-site storage as NOT_CONFIGURED until BACKUP_S3_BUCKET and credentials exist.
 * - Tracks metadata inventory, failed-backup alerts, retention decisions, and isolated drills.
 */

import {
  type EncryptedBackupEnvelope,
  type RecoveryDrillAuditRecord,
  applyBackupRetentionPolicy,
} from './encryptedRecovery';

export type OffsiteStorageStatus = 'NOT_CONFIGURED' | 'CONFIGURED_NOT_VERIFIED';

export interface BackupInventoryEntry {
  backupId: string;
  createdAt: string;
  plaintextSha256: string;
  keyCount: number;
  encryptedApproxBytes: number;
  isProtectedBaseline: boolean;
  storageTier: 'LOCAL_ONLY' | 'OFFSITE_PENDING_VERIFICATION';
  verifiedRestoreDrillAt?: string;
  drillStatus?: 'VERIFIED' | 'FAILED';
}

export interface BackupFailureAlert {
  alertId: string;
  occurredAt: string;
  stage: 'CREATE' | 'ENCRYPT' | 'OFFSITE_UPLOAD' | 'INTEGRITY_CHECK' | 'ISOLATED_RESTORE';
  reason: string;
  acknowledged: boolean;
}

export function getOffsiteBackupConfiguration(env: NodeJS.ProcessEnv = process.env): {
  status: OffsiteStorageStatus;
  bucketConfigured: boolean;
  endpointConfigured: boolean;
  encryptionKeyConfigured: boolean;
  pitrSupported: boolean;
  message: string;
} {
  const bucketConfigured = Boolean(env.BACKUP_S3_BUCKET && env.BACKUP_S3_BUCKET.trim().length > 0);
  const endpointConfigured = Boolean(env.BACKUP_S3_ENDPOINT && env.BACKUP_S3_ENDPOINT.trim().length > 0);
  const credsConfigured = Boolean(
    env.BACKUP_S3_ACCESS_KEY_ID &&
      env.BACKUP_S3_ACCESS_KEY_ID.trim().length > 0 &&
      env.BACKUP_S3_SECRET_ACCESS_KEY &&
      env.BACKUP_S3_SECRET_ACCESS_KEY.trim().length > 0
  );
  const encryptionKeyConfigured = Boolean(
    env.BACKUP_ENCRYPTION_KEY && env.BACKUP_ENCRYPTION_KEY.trim().length >= 32
  );
  const pgConfigured = Boolean(env.DATABASE_URL && env.DATABASE_URL.startsWith('postgres'));

  const offsiteReady = bucketConfigured && credsConfigured && encryptionKeyConfigured;

  return {
    status: offsiteReady ? 'CONFIGURED_NOT_VERIFIED' : 'NOT_CONFIGURED',
    bucketConfigured,
    endpointConfigured,
    encryptionKeyConfigured,
    pitrSupported: pgConfigured,
    message: offsiteReady
      ? 'Off-site S3 target credentials detected; live upload/download verification required before marking operational.'
      : 'Off-site encrypted backup storage is NOT_CONFIGURED. Local encrypted envelopes are NOT off-site backups.',
  };
}

export function buildBackupInventoryEntry(
  envelope: EncryptedBackupEnvelope,
  lastDrill?: RecoveryDrillAuditRecord
): BackupInventoryEntry {
  const offsite = getOffsiteBackupConfiguration();
  const encryptedApproxBytes = Math.ceil((envelope.ciphertextBase64.length * 3) / 4);
  return {
    backupId: envelope.backupId,
    createdAt: envelope.createdAt,
    plaintextSha256: envelope.plaintextSha256,
    keyCount: envelope.keyCount,
    encryptedApproxBytes,
    isProtectedBaseline: Boolean(envelope.isProtectedBaseline),
    storageTier: offsite.status === 'CONFIGURED_NOT_VERIFIED' ? 'OFFSITE_PENDING_VERIFICATION' : 'LOCAL_ONLY',
    verifiedRestoreDrillAt: lastDrill?.executedAt,
    drillStatus: lastDrill?.status,
  };
}

export function recordBackupFailureAlert(
  db: Record<string, any>,
  stage: BackupFailureAlert['stage'],
  reason: string
): BackupFailureAlert {
  const alert: BackupFailureAlert = {
    alertId: `BK-ALERT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    occurredAt: new Date().toISOString(),
    stage,
    reason: String(reason || 'Backup error').slice(0, 400),
    acknowledged: false,
  };
  if (!Array.isArray(db.backupFailureAlerts)) db.backupFailureAlerts = [];
  db.backupFailureAlerts.unshift(alert);
  if (db.backupFailureAlerts.length > 200) db.backupFailureAlerts.length = 200;
  return alert;
}

export function evaluateBackupRetentionPreview(
  entries: BackupInventoryEntry[],
  maxRetainedNonProtected = 14
) {
  return applyBackupRetentionPolicy(
    entries.map((e) => ({
      backupId: e.backupId,
      createdAt: e.createdAt,
      isProtectedBaseline: e.isProtectedBaseline,
    })),
    maxRetainedNonProtected
  );
}
