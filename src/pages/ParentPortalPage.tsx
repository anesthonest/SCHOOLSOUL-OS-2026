import React, { useState, useEffect } from 'react';
import {
  Users,
  UserCheck,
  Calendar,
  CreditCard,
  Bell,
  Download,
  Lock,
  RefreshCw,
  FileText,
  Smartphone,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { fetchWorkspaceDashboard, type WorkspaceDashboardPayload } from '../services/workspaceApi';
import { getAuthHeaders } from '../services/api';
import { downloadAuthenticatedPdf } from '../services/pdfDownloadHelper';
import { formatUGX } from '../services/financeApi';
import { getSectorTerminology } from '../services/sectorConfig';

interface ParentPortalPageProps {
  onNavigate?: (view: string) => void;
}

export const ParentPortalPage: React.FC<ParentPortalPageProps> = ({ onNavigate }) => {
  const { user, activeRole, schoolProfile } = useAuth();
  const terms = getSectorTerminology(schoolProfile);
  const [loading, setLoading] = useState(true);
  const [workspace, setWorkspace] = useState<WorkspaceDashboardPayload | null>(null);
  const [selectedChildId, setSelectedChildId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'overview' | 'academics' | 'fees' | 'attendance'>('overview');
  const [enrichedPortal, setEnrichedPortal] = useState<any | null>(null);
  const [pdfNotice, setPdfNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const flashNotice = (type: 'success' | 'error', text: string) => {
    setPdfNotice({ type, text });
    setTimeout(() => setPdfNotice(null), 4000);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [ws, enrichedRes] = await Promise.all([
        fetchWorkspaceDashboard(user, activeRole),
        fetch('/api/v306/ops/portal/parent', { headers: getAuthHeaders() })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);
      setWorkspace(ws);
      setEnrichedPortal(enrichedRes);
      const kids = ws.linkedChildren || enrichedRes?.children || [];
      if (kids.length > 0 && !kids.some((c: any) => c.id === selectedChildId)) {
        setSelectedChildId(kids[0].id);
      }
    } catch (err) {
      console.error('Failed to load parent workspace:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user?.id, activeRole]);

  const children = workspace?.linkedChildren || [];
  const selectedChild = children.find((c: any) => c.id === selectedChildId) || children[0] || null;
  const enrichedChild =
    (enrichedPortal?.children || []).find((c: any) => c.id === selectedChild?.id) || null;
  const schoolName = workspace?.school?.schoolName || schoolProfile?.schoolName || 'SchoolSoul OS';
  const notices = (workspace?.notices?.length ? workspace.notices : enrichedPortal?.announcements) || [];
  const latestReport = selectedChild?.reportCards?.[0] || enrichedChild?.reportCards?.[0] || null;
  const recentResults = selectedChild?.recentResults || [];
  const recentPayments = selectedChild?.recentPayments || [];
  const timetableSlots = enrichedChild?.timetable || [];
  const hasAttendance =
    typeof selectedChild?.attendanceSummary?.attendanceRate === 'number' &&
    Number(selectedChild?.attendanceSummary?.totalDays || 0) > 0;
  const attendanceLabel = hasAttendance
    ? `${selectedChild.attendanceSummary.attendanceRate}%`
    : 'Not Recorded';
  const hasFeeAccount = selectedChild?.feeSummary?.state !== 'NOT_RECORDED' && enrichedChild?.fees?.state !== 'NOT_RECORDED';
  const balanceDue = Number(selectedChild?.feeSummary?.outstandingBalanceUGX ?? enrichedChild?.fees?.outstandingBalanceUGX ?? 0);
  const statementPdfUrl =
    selectedChild?.feeSummary?.statementPdfUrl ||
    enrichedChild?.fees?.statementPdfUrl ||
    (selectedChild && hasFeeAccount ? `/api/finance/accounts/${encodeURIComponent(selectedChild.id)}/statement-pdf` : null);
  const clearancePdfUrl =
    selectedChild?.feeSummary?.clearancePdfUrl ||
    enrichedChild?.fees?.clearancePdfUrl ||
    (selectedChild && hasFeeAccount && balanceDue === 0
      ? `/api/finance/accounts/${encodeURIComponent(selectedChild.id)}/clearance-pdf`
      : null);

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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
            <Users className="w-4 h-4" />
            <span>{schoolName}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            {terms.isHigherEd ? 'Sponsor & Family Portal' : 'Parent Portal'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Check attendance, grades, {terms.reportLabel.toLowerCase()}s, fee balances, and institutional notices for your linked {terms.learnerPlural.toLowerCase()}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          <button
            onClick={loadData}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>

          {children.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
              {children.map((child: any) => (
                <button
                  key={child.id}
                  onClick={() => setSelectedChildId(child.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                    selectedChild?.id === child.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  {child.fullName} ({child.classGrade})
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {pdfNotice && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold ${
            pdfNotice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-700 text-rose-800 dark:text-rose-200'
          }`}
        >
          {pdfNotice.text}
        </div>
      )}

      {/* Empty State if no children linked */}
      {!selectedChild ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
          <Lock className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            No Children Linked to Your Account
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
            For student privacy and security, parents only see records for children linked to their account. Please contact the school administration or admissions office to verify and link your child.
          </p>
        </div>
      ) : (
        <>
          {/* Selected Child Summary Banner */}
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-bold text-lg">
                {(selectedChild.fullName || 'S').slice(0, 2).toUpperCase()}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-white">{selectedChild.fullName}</h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 text-[11px] font-semibold border border-emerald-500/20">
                    {selectedChild.status || 'Active'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1">
                  <span>
                    Admission No: <strong className="text-white font-mono">{selectedChild.admissionNumber || selectedChild.studentId}</strong>
                  </span>
                  <span>&bull;</span>
                  <span>
                    Class: <strong className="text-white">{selectedChild.classGrade} {selectedChild.stream ? `(${selectedChild.stream})` : ''}</strong>
                  </span>
                  <span>&bull;</span>
                  <span>{selectedChild.residenceType || 'Day'} Student</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 self-stretch md:self-auto">
              <div className="px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-right">
                <span className="text-[11px] font-semibold text-slate-400 block">Outstanding Fees</span>
                <span className="text-sm font-bold text-amber-400 tabular-nums">
                  {hasFeeAccount ? formatUGX(balanceDue) : 'Not Recorded'}
                </span>
              </div>
              <div className="px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-right">
                <span className="text-[11px] font-semibold text-slate-400 block">Attendance</span>
                <span className={`text-sm font-bold tabular-nums ${hasAttendance ? 'text-emerald-400' : 'text-slate-400'}`}>
                  {attendanceLabel}
                </span>
              </div>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto text-xs font-semibold">
            {(
              [
                { id: 'overview', label: 'Overview & Notices' },
                { id: 'academics', label: 'Grades & Report Cards' },
                { id: 'fees', label: 'Fees & Payments' },
                { id: 'attendance', label: 'Attendance' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[40px] px-4 py-2 rounded-xl transition-colors whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="space-y-4">
                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-emerald-500" /> Attendance Summary
                  </h3>
                  <div className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Days Present</span>
                    <strong className={`${hasAttendance ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'} font-bold tabular-nums`}>
                      {hasAttendance
                        ? `${selectedChild.attendanceSummary.presentDays} / ${selectedChild.attendanceSummary.totalDays} (${attendanceLabel})`
                        : 'Not Recorded'}
                    </strong>
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-amber-500" /> Fee Summary
                  </h3>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Expected Fees:</span>
                      <span className="text-slate-900 dark:text-white font-semibold tabular-nums">
                        {formatUGX(Number(selectedChild.feeSummary?.totalBilledUGX || 0))}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Money Paid:</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">
                        {formatUGX(Number(selectedChild.feeSummary?.totalPaidUGX || 0))}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-1.5">
                      <span className="font-bold text-slate-700 dark:text-slate-200">Balance Due:</span>
                      <span className="text-amber-600 dark:text-amber-400 font-bold tabular-nums">
                        {formatUGX(Number(selectedChild.feeSummary?.outstandingBalanceUGX || 0))}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-2 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-2">
                  <Bell className="w-4 h-4 text-blue-500" /> {terms.institutionNoun} Notices &amp; Rules
                </h3>
                {notices.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                    No active school notices published yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {notices.map((n: any) => (
                      <div
                        key={n.id}
                        className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start gap-3 text-xs"
                      >
                        <div className="p-2 rounded-lg bg-blue-500/10 text-blue-500 shrink-0">
                          <Calendar className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="font-bold text-slate-900 dark:text-white">{n.title}</h4>
                          {n.content && <p className="text-slate-600 dark:text-slate-400 mt-0.5">{n.content}</p>}
                          <span className="text-[11px] text-slate-500 mt-1 block">{n.category || 'General Notice'}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: ACADEMICS */}
          {activeTab === 'academics' && (
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Report Cards &amp; Grades
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Official published academic results for {selectedChild.fullName}.
                  </p>
                </div>

                {latestReport && !latestReport.isFeeBlocked && (
                  <div className="flex flex-wrap items-center gap-2 self-start">
                    <button
                      onClick={async () => {
                        try {
                          const pdfUrl =
                            latestReport.pdfUrl ||
                            `/api/academics/report-cards/${encodeURIComponent(latestReport.id)}/pdf`;
                          await downloadAuthenticatedPdf(pdfUrl, `report-card-${latestReport.id}.pdf`);
                          flashNotice('success', 'Official report card PDF downloaded.');
                        } catch (err: any) {
                          flashNotice('error', err?.message || 'Unable to download report card PDF.');
                        }
                      }}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-2"
                    >
                      <Download className="w-4 h-4" /> Download PDF
                    </button>
                    <button
                      onClick={() => window.print()}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-semibold border border-slate-200 dark:border-slate-700 flex items-center gap-2"
                    >
                      <FileText className="w-4 h-4" /> Print
                    </button>
                  </div>
                )}
              </div>

              {latestReport ? (
                latestReport.isFeeBlocked ? (
                  <div className="p-8 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-rose-500/30 text-center space-y-2">
                    <Lock className="w-7 h-7 text-rose-500 mx-auto" />
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">Report Card Locked Pending Fee Clearance</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                      Outstanding balance: <strong className="text-rose-500 tabular-nums">{formatUGX(Number(latestReport.outstandingBalanceUGX || 0))}</strong>.
                    </p>
                  </div>
                ) : (
                  <div className="p-5 rounded-2xl bg-white text-slate-900 border border-slate-200 space-y-4">
                    <div className="flex items-center justify-between border-b pb-3 border-slate-200">
                      <div>
                        <h4 className="font-bold text-slate-900 uppercase">{schoolName}</h4>
                        <p className="text-xs text-slate-600">
                          {latestReport.term} {latestReport.academicYear} Progress Report
                        </p>
                      </div>
                      <span className="px-3 py-1 bg-blue-100 text-blue-900 rounded-full font-bold text-xs tabular-nums">
                        Average: {latestReport.averageScore}% ({latestReport.overallGrade})
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border border-slate-300">
                        <thead>
                          <tr className="bg-slate-100 font-bold uppercase text-[11px]">
                            <th className="p-2 border">Subject</th>
                            <th className="p-2 border text-center">CA</th>
                            <th className="p-2 border text-center">Exam</th>
                            <th className="p-2 border text-center">Total</th>
                            <th className="p-2 border text-center">Grade</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(latestReport.subjectGrades || []).map((sub: any, idx: number) => (
                            <tr key={idx} className="border-b">
                              <td className="p-2 border font-semibold text-slate-900">{sub.subjectName}</td>
                              <td className="p-2 border text-center tabular-nums">{sub.caScore}</td>
                              <td className="p-2 border text-center tabular-nums">{sub.examScore}</td>
                              <td className="p-2 border text-center font-bold tabular-nums">{sub.totalScore}%</td>
                              <td className="p-2 border text-center font-bold text-blue-900">{sub.grade}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )
              ) : recentResults.length > 0 ? (
                <div className="space-y-2">
                  {recentResults.map((m: any) => (
                    <div
                      key={m.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                    >
                      <span className="font-semibold text-slate-900 dark:text-white">{m.subjectName || m.subjectId}</span>
                      <span className="font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                        {m.score ?? m.totalScore ?? '-'}% {m.grade ? `(${m.grade})` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                  <FileText className="w-7 h-7 mx-auto text-slate-400" />
                  <p>No report cards or exam marks have been published for {selectedChild.fullName} yet.</p>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: FEES */}
          {activeTab === 'fees' && (
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Fee Statement &amp; Payments
                </h3>
                <div className="flex flex-wrap items-center gap-2 self-start">
                  {statementPdfUrl && (
                    <button
                      onClick={async () => {
                        try {
                          await downloadAuthenticatedPdf(
                            statementPdfUrl,
                            `fee-statement-${selectedChild.admissionNumber || selectedChild.id}.pdf`
                          );
                          flashNotice('success', 'Official fee statement PDF downloaded.');
                        } catch (err: any) {
                          flashNotice('error', err?.message || 'Unable to download fee statement PDF.');
                        }
                      }}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-2"
                    >
                      <Download className="w-4 h-4" /> Statement PDF
                    </button>
                  )}
                  {clearancePdfUrl && (
                    <button
                      onClick={async () => {
                        try {
                          await downloadAuthenticatedPdf(
                            clearancePdfUrl,
                            `fee-clearance-${selectedChild.admissionNumber || selectedChild.id}.pdf`
                          );
                          flashNotice('success', 'Fee clearance certificate PDF downloaded.');
                        } catch (err: any) {
                          flashNotice('error', err?.message || 'Unable to download clearance certificate.');
                        }
                      }}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-2"
                    >
                      <FileText className="w-4 h-4" /> Clearance PDF
                    </button>
                  )}
                  {onNavigate && (
                    <button
                      onClick={() => onNavigate('payment-processing')}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-2"
                    >
                      <Smartphone className="w-4 h-4" /> Pay School Fees
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400 block font-semibold">Expected Fees</span>
                  <p className="text-lg font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                    {formatUGX(Number(selectedChild.feeSummary?.totalBilledUGX || 0))}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400 block font-semibold">Paid</span>
                  <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                    {formatUGX(Number(selectedChild.feeSummary?.totalPaidUGX || 0))}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400 block font-semibold">Balance Due</span>
                  <p className="text-lg font-bold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
                    {formatUGX(Number(selectedChild.feeSummary?.outstandingBalanceUGX || 0))}
                  </p>
                </div>
              </div>

              {recentPayments.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                    Recent Payment Receipts
                  </h4>
                  {recentPayments.map((p: any) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                          {p.receiptNumber || p.transactionReference || p.id}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 ml-2">
                          {p.paymentMethod} &bull; {p.date}
                        </span>
                      </div>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatUGX(Number(p.amountPaidUGX || 0))}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: ATTENDANCE */}
          {activeTab === 'attendance' && (
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Attendance Summary
              </h3>
              <p className="text-slate-600 dark:text-slate-300">
                Attendance rate for {selectedChild.fullName}:{' '}
                <strong className={`${hasAttendance ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'} tabular-nums`}>
                  {attendanceLabel}
                </strong>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400 block">Total Days Marked</span>
                  <span className="text-base font-bold text-slate-900 dark:text-white tabular-nums">
                    {selectedChild.attendanceSummary?.totalDays ?? 0}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400 block">Days Present</span>
                  <span className="text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {selectedChild.attendanceSummary?.presentDays ?? 0}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400 block">Days Absent</span>
                  <span className="text-base font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                    {selectedChild.attendanceSummary?.absentDays ?? 0}
                  </span>
                </div>
              </div>
              {timetableSlots.length > 0 && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Class Timetable
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {timetableSlots.slice(0, 8).map((slot: any, idx: number) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between"
                      >
                        <span className="font-semibold text-slate-900 dark:text-white">{slot.subjectName}</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {slot.day} {slot.startTime}-{slot.endTime}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
