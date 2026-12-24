/**
 * SchoolSoul OS — V27.0 Additive Metadata Migration (2026.27.0)
 * Strictly additive, idempotent, and reversible.
 * NEVER deletes or mutates existing tenant, student, academic, or financial records.
 */

export const V27_SCHEMA_VERSION = '2026.27.0';

export interface V27MigrationResult {
  version: string;
  migrated: boolean;
  alreadyCurrent: boolean;
  addedKeys: string[];
}

export const V27_COLLECTION_KEYS = [
  'v27EarlyWarningRules',
  'v27IntelligenceAlerts',
  'v27LearnerInterventions',
  'v27ForecastSnapshots',
  'v27AiAuditLogs',
  'v27AiActionProposals',
  'v27AutomationRules',
  'v27AutomationJobs',
] as const;

export function runV27AdditiveMigrations(db: Record<string, any>): V27MigrationResult {
  const addedKeys: string[] = [];
  let changed = false;

  if (!Array.isArray(db.v27MigrationHistory)) {
    db.v27MigrationHistory = [];
    addedKeys.push('v27MigrationHistory');
    changed = true;
  }

  for (const key of V27_COLLECTION_KEYS) {
    if (!Array.isArray(db[key])) {
      db[key] = [];
      addedKeys.push(key);
      changed = true;
    }
  }

  const alreadyCurrent =
    db.v27SchemaVersion === V27_SCHEMA_VERSION &&
    addedKeys.length === 0 &&
    db.v27MigrationHistory.some((h: any) => h?.version === V27_SCHEMA_VERSION && h?.status !== 'ROLLED_BACK');

  if (!alreadyCurrent) {
    db.v27SchemaVersion = V27_SCHEMA_VERSION;
    db.v27MigrationHistory.push({
      version: V27_SCHEMA_VERSION,
      appliedAt: new Date().toISOString(),
      status: 'APPLIED',
      addedKeys,
      description:
        'V27.0 additive intelligence, early-warning alerts, learner interventions, forecast snapshots, AI audit logs, human-confirmed action proposals, and automation queue structures.',
    });
    changed = true;
  }

  return {
    version: V27_SCHEMA_VERSION,
    migrated: changed,
    alreadyCurrent,
    addedKeys,
  };
}

export function rollbackV27AdditiveMigration(db: Record<string, any>): {
  rolledBack: boolean;
  removedKeys: string[];
} {
  const removedKeys: string[] = [];
  for (const key of V27_COLLECTION_KEYS) {
    if (key in db && Array.isArray(db[key]) && db[key].length === 0) {
      delete db[key];
      removedKeys.push(key);
    }
  }
  if ('v27SchemaVersion' in db) {
    delete db.v27SchemaVersion;
    removedKeys.push('v27SchemaVersion');
  }
  if (Array.isArray(db.v27MigrationHistory)) {
    db.v27MigrationHistory = db.v27MigrationHistory.filter((h: any) => h?.version !== V27_SCHEMA_VERSION);
    if (db.v27MigrationHistory.length === 0) {
      delete db.v27MigrationHistory;
      removedKeys.push('v27MigrationHistory');
    }
  }
  return { rolledBack: removedKeys.length > 0, removedKeys };
}
