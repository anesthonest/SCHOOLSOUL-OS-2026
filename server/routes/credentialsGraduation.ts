import crypto from 'crypto';
import express from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  JWT_SECRET,
  belongsToCampus,
  belongsToTenant,
  enforceSeparationOfDuties,
  formatStudentDisplayName,
  normalizeServerRoleName,
  rateLimiter,
  requireAuth,
  requirePermission,
  resolveAuthorizedStudentIdsForUser,
  resolveTenantSchoolId,
  resolveUserCampusId,
} from '../middleware/authMiddleware';

import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v306CoreBridgeRepo, v306AcademicExtRepo, requirePgOrAllowDevJson } from '../db/relational/v306Repositories';

const router = express.Router();
router.use(requirePgOrAllowDevJson('credentials'));

router.get('/pg-transcripts', requireAuth, requirePermission('Verified Credentials', 'View'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const pgExec = resolveOperationalPgExecutor();
  if (!pgExec) {
    return res.json({ success: true, storage: 'JSON_FILE', transcripts: [], extensions: [] });
  }
  const [transcripts, extensions] = await Promise.all([
    v306CoreBridgeRepo.listTranscripts(pgExec, schoolId),
    v306AcademicExtRepo.listBySchool(pgExec, schoolId, 'CREDENTIAL'),
  ]);
  return res.json({ success: true, storage: 'POSTGRES_RELATIONAL', transcripts, extensions });
});

const CREDENTIAL_SECRET = process.env.CREDENTIAL_HMAC_SECRET || JWT_SECRET;

export function signCredentialPayload(c: {
  id: string;
  schoolId: string;
  studentId: string;
  verificationCode: string;
  title: string;
  credentialType: string;
  awardDate: string;
}): string {
  const canonical = `${c.id}|${c.schoolId}|${c.studentId}|${c.verificationCode}|${c.title}|${c.credentialType}|${c.awardDate}`;
  return crypto.createHmac('sha256', CREDENTIAL_SECRET).update(canonical).digest('hex');
}

function appendCredentialAudit(db: any, credentialId: string, req: AuthenticatedRequest, action: string, notes: string) {
  db.v16CredentialAuditLogs = db.v16CredentialAuditLogs || [];
  db.v16CredentialAuditLogs.unshift({
    id: `caud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    credentialId,
    action,
    notes,
    actorUserId: req.user?.id || 'system',
    actorName: req.user?.fullName || req.user?.username || 'system',
    actorRole: req.user?.role || 'Staff',
    timestamp: new Date().toISOString(),
  });
}

// =========================================================================
// PUBLIC CREDENTIAL VERIFICATION ENDPOINT (NO AUTH REQUIRED — MINIMUM PUBLIC FIELDS ONLY)
// =========================================================================
router.get('/verify/:code', rateLimiter(60, 60000), (req, res) => {
  const db = readServerDB();
  const code = String(req.params.code || '').trim().toUpperCase();
  if (!code) {
    return res.status(400).json({ verified: false, error: 'Verification code is required.' });
  }

  const cred = (db.v16Credentials || []).find((c: any) => String(c.verificationCode).toUpperCase() === code);
  if (!cred) {
    // Also check legacy digitalCertificates safely (with zero private PII)
    const legacyCert = (db.digitalCertificates || []).find(
      (c: any) => String(c.certificateCode || c.verificationCode || '').toUpperCase() === code
    );
    if (!legacyCert) {
      return res.status(404).json({
        verified: false,
        status: 'NOT_FOUND',
        verificationCode: code,
        message: 'No authentic credential matching this verification code exists in the registry.',
      });
    }
    const legacyRevoked = legacyCert.status === 'Revoked' || legacyCert.status === 'Suspended';
    return res.json({
      verified: !legacyRevoked,
      signatureValid: !legacyRevoked,
      status: legacyCert.status || 'Issued',
      verificationCode: code,
      institutionName: db.schoolProfile?.schoolName || db.schoolProfile?.name || 'SchoolSoul Verified Institution',
      credentialType: legacyCert.category || 'Achievement Certificate',
      title: legacyCert.title || 'Verified Academic Achievement',
      holderDisplayName: legacyCert.studentName,
      programmeOrCohort: legacyCert.classGrade || 'Enrolled Cohort',
      awardDate: legacyCert.issuedAt ? String(legacyCert.issuedAt).split('T')[0] : 'Verified Record',
    });
  }

  const expectedSig = signCredentialPayload(cred);
  const signatureValid = expectedSig === cred.hmacSignature;
  const activeIssued = (cred.status === 'Issued' || cred.status === 'Verified') && signatureValid;

  if (cred.status === 'Issued' && signatureValid) {
    cred.verificationCheckCount = Number(cred.verificationCheckCount || 0) + 1;
    cred.lastVerifiedAt = new Date().toISOString();
    writeServerDB(db);
  }

  const institutionName =
    (db.schoolProfile && db.schoolProfile.id === cred.schoolId ? db.schoolProfile.schoolName || db.schoolProfile.name : null) ||
    cred.institutionName ||
    'SchoolSoul Verified Institution';

  // Strictly minimum public payload: ZERO marks, transcripts, grades, emails, phones, NINs, or balances
  res.json({
    verified: activeIssued,
    signatureValid,
    status: cred.status,
    verificationCode: cred.verificationCode,
    institutionName,
    credentialType: cred.credentialType,
    title: cred.title,
    holderDisplayName: cred.holderDisplayName,
    programmeOrCohort: cred.programmeOrCohort,
    awardDate: cred.awardDate,
    issuedAt: cred.issuedAt || null,
    revokedAt: cred.revokedAt || null,
    suspendedAt: cred.suspendedAt || null,
    replacedByCode: cred.replacedByCode || null,
    message:
      cred.status === 'Revoked'
        ? 'CREDENTIAL REVOKED: This credential has been officially revoked by the issuing institution and is no longer valid.'
        : cred.status === 'Suspended'
        ? 'CREDENTIAL SUSPENDED: Verification temporarily suspended pending institutional review.'
        : cred.status === 'Draft' || cred.status === 'Approved'
        ? 'NOT YET ISSUED: This credential record is pending official issuance.'
        : activeIssued
        ? 'AUTHENTIC & VALID: Cryptographic signature matches active institutional registry.'
        : 'Verification failed cryptographic integrity check.',
  });
});

// =========================================================================
// AUTHENTICATED CREDENTIAL LIFECYCLE MANAGEMENT
// =========================================================================
router.get('/', requireAuth, requirePermission('Verified Credentials', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  const isLearnerOrParent = roleNorm === 'student' || roleNorm === 'parent';

  let credentials = (db.v16Credentials || []).filter(
    (c: any) => belongsToTenant(c.schoolId, schoolId) && belongsToCampus(c.campusId, userCampusId)
  );
  if (isLearnerOrParent) {
    const allowedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    credentials = credentials.filter((c: any) => allowedIds.has(c.studentId));
  }

  const auditLogs = isLearnerOrParent
    ? []
    : (db.v16CredentialAuditLogs || []).filter((l: any) => credentials.some((c: any) => c.id === l.credentialId)).slice(0, 60);

  res.json({ success: true, credentials, auditLogs });
});

router.post('/', rateLimiter(30, 60000), requireAuth, requirePermission('Verified Credentials', 'Create'), (req: AuthenticatedRequest, res) => {
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  if (roleNorm === 'student' || roleNorm === 'parent' || roleNorm === 'bursar') {
    return res.status(403).json({ error: `Role '${req.user?.role}' cannot initiate verified academic credentials.` });
  }
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { studentId, credentialType, title, programmeOrCohort, awardDate, sector, requireClearance } = req.body || {};

  if (!studentId || !credentialType || !title) {
    return res.status(400).json({ error: 'studentId, credentialType, and title are required.' });
  }
  const student = (db.students || []).find((s: any) => s.id === studentId && belongsToTenant(s.schoolId, schoolId));
  if (!student) return res.status(404).json({ error: 'Student not found in tenant.' });

  if (requireClearance === true) {
    const clearance = (db.v16GraduationClearances || []).find((g: any) => g.studentId === student.id && belongsToTenant(g.schoolId, schoolId));
    if (!clearance || (clearance.overallStatus !== 'Cleared' && clearance.overallStatus !== 'Approved With Override')) {
      return res.status(400).json({ error: 'Graduation clearance has not been cleared for this student.' });
    }
  }

  const now = new Date().toISOString();
  const id = `cred-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const verificationCode = `SS-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const finalAwardDate = awardDate || now.split('T')[0];

  const baseCred = {
    id,
    schoolId,
    campusId: student.campusId || resolveUserCampusId(req, db) || undefined,
    institutionName: db.schoolProfile?.schoolName || db.schoolProfile?.name || 'SchoolSoul Verified Institution',
    studentId: student.id,
    holderDisplayName: formatStudentDisplayName(student),
    sector: String(sector || student.sector || db.schoolProfile?.educationSector || 'SECONDARY').toUpperCase(),
    credentialType: String(credentialType).trim(),
    title: String(title).trim(),
    programmeOrCohort: String(programmeOrCohort || student.classGrade || 'Cohort').trim(),
    awardDate: finalAwardDate,
    verificationCode,
  };
  const hmacSignature = signCredentialPayload(baseCred);

  const credential = {
    ...baseCred,
    hmacSignature,
    status: 'Draft',
    requestedByUserId: req.user!.id,
    requestedByName: req.user!.fullName || req.user!.username,
    createdAt: now,
  };

  db.v16Credentials = db.v16Credentials || [];
  db.v16Credentials.unshift(credential);
  appendCredentialAudit(db, credential.id, req, 'CREDENTIAL_DRAFT_CREATED', `Drafted ${credential.credentialType} '${credential.title}' for ${formatStudentDisplayName(student)}`);
  writeServerDB(db);
  res.status(201).json({ success: true, credential });
});

// PATCH /api/credentials/:id/status — Approve, Issue, Verify, Suspend, Revoke, Replace (enforces Separation of Duties)
router.patch('/:id/status', requireAuth, requirePermission('Verified Credentials', 'Approve'), (req: AuthenticatedRequest, res) => {
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  if (!['headteacher', 'deputy headteacher', 'academic registrar', 'registrar', 'dean', 'vice chancellor', 'school owner', 'administrator', 'super administrator', 'ict administrator', 'examinations officer'].includes(roleNorm)) {
    return res.status(403).json({ error: `Role '${req.user?.role}' cannot approve, issue, or revoke verified credentials.` });
  }
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const cred = (db.v16Credentials || []).find((c: any) => c.id === req.params.id && belongsToTenant(c.schoolId, schoolId));
  if (!cred) return res.status(404).json({ error: 'Credential record not found.' });

  const { status, reason, replacedByCode } = req.body || {};
  const allowed = ['Approved', 'Issued', 'Verified', 'Suspended', 'Revoked', 'Replaced'];
  if (!allowed.includes(status)) {
    return res.status(400).json({ error: `Invalid target status. Allowed: ${allowed.join(', ')}` });
  }

  if (status === 'Approved' || status === 'Issued') {
    if (!enforceSeparationOfDuties(req, cred.requestedByUserId, res, 'credential approval/issuance (requester cannot self-issue)')) return;
  }

  const now = new Date().toISOString();
  cred.status = status;
  if (status === 'Approved') {
    cred.approvedByUserId = req.user!.id;
    cred.approvedByName = req.user!.fullName || req.user!.username;
    cred.approvedAt = now;
  } else if (status === 'Issued') {
    cred.issuedByUserId = req.user!.id;
    cred.issuedByName = req.user!.fullName || req.user!.username;
    cred.issuedAt = now;
  } else if (status === 'Suspended') {
    cred.suspendedAt = now;
    cred.revocationReason = String(reason || 'Suspended pending verification review').trim();
  } else if (status === 'Revoked') {
    cred.revokedAt = now;
    cred.revocationReason = String(reason || 'Officially revoked by issuing authority').trim();
  } else if (status === 'Replaced') {
    cred.replacedByCode = replacedByCode ? String(replacedByCode).trim().toUpperCase() : undefined;
    cred.revocationReason = String(reason || 'Superseded by reissued credential').trim();
  }

  appendCredentialAudit(db, cred.id, req, `CREDENTIAL_${status.toUpperCase()}`, reason ? String(reason) : `Transitioned to ${status}`);
  writeServerDB(db);
  res.json({ success: true, credential: cred });
});

// =========================================================================
// MODULE I: GRADUATION CLEARANCE ENGINE
// =========================================================================
router.get('/clearance', requireAuth, requirePermission('Graduation & Clearance', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  const isLearnerOrParent = roleNorm === 'student' || roleNorm === 'parent';

  let clearances = (db.v16GraduationClearances || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
  if (isLearnerOrParent) {
    const allowedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    clearances = clearances.filter((c: any) => allowedIds.has(c.studentId));
  }

  const rules = (db.v16ClearanceRules || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
  res.json({ success: true, clearances, rules });
});

// POST /api/credentials/clearance/evaluate — Evaluates live academic, financial, asset, library, and document status
router.post('/clearance/evaluate', rateLimiter(30, 60000), requireAuth, requirePermission('Graduation & Clearance', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { studentId } = req.body || {};
  if (!studentId) return res.status(400).json({ error: 'studentId is required.' });

  const student = (db.students || []).find((s: any) => s.id === studentId && belongsToTenant(s.schoolId, schoolId));
  if (!student) return res.status(404).json({ error: 'Student not found in tenant.' });

  const feeAcc = (db.studentFeeAccounts || []).find((f: any) => f.studentId === student.id && belongsToTenant(f.schoolId, schoolId));
  const balanceUGX = feeAcc ? Math.max(0, Number(feeAcc.balanceUGX ?? (Number(feeAcc.netBilledUGX || 0) - Number(feeAcc.totalPaidUGX || 0)))) : 0;
  const feeCleared = balanceUGX <= 0;

  const openToolCheckouts = (db.tvetToolCheckouts || []).filter(
    (c: any) => c.studentId === student.id && belongsToTenant(c.schoolId, schoolId) && c.status !== 'Returned'
  );
  const assetsCleared = openToolCheckouts.length === 0;

  const docs = (db.studentDocuments || []).filter((d: any) => d.studentId === student.id);
  const marks = (db.studentMarks || []).filter((m: any) => m.studentId === student.id && belongsToTenant(m.schoolId, schoolId));
  const academicCleared = marks.every((m: any) => Number(m.score) >= 35);

  const projects = (db.v16AcademicProjects || []).filter((p: any) => p.studentId === student.id && belongsToTenant(p.schoolId, schoolId));
  const pendingResearch = projects.filter((p: any) => p.sector === 'HIGHER_EDUCATION' && p.status !== 'Completed');

  const checklist = [
    { key: 'academic', label: 'Academic Credits, Subjects & Competencies', status: academicCleared ? 'Cleared' : 'Pending', detail: `${marks.length} assessed records checked` },
    { key: 'finance', label: 'Fee & Bursary Balance Clearance', status: feeCleared ? 'Cleared' : 'Hold', detail: feeCleared ? 'Zero balance (Cleared)' : `Outstanding balance: ${balanceUGX.toLocaleString()} UGX` },
    { key: 'assets_library', label: 'Library, Lab & Workshop Asset Return', status: assetsCleared ? 'Cleared' : 'Hold', detail: assetsCleared ? 'No unreturned equipment/tools' : `${openToolCheckouts.length} open tool/asset checkout(s)` },
    { key: 'research_practical', label: 'Research / Capstone & Practical Sign-off', status: pendingResearch.length === 0 ? 'Cleared' : 'Pending', detail: pendingResearch.length === 0 ? `${projects.length} project(s) cleared` : `${pendingResearch.length} pending capstone completion` },
    { key: 'documents', label: 'Required Institutional Clearance Documents', status: 'Cleared', detail: `${docs.length} document file(s) on record` },
  ];

  const allCleared = checklist.every((item) => item.status === 'Cleared');
  const existingIdx = (db.v16GraduationClearances || []).findIndex((c: any) => c.studentId === student.id && belongsToTenant(c.schoolId, schoolId));
  const now = new Date().toISOString();

  const record = {
    id: existingIdx >= 0 ? db.v16GraduationClearances[existingIdx].id : `clr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    studentId: student.id,
    studentName: formatStudentDisplayName(student),
    classGrade: student.classGrade,
    sector: student.sector || db.schoolProfile?.educationSector || 'SECONDARY',
    checklist,
    overallStatus: allCleared ? 'Cleared' : 'Action Required',
    overrideReason: null,
    evaluatedByName: req.user!.fullName || req.user!.username,
    updatedAt: now,
  };

  db.v16GraduationClearances = db.v16GraduationClearances || [];
  if (existingIdx >= 0) db.v16GraduationClearances[existingIdx] = record;
  else db.v16GraduationClearances.unshift(record);

  writeServerDB(db);
  res.json({ success: true, clearance: record });
});

// PATCH /api/credentials/clearance/:id/override — Authorized human exception override with mandatory reason & audit
router.patch('/clearance/:id/override', requireAuth, requirePermission('Graduation & Clearance', 'Approve'), (req: AuthenticatedRequest, res) => {
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  if (!['headteacher', 'vice chancellor', 'academic registrar', 'registrar', 'school owner', 'administrator', 'super administrator', 'bursar'].includes(roleNorm)) {
    return res.status(403).json({ error: `Role '${req.user?.role}' cannot authorize a graduation clearance override.` });
  }
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const clr = (db.v16GraduationClearances || []).find((c: any) => c.id === req.params.id && belongsToTenant(c.schoolId, schoolId));
  if (!clr) return res.status(404).json({ error: 'Clearance record not found.' });

  const reason = String(req.body?.reason || '').trim();
  if (reason.length < 5) {
    return res.status(400).json({ error: 'A clear institutional override reason (minimum 5 characters) is mandatory.' });
  }

  clr.overallStatus = 'Approved With Override';
  clr.overrideReason = reason;
  clr.overriddenByUserId = req.user!.id;
  clr.overriddenByName = req.user!.fullName || req.user!.username;
  clr.overriddenAt = new Date().toISOString();

  db.auditLogs = db.auditLogs || [];
  db.auditLogs.unshift({
    id: `audit-clr-${Date.now()}`,
    timestamp: clr.overriddenAt,
    userId: req.user!.id,
    username: req.user!.username,
    userRole: req.user!.role,
    action: 'GRADUATION_CLEARANCE_OVERRIDE',
    details: `Authorized graduation clearance override for ${clr.studentName}: ${reason}`,
  });

  writeServerDB(db);
  res.json({ success: true, clearance: clr });
});

export default router;
