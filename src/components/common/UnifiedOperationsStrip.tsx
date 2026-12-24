import React, { useEffect, useState } from 'react';
import { Search, ShieldCheck, AlertCircle, RefreshCw, Sparkles, ChevronRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface ApprovalPreview {
  id: string;
  domain: string;
  title: string;
  status: string;
  targetRoute: string;
}

interface CoreSummary {
  version: string;
  sector: 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION';
  roleScope: string;
  counts?: {
    students: number;
    staff: number;
    timetableConflicts: number;
    attendanceRatePct: number | null;
  };
  personalSummary?: {
    linkedLearnersCount: number;
    attendanceSessionsCount: number;
    attendanceRatePct: number | null;
    communityGroupsCount: number;
    publishedMarketListingsCount: number;
  };
  approvalQueueCount: number;
  approvalQueuePreview: ApprovalPreview[];
  financeReconciliation?: {
    institutionalFees: { verifiedTotalUGX: number; pendingCount: number };
    schoolMarket: { verifiedTotalUGX: number; pendingVerificationCount: number };
    platformSubscriptions: { activeOrPaidCount: number; pendingCount: number };
  } | null;
}

interface SearchHit {
  id: string;
  label: string;
  subtitle: string;
  route: string;
}

interface UnifiedOperationsStripProps {
  onNavigate: (view: string) => void;
}

function getAuthHeaders(): Record<string, string> {
  const token =
    typeof window !== 'undefined'
      ? localStorage.getItem('schoolsoul_token') || sessionStorage.getItem('schoolsoul_token') || ''
      : '';
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export const UnifiedOperationsStrip: React.FC<UnifiedOperationsStripProps> = ({ onNavigate }) => {
  const { user, activeRole, schoolProfile } = useAuth();
  const [summary, setSummary] = useState<CoreSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState<string>('');
  const [searching, setSearching] = useState<boolean>(false);
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);

  const loadSummary = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/core/operations-summary', { headers: getAuthHeaders() });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Could not load unified operations summary.');
        setSummary(null);
      } else {
        setSummary(data);
      }
    } catch {
      setError('Offline or unreachable — showing saved workspace only.');
      setSummary(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    loadSummary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, activeRole, schoolProfile?.id]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (q.length < 2) {
      setSearchHits([]);
      setSearchOpen(false);
      return;
    }
    setSearching(true);
    try {
      const res = await fetch(`/api/core/search?q=${encodeURIComponent(q)}&limit=4`, {
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (res.ok && data?.success && data?.results) {
        const flat: SearchHit[] = [
          ...(data.results.students || []),
          ...(data.results.staff || []),
          ...(data.results.subjects || []),
          ...(data.results.marketListings || []),
          ...(data.results.communityGroups || []),
        ].slice(0, 8);
        setSearchHits(flat);
        setSearchOpen(true);
      } else {
        setSearchHits([]);
        setSearchOpen(true);
      }
    } catch {
      setSearchHits([]);
      setSearchOpen(true);
    } finally {
      setSearching(false);
    }
  };

  return (
    <section
      id="dashboard-v303-unified-core-strip"
      aria-label="Unified Operations Command Strip"
      className="p-4 sm:p-5 rounded-2xl bg-[#0b1429] text-white border border-amber-500/30 shadow-sm space-y-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-amber-400" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-white truncate">Unified Operations Overview</h3>
              {summary?.sector && (
                <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-300">
                  {summary.sector.replace('_', ' ')}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-300">
              {loading
                ? 'Loading authorized institutional snapshot...'
                : error
                  ? error
                  : summary?.counts
                    ? `${summary.counts.students} learners · ${summary.counts.staff} staff · ${summary.approvalQueueCount} pending approval(s) · ${summary.counts.timetableConflicts} timetable conflict(s)`
                    : summary?.personalSummary
                      ? `${summary.personalSummary.linkedLearnersCount} linked learner(s) · ${summary.personalSummary.communityGroupsCount} community group(s) · ${summary.personalSummary.publishedMarketListingsCount} market listing(s)`
                      : 'Ready'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSearch} className="flex items-center gap-2 w-full lg:w-auto lg:min-w-[300px]">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-amber-300/80 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search people, subjects, market..."
              aria-label="Unified scoped search"
              className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#070e1d] border border-slate-700 focus:border-amber-400 focus:outline-none text-xs text-white placeholder:text-slate-400"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#070e1d] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            {searching ? '...' : 'Search'}
          </button>
          <button
            type="button"
            onClick={loadSummary}
            title="Refresh snapshot"
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </form>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-xs text-amber-200 bg-amber-950/40 border border-amber-500/30 rounded-lg px-3 py-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
          <span>{error}</span>
        </div>
      )}

      {searchOpen && (
        <div className="rounded-xl bg-[#070e1d] border border-slate-700 p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-slate-300">
            <span>Scoped Search Results ({searchHits.length})</span>
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              className="text-amber-300 hover:text-amber-200 cursor-pointer"
            >
              Close
            </button>
          </div>
          {searchHits.length === 0 ? (
            <p className="text-xs text-slate-400">No authorized records matched "{query}".</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {searchHits.map((hit) => (
                <button
                  key={`${hit.route}-${hit.id}`}
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    onNavigate(hit.route);
                  }}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0b1429] hover:border-amber-400/60 border border-slate-700/80 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">{hit.label}</div>
                    <div className="text-[11px] text-slate-400 truncate">{hit.subtitle}</div>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {summary && (summary.approvalQueuePreview?.length > 0 || summary.financeReconciliation) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
          {summary.approvalQueuePreview?.length > 0 && (
            <div className="rounded-xl bg-[#070e1d] border border-slate-800 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-300">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Pending Approval Queue ({summary.approvalQueueCount})</span>
              </div>
              <div className="space-y-1.5">
                {summary.approvalQueuePreview.slice(0, 3).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.targetRoute)}
                    className="w-full flex items-center justify-between gap-2 text-xs text-slate-200 hover:text-amber-200 py-1 text-left cursor-pointer border-b border-slate-800/80 last:border-0"
                  >
                    <span className="truncate">{item.title}</span>
                    <span className="text-[10px] font-mono text-amber-300 shrink-0">{item.status}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {summary.financeReconciliation && (
            <div className="rounded-xl bg-[#070e1d] border border-slate-800 p-3 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-300">
                Separated Financial Domains (Verified vs Pending)
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <div className="rounded-lg bg-[#0b1429] border border-slate-800 p-2">
                  <div className="text-slate-400">School Fees</div>
                  <div className="font-bold text-white mt-0.5">
                    {summary.financeReconciliation.institutionalFees.verifiedTotalUGX.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-amber-300">
                    {summary.financeReconciliation.institutionalFees.pendingCount} pending
                  </div>
                </div>
                <div className="rounded-lg bg-[#0b1429] border border-slate-800 p-2">
                  <div className="text-slate-400">Market</div>
                  <div className="font-bold text-white mt-0.5">
                    {summary.financeReconciliation.schoolMarket.verifiedTotalUGX.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-amber-300">
                    {summary.financeReconciliation.schoolMarket.pendingVerificationCount} pending
                  </div>
                </div>
                <div className="rounded-lg bg-[#0b1429] border border-slate-800 p-2">
                  <div className="text-slate-400">Subscriptions</div>
                  <div className="font-bold text-white mt-0.5">
                    {summary.financeReconciliation.platformSubscriptions.activeOrPaidCount} active
                  </div>
                  <div className="text-[10px] text-amber-300">
                    {summary.financeReconciliation.platformSubscriptions.pendingCount} pending
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
