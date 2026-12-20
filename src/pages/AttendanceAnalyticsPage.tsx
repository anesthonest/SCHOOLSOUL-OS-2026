import React, { useState, useEffect, useMemo } from 'react';
import {
  BarChart3,
  TrendingUp,
  AlertTriangle,
  Bell,
  ShieldAlert,
  Check,
  X,
  Users,
  ArrowRight,
  UserCheck,
} from 'lucide-react';
import {
  fetchAttendanceAlerts,
  fetchParentNotifications,
  fetchAttendanceSummary,
  fetchAttendanceCorrectionRequests,
  reviewAttendanceCorrectionRequest,
  fetchStaffAttendance,
  seedSampleAttendanceDataIfEmpty,
} from '../services/attendanceApi';
import { fetchAllStudents, seedSampleStudentDataIfEmpty } from '../services/studentApi';
import { getSchoolClasses } from '../services/academicsApi';
import { API_BASE, getAuthHeaders } from '../services/api';
import { db } from '../db/indexedDB';
import { useAuth } from '../context/AuthContext';
import { normalizeRole } from '../security/accessControl';
import { getSectorTerminology } from '../services/sectorConfig';
import type { AttendanceAlert, ParentAttendanceNotification, SchoolClass } from '../types';

interface AttendanceAnalyticsPageProps {
  onNavigate?: (view: string) => void;
}

export const AttendanceAnalyticsPage: React.FC<AttendanceAnalyticsPageProps> = ({ onNavigate }) => {
  const { user, activeRole, schoolProfile } = useAuth();
  const terms = getSectorTerminology(schoolProfile);
  const normalizedRole = normalizeRole(activeRole || user?.role || '');
  const [selectedDashboard, setSelectedDashboard] = useState<'headteacher' | 'teacher' | 'admin'>(
    normalizedRole === 'Teacher' || normalizedRole === 'Class Teacher'
      ? 'teacher'
      : normalizedRole === 'Administrator' || normalizedRole === 'ICT Administrator' || normalizedRole === 'Super Administrator'
      ? 'admin'
      : 'headteacher'
  );
  const [timeframe, setTimeframe] = useState<'monthly' | 'weekly' | 'daily'>('monthly');
  const [selectedMonth, setSelectedMonth] = useState<string>(new Date().toISOString().slice(0, 7));
  const [selectedClass, setSelectedClass] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [alerts, setAlerts] = useState<AttendanceAlert[]>([]);
  const [parentNotifs, setParentNotifs] = useState<ParentAttendanceNotification[]>([]);
  const [staffOnDutyCount, setStaffOnDutyCount] = useState<number>(0);
  const [staffTotalRecorded, setStaffTotalRecorded] = useState<number>(0);
  const [summaryTotals, setSummaryTotals] = useState({ totalRecords: 0, present: 0, absent: 0, late: 0, authorisedAbsence: 0 });
  const [perStudentSummary, setPerStudentSummary] = useState<any[]>([]);
  const [corrections, setCorrections] = useState<any[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAnalytics = async () => {
    setLoading(true);
    try {
      await seedSampleStudentDataIfEmpty();
      await seedSampleAttendanceDataIfEmpty();
      await fetchAllStudents();

      const today = new Date().toISOString().split('T')[0];
      let fromDate: string | undefined;
      let toDate: string | undefined;
      if (timeframe === 'daily') {
        fromDate = today;
        toDate = today;
      } else if (timeframe === 'weekly') {
        const weekAgo = new Date(Date.now() - 6 * 86400000).toISOString().split('T')[0];
        fromDate = weekAgo;
        toDate = today;
      }

      const [alertList, notifList, sumData, corrList, staffAtt, clsList] = await Promise.all([
        fetchAttendanceAlerts(),
        fetchParentNotifications(),
        fetchAttendanceSummary({
          month: timeframe === 'monthly' ? selectedMonth : undefined,
          fromDate,
          toDate,
          classGrade: selectedClass !== 'ALL' ? selectedClass : undefined,
        }).catch(() => null),
        fetchAttendanceCorrectionRequests().catch(() => []),
        fetchStaffAttendance(today).catch(() => []),
        getSchoolClasses().catch(() => [] as SchoolClass[]),
      ]);

      setAlerts(alertList);
      setParentNotifs(notifList);
      setClasses(clsList);

      const onDuty = staffAtt.filter((s) => s.status === 'Present' || s.status === 'Late').length;
      setStaffOnDutyCount(onDuty);
      setStaffTotalRecorded(staffAtt.length);

      if (sumData?.totals) {
        setSummaryTotals(sumData.totals);
      } else {
        setSummaryTotals({ totalRecords: 0, present: 0, absent: 0, late: 0, authorisedAbsence: 0 });
      }
      setPerStudentSummary(Array.isArray(sumData?.perStudent) ? sumData.perStudent : []);
      setCorrections(Array.isArray(corrList) ? corrList : []);
    } catch (err) {
      console.error('Failed to load analytics:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, [selectedMonth, timeframe, selectedClass]);

  const acknowledgeAlert = async (id: string) => {
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, status: 'Acknowledged' as const } : a)));
    try {
      await fetch(`${API_BASE}/attendance/alerts/${id}/acknowledge`, {
        method: 'PUT',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ operatorUsername: user?.username }),
      });
    } catch {}
    const alertObj = await db.attendanceAlerts.get(id);
    if (alertObj) {
      alertObj.status = 'Acknowledged';
      await db.attendanceAlerts.put(alertObj);
    }
  };

  const handleReviewCorrection = async (id: string, decision: 'APPROVE' | 'REJECT') => {
    try {
      await reviewAttendanceCorrectionRequest(id, decision);
      setNotice(`Attendance correction ${decision === 'APPROVE' ? 'approved' : 'rejected'}.`);
      await loadAnalytics();
    } catch (err: any) {
      setNotice(err?.message || 'Unable to process correction.');
    }
  };

  const attendanceRate =
    summaryTotals.totalRecords > 0
      ? Math.round(
          ((summaryTotals.present + summaryTotals.late + summaryTotals.authorisedAbsence) / summaryTotals.totalRecords) * 100
        )
      : 0;
  const atRiskStudents = perStudentSummary.filter((s) => s.absent >= 2 || s.attendanceRate < 85);
  const chronicTruancyCount = perStudentSummary.filter((s) => s.absent >= 3 || s.attendanceRate < 75).length;

  const classBreakdown = useMemo(() => {
    const map = new Map<string, { classGrade: string; totalRate: number; students: number; absences: number }>();
    for (const st of perStudentSummary) {
      const cls = st.classGrade || 'Unassigned';
      const entry = map.get(cls) || { classGrade: cls, totalRate: 0, students: 0, absences: 0 };
      entry.totalRate += Number(st.attendanceRate || 0);
      entry.students += 1;
      entry.absences += Number(st.absent || 0);
      map.set(cls, entry);
    }
    return Array.from(map.values())
      .map((r) => ({
        classGrade: r.classGrade,
        avgRate: r.students > 0 ? Math.round(r.totalRate / r.students) : 0,
        students: r.students,
        absences: r.absences,
      }))
      .sort((a, b) => a.avgRate - b.avgRate);
  }, [perStudentSummary]);

  const canApproveCorrections = [
    'Administrator',
    'Super Administrator',
    'School Owner',
    'Headteacher',
    'Head Teacher',
    'Deputy Headteacher',
    'Academic Administrator',
  ].includes(normalizedRole);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white dark:bg-[#0b1429] p-6 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-blue-700 dark:text-blue-400 font-bold uppercase tracking-wider mb-1">
            <BarChart3 className="w-4 h-4" />
            <span>Attendance Summary &amp; Operational Analytics</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Attendance Analytics &amp; Alerts Center</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {timeframe === 'daily'
              ? 'Today live roll-call summary'
              : timeframe === 'weekly'
              ? 'Trailing 7-day attendance trends'
              : `Monthly summary rates (${selectedMonth})`}, chronic truancy watchlist, and correction approvals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Timeframe Filter"
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value as any)}
            className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-white"
          >
            <option value="monthly">Monthly</option>
            <option value="weekly">Weekly (7d)</option>
            <option value="daily">Daily (Today)</option>
          </select>

          {timeframe === 'monthly' && (
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-white"
            />
          )}

          <select
            aria-label={`${terms.cohortSingular} Filter`}
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-white"
          >
            <option value="ALL">All {terms.cohortPlural}</option>
            {classes.map((c) => (
              <option key={c.id} value={c.className}>
                {c.className}
              </option>
            ))}
          </select>

          <div className="flex bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
            {(['headteacher', 'teacher', 'admin'] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => setSelectedDashboard(mode)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all capitalize ${
                  selectedDashboard === mode ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {mode === 'headteacher' ? terms.headNoun : mode === 'teacher' ? terms.educatorSingular : 'Admin'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Role Tailored Focus Strip */}
      <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs">
          <span className="font-bold text-blue-600 dark:text-sky-400 uppercase tracking-wider">
            {selectedDashboard === 'headteacher'
              ? `${terms.headNoun} Executive View`
              : selectedDashboard === 'teacher'
              ? `${terms.cohortSingular} Roll-Call Operations`
              : 'Administrative Compliance & Alerts'}
          </span>
          <p className="text-slate-600 dark:text-slate-300 mt-0.5">
            {selectedDashboard === 'headteacher'
              ? `Monitoring ${chronicTruancyCount} chronic absence case(s) and ${staffOnDutyCount} staff currently checked in on campus.`
              : selectedDashboard === 'teacher'
              ? `Mark daily ${terms.learnerSingular.toLowerCase()} registers, review authorised absences, and escalate unexplained absences.`
              : `Review ${corrections.filter((c) => c.status === 'PENDING').length} pending register correction(s) and ${terms.guardianLabel.toLowerCase()} notifications.`}
          </p>
        </div>
        {onNavigate && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => onNavigate('student-attendance')}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Users className="w-3.5 h-3.5" /> Open {terms.learnerSingular} Roll-Call <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onNavigate('staff-attendance-leave')}
              className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5"
            >
              <UserCheck className="w-3.5 h-3.5" /> Staff Register
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-200 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="font-bold">&times;</button>
        </div>
      )}

      {/* Primary KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0b1429] p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Attendance Rate ({timeframe === 'monthly' ? selectedMonth : timeframe})
          </span>
          <div className="text-3xl font-bold text-slate-900 dark:text-white mt-2 font-mono tabular-nums">
            {attendanceRate}%
          </div>
          <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold mt-1 flex items-center gap-1 font-mono tabular-nums">
            <TrendingUp className="w-3.5 h-3.5" /> {summaryTotals.present} Present &bull; {summaryTotals.authorisedAbsence} Authorised
          </p>
        </div>

        <div className="bg-white dark:bg-[#0b1429] p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">At-Risk &amp; Chronic Truancy</span>
          <div className="text-3xl font-bold text-rose-600 dark:text-rose-400 mt-2 font-mono tabular-nums">
            {atRiskStudents.length} {terms.learnerPlural}
          </div>
          <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold mt-1 font-mono tabular-nums">
            {chronicTruancyCount} chronic (&lt;75% or 3+ absences)
          </p>
        </div>

        <div className="bg-white dark:bg-[#0b1429] p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Staff On-Duty Today</span>
          <div className="text-3xl font-bold text-blue-600 dark:text-blue-400 mt-2 font-mono tabular-nums">
            {staffOnDutyCount} / {staffTotalRecorded}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-1 font-mono tabular-nums">
            {parentNotifs.length} {terms.guardianLabel.toLowerCase()} notices logged
          </p>
        </div>

        <div className="bg-white dark:bg-[#0b1429] p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Operational Alerts</span>
          <div className="text-3xl font-bold text-amber-600 dark:text-amber-400 mt-2 font-mono tabular-nums">
            {alerts.filter((a) => a.status === 'Active').length}
          </div>
          <p className="text-xs text-amber-600 dark:text-amber-400 font-semibold mt-1 font-mono tabular-nums">
            {corrections.filter((c) => c.status === 'PENDING').length} pending correction requests
          </p>
        </div>
      </div>

      {/* Status Distribution Bar & Class Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#0b1429] p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="font-bold text-slate-900 dark:text-white text-sm">
            Roll-Call Composition Breakdown
          </h2>
          {summaryTotals.totalRecords === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
              No attendance registers marked for this period.
            </p>
          ) : (
            <div className="space-y-3">
              {[
                { label: 'Present', count: summaryTotals.present, color: 'bg-emerald-500' },
                { label: 'Late Arrival', count: summaryTotals.late, color: 'bg-amber-500' },
                { label: 'Authorised Absence', count: summaryTotals.authorisedAbsence, color: 'bg-blue-500' },
                { label: 'Unexcused Absent', count: summaryTotals.absent, color: 'bg-rose-500' },
              ].map((item) => {
                const pct = Math.round((item.count / summaryTotals.totalRecords) * 100);
                return (
                  <div key={item.label} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">{item.label}</span>
                      <span className="font-mono font-bold text-slate-800 dark:text-white tabular-nums">
                        {item.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-950 overflow-hidden">
                      <div className={`h-full rounded-full ${item.color}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0b1429] p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="font-bold text-slate-900 dark:text-white text-sm">
            {terms.cohortSingular} Attendance Comparison
          </h2>
          {classBreakdown.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
              No {terms.cohortSingular.toLowerCase()} attendance summaries recorded yet.
            </p>
          ) : (
            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
              {classBreakdown.map((cls) => (
                <div key={cls.classGrade} className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {cls.classGrade} ({cls.students} {terms.learnerPlural.toLowerCase()})
                    </span>
                    <span className="font-mono font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                      {cls.avgRate}% &bull; {cls.absences} abs
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-950 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${cls.avgRate >= 85 ? 'bg-emerald-500' : cls.avgRate >= 70 ? 'bg-amber-500' : 'bg-rose-500'}`}
                      style={{ width: `${cls.avgRate}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main Grid Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#0b1429] p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-sm">
            <ShieldAlert className="w-5 h-5 text-rose-600" />
            At-Risk {terms.learnerPlural} &amp; Attendance Summary
          </h2>

          {perStudentSummary.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No attendance records marked for the selected period.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto pr-1">
              {(atRiskStudents.length > 0 ? atRiskStudents : perStudentSummary.slice(0, 5)).map((st) => (
                <div key={st.studentId} className="py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">{st.studentName}</div>
                    <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {st.classGrade} &bull; P:{st.present} L:{st.late} A:{st.absent} AA:{st.authorisedAbsence}
                    </div>
                  </div>
                  <span className={`font-mono font-bold tabular-nums ${st.attendanceRate < 85 ? 'text-rose-500' : 'text-emerald-500'}`}>
                    {st.attendanceRate}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0b1429] p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-sm">
            <Bell className="w-5 h-5 text-blue-600" />
            {terms.guardianLabel} Notification Log
          </h2>

          {parentNotifs.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No {terms.guardianLabel.toLowerCase()} notifications dispatched.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto pr-1">
              {parentNotifs.slice(0, 6).map((notif) => (
                <div key={notif.id} className="py-3 text-xs">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-semibold text-blue-700 dark:text-blue-300">{notif.studentName}</span>
                    <span className="font-mono text-[10px] text-blue-600 dark:text-blue-400 tabular-nums">
                      {notif.channel} &bull; {notif.guardianPhone}
                    </span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300 mt-1">&ldquo;{notif.message}&rdquo;</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Pending Corrections Approval */}
      {corrections.filter((c) => c.status === 'PENDING').length > 0 && (
        <div className="bg-white dark:bg-[#0b1429] p-6 rounded-2xl border border-amber-500/30 space-y-3">
          <h2 className="font-bold text-slate-900 dark:text-white text-sm">Pending Attendance Correction Requests</h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {corrections
              .filter((c) => c.status === 'PENDING')
              .map((c) => {
                const isSelf = user?.id && c.requestedByUserId === user.id;
                return (
                  <div key={c.id} className="py-3 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">{c.studentName} &bull; {c.date} ({c.session})</div>
                      <div className="text-slate-500">{c.previousStatus} &rarr; {c.requestedStatus} &bull; {c.reason}</div>
                    </div>
                    {canApproveCorrections && !isSelf ? (
                      <div className="flex gap-2">
                        <button onClick={() => handleReviewCorrection(c.id, 'APPROVE')} className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button onClick={() => handleReviewCorrection(c.id, 'REJECT')} className="px-3 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-rose-500 font-bold flex items-center gap-1">
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    ) : (
                      <span className="text-amber-500 font-semibold">Awaiting second approver</span>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* System Operational Alerts List */}
      <div className="bg-white dark:bg-[#0b1429] p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
        <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-sm">
          <AlertTriangle className="w-5 h-5 text-amber-600" />
          Active System Attendance Alerts
        </h2>

        {alerts.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">No active alerts recorded in system.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {alerts.map((a) => (
              <div key={a.id} className="py-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900 dark:text-white text-sm">{a.alertType}</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${a.severity === 'High' ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'}`}>
                      {a.severity}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 mt-1">{a.message}</p>
                  <p className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">Logged on {a.date}</p>
                </div>

                {a.status === 'Active' ? (
                  <button
                    onClick={() => acknowledgeAlert(a.id)}
                    className="px-3.5 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-xl shrink-0"
                  >
                    Acknowledge
                  </button>
                ) : (
                  <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">Acknowledged</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

