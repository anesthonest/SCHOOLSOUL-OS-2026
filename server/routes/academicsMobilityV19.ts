import crypto from 'crypto';
import { Router } from 'express';
import { attachV310PgDomainEndpoints } from '../db/relational/v310RouteMigrationHelper';
import { readServerDB, writeServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  belongsToTenant,
  JWT_SECRET,
  requireAuth,
  requirePermission,
  resolveAuthoritativeSector,
  resolveTenantSchoolId,
} from '../middleware/authMiddleware';

export const academicsMobilityV19Router = Router();
academicsMobilityV19Router.use(requireAuth);

export type QualificationMappingStatus =
  | 'EXACT_EQUIVALENCE'
  | 'COMPARABLE_QUALIFICATION'
  | 'PARTIAL_ACADEMIC_ALIGNMENT'
  | 'INSUFFICIENT_EVIDENCE'
  | 'HUMAN_ASSESSMENT_REQUIRED';

const EAC_PARTNER_COUNTRIES = new Set(['UG', 'KE', 'TZ', 'RW', 'BI', 'CD', 'SS']);

function computeQualificationMappingEvaluation(params: {
  sourceCountry: string;
  targetCountry: string;
  sourceFramework: any;
  targetFramework: any;
  sourceLevel: number;
  sourceQualificationTitle: string;
  targetQualificationTitle?: string;
  creditUnitsEarned?: number;
  requiredTargetCredits?: number;
  verifiedTranscriptProvided?: boolean;
}) {
  const ruleTrace: string[] = [];
  const srcCC = String(params.sourceCountry || '').toUpperCase();
  const dstCC = String(params.targetCountry || '').toUpperCase();
  const lvl = Number(params.sourceLevel || 0);

  if (!params.verifiedTranscriptProvided || !params.sourceQualificationTitle) {
    ruleTrace.push('Missing verified official transcript or source qualification title.');
    return {
      status: 'INSUFFICIENT_EVIDENCE' as QualificationMappingStatus,
      confidenceNote: 'Required verified evidence not supplied.',
      ruleTrace,
      targetEquivalenceLevel: null,
      creditGap: null,
    };
  }

  ruleTrace.push(`Evaluated source ${srcCC} (${params.sourceFramework?.code || 'NATIONAL'}) Level ${lvl} against target ${dstCC} (${params.targetFramework?.code || 'NATIONAL'}).`);

  const targetLevels: any[] = params.targetFramework?.levels || [];
  const matchedLevel = targetLevels.find((l: any) => Number(l.level) === lvl) ||
    targetLevels.find((l: any) => Math.abs(Number(l.level) - lvl) <= 1);

  if (srcCC === dstCC && matchedLevel && Number(matchedLevel.level) === lvl) {
    ruleTrace.push('Identical national framework and matching NQF level.');
    return {
      status: 'EXACT_EQUIVALENCE' as QualificationMappingStatus,
      confidenceNote: 'Same national framework tier.',
      ruleTrace,
      targetEquivalenceLevel: matchedLevel,
      creditGap: 0,
    };
  }

  if (EAC_PARTNER_COUNTRIES.has(srcCC) && EAC_PARTNER_COUNTRIES.has(dstCC) && matchedLevel) {
    const reqCredits = Number(params.requiredTargetCredits || 0);
    const earned = Number(params.creditUnitsEarned || 0);
    if (reqCredits > 0 && earned > 0 && earned < reqCredits * 0.75) {
      ruleTrace.push(`Credit volume check: earned ${earned} < 75% of target ${reqCredits} (${reqCredits - earned} credit gap).`);
      return {
        status: 'PARTIAL_ACADEMIC_ALIGNMENT' as QualificationMappingStatus,
        confidenceNote: 'Same regional EAC cluster, but credit shortfall requires bridging or credit top-up.',
        ruleTrace,
        targetEquivalenceLevel: matchedLevel,
        creditGap: reqCredits - earned,
      };
    }
    ruleTrace.push('Both states participate in EAC/IUCEA regional reference alignment; academic tier matches within +/-1 level.');
    return {
      status: 'COMPARABLE_QUALIFICATION' as QualificationMappingStatus,
      confidenceNote: 'Comparable regional qualification under IUCEA/ACQF reference alignment; formal admission remains institutional.',
      ruleTrace,
      targetEquivalenceLevel: matchedLevel,
      creditGap: reqCredits > earned ? reqCredits - earned : 0,
    };
  }

  if (matchedLevel && Number(matchedLevel.level) === lvl) {
    ruleTrace.push('Cross-regional continental ACQF/ISCED level alignment found, subject to institution syllabus review.');
    return {
      status: 'COMPARABLE_QUALIFICATION' as QualificationMappingStatus,
      confidenceNote: 'Mapped via ACQF / ISCED-2011 reference level; receiving institution must confirm subject prerequisites.',
      ruleTrace,
      targetEquivalenceLevel: matchedLevel,
      creditGap: 0,
    };
  }

  ruleTrace.push('No deterministic cross-framework match; escalated for human Academic Registrar / Credential Officer evaluation.');
  return {
    status: 'HUMAN_ASSESSMENT_REQUIRED' as QualificationMappingStatus,
    confidenceNote: 'Cross-border mapping requires formal human assessor review.',
    ruleTrace,
    targetEquivalenceLevel: matchedLevel || null,
    creditGap: null,
  };
}

// =========================================================================
// 1. QUALIFICATION FRAMEWORKS & MAPPING ENGINE (/api/v19/frameworks & /qualifications)
// =========================================================================

academicsMobilityV19Router.get('/frameworks', requirePermission('Qualification Mapping', 'View'), (_req, res) => {
  const db = readServerDB();
  res.json({
    success: true,
    frameworks: db.v19QualificationFrameworks || [],
  });
});

academicsMobilityV19Router.post('/frameworks', requirePermission('Qualification Mapping', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const { code, name, scope, countryCode, version, authority, levels } = req.body || {};
  if (!code || !name || !authority) {
    return res.status(400).json({ error: 'code, name, and authority are required.' });
  }
  const cleanCode = String(code).trim().toUpperCase();
  db.v19QualificationFrameworks = db.v19QualificationFrameworks || [];
  if (db.v19QualificationFrameworks.some((f: any) => f.code === cleanCode)) {
    return res.status(409).json({ error: `Qualification framework '${cleanCode}' already exists.` });
  }

  const fw = {
    id: `qf-${cleanCode.toLowerCase()}`,
    code: cleanCode,
    name: String(name).trim(),
    scope: scope || 'NATIONAL',
    countryCode: String(countryCode || 'INTL').toUpperCase(),
    version: String(version || '2026.1'),
    authority: String(authority).trim(),
    levels: Array.isArray(levels) ? levels : [],
    createdAt: new Date().toISOString(),
  };
  db.v19QualificationFrameworks.push(fw);
  writeServerDB(db);
  res.status(201).json({ success: true, framework: fw });
});

academicsMobilityV19Router.get('/qualifications/mappings', requirePermission('Qualification Mapping', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const mappings = (db.v19QualificationMappings || []).filter((m: any) => m.schoolId === schoolId);
  res.json({ success: true, mappings });
});

academicsMobilityV19Router.post('/qualifications/map', requirePermission('Qualification Mapping', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const activeSector = resolveAuthoritativeSector(db, schoolId);
  const {
    studentId,
    learnerName,
    sourceCountry,
    targetCountry,
    sourceFrameworkCode,
    targetFrameworkCode,
    sourceLevel,
    sourceQualificationTitle,
    targetQualificationTitle,
    creditUnitsEarned,
    requiredTargetCredits,
    verifiedTranscriptProvided,
    recognizingAuthority,
  } = req.body || {};

  if (!sourceCountry || !targetCountry) {
    return res.status(400).json({ error: 'sourceCountry and targetCountry are required.' });
  }

  const frameworks = db.v19QualificationFrameworks || [];
  const srcFw =
    frameworks.find((f: any) => f.code === sourceFrameworkCode) ||
    frameworks.find((f: any) => f.countryCode === String(sourceCountry).toUpperCase()) ||
    frameworks.find((f: any) => f.code === 'ACQF');
  const dstFw =
    frameworks.find((f: any) => f.code === targetFrameworkCode) ||
    frameworks.find((f: any) => f.countryCode === String(targetCountry).toUpperCase()) ||
    frameworks.find((f: any) => f.code === 'ACQF');

  const evalResult = computeQualificationMappingEvaluation({
    sourceCountry,
    targetCountry,
    sourceFramework: srcFw,
    targetFramework: dstFw,
    sourceLevel: Number(sourceLevel || 3),
    sourceQualificationTitle: String(sourceQualificationTitle || '').trim(),
    targetQualificationTitle,
    creditUnitsEarned: creditUnitsEarned !== undefined ? Number(creditUnitsEarned) : undefined,
    requiredTargetCredits: requiredTargetCredits !== undefined ? Number(requiredTargetCredits) : undefined,
    verifiedTranscriptProvided: verifiedTranscriptProvided !== false,
  });

  const now = new Date().toISOString();
  const record = {
    id: `qmap-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    operatingSector: activeSector,
    studentId: studentId || null,
    learnerName: learnerName || 'Applicant',
    sourceCountry: String(sourceCountry).toUpperCase(),
    targetCountry: String(targetCountry).toUpperCase(),
    sourceFrameworkCode: srcFw?.code || 'ACQF',
    sourceFrameworkVersion: srcFw?.version || '2026.1',
    targetFrameworkCode: dstFw?.code || 'ACQF',
    targetFrameworkVersion: dstFw?.version || '2026.1',
    sourceLevel: Number(sourceLevel || 3),
    sourceQualificationTitle: String(sourceQualificationTitle || ''),
    targetQualificationTitle: targetQualificationTitle || evalResult.targetEquivalenceLevel?.typicalCredential || 'Pending Determination',
    status: evalResult.status,
    confidenceNote: evalResult.confidenceNote,
    ruleTrace: evalResult.ruleTrace,
    creditGap: evalResult.creditGap,
    recognizingAuthority: recognizingAuthority || dstFw?.authority || 'Receiving Institution Academic Board',
    legalEquivalenceAutoDeclared: false, // STRICT: NEVER auto-declare official legal equivalence
    humanReviewStatus: evalResult.status === 'HUMAN_ASSESSMENT_REQUIRED' ? 'PENDING_HUMAN_REVIEW' : 'ADVISORY_RECORDED',
    createdBy: req.user?.fullName || req.user?.username || 'Academic Officer',
    createdAt: now,
    updatedAt: now,
  };

  db.v19QualificationMappings = db.v19QualificationMappings || [];
  db.v19QualificationMappings.unshift(record);
  writeServerDB(db);
  res.status(201).json({ success: true, mapping: record });
});

academicsMobilityV19Router.post('/qualifications/mappings/:id/review', requirePermission('Qualification Mapping', 'Approve'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const idx = (db.v19QualificationMappings || []).findIndex((m: any) => m.id === req.params.id && m.schoolId === schoolId);
  if (idx < 0) return res.status(404).json({ error: 'Qualification mapping record not found.' });

  const { decisionStatus, reviewerNotes } = req.body || {};
  const allowed: QualificationMappingStatus[] = [
    'EXACT_EQUIVALENCE',
    'COMPARABLE_QUALIFICATION',
    'PARTIAL_ACADEMIC_ALIGNMENT',
    'INSUFFICIENT_EVIDENCE',
    'HUMAN_ASSESSMENT_REQUIRED',
  ];
  if (!allowed.includes(decisionStatus)) {
    return res.status(400).json({ error: `Invalid status. Allowed: ${allowed.join(', ')}` });
  }

  const now = new Date().toISOString();
  const reviewer = req.user?.fullName || req.user?.username || 'Academic Registrar';
  const existing = db.v19QualificationMappings[idx];

  db.v19QualificationMappings[idx] = {
    ...existing,
    status: decisionStatus,
    humanReviewStatus: 'HUMAN_REVIEWED',
    reviewedBy: reviewer,
    reviewerNotes: String(reviewerNotes || 'Reviewed by authorized academic assessor.'),
    reviewedAt: now,
    updatedAt: now,
    legalEquivalenceAutoDeclared: false,
  };
  writeServerDB(db);
  res.json({ success: true, mapping: db.v19QualificationMappings[idx] });
});

// =========================================================================
// 2. CROSS-BORDER STUDENT MOBILITY 2.0 (/api/v19/mobility-v2/*)
// =========================================================================

academicsMobilityV19Router.get('/mobility-v2/cases', requirePermission('Student Mobility', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const cases = (db.v19InternationalMobilityCases || []).filter(
    (c: any) => c.sourceSchoolId === schoolId || c.destinationSchoolId === schoolId
  );
  res.json({ success: true, cases });
});

academicsMobilityV19Router.post('/mobility-v2/cases', requirePermission('Student Mobility', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const {
    transferPackageId,
    studentId,
    studentName,
    sourceCountry,
    destinationCountry,
    destinationSchoolId,
    destinationSchoolName,
    sourceCurriculumId,
    destinationCurriculumId,
    subjectCreditMappings,
    verifiedDocuments,
    guardianConsentConfirmed,
  } = req.body || {};

  let linkedPkg: any = null;
  if (transferPackageId) {
    linkedPkg = (db.v18TransferPackages || []).find((p: any) => p.id === transferPackageId);
    if (!linkedPkg) return res.status(404).json({ error: 'Linked V18 transfer package not found.' });
    if (!linkedPkg.consents?.guardianOrStudentAcademicConsent) {
      return res.status(400).json({ error: 'Cross-border transfer requires guardian/learner consent first.', code: 'CONSENT_REQUIRED' });
    }
    if (linkedPkg.packageSignature) {
      const canonicalPayload = {
        id: linkedPkg.id,
        transferCode: linkedPkg.transferCode,
        studentId: linkedPkg.studentId,
        studentName: linkedPkg.studentName,
        sourceSchoolId: linkedPkg.sourceSchoolId,
        sourceSector: linkedPkg.sourceSector,
        destinationSchoolName: linkedPkg.destinationSchoolName,
        destinationSector: linkedPkg.destinationSector,
        consents: linkedPkg.consents,
        academicSnapshot: linkedPkg.academicSnapshot,
        sensitiveIncluded: linkedPkg.sensitiveIncluded,
      };
      const expectedHash = crypto.createHash('sha256').update(JSON.stringify(canonicalPayload)).digest('hex');
      const expectedSig = crypto.createHmac('sha256', JWT_SECRET).update(expectedHash).digest('hex');
      if (expectedHash !== linkedPkg.payloadHash || expectedSig !== linkedPkg.packageSignature) {
        return res.status(422).json({ error: 'Transfer package HMAC signature integrity verification failed.', code: 'PACKAGE_TAMPERED' });
      }
    }
  } else if (!guardianConsentConfirmed) {
    return res.status(400).json({ error: 'guardianConsentConfirmed is required for cross-border mobility.', code: 'CONSENT_REQUIRED' });
  }

  const srcCC = String(sourceCountry || 'UG').toUpperCase();
  const dstCC = String(destinationCountry || linkedPkg?.destinationCountryCode || 'KE').toUpperCase();
  const srcPack = (db.v19CountryPacks || []).find((p: any) => p.countryCode === srcCC);
  const dstPack = (db.v19CountryPacks || []).find((p: any) => p.countryCode === dstCC);

  const srcLang = srcPack?.defaultLanguageCode || 'en';
  const dstLang = dstPack?.defaultLanguageCode || 'en';
  const languageBridgeRequired = srcLang !== dstLang;

  const normalizedMappings = Array.isArray(subjectCreditMappings) && subjectCreditMappings.length
    ? subjectCreditMappings
    : [
        {
          sourceSubject: 'Mathematics',
          sourceGradeOrCredits: 'B / 4 Credits',
          targetSubject: 'Mathematics Core',
          targetCreditEquivalent: 4,
          equivalencyStatus: 'COMPARABLE_QUALIFICATION',
        },
        {
          sourceSubject: 'English / Communication',
          sourceGradeOrCredits: 'A / 3 Credits',
          targetSubject: 'Language & Communication',
          targetCreditEquivalent: 3,
          equivalencyStatus: 'EXACT_EQUIVALENCE',
        },
      ];

  const now = new Date().toISOString();
  const caseRecord = {
    id: `mob2-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    caseNumber: `XB-MOB-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
    transferPackageId: linkedPkg?.id || null,
    transferCode: linkedPkg?.transferCode || null,
    studentId: studentId || linkedPkg?.studentId || 'external-applicant',
    studentName: studentName || linkedPkg?.studentName || 'Cross-Border Applicant',
    sourceSchoolId: linkedPkg?.sourceSchoolId || schoolId,
    sourceCountry: srcCC,
    sourceLanguageCode: srcLang,
    sourceCurriculumId: sourceCurriculumId || srcPack?.availableCurricula?.[0]?.id || 'national',
    destinationSchoolId: destinationSchoolId || linkedPkg?.destinationSchoolId || null,
    destinationSchoolName: destinationSchoolName || linkedPkg?.destinationSchoolName || 'Receiving Institution',
    destinationCountry: dstCC,
    destinationLanguageCode: dstLang,
    destinationCurriculumId: destinationCurriculumId || dstPack?.availableCurricula?.[0]?.id || 'national',
    compatibilityCheck: {
      languageBridgeRequired,
      languageNote: languageBridgeRequired
        ? `Medium of instruction differs (${srcLang.toUpperCase()} -> ${dstLang.toUpperCase()}); bridging language support advised.`
        : `Compatible primary language (${srcLang.toUpperCase()}).`,
      curriculumAlignmentStatus: srcCC === dstCC ? 'DIRECT_NATIONAL_MATCH' : 'CROSS_BORDER_COMPETENCY_BRIDGE',
      duplicateCheckStatus: 'CLEAR_PENDING_RECEIVER_CONFIRMATION',
    },
    subjectCreditMappings: normalizedMappings,
    verifiedDocuments: Array.isArray(verifiedDocuments)
      ? verifiedDocuments
      : [{ docType: 'Academic Transcript', status: 'SUBMITTED_FOR_VERIFICATION' }],
    guardianConsentVerified: true,
    sourceRecordPreservedIntact: true,
    status: 'READY_FOR_RECEIVING_REVIEW',
    createdBy: req.user?.fullName || req.user?.username || 'Mobility Officer',
    createdAt: now,
    updatedAt: now,
  };

  db.v19InternationalMobilityCases = db.v19InternationalMobilityCases || [];
  db.v19InternationalMobilityCases.unshift(caseRecord);
  writeServerDB(db);
  res.status(201).json({ success: true, mobilityCase: caseRecord });
});

academicsMobilityV19Router.post('/mobility-v2/cases/:id/receive-approve', requirePermission('Student Mobility', 'Approve'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const idx = (db.v19InternationalMobilityCases || []).findIndex((c: any) => c.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'Cross-border mobility case not found.' });

  const item = db.v19InternationalMobilityCases[idx];
  if (item.destinationSchoolId && item.destinationSchoolId !== schoolId) {
    return res.status(403).json({ error: 'Only the designated receiving institution can approve intake.' });
  }

  // Duplicate check in receiving tenant admissions & students
  const duplicateStudent = (db.students || []).some(
    (s: any) =>
      belongsToTenant(s.schoolId, schoolId) &&
      String(s.fullName || '').trim().toLowerCase() === String(item.studentName || '').trim().toLowerCase()
  );

  const now = new Date().toISOString();
  item.status = 'APPROVED_FOR_CROSS_BORDER_ADMISSION';
  item.receivingApprovedBy = req.user?.fullName || req.user?.username || 'Receiving Admissions Officer';
  item.receivingApprovedAt = now;
  item.duplicateWarning = duplicateStudent;
  item.updatedAt = now;

  db.admissions = db.admissions || [];
  const alreadyAdm = db.admissions.some((a: any) => a.mobilityCaseNumber === item.caseNumber && a.schoolId === schoolId);
  if (!alreadyAdm) {
    db.admissions.unshift({
      id: `adm-xb-${Date.now()}`,
      schoolId,
      applicantName: item.studentName,
      mobilityCaseNumber: item.caseNumber,
      sourceCountry: item.sourceCountry,
      destinationCountry: item.destinationCountry,
      subjectCreditMappingsCount: item.subjectCreditMappings?.length || 0,
      status: 'Cross-Border Transfer Approved',
      createdAt: now,
    });
  }

  writeServerDB(db);
  res.json({ success: true, mobilityCase: item, sourceRecordPreservedIntact: true, duplicateWarning: duplicateStudent });
});

attachV310PgDomainEndpoints(academicsMobilityV19Router, {
  domain: 'academics-mobility-v19',
  table: 'ss_v306_academic_extensions',
  defaultRecordType: 'QUALIFICATION_MAPPING',
  basePath: '/pg/academics-mobility-v19/records',
});

export default academicsMobilityV19Router;
