/**
 * SchoolSoul OS — V30.6 Unified Practical School Operations Hub
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Mounted at /api/v306/ops — strictly authenticated, tenant- & sector-isolated,
 * PG-first via v306Repositories (with fail-closed guard when STORAGE_ENGINE=postgres).
 */

import { Router, type Response } from 'express';
import crypto from 'crypto';
import {
  requireAuth,
  requireRoles,
  resolveTenantSchoolId,
  belongsToTenant,
  normalizeServerRoleName,
  resolveAuthorizedStudentIdsForUser,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { mutateServerDB, readServerDB } from '../db/store';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import {
  v306AcademicExtRepo,
  v306GovernanceRepo,
  requirePgOrAllowDevJson,
  safeSector,
} from '../db/relational/v306Repositories';

const router = Router();
router.use(requireAuth);
router.use(requirePgOrAllowDevJson('v306-ops'));

const STAFF_EXPORT_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'Deputy Headteacher',
  'Director of Studies (DOS)',
  'Academic Registrar',
  'Bursar',
  'Accountant',
  'Teacher',
  'Lecturer',
  'ICT Administrator',
  'Super Administrator',
];

function csvCell(val: unknown): string {
  const s = String(val ?? '');
  // Neutralize CSV formula injection (=, +, -, @, tab, CR)
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

// ---------------------------------------------------------------------------
// 1. Draft Admissions Save, Resumption & Duplicate Detection
// ---------------------------------------------------------------------------
const inMemoryDrafts = new Map<string, any>();

router.post('/admissions/draft', async (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const sector = safeSector((db.schoolProfile as any)?.educationSector || (db.schoolProfile as any)?.operatingSector);
  const applicantName = String(req.body?.applicantName || '').trim();
  const dateOfBirth = String(req.body?.dateOfBirth || '').trim();
  const guardians = Array.isArray(req.body?.guardians) ? req.body.guardians : [];
  const emergencyContact = req.body?.emergencyContact || null;
  const documents = Array.isArray(req.body?.documents) ? req.body.documents : [];

  const requiredSteps: string[] = [];
  if (!applicantName) requiredSteps.push('applicantName');
  if (!dateOfBirth) requiredSteps.push('dateOfBirth');
  if (guardians.length === 0) requiredSteps.push('guardians');
  if (!emergencyContact || !emergencyContact.phone) requiredSteps.push('emergencyContact');

  // Duplicate detection against existing tenant students
  const duplicates = applicantName
    ? (db.students || []).filter(
        (s: any) =>
          belongsToTenant(s.schoolId, schoolId) &&
          String(s.fullName || '').trim().toLowerCase() === applicantName.toLowerCase() &&
          (!dateOfBirth || String(s.dateOfBirth || '') === dateOfBirth)
      )
    : [];

  const id = String(req.body?.id || `adraft-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`);
  const draft = {
    id,
    schoolId,
    sector,
    applicantName,
    dateOfBirth,
    appliedClassOrProgramme: String(req.body?.appliedClassOrProgramme || '').trim(),
    guardians,
    emergencyContact,
    documents,
    status: 'DRAFT',
    readyForFullRegistration: requiredSteps.length === 0 && duplicates.length === 0,
    missingRequiredSteps: requiredSteps,
    duplicateMatches: duplicates.map((d: any) => ({ id: d.id, admissionNumber: d.admissionNumber, fullName: d.fullName })),
    updatedBy: req.user?.id || 'system',
    updatedAt: new Date().toISOString(),
  };

  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    await v306AcademicExtRepo.upsert(pgExec, {
      id,
      schoolId,
      sector,
      recordType: 'ADMISSION_DRAFT',
      refCode: id,
      status: 'DRAFT',
      payload: draft,
      createdBy: req.user?.id,
    });
    return res.status(201).json({ success: true, storage: 'POSTGRES_RELATIONAL', draft });
  }

  inMemoryDrafts.set(`${schoolId}:${id}`, draft);
  return res.status(201).json({ success: true, storage: 'SESSION_DRAFT_STORE', draft });
});

router.get('/admissions/drafts', async (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    const rows = await v306AcademicExtRepo.listBySchool(pgExec, schoolId, 'ADMISSION_DRAFT');
    return res.json({
      success: true,
      storage: 'POSTGRES_RELATIONAL',
      drafts: rows.map((r: any) => ({ id: r.id, ...r.payload })),
    });
  }
  const drafts = Array.from(inMemoryDrafts.entries())
    .filter(([k]) => k.startsWith(`${schoolId}:`))
    .map(([, v]) => v);
  return res.json({ success: true, storage: 'SESSION_DRAFT_STORE', drafts });
});

// ---------------------------------------------------------------------------
// 2. Attendance Unmarked Learners Check & Duplicate-Safe Batch Submit
// ---------------------------------------------------------------------------
router.get('/attendance/unmarked', async (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const date = String(req.query.date || new Date().toISOString().slice(0, 10));
  const classGrade = String(req.query.classGrade || '').trim();

  const learners = (db.students || []).filter(
    (s: any) =>
      belongsToTenant(s.schoolId, schoolId) &&
      (!classGrade || String(s.classGrade || '').toLowerCase() === classGrade.toLowerCase())
  );
  const markedIds = new Set(
    (db.studentAttendance || [])
      .filter((a: any) => belongsToTenant(a.schoolId, schoolId) && String(a.date || '').slice(0, 10) === date)
      .map((a: any) => String(a.studentId))
  );
  const unmarked = learners
    .filter((s: any) => !markedIds.has(String(s.id)))
    .map((s: any) => ({ id: s.id, admissionNumber: s.admissionNumber, fullName: s.fullName, classGrade: s.classGrade }));

  res.json({
    success: true,
    date,
    classGrade: classGrade || 'ALL',
    totalLearners: learners.length,
    markedCount: learners.length - unmarked.length,
    unmarkedCount: unmarked.length,
    unmarkedLearners: unmarked,
  });
});

// ---------------------------------------------------------------------------
// 3. Multi-Guardian Linking & Strict Linked-Child Authorization
// ---------------------------------------------------------------------------
router.get('/guardians/by-student/:studentId', (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  const studentId = String(req.params.studentId);

  if (roleNorm === 'parent' || roleNorm === 'student') {
    const allowed = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    if (!allowed.has(studentId)) {
      return res.status(403).json({ success: false, error: 'Access denied to unlinked learner guardian records.' });
    }
  }

  const student = (db.students || []).find(
    (s: any) => belongsToTenant(s.schoolId, schoolId) && String(s.id) === studentId
  );
  if (!student) {
    return res.status(404).json({ success: false, error: 'Student not found in this institution.' });
  }
  const guardians = (db.guardians || []).filter(
    (g: any) =>
      belongsToTenant(g.schoolId, schoolId) &&
      (String(g.studentId || '') === studentId ||
        (Array.isArray(g.linkedStudentIds) && g.linkedStudentIds.includes(studentId)))
  );
  return res.json({ success: true, studentId, guardians });
});

// ---------------------------------------------------------------------------
// 4. Formula-Safe Filtered CSV Exports (Real Tenant Data Only)
// ---------------------------------------------------------------------------
router.get('/exports/:entity', requireRoles(...STAFF_EXPORT_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const entity = String(req.params.entity || '').toLowerCase();
  const classGrade = String(req.query.classGrade || '').trim().toLowerCase();
  const academicYear = String(req.query.academicYear || new Date().getFullYear());
  const term = String(req.query.term || 'Term 1');
  const schoolName = String(db.schoolProfile?.name || 'SchoolSoul Institution');

  let headers: string[] = [];
  let rows: string[][] = [];

  if (entity === 'class-list' || entity === 'student-register') {
    headers = ['AdmissionNo', 'FullName', 'Gender', 'ClassGrade', 'Stream', 'Status'];
    rows = (db.students || [])
      .filter(
        (s: any) =>
          belongsToTenant(s.schoolId, schoolId) &&
          (!classGrade || String(s.classGrade || '').toLowerCase() === classGrade)
      )
      .slice(0, 5000)
      .map((s: any) => [s.admissionNumber, s.fullName, s.gender, s.classGrade, s.stream || '', s.status || 'Active']);
  } else if (entity === 'staff-list') {
    headers = ['StaffNumber', 'FullName', 'Department', 'Designation', 'Status'];
    rows = (db.staff || [])
      .filter((s: any) => belongsToTenant(s.schoolId, schoolId))
      .slice(0, 2000)
      .map((s: any) => [s.staffNumber || s.employeeNumber || '', s.fullName, s.department || '', s.designation || '', s.employmentStatus || 'Active']);
  } else if (entity === 'subject-list') {
    headers = ['Code', 'Name', 'Department', 'Classification'];
    rows = (db.subjects || [])
      .filter((s: any) => belongsToTenant(s.schoolId, schoolId))
      .slice(0, 1000)
      .map((s: any) => [s.code || '', s.name || s.subjectName || '', s.department || '', s.classification || 'Core']);
  } else if (entity === 'attendance-register') {
    headers = ['Date', 'StudentId', 'Status', 'ClassGrade', 'RecordedBy'];
    rows = (db.studentAttendance || [])
      .filter((a: any) => belongsToTenant(a.schoolId, schoolId))
      .slice(0, 5000)
      .map((a: any) => [a.date, a.studentId, a.status, a.classGrade || '', a.recordedBy || '']);
  } else if (entity === 'fee-statements') {
    headers = ['ReceiptOrRef', 'StudentId', 'AmountUGX', 'Method', 'Status', 'Date'];
    rows = ((db as any).feePayments || db.paymentRecords || [])
      .filter((p: any) => belongsToTenant(p.schoolId, schoolId))
      .slice(0, 5000)
      .map((p: any) => [p.receiptNumber || p.reference || p.id, p.studentId || '', String(p.amount ?? 0), p.method || p.channel || '', p.status || '', p.createdAt || '']);
  } else if (entity === 'mark-sheet') {
    headers = ['StudentId', 'Subject', 'Score', 'MaxScore', 'Grade', 'Term'];
    rows = (db.studentMarks || [])
      .filter((m: any) => belongsToTenant(m.schoolId, schoolId))
      .slice(0, 5000)
      .map((m: any) => [m.studentId || '', m.subjectName || m.subject || '', String(m.score ?? m.rawScore ?? ''), String(m.maxScore ?? 100), m.grade || '', m.term || term]);
  } else if (entity === 'guardians') {
    headers = ['GuardianId', 'FullName', 'Relationship', 'Phone', 'Email', 'LinkedStudentIds'];
    rows = (db.guardians || [])
      .filter((g: any) => belongsToTenant(g.schoolId, schoolId))
      .slice(0, 5000)
      .map((g: any) => [g.id || '', g.fullName || '', g.relationship || '', g.phone || '', g.email || '', Array.isArray(g.linkedStudentIds) ? g.linkedStudentIds.join(';') : (g.studentId || '')]);
  } else if (entity === 'payment-reconciliation') {
    headers = ['PaymentId', 'MerchantRef', 'LedgerScope', 'Amount', 'Currency', 'Status', 'ReceiptNumber', 'CreatedAt'];
    rows = (db.paymentRecords || [])
      .filter((p: any) => belongsToTenant(p.schoolId, schoolId))
      .slice(0, 5000)
      .map((p: any) => [p.id || '', p.merchantReference || '', p.ledgerScope || 'UNCLASSIFIED_EXCEPTION', String(p.amount ?? 0), p.currency || 'UGX', p.status || '', p.receiptNumber || '', p.createdAt || '']);
  } else if (entity === 'higher-ed-programmes') {
    headers = ['ProgrammeId', 'Code', 'Name', 'Department', 'AwardLevel', 'DurationYears'];
    rows = ((db as any).programmes || [])
      .filter((pr: any) => belongsToTenant(pr.schoolId, schoolId))
      .slice(0, 2000)
      .map((pr: any) => [pr.id || '', pr.code || '', pr.name || '', pr.department || '', pr.awardLevel || pr.level || '', String(pr.durationYears ?? '')]);
  } else if (entity === 'documents-metadata') {
    headers = ['DocumentId', 'Title', 'Category', 'MimeType', 'ScanStatus', 'UploadedAt'];
    rows = ((db as any).documents || (db as any).studentDocuments || [])
      .filter((d: any) => belongsToTenant(d.schoolId, schoolId))
      .slice(0, 5000)
      .map((d: any) => [d.id || '', d.title || d.fileName || '', d.category || '', d.mimeType || '', d.scanStatus || 'QUARANTINED_UNSCANNED', d.uploadedAt || d.createdAt || '']);
  } else if (entity === 'audit-history') {
    const allowedAuditRoles = new Set(['administrator', 'school owner', 'head teacher', 'headteacher', 'ict administrator', 'super administrator']);
    if (!allowedAuditRoles.has(normalizeServerRoleName(req.user?.role || ''))) {
      return res.status(403).json({ success: false, error: 'Insufficient permissions to export audit history.' });
    }
    headers = ['AuditId', 'Timestamp', 'Actor', 'Role', 'Action', 'Details'];
    rows = (db.auditLogs || [])
      .filter((l: any) => l.schoolId && belongsToTenant(l.schoolId, schoolId))
      .slice(0, 5000)
      .map((l: any) => [l.id || '', l.timestamp || '', l.username || l.userId || '', l.userRole || '', l.action || '', l.details || '']);
  } else {
    return res.status(400).json({ success: false, error: `Unsupported export entity: ${entity}` });
  }

  // Record export audit log
  mutateServerDB((mutDb: any) => {
    if (!Array.isArray(mutDb.auditLogs)) mutDb.auditLogs = [];
    mutDb.auditLogs.unshift({
      id: `audit-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      timestamp: new Date().toISOString(),
      userId: req.user?.id || 'unknown',
      username: req.user?.username || 'Staff',
      userRole: req.user?.role || 'Staff',
      action: 'INSTITUTION_DATA_EXPORTED',
      details: `Exported ${entity} (${rows.length} rows, format=${req.query.format === 'json' ? 'json' : 'csv'}).`,
    });
  });

  const brandingHeader = `# ${schoolName} | ${academicYear} | ${term} | Records: ${rows.length}`;
  const csv = [
    brandingHeader,
    headers.map(csvCell).join(','),
    ...rows.map((r) => r.map(csvCell).join(',')),
  ].join('\n');

  if (req.query.format === 'json') {
    return res.json({ success: true, entity, schoolId, schoolName, academicYear, term, exportedAt: new Date().toISOString(), rowCount: rows.length, headers, rows });
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${entity}-${academicYear}.csv"`);
  return res.send(csv);
});

// ---------------------------------------------------------------------------
// 5. Bulk Import Templates & Atomic Dry-Run Validation
// ---------------------------------------------------------------------------
const BULK_TEMPLATES: Record<string, string[]> = {
  students: ['firstName', 'lastName', 'gender', 'dateOfBirth', 'classGrade', 'stream', 'guardianName', 'guardianPhone'],
  guardians: ['fullName', 'phone', 'email', 'relationship', 'studentAdmissionNumber', 'isEmergencyContact', 'authorizedPickup'],
  staff: ['fullName', 'staffNumber', 'department', 'designation', 'email', 'phone'],
  marks: ['studentId', 'subjectCode', 'score', 'maxScore', 'term', 'academicYear'],
  fees: ['studentId', 'amountUGX', 'channel', 'externalReference', 'term'],
  attendance: ['date', 'studentId', 'classGrade', 'status', 'reason'],
};

router.get('/bulk-import/templates/:category', requireRoles(...STAFF_EXPORT_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const cat = String(req.params.category || '').toLowerCase();
  const headers = BULK_TEMPLATES[cat];
  if (!headers) return res.status(404).json({ success: false, error: 'Unknown import template category.' });
  return res.json({ success: true, category: cat, headers, csvHeaderLine: headers.join(',') });
});

router.post('/bulk-import/validate', requireRoles(...STAFF_EXPORT_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const cat = String(req.body?.category || '').toLowerCase();
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  const headers = BULK_TEMPLATES[cat];
  if (!headers) return res.status(400).json({ success: false, error: 'Invalid import category.' });
  if (rows.length > 5000) return res.status(400).json({ success: false, error: 'Maximum 5,000 rows per batch.' });

  const errors: Array<{ rowIndex: number; field: string; reason: string }> = [];
  const seen = new Set<string>();
  let duplicates = 0;

  rows.forEach((row: any, idx: number) => {
    const keyField = cat === 'students' ? `${row.firstName}|${row.lastName}|${row.dateOfBirth}` : cat === 'marks' ? `${row.studentId}|${row.subjectCode}|${row.term}` : cat === 'attendance' ? `${row.date}|${row.studentId}` : JSON.stringify(row);
    if (seen.has(String(keyField).toLowerCase())) {
      duplicates++;
      errors.push({ rowIndex: idx + 1, field: '_row', reason: 'Duplicate record within import batch.' });
    }
    seen.add(String(keyField).toLowerCase());

    if (cat === 'students' && (!row.firstName || !row.lastName || !row.classGrade)) {
      errors.push({ rowIndex: idx + 1, field: 'firstName/lastName/classGrade', reason: 'Missing required learner fields.' });
    }
    if (cat === 'marks') {
      const score = Number(row.score);
      const maxScore = Number(row.maxScore ?? 100);
      if (Number.isNaN(score) || score < 0 || score > maxScore) {
        errors.push({ rowIndex: idx + 1, field: 'score', reason: `Score must be between 0 and ${maxScore}.` });
      }
    }
    if (cat === 'fees' && (!Number.isFinite(Number(row.amountUGX)) || Number(row.amountUGX) <= 0)) {
      errors.push({ rowIndex: idx + 1, field: 'amountUGX', reason: 'Fee amount must be a positive number.' });
    }
    if (cat === 'attendance' && !['Present', 'Absent', 'Late', 'Excused'].includes(String(row.status))) {
      errors.push({ rowIndex: idx + 1, field: 'status', reason: 'Status must be Present, Absent, Late, or Excused.' });
    }
  });

  return res.json({
    success: true,
    dryRun: true,
    category: cat,
    totalRows: rows.length,
    validRows: Math.max(0, rows.length - errors.length),
    duplicateCount: duplicates,
    errorCount: errors.length,
    canCommit: errors.length === 0 && rows.length > 0,
    errors,
  });
});

// ---------------------------------------------------------------------------
// 6. Institution-Configurable Credit-Weighted GPA Engine
// ---------------------------------------------------------------------------
router.post('/higher-ed/calculate-gpa', (req: AuthenticatedRequest, res: Response) => {
  const maxScale = Number(req.body?.maxScale || 5.0);
  const passPoint = Number(req.body?.passPoint ?? 2.0);
  const courses = Array.isArray(req.body?.courses) ? req.body.courses : [];
  if (!Number.isFinite(maxScale) || maxScale <= 0 || maxScale > 10) {
    return res.status(400).json({ success: false, error: 'Invalid institution grading scale max.' });
  }

  // Handle retakes: latest attempt wins for GPA calculation while preserving failed history count
  const latestByCode = new Map<string, any>();
  let failedAttempts = 0;
  let exemptions = 0;

  for (const c of courses) {
    const code = String(c.code || '').trim().toUpperCase();
    const creditUnits = Math.max(0, Number(c.creditUnits || 0));
    if (c.exempted === true) {
      exemptions++;
      continue;
    }
    const gradePoint = Number(c.gradePoint);
    if (!code || !Number.isFinite(gradePoint) || gradePoint < 0 || gradePoint > maxScale) {
      return res.status(400).json({ success: false, error: `Invalid course entry or gradePoint outside 0..${maxScale}: ${code}` });
    }
    if (gradePoint < passPoint) failedAttempts++;
    latestByCode.set(code, { code, creditUnits, gradePoint, isRetake: latestByCode.has(code) });
  }

  let totalCredits = 0;
  let earnedCredits = 0;
  let totalQualityPoints = 0;
  for (const entry of latestByCode.values()) {
    totalCredits += entry.creditUnits;
    if (entry.gradePoint >= passPoint) earnedCredits += entry.creditUnits;
    totalQualityPoints += entry.creditUnits * entry.gradePoint;
  }

  const gpa = totalCredits > 0 ? Number((totalQualityPoints / totalCredits).toFixed(2)) : null;
  const pct = gpa !== null ? gpa / maxScale : 0;
  const academicStanding =
    gpa === null
      ? 'INSUFFICIENT_DATA'
      : pct >= 0.88
        ? 'First Class / Dean List Track'
        : pct >= 0.72
          ? 'Second Upper / Good Standing'
          : pct >= 0.56
            ? 'Good Standing'
            : 'Academic Probation';

  return res.json({
    success: true,
    maxScale,
    passPoint,
    gpa,
    totalAttemptedCredits: totalCredits,
    earnedCredits,
    failedAttemptsHistoryCount: failedAttempts,
    exemptionsCount: exemptions,
    academicStanding,
    policyNote: 'Calculated using institution-supplied grading scale (no universal hardcoded policy).',
  });
});

// ---------------------------------------------------------------------------
// 7. School Rules & Regulations Acknowledgment Tracking
// ---------------------------------------------------------------------------
const inMemoryAcks: Array<any> = [];

router.post('/regulations/:id/acknowledge', async (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const regulationId = String(req.params.id);
  const ack = {
    id: `ack-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    regulationId,
    userId: req.user?.id || 'unknown',
    userRole: req.user?.role || 'User',
    acknowledgedAt: new Date().toISOString(),
    disclaimer: 'Digital acknowledgment records confirmation only and does not prove comprehension.',
  };

  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    await v306GovernanceRepo.upsert(pgExec, {
      id: ack.id,
      schoolId,
      sector: safeSector((db.schoolProfile as any)?.educationSector || (db.schoolProfile as any)?.operatingSector),
      recordType: 'POLICY',
      title: `ACK:${regulationId}`,
      status: 'ACKNOWLEDGED',
      payload: ack,
      createdBy: req.user?.id,
    });
    return res.status(201).json({ success: true, storage: 'POSTGRES_RELATIONAL', acknowledgment: ack });
  }
  inMemoryAcks.push(ack);
  return res.status(201).json({ success: true, storage: 'SESSION_ACK_STORE', acknowledgment: ack });
});

// ---------------------------------------------------------------------------
// 8. Linked-Child Scoped Parent Portal & Role-Safe Student Portal
// ---------------------------------------------------------------------------
router.get('/portal/parent', (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const requestedChildId = req.query.studentId ? String(req.query.studentId) : null;
  const linkedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);

  if (requestedChildId && !linkedIds.has(requestedChildId)) {
    return res.status(403).json({ success: false, error: 'Parents may only access their own linked learners.' });
  }
  const visibleIds = requestedChildId ? new Set([requestedChildId]) : linkedIds;
  const tenantInst = (Array.isArray((db as any).v17Institutions) ? (db as any).v17Institutions : []).find(
    (i: any) => i.id === schoolId || i.schoolId === schoolId
  );
  const sector = safeSector(tenantInst?.educationSector || tenantInst?.sector || (db.schoolProfile as any)?.educationSector);

  const children = (db.students || [])
    .filter((s: any) => belongsToTenant(s.schoolId, schoolId) && visibleIds.has(String(s.id)))
    .map((s: any) => {
      const stuAtt = (db.studentAttendance || []).filter(
        (a: any) => belongsToTenant(a.schoolId, schoolId) && a.studentId === s.id
      );
      const presentCount = stuAtt.filter((a: any) => a.status === 'Present').length;
      const lateCount = stuAtt.filter((a: any) => a.status === 'Late').length;
      const absentCount = stuAtt.filter((a: any) => a.status === 'Absent').length;
      const excusedCount = stuAtt.filter((a: any) => a.status === 'Excused').length;

      const reportCards = (db.reportCards || [])
        .filter((rc: any) => belongsToTenant(rc.schoolId, schoolId) && rc.studentId === s.id && rc.status === 'Approved')
        .map((rc: any) => ({
          id: rc.id,
          term: rc.term,
          academicYear: rc.academicYear,
          averageScore: rc.averageScore ?? null,
          overallGrade: rc.overallGrade ?? null,
          isFeeBlocked: Boolean(rc.isFeeBlocked),
          pdfUrl: `/api/academics/report-cards/${rc.id}/pdf`,
        }));

      const feeAccount = (db.studentFeeAccounts || []).find(
        (f: any) => belongsToTenant(f.schoolId, schoolId) && (f.studentId === s.id || f.studentId === s.studentId)
      );
      const receipts = (db.feeReceipts || [])
        .filter((r: any) => belongsToTenant(r.schoolId, schoolId) && r.studentId === s.id)
        .slice(0, 10)
        .map((r: any) => ({
          id: r.id,
          receiptNumber: r.receiptNumber,
          amountUGX: r.amountUGX ?? r.amount ?? 0,
          issuedAt: r.issuedAt || r.createdAt,
        }));

      const timetable = (db.timetableSlots || [])
        .filter((t: any) => belongsToTenant(t.schoolId, schoolId) && t.classGrade === s.classGrade)
        .slice(0, 20)
        .map((t: any) => ({
          day: t.dayOfWeek || t.day,
          startTime: t.startTime,
          endTime: t.endTime,
          subjectName: t.subjectName || t.subjectCode,
          room: t.roomName || t.room || null,
        }));

      return {
        id: s.id,
        admissionNumber: s.admissionNumber,
        fullName: s.fullName,
        classGrade: s.classGrade,
        stream: s.stream || null,
        status: s.status,
        dataProvenance: s.dataProvenance || 'REAL_INSTITUTIONAL_DATA',
        attendance:
          stuAtt.length > 0
            ? {
                state: 'AVAILABLE',
                total: stuAtt.length,
                present: presentCount,
                late: lateCount,
                absent: absentCount,
                excused: excusedCount,
                ratePct: Math.round(((presentCount + lateCount) / stuAtt.length) * 100),
                recent: stuAtt.slice(-5),
              }
            : { state: 'NOT_RECORDED', total: 0, present: 0, late: 0, absent: 0, excused: 0, ratePct: null, recent: [] },
        reportCards,
        fees: feeAccount
          ? {
              state: 'AVAILABLE',
              ledgerScope: 'SCHOOL_FEES',
              totalBilledUGX: Number(feeAccount.totalBilledUGX || 0),
              totalPaidUGX: Number(feeAccount.totalPaidUGX || 0),
              outstandingBalanceUGX: Number(feeAccount.outstandingBalanceUGX || 0),
              currency: feeAccount.currency || 'UGX',
              status: feeAccount.status,
              statementPdfUrl: `/api/finance/accounts/${s.id}/statement-pdf`,
              clearancePdfUrl: Number(feeAccount.outstandingBalanceUGX || 0) === 0 ? `/api/finance/accounts/${s.id}/clearance-pdf` : null,
            }
          : {
              state: 'NOT_RECORDED',
              ledgerScope: 'SCHOOL_FEES',
              totalBilledUGX: null,
              totalPaidUGX: null,
              outstandingBalanceUGX: null,
              currency: 'UGX',
              status: 'No Fee Account',
              statementPdfUrl: null,
              clearancePdfUrl: null,
            },
        receipts,
        timetable,
      };
    });

  return res.json({
    success: true,
    sector,
    linkedChildrenCount: children.length,
    children,
    announcements: ((db as any).notices || (db as any).announcements || []).filter((n: any) => belongsToTenant(n.schoolId, schoolId)).slice(0, 10),
    notifications: (db.notifications || [])
      .filter((n: any) => belongsToTenant(n.schoolId, schoolId) && (!n.userId || n.userId === req.user?.id))
      .slice(0, 10),
  });
});

router.get('/portal/student', (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const allowedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
  const tenantInst = (Array.isArray((db as any).v17Institutions) ? (db as any).v17Institutions : []).find(
    (i: any) => i.id === schoolId || i.schoolId === schoolId
  );
  const sector = safeSector(tenantInst?.educationSector || tenantInst?.sector || (db.schoolProfile as any)?.educationSector);

  const profile = (db.students || []).find(
    (s: any) => belongsToTenant(s.schoolId, schoolId) && allowedIds.has(String(s.id))
  );

  if (!profile) {
    return res.json({
      success: true,
      sector,
      profile: null,
      attendance: { state: 'NOT_RECORDED', total: 0, present: 0, late: 0, absent: 0, excused: 0, ratePct: null, recent: [] },
      subjects: [],
      courseRegistrations: [],
      cgpa: null,
      earnedCredits: 0,
      timetable: [],
      recentMarks: [],
      reportCards: [],
      transcriptPdfUrl: null,
      fees: {
        state: 'NOT_RECORDED',
        ledgerScope: 'SCHOOL_FEES',
        totalBilledUGX: null,
        totalPaidUGX: null,
        outstandingBalanceUGX: null,
        currency: 'UGX',
        status: 'No Fee Account',
        statementPdfUrl: null,
        clearancePdfUrl: null,
      },
      receipts: [],
      announcements: ((db as any).notices || (db as any).announcements || []).filter((n: any) => belongsToTenant(n.schoolId, schoolId)).slice(0, 10),
      confidentialDataExcluded: true,
    });
  }

  const stuAtt = (db.studentAttendance || []).filter(
    (a: any) => belongsToTenant(a.schoolId, schoolId) && (a.studentId === profile.id || a.studentId === profile.studentId)
  );
  const presentCount = stuAtt.filter((a: any) => a.status === 'Present').length;
  const lateCount = stuAtt.filter((a: any) => a.status === 'Late').length;
  const absentCount = stuAtt.filter((a: any) => a.status === 'Absent').length;
  const excusedCount = stuAtt.filter((a: any) => a.status === 'Excused').length;

  const enrolledSubjects = (db.subjectEnrolments || []).filter(
    (e: any) => belongsToTenant(e.schoolId, schoolId) && e.isActive !== false && (e.studentId === profile.id || e.studentId === profile.studentId)
  );
  const fallbackSubjects = enrolledSubjects.length > 0
    ? enrolledSubjects.map((e: any) => ({ id: e.subjectId || e.id, name: e.subjectName || e.name, code: e.subjectCode || e.code || '' }))
    : (db.subjects || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId)).slice(0, 30).map((s: any) => ({ id: s.id, name: s.name || s.subjectName, code: s.code || s.subjectCode || '' }));

  const courseRegistrations = sector === 'HIGHER_EDUCATION'
    ? ((db as any).courseRegistrations || []).filter(
        (cr: any) => belongsToTenant(cr.schoolId, schoolId) && (cr.studentId === profile.id || cr.studentId === profile.studentId)
      )
    : [];
  const completedRegs = courseRegistrations.filter((cr: any) => cr.status === 'Completed' && typeof cr.gradePoint === 'number');
  const earnedCredits = completedRegs.filter((cr: any) => cr.passed).reduce((s: number, cr: any) => s + Number(cr.creditUnits || 0), 0);
  const totalGradedCredits = completedRegs.reduce((s: number, cr: any) => s + Number(cr.creditUnits || 0), 0);
  const cgpa = totalGradedCredits > 0
    ? Number((completedRegs.reduce((s: number, cr: any) => s + Number(cr.gradePoint || 0) * Number(cr.creditUnits || 0), 0) / totalGradedCredits).toFixed(2))
    : null;

  const reportCards = (db.reportCards || [])
    .filter((rc: any) => belongsToTenant(rc.schoolId, schoolId) && rc.studentId === profile.id && rc.status === 'Approved')
    .map((rc: any) => ({
      id: rc.id,
      term: rc.term,
      academicYear: rc.academicYear,
      averageScore: rc.averageScore ?? null,
      overallGrade: rc.overallGrade ?? null,
      isFeeBlocked: Boolean(rc.isFeeBlocked),
      subjectGrades: rc.isFeeBlocked ? [] : (rc.subjectGrades || []),
      pdfUrl: rc.isFeeBlocked ? null : `/api/academics/report-cards/${encodeURIComponent(rc.id)}/pdf`,
    }));

  const recentMarks = (db.studentMarks || [])
    .filter((m: any) => belongsToTenant(m.schoolId, schoolId) && (m.studentId === profile.id || m.studentId === profile.studentId))
    .slice(0, 20);

  const timetable = (db.timetableSlots || [])
    .filter((t: any) => belongsToTenant(t.schoolId, schoolId) && t.classGrade === profile.classGrade && (!profile.stream || !t.stream || t.stream === profile.stream))
    .slice(0, 30)
    .map((t: any) => ({
      day: t.dayOfWeek || t.day,
      startTime: t.startTime,
      endTime: t.endTime,
      subjectName: t.subjectName || t.subjectCode,
      room: t.roomName || t.room || null,
    }));

  const feeAccount = (db.studentFeeAccounts || []).find(
    (f: any) => belongsToTenant(f.schoolId, schoolId) && (f.studentId === profile.id || f.studentId === profile.studentId)
  );
  const feePayments = (db.paymentRecords || [])
    .filter(
      (p: any) =>
        belongsToTenant(p.schoolId, schoolId) &&
        p.ledgerScope !== 'SAAS_SUBSCRIPTION' &&
        p.ledgerScope !== 'SCHOOL_MARKET' &&
        (p.studentId === profile.id || p.studentId === profile.studentId)
    )
    .slice(0, 12);
  const receipts = (db.feeReceipts || [])
    .filter((r: any) => belongsToTenant(r.schoolId, schoolId) && r.studentId === profile.id)
    .slice(0, 12)
    .map((r: any) => ({
      id: r.id,
      receiptNumber: r.receiptNumber,
      amountUGX: r.amountUGX ?? r.amount ?? 0,
      issuedAt: r.issuedAt || r.createdAt,
    }));

  const completedPaidUGX = feePayments
    .filter((p: any) => p.status === 'Completed' || p.status === 'VERIFIED')
    .reduce((sum: number, p: any) => sum + Number(p.amountUGX ?? p.amountPaidUGX ?? p.amount ?? 0), 0);
  const billedUGX = Number(feeAccount?.netBilledUGX ?? feeAccount?.totalBilledUGX ?? 0);
  const balanceUGX = feeAccount ? Math.max(0, billedUGX - completedPaidUGX) : 0;

  return res.json({
    success: true,
    sector,
    profile: {
      id: profile.id,
      studentId: profile.studentId,
      admissionNumber: profile.admissionNumber,
      fullName: profile.fullName,
      classGrade: profile.classGrade,
      stream: profile.stream || null,
      programmeName: profile.programmeName || null,
      status: profile.status || 'Active',
    },
    attendance:
      stuAtt.length > 0
        ? {
            state: 'AVAILABLE',
            total: stuAtt.length,
            present: presentCount,
            late: lateCount,
            absent: absentCount,
            excused: excusedCount,
            ratePct: Math.round(((presentCount + lateCount) / stuAtt.length) * 100),
            recent: stuAtt.slice(-10),
          }
        : { state: 'NOT_RECORDED', total: 0, present: 0, late: 0, absent: 0, excused: 0, ratePct: null, recent: [] },
    subjects: fallbackSubjects,
    courseRegistrations,
    cgpa,
    earnedCredits,
    timetable,
    recentMarks,
    reportCards,
    transcriptPdfUrl: sector === 'HIGHER_EDUCATION' ? `/api/higher-ed/transcript/${encodeURIComponent(profile.id)}/pdf` : null,
    fees: feeAccount
      ? {
          state: 'AVAILABLE',
          ledgerScope: 'SCHOOL_FEES',
          totalBilledUGX: billedUGX,
          totalPaidUGX: completedPaidUGX,
          outstandingBalanceUGX: balanceUGX,
          currency: feeAccount.currency || 'UGX',
          status: balanceUGX === 0 ? 'Cleared' : completedPaidUGX > 0 ? 'Partial' : 'Unpaid',
          statementPdfUrl: `/api/finance/accounts/${encodeURIComponent(profile.id)}/statement-pdf`,
          clearancePdfUrl: balanceUGX === 0 ? `/api/finance/accounts/${encodeURIComponent(profile.id)}/clearance-pdf` : null,
        }
      : {
          state: 'NOT_RECORDED',
          ledgerScope: 'SCHOOL_FEES',
          totalBilledUGX: null,
          totalPaidUGX: null,
          outstandingBalanceUGX: null,
          currency: 'UGX',
          status: 'No Fee Account',
          statementPdfUrl: null,
          clearancePdfUrl: null,
        },
    receipts,
    recentPayments: feePayments,
    announcements: ((db as any).notices || (db as any).announcements || []).filter((n: any) => belongsToTenant(n.schoolId, schoolId)).slice(0, 10),
    confidentialDataExcluded: true,
  });
});

// ---------------------------------------------------------------------------
// 9. Honest Headteacher Analytics (Distinguishes Missing Data vs Zero)
// ---------------------------------------------------------------------------
router.get('/analytics/headteacher', requireRoles(...STAFF_EXPORT_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const sector = safeSector((db.schoolProfile as any)?.educationSector || (db.schoolProfile as any)?.operatingSector);

  const metric = (arr: any[] | undefined, filterFn: (r: any) => boolean) => {
    if (!Array.isArray(arr)) return { value: null, state: 'NOT_RECORDED' as const };
    const count = arr.filter(filterFn).length;
    return { value: count, state: 'AVAILABLE' as const };
  };

  const students = metric(db.students, (s) => belongsToTenant(s.schoolId, schoolId));
  const staff = metric(db.staff, (s) => belongsToTenant(s.schoolId, schoolId));
  const attendance = metric(db.studentAttendance, (a) => belongsToTenant(a.schoolId, schoolId));
  const feePaymentsArr = Array.isArray((db as any).feePayments) ? (db as any).feePayments : Array.isArray(db.paymentRecords) ? db.paymentRecords : undefined;
  const feePayments = Array.isArray(feePaymentsArr)
    ? { value: feePaymentsArr.filter((p: any) => belongsToTenant(p.schoolId, schoolId) && p.status === 'Completed').length, state: 'AVAILABLE' as const }
    : { value: null, state: 'NOT_RECORDED' as const };
  const boardingOccupancy =
    sector === 'SECONDARY'
      ? metric(db.bedAllocations, (b) => belongsToTenant(b.schoolId, schoolId))
      : { value: null, state: 'NOT_APPLICABLE' as const };

  return res.json({
    success: true,
    sector,
    indicators: { students, staff, attendanceRecords: attendance, verifiedFeePayments: feePayments, boardingOccupancy },
    honestyNote: 'Missing or unrecorded metrics return value=null with state=NOT_RECORDED rather than misleading zero.',
  });
});

// ---------------------------------------------------------------------------
// 10. Multi-Campus Consolidated Summary (Tenant-Scoped)
// ---------------------------------------------------------------------------
router.get('/campuses/summary', requireRoles(...STAFF_EXPORT_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const campuses = (db.campuses || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
  const students = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  const staff = (db.staff || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));

  const breakdown = campuses.map((c: any) => ({
    campusId: c.id,
    name: c.name,
    studentCount: students.filter((s: any) => s.campusId === c.id).length,
    staffCount: staff.filter((s: any) => s.campusId === c.id).length,
  }));

  return res.json({
    success: true,
    schoolId,
    mode: campuses.length > 1 ? 'MULTI_CAMPUS' : 'SINGLE_CAMPUS',
    campusCount: campuses.length,
    totalStudents: students.length,
    totalStaff: staff.length,
    campuses: breakdown,
  });
});

// ---------------------------------------------------------------------------
// 11. 10 Concise Interactive Guided School Workflows
// ---------------------------------------------------------------------------
export const GUIDED_SCHOOL_WORKFLOWS = [
  { id: 'wf-register-student', title: 'Register a Student', targetRoute: 'students', steps: ['Open Admissions & capture biodata', 'Add guardian & emergency contacts', 'Approve & assign class/subjects'] },
  { id: 'wf-link-parent', title: 'Link a Parent', targetRoute: 'students', steps: ['Open learner profile', 'Attach guardian phone & relationship', 'Enable parent portal & pickup permissions'] },
  { id: 'wf-mark-attendance', title: 'Mark Attendance', targetRoute: 'attendance', steps: ['Select assigned class & date', 'Mark Present/Absent/Late/Excused', 'Verify unmarked count & submit'] },
  { id: 'wf-enter-results', title: 'Enter Examination Results', targetRoute: 'academics', steps: ['Choose assessment & subject', 'Enter scores within max scale', 'Submit for moderation & approval'] },
  { id: 'wf-report-cards', title: 'Generate Report Cards', targetRoute: 'reports', steps: ['Select template & term', 'Preview verified learner scores', 'Publish & export PDF'] },
  { id: 'wf-fee-payment', title: 'Record a School Fee Payment', targetRoute: 'finance', steps: ['Open learner fee account', 'Record payment & gateway reference', 'Verify settlement & issue receipt'] },
  { id: 'wf-timetable', title: 'Create a Timetable', targetRoute: 'academics', steps: ['Set teacher & room availability', 'Run solver & review conflicts', 'Approve & publish version'] },
  { id: 'wf-approve-admission', title: 'Approve an Admission', targetRoute: 'admissions', steps: ['Review applicant documents', 'Check duplicate alerts', 'Approve to generate student number'] },
  { id: 'wf-qr-invite', title: 'Invite via Community QR', targetRoute: 'community', steps: ['Select authorized role scope', 'Generate expiring QR invite', 'Verify join request'] },
  { id: 'wf-market-listing', title: 'Create a School Market Listing', targetRoute: 'marketplace', steps: ['Add item details, stock & price', 'Submit for school moderation', 'Publish for scoped checkout'] },
] as const;

router.get('/guided-workflows', (_req: AuthenticatedRequest, res: Response) => {
  res.json({ success: true, total: GUIDED_SCHOOL_WORKFLOWS.length, workflows: GUIDED_SCHOOL_WORKFLOWS });
});

// ---------------------------------------------------------------------------
// 12. V50 Institution Data Ownership & Full Portability Export Package
// ---------------------------------------------------------------------------
const PORTABILITY_ROLES = [
  'Administrator',
  'Admin',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'Principal',
  'Vice Chancellor',
  'Academic Registrar',
  'ICT Administrator',
  'Super Administrator',
];

const SECRET_KEYS = new Set([
  'password',
  'passwordHash',
  'salt',
  'passwordSalt',
  'accessToken',
  'refreshToken',
  'token',
  'secret',
  'apiKey',
  'webhookSecret',
  'privateKey',
  'resetToken',
]);

function scrubSecrets(value: any): any {
  if (Array.isArray(value)) return value.map(scrubSecrets);
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_KEYS.has(k) || /password|secret|apikey|token/i.test(k) && k !== 'tokenCount' && k !== 'hasToken') {
        continue;
      }
      out[k] = scrubSecrets(v);
    }
    return out;
  }
  return value;
}

router.get(
  '/portability/export',
  requireRoles(...PORTABILITY_ROLES),
  (req: AuthenticatedRequest, res: Response) => {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const scopeFilter = (arr: any[]) =>
      (Array.isArray(arr) ? arr : []).filter((item: any) => item && item.schoolId && belongsToTenant(item.schoolId, schoolId));

    const students = scrubSecrets(scopeFilter(db.students || []));
    const guardians = scrubSecrets(scopeFilter(db.guardians || []));
    const staff = scrubSecrets(scopeFilter(db.staff || []));
    const studentMarks = scrubSecrets(scopeFilter(db.studentMarks || []));
    const studentAttendance = scrubSecrets(scopeFilter(db.studentAttendance || []));
    const feeStructures = scrubSecrets(scopeFilter((db as any).feeStructures || []));
    const paymentRecords = scrubSecrets(scopeFilter(db.paymentRecords || []));
    const reconciliationAudit = scrubSecrets(scopeFilter((db as any).paymentReconciliationAudit || []));
    const documentsMetadata = scrubSecrets(scopeFilter((db as any).documents || (db as any).studentDocuments || []));
    const higherEdProgrammes = scrubSecrets(scopeFilter((db as any).programmes || []));
    const transcripts = scrubSecrets(scopeFilter((db as any).v26Transcripts || []));
    const competencyAssessments = scrubSecrets(scopeFilter((db as any).tvetCompetencies || (db as any).heCompetencies || []));
    const auditHistory = scrubSecrets(scopeFilter(db.auditLogs || []));

    const exportedAt = new Date().toISOString();
    const manifest = {
      format: 'SCHOOLSOUL_PORTABILITY_PACKAGE_V1',
      schoolId,
      exportedAt,
      exportedBy: { id: req.user?.id || 'unknown', role: req.user?.role || 'Authorized Officer' },
      provenanceNote: 'All records retain their original dataProvenance tags where present; secrets/credentials are strictly excluded.',
      counts: {
        students: students.length,
        guardians: guardians.length,
        staff: staff.length,
        studentMarks: studentMarks.length,
        studentAttendance: studentAttendance.length,
        feeStructures: feeStructures.length,
        paymentRecords: paymentRecords.length,
        reconciliationAudit: reconciliationAudit.length,
        documentsMetadata: documentsMetadata.length,
        higherEdProgrammes: higherEdProgrammes.length,
        transcripts: transcripts.length,
        competencyAssessments: competencyAssessments.length,
        auditHistory: auditHistory.length,
      },
      excludedByPolicy: [
        'User passwords, salts, and session tokens',
        'Platform API keys and webhook signing secrets',
        'Binary file blobs (documents metadata included; binaries require authenticated storage download)',
        'Records belonging to other institutions',
      ],
    };

    const payload = {
      manifest,
      data: {
        students,
        guardians,
        staff,
        studentMarks,
        studentAttendance,
        feeStructures,
        paymentRecords,
        reconciliationAudit,
        documentsMetadata,
        higherEdProgrammes,
        transcripts,
        competencyAssessments,
        auditHistory,
      },
    };
    const sha256Checksum = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');

    mutateServerDB((mutDb: any) => {
      if (!Array.isArray(mutDb.auditLogs)) mutDb.auditLogs = [];
      mutDb.auditLogs.unshift({
        id: `audit-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        schoolId,
        timestamp: exportedAt,
        userId: req.user?.id || 'unknown',
        username: req.user?.username || 'Admin',
        userRole: req.user?.role || 'Administrator',
        action: 'INSTITUTION_PORTABILITY_EXPORT',
        details: `Full portability package exported for ${schoolId} (students=${students.length}, payments=${paymentRecords.length}, sha256=${sha256Checksum.slice(0, 12)}...).`,
      });
    });

    res.json({ success: true, sha256Checksum, ...payload });
  }
);

// ---------------------------------------------------------------------------
// 13. V50 Privacy, Retention Policies & Record Lifecycle Controls
// ---------------------------------------------------------------------------
const DEFAULT_RETENTION_POLICY = {
  archivedStudentsRetentionYears: 7,
  graduatedStudentsRetentionYears: 25,
  withdrawnStudentsRetentionYears: 7,
  formerStaffRetentionYears: 7,
  financialRecordsMinYears: 7,
  expiredTempDocumentsDays: 30,
  communicationLogsRetentionDays: 365,
  autoDeleteFinancialRecords: false,
  autoDeleteEnabled: false,
};

router.get('/lifecycle/policies', requireRoles(...PORTABILITY_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const all = (db as any).retentionPoliciesByTenant || {};
  res.json({
    success: true,
    schoolId,
    policy: { ...DEFAULT_RETENTION_POLICY, ...(all[schoolId] || {}) },
  });
});

router.put('/lifecycle/policies', requireRoles(...PORTABILITY_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const financialRecordsMinYears = Math.max(7, Math.round(Number(req.body?.financialRecordsMinYears ?? 7)));
  const policy = {
    archivedStudentsRetentionYears: Math.max(1, Math.min(50, Math.round(Number(req.body?.archivedStudentsRetentionYears ?? 7)))),
    graduatedStudentsRetentionYears: Math.max(5, Math.min(100, Math.round(Number(req.body?.graduatedStudentsRetentionYears ?? 25)))),
    withdrawnStudentsRetentionYears: Math.max(1, Math.min(50, Math.round(Number(req.body?.withdrawnStudentsRetentionYears ?? 7)))),
    formerStaffRetentionYears: Math.max(1, Math.min(50, Math.round(Number(req.body?.formerStaffRetentionYears ?? 7)))),
    financialRecordsMinYears,
    expiredTempDocumentsDays: Math.max(7, Math.min(365, Math.round(Number(req.body?.expiredTempDocumentsDays ?? 30)))),
    communicationLogsRetentionDays: Math.max(30, Math.min(3650, Math.round(Number(req.body?.communicationLogsRetentionDays ?? 365)))),
    autoDeleteFinancialRecords: false, // Hard lock: financial records cannot be auto-deleted
    autoDeleteEnabled: false,
    updatedAt: new Date().toISOString(),
    updatedBy: req.user?.id || 'admin',
  };

  mutateServerDB((mutDb: any) => {
    if (!mutDb.retentionPoliciesByTenant) mutDb.retentionPoliciesByTenant = {};
    mutDb.retentionPoliciesByTenant[schoolId] = policy;
    if (!Array.isArray(mutDb.auditLogs)) mutDb.auditLogs = [];
    mutDb.auditLogs.unshift({
      id: `audit-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      timestamp: policy.updatedAt,
      userId: req.user?.id || 'admin',
      username: req.user?.username || 'Admin',
      userRole: req.user?.role || 'Administrator',
      action: 'RETENTION_POLICY_UPDATED',
      details: `Updated retention policy (financial min=${financialRecordsMinYears}y, autoDelete=false).`,
    });
  });

  res.json({ success: true, schoolId, policy });
});

router.post('/lifecycle/students/:studentId/transition', requireRoles(...PORTABILITY_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const dbCheck = readServerDB();
  const schoolId = resolveTenantSchoolId(req, dbCheck);
  const studentId = String(req.params.studentId || '').trim();
  const targetStatus = String(req.body?.status || '').toUpperCase();
  const reason = String(req.body?.reason || '').trim();
  const allowed = new Set(['ACTIVE', 'ARCHIVED', 'GRADUATED', 'WITHDRAWN']);

  if (!allowed.has(targetStatus)) {
    return res.status(400).json({ success: false, error: 'status must be ACTIVE, ARCHIVED, GRADUATED, or WITHDRAWN.' });
  }
  if (!reason) {
    return res.status(400).json({ success: false, error: 'A lifecycle transition reason is required.' });
  }

  let out: { status: number; body: Record<string, any> } = {
    status: 404,
    body: { success: false, error: 'Student not found in this institution.' },
  };
  mutateServerDB((db: any) => {
    const idx = (db.students || []).findIndex((s: any) => s.id === studentId && belongsToTenant(s.schoolId, schoolId));
    if (idx < 0) return;
    const stu = db.students[idx];
    const now = new Date().toISOString();
    const prevStatus = stu.status || 'ACTIVE';
    stu.status = targetStatus;
    stu.lifecycleHistory = Array.isArray(stu.lifecycleHistory) ? stu.lifecycleHistory : [];
    stu.lifecycleHistory.unshift({ from: prevStatus, to: targetStatus, reason, by: req.user?.id || 'admin', at: now });
    if (targetStatus === 'ARCHIVED') stu.archivedAt = now;
    if (targetStatus === 'GRADUATED') stu.graduatedAt = now;
    if (targetStatus === 'WITHDRAWN') stu.withdrawnAt = now;
    stu.updatedAt = now;
    db.students[idx] = stu;

    if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
    db.auditLogs.unshift({
      id: `audit-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      timestamp: now,
      userId: req.user?.id || 'admin',
      username: req.user?.username || 'Admin',
      userRole: req.user?.role || 'Administrator',
      action: 'STUDENT_LIFECYCLE_TRANSITION',
      details: `Student ${studentId} transitioned ${prevStatus} -> ${targetStatus} (history preserved). Reason: ${reason}`,
    });
    out = { status: 200, body: { success: true, student: { id: stu.id, status: stu.status, lifecycleHistory: stu.lifecycleHistory } } };
  });
  res.status(out.status).json(out.body);
});

router.post('/lifecycle/staff/:staffId/transition', requireRoles(...PORTABILITY_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const dbCheck = readServerDB();
  const schoolId = resolveTenantSchoolId(req, dbCheck);
  const staffId = String(req.params.staffId || '').trim();
  const targetStatus = String(req.body?.status || '').toUpperCase();
  const reason = String(req.body?.reason || '').trim();
  const allowed = new Set(['ACTIVE', 'FORMER', 'ARCHIVED']);

  if (!allowed.has(targetStatus) || !reason) {
    return res.status(400).json({ success: false, error: 'Valid status (ACTIVE/FORMER/ARCHIVED) and reason are required.' });
  }

  let out: { status: number; body: Record<string, any> } = {
    status: 404,
    body: { success: false, error: 'Staff record not found in this institution.' },
  };
  mutateServerDB((db: any) => {
    const idx = (db.staff || []).findIndex((s: any) => s.id === staffId && belongsToTenant(s.schoolId, schoolId));
    if (idx < 0) return;
    const st = db.staff[idx];
    const now = new Date().toISOString();
    const prev = st.employmentStatus || 'ACTIVE';
    st.employmentStatus = targetStatus;
    st.lifecycleHistory = Array.isArray(st.lifecycleHistory) ? st.lifecycleHistory : [];
    st.lifecycleHistory.unshift({ from: prev, to: targetStatus, reason, by: req.user?.id || 'admin', at: now });
    st.updatedAt = now;
    db.staff[idx] = st;

    if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
    db.auditLogs.unshift({
      id: `audit-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      timestamp: now,
      userId: req.user?.id || 'admin',
      username: req.user?.username || 'Admin',
      userRole: req.user?.role || 'Administrator',
      action: 'STAFF_LIFECYCLE_TRANSITION',
      details: `Staff ${staffId} transitioned ${prev} -> ${targetStatus}. Reason: ${reason}`,
    });
    out = { status: 200, body: { success: true, staff: { id: st.id, employmentStatus: st.employmentStatus } } };
  });
  res.status(out.status).json(out.body);
});

router.post('/lifecycle/requests', requireRoles(...PORTABILITY_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const dbCheck = readServerDB();
  const schoolId = resolveTenantSchoolId(req, dbCheck);
  const entityType = String(req.body?.entityType || '').toUpperCase();
  const entityId = String(req.body?.entityId || '').trim();
  const requestType = String(req.body?.requestType || 'ARCHIVE').toUpperCase();
  const reason = String(req.body?.reason || '').trim();

  if (!entityType || !entityId || !reason) {
    return res.status(400).json({ success: false, error: 'entityType, entityId, and reason are required.' });
  }

  // Hard legal retention lock on deleting financial/payment records
  if (
    requestType === 'DELETE' &&
    ['PAYMENT', 'FINANCIAL_TRANSACTION', 'INVOICE', 'RECEIPT', 'RECONCILIATION', 'AUDIT_LOG'].includes(entityType)
  ) {
    return res.status(409).json({
      success: false,
      code: 'LEGAL_RETENTION_REQUIRED',
      error: `${entityType} records cannot be deleted directly due to mandatory financial/audit retention policy (minimum 7 years). Use archival instead.`,
    });
  }

  const now = new Date().toISOString();
  const requestRecord = {
    id: `lcreq-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    entityType,
    entityId,
    requestType,
    reason,
    status: 'PENDING_LEGAL_REVIEW',
    requestedBy: req.user?.id || 'admin',
    requestedByRole: req.user?.role || 'Administrator',
    createdAt: now,
  };

  mutateServerDB((db: any) => {
    if (!Array.isArray(db.retentionRequests)) db.retentionRequests = [];
    db.retentionRequests.unshift(requestRecord);
    if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
    db.auditLogs.unshift({
      id: `audit-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      timestamp: now,
      userId: req.user?.id || 'admin',
      username: req.user?.username || 'Admin',
      userRole: req.user?.role || 'Administrator',
      action: 'RETENTION_REQUEST_CREATED',
      details: `${requestType} request queued for ${entityType}:${entityId}. Status=PENDING_LEGAL_REVIEW.`,
    });
  });

  res.status(201).json({ success: true, request: requestRecord });
});

router.get('/lifecycle/requests', requireRoles(...PORTABILITY_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const requests = (Array.isArray((db as any).retentionRequests) ? (db as any).retentionRequests : [])
    .filter((r: any) => r.schoolId === schoolId);
  res.json({ success: true, schoolId, count: requests.length, requests });
});

export default router;
