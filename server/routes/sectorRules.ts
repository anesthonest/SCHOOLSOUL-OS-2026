import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import { V9_HIGHER_ED_ROLE_TEMPLATES } from '../db/migrations';
import {
  requireAuth,
  requireRoles,
  resolveTenantSchoolId,
  belongsToTenant,
  enforceSeparationOfDuties,
  resolveAuthoritativeInstitution,
  isSectorFailure,
  resolveAuthoritativeSector,
  resolveAuthoritativeSectorStrict,
  resolveInstitutionSectorRecord,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import {
  EDUCATION_SECTOR_PRESETS,
  DEFAULT_ACADEMIC_RULES_BY_SECTOR,
  resolveInstitutionSector,
  getSectorTerminology,
  normalizeEducationSector,
  getSectorModuleConfig,
} from '../../src/services/sectorConfig';
import type { EducationSector, AcademicRulesConfig, InstitutionSubType } from '../../src/types';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { systemRepo } from '../db/relational/v23Repositories';
import { v24Repo } from '../db/relational/v24Repositories';

export const sectorRouter = Router();
export const rulesEngineRouter = Router();

function getSectorPgOrRespond503(res: any) {
  try {
    return { exec: resolveOperationalPgExecutor(), failed: false as const };
  } catch (err: any) {
    res.status(503).json({ success: false, error: err?.message || 'PostgreSQL unavailable.', code: err?.code || 'POSTGRES_REQUIRED_UNAVAILABLE' });
    return { exec: null, failed: true as const };
  }
}

sectorRouter.use(requireAuth);
rulesEngineRouter.use(requireAuth);

function getOrBuildTenantRules(db: any, schoolId: string): AcademicRulesConfig {
  const existing = (db.institutionalRulesConfig || []).find(
    (r: any) => belongsToTenant(r.schoolId, schoolId)
  );
  const sector = resolveAuthoritativeSector(db, schoolId);
  const base = DEFAULT_ACADEMIC_RULES_BY_SECTOR[sector] || DEFAULT_ACADEMIC_RULES_BY_SECTOR.SECONDARY;
  if (existing) {
    return {
      ...base,
      ...existing,
      schoolId,
    };
  }
  const tenantCfg = (db as any).tenantSettings?.[schoolId];
  const isMain = db.schoolProfile?.id === schoolId;
  const effectiveALevel = tenantCfg?.enableALevelCombinations !== undefined
    ? tenantCfg.enableALevelCombinations
    : isMain
      ? db.settings?.enableALevelCombinations
      : true;
  return {
    ...base,
    id: `rules-${schoolId}`,
    schoolId,
    enableALevelCombinations: effectiveALevel !== false && sector === 'SECONDARY',
    updatedAt: new Date().toISOString(),
    updatedBy: 'system',
  };
}

// GET /api/sector/config — Tenant-isolated resolved sector configuration, presets, terminology, rules
sectorRouter.get('/config', async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = getSectorPgOrRespond503(res);
    if (failed) return;
    if (exec) {
      const schoolId = req.user?.schoolId && req.user.schoolId !== 'default' ? req.user.schoolId : 'school-ug-001';
      const inst = await v24Repo.getInstitutionProfile(exec, schoolId);
      const savedSettings = await systemRepo.getSystemConfig(exec, schoolId, 'sector_config');
      const resolved = resolveInstitutionSector(inst, savedSettings);
      const terminology = getSectorTerminology(inst, savedSettings);
      const baseRules = DEFAULT_ACADEMIC_RULES_BY_SECTOR[resolved.sector] || DEFAULT_ACADEMIC_RULES_BY_SECTOR.SECONDARY;
      const rulesConfig = { ...baseRules, ...(savedSettings?.rulesConfig || {}), schoolId };
      return res.json({
        success: true,
        schoolId,
        ...resolved,
        sectorLocked: Boolean(inst?.sectorLocked ?? true),
        terminology,
        rulesConfig,
        presets: EDUCATION_SECTOR_PRESETS,
        allowRuleSelfApproval: Boolean(savedSettings?.allowRuleSelfApproval),
        higherEdRolesEnabled: Boolean(inst?.higherEdRolesEnabled || resolved.sector === 'HIGHER_EDUCATION'),
        higherEdRoleTemplates: V9_HIGHER_ED_ROLE_TEMPLATES.map((r) => ({ id: r.id, name: r.name, description: r.description })),
      });
    }

    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const tenantInst = resolveAuthoritativeInstitution(db, schoolId);
    const tenantSettings = db.schoolProfile?.id === schoolId ? db.settings : undefined;
    const resolved = resolveInstitutionSector(tenantInst, tenantSettings);
    const terminology = getSectorTerminology(tenantInst, tenantSettings);
    const rulesConfig = getOrBuildTenantRules(db, schoolId);
    const sectorLocked = Boolean(
      tenantInst?.sectorLocked ||
        (db.v17Institutions || []).some((i: any) => i.id === schoolId && i.sectorLocked)
    );

    res.json({
      success: true,
      schoolId,
      ...resolved,
      sectorLocked,
      terminology,
      rulesConfig,
      presets: EDUCATION_SECTOR_PRESETS,
      allowRuleSelfApproval: Boolean(
        (db as any).tenantSettings?.[schoolId]?.allowRuleSelfApproval ??
          (db.schoolProfile?.id === schoolId ? db.settings?.allowRuleSelfApproval : false)
      ),
      higherEdRolesEnabled: Boolean(
        tenantInst?.higherEdRolesEnabled || resolved.sector === 'HIGHER_EDUCATION'
      ),
      higherEdRoleTemplates: V9_HIGHER_ED_ROLE_TEMPLATES.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
      })),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/sector/modules — Dedicated sector module availability matrix
sectorRouter.get('/modules', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const tenantInst = resolveAuthoritativeInstitution(db, schoolId);
    const tenantSettings = db.schoolProfile?.id === schoolId ? db.settings : undefined;
    const resolved = resolveInstitutionSector(tenantInst, tenantSettings);
    const rulesConfig = getOrBuildTenantRules(db, schoolId);
    const effectiveSettings = {
      ...(tenantSettings || {}),
      enableALevelCombinations: rulesConfig.enableALevelCombinations,
    };
    const matrix = getSectorModuleConfig(resolved.sector, resolved.subType, effectiveSettings);
    res.json({
      success: true,
      schoolId,
      sectorLocked: Boolean(tenantInst?.sectorLocked),
      matrix,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT /api/sector/config — Within-sector config updates only; locked cross-sector instant switching blocked (403)
sectorRouter.put(
  '/config',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor', 'Academic Registrar'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { exec, failed } = getSectorPgOrRespond503(res);
      if (failed) return;
      if (exec) {
        const schoolId = req.user?.schoolId && req.user.schoolId !== 'default' ? req.user.schoolId : 'school-ug-001';
        const inst = await v24Repo.getInstitutionProfile(exec, schoolId);
        const resolvedPg = resolveInstitutionSectorRecord(inst);
        if (isSectorFailure(resolvedPg)) {
          return res.status(resolvedPg.httpStatus).json({
            success: false,
            code: resolvedPg.code,
            error: resolvedPg.message,
          });
        }
        const currentLockedSector = resolvedPg.sector;
        const incomingSector = req.body?.educationSector ? normalizeEducationSector(String(req.body.educationSector)) : undefined;
        if (Boolean(inst?.sectorLocked ?? true) && incomingSector && incomingSector !== currentLockedSector) {
          return res.status(403).json({
            success: false,
            code: 'SECTOR_LOCKED_USE_GOVERNANCE',
            error: `Sector change blocked: Institution is permanently locked to '${currentLockedSector}'.`,
            activeSector: currentLockedSector,
            requestedSector: incomingSector,
          });
        }
        const existingCfg = await systemRepo.getSystemConfig(exec, schoolId, 'sector_config');
        const nextCfg: Record<string, any> = {
          ...existingCfg,
          educationSector: currentLockedSector,
          institutionSubType: req.body?.institutionSubType || inst?.institutionSubType,
          academicPeriodSystem: req.body?.academicPeriodSystem || inst?.academicPeriodSystem,
          gradingModel: req.body?.gradingModel || inst?.gradingModel,
          allowRuleSelfApproval: req.body?.allowRuleSelfApproval !== undefined ? Boolean(req.body.allowRuleSelfApproval) : Boolean(existingCfg?.allowRuleSelfApproval),
          enableALevelCombinations: req.body?.enableALevelCombinations !== undefined ? Boolean(req.body.enableALevelCombinations) : existingCfg?.enableALevelCombinations,
          updatedAt: new Date().toISOString(),
        };
        await systemRepo.setSystemConfig(exec, schoolId, 'sector_config', nextCfg, {
          userId: req.user?.id || 'admin',
          username: req.user?.username || 'admin',
          userRole: req.user?.role || 'Administrator',
        });
        return res.json({
          success: true,
          educationSector: currentLockedSector,
          institutionSubType: nextCfg.institutionSubType,
          supportedSectors: [currentLockedSector],
          sectorLocked: true,
          terminology: getSectorTerminology(inst, nextCfg),
          rulesConfig: nextCfg.rulesConfig || DEFAULT_ACADEMIC_RULES_BY_SECTOR[currentLockedSector],
        });
      }

      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const {
        educationSector,
        institutionSubType,
        supportedSectors,
        academicPeriodSystem,
        gradingModel,
        creditUnitLabel,
        enableALevelCombinations,
        enableHigherEdRoles,
        allowRuleSelfApproval,
      } = req.body;

      const validSectors: EducationSector[] = ['PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION'];
      const normalizedIncoming = educationSector ? normalizeEducationSector(String(educationSector)) : undefined;
      if (
        educationSector &&
        !['PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION', 'HIGHER_EDUCATION_TVET', 'HIGHER_ED'].includes(
          String(educationSector).trim().toUpperCase()
        )
      ) {
        return res.status(400).json({ success: false, error: 'Invalid educationSector. Must be PRIMARY, SECONDARY, or HIGHER_EDUCATION.' });
      }

      if (!Array.isArray(db.v17Institutions)) db.v17Institutions = [];
      const existingV17Idx = db.v17Institutions.findIndex((i: any) => i.id === schoolId);
      const existingV17 = existingV17Idx >= 0 ? db.v17Institutions[existingV17Idx] : null;
      const isMainSchool = Boolean(db.schoolProfile && db.schoolProfile.id === schoolId);
      const isLocked = Boolean(
        existingV17?.sectorLocked || (isMainSchool && db.schoolProfile?.sectorLocked)
      );
      const sectorRes = existingV17
        ? resolveInstitutionSectorRecord(existingV17)
        : resolveAuthoritativeSectorStrict(db, schoolId);
      if (isSectorFailure(sectorRes)) {
        return res.status(sectorRes.httpStatus).json({
          success: false,
          code: sectorRes.code,
          error: sectorRes.message,
          conflictingFields: sectorRes.conflictingFields,
          invalidFields: sectorRes.invalidFields,
        });
      }
      const currentLockedSector: EducationSector = sectorRes.sector;

      // Authoritative Server Lock: refuse instant cross-sector switch once locked
      if (isLocked && normalizedIncoming && normalizedIncoming !== currentLockedSector) {
        return res.status(403).json({
          success: false,
          code: 'SECTOR_LOCKED_USE_GOVERNANCE',
          error: `Sector change blocked: Institution is permanently locked to '${currentLockedSector}'. Instant sector switching is disabled; submit a governed Sector-Change Request instead.`,
          activeSector: currentLockedSector,
          requestedSector: normalizedIncoming,
        });
      }

      const targetSector: EducationSector = isLocked
        ? currentLockedSector
        : normalizedIncoming || currentLockedSector;
      const preset = EDUCATION_SECTOR_PRESETS[targetSector];

      const subType = institutionSubType || existingV17?.institutionSubType || preset.defaultSubType;
      const periodSystem = academicPeriodSystem || existingV17?.academicPeriodSystem || preset.defaultPeriodSystem;
      const targetGrading = gradingModel || existingV17?.gradingModel || preset.defaultGradingModel;
      const resolvedCreditLabel: 'CU' | 'ECTS' | 'Credits' =
        creditUnitLabel || (targetGrading === 'ECTS_GRADING' ? 'ECTS' : existingV17?.creditUnitLabel || db.schoolProfile?.creditUnitLabel || 'CU');
      const filteredSectors: EducationSector[] = Array.isArray(supportedSectors)
        ? supportedSectors.map((s: any) => normalizeEducationSector(s)).filter((s: any) => validSectors.includes(s))
        : [];
      const sectorsList: EducationSector[] = isLocked
        ? [targetSector]
        : Array.from(new Set<EducationSector>([targetSector, ...filteredSectors]));

      const now = new Date().toISOString();
      const higherEdEnabled =
        enableHigherEdRoles !== undefined
          ? Boolean(enableHigherEdRoles)
          : targetSector === 'HIGHER_EDUCATION' || Boolean(existingV17?.higherEdRolesEnabled);

      const resolvedALevel =
        enableALevelCombinations !== undefined
          ? targetSector === 'SECONDARY' && subType !== 'O_LEVEL' && Boolean(enableALevelCombinations)
          : targetSector === 'SECONDARY' && subType !== 'O_LEVEL';

      // Persist isolated tenant sector record in v17Institutions (lock immediately for future mutations)
      const nextInstRecord = {
        ...(existingV17 || {
          id: schoolId,
          schoolName: isMainSchool ? db.schoolProfile?.schoolName || 'SchoolSoul Institution' : `Institution ${schoolId}`,
          countryCode: isMainSchool ? db.schoolProfile?.countryCode || 'UG' : 'UG',
          country: isMainSchool ? db.schoolProfile?.country || 'Uganda' : 'Uganda',
          registrationStatus: 'PROVISIONED_ACTIVE',
          verificationStatus: 'VERIFIED',
          createdAt: now,
        }),
        operatingSector: targetSector,
        educationSector: targetSector,
        institutionSubType: subType,
        academicPeriodSystem: periodSystem,
        gradingModel: targetGrading,
        creditUnitLabel: resolvedCreditLabel,
        supportedSectors: isLocked ? [targetSector] : sectorsList,
        sectorLocked: true,
        higherEdRolesEnabled: higherEdEnabled,
        updatedAt: now,
      };
      if (existingV17Idx >= 0) db.v17Institutions[existingV17Idx] = nextInstRecord;
      else db.v17Institutions.push(nextInstRecord);

      if (isMainSchool || !db.schoolProfile) {
        db.schoolProfile = {
          ...(db.schoolProfile || { id: schoolId, schoolName: 'SchoolSoul Institution' }),
          educationSector: targetSector,
          institutionSubType: subType,
          supportedSectors: isLocked ? [targetSector] : sectorsList,
          academicPeriodSystem: periodSystem,
          gradingModel: targetGrading,
          creditUnitLabel: resolvedCreditLabel,
          sectorLocked: true,
          higherEdRolesEnabled: higherEdEnabled,
          updatedAt: now,
        };
      }

      if (!(db as any).tenantSettings || typeof (db as any).tenantSettings !== 'object') {
        (db as any).tenantSettings = {};
      }
      const prevTenantSettings = (db as any).tenantSettings[schoolId] || {};
      const nextTenantSettings = {
        ...prevTenantSettings,
        educationSector: targetSector,
        institutionSubType: subType,
        supportedSectors: isLocked ? [targetSector] : sectorsList,
        creditUnitLabel: resolvedCreditLabel,
        enableALevelCombinations: resolvedALevel,
        allowRuleSelfApproval:
          allowRuleSelfApproval !== undefined
            ? Boolean(allowRuleSelfApproval)
            : Boolean(prevTenantSettings.allowRuleSelfApproval ?? (isMainSchool ? db.settings?.allowRuleSelfApproval : false)),
      };
      (db as any).tenantSettings[schoolId] = nextTenantSettings;
      if (isMainSchool) {
        db.settings = {
          ...(db.settings || {}),
          ...nextTenantSettings,
        };
      }

      // Activate Higher Education built-in roles ONLY when explicitly enabled or HIGHER_EDUCATION selected
      if (higherEdEnabled) {
        if (!Array.isArray(db.roles)) db.roles = [];
        for (const heRole of V9_HIGHER_ED_ROLE_TEMPLATES) {
          const exists = db.roles.some(
            (r: any) => r.id === heRole.id || String(r.name).toLowerCase() === heRole.name.toLowerCase()
          );
          if (!exists) {
            db.roles.push({ ...heRole, createdAt: now, updatedAt: now });
          }
        }
      }

      // Sync or initialize rules config for this sector
      if (!Array.isArray(db.institutionalRulesConfig)) db.institutionalRulesConfig = [];
      const baseRules = DEFAULT_ACADEMIC_RULES_BY_SECTOR[targetSector];
      const ruleIdx = db.institutionalRulesConfig.findIndex((r: any) => belongsToTenant(r.schoolId, schoolId));
      const existingRule = ruleIdx >= 0 ? db.institutionalRulesConfig[ruleIdx] : null;
      const sameSector = existingRule && existingRule.educationSector === targetSector;
      const nextRules: AcademicRulesConfig = {
        ...baseRules,
        ...(sameSector ? existingRule : {}),
        id: existingRule ? existingRule.id : `rules-${schoolId}`,
        schoolId,
        educationSector: targetSector,
        gradingModel: targetGrading,
        creditUnitLabel: resolvedCreditLabel,
        gpaScaleMax:
          targetGrading === 'HIGHER_ED_GPA_4_0' || targetGrading === 'ECTS_GRADING'
            ? 4.0
            : targetGrading === 'HIGHER_ED_GPA_5_0'
            ? 5.0
            : baseRules.gpaScaleMax,
        periodSystem,
        enableALevelCombinations: resolvedALevel,
        updatedAt: now,
        updatedBy: req.user?.fullName || req.user?.username || 'Administrator',
      };
      if (ruleIdx >= 0) db.institutionalRulesConfig[ruleIdx] = nextRules;
      else db.institutionalRulesConfig.push(nextRules);

      db.auditLogs.unshift({
        id: `audit-${Date.now()}`,
        schoolId,
        timestamp: now,
        userId: req.user?.id || 'admin',
        username: req.user?.username || 'admin',
        userRole: req.user?.role || 'Administrator',
        action: 'SETTINGS_UPDATE',
        details: `Updated institution within-sector config for ${targetSector} (${subType}) with grading ${targetGrading} and period system ${periodSystem}.`,
      });

      writeServerDB(db);

      res.json({
        success: true,
        educationSector: targetSector,
        institutionSubType: subType,
        supportedSectors: sectorsList,
        sectorLocked: true,
        terminology: getSectorTerminology(nextInstRecord, db.settings),
        rulesConfig: nextRules,
      });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

// =========================================================================
// V17.0 CONTROLLED SECTOR-CHANGE GOVERNANCE & MIGRATION REVIEW WORKFLOW
// =========================================================================

// GET /api/sector/change-requests — Tenant-scoped governance requests, migration logs & ambiguous flags
sectorRouter.get('/change-requests', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const inst = resolveAuthoritativeInstitution(db, schoolId);
  const activeSector = resolveAuthoritativeSector(db, schoolId);
  const requests = (db.v17SectorChangeRequests || []).filter((r: any) => r.schoolId === schoolId);
  const logs = (db.v17SectorMigrationLogs || []).filter((l: any) => l.schoolId === schoolId);
  const ambiguousFlags = (db.v17AmbiguousSectorFlags || []).filter((f: any) => f.schoolId === schoolId);
  res.json({
    success: true,
    schoolId,
    activeSector,
    currentSector: activeSector,
    sectorLocked: Boolean(inst?.sectorLocked ?? db.schoolProfile?.sectorLocked ?? true),
    requests,
    migrationLogs: logs,
    ambiguousFlags,
  });
});

// POST /api/sector/change-requests — Submit governed sector-change proposal
sectorRouter.post(
  '/change-requests',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const currentSector = resolveAuthoritativeSector(db, schoolId);
      const inst = resolveAuthoritativeInstitution(db, schoolId);
      const { requestedSector: rawTarget, requestedSubType, reason, justification } = req.body || {};

      if (!rawTarget) {
        return res.status(400).json({ success: false, error: 'requestedSector is required.' });
      }
      const requestedSector = normalizeEducationSector(String(rawTarget));
      if (requestedSector === currentSector) {
        return res.status(400).json({
          success: false,
          error: `Institution is already locked to '${currentSector}'. Choose a different target sector.`,
        });
      }
      const cleanReason = String(reason || justification || '').trim();
      if (cleanReason.length < 10) {
        return res.status(400).json({
          success: false,
          error: 'A detailed governance justification (at least 10 characters) is required.',
        });
      }

      const now = new Date().toISOString();
      const changeReq = {
        id: `scr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        schoolId,
        schoolName: inst?.schoolName || db.schoolProfile?.schoolName || schoolId,
        currentSector,
        requestedSector,
        requestedSubType:
          requestedSubType || EDUCATION_SECTOR_PRESETS[requestedSector].defaultSubType,
        reason: cleanReason,
        justification: cleanReason,
        requestedByUserId: req.user?.id || 'admin',
        requestedByName: req.user?.fullName || req.user?.username || 'Administrator',
        requestedByRole: req.user?.role || 'Administrator',
        status: 'PENDING_ASSESSMENT' as const,
        createdAt: now,
        updatedAt: now,
      };

      if (!Array.isArray(db.v17SectorChangeRequests)) db.v17SectorChangeRequests = [];
      db.v17SectorChangeRequests.unshift(changeReq);

      db.auditLogs.unshift({
        id: `audit-${Date.now()}`,
        schoolId,
        timestamp: now,
        userId: req.user?.id || 'admin',
        username: req.user?.username || 'admin',
        userRole: req.user?.role || 'Administrator',
        action: 'SECTOR_CHANGE_REQUESTED',
        details: `Submitted governed sector-change request ${changeReq.id}: ${currentSector} -> ${requestedSector}. Reason: ${cleanReason}`,
      });

      writeServerDB(db);
      res.status(201).json({ success: true, request: changeReq });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

// POST /api/sector/change-requests/:id/assess — Run compatibility impact analysis & backup snapshot marker
sectorRouter.post(
  '/change-requests/:id/assess',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor', 'Academic Registrar'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const idx = (db.v17SectorChangeRequests || []).findIndex(
        (r: any) => r.id === req.params.id && r.schoolId === schoolId
      );
      if (idx === -1) {
        return res.status(404).json({ success: false, error: 'Sector change request not found.' });
      }
      const reqItem = db.v17SectorChangeRequests[idx];
      const totalStudents = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId)).length;
      const activeCombinationsCount = (db.combinationEnrolments || []).filter(
        (e: any) => belongsToTenant(e.schoolId, schoolId) && e.isActive !== false
      ).length;
      const higherEdProgrammesCount = ((db as any).academicProgrammes || []).filter(
        (p: any) => belongsToTenant(p.schoolId, schoolId)
      ).length;
      const courseRegistrationsCount = ((db as any).courseRegistrations || []).filter(
        (r: any) => belongsToTenant(r.schoolId, schoolId) && r.status !== 'Dropped'
      ).length;
      const nurseryCompetenciesCount = ((db as any).nurseryCompetencies || []).filter(
        (n: any) => belongsToTenant(n.schoolId, schoolId)
      ).length;

      const blockers: string[] = [];
      const warnings: string[] = [];

      if (reqItem.currentSector === 'SECONDARY' && activeCombinationsCount > 0) {
        blockers.push(`${activeCombinationsCount} active A-Level subject combination enrolment(s) exist in Secondary.`);
      }
      if (reqItem.currentSector === 'HIGHER_EDUCATION' && (higherEdProgrammesCount > 0 || courseRegistrationsCount > 0)) {
        blockers.push(
          `${higherEdProgrammesCount} programme(s) and ${courseRegistrationsCount} active course registration(s) exist in Higher Education.`
        );
      }
      if (reqItem.currentSector === 'PRIMARY' && nurseryCompetenciesCount > 0) {
        blockers.push(`${nurseryCompetenciesCount} Nursery/Primary competency record(s) exist.`);
      }
      if (totalStudents > 0) {
        warnings.push(`${totalStudents} learner records will be preserved and require class/level remapping under ${reqItem.requestedSector}.`);
      }

      const now = new Date().toISOString();
      const backupSnapshotId = `scbkp-${Date.now()}`;
      if (!Array.isArray(db.backupHistory)) db.backupHistory = [];
      db.backupHistory.unshift({
        id: backupSnapshotId,
        type: 'PRE_SECTOR_CHANGE_SNAPSHOT',
        schoolId,
        actor: req.user?.username || 'admin',
        createdAt: now,
        details: `Pre-change snapshot before evaluating ${reqItem.currentSector} -> ${reqItem.requestedSector}`,
      } as any);

      const impactAssessment = {
        evaluatedAt: now,
        totalStudents,
        activeCombinationsCount,
        higherEdProgrammesCount,
        courseRegistrationsCount,
        nurseryCompetenciesCount,
        blockers,
        warnings,
        compatible: blockers.length === 0,
        backupSnapshotId,
      };

      reqItem.impactAssessment = impactAssessment;
      reqItem.compatibilitySummary = impactAssessment;
      reqItem.backupSnapshotId = backupSnapshotId;
      reqItem.status = blockers.length === 0 ? 'ASSESSED_READY' : 'BLOCKED_COMPATIBILITY';
      reqItem.updatedAt = now;
      writeServerDB(db);

      res.json({ success: true, request: reqItem, impactAssessment, compatibilitySummary: impactAssessment });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

// POST /api/sector/change-requests/:id/decide — SoD-enforced decision (APPROVE | REJECT)
sectorRouter.post(
  '/change-requests/:id/decide',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const idx = (db.v17SectorChangeRequests || []).findIndex(
        (r: any) => r.id === req.params.id && r.schoolId === schoolId
      );
      if (idx === -1) {
        return res.status(404).json({ success: false, error: 'Sector change request not found.' });
      }
      const reqItem = db.v17SectorChangeRequests[idx];
      const { decision, notes, decisionNotes, confirmArchiveIncompatible, overrideBlockers } = req.body || {};
      const cleanDecision = String(decision || '').toUpperCase();
      const resolvedNotes = String(notes || decisionNotes || '').trim();
      const archiveConfirmed = Boolean(confirmArchiveIncompatible || overrideBlockers);
      if (!['APPROVE', 'REJECT'].includes(cleanDecision)) {
        return res.status(400).json({ success: false, error: 'Decision must be APPROVE or REJECT.' });
      }

      if (!enforceSeparationOfDuties(req, reqItem.requestedByUserId, res, 'sector-change governance request')) {
        return;
      }

      const now = new Date().toISOString();
      if (cleanDecision === 'REJECT') {
        reqItem.status = 'REJECTED';
        reqItem.decisionByUserId = req.user?.id;
        reqItem.decisionByName = req.user?.fullName || req.user?.username || 'Approver';
        reqItem.decisionByRole = req.user?.role || 'Administrator';
        reqItem.decisionNotes = resolvedNotes || 'Rejected during governance review.';
        reqItem.decidedAt = now;
        reqItem.updatedAt = now;
        db.auditLogs.unshift({
          id: `audit-${Date.now()}`,
          schoolId,
          timestamp: now,
          userId: req.user?.id || 'admin',
          username: req.user?.username || 'admin',
          userRole: req.user?.role || 'Administrator',
          action: 'SECTOR_CHANGE_REJECTED',
          details: `Rejected sector change ${reqItem.id} (${reqItem.currentSector} -> ${reqItem.requestedSector}).`,
        });
        writeServerDB(db);
        return res.json({ success: true, request: reqItem });
      }

      // APPROVE path: require impactAssessment + enforce compatibility guard
      if (!reqItem.impactAssessment) {
        return res.status(400).json({
          success: false,
          code: 'ASSESSMENT_REQUIRED',
          error: 'Compatibility impact assessment must be executed before approving a sector transition.',
        });
      }
      if (!reqItem.impactAssessment.compatible && !archiveConfirmed) {
        return res.status(409).json({
          success: false,
          code: 'COMPATIBILITY_BLOCKERS_EXIST',
          error: 'Active incompatible sector records exist. Confirm archival migration or resolve blockers before approving.',
          blockers: reqItem.impactAssessment.blockers,
        });
      }

      const targetSector: EducationSector = reqItem.requestedSector;
      const preset = EDUCATION_SECTOR_PRESETS[targetSector];
      const targetSubType = reqItem.requestedSubType || preset.defaultSubType;

      if (!Array.isArray(db.v17Institutions)) db.v17Institutions = [];
      const instIdx = db.v17Institutions.findIndex((i: any) => i.id === schoolId);
      const nextInst = {
        ...(instIdx >= 0 ? db.v17Institutions[instIdx] : { id: schoolId, schoolName: reqItem.schoolName }),
        operatingSector: targetSector,
        educationSector: targetSector,
        institutionSubType: targetSubType,
        academicPeriodSystem: preset.defaultPeriodSystem,
        gradingModel: preset.defaultGradingModel,
        supportedSectors: [targetSector],
        sectorLocked: true,
        higherEdRolesEnabled: targetSector === 'HIGHER_EDUCATION',
        updatedAt: now,
      };
      if (instIdx >= 0) db.v17Institutions[instIdx] = nextInst;
      else db.v17Institutions.push(nextInst);

      if (db.schoolProfile && db.schoolProfile.id === schoolId) {
        db.schoolProfile.educationSector = targetSector;
        db.schoolProfile.institutionSubType = targetSubType;
        db.schoolProfile.academicPeriodSystem = preset.defaultPeriodSystem;
        db.schoolProfile.gradingModel = preset.defaultGradingModel;
        db.schoolProfile.supportedSectors = [targetSector];
        db.schoolProfile.sectorLocked = true;
        db.schoolProfile.higherEdRolesEnabled = targetSector === 'HIGHER_EDUCATION';
        db.schoolProfile.updatedAt = now;
      }

      if (targetSector === 'HIGHER_EDUCATION') {
        if (!Array.isArray(db.roles)) db.roles = [];
        for (const heRole of V9_HIGHER_ED_ROLE_TEMPLATES) {
          if (!db.roles.some((r: any) => String(r.name).toLowerCase() === heRole.name.toLowerCase())) {
            db.roles.push({ ...heRole, createdAt: now, updatedAt: now });
          }
        }
      }

      if (!Array.isArray(db.institutionalRulesConfig)) db.institutionalRulesConfig = [];
      const baseRules = DEFAULT_ACADEMIC_RULES_BY_SECTOR[targetSector];
      const rIdx = db.institutionalRulesConfig.findIndex((r: any) => belongsToTenant(r.schoolId, schoolId));
      const newRules = {
        ...baseRules,
        id: rIdx >= 0 ? db.institutionalRulesConfig[rIdx].id : `rules-${schoolId}`,
        schoolId,
        educationSector: targetSector,
        updatedAt: now,
        updatedBy: req.user?.fullName || req.user?.username || 'Governance Approver',
      };
      if (rIdx >= 0) db.institutionalRulesConfig[rIdx] = newRules;
      else db.institutionalRulesConfig.push(newRules);

      reqItem.status = 'APPROVED';
      reqItem.decisionByUserId = req.user?.id;
      reqItem.decisionByName = req.user?.fullName || req.user?.username || 'Approver';
      reqItem.decisionByRole = req.user?.role || 'Administrator';
      reqItem.decisionNotes = resolvedNotes || 'Approved under V17 Sector Governance.';
      reqItem.decidedAt = now;
      reqItem.updatedAt = now;

      if (!Array.isArray(db.v17SectorMigrationLogs)) db.v17SectorMigrationLogs = [];
      db.v17SectorMigrationLogs.unshift({
        id: `smig-${Date.now()}`,
        schoolId,
        action: 'GOVERNED_SECTOR_TRANSITION',
        previousSector: reqItem.currentSector,
        newSector: targetSector,
        actor: req.user?.username || 'Approver',
        details: `Approved transition ${reqItem.currentSector} -> ${targetSector} (Request ${reqItem.id}). Snapshot: ${reqItem.impactAssessment.backupSnapshotId}.`,
        createdAt: now,
      });

      db.auditLogs.unshift({
        id: `audit-${Date.now()}`,
        schoolId,
        timestamp: now,
        userId: req.user?.id || 'admin',
        username: req.user?.username || 'admin',
        userRole: req.user?.role || 'Administrator',
        action: 'SECTOR_CHANGE_APPROVED',
        details: `Approved governed sector transition ${reqItem.currentSector} -> ${targetSector} for ${reqItem.schoolName}.`,
      });

      writeServerDB(db);
      res.json({ success: true, request: reqItem, activeSector: targetSector, institution: nextInst });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

// GET /api/sector/migration-flags & POST /api/sector/migration-flags/:id/resolve
sectorRouter.get('/migration-flags', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const flags = (db.v17AmbiguousSectorFlags || []).filter((f: any) => f.schoolId === schoolId);
  res.json({ success: true, flags });
});

sectorRouter.post(
  '/migration-flags/:id/resolve',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const idx = (db.v17AmbiguousSectorFlags || []).findIndex(
        (f: any) => f.id === req.params.id && f.schoolId === schoolId
      );
      if (idx === -1) {
        return res.status(404).json({ success: false, error: 'Ambiguous migration flag not found.' });
      }
      const now = new Date().toISOString();
      const currentFlag = db.v17AmbiguousSectorFlags[idx];
      const confirmedSector: EducationSector = req.body?.confirmedSector
        ? normalizeEducationSector(String(req.body.confirmedSector))
        : currentFlag.lockedOperatingSector || resolveAuthoritativeSector(db, schoolId);
      const preset = EDUCATION_SECTOR_PRESETS[confirmedSector];
      const confirmedSubType: InstitutionSubType =
        req.body?.confirmedSubType || preset.defaultSubType;

      if (!Array.isArray(db.v17Institutions)) db.v17Institutions = [];
      const instIdx = db.v17Institutions.findIndex((i: any) => i.id === schoolId);
      if (instIdx >= 0) {
        db.v17Institutions[instIdx] = {
          ...db.v17Institutions[instIdx],
          operatingSector: confirmedSector,
          educationSector: confirmedSector,
          institutionSubType: confirmedSubType,
          supportedSectors: [confirmedSector],
          sectorLocked: true,
          updatedAt: now,
        };
      }
      if (db.schoolProfile && db.schoolProfile.id === schoolId) {
        db.schoolProfile.educationSector = confirmedSector;
        db.schoolProfile.institutionSubType = confirmedSubType;
        db.schoolProfile.supportedSectors = [confirmedSector];
        db.schoolProfile.sectorLocked = true;
        db.schoolProfile.updatedAt = now;
      }

      db.v17AmbiguousSectorFlags[idx] = {
        ...currentFlag,
        lockedOperatingSector: confirmedSector,
        confirmedSubType,
        status: req.body?.status === 'MIGRATED_VIA_GOVERNANCE' ? 'MIGRATED_VIA_GOVERNANCE' : 'CONFIRMED_LOCKED',
        resolvedByUserId: req.user?.id,
        resolvedByName: req.user?.fullName || req.user?.username || 'Administrator',
        resolutionNotes: String(req.body?.notes || req.body?.resolutionNote || 'Confirmed permanent single-sector operating lock.').trim(),
        resolvedAt: now,
      };

      if (!Array.isArray(db.v17SectorMigrationLogs)) db.v17SectorMigrationLogs = [];
      db.v17SectorMigrationLogs.unshift({
        id: `smig-${Date.now()}`,
        schoolId,
        action: 'AMBIGUOUS_FLAG_RESOLVED',
        previousSector: currentFlag.lockedOperatingSector,
        newSector: confirmedSector,
        actor: req.user?.username || 'admin',
        details: `Resolved ambiguous migration flag ${currentFlag.id} and locked tenant to ${confirmedSector} (${confirmedSubType}).`,
        createdAt: now,
      });

      writeServerDB(db);
      res.json({ success: true, flag: db.v17AmbiguousSectorFlags[idx], activeSector: confirmedSector });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

// GET /api/rules-engine — Fetch configurable Academic Rules Engine
rulesEngineRouter.get('/', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const rulesConfig = getOrBuildTenantRules(db, schoolId);
    res.json({ success: true, rulesConfig });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT /api/rules-engine — Update & validate Academic Rules Engine
rulesEngineRouter.put(
  '/',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor', 'Academic Administrator', 'Academic Registrar', 'Dean'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const current = getOrBuildTenantRules(db, schoolId);
      const body = req.body || {};

      const passMark = body.passMarkPercent !== undefined ? Number(body.passMarkPercent) : current.passMarkPercent;
      const minAtt = body.minimumAttendancePercentForExam !== undefined ? Number(body.minimumAttendancePercentForExam) : current.minimumAttendancePercentForExam;
      const promoAvg = body.promotionMinimumAveragePercent !== undefined ? Number(body.promotionMinimumAveragePercent) : current.promotionMinimumAveragePercent;
      const minCredits = body.minCreditsPerSemester !== undefined ? Number(body.minCreditsPerSemester) : current.minCreditsPerSemester;
      const maxCredits = body.maxCreditsPerSemester !== undefined ? Number(body.maxCreditsPerSemester) : current.maxCreditsPerSemester;
      const gradCredits = body.graduationMinimumCredits !== undefined ? Number(body.graduationMinimumCredits) : current.graduationMinimumCredits;

      if (passMark < 0 || passMark > 100 || minAtt < 0 || minAtt > 100 || promoAvg < 0 || promoAvg > 100) {
        return res.status(400).json({ success: false, error: 'Percentage thresholds must be between 0 and 100.' });
      }
      if (maxCredits > 0 && minCredits > maxCredits) {
        return res.status(400).json({ success: false, error: 'Minimum credits per semester cannot exceed maximum credits per semester.' });
      }

      const {
        id: _ignoredId,
        schoolId: _ignoredSchoolId,
        educationSector: _ignoredSector,
        ...safeRuleBody
      } = body;
      const now = new Date().toISOString();
      const updated: AcademicRulesConfig = {
        ...current,
        ...safeRuleBody,
        id: current.id,
        schoolId,
        educationSector: current.educationSector,
        passMarkPercent: passMark,
        minimumAttendancePercentForExam: minAtt,
        promotionMinimumAveragePercent: promoAvg,
        minCreditsPerSemester: minCredits,
        maxCreditsPerSemester: maxCredits,
        graduationMinimumCredits: gradCredits,
        updatedAt: now,
        updatedBy: req.user?.fullName || req.user?.username || 'Administrator',
      };

      if (!Array.isArray(db.institutionalRulesConfig)) db.institutionalRulesConfig = [];
      const idx = db.institutionalRulesConfig.findIndex((r: any) => belongsToTenant(r.schoolId, schoolId));
      if (idx >= 0) db.institutionalRulesConfig[idx] = updated;
      else db.institutionalRulesConfig.push(updated);

      if (body.enableALevelCombinations !== undefined) {
        if (!(db as any).tenantSettings || typeof (db as any).tenantSettings !== 'object') {
          (db as any).tenantSettings = {};
        }
        (db as any).tenantSettings[schoolId] = {
          ...((db as any).tenantSettings[schoolId] || {}),
          enableALevelCombinations: Boolean(body.enableALevelCombinations),
        };
        if (db.schoolProfile?.id === schoolId) {
          db.settings = { ...(db.settings || {}), enableALevelCombinations: Boolean(body.enableALevelCombinations) };
        }
      }

      db.auditLogs.unshift({
        id: `audit-${Date.now()}`,
        schoolId,
        timestamp: now,
        userId: req.user?.id || 'admin',
        username: req.user?.username || 'admin',
        userRole: req.user?.role || 'Administrator',
        action: 'SETTINGS_UPDATE',
        details: `Updated Academic Rules Engine (PassMark=${passMark}%, MinExamAtt=${minAtt}%, FeeExamCheck=${updated.requireFeeClearanceForExams}).`,
      });

      writeServerDB(db);
      res.json({ success: true, rulesConfig: updated });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

// POST /api/rules-engine/evaluate-eligibility — Advisory rule check (always human-reviewed, never auto-punishes)
rulesEngineRouter.post('/evaluate-eligibility', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { studentId } = req.body;
    if (!studentId) return res.status(400).json({ success: false, error: 'studentId is required.' });

    const student = (db.students || []).find((s: any) => s.id === studentId && belongsToTenant(s.schoolId, schoolId));
    if (!student) return res.status(404).json({ success: false, error: 'Student record not found in your institution.' });

    const rules = getOrBuildTenantRules(db, schoolId);
    const attRecords = (db.studentAttendance || []).filter(
      (a: any) => belongsToTenant(a.schoolId, schoolId) && (a.studentId === student.id || a.studentId === student.studentId)
    );
    const totalAtt = attRecords.length;
    const presentAtt = attRecords.filter((a: any) => ['Present', 'Late', 'Authorised Absence', 'Excused', 'School Activity'].includes(a.status)).length;
    const attendancePercent = totalAtt > 0 ? Math.round((presentAtt / totalAtt) * 100) : null;

    const feeAcc = (db.studentFeeAccounts || []).find(
      (f: any) => belongsToTenant(f.schoolId, schoolId) && f.studentId === student.id
    );
    const outstanding = Number(feeAcc?.outstandingBalanceUGX || 0);

    const publishedRulesWithLinks = (db.schoolRegulations || []).filter(
      (r: any) =>
        belongsToTenant(r.schoolId, schoolId) &&
        r.status === 'Published' &&
        r.requiresAcknowledgement &&
        r.enforcementArea
    );
    const acks = (db.regulationAcknowledgements || []).filter(
      (a: any) => belongsToTenant(a.schoolId, schoolId) && (a.userId === student.userId || a.studentId === student.id)
    );
    const unacknowledgedMandatory = publishedRulesWithLinks.filter(
      (r: any) => !acks.some((a: any) => a.regulationId === r.id)
    );

    const flags: { rule: string; status: 'PASS' | 'REVIEW_REQUIRED'; detail: string }[] = [];
    if (attendancePercent !== null && attendancePercent < rules.minimumAttendancePercentForExam) {
      flags.push({
        rule: 'ATTENDANCE_EXAM_THRESHOLD',
        status: 'REVIEW_REQUIRED',
        detail: `Attendance is ${attendancePercent}%, below configured ${rules.minimumAttendancePercentForExam}% threshold.`,
      });
    } else {
      flags.push({
        rule: 'ATTENDANCE_EXAM_THRESHOLD',
        status: 'PASS',
        detail: attendancePercent !== null ? `Attendance ${attendancePercent}% meets threshold.` : 'Attendance not yet recorded.',
      });
    }

    if (rules.requireFeeClearanceForExams && outstanding > 0) {
      flags.push({
        rule: 'FEE_CLEARANCE_EXAMS',
        status: 'REVIEW_REQUIRED',
        detail: `Outstanding balance of ${outstanding.toLocaleString()} requires Bursar/Dean clearance review.`,
      });
    } else {
      flags.push({
        rule: 'FEE_CLEARANCE_EXAMS',
        status: 'PASS',
        detail: outstanding > 0 ? 'Fee clearance not blocking exams.' : 'Fee account cleared.',
      });
    }

    if (unacknowledgedMandatory.length > 0) {
      flags.push({
        rule: 'POLICY_ACKNOWLEDGEMENT',
        status: 'REVIEW_REQUIRED',
        detail: `${unacknowledgedMandatory.length} mandatory institutional rule(s) pending acknowledgement.`,
      });
    }

    const requiresHumanReview = flags.some((f) => f.status === 'REVIEW_REQUIRED');
    res.json({
      success: true,
      studentId: student.id,
      studentName: student.fullName,
      attendancePercent,
      outstandingBalanceUGX: outstanding,
      eligibleByRules: !requiresHumanReview,
      requiresHumanReview,
      decisionNote: requiresHumanReview
        ? 'Human academic/administrative officer review required before restricting examination or progression.'
        : 'All configured attendance, finance, and policy checks satisfied.',
      flags,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});
