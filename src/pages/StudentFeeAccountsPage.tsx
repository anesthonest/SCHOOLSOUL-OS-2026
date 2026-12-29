import React, { useState, useEffect, useMemo } from 'react';
import {
  CreditCard,
  Search,
  Filter,
  XCircle,
  Download,
  Printer,
  Eye,
  Award,
  Receipt,
  GraduationCap,
  FileSpreadsheet,
  RotateCcw,
  CheckCircle2,
  Edit3,
  Lock,
} from 'lucide-react';
import { downloadAuthenticatedPdf } from '../services/pdfDownloadHelper';
import { FinanceReconciliationPanel } from '../components/operations/SectorOperationsPanels';
import {
  getStudentFeeAccounts,
  getPaymentRecords,
  getScholarships,
  getFeeStructures,
  fetchV7FeeAccounts,
  fetchV7StudentStatement,
  assignFeeStructureToStudent,
  requestPaymentReversal,
  verifyAndSettleV7Payment,
  formatUGX,
  recalculateStudentAccount,
} from '../services/financeApi';
import { UniversalPaymentSelector } from '../components/billing/UniversalPaymentSelector';
import { exportTableToPDF, exportToExcelXLS, exportToCSV } from '../utils/exportUtils';
import { useAuth } from '../context/AuthContext';
import { getSectorTerminology } from '../services/sectorConfig';
import { fetchStudentFinancialStanding, type StudentFinancialStanding } from '../services/higherEdApi';
import type { StudentFeeAccount, PaymentRecord, ScholarshipRecord, FeeStructure } from '../types';

export const StudentFeeAccountsPage: React.FC = () => {
  const { schoolProfile } = useAuth();
  const terms = useMemo(() => getSectorTerminology(schoolProfile), [schoolProfile]);
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<StudentFeeAccount[]>([]);
  const [feeStructures, setFeeStructures] = useState<FeeStructure[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Selected student account detail modal
  const [selectedAccount, setSelectedAccount] = useState<StudentFeeAccount | null>(null);
  const [accountPayments, setAccountPayments] = useState<PaymentRecord[]>([]);
  const [accountScholarships, setAccountScholarships] = useState<ScholarshipRecord[]>([]);
  const [accountAdjustments, setAccountAdjustments] = useState<any[]>([]);
  const [financialStanding, setFinancialStanding] = useState<StudentFinancialStanding | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);

  // Fee billing adjustment form inside detail modal
  const [showBillingForm, setShowBillingForm] = useState(false);
  const [customBilledUGX, setCustomBilledUGX] = useState<string>('');
  const [selectedStructureId, setSelectedStructureId] = useState<string>('');
  const [savingBilling, setSavingBilling] = useState(false);

  // Reversal request inline modal
  const [reversalTarget, setReversalTarget] = useState<PaymentRecord | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [submittingReversal, setSubmittingReversal] = useState(false);

  useEffect(() => {
    loadAccounts();
  }, []);

  const loadAccounts = async () => {
    setLoading(true);
    try {
      const [v7Accounts, localAccounts, structures] = await Promise.all([
        fetchV7FeeAccounts().catch(() => null),
        getStudentFeeAccounts().catch(() => []),
        getFeeStructures().catch(() => []),
      ]);
      const merged = Array.isArray(v7Accounts) && v7Accounts.length > 0 ? v7Accounts : localAccounts;
      setAccounts(merged);
      setFeeStructures(structures);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenDetail = async (acc: StudentFeeAccount) => {
    setNotice(null);
    try {
      const stmt = await fetchV7StudentStatement(acc.studentId);
      setSelectedAccount(stmt.account || acc);
      setAccountPayments(stmt.payments || []);
      setAccountScholarships(stmt.scholarships || []);
      setAccountAdjustments(stmt.adjustments || []);
      setCustomBilledUGX(String((stmt.account || acc).totalBilledUGX || 0));
    } catch {
      const freshAcc = await recalculateStudentAccount(acc.studentId);
      const [allPays, allSchs] = await Promise.all([getPaymentRecords(), getScholarships()]);
      setSelectedAccount(freshAcc);
      setAccountPayments(allPays.filter((p) => p.studentId === acc.studentId));
      setAccountScholarships(allSchs.filter((s) => s.studentId === acc.studentId));
      setAccountAdjustments([]);
      setCustomBilledUGX(String(freshAcc.totalBilledUGX || 0));
    }
    if (terms.isHigherEd) {
      const standing = await fetchStudentFinancialStanding(acc.studentId).catch(() => null);
      setFinancialStanding(standing);
    } else {
      setFinancialStanding(null);
    }
    setShowBillingForm(false);
    setReversalTarget(null);
    setIsDetailOpen(true);
  };

  const handleAssignFeeBilling = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount) return;
    setSavingBilling(true);
    setNotice(null);
    try {
      const chosenStruct = feeStructures.find((fs) => fs.id === selectedStructureId);
      const billedVal = chosenStruct ? chosenStruct.totalMandatoryAmountUGX : Number(customBilledUGX);
      if (!Number.isFinite(billedVal) || billedVal < 0) {
        throw new Error('Enter a valid non-negative billed amount.');
      }
      await assignFeeStructureToStudent(selectedAccount.studentId, {
        feeStructureId: chosenStruct?.id,
        totalBilledUGX: billedVal,
      });
      setShowBillingForm(false);
      setNotice({ type: 'success', text: `Updated fee billing for ${selectedAccount.studentName}.` });
      await handleOpenDetail(selectedAccount);
      await loadAccounts();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Failed to update student fee billing.' });
    } finally {
      setSavingBilling(false);
    }
  };

  const handleSubmitReversal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversalTarget || !selectedAccount) return;
    setSubmittingReversal(true);
    setNotice(null);
    try {
      await requestPaymentReversal(reversalTarget.id, reversalReason);
      setNotice({
        type: 'success',
        text: `Reversal request submitted for ${reversalTarget.receiptNumber || reversalTarget.id}. Awaiting dual-control approval.`,
      });
      setReversalTarget(null);
      setReversalReason('');
      await handleOpenDetail(selectedAccount);
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Failed to submit reversal request.' });
    } finally {
      setSubmittingReversal(false);
    }
  };

  const handleVerifyPendingPayment = async (paymentId: string) => {
    if (!selectedAccount) return;
    setNotice(null);
    try {
      await verifyAndSettleV7Payment(paymentId);
      setNotice({ type: 'success', text: 'Payment verified, balance settled, and receipt issued.' });
      await handleOpenDetail(selectedAccount);
      await loadAccounts();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Payment could not be verified yet.' });
    }
  };

  const classOptions = useMemo(() => {
    const set = new Set<string>((accounts || []).map((a) => a.classGrade).filter(Boolean));
    return ['ALL', ...Array.from(set).sort()];
  }, [accounts]);

  const filteredAccounts = (accounts || []).filter((acc) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      String(acc.studentName || '').toLowerCase().includes(q) ||
      String(acc.admissionNumber || '').toLowerCase().includes(q) ||
      String(acc.studentId || '').toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'ALL' || acc.status === statusFilter;
    const matchesClass = classFilter === 'ALL' || acc.classGrade === classFilter;
    return matchesSearch && matchesStatus && matchesClass;
  });

  const totalBilled = filteredAccounts.reduce((sum, a) => sum + Number(a.netBilledUGX || 0), 0);
  const totalPaid = filteredAccounts.reduce((sum, a) => sum + Number(a.totalPaidUGX || 0), 0);
  const totalBalance = filteredAccounts.reduce((sum, a) => sum + Number(a.outstandingBalanceUGX || 0), 0);

  const exportColumns = [
    { key: 'admissionNumber', label: 'Admission #' },
    { key: 'studentName', label: 'Student Name' },
    { key: 'classGrade', label: 'Class' },
    { key: 'residenceType', label: 'Residence' },
    { key: 'totalBilledUGX', label: 'Gross Billed' },
    { key: 'totalScholarshipUGX', label: 'Scholarships' },
    { key: 'netBilledUGX', label: 'Net Billed' },
    { key: 'totalPaidUGX', label: 'Paid (UGX)' },
    { key: 'outstandingBalanceUGX', label: 'Balance Due' },
    { key: 'status', label: 'Status' },
  ];

  const handleExport = async (fmt: 'pdf' | 'xls' | 'csv') => {
    const schoolName = schoolProfile?.schoolName || 'SchoolSoul Institution';
    const stamp = new Date().toISOString().slice(0, 10);
    if (fmt === 'csv') {
      exportToCSV(`student-fee-accounts-${stamp}`, exportColumns, filteredAccounts);
    } else if (fmt === 'xls') {
      exportToExcelXLS(
        `student-fee-accounts-${stamp}`,
        'Student Fee Accounts Ledger',
        schoolName,
        exportColumns,
        filteredAccounts,
        [`Total Net Billed: ${formatUGX(totalBilled)} | Total Paid: ${formatUGX(totalPaid)} | Deficit: ${formatUGX(totalBalance)}`]
      );
    } else {
      await exportTableToPDF(`student-fee-accounts-${stamp}`, {
        title: 'Student Fee Accounts Ledger',
        subtitle: `Filter: ${classFilter} / ${statusFilter}`,
        schoolName,
        columns: exportColumns,
        rows: filteredAccounts,
        summaryLines: [`Total Net Billed: ${formatUGX(totalBilled)} | Total Paid: ${formatUGX(totalPaid)} | Total Deficit: ${formatUGX(totalBalance)}`],
        orientation: 'landscape',
      });
    }
  };

  const getStatusBadge = (status: StudentFeeAccount['status']) => {
    switch (status) {
      case 'Paid':
        return <span className="px-2.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 text-[10px] font-extrabold">Paid</span>;
      case 'Overpaid':
        return <span className="px-2.5 py-0.5 rounded bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20 text-[10px] font-extrabold">Overpaid</span>;
      case 'Partial':
        return <span className="px-2.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20 text-[10px] font-extrabold">Partial</span>;
      case 'Overdue':
      case 'Unpaid':
        return <span className="px-2.5 py-0.5 rounded bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20 text-[10px] font-extrabold">{status}</span>;
      default:
        return null;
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
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-blue-600 dark:text-blue-400" /> {terms.learnerSingular} Fee Accounts
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Isolated {terms.periodSingular.toLowerCase()} fee ledger linked to {terms.learnerSingular} Passports with itemized billing, scholarships, and receipt verification.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <div className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-mono tabular-nums">
            Billed: <span className="text-slate-900 dark:text-white font-extrabold">{formatUGX(totalBilled)}</span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 font-mono tabular-nums">
            Paid: <span className="text-emerald-700 dark:text-emerald-400 font-extrabold">{formatUGX(totalPaid)}</span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 font-mono tabular-nums">
            Deficit: <span className="text-rose-700 dark:text-rose-400 font-extrabold">{formatUGX(totalBalance)}</span>
          </div>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            notice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-700 text-rose-800 dark:text-rose-200'
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-bold">
            &times;
          </button>
        </div>
      )}

      {/* Filter & Export Bar */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row items-center justify-between gap-4">
        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${terms.learnerSingular.toLowerCase()} name, ID, ${terms.isHigherEd ? 'reg' : 'admission'} #...`}
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs focus:border-blue-500 focus:outline-hidden"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-end">
          <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
            <Filter className="w-3.5 h-3.5" />
            <span>Filter:</span>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs focus:outline-hidden"
          >
            <option value="ALL">All Statuses</option>
            <option value="Paid">Paid</option>
            <option value="Partial">Partial</option>
            <option value="Unpaid">Unpaid</option>
            <option value="Overpaid">Overpaid</option>
          </select>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs focus:outline-hidden"
          >
            {classOptions.map((cls) => (
              <option key={cls} value={cls}>
                {cls === 'ALL' ? `All ${terms.cohortSingular} Levels` : cls}
              </option>
            ))}
          </select>

          <button
            onClick={() => handleExport('pdf')}
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            onClick={() => handleExport('xls')}
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            onClick={() => handleExport('csv')}
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5"
          >
            CSV
          </button>
        </div>
      </div>

      {/* Mobile Fee Account Cards */}
      <div className="md:hidden space-y-3">
        {filteredAccounts.length === 0 ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
            No fee accounts match the current filters.
          </div>
        ) : (
          filteredAccounts.map((acc) => (
            <div
              key={acc.id}
              className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white text-sm truncate">
                    {acc.studentName || 'Unnamed Learner'}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {acc.admissionNumber || acc.studentId || '—'} · {acc.classGrade || '—'} ({acc.residenceType || 'Day'})
                  </div>
                </div>
                {getStatusBadge(acc.status)}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 tabular-nums font-mono">
                <div>
                  <span className="block text-[10px] font-sans text-slate-500">Net Billed</span>
                  <span className="font-bold text-slate-900 dark:text-white">{formatUGX(Number(acc.netBilledUGX || 0))}</span>
                </div>
                <div>
                  <span className="block text-[10px] font-sans text-slate-500">Paid</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400">{formatUGX(Number(acc.totalPaidUGX || 0))}</span>
                </div>
                <div>
                  <span className="block text-[10px] font-sans text-slate-500">Balance</span>
                  <span className={`font-extrabold ${Number(acc.outstandingBalanceUGX || 0) > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500'}`}>
                    {formatUGX(Number(acc.outstandingBalanceUGX || 0))}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleOpenDetail(acc)}
                className="w-full py-2.5 min-h-[44px] rounded-xl bg-blue-50 dark:bg-blue-600/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/25 font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Eye className="w-4 h-4" /> Open Fee Statement
              </button>
            </div>
          ))
        )}
      </div>

      {/* Desktop Fee Accounts Table */}
      <div className="hidden md:block p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold uppercase text-[10px] tracking-wider">
              <th className="pb-3">{terms.learnerSingular} Name &amp; ID</th>
              <th className="pb-3">{terms.cohortSingular} &amp; Residence</th>
              <th className="pb-3 text-right">Gross Billed</th>
              <th className="pb-3 text-right">Scholarships</th>
              <th className="pb-3 text-right">Net Billed</th>
              <th className="pb-3 text-right">Total Paid</th>
              <th className="pb-3 text-right">Balance Due</th>
              <th className="pb-3 text-center">Status</th>
              <th className="pb-3 text-center">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
            {filteredAccounts.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-8 text-center text-slate-500">
                  No fee accounts match the current filters.
                </td>
              </tr>
            ) : (
              filteredAccounts.map((acc) => (
                <tr key={acc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-3">
                    <div className="font-bold text-slate-900 dark:text-white text-xs">{acc.studentName || 'Unnamed Learner'}</div>
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">{acc.admissionNumber || acc.studentId || '—'}</div>
                  </td>
                  <td className="py-3">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">{acc.classGrade || '—'}</div>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">{acc.residenceType || 'Day'}</span>
                  </td>
                  <td className="py-3 text-right font-medium text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {formatUGX(Number(acc.totalBilledUGX || 0))}
                  </td>
                  <td className="py-3 text-right font-semibold text-amber-600 dark:text-amber-400 font-mono tabular-nums">
                    {Number(acc.totalScholarshipUGX || 0) > 0 ? `-${formatUGX(Number(acc.totalScholarshipUGX || 0))}` : '-'}
                  </td>
                  <td className="py-3 text-right font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                    {formatUGX(Number(acc.netBilledUGX || 0))}
                  </td>
                  <td className="py-3 text-right font-extrabold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                    {formatUGX(Number(acc.totalPaidUGX || 0))}
                  </td>
                  <td
                    className={`py-3 text-right font-extrabold font-mono tabular-nums ${
                      Number(acc.outstandingBalanceUGX || 0) > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {formatUGX(Number(acc.outstandingBalanceUGX || 0))}
                  </td>
                  <td className="py-3 text-center">{getStatusBadge(acc.status)}</td>
                  <td className="py-3 text-center">
                    <button
                      id={`btn-view-fee-passport-${acc.id}`}
                      onClick={() => handleOpenDetail(acc)}
                      className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-600/10 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-500/20 hover:bg-blue-600 hover:text-white transition-all text-xs font-semibold flex items-center gap-1 mx-auto"
                    >
                      <Eye className="w-3.5 h-3.5" /> Statement
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal: Student Fee Passport & Statement */}
      {isDetailOpen && selectedAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-600/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
                  <GraduationCap className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white">{selectedAccount.studentName}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedAccount.admissionNumber} &bull; {selectedAccount.classGrade} ({selectedAccount.residenceType}) &bull;{' '}
                    <span className="text-blue-600 dark:text-blue-400 font-semibold">{terms.learnerSingular} Fee Statement</span>
                  </p>
                </div>
              </div>

              <button onClick={() => setIsDetailOpen(false)} className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1">
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-5 mt-4">
              {/* Account Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-semibold">Net Billed</div>
                  <div className="text-sm font-extrabold text-slate-900 dark:text-white mt-0.5 font-mono tabular-nums">
                    {formatUGX(selectedAccount.netBilledUGX)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-semibold">Scholarships</div>
                  <div className="text-sm font-extrabold text-amber-600 dark:text-amber-400 mt-0.5 font-mono tabular-nums">
                    {formatUGX(selectedAccount.totalScholarshipUGX)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-semibold">Total Paid</div>
                  <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5 font-mono tabular-nums">
                    {formatUGX(selectedAccount.totalPaidUGX)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-semibold">Balance Due</div>
                  <div className="text-sm font-extrabold text-rose-600 dark:text-rose-400 mt-0.5 font-mono tabular-nums">
                    {formatUGX(selectedAccount.outstandingBalanceUGX)}
                  </div>
                </div>
              </div>

              {terms.isHigherEd && financialStanding && (
                <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/50 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-indigo-900 dark:text-indigo-200 uppercase text-[10px] tracking-wider">
                      Per-Credit Tuition &amp; Sponsor Split Breakdown
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {financialStanding.examFeeHoldActive && (
                        <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 font-bold text-[10px]">
                          Exam Permit Hold Active
                        </span>
                      )}
                      {financialStanding.transcriptFeeHoldActive && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold text-[10px]">
                          Transcript Fee Hold Active
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Registered Load</span>
                      <strong className="text-slate-900 dark:text-white tabular-nums">
                        {financialStanding.registeredCredits} {financialStanding.creditUnitLabel} ({financialStanding.registeredCoursesCount} units)
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Credit-Based Tuition</span>
                      <strong className="text-slate-900 dark:text-white font-mono tabular-nums">
                        {formatUGX(financialStanding.creditBasedTuitionUGX)} ({formatUGX(financialStanding.feePerCreditUGX)}/unit)
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Sponsor Coverage ({financialStanding.sponsorName})</span>
                      <strong className="text-emerald-700 dark:text-emerald-300 font-mono tabular-nums">
                        {formatUGX(financialStanding.sponsorCoverageUGX)} ({financialStanding.sponsorPercent}%)
                      </strong>
                    </div>
                  </div>
                </div>
              )}

              {/* Assign / Adjust Fee Structure */}
              <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  Gross {terms.periodSingular} Fee Billed: <strong className="text-slate-900 dark:text-white font-mono">{formatUGX(selectedAccount.totalBilledUGX)}</strong>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBillingForm(!showBillingForm)}
                  className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Assign / Update Fee Billing
                </button>
              </div>

              {showBillingForm && (
                <form onSubmit={handleAssignFeeBilling} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-blue-200 dark:border-blue-500/30 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Fee Structure Template (Optional)
                      </label>
                      <select
                        value={selectedStructureId}
                        onChange={(e) => {
                          setSelectedStructureId(e.target.value);
                          const st = feeStructures.find((fs) => fs.id === e.target.value);
                          if (st) setCustomBilledUGX(String(st.totalMandatoryAmountUGX));
                        }}
                        className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs"
                      >
                        <option value="">Custom Billed Amount</option>
                        {feeStructures.map((fs) => (
                          <option key={fs.id} value={fs.id}>
                            {fs.title} ({fs.classGrade} — {formatUGX(fs.totalMandatoryAmountUGX)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Gross Billed Amount (UGX)
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={customBilledUGX}
                        onChange={(e) => setCustomBilledUGX(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-mono"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowBillingForm(false)}
                      className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingBilling}
                      className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold disabled:opacity-50"
                    >
                      {savingBilling ? 'Saving...' : 'Save Fee Billing'}
                    </button>
                  </div>
                </form>
              )}

              {/* Active Scholarships */}
              {accountScholarships.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Award className="w-4 h-4" /> Active Bursaries &amp; Scholarships
                  </h3>
                  <div className="space-y-2">
                    {accountScholarships.map((sch) => (
                      <div
                        key={sch.id}
                        className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 text-xs flex items-center justify-between"
                      >
                        <div>
                          <div className="font-bold text-amber-900 dark:text-amber-200">
                            {sch.discountType} ({sch.value}
                            {sch.discountValueType === 'Percentage' ? '%' : ' UGX'})
                          </div>
                          <div className="text-[11px] text-amber-700 dark:text-amber-400/80">{sch.reason}</div>
                        </div>
                        <div className="text-right font-extrabold text-amber-700 dark:text-amber-300 font-mono tabular-nums">
                          -{formatUGX(sch.calculatedAmountUGX)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Payment Receipts History */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                    <Receipt className="w-4 h-4 text-blue-600 dark:text-blue-400" /> Payment History &amp; Issued Receipts
                  </h3>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Lock className="w-3 h-3 text-blue-600 dark:text-blue-400" /> Completed entries are immutable
                  </span>
                </div>

                {accountPayments.length === 0 ? (
                  <div className="p-6 text-center text-slate-500 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    No payment records yet for this account.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {accountPayments.map((pay) => (
                      <div
                        key={pay.id}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                              {pay.receiptNumber || 'UNISSUED (PENDING)'}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                pay.status === 'Completed'
                                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                  : pay.status === 'Pending Verification'
                                  ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                  : 'bg-rose-500/10 text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {pay.status}
                            </span>
                          </div>
                          <div className="text-slate-500 dark:text-slate-400 text-[11px] mt-0.5">
                            {pay.date} &bull; {pay.paymentMethod} ({pay.transactionReference})
                          </div>
                        </div>

                        <div className="flex items-center gap-3 sm:text-right">
                          <div>
                            <div className="font-extrabold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                              {formatUGX(pay.amountPaidUGX)}
                            </div>
                            {pay.verificationCode && (
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                                Code: {pay.verificationCode}
                              </span>
                            )}
                          </div>
                          {pay.status === 'Pending Verification' && (
                            <button
                              type="button"
                              onClick={() => handleVerifyPendingPayment(pay.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Verify &amp; Settle
                            </button>
                          )}
                          {pay.status === 'Completed' && (
                            <button
                              type="button"
                              onClick={() => setReversalTarget(pay)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-amber-700 dark:text-amber-300 text-[11px] font-semibold flex items-center gap-1"
                            >
                              <RotateCcw className="w-3 h-3" /> Request Reversal
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Inline Reversal Request Box */}
              {reversalTarget && (
                <form onSubmit={handleSubmitReversal} className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-300 dark:border-amber-500/40 space-y-3">
                  <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
                    Request Authorised Reversal for {reversalTarget.receiptNumber || reversalTarget.id} ({formatUGX(reversalTarget.amountPaidUGX)})
                  </div>
                  <input
                    type="text"
                    required
                    minLength={5}
                    value={reversalReason}
                    onChange={(e) => setReversalReason(e.target.value)}
                    placeholder="Enter mandatory reason (e.g. Duplicate deposit entry, bank bounce)..."
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setReversalTarget(null);
                        setReversalReason('');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submittingReversal}
                      className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold disabled:opacity-50"
                    >
                      {submittingReversal ? 'Submitting...' : 'Submit Reversal Request'}
                    </button>
                  </div>
                </form>
              )}

              {/* Adjustments History if any */}
              {accountAdjustments.length > 0 && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase">Reversal / Adjustment Requests</div>
                  {accountAdjustments.map((adj) => (
                    <div key={adj.id} className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
                      <span>
                        {adj.receiptNumber || adj.paymentId} &bull; {adj.reason}
                      </span>
                      <span className="font-mono font-bold text-amber-700 dark:text-amber-300">{adj.status}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Action Buttons */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                {selectedAccount.outstandingBalanceUGX > 0 && (
                  <button
                    onClick={() => setIsPaymentModalOpen(true)}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-2 shadow-sm cursor-pointer min-h-[44px]"
                  >
                    <CreditCard className="w-4 h-4" /> Pay Fees via Mobile Money / Pesapal
                  </button>
                )}
                <div className="flex flex-wrap items-center gap-2 ml-auto">
                  <button
                    onClick={async () => {
                      try {
                        await downloadAuthenticatedPdf(
                          `/api/finance/accounts/${encodeURIComponent(selectedAccount.studentId)}/statement-pdf`,
                          `fee-statement-${selectedAccount.admissionNumber || selectedAccount.studentId}.pdf`
                        );
                      } catch (err: any) {
                        console.error('Statement PDF failed:', err);
                      }
                    }}
                    className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-2 min-h-[44px] cursor-pointer"
                  >
                    <Download className="w-4 h-4" /> Statement PDF
                  </button>
                  {selectedAccount.outstandingBalanceUGX === 0 && (
                    <button
                      onClick={async () => {
                        try {
                          await downloadAuthenticatedPdf(
                            `/api/finance/accounts/${encodeURIComponent(selectedAccount.studentId)}/clearance-pdf`,
                            `fee-clearance-${selectedAccount.admissionNumber || selectedAccount.studentId}.pdf`
                          );
                        } catch (err: any) {
                          console.error('Clearance PDF failed:', err);
                        }
                      }}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 min-h-[44px] cursor-pointer"
                    >
                      <Award className="w-4 h-4" /> Clearance PDF
                    </button>
                  )}
                  <button
                    onClick={() => window.print()}
                    className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center gap-2 min-h-[44px]"
                  >
                    <Printer className="w-4 h-4" /> Print Statement
                  </button>
                  <button
                    onClick={() => setIsDetailOpen(false)}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold min-h-[44px]"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <FinanceReconciliationPanel />

      {/* Online Fee Payment Modal */}
      {isPaymentModalOpen && selectedAccount && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <UniversalPaymentSelector
            item={{
              purpose: 'STUDENT_FEES',
              title: 'School Fee Settlement',
              subtitle: `Student: ${selectedAccount.studentName} (${selectedAccount.admissionNumber})`,
              studentId: selectedAccount.studentId,
              studentName: selectedAccount.studentName,
              schoolId: (selectedAccount as any).schoolId || schoolProfile?.id || 'sch-default',
              schoolName: schoolProfile?.schoolName || 'SchoolSoul Institution',
              amount: selectedAccount.outstandingBalanceUGX,
              currency: 'UGX',
            }}
            initialMethod="MTN_MOMO"
            onSuccess={async () => {
              setIsPaymentModalOpen(false);
              await handleOpenDetail(selectedAccount);
              await loadAccounts();
            }}
            onCancel={() => setIsPaymentModalOpen(false)}
          />
        </div>
      )}
    </div>
  );
};
