import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  ShieldCheck,
  FileCheck2,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Fingerprint,
  UserCheck,
  RefreshCw,
} from 'lucide-react';
import {
  fetchMobilityTransfers,
  createTransferPackage,
  recordTransferConsent,
  releaseAndSignTransfer,
  verifyTransferPackageSignature,
  executeTransferReceiveAction,
  readOfflineCache,
} from '../../services/v18EcosystemApi';
import {
  fetchV19MobilityCases,
  createV19MobilityCase,
  approveV19MobilityCase,
} from '../../services/v19FrameworkApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export const StudentMobilityPage: React.FC = () => {
  const { schoolProfile } = useAuth();
  const { showToast } = useToast();
  const addToast = (title: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => showToast({ type, title });
  const [loading, setLoading] = useState(true);
  const [offlineNote, setOfflineNote] = useState('');
  const [transfers, setTransfers] = useState<any[]>([]);
  const [eligibleStudents, setEligibleStudents] = useState<any[]>([]);
  const [partnerInstitutions, setPartnerInstitutions] = useState<any[]>([]);
  const [selectedPkgId, setSelectedPkgId] = useState('');

  // Step 1 form state
  const [studentId, setStudentId] = useState('');
  const [destSchoolId, setDestSchoolId] = useState('');
  const [destSchoolName, setDestSchoolName] = useState('');
  const [destSector, setDestSector] = useState('SECONDARY');
  const [destCountry, setDestCountry] = useState('UG');

  // Step 2-3 consent form state
  const [academicConsent, setAcademicConsent] = useState(false);
  const [consentActor, setConsentActor] = useState('');
  const [financeConsent, setFinanceConsent] = useState(false);
  const [medicalConsent, setMedicalConsent] = useState(false);
  const [safeguardingConsent, setSafeguardingConsent] = useState(false);

  // Verification output
  const [verifyResult, setVerifyResult] = useState<any>(null);

  // V19 Cross-Border Mobility 2.0 state
  const [xbCases, setXbCases] = useState<any[]>([]);
  const [xbStudentName, setXbStudentName] = useState('');
  const [xbSourceCountry, setXbSourceCountry] = useState('UG');
  const [xbDestCountry, setXbDestCountry] = useState('KE');
  const [xbDestSchool, setXbDestSchool] = useState('');
  const [xbConsentChecked, setXbConsentChecked] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setOfflineNote('');
    try {
      const [res, xbRes] = await Promise.all([
        fetchMobilityTransfers(),
        fetchV19MobilityCases().catch(() => ({ cases: [] })),
      ]);
      setTransfers(res.transfers || []);
      setEligibleStudents(res.eligibleStudents || []);
      setPartnerInstitutions(res.partnerInstitutions || []);
      setXbCases(xbRes.cases || []);
      if (res.eligibleStudents?.length && !studentId) {
        setStudentId(res.eligibleStudents[0].id);
      }
      if (res.transfers?.length && !selectedPkgId) {
        setSelectedPkgId(res.transfers[0].id);
      }
    } catch {
      const cached = readOfflineCache('mobility_transfers');
      if (cached) {
        setTransfers(cached.payload.transfers || []);
        setEligibleStudents(cached.payload.eligibleStudents || []);
        setPartnerInstitutions(cached.payload.partnerInstitutions || []);
        setOfflineNote(`Offline cache loaded (${new Date(cached.savedAt).toLocaleString()}).`);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const selectedPkg = transfers.find((t) => t.id === selectedPkgId) || transfers[0] || null;

  useEffect(() => {
    if (selectedPkg) {
      setAcademicConsent(Boolean(selectedPkg.consents?.guardianOrStudentAcademicConsent));
      setConsentActor(selectedPkg.consents?.consentActorName || '');
      setFinanceConsent(Boolean(selectedPkg.consents?.financeBalanceConsent));
      setMedicalConsent(Boolean(selectedPkg.consents?.medicalRecordsConsent));
      setSafeguardingConsent(Boolean(selectedPkg.consents?.safeguardingConsent));
      setVerifyResult(null);
    }
  }, [selectedPkg?.id]);

  const handleSelectDestPreset = (id: string) => {
    setDestSchoolId(id);
    const match = partnerInstitutions.find((i) => i.id === id);
    if (match) {
      setDestSchoolName(match.schoolName);
      setDestSector(match.operatingSector);
      setDestCountry(match.countryCode || 'UG');
    }
  };

  const handleCreateTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await createTransferPackage({
        studentId,
        destinationSchoolId: destSchoolId || undefined,
        destinationSchoolName: destSchoolName.trim(),
        destinationSector: destSector,
        destinationCountryCode: destCountry,
      });
      setSelectedPkgId(res.transferPackage.id);
      setDestSchoolName('');
      addToast(`Transfer package ${res.transferPackage.transferCode} initialized (Step 1).`, 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleRecordConsent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPkg) return;
    try {
      await recordTransferConsent(selectedPkg.id, {
        guardianOrStudentAcademicConsent: academicConsent,
        consentActorName: consentActor,
        financeBalanceConsent: financeConsent,
        medicalRecordsConsent: medicalConsent,
        safeguardingConsent,
      });
      addToast('Guardian/Student academic & separate sensitive consent recorded.', 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleReleaseAndSign = async () => {
    if (!selectedPkg) return;
    try {
      await releaseAndSignTransfer(selectedPkg.id);
      addToast('Executive release approved & package signed with HMAC-SHA256.', 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleVerifySignature = async () => {
    if (!selectedPkg) return;
    try {
      const res = await verifyTransferPackageSignature(selectedPkg.id);
      setVerifyResult(res);
      addToast(res.valid ? 'Package HMAC-SHA256 signature verified intact.' : 'Tamper alert: signature mismatch.', res.valid ? 'success' : 'error');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleReceiveAction = async (action: 'CHECK_DUPLICATES_AND_PREVIEW' | 'ACCEPT_AND_ENROLL' | 'REJECT') => {
    if (!selectedPkg) return;
    try {
      const res = await executeTransferReceiveAction(selectedPkg.id, action);
      addToast(
        action === 'CHECK_DUPLICATES_AND_PREVIEW'
          ? 'Duplicate check & non-mutating field mapping preview ready.'
          : action === 'ACCEPT_AND_ENROLL'
          ? 'Transfer accepted into receiving admissions queue. Source student history preserved intact.'
          : 'Transfer package marked rejected.',
        'success'
      );
      if (res.transferPackage) loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleCreateXbCase = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createV19MobilityCase({
        transferPackageId: selectedPkg?.consents?.guardianOrStudentAcademicConsent ? selectedPkg.id : undefined,
        studentName: xbStudentName.trim() || selectedPkg?.studentName || 'Cross-Border Applicant',
        sourceCountry: xbSourceCountry,
        destinationCountry: xbDestCountry,
        destinationSchoolName: xbDestSchool.trim() || 'Receiving International Partner',
        guardianConsentConfirmed: xbConsentChecked,
      });
      setXbStudentName('');
      setXbDestSchool('');
      setXbConsentChecked(false);
      addToast('Cross-border Mobility 2.0 equivalency case created.', 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleApproveXbCase = async (id: string) => {
    try {
      await approveV19MobilityCase(id);
      addToast('Cross-border admission approved; source academic history preserved intact.', 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const workflowSteps = [
    '1. Initiate Package & Compatibility Check',
    '2-3. Guardian Academic & Separate Sensitive Consent',
    '4-6. Executive Release & HMAC-SHA256 Signing',
    '7-9. Signature Verify, Duplicate Check & Mapping Preview',
    '10-11. Receiving Enrollment (Source Preserved Intact)',
  ];

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <ArrowLeftRight className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            Student Mobility & Academic Record Portability
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Consent-gated, cryptographically signed student transfer packages preserving source history at {schoolProfile?.schoolName || 'Active Institution'}.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="min-h-[44px] px-4 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" /> Refresh Transfers
        </button>
      </header>

      {offlineNote && (
        <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
          {offlineNote}
        </div>
      )}

      {/* Workflow Stage Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
        {workflowSteps.map((label, idx) => {
          const stepThreshold = idx === 0 ? 1 : idx === 1 ? 3 : idx === 2 ? 6 : idx === 3 ? 9 : 11;
          const reached = selectedPkg && selectedPkg.currentStep >= stepThreshold;
          return (
            <div
              key={label}
              className={`p-3 rounded-xl border text-[11px] font-semibold ${
                reached
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              {label}
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Create Draft & Package Queue */}
        <div className="space-y-4">
          <form onSubmit={handleCreateTransfer} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Step 1: Initiate Transfer Package</h2>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Learner / Student</label>
              <select
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                required
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              >
                {eligibleStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.currentClass})
                  </option>
                ))}
              </select>
            </div>
            {partnerInstitutions.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Known Ecosystem Institution (Optional)</label>
                <select
                  value={destSchoolId}
                  onChange={(e) => handleSelectDestPreset(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="">-- Enter Custom Receiving Institution --</option>
                  {partnerInstitutions.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.schoolName} ({inst.operatingSector})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <input
              type="text"
              required
              value={destSchoolName}
              onChange={(e) => setDestSchoolName(e.target.value)}
              placeholder="Receiving Institution Name"
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
            <div className="grid grid-cols-[1fr_5.5rem] gap-2">
              <select
                value={destSector}
                onChange={(e) => setDestSector(e.target.value)}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="PRIMARY">PRIMARY</option>
                <option value="SECONDARY">SECONDARY</option>
                <option value="HIGHER_EDUCATION">HIGHER_EDUCATION</option>
              </select>
              <input
                type="text"
                value={destCountry}
                onChange={(e) => setDestCountry(e.target.value.toUpperCase())}
                placeholder="Country (e.g. UG)"
                maxLength={3}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 uppercase"
              />
            </div>
            <button type="submit" className="w-full min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
              Generate Draft Transfer Package
            </button>
          </form>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Transfer Queue ({transfers.length})</h3>
            {loading ? (
              <p className="text-xs text-slate-500 py-4">Loading packages...</p>
            ) : transfers.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No transfer packages initialized yet.</p>
            ) : (
              transfers.map((pkg) => (
                <button
                  key={pkg.id}
                  type="button"
                  onClick={() => setSelectedPkgId(pkg.id)}
                  className={`w-full text-left p-3 rounded-lg border min-h-[44px] transition-colors cursor-pointer ${
                    selectedPkg?.id === pkg.id
                      ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-500 text-slate-900 dark:text-white'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs truncate">{pkg.studentName}</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800">{pkg.status}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">
                    {pkg.transferCode} → {pkg.destinationSchoolName}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Right 2 Columns: Active Transfer Package Inspection & Execution */}
        <div className="lg:col-span-2 space-y-5">
          {!selectedPkg ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
              Select or initiate a student transfer package to manage consents, signing, and portability.
            </div>
          ) : (
            <>
              {/* Package Summary & Sector Compatibility */}
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">{selectedPkg.studentName}</h2>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                        {selectedPkg.transferCode}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {selectedPkg.sourceSchoolName} ({selectedPkg.sourceSector} · {selectedPkg.sourceClassOrLevel}) → {selectedPkg.destinationSchoolName} ({selectedPkg.destinationSector})
                    </p>
                  </div>
                  <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                    Step {selectedPkg.currentStep}/11 · {selectedPkg.status}
                  </span>
                </div>

                {/* Cross-Sector Compatibility Box */}
                <div
                  className={`p-3.5 rounded-lg border text-xs space-y-1 ${
                    selectedPkg.compatibilityEvaluation?.status === 'SAME_SECTOR_COMPATIBLE'
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                      : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <div className="font-bold flex items-center gap-2">
                    {selectedPkg.compatibilityEvaluation?.status === 'SAME_SECTOR_COMPATIBLE' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    )}
                    <span>Compatibility: {selectedPkg.compatibilityEvaluation?.status}</span>
                  </div>
                  <p>Recommended Placement: <strong>{selectedPkg.compatibilityEvaluation?.recommendedPlacement}</strong></p>
                  <p className="opacity-90">{selectedPkg.compatibilityEvaluation?.notes}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs tabular-nums">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">Attendance Rate</span>
                    <strong className="text-sm text-slate-900 dark:text-white">{selectedPkg.academicSnapshot?.attendanceRatePercent}%</strong>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">Verified Credentials</span>
                    <strong className="text-sm text-slate-900 dark:text-white">{selectedPkg.academicSnapshot?.credentialsCount ?? 0}</strong>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">Fee Balance Portability</span>
                    <strong className="text-sm text-slate-900 dark:text-white">
                      {selectedPkg.consents?.financeBalanceConsent
                        ? `UGX ${(selectedPkg.sensitiveIncluded?.feeBalanceUGX ?? 0).toLocaleString()}`
                        : 'Withheld (Separate Consent Required)'}
                    </strong>
                  </div>
                </div>
              </section>

              {/* Steps 2-3: Consent Gate */}
              <form onSubmit={handleRecordConsent} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-blue-600" />
                  Steps 2–3: Consent Gate & Separate Sensitive Data Control
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 min-h-[44px] cursor-pointer p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <input
                      type="checkbox"
                      checked={academicConsent}
                      onChange={(e) => setAcademicConsent(e.target.checked)}
                      className="w-4 h-4"
                    />
                    Guardian / Adult Student Academic Consent (Required)
                  </label>
                  <input
                    type="text"
                    value={consentActor}
                    onChange={(e) => setConsentActor(e.target.value)}
                    placeholder="Consented By (Guardian / Student Full Name)"
                    className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 min-h-[44px] cursor-pointer">
                    <input type="checkbox" checked={financeConsent} onChange={(e) => setFinanceConsent(e.target.checked)} className="w-4 h-4" />
                    Separate Finance Balance Consent
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 min-h-[44px] cursor-pointer">
                    <input type="checkbox" checked={medicalConsent} onChange={(e) => setMedicalConsent(e.target.checked)} className="w-4 h-4" />
                    Separate Medical Notes Consent
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 min-h-[44px] cursor-pointer">
                    <input type="checkbox" checked={safeguardingConsent} onChange={(e) => setSafeguardingConsent(e.target.checked)} className="w-4 h-4" />
                    Separate Safeguarding Consent
                  </label>
                </div>
                <button type="submit" className="min-h-[44px] px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
                  Save & Lock Consent Preferences
                </button>
              </form>

              {/* Steps 4-11: Signing, Verification & Receiving */}
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Lock className="w-4 h-4 text-blue-600" />
                  Steps 4–11: Executive Release, HMAC-SHA256 Verification & Receiving Preview
                </h3>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleReleaseAndSign}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" /> Executive Release & Sign
                  </button>
                  <button
                    type="button"
                    onClick={handleVerifySignature}
                    className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Fingerprint className="w-4 h-4" /> Verify HMAC Signature
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReceiveAction('CHECK_DUPLICATES_AND_PREVIEW')}
                    className="min-h-[44px] px-4 py-2 rounded-lg border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileCheck2 className="w-4 h-4" /> Duplicate Check & Mapping Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReceiveAction('ACCEPT_AND_ENROLL')}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Accept & Enroll (Preserve Source)
                  </button>
                </div>

                {selectedPkg.packageSignature && (
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-mono break-all space-y-1">
                    <p><span className="text-slate-500">Payload SHA-256:</span> {selectedPkg.payloadHash}</p>
                    <p><span className="text-slate-500">HMAC-SHA256:</span> {selectedPkg.packageSignature}</p>
                  </div>
                )}

                {verifyResult && (
                  <div className={`p-3 rounded-lg border text-xs font-semibold ${verifyResult.valid ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 text-emerald-800 dark:text-emerald-300' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>
                    Signature Check: {verifyResult.valid ? 'AUTHENTIC & UNMODIFIED' : 'TAMPER DETECTED'}
                  </div>
                )}

                {selectedPkg.fieldMappingPreview && (
                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Non-Mutating Receiving Mapping Preview (Duplicate Matches: {selectedPkg.duplicateCheckResult?.potentialMatchesCount ?? 0})
                    </p>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                            <th className="py-1.5 pr-3">Source Field</th>
                            <th className="py-1.5 pr-3">Receiving Field</th>
                            <th className="py-1.5">Value</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedPkg.fieldMappingPreview.map((row: any) => (
                            <tr key={row.sourceField} className="border-b border-slate-100 dark:border-slate-800/60">
                              <td className="py-1.5 pr-3 font-mono">{row.sourceField}</td>
                              <td className="py-1.5 pr-3 font-mono">{row.targetField}</td>
                              <td className="py-1.5">{row.sampleValue}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>

      {/* V19.0 Cross-Border Academic Mobility 2.0 Panel */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Cross-Border Academic Mobility 2.0 (Subject, Credit &amp; Language Compatibility)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Consent-gated international transfer evaluation checking subject equivalency, instruction language bridges, and non-destructive admissions creation.
            </p>
          </div>
          <span className="text-[11px] font-mono px-2.5 py-1 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
            {xbCases.length} Cross-Border Cases
          </span>
        </div>

        <form onSubmit={handleCreateXbCase} className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">Student Name</label>
            <input
              type="text"
              value={xbStudentName}
              onChange={(e) => setXbStudentName(e.target.value)}
              placeholder={selectedPkg?.studentName || 'Applicant Full Name'}
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">Source Country</label>
            <select
              value={xbSourceCountry}
              onChange={(e) => setXbSourceCountry(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            >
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
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">Destination Country</label>
            <select
              value={xbDestCountry}
              onChange={(e) => setXbDestCountry(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="KE">Kenya (KE)</option>
              <option value="UG">Uganda (UG)</option>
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
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">Receiving School</label>
            <input
              type="text"
              value={xbDestSchool}
              onChange={(e) => setXbDestSchool(e.target.value)}
              placeholder="Receiving Institution"
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
              <input type="checkbox" checked={xbConsentChecked} onChange={(e) => setXbConsentChecked(e.target.checked)} className="w-4 h-4" />
              Guardian Consent Verified
            </label>
            <button type="submit" className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer">
              Evaluate Cross-Border Case
            </button>
          </div>
        </form>

        {xbCases.length > 0 && (
          <div className="space-y-3 pt-2">
            {xbCases.map((c: any) => (
              <div key={c.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">{c.studentName}</span>{' '}
                    <span className="font-mono text-[11px] text-slate-500">({c.caseNumber})</span>
                    <span className="text-slate-500 ml-2">
                      {c.sourceCountry} → {c.destinationCountry} · {c.destinationSchoolName}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 font-bold text-[10px]">
                      {c.status}
                    </span>
                    {c.status !== 'APPROVED_FOR_CROSS_BORDER_ADMISSION' && (
                      <button
                        type="button"
                        onClick={() => handleApproveXbCase(c.id)}
                        className="min-h-[36px] px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                      >
                        Approve Cross-Border Admission
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  {c.compatibilityCheck?.languageNote} · Alignment: <strong>{c.compatibilityCheck?.curriculumAlignmentStatus}</strong>
                </p>
                {Array.isArray(c.subjectCreditMappings) && (
                  <div className="flex flex-wrap gap-2">
                    {c.subjectCreditMappings.map((sm: any, i: number) => (
                      <span key={i} className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px]">
                        {sm.sourceSubject} → {sm.targetSubject} ({sm.equivalencyStatus})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
