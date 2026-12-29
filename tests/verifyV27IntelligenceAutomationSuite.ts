/**
 * SchoolSoul OS — V27.0 Intelligence, AI & Operational Automation Verification Suite
 * Runs strictly on an isolated in-memory PGlite (PostgreSQL 19.0 WASM) instance
 * and isolated test tenants (v27-prim-a, v27-sec-a, v27-he-a).
 * NEVER mutates live data/schoolsoul_db.json or protected institutions.
 */

import fs from 'fs';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import express from 'express';
import { createRequire } from 'module';

import { authenticateJWT, generateJWT } from '../server/middleware/authMiddleware';
import { ALL_V27_TENANT_SCOPED_TABLES } from '../server/db/relational/schema.sql';
import { initializeV27RelationalSchema, setOperationalPgExecutor } from '../server/db/relational/operationalAdapter';
import { migrateV27DataToPostgres } from '../server/db/relational/v27Migrator';
import { runV27Reconciliation } from '../server/db/relational/v27Reconciliation';
import { runV27AdditiveMigrations, rollbackV27AdditiveMigration } from '../server/db/v27IntelligenceMigration';
import { withTransaction, withTenantContext } from '../server/db/relational/storageEngine';
import { minimizePromptContext } from '../server/services/aiProviderService';
import {
  computeFinanceIntelligence,
  computeHigherEdInsights,
  computePrimaryInsights,
  computeSecondaryInsights,
  computeTimetableUtilization,
  evaluateStudentEarlyWarnings,
} from '../server/services/v27IntelligenceEngine';
import v27OperationsRoutes from '../server/routes/v27Operations';
import academicIntelligenceRoutes from '../server/routes/academicIntelligence';

interface TestResult {
  category: string;
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

const DB_FILE = path.join(process.cwd(), 'data', 'schoolsoul_db.json');

function sha256File(p: string) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

async function api(baseUrl: string, method: string, route: string, token?: string, body?: any) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  return { status: res.status, data };
}

function startTestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(authenticateJWT);
  app.use('/api/v27', v27OperationsRoutes);
  app.use('/api/academic-intelligence', academicIntelligenceRoutes);
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function wrapPglite(pg: any) {
  return {
    async query(sql: string, params?: any[]) {
      const hasParams = Array.isArray(params) && params.length > 0;
      const isMulti = !hasParams && sql.split(';').map((s) => s.trim()).filter(Boolean).length > 1;
      if (isMulti) {
        const resList = await pg.exec(sql);
        const last = resList[resList.length - 1] || { rows: [], affectedRows: 0 };
        return { rows: last.rows || [], rowCount: last.affectedRows ?? (last.rows ? last.rows.length : 0) };
      }
      const res = await pg.query(sql, params || []);
      return { rows: res.rows || [], rowCount: res.affectedRows ?? (res.rows ? res.rows.length : 0) };
    },
  };
}

async function main() {
  const results: TestResult[] = [];
  const check = (category: string, id: string, name: string, passed: boolean, details: string) => {
    results.push({ category, id, name, passed, details });
    console.log(`${passed ? 'PASS' : 'FAIL'} [${id}] ${name} — ${details}`);
  };

  const preHash = sha256File(DB_FILE);
  const liveDb = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));

  // T01: Additive JSON migration idempotency & clean rollback (in memory copy)
  {
    const clone = JSON.parse(JSON.stringify(liveDb));
    const first = runV27AdditiveMigrations(clone);
    const second = runV27AdditiveMigrations(clone);
    const rb = rollbackV27AdditiveMigration(clone);
    check(
      'Migration',
      'V27-01',
      'Additive JSON migration idempotent & cleanly reversible',
      first.version === '2026.27.0' && second.alreadyCurrent === true && rb.rolledBack === true,
      `firstMigrated=${first.migrated}, secondAlreadyCurrent=${second.alreadyCurrent}, rolledBackKeys=${rb.removedKeys.length}`
    );
  }

  // Boot isolated PGlite
  const reqCjs = createRequire(import.meta.url);
  let PGlite: any;
  for (const c of ['@electric-sql/pglite', '/tmp/v22-pgtest/node_modules/@electric-sql/pglite']) {
    try { PGlite = reqCjs(c).PGlite; if (PGlite) break; } catch {}
  }
  if (!PGlite) throw new Error('@electric-sql/pglite not found. Run npm install.');
  const pg = new PGlite();
  const exec = wrapPglite(pg);

  const init = await initializeV27RelationalSchema(exec);
  const tableCheck = await exec.query(`SELECT COUNT(*)::int AS cnt FROM information_schema.tables WHERE table_schema='public'`);
  const rlsCheck = await exec.query(`SELECT COUNT(*)::int AS cnt FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND c.relrowsecurity=TRUE AND c.relforcerowsecurity=TRUE`);
  check(
    'Database',
    'V27-02',
    'PostgreSQL schema extended to 81 tables (5 global + 76 FORCE RLS)',
    init.totalTables === 81 && init.tenantScopedRlsTables === 76 && tableCheck.rows[0].cnt === 81 && rlsCheck.rows[0].cnt === 76,
    `total=${tableCheck.rows[0].cnt}, forceRls=${rlsCheck.rows[0].cnt}, expectedTenantRls=${ALL_V27_TENANT_SCOPED_TABLES.length}`
  );

  // T03: Migrate live JSON copy into isolated PGlite & reconcile
  await migrateV27DataToPostgres(exec, liveDb);
  const recon = await runV27Reconciliation(exec, liveDb);
  check(
    'Reconciliation',
    'V27-03',
    'JSON-to-PostgreSQL migration & V27 reconciliation pass with zero discrepancies',
    recon.v27Passed === true && recon.v26Discrepancies.length === 0,
    `v27Passed=${recon.v27Passed}, discrepancies=${recon.v26Discrepancies.length}, marks=${recon.academicCounts.targetStudentMarks}, reportCards=${recon.academicCounts.targetReportCards}`
  );

  // Seed isolated synthetic tenants in PGlite
  await withTransaction(exec, async (tx) => {
    await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
    await tx.query(`INSERT INTO ss_institutions (id, name, operating_sector, sector_locked) VALUES ('v27-prim-a','V27 Test Primary','PRIMARY',TRUE), ('v27-sec-a','V27 Test Secondary','SECONDARY',TRUE), ('v27-he-a','V27 Test University','HIGHER_EDUCATION',TRUE) ON CONFLICT (id) DO NOTHING`);
    await tx.query(`INSERT INTO ss_students (id, school_id, admission_number, full_name, status) VALUES ('stu-v27-1','v27-sec-a','ADM-V27-001','Test Learner One','Active'), ('stu-v27-2','v27-sec-a','ADM-V27-002','Test Learner Two','Active') ON CONFLICT (id) DO NOTHING`);
  });

  setOperationalPgExecutor(exec, 'PGLITE_V27_TEST');
  const { server, baseUrl } = await startTestServer();

  const mkToken = (schoolId: string, role: string, id: string, extra?: any) =>
    generateJWT({ id, username: id, fullName: `Test ${role}`, role, schoolId, ...extra });

  const secAdmin = mkToken('v27-sec-a', 'School Owner', 'u-sec-owner');
  const secTeacher = mkToken('v27-sec-a', 'Teacher', 'u-sec-teacher');
  const secBursar = mkToken('v27-sec-a', 'Bursar', 'u-sec-bursar');
  const secParent = mkToken('v27-sec-a', 'Parent', 'u-sec-parent');
  const primOwner = mkToken('v27-prim-a', 'School Owner', 'u-prim-owner');
  const heOwner = mkToken('v27-he-a', 'School Owner', 'u-he-owner');

  try {
    // T04: Early warning deterministic engine (configurable thresholds, consecutive absences, lateness, decline, combined)
    const ewAlerts = evaluateStudentEarlyWarnings({
      students: [{ id: 'stu-ew-1', classGrade: 'S.3', sector: 'SECONDARY' }],
      attendance: [
        { studentId: 'stu-ew-1', date: '2026-12-01', status: 'Absent' },
        { studentId: 'stu-ew-1', date: '2026-12-02', status: 'Absent' },
        { studentId: 'stu-ew-1', date: '2026-12-03', status: 'Absent' },
        { studentId: 'stu-ew-1', date: '2026-12-04', status: 'Late' },
        { studentId: 'stu-ew-1', date: '2026-12-05', status: 'Late' },
      ],
      marks: [
        { studentId: 'stu-ew-1', score: 80, createdAt: '2026-09-01' },
        { studentId: 'stu-ew-1', score: 78, createdAt: '2026-09-10' },
        { studentId: 'stu-ew-1', score: 42, createdAt: '2026-11-01' },
        { studentId: 'stu-ew-1', score: 38, createdAt: '2026-11-10' },
      ],
      rules: {
        attendanceMinPct: 80,
        consecutiveAbsencesThreshold: 3,
        repeatedLatenessThreshold: 2,
        failingMarkThresholdPct: 50,
        gradeDeclineDeltaPct: 12,
      },
      defaultSector: 'SECONDARY',
    });
    check(
      'EarlyWarning',
      'V27-04',
      'Early-warning detects consecutive absences, repeated lateness, academic decline & combined flag',
      ewAlerts.length === 1 && ewAlerts[0].alertCategory === 'COMBINED' && ewAlerts[0].severity === 'CRITICAL' && ewAlerts[0].nonPunitiveSupportOnly && ewAlerts[0].safeguardingExcluded,
      `alerts=${ewAlerts.length}, category=${ewAlerts[0]?.alertCategory}, indicators=${ewAlerts[0]?.indicators.map((i) => i.code).join(',')}`
    );

    // T05: Early warning rules PUT/GET & intervention creation on PostgreSQL
    const putRule = await api(baseUrl, 'PUT', '/api/v27/early-warning/rules', secAdmin, {
      attendanceMinPct: 85,
      consecutiveAbsencesThreshold: 2,
      repeatedLatenessThreshold: 3,
      failingMarkThresholdPct: 55,
      gradeDeclineDeltaPct: 10,
    });
    const getRule = await api(baseUrl, 'GET', '/api/v27/early-warning/rules', secTeacher);
    const createdAlertId = await withTenantContext(exec, 'v27-sec-a', async (tx) => {
      const r = await tx.query(
        `INSERT INTO ss_intelligence_alerts (id, school_id, student_id, sector, alert_category, severity, title, evidence_summary)
         VALUES ('ia-test-1','v27-sec-a','stu-v27-1','SECONDARY','COMBINED','HIGH','Support Flag','Evidence') RETURNING id`
      );
      return r.rows[0].id;
    });
    const rev = await api(baseUrl, 'PATCH', `/api/v27/early-warning/alerts/${createdAlertId}/review`, secTeacher, {
      reviewStatus: 'INTERVENTION_ACTIVE',
      reviewNotes: 'Counseling meeting scheduled',
    });
    const intv = await api(baseUrl, 'POST', '/api/v27/early-warning/interventions', secTeacher, {
      alertId: createdAlertId,
      studentId: 'stu-v27-1',
      interventionType: 'REMEDIAL_TUTORING',
      actionPlan: 'Twice weekly math catch-up sessions',
      followUpDate: '2027-01-15',
    });
    check(
      'EarlyWarning',
      'V27-05',
      'Configurable rules, alert review & learner intervention persist in PostgreSQL',
      putRule.status === 200 && getRule.data?.rules?.attendanceMinPct === 85 && rev.status === 200 && intv.status === 201,
      `put=${putRule.status}, minPct=${getRule.data?.rules?.attendanceMinPct}, rev=${rev.status}, intv=${intv.status}`
    );

    // T06: Sector insights (Primary, Secondary, Higher Ed/TVET)
    const primIns = computePrimaryInsights({
      students: [{ id: 'p1', schoolId: 'v27-prim-a' }],
      nurseryCompetencies: [{ schoolId: 'v27-prim-a', learningArea: 'Numeracy', rating: 'Needs Support' }],
      v26PleReadinessRecords: [{ schoolId: 'v27-prim-a', readinessBand: 'DEVELOPING' }],
      timetableSlots: [{ schoolId: 'v27-prim-a', teacherName: 'Ms. K' }],
    }, 'v27-prim-a');
    const secIns = computeSecondaryInsights({
      students: [{ id: 's1', schoolId: 'v27-sec-a' }, { id: 's2', schoolId: 'v27-sec-a' }, { id: 's3', schoolId: 'v27-sec-a' }],
      studentMarks: [
        { schoolId: 'v27-sec-a', studentId: 's1', subjectName: 'Math', score: 90 },
        { schoolId: 'v27-sec-a', studentId: 's2', subjectName: 'Math', score: 60 },
        { schoolId: 'v27-sec-a', studentId: 's3', subjectName: 'Math', score: 30 },
      ],
      studentAttendance: [
        { schoolId: 'v27-sec-a', studentId: 's1', status: 'Present' }, { schoolId: 'v27-sec-a', studentId: 's1', status: 'Present' },
        { schoolId: 'v27-sec-a', studentId: 's2', status: 'Present' }, { schoolId: 'v27-sec-a', studentId: 's2', status: 'Absent' },
        { schoolId: 'v27-sec-a', studentId: 's3', status: 'Absent' }, { schoolId: 'v27-sec-a', studentId: 's3', status: 'Absent' },
      ],
      exeatPasses: [{ schoolId: 'v27-sec-a', status: 'PENDING' }],
      aLevelCombinations: [{ schoolId: 'v27-sec-a' }],
    }, 'v27-sec-a');
    const heIns = computeHigherEdInsights({
      students: [{ id: 'h1', schoolId: 'v27-he-a' }],
      v26Transcripts: [{ schoolId: 'v27-he-a', cgpa: 3.8, creditsEarned: 124, status: 'APPROVED', academicStanding: 'GOOD_STANDING' }],
      v26TvetAssessments: [{ schoolId: 'v27-he-a', competencyStatus: 'COMPETENT' }],
      courseRegistrations: [{ schoolId: 'v27-he-a' }],
      studentMarks: [{ schoolId: 'v27-he-a', score: 45 }],
    }, 'v27-he-a');
    check(
      'SectorInsights',
      'V27-06',
      'Primary, Secondary & Higher Ed/TVET intelligence engines compute accurate metrics',
      primIns.officialUnebConnected === false && primIns.plePracticeReadiness.totalRecords === 1 && secIns.attendanceMarkCorrelation.pearsonR === 1 && heIns.progressionAndCredits.estimatedGraduationReadyCount === 1 && heIns.tvetPracticalSkills.byCompetencyStatus.COMPETENT === 1,
      `primPle=${primIns.plePracticeReadiness.totalRecords}, secCorr=${secIns.attendanceMarkCorrelation.pearsonR}, heGradEst=${heIns.progressionAndCredits.estimatedGraduationReadyCount}`
    );

    // T07: Cross-sector enforcement (403)
    const primTriesSec = await api(baseUrl, 'GET', '/api/v27/sector/secondary/insights', primOwner);
    const secTriesHe = await api(baseUrl, 'GET', '/api/v27/sector/higher-ed/insights', secAdmin);
    const heTriesPrim = await api(baseUrl, 'GET', '/api/v27/sector/primary/insights', heOwner);
    check(
      'SectorIsolation',
      'V27-07',
      'Cross-sector intelligence endpoints strictly return HTTP 403',
      primTriesSec.status === 403 && secTriesHe.status === 403 && heTriesPrim.status === 403,
      `prim->sec=${primTriesSec.status}, sec->he=${secTriesHe.status}, he->prim=${heTriesPrim.status}`
    );

    // T08: Finance intelligence forecast & advisory anomaly detection
    const finIntel = computeFinanceIntelligence({
      studentFeeAccounts: [{ schoolId: 'v27-sec-a', netBilledUGX: 1000000, totalPaidUGX: 500000 }],
      paymentRecords: [
        { id: 'pay-1', schoolId: 'v27-sec-a', studentId: 's1', amountUGX: 250000, paymentDate: '2026-12-01', status: 'Completed' },
        { id: 'pay-2', schoolId: 'v27-sec-a', studentId: 's1', amountUGX: 250000, paymentDate: '2026-12-01', status: 'Completed' },
        { id: 'pay-3', schoolId: 'v27-sec-a', studentId: 's2', amountUGX: -50000, paymentDate: '2026-12-02', status: 'REVERSED' },
        { id: 'pay-4', schoolId: 'v27-sec-a', amountUGX: 100000, paymentDate: '2026-12-03', status: 'Completed' },
      ],
      feeReceipts: [{ schoolId: 'v27-sec-a' }],
      v26BankReconciliations: [{ id: 'br-1', schoolId: 'v27-sec-a', accountLabel: 'Main Bank', variance: 150000 }],
    }, 'v27-sec-a');
    const types = new Set(finIntel.anomalies.map((a) => a.type));
    check(
      'FinanceIntel',
      'V27-08',
      'Finance anomaly detector flags duplicate, reversal, unallocated & reconciliation variance (advisory only)',
      types.has('DUPLICATE_PAYMENT_SIGNATURE') && types.has('UNUSUAL_REVERSAL') && types.has('UNALLOCATED_PAYMENT') && types.has('RECONCILIATION_DISCREPANCY') && finIntel.forecast.isForecast && finIntel.liveSettlementEnabled === false,
      `anomalies=${Array.from(types).join(',')}, forecastUGX=${finIntel.forecast.projectedValue}`
    );

    // T09: Timetable utilization & workload rationale
    const ttUtil = computeTimetableUtilization({
      timetableSlots: [
        { schoolId: 'v27-sec-a', day: 'Monday', period: 1, teacherId: 't1', teacherName: 'Mr A', roomName: 'R1', classGrade: 'S1' },
        { schoolId: 'v27-sec-a', day: 'Monday', period: 2, teacherId: 't1', teacherName: 'Mr A', roomName: 'R1', classGrade: 'S2' },
        { schoolId: 'v27-sec-a', day: 'Monday', period: 3, teacherId: 't1', teacherName: 'Mr A', roomName: 'R1', classGrade: 'S3' },
        { schoolId: 'v27-sec-a', day: 'Monday', period: 1, teacherId: 't2', teacherName: 'Ms B', roomName: 'R2', classGrade: 'S4' },
      ],
    }, 'v27-sec-a');
    check(
      'TimetableIntel',
      'V27-09',
      'Timetable utilization computes teacher workload balance, room utilization & rationale',
      ttUtil.totalSlots === 4 && ttUtil.hardConstraintsOverridableByAi === false && ttUtil.roomUtilization.length === 2,
      `slots=${ttUtil.totalSlots}, avgLoad=${ttUtil.workloadStats.avgPeriodsPerTeacher}, rooms=${ttUtil.roomUtilization.length}`
    );

    // T10: PII minimization strips email, phone, NIN, and safeguarding/medical lines
    const minOut = minimizePromptContext(
      'Student summary ok.\nContact: parent@example.com / +256 772 123456\nNIN: CM901234567890\nSafeguarding confidential case #12\nDiagnosis: asthma'
    );
    check(
      'Privacy',
      'V27-10',
      'PII minimization redacts emails, phones, NINs & strips safeguarding/medical lines',
      !minOut.sanitized.includes('parent@example.com') && !minOut.sanitized.includes('772 123456') && !minOut.sanitized.includes('CM901234567890') && !minOut.sanitized.includes('Safeguarding') && !minOut.sanitized.includes('Diagnosis'),
      `redactedCount=${minOut.redactedCount}`
    );

    // T11: Assistant honest fallback when AI provider unavailable + audit log recorded without PII
    const qRes = await api(baseUrl, 'POST', '/api/v27/assistant/query', secAdmin, {
      prompt: 'Summarize enrolment and email alice@example.com',
      __forceUnavailable: true,
    });
    const auditRes = await api(baseUrl, 'GET', '/api/v27/assistant/audit', secAdmin);
    const hasLog = Array.isArray(auditRes.data?.logs) && auditRes.data.logs.length >= 1;
    const rawEmailInAudit = JSON.stringify(auditRes.data?.logs || []).includes('alice@example.com');
    check(
      'Assistant',
      'V27-11',
      'Unavailable AI provider returns honest deterministic summary & logs metadata audit without raw PII',
      qRes.status === 200 && qRes.data.aiGenerated === false && qRes.data.fallbackUsed === true && hasLog && !rawEmailInAudit,
      `status=${qRes.status}, providerStatus=${qRes.data.providerStatus}, auditLogs=${auditRes.data?.logs?.length}`
    );

    // T12: Autonomous high-stakes AI decision blocked (403 AI_AUTONOMOUS_DECISION_BLOCKED)
    const blkV27 = await api(baseUrl, 'POST', '/api/v27/assistant/propose-action', secAdmin, {
      actionType: 'APPROVE_GRADUATION',
      summary: 'Auto graduate cohort',
    });
    const blkLegacy = await api(baseUrl, 'POST', '/api/academic-intelligence/ai/autonomous-decision', secAdmin, {
      decisionType: 'ALTER_GRADE',
    });
    check(
      'AIGovernance',
      'V27-12',
      'Autonomous AI decisions blocked with HTTP 403 AI_AUTONOMOUS_DECISION_BLOCKED',
      blkV27.status === 403 && blkV27.data?.code === 'AI_AUTONOMOUS_DECISION_BLOCKED' && blkLegacy.status === 403,
      `v27=${blkV27.status}/${blkV27.data?.code}, legacy=${blkLegacy.status}`
    );

    // T13: Safe assistant action requires human confirmation (DRAFT -> CONFIRMED)
    const prop = await api(baseUrl, 'POST', '/api/v27/assistant/propose-action', secTeacher, {
      actionType: 'CREATE_FOLLOW_UP_REMINDER',
      summary: 'Follow up with learner guardian on attendance',
      payload: { topic: 'Attendance check-in' },
    });
    const conf = await api(baseUrl, 'POST', `/api/v27/assistant/confirm-action/${prop.data?.proposal?.id}`, secTeacher, { confirm: true });
    check(
      'AIGovernance',
      'V27-13',
      'Allowed assistant action follows DRAFT -> human CONFIRMED workflow',
      prop.status === 201 && prop.data?.proposal?.status === 'DRAFT' && conf.status === 200 && conf.data?.proposal?.status === 'CONFIRMED',
      `draft=${prop.data?.proposal?.status}, confirmed=${conf.data?.proposal?.status}`
    );

    // T14: Parent/student cannot view unlinked learner alerts or leadership audit logs
    const parentAlerts = await api(baseUrl, 'GET', '/api/v27/early-warning/alerts', secParent);
    const parentAudit = await api(baseUrl, 'GET', '/api/v27/assistant/audit', secParent);
    const parentFin = await api(baseUrl, 'GET', '/api/v27/finance/intelligence', secParent);
    check(
      'RBAC',
      'V27-14',
      'Parent sees zero unlinked alerts & gets 403 on AI audit and finance intelligence',
      parentAlerts.status === 200 && (parentAlerts.data?.alerts || []).length === 0 && parentAudit.status === 403 && parentFin.status === 403,
      `alerts=${parentAlerts.data?.alerts?.length}, audit=${parentAudit.status}, fin=${parentFin.status}`
    );

    // T15: Finance Q&A saves forecast snapshot & returns honest fallback metadata
    const fcSave = await api(baseUrl, 'POST', '/api/v27/finance/forecast', secBursar, { horizonLabel: 'TERM_1_2027' });
    const finAsk = await api(baseUrl, 'POST', '/api/v27/finance/ask', secBursar, { question: 'What is our fee outlook?', __forceUnavailable: true });
    check(
      'FinanceIntel',
      'V27-15',
      'Finance forecast snapshot persists & finance Q&A cites deterministic sources',
      fcSave.status === 201 && finAsk.status === 200 && finAsk.data.aiGenerated === false && Array.isArray(finAsk.data.citations),
      `fcSave=${fcSave.status}, finAsk=${finAsk.status}, citations=${finAsk.data?.citations?.length}`
    );

    // T16: Automation rule, dedupe, consent gate, honest PROVIDER_NOT_CONFIGURED & retry cap
    const rule = await api(baseUrl, 'POST', '/api/v27/automation/rules', secAdmin, {
      ruleName: 'Absent Alert',
      triggerEvent: 'STUDENT_ABSENT',
      channel: 'SMS',
      requiresConsent: true,
    });
    const noConsent = await api(baseUrl, 'POST', '/api/v27/automation/trigger', secAdmin, {
      ruleId: rule.data?.rule?.id,
      triggerEvent: 'STUDENT_ABSENT',
      channel: 'SMS',
      recipientRef: 'guardian-1',
      consentVerified: false,
      idempotencyKey: 'dedupe-nc-1',
    });
    const extUnconf = await api(baseUrl, 'POST', '/api/v27/automation/trigger', secAdmin, {
      ruleId: rule.data?.rule?.id,
      triggerEvent: 'STUDENT_ABSENT',
      channel: 'WHATSAPP',
      recipientRef: 'guardian-2',
      consentVerified: true,
      idempotencyKey: 'dedupe-wa-1',
    });
    const dupJob = await api(baseUrl, 'POST', '/api/v27/automation/trigger', secAdmin, {
      ruleId: rule.data?.rule?.id,
      triggerEvent: 'STUDENT_ABSENT',
      channel: 'WHATSAPP',
      recipientRef: 'guardian-2',
      consentVerified: true,
      idempotencyKey: 'dedupe-wa-1',
    });
    const retryRes = await api(baseUrl, 'POST', `/api/v27/automation/jobs/${extUnconf.data?.job?.id}/retry`, secAdmin);
    check(
      'Automation',
      'V27-16',
      'Automation enforces consent, dedupe key, retry tracking & honest PROVIDER_NOT_CONFIGURED',
      rule.status === 201 &&
        noConsent.data?.job?.delivery_status === 'SKIPPED_NO_CONSENT' &&
        extUnconf.data?.job?.delivery_status === 'PROVIDER_NOT_CONFIGURED' &&
        dupJob.data?.duplicatePrevented === true &&
        retryRes.data?.job?.retry_count === 1,
      `nc=${noConsent.data?.job?.delivery_status}, wa=${extUnconf.data?.job?.delivery_status}, dup=${dupJob.data?.duplicatePrevented}, retry=${retryRes.data?.job?.retry_count}`
    );

    // T17: Non-superuser NOBYPASSRLS FORCE RLS isolation on V27 tables
    await withTransaction(exec, async (tx) => {
      await tx.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ss_v27_app') THEN CREATE ROLE ss_v27_app LOGIN NOBYPASSRLS; END IF; END $$;`);
      await tx.query(`GRANT USAGE ON SCHEMA public TO ss_v27_app;`);
      await tx.query(`GRANT SELECT, INSERT, UPDATE ON ss_intelligence_alerts, ss_ai_audit_logs, ss_automation_jobs TO ss_v27_app;`);
      await tx.query(`SET LOCAL ROLE ss_v27_app`);
      await tx.query(`SELECT set_config('app.current_school_id', 'v27-prim-a', true)`);
      const leaked = await tx.query(`SELECT COUNT(*)::int AS cnt FROM ss_intelligence_alerts WHERE school_id = 'v27-sec-a'`);
      await tx.query(`SELECT set_config('app.current_school_id', 'v27-sec-a', true)`);
      const own = await tx.query(`SELECT COUNT(*)::int AS cnt FROM ss_intelligence_alerts WHERE school_id = 'v27-sec-a'`);
      check(
        'RLS',
        'V27-17',
        'NOBYPASSRLS role enforces FORCE RLS tenant isolation on V27 tables',
        leaked.rows[0].cnt === 0 && own.rows[0].cnt >= 1,
        `leakedFromSecToPrim=${leaked.rows[0].cnt}, visibleInSec=${own.rows[0].cnt}`
      );
    });

    // T18: Fail-closed HTTP 503 when STORAGE_ENGINE=postgres without executor
    const prevEngine = process.env.STORAGE_ENGINE;
    const prevUrl = process.env.DATABASE_URL;
    setOperationalPgExecutor(null);
    process.env.STORAGE_ENGINE = 'postgres';
    delete process.env.DATABASE_URL;
    const fcRes = await api(baseUrl, 'GET', '/api/v27/early-warning/alerts', secAdmin);
    if (prevEngine === undefined) delete process.env.STORAGE_ENGINE; else process.env.STORAGE_ENGINE = prevEngine;
    if (prevUrl !== undefined) process.env.DATABASE_URL = prevUrl;
    check(
      'FailClosed',
      'V27-18',
      'Fail-closed HTTP 503 when STORAGE_ENGINE=postgres without DATABASE_URL',
      fcRes.status === 503 && fcRes.data?.code === 'POSTGRES_REQUIRED_UNAVAILABLE',
      `status=${fcRes.status}, code=${fcRes.data?.code}`
    );

    // T19: Protected institutions intact & live JSON unchanged
    const postHash = sha256File(DB_FILE);
    const instIds = (liveDb.v17Institutions || []).map((i: any) => i.id);
    check(
      'DataSafety',
      'V27-19',
      'Protected institutions intact & live data/schoolsoul_db.json SHA-256 unchanged',
      preHash === postHash && instIds.includes('school-acceptance-1796468424301') && instIds.includes('demo-tenant-v20'),
      `hashMatch=${preHash === postHash}, pre=${preHash.slice(0, 12)}, protectedCount=${instIds.length}`
    );
  } finally {
    setOperationalPgExecutor(null);
    server.close();
  }

  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  console.log(`\n=== V27 SUITE SUMMARY: ${passed}/${total} PASSED ===`);
  if (passed !== total) process.exit(1);
}

main().catch((err) => {
  console.error('V27 Suite Fatal Error:', err);
  process.exit(1);
});
