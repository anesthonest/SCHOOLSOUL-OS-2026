/**
 * SchoolSoul OS — V31.0 Unified PostgreSQL Route Migration Helper
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Strictly reuses the existing V30.6 tenant- and sector-scoped repository layer
 * (`v306Repositories.ts` + `withTenantContext` + `ss_audit_events`).
 * Introduces ZERO competing repository architectures.
 */

import crypto from 'crypto';
import type { Router, Response } from 'express';
import {
  requireAuth,
  requireRoles,
  resolveTenantSchoolId,
  type AuthenticatedRequest,
} from '../../middleware/authMiddleware';
import { readServerDB } from '../store';
import { resolveOperationalPgExecutor } from './operationalAdapter';
import { withTenantContext, type SqlExecutor } from './storageEngine';
import { executeWithQueryTimeout } from './postgresState';
import { safeSector, requirePgOrAllowDevJson } from './v306Repositories';
import type { CanonicalEducationSector } from '../../services/sectorResolution';

export const V310_ADMIN_WRITE_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'Deputy Headteacher',
  'Director of Studies (DOS)',
  'Academic Registrar',
  'Vice Chancellor',
  'Dean',
  'Bursar',
  'Accountant',
  'ICT Administrator',
  'Super Administrator',
];

export type V310DomainTable =
  | 'ss_v306_academic_extensions'
  | 'ss_v306_governance_records'
  | 'ss_v306_network_records'
  | 'ss_v306_integration_configs';

const ALLOWED_V310_TABLES = new Set<V310DomainTable>([
  'ss_v306_academic_extensions',
  'ss_v306_governance_records',
  'ss_v306_network_records',
  'ss_v306_integration_configs',
]);

/**
 * Parameterized atomic audit event insert inside an active tenant-scoped transaction.
 */
export async function insertPgAuditEventTx(
  tx: SqlExecutor,
  input: {
    schoolId: string;
    userId?: string | null;
    action: string;
    details: string;
    metadata?: Record<string, any>;
  }
): Promise<string> {
  const id = `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  await executeWithQueryTimeout(
    tx,
    `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      id,
      input.schoolId,
      input.userId || null,
      input.action.slice(0, 128),
      input.details.slice(0, 1000),
      JSON.stringify(input.metadata || {}),
    ]
  );
  return id;
}

/**
 * Transactional tenant- & sector-scoped upsert + audit event on an existing V30.6 table.
 * Automatically rolls back on failure (including injected errors or constraint violations).
 */
export async function upsertV310DomainRecordWithAudit(
  exec: SqlExecutor,
  config: {
    table: V310DomainTable;
    domain: string;
    schoolId: string;
    sector: CanonicalEducationSector;
    recordType: string;
    id: string;
    nameOrTitle?: string;
    refCode?: string | null;
    status?: string;
    payload: Record<string, any>;
    userId?: string | null;
    idempotencyKey?: string | null;
    simulateRollback?: boolean;
  }
) {
  if (!ALLOWED_V310_TABLES.has(config.table)) {
    throw new Error(`Invalid V31.0 table binding: ${config.table}`);
  }

  return withTenantContext(exec, config.schoolId, async (tx) => {
    const useNameCol = config.table === 'ss_v306_integration_configs';
    const useTitleCol = config.table === 'ss_v306_governance_records';

    // Check sector lock consistency when institution row exists
    const inst = await executeWithQueryTimeout<{ operating_sector: string; sector_locked: boolean }>(
      tx,
      `SELECT operating_sector, sector_locked FROM ss_institutions WHERE id = $1 LIMIT 1`,
      [config.schoolId]
    );
    if (inst.rows[0]?.sector_locked) {
      const lockedSector = safeSector(inst.rows[0].operating_sector);
      if (config.sector !== lockedSector) {
        const err: any = new Error(
          `Sector isolation violation: tenant ${config.schoolId} is locked to ${lockedSector}, cannot write ${config.sector}.`
        );
        err.statusCode = 403;
        err.code = 'SECTOR_LOCK_VIOLATION';
        throw err;
      }
    }

    let row: any;
    if (useNameCol) {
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
          config.id,
          config.schoolId,
          config.sector,
          config.recordType,
          String(config.nameOrTitle || config.recordType).slice(0, 200),
          config.status || 'ACTIVE',
          JSON.stringify(config.payload || {}),
          config.userId || null,
        ]
      );
      row = res.rows[0] || null;
    } else if (useTitleCol) {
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
          config.id,
          config.schoolId,
          config.sector,
          config.recordType,
          String(config.nameOrTitle || config.recordType).slice(0, 200),
          config.status || 'ACTIVE',
          JSON.stringify(config.payload || {}),
          config.userId || null,
        ]
      );
      row = res.rows[0] || null;
    } else {
      const res = await executeWithQueryTimeout(
        tx,
        `INSERT INTO ${config.table} (id, school_id, sector, record_type, ref_code, status, payload, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
         ON CONFLICT (id) DO UPDATE SET
           ref_code = EXCLUDED.ref_code,
           status = EXCLUDED.status,
           payload = EXCLUDED.payload,
           updated_at = CURRENT_TIMESTAMP
         WHERE ${config.table}.school_id = EXCLUDED.school_id
         RETURNING *`,
        [
          config.id,
          config.schoolId,
          config.sector,
          config.recordType,
          config.refCode || null,
          config.status || 'ACTIVE',
          JSON.stringify(config.payload || {}),
          config.userId || null,
        ]
      );
      row = res.rows[0] || null;
    }

    if (!row) {
      const err: any = new Error('Cross-tenant write blocked by tenant isolation policy.');
      err.statusCode = 403;
      err.code = 'CROSS_TENANT_FORBIDDEN';
      throw err;
    }

    const auditId = await insertPgAuditEventTx(tx, {
      schoolId: config.schoolId,
      userId: config.userId,
      action: `V310_${config.domain.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_UPSERT`,
      details: `Upserted ${config.recordType} record ${config.id} (${config.sector})`,
      metadata: {
        domain: config.domain,
        recordId: config.id,
        recordType: config.recordType,
        sector: config.sector,
        idempotencyKey: config.idempotencyKey || null,
      },
    });

    if (config.simulateRollback) {
      const err: any = new Error('Simulated transaction failure for rollback verification.');
      err.statusCode = 500;
      err.code = 'TX_ROLLBACK_VERIFIED';
      throw err;
    }

    return { row, auditId };
  });
}

/**
 * Attaches real PostgreSQL-backed, tenant- & sector-isolated, RBAC-protected,
 * transactionally audited `/pg-records` endpoints directly onto an existing Express router.
 */
export function attachV310PgDomainEndpoints(
  router: Router,
  opts: {
    domain: string;
    table: V310DomainTable;
    defaultRecordType: string;
    basePath?: string;
    allowedWriteRoles?: string[];
  }
) {
  const writeRoles = opts.allowedWriteRoles || V310_ADMIN_WRITE_ROLES;
  const endpointPath = opts.basePath || '/pg-records';

  router.get(endpointPath, requireAuth, requirePgOrAllowDevJson(opts.domain), async (req: AuthenticatedRequest, res: Response) => {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const exec = resolveOperationalPgExecutor();
    if (!exec) {
      return res.json({
        success: true,
        domain: opts.domain,
        storage: 'JSON_DEV_STANDBY',
        records: [],
        note: 'PostgreSQL executor not active in this dev session; existing JSON handlers serve records.',
      });
    }
    const recordType = req.query.recordType ? String(req.query.recordType).trim() : undefined;
    try {
      const rows = await withTenantContext(exec, schoolId, async (tx) => {
        if (recordType) {
          const r = await executeWithQueryTimeout(
            tx,
            `SELECT * FROM ${opts.table} WHERE school_id = $1 AND record_type = $2 ORDER BY created_at DESC LIMIT 500`,
            [schoolId, recordType]
          );
          return r.rows;
        }
        const r = await executeWithQueryTimeout(
          tx,
          `SELECT * FROM ${opts.table} WHERE school_id = $1 ORDER BY created_at DESC LIMIT 500`,
          [schoolId]
        );
        return r.rows;
      });
      return res.json({ success: true, domain: opts.domain, storage: 'POSTGRES_RELATIONAL', schoolId, records: rows });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({ success: false, code: err?.code, error: err?.message || 'PG read failed' });
    }
  });

  router.post(
    endpointPath,
    requireAuth,
    requireRoles(...writeRoles),
    requirePgOrAllowDevJson(opts.domain),
    async (req: AuthenticatedRequest, res: Response) => {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const exec = resolveOperationalPgExecutor();
      if (!exec) {
        return res.status(503).json({
          success: false,
          code: 'POSTGRES_REQUIRED_UNAVAILABLE',
          error: `PostgreSQL executor required for /pg-records write on ${opts.domain}.`,
        });
      }

      const id = String(req.body?.id || `${opts.domain.replace(/[^a-z0-9]/gi, '').slice(0, 8)}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`);
      const rawRecordType = String(req.body?.recordType || opts.defaultRecordType).trim().toUpperCase().slice(0, 48);
      const allowedGovernance = new Set(['GOVERNANCE', 'RISK', 'FEEDBACK', 'KNOWLEDGE_DOC', 'POLICY']);
      const allowedIntegration = new Set(['API_KEY_META', 'WEBHOOK', 'INTEGRATION', 'IMPORT_JOB', 'SETUP_PROGRESS']);
      let recordType = rawRecordType;
      if (opts.table === 'ss_v306_governance_records' && !allowedGovernance.has(rawRecordType)) {
        recordType = opts.defaultRecordType;
      } else if (opts.table === 'ss_v306_integration_configs' && !allowedIntegration.has(rawRecordType)) {
        recordType = opts.defaultRecordType;
      }
      const requestedSector = req.body?.sector || (req.user as any)?.sector || (db.schoolProfile as any)?.operatingSector || 'SECONDARY';
      const sector = safeSector(requestedSector);
      const idempotencyKey = req.headers['idempotency-key'] ? String(req.headers['idempotency-key']) : req.body?.idempotencyKey || null;
      const basePayload = typeof req.body?.payload === 'object' && req.body?.payload !== null ? req.body.payload : { data: req.body || {} };
      const finalPayload = recordType !== rawRecordType ? { ...basePayload, _subType: rawRecordType } : basePayload;

      try {
        const result = await upsertV310DomainRecordWithAudit(exec, {
          table: opts.table,
          domain: opts.domain,
          schoolId,
          sector,
          recordType,
          id,
          nameOrTitle: String(req.body?.title || req.body?.name || recordType),
          refCode: req.body?.refCode ? String(req.body.refCode) : id,
          status: String(req.body?.status || 'ACTIVE'),
          payload: finalPayload,
          userId: req.user?.id || null,
          idempotencyKey,
          simulateRollback: process.env.NODE_ENV !== 'production' && req.headers['x-v310-test-rollback'] === '1',
        });
        return res.status(201).json({
          success: true,
          domain: opts.domain,
          storage: 'POSTGRES_RELATIONAL',
          schoolId,
          sector,
          auditId: result.auditId,
          record: result.row,
        });
      } catch (err: any) {
        return res.status(err?.statusCode || 500).json({
          success: false,
          code: err?.code || 'PG_WRITE_FAILED',
          error: err?.message || 'PostgreSQL transactional write failed and was rolled back.',
        });
      }
    }
  );
}
