import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, ArrowRight, AlertCircle, RefreshCw } from 'lucide-react';
import { API_BASE, getAuthHeaders } from '../../services/api';
import { useNavigation } from '../../context/NavigationContext';

interface SetupStep {
  key: string;
  label: string;
  targetView: string;
  required: boolean;
  completed: boolean;
  deferred: boolean;
  recordCount: number;
}

interface SetupProgressData {
  schemaVersion: string | null;
  schoolId: string;
  operatingSector: string;
  completionPercent: number;
  requiredCompletionPercent: number;
  isReadyForDailyOperations: boolean;
  steps: SetupStep[];
}

export const SetupReadinessCard: React.FC = () => {
  const { navigateTo } = useNavigation();
  const [data, setData] = useState<SetupProgressData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadProgress = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/v21/setup-progress`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = await res.json();
      setData(json);
    } catch (err: any) {
      setError(err?.message || 'Could not load setup checklist.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProgress();
  }, []);

  if (loading && !data) {
    return (
      <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 text-xs text-slate-400 flex items-center gap-2">
        <RefreshCw className="w-4 h-4 animate-spin text-blue-400" />
        Checking institution setup readiness...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-4 rounded-2xl bg-rose-950/30 border border-rose-800/50 text-xs text-rose-300 flex items-center justify-between gap-3">
        <span className="flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          Setup readiness unavailable ({error || 'offline'}).
        </span>
        <button
          type="button"
          onClick={() => void loadProgress()}
          className="px-3 py-1.5 rounded-lg bg-rose-900/50 hover:bg-rose-800/70 text-rose-100 font-semibold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const requiredRemaining = data.steps.filter((s) => s.required && !s.completed).length;

  return (
    <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              School Setup Readiness ({data.operatingSector.replace(/_/g, ' ')})
            </h3>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
                data.isReadyForDailyOperations
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
              }`}
            >
              {data.isReadyForDailyOperations
                ? 'Ready for Operations'
                : `${requiredRemaining} Required Left`}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Required: <strong className="text-slate-900 dark:text-slate-200 tabular-nums">{data.requiredCompletionPercent}%</strong>
            {' · '}Overall: <strong className="text-slate-900 dark:text-slate-200 tabular-nums">{data.completionPercent}%</strong>
            {' · '}Live counts from your institution database.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadProgress()}
          className="self-start sm:self-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Progress Bar */}
      <progress
        value={data.requiredCompletionPercent}
        max={100}
        aria-label="Required setup completion"
        className={`w-full h-2 rounded-full overflow-hidden appearance-none [&::-webkit-progress-bar]:bg-slate-100 dark:[&::-webkit-progress-bar]:bg-slate-800 [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-value]:rounded-full ${
          data.isReadyForDailyOperations
            ? '[&::-webkit-progress-value]:bg-emerald-500 [&::-moz-progress-bar]:bg-emerald-500'
            : '[&::-webkit-progress-value]:bg-blue-600 [&::-moz-progress-bar]:bg-blue-600'
        }`}
      />

      {/* Checklist Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {data.steps.map((step) => (
          <div
            key={step.key}
            className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {step.completed ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              ) : (
                <Clock className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {step.label}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {step.required ? 'Required' : 'Optional'} · {step.recordCount} record{step.recordCount === 1 ? '' : 's'}
                  {step.deferred && !step.completed ? ' · Deferred' : ''}
                </div>
              </div>
            </div>

            {!step.completed && (
              <button
                type="button"
                onClick={() => navigateTo(step.targetView)}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold cursor-pointer"
              >
                Open
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
