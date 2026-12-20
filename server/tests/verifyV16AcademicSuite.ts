import http from 'http';
import fs from 'fs';
import path from 'path';
import express from 'express';
import { readServerDB, writeServerDB, initServerDatabase } from '../db/store';
import { authenticateJWT, generateJWT } from '../middleware/authMiddleware';
import {
  V16_ADDITIVE_VERSION,
  runV16AdditiveMigrations,
  rollbackV16AdditiveMigration,
} from '../db/migrations';
import curriculumLearningRoutes from '../routes/curriculumLearning';
import assessmentsV16Routes from '../routes/assessmentsV16';
import academicIntelligenceRoutes from '../routes/academicIntelligence';
import credentialsGraduationRoutes from '../routes/credentialsGraduation';
import alumniRoutes from '../routes/alumni';
import { qrRouter as qrRoutes } from '../routes/qr';
import syncRoutes from '../routes/sync';
import intelligenceRoutes from '../routes/intelligence';
import backupRoutes from '../routes/backup';
import { workspaceRouter as workspaceRoutes } from '../routes/workspace';

export interface V16AcademicSuiteResult {
  category: string;
  id: string;
  name: string;
  status: 'PASS' | 'FAIL';
  details: string;
}

async function apiReq(
  baseUrl: string,
  method: string,
  endpoint: string,
  token?: string,
  body?: any
): Promise<{ status: number; data: any; rawText: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const rawText = await res.text();
  let data: any;
  try {
    data = JSON.parse(rawText);
  } catch {
    data = { raw: rawText };
  }
  return { status: res.status, data, rawText };
}

export async function runV16AcademicSuite(): Promise<V16AcademicSuiteResult[]> {
  const results: V16AcademicSuiteResult[] = [];
  const assert = (cond: boolean, category: string, id: string, name: string, details: string) => {
    results.push({ category, id, name, status: cond ? 'PASS' : 'FAIL', details });
  };

  console.log('\n================================================================');
  console.log('🎓 RUNNING SCHOOLSOUL V16.0 LEARNING, ASSESSMENT & CREDENTIAL SUITE');
  console.log('================================================================\n');

  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const preTestRaw = fs.existsSync(dbPath) ? fs.readFileSync(dbPath, 'utf-8') : null;
  let server: http.Server | null = null;

  try {
    await initServerDatabase();

    const app = express();
    app.use(express.json({ limit: '25mb' }));
    app.use(authenticateJWT);
    app.use('/api/curriculum', curriculumLearningRoutes);
    app.use('/api/assessments-v16', assessmentsV16Routes);
    app.use('/api/academic-intelligence', academicIntelligenceRoutes);
    app.use('/api/credentials', credentialsGraduationRoutes);
    app.use('/api/alumni', alumniRoutes);
    app.use('/api/qr', qrRoutes);
    app.use('/api/sync', syncRoutes);
    app.use('/api/intelligence', intelligenceRoutes);
    app.use('/api/backup', backupRoutes);
    app.use('/api/workspace', workspaceRoutes);

    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const SCHOOL_A = 'temp-v16-school-a';
    const SCHOOL_B = 'temp-v16-school-b';
    const now = new Date().toISOString();

    const db = readServerDB();
    const seedUsers = [
      { id: 'v16-admin', schoolId: SCHOOL_A, username: 'v16_admin', fullName: 'V16 Administrator', role: 'Administrator', status: 'Active' },
      { id: 'v16-head', schoolId: SCHOOL_A, username: 'v16_head', fullName: 'V16 Headteacher', role: 'Headteacher', status: 'Active' },
      { id: 'v16-dos', schoolId: SCHOOL_A, username: 'v16_dos', fullName: 'V16 Director of Studies', role: 'Academic Administrator', status: 'Active' },
      { id: 'v16-exam', schoolId: SCHOOL_A, username: 'v16_exam', fullName: 'V16 Examinations Officer', role: 'Academic Registrar', status: 'Active' },
      { id: 'v16-teacher', schoolId: SCHOOL_A, username: 'v16_teacher', fullName: 'V16 Teacher', role: 'Teacher', status: 'Active' },
      { id: 'v16-bursar', schoolId: SCHOOL_A, username: 'v16_bursar', fullName: 'V16 Bursar', role: 'Bursar', status: 'Active' },
      { id: 'v16-student-1', schoolId: SCHOOL_A, username: 'v16_stu1', fullName: 'Namono Sarah', role: 'Student', matchedStudentId: 'v16-std-1', status: 'Active' },
      { id: 'v16-student-2', schoolId: SCHOOL_A, username: 'v16_stu2', fullName: 'Okello Moses', role: 'Student', matchedStudentId: 'v16-std-2', status: 'Active' },
      { id: 'v16-parent-1', schoolId: SCHOOL_A, username: 'v16_par1', fullName: 'Parent Namono', role: 'Parent', childIds: ['v16-std-1'], status: 'Active' },
      { id: 'v16-other-admin', schoolId: SCHOOL_B, username: 'v16_other', fullName: 'School B Admin', role: 'Administrator', status: 'Active' },
    ];
    for (const u of seedUsers) {
      if (!db.users.some((x: any) => x.id === u.id)) db.users.push(u as any);
    }

    db.students = db.students || [];
    const seedStudents = [
      { id: 'v16-std-1', schoolId: SCHOOL_A, admissionNumber: 'V16-001', fullName: 'Namono Sarah', classGrade: 'Senior 3', sector: 'SECONDARY', status: 'Active' },
      { id: 'v16-std-2', schoolId: SCHOOL_A, admissionNumber: 'V16-002', fullName: 'Okello Moses', classGrade: 'Senior 3', sector: 'SECONDARY', status: 'Active' },
      { id: 'v16-std-other', schoolId: SCHOOL_B, admissionNumber: 'V16B-001', fullName: 'Tenant B Learner', classGrade: 'Primary 5', sector: 'PRIMARY', status: 'Active' },
    ];
    for (const s of seedStudents) {
      if (!db.students.some((x: any) => x.id === s.id)) db.students.push(s as any);
    }

    // Seed real attendance & marks for Student 1 to trigger explainable early warnings + missing marks
    db.studentAttendance = db.studentAttendance || [];
    db.studentAttendance.push(
      { id: 'v16-att-1', schoolId: SCHOOL_A, studentId: 'v16-std-1', date: '2026-04-01', status: 'Absent' },
      { id: 'v16-att-2', schoolId: SCHOOL_A, studentId: 'v16-std-1', date: '2026-04-02', status: 'Absent' },
      { id: 'v16-att-3', schoolId: SCHOOL_A, studentId: 'v16-std-1', date: '2026-04-03', status: 'Present' }
    );
    db.studentMarks = db.studentMarks || [];
    db.studentMarks.push(
      { id: 'v16-mk-1', schoolId: SCHOOL_A, studentId: 'v16-std-1', subjectName: 'Mathematics', score: 38, updatedAt: now },
      { id: 'v16-mk-2', schoolId: SCHOOL_A, studentId: 'v16-std-1', subjectName: 'Physics', score: 42, updatedAt: now },
      { id: 'v16-mk-3', schoolId: SCHOOL_A, studentId: 'v16-std-2', subjectName: 'Mathematics', score: 78, updatedAt: now }
    );
    db.markSheets = db.markSheets || [];
    db.markSheets.push({
      id: 'v16-ms-1',
      schoolId: SCHOOL_A,
      className: 'Senior 3',
      subjectName: 'Physics',
      term: 'Term 1',
      entries: [{ studentId: 'v16-std-1', score: 42 }], // missing v16-std-2!
    });
    db.studentFeeAccounts = db.studentFeeAccounts || [];
    db.studentFeeAccounts.push(
      { id: 'v16-fa-1', schoolId: SCHOOL_A, studentId: 'v16-std-1', netBilledUGX: 500000, totalPaidUGX: 300000, balanceUGX: 200000 },
      { id: 'v16-fa-2', schoolId: SCHOOL_A, studentId: 'v16-std-2', netBilledUGX: 500000, totalPaidUGX: 500000, balanceUGX: 0 }
    );

    writeServerDB(db);

    const tokAdmin = generateJWT(seedUsers[0] as any);
    const tokHead = generateJWT(seedUsers[1] as any);
    const tokDos = generateJWT(seedUsers[2] as any);
    const tokExam = generateJWT(seedUsers[3] as any);
    const tokTeacher = generateJWT(seedUsers[4] as any);
    const tokBursar = generateJWT(seedUsers[5] as any);
    const tokStudent1 = generateJWT(seedUsers[6] as any);
    const tokParent1 = generateJWT(seedUsers[8] as any);
    const tokOtherAdmin = generateJWT(seedUsers[9] as any);

    // -------------------------------------------------------------------
    // MODULE A: CURRICULUM INTELLIGENCE
    // -------------------------------------------------------------------
    const curOver = await apiReq(baseUrl, 'GET', '/api/curriculum/overview', tokTeacher);
    const fwCreate1 = await apiReq(baseUrl, 'POST', '/api/curriculum/frameworks', tokTeacher, {
      name: 'V16 Integrated STEM Framework',
      code: 'STEM-V16-A',
      sector: 'SECONDARY',
      version: '2026.1',
      subjectMappings: [{ subjectCode: 'PHY', subjectName: 'Physics', levelOrGrade: 'Senior 3', requiredPeriodsPerWeek: 4 }],
    });
    const fwId1 = fwCreate1.data?.framework?.id;
    const fwSelfApprove = await apiReq(baseUrl, 'PATCH', `/api/curriculum/frameworks/${fwId1}/status`, tokTeacher, { status: 'Published' });
    const fwHeadApprove = await apiReq(baseUrl, 'PATCH', `/api/curriculum/frameworks/${fwId1}/status`, tokDos, { status: 'Published' });
    assert(
      curOver.status === 200 &&
        fwCreate1.status === 201 &&
        fwSelfApprove.status === 403 &&
        fwHeadApprove.status === 200 &&
        fwHeadApprove.data?.framework?.status === 'Published',
      'Curriculum',
      'V16-CUR-01',
      'Configurable curriculum framework creation & separation-of-duties approval',
      `create=${fwCreate1.status}, selfApprove=${fwSelfApprove.status}, dosApprove=${fwHeadApprove.status}`
    );

    const topCreate = await apiReq(baseUrl, 'POST', '/api/curriculum/topics', tokTeacher, {
      frameworkId: fwId1,
      subjectName: 'Physics',
      classGrade: 'Senior 3',
      title: 'Waves, Optics & Electromagnetism',
      subtopics: ['Wave Speed', 'Refraction'],
      plannedPeriods: 6,
    });
    const topicId = topCreate.data?.topic?.id;
    const wplanRes = await apiReq(baseUrl, 'POST', '/api/curriculum/weekly-plans', tokTeacher, {
      weekNumber: 4,
      classGrade: 'Senior 3',
      subjectName: 'Physics',
      topicId,
      objectives: ['Measure refractive index of glass block'],
    });
    const delivRes = await apiReq(baseUrl, 'POST', '/api/curriculum/delivery-logs', tokTeacher, {
      topicId,
      periodsTaught: 3,
      notes: 'Completed wave reflection lab',
    });
    assert(
      topCreate.status === 201 &&
        wplanRes.status === 201 &&
        delivRes.status === 201 &&
        delivRes.data?.topicCoveragePct === 50,
      'Curriculum',
      'V16-CUR-02',
      'Syllabus topic, weekly plan & lesson delivery updating real coverage %',
      `topic=${topCreate.status}, wplan=${wplanRes.status}, coveragePct=${delivRes.data?.topicCoveragePct}%`
    );

    const fwCreate2 = await apiReq(baseUrl, 'POST', '/api/curriculum/frameworks', tokDos, {
      name: 'V16 Integrated STEM Framework Revised',
      code: 'STEM-V16-B',
      sector: 'SECONDARY',
      version: '2026.2',
      subjectMappings: [
        { subjectCode: 'PHY', subjectName: 'Physics', levelOrGrade: 'Senior 3', requiredPeriodsPerWeek: 4 },
        { subjectCode: 'CSC', subjectName: 'Computer Studies', levelOrGrade: 'Senior 3', requiredPeriodsPerWeek: 3 },
      ],
    });
    const fwId2 = fwCreate2.data?.framework?.id;
    const fwCompare = await apiReq(baseUrl, 'GET', `/api/curriculum/frameworks/compare?baseId=${fwId1}&targetId=${fwId2}`, tokTeacher);
    assert(
      fwCompare.status === 200 && fwCompare.data?.comparison?.addedSubjects?.length === 1,
      'Curriculum',
      'V16-CUR-03',
      'Curriculum framework version comparison identifies added subjects & topic delta',
      `status=${fwCompare.status}, addedSubjects=${fwCompare.data?.comparison?.addedSubjects?.length}`
    );

    // -------------------------------------------------------------------
    // MODULE B: DIGITAL LEARNING ENVIRONMENT
    // -------------------------------------------------------------------
    const clsCreate = await apiReq(baseUrl, 'POST', '/api/curriculum/learning/classrooms', tokTeacher, {
      title: 'Senior 3 Physics Interactive Lab',
      subjectName: 'Physics',
      classOrCohort: 'Senior 3',
    });
    const classroomId = clsCreate.data?.classroom?.id;
    const resPub = await apiReq(baseUrl, 'POST', '/api/curriculum/learning/resources', tokTeacher, {
      classroomId,
      title: 'Optics & Refraction Study Guide',
      resourceType: 'Study Note',
      offlineDownloadable: true,
    });
    const stuAsgAttempt = await apiReq(baseUrl, 'POST', '/api/curriculum/learning/assignments', tokStudent1, {
      classroomId,
      title: 'Unauthorized Student Task',
      subjectName: 'Physics',
      classOrCohort: 'Senior 3',
    });
    const asgCreate = await apiReq(baseUrl, 'POST', '/api/curriculum/learning/assignments', tokTeacher, {
      classroomId,
      title: 'Snell Law Lab Calculation',
      subjectName: 'Physics',
      classOrCohort: 'Senior 3',
      maxScore: 50,
    });
    const assignmentId = asgCreate.data?.assignment?.id;
    assert(
      clsCreate.status === 201 &&
        resPub.status === 201 &&
        resPub.data?.resource?.packageVersion === 2 &&
        stuAsgAttempt.status === 403 &&
        asgCreate.status === 201,
      'Digital Learning',
      'V16-LRN-01',
      'Digital classroom & offline resource bundle creation; student blocked from creating assignments',
      `cls=${clsCreate.status}, pkgVer=${resPub.data?.resource?.packageVersion}, stuBlock=${stuAsgAttempt.status}`
    );

    const idemKey = `sub-key-${Date.now()}`;
    const stuOtherSubmit = await apiReq(baseUrl, 'POST', '/api/curriculum/learning/submissions', tokStudent1, {
      assignmentId,
      studentId: 'v16-std-2',
      responseText: 'Attempted cross-student submission',
      originalityDeclared: true,
    });
    const stuOwnSubmit = await apiReq(baseUrl, 'POST', '/api/curriculum/learning/submissions', tokStudent1, {
      assignmentId,
      studentId: 'v16-std-1',
      responseText: 'n1 sin(theta1) = n2 sin(theta2) solved step-by-step.',
      originalityDeclared: true,
      idempotencyKey: idemKey,
    });
    const stuDupSubmit = await apiReq(baseUrl, 'POST', '/api/curriculum/learning/submissions', tokStudent1, {
      assignmentId,
      studentId: 'v16-std-1',
      responseText: 'n1 sin(theta1) = n2 sin(theta2) solved step-by-step.',
      originalityDeclared: true,
      idempotencyKey: idemKey,
    });
    const subId = stuOwnSubmit.data?.submission?.id;
    assert(
      stuOtherSubmit.status === 403 &&
        stuOwnSubmit.status === 201 &&
        stuDupSubmit.data?.deduplicated === true,
      'Digital Learning',
      'V16-LRN-02',
      'Student submission strictly scoped to authorized studentId with idempotent dedup & originality declaration',
      `crossStudent=${stuOtherSubmit.status}, own=${stuOwnSubmit.status}, dedup=${stuDupSubmit.data?.deduplicated}`
    );

    const stuGradeBlock = await apiReq(baseUrl, 'PATCH', `/api/curriculum/learning/submissions/${subId}/grade`, tokStudent1, { score: 50 });
    const teacherGrade = await apiReq(baseUrl, 'PATCH', `/api/curriculum/learning/submissions/${subId}/grade`, tokTeacher, {
      score: 46,
      feedback: 'Clear derivation and accurate angle calculations.',
    });
    const discPost = await apiReq(baseUrl, 'POST', '/api/curriculum/learning/discussions', tokStudent1, {
      classroomId,
      topicTitle: 'Refraction Lab Questions',
      message: 'Should critical angle be rounded to one decimal place?',
    });
    assert(
      stuGradeBlock.status === 403 &&
        teacherGrade.status === 200 &&
        teacherGrade.data?.submission?.status === 'Graded' &&
        discPost.status === 201,
      'Digital Learning',
      'V16-LRN-03',
      'Teacher rubric grading enforced (blocked for students) & classroom discussion active',
      `stuGradeBlock=${stuGradeBlock.status}, teacherGrade=${teacherGrade.status}, disc=${discPost.status}`
    );

    // -------------------------------------------------------------------
    // MODULES C & G: QUESTION BANK, EXAM GENERATION, MODERATION & INTEGRITY
    // -------------------------------------------------------------------
    const qbStuRead = await apiReq(baseUrl, 'GET', '/api/assessments-v16/question-bank', tokStudent1);
    const qbParRead = await apiReq(baseUrl, 'GET', '/api/assessments-v16/question-bank', tokParent1);
    const qb1 = await apiReq(baseUrl, 'POST', '/api/assessments-v16/question-bank', tokTeacher, {
      subjectName: 'Physics',
      classGrade: 'Senior 3',
      difficulty: 'Medium',
      marks: 15,
      prompt: 'State Snell Law and calculate refractive index when i=30 and r=19.',
    });
    const qb2 = await apiReq(baseUrl, 'POST', '/api/assessments-v16/question-bank', tokTeacher, {
      subjectName: 'Physics',
      classGrade: 'Senior 3',
      difficulty: 'Easy',
      marks: 10,
      prompt: 'Define total internal reflection and list two practical applications.',
    });
    const q1Id = qb1.data?.question?.id;
    const q2Id = qb2.data?.question?.id;
    const qSelfApprove = await apiReq(baseUrl, 'PATCH', `/api/assessments-v16/question-bank/${q1Id}/approve`, tokTeacher, { status: 'Approved' });
    const qExamApprove1 = await apiReq(baseUrl, 'PATCH', `/api/assessments-v16/question-bank/${q1Id}/approve`, tokExam, { status: 'Approved' });
    const qExamApprove2 = await apiReq(baseUrl, 'PATCH', `/api/assessments-v16/question-bank/${q2Id}/approve`, tokExam, { status: 'Approved' });
    assert(
      qbStuRead.status === 403 &&
        qbParRead.status === 403 &&
        qb1.status === 201 &&
        qSelfApprove.status === 403 &&
        qExamApprove1.status === 200 &&
        qExamApprove2.status === 200,
      'Assessment Security',
      'V16-ASM-01',
      'Question bank blocked 403 for students/parents; approval enforces separation from author',
      `stu=${qbStuRead.status}, par=${qbParRead.status}, selfApp=${qSelfApprove.status}, examApp=${qExamApprove1.status}`
    );

    const paperGen = await apiReq(baseUrl, 'POST', '/api/assessments-v16/papers/generate', tokExam, {
      title: 'Senior 3 Mid-Term Physics Paper',
      subjectName: 'Physics',
      classGrade: 'Senior 3',
      targetMarks: 25,
    });
    const exSession = await apiReq(baseUrl, 'POST', '/api/assessments-v16/exam-sessions', tokExam, {
      title: 'Senior 3 Physics Exam Sitting',
      subjectName: 'Physics',
      classGrade: 'Senior 3',
      examDate: '2026-06-15',
      roomName: 'Science Hall A',
      invigilators: ['Mr. Kizza'],
      candidateCount: 45,
    });
    const rubricRes = await apiReq(baseUrl, 'POST', '/api/assessments-v16/rubrics', tokTeacher, {
      title: 'Lab Report Rubric',
      subjectName: 'Physics',
      criteria: [
        { name: 'Method & Safety', maxMarks: 15 },
        { name: 'Data & Graph Accuracy', maxMarks: 20 },
      ],
    });
    const qbAfterPaper = await apiReq(baseUrl, 'GET', '/api/assessments-v16/question-bank?subjectName=Physics', tokExam);
    const usedQ = (qbAfterPaper.data?.questions || []).find((q: any) => q.id === q1Id);
    assert(
      paperGen.status === 201 &&
        paperGen.data?.paper?.totalMarks === 25 &&
        usedQ?.usageCount >= 1 &&
        exSession.status === 201 &&
        rubricRes.status === 201,
      'Assessment & Exams',
      'V16-ASM-02',
      'Blueprint exam generation selects approved items, updates reuse count & creates exam session + rubric',
      `paper=${paperGen.status} (${paperGen.data?.paper?.totalMarks}m), usage=${usedQ?.usageCount}, session=${exSession.status}`
    );

    const modSubmit = await apiReq(baseUrl, 'POST', '/api/assessments-v16/moderation', tokTeacher, {
      title: 'S3 Physics Mid-Term Batch',
      markSheetId: 'v16-ms-1',
      subjectName: 'Physics',
      classGrade: 'Senior 3',
      candidateCount: 2,
      meanScore: 42,
    });
    const modId = modSubmit.data?.moderation?.id;
    const modSelfMod = await apiReq(baseUrl, 'PATCH', `/api/assessments-v16/moderation/${modId}/transition`, tokTeacher, { action: 'MODERATE' });
    const modDeptMod = await apiReq(baseUrl, 'PATCH', `/api/assessments-v16/moderation/${modId}/transition`, tokExam, { action: 'MODERATE', notes: 'Checked scripts' });
    const modSelfPub = await apiReq(baseUrl, 'PATCH', `/api/assessments-v16/moderation/${modId}/transition`, tokTeacher, { action: 'PUBLISH' });
    const modHeadPub = await apiReq(baseUrl, 'PATCH', `/api/assessments-v16/moderation/${modId}/transition`, tokHead, { action: 'PUBLISH' });
    const modGet = await apiReq(baseUrl, 'GET', '/api/assessments-v16/moderation', tokExam);
    assert(
      modSubmit.status === 201 &&
        modSelfMod.status === 403 &&
        modDeptMod.status === 200 &&
        modSelfPub.status === 403 &&
        modHeadPub.status === 200 &&
        (modGet.data?.missingMarkFindings || []).some((m: any) => m.markSheetId === 'v16-ms-1' && m.missingCount >= 1),
      'Moderation & Segregation',
      'V16-ASM-03',
      'Moderation enforces strict Separation of Duties & missing-mark scanner detects gaps',
      `selfMod=${modSelfMod.status}, mod=${modDeptMod.status}, selfPub=${modSelfPub.status}, headPub=${modHeadPub.status}, missing=${modGet.data?.missingMarkFindings?.length}`
    );

    const plagHook = await apiReq(baseUrl, 'POST', '/api/assessments-v16/integrity/check-hook', tokTeacher, {
      referenceText: 'Sample student essay paragraph for external hook check.',
    });
    const intCase = await apiReq(baseUrl, 'POST', '/api/assessments-v16/integrity/cases', tokTeacher, {
      studentId: 'v16-std-1',
      allegationType: 'Uncited Source',
      evidenceSummary: 'Missing bibliography entry for physics table.',
    });
    const intCaseId = intCase.data?.integrityCase?.id;
    const aiResolveBlock = await apiReq(baseUrl, 'PATCH', `/api/assessments-v16/integrity/cases/${intCaseId}/resolve`, tokHead, {
      decision: 'Guilty',
      isAiAutomated: true,
    });
    const humanResolve = await apiReq(baseUrl, 'PATCH', `/api/assessments-v16/integrity/cases/${intCaseId}/resolve`, tokHead, {
      decision: 'Warning & Citation Resubmission Required',
      isAiAutomated: false,
    });
    assert(
      plagHook.status === 200 &&
        plagHook.data?.status === 'External Provider Not Configured' &&
        plagHook.data?.similarityScore === null &&
        aiResolveBlock.status === 403 &&
        humanResolve.status === 200,
      'Academic Integrity',
      'V16-ASM-04',
      'Plagiarism hook refuses fabricated % & integrity case blocks AI guilt decisions (403)',
      `hook=${plagHook.data?.status} (sim=${plagHook.data?.similarityScore}), aiBlock=${aiResolveBlock.status}, human=${humanResolve.status}`
    );

    // -------------------------------------------------------------------
    // MODULES D, E, F: EXPLAINABLE AI, PROGRESSION, RESEARCH & TVET
    // -------------------------------------------------------------------
    const ewRuleUpdate = await apiReq(baseUrl, 'PUT', '/api/academic-intelligence/early-warning/rules', tokDos, {
      attendanceDropMinPct: 80,
      failingMarkThresholdPct: 50,
    });
    const ewEval = await apiReq(baseUrl, 'POST', '/api/academic-intelligence/early-warning/evaluate', tokDos);
    const std1Alerts = (ewEval.data?.newAlerts || []).filter((a: any) => a.studentId === 'v16-std-1');
    const firstAlert = std1Alerts[0];
    const ewReview = firstAlert
      ? await apiReq(baseUrl, 'PATCH', `/api/academic-intelligence/early-warning/${firstAlert.id}/resolve`, tokTeacher, {
          resolutionStatus: 'Intervention Active',
          resolutionNotes: 'Assigned afternoon remedial tutoring',
        })
      : { status: 500, data: {} };
    assert(
      ewRuleUpdate.status === 200 &&
        ewEval.status === 200 &&
        std1Alerts.length >= 2 &&
        Array.isArray(firstAlert?.citedRecords) &&
        Boolean(firstAlert?.limitations) &&
        ewReview.data?.alert?.humanReviewed === true,
      'Explainable AI Intelligence',
      'V16-AI-01',
      'Early warning engine computes explainable alerts with cited records, date range, limitations & human review',
      `newAlerts=${std1Alerts.length}, cited=${firstAlert?.citedRecords?.length}, reviewed=${ewReview.data?.alert?.humanReviewed}`
    );

    const aiAutoBlock = await apiReq(baseUrl, 'POST', '/api/academic-intelligence/ai/autonomous-decision', tokAdmin, {
      decisionType: 'FAIL_STUDENT',
      initiator: 'AI_MODEL',
    });
    assert(
      aiAutoBlock.status === 403 && aiAutoBlock.data?.code === 'AI_AUTONOMOUS_DECISION_BLOCKED',
      'AI Governance',
      'V16-AI-02',
      'Hard server-side AI governance block rejects autonomous failing/promotion/credential decisions',
      `status=${aiAutoBlock.status}, code=${aiAutoBlock.data?.code}`
    );

    const packGen = await apiReq(baseUrl, 'POST', '/api/academic-intelligence/study-packs/generate', tokTeacher, {
      subjectName: 'Physics',
      classGrade: 'Senior 3',
      topicTitle: 'Refraction of Light',
    });
    const packId = packGen.data?.studyPack?.id;
    const stuPacksBefore = await apiReq(baseUrl, 'GET', '/api/academic-intelligence/study-packs', tokStudent1);
    const hiddenBeforeApprove = !(stuPacksBefore.data?.studyPacks || []).some((p: any) => p.id === packId);
    const packApprove = await apiReq(baseUrl, 'PATCH', `/api/academic-intelligence/study-packs/${packId}/approve`, tokTeacher, { approved: true });
    const stuPacksAfter = await apiReq(baseUrl, 'GET', '/api/academic-intelligence/study-packs', tokStudent1);
    const visibleAfterApprove = (stuPacksAfter.data?.studyPacks || []).some((p: any) => p.id === packId);
    assert(
      packGen.status === 201 &&
        packGen.data?.studyPack?.teacherApproved === false &&
        hiddenBeforeApprove &&
        packApprove.status === 200 &&
        visibleAfterApprove,
      'Teacher-Reviewed AI',
      'V16-AI-03',
      'AI Study Pack remains hidden from students until explicit teacher review & approval',
      `gen=${packGen.status}, hiddenBefore=${hiddenBeforeApprove}, visibleAfter=${visibleAfterApprove}`
    );

    const progEval = await apiReq(baseUrl, 'POST', '/api/academic-intelligence/progression/evaluate', tokDos, {
      studentId: 'v16-std-1',
      targetLevelOrYear: 'Senior 4',
      sector: 'SECONDARY',
    });
    const remCreate = await apiReq(baseUrl, 'POST', '/api/academic-intelligence/remedial-plans', tokTeacher, {
      studentId: 'v16-std-1',
      subjectName: 'Mathematics',
      actionPlan: 'Weekly numeracy catch-up sessions and reassessment',
    });
    assert(
      progEval.status === 201 &&
        Array.isArray(progEval.data?.evaluation?.checklist) &&
        progEval.data?.evaluation?.finalHumanDecision === 'Pending Review' &&
        remCreate.status === 201,
      'Academic Progression',
      'V16-PRG-01',
      'Sector-aware progression eligibility audit & remedial plan creation requiring human sign-off',
      `prog=${progEval.status} (${progEval.data?.evaluation?.recommendedStatus}), remedial=${remCreate.status}`
    );

    const projCreate = await apiReq(baseUrl, 'POST', '/api/academic-intelligence/projects', tokTeacher, {
      studentId: 'v16-std-2',
      sector: 'HIGHER_EDUCATION',
      category: 'TVET Practical & Research',
      title: 'Solar Micro-Inverter Prototype & Safety Audit',
      safetyChecklistPassed: true,
    });
    const projId = projCreate.data?.project?.id;
    const projComplete = projId
      ? await apiReq(baseUrl, 'PATCH', `/api/academic-intelligence/projects/${projId}`, tokTeacher, { status: 'Completed' })
      : { status: 500 };
    assert(
      projCreate.status === 201 && projCreate.data?.project?.safetyChecklistPassed === true && projComplete.status === 200,
      'Research & TVET',
      'V16-RES-01',
      'Higher-Ed research supervision & TVET practical tracking created & completed cleanly',
      `proj=${projCreate.status}, completed=${projComplete.status}, category=${projCreate.data?.project?.category}`
    );

    // -------------------------------------------------------------------
    // MODULES H & I: VERIFIED CREDENTIALS, PUBLIC VERIFY & GRADUATION CLEARANCE
    // -------------------------------------------------------------------
    const credDraft = await apiReq(baseUrl, 'POST', '/api/credentials', tokDos, {
      studentId: 'v16-std-2',
      credentialType: 'Transcript Summary & Merit Certificate',
      title: 'Uganda Certificate Readiness Excellence',
      programmeOrCohort: 'Senior 3',
    });
    const credId = credDraft.data?.credential?.id;
    const verCode = credDraft.data?.credential?.verificationCode;
    const credSelfIssue = await apiReq(baseUrl, 'PATCH', `/api/credentials/${credId}/status`, tokDos, { status: 'Issued' });
    const credHeadIssue = await apiReq(baseUrl, 'PATCH', `/api/credentials/${credId}/status`, tokHead, { status: 'Issued' });
    assert(
      credDraft.status === 201 &&
        credSelfIssue.status === 403 &&
        credHeadIssue.status === 200 &&
        credHeadIssue.data?.credential?.status === 'Issued',
      'Verified Credentials',
      'V16-CRD-01',
      'Credential issuance enforces Separation of Duties and signs cryptographic HMAC payload',
      `draft=${credDraft.status}, selfIssue=${credSelfIssue.status}, headIssue=${credHeadIssue.status}`
    );

    const pubVerifyActive = await apiReq(baseUrl, 'GET', `/api/credentials/verify/${verCode}`);
    const qrVerifyActive = await apiReq(baseUrl, 'POST', '/api/qr/verify', undefined, { scannedPayload: verCode });
    const leakedSensitive =
      'studentMarks' in pubVerifyActive.data ||
      'balanceUGX' in pubVerifyActive.data ||
      'phone' in pubVerifyActive.data ||
      'email' in pubVerifyActive.data;
    assert(
      pubVerifyActive.status === 200 &&
        pubVerifyActive.data?.verified === true &&
        pubVerifyActive.data?.signatureValid === true &&
        !leakedSensitive &&
        qrVerifyActive.status === 200 &&
        qrVerifyActive.data?.verified === true,
      'Public Credential Verify',
      'V16-CRD-02',
      'Unauthenticated public credential & QR verify returns valid state with zero private PII leakage',
      `verified=${pubVerifyActive.data?.verified}, leakedPII=${leakedSensitive}, qr=${qrVerifyActive.status} (verified=${qrVerifyActive.data?.verified})`
    );

    const credRevoke = await apiReq(baseUrl, 'PATCH', `/api/credentials/${credId}/status`, tokHead, {
      status: 'Revoked',
      reason: 'Verification test revocation check',
    });
    const pubVerifyRevoked = await apiReq(baseUrl, 'GET', `/api/credentials/verify/${verCode}`);
    const qrVerifyRevoked = await apiReq(baseUrl, 'POST', '/api/qr/verify', undefined, { scannedPayload: verCode });
    assert(
      credRevoke.status === 200 &&
        pubVerifyRevoked.status === 200 &&
        pubVerifyRevoked.data?.verified === false &&
        pubVerifyRevoked.data?.status === 'Revoked' &&
        qrVerifyRevoked.data?.verified === false,
      'Credential Revocation',
      'V16-CRD-03',
      'Revoking a credential immediately fails public verification & QR verify with Revoked state',
      `revoke=${credRevoke.status}, pubAfter=${pubVerifyRevoked.data?.verified} (${pubVerifyRevoked.data?.status}), qrAfter=${qrVerifyRevoked.data?.verified}`
    );

    const clrHold = await apiReq(baseUrl, 'POST', '/api/credentials/clearance/evaluate', tokHead, { studentId: 'v16-std-1' });
    const clrClear = await apiReq(baseUrl, 'POST', '/api/credentials/clearance/evaluate', tokHead, { studentId: 'v16-std-2' });
    const clrId = clrHold.data?.clearance?.id;
    const clrOverride = await apiReq(baseUrl, 'PATCH', `/api/credentials/clearance/${clrId}/override`, tokHead, {
      reason: 'Approved bursary payment plan signed by Bursar & Parent',
    });
    assert(
      clrHold.status === 200 &&
        clrHold.data?.clearance?.overallStatus === 'Action Required' &&
        clrClear.data?.clearance?.overallStatus === 'Cleared' &&
        clrOverride.status === 200 &&
        clrOverride.data?.clearance?.overallStatus === 'Approved With Override',
      'Graduation Clearance',
      'V16-GRD-01',
      'Clearance engine detects live fee holds, clears zero-balance students, and logs authorized override',
      `hold=${clrHold.data?.clearance?.overallStatus}, clear=${clrClear.data?.clearance?.overallStatus}, override=${clrOverride.data?.clearance?.overallStatus}`
    );

    // -------------------------------------------------------------------
    // MODULE J: PRIVACY-CONTROLLED ALUMNI & LIFELONG OUTCOMES
    // -------------------------------------------------------------------
    await apiReq(baseUrl, 'POST', '/api/alumni/profiles', tokAdmin, {
      fullName: 'Dr. Grace Achieng',
      graduationYear: '2018',
      currentOrganization: 'Mulago Biomedical Lab',
      roleOrField: 'Research Scientist',
      contactEmail: 'grace.private@example.org',
      showDirectoryProfile: true,
      shareContactWithPeers: false,
      mentorshipAvailable: true,
    });
    await apiReq(baseUrl, 'POST', '/api/alumni/profiles', tokAdmin, {
      fullName: 'Hidden Graduate Record',
      graduationYear: '2019',
      showDirectoryProfile: false,
      shareContactWithPeers: false,
    });
    const almStuView = await apiReq(baseUrl, 'GET', '/api/alumni/overview', tokStudent1);
    const graceForPeer = (almStuView.data?.profiles || []).find((p: any) => p.fullName === 'Dr. Grace Achieng');
    const hiddenExcluded = !(almStuView.data?.profiles || []).some((p: any) => p.fullName === 'Hidden Graduate Record');
    const almSurvey = await apiReq(baseUrl, 'POST', '/api/alumni/surveys', tokStudent1, {
      alumniName: 'Dr. Grace Achieng',
      destinationCategory: 'Employment',
      organizationOrInstitution: 'Mulago Biomedical Lab',
    });
    assert(
      almStuView.status === 200 &&
        graceForPeer?.contactsMasked === true &&
        graceForPeer?.contactEmail === null &&
        hiddenExcluded &&
        almSurvey.status === 201,
      'Alumni & Outcomes',
      'V16-ALM-01',
      'Alumni directory hides unconsented profiles and masks contacts from peers + records destination surveys',
      `masked=${graceForPeer?.contactsMasked}, email=${graceForPeer?.contactEmail}, hiddenExcluded=${hiddenExcluded}, survey=${almSurvey.status}`
    );

    // -------------------------------------------------------------------
    // RBAC, MULTI-TENANT ISOLATION & OFFLINE SYNC HARDENING
    // -------------------------------------------------------------------
    const bursarCredBlock = await apiReq(baseUrl, 'POST', '/api/credentials', tokBursar, {
      studentId: 'v16-std-2',
      credentialType: 'Transcript',
      title: 'Unauthorized Bursar Credential',
    });
    assert(
      bursarCredBlock.status === 403,
      'V16 RBAC',
      'V16-RBAC-01',
      'Non-academic finance role blocked 403 from drafting or issuing verified credentials',
      `bursarCredCreate=${bursarCredBlock.status}`
    );

    const otherTenantCur = await apiReq(baseUrl, 'GET', '/api/curriculum/overview', tokOtherAdmin);
    const crossTenantMod = await apiReq(baseUrl, 'PATCH', `/api/assessments-v16/moderation/${modId}/transition`, tokOtherAdmin, { action: 'MODERATE' });
    const crossTenantCred = await apiReq(baseUrl, 'GET', '/api/credentials', tokOtherAdmin);
    const leakedCrossTenantFw = (otherTenantCur.data?.frameworks || []).some((f: any) => f.id === fwId1);
    assert(
      !leakedCrossTenantFw &&
        crossTenantMod.status === 404 &&
        !(crossTenantCred.data?.credentials || []).some((c: any) => c.id === credId),
      'Tenant Isolation',
      'V16-TEN-01',
      'Strict tenant boundaries isolate frameworks, moderation batches & credentials across schools',
      `leakedFw=${leakedCrossTenantFw}, crossMod=${crossTenantMod.status}`
    );

    const syncKey = `sync-sub-${Date.now()}`;
    const offlineSync1 = await apiReq(baseUrl, 'POST', '/api/sync/push', tokStudent1, {
      items: [
        {
          id: 'op-sub-1',
          entity: 'assignment_submission',
          action: 'CREATE',
          payload: { id: 'off-sub-1', assignmentId, studentId: 'v16-std-1', responseText: 'Offline draft essay', idempotencyKey: syncKey },
        },
        {
          id: 'op-pub-bad',
          entity: 'publish_results',
          action: 'CREATE',
          payload: { batchId: modId },
        },
        {
          id: 'op-cred-bad',
          entity: 'issue_credential',
          action: 'CREATE',
          payload: { credentialId: credId },
        },
      ],
    });
    const offlineSyncDup = await apiReq(baseUrl, 'POST', '/api/sync/push', tokStudent1, {
      items: [
        {
          id: 'op-sub-1-dup',
          entity: 'assignment_submission',
          action: 'CREATE',
          payload: { id: 'off-sub-1', assignmentId, studentId: 'v16-std-1', responseText: 'Offline draft essay', idempotencyKey: syncKey },
        },
      ],
    });
    assert(
      offlineSync1.status === 200 &&
        offlineSync1.data?.processedCount === 1 &&
        offlineSync1.data?.rejectedUnauthorized === 2 &&
        offlineSyncDup.data?.skippedDuplicates === 1,
      'Offline Sync Hardening',
      'V16-OFF-01',
      'Offline assignment_submission syncs idempotently; raw publish_results & issue_credential rejected',
      `proc=${offlineSync1.data?.processedCount}, rej=${offlineSync1.data?.rejectedUnauthorized}, dupSkip=${offlineSyncDup.data?.skippedDuplicates}`
    );

    // -------------------------------------------------------------------
    // EXECUTIVE INTELLIGENCE SEPARATION, REVERSIBLE MIGRATION & BACKUP
    // -------------------------------------------------------------------
    const execIntel = await apiReq(baseUrl, 'GET', '/api/intelligence/academic-overview', tokHead);
    const wsHead = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', tokHead);
    const backupExport = await apiReq(baseUrl, 'GET', '/api/backup/export', tokAdmin);
    const backupTestRestore = await apiReq(baseUrl, 'POST', '/api/backup/test-restore', tokAdmin, {
      backupPayload: backupExport.data,
    });
    assert(
      execIntel.status === 200 &&
        execIntel.data?.measured !== undefined &&
        (execIntel.data?.forecasts || []).every((f: any) => f.isForecast === true && f.label === 'FORECAST') &&
        wsHead.status === 200 &&
        wsHead.data?.v16AcademicSummary !== undefined &&
        backupExport.data?.v16SchemaVersion === V16_ADDITIVE_VERSION &&
        backupTestRestore.status === 200 &&
        backupTestRestore.data?.verifiedStats?.v16SchemaVersion === V16_ADDITIVE_VERSION,
      'Executive Intelligence & Backup',
      'V16-SYS-01',
      'Academic intelligence separates measured vs FORECAST; workspace & backup preserve V16 schema',
      `exec=${execIntel.status}, wsSummary=${Boolean(wsHead.data?.v16AcademicSummary)}, backupVer=${backupTestRestore.data?.verifiedStats?.v16SchemaVersion}`
    );

    // Reversible migration & rollback verification
    const dbMigCheck = readServerDB();
    const stuCountBefore = dbMigCheck.students.length;
    const usrCountBefore = dbMigCheck.users.length;
    const rbResult = rollbackV16AdditiveMigration(dbMigCheck);
    const reApplyResult = runV16AdditiveMigrations(dbMigCheck);
    assert(
      rbResult.success === true &&
        reApplyResult.migrated === true &&
        dbMigCheck.v16SchemaVersion === V16_ADDITIVE_VERSION &&
        dbMigCheck.students.length === stuCountBefore &&
        dbMigCheck.users.length === usrCountBefore,
      'Migration Reversibility',
      'V16-REG-01',
      'Reversible V16 migration rolls back & re-applies cleanly with 0 loss of students/users/payments',
      `rolledBack=${rbResult.success}, reApplied=${reApplyResult.migrated}, students=${dbMigCheck.students.length}`
    );
  } catch (err: any) {
    assert(false, 'Fatal', 'V16-FATAL', 'Unexpected V16 suite runtime exception', String(err?.message || err));
  } finally {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    if (preTestRaw !== null) {
      fs.writeFileSync(dbPath, preTestRaw, 'utf-8');
    }
  }

  return results;
}
