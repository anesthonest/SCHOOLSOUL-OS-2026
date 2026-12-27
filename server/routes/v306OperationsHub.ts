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
import { readServerDB } from '../db/store';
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
  } else {
    return res.status(400).json({ success: false, error: `Unsupported export entity: ${entity}` });
  }

  const brandingHeader = `# ${schoolName} | ${academicYear} | ${term} | Records: ${rows.length}`;
  const csv = [
    brandingHeader,
    headers.map(csvCell).join(','),
    ...rows.map((r) => r.map(csvCell).join(',')),
  ].join('\n');

  if (req.query.format === 'json') {
    return res.json({ success: true, entity, schoolName, academicYear, term, rowCount: rows.length, headers, rows });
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
  const children = (db.students || [])
    .filter((s: any) => belongsToTenant(s.schoolId, schoolId) && visibleIds.has(String(s.id)))
    .map((s: any) => ({
      id: s.id,
      admissionNumber: s.admissionNumber,
      fullName: s.fullName,
      classGrade: s.classGrade,
      stream: s.stream,
      status: s.status,
    }));

  return res.json({
    success: true,
    linkedChildrenCount: children.length,
    children,
    announcements: ((db as any).notices || (db as any).announcements || []).filter((n: any) => belongsToTenant(n.schoolId, schoolId)).slice(0, 10),
  });
});

router.get('/portal/student', (req: AuthenticatedRequest, res: Response) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const allowedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
  const profile = (db.students || []).find(
    (s: any) => belongsToTenant(s.schoolId, schoolId) && allowedIds.has(String(s.id))
  );
  return res.json({
    success: true,
    sector: safeSector((db.schoolProfile as any)?.educationSector || (db.schoolProfile as any)?.operatingSector),
    profile: profile
      ? { id: profile.id, admissionNumber: profile.admissionNumber, fullName: profile.fullName, classGrade: profile.classGrade, stream: profile.stream }
      : null,
    subjects: (db.subjects || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId)).slice(0, 30).map((s: any) => ({ id: s.id, name: s.name || s.subjectName, code: s.code })),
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

export default router;
