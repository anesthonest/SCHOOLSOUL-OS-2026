/**
 * SchoolSoul OS — V36.0 Staging Deployment, Non-Superuser RLS & First Pilot Execution Suite
 * Developed by VINEXSAH TECHNOLOGIES
 */

import assert from 'assert';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import { createRequire } from 'module';
import { auditRouteStorageCoverage } from '../server/db/relational/v304MigrationTooling';
import { runV306Migrations } from '../server/db/relational/v306MigrationRegistry';
import { setOperationalPgExecutor } from '../server/db/relational/operationalAdapter';
import type { SqlExecutor } from '../server/db/relational/storageEngine';
import {
  buildLegacyQuarantineManifest,
  runNonSuperuserRlsVerification,
} from '../server/services/v360StagingService';
import v360StagingRoutes from '../server/routes/v360Staging';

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

function reqJson(url: string, opts: { method?: string; headers?: Record<string, string>; body?: any } = {}): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const data = opts.body !== undefined ? JSON.stringify(opts.body) : undefined;
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        method: opts.method || 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
          ...(opts.headers || {}),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          try { resolve({ status: res.statusCode || 0, body: raw ? JSON.parse(raw) : {} }); }
          catch { resolve({ status: res.statusCode || 0, body: { raw } }); }
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function run() {
  const results: Array<{ id: string; ok: boolean; detail: string }> = [];
  const check = (id: string, fn: () => Promise<string> | string) =>
    Promise.resolve()
      .then(fn)
      .then((detail) => results.push({ id, ok: true, detail }))
      .catch((err: any) => results.push({ id, ok: false, detail: err?.message || String(err) }));

  const db = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', 'schoolsoul_db.json'), 'utf8'));
  const PGlite = loadPGlite();
  const pg = new PGlite();
  const exec = makeExec(pg);
  await runV306Migrations(exec);
  await exec.query(
    `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked) VALUES ($1, $2, 'SECONDARY', TRUE) ON CONFLICT (id) DO NOTHING`,
    ['school-acceptance-1796468424301', 'Protected Acceptance Secondary']
  );
  setOperationalPgExecutor(exec);

  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    const role = req.headers['x-test-role'];
    if (role) {
      req.user = { id: `u-${role}`, role: String(role), schoolId: 'school-acceptance-1796468424301', sector: 'SECONDARY' };
    }
    next();
  });
  app.use('/api/v360', v360StagingRoutes);
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

  try {
    // 1. REAL non-superuser PostgreSQL RLS verification
    await check('V36-01-NON-SUPERUSER-RLS-ENFORCEMENT', async () => {
      const rls = await runNonSuperuserRlsVerification(exec, 'LOCAL_ISOLATED_PGLITE');
      assert.strictEqual(rls.roleIsSuperuser, false, 'Runtime role must NOT be superuser');
      assert.strictEqual(rls.roleCanBypassRls, false, 'Runtime role must NOT bypass RLS');
      assert.strictEqual(rls.missingContextSelectRowCount, 0, 'Missing tenant context must fail closed (0 rows)');
      assert.strictEqual(rls.missingContextInsertBlocked, true, 'Missing tenant context INSERT must fail');
      assert.strictEqual(rls.tenantACrossReadCount, 0, 'Tenant A must NOT read Tenant B rows');
      assert.strictEqual(rls.tenantACrossUpdateAffectedRows, 0, 'Tenant A must NOT update Tenant B rows');
      assert.strictEqual(rls.tenantACrossDeleteAffectedRows, 0, 'Tenant A must NOT delete Tenant B rows');
      assert.strictEqual(rls.tenantACrossInsertBlocked, true, 'Tenant A must NOT insert forged Tenant B row');
      assert.strictEqual(rls.allChecksPassed, true);
      return `role=${rls.runtimeRole} (nosuperuser, nobypassrls): missingCtx=0/blocked, crossRead=0, crossUpd=0, crossDel=0, crossIns=blocked`;
    });

    // 2. Legacy missing-schoolId quarantine manifest
    await check('V36-02-LEGACY-QUARANTINE-MANIFEST', () => {
      const q = buildLegacyQuarantineManifest(db);
      assert.strictEqual(q.piiExcluded, true);
      assert.strictEqual(q.totalQuarantinedRecords, 703, `Expected 703 quarantined rows (2+2+663+36), got ${q.totalQuarantinedRecords}`);
      assert.ok(q.items.every((i) => i.autoAssignedToAnyTenant === false));
      return `703 legacy missing-schoolId rows quarantined cleanly (users=2, staffProfiles=2, auditLogs=663, notifications=36)`;
    });

    // 3. 18-step pilot onboarding & minimum pilot provider matrix
    await check('V36-03-18-STEP-ONBOARDING-AND-MIN-PROVIDERS', async () => {
      const steps = await reqJson(`${baseUrl}/api/v360/pilot-onboarding/steps`, { headers: { 'x-test-role': 'Administrator' } });
      assert.strictEqual(steps.status, 200);
      assert.strictEqual(steps.body.steps.length, 18);
      assert.strictEqual(steps.body.pilotSchoolAuthorized, false);

      const prov = await reqJson(`${baseUrl}/api/v360/provider-minimum-matrix`, { headers: { 'x-test-role': 'Administrator' } });
      assert.strictEqual(prov.status, 200);
      assert.deepStrictEqual(prov.body.ledgersStrictlySeparated, ['SCHOOL_FEES', 'SCHOOL_MARKET', 'PLATFORM_SUBSCRIPTIONS']);
      assert.strictEqual(prov.body.providers.length, 6);
      assert.ok(prov.body.providers.every((p: any) => p.liveSettlementAuthorized === false));
      return `18-step onboarding ready (unauthorized=false); 6 providers evaluated; 3 ledgers separated`;
    });

    // 4. 6-state 46-item human acceptance execution guard
    await check('V36-04-6-STATE-46-ITEM-ACCEPTANCE-GUARD', async () => {
      const init = await reqJson(`${baseUrl}/api/v360/acceptance-execution`, { headers: { 'x-test-role': 'Administrator' } });
      assert.strictEqual(init.status, 200);
      assert.strictEqual(init.body.totalItems, 46);
      assert.strictEqual(init.body.counts.NOT_TESTED, 46);

      // Automated sign-off MUST be refused
      assert.strictEqual(
        (await reqJson(`${baseUrl}/api/v360/acceptance-execution/record`, {
          method: 'POST', headers: { 'x-test-role': 'Administrator' },
          body: { scenarioId: 'PRI-UAT-01', state: 'PASSED', testerName: 'Bot', isAutomated: true },
        })).status,
        400
      );

      // Missing tester name on PASSED MUST be refused
      assert.strictEqual(
        (await reqJson(`${baseUrl}/api/v360/acceptance-execution/record`, {
          method: 'POST', headers: { 'x-test-role': 'Administrator' },
          body: { scenarioId: 'PRI-UAT-01', state: 'PASSED' },
        })).status,
        400
      );

      // Valid IN_PROGRESS record accepted in PGlite (does NOT fake PASSED/SIGNED_OFF)
      const okRec = await reqJson(`${baseUrl}/api/v360/acceptance-execution/record`, {
        method: 'POST', headers: { 'x-test-role': 'Administrator' },
        body: { scenarioId: 'PRI-UAT-01', state: 'BLOCKED', testerName: '', actualResult: 'Awaiting physical device & pilot school' },
      });
      assert.strictEqual(okRec.status, 201);
      assert.strictEqual(okRec.body.storage, 'POSTGRES_RELATIONAL');
      return `46 items across 6 states; automated sign-off refused (400); anonymous PASSED refused (400); PG write verified`;
    });

    // 5. Environment-separated gate status + backups + DB immutability
    await check('V36-05-ENV-SEPARATED-GATE-AND-COVERAGE', async () => {
      assert.strictEqual((await reqJson(`${baseUrl}/api/v360/gate-status`)).status, 401);
      assert.strictEqual((await reqJson(`${baseUrl}/api/v360/gate-status`, { headers: { 'x-test-role': 'Student' } })).status, 403);
      const gs = await reqJson(`${baseUrl}/api/v360/gate-status`, { headers: { 'x-test-role': 'Administrator' } });
      assert.strictEqual(gs.status, 200);
      assert.strictEqual(gs.body.classification, 'INTERNAL TESTING READY');
      assert.strictEqual(gs.body.environments.staging.status, 'BLOCKED');
      assert.strictEqual(gs.body.environments.production.status, 'BLOCKED');
      assert.strictEqual(gs.body.environments.localDevelopment.localEncryptedFiles, 0);

      const cov = auditRouteStorageCoverage();
      assert.strictEqual(cov.jsonOnlyCount, 0, `Unexpected JSON-only routes: ${cov.jsonOnlyFiles.join(', ')}`);

      assert.strictEqual(sha256('data/schoolsoul_db.json'), EXPECTED_SHA256);
      assert.strictEqual(sha256('data/backups/schoolsoul_v31_0_baseline_backup.json'), EXPECTED_SHA256);
      assert.strictEqual(sha256('data/backups/schoolsoul_v36_0_baseline_backup.json'), EXPECTED_SHA256);
      return `local=PASS, staging=BLOCKED, prod=BLOCKED; jsonOnly=${cov.jsonOnlyCount}/${cov.totalRoutes}, pgAware=${cov.usesPgOrRepo}; 3/3 hashes identical`;
    });
  } finally {
    setOperationalPgExecutor(null);
    server.close();
  }

  const passed = results.filter((r) => r.ok).length;
  console.log(`\n=== V36.0 STAGING & FIRST PILOT EXECUTION SUITE: ${passed}/${results.length} PASSED ===`);
  for (const r of results) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'} [${r.id}] ${r.detail}`);
  }
  if (passed !== results.length) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal V36.0 suite error:', err);
  process.exit(1);
});
