import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  requireAuth,
  requireRoles,
  requirePermission,
  normalizeServerRoleName,
  getEffectiveRolesForRequest,
  resolveTenantSchoolId,
  belongsToTenant,
  isDevUnrestrictedAccessEnabled,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { operationsRepo } from '../db/relational/v23Repositories';

export const regulationsRouter = Router();
regulationsRouter.use(requireAuth);

const RULE_MANAGER_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'Vice Chancellor',
  'Deputy Headteacher',
  'Academic Administrator',
  'Academic Registrar',
  'Dean',
  'Student Affairs Officer',
];

const RULE_APPROVER_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'Vice Chancellor',
  'Deputy Headteacher',
  'Academic Registrar',
  'Dean',
];

function isTenantSelfApprovalAllowed(db: any, schoolId: string): boolean {
  const tenantCfg = db?.tenantSettings?.[schoolId];
  if (typeof tenantCfg?.allowRuleSelfApproval === 'boolean') {
    return tenantCfg.allowRuleSelfApproval;
  }
  const primaryId = db?.schoolProfile?.id;
  if (primaryId && schoolId === primaryId) {
    return db?.settings?.allowRuleSelfApproval === true;
  }
  return false;
}

// GET /api/regulations — Filtered by audience visibility for non-admin roles (V23 PostgreSQL-first)
regulationsRouter.get('/', requirePermission('School Regulations', 'View'), async (req: AuthenticatedRequest, res) => {
  try {
    const pgExec = resolveOperationalPgExecutor();
    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const normRole = normalizeServerRoleName(req.user?.role || '');
      const canSeeDrafts = [
        'administrator',
        'school owner',
        'headteacher',
        'vice chancellor',
        'deputy headteacher',
        'academic administrator',
        'academic registrar',
        'dean',
        'super administrator',
      ].includes(normRole);
      const allRegs = await operationsRepo.listRegulations(
        pgExec,
        schoolId,
        req.query.status ? String(req.query.status) : undefined
      );
      const regulations = canSeeDrafts
        ? allRegs
        : allRegs.filter((r: any) => String(r.status).toLowerCase() === 'published');
      return res.json({ regulations, storageEngine: 'POSTGRES_RELATIONAL' });
    }
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const effectiveRoles = getEffectiveRolesForRequest(req, db);
    const normRoles = effectiveRoles.map((r) => normalizeServerRoleName(r));
    const devUnrestricted = isDevUnrestrictedAccessEnabled();
    const isAdminOrHead = normRoles.some((r) =>
      [
        'administrator',
        'school owner',
        'headteacher',
        'vice chancellor',
        'deputy headteacher',
        'academic administrator',
        'academic registrar',
        'dean',
        'super administrator',
        ...(devUnrestricted ? ['former headteacher'] : []),
      ].includes(r)
    );

    let list = (db.schoolRegulations || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));

    if (!isAdminOrHead) {
      list = list.filter((r: any) => r.status === 'Published');
      const userGroups = new Set<string>();
      for (const nr of normRoles) {
        if (nr === 'student') userGroups.add('Students');
        else if (nr === 'parent') userGroups.add('Parents');
        else if (['teacher', 'class teacher', 'department head', 'lecturer', 'course coordinator', 'research supervisor'].includes(nr)) {
          userGroups.add('Staff');
          userGroups.add('Teachers');
        } else if (['bursar', 'accountant', 'registrar', 'ict administrator', 'faculty administrator', 'admissions officer', 'examinations officer'].includes(nr)) {
          userGroups.add('Staff');
          userGroups.add('Administration');
        } else {
          userGroups.add('Staff');
        }
      }
      list = list.filter(
        (r: any) =>
          !Array.isArray(r.audience) ||
          r.audience.length === 0 ||
          r.audience.includes('All') ||
          Array.from(userGroups).some((g) => r.audience.includes(g))
      );
    }

    if (req.query.category && req.query.category !== 'ALL') {
      list = list.filter((r: any) => r.category === req.query.category);
    }
    if (req.query.status && req.query.status !== 'ALL') {
      list = list.filter((r: any) => r.status === req.query.status);
    }
    if (req.query.sectorScope && req.query.sectorScope !== 'ALL') {
      list = list.filter((r: any) => !r.sectorScope || r.sectorScope === 'ALL' || r.sectorScope === req.query.sectorScope);
    }

    const acks = (db.regulationAcknowledgements || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
    const enriched = list.map((r: any) => ({
      ...r,
      acknowledgementCount: acks.filter((a: any) => a.regulationId === r.id).length,
      acknowledgedByMe: acks.some((a: any) => a.regulationId === r.id && a.userId === req.user?.id),
    }));

    res.json({ success: true, regulations: enriched });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/regulations/compliance-report — Unacknowledged mandatory rules & compliance metrics
regulationsRouter.get('/compliance-report', requirePermission('School Regulations', 'View'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const rules = (db.schoolRegulations || []).filter(
      (r: any) => belongsToTenant(r.schoolId, schoolId) && r.status === 'Published' && r.requiresAcknowledgement
    );
    const acks = (db.regulationAcknowledgements || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
    const users = (db.users || []).filter((u: any) => belongsToTenant(u.schoolId, schoolId) && u.status === 'Active');

    const nowStr = new Date().toISOString().split('T')[0];
    const report = rules.map((r: any) => {
      const ruleAcks = acks.filter((a: any) => a.regulationId === r.id);
      const ackUserIds = new Set(ruleAcks.map((a: any) => a.userId));
      const targetUsers = users.filter((u: any) => {
        if (!Array.isArray(r.audience) || r.audience.length === 0 || r.audience.includes('All')) return true;
        const nr = normalizeServerRoleName(u.role);
        if (r.audience.includes('Students') && nr === 'student') return true;
        if (r.audience.includes('Parents') && nr === 'parent') return true;
        if (r.audience.includes('Teachers') && ['teacher', 'class teacher', 'department head', 'lecturer', 'course coordinator'].includes(nr)) return true;
        if (r.audience.includes('Staff') && nr !== 'student' && nr !== 'parent') return true;
        if (r.audience.includes('Administration') && ['administrator', 'headteacher', 'vice chancellor', 'school owner', 'bursar', 'registrar', 'academic registrar', 'dean'].includes(nr)) return true;
        return false;
      });
      const pendingUsers = targetUsers.filter((u: any) => !ackUserIds.has(u.id)).map((u: any) => ({
        id: u.id,
        fullName: u.fullName,
        role: u.role,
      }));
      const isExpired = Boolean(r.expiryDate && r.expiryDate < nowStr);
      return {
        regulationId: r.id,
        code: r.code,
        title: r.title,
        category: r.category,
        enforcementArea: r.enforcementArea || null,
        totalTargetUsers: targetUsers.length,
        acknowledgedCount: ruleAcks.length,
        pendingCount: pendingUsers.length,
        pendingUsers: pendingUsers.slice(0, 25),
        complianceRatePercent: targetUsers.length > 0 ? Math.min(100, Math.round((ruleAcks.length / targetUsers.length) * 100)) : null,
        isExpired,
        expiryDate: r.expiryDate || null,
        reviewDate: r.reviewDate || null,
      };
    });

    res.json({ success: true, report, totalMandatoryRules: rules.length });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/regulations — Create new configurable institutional regulation / rule
regulationsRouter.post(
  '/',
  requireRoles(...RULE_MANAGER_ROLES),
  requirePermission('School Regulations', 'Create'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const {
        code,
        title,
        category,
        summary,
        content,
        effectiveDate,
        expiryDate,
        reviewDate,
        audience,
        requiresAcknowledgement,
        status,
        sectorScope,
        enforcementArea,
        enforcementNote,
        attachments,
      } = req.body;
      if (!title || !category || !content) {
        return res.status(400).json({ success: false, error: 'Title, category, and regulation content are required.' });
      }

      if (!db.schoolRegulations) db.schoolRegulations = [];
      if (!db.regulationHistory) db.regulationHistory = [];

      const now = new Date().toISOString();
      const seqNum = (db.schoolRegulations || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId)).length + 1;
      const targetStatus =
        status === 'Published' ? 'Published' : status === 'Pending Approval' ? 'Pending Approval' : 'Draft';

      const reg = {
        id: `reg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        schoolId,
        code: code ? String(code).trim() : `RULE-${new Date().getFullYear()}-${String(seqNum).padStart(3, '0')}`,
        title: String(title).trim(),
        category: String(category).trim(),
        summary: summary ? String(summary).trim() : String(content).trim().slice(0, 180),
        content: String(content).trim(),
        effectiveDate: effectiveDate || now.split('T')[0],
        expiryDate: expiryDate || '',
        reviewDate: reviewDate || '',
        sectorScope: sectorScope || 'ALL',
        enforcementArea: enforcementArea || '',
        enforcementNote: enforcementNote || '',
        attachments: Array.isArray(attachments) ? attachments : [],
        audience: Array.isArray(audience) && audience.length > 0 ? audience : ['All'],
        requiresAcknowledgement: Boolean(requiresAcknowledgement),
        status: targetStatus,
        publishedByName: targetStatus === 'Published' ? (req.user?.fullName || req.user?.username) : undefined,
        publishedAt: targetStatus === 'Published' ? now : undefined,
        version: 1,
        createdByUserId: req.user?.id,
        createdByName: req.user?.fullName || req.user?.username,
        submittedByUserId: targetStatus === 'Pending Approval' ? req.user?.id : undefined,
        allowSelfApproval: Boolean(req.body?.allowSelfApproval),
        createdAt: now,
        updatedAt: now,
      };

      db.schoolRegulations.unshift(reg);
      db.regulationHistory.unshift({
        id: `reghist-${Date.now()}`,
        schoolId,
        regulationId: reg.id,
        version: 1,
        title: reg.title,
        content: reg.content,
        status: reg.status,
        changedBy: reg.createdByName,
        changeNote:
          targetStatus === 'Published'
            ? 'Created and published initial rule'
            : targetStatus === 'Pending Approval'
            ? 'Created and submitted for approval'
            : 'Initial rule draft created',
        timestamp: now,
      });

      writeServerDB(db);
      res.status(201).json({ success: true, regulation: reg });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

// PUT /api/regulations/:id — Edit regulation & increment revision history
regulationsRouter.put(
  '/:id',
  requireRoles(...RULE_MANAGER_ROLES),
  requirePermission('School Regulations', 'Edit'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const reg = (db.schoolRegulations || []).find((r: any) => r.id === req.params.id && belongsToTenant(r.schoolId, schoolId));
      if (!reg) return res.status(404).json({ success: false, error: 'Regulation not found.' });

      const now = new Date().toISOString();
      if (req.body.code) reg.code = String(req.body.code).trim();
      if (req.body.title) reg.title = String(req.body.title).trim();
      if (req.body.category) reg.category = String(req.body.category).trim();
      if (req.body.summary !== undefined) reg.summary = String(req.body.summary).trim();
      if (req.body.content) reg.content = String(req.body.content).trim();
      if (req.body.effectiveDate) reg.effectiveDate = req.body.effectiveDate;
      if (req.body.expiryDate !== undefined) reg.expiryDate = req.body.expiryDate;
      if (req.body.reviewDate !== undefined) reg.reviewDate = req.body.reviewDate;
      if (req.body.sectorScope !== undefined) reg.sectorScope = req.body.sectorScope;
      if (req.body.enforcementArea !== undefined) reg.enforcementArea = req.body.enforcementArea;
      if (req.body.enforcementNote !== undefined) reg.enforcementNote = req.body.enforcementNote;
      if (Array.isArray(req.body.attachments)) reg.attachments = req.body.attachments;
      if (Array.isArray(req.body.audience)) reg.audience = req.body.audience;
      if (req.body.requiresAcknowledgement !== undefined) reg.requiresAcknowledgement = Boolean(req.body.requiresAcknowledgement);
      reg.version = (reg.version || 1) + 1;
      reg.updatedAt = now;

      if (!db.regulationHistory) db.regulationHistory = [];
      db.regulationHistory.unshift({
        id: `reghist-${Date.now()}`,
        schoolId,
        regulationId: reg.id,
        version: reg.version,
        title: reg.title,
        content: reg.content,
        status: reg.status,
        changedBy: req.user?.fullName || req.user?.username,
        changeNote: req.body.changeNote || 'Policy updated',
        timestamp: now,
      });

      writeServerDB(db);
      res.json({ success: true, regulation: reg });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

// POST /api/regulations/:id/submit-approval — Submit draft for executive approval
regulationsRouter.post(
  '/:id/submit-approval',
  requireRoles(...RULE_MANAGER_ROLES),
  (req: AuthenticatedRequest, res) => {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const reg = (db.schoolRegulations || []).find((r: any) => r.id === req.params.id && belongsToTenant(r.schoolId, schoolId));
    if (!reg) return res.status(404).json({ success: false, error: 'Regulation not found.' });
    const now = new Date().toISOString();
    reg.status = 'Pending Approval';
    reg.submittedByUserId = req.user?.id;
    reg.submittedForApprovalBy = req.user?.fullName || req.user?.username;
    reg.submittedForApprovalAt = now;
    reg.updatedAt = now;
    if (!db.regulationHistory) db.regulationHistory = [];
    db.regulationHistory.unshift({
      id: `reghist-${Date.now()}`,
      schoolId,
      regulationId: reg.id,
      version: reg.version || 1,
      title: reg.title,
      content: reg.content,
      status: 'Pending Approval',
      changedBy: reg.submittedForApprovalBy,
      changeNote: 'Submitted rule for formal executive approval',
      timestamp: now,
    });
    writeServerDB(db);
    res.json({ success: true, regulation: reg });
  }
);

// POST /api/regulations/:id/approve — Approve & optionally publish rule
regulationsRouter.post(
  '/:id/approve',
  requireRoles(...RULE_APPROVER_ROLES),
  (req: AuthenticatedRequest, res) => {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const reg = (db.schoolRegulations || []).find((r: any) => r.id === req.params.id && belongsToTenant(r.schoolId, schoolId));
    if (!reg) return res.status(404).json({ success: false, error: 'Regulation not found.' });

    const actorId = req.user?.id;
    const allowSelfApproval = isTenantSelfApprovalAllowed(db, schoolId) || reg.allowSelfApproval === true;
    const isSelfOrigin = Boolean(actorId && (reg.createdByUserId === actorId || reg.submittedByUserId === actorId));
    if (isSelfOrigin && !allowSelfApproval) {
      return res.status(403).json({
        success: false,
        code: 'SELF_APPROVAL_BLOCKED',
        error:
          'Self-approval blocked: another authorized approver must approve this SchoolSoul Rule unless the institution explicitly authorizes self-approval.',
      });
    }

    const now = new Date().toISOString();
    const approver = req.user?.fullName || req.user?.username;
    reg.approvedBy = approver;
    reg.approvedByUserId = actorId;
    reg.approvedAt = now;
    reg.status = 'Published';
    reg.publishedAt = now;
    reg.publishedBy = approver;
    reg.publishedByName = approver;
    reg.rejectionReason = undefined;
    reg.updatedAt = now;
    if (!db.regulationHistory) db.regulationHistory = [];
    db.regulationHistory.unshift({
      id: `reghist-${Date.now()}`,
      schoolId,
      regulationId: reg.id,
      version: reg.version || 1,
      title: reg.title,
      content: reg.content,
      status: 'Published',
      changedBy: approver,
      changeNote: req.body?.note || 'Approved and published rule',
      timestamp: now,
    });
    writeServerDB(db);
    res.json({ success: true, regulation: reg });
  }
);

// POST /api/regulations/:id/reject — Return rule to Draft with comment
regulationsRouter.post(
  '/:id/reject',
  requireRoles(...RULE_APPROVER_ROLES),
  (req: AuthenticatedRequest, res) => {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const reg = (db.schoolRegulations || []).find((r: any) => r.id === req.params.id && belongsToTenant(r.schoolId, schoolId));
    if (!reg) return res.status(404).json({ success: false, error: 'Regulation not found.' });
    const now = new Date().toISOString();
    const reviewer = req.user?.fullName || req.user?.username;
    reg.status = 'Draft';
    reg.rejectionReason = req.body?.reason || 'Returned for revision';
    reg.updatedAt = now;
    if (!db.regulationHistory) db.regulationHistory = [];
    db.regulationHistory.unshift({
      id: `reghist-${Date.now()}`,
      schoolId,
      regulationId: reg.id,
      version: reg.version || 1,
      title: reg.title,
      content: reg.content,
      status: 'Draft',
      changedBy: reviewer,
      changeNote: `Returned for revision: ${reg.rejectionReason}`,
      timestamp: now,
    });
    writeServerDB(db);
    res.json({ success: true, regulation: reg });
  }
);

regulationsRouter.post(
  '/:id/publish',
  requireRoles(...RULE_APPROVER_ROLES),
  (req: AuthenticatedRequest, res) => {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const reg = (db.schoolRegulations || []).find((r: any) => r.id === req.params.id && belongsToTenant(r.schoolId, schoolId));
    if (!reg) return res.status(404).json({ success: false, error: 'Regulation not found.' });
    const actorId = req.user?.id;
    const allowSelfApproval = isTenantSelfApprovalAllowed(db, schoolId) || reg.allowSelfApproval === true;
    const isSelfOrigin = Boolean(actorId && (reg.createdByUserId === actorId || reg.submittedByUserId === actorId));
    const approvedByDifferentUser = Boolean(reg.approvedByUserId && reg.approvedByUserId !== actorId);
    if (isSelfOrigin && !approvedByDifferentUser && !allowSelfApproval) {
      return res.status(403).json({
        success: false,
        code: 'SELF_APPROVAL_BLOCKED',
        error:
          'Self-publication blocked: a separate authorized executive must approve or publish this rule unless self-approval is explicitly enabled.',
      });
    }
    const now = new Date().toISOString();
    reg.status = 'Published';
    reg.publishedAt = now;
    reg.publishedBy = req.user?.fullName || req.user?.username;
    reg.publishedByName = reg.publishedBy;
    reg.updatedAt = now;
    writeServerDB(db);
    res.json({ success: true, regulation: reg });
  }
);

regulationsRouter.post(
  '/:id/archive',
  requireRoles(...RULE_APPROVER_ROLES),
  (req: AuthenticatedRequest, res) => {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const reg = (db.schoolRegulations || []).find((r: any) => r.id === req.params.id && belongsToTenant(r.schoolId, schoolId));
    if (!reg) return res.status(404).json({ success: false, error: 'Regulation not found.' });
    const now = new Date().toISOString();
    reg.status = 'Archived';
    reg.archivedAt = now;
    reg.updatedAt = now;
    writeServerDB(db);
    res.json({ success: true, regulation: reg });
  }
);

regulationsRouter.post('/:id/acknowledge', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const reg = (db.schoolRegulations || []).find((r: any) => r.id === req.params.id && belongsToTenant(r.schoolId, schoolId));
  if (!reg) return res.status(404).json({ success: false, error: 'Regulation not found.' });
  if (!db.regulationAcknowledgements) db.regulationAcknowledgements = [];

  const existing = db.regulationAcknowledgements.find(
    (a: any) => a.schoolId === schoolId && a.regulationId === reg.id && a.userId === req.user?.id
  );
  if (existing) return res.json({ success: true, acknowledgement: existing });

  const ack = {
    id: `ack-${Date.now()}`,
    schoolId,
    regulationId: reg.id,
    version: reg.version || 1,
    userId: req.user?.id,
    userName: req.user?.fullName || req.user?.username,
    userRole: req.user?.role,
    acknowledgedAt: new Date().toISOString(),
  };
  db.regulationAcknowledgements.unshift(ack);
  writeServerDB(db);
  res.status(201).json({ success: true, acknowledgement: ack });
});

regulationsRouter.get('/:id/history', requirePermission('School Regulations', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const history = (db.regulationHistory || []).filter(
    (h: any) => belongsToTenant(h.schoolId, schoolId) && h.regulationId === req.params.id
  );
  const acknowledgements = (db.regulationAcknowledgements || []).filter(
    (a: any) => belongsToTenant(a.schoolId, schoolId) && a.regulationId === req.params.id
  );
  res.json({ success: true, history, acknowledgements });
});

