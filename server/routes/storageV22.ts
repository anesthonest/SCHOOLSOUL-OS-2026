/**
 * SchoolSoul OS — V22.0 Storage Engine & Relational Inventory API
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Admin / ICT Officer RBAC restricted. Reports active storage engine honestly
 * with zero credential or connection string leakage.
 */

import { Router, type Response } from 'express';
import {
  normalizeServerRoleName,
  requireAuth,
  requireRoles,
  resolveAuthorizedStudentIdsForUser,
  resolveTenantSchoolId,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { mutateServerDB, readServerDB } from '../db/store';
import {
  findObjectRecordById,
  getObjectStorageStatus,
  listTenantObjects,
  retrieveTenantObject,
  softDeleteTenantObject,
  storeObject,
  type ObjectStorageCategory,
} from '../services/objectStorageService';
import { shouldBlockDownloadForScanStatus } from '../services/malwareScannerService';
import { getPostgresPool } from '../db/postgresStore';
import {
  ALL_V24_TENANT_SCOPED_TABLES,
  TENANT_SCOPED_TABLES,
  V22_RELATIONAL_VERSION,
  V24_TENANT_SCOPED_TABLES,
} from '../db/relational/schema.sql';
import {
  getStorageControlConfig,
  resolveStorageDecision,
} from '../db/relational/storageEngine';
import {
  V24_MIGRATED_ROUTE_MODULES,
  evaluateV23CutoverReadiness,
  evaluateV24Status,
} from '../db/relational/operationalAdapter';

const router = Router();

const ALLOWED_STORAGE_ROLES = [
  'Administrator',
  'Admin',
  'Super Admin',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'Principal',
  'Vice Chancellor',
  'ICT Officer',
  'ICT Administrator',
];

router.get(
  '/status',
  requireAuth,
  requireRoles(...ALLOWED_STORAGE_ROLES),
  async (_req: AuthenticatedRequest, res: Response) => {

  const config = getStorageControlConfig();
  const decision = resolveStorageDecision(config);

  let postgresConnected = false;
  let postgresProbeError: string | null = null;

  if (config.hasPostgresUrl) {
    try {
      const pool = getPostgresPool();
      if (pool) {
        const probe = await pool.query('SELECT 1 AS ok');
        postgresConnected = Boolean(probe.rows?.[0]?.ok);
      } else {
        postgresProbeError = 'PostgreSQL pool not initialized.';
      }
    } catch {
      postgresProbeError = 'PostgreSQL health probe failed.';
    }
  }

  res.json({
    schemaVersion: V22_RELATIONAL_VERSION,
    requestedMode: config.requestedMode,
    activeEngine: postgresConnected ? 'POSTGRES_RELATIONAL' : decision.activeEngine,
    allowJsonFallback: decision.allowJsonFallback,
    failClosedOnPgError: config.failClosedOnPgError,
    postgresConfigured: config.hasPostgresUrl,
    postgresConnected,
    postgresProbeError,
    reason: decision.reason,
    relationalTablesDefined: TENANT_SCOPED_TABLES.length + 4,
    tenantScopedRlsTables: TENANT_SCOPED_TABLES.length,
    liveSettlementEnabled: false,
    checkedAt: new Date().toISOString(),
  });
});

router.get(
  '/inventory',
  requireAuth,
  requireRoles(...ALLOWED_STORAGE_ROLES),
  async (_req: AuthenticatedRequest, res: Response) => {

  res.json({
    schemaVersion: V22_RELATIONAL_VERSION,
    globalTables: [
      'ss_schema_migrations',
      'ss_institutions',
      'ss_roles',
      'ss_storage_backups',
    ],
    tenantScopedRlsTables: [...TENANT_SCOPED_TABLES],
    databaseConstraints: [
      'FOREIGN KEY referential integrity across institution, student, guardian, attendance, marks, and payment graphs',
      'UNIQUE (school_id, admission_number) on ss_students',
      'UNIQUE (school_id, username) on ss_users',
      'UNIQUE (school_id, student_id, attendance_date, session) on ss_student_attendance',
      'Partial UNIQUE (school_id, idempotency_key) and (school_id, transaction_reference) on ss_payment_records',
      'CHECK (approved_by_user_id IS NULL OR approved_by_user_id <> created_by_user_id) Segregation of Duties on ss_school_regulations',
      'Trigger trg_ss_immutable_payments blocking DELETE or financial field mutation on Completed/Reversed payments',
      'CHECK (approved_by_user_id IS NULL OR approved_by_user_id <> requested_by_user_id) on ss_approval_requests',
      'FORCE ROW LEVEL SECURITY using app.current_school_id across all tenant-scoped tables',
    ],
  });
});

router.get(
  '/v23-status',
  requireAuth,
  requireRoles(...ALLOWED_STORAGE_ROLES),
  async (_req: AuthenticatedRequest, res: Response) => {
    const report = await evaluateV23CutoverReadiness();
    res.json(report);
  }
);

router.get(
  '/v24-status',
  requireAuth,
  requireRoles(...ALLOWED_STORAGE_ROLES),
  async (_req: AuthenticatedRequest, res: Response) => {
    const report = await evaluateV24Status();
    res.json(report);
  }
);

router.get(
  '/v24-setup-summary',
  requireAuth,
  requireRoles(...ALLOWED_STORAGE_ROLES),
  async (_req: AuthenticatedRequest, res: Response) => {
    const report = await evaluateV24Status();
    res.json({
      schemaVersion: report.schemaVersion,
      previousSchemaVersion: report.previousSchemaVersion,
      configuredMode: report.configuredMode,
      actualStorageStatus: report.actualStorageStatus,
      managedPostgresUrlConfigured: report.managedPostgresUrlConfigured,
      postgresConnected: report.postgresConnected,
      totalRelationalTables: ALL_V24_TENANT_SCOPED_TABLES.length + 5,
      tenantScopedRlsTables: ALL_V24_TENANT_SCOPED_TABLES.length,
      v24Tables: ['ss_institution_registrations', ...V24_TENANT_SCOPED_TABLES],
      v24MigratedModulesCount: V24_MIGRATED_ROUTE_MODULES.length,
      v24MigratedModules: V24_MIGRATED_ROUTE_MODULES.map((m) => ({
        routeFile: m.routeFile,
        mountPath: m.mountPath,
        endpointsCount: m.endpointsWired.length,
      })),
      cutoverPermitted: report.cutoverPermitted,
      liveSettlementEnabled: false,
      secretsExposed: false,
      checkedAt: new Date().toISOString(),
    });
  }
);

router.get(
  '/cutover-gate',
  requireAuth,
  requireRoles(...ALLOWED_STORAGE_ROLES),
  async (_req: AuthenticatedRequest, res: Response) => {
    const report = await evaluateV23CutoverReadiness();
    res.json({
      schemaVersion: report.schemaVersion,
      actualStorageStatus: report.actualStorageStatus,
      cutoverPermitted: report.cutoverPermitted,
      gatesPassed: report.cutoverGates.filter((g) => g.passed).length,
      gatesTotal: report.cutoverGates.length,
      cutoverGates: report.cutoverGates,
      unmigratedRouteFileCount: report.unmigratedRouteFileCount,
      auditBaseline: report.auditBaseline,
      liveSettlementEnabled: report.liveSettlementEnabled,
    });
  }
);

// ---------------------------------------------------------------------------
// Durable Provider-Neutral Object & Media Storage Endpoints (Tenant Isolated)
// ---------------------------------------------------------------------------

router.get(
  '/objects/status',
  requireAuth,
  requireRoles(...ALLOWED_STORAGE_ROLES),
  (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, ...getObjectStorageStatus() });
  }
);

const ALLOWED_UPLOAD_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const MAX_OBJECT_BYTES = 10 * 1024 * 1024;
const RESTRICTED_STAFF_CATEGORIES = new Set(['staff-document']);

function canUserAccessObject(db: any, schoolId: string, req: AuthenticatedRequest, rec: any): boolean {
  const normRole = normalizeServerRoleName(req.user?.role || '');
  const roleStr = String(req.user?.role || '');
  const isStorageAdmin = ALLOWED_STORAGE_ROLES.includes(roleStr);
  if (isStorageAdmin) return true;

  if (RESTRICTED_STAFF_CATEGORIES.has(String(rec.category || '').toLowerCase())) {
    return rec.uploadedByUserId === req.user?.id;
  }

  if (normRole === 'parent' || normRole === 'student') {
    if (rec.uploadedByUserId === req.user?.id) return true;
    const stuId = rec.metadata?.studentId;
    if (!stuId) return false;
    const authorizedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    return authorizedIds.has(String(stuId));
  }

  // Staff roles may access school/academic/student records within their tenant
  return true;
}

function recordObjectAudit(schoolId: string, req: AuthenticatedRequest, action: string, details: string) {
  try {
    mutateServerDB((db: any) => {
      if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
      db.auditLogs.unshift({
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        schoolId,
        timestamp: new Date().toISOString(),
        userId: req.user?.id || 'unknown',
        username: req.user?.username || 'user',
        userRole: req.user?.role || 'Unknown',
        action,
        details,
      });
    });
  } catch {
    // Non-fatal audit fallback
  }
}

router.get(
  '/objects',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const includeDeleted = req.query.includeDeleted === 'true' && ALLOWED_STORAGE_ROLES.includes(String(req.user?.role || ''));
    const objects = listTenantObjects(schoolId, { category, includeDeleted }).filter((obj) =>
      canUserAccessObject(db, schoolId, req, obj)
    );
    res.json({ success: true, count: objects.length, objects });
  }
);

router.post(
  '/objects/upload',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const { category, fileName, mimeType, base64Data, retentionDays, metadata } = req.body || {};
      if (!category || !fileName || !mimeType || !base64Data) {
        return res.status(400).json({
          success: false,
          error: 'category, fileName, mimeType, and base64Data are required.',
        });
      }

      const normMime = String(mimeType).toLowerCase().trim();
      if (!ALLOWED_UPLOAD_MIMES.has(normMime)) {
        return res.status(400).json({
          success: false,
          error: `Unsupported or disallowed file type '${normMime}'. Allowed: PDF, JPEG, PNG, WEBP, TXT, CSV, DOC, DOCX.`,
        });
      }

      const normCategory = String(category).toLowerCase().trim();
      const normRole = normalizeServerRoleName(req.user?.role || '');
      if (normRole === 'parent' || normRole === 'student') {
        if (!['school-document', 'student-photo'].includes(normCategory)) {
          return res.status(403).json({
            success: false,
            error: `Role '${req.user?.role}' cannot upload objects in category '${normCategory}'.`,
          });
        }
        const targetStudentId = metadata?.studentId;
        if (targetStudentId) {
          const authorizedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
          if (!authorizedIds.has(String(targetStudentId))) {
            return res.status(403).json({
              success: false,
              error: 'Cannot upload a document for an unauthorized student record.',
            });
          }
        }
      }

      const rawBase64 = String(base64Data).includes(',')
        ? String(base64Data).split(',')[1]
        : String(base64Data);
      const buffer = Buffer.from(rawBase64, 'base64');
      if (buffer.byteLength === 0 || buffer.byteLength > MAX_OBJECT_BYTES) {
        return res.status(413).json({
          success: false,
          error: 'Uploaded file must be between 1 byte and 10MB.',
        });
      }

      const safeFileName = String(fileName).replace(/[\\/:*?"<>|]/g, '_').slice(0, 180);
      const record = await storeObject({
        schoolId,
        category: normCategory as ObjectStorageCategory,
        fileName: safeFileName,
        mimeType: normMime,
        buffer,
        uploadedByUserId: String(req.user?.id || 'unknown'),
        retentionDays: Number.isFinite(Number(retentionDays)) ? Number(retentionDays) : undefined,
        metadata: metadata && typeof metadata === 'object' ? metadata : undefined,
      });

      recordObjectAudit(schoolId, req, 'OBJECT_UPLOAD', `Uploaded ${safeFileName} (${normCategory}, ${buffer.byteLength} bytes, id=${record.id})`);

      res.status(201).json({
        success: true,
        object: record,
        downloadUrl: `/api/v22/storage/objects/${record.id}`,
      });
    } catch (err: any) {
      const msg = String(err?.message || 'Object upload failed.');
      const statusCode = msg.includes('malware security scan') ? 422 : 400;
      res.status(statusCode).json({ success: false, error: msg });
    }
  }
);

router.get(
  '/objects/:objectId',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const objectId = String(req.params.objectId || '');
      const existing = findObjectRecordById(objectId);
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Object not found.' });
      }
      if (existing.schoolId !== schoolId) {
        return res.status(403).json({ success: false, error: 'Cross-tenant object access is forbidden.' });
      }
      if (!canUserAccessObject(db, schoolId, req, existing)) {
        return res.status(403).json({ success: false, error: 'You are not authorized to access this private document.' });
      }

      if (shouldBlockDownloadForScanStatus(existing.scanStatus)) {
        return res.status(423).json({
          success: false,
          error: `Object is quarantined (${existing.scanStatus || 'UNSCANNED'}) and blocked from download by security policy.`,
          scanStatus: existing.scanStatus || 'QUARANTINED_UNSCANNED',
        });
      }

      const fetched = await retrieveTenantObject(schoolId, objectId);
      if (!fetched) {
        return res.status(404).json({ success: false, error: 'Object content unavailable or deleted.' });
      }

      recordObjectAudit(schoolId, req, 'OBJECT_DOWNLOAD', `Downloaded ${fetched.record.originalFileName} (id=${objectId})`);

      const isInlineImage = fetched.record.contentType.startsWith('image/');
      res.setHeader('Content-Type', fetched.record.contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Object-SHA256', fetched.record.sha256Hex);
      res.setHeader('X-Malware-Scan-Status', fetched.record.scanStatus || 'QUARANTINED_UNSCANNED');
      res.setHeader(
        'Content-Disposition',
        `${isInlineImage ? 'inline' : 'attachment'}; filename="${fetched.record.originalFileName.replace(/"/g, '')}"`
      );
      res.send(fetched.buffer);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to retrieve object.' });
    }
  }
);

router.delete(
  '/objects/:objectId',
  requireAuth,
  requireRoles(...ALLOWED_STORAGE_ROLES),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const objectId = String(req.params.objectId || '');
      const result = await softDeleteTenantObject(schoolId, objectId, String(req.user?.id || 'unknown'));
      if (!result.ok) {
        if (result.reason === 'NOT_FOUND') return res.status(404).json({ success: false, error: 'Object not found.' });
        if (result.reason === 'FORBIDDEN') return res.status(403).json({ success: false, error: 'Cross-tenant deletion forbidden.' });
        if (result.reason === 'RETENTION_LOCKED') {
          return res.status(409).json({ success: false, error: 'Object is under active retention lock.' });
        }
        return res.status(409).json({ success: false, error: 'Object already deleted.' });
      }
      recordObjectAudit(schoolId, req, 'OBJECT_DELETE', `Soft-deleted object ${objectId}`);
      res.json({ success: true, object: result.record });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to delete object.' });
    }
  }
);

export default router;
