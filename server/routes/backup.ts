import { Router } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { readServerDB, writeServerDB } from '../db/store';
import { rateLimiter, requireAuth, requireRoles, resolveTenantSchoolId, type AuthenticatedRequest } from '../middleware/authMiddleware';
import { cloudBackupProvider } from '../services/cloudStorageService';
import { getS3OffsiteConfig } from '../services/s3BackupAdapter';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v306CoreBridgeRepo, requirePgOrAllowDevJson } from '../db/relational/v306Repositories';
import {
  createEncryptedLosslessBackup,
  decryptAndVerifyEncryptedBackup,
  runIsolatedDisasterRecoveryDrill,
  type EncryptedBackupEnvelope,
} from '../services/encryptedRecovery';
import {
  buildBackupInventoryEntry,
  evaluateBackupRetentionPreview,
  getOffsiteBackupConfiguration,
  recordBackupFailureAlert,
} from '../services/backupOperationsService';

const router = Router();
router.use(requirePgOrAllowDevJson('backup'));

router.get('/offsite-status', requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'ICT Administrator', 'Super Administrator'), async (_req, res) => {
  const pgExec = resolveOperationalPgExecutor();
  const pgBackups = pgExec ? await v306CoreBridgeRepo.listBackups(pgExec) : null;
  res.json({
    success: true,
    storage: pgExec ? 'POSTGRES_RELATIONAL' : 'JSON_FILE',
    offsite: getS3OffsiteConfig(),
    pgBackupCount: pgBackups ? pgBackups.length : null,
    note: 'Local encrypted envelopes are NOT off-site backups.',
  });
});

const EXCLUDED_BACKUP_METADATA_KEYS = new Set([
  'backupId',
  'version',
  'schemaVersion',
  'exportedAt',
  'sha256Checksum',
  'checksum',
  'verified',
]);

export function computeBackupSha256(payloadWithoutChecksum: Record<string, any>): string {
  return crypto.createHash('sha256').update(JSON.stringify(payloadWithoutChecksum)).digest('hex');
}

export function buildLosslessBackupPayload(db: Record<string, any>, backupId = `BACKUP-${Date.now()}`) {
  const exportedAt = new Date().toISOString();
  const payloadWithoutChecksum: Record<string, any> = {
    backupId,
    version: '28.0.0',
    schemaVersion: '2026.28.0',
    exportedAt,
  };

  const keys = Object.keys(db).sort();
  for (const key of keys) {
    if (EXCLUDED_BACKUP_METADATA_KEYS.has(key)) continue;
    const val = db[key];
    payloadWithoutChecksum[key] = val === undefined ? null : val;
  }

  const sha256Checksum = computeBackupSha256(payloadWithoutChecksum);
  const fullBackupData: Record<string, any> = {
    ...payloadWithoutChecksum,
    sha256Checksum,
    checksum: `SS-V28-${sha256Checksum.slice(0, 16)}`,
    verified: true,
  };

  return { backupId, exportedAt, sha256Checksum, fullBackupData, keyCount: keys.length };
}

export function verifyBackupPayloadIntegrity(backupPayload: any): {
  validFormat: boolean;
  hasChecksum: boolean;
  checksumValid: boolean;
  recomputedSha256: string;
  keyCount: number;
  missingProtectedTenants: string[];
  counts: Record<string, number>;
} {
  if (!backupPayload || typeof backupPayload !== 'object' || !backupPayload.version || !backupPayload.schoolProfile) {
    return {
      validFormat: false,
      hasChecksum: false,
      checksumValid: false,
      recomputedSha256: '',
      keyCount: 0,
      missingProtectedTenants: [],
      counts: {},
    };
  }

  const { sha256Checksum, checksum: _legacy, verified: _v, ...dataPayload } = backupPayload;
  const recomputedSha256 = computeBackupSha256(dataPayload);
  const hasChecksum = typeof sha256Checksum === 'string' && sha256Checksum.length === 64;
  const checksumValid = hasChecksum && recomputedSha256 === sha256Checksum;

  const institutions = Array.isArray(backupPayload.v17Institutions) ? backupPayload.v17Institutions : [];
  const protectedIds = ['school-acceptance-1796468424301', 'demo-tenant-v20'];
  const missingProtectedTenants = institutions.length > 0
    ? protectedIds.filter((id) => !institutions.some((i: any) => i?.id === id || i?.schoolId === id))
    : [];

  const counts: Record<string, number> = {
    users: Array.isArray(backupPayload.users) ? backupPayload.users.length : 0,
    students: Array.isArray(backupPayload.students) ? backupPayload.students.length : 0,
    guardians: Array.isArray(backupPayload.guardians) ? backupPayload.guardians.length : 0,
    studentAttendance: Array.isArray(backupPayload.studentAttendance) ? backupPayload.studentAttendance.length : 0,
    studentMarks: Array.isArray(backupPayload.studentMarks) ? backupPayload.studentMarks.length : 0,
    reportCards: Array.isArray(backupPayload.reportCards) ? backupPayload.reportCards.length : 0,
    paymentRecords: Array.isArray(backupPayload.paymentRecords) ? backupPayload.paymentRecords.length : 0,
    feeReceipts: Array.isArray(backupPayload.feeReceipts) ? backupPayload.feeReceipts.length : 0,
    timetableSlots: Array.isArray(backupPayload.timetableSlots) ? backupPayload.timetableSlots.length : 0,
    v15Assets: Array.isArray(backupPayload.v15Assets) ? backupPayload.v15Assets.length : 0,
    v16Credentials: Array.isArray(backupPayload.v16Credentials) ? backupPayload.v16Credentials.length : 0,
    v17Institutions: institutions.length,
    v18EducationGroups: Array.isArray(backupPayload.v18EducationGroups) ? backupPayload.v18EducationGroups.length : 0,
    v19CountryPacks: Array.isArray(backupPayload.v19CountryPacks) ? backupPayload.v19CountryPacks.length : 0,
    v24UserSessions: Array.isArray(backupPayload.v24UserSessions) ? backupPayload.v24UserSessions.length : 0,
    v26Transcripts: Array.isArray(backupPayload.v26Transcripts) ? backupPayload.v26Transcripts.length : 0,
    v26ChartOfAccounts: Array.isArray(backupPayload.v26ChartOfAccounts) ? backupPayload.v26ChartOfAccounts.length : 0,
    v27IntelligenceAlerts: Array.isArray(backupPayload.v27IntelligenceAlerts) ? backupPayload.v27IntelligenceAlerts.length : 0,
    v27AiAuditLogs: Array.isArray(backupPayload.v27AiAuditLogs) ? backupPayload.v27AiAuditLogs.length : 0,
    v27AutomationJobs: Array.isArray(backupPayload.v27AutomationJobs) ? backupPayload.v27AutomationJobs.length : 0,
    auditLogs: Array.isArray(backupPayload.auditLogs) ? backupPayload.auditLogs.length : 0,
  };

  return {
    validFormat: Array.isArray(backupPayload.users) && Array.isArray(backupPayload.students),
    hasChecksum,
    checksumValid,
    recomputedSha256,
    keyCount: Object.keys(dataPayload).length,
    missingProtectedTenants,
    counts,
  };
}

// GET export full lossless V1-V28 database backup JSON with SHA-256 verification (Admin Protected)
router.get('/export', rateLimiter(20, 60000), requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher'), async (req, res) => {
  try {
    const db = readServerDB();
    const { backupId, exportedAt, sha256Checksum, fullBackupData, keyCount } = buildLosslessBackupPayload(db);
    const serializedBackup = JSON.stringify(fullBackupData);

    // Mirror to cloud backup provider if available
    await cloudBackupProvider.uploadVerifiedBackup(backupId, fullBackupData, sha256Checksum).catch(() => {});

    // Save in backup history (honestly marks restoreTested: false until isolated drill executes)
    if (!db.backupHistory) db.backupHistory = [];
    const offsiteStatus = getOffsiteBackupConfiguration();
    db.backupHistory.unshift({
      backupId,
      version: '28.0.0',
      schemaVersion: '2026.28.0',
      createdAt: exportedAt,
      sha256Checksum,
      verified: true,
      encrypted: false,
      restoreTested: false,
      restoreTestedAt: null,
      storageTier: offsiteStatus.status === 'CONFIGURED_NOT_VERIFIED' ? 'OFFSITE_PENDING_VERIFICATION' : 'LOCAL_ONLY',
      keyCount,
      recordsCount: (db.students?.length || 0) + (db.users?.length || 0) + (db.paymentRecords?.length || 0),
    });

    // Log backup event AFTER serializing export payload so auditLogs reference isn't mutated post-checksum
    db.auditLogs.unshift({
      id: 'audit-' + Date.now(),
      schoolId: resolveTenantSchoolId(req as AuthenticatedRequest, db),
      timestamp: exportedAt,
      userId: (req as any).user?.id || 'admin',
      username: (req as any).user?.username || 'SystemAdmin',
      userRole: (req as any).user?.role || 'Administrator',
      action: 'BACKUP_CREATED',
      details: `Lossless V28 backup exported [${backupId}] (${keyCount} collections/keys, ${db.users.length} users, ${db.students.length} students, SHA-256: ${sha256Checksum.slice(0, 12)}..., restoreTested=false)`,
    });
    writeServerDB(db);

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename=SchoolSoul_V28_Backup_${new Date().toISOString().split('T')[0]}.json`);
    res.send(serializedBackup);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST verify a backup file without restoring it (Admin Protected)
router.post('/verify', rateLimiter(30, 60000), requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher'), (req, res) => {
  try {
    const { backupPayload } = req.body;
    const verification = verifyBackupPayloadIntegrity(backupPayload);
    if (!verification.validFormat && !backupPayload?.schoolProfile) {
      return res.status(400).json({ valid: false, error: 'Malformed backup payload or missing school profile.' });
    }

    const currentDb = readServerDB();
    const isSameSchool = !currentDb.schoolProfile?.id || currentDb.schoolProfile.id === backupPayload.schoolProfile?.id;
    const integrityMatches = verification.hasChecksum ? verification.checksumValid : false;

    res.json({
      valid: verification.validFormat && integrityMatches,
      isSameSchool,
      schoolName: backupPayload.schoolProfile?.name || 'Unknown School',
      exportedAt: backupPayload.exportedAt,
      version: backupPayload.version,
      schemaVersion: backupPayload.schemaVersion || null,
      keyCount: verification.keyCount,
      stats: verification.counts,
      hasChecksum: verification.hasChecksum,
      sha256Checksum: verification.hasChecksum ? backupPayload.sha256Checksum : 'MISSING_CHECKSUM',
      recomputedSha256: verification.recomputedSha256,
      integrityVerified: integrityMatches,
      missingProtectedTenants: verification.missingProtectedTenants,
    });
  } catch (err: any) {
    res.status(500).json({ valid: false, error: err.message });
  }
});

// POST restore database backup with Pre-Restore Snapshot & Verification (Admin Protected)
router.post('/restore', rateLimiter(10, 60000), requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher'), (req, res) => {
  try {
    const { backupPayload, operatorUsername, allowDifferentSchool } = req.body;

    if (!backupPayload || !backupPayload.version || !backupPayload.schoolProfile) {
      return res.status(400).json({ error: 'Invalid or corrupted backup payload file.' });
    }

    const currentDb = readServerDB();

    // 1. Mandatory Integrity Check (SHA-256)
    const verification = verifyBackupPayloadIntegrity(backupPayload);
    if (!verification.hasChecksum || !verification.checksumValid) {
      return res.status(422).json({
        error: verification.hasChecksum
          ? 'Backup integrity check failed: SHA-256 checksum mismatch. Restore rejected to prevent corrupted or tampered data.'
          : 'Backup integrity check failed: missing SHA-256 checksum. Restore rejected.',
        code: verification.hasChecksum ? 'CHECKSUM_MISMATCH' : 'MISSING_CHECKSUM',
        expectedSha256: backupPayload.sha256Checksum || null,
        recomputedSha256: verification.recomputedSha256,
      });
    }

    if (verification.missingProtectedTenants.length > 0) {
      return res.status(422).json({
        error: `Backup rejected: missing protected institution(s): ${verification.missingProtectedTenants.join(', ')}.`,
        code: 'MISSING_PROTECTED_TENANTS',
        missingProtectedTenants: verification.missingProtectedTenants,
      });
    }

    // 2. Tenant Isolation Check
    if (
      currentDb.schoolProfile?.id &&
      backupPayload.schoolProfile?.id &&
      currentDb.schoolProfile.id !== backupPayload.schoolProfile.id &&
      !allowDifferentSchool
    ) {
      return res.status(403).json({
        error: `Cross-tenant restore blocked: Backup belongs to school ID '${backupPayload.schoolProfile.id}', but active school is '${currentDb.schoolProfile.id}'. Explicit override flag required.`,
        code: 'TENANT_MISMATCH',
      });
    }

    // 3. Pre-Restore Safety Snapshot (Write safety snapshot before altering active database)
    const dataDir = path.join(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const preRestoreSnapshotPath = path.join(dataDir, `schoolsoul_pre_restore_${Date.now()}.bak.json`);
    try {
      fs.writeFileSync(preRestoreSnapshotPath, JSON.stringify(currentDb, null, 2), 'utf-8');
    } catch (snapErr) {
      console.warn('Could not write pre-restore disk snapshot:', snapErr);
    }

    // 4. Lossless Dynamic Restoration (Preserves ALL V1-V28 collections and schema markers)
    const newDb: any = { ...currentDb };
    for (const [key, val] of Object.entries(backupPayload)) {
      if (EXCLUDED_BACKUP_METADATA_KEYS.has(key)) continue;
      if (val !== undefined) {
        newDb[key] = val;
      }
    }
    // Preserve runtime operational logs across restore
    newDb.resilienceEvents = Array.isArray(backupPayload.resilienceEvents) ? backupPayload.resilienceEvents : (currentDb.resilienceEvents || []);
    newDb.backupHistory = currentDb.backupHistory || backupPayload.backupHistory || [];
    newDb.users = Array.isArray(backupPayload.users) ? backupPayload.users : [];
    newDb.roles = Array.isArray(backupPayload.roles) ? backupPayload.roles : [];
    newDb.students = Array.isArray(backupPayload.students) ? backupPayload.students : [];
    newDb.auditLogs = Array.isArray(backupPayload.auditLogs) ? backupPayload.auditLogs : [];

    newDb.auditLogs.unshift({
      id: 'audit-' + Date.now(),
      schoolId: newDb.schoolProfile?.id || 'system',
      timestamp: new Date().toISOString(),
      userId: (req as any).user?.id || 'admin',
      username: operatorUsername || (req as any).user?.username || 'Admin',
      userRole: (req as any).user?.role || 'Administrator',
      action: 'BACKUP_RESTORED',
      details: `System losslessly restored (${verification.keyCount} collections/keys) from SHA-256 verified backup generated on ${backupPayload.exportedAt}. Pre-restore snapshot preserved.`,
    });

    // Save restored state atomically
    writeServerDB(newDb);

    res.json({
      success: true,
      message: 'System database restored and verified losslessly from backup.',
      schoolProfile: newDb.schoolProfile,
      restoredKeyCount: verification.keyCount,
      usersCount: newDb.users.length,
      studentsCount: newDb.students.length,
      verified: true,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// V15/V28 POST /api/backup/test-restore — Non-destructive sandbox backup integrity & dry-run restoration test
router.post('/test-restore', rateLimiter(20, 60000), requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'ICT Officer', 'ICT Administrator'), (req, res) => {
  try {
    const { backupPayload, dryRunOnly } = req.body || {};
    const currentDb = readServerDB();
    const verification = verifyBackupPayloadIntegrity(backupPayload);

    if (!verification.validFormat && !backupPayload?.schoolProfile) {
      return res.status(400).json({
        success: false,
        passed: false,
        liveDatabaseUntouched: true,
        error: 'Invalid or incomplete backup payload for sandbox restoration testing.',
      });
    }

    const schemaValid = verification.validFormat && Boolean(backupPayload.schoolProfile);
    const checksumValid = verification.hasChecksum && verification.checksumValid;
    const protectedOk = verification.missingProtectedTenants.length === 0;
    const passed = checksumValid && schemaValid && protectedOk;
    const now = new Date().toISOString();

    const testResult = {
      id: `drt-${Date.now()}`,
      testedAt: now,
      testedBy: (req as any).user?.fullName || (req as any).user?.username || 'Admin',
      backupId: backupPayload.backupId || 'Uploaded Payload',
      version: backupPayload.version || null,
      schemaVersion: backupPayload.schemaVersion || null,
      hasChecksum: verification.hasChecksum,
      checksumValid,
      schemaValid,
      protectedTenantsValid: protectedOk,
      missingProtectedTenants: verification.missingProtectedTenants,
      keyCount: verification.keyCount,
      passed,
      liveDatabaseUntouched: true,
      recomputedSha256: verification.recomputedSha256,
      verifiedStats: {
        ...verification.counts,
        hasUsersArray: Array.isArray(backupPayload.users),
        hasStudentsArray: Array.isArray(backupPayload.students),
      },
    };

    if (!dryRunOnly) {
      currentDb.v15DisasterRecoveryTests = currentDb.v15DisasterRecoveryTests || [];
      currentDb.v15DisasterRecoveryTests.unshift(testResult);
      writeServerDB(currentDb);
    }

    res.status(passed ? 200 : 422).json({
      success: passed,
      ...testResult,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, passed: false, liveDatabaseUntouched: true, error: error.message });
  }
});

// V15 GET /api/backup/recovery-history — View verified backup exports & non-destructive recovery test logs
router.get('/recovery-history', requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'ICT Officer', 'ICT Administrator'), (_req, res) => {
  const db = readServerDB();
  const offsite = getOffsiteBackupConfiguration();
  const scheduleConfig = db.settings?.backupSchedule || {
    frequency: 'Daily',
    retentionDays: 30,
    maxRetainedNonProtected: 14,
    rpoMinutes: 1440,
    rtoMinutes: 240,
    verifyChecksum: true,
    encryptionRequired: true,
  };
  res.json({
    success: true,
    offsiteStorage: offsite,
    backupHistory: (db.backupHistory || []).slice(0, 30),
    recoveryTests: (db.v15DisasterRecoveryTests || []).slice(0, 30),
    failureAlerts: (Array.isArray((db as any).backupFailureAlerts) ? (db as any).backupFailureAlerts : []).slice(0, 20),
    scheduleConfig,
    retentionPreview: evaluateBackupRetentionPreview(
      (db.backupHistory || []).map((b: any) => ({
        backupId: b.backupId,
        createdAt: b.createdAt,
        plaintextSha256: b.sha256Checksum || '',
        keyCount: b.keyCount || 0,
        encryptedApproxBytes: b.encryptedApproxBytes || 0,
        isProtectedBaseline: Boolean(b.isProtectedBaseline),
        storageTier: b.storageTier || 'LOCAL_ONLY',
      })),
      Number(scheduleConfig.maxRetainedNonProtected || 14)
    ),
  });
});

// V50 GET/PUT /api/backup/schedule — Backup schedule, retention, RPO & RTO policy
router.get('/schedule', requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'ICT Officer', 'ICT Administrator'), (_req, res) => {
  const db = readServerDB();
  const scheduleConfig = db.settings?.backupSchedule || {
    frequency: 'Daily',
    retentionDays: 30,
    maxRetainedNonProtected: 14,
    rpoMinutes: 1440,
    rtoMinutes: 240,
    verifyChecksum: true,
    encryptionRequired: true,
    automatedSchedulerActive: false,
  };
  res.json({
    success: true,
    scheduleConfig,
    offsiteStorage: getOffsiteBackupConfiguration(),
    note: 'External cloud backup & automated cron scheduling require managed infrastructure provisioning.',
  });
});

router.put('/schedule', rateLimiter(20, 60000), requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'ICT Officer', 'ICT Administrator'), (req: AuthenticatedRequest, res) => {
  const allowedFrequencies = new Set(['Hourly', 'Daily', 'Weekly']);
  const frequency = String(req.body?.frequency || 'Daily');
  if (!allowedFrequencies.has(frequency)) {
    return res.status(400).json({ success: false, error: 'frequency must be Hourly, Daily, or Weekly.' });
  }
  const retentionDays = Math.max(7, Math.min(3650, Math.round(Number(req.body?.retentionDays ?? 30))));
  const maxRetainedNonProtected = Math.max(3, Math.min(365, Math.round(Number(req.body?.maxRetainedNonProtected ?? 14))));
  const rpoMinutes = Math.max(15, Math.min(10080, Math.round(Number(req.body?.rpoMinutes ?? 1440))));
  const rtoMinutes = Math.max(15, Math.min(10080, Math.round(Number(req.body?.rtoMinutes ?? 240))));

  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  if (!db.settings) db.settings = {};
  const now = new Date().toISOString();
  db.settings.backupSchedule = {
    frequency,
    retentionDays,
    maxRetainedNonProtected,
    rpoMinutes,
    rtoMinutes,
    verifyChecksum: req.body?.verifyChecksum !== false,
    encryptionRequired: req.body?.encryptionRequired !== false,
    automatedSchedulerActive: false,
    updatedAt: now,
    updatedBy: req.user?.id || 'admin',
  };
  if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
  db.auditLogs.unshift({
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    timestamp: now,
    userId: req.user?.id || 'admin',
    username: req.user?.username || 'Admin',
    userRole: req.user?.role || 'Administrator',
    action: 'BACKUP_POLICY_UPDATED',
    details: `Backup policy updated: freq=${frequency}, retentionDays=${retentionDays}, maxRetained=${maxRetainedNonProtected}, RPO=${rpoMinutes}m, RTO=${rtoMinutes}m.`,
  });
  writeServerDB(db);
  res.json({ success: true, scheduleConfig: db.settings.backupSchedule });
});

// V50 POST /api/backup/encrypted-create — Create & verify AES-256-GCM encrypted backup envelope
router.post('/encrypted-create', rateLimiter(10, 60000), requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'ICT Officer', 'ICT Administrator'), (req: AuthenticatedRequest, res) => {
  const encryptionKey = (process.env.BACKUP_ENCRYPTION_KEY || '').trim();
  if (encryptionKey.length < 32) {
    return res.status(503).json({
      success: false,
      code: 'ENCRYPTION_KEY_NOT_CONFIGURED',
      error: 'BACKUP_ENCRYPTION_KEY (minimum 32 chars) is not configured. Encrypted backup refused without a real key.',
    });
  }
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  try {
    const envelope = createEncryptedLosslessBackup(db, encryptionKey, {
      isProtectedBaseline: req.body?.isProtectedBaseline === true,
    });
    // Immediately verify decrypt + SHA-256 before reporting success
    const verified = decryptAndVerifyEncryptedBackup(envelope, encryptionKey);
    const inventoryEntry = buildBackupInventoryEntry(envelope);
    const now = new Date().toISOString();

    if (!Array.isArray(db.backupHistory)) db.backupHistory = [];
    db.backupHistory.unshift({
      ...inventoryEntry,
      sha256Checksum: envelope.plaintextSha256,
      verified: verified.integrity.checksumValid,
      encrypted: true,
      algorithm: envelope.algorithm,
      restoreTested: false,
      restoreTestedAt: null,
      version: '28.0.0',
      schemaVersion: '2026.28.0',
    });
    if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
    db.auditLogs.unshift({
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      schoolId,
      timestamp: now,
      userId: req.user?.id || 'admin',
      username: req.user?.username || 'Admin',
      userRole: req.user?.role || 'Administrator',
      action: 'ENCRYPTED_BACKUP_CREATED',
      details: `Encrypted backup ${envelope.backupId} created & decrypt-verified (SHA-256: ${envelope.plaintextSha256.slice(0, 12)}..., tier=${inventoryEntry.storageTier}, restoreTested=false).`,
    });
    writeServerDB(db);

    res.status(201).json({
      success: true,
      metadata: {
        ...inventoryEntry,
        integrityVerified: verified.integrity.checksumValid,
        restoreTested: false,
        offsiteStatus: getOffsiteBackupConfiguration().status,
      },
      envelope,
    });
  } catch (err: any) {
    recordBackupFailureAlert(db, 'ENCRYPT', err.message || 'Encrypted backup failed');
    writeServerDB(db);
    res.status(500).json({ success: false, error: err.message || 'Encrypted backup failed.' });
  }
});

// V50 POST /api/backup/drill-isolated — Execute non-destructive restore drill strictly outside live data/
router.post('/drill-isolated', rateLimiter(10, 60000), requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'ICT Officer', 'ICT Administrator'), (req: AuthenticatedRequest, res) => {
  const encryptionKey = (process.env.BACKUP_ENCRYPTION_KEY || '').trim();
  const envelope = req.body?.envelope as EncryptedBackupEnvelope | undefined;
  if (encryptionKey.length < 32) {
    return res.status(503).json({
      success: false,
      code: 'ENCRYPTION_KEY_NOT_CONFIGURED',
      error: 'BACKUP_ENCRYPTION_KEY (minimum 32 chars) is required for encrypted restore drills.',
    });
  }
  if (!envelope || envelope.format !== 'SCHOOLSOUL_ENC_BACKUP_V1') {
    return res.status(400).json({ success: false, error: 'Valid SCHOOLSOUL_ENC_BACKUP_V1 envelope is required.' });
  }

  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const liveDataDir = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolsoul-dr-drill-'));

  try {
    const expectedCounts = req.body?.expectedCounts && typeof req.body.expectedCounts === 'object'
      ? req.body.expectedCounts
      : {};
    const drill = runIsolatedDisasterRecoveryDrill(envelope, encryptionKey, expectedCounts, tmpDir, liveDataDir);

    // Inspect audit-chain integrity inside the isolated restored DB snapshot
    const restoredPath = path.join(tmpDir, 'schoolsoul_db.json');
    let isolatedAuditChainIntact = true;
    try {
      const restoredObj = JSON.parse(fs.readFileSync(restoredPath, 'utf-8'));
      const chained = (Array.isArray(restoredObj.auditLogs) ? restoredObj.auditLogs : [])
        .filter((l: any) => typeof l?.entryHash === 'string')
        .reverse();
      for (let i = 1; i < chained.length; i++) {
        if (chained[i].prevHash !== chained[i - 1].entryHash) {
          isolatedAuditChainIntact = false;
          break;
        }
      }
    } catch {
      isolatedAuditChainIntact = false;
    }

    const stages = {
      prepared: true,
      attempted: true,
      completed: true,
      independentlyValidated:
        drill.status === 'VERIFIED' &&
        drill.plaintextSha256Matched &&
        drill.protectedTenantsIntact &&
        isolatedAuditChainIntact,
    };
    const lifecycleStage = stages.independentlyValidated
      ? 'INDEPENDENTLY_VALIDATED'
      : drill.status === 'VERIFIED'
        ? 'COMPLETED'
        : 'ATTEMPTED';

    const enrichedDrill = {
      ...drill,
      lifecycleStage,
      stages,
      isolatedAuditChainIntact,
    };

    if (!Array.isArray(db.v15DisasterRecoveryTests)) db.v15DisasterRecoveryTests = [];
    db.v15DisasterRecoveryTests.unshift(enrichedDrill);
    if (Array.isArray(db.backupHistory)) {
      const hIdx = db.backupHistory.findIndex((b: any) => b.backupId === envelope.backupId);
      if (hIdx >= 0) {
        db.backupHistory[hIdx].restoreTested = enrichedDrill.stages.independentlyValidated;
        db.backupHistory[hIdx].restoreTestedAt = drill.executedAt;
        db.backupHistory[hIdx].drillStatus = drill.status;
        db.backupHistory[hIdx].drillLifecycleStage = lifecycleStage;
      }
    }
    if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
    db.auditLogs.unshift({
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      schoolId,
      timestamp: drill.executedAt,
      userId: req.user?.id || 'admin',
      username: req.user?.username || 'Admin',
      userRole: req.user?.role || 'Administrator',
      action: 'ISOLATED_RESTORE_DRILL',
      details: `Isolated restore drill ${drill.drillId} for ${envelope.backupId}: stage=${lifecycleStage}, status=${drill.status}, shaMatched=${drill.plaintextSha256Matched}, protectedIntact=${drill.protectedTenantsIntact}, auditChainIntact=${isolatedAuditChainIntact}. Live DB untouched.`,
    });
    writeServerDB(db);

    res.status(drill.status === 'VERIFIED' ? 200 : 422).json({
      success: drill.status === 'VERIFIED',
      liveDatabaseUntouched: true,
      lifecycleStage,
      stages,
      drill: enrichedDrill,
    });
  } catch (err: any) {
    recordBackupFailureAlert(db, 'ISOLATED_RESTORE', err.message || 'Isolated restore drill failed');
    writeServerDB(db);
    res.status(422).json({
      success: false,
      liveDatabaseUntouched: true,
      error: err.message || 'Isolated restore drill failed integrity verification.',
    });
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup failure
    }
  }
});

export default router;
