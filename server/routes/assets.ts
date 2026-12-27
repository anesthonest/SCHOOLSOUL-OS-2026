import { Router } from 'express';
import crypto from 'crypto';
import { readServerDB, writeServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  belongsToCampus,
  belongsToTenant,
  getEffectiveRolesForRequest,
  hasServerPermission,
  requireAuth,
  requirePermission,
  resolveTenantSchoolId,
  resolveUserCampusId,
} from '../middleware/authMiddleware';

import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v306FacilitiesAssetsRepo, requirePgOrAllowDevJson, safeSector } from '../db/relational/v306Repositories';

const router = Router();
router.use(requirePgOrAllowDevJson('assets'));

export const V15_ASSET_STAGES = [
  'Requested',
  'Approved',
  'Purchased',
  'Received',
  'Registered',
  'Assigned',
  'In use',
  'Under maintenance',
  'Transferred',
  'Retired',
  'Disposed',
] as const;

const ALLOWED_STAGE_TRANSITIONS: Record<string, string[]> = {
  Requested: ['Approved', 'Disposed'],
  Approved: ['Purchased', 'Registered', 'Disposed'],
  Purchased: ['Received', 'Registered'],
  Received: ['Registered', 'Assigned'],
  Registered: ['Assigned', 'In use', 'Under maintenance', 'Transferred', 'Retired'],
  Assigned: ['In use', 'Under maintenance', 'Transferred', 'Retired'],
  'In use': ['Under maintenance', 'Transferred', 'Retired'],
  'Under maintenance': ['In use', 'Transferred', 'Retired', 'Disposed'],
  Transferred: ['Assigned', 'In use', 'Under maintenance', 'Retired'],
  Retired: ['Disposed', 'Under maintenance'],
  Disposed: [],
};

// GET /api/assets — List assets, recent events, and inventory summary (tenant + campus scoped)
router.get('/', requireAuth, requirePermission('Asset & Inventory', 'View'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    const rows = await v306FacilitiesAssetsRepo.listBySchool(pgExec, schoolId);
    const assets = rows.filter((r: any) => r.record_type === 'ASSET').map((r: any) => ({ id: r.id, schoolId: r.school_id, ...r.payload }));
    const inventory = rows.filter((r: any) => r.record_type === 'INVENTORY').map((r: any) => ({ id: r.id, schoolId: r.school_id, ...r.payload }));
    return res.json({
      storage: 'POSTGRES_RELATIONAL',
      assets,
      events: [],
      inventory,
      movements: [],
      summary: { totalAssets: assets.length, totalAssetValueUGX: 0, underMaintenanceCount: 0, totalInventoryItems: inventory.length, lowStockCount: 0, expiringSoonCount: 0 },
    });
  }

  const assets = (db.v15Assets || []).filter(
    (a: any) => belongsToTenant(a.schoolId, schoolId) && belongsToCampus(a.campusId, userCampusId)
  );
  const events = (db.v15AssetEvents || [])
    .filter((e: any) => belongsToTenant(e.schoolId, schoolId) && belongsToCampus(e.campusId, userCampusId))
    .slice(0, 100);
  const inventory = (db.v15InventoryItems || []).filter(
    (i: any) => belongsToTenant(i.schoolId, schoolId) && belongsToCampus(i.campusId, userCampusId)
  );
  const movements = (db.v15StockMovements || [])
    .filter((m: any) => belongsToTenant(m.schoolId, schoolId) && belongsToCampus(m.campusId, userCampusId))
    .slice(0, 100);

  const nowIso = new Date().toISOString().slice(0, 10);
  const totalAssetValueUGX = assets
    .filter((a: any) => a.lifecycleStage !== 'Disposed')
    .reduce((sum: number, a: any) => sum + Number(a.purchaseCostUGX || 0), 0);
  const underMaintenanceCount = assets.filter((a: any) => a.lifecycleStage === 'Under maintenance').length;
  const lowStockCount = inventory.filter((i: any) => Number(i.quantityOnHand || 0) <= Number(i.reorderLevel || 0)).length;
  const expiringSoonCount = inventory.filter(
    (i: any) => i.expiryDate && String(i.expiryDate).slice(0, 10) <= new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) && String(i.expiryDate) >= nowIso
  ).length;

  res.json({
    assets,
    events,
    inventory,
    movements,
    summary: {
      totalAssets: assets.length,
      totalAssetValueUGX,
      underMaintenanceCount,
      totalInventoryItems: inventory.length,
      lowStockCount,
      expiringSoonCount,
    },
  });
});

// POST /api/assets — Register new institutional asset
router.post('/', requireAuth, requirePermission('Asset & Inventory', 'Create'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const {
    name,
    category,
    lifecycleStage,
    department,
    location,
    custodianUserId,
    custodianName,
    serialNumber,
    purchaseCostUGX,
    purchaseDate,
    warrantyExpiry,
    condition,
    campusId,
  } = req.body || {};

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Asset name is required.' });
  }
  const stage = V15_ASSET_STAGES.includes(lifecycleStage) ? lifecycleStage : 'Registered';
  const effectiveCampusId = userCampusId || (campusId ? String(campusId) : undefined);
  const now = new Date().toISOString();
  const id = `ast-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const assetCode = `AST-${new Date().getFullYear()}-${String((db.v15Assets || []).length + 101).padStart(4, '0')}`;
  const qrPayload = `SCHOOLSOUL:ASSET:${schoolId}:${assetCode}:${id}`;

  const asset = {
    id,
    schoolId,
    campusId: effectiveCampusId,
    assetCode,
    qrPayload,
    name: String(name).trim(),
    category: category || 'ICT & Computers',
    lifecycleStage: stage,
    department: department || 'Administration',
    location: location || 'Main Store',
    custodianUserId: custodianUserId || req.user?.id,
    custodianName: custodianName || req.user?.fullName || req.user?.username || 'Asset Custodian',
    serialNumber: serialNumber || '',
    purchaseCostUGX: Math.max(0, Number(purchaseCostUGX || 0)),
    purchaseDate: purchaseDate || now.slice(0, 10),
    warrantyExpiry: warrantyExpiry || undefined,
    condition: condition || 'Good',
    createdAt: now,
    updatedAt: now,
  };

  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    await v306FacilitiesAssetsRepo.upsert(pgExec, {
      id: asset.id,
      schoolId,
      sector: safeSector(db.schoolProfile?.educationSector),
      recordType: 'ASSET',
      name: asset.name,
      refCode: asset.assetCode,
      status: asset.lifecycleStage,
      payload: asset,
      createdBy: req.user?.id,
    });
    return res.status(201).json({ success: true, storage: 'POSTGRES_RELATIONAL', asset });
  }

  db.v15Assets = db.v15Assets || [];
  db.v15Assets.unshift(asset);

  db.v15AssetEvents = db.v15AssetEvents || [];
  db.v15AssetEvents.unshift({
    id: `ast-evt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: effectiveCampusId,
    assetId: asset.id,
    assetCode: asset.assetCode,
    eventType: 'Lifecycle Transition',
    toStage: stage,
    notes: `Asset registered at stage '${stage}'`,
    performedByUserId: req.user?.id || 'system',
    performedByName: req.user?.fullName || req.user?.username || 'System',
    timestamp: now,
  });

  db.auditLogs.unshift({
    id: `audit-${Date.now()}`,
    timestamp: now,
    userId: req.user?.id,
    username: req.user?.username,
    userRole: req.user?.role,
    action: 'V15_ASSET_CREATED',
    details: `Registered asset ${asset.assetCode} (${asset.name}) at stage ${stage}`,
  });

  writeServerDB(db);
  res.status(201).json({ success: true, asset });
});

// POST /api/assets/:id/transition — Validated 11-stage asset lifecycle transition
router.post('/:id/transition', requireAuth, requirePermission('Asset & Inventory', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { id } = req.params;
  const { targetStage, location, custodianName, department, condition, notes, eventType } = req.body || {};

  const asset = (db.v15Assets || []).find((a: any) => a.id === id || a.assetCode === id);
  if (!asset) return res.status(404).json({ error: 'Asset not found.' });
  if (!belongsToTenant(asset.schoolId, schoolId)) {
    return res.status(403).json({ error: 'Tenant isolation violation: cannot access external asset.' });
  }
  if (!belongsToCampus(asset.campusId, userCampusId)) {
    return res.status(403).json({ error: 'Campus isolation violation: asset belongs to another campus.' });
  }

  if (!targetStage || !V15_ASSET_STAGES.includes(targetStage)) {
    return res.status(400).json({ error: `Invalid target lifecycle stage '${targetStage}'.` });
  }

  const allowedNext = ALLOWED_STAGE_TRANSITIONS[asset.lifecycleStage] || [];
  if (asset.lifecycleStage !== targetStage && !allowedNext.includes(targetStage)) {
    return res.status(400).json({
      error: `Invalid lifecycle transition from '${asset.lifecycleStage}' to '${targetStage}'. Allowed: ${allowedNext.join(', ') || 'None (Disposed)'}`,
      code: 'INVALID_LIFECYCLE_TRANSITION',
    });
  }

  // Disposal or approval requires elevated permission
  if (targetStage === 'Approved' || targetStage === 'Disposed' || targetStage === 'Retired') {
    const roles = getEffectiveRolesForRequest(req, db);
    const canApproveOrDispose = roles.some(
      (r) => hasServerPermission(db, r, 'Asset & Inventory', 'Approve') || hasServerPermission(db, r, 'Procurement', 'Approve')
    );
    if (!canApproveOrDispose) {
      return res.status(403).json({
        error: `Authorization denied: Stage '${targetStage}' requires Asset/Procurement approval authority.`,
      });
    }
  }

  const fromStage = asset.lifecycleStage;
  const now = new Date().toISOString();
  asset.lifecycleStage = targetStage;
  if (location) asset.location = String(location).trim();
  if (custodianName) asset.custodianName = String(custodianName).trim();
  if (department) asset.department = String(department).trim();
  if (condition) asset.condition = condition;
  if (targetStage === 'Disposed') asset.condition = 'Disposed';
  asset.updatedAt = now;

  const computedEventType =
    eventType ||
    (targetStage === 'Transferred' ? 'Transfer' : targetStage === 'Disposed' ? 'Disposal' : 'Lifecycle Transition');

  db.v15AssetEvents = db.v15AssetEvents || [];
  const evt = {
    id: `ast-evt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: asset.campusId,
    assetId: asset.id,
    assetCode: asset.assetCode,
    eventType: computedEventType,
    fromStage,
    toStage: targetStage,
    notes: notes || `${fromStage} -> ${targetStage}`,
    performedByUserId: req.user?.id || 'system',
    performedByName: req.user?.fullName || req.user?.username || 'System',
    timestamp: now,
  };
  db.v15AssetEvents.unshift(evt);

  db.auditLogs.unshift({
    id: `audit-${Date.now()}`,
    timestamp: now,
    userId: req.user?.id,
    username: req.user?.username,
    userRole: req.user?.role,
    action: `V15_ASSET_${computedEventType.toUpperCase().replace(/\s+/g, '_')}`,
    details: `${asset.assetCode}: ${fromStage} -> ${targetStage}${notes ? ` (${notes})` : ''}`,
  });

  writeServerDB(db);
  res.json({ success: true, asset, event: evt });
});

// POST /api/assets/:id/qr-action — Scoped QR/barcode scan action (authenticated + permissioned)
router.post('/:id/qr-action', requireAuth, requirePermission('Asset & Inventory', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { id } = req.params;
  const { action, notes, newLocation, newCustodian } = req.body || {};

  const asset = (db.v15Assets || []).find((a: any) => a.id === id || a.assetCode === id || a.qrPayload === id);
  if (!asset) return res.status(404).json({ error: 'QR asset record not found.' });
  if (!belongsToTenant(asset.schoolId, schoolId)) {
    return res.status(403).json({ error: 'Tenant isolation violation on QR scan.' });
  }
  if (!belongsToCampus(asset.campusId, userCampusId)) {
    return res.status(403).json({ error: 'Campus isolation violation: QR asset belongs to another campus.' });
  }

  const now = new Date().toISOString();
  const roles = getEffectiveRolesForRequest(req, db);

  if (action === 'lookup') {
    return res.json({ success: true, asset });
  }

  if (action === 'transfer') {
    const canEdit = roles.some((r) => hasServerPermission(db, r, 'Asset & Inventory', 'Edit'));
    if (!canEdit) {
      return res.status(403).json({ error: 'Permission Denied: Transfer via QR requires Edit permission on Asset & Inventory.' });
    }
    const prevStage = asset.lifecycleStage;
    asset.lifecycleStage = 'Transferred';
    if (newLocation) asset.location = String(newLocation).trim();
    if (newCustodian) asset.custodianName = String(newCustodian).trim();
    asset.updatedAt = now;

    const evt = {
      id: `ast-evt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      campusId: asset.campusId,
      assetId: asset.id,
      assetCode: asset.assetCode,
      eventType: 'Transfer',
      fromStage: prevStage,
      toStage: 'Transferred',
      notes: notes || `QR Transfer to ${asset.location}`,
      performedByUserId: req.user?.id || 'system',
      performedByName: req.user?.fullName || req.user?.username || 'Staff',
      timestamp: now,
    };
    db.v15AssetEvents = db.v15AssetEvents || [];
    db.v15AssetEvents.unshift(evt);
    writeServerDB(db);
    return res.json({ success: true, asset, event: evt });
  }

  if (action === 'report_fault') {
    asset.lifecycleStage = 'Under maintenance';
    asset.condition = 'Needs Maintenance';
    asset.updatedAt = now;
    const evt = {
      id: `ast-evt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      campusId: asset.campusId,
      assetId: asset.id,
      assetCode: asset.assetCode,
      eventType: 'Fault Report',
      toStage: 'Under maintenance',
      notes: notes || 'Fault reported via QR asset scan.',
      performedByUserId: req.user?.id || 'system',
      performedByName: req.user?.fullName || req.user?.username || 'Staff',
      timestamp: now,
    };
    db.v15AssetEvents = db.v15AssetEvents || [];
    db.v15AssetEvents.unshift(evt);
    writeServerDB(db);
    return res.json({ success: true, asset, event: evt });
  }

  // Default: 'inspect'
  const evt = {
    id: `ast-evt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: asset.campusId,
    assetId: asset.id,
    assetCode: asset.assetCode,
    eventType: 'QR Inspection',
    notes: notes || `Verified in place at ${asset.location}`,
    performedByUserId: req.user?.id || 'system',
    performedByName: req.user?.fullName || req.user?.username || 'Inspector',
    timestamp: now,
  };
  db.v15AssetEvents = db.v15AssetEvents || [];
  db.v15AssetEvents.unshift(evt);
  writeServerDB(db);
  return res.json({ success: true, asset, event: evt });
});

// GET /api/assets/inventory — List consumables & inventory movements
router.get('/inventory', requireAuth, requirePermission('Asset & Inventory', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);

  const items = (db.v15InventoryItems || []).filter(
    (i: any) => belongsToTenant(i.schoolId, schoolId) && belongsToCampus(i.campusId, userCampusId)
  );
  const movements = (db.v15StockMovements || [])
    .filter((m: any) => belongsToTenant(m.schoolId, schoolId) && belongsToCampus(m.campusId, userCampusId))
    .slice(0, 150);

  res.json({ items, movements });
});

// POST /api/assets/inventory — Register inventory SKU
router.post('/inventory', requireAuth, requirePermission('Asset & Inventory', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { name, category, unit, quantityOnHand, reorderLevel, unitCostUGX, storeLocation, expiryDate, campusId } = req.body || {};

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Inventory item name is required.' });
  }
  const initialQty = Number(quantityOnHand || 0);
  if (initialQty < 0) {
    return res.status(400).json({ error: 'Initial stock quantity cannot be negative.' });
  }

  const now = new Date().toISOString();
  const item = {
    id: `inv-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || (campusId ? String(campusId) : undefined),
    itemCode: `SKU-${String((db.v15InventoryItems || []).length + 101).padStart(4, '0')}`,
    name: String(name).trim(),
    category: category || 'Office Supplies',
    unit: unit || 'Pieces',
    quantityOnHand: initialQty,
    reorderLevel: Math.max(0, Number(reorderLevel || 5)),
    unitCostUGX: Math.max(0, Number(unitCostUGX || 0)),
    storeLocation: storeLocation || 'Central Stores',
    expiryDate: expiryDate || undefined,
    updatedAt: now,
  };

  db.v15InventoryItems = db.v15InventoryItems || [];
  db.v15InventoryItems.unshift(item);
  writeServerDB(db);
  res.status(201).json({ success: true, item });
});

// POST /api/assets/inventory/:id/movement — Stock receipt, issue, transfer, adjustment, wastage, reconciliation with strict non-negative guard
router.post('/inventory/:id/movement', requireAuth, requirePermission('Asset & Inventory', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { id } = req.params;
  const { movementType, quantity, department, reason, countedPhysicalStock } = req.body || {};

  const item = (db.v15InventoryItems || []).find((i: any) => i.id === id || i.itemCode === id);
  if (!item) return res.status(404).json({ error: 'Inventory item not found.' });
  if (!belongsToTenant(item.schoolId, schoolId)) {
    return res.status(403).json({ error: 'Tenant isolation violation.' });
  }
  if (!belongsToCampus(item.campusId, userCampusId)) {
    return res.status(403).json({ error: 'Campus isolation violation.' });
  }

  const validTypes = ['Receipt', 'Issue', 'Transfer', 'Adjustment', 'Wastage', 'Reconciliation'];
  if (!validTypes.includes(movementType)) {
    return res.status(400).json({ error: `Invalid movementType. Allowed: ${validTypes.join(', ')}` });
  }

  const prevStock = Number(item.quantityOnHand || 0);
  let delta = Number(quantity || 0);

  if (movementType === 'Reconciliation') {
    const physical = Number(countedPhysicalStock);
    if (Number.isNaN(physical) || physical < 0) {
      return res.status(400).json({ error: 'Physical stock count must be a non-negative number.' });
    }
    delta = physical - prevStock;
  } else if (movementType === 'Issue' || movementType === 'Transfer' || movementType === 'Wastage') {
    if (delta <= 0) {
      return res.status(400).json({ error: `${movementType} quantity must be greater than zero.` });
    }
    delta = -delta;
  } else if (movementType === 'Receipt') {
    if (delta <= 0) {
      return res.status(400).json({ error: 'Receipt quantity must be greater than zero.' });
    }
  }

  const nextStock = prevStock + delta;
  if (nextStock < 0) {
    return res.status(400).json({
      error: `Insufficient stock: Available '${item.name}' stock is ${prevStock} ${item.unit}, cannot deduct ${Math.abs(delta)}.`,
      code: 'INSUFFICIENT_STOCK',
    });
  }

  const now = new Date().toISOString();
  item.quantityOnHand = nextStock;
  item.updatedAt = now;

  const movement = {
    id: `mov-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: item.campusId,
    itemId: item.id,
    itemName: item.name,
    movementType,
    quantityDelta: delta,
    previousStock: prevStock,
    newStock: nextStock,
    department: department || 'General',
    reason: reason || movementType,
    performedBy: req.user?.fullName || req.user?.username || 'Storekeeper',
    timestamp: now,
  };

  db.v15StockMovements = db.v15StockMovements || [];
  db.v15StockMovements.unshift(movement);
  writeServerDB(db);
  res.json({ success: true, item, movement });
});

export default router;
