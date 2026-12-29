import React, { useState, useEffect } from 'react';
import {
  CheckSquare,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  Save,
  Users,
  FileEdit,
  AlertCircle,
  Check,
  X,
} from 'lucide-react';
import { PrimaryMealsPlePanel } from '../components/operations/SectorOperationsPanels';
import {
  fetchStudentAttendance,
  saveStudentAttendanceBatch,
  fetchAttendanceCorrectionRequests,
  submitAttendanceCorrectionRequest,
  reviewAttendanceCorrectionRequest,
  fetchGuardianPickups,
  createGuardianPickup,
  fetchSickBayVisits,
  createSickBayVisit,
  updateSickBayVisit,
} from '../services/attendanceApi';
import { fetchAllStudents, seedSampleStudentDataIfEmpty } from '../services/studentApi';
import { getSchoolClasses, getSubjects } from '../services/academicsApi';
import { fetchCourses } from '../services/higherEdApi';
import { fetchMyStaffDashboard } from '../services/staffApi';
import { API_BASE, getAuthHeaders } from '../services/api';
import { getDefaultClassesForSector, getSectorTerminology, resolveInstitutionSector } from '../services/sectorConfig';
import { useAuth } from '../context/AuthContext';
import type {
  Student,
  StudentAttendanceRecord,
  AttendanceStatus,
  AttendanceSession,
  AbsenceReasonCategory,
  GuardianPickupLog,
  SickBayVisitLog,
} from '../types';

export const StudentAttendancePage: React.FC = () => {
  const { user, activeRole, schoolProfile } = useAuth();
  const sectorInfo = resolveInstitutionSector(schoolProfile);
  const terms = getSectorTerminology(schoolProfile);
  const sectorDefaults = getDefaultClassesForSector(sectorInfo.sector, sectorInfo.subType, sectorInfo.supportedSectors);

  const [selectedClass, setSelectedClass] = useState<string>(sectorDefaults[0] || 'Senior 1');
  const [selectedStream, setSelectedStream] = useState<string>('All');
  const [selectedSession, setSelectedSession] = useState<AttendanceSession>('Morning');
  const [attendanceDate, setAttendanceDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [students, setStudents] = useState<Student[]>([]);
  const [attendanceMap, setAttendanceMap] = useState<Record<string, Partial<StudentAttendanceRecord>>>({});
  const [existingRecordIds, setExistingRecordIds] = useState<Record<string, string>>({});
  const [allowOverwrite, setAllowOverwrite] = useState<boolean>(false);

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(null);

  // Absence Reason modal
  const [activeReasonStudentId, setActiveReasonStudentId] = useState<string | null>(null);

  // Correction Request modal & queue
  const [correctionTarget, setCorrectionTarget] = useState<{
    studentId: string;
    studentName: string;
    recordId?: string;
    currentStatus: AttendanceStatus;
  } | null>(null);
  const [corrStatus, setCorrStatus] = useState<'Present' | 'Absent' | 'Late' | 'Authorised Absence'>('Authorised Absence');
  const [corrReason, setCorrReason] = useState('');
  const [submittingCorr, setSubmittingCorr] = useState(false);
  const [correctionRequests, setCorrectionRequests] = useState<any[]>([]);
  const [reviewingCorrId, setReviewingCorrId] = useState<string | null>(null);

  const [classes, setClasses] = useState<string[]>(sectorDefaults);
  const [streams, setStreams] = useState<string[]>(['All', 'East', 'West', 'North', 'A', 'B', 'Blue', 'Green']);
  const [lessonAttendanceEnabled, setLessonAttendanceEnabled] = useState<boolean>(terms.isHigherEd);
  const [subjectOptions, setSubjectOptions] = useState<string[]>([]);
  const [selectedSubject, setSelectedSubject] = useState<string>('General Lesson');

  // V13 Primary Guardian Pickup & Sick-Bay Welfare state
  const [pickupLogs, setPickupLogs] = useState<GuardianPickupLog[]>([]);
  const [sickBayLogs, setSickBayLogs] = useState<SickBayVisitLog[]>([]);
  const [showPickupModal, setShowPickupModal] = useState(false);
  const [showSickBayModal, setShowSickBayModal] = useState(false);
  const [pickupForm, setPickupForm] = useState({
    studentId: '',
    guardianName: '',
    guardianPhone: '',
    relationship: 'Parent',
    verificationMethod: 'Guardian Registry Match' as GuardianPickupLog['verificationMethod'],
    notes: '',
  });
  const [sickBayForm, setSickBayForm] = useState({
    studentId: '',
    symptoms: '',
    temperatureCelsius: '',
    actionTaken: 'Rest observation & hydration',
    guardianNotified: true,
    clearanceStatus: 'In Sick Bay' as SickBayVisitLog['clearanceStatus'],
  });

  useEffect(() => {
    if (!terms.isPrimary) return;
    let active = true;
    Promise.all([
      fetchGuardianPickups().catch(() => []),
      fetchSickBayVisits().catch(() => []),
    ]).then(([pks, sbs]) => {
      if (!active) return;
      setPickupLogs(pks);
      setSickBayLogs(sbs);
    });
    return () => {
      active = false;
    };
  }, [terms.isPrimary, attendanceDate]);

  useEffect(() => {
    let cancelled = false;
    const loadSettingsAndSubjects = async () => {
      try {
        const res = await fetch(`${API_BASE}/settings`, { headers: getAuthHeaders() });
        if (res.ok) {
          const data = await res.json();
          const s = data?.settings || data || {};
          if (!cancelled) {
            const enabled = Boolean(s.enableLessonAttendance || terms.isHigherEd);
            setLessonAttendanceEnabled(enabled);
          }
        }
      } catch {
        // default fallback
      }
      try {
        const [subjList, courseList] = await Promise.all([
          getSubjects().catch(() => []),
          terms.isHigherEd ? fetchCourses().catch(() => []) : Promise.resolve([]),
        ]);
        if (cancelled) return;
        const names = Array.from(
          new Set([
            ...(Array.isArray(courseList) ? courseList.map((c: any) => `${c.courseCode} — ${c.courseTitle}`) : []),
            ...(Array.isArray(subjList) ? subjList.map((s: any) => s.subjectName).filter(Boolean) : []),
          ])
        );
        setSubjectOptions(names);
        if (names.length > 0 && selectedSubject === 'General Lesson') {
          setSelectedSubject(names[0]);
        }
      } catch {
        // ignore
      }
    };
    loadSettingsAndSubjects();
    const onSettingsChanged = () => loadSettingsAndSubjects();
    window.addEventListener('schoolsoul-settings-updated', onSettingsChanged);
    return () => {
      cancelled = true;
      window.removeEventListener('schoolsoul-settings-updated', onSettingsChanged);
    };
  }, [terms.isHigherEd]);

  useEffect(() => {
    let cancelled = false;
    const defaults = getDefaultClassesForSector(sectorInfo.sector, sectorInfo.subType, sectorInfo.supportedSectors);
    Promise.all([
      getSchoolClasses().catch(() => []),
      fetchMyStaffDashboard().catch(() => null),
    ]).then(([schoolCls, myDash]) => {
      if (cancelled) return;
      const clsNames = Array.isArray(schoolCls)
        ? schoolCls.map((c) => c.className).filter(Boolean)
        : [];
      const mergedCls = Array.from(new Set([...defaults, ...clsNames]));
      setClasses(mergedCls);
      if (mergedCls.length > 0 && !mergedCls.includes(selectedClass)) {
        setSelectedClass(mergedCls[0]);
      }

      if (Array.isArray(schoolCls) && schoolCls.length > 0) {
        const dynamicStreams = schoolCls.flatMap((c) => (Array.isArray(c.streams) ? c.streams : [])).filter(Boolean);
        setStreams(['All', ...Array.from(new Set([...dynamicStreams, 'East', 'West', 'North', 'A', 'B', 'Blue', 'Green']))]);
      }

      const assignedResp = (myDash?.responsibilities || []).find(
        (r: any) =>
          r.isActive !== false &&
          r.classGrade &&
          (r.responsibilityType === 'Class Teacher' || r.responsibilityType === 'Subject Assignment')
      );
      if (assignedResp?.classGrade) {
        setSelectedClass(assignedResp.classGrade);
        if (assignedResp.stream && assignedResp.stream !== 'All') {
          setSelectedStream(assignedResp.stream);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [sectorInfo.sector, sectorInfo.subType]);

  const loadCorrectionRequests = async () => {
    try {
      const list = await fetchAttendanceCorrectionRequests();
      setCorrectionRequests(Array.isArray(list) ? list : []);
    } catch {
      setCorrectionRequests([]);
    }
  };

  const loadStudentsAndAttendance = async () => {
    setLoading(true);
    setNotice(null);
    try {
      await seedSampleStudentDataIfEmpty();
      const allStudents = await fetchAllStudents();
      let classStudents = allStudents.filter((s) => s.status === 'Active' && s.classGrade === selectedClass);

      if (selectedStream !== 'All') {
        classStudents = classStudents.filter((s) => (s.stream || 'A') === selectedStream);
      }
      setStudents(classStudents);

      const savedRecords = await fetchStudentAttendance(attendanceDate, selectedClass, selectedStream);

      const map: Record<string, Partial<StudentAttendanceRecord>> = {};
      const existingMap: Record<string, string> = {};
      classStudents.forEach((st) => {
        const existing = savedRecords.find(
          (r) =>
            r.studentId === st.id &&
            (r.session || 'Morning') === selectedSession &&
            (selectedSession !== 'Lesson' || (r.subject || 'General Lesson') === selectedSubject)
        );
        if (existing) {
          const normalizedStatus = (existing.status as string) === 'Sick' ? 'Authorised Absence' : existing.status;
          map[st.id] = { ...existing, status: normalizedStatus as AttendanceStatus };
          existingMap[st.id] = existing.id;
        } else {
          map[st.id] = {
            studentId: st.id,
            studentName: st.fullName,
            classGrade: st.classGrade,
            stream: st.stream || 'A',
            date: attendanceDate,
            session: selectedSession,
            subject: selectedSession === 'Lesson' ? selectedSubject : 'General Register',
            status: 'Present',
            recordedBy: user?.fullName || user?.username || 'Teacher',
          };
        }
      });

      setAttendanceMap(map);
      setExistingRecordIds(existingMap);
      await loadCorrectionRequests();
    } catch (err) {
      console.error('Error loading register data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStudentsAndAttendance();
  }, [selectedClass, selectedStream, selectedSession, selectedSubject, attendanceDate]);

  const handleStatusChange = (studentId: string, status: AttendanceStatus) => {
    setAttendanceMap((prev) => {
      const current = prev[studentId] || {};
      return {
        ...prev,
        [studentId]: {
          ...current,
          status,
          arrivalNote: status === 'Late' ? current.arrivalNote || 'Arrived late' : '',
          absenceReason:
            status === 'Authorised Absence'
              ? current.absenceReason || 'Official permission'
              : current.absenceReason,
        },
      };
    });
  };

  const handleAbsenceReasonChange = (studentId: string, reason: AbsenceReasonCategory) => {
    setAttendanceMap((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        absenceReason: reason,
      },
    }));
    setActiveReasonStudentId(null);
  };

  const handleArrivalNoteChange = (studentId: string, note: string) => {
    setAttendanceMap((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        arrivalNote: note,
      },
    }));
  };

  const markAllPresent = () => {
    setAttendanceMap((prev) => {
      const updated = { ...prev };
      Object.keys(updated).forEach((id) => {
        updated[id] = { ...updated[id], status: 'Present' };
      });
      return updated;
    });
  };

  const markUnmarkedAbsent = () => {
    setAttendanceMap((prev) => {
      const updated = { ...prev };
      Object.keys(updated).forEach((id) => {
        updated[id] = { ...updated[id], status: 'Absent' };
      });
      return updated;
    });
  };

  const handleLogGuardianPickup = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await createGuardianPickup({
        ...pickupForm,
        studentId: pickupForm.studentId || students[0]?.id,
        date: attendanceDate,
      });
      setPickupLogs((prev) => [created, ...prev]);
      setShowPickupModal(false);
      setPickupForm({ studentId: '', guardianName: '', guardianPhone: '', relationship: 'Parent', verificationMethod: 'Guardian Registry Match', notes: '' });
      setNotice({ type: 'success', text: `Verified pickup ${created.pickupCode} for ${created.studentName}.` });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Failed to record guardian pickup.' });
    }
  };

  const handleLogSickBay = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await createSickBayVisit({
        ...sickBayForm,
        studentId: sickBayForm.studentId || students[0]?.id,
        date: attendanceDate,
      });
      setSickBayLogs((prev) => [created, ...prev]);
      setShowSickBayModal(false);
      setSickBayForm({ studentId: '', symptoms: '', temperatureCelsius: '', actionTaken: 'Rest observation & hydration', guardianNotified: true, clearanceStatus: 'In Sick Bay' });
      setNotice({ type: 'success', text: `Logged sick-bay check-in for ${created.studentName}.` });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Failed to record sick-bay visit.' });
    }
  };

  const handleClearSickBayVisit = async (id: string, clearanceStatus: SickBayVisitLog['clearanceStatus']) => {
    try {
      const updated = await updateSickBayVisit(id, { clearanceStatus });
      setSickBayLogs((prev) => prev.map((v) => (v.id === id ? updated : v)));
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Failed to update sick-bay status.' });
    }
  };

  const handleSaveAttendance = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const recordsToSave = Object.values(attendanceMap).map((rec) => ({
        ...rec,
        session: selectedSession,
        subject: selectedSession === 'Lesson' ? selectedSubject : rec.subject || 'General Register',
      }));
      await saveStudentAttendanceBatch(
        recordsToSave,
        user?.id || 'usr-teacher-1',
        user?.fullName || user?.username || 'Teacher',
        allowOverwrite
      );
      setNotice({
        type: 'success',
        text: `Saved attendance register for ${recordsToSave.length} learners in ${selectedClass} (${selectedSession}${selectedSession === 'Lesson' ? ` — ${selectedSubject}` : ''} Session).`,
      });
      await loadStudentsAndAttendance();
    } catch (e: any) {
      setNotice({
        type: 'error',
        text: e?.message || 'Failed to save attendance register.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctionTarget) return;
    setSubmittingCorr(true);
    setNotice(null);
    try {
      await submitAttendanceCorrectionRequest({
        attendanceRecordId: correctionTarget.recordId,
        studentId: correctionTarget.studentId,
        date: attendanceDate,
        session: selectedSession,
        requestedStatus: corrStatus,
        reason: corrReason,
      });
      setNotice({
        type: 'success',
        text: `Attendance correction request submitted for ${correctionTarget.studentName}. Awaiting second-person approval.`,
      });
      setCorrectionTarget(null);
      setCorrReason('');
      await loadCorrectionRequests();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Unable to submit correction request.' });
    } finally {
      setSubmittingCorr(false);
    }
  };

  const handleReviewCorrection = async (id: string, decision: 'APPROVE' | 'REJECT') => {
    setReviewingCorrId(id);
    setNotice(null);
    try {
      await reviewAttendanceCorrectionRequest(id, decision, `${decision} via Register`);
      setNotice({
        type: 'success',
        text: `Correction request ${decision === 'APPROVE' ? 'approved and register updated' : 'rejected'}.`,
      });
      await loadStudentsAndAttendance();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Review failed.' });
    } finally {
      setReviewingCorrId(null);
    }
  };

  const filteredStudents = students.filter(
    (s) =>
      String(s.fullName || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      String(s.studentId || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      String(s.admissionNumber || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const totalInList = students.length;
  const attendanceValues = Object.values(attendanceMap) as Array<Partial<StudentAttendanceRecord>>;
  const presentCount = attendanceValues.filter((r) => r.status === 'Present').length;
  const lateCount = attendanceValues.filter((r) => r.status === 'Late').length;
  const absentCount = attendanceValues.filter((r) => r.status === 'Absent').length;
  const authAbsentCount = attendanceValues.filter((r) => r.status === 'Authorised Absence' || (r.status as any) === 'Sick').length;
  const existingMarkedCount = Object.keys(existingRecordIds).length;
  const canReviewCorrections = ['Administrator', 'School Owner', 'Headteacher', 'Head Teacher', 'Deputy Headteacher', 'Academic Administrator'].includes(activeRole);
  const pendingCorrections = correctionRequests.filter((c) => c.status === 'PENDING');

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Controls */}
      <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-blue-700 dark:text-blue-400 font-bold uppercase tracking-wider mb-1">
            <CheckSquare className="w-4 h-4" />
            <span>{terms.isHigherEd ? 'Lecture, Lab & Workshop Attendance Engine' : 'Multi-Session Attendance Engine'}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{terms.learnerSingular} Daily Register</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Mark Present, Late, Absent, or Authorised Absence per session with duplicate protection and audited correction approvals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {existingMarkedCount > 0 && (
            <label className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-800 cursor-pointer">
              <input
                type="checkbox"
                checked={allowOverwrite}
                onChange={(e) => setAllowOverwrite(e.target.checked)}
                className="rounded"
              />
              Allow Overwrite ({existingMarkedCount} marked)
            </label>
          )}
          <button
            onClick={handleSaveAttendance}
            disabled={saving || students.length === 0}
            className="flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl shadow-sm transition-colors"
          >
            <Save className={`w-4 h-4 ${saving ? 'animate-spin' : ''}`} />
            {saving ? 'Saving Register...' : 'Save Session Register'}
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`p-4 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            notice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              : notice.type === 'warning'
              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
          }`}
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {notice.text}
          </span>
          <button onClick={() => setNotice(null)} className="font-bold">
            &times;
          </button>
        </div>
      )}

      {existingMarkedCount > 0 && (
        <div className="p-3.5 rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold">
            Attendance for <strong>{selectedClass}</strong> ({selectedSession} on {attendanceDate}) is already saved for {existingMarkedCount} students. Tick &ldquo;Allow Overwrite&rdquo; above only to update this saved register, or click &ldquo;Request Correction&rdquo; on a student row.
          </span>
        </div>
      )}

      {/* Selection Bar */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
            {terms.cohortSingular}
          </label>
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-semibold text-slate-900 dark:text-white"
          >
            {classes.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
            Stream
          </label>
          <select
            value={selectedStream}
            onChange={(e) => setSelectedStream(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-semibold text-slate-900 dark:text-white"
          >
            {streams.map((s) => (
              <option key={s} value={s}>
                {s === 'All' ? 'All Streams' : `Stream ${s}`}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
            Register Session
          </label>
          <div className="flex bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
            {((lessonAttendanceEnabled ? ['Morning', 'Afternoon', 'Lesson'] : ['Morning', 'Afternoon']) as AttendanceSession[]).map((sess) => (
              <button
                key={sess}
                type="button"
                onClick={() => setSelectedSession(sess)}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                  selectedSession === sess
                    ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {sess === 'Lesson' ? (terms.isHigherEd ? 'Lecture' : 'Lesson') : sess}
              </button>
            ))}
          </div>
          {selectedSession === 'Lesson' && (
            <div className="mt-2">
              <select
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
              >
                {subjectOptions.length === 0 ? (
                  <option value="General Lesson">General {terms.unitSingular}</option>
                ) : (
                  subjectOptions.map((sub) => (
                    <option key={sub} value={sub}>{sub}</option>
                  ))
                )}
              </select>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
            Date
          </label>
          <input
            type="date"
            value={attendanceDate}
            onChange={(e) => setAttendanceDate(e.target.value)}
            className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-semibold text-slate-900 dark:text-white"
          />
        </div>
      </div>

      {/* Summary & Bulk Toolbar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
          <span className="font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-lg">
            Total: {totalInList}
          </span>
          <span className="font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-1.5 rounded-lg flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> Present: {presentCount}
          </span>
          <span className="font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 px-3 py-1.5 rounded-lg flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> Late: {lateCount}
          </span>
          <span className="font-bold text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 px-3 py-1.5 rounded-lg flex items-center gap-1">
            <XCircle className="w-3.5 h-3.5" /> Absent: {absentCount}
          </span>
          <span className="font-bold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 px-3 py-1.5 rounded-lg flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" /> Authorised: {authAbsentCount}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-end">
          <button
            onClick={markAllPresent}
            className="px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 rounded-xl border border-emerald-200 dark:border-emerald-800"
          >
            Mark All Present
          </button>
          <button
            onClick={markUnmarkedAbsent}
            className="px-3 py-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 rounded-xl border border-rose-200 dark:border-rose-800"
          >
            Mark All Absent
          </button>

          <div className="relative w-full sm:w-48">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder={`Search ${terms.learnerSingular.toLowerCase()}...`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white min-h-[40px]"
            />
          </div>
        </div>
      </div>

      {/* Main Register Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-500">
            <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm font-semibold">Loading class register...</p>
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-12 text-center text-slate-500">
            <Users className="w-10 h-10 text-slate-400 mx-auto mb-3" />
            <p className="text-base font-bold text-slate-700 dark:text-slate-200">No active {terms.learnerPlural.toLowerCase()} found in {selectedClass}</p>
            <p className="text-xs text-slate-400 mt-1">Select another {terms.cohortSingular.toLowerCase()} or enrol {terms.learnerPlural.toLowerCase()} via Admissions / Passports.</p>
          </div>
        ) : (
          <>
            {/* Mobile Roll Call Cards */}
            <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
              {filteredStudents.map((student, index) => {
                const rec = attendanceMap[student.id] || { status: 'Present' };
                const currentStatus = rec.status || 'Present';
                const savedRecordId = existingRecordIds[student.id];
                return (
                  <div key={student.id} className="p-4 space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white text-sm truncate">
                          {index + 1}. {student.fullName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {student.admissionNumber} · Stream {student.stream || 'A'}
                        </div>
                      </div>
                      {savedRecordId && (
                        <button
                          type="button"
                          onClick={() => {
                            setCorrectionTarget({
                              studentId: student.id,
                              studentName: student.fullName,
                              recordId: savedRecordId,
                              currentStatus,
                            });
                            setCorrStatus(currentStatus === 'Absent' ? 'Authorised Absence' : 'Present');
                          }}
                          className="text-xs text-amber-600 dark:text-amber-400 font-semibold inline-flex items-center gap-1 min-h-[36px] px-2 shrink-0"
                        >
                          <FileEdit className="w-3.5 h-3.5" /> Correct
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleStatusChange(student.id, 'Present')}
                        className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
                          currentStatus === 'Present'
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Present
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStatusChange(student.id, 'Late')}
                        className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
                          currentStatus === 'Late'
                            ? 'bg-amber-500 text-white shadow-xs'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" /> Late
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStatusChange(student.id, 'Absent')}
                        className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
                          currentStatus === 'Absent'
                            ? 'bg-rose-600 text-white shadow-xs'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <XCircle className="w-3.5 h-3.5" /> Absent
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStatusChange(student.id, 'Authorised Absence')}
                        className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
                          currentStatus === 'Authorised Absence'
                            ? 'bg-sky-600 text-white shadow-xs'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" /> Authorised
                      </button>
                    </div>

                    {currentStatus === 'Late' && (
                      <input
                        type="text"
                        placeholder="Arrival e.g. 08:20 AM"
                        value={rec.arrivalNote || ''}
                        onChange={(e) => handleArrivalNoteChange(student.id, e.target.value)}
                        className="w-full px-3 py-2 min-h-[40px] bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-900 dark:text-amber-200"
                      />
                    )}
                    {(currentStatus === 'Absent' || currentStatus === 'Authorised Absence') && (
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                          Reason: {rec.absenceReason || (currentStatus === 'Authorised Absence' ? 'Official permission' : 'Unexplained')}
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveReasonStudentId(student.id)}
                          className="text-xs text-blue-600 dark:text-blue-400 font-semibold min-h-[36px] px-2"
                        >
                          Set Reason
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Register Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-4">#</th>
                    <th className="py-3 px-4">{terms.learnerSingular} Name &amp; ID</th>
                    <th className="py-3 px-4">Stream</th>
                    <th className="py-3 px-4 text-center">Attendance Status</th>
                    <th className="py-3 px-4">Notes / Reason / Correction</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filteredStudents.map((student, index) => {
                    const rec = attendanceMap[student.id] || { status: 'Present' };
                    const currentStatus = rec.status || 'Present';
                    const savedRecordId = existingRecordIds[student.id];

                    return (
                      <tr key={student.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-400">{index + 1}</td>

                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-900 dark:text-white">{student.fullName}</div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {student.admissionNumber}
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                            {student.stream || 'A'}
                          </span>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleStatusChange(student.id, 'Present')}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${
                                currentStatus === 'Present'
                                  ? 'bg-emerald-600 text-white shadow-sm'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-50'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Present
                            </button>

                            <button
                              type="button"
                              onClick={() => handleStatusChange(student.id, 'Late')}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${
                                currentStatus === 'Late'
                                  ? 'bg-amber-500 text-white shadow-sm'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-amber-50'
                              }`}
                            >
                              <Clock className="w-3.5 h-3.5" /> Late
                            </button>

                            <button
                              type="button"
                              onClick={() => handleStatusChange(student.id, 'Absent')}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${
                                currentStatus === 'Absent'
                                  ? 'bg-rose-600 text-white shadow-sm'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-rose-50'
                              }`}
                            >
                              <XCircle className="w-3.5 h-3.5" /> Absent
                            </button>

                            <button
                              type="button"
                              onClick={() => handleStatusChange(student.id, 'Authorised Absence')}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${
                                currentStatus === 'Authorised Absence'
                                  ? 'bg-sky-600 text-white shadow-sm'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-sky-50'
                              }`}
                            >
                              <ShieldCheck className="w-3.5 h-3.5" /> Authorised Absence
                            </button>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap items-center gap-2">
                            {currentStatus === 'Late' ? (
                              <input
                                type="text"
                                placeholder="Arrival e.g. 08:20 AM"
                                value={rec.arrivalNote || ''}
                                onChange={(e) => handleArrivalNoteChange(student.id, e.target.value)}
                                className="w-40 px-2.5 py-1 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg text-xs text-amber-900 dark:text-amber-200"
                              />
                            ) : currentStatus === 'Absent' || currentStatus === 'Authorised Absence' ? (
                              <>
                                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded">
                                  {rec.absenceReason || (currentStatus === 'Authorised Absence' ? 'Official permission' : 'Unexplained')}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setActiveReasonStudentId(student.id)}
                                  className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline"
                                >
                                  Set Reason
                                </button>
                              </>
                            ) : (
                              <span className="text-xs text-slate-400">Marked</span>
                            )}

                            {savedRecordId && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCorrectionTarget({
                                    studentId: student.id,
                                    studentName: student.fullName,
                                    recordId: savedRecordId,
                                    currentStatus,
                                  });
                                  setCorrStatus(currentStatus === 'Absent' ? 'Authorised Absence' : 'Present');
                                }}
                                className="text-xs text-amber-600 dark:text-amber-400 font-semibold hover:underline inline-flex items-center gap-1"
                              >
                                <FileEdit className="w-3 h-3" /> Request Correction
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Attendance Correction Requests Queue */}
      {correctionRequests.length > 0 && (
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileEdit className="w-4 h-4 text-amber-500" /> Attendance Correction Requests ({pendingCorrections.length} Pending)
            </h2>
            <span className="text-[11px] text-slate-400">Dual-Control Approval Required</span>
          </div>

          <div className="space-y-2">
            {correctionRequests.slice(0, 10).map((req) => {
              const isSelf = user?.id && req.requestedByUserId === user.id;
              return (
                <div
                  key={req.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">
                      {req.studentName} ({req.classGrade}) &bull; {req.date} ({req.session})
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {req.previousStatus} &rarr; <strong className="text-blue-500">{req.requestedStatus}</strong> &bull; Reason: &ldquo;{req.reason}&rdquo; (by {req.requestedByName})
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {req.status === 'PENDING' && canReviewCorrections && !isSelf ? (
                      <>
                        <button
                          disabled={reviewingCorrId === req.id}
                          onClick={() => handleReviewCorrection(req.id, 'APPROVE')}
                          className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          disabled={reviewingCorrId === req.id}
                          onClick={() => handleReviewCorrection(req.id, 'REJECT')}
                          className="px-3 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-rose-600 dark:text-rose-400 font-bold flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </>
                    ) : (
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          req.status === 'APPROVED'
                            ? 'bg-emerald-500/10 text-emerald-500'
                            : req.status === 'REJECTED'
                            ? 'bg-rose-500/10 text-rose-500'
                            : 'bg-amber-500/10 text-amber-500'
                        }`}
                      >
                        {req.status === 'PENDING' && isSelf ? 'AWAITING SECOND APPROVER' : req.status}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Absence Reason Modal */}
      {activeReasonStudentId && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-slate-900 dark:text-white">Categorize Absence Reason</h3>
              <button onClick={() => setActiveReasonStudentId(null)} className="text-slate-400 hover:text-slate-600 font-bold">
                &times;
              </button>
            </div>
            <div className="space-y-2">
              {['Sick', 'Official permission', 'Family emergency', 'Transport issue', 'Financial reasons', 'Unknown', 'Other'].map(
                (reasonCat) => (
                  <button
                    key={reasonCat}
                    type="button"
                    onClick={() => handleAbsenceReasonChange(activeReasonStudentId, reasonCat as AbsenceReasonCategory)}
                    className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-200 transition-all"
                  >
                    {reasonCat}
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      )}

      {/* Correction Request Modal */}
      {correctionTarget && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitCorrection}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Submit Attendance Correction Request
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {correctionTarget.studentName} &bull; {attendanceDate} ({selectedSession}) &bull; Current: {correctionTarget.currentStatus}
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Requested Status
              </label>
              <select
                value={corrStatus}
                onChange={(e) => setCorrStatus(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              >
                <option value="Present">Present</option>
                <option value="Late">Late</option>
                <option value="Absent">Absent</option>
                <option value="Authorised Absence">Authorised Absence</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Reason / Supporting Evidence *
              </label>
              <textarea
                required
                minLength={4}
                rows={3}
                value={corrReason}
                onChange={(e) => setCorrReason(e.target.value)}
                placeholder="e.g., Parent submitted clinic slip / Headteacher granted permission..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCorrectionTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingCorr}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold disabled:opacity-50"
              >
                {submittingCorr ? 'Submitting...' : 'Submit Correction Request'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* V13 Primary Sector: Guardian Pickup Verification & Sick-Bay Welfare Register */}
      {terms.isPrimary && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Nursery &amp; Primary Guardian Pickup Verification &amp; Sick-Bay Register
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Verify authorised guardian collections at dismissal and monitor pupil clinic / sick-bay check-ins.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                id="log-guardian-pickup-btn"
                onClick={() => {
                  setPickupForm((p) => ({ ...p, studentId: p.studentId || students[0]?.id || '' }));
                  setShowPickupModal(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                + Verify Guardian Pickup
              </button>
              <button
                type="button"
                id="log-sick-bay-btn"
                onClick={() => {
                  setSickBayForm((s) => ({ ...s, studentId: s.studentId || students[0]?.id || '' }));
                  setShowSickBayModal(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
              >
                + Log Sick-Bay Visit
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="font-bold text-slate-800 dark:text-slate-200 uppercase text-[11px] tracking-wider">
                Verified Guardian Pickups ({pickupLogs.length})
              </div>
              {pickupLogs.length === 0 ? (
                <p className="text-slate-500 py-3">No guardian pickups logged yet for this period.</p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {pickupLogs.slice(0, 8).map((pk) => (
                    <div key={pk.id} className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white">{pk.studentName} ({pk.classGrade})</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Picked by {pk.guardianName} ({pk.relationship}) &bull; {pk.verificationMethod}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-mono font-bold text-[10px]">
                        {pk.pickupCode}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="font-bold text-slate-800 dark:text-slate-200 uppercase text-[11px] tracking-wider">
                Pupil Sick-Bay &amp; Welfare Log ({sickBayLogs.length})
              </div>
              {sickBayLogs.length === 0 ? (
                <p className="text-slate-500 py-3">No active sick-bay visits logged.</p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {sickBayLogs.slice(0, 8).map((sb) => (
                    <div key={sb.id} className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white">{sb.studentName} ({sb.classGrade})</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {sb.symptoms} {sb.temperatureCelsius ? `· ${sb.temperatureCelsius}°C` : ''} &bull; {sb.actionTaken}
                        </div>
                      </div>
                      {sb.clearanceStatus === 'In Sick Bay' ? (
                        <button
                          type="button"
                          onClick={() => handleClearSickBayVisit(sb.id, 'Returned to Class')}
                          className="px-2 py-1 rounded bg-blue-600 text-white font-bold text-[10px] shrink-0"
                        >
                          Clear to Class
                        </button>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 font-bold text-[10px] shrink-0">
                          {sb.clearanceStatus}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {terms.isPrimary && <PrimaryMealsPlePanel students={students} />}

      {showPickupModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleLogGuardianPickup} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Verify Authorised Guardian Pickup</h3>
            <div>
              <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Pupil *</label>
              <select value={pickupForm.studentId} onChange={(e) => setPickupForm({ ...pickupForm, studentId: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.classGrade})</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Collecting Guardian Full Name *</label>
              <input required type="text" value={pickupForm.guardianName} onChange={(e) => setPickupForm({ ...pickupForm, guardianName: e.target.value })} placeholder="e.g. Namukasa Sarah" className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Guardian Phone</label>
                <input type="text" value={pickupForm.guardianPhone} onChange={(e) => setPickupForm({ ...pickupForm, guardianPhone: e.target.value })} placeholder="+256 772..." className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Verification</label>
                <select value={pickupForm.verificationMethod} onChange={(e) => setPickupForm({ ...pickupForm, verificationMethod: e.target.value as any })} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                  <option value="Guardian Registry Match">Guardian Registry Match</option>
                  <option value="School ID Card">School Pickup ID Card</option>
                  <option value="National ID">National ID Verified</option>
                  <option value="Phone OTP / Call Verified">Phone Call Verified</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowPickupModal(false)} className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold">Verify &amp; Release</button>
            </div>
          </form>
        </div>
      )}

      {showSickBayModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleLogSickBay} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Log Sick-Bay Check-In</h3>
            <div>
              <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Pupil *</label>
              <select value={sickBayForm.studentId} onChange={(e) => setSickBayForm({ ...sickBayForm, studentId: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.classGrade})</option>)}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Reported Symptoms *</label>
                <input required type="text" value={sickBayForm.symptoms} onChange={(e) => setSickBayForm({ ...sickBayForm, symptoms: e.target.value })} placeholder="Mild fever, headache" className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Temp (°C)</label>
                <input type="text" value={sickBayForm.temperatureCelsius} onChange={(e) => setSickBayForm({ ...sickBayForm, temperatureCelsius: e.target.value })} placeholder="37.8" className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Nurse / Matron Action Taken</label>
              <input type="text" value={sickBayForm.actionTaken} onChange={(e) => setSickBayForm({ ...sickBayForm, actionTaken: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
            </div>
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <input type="checkbox" checked={sickBayForm.guardianNotified} onChange={(e) => setSickBayForm({ ...sickBayForm, guardianNotified: e.target.checked })} />
              Parent / Guardian Notified
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowSickBayModal(false)} className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-amber-600 text-white font-bold">Save Sick-Bay Log</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

