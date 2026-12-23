import React, { useState, useEffect, useMemo } from 'react';
import {
  BarChart3,
  Save,
  CheckCircle2,
  AlertTriangle,
  Wifi,
} from 'lucide-react';
import {
  getAssessments,
  getStudentMarks,
  saveStudentMarks,
} from '../services/academicsApi';
import { fetchAllStudents } from '../services/studentApi';
import { useAuth } from '../context/AuthContext';
import {
  computeSectorGrade,
  getSectorTerminology,
  resolveInstitutionSector,
} from '../services/sectorConfig';
import type { Assessment, GradingModelType, Student } from '../types';

export const TeacherGradebookPage: React.FC = () => {
  const { user, schoolProfile } = useAuth();
  const sectorInfo = useMemo(() => resolveInstitutionSector(schoolProfile), [schoolProfile]);
  const terms = useMemo(() => getSectorTerminology(schoolProfile), [schoolProfile]);
  const activeGradingModel: GradingModelType = useMemo(() => {
    if (schoolProfile?.gradingModel) return schoolProfile.gradingModel;
    if (sectorInfo.sector === 'PRIMARY') return 'PRIMARY_COMPETENCY_AND_PLE';
    if (sectorInfo.sector === 'HIGHER_EDUCATION') {
      return sectorInfo.subType === 'TECHNICAL_VOCATIONAL' ? 'TVET_COMPETENCY_BASED' : 'HIGHER_ED_GPA_5_0';
    }
    return 'UGANDA_UNEB_AND_CBC';
  }, [schoolProfile?.gradingModel, sectorInfo]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [selectedAssessmentId, setSelectedAssessmentId] = useState('');
  const [selectedAssessment, setSelectedAssessment] = useState<Assessment | null>(null);

  const [students, setStudents] = useState<Student[]>([]);
  const [markEntries, setMarkEntries] = useState<Record<string, { rawScore: number | null; teacherComments: string }>>({});

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (selectedAssessmentId) {
      const ass = assessments.find((a) => a.id === selectedAssessmentId) || null;
      setSelectedAssessment(ass);
      if (ass) {
        loadMarksForAssessment(ass);
      }
    }
  }, [selectedAssessmentId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const assList = await getAssessments();
      setAssessments(assList);
      if (assList.length > 0) {
        setSelectedAssessmentId(assList[0].id);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const loadMarksForAssessment = async (ass: Assessment) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const stList = await fetchAllStudents('', ass.classGrade, 'Active');
      setStudents(stList);

      const existingMarks = await getStudentMarks(ass.id);
      const initialMap: Record<string, { rawScore: number | null; teacherComments: string }> = {};

      stList.forEach((s) => {
        const found = existingMarks.find((m) => m.studentId === s.studentId || m.studentId === s.id);
        initialMap[s.studentId] = {
          rawScore: found && typeof found.rawScore === 'number' ? found.rawScore : null,
          teacherComments: found ? found.teacherComments || '' : '',
        };
      });

      setMarkEntries(initialMap);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load learner list or marks');
    } finally {
      setLoading(false);
    }
  };

  const handleScoreChange = (studentId: string, rawInput: string) => {
    const max = selectedAssessment ? selectedAssessment.maxScore : 100;
    if (rawInput.trim() === '') {
      setMarkEntries((prev) => ({
        ...prev,
        [studentId]: { ...prev[studentId], rawScore: null },
      }));
      return;
    }
    const parsed = Number(rawInput);
    if (!Number.isFinite(parsed)) return;
    const bounded = Math.min(Math.max(0, parsed), max);
    setMarkEntries((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        rawScore: bounded,
      },
    }));
  };

  const handleCommentChange = (studentId: string, comments: string) => {
    setMarkEntries((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        teacherComments: comments,
      },
    }));
  };

  const handleSaveMarks = async () => {
    if (!selectedAssessment) return;
    setSaving(true);
    setSaveSuccess(false);
    setErrorMsg('');

    try {
      const marksToSave = students
        .filter((s) => {
          const entry = markEntries[s.studentId];
          return entry && entry.rawScore !== null && entry.rawScore !== undefined;
        })
        .map((s) => {
          const entry = markEntries[s.studentId];
          const scoreVal = entry.rawScore as number;
          const computed = computeSectorGrade(scoreVal, selectedAssessment.maxScore, activeGradingModel);

          return {
            assessmentId: selectedAssessment.id,
            studentId: s.studentId,
            studentName: s.fullName,
            subjectId: selectedAssessment.subjectId,
            classGrade: selectedAssessment.classGrade,
            stream: s.stream || 'A',
            rawScore: scoreVal,
            maxScore: selectedAssessment.maxScore,
            weightedScore: Math.round((scoreVal / selectedAssessment.maxScore) * selectedAssessment.weightPercent),
            grade: computed.letterGrade,
            competencyLevel: computed.descriptor,
            teacherComments: entry.teacherComments,
            recordedBy: user?.fullName || terms.educatorSingular,
          };
        });

      await saveStudentMarks(marksToSave);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save marks');
    } finally {
      setSaving(false);
    }
  };

  if (loading && assessments.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-white flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-violet-400" /> {terms.educatorSingular} Digital Mark Entry Gradebook
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Real {terms.learnerSingular.toLowerCase()} roster mark entry preserving null (missing) vs 0 scores using {activeGradingModel.replace(/_/g, ' ')} grading.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start">
          <div className="px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold flex items-center gap-1.5">
            <Wifi className="w-3.5 h-3.5" /> Offline Sync Active
          </div>

          <button
            onClick={handleSaveMarks}
            disabled={saving || students.length === 0}
            className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold shadow-lg shadow-violet-600/30 transition-all flex items-center gap-2 disabled:opacity-50"
          >
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save & Publish Marks'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" /> {errorMsg}
        </div>
      )}

      {saveSuccess && (
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold flex items-center gap-2 animate-fade-in">
          <CheckCircle2 className="w-5 h-5" /> {terms.learnerSingular} assessment marks saved accurately and queued for sync.
        </div>
      )}

      <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 w-full sm:w-auto min-w-0 flex-1">
          <label className="text-xs font-bold text-slate-300 shrink-0">Select Assessment:</label>
          <select
            value={selectedAssessmentId}
            onChange={(e) => setSelectedAssessmentId(e.target.value)}
            className="w-full sm:w-auto min-w-0 max-w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white font-bold"
          >
            {assessments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title} ({a.subjectName} - {a.classGrade})
              </option>
            ))}
          </select>
        </div>

        {selectedAssessment && (
          <div className="flex items-center gap-4 text-xs font-medium text-slate-400">
            <span>Max Score: <strong className="text-white font-mono tabular-nums">{selectedAssessment.maxScore}</strong></span>
            <span>Weight: <strong className="text-violet-400 font-mono tabular-nums">{selectedAssessment.weightPercent}%</strong></span>
          </div>
        )}
      </div>

      <div className="p-4 sm:p-5 rounded-2xl bg-slate-900 border border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <h2 className="text-xs font-bold text-white uppercase tracking-wider">
            {terms.learnerSingular} Marks Entry Sheet ({students.length} Candidates)
          </h2>
          <span className="text-[11px] text-slate-400">
            Leave blank for missing marks • Enter 0 explicitly for zero score
          </span>
        </div>

        {students.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            No enrolled active {terms.learnerPlural.toLowerCase()} found in {selectedAssessment?.classGrade || 'this level'}. Register or assign {terms.learnerPlural.toLowerCase()} first.
          </div>
        ) : (
          <>
            {/* Mobile & portrait tablet card layout (below lg) — zero cramped headers or clipped inputs */}
            <div className="space-y-3 lg:hidden">
              {students.map((student) => {
                const entry = markEntries[student.studentId] || { rawScore: null, teacherComments: '' };
                const max = selectedAssessment ? selectedAssessment.maxScore : 100;
                const hasScore = entry.rawScore !== null && entry.rawScore !== undefined;
                const computed = hasScore
                  ? computeSectorGrade(entry.rawScore as number, max, activeGradingModel)
                  : null;
                const percent = computed ? Math.round(computed.percentage) : null;

                return (
                  <div
                    key={student.id}
                    className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-white truncate">{student.fullName}</div>
                        <div className="text-[11px] text-slate-400 font-mono truncate">
                          {student.admissionNumber} • {student.programmeName || `${student.stream || 'A'} Stream`}
                        </div>
                      </div>
                      {computed ? (
                        <span
                          className={`shrink-0 px-2 py-1 rounded-md text-[10px] font-extrabold border ${
                            computed.passed && (percent ?? 0) >= 75
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                              : computed.passed
                              ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                              : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                          }`}
                        >
                          {computed.letterGrade}
                        </span>
                      ) : (
                        <span className="shrink-0 text-[10px] text-slate-500 font-semibold">Pending</span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 items-end">
                      <label className="block space-y-1">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Score / {max}
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={max}
                          placeholder="—"
                          value={hasScore ? entry.rawScore! : ''}
                          onChange={(e) => handleScoreChange(student.studentId, e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-center font-mono font-bold text-white text-sm focus:border-violet-500"
                        />
                      </label>
                      <div className="min-h-[44px] px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-800 flex flex-col justify-center">
                        <span className="text-[10px] uppercase tracking-wider text-slate-400">Percentage</span>
                        <span className="font-mono tabular-nums font-bold text-sm text-slate-100">
                          {percent !== null ? `${percent}%` : '—'}
                        </span>
                      </div>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        {terms.educatorSingular} Remarks
                      </span>
                      <input
                        type="text"
                        placeholder="Feedback comment..."
                        value={entry.teacherComments}
                        onChange={(e) => handleCommentChange(student.studentId, e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                      />
                    </label>
                  </div>
                );
              })}
            </div>

            {/* Desktop table layout (lg+) */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase text-[10px] tracking-wider">
                    <th className="pb-3 pr-3">{terms.learnerSingular} Name</th>
                    <th className="pb-3 pr-3 whitespace-nowrap">{terms.isHigherEd ? 'Reg / Student No.' : 'Admission No.'}</th>
                    <th className="pb-3 px-2 text-center whitespace-nowrap">Score / {selectedAssessment?.maxScore || 100}</th>
                    <th className="pb-3 px-2 text-center whitespace-nowrap">Percentage</th>
                    <th className="pb-3 px-2 text-center whitespace-nowrap">Calculated Grade</th>
                    <th className="pb-3 pl-2">{terms.educatorSingular} Remarks / Feedback</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-slate-300">
                  {students.map((student) => {
                    const entry = markEntries[student.studentId] || { rawScore: null, teacherComments: '' };
                    const max = selectedAssessment ? selectedAssessment.maxScore : 100;
                    const hasScore = entry.rawScore !== null && entry.rawScore !== undefined;
                    const computed = hasScore
                      ? computeSectorGrade(entry.rawScore as number, max, activeGradingModel)
                      : null;
                    const percent = computed ? Math.round(computed.percentage) : null;

                    return (
                      <tr key={student.id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3.5 pr-3">
                          <div className="font-bold text-white">{student.fullName}</div>
                          <div className="text-[10px] text-slate-400">
                            {student.programmeName || `${student.stream || 'A'} Stream`}
                          </div>
                        </td>
                        <td className="py-3.5 pr-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">{student.admissionNumber}</td>
                        <td className="py-3.5 px-2 text-center">
                          <input
                            type="number"
                            min={0}
                            max={max}
                            placeholder="—"
                            value={hasScore ? entry.rawScore! : ''}
                            onChange={(e) => handleScoreChange(student.studentId, e.target.value)}
                            className="w-20 min-h-[38px] px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-center font-mono font-bold text-white text-xs focus:border-violet-500"
                          />
                        </td>
                        <td className="py-3.5 px-2 text-center font-mono tabular-nums font-bold text-slate-200 whitespace-nowrap">
                          {percent !== null ? `${percent}%` : '—'}
                        </td>
                        <td className="py-3.5 px-2 text-center whitespace-nowrap">
                          {computed ? (
                            <span
                              className={`px-2.5 py-1 rounded-md text-[10px] font-extrabold border ${
                                computed.passed && (percent ?? 0) >= 75
                                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                  : computed.passed
                                  ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                                  : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                              }`}
                            >
                              {computed.letterGrade}
                              {terms.isHigherEd && activeGradingModel.includes('GPA') ? ` (GP ${computed.gradePoint.toFixed(1)})` : ''}
                              {' '}({computed.descriptor})
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-500">Pending</span>
                          )}
                        </td>
                        <td className="py-3.5 pl-2">
                          <input
                            type="text"
                            placeholder="Feedback comment..."
                            value={entry.teacherComments}
                            onChange={(e) => handleCommentChange(student.studentId, e.target.value)}
                            className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
