import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  requireAuth,
  requireSector,
  requireRoles,
  requirePermission,
  normalizeServerRoleName,
  resolveAuthorizedStudentIdsForUser,
  resolveTenantSchoolId,
  belongsToTenant,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { computeSectorGrade, DEFAULT_ACADEMIC_RULES_BY_SECTOR } from '../../src/services/sectorConfig';
import { generateOfficialTranscriptPdf } from '../services/pdfDocumentService';
import type { GradingModelType } from '../../src/types';

import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v306CoreBridgeRepo, requirePgOrAllowDevJson } from '../db/relational/v306Repositories';

export const higherEdRouter = Router();
higherEdRouter.use(requireAuth);
higherEdRouter.use(requireSector('HIGHER_EDUCATION'));
higherEdRouter.use(requirePgOrAllowDevJson('higher-ed'));

higherEdRouter.get('/pg-catalog', async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const pgExec = resolveOperationalPgExecutor();
  if (!pgExec) return res.json({ success: true, storage: 'JSON_FILE', available: false });
  const catalog = await v306CoreBridgeRepo.listHigherEdCatalog(pgExec, schoolId);
  return res.json({ success: true, storage: 'POSTGRES_RELATIONAL', available: true, ...catalog });
});

const HE_ADMIN_ROLES = [
  'Administrator',
  'School Owner',
  'Headteacher',
  'Head Teacher',
  'Vice Chancellor',
  'Academic Administrator',
  'Academic Registrar',
  'Dean',
  'Faculty Administrator',
  'Course Coordinator',
  'Examinations Officer',
  'Admissions Officer',
];

function getTenantHeRules(db: any, schoolId: string) {
  const saved = (db.institutionalRulesConfig || []).find((r: any) => belongsToTenant(r.schoolId, schoolId));
  return {
    ...DEFAULT_ACADEMIC_RULES_BY_SECTOR.HIGHER_EDUCATION,
    ...(saved || {}),
  };
}

function computeStudentDegreeAudit(db: any, schoolId: string, student: any) {
  const rules = getTenantHeRules(db, schoolId);
  const programme = (db.academicProgrammes || []).find(
    (p: any) =>
      belongsToTenant(p.schoolId, schoolId) &&
      (p.id === student.programmeId || p.programmeCode === student.programmeCode || p.programmeName === student.classGrade)
  );
  const gradingModel: GradingModelType = programme?.gradingModel || rules.gradingModel || 'HIGHER_ED_GPA_5_0';
  const requiredCredits = Number(programme?.minimumCredits || rules.graduationMinimumCredits || 120);

  const regs = (db.courseRegistrations || []).filter(
    (r: any) => belongsToTenant(r.schoolId, schoolId) && r.studentId === student.id && r.status !== 'Dropped' && r.status !== 'Deferred'
  );

  const gradedRegs = regs.filter((r: any) => typeof r.score === 'number');
  let totalQualityPoints = 0;
  let totalGradedCredits = 0;
  let earnedCredits = 0;
  let attemptedCredits = 0;
  const failedCourses: any[] = [];
  const semesterMap: Record<string, { credits: number; qualityPoints: number; courses: any[] }> = {};

  for (const reg of regs) {
    const cu = Number(reg.creditUnits || 3);
    attemptedCredits += cu;
    const semKey = `${reg.academicYear || '2026'} · ${reg.semester || 'Semester 1'}`;
    if (!semesterMap[semKey]) {
      semesterMap[semKey] = { credits: 0, qualityPoints: 0, courses: [] };
    }
    semesterMap[semKey].courses.push(reg);

    if (typeof reg.score === 'number') {
      const evaluated = computeSectorGrade(reg.score, 100, gradingModel, rules.passMarkPercent || 50);
      totalGradedCredits += cu;
      totalQualityPoints += evaluated.gradePoint * cu;
      semesterMap[semKey].credits += cu;
      semesterMap[semKey].qualityPoints += evaluated.gradePoint * cu;
      if (evaluated.passed) {
        earnedCredits += cu;
      } else {
        failedCourses.push({
          courseCode: reg.courseCode,
          courseTitle: reg.courseTitle,
          score: reg.score,
          letterGrade: evaluated.letterGrade,
          semester: reg.semester,
        });
      }
    }
  }

  const cgpa = totalGradedCredits > 0 ? Math.round((totalQualityPoints / totalGradedCredits) * 100) / 100 : 0;
  const semesterBreakdown = Object.entries(semesterMap).map(([semesterLabel, data]) => ({
    semesterLabel,
    creditsAttempted: data.courses.reduce((s, c) => s + Number(c.creditUnits || 3), 0),
    creditsGraded: data.credits,
    gpa: data.credits > 0 ? Math.round((data.qualityPoints / data.credits) * 100) / 100 : 0,
    coursesCount: data.courses.length,
  }));

  const feeAcc = (db.studentFeeAccounts || []).find(
    (f: any) => belongsToTenant(f.schoolId, schoolId) && f.studentId === student.id
  );
  const outstandingBalanceUGX = Number(feeAcc?.outstandingBalanceUGX || 0);
  const feeCleared = !rules.requireFeeClearanceForTranscripts || outstandingBalanceUGX <= 0;

  let academicStanding = 'Good Standing';
  if (totalGradedCredits > 0) {
    if (cgpa < (rules.probationGpaThreshold || 2.0)) {
      academicStanding = 'Academic Probation';
    } else if (failedCourses.length > 0) {
      academicStanding = 'Retake / Carryover Pending';
    }
  }
  const eligibleForGraduation =
    earnedCredits >= requiredCredits &&
    failedCourses.length === 0 &&
    cgpa >= (rules.goodStandingGpaThreshold || 2.0) &&
    feeCleared;

  return {
    studentId: student.id,
    studentName: student.fullName,
    registrationNumber: student.admissionNumber || student.studentId,
    programmeId: programme?.id || student.programmeId || '',
    programmeCode: programme?.programmeCode || student.programmeCode || '',
    programmeName: programme?.programmeName || student.programmeName || student.classGrade || '',
    facultyName: student.facultyName || programme?.facultyName || '',
    campusName: student.campusName || '',
    studyLevel: student.classGrade || 'Year 1 - Semester 1',
    gradingModel,
    creditUnitLabel:
      rules.creditUnitLabel ||
      db.schoolProfile?.creditUnitLabel ||
      (gradingModel === 'ECTS_GRADING' ? 'ECTS' : 'CU'),
    attemptedCredits,
    earnedCredits,
    requiredCredits,
    remainingCredits: Math.max(0, requiredCredits - earnedCredits),
    cgpa,
    academicStanding,
    failedCourses,
    semesterBreakdown,
    outstandingBalanceUGX,
    feeCleared,
    eligibleForGraduation,
    totalRegisteredCourses: regs.length,
    gradedCoursesCount: gradedRegs.length,
  };
}

// ============================================================================
// CAMPUSES
// ============================================================================
higherEdRouter.get('/campuses', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const campuses = (db.campuses || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
  res.json({ success: true, campuses });
});

higherEdRouter.post('/campuses', requireRoles(...HE_ADMIN_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { code, name, location, isMain } = req.body;
  if (!name) return res.status(400).json({ success: false, error: 'Campus name is required.' });
  const campus = {
    id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    schoolId,
    code: String(code || name.slice(0, 4)).toUpperCase(),
    name: String(name).trim(),
    location: String(location || 'Main Campus').trim(),
    isMain: Boolean(isMain),
    status: 'Active',
    createdAt: new Date().toISOString(),
  };
  if (!db.campuses) db.campuses = [];
  db.campuses.push(campus);
  writeServerDB(db);
  res.status(201).json({ success: true, campus });
});

higherEdRouter.delete('/campuses/:id', requireRoles(...HE_ADMIN_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  db.campuses = (db.campuses || []).filter((c: any) => !(c.id === req.params.id && belongsToTenant(c.schoolId, schoolId)));
  writeServerDB(db);
  res.json({ success: true });
});

// ============================================================================
// FACULTIES / SCHOOLS
// ============================================================================
higherEdRouter.get('/faculties', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const faculties = (db.faculties || []).filter((f: any) => belongsToTenant(f.schoolId, schoolId));
  res.json({ success: true, faculties });
});

higherEdRouter.post('/faculties', requireRoles(...HE_ADMIN_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { code, name, campusId, deanName, description } = req.body;
  if (!name) return res.status(400).json({ success: false, error: 'Faculty or School name is required.' });
  const faculty = {
    id: `fac-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    schoolId,
    campusId: campusId || '',
    code: String(code || name.slice(0, 4)).toUpperCase(),
    name: String(name).trim(),
    deanName: deanName ? String(deanName).trim() : '',
    description: description ? String(description).trim() : '',
    status: 'Active',
    createdAt: new Date().toISOString(),
  };
  if (!db.faculties) db.faculties = [];
  db.faculties.push(faculty);
  writeServerDB(db);
  res.status(201).json({ success: true, faculty });
});

higherEdRouter.delete('/faculties/:id', requireRoles(...HE_ADMIN_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  db.faculties = (db.faculties || []).filter((f: any) => !(f.id === req.params.id && belongsToTenant(f.schoolId, schoolId)));
  writeServerDB(db);
  res.json({ success: true });
});

// ============================================================================
// ACADEMIC PROGRAMMES
// ============================================================================
higherEdRouter.get('/programmes', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const programmes = (db.academicProgrammes || []).filter((p: any) => belongsToTenant(p.schoolId, schoolId));
  res.json({ success: true, programmes });
});

higherEdRouter.post('/programmes', requireRoles(...HE_ADMIN_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { programmeCode, programmeName, facultyId, facultyName, departmentName, awardLevel, durationYears, minimumCredits, gradingModel, studyModes } = req.body;
  if (!programmeCode || !programmeName) {
    return res.status(400).json({ success: false, error: 'programmeCode and programmeName are required.' });
  }
  const now = new Date().toISOString();
  const dup = (db.academicProgrammes || []).some(
    (p: any) => belongsToTenant(p.schoolId, schoolId) && String(p.programmeCode).toUpperCase() === String(programmeCode).toUpperCase()
  );
  if (dup) return res.status(409).json({ success: false, error: `Programme code '${programmeCode}' already exists.` });

  const programme = {
    id: `prog-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    schoolId,
    facultyId: facultyId || '',
    facultyName: facultyName || '',
    departmentName: departmentName || '',
    programmeCode: String(programmeCode).trim().toUpperCase(),
    programmeName: String(programmeName).trim(),
    awardLevel: awardLevel || 'Bachelor Degree',
    durationYears: Number(durationYears || 3),
    minimumCredits: Number(minimumCredits || 120),
    gradingModel: gradingModel || 'HIGHER_ED_GPA_5_0',
    studyModes: Array.isArray(studyModes) && studyModes.length > 0 ? studyModes : ['Full-Time'],
    status: 'Active',
    createdAt: now,
    updatedAt: now,
  };
  if (!db.academicProgrammes) db.academicProgrammes = [];
  db.academicProgrammes.push(programme);
  writeServerDB(db);
  res.status(201).json({ success: true, programme });
});

higherEdRouter.delete('/programmes/:id', requireRoles(...HE_ADMIN_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  db.academicProgrammes = (db.academicProgrammes || []).filter((p: any) => !(p.id === req.params.id && belongsToTenant(p.schoolId, schoolId)));
  writeServerDB(db);
  res.json({ success: true });
});

// ============================================================================
// COURSE / MODULE CATALOGUE (WITH CREDITS & PREREQUISITES)
// ============================================================================
higherEdRouter.get('/courses', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  let courses = (db.courseCatalogue || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
  if (req.query.programmeId && req.query.programmeId !== 'ALL') {
    courses = courses.filter((c: any) => c.programmeId === req.query.programmeId);
  }
  res.json({ success: true, courses });
});

higherEdRouter.post('/courses', requireRoles(...HE_ADMIN_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { courseCode, courseTitle, creditUnits, programmeId, programmeName, facultyId, department, studyLevel, classification, prerequisites, lecturerName, passMarkPercent } = req.body;
  if (!courseCode || !courseTitle) {
    return res.status(400).json({ success: false, error: 'courseCode and courseTitle are required.' });
  }
  const code = String(courseCode).trim().toUpperCase();
  const dup = (db.courseCatalogue || []).some(
    (c: any) => belongsToTenant(c.schoolId, schoolId) && String(c.courseCode).toUpperCase() === code
  );
  if (dup) return res.status(409).json({ success: false, error: `Course '${code}' already exists.` });

  const course = {
    id: `crs-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    schoolId,
    programmeId: programmeId || '',
    programmeName: programmeName || '',
    facultyId: facultyId || '',
    department: department || 'General Studies',
    courseCode: code,
    courseTitle: String(courseTitle).trim(),
    creditUnits: Number(creditUnits || 3),
    studyLevel: studyLevel || 'Year 1 - Semester 1',
    classification: classification || 'Core',
    prerequisites: Array.isArray(prerequisites) ? prerequisites.map((p: string) => String(p).trim().toUpperCase()).filter(Boolean) : [],
    lecturerName: lecturerName || '',
    passMarkPercent: Number(passMarkPercent || 50),
    status: 'Active',
    createdAt: new Date().toISOString(),
  };
  if (!db.courseCatalogue) db.courseCatalogue = [];
  db.courseCatalogue.push(course);
  writeServerDB(db);
  res.status(201).json({ success: true, course });
});

higherEdRouter.delete('/courses/:id', requireRoles(...HE_ADMIN_ROLES), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  db.courseCatalogue = (db.courseCatalogue || []).filter((c: any) => !(c.id === req.params.id && belongsToTenant(c.schoolId, schoolId)));
  writeServerDB(db);
  res.json({ success: true });
});

// ============================================================================
// COURSE REGISTRATION (PREREQUISITE & CREDIT LIMIT VALIDATED)
// ============================================================================
higherEdRouter.get('/registrations', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const normRole = normalizeServerRoleName(req.user?.role || '');
  let list = (db.courseRegistrations || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));

  if (normRole === 'student' || normRole === 'parent') {
    const allowedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    list = list.filter((r: any) => allowedIds.has(String(r.studentId)));
  } else if (req.query.studentId) {
    list = list.filter((r: any) => r.studentId === req.query.studentId);
  }
  if (req.query.semester && req.query.semester !== 'ALL') {
    list = list.filter((r: any) => r.semester === req.query.semester);
  }
  if (req.query.academicYear && req.query.academicYear !== 'ALL') {
    list = list.filter((r: any) => r.academicYear === req.query.academicYear);
  }

  res.json({ success: true, registrations: list });
});

higherEdRouter.post('/registrations', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const normRole = normalizeServerRoleName(req.user?.role || '');
  const { studentId, courseId, academicYear, semester, attemptType } = req.body;

  if (!studentId || !courseId) {
    return res.status(400).json({ success: false, error: 'studentId and courseId are required.' });
  }

  // Students can only register courses for themselves
  if (normRole === 'student') {
    const allowed = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    if (!allowed.has(String(studentId))) {
      return res.status(403).json({ success: false, error: 'Students may only register courses for their own academic record.' });
    }
  } else if (normRole === 'parent' || normRole === 'bursar' || normRole === 'other staff') {
    return res.status(403).json({ success: false, error: 'Unauthorized role for course registration.' });
  }

  const student = (db.students || []).find((s: any) => s.id === studentId && belongsToTenant(s.schoolId, schoolId));
  if (!student) return res.status(404).json({ success: false, error: 'Student not found in your institution.' });

  const course = (db.courseCatalogue || []).find((c: any) => c.id === courseId && belongsToTenant(c.schoolId, schoolId));
  if (!course) return res.status(404).json({ success: false, error: 'Course unit not found in catalogue.' });

  const targetYear = String(academicYear || db.schoolProfile?.academicYear || '2026');
  const targetSem = String(semester || 'Semester 1');

  const existingRegs = (db.courseRegistrations || []).filter(
    (r: any) => belongsToTenant(r.schoolId, schoolId) && r.studentId === student.id && r.status !== 'Dropped' && r.status !== 'Deferred'
  );

  // Duplicate check in same year/semester
  if (existingRegs.some((r: any) => r.courseId === course.id && r.academicYear === targetYear && r.semester === targetSem)) {
    return res.status(409).json({ success: false, error: `Student is already registered for ${course.courseCode} in ${targetSem} (${targetYear}).` });
  }

  // Prerequisite check
  const prereqs: string[] = Array.isArray(course.prerequisites) ? course.prerequisites : [];
  if (prereqs.length > 0 && attemptType !== 'Audit') {
    const passedCodes = new Set(
      existingRegs
        .filter((r: any) => r.passed === true || r.status === 'Completed')
        .map((r: any) => String(r.courseCode).toUpperCase())
    );
    const missing = prereqs.filter((code) => !passedCodes.has(String(code).toUpperCase()));
    if (missing.length > 0) {
      return res.status(400).json({
        success: false,
        code: 'PREREQUISITE_NOT_MET',
        error: `Prerequisite course(s) not yet passed: ${missing.join(', ')}`,
        missingPrerequisites: missing,
      });
    }
  }

  // Credit limit check
  const rules = getTenantHeRules(db, schoolId);
  const maxCredits = Number(rules.maxCreditsPerSemester || 24);
  const currentSemCredits = existingRegs
    .filter((r: any) => r.academicYear === targetYear && r.semester === targetSem)
    .reduce((sum: number, r: any) => sum + Number(r.creditUnits || 3), 0);

  if (maxCredits > 0 && currentSemCredits + Number(course.creditUnits || 3) > maxCredits) {
    return res.status(400).json({
      success: false,
      code: 'CREDIT_LIMIT_EXCEEDED',
      error: `Registering ${course.courseCode} (${course.creditUnits} CU) would reach ${currentSemCredits + Number(course.creditUnits || 3)} CU, exceeding semester limit of ${maxCredits} CU.`,
    });
  }

  const registration = {
    id: `creg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    schoolId,
    studentId: student.id,
    studentName: student.fullName,
    registrationNumber: student.admissionNumber || student.studentId,
    programmeId: course.programmeId || student.programmeId || '',
    programmeName: course.programmeName || student.programmeName || '',
    academicYear: targetYear,
    semester: targetSem,
    courseId: course.id,
    courseCode: course.courseCode,
    courseTitle: course.courseTitle,
    creditUnits: Number(course.creditUnits || 3),
    attemptType: attemptType || 'Normal',
    status: normRole === 'student' ? 'Registered' : 'Approved',
    registeredAt: new Date().toISOString(),
    approvedBy: normRole === 'student' ? undefined : req.user?.fullName || req.user?.username,
    score: null,
  };

  if (!db.courseRegistrations) db.courseRegistrations = [];
  db.courseRegistrations.unshift(registration);
  writeServerDB(db);
  res.status(201).json({ success: true, registration });
});

// Grade a registered course unit & auto-compute GPA grade point
higherEdRouter.post(
  '/registrations/:id/grade',
  requireRoles('Administrator', 'School Owner', 'Vice Chancellor', 'Headteacher', 'Academic Registrar', 'Dean', 'Lecturer', 'Course Coordinator', 'Examinations Officer', 'Teacher'),
  (req: AuthenticatedRequest, res) => {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const reg = (db.courseRegistrations || []).find(
      (r: any) => r.id === req.params.id && belongsToTenant(r.schoolId, schoolId)
    );
    if (!reg) return res.status(404).json({ success: false, error: 'Course registration not found.' });

    const rawScore = Number(req.body.score);
    if (!Number.isFinite(rawScore) || rawScore < 0 || rawScore > 100) {
      return res.status(400).json({ success: false, error: 'Score must be a valid number between 0 and 100.' });
    }

    const rules = getTenantHeRules(db, schoolId);
    const programme = (db.academicProgrammes || []).find((p: any) => p.id === reg.programmeId && belongsToTenant(p.schoolId, schoolId));
    const gradingModel: GradingModelType = programme?.gradingModel || rules.gradingModel || 'HIGHER_ED_GPA_5_0';
    const computed = computeSectorGrade(rawScore, 100, gradingModel, rules.passMarkPercent || 50);

    reg.score = rawScore;
    reg.letterGrade = computed.letterGrade;
    reg.gradePoint = computed.gradePoint;
    reg.passed = computed.passed;
    reg.status = 'Completed';
    reg.gradedBy = req.user?.fullName || req.user?.username;
    reg.gradedAt = new Date().toISOString();

    writeServerDB(db);
    res.json({ success: true, registration: reg, computed });
  }
);

higherEdRouter.post('/registrations/:id/drop', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const reg = (db.courseRegistrations || []).find((r: any) => r.id === req.params.id && belongsToTenant(r.schoolId, schoolId));
  if (!reg) return res.status(404).json({ success: false, error: 'Registration not found.' });
  const normRole = normalizeServerRoleName(req.user?.role || '');
  if (normRole === 'student') {
    const allowed = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    if (!allowed.has(String(reg.studentId))) return res.status(403).json({ success: false, error: 'Forbidden.' });
  }
  reg.status = req.body.defer ? 'Deferred' : 'Dropped';
  writeServerDB(db);
  res.json({ success: true, registration: reg });
});

// ============================================================================
// DEGREE AUDIT, GPA / CGPA & GRADUATION ELIGIBILITY
// ============================================================================
higherEdRouter.get('/students/:studentId/degree-audit', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const normRole = normalizeServerRoleName(req.user?.role || '');
  if (normRole === 'student' || normRole === 'parent') {
    const allowed = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    if (!allowed.has(String(req.params.studentId))) {
      return res.status(403).json({ success: false, error: 'Access denied to peer academic audit.' });
    }
  }
  const student = (db.students || []).find(
    (s: any) => (s.id === req.params.studentId || s.studentId === req.params.studentId) && belongsToTenant(s.schoolId, schoolId)
  );
  if (!student) return res.status(404).json({ success: false, error: 'Student not found.' });

  const audit = computeStudentDegreeAudit(db, schoolId, student);
  const courses = (db.courseRegistrations || []).filter(
    (r: any) => belongsToTenant(r.schoolId, schoolId) && r.studentId === student.id && r.status !== 'Dropped'
  );
  res.json({ success: true, audit, courses });
});

higherEdRouter.get('/graduation-eligibility', requireRoles(...HE_ADMIN_ROLES, 'Bursar', 'Accountant'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const students = (db.students || []).filter(
    (s: any) => belongsToTenant(s.schoolId, schoolId) && !['Withdrawn', 'Transferred Out'].includes(s.status)
  );
  const list = students.map((s: any) => computeStudentDegreeAudit(db, schoolId, s));
  res.json({ success: true, candidates: list });
});

// ============================================================================
// RESEARCH SUPERVISION, INTERNSHIPS & TVET WORKSHOPS
// ============================================================================
higherEdRouter.get('/research', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  let records = (db.researchSupervisions || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
  const normRole = normalizeServerRoleName(req.user?.role || '');
  if (normRole === 'student' || normRole === 'parent') {
    const allowed = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    records = records.filter((r: any) => allowed.has(String(r.studentId)));
  }
  res.json({ success: true, research: records });
});

higherEdRouter.post('/research', requireRoles(...HE_ADMIN_ROLES, 'Research Supervisor', 'Lecturer'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { studentId, title, researchType, supervisorName, stage, progressPercent } = req.body;
  if (!studentId || !title) return res.status(400).json({ success: false, error: 'studentId and research title are required.' });
  const stu = (db.students || []).find((s: any) => s.id === studentId && belongsToTenant(s.schoolId, schoolId));
  if (!stu) return res.status(404).json({ success: false, error: 'Student not found.' });
  const rec = {
    id: `res-${Date.now()}`,
    schoolId,
    studentId: stu.id,
    studentName: stu.fullName,
    programmeName: stu.programmeName || stu.classGrade || '',
    title: String(title).trim(),
    researchType: researchType || 'Dissertation',
    supervisorName: supervisorName || req.user?.fullName || 'Assigned Supervisor',
    stage: stage || 'Proposal',
    progressPercent: Number(progressPercent ?? 15),
    status: 'Active',
    updatedAt: new Date().toISOString(),
  };
  if (!db.researchSupervisions) db.researchSupervisions = [];
  db.researchSupervisions.unshift(rec);
  writeServerDB(db);
  res.status(201).json({ success: true, research: rec });
});

higherEdRouter.get('/internships', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  let records = (db.internshipPlacements || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
  const normRole = normalizeServerRoleName(req.user?.role || '');
  if (normRole === 'student' || normRole === 'parent') {
    const allowed = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    records = records.filter((r: any) => allowed.has(String(r.studentId)));
  }
  res.json({ success: true, internships: records });
});

higherEdRouter.post('/internships', requireRoles(...HE_ADMIN_ROLES, 'Research Supervisor', 'Lecturer'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { studentId, hostOrganization, industrySupervisor, academicSupervisor, startDate, endDate, competencyOutcome } = req.body;
  if (!studentId || !hostOrganization) return res.status(400).json({ success: false, error: 'studentId and hostOrganization are required.' });
  const stu = (db.students || []).find((s: any) => s.id === studentId && belongsToTenant(s.schoolId, schoolId));
  if (!stu) return res.status(404).json({ success: false, error: 'Student not found.' });
  const rec = {
    id: `int-${Date.now()}`,
    schoolId,
    studentId: stu.id,
    studentName: stu.fullName,
    programmeName: stu.programmeName || stu.classGrade || '',
    hostOrganization: String(hostOrganization).trim(),
    industrySupervisor: industrySupervisor || '',
    academicSupervisor: academicSupervisor || req.user?.fullName || '',
    startDate: startDate || new Date().toISOString().split('T')[0],
    endDate: endDate || new Date().toISOString().split('T')[0],
    competencyOutcome: competencyOutcome || 'In Progress',
    status: 'Active',
    updatedAt: new Date().toISOString(),
  };
  if (!db.internshipPlacements) db.internshipPlacements = [];
  db.internshipPlacements.unshift(rec);
  writeServerDB(db);
  res.status(201).json({ success: true, internship: rec });
});

higherEdRouter.get('/tvet-workshops', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const workshops = (db.tvetWorkshops || []).filter((w: any) => belongsToTenant(w.schoolId, schoolId));
  res.json({ success: true, workshops });
});

higherEdRouter.post('/tvet-workshops', requireRoles(...HE_ADMIN_ROLES, 'Lecturer'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { code, workshopName, tradeArea, instructorName, capacity, safetyCompliant } = req.body;
  if (!workshopName || !tradeArea) return res.status(400).json({ success: false, error: 'workshopName and tradeArea are required.' });
  const ws = {
    id: `wrk-${Date.now()}`,
    schoolId,
    code: String(code || tradeArea.slice(0, 4)).toUpperCase(),
    workshopName: String(workshopName).trim(),
    tradeArea: String(tradeArea).trim(),
    instructorName: instructorName || 'Lead Instructor',
    capacity: Number(capacity || 25),
    safetyCompliant: safetyCompliant !== false,
    status: 'Active',
    createdAt: new Date().toISOString(),
  };
  if (!db.tvetWorkshops) db.tvetWorkshops = [];
  db.tvetWorkshops.push(ws);
  writeServerDB(db);
  res.status(201).json({ success: true, workshop: ws });
});

// ============================================================================
// OFFICIAL TRANSCRIPT & UNIFIED CREDENTIAL DOCUMENTS
// ============================================================================
higherEdRouter.get('/transcript/:studentId', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const normRole = normalizeServerRoleName(req.user?.role || '');
  if (normRole === 'student' || normRole === 'parent') {
    const allowed = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    if (!allowed.has(String(req.params.studentId))) {
      return res.status(403).json({ success: false, error: 'Access denied.' });
    }
  }
  const student = (db.students || []).find(
    (s: any) => (s.id === req.params.studentId || s.studentId === req.params.studentId) && belongsToTenant(s.schoolId, schoolId)
  );
  if (!student) return res.status(404).json({ success: false, error: 'Student not found.' });

  const audit = computeStudentDegreeAudit(db, schoolId, student);
  const courses = (db.courseRegistrations || []).filter(
    (r: any) => belongsToTenant(r.schoolId, schoolId) && r.studentId === student.id && r.status !== 'Dropped'
  );
  const verificationCode = `TR-${schoolId.slice(-4).toUpperCase()}-${student.admissionNumber || student.id.slice(-6).toUpperCase()}-${audit.earnedCredits}CR`;
  res.json({
    success: true,
    institution: {
      name: db.schoolProfile?.schoolName || 'SchoolSoul Institution',
      address: db.schoolProfile?.physicalAddress || '',
      sector: db.schoolProfile?.educationSector || 'HIGHER_EDUCATION',
    },
    audit,
    courses,
    verificationCode,
    generatedAt: new Date().toISOString(),
  });
});

higherEdRouter.get('/transcript/:studentId/pdf', async (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const normRole = normalizeServerRoleName(req.user?.role || '');
    if (normRole === 'student' || normRole === 'parent') {
      const allowed = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
      if (!allowed.has(String(req.params.studentId))) {
        return res.status(403).json({ success: false, error: 'Access denied.' });
      }
    }
    const student = (db.students || []).find(
      (s: any) => (s.id === req.params.studentId || s.studentId === req.params.studentId) && belongsToTenant(s.schoolId, schoolId)
    );
    if (!student) return res.status(404).json({ success: false, error: 'Student not found.' });

    const inst = (Array.isArray((db as any).v17Institutions) ? (db as any).v17Institutions : []).find(
      (i: any) => i.id === schoolId || i.schoolId === schoolId
    );
    const audit = computeStudentDegreeAudit(db, schoolId, student);
    const courses = (db.courseRegistrations || []).filter(
      (r: any) => belongsToTenant(r.schoolId, schoolId) && r.studentId === student.id && r.status !== 'Dropped'
    );
    const verificationCode = `TR-${schoolId.slice(-4).toUpperCase()}-${student.admissionNumber || student.id.slice(-6).toUpperCase()}-${audit.earnedCredits}CR`;

    const pdfBytes = await generateOfficialTranscriptPdf({
      institutionName: inst?.name || db.schoolProfile?.schoolName || schoolId,
      institutionAddress: inst?.address || db.schoolProfile?.physicalAddress || '',
      studentName: student.fullName || 'Unknown Student',
      admissionNumber: student.admissionNumber || student.studentId || student.id,
      programmeName: (audit as any).programmeName || student.programmeName || '',
      earnedCredits: Number(audit.earnedCredits) || 0,
      requiredCredits: Number((audit as any).requiredCredits || 120),
      gpa: Number((audit as any).gpa || (audit as any).cgpa || 0),
      cgpa: Number((audit as any).cgpa || (audit as any).gpa || 0),
      maxScale: Number((audit as any).maxScale || 5.0),
      academicStanding: String((audit as any).academicStanding || 'Pending'),
      graduationEligible: Boolean((audit as any).graduationEligible ?? (audit as any).eligibleForGraduation),
      verificationCode,
      courses: courses.map((c: any) => ({
        courseCode: c.courseCode || c.subjectCode || '-',
        courseTitle: c.courseTitle || c.courseName || c.subjectName || 'Course',
        semester: c.semester || c.term || '',
        credits: Number(c.creditUnits ?? c.credits ?? 3),
        grade: c.grade || '-',
        gradePoints: typeof c.gradePoints === 'number' ? c.gradePoints : undefined,
        status: c.status || 'Registered',
      })),
    });

    const safeAdm = String(student.admissionNumber || student.id).replace(/[^a-zA-Z0-9_-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="official-transcript-${safeAdm}.pdf"`);
    res.send(Buffer.from(pdfBytes));
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Failed to generate transcript PDF.' });
  }
});

higherEdRouter.get('/documents', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  let docs = (db.unifiedDocuments || []).filter((d: any) => belongsToTenant(d.schoolId, schoolId));
  const normRole = normalizeServerRoleName(req.user?.role || '');
  if (normRole === 'student' || normRole === 'parent') {
    const allowed = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    docs = docs.filter((d: any) => allowed.has(String(d.studentId)));
  }
  res.json({ success: true, documents: docs });
});

higherEdRouter.post('/documents', requirePermission('Certificates & Transcripts', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { studentId, documentType, summaryTitle, detailsText } = req.body;
  if (!studentId || !documentType) return res.status(400).json({ success: false, error: 'studentId and documentType are required.' });
  const stu = (db.students || []).find((s: any) => s.id === studentId && belongsToTenant(s.schoolId, schoolId));
  if (!stu) return res.status(404).json({ success: false, error: 'Student not found.' });

  const now = new Date().toISOString();
  const hash = `SS-DOC-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
  const doc = {
    id: `udoc-${Date.now()}`,
    schoolId,
    studentId: stu.id,
    studentName: stu.fullName,
    admissionNumber: stu.admissionNumber || stu.studentId,
    classOrProgramme: stu.programmeName || stu.classGrade,
    documentType,
    summaryTitle: summaryTitle || documentType,
    detailsText: detailsText || '',
    issueDate: now.split('T')[0],
    verificationHash: hash,
    issuedBy: req.user?.fullName || req.user?.username || 'Academic Registrar',
    createdAt: now,
  };
  if (!db.unifiedDocuments) db.unifiedDocuments = [];
  db.unifiedDocuments.unshift(doc);
  writeServerDB(db);
  res.status(201).json({ success: true, document: doc });
});

// ============================================================================
// V13 HIGHER-ED & TVET: STANDING ROSTER, TVET EQUIPMENT/CHECKOUT, LOGBOOKS & CREDIT BILLING
// ============================================================================

higherEdRouter.get('/academic-standing-roster', requireRoles(...HE_ADMIN_ROLES, 'Lecturer'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const students = (db.students || []).filter(
      (s: any) => belongsToTenant(s.schoolId, schoolId) && s.status !== 'Graduated'
    );
    const roster = students.map((stu: any) => computeStudentDegreeAudit(db, schoolId, stu));
    const probation = roster.filter((r: any) => r.academicStanding === 'Academic Probation');
    const retakePending = roster.filter((r: any) => r.academicStanding === 'Retake / Carryover Pending');
    const goodStanding = roster.filter((r: any) => r.academicStanding === 'Good Standing');

    res.json({
      success: true,
      summary: {
        totalEvaluated: roster.length,
        probationCount: probation.length,
        retakePendingCount: retakePending.length,
        goodStandingCount: goodStanding.length,
      },
      probation,
      retakePending,
      roster: roster.slice(0, 120),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

higherEdRouter.get('/tvet-assets', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const assets = (db.tvetWorkshopAssets || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
    const checkouts = (db.tvetToolCheckouts || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
    res.json({ success: true, assets, checkouts });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

higherEdRouter.post('/tvet-assets', requireRoles(...HE_ADMIN_ROLES, 'Lecturer'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { workshopId, workshopName, assetCode, itemName, assetType, totalQuantity, condition, lastSafetyInspection } = req.body || {};
    if (!itemName) return res.status(400).json({ success: false, error: 'itemName is required.' });

    const qty = Math.max(1, Number(totalQuantity || 10));
    const now = new Date().toISOString();
    const asset = {
      id: `tva-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      schoolId,
      workshopId: workshopId || '',
      workshopName: workshopName || 'General TVET Workshop',
      assetCode: String(assetCode || `AST-${Math.floor(100 + Math.random() * 900)}`).toUpperCase(),
      itemName: String(itemName).trim(),
      assetType: assetType || 'Equipment',
      totalQuantity: qty,
      availableQuantity: qty,
      condition: condition || 'Good',
      lastSafetyInspection: lastSafetyInspection || now.split('T')[0],
      updatedAt: now,
    };
    if (!Array.isArray(db.tvetWorkshopAssets)) db.tvetWorkshopAssets = [];
    db.tvetWorkshopAssets.unshift(asset);
    writeServerDB(db);
    res.status(201).json({ success: true, asset });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

higherEdRouter.post('/tvet-assets/:id/checkout', requireRoles(...HE_ADMIN_ROLES, 'Lecturer'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const idx = (db.tvetWorkshopAssets || []).findIndex(
      (a: any) => a.id === req.params.id && belongsToTenant(a.schoolId, schoolId)
    );
    if (idx === -1) return res.status(404).json({ success: false, error: 'Workshop asset not found.' });

    const asset = db.tvetWorkshopAssets[idx];
    const { borrowerStudentId, borrowerName, quantity, action, safetyVerified, notes } = req.body || {};
    const qty = Math.max(1, Number(quantity || 1));
    const op = action === 'Returned' ? 'Returned' : asset.assetType === 'Consumable' ? 'Consumed' : 'Checked Out';

    if (op !== 'Returned') {
      if (asset.condition === 'Out of Service') {
        return res.status(400).json({ success: false, error: `${asset.itemName} is marked Out of Service and cannot be checked out.` });
      }
      if (Number(asset.availableQuantity || 0) < qty) {
        return res.status(400).json({ success: false, error: `Insufficient available units (${asset.availableQuantity} remaining).` });
      }
      asset.availableQuantity = Number(asset.availableQuantity) - qty;
    } else {
      asset.availableQuantity = Math.min(Number(asset.totalQuantity), Number(asset.availableQuantity) + qty);
    }
    asset.updatedAt = new Date().toISOString();

    const log = {
      id: `tchk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      schoolId,
      assetId: asset.id,
      itemName: asset.itemName,
      workshopName: asset.workshopName,
      borrowerStudentId: borrowerStudentId || '',
      borrowerName: String(borrowerName || 'Trainee').trim(),
      quantity: qty,
      action: op,
      issuedBy: req.user?.fullName || req.user?.username || 'Workshop Instructor',
      safetyVerified: safetyVerified !== false,
      timestamp: new Date().toISOString(),
      notes: notes || '',
    };
    if (!Array.isArray(db.tvetToolCheckouts)) db.tvetToolCheckouts = [];
    db.tvetToolCheckouts.unshift(log);
    writeServerDB(db);
    res.status(201).json({ success: true, asset, checkout: log });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

higherEdRouter.post('/internships/:id/logbook', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const idx = (db.internshipPlacements || []).findIndex(
      (i: any) => i.id === req.params.id && belongsToTenant(i.schoolId, schoolId)
    );
    if (idx === -1) return res.status(404).json({ success: false, error: 'Internship placement not found.' });

    const placement = db.internshipPlacements[idx];
    const normRole = normalizeServerRoleName(req.user?.role || '');
    if (normRole === 'student' || normRole === 'parent') {
      const allowed = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
      if (!allowed.has(String(placement.studentId))) {
        return res.status(403).json({ success: false, error: 'Access denied to another student placement.' });
      }
    }

    const { weekLabel, date, activitiesCompleted, hoursLogged, supervisorComment } = req.body || {};
    if (!activitiesCompleted) {
      return res.status(400).json({ success: false, error: 'activitiesCompleted is required.' });
    }
    const now = new Date().toISOString();
    const entry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      weekLabel: weekLabel || `Week ${(placement.logbookEntries?.length || 0) + 1}`,
      date: date || now.split('T')[0],
      activitiesCompleted: String(activitiesCompleted).trim(),
      hoursLogged: Math.max(0, Number(hoursLogged || 40)),
      supervisorComment: supervisorComment || '',
      verifiedBySupervisor: normRole !== 'student' && normRole !== 'parent',
      loggedBy: req.user?.fullName || req.user?.username || 'Student',
      createdAt: now,
    };
    if (!Array.isArray(placement.logbookEntries)) placement.logbookEntries = [];
    placement.logbookEntries.push(entry);
    placement.updatedAt = now;
    writeServerDB(db);
    res.status(201).json({ success: true, internship: placement, entry });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

higherEdRouter.put('/internships/:id/review', requireRoles(...HE_ADMIN_ROLES, 'Lecturer', 'Research Supervisor'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const idx = (db.internshipPlacements || []).findIndex(
      (i: any) => i.id === req.params.id && belongsToTenant(i.schoolId, schoolId)
    );
    if (idx === -1) return res.status(404).json({ success: false, error: 'Internship placement not found.' });

    const placement = db.internshipPlacements[idx];
    const { assessmentScore, competencyOutcome, status, industrySupervisor, supervisorRemarks } = req.body || {};
    if (assessmentScore !== undefined) placement.assessmentScore = Number(assessmentScore);
    if (competencyOutcome) placement.competencyOutcome = competencyOutcome;
    if (status) placement.status = status;
    if (industrySupervisor) placement.industrySupervisor = industrySupervisor;
    if (supervisorRemarks) placement.supervisorRemarks = supervisorRemarks;
    if (Array.isArray(placement.logbookEntries)) {
      placement.logbookEntries = placement.logbookEntries.map((l: any) => ({ ...l, verifiedBySupervisor: true }));
    }
    placement.updatedAt = new Date().toISOString();
    writeServerDB(db);
    res.json({ success: true, internship: placement });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

higherEdRouter.get('/students/:studentId/financial-standing', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const normRole = normalizeServerRoleName(req.user?.role || '');
    if (normRole === 'student' || normRole === 'parent') {
      const allowed = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
      if (!allowed.has(String(req.params.studentId))) {
        return res.status(403).json({ success: false, error: 'Access denied.' });
      }
    }

    const student = (db.students || []).find(
      (s: any) => (s.id === req.params.studentId || s.studentId === req.params.studentId) && belongsToTenant(s.schoolId, schoolId)
    );
    if (!student) return res.status(404).json({ success: false, error: 'Student not found.' });

    const rules = getTenantHeRules(db, schoolId);
    const feeAcc = (db.studentFeeAccounts || []).find(
      (f: any) => belongsToTenant(f.schoolId, schoolId) && f.studentId === student.id
    );
    const regs = (db.courseRegistrations || []).filter(
      (r: any) => belongsToTenant(r.schoolId, schoolId) && r.studentId === student.id && r.status !== 'Dropped' && r.status !== 'Deferred'
    );
    const registeredCredits = regs.reduce((sum: number, r: any) => sum + Number(r.creditUnits || 3), 0);
    const feePerCreditUGX = Number(feeAcc?.feePerCreditUGX || 120000);
    const creditBasedTuitionUGX = registeredCredits * feePerCreditUGX;
    const totalBilledUGX = Number(feeAcc?.totalBilledUGX || creditBasedTuitionUGX);
    const sponsorName = (student as any).sponsorName || feeAcc?.sponsorName || (feeAcc?.bursaryDiscountUGX > 0 ? 'Institutional Scholarship / Sponsor' : 'Self-Sponsored');
    const sponsorCoverageUGX = Number(feeAcc?.bursaryDiscountUGX || 0);
    const sponsorPercent = totalBilledUGX > 0 ? Math.min(100, Math.round((sponsorCoverageUGX / totalBilledUGX) * 100)) : 0;
    const paidByStudentUGX = Number(feeAcc?.totalPaidUGX || 0);
    const outstandingBalanceUGX = Number(feeAcc?.outstandingBalanceUGX ?? Math.max(0, totalBilledUGX - sponsorCoverageUGX - paidByStudentUGX));

    res.json({
      success: true,
      studentId: student.id,
      studentName: student.fullName,
      creditUnitLabel: rules.creditUnitLabel || 'CU',
      registeredCredits,
      registeredCoursesCount: regs.length,
      feePerCreditUGX,
      creditBasedTuitionUGX,
      totalBilledUGX,
      sponsorName,
      sponsorCoverageUGX,
      sponsorPercent,
      paidByStudentUGX,
      outstandingBalanceUGX,
      examFeeHoldActive: Boolean(rules.requireFeeClearanceForExams && outstandingBalanceUGX > 0),
      transcriptFeeHoldActive: Boolean(rules.requireFeeClearanceForTranscripts && outstandingBalanceUGX > 0),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

