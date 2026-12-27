/**
 * SchoolSoul OS — V33.0 Read-Only Tenant Identity & Migration Readiness API
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Strictly authenticated & admin-gated. Exposes ZERO student PII, ZERO secret values,
 * and NEVER mutates data/schoolsoul_db.json.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router, type Response } from 'express';
import {
  requireAuth,
  requireRoles,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { readServerDB } from '../db/store';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import {
  V330_ENGINE_VERSION,
  buildDeterministicIdMap,
  investigateDuplicateIds,
  reconcileFinancialIntegrity,
  type IdentityMappingMode,
} from '../db/relational/v330IdentityMigrationEngine';

const router = Router();

const MIGRATION_ADMIN_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'ICT Administrator',
  'Super Administrator',
];

function computeLiveDbSha256(): string {
  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  return crypto.createHash('sha256').update(fs.readFileSync(dbPath)).digest('hex');
}

// 1. Complete read-only collision inventory across ALL collections (zero PII)
router.get(
  '/collision-inventory',
  requireAuth,
  requireRoles(...MIGRATION_ADMIN_ROLES),
  (_req: AuthenticatedRequest, res: Response) => {
    const db = readServerDB();
    const report = investigateDuplicateIds(db);
    const pgActive = Boolean(resolveOperationalPgExecutor());
    return res.json({
      success: true,
      readOnly: true,
      sourceMutated: false,
      sourceSha256: computeLiveDbSha256(),
      storageEngine: pgActive ? 'POSTGRES_CONNECTED' : 'LOCAL_JSON_DEV',
      piiExcluded: true,
      secretsExcluded: true,
      ...report,
    });
  }
);

// 2. Deterministic dry-run tenant-scoped ID mapping preview (never writes to live DB)
router.post(
  '/dry-run-mapping',
  requireAuth,
  requireRoles(...MIGRATION_ADMIN_ROLES),
  (req: AuthenticatedRequest, res: Response) => {
    const rawMode = String(req.body?.mode || 'COLLISION_ONLY').trim().toUpperCase();
    const mode: IdentityMappingMode = rawMode === 'ALL_SCOPED' ? 'ALL_SCOPED' : 'COLLISION_ONLY';
    const db = readServerDB();
    const result = buildDeterministicIdMap(db, mode);

    // Strip record payloads so response contains ZERO PII (only structural counts + sample opaque mappings)
    const sampleMappings = result.idMap
      .filter((m) => m.remapped)
      .slice(0, 20)
      .map((m) => ({
        collection: m.collection,
        schoolId: m.schoolId,
        legacyLocalId: m.legacyLocalId,
        occurrenceIndex: m.occurrenceIndex,
        targetId: m.targetId,
        collisionType: m.collisionType,
        protectedTenant: m.protectedTenant,
      }));

    return res.json({
      success: true,
      dryRun: true,
      readOnly: true,
      sourceMutated: false,
      sourceSha256: computeLiveDbSha256(),
      piiExcluded: true,
      secretsExcluded: true,
      engineVersion: V330_ENGINE_VERSION,
      mode: result.mode,
      mappingChecksumSha256: result.mappingChecksumSha256,
      totalMappedRecords: result.totalMappedRecords,
      totalRemappedIds: result.totalRemappedIds,
      crossTenantCollisionsRemapped: result.crossTenantCollisionsRemapped,
      sameTenantDuplicatesRemapped: result.sameTenantDuplicatesRemapped,
      fkLinksRemapped: result.fkLinksRemapped,
      fkCrossTenantBlocked: result.fkCrossTenantBlocked,
      unresolvedReferencesCount: result.unresolvedReferencesCount,
      sampleMappings,
    });
  }
);

// 3. Separated financial ledger reconciliation check (School Fees vs Market vs Subscriptions)
router.get(
  '/financial-reconciliation',
  requireAuth,
  requireRoles(...MIGRATION_ADMIN_ROLES),
  (_req: AuthenticatedRequest, res: Response) => {
    const db = readServerDB();
    const mapped = buildDeterministicIdMap(db, 'COLLISION_ONLY');
    const report = reconcileFinancialIntegrity(
      db,
      mapped.mapped.paymentRecords,
      mapped.mapped.marketOrders
    );
    return res.json({
      success: true,
      readOnly: true,
      sourceMutated: false,
      sourceSha256: computeLiveDbSha256(),
      piiExcluded: true,
      secretsExcluded: true,
      engineVersion: V330_ENGINE_VERSION,
      mappingChecksumSha256: mapped.mappingChecksumSha256,
      ...report,
    });
  }
);

export default router;
