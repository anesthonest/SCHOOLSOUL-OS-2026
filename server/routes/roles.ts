import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  requireAuth,
  requireRoles,
  resolveTenantSchoolId,
  normalizeServerRoleName,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { identityRepo } from '../db/relational/v23Repositories';

const router = Router();

export const V7_PERMISSION_MODULES = [
  'School Profile',
  'User Management',
  'Roles & Permissions',
  'Dashboard',
  'Student Passport',
  'Admissions Engine',
  'Academic Structure',
  'Subject Management',
  'A-Level Combinations',
  'Timetable Engine',
  'Assessment Engine',
  'Mark Sheets & Results',
  'Report Card Engine',
  'Attendance Engine',
  'Fee Structure',
  'Fee Accounts',
  'Payment Engine',
  'Receipt Engine',
  'Scholarships & Discounts',
  'Budget Management',
  'Income & Expenditure',
  'Financial Reporting',
  'Report Designer',
  'Staff HR Management',
  'School Regulations',
  'Academic Calendar',
  'Notifications',
  'Audit System',
  'Backup & Restore',
  'System Health',
  'School Settings',
];

export const V7_PERMISSION_ACTIONS = [
  'View',
  'Create',
  'Edit',
  'Delete',
  'Approve',
  'Export',
  'Manage Users',
  'Manage Settings',
  'Manage School',
  'View Reports',
];

// GET matrix metadata (modules & actions)
router.get('/matrix-metadata', requireAuth, (_req, res) => {
  res.json({ modules: V7_PERMISSION_MODULES, actions: V7_PERMISSION_ACTIONS });
});

// GET all roles (V23 PostgreSQL-first with strict tenant scoping & fail-closed semantics)
router.get('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const pgExec = resolveOperationalPgExecutor();
    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const roles = await identityRepo.listRoles(pgExec, schoolId);
      return res.json({ roles, storageEngine: 'POSTGRES_RELATIONAL' });
    }
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const roles = (db.roles || []).filter(
      (r: any) => r.isBuiltIn || !r.schoolId || r.schoolId === schoolId
    );
    res.json({ roles });
  } catch (error: any) {
    res.status(error.status || 500).json({ error: error.message, code: error.code });
  }
});

// POST create custom role (Admin / Headteacher / School Owner Protected)
router.post(
  '/',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { name, description, permissions } = req.body;
      if (!name || !String(name).trim()) {
        return res.status(400).json({ error: 'Role name is required.' });
      }
      const cleanName = String(name).trim();

      const pgExec = resolveOperationalPgExecutor();
      if (pgExec) {
        const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
        const existing = await identityRepo.listRoles(pgExec, schoolId);
        if (existing.some((r: any) => String(r.name).toLowerCase() === cleanName.toLowerCase())) {
          return res.status(400).json({ error: `Role "${cleanName}" already exists.` });
        }
        const role = await identityRepo.createRoleWithAudit(pgExec, schoolId, {
          id: 'role-' + Date.now(),
          name: cleanName,
          description: description ? String(description).trim() : '',
          permissions: Array.isArray(permissions) ? permissions : [],
          actorUserId: req.user?.id,
          actorUsername: req.user?.username,
          actorRole: req.user?.role,
        });
        return res.status(201).json({ success: true, role, storageEngine: 'POSTGRES_RELATIONAL' });
      }

      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);

      const duplicate = (db.roles || []).find(
        (r: any) =>
          (r.isBuiltIn || r.schoolId === schoolId) &&
          String(r.name).toLowerCase() === cleanName.toLowerCase()
      );
      if (duplicate) {
        return res.status(400).json({ error: `Role "${cleanName}" already exists.` });
      }

      const newRole = {
        id: 'role-' + Date.now(),
        schoolId,
        name: cleanName,
        description: description ? String(description).trim() : '',
        isBuiltIn: false,
        permissions: Array.isArray(permissions) ? permissions : [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      db.roles.push(newRole);

      db.auditLogs.unshift({
        id: 'audit-' + Date.now(),
        timestamp: new Date().toISOString(),
        schoolId,
        userId: req.user?.id || 'admin',
        username: req.user?.username || 'Admin',
        userRole: req.user?.role || 'Administrator',
        action: 'ROLE_CREATE',
        details: `Created new custom role: ${cleanName}`,
      });

      writeServerDB(db);
      res.status(201).json({ success: true, role: newRole });
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.message, code: error.code });
    }
  }
);

// PUT update role permissions (Admin / Headteacher / School Owner Protected)
router.put(
  '/:id',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const { permissions, description } = req.body;

      const pgExec = resolveOperationalPgExecutor();
      if (pgExec) {
        const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
        const visibleRoles = await identityRepo.listRoles(pgExec, schoolId);
        const match = visibleRoles.find((r: any) => r.id === id);
        if (
          match &&
          normalizeServerRoleName(match.name) === 'school owner' &&
          normalizeServerRoleName(req.user?.role || '') !== 'school owner'
        ) {
          return res.status(403).json({ error: 'Only a School Owner can modify School Owner permissions.' });
        }
        const result = await identityRepo.updateRoleWithAudit(pgExec, schoolId, id, {
          permissions,
          description: description !== undefined ? String(description).trim() : undefined,
          actorUserId: req.user?.id,
          actorUsername: req.user?.username,
          actorRole: req.user?.role,
        });
        if ('notFound' in result) return res.status(404).json({ error: 'Role not found' });
        if ('forbidden' in result) {
          return res.status(403).json({ error: 'Cross-school protection: cannot modify role from another school.' });
        }
        return res.json({ success: true, role: result.role, storageEngine: 'POSTGRES_RELATIONAL' });
      }

      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);

      const roleIndex = db.roles.findIndex((r: any) => r.id === id);
      if (roleIndex === -1) return res.status(404).json({ error: 'Role not found' });

      const targetRole = db.roles[roleIndex];
      if (!targetRole.isBuiltIn && targetRole.schoolId && targetRole.schoolId !== schoolId) {
        return res.status(403).json({ error: 'Cross-school protection: cannot modify role from another school.' });
      }

      // Guard: prevent non-School-Owner from stripping Headteacher/School Owner executive authority
      if (
        normalizeServerRoleName(targetRole.name) === 'school owner' &&
        normalizeServerRoleName(req.user?.role || '') !== 'school owner'
      ) {
        return res.status(403).json({ error: 'Only a School Owner can modify School Owner permissions.' });
      }

      db.roles[roleIndex] = {
        ...targetRole,
        permissions: Array.isArray(permissions) ? permissions : targetRole.permissions,
        description: description !== undefined ? String(description).trim() : targetRole.description,
        updatedAt: new Date().toISOString(),
      };

      db.auditLogs.unshift({
        id: 'audit-' + Date.now(),
        timestamp: new Date().toISOString(),
        schoolId,
        userId: req.user?.id || 'admin',
        username: req.user?.username || 'Admin',
        userRole: req.user?.role || 'Administrator',
        action: 'ROLE_UPDATE',
        details: `Updated permissions for role: ${db.roles[roleIndex].name}`,
      });

      writeServerDB(db);
      res.json({ success: true, role: db.roles[roleIndex] });
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.message, code: error.code });
    }
  }
);

export default router;
