import React, { useEffect, useState } from 'react';
import { Award, Briefcase, Sparkles, DollarSign, Plus, CheckCircle2 } from 'lucide-react';
import {
  fetchOpportunitiesExchange,
  createOpportunityProgram,
  applyToOpportunityProgram,
  reviewOpportunityApplication,
  recordOpportunityDisbursement,
  generateOpportunityIntelligence,
  readOfflineCache,
} from '../../services/v18EcosystemApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export const OpportunitiesExchangePage: React.FC = () => {
  const { activeRole, user } = useAuth();
  const { showToast } = useToast();
  const addToast = (title: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => showToast({ type, title });
  const [data, setData] = useState<any>({
    activeSector: 'SECONDARY',
    programs: [],
    applications: [],
    disbursements: [],
    integratedLegacySources: {},
    economicSignals: [],
  });
  const [categoryFilter, setCategoryFilter] = useState('');
  const [intelReport, setIntelReport] = useState<any>(null);
  const [focusSkill, setFocusSkill] = useState('');

  // Create program form
  const [title, setTitle] = useState('');
  const [providerName, setProviderName] = useState('');
  const [category, setCategory] = useState('SCHOLARSHIP');
  const [fundingUGX, setFundingUGX] = useState('1500000');
  const [eligibility, setEligibility] = useState('');

  // Apply modal/inline state
  const [applyProgramId, setApplyProgramId] = useState('');
  const [applicantName, setApplicantName] = useState(user?.fullName || '');
  const [statement, setStatement] = useState('');

  // Disbursement form
  const [disbSponsor, setDisbSponsor] = useState('');
  const [disbAmount, setDisbAmount] = useState('500000');

  const isStaffReviewer = !['Student', 'Parent', 'Guardian'].includes(activeRole || user?.role || '');

  const loadData = async () => {
    try {
      const res = await fetchOpportunitiesExchange({ category: categoryFilter });
      setData(res);
      if (res.economicSignals?.[0]) setIntelReport(res.economicSignals[0]);
    } catch {
      const cached = readOfflineCache('opportunities_v18');
      if (cached) setData(cached.payload);
    }
  };

  useEffect(() => {
    loadData();
  }, [categoryFilter]);

  const handleCreateProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createOpportunityProgram({
        title,
        providerName,
        category,
        fundingOrStipendUGX: Number(fundingUGX || 0),
        eligibilityCriteria: eligibility,
      });
      setTitle('');
      setProviderName('');
      setEligibility('');
      addToast('Opportunity program published to Exchange.', 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyProgramId) return;
    try {
      await applyToOpportunityProgram(applyProgramId, { applicantName, statement });
      setApplyProgramId('');
      setStatement('');
      addToast('Application submitted for human review.', 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleRunIntel = async () => {
    try {
      const res = await generateOpportunityIntelligence(focusSkill);
      setIntelReport(res.intelligence);
      addToast('Explainable advisory intelligence updated (Human review mandatory).', 'info');
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleDisbursement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await recordOpportunityDisbursement({ sponsorName: disbSponsor, amountUGX: Number(disbAmount) });
      setDisbSponsor('');
      addToast('Sponsorship disbursement tranche recorded.', 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <Award className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            Opportunities Exchange & Workforce Intelligence
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Unified scholarships, sponsorships, internships, apprenticeships, competitions, and explainable opportunity recommendations (Active Sector: {data.activeSector}).
          </p>
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white"
        >
          <option value="">All Categories</option>
          {['SCHOLARSHIP', 'SPONSORSHIP', 'INTERNSHIP', 'APPRENTICESHIP', 'EMPLOYMENT', 'COMPETITION', 'EVENT', 'TEACHER_PD'].map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </header>

      {/* Explainable Intelligence Panel */}
      <section className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600" /> Explainable Opportunity & Economic Intelligence
            </h2>
            <p className="text-[11px] text-slate-500">Advisory insights only — final scholarship, admission, and hiring decisions strictly require human officer approval.</p>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={focusSkill}
              onChange={(e) => setFocusSkill(e.target.value)}
              placeholder="Optional skill focus (e.g., STEM, Solar)..."
              className="min-h-[44px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
            <button type="button" onClick={handleRunIntel} className="min-h-[44px] px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer">
              Analyze Matches
            </button>
          </div>
        </div>
        {intelReport && (
          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-2">
            <p className="font-semibold text-slate-800 dark:text-slate-200">{intelReport.summary}</p>
            <p className="text-[11px] text-slate-500">{intelReport.limitationsDisclosure}</p>
            {intelReport.recommendations?.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {intelReport.recommendations.map((r: any) => (
                  <div key={r.programId} className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <div className="flex justify-between font-bold text-slate-900 dark:text-white">
                      <span>{r.title}</span>
                      <span className="tabular-nums text-blue-600">{r.matchScore}% Match</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">{r.explanation}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-4">
          {isStaffReviewer && (
            <form onSubmit={handleCreateProgram} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-blue-600" /> Publish Opportunity Program
              </h2>
              <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Program Title" className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs" />
              <input type="text" required value={providerName} onChange={(e) => setProviderName(e.target.value)} placeholder="Sponsor / Employer / University" className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs" />
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs">
                {['SCHOLARSHIP', 'SPONSORSHIP', 'INTERNSHIP', 'APPRENTICESHIP', 'EMPLOYMENT', 'COMPETITION', 'EVENT', 'TEACHER_PD'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input type="number" value={fundingUGX} onChange={(e) => setFundingUGX(e.target.value)} placeholder="Grant / Stipend UGX" className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs tabular-nums" />
              <input type="text" value={eligibility} onChange={(e) => setEligibility(e.target.value)} placeholder="Eligibility criteria..." className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs" />
              <button type="submit" className="w-full min-h-[44px] rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer">
                Publish to Exchange
              </button>
            </form>
          )}

          {isStaffReviewer && (
            <form onSubmit={handleDisbursement} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-600" /> Record Sponsorship Disbursement
              </h2>
              <input type="text" required value={disbSponsor} onChange={(e) => setDisbSponsor(e.target.value)} placeholder="Sponsor Organization" className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs" />
              <input type="number" required value={disbAmount} onChange={(e) => setDisbAmount(e.target.value)} placeholder="Amount UGX" className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs tabular-nums" />
              <button type="submit" className="w-full min-h-[44px] rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer">
                Record Tranche
              </button>
            </form>
          )}
        </div>

        <div className="lg:col-span-2 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Active Ecosystem Opportunities ({data.programs.length})</h2>
          {data.programs.length === 0 ? (
            <div className="p-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
              No opportunities published in this category yet. Staff or partners can create a new program.
            </div>
          ) : (
            data.programs.map((p: any) => (
              <div key={p.id} className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-sm text-slate-900 dark:text-white">{p.title}</p>
                    <p className="text-xs text-slate-500">{p.providerName} {p.providerVerified ? '· Verified Partner' : ''} · {p.category}</p>
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                    UGX {Number(p.fundingOrStipendUGX || 0).toLocaleString()}
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{p.eligibilityCriteria} · Deadline: {p.deadlineDate}</p>
                {applyProgramId === p.id ? (
                  <form onSubmit={handleApply} className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <input type="text" required value={applicantName} onChange={(e) => setApplicantName(e.target.value)} placeholder="Applicant / Learner Full Name" className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs" />
                    <textarea rows={2} required value={statement} onChange={(e) => setStatement(e.target.value)} placeholder="Application statement & supporting evidence..." className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs" />
                    <div className="flex gap-2">
                      <button type="submit" className="min-h-[40px] px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer">Submit Application</button>
                      <button type="button" onClick={() => setApplyProgramId('')} className="min-h-[40px] px-4 py-1.5 rounded-lg border border-slate-300 text-xs cursor-pointer">Cancel</button>
                    </div>
                  </form>
                ) : (
                  <button type="button" onClick={() => setApplyProgramId(p.id)} className="min-h-[40px] px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer">
                    Apply / Nominate Candidate
                  </button>
                )}
              </div>
            ))
          )}

          {data.applications.length > 0 && (
            <div className="space-y-2 pt-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Applications & Human Review Queue ({data.applications.length})</h3>
              {data.applications.map((a: any) => (
                <div key={a.id} className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-xs text-slate-900 dark:text-white">{a.applicantName} → {a.programTitle}</p>
                    <p className="text-[11px] text-slate-500">Status: <strong>{a.status}</strong> · Match: {a.eligibilityMatchScore}% · {a.eligibilityExplanation}</p>
                  </div>
                  {isStaffReviewer && a.status === 'SUBMITTED' && (
                    <div className="flex gap-2 shrink-0">
                      <button type="button" onClick={() => reviewOpportunityApplication(a.id, 'AWARDED', 'Approved by committee').then(loadData)} className="min-h-[36px] px-3 py-1 rounded bg-emerald-600 text-white text-xs font-semibold cursor-pointer">Award</button>
                      <button type="button" onClick={() => reviewOpportunityApplication(a.id, 'REJECTED', 'Did not meet threshold').then(loadData)} className="min-h-[36px] px-3 py-1 rounded border border-rose-300 text-rose-700 text-xs font-semibold cursor-pointer">Decline</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
