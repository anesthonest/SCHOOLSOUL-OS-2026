import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  Wallet,
  Smartphone,
  Receipt,
  Plus,
  Lock,
  ArrowRight,
  RefreshCw,
  BarChart3,
  TrendingDown,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchV7FinanceDashboard,
  getStudentFeeAccounts,
  getPaymentRecords,
  getFinancialTransactions,
  formatUGX,
} from '../services/financeApi';
import { fetchWorkspaceDashboard, type WorkspaceDashboardPayload } from '../services/workspaceApi';
import { normalizeRole } from '../security/accessControl';
import { getSectorTerminology } from '../services/sectorConfig';
import type { StudentFeeAccount, PaymentRecord } from '../types';

interface FinancialDashboardsPageProps {
  onNavigate: (view: string) => void;
}

type FinanceRolePerspective = 'HEADTEACHER' | 'BURSAR' | 'PARENT';

const EXECUTIVE_ROLES = new Set([
  'Administrator',
  'Super Administrator',
  'ICT Administrator',
  'School Owner',
  'Headteacher',
  'Head Teacher',
  'Deputy Headteacher',
]);

interface ClassCollectionRow {
  classGrade: string;
  expectedUGX: number;
  collectedUGX: number;
  outstandingUGX: number;
  studentCount: number;
}

export const FinancialDashboardsPage: React.FC<FinancialDashboardsPageProps> = ({ onNavigate }) => {
  const { user, activeRole, schoolProfile } = useAuth();
  const terms = getSectorTerminology(schoolProfile);
  const periodOptions = terms.isHigherEd ? ['Semester 1', 'Semester 2', 'Summer Term'] : ['Term I', 'Term II', 'Term III'];
  const normalizedRole = normalizeRole(activeRole || user?.role || '');
  const canSwitchPreview = EXECUTIVE_ROLES.has(normalizedRole);

  const defaultPerspective: FinanceRolePerspective =
    normalizedRole === 'Parent' || normalizedRole === 'Student'
      ? 'PARENT'
      : normalizedRole === 'Bursar' || normalizedRole === 'Accountant'
      ? 'BURSAR'
      : 'HEADTEACHER';

  const [loading, setLoading] = useState(true);
  const [perspective, setPerspective] = useState<FinanceRolePerspective>(defaultPerspective);
  const [academicYearFilter, setAcademicYearFilter] = useState<string>('ALL');
  const [termFilter, setTermFilter] = useState<string>('ALL');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [workspace, setWorkspace] = useState<WorkspaceDashboardPayload | null>(null);
  const [summary, setSummary] = useState<{
    expectedUGX: number;
    collectedUGX: number;
    outstandingUGX: number;
    todayUGX: number;
    expenditureUGX: number;
    collectionRatePercent: number;
    receiptsCount: number;
  }>({
    expectedUGX: 0,
    collectedUGX: 0,
    outstandingUGX: 0,
    todayUGX: 0,
    expenditureUGX: 0,
    collectionRatePercent: 0,
    receiptsCount: 0,
  });
  const [classSummaries, setClassSummaries] = useState<ClassCollectionRow[]>([]);
  const [methodBreakdown, setMethodBreakdown] = useState<Record<string, number>>({});
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);
  const [recentPayments, setRecentPayments] = useState<PaymentRecord[]>([]);

  useEffect(() => {
    setPerspective(defaultPerspective);
  }, [defaultPerspective]);

  useEffect(() => {
    loadData();
  }, [user?.id, activeRole, academicYearFilter, termFilter, classFilter]);

  const loadData = async () => {
    setLoading(true);
    try {
      const ws = await fetchWorkspaceDashboard(user, activeRole);
      setWorkspace(ws);

      if (normalizedRole === 'Parent' || normalizedRole === 'Student') {
        const linkedChildren = ws.linkedChildren || [];
        const expectedUGX = linkedChildren.reduce((s, c) => s + Number(c.feeSummary?.totalBilledUGX || 0), 0);
        const collectedUGX = linkedChildren.reduce((s, c) => s + Number(c.feeSummary?.totalPaidUGX || 0), 0);
        const outstandingUGX = linkedChildren.reduce((s, c) => s + Number(c.feeSummary?.outstandingBalanceUGX || 0), 0);
        const childPayments = linkedChildren.flatMap((c) => c.recentPayments || []);
        setSummary({
          expectedUGX,
          collectedUGX,
          outstandingUGX,
          todayUGX: 0,
          expenditureUGX: 0,
          collectionRatePercent: expectedUGX > 0 ? Math.round((collectedUGX / expectedUGX) * 100) : 0,
          receiptsCount: linkedChildren.reduce((s, c) => s + (c.receipts?.length || 0), 0),
        });
        setClassSummaries([]);
        setMethodBreakdown({});
        setRecentPayments(childPayments);
      } else {
        const [dashRes, localAccounts, localPayments, localTxs] = await Promise.all([
          fetchV7FinanceDashboard({
            academicYear: academicYearFilter,
            term: termFilter,
            classGrade: classFilter,
          }).catch(() => null),
          getStudentFeeAccounts().catch(() => [] as StudentFeeAccount[]),
          getPaymentRecords().catch(() => [] as PaymentRecord[]),
          getFinancialTransactions().catch(() => []),
        ]);

        const totalExpenditure = localTxs
          .filter((tx) => tx.transactionType === 'Expense')
          .reduce((s, tx) => s + Number(tx.amountUGX || 0), 0);

        const discoveredClasses = Array.from(
          new Set([
            ...(Array.isArray(dashRes?.classSummaries) ? dashRes.classSummaries.map((c: any) => c.classGrade) : []),
            ...localAccounts.map((a) => a.classGrade),
          ].filter(Boolean))
        ).sort();
        if (discoveredClasses.length > 0 && classFilter === 'ALL') {
          setAvailableClasses(discoveredClasses);
        } else if (availableClasses.length === 0 && discoveredClasses.length > 0) {
          setAvailableClasses(discoveredClasses);
        }

        if (dashRes?.summary) {
          setSummary({
            expectedUGX: Number(dashRes.summary.totalExpectedUGX || 0),
            collectedUGX: Number(dashRes.summary.totalCollectedUGX || 0),
            outstandingUGX: Number(dashRes.summary.totalOutstandingUGX || 0),
            todayUGX: Number(dashRes.summary.dailyCollectionsUGX || 0),
            expenditureUGX: totalExpenditure,
            collectionRatePercent: Number(dashRes.summary.collectionRatePercent || 0),
            receiptsCount: Number(dashRes.summary.issuedReceiptsCount || 0),
          });
          setClassSummaries(Array.isArray(dashRes.classSummaries) ? dashRes.classSummaries : []);
          setMethodBreakdown(dashRes.methodBreakdown && typeof dashRes.methodBreakdown === 'object' ? dashRes.methodBreakdown : {});
          setRecentPayments(
            Array.isArray(dashRes.recentPayments) ? dashRes.recentPayments : localPayments
          );
        } else {
          let filteredAcc = localAccounts;
          let filteredPay = localPayments;
          if (academicYearFilter !== 'ALL') {
            filteredAcc = filteredAcc.filter((a) => a.academicYear === academicYearFilter);
            filteredPay = filteredPay.filter((p) => p.academicYear === academicYearFilter);
          }
          if (termFilter !== 'ALL') {
            filteredAcc = filteredAcc.filter((a) => a.term === termFilter);
            filteredPay = filteredPay.filter((p) => p.term === termFilter);
          }
          if (classFilter !== 'ALL') {
            filteredAcc = filteredAcc.filter((a) => a.classGrade === classFilter);
            filteredPay = filteredPay.filter((p) => p.classGrade === classFilter);
          }

          const expectedUGX = filteredAcc.reduce((s, a) => s + Number(a.netBilledUGX || a.totalBilledUGX || 0), 0);
          const collectedUGX = filteredAcc.reduce((s, a) => s + Number(a.totalPaidUGX || 0), 0);
          const outstandingUGX = filteredAcc.reduce((s, a) => s + Number(a.outstandingBalanceUGX || 0), 0);
          const todayStr = new Date().toISOString().split('T')[0];
          const completedPay = filteredPay.filter((p) => p.status === 'Completed');
          const todayUGX = completedPay
            .filter((p) => p.date === todayStr)
            .reduce((s, p) => s + Number(p.amountPaidUGX || 0), 0);

          const classMap = new Map<string, ClassCollectionRow>();
          for (const acc of filteredAcc) {
            const key = acc.classGrade || 'Unassigned';
            const entry = classMap.get(key) || {
              classGrade: key,
              expectedUGX: 0,
              collectedUGX: 0,
              outstandingUGX: 0,
              studentCount: 0,
            };
            entry.expectedUGX += Number(acc.netBilledUGX || acc.totalBilledUGX || 0);
            entry.collectedUGX += Number(acc.totalPaidUGX || 0);
            entry.outstandingUGX += Number(acc.outstandingBalanceUGX || 0);
            entry.studentCount += 1;
            classMap.set(key, entry);
          }

          const methods: Record<string, number> = {};
          for (const p of completedPay) {
            const m = p.paymentMethod || 'Cash';
            methods[m] = (methods[m] || 0) + Number(p.amountPaidUGX || 0);
          }

          setSummary({
            expectedUGX,
            collectedUGX,
            outstandingUGX,
            todayUGX,
            expenditureUGX: totalExpenditure,
            collectionRatePercent: expectedUGX > 0 ? Math.round((collectedUGX / expectedUGX) * 100) : 0,
            receiptsCount: completedPay.length,
          });
          setClassSummaries(Array.from(classMap.values()));
          setMethodBreakdown(methods);
          setRecentPayments(filteredPay);
        }
      }
    } catch (err) {
      console.error('Failed to load fees overview:', err);
    } finally {
      setLoading(false);
    }
  };

  const activeView: FinanceRolePerspective = canSwitchPreview ? perspective : defaultPerspective;
  const linkedChildren = workspace?.linkedChildren || [];
  const schoolName = workspace?.school?.schoolName || schoolProfile?.schoolName || 'SchoolSoul OS';
  const netBalanceUGX = summary.collectedUGX - summary.expenditureUGX;

  const methodRows = useMemo(() => {
    const entries = Object.entries(methodBreakdown) as Array<[string, number]>;
    const total = entries.reduce((s, [, v]) => s + v, 0);
    return entries
      .sort((a, b) => b[1] - a[1])
      .map(([method, amount]) => ({
        method,
        amount,
        percent: total > 0 ? Math.round((amount / total) * 100) : 0,
      }));
  }, [methodBreakdown]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[360px]">
        <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-600 dark:text-teal-400">
            <ShieldCheck className="w-4 h-4" />
            <span>{schoolName}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            Fees and Finance Overview
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Clear fee balances, money received, school expenditure, and official receipt summaries for your role.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-center">
          {activeView !== 'PARENT' && (
            <>
              <select
                aria-label="Academic Year Filter"
                value={academicYearFilter}
                onChange={(e) => setAcademicYearFilter(e.target.value)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <option value="ALL">All Years</option>
                <option value="2026">2026</option>
                <option value="2025">2025</option>
              </select>

              <select
                aria-label={`${terms.periodSingular} Filter`}
                value={termFilter}
                onChange={(e) => setTermFilter(e.target.value)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <option value="ALL">All {terms.periodPlural}</option>
                {periodOptions.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>

              <select
                aria-label={`${terms.cohortSingular} Filter`}
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <option value="ALL">All {terms.cohortPlural}</option>
                {availableClasses.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
            </>
          )}

          <button
            onClick={loadData}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>

          {canSwitchPreview && (
            <div className="p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-1">
              {(
                [
                  { id: 'HEADTEACHER', label: 'Leadership' },
                  { id: 'BURSAR', label: 'Bursar' },
                  { id: 'PARENT', label: terms.isHigherEd ? 'Sponsor / Parent' : 'Parent' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setPerspective(tab.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeView === tab.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Leadership / Headteacher Overview */}
      {activeView === 'HEADTEACHER' && (
        <div className="space-y-6">
          <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">{terms.institutionNoun} Fee Collection Summary</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Total expected fees, money collected, unpaid balances, and expenditure across {classFilter === 'ALL' ? `all ${terms.cohortPlural.toLowerCase()}` : classFilter}.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="text-right">
                <div className="text-xs text-slate-500 dark:text-slate-400">Collected So Far</div>
                <div className="text-2xl font-bold text-teal-600 dark:text-teal-400 font-mono tabular-nums">
                  {summary.collectionRatePercent}%
                </div>
              </div>
              <button
                onClick={() => onNavigate('student-fee-accounts')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-2"
              >
                <Users className="w-4 h-4" /> {terms.learnerSingular} Accounts
              </button>
              <button
                onClick={() => onNavigate('finance-hub')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-2"
              >
                Open Fees &amp; Finance <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">Expected Fees</div>
              <div className="text-xl font-bold text-slate-900 dark:text-white mt-1 font-mono tabular-nums">
                {formatUGX(summary.expectedUGX)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                {classFilter === 'ALL' ? `All active billed ${terms.learnerPlural.toLowerCase()}` : classFilter}
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">Money Received</div>
              <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 font-mono tabular-nums">
                {formatUGX(summary.collectedUGX)}
              </div>
              <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 font-mono tabular-nums">
                {summary.receiptsCount} completed receipts
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">Outstanding Arrears</div>
              <div className="text-xl font-bold text-rose-600 dark:text-rose-400 mt-1 font-mono tabular-nums">
                {formatUGX(summary.outstandingUGX)}
              </div>
              <button
                onClick={() => onNavigate('student-fee-accounts')}
                className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline mt-1 font-semibold"
              >
                Inspect unpaid accounts &rarr;
              </button>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-semibold">
                <span>Total Expenditure</span>
                <TrendingDown className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-1 font-mono tabular-nums">
                {formatUGX(summary.expenditureUGX)}
              </div>
              <div className={`text-[11px] mt-1 font-semibold font-mono tabular-nums ${netBalanceUGX >= 0 ? 'text-teal-600 dark:text-teal-400' : 'text-rose-500'}`}>
                Net Cashflow: {formatUGX(netBalanceUGX)}
              </div>
            </div>
          </div>

          {/* Class Collection & Payment Method Visual Breakdowns */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-blue-500" />
                  Collection Progress by {terms.cohortSingular}
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {classSummaries.length} {terms.cohortPlural.toLowerCase()}
                </span>
              </div>

              {classSummaries.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                  No fee accounts found for the selected filter.
                </p>
              ) : (
                <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                  {classSummaries.map((row) => {
                    const pct = row.expectedUGX > 0 ? Math.min(100, Math.round((row.collectedUGX / row.expectedUGX) * 100)) : 0;
                    return (
                      <div key={row.classGrade} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {row.classGrade} <span className="text-slate-400 font-normal">({row.studentCount})</span>
                          </span>
                          <span className="font-mono font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                            {formatUGX(row.collectedUGX)} / {formatUGX(row.expectedUGX)} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-950 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${pct >= 75 ? 'bg-emerald-500' : pct >= 40 ? 'bg-blue-500' : 'bg-amber-500'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-purple-500" />
                  Payment Channel Breakdown
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Completed collections
                </span>
              </div>

              {methodRows.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                  No completed fee payment transactions match the selected filter.
                </p>
              ) : (
                <div className="space-y-3">
                  {methodRows.map((m) => (
                    <div key={m.method} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{m.method}</span>
                        <span className="font-mono font-bold text-purple-600 dark:text-purple-400 tabular-nums">
                          {formatUGX(m.amount)} ({m.percent}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-950 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-blue-600 to-purple-500 transition-all"
                          style={{ width: `${m.percent}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Bursar Daily Cash & Receipts View */}
      {activeView === 'BURSAR' && (
        <div className="space-y-6">
          <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Bursar Daily Fee Desk</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Today&apos;s collections: <strong className="text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">{formatUGX(summary.todayUGX)}</strong> &bull; {summary.receiptsCount} official receipts issued &bull; Expenditure: <strong className="text-amber-600 dark:text-amber-400 font-mono tabular-nums">{formatUGX(summary.expenditureUGX)}</strong>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => onNavigate('payment-processing')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-2"
              >
                <Plus className="w-4 h-4" /> Record Payment
              </button>
              <button
                onClick={() => onNavigate('student-fee-accounts')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-2"
              >
                <Users className="w-4 h-4" /> Fee Accounts
              </button>
              <button
                onClick={() => onNavigate('receipts-management')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-2"
              >
                <Receipt className="w-4 h-4" /> Receipts
              </button>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
              Recent Fee Payments
            </h3>
            {recentPayments.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                No school fee payments recorded for the current filter.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentPayments.slice(0, 8).map((p) => (
                  <div
                    key={p.id}
                    className="py-3 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-mono font-bold text-blue-600 dark:text-blue-400">
                        {p.receiptNumber || p.transactionReference || 'Pending Receipt'}
                      </div>
                      <div className="text-slate-600 dark:text-slate-400">
                        {p.studentName} {p.classGrade ? `(${p.classGrade})` : ''} &bull; {p.paymentMethod}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatUGX(p.amountPaidUGX)}
                      </div>
                      <div className="text-[11px] text-slate-500">{p.status}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Parent Strictly Linked-Child Fees View */}
      {activeView === 'PARENT' && (
        <div className="space-y-4">
          <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Your {terms.learnerPlural}&apos;s Fees</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Only {terms.learnerPlural.toLowerCase()} linked to your account are shown here.
              </p>
            </div>
            <button
              onClick={() => onNavigate('parent-portal')}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-2 self-start"
            >
              <Wallet className="w-4 h-4" /> Open {terms.guardianLabel} Portal
            </button>
          </div>

          {linkedChildren.length === 0 ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 text-center space-y-2">
              <Lock className="w-7 h-7 text-slate-400 mx-auto" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                No Linked {terms.learnerPlural} Found
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Ask the office or Bursar to link your account so you can view balances and pay fees.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {linkedChildren.map((child) => (
                <div
                  key={child.id}
                  className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4"
                >
                  <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">{child.fullName}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {child.admissionNumber} &bull; {child.classGrade} {child.stream || ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Balance Due</div>
                      <div className="text-lg font-mono font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                        {formatUGX(Number(child.feeSummary?.outstandingBalanceUGX || 0))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 text-xs py-1">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Total Fees</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatUGX(Number(child.feeSummary?.totalBilledUGX || 0))}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Paid</span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatUGX(Number(child.feeSummary?.totalPaidUGX || 0))}
                      </span>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      onClick={() => onNavigate('payment-processing')}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-2"
                    >
                      <Smartphone className="w-4 h-4" /> Pay Fees (MTN / Airtel / Pesapal)
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

