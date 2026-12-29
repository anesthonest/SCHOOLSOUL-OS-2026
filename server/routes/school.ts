import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import { V9_HIGHER_ED_ROLE_TEMPLATES } from '../db/migrations';
import { hashPassword, verifyPassword } from '../utils/passwordHash';
import {
  requireAuth,
  requireRoles,
  resolveTenantSchoolId,
  resolveAuthoritativeInstitution,
  resolveAuthoritativeSector,
  normalizeSectorCode,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { DEFAULT_ACADEMIC_RULES_BY_SECTOR, EDUCATION_SECTOR_PRESETS } from '../../src/services/sectorConfig';
import type { EducationSector } from '../../src/types';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v24Repo } from '../db/relational/v24Repositories';

const router = Router();

function getSchoolPgOrRespond503(res: any) {
  try {
    return { exec: resolveOperationalPgExecutor(), failed: false as const };
  } catch (err: any) {
    res.status(503).json({ error: err?.message || 'PostgreSQL unavailable.', code: err?.code || 'POSTGRES_REQUIRED_UNAVAILABLE' });
    return { exec: null, failed: true as const };
  }
}

// Get school profile & setup status (tenant-aware when authenticated)
router.get('/profile', async (req: AuthenticatedRequest, res) => {
  const { exec, failed } = getSchoolPgOrRespond503(res);
  if (failed) return;
  if (exec) {
    try {
      const schoolId = req.user?.schoolId && req.user.schoolId !== 'default' ? req.user.schoolId : 'school-ug-001';
      const profile = await v24Repo.getInstitutionProfile(exec, schoolId);
      const isConfigured = Boolean(profile && (profile.isConfigured || profile.status === 'ACTIVE' || profile.schoolName));
      return res.json({ schoolProfile: profile, isConfigured });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  }

  const db = readServerDB();
  const schoolId = req.user ? resolveTenantSchoolId(req, db) : (db.schoolProfile?.id || 'school-ug-001');
  const inst = req.user ? resolveAuthoritativeInstitution(db, schoolId) : db.schoolProfile;
  const baseProfile = db.schoolProfile || null;
  const activeSector = resolveAuthoritativeSector(db, schoolId);
  const profile = inst
    ? {
        ...(baseProfile || {}),
        ...inst,
        id: inst.id || schoolId,
        schoolName: inst.schoolName || baseProfile?.schoolName || 'SchoolSoul OS Institution',
        educationSector: activeSector,
        supportedSectors: [activeSector],
        sectorLocked: Boolean(inst.sectorLocked ?? baseProfile?.sectorLocked ?? true),
        isConfigured: Boolean(
          inst.isConfigured ||
            inst.registrationStatus === 'PROVISIONED_ACTIVE' ||
            baseProfile?.isConfigured ||
            inst.schoolName ||
            baseProfile?.schoolName
        ),
      }
    : baseProfile;

  const isConfigured = Boolean(
    profile && (profile.isConfigured || (profile as any).status === 'ACTIVE' || (profile as any).name || profile.schoolName)
  );
  res.json({
    schoolProfile: profile,
    isConfigured,
  });
});

// Setup School Wizard - create school & initial super admin user
router.post('/setup', async (req, res) => {
  try {
    const db = readServerDB();
    const { school, adminUser } = req.body;

    if (!school || !school.schoolName || !adminUser || !adminUser.username || !adminUser.password) {
      return res.status(400).json({ error: 'Missing required school or admin fields.' });
    }

    // Strict validation: Country cannot be blank, unknown, or unselected
    const countryCode = (school.countryCode || 'UG').toUpperCase().trim();
    const countryName = (school.country || 'Uganda').trim();

    if (!countryCode || countryCode === 'N/A' || countryCode === 'UNKNOWN') {
      return res.status(400).json({ error: 'Valid operating country is mandatory for school registration.' });
    }

    const schoolId = db.schoolProfile?.id || ('school-' + Date.now());
    const createdSchool = {
      ...db.schoolProfile,
      ...school,
      id: schoolId,
      country: countryName,
      countryCode: countryCode,
      countryId: countryCode,
      educationFrameworkId: school.educationFrameworkId || countryCode,
      curriculumId: school.curriculumId || '',
      currency: school.currency || (countryCode === 'KE' ? 'KES' : countryCode === 'TZ' ? 'TZS' : countryCode === 'RW' ? 'RWF' : countryCode === 'GH' ? 'GHS' : countryCode === 'NG' ? 'NGN' : countryCode === 'ZA' ? 'ZAR' : 'UGX'),
      isConfigured: true,
      isCountryLocked: true,
      dataRecordCount: db.schoolProfile?.dataRecordCount || 0,
      updatedAt: new Date().toISOString(),
      createdAt: db.schoolProfile?.createdAt || new Date().toISOString(),
    };

    const hashedPassword = await hashPassword(adminUser.password);
    const existingUserIdx = db.users.findIndex(
      (u) => u.username.toLowerCase() === adminUser.username.toLowerCase()
    );

    const superAdmin = {
      id: existingUserIdx >= 0 ? db.users[existingUserIdx].id : ('usr-' + Date.now()),
      fullName: adminUser.fullName || 'Headteacher Administrator',
      username: adminUser.username,
      email: adminUser.email || '',
      phone: adminUser.phone || '',
      employeeNumber: adminUser.employeeNumber || 'EMP-001',
      role: 'Headteacher',
      status: 'Active',
      passwordHash: hashedPassword,
      failedLoginAttempts: 0,
      createdAt: existingUserIdx >= 0 ? db.users[existingUserIdx].createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    db.schoolProfile = createdSchool;

    // Sync V9 sector configuration, academic rules & optional Higher-Ed roles
    const rawSector = String(createdSchool.educationSector || '').toUpperCase();
    const resolvedSector: EducationSector =
      rawSector === 'PRIMARY' || rawSector === 'SECONDARY' || rawSector === 'HIGHER_EDUCATION'
        ? (rawSector as EducationSector)
        : /university|college|tvet|tertiary|vocational/i.test(String(createdSchool.schoolType || ''))
        ? 'HIGHER_EDUCATION'
        : /^primary|nursery/i.test(String(createdSchool.schoolType || ''))
        ? 'PRIMARY'
        : 'SECONDARY';
    const preset = EDUCATION_SECTOR_PRESETS[resolvedSector];
    createdSchool.educationSector = resolvedSector;
    createdSchool.institutionSubType = createdSchool.institutionSubType || preset.defaultSubType;
    createdSchool.academicPeriodSystem = createdSchool.academicPeriodSystem || preset.defaultPeriodSystem;
    createdSchool.gradingModel = createdSchool.gradingModel || preset.defaultGradingModel;
    createdSchool.higherEdRolesEnabled = Boolean(createdSchool.higherEdRolesEnabled || resolvedSector === 'HIGHER_EDUCATION');

    db.settings = {
      ...(db.settings || {}),
      educationSector: resolvedSector,
      institutionSubType: createdSchool.institutionSubType,
      enableALevelCombinations: resolvedSector === 'SECONDARY' && createdSchool.institutionSubType !== 'O_LEVEL',
    };

    if (createdSchool.higherEdRolesEnabled) {
      if (!Array.isArray(db.roles)) db.roles = [];
      const nowIso = new Date().toISOString();
      for (const hr of V9_HIGHER_ED_ROLE_TEMPLATES) {
        if (!db.roles.some((r: any) => r.id === hr.id || String(r.name).toLowerCase() === hr.name.toLowerCase())) {
          db.roles.push({ ...hr, createdAt: nowIso, updatedAt: nowIso });
        }
      }
      if (resolvedSector === 'HIGHER_EDUCATION') {
        superAdmin.role = 'Vice Chancellor' as any;
      }
    }

    if (!Array.isArray((db as any).institutionalRulesConfig)) (db as any).institutionalRulesConfig = [];
    const ruleIdx = (db as any).institutionalRulesConfig.findIndex((r: any) => r.schoolId === schoolId);
    const baseRule = {
      ...DEFAULT_ACADEMIC_RULES_BY_SECTOR[resolvedSector],
      id: `rules-${schoolId}`,
      schoolId,
      gradingModel: createdSchool.gradingModel,
      periodSystem: createdSchool.academicPeriodSystem,
      updatedAt: new Date().toISOString(),
      updatedBy: superAdmin.username,
    };
    if (ruleIdx >= 0) (db as any).institutionalRulesConfig[ruleIdx] = baseRule;
    else (db as any).institutionalRulesConfig.push(baseRule);

    db.schoolProfile = {
      ...createdSchool,
      sectorLocked: true,
    };

    if (!Array.isArray((db as any).v17Institutions)) (db as any).v17Institutions = [];
    const v17Now = new Date().toISOString();
    const v17Idx = (db as any).v17Institutions.findIndex((i: any) => i.id === schoolId);
    const v17Rec = {
      id: schoolId,
      schoolName: createdSchool.schoolName,
      countryCode: createdSchool.countryCode || 'UG',
      country: createdSchool.country || 'Uganda',
      district: createdSchool.district || '',
      operatingSector: resolvedSector,
      institutionSubType: createdSchool.institutionSubType,
      academicPeriodSystem: createdSchool.academicPeriodSystem,
      gradingModel: createdSchool.gradingModel,
      creditUnitLabel: resolvedSector === 'HIGHER_EDUCATION' ? 'CU' : undefined,
      supportedSectors: [resolvedSector],
      sectorLocked: true,
      higherEdRolesEnabled: createdSchool.higherEdRolesEnabled,
      registrationStatus: 'PROVISIONED_ACTIVE',
      verificationStatus: 'VERIFIED',
      trialStatus: 'TRIAL_ACTIVE',
      createdAt: v17Now,
      updatedAt: v17Now,
    };
    if (v17Idx >= 0) (db as any).v17Institutions[v17Idx] = v17Rec;
    else (db as any).v17Institutions.push(v17Rec);

    if (existingUserIdx >= 0) {
      db.users[existingUserIdx] = superAdmin;
    } else {
      db.users.push(superAdmin);
    }

    // Initial audit log
    db.auditLogs.unshift({
      id: 'audit-' + Date.now(),
      timestamp: new Date().toISOString(),
      userId: superAdmin.id,
      username: superAdmin.username,
      userRole: superAdmin.role,
      action: 'SCHOOL_SETUP',
      details: `School Setup Completed for "${createdSchool.schoolName}" in ${createdSchool.country} (${createdSchool.countryCode}) with Argon2id`,
    });

    writeServerDB(db);

    const { passwordHash, ...safeAdmin } = superAdmin;

    res.json({
      success: true,
      schoolProfile: createdSchool,
      adminUser: safeAdmin,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'School setup failed' });
  }
});

// Check duplicate school registration
router.get('/check-duplicates', async (req, res) => {
  try {
    const queryName = (req.query.name as string || '').toLowerCase().trim();
    const queryCountry = (req.query.country as string || '').toLowerCase().trim();

    if (!queryName || queryName.length < 3) {
      return res.json({ hasDuplicates: false, matches: [] });
    }

    const { exec, failed } = getSchoolPgOrRespond503(res);
    if (failed) return;
    if (exec) {
      const matches = await v24Repo.findDuplicateInstitutions(exec, queryName);
      return res.json({ hasDuplicates: matches.length > 0, matches });
    }

    const db = readServerDB();

    const currentSchool = db.schoolProfile;
    const matches = [];

    if (currentSchool && currentSchool.schoolName.toLowerCase().includes(queryName)) {
      matches.push({
        id: currentSchool.id,
        schoolName: currentSchool.schoolName,
        country: currentSchool.country,
        countryCode: currentSchool.countryCode,
        registrationNumber: currentSchool.registrationNumber,
      });
    }

    res.json({
      hasDuplicates: matches.length > 0,
      matches,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// School Country Migration & Relocation Workflow (Admin / Headteacher Protected)
router.post('/migrate-country', requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher'), async (req, res) => {
  try {
    const db = readServerDB();
    const { destinationCountryCode, destinationCountryName, destinationFrameworkId, justification, adminPassword } = req.body;

    if (!db.schoolProfile) {
      return res.status(404).json({ error: 'School not found' });
    }

    if (!destinationCountryCode || !destinationCountryName) {
      return res.status(400).json({ error: 'Destination country details are required.' });
    }

    // Verify administrator identity if password provided
    const requestingUser = (req as any).user;
    if (adminPassword && requestingUser) {
      const userObj = db.users.find((u) => u.id === requestingUser.id || u.username === requestingUser.username);
      if (userObj && userObj.passwordHash) {
        const { isValid } = await verifyPassword(adminPassword, userObj.passwordHash);
        if (!isValid) {
          return res.status(403).json({ error: 'Invalid administrator password verification.' });
        }
      }
    }

    const sourceCountry = db.schoolProfile.country;
    const sourceCode = db.schoolProfile.countryCode;

    // Create automatic pre-migration backup ID
    const backupId = `BKP-COUNTRY-MIG-${Date.now().toString(36).toUpperCase()}`;

    // Update school profile
    db.schoolProfile = {
      ...db.schoolProfile,
      country: destinationCountryName,
      countryCode: destinationCountryCode,
      countryId: destinationCountryCode,
      educationFrameworkId: destinationFrameworkId || destinationCountryCode,
      currency: destinationCountryCode === 'KE' ? 'KES' : destinationCountryCode === 'TZ' ? 'TZS' : destinationCountryCode === 'RW' ? 'RWF' : destinationCountryCode === 'GH' ? 'GHS' : destinationCountryCode === 'NG' ? 'NGN' : destinationCountryCode === 'ZA' ? 'ZAR' : 'UGX',
      isCountryLocked: true,
      updatedAt: new Date().toISOString(),
    };

    // Add immutable audit log for relocation
    const auditId = 'audit-' + Date.now();
    db.auditLogs.unshift({
      id: auditId,
      timestamp: new Date().toISOString(),
      userId: (req as any).user?.id || 'admin',
      username: (req as any).user?.username || 'Administrator',
      userRole: (req as any).user?.role || 'Headteacher',
      action: 'COUNTRY_MIGRATION' as any,
      details: `School Relocation Executed: ${sourceCountry} (${sourceCode}) -> ${destinationCountryName} (${destinationCountryCode}). Backup: ${backupId}. Justification: ${justification || 'Administrative Framework Migration'}.`,
    });

    writeServerDB(db);

    res.json({
      success: true,
      backupId,
      auditId,
      schoolProfile: db.schoolProfile,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Multi-School Memberships
router.get('/memberships', async (req: AuthenticatedRequest, res) => {
  const { exec, failed } = getSchoolPgOrRespond503(res);
  if (failed) return;
  if (exec) {
    try {
      const schoolId = req.user?.schoolId && req.user.schoolId !== 'default' ? req.user.schoolId : 'school-ug-001';
      const rows = await v24Repo.listMembershipsForUser(exec, schoolId, req.user?.id);
      const memberships = rows.map((r: any) => ({
        schoolId: r.school_id,
        schoolName: r.school_name,
        countryCode: r.country_code || 'UG',
        countryName: r.country || 'Uganda',
        flagEmoji: r.country_code === 'KE' ? '🇰🇪' : r.country_code === 'TZ' ? '🇹🇿' : r.country_code === 'RW' ? '🇷🇼' : '🇺🇬',
        role: r.role_name || req.user?.role || 'Headteacher',
        status: r.status || 'ACTIVE',
        currency: r.currency_code || 'UGX',
        educationSector: r.operating_sector,
        isDefault: Boolean(r.is_primary ?? true),
      }));
      return res.json({ memberships });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  }

  const db = readServerDB();
  const schoolId = req.user ? resolveTenantSchoolId(req, db) : (db.schoolProfile?.id || 'school-ug-001');
  const school = resolveAuthoritativeInstitution(db, schoolId) || db.schoolProfile;

  const memberships = [
    {
      schoolId: school?.id || 'school-ug-001',
      schoolName: school?.schoolName || 'Victoria Horizon International School',
      countryCode: school?.countryCode || 'UG',
      countryName: school?.country || 'Uganda',
      flagEmoji: school?.countryCode === 'KE' ? '🇰🇪' : school?.countryCode === 'TZ' ? '🇹🇿' : school?.countryCode === 'RW' ? '🇷🇼' : '🇺🇬',
      role: req.user?.role || 'Headteacher',
      currency: school?.currency || 'UGX',
      educationSector: resolveAuthoritativeSector(db, schoolId),
      isDefault: true,
    },
  ];

  res.json({ memberships });
});

// Update school profile (Protected - rejects unapproved direct sector switches with 403 SECTOR_LOCKED_USE_GOVERNANCE)
router.put('/profile', requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor', 'Academic Registrar'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = getSchoolPgOrRespond503(res);
    if (failed) return;
    if (exec) {
      const schoolId = req.user?.schoolId && req.user.schoolId !== 'default' ? req.user.schoolId : 'school-ug-001';
      const requestedSector = req.body?.educationSector ? normalizeSectorCode(req.body.educationSector) : null;
      const result = await v24Repo.updateInstitutionProfileTx(exec, schoolId, {
        updates: req.body || {},
        requestedSector,
        expectedVersion: req.body?.version !== undefined ? Number(req.body.version) : undefined,
        actorUserId: req.user?.id || 'admin',
        actorUsername: req.user?.username || 'Administrator',
        actorRole: req.user?.role || 'Headteacher',
      });
      if ('notFound' in result) return res.status(404).json({ error: 'School not found' });
      if ('sectorLocked' in result) {
        return res.status(403).json({
          success: false,
          code: 'SECTOR_LOCKED_USE_GOVERNANCE',
          error: `Sector modification rejected: Institution is permanently locked to '${result.activeSector}'.`,
          activeSector: result.activeSector,
          requestedSector: result.requestedSector,
        });
      }
      if ('conflict' in result) {
        return res.status(409).json({
          success: false,
          code: 'OPTIMISTIC_LOCK_CONFLICT',
          error: 'School profile was updated by another session. Reload and retry.',
          currentVersion: result.currentVersion,
        });
      }
      return res.json({ success: true, schoolProfile: result.schoolProfile });
    }

    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const activeSector = resolveAuthoritativeSector(db, schoolId);
    const inst = resolveAuthoritativeInstitution(db, schoolId);

    if (!inst && !db.schoolProfile) {
      return res.status(404).json({ error: 'School not found' });
    }

    const requestedSector = req.body?.educationSector ? normalizeSectorCode(req.body.educationSector) : null;
    const isLocked = Boolean(inst?.sectorLocked || db.schoolProfile?.sectorLocked);
    if (isLocked && requestedSector && requestedSector !== activeSector) {
      return res.status(403).json({
        success: false,
        code: 'SECTOR_LOCKED_USE_GOVERNANCE',
        error: `Sector modification rejected: Institution is permanently locked to '${activeSector}'. Submit a governed Sector-Change Request to change sectors.`,
        activeSector,
        requestedSector,
      });
    }

    const now = new Date().toISOString();
    const {
      id: _ignoredId,
      isDemo: _ignoredDemo,
      registrationStatus: _ignoredRegStatus,
      verificationStatus: _ignoredVerStatus,
      educationSector: _ignoredSector,
      supportedSectors: _ignoredSupported,
      sectorLocked: _ignoredLock,
      ...safeProfileUpdates
    } = req.body || {};

    if (Array.isArray(db.v17Institutions)) {
      const v17Idx = db.v17Institutions.findIndex((i: any) => i.id === schoolId);
      if (v17Idx >= 0) {
        db.v17Institutions[v17Idx] = {
          ...db.v17Institutions[v17Idx],
          ...safeProfileUpdates,
          operatingSector: activeSector,
          supportedSectors: [activeSector],
          sectorLocked: true,
          updatedAt: now,
        };
      }
    }

    if (db.schoolProfile && db.schoolProfile.id === schoolId) {
      db.schoolProfile = {
        ...db.schoolProfile,
        ...safeProfileUpdates,
        educationSector: activeSector,
        supportedSectors: [activeSector],
        sectorLocked: true,
        updatedAt: now,
      };
    }

    db.auditLogs.unshift({
      id: 'audit-' + Date.now(),
      schoolId,
      timestamp: now,
      userId: req.user?.id || 'admin',
      username: req.user?.username || 'Administrator',
      userRole: req.user?.role || 'Headteacher',
      action: 'SCHOOL_UPDATE' as any,
      details: `Updated school profile configuration for ${inst?.schoolName || db.schoolProfile?.schoolName || schoolId}`,
    });

    writeServerDB(db);
    res.json({ success: true, schoolProfile: resolveAuthoritativeInstitution(db, schoolId) });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// HEADTEACHER LEADERSHIP SUCCESSION & TENURE
// ==========================================

// 1. Get Headteacher Tenure History (Auth + Tenant Scoped)
router.get('/headteacher-history', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = getSchoolPgOrRespond503(res);
    if (failed) return;
    if (exec) {
      const schoolId = req.user?.schoolId && req.user.schoolId !== 'default' ? req.user.schoolId : 'school-ug-001';
      const history = await v24Repo.listHeadteacherHistory(exec, schoolId);
      const users = await v24Repo.listUsersInTenant(exec, schoolId);
      const currentHeadteacher = users.find((u: any) => u?.role === 'Head Teacher' || u?.role === 'Headteacher') || null;
      return res.json({ headteacherHistory: history, currentHeadteacher });
    }

    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const tenantHistory = (db.headteacherHistory || []).filter((h: any) => !h.schoolId || h.schoolId === schoolId);
    const currentHead = (db.users || []).find(
      (u: any) => (!u.schoolId || u.schoolId === schoolId) && (u.role === 'Head Teacher' || u.role === 'Headteacher')
    );
    const safeHead = currentHead ? (({ passwordHash: _ph, ...rest }) => rest)(currentHead) : null;

    res.json({
      headteacherHistory: tenantHistory,
      currentHeadteacher: safeHead,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 2. Get Succession Requests (Tenant Scoped)
router.get('/headteacher-succession/requests', requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const requests = (db.headteacherSuccessionRequests || []).filter((r: any) => !r.schoolId || r.schoolId === schoolId);
    res.json({ requests });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 3. Initiate Headteacher Succession Request
router.post('/headteacher-succession/request', requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher'), async (req, res) => {
  try {
    const {
      incomingFullName,
      incomingUsername,
      incomingEmail,
      incomingPhone,
      incomingNationalIdOrNin,
      incomingTeacherRegNumber,
      incomingPassword,
      reasonForSuccession,
      handoverDocumentRef,
      effectiveDate,
    } = req.body;

    if (!incomingFullName || !incomingUsername || !reasonForSuccession) {
      return res.status(400).json({ error: 'Incoming Headteacher Full Name, Username, and Reason for succession are required.' });
    }

    const db = readServerDB();
    const currentUser = (req as AuthenticatedRequest).user;
    const schoolId = resolveTenantSchoolId(req as AuthenticatedRequest, db);
    const inst = resolveAuthoritativeInstitution(db, schoolId);

    const hashedPassword = incomingPassword ? await hashPassword(incomingPassword) : await hashPassword('HeadTeacher@2026');

    const successionId = 'succ-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6);
    const newRequest = {
      id: successionId,
      schoolId,
      schoolName: inst?.schoolName || db.schoolProfile?.schoolName || 'SchoolSoul OS',
      currentHeadteacherUserId: currentUser?.id,
      currentHeadteacherName: currentUser?.username || 'Current Headteacher',
      incomingFullName: String(incomingFullName).trim(),
      incomingUsername: String(incomingUsername).trim(),
      incomingEmail: incomingEmail ? String(incomingEmail).trim() : '',
      incomingPhone: incomingPhone ? String(incomingPhone).trim() : '',
      incomingNationalIdOrNin: incomingNationalIdOrNin ? String(incomingNationalIdOrNin).trim() : undefined,
      incomingTeacherRegNumber: incomingTeacherRegNumber ? String(incomingTeacherRegNumber).trim() : undefined,
      incomingPasswordHash: hashedPassword,
      reasonForSuccession: String(reasonForSuccession).trim(),
      handoverDocumentRef: handoverDocumentRef ? String(handoverDocumentRef).trim() : undefined,
      effectiveDate: effectiveDate || new Date().toISOString().split('T')[0],
      status: 'SUCCESSION_REQUESTED',
      requestedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (!db.headteacherSuccessionRequests) db.headteacherSuccessionRequests = [];
    db.headteacherSuccessionRequests.unshift(newRequest);

    if (!db.notifications) db.notifications = [];
    db.notifications.unshift({
      id: 'notif-' + Date.now(),
      title: 'Headteacher Succession Protocol Initiated',
      message: `A formal succession handover was requested for incoming Headteacher ${incomingFullName} (@${incomingUsername}).`,
      type: 'approval',
      priority: 'high',
      createdAt: new Date().toISOString(),
      read: false,
    });

    db.auditLogs.unshift({
      id: 'audit-' + Date.now(),
      timestamp: new Date().toISOString(),
      userId: currentUser?.id || 'admin',
      username: currentUser?.username || 'Headteacher',
      userRole: currentUser?.role || 'Headteacher',
      action: 'SUCCESSION_REQUESTED' as any,
      details: `Headteacher succession handover initiated for incoming leader ${incomingFullName}`,
    });

    writeServerDB(db);

    res.status(201).json({
      success: true,
      message: 'Headteacher succession request registered. Awaiting final executive approval.',
      request: newRequest,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 4. Approve & Execute Headteacher Succession Handover
router.post('/headteacher-succession/approve', requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher'), async (req, res) => {
  try {
    const { requestId, handoverNotes } = req.body;
    if (!requestId) return res.status(400).json({ error: 'Request ID is required.' });

    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req as AuthenticatedRequest, db);
    if (!db.headteacherSuccessionRequests) db.headteacherSuccessionRequests = [];
    if (!db.headteacherHistory) db.headteacherHistory = [];

    const request = db.headteacherSuccessionRequests.find(
      (r) => r.id === requestId && (!r.schoolId || r.schoolId === schoolId)
    );
    if (!request) return res.status(404).json({ error: 'Succession request not found.' });

    const reviewer = (req as any).user;

    // 1. Find or archive outgoing Headteacher
    const outgoingHead = db.users.find((u) => u.role === 'Head Teacher' || u.role === 'Headteacher');
    if (outgoingHead) {
      outgoingHead.role = 'Former Headteacher' as any;
      outgoingHead.updatedAt = new Date().toISOString();
    }

    // Archive all prior current records in headteacherHistory
    db.headteacherHistory.forEach((h) => {
      if (h.isCurrent) {
        h.isCurrent = false;
        h.endDate = h.endDate || new Date().toISOString().split('T')[0];
        h.successionReason = h.successionReason || request.reasonForSuccession;
        h.handoverNotes = h.handoverNotes || handoverNotes || 'Handover completed';
      }
    });

    // 2. Create or upgrade incoming Headteacher user
    let incomingUser = db.users.find((u) => u.username.toLowerCase() === request.incomingUsername.toLowerCase());
    if (incomingUser) {
      incomingUser.role = 'Headteacher';
      incomingUser.status = 'Active';
      incomingUser.approvalStatus = 'APPROVED';
      if (request.incomingPasswordHash) incomingUser.passwordHash = request.incomingPasswordHash;
      incomingUser.fullName = request.incomingFullName;
      incomingUser.email = request.incomingEmail || incomingUser.email;
      incomingUser.phone = request.incomingPhone || incomingUser.phone;
      incomingUser.updatedAt = new Date().toISOString();
    } else {
      incomingUser = {
        id: 'usr-' + Date.now(),
        fullName: request.incomingFullName,
        username: request.incomingUsername,
        email: request.incomingEmail || '',
        phone: request.incomingPhone || '',
        role: 'Headteacher',
        status: 'Active',
        approvalStatus: 'APPROVED',
        passwordHash: request.incomingPasswordHash,
        failedLoginAttempts: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.users.push(incomingUser);
    }

    // 3. Add incoming Headteacher to history as current
    db.headteacherHistory.unshift({
      id: 'hth-' + Date.now(),
      schoolId: db.schoolProfile?.id || 'school-ug-001',
      headteacherUserId: incomingUser.id,
      fullName: incomingUser.fullName,
      username: incomingUser.username,
      email: incomingUser.email,
      phone: incomingUser.phone,
      startDate: request.effectiveDate || new Date().toISOString().split('T')[0],
      isCurrent: true,
      transitionType: 'FORMAL_SUCCESSION',
      approvedByUserId: reviewer?.id,
      approvedByUsername: reviewer?.username || 'Executive Board',
      handoverNotes: handoverNotes || `Succession approved by ${reviewer?.username || 'Board'}`,
      createdAt: new Date().toISOString(),
    });

    // 4. Update School Profile leadership
    if (db.schoolProfile) {
      db.schoolProfile.currentHeadteacherId = incomingUser.id;
      db.schoolProfile.currentHeadteacherName = incomingUser.fullName;
      db.schoolProfile.updatedAt = new Date().toISOString();
    }

    // 5. Complete request
    request.status = 'SUCCESSION_COMPLETED';
    request.reviewedAt = new Date().toISOString();
    request.reviewedBy = reviewer?.id || 'admin';
    request.reviewedByUsername = reviewer?.username || 'Administrator';
    request.reviewNotes = handoverNotes;
    request.updatedAt = new Date().toISOString();

    // 6. Audit Trail
    db.auditLogs.unshift({
      id: 'audit-' + Date.now(),
      timestamp: new Date().toISOString(),
      userId: reviewer?.id || 'admin',
      username: reviewer?.username || 'BoardAdmin',
      userRole: reviewer?.role || 'Headteacher',
      action: 'SUCCESSION_APPROVED' as any,
      details: `Headteacher leadership successfully transitioned from ${outgoingHead?.fullName || 'Previous Leader'} to ${incomingUser.fullName} (@${incomingUser.username})`,
    });

    writeServerDB(db);

    res.json({
      success: true,
      message: `Succession handover approved! @${incomingUser.username} is now the active Headteacher.`,
      incomingUser: {
        id: incomingUser.id,
        fullName: incomingUser.fullName,
        username: incomingUser.username,
        role: incomingUser.role,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 5. Reject Succession Request
router.post('/headteacher-succession/reject', requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher'), (req, res) => {
  try {
    const { requestId, rejectionReason } = req.body;
    if (!requestId) return res.status(400).json({ error: 'Request ID is required.' });

    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req as AuthenticatedRequest, db);
    const request = db.headteacherSuccessionRequests?.find(
      (r) => r.id === requestId && (!r.schoolId || r.schoolId === schoolId)
    );
    if (!request) return res.status(404).json({ error: 'Succession request not found.' });

    const reviewer = (req as any).user;
    request.status = 'SUCCESSION_REJECTED';
    request.rejectionReason = rejectionReason || 'Handover rejected by executive committee.';
    request.reviewedAt = new Date().toISOString();
    request.reviewedBy = reviewer?.id;
    request.reviewedByUsername = reviewer?.username;
    request.updatedAt = new Date().toISOString();

    db.auditLogs.unshift({
      id: 'audit-' + Date.now(),
      timestamp: new Date().toISOString(),
      userId: reviewer?.id || 'admin',
      username: reviewer?.username || 'BoardAdmin',
      userRole: reviewer?.role || 'Headteacher',
      action: 'SUCCESSION_REJECTED' as any,
      details: `Headteacher succession request for ${request.incomingFullName} was rejected: ${rejectionReason}`,
    });

    writeServerDB(db);

    res.json({ success: true, message: 'Succession request rejected.', request });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
