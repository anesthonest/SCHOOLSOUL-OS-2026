/**
 * SchoolSoul OS — V26.0 Additive Metadata Migration (2026.26.0)
 * Strictly additive, idempotent, and reversible.
 * NEVER deletes or mutates existing tenant, student, academic, or financial records.
 */

export const V26_SCHEMA_VERSION = '2026.26.0';

export interface V26MigrationResult {
  version: string;
  migrated: boolean;
  alreadyCurrent: boolean;
  addedKeys: string[];
}

const V26_COLLECTION_KEYS = [
  'v26GradingScales',
  'v26PleReadinessRecords',
  'v26Transcripts',
  'v26TvetAssessments',
  'v26TimetableVersions',
  'v26ChartOfAccounts',
  'v26FinancialPeriods',
  'v26BankReconciliations',
] as const;

export function runV26AdditiveMigrations(db: Record<string, any>): V26MigrationResult {
  const addedKeys: string[] = [];
  let changed = false;

  if (!Array.isArray(db.v26MigrationHistory)) {
    db.v26MigrationHistory = [];
    addedKeys.push('v26MigrationHistory');
    changed = true;
  }

  for (const key of V26_COLLECTION_KEYS) {
    if (!Array.isArray(db[key])) {
      db[key] = [];
      addedKeys.push(key);
      changed = true;
    }
  }

  const alreadyCurrent =
    db.v26SchemaVersion === V26_SCHEMA_VERSION &&
    addedKeys.length === 0 &&
    db.v26MigrationHistory.some((h: any) => h?.version === V26_SCHEMA_VERSION);

  if (!alreadyCurrent) {
    db.v26SchemaVersion = V26_SCHEMA_VERSION;
    db.v26MigrationHistory.push({
      version: V26_SCHEMA_VERSION,
      appliedAt: new Date().toISOString(),
      addedKeys,
      description: 'V26.0 additive academic operations, grading, transcripts, TVET, timetable versioning, and accounting structures.',
    });
    changed = true;
  }

  return {
    version: V26_SCHEMA_VERSION,
    migrated: changed,
    alreadyCurrent,
    addedKeys,
  };
}

export function rollbackV26AdditiveMigration(db: Record<string, any>): {
  rolledBack: boolean;
  removedKeys: string[];
} {
  const removedKeys: string[] = [];
  for (const key of V26_COLLECTION_KEYS) {
    if (key in db && Array.isArray(db[key]) && db[key].length === 0) {
      delete db[key];
      removedKeys.push(key);
    }
  }
  if ('v26SchemaVersion' in db) {
    delete db.v26SchemaVersion;
    removedKeys.push('v26SchemaVersion');
  }
  if (Array.isArray(db.v26MigrationHistory)) {
    db.v26MigrationHistory = db.v26MigrationHistory.filter((h: any) => h?.version !== V26_SCHEMA_VERSION);
    if (db.v26MigrationHistory.length === 0) {
      delete db.v26MigrationHistory;
      removedKeys.push('v26MigrationHistory');
    }
  }
  return { rolledBack: removedKeys.length > 0, removedKeys };
}
