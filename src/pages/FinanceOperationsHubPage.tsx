import React, { useState, useEffect } from 'react';
import {
  Wallet,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Smartphone,
  Receipt,
  Award,
  PieChart,
  BookOpen,
  FileSpreadsheet,
  Plus,
  ArrowUpRight,
  Layers,
  CreditCard,
  ShieldCheck,
  Bell,
  Lock,
  RotateCcw,
  Check,
  X,
} from 'lucide-react';
import {
  getStudentFeeAccounts,
  getPaymentRecords,
  getFinancialTransactions,
  getBudgets,
  fetchV7FinanceDashboard,
  fetchFeeAdjustments,
  reviewFeeAdjustment,
  formatUGX,
} from '../services/financeApi';
import { useAuth } from '../context/AuthContext';
import type { StudentFeeAccount, PaymentRecord, FinancialTransaction, BudgetItem } from '../types';

interface FinanceOperationsHubPageProps {
  onNavigate: (view: string) => void;
}

export const FinanceOperationsHubPage: React.FC<FinanceOperationsHubPageProps> = ({ onNavigate }) => {
  const { user, schoolProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<StudentFeeAccount[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);
  const [budgets, setBudgets] = useState<BudgetItem[]>([]);
  const [dashboardSummary, setDashboardSummary] = useState<any>(null);
  const [adjustments, setAdjustments] = useState<any[]>([]);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [accs, pays, txs, bdgs, dashRes, adjRes] = await Promise.all([
        getStudentFeeAccounts(),
        getPaymentRecords(),
        getFinancialTransactions(),
        getBudgets(),
        fetchV7FinanceDashboard().catch(() => null),
        fetchFeeAdjustments().catch(() => []),
      ]);
      setAccounts(accs);
      setPayments(pays);
      setTransactions(txs);
      setBudgets(bdgs);
      if (dashRes?.summary) {
        setDashboardSummary(dashRes.summary);
        if (Array.isArray(dashRes.recentPayments) && dashRes.recentPayments.length > 0) {
          setPayments(dashRes.recentPayments);
        }
      }
      setAdjustments(Array.isArray(adjRes) ? adjRes : []);
    } catch (err) {
      console.error('Failed to load finance hub data:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleReviewAdjustment = async (id: string, decision: 'APPROVE' | 'REJECT') => {
    setReviewingId(id);
    setNotice(null);
    try {
      await reviewFeeAdjustment(id, decision, `${decision} via Finance Operations Hub`);
      setNotice({
        type: 'success',
        text: `Adjustment ${decision === 'APPROVE' ? 'approved and ledger updated' : 'rejected'}.`,
      });
      await loadData();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Unable to process adjustment review.' });
    } finally {
      setReviewingId(null);
    }
  };

  // KPIs (prefer server-authoritative summary when available)
  const totalBilled = dashboardSummary?.totalExpectedUGX ?? accounts.reduce((sum, a) => sum + a.netBilledUGX, 0);
  const totalPaid = dashboardSummary?.totalCollectedUGX ?? accounts.reduce((sum, a) => sum + a.totalPaidUGX, 0);
  const totalOutstanding = dashboardSummary?.totalOutstandingUGX ?? accounts.reduce((sum, a) => sum + a.outstandingBalanceUGX, 0);
  const collectionRate =
    dashboardSummary?.collectionRatePercent ?? (totalBilled > 0 ? Math.round((totalPaid / totalBilled) * 100) : 0);

  const todayStr = new Date().toISOString().split('T')[0];
  const todayPayments = payments.filter((p) => p.date === todayStr && p.status === 'Completed');
  const todayCollection =
    dashboardSummary?.dailyCollectionsUGX ?? todayPayments.reduce((sum, p) => sum + p.amountPaidUGX, 0);

  const totalScholarshipsUGX = accounts.reduce((sum, a) => sum + a.totalScholarshipUGX, 0);

  const totalExpenses = transactions
    .filter((t) => t.transactionType === 'Expense' && t.approvalStatus === 'Approved')
    .reduce((sum, t) => sum + t.amountUGX, 0);

  const totalNetRevenue = totalPaid - totalExpenses;
  const pendingAdjustments = adjustments.filter((a) => a.status === 'PENDING_APPROVAL');

  const moduleTiles = [
    {
      id: 'fee-structures',
      title: 'Fee Structures',
      desc: 'Class, term & category fee setups',
      icon: Layers,
      color: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
      badge: 'Setup',
    },
    {
      id: 'student-fee-accounts',
      title: 'Student Fee Accounts',
      desc: 'Student balances, statements & passports',
      icon: CreditCard,
      color: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
      badge: `${dashboardSummary?.totalAccounts ?? accounts.length} Accounts`,
    },
    {
      id: 'payment-processing',
      title: 'Payment & MoMo Engine',
      desc: 'Cash, Bank & MTN/Airtel MoMo collection',
      icon: Smartphone,
      color: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
      badge: 'Verified Only',
    },
    {
      id: 'receipts-management',
      title: 'Receipt Engine & Verification',
      desc: 'Sequential receipts, SHA-256 verification & reprints',
      icon: Receipt,
      color: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
      badge: `${dashboardSummary?.issuedReceiptsCount ?? payments.filter((p) => p.status === 'Completed').length} Issued`,
    },
    {
      id: 'scholarships-discounts',
      title: 'Scholarships & Bursaries',
      desc: 'Merit, sports, sibling & staff waivers',
      icon: Award,
      color: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
      badge: formatUGX(totalScholarshipsUGX),
    },
    {
      id: 'budget-management',
      title: 'Budget Management',
      desc: 'Termly allocation vs actual spending',
      icon: PieChart,
      color: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
      badge: `${budgets.length} Budgets`,
    },
    {
      id: 'income-expenditure',
      title: 'Cashbook & Expenses',
      desc: 'Expenditure vouchers & ledger entries',
      icon: BookOpen,
      color: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
      badge: 'Approval Flow',
    },
    {
      id: 'financial-reports',
      title: 'Financial Reports',
      desc: 'Collection, defaulters & adjustments audit',
      icon: FileSpreadsheet,
      color: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20',
      badge: 'PDF / Excel / CSV',
    },
    {
      id: 'financial-dashboards',
      title: 'Role Dashboards',
      desc: 'Headteacher, Bursar & Parent views',
      icon: ShieldCheck,
      color: 'bg-teal-500/10 text-teal-400 border-teal-500/20',
      badge: 'Executive',
    },
    {
      id: 'payment-reminders',
      title: 'Fee Reminders',
      desc: 'Automated SMS, WhatsApp & Email warnings',
      icon: Bell,
      color: 'bg-orange-500/10 text-orange-400 border-orange-500/20',
      badge: 'Multi-Channel',
    },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner Branding */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 border border-slate-800 p-6 shadow-xl">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2 text-xs">
              <span className="px-2.5 py-0.5 rounded bg-blue-500/20 border border-blue-400/30 text-blue-300 font-bold uppercase tracking-wider">
                {schoolProfile?.schoolName || (schoolProfile as any)?.name || 'School Operations'}
              </span>
              <span className="text-slate-400">VINEXSAH TECHNOLOGIES</span>
            </div>
            <h1 className="text-2xl font-extrabold text-white tracking-tight">
              Fees and Finance
            </h1>
            <p className="text-slate-300 text-xs mt-1 max-w-2xl leading-relaxed">
              Manage student fees, cash and mobile money payments, official receipts, bursaries, budgets, and school cashbooks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              id="btn-fast-payment"
              onClick={() => onNavigate('payment-processing')}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/30 transition-all flex items-center gap-2"
            >
              <Plus className="w-4 h-4" /> Record Payment
            </button>
            <button
              onClick={() => onNavigate('receipts-management')}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition-all flex items-center gap-2"
            >
              <Receipt className="w-4 h-4" /> Receipts
            </button>
            <button
              id="btn-view-reports"
              onClick={() => onNavigate('financial-reports')}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition-all flex items-center gap-2"
            >
              <FileSpreadsheet className="w-4 h-4" /> Finance Reports
            </button>
          </div>
        </div>
      </div>

      {/* Strict Ledger Isolation Notice */}
      <div className="p-3.5 rounded-xl bg-slate-900 border border-blue-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2.5 text-slate-200">
          <Lock className="w-4 h-4 text-blue-400 shrink-0" />
          <span>
            <strong className="text-white">School Fees Only:</strong> Student fees, bursaries, and cashbook balances are kept separate from SchoolSoul system billing.
          </span>
        </div>
        <span className="text-[11px] font-mono text-blue-300 shrink-0">
          Dual-Control Reversals Active
        </span>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            notice.type === 'success'
              ? 'bg-emerald-950/50 border-emerald-700 text-emerald-200'
              : 'bg-rose-950/50 border-rose-700 text-rose-200'
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-md">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-400">Expected Fees</span>
            <div className="p-2 rounded-xl bg-blue-500/10 text-blue-400">
              <Wallet className="w-5 h-5" />
            </div>
          </div>
          <div className="text-xl font-extrabold text-white tracking-tight font-mono tabular-nums">
            {formatUGX(totalBilled)}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-emerald-400 font-bold flex items-center gap-1 font-mono tabular-nums">
              <ArrowUpRight className="w-3.5 h-3.5" /> {formatUGX(totalPaid)}
            </span>
            <span className="text-slate-400 font-mono tabular-nums">{collectionRate}% Paid</span>
          </div>
          <div className="w-full bg-slate-800 h-2 rounded-full mt-3 overflow-hidden">
            <div
              className="bg-emerald-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, collectionRate)}%` }}
            />
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-md">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-400">Outstanding Fees</span>
            <div className="p-2 rounded-xl bg-rose-500/10 text-rose-400">
              <AlertCircle className="w-5 h-5" />
            </div>
          </div>
          <div className="text-xl font-extrabold text-rose-400 tracking-tight font-mono tabular-nums">
            {formatUGX(totalOutstanding)}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-slate-400">
            <span>Students with balance: {accounts.filter((a) => a.outstandingBalanceUGX > 0).length}</span>
            <button onClick={() => onNavigate('student-fee-accounts')} className="text-blue-400 hover:underline font-medium">
              View All
            </button>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-md">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-400">Today&apos;s Collections</span>
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
          <div className="text-xl font-extrabold text-emerald-400 tracking-tight font-mono tabular-nums">
            {formatUGX(todayCollection)}
          </div>
          <div className="mt-2 text-xs text-slate-400">
            {todayPayments.length} receipt(s) issued today
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-md">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-400">Money Received Net</span>
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div
            className={`text-xl font-extrabold tracking-tight font-mono tabular-nums ${
              totalNetRevenue >= 0 ? 'text-white' : 'text-rose-400'
            }`}
          >
            {formatUGX(totalNetRevenue)}
          </div>
          <div className="mt-2 text-xs text-slate-400 flex items-center justify-between">
            <span className="font-mono tabular-nums">Expenses: {formatUGX(totalExpenses)}</span>
            <span className="text-amber-400 font-semibold">
              {pendingAdjustments.length > 0 ? `${pendingAdjustments.length} Pending Reversal` : 'Balanced'}
            </span>
          </div>
        </div>
      </div>

      {/* Pending Dual-Control Reversal / Adjustment Queue */}
      {pendingAdjustments.length > 0 && (
        <div className="p-5 rounded-2xl bg-slate-900 border border-amber-500/30 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-amber-300 flex items-center gap-2">
              <RotateCcw className="w-4 h-4" /> Pending Payment Reversal &amp; Adjustment Approvals ({pendingAdjustments.length})
            </h2>
            <span className="text-[11px] text-slate-400">
              Separation of Duties: Requesters cannot self-approve reversals
            </span>
          </div>
          <div className="space-y-2">
            {pendingAdjustments.map((adj) => {
              const isSelfRequester = user?.id && adj.requestedByUserId === user.id;
              return (
                <div
                  key={adj.id}
                  className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-white">
                      {adj.studentName} &bull; <span className="font-mono text-blue-400">{adj.receiptNumber || adj.paymentId}</span>
                    </div>
                    <div className="text-slate-400 mt-0.5">
                      Amount: <span className="font-mono text-amber-300 font-bold">{formatUGX(adj.amountUGX)}</span> &bull; Requested by {adj.requestedByName} &bull; Reason: &ldquo;{adj.reason}&rdquo;
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isSelfRequester ? (
                      <span className="text-[11px] text-amber-400 font-semibold">
                        Awaiting second approver
                      </span>
                    ) : (
                      <>
                        <button
                          disabled={reviewingId === adj.id}
                          onClick={() => handleReviewAdjustment(adj.id, 'APPROVE')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1 disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          disabled={reviewingId === adj.id}
                          onClick={() => handleReviewAdjustment(adj.id, 'REJECT')}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-rose-300 border border-rose-500/30 font-bold flex items-center gap-1 disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Module Navigation Grid */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-400" /> Financial Engine Modules
          </h2>
          <span className="text-xs text-slate-400">{moduleTiles.length} Sub-Modules Integrated</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {moduleTiles.map((tile) => {
            const Icon = tile.icon;
            return (
              <button
                key={tile.id}
                id={`btn-module-${tile.id}`}
                onClick={() => onNavigate(tile.id)}
                className="p-4 rounded-2xl bg-slate-900 border border-slate-800 text-left transition-all hover:border-slate-700 hover:shadow-lg group"
              >
                <div className="flex items-start justify-between mb-3">
                  <div className={`p-2.5 rounded-xl border ${tile.color}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-semibold font-mono">
                    {tile.badge}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-white group-hover:text-blue-400 transition-colors">
                  {tile.title}
                </h3>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">{tile.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Recent Activity & Payment Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 p-5 rounded-2xl bg-slate-900 border border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Receipt className="w-4 h-4 text-emerald-400" /> Recent School Fee Receipts
            </h3>
            <button
              onClick={() => onNavigate('receipts-management')}
              className="text-xs text-blue-400 hover:underline font-semibold"
            >
              Open Receipt Engine &rarr;
            </button>
          </div>

          {payments.length === 0 ? (
            <div className="p-8 text-center text-slate-500 text-xs">
              No school fee payments recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase text-[10px] tracking-wider">
                    <th className="pb-3">Receipt No</th>
                    <th className="pb-3">Student Name</th>
                    <th className="pb-3">Class</th>
                    <th className="pb-3">Method</th>
                    <th className="pb-3 text-right">Amount</th>
                    <th className="pb-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-slate-300">
                  {payments.slice(0, 6).map((pay) => (
                    <tr key={pay.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 font-mono font-bold text-blue-400">
                        {pay.receiptNumber || 'PENDING'}
                      </td>
                      <td className="py-3 font-semibold text-white">{pay.studentName}</td>
                      <td className="py-3 text-slate-400">{pay.classGrade}</td>
                      <td className="py-3">
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-medium text-[11px]">
                          {pay.paymentMethod}
                        </span>
                      </td>
                      <td className="py-3 text-right font-extrabold text-emerald-400 font-mono tabular-nums">
                        {formatUGX(pay.amountPaidUGX)}
                      </td>
                      <td className="py-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            pay.status === 'Completed'
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : pay.status === 'Pending Verification'
                              ? 'bg-amber-500/10 text-amber-300 border border-amber-500/20'
                              : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                          }`}
                        >
                          {pay.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
              <PieChart className="w-4 h-4 text-purple-400" /> Budget Spending Status
            </h3>

            {budgets.length === 0 ? (
              <div className="p-6 text-center text-slate-500 text-xs">
                No active budget items defined.
              </div>
            ) : (
              <div className="space-y-4">
                {budgets.slice(0, 3).map((bdg) => {
                  const pct = bdg.allocatedAmountUGX > 0 ? Math.min(100, Math.round((bdg.actualSpentUGX / bdg.allocatedAmountUGX) * 100)) : 0;
                  return (
                    <div key={bdg.id} className="p-3 rounded-xl bg-slate-800/50 border border-slate-700/50">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-200">
                        <span className="truncate">{bdg.title}</span>
                        <span className="font-mono text-purple-300 tabular-nums">{pct}%</span>
                      </div>
                      <div className="w-full bg-slate-900 h-1.5 rounded-full mt-2 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            pct > 90 ? 'bg-rose-500' : pct > 70 ? 'bg-amber-500' : 'bg-purple-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                        <span>Spent: {formatUGX(bdg.actualSpentUGX)}</span>
                        <span>Budget: {formatUGX(bdg.allocatedAmountUGX)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <button
            onClick={() => onNavigate('budget-management')}
            className="w-full mt-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 transition-all text-center"
          >
            Manage School Budgets &rarr;
          </button>
        </div>
      </div>
    </div>
  );
};
