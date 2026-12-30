import { Router } from 'express';
import { attachV310PgDomainEndpoints } from '../db/relational/v310RouteMigrationHelper';
import crypto from 'crypto';
import { readServerDB, writeServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  belongsToTenant,
  JWT_SECRET,
  requireAuth,
  requirePermission,
  resolveAuthoritativeInstitution,
  resolveAuthoritativeSector,
  resolveTenantSchoolId,
} from '../middleware/authMiddleware';

const router = Router();
router.use(requireAuth);

function computeTransferSignature(pkg: any): { payloadHash: string; packageSignature: string } {
  const canonicalPayload = {
    id: pkg.id,
    transferCode: pkg.transferCode,
    studentId: pkg.studentId,
    studentName: pkg.studentName,
    sourceSchoolId: pkg.sourceSchoolId,
    sourceSector: pkg.sourceSector,
    destinationSchoolName: pkg.destinationSchoolName,
    destinationSector: pkg.destinationSector,
    consents: pkg.consents,
    academicSnapshot: pkg.academicSnapshot,
    sensitiveIncluded: pkg.sensitiveIncluded,
  };
  const payloadHash = crypto.createHash('sha256').update(JSON.stringify(canonicalPayload)).digest('hex');
  const packageSignature = crypto.createHmac('sha256', JWT_SECRET).update(payloadHash).digest('hex');
  return { payloadHash, packageSignature };
}

function evaluateSectorCompatibility(sourceSector: string, destinationSector: string, sourceClass: string) {
  if (sourceSector === destinationSector) {
    return {
      status: 'SAME_SECTOR_COMPATIBLE' as const,
      recommendedPlacement: sourceClass || 'Direct Equivalent Cohort',
      notes: `Same-sector mobility (${sourceSector} -> ${destinationSector}). Academic grading scale and progression criteria align directly.`,
    };
  }
  if (sourceSector === 'PRIMARY' && destinationSector === 'SECONDARY') {
    return {
      status: 'CROSS_SECTOR_REQUIRES_BRIDGING' as const,
      recommendedPlacement: 'Senior 1 / Entry Bridging Assessment',
      notes: 'Transitioning from PRIMARY to SECONDARY requires verified PLE / primary completion credentials and placement review.',
    };
  }
  if (sourceSector === 'SECONDARY' && destinationSector === 'HIGHER_EDUCATION') {
    return {
      status: 'CROSS_SECTOR_REQUIRES_BRIDGING' as const,
      recommendedPlacement: 'Certificate / Diploma / Year 1 Entry Review',
      notes: 'Transitioning from SECONDARY to HIGHER_EDUCATION / TVET requires O-Level / A-Level or equivalent entry qualification verification.',
    };
  }
  return {
    status: 'INCOMPATIBLE_WITHOUT_ASSESSMENT' as const,
    recommendedPlacement: 'Requires Academic Registrar Diagnostic Assessment',
    notes: `Non-standard cross-sector transfer (${sourceSector} -> ${destinationSector}). Equivalent grade/level mapping cannot be auto-assumed without formal assessment.`,
  };
}

// GET /api/mobility/transfers — List transfer packages sent from or destined for the active institution
router.get('/transfers', requirePermission('Student Mobility', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const transfers = (db.v18TransferPackages || []).filter(
    (t: any) => t.sourceSchoolId === schoolId || t.destinationSchoolId === schoolId
  );
  const students = (db.students || [])
    .filter((s: any) => !s.schoolId || s.schoolId === schoolId)
    .slice(0, 100)
    .map((s: any) => ({
      id: s.id,
      studentId: s.studentId || s.admissionNumber || s.id,
      fullName: s.fullName || `${s.firstName || ''} ${s.lastName || ''}`.trim() || s.name || s.id,
      currentClass: s.currentClass || s.classGrade || s.class || 'Learner',
    }));

  res.json({
    success: true,
    transfers,
    eligibleStudents: students,
    partnerInstitutions: (db.v17Institutions || []).map((i: any) => ({
      id: i.id,
      schoolName: i.schoolName,
      operatingSector: i.operatingSector,
      countryCode: i.countryCode,
    })),
  });
});

// STEP 1: POST /api/mobility/transfers — Create draft transfer package & evaluate cross-sector compatibility (does NOT mutate source student)
router.post('/transfers', requirePermission('Student Mobility', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const sourceInst = resolveAuthoritativeInstitution(db, schoolId);
  const sourceSector = resolveAuthoritativeSector(db, schoolId);

  const { studentId, destinationSchoolId, destinationSchoolName, destinationSector, destinationCountryCode } = req.body || {};
  if (!studentId || !destinationSchoolName) {
    return res.status(400).json({ error: 'studentId and destinationSchoolName are required.' });
  }

  const student = (db.students || []).find(
    (s: any) => (s.id === studentId || s.studentId === studentId) && (!s.schoolId || belongsToTenant(s.schoolId, schoolId))
  );
  if (!student) {
    return res.status(404).json({ error: 'Source student record not found in your institution.' });
  }

  const destInst = destinationSchoolId ? (db.v17Institutions || []).find((i: any) => i.id === destinationSchoolId) : null;
  const resolvedDestSector = destInst?.operatingSector || destinationSector || sourceSector;
  const sourceClass = student.currentClass || student.classGrade || student.class || 'Unspecified Level';

  const marks = (db.studentMarks || []).filter((m: any) => m.studentId === student.id && (!m.schoolId || m.schoolId === schoolId));
  const attendance = (db.studentAttendance || []).filter((a: any) => a.studentId === student.id && (!a.schoolId || a.schoolId === schoolId));
  const presentCount = attendance.filter((a: any) => a.status === 'Present' || a.status === 'PRESENT').length;
  const attendanceRatePercent = attendance.length > 0 ? Number(((presentCount / attendance.length) * 100).toFixed(1)) : null;
  const credsCount = (db.v16Credentials || []).filter((c: any) => c.studentId === student.id && c.schoolId === schoolId).length;

  const compatibilityEvaluation = evaluateSectorCompatibility(sourceSector, resolvedDestSector, sourceClass);
  const now = new Date().toISOString();

  const pkg = {
    id: `trpkg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    transferCode: `SS-MOB-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`,
    currentStep: 1,
    studentId: student.id,
    studentName: student.fullName || `${student.firstName || ''} ${student.lastName || ''}`.trim() || student.id,
    sourceSchoolId: schoolId,
    sourceSchoolName: sourceInst?.schoolName || db.schoolProfile?.schoolName || 'Sending Institution',
    sourceSector,
    sourceClassOrLevel: sourceClass,
    destinationSchoolId: destInst?.id || destinationSchoolId || undefined,
    destinationSchoolName: destInst?.schoolName || String(destinationSchoolName).trim(),
    destinationSector: resolvedDestSector,
    destinationCountryCode: destInst?.countryCode || destinationCountryCode || 'UG',
    consents: {
      guardianOrStudentAcademicConsent: false,
      financeBalanceConsent: false,
      medicalRecordsConsent: false,
      safeguardingConsent: false,
    },
    academicSnapshot: {
      attendanceRatePercent,
      subjectsSummary: marks.slice(0, 10).map((m: any) => ({
        name: m.subjectName || m.subjectCode || 'Subject',
        scoreOrGrade: String(m.grade || m.score || m.totalScore || 'Recorded'),
      })),
      credentialsCount: credsCount,
      sourceRecordImmutable: true,
    },
    sensitiveIncluded: {
      feeBalanceUGX: undefined as number | undefined,
      medicalNotesIncluded: false,
      safeguardingSummaryIncluded: false,
    },
    compatibilityEvaluation,
    status: 'DRAFT',
    createdAt: now,
    updatedAt: now,
  };

  db.v18TransferPackages = db.v18TransferPackages || [];
  db.v18TransferPackages.unshift(pkg);
  writeServerDB(db);
  res.status(201).json({ success: true, transferPackage: pkg });
});

// STEPS 2-3: POST /api/mobility/transfers/:id/consent — Record Guardian/Student academic consent AND separate sensitive finance/medical/safeguarding consent
router.post('/transfers/:id/consent', requirePermission('Student Mobility', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const pkg = (db.v18TransferPackages || []).find((t: any) => t.id === req.params.id && t.sourceSchoolId === schoolId);
  if (!pkg) return res.status(404).json({ error: 'Transfer package not found in sending institution.' });

  const {
    guardianOrStudentAcademicConsent,
    consentActorName,
    financeBalanceConsent,
    medicalRecordsConsent,
    safeguardingConsent,
  } = req.body || {};

  if (!guardianOrStudentAcademicConsent) {
    return res.status(400).json({ error: 'Explicit guardian or adult learner academic consent is required before proceeding.' });
  }

  const now = new Date().toISOString();
  pkg.consents = {
    guardianOrStudentAcademicConsent: true,
    consentActorName: String(consentActorName || req.user?.fullName || 'Parent / Guardian').trim(),
    consentRecordedAt: now,
    financeBalanceConsent: Boolean(financeBalanceConsent),
    medicalRecordsConsent: Boolean(medicalRecordsConsent),
    safeguardingConsent: Boolean(safeguardingConsent),
  };

  // Sensitive records are ONLY attached when separately consented
  if (pkg.consents.financeBalanceConsent) {
    const acct = (db.studentFeeAccounts || []).find((f: any) => f.studentId === pkg.studentId);
    pkg.sensitiveIncluded.feeBalanceUGX = acct ? Number(acct.balance || 0) : 0;
  } else {
    pkg.sensitiveIncluded.feeBalanceUGX = undefined;
  }
  pkg.sensitiveIncluded.medicalNotesIncluded = pkg.consents.medicalRecordsConsent;
  pkg.sensitiveIncluded.safeguardingSummaryIncluded = pkg.consents.safeguardingConsent;

  pkg.currentStep = 3;
  pkg.status = 'SENSITIVE_CONSENT_REVIEWED';
  pkg.updatedAt = now;

  writeServerDB(db);
  res.json({ success: true, transferPackage: pkg });
});

// STEPS 4-6: POST /api/mobility/transfers/:id/release-and-sign — Executive approval + HMAC-SHA256 package signing & transmission
router.post('/transfers/:id/release-and-sign', requirePermission('Student Mobility', 'Approve'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const pkg = (db.v18TransferPackages || []).find((t: any) => t.id === req.params.id && t.sourceSchoolId === schoolId);
  if (!pkg) return res.status(404).json({ error: 'Transfer package not found.' });

  if (!pkg.consents?.guardianOrStudentAcademicConsent) {
    return res.status(400).json({
      error: 'Consent Gate Blocked: Guardian or adult student academic consent MUST be recorded prior to executive release.',
      code: 'CONSENT_REQUIRED',
    });
  }

  const now = new Date().toISOString();
  pkg.executiveRelease = {
    releasedByUserId: req.user?.id || 'exec',
    releasedByName: req.user?.fullName || req.user?.username || 'Headteacher / Registrar',
    releasedAt: now,
  };

  const { payloadHash, packageSignature } = computeTransferSignature(pkg);
  pkg.payloadHash = payloadHash;
  pkg.packageSignature = packageSignature;
  pkg.tamperVerified = true;
  pkg.currentStep = 6;
  pkg.status = 'TRANSMITTED';
  pkg.updatedAt = now;

  writeServerDB(db);
  res.json({ success: true, transferPackage: pkg });
});

// POST /api/mobility/transfers/:id/verify-package — Cryptographic HMAC signature verification & tamper check
router.post('/transfers/:id/verify-package', requirePermission('Student Mobility', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const pkg = (db.v18TransferPackages || []).find((t: any) => t.id === req.params.id);
  if (!pkg) return res.status(404).json({ error: 'Transfer package not found.' });
  if (!pkg.packageSignature || !pkg.payloadHash) {
    return res.status(400).json({ valid: false, error: 'Package has not been signed by sending institution yet.' });
  }

  const recomputed = computeTransferSignature(pkg);
  const valid = recomputed.payloadHash === pkg.payloadHash && recomputed.packageSignature === pkg.packageSignature;
  pkg.tamperVerified = valid;
  writeServerDB(db);

  res.json({
    success: true,
    valid,
    tamperDetected: !valid,
    transferCode: pkg.transferCode,
    payloadHash: pkg.payloadHash,
    recomputedHash: recomputed.payloadHash,
  });
});

// STEPS 7-11: POST /api/mobility/transfers/:id/receive-action — Duplicate check -> Mapping Preview -> Accept Enrollment (never mutating source records!)
router.post('/transfers/:id/receive-action', requirePermission('Student Mobility', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const pkg = (db.v18TransferPackages || []).find((t: any) => t.id === req.params.id);
  if (!pkg) return res.status(404).json({ error: 'Transfer package not found.' });

  // Verify receiver authority when package specifies a destinationSchoolId
  if (pkg.destinationSchoolId && pkg.destinationSchoolId !== schoolId) {
    return res.status(403).json({ error: 'Only the designated receiving institution may execute receiving actions.' });
  }

  if (!pkg.packageSignature) {
    return res.status(400).json({ error: 'Receiving Blocked: Package must be signed and transmitted by the sending school first.' });
  }

  const recomputed = computeTransferSignature(pkg);
  if (recomputed.payloadHash !== pkg.payloadHash || recomputed.packageSignature !== pkg.packageSignature) {
    return res.status(422).json({ error: 'Tamper Alert: Transfer package cryptographic signature verification failed.', code: 'PACKAGE_TAMPERED' });
  }

  const { action } = req.body || {};
  const now = new Date().toISOString();

  if (action === 'CHECK_DUPLICATES_AND_PREVIEW') {
    const potentialMatches = (db.students || []).filter(
      (s: any) =>
        belongsToTenant(s.schoolId, schoolId) &&
        String(s.fullName || `${s.firstName || ''} ${s.lastName || ''}`.trim()).trim().toLowerCase() ===
          pkg.studentName.trim().toLowerCase()
    );
    pkg.duplicateCheckResult = {
      checkedAt: now,
      potentialMatchesCount: potentialMatches.length,
      matchedStudentIds: potentialMatches.map((m: any) => m.id),
    };
    pkg.fieldMappingPreview = [
      { sourceField: 'sourceClassOrLevel', targetField: 'recommendedPlacement', sampleValue: `${pkg.sourceClassOrLevel} -> ${pkg.compatibilityEvaluation.recommendedPlacement}` },
      { sourceField: 'attendanceRatePercent', targetField: 'admissions.priorAttendance', sampleValue: `${pkg.academicSnapshot.attendanceRatePercent}%` },
      { sourceField: 'feeBalanceUGX', targetField: 'admissions.clearanceFinanceCheck', sampleValue: pkg.consents.financeBalanceConsent ? `UGX ${pkg.sensitiveIncluded.feeBalanceUGX}` : 'WITHHELD (No Separate Finance Consent)' },
    ];
    pkg.currentStep = 9;
    pkg.status = 'MAPPING_PREVIEWED';
    pkg.updatedAt = now;
    writeServerDB(db);
    return res.json({ success: true, transferPackage: pkg });
  }

  if (action === 'ACCEPT_AND_ENROLL') {
    pkg.currentStep = 11;
    pkg.status = 'ACCEPTED_ENROLLED';
    pkg.acceptedByName = req.user?.fullName || req.user?.username || 'Receiving Admissions Officer';
    pkg.acceptedAt = now;
    pkg.updatedAt = now;

    // Create an admissions intake record at receiving school WITHOUT touching source student record
    db.admissions = db.admissions || [];
    const alreadyImported = db.admissions.some((a: any) => a.transferCode === pkg.transferCode && a.schoolId === schoolId);
    if (!alreadyImported) {
      db.admissions.unshift({
        id: `adm-mob-${Date.now()}`,
        schoolId,
        applicantName: pkg.studentName,
        transferCode: pkg.transferCode,
        sourceSchoolName: pkg.sourceSchoolName,
        sourceSector: pkg.sourceSector,
        recommendedPlacement: pkg.compatibilityEvaluation.recommendedPlacement,
        status: 'Transfer Accepted',
        createdAt: now,
      });
    }

    writeServerDB(db);
    return res.json({ success: true, transferPackage: pkg, sourceRecordPreservedIntact: true });
  }

  if (action === 'REJECT') {
    pkg.status = 'REJECTED';
    pkg.updatedAt = now;
    writeServerDB(db);
    return res.json({ success: true, transferPackage: pkg });
  }

  return res.status(400).json({ error: 'Action must be CHECK_DUPLICATES_AND_PREVIEW, ACCEPT_AND_ENROLL, or REJECT.' });
});

attachV310PgDomainEndpoints(router, {
  domain: 'mobility-v18',
  table: 'ss_v306_academic_extensions',
  defaultRecordType: 'STUDENT_TRANSFER',
});

export default router;
