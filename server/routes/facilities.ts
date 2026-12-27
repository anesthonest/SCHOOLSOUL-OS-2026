import { Router } from 'express';
import crypto from 'crypto';
import { readServerDB, writeServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  belongsToCampus,
  belongsToTenant,
  requireAuth,
  requirePermission,
  resolveTenantSchoolId,
  resolveUserCampusId,
} from '../middleware/authMiddleware';

import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v306FacilitiesAssetsRepo, requirePgOrAllowDevJson, safeSector } from '../db/relational/v306Repositories';

const router = Router();
router.use(requirePgOrAllowDevJson('facilities'));

export const MAINTENANCE_STAGES = [
  'Reported',
  'Reviewed',
  'Assigned',
  'In Progress',
  'Awaiting Parts',
  'Completed',
  'Verified',
  'Closed',
] as const;

// GET /api/facilities — Facilities, maintenance requests, preventive plans, utilities, and TVET workshop safety integration
router.get('/', requireAuth, requirePermission('Facilities Management', 'View'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    const rows = await v306FacilitiesAssetsRepo.listBySchool(pgExec, schoolId);
    return res.json({
      storage: 'POSTGRES_RELATIONAL',
      facilities: rows.filter((r: any) => r.record_type === 'FACILITY').map((r: any) => ({ id: r.id, schoolId: r.school_id, ...r.payload })),
      maintenanceRequests: rows.filter((r: any) => r.record_type === 'MAINTENANCE').map((r: any) => ({ id: r.id, schoolId: r.school_id, ...r.payload })),
      maintenancePlans: [],
      utilityReadings: [],
      workshopAssets: [],
      utilityAlerts: [],
    });
  }

  const facilities = (db.v15Facilities || []).filter(
    (f: any) => belongsToTenant(f.schoolId, schoolId) && belongsToCampus(f.campusId, userCampusId)
  );
  const maintenanceRequests = (db.v15MaintenanceRequests || []).filter(
    (m: any) => belongsToTenant(m.schoolId, schoolId) && belongsToCampus(m.campusId, userCampusId)
  );
  const maintenancePlans = (db.v15MaintenancePlans || []).filter(
    (p: any) => belongsToTenant(p.schoolId, schoolId) && belongsToCampus(p.campusId, userCampusId)
  );
  const utilityReadings = (db.v15UtilityReadings || []).filter(
    (u: any) => belongsToTenant(u.schoolId, schoolId) && belongsToCampus(u.campusId, userCampusId)
  );
  const workshopAssets = (db.tvetWorkshopAssets || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));

  // Compute genuine trend alerts from actual entered utility readings only
  const alerts: any[] = [];
  const byUtilityType: Record<string, any[]> = {};
  for (const r of utilityReadings) {
    const key = `${r.utilityType}::${r.meterNumber || 'MAIN'}`;
    byUtilityType[key] = byUtilityType[key] || [];
    byUtilityType[key].push(r);
  }
  for (const [key, list] of Object.entries(byUtilityType)) {
    if (list.length >= 2) {
      const sorted = [...list].sort((a, b) => String(b.readingDate).localeCompare(String(a.readingDate)));
      const latest = sorted[0];
      const prev = sorted[1];
      if (Number(prev.unitsConsumed || 0) > 0) {
        const pctChange = ((Number(latest.unitsConsumed || 0) - Number(prev.unitsConsumed || 0)) / Number(prev.unitsConsumed)) * 100;
        if (pctChange >= 25) {
          alerts.push({
            key,
            utilityType: latest.utilityType,
            meterNumber: latest.meterNumber,
            percentSpike: Math.round(pctChange),
            message: `${latest.utilityType} consumption spiked by ${Math.round(pctChange)}% (${prev.unitsConsumed} -> ${latest.unitsConsumed} ${latest.unit || 'units'}).`,
          });
        }
      }
    }
  }

  res.json({
    facilities,
    maintenanceRequests,
    maintenancePlans,
    utilityReadings,
    workshopAssets,
    utilityAlerts: alerts,
  });
});

// POST /api/facilities — Register facility / room / laboratory / dormitory / sanitation block
router.post('/', requireAuth, requirePermission('Facilities Management', 'Create'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { name, code, facilityType, blockOrFloor, capacity, condition, campusId } = req.body || {};

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Facility name is required.' });
  }

  const now = new Date().toISOString();
  const cond = condition || 'Good';
  const facility = {
    id: `fac-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || (campusId ? String(campusId) : undefined),
    code: code || `FAC-${String((db.v15Facilities || []).length + 101).padStart(3, '0')}`,
    name: String(name).trim(),
    facilityType: facilityType || 'Classroom',
    blockOrFloor: blockOrFloor || 'Main Block',
    capacity: Math.max(0, Number(capacity || 40)),
    condition: cond,
    allocationRestricted: cond === 'Unsafe',
    updatedAt: now,
  };

  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    await v306FacilitiesAssetsRepo.upsert(pgExec, {
      id: facility.id,
      schoolId,
      sector: safeSector(db.schoolProfile?.educationSector),
      recordType: 'FACILITY',
      name: facility.name,
      refCode: facility.code,
      status: facility.condition,
      payload: facility,
      createdBy: req.user?.id,
    });
    return res.status(201).json({ success: true, storage: 'POSTGRES_RELATIONAL', facility });
  }

  db.v15Facilities = db.v15Facilities || [];
  db.v15Facilities.unshift(facility);
  writeServerDB(db);
  res.status(201).json({ success: true, facility });
});

// PUT /api/facilities/:id — Update facility condition & safety allocation status
router.put('/:id', requireAuth, requirePermission('Facilities Management', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const facility = (db.v15Facilities || []).find((f: any) => f.id === req.params.id);
  if (!facility) return res.status(404).json({ error: 'Facility not found.' });
  if (!belongsToTenant(facility.schoolId, schoolId) || !belongsToCampus(facility.campusId, userCampusId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }

  const { condition, capacity, blockOrFloor, name } = req.body || {};
  if (name) facility.name = String(name).trim();
  if (capacity !== undefined) facility.capacity = Math.max(0, Number(capacity));
  if (blockOrFloor !== undefined) facility.blockOrFloor = blockOrFloor;
  if (condition) {
    facility.condition = condition;
    facility.allocationRestricted = condition === 'Unsafe';
  }
  facility.updatedAt = new Date().toISOString();

  writeServerDB(db);
  res.json({ success: true, facility });
});

// POST /api/facilities/:id/allocate-check — Prevent unsafe facilities from booking/allocation
router.post('/:id/allocate-check', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const facility = (db.v15Facilities || []).find((f: any) => f.id === req.params.id && belongsToTenant(f.schoolId, schoolId));
  if (!facility) return res.status(404).json({ error: 'Facility not found.' });
  if (facility.condition === 'Unsafe' || facility.allocationRestricted) {
    return res.status(409).json({
      allowed: false,
      error: `Facility '${facility.name}' is marked UNSAFE and blocked from scheduling or allocation until verified repaired.`,
      code: 'FACILITY_UNSAFE_BLOCKED',
    });
  }
  res.json({ allowed: true, facility });
});

// POST /api/facilities/maintenance — Report maintenance issue (supports facility, V15 asset, or TVET workshop equipment)
router.post('/maintenance', requireAuth, requirePermission('Facilities Management', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { facilityId, assetId, workshopAssetId, title, description, priority } = req.body || {};

  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: 'Maintenance issue title is required.' });
  }

  let facilityName = '';
  let effectiveCampus = userCampusId || undefined;
  if (facilityId) {
    const fac = (db.v15Facilities || []).find((f: any) => f.id === facilityId && belongsToTenant(f.schoolId, schoolId));
    if (fac) {
      facilityName = fac.name;
      effectiveCampus = fac.campusId || effectiveCampus;
    }
  }

  const now = new Date().toISOString();
  const ticket = {
    id: `mnt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: effectiveCampus,
    ticketCode: `MNT-${new Date().getFullYear()}-${String((db.v15MaintenanceRequests || []).length + 101).padStart(4, '0')}`,
    facilityId: facilityId || undefined,
    facilityName: facilityName || undefined,
    assetId: assetId || undefined,
    workshopAssetId: workshopAssetId || undefined,
    title: String(title).trim(),
    description: description || '',
    priority: priority || 'Medium',
    stage: 'Reported',
    reportedByUserId: req.user?.id || 'system',
    reportedByName: req.user?.fullName || req.user?.username || 'Staff',
    reopenCount: 0,
    history: [{ stage: 'Reported', actor: req.user?.fullName || req.user?.username, timestamp: now }],
    updatedAt: now,
  };

  db.v15MaintenanceRequests = db.v15MaintenanceRequests || [];
  db.v15MaintenanceRequests.unshift(ticket);
  writeServerDB(db);
  res.status(201).json({ success: true, maintenanceRequest: ticket });
});

// POST /api/facilities/maintenance/:id/transition — 8-stage workflow + Reopen
router.post('/maintenance/:id/transition', requireAuth, requirePermission('Facilities Management', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { targetStage, assignedToName, partsUsed, repairCostUGX, notes, action } = req.body || {};

  const m = (db.v15MaintenanceRequests || []).find((r: any) => r.id === req.params.id || r.ticketCode === req.params.id);
  if (!m) return res.status(404).json({ error: 'Maintenance request not found.' });
  if (!belongsToTenant(m.schoolId, schoolId) || !belongsToCampus(m.campusId, userCampusId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }

  const now = new Date().toISOString();
  if (action === 'reopen') {
    if (m.stage !== 'Closed' && m.stage !== 'Verified') {
      return res.status(400).json({ error: 'Only Verified or Closed work orders can be reopened.' });
    }
    m.stage = 'In Progress';
    m.reopenCount = (m.reopenCount || 0) + 1;
    m.updatedAt = now;
    m.history = m.history || [];
    m.history.push({ stage: 'Reopened -> In Progress', actor: req.user?.fullName || req.user?.username, notes, timestamp: now });
    writeServerDB(db);
    return res.json({ success: true, maintenanceRequest: m });
  }

  if (!MAINTENANCE_STAGES.includes(targetStage)) {
    return res.status(400).json({ error: `Invalid stage '${targetStage}'.` });
  }

  m.stage = targetStage;
  if (assignedToName) m.assignedToName = String(assignedToName).trim();
  if (partsUsed !== undefined) m.partsUsed = String(partsUsed);
  if (repairCostUGX !== undefined) m.repairCostUGX = Math.max(0, Number(repairCostUGX));
  m.updatedAt = now;
  m.history = m.history || [];
  m.history.push({ stage: targetStage, actor: req.user?.fullName || req.user?.username, notes, timestamp: now });

  // Clear unsafe status once Verified or Closed
  if ((targetStage === 'Verified' || targetStage === 'Closed') && m.facilityId) {
    const fac = (db.v15Facilities || []).find((f: any) => f.id === m.facilityId && belongsToTenant(f.schoolId, schoolId));
    if (fac && fac.condition === 'Unsafe') {
      fac.condition = 'Good';
      fac.allocationRestricted = false;
      fac.updatedAt = now;
    }
  }
  if ((targetStage === 'Verified' || targetStage === 'Closed') && m.workshopAssetId) {
    const tAsset = (db.tvetWorkshopAssets || []).find((a: any) => a.id === m.workshopAssetId && belongsToTenant(a.schoolId, schoolId));
    if (tAsset) {
      tAsset.condition = 'Good';
      tAsset.lastSafetyInspection = now.slice(0, 10);
      tAsset.updatedAt = now;
    }
  }

  writeServerDB(db);
  res.json({ success: true, maintenanceRequest: m });
});

// POST /api/facilities/plans — Preventive maintenance plan linked to facility or TVET workshop machinery
router.post('/plans', requireAuth, requirePermission('Facilities Management', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { title, facilityId, workshopAssetId, frequencyDays, nextDueDate, assignedTechnician } = req.body || {};

  if (!title) return res.status(400).json({ error: 'Preventive maintenance plan title is required.' });

  if (workshopAssetId) {
    const tAsset = (db.tvetWorkshopAssets || []).find((a: any) => a.id === workshopAssetId && belongsToTenant(a.schoolId, schoolId));
    if (tAsset && tAsset.condition === 'Out of Service' && req.body?.purpose === 'Operation') {
      return res.status(409).json({
        error: `TVET asset '${tAsset.itemName}' is 'Out of Service' and blocked from active practical assignment.`,
        code: 'WORKSHOP_ASSET_OUT_OF_SERVICE',
      });
    }
  }

  const now = new Date().toISOString();
  const plan = {
    id: `pmp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || undefined,
    title: String(title).trim(),
    facilityId: facilityId || undefined,
    workshopAssetId: workshopAssetId || undefined,
    frequencyDays: Math.max(1, Number(frequencyDays || 30)),
    nextDueDate: nextDueDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    assignedTechnician: assignedTechnician || 'Maintenance Team',
    status: 'Scheduled',
    createdAt: now,
  };

  db.v15MaintenancePlans = db.v15MaintenancePlans || [];
  db.v15MaintenancePlans.unshift(plan);
  writeServerDB(db);
  res.status(201).json({ success: true, plan });
});

// POST /api/facilities/utilities — Enter real utility meter reading & cost (zero fabricated readings)
router.post('/utilities', requireAuth, requirePermission('Facilities Management', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { utilityType, meterNumber, readingDate, unitsConsumed, unit, costUGX, notes } = req.body || {};

  if (!utilityType || unitsConsumed === undefined || Number(unitsConsumed) < 0) {
    return res.status(400).json({ error: 'Valid utilityType and non-negative unitsConsumed are required.' });
  }

  const now = new Date().toISOString();
  const reading = {
    id: `utl-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || undefined,
    utilityType,
    meterNumber: meterNumber || 'MAIN-METER',
    readingDate: readingDate || now.slice(0, 10),
    unitsConsumed: Number(unitsConsumed),
    unit: unit || (utilityType === 'Water' ? 'm³' : utilityType === 'Electricity' ? 'kWh' : 'Liters'),
    costUGX: Math.max(0, Number(costUGX || 0)),
    notes: notes || '',
    recordedBy: req.user?.fullName || req.user?.username || 'Facilities Manager',
    createdAt: now,
  };

  db.v15UtilityReadings = db.v15UtilityReadings || [];
  db.v15UtilityReadings.unshift(reading);
  writeServerDB(db);
  res.status(201).json({ success: true, reading });
});

export default router;
