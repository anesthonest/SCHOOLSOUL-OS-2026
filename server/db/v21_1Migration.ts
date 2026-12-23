import type { ServerDBData } from './store';

export const V21_1_ADDITIVE_VERSION = '2026.21.1';

export interface V21_1MigrationResult {
  migrated: boolean;
  version: string;
  addedFields: string[];
  alreadyCurrent?: boolean;
}

export interface V21_1RestoreEvidence {
  id: string;
  testedAt: string;
  sourceBackupPath: string;
  sourceSha256: string;
  checksumVerified: boolean;
  isolatedDataDir: string;
  isolatedPort: number;
  serverStarted: boolean;
  verifiedCounts: Record<string, number>;
  countsMatched: boolean;
  relationshipsVerified: boolean;
  sectorIsolationVerified: boolean;
  liveDatabaseUntouched: true;
  isolatedEnvCleanedUp: boolean;
  passed: boolean;
}

/**
 * Additive, idempotent, reversible V21.1 migration.
 * Never mutates, truncates, or synthesizes records in existing tenants.
 */
export function runV21_1AdditiveMigrations(db: ServerDBData): V21_1MigrationResult {
  const addedFields: string[] = [];
  const d = db as any;

  if (!Array.isArray(d.v21_1RestoreTestEvidence)) {
    d.v21_1RestoreTestEvidence = [];
    addedFields.push('v21_1RestoreTestEvidence');
  }
  if (!Array.isArray(d.v21_1MigrationHistory)) {
    d.v21_1MigrationHistory = [];
    addedFields.push('v21_1MigrationHistory');
  }

  const alreadyCurrent =
    d.v21_1SchemaVersion === V21_1_ADDITIVE_VERSION && addedFields.length === 0;

  if (alreadyCurrent) {
    return {
      migrated: false,
      version: V21_1_ADDITIVE_VERSION,
      addedFields: [],
      alreadyCurrent: true,
    };
  }

  const now = new Date().toISOString();
  d.v21_1SchemaVersion = V21_1_ADDITIVE_VERSION;
  d.v21_1MigrationHistory.push({
    id: `mig-v21-1-${Date.now()}`,
    version: V21_1_ADDITIVE_VERSION,
    appliedAt: now,
    status: 'APPLIED',
    addedFields,
    nonDestructive: true,
  });

  return {
    migrated: true,
    version: V21_1_ADDITIVE_VERSION,
    addedFields,
  };
}

export function rollbackV21_1AdditiveMigration(db: ServerDBData): {
  rolledBack: boolean;
  version: string;
} {
  const d = db as any;
  if (!Array.isArray(d.v21_1MigrationHistory)) {
    d.v21_1MigrationHistory = [];
  }
  d.v21_1SchemaVersion = undefined;
  d.v21_1MigrationHistory.push({
    id: `mig-v21-1-rb-${Date.now()}`,
    version: V21_1_ADDITIVE_VERSION,
    rolledBackAt: new Date().toISOString(),
    status: 'ROLLED_BACK',
    nonDestructive: true,
  });
  return {
    rolledBack: true,
    version: V21_1_ADDITIVE_VERSION,
  };
}
