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
  currency: 'UGX',
  academicYear: String(new Date().getFullYear()),
  activeTermOrSemester: 'Term 1',
  notificationsEnabled: true,
  feeReminderDaysBeforeDue: 7,
  reportTemplateStyle: 'STANDARD_INSTITUTIONAL',
  showSchoolMottoOnReports: true,
  showLogoOnReports: true,
  brandAccentHex: '#d4af37',
  allowRuleSelfApproval: false,
};

const ALLOWED_SETTINGS_KEYS = new Set(Object.keys(DEFAULT_SETTINGS).concat([
  'receiptPrefix',
  'invoicePrefix',
  'timezone',
  'dateFormat',
  'gradingDisplayMode',
  'attendanceCutoffTime',
  'parentPortalAnnouncementsEnabled',
  'studentPortalEnabled',
  'smsSenderLabel',
  'emailReplyTo',
  'reportFooterNote',
  'clearanceRequireZeroBalance',
  'enableFeedingProgram',
  'enableGuardianPickupCodes',
]));

function sanitizeSettingsPatch(input: any): Record<string, any> {
  if (!input || typeof input !== 'object') return {};
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(input)) {
    if (!ALLOWED_SETTINGS_KEYS.has(k)) continue;
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    clean[k] = v;
  }
  return clean;
}

function getTenantSettings(db: any, schoolId: string) {
  const byTenant = (db as any).tenantSettings || {};
  const isPrimarySchool = !db.schoolProfile?.id || db.schoolProfile.id === schoolId;
  const legacyBase = isPrimarySchool ? (db.settings || {}) : {};
  const tenantOverride = byTenant[schoolId] || {};
  return {
    ...DEFAULT_SETTINGS,
    ...legacyBase,
    ...tenantOverride,
  };
}

// GET settings (V23 PostgreSQL-first, tenant-isolated in both PG and LocalPersistentStore)
router.get('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const pgExec = resolveOperationalPgExecutor();
    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const s = await systemRepo.getSystemConfig(pgExec, schoolId, 'settings');
      return res.json({
        schoolId,
        settings: { ...DEFAULT_SETTINGS, ...s },
        storageEngine: 'POSTGRES_RELATIONAL',
      });
    }
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    res.json({
      schoolId,
      settings: getTenantSettings(db, schoolId),
    });
  } catch (error: any) {
    res.status(error.status || 500).json({ error: error.message, code: error.code });
  }
});

// PUT update settings (Protected, tenant-isolated, allowlisted keys only)
router.put(
  '/',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor', 'Academic Registrar'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const patch = sanitizeSettingsPatch(req.body);
      if (Object.keys(patch).length === 0) {
        return res.status(400).json({ error: 'No permitted configuration fields were supplied.' });
      }
      if (patch.feeReminderDaysBeforeDue !== undefined) {
        const days = Number(patch.feeReminderDaysBeforeDue);
        if (!Number.isFinite(days) || days < 0 || days > 90) {
          return res.status(400).json({ error: 'feeReminderDaysBeforeDue must be between 0 and 90.' });
        }
        patch.feeReminderDaysBeforeDue = Math.round(days);
      }

      const pgExec = resolveOperationalPgExecutor();
      if (pgExec) {
        const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
        const existing = await systemRepo.getSystemConfig(pgExec, schoolId, 'settings');
        const nextSettings = { ...DEFAULT_SETTINGS, ...existing, ...patch };
        const saved = await systemRepo.setSystemConfig(pgExec, schoolId, 'settings', nextSettings, {
          userId: req.user?.id,
          username: req.user?.username,
          userRole: req.user?.role,
        });
        return res.json({ success: true, schoolId, settings: saved, storageEngine: 'POSTGRES_RELATIONAL' });
      }

      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      if (!(db as any).tenantSettings || typeof (db as any).tenantSettings !== 'object') {
        (db as any).tenantSettings = {};
      }
      const nextSettings = {
        ...getTenantSettings(db, schoolId),
        ...patch,
        updatedAt: new Date().toISOString(),
        updatedBy: req.user?.username || 'Admin',
      };

      (db as any).tenantSettings[schoolId] = nextSettings;
      if (db.schoolProfile?.id === schoolId) {
        db.settings = { ...(db.settings || {}), ...patch };
      }

      if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
      db.auditLogs.unshift({
        id: 'audit-' + Date.now(),
        schoolId,
        timestamp: new Date().toISOString(),
        userId: req.user?.id || 'admin',
        username: req.user?.username || 'Admin',
        userRole: req.user?.role || 'Administrator',
        action: 'SETTINGS_UPDATE',
        details: `Updated tenant settings keys: ${Object.keys(patch).join(', ')}`,
      });

      writeServerDB(db);

      res.json({ success: true, schoolId, settings: nextSettings });
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.message, code: error.code });
    }
  }
);

export default router;
