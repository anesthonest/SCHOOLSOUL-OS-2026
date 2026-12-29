import React, { useEffect, useState } from 'react';
import {
  Utensils,
  BedDouble,
  Wrench,
  Scale,
  Plus,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  fetchPrimaryMealsTransport,
  logPrimaryMealOrTransport,
  fetchPrimaryPleReadiness,
  savePrimaryPleReadiness,
  fetchSecondaryBoardingSummary,
  recordBoardingAttendance,
  recordHousePoints,
  recordPocketMoneyTransaction,
  fetchTvetAssessments,
  createTvetAssessment,
  fetchFinanceReconciliations,
  createFinanceReconciliation,
} from '../../services/v45OperationsApi';
import { formatUGX } from '../../services/financeApi';

// ---------------------------------------------------------------------------
// 1. PRIMARY: Feeding, Transport & PLE Internal Practice Readiness
// ---------------------------------------------------------------------------
export const PrimaryMealsPlePanel: React.FC<{ students: Array<{ id: string; fullName: string; classGrade?: string }> }> = ({
  students,
}) => {
  const [logs, setLogs] = useState<any[]>([]);
  const [pleRecords, setPleRecords] = useState<any[]>([]);
  const [type, setType] = useState<'MEAL' | 'TRANSPORT'>('MEAL');
  const [studentId, setStudentId] = useState('');
  const [plan, setPlan] = useState('');
  const [status, setStatus] = useState('Served');
  const [pleStudentId, setPleStudentId] = useState('');
  const [pleBand, setPleBand] = useState('DEVELOPING');
  const [pleAggregate, setPleAggregate] = useState('');
  const [pleNotes, setPleNotes] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const load = async () => {
    try {
      const [m, p] = await Promise.all([
        fetchPrimaryMealsTransport().catch(() => ({ logs: [] })),
        fetchPrimaryPleReadiness().catch(() => ({ records: [] })),
      ]);
      setLogs(m.logs || []);
      setPleRecords(p.records || []);
    } catch {}
  };

  useEffect(() => {
    load();
  }, []);

  const flash = (t: 'ok' | 'err', text: string) => {
    setMsg({ type: t, text });
    setTimeout(() => setMsg(null), 3500);
  };

  const handleLog = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await logPrimaryMealOrTransport({ type, studentId: studentId || undefined, routeOrMealPlan: plan, status });
      setPlan('');
      flash('ok', `${type === 'MEAL' ? 'Meal' : 'Transport'} record saved.`);
      await load();
    } catch (err: any) {
      flash('err', err.message);
    }
  };

  const handlePle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pleStudentId) return flash('err', 'Select a learner first.');
    try {
      await savePrimaryPleReadiness({
        studentId: pleStudentId,
        academicYear: String(new Date().getFullYear()),
        term: 'Term I',
        subjectScores: {},
        practiceAggregate: pleAggregate ? Number(pleAggregate) : null,
        readinessBand: pleBand,
        teacherNotes: pleNotes,
      });
      setPleAggregate('');
      setPleNotes('');
      flash('ok', 'Internal PLE practice readiness saved (UNEB not connected).');
      await load();
    } catch (err: any) {
      flash('err', err.message);
    }
  };

  return (
    <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Utensils className="w-4 h-4 text-amber-500" /> Primary Feeding, Transport &amp; PLE Practice Readiness
        </h3>
        <span className="text-[11px] text-slate-500">Internal records only · External UNEB sync not connected</span>
      </div>

      {msg && (
        <div className={`p-2.5 rounded-xl border flex items-center gap-2 font-semibold ${msg.type === 'ok' ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' : 'bg-rose-500/10 border-rose-500/30 text-rose-400'}`}>
          {msg.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />} {msg.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form onSubmit={handleLog} className="space-y-2.5 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <p className="font-bold text-slate-900 dark:text-white">Log Feeding / School Transport</p>
          <div className="grid grid-cols-2 gap-2">
            <select value={type} onChange={(e) => setType(e.target.value as any)} className="px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700">
              <option value="MEAL">School Meal</option>
              <option value="TRANSPORT">School Transport</option>
            </select>
            <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className="px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700">
              <option value="">Class / Whole Route</option>
              {students.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
            </select>
          </div>
          <input required value={plan} onChange={(e) => setPlan(e.target.value)} placeholder={type === 'MEAL' ? 'Meal plan (e.g. Lunch - Posho & Beans)' : 'Route (e.g. Route A - Ntinda)'} className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700" />
          <div className="flex gap-2">
            <input value={status} onChange={(e) => setStatus(e.target.value)} placeholder="Status (Served / Boarded)" className="flex-1 px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700" />
            <button type="submit" className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold flex items-center gap-1">
              <Plus className="w-3.5 h-3.5" /> Save
            </button>
          </div>
          <p className="text-[11px] text-slate-500 pt-1">{logs.length} saved feeding/transport logs</p>
        </form>

        <form onSubmit={handlePle} className="space-y-2.5 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <p className="font-bold text-slate-900 dark:text-white">Record PLE Practice Readiness (Internal)</p>
          <select value={pleStudentId} onChange={(e) => setPleStudentId(e.target.value)} className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700">
            <option value="">Select Learner...</option>
            {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} {s.classGrade ? `(${s.classGrade})` : ''}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input type="number" min="4" max="36" value={pleAggregate} onChange={(e) => setPleAggregate(e.target.value)} placeholder="Practice Aggregate (optional)" className="px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700" />
            <select value={pleBand} onChange={(e) => setPleBand(e.target.value)} className="px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700">
              <option value="READY">Ready</option>
              <option value="DEVELOPING">Developing</option>
              <option value="NEEDS_SUPPORT">Needs Support</option>
            </select>
          </div>
          <div className="flex gap-2">
            <input value={pleNotes} onChange={(e) => setPleNotes(e.target.value)} placeholder="Teacher observation notes" className="flex-1 px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700" />
            <button type="submit" className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold flex items-center gap-1">
              <Plus className="w-3.5 h-3.5" /> Save
            </button>
          </div>
          <p className="text-[11px] text-slate-500 pt-1">{pleRecords.length} internal PLE readiness records</p>
        </form>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 2. SECONDARY: Boarding Daily Ops (Roll Call, House Points, Pocket Money)
// ---------------------------------------------------------------------------
export const SecondaryBoardingOpsPanel: React.FC<{ students: Array<{ id: string; fullName: string }> }> = ({
  students,
}) => {
  const [summary, setSummary] = useState<{ attendanceLogs: any[]; housePoints: any[]; pocketMoney: any[] }>({
    attendanceLogs: [],
    housePoints: [],
    pocketMoney: [],
  });
  const [studentId, setStudentId] = useState('');
  const [attStatus, setAttStatus] = useState('Present');
  const [houseName, setHouseName] = useState('');
  const [points, setPoints] = useState('');
  const [pmType, setPmType] = useState<'DEPOSIT' | 'WITHDRAWAL'>('DEPOSIT');
  const [pmAmount, setPmAmount] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const load = async () => {
    try {
      const data = await fetchSecondaryBoardingSummary();
      setSummary({
        attendanceLogs: data.attendanceLogs || [],
        housePoints: data.housePoints || [],
        pocketMoney: data.pocketMoney || [],
      });
    } catch {}
  };

  useEffect(() => {
    load();
  }, []);

  const flash = (t: 'ok' | 'err', text: string) => {
    setMsg({ type: t, text });
    setTimeout(() => setMsg(null), 3500);
  };

  return (
    <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 text-xs text-white">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <BedDouble className="w-4 h-4 text-amber-400" /> Boarding Daily Operations
        </h3>
        <span className="text-[11px] text-slate-400">
          {summary.attendanceLogs.length} roll calls · {summary.housePoints.length} house points · {summary.pocketMoney.length} pocket money entries
        </span>
      </div>

      {msg && (
        <div className={`p-2.5 rounded-xl border font-semibold ${msg.type === 'ok' ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border-rose-500/30 text-rose-300'}`}>
          {msg.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!studentId) return flash('err', 'Select a student.');
            try {
              await recordBoardingAttendance({ studentId, status: attStatus });
              flash('ok', 'Boarding roll call recorded.');
              await load();
            } catch (err: any) {
              flash('err', err.message);
            }
          }}
          className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2"
        >
          <p className="font-bold">Dormitory Roll Call</p>
          <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className="w-full p-2 rounded-lg bg-slate-900 border border-slate-700">
            <option value="">Select Boarder...</option>
            {students.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
          </select>
          <select value={attStatus} onChange={(e) => setAttStatus(e.target.value)} className="w-full p-2 rounded-lg bg-slate-900 border border-slate-700">
            <option value="Present">Present</option>
            <option value="Absent">Absent</option>
            <option value="Exeat">On Exeat</option>
          </select>
          <button type="submit" className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 font-bold">Record Roll Call</button>
        </form>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await recordHousePoints({ houseName, points: Number(points), studentId: studentId || undefined });
              setHouseName('');
              setPoints('');
              flash('ok', 'House points recorded.');
              await load();
            } catch (err: any) {
              flash('err', err.message);
            }
          }}
          className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2"
        >
          <p className="font-bold">House Points</p>
          <input required value={houseName} onChange={(e) => setHouseName(e.target.value)} placeholder="House name" className="w-full p-2 rounded-lg bg-slate-900 border border-slate-700" />
          <input required type="number" value={points} onChange={(e) => setPoints(e.target.value)} placeholder="Points (+/-)" className="w-full p-2 rounded-lg bg-slate-900 border border-slate-700" />
          <button type="submit" className="w-full py-2 rounded-lg bg-amber-600 hover:bg-amber-500 font-bold">Award Points</button>
        </form>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!studentId) return flash('err', 'Select a student.');
            try {
              await recordPocketMoneyTransaction({ studentId, type: pmType, amount: Number(pmAmount) });
              setPmAmount('');
              flash('ok', 'Pocket money entry saved.');
              await load();
            } catch (err: any) {
              flash('err', err.message);
            }
          }}
          className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2"
        >
          <p className="font-bold">Pocket Money Ledger</p>
          <select value={pmType} onChange={(e) => setPmType(e.target.value as any)} className="w-full p-2 rounded-lg bg-slate-900 border border-slate-700">
            <option value="DEPOSIT">Deposit</option>
            <option value="WITHDRAWAL">Withdrawal</option>
          </select>
          <input required type="number" min="1" value={pmAmount} onChange={(e) => setPmAmount(e.target.value)} placeholder="Amount (UGX)" className="w-full p-2 rounded-lg bg-slate-900 border border-slate-700" />
          <button type="submit" className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-bold">Save Entry</button>
        </form>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 3. HIGHER ED & TVET: Practical Competency Assessments
// ---------------------------------------------------------------------------
export const HigherEdTvetPanel: React.FC<{ students: Array<{ id: string; fullName: string }> }> = ({ students }) => {
  const [records, setRecords] = useState<any[]>([]);
  const [studentId, setStudentId] = useState('');
  const [moduleOrUnit, setModuleOrUnit] = useState('');
  const [competencyStatus, setCompetencyStatus] = useState<'COMPETENT' | 'NOT_YET_COMPETENT' | 'IN_PROGRESS'>('IN_PROGRESS');
  const [equipmentUsed, setEquipmentUsed] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const load = async () => {
    try {
      const res = await fetchTvetAssessments();
      setRecords(res.records || []);
    } catch {}
  };

  useEffect(() => {
    load();
  }, []);

  const flash = (t: 'ok' | 'err', text: string) => {
    setMsg({ type: t, text });
    setTimeout(() => setMsg(null), 3500);
  };

  return (
    <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Wrench className="w-4 h-4 text-blue-500" /> TVET Practical &amp; Competency Assessments
        </h3>
        <span className="text-[11px] text-slate-500">{records.length} recorded assessments</span>
      </div>

      {msg && (
        <div className={`p-2.5 rounded-xl border font-semibold ${msg.type === 'ok' ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500' : 'bg-rose-500/10 border-rose-500/30 text-rose-500'}`}>
          {msg.text}
        </div>
      )}

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!studentId) return flash('err', 'Select a student/trainee.');
          try {
            await createTvetAssessment({ studentId, moduleOrUnit, competencyStatus, equipmentUsed });
            setModuleOrUnit('');
            setEquipmentUsed('');
            flash('ok', 'TVET competency assessment saved.');
            await load();
          } catch (err: any) {
            flash('err', err.message);
          }
        }}
        className="grid grid-cols-1 md:grid-cols-5 gap-2.5"
      >
        <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700">
          <option value="">Select Trainee...</option>
          {students.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
        </select>
        <input required value={moduleOrUnit} onChange={(e) => setModuleOrUnit(e.target.value)} placeholder="Module / Practical Unit" className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700" />
        <input value={equipmentUsed} onChange={(e) => setEquipmentUsed(e.target.value)} placeholder="Equipment / Workshop" className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700" />
        <select value={competencyStatus} onChange={(e) => setCompetencyStatus(e.target.value as any)} className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700">
          <option value="IN_PROGRESS">In Progress</option>
          <option value="COMPETENT">Competent</option>
          <option value="NOT_YET_COMPETENT">Not Yet Competent</option>
        </select>
        <button type="submit" className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold">Record Assessment</button>
      </form>

      {records.length > 0 && (
        <div className="space-y-1.5">
          {records.slice(0, 6).map((r) => (
            <div key={r.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="font-semibold text-slate-900 dark:text-white">{r.moduleOrUnit} {r.equipmentUsed ? `· ${r.equipmentUsed}` : ''}</span>
              <span className="font-bold text-blue-600 dark:text-blue-400">{r.competencyStatus}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// 4. SHARED FINANCE: Statement Reference Reconciliation
// ---------------------------------------------------------------------------
export const FinanceReconciliationPanel: React.FC = () => {
  const [recons, setRecons] = useState<any[]>([]);
  const [ledgerScope, setLedgerScope] = useState<'SCHOOL_FEES' | 'SCHOOL_MARKET' | 'SAAS_SUBSCRIPTION'>('SCHOOL_FEES');
  const [accountLabel, setAccountLabel] = useState('');
  const [statementDate, setStatementDate] = useState(new Date().toISOString().split('T')[0]);
  const [statementBalance, setStatementBalance] = useState('');
  const [cashbookBalance, setCashbookBalance] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const load = async () => {
    try {
      const res = await fetchFinanceReconciliations();
      setRecons(res.reconciliations || []);
    } catch {}
  };

  useEffect(() => {
    load();
  }, []);

  const flash = (t: 'ok' | 'err', text: string) => {
    setMsg({ type: t, text });
    setTimeout(() => setMsg(null), 3500);
  };

  return (
    <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Scale className="w-4 h-4 text-emerald-500" /> Bank &amp; Mobile Money Statement Reconciliation
        </h3>
        <span className="text-[11px] text-slate-500">{recons.length} saved reconciliations</span>
      </div>

      {msg && (
        <div className={`p-2.5 rounded-xl border font-semibold ${msg.type === 'ok' ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500' : 'bg-rose-500/10 border-rose-500/30 text-rose-500'}`}>
          {msg.text}
        </div>
      )}

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await createFinanceReconciliation({
              ledgerScope,
              accountLabel,
              statementDate,
              statementBalance: Number(statementBalance),
              cashbookBalance: Number(cashbookBalance),
            });
            setAccountLabel('');
            setStatementBalance('');
            setCashbookBalance('');
            flash('ok', 'Reconciliation saved with computed variance.');
            await load();
          } catch (err: any) {
            flash('err', err.message);
          }
        }}
        className="grid grid-cols-1 md:grid-cols-6 gap-2"
      >
        <select value={ledgerScope} onChange={(e) => setLedgerScope(e.target.value as any)} className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700">
          <option value="SCHOOL_FEES">School Fees Ledger</option>
          <option value="SCHOOL_MARKET">School Market Ledger</option>
          <option value="SAAS_SUBSCRIPTION">SaaS Subscription Ledger</option>
        </select>
        <input required value={accountLabel} onChange={(e) => setAccountLabel(e.target.value)} placeholder="Account / MoMo Wallet" className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700" />
        <input required type="date" value={statementDate} onChange={(e) => setStatementDate(e.target.value)} className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700" />
        <input required type="number" value={statementBalance} onChange={(e) => setStatementBalance(e.target.value)} placeholder="Statement Balance" className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700" />
        <input required type="number" value={cashbookBalance} onChange={(e) => setCashbookBalance(e.target.value)} placeholder="Cashbook Balance" className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700" />
        <button type="submit" className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold">Reconcile</button>
      </form>

      {recons.length > 0 && (
        <div className="space-y-1.5">
          {recons.slice(0, 5).map((r) => {
            const variance = Number(r.variance ?? (Number(r.statementBalance || 0) - Number(r.cashbookBalance || 0)));
            return (
              <div key={r.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-white">
                  {r.accountLabel} · {r.ledgerScope || 'SCHOOL_FEES'} · {r.statementDate}
                </span>
                <span className={`font-mono font-bold ${Math.abs(variance) < 0.01 ? 'text-emerald-500' : 'text-amber-500'}`}>
                  Variance: {formatUGX(variance)} ({r.status || (Math.abs(variance) < 0.01 ? 'RECONCILED' : 'DISCREPANCY_OPEN')})
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
