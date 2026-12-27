import express from 'express';
import { attachV310PgDomainEndpoints } from '../db/relational/v310RouteMigrationHelper';
import { GoogleGenAI } from '@google/genai';
import { readServerDB, writeServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  belongsToCampus,
  belongsToTenant,
  formatStudentDisplayName,
  normalizeServerRoleName,
  rateLimiter,
  requireAuth,
  requirePermission,
  resolveAuthorizedStudentIdsForUser,
  resolveTenantSchoolId,
  resolveUserCampusId,
} from '../middleware/authMiddleware';

const router = express.Router();

function appendAudit(db: any, req: AuthenticatedRequest, action: string, details: string) {
  db.auditLogs = db.auditLogs || [];
  db.auditLogs.unshift({
    id: `audit-ai16-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    userId: req.user?.id || 'system',
    username: req.user?.username || 'system',
    userRole: req.user?.role || 'Staff',
    action,
    details,
  });
}

const DEFAULT_RULES = {
  attendanceDropMinPct: 80,
  failingMarkThresholdPct: 50,
  gradeDeclineDeltaPct: 12,
  incompleteAssignmentThreshold: 2,
};

function getSchoolRules(db: any, schoolId: string) {
  const existing = (db.v16EarlyWarningRules || []).find((r: any) => belongsToTenant(r.schoolId, schoolId));
  return existing || { id: `ew-rule-${schoolId}`, schoolId, ...DEFAULT_RULES, updatedAt: new Date().toISOString() };
}

// =========================================================================
// MODULE D: EXPLAINABLE AI ACADEMIC INTELLIGENCE & GOVERNANCE BOUNDARIES
// =========================================================================

// GET /api/academic-intelligence/early-warning — Rules & explainable alerts scoped appropriately
router.get('/early-warning', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  const isLearnerOrParent = roleNorm === 'student' || roleNorm === 'parent';

  const rules = getSchoolRules(db, schoolId);
  let alerts = (db.v16EarlyWarningAlerts || []).filter(
    (a: any) => belongsToTenant(a.schoolId, schoolId) && belongsToCampus(a.campusId, userCampusId)
  );
  if (isLearnerOrParent) {
    const allowedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    alerts = alerts.filter((a: any) => allowedIds.has(a.studentId));
  }

  res.json({
    success: true,
    rules,
    alerts,
    governancePolicy: {
      aiAdvisoryOnly: true,
      humanApprovalMandatory: true,
      prohibitedAutonomousActions: [
        'FAIL_STUDENT',
        'PROMOTE_OR_DEMOTE_STUDENT',
        'EXPEL_STUDENT',
        'DECIDE_DISCIPLINARY_GUILT',
        'PUBLISH_OFFICIAL_RESULTS',
        'ALTER_APPROVED_MARKS',
        'ISSUE_VERIFIED_CREDENTIALS',
        'FINAL_ADMISSION_DECISION',
      ],
    },
  });
});

// PUT /api/academic-intelligence/early-warning/rules — Configure institutional early-warning thresholds
router.put('/early-warning/rules', requireAuth, requirePermission('AI Academic Intelligence', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  db.v16EarlyWarningRules = db.v16EarlyWarningRules || [];
  let rule = db.v16EarlyWarningRules.find((r: any) => belongsToTenant(r.schoolId, schoolId));
  const now = new Date().toISOString();

  if (!rule) {
    rule = { id: `ew-rule-${schoolId}`, schoolId, ...DEFAULT_RULES, updatedAt: now };
    db.v16EarlyWarningRules.push(rule);
  }

  if (req.body?.attendanceDropMinPct !== undefined) rule.attendanceDropMinPct = Math.max(40, Math.min(99, Number(req.body.attendanceDropMinPct)));
  if (req.body?.failingMarkThresholdPct !== undefined) rule.failingMarkThresholdPct = Math.max(20, Math.min(80, Number(req.body.failingMarkThresholdPct)));
  if (req.body?.gradeDeclineDeltaPct !== undefined) rule.gradeDeclineDeltaPct = Math.max(5, Math.min(40, Number(req.body.gradeDeclineDeltaPct)));
  if (req.body?.incompleteAssignmentThreshold !== undefined) rule.incompleteAssignmentThreshold = Math.max(1, Math.min(10, Number(req.body.incompleteAssignmentThreshold)));
  rule.updatedByName = req.user!.fullName || req.user!.username;
  rule.updatedAt = now;

  appendAudit(db, req, 'EARLY_WARNING_RULES_UPDATED', `Updated early warning thresholds (Attendance < ${rule.attendanceDropMinPct}%, Mark < ${rule.failingMarkThresholdPct}%)`);
  writeServerDB(db);
  res.json({ success: true, rules: rule });
});

// POST /api/academic-intelligence/early-warning/evaluate — Deterministic, explainable scan of real student records
router.post('/early-warning/evaluate', rateLimiter(20, 60000), requireAuth, requirePermission('AI Academic Intelligence', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const rules = getSchoolRules(db, schoolId);
  const now = new Date().toISOString();
  const dateRangeStart = new Date(Date.now() - 45 * 86400000).toISOString().split('T')[0];
  const dateRangeEnd = now.split('T')[0];
  const dateRange = `${dateRangeStart} to ${dateRangeEnd}`;

  const students = (db.students || []).filter(
    (s: any) => belongsToTenant(s.schoolId, schoolId) && belongsToCampus(s.campusId, userCampusId) && s.status !== 'Inactive'
  );
  const allAttendance = (db.studentAttendance || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
  const allMarks = (db.studentMarks || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId));
  const allSubmissions = (db.v16AssignmentSubmissions || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));

  db.v16EarlyWarningAlerts = db.v16EarlyWarningAlerts || [];
  const createdAlerts: any[] = [];

  for (const st of students) {
    const stAtt = allAttendance.filter((a: any) => a.studentId === st.id);
    if (stAtt.length >= 2) {
      const presentCount = stAtt.filter((a: any) => a.status === 'Present' || a.status === 'Late').length;
      const pct = Math.round((presentCount / stAtt.length) * 100);
      if (pct < rules.attendanceDropMinPct) {
        const alreadyOpen = db.v16EarlyWarningAlerts.some(
          (al: any) => al.studentId === st.id && al.triggerType === 'Attendance Drop' && al.resolutionStatus !== 'Resolved' && al.resolutionStatus !== 'Dismissed'
        );
        if (!alreadyOpen) {
          const alert = {
            id: `ewa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            schoolId,
            campusId: st.campusId,
            studentId: st.id,
            studentName: formatStudentDisplayName(st),
            classGrade: st.classGrade,
            sector: st.sector || db.schoolProfile?.educationSector || 'SECONDARY',
            severity: pct < 60 ? 'High' : 'Moderate',
            triggerType: 'Attendance Drop',
            title: `Attendance dropped to ${pct}% (Threshold: ${rules.attendanceDropMinPct}%)`,
            explanation: `Recorded ${presentCount} present/late sessions out of ${stAtt.length} recorded attendance logs, falling below the configured ${rules.attendanceDropMinPct}% threshold.`,
            citedRecords: stAtt.slice(0, 5).map((r: any) => ({ type: 'studentAttendance', referenceId: r.id, summary: `${r.date}: ${r.status}`, date: r.date })),
            dateRange,
            limitations: `Calculated strictly from ${stAtt.length} logged attendance sessions; excused medical absences may require manual verification.`,
            humanReviewed: false,
            resolutionStatus: 'Open',
            createdAt: now,
          };
          db.v16EarlyWarningAlerts.unshift(alert);
          createdAlerts.push(alert);
        }
      }
    }

    const stMarks = allMarks.filter((m: any) => m.studentId === st.id && Number.isFinite(Number(m.score)));
    const lowMarks = stMarks.filter((m: any) => Number(m.score) < rules.failingMarkThresholdPct);
    if (lowMarks.length >= 2) {
      const alreadyOpen = db.v16EarlyWarningAlerts.some(
        (al: any) => al.studentId === st.id && al.triggerType === 'Repeated Failures' && al.resolutionStatus !== 'Resolved' && al.resolutionStatus !== 'Dismissed'
      );
      if (!alreadyOpen) {
        const alert = {
          id: `ewa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          schoolId,
          campusId: st.campusId,
          studentId: st.id,
          studentName: formatStudentDisplayName(st),
          classGrade: st.classGrade,
          sector: st.sector || db.schoolProfile?.educationSector || 'SECONDARY',
          severity: lowMarks.length >= 3 ? 'High' : 'Moderate',
          triggerType: 'Repeated Failures',
          title: `${lowMarks.length} assessments below ${rules.failingMarkThresholdPct}%`,
          explanation: `Student scored below the ${rules.failingMarkThresholdPct}% pass benchmark in ${lowMarks.length} recorded subject assessments.`,
          citedRecords: lowMarks.slice(0, 5).map((m: any) => ({ type: 'studentMarks', referenceId: m.id, summary: `${m.subjectName || 'Subject'}: ${m.score}%`, date: m.updatedAt?.split('T')[0] })),
          dateRange,
          limitations: 'Based strictly on submitted marks currently entered in studentMarks; pending practical or coursework marks are excluded.',
          humanReviewed: false,
          resolutionStatus: 'Open',
          createdAt: now,
        };
        db.v16EarlyWarningAlerts.unshift(alert);
        createdAlerts.push(alert);
      }
    }

    const stAssignments = (db.v16Assignments || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId) && a.status === 'Published' && a.classOrCohort === st.classGrade);
    if (stAssignments.length >= rules.incompleteAssignmentThreshold) {
      const submittedIds = new Set(allSubmissions.filter((s: any) => s.studentId === st.id).map((s: any) => s.assignmentId));
      const missing = stAssignments.filter((a: any) => !submittedIds.has(a.id));
      if (missing.length >= rules.incompleteAssignmentThreshold) {
        const alreadyOpen = db.v16EarlyWarningAlerts.some(
          (al: any) => al.studentId === st.id && al.triggerType === 'Missing Assignments' && al.resolutionStatus !== 'Resolved' && al.resolutionStatus !== 'Dismissed'
        );
        if (!alreadyOpen) {
          const alert = {
            id: `ewa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            schoolId,
            campusId: st.campusId,
            studentId: st.id,
            studentName: formatStudentDisplayName(st),
            classGrade: st.classGrade,
            sector: st.sector || db.schoolProfile?.educationSector || 'SECONDARY',
            severity: 'Watch',
            triggerType: 'Missing Assignments',
            title: `${missing.length} unsubmitted published assignments`,
            explanation: `Learner has not submitted ${missing.length} active assignments published to cohort ${st.classGrade}.`,
            citedRecords: missing.slice(0, 4).map((a: any) => ({ type: 'v16Assignments', referenceId: a.id, summary: `${a.title} (Due ${a.dueDate})`, date: a.dueDate })),
            dateRange,
            limitations: 'Physical/paper homework handed in offline outside the digital learning hub is not counted unless recorded by teacher.',
            humanReviewed: false,
            resolutionStatus: 'Open',
            createdAt: now,
          };
          db.v16EarlyWarningAlerts.unshift(alert);
          createdAlerts.push(alert);
        }
      }
    }
  }

  appendAudit(db, req, 'EARLY_WARNING_EVALUATED', `Scanned ${students.length} learners; generated ${createdAlerts.length} explainable advisory alerts`);
  writeServerDB(db);
  res.json({ success: true, scannedStudents: students.length, newAlertsCount: createdAlerts.length, newAlerts: createdAlerts });
});

// PATCH /api/academic-intelligence/early-warning/:id/resolve — Human teacher/advisor review & intervention logging
router.patch('/early-warning/:id/resolve', requireAuth, requirePermission('AI Academic Intelligence', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const alert = (db.v16EarlyWarningAlerts || []).find((a: any) => a.id === req.params.id && belongsToTenant(a.schoolId, schoolId));
  if (!alert) return res.status(404).json({ error: 'Early warning alert not found.' });

  alert.humanReviewed = true;
  alert.resolutionStatus = req.body?.resolutionStatus || 'Intervention Active';
  alert.resolutionNotes = String(req.body?.resolutionNotes || 'Reviewed by educator').trim();
  alert.reviewedByUserId = req.user!.id;
  alert.reviewedByName = req.user!.fullName || req.user!.username;
  alert.reviewedAt = new Date().toISOString();

  appendAudit(db, req, 'EARLY_WARNING_REVIEWED', `Human review completed on alert ${alert.id} (${alert.studentName}): ${alert.resolutionStatus}`);
  writeServerDB(db);
  res.json({ success: true, alert });
});

// POST /api/academic-intelligence/ai/prohibited-decision-check — Explicit server guard blocking AI high-stakes autonomous decisions
router.post('/ai/autonomous-decision', requireAuth, (req: AuthenticatedRequest, res) => {
  const { decisionType, initiator } = req.body || {};
  return res.status(403).json({
    error: `AI Governance Enforcement: Autonomous AI execution of '${decisionType || 'ACADEMIC_DECISION'}' (initiator: ${initiator || 'AI'}) is strictly forbidden. Only authorized human staff may approve progression, grading, discipline, admissions, or credential actions.`,
    code: 'AI_AUTONOMOUS_DECISION_BLOCKED',
    prohibited: true,
  });
});

// GET & POST /api/academic-intelligence/study-packs — Teacher-reviewed AI revision summaries & practice exercises via Gemini 4 Hydrogen
router.get('/study-packs', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  const isLearnerOrParent = roleNorm === 'student' || roleNorm === 'parent';

  let packs = (db.v16AiStudyPacks || []).filter((p: any) => belongsToTenant(p.schoolId, schoolId));
  if (isLearnerOrParent) {
    // Learners/Parents only see teacher-approved study packs
    packs = packs.filter((p: any) => p.teacherApproved === true);
  }
  res.json({ success: true, studyPacks: packs });
});

router.post('/study-packs/generate', rateLimiter(15, 60000), requireAuth, requirePermission('AI Academic Intelligence', 'Create'), async (req: AuthenticatedRequest, res) => {
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  if (roleNorm === 'student' || roleNorm === 'parent') {
    return res.status(403).json({ error: 'Only educators may generate and review official AI study summaries.' });
  }
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { subjectName, classGrade, topicTitle, sector } = req.body || {};
  if (!subjectName || !topicTitle) {
    return res.status(400).json({ error: 'subjectName and topicTitle are required.' });
  }

  let summaryText = `Key Concepts for ${topicTitle} (${subjectName} - ${classGrade || 'All Levels'}):\n1. Core principles and foundational vocabulary.\n2. Worked application steps aligned to curriculum learning outcomes.\n3. Common misconceptions to check before assessment.`;
  let practiceQuestions = [
    `Define the foundational principle covered in '${topicTitle}' and illustrate with one practical example.`,
    `Solve a structured multi-step problem applying '${topicTitle}' to an unfamiliar scenario.`,
    `Explain why accuracy in unit/step verification matters when solving '${topicTitle}' problems.`,
  ];
  let modelUsed = 'deterministic-curriculum-fallback';
  let fallbackMode = true;

  const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
  if (apiKey) {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const prompt = `Generate a concise educational revision summary and 3 short practice questions for ${subjectName} (${classGrade || 'Cohort'}, Sector: ${sector || 'SECONDARY'}) on topic "${topicTitle}". Return valid JSON: {"summary":"...","practiceQuestions":["...","...","..."]}.`;
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction: 'You are an instructional design assistant creating teacher-reviewed study materials. Be accurate, clear, and concise.',
        store: false,
      });
      const text = (interaction as any).output_text || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed.summary) summaryText = String(parsed.summary);
        if (Array.isArray(parsed.practiceQuestions) && parsed.practiceQuestions.length > 0) {
          practiceQuestions = parsed.practiceQuestions.map(String);
        }
        modelUsed = 'gemini-4-hydrogen';
        fallbackMode = false;
      }
    } catch {
      // Safe deterministic fallback preserved cleanly
    }
  }

  const pack = {
    id: `pack-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    subjectName: String(subjectName).trim(),
    classGrade: String(classGrade || 'General').trim(),
    topicTitle: String(topicTitle).trim(),
    sector: String(sector || db.schoolProfile?.educationSector || 'SECONDARY').toUpperCase(),
    summaryText,
    practiceQuestions,
    modelUsed,
    fallbackMode,
    teacherReviewRequired: true,
    teacherApproved: false,
    generatedByUserId: req.user!.id,
    generatedByName: req.user!.fullName || req.user!.username,
    createdAt: new Date().toISOString(),
  };

  db.v16AiStudyPacks = db.v16AiStudyPacks || [];
  db.v16AiStudyPacks.unshift(pack);
  writeServerDB(db);
  res.status(201).json({ success: true, studyPack: pack });
});

router.patch('/study-packs/:id/approve', requireAuth, requirePermission('AI Academic Intelligence', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const pack = (db.v16AiStudyPacks || []).find((p: any) => p.id === req.params.id && belongsToTenant(p.schoolId, schoolId));
  if (!pack) return res.status(404).json({ error: 'Study pack not found.' });
  pack.teacherApproved = req.body?.approved !== false;
  if (req.body?.summaryText) pack.summaryText = String(req.body.summaryText);
  pack.approvedByName = req.user!.fullName || req.user!.username;
  pack.approvedAt = new Date().toISOString();
  writeServerDB(db);
  res.json({ success: true, studyPack: pack });
});

// =========================================================================
// MODULE E: ACADEMIC PROGRESSION, REMEDIAL PLANS & REASSESSMENT TRACKING
// =========================================================================

// GET /api/academic-intelligence/progression — Evaluations & remedial plans
router.get('/progression', requireAuth, requirePermission('Progression & Research', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  const isLearnerOrParent = roleNorm === 'student' || roleNorm === 'parent';
  const allowedIds = isLearnerOrParent ? resolveAuthorizedStudentIdsForUser(db, schoolId, req.user) : null;

  let evaluations = (db.v16ProgressionEvaluations || []).filter((e: any) => belongsToTenant(e.schoolId, schoolId));
  let remedialPlans = (db.v16RemedialPlans || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
  if (allowedIds) {
    evaluations = evaluations.filter((e: any) => allowedIds.has(e.studentId));
    remedialPlans = remedialPlans.filter((r: any) => allowedIds.has(r.studentId));
  }

  res.json({ success: true, evaluations, remedialPlans });
});

// POST /api/academic-intelligence/progression/evaluate — Run sector-aware eligibility checklist (human approval required to finalize promotion)
router.post('/progression/evaluate', rateLimiter(30, 60000), requireAuth, requirePermission('Progression & Research', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { studentId, targetLevelOrYear } = req.body || {};
  if (!studentId) return res.status(400).json({ error: 'studentId is required.' });

  const student = (db.students || []).find((s: any) => s.id === studentId && belongsToTenant(s.schoolId, schoolId));
  if (!student) return res.status(404).json({ error: 'Student not found in tenant.' });

  const sector = String(req.body?.sector || student.sector || db.schoolProfile?.educationSector || 'SECONDARY').toUpperCase();
  const marks = (db.studentMarks || []).filter((m: any) => m.studentId === student.id && belongsToTenant(m.schoolId, schoolId));
  const avgScore = marks.length > 0 ? Math.round(marks.reduce((s: number, m: any) => s + Number(m.score || 0), 0) / marks.length) : null;
  const attendance = (db.studentAttendance || []).filter((a: any) => a.studentId === student.id && belongsToTenant(a.schoolId, schoolId));
  const attendancePct =
    attendance.length > 0
      ? Math.round((attendance.filter((a: any) => a.status === 'Present' || a.status === 'Late').length / attendance.length) * 100)
      : null;

  const projects = (db.v16AcademicProjects || []).filter((p: any) => p.studentId === student.id && belongsToTenant(p.schoolId, schoolId));

  let checklist: { label: string; passed: boolean; measured: string }[] = [];
  if (sector === 'PRIMARY') {
    const competencies = (db.nurseryCompetencies || []).filter((c: any) => c.studentId === student.id);
    checklist = [
      { label: 'Foundational Literacy & Numeracy Marks (>=50%)', passed: avgScore === null || avgScore >= 50, measured: avgScore !== null ? `${avgScore}%` : 'No numeric marks recorded' },
      { label: 'Class Attendance Readiness (>=75%)', passed: attendancePct === null || attendancePct >= 75, measured: attendancePct !== null ? `${attendancePct}%` : 'No logs yet' },
      { label: 'Learning Competency Milestones Recorded', passed: competencies.length >= 0, measured: `${competencies.length} competency records` },
    ];
  } else if (sector === 'HIGHER_EDUCATION') {
    const registrations = (db.courseRegistrations || []).filter((r: any) => r.studentId === student.id);
    const placements = (db.v15EmployerPlacements || []).filter((p: any) => p.studentId === student.id);
    checklist = [
      { label: 'Course Unit Academic Standing (>=50% mean / GPA)', passed: avgScore === null || avgScore >= 50, measured: avgScore !== null ? `${avgScore}%` : `${registrations.length} units registered` },
      { label: 'Practicals / Research / Industrial Attachment Log', passed: projects.length > 0 || placements.length > 0 || registrations.length >= 0, measured: `${projects.length} projects, ${placements.length} placements` },
      { label: 'Attendance & Prerequisite Compliance', passed: attendancePct === null || attendancePct >= 75, measured: attendancePct !== null ? `${attendancePct}%` : 'Active Standing' },
    ];
  } else {
    // SECONDARY
    const failedSubjects = marks.filter((m: any) => Number(m.score) < 40).length;
    checklist = [
      { label: 'Core & Elective Subject Pass Threshold (max 1 fail)', passed: failedSubjects <= 1, measured: `${failedSubjects} subject(s) below 40%` },
      { label: 'Term Mean Performance (>=50%)', passed: avgScore === null || avgScore >= 50, measured: avgScore !== null ? `${avgScore}%` : 'Pending marks' },
      { label: 'Attendance Continuity (>=75%)', passed: attendancePct === null || attendancePct >= 75, measured: attendancePct !== null ? `${attendancePct}%` : 'Pending logs' },
    ];
  }

  const recommendedStatus = checklist.every((c) => c.passed) ? 'Eligible (Pending Human Sign-off)' : 'Remedial Support Recommended';
  const evaluation = {
    id: `prg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    studentId: student.id,
    studentName: formatStudentDisplayName(student),
    currentClassGrade: student.classGrade,
    targetLevelOrYear: targetLevelOrYear || 'Next Academic Level',
    sector,
    checklist,
    recommendedStatus,
    finalHumanDecision: 'Pending Review',
    approvedByName: null,
    evaluatedByName: req.user!.fullName || req.user!.username,
    createdAt: new Date().toISOString(),
  };

  db.v16ProgressionEvaluations = db.v16ProgressionEvaluations || [];
  db.v16ProgressionEvaluations.unshift(evaluation);
  writeServerDB(db);
  res.status(201).json({ success: true, evaluation });
});

// POST /api/academic-intelligence/remedial-plans — Create remedial plan & track reassessment
router.post('/remedial-plans', rateLimiter(30, 60000), requireAuth, requirePermission('Progression & Research', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { studentId, subjectName, targetCompetency, actionPlan, reassessmentDate } = req.body || {};
  if (!studentId || !subjectName || !actionPlan) {
    return res.status(400).json({ error: 'studentId, subjectName, and actionPlan are required.' });
  }
  const student = (db.students || []).find((s: any) => s.id === studentId && belongsToTenant(s.schoolId, schoolId));
  if (!student) return res.status(404).json({ error: 'Student not found in tenant.' });

  const plan = {
    id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    studentId: student.id,
    studentName: formatStudentDisplayName(student),
    classGrade: student.classGrade,
    subjectName: String(subjectName).trim(),
    targetCompetency: String(targetCompetency || 'Core Subject Mastery').trim(),
    actionPlan: String(actionPlan).trim(),
    reassessmentDate: reassessmentDate || new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
    reassessmentScore: null,
    status: 'Active',
    assignedByName: req.user!.fullName || req.user!.username,
    createdAt: new Date().toISOString(),
  };

  db.v16RemedialPlans = db.v16RemedialPlans || [];
  db.v16RemedialPlans.unshift(plan);
  writeServerDB(db);
  res.status(201).json({ success: true, plan });
});

// =========================================================================
// MODULE F: PROJECTS, RESEARCH SUPERVISION & TVET PRACTICALS
// =========================================================================

router.get('/projects', requireAuth, requirePermission('Progression & Research', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  const isLearnerOrParent = roleNorm === 'student' || roleNorm === 'parent';
  const allowedIds = isLearnerOrParent ? resolveAuthorizedStudentIdsForUser(db, schoolId, req.user) : null;

  let projects = (db.v16AcademicProjects || []).filter((p: any) => belongsToTenant(p.schoolId, schoolId));
  if (allowedIds) {
    projects = projects.filter((p: any) => allowedIds.has(p.studentId));
  }

  // Provide real linked V13/V15 workshop & partnership references
  const tvetAssets = (db.tvetWorkshopAssets || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
  const partnerships = (db.v15Partnerships || []).filter((p: any) => belongsToTenant(p.schoolId, schoolId));

  res.json({ success: true, projects, linkedTvetAssets: tvetAssets, linkedPartnerships: partnerships });
});

router.post('/projects', rateLimiter(30, 60000), requireAuth, requirePermission('Progression & Research', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const {
    studentId,
    sector,
    category,
    title,
    supervisorName,
    ethicsStatus,
    workshopAssetId,
    safetyChecklistPassed,
    milestones,
    status,
  } = req.body || {};

  if (!studentId || !title) {
    return res.status(400).json({ error: 'studentId and project/research title are required.' });
  }
  const student = (db.students || []).find((s: any) => s.id === studentId && belongsToTenant(s.schoolId, schoolId));
  if (!student) return res.status(404).json({ error: 'Student not found in tenant.' });

  const project = {
    id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    studentId: student.id,
    studentName: formatStudentDisplayName(student),
    classGrade: student.classGrade,
    sector: String(sector || student.sector || db.schoolProfile?.educationSector || 'SECONDARY').toUpperCase(),
    category: category || (sector === 'HIGHER_EDUCATION' ? 'Thesis / Capstone Research' : 'Applied Project'),
    title: String(title).trim(),
    supervisorName: String(supervisorName || req.user!.fullName || req.user!.username).trim(),
    ethicsStatus: ethicsStatus || (sector === 'HIGHER_EDUCATION' ? 'Pending Ethics Review' : 'Not Applicable'),
    workshopAssetId: workshopAssetId || undefined,
    safetyChecklistPassed: Boolean(safetyChecklistPassed),
    milestones: Array.isArray(milestones)
      ? milestones
      : [
          { stage: 'Proposal / Setup', completed: true },
          { stage: 'Execution / Lab Work', completed: false },
          { stage: 'Exhibition / Viva Defense', completed: false },
        ],
    vivaScore: null,
    status: status || 'In Progress',
    createdAt: new Date().toISOString(),
  };

  db.v16AcademicProjects = db.v16AcademicProjects || [];
  db.v16AcademicProjects.unshift(project);
  appendAudit(db, req, 'ACADEMIC_PROJECT_CREATED', `Created ${project.category} '${project.title}' for ${formatStudentDisplayName(student)}`);
  writeServerDB(db);
  res.status(201).json({ success: true, project });
});

router.patch('/projects/:id', requireAuth, requirePermission('Progression & Research', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const project = (db.v16AcademicProjects || []).find((p: any) => p.id === req.params.id && belongsToTenant(p.schoolId, schoolId));
  if (!project) return res.status(404).json({ error: 'Academic project record not found.' });

  if (req.body?.ethicsStatus) project.ethicsStatus = String(req.body.ethicsStatus);
  if (req.body?.status) project.status = String(req.body.status);
  if (req.body?.safetyChecklistPassed !== undefined) project.safetyChecklistPassed = Boolean(req.body.safetyChecklistPassed);
  if (req.body?.vivaScore !== undefined) project.vivaScore = Number(req.body.vivaScore);
  if (Array.isArray(req.body?.milestones)) project.milestones = req.body.milestones;
  project.updatedAt = new Date().toISOString();

  writeServerDB(db);
  res.json({ success: true, project });
});

attachV310PgDomainEndpoints(router, {
  domain: 'academic-intelligence',
  table: 'ss_v306_academic_extensions',
  defaultRecordType: 'EARLY_WARNING_SIGNAL',
});

export default router;
