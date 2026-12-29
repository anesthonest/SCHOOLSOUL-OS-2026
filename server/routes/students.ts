import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  requireAuth,
  requireRoles,
  requirePermission,
  hasServerPermission,
  normalizeServerRoleName,
  getEffectiveRolesForRequest,
  resolveAuthorizedStudentIdsForUser,
  rateLimiter,
  resolveTenantSchoolId,
  belongsToTenant,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v25StudentRepo } from '../db/relational/v25Repositories';

const router = Router();

function getStudentsPgOr503(res: any) {
  try {
    return { exec: resolveOperationalPgExecutor(), failed: false };
  } catch (err: any) {
    res.status(err?.status || 503).json({ error: err?.message || 'PostgreSQL unavailable.', code: err?.code || 'POSTGRES_REQUIRED_UNAVAILABLE' });
    return { exec: null, failed: true };
  }
}

function generateUniqueAdmissionNumber(db: any, schoolId: string, year: number): string {
  const existingSet = new Set(
    (db.students || [])
      .filter((s: any) => belongsToTenant(s.schoolId, schoolId))
      .map((s: any) => String(s.admissionNumber || '').toUpperCase())
  );
  let seq = existingSet.size + 1;
  let candidate = `ADM-${year}-${String(seq).padStart(4, '0')}`;
  while (existingSet.has(candidate.toUpperCase())) {
    seq++;
    candidate = `ADM-${year}-${String(seq).padStart(4, '0')}`;
  }
  return candidate;
}

function findDuplicateStudent(db: any, schoolId: string, candidate: {
  studentId?: string;
  admissionNumber?: string;
  nationalIdOrBirthCert?: string;
  fullName?: string;
  dateOfBirth?: string;
}) {
  const schoolStudents = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  if (candidate.admissionNumber) {
    const adm = String(candidate.admissionNumber).trim().toUpperCase();
    const match = schoolStudents.find((s: any) => String(s.admissionNumber || '').trim().toUpperCase() === adm);
    if (match) return { reason: `Admission number "${adm}" is already assigned to ${match.fullName}.`, match };
  }
  if (candidate.studentId) {
    const sid = String(candidate.studentId).trim().toUpperCase();
    const match = schoolStudents.find((s: any) => String(s.studentId || '').trim().toUpperCase() === sid);
    if (match) return { reason: `Learner ID "${sid}" is already assigned to ${match.fullName}.`, match };
  }
  if (candidate.nationalIdOrBirthCert && String(candidate.nationalIdOrBirthCert).trim().length >= 3) {
    const nin = String(candidate.nationalIdOrBirthCert).trim().toUpperCase();
    const match = schoolStudents.find(
      (s: any) => s.nationalIdOrBirthCert && String(s.nationalIdOrBirthCert).trim().toUpperCase() === nin
    );
    if (match) return { reason: `National ID / Birth Certificate "${nin}" matches existing learner ${match.fullName}.`, match };
  }
  if (candidate.fullName && candidate.dateOfBirth) {
    const fn = String(candidate.fullName).trim().toLowerCase().replace(/\s+/g, ' ');
    const dob = String(candidate.dateOfBirth).trim();
    const match = schoolStudents.find(
      (s: any) =>
        String(s.fullName || '').trim().toLowerCase().replace(/\s+/g, ' ') === fn &&
        String(s.dateOfBirth || '').trim() === dob
    );
    if (match) return { reason: `Duplicate learner detected: "${match.fullName}" born on ${dob} already exists (${match.admissionNumber}).`, match };
  }
  return null;
}

function requireStudentReadOrSelf(req: AuthenticatedRequest, res: any, next: any) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
  const norm = normalizeServerRoleName(req.user.role);
  if (norm === 'student' || norm === 'parent') return next();
  const db = readServerDB();
  const roles = getEffectiveRolesForRequest(req, db);
  if (!roles.some((r) => hasServerPermission(db, r, 'Student Passport', 'View'))) {
    return res.status(403).json({
      error: `Permission Denied: Role '${req.user.role}' lacks 'View' permission for 'Student Passport'.`,
      module: 'Student Passport',
      action: 'View',
    });
  }
  next();
}

// GET list all students with filters (Protected, strictly tenant-isolated & ownership-scoped)
router.get('/', requireAuth, requireStudentReadOrSelf, async (req: AuthenticatedRequest, res) => {
  try {
    const { exec: pgExec, failed } = getStudentsPgOr503(res);
    if (failed) return;
    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const normRole = normalizeServerRoleName(req.user?.role || '');
      let allowedStudentIds: Set<string> | null = null;
      if (normRole === 'student' || normRole === 'parent') {
        allowedStudentIds = await v25StudentRepo.resolveAuthorizedStudentIdsForUser(pgExec, schoolId, {
          id: req.user!.id,
          role: req.user!.role,
          email: (req.user as any)?.email,
          fullName: req.user?.fullName,
        });
      }
      const students = await v25StudentRepo.listStudents(pgExec, schoolId, {
        search: req.query.search ? String(req.query.search) : undefined,
        grade: req.query.grade ? String(req.query.grade) : undefined,
        stream: req.query.stream ? String(req.query.stream) : undefined,
        status: req.query.status ? String(req.query.status) : undefined,
        residence: req.query.residence ? String(req.query.residence) : undefined,
        allowedStudentIds,
      });
      return res.json({ students, total: students.length, storageEngine: 'POSTGRES_RELATIONAL' });
    }
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { search, grade, stream, status, residence } = req.query;

    let results = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));

    // Parent / Student strict self-scoping (NEVER leak all students when linked set is empty)
    const normRole = normalizeServerRoleName(req.user?.role || '');
    if (normRole === 'student' || normRole === 'parent') {
      const authorizedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
      results = results.filter((s: any) => authorizedIds.has(String(s.id)) || (s.studentId && authorizedIds.has(String(s.studentId))));
    }

    if (status && status !== 'All' && status !== 'ALL') {
      const targetStatus = String(status).toLowerCase();
      results = results.filter((s: any) => String(s.status || 'Active').toLowerCase() === targetStatus);
    }
    if (grade && grade !== 'All' && grade !== 'ALL') {
      results = results.filter((s: any) => s.classGrade === grade);
    }
    if (stream && stream !== 'All' && stream !== 'ALL') {
      results = results.filter((s: any) => s.stream === stream);
    }
    if (residence && residence !== 'All' && residence !== 'ALL') {
      results = results.filter((s: any) => s.residenceType === residence);
    }

    if (search && typeof search === 'string' && search.trim()) {
      const q = search.toLowerCase().trim();
      results = results.filter(
        (s: any) =>
          String(s.fullName || '').toLowerCase().includes(q) ||
          String(s.studentId || '').toLowerCase().includes(q) ||
          String(s.admissionNumber || '').toLowerCase().includes(q) ||
          (s.nationalIdOrBirthCert && String(s.nationalIdOrBirthCert).toLowerCase().includes(q))
      );
    }

    res.json({ students: results });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// =========================================================================
// SCHOOL-WIDE PARENT & GUARDIAN CONTACTS DIRECTORY (MUST BE BEFORE /:id)
// =========================================================================

function buildEnrichedGuardiansForTenant(db: any, schoolId: string, query?: { search?: string; classGrade?: string; relation?: string }) {
  const schoolStudents = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  const studentMap = new Map<string, any>();
  for (const s of schoolStudents) {
    studentMap.set(String(s.id), s);
    if (s.studentId) studentMap.set(String(s.studentId), s);
  }

  let guardians = (db.guardians || []).filter((g: any) => belongsToTenant(g.schoolId, schoolId));

  let rows = guardians.map((g: any) => {
    const idSet = new Set<string>();
    if (g.studentId) idSet.add(String(g.studentId));
    if (Array.isArray(g.linkedStudentIds)) {
      for (const sid of g.linkedStudentIds) {
        if (sid) idSet.add(String(sid));
      }
    }
    const linkedStudents = Array.from(idSet)
      .map((sid) => studentMap.get(sid))
      .filter(Boolean)
      .filter((s: any, idx: number, arr: any[]) => arr.findIndex((x) => x.id === s.id) === idx)
      .map((s: any) => ({
        id: s.id,
        admissionNumber: s.admissionNumber || s.studentId,
        fullName: s.fullName,
        classGrade: s.classGrade,
        stream: s.stream || '',
        status: s.status || 'Active',
      }));

    return {
      ...g,
      phoneNumber: g.phoneNumber || g.phone || '',
      linkedStudentIds: Array.from(idSet),
      linkedStudents,
      studentsLabel: linkedStudents.map((s: any) => `${s.fullName} (${s.classGrade}${s.stream ? ` ${s.stream}` : ''})`).join('; ') || 'Unlinked',
      classesLabel: Array.from(new Set(linkedStudents.map((s: any) => s.classGrade))).join(', '),
    };
  });

  if (query?.classGrade && query.classGrade !== 'ALL' && query.classGrade !== 'All') {
    rows = rows.filter((r: any) => r.linkedStudents.some((s: any) => s.classGrade === query.classGrade));
  }
  if (query?.relation && query.relation !== 'ALL' && query.relation !== 'All') {
    rows = rows.filter((r: any) => String(r.relationship || '').toLowerCase() === String(query.relation).toLowerCase());
  }
  if (query?.search && String(query.search).trim()) {
    const q = String(query.search).toLowerCase().trim();
    rows = rows.filter(
      (r: any) =>
        String(r.fullName || '').toLowerCase().includes(q) ||
        String(r.phoneNumber || '').toLowerCase().includes(q) ||
        String(r.email || '').toLowerCase().includes(q) ||
        String(r.residentialAddress || '').toLowerCase().includes(q) ||
        r.linkedStudents.some(
          (s: any) =>
            String(s.fullName || '').toLowerCase().includes(q) ||
            String(s.admissionNumber || '').toLowerCase().includes(q) ||
            String(s.classGrade || '').toLowerCase().includes(q)
        )
    );
  }

  return rows.sort((a: any, b: any) => String(a.fullName || '').localeCompare(String(b.fullName || '')));
}

router.get('/guardians', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const norm = normalizeServerRoleName(req.user?.role || '');
    if (norm === 'student' || norm === 'parent') {
      return res.status(403).json({ error: 'Access Denied: Parents and Students cannot access the school-wide parent contacts directory.' });
    }
    const { exec: pgExec, failed } = getStudentsPgOr503(res);
    if (failed) return;
    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const guardians = await v25StudentRepo.listGuardians(pgExec, schoolId, req.query.studentId ? String(req.query.studentId) : undefined);
      return res.json({ success: true, total: guardians.length, canExport: true, guardians, storageEngine: 'POSTGRES_RELATIONAL' });
    }
    const db = readServerDB();
    const roles = getEffectiveRolesForRequest(req, db);
    if (!roles.some((r) => hasServerPermission(db, r, 'Student Passport', 'View'))) {
      return res.status(403).json({ error: `Permission Denied: Role '${req.user?.role}' cannot view parent contacts.` });
    }
    const schoolId = resolveTenantSchoolId(req, db);
    const guardians = buildEnrichedGuardiansForTenant(db, schoolId, {
      search: req.query.search as string | undefined,
      classGrade: req.query.classGrade as string | undefined,
      relation: req.query.relation as string | undefined,
    });
    const canExport = roles.some((r) => hasServerPermission(db, r, 'Student Passport', 'Export'));
    res.json({ success: true, total: guardians.length, canExport, guardians });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/guardians/export', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const norm = normalizeServerRoleName(req.user?.role || '');
    if (norm === 'student' || norm === 'parent') {
      return res.status(403).json({ error: 'Access Denied: Parents and Students cannot export parent contact directories.' });
    }
    const db = readServerDB();
    const roles = getEffectiveRolesForRequest(req, db);
    if (!roles.some((r) => hasServerPermission(db, r, 'Student Passport', 'Export'))) {
      return res.status(403).json({ error: `Permission Denied: Role '${req.user?.role}' lacks 'Export' permission for Parent Contacts.` });
    }
    const schoolId = resolveTenantSchoolId(req, db);
    const guardians = buildEnrichedGuardiansForTenant(db, schoolId, {
      search: req.query.search as string | undefined,
      classGrade: req.query.classGrade as string | undefined,
      relation: req.query.relation as string | undefined,
    });
    res.json({
      success: true,
      schoolName: db.schoolProfile?.schoolName || 'SchoolSoul Institution',
      generatedAt: new Date().toISOString(),
      total: guardians.length,
      guardians,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/guardians', requireAuth, requirePermission('Student Passport', 'Edit'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec: pgExec, failed } = getStudentsPgOr503(res);
    if (failed) return;
    const { fullName, relationship, phoneNumber, email, nationalId, residentialAddress, occupation, isPrimaryContact, isEmergencyContact, studentId, studentIds } = req.body;
    if (!fullName || !phoneNumber) {
      return res.status(400).json({ error: 'Guardian fullName and phoneNumber are required.' });
    }
    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const guardian = await v25StudentRepo.createGuardianTx(pgExec, schoolId, {
        fullName: String(fullName).trim(),
        relationship: relationship || 'Parent',
        phoneNumber: String(phoneNumber).trim(),
        email: email || '',
        nationalId: nationalId || '',
        residentialAddress: residentialAddress || '',
        occupation: occupation || '',
        isPrimaryContact: Boolean(isPrimaryContact),
        isEmergencyContact: Boolean(isEmergencyContact),
        studentId,
        linkedStudentIds: Array.isArray(studentIds) ? studentIds : studentId ? [studentId] : [],
      });
      return res.status(201).json({ success: true, guardian, storageEngine: 'POSTGRES_RELATIONAL' });
    }
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);

    const rawIds: string[] = Array.isArray(studentIds) ? studentIds : studentId ? [studentId] : [];
    const validIds = rawIds.filter((sid) =>
      (db.students || []).some((s: any) => (s.id === sid || s.studentId === sid) && belongsToTenant(s.schoolId, schoolId))
    );

    const now = new Date().toISOString();
    const guardian = {
      id: `gdn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      schoolId,
      studentId: validIds[0] || '',
      linkedStudentIds: validIds,
      fullName: String(fullName).trim(),
      relationship: relationship || 'Parent',
      phoneNumber: String(phoneNumber).trim(),
      email: email || '',
      nationalId: nationalId || '',
      residentialAddress: residentialAddress || '',
      occupation: occupation || '',
      isPrimaryContact: Boolean(isPrimaryContact),
      isEmergencyContact: isEmergencyContact !== false,
      createdAt: now,
      updatedAt: now,
    };
    if (!db.guardians) db.guardians = [];
    db.guardians.unshift(guardian);
    writeServerDB(db);
    res.status(201).json({ success: true, guardian });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/guardians/:guardianId', requireAuth, requirePermission('Student Passport', 'Edit'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const idx = (db.guardians || []).findIndex(
      (g: any) => g.id === req.params.guardianId && belongsToTenant(g.schoolId, schoolId)
    );
    if (idx === -1) return res.status(404).json({ error: 'Guardian contact not found in this school.' });

    const existing = db.guardians[idx];
    const nextLinkedIds = Array.isArray(req.body.linkedStudentIds)
      ? req.body.linkedStudentIds.filter((sid: string) =>
          (db.students || []).some((s: any) => s.id === sid && belongsToTenant(s.schoolId, schoolId))
        )
      : existing.linkedStudentIds || (existing.studentId ? [existing.studentId] : []);

    db.guardians[idx] = {
      ...existing,
      ...req.body,
      schoolId,
      linkedStudentIds: nextLinkedIds,
      studentId: nextLinkedIds[0] || existing.studentId || '',
      updatedAt: new Date().toISOString(),
    };
    writeServerDB(db);
    res.json({ success: true, guardian: db.guardians[idx] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/guardians/:guardianId', requireAuth, requirePermission('Student Passport', 'Edit'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const idx = (db.guardians || []).findIndex(
      (g: any) => g.id === req.params.guardianId && belongsToTenant(g.schoolId, schoolId)
    );
    if (idx === -1) return res.status(404).json({ error: 'Guardian contact not found in this school.' });
    db.guardians.splice(idx, 1);
    writeServerDB(db);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET single student 10-section 360-degree profile payload (Protected & ownership-enforced)
router.get('/:id', requireAuth, requireStudentReadOrSelf, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const { exec: pgExec, failed } = getStudentsPgOr503(res);
    if (failed) return;
    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const record = await v25StudentRepo.getStudentById(pgExec, schoolId, id);
      if (!record) return res.status(404).json({ error: 'Student Passport record not found in this school' });
      const normRole = normalizeServerRoleName(req.user?.role || '');
      if (normRole === 'student' || normRole === 'parent') {
        const allow = await v25StudentRepo.resolveAuthorizedStudentIdsForUser(pgExec, schoolId, {
          id: req.user!.id,
          role: req.user!.role,
          email: (req.user as any)?.email,
          fullName: req.user?.fullName,
        });
        if (!allow.has(String(record.student.id)) && !allow.has(String(record.student.studentId || ''))) {
          return res.status(403).json({ error: 'Access Denied: You may only view authorized student records.' });
        }
      }
      return res.json({ ...record, storageEngine: 'POSTGRES_RELATIONAL' });
    }
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);

    const student = (db.students || []).find(
      (s: any) => (s.id === id || s.studentId === id || s.admissionNumber === id) && belongsToTenant(s.schoolId, schoolId)
    );
    if (!student) return res.status(404).json({ error: 'Student Passport record not found in this school' });

    const normRole = normalizeServerRoleName(req.user?.role || '');
    const isRestrictedViewer = normRole === 'student' || normRole === 'parent';

    if (isRestrictedViewer) {
      const authorizedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
      const isAuthorized = authorizedIds.has(String(student.id)) || (student.studentId && authorizedIds.has(String(student.studentId)));
      if (!isAuthorized) {
        return res.status(403).json({
          error: normRole === 'student'
            ? 'Access Denied: You may only view your own student profile.'
            : 'Access Denied: You may only view profiles of children linked to your account.',
        });
      }
    }

    const guardians = (db.guardians || []).filter(
      (g: any) =>
        belongsToTenant(g.schoolId, schoolId) &&
        (g.studentId === student.id || (Array.isArray(g.linkedStudentIds) && g.linkedStudentIds.includes(student.id)))
    );
    const classLogs = (db.classAssignmentLogs || []).filter((c: any) => c.studentId === student.id);
    const subjectEnrolments = (db.subjectEnrolments || []).filter(
      (e: any) => belongsToTenant(e.schoolId, schoolId) && (e.studentId === student.id || e.studentId === student.studentId)
    );
    const combinationEnrolments = (db.combinationEnrolments || []).filter(
      (c: any) => belongsToTenant(c.schoolId, schoolId) && (c.studentId === student.id || c.studentId === student.studentId)
    );
    const attendanceHistory = (db.studentAttendance || [])
      .filter((a: any) => belongsToTenant(a.schoolId, schoolId) && (a.studentId === student.id || a.studentId === student.studentId))
      .sort((a: any, b: any) => String(b.date || '').localeCompare(String(a.date || '')));

    const attendanceSummary = {
      state: attendanceHistory.length > 0 ? 'AVAILABLE' : 'NOT_RECORDED',
      totalDays: attendanceHistory.length,
      present: attendanceHistory.filter((a: any) => a.status === 'Present').length,
      absent: attendanceHistory.filter((a: any) => a.status === 'Absent').length,
      late: attendanceHistory.filter((a: any) => a.status === 'Late').length,
      authorisedAbsence: attendanceHistory.filter((a: any) => a.status === 'Authorised Absence').length,
      attendanceRate:
        attendanceHistory.length > 0
          ? Math.round(
              (attendanceHistory.filter((a: any) => a.status === 'Present' || a.status === 'Late' || a.status === 'Authorised Absence').length /
                attendanceHistory.length) *
                100
            )
          : null,
    };

    const examResults = (db.studentMarks || []).filter(
      (m: any) => belongsToTenant(m.schoolId, schoolId) && (m.studentId === student.id || m.studentId === student.studentId)
    );

    const feeAccount =
      (db.studentFeeAccounts || []).find(
        (f: any) => belongsToTenant(f.schoolId, schoolId) && (f.studentId === student.id || f.studentId === student.studentId)
      ) || null;
    const paymentHistory = (db.paymentRecords || []).filter(
      (p: any) =>
        belongsToTenant(p.schoolId, schoolId) &&
        p.ledgerScope !== 'SAAS_SUBSCRIPTION' &&
        (p.studentId === student.id || p.studentId === student.studentId)
    );
    const feeReceipts = (db.feeReceipts || []).filter(
      (r: any) => belongsToTenant(r.schoolId, schoolId) && (r.studentId === student.id || r.studentId === student.studentId)
    );
    const reportCards = (db.reportCards || []).filter(
      (rc: any) => belongsToTenant(rc.schoolId, schoolId) && (rc.studentId === student.id || rc.studentId === student.studentId)
    );
    const documents = (db.studentDocuments || []).filter(
      (d: any) => (!d.schoolId || belongsToTenant(d.schoolId, schoolId)) && d.studentId === student.id
    );
    const notes = (db.studentNotes || [])
      .filter((n: any) => (!n.schoolId || belongsToTenant(n.schoolId, schoolId)) && n.studentId === student.id && (!isRestrictedViewer || !n.isConfidential));
    const timeline = (db.studentTimeline || [])
      .filter((t: any) => (!t.schoolId || belongsToTenant(t.schoolId, schoolId)) && t.studentId === student.id)
      .sort((a: any, b: any) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    const digitalId = (db.digitalIdCards || []).find(
      (d: any) => (!d.schoolId || belongsToTenant(d.schoolId, schoolId)) && d.studentId === student.id
    );

    res.json({
      student,
      guardians,
      classLogs,
      subjectEnrolments,
      combinationEnrolments,
      attendanceHistory,
      attendanceSummary,
      examResults,
      feeAccount,
      paymentHistory,
      feeReceipts,
      reportCards,
      documents,
      notes,
      timeline,
      digitalId: digitalId || null,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST create student directly with strict duplicate detection
router.post(
  '/',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Director of Studies (DOS)', 'Academic Administrator', 'Teacher', 'Registrar'),
  requirePermission('Student Passport', 'Create'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const data = req.body;
      if (!data.firstName || !data.lastName || !data.classGrade) {
        return res.status(400).json({ error: 'First name, last name, and class grade are required.' });
      }
      const { exec: pgExec, failed } = getStudentsPgOr503(res);
      if (failed) return;
      if (pgExec) {
        const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
        const year = new Date().getFullYear();
        const fullName = `${data.firstName} ${data.middleName ? data.middleName + ' ' : ''}${data.lastName}`.trim();
        const stuId = `stu-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
        const studentIdCode = data.studentId || `LIN-${year}-${Math.floor(1000 + Math.random() * 9000)}`;
        const admissionNumber = data.admissionNumber
          ? String(data.admissionNumber).trim().toUpperCase()
          : `ADM-${year}-${Math.floor(1000 + Math.random() * 9000)}`;
        const studentPayload = {
          id: stuId,
          schoolId,
          studentId: studentIdCode,
          admissionNumber,
          firstName: String(data.firstName).trim(),
          middleName: data.middleName ? String(data.middleName).trim() : '',
          lastName: String(data.lastName).trim(),
          fullName,
          gender: data.gender || 'Male',
          dateOfBirth: data.dateOfBirth || '',
          classGrade: data.classGrade,
          stream: data.stream || 'A',
          residenceType: data.residenceType || 'Day',
          status: data.status || 'Active',
        };
        const guardianPayload = data.guardianName
          ? {
              id: `gdn-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
              fullName: String(data.guardianName).trim(),
              phoneNumber: String(data.guardianPhone || '').trim(),
              email: data.guardianEmail || '',
              relationship: data.guardianRelationship || 'Parent',
              isPrimaryContact: true,
            }
          : null;
        try {
          const saved = await v25StudentRepo.createStudentTx(pgExec, schoolId, studentPayload, guardianPayload, {
            userId: req.user?.id,
            username: req.user?.username,
            userRole: req.user?.role,
          });
          return res.status(201).json({ success: true, ...saved, storageEngine: 'POSTGRES_RELATIONAL' });
        } catch (err: any) {
          return res.status(err?.status || 500).json({ error: err.message, code: err.code });
        }
      }

      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const year = new Date().getFullYear();
      const fullName = `${data.firstName} ${data.middleName ? data.middleName + ' ' : ''}${data.lastName}`.trim();

      const dupCheck = findDuplicateStudent(db, schoolId, {
        studentId: data.studentId,
        admissionNumber: data.admissionNumber,
        nationalIdOrBirthCert: data.nationalIdOrBirthCert,
        fullName,
        dateOfBirth: data.dateOfBirth,
      });

      if (dupCheck && !data.allowDuplicate) {
        return res.status(409).json({
          error: dupCheck.reason,
          duplicate: dupCheck.match,
          code: 'DUPLICATE_STUDENT',
        });
      }

      const studentId = data.studentId || `LIN-${year}-${Math.floor(1000 + Math.random() * 9000)}`;
      const admissionNumber = data.admissionNumber
        ? String(data.admissionNumber).trim().toUpperCase()
        : generateUniqueAdmissionNumber(db, schoolId, year);
      const qrVerificationHash = `UGA-SCH-${year}-${studentId}-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;

      const now = new Date().toISOString();
      const newStudent = {
        id: 'stu-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
        schoolId,
        studentId,
        admissionNumber,
        firstName: String(data.firstName).trim(),
        middleName: data.middleName ? String(data.middleName).trim() : '',
        lastName: String(data.lastName).trim(),
        fullName,
        gender: data.gender || 'Male',
        dateOfBirth: data.dateOfBirth || '',
        bloodGroup: data.bloodGroup || '',
        nationality: data.nationality || 'Ugandan',
        nationalIdOrBirthCert: data.nationalIdOrBirthCert || '',
        religion: data.religion || '',
        primaryLanguage: data.primaryLanguage || 'English',
        photoUrl: data.photoUrl || '',
        classGrade: data.classGrade,
        stream: data.stream || 'A',
        houseOrDorm: data.houseOrDorm || '',
        residenceType: data.residenceType || 'Day',
        enrolmentDate: data.enrolmentDate || now.split('T')[0],
        status: data.status || 'Active',
        previousSchool: data.previousSchool || { name: 'N/A', lastGradePassed: 'N/A' },
        medicalInfo: data.medicalInfo || { allergies: 'None' },
        specialNeeds: data.specialNeeds || '',
        qrVerificationHash,
        createdAt: now,
        updatedAt: now,
      };

      if (!db.students) db.students = [];
      db.students.unshift(newStudent);

      if (data.guardianName && data.guardianPhone) {
        if (!db.guardians) db.guardians = [];
        db.guardians.push({
          id: 'gdn-' + Date.now(),
          schoolId,
          studentId: newStudent.id,
          fullName: String(data.guardianName).trim(),
          relationship: data.guardianRelationship || 'Parent',
          phoneNumber: String(data.guardianPhone).trim(),
          email: data.guardianEmail || '',
          nationalId: data.guardianNin || '',
          residentialAddress: data.guardianAddress || '',
          isPrimaryContact: true,
          isEmergencyContact: true,
          createdAt: now,
          updatedAt: now,
        });
      }

      if (!db.studentTimeline) db.studentTimeline = [];
      db.studentTimeline.unshift({
        id: 'timeline-' + Date.now(),
        studentId: newStudent.id,
        eventType: 'ENROLMENT',
        title: 'Student Passport Created',
        description: `Registered student ${newStudent.fullName} (${newStudent.admissionNumber}) in ${newStudent.classGrade}`,
        performedBy: data.operatorUsername || req.user?.username || 'Registrar',
        timestamp: now,
      });

      if (!db.auditLogs) db.auditLogs = [];
      db.auditLogs.unshift({
        id: 'audit-' + Date.now(),
        schoolId,
        timestamp: now,
        userId: data.operatorUserId || req.user?.id || 'registrar',
        username: data.operatorUsername || req.user?.username || 'Registrar',
        userRole: req.user?.role || 'Registrar',
        action: 'STUDENT_CREATE',
        details: `Created student passport for ${newStudent.fullName} (${newStudent.admissionNumber})`,
      });

      writeServerDB(db);
      res.status(201).json({ success: true, student: newStudent });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }
);

// PUT update student profile (Protected)
router.put(
  '/:id',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Director of Studies (DOS)', 'Academic Administrator', 'Teacher', 'Registrar'),
  requirePermission('Student Passport', 'Edit'),
  (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const updates = req.body;
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);

      const index = (db.students || []).findIndex((s: any) => s.id === id);
      if (index === -1) return res.status(404).json({ error: 'Student not found' });

      const existing = db.students[index];
      if (!belongsToTenant(existing.schoolId, schoolId)) {
        return res.status(403).json({ error: 'Access denied: cannot modify student from another school.' });
      }

      if (updates.admissionNumber && updates.admissionNumber !== existing.admissionNumber) {
        const admUpper = String(updates.admissionNumber).trim().toUpperCase();
        const dup = db.students.find(
          (s: any) => s.id !== existing.id && belongsToTenant(s.schoolId, schoolId) && String(s.admissionNumber || '').toUpperCase() === admUpper
        );
        if (dup) {
          return res.status(409).json({ error: `Admission number "${admUpper}" is already in use by ${dup.fullName}.` });
        }
      }

      const fullName = `${updates.firstName || existing.firstName} ${
        updates.middleName !== undefined ? (updates.middleName ? updates.middleName + ' ' : '') : existing.middleName ? existing.middleName + ' ' : ''
      }${updates.lastName || existing.lastName}`.trim();

      const updated = {
        ...existing,
        ...updates,
        schoolId: existing.schoolId,
        fullName,
        updatedAt: new Date().toISOString(),
      };

      db.students[index] = updated;

      db.studentTimeline.unshift({
        id: 'timeline-' + Date.now(),
        studentId: updated.id,
        eventType: 'STATUS_CHANGE',
        title: 'Passport Record Updated',
        description: `Updated profile details for ${updated.fullName}`,
        performedBy: updates.operatorUsername || req.user?.username || 'Registrar',
        timestamp: new Date().toISOString(),
      });

      db.auditLogs.unshift({
        id: 'audit-' + Date.now(),
        schoolId,
        timestamp: new Date().toISOString(),
        userId: updates.operatorUserId || req.user?.id || 'registrar',
        username: updates.operatorUsername || req.user?.username || 'Registrar',
        userRole: req.user?.role || 'Registrar',
        action: 'STUDENT_UPDATE',
        details: `Updated student passport for ${updated.fullName}`,
      });

      writeServerDB(db);
      res.json({ success: true, student: updated });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }
);

// POST Guardians CRUD (Multiple guardians & emergency contacts)
router.post('/:id/guardians', requireAuth, requirePermission('Student Passport', 'Edit'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const student = (db.students || []).find((s: any) => s.id === req.params.id && belongsToTenant(s.schoolId, schoolId));
    if (!student) return res.status(404).json({ error: 'Student not found in this school' });

    const { fullName, relationship, phoneNumber, email, nationalId, residentialAddress, occupation, isPrimaryContact, isEmergencyContact } = req.body;
    if (!fullName || !phoneNumber) return res.status(400).json({ error: 'Guardian fullName and phoneNumber are required.' });

    const now = new Date().toISOString();
    const guardian = {
      id: `gdn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      schoolId,
      studentId: student.id,
      fullName: String(fullName).trim(),
      relationship: relationship || 'Parent',
      phoneNumber: String(phoneNumber).trim(),
      email: email || '',
      nationalId: nationalId || '',
      residentialAddress: residentialAddress || '',
      occupation: occupation || '',
      isPrimaryContact: Boolean(isPrimaryContact),
      isEmergencyContact: isEmergencyContact !== false,
      createdAt: now,
      updatedAt: now,
    };
    if (!db.guardians) db.guardians = [];
    db.guardians.push(guardian);
    writeServerDB(db);
    res.status(201).json({ success: true, guardian });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id/guardians/:guardianId', requireAuth, requirePermission('Student Passport', 'Edit'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const idx = (db.guardians || []).findIndex(
      (g: any) => g.id === req.params.guardianId && g.studentId === req.params.id && belongsToTenant(g.schoolId, schoolId)
    );
    if (idx === -1) return res.status(404).json({ error: 'Guardian record not found.' });
    db.guardians[idx] = { ...db.guardians[idx], ...req.body, schoolId, studentId: req.params.id, updatedAt: new Date().toISOString() };
    writeServerDB(db);
    res.json({ success: true, guardian: db.guardians[idx] });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id/guardians/:guardianId', requireAuth, requirePermission('Student Passport', 'Edit'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const idx = (db.guardians || []).findIndex(
      (g: any) => g.id === req.params.guardianId && g.studentId === req.params.id && belongsToTenant(g.schoolId, schoolId)
    );
    if (idx === -1) return res.status(404).json({ error: 'Guardian record not found.' });
    db.guardians.splice(idx, 1);
    writeServerDB(db);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT update student status (Protected)
router.put(
  '/:id/status',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Director of Studies (DOS)', 'Academic Administrator'),
  (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const { status, reason, operatorUserId, operatorUsername } = req.body;
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);

      const student = (db.students || []).find((s: any) => s.id === id && belongsToTenant(s.schoolId, schoolId));
      if (!student) return res.status(404).json({ error: 'Student not found in this school' });

      const prevStatus = student.status;
      student.status = status;
      student.updatedAt = new Date().toISOString();

      db.studentTimeline.unshift({
        id: 'timeline-' + Date.now(),
        studentId: student.id,
        eventType: 'STATUS_CHANGE',
        title: `Status Changed to ${status}`,
        description: `Status changed from ${prevStatus} to ${status}. ${reason ? 'Reason: ' + reason : ''}`,
        performedBy: operatorUsername || req.user?.username || 'Headteacher',
        timestamp: new Date().toISOString(),
      });

      db.auditLogs.unshift({
        id: 'audit-' + Date.now(),
        schoolId,
        timestamp: new Date().toISOString(),
        userId: operatorUserId || req.user?.id || 'headteacher',
        username: operatorUsername || req.user?.username || 'Headteacher',
        userRole: req.user?.role || 'Headteacher',
        action: 'STUDENT_STATUS_CHANGE',
        details: `Changed student status for ${student.fullName} from ${prevStatus} to ${status}`,
      });

      writeServerDB(db);
      res.json({ success: true, student });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }
);

// POST bulk student promotion / transfer / graduation / withdrawal (preserving historical records)
router.post(
  '/promote',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Director of Studies (DOS)', 'Academic Administrator', 'Registrar'),
  requirePermission('Student Passport', 'Edit'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { studentIds, action, targetClass, targetStream, academicYear, reason } = req.body;
      if (!Array.isArray(studentIds) || studentIds.length === 0 || !action) {
        return res.status(400).json({ error: 'studentIds array and action (PROMOTE|TRANSFER|GRADUATE|WITHDRAW) are required.' });
      }
      const { exec: pgExec, failed } = getStudentsPgOr503(res);
      if (failed) return;
      if (pgExec) {
        const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
        const students = await v25StudentRepo.promoteOrTransferTx(
          pgExec,
          schoolId,
          { studentIds, action, targetClass, targetStream, academicYear, reason },
          { userId: req.user?.id, username: req.user?.username, userRole: req.user?.role }
        );
        return res.json({ success: true, count: students.length, students, storageEngine: 'POSTGRES_RELATIONAL' });
      }
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const now = new Date().toISOString();
      const updatedStudents: any[] = [];

      for (const sid of studentIds) {
        const student = (db.students || []).find(
          (s: any) => (s.id === sid || s.studentId === sid) && belongsToTenant(s.schoolId, schoolId)
        );
        if (!student) continue;

        const prevClass = student.classGrade;
        const prevStream = student.stream;

        if (action === 'PROMOTE' || action === 'TRANSFER') {
          if (!targetClass) continue;
          student.classGrade = targetClass;
          if (targetStream) student.stream = targetStream;
          if (action === 'TRANSFER') student.status = 'Active';
        } else if (action === 'GRADUATE') {
          student.status = 'Graduated';
        } else if (action === 'WITHDRAW') {
          student.status = 'Withdrawn';
        } else if (action === 'TRANSFER_OUT') {
          student.status = 'Transferred Out';
        }
        student.updatedAt = now;

        db.classAssignmentLogs.unshift({
          id: `classlog-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          schoolId,
          studentId: student.id,
          previousClass: prevClass,
          newClass: student.classGrade,
          previousStream: prevStream,
          newStream: student.stream,
          academicYear: academicYear || String(new Date().getFullYear()),
          reason: reason || `Bulk ${action}`,
          assignedBy: req.user?.fullName || req.user?.username || 'Academic Admin',
          timestamp: now,
        });

        db.studentTimeline.unshift({
          id: `timeline-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          studentId: student.id,
          eventType: action === 'PROMOTE' || action === 'TRANSFER' ? 'CLASS_ASSIGNMENT' : 'STATUS_CHANGE',
          title: `Student ${action.toLowerCase()}`,
          description: `${action}: ${prevClass} (${prevStream}) -> ${student.classGrade} (${student.stream}) [Status: ${student.status}]. ${reason || ''}`,
          performedBy: req.user?.username || 'Academic Admin',
          timestamp: now,
        });

        updatedStudents.push(student);
      }

      db.auditLogs.unshift({
        id: 'audit-' + Date.now(),
        schoolId,
        timestamp: now,
        userId: req.user?.id || 'admin',
        username: req.user?.username || 'admin',
        userRole: req.user?.role || 'Administrator',
        action: `BULK_STUDENT_${action}`,
        details: `Executed ${action} on ${updatedStudents.length} learner(s)${targetClass ? ` -> ${targetClass}` : ''}. Historical exam, attendance, and fee records preserved.`,
      });

      writeServerDB(db);
      res.json({ success: true, count: updatedStudents.length, students: updatedStudents });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }
);

// POST class assignment / stream transfer (Protected)
router.post(
  '/:id/class-transfer',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Director of Studies (DOS)', 'Academic Administrator', 'Registrar'),
  (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const { newClass, newStream, academicYear, reason, operatorUserId, operatorUsername } = req.body;
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);

      const student = (db.students || []).find((s: any) => s.id === id && belongsToTenant(s.schoolId, schoolId));
      if (!student) return res.status(404).json({ error: 'Student not found in this school' });

      const previousClass = student.classGrade;
      const previousStream = student.stream;

      student.classGrade = newClass;
      if (newStream) student.stream = newStream;
      student.updatedAt = new Date().toISOString();

      const logItem = {
        id: 'classlog-' + Date.now(),
        schoolId,
        studentId: student.id,
        previousClass,
        newClass,
        previousStream,
        newStream: newStream || previousStream,
        academicYear: academicYear || String(new Date().getFullYear()),
        reason: reason || 'Academic Promotion/Transfer',
        assignedBy: operatorUsername || req.user?.username || 'Registrar',
        timestamp: new Date().toISOString(),
      };

      db.classAssignmentLogs.unshift(logItem);
      db.studentTimeline.unshift({
        id: 'timeline-' + Date.now(),
        studentId: student.id,
        eventType: 'CLASS_ASSIGNMENT',
        title: 'Class/Stream Reassigned',
        description: `Transferred from ${previousClass} (${previousStream}) to ${newClass} (${newStream || previousStream}). Reason: ${reason || 'Regular Promotion'}`,
        performedBy: operatorUsername || req.user?.username || 'Registrar',
        timestamp: new Date().toISOString(),
      });

      db.auditLogs.unshift({
        id: 'audit-' + Date.now(),
        schoolId,
        timestamp: new Date().toISOString(),
        userId: operatorUserId || req.user?.id || 'registrar',
        username: operatorUsername || req.user?.username || 'Registrar',
        userRole: req.user?.role || 'Registrar',
        action: 'CLASS_TRANSFER',
        details: `Reassigned class for ${student.fullName} to ${newClass} ${newStream || ''}`,
      });

      writeServerDB(db);
      res.json({ success: true, student, classLog: logItem });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }
);

// POST upload document attachment (Protected with RBAC/ownership + MIME/size validation)
const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

router.post('/:id/documents', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const { title, category, fileType, fileData, fileName, fileSize, operatorUserId, operatorUsername } = req.body || {};
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);

    const student = (db.students || []).find((s: any) => s.id === id && belongsToTenant(s.schoolId, schoolId));
    if (!student) return res.status(404).json({ error: 'Student not found in this school' });

    const normRole = normalizeServerRoleName(req.user?.role || '');
    if (normRole === 'parent' || normRole === 'student') {
      const authorizedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
      if (!authorizedIds.has(String(student.id)) && (!student.studentId || !authorizedIds.has(String(student.studentId)))) {
        return res.status(403).json({ error: 'Access Denied: You can only upload documents for authorized linked student records.' });
      }
    }

    const safeMime = String(fileType || 'application/pdf').toLowerCase().trim();
    if (!ALLOWED_DOC_MIMES.has(safeMime)) {
      return res.status(400).json({ error: `Unsupported or disallowed file type '${safeMime}'. Allowed: PDF, JPEG, PNG, WEBP, TXT, DOC, DOCX.` });
    }
    const maxBytes = 10 * 1024 * 1024;
    if (Number(fileSize || 0) > maxBytes || (typeof fileData === 'string' && fileData.length > Math.ceil(maxBytes * 1.4))) {
      return res.status(413).json({ error: 'File exceeds maximum permitted size of 10MB.' });
    }

    const safeFileName = String(fileName || 'document.pdf').replace(/[\\/:*?"<>|]/g, '_').slice(0, 180);
    const now = new Date().toISOString();
    const newDoc = {
      id: 'doc-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
      schoolId,
      studentId: student.id,
      title: String(title || safeFileName || 'Student Document').slice(0, 160),
      category: String(category || 'Other').slice(0, 60),
      fileType: safeMime,
      fileData: fileData || '',
      fileName: safeFileName,
      fileSize: Number(fileSize || 0),
      verificationStatus: 'Pending',
      uploadedBy: operatorUsername || req.user?.username || 'Registrar',
      uploadedByUserId: req.user?.id || 'unknown',
      uploadedAt: now,
    };

    if (!Array.isArray(db.studentDocuments)) db.studentDocuments = [];
    db.studentDocuments.unshift(newDoc);
    if (!Array.isArray(db.studentTimeline)) db.studentTimeline = [];
    db.studentTimeline.unshift({
      id: 'timeline-' + Date.now(),
      schoolId,
      studentId: student.id,
      eventType: 'DOCUMENT_UPLOAD',
      title: `Document Uploaded: ${newDoc.category}`,
      description: `Uploaded file ${newDoc.fileName} (${newDoc.title})`,
      performedBy: newDoc.uploadedBy,
      timestamp: now,
    });

    if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
    db.auditLogs.unshift({
      id: 'audit-' + Date.now(),
      schoolId,
      timestamp: now,
      userId: operatorUserId || req.user?.id || 'registrar',
      username: newDoc.uploadedBy,
      userRole: req.user?.role || 'Registrar',
      action: 'DOCUMENT_UPLOAD',
      details: `Uploaded ${newDoc.category} (${newDoc.fileName}) for student ${student.fullName}`,
    });

    writeServerDB(db);
    res.json({ success: true, document: newDoc });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT verify or reject document (Protected)
router.put(
  '/:id/documents/:docId/verify',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Director of Studies (DOS)', 'Academic Administrator', 'Registrar'),
  (req: AuthenticatedRequest, res) => {
    try {
      const { id, docId } = req.params;
      const { verificationStatus, operatorUserId, operatorUsername } = req.body || {};
      const allowedStatuses = ['Pending', 'Verified', 'Rejected'];
      if (!allowedStatuses.includes(String(verificationStatus || ''))) {
        return res.status(400).json({ error: 'verificationStatus must be Pending, Verified, or Rejected.' });
      }
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);

      const student = (db.students || []).find((s: any) => s.id === id && belongsToTenant(s.schoolId, schoolId));
      if (!student) return res.status(404).json({ error: 'Student not found in this school' });

      const doc = (db.studentDocuments || []).find(
        (d: any) => d.id === docId && d.studentId === id && (!d.schoolId || belongsToTenant(d.schoolId, schoolId))
      );
      if (!doc) return res.status(404).json({ error: 'Document not found' });

      doc.verificationStatus = verificationStatus;
      doc.verifiedBy = operatorUsername || req.user?.username || 'Registrar';
      doc.verifiedAt = new Date().toISOString();

      db.studentTimeline.unshift({
        id: 'timeline-' + Date.now(),
        schoolId,
        studentId: id,
        eventType: 'DOCUMENT_VERIFIED',
        title: `Document ${verificationStatus}: ${doc.title}`,
        description: `Document ${doc.title} (${doc.category}) was ${String(verificationStatus).toLowerCase()} by ${doc.verifiedBy}`,
        performedBy: doc.verifiedBy,
        timestamp: new Date().toISOString(),
      });

      db.auditLogs.unshift({
        id: 'audit-' + Date.now(),
        schoolId,
        timestamp: new Date().toISOString(),
        userId: operatorUserId || req.user?.id || 'registrar',
        username: doc.verifiedBy,
        userRole: req.user?.role || 'Registrar',
        action: 'DOCUMENT_VERIFY',
        details: `Set verification status of ${doc.title} to ${verificationStatus}`,
      });

      writeServerDB(db);
      res.json({ success: true, document: doc });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }
);

// POST add confidential/general student note (Protected — staff only)
router.post(
  '/:id/notes',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Director of Studies (DOS)', 'Academic Administrator', 'Registrar', 'Teacher', 'Matron', 'Nurse', 'Counsellor', 'Discipline Master'),
  (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const { category, note, isConfidential, authorId, authorName } = req.body || {};
    if (!note || !String(note).trim()) {
      return res.status(400).json({ error: 'note text is required.' });
    }
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);

    const student = (db.students || []).find((s: any) => s.id === id && belongsToTenant(s.schoolId, schoolId));
    if (!student) return res.status(404).json({ error: 'Student not found in this school' });

    const newNote = {
      id: 'note-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
      schoolId,
      studentId: student.id,
      category: category || 'General',
      note,
      authorId: authorId || req.user?.id || 'usr-1',
      authorName: authorName || req.user?.username || 'Staff Member',
      isConfidential: Boolean(isConfidential),
      createdAt: new Date().toISOString(),
    };

    db.studentNotes.unshift(newNote);
    db.studentTimeline.unshift({
      id: 'timeline-' + Date.now(),
      studentId: student.id,
      eventType: 'NOTE_ADDED',
      title: `Staff Note Added (${category})`,
      description: `${isConfidential ? '[Confidential] ' : ''}${String(note).substring(0, 80)}`,
      performedBy: newNote.authorName,
      timestamp: new Date().toISOString(),
    });

    db.auditLogs.unshift({
      id: 'audit-' + Date.now(),
      schoolId,
      timestamp: new Date().toISOString(),
      userId: newNote.authorId,
      username: newNote.authorName,
      userRole: req.user?.role || 'Teacher',
      action: 'NOTE_ADD',
      details: `Added ${category} note for student ${student.fullName}`,
    });

    writeServerDB(db);
    res.json({ success: true, note: newNote });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST generate / reissue Digital ID Card (Protected)
router.post('/:id/digital-id', requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Registrar'), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const { operatorUserId, operatorUsername, expiresAt } = req.body;
    const { exec: pgExec, failed } = getStudentsPgOr503(res);
    if (failed) return;
    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const digitalId = await v25StudentRepo.issueDigitalIdTx(pgExec, schoolId, id, expiresAt, {
        userId: operatorUserId || req.user?.id,
        username: operatorUsername || req.user?.username,
        userRole: req.user?.role,
      });
      if (!digitalId) return res.status(404).json({ error: 'Student not found in this school' });
      return res.json({ success: true, digitalId, storageEngine: 'POSTGRES_RELATIONAL' });
    }
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);

    const student = (db.students || []).find((s: any) => s.id === id && belongsToTenant(s.schoolId, schoolId));
    if (!student) return res.status(404).json({ error: 'Student not found in this school' });

    const year = new Date().getFullYear();
    const cardSerialNumber = `ID-${year}-${Math.floor(100000 + Math.random() * 900000)}`;
    const qrPayload = JSON.stringify({
      schoolId,
      studentId: student.studentId,
      admissionNo: student.admissionNumber,
      name: student.fullName,
      grade: student.classGrade,
      stream: student.stream,
      status: student.status,
      hash: student.qrVerificationHash,
    });

    const newIdCard = {
      id: 'id-' + Date.now(),
      schoolId,
      studentId: student.id,
      cardSerialNumber,
      qrPayload,
      issuedAt: new Date().toISOString(),
      expiresAt: `${year + 1}-12-31`,
      status: 'Active',
      issuedBy: operatorUsername || req.user?.username || 'Registrar',
    };

    db.digitalIdCards = (db.digitalIdCards || []).filter((c: any) => c.studentId !== student.id);
    db.digitalIdCards.unshift(newIdCard);

    db.studentTimeline.unshift({
      id: 'timeline-' + Date.now(),
      studentId: student.id,
      eventType: 'ID_ISSUED',
      title: 'Digital ID Card Issued',
      description: `Issued ID serial #${cardSerialNumber} valid through ${newIdCard.expiresAt}`,
      performedBy: newIdCard.issuedBy,
      timestamp: new Date().toISOString(),
    });

    db.auditLogs.unshift({
      id: 'audit-' + Date.now(),
      schoolId,
      timestamp: new Date().toISOString(),
      userId: operatorUserId || req.user?.id || 'registrar',
      username: newIdCard.issuedBy,
      userRole: req.user?.role || 'Registrar',
      action: 'DIGITAL_ID_GENERATE',
      details: `Issued Digital ID Card #${cardSerialNumber} for ${student.fullName}`,
    });

    writeServerDB(db);
    res.json({ success: true, digitalId: newIdCard });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST validated bulk spreadsheet/CSV import with strict duplicate & tenant enforcement
router.post(
  '/bulk-import',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Academic Administrator', 'Registrar'),
  requirePermission('Student Passport', 'Create'),
  (req: AuthenticatedRequest, res) => {
    try {
      const { records, operatorUserId, operatorUsername } = req.body;
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);

      if (!Array.isArray(records) || records.length === 0) {
        return res.status(400).json({ error: 'No student records provided for import' });
      }

      if (!db.students) db.students = [];
      if (!db.guardians) db.guardians = [];

      const importedStudents: any[] = [];
      const errors: Array<{ row: number; name?: string; reason: string }> = [];
      const year = new Date().getFullYear();

      for (let i = 0; i < records.length; i++) {
        const rec = records[i];
        const firstName = String(rec.firstName || '').trim();
        const lastName = String(rec.lastName || '').trim();
        const classGrade = String(rec.classGrade || '').trim();
        const fullName = `${firstName} ${rec.middleName ? String(rec.middleName).trim() + ' ' : ''}${lastName}`.trim();

        if (!firstName || !lastName || !classGrade) {
          errors.push({ row: i + 1, name: fullName || 'Unknown', reason: 'Missing required firstName, lastName, or classGrade.' });
          continue;
        }

        const dup = findDuplicateStudent(db, schoolId, {
          studentId: rec.studentId,
          admissionNumber: rec.admissionNumber,
          nationalIdOrBirthCert: rec.nationalIdOrBirthCert,
          fullName,
          dateOfBirth: rec.dateOfBirth,
        });
        if (dup) {
          errors.push({ row: i + 1, name: fullName, reason: dup.reason });
          continue;
        }

        const studentId = rec.studentId ? String(rec.studentId).trim() : `LIN-${year}-${Math.floor(1000 + Math.random() * 9000)}`;
        const admissionNumber = rec.admissionNumber
          ? String(rec.admissionNumber).trim().toUpperCase()
          : generateUniqueAdmissionNumber(db, schoolId, year);
        const qrVerificationHash = `UGA-SCH-${year}-${studentId}-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;

        const now = new Date().toISOString();
        const newStudent = {
          id: 'stu-' + Date.now() + '-' + i + '-' + Math.random().toString(36).substring(2, 5),
          schoolId,
          studentId,
          admissionNumber,
          firstName,
          middleName: rec.middleName ? String(rec.middleName).trim() : '',
          lastName,
          fullName,
          gender: rec.gender || 'Male',
          dateOfBirth: rec.dateOfBirth || '',
          nationality: rec.nationality || 'Ugandan',
          nationalIdOrBirthCert: rec.nationalIdOrBirthCert || '',
          classGrade,
          stream: rec.stream || 'A',
          residenceType: rec.residenceType || 'Day',
          enrolmentDate: rec.enrolmentDate || now.split('T')[0],
          status: 'Active',
          qrVerificationHash,
          createdAt: now,
          updatedAt: now,
        };

        db.students.unshift(newStudent);
        importedStudents.push(newStudent);

        if (rec.guardianName && rec.guardianPhone) {
          db.guardians.push({
            id: 'gdn-' + Date.now() + '-' + i,
            schoolId,
            studentId: newStudent.id,
            fullName: String(rec.guardianName).trim(),
            relationship: rec.guardianRelationship || 'Parent',
            phoneNumber: String(rec.guardianPhone).trim(),
            nationalId: rec.guardianNin || '',
            residentialAddress: rec.guardianAddress || 'Uganda',
            isPrimaryContact: true,
            isEmergencyContact: true,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      db.auditLogs.unshift({
        id: 'audit-' + Date.now(),
        schoolId,
        timestamp: new Date().toISOString(),
        userId: operatorUserId || req.user?.id || 'registrar',
        username: operatorUsername || req.user?.username || 'Registrar',
        userRole: req.user?.role || 'Registrar',
        action: 'STUDENT_BULK_IMPORT',
        details: `Bulk imported ${importedStudents.length} learner(s); skipped ${errors.length} duplicate/invalid row(s).`,
      });

      writeServerDB(db);
      res.json({
        success: true,
        count: importedStudents.length,
        importedCount: importedStudents.length,
        skippedCount: errors.length,
        errors,
        students: importedStudents,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }
);

// POST revoke active Digital ID / QR code (Protected — V25)
router.post('/:id/qr-revoke', requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Registrar', 'Security'), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const reason = String(req.body?.reason || 'Revoked by school administration').trim();
    const { exec: pgExec, failed } = getStudentsPgOr503(res);
    if (failed) return;
    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const revoked = await v25StudentRepo.revokeDigitalIdTx(pgExec, schoolId, id, reason, {
        userId: req.user?.id,
        username: req.user?.username,
        userRole: req.user?.role,
      });
      return res.json({ success: true, revokedCount: revoked.length, cards: revoked, storageEngine: 'POSTGRES_RELATIONAL' });
    }
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    let count = 0;
    for (const c of db.digitalIdCards || []) {
      if (c.studentId === id && belongsToTenant(c.schoolId, schoolId) && c.status === 'Active') {
        c.status = 'Revoked';
        c.revokedAt = new Date().toISOString();
        c.revokedReason = reason;
        count++;
      }
    }
    writeServerDB(db);
    res.json({ success: true, revokedCount: count });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST verify QR payload or Student ID (Rate Limited terminal scan, enforces expiry & revocation)
router.post('/verify-qr', rateLimiter(60, 60000), async (req: AuthenticatedRequest, res) => {
  try {
    const { qrString, studentId } = req.body;
    const { exec: pgExec, failed } = getStudentsPgOr503(res);
    if (failed) return;
    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const result = await v25StudentRepo.verifyQr(pgExec, schoolId, qrString, studentId);
      if (!result) {
        return res.status(404).json({ verified: false, message: 'No student record matches the scanned QR code or ID.' });
      }
      return res.json({ ...result, storageEngine: 'POSTGRES_RELATIONAL', message: result.verified ? 'Student Identity Verified Successfully' : result.reason || `Warning: ${result.status}` });
    }
    const db = readServerDB();
    const schoolId = req.user?.schoolId ? resolveTenantSchoolId(req, db) : db.schoolProfile?.id;

    const pool = (db.students || []).filter((s: any) => !schoolId || belongsToTenant(s.schoolId, schoolId));
    let foundStudent = null;

    if (studentId) {
      foundStudent = pool.find(
        (s: any) =>
          String(s.studentId || '').toLowerCase() === String(studentId).toLowerCase() ||
          String(s.admissionNumber || '').toLowerCase() === String(studentId).toLowerCase()
      );
    } else if (qrString) {
      try {
        const parsed = JSON.parse(qrString);
        if (parsed.studentId) {
          foundStudent = pool.find((s: any) => s.studentId === parsed.studentId);
        }
      } catch {
        foundStudent = pool.find(
          (s: any) =>
            s.qrVerificationHash === qrString ||
            String(s.studentId || '').toLowerCase() === String(qrString).toLowerCase() ||
            String(s.admissionNumber || '').toLowerCase() === String(qrString).toLowerCase()
        );
      }
    }

    if (!foundStudent) {
      return res.status(404).json({
        verified: false,
        message: 'No active student record matches the scanned QR code or ID.',
      });
    }

    const digitalId = (db.digitalIdCards || []).find((c: any) => c.studentId === foundStudent.id);
    const primaryGuardian = (db.guardians || []).find((g: any) => g.studentId === foundStudent.id && g.isPrimaryContact);
    const isRevoked = digitalId && digitalId.status === 'Revoked';
    const isExpired = digitalId && digitalId.expiresAt && new Date(digitalId.expiresAt).getTime() < Date.now();
    const verified = foundStudent.status === 'Active' && !isRevoked && !isExpired;
    const statusLabel = isRevoked ? 'Revoked' : isExpired ? 'Expired' : foundStudent.status;

    res.json({
      verified,
      status: statusLabel,
      student: {
        id: foundStudent.id,
        studentId: foundStudent.studentId,
        admissionNumber: foundStudent.admissionNumber,
        fullName: foundStudent.fullName,
        gender: foundStudent.gender,
        classGrade: foundStudent.classGrade,
        stream: foundStudent.stream,
        residenceType: foundStudent.residenceType,
        photoUrl: foundStudent.photoUrl,
        guardianName: primaryGuardian?.fullName || 'N/A',
        guardianPhone: primaryGuardian?.phoneNumber || 'N/A',
      },
      digitalId: digitalId || null,
      message: verified
        ? 'Student Identity Verified Successfully'
        : isRevoked
          ? 'Warning: Digital ID card has been revoked.'
          : isExpired
            ? 'Warning: Digital ID card has expired.'
            : `Warning: Student status is ${foundStudent.status}`,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
