import type { ServerDBData } from './store';

export const V24_ADDITIVE_VERSION = '2026.24.0';

export function runV24AdditiveMigrations(db: ServerDBData): {
  migrated: boolean;
  version: string;
  addedFields: string[];
  alreadyCurrent?: boolean;
} {
  const addedFields: string[] = [];
  const d = db as any;
  if (!Array.isArray(d.v24MigrationHistory)) {
    d.v24MigrationHistory = [];
    addedFields.push('v24MigrationHistory');
  }
  if (!Array.isArray(d.v24UserSessions)) {
    d.v24UserSessions = [];
    addedFields.push('v24UserSessions');
  }
  if (d.v24SchemaVersion === V24_ADDITIVE_VERSION && addedFields.length === 0) {
    return {
      migrated: false,
      version: V24_ADDITIVE_VERSION,
      addedFields: [],
      alreadyCurrent: true,
    };
  }
  d.v24SchemaVersion = V24_ADDITIVE_VERSION;
  d.v24MigrationHistory.push({
    id: `mig-v24-${Date.now()}`,
    version: V24_ADDITIVE_VERSION,
    appliedAt: new Date().toISOString(),
    status: 'APPLIED',
    addedFields,
    nonDestructive: true,
    description:
      'V24.0 identity, authentication sessions, institution management, tenant memberships, and academic setup PostgreSQL migration metadata.',
  });
  return {
    migrated: true,
    version: V24_ADDITIVE_VERSION,
    addedFields,
  };
}

export function rollbackV24AdditiveMigration(db: ServerDBData): {
  rolledBack: boolean;
  version: string;
} {
  const d = db as any;
  if (!Array.isArray(d.v24MigrationHistory)) {
    d.v24MigrationHistory = [];
  }
  d.v24SchemaVersion = '2026.23.0';
  if (Array.isArray(d.v24UserSessions) && d.v24UserSessions.length === 0) {
    delete d.v24UserSessions;
  }
  d.v24MigrationHistory.push({
    id: `mig-v24-rb-${Date.now()}`,
    version: V24_ADDITIVE_VERSION,
    rolledBackAt: new Date().toISOString(),
    status: 'ROLLED_BACK',
    nonDestructive: true,
  });
  return { rolledBack: true, version: V24_ADDITIVE_VERSION };
}
