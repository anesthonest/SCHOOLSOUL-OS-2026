import express from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  belongsToTenant,
  normalizeServerRoleName,
  rateLimiter,
  requireAuth,
  requirePermission,
  resolveTenantSchoolId,
} from '../middleware/authMiddleware';

import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v306AlumniRepo, requirePgOrAllowDevJson, safeSector } from '../db/relational/v306Repositories';

const router = express.Router();
router.use(requirePgOrAllowDevJson('alumni'));

// =========================================================================
// MODULE J: ALUMNI, PRIVACY-CONTROLLED DIRECTORY & LIFELONG OUTCOMES
// =========================================================================

// GET /api/alumni/overview — Directory (masking unconsented contacts), destination outcomes, mentorship & events
router.get('/overview', requireAuth, requirePermission('Alumni & Outcomes', 'View'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    const rows = await v306AlumniRepo.listBySchool(pgExec, schoolId);
    const profiles = rows.filter((r: any) => r.record_type === 'PROFILE').map((r: any) => ({ id: r.id, schoolId: r.school_id, sector: r.sector, ...r.payload }));
    const surveys = rows.filter((r: any) => r.record_type === 'SURVEY').map((r: any) => ({ id: r.id, schoolId: r.school_id, ...r.payload }));
    const events = rows.filter((r: any) => r.record_type === 'EVENT').map((r: any) => ({ id: r.id, schoolId: r.school_id, ...r.payload }));
    return res.json({
      success: true,
      storage: 'POSTGRES_RELATIONAL',
      profiles,
      surveys,
      outcomeSummary: {
        totalProfiles: profiles.length,
        surveyResponses: surveys.length,
        mentorsAvailable: profiles.filter((p: any) => p.mentorshipAvailable).length,
        outcomeCounts: {},
      },
      events,
      linkedPartnershipsCount: 0,
    });
  }
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  const isStaffAdmin = ['administrator', 'school owner', 'headteacher', 'vice chancellor', 'academic registrar', 'registrar', 'student affairs officer', 'dean'].includes(roleNorm);

  const rawProfiles = (db.v16AlumniProfiles || []).filter((p: any) => belongsToTenant(p.schoolId, schoolId));

  // Enforce strict directory visibility & contact masking
  const visibleProfiles = rawProfiles
    .filter((p: any) => isStaffAdmin || p.showDirectoryProfile === true)
    .map((p: any) => {
      const canSeeContacts = isStaffAdmin || p.shareContactWithPeers === true;
      return {
        id: p.id,
        fullName: p.fullName,
        graduationYear: p.graduationYear,
        sector: p.sector,
        programmeOrStream: p.programmeOrStream,
        currentOutcomeType: p.currentOutcomeType,
        currentOrganization: p.currentOrganization,
        roleOrField: p.roleOrField,
        mentorshipAvailable: Boolean(p.mentorshipAvailable),
        showDirectoryProfile: Boolean(p.showDirectoryProfile),
        shareContactWithPeers: Boolean(p.shareContactWithPeers),
        contactEmail: canSeeContacts ? p.contactEmail : null,
        contactPhone: canSeeContacts ? p.contactPhone : null,
        contactsMasked: !canSeeContacts,
      };
    });

  const surveys = (db.v16DestinationSurveys || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  const events = (db.v16AlumniEvents || []).filter((e: any) => belongsToTenant(e.schoolId, schoolId));
  const linkedPartners = (db.v15Partnerships || []).filter((p: any) => belongsToTenant(p.schoolId, schoolId));

  // Real measured destination distribution
  const outcomeCounts: Record<string, number> = { Employment: 0, 'Further Education': 0, Enterprise: 0, 'Community / Apprenticeship': 0 };
  for (const s of surveys) {
    const k = s.destinationCategory || 'Employment';
    outcomeCounts[k] = (outcomeCounts[k] || 0) + 1;
  }

  res.json({
    success: true,
    profiles: visibleProfiles,
    surveys: isStaffAdmin ? surveys : [],
    outcomeSummary: {
      totalProfiles: rawProfiles.length,
      surveyResponses: surveys.length,
      mentorsAvailable: rawProfiles.filter((p: any) => p.mentorshipAvailable).length,
      outcomeCounts,
    },
    events,
    linkedPartnershipsCount: linkedPartners.length,
  });
});

// POST /api/alumni/profiles — Register/update alumni profile with explicit privacy flags
router.post('/profiles', rateLimiter(30, 60000), requireAuth, async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const {
    studentId,
    fullName,
    graduationYear,
    sector,
    programmeOrStream,
    currentOutcomeType,
    currentOrganization,
    roleOrField,
    contactEmail,
    contactPhone,
    showDirectoryProfile,
    shareContactWithPeers,
    mentorshipAvailable,
  } = req.body || {};

  if (!fullName || !graduationYear) {
    return res.status(400).json({ error: 'fullName and graduationYear are required.' });
  }

  const profile = {
    id: `alm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    studentId: studentId || undefined,
    fullName: String(fullName).trim(),
    graduationYear: String(graduationYear).trim(),
    sector: String(sector || db.schoolProfile?.educationSector || 'SECONDARY').toUpperCase(),
    programmeOrStream: String(programmeOrStream || 'Graduating Cohort').trim(),
    currentOutcomeType: currentOutcomeType || 'Employment',
    currentOrganization: String(currentOrganization || '').trim(),
    roleOrField: String(roleOrField || '').trim(),
    contactEmail: contactEmail ? String(contactEmail).trim() : undefined,
    contactPhone: contactPhone ? String(contactPhone).trim() : undefined,
    showDirectoryProfile: Boolean(showDirectoryProfile),
    shareContactWithPeers: Boolean(shareContactWithPeers),
    mentorshipAvailable: Boolean(mentorshipAvailable),
    createdByUserId: req.user!.id,
    createdAt: new Date().toISOString(),
  };

  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    await v306AlumniRepo.upsert(pgExec, {
      id: profile.id,
      schoolId,
      sector: safeSector(profile.sector),
      recordType: 'PROFILE',
      fullName: profile.fullName,
      graduationYear: Number.parseInt(profile.graduationYear, 10) || null,
      payload: profile,
      createdBy: req.user!.id,
    });
    return res.status(201).json({ success: true, storage: 'POSTGRES_RELATIONAL', profile });
  }

  db.v16AlumniProfiles = db.v16AlumniProfiles || [];
  db.v16AlumniProfiles.unshift(profile);
  writeServerDB(db);
  res.status(201).json({ success: true, profile });
});

// POST /api/alumni/surveys — Submit graduate destination & outcomes survey
router.post('/surveys', rateLimiter(30, 60000), requireAuth, async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { alumniName, graduationYear, destinationCategory, organizationOrInstitution, sectorAlignmentRating, careerReadinessFeedback } = req.body || {};

  if (!alumniName || !destinationCategory) {
    return res.status(400).json({ error: 'alumniName and destinationCategory are required.' });
  }

  const survey = {
    id: `asrv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    alumniName: String(alumniName).trim(),
    graduationYear: String(graduationYear || new Date().getFullYear()),
    destinationCategory: String(destinationCategory),
    organizationOrInstitution: String(organizationOrInstitution || '').trim(),
    sectorAlignmentRating: Number(sectorAlignmentRating || 4),
    careerReadinessFeedback: String(careerReadinessFeedback || '').trim(),
    submittedByUserId: req.user!.id,
    submittedAt: new Date().toISOString(),
  };

  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    await v306AlumniRepo.upsert(pgExec, {
      id: survey.id,
      schoolId,
      sector: safeSector(db.schoolProfile?.educationSector),
      recordType: 'SURVEY',
      fullName: survey.alumniName,
      graduationYear: Number.parseInt(survey.graduationYear, 10) || null,
      payload: survey,
      createdBy: req.user!.id,
    });
    return res.status(201).json({ success: true, storage: 'POSTGRES_RELATIONAL', survey });
  }

  db.v16DestinationSurveys = db.v16DestinationSurveys || [];
  db.v16DestinationSurveys.unshift(survey);
  writeServerDB(db);
  res.status(201).json({ success: true, survey });
});

// POST /api/alumni/events — Schedule alumni mentorship / career / homecoming event
router.post('/events', rateLimiter(25, 60000), requireAuth, requirePermission('Alumni & Outcomes', 'Create'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { title, eventType, eventDate, locationOrLink, partnerId, description } = req.body || {};
  if (!title || !eventDate) return res.status(400).json({ error: 'title and eventDate are required.' });

  const event = {
    id: `aevt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    title: String(title).trim(),
    eventType: eventType || 'Mentorship & Career Fair',
    eventDate: String(eventDate),
    locationOrLink: String(locationOrLink || 'Main Campus Hall').trim(),
    partnerId: partnerId || undefined,
    description: String(description || '').trim(),
    organizerName: req.user!.fullName || req.user!.username,
    createdAt: new Date().toISOString(),
  };

  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    await v306AlumniRepo.upsert(pgExec, {
      id: event.id,
      schoolId,
      sector: safeSector(db.schoolProfile?.educationSector),
      recordType: 'EVENT',
      fullName: event.title,
      payload: event,
      createdBy: req.user!.id,
    });
    return res.status(201).json({ success: true, storage: 'POSTGRES_RELATIONAL', event });
  }

  db.v16AlumniEvents = db.v16AlumniEvents || [];
  db.v16AlumniEvents.unshift(event);
  writeServerDB(db);
  res.status(201).json({ success: true, event });
});

export default router;
