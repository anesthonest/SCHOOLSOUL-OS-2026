import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  ShieldCheck,
  AlertTriangle,
  Sparkles,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { fetchEcosystemBenchmarking, readOfflineCache } from '../../services/v18EcosystemApi';
import { fetchV19IntelligenceBenchmark } from '../../services/v19FrameworkApi';
import { useAuth } from '../../context/AuthContext';

export const EcosystemBenchmarkingPage: React.FC = () => {
  const { schoolProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [offlineNote, setOfflineNote] = useState('');
  const [benchmark, setBenchmark] = useState<any>(null);
  const [countryFilter, setCountryFilter] = useState('ALL');
  const [v19Intel, setV19Intel] = useState<any>(null);

  const loadData = async (nextCountry = countryFilter) => {
    setLoading(true);
    setOfflineNote('');
    try {
      const [res, intelRes] = await Promise.all([
        fetchEcosystemBenchmarking(),
        fetchV19IntelligenceBenchmark(nextCountry).catch(() => null),
      ]);
      setBenchmark(res.benchmark);
      setV19Intel(intelRes);
    } catch {
      const cached = readOfflineCache('benchmark_cohort');
      if (cached) {
        setBenchmark(cached.payload.benchmark);
        setOfflineNote(`Offline cache loaded (${new Date(cached.savedAt).toLocaleString()}).`);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(countryFilter);
  }, [countryFilter]);

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            Privacy-Preserving Ecosystem Peer Benchmarking
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Same-sector anonymized peer comparisons enforcing minimum cohort size k &ge; 3 and explicit coverage disclosure ({schoolProfile?.schoolName || 'Active Institution'}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Continental benchmarking country filter"
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="min-h-[44px] px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">All Countries (Continental Cohort)</option>
            <option value="UG">Uganda (UG)</option>
            <option value="KE">Kenya (KE)</option>
            <option value="TZ">Tanzania (TZ)</option>
            <option value="RW">Rwanda (RW)</option>
            <option value="BI">Burundi (BI)</option>
            <option value="CD">DR Congo (CD)</option>
            <option value="SS">South Sudan (SS)</option>
            <option value="ET">Ethiopia (ET)</option>
            <option value="GH">Ghana (GH)</option>
            <option value="NG">Nigeria (NG)</option>
            <option value="ZA">South Africa (ZA)</option>
            <option value="INTL">International (INTL)</option>
          </select>
          <button
            type="button"
            onClick={() => loadData(countryFilter)}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" /> Refresh Cohort
          </button>
        </div>
      </header>

      {offlineNote && (
        <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
          {offlineNote}
        </div>
      )}

      {loading || !benchmark ? (
        <div className="p-8 text-center text-sm text-slate-500">Computing privacy-checked cohort benchmark...</div>
      ) : (
        <div className="space-y-6">
          {/* Privacy Guard Banner */}
          <div
            className={`p-4 rounded-xl border flex items-start gap-3 text-xs ${
              benchmark.privacySatisfied
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
            }`}
          >
            {benchmark.privacySatisfied ? (
              <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" />
            ) : (
              <Lock className="w-5 h-5 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <p className="font-bold text-sm">
                {benchmark.privacySatisfied ? 'Anonymized Peer Threshold Satisfied' : 'Peer Comparison Suppressed (Privacy Guard Active)'}
              </p>
              <p>{benchmark.privacyMessage}</p>
            </div>
          </div>

          {/* Cohort Coverage Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 tabular-nums">
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <span className="text-xs text-slate-500 block">Operating Sector Cohort</span>
              <strong className="text-lg font-bold text-slate-900 dark:text-white">{benchmark.sector}</strong>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <span className="text-xs text-slate-500 block">Cohort Institutions (Min k={benchmark.minimumPeerThreshold})</span>
              <strong className="text-lg font-bold text-slate-900 dark:text-white">{benchmark.actualPeerCount}</strong>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <span className="text-xs text-slate-500 block">Observed Data Coverage</span>
              <strong className="text-lg font-bold text-blue-600 dark:text-blue-400">{benchmark.coveragePercent}%</strong>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <span className="text-xs text-slate-500 block">Missing / Non-Reporting Peers</span>
              <strong className="text-lg font-bold text-slate-900 dark:text-white">{benchmark.missingInstitutionsCount}</strong>
            </div>
          </div>

          {/* MEASURED OBSERVED METRICS */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Measured & Observed Institutional Metrics</h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200">
                DATA BASIS: MEASURED_OBSERVED
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-4">Metric</th>
                    <th className="py-2 pr-4">Your Institution</th>
                    <th className="py-2 pr-4">Peer Cohort Median</th>
                    <th className="py-2">Anonymized Peer Range</th>
                  </tr>
                </thead>
                <tbody>
                  {benchmark.observedMetrics.map((m: any) => (
                    <tr key={m.metric} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="py-3 pr-4 font-semibold text-slate-900 dark:text-white">{m.metric}</td>
                      <td className="py-3 pr-4 font-bold text-blue-600 dark:text-blue-400">
                        {m.institutionValue !== null ? m.institutionValue : 'No Records'}
                      </td>
                      <td className="py-3 pr-4">
                        {benchmark.privacySatisfied
                          ? m.peerMedianValue !== null
                            ? m.peerMedianValue
                            : 'Insufficient Peer Records'
                          : 'Suppressed (k < 3)'}
                      </td>
                      <td className="py-3 text-slate-500">
                        {benchmark.privacySatisfied && m.peerRangeMin !== null
                          ? `${m.peerRangeMin} — ${m.peerRangeMax}`
                          : 'Suppressed'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* ADVISORY FORECAST METRICS (STRICTLY SEPARATED) */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                Advisory Forecasts (Separated from Measured Statistics)
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200">
                DATA BASIS: ADVISORY_FORECAST
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {benchmark.forecastMetrics.map((fm: any) => (
                <div key={fm.metric} className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">{fm.metric}</p>
                  <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400 tabular-nums">{fm.projectedValue}%</p>
                  <p className="text-[11px] text-slate-500 leading-relaxed">{fm.methodologyNote}</p>
                </div>
              ))}
            </div>
          </section>

          <footer className="p-4 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500 mt-0.5" />
            <span>{benchmark.limitationsDisclosure}</span>
          </footer>

          {v19Intel && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  V19 Continental &amp; Country Cohort Intelligence ({v19Intel.scope?.countryCode} · {v19Intel.scope?.sector})
                </h2>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold">
                  {v19Intel.privacy?.disclosure}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Measured Institution Data</div>
                  <div className="mt-1 font-semibold">Active Learners: {v19Intel.measuredData?.activeLearners}</div>
                  <div>Attendance Rate: {v19Intel.measuredData?.attendanceRatePercent ?? 'No Records'}%</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] font-bold uppercase text-blue-700 dark:text-blue-400">Derived Cohort Statistics</div>
                  <div className="mt-1">
                    {v19Intel.derivedStatisticalIndicators
                      ? `Cohort Institutions: ${v19Intel.derivedStatisticalIndicators.peerCohortCount} — ${v19Intel.derivedStatisticalIndicators.note}`
                      : 'Peer aggregates suppressed (k < 3 privacy threshold).'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] font-bold uppercase text-indigo-700 dark:text-indigo-400">Advisory AI (Human Approval Required)</div>
                  <div className="mt-1">{v19Intel.aiRecommendations?.[0]?.summary}</div>
                </div>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
