/**
 * SchoolSoul OS — V43 Real-Data Onboarding & Import API
 * Mounted at /api/v43/import
 */

import { Router, type Response } from 'express';
import {
  requireAuth,
  requireRoles,
  resolveTenantSchoolId,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { mutateServerDB, readServerDB } from '../db/store';
import {
  ALLOWED_PROVENANCE_VALUES,
  buildCsvTemplate,
  commitValidatedImportBatch,
  parseDelimitedText,
  PROTECTED_TENANT_IDS,
  REAL_IMPORT_TEMPLATES,
  rollbackImportBatch,
  validateRealImportBatch,
  type DataProvenance,
  type RealImportCategory,
} from '../services/realDataImportService';

const router = Router();

const IMPORT_ALLOWED_ROLES = [
  'Administrator',
  'Admin',
  'Super Admin',
  'Super Administrator',
  'Platform Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'Principal',
  'Vice Chancellor',
  'Academic Registrar',
  'Director of Studies (DOS)',
  'Bursar',
  'ICT Officer',
  'ICT Administrator',
];

router.use(requireAuth);
router.use(requireRoles(...IMPORT_ALLOWED_ROLES));

function isCategory(val: string): val is RealImportCategory {
  return val in REAL_IMPORT_TEMPLATES;
}

router.get('/templates', (_req: AuthenticatedRequest, res: Response) => {
  res.json({
    success: true,
    categories: Object.values(REAL_IMPORT_TEMPLATES),
    provenanceOptions: ALLOWED_PROVENANCE_VALUES,
  });
});

router.get('/templates/:category/csv', (req: AuthenticatedRequest, res: Response) => {
  const category = String(req.params.category || '').toLowerCase();
  if (!isCategory(category)) {
    return res.status(404).json({ success: false, error: `Unknown import category: ${category}` });
  }
  const csv = buildCsvTemplate(category);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="schoolsoul-${category}-template.csv"`);
  res.send(csv);
});

router.post('/validate', (req: AuthenticatedRequest, res: Response) => {
  const category = String(req.body?.category || '').toLowerCase();
  if (!isCategory(category)) {
    return res.status(400).json({ success: false, error: `Unsupported import category: ${category}` });
  }

  let rows: Array<Record<string, any>> = [];
  if (Array.isArray(req.body?.rows)) {
    rows = req.body.rows;
  } else if (typeof req.body?.csvText === 'string') {
    rows = parseDelimitedText(req.body.csvText);
  } else {
    return res.status(400).json({ success: false, error: 'Provide either rows[] or csvText.' });
  }

  if (rows.length === 0) {
    return res.status(400).json({ success: false, error: 'No data rows found to validate.' });
  }
  if (rows.length > 5000) {
    return res.status(400).json({ success: false, error: 'Maximum 5,000 rows per import batch.' });
  }

  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const validation = validateRealImportBatch(db, schoolId, category, rows, req.body?.fieldMapping);

  res.json({ success: true, schoolId, ...validation });
});

// V50 POST /api/v43/import/preview — Non-destructive dry-run preview with field mapping & failed-row breakdown
router.post('/preview', (req: AuthenticatedRequest, res: Response) => {
  const category = String(req.body?.category || '').toLowerCase();
  if (!isCategory(category)) {
    return res.status(400).json({ success: false, error: `Unsupported import category: ${category}` });
  }

  let rows: Array<Record<string, any>> = [];
  if (Array.isArray(req.body?.rows)) {
    rows = req.body.rows;
  } else if (typeof req.body?.csvText === 'string') {
    rows = parseDelimitedText(req.body.csvText);
  } else {
    return res.status(400).json({ success: false, error: 'Provide either rows[] or csvText.' });
  }

  if (rows.length === 0 || rows.length > 5000) {
    return res.status(400).json({ success: false, error: 'Preview batch must contain between 1 and 5,000 rows.' });
  }

  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const fieldMapping = req.body?.fieldMapping && typeof req.body.fieldMapping === 'object' ? req.body.fieldMapping : undefined;
  const validation = validateRealImportBatch(db, schoolId, category, rows, fieldMapping);
  const template = REAL_IMPORT_TEMPLATES[category];
  const sourceColumns = rows[0] ? Object.keys(rows[0]) : [];
  const activeInst = (Array.isArray((db as any).v17Institutions) ? (db as any).v17Institutions : []).find(
    (i: any) => i.id === schoolId || i.schoolId === schoolId
  );

  const failedRows = Array.from(
    new Set(validation.issues.filter((i: any) => String(i.severity).toLowerCase() === 'error').map((i: any) => i.rowNumber))
  ).sort((a: any, b: any) => Number(a) - Number(b));

  res.json({
    success: true,
    dryRun: true,
    schoolId,
    institutionSector: activeInst?.educationSector || activeInst?.operatingSector || activeInst?.sector || (db.schoolProfile as any)?.educationSector || null,
    isProtectedTenant: PROTECTED_TENANT_IDS.has(schoolId),
    category,
    sourceColumns,
    expectedColumns: {
      required: template.requiredHeaders,
      optional: template.headers.filter((h) => !template.requiredHeaders.includes(h)),
    },
    appliedFieldMapping: fieldMapping || null,
    canCommit: validation.canCommit && !PROTECTED_TENANT_IDS.has(schoolId),
    totalRows: validation.totalRows,
    validRowsCount: validation.validRowsCount,
    errorRowsCount: validation.errorRowsCount,
    duplicateCount: validation.duplicateCount,
    failedRowNumbers: failedRows,
    sampleValidRows: (validation.normalizedPreview || []).filter((p) => p.valid).slice(0, 10),
    issues: validation.issues.slice(0, 200),
  });
});

router.post('/commit', (req: AuthenticatedRequest, res: Response) => {
  const category = String(req.body?.category || '').toLowerCase();
  if (!isCategory(category)) {
    return res.status(400).json({ success: false, error: `Unsupported import category: ${category}` });
  }

  const dbCheck = readServerDB();
  const schoolId = resolveTenantSchoolId(req, dbCheck);

  if (PROTECTED_TENANT_IDS.has(schoolId)) {
    return res.status(403).json({
      success: false,
      error: `Protected institution '${schoolId}' is locked against bulk onboarding imports.`,
    });
  }

  const provenance = String(req.body?.provenance || 'IMPORTED_INSTITUTIONAL_DATA').toUpperCase() as DataProvenance;
  if (!ALLOWED_PROVENANCE_VALUES.includes(provenance)) {
    return res.status(400).json({ success: false, error: `Invalid data provenance classification: ${provenance}` });
  }

  // Prevent mixing synthetic/test data into a real institution
  const instList = Array.isArray((dbCheck as any).v17Institutions) ? (dbCheck as any).v17Institutions : [];
  const activeInst = instList.find((i: any) => i.id === schoolId || i.schoolId === schoolId);
  const isDemoTenant = Boolean(activeInst?.isDemo || activeInst?.environment === 'DEMO' || schoolId.includes('demo'));
  if (!isDemoTenant && (provenance === 'SYNTHETIC_DEMO_DATA' || provenance === 'TEST_DATA')) {
    return res.status(403).json({
      success: false,
      error: `Cannot import ${provenance} into real institution '${schoolId}'. Use an isolated demo/test tenant.`,
    });
  }

  let rows: Array<Record<string, any>> = [];
  if (Array.isArray(req.body?.rows)) {
    rows = req.body.rows;
  } else if (typeof req.body?.csvText === 'string') {
    rows = parseDelimitedText(req.body.csvText);
  } else {
    return res.status(400).json({ success: false, error: 'Provide either rows[] or csvText.' });
  }

  if (rows.length === 0 || rows.length > 5000) {
    return res.status(400).json({ success: false, error: 'Import batch must contain between 1 and 5,000 rows.' });
  }

  const skipInvalidRows = req.body?.skipInvalidRows === true;
  const fileName = String(req.body?.fileName || `${category}-import.csv`).slice(0, 120);

  const outcome = mutateServerDB((db) => {
    const validation = validateRealImportBatch(db, schoolId, category, rows, req.body?.fieldMapping);
    if (!validation.canCommit && !skipInvalidRows) {
      return { ok: false as const, validation };
    }
    if (validation.validRowsCount === 0) {
      return { ok: false as const, validation };
    }
    const batch = commitValidatedImportBatch(db, {
      schoolId,
      category,
      validation,
      provenance,
      fileName,
      userId: String(req.user?.id || 'unknown'),
      userName: String(req.user?.fullName || req.user?.username || 'Authorized Officer'),
      skipInvalidRows,
    });
    return { ok: true as const, batch, validation };
  });

  if (!outcome.ok) {
    return res.status(400).json({
      success: false,
      error: 'Import validation failed. No records were written.',
      validation: outcome.validation,
    });
  }

  res.status(201).json({
    success: true,
    batch: outcome.batch,
    validation: {
      totalRows: outcome.validation.totalRows,
      validRowsCount: outcome.validation.validRowsCount,
      errorRowsCount: outcome.validation.errorRowsCount,
      duplicateCount: outcome.validation.duplicateCount,
      issues: outcome.validation.issues,
    },
  });
});

router.get('/batches', (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const batches = (Array.isArray((db as any).dataImportBatches) ? (db as any).dataImportBatches : [])
    .filter((b: any) => b.schoolId === schoolId);
  res.json({ success: true, count: batches.length, batches });
});

router.post('/batches/:batchId/rollback', (req: AuthenticatedRequest, res: Response) => {
  const batchId = String(req.params.batchId || '');
  const dbCheck = readServerDB();
  const schoolId = resolveTenantSchoolId(req, dbCheck);

  let rollbackResult: ReturnType<typeof rollbackImportBatch> | null = null;
  mutateServerDB((db) => {
    rollbackResult = rollbackImportBatch(
      db,
      schoolId,
      batchId,
      String(req.user?.id || 'unknown'),
      String(req.user?.fullName || req.user?.username || 'Authorized Officer')
    );
  });

  const resObj = rollbackResult as ReturnType<typeof rollbackImportBatch>;
  if (!resObj.ok) {
    const failed = resObj as { ok: false; status: number; error: string };
    return res.status(failed.status).json({ success: false, error: failed.error });
  }
  res.json({ success: true, batch: resObj.batch, removedCount: resObj.removedCount });
});

// V50 POST /api/v43/import/batches/:batchId/recover — Safely inspect & recover interrupted/incomplete import batches
router.post('/batches/:batchId/recover', (req: AuthenticatedRequest, res: Response) => {
  const batchId = String(req.params.batchId || '').trim();
  const dbCheck = readServerDB();
  const schoolId = resolveTenantSchoolId(req, dbCheck);

  if (PROTECTED_TENANT_IDS.has(schoolId)) {
    return res.status(403).json({
      success: false,
      error: `Protected institution '${schoolId}' cannot execute batch recovery mutations.`,
    });
  }

  let result: { status: number; body: Record<string, any> } = {
    status: 404,
    body: { success: false, error: `Import batch '${batchId}' not found in this institution.` },
  };

  mutateServerDB((db: any) => {
    const batches = Array.isArray(db.dataImportBatches) ? db.dataImportBatches : [];
    const idx = batches.findIndex((b: any) => b.batchId === batchId && b.schoolId === schoolId);
    if (idx < 0) return;

    const batch = batches[idx];
    const st = String(batch.status || '').toUpperCase();
    if (st === 'COMMITTED' || st === 'ROLLED_BACK' || st === 'RECOVERED_ROLLED_BACK') {
      result = {
        status: 200,
        body: {
          success: true,
          action: 'NO_OP_ALREADY_FINAL',
          batch,
          message: `Batch '${batchId}' is already in terminal state '${batch.status}'. Existing records untouched.`,
        },
      };
      return;
    }

    // Interrupted / incomplete batch: remove only unconfirmed records tagged with this batchId
    const collections = ['students', 'guardians', 'staff', 'classes', 'subjects', 'programmes', 'feeStructures', 'studentMarks', 'studentAttendance'];
    let cleanedCount = 0;
    for (const col of collections) {
      if (!Array.isArray(db[col])) continue;
      const before = db[col].length;
      db[col] = db[col].filter((r: any) => !(r?.importBatchId === batchId && r?.schoolId === schoolId));
      cleanedCount += before - db[col].length;
    }
    const now = new Date().toISOString();
    batch.status = 'RECOVERED_ROLLED_BACK';
    batch.recoveredAt = now;
    batch.recoveredBy = String(req.user?.fullName || req.user?.username || 'Authorized Officer');
    batch.recoveredRemovedCount = cleanedCount;
    db.dataImportBatches[idx] = batch;

    if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
    db.auditLogs.unshift({
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      schoolId,
      timestamp: now,
      userId: String(req.user?.id || 'admin'),
      username: String(req.user?.username || 'Admin'),
      userRole: String(req.user?.role || 'Administrator'),
      action: 'IMPORT_BATCH_RECOVERED',
      details: `Recovered interrupted import batch ${batchId} (${cleanedCount} partial records removed). Valid existing records untouched.`,
    });

    result = {
      status: 200,
      body: {
        success: true,
        action: 'RECOVERED_ROLLED_BACK',
        cleanedCount,
        batch,
      },
    };
  });

  res.status(result.status).json(result.body);
});

export default router;
