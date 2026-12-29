import React, { useEffect, useState } from 'react';
import {
  GraduationCap,
  Calendar,
  BookOpen,
  CreditCard,
  Bell,
  Download,
  RefreshCw,
  CheckCircle2,
  Lock,
  FileText,
  Clock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { fetchStudentPortal, type StudentPortalPayload } from '../services/v45OperationsApi';
import { downloadAuthenticatedPdf } from '../services/pdfDownloadHelper';
import { formatUGX } from '../services/financeApi';
import { getSectorTerminology } from '../services/sectorConfig';

export const StudentPortalPage: React.FC = () => {
  const { user, schoolProfile } = useAuth();
  const terms = getSectorTerminology(schoolProfile);
  const [loading, setLoading] = useState(true);
  const [portal, setPortal] = useState<StudentPortalPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'academics' | 'timetable' | 'attendance' | 'fees'>('overview');

  const flashNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const loadPortal = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchStudentPortal();
      setPortal(data);
    } catch (err: any) {
      setError(err?.message || 'Unable to load your student portal.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPortal();
  }, [user?.id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[360px]">
        <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const profile = portal?.profile || null;
  const hasAttendance = portal?.attendance?.state === 'AVAILABLE' && typeof portal?.attendance?.ratePct === 'number';
  const attendanceLabel = hasAttendance ? `${portal!.attendance.ratePct}%` : 'Not Recorded';
  const hasFeeAccount = portal?.fees?.state === 'AVAILABLE';
  const balanceDue = Number(portal?.fees?.outstandingBalanceUGX ?? 0);

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
            <GraduationCap className="w-4 h-4" />
            <span>{schoolProfile?.schoolName || 'SchoolSoul OS'}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            {terms.learnerSingular} Portal
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Your own profile, timetable, attendance, approved {terms.reportLabel.toLowerCase()}s, and school fee statement.
          </p>
        </div>

        <button
          onClick={loadPortal}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-2 self-start sm:self-center"
        >
          <RefreshCw className="w-4 h-4" /> Refresh
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs font-semibold">
          {error}
        </div>
      )}

      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-700 text-rose-800 dark:text-rose-200'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" /> {notice.text}
        </div>
      )}

      {!profile ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
          <Lock className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            No {terms.learnerSingular} Profile Linked
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Your account is not yet linked to an enrolled {terms.learnerSingular.toLowerCase()} record. Please contact your registrar or school administrator.
          </p>
        </div>
      ) : (
        <>
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white">{profile.fullName}</h2>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 text-[11px] font-semibold border border-emerald-500/20">
                  {profile.status}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                ID: <strong className="text-white font-mono">{profile.admissionNumber || profile.studentId || profile.id}</strong>
                {' · '}
                {terms.cohortSingular}: <strong className="text-white">{profile.programmeName || profile.classGrade}{profile.stream ? ` (${profile.stream})` : ''}</strong>
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <div className="px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-right">
                <span className="text-[11px] text-slate-400 block">Attendance</span>
                <span className={`text-sm font-bold tabular-nums ${hasAttendance ? 'text-emerald-400' : 'text-slate-400'}`}>
                  {attendanceLabel}
                </span>
              </div>
              {portal?.sector === 'HIGHER_EDUCATION' && (
                <div className="px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-right">
                  <span className="text-[11px] text-slate-400 block">CGPA / Credits</span>
                  <span className="text-sm font-bold text-amber-400 tabular-nums">
                    {portal.cgpa !== null ? portal.cgpa.toFixed(2) : 'N/A'} · {portal.earnedCredits} cr
                  </span>
                </div>
              )}
              <div className="px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-right">
                <span className="text-[11px] text-slate-400 block">Fee Balance</span>
                <span className="text-sm font-bold text-amber-400 tabular-nums">
                  {hasFeeAccount ? formatUGX(balanceDue) : 'Not Recorded'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto text-xs font-semibold">
            {(
              [
                { id: 'overview', label: 'Overview & Notices' },
                { id: 'academics', label: portal?.sector === 'HIGHER_EDUCATION' ? 'Courses & Transcript' : 'Subjects & Report Cards' },
                { id: 'timetable', label: 'Timetable' },
                { id: 'attendance', label: 'Attendance' },
                { id: 'fees', label: 'Fees & Receipts' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`min-h-[40px] px-4 py-2 rounded-xl whitespace-nowrap transition-colors ${
                  activeTab === t.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-blue-500" /> Enrolled {terms.unitPlural} ({portal?.subjects?.length || 0})
                </h3>
                {(portal?.subjects?.length || 0) === 0 ? (
                  <p className="text-xs text-slate-500">No {terms.unitPlural.toLowerCase()} assigned yet.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {portal!.subjects.slice(0, 12).map((sub) => (
                      <div key={sub.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                        <span className="font-semibold text-slate-900 dark:text-white truncate">{sub.name}</span>
                        {sub.code && <span className="font-mono text-[10px] text-slate-500 ml-2">{sub.code}</span>}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-2">
                  <Bell className="w-4 h-4 text-amber-500" /> Announcements
                </h3>
                {(portal?.announcements?.length || 0) === 0 ? (
                  <p className="text-xs text-slate-500">No announcements published yet.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {portal!.announcements.map((a: any, idx: number) => (
                      <div key={a.id || idx} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                        <p className="font-bold text-slate-900 dark:text-white">{a.title || 'Notice'}</p>
                        {a.content && <p className="text-slate-600 dark:text-slate-400 mt-0.5">{a.content}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'academics' && (
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {portal?.sector === 'HIGHER_EDUCATION' ? 'Course Registrations & Official Transcript' : `Approved ${terms.reportLabel}s`}
                </h3>
                {portal?.transcriptPdfUrl && (
                  <button
                    onClick={async () => {
                      try {
                        await downloadAuthenticatedPdf(portal.transcriptPdfUrl!, `transcript-${profile.admissionNumber || profile.id}.pdf`);
                        flashNotice('success', 'Official transcript PDF downloaded.');
                      } catch (err: any) {
                        flashNotice('error', err?.message || 'Unable to download transcript PDF.');
                      }
                    }}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-2"
                  >
                    <Download className="w-4 h-4" /> Download Transcript PDF
                  </button>
                )}
              </div>

              {(portal?.reportCards?.length || 0) > 0 ? (
                <div className="space-y-2.5">
                  {portal!.reportCards.map((rc) => (
                    <div key={rc.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-slate-900 dark:text-white">{rc.term} {rc.academicYear}</p>
                        <p className="text-slate-500">
                          {rc.isFeeBlocked
                            ? 'Locked pending fee clearance'
                            : `Average: ${rc.averageScore ?? 'Not Recorded'}% · Grade: ${rc.overallGrade ?? 'N/A'}`}
                        </p>
                      </div>
                      {rc.pdfUrl && !rc.isFeeBlocked && (
                        <button
                          onClick={async () => {
                            try {
                              await downloadAuthenticatedPdf(rc.pdfUrl!, `report-card-${rc.id}.pdf`);
                              flashNotice('success', 'Report card PDF downloaded.');
                            } catch (err: any) {
                              flashNotice('error', err?.message || 'Unable to download report card PDF.');
                            }
                          }}
                          className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" /> PDF
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (portal?.courseRegistrations?.length || 0) > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border border-slate-200 dark:border-slate-800">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-950 text-[11px] uppercase font-bold">
                        <th className="p-2.5">Course</th>
                        <th className="p-2.5">Semester</th>
                        <th className="p-2.5 text-center">Credits</th>
                        <th className="p-2.5 text-center">Grade</th>
                        <th className="p-2.5 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {portal!.courseRegistrations.map((cr: any) => (
                        <tr key={cr.id} className="border-t border-slate-200 dark:border-slate-800">
                          <td className="p-2.5 font-semibold">{cr.courseCode} — {cr.courseName}</td>
                          <td className="p-2.5">{cr.semester} {cr.academicYear}</td>
                          <td className="p-2.5 text-center tabular-nums">{cr.creditUnits}</td>
                          <td className="p-2.5 text-center font-bold">{cr.letterGrade || 'Pending'}</td>
                          <td className="p-2.5 text-center">{cr.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-slate-500 py-4 text-center">No approved {terms.reportLabel.toLowerCase()}s or completed course grades published yet.</p>
              )}
            </div>
          )}

          {activeTab === 'timetable' && (
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-500" /> Class Timetable
              </h3>
              {(portal?.timetable?.length || 0) === 0 ? (
                <p className="text-slate-500 py-4">No timetable entries have been published for your class yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {portal!.timetable.map((slot, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-0.5">
                      <p className="font-bold text-slate-900 dark:text-white">{slot.subjectName}</p>
                      <p className="text-slate-500">{slot.day} · {slot.startTime}–{slot.endTime}{slot.room ? ` · ${slot.room}` : ''}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'attendance' && (
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 text-xs">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Calendar className="w-4 h-4 text-emerald-500" /> Attendance Record
              </h3>
              {!hasAttendance ? (
                <p className="text-slate-500">Attendance has not been recorded yet for your profile.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">Rate</span>
                    <strong className="text-base text-emerald-500 tabular-nums">{attendanceLabel}</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">Present</span>
                    <strong className="text-base tabular-nums">{portal!.attendance.present}</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">Late</span>
                    <strong className="text-base text-amber-500 tabular-nums">{portal!.attendance.late}</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">Absent</span>
                    <strong className="text-base text-rose-500 tabular-nums">{portal!.attendance.absent}</strong>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'fees' && (
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-amber-500" /> School Fee Account (Isolated Ledger)
                </h3>
                <div className="flex flex-wrap gap-2">
                  {portal?.fees?.statementPdfUrl && (
                    <button
                      onClick={async () => {
                        try {
                          await downloadAuthenticatedPdf(portal.fees.statementPdfUrl!, `fee-statement-${profile.admissionNumber || profile.id}.pdf`);
                          flashNotice('success', 'Fee statement PDF downloaded.');
                        } catch (err: any) {
                          flashNotice('error', err?.message || 'Unable to download statement PDF.');
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-2"
                    >
                      <Download className="w-4 h-4" /> Statement PDF
                    </button>
                  )}
                  {portal?.fees?.clearancePdfUrl && (
                    <button
                      onClick={async () => {
                        try {
                          await downloadAuthenticatedPdf(portal.fees.clearancePdfUrl!, `fee-clearance-${profile.admissionNumber || profile.id}.pdf`);
                          flashNotice('success', 'Clearance certificate PDF downloaded.');
                        } catch (err: any) {
                          flashNotice('error', err?.message || 'Unable to download clearance PDF.');
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-2"
                    >
                      <FileText className="w-4 h-4" /> Clearance PDF
                    </button>
                  )}
                </div>
              </div>

              {!hasFeeAccount ? (
                <p className="text-slate-500">No school fee account has been initialized yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">Expected Fees</span>
                    <strong className="text-base tabular-nums">{formatUGX(Number(portal!.fees.totalBilledUGX || 0))}</strong>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">Paid</span>
                    <strong className="text-base text-emerald-500 tabular-nums">{formatUGX(Number(portal!.fees.totalPaidUGX || 0))}</strong>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">Balance Due</span>
                    <strong className="text-base text-amber-500 tabular-nums">{formatUGX(balanceDue)}</strong>
                  </div>
                </div>
              )}

              {(portal?.receipts?.length || 0) > 0 && (
                <div className="space-y-2 pt-2">
                  <h4 className="font-bold uppercase tracking-wider text-slate-500 text-[11px]">Receipts</h4>
                  {portal!.receipts.map((r) => (
                    <div key={r.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{r.receiptNumber}</span>
                      <span className="font-bold text-emerald-500 tabular-nums">{formatUGX(Number(r.amountUGX || 0))}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
