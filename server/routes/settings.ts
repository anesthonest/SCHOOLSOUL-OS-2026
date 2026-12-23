import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  requireAuth,
  requireRoles,
  resolveTenantSchoolId,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { systemRepo } from '../db/relational/v23Repositories';

const router = Router();

const DEFAULT_SETTINGS = {
  enableALevelCombinations: true,
  multiSessionAttendanceEnabled: true,
  enableLessonAttendance: false,
  enableLibrary: true,
  enableClinic: true,
  enableTransport: true,
  enableMarket: true,
  enableAccommodation: true,
  enableResearch: true,
  enableInternships: true,
  enableTvetWorkshops: true,
};

// GET settings (V23 PostgreSQL-first tenant-scoped system config)
router.get('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const pgExec = resolveOperationalPgExecutor();
    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const s = await systemRepo.getSystemConfig(pgExec, schoolId, 'settings');
      return res.json({
        settings: { ...DEFAULT_SETTINGS, ...s },
        storageEngine: 'POSTGRES_RELATIONAL',
      });
    }
    const db = readServerDB();
    const s = db.settings || {};
    res.json({
      settings: {
        enableALevelCombinations: s.enableALevelCombinations !== false,
        multiSessionAttendanceEnabled: s.multiSessionAttendanceEnabled !== false,
        enableLessonAttendance: Boolean(s.enableLessonAttendance),
        enableLibrary: s.enableLibrary !== false,
        enableClinic: s.enableClinic !== false,
        enableTransport: s.enableTransport !== false,
        enableMarket: s.enableMarket !== false,
        enableAccommodation: s.enableAccommodation !== false,
        enableResearch: s.enableResearch !== false,
        enableInternships: s.enableInternships !== false,
        enableTvetWorkshops: s.enableTvetWorkshops !== false,
        ...s,
      },
    });
  } catch (error: any) {
    res.status(error.status || 500).json({ error: error.message, code: error.code });
  }
});

// PUT update settings (Protected - Admin, School Owner, Headteacher, VC, Registrar)
router.put(
  '/',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor', 'Academic Registrar'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const pgExec = resolveOperationalPgExecutor();
      if (pgExec) {
        const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
        const existing = await systemRepo.getSystemConfig(pgExec, schoolId, 'settings');
        const nextSettings = { ...DEFAULT_SETTINGS, ...existing, ...req.body };
        const saved = await systemRepo.setSystemConfig(pgExec, schoolId, 'settings', nextSettings, {
          userId: req.user?.id,
          username: req.user?.username,
          userRole: req.user?.role,
        });
        return res.json({ success: true, settings: saved, storageEngine: 'POSTGRES_RELATIONAL' });
      }

      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const newSettings = {
        ...(db.settings || {}),
        ...req.body,
      };

      db.settings = newSettings;

      db.auditLogs.unshift({
        id: 'audit-' + Date.now(),
        schoolId,
        timestamp: new Date().toISOString(),
        userId: req.user?.id || req.body.operatorUserId || 'admin',
        username: req.user?.username || req.body.operatorUsername || 'Admin',
        userRole: req.user?.role || 'Administrator',
        action: 'SETTINGS_UPDATE',
        details: 'System settings & security policies updated',
      });

      writeServerDB(db);

      res.json({ success: true, settings: newSettings });
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.message, code: error.code });
    }
  }
);

export default router;
