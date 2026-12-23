import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  requireAuth,
  requireRoles,
  resolveTenantSchoolId,
  belongsToTenant,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { systemRepo } from '../db/relational/v23Repositories';

const router = Router();

// GET audit logs (Protected & strictly tenant-scoped — Admin, Headteacher, DOS, Bursar)
router.get(
  '/',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Director of Studies (DOS)', 'Bursar / Accountant'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const pgExec = resolveOperationalPgExecutor();
      if (pgExec) {
        const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
        const auditLogs = await systemRepo.listAuditLogs(pgExec, schoolId, {
          limit: req.query.limit ? Number(req.query.limit) : 200,
          offset: req.query.offset ? Number(req.query.offset) : 0,
        });
        return res.json({ auditLogs, storageEngine: 'POSTGRES_RELATIONAL' });
      }
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const auditLogs = (db.auditLogs || []).filter((l: any) =>
        !l.schoolId ? schoolId === (db.schoolProfile?.id || 'school-ug-001') : belongsToTenant(l.schoolId, schoolId)
      );
      res.json({ auditLogs });
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.message, code: error.code });
    }
  }
);

// POST new audit entry (Authenticated & tenant-scoped)
router.post('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { action, details, deviceInfo } = req.body;
    const pgExec = resolveOperationalPgExecutor();
    const id = 'audit-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);

    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const log = await systemRepo.createAuditLog(pgExec, schoolId, {
        id,
        userId: req.user?.id || 'anonymous',
        username: req.user?.username || 'System',
        userRole: req.user?.role || 'System',
        action: String(action || 'AUDIT_EVENT'),
        details: String(details || ''),
        metadata: {
          ipAddress: req.ip || req.socket.remoteAddress || '127.0.0.1',
          deviceInfo: deviceInfo || req.headers['user-agent'] || '',
        },
      });
      return res.json({ success: true, log, storageEngine: 'POSTGRES_RELATIONAL' });
    }

    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);

    const newLog = {
      id,
      schoolId,
      timestamp: new Date().toISOString(),
      userId: req.user?.id || 'anonymous',
      username: req.user?.username || 'System',
      userRole: req.user?.role || 'System',
      action: String(action || 'AUDIT_EVENT'),
      details: String(details || ''),
      ipAddress: req.ip || req.socket.remoteAddress || '127.0.0.1',
      deviceInfo: deviceInfo || req.headers['user-agent'] || '',
    };

    db.auditLogs.unshift(newLog);
    writeServerDB(db);

    res.json({ success: true, log: newLog });
  } catch (error: any) {
    res.status(error.status || 500).json({ error: error.message, code: error.code });
  }
});

export default router;
