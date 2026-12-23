import React, { useState, useEffect } from 'react';
import {
  FileSpreadsheet,
  Printer,
  Download,
  Lock,
} from 'lucide-react';
import { V26AccountingStatementsBar } from '../components/V26Panels';
import {
  getStudentFeeAccounts,
  getPaymentRecords,
  getFinancialTransactions,
  getBudgets,
  fetchV7FeeAccounts,
  fetchV7Payments,
  fetchFeeAdjustments,
  formatUGX,
} from '../services/financeApi';
import { exportTableToPDF, exportToExcelXLS, exportToCSV } from '../utils/exportUtils';
import { useAuth } from '../context/AuthContext';
import type { StudentFeeAccount, PaymentRecord, FinancialTransaction, BudgetItem } from '../types';

export const FinancialReportingPage: React.FC = () => {
  const { schoolProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [activeReport, setActiveReport] = useState<
    'COLLECTION' | 'DEFAULTERS' | 'INCOME_EXPENSE' | 'BUDGET_PERFORMANCE' | 'AUDIT_TRAIL'
  >('COLLECTION');

  const [accounts, setAccounts] = useState<StudentFeeAccount[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);
  const [budgets, setBudgets] = useState<BudgetItem[]>([]);
  const [adjustments, setAdjustments] = useState<any[]>([]);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [v7Accs, v7Pays, localAccs, localPays, txs, bdgs, adjs] = await Promise.all([
        fetchV7FeeAccounts().catch(() => null),
        fetchV7Payments().catch(() => null),
        getStudentFeeAccounts().catch(() => []),
        getPaymentRecords().catch(() => []),
        getFinancialTransactions().catch(() => []),
        getBudgets().catch(() => []),
        fetchFeeAdjustments().catch(() => []),
      ]);
      setAccounts(Array.isArray(v7Accs) && v7Accs.length > 0 ? v7Accs : localAccs);
      setPayments(Array.isArray(v7Pays) ? v7Pays : localPays);
      setTransactions(txs);
      setBudgets(bdgs);
      setAdjustments(Array.isArray(adjs) ? adjs : []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const defaulters = accounts.filter((a) => a.outstandingBalanceUGX > 0);
  const completedPayments = payments.filter((p) => p.status === 'Completed');

  const handleExport = async (format: 'pdf' | 'xls' | 'csv') => {
    const schoolName = schoolProfile?.schoolName || 'SchoolSoul Institution';
    const stamp = new Date().toISOString().slice(0, 10);

    let title = 'Financial Report';
    let columns: Array<{ key: string; label: string }> = [];
    let rows: Array<Record<string, any>> = [];
    let summaryLines: string[] = [];

    if (activeReport === 'COLLECTION') {
      title = 'Fee Collection Summary';
      columns = [
        { key: 'receiptNumber', label: 'Receipt No' },
        { key: 'date', label: 'Date' },
        { key: 'studentName', label: 'Student Name' },
        { key: 'classGrade', label: 'Class' },
        { key: 'paymentMethod', label: 'Payment Method' },
        { key: 'transactionReference', label: 'Reference' },
        { key: 'amountPaidUGX', label: 'Amount Paid (UGX)' },
        { key: 'newBalanceUGX', label: 'Balance (UGX)' },
      ];
      rows = completedPayments;
      const total = completedPayments.reduce((s, p) => s + Number(p.amountPaidUGX || 0), 0);
      summaryLines = [`Verified Receipts: ${completedPayments.length} | Total Collected: ${formatUGX(total)}`];
    } else if (activeReport === 'DEFAULTERS') {
      title = 'Outstanding Fee Defaulters Register';
      columns = [
        { key: 'admissionNumber', label: 'Admission #' },
        { key: 'studentName', label: 'Student Name' },
        { key: 'classGrade', label: 'Class' },
        { key: 'residenceType', label: 'Residence' },
        { key: 'netBilledUGX', label: 'Net Billed' },
        { key: 'totalPaidUGX', label: 'Total Paid' },
        { key: 'outstandingBalanceUGX', label: 'Deficit (UGX)' },
      ];
      rows = defaulters;
      const deficit = defaulters.reduce((s, d) => s + Number(d.outstandingBalanceUGX || 0), 0);
      summaryLines = [`Defaulters Count: ${defaulters.length} | Total Deficit: ${formatUGX(deficit)}`];
    } else if (activeReport === 'INCOME_EXPENSE') {
      title = 'Cashbook Income & Expenditure Statement';
      columns = [
        { key: 'voucherNumber', label: 'Voucher #' },
        { key: 'date', label: 'Date' },
        { key: 'transactionType', label: 'Type' },
        { key: 'category', label: 'Category' },
        { key: 'description', label: 'Description' },
        { key: 'amountUGX', label: 'Amount (UGX)' },
      ];
      rows = transactions;
    } else if (activeReport === 'BUDGET_PERFORMANCE') {
      title = 'Budget Variance Performance';
      columns = [
        { key: 'title', label: 'Budget Title' },
        { key: 'category', label: 'Category' },
        { key: 'allocatedAmountUGX', label: 'Allocated (UGX)' },
        { key: 'actualSpentUGX', label: 'Spent (UGX)' },
        { key: 'varianceUGX', label: 'Variance (UGX)' },
      ];
      rows = budgets;
    } else {
      title = 'Payment Reversals & Adjustments Audit Trail';
      columns = [
        { key: 'receiptNumber', label: 'Receipt #' },
        { key: 'studentName', label: 'Student' },
        { key: 'adjustmentType', label: 'Type' },
        { key: 'amountUGX', label: 'Amount (UGX)' },
        { key: 'reason', label: 'Reason' },
        { key: 'requestedByName', label: 'Requested By' },
        { key: 'reviewedByName', label: 'Reviewed By' },
        { key: 'status', label: 'Status' },
      ];
      rows = adjustments;
    }

    const baseName = `finance-${activeReport.toLowerCase()}-${stamp}`;
    if (format === 'csv') {
      exportToCSV(baseName, columns, rows);
    } else if (format === 'xls') {
      exportToExcelXLS(baseName, title, schoolName, columns, rows, summaryLines);
    } else {
      await exportTableToPDF(baseName, {
        title,
        subtitle: `School Fees Accounts • Exported ${stamp}`,
        schoolName,
        columns,
        rows,
        summaryLines,
        orientation: 'landscape',
      });
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <V26AccountingStatementsBar />
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-white flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-cyan-400" /> Financial Reporting &amp; Audit Analytics
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Exportable school financial statements, defaulter registers, budget variances, and reversal audit trails.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <span className="px-3 py-1.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-300 text-xs font-semibold flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" /> School Fees Accounts
          </span>
          <button
            onClick={() => handleExport('pdf')}
            className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold transition-all flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            onClick={() => handleExport('xls')}
            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold transition-all flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            onClick={() => handleExport('csv')}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700"
          >
            CSV
          </button>
          <button
            onClick={() => window.print()}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
        </div>
      </div>

      {/* Report Switcher Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-2 overflow-x-auto">
        <button
          onClick={() => setActiveReport('COLLECTION')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 ${
            activeReport === 'COLLECTION' ? 'bg-cyan-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          Fee Collection Summary
        </button>
        <button
          onClick={() => setActiveReport('DEFAULTERS')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 ${
            activeReport === 'DEFAULTERS' ? 'bg-rose-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          Fee Defaulters List ({defaulters.length})
        </button>
        <button
          onClick={() => setActiveReport('INCOME_EXPENSE')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 ${
            activeReport === 'INCOME_EXPENSE' ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          Income &amp; Expense Statement
        </button>
        <button
          onClick={() => setActiveReport('BUDGET_PERFORMANCE')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 ${
            activeReport === 'BUDGET_PERFORMANCE' ? 'bg-purple-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          Budget Performance
        </button>
        <button
          onClick={() => setActiveReport('AUDIT_TRAIL')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 ${
            activeReport === 'AUDIT_TRAIL' ? 'bg-amber-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          Adjustments &amp; Reversals ({adjustments.length})
        </button>
      </div>

      {/* Report Content Panel */}
      <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-6">
        {activeReport === 'COLLECTION' && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-white uppercase tracking-wider">
              Termly Fee Collection Breakdown ({completedPayments.length} Verified Receipts)
            </h2>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase text-[10px]">
                    <th className="pb-3">Receipt No</th>
                    <th className="pb-3">Date</th>
                    <th className="pb-3">Student Name</th>
                    <th className="pb-3">Class Grade</th>
                    <th className="pb-3">Payment Method</th>
                    <th className="pb-3 text-right">Amount Paid (UGX)</th>
                    <th className="pb-3 text-right">Remaining Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-slate-300">
                  {completedPayments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 font-mono font-bold text-cyan-400">{p.receiptNumber}</td>
                      <td className="py-3 font-mono text-slate-400">{p.date}</td>
                      <td className="py-3 font-semibold text-white">{p.studentName}</td>
                      <td className="py-3 text-slate-400">{p.classGrade}</td>
                      <td className="py-3">{p.paymentMethod}</td>
                      <td className="py-3 text-right font-extrabold text-emerald-400 font-mono tabular-nums">
                        {formatUGX(p.amountPaidUGX)}
                      </td>
                      <td className="py-3 text-right font-bold text-rose-400 font-mono tabular-nums">
                        {formatUGX(p.newBalanceUGX)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeReport === 'DEFAULTERS' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-rose-400 uppercase tracking-wider">
                Outstanding Fee Defaulters Register ({defaulters.length} Students)
              </h2>
              <span className="text-xs text-slate-300 font-bold font-mono tabular-nums">
                Total Deficit: {formatUGX(defaulters.reduce((s, d) => s + d.outstandingBalanceUGX, 0))}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase text-[10px]">
                    <th className="pb-3">Student Name</th>
                    <th className="pb-3">Admission #</th>
                    <th className="pb-3">Class Grade</th>
                    <th className="pb-3 text-right">Net Billed</th>
                    <th className="pb-3 text-right">Total Paid</th>
                    <th className="pb-3 text-right">Deficit Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-slate-300">
                  {defaulters.map((d) => (
                    <tr key={d.id}>
                      <td className="py-3 font-bold text-white">{d.studentName}</td>
                      <td className="py-3 font-mono text-slate-400">{d.admissionNumber}</td>
                      <td className="py-3 text-slate-300">
                        {d.classGrade} ({d.residenceType})
                      </td>
                      <td className="py-3 text-right font-medium text-slate-400 font-mono tabular-nums">
                        {formatUGX(d.netBilledUGX)}
                      </td>
                      <td className="py-3 text-right font-semibold text-emerald-400 font-mono tabular-nums">
                        {formatUGX(d.totalPaidUGX)}
                      </td>
                      <td className="py-3 text-right font-black text-rose-400 font-mono tabular-nums">
                        {formatUGX(d.outstandingBalanceUGX)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeReport === 'INCOME_EXPENSE' && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-white uppercase tracking-wider">
              Cashbook Income &amp; Expenditure Statement
            </h2>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase text-[10px]">
                    <th className="pb-3">Voucher #</th>
                    <th className="pb-3">Type</th>
                    <th className="pb-3">Category</th>
                    <th className="pb-3">Description</th>
                    <th className="pb-3 text-right">Amount (UGX)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-slate-300">
                  {transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-3 font-mono font-bold text-blue-400">
                        {tx.voucherNumber || (tx as any).receiptOrRefNumber || tx.id}
                      </td>
                      <td className="py-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            tx.transactionType === 'Income'
                              ? 'bg-emerald-500/10 text-emerald-400'
                              : 'bg-rose-500/10 text-rose-400'
                          }`}
                        >
                          {tx.transactionType}
                        </span>
                      </td>
                      <td className="py-3 font-semibold text-white">{tx.category}</td>
                      <td className="py-3 text-slate-400">{tx.description}</td>
                      <td
                        className={`py-3 text-right font-extrabold font-mono tabular-nums ${
                          tx.transactionType === 'Income' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatUGX(tx.amountUGX)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeReport === 'BUDGET_PERFORMANCE' && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-white uppercase tracking-wider">
              Budget Allocated vs Actual Variance Performance
            </h2>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase text-[10px]">
                    <th className="pb-3">Budget Title</th>
                    <th className="pb-3">Category</th>
                    <th className="pb-3 text-right">Allocated (UGX)</th>
                    <th className="pb-3 text-right">Actual Spent (UGX)</th>
                    <th className="pb-3 text-right">Remaining Variance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-slate-300">
                  {budgets.map((b) => (
                    <tr key={b.id}>
                      <td className="py-3 font-bold text-white">{b.title}</td>
                      <td className="py-3 text-purple-300">{b.category}</td>
                      <td className="py-3 text-right font-semibold text-white font-mono tabular-nums">
                        {formatUGX(b.allocatedAmountUGX)}
                      </td>
                      <td className="py-3 text-right font-extrabold text-purple-400 font-mono tabular-nums">
                        {formatUGX(b.actualSpentUGX)}
                      </td>
                      <td className="py-3 text-right font-black text-emerald-400 font-mono tabular-nums">
                        {formatUGX(b.varianceUGX)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeReport === 'AUDIT_TRAIL' && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-amber-300 uppercase tracking-wider">
              Authorised Payment Reversals &amp; Adjustments Audit Trail
            </h2>

            {adjustments.length === 0 ? (
              <div className="p-8 text-center text-slate-500 text-xs">
                No payment reversal or adjustment requests have been logged.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase text-[10px]">
                      <th className="pb-3">Receipt #</th>
                      <th className="pb-3">Student</th>
                      <th className="pb-3">Reason</th>
                      <th className="pb-3">Requested By</th>
                      <th className="pb-3">Reviewed By</th>
                      <th className="pb-3 text-right">Amount (UGX)</th>
                      <th className="pb-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 text-slate-300">
                    {adjustments.map((adj) => (
                      <tr key={adj.id}>
                        <td className="py-3 font-mono font-bold text-blue-400">{adj.receiptNumber || adj.paymentId}</td>
                        <td className="py-3 font-semibold text-white">{adj.studentName}</td>
                        <td className="py-3 text-slate-400">{adj.reason}</td>
                        <td className="py-3">{adj.requestedByName}</td>
                        <td className="py-3">{adj.reviewedByName || 'Pending'}</td>
                        <td className="py-3 text-right font-mono font-bold text-amber-300 tabular-nums">
                          {formatUGX(adj.amountUGX)}
                        </td>
                        <td className="py-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              adj.status === 'APPROVED'
                                ? 'bg-emerald-500/10 text-emerald-400'
                                : adj.status === 'REJECTED'
                                ? 'bg-rose-500/10 text-rose-400'
                                : 'bg-amber-500/10 text-amber-300'
                            }`}
                          >
                            {adj.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
