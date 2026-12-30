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
import { v306PartnershipsRepo, requirePgOrAllowDevJson, safeSector } from '../db/relational/v306Repositories';

const router = Router();
router.use(requireAuth);
router.use(requirePgOrAllowDevJson('partnerships'));

// GET /api/partnerships — Partnerships, employer placements, sponsor commitments, and multi-campus boundaries
router.get('/', requirePermission('Partnerships & Ecosystem', 'View'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    const rows = await v306PartnershipsRepo.listBySchool(pgExec, schoolId);
    return res.json({
      success: true,
      storage: 'POSTGRES_RELATIONAL',
      partnerships: rows.filter((r: any) => r.record_type === 'PARTNERSHIP').map((r: any) => ({ id: r.id, schoolId: r.school_id, ...r.payload })),
      employerPlacements: rows.filter((r: any) => r.record_type === 'PLACEMENT').map((r: any) => ({ id: r.id, schoolId: r.school_id, ...r.payload })),
      sponsorCommitments: rows.filter((r: any) => r.record_type === 'SPONSOR_COMMITMENT').map((r: any) => ({ id: r.id, schoolId: r.school_id, ...r.payload })),
      campuses: [],
      multiCampusGovernance: { mode: 'SINGLE_INSTITUTION', centralizedFinance: true, centralizedPolicy: true, campusLocalAssetControl: true },
      currentUserCampusId: userCampusId,
    });
  }

  const partnerships = (db.v15Partnerships || []).filter(
    (p: any) => belongsToTenant(p.schoolId, schoolId) && belongsToCampus(p.campusId, userCampusId)
  );
  const employerPlacements = (db.v15EmployerPlacements || []).filter(
    (e: any) => belongsToTenant(e.schoolId, schoolId) && belongsToCampus(e.campusId, userCampusId)
  );
  const sponsorCommitments = (db.v15SponsorCommitments || []).filter(
    (s: any) => belongsToTenant(s.schoolId, schoolId) && belongsToCampus(s.campusId, userCampusId)
  );
  const campuses = (db.campuses || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));

  const tenantGov =
    (db as any).tenantSettings?.[schoolId]?.multiCampusGovernance ??
    (db.schoolProfile?.id === schoolId ? db.settings?.multiCampusGovernance : undefined);

  res.json({
    success: true,
    partnerships,
    employerPlacements,
    sponsorCommitments,
    campuses,
    multiCampusGovernance: tenantGov || {
      mode: campuses.length > 1 ? 'MULTI_CAMPUS' : 'SINGLE_INSTITUTION',
      centralizedFinance: true,
      centralizedPolicy: true,
      campusLocalAssetControl: true,
    },
    currentUserCampusId: userCampusId,
  });
});

// POST /api/partnerships — Register university, employer, NGO, supplier, or donor partner
router.post('/', requirePermission('Partnerships & Ecosystem', 'Create'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { partnerName, partnerType, contactName, contactEmail, agreementStatus, startDate, endDate, notes, campusId } = req.body || {};

  if (!partnerName || !String(partnerName).trim()) {
    return res.status(400).json({ error: 'Partner name is required.' });
  }

  const now = new Date().toISOString();
  const partner = {
    id: `ptr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || (campusId ? String(campusId) : undefined),
    partnerName: String(partnerName).trim(),
    partnerType: partnerType || 'Employer',
    contactName: contactName || '',
    contactEmail: contactEmail || '',
    agreementStatus: agreementStatus || 'Active',
    startDate: startDate || now.slice(0, 10),
    endDate: endDate || undefined,
    notes: notes || '',
    createdBy: req.user?.fullName || req.user?.username,
    createdAt: now,
  };

  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    await v306PartnershipsRepo.upsert(pgExec, {
      id: partner.id,
      schoolId,
      sector: safeSector(db.schoolProfile?.educationSector),
      recordType: 'PARTNERSHIP',
      partnerName: partner.partnerName,
      status: partner.agreementStatus,
      payload: partner,
      createdBy: req.user?.id,
    });
    return res.status(201).json({ success: true, storage: 'POSTGRES_RELATIONAL', partnership: partner });
  }

  db.v15Partnerships = db.v15Partnerships || [];
  db.v15Partnerships.unshift(partner);
  writeServerDB(db);
  res.status(201).json({ success: true, partnership: partner });
});

// POST /api/partnerships/placements — Create employer internship/attachment placement
router.post('/placements', requirePermission('Partnerships & Ecosystem', 'Create'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { partnershipId, employerName, programmeOrTrade, slotsAvailable, coordinatorName, stipendUGX, campusId } = req.body || {};

  if (!employerName || !programmeOrTrade) {
    return res.status(400).json({ error: 'Employer name and programme/trade focus are required.' });
  }

  const now = new Date().toISOString();
  const placement = {
    id: `emp-plc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || (campusId ? String(campusId) : undefined),
    partnershipId: partnershipId || undefined,
    employerName: String(employerName).trim(),
    programmeOrTrade: String(programmeOrTrade).trim(),
    slotsAvailable: Math.max(1, Number(slotsAvailable || 5)),
    coordinatorName: coordinatorName || req.user?.fullName || 'Placement Officer',
    stipendUGX: Math.max(0, Number(stipendUGX || 0)),
    status: 'Open for Matching',
    createdAt: now,
  };

  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    await v306PartnershipsRepo.upsert(pgExec, {
      id: placement.id,
      schoolId,
      sector: safeSector(db.schoolProfile?.educationSector),
      recordType: 'PLACEMENT',
      partnerName: placement.employerName,
      status: placement.status,
      payload: placement,
      createdBy: req.user?.id,
    });
    return res.status(201).json({ success: true, storage: 'POSTGRES_RELATIONAL', placement });
  }

  db.v15EmployerPlacements = db.v15EmployerPlacements || [];
  db.v15EmployerPlacements.unshift(placement);
  writeServerDB(db);
  res.status(201).json({ success: true, placement });
});

// POST /api/partnerships/sponsors — Register institutional sponsor/bursary commitment
router.post('/sponsors', requirePermission('Partnerships & Ecosystem', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { sponsorName, commitmentTitle, totalCommittedUGX, disbursedUGX, renewalDate, beneficiariesCount, campusId } = req.body || {};

  if (!sponsorName || !commitmentTitle) {
    return res.status(400).json({ error: 'Sponsor name and commitment title are required.' });
  }

  const now = new Date().toISOString();
  const commitment = {
    id: `spn-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || (campusId ? String(campusId) : undefined),
    sponsorName: String(sponsorName).trim(),
    commitmentTitle: String(commitmentTitle).trim(),
    totalCommittedUGX: Math.max(0, Number(totalCommittedUGX || 0)),
    disbursedUGX: Math.max(0, Number(disbursedUGX || 0)),
    beneficiariesCount: Math.max(0, Number(beneficiariesCount || 0)),
    renewalDate: renewalDate || undefined,
    status: 'Active',
    createdAt: now,
  };

  db.v15SponsorCommitments = db.v15SponsorCommitments || [];
  db.v15SponsorCommitments.unshift(commitment);
  writeServerDB(db);
  res.status(201).json({ success: true, commitment });
});

// PUT /api/partnerships/multi-campus-governance — Configure centralized vs campus-controlled settings
router.put('/multi-campus-governance', requirePermission('Campus Control', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const userCampusId = resolveUserCampusId(req, db);
  if (userCampusId) {
    return res.status(403).json({
      error: 'Campus-bound accounts cannot modify central multi-campus governance policy.',
    });
  }
  const schoolId = resolveTenantSchoolId(req, db);
  const { mode, centralizedFinance, centralizedPolicy, campusLocalAssetControl } = req.body || {};
  const governance = {
    mode: mode === 'MULTI_CAMPUS' ? 'MULTI_CAMPUS' : 'SINGLE_INSTITUTION',
    centralizedFinance: centralizedFinance !== undefined ? Boolean(centralizedFinance) : true,
    centralizedPolicy: centralizedPolicy !== undefined ? Boolean(centralizedPolicy) : true,
    campusLocalAssetControl: campusLocalAssetControl !== undefined ? Boolean(campusLocalAssetControl) : true,
    updatedAt: new Date().toISOString(),
  };
  (db as any).tenantSettings = (db as any).tenantSettings || {};
  (db as any).tenantSettings[schoolId] = (db as any).tenantSettings[schoolId] || {};
  (db as any).tenantSettings[schoolId].multiCampusGovernance = governance;
  if (db.schoolProfile?.id === schoolId) {
    db.settings = db.settings || {};
    db.settings.multiCampusGovernance = governance;
  }
  writeServerDB(db);
  res.json({ success: true, multiCampusGovernance: governance });
});

export default router;
