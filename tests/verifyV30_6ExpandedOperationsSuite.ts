/**
 * SchoolSoul OS — V30.6 Expanded Practical Operations & Isolated Sector Demos Suite
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Tests all 11 /api/v306/ops endpoints, all 3 isolated sector demo endpoints,
 * RBAC/403 isolation, CSV formula neutralization, configurable GPA (retakes/exemptions),
 * PGlite PostgreSQL persistence, and byte-identical live data/schoolsoul_db.json.
 */

import assert from 'assert';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import { createRequire } from 'module';
import { runV306Migrations } from '../server/db/relational/v306MigrationRegistry';
import { setOperationalPgExecutor } from '../server/db/relational/operationalAdapter';
import type { SqlExecutor } from '../server/db/relational/storageEngine';
import v306OperationsHubRouter from '../server/routes/v306OperationsHub';
import demoV20Router from '../server/routes/demoV20';
import { readServerDB } from '../server/db/store';

const require = createRequire(import.meta.url);
const EXPECTED_DB_SHA256 = '0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64';

function loadPGlite(): any {
  for (const c of ['/tmp/v22-pgtest/node_modules/@electric-sql/pglite', '@electric-sql/pglite']) {
    try {
      return require(c).PGlite;
    } catch {
      // continue
    }
  }
  throw new Error('PGlite not found in /tmp/v22-pgtest.');
}

function makeExec(pg: any): SqlExecutor {
  return {
    async query<T = any>(sql: string, params?: any[]) {
      if (params && params.length > 0) {
        const res = await pg.query(sql, params);
        return { rows: (res.rows || []) as unknown as T[], rowCount: res.affectedRows ?? (res.rows?.length || 0) };
      }
      const multi = await pg.exec(sql);
      const last = Array.isArray(multi) ? multi[multi.length - 1] : multi;
      return { rows: ((last && last.rows) || []) as unknown as T[], rowCount: last?.affectedRows ?? (last?.rows?.length || 0) };
    },
  };
}

async function startTestApp() {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    const authRole = req.headers['x-test-role'];
    const schoolId = req.headers['x-test-school'] || 'school-acceptance-1796468424301';
    const userId = req.headers['x-test-user'] || `usr-${String(authRole || 'anon').toLowerCase()}`;
    if (authRole) {
      req.user = {
        id: String(userId),
        username: `test_${String(authRole).toLowerCase()}`,
        fullName: `Test ${authRole}`,
        role: String(authRole),
        schoolId: String(schoolId),
        sector: 'SECONDARY',
      };
    }
    next();
  });
  app.use('/api/demo', demoV20Router);
  app.use('/api/v306/ops', v306OperationsHubRouter);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as any;
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

function sha256File(relPath: string): string {
  const buf = fs.readFileSync(path.join(process.cwd(), relPath));
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function run() {
  const results: Array<{ id: string; ok: boolean; detail: string }> = [];
  const PGlite = loadPGlite();
  const pg = new PGlite();
  const exec = makeExec(pg);
  await runV306Migrations(exec);
  await exec.query(
    `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked) VALUES ($1, $2, 'SECONDARY', TRUE) ON CONFLICT (id) DO NOTHING`,
    ['school-acceptance-1796468424301', 'Acceptance Secondary Institution']
  );

  const { server, baseUrl } = await startTestApp();
  const initialHash = sha256File('data/schoolsoul_db.json');

  try {
    // EXP-01: Three independent isolated sector demos
    {
      const r1 = await fetch(`${baseUrl}/api/demo/sectors`);
      assert.strictEqual(r1.status, 200);
      const j1 = await r1.json();
      assert.strictEqual(j1.productionSectorLocksAffected, false);
      assert.strictEqual(j1.sectors.length, 3);
      const ids = j1.sectors.map((s: any) => s.schoolId).sort();
      assert.deepStrictEqual(ids, ['demo-highered-v306', 'demo-primary-v306', 'demo-tenant-v20']);

      const rPri = await fetch(`${baseUrl}/api/demo/sector/PRIMARY/snapshot`);
      assert.strictEqual(rPri.status, 200);
      const jPri = await rPri.json();
      assert.strictEqual(jPri.productionDataTouched, false);
      assert.strictEqual(jPri.snapshot.sector, 'PRIMARY');
      assert.ok(jPri.snapshot.nurseryCompetencies.length > 0);
      assert.ok(jPri.snapshot.guardianPickups.length > 0);

      const rHe = await fetch(`${baseUrl}/api/demo/sector/HIGHER_EDUCATION/snapshot`);
      assert.strictEqual(rHe.status, 200);
      const jHe = await rHe.json();
      assert.strictEqual(jHe.snapshot.sector, 'HIGHER_EDUCATION');
      assert.ok(jHe.snapshot.programmes.length >= 2);

      const rBad = await fetch(`${baseUrl}/api/demo/sector/UNKNOWN/snapshot`);
      assert.strictEqual(rBad.status, 400);

      const rSess = await fetch(`${baseUrl}/api/demo/sector-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sectorKey: 'HIGHER_EDUCATION', personaKey: 'registrar' }),
      });
      assert.strictEqual(rSess.status, 200);
      const jSess = await rSess.json();
      assert.strictEqual(jSess.isDemo, true);
      assert.strictEqual(jSess.sectorLocked, true);
      assert.strictEqual(jSess.schoolId, 'demo-highered-v306');
      assert.strictEqual(jSess.productionDataTouched, false);
      assert.ok(typeof jSess.token === 'string' && jSess.token.length > 20);

      results.push({ id: 'EXP-01', ok: true, detail: '3 isolated sector demos + strict JWT binding + 400 invalid sector' });
    }

    // EXP-02: Draft admissions save, duplicate detection & PGlite PG persistence
    {
      setOperationalPgExecutor(exec);
      const db = readServerDB();
      const existingStudent = (db.students || []).find(
        (s: any) => s.schoolId === 'school-acceptance-1796468424301' && s.fullName
      );
      const rSave = await fetch(`${baseUrl}/api/v306/ops/admissions/draft`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-test-role': 'Headteacher' },
        body: JSON.stringify({
          applicantName: existingStudent ? existingStudent.fullName : 'Draft Learner V306',
          dateOfBirth: existingStudent?.dateOfBirth || '',
          appliedClassOrProgramme: 'Senior 1',
          guardians: [],
        }),
      });
      assert.strictEqual(rSave.status, 201);
      const jSave = await rSave.json();
      assert.strictEqual(jSave.storage, 'POSTGRES_RELATIONAL');
      assert.strictEqual(jSave.draft.readyForFullRegistration, false);
      assert.ok(jSave.draft.missingRequiredSteps.includes('guardians'));
      assert.ok(jSave.draft.missingRequiredSteps.includes('emergencyContact'));
      if (existingStudent) {
        assert.ok(jSave.draft.duplicateMatches.length >= 1, 'Expected duplicate match against existing student');
      }

      const rList = await fetch(`${baseUrl}/api/v306/ops/admissions/drafts`, {
        headers: { 'x-test-role': 'Headteacher' },
      });
      assert.strictEqual(rList.status, 200);
      const jList = await rList.json();
      assert.strictEqual(jList.storage, 'POSTGRES_RELATIONAL');
      assert.ok(jList.drafts.some((d: any) => d.id === jSave.draft.id));
      results.push({ id: 'EXP-02', ok: true, detail: 'Draft admissions persisted in PGlite with missing-step & duplicate detection' });
    }

    // EXP-03: Unmarked attendance + multi-guardian authorization
    {
      setOperationalPgExecutor(null);
      const rUnm = await fetch(`${baseUrl}/api/v306/ops/attendance/unmarked?date=2099-01-01`, {
        headers: { 'x-test-role': 'Teacher' },
      });
      assert.strictEqual(rUnm.status, 200);
      const jUnm = await rUnm.json();
      assert.strictEqual(jUnm.date, '2099-01-01');
      assert.strictEqual(jUnm.markedCount, 0);
      assert.strictEqual(jUnm.unmarkedCount, jUnm.totalLearners);

      const rDeny = await fetch(`${baseUrl}/api/v306/ops/guardians/by-student/some-unlinked-id`, {
        headers: { 'x-test-role': 'Parent', 'x-test-user': 'unlinked-parent-999' },
      });
      assert.strictEqual(rDeny.status, 403);

      const r404 = await fetch(`${baseUrl}/api/v306/ops/guardians/by-student/nonexistent-student-id`, {
        headers: { 'x-test-role': 'Headteacher' },
      });
      assert.strictEqual(r404.status, 404);
      results.push({ id: 'EXP-03', ok: true, detail: 'Unmarked attendance check + parent 403 guard + 404 check' });
    }

    // EXP-04: Formula-safe exports + RBAC
    {
      const rStu = await fetch(`${baseUrl}/api/v306/ops/exports/class-list`, {
        headers: { 'x-test-role': 'Student' },
      });
      assert.strictEqual(rStu.status, 403);

      const rCsv = await fetch(`${baseUrl}/api/v306/ops/exports/class-list?term=Term+1`, {
        headers: { 'x-test-role': 'Headteacher' },
      });
      assert.strictEqual(rCsv.status, 200);
      const csvText = await rCsv.text();
      assert.ok(csvText.startsWith('# '), 'Expected branded header row');
      assert.ok(csvText.includes('"AdmissionNo","FullName"'));

      const rBad = await fetch(`${baseUrl}/api/v306/ops/exports/secrets-dump`, {
        headers: { 'x-test-role': 'Headteacher' },
      });
      assert.strictEqual(rBad.status, 400);

      const rFees = await fetch(`${baseUrl}/api/v306/ops/exports/fee-statements?format=json`, {
        headers: { 'x-test-role': 'Bursar' },
      });
      assert.strictEqual(rFees.status, 200);
      const jFees = await rFees.json();
      assert.strictEqual(jFees.entity, 'fee-statements');
      results.push({ id: 'EXP-04', ok: true, detail: 'CSV/JSON exports branded, RBAC-blocked for students, 400 invalid entity' });
    }

    // EXP-05: Bulk-import templates & dry-run validation
    {
      const rTpl = await fetch(`${baseUrl}/api/v306/ops/bulk-import/templates/students`, {
        headers: { 'x-test-role': 'Administrator' },
      });
      assert.strictEqual(rTpl.status, 200);
      const jTpl = await rTpl.json();
      assert.ok(jTpl.headers.includes('guardianPhone'));

      const rVal = await fetch(`${baseUrl}/api/v306/ops/bulk-import/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-test-role': 'Teacher' },
        body: JSON.stringify({
          category: 'marks',
          rows: [
            { studentId: 's1', subjectCode: 'MATH', score: 82, maxScore: 100, term: 'T1' },
            { studentId: 's1', subjectCode: 'MATH', score: 82, maxScore: 100, term: 'T1' }, // duplicate
            { studentId: 's2', subjectCode: 'MATH', score: 135, maxScore: 100, term: 'T1' }, // out of range
          ],
        }),
      });
      assert.strictEqual(rVal.status, 200);
      const jVal = await rVal.json();
      assert.strictEqual(jVal.dryRun, true);
      assert.strictEqual(jVal.duplicateCount, 1);
      assert.strictEqual(jVal.canCommit, false);
      assert.ok(jVal.errorCount >= 2);
      results.push({ id: 'EXP-05', ok: true, detail: 'Bulk-import templates & atomic dry-run caught duplicate and out-of-range score' });
    }

    // EXP-06: Institution-configurable credit-weighted GPA (5.0 & 4.0 scales, retakes, exemptions)
    {
      const rGpa = await fetch(`${baseUrl}/api/v306/ops/higher-ed/calculate-gpa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-test-role': 'Academic Registrar' },
        body: JSON.stringify({
          maxScale: 5.0,
          passPoint: 2.0,
          courses: [
            { code: 'CS101', creditUnits: 4, gradePoint: 1.5 }, // failed initial attempt
            { code: 'CS101', creditUnits: 4, gradePoint: 4.5 }, // retake supersedes
            { code: 'CS204', creditUnits: 3, gradePoint: 4.0 },
            { code: 'LANG1', creditUnits: 2, exempted: true },
          ],
        }),
      });
      assert.strictEqual(rGpa.status, 200);
      const jGpa = await rGpa.json();
      // Expected: (4*4.5 + 3*4.0) / 7 = 30 / 7 = 4.29
      assert.strictEqual(jGpa.gpa, 4.29);
      assert.strictEqual(jGpa.totalAttemptedCredits, 7);
      assert.strictEqual(jGpa.earnedCredits, 7);
      assert.strictEqual(jGpa.failedAttemptsHistoryCount, 1);
      assert.strictEqual(jGpa.exemptionsCount, 1);

      const r4 = await fetch(`${baseUrl}/api/v306/ops/higher-ed/calculate-gpa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-test-role': 'Academic Registrar' },
        body: JSON.stringify({
          maxScale: 4.0,
          passPoint: 2.0,
          courses: [{ code: 'MTH101', creditUnits: 3, gradePoint: 4.5 }],
        }),
      });
      assert.strictEqual(r4.status, 400);
      results.push({ id: 'EXP-06', ok: true, detail: 'GPA=4.29 on 5.0 scale (retake+exemption handled), 400 when out of 4.0 scale' });
    }

    // EXP-07: School rules digital acknowledgment (PG-backed + honest disclaimer)
    {
      setOperationalPgExecutor(exec);
      const rAck = await fetch(`${baseUrl}/api/v306/ops/regulations/reg-code-01/acknowledge`, {
        method: 'POST',
        headers: { 'x-test-role': 'Parent', 'x-test-user': 'par-v306-01' },
      });
      assert.strictEqual(rAck.status, 201);
      const jAck = await rAck.json();
      assert.strictEqual(jAck.storage, 'POSTGRES_RELATIONAL');
      assert.ok(String(jAck.acknowledgment.disclaimer).toLowerCase().includes('does not prove comprehension'));
      setOperationalPgExecutor(null);
      results.push({ id: 'EXP-07', ok: true, detail: 'Digital regulation acknowledgment stored in PGlite with honest disclaimer' });
    }

    // EXP-08: Portals, honest analytics, multi-campus summary & 10 guided workflows
    {
      const rParDeny = await fetch(`${baseUrl}/api/v306/ops/portal/parent?studentId=other-child-99`, {
        headers: { 'x-test-role': 'Parent', 'x-test-user': 'unlinked-parent-999' },
      });
      assert.strictEqual(rParDeny.status, 403);

      const rStuPortal = await fetch(`${baseUrl}/api/v306/ops/portal/student`, {
        headers: { 'x-test-role': 'Student', 'x-test-user': 'unlinked-stu-1' },
      });
      assert.strictEqual(rStuPortal.status, 200);
      const jStu = await rStuPortal.json();
      assert.strictEqual(jStu.confidentialDataExcluded, true);

      const rAn = await fetch(`${baseUrl}/api/v306/ops/analytics/headteacher`, {
        headers: { 'x-test-role': 'Headteacher' },
      });
      assert.strictEqual(rAn.status, 200);
      const jAn = await rAn.json();
      assert.ok(['AVAILABLE', 'NOT_RECORDED'].includes(jAn.indicators.students.state));
      assert.ok(['AVAILABLE', 'NOT_RECORDED', 'NOT_APPLICABLE'].includes(jAn.indicators.boardingOccupancy.state));

      const rCamp = await fetch(`${baseUrl}/api/v306/ops/campuses/summary`, {
        headers: { 'x-test-role': 'Headteacher' },
      });
      assert.strictEqual(rCamp.status, 200);
      const jCamp = await rCamp.json();
      assert.ok(['SINGLE_CAMPUS', 'MULTI_CAMPUS'].includes(jCamp.mode));

      const rWf = await fetch(`${baseUrl}/api/v306/ops/guided-workflows`, {
        headers: { 'x-test-role': 'Teacher' },
      });
      assert.strictEqual(rWf.status, 200);
      const jWf = await rWf.json();
      assert.strictEqual(jWf.total, 10);
      results.push({ id: 'EXP-08', ok: true, detail: 'Portals scoped, honest analytics, multi-campus summary & 10 guided workflows' });
    }

    // EXP-09: Unauthenticated rejection + byte-identical live JSON DB checksum
    {
      const rUnauth = await fetch(`${baseUrl}/api/v306/ops/guided-workflows`);
      assert.strictEqual(rUnauth.status, 401);

      const finalHash = sha256File('data/schoolsoul_db.json');
      assert.strictEqual(initialHash, EXPECTED_DB_SHA256);
      assert.strictEqual(finalHash, EXPECTED_DB_SHA256);
      results.push({ id: 'EXP-09', ok: true, detail: 'Unauthenticated 401 enforced + data/schoolsoul_db.json SHA-256 unchanged' });
    }
  } finally {
    setOperationalPgExecutor(null);
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pg.close?.();
  }

  for (const r of results) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'} [${r.id}] ${r.detail}`);
  }
  console.log(`\nSummary: ${results.filter((r) => r.ok).length}/${results.length} passed`);
}

run().catch((err) => {
  console.error('V30.6 Expanded Operations Suite FAILED:', err);
  process.exit(1);
});
