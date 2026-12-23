import type { ServerDBData } from './store';

export const V25_ADDITIVE_VERSION = '2026.25.0';

const V25_NEW_ARRAYS = [
  'v25MigrationHistory',
  'communicationMessages',
  'accountingEntries',
  'boardingAttendanceLogs',
  'housePointsLogs',
  'pocketMoneyLedger',
  'primaryMealsTransportLogs',
] as const;

export function runV25AdditiveMigrations(db: ServerDBData): {
  migrated: boolean;
  version: string;
  addedFields: string[];
  alreadyCurrent?: boolean;
} {
  const addedFields: string[] = [];
  const d = db as any;
  for (const key of V25_NEW_ARRAYS) {
    if (!Array.isArray(d[key])) {
      d[key] = [];
      addedFields.push(key);
    }
  }
  if (d.v25SchemaVersion === V25_ADDITIVE_VERSION && addedFields.length === 0) {
    return {
      migrated: false,
      version: V25_ADDITIVE_VERSION,
      addedFields: [],
      alreadyCurrent: true,
    };
  }
  d.v25SchemaVersion = V25_ADDITIVE_VERSION;
  d.v25MigrationHistory.push({
    id: `mig-v25-${Date.now()}`,
    version: V25_ADDITIVE_VERSION,
    appliedAt: new Date().toISOString(),
    status: 'APPLIED',
    addedFields,
    nonDestructive: true,
    description:
      'V25.0 market-driven student administration, daily operations, constraint-solver timetable, boarding/primary logs, double-entry accounting ledger split, and communication dispatch metadata.',
  });
  return {
    migrated: true,
    version: V25_ADDITIVE_VERSION,
    addedFields,
  };
}

export function rollbackV25AdditiveMigration(db: ServerDBData): {
  rolledBack: boolean;
  version: string;
} {
  const d = db as any;
  if (!Array.isArray(d.v25MigrationHistory)) {
    d.v25MigrationHistory = [];
  }
  d.v25SchemaVersion = '2026.24.0';
  for (const key of V25_NEW_ARRAYS) {
    if (key !== 'v25MigrationHistory' && Array.isArray(d[key]) && d[key].length === 0) {
      delete d[key];
    }
  }
  d.v25MigrationHistory.push({
    id: `mig-v25-rb-${Date.now()}`,
    version: V25_ADDITIVE_VERSION,
    rolledBackAt: new Date().toISOString(),
    status: 'ROLLED_BACK',
    nonDestructive: true,
  });
  return { rolledBack: true, version: V25_ADDITIVE_VERSION };
}
