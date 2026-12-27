import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  requireAuth,
  requirePermission,
  hasServerPermission,
  normalizeServerRoleName,
  getEffectiveRolesForRequest,
  resolveTenantSchoolId,
  belongsToTenant,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';

import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v306CoreBridgeRepo, requirePgOrAllowDevJson } from '../db/relational/v306Repositories';

export const reportsRouter = Router();
reportsRouter.use(requireAuth);
reportsRouter.use(requirePgOrAllowDevJson('reports'));

reportsRouter.get('/pg-summary', requirePermission('Report Designer', 'View'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const pgExec = resolveOperationalPgExecutor();
  if (!pgExec) {
    return res.json({ success: true, storage: 'JSON_FILE', available: false });
  }
  const summary = await v306CoreBridgeRepo.getOperationalReportsSummary(pgExec, schoolId);
  return res.json({ success: true, storage: 'POSTGRES_RELATIONAL', available: true, summary });
});

const REPORT_CATEGORY_FIELDS: Record<string, Array<{ key: string; label: string }>> = {
  Student: [
    { key: 'admissionNumber', label: 'Admission No.' },
    { key: 'fullName', label: 'Student Name' },
    { key: 'gender', label: 'Gender' },
    { key: 'dateOfBirth', label: 'Date of Birth' },
    { key: 'classGrade', label: 'Class' },
    { key: 'stream', label: 'Stream' },
    { key: 'residenceType', label: 'Day / Boarding' },
    { key: 'status', label: 'Status' },
    { key: 'enrolmentDate', label: 'Enrolment Date' },
  ],
  Class: [
    { key: 'classCode', label: 'Class Code' },
    { key: 'className', label: 'Class Name' },
    { key: 'level', label: 'School Section' },
    { key: 'streamsLabel', label: 'Streams' },
    { key: 'classTeacher', label: 'Class Teacher' },
    { key: 'studentCount', label: 'Total Students' },
    { key: 'maleCount', label: 'Boys' },
    { key: 'femaleCount', label: 'Girls' },
    { key: 'boardingCount', label: 'Boarding' },
    { key: 'dayCount', label: 'Day' },
  ],
  Academic: [
    { key: 'admissionNumber', label: 'Admission No.' },
    { key: 'studentName', label: 'Student Name' },
    { key: 'classGrade', label: 'Class' },
    { key: 'subjectName', label: 'Subject' },
    { key: 'assessmentType', label: 'Exam / Assessment' },
    { key: 'rawScore', label: 'Score' },
    { key: 'maxScore', label: 'Max Score' },
    { key: 'weightedScore', label: 'Percentage (%)' },
    { key: 'grade', label: 'Grade' },
    { key: 'term', label: 'Term' },
    { key: 'academicYear', label: 'Year' },
  ],
  Subject: [
    { key: 'subjectCode', label: 'Subject Code' },
    { key: 'subjectName', label: 'Subject Name' },
    { key: 'department', label: 'Department' },
    { key: 'classification', label: 'Core / Elective' },
    { key: 'educationLevel', label: 'Section' },
    { key: 'teacherNames', label: 'Assigned Teachers' },
    { key: 'enrolledCount', label: 'Learners Enrolled' },
    { key: 'status', label: 'Status' },
  ],
  Examination: [
    { key: 'examTitle', label: 'Examination Name' },
    { key: 'assessmentType', label: 'Exam Type' },
    { key: 'classGrade', label: 'Class' },
    { key: 'stream', label: 'Stream' },
    { key: 'subjectName', label: 'Subject' },
    { key: 'term', label: 'Term' },
    { key: 'academicYear', label: 'Year' },
    { key: 'totalStudents', label: 'Expected Learners' },
    { key: 'enteredCount', label: 'Marks Entered' },
    { key: 'missingCount', label: 'Missing Marks' },
    { key: 'averagePercentage', label: 'Class Average (%)' },
    { key: 'status', label: 'Sheet Status' },
  ],
  Attendance: [
    { key: 'date', label: 'Date' },
    { key: 'studentName', label: 'Student Name' },
    { key: 'classGrade', label: 'Class' },
    { key: 'stream', label: 'Stream' },
    { key: 'session', label: 'Session' },
    { key: 'status', label: 'Attendance Status' },
    { key: 'recordedBy', label: 'Marked By' },
    { key: 'absenceReason', label: 'Notes / Reason' },
  ],
  Finance: [
    { key: 'admissionNumber', label: 'Admission No.' },
    { key: 'studentName', label: 'Student Name' },
    { key: 'classGrade', label: 'Class' },
    { key: 'academicYear', label: 'Year' },
    { key: 'term', label: 'Term' },
    { key: 'totalBilledUGX', label: 'Expected Fees (UGX)' },
    { key: 'totalDiscountUGX', label: 'Discounts / Bursaries' },
    { key: 'netBilledUGX', label: 'Net Billed (UGX)' },
    { key: 'totalPaidUGX', label: 'Total Paid (UGX)' },
    { key: 'outstandingBalanceUGX', label: 'Outstanding Balance (UGX)' },
    { key: 'status', label: 'Fee Status' },
  ],
  Staff: [
    { key: 'staffNumber', label: 'Staff No.' },
    { key: 'fullName', label: 'Staff Name' },
    { key: 'department', label: 'Department' },
    { key: 'designation', label: 'Designation' },
    { key: 'employmentStatus', label: 'Employment Status' },
    { key: 'joiningDate', label: 'Joining Date' },
    { key: 'phone', label: 'Phone' },
    { key: 'email', label: 'Email' },
    { key: 'responsibilitiesSummary', label: 'Assigned Duties' },
  ],
};

function canAccessCategory(db: any, rolesOrRole: string | string[], category: string): boolean {
  const roles = Array.isArray(rolesOrRole) ? rolesOrRole : [rolesOrRole];
  for (const role of roles) {
    const norm = normalizeServerRoleName(role || '');
    if (['administrator', 'school owner', 'headteacher', 'super administrator'].includes(norm)) return true;
    if (category === 'Finance') {
      if (hasServerPermission(db, role, 'Financial Reporting', 'View') || hasServerPermission(db, role, 'Fee Accounts', 'View')) return true;
    } else if (category === 'Academic' || category === 'Examination') {
      if (hasServerPermission(db, role, 'Mark Sheets & Results', 'View') || hasServerPermission(db, role, 'Report Designer', 'View')) return true;
    } else if (category === 'Class') {
      if (hasServerPermission(db, role, 'Academic Structure', 'View') || hasServerPermission(db, role, 'Student Passport', 'View') || hasServerPermission(db, role, 'Report Designer', 'View')) return true;
    } else if (category === 'Subject') {
      if (hasServerPermission(db, role, 'Subject Management', 'View') || hasServerPermission(db, role, 'Report Designer', 'View')) return true;
    } else if (category === 'Attendance') {
      if (hasServerPermission(db, role, 'Attendance Engine', 'View') || hasServerPermission(db, role, 'Report Designer', 'View')) return true;
    } else if (category === 'Staff') {
      if (hasServerPermission(db, role, 'Staff HR Management', 'View')) return true;
    } else if (category === 'Student') {
      if (hasServerPermission(db, role, 'Student Passport', 'View')) return true;
    }
  }
  return false;
}

function buildRealReportDataset(
  db: any,
  schoolId: string,
  config: {
    category: string;
    selectedFields?: string[];
    filters?: {
      classGrade?: string;
      stream?: string;
      subjectId?: string;
      academicYear?: string;
      term?: string;
      status?: string;
      fromDate?: string;
      toDate?: string;
    };
  }
) {
  const { category, selectedFields, filters = {} } = config;
  const availableFields = REPORT_CATEGORY_FIELDS[category] || REPORT_CATEGORY_FIELDS.Student;
  const activeFieldKeys =
    Array.isArray(selectedFields) && selectedFields.length > 0
      ? selectedFields.filter((k) => availableFields.some((f) => f.key === k))
      : availableFields.map((f) => f.key);
  const columns = activeFieldKeys.map((k) => availableFields.find((f) => f.key === k)!).filter(Boolean);

  let rawRows: any[] = [];
  let summary: Record<string, any> = {};

  if (category === 'Student') {
    rawRows = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
    if (filters.classGrade && filters.classGrade !== 'ALL') rawRows = rawRows.filter((s: any) => s.classGrade === filters.classGrade);
    if (filters.stream && filters.stream !== 'ALL') rawRows = rawRows.filter((s: any) => s.stream === filters.stream);
    if (filters.status && filters.status !== 'ALL') rawRows = rawRows.filter((s: any) => s.status === filters.status);
    summary = {
      totalRecords: rawRows.length,
      activeCount: rawRows.filter((r: any) => r.status === 'Active').length,
      maleCount: rawRows.filter((r: any) => r.gender === 'Male').length,
      femaleCount: rawRows.filter((r: any) => r.gender === 'Female').length,
    };
  } else if (category === 'Class') {
    const activeStudents = (db.students || []).filter(
      (s: any) => belongsToTenant(s.schoolId, schoolId) && !['Withdrawn', 'Transferred Out', 'Graduated'].includes(s.status)
    );
    const resps = (db.staffResponsibilities || []).filter(
      (r: any) => belongsToTenant(r.schoolId, schoolId) && r.isActive !== false && r.responsibilityType === 'Class Teacher'
    );
    rawRows = (db.schoolClasses || [])
      .filter((c: any) => belongsToTenant(c.schoolId, schoolId))
      .map((c: any) => {
        const clsStudents = activeStudents.filter((s: any) => s.classGrade === c.className);
        const ct = resps.filter((r: any) => r.classGrade === c.className).map((r: any) => r.staffName).join(', ');
        return {
          classCode: c.classCode || '',
          className: c.className,
          level: c.level || 'General',
          streamsLabel: Array.isArray(c.streams) ? c.streams.join(', ') : '',
          classTeacher: ct || 'Not assigned',
          studentCount: clsStudents.length,
          maleCount: clsStudents.filter((s: any) => s.gender === 'Male').length,
          femaleCount: clsStudents.filter((s: any) => s.gender === 'Female').length,
          boardingCount: clsStudents.filter((s: any) => s.residenceType === 'Boarding').length,
          dayCount: clsStudents.filter((s: any) => s.residenceType !== 'Boarding').length,
        };
      });
    if (filters.classGrade && filters.classGrade !== 'ALL') rawRows = rawRows.filter((r: any) => r.className === filters.classGrade);
    summary = {
      totalClasses: rawRows.length,
      totalStudents: rawRows.reduce((s: number, r: any) => s + Number(r.studentCount || 0), 0),
    };
  } else if (category === 'Academic') {
    rawRows = (db.studentMarks || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId));
    if (filters.classGrade && filters.classGrade !== 'ALL') rawRows = rawRows.filter((m: any) => m.classGrade === filters.classGrade);
    if (filters.subjectId && filters.subjectId !== 'ALL') rawRows = rawRows.filter((m: any) => m.subjectId === filters.subjectId);
    if (filters.academicYear && filters.academicYear !== 'ALL') rawRows = rawRows.filter((m: any) => m.academicYear === filters.academicYear);
    if (filters.term && filters.term !== 'ALL') rawRows = rawRows.filter((m: any) => m.term === filters.term);
    if (filters.fromDate) rawRows = rawRows.filter((m: any) => String(m.recordedAt || '').slice(0, 10) >= filters.fromDate!);
    if (filters.toDate) rawRows = rawRows.filter((m: any) => String(m.recordedAt || '').slice(0, 10) <= filters.toDate!);
    const avg =
      rawRows.length > 0
        ? Math.round(rawRows.reduce((sum: number, m: any) => sum + Number(m.weightedScore || 0), 0) / rawRows.length)
        : 0;
    summary = { totalRecords: rawRows.length, averagePercentage: avg };
  } else if (category === 'Subject') {
    const enrolments = (db.subjectEnrolments || []).filter((e: any) => belongsToTenant(e.schoolId, schoolId) && e.isActive !== false);
    const tenantStaff = (db.staff || []).filter((st: any) => belongsToTenant(st.schoolId, schoolId));
    const tenantUsers = (db.users || []).filter((u: any) => belongsToTenant(u.schoolId, schoolId));
    const resolveName = (tid: string) => {
      const st = tenantStaff.find((x: any) => x.id === tid || x.linkedUserId === tid || x.staffNumber === tid);
      if (st?.fullName) return st.fullName;
      const usr = tenantUsers.find((u: any) => u.id === tid);
      return usr?.fullName || usr?.username || '';
    };
    rawRows = (db.subjects || [])
      .filter((s: any) => belongsToTenant(s.schoolId, schoolId))
      .map((s: any) => ({
        subjectCode: s.subjectCode || s.code || '',
        subjectName: s.subjectName || s.name || '',
        department: s.department || '',
        classification: s.classification || 'Core',
        educationLevel: s.educationLevel || 'Lower Secondary',
        teacherNames: Array.isArray(s.teacherIds) && s.teacherIds.length > 0
          ? s.teacherIds.map((id: string) => resolveName(id)).filter(Boolean).join(', ') || 'Unassigned'
          : 'Unassigned',
        enrolledCount: enrolments.filter((e: any) => e.subjectId === s.id).length,
        status: s.isActive !== false ? 'Active' : 'Inactive',
      }));
    if (filters.status && filters.status !== 'ALL') rawRows = rawRows.filter((r: any) => r.status === filters.status);
    summary = {
      totalSubjects: rawRows.length,
      activeSubjects: rawRows.filter((r: any) => r.status === 'Active').length,
      totalEnrolments: rawRows.reduce((s: number, r: any) => s + Number(r.enrolledCount || 0), 0),
    };
  } else if (category === 'Examination') {
    let sheets = (db.markSheets || []).filter((ms: any) => belongsToTenant(ms.schoolId, schoolId));
    if (filters.classGrade && filters.classGrade !== 'ALL') sheets = sheets.filter((ms: any) => ms.classGrade === filters.classGrade);
    if (filters.subjectId && filters.subjectId !== 'ALL') sheets = sheets.filter((ms: any) => ms.subjectId === filters.subjectId);
    if (filters.academicYear && filters.academicYear !== 'ALL') sheets = sheets.filter((ms: any) => ms.academicYear === filters.academicYear);
    if (filters.term && filters.term !== 'ALL') sheets = sheets.filter((ms: any) => ms.term === filters.term);
    if (filters.status && filters.status !== 'ALL') sheets = sheets.filter((ms: any) => ms.status === filters.status);
    rawRows = sheets.map((ms: any) => {
      const entries = Array.isArray(ms.entries) ? ms.entries : [];
      const entered = entries.filter((e: any) => e.score !== null && e.score !== undefined);
      const missing = entries.length - entered.length;
      const avg =
        entered.length > 0
          ? Math.round(entered.reduce((sum: number, e: any) => sum + Number(e.percentage ?? 0), 0) / entered.length)
          : 0;
      return {
        examTitle: ms.examTitle,
        assessmentType: ms.assessmentType || 'Exam',
        classGrade: ms.classGrade,
        stream: ms.stream || 'ALL',
        subjectName: ms.subjectName,
        term: ms.term,
        academicYear: ms.academicYear,
        totalStudents: entries.length,
        enteredCount: entered.length,
        missingCount: missing,
        averagePercentage: avg,
        status: ms.status || 'Draft',
      };
    });
    summary = {
      totalMarkSheets: rawRows.length,
      lockedOrApproved: rawRows.filter((r: any) => r.status === 'Locked' || r.status === 'Approved').length,
      totalMissingMarks: rawRows.reduce((s: number, r: any) => s + Number(r.missingCount || 0), 0),
    };
  } else if (category === 'Attendance') {
    rawRows = (db.studentAttendance || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
    if (filters.classGrade && filters.classGrade !== 'ALL') rawRows = rawRows.filter((a: any) => a.classGrade === filters.classGrade);
    if (filters.status && filters.status !== 'ALL') rawRows = rawRows.filter((a: any) => a.status === filters.status);
    if (filters.fromDate) rawRows = rawRows.filter((a: any) => String(a.date || '') >= filters.fromDate!);
    if (filters.toDate) rawRows = rawRows.filter((a: any) => String(a.date || '') <= filters.toDate!);
    summary = {
      totalRecords: rawRows.length,
      present: rawRows.filter((r: any) => r.status === 'Present').length,
      absent: rawRows.filter((r: any) => r.status === 'Absent').length,
      late: rawRows.filter((r: any) => r.status === 'Late').length,
      authorisedAbsence: rawRows.filter((r: any) => r.status === 'Authorised Absence').length,
    };
  } else if (category === 'Finance') {
    rawRows = (db.studentFeeAccounts || []).filter((f: any) => belongsToTenant(f.schoolId, schoolId));
    if (filters.classGrade && filters.classGrade !== 'ALL') rawRows = rawRows.filter((f: any) => f.classGrade === filters.classGrade);
    if (filters.academicYear && filters.academicYear !== 'ALL') rawRows = rawRows.filter((f: any) => f.academicYear === filters.academicYear);
    if (filters.term && filters.term !== 'ALL') rawRows = rawRows.filter((f: any) => f.term === filters.term);
    if (filters.status && filters.status !== 'ALL') rawRows = rawRows.filter((f: any) => f.status === filters.status);
    summary = {
      totalRecords: rawRows.length,
      totalNetBilledUGX: rawRows.reduce((sum: number, f: any) => sum + Number(f.netBilledUGX || 0), 0),
      totalCollectedUGX: rawRows.reduce((sum: number, f: any) => sum + Number(f.totalPaidUGX || 0), 0),
      totalOutstandingUGX: rawRows.reduce((sum: number, f: any) => sum + Number(f.outstandingBalanceUGX || 0), 0),
    };
  } else if (category === 'Staff') {
    const resps = (db.staffResponsibilities || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId) && r.isActive !== false);
    rawRows = (db.staff || [])
      .filter((s: any) => belongsToTenant(s.schoolId, schoolId))
      .map((s: any) => ({
        ...s,
        responsibilitiesSummary:
          resps
            .filter((r: any) => r.staffId === s.id)
            .map((r: any) => r.title)
            .join('; ') || 'None assigned',
      }));
    if (filters.status && filters.status !== 'ALL') rawRows = rawRows.filter((s: any) => s.employmentStatus === filters.status);
    summary = {
      totalRecords: rawRows.length,
      activeStaff: rawRows.filter((s: any) => s.employmentStatus === 'Active').length,
    };
  }

  const rows = rawRows.map((item: any) => {
    const projected: Record<string, any> = {};
    for (const col of columns) {
      projected[col.key] = item[col.key] !== undefined ? item[col.key] : '';
    }
    return projected;
  });

  return { columns, rows, summary };
}

// GET /api/reports/metadata — Available categories & fields
reportsRouter.get('/metadata', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const roles = getEffectiveRolesForRequest(req, db);
  const allowedCategories = Object.keys(REPORT_CATEGORY_FIELDS).filter((cat) =>
    canAccessCategory(db, roles, cat)
  );
  res.json({
    success: true,
    categories: allowedCategories,
    fieldsByCategory: REPORT_CATEGORY_FIELDS,
  });
});

// GET /api/reports/templates
reportsRouter.get('/templates', requirePermission('Report Designer', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const roles = getEffectiveRolesForRequest(req, db);
  const templates = (db.reportTemplates || []).filter(
    (t: any) => belongsToTenant(t.schoolId, schoolId) && canAccessCategory(db, roles, t.category)
  );
  res.json({ success: true, templates });
});

// POST /api/reports/templates — Save custom reusable report template
reportsRouter.post('/templates', requirePermission('Report Designer', 'Create'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const roles = getEffectiveRolesForRequest(req, db);
    const { name, category, description, selectedFields, filters, branding } = req.body;
    if (!name || !category || !REPORT_CATEGORY_FIELDS[category]) {
      return res.status(400).json({ success: false, error: 'Valid template name and category are required.' });
    }
    if (!canAccessCategory(db, roles, category)) {
      return res.status(403).json({ success: false, error: `Role '${req.user?.role}' cannot create ${category} reports.` });
    }

    if (!db.reportTemplates) db.reportTemplates = [];
    const now = new Date().toISOString();
    const tpl = {
      id: `rtpl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      schoolId,
      name: String(name).trim(),
      category,
      description: description || '',
      selectedFields: Array.isArray(selectedFields) ? selectedFields : REPORT_CATEGORY_FIELDS[category].map((f) => f.key),
      filters: filters || {},
      branding: branding || {
        includeSchoolLogo: true,
        headerText: db.schoolProfile?.schoolName || 'SchoolSoul OS Official Report',
        footerText: 'Prepared from live school records',
      },
      createdByUserId: req.user?.id,
      createdByName: req.user?.fullName || req.user?.username,
      createdAt: now,
      updatedAt: now,
    };

    db.reportTemplates.unshift(tpl);
    writeServerDB(db);
    res.status(201).json({ success: true, template: tpl });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

reportsRouter.put('/templates/:id', requirePermission('Report Designer', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const idx = (db.reportTemplates || []).findIndex((t: any) => t.id === req.params.id && belongsToTenant(t.schoolId, schoolId));
  if (idx === -1) return res.status(404).json({ success: false, error: 'Template not found.' });

  db.reportTemplates[idx] = {
    ...db.reportTemplates[idx],
    ...req.body,
    schoolId,
    updatedAt: new Date().toISOString(),
  };
  writeServerDB(db);
  res.json({ success: true, template: db.reportTemplates[idx] });
});

reportsRouter.post('/templates/:id/duplicate', requirePermission('Report Designer', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const src = (db.reportTemplates || []).find((t: any) => t.id === req.params.id && belongsToTenant(t.schoolId, schoolId));
  if (!src) return res.status(404).json({ success: false, error: 'Source template not found.' });

  const now = new Date().toISOString();
  const copy = {
    ...src,
    id: `rtpl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    name: `${src.name} (Copy)`,
    createdByUserId: req.user?.id,
    createdByName: req.user?.fullName || req.user?.username,
    createdAt: now,
    updatedAt: now,
  };
  db.reportTemplates.unshift(copy);
  writeServerDB(db);
  res.status(201).json({ success: true, template: copy });
});

reportsRouter.delete('/templates/:id', requirePermission('Report Designer', 'Delete'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const idx = (db.reportTemplates || []).findIndex((t: any) => t.id === req.params.id && belongsToTenant(t.schoolId, schoolId));
  if (idx === -1) return res.status(404).json({ success: false, error: 'Template not found.' });
  db.reportTemplates.splice(idx, 1);
  writeServerDB(db);
  res.json({ success: true });
});

// POST /api/reports/generate — Real-DB query execution (from templateId or ad-hoc specification)
reportsRouter.post('/generate', requirePermission('Report Designer', 'View'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const roles = getEffectiveRolesForRequest(req, db);

    let config = req.body;
    if (req.body.templateId) {
      const tpl = (db.reportTemplates || []).find(
        (t: any) => t.id === req.body.templateId && belongsToTenant(t.schoolId, schoolId)
      );
      if (!tpl) return res.status(404).json({ success: false, error: 'Report template not found.' });
      config = {
        ...tpl,
        filters: { ...(tpl.filters || {}), ...(req.body.filters || {}) },
        selectedFields: req.body.selectedFields || tpl.selectedFields,
      };
    }

    const category = config.category || 'Student';
    if (!REPORT_CATEGORY_FIELDS[category]) {
      return res.status(400).json({ success: false, error: `Unsupported report category "${category}".` });
    }
    if (!canAccessCategory(db, roles, category)) {
      return res.status(403).json({ success: false, error: `Permission Denied: Role '${req.user?.role}' cannot view ${category} reports.` });
    }

    const dataset = buildRealReportDataset(db, schoolId, {
      category,
      selectedFields: config.selectedFields,
      filters: config.filters,
    });

    res.json({
      success: true,
      report: {
        title: config.name || `${category} Report`,
        category,
        schoolName: db.schoolProfile?.schoolName || 'SchoolSoul Institution',
        generatedAt: new Date().toISOString(),
        generatedBy: req.user?.fullName || req.user?.username,
        branding: config.branding || {
          includeSchoolLogo: true,
          headerText: db.schoolProfile?.schoolName || 'SchoolSoul OS Official Report',
          footerText: 'Official School Record — Prepared directly from school records',
        },
        filters: config.filters || {},
        columns: dataset.columns,
        rows: dataset.rows,
        summary: dataset.summary,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});
