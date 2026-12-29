import React, { useEffect, useState } from 'react';
import {
  DollarSign,
  AlertTriangle,
  Sliders,
  Download,
  RefreshCw,
  Scale,
  Layers,
  TrendingUp,
} from 'lucide-react';
import {
  fetchLiveFinancialIntelligence,
  downloadIntelligenceCsv,
  type LiveFinancialIntelligence,
} from '../services/liveAnalyticsApi';
import { formatUGX } from '../services/financeApi';
import { V27FinanceAnomalyPanel } from '../components/V27Panels';

export const FinancialIntelligencePage: React.FC = () => {
  const [data, setData] = useState<LiveFinancialIntelligence | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  // User-defined scenario assumptions (explicitly separated from actuals)
  const [feeIncrease, setFeeIncrease] = useState<number>(0);
  const [bursaryExpand, setBursaryExpand] = useState<number>(0);
  const [staffPayAdjust, setStaffPayAdjust] = useState<number>(0);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchLiveFinancialIntelligence();
      setData(payload);
    } catch (err: any) {
      setError(err?.message || 'Unable to load live financial intelligence.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const fees = data?.ledgers?.SCHOOL_FEES;
  const market = data?.ledgers?.SCHOOL_MARKET;
  const saas = data?.ledgers?.SAAS_SUBSCRIPTION;
  const forecast = data?.forecast;

  // Scenario planner uses REAL recorded base only — never fabricates 620M / 480M!
  const baseRevenue = Number(fees?.totalBilledUGX || 0);
  const baseExpense = Number(data?.expenditure?.totalRecordedUGX || 0);
  const canSimulate = baseRevenue > 0 || baseExpense > 0;
  const simulatedRevenue =
    baseRevenue * (1 + feeIncrease / 100) - baseRevenue * (bursaryExpand / 100) * 0.1;
  const simulatedExpense = baseExpense * (1 + staffPayAdjust / 100);
  const simulatedSurplus = simulatedRevenue - simulatedExpense;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6 text-slate-100">
      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-slate-900/90 border border-slate-800 p-6 rounded-2xl shadow-xl">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-full font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1.5">
              <DollarSign className="w-3.5 h-3.5" /> Live Financial Intelligence
            </span>
            {data && (
              <span className="text-slate-400 font-mono">
                {data.schoolName} &middot; {data.currency}
              </span>
            )}
          </div>
          <h1 className="text-2xl font-black tracking-tight text-white">
            Historical Financial Analytics &amp; Forecasting
          </h1>
          <p className="text-xs text-slate-400 max-w-2xl">
            Computed directly from settled institutional transactions. Strictly separates School Fees, School Market, and SaaS Subscription ledgers — zero fabricated defaults.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={loadData}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold flex items-center gap-2"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            onClick={async () => {
              try {
                await downloadIntelligenceCsv('financial');
                setExportMsg('Financial intelligence CSV exported.');
                setTimeout(() => setExportMsg(null), 3500);
              } catch (err: any) {
                setError(err?.message || 'CSV export failed.');
              }
            }}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-800 text-rose-200 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" /> {error}
        </div>
      )}
      {exportMsg && (
        <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-800 text-emerald-200 text-xs font-semibold">
          {exportMsg}
        </div>
      )}

      {/* Provenance Exclusion Transparency */}
      {data && (data.provenance.accounts.excludedFromRealMetrics > 0 || data.provenance.payments.excludedFromRealMetrics > 0) && (
        <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-800/60 text-amber-200 text-xs">
          Excluded from institutional metrics: {data.provenance.accounts.excludedFromRealMetrics} synthetic/test fee account(s) and {data.provenance.payments.excludedFromRealMetrics} synthetic/test payment record(s).
        </div>
      )}

      {/* 3-Ledger Separation Strip */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
          <span className="text-[11px] font-bold uppercase text-emerald-400">ACTUAL · School Fees</span>
          <div className="text-xl font-black font-mono tabular-nums text-white">
            {fees ? formatUGX(fees.totalCollectedUGX) : 'Not Recorded'}
          </div>
          <p className="text-[11px] text-slate-400">
            Billed: {fees ? formatUGX(fees.totalBilledUGX) : '—'} &middot; Rate:{' '}
            {fees?.collectionRatePct !== null && fees?.collectionRatePct !== undefined
              ? `${fees.collectionRatePct}%`
              : 'Not Recorded'}
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
          <span className="text-[11px] font-bold uppercase text-amber-400">CALCULATED · Outstanding</span>
          <div className="text-xl font-black font-mono tabular-nums text-amber-400">
            {fees ? formatUGX(fees.totalOutstandingUGX) : 'Not Recorded'}
          </div>
          <p className="text-[11px] text-slate-400">{fees?.accountsCount ?? 0} fee accounts tracked</p>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
          <span className="text-[11px] font-bold uppercase text-blue-400">SEPARATE · School Market</span>
          <div className="text-xl font-black font-mono tabular-nums text-blue-300">
            {market ? formatUGX(market.settledTotalUGX) : 'Not Recorded'}
          </div>
          <p className="text-[11px] text-slate-400">{market?.ordersCount ?? 0} orders (excluded from fees)</p>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
          <span className="text-[11px] font-bold uppercase text-purple-400">SEPARATE · SaaS Ledger</span>
          <div className="text-xl font-black font-mono tabular-nums text-purple-300">
            {saas ? formatUGX(saas.settledTotalUGX) : 'Not Recorded'}
          </div>
          <p className="text-[11px] text-slate-400">{saas?.txCount ?? 0} platform subscription tx</p>
        </div>
      </div>

      {/* Main Analytics Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Forecast, Monthly Trends, Ageing, Class Breakdown */}
        <div className="lg:col-span-2 space-y-6">
          {/* Historical Forecast Card */}
          <div className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" /> FORECAST · Historical Revenue Projection
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold border border-slate-700 bg-slate-950 text-slate-300">
                {forecast?.status === 'AVAILABLE' ? `Confidence: ${forecast.confidence}` : 'INSUFFICIENT DATA'}
              </span>
            </div>

            {forecast?.status === 'AVAILABLE' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
                    <span className="text-[11px] text-slate-400 block">Projected Monthly Income (Estimate)</span>
                    <span className="text-lg font-black text-emerald-400 font-mono">
                      {formatUGX(Number(forecast.projectedMonthlyIncomeUGX || 0))}
                    </span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
                    <span className="text-[11px] text-slate-400 block">Projected Monthly Expenditure</span>
                    <span className="text-lg font-black text-rose-400 font-mono">
                      {forecast.projectedMonthlyExpenditureUGX !== null
                        ? formatUGX(forecast.projectedMonthlyExpenditureUGX)
                        : 'Not Recorded'}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-400">Method: {forecast.method}</p>
                <ul className="list-disc pl-5 text-[11px] text-slate-400 space-y-0.5">
                  {forecast.assumptions.map((a, i) => <li key={i}>{a}</li>)}
                </ul>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-950 border border-amber-800/50 text-xs text-amber-200 space-y-1">
                <p className="font-bold">INSUFFICIENT DATA — Forecast Withheld</p>
                <p className="text-amber-200/80">
                  {forecast?.reason || 'At least 2 distinct months of settled SCHOOL_FEES transactions are required to produce a forecast.'}
                </p>
              </div>
            )}
          </div>

          {/* Monthly Historical Income vs Expenditure */}
          <div className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-400" /> ACTUAL · Monthly Income vs Expenditure
              </h2>
              {data?.periodComparison?.incomeDeltaPct !== null && data?.periodComparison?.incomeDeltaPct !== undefined && (
                <span className="font-mono text-emerald-400 font-bold">
                  MoM Income: {data.periodComparison.incomeDeltaPct >= 0 ? '+' : ''}
                  {data.periodComparison.incomeDeltaPct}%
                </span>
              )}
            </div>
            {(data?.monthlySeries?.length || 0) === 0 ? (
              <p className="text-slate-400 py-3">No settled monthly income or expenditure transactions recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border border-slate-800">
                  <thead>
                    <tr className="bg-slate-950 text-[11px] uppercase text-slate-400">
                      <th className="p-2.5">Month</th>
                      <th className="p-2.5 text-right">Fee Income</th>
                      <th className="p-2.5 text-right">Expenditure</th>
                      <th className="p-2.5 text-right">Tx Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data!.monthlySeries.map((m) => (
                      <tr key={m.month} className="border-t border-slate-800 font-mono">
                        <td className="p-2.5 text-white font-bold">{m.month}</td>
                        <td className="p-2.5 text-right text-emerald-400">{formatUGX(m.incomeUGX)}</td>
                        <td className="p-2.5 text-right text-rose-400">{formatUGX(m.expenditureUGX)}</td>
                        <td className="p-2.5 text-right text-slate-300">{m.txCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Student Fee Ageing + Budget & Reconciliation */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
              <h3 className="font-bold text-white uppercase tracking-wider text-[11px]">CALCULATED · Fee Ageing Buckets</h3>
              <div className="space-y-2">
                {(['0-30', '31-60', '61-90', '90+'] as const).map((bucket) => {
                  const row = data?.feeAgeing?.[bucket] || { count: 0, amount: 0 };
                  return (
                    <div key={bucket} className="flex items-center justify-between p-2 rounded-lg bg-slate-950 border border-slate-800">
                      <span className="text-slate-300 font-semibold">{bucket} days ({row.count})</span>
                      <span className="font-mono font-bold text-amber-400">{formatUGX(row.amount)}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
              <h3 className="font-bold text-white uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 text-emerald-400" /> Budget vs Actual &amp; Reconciliations
              </h3>
              <div className="space-y-2">
                <div className="flex justify-between p-2 rounded-lg bg-slate-950 border border-slate-800">
                  <span className="text-slate-400">Budget Allocated</span>
                  <span className="font-mono font-bold">
                    {data?.expenditure?.budgetAllocatedUGX !== null && data?.expenditure?.budgetAllocatedUGX !== undefined
                      ? formatUGX(data.expenditure.budgetAllocatedUGX)
                      : 'Not Recorded'}
                  </span>
                </div>
                <div className="flex justify-between p-2 rounded-lg bg-slate-950 border border-slate-800">
                  <span className="text-slate-400">Recorded Expenditure</span>
                  <span className="font-mono font-bold text-rose-400">
                    {data?.expenditure?.totalRecordedUGX !== null && data?.expenditure?.totalRecordedUGX !== undefined
                      ? formatUGX(data.expenditure.totalRecordedUGX)
                      : 'Not Recorded'}
                  </span>
                </div>
                <div className="flex justify-between p-2 rounded-lg bg-slate-950 border border-slate-800">
                  <span className="text-slate-400">Reconciliations / Open Diff</span>
                  <span className="font-mono font-bold text-blue-300">
                    {data?.reconciliationSummary?.totalCount ?? 0} ({data?.reconciliationSummary?.openDiscrepanciesCount ?? 0} open)
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Class / Programme Financial Breakdown */}
          {(data?.byClassOrProgramme?.length || 0) > 0 && (
            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-3 text-xs">
              <h2 className="text-sm font-bold text-white">Class / Programme Fee Breakdown</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left border border-slate-800">
                  <thead>
                    <tr className="bg-slate-950 text-[11px] uppercase text-slate-400">
                      <th className="p-2.5">Class / Programme</th>
                      <th className="p-2.5 text-center">Accounts</th>
                      <th className="p-2.5 text-right">Billed</th>
                      <th className="p-2.5 text-right">Paid</th>
                      <th className="p-2.5 text-right">Outstanding</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data!.byClassOrProgramme.map((row) => (
                      <tr key={row.label} className="border-t border-slate-800">
                        <td className="p-2.5 font-semibold text-white">{row.label}</td>
                        <td className="p-2.5 text-center font-mono">{row.studentCount}</td>
                        <td className="p-2.5 text-right font-mono">{formatUGX(row.billed)}</td>
                        <td className="p-2.5 text-right font-mono text-emerald-400">{formatUGX(row.paid)}</td>
                        <td className="p-2.5 text-right font-mono text-amber-400">{formatUGX(row.outstanding)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Scenario Assumption Model (Clearly Labeled!) */}
        <div className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-5 shadow-xl self-start">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-purple-400" />
            <h2 className="text-sm font-bold text-white">ASSUMPTION · Scenario Planner</h2>
          </div>
          <p className="text-xs text-slate-400">
            User-defined sensitivity adjustments applied strictly to your institution&apos;s actual billed fee accounts ({formatUGX(baseRevenue)}) and recorded expenses ({formatUGX(baseExpense)}).
          </p>

          {!canSimulate ? (
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400">
              INSUFFICIENT DATA — Record fee invoices or expenditure entries before running scenario modelling.
            </div>
          ) : (
            <>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-bold">
                    <span className="text-slate-300">Tuition Fee Adjustment</span>
                    <span className="font-mono text-emerald-400">{feeIncrease > 0 ? `+${feeIncrease}%` : `${feeIncrease}%`}</span>
                  </div>
                  <input type="range" min="-10" max="20" step="1" value={feeIncrease} onChange={(e) => setFeeIncrease(Number(e.target.value))} className="w-full accent-emerald-500 cursor-pointer" />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-bold">
                    <span className="text-slate-300">Bursary Expansion</span>
                    <span className="font-mono text-purple-400">+{bursaryExpand}%</span>
                  </div>
                  <input type="range" min="0" max="30" step="5" value={bursaryExpand} onChange={(e) => setBursaryExpand(Number(e.target.value))} className="w-full accent-purple-500 cursor-pointer" />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-bold">
                    <span className="text-slate-300">Expenditure Adjustment</span>
                    <span className="font-mono text-rose-400">+{staffPayAdjust}%</span>
                  </div>
                  <input type="range" min="0" max="15" step="1" value={staffPayAdjust} onChange={(e) => setStaffPayAdjust(Number(e.target.value))} className="w-full accent-rose-500 cursor-pointer" />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-purple-800/60 space-y-2 text-xs">
                <span className="text-[11px] font-bold text-purple-300 uppercase tracking-wider block">
                  Estimated Scenario Outcome (Not Actual)
                </span>
                <div className="flex justify-between">
                  <span className="text-slate-400">Estimated Billed Revenue:</span>
                  <span className="font-mono font-bold text-white">{formatUGX(Math.round(simulatedRevenue))}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Estimated Expenditure:</span>
                  <span className="font-mono font-bold text-rose-300">{formatUGX(Math.round(simulatedExpense))}</span>
                </div>
                <div className="pt-2 border-t border-slate-800 flex justify-between font-bold">
                  <span className="text-slate-200">Estimated Net Position:</span>
                  <span className={`font-mono text-sm ${simulatedSurplus >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {formatUGX(Math.round(simulatedSurplus))}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <V27FinanceAnomalyPanel />
    </div>
  );
};
