import crypto from 'crypto';
import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  requireAuth,
  requireRoles,
  requireSector,
  resolveTenantSchoolId,
  belongsToTenant,
  resolveAuthoritativeSector,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { evaluateV26Status, resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { withTenantContext } from '../db/relational/storageEngine';
import { v26AcademicRepo, v26FinanceRepo } from '../db/relational/v26Repositories';
import {
  checkCoursePrerequisites,
  computeFinancialStatements,
  evaluateClassRanking,
  evaluateCombinationEligibility,
  evaluateConfigurableGrade,
  evaluateExamAnalytics,
  evaluateGpaAndStanding,
  type GradingScaleConfig,
  type JournalLineInput,
} from '../services/v26AcademicFinanceEngine';
import { detectTimetableConflicts } from '../services/timetableSolver';

const router = Router();
router.use(requireAuth);

const ACAD_ADMIN_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'Deputy Headteacher',
  'Academic Administrator',
  'Director of Studies',
  'Registrar',
  'Academic Registrar',
  'Vice Chancellor',
  'Dean',
  'ICT Administrator',
  'Super Administrator',
];
const FIN_ADMIN_ROLES = ['Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Bursar', 'Accountant', 'Finance Officer', 'Super Administrator'];

function pgOr503(res: any) {
  try {
    return { exec: resolveOperationalPgExecutor(), failed: false };
  } catch (err: any) {
    res.status(err?.status || 503).json({ error: err?.message || 'PostgreSQL unavailable.', code: err?.code || 'POSTGRES_REQUIRED_UNAVAILABLE' });
    return { exec: null, failed: true };
  }
}

function csvCell(val: any): string {
  const s = String(val ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// ---------------------------------------------------------------------------
// V26 Status (Honest Runtime & Cutover Telemetry)
// ---------------------------------------------------------------------------
router.get('/status', requireRoles(...ACAD_ADMIN_ROLES, 'Bursar', 'Accountant'), async (_req, res) => {
  try {
    const status = await evaluateV26Status();
    res.json({ success: true, ...status });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ---------------------------------------------------------------------------
// 1. Universal Academic Periods (TERM / SEMESTER / TRIMESTER) & Grading Scales
// ---------------------------------------------------------------------------
router.get('/academic/periods', async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    if (exec) {
      const data = await withTenantContext(exec, schoolId, async (tx) => {
        const yrs = await tx.query(`SELECT * FROM ss_academic_years WHERE school_id = $1 ORDER BY created_at DESC`, [schoolId]);
        const terms = await tx.query(`SELECT * FROM ss_academic_terms WHERE school_id = $1 ORDER BY created_at DESC`, [schoolId]);
        return { academicYears: yrs.rows, academicPeriods: terms.rows };
      });
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', ...data });
    }
    const years = ((db as any).academicYears || []).filter((y: any) => belongsToTenant(y.schoolId, schoolId));
    const terms = ((db as any).academicTerms || []).filter((t: any) => belongsToTenant(t.schoolId, schoolId));
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', academicYears: years, academicPeriods: terms });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/academic/periods', requireRoles(...ACAD_ADMIN_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { yearName, periodName, periodType, startDate, endDate } = req.body || {};
    const normType = String(periodType || 'TERM').toUpperCase();
    if (!['TERM', 'SEMESTER', 'TRIMESTER'].includes(normType)) {
      return res.status(400).json({ success: false, error: 'periodType must be TERM, SEMESTER, or TRIMESTER.' });
    }
    if (!yearName || !periodName || !startDate || !endDate) {
      return res.status(400).json({ success: false, error: 'yearName, periodName, startDate, and endDate are required.' });
    }
    if (exec) {
      const created = await withTenantContext(exec, schoolId, async (tx) => {
        const yId = `ay-${schoolId}-${String(yearName).replace(/[^a-zA-Z0-9]/g, '')}`;
        await tx.query(
          `INSERT INTO ss_academic_years (id, school_id, year_name, start_date, end_date, is_active)
           VALUES ($1,$2,$3,$4::date,$5::date,FALSE) ON CONFLICT (id) DO NOTHING`,
          [yId, schoolId, yearName, startDate, endDate]
        );
        const tId = `at-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
        const tr = await tx.query(
          `INSERT INTO ss_academic_terms (id, school_id, academic_year_id, term_name, academic_year, period_type, is_active)
           VALUES ($1,$2,$3,$4,$5,$6,FALSE) RETURNING *`,
          [tId, schoolId, yId, periodName, yearName, normType]
        );
        return tr.rows[0];
      });
      return res.status(201).json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', period: created });
    }
    const entry = {
      id: `at-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      yearName,
      name: periodName,
      periodType: normType,
      startDate,
      endDate,
      isCurrent: false,
      createdAt: new Date().toISOString(),
    };
    if (!Array.isArray((db as any).academicTerms)) (db as any).academicTerms = [];
    (db as any).academicTerms.push(entry);
    writeServerDB(db);
    res.status(201).json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', period: entry });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/academic/grading-scales', async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const sector = req.query.sector ? String(req.query.sector).toUpperCase() : undefined;
    if (exec) {
      const scales = await v26AcademicRepo.listGradingScales(exec, schoolId, sector);
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', scales });
    }
    const scales = ((db as any).v26GradingScales || []).filter(
      (s: any) => belongsToTenant(s.schoolId, schoolId) && (!sector || s.sector === sector)
    );
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', scales });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/academic/grading-scales', requireRoles(...ACAD_ADMIN_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const body = req.body || {};
    if (!body.name || !body.sector || !body.scaleType || !Array.isArray(body.boundaries) || body.boundaries.length === 0) {
      return res.status(400).json({ success: false, error: 'name, sector, scaleType, and non-empty boundaries[] are required.' });
    }
    if (exec) {
      const scale = await v26AcademicRepo.upsertGradingScale(exec, schoolId, body, req.user?.id || 'admin');
      return res.status(201).json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', scale });
    }
    const scale = {
      id: body.id || `gs-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      ...body,
      approvedByUserId: req.user?.id || 'admin',
      createdAt: new Date().toISOString(),
    };
    if (!Array.isArray((db as any).v26GradingScales)) (db as any).v26GradingScales = [];
    (db as any).v26GradingScales.unshift(scale);
    writeServerDB(db);
    res.status(201).json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', scale });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/academic/grade-evaluate', (req: AuthenticatedRequest, res) => {
  try {
    const { score, scale } = req.body || {};
    const result = evaluateConfigurableGrade(Number(score), scale as GradingScaleConfig);
    res.json({ success: true, result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

// ---------------------------------------------------------------------------
// 2. Primary Sector — PLE Practice Readiness (Never claims UNEB connection)
// ---------------------------------------------------------------------------
router.get('/primary/ple-readiness', requireSector('PRIMARY'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const year = req.query.academicYear ? String(req.query.academicYear) : undefined;
    if (exec) {
      const records = await v26AcademicRepo.listPleReadiness(exec, schoolId, year);
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', officialUnebConnected: false, records });
    }
    const records = ((db as any).v26PleReadinessRecords || []).filter(
      (r: any) => belongsToTenant(r.schoolId, schoolId) && (!year || r.academicYear === year)
    );
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', officialUnebConnected: false, records });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/primary/ple-readiness', requireSector('PRIMARY'), requireRoles(...ACAD_ADMIN_ROLES, 'Teacher'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { studentId, academicYear, term, subjectScores, practiceAggregate, readinessBand, teacherNotes } = req.body || {};
    if (!studentId || !academicYear || !term || !subjectScores) {
      return res.status(400).json({ success: false, error: 'studentId, academicYear, term, and subjectScores are required.' });
    }
    if (exec) {
      const record = await v26AcademicRepo.upsertPleReadiness(
        exec,
        schoolId,
        { studentId, academicYear, term, subjectScores, practiceAggregate, readinessBand: readinessBand || 'DEVELOPING', teacherNotes },
        req.user?.id || 'teacher'
      );
      return res.status(201).json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', dataSource: 'INTERNAL_PRACTICE_ONLY', officialUnebConnected: false, record });
    }
    const record = {
      id: `ple-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      studentId,
      academicYear,
      term,
      subjectScores,
      practiceAggregate: practiceAggregate ?? null,
      readinessBand: readinessBand || 'DEVELOPING',
      dataSource: 'INTERNAL_PRACTICE_ONLY',
      teacherNotes: teacherNotes || '',
      createdAt: new Date().toISOString(),
    };
    if (!Array.isArray((db as any).v26PleReadinessRecords)) (db as any).v26PleReadinessRecords = [];
    (db as any).v26PleReadinessRecords.unshift(record);
    writeServerDB(db);
    res.status(201).json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', dataSource: 'INTERNAL_PRACTICE_ONLY', officialUnebConnected: false, record });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ---------------------------------------------------------------------------
// 3. Secondary Sector — A-Level Combination Validator, Exam Analytics, Ranking & Publish Lock
// ---------------------------------------------------------------------------
router.post('/secondary/combinations/validate', requireSector('SECONDARY'), (req: AuthenticatedRequest, res) => {
  try {
    const result = evaluateCombinationEligibility(req.body || {});
    res.json({ success: true, ...result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/secondary/exams/calculate-ranking', requireSector('SECONDARY'), (req: AuthenticatedRequest, res) => {
  try {
    const { entries, tiePolicy } = req.body || {};
    if (!Array.isArray(entries)) return res.status(400).json({ success: false, error: 'entries[] is required.' });
    const ranked = evaluateClassRanking(entries, tiePolicy === 'DENSE_1223' ? 'DENSE_1223' : 'COMPETITION_1224');
    res.json({ success: true, tiePolicy: tiePolicy || 'COMPETITION_1224', ranked });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/secondary/exams/analytics', requireSector('SECONDARY'), (req: AuthenticatedRequest, res) => {
  try {
    const { scores, scale, supportThreshold } = req.body || {};
    if (!Array.isArray(scores) || !scale) return res.status(400).json({ success: false, error: 'scores[] and scale are required.' });
    const analytics = evaluateExamAnalytics({ scores, scale, supportThreshold });
    res.json({ success: true, analytics });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/secondary/exams/:markSheetId/publish', requireSector('SECONDARY'), requireRoles(...ACAD_ADMIN_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const id = req.params.markSheetId;
    if (exec) {
      const result = await withTenantContext(exec, schoolId, async (tx) => {
        const cur = await tx.query(`SELECT * FROM ss_mark_sheets WHERE school_id = $1 AND id = $2 LIMIT 1`, [schoolId, id]);
        if (!cur.rows[0]) return { status: 404, error: 'Mark sheet not found.' };
        if (cur.rows[0].status !== 'Approved' && cur.rows[0].status !== 'Locked') {
          return { status: 409, code: 'NOT_APPROVED', error: `Cannot publish mark sheet in status "${cur.rows[0].status}". Approve first.` };
        }
        const upd = await tx.query(
          `UPDATE ss_mark_sheets SET is_published = TRUE, published_at = NOW(), published_by_user_id = $1, status = 'Locked'
           WHERE school_id = $2 AND id = $3 RETURNING *`,
          [req.user?.id || 'admin', schoolId, id]
        );
        return { status: 200, markSheet: upd.rows[0] };
      });
      if (result.status !== 200) return res.status(result.status).json({ success: false, code: (result as any).code, error: (result as any).error });
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', markSheet: (result as any).markSheet });
    }
    const sheet = ((db as any).markSheets || []).find((m: any) => m.id === id && belongsToTenant(m.schoolId, schoolId));
    if (!sheet) return res.status(404).json({ success: false, error: 'Mark sheet not found.' });
    if (sheet.status !== 'Approved' && sheet.status !== 'Locked') {
      return res.status(409).json({ success: false, code: 'NOT_APPROVED', error: `Cannot publish mark sheet in status "${sheet.status}". Approve first.` });
    }
    sheet.isPublished = true;
    sheet.publishedAt = new Date().toISOString();
    sheet.publishedByUserId = req.user?.id;
    sheet.status = 'Locked';
    writeServerDB(db);
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', markSheet: sheet });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ---------------------------------------------------------------------------
// 4. Higher Education & TVET — Prerequisites, GPA/CGPA, Official Transcripts w/ SoD, TVET
// ---------------------------------------------------------------------------
router.post('/higher-ed/check-prerequisites', requireSector('HIGHER_EDUCATION'), (req: AuthenticatedRequest, res) => {
  try {
    const result = checkCoursePrerequisites(req.body || {});
    res.json({ success: true, ...result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/higher-ed/gpa-calculate', requireSector('HIGHER_EDUCATION'), (req: AuthenticatedRequest, res) => {
  try {
    const result = evaluateGpaAndStanding(req.body || {});
    res.json({ success: true, ...result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/higher-ed/transcripts', requireSector('HIGHER_EDUCATION'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const studentId = req.query.studentId ? String(req.query.studentId) : undefined;
    if (exec) {
      const transcripts = await v26AcademicRepo.listTranscripts(exec, schoolId, studentId);
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', transcripts });
    }
    const transcripts = ((db as any).v26Transcripts || []).filter(
      (t: any) => belongsToTenant(t.schoolId, schoolId) && (!studentId || t.studentId === studentId)
    );
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', transcripts });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/higher-ed/transcripts', requireSector('HIGHER_EDUCATION'), requireRoles(...ACAD_ADMIN_ROLES, 'Lecturer'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { studentId, programmeId, gpa, cgpa, maxScaleGpa, creditsEarned, academicStanding, snapshotPayload } = req.body || {};
    if (!studentId) return res.status(400).json({ success: false, error: 'studentId is required.' });
    if (exec) {
      const transcript = await v26AcademicRepo.createTranscript(
        exec,
        schoolId,
        {
          studentId,
          programmeId,
          gpa: Number(gpa || 0),
          cgpa: Number(cgpa || 0),
          maxScaleGpa: Number(maxScaleGpa || 5),
          creditsEarned: Number(creditsEarned || 0),
          academicStanding: academicStanding || 'GOOD_STANDING',
          snapshotPayload: snapshotPayload || {},
        },
        req.user?.id || 'registrar'
      );
      return res.status(201).json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', isOfficial: false, transcript });
    }
    const ref = `TR-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const transcript = {
      id: `trn-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      studentId,
      programmeId,
      referenceNumber: ref,
      verificationHash: crypto.createHash('sha256').update(`${schoolId}:${studentId}:${ref}`).digest('hex'),
      status: 'PENDING_APPROVAL',
      gpa: Number(gpa || 0),
      cgpa: Number(cgpa || 0),
      maxScaleGpa: Number(maxScaleGpa || 5),
      creditsEarned: Number(creditsEarned || 0),
      academicStanding: academicStanding || 'GOOD_STANDING',
      generatedByUserId: req.user?.id || 'registrar',
      createdAt: new Date().toISOString(),
    };
    if (!Array.isArray((db as any).v26Transcripts)) (db as any).v26Transcripts = [];
    (db as any).v26Transcripts.unshift(transcript);
    writeServerDB(db);
    res.status(201).json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', isOfficial: false, transcript });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/higher-ed/transcripts/:id/approve', requireSector('HIGHER_EDUCATION'), requireRoles(...ACAD_ADMIN_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const approver = req.user?.id || '';
    if (exec) {
      const out = await v26AcademicRepo.approveTranscript(exec, schoolId, req.params.id, approver);
      if (out.status !== 200) return res.status(out.status).json({ success: false, code: (out as any).code, error: (out as any).error });
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', isOfficial: true, transcript: (out as any).transcript });
    }
    const tr = ((db as any).v26Transcripts || []).find((t: any) => t.id === req.params.id && belongsToTenant(t.schoolId, schoolId));
    if (!tr) return res.status(404).json({ success: false, error: 'Transcript not found.' });
    if (tr.generatedByUserId === approver) {
      return res.status(403).json({ success: false, code: 'SOD_VIOLATION', error: 'Separation of duties: generator cannot approve their own transcript.' });
    }
    tr.status = 'APPROVED';
    tr.approvedByUserId = approver;
    tr.approvedAt = new Date().toISOString();
    writeServerDB(db);
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', isOfficial: true, transcript: tr });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/higher-ed/transcripts/verify/:ref', async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    if (exec) {
      const found = await v26AcademicRepo.verifyTranscriptByRef(exec, req.params.ref);
      if (!found) return res.status(404).json({ success: false, verified: false, error: 'Reference not found.' });
      return res.json({ success: true, verified: found.status === 'APPROVED', transcript: found });
    }
    const db = readServerDB();
    const found = ((db as any).v26Transcripts || []).find((t: any) => t.referenceNumber === req.params.ref);
    if (!found) return res.status(404).json({ success: false, verified: false, error: 'Reference not found.' });
    res.json({ success: true, verified: found.status === 'APPROVED', transcript: found });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/higher-ed/tvet-assessments', requireSector('HIGHER_EDUCATION'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const studentId = req.query.studentId ? String(req.query.studentId) : undefined;
    if (exec) {
      const records = await v26AcademicRepo.listTvetAssessments(exec, schoolId, studentId);
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', records });
    }
    const records = ((db as any).v26TvetAssessments || []).filter(
      (r: any) => belongsToTenant(r.schoolId, schoolId) && (!studentId || r.studentId === studentId)
    );
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', records });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/higher-ed/tvet-assessments', requireSector('HIGHER_EDUCATION'), requireRoles(...ACAD_ADMIN_ROLES, 'Lecturer'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { studentId, assessmentType, moduleOrUnit, competencyStatus, equipmentUsed, supervisorName, supervisorEvaluation, assessedDate } = req.body || {};
    if (!studentId || !moduleOrUnit) return res.status(400).json({ success: false, error: 'studentId and moduleOrUnit are required.' });
    if (exec) {
      const record = await v26AcademicRepo.createTvetAssessment(
        exec,
        schoolId,
        {
          studentId,
          assessmentType: assessmentType || 'PRACTICAL',
          moduleOrUnit,
          competencyStatus: competencyStatus || 'IN_PROGRESS',
          equipmentUsed,
          supervisorName,
          supervisorEvaluation,
          assessedDate,
        },
        req.user?.id || 'lecturer'
      );
      return res.status(201).json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', record });
    }
    const record = {
      id: `tvet-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      studentId,
      assessmentType: assessmentType || 'PRACTICAL',
      moduleOrUnit,
      competencyStatus: competencyStatus || 'IN_PROGRESS',
      equipmentUsed: equipmentUsed || '',
      supervisorName: supervisorName || '',
      supervisorEvaluation: supervisorEvaluation || '',
      assessedDate: assessedDate || new Date().toISOString().split('T')[0],
      createdAt: new Date().toISOString(),
    };
    if (!Array.isArray((db as any).v26TvetAssessments)) (db as any).v26TvetAssessments = [];
    (db as any).v26TvetAssessments.unshift(record);
    writeServerDB(db);
    res.status(201).json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', record });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ---------------------------------------------------------------------------
// 5. Timetable Versioning, Role Views & Alternative Period Suggestions
// ---------------------------------------------------------------------------
router.get('/timetable/versions', async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    if (exec) {
      const versions = await v26AcademicRepo.listTimetableVersions(exec, schoolId);
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', versions });
    }
    const versions = ((db as any).v26TimetableVersions || []).filter((v: any) => belongsToTenant(v.schoolId, schoolId));
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', versions });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/timetable/versions/publish', requireRoles(...ACAD_ADMIN_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { versionLabel, academicYear, periodLabel, slots } = req.body || {};
    const effectiveSlots = Array.isArray(slots)
      ? slots
      : ((db as any).timetableSlots || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
    const conflicts = detectTimetableConflicts(effectiveSlots);
    if (conflicts.length > 0) {
      return res.status(409).json({
        success: false,
        code: 'TIMETABLE_CONFLICTS_EXIST',
        error: `Cannot publish timetable with ${conflicts.length} unresolved conflict(s).`,
        conflicts,
      });
    }
    if (exec) {
      const version = await v26AcademicRepo.publishTimetableVersion(
        exec,
        schoolId,
        { versionLabel: versionLabel || `TT-${Date.now()}`, academicYear, periodLabel, conflictCount: 0, slotsSnapshot: effectiveSlots },
        req.user?.id || 'admin'
      );
      return res.status(201).json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', solverEngine: 'CONSTRAINT_SOLVER_DETERMINISTIC', version });
    }
    const version = {
      id: `ttv-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      versionLabel: versionLabel || `TT-${Date.now()}`,
      academicYear: academicYear || '',
      periodLabel: periodLabel || '',
      solverEngine: 'CONSTRAINT_SOLVER_DETERMINISTIC',
      conflictCount: 0,
      status: 'PUBLISHED',
      slotsSnapshot: effectiveSlots,
      publishedAt: new Date().toISOString(),
    };
    if (!Array.isArray((db as any).v26TimetableVersions)) (db as any).v26TimetableVersions = [];
    for (const prev of (db as any).v26TimetableVersions) {
      if (belongsToTenant(prev.schoolId, schoolId) && prev.status === 'PUBLISHED') prev.status = 'SUPERSEDED';
    }
    (db as any).v26TimetableVersions.unshift(version);
    writeServerDB(db);
    res.status(201).json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', solverEngine: 'CONSTRAINT_SOLVER_DETERMINISTIC', version });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/timetable/view/:mode', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const mode = String(req.params.mode || 'overview').toLowerCase();
  const filter = String(req.query.filter || '').trim().toLowerCase();
  let slots = ((db as any).timetableSlots || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  if (mode === 'teacher' && filter) slots = slots.filter((s: any) => String(s.teacherName || s.teacherId || '').toLowerCase().includes(filter));
  if (mode === 'class' && filter) slots = slots.filter((s: any) => String(s.classGrade || '').toLowerCase().includes(filter));
  if (mode === 'room' && filter) slots = slots.filter((s: any) => String(s.roomName || '').toLowerCase().includes(filter));
  res.json({ success: true, mode, filter, count: slots.length, slots });
});

router.post('/timetable/suggest-alternatives', (req: AuthenticatedRequest, res) => {
  const { existingSlots, teacherId, roomName, classGrade, days, periods } = req.body || {};
  const occupied = new Set<string>();
  for (const s of existingSlots || []) {
    if ((teacherId && s.teacherId === teacherId) || (roomName && s.roomName === roomName) || (classGrade && s.classGrade === classGrade)) {
      occupied.add(`${s.day}:${s.period}`);
    }
  }
  const dayList = Array.isArray(days) && days.length ? days : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const periodList = Array.isArray(periods) && periods.length ? periods : [1, 2, 3, 4, 5, 6, 7, 8];
  const alternatives: Array<{ day: string; period: number }> = [];
  for (const d of dayList) {
    for (const p of periodList) {
      if (!occupied.has(`${d}:${p}`)) alternatives.push({ day: d, period: p });
      if (alternatives.length >= 10) break;
    }
    if (alternatives.length >= 10) break;
  }
  res.json({ success: true, engine: 'CONSTRAINT_SOLVER_DETERMINISTIC', alternatives });
});

// ---------------------------------------------------------------------------
// 6. Institutional Finance & Double-Entry Accounting (Periods, CoA, Statements, Recon)
// ---------------------------------------------------------------------------
router.get('/finance/chart-of-accounts', requireRoles(...FIN_ADMIN_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const scope = req.query.ledgerScope ? String(req.query.ledgerScope) : undefined;
    if (exec) {
      const accounts = await v26FinanceRepo.listChartOfAccounts(exec, schoolId, scope);
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', accounts });
    }
    const accounts = ((db as any).v26ChartOfAccounts || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId) && (!scope || a.ledgerScope === scope));
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', accounts });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/finance/chart-of-accounts', requireRoles(...FIN_ADMIN_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { ledgerScope, accountCode, accountName, accountType } = req.body || {};
    if (!['SCHOOL_FEES', 'PLATFORM_SUBSCRIPTION'].includes(ledgerScope)) {
      return res.status(400).json({ success: false, error: 'ledgerScope must be SCHOOL_FEES or PLATFORM_SUBSCRIPTION.' });
    }
    if (!accountCode || !accountName || !['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'].includes(accountType)) {
      return res.status(400).json({ success: false, error: 'accountCode, accountName, and valid accountType are required.' });
    }
    if (exec) {
      const account = await v26FinanceRepo.upsertAccount(exec, schoolId, { ledgerScope, accountCode, accountName, accountType });
      return res.status(201).json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', account });
    }
    const account = { id: `coa-${Date.now()}`, schoolId, ledgerScope, accountCode, accountName, accountType, isActive: true };
    if (!Array.isArray((db as any).v26ChartOfAccounts)) (db as any).v26ChartOfAccounts = [];
    (db as any).v26ChartOfAccounts.push(account);
    writeServerDB(db);
    res.status(201).json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', account });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/finance/periods', requireRoles(...FIN_ADMIN_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    if (exec) {
      const periods = await v26FinanceRepo.listFinancialPeriods(exec, schoolId);
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', periods });
    }
    const periods = ((db as any).v26FinancialPeriods || []).filter((p: any) => belongsToTenant(p.schoolId, schoolId));
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', periods });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/finance/periods', requireRoles(...FIN_ADMIN_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { periodLabel, startDate, endDate, accountingBasis } = req.body || {};
    if (!periodLabel || !startDate || !endDate) {
      return res.status(400).json({ success: false, error: 'periodLabel, startDate, and endDate are required.' });
    }
    if (exec) {
      const period = await v26FinanceRepo.createFinancialPeriod(exec, schoolId, { periodLabel, startDate, endDate, accountingBasis });
      return res.status(201).json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', period });
    }
    const period = { id: `fp-${Date.now()}`, schoolId, periodLabel, startDate, endDate, accountingBasis: accountingBasis || 'ACCRUAL', status: 'OPEN' };
    if (!Array.isArray((db as any).v26FinancialPeriods)) (db as any).v26FinancialPeriods = [];
    (db as any).v26FinancialPeriods.unshift(period);
    writeServerDB(db);
    res.status(201).json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', period });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/finance/periods/:id/close', requireRoles(...FIN_ADMIN_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    if (exec) {
      const period = await v26FinanceRepo.closeFinancialPeriod(exec, schoolId, req.params.id, req.user?.id || 'bursar');
      if (!period) return res.status(404).json({ success: false, error: 'Financial period not found.' });
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', period });
    }
    const period = ((db as any).v26FinancialPeriods || []).find((p: any) => p.id === req.params.id && belongsToTenant(p.schoolId, schoolId));
    if (!period) return res.status(404).json({ success: false, error: 'Financial period not found.' });
    period.status = 'CLOSED';
    period.closedAt = new Date().toISOString();
    period.closedByUserId = req.user?.id;
    writeServerDB(db);
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', period });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/finance/periods/:id/reopen', requireRoles('School Owner', 'Administrator', 'Super Administrator'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const reason = String(req.body?.reason || '').trim();
    if (!reason) return res.status(400).json({ success: false, error: 'A clear reason is required to reopen a closed financial period.' });
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    if (exec) {
      const period = await v26FinanceRepo.reopenFinancialPeriod(exec, schoolId, req.params.id, reason, req.user?.id || 'owner');
      if (!period) return res.status(404).json({ success: false, error: 'Financial period not found.' });
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', period });
    }
    const period = ((db as any).v26FinancialPeriods || []).find((p: any) => p.id === req.params.id && belongsToTenant(p.schoolId, schoolId));
    if (!period) return res.status(404).json({ success: false, error: 'Financial period not found.' });
    period.status = 'REOPENED';
    period.reopenReason = reason;
    period.reopenedByUserId = req.user?.id;
    writeServerDB(db);
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', period });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/finance/journals', requireRoles(...FIN_ADMIN_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { ledgerScope, entryDate, description, sourceRef, lines } = req.body || {};
    if (!['SCHOOL_FEES', 'PLATFORM_SUBSCRIPTION'].includes(ledgerScope)) {
      return res.status(400).json({ success: false, error: 'ledgerScope must be SCHOOL_FEES or PLATFORM_SUBSCRIPTION.' });
    }
    if (!Array.isArray(lines) || lines.length < 2) {
      return res.status(400).json({ success: false, error: 'At least 2 balanced journal lines are required.' });
    }
    const dateStr = entryDate || new Date().toISOString().split('T')[0];
    if (exec) {
      const result = await v26FinanceRepo.postBalancedJournalWithPeriodCheck(
        exec,
        schoolId,
        { ledgerScope, entryDate: dateStr, description, sourceRef, lines },
        req.user?.id || 'bursar'
      );
      if (result.status !== 201) return res.status(result.status).json({ success: false, code: (result as any).code, error: (result as any).error });
      return res.status(201).json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', ...result });
    }
    const totalDebit = lines.reduce((s: number, l: any) => s + Number(l.debitAmount || 0), 0);
    const totalCredit = lines.reduce((s: number, l: any) => s + Number(l.creditAmount || 0), 0);
    if (Math.abs(totalDebit - totalCredit) >= 0.01) {
      return res.status(400).json({ success: false, code: 'UNBALANCED_JOURNAL', error: 'Journal entry must balance.' });
    }
    const closed = ((db as any).v26FinancialPeriods || []).find(
      (p: any) => belongsToTenant(p.schoolId, schoolId) && p.status === 'CLOSED' && dateStr >= p.startDate && dateStr <= p.endDate
    );
    if (closed) return res.status(409).json({ success: false, code: 'PERIOD_CLOSED', error: `Period "${closed.periodLabel}" is CLOSED.` });
    const journalRef = `JRN-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    if (!Array.isArray((db as any).accountingEntries)) (db as any).accountingEntries = [];
    for (const l of lines) {
      (db as any).accountingEntries.push({
        id: `ae-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        schoolId,
        ledgerScope,
        journalRef,
        entryDate: dateStr,
        ...l,
        description: description || '',
        createdByUserId: req.user?.id,
      });
    }
    writeServerDB(db);
    res.status(201).json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', journalRef, totalDebit, totalCredit });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/finance/statements', requireRoles(...FIN_ADMIN_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const ledgerScope = (String(req.query.ledgerScope || 'SCHOOL_FEES') === 'PLATFORM_SUBSCRIPTION'
      ? 'PLATFORM_SUBSCRIPTION'
      : 'SCHOOL_FEES') as 'SCHOOL_FEES' | 'PLATFORM_SUBSCRIPTION';
    const startDate = req.query.startDate ? String(req.query.startDate) : undefined;
    const endDate = req.query.endDate ? String(req.query.endDate) : undefined;
    const basis = String(req.query.accountingBasis || 'ACCRUAL').toUpperCase() === 'CASH' ? 'CASH' : 'ACCRUAL';
    if (exec) {
      const statements = await v26FinanceRepo.getStatements(exec, schoolId, { ledgerScope, startDate, endDate, accountingBasis: basis });
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', liveSettlementEnabled: false, statements });
    }
    const entries: JournalLineInput[] = ((db as any).accountingEntries || [])
      .filter((e: any) => belongsToTenant(e.schoolId, schoolId) && e.ledgerScope === ledgerScope)
      .map((e: any) => ({
        accountCode: e.accountCode,
        accountName: e.accountName,
        accountType: e.accountType,
        debitAmount: Number(e.debitAmount || 0),
        creditAmount: Number(e.creditAmount || 0),
      }));
    const statements = computeFinancialStatements(entries, { ledgerScope, periodLabel: 'JSON_LEDGER', accountingBasis: basis });
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', liveSettlementEnabled: false, statements });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/finance/reconciliations', requireRoles(...FIN_ADMIN_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    if (exec) {
      const reconciliations = await v26FinanceRepo.listReconciliations(exec, schoolId);
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', reconciliations });
    }
    const reconciliations = ((db as any).v26BankReconciliations || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', reconciliations });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/finance/reconciliations', requireRoles(...FIN_ADMIN_ROLES), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { ledgerScope, accountLabel, statementDate, statementBalance, cashbookBalance, unmatchedItems } = req.body || {};
    if (!accountLabel || !statementDate || statementBalance === undefined || cashbookBalance === undefined) {
      return res.status(400).json({ success: false, error: 'accountLabel, statementDate, statementBalance, and cashbookBalance are required.' });
    }
    if (exec) {
      const rec = await v26FinanceRepo.createReconciliation(
        exec,
        schoolId,
        { ledgerScope, accountLabel, statementDate, statementBalance, cashbookBalance, unmatchedItems },
        req.user?.id || 'bursar'
      );
      return res.status(201).json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', reconciliation: rec });
    }
    const variance = Number((Number(statementBalance) - Number(cashbookBalance)).toFixed(2));
    const rec = {
      id: `brec-${Date.now()}`,
      schoolId,
      ledgerScope: ledgerScope || 'SCHOOL_FEES',
      accountLabel,
      statementDate,
      statementBalance: Number(statementBalance),
      cashbookBalance: Number(cashbookBalance),
      variance,
      status: Math.abs(variance) < 0.01 ? 'RECONCILED' : 'DISCREPANCY_OPEN',
      unmatchedItems: unmatchedItems || [],
    };
    if (!Array.isArray((db as any).v26BankReconciliations)) (db as any).v26BankReconciliations = [];
    (db as any).v26BankReconciliations.unshift(rec);
    writeServerDB(db);
    res.status(201).json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', reconciliation: rec });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ---------------------------------------------------------------------------
// 7. Unified Academic & Financial Reporting Centre + RBAC CSV Export
// ---------------------------------------------------------------------------
router.get('/reports/summary', requireRoles(...ACAD_ADMIN_ROLES, 'Bursar', 'Accountant', 'Teacher', 'Lecturer'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const sector = resolveAuthoritativeSector(db, schoolId);
  const students = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  const markSheets = (db.markSheets || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId));
  const reportCards = (db.reportCards || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
  const feeAccounts = (db.studentFeeAccounts || []).filter((f: any) => belongsToTenant(f.schoolId, schoolId));
  const payments = (db.paymentRecords || []).filter((p: any) => belongsToTenant(p.schoolId, schoolId));
  const timetableSlots = (db.timetableSlots || []).filter((t: any) => belongsToTenant(t.schoolId, schoolId));
  const totalPaid = payments.reduce((sum: number, p: any) => sum + Number(p.amountPaid || p.amount || 0), 0);

  res.json({
    success: true,
    schoolId,
    sector,
    summary: {
      studentsCount: students.length,
      markSheetsCount: markSheets.length,
      reportCardsCount: reportCards.length,
      timetableSlotsCount: timetableSlots.length,
      feeAccountsCount: feeAccounts.length,
      paymentsCount: payments.length,
      totalFeePaymentsRecorded: Number(totalPaid.toFixed(2)),
    },
    generatedAt: new Date().toISOString(),
  });
});

router.get('/reports/export/:entity', requireRoles(...ACAD_ADMIN_ROLES, 'Bursar', 'Accountant'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const entity = String(req.params.entity || '').toLowerCase();
  let rows: string[][] = [];

  if (entity === 'students') {
    rows = [['AdmissionNumber', 'FullName', 'ClassGrade', 'Stream', 'Status']];
    for (const s of (db.students || []).filter((x: any) => belongsToTenant(x.schoolId, schoolId))) {
      rows.push([s.admissionNumber || '', s.fullName || '', s.classGrade || '', s.stream || '', s.status || '']);
    }
  } else if (entity === 'payments') {
    rows = [['ReceiptOrRef', 'StudentId', 'Amount', 'Method', 'Date', 'Status']];
    for (const p of (db.paymentRecords || []).filter((x: any) => belongsToTenant(x.schoolId, schoolId))) {
      rows.push([p.reference || p.id || '', p.studentId || '', String(p.amountPaid || p.amount || 0), p.method || '', p.paymentDate || '', p.status || '']);
    }
  } else if (entity === 'mark-sheets') {
    rows = [['Id', 'ExamTitle', 'ClassGrade', 'Subject', 'Status', 'Published']];
    for (const m of (db.markSheets || []).filter((x: any) => belongsToTenant(x.schoolId, schoolId))) {
      rows.push([m.id || '', m.examTitle || '', m.classGrade || '', m.subjectName || '', m.status || '', String(Boolean(m.isPublished))]);
    }
  } else {
    return res.status(400).json({ success: false, error: 'Unsupported export entity. Use students, payments, or mark-sheets.' });
  }

  const csv = rows.map((r) => r.map(csvCell).join(',')).join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="schoolsoul-v26-${entity}.csv"`);
  res.send(csv);
});

export default router;
