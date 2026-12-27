/**
 * SchoolSoul OS — V35.0 Operational Activation, Security Readiness, Provider Maturity,
 * Monitoring & Controlled Pilot Lifecycle Service
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Strictly zero-secret, zero-PII, non-destructive service layer extending V32/V33/V34.
 * Never fabricates external infrastructure connectivity, provider transactions, or human UAT.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { evaluateProductionSecrets } from '../config/productionSecrets';
import { getS3OffsiteConfig } from './s3BackupAdapter';
import { backgroundWorker } from './backgroundWorker';
import {
  PROTECTED_INSTITUTION_IDS,
  buildDeterministicIdMap,
  reconcileFinancialIntegrity,
} from '../db/relational/v330IdentityMigrationEngine';
import { validatePilotTenantCandidate } from './v340PilotGateService';
import type { SqlExecutor } from '../db/relational/storageEngine';
import { v306GovernanceRepo } from '../db/relational/v306Repositories';

export const V350_VERSION = '2026.35.0';

export type ProviderMaturityStage =
  | 'UI_ONLY'
  | 'ADAPTER_IMPLEMENTED'
  | 'SANDBOX_CONFIGURED'
  | 'SANDBOX_VERIFIED'
  | 'PRODUCTION_CREDENTIALS_CONFIGURED'
  | 'LIVE_VERIFIED';

export type PilotLifecycleAction = 'SUSPEND' | 'RESUME' | 'EXPORT_READY' | 'CLOSE';

export interface PilotLifecycleRecord {
  id: string;
  schoolId: string;
  state: 'ACTIVE' | 'SUSPENDED' | 'EXPORT_READY' | 'CLOSED';
  action: PilotLifecycleAction;
  reason: string;
  actorId: string;
  actorRole: string;
  recordedAt: string;
  trialModel: '30_DAY_FREE_TRIAL_STUDENT_COUNT';
}

export interface OperationalIncidentRecord {
  id: string;
  schoolId: string;
  severity: 'SEV-1' | 'SEV-2' | 'SEV-3';
  category: 'SECURITY' | 'DATABASE' | 'BACKUP' | 'SYNC' | 'PAYMENT' | 'QR_ABUSE' | 'OTHER';
  summary: string;
  status: 'OPEN' | 'MITIGATED' | 'CLOSED';
  reportedBy: string;
  createdAt: string;
}

export const V350_CHECKLIST_META: Array<{
  id: string;
  sector: 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION' | 'SHARED';
  feature: string;
  preconditions: string;
  procedure: string;
  expectedResult: string;
  requiresPhysicalDevice: boolean;
}> = [
  { id: 'PRI-UAT-01', sector: 'PRIMARY', feature: 'Learner Admission', preconditions: 'Primary admin signed in', procedure: 'Admit nursery/primary learner with DOB and class', expectedResult: 'Learner appears in class roster with unique ID', requiresPhysicalDevice: true },
  { id: 'PRI-UAT-02', sector: 'PRIMARY', feature: 'Guardian Linking', preconditions: 'Learner exists', procedure: 'Register two guardians and link both', expectedResult: 'Both guardians see linked learner only', requiresPhysicalDevice: true },
  { id: 'PRI-UAT-03', sector: 'PRIMARY', feature: 'Class & Teacher Allocation', preconditions: 'Staff exists', procedure: 'Assign class, subjects, and teacher', expectedResult: 'Teacher sees assigned class only', requiresPhysicalDevice: false },
  { id: 'PRI-UAT-04', sector: 'PRIMARY', feature: 'Mobile Daily Attendance', preconditions: 'Class roster loaded', procedure: 'Record daily attendance on mobile phone', expectedResult: 'Attendance saves and syncs accurately', requiresPhysicalDevice: true },
  { id: 'PRI-UAT-05', sector: 'PRIMARY', feature: 'Nursery Observations', preconditions: 'Nursery learner enrolled', procedure: 'Record competency observations', expectedResult: 'Observations display on learner profile', requiresPhysicalDevice: true },
  { id: 'PRI-UAT-06', sector: 'PRIMARY', feature: 'Continuous Assessment', preconditions: 'Subject active', procedure: 'Enter continuous assessment scores', expectedResult: 'Totals compute without formula errors', requiresPhysicalDevice: false },
  { id: 'PRI-UAT-07', sector: 'PRIMARY', feature: 'Primary Report Card', preconditions: 'Scores entered', procedure: 'Preview and print age-appropriate report card', expectedResult: 'Printable layout fits cleanly with school branding', requiresPhysicalDevice: true },
  { id: 'PRI-UAT-08', sector: 'PRIMARY', feature: 'Authorized Pickup', preconditions: 'Guardian linked', procedure: 'Verify authorized pickup and timestamp', expectedResult: 'Audit log records pickup and guardian', requiresPhysicalDevice: true },
  { id: 'PRI-UAT-09', sector: 'PRIMARY', feature: 'Sick-Bay & Safeguarding', preconditions: 'Nurse/admin role', procedure: 'Record restricted sick-bay visit & notify guardian', expectedResult: 'Confidential note hidden from unauthorized roles', requiresPhysicalDevice: true },
  { id: 'PRI-UAT-10', sector: 'PRIMARY', feature: 'Fee Receipt & Parent Portal', preconditions: 'Fee balance exists', procedure: 'Issue receipt and check parent view', expectedResult: 'Receipt matches ledger; parent sees own child only', requiresPhysicalDevice: true },

  { id: 'SEC-UAT-01', sector: 'SECONDARY', feature: 'Student Admission', preconditions: 'Secondary admin signed in', procedure: 'Admit O-Level/A-Level student with guardians', expectedResult: 'Student stored inside Secondary sector tenant', requiresPhysicalDevice: false },
  { id: 'SEC-UAT-02', sector: 'SECONDARY', feature: 'A-Level Combinations', preconditions: 'Student admitted', procedure: 'Assign class, stream, and PCM/HEG combination', expectedResult: 'Principal and subsidiary subjects attached', requiresPhysicalDevice: false },
  { id: 'SEC-UAT-03', sector: 'SECONDARY', feature: 'Combination Transfer', preconditions: 'Combination assigned', procedure: 'Execute combination transfer and inspect audit log', expectedResult: 'Old combination preserved in audit trail', requiresPhysicalDevice: false },
  { id: 'SEC-UAT-04', sector: 'SECONDARY', feature: 'Lesson Attendance', preconditions: 'Timetable configured', procedure: 'Record lesson attendance & view unmarked list', expectedResult: 'Unmarked learners accurately highlighted', requiresPhysicalDevice: true },
  { id: 'SEC-UAT-05', sector: 'SECONDARY', feature: 'Marks & Bulk Dry-Run', preconditions: 'Template downloaded', procedure: 'Enter exam marks and test bulk import dry-run', expectedResult: 'Invalid/duplicate rows rejected cleanly', requiresPhysicalDevice: false },
  { id: 'SEC-UAT-06', sector: 'SECONDARY', feature: 'Formula-Safe Export', preconditions: 'Marks entered', procedure: 'Export mark sheet CSV/PDF', expectedResult: 'No formula injection; branded output', requiresPhysicalDevice: false },
  { id: 'SEC-UAT-07', sector: 'SECONDARY', feature: 'Term Report Card', preconditions: 'Approved marks', procedure: 'Generate term report card', expectedResult: 'Grades, remarks, and attendance match DB', requiresPhysicalDevice: true },
  { id: 'SEC-UAT-08', sector: 'SECONDARY', feature: 'Boarding Dormitory', preconditions: 'Dormitory configured', procedure: 'Allocate boarding bed', expectedResult: 'Bed capacity decrements accurately', requiresPhysicalDevice: false },
  { id: 'SEC-UAT-09', sector: 'SECONDARY', feature: 'Exeat Pass', preconditions: 'Boarding student exists', procedure: 'Submit and approve exeat pass', expectedResult: 'Approval recorded with guardian notification', requiresPhysicalDevice: true },
  { id: 'SEC-UAT-10', sector: 'SECONDARY', feature: 'Parent Portal Isolation', preconditions: 'Two families exist', procedure: 'Verify parent sees linked child only', expectedResult: 'Zero cross-student or cross-school data exposed', requiresPhysicalDevice: true },

  { id: 'HE-UAT-01', sector: 'HIGHER_EDUCATION', feature: 'Applicant Admission', preconditions: 'Higher Ed admin signed in', procedure: 'Admit university/TVET applicant', expectedResult: 'Applicant created in HIGHER_EDUCATION tenant', requiresPhysicalDevice: false },
  { id: 'HE-UAT-02', sector: 'HIGHER_EDUCATION', feature: 'Faculty & Programmes', preconditions: 'Admin role', procedure: 'Create faculty, programme, and credit units', expectedResult: 'Hierarchy renders cleanly in academic setup', requiresPhysicalDevice: false },
  { id: 'HE-UAT-03', sector: 'HIGHER_EDUCATION', feature: 'Academic Year & Semester', preconditions: 'Programme exists', procedure: 'Configure academic year and semester', expectedResult: 'Active semester selectable for registration', requiresPhysicalDevice: false },
  { id: 'HE-UAT-04', sector: 'HIGHER_EDUCATION', feature: 'Prerequisite Guard', preconditions: 'Prerequisite configured', procedure: 'Attempt registration without prerequisite', expectedResult: 'Registration blocked with clear reason', requiresPhysicalDevice: false },
  { id: 'HE-UAT-05', sector: 'HIGHER_EDUCATION', feature: 'Course Registration', preconditions: 'Prerequisites met', procedure: 'Register courses for semester', expectedResult: 'Credit units sum accurately', requiresPhysicalDevice: false },
  { id: 'HE-UAT-06', sector: 'HIGHER_EDUCATION', feature: 'GPA Scale Config', preconditions: 'Registrar role', procedure: 'Configure 5.0 and 4.0 GPA scale', expectedResult: 'Out-of-range grades rejected with HTTP 400', requiresPhysicalDevice: false },
  { id: 'HE-UAT-07', sector: 'HIGHER_EDUCATION', feature: 'Retake Override', preconditions: 'Failed attempt exists', procedure: 'Record retake attempt', expectedResult: 'GPA updates while original attempt stays in history', requiresPhysicalDevice: false },
  { id: 'HE-UAT-08', sector: 'HIGHER_EDUCATION', feature: 'Exemption Handling', preconditions: 'Course exempted', procedure: 'Record exemption', expectedResult: 'Excluded from GPA denominator cleanly', requiresPhysicalDevice: false },
  { id: 'HE-UAT-09', sector: 'HIGHER_EDUCATION', feature: 'Research & Attachment', preconditions: 'Final-year learner', procedure: 'Track supervision & industrial attachment', expectedResult: 'Milestones and supervisor notes persisted', requiresPhysicalDevice: true },
  { id: 'HE-UAT-10', sector: 'HIGHER_EDUCATION', feature: 'Graduation & Transcript', preconditions: 'Completed credits', procedure: 'Audit eligibility and print transcript', expectedResult: 'Official transcript matches verified GPA', requiresPhysicalDevice: true },

  { id: 'QR-UAT-01', sector: 'SHARED', feature: 'Mobile Camera QR Scan', preconditions: 'School QR displayed', procedure: 'Scan school identity QR with phone camera', expectedResult: 'Verifies school identity without granting access', requiresPhysicalDevice: true },
  { id: 'QR-UAT-02', sector: 'SHARED', feature: 'QR Image Upload', preconditions: 'QR PNG saved', procedure: 'Upload QR image and decode token', expectedResult: 'Decodes valid token and shows pending join form', requiresPhysicalDevice: true },
  { id: 'QR-UAT-03', sector: 'SHARED', feature: 'Manual Invitation Token', preconditions: 'Active invite exists', procedure: 'Submit manual invitation token', expectedResult: 'Request enters Pending Approval queue', requiresPhysicalDevice: true },
  { id: 'QR-UAT-04', sector: 'SHARED', feature: 'Expired Token Rejection', preconditions: 'Expired invite exists', procedure: 'Submit expired token', expectedResult: 'Rejected clearly with zero access granted', requiresPhysicalDevice: false },
  { id: 'QR-UAT-05', sector: 'SHARED', feature: 'Revoked Token Rejection', preconditions: 'Revoked invite exists', procedure: 'Submit revoked token', expectedResult: 'Rejected clearly with audit event', requiresPhysicalDevice: false },
  { id: 'QR-UAT-06', sector: 'SHARED', feature: 'Cross-Tenant Rejection', preconditions: 'Two tenants exist', procedure: 'Use Tenant A token on Tenant B', expectedResult: 'Rejected cleanly (verified=false)', requiresPhysicalDevice: false },
  { id: 'QR-UAT-07', sector: 'SHARED', feature: 'Admin Approval Routing', preconditions: 'Pending request exists', procedure: 'Admin approves request', expectedResult: 'User routed to correct role dashboard', requiresPhysicalDevice: true },
  { id: 'QR-UAT-08', sector: 'SHARED', feature: 'QR Audit Trail', preconditions: 'Approval completed', procedure: 'Inspect audit log', expectedResult: 'All scan/submit/approve events recorded', requiresPhysicalDevice: false },

  { id: 'MKT-UAT-01', sector: 'SHARED', feature: 'Listing Moderation', preconditions: 'Seller signed in', procedure: 'Create listing with images & submit', expectedResult: 'Enters moderation before public display', requiresPhysicalDevice: true },
  { id: 'MKT-UAT-02', sector: 'SHARED', feature: 'Browse & Wishlist', preconditions: 'Approved listing exists', procedure: 'Search, filter, wishlist, open details', expectedResult: 'Scoped cache works; zero legacy keys', requiresPhysicalDevice: true },
  { id: 'MKT-UAT-03', sector: 'SHARED', feature: 'Server-Side Cart Math', preconditions: 'Item in cart', procedure: 'Modify quantity and submit checkout preview', expectedResult: 'Server recalculates prices & discounts', requiresPhysicalDevice: false },
  { id: 'MKT-UAT-04', sector: 'SHARED', feature: 'Sandbox Checkout', preconditions: 'Test payment enabled', procedure: 'Complete clearly labelled test payment', expectedResult: 'Order marked pending/test; never live settled', requiresPhysicalDevice: true },
  { id: 'MKT-UAT-05', sector: 'SHARED', feature: 'QR Pickup Verification', preconditions: 'Order ready', procedure: 'Scan pickup QR on mobile', expectedResult: 'Inventory decrements once (idempotent)', requiresPhysicalDevice: true },
  { id: 'MKT-UAT-06', sector: 'SHARED', feature: 'Verified Review & Dispute', preconditions: 'Order completed', procedure: 'Submit review & open/resolve dispute', expectedResult: 'Moderation and resolution logged', requiresPhysicalDevice: true },
  { id: 'MKT-UAT-07', sector: 'SHARED', feature: 'Coupon RBAC', preconditions: 'Staff & student accounts', procedure: 'Staff manages coupons; student tries write', expectedResult: 'Staff succeeds; student receives HTTP 403', requiresPhysicalDevice: false },
  { id: 'MKT-UAT-08', sector: 'SHARED', feature: 'Ledger Separation', preconditions: 'Fee & market records', procedure: 'Compare School Fees vs Market vs Subscriptions', expectedResult: 'All three ledgers strictly separated', requiresPhysicalDevice: false },
];

export function buildSecurityReadinessReport(env: NodeJS.ProcessEnv = process.env) {
  const secrets = evaluateProductionSecrets(env);
  const revokeConfigured = Boolean(secrets.revokeBeforeTimestamp);
  return {
    version: V350_VERSION,
    secretsExcluded: true,
    piiExcluded: true,
    environment: secrets.nodeEnv,
    isProduction: secrets.isProduction,
    productionStartupAllowed: secrets.startupAllowed,
    mandatorySecretsValid: secrets.allMandatoryValid,
    slots: secrets.slots.map((s) => ({
      name: s.name,
      configured: s.configured,
      strengthOk: s.strengthOk,
      minLengthRequired: s.minLengthRequired,
      rotationPreviousConfigured: s.rotationPreviousConfigured,
      status: s.strengthOk ? 'CONFIGURED_STRONG' : s.configured ? 'WEAK_OR_INVALID' : 'UNSET',
    })),
    tokenRevocationCutoffConfigured: revokeConfigured,
    rateLimitingActive: true,
    failClosedPostgresEnforcement: env.STORAGE_ENGINE === 'postgres' || (secrets.isProduction && Boolean(env.DATABASE_URL)),
    qrSigningReadyForProduction: secrets.slots.find((s) => s.name === 'QR_SIGNING_SECRET')?.strengthOk ?? false,
    auditLoggingEnabled: true,
    warningsCount: secrets.warnings.length,
    errorsCount: secrets.errors.length,
    // Expose safe non-secret summary messages only
    issues: secrets.isProduction ? secrets.errors : secrets.warnings,
  };
}

export function buildProvidersMaturityMatrix(env: NodeJS.ProcessEnv = process.env) {
  const hasAll = (...keys: string[]) => keys.every((k) => Boolean(env[k] && String(env[k]).trim().length > 0));
  const classify = (
    sandboxConfigured: boolean,
    prodConfigured: boolean
  ): ProviderMaturityStage => {
    if (prodConfigured) return 'PRODUCTION_CREDENTIALS_CONFIGURED';
    if (sandboxConfigured) return 'SANDBOX_CONFIGURED';
    return 'ADAPTER_IMPLEMENTED';
  };

  const pesapalKeys = hasAll('PESAPAL_CONSUMER_KEY', 'PESAPAL_CONSUMER_SECRET');
  const pesapalProd = pesapalKeys && (env.PESAPAL_ENV || env.PESAPAL_ENVIRONMENT || '').toLowerCase() === 'live';
  const mtnKeys = hasAll('MTN_MOMO_API_USER', 'MTN_MOMO_API_KEY', 'MTN_MOMO_SUBSCRIPTION_KEY');
  const mtnProd = mtnKeys && (env.MTN_MOMO_ENV || env.MTN_MOMO_ENVIRONMENT || '').toLowerCase() === 'live';
  const airtelKeys = hasAll('AIRTEL_MONEY_CLIENT_ID', 'AIRTEL_MONEY_CLIENT_SECRET');
  const airtelProd = airtelKeys && (env.AIRTEL_MONEY_ENV || env.AIRTEL_MONEY_ENVIRONMENT || '').toLowerCase() === 'live';
  const smsKeys = hasAll('TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER');
  const waKeys = hasAll('WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID');
  const emailKeys = hasAll('RESEND_API_KEY') || hasAll('SMTP_HOST', 'SMTP_USER', 'SMTP_PASS');

  return [
    {
      provider: 'Pesapal v3',
      category: 'PAYMENT',
      stage: classify(pesapalKeys, pesapalProd),
      liveVerified: false,
      sandboxVerified: false,
      offlinePaymentsMarkedSuccessful: false,
      note: 'Adapter implemented with server-side status, amount, and currency checks. Awaiting real merchant onboarding & IPN test.',
    },
    {
      provider: 'MTN Mobile Money',
      category: 'PAYMENT',
      stage: classify(mtnKeys, mtnProd),
      liveVerified: false,
      sandboxVerified: false,
      offlinePaymentsMarkedSuccessful: false,
      note: 'Adapter implemented. Awaiting MTN MoMo merchant credentials & test collection.',
    },
    {
      provider: 'Airtel Money',
      category: 'PAYMENT',
      stage: classify(airtelKeys, airtelProd),
      liveVerified: false,
      sandboxVerified: false,
      offlinePaymentsMarkedSuccessful: false,
      note: 'Adapter implemented. Awaiting Airtel Money credentials & test collection.',
    },
    {
      provider: 'SMS (Twilio)',
      category: 'MESSAGING',
      stage: classify(smsKeys, false),
      liveVerified: false,
      sandboxVerified: false,
      note: 'Adapter implemented. Awaiting Twilio credentials & handset delivery verification.',
    },
    {
      provider: 'WhatsApp Business API',
      category: 'MESSAGING',
      stage: classify(waKeys, false),
      liveVerified: false,
      sandboxVerified: false,
      note: 'Adapter implemented. Awaiting Meta Business verification & approved message templates.',
    },
    {
      provider: 'Email (Resend / SMTP)',
      category: 'MESSAGING',
      stage: classify(emailKeys, false),
      liveVerified: false,
      sandboxVerified: false,
      note: 'Adapter implemented. Awaiting sender domain SPF/DKIM/DMARC & inbox delivery test.',
    },
  ];
}

export function buildOperationalMonitoringSnapshot(
  db: Record<string, any>,
  pgActive: boolean,
  openIncidents: OperationalIncidentRecord[],
  env: NodeJS.ProcessEnv = process.env
) {
  const backupsDir = path.join(process.cwd(), 'data', 'backups');
  const files = fs.existsSync(backupsDir) ? fs.readdirSync(backupsDir) : [];
  const s3 = getS3OffsiteConfig(env);
  const secrets = evaluateProductionSecrets(env);
  const worker = backgroundWorker.getStatus();
  const mapPreview = buildDeterministicIdMap(db, 'COLLISION_ONLY');
  const fin = reconcileFinancialIntegrity(db, mapPreview.mapped.paymentRecords, mapPreview.mapped.marketOrders);

  return {
    version: V350_VERSION,
    piiExcluded: true,
    secretsExcluded: true,
    distinctionNotice: 'Local development health does NOT indicate external production service health.',
    localDevHealth: {
      appProcess: 'RUNNING',
      backgroundWorker: worker.isRunning ? 'RUNNING' : 'STOPPED',
      localJsonDbPresent: fs.existsSync(path.join(process.cwd(), 'data', 'schoolsoul_db.json')),
      localBackupsCount: files.filter((f) => f.endsWith('.json')).length,
      localSourceArchivesCount: files.filter((f) => f.endsWith('.tar.gz')).length,
    },
    externalProductionHealth: {
      managedPostgres: pgActive ? 'CONNECTED_UNVERIFIED_PROD' : 'BLOCKED_UNSET',
      productionSecrets: secrets.allMandatoryValid ? 'CONFIGURED_STRONG' : 'BLOCKED_UNSET',
      offsiteEncryptedBackupS3: s3.configured ? 'CONFIGURED_UNVERIFIED_RESTORE' : 'BLOCKED_UNSET',
      localEncryptedFilesCount: files.filter((f) => f.endsWith('.enc')).length,
      verifiedOffsiteUploadsCount: 0,
      paymentGateways: 'BLOCKED_UNSET',
      messagingGateways: 'UNCONFIGURED_UNSET',
    },
    operationalSignals: {
      failedSyncQueueCount: ((db as any).syncQueue || []).filter((q: any) => q.status === 'failed').length,
      pendingSyncQueueCount: ((db as any).syncQueue || []).filter((q: any) => q.status === 'pending').length,
      failedPaymentsCount: ((db as any).paymentRecords || []).filter((p: any) => String(p.status || '').toUpperCase() === 'FAILED').length,
      pendingPaymentsCount: ((db as any).paymentRecords || []).filter((p: any) => String(p.status || '').toUpperCase() === 'PENDING').length,
      financialReconciliationOk: fin.verified,
      qrAbuseFlagsCount: ((db as any).auditLogs || []).filter((a: any) => String(a.action || '').includes('QR_REJECT') || String(a.action || '').includes('QR_ABUSE')).length,
      protectedInstitutionsCount: PROTECTED_INSTITUTION_IDS.length,
      openIncidentsCount: openIncidents.filter((i) => i.status === 'OPEN').length,
    },
  };
}

export async function applyPilotLifecycleTransition(
  exec: SqlExecutor | null,
  sessionStore: PilotLifecycleRecord[],
  params: {
    schoolId: string;
    action: PilotLifecycleAction;
    reason: string;
    actorId: string;
    actorRole: string;
  }
): Promise<{ ok: boolean; status: number; error?: string; record?: PilotLifecycleRecord }> {
  const valid = validatePilotTenantCandidate(params.schoolId);
  if (!valid.allowed) {
    return { ok: false, status: 400, error: valid.reason };
  }
  const stateMap: Record<PilotLifecycleAction, PilotLifecycleRecord['state']> = {
    SUSPEND: 'SUSPENDED',
    RESUME: 'ACTIVE',
    EXPORT_READY: 'EXPORT_READY',
    CLOSE: 'CLOSED',
  };
  if (!stateMap[params.action]) {
    return { ok: false, status: 400, error: 'Action must be SUSPEND, RESUME, EXPORT_READY, or CLOSE.' };
  }

  const record: PilotLifecycleRecord = {
    id: `pilot-lc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId: params.schoolId,
    state: stateMap[params.action],
    action: params.action,
    reason: String(params.reason || 'Operational pilot control transition').slice(0, 500),
    actorId: params.actorId,
    actorRole: params.actorRole,
    recordedAt: new Date().toISOString(),
    trialModel: '30_DAY_FREE_TRIAL_STUDENT_COUNT',
  };

  if (exec) {
    await v306GovernanceRepo.upsert(exec, {
      id: record.id,
      schoolId: params.schoolId,
      sector: 'SECONDARY',
      recordType: 'GOVERNANCE',
      title: `V350_PILOT_LIFECYCLE:${params.action}`,
      status: record.state,
      payload: record,
      createdBy: params.actorId,
    });
  } else {
    sessionStore.unshift(record);
  }
  return { ok: true, status: 200, record };
}
