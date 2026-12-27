/**
 * SchoolSoul OS — V30.5 Forward-Only Schema Version Resolver & Additive Relational DDL
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Adds 5 tenant-scoped FORCE RLS tables covering remaining JSON-only operational gaps:
 *   - ss_v305_qr_invitations
 *   - ss_v305_community_groups
 *   - ss_v305_community_messages
 *   - ss_v305_market_coupons
 *   - ss_v305_market_orders
 *
 * Resolves the legacy schemaVersion: '2026.9.0' compatibility marker honestly without
 * overwriting or downgrading migration history.
 */

import { buildRlsPoliciesSql } from './schema.sql';
import { initializeV27RelationalSchema } from './operationalAdapter';
import type { SqlExecutor } from './storageEngine';
import { V305_RELATIONAL_VERSION } from './postgresState';

export const V305_TENANT_SCOPED_TABLES = [
  'ss_v305_qr_invitations',
  'ss_v305_community_groups',
  'ss_v305_community_messages',
  'ss_v305_market_coupons',
  'ss_v305_market_orders',
] as const;

export const V305_ADDITIVE_DDL_SQL = `
CREATE TABLE IF NOT EXISTS ss_v305_qr_invitations (
  id VARCHAR(128) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  allowed_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_by VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_v305_qr_inv_school ON ss_v305_qr_invitations(school_id, sector);

CREATE TABLE IF NOT EXISTS ss_v305_community_groups (
  id VARCHAR(128) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  name VARCHAR(255) NOT NULL,
  group_type VARCHAR(64) NOT NULL DEFAULT 'ANNOUNCEMENT',
  visibility VARCHAR(32) NOT NULL DEFAULT 'SCHOOL',
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_v305_comm_grp_school ON ss_v305_community_groups(school_id, sector);

CREATE TABLE IF NOT EXISTS ss_v305_community_messages (
  id VARCHAR(128) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  group_id VARCHAR(128) NOT NULL REFERENCES ss_v305_community_groups(id) ON DELETE CASCADE,
  client_message_id VARCHAR(128),
  sender_id VARCHAR(128) NOT NULL,
  sender_role VARCHAR(64) NOT NULL,
  body TEXT NOT NULL,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  is_announcement BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (school_id, client_message_id)
);
CREATE INDEX IF NOT EXISTS idx_v305_comm_msg_group ON ss_v305_community_messages(school_id, group_id);

CREATE TABLE IF NOT EXISTS ss_v305_market_coupons (
  id VARCHAR(128) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  code VARCHAR(64) NOT NULL,
  discount_percent NUMERIC(5,2) NOT NULL CHECK (discount_percent > 0 AND discount_percent <= 90),
  category_scope VARCHAR(64),
  usage_limit INTEGER NOT NULL DEFAULT 100 CHECK (usage_limit >= 1),
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  valid_from TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (school_id, code)
);
CREATE INDEX IF NOT EXISTS idx_v305_mkt_cpn_school ON ss_v305_market_coupons(school_id, sector);

CREATE TABLE IF NOT EXISTS ss_v305_market_orders (
  id VARCHAR(128) PRIMARY KEY,
  school_id VARCHAR(128) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  order_number VARCHAR(64) NOT NULL UNIQUE,
  buyer_user_id VARCHAR(128) NOT NULL,
  subtotal_ugx NUMERIC(14,2) NOT NULL CHECK (subtotal_ugx >= 0),
  discount_ugx NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (discount_ugx >= 0),
  platform_fee_ugx NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (platform_fee_ugx >= 0),
  total_ugx NUMERIC(14,2) NOT NULL CHECK (total_ugx >= 0),
  payment_status VARCHAR(40) NOT NULL DEFAULT 'PENDING_VERIFICATION',
  coupon_code VARCHAR(64),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_v305_mkt_ord_school ON ss_v305_market_orders(school_id, sector, payment_status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_v305_ptx_provider_ref ON ss_provider_transactions(provider, external_ref) WHERE external_ref IS NOT NULL;
`;

export async function initializeV305RelationalSchema(exec: SqlExecutor): Promise<{
  version: string;
  v305TablesAdded: number;
  totalExpectedTables: number;
  totalExpectedForceRls: number;
}> {
  await initializeV27RelationalSchema(exec);
  await exec.query('BEGIN');
  try {
    await exec.query(V305_ADDITIVE_DDL_SQL);
    await exec.query(buildRlsPoliciesSql([...V305_TENANT_SCOPED_TABLES]));
    await exec.query(
      `INSERT INTO ss_schema_migrations (version, description)
       VALUES ($1, $2)
       ON CONFLICT (version) DO NOTHING`,
      [
        V305_RELATIONAL_VERSION,
        'V30.5 additive tenant/sector-locked FORCE RLS tables for QR invitations, community groups/messages, market coupons, and market orders',
      ]
    );
    await exec.query('COMMIT');
  } catch (err) {
    await exec.query('ROLLBACK');
    throw err;
  }
  return {
    version: V305_RELATIONAL_VERSION,
    v305TablesAdded: V305_TENANT_SCOPED_TABLES.length,
    totalExpectedTables: 86,
    totalExpectedForceRls: 81,
  };
}

/**
 * Forward-only JSON schema-version resolver explaining legacy '2026.9.0' marker accurately.
 * Never mutates or overwrites migration history.
 */
export function resolveEffectiveSchemaVersion(db: Record<string, any>) {
  const versionKeys = Object.keys(db || {})
    .filter((k) => /^v\d+(_\d+)?SchemaVersion$/.test(k) && typeof db[k] === 'string')
    .sort((a, b) => {
      const parseNum = (s: string) => {
        const m = s.match(/^v(\d+)(?:_(\d+))?SchemaVersion$/);
        return m ? Number(m[1]) * 100 + Number(m[2] || 0) : 0;
      };
      return parseNum(a) - parseNum(b);
    });

  const additiveChain = versionKeys.map((k) => ({ key: k, version: String(db[k]) }));
  const latestAdditive = additiveChain.length > 0 ? additiveChain[additiveChain.length - 1] : null;
  const legacyMarker = typeof db?.schemaVersion === 'string' ? db.schemaVersion : 'unset';

  return {
    legacyCompatibilityMarker: legacyMarker,
    legacyMarkerReason:
      legacyMarker === '2026.9.0'
        ? 'Intentional V9.0 base compatibility marker retained by server/db/migrations.ts (CURRENT_SCHEMA_VERSION) so V9–V27 migration checks remain green. Not corruption or a downgrade.'
        : 'Base schema marker read from operational JSON store.',
    effectiveReleaseSchemaVersion: latestAdditive?.version || legacyMarker,
    latestAdditiveField: latestAdditive?.key || null,
    targetRelationalSchemaVersion: V305_RELATIONAL_VERSION,
    additiveVersionChainCount: additiveChain.length,
    additiveVersionChain: additiveChain,
  };
}
