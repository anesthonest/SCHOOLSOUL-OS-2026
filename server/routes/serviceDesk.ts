import { Router } from 'express';
import crypto from 'crypto';
import { readServerDB, writeServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  belongsToCampus,
  belongsToTenant,
  getEffectiveRolesForRequest,
  normalizeServerRoleName,
  requireAuth,
  requirePermission,
  resolveTenantSchoolId,
  resolveUserCampusId,
} from '../middleware/authMiddleware';

import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v306ServiceDeskRepo, requirePgOrAllowDevJson, safeSector } from '../db/relational/v306Repositories';

const router = Router();
router.use(requirePgOrAllowDevJson('service-desk'));

export const SERVICE_DESK_CATEGORIES = [
  'Student services',
  'Parent inquiries',
  'Admissions assistance',
  'Finance inquiries',
  'Academic support',
  'ICT support',
  'Maintenance',
  'Library services',
  'Transport',
  'Hostel services',
  'Staff requests',
  'General administration',
] as const;

const DEFAULT_ROUTING_MAP: Record<string, { department: string; slaHours: number }> = {
  'Student services': { department: 'Student Affairs & Welfare', slaHours: 24 },
  'Parent inquiries': { department: 'Front Office & Parent Liaison', slaHours: 12 },
  'Admissions assistance': { department: 'Admissions Office', slaHours: 24 },
  'Finance inquiries': { department: 'Bursar & Accounts', slaHours: 24 },
  'Academic support': { department: 'Academic Administration / DOS', slaHours: 24 },
  'ICT support': { department: 'ICT Systems Support', slaHours: 8 },
  Maintenance: { department: 'Facilities & Estates', slaHours: 12 },
  'Library services': { department: 'Library & Learning Resources', slaHours: 24 },
  Transport: { department: 'Transport & Fleet Operations', slaHours: 8 },
  'Hostel services': { department: 'Boarding & Hostels', slaHours: 12 },
  'Staff requests': { department: 'Human Resources', slaHours: 48 },
  'General administration': { department: 'Central Administration', slaHours: 24 },
};

function isServiceDeskStaff(req: AuthenticatedRequest, db: any): boolean {
  const roles = getEffectiveRolesForRequest(req, db);
  return roles.some((r) => !['parent', 'student'].includes(normalizeServerRoleName(r)));
}

function canViewConfidentialTicket(req: AuthenticatedRequest, db: any, ticket: any): boolean {
  if (!ticket.isConfidential) return true;
  if (ticket.requesterUserId === req.user?.id) return true;
  const roles = getEffectiveRolesForRequest(req, db);
  return roles.some((r) =>
    ['administrator', 'super administrator', 'school owner', 'headteacher', 'vice chancellor', 'deputy headteacher', 'safeguarding officer', 'human resource officer'].includes(
      normalizeServerRoleName(r)
    )
  );
}

// GET /api/service-desk — Unified tickets & service analytics (confidentiality & requester scoped)
router.get('/', requireAuth, requirePermission('Service Desk', 'View'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    const rows = await v306ServiceDeskRepo.listBySchool(pgExec, schoolId);
    const tickets = rows.map((r: any) => ({ id: r.id, schoolId: r.school_id, sector: r.sector, status: r.status, ...r.payload }));
    return res.json({
      success: true,
      storage: 'POSTGRES_RELATIONAL',
      tickets,
      routingRules: [],
      categories: SERVICE_DESK_CATEGORIES,
      analytics: {
        totalTickets: tickets.length,
        openCount: tickets.filter((t: any) => !['Resolved', 'Closed'].includes(t.status)).length,
        escalatedCount: tickets.filter((t: any) => t.status === 'Escalated').length,
        slaBreachedCount: tickets.filter((t: any) => t.slaBreached).length,
        resolvedCount: tickets.filter((t: any) => t.status === 'Resolved' || t.status === 'Closed').length,
        avgSatisfaction: null,
      },
    });
  }
  const userCampusId = resolveUserCampusId(req, db);
  const staffUser = isServiceDeskStaff(req, db);
  const nowMs = Date.now();

  const allTickets = (db.v15ServiceTickets || []).filter((t: any) => {
    if (!belongsToTenant(t.schoolId, schoolId) || !belongsToCampus(t.campusId, userCampusId)) return false;
    if (!canViewConfidentialTicket(req, db, t)) return false;
    if (!staffUser) {
      return t.requesterUserId === req.user?.id;
    }
    return true;
  });

  const enriched = allTickets.map((t: any) => {
    const isTerminal = t.status === 'Resolved' || t.status === 'Closed';
    const breached = !isTerminal && t.slaDeadlineAt && new Date(t.slaDeadlineAt).getTime() < nowMs;
    return { ...t, slaBreached: Boolean(t.slaBreached || breached) };
  });

  const rules = (db.v15ServiceRoutingRules || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));

  const rated = enriched.filter((t: any) => typeof t.satisfactionRating === 'number');
  const avgSatisfaction =
    rated.length > 0 ? Number((rated.reduce((s: number, t: any) => s + t.satisfactionRating, 0) / rated.length).toFixed(2)) : null;

  res.json({
    tickets: enriched,
    routingRules: rules,
    categories: SERVICE_DESK_CATEGORIES,
    analytics: {
      totalTickets: enriched.length,
      openCount: enriched.filter((t: any) => !['Resolved', 'Closed'].includes(t.status)).length,
      escalatedCount: enriched.filter((t: any) => t.status === 'Escalated').length,
      slaBreachedCount: enriched.filter((t: any) => t.slaBreached).length,
      resolvedCount: enriched.filter((t: any) => t.status === 'Resolved' || t.status === 'Closed').length,
      avgSatisfaction,
    },
  });
});

// POST /api/service-desk/suggest-category — Advisory AI/rule categorization helper (user confirms)
router.post('/suggest-category', requireAuth, (req: AuthenticatedRequest, res) => {
  const { text } = req.body || {};
  const q = String(text || '').toLowerCase();
  let suggestedCategory: (typeof SERVICE_DESK_CATEGORIES)[number] = 'General administration';
  if (/fee|receipt|payment|invoice|bursar|tuition/.test(q)) suggestedCategory = 'Finance inquiries';
  else if (/wifi|internet|login|password|portal|projector|computer|laptop/.test(q)) suggestedCategory = 'ICT support';
  else if (/roof|leak|plumbing|broken|electricity|chair|desk|door|repair/.test(q)) suggestedCategory = 'Maintenance';
  else if (/admission|apply|enrol|registration|interview/.test(q)) suggestedCategory = 'Admissions assistance';
  else if (/book|library|borrow/.test(q)) suggestedCategory = 'Library services';
  else if (/bus|route|driver|shuttle/.test(q)) suggestedCategory = 'Transport';
  else if (/dorm|hostel|bed|exeat/.test(q)) suggestedCategory = 'Hostel services';
  else if (/leave|salary|hr|appraisal/.test(q)) suggestedCategory = 'Staff requests';
  else if (/exam|mark|grade|transcript|syllabus|timetable/.test(q)) suggestedCategory = 'Academic support';
  else if (/parent|guardian/.test(q)) suggestedCategory = 'Parent inquiries';

  const rule = DEFAULT_ROUTING_MAP[suggestedCategory];
  res.json({
    advisoryOnly: true,
    requiresHumanConfirmation: true,
    suggestedCategory,
    recommendedDepartment: rule.department,
    suggestedSlaHours: rule.slaHours,
  });
});

// POST /api/service-desk — Create ticket with rule-based department routing & SLA deadline
router.post('/', requireAuth, requirePermission('Service Desk', 'Create'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { category, subject, description, priority, isConfidential, campusId } = req.body || {};

  if (!subject || !String(subject).trim()) {
    return res.status(400).json({ error: 'Ticket subject is required.' });
  }
  const cat = SERVICE_DESK_CATEGORIES.includes(category) ? category : 'General administration';
  const customRule = (db.v15ServiceRoutingRules || []).find(
    (r: any) => belongsToTenant(r.schoolId, schoolId) && r.category === cat && r.isActive !== false
  );
  const route = customRule || DEFAULT_ROUTING_MAP[cat] || { department: 'Central Administration', slaHours: 24 };
  const prioMultiplier = priority === 'Urgent' ? 0.25 : priority === 'High' ? 0.5 : 1;
  const slaDeadlineAt = new Date(Date.now() + Number(route.slaHours || 24) * prioMultiplier * 3600000).toISOString();
  const now = new Date().toISOString();

  const ticket = {
    id: `tkt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || (campusId ? String(campusId) : undefined),
    ticketNumber: `SRV-${new Date().getFullYear()}-${String((db.v15ServiceTickets || []).length + 101).padStart(4, '0')}`,
    category: cat,
    subject: String(subject).trim(),
    description: String(description || '').trim(),
    priority: priority || 'Medium',
    status: customRule || DEFAULT_ROUTING_MAP[cat] ? 'Routed' : 'Open',
    assignedDepartment: route.department,
    assignedUserName: customRule?.defaultAssigneeName || undefined,
    isConfidential: Boolean(isConfidential),
    slaDeadlineAt,
    slaBreached: false,
    requesterUserId: req.user?.id || 'system',
    requesterName: req.user?.fullName || req.user?.username || 'Requester',
    requesterRole: req.user?.role || 'User',
    comments: [],
    createdAt: now,
    updatedAt: now,
  };

  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    await v306ServiceDeskRepo.createTicket(pgExec, {
      id: ticket.id,
      schoolId,
      sector: safeSector(db.schoolProfile?.educationSector),
      ticketNumber: ticket.ticketNumber,
      category: ticket.category,
      priority: ticket.priority,
      status: ticket.status,
      subject: ticket.subject,
      payload: ticket,
      createdBy: req.user?.id,
    });
    return res.status(201).json({ success: true, storage: 'POSTGRES_RELATIONAL', ticket });
  }

  db.v15ServiceTickets = db.v15ServiceTickets || [];
  db.v15ServiceTickets.unshift(ticket);
  writeServerDB(db);
  res.status(201).json({ success: true, ticket });
});

// POST /api/service-desk/:id/update — Escalate, reassign, comment, resolve, reopen, or rate satisfaction
router.post('/:id/update', requireAuth, requirePermission('Service Desk', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { status, assignedDepartment, assignedUserName, comment, satisfactionRating } = req.body || {};

  const ticket = (db.v15ServiceTickets || []).find(
    (t: any) => t.id === req.params.id || t.ticketNumber === req.params.id
  );
  if (!ticket) return res.status(404).json({ error: 'Service ticket not found.' });
  if (!belongsToTenant(ticket.schoolId, schoolId) || !belongsToCampus(ticket.campusId, userCampusId)) {
    return res.status(403).json({ error: 'Access denied to service ticket.' });
  }
  if (!canViewConfidentialTicket(req, db, ticket)) {
    return res.status(403).json({ error: 'Confidential ticket access denied.' });
  }

  const staffUser = isServiceDeskStaff(req, db);
  const isOwner = ticket.requesterUserId === req.user?.id;
  if (!staffUser && !isOwner) {
    return res.status(403).json({ error: 'You can only interact with your own service requests.' });
  }

  const now = new Date().toISOString();
  if (satisfactionRating !== undefined) {
    if (!isOwner && !staffUser) return res.status(403).json({ error: 'Cannot rate another user ticket.' });
    ticket.satisfactionRating = Math.min(5, Math.max(1, Number(satisfactionRating)));
  }

  if (status && ['In Progress', 'Escalated', 'Resolved', 'Closed', 'Routed', 'Reopened'].includes(status)) {
    if (!staffUser && status !== 'Reopened' && status !== 'Closed') {
      return res.status(403).json({ error: 'Only service staff may change operational workflow status.' });
    }
    ticket.status = status;
    if (status === 'Resolved' || status === 'Closed') ticket.resolvedAt = now;
  }
  if (assignedDepartment && staffUser) ticket.assignedDepartment = String(assignedDepartment).trim();
  if (assignedUserName && staffUser) ticket.assignedUserName = String(assignedUserName).trim();

  if (comment && String(comment).trim()) {
    ticket.comments = ticket.comments || [];
    ticket.comments.push({
      id: `cmt-${Date.now()}`,
      authorName: req.user?.fullName || req.user?.username || 'User',
      authorRole: req.user?.role || 'User',
      message: String(comment).trim(),
      timestamp: now,
    });
  }
  ticket.updatedAt = now;

  writeServerDB(db);
  res.json({ success: true, ticket });
});

// POST /api/service-desk/routing-rules — Save custom routing rule
router.post('/routing-rules', requireAuth, requirePermission('Service Desk', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { category, department, slaHours, defaultAssigneeName } = req.body || {};

  if (!category || !department) {
    return res.status(400).json({ error: 'Category and department are required.' });
  }

  db.v15ServiceRoutingRules = db.v15ServiceRoutingRules || [];
  const existing = db.v15ServiceRoutingRules.find(
    (r: any) => belongsToTenant(r.schoolId, schoolId) && r.category === category
  );
  const now = new Date().toISOString();
  if (existing) {
    existing.department = department;
    existing.slaHours = Math.max(1, Number(slaHours || 24));
    existing.defaultAssigneeName = defaultAssigneeName || undefined;
    existing.updatedAt = now;
    writeServerDB(db);
    return res.json({ success: true, rule: existing });
  }

  const rule = {
    id: `srr-${Date.now()}`,
    schoolId,
    category,
    department,
    slaHours: Math.max(1, Number(slaHours || 24)),
    defaultAssigneeName: defaultAssigneeName || undefined,
    isActive: true,
    createdAt: now,
  };
  db.v15ServiceRoutingRules.unshift(rule);
  writeServerDB(db);
  res.status(201).json({ success: true, rule });
});

export default router;
