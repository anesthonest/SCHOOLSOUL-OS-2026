import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  RefreshCw,
  ClipboardCheck,
  ListChecks,
  Lock,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Server,
} from 'lucide-react';
import { API_BASE, getAuthHeaders } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

type V40Status =
  | 'VERIFIED'
  | 'NOT_CONFIGURED'
  | 'BLOCKED'
  | 'FAILED'
  | 'PENDING_HUMAN'
  | 'EXPIRED'
  | 'NOT_APPLICABLE';

interface ReadinessItem {
  id: string;
  area: string;
  status: V40Status;
  verificationMethod: string;
  lastVerifiedAt: string | null;
  evidenceRef: string;
  owner: string;
  nextAction: string;
  blocksStaging: boolean;
  blocksPilot: boolean;
}

interface ReadinessPayload {
  classification: string;
  liveSha256: string;
  lastLiveCheckAt?: string | null;
  protectedInstitutions: string[];
  summaryCounts: Record<string, number>;
  items: ReadinessItem[];
}

interface AcceptanceItem {
  id: string;
  sector: string;
  feature: string;
  procedure: string;
  expectedResult: string;
  requiresPhysicalDevice: boolean;
  decision: 'NOT_TESTED' | 'PASS' | 'FAIL' | 'BLOCKED';
  environment: string;
  deviceUsed: string;
  isPhysicalDevice: boolean;
  testerName: string;
  testDate: string;
  observedResult: string;
  evidenceRef: string;
  defectsIdentified: string;
  retestOutcome: string;
  authorizedSignoff: string | null;
}

interface OnboardingStep {
  step: number;
  key: string;
  label: string;
  requiresHumanAuth: boolean;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'BLOCKED' | 'COMPLETE';
  responsiblePerson: string;
  evidenceRef: string;
  requiredApproval: string;
  blockingConditions: string;
  approvedBy: string | null;
  approvedAt: string | null;
}

const STATUS_BADGES: Record<V40Status, string> = {
  VERIFIED: 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300',
  NOT_CONFIGURED: 'border-amber-500/40 bg-amber-950/40 text-amber-300',
  BLOCKED: 'border-rose-500/40 bg-rose-950/40 text-rose-300',
  FAILED: 'border-red-500/50 bg-red-950/50 text-red-300',
  PENDING_HUMAN: 'border-sky-500/40 bg-sky-950/40 text-sky-300',
  EXPIRED: 'border-orange-500/40 bg-orange-950/40 text-orange-300',
  NOT_APPLICABLE: 'border-slate-600 bg-slate-900/50 text-slate-300',
};

export const V40StagingPilotReadinessPage: React.FC = () => {
  const { user } = useAuth();
  const [tab, setTab] = useState<'readiness' | 'acceptance' | 'onboarding'>('readiness');
  const [readiness, setReadiness] = useState<ReadinessPayload | null>(null);
  const [acceptanceItems, setAcceptanceItems] = useState<AcceptanceItem[]>([]);
  const [acceptanceCounts, setAcceptanceCounts] = useState<Record<string, number>>({});
  const [physicalPassed, setPhysicalPassed] = useState(0);
  const [physicalRequired, setPhysicalRequired] = useState(23);
  const [onboardingSteps, setOnboardingSteps] = useState<OnboardingStep[]>([]);
  const [sectorFilter, setSectorFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [selectedAcc, setSelectedAcc] = useState<AcceptanceItem | null>(null);
  const [accDecision, setAccDecision] = useState<'PASS' | 'FAIL' | 'BLOCKED' | 'NOT_TESTED'>('NOT_TESTED');
  const [accEnv, setAccEnv] = useState('STAGING');
  const [accDevice, setAccDevice] = useState('');
  const [accPhysical, setAccPhysical] = useState(false);
  const [accTester, setAccTester] = useState(user?.fullName || '');
  const [accObserved, setAccObserved] = useState('');
  const [accEvidence, setAccEvidence] = useState('');
  const [accDefects, setAccDefects] = useState('');
  const [accRetest, setAccRetest] = useState('');
  const [accSignoff, setAccSignoff] = useState('');

  const [onbTenantId, setOnbTenantId] = useState('');
  const [onbEvidence, setOnbEvidence] = useState('');
  const [onbResponsible, setOnbResponsible] = useState(user?.fullName || '');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const headers = getAuthHeaders();
      const [r1, r2, r3] = await Promise.all([
        fetch(`${API_BASE}/v400/readiness-matrix`, { headers }),
        fetch(`${API_BASE}/v400/acceptance`, { headers }),
        fetch(`${API_BASE}/v400/pilot-onboarding`, { headers }),
      ]);
      if (r1.ok) {
        const d1 = await r1.json();
        setReadiness(d1);
      }
      if (r2.ok) {
        const d2 = await r2.json();
        setAcceptanceItems(d2.items || []);
        setAcceptanceCounts(d2.counts || {});
        setPhysicalPassed(d2.physicalDevicesPassed || 0);
        setPhysicalRequired(d2.physicalDevicesRequiredTotal || 23);
      }
      if (r3.ok) {
        const d3 = await r3.json();
        setOnboardingSteps(d3.steps || []);
      }
    } catch {
      setFeedback({ type: 'err', text: 'Unable to load V40 operational readiness status.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const runLiveChecks = async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetch(`${API_BASE}/v400/run-live-checks`, {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Live verification check failed.' });
      } else {
        setFeedback({
          type: 'ok',
          text: `Live check complete at ${data.snapshot?.executedAt || 'now'} (storage: ${data.snapshot?.runtimeStorage || 'unknown'}).`,
        });
      }
      await loadAll();
    } catch {
      setFeedback({ type: 'err', text: 'Unable to execute live verification checks.' });
    } finally {
      setLoading(false);
    }
  };

  const submitAcceptance = async () => {
    if (!selectedAcc) return;
    setFeedback(null);
    const res = await fetch(`${API_BASE}/v400/acceptance/record`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scenarioId: selectedAcc.id,
        decision: accDecision,
        environment: accEnv,
        deviceUsed: accDevice,
        isPhysicalDevice: accPhysical,
        testerName: accTester,
        observedResult: accObserved,
        evidenceRef: accEvidence,
        defectsIdentified: accDefects,
        retestOutcome: accRetest,
        authorizedSignoff: accSignoff || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setFeedback({ type: 'err', text: data.error || 'Failed to record acceptance result.' });
      return;
    }
    setFeedback({ type: 'ok', text: `Recorded ${accDecision} for ${selectedAcc.id}.` });
    await loadAll();
  };

  const updateStep = async (stepNum: number, status: OnboardingStep['status']) => {
    setFeedback(null);
    const res = await fetch(`${API_BASE}/v400/pilot-onboarding/${stepNum}`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenantId: onbTenantId,
        status,
        responsiblePerson: onbResponsible,
        evidenceRef: onbEvidence,
        approvedBy: status === 'COMPLETE' ? onbResponsible : undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setFeedback({ type: 'err', text: data.error || `Failed to update step ${stepNum}.` });
      return;
    }
    setFeedback({ type: 'ok', text: `Step ${stepNum} updated to ${status}.` });
    await loadAll();
  };

  const visibleAcceptance = sectorFilter
    ? acceptanceItems.filter((i) => i.sector === sectorFilter)
    : acceptanceItems;

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 p-4 md:p-6 space-y-5">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border border-amber-500/30 bg-[#0d1424] rounded-xl p-4">
        <div>
          <div className="flex items-center gap-2 text-amber-400 font-semibold text-lg">
            <ShieldCheck className="w-5 h-5" />
            <span>Staging &amp; Pilot Readiness (V40.0)</span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Status-only operational verification console. No secret values or student PII are displayed.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-950/40 text-amber-300 text-xs font-semibold">
            {readiness?.classification || 'LOADING...'}
          </span>
          <button
            onClick={() => void runLiveChecks()}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-xs font-medium"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Run Live Checks
          </button>
          <button
            onClick={() => void loadAll()}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:border-amber-500/50 text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
              : 'border-rose-500/40 bg-rose-950/40 text-rose-300'
          }`}
        >
          {feedback.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {readiness && (
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          <div className="border border-slate-800 bg-[#0d1424] rounded-lg p-3">
            <div className="text-[11px] text-slate-400">Verified</div>
            <div className="text-xl font-bold text-emerald-400">{readiness.summaryCounts.VERIFIED ?? 0}</div>
          </div>
          <div className="border border-slate-800 bg-[#0d1424] rounded-lg p-3">
            <div className="text-[11px] text-slate-400">Not Configured</div>
            <div className="text-xl font-bold text-amber-400">{readiness.summaryCounts.NOT_CONFIGURED ?? 0}</div>
          </div>
          <div className="border border-slate-800 bg-[#0d1424] rounded-lg p-3">
            <div className="text-[11px] text-slate-400">Blocked</div>
            <div className="text-xl font-bold text-rose-400">{readiness.summaryCounts.BLOCKED ?? 0}</div>
          </div>
          <div className="border border-slate-800 bg-[#0d1424] rounded-lg p-3">
            <div className="text-[11px] text-slate-400">Pending Human</div>
            <div className="text-xl font-bold text-sky-400">{readiness.summaryCounts.PENDING_HUMAN ?? 0}</div>
          </div>
          <div className="border border-slate-800 bg-[#0d1424] rounded-lg p-3">
            <div className="text-[11px] text-slate-400">Staging Blockers</div>
            <div className="text-xl font-bold text-rose-300">{readiness.summaryCounts.stagingBlockers ?? 0}</div>
          </div>
          <div className="border border-slate-800 bg-[#0d1424] rounded-lg p-3">
            <div className="text-[11px] text-slate-400">Pilot Blockers</div>
            <div className="text-xl font-bold text-amber-300">{readiness.summaryCounts.pilotBlockers ?? 0}</div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-2">
        <button
          onClick={() => setTab('readiness')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
            tab === 'readiness'
              ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
              : 'border-slate-800 bg-[#0d1424] text-slate-400'
          }`}
        >
          <Server className="w-3.5 h-3.5" />
          Readiness Matrix (16)
        </button>
        <button
          onClick={() => setTab('acceptance')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
            tab === 'acceptance'
              ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
              : 'border-slate-800 bg-[#0d1424] text-slate-400'
          }`}
        >
          <ClipboardCheck className="w-3.5 h-3.5" />
          Human Acceptance (46)
        </button>
        <button
          onClick={() => setTab('onboarding')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
            tab === 'onboarding'
              ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
              : 'border-slate-800 bg-[#0d1424] text-slate-400'
          }`}
        >
          <ListChecks className="w-3.5 h-3.5" />
          Pilot Onboarding (18)
        </button>
      </div>

      {tab === 'readiness' && readiness && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 bg-[#0d1424] border border-slate-800 rounded-lg px-4 py-2.5">
            <Lock className="w-3.5 h-3.5 text-amber-400" />
            <span>Protected institutions locked:</span>
            {readiness.protectedInstitutions.map((id) => (
              <span key={id} className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-200 font-mono">
                {id}
              </span>
            ))}
            <span className="ml-auto font-mono text-[11px] text-slate-500">
              SHA-256: {readiness.liveSha256.slice(0, 16)}...
            </span>
          </div>

          <div className="overflow-x-auto border border-slate-800 rounded-xl bg-[#0d1424]">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="p-3">Requirement</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Verification Method</th>
                  <th className="p-3">Owner</th>
                  <th className="p-3">Next Action</th>
                  <th className="p-3">Blocks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {readiness.items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-900/40">
                    <td className="p-3">
                      <div className="font-semibold text-slate-100">{item.area}</div>
                      <div className="text-[11px] text-slate-500">{item.evidenceRef}</div>
                      {item.lastVerifiedAt && (
                        <div className="text-[10px] text-emerald-400/80 mt-0.5 font-mono">
                          Checked: {item.lastVerifiedAt.slice(0, 19).replace('T', ' ')}Z
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${STATUS_BADGES[item.status]}`}>
                        {item.status}
                      </span>
                    </td>
                    <td className="p-3 text-slate-300 max-w-xs">{item.verificationMethod}</td>
                    <td className="p-3 text-slate-300">{item.owner}</td>
                    <td className="p-3 text-slate-400 max-w-xs">{item.nextAction}</td>
                    <td className="p-3 whitespace-nowrap">
                      {item.blocksStaging && <span className="mr-1 px-1.5 py-0.5 rounded bg-rose-950/60 text-rose-300 text-[10px]">Staging</span>}
                      {item.blocksPilot && <span className="px-1.5 py-0.5 rounded bg-amber-950/60 text-amber-300 text-[10px]">Pilot</span>}
                      {!item.blocksStaging && !item.blocksPilot && <span className="text-slate-500 text-[10px]">None</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'acceptance' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap gap-2">
                <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800">PASS: {acceptanceCounts.PASS ?? 0}</span>
                <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800">FAIL: {acceptanceCounts.FAIL ?? 0}</span>
                <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800">BLOCKED: {acceptanceCounts.BLOCKED ?? 0}</span>
                <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800">NOT_TESTED: {acceptanceCounts.NOT_TESTED ?? 0}</span>
                <span className="px-2 py-1 rounded bg-slate-900 border border-amber-500/30 text-amber-300">
                  Physical Devices: {physicalPassed}/{physicalRequired}
                </span>
              </div>
              <select
                value={sectorFilter}
                onChange={(e) => setSectorFilter(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs"
              >
                <option value="">All Sectors / Modules</option>
                <option value="PRIMARY">Primary &amp; Nursery</option>
                <option value="SECONDARY">Secondary</option>
                <option value="HIGHER_EDUCATION">Higher Ed &amp; TVET</option>
                <option value="SHARED">QR Community &amp; School Market</option>
              </select>
            </div>
            <div className="border border-slate-800 rounded-xl bg-[#0d1424] max-h-[540px] overflow-y-auto divide-y divide-slate-800/70">
              {visibleAcceptance.map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    setSelectedAcc(item);
                    setAccDecision(item.decision);
                    setAccDevice(item.deviceUsed);
                    setAccPhysical(item.isPhysicalDevice);
                    setAccObserved(item.observedResult);
                    setAccEvidence(item.evidenceRef);
                    setAccDefects(item.defectsIdentified);
                    setAccRetest(item.retestOutcome);
                    setAccSignoff(item.authorizedSignoff || '');
                  }}
                  className={`w-full text-left p-3 hover:bg-slate-900/50 transition ${
                    selectedAcc?.id === item.id ? 'bg-amber-500/10 border-l-2 border-amber-400' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-amber-300">{item.id}</span>
                    <div className="flex items-center gap-1.5">
                      {item.requiresPhysicalDevice && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-950/60 text-sky-300">Physical Device</span>
                      )}
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-200">{item.decision}</span>
                    </div>
                  </div>
                  <div className="text-xs text-slate-100 mt-1">{item.feature}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{item.sector} · {item.procedure}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="border border-slate-800 rounded-xl bg-[#0d1424] p-4 space-y-3 h-fit">
            <h3 className="text-sm font-semibold text-amber-300 flex items-center gap-1.5">
              <ClipboardCheck className="w-4 h-4" />
              Record Human Test Result
            </h3>
            {!selectedAcc ? (
              <p className="text-xs text-slate-400">Select any of the 46 acceptance items to record a real human test result.</p>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="p-2 rounded bg-slate-950 border border-slate-800">
                  <div className="font-mono text-amber-300">{selectedAcc.id}</div>
                  <div className="text-slate-200 font-medium mt-0.5">{selectedAcc.feature}</div>
                  <div className="text-[11px] text-slate-400 mt-1">{selectedAcc.procedure}</div>
                </div>
                <select value={accDecision} onChange={(e) => setAccDecision(e.target.value as any)} className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5">
                  <option value="NOT_TESTED">NOT_TESTED</option>
                  <option value="PASS">PASS</option>
                  <option value="FAIL">FAIL</option>
                  <option value="BLOCKED">BLOCKED</option>
                </select>
                <input value={accEnv} onChange={(e) => setAccEnv(e.target.value)} placeholder="Environment (e.g. STAGING)" className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5" />
                <input value={accDevice} onChange={(e) => setAccDevice(e.target.value)} placeholder="Device model / OS" className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5" />
                <label className="flex items-center gap-2 text-slate-300">
                  <input type="checkbox" checked={accPhysical} onChange={(e) => setAccPhysical(e.target.checked)} />
                  Tested on an actual physical device (not emulated)
                </label>
                <input value={accTester} onChange={(e) => setAccTester(e.target.value)} placeholder="Actual human tester name" className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5" />
                <textarea value={accObserved} onChange={(e) => setAccObserved(e.target.value)} placeholder="Observed result" rows={2} className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5" />
                <input value={accEvidence} onChange={(e) => setAccEvidence(e.target.value)} placeholder="Evidence reference / ticket" className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5" />
                <input value={accDefects} onChange={(e) => setAccDefects(e.target.value)} placeholder="Defects identified (if any)" className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5" />
                <input value={accRetest} onChange={(e) => setAccRetest(e.target.value)} placeholder="Retest outcome (required after FAIL)" className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5" />
                <input value={accSignoff} onChange={(e) => setAccSignoff(e.target.value)} placeholder="Authorized sign-off name (optional)" className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5" />
                <button
                  onClick={() => void submitAcceptance()}
                  className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold"
                >
                  Save Human Test Record
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'onboarding' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-[#0d1424] border border-slate-800 rounded-xl p-4 text-xs">
            <input
              value={onbTenantId}
              onChange={(e) => setOnbTenantId(e.target.value)}
              placeholder="Dedicated pilot tenantId (non-protected)"
              className="bg-slate-950 border border-slate-700 rounded px-3 py-2"
            />
            <input
              value={onbResponsible}
              onChange={(e) => setOnbResponsible(e.target.value)}
              placeholder="Responsible person / approver"
              className="bg-slate-950 border border-slate-700 rounded px-3 py-2"
            />
            <input
              value={onbEvidence}
              onChange={(e) => setOnbEvidence(e.target.value)}
              placeholder="Evidence reference (required for COMPLETE)"
              className="bg-slate-950 border border-slate-700 rounded px-3 py-2"
            />
          </div>

          <div className="overflow-x-auto border border-slate-800 rounded-xl bg-[#0d1424]">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="p-3">#</th>
                  <th className="p-3">Onboarding Step</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Responsible</th>
                  <th className="p-3">Blocking Conditions</th>
                  <th className="p-3">Update</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {onboardingSteps.map((s) => (
                  <tr key={s.step} className="hover:bg-slate-900/40">
                    <td className="p-3 font-mono text-amber-300">{s.step}</td>
                    <td className="p-3">
                      <div className="font-medium text-slate-100">{s.label}</div>
                      <div className="text-[10px] text-slate-500">{s.requiredApproval}</div>
                    </td>
                    <td className="p-3">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px]">
                        {s.status === 'COMPLETE' ? <CheckCircle2 className="w-3 h-3 text-emerald-400" /> : s.status === 'BLOCKED' ? <AlertTriangle className="w-3 h-3 text-rose-400" /> : <Clock className="w-3 h-3 text-amber-400" />}
                        {s.status}
                      </span>
                    </td>
                    <td className="p-3 text-slate-300">{s.responsiblePerson}</td>
                    <td className="p-3 text-slate-400 max-w-xs">{s.blockingConditions}</td>
                    <td className="p-3 whitespace-nowrap space-x-1">
                      <button onClick={() => void updateStep(s.step, 'IN_PROGRESS')} className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px]">In Progress</button>
                      <button onClick={() => void updateStep(s.step, 'COMPLETE')} className="px-2 py-1 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 hover:bg-amber-500/30 text-[10px]">Complete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
