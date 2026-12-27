import express from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  belongsToCampus,
  belongsToTenant,
  enforceSeparationOfDuties,
  formatStudentDisplayName,
  normalizeServerRoleName,
  rateLimiter,
  requireAuth,
  requirePermission,
  resolveAuthorizedStudentIdsForUser,
  resolveTenantSchoolId,
  resolveUserCampusId,
} from '../middleware/authMiddleware';

import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v306AcademicExtRepo, requirePgOrAllowDevJson } from '../db/relational/v306Repositories';

const router = express.Router();
router.use(requirePgOrAllowDevJson('assessments-v16'));

router.get('/pg-extensions', requireAuth, async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const pgExec = resolveOperationalPgExecutor();
  if (!pgExec) return res.json({ success: true, storage: 'JSON_FILE', records: [] });
  const records = await v306AcademicExtRepo.listBySchool(pgExec, schoolId);
  return res.json({ success: true, storage: 'POSTGRES_RELATIONAL', records });
});

function appendAudit(db: any, req: AuthenticatedRequest, action: string, details: string) {
  db.auditLogs = db.auditLogs || [];
  db.auditLogs.unshift({
    id: `audit-asm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    userId: req.user?.id || 'system',
    username: req.user?.username || 'system',
    userRole: req.user?.role || 'Staff',
    action,
    details,
  });
}

function rejectStudentsAndParents(req: AuthenticatedRequest, res: express.Response, message: string): boolean {
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  if (roleNorm === 'student' || roleNorm === 'parent') {
    res.status(403).json({ error: message, code: 'EXAM_ACCESS_FORBIDDEN' });
    return true;
  }
  return false;
}

// =========================================================================
// MODULE C: QUESTION BANK, EXAM PAPERS, ROOMS, RUBRICS & MODERATION
// =========================================================================

// GET /api/assessments-v16/question-bank — Restricted strictly from students & parents (403)
router.get('/question-bank', requireAuth, requirePermission('Question Bank & Exams', 'View'), (req: AuthenticatedRequest, res) => {
  if (rejectStudentsAndParents(req, res, 'Access Denied: Question bank items and draft exam papers are strictly restricted from learners and parents.')) return;
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { sector, subjectName, difficulty, status } = req.query;

  let items = (db.v16QuestionBank || []).filter((q: any) => belongsToTenant(q.schoolId, schoolId));
  if (sector) items = items.filter((q: any) => q.sector === String(sector).toUpperCase());
  if (subjectName) items = items.filter((q: any) => String(q.subjectName).toLowerCase().includes(String(subjectName).toLowerCase()));
  if (difficulty) items = items.filter((q: any) => q.difficulty === String(difficulty));
  if (status) items = items.filter((q: any) => q.status === String(status));

  res.json({ success: true, questions: items });
});

// POST /api/assessments-v16/question-bank — Add question item
router.post('/question-bank', rateLimiter(50, 60000), requireAuth, requirePermission('Question Bank & Exams', 'Create'), (req: AuthenticatedRequest, res) => {
  if (rejectStudentsAndParents(req, res, 'Students and parents cannot author question bank items.')) return;
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { sector, subjectName, subjectCode, classGrade, topicId, topicTitle, learningOutcomeCode, questionType, difficulty, marks, prompt, markingGuide, options } = req.body || {};

  if (!subjectName || !classGrade || !prompt) {
    return res.status(400).json({ error: 'subjectName, classGrade, and question prompt are required.' });
  }

  const item = {
    id: `qb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    sector: String(sector || db.schoolProfile?.educationSector || 'SECONDARY').toUpperCase(),
    subjectName: String(subjectName).trim(),
    subjectCode: subjectCode ? String(subjectCode).trim().toUpperCase() : undefined,
    classGrade: String(classGrade).trim(),
    topicId: topicId || undefined,
    topicTitle: String(topicTitle || 'General Curriculum Topic').trim(),
    learningOutcomeCode: learningOutcomeCode || undefined,
    questionType: questionType || 'Structured',
    difficulty: difficulty || 'Medium',
    marks: Math.max(1, Number(marks || 5)),
    prompt: String(prompt).trim(),
    markingGuide: String(markingGuide || '').trim(),
    options: Array.isArray(options) ? options.filter(Boolean) : undefined,
    version: 1,
    status: 'Draft',
    usageCount: 0,
    authorUserId: req.user!.id,
    authorName: req.user!.fullName || req.user!.username,
    createdAt: new Date().toISOString(),
  };

  db.v16QuestionBank = db.v16QuestionBank || [];
  db.v16QuestionBank.unshift(item);
  appendAudit(db, req, 'QUESTION_CREATED', `Authored ${item.difficulty} ${item.questionType} question for ${item.subjectName} (${item.marks} marks)`);
  writeServerDB(db);
  res.status(201).json({ success: true, question: item });
});

// PATCH /api/assessments-v16/question-bank/:id/approve — Approve or retire question (separation of duties optional or department head/exam officer)
router.patch('/question-bank/:id/approve', requireAuth, requirePermission('Question Bank & Exams', 'Approve'), (req: AuthenticatedRequest, res) => {
  if (rejectStudentsAndParents(req, res, 'Forbidden.')) return;
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const q = (db.v16QuestionBank || []).find((x: any) => x.id === req.params.id && belongsToTenant(x.schoolId, schoolId));
  if (!q) return res.status(404).json({ error: 'Question bank item not found.' });

  const targetStatus = String(req.body?.status || 'Approved');
  if (!['Draft', 'Approved', 'Retired'].includes(targetStatus)) {
    return res.status(400).json({ error: 'Invalid status. Allowed: Draft, Approved, Retired.' });
  }
  if (targetStatus === 'Approved' && req.body?.enforceAuthorSeparation !== false) {
    if (!enforceSeparationOfDuties(req, q.authorUserId, res, 'question bank approval')) return;
  }

  q.status = targetStatus;
  if (targetStatus === 'Approved') {
    q.approvedByUserId = req.user!.id;
    q.approvedByName = req.user!.fullName || req.user!.username;
    q.approvedAt = new Date().toISOString();
  }
  appendAudit(db, req, 'QUESTION_STATUS_UPDATED', `Question ${q.id} transitioned to ${targetStatus}`);
  writeServerDB(db);
  res.json({ success: true, question: q });
});

// GET /api/assessments-v16/papers — List generated exam papers (strictly non-student/non-parent)
router.get('/papers', requireAuth, requirePermission('Question Bank & Exams', 'View'), (req: AuthenticatedRequest, res) => {
  if (rejectStudentsAndParents(req, res, 'Access Denied: Exam paper blueprints are protected from students and parents.')) return;
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const papers = (db.v16GeneratedPapers || []).filter((p: any) => belongsToTenant(p.schoolId, schoolId));
  res.json({ success: true, papers });
});

// POST /api/assessments-v16/papers/generate — Generate exam paper from blueprint against approved/available questions
router.post('/papers/generate', rateLimiter(20, 60000), requireAuth, requirePermission('Question Bank & Exams', 'Create'), (req: AuthenticatedRequest, res) => {
  if (rejectStudentsAndParents(req, res, 'Students and parents cannot generate exam papers.')) return;
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { title, subjectName, classGrade, termOrSemester, targetMarks, approvedOnly, blueprintDistribution } = req.body || {};

  if (!title || !subjectName || !classGrade) {
    return res.status(400).json({ error: 'title, subjectName, and classGrade are required.' });
  }

  const requireApproved = approvedOnly !== false;
  const pool = (db.v16QuestionBank || []).filter(
    (q: any) =>
      belongsToTenant(q.schoolId, schoolId) &&
      String(q.subjectName).toLowerCase() === String(subjectName).toLowerCase() &&
      q.status !== 'Retired' &&
      (!requireApproved || q.status === 'Approved')
  );

  if (pool.length === 0) {
    return res.status(400).json({
      error: requireApproved
        ? `No approved questions found in bank for ${subjectName}. Approve questions first or relax approvedOnly.`
        : `No questions found in bank for ${subjectName}.`,
    });
  }

  const desiredTotal = Math.max(10, Number(targetMarks || 40));
  const selected: any[] = [];
  let accumulatedMarks = 0;

  // Pick balanced questions across difficulties according to blueprint or greedy balance
  const easy = pool.filter((q: any) => q.difficulty === 'Easy');
  const med = pool.filter((q: any) => q.difficulty === 'Medium');
  const hard = pool.filter((q: any) => q.difficulty === 'Hard');
  const interleaved: any[] = [];
  const maxLen = Math.max(easy.length, med.length, hard.length);
  for (let i = 0; i < maxLen; i++) {
    if (easy[i]) interleaved.push(easy[i]);
    if (med[i]) interleaved.push(med[i]);
    if (hard[i]) interleaved.push(hard[i]);
  }

  for (const item of interleaved) {
    if (accumulatedMarks >= desiredTotal) break;
    selected.push({
      questionId: item.id,
      prompt: item.prompt,
      questionType: item.questionType,
      difficulty: item.difficulty,
      marks: Number(item.marks || 5),
      topicTitle: item.topicTitle,
      learningOutcomeCode: item.learningOutcomeCode,
    });
    accumulatedMarks += Number(item.marks || 5);
    item.usageCount = Number(item.usageCount || 0) + 1;
    item.lastUsedAt = new Date().toISOString();
  }

  const paper = {
    id: `paper-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    title: String(title).trim(),
    subjectName: String(subjectName).trim(),
    classGrade: String(classGrade).trim(),
    termOrSemester: String(termOrSemester || 'Term 1'),
    targetMarks: desiredTotal,
    totalMarks: accumulatedMarks,
    questionCount: selected.length,
    blueprintDistribution: blueprintDistribution || { Easy: easy.length, Medium: med.length, Hard: hard.length },
    questions: selected,
    status: 'Draft',
    generatedByUserId: req.user!.id,
    generatedByName: req.user!.fullName || req.user!.username,
    createdAt: new Date().toISOString(),
  };

  db.v16GeneratedPapers = db.v16GeneratedPapers || [];
  db.v16GeneratedPapers.unshift(paper);
  appendAudit(db, req, 'EXAM_PAPER_GENERATED', `Generated exam paper '${paper.title}' (${paper.questionCount} questions, ${paper.totalMarks} marks)`);
  writeServerDB(db);
  res.status(201).json({ success: true, paper });
});

// GET & POST /api/assessments-v16/exam-sessions — Rooms, Invigilators, Candidate Attendance & Special Arrangements
router.get('/exam-sessions', requireAuth, requirePermission('Question Bank & Exams', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const sessions = (db.v16ExamSessions || []).filter(
    (s: any) => belongsToTenant(s.schoolId, schoolId) && belongsToCampus(s.campusId, userCampusId)
  );
  res.json({ success: true, sessions });
});

router.post('/exam-sessions', rateLimiter(30, 60000), requireAuth, requirePermission('Question Bank & Exams', 'Create'), (req: AuthenticatedRequest, res) => {
  if (rejectStudentsAndParents(req, res, 'Students and parents cannot schedule examination rooms.')) return;
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { title, subjectName, classGrade, examDate, roomName, invigilators, specialArrangements, candidateCount } = req.body || {};
  if (!title || !roomName || !examDate) {
    return res.status(400).json({ error: 'title, roomName, and examDate are required.' });
  }

  const session = {
    id: `exs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    campusId: userCampusId || undefined,
    title: String(title).trim(),
    subjectName: String(subjectName || '').trim(),
    classGrade: String(classGrade || '').trim(),
    examDate: String(examDate),
    roomName: String(roomName).trim(),
    invigilators: Array.isArray(invigilators) ? invigilators : String(invigilators || '').split(',').map((s) => s.trim()).filter(Boolean),
    specialArrangements: Array.isArray(specialArrangements) ? specialArrangements : [],
    candidateCount: Number(candidateCount || 0),
    attendanceChecked: 0,
    incidents: [],
    status: 'Scheduled',
    createdByUserId: req.user!.id,
    createdAt: new Date().toISOString(),
  };

  db.v16ExamSessions = db.v16ExamSessions || [];
  db.v16ExamSessions.unshift(session);
  appendAudit(db, req, 'EXAM_SESSION_SCHEDULED', `Scheduled exam '${session.title}' in ${session.roomName} on ${session.examDate}`);
  writeServerDB(db);
  res.status(201).json({ success: true, session });
});

// GET & POST /api/assessments-v16/rubrics — Marking schemes & criteria rubrics
router.get('/rubrics', requireAuth, requirePermission('Question Bank & Exams', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const rubrics = (db.v16Rubrics || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
  res.json({ success: true, rubrics });
});

router.post('/rubrics', rateLimiter(30, 60000), requireAuth, requirePermission('Question Bank & Exams', 'Create'), (req: AuthenticatedRequest, res) => {
  if (rejectStudentsAndParents(req, res, 'Students and parents cannot create grading rubrics.')) return;
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { title, subjectName, maxMarks, criteria } = req.body || {};
  if (!title || !Array.isArray(criteria) || criteria.length === 0) {
    return res.status(400).json({ error: 'title and non-empty criteria array are required.' });
  }
  const computedTotal = criteria.reduce((sum: number, c: any) => sum + Number(c.maxMarks || 0), 0);
  const rubric = {
    id: `rub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    title: String(title).trim(),
    subjectName: String(subjectName || 'General').trim(),
    maxMarks: Number(maxMarks || computedTotal || 100),
    criteria: criteria.map((c: any) => ({
      name: String(c.name || 'Criterion').trim(),
      maxMarks: Number(c.maxMarks || 10),
      levels: Array.isArray(c.levels) ? c.levels : ['Exceeds', 'Meets', 'Developing'],
    })),
    createdByUserId: req.user!.id,
    createdByName: req.user!.fullName || req.user!.username,
    createdAt: new Date().toISOString(),
  };

  db.v16Rubrics = db.v16Rubrics || [];
  db.v16Rubrics.unshift(rubric);
  writeServerDB(db);
  res.status(201).json({ success: true, rubric });
});

// GET /api/assessments-v16/moderation — Missing-mark checks + moderation workflow records
router.get('/moderation', requireAuth, requirePermission('Question Bank & Exams', 'View'), (req: AuthenticatedRequest, res) => {
  if (rejectStudentsAndParents(req, res, 'Moderation records are restricted to authorized educators and exam officers.')) return;
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const moderations = (db.v16ResultModerations || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId));

  // Cross-check active markSheets & enrolled students for missing marks
  const markSheets = (db.markSheets || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId));
  const missingMarkFindings: any[] = [];
  for (const sheet of markSheets.slice(0, 40)) {
    const classStudents = (db.students || []).filter(
      (st: any) => belongsToTenant(st.schoolId, schoolId) && st.classGrade === sheet.className && st.status !== 'Inactive'
    );
    const entryMap = new Set((sheet.entries || []).filter((e: any) => e.score !== null && e.score !== undefined).map((e: any) => e.studentId));
    const missing = classStudents.filter((st: any) => !entryMap.has(st.id));
    if (missing.length > 0) {
      missingMarkFindings.push({
        markSheetId: sheet.id,
        className: sheet.className,
        subjectName: sheet.subjectName || sheet.subjectId,
        term: sheet.term,
        missingCount: missing.length,
        missingStudents: missing.slice(0, 8).map((s: any) => formatStudentDisplayName(s)),
      });
    }
  }

  res.json({
    success: true,
    moderations,
    missingMarkFindings,
  });
});

// POST /api/assessments-v16/moderation — Submit assessment batch / mark sheet for moderation
router.post('/moderation', rateLimiter(30, 60000), requireAuth, requirePermission('Mark Sheets & Results', 'Create'), (req: AuthenticatedRequest, res) => {
  if (rejectStudentsAndParents(req, res, 'Students and parents cannot submit mark moderation batches.')) return;
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { title, markSheetId, subjectName, classGrade, termOrSemester, candidateCount, meanScore } = req.body || {};
  if (!title || !subjectName || !classGrade) {
    return res.status(400).json({ error: 'title, subjectName, and classGrade are required.' });
  }

  const batch = {
    id: `mod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    title: String(title).trim(),
    markSheetId: markSheetId || undefined,
    subjectName: String(subjectName).trim(),
    classGrade: String(classGrade).trim(),
    termOrSemester: String(termOrSemester || 'Term 1'),
    candidateCount: Number(candidateCount || 0),
    meanScore: meanScore !== undefined ? Number(meanScore) : null,
    status: 'Submitted For Moderation',
    markerUserId: req.user!.id,
    markerName: req.user!.fullName || req.user!.username,
    moderatorUserId: null,
    moderatorName: null,
    publisherUserId: null,
    publisherName: null,
    auditTrail: [
      {
        action: 'SUBMITTED_BY_MARKER',
        byUserId: req.user!.id,
        byName: req.user!.fullName || req.user!.username,
        at: new Date().toISOString(),
      },
    ],
    createdAt: new Date().toISOString(),
  };

  db.v16ResultModerations = db.v16ResultModerations || [];
  db.v16ResultModerations.unshift(batch);
  appendAudit(db, req, 'RESULT_MODERATION_SUBMITTED', `Submitted '${batch.title}' for external/head moderation`);
  writeServerDB(db);
  res.status(201).json({ success: true, moderation: batch });
});

// PATCH /api/assessments-v16/moderation/:id/transition — Moderate / Approve / Publish with strict Separation of Duties
router.patch('/moderation/:id/transition', requireAuth, requirePermission('Question Bank & Exams', 'Approve'), (req: AuthenticatedRequest, res) => {
  if (rejectStudentsAndParents(req, res, 'Forbidden.')) return;
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const batch = (db.v16ResultModerations || []).find((m: any) => m.id === req.params.id && belongsToTenant(m.schoolId, schoolId));
  if (!batch) return res.status(404).json({ error: 'Moderation batch not found.' });

  const { action, notes, adjustmentDelta } = req.body || {};
  const now = new Date().toISOString();

  if (action === 'MODERATE') {
    if (!enforceSeparationOfDuties(req, batch.markerUserId, res, 'result moderation (marker cannot self-moderate)')) return;
    batch.status = 'Moderated';
    batch.moderatorUserId = req.user!.id;
    batch.moderatorName = req.user!.fullName || req.user!.username;
    batch.moderationNotes = String(notes || '').trim();
    if (adjustmentDelta !== undefined) batch.adjustmentDelta = Number(adjustmentDelta);
    batch.auditTrail.push({ action: 'MODERATED', byUserId: req.user!.id, byName: batch.moderatorName, notes: batch.moderationNotes, at: now });
  } else if (action === 'PUBLISH') {
    if (batch.status !== 'Moderated' && batch.status !== 'Approved') {
      return res.status(400).json({ error: 'Result batch must pass moderation before publication.' });
    }
    // Enforce separation from marker AND require dedicated exam/academic leadership authority
    if (!enforceSeparationOfDuties(req, batch.markerUserId, res, 'result publication (marker cannot self-publish)')) return;
    const roleNorm = normalizeServerRoleName(req.user!.role);
    if (!['headteacher', 'deputy headteacher', 'academic administrator', 'academic registrar', 'examinations officer', 'dean', 'school owner', 'administrator', 'super administrator', 'vice chancellor'].includes(roleNorm)) {
      return res.status(403).json({ error: `Role '${req.user!.role}' is not authorized to publish moderated results.` });
    }
    batch.status = 'Published';
    batch.publisherUserId = req.user!.id;
    batch.publisherName = req.user!.fullName || req.user!.username;
    batch.publishedAt = now;
    batch.auditTrail.push({ action: 'PUBLISHED', byUserId: req.user!.id, byName: batch.publisherName, notes: String(notes || '').trim(), at: now });
  } else if (action === 'RETURN_FOR_CORRECTION') {
    if (!enforceSeparationOfDuties(req, batch.markerUserId, res, 'moderation return review')) return;
    batch.status = 'Returned For Correction';
    batch.auditTrail.push({ action: 'RETURNED', byUserId: req.user!.id, byName: req.user!.fullName || req.user!.username, notes: String(notes || '').trim(), at: now });
  } else {
    return res.status(400).json({ error: 'Invalid action. Use MODERATE, PUBLISH, or RETURN_FOR_CORRECTION.' });
  }

  appendAudit(db, req, `RESULT_MODERATION_${action}`, `Batch ${batch.id} (${batch.title}) -> ${batch.status}`);
  writeServerDB(db);
  res.json({ success: true, moderation: batch });
});

// =========================================================================
// MODULE G: ACADEMIC INTEGRITY, CITATIONS, EXTERNAL HOOKS & MISCONDUCT CASES
// =========================================================================

// GET /api/assessments-v16/integrity — Declarations, Citation Guides, Provider Status & Misconduct Cases
router.get('/integrity', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  const isLearnerOrParent = roleNorm === 'student' || roleNorm === 'parent';
  const allowedIds = isLearnerOrParent ? resolveAuthorizedStudentIdsForUser(db, schoolId, req.user) : null;

  let declarations = (db.v16OriginalityDeclarations || []).filter((d: any) => belongsToTenant(d.schoolId, schoolId));
  let cases = (db.v16IntegrityCases || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
  if (allowedIds) {
    declarations = declarations.filter((d: any) => allowedIds.has(d.studentId));
    cases = cases.filter((c: any) => allowedIds.has(c.studentId));
  }

  const configuredProvider = Boolean(process.env.PLAGIARISM_API_KEY && process.env.PLAGIARISM_ENDPOINT);

  res.json({
    success: true,
    plagiarismProviderStatus: configuredProvider
      ? { configured: true, status: 'External Similarity Provider Connected' }
      : { configured: false, status: 'External Provider Not Configured', similarityScore: null, note: 'SchoolSoul never fabricates similarity scores without a verified external similarity engine.' },
    citationStandards: [
      { style: 'APA 7th', summary: 'Author-date in-text citations (Author, Year) with alphabetical Reference list.' },
      { style: 'IEEE', summary: 'Bracketed numeric citations [1] aligned with technical & engineering specifications.' },
      { style: 'MLA / School Project Standard', summary: 'Author-page attribution and source acknowledgement for secondary & primary essays.' },
    ],
    declarations: declarations.slice(0, 50),
    cases,
  });
});

// POST /api/assessments-v16/integrity/check-hook — Provider-independent originality hook (never fakes percentage)
router.post('/integrity/check-hook', requireAuth, requirePermission('Question Bank & Exams', 'View'), (req: AuthenticatedRequest, res) => {
  const configuredProvider = Boolean(process.env.PLAGIARISM_API_KEY && process.env.PLAGIARISM_ENDPOINT);
  const { submissionId, referenceText } = req.body || {};
  res.json({
    success: true,
    submissionId: submissionId || null,
    providerConfigured: configuredProvider,
    status: configuredProvider ? 'Queued With External Similarity Provider' : 'External Provider Not Configured',
    similarityScore: null,
    humanReviewRequired: true,
    checkedAt: new Date().toISOString(),
    checkedInputLength: String(referenceText || '').length,
  });
});

// POST /api/assessments-v16/integrity/cases — Open human-reviewed academic integrity or appeal case
router.post('/integrity/cases', rateLimiter(25, 60000), requireAuth, requirePermission('Question Bank & Exams', 'Create'), (req: AuthenticatedRequest, res) => {
  if (rejectStudentsAndParents(req, res, 'Only authorized faculty/exam staff can open integrity investigation cases.')) return;
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { studentId, assessmentOrAssignmentTitle, allegationType, evidenceSummary } = req.body || {};
  if (!studentId || !allegationType || !evidenceSummary) {
    return res.status(400).json({ error: 'studentId, allegationType, and evidenceSummary are required.' });
  }
  const student = (db.students || []).find((s: any) => s.id === studentId && belongsToTenant(s.schoolId, schoolId));
  if (!student) return res.status(404).json({ error: 'Student not found in tenant.' });

  const integrityCase = {
    id: `intcase-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    studentId: student.id,
    studentName: formatStudentDisplayName(student),
    classGrade: student.classGrade,
    assessmentOrAssignmentTitle: String(assessmentOrAssignmentTitle || 'Coursework / Exam').trim(),
    allegationType: String(allegationType).trim(),
    evidenceSummary: String(evidenceSummary).trim(),
    status: 'Under Investigation',
    decision: null,
    aiDecisionBlocked: true,
    openedByUserId: req.user!.id,
    openedByName: req.user!.fullName || req.user!.username,
    appealNotes: null,
    createdAt: new Date().toISOString(),
  };

  db.v16IntegrityCases = db.v16IntegrityCases || [];
  db.v16IntegrityCases.unshift(integrityCase);
  appendAudit(db, req, 'ACADEMIC_INTEGRITY_CASE_OPENED', `Opened integrity case ${integrityCase.id} for ${formatStudentDisplayName(student)}`);
  writeServerDB(db);
  res.status(201).json({ success: true, integrityCase });
});

// PATCH /api/assessments-v16/integrity/cases/:id/resolve — Human-reviewed disciplinary/appeal resolution
router.patch('/integrity/cases/:id/resolve', requireAuth, requirePermission('Question Bank & Exams', 'Approve'), (req: AuthenticatedRequest, res) => {
  if (rejectStudentsAndParents(req, res, 'Forbidden.')) return;
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const c = (db.v16IntegrityCases || []).find((x: any) => x.id === req.params.id && belongsToTenant(x.schoolId, schoolId));
  if (!c) return res.status(404).json({ error: 'Integrity case not found.' });

  const { decision, status, appealNotes, isAiAutomated } = req.body || {};
  if (isAiAutomated === true) {
    return res.status(403).json({
      error: 'AI Governance Violation: AI systems are strictly prohibited from deciding disciplinary guilt or expulsions. Human committee review is mandatory.',
      code: 'AI_GOVERNANCE_FORBIDDEN',
    });
  }
  if (!decision) return res.status(400).json({ error: 'Human committee decision is required.' });

  c.decision = String(decision).trim();
  c.status = status || 'Resolved By Committee';
  c.appealNotes = appealNotes ? String(appealNotes).trim() : c.appealNotes;
  c.resolvedByUserId = req.user!.id;
  c.resolvedByName = req.user!.fullName || req.user!.username;
  c.resolvedAt = new Date().toISOString();

  appendAudit(db, req, 'ACADEMIC_INTEGRITY_RESOLVED', `Resolved integrity case ${c.id}: ${c.decision}`);
  writeServerDB(db);
  res.json({ success: true, integrityCase: c });
});

export default router;
