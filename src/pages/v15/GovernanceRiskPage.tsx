import React, { useEffect, useState } from 'react';
import {
  Landmark,
  FileCheck2,
  ShieldAlert,
  Lock,
  Plus,
  Calendar,
  Target,
  AlertTriangle,
} from 'lucide-react';
import { enterpriseV15Api } from '../../services/enterpriseV15Api';
import { Modal } from '../../components/common/Modal';

export const GovernanceRiskPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'committees' | 'strategy' | 'risks' | 'safeguarding'>('committees');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [committees, setCommittees] = useState<any[]>([]);
  const [meetings, setMeetings] = useState<any[]>([]);
  const [strategicPlans, setStrategicPlans] = useState<any[]>([]);
  const [decisions, setDecisions] = useState<any[]>([]);
  const [risks, setRisks] = useState<any[]>([]);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [safeguardingCases, setSafeguardingCases] = useState<any[]>([]);
  const [canViewSafeguarding, setCanViewSafeguarding] = useState(false);
  const [rules, setRules] = useState<any[]>([]);

  const [showDecModal, setShowDecModal] = useState(false);
  const [decForm, setDecForm] = useState({ title: '', summary: '', approveNow: true });

  const [showRiskModal, setShowRiskModal] = useState(false);
  const [riskForm, setRiskForm] = useState({ title: '', category: 'Operational', likelihood: 3, impact: 4, mitigationPlan: '' });

  const [showPlanModal, setShowPlanModal] = useState(false);
  const [planForm, setPlanForm] = useState({ title: '', objective: '', targetMetric: '', linkedRuleId: '' });

  const [showSgModal, setShowSgModal] = useState(false);
  const [sgForm, setSgForm] = useState({ subjectName: '', category: 'Child Protection', severity: 'High', summary: '' });

  const loadData = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await enterpriseV15Api.getGovernanceOverview();
      setCommittees(data.committees || []);
      setMeetings(data.meetings || []);
      setStrategicPlans(data.strategicPlans || []);
      setDecisions(data.decisions || []);
      setRisks(data.risks || []);
      setIncidents(data.incidents || []);
      setSafeguardingCases(data.safeguardingCases || []);
      setCanViewSafeguarding(Boolean(data.canViewSafeguarding));
      setRules(data.schoolSoulRules || []);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
            Board Governance, Strategic Plans &amp; Risk Control
          </p>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            Governance, Planning &amp; Risk Register
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
            Manage committees, immutable approved resolutions, SchoolSoul Rules-linked strategic goals, institutional risks, and restricted safeguarding records.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowDecModal(true)}
            className="px-3.5 py-2 min-h-[40px] rounded-xl bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Record Decision
          </button>
          <button
            type="button"
            onClick={() => setShowRiskModal(true)}
            className="px-3.5 py-2 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <ShieldAlert className="w-4 h-4" /> Log Risk
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-medium">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-medium">
          {successMsg}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'committees', label: `Committees & Decisions (${decisions.length})` },
          { id: 'strategy', label: `Strategic Plans (${strategicPlans.length})` },
          { id: 'risks', label: `Risk & Incident Register (${risks.length + incidents.length})` },
          ...(canViewSafeguarding ? [{ id: 'safeguarding', label: `Confidential Safeguarding (${safeguardingCases.length})` }] : []),
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'bg-blue-700 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500">Loading governance workspace...</div>
      ) : activeTab === 'committees' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2"><FileCheck2 className="w-4 h-4 text-blue-600" /> Governance Decisions</h3>
              <span className="text-[11px] text-slate-500">Approved decisions are immutable</span>
            </div>
            {decisions.length === 0 ? (
              <p className="text-xs text-slate-500">No decisions recorded yet.</p>
            ) : (
              decisions.map((d) => (
                <div key={d.id} className="py-3 border-b border-slate-100 dark:border-slate-800 last:border-0 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">{d.title}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold flex items-center gap-1">
                      {d.isImmutable && <Lock className="w-3 h-3 text-emerald-600" />}
                      {d.status}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{d.summary}</p>
                </div>
              ))
            )}
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2"><Landmark className="w-4 h-4 text-blue-600" /> Committees &amp; Meetings</h3>
              <button
                type="button"
                onClick={async () => {
                  await enterpriseV15Api.createCommittee({ name: 'Academic & Finance Committee', mandate: 'Institutional oversight' });
                  loadData();
                }}
                className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
              >
                + Quick Committee
              </button>
            </div>
            {committees.length === 0 && meetings.length === 0 ? (
              <p className="text-xs text-slate-500">No committees or meetings logged yet.</p>
            ) : (
              <>
                {committees.map((c) => (
                  <div key={c.id} className="py-2 border-b border-slate-100 dark:border-slate-800 text-xs flex justify-between">
                    <span className="font-semibold">{c.name}</span>
                    <span className="text-slate-500">Chair: {c.chairName}</span>
                  </div>
                ))}
                {meetings.map((m) => (
                  <div key={m.id} className="py-2 border-b border-slate-100 dark:border-slate-800 text-xs flex justify-between">
                    <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> {m.title}</span>
                    <span className="tabular-nums text-slate-500">{m.meetingDate}</span>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      ) : activeTab === 'strategy' ? (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold flex items-center gap-2"><Target className="w-4 h-4 text-blue-600" /> Strategic Initiatives Linked to SchoolSoul Rules</h3>
            <button type="button" onClick={() => setShowPlanModal(true)} className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold cursor-pointer">
              + New Strategic Goal
            </button>
          </div>
          {strategicPlans.length === 0 ? (
            <p className="text-xs text-slate-500">No strategic plans created yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {strategicPlans.map((p) => (
                <div key={p.id} className="py-3 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="font-bold text-slate-900 dark:text-white">{p.title}</span>
                    <span className="text-slate-500">{p.horizon} · {p.status}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{p.objective}</p>
                  {p.linkedRuleIds?.length > 0 && (
                    <p className="text-[11px] text-blue-700 dark:text-blue-400">Linked SchoolSoul Rule IDs: {p.linkedRuleIds.join(', ')}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : activeTab === 'risks' ? (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
          <h3 className="text-sm font-bold flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-amber-600" /> Institutional Risk Register</h3>
          {risks.length === 0 ? (
            <p className="text-xs text-slate-500">No risks registered yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {risks.map((r) => (
                <div key={r.id} className="py-3 flex flex-wrap justify-between items-center gap-3 text-xs">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">{r.title}</p>
                    <p className="text-slate-500">{r.category} · Mitigation: {r.mitigationPlan || 'Pending'}</p>
                  </div>
                  <span className="font-bold tabular-nums px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800">
                    Score {r.severityScore} (L{r.likelihood}×I{r.impact}) · {r.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold flex items-center gap-2 text-rose-700 dark:text-rose-400">
              <Lock className="w-4 h-4" /> Confidential Safeguarding Cases (Human Investigation Only)
            </h3>
            <button type="button" onClick={() => setShowSgModal(true)} className="px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-semibold cursor-pointer">
              + Open Restricted Case
            </button>
          </div>
          {safeguardingCases.length === 0 ? (
            <p className="text-xs text-slate-500">No confidential safeguarding cases currently recorded.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {safeguardingCases.map((c) => (
                <div key={c.id} className="py-3 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="font-mono font-bold text-rose-700 dark:text-rose-400">{c.caseNumber} · {c.subjectName}</span>
                    <span className="font-semibold">{c.severity} · {c.status}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{c.summary}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Decision Modal */}
      <Modal isOpen={showDecModal} onClose={() => setShowDecModal(false)} title="Record Governance Decision">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await enterpriseV15Api.createGovernanceDecision(decForm);
            setShowDecModal(false);
            setDecForm({ title: '', summary: '', approveNow: true });
            setSuccessMsg('Governance decision logged.');
            loadData();
          }}
          className="space-y-3 text-xs"
        >
          <input required placeholder="Resolution Title" value={decForm.title} onChange={(e) => setDecForm({ ...decForm, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <textarea required rows={3} placeholder="Resolution summary" value={decForm.summary} onChange={(e) => setDecForm({ ...decForm, summary: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={decForm.approveNow} onChange={(e) => setDecForm({ ...decForm, approveNow: e.target.checked })} />
            <span>Approve &amp; Lock Immediately (Immutable Historical Record)</span>
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowDecModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold">Save Decision</button>
          </div>
        </form>
      </Modal>

      {/* Risk Modal */}
      <Modal isOpen={showRiskModal} onClose={() => setShowRiskModal(false)} title="Log Institutional Risk">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await enterpriseV15Api.createRiskItem(riskForm);
            setShowRiskModal(false);
            setRiskForm({ title: '', category: 'Operational', likelihood: 3, impact: 4, mitigationPlan: '' });
            loadData();
          }}
          className="space-y-3 text-xs"
        >
          <input required placeholder="Risk Title" value={riskForm.title} onChange={(e) => setRiskForm({ ...riskForm, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <div className="grid grid-cols-2 gap-2">
            <input type="number" min={1} max={5} value={riskForm.likelihood} onChange={(e) => setRiskForm({ ...riskForm, likelihood: Number(e.target.value) })} placeholder="Likelihood (1-5)" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
            <input type="number" min={1} max={5} value={riskForm.impact} onChange={(e) => setRiskForm({ ...riskForm, impact: Number(e.target.value) })} placeholder="Impact (1-5)" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          </div>
          <textarea rows={2} placeholder="Mitigation Plan" value={riskForm.mitigationPlan} onChange={(e) => setRiskForm({ ...riskForm, mitigationPlan: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowRiskModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold">Save Risk</button>
          </div>
        </form>
      </Modal>

      {/* Strategic Plan Modal */}
      <Modal isOpen={showPlanModal} onClose={() => setShowPlanModal(false)} title="New Strategic Goal">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await enterpriseV15Api.createStrategicPlan({
              title: planForm.title,
              objective: planForm.objective,
              targetMetric: planForm.targetMetric,
              linkedRuleIds: planForm.linkedRuleId ? [planForm.linkedRuleId] : [],
            });
            setShowPlanModal(false);
            setPlanForm({ title: '', objective: '', targetMetric: '', linkedRuleId: '' });
            loadData();
          }}
          className="space-y-3 text-xs"
        >
          <input required placeholder="Strategic Plan Title" value={planForm.title} onChange={(e) => setPlanForm({ ...planForm, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <textarea rows={2} placeholder="Objective" value={planForm.objective} onChange={(e) => setPlanForm({ ...planForm, objective: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <select value={planForm.linkedRuleId} onChange={(e) => setPlanForm({ ...planForm, linkedRuleId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
            <option value="">Link SchoolSoul Rule (Optional)</option>
            {rules.map((r) => (
              <option key={r.id} value={r.id}>{r.title}</option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowPlanModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold">Save Goal</button>
          </div>
        </form>
      </Modal>

      {/* Safeguarding Case Modal */}
      <Modal isOpen={showSgModal} onClose={() => setShowSgModal(false)} title="Open Confidential Safeguarding Case">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await enterpriseV15Api.createSafeguardingConfidential(sgForm);
            setShowSgModal(false);
            setSgForm({ subjectName: '', category: 'Child Protection', severity: 'High', summary: '' });
            loadData();
          }}
          className="space-y-3 text-xs"
        >
          <input required placeholder="Subject Code / Name" value={sgForm.subjectName} onChange={(e) => setSgForm({ ...sgForm, subjectName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <textarea required rows={3} placeholder="Case facts (reviewed strictly by authorized Safeguarding Officers)" value={sgForm.summary} onChange={(e) => setSgForm({ ...sgForm, summary: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowSgModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-rose-700 text-white font-semibold">Open Case</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
