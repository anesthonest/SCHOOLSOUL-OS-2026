import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  rateLimiter,
  requireAuth,
  resolveTenantSchoolId,
  belongsToTenant,
  normalizeServerRoleName,
  resolveAuthorizedStudentIdsForUser,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { syncEngine } from '../services/syncService';

import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v306CoreBridgeRepo, requirePgOrAllowDevJson } from '../db/relational/v306Repositories';

const router = Router();
router.use(requirePgOrAllowDevJson('sync'));

router.get('/pg-operations', requireAuth, async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const pgExec = resolveOperationalPgExecutor();
  if (!pgExec) return res.json({ success: true, storage: 'JSON_FILE', operations: [] });
  const operations = await v306CoreBridgeRepo.listSyncOperations(pgExec, schoolId);
  return res.json({ success: true, storage: 'POSTGRES_RELATIONAL', operations });
});

const EXECUTIVE_SYNC_ROLES = new Set([
  'administrator',
  'school owner',
  'headteacher',
  'vice chancellor',
  'super administrator',
  'ict administrator',
]);

const FINANCE_SYNC_ROLES = new Set([
  ...EXECUTIVE_SYNC_ROLES,
  'bursar',
  'accountant',
]);

const ACADEMIC_SYNC_ROLES = new Set([
  ...EXECUTIVE_SYNC_ROLES,
  'deputy headteacher',
  'academic administrator',
  'academic registrar',
  'dean',
  'teacher',
  'class teacher',
  'department head',
  'lecturer',
  'course coordinator',
  'registrar',
  'admissions officer',
  'examinations officer',
]);

const OPERATIONS_SYNC_ROLES = new Set([
  ...ACADEMIC_SYNC_ROLES,
  ...FINANCE_SYNC_ROLES,
  'procurement officer',
  'human resource officer',
  'facilities manager',
  'ict officer',
  'safeguarding officer',
  'other staff',
]);

// POST process client offline sync queue batch with tenant isolation, entity role enforcement & duplicate prevention
router.post('/push', rateLimiter(120, 60000), requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const { items } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.json({ success: true, processedCount: 0, skippedDuplicates: 0, rejectedCount: 0 });
    }

    const db = readServerDB();
    const tenantSchoolId = resolveTenantSchoolId(req, db);
    const user = req.user;
    const normRole = normalizeServerRoleName(user?.role || '');

    const hasOfflineLearningItem = items.some((it: any) => it?.entity === 'assignment_submission' || it?.entity === 'assignment_draft');
    const isLearnerAllowed = normRole === 'student' && hasOfflineLearningItem;

    if (!isLearnerAllowed && !ACADEMIC_SYNC_ROLES.has(normRole) && !FINANCE_SYNC_ROLES.has(normRole) && !EXECUTIVE_SYNC_ROLES.has(normRole) && !OPERATIONS_SYNC_ROLES.has(normRole)) {
      return res.status(403).json({ error: 'Unauthorized to push offline sync mutations.' });
    }

    let processedCount = 0;
    let skippedDuplicates = 0;
    let rejectedCrossTenant = 0;
    let rejectedUnauthorized = 0;

    for (const item of items) {
      const { entity, action, payload } = item || {};
      if (!payload || typeof payload !== 'object') continue;

      // Cross-tenant protection: payload schoolId, if provided, MUST match authenticated tenant
      if (payload.schoolId && payload.schoolId !== tenantSchoolId) {
        rejectedCrossTenant++;
        continue;
      }
      const scopedPayload = { ...payload, schoolId: tenantSchoolId };

      if (entity === 'user') {
        if (!EXECUTIVE_SYNC_ROLES.has(normRole)) {
          rejectedUnauthorized++;
          continue;
        }
        if (action === 'CREATE') {
          if (db.users.some((u) => u.id === scopedPayload.id)) {
            skippedDuplicates++;
          } else {
            db.users.push(scopedPayload);
            processedCount++;
          }
        } else if (action === 'UPDATE') {
          const idx = db.users.findIndex((u) => u.id === scopedPayload.id && belongsToTenant(u.schoolId, tenantSchoolId));
          if (idx !== -1) {
            db.users[idx] = { ...db.users[idx], ...scopedPayload, schoolId: tenantSchoolId, updatedAt: new Date().toISOString() };
            processedCount++;
          }
        }
      } else if (entity === 'student') {
        if (!ACADEMIC_SYNC_ROLES.has(normRole)) {
          rejectedUnauthorized++;
          continue;
        }
        if (action === 'CREATE') {
          const dupStudent = db.students.some(
            (s: any) =>
              belongsToTenant(s.schoolId, tenantSchoolId) &&
              (s.id === scopedPayload.id ||
                (scopedPayload.admissionNumber &&
                  String(s.admissionNumber).trim().toLowerCase() === String(scopedPayload.admissionNumber).trim().toLowerCase()))
          );
          if (dupStudent) {
            skippedDuplicates++;
          } else {
            db.students.push(scopedPayload);
            processedCount++;
          }
        } else if (action === 'UPDATE') {
          const idx = db.students.findIndex((s) => s.id === scopedPayload.id && belongsToTenant(s.schoolId, tenantSchoolId));
          if (idx !== -1) {
            db.students[idx] = { ...db.students[idx], ...scopedPayload, schoolId: tenantSchoolId, updatedAt: new Date().toISOString() };
            processedCount++;
          }
        }
      } else if (entity === 'attendance') {
        if (!ACADEMIC_SYNC_ROLES.has(normRole)) {
          rejectedUnauthorized++;
          continue;
        }
        if (db.studentAttendance.some((a: any) => belongsToTenant(a.schoolId, tenantSchoolId) && a.id === scopedPayload.id)) {
          skippedDuplicates++;
        } else {
          db.studentAttendance.push(scopedPayload);
          processedCount++;
        }
      } else if (entity === 'school') {
        if (!EXECUTIVE_SYNC_ROLES.has(normRole)) {
          rejectedUnauthorized++;
          continue;
        }
        db.schoolProfile = { ...db.schoolProfile, ...scopedPayload, id: db.schoolProfile?.id || tenantSchoolId, updatedAt: new Date().toISOString() };
        processedCount++;
      } else if (entity === 'role') {
        if (!EXECUTIVE_SYNC_ROLES.has(normRole)) {
          rejectedUnauthorized++;
          continue;
        }
        if (action === 'CREATE') {
          if (db.roles.some((r) => r.id === scopedPayload.id && (!r.schoolId || belongsToTenant(r.schoolId, tenantSchoolId)))) {
            skippedDuplicates++;
          } else {
            db.roles.push({ ...scopedPayload, schoolId: tenantSchoolId });
            processedCount++;
          }
        } else if (action === 'UPDATE') {
          const idx = db.roles.findIndex((r) => r.id === scopedPayload.id && (!r.schoolId || belongsToTenant(r.schoolId, tenantSchoolId)));
          if (idx !== -1) {
            db.roles[idx] = { ...db.roles[idx], ...scopedPayload, schoolId: db.roles[idx].schoolId || tenantSchoolId };
            processedCount++;
          }
        }
      } else if (entity === 'audit') {
        if (!OPERATIONS_SYNC_ROLES.has(normRole)) {
          rejectedUnauthorized++;
          continue;
        }
        if (db.auditLogs.some((a) => a.id === scopedPayload.id && (!a.schoolId || belongsToTenant(a.schoolId, tenantSchoolId)))) {
          skippedDuplicates++;
        } else {
          db.auditLogs.unshift({ ...scopedPayload, schoolId: tenantSchoolId });
          processedCount++;
        }
      } else if (entity === 'payment') {
        if (!FINANCE_SYNC_ROLES.has(normRole)) {
          rejectedUnauthorized++;
          continue;
        }
        const dupPayment = db.paymentRecords.some(
          (p: any) =>
            belongsToTenant(p.schoolId, tenantSchoolId) &&
            (p.id === scopedPayload.id ||
              (scopedPayload.idempotencyKey && p.idempotencyKey === scopedPayload.idempotencyKey) ||
              (scopedPayload.transactionReference && p.transactionReference === scopedPayload.transactionReference) ||
              (scopedPayload.receiptNumber && p.receiptNumber === scopedPayload.receiptNumber))
        );
        if (dupPayment) {
          skippedDuplicates++;
        } else {
          db.paymentRecords.unshift(scopedPayload);
          processedCount++;
        }
      } else if (entity === 'feeStructure') {
        if (!FINANCE_SYNC_ROLES.has(normRole)) {
          rejectedUnauthorized++;
          continue;
        }
        if (action === 'CREATE') {
          if (db.feeStructures.some((f: any) => belongsToTenant(f.schoolId, tenantSchoolId) && f.id === scopedPayload.id)) {
            skippedDuplicates++;
          } else {
            db.feeStructures.push(scopedPayload);
            processedCount++;
          }
        } else if (action === 'UPDATE') {
          const idx = db.feeStructures.findIndex((f: any) => f.id === scopedPayload.id && belongsToTenant(f.schoolId, tenantSchoolId));
          if (idx !== -1) {
            db.feeStructures[idx] = { ...db.feeStructures[idx], ...scopedPayload, schoolId: tenantSchoolId };
            processedCount++;
          }
        }
      } else if (entity === 'admission') {
        if (!ACADEMIC_SYNC_ROLES.has(normRole)) {
          rejectedUnauthorized++;
          continue;
        }
        if (db.admissions.some((a: any) => belongsToTenant(a.schoolId, tenantSchoolId) && a.id === scopedPayload.id)) {
          skippedDuplicates++;
        } else {
          db.admissions.unshift(scopedPayload);
          processedCount++;
        }
      } else if (entity === 'service_request') {
        db.v15ServiceTickets = db.v15ServiceTickets || [];
        if (db.v15ServiceTickets.some((t: any) => belongsToTenant(t.schoolId, tenantSchoolId) && (t.id === scopedPayload.id || (scopedPayload.operationId && t.operationId === scopedPayload.operationId)))) {
          skippedDuplicates++;
        } else {
          db.v15ServiceTickets.unshift({
            ...scopedPayload,
            status: scopedPayload.status || 'Open',
            isOfflineCaptured: true,
            syncedAt: new Date().toISOString(),
          });
          processedCount++;
        }
      } else if (entity === 'asset_inspection') {
        if (!OPERATIONS_SYNC_ROLES.has(normRole)) {
          rejectedUnauthorized++;
          continue;
        }
        db.v15AssetEvents = db.v15AssetEvents || [];
        if (db.v15AssetEvents.some((e: any) => belongsToTenant(e.schoolId, tenantSchoolId) && (e.id === scopedPayload.id || (scopedPayload.operationId && e.operationId === scopedPayload.operationId)))) {
          skippedDuplicates++;
        } else {
          db.v15AssetEvents.unshift({
            ...scopedPayload,
            eventType: scopedPayload.eventType || 'QR Inspection',
            isOfflineCaptured: true,
            timestamp: scopedPayload.timestamp || new Date().toISOString(),
          });
          processedCount++;
        }
      } else if (entity === 'maintenance_report') {
        if (!OPERATIONS_SYNC_ROLES.has(normRole)) {
          rejectedUnauthorized++;
          continue;
        }
        db.v15MaintenanceRequests = db.v15MaintenanceRequests || [];
        if (db.v15MaintenanceRequests.some((m: any) => belongsToTenant(m.schoolId, tenantSchoolId) && (m.id === scopedPayload.id || (scopedPayload.operationId && m.operationId === scopedPayload.operationId)))) {
          skippedDuplicates++;
        } else {
          db.v15MaintenanceRequests.unshift({
            ...scopedPayload,
            stage: 'Reported',
            isOfflineCaptured: true,
            updatedAt: new Date().toISOString(),
          });
          processedCount++;
        }
      } else if (entity === 'lesson_plan' || entity === 'lesson_plan_draft') {
        if (!ACADEMIC_SYNC_ROLES.has(normRole)) {
          rejectedUnauthorized++;
          continue;
        }
        db.v16WeeklyPlans = db.v16WeeklyPlans || [];
        if (db.v16WeeklyPlans.some((lp: any) => belongsToTenant(lp.schoolId, tenantSchoolId) && (lp.id === scopedPayload.id || (scopedPayload.idempotencyKey && lp.idempotencyKey === scopedPayload.idempotencyKey)))) {
          skippedDuplicates++;
        } else {
          db.v16WeeklyPlans.unshift({ ...scopedPayload, isOfflineCaptured: true, syncedAt: new Date().toISOString() });
          processedCount++;
        }
      } else if (entity === 'assignment_draft' || entity === 'assessment_draft') {
        if (!ACADEMIC_SYNC_ROLES.has(normRole)) {
          rejectedUnauthorized++;
          continue;
        }
        db.v16Assignments = db.v16Assignments || [];
        if (db.v16Assignments.some((a: any) => belongsToTenant(a.schoolId, tenantSchoolId) && (a.id === scopedPayload.id || (scopedPayload.idempotencyKey && a.idempotencyKey === scopedPayload.idempotencyKey)))) {
          skippedDuplicates++;
        } else {
          db.v16Assignments.unshift({
            ...scopedPayload,
            status: 'Draft',
            isOfflineCaptured: true,
            syncedAt: new Date().toISOString(),
          });
          processedCount++;
        }
      } else if (entity === 'assignment_submission') {
        const allowedStudentIds = resolveAuthorizedStudentIdsForUser(db, tenantSchoolId, user);
        const isStaff = ACADEMIC_SYNC_ROLES.has(normRole);
        if (!isStaff && (normRole !== 'student' || !scopedPayload.studentId || !allowedStudentIds.has(String(scopedPayload.studentId)))) {
          rejectedUnauthorized++;
          continue;
        }
        db.v16AssignmentSubmissions = db.v16AssignmentSubmissions || [];
        const dupSub = db.v16AssignmentSubmissions.some(
          (s: any) =>
            belongsToTenant(s.schoolId, tenantSchoolId) &&
            (s.id === scopedPayload.id || (scopedPayload.idempotencyKey && s.idempotencyKey === scopedPayload.idempotencyKey))
        );
        if (dupSub) {
          skippedDuplicates++;
        } else {
          db.v16AssignmentSubmissions.unshift({
            ...scopedPayload,
            status: 'Submitted',
            isOfflineCaptured: true,
            syncedAt: new Date().toISOString(),
          });
          processedCount++;
        }
      } else if (entity === 'publish_results' || entity === 'issue_credential' || entity === 'payment_settlement_claim' || entity === 'mark_invoice_paid' || scopedPayload.forceMarkedPaid === true) {
        // Sensitive institutional actions & payment settlements require online verified verification, never raw offline push
        rejectedUnauthorized++;
      } else if (entity === 'v19_user_preference') {
        db.v19UserLanguagePreferences = db.v19UserLanguagePreferences || [];
        const existingIdx = db.v19UserLanguagePreferences.findIndex(
          (p: any) => p.userId === user?.id && p.schoolId === tenantSchoolId
        );
        const prefEntry = {
          id: `ulpref-${user?.id}`,
          userId: user?.id,
          schoolId: tenantSchoolId,
          languageCode: String(scopedPayload.languageCode || 'en').toLowerCase(),
          updatedAt: new Date().toISOString(),
        };
        if (existingIdx >= 0) db.v19UserLanguagePreferences[existingIdx] = prefEntry;
        else db.v19UserLanguagePreferences.unshift(prefEntry);
        processedCount++;
      }
    }

    if (processedCount === 0 && (rejectedCrossTenant > 0 || rejectedUnauthorized > 0) && skippedDuplicates === 0) {
      return res.status(403).json({
        success: false,
        error:
          rejectedCrossTenant > 0
            ? 'Cross-tenant sync mutation rejected.'
            : 'Insufficient permissions for requested offline sync entity.',
        rejectedCrossTenant,
        rejectedUnauthorized,
      });
    }

    db.auditLogs.unshift({
      id: 'audit-' + Date.now(),
      schoolId: tenantSchoolId,
      timestamp: new Date().toISOString(),
      userId: user?.id || 'sync-engine',
      username: user?.username || 'OfflineSync',
      userRole: user?.role || 'Administrator',
      action: 'SYNC_OPERATION',
      details: `Processed ${processedCount} offline queue mutations (${skippedDuplicates} duplicate(s) skipped, ${rejectedCrossTenant} cross-tenant blocked, ${rejectedUnauthorized} role-blocked).`,
    });

    writeServerDB(db);

    res.json({
      success: true,
      processedCount,
      skippedDuplicates,
      rejectedCrossTenant,
      rejectedUnauthorized,
      serverTimestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// V5 POST process operation batch with idempotency, checksums, and conflict quarantine
router.post('/operations', rateLimiter(120, 60000), requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const { operations } = req.body;
    if (!Array.isArray(operations) || operations.length === 0) {
      return res.json({ success: true, totalProcessed: 0, results: [] });
    }

    const db = readServerDB();
    const user = req.user;
    const currentUserId = user?.id || 'sys-user';
    const currentUserRole = user?.role || 'Administrator';
    const activeSchoolId = resolveTenantSchoolId(req, db);

    const batchResult = syncEngine.processOperationBatch(
      operations,
      currentUserId,
      currentUserRole,
      activeSchoolId
    );

    res.json({
      success: true,
      ...batchResult,
      serverTimestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message, code: 'SYNC_OPERATIONS_ERROR' });
  }
});

// V5 GET query quarantined conflicts awaiting administrator review
router.get('/conflicts', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user;
  const isStaffOrAdmin = ['Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor', 'Super Administrator', 'ICT Administrator'].includes(user?.role || '');
  if (!isStaffOrAdmin) {
    return res.status(403).json({ error: 'Only administrators can inspect quarantined conflicts' });
  }

  const db = readServerDB();
  const tenantSchoolId = resolveTenantSchoolId(req, db);
  const conflicts = (db.conflictRecords || []).filter(
    (c: any) => c.resolutionStatus === 'QUARANTINED' && (!c.schoolId || belongsToTenant(c.schoolId, tenantSchoolId))
  );
  res.json({
    success: true,
    conflicts,
    count: conflicts.length,
    timestamp: new Date().toISOString(),
  });
});

// V5 POST resolve a quarantined conflict with explicit authorized administrator decision
router.post('/conflicts/:conflictId/resolve', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user;
  const isStaffOrAdmin = ['Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor', 'Super Administrator', 'ICT Administrator'].includes(user?.role || '');
  if (!isStaffOrAdmin) {
    return res.status(403).json({ error: 'Only administrators can resolve conflicts' });
  }

  const { conflictId } = req.params;
  const { decision, mergedPayload } = req.body;
  if (!decision || !['KEEP_EXISTING', 'ACCEPT_INCOMING', 'MANUAL_MERGE'].includes(decision)) {
    return res.status(400).json({ error: 'Valid decision required: KEEP_EXISTING | ACCEPT_INCOMING | MANUAL_MERGE' });
  }

  const db = readServerDB();
  const tenantSchoolId = resolveTenantSchoolId(req, db);
  const result = syncEngine.resolveConflict(
    conflictId,
    decision,
    { id: user!.id, username: user!.username, role: user!.role },
    mergedPayload,
    tenantSchoolId
  );

  if (!result.success) {
    const statusCode = /cross-tenant|mismatch/i.test(result.message) ? 403 : 404;
    return res.status(statusCode).json(result);
  }
  res.json(result);
});

// POST resolve all quarantined conflicts (Bulk resolution, tenant-scoped)
router.post('/conflicts/resolve-all', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user;
  const isStaffOrAdmin = ['Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor', 'Super Administrator', 'ICT Administrator'].includes(user?.role || '');
  if (!isStaffOrAdmin) {
    return res.status(403).json({ error: 'Only administrators can resolve conflicts' });
  }

  const { decision = 'KEEP_EXISTING' } = req.body;
  const db = readServerDB();
  const tenantSchoolId = resolveTenantSchoolId(req, db);
  if (!db.conflictRecords) db.conflictRecords = [];

  const openConflicts = db.conflictRecords.filter(
    (c: any) => c.resolutionStatus === 'QUARANTINED' && (!c.schoolId || belongsToTenant(c.schoolId, tenantSchoolId))
  );
  let resolvedCount = 0;

  for (const c of openConflicts) {
    const result = syncEngine.resolveConflict(
      c.conflictId,
      decision,
      { id: user!.id, username: user!.username, role: user!.role },
      undefined,
      tenantSchoolId
    );
    if (result.success) resolvedCount++;
  }

  res.json({ success: true, resolvedCount, total: openConflicts.length });
});

// GET all quarantined operations
router.get('/quarantined', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user;
  const isStaffOrAdmin = ['Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor', 'Super Administrator', 'ICT Administrator'].includes(user?.role || '');
  if (!isStaffOrAdmin) {
    return res.status(403).json({ error: 'Only administrators can inspect quarantined operations' });
  }

  const db = readServerDB();
  const tenantSchoolId = resolveTenantSchoolId(req, db);
  const quarantined = (db.quarantinedOperations || []).filter(
    (q: any) => (q.status === 'QUARANTINED' || q.status === 'CONFLICT') && (!q.schoolId || belongsToTenant(q.schoolId, tenantSchoolId))
  );
  res.json({
    success: true,
    quarantined,
    count: quarantined.length,
    timestamp: new Date().toISOString(),
  });
});

// POST resolve / acknowledge a single quarantined operation
router.post('/quarantined/:operationId/resolve', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user;
  const isStaffOrAdmin = ['Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor', 'Super Administrator', 'ICT Administrator'].includes(user?.role || '');
  if (!isStaffOrAdmin) {
    return res.status(403).json({ error: 'Only administrators can resolve quarantined operations' });
  }

  const { operationId } = req.params;
  const db = readServerDB();
  const tenantSchoolId = resolveTenantSchoolId(req, db);
  if (!db.quarantinedOperations) db.quarantinedOperations = [];

  const target = db.quarantinedOperations.find(
    (q: any) => (q.operationId === operationId || q.id === operationId)
  );
  if (!target) {
    return res.status(404).json({ error: 'Quarantined operation not found' });
  }
  if (target.schoolId && !belongsToTenant(target.schoolId, tenantSchoolId)) {
    return res.status(403).json({ error: 'Cross-tenant quarantine resolution blocked.', code: 'TENANT_MISMATCH' });
  }

  target.status = 'AUDITED_RESOLVED';
  target.resolvedBy = user?.username || 'Administrator';
  target.resolvedAt = new Date().toISOString();

  writeServerDB(db);
  res.json({ success: true, operation: target });
});

// POST resolve / clear all quarantined operations (tenant-scoped)
router.post('/quarantined/resolve-all', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user;
  const isStaffOrAdmin = ['Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor', 'Super Administrator', 'ICT Administrator'].includes(user?.role || '');
  if (!isStaffOrAdmin) {
    return res.status(403).json({ error: 'Only administrators can resolve quarantined operations' });
  }

  const db = readServerDB();
  const tenantSchoolId = resolveTenantSchoolId(req, db);
  if (!db.quarantinedOperations) db.quarantinedOperations = [];

  const now = new Date().toISOString();
  let count = 0;
  db.quarantinedOperations.forEach((q: any) => {
    if (
      (q.status === 'QUARANTINED' || q.status === 'CONFLICT') &&
      (!q.schoolId || belongsToTenant(q.schoolId, tenantSchoolId))
    ) {
      q.status = 'AUDITED_RESOLVED';
      q.resolvedBy = user?.username || 'Administrator';
      q.resolvedAt = now;
      count++;
    }
  });

  writeServerDB(db);
  res.json({ success: true, resolvedCount: count });
});

// V5 GET overall sync queue and engine telemetry
router.get('/status', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const tenantSchoolId = resolveTenantSchoolId(req, db);
  const pendingCount = (db.syncQueue || []).filter((q: any) => (q.status === 'PENDING' || q.status === 'pending') && (!q.schoolId || belongsToTenant(q.schoolId, tenantSchoolId))).length;
  const syncedCount = (db.syncQueue || []).filter((q: any) => q.status === 'SYNCED' && (!q.schoolId || belongsToTenant(q.schoolId, tenantSchoolId))).length;
  const conflictsCount = (db.conflictRecords || []).filter((c: any) => c.resolutionStatus === 'QUARANTINED' && (!c.schoolId || belongsToTenant(c.schoolId, tenantSchoolId))).length;
  const quarantinedCount = (db.quarantinedOperations || []).filter((q: any) => (q.status === 'QUARANTINED' || q.status === 'CONFLICT') && (!q.schoolId || belongsToTenant(q.schoolId, tenantSchoolId))).length;

  res.json({
    status: 'OPERATIONAL',
    pendingCount,
    syncedCount,
    conflictsCount,
    quarantinedCount,
    lastSyncTimestamp: db.syncQueue?.[0]?.processedAt || db.syncQueue?.[0]?.timestamp || null,
    serverTime: new Date().toISOString(),
  });
});

// GET pull tenant- and role-scoped server state for client sync initialization
router.get('/pull', rateLimiter(60, 60000), requireAuth, (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const tenantSchoolId = resolveTenantSchoolId(req, db);
  const normRole = normalizeServerRoleName(req.user?.role || '');
  const isSelfScoped = normRole === 'student' || normRole === 'parent';

  const tenantStudents = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, tenantSchoolId));
  const tenantAttendance = (db.studentAttendance || []).filter((a: any) => belongsToTenant(a.schoolId, tenantSchoolId));
  const tenantAudits = (db.auditLogs || []).filter((a: any) => !a.schoolId || belongsToTenant(a.schoolId, tenantSchoolId));
  const tenantRoles = (db.roles || []).filter((r: any) => !r.schoolId || belongsToTenant(r.schoolId, tenantSchoolId));

  let scopedStudents = tenantStudents;
  let scopedAttendance = tenantAttendance;
  let safeUsers = (db.users || [])
    .filter((u: any) => belongsToTenant(u.schoolId, tenantSchoolId))
    .map(({ passwordHash, ...u }: any) => u);
  let scopedAudits = tenantAudits.slice(0, 100);

  if (isSelfScoped) {
    const authorizedIds = resolveAuthorizedStudentIdsForUser(db, tenantSchoolId, req.user);
    scopedStudents = tenantStudents.filter(
      (s: any) => authorizedIds.has(String(s.id)) || (s.studentId && authorizedIds.has(String(s.studentId)))
    );
    scopedAttendance = tenantAttendance.filter((a: any) => authorizedIds.has(String(a.studentId)));
    safeUsers = safeUsers.filter((u: any) => u.id === req.user?.id);
    scopedAudits = tenantAudits.filter((a: any) => a.userId === req.user?.id).slice(0, 50);
  }

  const v19CountryConfig = (db.v19SchoolCountryConfigs || []).find((c: any) => c.schoolId === tenantSchoolId) || null;
  const v19LanguagePacks = db.v19LanguagePacks || [];

  res.json({
    schoolProfile: db.schoolProfile && (!db.schoolProfile.id || belongsToTenant(db.schoolProfile.id, tenantSchoolId))
      ? db.schoolProfile
      : null,
    users: safeUsers,
    roles: tenantRoles,
    settings: db.settings,
    students: scopedStudents,
    studentAttendance: scopedAttendance,
    auditLogs: scopedAudits,
    v19CountryConfig,
    v19LanguagePacks,
    serverTimestamp: new Date().toISOString(),
  });
});

export default router;
