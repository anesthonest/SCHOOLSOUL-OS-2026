import { Router } from 'express';
import { attachV310PgDomainEndpoints } from '../db/relational/v310RouteMigrationHelper';
import crypto from 'crypto';
import { readServerDB, writeServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  getEffectiveRolesForRequest,
  normalizeServerRoleName,
  requireAuth,
  requirePermission,
  resolveAuthoritativeInstitution,
  resolveAuthoritativeSector,
  resolveTenantSchoolId,
} from '../middleware/authMiddleware';

const router = Router();
router.use(requireAuth);

const VALID_GROUP_ROLES = [
  'Group Owner',
  'Group Administrator',
  'Group Executive',
  'Group Finance Officer',
  'Group Academic Director',
  'Institution Head',
  'Institution Administrator',
];

function computeInstitutionMetricsForGroup(db: any, schoolId: string, sharingPolicy: any) {
  const students = (db.students || []).filter((s: any) => !s.schoolId || s.schoolId === schoolId);
  const attendance = (db.studentAttendance || []).filter((a: any) => !a.schoolId || a.schoolId === schoolId);
  const payments = (db.paymentRecords || []).filter((p: any) => !p.schoolId || p.schoolId === schoolId);
  const feeAccounts = (db.studentFeeAccounts || []).filter((f: any) => !f.schoolId || f.schoolId === schoolId);
  const staff = (db.staff || []).filter((st: any) => !st.schoolId || st.schoolId === schoolId);

  const metrics: Record<string, any> = {
    authorizedCategories: [],
    restrictedCategories: [],
  };

  if (sharingPolicy?.enrollmentStats) {
    metrics.authorizedCategories.push('enrollmentStats');
    metrics.totalLearners = students.length;
    metrics.activeLearners = students.filter((s: any) => s.status !== 'Inactive' && s.status !== 'Graduated').length;
  } else {
    metrics.restrictedCategories.push('enrollmentStats');
    metrics.totalLearners = null;
  }

  if (sharingPolicy?.attendanceSummary) {
    metrics.authorizedCategories.push('attendanceSummary');
    const presentCount = attendance.filter((a: any) => a.status === 'Present' || a.status === 'PRESENT').length;
    metrics.attendanceRatePercent = attendance.length > 0 ? Number(((presentCount / attendance.length) * 100).toFixed(1)) : null;
  } else {
    metrics.restrictedCategories.push('attendanceSummary');
    metrics.attendanceRatePercent = null;
  }

  if (sharingPolicy?.financeSummary) {
    metrics.authorizedCategories.push('financeSummary');
    metrics.totalCollectedUGX = payments.reduce((sum: number, p: any) => sum + Number(p.amountPaid ?? p.amount ?? 0), 0);
    metrics.totalOutstandingUGX = feeAccounts.reduce((sum: number, f: any) => sum + Math.max(0, Number(f.balance || 0)), 0);
  } else {
    metrics.restrictedCategories.push('financeSummary');
    metrics.totalCollectedUGX = null;
    metrics.totalOutstandingUGX = null;
  }

  if (sharingPolicy?.staffSummary) {
    metrics.authorizedCategories.push('staffSummary');
    metrics.totalStaff = staff.length;
  } else {
    metrics.restrictedCategories.push('staffSummary');
    metrics.totalStaff = null;
  }

  return metrics;
}

function expireStaleGroupRoles(db: any) {
  const nowMs = Date.now();
  let changed = false;
  for (const role of db.v18GroupRoleAssignments || []) {
    if (role.status === 'ACTIVE' && role.expiresAt) {
      const expMs = new Date(role.expiresAt).getTime();
      if (!Number.isNaN(expMs) && expMs <= nowMs) {
        role.status = 'EXPIRED';
        changed = true;
      }
    }
  }
  return changed;
}

// GET /api/groups — List education groups visible to the institution or group administrators
router.get('/', requirePermission('Group Management', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  if (expireStaleGroupRoles(db)) {
    writeServerDB(db);
  }
  const schoolId = resolveTenantSchoolId(req, db);
  const roles = getEffectiveRolesForRequest(req, db).map(normalizeServerRoleName);
  const isGroupGlobalAdmin = roles.some((r) => ['group owner', 'group administrator', 'group executive', 'super administrator', 'administrator'].includes(r));

  const myMemberships = (db.v18GroupMemberships || []).filter((m: any) => m.schoolId === schoolId);
  const myGroupIds = new Set(myMemberships.map((m: any) => m.groupId));

  const groups = (db.v18EducationGroups || []).filter(
    (g: any) => isGroupGlobalAdmin || g.ownerUserId === req.user?.id || myGroupIds.has(g.id)
  );
  const visibleGroupIds = new Set(groups.map((g: any) => g.id));

  const memberships = (db.v18GroupMemberships || []).filter((m: any) => visibleGroupIds.has(m.groupId));
  const roleAssignments = (db.v18GroupRoleAssignments || []).filter((r: any) => visibleGroupIds.has(r.groupId));

  res.json({
    success: true,
    groups,
    memberships,
    roleAssignments,
    availableInstitutions: (db.v17Institutions || []).map((i: any) => ({
      id: i.id,
      schoolName: i.schoolName,
      operatingSector: i.operatingSector,
      countryCode: i.countryCode,
      sectorLocked: i.sectorLocked,
    })),
  });
});

// POST /api/groups — Create an Institutional Group (Preserves tenant isolation & individual institution sectors)
router.post('/', requirePermission('Group Management', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const inst = resolveAuthoritativeInstitution(db, schoolId);
  const activeSector = resolveAuthoritativeSector(db, schoolId);
  const { groupName, groupCode, headquartersCountry, governanceModel, description, autoEnrollCurrentSchool } = req.body || {};

  if (!groupName || !String(groupName).trim()) {
    return res.status(400).json({ error: 'Group name is required.' });
  }

  const now = new Date().toISOString();
  const group = {
    id: `grp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    groupName: String(groupName).trim(),
    groupCode: String(groupCode || `GRP-${Math.floor(1000 + Math.random() * 9000)}`).trim().toUpperCase(),
    headquartersCountry: String(headquartersCountry || inst?.country || 'Uganda').trim(),
    governanceModel: governanceModel || 'FEDERATED_GROUP',
    description: String(description || 'Multi-institution education group governing independent tenant institutions.').trim(),
    ownerUserId: req.user?.id || 'owner',
    ownerName: req.user?.fullName || req.user?.username || 'Group Owner',
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
  };

  db.v18EducationGroups = db.v18EducationGroups || [];
  db.v18EducationGroups.unshift(group);

  if (autoEnrollCurrentSchool !== false) {
    db.v18GroupMemberships = db.v18GroupMemberships || [];
    db.v18GroupMemberships.push({
      id: `gmemb-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      groupId: group.id,
      schoolId,
      schoolName: inst?.schoolName || db.schoolProfile?.schoolName || 'Primary Institution',
      operatingSector: activeSector,
      status: 'ACTIVE',
      sharingPolicy: {
        enrollmentStats: true,
        attendanceSummary: true,
        financeSummary: false,
        academicSummary: true,
        staffSummary: true,
      },
      invitedByName: group.ownerName,
      authorizedByName: group.ownerName,
      joinedAt: now,
      createdAt: now,
      updatedAt: now,
    });
  }

  writeServerDB(db);
  res.status(201).json({ success: true, group });
});

// POST /api/groups/:groupId/members — Invite or link an institution WITHOUT merging tenants or changing its operating sector
router.post('/:groupId/members', requirePermission('Group Management', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const group = (db.v18EducationGroups || []).find((g: any) => g.id === req.params.groupId);
  if (!group) return res.status(404).json({ error: 'Education group not found.' });

  const { targetSchoolId, targetSchoolName, targetSector, sharingPolicy, activateImmediately } = req.body || {};
  if (!targetSchoolId) return res.status(400).json({ error: 'targetSchoolId is required.' });

  const registeredInst = (db.v17Institutions || []).find((i: any) => i.id === targetSchoolId);
  const authoritativeSector = registeredInst?.operatingSector || targetSector || 'SECONDARY';

  const existing = (db.v18GroupMemberships || []).find(
    (m: any) => m.groupId === group.id && m.schoolId === targetSchoolId && m.status !== 'REVOKED'
  );
  if (existing) {
    return res.status(409).json({ error: 'This institution already has an active or invited membership in the group.' });
  }

  const now = new Date().toISOString();
  const membership = {
    id: `gmemb-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    groupId: group.id,
    schoolId: String(targetSchoolId),
    schoolName: registeredInst?.schoolName || String(targetSchoolName || targetSchoolId),
    operatingSector: authoritativeSector, // Preserves institution's own operating sector
    status: activateImmediately ? 'ACTIVE' : 'INVITED',
    sharingPolicy: {
      enrollmentStats: sharingPolicy?.enrollmentStats ?? true,
      attendanceSummary: sharingPolicy?.attendanceSummary ?? true,
      financeSummary: sharingPolicy?.financeSummary ?? false,
      academicSummary: sharingPolicy?.academicSummary ?? true,
      staffSummary: sharingPolicy?.staffSummary ?? true,
    },
    invitedByName: req.user?.fullName || req.user?.username || 'Group Admin',
    authorizedByName: activateImmediately ? req.user?.fullName || req.user?.username : undefined,
    joinedAt: activateImmediately ? now : undefined,
    createdAt: now,
    updatedAt: now,
  };

  db.v18GroupMemberships = db.v18GroupMemberships || [];
  db.v18GroupMemberships.push(membership);
  writeServerDB(db);
  res.status(201).json({ success: true, membership });
});

// PATCH /api/groups/:groupId/members/:membershipId/policy — Institution authorizes/updates sharing consent or revokes membership
router.patch('/:groupId/members/:membershipId/policy', requirePermission('Group Management', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const membership = (db.v18GroupMemberships || []).find(
    (m: any) => m.id === req.params.membershipId && m.groupId === req.params.groupId
  );
  if (!membership) return res.status(404).json({ error: 'Group membership not found.' });

  const { status, sharingPolicy } = req.body || {};
  const now = new Date().toISOString();

  if (['ACTIVE', 'SUSPENDED', 'REVOKED'].includes(status)) {
    membership.status = status;
    if (status === 'ACTIVE' && !membership.joinedAt) {
      membership.joinedAt = now;
    }
    membership.authorizedByName = req.user?.fullName || req.user?.username;
  }

  if (sharingPolicy && typeof sharingPolicy === 'object') {
    for (const k of ['enrollmentStats', 'attendanceSummary', 'financeSummary', 'academicSummary', 'staffSummary']) {
      if (sharingPolicy[k] !== undefined) {
        membership.sharingPolicy[k] = Boolean(sharingPolicy[k]);
      }
    }
  }
  membership.updatedAt = now;
  writeServerDB(db);
  res.json({ success: true, membership });
});

// GET /api/groups/:groupId/hq-dashboard — Consolidated Group Headquarters Workspace (Respects tenant sharing consent strictly)
router.get('/:groupId/hq-dashboard', requirePermission('Group Management', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  if (expireStaleGroupRoles(db)) writeServerDB(db);

  const group = (db.v18EducationGroups || []).find((g: any) => g.id === req.params.groupId);
  if (!group) return res.status(404).json({ error: 'Education group not found.' });

  const roles = getEffectiveRolesForRequest(req, db).map(normalizeServerRoleName);
  const activeDelegations = (db.v18GroupRoleAssignments || []).filter(
    (r: any) => r.groupId === group.id && r.userId === req.user?.id && r.status === 'ACTIVE'
  );
  const hasGroupAccess =
    group.ownerUserId === req.user?.id ||
    roles.some((r) => ['administrator', 'super administrator', 'school owner', 'group owner', 'group administrator', 'group executive', 'group finance officer', 'group academic director'].includes(r)) ||
    activeDelegations.length > 0;

  if (!hasGroupAccess) {
    return res.status(403).json({
      error: 'Access Denied: Valid Group Executive or active delegated Group Role required for Group Headquarters Dashboard.',
      code: 'GROUP_HQ_FORBIDDEN',
    });
  }

  const memberships = (db.v18GroupMemberships || []).filter((m: any) => m.groupId === group.id && m.status === 'ACTIVE');

  const institutionBreakdowns = memberships.map((m: any) => {
    const metrics = computeInstitutionMetricsForGroup(db, m.schoolId, m.sharingPolicy);
    return {
      schoolId: m.schoolId,
      schoolName: m.schoolName,
      operatingSector: m.operatingSector, // Distinct per institution!
      sharingPolicy: m.sharingPolicy,
      ...metrics,
    };
  });

  const authorizedLearnersSum = institutionBreakdowns
    .filter((b: any) => typeof b.totalLearners === 'number')
    .reduce((sum: number, b: any) => sum + b.totalLearners, 0);
  const authorizedFinanceSum = institutionBreakdowns
    .filter((b: any) => typeof b.totalCollectedUGX === 'number')
    .reduce((sum: number, b: any) => sum + b.totalCollectedUGX, 0);

  res.json({
    success: true,
    group,
    workspaceIsolationNote: 'Group Headquarters displays ONLY institution-authorized aggregate indicators. Tenant databases and operating sectors remain strictly isolated.',
    consolidatedSummary: {
      activeMemberInstitutionsCount: memberships.length,
      sectorsRepresented: Array.from(new Set(memberships.map((m: any) => m.operatingSector))),
      authorizedTotalLearners: authorizedLearnersSum,
      authorizedTotalCollectedUGX: authorizedFinanceSum,
      institutionsSharingFinanceCount: institutionBreakdowns.filter((b: any) => b.sharingPolicy.financeSummary).length,
      institutionsWithholdingFinanceCount: institutionBreakdowns.filter((b: any) => !b.sharingPolicy.financeSummary).length,
    },
    institutionBreakdowns,
  });
});

// POST /api/groups/:groupId/roles — Delegate a time-bound Group Role with scope & expiry
router.post('/:groupId/roles', requirePermission('Group Management', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const group = (db.v18EducationGroups || []).find((g: any) => g.id === req.params.groupId);
  if (!group) return res.status(404).json({ error: 'Education group not found.' });

  const { userId, userName, groupRole, targetSchoolIds, expiresAt } = req.body || {};
  if (!userId || !groupRole || !VALID_GROUP_ROLES.includes(groupRole)) {
    return res.status(400).json({ error: `Valid userId and groupRole (${VALID_GROUP_ROLES.join(', ')}) are required.` });
  }

  const assignment = {
    id: `grole-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    groupId: group.id,
    userId: String(userId),
    userName: String(userName || userId),
    groupRole,
    targetSchoolIds: Array.isArray(targetSchoolIds) ? targetSchoolIds : [],
    expiresAt: expiresAt || undefined,
    status: 'ACTIVE',
    assignedByName: req.user?.fullName || req.user?.username || 'Group Owner',
    createdAt: new Date().toISOString(),
  };

  db.v18GroupRoleAssignments = db.v18GroupRoleAssignments || [];
  db.v18GroupRoleAssignments.unshift(assignment);
  writeServerDB(db);
  res.status(201).json({ success: true, assignment });
});

router.patch('/:groupId/roles/:roleId/revoke', requirePermission('Group Management', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const assignment = (db.v18GroupRoleAssignments || []).find(
    (r: any) => r.id === req.params.roleId && r.groupId === req.params.groupId
  );
  if (!assignment) return res.status(404).json({ error: 'Group role assignment not found.' });
  assignment.status = 'REVOKED';
  assignment.revokedReason = String(req.body?.reason || 'Revoked by Group Owner / Admin');
  writeServerDB(db);
  res.json({ success: true, assignment });
});

// =========================================================================
// MODULE M: SEPARATE PLATFORM OVERSIGHT & GOVERNANCE CONSOLE (REASON-GATED)
// =========================================================================

// GET /api/groups/oversight/console — Strictly requires lawful accessReason & logs every inspection; zero default private PII exposure
router.get('/oversight/console', requirePermission('Group Management', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const roles = getEffectiveRolesForRequest(req, db).map(normalizeServerRoleName);
  const authorized = roles.some((r) => ['administrator', 'super administrator', 'school owner', 'group owner'].includes(r));
  if (!authorized) {
    return res.status(403).json({ error: 'Platform Oversight Console is restricted to authorized Governance / Super Administrators.' });
  }

  const accessReason = String(req.query.accessReason || '').trim();
  if (accessReason.length < 8) {
    return res.status(400).json({
      error: 'Lawful Audit Gate: An explicit accessReason (min 8 characters) is mandatory to open the Platform Oversight Console.',
      code: 'OVERSIGHT_REASON_REQUIRED',
    });
  }

  const now = new Date().toISOString();
  db.v18OversightAccessLogs = db.v18OversightAccessLogs || [];
  db.v18OversightAccessLogs.unshift({
    id: `ovl-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    actorUserId: req.user?.id,
    actorName: req.user?.fullName || req.user?.username,
    actorRole: req.user?.role,
    accessReason,
    ticketRef: String(req.query.ticketRef || 'UNSPECIFIED'),
    accessedAt: now,
  });
  writeServerDB(db);

  res.json({
    success: true,
    privacyBoundary: 'Private learner grades, counseling, and confidential school finance ledgers are EXCLUDED from Platform Oversight views.',
    unverifiedPartnersQueue: (db.v18PartnerProfiles || []).filter((p: any) => p.verificationStatus === 'PENDING'),
    disputes: db.v18OversightDisputes || [],
    recentAccessLogs: db.v18OversightAccessLogs.slice(0, 30),
  });
});

router.post('/oversight/disputes', requirePermission('Group Management', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { title, category, description, involvedEntity } = req.body || {};
  if (!title || !description) return res.status(400).json({ error: 'Dispute title and description are required.' });

  const dispute = {
    id: `odisp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    title: String(title).trim(),
    category: category || 'Partner / Governance Dispute',
    description: String(description).trim(),
    involvedEntity: involvedEntity || 'Network Participant',
    status: 'OPEN',
    reportedByName: req.user?.fullName || req.user?.username,
    createdAt: new Date().toISOString(),
  };

  db.v18OversightDisputes = db.v18OversightDisputes || [];
  db.v18OversightDisputes.unshift(dispute);
  writeServerDB(db);
  res.status(201).json({ success: true, dispute });
});

attachV310PgDomainEndpoints(router, {
  domain: 'groups-v18',
  table: 'ss_v306_network_records',
  defaultRecordType: 'INSTITUTION_GROUP',
});

export default router;
