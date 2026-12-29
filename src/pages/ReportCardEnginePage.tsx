import React, { useState, useEffect, useMemo } from 'react';
import {
  GraduationCap,
  Sparkles,
  Printer,
  Download,
  Lock,
  AlertTriangle,
} from 'lucide-react';
import { downloadAuthenticatedPdf } from '../services/pdfDownloadHelper';
import {
  generateReportCardsForClass,
  getReportCards,
  getSchoolClasses,
  fetchNurseryCompetencies,
  saveNurseryCompetency,
} from '../services/academicsApi';
import { fetchAllStudents } from '../services/studentApi';
import { useAuth } from '../context/AuthContext';
import {
  computeSectorGrade,
  getDefaultClassesForSector,
  getSectorTerminology,
  resolveInstitutionSector,
} from '../services/sectorConfig';
import type { GradingModelType, NurseryCompetencyRecord, ReportCard, SchoolClass, Student } from '../types';

export const ReportCardEnginePage: React.FC = () => {
  const { schoolProfile } = useAuth();
  const sectorInfo = useMemo(() => resolveInstitutionSector(schoolProfile), [schoolProfile]);
  const terms = useMemo(() => getSectorTerminology(schoolProfile), [schoolProfile]);
  const defaultClasses = useMemo(
    () => getDefaultClassesForSector(sectorInfo.sector, sectorInfo.subType, sectorInfo.supportedSectors),
    [sectorInfo]
  );
  const periodOptions = useMemo(
    () => (terms.isHigherEd ? ['Semester 1', 'Semester 2', 'Summer Term'] : ['Term 1', 'Term 2', 'Term 3']),
    [terms.isHigherEd]
  );

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [selectedClass, setSelectedClass] = useState(defaultClasses[0] || 'Senior 1');
  const [selectedTerm, setSelectedTerm] = useState(periodOptions[0]);
  const [selectedYear] = useState(schoolProfile?.academicYear || '2026');

  const [reportCards, setReportCards] = useState<ReportCard[]>([]);
  const [activeCard, setActiveCard] = useState<ReportCard | null>(null);
  const [primaryStudents, setPrimaryStudents] = useState<Student[]>([]);
  const [competencies, setCompetencies] = useState<NurseryCompetencyRecord[]>([]);
  const [compForm, setCompForm] = useState({
    studentId: '',
    languageLiteracy: 'Proficient' as NurseryCompetencyRecord['languageLiteracy'],
    numeracyDiscovery: 'Proficient' as NurseryCompetencyRecord['numeracyDiscovery'],
    pleReadinessStatus: 'On Track' as NonNullable<NurseryCompetencyRecord['pleReadinessStatus']>,
    teacherObservation: '',
  });
  const [savingComp, setSavingComp] = useState(false);

  const classOptions = useMemo(() => {
    const merged = Array.from(new Set([...classes.map((c) => c.className), ...defaultClasses]));
    return merged.length > 0 ? merged : defaultClasses;
  }, [classes, defaultClasses]);

  useEffect(() => {
    if (!periodOptions.includes(selectedTerm)) {
      setSelectedTerm(periodOptions[0]);
    }
  }, [periodOptions]);

  useEffect(() => {
    if (!classOptions.includes(selectedClass) && classOptions.length > 0) {
      setSelectedClass(classOptions[0]);
    }
  }, [classOptions]);

  useEffect(() => {
    loadData();
  }, [selectedClass, selectedTerm]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [cList, rList, compList, stList] = await Promise.all([
        getSchoolClasses(),
        getReportCards(selectedClass, selectedTerm),
        terms.isPrimary ? fetchNurseryCompetencies({ classGrade: selectedClass, term: selectedTerm }).catch(() => []) : Promise.resolve([]),
        terms.isPrimary ? fetchAllStudents('', selectedClass, 'Active').catch(() => []) : Promise.resolve([]),
      ]);
      setClasses(cList);
      setReportCards(rList);
      setActiveCard(rList.length > 0 ? rList[0] : null);
      setCompetencies(compList);
      setPrimaryStudents(stList);
      if (stList.length > 0 && !compForm.studentId) {
        setCompForm((f) => ({ ...f, studentId: stList[0].id }));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveCompetency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compForm.studentId) return;
    setSavingComp(true);
    try {
      const st = primaryStudents.find((s) => s.id === compForm.studentId);
      await saveNurseryCompetency({
        studentId: compForm.studentId,
        studentName: st?.fullName || 'Pupil',
        classGrade: st?.classGrade || selectedClass,
        term: selectedTerm,
        academicYear: selectedYear,
        languageLiteracy: compForm.languageLiteracy,
        numeracyDiscovery: compForm.numeracyDiscovery,
        pleReadinessStatus: compForm.pleReadinessStatus,
        teacherObservation: compForm.teacherObservation.trim() || 'Demonstrates steady developmental progress.',
      });
      setCompForm((f) => ({ ...f, teacherObservation: '' }));
      const updated = await fetchNurseryCompetencies({ classGrade: selectedClass, term: selectedTerm }).catch(() => []);
      setCompetencies(updated);
    } catch (err) {
      console.error(err);
    } finally {
      setSavingComp(false);
    }
  };

  const handleGenerateBatch = async () => {
    setGenerating(true);
    try {
      const generated = await generateReportCardsForClass(selectedClass, selectedTerm, selectedYear);
      setReportCards(generated);
      setActiveCard(generated.length > 0 ? generated[0] : null);
    } catch (err) {
      console.error(err);
    } finally {
      setGenerating(false);
    }
  };

  if (loading && reportCards.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const activeIsNursery =
    !!activeCard &&
    terms.isPrimary &&
    (/baby|middle|top|nursery|kg/i.test(activeCard.classGrade) || sectorInfo.subType === 'NURSERY');
  const activeIsALevel =
    !!activeCard &&
    terms.isSecondary &&
    (/senior\s*[56]|s\.?\s*[56]/i.test(activeCard.classGrade) || sectorInfo.subType === 'A_LEVEL');
  const activeIsOLevel = !!activeCard && terms.isSecondary && !activeIsALevel;
  const activeGradingModel: GradingModelType =
    (schoolProfile?.gradingModel as GradingModelType) ||
    (terms.isPrimary
      ? 'PRIMARY_COMPETENCY_AND_PLE'
      : terms.isHigherEd
      ? 'HIGHER_ED_GPA_5_0'
      : 'UGANDA_UNEB_AND_CBC');

  const getCbcIdentifier = (score: number) => {
    if (score >= 80) return { code: '3', label: 'Outstanding' };
    if (score >= 60) return { code: '2', label: 'Moderate' };
    return { code: '1', label: 'Basic' };
  };

  const getReportHeaderLabel = () => {
    if (activeIsNursery) return 'Early Childhood & Nursery Progress Report';
    if (terms.isPrimary) return 'Primary Competency & PLE Progress Report';
    if (activeIsALevel) return 'Upper Secondary (A-Level UACE) Terminal Report';
    if (activeIsOLevel) return 'Lower Secondary (O-Level NCDC CBC) Report Card';
    if (terms.isHigherEd) return `Higher Education ${terms.periodSingular} Grade Report`;
    return `Official ${terms.reportLabel}`;
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-emerald-600 dark:text-emerald-400" /> {terms.reportLabel} &amp; QR Verifier
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Computes official {terms.periodSingular.toLowerCase()} reports strictly from approved mark sheets &amp; saved assessment marks — zero fabricated scores.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          {activeCard && (
            <button
              onClick={async () => {
                try {
                  await downloadAuthenticatedPdf(
                    `/api/academics/report-cards/${encodeURIComponent(activeCard.id)}/pdf`,
                    `report-card-${activeCard.admissionNumber || activeCard.id}.pdf`
                  );
                } catch (err: any) {
                  console.error('Report card PDF download failed:', err);
                }
              }}
              className="px-3.5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" /> Download PDF
            </button>
          )}

          {reportCards.length > 0 && (
            <button
              onClick={async () => {
                try {
                  await downloadAuthenticatedPdf(
                    '/api/academics/report-cards/bulk-pdf',
                    `bulk-report-cards-${selectedClass.replace(/\s+/g, '_')}.pdf`,
                    {
                      method: 'POST',
                      body: { classGrade: selectedClass, term: selectedTerm },
                    }
                  );
                } catch (err: any) {
                  console.error('Bulk PDF download failed:', err);
                }
              }}
              className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold border border-slate-700 flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" /> Bulk PDF ({reportCards.length})
            </button>
          )}

          {activeCard && !activeCard.isFeeBlocked && (
            <button
              onClick={() => window.print()}
              className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-bold border border-slate-300 dark:border-slate-700 flex items-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" /> Print Active Report
            </button>
          )}

          <button
            onClick={handleGenerateBatch}
            disabled={generating}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/30 flex items-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" /> {generating ? 'Generating...' : 'Batch Generate Reports'}
          </button>
        </div>
      </div>

      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div>
            <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">{terms.cohortSingular}</label>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white"
            >
              {classOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">{terms.periodSingular}</label>
            <select
              value={selectedTerm}
              onChange={(e) => setSelectedTerm(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white"
            >
              {periodOptions.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
        </div>

        <span className="text-xs text-emerald-700 dark:text-emerald-400 font-bold font-mono tabular-nums">
          {reportCards.length} Report Cards Ready for {selectedClass}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
          <h2 className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-2">
            {terms.learnerSingular} Reports List
          </h2>

          <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
            {reportCards.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                Click "Batch Generate Reports" after marks are recorded in Mark Sheets or Gradebook.
              </p>
            ) : (
              reportCards.map((card) => (
                <div
                  key={card.id}
                  onClick={() => setActiveCard(card)}
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                    activeCard?.id === card.id
                      ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500 text-blue-900 dark:text-white'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div>
                    <h4 className="text-xs font-bold">{card.studentName}</h4>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">{card.admissionNumber}</p>
                  </div>

                  <div className="text-right">
                    {card.isFeeBlocked ? (
                      <span className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[9px] font-bold border border-rose-500/20 flex items-center gap-1">
                        <Lock className="w-3 h-3" /> Fee Blocked
                      </span>
                    ) : card.subjectGrades.length === 0 ? (
                      <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-400 text-[10px] font-bold border border-amber-500/20">
                        No Marks
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold font-mono tabular-nums border border-emerald-500/20">
                        Avg: {card.averageScore}%
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-2">
          {activeCard ? (
            activeCard.isFeeBlocked ? (
              <div className="p-8 rounded-3xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800/60 text-center space-y-4">
                <div className="w-16 h-16 mx-auto rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 flex items-center justify-center">
                  <Lock className="w-8 h-8" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">Report Card Blocked by Fee Clearance Policy</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-md mx-auto">
                    {terms.learnerSingular} <strong className="text-slate-900 dark:text-white">{activeCard.studentName}</strong> has an outstanding fee balance of{' '}
                    <strong className="text-rose-600 dark:text-rose-400 font-mono tabular-nums">
                      {schoolProfile?.currency || 'UGX'} {activeCard.outstandingBalanceUGX?.toLocaleString()}
                    </strong>.
                  </p>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                  Per {terms.periodSingular} Policy, {terms.learnerSingular.toLowerCase()} must clear outstanding balance to unlock official performance report.
                </p>
              </div>
            ) : (
              <div className="p-8 rounded-3xl bg-white text-slate-900 space-y-6 shadow-xl border border-slate-200">
                <div className="flex items-center justify-between border-b-2 border-slate-900 pb-4">
                  <div className="flex items-center gap-3">
                    {schoolProfile?.schoolLogo && (
                      <img src={schoolProfile.schoolLogo} alt="Institution Crest" className="w-14 h-14 object-contain rounded-lg" />
                    )}
                    <div>
                      <h2 className="text-xl font-black text-slate-900 uppercase tracking-tight">
                        {schoolProfile?.schoolName || 'SchoolSoul Institution'}
                      </h2>
                      <p className="text-xs text-slate-600 font-medium">
                        {schoolProfile?.physicalAddress || schoolProfile?.country || 'Uganda'} • Tel: {schoolProfile?.telephone || 'N/A'}
                      </p>
                      <p className="text-xs font-bold text-blue-900 uppercase mt-1">
                        {getReportHeaderLabel()}
                      </p>
                    </div>
                  </div>

                  <div className="text-center">
                    <img src={activeCard.qrCodeUrl} alt="QR Verification" className="w-16 h-16 mx-auto border border-slate-300 p-0.5 rounded" />
                    <p className="text-[8px] font-mono text-slate-500 mt-0.5">Scan to Verify</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-100 p-3 rounded-xl text-xs font-medium border border-slate-200">
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block">{terms.learnerSingular} Name</span>
                    <strong className="text-slate-900">{activeCard.studentName}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block">{terms.isHigherEd ? 'Reg No.' : 'Admission No.'}</span>
                    <strong className="text-slate-900 font-mono">{activeCard.admissionNumber}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block">{terms.cohortSingular}</span>
                    <strong className="text-slate-900">{activeCard.classGrade} ({activeCard.stream})</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block">Academic Year / {terms.periodSingular}</span>
                    <strong className="text-slate-900">{activeCard.academicYear} {activeCard.term}</strong>
                  </div>
                </div>

                {activeIsNursery && (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-1.5">
                    <div className="font-bold text-amber-900 uppercase text-[10px] tracking-wider">
                      Early Childhood Developmental Milestones ({activeCard.classGrade})
                    </div>
                    <p className="text-slate-700 text-[11px]">
                      Assessment emphasizes foundational literacy &amp; phonics readiness, numeracy play, motor coordination, and social-emotional growth alongside teacher observations.
                    </p>
                  </div>
                )}

                {activeIsALevel && (
                  <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-[11px] text-indigo-900 font-medium">
                    Upper Secondary (UACE A-Level) Classification: Principal Subjects graded A–O/F (up to 6 points); Subsidiary &amp; General Paper graded D1–F9.
                  </div>
                )}

                {terms.isHigherEd && (
                  <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-[11px] text-slate-700">
                    Active Framework: <strong>{activeGradingModel.replace(/_/g, ' ')}</strong> • Credit Unit Label: <strong>{terms.creditUnitLabel}</strong>. For cumulative CGPA &amp; Degree Audit verification, open <strong>Certificates &amp; Transcripts</strong>.
                  </div>
                )}

                <div>
                  <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider mb-2">
                    {terms.isPrimary ? 'Learning Area Competency & PLE Performance' : `${terms.unitSingular} Performance Summary`}
                  </h3>
                  {activeCard.subjectGrades.length === 0 ? (
                    <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      No recorded exam or mark-sheet scores found for {activeCard.studentName} in {activeCard.term} {activeCard.academicYear}.
                    </div>
                  ) : (
                    <table className="w-full text-left text-xs border border-slate-300">
                      <thead>
                        <tr className="bg-slate-200 text-slate-800 font-bold uppercase text-[10px]">
                          <th className="p-2 border border-slate-300">{terms.isPrimary ? 'Learning Area' : terms.unitSingular}</th>
                          <th className="p-2 border border-slate-300 text-center">{terms.isPrimary ? 'Continuous' : terms.isHigherEd ? 'Coursework' : 'CA Score'}</th>
                          <th className="p-2 border border-slate-300 text-center">{terms.isPrimary ? 'End of Term' : 'Exam'}</th>
                          <th className="p-2 border border-slate-300 text-center">Total (%)</th>
                          {terms.isPrimary && <th className="p-2 border border-slate-300">Competency Descriptor</th>}
                          {activeIsOLevel && <th className="p-2 border border-slate-300 text-center">CBC Id</th>}
                          <th className="p-2 border border-slate-300 text-center">{terms.isPrimary ? 'PLE Grade' : 'Grade'}</th>
                          {terms.isHigherEd && <th className="p-2 border border-slate-300 text-center">GP</th>}
                          <th className="p-2 border border-slate-300">{terms.educatorSingular} Remarks</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeCard.subjectGrades.map((sub, idx) => {
                          const computed = computeSectorGrade(sub.totalScore, 100, activeGradingModel);
                          const cbc = getCbcIdentifier(sub.totalScore);
                          return (
                            <tr key={idx} className="border-b border-slate-200 font-medium">
                              <td className="p-2 border border-slate-300 font-bold text-slate-900">{sub.subjectName}</td>
                              <td className="p-2 border border-slate-300 text-center font-mono tabular-nums">{sub.caScore}</td>
                              <td className="p-2 border border-slate-300 text-center font-mono tabular-nums">{sub.examScore}</td>
                              <td className="p-2 border border-slate-300 text-center font-bold font-mono tabular-nums text-slate-900">{sub.totalScore}%</td>
                              {terms.isPrimary && (
                                <td className="p-2 border border-slate-300 text-slate-700 text-[11px]">{computed.descriptor}</td>
                              )}
                              {activeIsOLevel && (
                                <td className="p-2 border border-slate-300 text-center font-mono text-[11px]">
                                  {cbc.code} ({cbc.label})
                                </td>
                              )}
                              <td className="p-2 border border-slate-300 text-center font-bold text-blue-900">
                                {sub.grade || computed.letterGrade}
                              </td>
                              {terms.isHigherEd && (
                                <td className="p-2 border border-slate-300 text-center font-mono tabular-nums">
                                  {computed.gradePoint.toFixed(1)}
                                </td>
                              )}
                              <td className="p-2 border border-slate-300 text-slate-700 text-[11px]">{sub.teacherComment}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="font-bold text-slate-900 block mb-1">{terms.educatorSingular} Comment</span>
                    <p className="text-slate-700 italic">{activeCard.classTeacherComment}</p>
                  </div>

                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="font-bold text-slate-900 block mb-1">{terms.headNoun} Signature &amp; Stamp</span>
                    <p className="text-slate-700 italic">{activeCard.headTeacherComment}</p>
                    <div className="mt-3 pt-2 border-t border-slate-300 flex items-center justify-between text-[10px] text-slate-500">
                      <span>Status: {activeCard.promotionStatus}</span>
                      <span>Verified Stamp ✓</span>
                    </div>
                  </div>
                </div>

                <div className="pt-2 text-center border-t border-slate-200 text-[9px] text-slate-500 font-mono">
                  Verification Code: {activeCard.verificationHash}
                </div>
              </div>
            )
          ) : (
            <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-slate-500 dark:text-slate-400 text-xs">
              Select a report card from the left panel or generate batch reports from saved marks.
            </div>
          )}
        </div>
      </div>

      {terms.isPrimary && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Nursery Developmental Competencies &amp; PLE Readiness Tracker ({selectedClass})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Record early childhood milestones (phonics, numeracy, motor, social-emotional) and Upper Primary PLE readiness checks.
            </p>
          </div>
          <form onSubmit={handleSaveCompetency} className="grid grid-cols-1 md:grid-cols-5 gap-3 text-xs items-end">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Pupil</label>
              <select
                value={compForm.studentId}
                onChange={(e) => setCompForm({ ...compForm, studentId: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
              >
                {primaryStudents.length === 0 && <option value="">No pupils in {selectedClass}</option>}
                {primaryStudents.map((s) => (
                  <option key={s.id} value={s.id}>{s.fullName}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Literacy &amp; Phonics</label>
              <select
                value={compForm.languageLiteracy}
                onChange={(e) => setCompForm({ ...compForm, languageLiteracy: e.target.value as any })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
              >
                <option value="Emerging">Emerging</option>
                <option value="Developing">Developing</option>
                <option value="Proficient">Proficient</option>
                <option value="Mastered">Mastered</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">PLE Readiness / Numeracy</label>
              <select
                value={compForm.pleReadinessStatus}
                onChange={(e) => setCompForm({ ...compForm, pleReadinessStatus: e.target.value as any })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
              >
                <option value="On Track">On Track</option>
                <option value="PLE Ready">PLE Ready</option>
                <option value="Needs Targeted Support">Needs Targeted Support</option>
                <option value="Not Applicable">Early Years (N/A)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Observation</label>
              <input
                type="text"
                value={compForm.teacherObservation}
                onChange={(e) => setCompForm({ ...compForm, teacherObservation: e.target.value })}
                placeholder="Teacher developmental note..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={savingComp || !compForm.studentId}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold disabled:opacity-50"
            >
              {savingComp ? 'Saving...' : 'Save Competency'}
            </button>
          </form>

          {competencies.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
              {competencies.slice(0, 6).map((c) => (
                <div key={c.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">{c.studentName}</span>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                      {c.languageLiteracy}
                    </span>
                  </div>
                  <div className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                    Numeracy: {c.numeracyDiscovery} &bull; PLE: {c.pleReadinessStatus || 'On Track'}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{c.teacherObservation}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
