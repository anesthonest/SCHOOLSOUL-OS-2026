import React, { useState, useEffect } from 'react';
import {
  Users,
  DollarSign,
  GraduationCap,
  RefreshCw,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Building2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getSectorTerminology } from '../services/sectorConfig';
import {
  fetchWorkspaceDashboard,
  fetchMultiCampusOverview,
  type WorkspaceDashboardPayload,
  type MultiCampusOverview,
} from '../services/workspaceApi';
import { fetchV7FinanceDashboard, formatUGX } from '../services/financeApi';
import { getAcademicAnalyticsOverview } from '../services/academicsApi';
import { v16AcademicApi } from '../services/v16AcademicApi';
import { db } from '../db/indexedDB';
import { V15ExecutiveIntelligencePanel } from '../components/v15/V15IntelligenceAndOpsPanels';

interface ExecutiveGrowthCockpitPageProps {
  onNavigate?: (view: string) => void;
}

export const ExecutiveGrowthCockpitPage: React.FC<ExecutiveGrowthCockpitPageProps> = ({
  onNavigate,
}) => {
  const { user, activeRole, schoolProfile } = useAuth();
  const terms = getSectorTerminology(schoolProfile);
  const [loading, setLoading] = useState(true);
  const [workspace, setWorkspace] = useState<WorkspaceDashboardPayload | null>(null);
  const [financeStats, setFinanceStats] = useState<{
    expectedUGX: number;
    collectedUGX: number;
    outstandingUGX: number;
    collectionRate: number | null;
  }>({
    expectedUGX: 0,
    collectedUGX: 0,
    outstandingUGX: 0,
    collectionRate: null,
  });
  const [academicStats, setAcademicStats] = useState({
    totalClasses: 0,
    totalSubjects: 0,
    generatedReportsCount: 0,
    passRateLabel: '—',
  });
  const [classBreakdown, setClassBreakdown] = useState<Array<{ className: string; count: number }>>([]);
  const [multiCampus, setMultiCampus] = useState<MultiCampusOverview | null>(null);
  const [v16ExecOverview, setV16ExecOverview] = useState<any | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [ws, finDash, acadOverview, students, mcOverview, v16Acad] = await Promise.all([
        fetchWorkspaceDashboard(user, activeRole),
        fetchV7FinanceDashboard().catch(() => null),
        getAcademicAnalyticsOverview().catch(() => null),
        db.students.filter((s) => s.status === 'Active').toArray().catch(() => []),
        fetchMultiCampusOverview().catch(() => null),
        v16AcademicApi.getExecutiveAcademicOverview().catch(() => null),
      ]);

      setWorkspace(ws);
      setMultiCampus(mcOverview);
      setV16ExecOverview(v16Acad);

      const execFin = ws?.executiveSummary?.financeSummary;
      const finSum = finDash?.summary;
      const expected = Number(finSum?.totalExpectedUGX ?? execFin?.expectedFeesUGX ?? 0);
      const collected = Number(finSum?.totalCollectedUGX ?? execFin?.moneyReceivedUGX ?? 0);
      const outstanding = Number(finSum?.totalOutstandingUGX ?? execFin?.outstandingFeesUGX ?? 0);

      setFinanceStats({
        expectedUGX: expected,
        collectedUGX: collected,
        outstandingUGX: outstanding,
        collectionRate:
          expected > 0
            ? (typeof finSum?.collectionRatePercent === 'number'
                ? finSum.collectionRatePercent
                : Math.round((collected / expected) * 100))
            : null,
      });

      const totalReports =
        ws?.academicSummary?.reportCardsCount ?? acadOverview?.generatedReportsCount ?? 0;

      setAcademicStats({
        totalClasses: ws?.executiveSummary?.totalClasses ?? acadOverview?.totalClasses ?? 0,
        totalSubjects: ws?.executiveSummary?.totalSubjects ?? acadOverview?.totalSubjects ?? 0,
        generatedReportsCount: totalReports,
        passRateLabel:
          totalReports > 0 && acadOverview?.overallPassRatePercent !== undefined
            ? `${acadOverview.overallPassRatePercent}%`
            : '—',
      });

      const countsByClass = new Map<string, number>();
      for (const s of students) {
        const cls = s.classGrade || 'Unassigned';
        countsByClass.set(cls, (countsByClass.get(cls) || 0) + 1);
      }
      setClassBreakdown(
        Array.from(countsByClass.entries())
          .map(([className, count]) => ({ className, count }))
          .sort((a, b) => b.count - a.count)
      );
    } catch (err) {
      console.error('Failed to load school overview report:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user?.id, activeRole]);

  const schoolName = workspace?.school?.schoolName || schoolProfile?.schoolName || 'SchoolSoul OS';
  const totalStudents = workspace?.executiveSummary?.totalStudents ?? classBreakdown.reduce((s, c) => s + c.count, 0);
  const totalStaff = workspace?.executiveSummary?.totalStaff ?? 0;
  const attendanceRate =
    typeof workspace?.executiveSummary?.attendanceRateToday === 'number'
      ? workspace.executiveSummary.attendanceRateToday
      : null;
  const pendingTasks = workspace?.pendingTasks || [];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 p-6 rounded-2xl">
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-blue-600 dark:text-blue-400">
            {schoolName} · {workspace?.school?.academicTerm || (terms.isHigherEd ? 'Semester 1' : 'Term 1')} {workspace?.school?.academicYear || '2026'}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {terms.institutionNoun} Overview Report
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
            Live {terms.institutionNoun.toLowerCase()}-wide numbers for {terms.learnerSingular.toLowerCase()} enrolment, {terms.educatorPlural.toLowerCase()}, daily attendance, fees, and published {terms.reportLabel.toLowerCase()}.
          </p>
        </div>

        <button
          onClick={loadData}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white flex items-center gap-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh Report
        </button>
      </div>

      {/* Real KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-1">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Active {terms.learnerPlural}</span>
          <div className="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">{totalStudents}</div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Across {academicStats.totalClasses} {terms.cohortPlural.toLowerCase()}</p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-1">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Staff &amp; {terms.educatorPlural}</span>
          <div className="text-2xl font-bold text-blue-600 dark:text-blue-400 font-mono tabular-nums">{totalStaff}</div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Active staff profiles</p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-1">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Today&apos;s Attendance Rate</span>
          <div className={`text-2xl font-bold font-mono tabular-nums ${attendanceRate === null ? 'text-slate-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
            {attendanceRate === null ? 'Not Recorded' : `${attendanceRate}%`}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {attendanceRate === null ? 'No attendance registers marked today' : 'Based on today\'s marked registers'}
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-1">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Fees Collected</span>
          <div className={`text-2xl font-bold font-mono tabular-nums ${financeStats.collectionRate === null ? 'text-slate-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
            {financeStats.collectionRate === null ? 'Not Recorded' : `${financeStats.collectionRate}%`}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {financeStats.collectionRate === null ? 'No fee invoices billed yet' : `${formatUGX(financeStats.collectedUGX)} received`}
          </p>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Enrolment Breakdown */}
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-500" /> {terms.learnerPlural} by {terms.cohortSingular}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Live active {terms.learnerSingular.toLowerCase()} counts per {terms.cohortSingular.toLowerCase()}</p>
            </div>
            {onNavigate && (
              <button
                onClick={() => onNavigate('students')}
                className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                Open {terms.learnerPlural} <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>

          {classBreakdown.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">No {terms.learnerSingular.toLowerCase()} records loaded yet.</p>
          ) : (
            <div className="space-y-3">
              {classBreakdown.slice(0, 8).map((item) => {
                const pct = totalStudents > 0 ? Math.round((item.count / totalStudents) * 100) : 0;
                return (
                  <div key={item.className} className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-700 dark:text-slate-300 font-semibold">
                      <span>{item.className}</span>
                      <span className="font-mono tabular-nums">{item.count} {terms.learnerPlural.toLowerCase()} ({pct}%)</span>
                    </div>
                    <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                      <div className="bg-blue-600 h-full rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Fees and Finance */}
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-500" /> Fees and Finance
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Institutional fees expected, received, and unpaid</p>
            </div>
            {onNavigate && (
              <button
                onClick={() => onNavigate('finance-hub')}
                className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                Open Finance <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            <div className="py-3 flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Expected Fees</span>
              <span className="font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                {formatUGX(financeStats.expectedUGX)}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Money Received</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                {financeStats.collectionRate === null
                  ? formatUGX(financeStats.collectedUGX)
                  : `${formatUGX(financeStats.collectedUGX)} (${financeStats.collectionRate}%)`}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Outstanding Fees</span>
              <span className="font-bold text-rose-600 dark:text-rose-400 font-mono tabular-nums">
                {formatUGX(financeStats.outstandingUGX)}
              </span>
            </div>
            <div className="pt-3">
              <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-emerald-500 h-full rounded-full"
                  style={{ width: `${Math.min(100, financeStats.collectionRate ?? 0)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Academics Overview */}
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-purple-500" /> Teaching &amp; Examinations
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Configured {terms.cohortPlural.toLowerCase()}, {terms.unitPlural.toLowerCase()}, and published reports</p>
            </div>
            {onNavigate && (
              <button
                onClick={() => onNavigate('academics-hub')}
                className="text-xs text-purple-600 dark:text-purple-400 font-semibold hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                Open Academics <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="py-2">
              <span className="text-slate-500 dark:text-slate-400 block">{terms.cohortPlural}</span>
              <span className="text-lg font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                {academicStats.totalClasses}
              </span>
            </div>
            <div className="py-2">
              <span className="text-slate-500 dark:text-slate-400 block">{terms.unitPlural}</span>
              <span className="text-lg font-bold text-blue-600 dark:text-blue-400 font-mono tabular-nums">
                {academicStats.totalSubjects}
              </span>
            </div>
            <div className="py-2">
              <span className="text-slate-500 dark:text-slate-400 block">{terms.reportLabel}</span>
              <span className="text-lg font-bold text-purple-600 dark:text-purple-400 font-mono tabular-nums">
                {academicStats.generatedReportsCount}
              </span>
            </div>
            <div className="py-2">
              <span className="text-slate-500 dark:text-slate-400 block">Pass Rate</span>
              <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                {academicStats.passRateLabel}
              </span>
            </div>
          </div>
        </div>

        {/* Pending School Approvals */}
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-amber-500" /> Items Waiting for Review
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Open tasks that need institutional leadership action</p>
            </div>
          </div>

          {pendingTasks.length === 0 ? (
            <div className="py-6 border-t border-slate-100 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
              <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-1.5" />
              All pending institutional approvals are up to date.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {pendingTasks.map((task) => (
                <div
                  key={task.id}
                  className="py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">{task.title}</div>
                    <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">{task.count} item(s)</div>
                  </div>
                  {onNavigate && (
                    <button
                      onClick={() => onNavigate(task.targetView)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold shrink-0 cursor-pointer whitespace-nowrap"
                    >
                      {task.actionLabel}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Multi-Campus & Supported Sectors Overview */}
      {multiCampus && (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Building2 className="w-4 h-4 text-indigo-500" /> Multi-Campus &amp; Institution Group Overview
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Active Primary Sector: <strong className="text-slate-900 dark:text-white">{multiCampus.primarySector}</strong> &bull; Divisions Enabled:{' '}
                <strong className="text-slate-900 dark:text-white">{multiCampus.supportedSectors.join(', ')}</strong>
              </p>
            </div>
            <span className="px-3 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold border border-indigo-200 dark:border-indigo-800/60">
              {multiCampus.totalCampuses} Campus Site(s)
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            {multiCampus.sectorBreakdown.map((sb) => (
              <div
                key={sb.sector}
                className={`p-3.5 rounded-xl border ${
                  sb.enabled
                    ? 'bg-slate-50 dark:bg-[#081022] border-indigo-300 dark:border-indigo-700/60'
                    : 'bg-slate-50/40 dark:bg-[#081022]/40 border-slate-200 dark:border-slate-800 opacity-75'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">{sb.label}</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${sb.enabled ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'}`}>
                    {sb.isPrimaryActive ? 'Primary' : sb.enabled ? 'Enabled' : 'Inactive'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
                  {sb.learnersCount} mapped learner record(s)
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {multiCampus.campuses.map((c) => (
              <div key={c.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081022] border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{c.code}</span>
                  {c.isMain && <span className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-700 dark:text-blue-300 text-[10px] font-bold">Main Campus</span>}
                </div>
                <div className="font-bold text-slate-900 dark:text-white">{c.name}</div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {c.location} &bull; {c.studentsCount} {terms.learnerPlural.toLowerCase()} &bull; {c.facultiesCount} faculties
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {v16ExecOverview?.measured && (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-sky-500" /> V16 Academic Intelligence (Measured vs Forecast)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real curriculum delivery, early-warning flags, and verified credentials separated from clearly tagged forecasts.
              </p>
            </div>
            {onNavigate && (
              <button
                onClick={() => onNavigate('curriculum-intelligence')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                Open Curriculum Intelligence <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081022] border border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400 block">Syllabus Coverage (Measured)</span>
              <span className="text-lg font-bold text-sky-600 dark:text-sky-400 font-mono">
                {v16ExecOverview.measured.syllabusCoveragePct !== null ? `${v16ExecOverview.measured.syllabusCoveragePct}%` : 'N/A'}
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081022] border border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400 block">Mean Assessment (Measured)</span>
              <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                {v16ExecOverview.measured.meanAssessmentScorePct !== null ? `${v16ExecOverview.measured.meanAssessmentScorePct}%` : 'N/A'}
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081022] border border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400 block">Open Early Warnings</span>
              <span className="text-lg font-bold text-amber-600 dark:text-amber-400 font-mono">
                {v16ExecOverview.measured.openEarlyWarningAlerts}
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081022] border border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400 block">Issued Credentials</span>
              <span className="text-lg font-bold text-indigo-600 dark:text-indigo-400 font-mono">
                {v16ExecOverview.measured.issuedCredentialsCount}
              </span>
            </div>
          </div>

          {Array.isArray(v16ExecOverview.forecasts) && v16ExecOverview.forecasts.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {v16ExecOverview.forecasts.map((fc: any) => (
                <div key={fc.id} className="p-3.5 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">{fc.title}</span>
                    <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                      {fc.label || 'FORECAST'}
                    </span>
                  </div>
                  <div className="font-mono font-bold text-amber-700 dark:text-amber-300">
                    {fc.projectedValue !== null ? `${fc.projectedValue}${fc.unit ? ` ${fc.unit}` : ''}` : 'Insufficient baseline data'} · {fc.confidenceLevel}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Limitation: {fc.limitations?.[0] || 'Requires verified sample coverage.'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <V15ExecutiveIntelligencePanel />
    </div>
  );
};
