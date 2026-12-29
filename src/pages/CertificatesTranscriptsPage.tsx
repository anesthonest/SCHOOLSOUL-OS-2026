import React, { useState, useEffect, useMemo } from 'react';
import {
  Award,
  Plus,
  Printer,
  CheckCircle2,
  XCircle,
  GraduationCap,
  FileText,
  ShieldCheck,
  Download,
} from 'lucide-react';
import {
  generateAcademicCertificate,
  getAcademicCertificates,
} from '../services/academicsApi';
import { fetchAllStudents } from '../services/studentApi';
import {
  fetchOfficialTranscript,
  fetchGraduationEligibility,
  fetchAcademicStandingRoster,
  fetchUnifiedDocuments,
  issueUnifiedDocument,
} from '../services/higherEdApi';
import { downloadAuthenticatedPdf } from '../services/pdfDownloadHelper';
import { HigherEdTvetPanel } from '../components/operations/SectorOperationsPanels';
import { useAuth } from '../context/AuthContext';
import {
  getDefaultClassesForSector,
  getSectorTerminology,
  resolveInstitutionSector,
} from '../services/sectorConfig';
import type { AcademicCertificate, Student } from '../types';

export const CertificatesTranscriptsPage: React.FC = () => {
  const { user, activeRole, schoolProfile } = useAuth();
  const sectorInfo = useMemo(() => resolveInstitutionSector(schoolProfile), [schoolProfile]);
  const terms = useMemo(() => getSectorTerminology(schoolProfile), [schoolProfile]);
  const isStudentOrParent =
    activeRole === 'Student' ||
    activeRole === 'Parent' ||
    user?.role === 'Student' ||
    user?.role === 'Parent';
  const defaultClasses = useMemo(
    () => getDefaultClassesForSector(sectorInfo.sector, sectorInfo.subType, sectorInfo.supportedSectors),
    [sectorInfo]
  );

  const institutionName = schoolProfile?.schoolName || 'SchoolSoul Institution';

  const [activeTab, setActiveTab] = useState<'credentials' | 'transcripts'>(
    terms.isHigherEd && isStudentOrParent ? 'transcripts' : 'credentials'
  );
  const [loading, setLoading] = useState(true);
  const [certificates, setCertificates] = useState<AcademicCertificate[]>([]);
  const [activeCert, setActiveCert] = useState<AcademicCertificate | null>(null);

  // Higher Ed Transcripts & Graduation Audit
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [transcriptData, setTranscriptData] = useState<any | null>(null);
  const [graduationCandidates, setGraduationCandidates] = useState<any[]>([]);
  const [standingRoster, setStandingRoster] = useState<{
    summary: { totalEvaluated: number; probationCount: number; retakePendingCount: number; goodStandingCount: number };
    probation: any[];
    retakePending: any[];
  } | null>(null);
  const [unifiedDocs, setUnifiedDocs] = useState<any[]>([]);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [certType, setCertType] = useState<
    'Academic Transcript' | 'School Leaving Certificate' | 'Certificate of Excellence' | 'Competency Certificate'
  >('Academic Transcript');
  const [studentName, setStudentName] = useState('');
  const [admissionNumber, setAdmissionNumber] = useState('');
  const [classGrade, setClassGrade] = useState(defaultClasses[defaultClasses.length - 1] || 'Senior 4');
  const [academicYear, setAcademicYear] = useState(schoolProfile?.academicYear || '2026');
  const [summaryTitle, setSummaryTitle] = useState(
    terms.isPrimary
      ? 'Primary Leaving & Competency Testimonial'
      : terms.isHigherEd
      ? 'Official Academic Transcript & Degree Credential'
      : 'Completion of Secondary Education'
  );
  const [detailsText, setDetailsText] = useState('');

  useEffect(() => {
    loadData();
  }, [terms.isHigherEd]);

  const flashNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [list, stList] = await Promise.all([
        getAcademicCertificates(),
        fetchAllStudents('', 'All', 'Active').catch(() => [] as Student[]),
      ]);
      setCertificates(list);
      setStudents(stList);
      if (list.length > 0) setActiveCert(list[0]);

      const selfMatch =
        stList.find(
          (s) =>
            s.id === (user as any)?.matchedStudentId ||
            (s as any).userId === user?.id ||
            (Boolean((user as any)?.studentIdOrLin) &&
              (s.admissionNumber === (user as any)?.studentIdOrLin || s.studentId === (user as any)?.studentIdOrLin)) ||
            (Boolean(user?.fullName) && s.fullName?.toLowerCase() === user.fullName.toLowerCase())
        ) || stList[0];

      if (selfMatch && !studentName) {
        setStudentName(selfMatch.fullName);
        setAdmissionNumber(selfMatch.admissionNumber);
        setClassGrade(selfMatch.classGrade);
        setSelectedStudentId(selfMatch.id);
        setDetailsText(
          `This is to certify that ${selfMatch.fullName} has fulfilled academic and conduct requirements at ${institutionName}.`
        );
      }

      if (terms.isHigherEd) {
        const [grads, uDocs, standing] = await Promise.all([
          isStudentOrParent ? Promise.resolve([]) : fetchGraduationEligibility().catch(() => []),
          fetchUnifiedDocuments().catch(() => []),
          isStudentOrParent ? Promise.resolve(null) : fetchAcademicStandingRoster().catch(() => null),
        ]);
        setGraduationCandidates(grads);
        setUnifiedDocs(uDocs);
        setStandingRoster(standing);
        if (selfMatch) {
          const tData = await fetchOfficialTranscript(selfMatch.id).catch(() => null);
          setTranscriptData(tData);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleLoadStudentTranscript = async (stId: string) => {
    setSelectedStudentId(stId);
    if (!stId) return;
    try {
      const data = await fetchOfficialTranscript(stId);
      setTranscriptData(data);
    } catch (err: any) {
      flashNotice('error', err.message || 'Unable to load transcript');
    }
  };

  const handleIssueUnifiedHigherEdDoc = async (studentId: string, docType: string) => {
    try {
      await issueUnifiedDocument({
        studentId,
        documentType: docType,
        summaryTitle: `${docType} — ${institutionName}`,
      });
      flashNotice('success', `Issued ${docType} with verified digital hash.`);
      const uDocs = await fetchUnifiedDocuments().catch(() => []);
      setUnifiedDocs(uDocs);
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to issue credential document');
    }
  };

  const handleGenerateCert = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const cert = await generateAcademicCertificate({
        certificateType: certType,
        studentId: `st-${Date.now()}`,
        studentName: studentName || 'Graduating Candidate',
        admissionNumber: admissionNumber || 'ADM-2026-001',
        classGrade,
        academicYear,
        issuedBy: `${terms.headNoun} - ${institutionName}`,
        summaryTitle,
        detailsText:
          detailsText ||
          `This is to certify that ${studentName} has satisfied the prescribed curriculum and institutional standards at ${institutionName}.`,
      });

      setIsModalOpen(false);
      await loadData();
      setActiveCert(cert);
      flashNotice('success', 'Official verified certificate generated.');
    } catch (err) {
      console.error(err);
    }
  };

  if (loading && certificates.length === 0) {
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
            <Award className="w-5 h-5 text-amber-500 dark:text-amber-400" />
            {terms.isHigherEd
              ? 'Official Academic Transcripts, Degree Audit & Graduation Credentials'
              : 'Academic Transcripts & Verified Certificates'}
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            {terms.isHigherEd
              ? 'Generate GPA/CGPA transcripts, audit graduation credit eligibility, and issue verified university/TVET credentials.'
              : 'Generate official Academic Transcripts, Leaving Testimonials, and Merit Certificates with QR verification codes.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          {activeTab === 'transcripts' && selectedStudentId && transcriptData && (
            <button
              onClick={async () => {
                try {
                  await downloadAuthenticatedPdf(
                    `/api/higher-ed/transcript/${encodeURIComponent(selectedStudentId)}/pdf`,
                    `transcript-${selectedStudentId}.pdf`
                  );
                  flashNotice('success', 'Official transcript PDF downloaded.');
                } catch (err: any) {
                  flashNotice('error', err?.message || 'Unable to download transcript PDF.');
                }
              }}
              className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md flex items-center gap-2"
            >
              <Download className="w-4 h-4" /> Download PDF
            </button>
          )}

          {(activeCert || (activeTab === 'transcripts' && transcriptData)) && (
            <button
              onClick={() => window.print()}
              className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-bold border border-slate-200 dark:border-slate-700 flex items-center gap-2"
            >
              <Printer className="w-4 h-4" /> Print Document
            </button>
          )}

          {!isStudentOrParent && (
            <button
              onClick={() => setIsModalOpen(true)}
              className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold shadow-lg shadow-amber-600/30 transition-all flex items-center gap-2"
            >
              <Plus className="w-4 h-4" /> Issue Certificate
            </button>
          )}
        </div>
      </div>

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

      {terms.isHigherEd && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3 text-xs">
          <button
            onClick={() => setActiveTab('credentials')}
            className={`px-4 py-2 rounded-xl font-bold flex items-center gap-2 ${
              activeTab === 'credentials'
                ? 'bg-amber-600 text-white shadow-md'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
            }`}
          >
            <Award className="w-4 h-4" /> Certificates & Credentials ({certificates.length + unifiedDocs.length})
          </button>
          <button
            onClick={() => setActiveTab('transcripts')}
            className={`px-4 py-2 rounded-xl font-bold flex items-center gap-2 ${
              activeTab === 'transcripts'
                ? 'bg-amber-600 text-white shadow-md'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
            }`}
          >
            <GraduationCap className="w-4 h-4" /> Verified Transcripts & Graduation Audit ({graduationCandidates.length})
          </button>
        </div>
      )}

      {activeTab === 'transcripts' && terms.isHigherEd ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Graduation Eligibility Audit */}
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <h2 className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />{' '}
                {isStudentOrParent ? `${terms.learnerSingular} Degree Audit` : 'Graduation Audit Roster'}
              </h2>
              <select
                value={selectedStudentId}
                disabled={isStudentOrParent && students.length <= 1}
                onChange={(e) => handleLoadStudentTranscript(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white font-semibold disabled:opacity-75"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.admissionNumber})
                  </option>
                ))}
              </select>

              <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                {graduationCandidates.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                    {isStudentOrParent
                      ? 'Select your academic record above to inspect CGPA, earned credits, and degree progress.'
                      : 'No graduation candidates computed yet.'}
                  </p>
                ) : (
                  graduationCandidates.map((cand: any) => {
                    const isEligible = cand.eligibleForGraduation ?? cand.graduationEligible ?? false;
                    const earned = cand.earnedCredits ?? cand.creditsEarned ?? 0;
                    const required = cand.requiredCredits ?? cand.creditsRequired ?? 120;
                    const unitLabel = cand.creditUnitLabel || terms.creditUnitLabel;
                    return (
                      <div
                        key={cand.studentId}
                        onClick={() => handleLoadStudentTranscript(cand.studentId)}
                        className={`p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border cursor-pointer space-y-1 text-xs transition-colors ${
                          selectedStudentId === cand.studentId
                            ? 'border-amber-500'
                            : 'border-slate-200 dark:border-slate-800 hover:border-amber-500/60'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900 dark:text-white">{cand.studentName}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              isEligible
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {isEligible ? 'Eligible' : 'In Progress'}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400 text-[11px]">
                          {cand.programmeName || 'Programme'} • {earned}/{required} {unitLabel} • CGPA:{' '}
                          <strong className="text-slate-900 dark:text-white tabular-nums">{Number(cand.cgpa || 0).toFixed(2)}</strong>
                        </p>
                      </div>
                    );
                  })
                )}
              </div>

              {!isStudentOrParent && standingRoster && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Retakes &amp; Academic Probation Watchlist
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                      <div className="font-extrabold tabular-nums">{standingRoster.summary.goodStandingCount}</div>
                      <div className="text-[10px]">Good Standing</div>
                    </div>
                    <div className="p-2 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300">
                      <div className="font-extrabold tabular-nums">{standingRoster.summary.retakePendingCount}</div>
                      <div className="text-[10px]">Retake Due</div>
                    </div>
                    <div className="p-2 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-300">
                      <div className="font-extrabold tabular-nums">{standingRoster.summary.probationCount}</div>
                      <div className="text-[10px]">Probation</div>
                    </div>
                  </div>
                  {(standingRoster.probation.length > 0 || standingRoster.retakePending.length > 0) && (
                    <div className="space-y-1 max-h-32 overflow-y-auto">
                      {[...standingRoster.probation, ...standingRoster.retakePending].slice(0, 6).map((item: any, idx: number) => (
                        <button
                          type="button"
                          key={`${item.studentId}-${idx}`}
                          onClick={() => handleLoadStudentTranscript(item.studentId)}
                          className="w-full text-left p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-amber-500 flex items-center justify-between gap-2"
                        >
                          <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">{item.studentName}</span>
                          <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 shrink-0">
                            {item.academicStanding || `${item.retakeCount || 1} Retake`}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Verified Official Transcript Sheet */}
            <div className="lg:col-span-2">
              {(() => {
                const activeAudit = transcriptData?.audit || transcriptData?.transcript || null;
                const transcriptCourses: any[] = transcriptData?.courses || transcriptData?.transcript?.courses || [];
                const verifyCode = transcriptData?.verificationCode || transcriptData?.transcript?.verificationCode || '';
                if (!activeAudit) {
                  return (
                    <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-slate-500 dark:text-slate-400 text-xs">
                      Select a {terms.learnerSingular.toLowerCase()} to inspect their verified academic transcript and graduation eligibility.
                    </div>
                  );
                }
                const earnedCredits = activeAudit.earnedCredits ?? activeAudit.creditsEarned ?? 0;
                const requiredCredits = activeAudit.requiredCredits ?? activeAudit.creditsRequired ?? 120;
                const unitLabel = activeAudit.creditUnitLabel || terms.creditUnitLabel;
                const isEligible = activeAudit.eligibleForGraduation ?? activeAudit.graduationEligible ?? false;
                return (
                  <div className="p-8 rounded-3xl bg-white text-slate-900 space-y-5 shadow-2xl border border-slate-200">
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
                      <div>
                        <h2 className="text-xl font-black uppercase tracking-tight">{institutionName}</h2>
                        <p className="text-xs text-slate-600">Office of the Academic Registrar • Official Academic Transcript</p>
                        <p className="text-xs font-bold text-blue-900 mt-1">
                          Programme: {activeAudit.programmeName || 'Academic Programme'}
                        </p>
                      </div>
                      <div className="text-right text-xs">
                        <span className="text-[10px] text-slate-500 uppercase block">Cumulative GPA</span>
                        <strong className="text-2xl font-black text-blue-900 tabular-nums">
                          {Number(activeAudit.cgpa || 0).toFixed(2)}
                        </strong>
                        <p className="text-[10px] text-slate-500 font-mono tabular-nums">
                          {earnedCredits} / {requiredCredits} {unitLabel}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-100 p-3 rounded-xl text-xs">
                      <div>
                        <span className="text-[10px] text-slate-500 uppercase block">{terms.learnerSingular} Name</span>
                        <strong>{activeAudit.studentName}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 uppercase block">Reg / Student No.</span>
                        <strong className="font-mono">{activeAudit.registrationNumber}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 uppercase block">Academic Standing</span>
                        <strong>{activeAudit.academicStanding || 'Good Standing'}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 uppercase block">Graduation Audit</span>
                        <strong className={isEligible ? 'text-emerald-700' : 'text-amber-700'}>
                          {isEligible ? 'Cleared / Eligible' : 'In Progress'}
                        </strong>
                      </div>
                    </div>

                    <table className="w-full text-left text-xs border border-slate-300">
                      <thead>
                        <tr className="bg-slate-200 text-slate-800 uppercase text-[10px] font-bold">
                          <th className="p-2 border border-slate-300">Code</th>
                          <th className="p-2 border border-slate-300">Course Unit Title</th>
                          <th className="p-2 border border-slate-300 text-center">{unitLabel}</th>
                          <th className="p-2 border border-slate-300 text-center">Score</th>
                          <th className="p-2 border border-slate-300 text-center">Grade</th>
                          <th className="p-2 border border-slate-300 text-center">GP</th>
                        </tr>
                      </thead>
                      <tbody>
                        {transcriptCourses.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-4 text-center text-slate-500">
                              No graded course registrations found yet for this {terms.learnerSingular.toLowerCase()}.
                            </td>
                          </tr>
                        ) : (
                          transcriptCourses.map((c: any, idx: number) => (
                            <tr key={idx} className="border-b border-slate-200">
                              <td className="p-2 border border-slate-300 font-mono font-bold">{c.courseCode}</td>
                              <td className="p-2 border border-slate-300 font-semibold">{c.courseTitle}</td>
                              <td className="p-2 border border-slate-300 text-center tabular-nums">{c.creditUnits}</td>
                              <td className="p-2 border border-slate-300 text-center tabular-nums">{c.score ?? '—'}</td>
                              <td className="p-2 border border-slate-300 text-center font-bold text-blue-900">{c.letterGrade || '—'}</td>
                              <td className="p-2 border border-slate-300 text-center tabular-nums">
                                {c.gradePoint !== undefined ? Number(c.gradePoint).toFixed(1) : '—'}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>

                    {Array.isArray(activeAudit.semesterBreakdown) && activeAudit.semesterBreakdown.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                        {activeAudit.semesterBreakdown.map((sb: any) => (
                          <div key={sb.semesterLabel} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px]">
                            <div className="font-bold text-slate-800">{sb.semesterLabel}</div>
                            <div className="text-slate-600 tabular-nums">
                              GPA: <strong>{Number(sb.gpa || 0).toFixed(2)}</strong> · {sb.creditsGraded} {unitLabel}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 text-xs">
                      <span className="font-mono text-[10px] text-slate-500">
                        Verification Hash: {verifyCode}
                      </span>
                      {!isStudentOrParent && (
                        <button
                          onClick={() => handleIssueUnifiedHigherEdDoc(selectedStudentId, 'Official Transcript')}
                          className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-bold flex items-center gap-1.5"
                        >
                          <FileText className="w-3.5 h-3.5" /> Issue Signed Official Transcript
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      ) : (
        /* Main Grid: List + Certificate Preview */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left List */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
            <h2 className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-2">
              Issued Credentials ({certificates.length})
            </h2>

            <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
              {certificates.map((cert) => (
                <div
                  key={cert.id}
                  onClick={() => setActiveCert(cert)}
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                    activeCert?.id === cert.id
                      ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 text-amber-950 dark:text-white'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div>
                    <h4 className="text-xs font-bold">{cert.studentName}</h4>
                    <p className="text-[10px] text-amber-700 dark:text-amber-400 font-semibold mt-0.5">{cert.certificateType}</p>
                  </div>
                  <span className="text-[9px] font-mono text-slate-500">{cert.issueDate}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Right Preview */}
          <div className="lg:col-span-2">
            {activeCert ? (
              <div className="p-10 rounded-3xl bg-amber-50/95 text-slate-900 space-y-8 shadow-2xl border-4 border-amber-600/40 relative">
                {/* Header Banner */}
                <div className="text-center space-y-1 border-b-2 border-amber-900/30 pb-6">
                  <h1 className="text-2xl font-black text-amber-950 tracking-wide uppercase font-serif">
                    {institutionName}
                  </h1>
                  <p className="text-xs font-semibold text-slate-700">
                    {schoolProfile?.country || 'Republic of Uganda'} •{' '}
                    {terms.isHigherEd
                      ? 'Higher Education & Tertiary Accredited Institution'
                      : 'Ministry of Education & Sports Registered'}
                  </p>
                  <div className="pt-2">
                    <span className="px-4 py-1.5 rounded-full bg-amber-900 text-amber-100 font-serif text-sm font-bold tracking-wider uppercase shadow-md">
                      {activeCert.certificateType}
                    </span>
                  </div>
                </div>

                {/* Body */}
                <div className="text-center space-y-4 font-serif">
                  <p className="text-sm text-slate-700 italic">This is to officially certify that</p>
                  <h2 className="text-2xl font-extrabold text-amber-950 underline decoration-amber-600 decoration-2 underline-offset-8">
                    {activeCert.studentName}
                  </h2>
                  <p className="text-xs font-mono text-slate-600">
                    {terms.isHigherEd ? 'Registration Number' : 'Admission Number'}: {activeCert.admissionNumber}
                  </p>

                  <p className="text-xs text-slate-800 leading-relaxed max-w-lg mx-auto pt-2">
                    {activeCert.detailsText}
                  </p>
                </div>

                {/* Signatures & QR */}
                <div className="pt-6 border-t-2 border-amber-900/30 flex items-center justify-between text-xs font-serif">
                  <div className="text-left space-y-1">
                    <p className="font-bold text-amber-950">Issued By: {activeCert.issuedBy}</p>
                    <p className="text-[10px] text-slate-600">Date of Issue: {activeCert.issueDate}</p>
                  </div>

                  <div className="text-center">
                    <img src={activeCert.qrCodeUrl} alt="QR Verification" className="w-16 h-16 mx-auto border border-amber-800/40 p-0.5 rounded bg-white" />
                    <p className="text-[8px] font-mono text-slate-600 mt-1">Official Digital Hash Verification</p>
                  </div>
                </div>

                <div className="text-center text-[8px] font-mono text-slate-500 pt-2 border-t border-amber-900/20">
                  Verification Key: {activeCert.verificationHash}
                </div>
              </div>
            ) : (
              <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-slate-500 dark:text-slate-400">
                Select a certificate from the left list to view preview.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Issue Certificate */}
      {terms.isHigherEd && !isStudentOrParent && <HigherEdTvetPanel students={students} />}

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Plus className="w-5 h-5 text-amber-500 dark:text-amber-400" /> Issue Official Document
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-1"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGenerateCert} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Document Type</label>
                <select
                  value={certType}
                  onChange={(e) => setCertType(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="Academic Transcript">
                    {terms.isHigherEd ? 'University / College Academic Transcript' : 'Academic Transcript'}
                  </option>
                  <option value="School Leaving Certificate">
                    {terms.isHigherEd
                      ? 'Graduation / Completion Testimonial'
                      : terms.isPrimary
                      ? 'Primary Leaving Testimonial'
                      : 'School Leaving Certificate'}
                  </option>
                  <option value="Certificate of Excellence">Certificate of Excellence</option>
                  <option value="Competency Certificate">
                    {terms.isHigherEd ? 'TVET Trade Competency Certificate' : 'Competency Certificate'}
                  </option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">{terms.learnerSingular} Full Name</label>
                <input
                  type="text"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {terms.isHigherEd ? 'Registration Number' : 'Admission Number'}
                </label>
                <input
                  type="text"
                  required
                  value={admissionNumber}
                  onChange={(e) => setAdmissionNumber(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Certificate Text Details</label>
                <textarea
                  rows={3}
                  required
                  value={detailsText}
                  onChange={(e) => setDetailsText(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-sans"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold shadow-md shadow-amber-600/30 flex items-center gap-2"
                >
                  Issue & Sign Certificate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
