import { Router } from 'express';
import { attachV310PgDomainEndpoints } from '../db/relational/v310RouteMigrationHelper';
import crypto from 'crypto';
import { readServerDB, writeServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  belongsToTenant,
  requireAuth,
  requirePermission,
  resolveTenantSchoolId,
} from '../middleware/authMiddleware';

const router = Router();

const apiRateWindow = new Map<string, { count: number; resetAt: number }>();

function hashApiSecret(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

// Public-facing scoped API key verification endpoint (does NOT require user JWT; verifies x-api-key header)
router.post('/external/ping', (req, res) => {
  const rawKey = String(req.headers['x-api-key'] || req.body?.apiKey || '').trim();
  const requiredScope = String(req.body?.requiredScope || 'read:students');
  if (!rawKey) {
    return res.status(401).json({ error: 'Missing x-api-key header.', code: 'API_KEY_MISSING' });
  }

  const db = readServerDB();
  const keyHash = hashApiSecret(rawKey);
  const cred = (db.v15ApiCredentials || []).find((c: any) => c.keyHash === keyHash);
  if (!cred) {
    return res.status(401).json({ error: 'Invalid API key.', code: 'API_KEY_INVALID' });
  }
  if (cred.status === 'Revoked' || cred.revokedAt) {
    return res.status(401).json({ error: 'API key has been revoked.', code: 'API_KEY_REVOKED' });
  }
  if (cred.expiresAt && new Date(cred.expiresAt).getTime() < Date.now()) {
    return res.status(401).json({ error: 'API key has expired.', code: 'API_KEY_EXPIRED' });
  }

  const limit = Number(cred.rateLimitPerMin || 60);
  const now = Date.now();
  const win = apiRateWindow.get(cred.id);
  if (!win || now > win.resetAt) {
    apiRateWindow.set(cred.id, { count: 1, resetAt: now + 60000 });
  } else {
    win.count++;
    if (win.count > limit) {
      return res.status(429).json({ error: 'API key rate limit exceeded.', code: 'API_RATE_LIMIT' });
    }
  }

  const scopes: string[] = Array.isArray(cred.scopes) ? cred.scopes : [];
  if (requiredScope && !scopes.includes(requiredScope) && !scopes.includes('*')) {
    return res.status(403).json({
      error: `API key scope '${requiredScope}' is not permitted. Granted: ${scopes.join(', ')}`,
      code: 'INSUFFICIENT_API_SCOPE',
    });
  }

  cred.lastUsedAt = new Date().toISOString();
  cred.usageCount = Number(cred.usageCount || 0) + 1;
  db.v15ApiUsageLogs = db.v15ApiUsageLogs || [];
  db.v15ApiUsageLogs.unshift({
    id: `apilog-${Date.now()}`,
    schoolId: cred.schoolId,
    credentialId: cred.id,
    keyLabel: cred.label,
    scopeChecked: requiredScope,
    status: 200,
    timestamp: cred.lastUsedAt,
  });
  if (db.v15ApiUsageLogs.length > 200) db.v15ApiUsageLogs = db.v15ApiUsageLogs.slice(0, 200);
  writeServerDB(db);

  res.json({
    success: true,
    verified: true,
    schoolId: cred.schoolId,
    label: cred.label,
    scopes,
  });
});

// All administrative Developer API & Import/Export management endpoints require user auth + Developer API permission
router.use(requireAuth);

// GET /api/integrations — List integrations, masked keys, webhooks, logs & import jobs
router.get('/', requirePermission('Developer API', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);

  const integrations = (db.v15Integrations || []).filter((i: any) => belongsToTenant(i.schoolId, schoolId));
  const apiKeys = (db.v15ApiCredentials || [])
    .filter((k: any) => belongsToTenant(k.schoolId, schoolId))
    .map(({ keyHash, ...safe }: any) => safe); // Never return keyHash or raw key
  const webhooks = (db.v15Webhooks || [])
    .filter((w: any) => belongsToTenant(w.schoolId, schoolId))
    .map(({ signingSecret, ...safe }: any) => ({ ...safe, hasSigningSecret: Boolean(signingSecret) }));
  const usageLogs = (db.v15ApiUsageLogs || []).filter((l: any) => belongsToTenant(l.schoolId, schoolId)).slice(0, 50);
  const importJobs = (db.v15ImportJobs || []).filter((j: any) => belongsToTenant(j.schoolId, schoolId)).slice(0, 30);

  res.json({
    success: true,
    integrations,
    apiKeys,
    webhooks,
    usageLogs,
    importJobs,
  });
});

// POST /api/integrations/api-keys — Generate scoped SHA-256 hashed API key (returns plaintext once)
router.post('/api-keys', requirePermission('Developer API', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { label, scopes, expiresInDays, rateLimitPerMin } = req.body || {};

  if (!label || !String(label).trim()) {
    return res.status(400).json({ error: 'API key label is required.' });
  }
  const cleanScopes = Array.isArray(scopes) && scopes.length > 0 ? scopes.map(String) : ['read:students'];
  const rawToken = `ss_live_${crypto.randomBytes(24).toString('hex')}`;
  const keyHash = hashApiSecret(rawToken);
  const now = new Date().toISOString();
  const days = Math.max(1, Math.min(730, Number(expiresInDays || 90)));
  const expiresAt = new Date(Date.now() + days * 86400000).toISOString();

  const credential = {
    id: `key-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    label: String(label).trim(),
    keyPrefix: rawToken.slice(0, 14) + '...',
    keyHash,
    scopes: cleanScopes,
    rateLimitPerMin: Math.max(5, Math.min(1000, Number(rateLimitPerMin || 60))),
    status: 'Active',
    expiresAt,
    usageCount: 0,
    createdBy: req.user?.fullName || req.user?.username,
    createdAt: now,
  };

  db.v15ApiCredentials = db.v15ApiCredentials || [];
  db.v15ApiCredentials.unshift(credential);
  writeServerDB(db);

  const { keyHash: _h, ...safeCred } = credential;
  res.status(201).json({
    success: true,
    credential: safeCred,
    plaintextKey: rawToken, // Returned once only
    warning: 'Copy this API key now. Only its SHA-256 hash is persisted on the server.',
  });
});

// POST /api/integrations/api-keys/:id/revoke — Revoke API key immediately
router.post('/api-keys/:id/revoke', requirePermission('Developer API', 'Delete'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const cred = (db.v15ApiCredentials || []).find(
    (c: any) => c.id === req.params.id && belongsToTenant(c.schoolId, schoolId)
  );
  if (!cred) return res.status(404).json({ error: 'API key not found.' });

  cred.status = 'Revoked';
  cred.revokedAt = new Date().toISOString();
  cred.revokedBy = req.user?.fullName || req.user?.username;
  writeServerDB(db);
  res.json({ success: true, id: cred.id, status: cred.status });
});

// POST /api/integrations/webhooks — Register webhook with generated HMAC-SHA256 signing secret
router.post('/webhooks', requirePermission('Developer API', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { name, targetUrl, events } = req.body || {};

  if (!name || !targetUrl) {
    return res.status(400).json({ error: 'Webhook name and targetUrl are required.' });
  }
  const secret = `whsec_${crypto.randomBytes(20).toString('hex')}`;
  const now = new Date().toISOString();
  const webhook = {
    id: `wh-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    name: String(name).trim(),
    targetUrl: String(targetUrl).trim(),
    events: Array.isArray(events) && events.length > 0 ? events : ['student.enrolled', 'procurement.approved'],
    signingSecret: secret,
    status: 'Active',
    createdAt: now,
  };

  db.v15Webhooks = db.v15Webhooks || [];
  db.v15Webhooks.unshift(webhook);
  writeServerDB(db);

  res.status(201).json({
    success: true,
    webhook: {
      id: webhook.id,
      name: webhook.name,
      targetUrl: webhook.targetUrl,
      events: webhook.events,
      status: webhook.status,
      createdAt: webhook.createdAt,
    },
    signingSecret: secret,
  });
});

// POST /api/integrations/webhooks/:id/verify — Cryptographically verify HMAC-SHA256 webhook signature
router.post('/webhooks/:id/verify', requirePermission('Developer API', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const webhook = (db.v15Webhooks || []).find(
    (w: any) => w.id === req.params.id && belongsToTenant(w.schoolId, schoolId)
  );
  if (!webhook) return res.status(404).json({ error: 'Webhook not found.' });

  const { payload, signature } = req.body || {};
  if (!payload || !signature) {
    return res.status(400).json({ error: 'Both payload and HMAC signature are required.' });
  }

  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const expected = crypto.createHmac('sha256', webhook.signingSecret).update(serialized).digest('hex');
  const provided = String(signature).replace(/^sha256=/, '');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  const valid =
    expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf);

  if (!valid) {
    return res.status(401).json({ verified: false, error: 'Webhook HMAC signature mismatch.', code: 'INVALID_WEBHOOK_SIGNATURE' });
  }

  res.json({ verified: true, webhookId: webhook.id, algorithm: 'HMAC-SHA256' });
});

function parseCsvRows(csvText: string): any[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  return lines.slice(1).map((line) => {
    const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = cols[i] ?? '';
    });
    return row;
  });
}

// POST /api/integrations/import/preview — Validate schema & detect duplicates WITHOUT mutating live data
router.post('/import/preview', requirePermission('Developer API', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { entity, rows, csvText } = req.body || {};

  const parsedRows: any[] = Array.isArray(rows) ? rows : typeof csvText === 'string' ? parseCsvRows(csvText) : [];
  if (!entity || parsedRows.length === 0) {
    return res.status(400).json({ error: 'Target entity and at least one import row (JSON or CSV) are required.' });
  }

  const validRows: any[] = [];
  const duplicates: any[] = [];
  const invalidRows: any[] = [];

  for (let idx = 0; idx < parsedRows.length; idx++) {
    const row = parsedRows[idx];
    if (entity === 'inventory') {
      if (!row.name || !String(row.name).trim()) {
        invalidRows.push({ rowIndex: idx + 1, row, reason: 'Missing inventory item name' });
        continue;
      }
      const dup = (db.v15InventoryItems || []).find(
        (i: any) =>
          belongsToTenant(i.schoolId, schoolId) &&
          ((row.itemCode && String(i.itemCode).toLowerCase() === String(row.itemCode).toLowerCase()) ||
            String(i.name).toLowerCase() === String(row.name).trim().toLowerCase())
      );
      if (dup) duplicates.push({ rowIndex: idx + 1, row, existingId: dup.id, reason: `Duplicate item '${dup.name}'` });
      else validRows.push(row);
    } else if (entity === 'assets') {
      if (!row.name || !String(row.name).trim()) {
        invalidRows.push({ rowIndex: idx + 1, row, reason: 'Missing asset name' });
        continue;
      }
      const dup = (db.v15Assets || []).find(
        (a: any) =>
          belongsToTenant(a.schoolId, schoolId) &&
          row.assetCode &&
          String(a.assetCode).toLowerCase() === String(row.assetCode).toLowerCase()
      );
      if (dup) duplicates.push({ rowIndex: idx + 1, row, existingId: dup.id, reason: `Duplicate assetCode '${dup.assetCode}'` });
      else validRows.push(row);
    } else if (entity === 'students') {
      if (!row.fullName || !row.classGrade) {
        invalidRows.push({ rowIndex: idx + 1, row, reason: 'Missing fullName or classGrade' });
        continue;
      }
      const dup = (db.students || []).find(
        (s: any) =>
          belongsToTenant(s.schoolId, schoolId) &&
          row.admissionNumber &&
          String(s.admissionNumber).toLowerCase() === String(row.admissionNumber).toLowerCase()
      );
      if (dup) duplicates.push({ rowIndex: idx + 1, row, existingId: dup.id, reason: `Duplicate admissionNumber '${dup.admissionNumber}'` });
      else validRows.push(row);
    } else {
      invalidRows.push({ rowIndex: idx + 1, row, reason: `Unsupported import entity '${entity}'` });
    }
  }

  res.json({
    success: true,
    previewOnly: true,
    entity,
    totalSubmitted: parsedRows.length,
    validCount: validRows.length,
    duplicateCount: duplicates.length,
    invalidCount: invalidRows.length,
    validRows,
    duplicates,
    invalidRows,
    warning: 'Duplicate records are never silently overwritten.',
  });
});

// POST /api/integrations/import/commit — Commit only validated, non-duplicate rows
router.post('/import/commit', requirePermission('Developer API', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { entity, rows } = req.body || {};
  if (!entity || !Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ error: 'Entity and validated rows array are required.' });
  }

  const now = new Date().toISOString();
  let importedCount = 0;
  let skippedDuplicates = 0;

  for (const row of rows) {
    if (entity === 'inventory' && row.name) {
      const dup = (db.v15InventoryItems || []).some(
        (i: any) =>
          belongsToTenant(i.schoolId, schoolId) &&
          String(i.name).toLowerCase() === String(row.name).trim().toLowerCase()
      );
      if (dup) {
        skippedDuplicates++;
        continue;
      }
      db.v15InventoryItems = db.v15InventoryItems || [];
      db.v15InventoryItems.unshift({
        id: `inv-imp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        schoolId,
        itemCode: row.itemCode || `SKU-IMP-${(db.v15InventoryItems.length + 101)}`,
        name: String(row.name).trim(),
        category: row.category || 'General Supplies',
        unit: row.unit || 'Pieces',
        quantityOnHand: Math.max(0, Number(row.quantityOnHand || 0)),
        reorderLevel: Math.max(0, Number(row.reorderLevel || 5)),
        unitCostUGX: Math.max(0, Number(row.unitCostUGX || 0)),
        storeLocation: row.storeLocation || 'Central Store',
        updatedAt: now,
      });
      importedCount++;
    } else if (entity === 'assets' && row.name) {
      const dup = row.assetCode
        ? (db.v15Assets || []).some(
            (a: any) => belongsToTenant(a.schoolId, schoolId) && String(a.assetCode).toLowerCase() === String(row.assetCode).toLowerCase()
          )
        : false;
      if (dup) {
        skippedDuplicates++;
        continue;
      }
      db.v15Assets = db.v15Assets || [];
      const id = `ast-imp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const code = row.assetCode || `AST-IMP-${db.v15Assets.length + 101}`;
      db.v15Assets.unshift({
        id,
        schoolId,
        assetCode: code,
        qrPayload: `SCHOOLSOUL:ASSET:${schoolId}:${code}:${id}`,
        name: String(row.name).trim(),
        category: row.category || 'ICT & Computers',
        lifecycleStage: 'Registered',
        location: row.location || 'Main Campus',
        purchaseCostUGX: Math.max(0, Number(row.purchaseCostUGX || 0)),
        condition: row.condition || 'Good',
        createdAt: now,
        updatedAt: now,
      });
      importedCount++;
    } else {
      skippedDuplicates++;
    }
  }

  db.v15ImportJobs = db.v15ImportJobs || [];
  const job = {
    id: `imp-${Date.now()}`,
    schoolId,
    entity,
    submittedCount: rows.length,
    importedCount,
    skippedDuplicates,
    importedBy: req.user?.fullName || req.user?.username,
    timestamp: now,
  };
  db.v15ImportJobs.unshift(job);
  writeServerDB(db);
  res.json({ success: true, job });
});

// GET /api/integrations/export/:entity — Permission-checked structured export
router.get('/export/:entity', requirePermission('Developer API', 'Export'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { entity } = req.params;
  const format = String(req.query.format || 'json').toLowerCase();

  let records: any[] = [];
  if (entity === 'assets') records = (db.v15Assets || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
  else if (entity === 'inventory') records = (db.v15InventoryItems || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
  else if (entity === 'procurement') records = (db.v15ProcurementRequests || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
  else if (entity === 'service_tickets') records = (db.v15ServiceTickets || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
  else if (entity === 'students') {
    records = (db.students || [])
      .filter((s: any) => belongsToTenant(s.schoolId, schoolId))
      .map(({ id, studentId, admissionNumber, fullName, classGrade, stream, status }: any) => ({
        id,
        studentId,
        admissionNumber,
        fullName,
        classGrade,
        stream,
        status,
      }));
  } else {
    return res.status(400).json({ error: `Unknown export entity '${entity}'.` });
  }

  if (format === 'csv') {
    const keys = records.length > 0 ? Object.keys(records[0]).slice(0, 8) : ['id'];
    const csvLines = [
      keys.join(','),
      ...records.map((r) => keys.map((k) => `"${String(r[k] ?? '').replace(/"/g, '""')}"`).join(',')),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="schoolsoul_export_${entity}.csv"`);
    return res.send(csvLines.join('\n'));
  }

  res.json({ success: true, entity, count: records.length, records });
});

attachV310PgDomainEndpoints(router, {
  domain: 'integrations',
  table: 'ss_v306_integration_configs',
  defaultRecordType: 'INTEGRATION',
});

export default router;
