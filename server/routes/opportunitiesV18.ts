import { Router } from 'express';
import { attachV310PgDomainEndpoints } from '../db/relational/v310RouteMigrationHelper';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { readServerDB, writeServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  getEffectiveRolesForRequest,
  normalizeServerRoleName,
  requireAuth,
  requirePermission,
  resolveAuthoritativeSector,
  resolveTenantSchoolId,
} from '../middleware/authMiddleware';

const router = Router();
router.use(requireAuth);

function readLegacySponsorshipSummary(schoolId: string) {
  try {
    const fpath = path.join(process.cwd(), 'data', 'sponsorship_db.json');
    if (!fs.existsSync(fpath)) return { legacyScholarships: [], legacySponsors: [] };
    const parsed = JSON.parse(fs.readFileSync(fpath, 'utf-8'));
    const tenant = parsed?.[schoolId];
    return {
      legacyScholarships: Array.isArray(tenant?.scholarships) ? tenant.scholarships : [],
      legacySponsors: Array.isArray(tenant?.sponsors) ? tenant.sponsors : [],
    };
  } catch {
    return { legacyScholarships: [], legacySponsors: [] };
  }
}

async function tryGeminiOpportunityExplanation(promptText: string): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'demo' || apiKey.length < 10) return null;
  try {
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });
    const interaction: any = await ai.interactions.create(
      {
        model: 'gemini-2.5-flash',
        input: promptText,
      } as any,
      { signal: AbortSignal.timeout(8000) } as any
    );
    const outputs = interaction?.outputs || [];
    const lastText = [...outputs].reverse().find((o: any) => o.type === 'text' && o.text)?.text;
    return lastText ? String(lastText).trim() : null;
  } catch {
    return null;
  }
}

// GET /api/opportunities-v18 — Unified Opportunities Exchange extending legacy sponsorshipBridge, opportunityEngine, and V15 partner commitments
router.get('/', requirePermission('Opportunities Exchange', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const activeSector = resolveAuthoritativeSector(db, schoolId);
  const categoryFilter = String(req.query.category || '').trim().toUpperCase();
  const sectorOnly = req.query.sectorOnly === 'true';

  const programs = (db.v18OpportunityPrograms || []).filter((p: any) => {
    const visibleToSchool = p.schoolId === schoolId || p.visibilityScope === 'public' || p.visibilityScope === 'network';
    if (!visibleToSchool) return false;
    if (categoryFilter && p.category !== categoryFilter) return false;
    if (sectorOnly && !(p.targetSectors || []).includes(activeSector)) return false;
    return true;
  });

  const applications = (db.v18OpportunityApplications || []).filter((a: any) => {
    if (a.applicantSchoolId === schoolId) return true;
    const prog = (db.v18OpportunityPrograms || []).find((p: any) => p.id === a.programId);
    return prog && prog.schoolId === schoolId;
  });

  const disbursements = (db.v18OpportunityDisbursements || []).filter((d: any) => d.schoolId === schoolId);
  const legacySponsorship = readLegacySponsorshipSummary(schoolId);
  const legacyOpportunityItems = (db.opportunityItems || []).filter((o: any) => !o.schoolId || o.schoolId === schoolId);
  const legacyEmployerPlacements = (db.v15EmployerPlacements || []).filter((e: any) => e.schoolId === schoolId);
  const legacySponsorCommitments = (db.v15SponsorCommitments || []).filter((s: any) => s.schoolId === schoolId);

  res.json({
    success: true,
    activeSector,
    programs,
    applications,
    disbursements,
    integratedLegacySources: {
      sponsorshipBridgeCount: legacySponsorship.legacyScholarships.length + legacySponsorship.legacySponsors.length,
      opportunityEngineCount: legacyOpportunityItems.length,
      employerPlacementsCount: legacyEmployerPlacements.length,
      sponsorCommitmentsCount: legacySponsorCommitments.length,
      alumniCount: (db.v16AlumniProfiles || []).filter((al: any) => al.schoolId === schoolId).length,
    },
    economicSignals: (db.v18EconomicSkillSignals || []).filter((s: any) => s.schoolId === schoolId).slice(0, 10),
  });
});

// POST /api/opportunities-v18/programs — Create Scholarship, Sponsorship, Internship, Apprenticeship, Competition, or Event
router.post('/programs', requirePermission('Opportunities Exchange', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const activeSector = resolveAuthoritativeSector(db, schoolId);
  const {
    sponsorPartnerId,
    providerName,
    category,
    title,
    description,
    targetSectors,
    eligibilityCriteria,
    fundingOrStipendUGX,
    slotsAvailable,
    deadlineDate,
    visibilityScope,
  } = req.body || {};

  if (!title || !providerName || !category) {
    return res.status(400).json({ error: 'Program title, providerName, and category are required.' });
  }

  // Derive provider verification strictly from verified Partner Registry (never trust client flag!)
  const verifiedPartner = sponsorPartnerId
    ? (db.v18PartnerProfiles || []).find((pt: any) => pt.id === sponsorPartnerId && pt.verificationStatus === 'VERIFIED')
    : (db.v18PartnerProfiles || []).find(
        (pt: any) => pt.partnerName.toLowerCase() === String(providerName).trim().toLowerCase() && pt.verificationStatus === 'VERIFIED'
      );

  const now = new Date().toISOString();
  const program = {
    id: `opp18-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    sponsorPartnerId: verifiedPartner?.id || sponsorPartnerId || undefined,
    providerName: String(providerName).trim(),
    providerVerified: Boolean(verifiedPartner),
    category: String(category).toUpperCase(),
    title: String(title).trim(),
    description: String(description || '').trim(),
    targetSectors: Array.isArray(targetSectors) && targetSectors.length > 0 ? targetSectors : [activeSector],
    eligibilityCriteria: String(eligibilityCriteria || 'Active learner in good standing').trim(),
    fundingOrStipendUGX: Math.max(0, Number(fundingOrStipendUGX || 0)),
    slotsAvailable: Math.max(1, Number(slotsAvailable || 5)),
    deadlineDate: deadlineDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    visibilityScope: ['public', 'network', 'school'].includes(visibilityScope) ? visibilityScope : 'network',
    status: 'OPEN',
    createdAt: now,
  };

  db.v18OpportunityPrograms = db.v18OpportunityPrograms || [];
  db.v18OpportunityPrograms.unshift(program);
  writeServerDB(db);
  res.status(201).json({ success: true, program });
});

// POST /api/opportunities-v18/programs/:programId/apply — Submit application with explainable match indicator
router.post('/programs/:programId/apply', requirePermission('Opportunities Exchange', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const activeSector = resolveAuthoritativeSector(db, schoolId);
  const program = (db.v18OpportunityPrograms || []).find((p: any) => p.id === req.params.programId);
  if (!program) return res.status(404).json({ error: 'Opportunity program not found.' });

  const { studentId, applicantName, statement } = req.body || {};
  if (!applicantName || !statement) {
    return res.status(400).json({ error: 'applicantName and statement are required.' });
  }

  const sectorMatches = (program.targetSectors || []).includes(activeSector);
  const matchScore = sectorMatches ? 88 : 62;
  const explanation = sectorMatches
    ? `Sector alignment confirmed (${activeSector}) matching '${program.eligibilityCriteria}'. Final review requires human officer decision.`
    : `Cross-sector application (${activeSector} vs target ${(program.targetSectors || []).join(', ')}). Eligibility verification required by human reviewer.`;

  const now = new Date().toISOString();
  const application = {
    id: `oapp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    programId: program.id,
    programTitle: program.title,
    applicantSchoolId: schoolId,
    studentId: studentId || undefined,
    applicantName: String(applicantName).trim(),
    applicantSector: activeSector,
    statement: String(statement).trim(),
    eligibilityMatchScore: matchScore,
    eligibilityExplanation: explanation,
    status: 'SUBMITTED',
    humanReviewerRequired: true,
    createdAt: now,
    updatedAt: now,
  };

  db.v18OpportunityApplications = db.v18OpportunityApplications || [];
  db.v18OpportunityApplications.unshift(application);
  writeServerDB(db);
  res.status(201).json({ success: true, application });
});

// PATCH /api/opportunities-v18/applications/:appId/review — Human review & decision lifecycle (No autonomous AI awarding!)
router.patch('/applications/:appId/review', requirePermission('Opportunities Exchange', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const roles = getEffectiveRolesForRequest(req, db).map(normalizeServerRoleName);
  const reviewerAllowed = roles.some((r) => !['student', 'parent'].includes(r));
  if (!reviewerAllowed) {
    return res.status(403).json({ error: 'Students and parents cannot self-review or award opportunity applications.' });
  }

  const app = (db.v18OpportunityApplications || []).find((a: any) => a.id === req.params.appId);
  if (!app) return res.status(404).json({ error: 'Application not found.' });

  const { decision, note, isAutonomousAiAttempt } = req.body || {};
  if (isAutonomousAiAttempt) {
    return res.status(403).json({
      error: 'Governance Block: Autonomous AI award or admission decisions are prohibited. An authorized human officer must decide.',
      code: 'HUMAN_REVIEW_MANDATORY',
    });
  }

  if (!['UNDER_REVIEW', 'SHORTLISTED', 'AWARDED', 'REJECTED', 'RENEWAL_DUE'].includes(decision)) {
    return res.status(400).json({ error: 'Invalid review decision status.' });
  }

  const now = new Date().toISOString();
  app.status = decision;
  app.reviewedByName = req.user?.fullName || req.user?.username || 'Review Officer';
  app.reviewDecisionNote = String(note || '').trim();
  app.reviewedAt = now;
  app.updatedAt = now;

  writeServerDB(db);
  res.json({ success: true, application: app });
});

// POST /api/opportunities-v18/disbursements — Record sponsorship/scholarship disbursement tranche
router.post('/disbursements', requirePermission('Opportunities Exchange', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { programId, sponsorName, recipientLabel, amountUGX, referenceNote } = req.body || {};
  if (!sponsorName || !amountUGX || Number(amountUGX) <= 0) {
    return res.status(400).json({ error: 'sponsorName and positive amountUGX are required.' });
  }

  const disbursement = {
    id: `odisb-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    programId: programId || undefined,
    sponsorName: String(sponsorName).trim(),
    recipientLabel: String(recipientLabel || 'Awarded Learner Cohort').trim(),
    amountUGX: Number(amountUGX),
    referenceNote: String(referenceNote || 'Verified tranche disbursement').trim(),
    recordedByName: req.user?.fullName || req.user?.username || 'Finance Officer',
    disbursedAt: new Date().toISOString(),
  };

  db.v18OpportunityDisbursements = db.v18OpportunityDisbursements || [];
  db.v18OpportunityDisbursements.unshift(disbursement);
  writeServerDB(db);
  res.status(201).json({ success: true, disbursement });
});

// POST /api/opportunities-v18/intelligence/recommendations — Explainable Opportunity & Economic Intelligence (Advisory Only)
router.post('/intelligence/recommendations', requirePermission('Opportunities Exchange', 'View'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const activeSector = resolveAuthoritativeSector(db, schoolId);
  const focusSkill = String(req.body?.focusSkill || '').trim();
  const skipExternalAi = Boolean(req.body?.deterministicOnly);

  const openPrograms = (db.v18OpportunityPrograms || []).filter(
    (p: any) => p.status === 'OPEN' && (p.targetSectors || []).includes(activeSector)
  );
  const studentCount = (db.students || []).filter((s: any) => !s.schoolId || s.schoolId === schoolId).length;
  const alumniCount = (db.v16AlumniProfiles || []).filter((a: any) => a.schoolId === schoolId).length;
  const placementsCount = (db.v15EmployerPlacements || []).filter((e: any) => e.schoolId === schoolId).length;

  const rankedMatches = openPrograms
    .map((p: any) => {
      const textBlob = `${p.title} ${p.description} ${p.eligibilityCriteria}`.toLowerCase();
      const skillBonus = focusSkill && textBlob.includes(focusSkill.toLowerCase()) ? 14 : 0;
      const verifiedBonus = p.providerVerified ? 8 : 0;
      const score = Math.min(98, 72 + skillBonus + verifiedBonus);
      return {
        programId: p.id,
        title: p.title,
        category: p.category,
        providerName: p.providerName,
        providerVerified: Boolean(p.providerVerified),
        matchScore: score,
        explanation: `Matched on institution operating sector (${activeSector})${verifiedBonus ? ', verified partner standing' : ''}${skillBonus ? `, and skill match ('${focusSkill}')` : ''}.`,
      };
    })
    .sort((a: any, b: any) => b.matchScore - a.matchScore)
    .slice(0, 6);

  const deterministicBrief =
    activeSector === 'PRIMARY'
      ? `Primary Sector Advisory (${studentCount} enrolled pupils): Prioritize literacy/numeracy sponsorship programs, community nutrition partnerships, and teacher PD fellowships.`
      : activeSector === 'SECONDARY'
      ? `Secondary Sector Advisory (${studentCount} learners): Prioritize STEM bursaries, O/A-Level scholarship tracks, and inter-school robotics/debate competitions.`
      : `Higher Education & TVET Advisory (${studentCount} learners, ${placementsCount} employer placements, ${alumniCount} tracked alumni): Expand industrial attachment agreements and competency micro-credentials.`;

  let aiNarrative: string | null = null;
  if (!skipExternalAi) {
    aiNarrative = await tryGeminiOpportunityExplanation(
      `Provide a concise 2-sentence factual educational opportunity & workforce alignment note for a ${activeSector} institution with ${studentCount} learners and ${rankedMatches.length} matching open ecosystem programs${focusSkill ? ` focusing on ${focusSkill}` : ''}. Do not invent numbers.`
    );
  }

  const signal = {
    id: `sig-${Date.now()}`,
    schoolId,
    sector: activeSector,
    advisoryOnly: true,
    requiresHumanReview: true,
    governancePolicy: 'EXPLAINABLE_ADVISORY_NO_AUTONOMOUS_DECISIONS',
    dataBasis: 'OBSERVED_INSTITUTION_RECORDS',
    evidenceCounts: {
      enrolledLearners: studentCount,
      matchingOpenPrograms: rankedMatches.length,
      employerPlacements: placementsCount,
      alumniRecords: alumniCount,
    },
    summary: aiNarrative || deterministicBrief,
    recommendations: rankedMatches,
    limitationsDisclosure:
      'Recommendations weigh institution sector, open network opportunities, and verified partner flags. Advisors must confirm individual learner eligibility prior to award or admission.',
    generatedAt: new Date().toISOString(),
  };

  db.v18EconomicSkillSignals = db.v18EconomicSkillSignals || [];
  db.v18EconomicSkillSignals.unshift(signal);
  if (db.v18EconomicSkillSignals.length > 50) db.v18EconomicSkillSignals = db.v18EconomicSkillSignals.slice(0, 50);
  writeServerDB(db);

  res.json({ success: true, intelligence: signal });
});

attachV310PgDomainEndpoints(router, {
  domain: 'opportunities-v18',
  table: 'ss_v306_network_records',
  defaultRecordType: 'OPPORTUNITY_PROGRAM',
});

export default router;
