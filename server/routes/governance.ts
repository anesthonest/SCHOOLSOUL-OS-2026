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
import { v306GovernanceRepo, requirePgOrAllowDevJson } from '../db/relational/v306Repositories';

const router = Router();
router.use(requireAuth);
router.use(requirePgOrAllowDevJson('governance'));

// GET /api/governance/overview — Committees, meetings, strategic plans, decisions, risks, incidents (safeguarding omitted unless permitted!)
router.get('/overview', requirePermission('Governance & Risk', 'View'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    const rows = await v306GovernanceRepo.listBySchool(pgExec, schoolId);
    return res.json({
      success: true,
      storage: 'POSTGRES_RELATIONAL',
      committees: rows.filter((r: any) => r.record_type === 'GOVERNANCE').map((r: any) => ({ id: r.id, schoolId: r.school_id, ...r.payload })),
      meetings: [],
      strategicPlans: [],
      decisions: [],
      risks: rows.filter((r: any) => r.record_type === 'RISK').map((r: any) => ({ id: r.id, schoolId: r.school_id, ...r.payload })),
      incidents: [],
      safeguardingCases: [],
      canViewSafeguarding: false,
      schoolSoulRules: [],
    });
  }
  const userCampusId = resolveUserCampusId(req, db);
  const roles = getEffectiveRolesForRequest(req, db);
  const canViewSafeguarding = roles.some((r) => hasServerPermission(db, r, 'Safeguarding Confidential', 'View'));

  const committees = (db.v15Committees || []).filter(
    (c: any) => belongsToTenant(c.schoolId, schoolId) && belongsToCampus(c.campusId, userCampusId)
  );
  const meetings = (db.v15Meetings || []).filter(
    (m: any) => belongsToTenant(m.schoolId, schoolId) && belongsToCampus(m.campusId, userCampusId)
  );
  const strategicPlans = (db.v15StrategicPlans || []).filter(
    (p: any) => belongsToTenant(p.schoolId, schoolId) && belongsToCampus(p.campusId, userCampusId)
  );
  const decisions = (db.v15GovernanceDecisions || []).filter(
    (d: any) => belongsToTenant(d.schoolId, schoolId) && belongsToCampus(d.campusId, userCampusId)
  );
  const risks = (db.v15RiskRegister || []).filter(
    (r: any) => belongsToTenant(r.schoolId, schoolId) && belongsToCampus(r.campusId, userCampusId)
  );
  const incidents = (db.v15IncidentReports || []).filter(
    (i: any) => belongsToTenant(i.schoolId, schoolId) && belongsToCampus(i.campusId, userCampusId)
  );
  const safeguardingCases = canViewSafeguarding
    ? (db.v15SafeguardingCases || []).filter(
        (c: any) => belongsToTenant(c.schoolId, schoolId) && belongsToCampus(c.campusId, userCampusId)
      )
    : [];
  const schoolSoulRules = (db.schoolRegulations || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));

  res.json({
    success: true,
    committees,
    meetings,
    strategicPlans,
    decisions,
    risks,
    incidents,
    safeguardingCases,
    canViewSafeguarding,
    schoolSoulRules,
  });
});

// POST /api/governance/committees
router.post('/committees', requirePermission('Governance & Risk', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { name, mandate, chairName, members } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Committee name is required.' });

  const now = new Date().toISOString();
  const committee = {
    id: `cmt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || undefined,
    name: String(name).trim(),
    mandate: mandate || '',
    chairName: chairName || req.user?.fullName || 'Chair',
    members: Array.isArray(members) ? members : [],
    status: 'Active',
    createdAt: now,
  };
  db.v15Committees = db.v15Committees || [];
  db.v15Committees.unshift(committee);
  writeServerDB(db);
  res.status(201).json({ success: true, committee });
});

// POST /api/governance/meetings
router.post('/meetings', requirePermission('Governance & Risk', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { committeeId, title, meetingDate, agenda, minutes, attendees, actionItems } = req.body || {};
  if (!title) return res.status(400).json({ error: 'Meeting title is required.' });

  const now = new Date().toISOString();
  const meeting = {
    id: `mtg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || undefined,
    committeeId: committeeId || undefined,
    title: String(title).trim(),
    meetingDate: meetingDate || now.slice(0, 10),
    agenda: agenda || '',
    minutes: minutes || '',
    attendees: Array.isArray(attendees) ? attendees : [],
    actionItems: Array.isArray(actionItems) ? actionItems : [],
    recordedBy: req.user?.fullName || req.user?.username,
    createdAt: now,
  };
  db.v15Meetings = db.v15Meetings || [];
  db.v15Meetings.unshift(meeting);
  writeServerDB(db);
  res.status(201).json({ success: true, meeting });
});

// POST /api/governance/strategic-plans — Link strategic KPIs to SchoolSoul Rules
router.post('/strategic-plans', requirePermission('Governance & Risk', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { title, horizon, objective, targetMetric, currentMetric, linkedRuleIds, ownerName } = req.body || {};
  if (!title) return res.status(400).json({ error: 'Strategic plan title is required.' });

  const now = new Date().toISOString();
  const plan = {
    id: `stp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || undefined,
    title: String(title).trim(),
    horizon: horizon || `${new Date().getFullYear()}-${new Date().getFullYear() + 2}`,
    objective: objective || '',
    targetMetric: targetMetric || '',
    currentMetric: currentMetric || '',
    linkedRuleIds: Array.isArray(linkedRuleIds) ? linkedRuleIds : [],
    ownerName: ownerName || req.user?.fullName || 'Leadership',
    status: 'Active',
    createdAt: now,
  };
  db.v15StrategicPlans = db.v15StrategicPlans || [];
  db.v15StrategicPlans.unshift(plan);
  writeServerDB(db);
  res.status(201).json({ success: true, plan });
});

// POST /api/governance/decisions — Record & optionally lock approved governance decision
router.post('/decisions', requirePermission('Governance & Risk', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { meetingId, title, summary, approveNow } = req.body || {};
  if (!title || !summary) return res.status(400).json({ error: 'Decision title and summary are required.' });

  const now = new Date().toISOString();
  const isApproved = Boolean(approveNow);
  const decision = {
    id: `dec-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || undefined,
    meetingId: meetingId || undefined,
    title: String(title).trim(),
    summary: String(summary).trim(),
    status: isApproved ? 'Approved' : 'Draft',
    isImmutable: isApproved,
    approvedBy: isApproved ? req.user?.fullName || req.user?.username : undefined,
    approvedAt: isApproved ? now : undefined,
    createdBy: req.user?.fullName || req.user?.username,
    createdAt: now,
  };

  db.v15GovernanceDecisions = db.v15GovernanceDecisions || [];
  db.v15GovernanceDecisions.unshift(decision);
  writeServerDB(db);
  res.status(201).json({ success: true, decision });
});

// PUT /api/governance/decisions/:id — Enforce immutability of approved historical decisions
router.put('/decisions/:id', requirePermission('Governance & Risk', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const dec = (db.v15GovernanceDecisions || []).find((d: any) => d.id === req.params.id);
  if (!dec) return res.status(404).json({ error: 'Governance decision not found.' });
  if (!belongsToTenant(dec.schoolId, schoolId) || !belongsToCampus(dec.campusId, userCampusId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }

  // Immutable lock check for approved historical decisions
  if (dec.status === 'Approved' || dec.isImmutable) {
    return res.status(403).json({
      error: 'Governance Integrity Lock: Approved historical decisions are immutable and cannot be altered.',
      code: 'DECISION_IMMUTABLE',
    });
  }

  const { title, summary, approveNow } = req.body || {};
  if (title) dec.title = String(title).trim();
  if (summary) dec.summary = String(summary).trim();
  if (approveNow) {
    dec.status = 'Approved';
    dec.isImmutable = true;
    dec.approvedBy = req.user?.fullName || req.user?.username;
    dec.approvedAt = new Date().toISOString();
  }
  dec.updatedAt = new Date().toISOString();
  writeServerDB(db);
  res.json({ success: true, decision: dec });
});

// ============================================================================
// RESTRICTED SAFEGUARDING CASE ISOLATION (Strictly permission-gated)
// ============================================================================

// GET /api/governance/safeguarding
router.get('/safeguarding', requirePermission('Safeguarding Confidential', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const cases = (db.v15SafeguardingCases || []).filter(
    (c: any) => belongsToTenant(c.schoolId, schoolId) && belongsToCampus(c.campusId, userCampusId)
  );
  res.json({ success: true, cases });
});

// POST /api/governance/safeguarding
router.post('/safeguarding', requirePermission('Safeguarding Confidential', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { subjectName, category, severity, summary, aiVerdict } = req.body || {};

  if (aiVerdict) {
    return res.status(403).json({
      error: 'Safeguarding Rule: AI cannot determine guilt, fault, or disciplinary sanctions. Qualified human officers handle investigations.',
      code: 'AI_DISCIPLINE_BLOCKED',
    });
  }
  if (!subjectName || !summary) {
    return res.status(400).json({ error: 'Case subject/code and summary are required.' });
  }

  const now = new Date().toISOString();
  const sgCase = {
    id: `sgc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || undefined,
    caseNumber: `SGC-${new Date().getFullYear()}-${String((db.v15SafeguardingCases || []).length + 101).padStart(4, '0')}`,
    subjectName: String(subjectName).trim(),
    category: category || 'Child Protection',
    severity: severity || 'High',
    summary: String(summary).trim(),
    status: 'Open',
    handledBy: req.user?.fullName || req.user?.username || 'Safeguarding Officer',
    confidential: true,
    auditTrail: [{ action: 'Case Opened', actor: req.user?.fullName || req.user?.username, timestamp: now }],
    createdAt: now,
    updatedAt: now,
  };

  db.v15SafeguardingCases = db.v15SafeguardingCases || [];
  db.v15SafeguardingCases.unshift(sgCase);
  writeServerDB(db);
  res.status(201).json({ success: true, caseRecord: sgCase });
});

// POST /api/governance/risks — Institutional Risk Register
router.post('/risks', requirePermission('Governance & Risk', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { title, category, likelihood, impact, ownerName, mitigationPlan } = req.body || {};
  if (!title) return res.status(400).json({ error: 'Risk title is required.' });

  const l = Math.min(5, Math.max(1, Number(likelihood || 3)));
  const imp = Math.min(5, Math.max(1, Number(impact || 3)));
  const now = new Date().toISOString();
  const risk = {
    id: `rsk-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || undefined,
    title: String(title).trim(),
    category: category || 'Operational',
    likelihood: l,
    impact: imp,
    severityScore: l * imp,
    ownerName: ownerName || req.user?.fullName || 'Risk Owner',
    mitigationPlan: mitigationPlan || '',
    status: 'Open',
    updatedAt: now,
  };

  db.v15RiskRegister = db.v15RiskRegister || [];
  db.v15RiskRegister.unshift(risk);
  writeServerDB(db);
  res.status(201).json({ success: true, risk });
});

// PUT /api/governance/risks/:id
router.put('/risks/:id', requirePermission('Governance & Risk', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const risk = (db.v15RiskRegister || []).find((r: any) => r.id === req.params.id && belongsToTenant(r.schoolId, schoolId));
  if (!risk) return res.status(404).json({ error: 'Risk item not found.' });

  const { status, mitigationPlan, likelihood, impact } = req.body || {};
  if (status) risk.status = status;
  if (mitigationPlan !== undefined) risk.mitigationPlan = mitigationPlan;
  if (likelihood !== undefined) risk.likelihood = Math.min(5, Math.max(1, Number(likelihood)));
  if (impact !== undefined) risk.impact = Math.min(5, Math.max(1, Number(impact)));
  risk.severityScore = Number(risk.likelihood) * Number(risk.impact);
  risk.updatedAt = new Date().toISOString();

  writeServerDB(db);
  res.json({ success: true, risk });
});

// POST /api/governance/incidents — Incident Response workflow (blocks AI guilt/punishment)
router.post('/incidents', requirePermission('Governance & Risk', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { title, category, severity, location, description, aiDisciplineDetermination } = req.body || {};

  if (aiDisciplineDetermination) {
    return res.status(403).json({
      error: 'Incident Policy: AI cannot determine fault or disciplinary sanctions. Human committee investigation is required.',
      code: 'AI_DISCIPLINE_BLOCKED',
    });
  }
  if (!title) return res.status(400).json({ error: 'Incident title is required.' });

  const now = new Date().toISOString();
  const incident = {
    id: `inc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || undefined,
    incidentCode: `INC-${new Date().getFullYear()}-${String((db.v15IncidentReports || []).length + 101).padStart(4, '0')}`,
    title: String(title).trim(),
    category: category || 'Safety & Security',
    severity: severity || 'Medium',
    location: location || 'Campus',
    description: description || '',
    status: 'Reported',
    reportedBy: req.user?.fullName || req.user?.username,
    createdAt: now,
    updatedAt: now,
  };
  db.v15IncidentReports = db.v15IncidentReports || [];
  db.v15IncidentReports.unshift(incident);
  writeServerDB(db);
  res.status(201).json({ success: true, incident });
});

export default router;
