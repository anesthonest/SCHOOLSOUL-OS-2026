import React, { useState, useEffect } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  UserCheck,
  UserPlus,
  Calendar,
  AlertTriangle,
  FileSpreadsheet,
  BarChart3,
  ShieldAlert,
  ArrowRight,
  RefreshCw,
  CheckSquare,
} from 'lucide-react';
import {
  fetchStudentAttendance,
  fetchStaffAttendance,
  fetchVisitors,
  fetchStaffLeaveRequests,
  fetchAttendanceAlerts,
} from '../services/attendanceApi';
import { fetchStaffDirectory } from '../services/staffApi';
import { fetchWorkspaceDashboard } from '../services/workspaceApi';
import { useAuth } from '../context/AuthContext';
import { db } from '../db/indexedDB';
import type {
  Student,
  StudentAttendanceRecord,
  StaffAttendanceRecord,
  VisitorRecord,
  StaffLeaveRequest,
  AttendanceAlert,
} from '../types';

interface DailyOperationsCentrePageProps {
  onNavigate: (view: string) => void;
}

export const DailyOperationsCentrePage: React.FC<DailyOperationsCentrePageProps> = ({ onNavigate }) => {
  const { user, activeRole, schoolProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [students, setStudents] = useState<Student[]>([]);
  const [classList, setClassList] = useState<string[]>([]);
  const [totalStaffCount, setTotalStaffCount] = useState(0);
  const [todayAttendance, setTodayAttendance] = useState<StudentAttendanceRecord[]>([]);
  const [staffAttendance, setStaffAttendance] = useState<StaffAttendanceRecord[]>([]);
  const [visitors, setVisitors] = useState<VisitorRecord[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<StaffLeaveRequest[]>([]);
  const [alerts, setAlerts] = useState<AttendanceAlert[]>([]);

  const todayStr = new Date().toISOString().split('T')[0];

  const loadData = async () => {
    setLoading(true);
    try {
      const [
        allStudents,
        schoolClasses,
        stuAtt,
        staffAtt,
        visList,
        leaveList,
        alertList,
        staffDir,
        ws,
      ] = await Promise.all([
        db.students.filter((s) => s.status === 'Active').toArray().catch(() => [] as Student[]),
        db.schoolClasses.toArray().catch(() => []),
        fetchStudentAttendance(todayStr).catch(() => [] as StudentAttendanceRecord[]),
        fetchStaffAttendance(todayStr).catch(() => [] as StaffAttendanceRecord[]),
        fetchVisitors().catch(() => [] as VisitorRecord[]),
        fetchStaffLeaveRequests().catch(() => [] as StaffLeaveRequest[]),
        fetchAttendanceAlerts().catch(() => [] as AttendanceAlert[]),
        fetchStaffDirectory().catch(() => []),
        fetchWorkspaceDashboard(user, activeRole).catch(() => null),
      ]);

      setStudents(allStudents);
      setTodayAttendance(stuAtt);
      setStaffAttendance(staffAtt);
      setVisitors(visList);
      setLeaveRequests(leaveList);
      setAlerts(alertList);

      const resolvedStaffCount =
        Array.isArray(staffDir) && staffDir.length > 0
          ? staffDir.length
          : Number(ws?.executiveSummary?.totalStaff || staffAtt.length || 0);
      setTotalStaffCount(resolvedStaffCount);

      // Build real class list from configured classes, students, and attendance records
      const classSet = new Set<string>();
      for (const cls of schoolClasses) {
        if (cls.className) classSet.add(cls.className);
      }
      for (const stu of allStudents) {
        if (stu.classGrade) classSet.add(stu.classGrade);
      }
      for (const rec of stuAtt) {
        if (rec.classGrade) classSet.add(rec.classGrade);
      }
      setClassList(Array.from(classSet).sort((a, b) => a.localeCompare(b)));
    } catch (err) {
      console.error('Failed to load daily operations data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user?.id, activeRole]);

  const markedStudentsCount = todayAttendance.length;
  const presentStudents = todayAttendance.filter((r) => r.status === 'Present' || r.status === 'Late').length;
  const absentStudents = todayAttendance.filter((r) => r.status === 'Absent' || r.status === 'Sick').length;
  const studentAttendanceRate =
    markedStudentsCount > 0 ? Math.round((presentStudents / markedStudentsCount) * 100) : 0;

  const presentStaff = staffAttendance.filter((r) => r.status === 'Present' || r.status === 'Late').length;
  const staffAttendanceRate =
    totalStaffCount > 0 ? Math.round((presentStaff / totalStaffCount) * 100) : 0;

  const activeVisitorsCount = visitors.filter((v) => v.status === 'Checked In').length;
  const pendingLeaveCount = leaveRequests.filter((l) => l.status === 'Pending').length;
  const activeAlertsCount = alerts.filter((a) => a.status === 'Active').length;
  const schoolName = schoolProfile?.schoolName || (schoolProfile as any)?.name || 'SchoolSoul OS';

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2 text-xs text-blue-600 dark:text-blue-400 font-semibold mb-1">
            <Activity className="w-4 h-4" />
            <span>{schoolName}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Daily School Operations</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Today&apos;s attendance, staff on duty, visitor logs, and alerts for{' '}
            {new Date().toLocaleDateString('en-GB', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={loadData}
            className="min-h-[44px] flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            onClick={() => onNavigate('student-attendance')}
            className="min-h-[44px] flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-xl transition-colors"
          >
            <CheckSquare className="w-4 h-4" />
            Take Attendance
          </button>
        </div>
      </div>

      {/* Primary Operations Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Student Attendance</span>
            <span className="p-2 bg-blue-500/10 text-blue-500 rounded-xl">
              <UserCheck className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
                {studentAttendanceRate}%
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                ({students.length} students)
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              {presentStudents} Present &bull; {absentStudents} Absent ({markedStudentsCount} marked)
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Staff Attendance</span>
            <span className="p-2 bg-emerald-500/10 text-emerald-500 rounded-xl">
              <CheckCircle2 className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
                {staffAttendanceRate}%
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                ({presentStaff}/{totalStaffCount} checked in)
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Teachers and support staff on duty</p>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Visitors Inside School</span>
            <span className="p-2 bg-amber-500/10 text-amber-500 rounded-xl">
              <UserPlus className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-3">
            <span className="text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
              {activeVisitorsCount}
            </span>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Visitors signed in at the gate</p>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Alerts and Leave</span>
            <span className="p-2 bg-rose-500/10 text-rose-500 rounded-xl">
              <ShieldAlert className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-3">
            <span className="text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
              {activeAlertsCount + pendingLeaveCount}
            </span>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              {activeAlertsCount} Attendance alerts &bull; {pendingLeaveCount} Pending leave
            </p>
          </div>
        </div>
      </div>

      {/* Quick Actions Bar */}
      <div className="bg-slate-900 text-white rounded-2xl p-6 border border-slate-800">
        <h2 className="text-base font-bold mb-1">Daily Tools</h2>
        <p className="text-xs text-slate-400 mb-4">Quick access to daily registers and school records</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { id: 'student-attendance', label: 'Student Attendance', icon: CheckSquare, color: 'text-blue-400' },
            { id: 'staff-attendance-leave', label: 'Staff Attendance', icon: UserCheck, color: 'text-emerald-400' },
            { id: 'daily-register', label: 'Daily Register', icon: FileSpreadsheet, color: 'text-indigo-400' },
            { id: 'visitor-management', label: 'Visitors', icon: UserPlus, color: 'text-amber-400' },
            { id: 'attendance-analytics', label: 'Attendance Reports', icon: BarChart3, color: 'text-teal-400' },
            { id: 'academic-calendar', label: 'School Calendar', icon: Calendar, color: 'text-purple-400' },
          ].map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                onClick={() => onNavigate(tool.id)}
                className="min-h-[76px] flex flex-col items-center justify-center p-3 bg-slate-950 hover:bg-slate-800 rounded-xl transition-colors border border-slate-800 text-center"
              >
                <Icon className={`w-5 h-5 mb-2 ${tool.color}`} />
                <span className="text-xs font-semibold">{tool.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-6 lg:col-span-1">
          {/* Active Visitors */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-sm">
                <UserPlus className="w-4 h-4 text-amber-500" />
                Visitors Inside ({activeVisitorsCount})
              </h3>
              <button
                onClick={() => onNavigate('visitor-management')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
              >
                Open <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {visitors.filter((v) => v.status === 'Checked In').length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                No visitors currently signed in at the gate.
              </p>
            ) : (
              <div className="space-y-3">
                {visitors
                  .filter((v) => v.status === 'Checked In')
                  .map((vis) => (
                    <div
                      key={vis.id}
                      className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 flex items-start justify-between text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 dark:text-white">{vis.visitorName}</span>
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded">
                            {vis.badgeNumber}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400 mt-0.5">Visiting: {vis.personToVisit}</p>
                        <p className="text-[11px] text-slate-500">{vis.purpose}</p>
                      </div>
                      <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {vis.checkInTime}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* Pending Staff Leave */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-sm">
                <Calendar className="w-4 h-4 text-blue-500" />
                Pending Staff Leave ({pendingLeaveCount})
              </h3>
              <button
                onClick={() => onNavigate('staff-attendance-leave')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
              >
                Review <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {leaveRequests.filter((l) => l.status === 'Pending').length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                No pending staff leave requests.
              </p>
            ) : (
              <div className="space-y-3">
                {leaveRequests
                  .filter((l) => l.status === 'Pending')
                  .map((l) => (
                    <div
                      key={l.id}
                      className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 text-xs"
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-slate-900 dark:text-white">{l.staffName}</span>
                        <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded-full">
                          {l.leaveType} ({l.totalDays}d)
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-400 line-clamp-1">{l.reason}</p>
                      <p className="text-[11px] text-slate-500 mt-1">
                        {l.startDate} to {l.endDate}
                      </p>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column */}
        <div className="space-y-6 lg:col-span-2">
          {/* Attendance Alerts */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-sm">
                <AlertTriangle className="w-4 h-4 text-rose-500" />
                Attendance Alerts ({activeAlertsCount})
              </h3>
              <button
                onClick={() => onNavigate('attendance-analytics')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
              >
                All Alerts <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {alerts.filter((a) => a.status === 'Active').length === 0 ? (
              <div className="p-6 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 text-center">
                <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-900 dark:text-white">No Attendance Alerts</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  No attendance problems reported today.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {alerts
                  .filter((a) => a.status === 'Active')
                  .map((alert) => (
                    <div
                      key={alert.id}
                      className="p-4 bg-slate-50 dark:bg-slate-950 rounded-xl border border-rose-500/30 flex items-start justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-rose-600 dark:text-rose-400">{alert.alertType}</span>
                          <span className="text-[10px] font-bold px-2 py-0.5 bg-rose-500/10 text-rose-500 rounded-full">
                            {alert.severity}
                          </span>
                        </div>
                        <p className="text-slate-700 dark:text-slate-300 font-medium mt-1">{alert.message}</p>
                        <p className="text-[11px] text-slate-500 mt-1">Date: {alert.date}</p>
                      </div>
                      <button
                        onClick={() => onNavigate('attendance-analytics')}
                        className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg shrink-0"
                      >
                        Check
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* Class Register Completion Status */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
            <h3 className="font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2 text-sm">
              <BarChart3 className="w-4 h-4 text-blue-500" />
              Class Attendance Today
            </h3>

            {classList.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                No classes configured yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {classList.map((cls) => {
                  const classRecords = todayAttendance.filter((r) => r.classGrade === cls);
                  const isTaken = classRecords.length > 0;
                  const classPresent = classRecords.filter((r) => r.status === 'Present' || r.status === 'Late').length;

                  return (
                    <div
                      key={cls}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">{cls}</span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            isTaken
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {isTaken ? 'Marked' : 'Pending'}
                        </span>
                      </div>

                      <div className="mt-3">
                        {isTaken ? (
                          <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">
                            {classPresent} / {classRecords.length} Present (
                            {Math.round((classPresent / classRecords.length) * 100)}%)
                          </p>
                        ) : (
                          <p className="text-xs text-slate-500 dark:text-slate-400">Attendance not taken yet today</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
