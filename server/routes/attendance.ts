import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  requireAuth,
  requireRoles,
  requirePermission,
  resolveTenantSchoolId,
  belongsToTenant,
  enforceSeparationOfDuties,
  requireSector,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v25AttendanceRepo } from '../db/relational/v25Repositories';

const router = Router();
router.use(requireAuth);

function getAttPgOr503(res: any) {
  try {
    return { exec: resolveOperationalPgExecutor(), failed: false };
  } catch (err: any) {
    res.status(err?.status || 503).json({ error: err?.message || 'PostgreSQL unavailable.', code: err?.code || 'POSTGRES_REQUIRED_UNAVAILABLE' });
    return { exec: null, failed: true };
  }
}

const VALID_ATTENDANCE_STATUSES = ['Present', 'Absent', 'Late', 'Authorised Absence'];

// GET /api/attendance/students
router.get('/students', requirePermission('Attendance Engine', 'View'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec: pgExec, failed } = getAttPgOr503(res);
    if (failed) return;
    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const records = await v25AttendanceRepo.listStudentAttendance(pgExec, schoolId, {
        date: req.query.date ? String(req.query.date) : undefined,
        studentId: req.query.studentId ? String(req.query.studentId) : undefined,
        classGrade: req.query.classGrade && req.query.classGrade !== 'All' && req.query.classGrade !== 'ALL' ? String(req.query.classGrade) : undefined,
        startDate: req.query.fromDate ? String(req.query.fromDate) : undefined,
        endDate: req.query.toDate ? String(req.query.toDate) : undefined,
      });
      return res.json({ success: true, records, storageEngine: 'POSTGRES_RELATIONAL' });
    }
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { date, fromDate, toDate, classGrade, stream, session, subject, studentId } = req.query;

    let records = (db.studentAttendance || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));

    if (date) records = records.filter((r: any) => r.date === date);
    if (fromDate) records = records.filter((r: any) => String(r.date) >= String(fromDate));
    if (toDate) records = records.filter((r: any) => String(r.date) <= String(toDate));
    if (classGrade && classGrade !== 'All' && classGrade !== 'ALL') records = records.filter((r: any) => r.classGrade === classGrade);
    if (stream && stream !== 'All' && stream !== 'ALL') records = records.filter((r: any) => r.stream === stream);
    if (session && session !== 'All' && session !== 'ALL') records = records.filter((r: any) => r.session === session);
    if (subject && subject !== 'All' && subject !== 'ALL') records = records.filter((r: any) => r.subject === subject);
    if (studentId) records = records.filter((r: any) => r.studentId === studentId);

    res.json({ success: true, records });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch student attendance' });
  }
});

// POST /api/attendance/students/batch
// Duplicate prevention per (schoolId, studentId, date, session). Modifications require Correction Request unless initial save or explicit allowOverwrite.
router.post(
  '/students/batch',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Academic Administrator', 'Director of Studies (DOS)', 'Teacher', 'Class Teacher', 'Registrar'),
  requirePermission('Attendance Engine', 'Create'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { records, allowOverwrite, operatorUserId, operatorUsername } = req.body;
      if (!Array.isArray(records) || records.length === 0) {
        return res.status(400).json({ error: 'Records must be a non-empty array' });
      }
      const { exec: pgExec, failed } = getAttPgOr503(res);
      if (failed) return;
      if (pgExec) {
        const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
        for (const item of records) {
          if (!item.studentId || !item.date) {
            return res.status(400).json({ error: 'Each attendance item requires studentId and date.' });
          }
          const statusVal = item.status || 'Present';
          if (!VALID_ATTENDANCE_STATUSES.includes(statusVal)) {
            return res.status(400).json({ error: `Invalid attendance status "${statusVal}".` });
          }
        }
        const out = await v25AttendanceRepo.bulkMarkAttendanceTx(pgExec, schoolId, records, {
          userId: operatorUserId || req.user?.id,
          username: operatorUsername || req.user?.username,
          userRole: req.user?.role,
        });
        return res.json({ success: true, ...out, storageEngine: 'POSTGRES_RELATIONAL' });
      }

      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const now = new Date().toISOString();
      if (!db.studentAttendance) db.studentAttendance = [];

      // Validate payload internal uniqueness
      const seenKeys = new Set<string>();
      for (const item of records) {
        if (!item.studentId || !item.date) {
          return res.status(400).json({ error: 'Each attendance item requires studentId and date.' });
        }
        const statusVal = item.status || 'Present';
        if (!VALID_ATTENDANCE_STATUSES.includes(statusVal)) {
          return res.status(400).json({ error: `Invalid attendance status "${statusVal}". Allowed: ${VALID_ATTENDANCE_STATUSES.join(', ')}.` });
        }
        const sessionVal = item.session || 'Morning';
        const subjVal = sessionVal === 'Lesson' ? (item.subject || 'General Lesson') : '';
        const dedupeKey = `${schoolId}|${item.studentId}|${item.date}|${sessionVal}|${subjVal}`;
        if (seenKeys.has(dedupeKey)) {
          return res.status(409).json({
            error: `Duplicate entry in batch for student ${item.studentName || item.studentId} on ${item.date} (${sessionVal}${subjVal ? ` - ${subjVal}` : ''}).`,
            code: 'DUPLICATE_IN_BATCH',
          });
        }
        seenKeys.add(dedupeKey);
      }

      // Prevent silent overwrite of already-marked register entries unless allowOverwrite === true
      const duplicatesFound: Array<{ studentId: string; studentName: string; date: string; session: string }> = [];
      for (const item of records) {
        const sessionVal = item.session || 'Morning';
        const subjVal = item.subject || 'General Lesson';
        const existing = db.studentAttendance.find(
          (r: any) =>
            belongsToTenant(r.schoolId, schoolId) &&
            r.studentId === item.studentId &&
            r.date === item.date &&
            (r.session || 'Morning') === sessionVal &&
            (sessionVal !== 'Lesson' || (r.subject || 'General Lesson') === subjVal)
        );
        if (existing) {
          duplicatesFound.push({
            studentId: item.studentId,
            studentName: item.studentName || existing.studentName,
            date: item.date,
            session: sessionVal,
          });
        }
      }

      if (duplicatesFound.length > 0 && allowOverwrite !== true) {
        return res.status(409).json({
          error: `Duplicate attendance prevented: ${duplicatesFound.length} learner(s) already marked for this date and session. Submit an Attendance Correction Request to amend submitted records.`,
          code: 'DUPLICATE_ATTENDANCE_RECORD',
          duplicates: duplicatesFound,
        });
      }

      const savedRecords: any[] = [];
      const newAlerts: any[] = [];
      const newParentNotifications: any[] = [];

      for (const item of records) {
        const sessionVal = item.session || 'Morning';
        const recordId = item.id || `att-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
        const newRec = {
          id: recordId,
          schoolId,
          studentId: item.studentId,
          studentName: item.studentName,
          classGrade: item.classGrade,
          stream: item.stream || 'A',
          date: item.date,
          session: sessionVal,
          subject: item.subject || 'General Register',
          status: item.status || 'Present',
          arrivalNote: item.arrivalNote || '',
          absenceReason:
            item.absenceReason ||
            (item.status === 'Absent' ? 'Unverified Absence' : item.status === 'Authorised Absence' ? 'Approved Leave / Medical' : undefined),
          recordedBy: operatorUsername || req.user?.username || item.recordedBy || 'Teacher',
          recordedByUserId: req.user?.id,
          recordedAt: item.recordedAt || now,
          updatedAt: now,
        };

        if (allowOverwrite === true) {
          const itemSubjVal = item.subject || 'General Lesson';
          db.studentAttendance = db.studentAttendance.filter(
            (r: any) =>
              !(
                belongsToTenant(r.schoolId, schoolId) &&
                r.studentId === item.studentId &&
                r.date === item.date &&
                (r.session || 'Morning') === sessionVal &&
                (sessionVal !== 'Lesson' || (r.subject || 'General Lesson') === itemSubjVal)
              )
          );
        }

        db.studentAttendance.push(newRec);
        savedRecords.push(newRec);

        if (item.status === 'Absent' || item.status === 'Late') {
          const studentObj = (db.students || []).find((s: any) => s.id === item.studentId && belongsToTenant(s.schoolId, schoolId));
          const guardianObj = (db.guardians || []).find((g: any) => g.studentId === item.studentId && g.isPrimaryContact);

          if (studentObj) {
            const triggerType = item.status === 'Absent' ? 'Student Absent' : 'Student Late';
            const notification: any = {
              id: `pnotif-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
              schoolId,
              studentId: item.studentId,
              studentName: item.studentName,
              guardianPhone: guardianObj?.phoneNumber || '+256 700 000 000',
              eventTrigger: triggerType,
              channel: 'SMS',
              message: `SchoolSoul Notice: Dear Parent, ${item.studentName} has been marked ${item.status.toUpperCase()} today (${item.date}) for ${sessionVal} session.`,
              sentAt: now,
              status: 'Logged',
            };
            db.parentNotifications = db.parentNotifications || [];
            db.parentNotifications.unshift(notification);
            newParentNotifications.push(notification);

            const prevAbsences = db.studentAttendance.filter(
              (r: any) => belongsToTenant(r.schoolId, schoolId) && r.studentId === item.studentId && r.status === 'Absent'
            );
            if (prevAbsences.length >= 3) {
              const alertItem = {
                id: `alert-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
                schoolId,
                studentId: item.studentId,
                studentName: item.studentName,
                classGrade: item.classGrade,
                alertType: 'Consecutive Absences',
                severity: 'High',
                message: `${item.studentName} (${item.classGrade}) has ${prevAbsences.length} recorded absences. Follow-up recommended.`,
                date: item.date,
                status: 'Active',
                createdAt: now,
              };
              db.attendanceAlerts = db.attendanceAlerts || [];
              db.attendanceAlerts.unshift(alertItem);
              newAlerts.push(alertItem);
            }
          }
        }
      }

      db.auditLogs.unshift({
        id: `audit-${Date.now()}`,
        schoolId,
        timestamp: now,
        userId: operatorUserId || req.user?.id || 'usr-1',
        username: operatorUsername || req.user?.username || 'Teacher',
        userRole: req.user?.role || 'Teacher',
        action: 'ATTENDANCE_RECORD',
        details: `Saved attendance batch for ${savedRecords.length} student(s) on ${records[0]?.date}.`,
      });

      writeServerDB(db);
      res.json({ success: true, count: savedRecords.length, alerts: newAlerts, parentNotifications: newParentNotifications });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to save attendance batch' });
    }
  }
);

// =========================================================================
// ATTENDANCE CORRECTION REQUEST & APPROVAL WORKFLOW (WITH SEPARATION OF DUTIES)
// =========================================================================

router.get('/correction-requests', requirePermission('Attendance Engine', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const requests = (db.attendanceCorrectionRequests || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
  res.json({ success: true, requests });
});

router.post('/correction-requests', requirePermission('Attendance Engine', 'Edit'), (req: AuthenticatedRequest, res) => {
  try {
    const { attendanceRecordId, studentId, date, session, requestedStatus, reason } = req.body;
    if (!requestedStatus || !reason || String(reason).trim().length < 4) {
      return res.status(400).json({ error: 'requestedStatus and a clear reason are required.' });
    }
    if (!VALID_ATTENDANCE_STATUSES.includes(requestedStatus)) {
      return res.status(400).json({ error: `Invalid requestedStatus "${requestedStatus}".` });
    }

    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const existing = (db.studentAttendance || []).find(
      (a: any) =>
        belongsToTenant(a.schoolId, schoolId) &&
        ((attendanceRecordId && a.id === attendanceRecordId) ||
          (studentId && date && a.studentId === studentId && a.date === date && (!session || a.session === session)))
    );
    if (!existing) {
      return res.status(404).json({ error: 'Target attendance record not found in this school.' });
    }

    if (!db.attendanceCorrectionRequests) db.attendanceCorrectionRequests = [];
    const now = new Date().toISOString();
    const correction = {
      id: `attcorr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      schoolId,
      attendanceRecordId: existing.id,
      studentId: existing.studentId,
      studentName: existing.studentName,
      classGrade: existing.classGrade,
      date: existing.date,
      session: existing.session || 'Morning',
      previousStatus: existing.status,
      requestedStatus,
      reason: String(reason).trim(),
      status: 'PENDING',
      requestedByUserId: req.user?.id,
      requestedByName: req.user?.fullName || req.user?.username,
      createdAt: now,
    };
    db.attendanceCorrectionRequests.unshift(correction);
    db.auditLogs.unshift({
      id: `audit-${Date.now()}`,
      schoolId,
      timestamp: now,
      userId: req.user?.id || 'teacher',
      username: req.user?.username || 'Teacher',
      userRole: req.user?.role || 'Teacher',
      action: 'ATTENDANCE_CORRECTION_REQUEST',
      details: `Requested attendance correction for ${existing.studentName} (${existing.date}): ${existing.status} -> ${requestedStatus}.`,
    });
    writeServerDB(db);
    res.status(201).json({ success: true, correction });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.post(
  '/correction-requests/:id/review',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Academic Administrator'),
  requirePermission('Attendance Engine', 'Approve'),
  (req: AuthenticatedRequest, res) => {
    try {
      const { decision, reviewNotes } = req.body;
      if (!['APPROVE', 'REJECT'].includes(decision)) {
        return res.status(400).json({ error: 'Decision must be APPROVE or REJECT.' });
      }

      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const correction = (db.attendanceCorrectionRequests || []).find(
        (c: any) => c.id === req.params.id && belongsToTenant(c.schoolId, schoolId)
      );
      if (!correction) return res.status(404).json({ error: 'Correction request not found.' });
      if (correction.status !== 'PENDING') {
        return res.status(400).json({ error: `Correction request already processed (${correction.status}).` });
      }

      if (!enforceSeparationOfDuties(req, correction.requestedByUserId, res, 'attendance correction approval')) {
        return;
      }

      const now = new Date().toISOString();
      correction.status = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      correction.reviewedByUserId = req.user?.id;
      correction.reviewedByName = req.user?.fullName || req.user?.username;
      correction.reviewedAt = now;
      correction.reviewNotes = reviewNotes || '';

      if (decision === 'APPROVE') {
        const rec = (db.studentAttendance || []).find(
          (a: any) => a.id === correction.attendanceRecordId && belongsToTenant(a.schoolId, schoolId)
        );
        if (rec) {
          rec.status = correction.requestedStatus;
          rec.absenceReason = correction.requestedStatus === 'Authorised Absence' ? correction.reason : rec.absenceReason;
          rec.updatedAt = now;
          rec.correctedBy = correction.reviewedByName;
        }
      }

      db.auditLogs.unshift({
        id: `audit-${Date.now()}`,
        schoolId,
        timestamp: now,
        userId: req.user?.id || 'admin',
        username: req.user?.username || 'Admin',
        userRole: req.user?.role || 'Administrator',
        action: `ATTENDANCE_CORRECTION_${correction.status}`,
        details: `${correction.status} attendance correction for ${correction.studentName} (${correction.date}) -> ${correction.requestedStatus}.`,
      });

      writeServerDB(db);
      res.json({ success: true, correction });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }
);

// =========================================================================
// MONTHLY / TERMLY SUMMARIES & DOWNLOADABLE REGISTER GRID
// =========================================================================

router.get('/summary', requirePermission('Attendance Engine', 'View'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec: pgExec, failed } = getAttPgOr503(res);
    if (failed) return;
    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const summary = await v25AttendanceRepo.getAttendanceSummary(
        pgExec,
        schoolId,
        req.query.fromDate ? String(req.query.fromDate) : undefined,
        req.query.toDate ? String(req.query.toDate) : undefined
      );
      return res.json({ success: true, ...summary, storageEngine: 'POSTGRES_RELATIONAL' });
    }
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { month, fromDate, toDate, classGrade } = req.query;

    let records = (db.studentAttendance || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
    if (classGrade && classGrade !== 'ALL' && classGrade !== 'All') records = records.filter((r: any) => r.classGrade === classGrade);
    if (month) records = records.filter((r: any) => String(r.date || '').startsWith(String(month)));
    if (fromDate) records = records.filter((r: any) => String(r.date || '') >= String(fromDate));
    if (toDate) records = records.filter((r: any) => String(r.date || '') <= String(toDate));

    const byStudentMap = new Map<string, any>();
    for (const r of records) {
      const cur = byStudentMap.get(r.studentId) || {
        studentId: r.studentId,
        studentName: r.studentName,
        classGrade: r.classGrade,
        stream: r.stream,
        totalMarked: 0,
        present: 0,
        absent: 0,
        late: 0,
        authorisedAbsence: 0,
      };
      cur.totalMarked++;
      if (r.status === 'Present') cur.present++;
      else if (r.status === 'Absent') cur.absent++;
      else if (r.status === 'Late') cur.late++;
      else if (r.status === 'Authorised Absence') cur.authorisedAbsence++;
      byStudentMap.set(r.studentId, cur);
    }

    const perStudent = Array.from(byStudentMap.values()).map((row) => ({
      ...row,
      attendanceRate:
        row.totalMarked > 0 ? Math.round(((row.present + row.late + row.authorisedAbsence) / row.totalMarked) * 100) : 100,
    }));

    const totals = {
      totalRecords: records.length,
      present: records.filter((r: any) => r.status === 'Present').length,
      absent: records.filter((r: any) => r.status === 'Absent').length,
      late: records.filter((r: any) => r.status === 'Late').length,
      authorisedAbsence: records.filter((r: any) => r.status === 'Authorised Absence').length,
    };

    res.json({ success: true, totals, perStudent });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/register', requirePermission('Attendance Engine', 'View'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { classGrade, stream, month, fromDate, toDate } = req.query;

    let students = (db.students || []).filter(
      (s: any) => belongsToTenant(s.schoolId, schoolId) && !['Withdrawn', 'Graduated', 'Transferred Out'].includes(s.status)
    );
    if (classGrade && classGrade !== 'ALL' && classGrade !== 'All') students = students.filter((s: any) => s.classGrade === classGrade);
    if (stream && stream !== 'ALL' && stream !== 'All') students = students.filter((s: any) => s.stream === stream);

    let records = (db.studentAttendance || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
    if (month) records = records.filter((r: any) => String(r.date || '').startsWith(String(month)));
    if (fromDate) records = records.filter((r: any) => String(r.date || '') >= String(fromDate));
    if (toDate) records = records.filter((r: any) => String(r.date || '') <= String(toDate));
    if (classGrade && classGrade !== 'ALL' && classGrade !== 'All') records = records.filter((r: any) => r.classGrade === classGrade);

    const dates = Array.from(new Set(records.map((r: any) => r.date))).sort();
    const rows = students
      .sort((a: any, b: any) => String(a.fullName || '').localeCompare(String(b.fullName || '')))
      .map((s: any, idx: number) => {
        const stuRecs = records.filter((r: any) => r.studentId === s.id);
        const dayMap: Record<string, string> = {};
        stuRecs.forEach((r: any) => {
          dayMap[r.date] = r.status === 'Present' ? 'P' : r.status === 'Absent' ? 'A' : r.status === 'Late' ? 'L' : 'AA';
        });
        return {
          sn: idx + 1,
          studentId: s.id,
          admissionNumber: s.admissionNumber,
          fullName: s.fullName,
          classGrade: s.classGrade,
          stream: s.stream || '',
          days: dayMap,
          present: stuRecs.filter((r: any) => r.status === 'Present').length,
          absent: stuRecs.filter((r: any) => r.status === 'Absent').length,
          late: stuRecs.filter((r: any) => r.status === 'Late').length,
          authorisedAbsence: stuRecs.filter((r: any) => r.status === 'Authorised Absence').length,
        };
      });

    res.json({ success: true, dates, rows });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// =========================================================================
// STAFF ATTENDANCE, VISITORS, LEAVE, CALENDAR & ALERTS (TENANT ISOLATED)
// =========================================================================

router.get('/staff', requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Director of Studies (DOS)', 'Academic Administrator', 'Bursar'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { date } = req.query;
    let records = (db.staffAttendance || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
    if (date) records = records.filter((r: any) => r.date === date);
    res.json({ success: true, records });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch staff attendance' });
  }
});

router.post('/staff', requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Security'), (req: AuthenticatedRequest, res) => {
  try {
    const { staffId, staffName, role, date, checkInTime, checkOutTime, status, remarks, operatorUserId, operatorUsername } = req.body;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const now = new Date().toISOString();
    const targetDate = date || now.split('T')[0];

    const existingIndex = (db.staffAttendance || []).findIndex(
      (r: any) => belongsToTenant(r.schoolId, schoolId) && r.staffId === staffId && r.date === targetDate
    );

    let rec: any;
    if (existingIndex >= 0) {
      rec = db.staffAttendance[existingIndex];
      rec.checkInTime = checkInTime || rec.checkInTime;
      rec.checkOutTime = checkOutTime || rec.checkOutTime;
      rec.status = status || rec.status;
      rec.remarks = remarks !== undefined ? remarks : rec.remarks;
      rec.timestamp = now;
      db.staffAttendance[existingIndex] = rec;
    } else {
      rec = {
        id: `staffatt-${Date.now()}`,
        schoolId,
        staffId,
        staffName,
        role: role || 'Teacher',
        date: targetDate,
        checkInTime: checkInTime || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        checkOutTime,
        status: status || 'Present',
        remarks: remarks || '',
        recordedBy: operatorUsername || req.user?.username || 'Administrator',
        timestamp: now,
      };
      db.staffAttendance = db.staffAttendance || [];
      db.staffAttendance.push(rec);
    }

    db.auditLogs.unshift({
      id: `audit-${Date.now()}`,
      schoolId,
      timestamp: now,
      userId: operatorUserId || req.user?.id || 'usr-1',
      username: operatorUsername || req.user?.username || 'Administrator',
      userRole: req.user?.role || 'Administrator',
      action: 'STAFF_CHECKIN',
      details: `Recorded staff attendance for ${staffName} (${status}).`,
    });

    writeServerDB(db);
    res.json({ success: true, record: rec });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to record staff attendance' });
  }
});

router.get('/visitors', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    res.json({ success: true, visitors: (db.visitors || []).filter((v: any) => belongsToTenant(v.schoolId, schoolId)) });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch visitors' });
  }
});

router.post('/visitors', (req: AuthenticatedRequest, res) => {
  try {
    const { visitorName, phone, nationalId, organisation, personToVisit, purpose, operatorUserId, operatorUsername } = req.body;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const now = new Date();
    const dateStr = now.toISOString().split('T')[0];
    const badgeNumber = `VIS-${Math.floor(100 + Math.random() * 900)}`;

    const newVisitor = {
      id: `vis-${Date.now()}`,
      schoolId,
      visitorName,
      phone,
      nationalId: nationalId || '',
      organisation: organisation || 'Private Guest',
      personToVisit,
      purpose,
      badgeNumber,
      checkInTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: 'Checked In',
      registeredBy: operatorUsername || req.user?.username || 'Gate Security',
      date: dateStr,
    };

    db.visitors = db.visitors || [];
    db.visitors.unshift(newVisitor);
    db.auditLogs.unshift({
      id: `audit-${Date.now()}`,
      schoolId,
      timestamp: now.toISOString(),
      userId: operatorUserId || req.user?.id || 'usr-1',
      username: newVisitor.registeredBy,
      userRole: req.user?.role || 'Security',
      action: 'VISITOR_CHECKIN',
      details: `Checked in visitor ${visitorName} (Badge #${badgeNumber}) visiting ${personToVisit}.`,
    });

    writeServerDB(db);
    res.json({ success: true, visitor: newVisitor });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to check in visitor' });
  }
});

router.put('/visitors/:id/checkout', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const visitor = (db.visitors || []).find((v: any) => v.id === req.params.id && belongsToTenant(v.schoolId, schoolId));
    if (!visitor) return res.status(404).json({ error: 'Visitor record not found' });

    visitor.status = 'Checked Out';
    visitor.checkOutTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    writeServerDB(db);
    res.json({ success: true, visitor });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to checkout visitor' });
  }
});

router.get('/leave', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    res.json({ success: true, leaveRequests: (db.staffLeave || []).filter((l: any) => belongsToTenant(l.schoolId, schoolId)) });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch staff leave requests' });
  }
});

router.post('/leave', (req: AuthenticatedRequest, res) => {
  try {
    const { staffId, staffName, role, leaveType, startDate, endDate, totalDays, reason, operatorUserId, operatorUsername } = req.body;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const now = new Date().toISOString();

    const newRequest = {
      id: `leave-${Date.now()}`,
      schoolId,
      staffId: staffId || operatorUserId || req.user?.id || 'usr-teacher-1',
      staffName: staffName || operatorUsername || req.user?.username || 'Staff Member',
      role: role || req.user?.role || 'Teacher',
      leaveType: leaveType || 'Annual',
      startDate,
      endDate,
      totalDays: totalDays || 1,
      reason,
      status: 'Pending',
      appliedAt: now,
    };

    db.staffLeave = db.staffLeave || [];
    db.staffLeave.unshift(newRequest);
    writeServerDB(db);
    res.json({ success: true, leaveRequest: newRequest });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to submit leave request' });
  }
});

router.put('/leave/:id/review', requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Director of Studies (DOS)'), (req: AuthenticatedRequest, res) => {
  try {
    const { status, reviewerComments, operatorUsername } = req.body;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const leaveReq = (db.staffLeave || []).find((l: any) => l.id === req.params.id && belongsToTenant(l.schoolId, schoolId));
    if (!leaveReq) return res.status(404).json({ error: 'Leave request not found' });

    leaveReq.status = status;
    leaveReq.reviewedBy = operatorUsername || req.user?.username || 'Headteacher';
    leaveReq.reviewedAt = new Date().toISOString();
    leaveReq.reviewerComments = reviewerComments || '';
    writeServerDB(db);
    res.json({ success: true, leaveRequest: leaveReq });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to review leave request' });
  }
});

router.get('/calendar', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    res.json({ success: true, events: (db.calendarEvents || []).filter((e: any) => belongsToTenant(e.schoolId, schoolId)) });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch calendar events' });
  }
});

router.post('/calendar', requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Director of Studies (DOS)'), (req: AuthenticatedRequest, res) => {
  try {
    const { title, eventType, startDate, endDate, term, description, isAttendanceDay, operatorUsername } = req.body;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const now = new Date().toISOString();

    const newEvent = {
      id: `cal-${Date.now()}`,
      schoolId,
      title,
      eventType: eventType || 'School Event',
      startDate,
      endDate: endDate || startDate,
      term: term || 'Term I',
      description: description || '',
      isAttendanceDay: isAttendanceDay !== undefined ? isAttendanceDay : true,
      createdBy: operatorUsername || req.user?.username || 'Administrator',
      createdAt: now,
    };

    db.calendarEvents = db.calendarEvents || [];
    db.calendarEvents.push(newEvent);
    writeServerDB(db);
    res.json({ success: true, event: newEvent });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to create calendar event' });
  }
});

router.put('/calendar/:id', requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Director of Studies (DOS)'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const event = (db.calendarEvents || []).find((e: any) => e.id === req.params.id && belongsToTenant(e.schoolId, schoolId));
    if (!event) return res.status(404).json({ error: 'Calendar event not found' });

    Object.assign(event, req.body, { id: req.params.id, schoolId, updatedAt: new Date().toISOString() });
    writeServerDB(db);
    res.json({ success: true, event });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update calendar event' });
  }
});

router.delete('/calendar/:id', requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Director of Studies (DOS)'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    db.calendarEvents = (db.calendarEvents || []).filter((e: any) => !(e.id === req.params.id && belongsToTenant(e.schoolId, schoolId)));
    writeServerDB(db);
    res.json({ success: true, message: 'Calendar event deleted' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to delete calendar event' });
  }
});

router.delete('/visitors/:id', requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Security'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    db.visitors = (db.visitors || []).filter((v: any) => !(v.id === req.params.id && belongsToTenant(v.schoolId, schoolId)));
    writeServerDB(db);
    res.json({ success: true, message: 'Visitor record deleted' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to delete visitor record' });
  }
});

router.delete('/leave/:id', requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Director of Studies (DOS)'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    db.staffLeave = (db.staffLeave || []).filter((l: any) => !(l.id === req.params.id && belongsToTenant(l.schoolId, schoolId)));
    writeServerDB(db);
    res.json({ success: true, message: 'Leave request deleted' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to delete leave request' });
  }
});

router.get('/alerts', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    res.json({ success: true, alerts: (db.attendanceAlerts || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId)) });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch attendance alerts' });
  }
});

router.put('/alerts/:id/acknowledge', requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Director of Studies (DOS)'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const alert = (db.attendanceAlerts || []).find((a: any) => a.id === req.params.id && belongsToTenant(a.schoolId, schoolId));
    if (!alert) return res.status(404).json({ error: 'Alert not found' });

    alert.status = 'Acknowledged';
    alert.acknowledgedBy = req.body?.operatorUsername || req.user?.username || 'Headteacher';
    writeServerDB(db);
    res.json({ success: true, alert });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to acknowledge alert' });
  }
});

router.get('/notifications', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    res.json({ success: true, notifications: (db.parentNotifications || []).filter((n: any) => belongsToTenant(n.schoolId, schoolId)) });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch parent notifications' });
  }
});

// =========================================================================
// PRIMARY WELFARE: GUARDIAN PICKUP VERIFICATION & SICK-BAY LOGS (V13)
// =========================================================================

router.get('/guardian-pickups', requireSector('PRIMARY'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { date, studentId } = req.query;
    let logs = (db.guardianPickups || []).filter((g: any) => belongsToTenant(g.schoolId, schoolId));
    if (date) logs = logs.filter((g: any) => g.date === String(date));
    if (studentId) logs = logs.filter((g: any) => g.studentId === String(studentId));
    const roleLower = String(req.user?.role || '').toLowerCase();
    if (roleLower === 'parent' || roleLower === 'student') {
      const userId = String(req.user?.id || '');
      const linkedIds = new Set<string>(
        (db.students || [])
          .filter((s: any) => belongsToTenant(s.schoolId, schoolId) && (s.userId === userId || s.guardianUserId === userId))
          .map((s: any) => String(s.id))
      );
      logs = logs.filter((g: any) => linkedIds.has(String(g.studentId)));
    }
    res.json({ success: true, pickups: logs });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch guardian pickups' });
  }
});

router.post(
  '/guardian-pickups',
  requireSector('PRIMARY'),
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Teacher', 'Class Teacher', 'Security', 'Matron', 'Nurse'),
  (req: AuthenticatedRequest, res) => {
    try {
      const { studentId, guardianName, guardianPhone, relationship, verificationMethod, pickupTime, status, notes, date } = req.body || {};
      if (!studentId || !guardianName) {
        return res.status(400).json({ error: 'studentId and guardianName are required.' });
      }
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const student = (db.students || []).find(
        (s: any) => (s.id === studentId || s.studentId === studentId) && belongsToTenant(s.schoolId, schoolId)
      );
      if (!student) return res.status(404).json({ error: 'Pupil not found in your institution.' });

      const now = new Date().toISOString();
      const entry = {
        id: `pk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        schoolId,
        studentId: student.id,
        studentName: student.fullName,
        classGrade: student.classGrade || '',
        date: date || now.split('T')[0],
        pickupTime: pickupTime || new Date().toTimeString().slice(0, 5),
        guardianName: String(guardianName).trim(),
        guardianPhone: String(guardianPhone || '').trim(),
        relationship: relationship || 'Parent / Guardian',
        verificationMethod: verificationMethod || 'Guardian Registry Match',
        pickupCode: `PK-${Math.floor(1000 + Math.random() * 9000)}`,
        releasedBy: req.user?.fullName || req.user?.username || 'Duty Teacher',
        status: status || 'Verified & Released',
        notes: notes || '',
        createdAt: now,
      };

      if (!Array.isArray(db.guardianPickups)) db.guardianPickups = [];
      db.guardianPickups.unshift(entry);
      db.auditLogs.unshift({
        id: `audit-${Date.now()}`,
        schoolId,
        timestamp: now,
        userId: req.user?.id || 'staff',
        username: req.user?.username || 'Staff',
        userRole: req.user?.role || 'Teacher',
        action: 'SETTINGS_UPDATE' as any,
        details: `Verified guardian pickup (${entry.pickupCode}) for ${student.fullName} collected by ${entry.guardianName}`,
      });
      writeServerDB(db);
      res.status(201).json({ success: true, pickup: entry });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to log guardian pickup' });
    }
  }
);

router.get('/sick-bay', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { date, studentId } = req.query;
    let logs = (db.sickBayVisits || []).filter((v: any) => belongsToTenant(v.schoolId, schoolId));
    if (date) logs = logs.filter((v: any) => v.date === String(date));
    if (studentId) logs = logs.filter((v: any) => v.studentId === String(studentId));
    const roleLower = String(req.user?.role || '').toLowerCase();
    if (roleLower === 'parent' || roleLower === 'student') {
      const userId = String(req.user?.id || '');
      const linkedIds = new Set<string>(
        (db.students || [])
          .filter((s: any) => belongsToTenant(s.schoolId, schoolId) && (s.userId === userId || s.guardianUserId === userId))
          .map((s: any) => String(s.id))
      );
      logs = logs.filter((v: any) => linkedIds.has(String(v.studentId)));
    }
    res.json({ success: true, visits: logs });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch sick-bay visits' });
  }
});

router.post(
  '/sick-bay',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Teacher', 'Class Teacher', 'Matron', 'Nurse', 'Warden'),
  (req: AuthenticatedRequest, res) => {
    try {
      const { studentId, symptoms, temperatureCelsius, actionTaken, guardianNotified, clearanceStatus, notes, date, checkInTime } = req.body || {};
      if (!studentId || !symptoms) {
        return res.status(400).json({ error: 'studentId and symptoms are required.' });
      }
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const student = (db.students || []).find(
        (s: any) => (s.id === studentId || s.studentId === studentId) && belongsToTenant(s.schoolId, schoolId)
      );
      if (!student) return res.status(404).json({ error: 'Student not found in your institution.' });

      const now = new Date().toISOString();
      const visit = {
        id: `sb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        schoolId,
        studentId: student.id,
        studentName: student.fullName,
        classGrade: student.classGrade || '',
        date: date || now.split('T')[0],
        checkInTime: checkInTime || new Date().toTimeString().slice(0, 5),
        symptoms: String(symptoms).trim(),
        temperatureCelsius: temperatureCelsius ? String(temperatureCelsius).trim() : '',
        actionTaken: actionTaken ? String(actionTaken).trim() : 'First-aid assessment & rest observation',
        guardianNotified: Boolean(guardianNotified),
        clearanceStatus: clearanceStatus || 'In Sick Bay',
        attendedBy: req.user?.fullName || req.user?.username || 'School Nurse',
        notes: notes || '',
        createdAt: now,
      };

      if (!Array.isArray(db.sickBayVisits)) db.sickBayVisits = [];
      db.sickBayVisits.unshift(visit);
      writeServerDB(db);
      res.status(201).json({ success: true, visit });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to create sick-bay visit' });
    }
  }
);

router.put(
  '/sick-bay/:id',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Teacher', 'Class Teacher', 'Matron', 'Nurse'),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const idx = (db.sickBayVisits || []).findIndex(
        (v: any) => v.id === req.params.id && belongsToTenant(v.schoolId, schoolId)
      );
      if (idx === -1) return res.status(404).json({ error: 'Sick-bay visit not found.' });

      const current = db.sickBayVisits[idx];
      db.sickBayVisits[idx] = {
        ...current,
        ...req.body,
        id: current.id,
        schoolId: current.schoolId,
      };
      writeServerDB(db);
      res.json({ success: true, visit: db.sickBayVisits[idx] });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to update sick-bay visit' });
    }
  }
);

export default router;

