import React, { useState } from 'react';
import { QrCode, Search, ShieldCheck, ShieldX, AlertTriangle } from 'lucide-react';
import { v16AcademicApi } from '../services/v16AcademicApi';

export const CredentialVerifyPage: React.FC = () => {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setLoading(true);
    try {
      const res = await v16AcademicApi.verifyCredentialPublic(code.trim());
      setResult(res);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto p-4 md:p-8 space-y-6">
      <div className="text-center space-y-2">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400">
          <QrCode className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Public Credential Verification Registry
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Verify institutional certificates, testimonials, diplomas, and transcripts via verification code. Only essential public authenticity fields are displayed.
        </p>
      </div>

      <form onSubmit={handleVerify} className="flex flex-col sm:flex-row gap-2">
        <input
          required
          placeholder="Enter Verification Code (e.g. SS-2026-XXXXXXXX)"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm font-mono text-slate-900 dark:text-white"
        />
        <button
          type="submit"
          disabled={loading}
          className="px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2"
        >
          <Search className="w-4 h-4" /> {loading ? 'Checking...' : 'Verify'}
        </button>
      </form>

      {result && (
        <div
          className={`rounded-2xl border p-6 space-y-4 ${
            result.verified
              ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30'
              : result.status === 'Suspended'
              ? 'border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30'
              : 'border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30'
          }`}
        >
          <div className="flex items-center gap-3">
            {result.verified ? (
              <ShieldCheck className="w-8 h-8 text-emerald-600" />
            ) : result.status === 'Suspended' ? (
              <AlertTriangle className="w-8 h-8 text-amber-600" />
            ) : (
              <ShieldX className="w-8 h-8 text-red-600" />
            )}
            <div>
              <div className="text-lg font-bold text-slate-900 dark:text-white">
                {result.verified ? 'Authentic Verified Credential' : `Verification Failed (${result.status || 'Not Found'})`}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">{result.message}</div>
            </div>
          </div>

          {result.institutionName && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-200/70 dark:border-slate-800 text-sm">
              <div>
                <div className="text-xs text-slate-500">Issuing Institution</div>
                <div className="font-semibold text-slate-900 dark:text-white">{result.institutionName}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Holder Name</div>
                <div className="font-semibold text-slate-900 dark:text-white">{result.holderDisplayName}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Credential Type & Title</div>
                <div className="font-semibold text-slate-900 dark:text-white">{result.credentialType} — {result.title}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Programme / Cohort & Award Date</div>
                <div className="font-semibold text-slate-900 dark:text-white">{result.programmeOrCohort} · {result.awardDate}</div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
