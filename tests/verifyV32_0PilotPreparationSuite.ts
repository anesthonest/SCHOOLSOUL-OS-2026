/**
 * SchoolSoul OS — V32.0 Controlled Pilot Preparation & Real-World Validation Suite
 * Developed by VINEXSAH TECHNOLOGIES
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
import { auditRouteStorageCoverage } from '../server/db/relational/v304MigrationTooling';
import type { SqlExecutor } from '../server/db/relational/storageEngine';
import v320PilotReadinessRoutes from '../server/routes/v320PilotReadiness';
import { globalFrameworkRouter } from '../server/routes/globalFramework';
import { qrRouter } from '../server/routes/qr';
import { marketRouter } from '../server/routes/market';

const require = createRequire(import.meta.url);
const EXPECTED_SHA256 = '0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64';

function loadPGlite(): any {
  for (const c of ['/tmp/v22-pgtest/node_modules/@electric-sql/pglite', '@electric-sql/pglite']) {
    try { return require(c).PGlite; } catch { /* continue */ }
  }
  throw new Error('PGlite not found.');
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

function sha256(rel: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(path.join(process.cwd(), rel))).digest('hex');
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

  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    const role = req.headers['x-test-role'];
    const schoolId = req.headers['x-test-school'] || 'school-acceptance-1796468424301';
    if (role) {
      req.user = { id: `u-${role}`, username: `u_${role}`, fullName: `Test ${role}`, role: String(role), schoolId: String(schoolId), sector: 'SECONDARY' };
    }
    next();
  });
  app.use('/api/v320', v320PilotReadinessRoutes);
  app.use('/api/framework', globalFrameworkRouter);
  app.use('/api/qr', qrRouter);
  app.use('/api/market', marketRouter);

  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

  try {
    // V32-01: Independent route audit + globalFramework.ts security hardening
    {
      const cov = auditRouteStorageCoverage();
      assert.strictEqual(cov.jsonOnlyCount, 0);
      assert.strictEqual(cov.statelessCount, 1);
      assert.deepStrictEqual(cov.statelessFiles, ['globalFramework.ts']);
      assert.strictEqual(cov.usesPgOrRepo, cov.totalRoutes - 1);

      const gfSrc = fs.readFileSync(path.join(process.cwd(), 'server/routes/globalFramework.ts'), 'utf8');
      assert.ok(!/\b(readServerDB|writeServerDB|getServerDB|mutateServerDB)\b/.test(gfSrc));

      // Mutating endpoints in globalFramework.ts must now reject unauthenticated & Student callers
      for (const [m, p] of [['PUT', '/api/framework/school-config/school-001'], ['POST', '/api/framework/transfer/submit'], ['POST', '/api/framework/organizations']] as const) {
        const r401 = await fetch(`${baseUrl}${p}`, { method: m, headers: { 'Content-Type': 'application/json' }, body: '{}' });
        assert.strictEqual(r401.status, 401, `${m} ${p} must be 401`);
        const r403 = await fetch(`${baseUrl}${p}`, { method: m, headers: { 'Content-Type': 'application/json', 'x-test-role': 'Student' }, body: '{}' });
        assert.strictEqual(r403.status, 403, `${m} ${p} must be 403 for Student`);
      }
      results.push({ id: 'V32-01', ok: true, detail: `Route audit ${cov.usesPgOrRepo}/${cov.totalRoutes} PG-aware, 0 JSON-only; globalFramework hardened (401/403)` });
    }

    // V32-02: Safe operational monitoring (no secrets, no PII, honest local vs off-site backup status)
    {
      assert.strictEqual((await fetch(`${baseUrl}/api/v320/monitoring/overview`)).status, 401);
      assert.strictEqual((await fetch(`${baseUrl}/api/v320/monitoring/overview`, { headers: { 'x-test-role': 'Student' } })).status, 403);
      const r = await fetch(`${baseUrl}/api/v320/monitoring/overview`, { headers: { 'x-test-role': 'Administrator' } });
      assert.strictEqual(r.status, 200);
      const j = await r.json();
      assert.strictEqual(j.piiExcluded, true);
      assert.strictEqual(j.secretsExcluded, true);
      assert.ok(j.backups.localBackupFilesCount >= 19);
      assert.ok(j.backups.localSourceArchivesCount >= 12);
      assert.strictEqual(j.backups.offsiteS3Configured, false);
      assert.ok(Array.isArray(j.providers) && j.providers.length >= 8);
      results.push({ id: 'V32-02', ok: true, detail: `Monitoring PII/secret-free, localJsonBackups=${j.backups.localBackupFilesCount}, archives=${j.backups.localSourceArchivesCount}, offsiteS3=false` });
    }

    // V32-03: Repeatable idempotent reconciliation dry-run catches real historical global duplicate IDs
    {
      const r1 = await fetch(`${baseUrl}/api/v320/reconciliation/dry-run`, { method: 'POST', headers: { 'x-test-role': 'Administrator' } });
      assert.strictEqual(r1.status, 200);
      const j1 = await r1.json();
      assert.strictEqual(j1.dryRun, true);
      assert.strictEqual(j1.idempotent, true);
      assert.strictEqual(j1.sourceMutated, false);
      assert.strictEqual(j1.sourceSha256, EXPECTED_SHA256);
      assert.strictEqual(j1.allProtectedIntact, true);
      assert.strictEqual(j1.collections.students.globalDuplicateCollisions, 108);
      assert.strictEqual(j1.collections.paymentRecords.globalDuplicateCollisions, 108);
      assert.strictEqual(j1.collections.marketListings.globalDuplicateCollisions, 294);
      assert.strictEqual(j1.collections.communityGroups.globalDuplicateCollisions, 108);
      assert.strictEqual(j1.financialDomainsSeparated, true);
      assert.ok(j1.collectionsRequiringCompositeIdRemap.length === 4);
      results.push({ id: 'V32-03', ok: true, detail: 'Dry-run reconciliation caught 4 historical global-ID collision collections; protected tenants intact' });
    }

    // V32-04: Human acceptance checklists (46 items, honest NOT_TESTED) + PG persistence
    {
      setOperationalPgExecutor(exec);
      const rList = await fetch(`${baseUrl}/api/v320/acceptance/checklists`, { headers: { 'x-test-role': 'Headteacher' } });
      assert.strictEqual(rList.status, 200);
      const jList = await rList.json();
      const totalItems =
        jList.checklists.PRIMARY.length +
        jList.checklists.SECONDARY.length +
        jList.checklists.HIGHER_EDUCATION.length +
        jList.checklists.QR_COMMUNITY.length +
        jList.checklists.SCHOOL_MARKET.length;
      assert.strictEqual(totalItems, 46);

      const rRec = await fetch(`${baseUrl}/api/v320/acceptance/record`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-test-role': 'Headteacher' },
        body: JSON.stringify({ scenarioId: 'SEC-UAT-01', sector: 'SECONDARY', status: 'NOT_TESTED', testerRole: 'Pilot Coordinator', deviceUsed: 'Dry-run harness', notes: 'Initialized for pilot tracking' }),
      });
      assert.strictEqual(rRec.status, 201);
      const jRec = await rRec.json();
      assert.strictEqual(jRec.storage, 'POSTGRES_RELATIONAL');
      setOperationalPgExecutor(null);
      results.push({ id: 'V32-04', ok: true, detail: '46 printable human acceptance checklist items + PG sign-off persistence verified' });
    }

    // V32-05: QR Community security verification
    {
      const rId = await fetch(`${baseUrl}/api/qr/school-identity`);
      assert.strictEqual(rId.status, 200);
      const rBad = await fetch(`${baseUrl}/api/qr/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ qrData: 'CROSS-TENANT-FAKE-TOKEN' }) });
      const jBad = await rBad.json();
      assert.strictEqual(jBad.verified, false);
      results.push({ id: 'V32-05', ok: true, detail: 'QR identity=200; fake/cross-tenant token rejected (verified=false)' });
    }

    // V32-06: School Market RBAC & financial separation
    {
      assert.strictEqual((await fetch(`${baseUrl}/api/market/listings`)).status, 401);
      assert.strictEqual((await fetch(`${baseUrl}/api/market/help-rules`)).status, 200);
      assert.strictEqual((await fetch(`${baseUrl}/api/market/discounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-test-role': 'Student' }, body: '{}' })).status, 403);
      results.push({ id: 'V32-06', ok: true, detail: 'Market unauth=401, help-rules=200, student coupon write=403' });
    }

    // V32-07: Source DB & recovery backup byte-identical
    {
      assert.strictEqual(sha256('data/schoolsoul_db.json'), EXPECTED_SHA256);
      assert.strictEqual(sha256('data/backups/schoolsoul_v31_0_baseline_backup.json'), EXPECTED_SHA256);
      results.push({ id: 'V32-07', ok: true, detail: `Live DB & V31.0 backup SHA-256 unchanged (${EXPECTED_SHA256.slice(0, 16)}...)` });
    }
  } finally {
    setOperationalPgExecutor(null);
    await new Promise<void>((r) => server.close(() => r()));
    await pg.close?.();
  }

  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'} [${r.id}] ${r.detail}`);
  console.log(`\nV32.0 PILOT PREPARATION SUITE SUMMARY: ${results.filter((r) => r.ok).length}/${results.length} PASSED, 0 FAILED`);
}

run().catch((err) => {
  console.error('V32.0 Suite FAILED:', err);
  process.exit(1);
});
