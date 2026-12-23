import type { ServerDBData } from './store';

export const V23_ADDITIVE_VERSION = '2026.23.0';

export function runV23AdditiveMigrations(db: ServerDBData): {
  migrated: boolean;
  version: string;
  addedFields: string[];
  alreadyCurrent?: boolean;
} {
  const addedFields: string[] = [];
  const d = db as any;
  if (!Array.isArray(d.v23MigrationHistory)) {
    d.v23MigrationHistory = [];
    addedFields.push('v23MigrationHistory');
  }
  if (d.v23SchemaVersion === V23_ADDITIVE_VERSION && addedFields.length === 0) {
    return {
      migrated: false,
      version: V23_ADDITIVE_VERSION,
      addedFields: [],
      alreadyCurrent: true,
    };
  }
  d.v23SchemaVersion = V23_ADDITIVE_VERSION;
  d.v23MigrationHistory.push({
    id: `mig-v23-${Date.now()}`,
    version: V23_ADDITIVE_VERSION,
    appliedAt: new Date().toISOString(),
    status: 'APPLIED',
    addedFields,
    nonDestructive: true,
  });
  return {
    migrated: true,
    version: V23_ADDITIVE_VERSION,
    addedFields,
  };
}

export function rollbackV23AdditiveMigration(db: ServerDBData): {
  rolledBack: boolean;
  version: string;
} {
  const d = db as any;
  if (!Array.isArray(d.v23MigrationHistory)) {
    d.v23MigrationHistory = [];
  }
  d.v23SchemaVersion = undefined;
  d.v23MigrationHistory.push({
    id: `mig-v23-rb-${Date.now()}`,
    version: V23_ADDITIVE_VERSION,
    rolledBackAt: new Date().toISOString(),
    status: 'ROLLED_BACK',
    nonDestructive: true,
  });
  return { rolledBack: true, version: V23_ADDITIVE_VERSION };
}
