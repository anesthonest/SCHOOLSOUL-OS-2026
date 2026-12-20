import React, { useState, useEffect, useMemo } from 'react';
import {
  TrendingUp,
  BarChart3,
  Award,
  AlertTriangle,
  BookOpen,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import {
  getAcademicAnalyticsOverview,
  getReportCards,
  fetchMarkSheets,
  getSchoolClasses,
  getSubjects,
} from '../services/academicsApi';
import { fetchAttendanceSummary } from '../services/attendanceApi';
import { fetchWorkspaceDashboard, type WorkspaceDashboardPayload } from '../services/workspaceApi';
import { v16AcademicApi } from '../services/v16AcademicApi';
import { useAuth } from '../context/AuthContext';
import { normalizeRole } from '../security/accessControl';
import { getSectorTerminology } from '../services/sectorConfig';
import type { ReportCard, MarkSheet, SchoolClass, Subject } from '../types';

interface AcademicAnalyticsPageProps {
  onNavigate?: (view: string) => void;
}

type AcademicRoleView = 'Headteacher' | 'Teacher' | 'Parent' | 'Student';

const EXECUTIVE_ROLES = new Set([
  'Administrator',
  'Super Administrator',
  'ICT Administrator',
  'School Owner',
  'Headteacher',
  'Head Teacher',
  'Deputy Headteacher',
  'Director of Studies',
  'Academic Administrator',
  'Academic Registrar',
  'Dean',
  'Vice Chancellor',
]);

export const AcademicAnalyticsPage: React.FC<AcademicAnalyticsPageProps> = ({ onNavigate }) => {
  const { user, activeRole, schoolProfile } = useAuth();
  const terms = getSectorTerminology(schoolProfile);
  const periodOptions = terms.isHigherEd ? ['Semester 1', 'Semester 2', 'Summer Term'] : ['Term 1', 'Term 2', 'Term 3'];
  const normalizedRole = normalizeRole(activeRole || user?.role || '');
  const canSwitchRolePreview = EXECUTIVE_ROLES.has(normalizedRole);

  const defaultRoleView: AcademicRoleView =
    normalizedRole === 'Parent'
      ? 'Parent'
      : normalizedRole === 'Student'
      ? 'Student'
      : normalizedRole === 'Teacher' ||
        normalizedRole === 'Class Teacher' ||
        normalizedRole === 'Department Head' ||
        normalizedRole === 'Lecturer' ||
        normalizedRole === 'Course Coordinator'
      ? 'Teacher'
      : 'Headteacher';

  const [loading, setLoading] = useState(true);
  const [roleView, setRoleView] = useState<AcademicRoleView>(defaultRoleView);
  const [termFilter, setTermFilter] = useState<string>('ALL');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [reportCards, setReportCards] = useState<ReportCard[]>([]);
  const [markSheets, setMarkSheets] = useState<MarkSheet[]>([]);
  const [workspace, setWorkspace] = useState<WorkspaceDashboardPayload | null>(null);
  const [v16ExecOverview, setV16ExecOverview] = useState<any | null>(null);
  const [attendanceRatePercent, setAttendanceRatePercent] = useState<number>(0);

  const [overview, setOverview] = useState({
    totalClasses: 0,
    totalSubjects: 0,
    activeLessonPlans: 0,
    assignedHomework: 0,
    totalAssessments: 0,
    generatedReportsCount: 0,
    schoolAveragePerformance: 0,
    overallPassRatePercent: 0,
  });

  useEffect(() => {
    setRoleView(defaultRoleView);
  }, [defaultRoleView]);

  useEffect(() => {
    loadData();
  }, [user?.id, activeRole, termFilter, classFilter, subjectFilter]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [stats, cards, sheets, clsList, subjList, attSum, ws, v16Acad] = await Promise.all([
        getAcademicAnalyticsOverview(),
        getReportCards(
          classFilter !== 'ALL' ? classFilter : undefined,
          termFilter !== 'ALL' ? termFilter : undefined
        ).catch(() => [] as ReportCard[]),
        fetchMarkSheets({
          term: termFilter !== 'ALL' ? termFilter : undefined,
          classGrade: classFilter !== 'ALL' ? classFilter : undefined,
          subjectId: subjectFilter !== 'ALL' ? subjectFilter : undefined,
        }).catch(() => [] as MarkSheet[]),
        getSchoolClasses().catch(() => [] as SchoolClass[]),
        getSubjects().catch(() => [] as Subject[]),
        fetchAttendanceSummary({
          classGrade: classFilter !== 'ALL' ? classFilter : undefined,
        }).catch(() => null),
        fetchWorkspaceDashboard(user, activeRole).catch(() => null),
        v16AcademicApi.getExecutiveAcademicOverview().catch(() => null),
      ]);

      setOverview(stats);
      setReportCards(cards);
      setMarkSheets(sheets);
      setClasses(clsList);
      setSubjects(subjList);
      setWorkspace(ws);
      setV16ExecOverview(v16Acad);

      const totals = attSum?.totals;
      if (totals && totals.totalRecords > 0) {
        setAttendanceRatePercent(
          Math.round(((totals.present + totals.late + totals.authorisedAbsence) / totals.totalRecords) * 100)
        );
      } else {
        setAttendanceRatePercent(0);
      }
    } catch (err) {
      console.error('Failed to load academic analytics:', err);
    } finally {
      setLoading(false);
    }
  };

  const activeView: AcademicRoleView = canSwitchRolePreview ? roleView : defaultRoleView;

  const computedMetrics = useMemo(() => {
    // Filter report card subject averages if subjectFilter is active
    const filteredCards = reportCards.map((c) => {
      if (subjectFilter === 'ALL') return c;
      const matchingSubj = c.subjectGrades.filter(
        (g) => g.subjectId === subjectFilter || g.subjectName === subjectFilter
      );
      if (matchingSubj.length === 0) return { ...c, averageScore: -1 };
      const avg = Math.round(matchingSubj.reduce((s, g) => s + Number(g.totalScore || 0), 0) / matchingSubj.length);
      return { ...c, averageScore: avg, subjectGrades: matchingSubj };
    }).filter((c) => c.averageScore >= 0);

    const cardCount = filteredCards.length;
    const avgMark =
      cardCount > 0
        ? Math.round(filteredCards.reduce((s, c) => s + Number(c.averageScore || 0), 0) / cardCount)
        : overview.schoolAveragePerformance;
    const passRate =
      cardCount > 0
        ? Math.round((filteredCards.filter((c) => c.averageScore >= 50).length / cardCount) * 100)
        : overview.overallPassRatePercent;
    const atRiskLearners = filteredCards.filter((c) => c.averageScore > 0 && c.averageScore < 50);

    const lockedSheets = markSheets.filter((m) => m.status === 'Locked' || m.status === 'Approved').length;
    const examReadinessPercent = markSheets.length > 0 ? Math.round((lockedSheets / markSheets.length) * 100) : 0;

    // Subject breakdown from report cards
    const subjMap = new Map<string, { subjectName: string; total: number; count: number; passes: number }>();
    for (const card of filteredCards) {
      for (const sg of card.subjectGrades || []) {
        const entry = subjMap.get(sg.subjectName) || { subjectName: sg.subjectName, total: 0, count: 0, passes: 0 };
        entry.total += Number(sg.totalScore || 0);
        entry.count += 1;
        if (Number(sg.totalScore || 0) >= 50) entry.passes += 1;
        subjMap.set(sg.subjectName, entry);
      }
    }
    const subjectBreakdown = Array.from(subjMap.values())
      .map((s) => ({
        subjectName: s.subjectName,
        avgScore: s.count > 0 ? Math.round(s.total / s.count) : 0,
        passRate: s.count > 0 ? Math.round((s.passes / s.count) * 100) : 0,
        count: s.count,
      }))
      .sort((a, b) => b.avgScore - a.avgScore);

    // Top performers sorted descending
    const rankedPerformers = [...filteredCards].sort((a, b) => b.averageScore - a.averageScore).slice(0, 8);

    return {
      cardCount,
      avgMark,
      passRate,
      atRiskLearners,
      lockedSheets,
      totalSheets: markSheets.length,
      examReadinessPercent,
      subjectBreakdown,
      rankedPerformers,
    };
  }, [reportCards, markSheets, subjectFilter, overview]);

  const linkedChildren = workspace?.linkedChildren || [];

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-600 dark:text-sky-400">
            <BookOpen className="w-4 h-4" />
            <span>{schoolProfile?.schoolName || 'SchoolSoul OS'}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2 mt-1">
            <TrendingUp className="w-6 h-6 text-sky-500" /> Academic Performance Analytics
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Live assessment averages, mark sheet readiness, at-risk {terms.learnerPlural.toLowerCase()}, and {terms.unitSingular.toLowerCase()} performance by role.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={`${terms.periodSingular} Filter`}
            value={termFilter}
            onChange={(e) => setTermFilter(e.target.value)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">All {terms.periodPlural}</option>
            {periodOptions.map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>

          <select
            aria-label={`${terms.cohortSingular} Filter`}
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">All {terms.cohortPlural}</option>
            {classes.map((c) => (
              <option key={c.id} value={c.className}>
                {c.className}
              </option>
            ))}
          </select>

          <select
            aria-label={`${terms.unitSingular} Filter`}
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">All {terms.unitPlural}</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.subjectName}
              </option>
            ))}
          </select>

          <button
            onClick={loadData}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>

          {canSwitchRolePreview && (
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
              {(['Headteacher', 'Teacher', 'Parent', 'Student'] as const).map((r) => {
                const label =
                  r === 'Headteacher'
                    ? terms.headNoun
                    : r === 'Teacher'
                    ? terms.educatorSingular
                    : r === 'Parent' && terms.isHigherEd
                    ? 'Sponsor'
                    : r === 'Student'
                    ? terms.learnerSingular
                    : r;
                return (
                  <button
                    key={r}
                    onClick={() => setRoleView(r)}
                    className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                      activeView === r
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Overview KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Average Mark</p>
          <p className="text-2xl font-bold text-sky-600 dark:text-sky-400 mt-1 font-mono tabular-nums">
            {computedMetrics.avgMark}%
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1">
            From {computedMetrics.cardCount} report cards
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Pass Rate (&ge; 50%)</p>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 font-mono tabular-nums">
            {computedMetrics.passRate}%
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1">
            {overview.totalSubjects} active {terms.unitPlural.toLowerCase()}
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">At-Risk {terms.learnerPlural}</p>
          <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1 font-mono tabular-nums">
            {computedMetrics.atRiskLearners.length}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1">
            Average score below 50%
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Exam Readiness</p>
          <p className="text-2xl font-bold text-purple-600 dark:text-purple-400 mt-1 font-mono tabular-nums">
            {computedMetrics.examReadinessPercent}%
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1">
            {computedMetrics.lockedSheets} / {computedMetrics.totalSheets} mark sheets locked
          </p>
        </div>
      </div>

      {/* Role View: Headteacher Analysis */}
      {activeView === 'Headteacher' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Subject Breakdown Chart */}
            <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-sky-500" /> {terms.unitSingular} Performance Breakdown
                </h2>
                {onNavigate && (
                  <button
                    onClick={() => onNavigate('class-lists-mark-sheets')}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                  >
                    Mark Sheets <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {computedMetrics.subjectBreakdown.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                  No subject assessment marks recorded yet for the current filters.
                </p>
              ) : (
                <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                  {computedMetrics.subjectBreakdown.map((sub) => (
                    <div key={sub.subjectName} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{sub.subjectName}</span>
                        <span className="font-mono font-bold text-sky-600 dark:text-sky-400 tabular-nums">
                          Avg {sub.avgScore}% &bull; Pass {sub.passRate}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-950 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${sub.avgScore >= 70 ? 'bg-emerald-500' : sub.avgScore >= 50 ? 'bg-sky-500' : 'bg-rose-500'}`}
                          style={{ width: `${Math.min(100, sub.avgScore)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* At-Risk Learners Panel */}
            <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-500" /> Academic Intervention Watchlist
                </h2>
                {onNavigate && (
                  <button
                    onClick={() => onNavigate('report-cards')}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                  >
                    Report Cards <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {computedMetrics.atRiskLearners.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                  {computedMetrics.cardCount === 0
                    ? 'No report cards generated yet for remediation screening.'
                    : `All assessed ${terms.learnerPlural.toLowerCase()} are currently meeting the 50% benchmark.`}
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto pr-1">
                  {computedMetrics.atRiskLearners.slice(0, 8).map((st) => (
                    <div
                      key={st.id}
                      className="py-2.5 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{st.studentName}</div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {st.classGrade} {st.stream ? `(${st.stream})` : ''} &bull; Grade {st.overallGrade}
                        </div>
                      </div>
                      <span className="font-mono font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                        {st.averageScore}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Cohort Performance Ranking Leaderboard */}
          <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-500" /> {terms.cohortSingular} Performance Ranking Leaderboard
            </h2>

            {computedMetrics.rankedPerformers.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                No report cards generated yet for the selected criteria.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px]">
                      <th className="pb-3">Rank</th>
                      <th className="pb-3">{terms.learnerSingular} Name</th>
                      <th className="pb-3">{terms.cohortSingular} &amp; Stream</th>
                      <th className="pb-3 text-center">Average Score</th>
                      <th className="pb-3 text-center">{terms.isHigherEd ? 'GPA / Grade' : terms.isPrimary ? 'Competency / Grade' : 'UNEB / CBC Grade'}</th>
                      <th className="pb-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                    {computedMetrics.rankedPerformers.map((st, idx) => (
                      <tr key={st.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 font-bold text-amber-600 dark:text-amber-400">#{idx + 1}</td>
                        <td className="py-3 font-bold text-slate-900 dark:text-white">{st.studentName}</td>
                        <td className="py-3">{st.classGrade} ({st.stream})</td>
                        <td className="py-3 text-center font-bold text-sky-600 dark:text-sky-400 tabular-nums">{st.averageScore}%</td>
                        <td className="py-3 text-center font-bold text-emerald-600 dark:text-emerald-400">{st.overallGrade}</td>
                        <td className="py-3 text-right font-bold text-emerald-600 dark:text-emerald-400">{st.promotionStatus}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Role View: Teacher Dashboard */}
      {activeView === 'Teacher' && (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                {terms.educatorSingular} Mark Sheet &amp; Assessment Readiness
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {overview.activeLessonPlans} active lesson plans &bull; {overview.assignedHomework} homework sets &bull; {computedMetrics.totalSheets} mark sheets tracked.
              </p>
            </div>
            {onNavigate && (
              <div className="flex gap-2">
                <button
                  onClick={() => onNavigate('teacher-gradebook')}
                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  Open Gradebook <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => onNavigate('class-lists-mark-sheets')}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold"
                >
                  Mark Sheets
                </button>
              </div>
            )}
          </div>

          {markSheets.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              No mark sheets created yet for the selected filters.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
              {markSheets.slice(0, 6).map((sheet) => (
                <div
                  key={sheet.id}
                  className="py-3 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">{sheet.examTitle}</div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {sheet.classGrade} &bull; {sheet.subjectName} &bull; {sheet.term}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${
                      sheet.status === 'Locked' || sheet.status === 'Approved'
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {sheet.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Role View: Parent & Student */}
      {(activeView === 'Parent' || activeView === 'Student') && (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                {activeView === 'Parent' ? `Linked ${terms.learnerPlural} Academic Progress` : 'Personal Academic Progress'}
              </h2>
              <p className="text-slate-500 dark:text-slate-400 mt-1">
                Verified attendance rate across selected {terms.periodSingular.toLowerCase()}: <strong className="text-emerald-600 dark:text-emerald-400 tabular-nums">{attendanceRatePercent}%</strong>
              </p>
            </div>
            {onNavigate && (
              <button
                onClick={() => onNavigate('report-cards')}
                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-1.5 self-start"
              >
                View Report Cards <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {linkedChildren.length === 0 && computedMetrics.rankedPerformers.length === 0 ? (
            <p className="text-slate-500 dark:text-slate-400 py-4">
              No published report cards are currently linked to your account.
            </p>
          ) : linkedChildren.length > 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
              {linkedChildren.map((child) => (
                <div
                  key={child.id}
                  className="py-3 flex items-center justify-between"
                >
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white text-sm">{child.fullName}</span>
                    <div className="text-slate-600 dark:text-slate-400">
                      ID: {child.admissionNumber} &bull; Stream: {child.stream || 'Standard'}
                    </div>
                  </div>
                  <span className="text-sky-600 dark:text-sky-400 font-semibold">{child.classGrade}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
              {computedMetrics.rankedPerformers.slice(0, 4).map((card) => (
                <div
                  key={card.id}
                  className="py-3 flex items-center justify-between"
                >
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">{card.studentName}</div>
                    <div className="text-slate-500 dark:text-slate-400">{card.classGrade} &bull; {card.term}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold text-sky-600 dark:text-sky-400 tabular-nums">{card.averageScore}%</div>
                    <div className="text-[11px] text-emerald-600 dark:text-emerald-400">{card.overallGrade}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {v16ExecOverview?.measured && (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                V16 Curriculum Delivery, Warnings &amp; Qualified Forecasts
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Measured academic records displayed separately from explicitly labeled FORECAST indicators.
              </p>
            </div>
            {onNavigate && (
              <button
                onClick={() => onNavigate('curriculum-intelligence')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
              >
                Curriculum Intelligence <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500 dark:text-slate-400">Syllabus Coverage (Measured)</div>
              <div className="text-lg font-bold text-sky-600 dark:text-sky-400 font-mono mt-0.5">
                {v16ExecOverview.measured.syllabusCoveragePct !== null ? `${v16ExecOverview.measured.syllabusCoveragePct}%` : 'N/A'}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500 dark:text-slate-400">Early-Warning Alerts (Open)</div>
              <div className="text-lg font-bold text-amber-600 dark:text-amber-400 font-mono mt-0.5">
                {v16ExecOverview.measured.openEarlyWarningAlerts}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500 dark:text-slate-400">Issued Credentials</div>
              <div className="text-lg font-bold text-indigo-600 dark:text-indigo-400 font-mono mt-0.5">
                {v16ExecOverview.measured.issuedCredentialsCount}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500 dark:text-slate-400">Graduation Cleared</div>
              <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 font-mono mt-0.5">
                {v16ExecOverview.measured.graduationClearedCount} / {v16ExecOverview.measured.graduationEvaluatedCount}
              </div>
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
                    {fc.projectedValue !== null ? `${fc.projectedValue}${fc.unit ? ` ${fc.unit}` : ''}` : 'Insufficient baseline'} · {fc.confidenceLevel}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    {fc.assumptions?.[0] || ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

