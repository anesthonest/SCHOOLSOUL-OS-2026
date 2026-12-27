/**
 * SchoolSoul OS — V30.6 Unified Tenant- & Sector-Scoped PostgreSQL Repository Layer
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Extends the existing repository pattern (withTenantContext + parameterized SQL + query timeouts).
 * Introduces zero second repository architectures.
 */

import type { Request, Response, NextFunction } from 'express';
import { type SqlExecutor, withTenantContext, getStorageControlConfig } from './storageEngine';
import { executeWithQueryTimeout } from './postgresState';
import { resolveOperationalPgExecutor } from './operationalAdapter';
import type { CanonicalEducationSector } from '../../services/sectorResolution';

export function safeSector(input?: string | null): CanonicalEducationSector {
  const s = String(input || '').trim().toUpperCase();
  if (s === 'PRIMARY' || s === 'PRIMARY_NURSERY' || s === 'NURSERY') return 'PRIMARY';
  if (s === 'HIGHER_EDUCATION' || s === 'TERTIARY' || s === 'UNIVERSITY' || s === 'TVET') return 'HIGHER_EDUCATION';
  return 'SECONDARY';
}

/**
 * Middleware that guarantees NO unmigrated or JSON-only route silently falls back to JSON
 * when STORAGE_ENGINE=postgres or in production with DATABASE_URL configured.
 */
export function requirePgOrAllowDevJson(routeLabel: string) {
  return (_req: Request, res: Response, next: NextFunction) => {
    const cfg = getStorageControlConfig();
    if (!cfg.failClosedOnPgError) {
      return next();
    }
    try {
      const exec = resolveOperationalPgExecutor();
      if (!exec) {
        return res.status(503).json({
          success: false,
          code: 'POSTGRES_REQUIRED_UNAVAILABLE',
          error: `Route ${routeLabel} requires operational PostgreSQL storage. Silent JSON fallback is disabled.`,
        });
      }
      return next();
    } catch (err: any) {
      return res.status(503).json({
        success: false,
        code: err?.code || 'POSTGRES_REQUIRED_UNAVAILABLE',
        error: err?.message || `PostgreSQL unavailable for ${routeLabel}. Refusing silent JSON fallback.`,
      });
    }
  };
}

export interface GenericDomainRow {
  id: string;
  school_id: string;
  sector: CanonicalEducationSector;
  record_type: string;
  status: string;
  payload: Record<string, any>;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

function makeTypedDomainRepo(tableName: string) {
  const ALLOWED = new Set([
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
  ]);
  if (!ALLOWED.has(tableName)) {
    throw new Error(`Invalid repository table binding: ${tableName}`);
  }

  return {
    tableName,
    async listBySchool(exec: SqlExecutor, schoolId: string, recordType?: string): Promise<any[]> {
      return withTenantContext(exec, schoolId, async (tx) => {
        if (recordType) {
          const res = await executeWithQueryTimeout(
            tx,
            `SELECT * FROM ${tableName} WHERE school_id = $1 AND record_type = $2 ORDER BY created_at DESC LIMIT 500`,
            [schoolId, recordType]
          );
          return res.rows;
        }
        const res = await executeWithQueryTimeout(
          tx,
          `SELECT * FROM ${tableName} WHERE school_id = $1 ORDER BY created_at DESC LIMIT 500`,
          [schoolId]
        );
        return res.rows;
      });
    },
    async findById(exec: SqlExecutor, schoolId: string, id: string): Promise<any | null> {
      return withTenantContext(exec, schoolId, async (tx) => {
        const res = await executeWithQueryTimeout(
          tx,
          `SELECT * FROM ${tableName} WHERE school_id = $1 AND id = $2 LIMIT 1`,
          [schoolId, id]
        );
        return res.rows[0] || null;
      });
    },
    async updateStatus(exec: SqlExecutor, schoolId: string, id: string, status: string, patchPayload?: Record<string, any>): Promise<any | null> {
      return withTenantContext(exec, schoolId, async (tx) => {
        const res = await executeWithQueryTimeout(
          tx,
          `UPDATE ${tableName}
           SET status = $3,
               payload = CASE WHEN $4::jsonb IS NOT NULL THEN payload || $4::jsonb ELSE payload END,
               updated_at = CURRENT_TIMESTAMP
           WHERE school_id = $1 AND id = $2
           RETURNING *`,
          [schoolId, id, status, patchPayload ? JSON.stringify(patchPayload) : null]
        );
        return res.rows[0] || null;
      });
    },
  };
}

export const v306AlumniRepo = {
  ...makeTypedDomainRepo('ss_v306_alumni_profiles'),
  async upsert(
    exec: SqlExecutor,
    input: {
      id: string;
      schoolId: string;
      sector: CanonicalEducationSector;
      recordType: 'PROFILE' | 'SURVEY' | 'EVENT';
      fullName?: string;
      graduationYear?: number | null;
      status?: string;
      payload: Record<string, any>;
      createdBy?: string;
    }
  ) {
    return withTenantContext(exec, input.schoolId, async (tx) => {
      const res = await executeWithQueryTimeout(
        tx,
        `INSERT INTO ss_v306_alumni_profiles (id, school_id, sector, record_type, full_name, graduation_year, status, payload, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
         ON CONFLICT (id) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           graduation_year = EXCLUDED.graduation_year,
           status = EXCLUDED.status,
           payload = EXCLUDED.payload,
           updated_at = CURRENT_TIMESTAMP
         WHERE ss_v306_alumni_profiles.school_id = EXCLUDED.school_id
         RETURNING *`,
        [
          input.id,
          input.schoolId,
          input.sector,
          input.recordType,
          input.fullName || null,
          input.graduationYear ?? null,
          input.status || 'ACTIVE',
          JSON.stringify(input.payload || {}),
          input.createdBy || null,
        ]
      );
      return res.rows[0] || null;
    });
  },
};

export const v306ProcurementRepo = {
  ...makeTypedDomainRepo('ss_v306_procurement_records'),
  async upsert(
    exec: SqlExecutor,
    input: {
      id: string;
      schoolId: string;
      sector: CanonicalEducationSector;
      recordType: 'SUPPLIER' | 'REQUEST' | 'PURCHASE_ORDER' | 'GOODS_RECEIPT';
      refCode?: string;
      amountUgx?: number;
      status?: string;
      payload: Record<string, any>;
      createdBy?: string;
    }
  ) {
    return withTenantContext(exec, input.schoolId, async (tx) => {
      const res = await executeWithQueryTimeout(
        tx,
        `INSERT INTO ss_v306_procurement_records (id, school_id, sector, record_type, ref_code, amount_ugx, status, payload, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
         ON CONFLICT (id) DO UPDATE SET
           ref_code = EXCLUDED.ref_code,
           amount_ugx = EXCLUDED.amount_ugx,
           status = EXCLUDED.status,
           payload = EXCLUDED.payload,
           updated_at = CURRENT_TIMESTAMP
         WHERE ss_v306_procurement_records.school_id = EXCLUDED.school_id
         RETURNING *`,
        [
          input.id,
          input.schoolId,
          input.sector,
          input.recordType,
          input.refCode || null,
          Math.max(0, Number(input.amountUgx || 0)),
          input.status || 'OPEN',
          JSON.stringify(input.payload || {}),
          input.createdBy || null,
        ]
      );
      return res.rows[0] || null;
    });
  },
};

export const v306ServiceDeskRepo = {
  ...makeTypedDomainRepo('ss_v306_service_tickets'),
  async listBySchool(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await executeWithQueryTimeout(
        tx,
        `SELECT * FROM ss_v306_service_tickets WHERE school_id = $1 ORDER BY created_at DESC LIMIT 500`,
        [schoolId]
      );
      return res.rows;
    });
  },
  async createTicket(
    exec: SqlExecutor,
    input: {
      id: string;
      schoolId: string;
      sector: CanonicalEducationSector;
      ticketNumber?: string;
      category?: string;
      priority?: string;
      status?: string;
      assignedTo?: string;
      subject: string;
      payload: Record<string, any>;
      createdBy?: string;
    }
  ) {
    return withTenantContext(exec, input.schoolId, async (tx) => {
      const res = await executeWithQueryTimeout(
        tx,
        `INSERT INTO ss_v306_service_tickets (id, school_id, sector, ticket_number, category, priority, status, assigned_to, subject, payload, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)
         RETURNING *`,
        [
          input.id,
          input.schoolId,
          input.sector,
          input.ticketNumber || null,
          input.category || 'GENERAL',
          input.priority || 'MEDIUM',
          input.status || 'OPEN',
          input.assignedTo || null,
          input.subject,
          JSON.stringify(input.payload || {}),
          input.createdBy || null,
        ]
      );
      return res.rows[0] || null;
    });
  },
};

export const v306PartnershipsRepo = {
  ...makeTypedDomainRepo('ss_v306_partnerships'),
  async upsert(
    exec: SqlExecutor,
    input: {
      id: string;
      schoolId: string;
      sector: CanonicalEducationSector;
      recordType: 'PARTNERSHIP' | 'PLACEMENT' | 'SPONSOR_COMMITMENT';
      partnerName: string;
      status?: string;
      payload: Record<string, any>;
      createdBy?: string;
    }
  ) {
    return withTenantContext(exec, input.schoolId, async (tx) => {
      const res = await executeWithQueryTimeout(
        tx,
        `INSERT INTO ss_v306_partnerships (id, school_id, sector, record_type, partner_name, status, payload, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
         ON CONFLICT (id) DO UPDATE SET
           partner_name = EXCLUDED.partner_name,
           status = EXCLUDED.status,
           payload = EXCLUDED.payload,
           updated_at = CURRENT_TIMESTAMP
         WHERE ss_v306_partnerships.school_id = EXCLUDED.school_id
         RETURNING *`,
        [
          input.id,
          input.schoolId,
          input.sector,
          input.recordType,
          input.partnerName,
          input.status || 'ACTIVE',
          JSON.stringify(input.payload || {}),
          input.createdBy || null,
        ]
      );
      return res.rows[0] || null;
    });
  },
};

export const v306MarketListingsRepo = {
  ...makeTypedDomainRepo('ss_v306_market_listings'),
  async listActive(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await executeWithQueryTimeout(
        tx,
        `SELECT * FROM ss_v306_market_listings WHERE school_id = $1 ORDER BY created_at DESC LIMIT 500`,
        [schoolId]
      );
      return res.rows;
    });
  },
  async upsert(
    exec: SqlExecutor,
    input: {
      id: string;
      schoolId: string;
      sector: CanonicalEducationSector;
      title: string;
      category?: string;
      priceUgx: number;
      stockQuantity: number;
      status?: string;
      sellerUserId?: string;
      payload: Record<string, any>;
    }
  ) {
    return withTenantContext(exec, input.schoolId, async (tx) => {
      const res = await executeWithQueryTimeout(
        tx,
        `INSERT INTO ss_v306_market_listings (id, school_id, sector, title, category, price_ugx, stock_quantity, status, seller_user_id, payload)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           category = EXCLUDED.category,
           price_ugx = EXCLUDED.price_ugx,
           stock_quantity = EXCLUDED.stock_quantity,
           status = EXCLUDED.status,
           payload = EXCLUDED.payload,
           updated_at = CURRENT_TIMESTAMP
         WHERE ss_v306_market_listings.school_id = EXCLUDED.school_id
         RETURNING *`,
        [
          input.id,
          input.schoolId,
          input.sector,
          input.title,
          input.category || 'GENERAL',
          Math.max(0, Number(input.priceUgx || 0)),
          Math.max(0, Math.floor(Number(input.stockQuantity || 0))),
          input.status || 'ACTIVE',
          input.sellerUserId || null,
          JSON.stringify(input.payload || {}),
        ]
      );
      return res.rows[0] || null;
    });
  },
};

export const v306FacilitiesAssetsRepo = {
  ...makeTypedDomainRepo('ss_v306_facilities_assets'),
  async upsert(
    exec: SqlExecutor,
    input: {
      id: string;
      schoolId: string;
      sector: CanonicalEducationSector;
      recordType: 'FACILITY' | 'MAINTENANCE' | 'ASSET' | 'INVENTORY' | 'BOOKING';
      name: string;
      refCode?: string;
      status?: string;
      payload: Record<string, any>;
      createdBy?: string;
    }
  ) {
    return withTenantContext(exec, input.schoolId, async (tx) => {
      const res = await executeWithQueryTimeout(
        tx,
        `INSERT INTO ss_v306_facilities_assets (id, school_id, sector, record_type, name, ref_code, status, payload, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           ref_code = EXCLUDED.ref_code,
           status = EXCLUDED.status,
           payload = EXCLUDED.payload,
           updated_at = CURRENT_TIMESTAMP
         WHERE ss_v306_facilities_assets.school_id = EXCLUDED.school_id
         RETURNING *`,
        [
          input.id,
          input.schoolId,
          input.sector,
          input.recordType,
          input.name,
          input.refCode || null,
          input.status || 'ACTIVE',
          JSON.stringify(input.payload || {}),
          input.createdBy || null,
        ]
      );
      return res.rows[0] || null;
    });
  },
};

export const v306GovernanceRepo = {
  ...makeTypedDomainRepo('ss_v306_governance_records'),
  async upsert(
    exec: SqlExecutor,
    input: {
      id: string;
      schoolId: string;
      sector: CanonicalEducationSector;
      recordType: 'GOVERNANCE' | 'RISK' | 'FEEDBACK' | 'KNOWLEDGE_DOC' | 'POLICY';
      title: string;
      status?: string;
      payload: Record<string, any>;
      createdBy?: string;
    }
  ) {
    return withTenantContext(exec, input.schoolId, async (tx) => {
      const res = await executeWithQueryTimeout(
        tx,
        `INSERT INTO ss_v306_governance_records (id, school_id, sector, record_type, title, status, payload, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           status = EXCLUDED.status,
           payload = EXCLUDED.payload,
           updated_at = CURRENT_TIMESTAMP
         WHERE ss_v306_governance_records.school_id = EXCLUDED.school_id
         RETURNING *`,
        [
          input.id,
          input.schoolId,
          input.sector,
          input.recordType,
          input.title,
          input.status || 'ACTIVE',
          JSON.stringify(input.payload || {}),
          input.createdBy || null,
        ]
      );
      return res.rows[0] || null;
    });
  },
};

export const v306NetworkRepo = {
  ...makeTypedDomainRepo('ss_v306_network_records'),
  async upsert(
    exec: SqlExecutor,
    input: {
      id: string;
      schoolId: string;
      sector: CanonicalEducationSector;
      recordType: string;
      refCode?: string;
      status?: string;
      payload: Record<string, any>;
      createdBy?: string;
    }
  ) {
    return withTenantContext(exec, input.schoolId, async (tx) => {
      const res = await executeWithQueryTimeout(
        tx,
        `INSERT INTO ss_v306_network_records (id, school_id, sector, record_type, ref_code, status, payload, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
         ON CONFLICT (id) DO UPDATE SET
           ref_code = EXCLUDED.ref_code,
           status = EXCLUDED.status,
           payload = EXCLUDED.payload,
           updated_at = CURRENT_TIMESTAMP
         WHERE ss_v306_network_records.school_id = EXCLUDED.school_id
         RETURNING *`,
        [
          input.id,
          input.schoolId,
          input.sector,
          input.recordType,
          input.refCode || null,
          input.status || 'ACTIVE',
          JSON.stringify(input.payload || {}),
          input.createdBy || null,
        ]
      );
      return res.rows[0] || null;
    });
  },
};

export const v306IntegrationRepo = {
  ...makeTypedDomainRepo('ss_v306_integration_configs'),
  async upsert(
    exec: SqlExecutor,
    input: {
      id: string;
      schoolId: string;
      sector: CanonicalEducationSector;
      recordType: 'API_KEY_META' | 'WEBHOOK' | 'INTEGRATION' | 'IMPORT_JOB' | 'SETUP_PROGRESS';
      name: string;
      status?: string;
      payload: Record<string, any>;
      createdBy?: string;
    }
  ) {
    return withTenantContext(exec, input.schoolId, async (tx) => {
      const res = await executeWithQueryTimeout(
        tx,
        `INSERT INTO ss_v306_integration_configs (id, school_id, sector, record_type, name, status, payload, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           status = EXCLUDED.status,
           payload = EXCLUDED.payload,
           updated_at = CURRENT_TIMESTAMP
         WHERE ss_v306_integration_configs.school_id = EXCLUDED.school_id
         RETURNING *`,
        [
          input.id,
          input.schoolId,
          input.sector,
          input.recordType,
          input.name,
          input.status || 'ACTIVE',
          JSON.stringify(input.payload || {}),
          input.createdBy || null,
        ]
      );
      return res.rows[0] || null;
    });
  },
};

export const v306AcademicExtRepo = {
  ...makeTypedDomainRepo('ss_v306_academic_extensions'),
  async upsert(
    exec: SqlExecutor,
    input: {
      id: string;
      schoolId: string;
      sector: CanonicalEducationSector;
      recordType: string;
      refCode?: string;
      status?: string;
      payload: Record<string, any>;
      createdBy?: string;
    }
  ) {
    return withTenantContext(exec, input.schoolId, async (tx) => {
      const res = await executeWithQueryTimeout(
        tx,
        `INSERT INTO ss_v306_academic_extensions (id, school_id, sector, record_type, ref_code, status, payload, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
         ON CONFLICT (id) DO UPDATE SET
           ref_code = EXCLUDED.ref_code,
           status = EXCLUDED.status,
           payload = EXCLUDED.payload,
           updated_at = CURRENT_TIMESTAMP
         WHERE ss_v306_academic_extensions.school_id = EXCLUDED.school_id
         RETURNING *`,
        [
          input.id,
          input.schoolId,
          input.sector,
          input.recordType,
          input.refCode || null,
          input.status || 'ACTIVE',
          JSON.stringify(input.payload || {}),
          input.createdBy || null,
        ]
      );
      return res.rows[0] || null;
    });
  },
};

export const v306SponsorshipRepo = {
  ...makeTypedDomainRepo('ss_v306_sponsorship_records'),
  async upsert(
    exec: SqlExecutor,
    input: {
      id: string;
      schoolId: string;
      sector: CanonicalEducationSector;
      recordType: string;
      status?: string;
      payload: Record<string, any>;
      createdBy?: string;
    }
  ) {
    return withTenantContext(exec, input.schoolId, async (tx) => {
      const res = await executeWithQueryTimeout(
        tx,
        `INSERT INTO ss_v306_sponsorship_records (id, school_id, sector, record_type, status, payload, created_by)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
         ON CONFLICT (id) DO UPDATE SET
           status = EXCLUDED.status,
           payload = EXCLUDED.payload,
           updated_at = CURRENT_TIMESTAMP
         WHERE ss_v306_sponsorship_records.school_id = EXCLUDED.school_id
         RETURNING *`,
        [
          input.id,
          input.schoolId,
          input.sector,
          input.recordType,
          input.status || 'ACTIVE',
          JSON.stringify(input.payload || {}),
          input.createdBy || null,
        ]
      );
      return res.rows[0] || null;
    });
  },
};

/**
 * Bridge queries against existing V22-V30.5 relational tables.
 */
export const v306CoreBridgeRepo = {
  async getFinanceSummary(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const accounts = await executeWithQueryTimeout<{ count: number }>(
        tx,
        `SELECT COUNT(*)::int AS count FROM ss_student_fee_accounts WHERE school_id = $1`,
        [schoolId]
      );
      const invoices = await executeWithQueryTimeout<{ count: number }>(
        tx,
        `SELECT COUNT(*)::int AS count FROM ss_invoices WHERE school_id = $1`,
        [schoolId]
      );
      const payments = await executeWithQueryTimeout<{ count: number }>(
        tx,
        `SELECT COUNT(*)::int AS count FROM ss_payment_records WHERE school_id = $1`,
        [schoolId]
      );
      const providerTxs = await executeWithQueryTimeout<{ count: number }>(
        tx,
        `SELECT COUNT(*)::int AS count FROM ss_provider_transactions WHERE school_id = $1`,
        [schoolId]
      );
      return {
        feeAccountsCount: Number(accounts.rows[0]?.count || 0),
        invoicesCount: Number(invoices.rows[0]?.count || 0),
        paymentsCount: Number(payments.rows[0]?.count || 0),
        providerTransactionsCount: Number(providerTxs.rows[0]?.count || 0),
      };
    });
  },

  async listHigherEdCatalog(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const [faculties, departments, programmes, courses] = await Promise.all([
        executeWithQueryTimeout(tx, `SELECT * FROM ss_faculties WHERE school_id = $1 ORDER BY created_at DESC LIMIT 200`, [schoolId]),
        executeWithQueryTimeout(tx, `SELECT * FROM ss_departments WHERE school_id = $1 ORDER BY created_at DESC LIMIT 200`, [schoolId]),
        executeWithQueryTimeout(tx, `SELECT * FROM ss_programmes WHERE school_id = $1 ORDER BY created_at DESC LIMIT 200`, [schoolId]),
        executeWithQueryTimeout(tx, `SELECT * FROM ss_courses WHERE school_id = $1 ORDER BY created_at DESC LIMIT 200`, [schoolId]),
      ]);
      return {
        faculties: faculties.rows,
        departments: departments.rows,
        programmes: programmes.rows,
        courses: courses.rows,
      };
    });
  },

  async listTranscripts(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await executeWithQueryTimeout(
        tx,
        `SELECT * FROM ss_transcripts WHERE school_id = $1 ORDER BY created_at DESC LIMIT 200`,
        [schoolId]
      );
      return res.rows;
    });
  },

  async listBackups(exec: SqlExecutor) {
    const res = await executeWithQueryTimeout(
      exec,
      `SELECT id, backup_location, sha256_checksum, encrypted, status, table_counts, created_at FROM ss_storage_backups ORDER BY created_at DESC LIMIT 100`
    );
    return res.rows;
  },

  async listSyncOperations(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await executeWithQueryTimeout(
        tx,
        `SELECT * FROM ss_sync_operations WHERE school_id = $1 ORDER BY created_at DESC LIMIT 200`,
        [schoolId]
      );
      return res.rows;
    });
  },

  async listAuditEvents(exec: SqlExecutor, schoolId: string, limit = 100) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
      const res = await executeWithQueryTimeout(
        tx,
        `SELECT * FROM ss_audit_events WHERE school_id = $1 ORDER BY created_at DESC LIMIT $2`,
        [schoolId, safeLimit]
      );
      return res.rows;
    });
  },

  async getOperationalReportsSummary(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const [students, staff, attendance, marks, reports, payments] = await Promise.all([
        executeWithQueryTimeout<{ count: number }>(tx, `SELECT COUNT(*)::int AS count FROM ss_students WHERE school_id = $1`, [schoolId]),
        executeWithQueryTimeout<{ count: number }>(tx, `SELECT COUNT(*)::int AS count FROM ss_staff WHERE school_id = $1`, [schoolId]),
        executeWithQueryTimeout<{ count: number }>(tx, `SELECT COUNT(*)::int AS count FROM ss_student_attendance WHERE school_id = $1`, [schoolId]),
        executeWithQueryTimeout<{ count: number }>(tx, `SELECT COUNT(*)::int AS count FROM ss_student_marks WHERE school_id = $1`, [schoolId]),
        executeWithQueryTimeout<{ count: number }>(tx, `SELECT COUNT(*)::int AS count FROM ss_report_cards WHERE school_id = $1`, [schoolId]),
        executeWithQueryTimeout<{ count: number }>(tx, `SELECT COUNT(*)::int AS count FROM ss_payment_records WHERE school_id = $1`, [schoolId]),
      ]);
      return {
        students: Number(students.rows[0]?.count || 0),
        staff: Number(staff.rows[0]?.count || 0),
        attendanceRecords: Number(attendance.rows[0]?.count || 0),
        studentMarks: Number(marks.rows[0]?.count || 0),
        reportCards: Number(reports.rows[0]?.count || 0),
        paymentRecords: Number(payments.rows[0]?.count || 0),
      };
    });
  },
};

export const V306_ALL_REPOSITORIES = [
  'v306AlumniRepo',
  'v306ProcurementRepo',
  'v306ServiceDeskRepo',
  'v306PartnershipsRepo',
  'v306MarketListingsRepo',
  'v306FacilitiesAssetsRepo',
  'v306GovernanceRepo',
  'v306NetworkRepo',
  'v306IntegrationRepo',
  'v306AcademicExtRepo',
  'v306SponsorshipRepo',
  'v306CoreBridgeRepo',
] as const;
