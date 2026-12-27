/**
 * SchoolSoul OS — V30.5 Tenant- & Sector-Scoped PostgreSQL Repositories
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Strictly parameterized SQL executed via withTenantContext() so PostgreSQL
 * FORCE ROW LEVEL SECURITY isolates every tenant deterministically.
 */

import { type SqlExecutor, withTenantContext } from './storageEngine';
import type { CanonicalEducationSector } from '../../services/sectorResolution';

export const v305StaffRepo = {
  async listBySchool(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT id, school_id, full_name, staff_number, department, designation, staff_category, status, created_at
         FROM ss_staff
         WHERE school_id = $1
         ORDER BY created_at DESC`,
        [schoolId]
      );
      return res.rows;
    });
  },
};

export const v305QrRepo = {
  async createInvitation(
    exec: SqlExecutor,
    input: {
      id: string;
      schoolId: string;
      sector: CanonicalEducationSector;
      tokenHash: string;
      allowedRoles: string[];
      expiresAt: string;
      createdBy?: string;
    }
  ) {
    return withTenantContext(exec, input.schoolId, async (tx) => {
      const res = await tx.query(
        `INSERT INTO ss_v305_qr_invitations
         (id, school_id, sector, token_hash, allowed_roles, expires_at, created_by)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::timestamptz, $7)
         RETURNING id, school_id, sector, allowed_roles, expires_at, revoked, created_at`,
        [
          input.id,
          input.schoolId,
          input.sector,
          input.tokenHash,
          JSON.stringify(input.allowedRoles || []),
          input.expiresAt,
          input.createdBy || null,
        ]
      );
      return res.rows[0];
    });
  },

  async findActiveByTokenHash(exec: SqlExecutor, schoolId: string, tokenHash: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT id, school_id, sector, allowed_roles, expires_at, revoked
         FROM ss_v305_qr_invitations
         WHERE school_id = $1 AND token_hash = $2 AND revoked = FALSE AND expires_at > NOW()`,
        [schoolId, tokenHash]
      );
      return res.rows[0] || null;
    });
  },

  async revokeInvitation(exec: SqlExecutor, schoolId: string, id: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `UPDATE ss_v305_qr_invitations SET revoked = TRUE WHERE school_id = $1 AND id = $2 RETURNING id, revoked`,
        [schoolId, id]
      );
      return res.rows[0] || null;
    });
  },
};

export const v305CommunityRepo = {
  async createGroup(
    exec: SqlExecutor,
    input: {
      id: string;
      schoolId: string;
      sector: CanonicalEducationSector;
      name: string;
      groupType?: string;
      visibility?: string;
      createdBy?: string;
      metadata?: Record<string, any>;
    }
  ) {
    return withTenantContext(exec, input.schoolId, async (tx) => {
      const res = await tx.query(
        `INSERT INTO ss_v305_community_groups
         (id, school_id, sector, name, group_type, visibility, created_by, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
         RETURNING id, school_id, sector, name, group_type, visibility, status, created_at`,
        [
          input.id,
          input.schoolId,
          input.sector,
          input.name,
          input.groupType || 'ANNOUNCEMENT',
          input.visibility || 'SCHOOL',
          input.createdBy || null,
          JSON.stringify(input.metadata || {}),
        ]
      );
      return res.rows[0];
    });
  },

  async listGroups(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT id, school_id, sector, name, group_type, visibility, status, created_at
         FROM ss_v305_community_groups
         WHERE school_id = $1
         ORDER BY created_at DESC`,
        [schoolId]
      );
      return res.rows;
    });
  },

  async postMessageIdempotent(
    exec: SqlExecutor,
    input: {
      id: string;
      schoolId: string;
      groupId: string;
      clientMessageId: string;
      senderId: string;
      senderRole: string;
      body: string;
      isAnnouncement?: boolean;
    }
  ) {
    return withTenantContext(exec, input.schoolId, async (tx) => {
      const res = await tx.query(
        `INSERT INTO ss_v305_community_messages
         (id, school_id, group_id, client_message_id, sender_id, sender_role, body, is_announcement)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (school_id, client_message_id) DO NOTHING
         RETURNING id, school_id, group_id, client_message_id, sender_id, sender_role, body, is_announcement, created_at`,
        [
          input.id,
          input.schoolId,
          input.groupId,
          input.clientMessageId,
          input.senderId,
          input.senderRole,
          input.body,
          Boolean(input.isAnnouncement),
        ]
      );
      return { inserted: res.rows.length > 0, row: res.rows[0] || null };
    });
  },
};

export const v305MarketRepo = {
  async createCoupon(
    exec: SqlExecutor,
    input: {
      id: string;
      schoolId: string;
      sector: CanonicalEducationSector;
      code: string;
      discountPercent: number;
      categoryScope?: string;
      usageLimit?: number;
      createdBy?: string;
    }
  ) {
    return withTenantContext(exec, input.schoolId, async (tx) => {
      const res = await tx.query(
        `INSERT INTO ss_v305_market_coupons
         (id, school_id, sector, code, discount_percent, category_scope, usage_limit, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, school_id, sector, code, discount_percent, usage_limit, used_count, is_active`,
        [
          input.id,
          input.schoolId,
          input.sector,
          input.code.toUpperCase(),
          input.discountPercent,
          input.categoryScope || null,
          input.usageLimit || 100,
          input.createdBy || null,
        ]
      );
      return res.rows[0];
    });
  },

  async createOrder(
    exec: SqlExecutor,
    input: {
      id: string;
      schoolId: string;
      sector: CanonicalEducationSector;
      orderNumber: string;
      buyerUserId: string;
      subtotalUgx: number;
      discountUgx: number;
      platformFeeUgx: number;
      totalUgx: number;
      couponCode?: string;
    }
  ) {
    return withTenantContext(exec, input.schoolId, async (tx) => {
      const res = await tx.query(
        `INSERT INTO ss_v305_market_orders
         (id, school_id, sector, order_number, buyer_user_id, subtotal_ugx, discount_ugx, platform_fee_ugx, total_ugx, payment_status, coupon_code)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'PENDING_VERIFICATION', $10)
         RETURNING id, school_id, sector, order_number, total_ugx, payment_status`,
        [
          input.id,
          input.schoolId,
          input.sector,
          input.orderNumber,
          input.buyerUserId,
          input.subtotalUgx,
          input.discountUgx,
          input.platformFeeUgx,
          input.totalUgx,
          input.couponCode || null,
        ]
      );
      return res.rows[0];
    });
  },

  async listOrders(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT id, school_id, sector, order_number, buyer_user_id, subtotal_ugx, discount_ugx, total_ugx, payment_status, created_at
         FROM ss_v305_market_orders
         WHERE school_id = $1
         ORDER BY created_at DESC`,
        [schoolId]
      );
      return res.rows;
    });
  },
};

export const v305ProviderTxRepo = {
  async recordIfAbsent(
    exec: SqlExecutor,
    input: {
      id: string;
      schoolId: string;
      provider: string;
      externalRef: string;
      category?: 'SAAS_SUBSCRIPTION' | 'PROVIDER_SETTLEMENT' | 'RECONCILIATION';
      amount: number;
      currency: string;
      status: string;
    }
  ) {
    return withTenantContext(exec, input.schoolId, async (tx) => {
      const res = await tx.query(
        `INSERT INTO ss_provider_transactions
         (id, school_id, category, provider, external_ref, amount, currency_code, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (provider, external_ref) WHERE external_ref IS NOT NULL DO NOTHING
         RETURNING id, school_id, category, provider, external_ref, currency_code, status`,
        [
          input.id,
          input.schoolId,
          input.category || 'PROVIDER_SETTLEMENT',
          input.provider,
          input.externalRef,
          input.amount,
          input.currency,
          input.status,
        ]
      );
      return { inserted: res.rows.length > 0, row: res.rows[0] || null };
    });
  },
};
