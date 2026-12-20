import React, { useState, useEffect, useCallback } from 'react';
import {
  FileCheck,
  Search,
  ShieldCheck,
  Download,
  Printer,
  FileSpreadsheet,
  Ban,
  Eye,
  RefreshCw,
  X,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { FeeReceipt } from '../types';
import {
  fetchFeeReceipts,
  verifyFeeReceiptAuthenticity,
  reprintFeeReceipt,
  cancelFeeReceipt,
} from '../services/financeApi';
import { exportReceiptToPDF, exportToCSV, exportToExcelXLS, exportTableToPDF, triggerPrint } from '../utils/exportUtils';

export const ReceiptsManagementPage: React.FC = () => {
  const { schoolProfile } = useAuth();
  const { showSuccess, showError, showInfo } = useToast();

  const [receipts, setReceipts] = useState<FeeReceipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    search: '',
    status: 'ALL',
    academicYear: '',
    term: '',
  });

  // Authenticity Verification Bar
  const [verifyCodeInput, setVerifyCodeInput] = useState('');
  const [verifyResult, setVerifyResult] = useState<{
    checked: boolean;
    valid: boolean;
    receipt?: FeeReceipt;
    message?: string;
  } | null>(null);
  const [verifying, setVerifying] = useState(false);

  // Preview & Cancel modals
  const [previewReceipt, setPreviewReceipt] = useState<FeeReceipt | null>(null);
  const [cancelTarget, setCancelTarget] = useState<FeeReceipt | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const loadReceipts = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchFeeReceipts({
        search: filters.search || undefined,
        status: filters.status,
        academicYear: filters.academicYear || undefined,
        term: filters.term || undefined,
      });
      setReceipts(list || []);
    } catch (err: any) {
      showError(err.message || 'Failed to load receipts');
    } finally {
      setLoading(false);
    }
  }, [filters, showError]);

  useEffect(() => {
    loadReceipts();
  }, [loadReceipts]);

  const handleVerifyAuthenticity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyCodeInput.trim()) return;
    setVerifying(true);
    try {
      const res = await verifyFeeReceiptAuthenticity(verifyCodeInput.trim());
      const isAuthentic = Boolean(res.authentic ?? res.valid);
      setVerifyResult({
        checked: true,
        valid: isAuthentic,
        receipt: res.receipt,
        message: isAuthentic
          ? `Authentic receipt ${res.receipt.receiptNumber} (${res.receipt.status})`
          : res.message || res.error || 'No matching official receipt found for that code or number.',
      });
    } catch (err: any) {
      setVerifyResult({
        checked: true,
        valid: false,
        message: err.message || 'Verification failed',
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleDownloadReceiptPDF = async (receipt: FeeReceipt) => {
    try {
      await exportReceiptToPDF({
        ...receipt,
        schoolName: receipt.schoolName || schoolProfile?.schoolName,
        schoolPhone: receipt.schoolPhone || schoolProfile?.telephone,
        schoolAddress: receipt.schoolAddress || schoolProfile?.physicalAddress || schoolProfile?.district,
      });
      const updated = await reprintFeeReceipt(receipt.id).catch(() => null);
      if (updated) {
        setReceipts((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        if (previewReceipt?.id === updated.id) setPreviewReceipt(updated);
      }
      showSuccess(`Official PDF receipt ${receipt.receiptNumber} downloaded.`);
    } catch (err: any) {
      showError(err.message || 'Failed to export PDF receipt');
    }
  };

  const handlePrintReceipt = async (receipt: FeeReceipt) => {
    try {
      const updated = await reprintFeeReceipt(receipt.id).catch(() => null);
      if (updated) {
        setReceipts((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        setPreviewReceipt(updated);
      }
      setTimeout(() => triggerPrint(), 150);
    } catch (err: any) {
      showError(err.message || 'Failed to track reprint');
    }
  };

  const handleCancelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || !cancelReason.trim()) return;
    setCancelling(true);
    try {
      await cancelFeeReceipt(cancelTarget.id, cancelReason.trim());
      showInfo(`Receipt ${cancelTarget.receiptNumber} cancelled with audit trail.`);
      setCancelTarget(null);
      setCancelReason('');
      await loadReceipts();
    } catch (err: any) {
      showError(err.message || 'Failed to cancel receipt');
    } finally {
      setCancelling(false);
    }
  };

  const exportRegister = async (format: 'pdf' | 'excel' | 'csv') => {
    const cols = [
      { key: 'receiptNumber', label: 'Receipt #' },
      { key: 'paymentDate', label: 'Date' },
      { key: 'admissionNumber', label: 'Admission No.' },
      { key: 'studentName', label: 'Student' },
      { key: 'classGrade', label: 'Class' },
      { key: 'paymentMethod', label: 'Method' },
      { key: 'amountPaidUGX', label: 'Amount (UGX)' },
      { key: 'remainingBalanceUGX', label: 'Balance (UGX)' },
      { key: 'status', label: 'Status' },
    ];
    const rows = receipts.map((r) => ({
      ...r,
      paymentDate: String(r.paymentDate || '').split('T')[0],
    }));
    const schoolName = schoolProfile?.schoolName || 'SchoolSoul Institution';
    const title = 'Official School Fee Receipts Register';
    if (format === 'csv') exportToCSV('school_fee_receipts', cols, rows);
    else if (format === 'excel') exportToExcelXLS('school_fee_receipts', title, schoolName, cols, rows);
    else
      await exportTableToPDF('school_fee_receipts', {
        title,
        subtitle: `Total Receipts: ${rows.length}`,
        schoolName,
        columns: cols,
        rows,
      });
  };

  const isIssuedStatus = (status: string) => String(status || '').toUpperCase() === 'ISSUED';

  const issuedTotal = receipts
    .filter((r) => isIssuedStatus(r.status))
    .reduce((sum, r) => sum + Number(r.amountPaidUGX || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileCheck className="w-6 h-6 text-blue-600" />
            Fee Receipts &amp; Authenticity Verification
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Official school fee receipts with UGX amounts in words, receipt verification codes, reprint tracking, and authorised cancellations.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadReceipts}
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            onClick={() => exportRegister('pdf')}
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-rose-600" />
            PDF Register
          </button>
          <button
            onClick={() => exportRegister('excel')}
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            Excel
          </button>
          <button
            onClick={() => exportRegister('csv')}
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            CSV
          </button>
        </div>
      </div>

      {/* Receipt Authenticity Verification Bar */}
      <form
        onSubmit={handleVerifyAuthenticity}
        className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
      >
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100 shrink-0">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            Verify Receipt Authenticity:
          </div>
          <input
            type="text"
            placeholder="Enter Receipt Number (e.g. RCP-2026-0001) or Verification Code (SSV7-...)"
            value={verifyCodeInput}
            onChange={(e) => setVerifyCodeInput(e.target.value)}
            className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
          />
          <button
            type="submit"
            disabled={verifying}
            className="px-4 py-2 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white shrink-0"
          >
            {verifying ? 'Verifying...' : 'Verify Receipt'}
          </button>
        </div>

        {verifyResult?.checked && (
          <div
            className={`p-3 rounded-lg text-xs border flex items-start gap-2 ${
              verifyResult.valid
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            }`}
          >
            {verifyResult.valid ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="font-bold">{verifyResult.message}</p>
              {verifyResult.receipt && (
                <p className="mt-0.5">
                  Student: <strong>{verifyResult.receipt.studentName}</strong> &middot; Amount:{' '}
                  <strong className="font-mono tabular-nums">
                    UGX {Number(verifyResult.receipt.amountPaidUGX).toLocaleString()}
                  </strong>{' '}
                  ({verifyResult.receipt.amountInWords}) &middot; Method: {verifyResult.receipt.paymentMethod}
                </p>
              )}
            </div>
          </div>
        )}
      </form>

      {/* Filters & Summary Strip */}
      <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search receipt #, student, admission #, or ref..."
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <select
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="ALL">All Statuses</option>
            <option value="ISSUED">Issued Only</option>
            <option value="CANCELLED">Cancelled Only</option>
            <option value="REVERSED">Reversed Only</option>
          </select>
        </div>

        <div className="text-slate-600 dark:text-slate-300">
          Issued Receipts Value:{' '}
          <strong className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            UGX {issuedTotal.toLocaleString()}
          </strong>{' '}
          &middot; <span className="tabular-nums">{receipts.length}</span> records
        </div>
      </div>

      {/* Receipts Table */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Receipt #</th>
                <th className="py-2.5 px-4 font-semibold">Student</th>
                <th className="py-2.5 px-4 font-semibold">Period</th>
                <th className="py-2.5 px-4 font-semibold">Method &amp; Ref</th>
                <th className="py-2.5 px-4 font-semibold text-right">Amount Paid</th>
                <th className="py-2.5 px-4 font-semibold text-right">Balance After</th>
                <th className="py-2.5 px-4 font-semibold">Verification Code</th>
                <th className="py-2.5 px-4 font-semibold">Status</th>
                <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    Loading official receipts...
                  </td>
                </tr>
              ) : receipts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    No receipts found. Receipts are issued automatically once school fee payments are verified and settled.
                  </td>
                </tr>
              ) : (
                receipts.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono font-bold text-slate-900 dark:text-white">
                      {r.receiptNumber}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-semibold text-slate-900 dark:text-white">{r.studentName}</p>
                      <p className="text-slate-400 font-mono">
                        {r.admissionNumber} &middot; {r.classGrade}
                      </p>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                      {r.academicYear} &middot; {r.term}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-medium">{r.paymentMethod}</p>
                      <p className="text-slate-400 font-mono">{r.transactionReference || 'Cash'}</p>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      UGX {Number(r.amountPaidUGX).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      UGX {Number(r.remainingBalanceUGX).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300">
                      {r.verificationCode}
                      {r.reprintCount > 0 && (
                        <span className="block text-slate-400">Reprints: {r.reprintCount}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`font-bold ${
                          isIssuedStatus(r.status) ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                      <button
                        onClick={() => setPreviewReceipt(r)}
                        title="Preview Receipt"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDownloadReceiptPDF(r)}
                        title="Download Official PDF"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      {isIssuedStatus(r.status) && (
                        <button
                          onClick={() => {
                            setCancelTarget(r);
                            setCancelReason('');
                          }}
                          title="Authorised Cancel Receipt"
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* OFFICIAL RECEIPT PREVIEW MODAL */}
      {previewReceipt && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xl">
            <div className="p-5 bg-blue-900 text-white flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-bold">
                  {previewReceipt.schoolName || schoolProfile?.schoolName || 'SchoolSoul Institution'}
                </h3>
                {(previewReceipt.schoolAddress || schoolProfile?.physicalAddress || schoolProfile?.district || previewReceipt.schoolPhone || schoolProfile?.telephone) && (
                  <p className="text-[11px] text-blue-100 mt-0.5">
                    {previewReceipt.schoolAddress || schoolProfile?.physicalAddress || schoolProfile?.district || 'Uganda'}
                    {(previewReceipt.schoolPhone || schoolProfile?.telephone)
                      ? ` • Tel: ${previewReceipt.schoolPhone || schoolProfile?.telephone}`
                      : ''}
                  </p>
                )}
                <p className="text-xs text-blue-100 mt-0.5 font-semibold">
                  {previewReceipt.schoolHeader || previewReceipt.headerText || 'OFFICIAL SCHOOL FEE RECEIPT'}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs font-mono font-bold">{previewReceipt.receiptNumber}</p>
                <p className="text-xs text-blue-100 mt-0.5">Status: {previewReceipt.status}</p>
              </div>
            </div>

            <div className="p-5 space-y-3 text-xs">
              {!isIssuedStatus(previewReceipt.status) && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {previewReceipt.status} &mdash; Reason: {previewReceipt.cancellationReason || 'Voided'}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <span className="text-slate-400 block">Student Name</span>
                  <strong className="text-slate-900 dark:text-white">
                    {previewReceipt.studentName} ({previewReceipt.admissionNumber})
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Class &amp; Academic Period</span>
                  <strong className="text-slate-900 dark:text-white">
                    {previewReceipt.classGrade} &middot; {previewReceipt.academicYear} {previewReceipt.term}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Payment Date</span>
                  <strong>{String(previewReceipt.paymentDate).split('T')[0]}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Payment Method &amp; Reference</span>
                  <strong>
                    {previewReceipt.paymentMethod} &middot; {previewReceipt.transactionReference || 'Cash'}
                  </strong>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">Amount Paid</span>
                  <strong className="font-mono text-sm tabular-nums text-emerald-700 dark:text-emerald-400">
                    UGX {Number(previewReceipt.amountPaidUGX).toLocaleString()}
                  </strong>
                </div>
                <p className="text-slate-600 dark:text-slate-300 italic">{previewReceipt.amountInWords}</p>
                <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700">
                  <span className="text-slate-500">Previous Fee Balance</span>
                  <span className="font-mono tabular-nums">
                    UGX {Number(previewReceipt.previousBalanceUGX).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Remaining Fee Balance</span>
                  <strong className="font-mono tabular-nums">
                    UGX {Number(previewReceipt.remainingBalanceUGX).toLocaleString()}
                  </strong>
                </div>
              </div>

              <div className="flex items-center justify-between text-slate-500 pt-1">
                <span>Issued by: {previewReceipt.issuedByName || previewReceipt.issuedBy || 'School Bursar'}</span>
                <span className="font-mono">Code: {previewReceipt.verificationCode}</span>
              </div>
              <p className="text-slate-400 text-center pt-1">
                {previewReceipt.schoolFooter || previewReceipt.footerText}
              </p>
            </div>

            <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/40 text-xs">
              <span className="text-slate-500 tabular-nums">Reprints tracked: {previewReceipt.reprintCount}</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handlePrintReceipt(previewReceipt)}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <button
                  onClick={() => handleDownloadReceiptPDF(previewReceipt)}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Official PDF
                </button>
                <button
                  onClick={() => setPreviewReceipt(null)}
                  className="p-2 rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AUTHORISED CANCELLATION MODAL */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCancelSubmit}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs shadow-2xl"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Authorised Receipt Cancellation ({cancelTarget.receiptNumber})
            </h3>
            <p className="text-slate-500">
              Cancelled receipts remain permanently archived in the school audit trail and cannot be deleted.
            </p>
            <textarea
              required
              rows={3}
              placeholder="Enter mandatory cancellation reason..."
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
              >
                Keep Receipt
              </button>
              <button
                type="submit"
                disabled={cancelling}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold"
              >
                {cancelling ? 'Cancelling...' : 'Confirm Cancellation'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
