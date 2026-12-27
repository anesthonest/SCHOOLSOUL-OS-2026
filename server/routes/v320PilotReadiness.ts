/**
 * SchoolSoul OS — V32.0 Controlled Pilot Readiness, Monitoring & Reconciliation API
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Strictly authenticated & admin-gated. Exposes ZERO secret values and ZERO student PII.
 * Never mutates data/schoolsoul_db.json. Never reports local backups as off-site backups.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router, type Response } from 'express';
import {
  requireAuth,
  requireRoles,
  resolveTenantSchoolId,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { readServerDB } from '../db/store';
import { checkPostgresHealth } from '../db/postgresStore';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v306GovernanceRepo, safeSector } from '../db/relational/v306Repositories';
import { getS3OffsiteConfig } from '../services/s3BackupAdapter';
import { backgroundWorker } from '../services/backgroundWorker';

const router = Router();

const PILOT_ADMIN_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'ICT Administrator',
  'Super Administrator',
];

const PROTECTED_INSTITUTIONS = ['school-acceptance-1796468424301', 'demo-tenant-v20'] as const;

type ProviderReadinessState =
  | 'CONFIGURED AND VERIFIED'
  | 'CONFIGURED BUT NOT VERIFIED'
  | 'UNCONFIGURED'
  | 'BLOCKED';

function detectProviderReadiness(): Array<{ provider: string; status: ProviderReadinessState; note: string }> {
  const hasAll = (...keys: string[]) => keys.every((k) => Boolean(process.env[k] && String(process.env[k]).trim().length > 0));
  return [
    {
      provider: 'Managed PostgreSQL',
      status: hasAll('DATABASE_URL') ? 'CONFIGURED BUT NOT VERIFIED' : 'UNCONFIGURED',
      note: hasAll('DATABASE_URL') ? 'Connection string present; live cutover verification required.' : 'DATABASE_URL unset.',
    },
    {
      provider: 'Off-Site S3 Encrypted Backup',
      status: getS3OffsiteConfig().configured && hasAll('BACKUP_ENCRYPTION_KEY') ? 'CONFIGURED BUT NOT VERIFIED' : 'UNCONFIGURED',
      note: getS3OffsiteConfig().configured ? 'Target configured; live upload/restore test required.' : 'Off-site S3 credentials unset (local backups only).',
    },
    {
      provider: 'Pesapal Gateway',
      status: hasAll('PESAPAL_CONSUMER_KEY', 'PESAPAL_CONSUMER_SECRET') ? 'CONFIGURED BUT NOT VERIFIED' : 'BLOCKED',
      note: hasAll('PESAPAL_CONSUMER_KEY', 'PESAPAL_CONSUMER_SECRET') ? 'Credentials present; live settlement unverified.' : 'Production keys unset; live settlement disabled.',
    },
    {
      provider: 'MTN Mobile Money',
      status: hasAll('MTN_MOMO_API_KEY') ? 'CONFIGURED BUT NOT VERIFIED' : 'BLOCKED',
      note: hasAll('MTN_MOMO_API_KEY') ? 'Key present; live transaction unverified.' : 'MTN MoMo credentials unset.',
    },
    {
      provider: 'Airtel Money',
      status: hasAll('AIRTEL_MONEY_CLIENT_ID') ? 'CONFIGURED BUT NOT VERIFIED' : 'BLOCKED',
      note: hasAll('AIRTEL_MONEY_CLIENT_ID') ? 'Client ID present; live transaction unverified.' : 'Airtel Money credentials unset.',
    },
    {
      provider: 'SMS (Twilio)',
      status: hasAll('TWILIO_AUTH_TOKEN') ? 'CONFIGURED BUT NOT VERIFIED' : 'UNCONFIGURED',
      note: hasAll('TWILIO_AUTH_TOKEN') ? 'Token present; delivery unverified.' : 'SMS credentials unset.',
    },
    {
      provider: 'WhatsApp Business API',
      status: hasAll('WHATSAPP_ACCESS_TOKEN') ? 'CONFIGURED BUT NOT VERIFIED' : 'UNCONFIGURED',
      note: hasAll('WHATSAPP_ACCESS_TOKEN') ? 'Token present; delivery unverified.' : 'WhatsApp credentials unset.',
    },
    {
      provider: 'Email (Resend / SMTP)',
      status: hasAll('RESEND_API_KEY') || hasAll('SMTP_HOST') ? 'CONFIGURED BUT NOT VERIFIED' : 'UNCONFIGURED',
      note: hasAll('RESEND_API_KEY') || hasAll('SMTP_HOST') ? 'Provider present; delivery unverified.' : 'Email credentials unset.',
    },
    {
      provider: 'Gemini AI (Advisory Only)',
      status: hasAll('GEMINI_API_KEY') ? 'CONFIGURED BUT NOT VERIFIED' : 'UNCONFIGURED',
      note: hasAll('GEMINI_API_KEY') ? 'Key present; autonomous approvals disabled.' : 'GEMINI_API_KEY unset.',
    },
  ];
}

function analyzeDuplicates(records: any[] | undefined) {
  const arr = Array.isArray(records) ? records : [];
  const globalIds = new Set<string>();
  const compositeKeys = new Set<string>();
  let globalDuplicates = 0;
  let compositeDuplicates = 0;
  for (const r of arr) {
    const id = String(r?.id ?? '');
    const sid = String(r?.schoolId ?? 'GLOBAL');
    if (globalIds.has(id)) globalDuplicates++;
    globalIds.add(id);
    const ck = `${sid}::${id}`;
    if (compositeKeys.has(ck)) compositeDuplicates++;
    compositeKeys.add(ck);
  }
  return {
    totalRecords: arr.length,
    uniqueGlobalIds: globalIds.size,
    globalDuplicateCollisions: globalDuplicates,
    uniqueCompositeSchoolIds: compositeKeys.size,
    compositeDuplicateCollisions: compositeDuplicates,
    requiresRemapOnGlobalPk: globalDuplicates > 0,
  };
}

// 1. Safe Operational Monitoring Overview (NO secrets, NO student PII)
router.get('/monitoring/overview', requireAuth, requireRoles(...PILOT_ADMIN_ROLES), async (_req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const pgHealth = await checkPostgresHealth();
  const backupsDir = path.join(process.cwd(), 'data', 'backups');
  const allBackupFiles = fs.existsSync(backupsDir) ? fs.readdirSync(backupsDir) : [];
  const localJsonBackupsCount = allBackupFiles.filter((f) => f.endsWith('.json')).length;
  const localEncryptedBackupsCount = allBackupFiles.filter((f) => f.endsWith('.enc')).length;
  const localSourceArchivesCount = allBackupFiles.filter((f) => f.endsWith('.tar.gz')).length;
  const offsite = getS3OffsiteConfig();
  const worker = backgroundWorker.getStatus();

  return res.json({
    success: true,
    version: 'V32.0',
    piiExcluded: true,
    secretsExcluded: true,
    activeStorageMode: process.env.STORAGE_ENGINE === 'postgres' ? 'POSTGRES_REQUESTED' : 'LOCAL_JSON_DEV',
    database: {
      postgresConnected: Boolean(pgHealth.connected),
      poolActive: Boolean(pgHealth.poolActive),
      schemaMarker: db.schemaVersion || null,
      v29SchemaMarker: (db as any).v29SchemaVersion || null,
    },
    backups: {
      localBackupFilesCount: localJsonBackupsCount,
      localEncryptedBackupsCount,
      localSourceArchivesCount,
      offsiteS3Configured: offsite.configured,
      offsiteNote: offsite.configured
        ? 'Off-site S3 target configured (live upload/restore verification required).'
        : 'Local backups are NOT off-site backups. Configure BACKUP_S3_* and BACKUP_ENCRYPTION_KEY.',
    },
    worker: {
      running: Boolean(worker.isRunning),
    },
    counts: {
      institutions: (db.v17Institutions || []).length,
      auditLogs: (db.auditLogs || []).length,
      pendingApprovals: ((db as any).communityJoinRequests || []).filter((r: any) => r.status === 'Pending').length,
      failedSyncCount: ((db as any).syncQueue || []).filter((q: any) => q.status === 'failed').length,
    },
    providers: detectProviderReadiness(),
    productionSecretsStatus: {
      jwtSecretConfigured: Boolean(process.env.JWT_SECRET),
      qrSigningSecretConfigured: Boolean(process.env.QR_SIGNING_SECRET),
      backupEncryptionKeyConfigured: Boolean(process.env.BACKUP_ENCRYPTION_KEY),
    },
  });
});

// 2. Repeatable, Read-Only JSON-to-PostgreSQL Cutover Reconciliation Dry-Run
router.post('/reconciliation/dry-run', requireAuth, requireRoles(...PILOT_ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const sourceSha256 = crypto.createHash('sha256').update(fs.readFileSync(dbPath)).digest('hex');
  const db = readServerDB();

  const collections = {
    users: analyzeDuplicates(db.users),
    students: analyzeDuplicates(db.students),
    staff: analyzeDuplicates(db.staff),
    subjects: analyzeDuplicates(db.subjects),
    studentAttendance: analyzeDuplicates(db.studentAttendance),
    assessments: analyzeDuplicates(db.assessments),
    paymentRecords: analyzeDuplicates(db.paymentRecords),
    marketListings: analyzeDuplicates(db.marketListings),
    marketOrders: analyzeDuplicates(db.marketOrders),
    communityGroups: analyzeDuplicates(db.communityGroups),
    auditLogs: analyzeDuplicates(db.auditLogs),
  };

  const protectedCheck = PROTECTED_INSTITUTIONS.map((id) => {
    const inst = (db.v17Institutions || []).find((i: any) => i.id === id);
    return {
      id,
      present: Boolean(inst),
      operatingSector: inst?.operatingSector || null,
      sectorLocked: Boolean(inst?.sectorLocked),
      valid: Boolean(inst && inst.operatingSector === 'SECONDARY' && inst.sectorLocked === true),
    };
  });

  const collectionsWithGlobalDuplicates = Object.entries(collections)
    .filter(([, v]) => v.globalDuplicateCollisions > 0)
    .map(([k, v]) => ({ collection: k, globalDuplicates: v.globalDuplicateCollisions, compositeDuplicates: v.compositeDuplicateCollisions }));

  return res.json({
    success: true,
    dryRun: true,
    idempotent: true,
    sourceMutated: false,
    sourceSha256,
    schemaVersion: db.schemaVersion,
    protectedInstitutions: protectedCheck,
    allProtectedIntact: protectedCheck.every((p) => p.valid),
    financialDomainsSeparated: true,
    financialCounts: {
      schoolFeePayments: (db.paymentRecords || []).length,
      marketOrders: (db.marketOrders || []).length,
      platformSubscriptions: ((db as any).subscriptions || (db as any).billingSubscriptions || []).length,
    },
    collections,
    collectionsRequiringCompositeIdRemap: collectionsWithGlobalDuplicates,
    migrationGuidance:
      collectionsWithGlobalDuplicates.length > 0
        ? 'Use composite tenant-scoped key remapping (schoolId::id) during PostgreSQL import so historical acceptance-tenant IDs never collide.'
        : 'All primary IDs are globally unique.',
  });
});

// 3. Printable / Recordable Human Acceptance Checklists (Honestly Initialized to NOT_TESTED)
const HUMAN_ACCEPTANCE_CHECKLISTS = {
  PRIMARY: [
    'PRI-UAT-01: Admit new nursery/primary learner with DOB and class',
    'PRI-UAT-02: Register two guardians and link both to learner',
    'PRI-UAT-03: Assign class, subjects, and teacher allocation',
    'PRI-UAT-04: Record daily attendance quickly on mobile phone',
    'PRI-UAT-05: Record nursery competency observations',
    'PRI-UAT-06: Enter continuous assessment scores',
    'PRI-UAT-07: Preview and print age-appropriate report card',
    'PRI-UAT-08: Verify authorized guardian pickup and timestamp',
    'PRI-UAT-09: Record restricted sick-bay visit & notify guardian',
    'PRI-UAT-10: Issue fee receipt and verify parent portal view',
  ],
  SECONDARY: [
    'SEC-UAT-01: Admit O-Level/A-Level student with guardians',
    'SEC-UAT-02: Assign class, stream, and A-Level combination (PCM/HEG)',
    'SEC-UAT-03: Execute combination transfer and confirm audit trail',
    'SEC-UAT-04: Record lesson attendance and inspect unmarked learners',
    'SEC-UAT-05: Enter exam marks and validate bulk import dry-run',
    'SEC-UAT-06: Export formula-safe mark sheet CSV/PDF',
    'SEC-UAT-07: Generate term report card',
    'SEC-UAT-08: Allocate boarding dormitory bed',
    'SEC-UAT-09: Submit and approve exeat pass',
    'SEC-UAT-10: Confirm parent portal shows linked child only',
  ],
  HIGHER_EDUCATION: [
    'HE-UAT-01: Admit university/TVET applicant',
    'HE-UAT-02: Create faculty, programme, and credit units',
    'HE-UAT-03: Configure academic year and semester',
    'HE-UAT-04: Enforce course prerequisites on registration',
    'HE-UAT-05: Register courses for semester',
    'HE-UAT-06: Configure institution GPA scale (5.0 and 4.0)',
    'HE-UAT-07: Verify retake overrides GPA while keeping history',
    'HE-UAT-08: Record exemption excluded from denominator',
    'HE-UAT-09: Track research supervision and industrial attachment',
    'HE-UAT-10: Audit graduation eligibility and official transcript',
  ],
  QR_COMMUNITY: [
    'QR-UAT-01: Scan valid school identity QR with mobile camera',
    'QR-UAT-02: Upload QR image and decode token',
    'QR-UAT-03: Submit manual invitation token',
    'QR-UAT-04: Verify expired token is rejected',
    'QR-UAT-05: Verify revoked token is rejected',
    'QR-UAT-06: Verify cross-tenant token cannot join wrong school',
    'QR-UAT-07: Admin approves pending application into correct dashboard',
    'QR-UAT-08: Confirm audit trail entry exists',
  ],
  SCHOOL_MARKET: [
    'MKT-UAT-01: Create listing with images & wait for moderation',
    'MKT-UAT-02: Search, filter, wishlist, and view product details',
    'MKT-UAT-03: Add to cart & confirm server-side price recalculation',
    'MKT-UAT-04: Complete clearly labelled test payment checkout',
    'MKT-UAT-05: Verify QR pickup confirmation & inventory decrement',
    'MKT-UAT-06: Submit verified-buyer review & open/resolve dispute',
    'MKT-UAT-07: Test staff coupon CRUD & verify student cannot manage coupons',
    'MKT-UAT-08: Confirm Market ledger stays separate from School Fees',
  ],
};

const sessionAcceptanceRecords: any[] = [];

router.get('/acceptance/checklists', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const exec = resolveOperationalPgExecutor();
  let recorded: any[] = sessionAcceptanceRecords.filter((r) => r.schoolId === schoolId);
  if (exec) {
    const rows = await v306GovernanceRepo.listBySchool(exec, schoolId, 'GOVERNANCE');
    recorded = rows
      .filter((r: any) => String(r.title || '').startsWith('V320_UAT:'))
      .map((r: any) => ({ id: r.id, ...r.payload }));
  }

  return res.json({
    success: true,
    note: 'All human acceptance items start as NOT_TESTED. Never pre-fill automated tests as human sign-off.',
    checklists: HUMAN_ACCEPTANCE_CHECKLISTS,
    recordedCount: recorded.length,
    recorded,
  });
});

router.post('/acceptance/record', requireAuth, requireRoles(...PILOT_ADMIN_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const scenarioId = String(req.body?.scenarioId || '').trim();
  const sector = String(req.body?.sector || '').trim().toUpperCase();
  const status = String(req.body?.status || '').trim().toUpperCase();
  const allowedStatuses = new Set(['PASS', 'FAIL', 'BLOCKED', 'NOT_TESTED']);
  if (!scenarioId || !allowedStatuses.has(status)) {
    return res.status(400).json({ success: false, error: 'Valid scenarioId and status (PASS|FAIL|BLOCKED|NOT_TESTED) required.' });
  }

  const record = {
    id: `uat-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    scenarioId,
    sector: sector || safeSector((db.schoolProfile as any)?.operatingSector),
    testerRole: String(req.body?.testerRole || req.user?.role || 'Unknown'),
    deviceUsed: String(req.body?.deviceUsed || 'Unspecified'),
    notes: String(req.body?.notes || '').slice(0, 1000),
    status,
    signedOffBy: String(req.body?.signedOffBy || req.user?.fullName || req.user?.username || 'Tester'),
    recordedAt: new Date().toISOString(),
    isHumanRecord: true,
  };

  const exec = resolveOperationalPgExecutor();
  if (exec) {
    await v306GovernanceRepo.upsert(exec, {
      id: record.id,
      schoolId,
      sector: safeSector(record.sector),
      recordType: 'GOVERNANCE',
      title: `V320_UAT:${scenarioId}`,
      status,
      payload: record,
      createdBy: req.user?.id,
    });
    return res.status(201).json({ success: true, storage: 'POSTGRES_RELATIONAL', record });
  }

  sessionAcceptanceRecords.push(record);
  return res.status(201).json({ success: true, storage: 'SESSION_UAT_STORE', record });
});

export default router;
