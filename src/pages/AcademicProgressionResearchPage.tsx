import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  FlaskConical,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { v16AcademicApi } from '../services/v16AcademicApi';
import { fetchAllStudents } from '../services/studentApi';
import { useAuth } from '../context/AuthContext';

export const AcademicProgressionResearchPage: React.FC = () => {
  const { user } = useAuth();
  const roleNorm = String(user?.role || '').toLowerCase();
  const isStaff = !['student', 'parent'].includes(roleNorm);

  const [activeTab, setActiveTab] = useState<'early-warning' | 'progression' | 'projects'>('early-warning');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [alerts, setAlerts] = useState<any[]>([]);
  const [rules, setRules] = useState<any>(null);
  const [evaluations, setEvaluations] = useState<any[]>([]);
  const [remedialPlans, setRemedialPlans] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);

  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [projForm, setProjForm] = useState({ studentId: '', title: '', sector: 'HIGHER_EDUCATION', category: 'Thesis / Capstone Research', safetyChecklistPassed: true });

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [ew, prg, proj, stList] = await Promise.all([
        v16AcademicApi.getEarlyWarning(),
        v16AcademicApi.getProgression(),
        v16AcademicApi.getProjects(),
        isStaff ? fetchAllStudents().catch(() => []) : Promise.resolve([]),
      ]);
      setAlerts(ew.alerts || []);
      setRules(ew.rules || null);
      setEvaluations(prg.evaluations || []);
      setRemedialPlans(prg.remedialPlans || []);
      setProjects(proj.projects || []);
      const sArr = Array.isArray(stList) ? stList : [];
      setStudents(sArr);
      if (sArr.length > 0 && !selectedStudentId) {
        setSelectedStudentId(sArr[0].id);
        setProjForm((prev) => ({ ...prev, studentId: sArr[0].id }));
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load academic intelligence & progression data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleRunScan = async () => {
    setError(null);
    try {
      const res = await v16AcademicApi.evaluateEarlyWarnings();
      setNotice(`Scanned ${res.scannedStudents} learners; generated ${res.newAlertsCount} explainable advisory alerts.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleResolveAlert = async (id: string) => {
    setError(null);
    try {
      await v16AcademicApi.resolveEarlyWarning(id, {
        resolutionStatus: 'Intervention Active',
        resolutionNotes: 'Human advisor reviewed cited records and scheduled learner support check-in.',
      });
      setNotice('Alert marked as Human-Reviewed & Intervention Active.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleEvaluateProgression = async () => {
    if (!selectedStudentId) return;
    setError(null);
    try {
      await v16AcademicApi.evaluateProgression({ studentId: selectedStudentId });
      setNotice('Progression checklist evaluated against live attendance, marks, and project records.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await v16AcademicApi.createProject(projForm);
      setProjForm((prev) => ({ ...prev, title: '' }));
      setNotice('Project / Research / Practical record created.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6 p-4 md:p-6 max-w-7xl mx-auto">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Academic Intelligence, Progression & Research
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Explainable early-warning advisory alerts, sector progression eligibility checklists, remedial plans, and research/TVET practical logs.
          </p>
        </div>
        {isStaff && (
          <button
            onClick={handleRunScan}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold self-start"
          >
            Run Early-Warning Scan
          </button>
        )}
      </div>

      {/* Explicit AI Governance Notice */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3.5 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        <span>
          <strong>Human-in-the-Loop Governance:</strong> AI alerts cite specific attendance/mark records and limitations strictly for advisory review. Autonomous promotion, failure, expulsion, grading edits, or credential issuance by AI are blocked at the server.
        </span>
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
          { id: 'early-warning', label: `Early-Warning Alerts (${alerts.length})`, icon: AlertTriangle },
          { id: 'progression', label: 'Progression & Remedial Plans', icon: Compass },
          { id: 'projects', label: 'Projects, Research & TVET Practicals', icon: FlaskConical },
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
          <RefreshCw className="w-4 h-4 animate-spin" /> Loading academic intelligence...
        </div>
      ) : (
        <>
          {activeTab === 'early-warning' && (
            <div className="space-y-4">
              {rules && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap gap-4">
                  <span>Attendance Threshold: <strong>&lt;{rules.attendanceDropMinPct}%</strong></span>
                  <span>Low Mark Threshold: <strong>&lt;{rules.failingMarkThresholdPct}%</strong></span>
                  <span>Missing Assignments Trigger: <strong>&ge;{rules.incompleteAssignmentThreshold}</strong></span>
                </div>
              )}

              {alerts.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm text-slate-500">
                  No early-warning alerts flagged currently.
                </div>
              ) : (
                <div className="space-y-3">
                  {alerts.map((al) => (
                    <div key={al.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {al.studentName} ({al.classGrade}) — {al.title}
                          </div>
                          <div className="text-xs text-slate-500">
                            Trigger: {al.triggerType} · Window: {al.dateRange} · Severity: {al.severity}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                            {al.resolutionStatus}
                          </span>
                          {isStaff && !al.humanReviewed && (
                            <button
                              onClick={() => handleResolveAlert(al.id)}
                              className="text-xs px-2.5 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 flex items-center gap-1"
                            >
                              <UserCheck className="w-3.5 h-3.5" /> Log Human Review
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-sm text-slate-700 dark:text-slate-300">{al.explanation}</p>
                      <div className="text-xs text-slate-500">
                        <strong>Cited Records:</strong> {(al.citedRecords || []).map((r: any) => r.summary).join(' | ')}
                      </div>
                      <div className="text-xs text-amber-700 dark:text-amber-400">
                        <strong>Limitations:</strong> {al.limitations}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'progression' && (
            <div className="space-y-4">
              {isStaff && students.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-3">
                  <select
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white min-w-[240px]"
                  >
                    {students.slice(0, 60).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName || [s.firstName, s.lastName].filter(Boolean).join(' ') || s.id} ({s.classGrade})
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={handleEvaluateProgression}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
                  >
                    Evaluate Progression Eligibility
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {evaluations.map((ev) => (
                  <div key={ev.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{ev.studentName}</div>
                        <div className="text-xs text-slate-500">{ev.currentClassGrade} → {ev.targetLevelOrYear} ({ev.sector})</div>
                      </div>
                      <span className="text-xs font-semibold px-2.5 py-1 rounded bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">
                        {ev.recommendedStatus}
                      </span>
                    </div>
                    <div className="space-y-1.5 pt-2">
                      {(ev.checklist || []).map((c: any, idx: number) => (
                        <div key={idx} className="flex items-center justify-between text-xs border-b border-slate-100 dark:border-slate-800 pb-1">
                          <span className="text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                            <CheckCircle2 className={`w-3.5 h-3.5 ${c.passed ? 'text-emerald-600' : 'text-amber-500'}`} />
                            {c.label}
                          </span>
                          <span className="tabular-nums text-slate-500">{c.measured}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              {remedialPlans.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                  <h3 className="font-semibold text-sm text-slate-900 dark:text-white">Active Remedial & Reassessment Plans</h3>
                  {remedialPlans.map((r) => (
                    <div key={r.id} className="text-xs text-slate-700 dark:text-slate-300 border-b border-slate-100 dark:border-slate-800 pb-1.5">
                      <strong>{r.studentName}</strong> ({r.subjectName}): {r.actionPlan} — Reassessment: {r.reassessmentDate}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'projects' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-3">
                {projects.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm text-slate-500">
                    No student projects, thesis supervisions, or TVET practicals logged yet.
                  </div>
                ) : (
                  projects.map((p) => (
                    <div key={p.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                      <div className="flex justify-between items-start">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">{p.title}</div>
                          <div className="text-xs text-slate-500">
                            {p.studentName} · {p.category} · Supervisor: {p.supervisorName}
                          </div>
                        </div>
                        <span className="text-xs font-semibold px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                          {p.status}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-3">
                        <span>Ethics: {p.ethicsStatus}</span>
                        <span className="flex items-center gap-1">
                          <Wrench className="w-3.5 h-3.5" /> Safety Verified: {p.safetyChecklistPassed ? 'Yes' : 'Pending'}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {isStaff && students.length > 0 && (
                <form onSubmit={handleCreateProject} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 h-fit">
                  <h3 className="font-semibold text-slate-900 dark:text-white">Log Project / Research / Practical</h3>
                  <select
                    required
                    value={projForm.studentId}
                    onChange={(e) => setProjForm({ ...projForm, studentId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    {students.slice(0, 60).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName || [s.firstName, s.lastName].filter(Boolean).join(' ') || s.id} ({s.classGrade})
                      </option>
                    ))}
                  </select>
                  <select
                    value={projForm.sector}
                    onChange={(e) => setProjForm({ ...projForm, sector: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="PRIMARY">Primary Group Project</option>
                    <option value="SECONDARY">Secondary Applied / Science Project</option>
                    <option value="HIGHER_EDUCATION">Higher Ed Thesis / TVET Practical</option>
                  </select>
                  <input
                    required
                    placeholder="Project / Research Title"
                    value={projForm.title}
                    onChange={(e) => setProjForm({ ...projForm, title: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={projForm.safetyChecklistPassed}
                      onChange={(e) => setProjForm({ ...projForm, safetyChecklistPassed: e.target.checked })}
                    />
                    Lab / Workshop Safety Checklist Verified
                  </label>
                  <button type="submit" className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 text-white py-2 text-sm font-semibold">
                    Create Record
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
