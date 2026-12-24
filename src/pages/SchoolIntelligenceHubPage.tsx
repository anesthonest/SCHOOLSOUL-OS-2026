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
  Sliders,
  AlertTriangle,
  Cpu,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { fetchWorkspaceDashboard } from '../services/workspaceApi';
import { fetchV7FinanceDashboard, formatUGX } from '../services/financeApi';
import { fetchAttendanceSummary } from '../services/attendanceApi';
import { v8IntelligenceApi } from '../services/v8IntelligenceApi';
import { isServerOnline } from '../services/api';
import { V27IntelligenceHubBar } from '../components/V27Panels';
import { EDUCATION_SECTOR_PRESETS, getSectorTerminology, resolveInstitutionSector } from '../services/sectorConfig';

interface SchoolIntelligenceHubPageProps {
  onNavigate: (view: string) => void;
}

type HorizonFilter = '1M' | '6M' | '1Y';
type ScopeFilter = 'All' | 'Academics' | 'Finance' | 'Welfare';

export const SchoolIntelligenceHubPage: React.FC<SchoolIntelligenceHubPageProps> = ({
  onNavigate,
}) => {
  const { user, activeRole, schoolProfile } = useAuth();
  const sectorInfo = resolveInstitutionSector(schoolProfile);
  const terms = getSectorTerminology(schoolProfile);
  const sectorShortLabel = EDUCATION_SECTOR_PRESETS[sectorInfo.sector].shortLabel;
  const [horizon, setHorizon] = useState<HorizonFilter>('6M');
  const [scope, setScope] = useState<ScopeFilter>('All');
  const [collectionTargetShift, setCollectionTargetShift] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [serverConnected, setServerConnected] = useState<boolean>(false);

  const [studentsCount, setStudentsCount] = useState<number>(0);
  const [attendanceRate, setAttendanceRate] = useState<number>(0);
  const [totalBilledUGX, setTotalBilledUGX] = useState<number>(0);
  const [totalCollectedUGX, setTotalCollectedUGX] = useState<number>(0);
  const [openRisksCount, setOpenRisksCount] = useState<number>(0);
  const [activeAiFeaturesCount, setActiveAiFeaturesCount] = useState<number>(0);
  const [sipGoalsCount, setSipGoalsCount] = useState<number>(0);

  const loadIntelligenceData = async () => {
    setLoading(true);
    try {
      const [online, ws, fin, att, risks, goals, gov] = await Promise.all([
        isServerOnline().catch(() => false),
        fetchWorkspaceDashboard(user, activeRole).catch(() => null),
        fetchV7FinanceDashboard().catch(() => null),
        fetchAttendanceSummary().catch(() => null),
        v8IntelligenceApi.getRiskDetectionAlerts().catch(() => []),
        v8IntelligenceApi.getStrategicGoals().catch(() => []),
        v8IntelligenceApi.getAiGovernanceSettings().catch(() => []),
      ]);

      setServerConnected(Boolean(online));

      const kpiStudents = ws?.kpis?.find((k) => k.id === 'students')?.value;
      setStudentsCount(Number(kpiStudents ?? 0));

      const attRate = Number(att?.attendanceRate ?? att?.summary?.attendanceRate ?? 0);
      setAttendanceRate(Number.isFinite(attRate) ? Math.round(attRate * 10) / 10 : 0);

      const billed = Number(fin?.summary?.totalBilledUGX ?? fin?.totalBilledUGX ?? 0);
      const collected = Number(fin?.summary?.totalCollectedUGX ?? fin?.totalCollectedUGX ?? 0);
      setTotalBilledUGX(billed);
      setTotalCollectedUGX(collected);

      setOpenRisksCount(risks.filter((r) => r.status !== 'Resolved').length);
      setSipGoalsCount(goals.length);
      setActiveAiFeaturesCount(gov.filter((g) => g.isEnabled).length);
    } catch (err) {
      console.error('Failed to load School Intelligence Hub metrics:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadIntelligenceData();
  }, [user?.id, activeRole]);

  const baseCollectionRate = totalBilledUGX > 0 ? Math.round((totalCollectedUGX / totalBilledUGX) * 1000) / 10 : 0;
  const horizonMultiplier = horizon === '1M' ? 1 : horizon === '6M' ? 2 : 3;

  const simulatedMetrics = useMemo(() => {
    const adjustedRate = Math.min(100, Math.max(0, baseCollectionRate + collectionTargetShift));
    const projectedRevenue = Math.round(((totalBilledUGX * adjustedRate) / 100) * horizonMultiplier);
    const baselineRevenue = totalCollectedUGX * horizonMultiplier;
    const cashflowDelta = projectedRevenue - baselineRevenue;
    return {
      adjustedRate: Math.round(adjustedRate * 10) / 10,
      projectedRevenue,
      cashflowDelta,
    };
  }, [baseCollectionRate, collectionTargetShift, totalBilledUGX, totalCollectedUGX, horizonMultiplier]);

  const v8Modules = [
    {
      id: 'executive-cockpit',
      title: '1. Executive Growth Cockpit',
      description: 'Central decision-support system synthesizing KPIs across enrolment, attendance, pass rates, fee collections, and safeguarding.',
      icon: BarChart3,
      color: 'from-blue-600 to-indigo-600',
      badge: 'Master Cockpit',
      scope: 'All' as ScopeFilter,
    },
    {
      id: 'ai-assistant',
      title: '2. AI Assistant & Report Generator',
      description: 'Natural language operational queries, citation-grounded answers, and editable executive report drafts ready for export.',
      icon: Bot,
      color: 'from-purple-600 to-pink-600',
      badge: serverConnected ? 'Gemini AI' : 'Local Engine',
      scope: 'All' as ScopeFilter,
    },
    {
      id: 'student-intelligence',
      title: '3. Student Success & Risk Radar',
      description: 'Predictive analytics engine for attendance risk, academic decline, welfare concerns, and fee default probability.',
      icon: Users,
      color: 'from-rose-600 to-amber-600',
      badge: 'Early Warning',
      scope: 'Welfare' as ScopeFilter,
    },
    {
      id: 'teacher-intelligence',
      title: '4. Teacher Intelligence & CPD',
      description: 'Workload balancing index, lesson scheme completion, marking timeliness, student outcomes, and peer mentoring.',
      icon: Award,
      color: 'from-emerald-600 to-teal-600',
      badge: 'Staff Load',
      scope: 'Academics' as ScopeFilter,
    },
    {
      id: 'financial-intelligence',
      title: '5. Financial Intelligence & Simulator',
      description: 'Revenue vs expense forecasts, fee balance age analysis, and interactive what-if scenario planners.',
      icon: DollarSign,
      color: 'from-emerald-600 to-blue-600',
      badge: 'Cash Flow',
      scope: 'Finance' as ScopeFilter,
    },
    {
      id: 'performance-analytics',
      title: '6. Performance & Resource Intelligence',
      description: 'Cross-analysis matrices across terms, classes, departments, ICT lab utilization, and school transport occupancy.',
      icon: Layers,
      color: 'from-indigo-600 to-purple-600',
      badge: 'Cross Matrix',
      scope: 'Academics' as ScopeFilter,
    },
    {
      id: 'improvement-tracker',
      title: '7. School Improvement Plan (SIP)',
      description: 'Strategic 5-year goals, annual objectives, department action items, staff ownership, and evidence uploads.',
      icon: CheckSquare,
      color: 'from-blue-600 to-cyan-600',
      badge: 'Goals & KPIs',
      scope: 'Academics' as ScopeFilter,
    },
    {
      id: 'board-reporting',
      title: '8. Board & Executive Reporting',
      description: 'One-click executive board packs, PTA briefs, and Ministry inspection compliance reports with PDF / Excel exports.',
      icon: Building2,
      color: 'from-purple-600 to-indigo-600',
      badge: 'Board Packs',
      scope: 'Finance' as ScopeFilter,
    },
    {
      id: 'knowledge-centre',
      title: '9. Knowledge Centre & Policy Search',
      description: 'Institutional repository of safeguarding policies, SOPs, circulars, meeting minutes, and staff handbooks.',
      icon: BookOpen,
      color: 'from-teal-600 to-emerald-600',
      badge: 'Repository',
      scope: 'Welfare' as ScopeFilter,
    },
    {
      id: 'ai-governance',
      title: '10. Security & AI Governance Controls',
      description: 'AI feature toggles, human-in-the-loop safeguards, confidence thresholds, and prompt audit logs.',
      icon: Lock,
      color: 'from-slate-700 to-slate-900',
      badge: 'Audit & Safety',
      scope: 'Welfare' as ScopeFilter,
    },
  ];

  const visibleModules = useMemo(() => {
    if (scope === 'All') return v8Modules;
    return v8Modules.filter((m) => m.scope === scope || m.scope === 'All');
  }, [scope, serverConnected]);

  return (
    <div className="space-y-6 text-slate-900 dark:text-slate-100 pb-12">
      {/* Header Banner */}
      <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-blue-600 dark:text-blue-400 font-semibold">
            <Sparkles className="w-4 h-4" />
            <span>Intelligence Core &middot; {sectorShortLabel}</span>
            <span className="text-slate-400">&middot;</span>
            <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium">
              <Cpu className="w-3.5 h-3.5 text-purple-500" />
              {serverConnected
                ? 'Gemini Proxy Ready + Deterministic Engine'
                : 'Local Deterministic Intelligence Engine'}
            </span>
          </div>
          <span className="font-mono text-slate-500 dark:text-slate-400">
            {schoolProfile?.schoolName || 'VINEXSAH TECHNOLOGIES'} &middot; SchoolSoul V10.0
          </span>
        </div>

        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            {terms.institutionNoun} Intelligence, Growth Cockpit &amp; AI Assistant
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl leading-relaxed">
            Real operational telemetry synthesized into live predictive risk alerts, interactive cash-flow projections, and executive board briefs.
          </p>
        </div>

        <div className="pt-1 flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => onNavigate('executive-cockpit')}
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs transition flex items-center gap-2 cursor-pointer"
          >
            Launch Executive Growth Cockpit <ArrowRight className="w-4 h-4" />
          </button>
          <button
            onClick={() => onNavigate('ai-assistant')}
            className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs transition flex items-center gap-2 cursor-pointer"
          >
            Open AI School Assistant <Bot className="w-4 h-4" />
          </button>
          <button
            onClick={loadIntelligenceData}
            disabled={loading}
            className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs transition flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Telemetry
          </button>
        </div>
      </div>

      {/* Executive Cockpit Telemetry & Filters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
            Tracked Enrolment
          </span>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 font-mono tabular-nums">
            {studentsCount}
          </p>
          <p className="text-[11px] text-blue-600 dark:text-blue-400 mt-1 font-semibold">
            Active {terms.learnerSingular.toLowerCase()} passports
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
            Retention &amp; Attendance Rate
          </span>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 font-mono tabular-nums">
            {attendanceRate}%
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Live register summary
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
            Fee Collection Progress
          </span>
          <p className="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1 font-mono tabular-nums">
            {baseCollectionRate}%
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate font-mono tabular-nums">
            {formatUGX(totalCollectedUGX)} collected
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
            Risk Alerts &amp; Governance
          </span>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1 font-mono tabular-nums flex items-center gap-2">
            {openRisksCount}
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {activeAiFeaturesCount} AI policies &middot; {sipGoalsCount} SIP goals
          </p>
        </div>
      </div>

      {/* Interactive Financial What-If Simulator & Scope Controls */}
      <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-purple-500" /> Executive Horizon &amp; Cash-Flow What-If Simulator
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Adjust fee collection sensitivity over the selected forecast horizon using live billed fee totals ({formatUGX(totalBilledUGX)} per term).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
              {(['1M', '6M', '1Y'] as const).map((h) => (
                <button
                  key={h}
                  onClick={() => setHorizon(h)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    horizon === h
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {h}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
              {(['All', 'Academics', 'Finance', 'Welfare'] as const).map((sc) => (
                <button
                  key={sc}
                  onClick={() => setScope(sc)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    scope === sc
                      ? 'bg-purple-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {sc}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-slate-700 dark:text-slate-300">Collection Sensitivity Shift:</span>
              <span className="font-mono text-blue-600 dark:text-blue-400">
                {collectionTargetShift >= 0 ? `+${collectionTargetShift}%` : `${collectionTargetShift}%`}
              </span>
            </div>
            <input
              type="range"
              min={-25}
              max={25}
              step={1}
              value={collectionTargetShift}
              onChange={(e) => setCollectionTargetShift(Number(e.target.value))}
              aria-label="Fee Collection Sensitivity Slider"
              className="w-full accent-blue-600 cursor-pointer"
            />
          </div>

          <div className="text-xs space-y-1 lg:border-l lg:border-slate-200 dark:lg:border-slate-800 lg:pl-4">
            <span className="text-slate-500 dark:text-slate-400 block">
              Projected {horizon} Revenue ({simulatedMetrics.adjustedRate}% target):
            </span>
            <span className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
              {formatUGX(simulatedMetrics.projectedRevenue)}
            </span>
          </div>

          <div className="text-xs space-y-1 lg:border-l lg:border-slate-200 dark:lg:border-slate-800 lg:pl-4">
            <span className="text-slate-500 dark:text-slate-400 block">
              Simulated Variance vs Baseline:
            </span>
            <span
              className={`text-lg font-bold tabular-nums ${
                simulatedMetrics.cashflowDelta >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {simulatedMetrics.cashflowDelta >= 0 ? '+' : ''}
              {formatUGX(simulatedMetrics.cashflowDelta)}
            </span>
          </div>
        </div>
      </div>

      {/* Module Navigation Grid */}
      <div className="space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Layers className="w-4 h-4 text-blue-500" /> Vision 8 Intelligence Sub-System Modules ({visibleModules.length})
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleModules.map((mod) => {
            const Icon = mod.icon;
            return (
              <div
                key={mod.id}
                onClick={() => onNavigate(mod.id)}
                className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600/60 transition cursor-pointer space-y-3 group"
              >
                <div className="flex items-center justify-between">
                  <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${mod.color} flex items-center justify-center text-white shadow-md`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800">
                    {mod.badge}
                  </span>
                </div>

                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-300 transition">
                    {mod.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-3">
                    {mod.description}
                  </p>
                </div>

                <div className="pt-2 flex items-center justify-end text-xs font-bold text-blue-600 dark:text-blue-400 group-hover:underline">
                  Explore Module <ArrowRight className="w-3.5 h-3.5 ml-1" />
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <V27IntelligenceHubBar />
    </div>
  );
};

