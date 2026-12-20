import React, { useEffect, useState } from 'react';
import { BadgeCheck, Building2, FileText, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { useToast } from '../../context/ToastContext';
import { useLocalization } from '../../context/LocalizationContext';
import {
  fetchV19VerificationOverview,
  reviewV19Verification,
  submitV19Verification,
} from '../../services/v19FrameworkApi';

export const InstitutionVerificationPage: React.FC = () => {
  const { showSuccess, showError } = useToast();
  const { t } = useLocalization();

  const [own, setOwn] = useState<any>(null);
  const [queue, setQueue] = useState<any[]>([]);
  const [isVerifier, setIsVerifier] = useState(false);
  const [loadError, setLoadError] = useState<string>('');

  const [regNo, setRegNo] = useState('');
  const [authority, setAuthority] = useState('');
  const [docType, setDocType] = useState('MINISTRY_REGISTRATION_CERT');
  const [submitting, setSubmitting] = useState(false);

  const [reviewNote, setReviewNote] = useState('');
  const [accessReason, setAccessReason] = useState('Document verification audit');

  const loadOverview = async () => {
    setLoadError('');
    try {
      const res = await fetchV19VerificationOverview();
      setOwn(res.ownVerification || null);
      setQueue(res.reviewQueue || []);
      setIsVerifier(Boolean(res.isPlatformVerifier));
    } catch (err: any) {
      const msg = err.message || 'Failed to load verification overview';
      setLoadError(msg);
      showError(msg);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleSubmitDocs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await submitV19Verification({
        registrationNumber: regNo,
        issuingAuthority: authority,
        documentType: docType,
      });
      showSuccess('Verification documents submitted for independent review.');
      setRegNo('');
      setAuthority('');
      loadOverview();
    } catch (err: any) {
      showError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewAction = async (id: string, targetStatus: string) => {
    try {
      await reviewV19Verification(id, {
        targetStatus,
        reviewNote: reviewNote || `Transitioned to ${targetStatus}`,
        accessReason,
      });
      showSuccess(`Institution verification transitioned to ${targetStatus}`);
      loadOverview();
    } catch (err: any) {
      showError(err.message);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-10">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
          <BadgeCheck className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>{t('nav.institutionVerification', 'Global Institutional Identity & Verification')}</span>
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
          Submit institutional identity documentation for independent SchoolSoul Network verification. Self-verification is strictly disabled.
        </p>
      </div>

      {loadError && (
        <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-800 dark:text-rose-200">
          <span>{loadError}</span>
          <Button size="sm" variant="secondary" onClick={loadOverview} className="min-h-[38px]">
            Retry Loading
          </Button>
        </div>
      )}

      {/* Explicit Accreditation Distinction */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          {t('verification.govtDisclaimer')}
        </p>
      </div>

      {/* Own Institution Status Card */}
      {own && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Building2 className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{own.schoolName}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Country: {own.countryCode} · Sector: {own.operatingSector}
                </p>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs font-bold px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100">
                Network Status: {own.status}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Govt Accreditation: {own.officialGovernmentAccreditation}
              </p>
            </div>
          </div>

          {own.documents?.length > 0 && (
            <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">Submitted Evidence ({own.documents.length})</p>
              {own.documents.map((d: any) => (
                <div key={d.id} className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2">
                  <FileText className="w-3.5 h-3.5 text-slate-400" />
                  <span><strong>{d.documentType}</strong> — Ref: {d.documentReference} ({d.issuingAuthority})</span>
                </div>
              ))}
            </div>
          )}

          {Array.isArray(own.history) && own.history.length > 0 && (
            <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">Verification History ({own.history.length})</p>
              <div className="space-y-1.5">
                {own.history.map((entry: any, idx: number) => (
                  <div key={entry.id || idx} className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950 rounded-lg px-3 py-2 border border-slate-200 dark:border-slate-800">
                    <span>
                      <strong className="text-slate-800 dark:text-slate-200">{entry.status || entry.action}</strong>
                      {entry.note ? ` — ${entry.note}` : ''}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {entry.actor || 'System'}{entry.timestamp ? ` · ${new Date(entry.timestamp).toLocaleDateString()}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Submission Form */}
      {(!own || ['UNVERIFIED', 'REJECTED'].includes(own.status)) && (
        <form onSubmit={handleSubmitDocs} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Submit Identity & Registration Evidence</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Select
              label="Document Category"
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              options={[
                { value: 'MINISTRY_REGISTRATION_CERT', label: 'Ministry Registration Certificate' },
                { value: 'CHARTER_LICENSE', label: 'University Charter / TVET License' },
                { value: 'AUTHORITY_LETTER', label: 'Signed Authority Confirmation Letter' },
              ]}
            />
            <Input label="Registration / License Number" value={regNo} onChange={(e) => setRegNo(e.target.value)} required placeholder="e.g. MOES/REG/2026/001" />
            <Input label="Issuing National Authority" value={authority} onChange={(e) => setAuthority(e.target.value)} required placeholder="e.g. Ministry of Education" />
          </div>
          <Button type="submit" disabled={submitting} className="min-h-[44px]">
            {submitting ? 'Submitting...' : 'Submit for Independent Review'}
          </Button>
        </form>
      )}

      {/* Platform Authority Review Queue */}
      {isVerifier && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Platform Authority Verification Oversight Queue ({queue.length})</span>
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Audit Access Reason (Mandatory)" value={accessReason} onChange={(e) => setAccessReason(e.target.value)} />
            <Input label="Reviewer Note" value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} placeholder="Verified documents against national registry" />
          </div>
          <div className="space-y-3">
            {queue.map((item) => (
              <div key={item.id} className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <p className="font-bold text-sm text-slate-900 dark:text-slate-100">
                    {item.schoolName} ({item.countryCode} · {item.operatingSector})
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Status: <strong>{item.status}</strong> · Docs: {item.documents?.length || 0}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {item.status === 'SUBMITTED_FOR_VERIFICATION' && (
                    <Button size="sm" variant="secondary" onClick={() => handleReviewAction(item.id, 'UNDER_REVIEW')} className="min-h-[40px]">
                      Begin Review
                    </Button>
                  )}
                  {item.status === 'UNDER_REVIEW' && (
                    <>
                      <Button size="sm" onClick={() => handleReviewAction(item.id, 'VERIFIED')} className="min-h-[40px]">Verify Identity</Button>
                      <Button size="sm" variant="secondary" onClick={() => handleReviewAction(item.id, 'REJECTED')} className="min-h-[40px]">Reject</Button>
                    </>
                  )}
                  {item.status === 'VERIFIED' && (
                    <Button size="sm" variant="secondary" onClick={() => handleReviewAction(item.id, 'SUSPENDED')} className="min-h-[40px]">Suspend</Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
