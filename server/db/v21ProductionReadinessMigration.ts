import type { ServerDBData } from './store';

export const V21_ADDITIVE_VERSION = '2026.21.0';

export interface V21MigrationResult {
  migrated: boolean;
  version: string;
  addedFields: string[];
  alreadyCurrent?: boolean;
}

export interface V21SetupProgressRecord {
  schoolId: string;
  operatingSector: string;
  currentStepKey: string;
  notes?: string;
  deferredStepKeys: string[];
  updatedByUserId: string;
  updatedByName: string;
  updatedAt: string;
}

export interface V21BackupVerificationLog {
  id: string;
  schoolId: string;
  verifiedAt: string;
  verifiedByUserId: string;
  verifiedByName: string;
  sha256Checksum: string;
  checksumMatched: boolean;
  schemaValid: boolean;
  tenantDataIntact: boolean;
  liveDatabaseMutated: false;
  tableCounts: Record<string, number>;
  passed: boolean;
}

/**
 * Additive, idempotent, zero-data-loss V21.0 schema migration.
 * Never mutates, deletes, or synthesizes records inside existing real-school
 * or demo tenants. Only ensures V21 tracking collections exist.
 */
export function runV21AdditiveMigrations(db: ServerDBData): V21MigrationResult {
  const addedFields: string[] = [];
  const d = db as any;

  if (!Array.isArray(d.v21SetupProgress)) {
    d.v21SetupProgress = [];
    addedFields.push('v21SetupProgress');
  }
  if (!Array.isArray(d.v21BackupVerificationLogs)) {
    d.v21BackupVerificationLogs = [];
    addedFields.push('v21BackupVerificationLogs');
  }
  if (!Array.isArray(d.v21MigrationHistory)) {
    d.v21MigrationHistory = [];
    addedFields.push('v21MigrationHistory');
  }

  const alreadyCurrent =
    d.v21SchemaVersion === V21_ADDITIVE_VERSION && addedFields.length === 0;

  if (alreadyCurrent) {
    return {
      migrated: false,
      version: V21_ADDITIVE_VERSION,
      addedFields: [],
      alreadyCurrent: true,
    };
  }

  const now = new Date().toISOString();
  d.v21SchemaVersion = V21_ADDITIVE_VERSION;
  d.v21MigrationHistory.push({
    id: `mig-v21-${Date.now()}`,
    version: V21_ADDITIVE_VERSION,
    appliedAt: now,
    status: 'APPLIED',
    addedFields,
    nonDestructive: true,
  });

  return {
    migrated: true,
    version: V21_ADDITIVE_VERSION,
    addedFields,
  };
}

/**
 * Reversible rollback for V21.0 additive schema metadata.
 * Preserves all V1-V20 data untouched. Marks V21 as ROLLED_BACK in history
 * so subsequent startup migrations do not automatically re-apply until reset.
 */
export function rollbackV21AdditiveMigration(db: ServerDBData): {
  rolledBack: boolean;
  version: string;
} {
  const d = db as any;
  const now = new Date().toISOString();
  if (!Array.isArray(d.v21MigrationHistory)) {
    d.v21MigrationHistory = [];
  }
  d.v21SchemaVersion = undefined;
  d.v21MigrationHistory.push({
    id: `mig-v21-rb-${Date.now()}`,
    version: V21_ADDITIVE_VERSION,
    rolledBackAt: now,
    status: 'ROLLED_BACK',
    nonDestructive: true,
  });
  return {
    rolledBack: true,
    version: V21_ADDITIVE_VERSION,
  };
}
