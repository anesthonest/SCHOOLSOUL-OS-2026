import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v305StaffRepo } from '../db/relational/v305Repositories';
import {
  requireAuth,
  requirePermission,
  resolveTenantSchoolId,
  resolveUserCampusId,
  belongsToTenant,
  belongsToCampus,
  enforceSeparationOfDuties,
  getEffectiveRolesForRequest,
  hasServerPermission,
  normalizeServerRoleName,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';

export const staffRouter = Router();
staffRouter.use(requireAuth);

function generateUniqueStaffNumber(db: any, schoolId: string): string {
  const existing = new Set(
    (db.staff || [])
      .filter((s: any) => belongsToTenant(s.schoolId, schoolId))
      .map((s: any) => String(s.staffNumber || s.employeeNumber || '').toUpperCase())
  );
  let seq = existing.size + 1;
  let code = `STF-${String(seq).padStart(4, '0')}`;
  while (existing.has(code)) {
    seq++;
    code = `STF-${String(seq).padStart(4, '0')}`;
  }
  return code;
}

// GET /api/staff — List all staff HR profiles (decoupled from login/admin privilege flags)
staffRouter.get('/', requirePermission('Staff HR Management', 'View'), async (req: AuthenticatedRequest, res) => {
  try {
    const pgExec = resolveOperationalPgExecutor();
    if (pgExec) {
      const dbRef = readServerDB();
      const schoolId = resolveTenantSchoolId(req, dbRef);
      const pgStaff = await v305StaffRepo.listBySchool(pgExec, schoolId);
      return res.json({ success: true, storage: 'POSTGRES_RELATIONAL', staff: pgStaff });
    }
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    let list = (db.staff || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));

    if (req.query.department && req.query.department !== 'ALL') {
      list = list.filter((s: any) => s.department === req.query.department);
    }
    if (req.query.employmentStatus && req.query.employmentStatus !== 'ALL') {
      list = list.filter((s: any) => s.employmentStatus === req.query.employmentStatus);
    }
    if (req.query.search) {
      const q = String(req.query.search).toLowerCase();
      list = list.filter(
        (s: any) =>
          String(s.fullName || '').toLowerCase().includes(q) ||
          String(s.staffNumber || '').toLowerCase().includes(q) ||
          String(s.designation || '').toLowerCase().includes(q) ||
          String(s.department || '').toLowerCase().includes(q)
      );
    }

    const responsibilities = (db.staffResponsibilities || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
    const enriched = list.map((s: any) => ({
      ...s,
      activeResponsibilities: responsibilities.filter((r: any) => r.staffId === s.id && r.isActive !== false),
    }));

    res.json({ success: true, staff: enriched });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/staff/me/dashboard — Dedicated Staff Operational Dashboard
staffRouter.get('/me/dashboard', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const userId = req.user?.id;
    const username = req.user?.username;
    const fullName = req.user?.fullName;

    const profile = (db.staff || []).find(
      (s: any) =>
        belongsToTenant(s.schoolId, schoolId) &&
        (s.linkedUserId === userId ||
          (username && String(s.username || '').toLowerCase() === String(username).toLowerCase()) ||
          (fullName && String(s.fullName || '').toLowerCase() === String(fullName).toLowerCase()))
    ) || null;

    const myResponsibilities = profile
      ? (db.staffResponsibilities || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId) && r.staffId === profile.id && r.isActive !== false)
      : [];

    const assignedClassNames = Array.from(
      new Set(
        myResponsibilities
          .filter((r: any) => r.responsibilityType === 'Class Teacher' || r.classGrade)
          .map((r: any) => r.classGrade)
          .filter(Boolean)
      )
    );

    const assignedSubjectNames = Array.from(
      new Set(
        myResponsibilities
          .filter((r: any) => r.subjectName)
          .map((r: any) => r.subjectName)
          .filter(Boolean)
      )
    );

    const pendingMarkSheets = (db.markSheets || []).filter(
      (m: any) =>
        belongsToTenant(m.schoolId, schoolId) &&
        (m.status === 'Draft' || m.status === 'Submitted') &&
        (assignedClassNames.length === 0 || assignedClassNames.includes(m.classGrade) || m.createdByUserId === userId)
    );

    const pendingCorrections = (db.attendanceCorrectionRequests || []).filter(
      (c: any) => belongsToTenant(c.schoolId, schoolId) && c.status === 'PENDING'
    );

    const timetableSlots = (db.timetableSlots || []).filter(
      (ts: any) =>
        belongsToTenant(ts.schoolId, schoolId) &&
        ((profile && ts.teacherId === profile.id) || (fullName && ts.teacherName === fullName))
    );

    res.json({
      success: true,
      profile,
      responsibilities: myResponsibilities,
      assignedClasses: assignedClassNames,
      assignedSubjects: assignedSubjectNames,
      timetableSlots,
      pendingTasks: {
        draftOrSubmittedMarkSheets: pendingMarkSheets.length,
        pendingAttendanceCorrections: pendingCorrections.length,
      },
      pendingMarkSheets: pendingMarkSheets.slice(0, 10),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/staff — Create Staff HR Profile (strictly decoupled from login/admin role flags)
staffRouter.post('/', requirePermission('Staff HR Management', 'Create'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const {
      fullName,
      staffNumber,
      photoUrl,
      phone,
      email,
      department,
      designation,
      employmentStatus,
      joiningDate,
      supervisorStaffId,
      supervisorName,
      linkedUserId,
      documents,
      qualifications,
    } = req.body;

    if (!fullName || !department || !designation) {
      return res.status(400).json({ success: false, error: 'fullName, department, and designation are required.' });
    }

    if (!db.staff) db.staff = [];
    const cleanNumber = staffNumber ? String(staffNumber).trim().toUpperCase() : generateUniqueStaffNumber(db, schoolId);
    const dup = db.staff.find(
      (s: any) => belongsToTenant(s.schoolId, schoolId) && String(s.staffNumber || '').toUpperCase() === cleanNumber
    );
    if (dup) {
      return res.status(409).json({ success: false, error: `Staff number "${cleanNumber}" is already assigned to ${dup.fullName}.` });
    }

    const now = new Date().toISOString();
    const record = {
      id: `stf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      schoolId,
      staffNumber: cleanNumber,
      fullName: String(fullName).trim(),
      photoUrl: photoUrl || '',
      phone: phone || '',
      email: email || '',
      department: String(department).trim(),
      designation: String(designation).trim(),
      employmentStatus: employmentStatus || 'Active',
      joiningDate: joiningDate || now.split('T')[0],
      supervisorStaffId: supervisorStaffId || null,
      supervisorName: supervisorName || '',
      linkedUserId: linkedUserId || null, // Optional link ONLY to user account; NEVER grants auth role or admin rights
      qualifications: qualifications || '',
      documents: Array.isArray(documents) ? documents : [],
      createdAt: now,
      updatedAt: now,
    };

    db.staff.unshift(record);
    if (!db.auditLogs) db.auditLogs = [];
    db.auditLogs.unshift({
      id: `audit-${Date.now()}`,
      schoolId,
      timestamp: now,
      userId: req.user?.id || 'admin',
      username: req.user?.username || 'Admin',
      userRole: req.user?.role || 'Administrator',
      action: 'STAFF_CREATE',
      details: `Created HR profile for ${record.fullName} (${record.staffNumber}) — ${record.designation}, ${record.department}.`,
    });

    writeServerDB(db);
    res.status(201).json({ success: true, staff: record });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT /api/staff/:id — Update Staff HR profile
staffRouter.put('/:id', requirePermission('Staff HR Management', 'Edit'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const idx = (db.staff || []).findIndex((s: any) => s.id === req.params.id && belongsToTenant(s.schoolId, schoolId));
    if (idx === -1) return res.status(404).json({ success: false, error: 'Staff member not found in this school.' });

    // Strip any privilege-escalation fields if passed
    const { isAdmin, role, permissions, passwordHash, ...safeUpdates } = req.body;
    db.staff[idx] = {
      ...db.staff[idx],
      ...safeUpdates,
      schoolId,
      updatedAt: new Date().toISOString(),
    };

    writeServerDB(db);
    res.json({ success: true, staff: db.staff[idx] });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/staff/:id/responsibilities — View active & historical responsibilities for a staff member
staffRouter.get('/:id/responsibilities', requirePermission('Staff HR Management', 'View'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const staffMember = (db.staff || []).find((s: any) => s.id === req.params.id && belongsToTenant(s.schoolId, schoolId));
    if (!staffMember) return res.status(404).json({ success: false, error: 'Staff member not found.' });

    const responsibilities = (db.staffResponsibilities || []).filter(
      (r: any) => belongsToTenant(r.schoolId, schoolId) && r.staffId === staffMember.id
    );
    res.json({ success: true, staff: staffMember, responsibilities });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/staff/:id/responsibilities — Assign duty / class / subject / supervision responsibility (strictly non-login privilege)
staffRouter.post('/:id/responsibilities', requirePermission('Staff HR Management', 'Edit'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const staffMember = (db.staff || []).find((s: any) => s.id === req.params.id && belongsToTenant(s.schoolId, schoolId));
    if (!staffMember) return res.status(404).json({ success: false, error: 'Staff member not found.' });

    const { responsibilityType, title, classGrade, stream, subjectId, subjectName, department, startDate, endDate, notes } = req.body;
    if (!responsibilityType || !title) {
      return res.status(400).json({ success: false, error: 'responsibilityType and title are required.' });
    }

    if (!db.staffResponsibilities) db.staffResponsibilities = [];
    const now = new Date().toISOString();
    const resp = {
      id: `resp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      schoolId,
      staffId: staffMember.id,
      staffName: staffMember.fullName,
      responsibilityType, // Class Teacher | Subject Assignment | Department Head | Duty Roster | Boarding Patron | Exam Coordinator | Other
      title: String(title).trim(),
      classGrade: classGrade || '',
      stream: stream || '',
      subjectId: subjectId || '',
      subjectName: subjectName || '',
      department: department || staffMember.department || '',
      startDate: startDate || now.split('T')[0],
      endDate: endDate || null,
      isActive: true,
      notes: notes || '',
      assignedBy: req.user?.fullName || req.user?.username,
      createdAt: now,
    };

    db.staffResponsibilities.unshift(resp);
    if (!db.auditLogs) db.auditLogs = [];
    db.auditLogs.unshift({
      id: `audit-${Date.now()}`,
      schoolId,
      timestamp: now,
      userId: req.user?.id || 'admin',
      username: req.user?.username || 'Admin',
      userRole: req.user?.role || 'Administrator',
      action: 'STAFF_RESPONSIBILITY_ASSIGN',
      details: `Assigned "${resp.title}" (${resp.responsibilityType}) to ${staffMember.fullName} starting ${resp.startDate}.`,
    });

    writeServerDB(db);
    res.status(201).json({ success: true, responsibility: resp });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT /api/staff/responsibilities/:respId — Edit an assigned staff responsibility
staffRouter.put('/responsibilities/:respId', requirePermission('Staff HR Management', 'Edit'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const resp = (db.staffResponsibilities || []).find(
      (r: any) => r.id === req.params.respId && belongsToTenant(r.schoolId, schoolId)
    );
    if (!resp) return res.status(404).json({ success: false, error: 'Responsibility assignment not found.' });

    const { responsibilityType, title, classGrade, stream, subjectId, subjectName, department, startDate, endDate, notes, isActive } = req.body;
    if (responsibilityType) resp.responsibilityType = responsibilityType;
    if (title) resp.title = String(title).trim();
    if (classGrade !== undefined) resp.classGrade = classGrade;
    if (stream !== undefined) resp.stream = stream;
    if (subjectId !== undefined) resp.subjectId = subjectId;
    if (subjectName !== undefined) resp.subjectName = subjectName;
    if (department !== undefined) resp.department = department;
    if (startDate !== undefined) resp.startDate = startDate;
    if (endDate !== undefined) resp.endDate = endDate;
    if (notes !== undefined) resp.notes = notes;
    if (isActive !== undefined) resp.isActive = Boolean(isActive);
    resp.updatedAt = new Date().toISOString();

    if (!db.auditLogs) db.auditLogs = [];
    db.auditLogs.unshift({
      id: `audit-${Date.now()}`,
      schoolId,
      timestamp: resp.updatedAt,
      userId: req.user?.id || 'admin',
      username: req.user?.username || 'Admin',
      userRole: req.user?.role || 'Administrator',
      action: 'STAFF_RESPONSIBILITY_UPDATE',
      details: `Updated duty "${resp.title}" (${resp.responsibilityType}) for ${resp.staffName}.`,
    });

    writeServerDB(db);
    res.json({ success: true, responsibility: resp });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT /api/staff/responsibilities/:respId/end — End a staff responsibility while keeping full history
staffRouter.put('/responsibilities/:respId/end', requirePermission('Staff HR Management', 'Edit'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const resp = (db.staffResponsibilities || []).find(
      (r: any) => r.id === req.params.respId && belongsToTenant(r.schoolId, schoolId)
    );
    if (!resp) return res.status(404).json({ success: false, error: 'Responsibility assignment not found.' });

    resp.isActive = false;
    resp.endDate = req.body?.endDate || new Date().toISOString().split('T')[0];
    resp.endedBy = req.user?.fullName || req.user?.username;
    writeServerDB(db);
    res.json({ success: true, responsibility: resp });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============================================================================
// V15 HR & WORKFORCE INTELLIGENCE ROUTES
// ============================================================================

function isHrOrLeadership(req: AuthenticatedRequest, db: any): boolean {
  const roles = getEffectiveRolesForRequest(req, db);
  return roles.some((r) => {
    const n = normalizeServerRoleName(r);
    return (
      ['administrator', 'super administrator', 'school owner', 'headteacher', 'vice chancellor', 'deputy headteacher', 'human resource officer'].includes(n) ||
      hasServerPermission(db, r, 'Staff HR Management', 'Approve')
    );
  });
}

// GET /api/staff/attendance — Server-persisted manual/QR attendance log (never fake biometrics)
staffRouter.get('/attendance', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const isHr = isHrOrLeadership(req, db);

  const logs = (db.v15StaffAttendanceLogs || []).filter((l: any) => {
    if (!belongsToTenant(l.schoolId, schoolId) || !belongsToCampus(l.campusId, userCampusId)) return false;
    if (isHr) return true;
    return l.userId === req.user?.id || l.staffId === req.user?.id;
  });

  res.json({
    success: true,
    biometricIntegrationActive: false,
    supportedMethods: ['Manual Check-In', 'QR Check-In', 'Supervisor Correction'],
    logs,
  });
});

// POST /api/staff/attendance — Record check-in or check-out (blocks fake biometric claims)
staffRouter.post('/attendance', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { staffId, staffName, date, checkInTime, checkOutTime, method, status, remarks } = req.body || {};

  if (String(method || '').toLowerCase().includes('biometric')) {
    return res.status(400).json({
      error: 'Biometric hardware integration is not configured on this server. Use Manual or QR Check-In.',
      code: 'BIOMETRIC_NOT_CONFIGURED',
    });
  }

  const now = new Date().toISOString();
  const record = {
    id: `att-stf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    schoolId,
    campusId: userCampusId || undefined,
    staffId: staffId || req.user?.id || 'staff',
    userId: req.user?.id,
    staffName: staffName || req.user?.fullName || req.user?.username || 'Staff Member',
    date: date || now.slice(0, 10),
    checkInTime: checkInTime || now.slice(11, 16),
    checkOutTime: checkOutTime || undefined,
    method: method === 'QR Check-In' ? 'QR Check-In' : 'Manual Check-In',
    status: status || 'Present',
    remarks: remarks || '',
    recordedBy: req.user?.fullName || req.user?.username || 'Staff',
    createdAt: now,
  };

  db.v15StaffAttendanceLogs = db.v15StaffAttendanceLogs || [];
  db.v15StaffAttendanceLogs.unshift(record);
  writeServerDB(db);
  res.status(201).json({ success: true, record });
});

// PUT /api/staff/attendance/:id/correct — HR/Supervisor attendance correction
staffRouter.put('/attendance/:id/correct', requirePermission('Staff HR Management', 'Approve'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const record = (db.v15StaffAttendanceLogs || []).find((l: any) => l.id === req.params.id && belongsToTenant(l.schoolId, schoolId));
  if (!record) return res.status(404).json({ error: 'Staff attendance log not found.' });

  const { status, checkInTime, checkOutTime, correctionReason } = req.body || {};
  if (status) record.status = status;
  if (checkInTime !== undefined) record.checkInTime = checkInTime;
  if (checkOutTime !== undefined) record.checkOutTime = checkOutTime;
  record.correctionReason = correctionReason || 'Verified HR Correction';
  record.correctedBy = req.user?.fullName || req.user?.username;
  record.correctedAt = new Date().toISOString();

  writeServerDB(db);
  res.json({ success: true, record });
});

// GET /api/staff/leave — Scoped leave list + balances
staffRouter.get('/leave', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const isHr = isHrOrLeadership(req, db);

  const requests = (db.v15StaffLeaveRequests || []).filter((r: any) => {
    if (!belongsToTenant(r.schoolId, schoolId) || !belongsToCampus(r.campusId, userCampusId)) return false;
    if (isHr) return true;
    return r.applicantUserId === req.user?.id || r.staffId === req.user?.id;
  });

  const annualAllowanceDays = 21;
  const approvedDaysUsed = requests
    .filter((r: any) => r.status === 'Approved' && (r.applicantUserId === req.user?.id || isHr))
    .reduce((sum: number, r: any) => sum + Number(r.daysCount || 0), 0);

  res.json({
    success: true,
    requests,
    annualAllowanceDays,
    approvedDaysUsed,
    remainingAllowanceDays: Math.max(0, annualAllowanceDays - approvedDaysUsed),
  });
});

// POST /api/staff/leave — Submit leave request with date-overlap conflict check
staffRouter.post('/leave', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { staffId, staffName, leaveType, startDate, endDate, reliefStaffName, reason } = req.body || {};

  if (!startDate || !endDate || !reason) {
    return res.status(400).json({ error: 'startDate, endDate, and reason are required.' });
  }
  const sTime = new Date(startDate).getTime();
  const eTime = new Date(endDate).getTime();
  if (Number.isNaN(sTime) || Number.isNaN(eTime) || eTime < sTime) {
    return res.status(400).json({ error: 'End date must be on or after start date.' });
  }
  const daysCount = Math.max(1, Math.round((eTime - sTime) / 86400000) + 1);
  const targetStaffId = staffId || req.user?.id || 'staff';

  // Conflict check against existing pending/approved leave for same staff member
  const conflict = (db.v15StaffLeaveRequests || []).find(
    (l: any) =>
      belongsToTenant(l.schoolId, schoolId) &&
      (l.staffId === targetStaffId || l.applicantUserId === req.user?.id) &&
      ['Pending', 'Approved'].includes(l.status) &&
      !(endDate < l.startDate || startDate > l.endDate)
  );
  if (conflict) {
    return res.status(409).json({
      error: `Leave overlap detected with existing ${conflict.leaveType} leave (${conflict.startDate} to ${conflict.endDate}).`,
      code: 'LEAVE_DATE_CONFLICT',
    });
  }

  const now = new Date().toISOString();
  const leaveReq = {
    id: `lv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    schoolId,
    campusId: userCampusId || undefined,
    staffId: targetStaffId,
    applicantUserId: req.user?.id,
    staffName: staffName || req.user?.fullName || req.user?.username || 'Staff Member',
    leaveType: leaveType || 'Annual',
    startDate,
    endDate,
    daysCount,
    reliefStaffName: reliefStaffName || '',
    reason: String(reason).trim(),
    status: 'Pending',
    createdAt: now,
    updatedAt: now,
  };

  db.v15StaffLeaveRequests = db.v15StaffLeaveRequests || [];
  db.v15StaffLeaveRequests.unshift(leaveReq);
  writeServerDB(db);
  res.status(201).json({ success: true, leaveRequest: leaveReq });
});

// POST /api/staff/leave/:id/decide — Approve or reject leave (strict non-self-approval)
staffRouter.post('/leave/:id/decide', requirePermission('Staff HR Management', 'Approve'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { decision, reviewerComments } = req.body || {};

  const leaveReq = (db.v15StaffLeaveRequests || []).find(
    (r: any) => r.id === req.params.id && belongsToTenant(r.schoolId, schoolId)
  );
  if (!leaveReq) return res.status(404).json({ error: 'Leave request not found.' });

  if (!enforceSeparationOfDuties(req, leaveReq.applicantUserId, res, 'leave request')) {
    return;
  }

  const nextStatus = decision === 'reject' || decision === 'Rejected' ? 'Rejected' : 'Approved';
  leaveReq.status = nextStatus;
  leaveReq.reviewerComments = reviewerComments || '';
  leaveReq.reviewedBy = req.user?.fullName || req.user?.username || 'HR Officer';
  leaveReq.reviewedAt = new Date().toISOString();
  leaveReq.updatedAt = leaveReq.reviewedAt;

  writeServerDB(db);
  res.json({ success: true, leaveRequest: leaveReq });
});

// GET /api/staff/performance — Appraisals, goals & CPD (privacy scoped)
staffRouter.get('/performance', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const isHr = isHrOrLeadership(req, db);

  const reviews = (db.v15StaffReviews || []).filter((r: any) => {
    if (!belongsToTenant(r.schoolId, schoolId) || !belongsToCampus(r.campusId, userCampusId)) return false;
    if (isHr) return true;
    return r.staffUserId === req.user?.id || r.staffId === req.user?.id;
  });

  res.json({
    success: true,
    aiAutoEmploymentDecisionsAllowed: false,
    reviews,
  });
});

// POST /api/staff/performance — Save appraisal objective / self-review / supervisor evaluation / CPD record
staffRouter.post('/performance', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const {
    staffId,
    staffUserId,
    staffName,
    reviewType,
    periodLabel,
    objectives,
    selfReviewNotes,
    supervisorComments,
    rating,
    cpdHours,
    aiDecision,
  } = req.body || {};

  // Strictly block automated AI firing/promotion decisions
  if (aiDecision && ['terminate', 'fire', 'promote', 'demote'].includes(String(aiDecision).toLowerCase())) {
    return res.status(403).json({
      error: 'Governance Safeguard: AI cannot make firing, demotion, or promotion decisions. Authorized human HR review is mandatory.',
      code: 'AI_EMPLOYMENT_DECISION_BLOCKED',
    });
  }

  const isHr = isHrOrLeadership(req, db);
  if (supervisorComments && !isHr) {
    return res.status(403).json({ error: 'Only authorized HR or Leadership supervisors may submit supervisor evaluations.' });
  }

  const now = new Date().toISOString();
  const review = {
    id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    schoolId,
    campusId: userCampusId || undefined,
    staffId: staffId || req.user?.id,
    staffUserId: staffUserId || req.user?.id,
    staffName: staffName || req.user?.fullName || req.user?.username || 'Staff',
    reviewType: reviewType || 'Appraisal',
    periodLabel: periodLabel || `${new Date().getFullYear()} Term Review`,
    objectives: Array.isArray(objectives) ? objectives : [],
    selfReviewNotes: selfReviewNotes || '',
    supervisorComments: supervisorComments || '',
    rating: rating || 'Meets Expectations',
    cpdHours: Math.max(0, Number(cpdHours || 0)),
    humanReviewedBy: supervisorComments ? req.user?.fullName || req.user?.username : undefined,
    aiAutoDecisionBlocked: true,
    createdAt: now,
    updatedAt: now,
  };

  db.v15StaffReviews = db.v15StaffReviews || [];
  db.v15StaffReviews.unshift(review);
  writeServerDB(db);
  res.status(201).json({ success: true, review });
});

// GET /api/staff/workload — Teaching workload intelligence & timetable conflict detection
staffRouter.get('/workload', requirePermission('Staff HR Management', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);

  const slots = (db.timetableSlots || []).filter((s: any) => belongsToTenant(s.schoolId || schoolId, schoolId));
  const staffList = (db.staff || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  const responsibilities = (db.staffResponsibilities || []).filter(
    (r: any) => belongsToTenant(r.schoolId, schoolId) && r.isActive !== false
  );

  const conflicts: any[] = [];
  const teacherSlotMap = new Map<string, any[]>();
  const roomSlotMap = new Map<string, any[]>();

  for (const s of slots) {
    if (s.isBreak || s.isLunch) continue;
    const keyTime = `${s.dayOfWeek}::${s.periodNumber}`;
    if (s.teacherId || s.teacherName) {
      const tKey = `${s.teacherId || s.teacherName}::${keyTime}`;
      const list = teacherSlotMap.get(tKey) || [];
      list.push(s);
      teacherSlotMap.set(tKey, list);
    }
    if (s.roomName) {
      const rKey = `${s.roomName}::${keyTime}`;
      const list = roomSlotMap.get(rKey) || [];
      list.push(s);
      roomSlotMap.set(rKey, list);
    }
  }

  for (const [key, list] of teacherSlotMap.entries()) {
    if (list.length > 1) {
      conflicts.push({
        type: 'TEACHER_DOUBLE_BOOKING',
        key,
        teacherName: list[0].teacherName,
        dayOfWeek: list[0].dayOfWeek,
        periodNumber: list[0].periodNumber,
        classes: list.map((x) => `${x.classGrade} (${x.subjectName})`),
      });
    }
  }
  for (const [key, list] of roomSlotMap.entries()) {
    if (list.length > 1) {
      conflicts.push({
        type: 'ROOM_DOUBLE_BOOKING',
        key,
        roomName: list[0].roomName,
        dayOfWeek: list[0].dayOfWeek,
        periodNumber: list[0].periodNumber,
        classes: list.map((x) => `${x.classGrade} (${x.subjectName})`),
      });
    }
  }

  const workloadByStaff = staffList.map((s: any) => {
    const teacherLessons = slots.filter(
      (ts: any) =>
        !ts.isBreak &&
        !ts.isLunch &&
        (ts.teacherId === s.id || (s.fullName && String(ts.teacherName || '').toLowerCase() === s.fullName.toLowerCase()))
    );
    const duties = responsibilities.filter((r: any) => r.staffId === s.id);
    const weeklyLessons = teacherLessons.length;
    const status = weeklyLessons > 28 ? 'Overloaded' : weeklyLessons >= 18 ? 'Balanced' : 'Light / Administrative';
    return {
      staffId: s.id,
      staffName: s.fullName,
      department: s.department,
      designation: s.designation,
      weeklyLessons,
      activeDutiesCount: duties.length,
      workloadStatus: status,
    };
  });

  res.json({
    success: true,
    workloadByStaff,
    conflicts,
    totalTimetableSlotsEvaluated: slots.length,
  });
});
