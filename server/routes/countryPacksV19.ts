import crypto from 'crypto';
import { Router } from 'express';
import { attachV310PgDomainEndpoints } from '../db/relational/v310RouteMigrationHelper';
import { readServerDB, writeServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  requireAuth,
  requirePermission,
  resolveAuthoritativeInstitution,
  resolveAuthoritativeSector,
  resolveTenantSchoolId,
} from '../middleware/authMiddleware';
import { BUILTIN_LANGUAGE_PACKS, getLanguageDirection } from '../../src/i18n/languagePacks';

export const countryPacksV19Router = Router();

function appendGlobalAudit(db: any, schoolId: string, actor: string, action: string, details: any) {
  db.v19GlobalAuditLogs = db.v19GlobalAuditLogs || [];
  db.v19GlobalAuditLogs.unshift({
    id: `v19aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    actor,
    action,
    details,
    timestamp: new Date().toISOString(),
  });
  if (db.v19GlobalAuditLogs.length > 500) {
    db.v19GlobalAuditLogs = db.v19GlobalAuditLogs.slice(0, 500);
  }
}

// =========================================================================
// PUBLIC ONBOARDING CATALOGS (No Tenant Data Exposed)
// =========================================================================

countryPacksV19Router.get('/countries/public', (_req, res) => {
  const db = readServerDB();
  const packs = (db.v19CountryPacks || []).map((p: any) => ({
    id: p.id,
    countryCode: p.countryCode,
    countryName: p.countryName,
    officialFlagEmoji: p.officialFlagEmoji,
    version: p.version,
    status: p.status,
    approvalStatus: p.approvalStatus,
    regulatoryConfirmationNote: p.regulatoryConfirmationNote,
    nationalEducationAuthority: p.nationalEducationAuthority,
    defaultLanguage: p.defaultLanguage,
    defaultLanguageCode: p.defaultLanguageCode,
    supportedLanguages: p.supportedLanguages,
    timeZone: p.timeZone,
    currency: p.currency,
  }));
  res.json({ success: true, countries: packs });
});

countryPacksV19Router.get('/languages/public', (_req, res) => {
  const db = readServerDB();
  const langs = db.v19LanguagePacks || [];
  res.json({ success: true, languages: langs });
});

// =========================================================================
// AUTHENTICATED COUNTRY EDUCATION PACKS & INSTITUTION CONFIG
// =========================================================================

countryPacksV19Router.use(requireAuth);

countryPacksV19Router.get('/countries', requirePermission('Global Country Config', 'View'), (_req, res) => {
  const db = readServerDB();
  res.json({
    success: true,
    countryPacks: db.v19CountryPacks || [],
    globalComplianceNotice:
      'Country education packs provide configurable academic, calendar, currency, and reporting structures. Regulatory & legal approval must be confirmed locally in each jurisdiction.',
  });
});

countryPacksV19Router.post('/countries', requirePermission('Global Country Config', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const {
    countryCode,
    countryName,
    officialFlagEmoji,
    nationalEducationAuthority,
    defaultLanguage,
    defaultLanguageCode,
    timeZone,
    currency,
    calendar,
    educationLevels,
    availableCurricula,
    gradingSystems,
    dataPrivacyPolicy,
  } = req.body || {};

  const cc = String(countryCode || '').trim().toUpperCase();
  if (!cc || cc.length < 2 || cc.length > 6 || !countryName || !nationalEducationAuthority) {
    return res.status(400).json({
      error: 'Valid countryCode (2-6 chars), countryName, and nationalEducationAuthority are required.',
    });
  }

  db.v19CountryPacks = db.v19CountryPacks || [];
  if (db.v19CountryPacks.some((p: any) => String(p.countryCode).toUpperCase() === cc)) {
    return res.status(409).json({ error: `Country education pack '${cc}' already exists. Use versioning endpoint to update.` });
  }

  const now = new Date().toISOString();
  const actor = req.user?.fullName || req.user?.username || 'Global Config Admin';
  const langCode = String(defaultLanguageCode || 'en').toLowerCase();

  const newPack = {
    id: `v19-cpack-${cc}`,
    countryCode: cc,
    countryName: String(countryName).trim(),
    officialFlagEmoji: String(officialFlagEmoji || '🌍'),
    isoNumericCode: 'CUSTOM',
    version: '2026.19.0',
    status: 'ACTIVE',
    approvalStatus: 'REQUIRES_COUNTRY_REGULATORY_CONFIRMATION',
    regulatoryConfirmationNote:
      'Custom country education pack configured in SchoolSoul OS. Requires local ministry/legal verification before statutory reliance.',
    nationalEducationAuthority: String(nationalEducationAuthority).trim(),
    defaultLanguage: String(defaultLanguage || 'English'),
    defaultLanguageCode: langCode,
    supportedLanguages: [{ code: langCode, name: String(defaultLanguage || 'English'), isOfficial: true }],
    timeZone: String(timeZone || 'UTC'),
    currency: currency?.code
      ? currency
      : { code: 'USD', symbol: '$', name: 'US Dollar', decimalDigits: 2, localeFormat: 'en-US' },
    calendar: calendar || {
      academicPeriodSystem: 'TERMS',
      periodsPerYear: 3,
      typicalStartMonth: 1,
      typicalEndMonth: 12,
      terms: [{ number: 1, name: 'Term 1', startMonth: 1, endMonth: 4 }],
    },
    educationLevels: Array.isArray(educationLevels) && educationLevels.length
      ? educationLevels
      : [
          {
            id: `${cc.toLowerCase()}-pri`,
            name: 'Primary Education',
            ageRange: '6-12',
            grades: [{ code: 'P1', displayName: 'Primary 1', sequenceOrder: 1 }],
          },
          {
            id: `${cc.toLowerCase()}-sec`,
            name: 'Secondary Education',
            ageRange: '13-18',
            grades: [{ code: 'S1', displayName: 'Secondary 1', sequenceOrder: 7 }],
          },
        ],
    availableCurricula: Array.isArray(availableCurricula) && availableCurricula.length
      ? availableCurricula
      : [{ id: `${cc.toLowerCase()}-nat-curr`, name: `${countryName} National Curriculum`, authority: nationalEducationAuthority }],
    gradingSystems: Array.isArray(gradingSystems) && gradingSystems.length
      ? gradingSystems
      : [
          {
            id: `${cc.toLowerCase()}-pct`,
            name: 'Standard Percentage & GPA Scale',
            scaleType: 'PERCENTAGE_0_100',
            grades: [
              { symbol: 'A', minScore: 80, maxScore: 100, points: 4.0, description: 'Distinction' },
              { symbol: 'B', minScore: 65, maxScore: 79, points: 3.0, description: 'Credit' },
              { symbol: 'C', minScore: 50, maxScore: 64, points: 2.0, description: 'Pass' },
              { symbol: 'F', minScore: 0, maxScore: 49, points: 0.0, description: 'Fail' },
            ],
          },
        ],
    terminology: {
      learnerSingular: 'Student',
      learnerPlural: 'Students',
      guardianTerm: 'Guardian',
      headOfSchoolTerm: 'Principal',
      classroomTerm: 'Class',
      termPeriodLabel: 'Term',
      examBoardAcronym: cc,
      nationalIdTerm: 'National ID',
    },
    paymentGateways: [],
    governmentReporting: [
      {
        adapterId: `${cc.toLowerCase()}-emis`,
        authorityName: nationalEducationAuthority,
        systemName: `${cc} Education Management Export`,
        supportedFormats: ['JSON', 'CSV'],
        complianceVersion: '2026.19.0',
      },
    ],
    dataPrivacyPolicy: {
      lawName: dataPrivacyPolicy?.lawName || 'Configurable Institutional Data Protection Standard',
      retentionDays: Number(dataPrivacyPolicy?.retentionDays || 2555),
      region: dataPrivacyPolicy?.region || 'CONFIGURABLE_REGIONAL',
      legalComplianceVerified: false,
      requiresLocalLegalReview: true,
    },
    auditLog: [{ version: '2026.19.0', action: 'CREATED_CUSTOM_PACK', actor, timestamp: now }],
    createdAt: now,
    updatedAt: now,
  };

  db.v19CountryPacks.push(newPack);
  appendGlobalAudit(db, schoolId, actor, 'COUNTRY_PACK_CREATED', { countryCode: cc, version: newPack.version });
  writeServerDB(db);
  res.status(201).json({ success: true, countryPack: newPack });
});

countryPacksV19Router.put('/countries/:code/version', requirePermission('Global Country Config', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const cc = String(req.params.code || '').toUpperCase();
  const idx = (db.v19CountryPacks || []).findIndex((p: any) => String(p.countryCode).toUpperCase() === cc);
  if (idx < 0) return res.status(404).json({ error: `Country pack '${cc}' not found.` });

  const existing = db.v19CountryPacks[idx];
  const { newVersion, changeSummary, gradingSystems, calendar, availableCurricula, nationalEducationAuthority } = req.body || {};
  const nextVer = String(newVersion || `${existing.version}.1`);
  const actor = req.user?.fullName || req.user?.username || 'Global Config Admin';
  const now = new Date().toISOString();

  const updated = {
    ...existing,
    version: nextVer,
    nationalEducationAuthority: nationalEducationAuthority || existing.nationalEducationAuthority,
    gradingSystems: Array.isArray(gradingSystems) ? gradingSystems : existing.gradingSystems,
    calendar: calendar || existing.calendar,
    availableCurricula: Array.isArray(availableCurricula) ? availableCurricula : existing.availableCurricula,
    auditLog: [
      {
        version: nextVer,
        previousVersion: existing.version,
        action: 'VERSIONED_UPDATE',
        changeSummary: changeSummary || 'Updated national pack parameters',
        actor,
        timestamp: now,
      },
      ...(existing.auditLog || []),
    ],
    updatedAt: now,
  };

  db.v19CountryPacks[idx] = updated;
  appendGlobalAudit(db, schoolId, actor, 'COUNTRY_PACK_VERSIONED', {
    countryCode: cc,
    previousVersion: existing.version,
    newVersion: nextVer,
  });
  writeServerDB(db);
  res.json({ success: true, countryPack: updated });
});

countryPacksV19Router.get('/school-config', requirePermission('Global Country Config', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const inst = resolveAuthoritativeInstitution(db, schoolId);
  const activeSector = resolveAuthoritativeSector(db, schoolId);

  let config = (db.v19SchoolCountryConfigs || []).find((c: any) => c.schoolId === schoolId);
  if (!config) {
    const cc = String(inst?.countryCode || 'UG').toUpperCase();
    const pack = (db.v19CountryPacks || []).find((p: any) => p.countryCode === cc) || (db.v19CountryPacks || [])[0];
    config = {
      id: `scc-${schoolId}`,
      schoolId,
      countryCode: cc,
      countryPackId: pack?.id || `v19-cpack-${cc}`,
      countryPackVersion: pack?.version || '2026.19.0',
      operatingSector: activeSector,
      sectorLocked: true,
      preferredLanguage: inst?.preferredLanguage || pack?.defaultLanguageCode || 'en',
      supportedLanguages: pack?.supportedLanguages?.map((l: any) => l.code) || ['en'],
      currencyCode: inst?.currency || pack?.currency?.code || 'UGX',
      acceptedCurrencies: Array.from(new Set([inst?.currency || pack?.currency?.code || 'UGX', 'USD'])),
      timeZone: inst?.timeZone || pack?.timeZone || 'Africa/Kampala',
      calendarSystem: pack?.calendar?.academicPeriodSystem || 'TERMS',
      activeGradingSystemId: pack?.gradingSystems?.[0]?.id || 'ug-ncdc-cbc-levels',
      dataResidencyRegion: pack?.dataPrivacyPolicy?.region || 'AFRICA_EAST_CONFIGURABLE',
      retentionDays: pack?.dataPrivacyPolicy?.retentionDays || 2555,
      requiresRegulatoryConfirmation: pack?.approvalStatus !== 'REFERENCE_ENVIRONMENT',
      updatedAt: new Date().toISOString(),
      updatedBy: 'System Initialization',
    };
    db.v19SchoolCountryConfigs = db.v19SchoolCountryConfigs || [];
    db.v19SchoolCountryConfigs.unshift(config);
    writeServerDB(db);
  }

  const activePack = (db.v19CountryPacks || []).find((p: any) => p.countryCode === config.countryCode);
  res.json({ success: true, config, activeSector, sectorLocked: true, countryPack: activePack || null });
});

countryPacksV19Router.put('/school-config', requirePermission('Global Country Config', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const activeSector = resolveAuthoritativeSector(db, schoolId);
  const body = req.body || {};

  // NON-NEGOTIABLE V17 PRESERVATION: Country reconfiguration MUST NEVER alter operatingSector or unlock sectorLocked
  if (
    (body.operatingSector && String(body.operatingSector).toUpperCase() !== activeSector) ||
    (body.educationSector && String(body.educationSector).toUpperCase() !== activeSector) ||
    body.sectorLocked === false
  ) {
    return res.status(403).json({
      success: false,
      code: 'SECTOR_LOCKED_USE_GOVERNANCE',
      error: `Country configuration cannot unlock or change operating sector '${activeSector}'. Sector changes require the V17 formal governance approval workflow.`,
    });
  }

  const nextCC = body.countryCode ? String(body.countryCode).toUpperCase() : undefined;
  const pack = nextCC
    ? (db.v19CountryPacks || []).find((p: any) => String(p.countryCode).toUpperCase() === nextCC)
    : undefined;
  if (nextCC && !pack) {
    return res.status(404).json({ error: `Country education pack '${nextCC}' does not exist.` });
  }

  db.v19SchoolCountryConfigs = db.v19SchoolCountryConfigs || [];
  const idx = db.v19SchoolCountryConfigs.findIndex((c: any) => c.schoolId === schoolId);
  const existing = idx >= 0 ? db.v19SchoolCountryConfigs[idx] : { id: `scc-${schoolId}`, schoolId };
  const now = new Date().toISOString();
  const actor = req.user?.fullName || req.user?.username || 'Institution Admin';

  const updated = {
    ...existing,
    countryCode: nextCC || existing.countryCode || 'UG',
    countryPackId: pack?.id || existing.countryPackId,
    countryPackVersion: pack?.version || existing.countryPackVersion || '2026.19.0',
    operatingSector: activeSector,
    sectorLocked: true,
    preferredLanguage: body.preferredLanguage ? String(body.preferredLanguage).toLowerCase() : existing.preferredLanguage || 'en',
    supportedLanguages: Array.isArray(body.supportedLanguages)
      ? body.supportedLanguages
      : pack?.supportedLanguages?.map((l: any) => l.code) || existing.supportedLanguages || ['en'],
    currencyCode: body.currencyCode || pack?.currency?.code || existing.currencyCode || 'UGX',
    acceptedCurrencies: Array.isArray(body.acceptedCurrencies)
      ? body.acceptedCurrencies
      : existing.acceptedCurrencies || [body.currencyCode || pack?.currency?.code || 'UGX', 'USD'],
    timeZone: body.timeZone || pack?.timeZone || existing.timeZone || 'Africa/Kampala',
    calendarSystem: body.calendarSystem || pack?.calendar?.academicPeriodSystem || existing.calendarSystem || 'TERMS',
    activeGradingSystemId: body.activeGradingSystemId || pack?.gradingSystems?.[0]?.id || existing.activeGradingSystemId,
    dataResidencyRegion: body.dataResidencyRegion || pack?.dataPrivacyPolicy?.region || existing.dataResidencyRegion || 'CONFIGURABLE',
    retentionDays: Number(body.retentionDays || existing.retentionDays || pack?.dataPrivacyPolicy?.retentionDays || 2555),
    requiresRegulatoryConfirmation: pack ? pack.approvalStatus !== 'REFERENCE_ENVIRONMENT' : existing.requiresRegulatoryConfirmation,
    updatedAt: now,
    updatedBy: actor,
  };

  if (idx >= 0) db.v19SchoolCountryConfigs[idx] = updated;
  else db.v19SchoolCountryConfigs.unshift(updated);

  // Sync institution metadata safely without changing operatingSector
  const instIdx = (db.v17Institutions || []).findIndex((i: any) => i.id === schoolId);
  if (instIdx >= 0) {
    db.v17Institutions[instIdx] = {
      ...db.v17Institutions[instIdx],
      countryCode: updated.countryCode,
      country: pack?.countryName || db.v17Institutions[instIdx].country,
      preferredLanguage: updated.preferredLanguage,
      currency: updated.currencyCode,
      timeZone: updated.timeZone,
      operatingSector: activeSector,
      sectorLocked: true,
      updatedAt: now,
    };
  }

  appendGlobalAudit(db, schoolId, actor, 'SCHOOL_COUNTRY_CONFIG_UPDATED', {
    countryCode: updated.countryCode,
    preferredLanguage: updated.preferredLanguage,
    currencyCode: updated.currencyCode,
    sectorPreserved: activeSector,
  });
  writeServerDB(db);
  res.json({ success: true, config: updated, activeSector, sectorLocked: true });
});

// =========================================================================
// MULTILINGUAL PACKS & PER-USER LANGUAGE PREFERENCES
// =========================================================================

countryPacksV19Router.get('/languages', (_req, res) => {
  const db = readServerDB();
  res.json({
    success: true,
    languages: db.v19LanguagePacks || [],
    builtinCatalogKeysCount: Object.keys(BUILTIN_LANGUAGE_PACKS.en.translations).length,
  });
});

countryPacksV19Router.post('/languages', requirePermission('Global Country Config', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { code, name, nativeName, direction, translations } = req.body || {};
  const cleanCode = String(code || '').trim().toLowerCase();
  if (!cleanCode || cleanCode.length < 2 || !name || !nativeName) {
    return res.status(400).json({ error: 'code, name, and nativeName are required for a language pack.' });
  }

  db.v19LanguagePacks = db.v19LanguagePacks || [];
  const totalEnKeys = Object.keys(BUILTIN_LANGUAGE_PACKS.en.translations).length;
  const providedCount = translations && typeof translations === 'object' ? Object.keys(translations).length : 0;
  const coveragePercent = Math.min(100, Math.round((providedCount / Math.max(1, totalEnKeys)) * 100));

  const pack = {
    id: `lang-${cleanCode}`,
    code: cleanCode,
    name: String(name).trim(),
    nativeName: String(nativeName).trim(),
    direction: direction === 'rtl' ? 'rtl' : getLanguageDirection(cleanCode),
    isFallback: false,
    coveragePercent,
    translations: translations && typeof translations === 'object' ? translations : {},
    status: 'ACTIVE',
    updatedAt: new Date().toISOString(),
  };

  const idx = db.v19LanguagePacks.findIndex((l: any) => l.code === cleanCode);
  if (idx >= 0) db.v19LanguagePacks[idx] = { ...db.v19LanguagePacks[idx], ...pack };
  else db.v19LanguagePacks.push(pack);

  appendGlobalAudit(db, schoolId, req.user?.username || 'Admin', 'LANGUAGE_PACK_SAVED', { code: cleanCode, direction: pack.direction });
  writeServerDB(db);
  res.status(201).json({ success: true, languagePack: pack });
});

countryPacksV19Router.get('/languages/preference', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const pref = (db.v19UserLanguagePreferences || []).find(
    (p: any) => p.userId === req.user?.id && p.schoolId === schoolId
  );
  const schoolCfg = (db.v19SchoolCountryConfigs || []).find((c: any) => c.schoolId === schoolId);
  const effectiveLang = pref?.languageCode || schoolCfg?.preferredLanguage || 'en';
  res.json({
    success: true,
    preferredLanguage: effectiveLang,
    direction: getLanguageDirection(effectiveLang),
    source: pref ? 'USER_PREFERENCE' : schoolCfg ? 'INSTITUTION_DEFAULT' : 'SYSTEM_FALLBACK',
  });
});

countryPacksV19Router.put('/languages/preference', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const cleanCode = String(req.body?.languageCode || 'en').trim().toLowerCase();
  const now = new Date().toISOString();

  db.v19UserLanguagePreferences = db.v19UserLanguagePreferences || [];
  const idx = db.v19UserLanguagePreferences.findIndex(
    (p: any) => p.userId === req.user?.id && p.schoolId === schoolId
  );
  const record = {
    id: `ulpref-${req.user?.id}`,
    userId: req.user?.id,
    schoolId,
    languageCode: cleanCode,
    direction: getLanguageDirection(cleanCode),
    updatedAt: now,
  };
  if (idx >= 0) db.v19UserLanguagePreferences[idx] = record;
  else db.v19UserLanguagePreferences.unshift(record);

  writeServerDB(db);
  res.json({ success: true, preference: record });
});

countryPacksV19Router.get('/audit', requirePermission('Global Country Config', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const logs = (db.v19GlobalAuditLogs || []).filter((l: any) => !l.schoolId || l.schoolId === schoolId);
  res.json({ success: true, logs });
});

attachV310PgDomainEndpoints(countryPacksV19Router, {
  domain: 'country-packs-v19',
  table: 'ss_v306_integration_configs',
  defaultRecordType: 'INTEGRATION',
  basePath: '/pg/country-packs-v19/records',
});

export default countryPacksV19Router;
