import crypto from 'crypto';
import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import { rateLimiter } from '../middleware/authMiddleware';
import { hashPassword } from '../utils/passwordHash';
import { V7_UGANDA_BUILTIN_ROLES, V9_HIGHER_ED_ROLE_TEMPLATES } from '../db/migrations';
import {
  EDUCATION_SECTOR_PRESETS,
  DEFAULT_ACADEMIC_RULES_BY_SECTOR,
  normalizeEducationSector,
  getSectorModuleConfig,
  getDefaultClassesForSector,
} from '../../src/services/sectorConfig';
import type { EducationSector, InstitutionSubType, GradingModelType, AcademicPeriodSystem } from '../../src/types';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v24Repo } from '../db/relational/v24Repositories';

export const onboardingV17Router = Router();

function getOnbPgOrRespond503(res: any) {
  try {
    return { exec: resolveOperationalPgExecutor(), failed: false as const };
  } catch (err: any) {
    res.status(503).json({ success: false, error: err?.message || 'PostgreSQL unavailable.', code: err?.code || 'POSTGRES_REQUIRED_UNAVAILABLE' });
    return { exec: null, failed: true as const };
  }
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const SECTOR_FORM_DEFINITIONS = {
  PRIMARY: {
    sector: 'PRIMARY' as EducationSector,
    title: 'Primary & Nursery Education',
    actionLabel: 'Choose Primary Education',
    tagline: 'Early childhood milestones, Baby/Middle/Top Class, Primary 1–P7, pupil roll call & PLE readiness.',
    defaultSubType: 'NURSERY_PRIMARY' as InstitutionSubType,
    recommendedOwnerRoles: ['Headteacher', 'School Owner', 'Principal'],
    fields: [
      { key: 'institutionSubType', label: 'Institution Track', required: true, options: ['NURSERY', 'PRIMARY', 'NURSERY_PRIMARY'] },
      { key: 'primaryLevelsRange', label: 'Class Range', required: true, defaultValue: 'Nursery – Primary 7' },
      { key: 'curriculum', label: 'Curriculum Standard', required: true, defaultValue: 'Primary Thematic & PLE' },
      { key: 'careMode', label: 'Attendance & Welfare Mode', required: false, defaultValue: 'Day & Guardian Pickup Tracking' },
    ],
  },
  SECONDARY: {
    sector: 'SECONDARY' as EducationSector,
    title: 'Secondary Education',
    actionLabel: 'Choose Secondary Education',
    tagline: 'O-Level (S1–S4), A-Level (S5–S6), subject combinations, UNEB/CBC grading & boarding exeat.',
    defaultSubType: 'O_AND_A_LEVEL' as InstitutionSubType,
    recommendedOwnerRoles: ['Headteacher', 'School Owner', 'Principal'],
    fields: [
      { key: 'institutionSubType', label: 'Secondary Division', required: true, options: ['O_LEVEL', 'A_LEVEL', 'O_AND_A_LEVEL'] },
      { key: 'examBoard', label: 'Examination Body', required: true, defaultValue: 'UNEB (UCE & UACE)' },
      { key: 'enableALevelCombinations', label: 'Enable A-Level Subject Combinations (S5–S6)', required: false, defaultValue: true },
      { key: 'residenceMode', label: 'Day / Boarding Configuration', required: false, defaultValue: 'Day & Boarding' },
    ],
  },
  HIGHER_EDUCATION: {
    sector: 'HIGHER_EDUCATION' as EducationSector,
    title: 'Higher Education & TVET',
    actionLabel: 'Choose Higher Education & TVET',
    tagline: 'Universities, colleges & technical institutes with faculties, credits, GPA/CGPA, TVET workshops & transcripts.',
    defaultSubType: 'UNIVERSITY' as InstitutionSubType,
    recommendedOwnerRoles: ['Vice Chancellor', 'Principal', 'School Owner'],
    fields: [
      { key: 'institutionSubType', label: 'Institution Type', required: true, options: ['UNIVERSITY', 'COLLEGE', 'TECHNICAL_VOCATIONAL', 'PROFESSIONAL_TRAINING'] },
      { key: 'academicPeriodSystem', label: 'Academic Term Structure', required: true, options: ['SEMESTERS', 'MODULAR'] },
      { key: 'gradingModel', label: 'Grading & Award Framework', required: true, options: ['HIGHER_ED_GPA_5_0', 'HIGHER_ED_GPA_4_0', 'ECTS_GRADING', 'TVET_COMPETENCY_BASED'] },
      { key: 'accreditationNumber', label: 'Charter / TVET Accreditation Code', required: false, defaultValue: '' },
    ],
  },
};

function isValidSectorInput(raw: unknown): boolean {
  const s = String(raw || '').trim().toUpperCase();
  return [
    'PRIMARY',
    'SECONDARY',
    'HIGHER_EDUCATION',
    'HIGHER_EDUCATION_TVET',
    'HIGHER_ED',
  ].includes(s);
}

function sanitizeDraft(draft: any) {
  if (!draft) return null;
  const { payload = {}, ...rest } = draft;
  const safePayload = { ...payload };
  delete safePayload.ownerPassword;
  delete safePayload.password;
  delete safePayload.confirmPassword;
  return { ...rest, payload: safePayload };
}

function sanitizeRegistration(reg: any) {
  if (!reg) return null;
  const {
    ownerPasswordHash: _ph,
    verificationChallengeHash: _ch,
    ...safe
  } = reg;
  return safe;
}

function getCountryCurrency(countryCode: string, db?: any): string {
  const cc = countryCode.toUpperCase();
  const pack = (db?.v19CountryPacks || []).find((p: any) => String(p.countryCode).toUpperCase() === cc);
  if (pack?.currency?.code) return pack.currency.code;
  if (cc === 'KE') return 'KES';
  if (cc === 'TZ') return 'TZS';
  if (cc === 'RW') return 'RWF';
  if (cc === 'BI') return 'BIF';
  if (cc === 'CD') return 'CDF';
  if (cc === 'SS') return 'SSP';
  if (cc === 'ET') return 'ETB';
  if (cc === 'GH') return 'GHS';
  if (cc === 'NG') return 'NGN';
  if (cc === 'ZA') return 'ZAR';
  if (cc === 'GB') return 'GBP';
  if (cc === 'US' || cc === 'INTL') return 'USD';
  return 'UGX';
}

// GET /api/onboarding/sectors — Public three-sector onboarding catalog
onboardingV17Router.get('/sectors', (_req, res) => {
  const sectors = (['PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION'] as EducationSector[]).map((sec) => {
    const preset = EDUCATION_SECTOR_PRESETS[sec];
    const form = SECTOR_FORM_DEFINITIONS[sec];
    const modulePreview = getSectorModuleConfig(sec, preset.defaultSubType, {});
    return {
      sector: sec,
      label: preset.label,
      shortLabel: preset.shortLabel,
      description: preset.description,
      title: form.title,
      actionLabel: form.actionLabel,
      tagline: form.tagline,
      subTypes: preset.subTypes,
      defaultSubType: preset.defaultSubType,
      defaultPeriodSystem: preset.defaultPeriodSystem,
      defaultGradingModel: preset.defaultGradingModel,
      defaultLevels: preset.defaultLevels,
      recommendedOwnerRoles: form.recommendedOwnerRoles,
      fields: form.fields,
      modulePreview,
    };
  });

  res.json({
    success: true,
    sectors,
  });
});

// POST /api/onboarding/draft — Save or update multi-step onboarding draft safely (no secrets stored)
onboardingV17Router.post('/draft', rateLimiter(30, 60000), (req, res) => {
  try {
    const db = readServerDB();
    const { draftId, sector, institutionSubType, currentStep, payload } = req.body || {};
    if (!isValidSectorInput(sector)) {
      return res.status(400).json({
        success: false,
        error: 'Valid education sector (PRIMARY, SECONDARY, or HIGHER_EDUCATION) is required.',
      });
    }

    const normalizedSector = normalizeEducationSector(String(sector));
    const safePayload = { ...(payload || {}) };
    delete safePayload.ownerPassword;
    delete safePayload.password;
    delete safePayload.confirmPassword;

    if (!Array.isArray(db.v17OnboardingDrafts)) db.v17OnboardingDrafts = [];
    const now = new Date().toISOString();

    if (draftId) {
      const idx = db.v17OnboardingDrafts.findIndex((d: any) => d.id === draftId);
      if (idx >= 0) {
        const updated = {
          ...db.v17OnboardingDrafts[idx],
          sector: normalizedSector,
          institutionSubType: institutionSubType || db.v17OnboardingDrafts[idx].institutionSubType,
          currentStep: Number(currentStep || db.v17OnboardingDrafts[idx].currentStep || 1),
          payload: { ...db.v17OnboardingDrafts[idx].payload, ...safePayload },
          updatedAt: now,
        };
        db.v17OnboardingDrafts[idx] = updated;
        writeServerDB(db);
        return res.json({ success: true, draft: sanitizeDraft(updated) });
      }
    }

    const created = {
      id: `draft-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      draftToken: `dtok-${crypto.randomBytes(8).toString('hex')}`,
      sector: normalizedSector,
      institutionSubType: institutionSubType || EDUCATION_SECTOR_PRESETS[normalizedSector].defaultSubType,
      currentStep: Number(currentStep || 1),
      payload: safePayload,
      status: 'DRAFT' as const,
      createdAt: now,
      updatedAt: now,
    };

    db.v17OnboardingDrafts.unshift(created);
    writeServerDB(db);
    res.status(201).json({ success: true, draft: sanitizeDraft(created) });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Failed to save onboarding draft.' });
  }
});

// GET /api/onboarding/draft/:id — Resume onboarding draft
onboardingV17Router.get('/draft/:id', (req, res) => {
  const db = readServerDB();
  const draft = (db.v17OnboardingDrafts || []).find((d: any) => d.id === req.params.id);
  if (!draft) {
    return res.status(404).json({ success: false, error: 'Onboarding draft not found.' });
  }
  res.json({ success: true, draft: sanitizeDraft(draft) });
});

// POST /api/onboarding/register — Validate sector-specific details, hash owner password (Argon2id), issue verification challenge
onboardingV17Router.post('/register', rateLimiter(15, 60000), async (req, res) => {
  try {
    const db = readServerDB();
    const {
      sector: rawSector,
      institutionSubType: rawSubType,
      schoolName,
      countryCode,
      country,
      preferredLanguage,
      district,
      physicalAddress,
      officialEmail,
      officialPhone,
      sectorDetails,
      ownerFullName,
      ownerUsername,
      ownerEmail,
      ownerPhone,
      ownerRole,
      ownerPassword,
      draftId,
    } = req.body || {};

    if (!isValidSectorInput(rawSector)) {
      return res.status(400).json({
        success: false,
        error: 'A valid education sector (PRIMARY, SECONDARY, or HIGHER_EDUCATION) must be selected before registration.',
      });
    }

    const sector = normalizeEducationSector(String(rawSector));
    const preset = EDUCATION_SECTOR_PRESETS[sector];
    const cleanSchoolName = String(schoolName || '').trim();
    const cleanCountryCode = String(countryCode || '').trim().toUpperCase();
    const cleanCountry = String(country || '').trim();
    const cleanOfficialEmail = String(officialEmail || ownerEmail || '').trim().toLowerCase();
    const cleanOwnerFullName = String(ownerFullName || '').trim();
    const cleanOwnerUsername = String(ownerUsername || '').trim();
    const cleanOwnerEmail = String(ownerEmail || officialEmail || '').trim().toLowerCase();
    const cleanPassword = String(ownerPassword || '');

    if (cleanSchoolName.length < 3) {
      return res.status(400).json({ success: false, error: 'Institution name must be at least 3 characters.' });
    }
    if (!cleanCountryCode || cleanCountryCode === 'N/A' || cleanCountryCode === 'UNKNOWN' || !cleanCountry) {
      return res.status(400).json({ success: false, error: 'Operating country and country code are mandatory.' });
    }
    if (!EMAIL_REGEX.test(cleanOfficialEmail) || !EMAIL_REGEX.test(cleanOwnerEmail)) {
      return res.status(400).json({ success: false, error: 'A valid institution and administrator email address is required.' });
    }
    if (cleanOwnerFullName.length < 2 || cleanOwnerUsername.length < 3) {
      return res.status(400).json({ success: false, error: 'Administrator full name and username (min 3 characters) are required.' });
    }
    if (cleanPassword.length < 6) {
      return res.status(400).json({ success: false, error: 'Administrator password must be at least 6 characters.' });
    }

    // Validate institutionSubType belongs strictly to chosen sector
    const validSubTypes = preset.subTypes.map((st) => st.id);
    const institutionSubType: InstitutionSubType =
      rawSubType && validSubTypes.includes(rawSubType) ? rawSubType : preset.defaultSubType;

    const { exec: pgExec, failed: pgFailed } = getOnbPgOrRespond503(res);
    if (pgFailed) return;
    if (pgExec) {
      const ownerPasswordHash = await hashPassword(cleanPassword);
      const rawCode = String(crypto.randomInt(100000, 999999));
      const verificationChallengeHash = crypto.createHash('sha256').update(rawCode).digest('hex');
      const referenceCode = `SS-${sector === 'PRIMARY' ? 'PRI' : sector === 'SECONDARY' ? 'SEC' : 'HED'}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const allowedOwnerRoles = ['School Owner', 'Administrator', 'Headteacher', 'Vice Chancellor'];
      const resolvedOwnerRole = ownerRole && allowedOwnerRoles.includes(String(ownerRole))
        ? String(ownerRole)
        : sector === 'HIGHER_EDUCATION' ? 'Vice Chancellor' : 'Headteacher';
      const idempotencyKey = (req.headers['x-idempotency-key'] as string) || req.body?.idempotencyKey || null;
      const result = await v24Repo.createOnboardingRegistration(pgExec, {
        id: `reg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        referenceCode,
        idempotencyKey: idempotencyKey ? String(idempotencyKey).trim() : null,
        sector,
        institutionSubType,
        schoolName: cleanSchoolName,
        countryCode: cleanCountryCode,
        country: cleanCountry,
        district: String(district || 'Central').trim(),
        preferredLanguage: String(preferredLanguage || 'en').trim().toLowerCase(),
        officialEmail: cleanOfficialEmail,
        officialPhone: String(officialPhone || ownerPhone || '').trim(),
        ownerFullName: cleanOwnerFullName,
        ownerUsername: cleanOwnerUsername,
        ownerEmail: cleanOwnerEmail,
        ownerPhone: String(ownerPhone || officialPhone || '').trim(),
        ownerRole: resolvedOwnerRole,
        ownerPasswordHash,
        verificationChallengeHash,
        verificationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        metadata: { sectorDetails: sectorDetails || {}, physicalAddress: physicalAddress || '' },
      });
      if ('duplicateInstitution' in result) {
        return res.status(409).json({ success: false, code: 'DUPLICATE_INSTITUTION', error: `An institution named "${cleanSchoolName}" is already registered in ${cleanCountryCode}.` });
      }
      if ('duplicateUsername' in result) {
        return res.status(409).json({ success: false, code: 'DUPLICATE_USERNAME', error: `Username "${cleanOwnerUsername}" is already in use.` });
      }
      const regRow = result.registration;
      const isProd = process.env.NODE_ENV === 'production';
      return res.status(result.deduplicated ? 200 : 201).json({
        success: true,
        deduplicated: result.deduplicated,
        registration: {
          id: regRow.id,
          referenceCode: regRow.reference_code,
          schoolName: regRow.school_name,
          sector: regRow.sector,
          institutionSubType: regRow.institution_sub_type,
          status: regRow.status,
          country: regRow.country,
          countryCode: regRow.country_code,
        },
        referenceCode: regRow.reference_code,
        verificationRequired: regRow.status === 'PENDING_VERIFICATION',
        ...(!isProd && !result.deduplicated ? { devVerificationCode: rawCode } : {}),
      });
    }

    // Prevent duplicate institution name in same country or duplicate username
    const duplicateInstitution = (db.v17Institutions || []).some(
      (i: any) =>
        String(i.schoolName || '').trim().toLowerCase() === cleanSchoolName.toLowerCase() &&
        String(i.countryCode || '').trim().toUpperCase() === cleanCountryCode
    );
    if (duplicateInstitution) {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_INSTITUTION',
        error: `An institution named "${cleanSchoolName}" is already registered in ${cleanCountryCode}.`,
      });
    }

    const duplicateUsername = (db.users || []).some(
      (u: any) => String(u.username || '').trim().toLowerCase() === cleanOwnerUsername.toLowerCase()
    );
    if (duplicateUsername) {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_USERNAME',
        error: `Username "${cleanOwnerUsername}" is already in use. Choose another login username.`,
      });
    }

    // Hash password immediately with Argon2id — NEVER store plaintext password
    const ownerPasswordHash = await hashPassword(cleanPassword);

    // Issue single-use 6-digit verification challenge stored as SHA-256 hash
    const rawCode = String(crypto.randomInt(100000, 999999));
    const verificationChallengeHash = crypto.createHash('sha256').update(rawCode).digest('hex');

    const now = new Date().toISOString();
    const referenceCode = `SS-${sector === 'PRIMARY' ? 'PRI' : sector === 'SECONDARY' ? 'SEC' : 'HED'}-${crypto
      .randomBytes(3)
      .toString('hex')
      .toUpperCase()}`;

    const sanitizedSectorDetails: Record<string, any> = {
      ...(sectorDetails || {}),
    };
    if (sector === 'SECONDARY') {
      sanitizedSectorDetails.enableALevelCombinations =
        institutionSubType !== 'O_LEVEL' && sanitizedSectorDetails.enableALevelCombinations !== false;
    }
    if (sector === 'HIGHER_EDUCATION') {
      sanitizedSectorDetails.academicPeriodSystem =
        sanitizedSectorDetails.academicPeriodSystem || preset.defaultPeriodSystem;
      sanitizedSectorDetails.gradingModel =
        sanitizedSectorDetails.gradingModel ||
        (institutionSubType === 'TECHNICAL_VOCATIONAL' ? 'TVET_COMPETENCY_BASED' : preset.defaultGradingModel);
      sanitizedSectorDetails.creditUnitLabel =
        sanitizedSectorDetails.creditUnitLabel ||
        (sanitizedSectorDetails.gradingModel === 'ECTS_GRADING' ? 'ECTS' : 'CU');
    }

    const allowedOwnerRoles = ['School Owner', 'Administrator', 'Headteacher', 'Vice Chancellor'];
    const resolvedOwnerRole =
      ownerRole && allowedOwnerRoles.includes(String(ownerRole))
        ? String(ownerRole)
        : sector === 'HIGHER_EDUCATION'
        ? 'Vice Chancellor'
        : 'Headteacher';

    const matchedCountryPack = (db.v19CountryPacks || []).find(
      (p: any) => String(p.countryCode).toUpperCase() === cleanCountryCode
    );
    const resolvedPreferredLanguage = String(
      preferredLanguage || matchedCountryPack?.defaultLanguageCode || 'en'
    )
      .trim()
      .toLowerCase();

    const registration = {
      id: `reg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      referenceCode,
      sector,
      institutionSubType,
      schoolName: cleanSchoolName,
      countryCode: cleanCountryCode,
      country: cleanCountry || matchedCountryPack?.countryName || cleanCountryCode,
      preferredLanguage: resolvedPreferredLanguage,
      countryPackVersion: matchedCountryPack?.version || '2026.19.0',
      district: String(district || 'Central').trim(),
      physicalAddress: String(physicalAddress || '').trim(),
      officialEmail: cleanOfficialEmail,
      officialPhone: String(officialPhone || ownerPhone || '').trim(),
      sectorDetails: sanitizedSectorDetails,
      ownerFullName: cleanOwnerFullName,
      ownerUsername: cleanOwnerUsername,
      ownerEmail: cleanOwnerEmail,
      ownerPhone: String(ownerPhone || officialPhone || '').trim(),
      ownerRole: resolvedOwnerRole,
      ownerPasswordHash,
      verificationStatus: 'CHALLENGE_SENT' as const,
      verificationChallengeHash,
      verificationChallengeHint: `Verification challenge issued to ${cleanOwnerEmail}`,
      verificationAttempts: 0,
      status: 'PENDING_VERIFICATION' as const,
      draftId: draftId || undefined,
      createdAt: now,
      updatedAt: now,
    };

    if (!Array.isArray(db.v17Registrations)) db.v17Registrations = [];
    db.v17Registrations.unshift(registration);

    if (draftId && Array.isArray(db.v17OnboardingDrafts)) {
      const dIdx = db.v17OnboardingDrafts.findIndex((d: any) => d.id === draftId);
      if (dIdx >= 0) {
        db.v17OnboardingDrafts[dIdx].status = 'CONVERTED';
        db.v17OnboardingDrafts[dIdx].registrationId = registration.id;
        db.v17OnboardingDrafts[dIdx].updatedAt = now;
      }
    }

    db.auditLogs = db.auditLogs || [];
    db.auditLogs.unshift({
      id: `audit-${Date.now()}`,
      timestamp: now,
      userId: 'onboarding-public',
      username: cleanOwnerUsername,
      userRole: 'OnboardingApplicant',
      action: 'INSTITUTION_REGISTRATION_SUBMITTED',
      details: `Registered ${cleanSchoolName} (${sector} / ${institutionSubType}) under reference ${referenceCode}. Awaiting verification before provisioning.`,
    });

    writeServerDB(db);

    const isProd = process.env.NODE_ENV === 'production';
    res.status(201).json({
      success: true,
      registration: sanitizeRegistration(registration),
      referenceCode,
      verificationRequired: true,
      verificationChallengeHint: registration.verificationChallengeHint,
      ...(!isProd ? { devVerificationCode: rawCode } : {}),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Registration failed.' });
  }
});

// POST /api/onboarding/verify — Verify institution/owner identity before provisioning is unlocked
onboardingV17Router.post('/verify', rateLimiter(20, 60000), async (req, res) => {
  try {
    const { registrationId, referenceCode, verificationCode } = req.body || {};
    const cleanCode = String(verificationCode || '').trim();
    if (!cleanCode) {
      return res.status(400).json({ success: false, error: 'Verification code is required.' });
    }

    const { exec: pgExec, failed: pgFailed } = getOnbPgOrRespond503(res);
    if (pgFailed) return;
    if (pgExec) {
      const idOrRef = String(registrationId || referenceCode || '').trim();
      const result = await v24Repo.verifyOnboardingRegistrationTx(pgExec, idOrRef, cleanCode);
      if ('notFound' in result) return res.status(404).json({ success: false, error: 'Registration record not found.' });
      if ('expired' in result) return res.status(400).json({ success: false, error: 'Verification challenge expired.' });
      if ('invalidCode' in result) return res.status(400).json({ success: false, code: 'INVALID_VERIFICATION_CODE', error: 'Invalid verification code.' });
      return res.json({
        success: true,
        alreadyVerified: 'alreadyVerified' in result,
        verificationStatus: 'VERIFIED',
        status: result.registration.status,
      });
    }

    const db = readServerDB();

    const reg = (db.v17Registrations || []).find(
      (r: any) =>
        (registrationId && r.id === registrationId) ||
        (referenceCode && String(r.referenceCode).toUpperCase() === String(referenceCode).trim().toUpperCase())
    );
    if (!reg) {
      return res.status(404).json({ success: false, error: 'Registration record not found.' });
    }

    if (reg.verificationStatus === 'VERIFIED') {
      return res.json({
        success: true,
        alreadyVerified: true,
        verificationStatus: 'VERIFIED',
        status: reg.status,
        registration: sanitizeRegistration(reg),
      });
    }

    if ((reg.verificationAttempts || 0) >= 5) {
      return res.status(429).json({
        success: false,
        code: 'VERIFICATION_ATTEMPTS_EXCEEDED',
        error: 'Too many invalid verification attempts. Please submit a fresh registration.',
      });
    }

    const submittedHash = crypto.createHash('sha256').update(cleanCode).digest('hex');
    const expectedHash = String(reg.verificationChallengeHash || '');
    const hashesMatch =
      submittedHash.length === expectedHash.length &&
      expectedHash.length > 0 &&
      crypto.timingSafeEqual(Buffer.from(submittedHash, 'utf8'), Buffer.from(expectedHash, 'utf8'));

    const now = new Date().toISOString();
    if (!hashesMatch) {
      reg.verificationAttempts = Number(reg.verificationAttempts || 0) + 1;
      reg.updatedAt = now;
      writeServerDB(db);
      return res.status(400).json({
        success: false,
        code: 'INVALID_VERIFICATION_CODE',
        error: 'Invalid verification code. Check your code and try again.',
        remainingAttempts: Math.max(0, 5 - reg.verificationAttempts),
      });
    }

    reg.verificationStatus = 'VERIFIED';
    reg.status = 'VERIFIED_READY_TO_PROVISION';
    reg.verifiedAt = now;
    reg.updatedAt = now;
    delete reg.verificationChallengeHash;

    writeServerDB(db);
    res.json({
      success: true,
      verificationStatus: 'VERIFIED',
      status: reg.status,
      registration: sanitizeRegistration(reg),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Verification failed.' });
  }
});

// POST /api/onboarding/provision — Idempotent tenant provisioning strictly scoped to verified registration sector
onboardingV17Router.post('/provision', rateLimiter(15, 60000), async (req, res) => {
  try {
    const { registrationId, referenceCode } = req.body || {};

    const { exec: pgExec, failed: pgFailed } = getOnbPgOrRespond503(res);
    if (pgFailed) return;
    if (pgExec) {
      const idOrRef = String(registrationId || referenceCode || '').trim();
      const regRow = await v24Repo.findOnboardingRegistration(pgExec, idOrRef);
      if (!regRow) return res.status(404).json({ success: false, error: 'Registration record not found.' });
      const currency = getCountryCurrency(regRow.country_code || 'UG');
      const result = await v24Repo.provisionOnboardingRegistrationTx(pgExec, idOrRef, currency);
      if ('notFound' in result) return res.status(404).json({ success: false, error: 'Registration record not found.' });
      if ('verificationRequired' in result) {
        return res.status(403).json({
          success: false,
          code: 'VERIFICATION_REQUIRED',
          error: 'Institution verification must be completed before provisioning.',
        });
      }
      return res.status(result.alreadyProvisioned ? 200 : 201).json({
        success: true,
        alreadyProvisioned: result.alreadyProvisioned,
        institution: result.institution,
        ownerUser: result.ownerUser,
        trialStatus: 'TRIAL_ACTIVE',
        loginHint: result.ownerUser ? { username: result.ownerUser.username } : undefined,
      });
    }

    const db = readServerDB();

    const reg = (db.v17Registrations || []).find(
      (r: any) =>
        (registrationId && r.id === registrationId) ||
        (referenceCode && String(r.referenceCode).toUpperCase() === String(referenceCode).trim().toUpperCase())
    );
    if (!reg) {
      return res.status(404).json({ success: false, error: 'Registration record not found.' });
    }

    // Never grant tenant activation or admin account prior to verification
    if (reg.verificationStatus !== 'VERIFIED') {
      return res.status(403).json({
        success: false,
        code: 'VERIFICATION_REQUIRED',
        error: 'Institution verification must be completed before provisioning your dedicated SchoolSoul environment.',
      });
    }

    // Idempotent safe retry: return already-provisioned institution & owner summary cleanly
    if (reg.status === 'PROVISIONED_ACTIVE' && reg.provisionedSchoolId) {
      const existingInst = (db.v17Institutions || []).find((i: any) => i.id === reg.provisionedSchoolId);
      const existingUser = (db.users || []).find((u: any) => u.id === reg.provisionedUserId);
      const safeUser = existingUser ? (({ passwordHash: _p, ...u }) => u)(existingUser as any) : null;
      return res.json({
        success: true,
        alreadyProvisioned: true,
        institution: existingInst,
        ownerUser: safeUser,
        trialStatus: existingInst?.trialStatus || 'TRIAL_ACTIVE',
        registration: sanitizeRegistration(reg),
      });
    }

    const now = new Date().toISOString();
    const sector: EducationSector = normalizeEducationSector(reg.sector);
    const preset = EDUCATION_SECTOR_PRESETS[sector];
    const subType: InstitutionSubType = reg.institutionSubType || preset.defaultSubType;
    const schoolId = `inst-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;

    const periodSystem: AcademicPeriodSystem =
      (reg.sectorDetails?.academicPeriodSystem as AcademicPeriodSystem) || preset.defaultPeriodSystem;
    const gradingModel: GradingModelType =
      (reg.sectorDetails?.gradingModel as GradingModelType) ||
      (sector === 'HIGHER_EDUCATION' && subType === 'TECHNICAL_VOCATIONAL'
        ? 'TVET_COMPETENCY_BASED'
        : preset.defaultGradingModel);
    const creditUnitLabel: 'CU' | 'ECTS' | 'Credits' =
      reg.sectorDetails?.creditUnitLabel || (gradingModel === 'ECTS_GRADING' ? 'ECTS' : 'CU');

    const matchedPack = (db.v19CountryPacks || []).find(
      (p: any) => String(p.countryCode).toUpperCase() === String(reg.countryCode || 'UG').toUpperCase()
    );
    const resolvedCurrency = getCountryCurrency(reg.countryCode || 'UG', db);
    const resolvedLang = String(reg.preferredLanguage || matchedPack?.defaultLanguageCode || 'en').toLowerCase();

    // 1. Provision locked single-sector institution record (sectorLocked strictly true)
    const institution = {
      id: schoolId,
      schoolName: reg.schoolName,
      countryCode: reg.countryCode,
      country: reg.country,
      preferredLanguage: resolvedLang,
      countryPackVersion: reg.countryPackVersion || matchedPack?.version || '2026.19.0',
      timeZone: matchedPack?.timeZone || 'Africa/Kampala',
      district: reg.district || 'Central',
      region: 'Central',
      physicalAddress: reg.physicalAddress || '',
      telephone: reg.officialPhone || '',
      email: reg.officialEmail,
      currency: resolvedCurrency,
      academicYear: String(new Date().getFullYear()),
      academicTerm: periodSystem === 'SEMESTERS' ? 'Semester 1' : 'Term I',
      operatingSector: sector,
      educationSector: sector,
      institutionSubType: subType,
      academicPeriodSystem: periodSystem,
      gradingModel,
      creditUnitLabel,
      supportedSectors: [sector] as EducationSector[],
      sectorLocked: true,
      higherEdRolesEnabled: sector === 'HIGHER_EDUCATION',
      registrationStatus: 'PROVISIONED_ACTIVE' as const,
      verificationStatus: 'VERIFIED' as const,
      trialStatus: 'TRIAL_ACTIVE' as const,
      ownerName: reg.ownerFullName,
      ownerEmail: reg.ownerEmail,
      registrationId: reg.id,
      registrationReference: reg.referenceCode,
      sectorDetails: reg.sectorDetails || {},
      createdAt: now,
      updatedAt: now,
    };

    if (!Array.isArray(db.v17Institutions)) db.v17Institutions = [];
    db.v17Institutions.unshift(institution);

    // V19: Initialize isolated Country Config & Global Identity Verification stub
    if (!Array.isArray(db.v19SchoolCountryConfigs)) db.v19SchoolCountryConfigs = [];
    db.v19SchoolCountryConfigs.unshift({
      id: `scc-${schoolId}`,
      schoolId,
      countryCode: reg.countryCode,
      countryPackId: matchedPack?.id || `v19-cpack-${reg.countryCode}`,
      countryPackVersion: reg.countryPackVersion || matchedPack?.version || '2026.19.0',
      operatingSector: sector,
      sectorLocked: true,
      preferredLanguage: resolvedLang,
      supportedLanguages: matchedPack?.supportedLanguages?.map((l: any) => l.code) || [resolvedLang, 'en'],
      currencyCode: resolvedCurrency,
      acceptedCurrencies: [resolvedCurrency, 'USD'],
      timeZone: matchedPack?.timeZone || 'Africa/Kampala',
      calendarSystem: matchedPack?.calendar?.academicPeriodSystem || periodSystem,
      activeGradingSystemId: matchedPack?.gradingSystems?.[0]?.id || gradingModel,
      dataResidencyRegion: matchedPack?.dataPrivacyPolicy?.region || 'AFRICA_EAST_CONFIGURABLE',
      retentionDays: matchedPack?.dataPrivacyPolicy?.retentionDays || 2555,
      requiresRegulatoryConfirmation: matchedPack?.approvalStatus !== 'REFERENCE_ENVIRONMENT',
      updatedAt: now,
      updatedBy: reg.ownerUsername,
    });

    if (!Array.isArray(db.v19InstitutionVerifications)) db.v19InstitutionVerifications = [];
    db.v19InstitutionVerifications.unshift({
      id: `vfy-${schoolId}`,
      schoolId,
      schoolName: reg.schoolName,
      countryCode: reg.countryCode,
      operatingSector: sector,
      status: 'UNVERIFIED',
      schoolSoulNetworkVerified: false,
      officialGovernmentAccreditation: 'NOT_SUBMITTED_EXTERNAL',
      accreditationDisclaimer: 'SchoolSoul Network Verification is an identity check and does not grant Official Government Accreditation.',
      documents: [],
      history: [{ status: 'UNVERIFIED', actor: 'Onboarding Engine', note: 'Provisioned awaiting institutional document submission.', timestamp: now }],
      updatedAt: now,
    });

    // 2. Provision owner executive user bound exclusively to the new tenant schoolId
    if (!Array.isArray(db.users)) db.users = [];
    const ownerUserId = `usr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const ownerUser: any = {
      id: ownerUserId,
      schoolId,
      fullName: reg.ownerFullName,
      username: reg.ownerUsername,
      email: reg.ownerEmail,
      phone: reg.ownerPhone || reg.officialPhone || '',
      employeeNumber: 'EMP-001',
      role: reg.ownerRole || 'School Owner',
      secondaryRoles: ['School Owner'],
      status: 'Active',
      passwordHash: reg.ownerPasswordHash,
      verified: true,
      verifiedAt: now,
      failedLoginAttempts: 0,
      mustChangePassword: false,
      createdAt: now,
      updatedAt: now,
    };
    db.users.push(ownerUser);
    institution['ownerUserId' as keyof typeof institution] = ownerUserId as never;

    // 3. Ensure system roles exist (and add Higher-Ed roles catalog if HIGHER_EDUCATION)
    if (!Array.isArray(db.roles) || db.roles.length === 0) {
      db.roles = V7_UGANDA_BUILTIN_ROLES.map((r) => ({ ...r, createdAt: now, updatedAt: now })) as any;
    }
    if (sector === 'HIGHER_EDUCATION') {
      for (const heRole of V9_HIGHER_ED_ROLE_TEMPLATES) {
        if (!db.roles.some((r: any) => String(r.name).toLowerCase() === heRole.name.toLowerCase())) {
          db.roles.push({ ...heRole, createdAt: now, updatedAt: now } as any);
        }
      }
    }

    // 4. Initialize sector-appropriate Academic Rules Engine defaults for this tenant
    if (!Array.isArray(db.institutionalRulesConfig)) db.institutionalRulesConfig = [];
    const baseRules = DEFAULT_ACADEMIC_RULES_BY_SECTOR[sector];
    db.institutionalRulesConfig.push({
      ...baseRules,
      id: `rules-${schoolId}`,
      schoolId,
      educationSector: sector,
      gradingModel,
      creditUnitLabel,
      periodSystem,
      gpaScaleMax:
        gradingModel === 'HIGHER_ED_GPA_4_0' || gradingModel === 'ECTS_GRADING'
          ? 4.0
          : gradingModel === 'HIGHER_ED_GPA_5_0'
          ? 5.0
          : 0,
      enableALevelCombinations: sector === 'SECONDARY' && subType !== 'O_LEVEL' && reg.sectorDetails?.enableALevelCombinations !== false,
      enableTvetWorkshops: sector === 'HIGHER_EDUCATION' && subType === 'TECHNICAL_VOCATIONAL',
      updatedAt: now,
      updatedBy: reg.ownerFullName,
    });

    // 5. Provision starter classes / academic structure strictly for this tenant's sector
    if (sector === 'PRIMARY' || sector === 'SECONDARY') {
      if (!Array.isArray(db.schoolClasses)) db.schoolClasses = [];
      const levels = getDefaultClassesForSector(sector, subType, [sector]);
      levels.forEach((clsName, idx) => {
        db.schoolClasses.push({
          id: `cls-${schoolId}-${idx + 1}`,
          schoolId,
          className: clsName,
          classCode: clsName.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8),
          level: sector === 'PRIMARY' && /baby|middle|top/i.test(clsName) ? 'Nursery' : sector === 'PRIMARY' ? 'Primary' : /5|6/.test(clsName) ? 'A-Level' : 'O-Level',
          streams: ['Main'],
          createdAt: now,
        });
      });
    } else if (sector === 'HIGHER_EDUCATION') {
      if (!Array.isArray(db.campuses)) db.campuses = [];
      db.campuses.push({
        id: `camp-${schoolId}-main`,
        schoolId,
        code: 'MAIN',
        name: `${reg.schoolName} — Main Campus`,
        location: reg.district || 'Main Site',
        isMain: true,
        createdAt: now,
      });
      if (subType === 'TECHNICAL_VOCATIONAL') {
        if (!Array.isArray(db.tvetWorkshops)) db.tvetWorkshops = [];
        db.tvetWorkshops.push({
          id: `ws-${schoolId}-1`,
          schoolId,
          code: 'TVET-01',
          workshopName: 'Core Practical Training Bay',
          tradeArea: 'Technical & Vocational Skills',
          capacity: 30,
          safetyCompliant: true,
          createdAt: now,
        });
      }
    }

    // 6. Update registration status & append audit + migration logs (ZERO fake payment records)
    reg.status = 'PROVISIONED_ACTIVE';
    reg.provisionedSchoolId = schoolId;
    reg.provisionedUserId = ownerUserId;
    reg.provisionedAt = now;
    reg.updatedAt = now;

    if (!Array.isArray(db.v17SectorMigrationLogs)) db.v17SectorMigrationLogs = [];
    db.v17SectorMigrationLogs.unshift({
      id: `smig-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      action: 'NEW_INSTITUTION_PROVISIONED',
      newSector: sector,
      actor: reg.ownerUsername,
      details: `Provisioned verified ${sector} (${subType}) tenant '${reg.schoolName}' under reference ${reg.referenceCode}. Trial status: TRIAL_ACTIVE.`,
      createdAt: now,
    });

    db.auditLogs = db.auditLogs || [];
    db.auditLogs.unshift({
      id: `audit-${Date.now()}`,
      schoolId,
      timestamp: now,
      userId: ownerUserId,
      username: ownerUser.username,
      userRole: ownerUser.role,
      action: 'INSTITUTION_PROVISIONED',
      details: `Activated dedicated ${sector} institution '${reg.schoolName}' (${schoolId}) via reference ${reg.referenceCode}.`,
    });

    writeServerDB(db);

    const { passwordHash: _p, ...safeOwner } = ownerUser;
    res.status(201).json({
      success: true,
      alreadyProvisioned: false,
      institution,
      ownerUser: safeOwner,
      trialStatus: 'TRIAL_ACTIVE',
      registration: sanitizeRegistration(reg),
      loginHint: { username: ownerUser.username },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Provisioning failed.' });
  }
});

// GET /api/onboarding/status/:reference — Safe public registration status lookup
onboardingV17Router.get('/status/:reference', async (req, res) => {
  const q = String(req.params.reference || '').trim().toUpperCase();
  if (!q) {
    return res.status(400).json({ success: false, error: 'Registration reference is required.' });
  }

  const { exec: pgExec, failed: pgFailed } = getOnbPgOrRespond503(res);
  if (pgFailed) return;
  if (pgExec) {
    const regRow = await v24Repo.findOnboardingRegistration(pgExec, q);
    if (!regRow) return res.status(404).json({ success: false, error: 'No registration found matching that reference code.' });
    return res.json({
      success: true,
      statusSummary: {
        id: regRow.id,
        referenceCode: regRow.reference_code,
        schoolName: regRow.school_name,
        sector: regRow.sector,
        institutionSubType: regRow.institution_sub_type,
        country: regRow.country,
        status: regRow.status,
        verificationStatus: regRow.status === 'VERIFIED' || regRow.status === 'PROVISIONED' ? 'VERIFIED' : 'PENDING',
        provisionedSchoolId: regRow.provisioned_school_id || null,
        createdAt: regRow.created_at,
        updatedAt: regRow.updated_at,
      },
    });
  }

  const db = readServerDB();
  const reg = (db.v17Registrations || []).find(
    (r: any) =>
      String(r.referenceCode || '').toUpperCase() === q ||
      String(r.id || '').toUpperCase() === q
  );
  if (!reg) {
    return res.status(404).json({ success: false, error: 'No registration found matching that reference code.' });
  }
  res.json({
    success: true,
    statusSummary: {
      id: reg.id,
      referenceCode: reg.referenceCode,
      schoolName: reg.schoolName,
      sector: reg.sector,
      institutionSubType: reg.institutionSubType,
      country: reg.country,
      status: reg.status,
      verificationStatus: reg.verificationStatus,
      provisionedSchoolId: reg.provisionedSchoolId || null,
      createdAt: reg.createdAt,
      updatedAt: reg.updatedAt,
    },
  });
});

export default onboardingV17Router;
