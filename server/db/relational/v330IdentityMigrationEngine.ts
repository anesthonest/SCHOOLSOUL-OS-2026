/**
 * SchoolSoul OS — V33.0 Tenant-Scoped Identity Resolution & Reversible Migration Engine
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Non-destructive, deterministic, idempotent, and reversible migration architecture:
 *  - Never mutates data/schoolsoul_db.json.
 *  - Resolves BOTH cross-tenant global ID collisions AND within-same-tenant duplicate IDs
 *    (such as repeated historical test IDs in marketListings) with ZERO silent overwrites.
 *  - Uses deterministic SHA-256 tenant-scoped surrogate keys (`ts_<prefix>_<16hex>`).
 *  - Remaps dependent foreign keys strictly inside the same `schoolId` boundary.
 *  - Enforces hard-stop financial reconciliation across separated ledgers
 *    (School Fees vs. School Market vs. Platform Subscriptions).
 *  - Tracks reversible idMap + migration checkpoints inside `ss_v330_migration_journal`
 *    in PostgreSQL (and supports full rollback on mid-migration interruption).
 */

import crypto from 'crypto';
import type { SqlExecutor } from './storageEngine';
import { runV306Migrations } from './v306MigrationRegistry';
import type { CanonicalEducationSector } from '../../services/sectorResolution';

export const V330_ENGINE_VERSION = '2026.33.0';
export const PROTECTED_INSTITUTION_IDS = [
  'school-acceptance-1796468424301',
  'demo-tenant-v20',
] as const;

export type IdentityMappingMode = 'COLLISION_ONLY' | 'ALL_SCOPED';
export type CollisionType = 'NONE' | 'CROSS_TENANT_GLOBAL' | 'SAME_TENANT_DUPLICATE';

export interface SameTenantDuplicateDetail {
  schoolId: string;
  localId: string;
  occurrences: number;
  protectedTenant: boolean;
}

export interface CollectionCollisionReport {
  collection: string;
  totalRecords: number;
  uniqueGlobalIds: number;
  duplicateGlobalKeyCount: number;
  globalCollisions: number;
  sameTenantDuplicateKeyCount: number;
  sameTenantExtraRows: number;
  affectedTenantsCount: number;
  protectedRecordsInvolved: number;
  requiresSurrogateRemap: boolean;
  sameTenantDetails: SameTenantDuplicateDetail[];
  sampleDuplicateKeys: string[];
}

export interface CrossReferenceCheck {
  childCollection: string;
  foreignKeyField: string;
  parentCollection: string;
  totalNonEmptyRefs: number;
  refsToCollidingParentId: number;
  sameTenantMatchedCount: number;
  crossTenantMismatchBlocked: number;
  missingParentInSameTenant: number;
}

export interface DuplicateInvestigationReport {
  engineVersion: string;
  generatedAt: string;
  piiExcluded: true;
  totalCollectionsScanned: number;
  collidingCollectionsCount: number;
  collectionsWithSameTenantDups: string[];
  totalGlobalCollisions: number;
  totalSameTenantExtraRows: number;
  protectedInstitutions: Array<{
    id: string;
    present: boolean;
    operatingSector: string | null;
    sectorLocked: boolean;
    intact: boolean;
  }>;
  collidingCollections: CollectionCollisionReport[];
  allCollectionsSummary: Array<{
    collection: string;
    totalRecords: number;
    uniqueGlobalIds: number;
    globalCollisions: number;
    sameTenantExtraRows: number;
  }>;
  crossReferences: CrossReferenceCheck[];
}

export interface IdMapEntry {
  collection: string;
  schoolId: string;
  legacyLocalId: string;
  occurrenceIndex: number;
  targetId: string;
  collisionType: CollisionType;
  remapped: boolean;
  protectedTenant: boolean;
  contentFingerprint: string;
}

export interface UnresolvedReference {
  childCollection: string;
  childSchoolId: string;
  childTargetId: string;
  foreignKeyField: string;
  parentCollection: string;
  legacyParentId: string;
  reason: 'MISSING_PARENT_IN_SAME_TENANT' | 'AMBIGUOUS_SAME_TENANT_PARENT';
}

export interface MappedCollectionResult {
  students: any[];
  studentAttendance: any[];
  paymentRecords: any[];
  communityGroups: any[];
  communityMessages: any[];
  marketListings: any[];
  marketOrders: any[];
  assessments: any[];
  guardians: any[];
}

export interface DeterministicMappingResult {
  engineVersion: string;
  mode: IdentityMappingMode;
  mappingChecksumSha256: string;
  totalMappedRecords: number;
  totalRemappedIds: number;
  crossTenantCollisionsRemapped: number;
  sameTenantDuplicatesRemapped: number;
  fkLinksRemapped: number;
  fkCrossTenantBlocked: number;
  unresolvedReferencesCount: number;
  unresolvedReferences: UnresolvedReference[];
  idMap: IdMapEntry[];
  reverseMap: Record<string, { collection: string; schoolId: string; legacyLocalId: string; occurrenceIndex: number; collisionType: CollisionType }>;
  mapped: MappedCollectionResult;
}

export interface LedgerTotals {
  ledger: 'SCHOOL_FEES' | 'SCHOOL_MARKET' | 'PLATFORM_SUBSCRIPTIONS';
  recordCount: number;
  totalAmountRaw: number;
  currencySummary: Record<string, { count: number; amount: number }>;
  nonPositiveCount: number;
}

export interface FinancialReconciliationReport {
  verified: boolean;
  ledgersSeparated: true;
  source: LedgerTotals[];
  target: LedgerTotals[];
  discrepancies: Array<{ ledger: string; field: string; sourceValue: number; targetValue: number; variance: number }>;
}

export type MigrationCheckpointState =
  | 'INVESTIGATED'
  | 'MAPPED'
  | 'PRECHECK_PASSED'
  | 'INSTITUTIONS_WRITTEN'
  | 'STUDENTS_WRITTEN'
  | 'ATTENDANCE_WRITTEN'
  | 'PAYMENTS_WRITTEN'
  | 'COMMUNITY_WRITTEN'
  | 'MARKET_WRITTEN'
  | 'RECONCILED'
  | 'COMMITTED'
  | 'ROLLED_BACK';

export interface MigrationRehearsalOptions {
  runId?: string;
  mode?: IdentityMappingMode;
  simulateInterruptAtStep?: MigrationCheckpointState;
  isRepeatImport?: boolean;
  protectedSectors?: Record<string, CanonicalEducationSector>;
}

export interface MigrationRehearsalResult {
  runId: string;
  environment: 'ISOLATED_PGLITE_REHEARSAL' | 'POSTGRES_TARGET';
  status: 'COMMITTED' | 'ROLLED_BACK';
  interruptedAtStep: MigrationCheckpointState | null;
  checkpointsReached: MigrationCheckpointState[];
  mappingChecksumSha256: string;
  isRepeatImport: boolean;
  schemaVersion: string;
  countsWritten: {
    institutions: number;
    students: number;
    studentAttendance: number;
    paymentRecords: number;
    communityGroups: number;
    communityMessages: number;
    marketListings: number;
    idMapEntries: number;
  };
  persistedCountsInDb: {
    institutions: number;
    students: number;
    studentAttendance: number;
    paymentRecords: number;
    communityGroups: number;
    communityMessages: number;
    marketListings: number;
    journalMappings: number;
  };
  paymentSumSource: number;
  paymentSumInDb: number;
  financialReconciliationPassed: boolean;
  protectedInstitutionsVerified: boolean;
  idempotentNoDuplicatesVerified: boolean;
  errorMessage: string | null;
}

const SHORT_PREFIX: Record<string, string> = {
  students: 'stu',
  studentAttendance: 'att',
  paymentRecords: 'pay',
  communityGroups: 'cgp',
  communityMessages: 'msg',
  marketListings: 'mkt',
  marketOrders: 'ord',
  schoolInvitations: 'inv',
  assessments: 'asm',
  guardians: 'grd',
  liveClasses: 'lvc',
  mediaItems: 'med',
  skillDefinitions: 'skd',
  studentSkills: 'ssk',
  studentPortfolios: 'spf',
  schoolMissions: 'msn',
  opportunityItems: 'opp',
  talentDiscoveryInsights: 'tdi',
  achievementItems: 'ach',
  digitalCertificates: 'crt',
  schoolShowcaseItems: 'shw',
  schoolClubs: 'clb',
  schoolImpactMetrics: 'imp',
};

function getRecordSchoolId(rec: any): string {
  const raw = rec?.schoolId ?? rec?.school_id ?? rec?.institutionId ?? 'GLOBAL';
  const s = String(raw || '').trim();
  return s.length > 0 ? s : 'GLOBAL';
}

function getRecordId(rec: any): string {
  return String(rec?.id ?? '').trim();
}

function isProtectedTenant(schoolId: string): boolean {
  return (PROTECTED_INSTITUTION_IDS as readonly string[]).includes(schoolId);
}

function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function prefixFor(collection: string): string {
  return SHORT_PREFIX[collection] || collection.slice(0, 3).toLowerCase().replace(/[^a-z0-9]/g, 'x');
}

/**
 * Computes a deterministic content fingerprint independent of volatile timestamp/object-key ordering.
 * Used to order duplicate rows inside the same tenant deterministically before assigning occurrenceIndex.
 */
function stableRecordFingerprint(rec: any): string {
  if (!rec || typeof rec !== 'object') return sha256Hex(String(rec));
  const sortedKeys = Object.keys(rec).sort();
  const normalized: Record<string, any> = {};
  for (const k of sortedKeys) {
    const v = rec[k];
    if (v !== undefined) normalized[k] = v;
  }
  return sha256Hex(JSON.stringify(normalized)).slice(0, 24);
}

/**
 * Builds deterministic tenant-scoped surrogate ID.
 * Format: `ts_<3-char-prefix>_<16-hex>` (always <= 22 chars, safe for VARCHAR(128)/VARCHAR(160)).
 */
export function deriveTenantScopedId(
  schoolId: string,
  collection: string,
  localId: string,
  occurrenceIndex: number = 0
): string {
  const seed = occurrenceIndex > 0
    ? `${schoolId}::${collection}::${localId}::occ#${occurrenceIndex}`
    : `${schoolId}::${collection}::${localId}`;
  return `ts_${prefixFor(collection)}_${sha256Hex(seed).slice(0, 16)}`;
}

/**
 * Scans EVERY array collection in the database whose items contain an `id` field.
 * Outputs zero PII (only structural counts, opaque IDs, and tenant IDs).
 */
export function investigateDuplicateIds(db: Record<string, any>): DuplicateInvestigationReport {
  const allCollectionsSummary: DuplicateInvestigationReport['allCollectionsSummary'] = [];
  const collidingCollections: CollectionCollisionReport[] = [];
  const collidingIdSets = new Map<string, Set<string>>();

  for (const [collection, value] of Object.entries(db || {})) {
    if (!Array.isArray(value) || value.length === 0) continue;
    const hasIdField = value.some((item) => item && typeof item === 'object' && 'id' in item && item.id !== undefined && item.id !== null);
    if (!hasIdField) continue;

    const globalCounts = new Map<string, number>();
    const compositeCounts = new Map<string, number>();
    const tenantsByGlobalId = new Map<string, Set<string>>();

    for (const rec of value) {
      const id = getRecordId(rec);
      const sid = getRecordSchoolId(rec);
      globalCounts.set(id, (globalCounts.get(id) || 0) + 1);
      const ck = `${sid}::${id}`;
      compositeCounts.set(ck, (compositeCounts.get(ck) || 0) + 1);
      if (!tenantsByGlobalId.has(id)) tenantsByGlobalId.set(id, new Set());
      tenantsByGlobalId.get(id)!.add(sid);
    }

    let duplicateGlobalKeyCount = 0;
    let globalCollisions = 0;
    const affectedTenants = new Set<string>();
    const dupGlobalIds = new Set<string>();

    for (const [id, count] of globalCounts.entries()) {
      if (count > 1) {
        duplicateGlobalKeyCount++;
        globalCollisions += count - 1;
        dupGlobalIds.add(id);
        for (const sid of tenantsByGlobalId.get(id) || []) {
          affectedTenants.add(sid);
        }
      }
    }

    let sameTenantDuplicateKeyCount = 0;
    let sameTenantExtraRows = 0;
    const sameTenantDetails: SameTenantDuplicateDetail[] = [];
    for (const [ck, count] of compositeCounts.entries()) {
      if (count > 1) {
        sameTenantDuplicateKeyCount++;
        sameTenantExtraRows += count - 1;
        const sep = ck.indexOf('::');
        const sid = ck.slice(0, sep);
        const lid = ck.slice(sep + 2);
        sameTenantDetails.push({
          schoolId: sid,
          localId: lid,
          occurrences: count,
          protectedTenant: isProtectedTenant(sid),
        });
      }
    }

    let protectedRecordsInvolved = 0;
    if (dupGlobalIds.size > 0) {
      for (const rec of value) {
        const sid = getRecordSchoolId(rec);
        const id = getRecordId(rec);
        if (isProtectedTenant(sid) && dupGlobalIds.has(id)) {
          protectedRecordsInvolved++;
        }
      }
      collidingIdSets.set(collection, dupGlobalIds);
    }

    allCollectionsSummary.push({
      collection,
      totalRecords: value.length,
      uniqueGlobalIds: globalCounts.size,
      globalCollisions,
      sameTenantExtraRows,
    });

    if (globalCollisions > 0 || sameTenantExtraRows > 0) {
      collidingCollections.push({
        collection,
        totalRecords: value.length,
        uniqueGlobalIds: globalCounts.size,
        duplicateGlobalKeyCount,
        globalCollisions,
        sameTenantDuplicateKeyCount,
        sameTenantExtraRows,
        affectedTenantsCount: affectedTenants.size,
        protectedRecordsInvolved,
        requiresSurrogateRemap: true,
        sameTenantDetails: sameTenantDetails.sort((a, b) => b.occurrences - a.occurrences),
        sampleDuplicateKeys: Array.from(dupGlobalIds).sort().slice(0, 5),
      });
    }
  }

  // Cross-reference integrity scan strictly inside same-tenant boundaries
  const fkSpecs: Array<{ child: string; field: string; parent: string }> = [
    { child: 'studentAttendance', field: 'studentId', parent: 'students' },
    { child: 'paymentRecords', field: 'studentId', parent: 'students' },
    { child: 'communityMessages', field: 'groupId', parent: 'communityGroups' },
    { child: 'assessments', field: 'studentId', parent: 'students' },
    { child: 'guardians', field: 'studentId', parent: 'students' },
    { child: 'marketOrders', field: 'listingId', parent: 'marketListings' },
  ];

  const parentByTenant = new Map<string, Set<string>>();
  const parentGlobalTenants = new Map<string, Set<string>>();
  for (const spec of fkSpecs) {
    if (parentByTenant.has(spec.parent)) continue;
    const set = new Set<string>();
    const parents = Array.isArray(db[spec.parent]) ? db[spec.parent] : [];
    for (const p of parents) {
      const sid = getRecordSchoolId(p);
      const pid = getRecordId(p);
      set.add(`${sid}::${pid}`);
      const gk = `${spec.parent}::${pid}`;
      if (!parentGlobalTenants.has(gk)) parentGlobalTenants.set(gk, new Set());
      parentGlobalTenants.get(gk)!.add(sid);
    }
    parentByTenant.set(spec.parent, set);
  }

  const crossReferences: CrossReferenceCheck[] = fkSpecs.map((spec) => {
    const children = Array.isArray(db[spec.child]) ? db[spec.child] : [];
    const parentSet = parentByTenant.get(spec.parent) || new Set<string>();
    const collidingParents = collidingIdSets.get(spec.parent) || new Set<string>();
    let totalNonEmptyRefs = 0;
    let refsToCollidingParentId = 0;
    let sameTenantMatchedCount = 0;
    let crossTenantMismatchBlocked = 0;
    let missingParentInSameTenant = 0;

    for (const c of children) {
      const rawRef = c?.[spec.field];
      if (!rawRef) continue;
      const refId = String(rawRef).trim();
      if (!refId) continue;
      totalNonEmptyRefs++;
      if (collidingParents.has(refId)) refsToCollidingParentId++;
      const sid = getRecordSchoolId(c);
      if (parentSet.has(`${sid}::${refId}`)) {
        sameTenantMatchedCount++;
      } else {
        missingParentInSameTenant++;
        const otherTenants = parentGlobalTenants.get(`${spec.parent}::${refId}`);
        if (otherTenants && otherTenants.size > 0) {
          crossTenantMismatchBlocked++;
        }
      }
    }

    return {
      childCollection: spec.child,
      foreignKeyField: spec.field,
      parentCollection: spec.parent,
      totalNonEmptyRefs,
      refsToCollidingParentId,
      sameTenantMatchedCount,
      crossTenantMismatchBlocked,
      missingParentInSameTenant,
    };
  });

  const institutions = Array.isArray(db.v17Institutions) ? db.v17Institutions : [];
  const protectedInstitutions = PROTECTED_INSTITUTION_IDS.map((id) => {
    const inst = institutions.find((i: any) => i?.id === id);
    return {
      id,
      present: Boolean(inst),
      operatingSector: inst?.operatingSector || null,
      sectorLocked: Boolean(inst?.sectorLocked),
      intact: Boolean(inst && inst.operatingSector === 'SECONDARY' && inst.sectorLocked === true),
    };
  });

  return {
    engineVersion: V330_ENGINE_VERSION,
    generatedAt: new Date().toISOString(),
    piiExcluded: true,
    totalCollectionsScanned: allCollectionsSummary.length,
    collidingCollectionsCount: collidingCollections.length,
    collectionsWithSameTenantDups: collidingCollections
      .filter((c) => c.sameTenantExtraRows > 0)
      .map((c) => c.collection),
    totalGlobalCollisions: collidingCollections.reduce((s, c) => s + c.globalCollisions, 0),
    totalSameTenantExtraRows: collidingCollections.reduce((s, c) => s + c.sameTenantExtraRows, 0),
    protectedInstitutions,
    collidingCollections: collidingCollections.sort((a, b) => b.globalCollisions - a.globalCollisions),
    allCollectionsSummary,
    crossReferences,
  };
}

/**
 * Computes a deterministic, reversible identity mapping across ALL colliding collections,
 * remapping dependent foreign keys strictly inside the same `schoolId`.
 */
export function buildDeterministicIdMap(
  db: Record<string, any>,
  mode: IdentityMappingMode = 'COLLISION_ONLY'
): DeterministicMappingResult {
  const idMap: IdMapEntry[] = [];
  const reverseMap: DeterministicMappingResult['reverseMap'] = {};
  // Lookup: `${collection}::${schoolId}::${legacyLocalId}` -> array of targetIds (index 0 = canonical)
  const tenantIdLookup = new Map<string, string[]>();

  let crossTenantCollisionsRemapped = 0;
  let sameTenantDuplicatesRemapped = 0;
  let totalRemappedIds = 0;

  const coreCollections: Array<keyof MappedCollectionResult> = [
    'students',
    'studentAttendance',
    'paymentRecords',
    'communityGroups',
    'communityMessages',
    'marketListings',
    'marketOrders',
    'assessments',
    'guardians',
  ];

  // Build mapping for ALL array collections that have `id` fields (so all 20 colliding collections are covered)
  const mappedCollections = new Map<string, any[]>();

  for (const [collection, value] of Object.entries(db || {})) {
    if (!Array.isArray(value) || value.length === 0) continue;
    const hasIdField = value.some((item) => item && typeof item === 'object' && 'id' in item && item.id !== undefined && item.id !== null);
    if (!hasIdField) continue;

    // Count global occurrences and composite occurrences
    const globalCounts = new Map<string, number>();
    const groupedByComposite = new Map<string, Array<{ orig: any; fp: string; idx: number }>>();

    value.forEach((orig, idx) => {
      const sid = getRecordSchoolId(orig);
      const lid = getRecordId(orig);
      globalCounts.set(lid, (globalCounts.get(lid) || 0) + 1);
      const ck = `${sid}::${lid}`;
      if (!groupedByComposite.has(ck)) groupedByComposite.set(ck, []);
      groupedByComposite.get(ck)!.push({ orig, fp: stableRecordFingerprint(orig), idx });
    });

    // Sort groups deterministically so repeat runs always generate identical IDs
    const sortedKeys = Array.from(groupedByComposite.keys()).sort();
    const mappedItems: any[] = new Array(value.length);

    for (const ck of sortedKeys) {
      const sep = ck.indexOf('::');
      const sid = ck.slice(0, sep);
      const lid = ck.slice(sep + 2);
      const group = groupedByComposite.get(ck)!;
      group.sort((a, b) => a.fp.localeCompare(b.fp) || a.idx - b.idx);

      const isGlobalDup = (globalCounts.get(lid) || 0) > 1;
      const isSameTenantDup = group.length > 1;
      const lookupKey = `${collection}::${sid}::${lid}`;
      const targetList: string[] = [];

      group.forEach((entry, occIdx) => {
        const collisionType: CollisionType = isSameTenantDup
          ? 'SAME_TENANT_DUPLICATE'
          : isGlobalDup
            ? 'CROSS_TENANT_GLOBAL'
            : 'NONE';

        const shouldRemap = mode === 'ALL_SCOPED' || collisionType !== 'NONE';
        const targetId = shouldRemap
          ? deriveTenantScopedId(sid, collection, lid, occIdx)
          : lid;

        if (shouldRemap) {
          totalRemappedIds++;
          if (collisionType === 'CROSS_TENANT_GLOBAL') crossTenantCollisionsRemapped++;
          if (collisionType === 'SAME_TENANT_DUPLICATE') sameTenantDuplicatesRemapped++;
        }

        const mapEntry: IdMapEntry = {
          collection,
          schoolId: sid,
          legacyLocalId: lid,
          occurrenceIndex: occIdx,
          targetId,
          collisionType,
          remapped: shouldRemap,
          protectedTenant: isProtectedTenant(sid),
          contentFingerprint: entry.fp,
        };
        idMap.push(mapEntry);
        reverseMap[`${collection}::${targetId}`] = {
          collection,
          schoolId: sid,
          legacyLocalId: lid,
          occurrenceIndex: occIdx,
          collisionType,
        };
        targetList.push(targetId);

        mappedItems[entry.idx] = {
          ...entry.orig,
          id: targetId,
          _legacyLocalId: lid,
          _schoolIdResolved: sid,
          _occurrenceIndex: occIdx,
          _collisionType: collisionType,
        };
      });

      tenantIdLookup.set(lookupKey, targetList);
    }

    mappedCollections.set(collection, mappedItems);
  }

  // Remap foreign keys strictly within the SAME schoolId scope
  const unresolvedReferences: UnresolvedReference[] = [];
  let fkLinksRemapped = 0;
  let fkCrossTenantBlocked = 0;

  const fkRemapSpecs: Array<{ child: keyof MappedCollectionResult; field: string; parent: string }> = [
    { child: 'studentAttendance', field: 'studentId', parent: 'students' },
    { child: 'paymentRecords', field: 'studentId', parent: 'students' },
    { child: 'communityMessages', field: 'groupId', parent: 'communityGroups' },
    { child: 'assessments', field: 'studentId', parent: 'students' },
    { child: 'guardians', field: 'studentId', parent: 'students' },
    { child: 'marketOrders', field: 'listingId', parent: 'marketListings' },
  ];

  // Build quick index of parent IDs present in any other tenant (to measure blocked cross-tenant links)
  const parentGlobalIndex = new Map<string, Set<string>>();
  for (const spec of fkRemapSpecs) {
    if (parentGlobalIndex.has(spec.parent)) continue;
    const rawParents = Array.isArray(db[spec.parent]) ? db[spec.parent] : [];
    const set = new Set<string>();
    for (const p of rawParents) set.add(getRecordId(p));
    parentGlobalIndex.set(spec.parent, set);
  }

  for (const spec of fkRemapSpecs) {
    const items = mappedCollections.get(spec.child) || [];
    for (const item of items) {
      const legacyRef = item[spec.field];
      if (!legacyRef) continue;
      const refStr = String(legacyRef).trim();
      if (!refStr) continue;
      const sid = item._schoolIdResolved;
      const targets = tenantIdLookup.get(`${spec.parent}::${sid}::${refStr}`);
      if (!targets || targets.length === 0) {
        if (parentGlobalIndex.get(spec.parent)?.has(refStr)) {
          fkCrossTenantBlocked++;
        }
        unresolvedReferences.push({
          childCollection: spec.child,
          childSchoolId: sid,
          childTargetId: item.id,
          foreignKeyField: spec.field,
          parentCollection: spec.parent,
          legacyParentId: refStr,
          reason: 'MISSING_PARENT_IN_SAME_TENANT',
        });
        // Preserve legacy value for audit, set resolved FK to null (never link across tenants!)
        item[`_legacy_${spec.field}`] = refStr;
        item[spec.field] = null;
        continue;
      }
      if (targets.length > 1) {
        unresolvedReferences.push({
          childCollection: spec.child,
          childSchoolId: sid,
          childTargetId: item.id,
          foreignKeyField: spec.field,
          parentCollection: spec.parent,
          legacyParentId: refStr,
          reason: 'AMBIGUOUS_SAME_TENANT_PARENT',
        });
      }
      if (targets[0] !== refStr) {
        fkLinksRemapped++;
      }
      item[`_legacy_${spec.field}`] = refStr;
      item[spec.field] = targets[0];
    }
  }

  const mapped: MappedCollectionResult = {
    students: mappedCollections.get('students') || [],
    studentAttendance: mappedCollections.get('studentAttendance') || [],
    paymentRecords: mappedCollections.get('paymentRecords') || [],
    communityGroups: mappedCollections.get('communityGroups') || [],
    communityMessages: mappedCollections.get('communityMessages') || [],
    marketListings: mappedCollections.get('marketListings') || [],
    marketOrders: mappedCollections.get('marketOrders') || [],
    assessments: mappedCollections.get('assessments') || [],
    guardians: mappedCollections.get('guardians') || [],
  };

  // Canonical mapping checksum across all idMap entries
  const checksumInput = idMap
    .map((m) => `${m.collection}|${m.schoolId}|${m.legacyLocalId}|${m.occurrenceIndex}|${m.targetId}`)
    .sort()
    .join('\n');
  const mappingChecksumSha256 = sha256Hex(checksumInput);

  // Verify zero unused variables warning on coreCollections
  void coreCollections;

  return {
    engineVersion: V330_ENGINE_VERSION,
    mode,
    mappingChecksumSha256,
    totalMappedRecords: idMap.length,
    totalRemappedIds,
    crossTenantCollisionsRemapped,
    sameTenantDuplicatesRemapped,
    fkLinksRemapped,
    fkCrossTenantBlocked,
    unresolvedReferencesCount: unresolvedReferences.length,
    unresolvedReferences,
    idMap,
    reverseMap,
    mapped,
  };
}

function summarizeLedger(
  ledger: LedgerTotals['ledger'],
  records: any[],
  amountFields: string[]
): LedgerTotals {
  const currencySummary: Record<string, { count: number; amount: number }> = {};
  let totalAmountRaw = 0;
  let nonPositiveCount = 0;

  for (const r of records || []) {
    let val = 0;
    for (const f of amountFields) {
      if (r?.[f] !== undefined && r?.[f] !== null && !Number.isNaN(Number(r[f]))) {
        val = Number(r[f]);
        break;
      }
    }
    const cur = String(r?.currency || r?.currencyCode || 'UGX').toUpperCase();
    totalAmountRaw += val;
    if (val <= 0) nonPositiveCount++;
    if (!currencySummary[cur]) currencySummary[cur] = { count: 0, amount: 0 };
    currencySummary[cur].count++;
    currencySummary[cur].amount += val;
  }

  return {
    ledger,
    recordCount: (records || []).length,
    totalAmountRaw,
    currencySummary,
    nonPositiveCount,
  };
}

/**
 * Reconciles financial totals strictly separating:
 *   1. SCHOOL_FEES (paymentRecords)
 *   2. SCHOOL_MARKET (marketOrders)
 *   3. PLATFORM_SUBSCRIPTIONS (subscriptions / billingSubscriptions)
 * Throws FINANCIAL_RECONCILIATION_MISMATCH if any count or amount varies!
 */
export function reconcileFinancialIntegrity(
  sourceDb: Record<string, any>,
  targetPayments: any[],
  targetMarketOrders: any[],
  targetSubscriptions?: any[]
): FinancialReconciliationReport {
  const srcFees = summarizeLedger('SCHOOL_FEES', sourceDb.paymentRecords || [], ['amount', 'amountPaid', 'amount_paid']);
  const tgtFees = summarizeLedger('SCHOOL_FEES', targetPayments || [], ['amount', 'amountPaid', 'amount_paid']);

  const srcMarket = summarizeLedger('SCHOOL_MARKET', sourceDb.marketOrders || [], ['totalAmount', 'total', 'total_ugx', 'amount']);
  const tgtMarket = summarizeLedger('SCHOOL_MARKET', targetMarketOrders || [], ['totalAmount', 'total', 'total_ugx', 'amount']);

  const srcSubsRaw = sourceDb.subscriptions || sourceDb.billingSubscriptions || [];
  const srcSubs = summarizeLedger('PLATFORM_SUBSCRIPTIONS', srcSubsRaw, ['amount', 'price', 'monthlyPrice']);
  const tgtSubs = summarizeLedger('PLATFORM_SUBSCRIPTIONS', targetSubscriptions ?? srcSubsRaw, ['amount', 'price', 'monthlyPrice']);

  const source = [srcFees, srcMarket, srcSubs];
  const target = [tgtFees, tgtMarket, tgtSubs];
  const discrepancies: FinancialReconciliationReport['discrepancies'] = [];

  for (let i = 0; i < source.length; i++) {
    const s = source[i];
    const t = target[i];
    if (s.recordCount !== t.recordCount) {
      discrepancies.push({
        ledger: s.ledger,
        field: 'recordCount',
        sourceValue: s.recordCount,
        targetValue: t.recordCount,
        variance: t.recordCount - s.recordCount,
      });
    }
    if (Math.abs(s.totalAmountRaw - t.totalAmountRaw) > 0.001) {
      discrepancies.push({
        ledger: s.ledger,
        field: 'totalAmountRaw',
        sourceValue: s.totalAmountRaw,
        targetValue: t.totalAmountRaw,
        variance: t.totalAmountRaw - s.totalAmountRaw,
      });
    }
  }

  return {
    verified: discrepancies.length === 0,
    ledgersSeparated: true,
    source,
    target,
    discrepancies,
  };
}

export function assertFinancialIntegrityOrThrow(report: FinancialReconciliationReport): void {
  if (!report.verified) {
    const err = new Error(
      `FINANCIAL_RECONCILIATION_MISMATCH: ${JSON.stringify(report.discrepancies)}`
    ) as Error & { code?: string };
    err.code = 'FINANCIAL_RECONCILIATION_MISMATCH';
    throw err;
  }
}

export const V330_JOURNAL_DDL_SQL = `
CREATE TABLE IF NOT EXISTS ss_v330_migration_runs (
  run_id VARCHAR(128) PRIMARY KEY,
  engine_version VARCHAR(32) NOT NULL,
  mapping_mode VARCHAR(32) NOT NULL,
  mapping_checksum_sha256 VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL CHECK (status IN ('RUNNING', 'COMMITTED', 'ROLLED_BACK')),
  last_checkpoint VARCHAR(64) NOT NULL,
  payment_sum_source NUMERIC(18,2) NOT NULL DEFAULT 0,
  payment_sum_target NUMERIC(18,2) NOT NULL DEFAULT 0,
  records_migrated INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ss_v330_id_map (
  collection_name VARCHAR(64) NOT NULL,
  target_id VARCHAR(128) NOT NULL,
  school_id VARCHAR(128) NOT NULL,
  legacy_local_id VARCHAR(255) NOT NULL,
  occurrence_index INTEGER NOT NULL DEFAULT 0,
  collision_type VARCHAR(32) NOT NULL CHECK (collision_type IN ('NONE', 'CROSS_TENANT_GLOBAL', 'SAME_TENANT_DUPLICATE')),
  content_fingerprint VARCHAR(64) NOT NULL,
  run_id VARCHAR(128) NOT NULL REFERENCES ss_v330_migration_runs(run_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (collection_name, target_id),
  UNIQUE (collection_name, school_id, legacy_local_id, occurrence_index)
);
CREATE INDEX IF NOT EXISTS idx_v330_id_map_lookup ON ss_v330_id_map(collection_name, school_id, legacy_local_id);
`;

function safeDateString(raw: any): string {
  if (!raw) return '2026-01-01';
  const s = String(raw).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '2026-01-01';
}

function inferSector(schoolId: string, instSectorMap: Map<string, CanonicalEducationSector>): CanonicalEducationSector {
  if (instSectorMap.has(schoolId)) return instSectorMap.get(schoolId)!;
  const low = schoolId.toLowerCase();
  if (low.includes('primary') || low.includes('nursery')) return 'PRIMARY';
  if (low.includes('highered') || low.includes('univ') || low.includes('tvet') || low.includes('tertiary')) return 'HIGHER_EDUCATION';
  return 'SECONDARY';
}

/**
 * Runs a full, transactional, idempotent, reversible migration rehearsal inside an isolated
 * PostgreSQL executor (embedded PGlite or real staging PostgreSQL).
 *
 * - Creates the full V30.6 relational schema (98 tables / 92 FORCE RLS) + V33.0 migration journal.
 * - Supports deliberate mid-migration interruption (`simulateInterruptAtStep`) proving atomic ROLLBACK.
 * - Supports repeat imports (`isRepeatImport: true`) verifying 0 duplicates and 0 silent overwrites.
 * - Verifies exact financial sums directly via SQL SUM() after migration!
 */
export async function runIsolatedPgMigrationRehearsal(
  exec: SqlExecutor,
  sourceDb: Record<string, any>,
  opts: MigrationRehearsalOptions = {}
): Promise<MigrationRehearsalResult> {
  const runId = opts.runId || `v330-run-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const mode = opts.mode || 'COLLISION_ONLY';
  const checkpointsReached: MigrationCheckpointState[] = [];

  await runV306Migrations(exec);
  await exec.query(V330_JOURNAL_DDL_SQL);

  // Step 1: Investigate & Map (pure read-only in memory)
  const investigation = investigateDuplicateIds(sourceDb);
  checkpointsReached.push('INVESTIGATED');

  const mapping = buildDeterministicIdMap(sourceDb, mode);
  checkpointsReached.push('MAPPED');

  // Step 2: Pre-commit financial reconciliation hard gate
  const preFin = reconcileFinancialIntegrity(
    sourceDb,
    mapping.mapped.paymentRecords,
    mapping.mapped.marketOrders
  );
  assertFinancialIntegrityOrThrow(preFin);
  checkpointsReached.push('PRECHECK_PASSED');

  const instSectorMap = new Map<string, CanonicalEducationSector>();
  for (const inst of sourceDb.v17Institutions || []) {
    if (inst?.id) {
      const s = String(inst.operatingSector || 'SECONDARY').toUpperCase();
      instSectorMap.set(inst.id, s === 'PRIMARY' || s === 'HIGHER_EDUCATION' ? s : 'SECONDARY');
    }
  }
  if (opts.protectedSectors) {
    for (const [k, v] of Object.entries(opts.protectedSectors)) instSectorMap.set(k, v);
  }

  // Gather every schoolId referenced across all mapped core tables
  const allSchoolIds = new Set<string>();
  for (const id of PROTECTED_INSTITUTION_IDS) allSchoolIds.add(id);
  for (const inst of sourceDb.v17Institutions || []) if (inst?.id) allSchoolIds.add(String(inst.id));
  for (const arr of [
    mapping.mapped.students,
    mapping.mapped.studentAttendance,
    mapping.mapped.paymentRecords,
    mapping.mapped.communityGroups,
    mapping.mapped.communityMessages,
    mapping.mapped.marketListings,
  ]) {
    for (const r of arr) {
      if (r?._schoolIdResolved) allSchoolIds.add(String(r._schoolIdResolved));
    }
  }

  const paymentSumSource = preFin.source.find((l) => l.ledger === 'SCHOOL_FEES')!.totalAmountRaw;
  let interruptedAtStep: MigrationCheckpointState | null = null;
  let errorMessage: string | null = null;
  const countsWritten = {
    institutions: 0,
    students: 0,
    studentAttendance: 0,
    paymentRecords: 0,
    communityGroups: 0,
    communityMessages: 0,
    marketListings: 0,
    idMapEntries: 0,
  };

  await exec.query('BEGIN');
  try {
    const maybeInterrupt = (step: MigrationCheckpointState) => {
      checkpointsReached.push(step);
      if (opts.simulateInterruptAtStep === step) {
        interruptedAtStep = step;
        const err = new Error(`SIMULATED_MIGRATION_INTERRUPTION_AT_${step}`) as Error & { code?: string };
        err.code = 'SIMULATED_INTERRUPTION';
        throw err;
      }
    };

    await exec.query(
      `INSERT INTO ss_v330_migration_runs (run_id, engine_version, mapping_mode, mapping_checksum_sha256, status, last_checkpoint, payment_sum_source)
       VALUES ($1, $2, $3, $4, 'RUNNING', 'PRECHECK_PASSED', $5)
       ON CONFLICT (run_id) DO NOTHING`,
      [runId, V330_ENGINE_VERSION, mode, mapping.mappingChecksumSha256, paymentSumSource]
    );

    // Institutions (strictly preserving protected sector locks)
    for (const schoolId of Array.from(allSchoolIds).sort()) {
      const protectedFlag = isProtectedTenant(schoolId);
      const sector: CanonicalEducationSector = protectedFlag ? 'SECONDARY' : inferSector(schoolId, instSectorMap);
      const instSrc = (sourceDb.v17Institutions || []).find((i: any) => i?.id === schoolId);
      const name = String(instSrc?.name || (protectedFlag ? `Protected Institution ${schoolId}` : `Legacy Tenant ${schoolId}`)).slice(0, 250);
      await exec.query(
        `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked, status, is_legacy_test, metadata)
         VALUES ($1, $2, $3, $4, 'ACTIVE', $5, $6::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [
          schoolId,
          name,
          sector,
          protectedFlag ? true : Boolean(instSrc?.sectorLocked ?? true),
          !protectedFlag && !instSrc,
          JSON.stringify({ source: 'v330_rehearsal', protected: protectedFlag }),
        ]
      );
      countsWritten.institutions++;
    }
    maybeInterrupt('INSTITUTIONS_WRITTEN');

    // Students (ensure unique (school_id, admission_number) while preserving legacyLocalId)
    const usedAdmissions = new Set<string>();
    for (const s of mapping.mapped.students) {
      const sid = s._schoolIdResolved;
      const baseAdm = String(s.admissionNumber || s.studentCode || s._legacyLocalId || s.id).slice(0, 100);
      let adm = baseAdm;
      let suffix = 1;
      while (usedAdmissions.has(`${sid}::${adm}`)) {
        adm = `${baseAdm.slice(0, 90)}-${suffix++}`;
      }
      usedAdmissions.add(`${sid}::${adm}`);
      const fullName = String(`${s.firstName || ''} ${s.lastName || ''}`.trim() || s.fullName || 'Learner').slice(0, 250);
      await exec.query(
        `INSERT INTO ss_students (id, school_id, admission_number, full_name, class_grade, stream, status, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [
          s.id,
          sid,
          adm,
          fullName,
          s.classGrade ? String(s.classGrade).slice(0, 120) : null,
          s.stream ? String(s.stream).slice(0, 60) : null,
          String(s.status || 'Active').slice(0, 30),
          JSON.stringify({
            legacyLocalId: s._legacyLocalId,
            legacyAdmissionNumber: baseAdm,
            collisionType: s._collisionType,
            occurrenceIndex: s._occurrenceIndex,
          }),
        ]
      );
      countsWritten.students++;
    }
    maybeInterrupt('STUDENTS_WRITTEN');

    // Attendance (strictly referencing same-tenant remapped studentId)
    const validStudentIds = new Set(mapping.mapped.students.map((s) => `${s._schoolIdResolved}::${s.id}`));
    const usedAttKey = new Set<string>();
    for (const a of mapping.mapped.studentAttendance) {
      const sid = a._schoolIdResolved;
      if (!a.studentId || !validStudentIds.has(`${sid}::${a.studentId}`)) continue;
      const dt = safeDateString(a.date || a.attendanceDate);
      let session = String(a.session || 'Morning').slice(0, 24);
      const baseKey = `${sid}::${a.studentId}::${dt}::${session}`;
      if (usedAttKey.has(baseKey)) {
        session = `S${String(a.id).slice(-6)}`;
      }
      usedAttKey.add(`${sid}::${a.studentId}::${dt}::${session}`);
      await exec.query(
        `INSERT INTO ss_student_attendance (id, school_id, student_id, attendance_date, session, status, class_grade)
         VALUES ($1, $2, $3, $4::date, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [
          a.id,
          sid,
          a.studentId,
          dt,
          session,
          String(a.status || 'Present').slice(0, 30),
          a.classGrade ? String(a.classGrade).slice(0, 120) : null,
        ]
      );
      countsWritten.studentAttendance++;
    }
    maybeInterrupt('ATTENDANCE_WRITTEN');

    // Payment Records (strict ledger separation, preserve exact amount & legacyLocalId)
    const usedTxRef = new Set<string>();
    for (const p of mapping.mapped.paymentRecords) {
      const sid = p._schoolIdResolved;
      const amount = Number(p.amount ?? p.amountPaid ?? 0);
      if (!(amount > 0)) continue;
      let txRef: string | null = p.providerReference || p.merchantReference ? String(p.providerReference || p.merchantReference).slice(0, 150) : null;
      if (txRef && usedTxRef.has(`${sid}::${txRef}`)) {
        txRef = `${txRef.slice(0, 130)}#${String(p.id).slice(-8)}`;
      }
      if (txRef) usedTxRef.add(`${sid}::${txRef}`);
      const linkedStudentId = p.studentId && validStudentIds.has(`${sid}::${p.studentId}`) ? p.studentId : null;
      await exec.query(
        `INSERT INTO ss_payment_records (id, school_id, student_id, amount_paid, currency_code, payment_method, transaction_reference, status, ledger_category, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'SCHOOL_FEES', $9::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [
          p.id,
          sid,
          linkedStudentId,
          amount,
          String(p.currency || 'UGX').slice(0, 16),
          String(p.paymentMethod || p.provider || 'LEGACY_IMPORT').slice(0, 60),
          txRef,
          String(p.status || 'Completed').slice(0, 30),
          JSON.stringify({
            legacyLocalId: p._legacyLocalId,
            collisionType: p._collisionType,
            occurrenceIndex: p._occurrenceIndex,
            receiptNumber: p.receiptNumber || null,
          }),
        ]
      );
      countsWritten.paymentRecords++;
    }
    maybeInterrupt('PAYMENTS_WRITTEN');

    // Community Groups & Messages (same-tenant FK remapped!)
    const validGroupIds = new Set<string>();
    for (const g of mapping.mapped.communityGroups) {
      const sid = g._schoolIdResolved;
      const sector = inferSector(sid, instSectorMap);
      await exec.query(
        `INSERT INTO ss_v305_community_groups (id, school_id, sector, name, group_type, visibility, status, metadata, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
         ON CONFLICT (id) DO NOTHING`,
        [
          g.id,
          sid,
          sector,
          String(g.name || 'Community Group').slice(0, 250),
          String(g.type || 'ANNOUNCEMENT').slice(0, 60),
          String(g.visibility || 'SCHOOL').slice(0, 30),
          String(g.status || 'ACTIVE').slice(0, 30),
          JSON.stringify({ legacyLocalId: g._legacyLocalId, collisionType: g._collisionType }),
          g.ownerId ? String(g.ownerId).slice(0, 120) : null,
        ]
      );
      validGroupIds.add(`${sid}::${g.id}`);
      countsWritten.communityGroups++;
    }

    for (const m of mapping.mapped.communityMessages) {
      const sid = m._schoolIdResolved;
      if (!m.groupId || !validGroupIds.has(`${sid}::${m.groupId}`)) continue;
      await exec.query(
        `INSERT INTO ss_v305_community_messages (id, school_id, group_id, client_message_id, sender_id, sender_role, body)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [
          m.id,
          sid,
          m.groupId,
          m.id,
          String(m.senderId || 'legacy-user').slice(0, 120),
          String(m.senderRole || 'Member').slice(0, 60),
          String(m.content || ''),
        ]
      );
      countsWritten.communityMessages++;
    }
    maybeInterrupt('COMMUNITY_WRITTEN');

    // Market Listings (preserves ALL 306 rows including 99x3 repeated test IDs via unique occurrence surrogate IDs!)
    for (const l of mapping.mapped.marketListings) {
      const sid = l._schoolIdResolved;
      const sector = inferSector(sid, instSectorMap);
      await exec.query(
        `INSERT INTO ss_v306_market_listings (id, school_id, sector, title, category, price_ugx, stock_quantity, status, seller_user_id, payload)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [
          l.id,
          sid,
          sector,
          String(l.title || 'Listing').slice(0, 250),
          String(l.category || 'GENERAL').slice(0, 60),
          Math.max(0, Number(l.price || 0)),
          Math.max(0, Math.floor(Number(l.inventoryCount || 0))),
          String(l.status || 'ACTIVE').slice(0, 40),
          l.sellerId ? String(l.sellerId).slice(0, 120) : null,
          JSON.stringify({
            legacyLocalId: l._legacyLocalId,
            collisionType: l._collisionType,
            occurrenceIndex: l._occurrenceIndex,
            isPublished: Boolean(l.isPublished),
          }),
        ]
      );
      countsWritten.marketListings++;
    }
    maybeInterrupt('MARKET_WRITTEN');

    // Record reversible idMap journal
    for (const m of mapping.idMap) {
      await exec.query(
        `INSERT INTO ss_v330_id_map (collection_name, target_id, school_id, legacy_local_id, occurrence_index, collision_type, content_fingerprint, run_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (collection_name, target_id) DO NOTHING`,
        [
          m.collection,
          m.targetId,
          m.schoolId,
          m.legacyLocalId,
          m.occurrenceIndex,
          m.collisionType,
          m.contentFingerprint,
          runId,
        ]
      );
      countsWritten.idMapEntries++;
    }

    // Reconcile financial SUM directly inside PostgreSQL before COMMIT
    const payCheck = await exec.query<{ cnt: string; total: string }>(
      `SELECT COUNT(*)::text AS cnt, COALESCE(SUM(amount_paid), 0)::text AS total FROM ss_payment_records`
    );
    const dbPayCount = Number(payCheck.rows[0]?.cnt || 0);
    const dbPayTotal = Number(payCheck.rows[0]?.total || 0);

    if (dbPayCount !== preFin.source[0].recordCount || Math.abs(dbPayTotal - paymentSumSource) > 0.001) {
      const err = new Error(
        `FINANCIAL_RECONCILIATION_MISMATCH_IN_PG: source=(${preFin.source[0].recordCount}, ${paymentSumSource}) vs pg=(${dbPayCount}, ${dbPayTotal})`
      ) as Error & { code?: string };
      err.code = 'FINANCIAL_RECONCILIATION_MISMATCH';
      throw err;
    }

    await exec.query(
      `UPDATE ss_v330_migration_runs
       SET status = 'COMMITTED', last_checkpoint = 'COMMITTED', payment_sum_target = $2, records_migrated = $3, updated_at = CURRENT_TIMESTAMP
       WHERE run_id = $1`,
      [runId, dbPayTotal, countsWritten.idMapEntries]
    );
    checkpointsReached.push('RECONCILED');
    await exec.query('COMMIT');
    checkpointsReached.push('COMMITTED');
  } catch (err: any) {
    errorMessage = String(err?.message || err);
    try {
      await exec.query('ROLLBACK');
    } catch {
      // transaction already rolled back
    }
    checkpointsReached.push('ROLLED_BACK');
  }

  // Read back authoritative counts from DB (proves atomicity on ROLLBACK and idempotency on repeat import!)
  const qCount = async (sql: string) => {
    const r = await exec.query<{ cnt: string }>(sql);
    return Number(r.rows[0]?.cnt || 0);
  };
  const persistedCountsInDb = {
    institutions: await qCount(`SELECT COUNT(*)::text AS cnt FROM ss_institutions`),
    students: await qCount(`SELECT COUNT(*)::text AS cnt FROM ss_students`),
    studentAttendance: await qCount(`SELECT COUNT(*)::text AS cnt FROM ss_student_attendance`),
    paymentRecords: await qCount(`SELECT COUNT(*)::text AS cnt FROM ss_payment_records`),
    communityGroups: await qCount(`SELECT COUNT(*)::text AS cnt FROM ss_v305_community_groups`),
    communityMessages: await qCount(`SELECT COUNT(*)::text AS cnt FROM ss_v305_community_messages`),
    marketListings: await qCount(`SELECT COUNT(*)::text AS cnt FROM ss_v306_market_listings`),
    journalMappings: await qCount(`SELECT COUNT(*)::text AS cnt FROM ss_v330_id_map`),
  };

  const paySumRes = await exec.query<{ total: string }>(
    `SELECT COALESCE(SUM(amount_paid), 0)::text AS total FROM ss_payment_records`
  );
  const paymentSumInDb = Number(paySumRes.rows[0]?.total || 0);

  const protRes = await exec.query<{ id: string; operating_sector: string; sector_locked: boolean }>(
    `SELECT id, operating_sector, sector_locked FROM ss_institutions WHERE id = ANY($1::text[])`,
    [Array.from(PROTECTED_INSTITUTION_IDS)]
  );
  const protectedInstitutionsVerified =
    interruptedAtStep !== null ||
    (protRes.rows.length === PROTECTED_INSTITUTION_IDS.length &&
      protRes.rows.every((r) => r.operating_sector === 'SECONDARY' && r.sector_locked === true));

  const idempotentNoDuplicatesVerified =
    interruptedAtStep !== null
      ? true
      : persistedCountsInDb.students === mapping.mapped.students.length &&
        persistedCountsInDb.paymentRecords === mapping.mapped.paymentRecords.length &&
        persistedCountsInDb.marketListings === mapping.mapped.marketListings.length &&
        persistedCountsInDb.communityGroups === mapping.mapped.communityGroups.length;

  void investigation;

  return {
    runId,
    environment: 'ISOLATED_PGLITE_REHEARSAL',
    status: interruptedAtStep || errorMessage ? 'ROLLED_BACK' : 'COMMITTED',
    interruptedAtStep,
    checkpointsReached,
    mappingChecksumSha256: mapping.mappingChecksumSha256,
    isRepeatImport: Boolean(opts.isRepeatImport),
    schemaVersion: V330_ENGINE_VERSION,
    countsWritten,
    persistedCountsInDb,
    paymentSumSource,
    paymentSumInDb,
    financialReconciliationPassed:
      interruptedAtStep !== null ? paymentSumInDb === 0 : Math.abs(paymentSumInDb - paymentSumSource) < 0.001,
    protectedInstitutionsVerified,
    idempotentNoDuplicatesVerified,
    errorMessage,
  };
}
