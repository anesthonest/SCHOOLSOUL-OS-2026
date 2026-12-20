import React, { useState } from 'react';
import {
  Users,
  GraduationCap,
  CreditCard,
  QrCode,
  Calendar,
  WifiOff,
  Wifi,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Smartphone,
  ShieldCheck,
  RefreshCw,
  Plus,
  Check,
  Printer,
  Copy,
  ExternalLink,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../ui/Button';
import { useDemoMode } from '../../context/DemoModeContext';
import {
  getDemoAttendance,
  saveDemoAttendance,
  DemoAttendanceStudent,
  getDemoCbcRecords,
  addDemoCbcRecord,
  DemoCbcRecord,
  getDemoPayments,
  simulateDemoPayment,
  DemoPaymentRecord,
  getDemoJoinRequests,
  submitDemoJoinRequest,
  updateDemoJoinRequestStatus,
  DemoJoinRequest,
  detectTimetableConflict,
} from '../../services/demoModeService';
import { useToast } from '../../context/ToastContext';

interface InteractiveWorkflowModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialWorkflow?: string | null;
  onNavigateToView?: (view: string) => void;
}

export const InteractiveWorkflowModal: React.FC<InteractiveWorkflowModalProps> = ({
  isOpen,
  onClose,
  initialWorkflow,
  onNavigateToView,
}) => {
  const { showSuccess, showError, showInfo } = useToast();
  const { offlineSimulated, toggleOfflineSimulation, openTrialModal } = useDemoMode();

  const [activeTab, setActiveTab] = useState<
    'attendance' | 'cbc' | 'fees' | 'qr' | 'timetable' | 'offline'
  >(() => {
    if (initialWorkflow === 'cbc') return 'cbc';
    if (initialWorkflow === 'fees') return 'fees';
    if (initialWorkflow === 'qr') return 'qr';
    if (initialWorkflow === 'timetable') return 'timetable';
    if (initialWorkflow === 'offline') return 'offline';
    return 'attendance';
  });

  // 1. Attendance state
  const [attendanceList, setAttendanceList] = useState<DemoAttendanceStudent[]>(() => getDemoAttendance());
  const [attendanceSyncResult, setAttendanceSyncResult] = useState<{ syncId: string; timestamp: string } | null>(null);

  // 2. CBC State
  const [cbcRecords, setCbcRecords] = useState<DemoCbcRecord[]>(() => getDemoCbcRecords());
  const [newCbcStudent, setNewCbcStudent] = useState('Samuel Kateregga');
  const [newCbcSubject, setNewCbcSubject] = useState('Mathematics');
  const [newCbcTopic, setNewCbcTopic] = useState('Quadratic Curves & Graphing');
  const [newCbcScore, setNewCbcScore] = useState<1 | 2 | 3>(3);
  const [newCbcRemarks, setNewCbcRemarks] = useState('Mastered parabola vertex determination and axis of symmetry.');

  // 3. Fees & Payment Simulator
  const [payments, setPayments] = useState<DemoPaymentRecord[]>(() => getDemoPayments());
  const [feeStudent, setFeeStudent] = useState('Samuel Kateregga');
  const [feeAmount, setFeeAmount] = useState<number>(250000);
  const [feeRail, setFeeRail] = useState<'MTN Mobile Money' | 'Airtel Money' | 'Pesapal' | 'Bank Payment'>('MTN Mobile Money');
  const [feePhone, setFeePhone] = useState('+256 772 456 789');
  const [isProcessingFee, setIsProcessingFee] = useState(false);
  const [lastPaymentResult, setLastPaymentResult] = useState<DemoPaymentRecord | null>(null);

  // 4. QR Join Requests State
  const [joinRequests, setJoinRequests] = useState<DemoJoinRequest[]>(() => getDemoJoinRequests());
  const [newJoinName, setNewJoinName] = useState('Jane Kigozi');
  const [newJoinType, setNewJoinType] = useState<'Student' | 'Parent' | 'Teacher' | 'Staff'>('Teacher');
  const [newJoinIdentifier, setNewJoinIdentifier] = useState('+256 701 999 888');
  const [newJoinDetails, setNewJoinDetails] = useState('History & Geography Specialist');

  // 5. Timetable Conflict State
  const [ttDay, setTtDay] = useState('Monday');
  const [ttPeriod, setTtPeriod] = useState<number>(2);
  const [ttTeacher, setTtTeacher] = useState('Mr. Patrick Okello');
  const [ttRoom, setTtRoom] = useState('Science Lab 1');
  const [ttClass, setTtClass] = useState('S.2 Blue');
  const [conflictResult, setConflictResult] = useState<{ hasConflict: boolean; message?: string } | null>(null);

  // Handlers
  const handleToggleAttendance = (id: string, newStatus: 'PRESENT' | 'LATE' | 'ABSENT') => {
    const updated = attendanceList.map((s) => (s.id === id ? { ...s, status: newStatus } : s));
    setAttendanceList(updated);
  };

  const handleSyncAttendance = () => {
    const res = saveDemoAttendance(attendanceList);
    setAttendanceSyncResult(res);
    showSuccess(`Attendance recorded! Synced with ID: ${res.syncId}`);
  };

  const handleSaveCbc = (e: React.FormEvent) => {
    e.preventDefault();
    const descriptor: 'Below Basic' | 'Proficient' | 'Exceptional' =
      newCbcScore === 3 ? 'Exceptional' : newCbcScore === 2 ? 'Proficient' : 'Below Basic';
    const rec = addDemoCbcRecord({
      studentName: newCbcStudent,
      subject: newCbcSubject,
      competenceTopic: newCbcTopic,
      activityOfIntegration: 'Termly Practical Assessment Project',
      formativeScore: newCbcScore,
      descriptor,
      teacherRemarks: newCbcRemarks,
    });
    setCbcRecords(getDemoCbcRecords());
    showSuccess(`Continuous assessment recorded for ${newCbcStudent}: ${descriptor} (${newCbcScore}/3)`);
  };

  const handleSimulatePayment = (e: React.FormEvent) => {
    e.preventDefault();
    setIsProcessingFee(true);

    setTimeout(() => {
      const rec = simulateDemoPayment({
        studentName: feeStudent,
        classGrade: 'Senior 2 Blue',
        amountUGX: Number(feeAmount),
        paymentRail: feeRail,
        phoneOrAccount: feePhone,
      });
      setIsProcessingFee(false);
      setLastPaymentResult(rec);
      setPayments(getDemoPayments());
      showSuccess(`Payment simulated via ${feeRail}: UGX ${Number(feeAmount).toLocaleString()} confirmed!`);
    }, 900);
  };

  const handleSubmitJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const created = submitDemoJoinRequest({
      fullName: newJoinName,
      memberType: newJoinType,
      identifierOrPhone: newJoinIdentifier,
      details: newJoinDetails,
    });
    setJoinRequests(getDemoJoinRequests());
    showSuccess(`QR Membership Request submitted for ${created.fullName}. Pending Headteacher approval.`);
  };

  const handleApproveJoin = (id: string) => {
    updateDemoJoinRequestStatus(id, 'APPROVED');
    setJoinRequests(getDemoJoinRequests());
    showSuccess('Member join request approved! Account credentials active.');
  };

  const handleTestTimetableConflict = () => {
    const result = detectTimetableConflict({
      day: ttDay,
      period: Number(ttPeriod),
      teacher: ttTeacher,
      room: ttRoom,
      className: ttClass,
    });
    setConflictResult(result);
    if (result.hasConflict) {
      showError(result.message || 'Timetable collision detected!');
    } else {
      showSuccess('Clean slot! Zero collision with teacher schedules, classrooms, or labs.');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="SchoolSoul OS · Guided Workflow Demonstrator"
      maxWidth="2xl"
      id="interactive-workflow-modal"
    >
      <div className="space-y-4 text-slate-900 dark:text-slate-100">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('attendance')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'attendance'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Attendance & Sync</span>
          </button>

          <button
            onClick={() => setActiveTab('cbc')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'cbc'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>CBC Gradebook</span>
          </button>

          <button
            onClick={() => setActiveTab('fees')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'fees'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Fee Payments (MoMo / Bank)</span>
          </button>

          <button
            onClick={() => setActiveTab('qr')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'qr'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Universal QR Door</span>
          </button>

          <button
            onClick={() => setActiveTab('timetable')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'timetable'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Timetable Matrix</span>
          </button>

          <button
            onClick={() => setActiveTab('offline')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'offline'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <WifiOff className="w-3.5 h-3.5" />
            <span>100% Offline LAN</span>
          </button>
        </div>

        {/* ======================================================== */}
        {/* WORKFLOW 1: ATTENDANCE & REAL-TIME SYNC                   */}
        {/* ======================================================== */}
        {activeTab === 'attendance' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-extrabold text-sm">Class Attendance Register · S.2 Blue</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sub-second tap-to-mark with instant local persistence and background LAN sync.
                </p>
              </div>
              {onNavigateToView && (
                <button
                  onClick={() => {
                    onClose();
                    onNavigateToView('student-attendance');
                  }}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                >
                  Open Full Module <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
              <table className="w-full text-left">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold">
                  <tr>
                    <th className="py-2.5 px-3">Student Name</th>
                    <th className="py-2.5 px-3">Reg No</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                  {attendanceList.map((stu) => (
                    <tr key={stu.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 px-3 font-semibold">{stu.name}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-500">{stu.regNo}</td>
                      <td className="py-2.5 px-3">
                        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900">
                          <button
                            type="button"
                            onClick={() => handleToggleAttendance(stu.id, 'PRESENT')}
                            className={`px-2 py-1 rounded text-[11px] font-bold ${
                              stu.status === 'PRESENT'
                                ? 'bg-emerald-600 text-white'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            P
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleAttendance(stu.id, 'LATE')}
                            className={`px-2 py-1 rounded text-[11px] font-bold ${
                              stu.status === 'LATE'
                                ? 'bg-amber-600 text-white'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            L
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleAttendance(stu.id, 'ABSENT')}
                            className={`px-2 py-1 rounded text-[11px] font-bold ${
                              stu.status === 'ABSENT'
                                ? 'bg-rose-600 text-white'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            A
                          </button>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 italic">{stu.remarks || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-2">
              <div className="text-xs text-slate-500">
                {attendanceSyncResult && (
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Synced locally at {attendanceSyncResult.timestamp}
                  </span>
                )}
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={handleSyncAttendance}
                iconLeading={<RefreshCw className="w-3.5 h-3.5" />}
                className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-xl"
              >
                Save & Synchronize Register
              </Button>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* WORKFLOW 2: CBC GRADEBOOK & CONTINUOUS ASSESSMENT        */}
        {/* ======================================================== */}
        {activeTab === 'cbc' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-extrabold text-sm">Competence-Based Curriculum (CBC) Scoring</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Formative descriptor scoring (1 Below Basic, 2 Proficient, 3 Exceptional) with activity integration.
                </p>
              </div>
              {onNavigateToView && (
                <button
                  onClick={() => {
                    onClose();
                    onNavigateToView('teacher-gradebook');
                  }}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                >
                  Open Gradebook <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>

            <form onSubmit={handleSaveCbc} className="p-3.5 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div>
                  <label className="block font-bold mb-1">Student</label>
                  <select
                    value={newCbcStudent}
                    onChange={(e) => setNewCbcStudent(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="Samuel Kateregga">Samuel Kateregga (S.2 Blue)</option>
                    <option value="Amina Nabatanzi">Amina Nabatanzi (S.2 Blue)</option>
                    <option value="Brian Mukasa">Brian Mukasa (S.2 Blue)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold mb-1">Subject</label>
                  <select
                    value={newCbcSubject}
                    onChange={(e) => setNewCbcSubject(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="Mathematics">Mathematics</option>
                    <option value="Integrated Science">Integrated Science</option>
                    <option value="English & Literature">English & Literature</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold mb-1">Formative Score (1–3)</label>
                  <div className="flex gap-2">
                    {[1, 2, 3].map((score) => (
                      <button
                        key={score}
                        type="button"
                        onClick={() => setNewCbcScore(score as 1 | 2 | 3)}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                          newCbcScore === score
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {score === 3 ? '3 (Exceptional)' : score === 2 ? '2 (Proficient)' : '1 (Below)'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold text-xs mb-1">Competence / Activity of Integration</label>
                <input
                  type="text"
                  value={newCbcTopic}
                  onChange={(e) => setNewCbcTopic(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  placeholder="e.g. Solving Quadratic Equations in Real-World Context"
                />
              </div>

              <div>
                <label className="block font-bold text-xs mb-1">Teacher Qualitative Remarks</label>
                <input
                  type="text"
                  value={newCbcRemarks}
                  onChange={(e) => setNewCbcRemarks(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  placeholder="Specific constructive observation on learner achievement"
                />
              </div>

              <div className="flex justify-end pt-1">
                <Button variant="primary" size="sm" type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 rounded-xl">
                  Record Continuous Assessment
                </Button>
              </div>
            </form>

            <div className="space-y-2">
              <span className="text-xs font-bold uppercase text-slate-500">Recent CBC Activity Records</span>
              <div className="space-y-2">
                {cbcRecords.map((item) => (
                  <div key={item.id} className="p-3 rounded-xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold">{item.studentName}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-medium text-blue-600 dark:text-blue-400">{item.subject}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500">{item.competenceTopic}</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5 text-[11px]">{item.teacherRemarks}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                        item.formativeScore === 3
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : item.formativeScore === 2
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                      }`}>
                        Level {item.formativeScore} · {item.descriptor}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* WORKFLOW 3: FEES & MULTI-RAIL PAYMENT SIMULATION        */}
        {/* ======================================================== */}
        {activeTab === 'fees' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-extrabold text-sm">Fee Collection & Multi-Rail Gateway</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Simulate zero-risk instant payment pushes for MTN Mobile Money, Airtel Money, Pesapal, and Bank.
                </p>
              </div>
              {onNavigateToView && (
                <button
                  onClick={() => {
                    onClose();
                    onNavigateToView('student-fee-accounts');
                  }}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                >
                  Open Fee Ledgers <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>

            <form onSubmit={handleSimulatePayment} className="p-3.5 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-bold mb-1">Student Account</label>
                  <select
                    value={feeStudent}
                    onChange={(e) => setFeeStudent(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="Samuel Kateregga">Samuel Kateregga (S.2 Blue — Bal: UGX 500,000)</option>
                    <option value="Amina Nabatanzi">Amina Nabatanzi (S.2 Blue — Bal: UGX 320,000)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold mb-1">Payment Rail</label>
                  <select
                    value={feeRail}
                    onChange={(e) => setFeeRail(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold"
                  >
                    <option value="MTN Mobile Money">MTN Mobile Money (*165# Push)</option>
                    <option value="Airtel Money">Airtel Money (*185# Push)</option>
                    <option value="Pesapal">Pesapal 3.0 (Visa / Mastercard / E-Wallet)</option>
                    <option value="Bank Payment">Direct Bank Transfer / Slip</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold mb-1">Amount to Pay (UGX)</label>
                  <input
                    type="number"
                    min="10000"
                    step="5000"
                    value={feeAmount}
                    onChange={(e) => setFeeAmount(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>

                <div>
                  <label className="block font-bold mb-1">Payer Phone / Reference</label>
                  <input
                    type="text"
                    value={feePhone}
                    onChange={(e) => setFeePhone(e.target.value)}
                    className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="text-[11px] text-slate-500">
                  ⚡ Sandbox Mode: Safe simulation with 0 actual funds deducted.
                </span>
                <Button
                  variant="primary"
                  size="sm"
                  type="submit"
                  disabled={isProcessingFee}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 rounded-xl"
                >
                  {isProcessingFee ? 'Authorizing Push...' : 'Simulate Instant Settlement'}
                </Button>
              </div>
            </form>

            {lastPaymentResult && (
              <div className="p-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> Payment Authorized & Receipt Emitted
                  </span>
                  <span className="font-mono text-[11px] font-bold text-slate-500">{lastPaymentResult.receiptNumber}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div>
                    <span className="text-slate-400 block">Amount Settled</span>
                    <span className="font-mono font-bold text-emerald-600">UGX {lastPaymentResult.amountUGX.toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Rail</span>
                    <span className="font-semibold">{lastPaymentResult.paymentRail}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">New Balance</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-200">UGX {lastPaymentResult.newBalanceUGX.toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Audit Ref</span>
                    <span className="font-mono text-[10px] text-slate-500">{lastPaymentResult.transactionReference}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ======================================================== */}
        {/* WORKFLOW 4: UNIVERSAL QR DOOR & APPROVAL MATRIX          */}
        {/* ======================================================== */}
        {activeTab === 'qr' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-extrabold text-sm">Universal QR School Door & Membership Flow</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Scan school door QR, register member profile, and route to Headteacher approval queue.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Scan / Submit Box */}
              <form onSubmit={handleSubmitJoin} className="p-3.5 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                <span className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <QrCode className="w-4 h-4 text-indigo-600" /> Step 1: Member Scans & Enrolls
                </span>

                <div>
                  <label className="block font-bold mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={newJoinName}
                    onChange={(e) => setNewJoinName(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold mb-1">Role / Persona</label>
                    <select
                      value={newJoinType}
                      onChange={(e) => setNewJoinType(e.target.value as any)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="Parent">Parent / Guardian</option>
                      <option value="Student">Student</option>
                      <option value="Teacher">Teacher</option>
                      <option value="Staff">Support Staff</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Phone / NIN</label>
                    <input
                      type="text"
                      required
                      value={newJoinIdentifier}
                      onChange={(e) => setNewJoinIdentifier(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold mb-1">Specific Context / Child Details</label>
                  <input
                    type="text"
                    value={newJoinDetails}
                    onChange={(e) => setNewJoinDetails(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>

                <Button variant="primary" size="sm" type="submit" className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 rounded-xl">
                  Simulate QR Scan & Submit Join Request
                </Button>
              </form>

              {/* Headteacher Approval Queue */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                <span className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" /> Step 2: Headteacher Review Queue
                </span>

                <div className="space-y-2 max-h-[220px] overflow-y-auto">
                  {joinRequests.map((req) => (
                    <div key={req.id} className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold">{req.fullName}</span>
                          <span className="px-1.5 py-0.2 rounded text-[10px] bg-slate-100 dark:bg-slate-700 font-bold">{req.memberType}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">{req.details}</p>
                      </div>

                      <div className="shrink-0">
                        {req.status === 'PENDING_APPROVAL' ? (
                          <button
                            type="button"
                            onClick={() => handleApproveJoin(req.id)}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold rounded-md transition-colors"
                          >
                            Approve
                          </button>
                        ) : (
                          <span className="text-emerald-600 dark:text-emerald-400 font-bold text-[11px] flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" /> Approved
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* WORKFLOW 5: TIMETABLE CONFLICT MATRIX                    */}
        {/* ======================================================== */}
        {activeTab === 'timetable' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-extrabold text-sm">Automated Timetable Collision & Conflict Matrix</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Instant detection prevents teacher double-booking, classroom overlapping, and lab saturation.
                </p>
              </div>
              {onNavigateToView && (
                <button
                  onClick={() => {
                    onClose();
                    onNavigateToView('timetable-engine');
                  }}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                >
                  Open Timetable Engine <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="p-3.5 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
              <span className="font-bold block">Test Slot Proposal:</span>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div>
                  <label className="block font-medium mb-1">Day</label>
                  <select value={ttDay} onChange={(e) => setTtDay(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="Monday">Monday</option>
                    <option value="Tuesday">Tuesday</option>
                    <option value="Wednesday">Wednesday</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Period</label>
                  <select value={ttPeriod} onChange={(e) => setTtPeriod(Number(e.target.value))} className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value={1}>Period 1 (8:00 - 8:45)</option>
                    <option value={2}>Period 2 (8:45 - 9:30)</option>
                    <option value={3}>Period 3 (9:30 - 10:15)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Teacher</label>
                  <select value={ttTeacher} onChange={(e) => setTtTeacher(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="Mr. Patrick Okello">Mr. Patrick Okello</option>
                    <option value="Mrs. Stella Babirye">Mrs. Stella Babirye</option>
                    <option value="Dr. Joseph Musoke">Dr. Joseph Musoke</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Room / Lab</label>
                  <select value={ttRoom} onChange={(e) => setTtRoom(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="Science Lab 1">Science Lab 1</option>
                    <option value="Classroom 2B">Classroom 2B</option>
                    <option value="Computer Lab 1">Computer Lab 1</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Class</label>
                  <select value={ttClass} onChange={(e) => setTtClass(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="S.2 Blue">S.2 Blue</option>
                    <option value="S.3 Green">S.3 Green</option>
                    <option value="S.4 Gold">S.4 Gold</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-slate-500">
                  Tip: Monday Period 2 with Mr. Okello in Science Lab 1 will trigger an active double-booking collision!
                </span>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleTestTimetableConflict}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-xl"
                >
                  Check Slot Feasibility
                </Button>
              </div>

              {conflictResult && (
                <div
                  className={`p-3 rounded-xl border text-xs ${
                    conflictResult.hasConflict
                      ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                      : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {conflictResult.hasConflict ? (
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <span className="font-bold block">
                        {conflictResult.hasConflict ? '⚠️ Timetable Collision Detected' : '✅ Schedule Validated — Zero Conflicts'}
                      </span>
                      <p className="mt-0.5">
                        {conflictResult.hasConflict
                          ? conflictResult.message
                          : 'Teacher, room, and student class are fully available at this period.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* WORKFLOW 6: 100% OFFLINE-FIRST LAN MESH SIMULATION        */}
        {/* ======================================================== */}
        {activeTab === 'offline' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-extrabold text-sm">100% Offline-First Local LAN Architecture</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  SchoolSoul OS operates flawlessly with zero internet access using local indexed databases and peer sync.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className={`w-3 h-3 rounded-full ${offlineSimulated ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                  <span className="font-bold">
                    Current Simulation Network State:{' '}
                    <span className={offlineSimulated ? 'text-amber-600 font-extrabold' : 'text-emerald-600 font-extrabold'}>
                      {offlineSimulated ? 'DISCONNECTED (Offline Local-First LAN)' : 'CONNECTED (Cloud & LAN Mesh)'}
                    </span>
                  </span>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={toggleOfflineSimulation}
                  className="font-bold text-xs rounded-xl"
                >
                  {offlineSimulated ? 'Simulate Reconnection' : 'Simulate Internet Disconnection'}
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-[11px]">
                <div className="p-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <span className="text-slate-400 block font-bold uppercase text-[10px]">Local IndexedDB</span>
                  <span className="font-bold text-emerald-600">Active & Unthrottled</span>
                  <p className="text-slate-500 mt-1">Sub-10ms writes persist directly into browser storage.</p>
                </div>
                <div className="p-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <span className="text-slate-400 block font-bold uppercase text-[10px]">Sync Queue</span>
                  <span className="font-bold text-blue-600">{offlineSimulated ? 'Buffering Locally (3 actions)' : 'Empty · 100% Synced'}</span>
                  <p className="text-slate-500 mt-1">Saved offline actions wait safely until internet returns.</p>
                </div>
                <div className="p-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <span className="text-slate-400 block font-bold uppercase text-[10px]">Local Network Hub</span>
                  <span className="font-bold text-indigo-600">LAN Host Running</span>
                  <p className="text-slate-500 mt-1">Teachers and bursars share registers across local WiFi without WAN.</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Global Modal Footer with Conversion CTAs */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            Interactive verification of SchoolSoul OS operational mechanics.
          </span>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Button variant="outline" size="sm" onClick={onClose} className="w-1/2 sm:w-auto">
              Close
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                onClose();
                openTrialModal();
              }}
              className="w-1/2 sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 rounded-xl"
            >
              START YOUR FREE TRIAL
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
