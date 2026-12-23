import type { ServerDBData } from './store';

export const V22_ADDITIVE_VERSION = '2026.22.0';

export interface V22MigrationResult {
  migrated: boolean;
  version: string;
  addedFields: string[];
  alreadyCurrent?: boolean;
}

/**
 * Additive, idempotent, reversible V22.0 schema metadata migration.
 * Never alters, drops, or synthesizes any V1–V21.1 institutional records.
 */
export function runV22AdditiveMigrations(db: ServerDBData): V22MigrationResult {
  const addedFields: string[] = [];
  const d = db as any;

  if (!Array.isArray(d.v22MigrationHistory)) {
    d.v22MigrationHistory = [];
    addedFields.push('v22MigrationHistory');
  }

  const alreadyCurrent =
    d.v22SchemaVersion === V22_ADDITIVE_VERSION && addedFields.length === 0;

  if (alreadyCurrent) {
    return {
      migrated: false,
      version: V22_ADDITIVE_VERSION,
      addedFields: [],
      alreadyCurrent: true,
    };
  }

  d.v22SchemaVersion = V22_ADDITIVE_VERSION;
  d.v22MigrationHistory.push({
    id: `mig-v22-${Date.now()}`,
    version: V22_ADDITIVE_VERSION,
    appliedAt: new Date().toISOString(),
    status: 'APPLIED',
    addedFields,
    nonDestructive: true,
  });

  return {
    migrated: true,
    version: V22_ADDITIVE_VERSION,
    addedFields,
  };
}

export function rollbackV22AdditiveMigration(db: ServerDBData): {
  rolledBack: boolean;
  version: string;
} {
  const d = db as any;
  if (!Array.isArray(d.v22MigrationHistory)) {
    d.v22MigrationHistory = [];
  }
  d.v22SchemaVersion = undefined;
  d.v22MigrationHistory.push({
    id: `mig-v22-rb-${Date.now()}`,
    version: V22_ADDITIVE_VERSION,
    rolledBackAt: new Date().toISOString(),
    status: 'ROLLED_BACK',
    nonDestructive: true,
  });
  return {
    rolledBack: true,
    version: V22_ADDITIVE_VERSION,
  };
}
