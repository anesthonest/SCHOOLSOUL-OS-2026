import { API_BASE, getAuthHeaders } from './api';
import { db } from '../db/indexedDB';
import { syncEngine } from './syncEngine';

async function v16Fetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...getAuthHeaders(),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const v16AcademicApi = {
  // Module A: Curriculum Intelligence
  getCurriculumOverview: (sector?: string) =>
    v16Fetch(`/curriculum/overview${sector ? `?sector=${encodeURIComponent(sector)}` : ''}`),
  createFramework: (payload: any) =>
    v16Fetch('/curriculum/frameworks', { method: 'POST', body: JSON.stringify(payload) }),
  updateFrameworkStatus: (id: string, status: string) =>
    v16Fetch(`/curriculum/frameworks/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  compareFrameworks: (baseId: string, targetId: string) =>
    v16Fetch(`/curriculum/frameworks/compare?baseId=${encodeURIComponent(baseId)}&targetId=${encodeURIComponent(targetId)}`),
  createTopic: (payload: any) =>
    v16Fetch('/curriculum/topics', { method: 'POST', body: JSON.stringify(payload) }),
  createWeeklyPlan: (payload: any) =>
    v16Fetch('/curriculum/weekly-plans', { method: 'POST', body: JSON.stringify(payload) }),
  logLessonDelivery: (payload: any) =>
    v16Fetch('/curriculum/delivery-logs', { method: 'POST', body: JSON.stringify(payload) }),

  // Module B: Digital Learning Environment
  getLearningWorkspace: () => v16Fetch('/curriculum/learning/workspace'),
  createClassroom: (payload: any) =>
    v16Fetch('/curriculum/learning/classrooms', { method: 'POST', body: JSON.stringify(payload) }),
  publishResource: (payload: any) =>
    v16Fetch('/curriculum/learning/resources', { method: 'POST', body: JSON.stringify(payload) }),
  createAssignment: (payload: any) =>
    v16Fetch('/curriculum/learning/assignments', { method: 'POST', body: JSON.stringify(payload) }),
  submitAssignment: (payload: any) =>
    v16Fetch('/curriculum/learning/submissions', { method: 'POST', body: JSON.stringify(payload) }),
  gradeSubmission: (id: string, payload: any) =>
    v16Fetch(`/curriculum/learning/submissions/${id}/grade`, { method: 'PATCH', body: JSON.stringify(payload) }),
  postDiscussion: (payload: any) =>
    v16Fetch('/curriculum/learning/discussions', { method: 'POST', body: JSON.stringify(payload) }),

  // Offline Queue helpers (queues honestly without prematurely confirming server sync)
  async saveOfflineResourceBundle(classroomId: string, title: string, resources: any[]) {
    await db.v16OfflinePackages.put({
      id: classroomId,
      classroomId,
      title,
      resources,
      downloadedAt: new Date().toISOString(),
    });
  },
  async getOfflineResourceBundles() {
    return db.v16OfflinePackages.toArray();
  },
  async queueOfflineSubmission(payload: { assignmentId: string; studentId: string; responseText: string; originalityDeclared: boolean }) {
    const idempotencyKey = `sub-off-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const draftId = `draft-${Date.now()}`;
    await db.v16AssignmentDrafts.put({
      id: draftId,
      ...payload,
      idempotencyKey,
      syncStatus: 'PENDING_SYNC',
      updatedAt: new Date().toISOString(),
    });
    await syncEngine.enqueueOperation('assignment_submission', 'CREATE', {
      id: draftId,
      ...payload,
      idempotencyKey,
      isOfflineCaptured: true,
    });
    return { draftId, idempotencyKey, syncStatus: 'PENDING_SYNC' as const };
  },
  async getOfflineSubmissionDrafts() {
    return db.v16AssignmentDrafts.toArray();
  },

  // Modules C & G: Question Bank, Exams, Moderation & Integrity
  getQuestionBank: (params?: { sector?: string; subjectName?: string }) => {
    const qs = new URLSearchParams();
    if (params?.sector) qs.set('sector', params.sector);
    if (params?.subjectName) qs.set('subjectName', params.subjectName);
    const q = qs.toString();
    return v16Fetch(`/assessments-v16/question-bank${q ? `?${q}` : ''}`);
  },
  createQuestion: (payload: any) =>
    v16Fetch('/assessments-v16/question-bank', { method: 'POST', body: JSON.stringify(payload) }),
  approveQuestion: (id: string, status: string, enforceAuthorSeparation = false) =>
    v16Fetch(`/assessments-v16/question-bank/${id}/approve`, {
      method: 'PATCH',
      body: JSON.stringify({ status, enforceAuthorSeparation }),
    }),
  getExamPapers: () => v16Fetch('/assessments-v16/papers'),
  generateExamPaper: (payload: any) =>
    v16Fetch('/assessments-v16/papers/generate', { method: 'POST', body: JSON.stringify(payload) }),
  getExamSessions: () => v16Fetch('/assessments-v16/exam-sessions'),
  createExamSession: (payload: any) =>
    v16Fetch('/assessments-v16/exam-sessions', { method: 'POST', body: JSON.stringify(payload) }),
  getRubrics: () => v16Fetch('/assessments-v16/rubrics'),
  createRubric: (payload: any) =>
    v16Fetch('/assessments-v16/rubrics', { method: 'POST', body: JSON.stringify(payload) }),
  getModeration: () => v16Fetch('/assessments-v16/moderation'),
  submitModerationBatch: (payload: any) =>
    v16Fetch('/assessments-v16/moderation', { method: 'POST', body: JSON.stringify(payload) }),
  transitionModeration: (id: string, action: 'MODERATE' | 'PUBLISH' | 'RETURN_FOR_CORRECTION', notes?: string) =>
    v16Fetch(`/assessments-v16/moderation/${id}/transition`, { method: 'PATCH', body: JSON.stringify({ action, notes }) }),
  getIntegrityOverview: () => v16Fetch('/assessments-v16/integrity'),
  runPlagiarismHook: (payload: { submissionId?: string; referenceText: string }) =>
    v16Fetch('/assessments-v16/integrity/check-hook', { method: 'POST', body: JSON.stringify(payload) }),
  openIntegrityCase: (payload: any) =>
    v16Fetch('/assessments-v16/integrity/cases', { method: 'POST', body: JSON.stringify(payload) }),
  resolveIntegrityCase: (id: string, payload: any) =>
    v16Fetch(`/assessments-v16/integrity/cases/${id}/resolve`, { method: 'PATCH', body: JSON.stringify(payload) }),

  // Modules D, E, F: AI Early Warnings, Study Packs, Progression & Projects/Research
  getEarlyWarning: () => v16Fetch('/academic-intelligence/early-warning'),
  updateEarlyWarningRules: (payload: any) =>
    v16Fetch('/academic-intelligence/early-warning/rules', { method: 'PUT', body: JSON.stringify(payload) }),
  evaluateEarlyWarnings: () =>
    v16Fetch('/academic-intelligence/early-warning/evaluate', { method: 'POST' }),
  resolveEarlyWarning: (id: string, payload: any) =>
    v16Fetch(`/academic-intelligence/early-warning/${id}/resolve`, { method: 'PATCH', body: JSON.stringify(payload) }),
  getStudyPacks: () => v16Fetch('/academic-intelligence/study-packs'),
  generateStudyPack: (payload: any) =>
    v16Fetch('/academic-intelligence/study-packs/generate', { method: 'POST', body: JSON.stringify(payload) }),
  approveStudyPack: (id: string, approved = true) =>
    v16Fetch(`/academic-intelligence/study-packs/${id}/approve`, { method: 'PATCH', body: JSON.stringify({ approved }) }),
  getProgression: () => v16Fetch('/academic-intelligence/progression'),
  evaluateProgression: (payload: any) =>
    v16Fetch('/academic-intelligence/progression/evaluate', { method: 'POST', body: JSON.stringify(payload) }),
  createRemedialPlan: (payload: any) =>
    v16Fetch('/academic-intelligence/remedial-plans', { method: 'POST', body: JSON.stringify(payload) }),
  getProjects: () => v16Fetch('/academic-intelligence/projects'),
  createProject: (payload: any) =>
    v16Fetch('/academic-intelligence/projects', { method: 'POST', body: JSON.stringify(payload) }),
  updateProject: (id: string, payload: any) =>
    v16Fetch(`/academic-intelligence/projects/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  // Modules H & I: Credentials, Public Verification & Graduation Clearance
  getCredentials: () => v16Fetch('/credentials'),
  draftCredential: (payload: any) =>
    v16Fetch('/credentials', { method: 'POST', body: JSON.stringify(payload) }),
  transitionCredentialStatus: (id: string, status: string, reason?: string) =>
    v16Fetch(`/credentials/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, reason }) }),
  verifyCredentialPublic: async (code: string) => {
    const res = await fetch(`${API_BASE}/credentials/verify/${encodeURIComponent(code)}`);
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, ...data };
  },
  getClearances: () => v16Fetch('/credentials/clearance'),
  evaluateClearance: (studentId: string) =>
    v16Fetch('/credentials/clearance/evaluate', { method: 'POST', body: JSON.stringify({ studentId }) }),
  overrideClearance: (id: string, reason: string) =>
    v16Fetch(`/credentials/clearance/${id}/override`, { method: 'PATCH', body: JSON.stringify({ reason }) }),

  // Module J: Alumni & Outcomes
  getAlumniOverview: () => v16Fetch('/alumni/overview'),
  createAlumniProfile: (payload: any) =>
    v16Fetch('/alumni/profiles', { method: 'POST', body: JSON.stringify(payload) }),
  submitDestinationSurvey: (payload: any) =>
    v16Fetch('/alumni/surveys', { method: 'POST', body: JSON.stringify(payload) }),
  createAlumniEvent: (payload: any) =>
    v16Fetch('/alumni/events', { method: 'POST', body: JSON.stringify(payload) }),

  // Executive Academic Intelligence Overview
  getExecutiveAcademicOverview: () => v16Fetch('/intelligence/academic-overview'),
};
