/**
 * SchoolSoul OS — V29.0 Additive Release Metadata Migration (2026.29.0)
 * Strictly additive, idempotent, and reversible.
 * NEVER deletes or mutates existing tenant, student, academic, or financial records.
 */

export const V29_SCHEMA_VERSION = '2026.29.0';

export interface V29MigrationResult {
  version: string;
  migrated: boolean;
  alreadyCurrent: boolean;
  addedKeys: string[];
}

export function runV29AdditiveMigrations(db: Record<string, any>): V29MigrationResult {
  const addedKeys: string[] = [];
  let changed = false;

  if (!Array.isArray(db.v29MigrationHistory)) {
    db.v29MigrationHistory = [];
    addedKeys.push('v29MigrationHistory');
    changed = true;
  }

  const alreadyCurrent =
    db.v29SchemaVersion === V29_SCHEMA_VERSION &&
    addedKeys.length === 0 &&
    db.v29MigrationHistory.some((h: any) => h?.version === V29_SCHEMA_VERSION && h?.status !== 'ROLLED_BACK');

  if (!alreadyCurrent) {
    db.v29SchemaVersion = V29_SCHEMA_VERSION;
    db.v29MigrationHistory.push({
      version: V29_SCHEMA_VERSION,
      appliedAt: new Date().toISOString(),
      status: 'APPLIED',
      addedKeys,
      description:
        'V29.0 Unified Completion Release Candidate marker: hardened sector-owned QR Community & School Market across all three sectors, eliminated spoofable market headers and hardcoded runtime secret fallbacks, verified lossless backup/restore and honest provider gates.',
    });
    changed = true;
  }

  return {
    version: V29_SCHEMA_VERSION,
    migrated: changed,
    alreadyCurrent,
    addedKeys,
  };
}

export function rollbackV29AdditiveMigration(db: Record<string, any>): {
  rolledBack: boolean;
  removedKeys: string[];
} {
  const removedKeys: string[] = [];
  if ('v29SchemaVersion' in db) {
    delete db.v29SchemaVersion;
    removedKeys.push('v29SchemaVersion');
  }
  if (Array.isArray(db.v29MigrationHistory)) {
    db.v29MigrationHistory = db.v29MigrationHistory.filter((h: any) => h?.version !== V29_SCHEMA_VERSION);
    if (db.v29MigrationHistory.length === 0) {
      delete db.v29MigrationHistory;
      removedKeys.push('v29MigrationHistory');
    }
  }
  return { rolledBack: removedKeys.length > 0, removedKeys };
}
