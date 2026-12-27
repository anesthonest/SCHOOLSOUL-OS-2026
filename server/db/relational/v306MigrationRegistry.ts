/**
 * SchoolSoul OS — V30.6 Authoritative Forward-Only Migration Registry & Additive Schema
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * - Preserves legacy JSON marker `schemaVersion: '2026.9.0'` untouched.
 * - Adds 11 tenant-scoped FORCE RLS tables + 1 global checksum ledger table (98 total / 92 FORCE RLS).
 * - Enforces forward-only execution, SHA-256 DDL checksums, drift detection, and advisory locks.
 */

import crypto from 'crypto';
import {
  V22_CORE_DDL_SQL,
  V23_ADDITIVE_DDL_SQL,
  V24_ADDITIVE_DDL_SQL,
  V25_ADDITIVE_DDL_SQL,
  V26_ADDITIVE_DDL_SQL,
  V27_ADDITIVE_DDL_SQL,
  buildRlsPoliciesSql,
} from './schema.sql';
import { V305_ADDITIVE_DDL_SQL, initializeV305RelationalSchema } from './v305SchemaAndMigration';
import type { SqlExecutor } from './storageEngine';

export const V306_RELATIONAL_VERSION = '2026.30.6';
export const V306_EXPECTED_TABLES = 98; // 86 (V22-V30.5) + 11 tenant-scoped + 1 global checksum ledger
export const V306_EXPECTED_FORCE_RLS = 92; // 81 (V22-V30.5) + 11 tenant-scoped
export const V306_MIGRATION_LOCK_KEY = 202630601;

export const V306_TENANT_SCOPED_TABLES = [
  'ss_v306_alumni_profiles',
  'ss_v306_procurement_records',
  'ss_v306_service_tickets',
  'ss_v306_partnerships',
  'ss_v306_market_listings',
  'ss_v306_facilities_assets',
  'ss_v306_governance_records',
  'ss_v306_network_records',
  'ss_v306_integration_configs',
  'ss_v306_academic_extensions',
  'ss_v306_sponsorship_records',
] as const;

export const V306_ADDITIVE_DDL_SQL = `
CREATE TABLE IF NOT EXISTS ss_v306_migration_checksums (
  version VARCHAR(64) PRIMARY KEY,
  sha256_checksum VARCHAR(64) NOT NULL,
  description TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'APPLIED' CHECK (status IN ('APPLIED', 'FAILED', 'VERIFY_REQUIRED')),
  recovery_hint TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ss_v306_alumni_profiles (
  id VARCHAR(128) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  record_type VARCHAR(48) NOT NULL DEFAULT 'PROFILE' CHECK (record_type IN ('PROFILE', 'SURVEY', 'EVENT')),
  full_name VARCHAR(255),
  graduation_year INTEGER,
  status VARCHAR(48) NOT NULL DEFAULT 'ACTIVE',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_v306_alumni_school ON ss_v306_alumni_profiles(school_id, record_type, status);

CREATE TABLE IF NOT EXISTS ss_v306_procurement_records (
  id VARCHAR(128) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  record_type VARCHAR(48) NOT NULL CHECK (record_type IN ('SUPPLIER', 'REQUEST', 'PURCHASE_ORDER', 'GOODS_RECEIPT')),
  ref_code VARCHAR(128),
  amount_ugx NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (amount_ugx >= 0),
  status VARCHAR(48) NOT NULL DEFAULT 'OPEN',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_v306_proc_school ON ss_v306_procurement_records(school_id, record_type, status);

CREATE TABLE IF NOT EXISTS ss_v306_service_tickets (
  id VARCHAR(128) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  ticket_number VARCHAR(64),
  category VARCHAR(64) NOT NULL DEFAULT 'GENERAL',
  priority VARCHAR(32) NOT NULL DEFAULT 'MEDIUM',
  status VARCHAR(48) NOT NULL DEFAULT 'OPEN',
  assigned_to VARCHAR(128),
  subject VARCHAR(255) NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_v306_ticket_school ON ss_v306_service_tickets(school_id, status, category);

CREATE TABLE IF NOT EXISTS ss_v306_partnerships (
  id VARCHAR(128) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  record_type VARCHAR(48) NOT NULL DEFAULT 'PARTNERSHIP' CHECK (record_type IN ('PARTNERSHIP', 'PLACEMENT', 'SPONSOR_COMMITMENT')),
  partner_name VARCHAR(255) NOT NULL,
  status VARCHAR(48) NOT NULL DEFAULT 'ACTIVE',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_v306_part_school ON ss_v306_partnerships(school_id, record_type, status);

CREATE TABLE IF NOT EXISTS ss_v306_market_listings (
  id VARCHAR(128) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  title VARCHAR(255) NOT NULL,
  category VARCHAR(64) NOT NULL DEFAULT 'GENERAL',
  price_ugx NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (price_ugx >= 0),
  stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  status VARCHAR(48) NOT NULL DEFAULT 'ACTIVE',
  seller_user_id VARCHAR(128),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_v306_mkt_list_school ON ss_v306_market_listings(school_id, sector, status, category);

CREATE TABLE IF NOT EXISTS ss_v306_facilities_assets (
  id VARCHAR(128) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  record_type VARCHAR(48) NOT NULL CHECK (record_type IN ('FACILITY', 'MAINTENANCE', 'ASSET', 'INVENTORY', 'BOOKING')),
  name VARCHAR(255) NOT NULL,
  ref_code VARCHAR(128),
  status VARCHAR(48) NOT NULL DEFAULT 'ACTIVE',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_v306_fac_school ON ss_v306_facilities_assets(school_id, record_type, status);

CREATE TABLE IF NOT EXISTS ss_v306_governance_records (
  id VARCHAR(128) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  record_type VARCHAR(48) NOT NULL CHECK (record_type IN ('GOVERNANCE', 'RISK', 'FEEDBACK', 'KNOWLEDGE_DOC', 'POLICY')),
  title VARCHAR(255) NOT NULL,
  status VARCHAR(48) NOT NULL DEFAULT 'ACTIVE',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_v306_gov_school ON ss_v306_governance_records(school_id, record_type, status);

CREATE TABLE IF NOT EXISTS ss_v306_network_records (
  id VARCHAR(128) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  record_type VARCHAR(64) NOT NULL,
  ref_code VARCHAR(128),
  status VARCHAR(48) NOT NULL DEFAULT 'ACTIVE',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_v306_net_school ON ss_v306_network_records(school_id, record_type, status);

CREATE TABLE IF NOT EXISTS ss_v306_integration_configs (
  id VARCHAR(128) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  record_type VARCHAR(48) NOT NULL CHECK (record_type IN ('API_KEY_META', 'WEBHOOK', 'INTEGRATION', 'IMPORT_JOB', 'SETUP_PROGRESS')),
  name VARCHAR(255) NOT NULL,
  status VARCHAR(48) NOT NULL DEFAULT 'ACTIVE',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_v306_int_school ON ss_v306_integration_configs(school_id, record_type, status);

CREATE TABLE IF NOT EXISTS ss_v306_academic_extensions (
  id VARCHAR(128) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  record_type VARCHAR(64) NOT NULL,
  ref_code VARCHAR(128),
  status VARCHAR(48) NOT NULL DEFAULT 'ACTIVE',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_v306_acx_school ON ss_v306_academic_extensions(school_id, record_type, status);

CREATE TABLE IF NOT EXISTS ss_v306_sponsorship_records (
  id VARCHAR(128) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  record_type VARCHAR(64) NOT NULL,
  status VARCHAR(48) NOT NULL DEFAULT 'ACTIVE',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_v306_spn_school ON ss_v306_sponsorship_records(school_id, record_type, status);
`;

export interface MigrationRegistryEntry {
  order: number;
  version: string;
  description: string;
  sha256Checksum: string;
  recoveryHint: string;
}

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

export const AUTHORITATIVE_MIGRATION_REGISTRY: MigrationRegistryEntry[] = [
  {
    order: 1,
    version: '2026.22.0',
    description: 'Core normalized relational schema with FORCE RLS and immutable payment trigger',
    sha256Checksum: sha256(V22_CORE_DDL_SQL),
    recoveryHint: 'Restore pre-V22 AES-256-GCM baseline backup; verify ss_institutions and ss_users counts.',
  },
  {
    order: 2,
    version: '2026.23.0',
    description: 'Notices, notifications, payment allocations, discipline, system config & SoD approvals',
    sha256Checksum: sha256(V23_ADDITIVE_DDL_SQL),
    recoveryHint: 'Inspect ss_schema_migrations for partial commit; re-run idempotent additive DDL after backup check.',
  },
  {
    order: 3,
    version: '2026.24.0',
    description: 'Identity, memberships, sessions, auth events, recovery, onboarding & headteacher history',
    sha256Checksum: sha256(V24_ADDITIVE_DDL_SQL),
    recoveryHint: 'Abort cutover and preserve active JSON store; verify session table indexes before retry.',
  },
  {
    order: 4,
    version: '2026.25.0',
    description: 'Student docs, timeline, digital IDs, nursery, boarding/exeats, comms & accounting entries',
    sha256Checksum: sha256(V25_ADDITIVE_DDL_SQL),
    recoveryHint: 'Verify FK integrity against ss_students and ss_institutions; restore snapshot if drifted.',
  },
  {
    order: 5,
    version: '2026.26.0',
    description: 'Grading scales, PLE readiness, transcripts SoD, TVET assessments, timetable versions & finance periods',
    sha256Checksum: sha256(V26_ADDITIVE_DDL_SQL),
    recoveryHint: 'Verify ss_transcripts and ss_chart_of_accounts constraints before resuming forward migration.',
  },
  {
    order: 6,
    version: '2026.27.0',
    description: 'Early warning rules/alerts, interventions, forecasts, AI audit logs & automation queue',
    sha256Checksum: sha256(V27_ADDITIVE_DDL_SQL),
    recoveryHint: 'Re-run idempotent V27 DDL inside transaction; confirm RLS policy count equals 76.',
  },
  {
    order: 7,
    version: '2026.30.5',
    description: 'QR invitations, community groups/messages, market coupons/orders & provider tx idempotency index',
    sha256Checksum: sha256(V305_ADDITIVE_DDL_SQL),
    recoveryHint: 'Confirm idx_v305_ptx_provider_ref exists and FORCE RLS count equals 81.',
  },
  {
    order: 8,
    version: V306_RELATIONAL_VERSION,
    description: 'V30.6 domain repositories (alumni, procurement, service desk, partnerships, market listings, facilities/assets, governance, network, integrations, academic extensions, sponsorship) + migration checksum ledger',
    sha256Checksum: sha256(V306_ADDITIVE_DDL_SQL),
    recoveryHint: 'Confirm 98 base tables / 92 FORCE RLS tables and zero checksum mismatches in ss_v306_migration_checksums.',
  },
];

export async function runV306Migrations(exec: SqlExecutor): Promise<{
  version: string;
  lockAcquired: boolean;
  lockMode: 'ADVISORY_LOCK' | 'SINGLE_CONNECTION_FALLBACK';
  v306TablesAdded: number;
  totalExpectedTables: number;
  totalExpectedForceRls: number;
  checksumMismatches: Array<{ version: string; expected: string; actual: string }>;
  appliedVersions: string[];
}> {
  let lockAcquired = false;
  let lockMode: 'ADVISORY_LOCK' | 'SINGLE_CONNECTION_FALLBACK' = 'SINGLE_CONNECTION_FALLBACK';
  try {
    const lockRes = await exec.query<{ locked: boolean }>(
      `SELECT pg_try_advisory_lock($1) AS locked`,
      [V306_MIGRATION_LOCK_KEY]
    );
    lockMode = 'ADVISORY_LOCK';
    lockAcquired = Boolean(lockRes.rows?.[0]?.locked);
    if (!lockAcquired) {
      const err: any = new Error('Another migration runner currently holds the PostgreSQL advisory lock.');
      err.code = 'MIGRATION_LOCK_BUSY';
      throw err;
    }
  } catch (err: any) {
    if (err?.code === 'MIGRATION_LOCK_BUSY') throw err;
    // Embedded/single-connection engines may not implement pg_try_advisory_lock
    lockMode = 'SINGLE_CONNECTION_FALLBACK';
    lockAcquired = true;
  }

  try {
    await initializeV305RelationalSchema(exec);
    await exec.query('BEGIN');
    try {
      await exec.query(V306_ADDITIVE_DDL_SQL);
      await exec.query(buildRlsPoliciesSql([...V306_TENANT_SCOPED_TABLES]));

      const existingChecksums = await exec.query<{ version: string; sha256_checksum: string }>(
        `SELECT version, sha256_checksum FROM ss_v306_migration_checksums`
      );
      const existingMap = new Map(existingChecksums.rows.map((r) => [r.version, r.sha256_checksum]));
      const checksumMismatches: Array<{ version: string; expected: string; actual: string }> = [];

      for (const entry of AUTHORITATIVE_MIGRATION_REGISTRY) {
        const stored = existingMap.get(entry.version);
        if (stored && stored !== entry.sha256Checksum) {
          checksumMismatches.push({
            version: entry.version,
            expected: entry.sha256Checksum,
            actual: stored,
          });
          continue;
        }
        if (!stored) {
          await exec.query(
            `INSERT INTO ss_v306_migration_checksums (version, sha256_checksum, description, status, recovery_hint)
             VALUES ($1, $2, $3, 'APPLIED', $4)
             ON CONFLICT (version) DO NOTHING`,
            [entry.version, entry.sha256Checksum, entry.description, entry.recoveryHint]
          );
        }
      }

      if (checksumMismatches.length > 0) {
        await exec.query('ROLLBACK');
        const err: any = new Error(
          `Migration checksum mismatch detected for: ${checksumMismatches.map((m) => m.version).join(', ')}. Refusing to overwrite history.`
        );
        err.code = 'MIGRATION_CHECKSUM_MISMATCH';
        err.mismatches = checksumMismatches;
        throw err;
      }

      await exec.query(
        `INSERT INTO ss_schema_migrations (version, description)
         VALUES ($1, $2)
         ON CONFLICT (version) DO NOTHING`,
        [
          V306_RELATIONAL_VERSION,
          'V30.6 additive domain repositories (11 tenant-scoped FORCE RLS tables) + forward-only checksum ledger',
        ]
      );
      await exec.query('COMMIT');

      const migRows = await exec.query<{ version: string }>(
        `SELECT version FROM ss_schema_migrations ORDER BY version ASC`
      );
      return {
        version: V306_RELATIONAL_VERSION,
        lockAcquired,
        lockMode,
        v306TablesAdded: V306_TENANT_SCOPED_TABLES.length,
        totalExpectedTables: V306_EXPECTED_TABLES,
        totalExpectedForceRls: V306_EXPECTED_FORCE_RLS,
        checksumMismatches: [],
        appliedVersions: migRows.rows.map((r) => r.version),
      };
    } catch (innerErr) {
      try {
        await exec.query('ROLLBACK');
      } catch {
        // already rolled back
      }
      throw innerErr;
    }
  } finally {
    if (lockMode === 'ADVISORY_LOCK' && lockAcquired) {
      try {
        await exec.query(`SELECT pg_advisory_unlock($1)`, [V306_MIGRATION_LOCK_KEY]);
      } catch {
        // ignore unlock errors on closed connection
      }
    }
  }
}

export async function verifyMigrationChecksums(exec: SqlExecutor): Promise<{
  verified: boolean;
  missingVersions: string[];
  mismatches: Array<{ version: string; expected: string; actual: string }>;
}> {
  try {
    const res = await exec.query<{ version: string; sha256_checksum: string }>(
      `SELECT version, sha256_checksum FROM ss_v306_migration_checksums`
    );
    const map = new Map(res.rows.map((r) => [r.version, r.sha256_checksum]));
    const missingVersions: string[] = [];
    const mismatches: Array<{ version: string; expected: string; actual: string }> = [];
    for (const entry of AUTHORITATIVE_MIGRATION_REGISTRY) {
      const actual = map.get(entry.version);
      if (!actual) missingVersions.push(entry.version);
      else if (actual !== entry.sha256Checksum) {
        mismatches.push({ version: entry.version, expected: entry.sha256Checksum, actual });
      }
    }
    return {
      verified: missingVersions.length === 0 && mismatches.length === 0,
      missingVersions,
      mismatches,
    };
  } catch {
    return {
      verified: false,
      missingVersions: AUTHORITATIVE_MIGRATION_REGISTRY.map((e) => e.version),
      mismatches: [],
    };
  }
}
