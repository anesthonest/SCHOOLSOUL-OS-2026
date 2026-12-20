import React, { useEffect, useState } from 'react';
import {
  Activity,
  Sparkles,
  Download,
  TrendingUp,
  Send,
  ShieldCheck,
  DatabaseBackup,
  BookOpen,
  AlertTriangle,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import { enterpriseV15Api } from '../../services/enterpriseV15Api';

// ============================================================================
// 1. EXECUTIVE INTELLIGENCE & FORECAST PANEL
// ============================================================================
export const V15ExecutiveIntelligencePanel: React.FC = () => {
  const [health, setHealth] = useState<any | null>(null);
  const [forecasts, setForecasts] = useState<any[]>([]);
  const [question, setQuestion] = useState('');
  const [answerPayload, setAnswerPayload] = useState<any | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    Promise.all([
      enterpriseV15Api.getHealthIndex().catch(() => null),
      enterpriseV15Api.getForecasts().catch(() => null),
    ]).then(([h, f]) => {
      if (h) setHealth(h);
      if (f?.forecasts) setForecasts(f.forecasts);
    });
  }, []);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setAsking(true);
    try {
      const res = await enterpriseV15Api.askExecutiveSupport(question);
      setAnswerPayload(res);
    } catch (err: any) {
      setAnswerPayload({ answer: err.message, modelUsed: 'Error' });
    } finally {
      setAsking(false);
    }
  };

  if (!health) return null;

  return (
    <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
            Explainable Institutional Health Index &amp; Decision Intelligence
          </span>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white mt-0.5 flex items-center gap-2">
            <Activity className="w-5 h-5 text-blue-600" />
            Composite Index: <span className="tabular-nums">{health.compositeScore ?? 'Insufficient Data'}{health.compositeScore !== null ? ' / 100' : ''}</span>
            <span className="text-xs font-semibold text-slate-500">({health.dataCoveragePercent}% data coverage · {health.status})</span>
          </h2>
        </div>
        <button
          type="button"
          onClick={() => enterpriseV15Api.downloadManagementReportCsv()}
          className="px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-4 h-4" /> Export Management Report (CSV)
        </button>
      </div>

      {/* Explainable Indicator Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-3 text-xs">
        {(health.indicators || []).map((ind: any) => (
          <div key={ind.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="flex justify-between font-semibold text-slate-500 dark:text-slate-400">
              <span>Weight {ind.weightPercent}%</span>
              <span className="tabular-nums">n={ind.sampleSize}</span>
            </div>
            <p className="font-bold text-slate-900 dark:text-white">{ind.label}</p>
            <p className="text-base font-black text-blue-700 dark:text-blue-400 tabular-nums">
              {ind.dataAvailable ? `${ind.score}%` : 'No data yet'}
            </p>
          </div>
        ))}
      </div>

      {/* Qualified Forecasts */}
      {forecasts.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {forecasts.map((fc) => (
            <div key={fc.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[10px] font-black">
                  {fc.label}
                </span>
                <span className="text-[11px] text-slate-500">{fc.confidenceLevel}</span>
              </div>
              <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5 text-blue-600" /> {fc.title}
              </p>
              <p className="text-base font-black tabular-nums text-slate-900 dark:text-white">
                {fc.projectedValue !== null ? `${Number(fc.projectedValue).toLocaleString()} ${fc.unit}` : 'Insufficient historical data'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Limitation: {fc.limitations?.[0]}</p>
            </div>
          ))}
        </div>
      )}

      {/* Grounded Executive Q&A */}
      <form onSubmit={handleAsk} className="flex flex-col sm:flex-row gap-2 text-xs">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask grounded executive question (e.g. What is our current fee collection & open maintenance status?)..."
          className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
        />
        <button
          type="submit"
          disabled={asking}
          className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-blue-700 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Sparkles className="w-4 h-4" /> {asking ? 'Analyzing...' : 'Ask Decision Support'}
        </button>
      </form>
      {answerPayload && (
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-2">
          <p className="whitespace-pre-wrap text-slate-800 dark:text-slate-200">{answerPayload.answer}</p>
          <p className="text-[11px] text-slate-500">
            Engine: {answerPayload.modelUsed} · Human executive verification required before execution.
          </p>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 2. KNOWLEDGE DOCUMENTS & PERMISSION-FILTERED AI ASSISTANT PANEL
// ============================================================================
export const V15KnowledgeDocsPanel: React.FC = () => {
  const [docs, setDocs] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [aiResult, setAiResult] = useState<any | null>(null);
  const [title, setTitle] = useState('');
  const [scope, setScope] = useState<'Institution' | 'Department' | 'Role' | 'Confidential'>('Institution');
  const [summary, setSummary] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadDocs = async () => {
    try {
      const res = await enterpriseV15Api.getKnowledgeDocs();
      setDocs(res.documents || []);
    } catch {
      // ignore if user role has no access
    }
  };

  useEffect(() => {
    loadDocs();
  }, []);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setErrorMsg(null);
    try {
      const res = await enterpriseV15Api.askKnowledgeAssistant(query);
      setAiResult(res);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleCreateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await enterpriseV15Api.createKnowledgeDoc({ title, visibilityScope: scope, contentSummary: summary, status: 'Published' });
      setTitle('');
      setSummary('');
      await loadDocs();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-5 text-slate-100">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-blue-400">
          V15 Versioned Repository &amp; Role-Scoped AI Assistant
        </span>
        <h2 className="text-lg font-bold text-white mt-0.5 flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-blue-400" /> Permission-Filtered Policy Knowledge Assistant
        </h2>
        <p className="text-xs text-slate-400">
          Retrieves only documents and SchoolSoul Rules permitted for your active role before generating answers.
        </p>
      </div>

      {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}

      <form onSubmit={handleAsk} className="flex flex-col sm:flex-row gap-2 text-xs">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ask about school policies, SOPs, or SchoolSoul Rules..."
          className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
        />
        <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer">
          <Send className="w-3.5 h-3.5" /> Query Authorized Docs
        </button>
      </form>

      {aiResult && (
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-2">
          <p className="whitespace-pre-wrap text-slate-200">{aiResult.answer}</p>
          <p className="text-[11px] text-slate-400">
            Citations ({aiResult.citations?.length || 0}): {(aiResult.citations || []).map((c: any) => c.title).join(', ') || 'None'}
          </p>
        </div>
      )}

      <form onSubmit={handleCreateDoc} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs pt-2 border-t border-slate-800">
        <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Publish Document Title..." className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white" />
        <select value={scope} onChange={(e) => setScope(e.target.value as any)} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white">
          <option value="Institution">Institution-Wide</option>
          <option value="Department">Department Only</option>
          <option value="Role">Specific Role</option>
          <option value="Confidential">Confidential</option>
        </select>
        <input required value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Summary / Policy Content..." className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white" />
        <button type="submit" className="px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold cursor-pointer">
          Publish Version 1
        </button>
      </form>

      {docs.length > 0 && (
        <div className="text-xs text-slate-400 space-y-1">
          {docs.slice(0, 4).map((d) => (
            <div key={d.id} className="flex justify-between py-1 border-b border-slate-800/60">
              <span className="text-slate-200 font-semibold">{d.title} (v{d.versionNumber})</span>
              <span>{d.visibilityScope} · {d.status}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 3. NON-DESTRUCTIVE SANDBOX RECOVERY TEST PANEL
// ============================================================================
export const V15SandboxRecoveryPanel: React.FC = () => {
  const [testing, setTesting] = useState(false);
  const [history, setHistory] = useState<any[]>([]);
  const [lastResult, setLastResult] = useState<any | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadHistory = async () => {
    try {
      const res = await enterpriseV15Api.getRecoveryHistory();
      setHistory(res.recoveryTests || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleRunSandboxTest = async () => {
    setTesting(true);
    setErrorMsg(null);
    try {
      const livePayload = await enterpriseV15Api.exportLiveBackupPayload();
      const res = await enterpriseV15Api.testBackupRestore(livePayload);
      setLastResult(res);
      await loadHistory();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <DatabaseBackup className="w-5 h-5 text-blue-600" />
            Non-Destructive Backup Sandbox Recovery Verification
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Validates SHA-256 backup checksum integrity and schema completeness in isolated memory without altering live institutional records.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRunSandboxTest}
          disabled={testing}
          className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <ShieldCheck className="w-4 h-4" /> {testing ? 'Verifying Checksum...' : 'Run Sandbox Restore Test'}
        </button>
      </div>

      {errorMsg && <p className="text-xs text-rose-600">{errorMsg}</p>}
      {lastResult && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
          <p className="font-bold flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            Sandbox Verification {lastResult.passed ? 'PASSED' : 'FAILED'} · Live Database Untouched: {String(lastResult.liveDatabaseUntouched)}
          </p>
          <p className="font-mono text-[11px]">
            SHA-256: {String(lastResult.recomputedSha256 || '').slice(0, 24)}... · Students: {lastResult.verifiedStats?.studentsCount} · Users: {lastResult.verifiedStats?.usersCount}
          </p>
        </div>
      )}

      {history.length > 0 && (
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {history.slice(0, 4).map((h) => (
            <div key={h.id} className="py-2 flex justify-between text-slate-600 dark:text-slate-300">
              <span>Tested by {h.testedBy} ({h.backupId})</span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">{h.passed ? 'Verified Safe' : 'Failed'}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 4. HR STAFF ATTENDANCE / WORKLOAD TIMETABLE CONFLICTS PANEL
// ============================================================================
export const V15WorkforceConflictsPanel: React.FC = () => {
  const [workload, setWorkload] = useState<any | null>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [leaveBalance, setLeaveBalance] = useState<number | null>(null);
  const [checkInMsg, setCheckInMsg] = useState<string | null>(null);

  const loadData = async () => {
    const [wl, att, lv] = await Promise.all([
      enterpriseV15Api.getStaffWorkload().catch(() => null),
      enterpriseV15Api.getStaffAttendanceLogs().catch(() => null),
      enterpriseV15Api.getStaffLeaveOverview().catch(() => null),
    ]);
    if (wl) setWorkload(wl);
    if (att?.logs) setLogs(att.logs);
    if (lv && typeof lv.remainingAllowanceDays === 'number') setLeaveBalance(lv.remainingAllowanceDays);
  };

  useEffect(() => {
    loadData();
  }, []);

  return (
    <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Clock className="w-4 h-4 text-blue-600" />
            V15 Workforce Attendance, Leave Balance &amp; Timetable Conflict Check
          </h3>
          <p className="text-slate-500 dark:text-slate-400">
            Manual &amp; QR attendance tracking (biometric hardware not claimed active).
            {leaveBalance !== null ? ` Remaining Annual Leave: ${leaveBalance} days.` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            await enterpriseV15Api.recordStaffCheckIn({ method: 'Manual Check-In', status: 'Present' });
            setCheckInMsg('Server attendance check-in logged.');
            loadData();
          }}
          className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white font-semibold cursor-pointer"
        >
          Log Manual Check-In ({logs.length})
        </button>
      </div>

      {checkInMsg && <p className="text-emerald-700 dark:text-emerald-400 font-semibold">{checkInMsg}</p>}

      {workload?.conflicts?.length > 0 ? (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-1">
          <p className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" /> Timetable Conflicts Detected ({workload.conflicts.length})
          </p>
          {workload.conflicts.slice(0, 4).map((c: any) => (
            <p key={c.key} className="text-amber-700 dark:text-amber-200">
              {c.type === 'TEACHER_DOUBLE_BOOKING' ? `Teacher ${c.teacherName}` : `Room ${c.roomName}`} double-booked on {c.dayOfWeek} P{c.periodNumber}: {c.classes?.join(' vs ')}
            </p>
          ))}
        </div>
      ) : (
        <p className="text-slate-500 dark:text-slate-400">
          Timetable Audit: 0 scheduling double-bookings detected across {workload?.totalTimetableSlotsEvaluated ?? 0} slot(s).
        </p>
      )}
    </div>
  );
};
