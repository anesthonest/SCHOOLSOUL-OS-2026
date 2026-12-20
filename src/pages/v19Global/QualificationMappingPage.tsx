import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, FileCheck, Scale, ShieldAlert } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { useToast } from '../../context/ToastContext';
import { useLocalization } from '../../context/LocalizationContext';
import {
  evaluateV19QualificationMapping,
  fetchV19QualificationFrameworks,
  fetchV19QualificationMappings,
  reviewV19QualificationMapping,
} from '../../services/v19FrameworkApi';

const COUNTRY_OPTIONS = [
  { value: 'UG', label: 'Uganda (UG)' },
  { value: 'KE', label: 'Kenya (KE)' },
  { value: 'TZ', label: 'Tanzania (TZ)' },
  { value: 'RW', label: 'Rwanda (RW)' },
  { value: 'BI', label: 'Burundi (BI)' },
  { value: 'CD', label: 'DR Congo (CD)' },
  { value: 'SS', label: 'South Sudan (SS)' },
  { value: 'ET', label: 'Ethiopia (ET)' },
  { value: 'GH', label: 'Ghana (GH)' },
  { value: 'NG', label: 'Nigeria (NG)' },
  { value: 'ZA', label: 'South Africa (ZA)' },
  { value: 'INTL', label: 'International / UNESCO ISCED' },
];

export const QualificationMappingPage: React.FC = () => {
  const { showSuccess, showError } = useToast();
  const { t } = useLocalization();

  const [frameworks, setFrameworks] = useState<any[]>([]);
  const [mappings, setMappings] = useState<any[]>([]);
  const [learnerName, setLearnerName] = useState('');
  const [sourceCountry, setSourceCountry] = useState('UG');
  const [targetCountry, setTargetCountry] = useState('KE');
  const [sourceLevel, setSourceLevel] = useState('4');
  const [sourceTitle, setSourceTitle] = useState('UACE / A-Level Certificate');
  const [earnedCredits, setEarnedCredits] = useState('120');
  const [targetCredits, setTargetCredits] = useState('120');
  const [hasTranscript, setHasTranscript] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    try {
      const [fwRes, mapRes] = await Promise.all([
        fetchV19QualificationFrameworks(),
        fetchV19QualificationMappings(),
      ]);
      setFrameworks(fwRes.frameworks || []);
      setMappings(mapRes.mappings || []);
    } catch (err: any) {
      showError(err.message || 'Failed to load qualification frameworks');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await evaluateV19QualificationMapping({
        learnerName: learnerName || 'Applicant',
        sourceCountry,
        targetCountry,
        sourceLevel: Number(sourceLevel),
        sourceQualificationTitle: sourceTitle,
        creditUnitsEarned: Number(earnedCredits || 0),
        requiredTargetCredits: Number(targetCredits || 0),
        verifiedTranscriptProvided: hasTranscript,
      });
      showSuccess(`Evaluation recorded: ${res.mapping.status}`);
      loadData();
    } catch (err: any) {
      showError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleHumanApprove = async (id: string, decisionStatus: string) => {
    try {
      await reviewV19QualificationMapping(id, {
        decisionStatus,
        reviewerNotes: `Confirmed by Registrar (${decisionStatus})`,
      });
      showSuccess(`Human academic review updated to ${decisionStatus}`);
      loadData();
    } catch (err: any) {
      showError(err.message);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
          <Scale className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>{t('nav.qualificationMapping', 'International Qualification Frameworks & Cross-Border Mapping')}</span>
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
          Transparent reference mapping across National Frameworks, IUCEA-EAC, Continental ACQF, and UNESCO ISCED-2011. SchoolSoul never auto-declares official legal equivalence.
        </p>
      </div>

      {/* Disclosure Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <strong>Advisory Mapping Engine:</strong> Every mapping records the source/target framework version, rule trace, and recognizing authority. Final statutory or admissions equivalence remains under the authority of the receiving institution or national qualifications authority.
        </p>
      </div>

      {/* Evaluator Form */}
      <form onSubmit={handleEvaluate} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Evaluate Cross-Border Qualification</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <Input label="Learner / Applicant Name" value={learnerName} onChange={(e) => setLearnerName(e.target.value)} placeholder="e.g. Amina Kwagala" />
          <Select label="Source Country" value={sourceCountry} onChange={(e) => setSourceCountry(e.target.value)} options={COUNTRY_OPTIONS} />
          <Select label="Target Country" value={targetCountry} onChange={(e) => setTargetCountry(e.target.value)} options={COUNTRY_OPTIONS} />
          <Select
            label="Qualification Level (ACQF / ISCED)"
            value={sourceLevel}
            onChange={(e) => setSourceLevel(e.target.value)}
            options={[
              { value: '1', label: 'Level 1 — Primary Completion' },
              { value: '2', label: 'Level 2 — Lower Secondary' },
              { value: '3', label: 'Level 3 — O-Level / Vocational' },
              { value: '4', label: 'Level 4 — A-Level / Craft Cert' },
              { value: '5', label: 'Level 5 — National Diploma / TVET' },
              { value: '6', label: 'Level 6 — Bachelor / Licence' },
              { value: '7', label: 'Level 7 — Master' },
            ]}
          />
          <Input label="Source Qualification Title" value={sourceTitle} onChange={(e) => setSourceTitle(e.target.value)} required />
          <div className="grid grid-cols-2 gap-2">
            <Input label="Earned Credits" type="number" value={earnedCredits} onChange={(e) => setEarnedCredits(e.target.value)} />
            <Input label="Target Credits" type="number" value={targetCredits} onChange={(e) => setTargetCredits(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer min-h-[44px]">
            <input type="checkbox" checked={hasTranscript} onChange={(e) => setHasTranscript(e.target.checked)} className="w-4 h-4 rounded" />
            <span>Verified Official Transcript Attached</span>
          </label>
          <Button type="submit" disabled={submitting} className="min-h-[44px]">
            {submitting ? 'Evaluating...' : 'Run Equivalency Evaluation'}
          </Button>
        </div>
      </form>

      {/* Mapping Audit History */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Qualification Mapping Evaluations ({mappings.length})</h3>
        {mappings.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No cross-border evaluations logged yet.</p>
        ) : (
          <div className="space-y-3">
            {mappings.map((m) => (
              <div key={m.id} className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-sm text-slate-900 dark:text-slate-100">{m.learnerName}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 ml-2">
                      {m.sourceCountry} ({m.sourceFrameworkCode} v{m.sourceFrameworkVersion}) → {m.targetCountry} ({m.targetFrameworkCode} v{m.targetFrameworkVersion})
                    </span>
                  </div>
                  <span className="text-xs font-bold px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200">
                    {m.status}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Source: <strong>{m.sourceQualificationTitle || 'Missing'}</strong> · Target Candidate: <strong>{m.targetQualificationTitle}</strong> · Recognizing Authority: {m.recognizingAuthority}
                </p>
                {Array.isArray(m.ruleTrace) && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Trace: {m.ruleTrace.join(' | ')}</p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Legal Auto-Declared: <strong>{String(m.legalEquivalenceAutoDeclared)}</strong> · Review: <strong>{m.humanReviewStatus}</strong>
                  </span>
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => handleHumanApprove(m.id, 'COMPARABLE_QUALIFICATION')} className="min-h-[40px]">
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Confirm Comparable
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => handleHumanApprove(m.id, 'PARTIAL_ACADEMIC_ALIGNMENT')} className="min-h-[40px]">
                      Mark Partial Alignment
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Reference Frameworks Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Award className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>Registered National, Regional & Continental Frameworks ({frameworks.length})</span>
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {frameworks.map((fw) => (
            <div key={fw.id} className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-slate-900 dark:text-slate-100">{fw.code}</span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{fw.scope} · v{fw.version}</span>
              </div>
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">{fw.name}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{fw.authority}</p>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 pt-1">
                <FileCheck className="w-3.5 h-3.5 inline mr-1 text-emerald-600" />
                <span className="tabular-nums">{fw.levels?.length || 0}</span> qualification levels mapped
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
