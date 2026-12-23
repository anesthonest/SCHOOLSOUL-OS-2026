import React, { useEffect, useState } from 'react';
import { API_BASE, getAuthHeaders } from '../services/api';

export const V26GradingScaleBar: React.FC = () => {
  const [scales, setScales] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [status, setStatus] = useState<string>('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [gsRes, rpRes] = await Promise.all([
          fetch(`${API_BASE}/v26/academic/grading-scales`, { headers: getAuthHeaders() }),
          fetch(`${API_BASE}/v26/reports/summary`, { headers: getAuthHeaders() }),
        ]);
        if (active && gsRes.ok) {
          const d = await gsRes.json();
          setScales(d.scales || []);
        }
        if (active && rpRes.ok) {
          const d = await rpRes.json();
          setSummary(d.summary || null);
        }
      } catch {
        if (active) setStatus('Academic operations summary unavailable.');
      }
    })();
    return () => { active = false; };
  }, []);

  return (
    <div className="rounded-2xl border border-amber-500/20 bg-slate-900/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-4 text-xs">
        <span className="font-bold text-amber-400">Grading &amp; Exams Summary</span>
        <span className="text-slate-300">Scales: <strong>{scales.length}</strong></span>
        {summary && (
          <>
            <span className="text-slate-300">Mark Sheets: <strong>{summary.markSheetsCount}</strong></span>
            <span className="text-slate-300">Report Cards: <strong>{summary.reportCardsCount}</strong></span>
            <span className="text-slate-300">Learners: <strong>{summary.studentsCount}</strong></span>
          </>
        )}
        {status && <span className="text-amber-300">{status}</span>}
      </div>
      <a
        href={`${API_BASE}/v26/reports/export/mark-sheets`}
        target="_blank"
        rel="noreferrer"
        className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-semibold transition-all"
      >
        Export Mark Sheets CSV
      </a>
    </div>
  );
};

export const V26AccountingStatementsBar: React.FC = () => {
  const [scope, setScope] = useState<'SCHOOL_FEES' | 'PLATFORM_SUBSCRIPTION'>('SCHOOL_FEES');
  const [statements, setStatements] = useState<any>(null);
  const [periods, setPeriods] = useState<any[]>([]);
  const [recons, setRecons] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async (nextScope: 'SCHOOL_FEES' | 'PLATFORM_SUBSCRIPTION') => {
    setLoading(true);
    try {
      const [stRes, pRes, rRes] = await Promise.all([
        fetch(`${API_BASE}/v26/finance/statements?ledgerScope=${nextScope}`, { headers: getAuthHeaders() }),
        fetch(`${API_BASE}/v26/finance/periods`, { headers: getAuthHeaders() }),
        fetch(`${API_BASE}/v26/finance/reconciliations`, { headers: getAuthHeaders() }),
      ]);
      if (stRes.ok) setStatements((await stRes.json()).statements || null);
      if (pRes.ok) setPeriods((await pRes.json()).periods || []);
      if (rRes.ok) setRecons((await rRes.json()).reconciliations || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(scope); }, [scope]);

  return (
    <div className="rounded-2xl border border-amber-500/20 bg-slate-900/70 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-amber-400">Double-Entry Statements</span>
          <select
            value={scope}
            onChange={(e) => setScope(e.target.value as 'SCHOOL_FEES' | 'PLATFORM_SUBSCRIPTION')}
            className="bg-slate-800 border border-slate-700 text-xs text-slate-200 rounded-lg px-2 py-1"
          >
            <option value="SCHOOL_FEES">School Fees Ledger</option>
            <option value="PLATFORM_SUBSCRIPTION">Platform Subscription Ledger</option>
          </select>
        </div>
        <div className="text-[11px] text-slate-400">
          Periods: <strong className="text-slate-200">{periods.length}</strong> | Reconciliations: <strong className="text-slate-200">{recons.length}</strong>
        </div>
      </div>
      {loading ? (
        <div className="text-xs text-slate-400">Loading ledger statements...</div>
      ) : statements ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl bg-slate-800/70 p-2.5">
            <div className="text-slate-400">Trial Balance</div>
            <div className={`font-bold mt-0.5 ${statements.balanced ? 'text-emerald-400' : 'text-rose-400'}`}>
              {statements.balanced ? 'BALANCED' : `VAR ${statements.variance}`}
            </div>
            <div className="text-[10px] text-slate-400">Dr {statements.totalDebits} / Cr {statements.totalCredits}</div>
          </div>
          <div className="rounded-xl bg-slate-800/70 p-2.5">
            <div className="text-slate-400">Income &amp; Expenditure</div>
            <div className="font-bold text-white mt-0.5">{statements.incomeAndExpenditure?.surplusOrDeficit ?? 0}</div>
            <div className="text-[10px] text-slate-400">Inc {statements.incomeAndExpenditure?.totalIncome ?? 0}</div>
          </div>
          <div className="rounded-xl bg-slate-800/70 p-2.5">
            <div className="text-slate-400">Balance Sheet Assets</div>
            <div className="font-bold text-white mt-0.5">{statements.balanceSheet?.totalAssets ?? 0}</div>
            <div className="text-[10px] text-slate-400">Eq {statements.balanceSheet?.totalEquityAndFunds ?? 0}</div>
          </div>
          <div className="rounded-xl bg-slate-800/70 p-2.5">
            <div className="text-slate-400">Net Cash Flow</div>
            <div className="font-bold text-cyan-300 mt-0.5">{statements.cashFlow?.netCashFlow ?? 0}</div>
            <div className="text-[10px] text-slate-400">Basis: {statements.accountingBasis}</div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export const V26TimetableVersionBar: React.FC = () => {
  const [versions, setVersions] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = async () => {
    try {
      const r = await fetch(`${API_BASE}/v26/timetable/versions`, { headers: getAuthHeaders() });
      if (r.ok) setVersions((await r.json()).versions || []);
    } catch { /* silent */ }
  };

  useEffect(() => { load(); }, []);

  const publishVersion = async () => {
    setBusy(true);
    setMsg('');
    try {
      const r = await fetch(`${API_BASE}/v26/timetable/versions/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ versionLabel: `TT-${new Date().toISOString().slice(0, 10)}` }),
      });
      const d = await r.json();
      setMsg(r.ok ? `Published ${d.version?.versionLabel || 'snapshot'}.` : (d.error || 'Could not publish timetable.'));
      if (r.ok) await load();
    } catch (e: any) {
      setMsg(e?.message || 'Publish failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-amber-500/20 bg-slate-900/70 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="flex flex-wrap items-center gap-3 text-slate-300">
        <span className="font-bold text-amber-400">Published Versions:</span>
        <span>{versions.length} snapshot(s)</span>
        {versions[0] && <span className="text-emerald-400">Latest: {versions[0].versionLabel || versions[0].version_label}</span>}
        {msg && <span className="text-amber-300">{msg}</span>}
      </div>
      <button
        disabled={busy}
        onClick={publishVersion}
        className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 font-semibold transition-all disabled:opacity-50"
      >
        {busy ? 'Publishing...' : 'Publish Snapshot'}
      </button>
    </div>
  );
};
