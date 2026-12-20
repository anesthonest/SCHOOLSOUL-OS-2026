import React, { useEffect, useState } from 'react';
import {
  Landmark,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Upload,
} from 'lucide-react';
import {
  fetchAuthorityOverview,
  createAuthorityProfile,
  prepareAuthoritySubmission,
  approveAuthoritySubmission,
  fetchInteropSchemas,
  createInteropSchema,
  previewInteropImport,
  readOfflineCache,
} from '../../services/v18EcosystemApi';
import {
  fetchV19AuthorityOverview,
  prepareV19AuthoritySubmission,
  dispatchV19AuthoritySubmission,
  acknowledgeV19AuthoritySubmission,
} from '../../services/v19FrameworkApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export const AuthorityInteropPage: React.FC = () => {
  const { schoolProfile } = useAuth();
  const { showToast } = useToast();
  const addToast = (title: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => showToast({ type, title });
  const [activeTab, setActiveTab] = useState<'AUTHORITY' | 'V19_ADAPTERS' | 'INTEROP'>('AUTHORITY');
  const [loading, setLoading] = useState(true);
  const [offlineNote, setOfflineNote] = useState('');
  const [v19AuthData, setV19AuthData] = useState<any>({ countryCode: 'UG', adapters: [], submissions: [] });
  const [v19AdapterId, setV19AdapterId] = useState('');
  const [v19Period, setV19Period] = useState('2026-Term-1');

  const [authorityData, setAuthorityData] = useState<any>({ activeSector: '', countryCode: 'UG', profiles: [], submissions: [] });
  const [interopData, setInteropData] = useState<any>({ schemas: [], importJobs: [] });

  // Authority prepare form
  const [selectedProfileId, setSelectedProfileId] = useState('');
  const [reportingPeriod, setReportingPeriod] = useState('2026-Term-1');

  // New custom authority profile
  const [newAuthName, setNewAuthName] = useState('');
  const [newAuthCode, setNewAuthCode] = useState('');
  const [newAuthCountry, setNewAuthCountry] = useState('UG');

  // Interop import preview form
  const [selectedSchemaId, setSelectedSchemaId] = useState('');
  const [rowsJson, setRowsJson] = useState(
    JSON.stringify(
      [
        {
          studentCode: 'EXT-2026-901',
          fullName: 'Amara Kigozi',
          classLevel: 'Senior 2',
          academicYear: '2026',
          attendanceRate: '96%',
          subjects: ['Mathematics', 'English'],
        },
        {
          studentCode: 'EXT-2026-902',
          fullName: '',
          classLevel: 'Senior 2',
          academicYear: '2026',
          attendanceRate: '91%',
          subjects: ['Physics'],
        },
      ],
      null,
      2
    )
  );
  const [latestPreview, setLatestPreview] = useState<any>(null);

  // Create interop schema form
  const [newSchemaCode, setNewSchemaCode] = useState('');
  const [newSchemaTitle, setNewSchemaTitle] = useState('');

  const loadData = async () => {
    setLoading(true);
    setOfflineNote('');
    try {
      const [authRes, interopRes, v19Res] = await Promise.all([
        fetchAuthorityOverview(),
        fetchInteropSchemas(),
        fetchV19AuthorityOverview().catch(() => ({ countryCode: 'UG', adapters: [], submissions: [] })),
      ]);
      setAuthorityData(authRes);
      setInteropData(interopRes);
      setV19AuthData(v19Res);
      if (authRes.profiles?.length && !selectedProfileId) {
        setSelectedProfileId(authRes.profiles[0].id);
      }
      if (interopRes.schemas?.length && !selectedSchemaId) {
        setSelectedSchemaId(interopRes.schemas[0].id);
      }
      if (v19Res.adapters?.length && !v19AdapterId) {
        setV19AdapterId(v19Res.adapters[0].adapterId);
      }
    } catch {
      const cached = readOfflineCache('authority_overview');
      if (cached) {
        setAuthorityData(cached.payload);
        setOfflineNote(`Offline cache loaded (${new Date(cached.savedAt).toLocaleString()}).`);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handlePrepareSubmission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProfileId) return;
    try {
      await prepareAuthoritySubmission(selectedProfileId, reportingPeriod);
      addToast('Authority return computed live from institutional records.', 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleApproveExport = async (id: string) => {
    try {
      const res = await approveAuthoritySubmission(id);
      addToast(`Submission updated: ${res.submission.status}`, 'info');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleDownloadJson = (sub: any) => {
    const blob = new Blob([JSON.stringify(sub, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sub.authorityCode}_${sub.reportingPeriod}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await createAuthorityProfile({
        authorityName: newAuthName,
        authorityCode: newAuthCode,
        countryCode: newAuthCountry,
        countryName: newAuthCountry,
      });
      setNewAuthName('');
      setNewAuthCode('');
      if (res.profile?.id) setSelectedProfileId(res.profile.id);
      addToast('Configurable national authority profile added.', 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleCreateSchema = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await createInteropSchema({ schemaCode: newSchemaCode, title: newSchemaTitle });
      setNewSchemaCode('');
      setNewSchemaTitle('');
      if (res.schema?.id) setSelectedSchemaId(res.schema.id);
      addToast('Versioned interoperability schema registered.', 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handlePreviewImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchemaId) return;
    try {
      const parsed = JSON.parse(rowsJson);
      const res = await previewInteropImport(selectedSchemaId, parsed);
      setLatestPreview(res.previewJob);
      addToast(`Import preview completed: ${res.previewJob.validCount} valid, ${res.previewJob.invalidCount} invalid, ${res.previewJob.duplicateCount} duplicates.`, 'info');
      loadData();
    } catch (err: any) {
      addToast(err.message || 'Invalid JSON rows input', 'error');
    }
  };

  const handlePrepareV19Adapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!v19AdapterId) return;
    try {
      await prepareV19AuthoritySubmission({ adapterId: v19AdapterId, reportingPeriod: v19Period, format: 'JSON' });
      addToast('Country-aware adapter return prepared (EXPORT_READY).', 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleDispatchV19 = async (id: string) => {
    try {
      const res = await dispatchV19AuthoritySubmission(id);
      addToast(
        res.submittedToLiveApi
          ? 'Submitted via configured national authority API.'
          : 'API credentials unconfigured — status stays EXPORT_READY for manual portal upload.',
        res.submittedToLiveApi ? 'success' : 'warning'
      );
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleAcknowledgeV19 = async (id: string) => {
    try {
      await acknowledgeV19AuthoritySubmission(id, {
        decision: 'ACKNOWLEDGED',
        externalReceiptNumber: `NAT-ACK-${Date.now().toString().slice(-5)}`,
      });
      addToast('Recorded external authority acknowledgment receipt.', 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      <header className="flex flex-col gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <Landmark className="w-6 h-6 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>National Authority Reporting & Interoperability Engine</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Provider-independent statutory return generation from live DB figures & duplicate-safe schema imports ({schoolProfile?.schoolName || 'Active Institution'}).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('AUTHORITY')}
            className={`min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold border cursor-pointer ${
              activeTab === 'AUTHORITY'
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
            }`}
          >
            Authority Submissions
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('V19_ADAPTERS')}
            className={`min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold border cursor-pointer ${
              activeTab === 'V19_ADAPTERS'
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
            }`}
          >
            Country Adapters (V19)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('INTEROP')}
            className={`min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold border cursor-pointer ${
              activeTab === 'INTEROP'
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
            }`}
          >
            Interop Schemas & Import Preview
          </button>
        </div>
      </header>

      {offlineNote && (
        <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
          {offlineNote}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-sm text-slate-500">Loading Authority & Interoperability Engine...</div>
      ) : activeTab === 'AUTHORITY' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-4">
            <form onSubmit={handlePrepareSubmission} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-blue-600" /> Prepare Live Statutory Return
              </h2>
              <p className="text-xs text-slate-500">
                Figures are computed dynamically from live student, staff, attendance, and programme tables (SHA-256 checksummed).
              </p>
              <select
                value={selectedProfileId}
                onChange={(e) => setSelectedProfileId(e.target.value)}
                required
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              >
                {authorityData.profiles.map((p: any) => (
                  <option key={p.id} value={p.id}>
                    {p.authorityCode} — {p.authorityName} ({p.countryCode})
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={reportingPeriod}
                onChange={(e) => setReportingPeriod(e.target.value)}
                placeholder="Reporting Period (e.g. 2026-Term-1)"
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
              <button type="submit" className="w-full min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
                Compute & Validate Return
              </button>
            </form>

            <form onSubmit={handleCreateProfile} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-blue-600" /> Add National Authority Profile
              </h3>
              <input
                type="text"
                required
                value={newAuthName}
                onChange={(e) => setNewAuthName(e.target.value)}
                placeholder="Authority Name (e.g. Ministry of Education)"
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={newAuthCode}
                  onChange={(e) => setNewAuthCode(e.target.value)}
                  placeholder="Code (e.g. MOES-TZ)"
                  className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 uppercase"
                />
                <input
                  type="text"
                  required
                  value={newAuthCountry}
                  onChange={(e) => setNewAuthCountry(e.target.value.toUpperCase())}
                  placeholder="Country Code"
                  maxLength={3}
                  className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 uppercase"
                />
              </div>
              <button type="submit" className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer">
                Save Configurable Profile
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Prepared & Approved Authority Returns</h2>
            {authorityData.submissions.length === 0 ? (
              <div className="p-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                No authority submissions generated yet. Select an authority profile to compute a validated return.
              </div>
            ) : (
              authorityData.submissions.map((sub: any) => (
                <article key={sub.id} className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                        {sub.authorityName} ({sub.authorityCode})
                      </h3>
                      <p className="text-xs text-slate-500">Period: {sub.reportingPeriod} · Sector: {sub.sector}</p>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded border ${
                        sub.status === 'SUBMITTED'
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200'
                          : sub.status === 'EXPORT_ONLY'
                          ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200'
                          : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200'
                      }`}
                    >
                      {sub.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span className="text-slate-500 block">Learners</span>
                      <strong className="text-slate-900 dark:text-white">{sub.computedPayload?.totalLearners}</strong>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span className="text-slate-500 block">Staff Count</span>
                      <strong className="text-slate-900 dark:text-white">{sub.computedPayload?.staffCount}</strong>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span className="text-slate-500 block">Attendance Rate</span>
                      <strong className="text-slate-900 dark:text-white">
                        {sub.computedPayload?.attendanceRatePercent !== null ? `${sub.computedPayload?.attendanceRatePercent}%` : 'No Records'}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span className="text-slate-500 block">Subjects</span>
                      <strong className="text-slate-900 dark:text-white">{sub.computedPayload?.subjectOfferingsCount}</strong>
                    </div>
                  </div>

                  {sub.submittedNote && (
                    <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 p-2.5 rounded-lg border border-amber-200 dark:border-amber-800">
                      {sub.submittedNote}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-[10px] font-mono text-slate-400 truncate max-w-xs">SHA-256: {sub.checksumSha256}</span>
                    <div className="flex gap-2">
                      {(sub.status === 'VALIDATED' || sub.status === 'DRAFT') && (
                        <button
                          type="button"
                          onClick={() => handleApproveExport(sub.id)}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve & Finalize
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDownloadJson(sub)}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" /> Export JSON Package
                      </button>
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      ) : activeTab === 'V19_ADAPTERS' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handlePrepareV19Adapter} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 h-fit">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Country-Aware Authority Adapters ({v19AuthData.countryCode})
            </h2>
            <p className="text-xs text-slate-500">
              Prepares validated JSON/CSV exports per national framework. Unconfigured government APIs report PROVIDER_UNCONFIGURED instead of fabricating delivery.
            </p>
            <select
              value={v19AdapterId}
              onChange={(e) => setV19AdapterId(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            >
              {(v19AuthData.adapters || []).map((a: any) => (
                <option key={a.adapterId} value={a.adapterId}>
                  {a.countryCode} · {a.systemName} ({a.authorityName})
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={v19Period}
              onChange={(e) => setV19Period(e.target.value)}
              placeholder="Reporting Period"
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
            <button type="submit" className="w-full min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
              Prepare Adapter Export
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {(v19AuthData.submissions || []).length === 0 ? (
              <div className="p-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                No V19 country adapter submissions prepared yet.
              </div>
            ) : (
              (v19AuthData.submissions || []).map((sub: any) => (
                <article key={sub.id} className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                        {sub.systemName} ({sub.countryCode})
                      </h3>
                      <p className="text-slate-500">{sub.authorityName} · Period: {sub.reportingPeriod}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-bold text-[10px]">
                        {sub.status}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-bold text-[10px]">
                        {sub.providerStatus}
                      </span>
                    </div>
                  </div>
                  {sub.statusMessage && (
                    <p className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300">
                      {sub.statusMessage}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleDispatchV19(sub.id)}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                    >
                      Attempt API Dispatch
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadJson(sub)}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                    >
                      Export JSON
                    </button>
                    {sub.status !== 'ACKNOWLEDGED' && (
                      <button
                        type="button"
                        onClick={() => handleAcknowledgeV19(sub.id)}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                      >
                        Record Manual Portal Acknowledgment
                      </button>
                    )}
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            <form onSubmit={handlePreviewImport} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Upload className="w-4 h-4 text-blue-600" /> Non-Mutating Schema Import & Duplicate Preview
              </h2>
              <select
                value={selectedSchemaId}
                onChange={(e) => setSelectedSchemaId(e.target.value)}
                required
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              >
                {interopData.schemas.map((sc: any) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.schemaCode} v{sc.version} — {sc.title} ({sc.sector})
                  </option>
                ))}
              </select>
              <textarea
                rows={7}
                value={rowsJson}
                onChange={(e) => setRowsJson(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
              <button type="submit" className="w-full min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
                Run Schema Validation & Duplicate Preview
              </button>
            </form>

            <form onSubmit={handleCreateSchema} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Register Interoperability Schema</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={newSchemaCode}
                  onChange={(e) => setNewSchemaCode(e.target.value)}
                  placeholder="Schema Code (e.g. RW-NESA-SEC)"
                  className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 uppercase"
                />
                <input
                  type="text"
                  required
                  value={newSchemaTitle}
                  onChange={(e) => setNewSchemaTitle(e.target.value)}
                  placeholder="Schema Description"
                  className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <button type="submit" className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer">
                Create Versioned Schema
              </button>
            </form>
          </div>

          <div className="space-y-4">
            {latestPreview && (
              <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-blue-500/40 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Latest Import Validation Report</h3>
                  <span className="text-xs font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{latestPreview.status}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                  <div className="p-2.5 rounded bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300">
                    Valid: <strong>{latestPreview.validCount}</strong>
                  </div>
                  <div className="p-2.5 rounded bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300">
                    Invalid: <strong>{latestPreview.invalidCount}</strong>
                  </div>
                  <div className="p-2.5 rounded bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300">
                    Duplicates: <strong>{latestPreview.duplicateCount}</strong>
                  </div>
                </div>
                {latestPreview.invalidRows?.length > 0 && (
                  <div className="text-xs text-rose-700 dark:text-rose-300 space-y-1">
                    <p className="font-bold flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Validation Errors:</p>
                    {latestPreview.invalidRows.map((ir: any) => (
                      <p key={ir.index}>Row #{ir.index + 1}: {ir.errors.join(', ')}</p>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Active Versioned National Schemas ({interopData.schemas.length})</h3>
              <div className="space-y-2">
                {interopData.schemas.map((sc: any) => (
                  <div key={sc.id} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
                    <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                      <span>{sc.schemaCode} · v{sc.version}</span>
                      <span className="text-slate-500">{sc.countryCode} / {sc.sector}</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400 mt-0.5">{sc.title}</p>
                    <p className="text-[11px] font-mono text-slate-500 mt-1">Required: {sc.requiredFields?.join(', ')}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
