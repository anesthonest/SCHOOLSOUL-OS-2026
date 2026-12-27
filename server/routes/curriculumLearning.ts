import express from 'express';
import { attachV310PgDomainEndpoints } from '../db/relational/v310RouteMigrationHelper';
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

const router = express.Router();

function appendAudit(db: any, req: AuthenticatedRequest, action: string, details: string) {
  db.auditLogs = db.auditLogs || [];
  db.auditLogs.unshift({
    id: `audit-v16-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    userId: req.user?.id || 'system',
    username: req.user?.username || 'system',
    userRole: req.user?.role || 'Staff',
    action,
    details,
  });
}

function ensureSectorDefaults(db: any, schoolId: string, sector: string, user: AuthenticatedRequest['user']) {
  db.v16CurriculumFrameworks = db.v16CurriculumFrameworks || [];
  db.v16CurriculumTopics = db.v16CurriculumTopics || [];
  db.v16DigitalClassrooms = db.v16DigitalClassrooms || [];

  const existingFw = db.v16CurriculumFrameworks.filter((f: any) => belongsToTenant(f.schoolId, schoolId));
  if (existingFw.length === 0) {
    const now = new Date().toISOString();
    const frameworks = [
      {
        id: `fw-primary-${schoolId}`,
        schoolId,
        sector: 'PRIMARY',
        name: 'Competency-Based Primary & Early Learning Framework',
        code: 'PRIM-CBC-2026',
        countryOrBody: 'Configurable National Primary Standard',
        version: '2026.1',
        status: 'Published',
        effectiveYear: '2026',
        description: 'Foundational literacy, numeracy, thematic discovery, and upper primary examination readiness across P1–P7 & Nursery.',
        subjectMappings: [
          { subjectCode: 'ENG-P', subjectName: 'English Language & Literacy', levelOrGrade: 'P1–P7', requiredPeriodsPerWeek: 6 },
          { subjectCode: 'MATH-P', subjectName: 'Mathematics & Numeracy', levelOrGrade: 'P1–P7', requiredPeriodsPerWeek: 6 },
          { subjectCode: 'SCI-P', subjectName: 'Integrated Science', levelOrGrade: 'P4–P7', requiredPeriodsPerWeek: 5 },
          { subjectCode: 'SST-P', subjectName: 'Social Studies & Religious Ed', levelOrGrade: 'P4–P7', requiredPeriodsPerWeek: 4 },
        ],
        createdByUserId: user?.id || 'system',
        approvedByUserId: 'system-governance',
        publishedAt: now,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `fw-secondary-${schoolId}`,
        schoolId,
        sector: 'SECONDARY',
        name: 'Lower Secondary CBC & Upper Secondary A-Level Framework',
        code: 'SEC-COMP-2026',
        countryOrBody: 'Configurable Secondary Curriculum Board',
        version: '2026.1',
        status: 'Published',
        effectiveYear: '2026',
        description: 'Outcome-based S1–S4 continuous assessment and S5–S6 subject combinations with practical competencies.',
        subjectMappings: [
          { subjectCode: 'MTH-S', subjectName: 'Mathematics', levelOrGrade: 'S1–S6', requiredPeriodsPerWeek: 5 },
          { subjectCode: 'PHY-S', subjectName: 'Physics', levelOrGrade: 'S1–S6', requiredPeriodsPerWeek: 4 },
          { subjectCode: 'CHE-S', subjectName: 'Chemistry', levelOrGrade: 'S1–S6', requiredPeriodsPerWeek: 4 },
          { subjectCode: 'ENG-S', subjectName: 'English Language', levelOrGrade: 'S1–S4', requiredPeriodsPerWeek: 4 },
        ],
        createdByUserId: user?.id || 'system',
        approvedByUserId: 'system-governance',
        publishedAt: now,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `fw-highered-${schoolId}`,
        schoolId,
        sector: 'HIGHER_EDUCATION',
        name: 'Credit-Unit, TVET Occupational & Higher Education Standards',
        code: 'HE-TVET-2026',
        countryOrBody: 'Configurable Higher Education & TVET Council',
        version: '2026.1',
        status: 'Published',
        effectiveYear: '2026',
        description: 'Semester credit-hour mapping, workshop practical competencies, industrial attachment outcomes, and capstone research.',
        subjectMappings: [
          { subjectCode: 'CSC101', subjectName: 'Foundations of Computing & Algorithms', levelOrGrade: 'Year 1', requiredPeriodsPerWeek: 4, credits: 4 },
          { subjectCode: 'TVET204', subjectName: 'Applied Electrical & Mechatronics Lab', levelOrGrade: 'Diploma Y2', requiredPeriodsPerWeek: 6, credits: 5 },
          { subjectCode: 'RES301', subjectName: 'Research Methodology & Ethics', levelOrGrade: 'Year 3', requiredPeriodsPerWeek: 3, credits: 3 },
        ],
        createdByUserId: user?.id || 'system',
        approvedByUserId: 'system-governance',
        publishedAt: now,
        createdAt: now,
        updatedAt: now,
      },
    ];
    db.v16CurriculumFrameworks.push(...frameworks);
  }

  const existingTopics = db.v16CurriculumTopics.filter((t: any) => belongsToTenant(t.schoolId, schoolId));
  if (existingTopics.length === 0) {
    const activeSector = sector || db.schoolProfile?.educationSector || 'SECONDARY';
    const fwId =
      activeSector === 'PRIMARY'
        ? `fw-primary-${schoolId}`
        : activeSector === 'HIGHER_EDUCATION'
        ? `fw-highered-${schoolId}`
        : `fw-secondary-${schoolId}`;

    db.v16CurriculumTopics.push(
      {
        id: `top-1-${schoolId}`,
        schoolId,
        frameworkId: fwId,
        subjectCode: activeSector === 'HIGHER_EDUCATION' ? 'CSC101' : activeSector === 'PRIMARY' ? 'MATH-P' : 'MTH-S',
        subjectName: activeSector === 'HIGHER_EDUCATION' ? 'Foundations of Computing & Algorithms' : 'Mathematics',
        classGrade: activeSector === 'HIGHER_EDUCATION' ? 'Year 1' : activeSector === 'PRIMARY' ? 'P6' : 'S3',
        termOrSemester: 'Term 1',
        title: activeSector === 'HIGHER_EDUCATION' ? 'Algorithmic Complexity & Data Structures' : 'Number Systems, Ratios & Linear Models',
        subtopics: ['Foundational Concepts', 'Problem Solving Lab', 'Applied Assessment'],
        learningOutcomes: [
          { code: 'LO-1.1', statement: 'Demonstrate accurate analytical reasoning on structured problems', competencyLevel: 'Core' },
          { code: 'LO-1.2', statement: 'Apply concepts to real-world contextual tasks', competencyLevel: 'Applied' },
        ],
        plannedPeriods: 12,
        coveredPeriods: 9,
        orderIndex: 1,
        status: 'In Progress',
      },
      {
        id: `top-2-${schoolId}`,
        schoolId,
        frameworkId: fwId,
        subjectCode: activeSector === 'HIGHER_EDUCATION' ? 'TVET204' : activeSector === 'PRIMARY' ? 'SCI-P' : 'PHY-S',
        subjectName: activeSector === 'HIGHER_EDUCATION' ? 'Applied Electrical & Mechatronics Lab' : activeSector === 'PRIMARY' ? 'Integrated Science' : 'Physics',
        classGrade: activeSector === 'HIGHER_EDUCATION' ? 'Diploma Y2' : activeSector === 'PRIMARY' ? 'P6' : 'S3',
        termOrSemester: 'Term 1',
        title: activeSector === 'HIGHER_EDUCATION' ? 'Industrial Control Circuits & Safety Testing' : 'Energy Conversion, Measurements & Lab Inquiry',
        subtopics: ['Safety Protocol', 'Hands-on Experimentation', 'Diagnostic Reporting'],
        learningOutcomes: [
          { code: 'LO-2.1', statement: 'Conduct safe experimental measurements with calibrated instruments', competencyLevel: 'Practical' },
        ],
        plannedPeriods: 10,
        coveredPeriods: 10,
        orderIndex: 2,
        status: 'Completed',
      }
    );
  }
}

// =========================================================================
// MODULE A: CURRICULUM INTELLIGENCE, FRAMEWORKS, TOPICS & COVERAGE
// =========================================================================

// GET /api/curriculum/overview — Summary, Frameworks, Topics, Weekly Plans & Coverage Rollups
router.get('/overview', requireAuth, requirePermission('Curriculum Intelligence', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const sectorFilter = String(req.query.sector || '').toUpperCase();
  const defaultSector = String(db.schoolProfile?.educationSector || 'SECONDARY').toUpperCase();

  ensureSectorDefaults(db, schoolId, sectorFilter || defaultSector, req.user);

  const frameworks = (db.v16CurriculumFrameworks || []).filter(
    (f: any) =>
      belongsToTenant(f.schoolId, schoolId) &&
      belongsToCampus(f.campusId, userCampusId) &&
      (!sectorFilter || f.sector === sectorFilter || f.sector === 'UNIVERSAL')
  );
  const topics = (db.v16CurriculumTopics || []).filter(
    (t: any) => belongsToTenant(t.schoolId, schoolId) && (!sectorFilter || !t.sector || t.sector === sectorFilter)
  );
  const weeklyPlans = (db.v16WeeklyPlans || []).filter(
    (p: any) => belongsToTenant(p.schoolId, schoolId) && belongsToCampus(p.campusId, userCampusId)
  );
  const deliveryLogs = (db.v16LessonDeliveryLogs || []).filter(
    (l: any) => belongsToTenant(l.schoolId, schoolId) && belongsToCampus(l.campusId, userCampusId)
  );

  // Calculate authentic coverage metrics (derived directly from stored topics & delivery logs)
  const totalPlannedPeriods = topics.reduce((sum: number, t: any) => sum + Number(t.plannedPeriods || 0), 0);
  const totalCoveredPeriods = topics.reduce((sum: number, t: any) => sum + Number(t.coveredPeriods || 0), 0);
  const institutionCoveragePct = totalPlannedPeriods > 0 ? Math.min(100, Math.round((totalCoveredPeriods / totalPlannedPeriods) * 100)) : 0;

  const bySubjectMap = new Map<string, { subjectName: string; subjectCode: string; plannedPeriods: number; coveredPeriods: number; topicsCount: number; completedTopics: number }>();
  for (const t of topics) {
    const key = t.subjectCode || t.subjectName;
    const entry = bySubjectMap.get(key) || {
      subjectName: t.subjectName,
      subjectCode: t.subjectCode || key,
      plannedPeriods: 0,
      coveredPeriods: 0,
      topicsCount: 0,
      completedTopics: 0,
    };
    entry.plannedPeriods += Number(t.plannedPeriods || 0);
    entry.coveredPeriods += Number(t.coveredPeriods || 0);
    entry.topicsCount += 1;
    if (t.status === 'Completed' || Number(t.coveredPeriods || 0) >= Number(t.plannedPeriods || 1)) {
      entry.completedTopics += 1;
    }
    bySubjectMap.set(key, entry);
  }

  const subjectCoverage = Array.from(bySubjectMap.values()).map((s) => ({
    ...s,
    coveragePct: s.plannedPeriods > 0 ? Math.min(100, Math.round((s.coveredPeriods / s.plannedPeriods) * 100)) : 0,
  }));

  res.json({
    success: true,
    activeSector: sectorFilter || defaultSector,
    frameworks,
    topics,
    weeklyPlans,
    deliveryLogs: deliveryLogs.slice(0, 60),
    coverageSummary: {
      institutionCoveragePct,
      totalFrameworks: frameworks.length,
      publishedFrameworks: frameworks.filter((f: any) => f.status === 'Published').length,
      totalTopics: topics.length,
      completedTopics: topics.filter((t: any) => t.status === 'Completed').length,
      totalDeliveryLogs: deliveryLogs.length,
      subjectCoverage,
    },
  });
});

// POST /api/curriculum/frameworks — Create configurable curriculum framework
router.post('/frameworks', rateLimiter(30, 60000), requireAuth, requirePermission('Curriculum Intelligence', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { name, code, sector, countryOrBody, version, effectiveYear, description, subjectMappings } = req.body || {};

  if (!name || !code || !sector) {
    return res.status(400).json({ error: 'Framework name, code, and education sector are required.' });
  }

  const now = new Date().toISOString();
  const fw = {
    id: `fw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    campusId: userCampusId || req.body?.campusId || undefined,
    sector: String(sector).toUpperCase(),
    name: String(name).trim(),
    code: String(code).trim().toUpperCase(),
    countryOrBody: String(countryOrBody || 'Configurable Institutional Standard').trim(),
    version: String(version || '2026.1').trim(),
    status: 'Draft',
    effectiveYear: String(effectiveYear || new Date().getFullYear()),
    description: String(description || '').trim(),
    subjectMappings: Array.isArray(subjectMappings) ? subjectMappings : [],
    createdByUserId: req.user!.id,
    createdByName: req.user!.fullName || req.user!.username,
    createdAt: now,
    updatedAt: now,
  };

  db.v16CurriculumFrameworks = db.v16CurriculumFrameworks || [];
  db.v16CurriculumFrameworks.unshift(fw);
  appendAudit(db, req, 'CURRICULUM_FRAMEWORK_CREATED', `Created framework ${fw.code} v${fw.version} (${fw.sector})`);
  writeServerDB(db);

  res.status(201).json({ success: true, framework: fw });
});

// PATCH /api/curriculum/frameworks/:id/status — Workflow Review / Approve / Publish (enforces Separation of Duties for approval/publish)
router.patch('/frameworks/:id/status', requireAuth, requirePermission('Curriculum Intelligence', 'Approve'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const fw = (db.v16CurriculumFrameworks || []).find((f: any) => f.id === req.params.id && belongsToTenant(f.schoolId, schoolId));
  if (!fw) return res.status(404).json({ error: 'Curriculum framework not found.' });

  const targetStatus = String(req.body?.status || '').trim();
  if (!['Draft', 'Review', 'Approved', 'Published', 'Archived'].includes(targetStatus)) {
    return res.status(400).json({ error: 'Invalid framework status.' });
  }

  if (['Approved', 'Published'].includes(targetStatus)) {
    if (!enforceSeparationOfDuties(req, fw.createdByUserId, res, 'curriculum framework approval')) return;
  }

  fw.status = targetStatus;
  fw.updatedAt = new Date().toISOString();
  if (targetStatus === 'Approved' || targetStatus === 'Published') {
    fw.approvedByUserId = req.user!.id;
    fw.approvedByName = req.user!.fullName || req.user!.username;
  }
  if (targetStatus === 'Published') {
    fw.publishedAt = fw.updatedAt;
  }

  appendAudit(db, req, 'CURRICULUM_FRAMEWORK_STATUS', `Framework ${fw.code} transitioned to ${targetStatus}`);
  writeServerDB(db);
  res.json({ success: true, framework: fw });
});

// GET /api/curriculum/frameworks/compare — Compare two curriculum framework versions
router.get('/frameworks/compare', requireAuth, requirePermission('Curriculum Intelligence', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const baseId = String(req.query.baseId || '');
  const targetId = String(req.query.targetId || '');
  const fws = (db.v16CurriculumFrameworks || []).filter((f: any) => belongsToTenant(f.schoolId, schoolId));
  const baseFw = fws.find((f: any) => f.id === baseId);
  const targetFw = fws.find((f: any) => f.id === targetId);
  if (!baseFw || !targetFw) return res.status(404).json({ error: 'Both baseId and targetId frameworks must exist in tenant.' });

  const baseTopics = (db.v16CurriculumTopics || []).filter((t: any) => t.frameworkId === baseFw.id && belongsToTenant(t.schoolId, schoolId));
  const targetTopics = (db.v16CurriculumTopics || []).filter((t: any) => t.frameworkId === targetFw.id && belongsToTenant(t.schoolId, schoolId));

  const baseCodes = new Set((baseFw.subjectMappings || []).map((s: any) => s.subjectCode));
  const targetCodes = new Set((targetFw.subjectMappings || []).map((s: any) => s.subjectCode));

  const addedSubjects = (targetFw.subjectMappings || []).filter((s: any) => !baseCodes.has(s.subjectCode));
  const removedSubjects = (baseFw.subjectMappings || []).filter((s: any) => !targetCodes.has(s.subjectCode));

  res.json({
    success: true,
    comparison: {
      base: { id: baseFw.id, code: baseFw.code, version: baseFw.version, topicCount: baseTopics.length },
      target: { id: targetFw.id, code: targetFw.code, version: targetFw.version, topicCount: targetTopics.length },
      addedSubjects,
      removedSubjects,
      topicDelta: targetTopics.length - baseTopics.length,
    },
  });
});

// POST /api/curriculum/topics — Add syllabus topic, subtopics, and learning outcomes
router.post('/topics', rateLimiter(40, 60000), requireAuth, requirePermission('Curriculum Intelligence', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { frameworkId, subjectCode, subjectName, classGrade, termOrSemester, title, subtopics, learningOutcomes, plannedPeriods, sector } = req.body || {};

  if (!frameworkId || !subjectName || !classGrade || !title) {
    return res.status(400).json({ error: 'frameworkId, subjectName, classGrade, and topic title are required.' });
  }
  const fw = (db.v16CurriculumFrameworks || []).find((f: any) => f.id === frameworkId && belongsToTenant(f.schoolId, schoolId));
  if (!fw) return res.status(404).json({ error: 'Target curriculum framework not found.' });

  const topic = {
    id: `top-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    frameworkId,
    sector: sector || fw.sector,
    subjectCode: String(subjectCode || subjectName.slice(0, 5).toUpperCase()),
    subjectName: String(subjectName).trim(),
    classGrade: String(classGrade).trim(),
    termOrSemester: String(termOrSemester || 'Term 1').trim(),
    title: String(title).trim(),
    subtopics: Array.isArray(subtopics) ? subtopics.filter(Boolean) : String(subtopics || '').split(',').map((s) => s.trim()).filter(Boolean),
    learningOutcomes: Array.isArray(learningOutcomes) ? learningOutcomes : [],
    plannedPeriods: Math.max(1, Number(plannedPeriods || 4)),
    coveredPeriods: 0,
    orderIndex: (db.v16CurriculumTopics || []).filter((t: any) => t.frameworkId === frameworkId).length + 1,
    status: 'Planned',
    createdByUserId: req.user!.id,
    createdAt: new Date().toISOString(),
  };

  db.v16CurriculumTopics = db.v16CurriculumTopics || [];
  db.v16CurriculumTopics.push(topic);
  appendAudit(db, req, 'CURRICULUM_TOPIC_ADDED', `Added syllabus topic '${topic.title}' to ${topic.subjectName} (${topic.classGrade})`);
  writeServerDB(db);
  res.status(201).json({ success: true, topic });
});

// POST /api/curriculum/weekly-plans — Create weekly teaching plan
router.post('/weekly-plans', rateLimiter(40, 60000), requireAuth, requirePermission('Curriculum Intelligence', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { weekNumber, termOrSemester, classGrade, subjectName, topicId, objectives, plannedActivities } = req.body || {};

  if (!classGrade || !subjectName || !weekNumber) {
    return res.status(400).json({ error: 'weekNumber, classGrade, and subjectName are required.' });
  }

  const plan = {
    id: `wplan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    campusId: userCampusId || undefined,
    weekNumber: Number(weekNumber),
    termOrSemester: String(termOrSemester || 'Term 1'),
    classGrade: String(classGrade),
    subjectName: String(subjectName),
    topicId: topicId || undefined,
    objectives: Array.isArray(objectives) ? objectives : [String(objectives || 'Deliver planned learning objectives')].filter(Boolean),
    plannedActivities: String(plannedActivities || '').trim(),
    teacherUserId: req.user!.id,
    teacherName: req.user!.fullName || req.user!.username,
    approvalStatus: 'Pending Approval',
    createdAt: new Date().toISOString(),
  };

  db.v16WeeklyPlans = db.v16WeeklyPlans || [];
  db.v16WeeklyPlans.unshift(plan);
  writeServerDB(db);
  res.status(201).json({ success: true, plan });
});

// POST /api/curriculum/delivery-logs — Record lesson delivery and update syllabus coverage percentage
router.post('/delivery-logs', rateLimiter(50, 60000), requireAuth, requirePermission('Curriculum Intelligence', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { topicId, subjectName, classGrade, periodsTaught, deliveryDate, notes, learnerEngagement } = req.body || {};

  if (!topicId || !periodsTaught) {
    return res.status(400).json({ error: 'topicId and periodsTaught are required.' });
  }

  const topic = (db.v16CurriculumTopics || []).find((t: any) => t.id === topicId && belongsToTenant(t.schoolId, schoolId));
  if (!topic) return res.status(404).json({ error: 'Referenced syllabus topic not found.' });

  const taught = Math.max(1, Number(periodsTaught));
  topic.coveredPeriods = Number(topic.coveredPeriods || 0) + taught;
  topic.status = topic.coveredPeriods >= Number(topic.plannedPeriods || 1) ? 'Completed' : 'In Progress';

  const logEntry = {
    id: `dlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    campusId: userCampusId || undefined,
    topicId: topic.id,
    topicTitle: topic.title,
    subjectName: subjectName || topic.subjectName,
    classGrade: classGrade || topic.classGrade,
    periodsTaught: taught,
    deliveryDate: deliveryDate || new Date().toISOString().split('T')[0],
    notes: String(notes || '').trim(),
    learnerEngagement: learnerEngagement || 'High',
    teacherUserId: req.user!.id,
    teacherName: req.user!.fullName || req.user!.username,
    createdAt: new Date().toISOString(),
  };

  db.v16LessonDeliveryLogs = db.v16LessonDeliveryLogs || [];
  db.v16LessonDeliveryLogs.unshift(logEntry);
  appendAudit(db, req, 'LESSON_DELIVERY_LOGGED', `Logged ${taught} period(s) for topic '${topic.title}' (${topic.coveredPeriods}/${topic.plannedPeriods})`);
  writeServerDB(db);

  const coveragePct = topic.plannedPeriods > 0 ? Math.min(100, Math.round((topic.coveredPeriods / topic.plannedPeriods) * 100)) : 100;
  res.status(201).json({ success: true, log: logEntry, topic, topicCoveragePct: coveragePct });
});

// =========================================================================
// MODULE B: DIGITAL LEARNING ENVIRONMENT (CLASSROOMS, ASSIGNMENTS, DISCUSSIONS)
// =========================================================================

// GET /api/curriculum/learning/workspace — Digital classrooms, resources, assignments, submissions & discussions
router.get('/learning/workspace', requireAuth, requirePermission('Digital Learning', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  const isLearnerOrParent = roleNorm === 'student' || roleNorm === 'parent';

  const classrooms = (db.v16DigitalClassrooms || []).filter(
    (c: any) => belongsToTenant(c.schoolId, schoolId) && belongsToCampus(c.campusId, userCampusId)
  );
  const resources = (db.v16ClassroomResources || []).filter(
    (r: any) => belongsToTenant(r.schoolId, schoolId) && belongsToCampus(r.campusId, userCampusId)
  );
  const assignments = (db.v16Assignments || []).filter(
    (a: any) => belongsToTenant(a.schoolId, schoolId) && belongsToCampus(a.campusId, userCampusId) && (!isLearnerOrParent || a.status !== 'Draft')
  );

  let submissions = (db.v16AssignmentSubmissions || []).filter(
    (s: any) => belongsToTenant(s.schoolId, schoolId)
  );
  if (isLearnerOrParent) {
    const allowedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    submissions = submissions.filter((s: any) => allowedIds.has(s.studentId));
  }

  const discussions = (db.v16ClassDiscussions || []).filter(
    (d: any) => belongsToTenant(d.schoolId, schoolId)
  );
  const progress = (db.v16LearningProgress || []).filter(
    (p: any) => belongsToTenant(p.schoolId, schoolId)
  );

  res.json({
    success: true,
    classrooms,
    resources,
    assignments,
    submissions,
    discussions: discussions.slice(0, 80),
    progress: isLearnerOrParent
      ? progress.filter((p: any) => resolveAuthorizedStudentIdsForUser(db, schoolId, req.user).has(p.studentId))
      : progress,
  });
});

// POST /api/curriculum/learning/classrooms — Create digital classroom / course space
router.post('/learning/classrooms', rateLimiter(30, 60000), requireAuth, requirePermission('Digital Learning', 'Create'), (req: AuthenticatedRequest, res) => {
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  if (roleNorm === 'student' || roleNorm === 'parent') {
    return res.status(403).json({ error: 'Only teachers, lecturers, or academic administrators may create digital classrooms.' });
  }
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { title, subjectCode, subjectName, classOrCohort, sector, termOrSemester } = req.body || {};
  if (!title || !subjectName || !classOrCohort) {
    return res.status(400).json({ error: 'title, subjectName, and classOrCohort are required.' });
  }

  const classroom = {
    id: `dcls-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    campusId: userCampusId || undefined,
    sector: String(sector || db.schoolProfile?.educationSector || 'SECONDARY').toUpperCase(),
    title: String(title).trim(),
    subjectCode: String(subjectCode || subjectName.slice(0, 5).toUpperCase()),
    subjectName: String(subjectName).trim(),
    classOrCohort: String(classOrCohort).trim(),
    teacherUserId: req.user!.id,
    teacherName: req.user!.fullName || req.user!.username,
    termOrSemester: String(termOrSemester || 'Term 1'),
    status: 'Active',
    offlinePackageVersion: 1,
    createdAt: new Date().toISOString(),
  };

  db.v16DigitalClassrooms = db.v16DigitalClassrooms || [];
  db.v16DigitalClassrooms.unshift(classroom);
  appendAudit(db, req, 'DIGITAL_CLASSROOM_CREATED', `Created classroom '${classroom.title}' (${classroom.classOrCohort})`);
  writeServerDB(db);
  res.status(201).json({ success: true, classroom });
});

// POST /api/curriculum/learning/resources — Publish classroom lesson resource & offline download bundle metadata
router.post('/learning/resources', rateLimiter(40, 60000), requireAuth, requirePermission('Digital Learning', 'Create'), (req: AuthenticatedRequest, res) => {
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  if (roleNorm === 'student' || roleNorm === 'parent') {
    return res.status(403).json({ error: 'Students and parents cannot publish classroom teaching resources.' });
  }
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { classroomId, title, resourceType, summary, contentBody, offlineDownloadable } = req.body || {};
  if (!classroomId || !title) return res.status(400).json({ error: 'classroomId and title are required.' });

  const classroom = (db.v16DigitalClassrooms || []).find((c: any) => c.id === classroomId && belongsToTenant(c.schoolId, schoolId));
  if (!classroom) return res.status(404).json({ error: 'Digital classroom not found.' });

  classroom.offlinePackageVersion = Number(classroom.offlinePackageVersion || 1) + 1;

  const resource = {
    id: `cres-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    campusId: classroom.campusId,
    classroomId,
    title: String(title).trim(),
    resourceType: resourceType || 'Study Note',
    summary: String(summary || '').trim(),
    contentBody: String(contentBody || '').trim(),
    offlineDownloadable: offlineDownloadable !== false,
    packageVersion: classroom.offlinePackageVersion,
    publishedByName: req.user!.fullName || req.user!.username,
    createdAt: new Date().toISOString(),
  };

  db.v16ClassroomResources = db.v16ClassroomResources || [];
  db.v16ClassroomResources.unshift(resource);
  writeServerDB(db);
  res.status(201).json({ success: true, resource });
});

// POST /api/curriculum/learning/assignments — Create digital assignment (blocked for students/parents)
router.post('/learning/assignments', rateLimiter(40, 60000), requireAuth, requirePermission('Digital Learning', 'Create'), (req: AuthenticatedRequest, res) => {
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  if (roleNorm === 'student' || roleNorm === 'parent') {
    return res.status(403).json({ error: 'Permission Denied: Students and parents cannot create assignments.' });
  }
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { classroomId, title, instructions, classOrCohort, subjectName, dueDate, maxScore, rubricId, allowLateSubmission, requiresOriginalityDeclaration, status } = req.body || {};

  if (!title || !subjectName || !classOrCohort) {
    return res.status(400).json({ error: 'title, subjectName, and classOrCohort are required.' });
  }

  const assignment = {
    id: `asg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    campusId: userCampusId || undefined,
    classroomId: classroomId || 'general',
    title: String(title).trim(),
    instructions: String(instructions || '').trim(),
    classOrCohort: String(classOrCohort).trim(),
    subjectName: String(subjectName).trim(),
    dueDate: dueDate || new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
    maxScore: Math.max(1, Number(maxScore || 100)),
    rubricId: rubricId || undefined,
    allowLateSubmission: Boolean(allowLateSubmission),
    requiresOriginalityDeclaration: requiresOriginalityDeclaration !== false,
    teacherUserId: req.user!.id,
    teacherName: req.user!.fullName || req.user!.username,
    status: status || 'Published',
    createdAt: new Date().toISOString(),
  };

  db.v16Assignments = db.v16Assignments || [];
  db.v16Assignments.unshift(assignment);
  appendAudit(db, req, 'ASSIGNMENT_CREATED', `Created assignment '${assignment.title}' for ${assignment.classOrCohort}`);
  writeServerDB(db);
  res.status(201).json({ success: true, assignment });
});

// POST /api/curriculum/learning/submissions — Student submits work (strictly scoped to authorized studentId, supports idempotencyKey & originality declaration)
router.post('/learning/submissions', rateLimiter(60, 60000), requireAuth, requirePermission('Digital Learning', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  const { assignmentId, studentId, responseText, attachmentUrl, originalityDeclared, idempotencyKey, isOfflineCaptured } = req.body || {};

  if (!assignmentId || !responseText) {
    return res.status(400).json({ error: 'assignmentId and responseText are required.' });
  }

  const assignment = (db.v16Assignments || []).find((a: any) => a.id === assignmentId && belongsToTenant(a.schoolId, schoolId));
  if (!assignment) return res.status(404).json({ error: 'Assignment not found in tenant.' });

  const allowedStudentIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
  let targetStudentId = String(studentId || '').trim();
  if (roleNorm === 'student' || roleNorm === 'parent') {
    if (!targetStudentId) {
      targetStudentId = Array.from(allowedStudentIds)[0] || '';
    }
    if (!targetStudentId || !allowedStudentIds.has(targetStudentId)) {
      return res.status(403).json({ error: 'Forbidden: You may only submit work for your own authorized student profile.' });
    }
  } else if (!targetStudentId) {
    return res.status(400).json({ error: 'studentId is required.' });
  }

  const student = (db.students || []).find((s: any) => s.id === targetStudentId && belongsToTenant(s.schoolId, schoolId));
  if (!student) return res.status(404).json({ error: 'Student not found in tenant.' });

  db.v16AssignmentSubmissions = db.v16AssignmentSubmissions || [];
  if (idempotencyKey) {
    const existing = db.v16AssignmentSubmissions.find(
      (s: any) => s.idempotencyKey === idempotencyKey && belongsToTenant(s.schoolId, schoolId)
    );
    if (existing) {
      return res.status(200).json({ success: true, deduplicated: true, submission: existing });
    }
  }

  const now = new Date().toISOString();
  const isLate = assignment.dueDate ? now.split('T')[0] > assignment.dueDate : false;
  if (isLate && !assignment.allowLateSubmission) {
    return res.status(400).json({ error: 'Deadline passed and late submissions are closed for this assignment.' });
  }

  const submission = {
    id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    assignmentId: assignment.id,
    assignmentTitle: assignment.title,
    studentId: student.id,
    studentName: formatStudentDisplayName(student),
    classGrade: student.classGrade,
    responseText: String(responseText).trim(),
    attachmentUrl: attachmentUrl ? String(attachmentUrl) : undefined,
    originalityDeclared: Boolean(originalityDeclared),
    isLate,
    isOfflineCaptured: Boolean(isOfflineCaptured),
    idempotencyKey: idempotencyKey || undefined,
    status: 'Submitted',
    score: null,
    feedback: null,
    submittedAt: now,
  };

  db.v16AssignmentSubmissions.unshift(submission);

  // Record originality declaration when provided
  if (submission.originalityDeclared) {
    db.v16OriginalityDeclarations = db.v16OriginalityDeclarations || [];
    db.v16OriginalityDeclarations.unshift({
      id: `orig-${Date.now()}`,
      schoolId,
      studentId: student.id,
      studentName: formatStudentDisplayName(student),
      assignmentId: assignment.id,
      submissionId: submission.id,
      statement: 'I confirm this submission represents my own authentic academic work and all external sources are cited.',
      signedAt: now,
    });
  }

  writeServerDB(db);
  res.status(201).json({ success: true, submission });
});

// PATCH /api/curriculum/learning/submissions/:id/grade — Teacher feedback & rubric grading (blocked for students/parents)
router.patch('/learning/submissions/:id/grade', requireAuth, requirePermission('Digital Learning', 'Edit'), (req: AuthenticatedRequest, res) => {
  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  if (roleNorm === 'student' || roleNorm === 'parent') {
    return res.status(403).json({ error: 'Students and parents cannot grade submissions.' });
  }
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const sub = (db.v16AssignmentSubmissions || []).find((s: any) => s.id === req.params.id && belongsToTenant(s.schoolId, schoolId));
  if (!sub) return res.status(404).json({ error: 'Submission not found.' });

  const assignment = (db.v16Assignments || []).find((a: any) => a.id === sub.assignmentId && belongsToTenant(a.schoolId, schoolId));
  const maxScore = assignment?.maxScore || 100;
  const numericScore = Number(req.body?.score);
  if (!Number.isFinite(numericScore) || numericScore < 0 || numericScore > maxScore) {
    return res.status(400).json({ error: `Score must be between 0 and ${maxScore}.` });
  }

  sub.score = numericScore;
  sub.maxScore = maxScore;
  sub.feedback = String(req.body?.feedback || '').trim();
  sub.rubricBreakdown = Array.isArray(req.body?.rubricBreakdown) ? req.body.rubricBreakdown : undefined;
  sub.status = 'Graded';
  sub.gradedByUserId = req.user!.id;
  sub.gradedByName = req.user!.fullName || req.user!.username;
  sub.gradedAt = new Date().toISOString();

  appendAudit(db, req, 'ASSIGNMENT_GRADED', `Graded submission ${sub.id} (${sub.studentName}): ${sub.score}/${maxScore}`);
  writeServerDB(db);
  res.json({ success: true, submission: sub });
});

// POST /api/curriculum/learning/discussions — Post class discussion message or group activity update
router.post('/learning/discussions', rateLimiter(60, 60000), requireAuth, requirePermission('Digital Learning', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { classroomId, topicTitle, message, groupName } = req.body || {};
  if (!message || String(message).trim().length < 2) {
    return res.status(400).json({ error: 'Discussion message is required.' });
  }

  const post = {
    id: `disc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schoolId,
    classroomId: classroomId || 'general',
    topicTitle: String(topicTitle || 'Class Discussion').trim(),
    groupName: groupName ? String(groupName).trim() : undefined,
    message: String(message).trim(),
    authorUserId: req.user!.id,
    authorName: req.user!.fullName || req.user!.username,
    authorRole: req.user!.role,
    createdAt: new Date().toISOString(),
  };

  db.v16ClassDiscussions = db.v16ClassDiscussions || [];
  db.v16ClassDiscussions.unshift(post);
  writeServerDB(db);
  res.status(201).json({ success: true, post });
});

attachV310PgDomainEndpoints(router, {
  domain: 'curriculum-learning',
  table: 'ss_v306_academic_extensions',
  defaultRecordType: 'CURRICULUM_FRAMEWORK',
});

export default router;
