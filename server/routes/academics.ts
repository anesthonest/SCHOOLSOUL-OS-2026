import crypto from 'crypto';
import { Router } from 'express';
import { attachV310PgDomainEndpoints } from '../db/relational/v310RouteMigrationHelper';
import { readServerDB, writeServerDB } from '../db/store';
import { detectTimetableConflicts, generateConflictFreeTimetable } from '../services/timetableSolver';
import {
  generateBulkReportCardsPdf,
  generateReportCardPdf,
  type ReportCardPdfData,
} from '../services/pdfDocumentService';
import {
  requireAuth,
  requireRoles,
  requirePermission,
  hasServerPermission,
  normalizeServerRoleName,
  getEffectiveRolesForRequest,
  resolveAuthorizedStudentIdsForUser,
  resolveTenantSchoolId,
  belongsToTenant,
  enforceSeparationOfDuties,
  requireSector,
  resolveTenantSubType,
  resolveAuthoritativeSector,
  resolveAuthoritativeInstitution,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { computeSectorGrade, EDUCATION_SECTOR_PRESETS } from '../../src/services/sectorConfig';
import type { GradingModelType } from '../../src/types';

export const academicsRouter = Router();
academicsRouter.use(requireAuth);

function computeGradeServer(scoreOutOf100: number, curriculumType: string = 'Ugandan UNEB Traditional', explicitGradingModel?: GradingModelType) {
  if (explicitGradingModel && explicitGradingModel !== 'UGANDA_UNEB_AND_CBC') {
    const res = computeSectorGrade(scoreOutOf100, 100, explicitGradingModel);
    return {
      grade: res.letterGrade,
      competencyLevel: explicitGradingModel === 'PRIMARY_COMPETENCY_AND_PLE' || explicitGradingModel === 'TVET_COMPETENCY_BASED' ? res.letterGrade : undefined,
      descriptor: res.descriptor,
      gradePoint: res.gradePoint,
    };
  }
  if (curriculumType === 'Ugandan CBC (NCDC)') {
    if (scoreOutOf100 >= 80) return { grade: '3', competencyLevel: '3 - Outstanding', descriptor: 'Outstanding competency achieved' };
    if (scoreOutOf100 >= 50) return { grade: '2', competencyLevel: '2 - Moderate', descriptor: 'Moderate competency achieved' };
    return { grade: '1', competencyLevel: '1 - Basic', descriptor: 'Basic competency achieved, requires remediation' };
  }
  if (curriculumType === 'Higher Ed GPA 5.0' || curriculumType === 'HIGHER_ED_GPA_5_0') {
    const r = computeSectorGrade(scoreOutOf100, 100, 'HIGHER_ED_GPA_5_0');
    return { grade: r.letterGrade, descriptor: r.descriptor, gradePoint: r.gradePoint };
  }
  if (curriculumType === 'Higher Ed GPA 4.0' || curriculumType === 'HIGHER_ED_GPA_4_0') {
    const r = computeSectorGrade(scoreOutOf100, 100, 'HIGHER_ED_GPA_4_0');
    return { grade: r.letterGrade, descriptor: r.descriptor, gradePoint: r.gradePoint };
  }
  if (curriculumType === 'ECTS Grading' || curriculumType === 'ECTS_GRADING') {
    const r = computeSectorGrade(scoreOutOf100, 100, 'ECTS_GRADING');
    return { grade: r.letterGrade, descriptor: r.descriptor, gradePoint: r.gradePoint };
  }
  if (curriculumType === 'TVET Competency' || curriculumType === 'TVET_COMPETENCY_BASED') {
    const r = computeSectorGrade(scoreOutOf100, 100, 'TVET_COMPETENCY_BASED');
    return { grade: r.letterGrade, competencyLevel: r.letterGrade, descriptor: r.descriptor };
  }
  if (scoreOutOf100 >= 85) return { grade: 'D1', descriptor: 'Distinction 1 (Outstanding)' };
  if (scoreOutOf100 >= 75) return { grade: 'D2', descriptor: 'Distinction 2 (Excellent)' };
  if (scoreOutOf100 >= 68) return { grade: 'C3', descriptor: 'Credit 3 (Very Good)' };
  if (scoreOutOf100 >= 60) return { grade: 'C4', descriptor: 'Credit 4 (Good)' };
  if (scoreOutOf100 >= 52) return { grade: 'C5', descriptor: 'Credit 5 (Above Average)' };
  if (scoreOutOf100 >= 45) return { grade: 'C6', descriptor: 'Credit 6 (Satisfactory)' };
  if (scoreOutOf100 >= 38) return { grade: 'P7', descriptor: 'Pass 7 (Fair)' };
  if (scoreOutOf100 >= 30) return { grade: 'P8', descriptor: 'Pass 8 (Subsidiary)' };
  return { grade: 'F9', descriptor: 'Fail 9 (Unsatisfactory)' };
}

function appendAudit(db: any, req: AuthenticatedRequest, schoolId: string, action: string, details: string) {
  if (!db.auditLogs) db.auditLogs = [];
  db.auditLogs.unshift({
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    timestamp: new Date().toISOString(),
    userId: req.user?.id || 'system',
    username: req.user?.username || 'system',
    userRole: req.user?.role || 'Staff',
    action: action as any,
    details,
  });
}

// =========================================================================
// SUBJECT MANAGEMENT ROUTES (STRICT RBAC & TENANT ISOLATION)
// =========================================================================

academicsRouter.get('/subjects', requirePermission('Subject Management', 'View'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const activeSchoolId = resolveTenantSchoolId(req, db);

    let list = (db.subjects || []).filter((s: any) => belongsToTenant(s.schoolId, activeSchoolId));

    if (req.query.department && req.query.department !== 'ALL') {
      list = list.filter((s: any) => s.department === req.query.department);
    }
    if (req.query.educationLevel && req.query.educationLevel !== 'ALL') {
      list = list.filter((s: any) => s.educationLevel === req.query.educationLevel);
    }
    if (req.query.activeOnly === 'true') {
      list = list.filter((s: any) => s.isActive !== false);
    }
    if (req.query.classId && req.query.classId !== 'ALL') {
      list = list.filter((s: any) => Array.isArray(s.classIds) && s.classIds.includes(req.query.classId));
    }
    if (req.query.search) {
      const q = String(req.query.search).toLowerCase();
      list = list.filter(
        (s: any) =>
          String(s.subjectName || s.name || '').toLowerCase().includes(q) ||
          String(s.subjectCode || s.code || '').toLowerCase().includes(q) ||
          String(s.department || '').toLowerCase().includes(q)
      );
    }

    const enrolments = (db.subjectEnrolments || []).filter((e: any) => belongsToTenant(e.schoolId, activeSchoolId) && e.isActive !== false);
    const tenantStaff = (db.staff || []).filter((st: any) => belongsToTenant(st.schoolId, activeSchoolId));
    const tenantUsers = (db.users || []).filter((u: any) => belongsToTenant(u.schoolId, activeSchoolId));
    const resolveTeacherName = (tid: string) => {
      const st = tenantStaff.find((x: any) => x.id === tid || x.linkedUserId === tid || x.staffNumber === tid);
      if (st?.fullName) return st.fullName;
      const usr = tenantUsers.find((u: any) => u.id === tid);
      return usr?.fullName || usr?.username || '';
    };

    const enriched = list.map((s: any) => {
      const teacherNames = Array.isArray(s.teacherIds)
        ? s.teacherIds.map((tid: string) => resolveTeacherName(tid)).filter(Boolean)
        : [];
      return {
        ...s,
        teacherNames,
        enrolledCount: enrolments.filter((e: any) => e.subjectId === s.id).length,
      };
    });

    res.json({ success: true, subjects: enriched, count: enriched.length });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

academicsRouter.post(
  '/subjects',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Academic Administrator', 'Department Head', 'Platform Administrator'),
  requirePermission('Subject Management', 'Create'),
  (req: AuthenticatedRequest, res) => {
    try {
      const user = req.user;
      if (user?.role === 'Bursar' || user?.role === 'Finance Officer') {
        return res.status(403).json({ success: false, error: 'Forbidden: Bursar role has no authorization to manage curriculum subjects.' });
      }

      const {
        subjectCode,
        subjectName,
        department,
        classification,
        curriculumType,
        educationLevel,
        category,
        description,
        classIds,
        teacherIds,
      } = req.body;

      if (!subjectCode || !subjectName || !department) {
        return res.status(400).json({ success: false, error: 'Subject code, name, and department are required.' });
      }

      const db = readServerDB();
      const activeSchoolId = resolveTenantSchoolId(req, db);
      if (!db.subjects) db.subjects = [];

      const normalizedCode = String(subjectCode).trim().toUpperCase();
      const duplicate = db.subjects.find(
        (s: any) =>
          belongsToTenant(s.schoolId, activeSchoolId) &&
          String(s.subjectCode || s.code || '').toUpperCase() === normalizedCode
      );

      if (duplicate) {
        return res.status(400).json({
          success: false,
          error: `Subject code "${normalizedCode}" is already in use by "${duplicate.subjectName || duplicate.name}" in this institution.`,
        });
      }

      const now = new Date().toISOString();
      const newSubject = {
        id: `subj-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
        schoolId: activeSchoolId,
        subjectCode: normalizedCode,
        subjectName: String(subjectName).trim(),
        department: String(department).trim(),
        classification: classification || 'Core',
        curriculumType: curriculumType || 'Ugandan CBC (NCDC)',
        educationLevel: educationLevel || 'Lower Secondary',
        category: category || 'Sciences & Math',
        description: description ? String(description).trim() : '',
        classIds: Array.isArray(classIds) ? classIds : [],
        teacherIds: Array.isArray(teacherIds) ? teacherIds : [],
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };

      db.subjects.push(newSubject);
      appendAudit(db, req, activeSchoolId, 'SUBJECT_CREATE', `Registered curriculum subject "${newSubject.subjectName}" (${newSubject.subjectCode}) under ${newSubject.department}.`);
      writeServerDB(db);
      res.status(201).json({ success: true, subject: newSubject });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.post(
  '/subjects/bulk-import',
  requirePermission('Subject Management', 'Create'),
  (req: AuthenticatedRequest, res) => {
    try {
      const rows = Array.isArray(req.body?.subjects) ? req.body.subjects : [];
      if (rows.length === 0) {
        return res.status(400).json({ success: false, error: 'Provide a non-empty subjects array to import.' });
      }

      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      if (!db.subjects) db.subjects = [];

      const imported: any[] = [];
      const errors: Array<{ row: number; code?: string; reason: string }> = [];
      const now = new Date().toISOString();

      rows.forEach((raw: any, idx: number) => {
        const code = String(raw.subjectCode || raw.code || '').trim().toUpperCase();
        const name = String(raw.subjectName || raw.name || '').trim();
        const dept = String(raw.department || 'General Studies').trim();
        if (!code || !name) {
          errors.push({ row: idx + 1, code, reason: 'Missing required subjectCode or subjectName.' });
          return;
        }
        const exists = db.subjects.some(
          (s: any) => belongsToTenant(s.schoolId, schoolId) && String(s.subjectCode || s.code || '').toUpperCase() === code
        );
        if (exists) {
          errors.push({ row: idx + 1, code, reason: `Duplicate subject code ${code} in this school.` });
          return;
        }
        const subj = {
          id: `subj-${Date.now()}-${idx}-${Math.floor(100 + Math.random() * 900)}`,
          schoolId,
          subjectCode: code,
          subjectName: name,
          department: dept,
          classification: raw.classification || 'Core',
          curriculumType: raw.curriculumType || 'Ugandan CBC (NCDC)',
          educationLevel: raw.educationLevel || 'Lower Secondary',
          category: raw.category || 'Academic',
          description: raw.description || '',
          classIds: Array.isArray(raw.classIds) ? raw.classIds : typeof raw.classIds === 'string' && raw.classIds ? raw.classIds.split(';').map((c: string) => c.trim()).filter(Boolean) : [],
          teacherIds: Array.isArray(raw.teacherIds) ? raw.teacherIds : [],
          isActive: true,
          createdAt: now,
          updatedAt: now,
        };
        db.subjects.push(subj);
        imported.push(subj);
      });

      appendAudit(db, req, schoolId, 'SUBJECT_BULK_IMPORT', `Imported ${imported.length} subjects (${errors.length} skipped).`);
      writeServerDB(db);
      res.status(201).json({
        success: true,
        importedCount: imported.length,
        skippedCount: errors.length,
        imported,
        errors,
      });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.put(
  '/subjects/:id',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Academic Administrator', 'Department Head', 'Platform Administrator'),
  requirePermission('Subject Management', 'Edit'),
  (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      if (req.user?.role === 'Bursar' || req.user?.role === 'Finance Officer') {
        return res.status(403).json({ success: false, error: 'Forbidden: Bursar role has no authorization to manage curriculum subjects.' });
      }

      const db = readServerDB();
      const activeSchoolId = resolveTenantSchoolId(req, db);
      if (!db.subjects) db.subjects = [];
      const index = db.subjects.findIndex((s: any) => s.id === id);

      if (index === -1) return res.status(404).json({ success: false, error: 'Subject not found.' });

      const existing = db.subjects[index];
      if (!belongsToTenant(existing.schoolId, activeSchoolId) && req.user?.role !== 'Platform Administrator') {
        return res.status(403).json({ success: false, error: 'Cross-School Protection: Cannot edit subject belonging to another institution.' });
      }

      if (req.body.subjectCode) {
        const newCode = String(req.body.subjectCode).trim().toUpperCase();
        const duplicate = db.subjects.find(
          (s: any) =>
            s.id !== id &&
            belongsToTenant(s.schoolId, activeSchoolId) &&
            String(s.subjectCode || s.code || '').toUpperCase() === newCode
        );
        if (duplicate) {
          return res.status(400).json({ success: false, error: `Subject code "${newCode}" is already in use by "${duplicate.subjectName}".` });
        }
        existing.subjectCode = newCode;
      }

      if (req.body.subjectName) existing.subjectName = String(req.body.subjectName).trim();
      if (req.body.department) existing.department = String(req.body.department).trim();
      if (req.body.classification) existing.classification = req.body.classification;
      if (req.body.curriculumType) existing.curriculumType = req.body.curriculumType;
      if (req.body.educationLevel) existing.educationLevel = req.body.educationLevel;
      if (req.body.category) existing.category = req.body.category;
      if (req.body.description !== undefined) existing.description = req.body.description;
      if (req.body.classIds) existing.classIds = req.body.classIds;
      if (req.body.teacherIds) existing.teacherIds = req.body.teacherIds;
      if (req.body.isActive !== undefined) existing.isActive = Boolean(req.body.isActive);
      existing.updatedAt = new Date().toISOString();

      db.subjects[index] = existing;
      appendAudit(db, req, activeSchoolId, 'SUBJECT_UPDATE', `Updated subject "${existing.subjectName}" (${existing.subjectCode}).`);
      writeServerDB(db);
      res.json({ success: true, subject: existing });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.put(
  '/subjects/:id/status',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Academic Administrator', 'Platform Administrator'),
  requirePermission('Subject Management', 'Edit'),
  (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const { isActive } = req.body;
      const db = readServerDB();
      const activeSchoolId = resolveTenantSchoolId(req, db);
      const subject = (db.subjects || []).find((s: any) => s.id === id);

      if (!subject) return res.status(404).json({ success: false, error: 'Subject not found.' });
      if (!belongsToTenant(subject.schoolId, activeSchoolId) && req.user?.role !== 'Platform Administrator') {
        return res.status(403).json({ success: false, error: 'Unauthorized: Cannot change subject from another school.' });
      }

      subject.isActive = Boolean(isActive);
      subject.updatedAt = new Date().toISOString();
      const action = subject.isActive ? 'SUBJECT_ACTIVATE' : 'SUBJECT_DEACTIVATE';
      appendAudit(db, req, activeSchoolId, action, `${subject.isActive ? 'Reactivated' : 'Deactivated'} subject "${subject.subjectName}" (${subject.subjectCode}) while preserving historical marks.`);
      writeServerDB(db);
      res.json({ success: true, subject });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.delete(
  '/subjects/:id',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Academic Administrator', 'Platform Administrator'),
  requirePermission('Subject Management', 'Delete'),
  (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const db = readServerDB();
      const activeSchoolId = resolveTenantSchoolId(req, db);
      if (!db.subjects) db.subjects = [];
      const index = db.subjects.findIndex((s: any) => s.id === id);

      if (index === -1) return res.status(404).json({ success: false, error: 'Subject not found.' });
      const subject = db.subjects[index];
      if (!belongsToTenant(subject.schoolId, activeSchoolId) && req.user?.role !== 'Platform Administrator') {
        return res.status(403).json({ success: false, error: 'Unauthorized: Cannot delete subject from another school.' });
      }

      const hasTimetable = (db.timetableSlots || []).some((ts: any) => ts.schoolId === activeSchoolId && ts.subjectId === id);
      const hasMarks = (db.markSheets || []).some((ms: any) => ms.schoolId === activeSchoolId && ms.subjectId === id) ||
        (db.studentMarks || []).some((sm: any) => sm.schoolId === activeSchoolId && sm.subjectId === id);
      const hasEnrolments = (db.subjectEnrolments || []).some((se: any) => se.schoolId === activeSchoolId && se.subjectId === id);

      if (hasTimetable || hasMarks || hasEnrolments) {
        // Soft deactivate to maintain integrity of existing schedule & historical exam records
        subject.isActive = false;
        subject.updatedAt = new Date().toISOString();
        appendAudit(db, req, activeSchoolId, 'SUBJECT_DEACTIVATE', `Subject "${subject.subjectName}" has historical timetable, enrolment, or exam records; soft-deactivated to preserve data integrity.`);
        writeServerDB(db);
        return res.json({
          success: true,
          softDeleted: true,
          message: `Subject "${subject.subjectName}" has existing academic records. It has been safely deactivated to preserve history.`,
        });
      }

      db.subjects.splice(index, 1);
      appendAudit(db, req, activeSchoolId, 'SUBJECT_DELETE', `Deleted unallocated subject "${subject.subjectName}" (${subject.subjectCode}).`);
      writeServerDB(db);
      res.json({ success: true, message: `Subject "${subject.subjectName}" successfully removed.` });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

// =========================================================================
// SUBJECT ENROLMENTS (LEARNER <-> SUBJECT)
// =========================================================================

academicsRouter.get('/subjects/:id/enrolments', requirePermission('Subject Management', 'View'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const subject = (db.subjects || []).find((s: any) => s.id === req.params.id && belongsToTenant(s.schoolId, schoolId));
    if (!subject) return res.status(404).json({ success: false, error: 'Subject not found in this school.' });

    const academicYear = req.query.academicYear as string | undefined;
    const includeInactive = req.query.includeInactive === 'true';

    const list = (db.subjectEnrolments || []).filter((e: any) => {
      if (!belongsToTenant(e.schoolId, schoolId)) return false;
      if (e.subjectId !== subject.id) return false;
      if (academicYear && e.academicYear !== academicYear) return false;
      if (!includeInactive && e.isActive === false) return false;
      return true;
    });

    res.json({ success: true, subject, enrolments: list, count: list.length });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

academicsRouter.post('/subjects/:id/enrolments', requirePermission('Subject Management', 'Edit'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const subject = (db.subjects || []).find((s: any) => s.id === req.params.id && belongsToTenant(s.schoolId, schoolId));
    if (!subject) return res.status(404).json({ success: false, error: 'Subject not found in this school.' });
    if (subject.isActive === false) {
      return res.status(400).json({ success: false, error: 'Cannot enroll learners into an inactive subject.' });
    }

    const studentIds: string[] = Array.isArray(req.body.studentIds)
      ? req.body.studentIds
      : req.body.studentId
      ? [req.body.studentId]
      : [];
    if (studentIds.length === 0) {
      return res.status(400).json({ success: false, error: 'At least one studentId is required.' });
    }

    const academicYear = String(req.body.academicYear || db.schoolProfile?.academicYear || new Date().getFullYear());
    const term = String(req.body.term || db.schoolProfile?.academicTerm || 'Term 1');
    const isCompulsory = Boolean(req.body.isCompulsory ?? (subject.classification === 'Core'));

    if (!db.subjectEnrolments) db.subjectEnrolments = [];
    const created: any[] = [];
    const skipped: string[] = [];
    const now = new Date().toISOString();

    for (const sid of studentIds) {
      const student = (db.students || []).find((st: any) => (st.id === sid || st.studentId === sid) && belongsToTenant(st.schoolId, schoolId));
      if (!student) {
        skipped.push(`${sid} (student not found)`);
        continue;
      }
      const dup = db.subjectEnrolments.find(
        (e: any) =>
          e.schoolId === schoolId &&
          e.subjectId === subject.id &&
          e.studentId === student.id &&
          e.academicYear === academicYear &&
          e.isActive !== false
      );
      if (dup) {
        skipped.push(`${student.fullName} (already enrolled)`);
        continue;
      }
      const rec = {
        id: `senr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        schoolId,
        studentId: student.id,
        admissionNumber: student.admissionNumber,
        studentName: student.fullName,
        classGrade: student.classGrade,
        stream: student.stream || 'North',
        subjectId: subject.id,
        subjectCode: subject.subjectCode,
        subjectName: subject.subjectName,
        academicYear,
        term,
        isCompulsory,
        isActive: true,
        enrolledAt: now,
      };
      db.subjectEnrolments.push(rec);
      created.push(rec);
    }

    appendAudit(db, req, schoolId, 'SUBJECT_ENROLMENT', `Enrolled ${created.length} learner(s) in ${subject.subjectName} (${academicYear}).`);
    writeServerDB(db);
    res.status(201).json({ success: true, enrolled: created, skipped });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

academicsRouter.delete('/subjects/:id/enrolments/:enrolmentId', requirePermission('Subject Management', 'Edit'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    if (!db.subjectEnrolments) db.subjectEnrolments = [];
    const idx = db.subjectEnrolments.findIndex(
      (e: any) => e.id === req.params.enrolmentId && e.subjectId === req.params.id && belongsToTenant(e.schoolId, schoolId)
    );
    if (idx === -1) return res.status(404).json({ success: false, error: 'Enrolment record not found.' });

    db.subjectEnrolments[idx].isActive = false;
    db.subjectEnrolments[idx].droppedAt = new Date().toISOString();
    appendAudit(db, req, schoolId, 'SUBJECT_UNENROL', `Deactivated subject enrolment ${req.params.enrolmentId}.`);
    writeServerDB(db);
    res.json({ success: true, message: 'Subject enrolment deactivated.' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =========================================================================
// CLASSES, DEPARTMENTS & TIMETABLE ROUTES
// =========================================================================

academicsRouter.get('/classes', requirePermission('Academic Structure', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const classes = (db.schoolClasses || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
  res.json({ success: true, classes });
});

academicsRouter.post('/classes', requirePermission('Academic Structure', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { className, classCode, level, curriculumType, streams } = req.body;
  if (!className || !classCode) return res.status(400).json({ success: false, error: 'className and classCode are required.' });
  if (!db.schoolClasses) db.schoolClasses = [];
  const cls = {
    id: `cls-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    schoolId,
    className: String(className).trim(),
    classCode: String(classCode).trim(),
    level: level || 'Lower Secondary',
    curriculumType: curriculumType || 'Ugandan CBC (NCDC)',
    streams: Array.isArray(streams) ? streams : ['North', 'South'],
    createdAt: new Date().toISOString(),
  };
  db.schoolClasses.push(cls);
  appendAudit(db, req, schoolId, 'CLASS_CREATE', `Created class ${cls.className} (${cls.classCode}).`);
  writeServerDB(db);
  res.status(201).json({ success: true, classItem: cls });
});

academicsRouter.put('/classes/:id', requirePermission('Academic Structure', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  if (!db.schoolClasses) db.schoolClasses = [];
  const idx = db.schoolClasses.findIndex((c: any) => c.id === req.params.id && belongsToTenant(c.schoolId, schoolId));
  if (idx === -1) return res.status(404).json({ success: false, error: 'Class not found.' });
  const existing = db.schoolClasses[idx];
  const { className, classCode, level, streams, capacity, classTeacherId, classTeacherName } = req.body;
  db.schoolClasses[idx] = {
    ...existing,
    className: className ? String(className).trim() : existing.className,
    classCode: classCode ? String(classCode).trim() : existing.classCode,
    level: level || existing.level,
    streams: Array.isArray(streams) ? streams : existing.streams,
    capacity: capacity !== undefined ? Number(capacity) : existing.capacity,
    classTeacherId: classTeacherId !== undefined ? classTeacherId : existing.classTeacherId,
    classTeacherName: classTeacherName !== undefined ? classTeacherName : existing.classTeacherName,
    updatedAt: new Date().toISOString(),
  };
  appendAudit(db, req, schoolId, 'CLASS_UPDATE', `Updated class ${db.schoolClasses[idx].className}.`);
  writeServerDB(db);
  res.json({ success: true, classItem: db.schoolClasses[idx] });
});

academicsRouter.get('/departments', requirePermission('Academic Structure', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const departments = (db.academicDepartments || []).filter((d: any) => belongsToTenant(d.schoolId, schoolId));
  res.json({ success: true, departments });
});

academicsRouter.post('/departments', requirePermission('Academic Structure', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { name, code, headOfDepartmentName } = req.body;
  if (!name || !code) return res.status(400).json({ success: false, error: 'Department name and code are required.' });
  if (!db.academicDepartments) db.academicDepartments = [];
  const dept = {
    id: `dept-${Date.now()}`,
    schoolId,
    name: String(name).trim(),
    code: String(code).trim().toUpperCase(),
    headOfDepartmentName: headOfDepartmentName || '',
  };
  db.academicDepartments.push(dept);
  writeServerDB(db);
  res.status(201).json({ success: true, department: dept });
});

academicsRouter.get('/timetable', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const activeSchoolId = resolveTenantSchoolId(req, db);

    let slots = (db.timetableSlots || []).filter((s: any) => belongsToTenant(s.schoolId, activeSchoolId));
    if (req.query.classGrade) slots = slots.filter((s: any) => s.classGrade === req.query.classGrade);
    if (req.query.stream) slots = slots.filter((s: any) => s.stream === req.query.stream);

    res.json({ success: true, slots, count: slots.length });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

academicsRouter.post(
  '/timetable',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Academic Administrator', 'Platform Administrator'),
  (req: AuthenticatedRequest, res) => {
    try {
      const { classGrade, stream, dayOfWeek, periodNumber, startTime, endTime, subjectId, subjectName, teacherId, teacherName, roomName } = req.body;
      if (!classGrade || !stream || !dayOfWeek || !periodNumber || !subjectId) {
        return res.status(400).json({ success: false, error: 'Class, stream, day, period, and subject are required.' });
      }

      const db = readServerDB();
      const activeSchoolId = resolveTenantSchoolId(req, db);
      if (!db.timetableSlots) db.timetableSlots = [];

      // Conflict check within tenant school (Class, Teacher, and Room)
      const normRoom = roomName ? String(roomName).trim().toLowerCase() : '';
      const collision = db.timetableSlots.find((s: any) => {
        if (!belongsToTenant(s.schoolId, activeSchoolId)) return false;
        if (s.dayOfWeek !== dayOfWeek || Number(s.periodNumber) !== Number(periodNumber)) return false;
        const classConflict = s.classGrade === classGrade && s.stream === stream;
        const teacherConflict = Boolean(teacherId && s.teacherId === teacherId && teacherId !== 't-assigned');
        const roomConflict = Boolean(normRoom && s.roomName && String(s.roomName).trim().toLowerCase() === normRoom);
        return classConflict || teacherConflict || roomConflict;
      });
      if (collision) {
        const conflictReason =
          collision.classGrade === classGrade && collision.stream === stream
            ? `class ${classGrade} (${stream}) is already booked`
            : teacherId && collision.teacherId === teacherId && teacherId !== 't-assigned'
              ? `teacher ${collision.teacherName || teacherId} is already assigned`
              : `room "${roomName}" is already occupied`;
        return res.status(409).json({
          success: false,
          code: 'TIMETABLE_CONFLICT',
          error: `Timetable conflict on ${dayOfWeek} Period ${periodNumber}: ${conflictReason} (${collision.classGrade} ${collision.stream}).`,
        });
      }

      const newSlot = {
        id: `slot-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
        schoolId: activeSchoolId,
        classGrade,
        stream,
        dayOfWeek,
        periodNumber: Number(periodNumber),
        startTime: startTime || '08:00',
        endTime: endTime || '08:40',
        subjectId,
        subjectName,
        teacherId: teacherId || 't-assigned',
        teacherName: teacherName || 'Staff Teacher',
        roomName: roomName || 'Classroom',
        createdAt: new Date().toISOString(),
      };

      db.timetableSlots.push(newSlot);
      appendAudit(db, req, activeSchoolId, 'TIMETABLE_SLOT_CREATE', `Scheduled ${subjectName} on ${dayOfWeek} Period ${periodNumber} for ${classGrade} (${stream}).`);
      writeServerDB(db);
      res.status(201).json({ success: true, slot: newSlot });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.put(
  '/timetable/:id',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Academic Administrator', 'Platform Administrator'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      if (!db.timetableSlots) db.timetableSlots = [];
      const index = db.timetableSlots.findIndex((s: any) => s.id === req.params.id);
      if (index === -1) return res.status(404).json({ success: false, error: 'Timetable slot not found.' });
      if (!belongsToTenant(db.timetableSlots[index].schoolId, schoolId)) {
        return res.status(403).json({ success: false, error: 'Cross-tenant access denied.' });
      }
      const next = { ...db.timetableSlots[index], ...req.body };
      const normRoom = next.roomName ? String(next.roomName).trim().toLowerCase() : '';
      const collision = db.timetableSlots.find((s: any, i: number) => {
        if (i === index || !belongsToTenant(s.schoolId, schoolId)) return false;
        if (s.dayOfWeek !== next.dayOfWeek || Number(s.periodNumber) !== Number(next.periodNumber)) return false;
        const classConflict = s.classGrade === next.classGrade && s.stream === next.stream;
        const teacherConflict = Boolean(next.teacherId && s.teacherId === next.teacherId && next.teacherId !== 't-assigned');
        const roomConflict = Boolean(normRoom && s.roomName && String(s.roomName).trim().toLowerCase() === normRoom);
        return classConflict || teacherConflict || roomConflict;
      });
      if (collision) {
        return res.status(409).json({
          success: false,
          code: 'TIMETABLE_CONFLICT',
          error: `Timetable conflict on ${next.dayOfWeek} Period ${next.periodNumber} with ${collision.classGrade} (${collision.stream}).`,
        });
      }
      db.timetableSlots[index] = {
        ...next,
        schoolId,
        updatedAt: new Date().toISOString(),
      };
      appendAudit(db, req, schoolId, 'TIMETABLE_SLOT_UPDATE', `Updated timetable slot ${req.params.id}.`);
      writeServerDB(db);
      res.json({ success: true, slot: db.timetableSlots[index] });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.delete(
  '/timetable/:id',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Academic Administrator', 'Platform Administrator'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      if (!db.timetableSlots) db.timetableSlots = [];
      const index = db.timetableSlots.findIndex((s: any) => s.id === req.params.id);
      if (index === -1) return res.status(404).json({ success: false, error: 'Timetable slot not found.' });
      if (!belongsToTenant(db.timetableSlots[index].schoolId, schoolId)) {
        return res.status(403).json({ success: false, error: 'Cross-tenant access denied.' });
      }
      const removed = db.timetableSlots.splice(index, 1)[0];
      appendAudit(db, req, schoolId, 'TIMETABLE_SLOT_DELETE', `Removed timetable slot for ${removed.subjectName} on ${removed.dayOfWeek} P${removed.periodNumber}.`);
      writeServerDB(db);
      res.json({ success: true, message: 'Slot removed from schedule.' });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.get('/timetable/conflicts', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const slots = (db.timetableSlots || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
    const conflicts = detectTimetableConflicts(slots);
    res.json({
      success: true,
      slotCount: slots.length,
      conflictCount: conflicts.length,
      canPublish: conflicts.length === 0,
      conflicts,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

academicsRouter.post(
  '/timetable/generate',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Academic Administrator', 'Director of Studies (DOS)', 'Platform Administrator'),
  (req: AuthenticatedRequest, res) => {
    try {
      const { requests, days, periodsPerDay, breakAfterPeriods, teacherUnavailable, commit } = req.body || {};
      if (!Array.isArray(requests) || requests.length === 0) {
        return res.status(400).json({ success: false, error: 'requests array of class/subject/teacher lesson requirements is required.' });
      }
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const existingSlots = (db.timetableSlots || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
      const result = generateConflictFreeTimetable({
        schoolId,
        days,
        periodsPerDay,
        breakAfterPeriods,
        teacherUnavailable,
        requests,
        existingSlots,
      });
      if (commit && result.conflicts.length === 0 && result.generatedSlots.length > 0) {
        if (!db.timetableSlots) db.timetableSlots = [];
        db.timetableSlots.push(...result.generatedSlots);
        appendAudit(db, req, schoolId, 'TIMETABLE_GENERATE', `Committed ${result.generatedSlots.length} conflict-free slots via deterministic constraint solver.`);
        writeServerDB(db);
      }
      res.json({ success: true, committed: Boolean(commit && result.conflicts.length === 0), ...result });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.post(
  '/timetable/approve',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Academic Administrator', 'Director of Studies (DOS)'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const slots = (db.timetableSlots || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
      const conflicts = detectTimetableConflicts(slots);
      if (conflicts.length > 0) {
        return res.status(409).json({
          success: false,
          code: 'TIMETABLE_CONFLICTS_REMAIN',
          error: `Cannot publish timetable: ${conflicts.length} unresolved conflict(s) detected.`,
          conflicts,
        });
      }
      const now = new Date().toISOString();
      for (const s of slots) {
        s.approvalStatus = 'APPROVED';
        s.approvedByUserId = req.user?.id || 'admin';
        s.approvedAt = now;
      }
      appendAudit(db, req, schoolId, 'TIMETABLE_APPROVE', `Approved and published conflict-free timetable (${slots.length} slots).`);
      writeServerDB(db);
      res.json({ success: true, approvedCount: slots.length, approvedAt: now });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

// =========================================================================
// PART 4: A-LEVEL SUBJECT COMBINATIONS MODULE
// =========================================================================

academicsRouter.get('/combinations', requireSector('SECONDARY'), requirePermission('A-Level Combinations', 'View'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const subType = resolveTenantSubType(db, schoolId, 'SECONDARY');
    if (subType === 'O_LEVEL') {
      return res.status(403).json({ success: false, code: 'SECTOR_ACCESS_DENIED', error: 'A-Level Combinations are not available for O-Level only Secondary institutions.' });
    }
    const rules = (db.institutionalRulesConfig || []).find((r: any) => belongsToTenant(r.schoolId, schoolId));
    const enabled = db.settings?.enableALevelCombinations !== false && (rules ? rules.enableALevelCombinations !== false : true);

    let combos = (db.aLevelCombinations || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
    if (req.query.activeOnly === 'true') combos = combos.filter((c: any) => c.isActive !== false);
    if (req.query.track && req.query.track !== 'ALL') combos = combos.filter((c: any) => c.track === req.query.track);

    const activeEnrolments = (db.combinationEnrolments || []).filter(
      (e: any) => belongsToTenant(e.schoolId, schoolId) && e.isActive !== false
    );

    const enriched = combos.map((c: any) => ({
      ...c,
      enrolledCount: activeEnrolments.filter((e: any) => e.combinationId === c.id).length,
    }));

    res.json({ success: true, enabled, combinations: enriched });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

academicsRouter.post(
  '/combinations',
  requireSector('SECONDARY'),
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Academic Administrator'),
  requirePermission('A-Level Combinations', 'Create'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const subType = resolveTenantSubType(db, schoolId, 'SECONDARY');
      if (subType === 'O_LEVEL') {
        return res.status(403).json({ success: false, code: 'SECTOR_ACCESS_DENIED', error: 'A-Level Combinations cannot be created in an O-Level only Secondary institution.' });
      }
      const rules = (db.institutionalRulesConfig || []).find((r: any) => belongsToTenant(r.schoolId, schoolId));
      if (db.settings?.enableALevelCombinations === false || (rules && rules.enableALevelCombinations === false)) {
        return res.status(400).json({ success: false, error: 'A-Level Combinations module is disabled in School Settings.' });
      }

      const { code, name, track, principalSubjects, subsidiarySubjects, eligibleClasses, description, subjectTeachers } = req.body;
      if (!code || !name || !Array.isArray(principalSubjects) || principalSubjects.length < 2) {
        return res.status(400).json({
          success: false,
          error: 'Combination code, name, and at least 2 principal subjects are required.',
        });
      }

      if (!db.aLevelCombinations) db.aLevelCombinations = [];
      const normalizedCode = String(code).trim().toUpperCase();
      if (db.aLevelCombinations.some((c: any) => belongsToTenant(c.schoolId, schoolId) && String(c.code).toUpperCase() === normalizedCode)) {
        return res.status(400).json({ success: false, error: `Combination code "${normalizedCode}" already exists in this school.` });
      }

      const now = new Date().toISOString();
      const combo = {
        id: `comb-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        schoolId,
        code: normalizedCode,
        name: String(name).trim(),
        track: track || 'Sciences',
        principalSubjects,
        subsidiarySubjects: Array.isArray(subsidiarySubjects) ? subsidiarySubjects : [],
        subjectTeachers: Array.isArray(subjectTeachers) ? subjectTeachers : [],
        eligibleClasses: Array.isArray(eligibleClasses) && eligibleClasses.length > 0 ? eligibleClasses : ['Senior 5', 'Senior 6'],
        description: description || '',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };

      db.aLevelCombinations.push(combo);
      appendAudit(db, req, schoolId, 'COMBINATION_CREATE', `Created A-Level combination ${combo.code} — ${combo.name}.`);
      writeServerDB(db);
      res.status(201).json({ success: true, combination: combo });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.put(
  '/combinations/:id',
  requireSector('SECONDARY'),
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Academic Administrator'),
  requirePermission('A-Level Combinations', 'Edit'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      if (resolveTenantSubType(db, schoolId, 'SECONDARY') === 'O_LEVEL') {
        return res.status(403).json({ success: false, code: 'SECTOR_ACCESS_DENIED', error: 'A-Level Combinations are restricted from O-Level institutions.' });
      }
      if (!db.aLevelCombinations) db.aLevelCombinations = [];
      const idx = db.aLevelCombinations.findIndex((c: any) => c.id === req.params.id);
      if (idx === -1) return res.status(404).json({ success: false, error: 'Combination not found.' });
      if (!belongsToTenant(db.aLevelCombinations[idx].schoolId, schoolId)) {
        return res.status(403).json({ success: false, error: 'Cross-tenant access denied.' });
      }

      const existing = db.aLevelCombinations[idx];
      if (req.body.code) {
        const nextCode = String(req.body.code).trim().toUpperCase();
        const dup = db.aLevelCombinations.find(
          (c: any) => c.id !== existing.id && belongsToTenant(c.schoolId, schoolId) && String(c.code).toUpperCase() === nextCode
        );
        if (dup) return res.status(400).json({ success: false, error: `Combination code "${nextCode}" is already used.` });
        existing.code = nextCode;
      }

      if (req.body.name) existing.name = String(req.body.name).trim();
      if (req.body.track) existing.track = req.body.track;
      if (Array.isArray(req.body.principalSubjects)) existing.principalSubjects = req.body.principalSubjects;
      if (Array.isArray(req.body.subsidiarySubjects)) existing.subsidiarySubjects = req.body.subsidiarySubjects;
      if (Array.isArray(req.body.subjectTeachers)) existing.subjectTeachers = req.body.subjectTeachers;
      if (Array.isArray(req.body.eligibleClasses)) existing.eligibleClasses = req.body.eligibleClasses;
      if (req.body.description !== undefined) existing.description = req.body.description;
      if (req.body.isActive !== undefined) existing.isActive = Boolean(req.body.isActive);
      existing.updatedAt = new Date().toISOString();

      appendAudit(db, req, schoolId, 'COMBINATION_UPDATE', `Updated A-Level combination ${existing.code}.`);
      writeServerDB(db);
      res.json({ success: true, combination: existing });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.delete(
  '/combinations/:id',
  requireSector('SECONDARY'),
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Academic Administrator'),
  requirePermission('A-Level Combinations', 'Delete'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      if (resolveTenantSubType(db, schoolId, 'SECONDARY') === 'O_LEVEL') {
        return res.status(403).json({ success: false, code: 'SECTOR_ACCESS_DENIED', error: 'A-Level Combinations are restricted from O-Level institutions.' });
      }
      if (!db.aLevelCombinations) db.aLevelCombinations = [];
      const idx = db.aLevelCombinations.findIndex((c: any) => c.id === req.params.id);
      if (idx === -1) return res.status(404).json({ success: false, error: 'Combination not found.' });
      if (!belongsToTenant(db.aLevelCombinations[idx].schoolId, schoolId)) {
        return res.status(403).json({ success: false, error: 'Cross-tenant access denied.' });
      }

      const combo = db.aLevelCombinations[idx];
      const hasHistory = (db.combinationEnrolments || []).some((e: any) => e.schoolId === schoolId && e.combinationId === combo.id);
      if (hasHistory) {
        combo.isActive = false;
        combo.updatedAt = new Date().toISOString();
        appendAudit(db, req, schoolId, 'COMBINATION_DEACTIVATE', `Deactivated combination ${combo.code} preserving historical student enrolments.`);
        writeServerDB(db);
        return res.json({ success: true, softDeleted: true, combination: combo });
      }

      db.aLevelCombinations.splice(idx, 1);
      appendAudit(db, req, schoolId, 'COMBINATION_DELETE', `Deleted unused combination ${combo.code}.`);
      writeServerDB(db);
      res.json({ success: true, message: 'Combination removed.' });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.get('/combination-enrolments', requireSector('SECONDARY'), requirePermission('A-Level Combinations', 'View'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    if (resolveTenantSubType(db, schoolId, 'SECONDARY') === 'O_LEVEL') {
      return res.status(403).json({ success: false, code: 'SECTOR_ACCESS_DENIED', error: 'A-Level Combinations are unavailable for O-Level institutions.' });
    }
    let list = (db.combinationEnrolments || []).filter((e: any) => belongsToTenant(e.schoolId, schoolId));
    if (req.query.academicYear) list = list.filter((e: any) => e.academicYear === req.query.academicYear);
    if (req.query.classGrade) list = list.filter((e: any) => e.classGrade === req.query.classGrade);
    if (req.query.combinationId) list = list.filter((e: any) => e.combinationId === req.query.combinationId);
    if (req.query.activeOnly === 'true') list = list.filter((e: any) => e.isActive !== false);

    const changeLogs = (db.combinationChangeLogs || []).filter((l: any) => belongsToTenant(l.schoolId, schoolId));
    res.json({ success: true, enrolments: list, changeLogs });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

academicsRouter.post(
  '/combination-enrolments',
  requireSector('SECONDARY'),
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Academic Administrator', 'Registrar'),
  requirePermission('A-Level Combinations', 'Create'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      if (resolveTenantSubType(db, schoolId, 'SECONDARY') === 'O_LEVEL') {
        return res.status(403).json({ success: false, code: 'SECTOR_ACCESS_DENIED', error: 'A-Level Combinations are unavailable for O-Level institutions.' });
      }
      const rules = (db.institutionalRulesConfig || []).find((r: any) => belongsToTenant(r.schoolId, schoolId));
      if (db.settings?.enableALevelCombinations === false || (rules && rules.enableALevelCombinations === false)) {
        return res.status(400).json({ success: false, error: 'A-Level Combinations feature is currently disabled in School Settings.' });
      }

      const { studentId, combinationId, academicYear, term, reason } = req.body;
      if (!studentId || !combinationId) {
        return res.status(400).json({ success: false, error: 'studentId and combinationId are required.' });
      }

      const student = (db.students || []).find(
        (s: any) => (s.id === studentId || s.studentId === studentId) && belongsToTenant(s.schoolId, schoolId)
      );
      if (!student) return res.status(404).json({ success: false, error: 'Student not found in this school.' });

      const combo = (db.aLevelCombinations || []).find(
        (c: any) => c.id === combinationId && belongsToTenant(c.schoolId, schoolId)
      );
      if (!combo) return res.status(404).json({ success: false, error: 'Combination not found in this school.' });
      if (combo.isActive === false) {
        return res.status(400).json({ success: false, error: `Cannot assign learner to inactive combination "${combo.code}".` });
      }

      const year = String(academicYear || db.schoolProfile?.academicYear || new Date().getFullYear());
      const activeTerm = String(term || db.schoolProfile?.academicTerm || 'Term 1');

      if (!db.combinationEnrolments) db.combinationEnrolments = [];
      if (!db.combinationChangeLogs) db.combinationChangeLogs = [];

      const existingActive = db.combinationEnrolments.find(
        (e: any) => e.schoolId === schoolId && e.studentId === student.id && e.academicYear === year && e.isActive !== false
      );
      if (existingActive) {
        return res.status(400).json({
          success: false,
          error: `Student ${student.fullName} already has an active combination (${existingActive.combinationCode}) in ${year}. Use the change/transfer combination workflow to preserve history.`,
        });
      }

      const now = new Date().toISOString();
      const rec = {
        id: `cenr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        schoolId,
        studentId: student.id,
        admissionNumber: student.admissionNumber,
        studentName: student.fullName,
        classGrade: student.classGrade,
        stream: student.stream || combo.code,
        combinationId: combo.id,
        combinationCode: combo.code,
        combinationName: combo.name,
        academicYear: year,
        term: activeTerm,
        isActive: true,
        assignedBy: req.user?.username || 'Academic Admin',
        assignedAt: now,
        reason: reason || 'Initial A-Level placement',
      };

      db.combinationEnrolments.push(rec);
      appendAudit(db, req, schoolId, 'COMBINATION_ASSIGN', `Assigned ${student.fullName} (${student.admissionNumber}) to ${combo.code} for ${year}.`);
      writeServerDB(db);
      res.status(201).json({ success: true, enrolment: rec });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.post(
  '/combination-enrolments/:id/change',
  requireSector('SECONDARY'),
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Academic Administrator'),
  requirePermission('A-Level Combinations', 'Edit'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      if (resolveTenantSubType(db, schoolId, 'SECONDARY') === 'O_LEVEL') {
        return res.status(403).json({ success: false, code: 'SECTOR_ACCESS_DENIED', error: 'A-Level Combinations are unavailable for O-Level institutions.' });
      }
      const { newCombinationId, reason } = req.body;
      if (!newCombinationId || !reason) {
        return res.status(400).json({ success: false, error: 'newCombinationId and transfer reason are required.' });
      }

      const oldEnrolment = (db.combinationEnrolments || []).find(
        (e: any) => e.id === req.params.id && belongsToTenant(e.schoolId, schoolId)
      );
      if (!oldEnrolment) return res.status(404).json({ success: false, error: 'Current combination enrolment not found.' });

      const newCombo = (db.aLevelCombinations || []).find(
        (c: any) => c.id === newCombinationId && belongsToTenant(c.schoolId, schoolId)
      );
      if (!newCombo) return res.status(404).json({ success: false, error: 'Target combination not found.' });
      if (newCombo.isActive === false) return res.status(400).json({ success: false, error: 'Cannot transfer to an inactive combination.' });
      if (oldEnrolment.combinationId === newCombo.id && oldEnrolment.isActive !== false) {
        return res.status(400).json({ success: false, error: 'Student is already enrolled in this combination.' });
      }

      const now = new Date().toISOString();
      oldEnrolment.isActive = false;
      oldEnrolment.endDate = now;
      oldEnrolment.changedToCombinationId = newCombo.id;

      const newEnrolment = {
        id: `cenr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        schoolId,
        studentId: oldEnrolment.studentId,
        admissionNumber: oldEnrolment.admissionNumber,
        studentName: oldEnrolment.studentName,
        classGrade: oldEnrolment.classGrade,
        stream: newCombo.code,
        combinationId: newCombo.id,
        combinationCode: newCombo.code,
        combinationName: newCombo.name,
        academicYear: oldEnrolment.academicYear,
        term: oldEnrolment.term,
        isActive: true,
        assignedBy: req.user?.username || 'Academic Admin',
        assignedAt: now,
        reason,
      };
      db.combinationEnrolments.push(newEnrolment);

      if (!db.combinationChangeLogs) db.combinationChangeLogs = [];
      const log = {
        id: `clog-${Date.now()}`,
        schoolId,
        studentId: oldEnrolment.studentId,
        studentName: oldEnrolment.studentName,
        academicYear: oldEnrolment.academicYear,
        fromCombinationId: oldEnrolment.combinationId,
        fromCombinationCode: oldEnrolment.combinationCode,
        toCombinationId: newCombo.id,
        toCombinationCode: newCombo.code,
        reason: String(reason).trim(),
        changedByUserId: req.user?.id,
        changedByName: req.user?.fullName || req.user?.username,
        changedAt: now,
      };
      db.combinationChangeLogs.unshift(log);

      appendAudit(db, req, schoolId, 'COMBINATION_CHANGE', `Transferred ${oldEnrolment.studentName} from ${oldEnrolment.combinationCode} to ${newCombo.code}. Reason: ${reason}`);
      writeServerDB(db);
      res.json({ success: true, previousEnrolment: oldEnrolment, newEnrolment, changeLog: log });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.get('/combinations/:id/students', requireSector('SECONDARY'), requirePermission('A-Level Combinations', 'View'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    if (resolveTenantSubType(db, schoolId, 'SECONDARY') === 'O_LEVEL') {
      return res.status(403).json({ success: false, code: 'SECTOR_ACCESS_DENIED', error: 'A-Level Combinations are unavailable for O-Level institutions.' });
    }
    const combo = (db.aLevelCombinations || []).find((c: any) => c.id === req.params.id && belongsToTenant(c.schoolId, schoolId));
    if (!combo) return res.status(404).json({ success: false, error: 'Combination not found.' });

    const year = req.query.academicYear as string | undefined;
    const enrolments = (db.combinationEnrolments || []).filter(
      (e: any) =>
        belongsToTenant(e.schoolId, schoolId) &&
        e.combinationId === combo.id &&
        e.isActive !== false &&
        (!year || e.academicYear === year)
    );
    res.json({ success: true, combination: combo, students: enrolments, count: enrolments.length });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

academicsRouter.get('/combinations/reports/enrolment-summary', requireSector('SECONDARY'), requirePermission('A-Level Combinations', 'View'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    if (resolveTenantSubType(db, schoolId, 'SECONDARY') === 'O_LEVEL') {
      return res.status(403).json({ success: false, code: 'SECTOR_ACCESS_DENIED', error: 'A-Level Combinations are unavailable for O-Level institutions.' });
    }
    const year = req.query.academicYear as string | undefined;

    const combos = (db.aLevelCombinations || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
    const enrolments = (db.combinationEnrolments || []).filter(
      (e: any) => belongsToTenant(e.schoolId, schoolId) && e.isActive !== false && (!year || e.academicYear === year)
    );

    const byCombination = combos.map((c: any) => ({
      combinationId: c.id,
      code: c.code,
      name: c.name,
      track: c.track,
      isActive: c.isActive !== false,
      studentCount: enrolments.filter((e: any) => e.combinationId === c.id).length,
    }));

    const subjectCountMap = new Map<string, { subjectName: string; combinationCount: number; studentCount: number }>();
    for (const c of combos) {
      const count = enrolments.filter((e: any) => e.combinationId === c.id).length;
      const allSubs = [...(c.principalSubjects || []), ...(c.subsidiarySubjects || [])];
      for (const s of allSubs) {
        const key = typeof s === 'string' ? s : s.subjectName || s.subjectCode || String(s);
        const cur = subjectCountMap.get(key) || { subjectName: key, combinationCount: 0, studentCount: 0 };
        cur.combinationCount += 1;
        cur.studentCount += count;
        subjectCountMap.set(key, cur);
      }
    }

    res.json({
      success: true,
      totalActiveEnrolments: enrolments.length,
      byCombination,
      bySubject: Array.from(subjectCountMap.values()).sort((a, b) => b.studentCount - a.studentCount),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =========================================================================
// PART 9A: DOWNLOADABLE CLASS LISTS (WITH PERMISSION-GATED GUARDIAN CONTACTS)
// =========================================================================

academicsRouter.get('/class-lists', requirePermission('Student Passport', 'View'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { classGrade, stream, academicYear, term, combinationId, status, includeGuardians } = req.query;

    let students = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
    if (classGrade && classGrade !== 'ALL') students = students.filter((s: any) => s.classGrade === classGrade);
    if (stream && stream !== 'ALL') students = students.filter((s: any) => (s.stream || '') === stream);
    if (status && status !== 'ALL') {
      students = students.filter((s: any) => (s.status || 'Active') === status);
    } else {
      students = students.filter((s: any) => !['Withdrawn', 'Graduated', 'Transferred Out'].includes(s.status));
    }

    const comboEnrolments = (db.combinationEnrolments || []).filter(
      (e: any) => belongsToTenant(e.schoolId, schoolId) && e.isActive !== false && (!academicYear || e.academicYear === academicYear)
    );
    if (combinationId && combinationId !== 'ALL') {
      const allowedIds = new Set(comboEnrolments.filter((e: any) => e.combinationId === combinationId).map((e: any) => e.studentId));
      students = students.filter((s: any) => allowedIds.has(s.id));
    }

    const effectiveRoles = getEffectiveRolesForRequest(req, db);
    const canExportGuardianContacts =
      effectiveRoles.some((r) => hasServerPermission(db, r, 'Student Passport', 'Export')) ||
      effectiveRoles.some((r) =>
        ['headteacher', 'school owner', 'administrator', 'deputy headteacher', 'academic administrator', 'registrar', 'class teacher'].includes(
          normalizeServerRoleName(r)
        )
      );

    const rows = students
      .sort((a: any, b: any) => String(a.fullName || '').localeCompare(String(b.fullName || '')))
      .map((s: any, idx: number) => {
        const combo = comboEnrolments.find((e: any) => e.studentId === s.id);
        const primaryGuardian = (db.guardians || []).find(
          (g: any) =>
            belongsToTenant(g.schoolId, schoolId) &&
            (g.studentId === s.id || (Array.isArray(g.linkedStudentIds) && g.linkedStudentIds.includes(s.id)))
        );
        return {
          sn: idx + 1,
          id: s.id,
          studentId: s.studentId || s.id,
          admissionNumber: s.admissionNumber || s.studentId,
          fullName: s.fullName,
          gender: s.gender || '',
          dateOfBirth: s.dateOfBirth || '',
          classGrade: s.classGrade,
          stream: s.stream || '',
          house: s.house || '',
          combinationCode: combo?.combinationCode || '',
          status: s.status || 'Active',
          guardianName: includeGuardians === 'true' && canExportGuardianContacts ? (primaryGuardian?.fullName || s.guardianName || '') : undefined,
          guardianPhone: includeGuardians === 'true' && canExportGuardianContacts ? (primaryGuardian?.phoneNumber || primaryGuardian?.phone || s.guardianPhone || '') : undefined,
          guardianEmail: includeGuardians === 'true' && canExportGuardianContacts ? (primaryGuardian?.email || s.guardianEmail || '') : undefined,
        };
      });

    if (req.query.format === 'csv') {
      const csvCell = (val: any) => `"${String(val ?? '').replace(/"/g, '""')}"`;
      const headers = ['SN', 'Admission No', 'Student ID', 'Full Name', 'Gender', 'Class', 'Stream', 'Combination', 'Status'];
      if (includeGuardians === 'true' && canExportGuardianContacts) {
        headers.push('Guardian Name', 'Guardian Phone', 'Guardian Email');
      }
      const lines = [
        headers.map(csvCell).join(','),
        ...rows.map((r: any) => {
          const vals = [r.sn, r.admissionNumber, r.studentId, r.fullName, r.gender, r.classGrade, r.stream, r.combinationCode, r.status];
          if (includeGuardians === 'true' && canExportGuardianContacts) {
            vals.push(r.guardianName, r.guardianPhone, r.guardianEmail);
          }
          return vals.map(csvCell).join(',');
        }),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="class-list-${String(classGrade || 'all').replace(/[^a-zA-Z0-9_-]/g, '')}.csv"`);
      return res.send(lines.join('\n'));
    }

    res.json({
      success: true,
      academicYear: academicYear || db.schoolProfile?.academicYear || String(new Date().getFullYear()),
      term: term || db.schoolProfile?.academicTerm || 'Term 1',
      canViewGuardianContacts: canExportGuardianContacts,
      total: rows.length,
      rows,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =========================================================================
// PART 9B: ASSESSMENTS, MARK SHEETS, VALIDATION, APPROVAL & AUDIT LOGS
// =========================================================================

academicsRouter.get('/assessments', requirePermission('Mark Sheets & Results', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const assessments = (db.assessments || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
  res.json({ success: true, assessments });
});

academicsRouter.post('/assessments', requirePermission('Mark Sheets & Results', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { title, assessmentType, subjectId, subjectName, classGrade, stream, academicYear, term, maxScore, weightPercent } = req.body;
  if (!title || !subjectId || !classGrade) {
    return res.status(400).json({ success: false, error: 'Title, subjectId, and classGrade are required.' });
  }
  if (!db.assessments) db.assessments = [];
  const assessment = {
    id: `ass-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    schoolId,
    title: String(title).trim(),
    assessmentType: assessmentType || 'End of Term Exam',
    subjectId,
    subjectName: subjectName || 'Subject',
    classGrade,
    stream: stream || 'ALL',
    academicYear: academicYear || db.schoolProfile?.academicYear || String(new Date().getFullYear()),
    term: term || db.schoolProfile?.academicTerm || 'Term 1',
    maxScore: Number(maxScore || 100),
    weightPercent: Number(weightPercent || 100),
    status: 'Published',
    createdBy: req.user?.fullName || req.user?.username,
    createdAt: new Date().toISOString(),
  };
  db.assessments.unshift(assessment);
  writeServerDB(db);
  res.status(201).json({ success: true, assessment });
});

academicsRouter.get('/mark-sheets', requirePermission('Mark Sheets & Results', 'View'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    let sheets = (db.markSheets || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId));
    if (req.query.academicYear) sheets = sheets.filter((m: any) => m.academicYear === req.query.academicYear);
    if (req.query.term) sheets = sheets.filter((m: any) => m.term === req.query.term);
    if (req.query.classGrade && req.query.classGrade !== 'ALL') sheets = sheets.filter((m: any) => m.classGrade === req.query.classGrade);
    if (req.query.subjectId && req.query.subjectId !== 'ALL') sheets = sheets.filter((m: any) => m.subjectId === req.query.subjectId);
    if (req.query.status && req.query.status !== 'ALL') sheets = sheets.filter((m: any) => m.status === req.query.status);

    res.json({ success: true, markSheets: sheets });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

academicsRouter.post('/mark-sheets', requirePermission('Mark Sheets & Results', 'Create'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { academicYear, term, classGrade, stream, subjectId, examTitle, assessmentType, maxScore, allowNegativeScores } = req.body;
    if (!classGrade || !subjectId || !examTitle) {
      return res.status(400).json({ success: false, error: 'classGrade, subjectId, and examTitle are required.' });
    }

    const matchedSubject = (db.subjects || []).find((s: any) => s.id === subjectId && belongsToTenant(s.schoolId, schoolId));
    const matchedCourse = !matchedSubject
      ? (db.courseCatalogue || []).find((c: any) => c.id === subjectId && belongsToTenant(c.schoolId, schoolId))
      : null;
    const subject = matchedSubject || (matchedCourse
      ? {
          id: matchedCourse.id,
          subjectCode: matchedCourse.courseCode,
          subjectName: matchedCourse.courseTitle,
          curriculumType: 'Higher Education & TVET',
        }
      : null);
    if (!subject) return res.status(404).json({ success: false, error: 'Subject or course unit not found in this institution.' });

    const year = String(academicYear || db.schoolProfile?.academicYear || new Date().getFullYear());
    const activeTerm = String(term || db.schoolProfile?.academicTerm || 'Term 1');
    const cleanStream = stream || 'ALL';
    const numericMax = Number(maxScore || 100);
    if (Number.isNaN(numericMax) || numericMax <= 0) {
      return res.status(400).json({ success: false, error: 'maxScore must be a positive number.' });
    }

    if (!db.markSheets) db.markSheets = [];
    const existing = db.markSheets.find(
      (m: any) =>
        m.schoolId === schoolId &&
        m.academicYear === year &&
        m.term === activeTerm &&
        m.classGrade === classGrade &&
        m.stream === cleanStream &&
        m.subjectId === subjectId &&
        String(m.examTitle).toLowerCase() === String(examTitle).trim().toLowerCase()
    );
    if (existing) {
      return res.json({ success: true, existing: true, markSheet: existing });
    }

    // Build student entries from enrolled class/stream
    const students = (db.students || [])
      .filter(
        (s: any) =>
          belongsToTenant(s.schoolId, schoolId) &&
          s.classGrade === classGrade &&
          (cleanStream === 'ALL' || (s.stream || '') === cleanStream) &&
          !['Withdrawn', 'Graduated', 'Transferred Out'].includes(s.status)
      )
      .sort((a: any, b: any) => String(a.fullName || '').localeCompare(String(b.fullName || '')));

    const entries = students.map((s: any) => ({
      studentId: s.id,
      admissionNumber: s.admissionNumber || s.studentId,
      studentName: s.fullName,
      stream: s.stream || '',
      score: null, // Null strictly distinguishes missing mark from numeric 0
      percentage: null,
      grade: null,
      comment: '',
      updatedAt: null,
    }));

    const now = new Date().toISOString();
    const sheet = {
      id: `ms-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      schoolId,
      academicYear: year,
      term: activeTerm,
      classGrade,
      stream: cleanStream,
      subjectId: subject.id,
      subjectCode: subject.subjectCode,
      subjectName: subject.subjectName,
      curriculumType: subject.curriculumType || 'Ugandan UNEB Traditional',
      examTitle: String(examTitle).trim(),
      assessmentType: assessmentType || 'End of Term Exam',
      maxScore: numericMax,
      allowNegativeScores: Boolean(allowNegativeScores),
      status: 'Draft',
      createdByUserId: req.user?.id,
      createdByName: req.user?.fullName || req.user?.username,
      entries,
      createdAt: now,
      updatedAt: now,
    };

    db.markSheets.unshift(sheet);
    appendAudit(db, req, schoolId, 'MARKSHEET_CREATE', `Created mark sheet "${sheet.examTitle}" for ${classGrade} (${cleanStream}) — ${subject.subjectName}.`);
    writeServerDB(db);
    res.status(201).json({ success: true, markSheet: sheet });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

academicsRouter.get('/mark-sheets/:id', requirePermission('Mark Sheets & Results', 'View'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const sheet = (db.markSheets || []).find((m: any) => m.id === req.params.id && belongsToTenant(m.schoolId, schoolId));
    if (!sheet) return res.status(404).json({ success: false, error: 'Mark sheet not found.' });

    const auditLogs = (db.markAuditLogs || []).filter((l: any) => l.markSheetId === sheet.id && belongsToTenant(l.schoolId, schoolId));
    res.json({ success: true, markSheet: sheet, auditLogs });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

academicsRouter.get('/mark-sheets/:id/template', requirePermission('Mark Sheets & Results', 'View'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const sheet = (db.markSheets || []).find((m: any) => m.id === req.params.id && belongsToTenant(m.schoolId, schoolId));
    if (!sheet) return res.status(404).json({ success: false, error: 'Mark sheet not found.' });

    const templateRows = (sheet.entries || []).map((e: any) => ({
      admissionNumber: e.admissionNumber,
      studentId: e.studentId,
      studentName: e.studentName,
      classGrade: sheet.classGrade,
      stream: e.stream || sheet.stream,
      subjectCode: sheet.subjectCode,
      subjectName: sheet.subjectName,
      maxScore: sheet.maxScore,
      score: '',
      comment: '',
    }));

    res.json({ success: true, markSheet: sheet, templateRows });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

function applyScoresToMarkSheet(
  db: any,
  sheet: any,
  schoolId: string,
  req: AuthenticatedRequest,
  incomingEntries: Array<{ studentId?: string; admissionNumber?: string; score: any; comment?: string; reason?: string }>
) {
  const now = new Date().toISOString();
  if (!db.markAuditLogs) db.markAuditLogs = [];
  if (!db.studentMarks) db.studentMarks = [];

  const rejected: Array<{ identifier: string; value: any; reason: string }> = [];
  let updatedCount = 0;

  for (const item of incomingEntries) {
    const target = sheet.entries.find(
      (e: any) =>
        (item.studentId && e.studentId === item.studentId) ||
        (item.admissionNumber && String(e.admissionNumber).toUpperCase() === String(item.admissionNumber).toUpperCase())
    );
    if (!target) {
      rejected.push({ identifier: String(item.admissionNumber || item.studentId || 'unknown'), value: item.score, reason: 'Learner not found on this class mark sheet.' });
      continue;
    }

    let nextScore: number | null = null;
    if (item.score !== null && item.score !== undefined && String(item.score).trim() !== '') {
      const parsed = Number(item.score);
      if (Number.isNaN(parsed) || !Number.isFinite(parsed)) {
        rejected.push({ identifier: target.admissionNumber || target.studentName, value: item.score, reason: 'Non-numeric mark value rejected.' });
        continue;
      }
      if (!sheet.allowNegativeScores && parsed < 0) {
        rejected.push({ identifier: target.admissionNumber || target.studentName, value: item.score, reason: 'Negative scores are not permitted.' });
        continue;
      }
      if (parsed > sheet.maxScore) {
        rejected.push({
          identifier: target.admissionNumber || target.studentName,
          value: item.score,
          reason: `Score ${parsed} exceeds maximum score (${sheet.maxScore}).`,
        });
        continue;
      }
      nextScore = parsed;
    }

    const previousScore = target.score;
    const scoreChanged = previousScore !== nextScore;

    target.score = nextScore;
    if (nextScore !== null) {
      const pct = Math.round((nextScore / sheet.maxScore) * 100);
      const graded = computeGradeServer(pct, sheet.curriculumType);
      target.percentage = pct;
      target.grade = graded.grade;
    } else {
      target.percentage = null;
      target.grade = null;
    }
    if (item.comment !== undefined) target.comment = String(item.comment).trim();
    target.updatedAt = now;
    updatedCount++;

    // Sync into db.studentMarks for real report card aggregation
    const markIdx = db.studentMarks.findIndex(
      (sm: any) => sm.schoolId === schoolId && sm.markSheetId === sheet.id && sm.studentId === target.studentId
    );
    if (nextScore === null) {
      if (markIdx >= 0) db.studentMarks.splice(markIdx, 1);
    } else {
      const markRecord = {
        id: markIdx >= 0 ? db.studentMarks[markIdx].id : `sm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        schoolId,
        markSheetId: sheet.id,
        assessmentId: sheet.id,
        academicYear: sheet.academicYear,
        term: sheet.term,
        classGrade: sheet.classGrade,
        subjectId: sheet.subjectId,
        subjectName: sheet.subjectName,
        studentId: target.studentId,
        studentName: target.studentName,
        rawScore: nextScore,
        maxScore: sheet.maxScore,
        weightedScore: Math.round((nextScore / sheet.maxScore) * 100),
        grade: target.grade,
        assessmentType: sheet.assessmentType,
        teacherComments: target.comment || '',
        recordedBy: req.user?.fullName || req.user?.username,
        recordedAt: now,
      };
      if (markIdx >= 0) db.studentMarks[markIdx] = markRecord;
      else db.studentMarks.push(markRecord);
    }

    if (scoreChanged) {
      db.markAuditLogs.unshift({
        id: `maud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        schoolId,
        markSheetId: sheet.id,
        studentId: target.studentId,
        studentName: target.studentName,
        previousScore,
        newScore: nextScore,
        changedByUserId: req.user?.id,
        changedByName: req.user?.fullName || req.user?.username,
        reason: item.reason || 'Score entry update',
        timestamp: now,
      });
    }
  }

  sheet.updatedAt = now;
  return { updatedCount, rejected };
}

academicsRouter.post('/mark-sheets/:id/scores', requirePermission('Mark Sheets & Results', 'Edit'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const sheet = (db.markSheets || []).find((m: any) => m.id === req.params.id && belongsToTenant(m.schoolId, schoolId));
    if (!sheet) return res.status(404).json({ success: false, error: 'Mark sheet not found.' });
    if (sheet.status === 'Approved' || sheet.status === 'Locked') {
      return res.status(403).json({
        success: false,
        error: `Mark sheet is ${sheet.status} and cannot be edited without authorized administrator reopening.`,
      });
    }

    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    if (entries.length === 0) return res.status(400).json({ success: false, error: 'Provide entries array.' });

    const { updatedCount, rejected } = applyScoresToMarkSheet(db, sheet, schoolId, req, entries);
    if (rejected.length > 0 && updatedCount === 0) {
      return res.status(400).json({ success: false, error: rejected[0].reason, rejected });
    }

    writeServerDB(db);
    res.json({ success: true, updatedCount, rejected, markSheet: sheet });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

academicsRouter.post('/mark-sheets/:id/import', requirePermission('Mark Sheets & Results', 'Edit'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const sheet = (db.markSheets || []).find((m: any) => m.id === req.params.id && belongsToTenant(m.schoolId, schoolId));
    if (!sheet) return res.status(404).json({ success: false, error: 'Mark sheet not found.' });
    if (sheet.status === 'Approved' || sheet.status === 'Locked') {
      return res.status(403).json({ success: false, error: `Mark sheet is ${sheet.status} and locked.` });
    }

    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const { updatedCount, rejected } = applyScoresToMarkSheet(db, sheet, schoolId, req, rows);
    appendAudit(db, req, schoolId, 'MARKSHEET_IMPORT', `Imported ${updatedCount} mark entries (${rejected.length} rejected) into ${sheet.examTitle}.`);
    writeServerDB(db);
    res.json({ success: true, updatedCount, rejectedCount: rejected.length, rejected, markSheet: sheet });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

academicsRouter.post('/mark-sheets/:id/submit', requirePermission('Mark Sheets & Results', 'Edit'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const sheet = (db.markSheets || []).find((m: any) => m.id === req.params.id && belongsToTenant(m.schoolId, schoolId));
    if (!sheet) return res.status(404).json({ success: false, error: 'Mark sheet not found.' });
    if (sheet.status === 'Approved' || sheet.status === 'Locked') {
      return res.status(400).json({ success: false, error: `Mark sheet is already ${sheet.status}.` });
    }

    const now = new Date().toISOString();
    sheet.status = 'Submitted';
    sheet.submittedByUserId = req.user?.id;
    sheet.submittedByName = req.user?.fullName || req.user?.username;
    sheet.submittedAt = now;
    sheet.updatedAt = now;

    if (!db.markAuditLogs) db.markAuditLogs = [];
    db.markAuditLogs.unshift({
      id: `maud-${Date.now()}`,
      schoolId,
      markSheetId: sheet.id,
      studentId: 'SHEET',
      studentName: sheet.examTitle,
      previousScore: null,
      newScore: null,
      changedByUserId: req.user?.id,
      changedByName: sheet.submittedByName,
      reason: 'Mark sheet submitted for approval',
      timestamp: now,
    });

    appendAudit(db, req, schoolId, 'MARKSHEET_SUBMIT', `Submitted mark sheet "${sheet.examTitle}" for ${sheet.classGrade} ${sheet.subjectName}.`);
    writeServerDB(db);
    res.json({ success: true, markSheet: sheet });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

academicsRouter.post(
  '/mark-sheets/:id/approve',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Academic Administrator', 'Department Head'),
  requirePermission('Mark Sheets & Results', 'Approve'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const sheet = (db.markSheets || []).find((m: any) => m.id === req.params.id && belongsToTenant(m.schoolId, schoolId));
      if (!sheet) return res.status(404).json({ success: false, error: 'Mark sheet not found.' });

      if (!enforceSeparationOfDuties(req, sheet.submittedByUserId, res, 'mark sheet approval')) {
        return;
      }

      const lockImmediately = req.body?.lockImmediately !== false;
      const now = new Date().toISOString();
      sheet.status = lockImmediately ? 'Locked' : 'Approved';
      sheet.approvedByUserId = req.user?.id;
      sheet.approvedByName = req.user?.fullName || req.user?.username;
      sheet.approvedAt = now;
      if (lockImmediately) sheet.lockedAt = now;
      sheet.updatedAt = now;

      if (!db.markAuditLogs) db.markAuditLogs = [];
      db.markAuditLogs.unshift({
        id: `maud-${Date.now()}`,
        schoolId,
        markSheetId: sheet.id,
        studentId: 'SHEET',
        studentName: sheet.examTitle,
        previousScore: null,
        newScore: null,
        changedByUserId: req.user?.id,
        changedByName: sheet.approvedByName,
        reason: `Mark sheet ${sheet.status.toLowerCase()} by authorized reviewer`,
        timestamp: now,
      });

      appendAudit(db, req, schoolId, 'MARKSHEET_APPROVE', `${sheet.status} mark sheet "${sheet.examTitle}" (${sheet.classGrade} ${sheet.subjectName}).`);
      writeServerDB(db);
      res.json({ success: true, markSheet: sheet });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.post(
  '/mark-sheets/:id/reopen',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Academic Administrator'),
  (req: AuthenticatedRequest, res) => {
    try {
      const { reason } = req.body;
      if (!reason || String(reason).trim().length < 5) {
        return res.status(400).json({ success: false, error: 'A clear administrative reason is required to reopen a locked mark sheet.' });
      }
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const sheet = (db.markSheets || []).find((m: any) => m.id === req.params.id && belongsToTenant(m.schoolId, schoolId));
      if (!sheet) return res.status(404).json({ success: false, error: 'Mark sheet not found.' });

      const now = new Date().toISOString();
      sheet.status = 'Draft';
      sheet.updatedAt = now;
      if (!db.markAuditLogs) db.markAuditLogs = [];
      db.markAuditLogs.unshift({
        id: `maud-${Date.now()}`,
        schoolId,
        markSheetId: sheet.id,
        studentId: 'SHEET',
        studentName: sheet.examTitle,
        previousScore: null,
        newScore: null,
        changedByUserId: req.user?.id,
        changedByName: req.user?.fullName || req.user?.username,
        reason: `Reopened locked mark sheet: ${reason}`,
        timestamp: now,
      });
      appendAudit(db, req, schoolId, 'MARKSHEET_REOPEN', `Reopened mark sheet "${sheet.examTitle}". Reason: ${reason}`);
      writeServerDB(db);
      res.json({ success: true, markSheet: sheet });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.get('/mark-sheets/:id/export', requirePermission('Mark Sheets & Results', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const sheet = (db.markSheets || []).find((m: any) => m.id === req.params.id && belongsToTenant(m.schoolId, schoolId));
  if (!sheet) return res.status(404).json({ success: false, error: 'Mark sheet not found.' });
  const marks = (db.studentMarks || []).filter((mk: any) => belongsToTenant(mk.schoolId, schoolId) && mk.markSheetId === sheet.id);
  const csvCell = (val: any) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const lines = [
    ['Student ID', 'Full Name', 'Class', 'Stream', 'Subject', 'CA Score', 'Exam Score', 'Total', 'Grade', 'Comment'].map(csvCell).join(','),
    ...marks.map((mk: any) =>
      [mk.studentId, mk.studentName, mk.classGrade, mk.stream, mk.subjectName, mk.caScore ?? '', mk.examScore ?? '', mk.totalScore ?? mk.score ?? '', mk.grade ?? '', mk.comment ?? '']
        .map(csvCell)
        .join(',')
    ),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="mark-sheet-${sheet.id.replace(/[^a-zA-Z0-9_-]/g, '')}.csv"`);
  res.send(lines.join('\n'));
});

academicsRouter.get('/mark-sheets/:id/audit-logs', requirePermission('Mark Sheets & Results', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const logs = (db.markAuditLogs || []).filter((l: any) => belongsToTenant(l.schoolId, schoolId) && l.markSheetId === req.params.id);
  res.json({ success: true, auditLogs: logs });
});

// =========================================================================
// REAL-MARKS REPORT CARD ENGINE (ZERO Math.random() FABRICATION)
// =========================================================================

academicsRouter.get('/report-cards', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const normRole = normalizeServerRoleName(req.user?.role || '');
  const isRestrictedViewer = normRole === 'parent' || normRole === 'student';

  if (!isRestrictedViewer && !hasServerPermission(db, req.user!.role, 'Report Card Engine', 'View')) {
    return res.status(403).json({
      error: `Permission Denied: Role '${req.user?.role}' lacks 'View' permission for 'Report Card Engine'.`,
      module: 'Report Card Engine',
      action: 'View',
    });
  }

  let cards = (db.reportCards || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
  if (isRestrictedViewer) {
    const allowedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    if (req.query.studentId && !allowedIds.has(String(req.query.studentId))) {
      return res.status(403).json({ error: 'Access Denied: You may only view your own or linked child report cards.' });
    }
    cards = cards.filter((c: any) => allowedIds.has(String(c.studentId)));
  } else if (req.query.studentId) {
    cards = cards.filter((c: any) => c.studentId === req.query.studentId);
  }
  if (req.query.classGrade && req.query.classGrade !== 'ALL') cards = cards.filter((c: any) => c.classGrade === req.query.classGrade);
  if (req.query.term && req.query.term !== 'ALL') cards = cards.filter((c: any) => c.term === req.query.term);
  if (req.query.academicYear && req.query.academicYear !== 'ALL') cards = cards.filter((c: any) => c.academicYear === req.query.academicYear);
  res.json({ success: true, reportCards: cards });
});

academicsRouter.post('/report-cards/generate', requirePermission('Report Card Engine', 'Create'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { classGrade, term, academicYear } = req.body;
    if (!classGrade || !term || !academicYear) {
      return res.status(400).json({ success: false, error: 'classGrade, term, and academicYear are required.' });
    }

    const students = (db.students || []).filter(
      (s: any) =>
        belongsToTenant(s.schoolId, schoolId) &&
        s.classGrade === classGrade &&
        !['Withdrawn', 'Transferred Out'].includes(s.status)
    );
    const schoolSubjects = (db.subjects || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
    const tenantMarks = (db.studentMarks || []).filter(
      (m: any) =>
        belongsToTenant(m.schoolId, schoolId) &&
        m.academicYear === String(academicYear) &&
        m.term === String(term) &&
        m.classGrade === classGrade
    );
    const termConfig = (db.academicTerms || []).find((t: any) => t.termName === term) || { reportReleaseFeePolicy: 'Require 50% Clear' };
    const attendance = (db.studentAttendance || []).filter(
      (a: any) => belongsToTenant(a.schoolId, schoolId) && a.classGrade === classGrade
    );

    if (!db.reportCards) db.reportCards = [];
    const generated: any[] = [];
    const now = new Date().toISOString();

    for (const student of students) {
      const feeAccount = (db.studentFeeAccounts || []).find(
        (f: any) =>
          belongsToTenant(f.schoolId, schoolId) &&
          (f.studentId === student.id || f.studentId === student.studentId) &&
          (!f.academicYear || f.academicYear === String(academicYear))
      );
      const balance = feeAccount ? Number(feeAccount.outstandingBalanceUGX || 0) : 0;
      const totalFees = feeAccount ? Math.max(1, Number(feeAccount.netBilledUGX || feeAccount.totalBilledUGX || 1)) : 1;

      let isFeeBlocked = false;
      if (termConfig.reportReleaseFeePolicy === 'Require 100% Clear' && balance > 0) isFeeBlocked = true;
      else if (termConfig.reportReleaseFeePolicy === 'Require 50% Clear' && balance > totalFees * 0.5) isFeeBlocked = true;

      const sMarks = tenantMarks.filter((m: any) => m.studentId === student.id || m.studentId === student.studentId);
      const subjectMap = new Map<string, { subjectId: string; subjectName: string; ca: number[]; exam: number[]; comment: string; curriculumType: string }>();

      for (const mk of sMarks) {
        const subj = schoolSubjects.find((s: any) => s.id === mk.subjectId);
        const cur = subjectMap.get(mk.subjectId) || {
          subjectId: mk.subjectId,
          subjectName: mk.subjectName || subj?.subjectName || 'Subject',
          ca: [],
          exam: [],
          comment: mk.teacherComments || '',
          curriculumType: subj?.curriculumType || 'Ugandan UNEB Traditional',
        };
        const pct = Number(mk.weightedScore ?? Math.round((Number(mk.rawScore || 0) / Math.max(1, Number(mk.maxScore || 100))) * 100));
        if (String(mk.assessmentType || '').toLowerCase().includes('continuous') || String(mk.assessmentType || '').toLowerCase().includes('aoi')) {
          cur.ca.push(pct);
        } else {
          cur.exam.push(pct);
        }
        if (mk.teacherComments) cur.comment = mk.teacherComments;
        subjectMap.set(mk.subjectId, cur);
      }

      const sector = resolveAuthoritativeSector(db, schoolId);
      const tenantInst = resolveAuthoritativeInstitution(db, schoolId);
      const schoolGradingModel = tenantInst?.gradingModel || db.schoolProfile?.gradingModel || EDUCATION_SECTOR_PRESETS[sector].defaultGradingModel;
      const subjectGrades = Array.from(subjectMap.values()).map((entry) => {
        const caAvg = entry.ca.length > 0 ? Math.round(entry.ca.reduce((a, b) => a + b, 0) / entry.ca.length) : 0;
        const examAvg = entry.exam.length > 0 ? Math.round(entry.exam.reduce((a, b) => a + b, 0) / entry.exam.length) : 0;
        const total =
          entry.ca.length > 0 && entry.exam.length > 0
            ? Math.round(caAvg * 0.2 + examAvg * 0.8)
            : entry.exam.length > 0
            ? examAvg
            : caAvg;
        const { grade, competencyLevel } = computeGradeServer(total, entry.curriculumType, schoolGradingModel);
        return {
          subjectId: entry.subjectId,
          subjectName: entry.subjectName,
          caScore: Math.round(caAvg * 0.2),
          examScore: Math.round(examAvg * 0.8),
          totalScore: total,
          grade,
          competencyLevel,
          teacherComment: entry.comment || (total >= 70 ? 'Excellent mastery of concepts' : total >= 50 ? 'Steady progress' : 'Needs targeted support'),
        };
      });

      const avgScore =
        subjectGrades.length > 0
          ? Math.round(subjectGrades.reduce((sum, g) => sum + g.totalScore, 0) / subjectGrades.length)
          : 0;
      const overall = computeGradeServer(avgScore, 'Ugandan UNEB Traditional', schoolGradingModel);

      const stuAttendance = attendance.filter((a: any) => a.studentId === student.id || a.studentId === student.studentId);
      const presentDays = stuAttendance.filter((a: any) => a.status === 'Present' || a.status === 'Late').length;
      const absentDays = stuAttendance.filter((a: any) => a.status === 'Absent').length;

      const hashDigest = crypto
        .createHash('sha256')
        .update(`REP:${schoolId}:${student.id}:${academicYear}:${term}:${avgScore}`)
        .digest('hex')
        .toUpperCase();
      const verificationHash = `UG-REP-${String(student.studentId || student.id).slice(0, 4).toUpperCase()}-${hashDigest.slice(0, 4)}-${hashDigest.slice(4, 8)}`;

      const card = {
        id: `rep-${student.id}-${academicYear}-${term}`.replace(/\s+/g, '-'),
        schoolId,
        studentId: student.id,
        studentName: student.fullName,
        admissionNumber: student.admissionNumber,
        classGrade: student.classGrade,
        stream: student.stream || '',
        academicYear: String(academicYear),
        term: String(term),
        attendanceTotalDays: stuAttendance.length,
        attendancePresentDays: presentDays,
        attendanceAbsentDays: absentDays,
        subjectGrades,
        averageScore: avgScore,
        overallGrade: subjectGrades.length > 0 ? overall.grade : 'N/A',
        conductRating: subjectGrades.length > 0 ? (avgScore >= 70 ? 'Excellent' : avgScore >= 50 ? 'Good' : 'Fair') : 'Not Recorded',
        classTeacherComment:
          subjectGrades.length > 0
            ? `${student.fullName} achieved an average of ${avgScore}% across ${subjectGrades.length} assessed subject(s).`
            : 'No approved marks recorded yet for this term.',
        headTeacherComment:
          subjectGrades.length > 0
            ? (avgScore >= 50 ? 'Commendable effort. Keep focused.' : 'Requires academic reinforcement.')
            : '',
        promotionStatus: term.toLowerCase().includes('3') ? (avgScore >= 40 ? 'Promoted' : 'Repeat / Remedial') : 'Continuing',
        verificationHash,
        status: 'Approved',
        isFeeBlocked,
        outstandingBalanceUGX: balance,
        generatedAt: now,
      };

      const existingIdx = db.reportCards.findIndex((r: any) => r.id === card.id && r.schoolId === schoolId);
      if (existingIdx >= 0) db.reportCards[existingIdx] = card;
      else db.reportCards.unshift(card);
      generated.push(card);
    }

    appendAudit(db, req, schoolId, 'REPORT_CARDS_GENERATE', `Computed ${generated.length} report cards from real marks for ${classGrade} (${term} ${academicYear}).`);
    writeServerDB(db);
    res.json({ success: true, count: generated.length, reportCards: generated });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

function mapReportCardToPdfData(db: any, schoolId: string, card: any): ReportCardPdfData {
  const inst = (Array.isArray(db.v17Institutions) ? db.v17Institutions : []).find(
    (i: any) => i.id === schoolId || i.schoolId === schoolId
  );
  const sector = inst?.educationSector || inst?.sector || db.schoolProfile?.educationSector || 'SECONDARY';
  const institutionName = inst?.name || db.schoolProfile?.schoolName || schoolId;
  const institutionAddress = inst?.address || db.schoolProfile?.physicalAddress || '';
  const subjects = Array.isArray(card.subjectGrades)
    ? card.subjectGrades.map((sg: any) => ({
        subjectName: sg.subjectName || 'Subject',
        continuousAssessment: typeof sg.caScore === 'number' ? sg.caScore : (typeof sg.continuousAssessment === 'number' ? sg.continuousAssessment : null),
        examScore: typeof sg.examScore === 'number' ? sg.examScore : null,
        finalScore: typeof sg.finalScore === 'number' ? sg.finalScore : (typeof sg.score === 'number' ? sg.score : null),
        grade: sg.grade || null,
        teacherComment: sg.teacherComment || sg.comment || null,
      }))
    : [];

  return {
    institutionName,
    institutionAddress,
    sector,
    studentName: card.studentName || 'Unknown Learner',
    admissionNumber: card.admissionNumber || '',
    classGrade: card.classGrade || '',
    stream: card.stream || '',
    term: card.term || '',
    academicYear: card.academicYear || '',
    status: card.status || 'Approved',
    isFeeBlocked: Boolean(card.isFeeBlocked),
    attendancePresent: typeof card.attendancePresentDays === 'number' ? card.attendancePresentDays : null,
    attendanceTotal: typeof card.attendanceTotalDays === 'number' ? card.attendanceTotalDays : null,
    averageScore: typeof card.averageScore === 'number' ? card.averageScore : null,
    overallGrade: card.overallGrade || null,
    classTeacherComment: card.classTeacherComment || null,
    headteacherComment: card.headTeacherComment || null,
    verificationCode: card.verificationHash || card.id,
    dataProvenance: card.dataProvenance || 'REAL_INSTITUTIONAL_DATA',
    subjects,
  };
}

academicsRouter.get('/report-cards/:id/pdf', async (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const card = (db.reportCards || []).find(
      (c: any) => c.id === req.params.id && belongsToTenant(c.schoolId, schoolId)
    );
    if (!card) {
      return res.status(404).json({ success: false, error: 'Report card not found.' });
    }

    const normRole = normalizeServerRoleName(req.user?.role || '');
    const isRestrictedViewer = normRole === 'parent' || normRole === 'student';
    if (isRestrictedViewer) {
      const allowedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
      if (!allowedIds.has(String(card.studentId))) {
        return res.status(403).json({ success: false, error: 'Access Denied: Cannot download another learner report card.' });
      }
    } else if (!hasServerPermission(db, req.user!.role, 'Report Card Engine', 'View')) {
      return res.status(403).json({ success: false, error: 'Permission Denied for Report Card Engine.' });
    }

    const pdfBytes = await generateReportCardPdf(mapReportCardToPdfData(db, schoolId, card));
    const safeName = String(card.admissionNumber || card.id).replace(/[^a-zA-Z0-9_-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="report-card-${safeName}.pdf"`);
    res.send(Buffer.from(pdfBytes));
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Failed to generate report card PDF.' });
  }
});

academicsRouter.post('/report-cards/bulk-pdf', requirePermission('Report Card Engine', 'View'), async (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { classGrade, term, academicYear, reportCardIds } = req.body || {};

    let cards = (db.reportCards || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
    if (Array.isArray(reportCardIds) && reportCardIds.length > 0) {
      const idSet = new Set(reportCardIds.map(String));
      cards = cards.filter((c: any) => idSet.has(String(c.id)));
    } else {
      if (classGrade && classGrade !== 'ALL') cards = cards.filter((c: any) => c.classGrade === String(classGrade));
      if (term && term !== 'ALL') cards = cards.filter((c: any) => c.term === String(term));
      if (academicYear && academicYear !== 'ALL') cards = cards.filter((c: any) => c.academicYear === String(academicYear));
    }

    if (cards.length === 0) {
      return res.status(404).json({ success: false, error: 'No report cards found for the requested selection.' });
    }
    if (cards.length > 100) {
      return res.status(400).json({ success: false, error: 'Maximum 100 report cards per bulk PDF batch.' });
    }

    const pdfBytes = await generateBulkReportCardsPdf(cards.map((c: any) => mapReportCardToPdfData(db, schoolId, c)));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="bulk-report-cards-${String(classGrade || 'selection').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf"`);
    res.send(Buffer.from(pdfBytes));
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Failed to generate bulk report cards PDF.' });
  }
});

// =========================================================================
// PRIMARY: NURSERY COMPETENCY & PLE READINESS MILESTONES (V13)
// =========================================================================

academicsRouter.get('/nursery-competencies', requireSector('PRIMARY'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { classGrade, term, academicYear, studentId } = req.query;
    let records = (db.nurseryCompetencies || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
    if (classGrade && classGrade !== 'All') records = records.filter((c: any) => c.classGrade === String(classGrade));
    if (term) records = records.filter((c: any) => c.term === String(term));
    if (academicYear) records = records.filter((c: any) => c.academicYear === String(academicYear));
    if (studentId) records = records.filter((c: any) => c.studentId === String(studentId));

    const normRole = normalizeServerRoleName(req.user?.role || '');
    if (normRole === 'student' || normRole === 'parent') {
      const allowed = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
      records = records.filter((c: any) => allowed.has(String(c.studentId)));
    }
    res.json({ success: true, records });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

academicsRouter.post(
  '/nursery-competencies',
  requireSector('PRIMARY'),
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Director of Studies (DOS)', 'Teacher', 'Class Teacher'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const {
        studentId,
        term,
        academicYear,
        languageLiteracy,
        numeracyDiscovery,
        socialEmotional,
        motorSkillsHealth,
        pleReadinessStatus,
        teacherObservation,
      } = req.body || {};

      if (!studentId) return res.status(400).json({ success: false, error: 'studentId is required.' });
      const stu = (db.students || []).find(
        (s: any) => (s.id === studentId || s.studentId === studentId) && belongsToTenant(s.schoolId, schoolId)
      );
      if (!stu) return res.status(404).json({ success: false, error: 'Pupil not found in your school.' });

      const now = new Date().toISOString();
      const activeTerm = term || db.schoolProfile?.academicTerm || 'Term I';
      const activeYear = academicYear || db.schoolProfile?.academicYear || String(new Date().getFullYear());
      if (!Array.isArray(db.nurseryCompetencies)) db.nurseryCompetencies = [];

      const existingIdx = db.nurseryCompetencies.findIndex(
        (r: any) => belongsToTenant(r.schoolId, schoolId) && r.studentId === stu.id && r.term === activeTerm && r.academicYear === activeYear
      );

      const entry = {
        id: existingIdx >= 0 ? db.nurseryCompetencies[existingIdx].id : `nc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        schoolId,
        studentId: stu.id,
        studentName: stu.fullName,
        classGrade: stu.classGrade || '',
        term: activeTerm,
        academicYear: activeYear,
        languageLiteracy: languageLiteracy || 'Developing',
        numeracyDiscovery: numeracyDiscovery || 'Developing',
        socialEmotional: socialEmotional || 'Proficient',
        motorSkillsHealth: motorSkillsHealth || 'Proficient',
        pleReadinessStatus: pleReadinessStatus || (String(stu.classGrade || '').includes('P.7') || String(stu.classGrade || '').includes('P7') ? 'On Track' : 'Not Applicable'),
        teacherObservation: String(teacherObservation || '').trim(),
        assessedBy: req.user?.fullName || req.user?.username || 'Class Teacher',
        updatedAt: now,
      };

      if (existingIdx >= 0) db.nurseryCompetencies[existingIdx] = entry;
      else db.nurseryCompetencies.unshift(entry);

      writeServerDB(db);
      res.status(201).json({ success: true, record: entry });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

// =========================================================================
// SECONDARY BOARDING: DORMITORIES, BED ALLOCATIONS & EXEAT PASSES (V13)
// =========================================================================

academicsRouter.get('/boarding/dormitories', requireSector('SECONDARY'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const dormitories = (db.dormitories || []).filter((d: any) => belongsToTenant(d.schoolId, schoolId));
    const allocations = (db.bedAllocations || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId) && a.status === 'Active');
    const enriched = dormitories.map((d: any) => ({
      ...d,
      occupiedBeds: allocations.filter((a: any) => a.dormitoryId === d.id).length,
    }));
    res.json({ success: true, dormitories: enriched, allocations });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

academicsRouter.post(
  '/boarding/dormitories',
  requireSector('SECONDARY'),
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Warden', 'Matron', 'House Master'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const { name, gender, levelScope, capacity, matronOrWarden } = req.body || {};
      if (!name) return res.status(400).json({ success: false, error: 'Dormitory name is required.' });

      const dorm = {
        id: `dorm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        schoolId,
        name: String(name).trim(),
        gender: gender || 'Mixed',
        levelScope: levelScope || 'ALL',
        capacity: Math.max(1, Number(capacity || 40)),
        occupiedBeds: 0,
        matronOrWarden: matronOrWarden || req.user?.fullName || 'Boarding Warden',
        status: 'Active',
        createdAt: new Date().toISOString(),
      };
      if (!Array.isArray(db.dormitories)) db.dormitories = [];
      db.dormitories.push(dorm);
      writeServerDB(db);
      res.status(201).json({ success: true, dormitory: dorm });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.post(
  '/boarding/allocate',
  requireSector('SECONDARY'),
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Warden', 'Matron', 'House Master'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const { dormitoryId, studentId, bedNumber } = req.body || {};
      if (!dormitoryId || !studentId || !bedNumber) {
        return res.status(400).json({ success: false, error: 'dormitoryId, studentId, and bedNumber are required.' });
      }
      const dorm = (db.dormitories || []).find((d: any) => d.id === dormitoryId && belongsToTenant(d.schoolId, schoolId));
      if (!dorm) return res.status(404).json({ success: false, error: 'Dormitory not found.' });
      const stu = (db.students || []).find((s: any) => (s.id === studentId || s.studentId === studentId) && belongsToTenant(s.schoolId, schoolId));
      if (!stu) return res.status(404).json({ success: false, error: 'Student not found.' });

      if (!Array.isArray(db.bedAllocations)) db.bedAllocations = [];
      const activeAllocations = db.bedAllocations.filter((a: any) => belongsToTenant(a.schoolId, schoolId) && a.dormitoryId === dorm.id && a.status === 'Active' && a.studentId !== stu.id);
      if (activeAllocations.length >= Number(dorm.capacity || 40)) {
        return res.status(400).json({ success: false, error: `${dorm.name} is at full bed capacity (${dorm.capacity}).` });
      }

      // Vacate any prior active bed for this student
      for (const existing of db.bedAllocations) {
        if (belongsToTenant(existing.schoolId, schoolId) && existing.studentId === stu.id && existing.status === 'Active') {
          existing.status = 'Vacated';
        }
      }

      const now = new Date().toISOString();
      const alloc = {
        id: `bed-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        schoolId,
        dormitoryId: dorm.id,
        dormitoryName: dorm.name,
        bedNumber: String(bedNumber).trim(),
        studentId: stu.id,
        studentName: stu.fullName,
        classGrade: stu.classGrade || '',
        academicYear: db.schoolProfile?.academicYear || String(new Date().getFullYear()),
        allocatedAt: now,
        allocatedBy: req.user?.fullName || req.user?.username || 'Warden',
        status: 'Active',
      };
      db.bedAllocations.unshift(alloc);
      stu.residenceType = 'Boarding';
      stu.houseOrDorm = dorm.name;
      (stu as any).bedNumber = alloc.bedNumber;
      dorm.occupiedBeds = activeAllocations.length + 1;

      appendAudit(db, req, schoolId, 'SETTINGS_UPDATE', `Allocated ${stu.fullName} to ${dorm.name} Bed ${alloc.bedNumber}`);
      writeServerDB(db);
      res.status(201).json({ success: true, allocation: alloc });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.get('/boarding/exeat', requireSector('SECONDARY'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    let passes = (db.exeatPasses || []).filter((e: any) => belongsToTenant(e.schoolId, schoolId));
    const normRole = normalizeServerRoleName(req.user?.role || '');
    if (normRole === 'student' || normRole === 'parent') {
      const allowed = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
      passes = passes.filter((e: any) => allowed.has(String(e.studentId)));
    }
    res.json({ success: true, passes });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

academicsRouter.post(
  '/boarding/exeat',
  requireSector('SECONDARY'),
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Warden', 'Matron', 'House Master', 'Teacher', 'Class Teacher'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const { studentId, reason, destination, escortGuardian, departureDate, expectedReturnDate } = req.body || {};
      if (!studentId || !reason || !destination) {
        return res.status(400).json({ success: false, error: 'studentId, reason, and destination are required.' });
      }
      const stu = (db.students || []).find((s: any) => (s.id === studentId || s.studentId === studentId) && belongsToTenant(s.schoolId, schoolId));
      if (!stu) return res.status(404).json({ success: false, error: 'Student not found.' });

      const now = new Date().toISOString();
      const pass = {
        id: `ex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        schoolId,
        studentId: stu.id,
        studentName: stu.fullName,
        classGrade: stu.classGrade || '',
        dormitoryName: stu.houseOrDorm || 'Day / Unassigned',
        reason: String(reason).trim(),
        destination: String(destination).trim(),
        escortGuardian: String(escortGuardian || 'Parent / Authorized Guardian').trim(),
        departureDate: departureDate || now.split('T')[0],
        expectedReturnDate: expectedReturnDate || now.split('T')[0],
        status: 'Pending Approval',
        requestedByUserId: req.user?.id || 'warden',
        requestedByName: req.user?.fullName || req.user?.username || 'Boarding Staff',
        createdAt: now,
        updatedAt: now,
      };
      if (!Array.isArray(db.exeatPasses)) db.exeatPasses = [];
      db.exeatPasses.unshift(pass);
      writeServerDB(db);
      res.status(201).json({ success: true, pass });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

academicsRouter.put(
  '/boarding/exeat/:id/review',
  requireSector('SECONDARY'),
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Warden', 'Matron', 'Security'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const idx = (db.exeatPasses || []).findIndex((e: any) => e.id === req.params.id && belongsToTenant(e.schoolId, schoolId));
      if (idx === -1) return res.status(404).json({ success: false, error: 'Exeat pass not found.' });

      const current = db.exeatPasses[idx];
      const nextStatus = req.body?.status || 'Approved';
      if (nextStatus === 'Approved') {
        if (!enforceSeparationOfDuties(req, current.requestedByUserId, res, 'student exeat pass')) return;
      }

      const now = new Date().toISOString();
      db.exeatPasses[idx] = {
        ...current,
        status: nextStatus,
        reviewedByUserId: req.user?.id,
        reviewedByName: req.user?.fullName || req.user?.username || 'Approving Officer',
        reviewNote: req.body?.reviewNote || current.reviewNote || '',
        actualReturnDate: nextStatus === 'Returned' ? (req.body?.actualReturnDate || now.split('T')[0]) : current.actualReturnDate,
        updatedAt: now,
      };
      appendAudit(db, req, schoolId, 'SETTINGS_UPDATE', `Exeat pass ${current.id} (${current.studentName}) marked ${nextStatus}`);
      writeServerDB(db);
      res.json({ success: true, pass: db.exeatPasses[idx] });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

attachV310PgDomainEndpoints(academicsRouter, {
  domain: 'academics',
  table: 'ss_v306_academic_extensions',
  defaultRecordType: 'ACADEMIC_RECORD',
});

