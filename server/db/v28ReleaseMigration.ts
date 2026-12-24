/**
 * SchoolSoul OS — V28.0 Additive Release Metadata Migration (2026.28.0)
 * Strictly additive, idempotent, and reversible.
 * NEVER deletes or mutates existing tenant, student, academic, or financial records.
 */

export const V28_SCHEMA_VERSION = '2026.28.0';

export interface V28MigrationResult {
  version: string;
  migrated: boolean;
  alreadyCurrent: boolean;
  addedKeys: string[];
}

export function runV28AdditiveMigrations(db: Record<string, any>): V28MigrationResult {
  const addedKeys: string[] = [];
  let changed = false;

  if (!Array.isArray(db.v28MigrationHistory)) {
    db.v28MigrationHistory = [];
    addedKeys.push('v28MigrationHistory');
    changed = true;
  }

  const alreadyCurrent =
    db.v28SchemaVersion === V28_SCHEMA_VERSION &&
    addedKeys.length === 0 &&
    db.v28MigrationHistory.some((h: any) => h?.version === V28_SCHEMA_VERSION && h?.status !== 'ROLLED_BACK');

  if (!alreadyCurrent) {
    db.v28SchemaVersion = V28_SCHEMA_VERSION;
    db.v28MigrationHistory.push({
      version: V28_SCHEMA_VERSION,
      appliedAt: new Date().toISOString(),
      status: 'APPLIED',
      addedKeys,
      description:
        'V28.0 Release Candidate 1 marker: lossless V1-V28 backup integrity, tenant-isolated ESM sync engine, hardened billing verification, and production readiness gates.',
    });
    changed = true;
  }

  return {
    version: V28_SCHEMA_VERSION,
    migrated: changed,
    alreadyCurrent,
    addedKeys,
  };
}

export function rollbackV28AdditiveMigration(db: Record<string, any>): {
  rolledBack: boolean;
  removedKeys: string[];
} {
  const removedKeys: string[] = [];
  if ('v28SchemaVersion' in db) {
    delete db.v28SchemaVersion;
    removedKeys.push('v28SchemaVersion');
  }
  if (Array.isArray(db.v28MigrationHistory)) {
    db.v28MigrationHistory = db.v28MigrationHistory.filter((h: any) => h?.version !== V28_SCHEMA_VERSION);
    if (db.v28MigrationHistory.length === 0) {
      delete db.v28MigrationHistory;
      removedKeys.push('v28MigrationHistory');
    }
  }
  return { rolledBack: removedKeys.length > 0, removedKeys };
}
