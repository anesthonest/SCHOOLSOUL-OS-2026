import React, { useState, useEffect, useMemo } from 'react';
import {
  Sparkles,
  BarChart3,
  Bot,
  Users,
  DollarSign,
  Building2,
  CheckSquare,
  BookOpen,
  Lock,
  ArrowRight,
  Award,
  Layers,
  RefreshCw,
  AlertTriangle,
  Download,
  GraduationCap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchLiveSchoolIntelligence,
  downloadIntelligenceCsv,
  type LiveSchoolIntelligence,
} from '../services/liveAnalyticsApi';
import { V27IntelligenceHubBar } from '../components/V27Panels';
import { EDUCATION_SECTOR_PRESETS, getSectorTerminology, resolveInstitutionSector } from '../services/sectorConfig';

interface SchoolIntelligenceHubPageProps {
  onNavigate: (view: string) => void;
}

type ScopeFilter = 'All' | 'Academics' | 'Finance' | 'Welfare';

export const SchoolIntelligenceHubPage: React.FC<SchoolIntelligenceHubPageProps> = ({
  onNavigate,
}) => {
  const { user, activeRole, schoolProfile } = useAuth();
  const sectorInfo = resolveInstitutionSector(schoolProfile);
  const terms = getSectorTerminology(schoolProfile);
  const sectorShortLabel = EDUCATION_SECTOR_PRESETS[sectorInfo.sector].shortLabel;

  const [scope, setScope] = useState<ScopeFilter>('All');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [intel, setIntel] = useState<LiveSchoolIntelligence | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const loadIntelligenceData = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveSchoolIntelligence();
      setIntel(data);
    } catch (err: any) {
      setError(err?.message || 'Unable to load live school intelligence.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadIntelligenceData();
  }, [user?.id, activeRole]);

  const modules = [
    { id: 'executive-cockpit', title: 'Executive Growth Cockpit', description: 'Institutional KPIs across enrolment, attendance, marks, and collections.', icon: BarChart3, color: 'from-blue-600 to-indigo-600', scope: 'All' as ScopeFilter },
    { id: 'ai-assistant', title: 'AI Assistant & Reports', description: 'Query institutional records and draft executive reports.', icon: Bot, color: 'from-purple-600 to-pink-600', scope: 'All' as ScopeFilter },
    { id: 'student-intelligence', title: 'Student Success & Risk', description: 'Evidence-based attendance, academic, and welfare review.', icon: Users, color: 'from-rose-600 to-amber-600', scope: 'Welfare' as ScopeFilter },
    { id: 'teacher-intelligence', title: 'Teacher Workload & CPD', description: 'Assigned classes, subjects, staff attendance, and CPD.', icon: Award, color: 'from-emerald-600 to-teal-600', scope: 'Academics' as ScopeFilter },
    { id: 'financial-intelligence', title: 'Financial Intelligence', description: 'Historical income vs expenditure, ageing, 3-ledger separation & forecast.', icon: DollarSign, color: 'from-emerald-600 to-blue-600', scope: 'Finance' as ScopeFilter },
    { id: 'performance-analytics', title: 'Performance Analytics', description: 'Cross-analysis across terms, classes, and departments.', icon: Layers, color: 'from-indigo-600 to-purple-600', scope: 'Academics' as ScopeFilter },
    { id: 'improvement-tracker', title: 'School Improvement Plan', description: 'Goals, objectives, departmental actions, and tracking.', icon: CheckSquare, color: 'from-blue-600 to-cyan-600', scope: 'Academics' as ScopeFilter },
    { id: 'board-reporting', title: 'Board Reporting', description: 'Board briefs and compliance reports from saved records.', icon: Building2, color: 'from-purple-600 to-indigo-600', scope: 'Finance' as ScopeFilter },
    { id: 'knowledge-centre', title: 'Knowledge Centre', description: 'Policies, SOPs, circulars, and handbooks.', icon: BookOpen, color: 'from-teal-600 to-emerald-600', scope: 'Welfare' as ScopeFilter },
    { id: 'ai-governance', title: 'AI Governance Controls', description: 'Feature toggles, safeguards, and prompt audit logs.', icon: Lock, color: 'from-slate-700 to-slate-900', scope: 'Welfare' as ScopeFilter },
  ];

  const visibleModules = useMemo(() => {
    if (scope === 'All') return modules;
    return modules.filter((m) => m.scope === scope || m.scope === 'All');
  }, [scope]);

  const secIntel = intel?.academics?.sectorIntelligence || {};
  const excludedCount =
    (intel?.provenance?.students?.excludedFromRealMetrics || 0) +
    (intel?.provenance?.attendance?.excludedFromRealMetrics || 0) +
    (intel?.provenance?.marks?.excludedFromRealMetrics || 0);

  return (
    <div className="space-y-6 text-slate-900 dark:text-slate-100 pb-12">
      {/* Header */}
      <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-semibold">
            <Sparkles className="w-4 h-4" />
            <span>Live Intelligence Core &middot; {sectorShortLabel}</span>
          </div>
          <span className="font-mono text-slate-500 dark:text-slate-400">
            {intel?.schoolName || schoolProfile?.schoolName || 'SchoolSoul OS'}
          </span>
        </div>

        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            {terms.institutionNoun} Intelligence &amp; Academic Analytics
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
            Live enrolment, attendance, academic performance, teacher workload, and evidence-backed early warnings computed directly from saved institutional records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => onNavigate('executive-cockpit')}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-2"
          >
            Executive Cockpit <ArrowRight className="w-4 h-4" />
          </button>
          <button
            onClick={loadIntelligenceData}
            disabled={loading}
            className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-2"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Live Data
          </button>
          <button
            onClick={async () => {
              try {
                await downloadIntelligenceCsv('school');
                setExportMsg('School intelligence CSV exported.');
                setTimeout(() => setExportMsg(null), 3500);
              } catch (err: any) {
                setError(err?.message || 'CSV export failed.');
              }
            }}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-2"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs font-semibold">
          {error}
        </div>
      )}
      {exportMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-200 text-xs font-semibold">
          {exportMsg}
        </div>
      )}
      {excludedCount > 0 && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-xs">
          Excluded {excludedCount} synthetic/test record(s) from real institutional analytics.
        </div>
      )}

      {/* Honest Live KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">Active {terms.learnerPlural}</span>
          <p className="text-2xl font-bold mt-1 font-mono tabular-nums">{intel?.enrolment?.activeCount ?? 0}</p>
          <p className="text-[11px] text-slate-500 mt-1">
            Retention: {intel?.enrolment?.retentionRatePct !== null && intel?.enrolment?.retentionRatePct !== undefined ? `${intel.enrolment.retentionRatePct}%` : 'Not Recorded'}
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">Attendance Rate</span>
          <p className={`text-2xl font-bold mt-1 font-mono tabular-nums ${intel?.attendance?.ratePct === null || intel?.attendance?.ratePct === undefined ? 'text-slate-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
            {intel?.attendance?.ratePct !== null && intel?.attendance?.ratePct !== undefined ? `${intel.attendance.ratePct}%` : 'Not Recorded'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">{intel?.attendance?.totalRecords ?? 0} marked records</p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">Mean Assessment Score</span>
          <p className={`text-2xl font-bold mt-1 font-mono tabular-nums ${intel?.academics?.meanScorePct === null || intel?.academics?.meanScorePct === undefined ? 'text-slate-400' : 'text-blue-600 dark:text-blue-400'}`}>
            {intel?.academics?.meanScorePct !== null && intel?.academics?.meanScorePct !== undefined ? `${intel.academics.meanScorePct}%` : 'Not Recorded'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">{intel?.academics?.recordedMarksCount ?? 0} marks &middot; {intel?.academics?.pendingMarkSheetsCount ?? 0} pending sheets</p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">Evidence-Backed Warnings</span>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1 font-mono tabular-nums flex items-center gap-2">
            {intel?.earlyWarnings?.totalFlagged ?? 0}
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </p>
          <p className="text-[11px] text-slate-500 mt-1">{intel?.earlyWarnings?.highSeverityCount ?? 0} high severity &middot; {intel?.staffing?.totalStaff ?? 0} staff</p>
        </div>
      </div>

      {/* Sector Academic Intelligence + Evidence-Backed Early Warnings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-blue-500" /> {sectorShortLabel} Academic Intelligence
          </h2>

          {intel?.academics?.subjectPerformance && intel.academics.subjectPerformance.length > 0 ? (
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {intel.academics.subjectPerformance.map((sp) => (
                <div key={sp.subject} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span className="font-semibold">{sp.subject} ({sp.records})</span>
                  <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                    Mean {sp.meanScorePct}% &middot; Pass {sp.passRatePct}%
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-slate-500">No recorded assessment marks yet for subject/course analysis.</p>
          )}

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 flex flex-wrap gap-3">
            {secIntel.sector === 'PRIMARY' && (
              <>
                <span>PLE Practice Records: <strong>{secIntel.pleReadinessCount ?? 0}</strong></span>
                <span>UNEB Connected: <strong>No</strong></span>
              </>
            )}
            {secIntel.sector === 'SECONDARY' && (
              <>
                <span>A-Level Combinations: <strong>{secIntel.aLevelCombinationsCount ?? 0}</strong></span>
                <span>Dormitories: <strong>{secIntel.dormitoriesCount ?? 0}</strong></span>
                <span>Active Exeats: <strong>{secIntel.activeExeatsCount ?? 0}</strong></span>
              </>
            )}
            {secIntel.sector === 'HIGHER_EDUCATION' && (
              <>
                <span>Mean CGPA: <strong>{secIntel.meanCgpa ?? 'Not Recorded'}</strong></span>
                <span>Passed/Repeat: <strong>{secIntel.passedCoursesCount ?? 0}/{secIntel.repeatOrFailedCount ?? 0}</strong></span>
                <span>TVET Assessments: <strong>{secIntel.tvetAssessmentsTotal ?? 0}</strong></span>
                <span>Internships: <strong>{secIntel.internshipsCount ?? 0}</strong></span>
              </>
            )}
          </div>
        </div>

        <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" /> Early Warning Indicators (Evidence-Backed)
          </h2>
          {(intel?.earlyWarnings?.items?.length || 0) === 0 ? (
            <p className="text-slate-500 py-3">
              No learners currently meet evidence thresholds (attendance &lt; 75% across 3+ days, mean score &lt; 40% across 2+ marks, or fee balance aged &gt; 60 days).
            </p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {intel!.earlyWarnings.items.map((w) => (
                <div key={w.studentId} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-amber-500/30 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 dark:text-white">{w.studentName} ({w.classGrade})</span>
                    <span className={`font-bold text-[10px] px-2 py-0.5 rounded ${w.severity === 'HIGH' ? 'bg-rose-500/20 text-rose-400' : 'bg-amber-500/20 text-amber-400'}`}>
                      {w.severity}
                    </span>
                  </div>
                  <ul className="list-disc pl-4 text-[11px] text-slate-600 dark:text-slate-400">
                    {w.evidence.map((ev, i) => <li key={i}>{ev}</li>)}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Staff Workload Table */}
      {(intel?.staffing?.workload?.length || 0) > 0 && (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
          <h2 className="text-sm font-bold">Staff Workload &amp; Attendance</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border border-slate-200 dark:border-slate-800">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-950 text-[11px] uppercase">
                  <th className="p-2.5">Staff Member</th>
                  <th className="p-2.5">Department</th>
                  <th className="p-2.5 text-center">Classes</th>
                  <th className="p-2.5 text-center">Subjects</th>
                  <th className="p-2.5 text-right">Attendance</th>
                </tr>
              </thead>
              <tbody>
                {intel!.staffing.workload.slice(0, 15).map((st) => (
                  <tr key={st.staffId} className="border-t border-slate-200 dark:border-slate-800">
                    <td className="p-2.5 font-semibold">{st.fullName}</td>
                    <td className="p-2.5 text-slate-500">{st.department || '—'}</td>
                    <td className="p-2.5 text-center font-mono">{st.assignedClassesCount}</td>
                    <td className="p-2.5 text-center font-mono">{st.assignedSubjectsCount}</td>
                    <td className="p-2.5 text-right font-mono">
                      {st.attendanceRatePct !== null ? `${st.attendanceRatePct}%` : 'Not Recorded'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Module Navigation Grid */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-500" /> Intelligence Sub-Modules ({visibleModules.length})
          </h2>
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
            {(['All', 'Academics', 'Finance', 'Welfare'] as const).map((sc) => (
              <button
                key={sc}
                onClick={() => setScope(sc)}
                className={`px-3 py-1 rounded-lg font-semibold ${scope === sc ? 'bg-purple-600 text-white' : 'text-slate-600 dark:text-slate-400'}`}
              >
                {sc}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleModules.map((mod) => {
            const Icon = mod.icon;
            return (
              <div
                key={mod.id}
                onClick={() => onNavigate(mod.id)}
                className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600/60 transition cursor-pointer space-y-2"
              >
                <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${mod.color} flex items-center justify-center text-white`}>
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold">{mod.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">{mod.description}</p>
              </div>
            );
          })}
        </div>
      </div>

      <V27IntelligenceHubBar />
    </div>
  );
};
