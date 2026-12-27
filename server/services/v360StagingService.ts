/**
 * SchoolSoul OS — V36.0 Staging Deployment, Non-Superuser RLS Verifier,
 * Legacy Quarantine Manifest, 18-Step Pilot Onboarding & 6-State Acceptance Engine
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Strictly zero-secret, zero-PII, non-destructive service layer extending V32–V35.
 * Never fabricates external connectivity, real testers, or live provider confirmations.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { SqlExecutor } from '../db/relational/storageEngine';
import { v306GovernanceRepo } from '../db/relational/v306Repositories';
import { evaluateProductionSecrets } from '../config/productionSecrets';
import { getS3OffsiteConfig } from './s3BackupAdapter';
import { V350_CHECKLIST_META, buildProvidersMaturityMatrix } from './v350OperationalService';
import { PROTECTED_INSTITUTION_IDS } from '../db/relational/v330IdentityMigrationEngine';

export const V360_VERSION = '2026.36.0';

export type AcceptanceStateV36 =
  | 'NOT_TESTED'
  | 'IN_PROGRESS'
  | 'BLOCKED'
  | 'PASSED'
  | 'FAILED'
  | 'SIGNED_OFF';

export type ReleaseClassificationV36 =
  | 'DEVELOPMENT IN PROGRESS'
  | 'INTERNAL TESTING READY'
  | 'STAGING DEPLOYMENT VERIFIED'
  | 'CONTROLLED PILOT READY'
  | 'PRODUCTION READY';

export interface NonSuperuserRlsReport {
  environment: 'LOCAL_ISOLATED_PGLITE' | 'MANAGED_STAGING_PG';
  runtimeRole: string;
  roleIsSuperuser: boolean;
  roleCanBypassRls: boolean;
  missingContextSelectRowCount: number;
  missingContextInsertBlocked: boolean;
  tenantASelectDistinctTenants: string[];
  tenantACrossReadCount: number;
  tenantACrossUpdateAffectedRows: number;
  tenantACrossDeleteAffectedRows: number;
  tenantACrossInsertBlocked: boolean;
  tenantBSelectDistinctTenants: string[];
  allChecksPassed: boolean;
  checkedAt: string;
}

export interface LegacyQuarantineItem {
  collection: string;
  totalRecords: number;
  missingSchoolIdCount: number;
  sampleOpaqueIds: string[];
  quarantineAction: 'GLOBAL_AUDIT_ARCHIVE' | 'LEGACY_NOTIFICATION_ARCHIVE' | 'OPERATOR_BACKFILL_REVIEW';
  autoAssignedToAnyTenant: false;
}

export interface AcceptanceExecutionRecord {
  id: string;
  scenarioId: string;
  state: AcceptanceStateV36;
  testerName: string;
  testerRole: string;
  deviceUsed: string;
  browserUsed: string;
  actualResult: string;
  evidenceRef: string;
  defectNotes: string;
  signedOffAt: string | null;
  recordedAt: string;
}

export const V360_PILOT_ONBOARDING_STEPS = [
  { step: 1, key: 'SCHOOL_APPLICATION', label: 'School application', requiresHumanAuth: true },
  { step: 2, key: 'INSTITUTION_VERIFICATION', label: 'Institution verification', requiresHumanAuth: true },
  { step: 3, key: 'SECTOR_SELECTION', label: 'Sector selection (PRIMARY / SECONDARY / HIGHER_EDUCATION)', requiresHumanAuth: true },
  { step: 4, key: 'PERMANENT_SECTOR_LOCK', label: 'Permanent sector lock enforcement', requiresHumanAuth: false },
  { step: 5, key: 'SCHOOL_IDENTITY_SETUP', label: 'School identity setup (dedicated tenant ID)', requiresHumanAuth: true },
  { step: 6, key: 'BRANDING_AND_LOGO', label: 'School logo and branding', requiresHumanAuth: true },
  { step: 7, key: 'ADMIN_ACCOUNT', label: 'Administrator account creation', requiresHumanAuth: true },
  { step: 8, key: 'STAFF_ONBOARDING', label: 'Staff onboarding', requiresHumanAuth: true },
  { step: 9, key: 'STUDENT_IMPORT', label: 'Student import (dry-run validated)', requiresHumanAuth: true },
  { step: 10, key: 'PARENT_COMMUNITY_INVITES', label: 'Parent and community invitations', requiresHumanAuth: true },
  { step: 11, key: 'ROLE_PERMISSION_ASSIGNMENT', label: 'Role and permission assignment', requiresHumanAuth: true },
  { step: 12, key: 'RULES_AND_CONFIG', label: 'School rules and configuration', requiresHumanAuth: true },
  { step: 13, key: 'QR_COMMUNITY_ACTIVATION', label: 'QR Community activation', requiresHumanAuth: false },
  { step: 14, key: 'SCHOOL_MARKET_CONFIG', label: 'School Market configuration (optional)', requiresHumanAuth: true },
  { step: 15, key: 'BACKUP_ACTIVATION', label: 'Encrypted off-site backup activation', requiresHumanAuth: false },
  { step: 16, key: 'STAFF_ORIENTATION', label: 'Staff orientation & training', requiresHumanAuth: true },
  { step: 17, key: 'PILOT_ACCEPTANCE', label: '46-item pilot acceptance sign-off', requiresHumanAuth: true },
  { step: 18, key: 'PILOT_ACTIVATION', label: 'Explicit pilot activation authorization', requiresHumanAuth: true },
] as const;

const OPERATIONAL_MISSING_SCHOOL_COLLECTIONS: Array<{
  collection: string;
  action: LegacyQuarantineItem['quarantineAction'];
}> = [
  { collection: 'users', action: 'OPERATOR_BACKFILL_REVIEW' },
  { collection: 'staffProfiles', action: 'OPERATOR_BACKFILL_REVIEW' },
  { collection: 'auditLogs', action: 'GLOBAL_AUDIT_ARCHIVE' },
  { collection: 'notifications', action: 'LEGACY_NOTIFICATION_ARCHIVE' },
];

export function buildLegacyQuarantineManifest(db: Record<string, any>) {
  const items: LegacyQuarantineItem[] = [];
  for (const spec of OPERATIONAL_MISSING_SCHOOL_COLLECTIONS) {
    const arr = Array.isArray(db[spec.collection]) ? db[spec.collection] : [];
    const missing = arr.filter((r: any) => !r?.schoolId && !r?.school_id && !r?.institutionId);
    if (missing.length > 0) {
      items.push({
        collection: spec.collection,
        totalRecords: arr.length,
        missingSchoolIdCount: missing.length,
        sampleOpaqueIds: missing.slice(0, 5).map((r: any) => String(r?.id ?? '')).filter(Boolean),
        quarantineAction: spec.action,
        autoAssignedToAnyTenant: false,
      });
    }
  }
  return {
    version: V360_VERSION,
    piiExcluded: true,
    totalQuarantinedRecords: items.reduce((s, i) => s + i.missingSchoolIdCount, 0),
    protectedTenantsUntouched: PROTECTED_INSTITUTION_IDS,
    items,
  };
}

/**
 * Executes REAL PostgreSQL Row-Level Security verification using a dedicated
 * NOSUPERUSER NOBYPASSRLS runtime role (`schoolsoul_app_runtime`) — never relies
 * solely on policy metadata inspection!
 */
export async function runNonSuperuserRlsVerification(
  exec: SqlExecutor,
  environment: NonSuperuserRlsReport['environment']
): Promise<NonSuperuserRlsReport> {
  const roleName = 'schoolsoul_app_runtime';
  const tenantA = 'v36-rls-tenant-a';
  const tenantB = 'v36-rls-tenant-b';

  // Seed two synthetic isolated tenants using admin/owner connection
  await exec.query(
    `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked)
     VALUES ($1, 'V36 RLS Tenant A', 'PRIMARY', TRUE),
            ($2, 'V36 RLS Tenant B', 'SECONDARY', TRUE)
     ON CONFLICT (id) DO NOTHING`,
    [tenantA, tenantB]
  );
  await exec.query(
    `INSERT INTO ss_students (id, school_id, admission_number, full_name, status)
     VALUES ('v36-stu-a1', $1, 'A-001', 'Synthetic Learner A', 'Active'),
            ('v36-stu-b1', $2, 'B-001', 'Synthetic Learner B', 'Active')
     ON CONFLICT (id) DO NOTHING`,
    [tenantA, tenantB]
  );

  // Create dedicated NOSUPERUSER NOBYPASSRLS application runtime role (idempotent)
  await exec.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${roleName}') THEN
        CREATE ROLE ${roleName} NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
      END IF;
    END $$;
  `);
  await exec.query(`GRANT USAGE ON SCHEMA public TO ${roleName};`);
  await exec.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ss_students, ss_staff, ss_student_attendance, ss_payment_records TO ${roleName};`);

  // Verify role attributes directly from pg_roles
  const roleMeta = await exec.query<{ rolsuper: boolean; rolbypassrls: boolean }>(
    `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = $1`,
    [roleName]
  );
  const roleIsSuperuser = Boolean(roleMeta.rows[0]?.rolsuper);
  const roleCanBypassRls = Boolean(roleMeta.rows[0]?.rolbypassrls);

  // 1. Missing tenant context MUST fail closed (0 rows visible, INSERT rejected)
  let missingContextSelectRowCount = -1;
  let missingContextInsertBlocked = false;
  await exec.query('BEGIN');
  try {
    await exec.query(`SET LOCAL ROLE ${roleName}`);
    await exec.query(`SELECT set_config('app.bypass_rls', 'off', true)`);
    await exec.query(`SELECT set_config('app.current_school_id', '', true)`);
    const sel = await exec.query(`SELECT id FROM ss_students`);
    missingContextSelectRowCount = sel.rows.length;
    try {
      await exec.query('SAVEPOINT sp_ins_empty');
      await exec.query(
        `INSERT INTO ss_students (id, school_id, admission_number, full_name, status)
         VALUES ('v36-stu-empty', $1, 'E-001', 'Blocked Learner', 'Active')`,
        [tenantA]
      );
      await exec.query('RELEASE SAVEPOINT sp_ins_empty');
    } catch {
      await exec.query('ROLLBACK TO SAVEPOINT sp_ins_empty');
      missingContextInsertBlocked = true;
    }
  } finally {
    await exec.query('ROLLBACK');
  }

  // 2. Tenant A context: NO WHERE clause — prove RLS strictly hides & blocks Tenant B!
  let tenantASelectDistinctTenants: string[] = [];
  let tenantACrossReadCount = -1;
  let tenantACrossUpdateAffectedRows = -1;
  let tenantACrossDeleteAffectedRows = -1;
  let tenantACrossInsertBlocked = false;

  await exec.query('BEGIN');
  try {
    await exec.query(`SET LOCAL ROLE ${roleName}`);
    await exec.query(`SELECT set_config('app.bypass_rls', 'off', true)`);
    await exec.query(`SELECT set_config('app.current_school_id', $1, true)`, [tenantA]);

    const selA = await exec.query<{ school_id: string }>(`SELECT school_id FROM ss_students`);
    tenantASelectDistinctTenants = Array.from(new Set(selA.rows.map((r) => r.school_id)));
    tenantACrossReadCount = selA.rows.filter((r) => r.school_id !== tenantA).length;

    const updB = await exec.query(`UPDATE ss_students SET full_name = 'Tampered' WHERE id = 'v36-stu-b1'`);
    tenantACrossUpdateAffectedRows = updB.rowCount;

    const delB = await exec.query(`DELETE FROM ss_students WHERE id = 'v36-stu-b1'`);
    tenantACrossDeleteAffectedRows = delB.rowCount;

    try {
      await exec.query('SAVEPOINT sp_ins_b');
      await exec.query(
        `INSERT INTO ss_students (id, school_id, admission_number, full_name, status)
         VALUES ('v36-stu-forged-b', $1, 'FB-001', 'Forged B', 'Active')`,
        [tenantB]
      );
      await exec.query('RELEASE SAVEPOINT sp_ins_b');
    } catch {
      await exec.query('ROLLBACK TO SAVEPOINT sp_ins_b');
      tenantACrossInsertBlocked = true;
    }
  } finally {
    await exec.query('ROLLBACK');
  }

  // 3. Tenant B context: prove Tenant B sees ONLY Tenant B
  let tenantBSelectDistinctTenants: string[] = [];
  await exec.query('BEGIN');
  try {
    await exec.query(`SET LOCAL ROLE ${roleName}`);
    await exec.query(`SELECT set_config('app.bypass_rls', 'off', true)`);
    await exec.query(`SELECT set_config('app.current_school_id', $1, true)`, [tenantB]);
    const selB = await exec.query<{ school_id: string }>(`SELECT school_id FROM ss_students`);
    tenantBSelectDistinctTenants = Array.from(new Set(selB.rows.map((r) => r.school_id)));
  } finally {
    await exec.query('ROLLBACK');
  }

  // Cleanup synthetic test records cleanly
  await exec.query(`DELETE FROM ss_students WHERE id IN ('v36-stu-a1', 'v36-stu-b1')`);
  await exec.query(`DELETE FROM ss_institutions WHERE id IN ($1, $2)`, [tenantA, tenantB]);

  const allChecksPassed =
    !roleIsSuperuser &&
    !roleCanBypassRls &&
    missingContextSelectRowCount === 0 &&
    missingContextInsertBlocked &&
    tenantACrossReadCount === 0 &&
    tenantASelectDistinctTenants.length === 1 &&
    tenantASelectDistinctTenants[0] === tenantA &&
    tenantACrossUpdateAffectedRows === 0 &&
    tenantACrossDeleteAffectedRows === 0 &&
    tenantACrossInsertBlocked &&
    tenantBSelectDistinctTenants.length === 1 &&
    tenantBSelectDistinctTenants[0] === tenantB;

  return {
    environment,
    runtimeRole: roleName,
    roleIsSuperuser,
    roleCanBypassRls,
    missingContextSelectRowCount,
    missingContextInsertBlocked,
    tenantASelectDistinctTenants,
    tenantACrossReadCount,
    tenantACrossUpdateAffectedRows,
    tenantACrossDeleteAffectedRows,
    tenantACrossInsertBlocked,
    tenantBSelectDistinctTenants,
    allChecksPassed,
    checkedAt: new Date().toISOString(),
  };
}

export function buildMinimumPilotProviderMatrix(env: NodeJS.ProcessEnv = process.env) {
  const base = buildProvidersMaturityMatrix(env);
  return {
    version: V360_VERSION,
    ledgersStrictlySeparated: ['SCHOOL_FEES', 'SCHOOL_MARKET', 'PLATFORM_SUBSCRIPTIONS'],
    minimumForOfflinePaperFallbackPilot: [
      'Email (Resend / SMTP) — recommended for password resets & official receipts',
    ],
    optionalUntilSchoolRequestsLiveSettlement: [
      'Pesapal v3',
      'MTN Mobile Money',
      'Airtel Money',
      'SMS (Twilio)',
      'WhatsApp Business API',
    ],
    providers: base.map((p) => ({
      ...p,
      requiredForFirstPilot: p.provider.startsWith('Email'),
      liveSettlementAuthorized: false,
    })),
  };
}

export async function recordAcceptanceExecution(
  exec: SqlExecutor | null,
  sessionStore: AcceptanceExecutionRecord[],
  schoolId: string,
  input: {
    scenarioId: string;
    state: AcceptanceStateV36;
    testerName?: string;
    testerRole?: string;
    deviceUsed?: string;
    browserUsed?: string;
    actualResult?: string;
    evidenceRef?: string;
    defectNotes?: string;
    isAutomated?: boolean;
  }
): Promise<{ ok: boolean; status: number; error?: string; record?: AcceptanceExecutionRecord }> {
  if (input.isAutomated) {
    return { ok: false, status: 400, error: 'Automated tests cannot be recorded as human acceptance sign-offs.' };
  }
  const allowedStates = new Set<AcceptanceStateV36>([
    'NOT_TESTED', 'IN_PROGRESS', 'BLOCKED', 'PASSED', 'FAILED', 'SIGNED_OFF',
  ]);
  const validIds = new Set(V350_CHECKLIST_META.map((m) => m.id));
  if (!validIds.has(input.scenarioId) || !allowedStates.has(input.state)) {
    return { ok: false, status: 400, error: 'Valid 46-item scenarioId and 6-state status required.' };
  }
  if ((input.state === 'PASSED' || input.state === 'SIGNED_OFF') && !String(input.testerName || '').trim()) {
    return { ok: false, status: 400, error: 'Real tester name is required to record PASSED or SIGNED_OFF.' };
  }

  const record: AcceptanceExecutionRecord = {
    id: `acc36-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    scenarioId: input.scenarioId,
    state: input.state,
    testerName: String(input.testerName || '').trim().slice(0, 120),
    testerRole: String(input.testerRole || '').trim().slice(0, 80),
    deviceUsed: String(input.deviceUsed || '').trim().slice(0, 120),
    browserUsed: String(input.browserUsed || '').trim().slice(0, 120),
    actualResult: String(input.actualResult || '').trim().slice(0, 1000),
    evidenceRef: String(input.evidenceRef || '').trim().slice(0, 300),
    defectNotes: String(input.defectNotes || '').trim().slice(0, 1000),
    signedOffAt: input.state === 'SIGNED_OFF' ? new Date().toISOString() : null,
    recordedAt: new Date().toISOString(),
  };

  if (exec) {
    await v306GovernanceRepo.upsert(exec, {
      id: record.id,
      schoolId,
      sector: 'SECONDARY',
      recordType: 'GOVERNANCE',
      title: `V360_UAT:${record.scenarioId}`,
      status: record.state,
      payload: record,
      createdBy: record.testerName || 'human-tester',
    });
  } else {
    sessionStore.unshift(record);
  }
  return { ok: true, status: 201, record };
}

export function evaluateV36ReleaseGate(
  db: Record<string, any>,
  pgActive: boolean,
  env: NodeJS.ProcessEnv = process.env
) {
  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const liveSha256 = crypto.createHash('sha256').update(fs.readFileSync(dbPath)).digest('hex');
  const backupsDir = path.join(process.cwd(), 'data', 'backups');
  const backupFiles = fs.existsSync(backupsDir) ? fs.readdirSync(backupsDir) : [];
  const secrets = evaluateProductionSecrets(env);
  const s3 = getS3OffsiteConfig(env);
  const managedPgConfigured = Boolean((env.DATABASE_URL || '').trim().length > 0);
  const quarantine = buildLegacyQuarantineManifest(db);
  const humanSignedOff: number = 0;

  const stagingVerified =
    managedPgConfigured && pgActive && secrets.allMandatoryValid && s3.configured && false; // remote restore drill required

  const classification: ReleaseClassificationV36 = stagingVerified
    ? 'STAGING DEPLOYMENT VERIFIED'
    : 'INTERNAL TESTING READY';

  return {
    version: V360_VERSION,
    classification,
    piiExcluded: true,
    secretsExcluded: true,
    liveSha256,
    environments: {
      localDevelopment: {
        status: 'INTERNAL_TESTING_PASS',
        storageEngine: 'LOCAL_JSON_DEV',
        backupFilesTotal: backupFiles.length,
        localJsonSnapshots: backupFiles.filter((f) => f.endsWith('.json')).length,
        localSourceArchives: backupFiles.filter((f) => f.endsWith('.tar.gz')).length,
        localEncryptedFiles: backupFiles.filter((f) => f.endsWith('.enc')).length,
      },
      staging: {
        status: managedPgConfigured && secrets.allMandatoryValid && s3.configured ? 'CONFIGURED_UNVERIFIED' : 'BLOCKED',
        managedPostgresConfigured: managedPgConfigured,
        pgSslModeConfigured: Boolean((env.PGSSLMODE || '').trim()),
        productionSecretsValid: secrets.allMandatoryValid,
        offsiteS3Configured: s3.configured,
        remoteRestoreDrillVerified: false,
      },
      production: {
        status: 'BLOCKED',
        authorizedPilotSchoolSelected: false,
        humanAcceptanceSignedOff: humanSignedOff,
        humanAcceptanceTotal: 46,
      },
    },
    quarantinedLegacyRecordsCount: quarantine.totalQuarantinedRecords,
    onboardingStepsCount: V360_PILOT_ONBOARDING_STEPS.length,
  };
}
