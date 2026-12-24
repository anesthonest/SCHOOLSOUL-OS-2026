import React, { useEffect, useState } from 'react';
import { API_BASE, getAuthHeaders } from '../services/api';

export const V27IntelligenceHubBar: React.FC = () => {
  const [status, setStatus] = useState<any>(null);
  const [tt, setTt] = useState<any>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [stRes, ttRes] = await Promise.all([
          fetch(`${API_BASE}/v27/status`, { headers: getAuthHeaders() }),
          fetch(`${API_BASE}/v27/timetable/utilization`, { headers: getAuthHeaders() }),
        ]);
        if (active && stRes.ok) setStatus(await stRes.json());
        if (active && ttRes.ok) setTt(await ttRes.json());
      } catch { /* silent */ }
    })();
    return () => { active = false; };
  }, []);

  if (!status && !tt) return null;

  return (
    <div className="rounded-2xl border border-amber-500/20 bg-slate-900/75 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="flex flex-wrap items-center gap-4 text-slate-300">
        <span className="font-bold text-amber-400">Intelligence &amp; Automation Summary</span>
        {status && (
          <>
            <span>AI Provider: <strong className="text-slate-100">{status.aiProvider?.status || 'UNKNOWN'}</strong></span>
            <span>Messaging: <strong className="text-amber-300">{status.externalMessagingProvidersConfigured ? 'CONFIGURED' : 'NOT CONFIGURED'}</strong></span>
          </>
        )}
        {tt && (
          <>
            <span>Timetable Slots: <strong className="text-slate-100">{tt.totalSlots}</strong></span>
            <span>Conflicts: <strong className={tt.conflictCount === 0 ? 'text-emerald-400' : 'text-rose-400'}>{tt.conflictCount}</strong></span>
          </>
        )}
      </div>
      <span className="text-[11px] text-slate-400">Advisory only — human review required</span>
    </div>
  );
};

export const V27EarlyWarningPanel: React.FC = () => {
  const [rules, setRules] = useState<any>(null);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = async () => {
    try {
      const [rRes, aRes] = await Promise.all([
        fetch(`${API_BASE}/v27/early-warning/rules`, { headers: getAuthHeaders() }),
        fetch(`${API_BASE}/v27/early-warning/alerts`, { headers: getAuthHeaders() }),
      ]);
      if (rRes.ok) setRules((await rRes.json()).rules || null);
      if (aRes.ok) setAlerts((await aRes.json()).alerts || []);
    } catch { /* silent */ }
  };

  useEffect(() => { load(); }, []);

  const runEvaluation = async () => {
    setBusy(true);
    setMsg('');
    try {
      const r = await fetch(`${API_BASE}/v27/early-warning/evaluate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ persist: false }),
      });
      const d = await r.json();
      setMsg(r.ok ? `Scanned ${d.scannedLearners} learner(s); ${d.flaggedCount} support flag(s).` : (d.error || 'Evaluation failed.'));
      if (r.ok && Array.isArray(d.alerts)) setAlerts(d.alerts);
    } catch (e: any) {
      setMsg(e?.message || 'Evaluation unavailable.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-amber-500/20 bg-slate-900/75 p-4 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-slate-300">
          <span className="font-bold text-amber-400">Configurable Early-Warning Rules</span>
          {rules && (
            <span>
              Attendance &lt; <strong>{rules.attendanceMinPct}%</strong> | Consec Abs &ge; <strong>{rules.consecutiveAbsencesThreshold}</strong> | Mark &lt; <strong>{rules.failingMarkThresholdPct}%</strong>
            </span>
          )}
        </div>
        <button
          disabled={busy}
          onClick={runEvaluation}
          className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 font-semibold transition-all disabled:opacity-50"
        >
          {busy ? 'Scanning...' : 'Preview Scan'}
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>Active/preview support flags: <strong className="text-slate-200">{alerts.length}</strong> (safeguarding records excluded; non-punitive support only)</span>
        {msg && <span className="text-amber-300">{msg}</span>}
      </div>
    </div>
  );
};

export const V27FinanceAnomalyPanel: React.FC = () => {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const r = await fetch(`${API_BASE}/v27/finance/intelligence`, { headers: getAuthHeaders() });
        if (active && r.ok) setData(await r.json());
      } catch { /* silent */ }
    })();
    return () => { active = false; };
  }, []);

  if (!data) return null;

  return (
    <div className="rounded-2xl border border-amber-500/20 bg-slate-900/75 p-4 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-amber-400">Fee Forecast &amp; Advisory Anomaly Check</span>
        <span className="text-[11px] text-slate-400">Confidence: <strong className="text-slate-200">{data.forecast?.confidenceLevel}</strong></span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl bg-slate-800/70 p-2.5">
          <div className="text-slate-400">Collection Rate</div>
          <div className="font-bold text-white mt-0.5">{data.measured?.collectionRatePct ?? 0}%</div>
        </div>
        <div className="rounded-xl bg-slate-800/70 p-2.5">
          <div className="text-slate-400">Forecast End-of-Term</div>
          <div className="font-bold text-amber-300 mt-0.5">UGX {Number(data.forecast?.projectedValue || 0).toLocaleString()}</div>
        </div>
        <div className="rounded-xl bg-slate-800/70 p-2.5">
          <div className="text-slate-400">Advisory Flags</div>
          <div className={`font-bold mt-0.5 ${(data.anomalies?.length || 0) > 0 ? 'text-amber-300' : 'text-emerald-400'}`}>
            {data.anomalies?.length || 0} for Bursar review
          </div>
        </div>
      </div>
      <div className="text-[11px] text-slate-400">{data.advisoryNotice}</div>
    </div>
  );
};

export const V27AssistantGovernancePanel: React.FC = () => {
  const [health, setHealth] = useState<any>(null);
  const [auditCount, setAuditCount] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [hRes, aRes] = await Promise.all([
          fetch(`${API_BASE}/v27/ai/provider-health`, { headers: getAuthHeaders() }),
          fetch(`${API_BASE}/v27/assistant/audit`, { headers: getAuthHeaders() }),
        ]);
        if (active && hRes.ok) setHealth(await hRes.json());
        if (active && aRes.ok) {
          const d = await aRes.json();
          setAuditCount(Array.isArray(d.logs) ? d.logs.length : 0);
        }
      } catch { /* silent */ }
    })();
    return () => { active = false; };
  }, []);

  if (!health) return null;

  return (
    <div className="p-3.5 rounded-xl bg-slate-900/80 border border-amber-500/20 text-[11px] space-y-1 text-slate-300">
      <div className="font-bold text-amber-400">Assistant Governance &amp; Privacy</div>
      <div>Model: <strong className="text-white">{health.model}</strong> ({health.status})</div>
      <div>Data minimization: <strong>ON</strong> | Autonomous decisions: <strong className="text-emerald-400">BLOCKED</strong></div>
      {auditCount !== null && <div>Metadata audit entries (no raw PII): <strong className="text-white">{auditCount}</strong></div>}
    </div>
  );
};
