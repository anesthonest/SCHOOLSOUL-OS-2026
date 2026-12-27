/**
 * SchoolSoul OS — V37.0 Legacy 703-Row Quarantine Reconciliation Engine
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * - Analyzes every operational row missing schoolId/school_id/institutionId.
 * - Never mutates data/schoolsoul_db.json and NEVER auto-assigns any row to a tenant.
 * - Never infers ownership from names, dates, or approximate similarities.
 * - Masks PII and strips passwordHash before returning any record to the UI.
 * - Records administrator approve/reject/keep-quarantined decisions with immutable audit trail.
 */

import crypto from 'crypto';
import type { SqlExecutor } from '../db/relational/storageEngine';
import { v306GovernanceRepo } from '../db/relational/v306Repositories';
import { PROTECTED_INSTITUTION_IDS } from '../db/relational/v330IdentityMigrationEngine';

export const V370_VERSION = '2026.37.0';

export type QuarantineClassification =
  | 'VERIFIED_TENANT_OWNERSHIP'
  | 'VERIFIED_GLOBAL_OWNERSHIP'
  | 'VERIFIED_HISTORICAL_RECORD'
  | 'CONFIRMED_DUPLICATE'
  | 'UNRESOLVED_OWNERSHIP';

export type QuarantineReviewDecision = 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'KEEP_QUARANTINED';

export interface QuarantineRecordDetail {
  key: string; // `${collection}::${id}`
  collection: string;
  id: string;
  recordKind: string; // operational | historical | duplicate | orphaned
  proposedClassification: QuarantineClassification;
  candidateTenantId: string | null;
  candidateSector: string | null;
  candidateTenantIsProtected: boolean;
  candidateTenantRegistered: boolean;
  explicitReferences: {
    userId: string | null;
    userSchoolId: string | null;
    linkedAuditLogCount: number;
    linkedStaffMatchCount: number;
    duplicateOfKey: string | null;
    systemActor: boolean;
  };
  missingOrAmbiguous: string[];
  evidenceSummary: string;
  sanitizedOriginal: Record<string, any>;
  migrationEligible: boolean;
  migrationAuthorized: false;
  reviewState: QuarantineReviewDecision;
  lastReviewer: string | null;
  lastReviewedAt: string | null;
}

export interface QuarantineDecisionAudit {
  id: string;
  recordKey: string;
  collection: string;
  recordId: string;
  decision: Exclude<QuarantineReviewDecision, 'PENDING_REVIEW'>;
  finalClassification: QuarantineClassification;
  reviewerName: string;
  reviewerRole: string;
  evidenceNote: string;
  previousState: QuarantineReviewDecision;
  timestamp: string;
}

const QUARANTINE_COLLECTIONS = ['users', 'staffProfiles', 'auditLogs', 'notifications'] as const;

const decisionHistory: QuarantineDecisionAudit[] = [];
const latestDecisionByKey = new Map<string, QuarantineDecisionAudit>();

function redactEmail(email: unknown): string | undefined {
  if (typeof email !== 'string' || !email.includes('@')) return undefined;
  const [local, domain] = email.split('@');
  return `${local.slice(0, 2)}***@${domain}`;
}

function redactPhone(phone: unknown): string | undefined {
  if (typeof phone !== 'string' || phone.length < 4) return undefined;
  return `***${phone.slice(-4)}`;
}

function sanitizeRecord(collection: string, raw: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(raw || {})) {
    if (k === 'passwordHash' || k === 'password' || k === 'resetToken' || k === 'otpCode') {
      out[k] = '[REDACTED]';
      continue;
    }
    if (k === 'email') {
      out[k] = redactEmail(v) ?? '[REDACTED]';
      continue;
    }
    if (k === 'phone') {
      out[k] = redactPhone(v) ?? '[REDACTED]';
      continue;
    }
    if (collection === 'auditLogs' && k === 'details' && typeof v === 'string') {
      out[k] = v.slice(0, 400);
      continue;
    }
    out[k] = v;
  }
  return out;
}

export function analyzeQuarantinedLegacyRows(db: Record<string, any>): {
  version: string;
  totalQuarantined: number;
  byCollection: Record<string, number>;
  byClassification: Record<QuarantineClassification, number>;
  byReviewState: Record<QuarantineReviewDecision, number>;
  protectedInstitutionsUntouched: readonly string[];
  autoAssignedCount: 0;
  records: QuarantineRecordDetail[];
} {
  const registeredInsts = new Map<string, any>(
    (Array.isArray(db.v17Institutions) ? db.v17Institutions : []).map((i: any) => [String(i.id), i])
  );
  const usersById = new Map<string, any>(
    (Array.isArray(db.users) ? db.users : []).map((u: any) => [String(u.id), u])
  );
  const allAuditLogs: any[] = Array.isArray(db.auditLogs) ? db.auditLogs : [];
  const allStaff: any[] = Array.isArray(db.staff) ? db.staff : [];
  const protectedSet = new Set<string>(PROTECTED_INSTITUTION_IDS);

  const records: QuarantineRecordDetail[] = [];
  const byCollection: Record<string, number> = {
    users: 0,
    staffProfiles: 0,
    auditLogs: 0,
    notifications: 0,
  };
  const byClassification: Record<QuarantineClassification, number> = {
    VERIFIED_TENANT_OWNERSHIP: 0,
    VERIFIED_GLOBAL_OWNERSHIP: 0,
    VERIFIED_HISTORICAL_RECORD: 0,
    CONFIRMED_DUPLICATE: 0,
    UNRESOLVED_OWNERSHIP: 0,
  };
  const byReviewState: Record<QuarantineReviewDecision, number> = {
    PENDING_REVIEW: 0,
    APPROVED: 0,
    REJECTED: 0,
    KEEP_QUARANTINED: 0,
  };

  // Track first-occurrence signature for exact notification duplicates
  const seenNotifSignature = new Map<string, string>();

  for (const collection of QUARANTINE_COLLECTIONS) {
    const arr = Array.isArray(db[collection]) ? db[collection] : [];
    const missing = arr.filter((r: any) => !r?.schoolId && !r?.school_id && !r?.institutionId);
    byCollection[collection] = missing.length;

    for (const raw of missing) {
      const id = String(raw?.id || 'missing-id');
      const key = `${collection}::${id}`;
      const prior = latestDecisionByKey.get(key);
      const reviewState: QuarantineReviewDecision = prior?.decision || 'PENDING_REVIEW';

      let proposedClassification: QuarantineClassification = 'UNRESOLVED_OWNERSHIP';
      let recordKind = 'orphaned';
      let candidateTenantId: string | null = null;
      let candidateSector: string | null = null;
      let candidateTenantRegistered = false;
      let duplicateOfKey: string | null = null;
      let systemActor = false;
      const missingOrAmbiguous: string[] = ['schoolId is absent on the original record'];
      let evidenceSummary = '';
      let linkedAuditLogCount = 0;
      let linkedStaffMatchCount = 0;
      const userId = typeof raw?.userId === 'string' ? raw.userId : null;
      const linkedUser = userId ? usersById.get(userId) : null;
      const userSchoolId = linkedUser ? String(linkedUser.schoolId || linkedUser.school_id || linkedUser.institutionId || '') || null : null;

      if (collection === 'users') {
        recordKind = 'orphaned';
        const userAudits = allAuditLogs.filter((a) => a?.userId === id);
        linkedAuditLogCount = userAudits.length;
        linkedStaffMatchCount = allStaff.filter((s) => s?.userId === id).length;
        const distinctAuditSchools = Array.from(
          new Set(userAudits.map((a) => a?.schoolId || a?.school_id).filter(Boolean).map(String))
        );
        missingOrAmbiguous.push('No staff or staffProfiles FK link exists');
        if (distinctAuditSchools.length > 0) {
          missingOrAmbiguous.push(
            `Indirect audit log references (${distinctAuditSchools.join(', ')}) are not sufficient proof of sole tenant ownership`
          );
          candidateTenantId = distinctAuditSchools[0];
          candidateTenantRegistered = registeredInsts.has(candidateTenantId);
          candidateSector = candidateTenantRegistered ? String(registeredInsts.get(candidateTenantId)?.operatingSector || '') || null : null;
        }
        proposedClassification = 'UNRESOLVED_OWNERSHIP';
        evidenceSummary = `Legacy user (${String(raw?.role || 'Unknown')}) lacks explicit schoolId/institutionId and staff FK. Found ${linkedAuditLogCount} related audit log(s); kept quarantined pending explicit administrator verification.`;
      } else if (collection === 'staffProfiles') {
        recordKind = 'orphaned';
        linkedStaffMatchCount = allStaff.filter((s) => s?.id === id || (userId && s?.userId === userId)).length;
        missingOrAmbiguous.push('No userId FK and no matching record in active staff collection');
        proposedClassification = 'UNRESOLVED_OWNERSHIP';
        evidenceSummary = `Legacy staff profile (${String(raw?.role || 'Staff')}, ${String(raw?.department || 'General')}) has no schoolId, no userId, and 0 matching staff rows. Remains quarantined.`;
      } else if (collection === 'auditLogs') {
        const action = String(raw?.action || '');
        if (userId === 'ResilienceEngine' || (action === 'SELF_HEALING_EVENT' && raw?.userRole === 'System')) {
          recordKind = 'historical';
          systemActor = true;
          proposedClassification = 'VERIFIED_GLOBAL_OWNERSHIP';
          evidenceSummary = 'System-level ResilienceEngine self-healing event (userRole=System) with no tenant scope by design.';
        } else if (action === 'USER_GUIDE_DOWNLOADED' || action === 'USER_GUIDE_OPENED') {
          recordKind = 'historical';
          systemActor = userId === 'anonymous';
          proposedClassification = 'VERIFIED_GLOBAL_OWNERSHIP';
          evidenceSummary = 'Platform-level official guideline PDF access event (anonymous userId) with global platform scope.';
        } else if (userSchoolId && registeredInsts.has(userSchoolId)) {
          recordKind = 'historical';
          candidateTenantId = userSchoolId;
          candidateTenantRegistered = true;
          candidateSector = String(registeredInsts.get(userSchoolId)?.operatingSector || '') || null;
          proposedClassification = 'VERIFIED_TENANT_OWNERSHIP';
          evidenceSummary = `Strict FK link: auditLogs.userId -> users.schoolId (${userSchoolId}), which is a registered institution. Proposed only — NOT auto-migrated; requires explicit admin approval.`;
        } else if (userSchoolId && !registeredInsts.has(userSchoolId)) {
          recordKind = 'historical';
          candidateTenantId = userSchoolId;
          candidateTenantRegistered = false;
          missingOrAmbiguous.push(`Referenced users.schoolId (${userSchoolId}) is absent from registered v17Institutions`);
          proposedClassification = 'UNRESOLVED_OWNERSHIP';
          evidenceSummary = `Audit log actor references schoolId ${userSchoolId}, which is not registered in v17Institutions (historical acceptance tenant). Remains quarantined.`;
        } else if (
          action === 'CONFLICT_RESOLVED' ||
          action === 'SYNC_CONFLICT_QUARANTINED' ||
          action === 'SETTINGS_UPDATE' ||
          action === 'PAYMENT_RECORD'
        ) {
          recordKind = 'historical';
          missingOrAmbiguous.push(`Actor userId (${userId || 'none'}) is not present in active users table; details carry no schoolId`);
          proposedClassification = 'VERIFIED_HISTORICAL_RECORD';
          evidenceSummary = `Historical ${action} audit entry preserved read-only without tenant reassignment.`;
        } else {
          recordKind = 'orphaned';
          missingOrAmbiguous.push(`Actor userId (${userId || 'none'}) has no verified schoolId`);
          proposedClassification = 'UNRESOLVED_OWNERSHIP';
          evidenceSummary = `Legacy ${action || 'audit'} record cannot be deterministically tied to a registered tenant. Remains quarantined.`;
        }
      } else if (collection === 'notifications') {
        const sig = `${String(raw?.title || '')}|${String(raw?.message || '')}`;
        const firstKey = seenNotifSignature.get(sig);
        missingOrAmbiguous.push('No userId and no schoolId on original notification record');
        if (firstKey) {
          recordKind = 'duplicate';
          duplicateOfKey = firstKey;
          proposedClassification = 'CONFIRMED_DUPLICATE';
          evidenceSummary = `Exact duplicate (identical title and message) of ${firstKey} from repeated historical test execution.`;
        } else {
          seenNotifSignature.set(sig, key);
          recordKind = 'orphaned';
          proposedClassification = 'UNRESOLVED_OWNERSHIP';
          evidenceSummary = 'First occurrence of notification group with no schoolId or userId reference. Remains quarantined; do not infer tenant from message text.';
        }
      }

      const candidateTenantIsProtected = candidateTenantId ? protectedSet.has(candidateTenantId) : false;
      const migrationEligible =
        !candidateTenantIsProtected &&
        (proposedClassification === 'VERIFIED_TENANT_OWNERSHIP' ||
          proposedClassification === 'VERIFIED_GLOBAL_OWNERSHIP' ||
          proposedClassification === 'VERIFIED_HISTORICAL_RECORD');

      byClassification[proposedClassification]++;
      byReviewState[reviewState]++;

      records.push({
        key,
        collection,
        id,
        recordKind,
        proposedClassification,
        candidateTenantId,
        candidateSector,
        candidateTenantIsProtected,
        candidateTenantRegistered,
        explicitReferences: {
          userId,
          userSchoolId,
          linkedAuditLogCount,
          linkedStaffMatchCount,
          duplicateOfKey,
          systemActor,
        },
        missingOrAmbiguous,
        evidenceSummary,
        sanitizedOriginal: sanitizeRecord(collection, raw),
        migrationEligible,
        migrationAuthorized: false,
        reviewState,
        lastReviewer: prior?.reviewerName || null,
        lastReviewedAt: prior?.timestamp || null,
      });
    }
  }

  return {
    version: V370_VERSION,
    totalQuarantined: records.length,
    byCollection,
    byClassification,
    byReviewState,
    protectedInstitutionsUntouched: PROTECTED_INSTITUTION_IDS,
    autoAssignedCount: 0,
    records,
  };
}

export async function recordQuarantineDecision(
  exec: SqlExecutor | null,
  schoolId: string,
  input: {
    collection: string;
    recordId: string;
    decision: Exclude<QuarantineReviewDecision, 'PENDING_REVIEW'>;
    finalClassification: QuarantineClassification;
    reviewerName: string;
    reviewerRole: string;
    evidenceNote: string;
  },
  db: Record<string, any>
): Promise<{ ok: boolean; status: number; error?: string; audit?: QuarantineDecisionAudit }> {
  const validDecisions = new Set(['APPROVED', 'REJECTED', 'KEEP_QUARANTINED']);
  const validClasses = new Set<QuarantineClassification>([
    'VERIFIED_TENANT_OWNERSHIP',
    'VERIFIED_GLOBAL_OWNERSHIP',
    'VERIFIED_HISTORICAL_RECORD',
    'CONFIRMED_DUPLICATE',
    'UNRESOLVED_OWNERSHIP',
  ]);
  if (!validDecisions.has(input.decision)) {
    return { ok: false, status: 400, error: 'Decision must be APPROVED, REJECTED, or KEEP_QUARANTINED.' };
  }
  if (!validClasses.has(input.finalClassification)) {
    return { ok: false, status: 400, error: 'Invalid classification value.' };
  }
  const reviewerName = String(input.reviewerName || '').trim();
  const evidenceNote = String(input.evidenceNote || '').trim();
  if (!reviewerName) {
    return { ok: false, status: 400, error: 'Reviewer name is required for the immutable audit trail.' };
  }
  if (evidenceNote.length < 10) {
    return { ok: false, status: 400, error: 'Evidence note (at least 10 characters) is required.' };
  }

  const analysis = analyzeQuarantinedLegacyRows(db);
  const key = `${input.collection}::${input.recordId}`;
  const found = analysis.records.find((r) => r.key === key);
  if (!found) {
    return { ok: false, status: 404, error: `Quarantined record ${key} not found.` };
  }

  // Never allow approving direct tenant migration onto a protected institution without separate offline procedure
  if (input.decision === 'APPROVED' && found.candidateTenantIsProtected && input.finalClassification === 'VERIFIED_TENANT_OWNERSHIP') {
    return {
      ok: false,
      status: 403,
      error: `Protected institution ${found.candidateTenantId} cannot receive automatic or UI-approved legacy migrations.`,
    };
  }

  // Never allow approving migration of UNRESOLVED_OWNERSHIP
  if (input.decision === 'APPROVED' && input.finalClassification === 'UNRESOLVED_OWNERSHIP') {
    return {
      ok: false,
      status: 400,
      error: 'Records classified as UNRESOLVED_OWNERSHIP must remain quarantined and cannot be approved for migration.',
    };
  }

  const audit: QuarantineDecisionAudit = {
    id: `qdec-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    recordKey: key,
    collection: input.collection,
    recordId: input.recordId,
    decision: input.decision,
    finalClassification: input.finalClassification,
    reviewerName: reviewerName.slice(0, 120),
    reviewerRole: String(input.reviewerRole || 'Administrator').slice(0, 80),
    evidenceNote: evidenceNote.slice(0, 1000),
    previousState: found.reviewState,
    timestamp: new Date().toISOString(),
  };

  decisionHistory.unshift(audit);
  latestDecisionByKey.set(key, audit);

  if (exec) {
    await v306GovernanceRepo.upsert(exec, {
      id: audit.id,
      schoolId,
      sector: 'SECONDARY',
      recordType: 'GOVERNANCE',
      title: `V370_QUARANTINE_DECISION:${audit.recordKey}`,
      status: audit.decision,
      payload: audit,
      createdBy: audit.reviewerName,
    });
  }

  return { ok: true, status: 201, audit };
}

export async function recordSecondPersonApproval(
  exec: SqlExecutor | null,
  schoolId: string,
  input: {
    collection: string;
    recordId: string;
    approverName: string;
    approverRole: string;
    approvalNote: string;
  },
  db: Record<string, any>
): Promise<{ ok: boolean; status: number; error?: string; audit?: QuarantineDecisionAudit }> {
  const key = `${input.collection}::${input.recordId}`;
  const prior = latestDecisionByKey.get(key);
  if (!prior) {
    return { ok: false, status: 404, error: `No initial reviewer decision found for ${key}.` };
  }
  const approverName = String(input.approverName || '').trim();
  const approvalNote = String(input.approvalNote || '').trim();
  if (!approverName) {
    return { ok: false, status: 400, error: 'Second-person approver name is required.' };
  }
  if (approverName.toLowerCase() === prior.reviewerName.toLowerCase()) {
    return {
      ok: false,
      status: 403,
      error: 'Second-person approval must be performed by an independent reviewer distinct from the first reviewer.',
    };
  }
  if (approvalNote.length < 10) {
    return { ok: false, status: 400, error: 'Approval note (at least 10 characters) is required.' };
  }
  const analysis = analyzeQuarantinedLegacyRows(db);
  const found = analysis.records.find((r) => r.key === key);
  if (!found) {
    return { ok: false, status: 404, error: `Quarantined record ${key} not found.` };
  }
  if (found.candidateTenantIsProtected && prior.finalClassification === 'VERIFIED_TENANT_OWNERSHIP') {
    return {
      ok: false,
      status: 403,
      error: `Protected institution ${found.candidateTenantId} remains locked against tenant migration.`,
    };
  }
  if (prior.finalClassification === 'UNRESOLVED_OWNERSHIP') {
    return {
      ok: false,
      status: 400,
      error: 'UNRESOLVED_OWNERSHIP records cannot be cleared by second-person approval.',
    };
  }

  const audit: QuarantineDecisionAudit = {
    id: `qsec-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    recordKey: key,
    collection: input.collection,
    recordId: input.recordId,
    decision: 'APPROVED',
    finalClassification: prior.finalClassification,
    reviewerName: approverName.slice(0, 120),
    reviewerRole: String(input.approverRole || 'Second Approver').slice(0, 80),
    evidenceNote: `[SECOND_PERSON_APPROVED prior=${prior.id}] ${approvalNote}`.slice(0, 1000),
    previousState: prior.decision,
    timestamp: new Date().toISOString(),
  };

  decisionHistory.unshift(audit);
  latestDecisionByKey.set(key, audit);
  secondApprovedKeys.add(key);

  if (exec) {
    await v306GovernanceRepo.upsert(exec, {
      id: audit.id,
      schoolId,
      sector: 'SECONDARY',
      recordType: 'GOVERNANCE',
      title: `V380_SECOND_APPROVAL:${audit.recordKey}`,
      status: 'SECOND_APPROVED',
      payload: audit,
      createdBy: audit.reviewerName,
    });
  }

  return { ok: true, status: 200, audit };
}

export type QuarantineDispositionState = 'QUARANTINED' | 'ARCHIVED_REVERSIBLE' | 'MIGRATED_REVERSIBLE';

export interface QuarantineArchiveJournalEntry {
  id: string;
  recordKey: string;
  collection: string;
  recordId: string;
  disposition: QuarantineDispositionState;
  actorName: string;
  reason: string;
  reversible: true;
  hardDeleted: false;
  timestamp: string;
}

const secondApprovedKeys = new Set<string>();
const dispositionByKey = new Map<string, QuarantineDispositionState>();
const archiveJournal: QuarantineArchiveJournalEntry[] = [];

export function executeReversibleQuarantineAction(input: {
  collection: string;
  recordId: string;
  action: 'ARCHIVE' | 'ROLLBACK';
  actorName: string;
  reason: string;
  db: Record<string, any>;
}): { ok: boolean; status: number; error?: string; entry?: QuarantineArchiveJournalEntry } {
  const key = `${input.collection}::${input.recordId}`;
  const actorName = String(input.actorName || '').trim();
  const reason = String(input.reason || '').trim();
  if (!actorName || reason.length < 10) {
    return { ok: false, status: 400, error: 'Actor name and reason (at least 10 characters) are required.' };
  }

  const analysis = analyzeQuarantinedLegacyRows(input.db);
  const found = analysis.records.find((r) => r.key === key);
  if (!found) {
    return { ok: false, status: 404, error: `Quarantined record ${key} not found.` };
  }

  if (input.action === 'ARCHIVE') {
    if (found.candidateTenantIsProtected && found.proposedClassification === 'VERIFIED_TENANT_OWNERSHIP') {
      return { ok: false, status: 403, error: 'Protected institution records cannot be archived via UI action.' };
    }
    const priorDecision = latestDecisionByKey.get(key);
    if (!priorDecision || priorDecision.decision !== 'APPROVED' || !secondApprovedKeys.has(key)) {
      return {
        ok: false,
        status: 409,
        error: 'Reversible archival requires initial reviewer approval PLUS independent second-person approval.',
      };
    }
    dispositionByKey.set(key, 'ARCHIVED_REVERSIBLE');
    const entry: QuarantineArchiveJournalEntry = {
      id: `qarc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      recordKey: key,
      collection: input.collection,
      recordId: input.recordId,
      disposition: 'ARCHIVED_REVERSIBLE',
      actorName: actorName.slice(0, 120),
      reason: reason.slice(0, 1000),
      reversible: true,
      hardDeleted: false,
      timestamp: new Date().toISOString(),
    };
    archiveJournal.unshift(entry);
    return { ok: true, status: 200, entry };
  }

  // ROLLBACK — restores disposition strictly to QUARANTINED (zero hard delete)
  dispositionByKey.set(key, 'QUARANTINED');
  const entry: QuarantineArchiveJournalEntry = {
    id: `qrbk-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    recordKey: key,
    collection: input.collection,
    recordId: input.recordId,
    disposition: 'QUARANTINED',
    actorName: actorName.slice(0, 120),
    reason: `[ROLLBACK] ${reason}`.slice(0, 1000),
    reversible: true,
    hardDeleted: false,
    timestamp: new Date().toISOString(),
  };
  archiveJournal.unshift(entry);
  return { ok: true, status: 200, entry };
}

export function getQuarantineDispositionSummary(db: Record<string, any>) {
  const analysis = analyzeQuarantinedLegacyRows(db);
  let reviewed = 0;
  let approved = 0;
  let awaitingSecondApproval = 0;
  let rejected = 0;
  let migrated = 0;
  let archived = 0;
  let stillQuarantined = 0;

  for (const r of analysis.records) {
    const dec = latestDecisionByKey.get(r.key);
    const disp = dispositionByKey.get(r.key) || 'QUARANTINED';
    if (dec) reviewed++;
    if (dec?.decision === 'APPROVED') {
      if (secondApprovedKeys.has(r.key)) approved++;
      else awaitingSecondApproval++;
    }
    if (dec?.decision === 'REJECTED') rejected++;
    if (disp === 'MIGRATED_REVERSIBLE') migrated++;
    else if (disp === 'ARCHIVED_REVERSIBLE') archived++;
    else stillQuarantined++;
  }

  return {
    totalQuarantinedSourceRows: analysis.totalQuarantined,
    reviewed,
    approved,
    awaitingSecondApproval,
    rejected,
    migrated,
    archived,
    stillQuarantined,
    hardDeletedCount: 0,
    autoAssignedCount: 0,
    protectedInstitutionsUntouched: PROTECTED_INSTITUTION_IDS,
    byClassification: analysis.byClassification,
    byCollection: analysis.byCollection,
    archiveJournalEntries: archiveJournal.length,
  };
}

export function getQuarantineDecisionAuditTrail(limit = 100): QuarantineDecisionAudit[] {
  return decisionHistory.slice(0, limit);
}

export function getQuarantineArchiveJournal(limit = 100): QuarantineArchiveJournalEntry[] {
  return archiveJournal.slice(0, limit);
}

export function __resetQuarantineDecisionsForTests() {
  decisionHistory.length = 0;
  latestDecisionByKey.clear();
  secondApprovedKeys.clear();
  dispositionByKey.clear();
  archiveJournal.length = 0;
}
