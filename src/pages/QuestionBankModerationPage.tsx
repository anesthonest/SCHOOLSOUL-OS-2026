import React, { useEffect, useState } from 'react';
import {
  FileCheck,
  ShieldAlert,
  Lock,
  Plus,
  CheckCircle2,
  ClipboardCheck,
  BookMarked,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { v16AcademicApi } from '../services/v16AcademicApi';
import { useAuth } from '../context/AuthContext';

export const QuestionBankModerationPage: React.FC = () => {
  const { user } = useAuth();
  const roleNorm = String(user?.role || '').toLowerCase();
  const isRestrictedLearner = roleNorm === 'student' || roleNorm === 'parent';

  const [activeTab, setActiveTab] = useState<'questions' | 'papers' | 'moderation' | 'integrity'>('questions');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [questions, setQuestions] = useState<any[]>([]);
  const [papers, setPapers] = useState<any[]>([]);
  const [moderations, setModerations] = useState<any[]>([]);
  const [missingMarks, setMissingMarks] = useState<any[]>([]);
  const [integrityData, setIntegrityData] = useState<any>(null);

  const [qForm, setQForm] = useState({
    subjectName: 'Mathematics',
    classGrade: 'S3',
    topicTitle: 'Linear Equations',
    questionType: 'Structured',
    difficulty: 'Medium',
    marks: 10,
    prompt: '',
    markingGuide: '',
  });
  const [paperForm, setPaperForm] = useState({ title: 'End of Term Mathematics Paper', subjectName: 'Mathematics', classGrade: 'S3', targetMarks: 20, approvedOnly: false });
  const [modForm, setModForm] = useState({ title: 'Term 1 Mathematics Assessment', subjectName: 'Mathematics', classGrade: 'S3', candidateCount: 35, meanScore: 68 });
  const [hookText, setHookText] = useState('');
  const [hookResult, setHookResult] = useState<any>(null);

  const loadAll = async () => {
    if (isRestrictedLearner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [qb, ps, mod, intg] = await Promise.all([
        v16AcademicApi.getQuestionBank(),
        v16AcademicApi.getExamPapers(),
        v16AcademicApi.getModeration(),
        v16AcademicApi.getIntegrityOverview(),
      ]);
      setQuestions(qb.questions || []);
      setPapers(ps.papers || []);
      setModerations(mod.moderations || []);
      setMissingMarks(mod.missingMarkFindings || []);
      setIntegrityData(intg);
    } catch (err: any) {
      setError(err.message || 'Failed to load assessment workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  if (isRestrictedLearner) {
    return (
      <div className="max-w-2xl mx-auto p-6 mt-10 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 space-y-2">
        <div className="flex items-center gap-2 font-bold text-lg">
          <Lock className="w-5 h-5" /> Restricted Academic Control Area
        </div>
        <p className="text-sm">
          Question banks, exam paper blueprints, and moderation workflows are strictly restricted to authorized teachers, examiners, and academic administrators.
        </p>
      </div>
    );
  }

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await v16AcademicApi.createQuestion(qForm);
      setQForm((prev) => ({ ...prev, prompt: '', markingGuide: '' }));
      setNotice('Question item added to bank.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleApproveQuestion = async (id: string) => {
    setError(null);
    try {
      await v16AcademicApi.approveQuestion(id, 'Approved', false);
      setNotice('Question approved for exam paper generation.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleGeneratePaper = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await v16AcademicApi.generateExamPaper(paperForm);
      setNotice('Exam paper generated from question bank blueprint.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateModeration = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await v16AcademicApi.submitModerationBatch(modForm);
      setNotice('Result batch submitted for independent moderation.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleTransitionMod = async (id: string, action: 'MODERATE' | 'PUBLISH') => {
    setError(null);
    try {
      await v16AcademicApi.transitionModeration(id, action, `Action ${action} performed via Assessment Governance Console`);
      setNotice(`Moderation batch ${action === 'MODERATE' ? 'moderated' : 'published'} cleanly.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRunHook = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await v16AcademicApi.runPlagiarismHook({ referenceText: hookText });
      setHookResult(res);
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6 p-4 md:p-6 max-w-7xl mx-auto">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Question Bank, Exam Governance & Academic Integrity
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Central question bank, blueprint exam generation, missing-marks verification, separation-of-duties moderation, and originality governance.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-900 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-900 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'questions', label: 'Question Bank', icon: BookMarked },
          { id: 'papers', label: 'Blueprint Paper Generator', icon: FileCheck },
          { id: 'moderation', label: 'Moderation & Missing Marks', icon: ClipboardCheck },
          { id: 'integrity', label: 'Academic Integrity & Citations', icon: ShieldAlert },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as any)}
              className={`flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg transition ${
                activeTab === t.id
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 text-slate-500 text-sm gap-2">
          <RefreshCw className="w-4 h-4 animate-spin" /> Loading question bank & moderation controls...
        </div>
      ) : (
        <>
          {activeTab === 'questions' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-3">
                {questions.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm text-slate-500">
                    No question bank items created yet. Author approved items on the right.
                  </div>
                ) : (
                  questions.map((q) => (
                    <div key={q.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                          {q.subjectName} · {q.classGrade} · {q.difficulty} · {q.marks} marks
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {q.status} · Used {q.usageCount}x
                          </span>
                          {q.status === 'Draft' && (
                            <button
                              onClick={() => handleApproveQuestion(q.id)}
                              className="text-xs px-2.5 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                            >
                              Approve
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-sm text-slate-900 dark:text-slate-100">{q.prompt}</p>
                      <div className="text-xs text-slate-500">Topic: {q.topicTitle} · Author: {q.authorName}</div>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleCreateQuestion} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 h-fit">
                <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Plus className="w-4 h-4" /> Author Question Item
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    placeholder="Subject"
                    value={qForm.subjectName}
                    onChange={(e) => setQForm({ ...qForm, subjectName: e.target.value })}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                  <input
                    required
                    placeholder="Class/Level"
                    value={qForm.classGrade}
                    onChange={(e) => setQForm({ ...qForm, classGrade: e.target.value })}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={qForm.questionType}
                    onChange={(e) => setQForm({ ...qForm, questionType: e.target.value })}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    <option>Structured</option>
                    <option>MCQ</option>
                    <option>Essay</option>
                    <option>Practical</option>
                  </select>
                  <select
                    value={qForm.difficulty}
                    onChange={(e) => setQForm({ ...qForm, difficulty: e.target.value })}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    <option>Easy</option>
                    <option>Medium</option>
                    <option>Hard</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={qForm.marks}
                    onChange={(e) => setQForm({ ...qForm, marks: Number(e.target.value) })}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <textarea
                  required
                  rows={3}
                  placeholder="Question prompt..."
                  value={qForm.prompt}
                  onChange={(e) => setQForm({ ...qForm, prompt: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
                <input
                  placeholder="Marking guide / expected steps"
                  value={qForm.markingGuide}
                  onChange={(e) => setQForm({ ...qForm, markingGuide: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
                <button type="submit" className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 text-white py-2 text-sm font-semibold">
                  Save to Question Bank
                </button>
              </form>
            </div>
          )}

          {activeTab === 'papers' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-3">
                {papers.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm text-slate-500">
                    No exam papers assembled yet. Use the blueprint generator to compose balanced papers.
                  </div>
                ) : (
                  papers.map((p) => (
                    <div key={p.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                      <div className="flex justify-between items-center">
                        <div className="font-semibold text-slate-900 dark:text-white">{p.title}</div>
                        <span className="text-xs font-semibold px-2.5 py-1 rounded bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 tabular-nums">
                          {p.questionCount} questions · {p.totalMarks} marks
                        </span>
                      </div>
                      <div className="text-xs text-slate-500">
                        {p.subjectName} · {p.classGrade} · Generated by {p.generatedByName}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleGeneratePaper} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 h-fit">
                <h3 className="font-semibold text-slate-900 dark:text-white">Generate Exam Blueprint</h3>
                <input
                  required
                  value={paperForm.title}
                  onChange={(e) => setPaperForm({ ...paperForm, title: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    value={paperForm.subjectName}
                    onChange={(e) => setPaperForm({ ...paperForm, subjectName: e.target.value })}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                  <input
                    type="number"
                    min={10}
                    value={paperForm.targetMarks}
                    onChange={(e) => setPaperForm({ ...paperForm, targetMarks: Number(e.target.value) })}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={paperForm.approvedOnly}
                    onChange={(e) => setPaperForm({ ...paperForm, approvedOnly: e.target.checked })}
                  />
                  Require approved-only bank items
                </label>
                <button type="submit" className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 text-white py-2 text-sm font-semibold">
                  Generate Blueprint Paper
                </button>
              </form>
            </div>
          )}

          {activeTab === 'moderation' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-4">
                {missingMarks.length > 0 && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-2">
                    <div className="font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-2 text-sm">
                      <AlertTriangle className="w-4 h-4" /> Missing Marks Detected Across Active Mark Sheets
                    </div>
                    {missingMarks.map((mm) => (
                      <div key={mm.markSheetId} className="text-xs text-amber-800 dark:text-amber-300">
                        {mm.className} ({mm.subjectName} · {mm.term}): {mm.missingCount} learners unrecorded
                      </div>
                    ))}
                  </div>
                )}

                {moderations.map((m) => (
                  <div key={m.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{m.title}</div>
                        <div className="text-xs text-slate-500">
                          {m.subjectName} · {m.classGrade} · Marker: {m.markerName}
                          {m.moderatorName ? ` · Moderator: ${m.moderatorName}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                          {m.status}
                        </span>
                        {m.status === 'Submitted For Moderation' && (
                          <button
                            onClick={() => handleTransitionMod(m.id, 'MODERATE')}
                            className="text-xs px-2.5 py-1 rounded bg-amber-600 text-white hover:bg-amber-700"
                          >
                            Moderate
                          </button>
                        )}
                        {m.status === 'Moderated' && (
                          <button
                            onClick={() => handleTransitionMod(m.id, 'PUBLISH')}
                            className="text-xs px-2.5 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                          >
                            Publish
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="text-xs text-slate-500">
                      Strict Separation of Duties: Marker cannot moderate or self-publish.
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleCreateModeration} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 h-fit">
                <h3 className="font-semibold text-slate-900 dark:text-white">Submit Batch for Moderation</h3>
                <input
                  required
                  value={modForm.title}
                  onChange={(e) => setModForm({ ...modForm, title: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    value={modForm.subjectName}
                    onChange={(e) => setModForm({ ...modForm, subjectName: e.target.value })}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                  <input
                    required
                    value={modForm.classGrade}
                    onChange={(e) => setModForm({ ...modForm, classGrade: e.target.value })}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <button type="submit" className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 text-white py-2 text-sm font-semibold">
                  Submit for Review
                </button>
              </form>
            </div>
          )}

          {activeTab === 'integrity' && integrityData && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                <h3 className="font-semibold text-slate-900 dark:text-white">Originality Hook & Citation Standards</h3>
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs space-y-1">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    External Similarity Provider Status: {integrityData.plagiarismProviderStatus?.status}
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">
                    {integrityData.plagiarismProviderStatus?.note}
                  </p>
                </div>

                <form onSubmit={handleRunHook} className="space-y-2">
                  <textarea
                    rows={3}
                    placeholder="Paste submission excerpt to query external similarity connector..."
                    value={hookText}
                    onChange={(e) => setHookText(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                  <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold">
                    Check Originality Hook
                  </button>
                </form>
                {hookResult && (
                  <div className="text-xs rounded-lg border border-blue-200 dark:border-blue-900 p-3 bg-blue-50/50 dark:bg-blue-950/30">
                    Status: <strong>{hookResult.status}</strong> · Similarity Score: {hookResult.similarityScore ?? 'Not Applicable (No External Engine)'} · Human Review Mandatory
                  </div>
                )}

                <div className="space-y-2 pt-2">
                  <div className="text-xs font-semibold text-slate-500">Institutional Citation Guides</div>
                  {(integrityData.citationStandards || []).map((cs: any) => (
                    <div key={cs.style} className="text-xs border-l-2 border-blue-600 pl-2.5 text-slate-700 dark:text-slate-300">
                      <strong>{cs.style}:</strong> {cs.summary}
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                <h3 className="font-semibold text-slate-900 dark:text-white">Misconduct Cases & Declarations</h3>
                <div className="text-xs text-slate-500">
                  Signed student originality declarations: {(integrityData.declarations || []).length}
                </div>
                {(integrityData.cases || []).length === 0 ? (
                  <p className="text-sm text-slate-500">No active academic misconduct or appeal cases.</p>
                ) : (
                  (integrityData.cases || []).map((c: any) => (
                    <div key={c.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-sm">
                      <div className="font-semibold text-slate-900 dark:text-white">{c.studentName} — {c.allegationType}</div>
                      <div className="text-xs text-slate-500">{c.assessmentOrAssignmentTitle} · Status: {c.status}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
