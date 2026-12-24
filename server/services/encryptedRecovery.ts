/**
 * SchoolSoul OS — V30.2 Encrypted Backup & Isolated Disaster Recovery Service
 *
 * Uses AES-256-GCM authenticated encryption with per-backup random salt + IV
 * and scrypt-derived keys. Never uses hardcoded secret fallbacks and never
 * overwrites the live database during a recovery drill.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  buildLosslessBackupPayload,
  verifyBackupPayloadIntegrity,
} from '../routes/backup';
import { resolveInstitutionSectorRecord } from './sectorResolution';

export interface EncryptedBackupEnvelope {
  format: 'SCHOOLSOUL_ENC_BACKUP_V1';
  algorithm: 'aes-256-gcm';
  kdf: 'scrypt';
  backupId: string;
  createdAt: string;
  plaintextSha256: string;
  keyCount: number;
  saltHex: string;
  ivHex: string;
  authTagHex: string;
  ciphertextBase64: string;
  isProtectedBaseline?: boolean;
  originalDbSchemaVersion?: string;
}

export interface RecoveryDrillAuditRecord {
  drillId: string;
  backupId: string;
  executedAt: string;
  isolatedTargetDir: string;
  plaintextSha256Matched: boolean;
  reconciliationMatched: boolean;
  protectedTenantsIntact: boolean;
  sectorIntegrityValid: boolean;
  crossTenantLeakCount: number;
  counts: Record<string, number>;
  status: 'VERIFIED' | 'FAILED';
  failureReason?: string;
}

const MIN_KEY_LENGTH = 32;
const PROTECTED_TENANT_IDS = ['school-acceptance-1796468424301', 'demo-tenant-v20'];

function deriveAesKey(passphrase: string, salt: Buffer): Buffer {
  if (!passphrase || passphrase.length < MIN_KEY_LENGTH) {
    throw new Error(
      `BACKUP_ENCRYPTION_KEY must be at least ${MIN_KEY_LENGTH} characters. Hardcoded fallbacks are prohibited.`
    );
  }
  return crypto.scryptSync(passphrase, salt, 32);
}

export function createEncryptedLosslessBackup(
  db: Record<string, any>,
  encryptionKey: string,
  options?: { backupId?: string; isProtectedBaseline?: boolean }
): EncryptedBackupEnvelope {
  const { backupId, exportedAt, sha256Checksum, fullBackupData, keyCount } =
    buildLosslessBackupPayload(db, options?.backupId);

  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveAesKey(encryptionKey, salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  const plaintext = Buffer.from(JSON.stringify(fullBackupData), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    format: 'SCHOOLSOUL_ENC_BACKUP_V1',
    algorithm: 'aes-256-gcm',
    kdf: 'scrypt',
    backupId,
    createdAt: exportedAt,
    plaintextSha256: sha256Checksum,
    keyCount,
    saltHex: salt.toString('hex'),
    ivHex: iv.toString('hex'),
    authTagHex: authTag.toString('hex'),
    ciphertextBase64: ciphertext.toString('base64'),
    isProtectedBaseline: Boolean(options?.isProtectedBaseline),
    originalDbSchemaVersion: typeof db.schemaVersion === 'string' ? db.schemaVersion : undefined,
  };
}

export function decryptAndVerifyEncryptedBackup(
  envelope: EncryptedBackupEnvelope,
  encryptionKey: string
): {
  backupPayload: Record<string, any>;
  integrity: ReturnType<typeof verifyBackupPayloadIntegrity>;
} {
  if (!envelope || envelope.format !== 'SCHOOLSOUL_ENC_BACKUP_V1' || envelope.algorithm !== 'aes-256-gcm') {
    throw new Error('Unsupported or malformed encrypted backup envelope.');
  }

  const salt = Buffer.from(envelope.saltHex, 'hex');
  const iv = Buffer.from(envelope.ivHex, 'hex');
  const authTag = Buffer.from(envelope.authTagHex, 'hex');
  const ciphertext = Buffer.from(envelope.ciphertextBase64, 'base64');

  const key = deriveAesKey(encryptionKey, salt);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const backupPayload = JSON.parse(plaintext.toString('utf8'));

  const integrity = verifyBackupPayloadIntegrity(backupPayload);
  if (!integrity.validFormat || !integrity.checksumValid) {
    throw new Error('Decrypted backup failed SHA-256 or structural integrity verification.');
  }
  if (integrity.recomputedSha256 !== envelope.plaintextSha256) {
    throw new Error('Decrypted backup SHA-256 does not match envelope manifest.');
  }

  return { backupPayload, integrity };
}

/**
 * Restores an encrypted backup ONLY into an isolated target directory,
 * reconciles record counts, checks tenant/sector integrity, and appends
 * a recovery drill audit log inside the isolated restored database.
 */
export function runIsolatedDisasterRecoveryDrill(
  envelope: EncryptedBackupEnvelope,
  encryptionKey: string,
  expectedCounts: Record<string, number>,
  isolatedTargetDir: string,
  protectedLivePath?: string
): RecoveryDrillAuditRecord {
  const resolvedTarget = path.resolve(isolatedTargetDir);
  if (protectedLivePath) {
    const resolvedLiveDir = path.resolve(path.dirname(protectedLivePath));
    if (resolvedTarget === resolvedLiveDir || resolvedTarget.startsWith(resolvedLiveDir + path.sep)) {
      throw new Error('Recovery drill refused: target directory cannot overlap with the live database directory.');
    }
  }

  const { backupPayload, integrity } = decryptAndVerifyEncryptedBackup(envelope, encryptionKey);
  fs.mkdirSync(resolvedTarget, { recursive: true });
  const restoredFile = path.join(resolvedTarget, 'schoolsoul_db.json');

  // Reconstruct clean DB object without backup envelope metadata while preserving DB schemaVersion
  const {
    backupId: _bid,
    version: _ver,
    exportedAt: _ea,
    sha256Checksum: _sha,
    checksum: _chk,
    verified: _vf,
    ...restoredDb
  } = backupPayload;
  if (typeof envelope.originalDbSchemaVersion === 'string') {
    restoredDb.schemaVersion = envelope.originalDbSchemaVersion;
  }

  const actualCounts: Record<string, number> = {
    users: Array.isArray(restoredDb.users) ? restoredDb.users.length : 0,
    students: Array.isArray(restoredDb.students) ? restoredDb.students.length : 0,
    staff: Array.isArray(restoredDb.staff) ? restoredDb.staff.length : 0,
    subjects: Array.isArray(restoredDb.subjects) ? restoredDb.subjects.length : 0,
    studentAttendance: Array.isArray(restoredDb.studentAttendance) ? restoredDb.studentAttendance.length : 0,
    assessments: Array.isArray(restoredDb.assessments) ? restoredDb.assessments.length : 0,
    marketListings: Array.isArray(restoredDb.marketListings) ? restoredDb.marketListings.length : 0,
    marketOrders: Array.isArray(restoredDb.marketOrders) ? restoredDb.marketOrders.length : 0,
    marketDiscounts: Array.isArray(restoredDb.marketDiscounts) ? restoredDb.marketDiscounts.length : 0,
    communityGroups: Array.isArray(restoredDb.communityGroups) ? restoredDb.communityGroups.length : 0,
    v17Institutions: Array.isArray(restoredDb.v17Institutions) ? restoredDb.v17Institutions.length : 0,
    auditLogs: Array.isArray(restoredDb.auditLogs) ? restoredDb.auditLogs.length : 0,
  };

  let reconciliationMatched = true;
  for (const [key, exp] of Object.entries(expectedCounts)) {
    if (actualCounts[key] !== exp) {
      reconciliationMatched = false;
      break;
    }
  }

  const insts: any[] = Array.isArray(restoredDb.v17Institutions) ? restoredDb.v17Institutions : [];
  const protectedTenantsIntact = PROTECTED_TENANT_IDS.every((pid) => {
    const found = insts.find((i: any) => i?.id === pid);
    return Boolean(found && found.sectorLocked === true && resolveInstitutionSectorRecord(found).ok);
  });

  const sectorIntegrityValid = insts.every((i: any) => resolveInstitutionSectorRecord(i).ok);

  // Check tenant isolation across restored students: no student may lack schoolId while belonging to mixed tenants
  const tenantIds = new Set(insts.map((i: any) => i.id));
  if (restoredDb.schoolProfile?.id) tenantIds.add(restoredDb.schoolProfile.id);
  const crossTenantLeakCount = (Array.isArray(restoredDb.students) ? restoredDb.students : []).filter(
    (s: any) => s && s.schoolId && s.schoolId !== 'default' && !tenantIds.has(s.schoolId) && !String(s.schoolId).startsWith('school-')
  ).length;

  const auditRecord: RecoveryDrillAuditRecord = {
    drillId: `DRILL-${Date.now()}`,
    backupId: envelope.backupId,
    executedAt: new Date().toISOString(),
    isolatedTargetDir: resolvedTarget,
    plaintextSha256Matched: integrity.checksumValid && integrity.recomputedSha256 === envelope.plaintextSha256,
    reconciliationMatched,
    protectedTenantsIntact,
    sectorIntegrityValid,
    crossTenantLeakCount,
    counts: actualCounts,
    status:
      integrity.checksumValid && reconciliationMatched && protectedTenantsIntact && sectorIntegrityValid
        ? 'VERIFIED'
        : 'FAILED',
  };

  // Append recovery audit log ONLY inside the isolated restored DB
  if (!Array.isArray(restoredDb.auditLogs)) restoredDb.auditLogs = [];
  restoredDb.auditLogs.unshift({
    id: `audit-dr-${Date.now()}`,
    action: 'DISASTER_RECOVERY_DRILL',
    details: `Isolated restore drill ${auditRecord.drillId} for backup ${envelope.backupId}: status=${auditRecord.status}, reconciliationMatched=${reconciliationMatched}, protectedTenantsIntact=${protectedTenantsIntact}.`,
    timestamp: auditRecord.executedAt,
  });

  fs.writeFileSync(restoredFile, JSON.stringify(restoredDb, null, 2), 'utf8');
  return auditRecord;
}

export function applyBackupRetentionPolicy(
  envelopes: Array<Pick<EncryptedBackupEnvelope, 'backupId' | 'createdAt' | 'isProtectedBaseline'>>,
  maxRetainedNonProtected: number
): { keepIds: string[]; pruneIds: string[] } {
  const sorted = [...envelopes].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const keepIds: string[] = [];
  const pruneIds: string[] = [];
  let nonProtectedKept = 0;

  for (const item of sorted) {
    if (item.isProtectedBaseline) {
      keepIds.push(item.backupId);
      continue;
    }
    if (nonProtectedKept < Math.max(1, maxRetainedNonProtected)) {
      keepIds.push(item.backupId);
      nonProtectedKept++;
    } else {
      pruneIds.push(item.backupId);
    }
  }

  return { keepIds, pruneIds };
}
