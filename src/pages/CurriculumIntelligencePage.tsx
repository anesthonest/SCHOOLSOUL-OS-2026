import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  GitCompare,
  Layers,
  Plus,
  Sparkles,
  Calendar,
  TrendingUp,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { v16AcademicApi } from '../services/v16AcademicApi';
import { useAuth } from '../context/AuthContext';
import { resolveInstitutionSector } from '../services/sectorConfig';

export const CurriculumIntelligencePage: React.FC = () => {
  const { user, schoolProfile } = useAuth();
  const sectorInfo = resolveInstitutionSector(schoolProfile);
  const [sectorFilter, setSectorFilter] = useState<string>(sectorInfo.sector || 'SECONDARY');
  const [activeTab, setActiveTab] = useState<'frameworks' | 'syllabus' | 'delivery' | 'study-packs'>('frameworks');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [frameworks, setFrameworks] = useState<any[]>([]);
  const [topics, setTopics] = useState<any[]>([]);
  const [weeklyPlans, setWeeklyPlans] = useState<any[]>([]);
  const [deliveryLogs, setDeliveryLogs] = useState<any[]>([]);
  const [coverageSummary, setCoverageSummary] = useState<any>(null);
  const [studyPacks, setStudyPacks] = useState<any[]>([]);
  const [compareResult, setCompareResult] = useState<any>(null);

  // Forms
  const [fwForm, setFwForm] = useState({ name: '', code: '', countryOrBody: '', version: '2026.2', effectiveYear: '2026', description: '' });
  const [topicForm, setTopicForm] = useState({ frameworkId: '', subjectName: '', classGrade: '', title: '', plannedPeriods: 8, subtopics: '' });
  const [deliveryForm, setDeliveryForm] = useState({ topicId: '', periodsTaught: 2, notes: '', learnerEngagement: 'High' });
  const [packForm, setPackForm] = useState({ subjectName: 'Mathematics', classGrade: 'S3', topicTitle: '' });

  const roleNorm = String(user?.role || '').toLowerCase();
  const isStaff = !['student', 'parent'].includes(roleNorm);

  const loadAll = async (sec = sectorFilter) => {
    setLoading(true);
    setError(null);
    try {
      const [ov, sp] = await Promise.all([
        v16AcademicApi.getCurriculumOverview(sec),
        v16AcademicApi.getStudyPacks().catch(() => ({ studyPacks: [] })),
      ]);
      setFrameworks(ov.frameworks || []);
      setTopics(ov.topics || []);
      setWeeklyPlans(ov.weeklyPlans || []);
      setDeliveryLogs(ov.deliveryLogs || []);
      setCoverageSummary(ov.coverageSummary || null);
      setStudyPacks(sp.studyPacks || []);
      if (ov.frameworks?.length > 0 && !topicForm.frameworkId) {
        setTopicForm((prev) => ({ ...prev, frameworkId: ov.frameworks[0].id }));
      }
      if (ov.topics?.length > 0 && !deliveryForm.topicId) {
        setDeliveryForm((prev) => ({ ...prev, topicId: ov.topics[0].id }));
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load curriculum intelligence data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll(sectorFilter);
  }, [sectorFilter]);

  const handleCreateFramework = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await v16AcademicApi.createFramework({ ...fwForm, sector: sectorFilter });
      setFwForm({ name: '', code: '', countryOrBody: '', version: '2026.2', effectiveYear: '2026', description: '' });
      setStatusMsg('Curriculum framework saved as Draft.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleTransitionFw = async (id: string, status: string) => {
    setError(null);
    try {
      await v16AcademicApi.updateFrameworkStatus(id, status);
      setStatusMsg(`Framework transitioned to ${status}.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCompareLatest = async () => {
    if (frameworks.length < 2) {
      setError('Create at least two framework versions in this view to compare.');
      return;
    }
    try {
      const res = await v16AcademicApi.compareFrameworks(frameworks[1].id, frameworks[0].id);
      setCompareResult(res.comparison);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await v16AcademicApi.createTopic({ ...topicForm, sector: sectorFilter });
      setTopicForm((prev) => ({ ...prev, title: '', subtopics: '' }));
      setStatusMsg('Syllabus topic & learning outcomes added.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleLogDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await v16AcademicApi.logLessonDelivery(deliveryForm);
      setDeliveryForm((prev) => ({ ...prev, notes: '' }));
      setStatusMsg('Lesson delivery logged and syllabus coverage recalculated.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleGenerateStudyPack = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await v16AcademicApi.generateStudyPack({ ...packForm, sector: sectorFilter });
      setPackForm((prev) => ({ ...prev, topicTitle: '' }));
      setStatusMsg('AI revision summary generated and queued for teacher review.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleApprovePack = async (id: string) => {
    setError(null);
    try {
      await v16AcademicApi.approveStudyPack(id, true);
      setStatusMsg('Study pack approved and published for learners.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6 p-4 md:p-6 max-w-7xl mx-auto">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Curriculum Intelligence & Syllabus Coverage
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Configurable curriculum standards, syllabus topic trees, weekly delivery logs, and teacher-reviewed study summaries.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(['PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION'] as const).map((sec) => (
            <button
              key={sec}
              onClick={() => setSectorFilter(sec)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition ${
                sectorFilter === sec
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {sec === 'PRIMARY' ? 'Primary / Nursery' : sec === 'SECONDARY' ? 'Secondary O/A-Level' : 'Higher Ed / TVET'}
            </button>
          ))}
        </div>
      </div>

      {/* Measured KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Syllabus Coverage</div>
          <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white mt-1">
            {coverageSummary ? `${coverageSummary.institutionCoveragePct}%` : '—'}
          </div>
          <div className="text-xs text-slate-500 mt-1">Measured from logged lesson periods</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Frameworks</div>
          <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white mt-1">
            {coverageSummary?.publishedFrameworks ?? 0} / {coverageSummary?.totalFrameworks ?? 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">Published vs configured</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Topics Completed</div>
          <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white mt-1">
            {coverageSummary?.completedTopics ?? 0} / {coverageSummary?.totalTopics ?? 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">Across enrolled subjects & cohorts</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Logged Delivery Lessons</div>
          <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white mt-1">
            {coverageSummary?.totalDeliveryLogs ?? 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">Audited lesson sessions</div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-900 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {statusMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-900 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'frameworks', label: 'Frameworks & Versioning', icon: Layers },
          { id: 'syllabus', label: 'Syllabus Topics & Outcomes', icon: BookOpen },
          { id: 'delivery', label: 'Lesson Delivery & Coverage', icon: TrendingUp },
          { id: 'study-packs', label: 'Teacher-Reviewed AI Study Packs', icon: Sparkles },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg transition ${
                activeTab === tab.id
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 text-slate-500 text-sm gap-2">
          <RefreshCw className="w-4 h-4 animate-spin" /> Loading curriculum records...
        </div>
      ) : (
        <>
          {activeTab === 'frameworks' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Configured Frameworks</h2>
                  <button
                    onClick={handleCompareLatest}
                    className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    <GitCompare className="w-3.5 h-3.5" /> Compare Versions
                  </button>
                </div>

                {compareResult && (
                  <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 p-4 text-sm">
                    <div className="font-semibold text-blue-900 dark:text-blue-200">
                      Comparison: {compareResult.base.code} v{compareResult.base.version} → {compareResult.target.code} v{compareResult.target.version}
                    </div>
                    <div className="text-slate-700 dark:text-slate-300 mt-1">
                      Topic count delta: {compareResult.topicDelta >= 0 ? `+${compareResult.topicDelta}` : compareResult.topicDelta} | Added subjects: {compareResult.addedSubjects.length} | Removed subjects: {compareResult.removedSubjects.length}
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  {frameworks.map((fw) => (
                    <div key={fw.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white">{fw.name}</span>
                            <span className="text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono">
                              {fw.code} · v{fw.version}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 mt-1">
                            {fw.countryOrBody} · Sector: {fw.sector} · Effective {fw.effectiveYear}
                          </div>
                          {fw.description && <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">{fw.description}</p>}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                            {fw.status}
                          </span>
                          {isStaff && fw.status === 'Draft' && (
                            <button
                              onClick={() => handleTransitionFw(fw.id, 'Published')}
                              className="text-xs px-2.5 py-1 rounded-md bg-blue-600 text-white hover:bg-blue-700"
                            >
                              Publish
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {isStaff && (
                <form onSubmit={handleCreateFramework} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 h-fit">
                  <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <Plus className="w-4 h-4" /> New Curriculum Framework
                  </h3>
                  <input
                    required
                    placeholder="Framework Name (e.g. Cambridge IGCSE / National CBC)"
                    value={fwForm.name}
                    onChange={(e) => setFwForm({ ...fwForm, name: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      required
                      placeholder="Code (e.g. NCDC-26)"
                      value={fwForm.code}
                      onChange={(e) => setFwForm({ ...fwForm, code: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                    />
                    <input
                      required
                      placeholder="Version (2026.2)"
                      value={fwForm.version}
                      onChange={(e) => setFwForm({ ...fwForm, version: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <input
                    placeholder="Curriculum Body / Standard"
                    value={fwForm.countryOrBody}
                    onChange={(e) => setFwForm({ ...fwForm, countryOrBody: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                  <textarea
                    rows={3}
                    placeholder="Scope & assessment alignment notes..."
                    value={fwForm.description}
                    onChange={(e) => setFwForm({ ...fwForm, description: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                  <button type="submit" className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 text-white py-2 text-sm font-semibold">
                    Save Draft Framework
                  </button>
                </form>
              )}
            </div>
          )}

          {activeTab === 'syllabus' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-3">
                {topics.map((t) => {
                  const pct = t.plannedPeriods > 0 ? Math.min(100, Math.round((t.coveredPeriods / t.plannedPeriods) * 100)) : 0;
                  return (
                    <div key={t.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">{t.title}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {t.subjectName} · {t.classGrade} · {t.termOrSemester}
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-xs font-semibold tabular-nums px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                            {t.coveredPeriods}/{t.plannedPeriods} periods ({pct}%)
                          </span>
                        </div>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 mt-3 overflow-hidden">
                        <div className="h-full bg-blue-600 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                      {Array.isArray(t.subtopics) && t.subtopics.length > 0 && (
                        <div className="mt-2.5 text-xs text-slate-600 dark:text-slate-400">
                          Subtopics: {t.subtopics.join(' · ')}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {isStaff && (
                <form onSubmit={handleCreateTopic} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 h-fit">
                  <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <Plus className="w-4 h-4" /> Add Syllabus Topic
                  </h3>
                  <select
                    required
                    value={topicForm.frameworkId}
                    onChange={(e) => setTopicForm({ ...topicForm, frameworkId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="">Select Framework</option>
                    {frameworks.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.code} — {f.name}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    placeholder="Subject / Course Unit"
                    value={topicForm.subjectName}
                    onChange={(e) => setTopicForm({ ...topicForm, subjectName: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      required
                      placeholder="Class / Year (e.g. S3, P6, Y1)"
                      value={topicForm.classGrade}
                      onChange={(e) => setTopicForm({ ...topicForm, classGrade: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                    />
                    <input
                      type="number"
                      min={1}
                      placeholder="Planned Periods"
                      value={topicForm.plannedPeriods}
                      onChange={(e) => setTopicForm({ ...topicForm, plannedPeriods: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <input
                    required
                    placeholder="Topic Title"
                    value={topicForm.title}
                    onChange={(e) => setTopicForm({ ...topicForm, title: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                  <input
                    placeholder="Comma-separated subtopics"
                    value={topicForm.subtopics}
                    onChange={(e) => setTopicForm({ ...topicForm, subtopics: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                  <button type="submit" className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 text-white py-2 text-sm font-semibold">
                    Add Topic to Syllabus
                  </button>
                </form>
              )}
            </div>
          )}

          {activeTab === 'delivery' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <h3 className="font-semibold text-slate-900 dark:text-white mb-3">Subject Coverage Breakdown</h3>
                  <div className="space-y-3">
                    {(coverageSummary?.subjectCoverage || []).map((s: any) => (
                      <div key={s.subjectCode} className="space-y-1">
                        <div className="flex justify-between text-sm">
                          <span className="font-medium text-slate-800 dark:text-slate-200">{s.subjectName}</span>
                          <span className="tabular-nums text-slate-600 dark:text-slate-400">
                            {s.coveredPeriods}/{s.plannedPeriods} periods ({s.coveragePct}%)
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${s.coveragePct}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                  <h3 className="font-semibold text-slate-900 dark:text-white">Recent Lesson Delivery Logs</h3>
                  {deliveryLogs.length === 0 ? (
                    <p className="text-sm text-slate-500">No lesson delivery sessions logged yet.</p>
                  ) : (
                    deliveryLogs.map((log) => (
                      <div key={log.id} className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800 pb-2 text-sm">
                        <div>
                          <div className="font-medium text-slate-900 dark:text-white">{log.topicTitle}</div>
                          <div className="text-xs text-slate-500">
                            {log.subjectName} · {log.classGrade} · By {log.teacherName} on {log.deliveryDate}
                          </div>
                          {log.notes && <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">{log.notes}</div>}
                        </div>
                        <span className="text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                          +{log.periodsTaught} periods
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {isStaff && (
                <form onSubmit={handleLogDelivery} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 h-fit">
                  <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <Calendar className="w-4 h-4" /> Log Delivered Lesson
                  </h3>
                  <select
                    required
                    value={deliveryForm.topicId}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, topicId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="">Select Syllabus Topic</option>
                    {topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.subjectName} — {t.title}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    required
                    value={deliveryForm.periodsTaught}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, periodsTaught: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                  <textarea
                    rows={3}
                    placeholder="Lesson notes, reflection & attendance observation..."
                    value={deliveryForm.notes}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, notes: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                  <button type="submit" className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white py-2 text-sm font-semibold">
                    Record Lesson Delivery
                  </button>
                </form>
              )}
            </div>
          )}

          {activeTab === 'study-packs' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-4">
                {studyPacks.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm text-slate-500">
                    No teacher-reviewed AI study packs published yet.
                  </div>
                ) : (
                  studyPacks.map((pk) => (
                    <div key={pk.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">{pk.topicTitle}</div>
                          <div className="text-xs text-slate-500">
                            {pk.subjectName} · {pk.classGrade} · Engine: {pk.modelUsed}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-xs font-semibold px-2.5 py-1 rounded ${
                              pk.teacherApproved
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                            }`}
                          >
                            {pk.teacherApproved ? 'Teacher Approved' : 'Pending Teacher Review'}
                          </span>
                          {isStaff && !pk.teacherApproved && (
                            <button
                              onClick={() => handleApprovePack(pk.id)}
                              className="text-xs px-2.5 py-1 rounded bg-blue-600 text-white hover:bg-blue-700"
                            >
                              Approve for Learners
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line">{pk.summaryText}</p>
                      {Array.isArray(pk.practiceQuestions) && pk.practiceQuestions.length > 0 && (
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                          <div className="text-xs font-semibold text-slate-500 mb-1">Practice Questions</div>
                          <ul className="list-decimal list-inside text-xs text-slate-700 dark:text-slate-300 space-y-1">
                            {pk.practiceQuestions.map((q: string, idx: number) => (
                              <li key={idx}>{q}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {isStaff && (
                <form onSubmit={handleGenerateStudyPack} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 h-fit">
                  <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-blue-600" /> Draft AI Revision Summary
                  </h3>
                  <p className="text-xs text-slate-500">
                    Generates a curriculum-aligned summary and practice questions. Always requires human teacher approval before learner visibility.
                  </p>
                  <input
                    required
                    placeholder="Subject"
                    value={packForm.subjectName}
                    onChange={(e) => setPackForm({ ...packForm, subjectName: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                  <input
                    required
                    placeholder="Class / Cohort"
                    value={packForm.classGrade}
                    onChange={(e) => setPackForm({ ...packForm, classGrade: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                  <input
                    required
                    placeholder="Syllabus Topic"
                    value={packForm.topicTitle}
                    onChange={(e) => setPackForm({ ...packForm, topicTitle: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                  <button type="submit" className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 text-white py-2 text-sm font-semibold">
                    Generate Review Draft
                  </button>
                </form>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
