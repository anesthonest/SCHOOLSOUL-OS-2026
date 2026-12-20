import React, { useState, useEffect } from 'react';
import {
  Smartphone,
  CreditCard,
  Search,
  CheckCircle2,
  Printer,
  Copy,
  Check,
  AlertCircle,
  QrCode,
  Clock,
  Landmark,
  Receipt,
  RotateCcw,
  Lock,
  WifiOff,
  Download,
  X,
} from 'lucide-react';
import {
  getStudentFeeAccounts,
  processPayment,
  initiateMobileMoneyPrompt,
  confirmMobileMoneyPayment,
  getPaymentRecords,
  fetchV7FeeAccounts,
  fetchV7Payments,
  recordV7SchoolFeePayment,
  verifyAndSettleV7Payment,
  requestPaymentReversal,
  formatUGX,
} from '../services/financeApi';
import { API_BASE, getAuthHeaders, isServerOnline } from '../services/api';
import { exportReceiptToPDF } from '../utils/exportUtils';
import { useAuth } from '../context/AuthContext';
import type { StudentFeeAccount, PaymentRecord, PaymentMethod, MobileMoneyRequest } from '../types';

export const PaymentProcessingPage: React.FC = () => {
  const { user, schoolProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<StudentFeeAccount[]>([]);
  const [recentPayments, setRecentPayments] = useState<PaymentRecord[]>([]);

  // Selection
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<StudentFeeAccount | null>(null);

  // Form
  const [amountPaid, setAmountPaid] = useState<number | ''>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('MTN Mobile Money');
  const [momoNumber, setMomoNumber] = useState('0772123456');
  const [bankName, setBankName] = useState('Stanbic Bank Uganda');
  const [txRef, setTxRef] = useState('');
  const [notes, setNotes] = useState('');
  const [requiresBankVerification, setRequiresBankVerification] = useState(false);
  const [isOfflineCaptured, setIsOfflineCaptured] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);
  const [submitting, setSubmitting] = useState(false);

  // Notices & Errors (zero window.alert)
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Mobile Money STK Push State
  const [momoRequest, setMomoRequest] = useState<MobileMoneyRequest | null>(null);
  const [serverPendingPaymentId, setServerPendingPaymentId] = useState<string | null>(null);
  const [isPromptingMoMo, setIsPromptingMoMo] = useState(false);

  // Generated Receipt Modal State
  const [activeReceipt, setActiveReceipt] = useState<any | null>(null);
  const [copiedText, setCopiedText] = useState(false);

  // Reversal Request Modal State
  const [reversalTarget, setReversalTarget] = useState<PaymentRecord | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [submittingReversal, setSubmittingReversal] = useState(false);

  // Verify Pending Payment reference modal
  const [verifyTarget, setVerifyTarget] = useState<PaymentRecord | null>(null);
  const [verifyRefInput, setVerifyRefInput] = useState('');
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [v7Accs, v7Pays] = await Promise.all([
        fetchV7FeeAccounts().catch(() => null),
        fetchV7Payments().catch(() => null),
      ]);
      const accs = Array.isArray(v7Accs) && v7Accs.length > 0 ? v7Accs : await getStudentFeeAccounts();
      const pays = Array.isArray(v7Pays) ? v7Pays : await getPaymentRecords();
      setAccounts(accs);
      setRecentPayments(pays);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const filteredStudents = accounts.filter(
    (a) =>
      a.studentName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.admissionNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.studentId.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSelectStudent = (acc: StudentFeeAccount) => {
    setSelectedStudent(acc);
    setAmountPaid(acc.outstandingBalanceUGX > 0 ? acc.outstandingBalanceUGX : 100000);
    setNotice(null);
  };

  const makeIdempotencyKey = (studentId: string, amount: number, method: string) =>
    `idem-${studentId}-${amount}-${method.replace(/\s+/g, '')}-${Date.now()}`;

  // Submit Standard Cash / Bank / Cheque Payment
  const handleProcessStandardPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent || !amountPaid || Number(amountPaid) <= 0) return;

    setSubmitting(true);
    setNotice(null);
    const idempotencyKey = makeIdempotencyKey(selectedStudent.studentId, Number(amountPaid), paymentMethod);

    try {
      if (await isServerOnline()) {
        const res = await recordV7SchoolFeePayment({
          studentId: selectedStudent.studentId,
          amountPaidUGX: Number(amountPaid),
          paymentMethod,
          transactionReference: txRef.trim() || undefined,
          idempotencyKey,
          academicYear: schoolProfile?.academicYear,
          term: schoolProfile?.academicTerm,
          notes: paymentMethod.includes('Bank') && bankName ? `${bankName}${notes ? ` — ${notes}` : ''}` : notes,
          isOfflineCaptured,
        });

        if (res.receipt) {
          setActiveReceipt(res.receipt);
          setNotice({
            type: 'success',
            text: `Verified payment recorded and receipt ${res.receipt.receiptNumber} issued.`,
          });
        } else {
          setNotice({
            type: 'info',
            text: 'Payment queued as Pending Verification. No receipt is issued until settled.',
          });
        }
      } else {
        const { payment } = await processPayment({
          studentId: selectedStudent.studentId,
          amountPaidUGX: Number(amountPaid),
          paymentMethod,
          transactionReference: txRef,
          bankName: paymentMethod.includes('Bank') ? bankName : undefined,
          notes,
          cashierName: user?.fullName || user?.username || 'Bursar',
          cashierId: user?.id || 'usr-bursar-1',
        });
        setActiveReceipt(payment);
      }

      setSelectedStudent(null);
      setAmountPaid('');
      setTxRef('');
      setNotes('');
      await loadData();
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.message || 'Unable to record fee payment. Check reference and amount.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Initiate Mobile Money (remains PENDING_VERIFICATION — never issues a receipt before confirmation!)
  const handleInitiateMoMo = async () => {
    if (!selectedStudent || !amountPaid || Number(amountPaid) <= 0) return;
    setNotice(null);

    try {
      if (await isServerOnline()) {
        const res = await fetch(`${API_BASE}/finance/mobile-money/initiate`, {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            studentId: selectedStudent.studentId,
            provider: paymentMethod,
            phoneNumber: momoNumber,
            amountUGX: Number(amountPaid),
            notes,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to initiate Mobile Money prompt');

        setServerPendingPaymentId(data.payment?.id || null);
        setMomoRequest({
          id: data.payment?.id,
          provider: paymentMethod === 'Airtel Money' ? 'Airtel Money' : 'MTN Mobile Money',
          phoneNumber: momoNumber,
          studentId: selectedStudent.studentId,
          studentName: selectedStudent.studentName,
          amountUGX: Number(amountPaid),
          referenceNumber: data.payment?.transactionReference || data.payment?.merchantReference,
          status: 'Pending',
          initiatedAt: new Date().toISOString(),
          cashierId: user?.id || 'bursar',
        } as any);
        setIsPromptingMoMo(true);
        await loadData();
      } else {
        const req = await initiateMobileMoneyPrompt({
          provider: paymentMethod === 'Airtel Money' ? 'Airtel Money' : 'MTN Mobile Money',
          phoneNumber: momoNumber,
          studentId: selectedStudent.studentId,
          studentName: selectedStudent.studentName,
          amountUGX: Number(amountPaid),
          cashierName: user?.fullName || user?.username || 'Bursar',
          cashierId: user?.id || 'usr-bursar-1',
        });
        setServerPendingPaymentId(null);
        setMomoRequest(req);
        setIsPromptingMoMo(true);
      }
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Failed to initiate Mobile Money payment.' });
    }
  };

  const handleConfirmMoMoCallback = async (isApproved: boolean) => {
    if (!momoRequest) return;
    setNotice(null);

    try {
      if (serverPendingPaymentId) {
        if (!isApproved) {
          setIsPromptingMoMo(false);
          setMomoRequest(null);
          setServerPendingPaymentId(null);
          setNotice({
            type: 'info',
            text: 'Mobile Money prompt remains unverified/cancelled. No receipt was issued.',
          });
          await loadData();
          return;
        }
        const res = await fetch(`${API_BASE}/finance/payments/${serverPendingPaymentId}/verify-settle`, {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            providerReference: momoRequest.referenceNumber,
            simulateProviderCallback: true,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Verification did not succeed yet.');

        setIsPromptingMoMo(false);
        setMomoRequest(null);
        setServerPendingPaymentId(null);
        if (data.receipt) {
          setActiveReceipt(data.receipt);
          setSelectedStudent(null);
          setAmountPaid('');
        }
      } else {
        const { payment } = await confirmMobileMoneyPayment(
          momoRequest.id,
          isApproved,
          user?.fullName || user?.username || 'Bursar',
          user?.id || 'usr-bursar-1'
        );
        setIsPromptingMoMo(false);
        setMomoRequest(null);

        if (isApproved && payment) {
          setActiveReceipt(payment);
          setSelectedStudent(null);
          setAmountPaid('');
        } else {
          setNotice({
            type: 'error',
            text: 'Mobile Money payment was rejected or cancelled on phone. No receipt issued.',
          });
        }
      }
      await loadData();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Payment verification failed.' });
    }
  };

  const handleVerifyPendingRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyTarget) return;
    setVerifyingId(verifyTarget.id);
    setNotice(null);
    try {
      const data = await verifyAndSettleV7Payment(verifyTarget.id, verifyRefInput.trim() || undefined);
      setVerifyTarget(null);
      setVerifyRefInput('');
      if (data.receipt) setActiveReceipt(data.receipt);
      setNotice({
        type: 'success',
        text: `Verified payment and issued receipt ${data.receipt?.receiptNumber || ''}.`,
      });
      await loadData();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Could not verify pending payment yet.' });
    } finally {
      setVerifyingId(null);
    }
  };

  const handleSubmitReversal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversalTarget) return;
    setSubmittingReversal(true);
    setNotice(null);
    try {
      await requestPaymentReversal(reversalTarget.id, reversalReason);
      setNotice({
        type: 'success',
        text: `Authorised reversal request submitted for ${reversalTarget.receiptNumber || reversalTarget.id}.`,
      });
      setReversalTarget(null);
      setReversalReason('');
      await loadData();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Failed to submit reversal request.' });
    } finally {
      setSubmittingReversal(false);
    }
  };

  const copySmsText = () => {
    if (!activeReceipt) return;
    const schoolTitle = schoolProfile?.schoolName || activeReceipt.schoolHeader || 'SchoolSoul Institution';
    const remaining = activeReceipt.remainingBalanceUGX ?? activeReceipt.newBalanceUGX ?? 0;
    const txt = `${schoolTitle} PAYMENT CONFIRMATION:\nReceipt: ${activeReceipt.receiptNumber}\nStudent: ${activeReceipt.studentName} (${activeReceipt.classGrade})\nAmount: ${formatUGX(activeReceipt.amountPaidUGX)}\nBalance Due: ${formatUGX(remaining)}\nCode: ${activeReceipt.verificationCode}`;
    navigator.clipboard.writeText(txt);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 3000);
  };

  const pendingPayments = recentPayments.filter((p) => p.status === 'Pending Verification');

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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-emerald-600 dark:text-emerald-400" /> School Fee Payment &amp; Mobile Money
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Collect school fees via MTN Mobile Money, Airtel Money, Cash, and Bank. Receipts are issued only after payment is verified.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start">
          <span className="px-3 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" /> Verified School Fees
          </span>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            notice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
              : notice.type === 'info'
              ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-700 text-blue-900 dark:text-blue-200'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-700 text-rose-900 dark:text-rose-200'
          }`}
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {notice.text}
          </span>
          <button onClick={() => setNotice(null)} className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Col: Search & Select Student */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-xs">
          <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
            <Search className="w-4 h-4 text-blue-600 dark:text-blue-400" /> 1. Select Student Account
          </h2>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student name or admission #..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs focus:border-blue-500 focus:outline-hidden"
            />
          </div>

          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {filteredStudents.map((acc) => {
              const isSel = selectedStudent?.id === acc.id;
              return (
                <div
                  key={acc.id}
                  id={`student-select-${acc.id}`}
                  onClick={() => handleSelectStudent(acc)}
                  className={`p-3 rounded-xl border cursor-pointer transition-all ${
                    isSel
                      ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-500/60 text-slate-900 dark:text-white shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between font-bold text-xs">
                    <span className="truncate">{acc.studentName}</span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">{acc.admissionNumber}</span>
                  </div>

                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      {acc.classGrade} ({acc.residenceType})
                    </span>
                    <span className="font-extrabold text-rose-600 dark:text-rose-400 font-mono tabular-nums">
                      Balance: {formatUGX(acc.outstandingBalanceUGX)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Middle & Right Col: Payment Processing Form */}
        <div className="lg:col-span-2 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-4 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> 2. Process Payment &amp; Issue Receipt
          </h2>

          {selectedStudent ? (
            <form onSubmit={handleProcessStandardPayment} className="space-y-5">
              {/* Selected Student Banner */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">{selectedStudent.studentName}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {selectedStudent.admissionNumber} &bull; {selectedStudent.classGrade} &bull; Net Billed:{' '}
                    <span className="font-mono">{formatUGX(selectedStudent.netBilledUGX)}</span>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400 font-semibold">Current Outstanding Balance</div>
                  <div className="text-base font-black text-rose-600 dark:text-rose-400 font-mono tabular-nums">
                    {formatUGX(selectedStudent.outstandingBalanceUGX)}
                  </div>
                </div>
              </div>

              {/* Amount & Method */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Amount Paid (UGX)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(Number(e.target.value) || '')}
                    placeholder="e.g. 500000"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-emerald-700 dark:text-emerald-400 font-extrabold text-base font-mono focus:border-emerald-500 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Payment Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs focus:outline-hidden"
                  >
                    <option value="MTN Mobile Money">MTN Mobile Money</option>
                    <option value="Airtel Money">Airtel Money</option>
                    <option value="Cash">Cash</option>
                    <option value="Bank Deposit">Bank Deposit</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
              </div>

              {/* Dynamic Sub-fields depending on method */}
              {paymentMethod.includes('Mobile Money') && (
                <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/40 space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-emerald-800 dark:text-emerald-400">
                    <span className="flex items-center gap-2">
                      <Smartphone className="w-4 h-4" /> Mobile Money Collection ({paymentMethod})
                    </span>
                    <span className="text-[11px] font-normal text-amber-700 dark:text-amber-300">
                      Receipt issued only after PIN verification
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Registered Parent Phone Number
                    </label>
                    <input
                      type="text"
                      value={momoNumber}
                      onChange={(e) => setMomoNumber(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs font-mono"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleInitiateMoMo}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/20 transition-all flex items-center justify-center gap-2"
                  >
                    <Smartphone className="w-4 h-4" /> Send Mobile Money Payment Prompt
                  </button>
                </div>
              )}

              {(paymentMethod.includes('Bank') || paymentMethod === 'Cheque') && (
                <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800/40 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-blue-700 dark:text-blue-400">
                    <Landmark className="w-4 h-4" /> Bank Deposit / Transfer / Cheque Details
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Bank Name</label>
                      <input
                        type="text"
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Bank Slip / Voucher / Cheque #
                      </label>
                      <input
                        type="text"
                        value={txRef}
                        onChange={(e) => setTxRef(e.target.value)}
                        placeholder="Unique ref e.g. SLIP-84920"
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              {paymentMethod === 'Cash' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Cash Voucher / Teller Ref (Optional)
                    </label>
                    <input
                      type="text"
                      value={txRef}
                      onChange={(e) => setTxRef(e.target.value)}
                      placeholder="Auto-generated if blank"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs font-mono"
                    />
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isOfflineCaptured}
                        onChange={(e) => setIsOfflineCaptured(e.target.checked)}
                        className="rounded border-slate-300 dark:border-slate-700"
                      />
                      <WifiOff className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" /> Recorded Offline (Sync Later)
                    </label>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Cashier Notes (Optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Paid Term I tuition installment"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
                />
              </div>

              {!paymentMethod.includes('Mobile Money') && (
                <div className="flex items-center justify-between pt-3">
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requiresBankVerification}
                      onChange={(e) => setRequiresBankVerification(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-700"
                    />
                    Save as Pending Verification (hold receipt until confirmed)
                  </label>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-lg shadow-blue-600/20 transition-all flex items-center gap-2 disabled:opacity-50"
                  >
                    <Receipt className="w-4 h-4" /> {submitting ? 'Recording...' : 'Record & Issue Official Receipt'}
                  </button>
                </div>
              )}
            </form>
          ) : (
            <div className="p-12 text-center text-slate-500 dark:text-slate-400 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              Select a student account on the left to start school fee collection.
            </div>
          )}
        </div>
      </div>

      {/* Pending Verification Queue */}
      {pendingPayments.length > 0 && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-500/30 space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <Clock className="w-4 h-4" /> Pending Payment Verification Queue ({pendingPayments.length})
            </h2>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Unverified payments never generate official receipts or reduce student balances.
            </span>
          </div>
          <div className="space-y-2">
            {pendingPayments.map((p) => (
              <div
                key={p.id}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    {p.studentName} ({p.classGrade}) &bull;{' '}
                    <span className="text-amber-700 dark:text-amber-300 font-mono">{p.transactionReference}</span>
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {p.paymentMethod} &bull; {p.date} &bull; Amount:{' '}
                    <span className="font-mono font-bold text-slate-900 dark:text-white">{formatUGX(p.amountPaidUGX)}</span>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setVerifyTarget(p);
                    setVerifyRefInput(p.transactionReference || '');
                  }}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 self-start sm:self-center"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Verify &amp; Issue Receipt
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent School Fee Ledger (Immutable) */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Receipt className="w-4 h-4 text-blue-600 dark:text-blue-400" /> Recent School Fee Payments Ledger
          </h2>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Lock className="w-3 h-3 text-blue-600 dark:text-blue-400" /> Completed payments require second-person approval to reverse
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold uppercase text-[10px]">
                <th className="pb-3">Receipt #</th>
                <th className="pb-3">Date</th>
                <th className="pb-3">Student</th>
                <th className="pb-3">Method &amp; Reference</th>
                <th className="pb-3 text-right">Amount</th>
                <th className="pb-3 text-center">Status</th>
                <th className="pb-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
              {recentPayments.slice(0, 15).map((p) => (
                <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 font-mono font-bold text-blue-600 dark:text-blue-400">{p.receiptNumber || 'PENDING'}</td>
                  <td className="py-3 font-mono text-slate-500 dark:text-slate-400">{p.date}</td>
                  <td className="py-3">
                    <div className="font-semibold text-slate-900 dark:text-white">{p.studentName}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">{p.classGrade}</div>
                  </td>
                  <td className="py-3">
                    <div>{p.paymentMethod}</div>
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">{p.transactionReference}</div>
                  </td>
                  <td className="py-3 text-right font-extrabold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                    {formatUGX(p.amountPaidUGX)}
                  </td>
                  <td className="py-3 text-center">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        p.status === 'Completed'
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                          : p.status === 'Pending Verification'
                          ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                          : 'bg-rose-500/10 text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {p.status}
                    </span>
                  </td>
                  <td className="py-3 text-center">
                    {p.status === 'Completed' ? (
                      <button
                        onClick={() => setReversalTarget(p)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-amber-700 dark:text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" /> Request Reversal
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500">&mdash;</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Verify Pending Modal */}
      {verifyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <form onSubmit={handleVerifyPendingRow} className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Verify &amp; Settle Pending Payment</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Confirm bank slip or Mobile Money settlement reference for {verifyTarget.studentName} ({formatUGX(verifyTarget.amountPaidUGX)}).
            </p>
            <input
              type="text"
              value={verifyRefInput}
              onChange={(e) => setVerifyRefInput(e.target.value)}
              placeholder="Provider / Bank Reference"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-mono"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVerifyTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={verifyingId === verifyTarget.id}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50"
              >
                {verifyingId === verifyTarget.id ? 'Verifying...' : 'Verify & Issue Receipt'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reversal Request Modal */}
      {reversalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <form onSubmit={handleSubmitReversal} className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-500/40 p-6 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-amber-700 dark:text-amber-300 flex items-center gap-2">
              <RotateCcw className="w-4 h-4" /> Authorised Payment Reversal Request
            </h3>
            <p className="text-xs text-slate-700 dark:text-slate-300">
              Receipt <span className="font-mono text-blue-600 dark:text-blue-400">{reversalTarget.receiptNumber}</span> ({formatUGX(reversalTarget.amountPaidUGX)}) for {reversalTarget.studentName}. A second authorised approver must review this request.
            </p>
            <textarea
              required
              minLength={5}
              rows={3}
              value={reversalReason}
              onChange={(e) => setReversalReason(e.target.value)}
              placeholder="Mandatory reason (minimum 5 characters)..."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setReversalTarget(null);
                  setReversalReason('');
                }}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReversal}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold disabled:opacity-50"
              >
                {submittingReversal ? 'Submitting...' : 'Submit Reversal Request'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mobile Money Prompt Modal */}
      {isPromptingMoMo && momoRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
          <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-500/50 p-6 shadow-2xl text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto border border-emerald-200 dark:border-emerald-500/40">
              <Smartphone className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Mobile Money Prompt Pending Verification</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                Sent to <span className="font-mono text-emerald-700 dark:text-emerald-400">{momoRequest.phoneNumber}</span> ({momoRequest.provider})
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-700 dark:text-slate-300 text-left space-y-1">
              <div>
                Ref: <span className="text-blue-600 dark:text-blue-400 font-bold">{momoRequest.referenceNumber}</span>
              </div>
              <div>
                Student: <span className="text-slate-900 dark:text-white font-bold">{momoRequest.studentName}</span>
              </div>
              <div>
                Amount: <span className="text-emerald-700 dark:text-emerald-400 font-bold">{formatUGX(momoRequest.amountUGX)}</span>
              </div>
              <div className="text-amber-700 dark:text-amber-300 pt-1">Status: Pending Verification (No receipt issued yet)</div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                onClick={() => handleConfirmMoMoCallback(false)}
                className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/20 text-xs font-bold"
              >
                Cancel / Keep Pending
              </button>
              <button
                onClick={() => handleConfirmMoMoCallback(true)}
                className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-600/20"
              >
                Verify &amp; Settle Payment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Official Receipt Modal */}
      {activeReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-lg rounded-2xl bg-white text-slate-900 p-6 shadow-2xl my-8">
            <div className="text-center border-b border-slate-200 pb-4">
              {schoolProfile?.schoolLogo ? (
                <img src={schoolProfile.schoolLogo} alt="School Crest" className="w-12 h-12 object-contain mx-auto mb-2 rounded-lg" />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-blue-600 text-white font-black text-xl flex items-center justify-center mx-auto mb-2">
                  {(schoolProfile?.schoolName || 'SS').slice(0, 2).toUpperCase()}
                </div>
              )}
              <h2 className="text-lg font-black uppercase tracking-tight text-slate-900">
                {schoolProfile?.schoolName || activeReceipt.schoolHeader || 'OFFICIAL SCHOOL RECEIPT'}
              </h2>
              <p className="text-[11px] text-slate-500 font-medium">
                {schoolProfile?.physicalAddress || schoolProfile?.district || 'Uganda'} &bull; Tel:{' '}
                {schoolProfile?.telephone || 'N/A'}
              </p>
              <div className="mt-2 inline-block px-3 py-1 rounded bg-emerald-100 text-emerald-800 text-[11px] font-bold uppercase tracking-wider">
                Official School Fee Receipt
              </div>
            </div>

            <div className="py-4 border-b border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Receipt Number:</span>
                <span className="font-mono font-extrabold text-blue-600">{activeReceipt.receiptNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Date:</span>
                <span className="font-semibold text-slate-800">
                  {activeReceipt.paymentDate || activeReceipt.date}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Student Name:</span>
                <span className="font-bold text-slate-900">{activeReceipt.studentName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Admission #:</span>
                <span className="font-mono font-bold text-slate-700">{activeReceipt.admissionNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Class Grade:</span>
                <span className="font-semibold text-slate-800">
                  {activeReceipt.classGrade} ({activeReceipt.term})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Method:</span>
                <span className="font-semibold text-slate-800">{activeReceipt.paymentMethod}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Transaction Ref:</span>
                <span className="font-mono text-slate-800">{activeReceipt.transactionReference}</span>
              </div>
              {activeReceipt.amountInWords && (
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 shrink-0">Amount in Words:</span>
                  <span className="font-semibold text-slate-700 text-right">{activeReceipt.amountInWords}</span>
                </div>
              )}
            </div>

            <div className="my-4 p-4 rounded-xl bg-slate-50 border border-slate-200 flex justify-between items-center">
              <div>
                <div className="text-[10px] uppercase font-bold text-slate-500">Amount Paid</div>
                <div className="text-xl font-black text-emerald-700 font-mono tabular-nums">
                  {formatUGX(activeReceipt.amountPaidUGX)}
                </div>
              </div>

              <div className="text-right">
                <div className="text-[10px] uppercase font-bold text-slate-500">Balance Remaining</div>
                <div className="text-base font-bold text-rose-600 font-mono tabular-nums">
                  {formatUGX(activeReceipt.remainingBalanceUGX ?? activeReceipt.newBalanceUGX ?? 0)}
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-between text-xs">
              <div>
                <div className="text-[10px] text-slate-500 uppercase font-bold">Verification Code</div>
                <div className="font-mono font-bold text-slate-800">{activeReceipt.verificationCode}</div>
              </div>
              <QrCode className="w-8 h-8 text-slate-800" />
            </div>

            <div className="mt-4 text-[10px] text-slate-500 text-center">
              Issued by {activeReceipt.issuedByName || activeReceipt.cashierName || 'Bursar'} &bull;{' '}
              {activeReceipt.schoolFooter || 'SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.'}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
              <button
                onClick={copySmsText}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5"
              >
                {copiedText ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                {copiedText ? 'Copied SMS!' : 'Copy SMS'}
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={() =>
                    exportReceiptToPDF({
                      ...activeReceipt,
                      schoolName: activeReceipt.schoolName || schoolProfile?.schoolName || activeReceipt.schoolHeader,
                      schoolPhone: activeReceipt.schoolPhone || schoolProfile?.telephone,
                      schoolAddress: activeReceipt.schoolAddress || schoolProfile?.physicalAddress || schoolProfile?.district,
                    })
                  }
                  className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" /> PDF
                </button>
                <button
                  onClick={() => window.print()}
                  className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4" /> Print
                </button>
                <button
                  onClick={() => setActiveReceipt(null)}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
