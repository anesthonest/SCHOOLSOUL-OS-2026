import React, { useEffect, useState, useCallback } from 'react';
import {
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Lock,
  Search,
  RefreshCw,
  FileText,
  History,
  AlertTriangle,
  Database,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { API_BASE, getAuthHeaders } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

type QuarantineClassification =
  | 'VERIFIED_TENANT_OWNERSHIP'
  | 'VERIFIED_GLOBAL_OWNERSHIP'
  | 'VERIFIED_HISTORICAL_RECORD'
  | 'CONFIRMED_DUPLICATE'
  | 'UNRESOLVED_OWNERSHIP';

type QuarantineReviewDecision = 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'KEEP_QUARANTINED';

interface QuarantineSummary {
  totalQuarantined: number;
  byCollection: Record<string, number>;
  byClassification: Record<QuarantineClassification, number>;
  byReviewState: Record<QuarantineReviewDecision, number>;
  protectedInstitutionsUntouched: string[];
  autoAssignedCount: number;
  decisionsRecorded: number;
}

interface QuarantineRecordDetail {
  key: string;
  collection: string;
  id: string;
  recordKind: string;
  proposedClassification: QuarantineClassification;
  candidateTenantId: string | null;
  candidateSector: string | null;
  candidateTenantIsProtected: boolean;
  candidateTenantRegistered: boolean;
  explicitReferences: {
    userId: string | null;
    userSchoolId: string | null;
    linkedAuditLogCount: number;
    linkedStaffMatchCount: number;
    duplicateOfKey: string | null;
    systemActor: boolean;
  };
  missingOrAmbiguous: string[];
  evidenceSummary: string;
  sanitizedOriginal: Record<string, any>;
  migrationEligible: boolean;
  migrationAuthorized: boolean;
  reviewState: QuarantineReviewDecision;
  lastReviewer: string | null;
  lastReviewedAt: string | null;
}

interface DecisionAudit {
  id: string;
  recordKey: string;
  decision: string;
  finalClassification: string;
  reviewerName: string;
  reviewerRole: string;
  evidenceNote: string;
  previousState: string;
  timestamp: string;
}

const CLASS_LABELS: Record<QuarantineClassification, string> = {
  VERIFIED_TENANT_OWNERSHIP: 'Verified Tenant Ownership',
  VERIFIED_GLOBAL_OWNERSHIP: 'Verified Global Ownership',
  VERIFIED_HISTORICAL_RECORD: 'Verified Historical Record',
  CONFIRMED_DUPLICATE: 'Confirmed Duplicate',
  UNRESOLVED_OWNERSHIP: 'Unresolved Ownership',
};

const CLASS_STYLES: Record<QuarantineClassification, string> = {
  VERIFIED_TENANT_OWNERSHIP: 'border-emerald-500/40 text-emerald-300 bg-emerald-950/40',
  VERIFIED_GLOBAL_OWNERSHIP: 'border-sky-500/40 text-sky-300 bg-sky-950/40',
  VERIFIED_HISTORICAL_RECORD: 'border-amber-500/40 text-amber-300 bg-amber-950/40',
  CONFIRMED_DUPLICATE: 'border-slate-500/40 text-slate-300 bg-slate-900/60',
  UNRESOLVED_OWNERSHIP: 'border-rose-500/40 text-rose-300 bg-rose-950/40',
};

export const LegacyQuarantineReconciliationPage: React.FC = () => {
  const { user } = useAuth();
  const [summary, setSummary] = useState<QuarantineSummary | null>(null);
  const [items, setItems] = useState<QuarantineRecordDetail[]>([]);
  const [selected, setSelected] = useState<QuarantineRecordDetail | null>(null);
  const [auditTrail, setAuditTrail] = useState<DecisionAudit[]>([]);
  const [collectionFilter, setCollectionFilter] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [reviewerName, setReviewerName] = useState(user?.fullName || '');
  const [secondApproverName, setSecondApproverName] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [selectedClass, setSelectedClass] = useState<QuarantineClassification>('UNRESOLVED_OWNERSHIP');
  const [submitting, setSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState<'queue' | 'audit'>('queue');
  const [disposition, setDisposition] = useState<{
    reviewed: number;
    approved: number;
    awaitingSecondApproval: number;
    rejected: number;
    migrated: number;
    archived: number;
    stillQuarantined: number;
  } | null>(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: '20',
        ...(collectionFilter ? { collection: collectionFilter } : {}),
        ...(classFilter ? { classification: classFilter } : {}),
        ...(stateFilter ? { reviewState: stateFilter } : {}),
        ...(searchQuery.trim() ? { q: searchQuery.trim() } : {}),
      });
      const [sumRes, recRes, audRes, dispRes] = await Promise.all([
        fetch(`${API_BASE}/v370/quarantine/summary`, { headers: getAuthHeaders() }),
        fetch(`${API_BASE}/v370/quarantine/records?${qs.toString()}`, { headers: getAuthHeaders() }),
        fetch(`${API_BASE}/v370/quarantine/audit-trail`, { headers: getAuthHeaders() }),
        fetch(`${API_BASE}/v370/quarantine/disposition`, { headers: getAuthHeaders() }),
      ]);
      if (!sumRes.ok || !recRes.ok) {
        throw new Error('Administrator sign-in is required to inspect quarantined legacy records.');
      }
      const sumData = await sumRes.json();
      const recData = await recRes.json();
      setSummary(sumData);
      setItems(recData.items || []);
      setTotalPages(recData.totalPages || 1);
      if (audRes.ok) {
        const audData = await audRes.json();
        setAuditTrail(audData.entries || []);
      }
      if (dispRes.ok) {
        const dispData = await dispRes.json();
        setDisposition(dispData);
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to load reconciliation data.');
    } finally {
      setLoading(false);
    }
  }, [page, collectionFilter, classFilter, stateFilter, searchQuery]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleSelectRecord = (rec: QuarantineRecordDetail) => {
    setSelected(rec);
    setSelectedClass(rec.proposedClassification);
    setEvidenceNote('');
    setFeedback(null);
  };

  const handleDecision = async (decision: 'APPROVED' | 'REJECTED' | 'KEEP_QUARANTINED') => {
    if (!selected) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `${API_BASE}/v370/quarantine/records/${encodeURIComponent(selected.collection)}/${encodeURIComponent(selected.id)}/decision`,
        {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            decision,
            finalClassification: selectedClass,
            reviewerName: reviewerName.trim(),
            evidenceNote: evidenceNote.trim(),
          }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFeedback({ type: 'error', text: data.error || 'Decision rejected by server policy.' });
      } else {
        setFeedback({
          type: 'success',
          text: `Recorded ${decision} for ${selected.key}. Original database unchanged.`,
        });
        setEvidenceNote('');
        await fetchAll();
      }
    } catch (e: any) {
      setFeedback({ type: 'error', text: e?.message || 'Network error recording decision.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleGovernanceAction = async (endpoint: 'second-approve' | 'archive' | 'rollback') => {
    if (!selected) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const payload =
        endpoint === 'second-approve'
          ? { approverName: secondApproverName.trim(), approvalNote: evidenceNote.trim() }
          : { actorName: (secondApproverName || reviewerName).trim(), reason: evidenceNote.trim() };
      const res = await fetch(
        `${API_BASE}/v370/quarantine/records/${encodeURIComponent(selected.collection)}/${encodeURIComponent(selected.id)}/${endpoint}`,
        {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFeedback({ type: 'error', text: data.error || 'Action rejected by governance policy.' });
      } else {
        setFeedback({ type: 'success', text: `Governance action '${endpoint}' recorded. Source DB unchanged (hard-delete disabled).` });
        setEvidenceNote('');
        await fetchAll();
      }
    } catch (e: any) {
      setFeedback({ type: 'error', text: e?.message || 'Network error running governance action.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 p-4 md:p-6 text-slate-100">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-amber-500/20 pb-4">
        <div>
          <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold tracking-wider uppercase">
            <ShieldAlert className="w-4 h-4" /> Administrator Data Reconciliation
          </div>
          <h1 className="text-2xl font-bold text-white mt-1">Legacy 703-Row Quarantine Review</h1>
          <p className="text-sm text-slate-400 mt-1">
            Review original sanitized records, verify relationships, and record immutable decisions. No row is ever auto-assigned to any school.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('queue')}
            className={`px-3 py-2 rounded-lg text-sm font-medium border transition ${
              activeTab === 'queue'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            <Database className="w-4 h-4 inline mr-1.5" />
            Records ({summary?.totalQuarantined ?? 0})
          </button>
          <button
            onClick={() => setActiveTab('audit')}
            className={`px-3 py-2 rounded-lg text-sm font-medium border transition ${
              activeTab === 'audit'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            <History className="w-4 h-4 inline mr-1.5" />
            Audit Trail ({auditTrail.length})
          </button>
          <button
            onClick={fetchAll}
            disabled={loading}
            className="px-3 py-2 rounded-lg text-sm bg-slate-900 border border-slate-700 text-slate-200 hover:border-amber-400/60"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="rounded-xl bg-slate-900/80 border border-amber-500/30 p-3.5">
            <div className="text-xs text-slate-400">Total Quarantined</div>
            <div className="text-2xl font-bold text-amber-300 mt-1">{summary.totalQuarantined}</div>
            <div className="text-[11px] text-emerald-400 mt-1">Auto-assigned: {summary.autoAssignedCount}</div>
          </div>
          {(Object.keys(CLASS_LABELS) as QuarantineClassification[]).map((cls) => (
            <button
              key={cls}
              onClick={() => {
                setClassFilter(classFilter === cls ? '' : cls);
                setPage(1);
                setActiveTab('queue');
              }}
              className={`text-left rounded-xl p-3.5 border transition ${
                classFilter === cls ? 'border-amber-400 bg-amber-950/30' : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
              }`}
            >
              <div className="text-[11px] text-slate-400 line-clamp-1">{CLASS_LABELS[cls]}</div>
              <div className="text-xl font-bold text-white mt-1">{summary.byClassification[cls] ?? 0}</div>
            </button>
          ))}
        </div>
      )}

      {disposition && (
        <div className="grid grid-cols-3 md:grid-cols-7 gap-2 text-center">
          {[
            ['Reviewed', disposition.reviewed],
            ['Approved (2-Person)', disposition.approved],
            ['Awaiting 2nd Approval', disposition.awaitingSecondApproval],
            ['Rejected', disposition.rejected],
            ['Migrated (Rev.)', disposition.migrated],
            ['Archived (Rev.)', disposition.archived],
            ['Still Quarantined', disposition.stillQuarantined],
          ].map(([label, val]) => (
            <div key={String(label)} className="rounded-lg bg-slate-900/60 border border-slate-800 px-2.5 py-2">
              <div className="text-[10px] text-slate-400">{label}</div>
              <div className="text-sm font-bold text-slate-100 mt-0.5">{val}</div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'audit' ? (
        <div className="rounded-xl bg-slate-900/80 border border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 text-sm font-semibold text-amber-300">
            Immutable Administrator Decision Log
          </div>
          {auditTrail.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No administrator decisions have been recorded yet. All quarantined rows remain untouched.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-950/60 text-slate-400 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Timestamp</th>
                    <th className="px-4 py-2.5">Record</th>
                    <th className="px-4 py-2.5">Decision</th>
                    <th className="px-4 py-2.5">Classification</th>
                    <th className="px-4 py-2.5">Reviewer</th>
                    <th className="px-4 py-2.5">Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {auditTrail.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 whitespace-nowrap text-slate-400">{new Date(entry.timestamp).toLocaleString()}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-200">{entry.recordKey}</td>
                      <td className="px-4 py-2.5 font-semibold text-amber-300">{entry.decision}</td>
                      <td className="px-4 py-2.5 text-slate-300">{entry.finalClassification}</td>
                      <td className="px-4 py-2.5 text-slate-200">{entry.reviewerName} ({entry.reviewerRole})</td>
                      <td className="px-4 py-2.5 text-slate-300 max-w-xs">{entry.evidenceNote}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center gap-2 bg-slate-900/70 border border-slate-800 rounded-xl p-3">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-4 h-4 text-slate-500 absolute left-2.5 top-2.5" />
                <input
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search ID, action, or evidence..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>
              <select
                value={collectionFilter}
                onChange={(e) => {
                  setCollectionFilter(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-200"
              >
                <option value="">All Collections</option>
                <option value="users">users</option>
                <option value="staffProfiles">staffProfiles</option>
                <option value="auditLogs">auditLogs</option>
                <option value="notifications">notifications</option>
              </select>
              <select
                value={stateFilter}
                onChange={(e) => {
                  setStateFilter(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-200"
              >
                <option value="">All States</option>
                <option value="PENDING_REVIEW">Pending Review</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
                <option value="KEEP_QUARANTINED">Keep Quarantined</option>
              </select>
            </div>

            <div className="rounded-xl bg-slate-900/80 border border-slate-800 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-950/70 text-slate-400 uppercase">
                    <tr>
                      <th className="px-3 py-2.5">Record</th>
                      <th className="px-3 py-2.5">Proposed Class</th>
                      <th className="px-3 py-2.5">State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {items.map((rec) => (
                      <tr
                        key={rec.key}
                        onClick={() => handleSelectRecord(rec)}
                        className={`cursor-pointer transition ${
                          selected?.key === rec.key ? 'bg-amber-950/30' : 'hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="px-3 py-2.5">
                          <div className="font-mono text-slate-200">{rec.id}</div>
                          <div className="text-[11px] text-slate-400">
                            {rec.collection} · {rec.recordKind}
                            {rec.candidateTenantIsProtected && (
                              <span className="ml-2 text-amber-400 inline-flex items-center gap-0.5">
                                <Lock className="w-3 h-3" /> protected
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className={`inline-block px-2 py-0.5 rounded border text-[11px] ${CLASS_STYLES[rec.proposedClassification]}`}>
                            {CLASS_LABELS[rec.proposedClassification]}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-slate-300 font-medium">{rec.reviewState}</td>
                      </tr>
                    ))}
                    {items.length === 0 && !loading && (
                      <tr>
                        <td colSpan={3} className="px-4 py-8 text-center text-slate-400">
                          No records match the selected filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between px-4 py-2.5 border-t border-slate-800 text-xs text-slate-400">
                <span>
                  Page {page} of {totalPages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded border border-slate-700 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="p-1.5 rounded border border-slate-700 disabled:opacity-40"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            {!selected ? (
              <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-8 text-center text-slate-400 text-sm">
                <FileText className="w-8 h-8 mx-auto text-slate-600 mb-2" />
                Select any quarantined record to inspect its redacted original fields, relationships, and record an administrator decision.
              </div>
            ) : (
              <div className="rounded-xl bg-slate-900/90 border border-amber-500/30 p-4 space-y-4">
                <div>
                  <div className="text-[11px] font-mono text-amber-400">{selected.key}</div>
                  <h2 className="text-base font-bold text-white mt-0.5">{CLASS_LABELS[selected.proposedClassification]}</h2>
                  <p className="text-xs text-slate-300 mt-1">{selected.evidenceSummary}</p>
                </div>

                {selected.candidateTenantIsProtected && (
                  <div className="p-2.5 rounded-lg bg-amber-950/50 border border-amber-500/40 text-xs text-amber-200 flex items-center gap-2">
                    <Lock className="w-4 h-4 shrink-0" />
                    Protected institution ({selected.candidateTenantId}) is locked against automatic or UI-approved tenant migration.
                  </div>
                )}

                <div className="text-xs space-y-1 bg-slate-950/60 border border-slate-800 rounded-lg p-3">
                  <div className="font-semibold text-slate-300 mb-1">Missing / Ambiguous Links</div>
                  {selected.missingOrAmbiguous.map((m, idx) => (
                    <div key={idx} className="text-slate-400">• {m}</div>
                  ))}
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-300 mb-1">Redacted Original Record</div>
                  <pre className="text-[11px] leading-relaxed bg-slate-950 border border-slate-800 rounded-lg p-3 overflow-x-auto max-h-48 text-slate-300">
                    {JSON.stringify(selected.sanitizedOriginal, null, 2)}
                  </pre>
                </div>

                <div className="space-y-2.5 border-t border-slate-800 pt-3">
                  <label className="block text-xs text-slate-300">
                    Classification
                    <select
                      value={selectedClass}
                      onChange={(e) => setSelectedClass(e.target.value as QuarantineClassification)}
                      className="mt-1 w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                    >
                      {(Object.keys(CLASS_LABELS) as QuarantineClassification[]).map((cls) => (
                        <option key={cls} value={cls}>
                          {CLASS_LABELS[cls]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs text-slate-300">
                    Reviewer Name
                    <input
                      value={reviewerName}
                      onChange={(e) => setReviewerName(e.target.value)}
                      placeholder="Full name of authorized administrator"
                      className="mt-1 w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                  </label>
                  <label className="block text-xs text-slate-300">
                    Evidence Note (min 10 chars)
                    <textarea
                      value={evidenceNote}
                      onChange={(e) => setEvidenceNote(e.target.value)}
                      rows={2}
                      placeholder="Document the authoritative evidence supporting this decision..."
                      className="mt-1 w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                  </label>

                  {feedback && (
                    <div
                      className={`p-2.5 rounded-lg text-xs border ${
                        feedback.type === 'success'
                          ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                          : 'bg-rose-950/50 border-rose-500/40 text-rose-200'
                      }`}
                    >
                      {feedback.text}
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <button
                      disabled={submitting}
                      onClick={() => handleDecision('APPROVED')}
                      className="px-2 py-2 rounded-lg text-xs font-semibold bg-emerald-600/20 border border-emerald-500/50 text-emerald-200 hover:bg-emerald-600/30 disabled:opacity-40 flex items-center justify-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      disabled={submitting}
                      onClick={() => handleDecision('KEEP_QUARANTINED')}
                      className="px-2 py-2 rounded-lg text-xs font-semibold bg-amber-600/20 border border-amber-500/50 text-amber-200 hover:bg-amber-600/30 disabled:opacity-40 flex items-center justify-center gap-1"
                    >
                      <Lock className="w-3.5 h-3.5" /> Keep
                    </button>
                    <button
                      disabled={submitting}
                      onClick={() => handleDecision('REJECTED')}
                      className="px-2 py-2 rounded-lg text-xs font-semibold bg-rose-600/20 border border-rose-500/50 text-rose-200 hover:bg-rose-600/30 disabled:opacity-40 flex items-center justify-center gap-1"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>

                  <div className="border-t border-slate-800 pt-2.5 space-y-2">
                    <label className="block text-xs text-slate-300">
                      Independent Second-Person Approver
                      <input
                        value={secondApproverName}
                        onChange={(e) => setSecondApproverName(e.target.value)}
                        placeholder="Must differ from first reviewer"
                        className="mt-1 w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      />
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        disabled={submitting}
                        onClick={() => handleGovernanceAction('second-approve')}
                        className="px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-sky-600/20 border border-sky-500/50 text-sky-200 hover:bg-sky-600/30 disabled:opacity-40"
                      >
                        2nd Approve
                      </button>
                      <button
                        disabled={submitting}
                        onClick={() => handleGovernanceAction('archive')}
                        className="px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-800 border border-slate-600 text-slate-200 hover:border-amber-400/50 disabled:opacity-40"
                      >
                        Archive (Rev.)
                      </button>
                      <button
                        disabled={submitting}
                        onClick={() => handleGovernanceAction('rollback')}
                        className="px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-800 border border-slate-600 text-amber-200 hover:border-amber-400/50 disabled:opacity-40"
                      >
                        Rollback
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
