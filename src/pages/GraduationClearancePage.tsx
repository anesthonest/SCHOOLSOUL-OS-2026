import React, { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  FileSignature,
  GraduationCap,
  QrCode,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { v16AcademicApi } from '../services/v16AcademicApi';
import { fetchAllStudents } from '../services/studentApi';
import { useAuth } from '../context/AuthContext';

interface Props {
  onNavigate?: (view: string) => void;
}

export const GraduationClearancePage: React.FC<Props> = ({ onNavigate }) => {
  const { user } = useAuth();
  const roleNorm = String(user?.role || '').toLowerCase();
  const isLearnerOrParent = roleNorm === 'student' || roleNorm === 'parent';

  const [activeTab, setActiveTab] = useState<'clearance' | 'credentials'>('clearance');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [clearances, setClearances] = useState<any[]>([]);
  const [credentials, setCredentials] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');

  const [credForm, setCredForm] = useState({
    studentId: '',
    credentialType: 'Leaving Certificate',
    title: 'Official Academic Completion Certificate',
    programmeOrCohort: '',
  });
  const [overrideReasonMap, setOverrideReasonMap] = useState<Record<string, string>>({});

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [clr, crd, stList] = await Promise.all([
        v16AcademicApi.getClearances(),
        v16AcademicApi.getCredentials(),
        !isLearnerOrParent ? fetchAllStudents().catch(() => []) : Promise.resolve([]),
      ]);
      setClearances(clr.clearances || []);
      setCredentials(crd.credentials || []);
      setAuditLogs(crd.auditLogs || []);
      const sArr = Array.isArray(stList) ? stList : [];
      setStudents(sArr);
      if (sArr.length > 0 && !selectedStudentId) {
        setSelectedStudentId(sArr[0].id);
        setCredForm((prev) => ({
          ...prev,
          studentId: sArr[0].id,
          programmeOrCohort: sArr[0].classGrade || 'Cohort',
        }));
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load graduation clearance and credentials.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleEvaluateClearance = async () => {
    if (!selectedStudentId) return;
    setError(null);
    try {
      await v16AcademicApi.evaluateClearance(selectedStudentId);
      setNotice('Graduation clearance status evaluated against academic, financial, asset, and document records.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleOverride = async (id: string) => {
    const reason = (overrideReasonMap[id] || '').trim();
    if (reason.length < 5) {
      setError('Enter an override reason of at least 5 characters.');
      return;
    }
    setError(null);
    try {
      await v16AcademicApi.overrideClearance(id, reason);
      setNotice('Clearance override authorized and logged in audit trail.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDraftCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await v16AcademicApi.draftCredential(credForm);
      setNotice('Credential drafted with HMAC-SHA256 signature. An authorized second officer must approve and issue it.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCredentialTransition = async (id: string, status: string) => {
    setError(null);
    try {
      await v16AcademicApi.transitionCredentialStatus(id, status, `Lifecycle transition to ${status}`);
      setNotice(`Credential transitioned to ${status}.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6 p-4 md:p-6 max-w-7xl mx-auto">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Graduation Clearance & Verified Credentials
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Multi-department graduation clearance checks, exception overrides, and HMAC-SHA256 verifiable digital credentials.
          </p>
        </div>
        {onNavigate && (
          <button
            onClick={() => onNavigate('credential-verify')}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 self-start"
          >
            <QrCode className="w-4 h-4 text-blue-600" /> Open Public QR Verification Portal
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-900 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-900 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'clearance', label: `Graduation Clearance (${clearances.length})`, icon: GraduationCap },
          { id: 'credentials', label: `Verified Credentials (${credentials.length})`, icon: Award },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as any)}
              className={`flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg transition ${
                activeTab === t.id
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 text-slate-500 text-sm gap-2">
          <RefreshCw className="w-4 h-4 animate-spin" /> Loading clearance & credential registry...
        </div>
      ) : (
        <>
          {activeTab === 'clearance' && (
            <div className="space-y-4">
              {!isLearnerOrParent && students.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-3">
                  <select
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white min-w-[240px]"
                  >
                    {students.slice(0, 60).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName || [s.firstName, s.lastName].filter(Boolean).join(' ') || s.id} ({s.classGrade})
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={handleEvaluateClearance}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
                  >
                    Run Live Clearance Check
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {clearances.map((clr) => (
                  <div key={clr.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{clr.studentName}</div>
                        <div className="text-xs text-slate-500">{clr.classGrade} · {clr.sector}</div>
                      </div>
                      <span
                        className={`text-xs font-semibold px-2.5 py-1 rounded ${
                          clr.overallStatus === 'Cleared' || clr.overallStatus === 'Approved With Override'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                        }`}
                      >
                        {clr.overallStatus}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {(clr.checklist || []).map((item: any) => (
                        <div key={item.key} className="flex items-center justify-between text-xs border-b border-slate-100 dark:border-slate-800 pb-1">
                          <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                            {item.status === 'Cleared' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-amber-500" />
                            )}
                            {item.label}
                          </span>
                          <span className="text-slate-500">{item.detail}</span>
                        </div>
                      ))}
                    </div>

                    {!isLearnerOrParent && clr.overallStatus === 'Action Required' && (
                      <div className="pt-2 flex flex-wrap gap-2">
                        <input
                          placeholder="Authorized override reason..."
                          value={overrideReasonMap[clr.id] || ''}
                          onChange={(e) => setOverrideReasonMap({ ...overrideReasonMap, [clr.id]: e.target.value })}
                          className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                        />
                        <button
                          onClick={() => handleOverride(clr.id)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-600 text-white text-xs font-semibold"
                        >
                          Approve Override
                        </button>
                      </div>
                    )}
                    {clr.overrideReason && (
                      <div className="text-xs text-amber-700 dark:text-amber-400">
                        Override logged by {clr.overriddenByName}: {clr.overrideReason}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'credentials' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-3">
                {credentials.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm text-slate-500">
                    No V16 verified credentials issued yet.
                  </div>
                ) : (
                  credentials.map((c) => (
                    <div key={c.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">{c.title}</div>
                          <div className="text-xs text-slate-500">
                            Holder: {c.holderDisplayName} · {c.credentialType} · {c.programmeOrCohort}
                          </div>
                          <div className="text-xs font-mono text-blue-600 dark:text-blue-400 mt-1">
                            Code: {c.verificationCode} · Award Date: {c.awardDate}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-xs font-semibold px-2.5 py-1 rounded ${
                              c.status === 'Issued' || c.status === 'Verified'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                                : c.status === 'Revoked'
                                ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
                                : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {c.status}
                          </span>
                          {!isLearnerOrParent && c.status === 'Draft' && (
                            <button
                              onClick={() => handleCredentialTransition(c.id, 'Issued')}
                              className="text-xs px-2.5 py-1 rounded bg-blue-600 text-white hover:bg-blue-700"
                            >
                              Approve & Issue
                            </button>
                          )}
                          {!isLearnerOrParent && (c.status === 'Issued' || c.status === 'Verified') && (
                            <button
                              onClick={() => handleCredentialTransition(c.id, 'Revoked')}
                              className="text-xs px-2.5 py-1 rounded bg-red-600 text-white hover:bg-red-700"
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Requested by: {c.requestedByName} {c.issuedByName ? `· Issued by: ${c.issuedByName}` : ''}
                      </div>
                    </div>
                  ))
                )}

                {auditLogs.length > 0 && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                    <h3 className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 text-slate-500" /> Credential Audit Trail
                    </h3>
                    {auditLogs.slice(0, 6).map((a) => (
                      <div key={a.id} className="text-xs text-slate-600 dark:text-slate-400">
                        <strong>{a.action}</strong> by {a.actorName} — {a.notes}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {!isLearnerOrParent && students.length > 0 && (
                <form onSubmit={handleDraftCredential} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 h-fit">
                  <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <FileSignature className="w-4 h-4" /> Draft Verified Credential
                  </h3>
                  <select
                    required
                    value={credForm.studentId}
                    onChange={(e) => {
                      const s = students.find((x) => x.id === e.target.value);
                      setCredForm({ ...credForm, studentId: e.target.value, programmeOrCohort: s?.classGrade || '' });
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    {students.slice(0, 60).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName || [s.firstName, s.lastName].filter(Boolean).join(' ') || s.id} ({s.classGrade})
                      </option>
                    ))}
                  </select>
                  <select
                    value={credForm.credentialType}
                    onChange={(e) => setCredForm({ ...credForm, credentialType: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    <option>Leaving Certificate</option>
                    <option>O-Level Testimonial</option>
                    <option>A-Level Testimonial</option>
                    <option>TVET Competency Certificate</option>
                    <option>Academic Transcript</option>
                    <option>Diploma</option>
                    <option>Degree</option>
                  </select>
                  <input
                    required
                    value={credForm.title}
                    onChange={(e) => setCredForm({ ...credForm, title: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                  <button type="submit" className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 text-white py-2 text-sm font-semibold">
                    Generate Signed Draft
                  </button>
                </form>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
