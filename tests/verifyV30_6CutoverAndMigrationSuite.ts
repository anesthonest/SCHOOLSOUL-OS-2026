/**
 * SchoolSoul OS — V30.6 Complete JSON Migration & PostgreSQL Cutover Test Suite
 * Runs isolated in-memory PGlite (never touches live data/schoolsoul_db.json).
 */

import assert from 'assert';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import { createRequire } from 'module';
import {
  AUTHORITATIVE_MIGRATION_REGISTRY,
  V306_EXPECTED_TABLES,
  V306_EXPECTED_FORCE_RLS,
  runV306Migrations,
  verifyMigrationChecksums,
} from '../server/db/relational/v306MigrationRegistry';
import {
  v306AlumniRepo,
  v306ProcurementRepo,
  v306ServiceDeskRepo,
  v306PartnershipsRepo,
  v306MarketListingsRepo,
  v306FacilitiesAssetsRepo,
  v306GovernanceRepo,
  v306NetworkRepo,
  v306IntegrationRepo,
  v306AcademicExtRepo,
  v306SponsorshipRepo,
  v306CoreBridgeRepo,
  requirePgOrAllowDevJson,
} from '../server/db/relational/v306Repositories';
import {
  evaluateV306CutoverGate,
  reconcileV306DomainData,
  setCutoverApproval,
} from '../server/db/relational/v306CutoverGate';
import { setOperationalPgExecutor } from '../server/db/relational/operationalAdapter';
import { inspectPostgresSchemaHealth, auditRouteStorageCoverage } from '../server/db/relational/v304MigrationTooling';
import type { SqlExecutor } from '../server/db/relational/storageEngine';
import v306CutoverRouter from '../server/routes/v306Cutover';
import alumniRouter from '../server/routes/alumni';
import serviceDeskRouter from '../server/routes/serviceDesk';
import partnershipsRouter from '../server/routes/partnerships';
import procurementRouter from '../server/routes/procurement';
import { communityRouter } from '../server/routes/community';
import { marketRouter } from '../server/routes/market';
import { financeRouter } from '../server/routes/finance';
import { reportsRouter } from '../server/routes/reports';
import { sponsorshipRouter } from '../server/routes/sponsorshipBridge';

const require = createRequire(import.meta.url);
const EXPECTED_DB_SHA256 = '0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64';

function loadPGlite(): any {
  const candidates = [
    '/tmp/v22-pgtest/node_modules/@electric-sql/pglite',
    '@electric-sql/pglite',
  ];
  for (const c of candidates) {
    try {
      return require(c).PGlite;
    } catch {
      // try next
    }
  }
  throw new Error('PGlite not found. Install in /tmp/v22-pgtest.');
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

async function startTestApp(routerMount: (app: express.Express) => void) {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    const authRole = req.headers['x-test-role'];
    const schoolId = req.headers['x-test-school'] || 'school-v306-a';
    if (authRole) {
      req.user = {
        id: `usr-${String(authRole).toLowerCase()}`,
        username: `test_${String(authRole).toLowerCase()}`,
        fullName: `Test ${authRole}`,
        role: String(authRole),
        schoolId: String(schoolId),
        sector: 'SECONDARY',
      };
    }
    next();
  });
  routerMount(app);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return { server, baseUrl };
}

async function run() {
  const results: Array<{ id: string; ok: boolean; detail: string }> = [];
  const PGlite = loadPGlite();
  const pg = new PGlite();
  const exec = makeExec(pg);

  try {
    // V306-01: Authoritative migration registry, 98 tables / 92 FORCE RLS, idempotency & drift detection
    const mig1 = await runV306Migrations(exec);
    const mig2 = await runV306Migrations(exec); // idempotent second run
    const health = await inspectPostgresSchemaHealth(exec);
    const cksum = await verifyMigrationChecksums(exec);

    // Non-superuser role for real FORCE RLS enforcement
    await exec.query(`CREATE ROLE v306_app_user NOINHERIT`);
    await exec.query(`GRANT USAGE ON SCHEMA public TO v306_app_user`);
    await exec.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO v306_app_user`);
    const appExec: SqlExecutor = {
      async query<T = any>(sql: string, params?: any[]) {
        await exec.query('SET ROLE v306_app_user');
        try {
          return await exec.query<T>(sql, params);
        } finally {
          await exec.query('RESET ROLE');
        }
      },
    };

    assert.strictEqual(health.tableCount, V306_EXPECTED_TABLES, `Expected ${V306_EXPECTED_TABLES} tables, got ${health.tableCount}`);
    assert.strictEqual(health.forceRlsCount, V306_EXPECTED_FORCE_RLS, `Expected ${V306_EXPECTED_FORCE_RLS} FORCE RLS, got ${health.forceRlsCount}`);
    assert.strictEqual(AUTHORITATIVE_MIGRATION_REGISTRY.length, 8);
    assert.strictEqual(cksum.verified, true);
    assert.strictEqual(mig1.v306TablesAdded, 11);
    assert.strictEqual(mig2.checksumMismatches.length, 0);

    // Verify checksum tampering detection
    await exec.query(`UPDATE ss_v306_migration_checksums SET sha256_checksum = 'deadbeef' WHERE version = '2026.30.6'`);
    let driftCaught = false;
    try {
      await runV306Migrations(exec);
    } catch (e: any) {
      driftCaught = e?.code === 'MIGRATION_CHECKSUM_MISMATCH';
    }
    assert.strictEqual(driftCaught, true, 'Expected checksum drift to throw MIGRATION_CHECKSUM_MISMATCH');
    const orig = AUTHORITATIVE_MIGRATION_REGISTRY.find((m) => m.version === '2026.30.6')!.sha256Checksum;
    await exec.query(`UPDATE ss_v306_migration_checksums SET sha256_checksum = $1 WHERE version = '2026.30.6'`, [orig]);

    results.push({
      id: 'V306-01',
      ok: true,
      detail: `tables=${health.tableCount}/${V306_EXPECTED_TABLES}, forceRls=${health.forceRlsCount}/${V306_EXPECTED_FORCE_RLS}, registry=8, idempotent=true, driftCaught=${driftCaught}`,
    });

    // Seed two synthetic tenants + protected IDs inside isolated PGlite
    await exec.query(
      `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked, status)
       VALUES
         ('school-v306-a', 'Synthetic Tenant A', 'SECONDARY', TRUE, 'ACTIVE'),
         ('school-v306-b', 'Synthetic Tenant B', 'PRIMARY', TRUE, 'ACTIVE'),
         ('school-acceptance-1796468424301', 'Protected Acceptance', 'SECONDARY', TRUE, 'ACTIVE'),
         ('demo-tenant-v20', 'Protected Demo', 'SECONDARY', TRUE, 'ACTIVE')`
    );

    // V306-02: All 11 V30.6 tenant-scoped repositories enforce FORCE RLS
    await v306AlumniRepo.upsert(appExec, { id: 'alm-a1', schoolId: 'school-v306-a', sector: 'SECONDARY', recordType: 'PROFILE', fullName: 'Alice Alumni', graduationYear: 2024, payload: { fullName: 'Alice Alumni' } });
    await v306ProcurementRepo.upsert(appExec, { id: 'sup-a1', schoolId: 'school-v306-a', sector: 'SECONDARY', recordType: 'SUPPLIER', refCode: 'SUP-1', payload: { name: 'Supplier A' } });
    await v306ServiceDeskRepo.createTicket(appExec, { id: 'tkt-a1', schoolId: 'school-v306-a', sector: 'SECONDARY', subject: 'Projector repair', payload: { subject: 'Projector repair' } });
    await v306PartnershipsRepo.upsert(appExec, { id: 'ptr-a1', schoolId: 'school-v306-a', sector: 'SECONDARY', recordType: 'PARTNERSHIP', partnerName: 'Partner A', payload: { partnerName: 'Partner A' } });
    await v306MarketListingsRepo.upsert(appExec, { id: 'mkt-a1', schoolId: 'school-v306-a', sector: 'SECONDARY', title: 'Uniform Set', priceUgx: 50000, stockQuantity: 10, payload: { title: 'Uniform Set' } });
    await v306FacilitiesAssetsRepo.upsert(appExec, { id: 'fac-a1', schoolId: 'school-v306-a', sector: 'SECONDARY', recordType: 'FACILITY', name: 'Lab 1', payload: { name: 'Lab 1' } });
    await v306GovernanceRepo.upsert(appExec, { id: 'gov-a1', schoolId: 'school-v306-a', sector: 'SECONDARY', recordType: 'KNOWLEDGE_DOC', title: 'Policy 1', payload: { title: 'Policy 1' } });
    await v306NetworkRepo.upsert(appExec, { id: 'net-a1', schoolId: 'school-v306-a', sector: 'SECONDARY', recordType: 'PROFILE', payload: { name: 'Net A' } });
    await v306IntegrationRepo.upsert(appExec, { id: 'int-a1', schoolId: 'school-v306-a', sector: 'SECONDARY', recordType: 'INTEGRATION', name: 'Hook A', payload: { name: 'Hook A' } });
    await v306AcademicExtRepo.upsert(appExec, { id: 'acx-a1', schoolId: 'school-v306-a', sector: 'SECONDARY', recordType: 'CREDENTIAL', payload: { title: 'Cert A' } });
    await v306SponsorshipRepo.upsert(appExec, { id: 'spn-a1', schoolId: 'school-v306-a', sector: 'SECONDARY', recordType: 'SPONSOR', payload: { name: 'Sponsor A' } });

    const bCounts = [
      (await v306AlumniRepo.listBySchool(appExec, 'school-v306-b')).length,
      (await v306ProcurementRepo.listBySchool(appExec, 'school-v306-b')).length,
      (await v306ServiceDeskRepo.listBySchool(appExec, 'school-v306-b')).length,
      (await v306PartnershipsRepo.listBySchool(appExec, 'school-v306-b')).length,
      (await v306MarketListingsRepo.listActive(appExec, 'school-v306-b')).length,
      (await v306FacilitiesAssetsRepo.listBySchool(appExec, 'school-v306-b')).length,
      (await v306GovernanceRepo.listBySchool(appExec, 'school-v306-b')).length,
      (await v306NetworkRepo.listBySchool(appExec, 'school-v306-b')).length,
      (await v306IntegrationRepo.listBySchool(appExec, 'school-v306-b')).length,
      (await v306AcademicExtRepo.listBySchool(appExec, 'school-v306-b')).length,
      (await v306SponsorshipRepo.listBySchool(appExec, 'school-v306-b')).length,
    ];
    const bridgeFin = await v306CoreBridgeRepo.getFinanceSummary(appExec, 'school-v306-a');
    assert.strictEqual(bCounts.every((c) => c === 0), true, `Expected all 11 repos isolated for tenant B, got ${JSON.stringify(bCounts)}`);
    assert.strictEqual(bridgeFin.feeAccountsCount, 0);

    results.push({
      id: 'V306-02',
      ok: true,
      detail: `all11ReposWritten=11, tenantBCrossReads=0, bridgeFinOk=true`,
    });

    // V306-03: Real HTTP routes read/write through PostgreSQL when executor is active
    setOperationalPgExecutor(appExec, 'V306_ISOLATED_PGLITE');
    const routeServer = await startTestApp((app) => {
      app.use('/api/alumni', alumniRouter);
      app.use('/api/service-desk', serviceDeskRouter);
      app.use('/api/partnerships', partnershipsRouter);
      app.use('/api/procurement', procurementRouter);
      app.use('/api/community', communityRouter);
      app.use('/api/market', marketRouter);
      app.use('/api/finance', financeRouter);
      app.use('/api/reports', reportsRouter);
      app.use('/api/sponsorship', sponsorshipRouter);
    });
    try {
      const hdr = { 'x-test-role': 'Administrator', 'x-test-school': 'school-v306-a', 'Content-Type': 'application/json' };
      const rAlm = await (await fetch(`${routeServer.baseUrl}/api/alumni/overview`, { headers: hdr })).json();
      const rAlmPost = await fetch(`${routeServer.baseUrl}/api/alumni/profiles`, {
        method: 'POST',
        headers: hdr,
        body: JSON.stringify({ fullName: 'Bob PG Alumni', graduationYear: '2025' }),
      });
      const rAlmPostJson = await rAlmPost.json();
      const rSd = await (await fetch(`${routeServer.baseUrl}/api/service-desk`, { headers: hdr })).json();
      const rPtr = await (await fetch(`${routeServer.baseUrl}/api/partnerships`, { headers: hdr })).json();
      const rProc = await (await fetch(`${routeServer.baseUrl}/api/procurement/overview`, { headers: hdr })).json();
      const rComm = await (await fetch(`${routeServer.baseUrl}/api/community/pg-groups`, { headers: hdr })).json();
      const rMkt = await (await fetch(`${routeServer.baseUrl}/api/market/pg-overview`, { headers: hdr })).json();
      const rFin = await (await fetch(`${routeServer.baseUrl}/api/finance/pg-summary`, { headers: hdr })).json();
      const rRep = await (await fetch(`${routeServer.baseUrl}/api/reports/pg-summary`, { headers: hdr })).json();
      const rSpn = await (await fetch(`${routeServer.baseUrl}/api/sponsorship/pg-records`, { headers: hdr })).json();

      assert.strictEqual(rAlm.storage, 'POSTGRES_RELATIONAL');
      assert.strictEqual(rAlmPost.status, 201);
      assert.strictEqual(rAlmPostJson.storage, 'POSTGRES_RELATIONAL');
      assert.strictEqual(rSd.storage, 'POSTGRES_RELATIONAL');
      assert.strictEqual(rPtr.storage, 'POSTGRES_RELATIONAL');
      assert.strictEqual(rProc.storage, 'POSTGRES_RELATIONAL');
      assert.strictEqual(rComm.storage, 'POSTGRES_RELATIONAL');
      assert.strictEqual(rMkt.storage, 'POSTGRES_RELATIONAL');
      assert.strictEqual(rFin.storage, 'POSTGRES_RELATIONAL');
      assert.strictEqual(rRep.storage, 'POSTGRES_RELATIONAL');
      assert.strictEqual(rSpn.storage, 'POSTGRES_RELATIONAL');

      results.push({
        id: 'V306-03',
        ok: true,
        detail: `9RoutesVerifiedPG=true, postStatus=${rAlmPost.status}, mktListings=${rMkt.listings.length}, spnCount=${rSpn.records.length}`,
      });
    } finally {
      routeServer.server.close();
      setOperationalPgExecutor(null);
    }

    // V306-04: Fail-closed no silent JSON fallback when STORAGE_ENGINE=postgres & DATABASE_URL unset
    const prevEngine = process.env.STORAGE_ENGINE;
    const prevUrl = process.env.DATABASE_URL;
    process.env.STORAGE_ENGINE = 'postgres';
    delete process.env.DATABASE_URL;
    const fcServer = await startTestApp((app) => {
      app.get('/api/test-fc', requirePgOrAllowDevJson('test-fc'), (_req, res) => res.json({ ok: true }));
    });
    try {
      const fcRes = await fetch(`${fcServer.baseUrl}/api/test-fc`);
      const fcJson = await fcRes.json();
      assert.strictEqual(fcRes.status, 503);
      assert.strictEqual(fcJson.code, 'POSTGRES_REQUIRED_UNAVAILABLE');
      results.push({ id: 'V306-04', ok: true, detail: `status=${fcRes.status}, code=${fcJson.code}` });
    } finally {
      fcServer.server.close();
      if (prevEngine === undefined) delete process.env.STORAGE_ENGINE;
      else process.env.STORAGE_ENGINE = prevEngine;
      if (prevUrl !== undefined) process.env.DATABASE_URL = prevUrl;
    }

    // V306-05: Source-to-target reconciliation detects both match and drift
    const syntheticSourceDb = {
      v17Institutions: [
        { id: 'school-acceptance-1796468424301', operatingSector: 'SECONDARY', sectorLocked: true },
        { id: 'demo-tenant-v20', operatingSector: 'SECONDARY', sectorLocked: true },
      ],
      users: [],
      students: [],
      staff: [],
      paymentRecords: [],
      marketListings: [{ id: 'mkt-a1', schoolId: 'school-v306-a' }],
      v16AlumniProfiles: [{ id: 'alm-a1', schoolId: 'school-v306-a' }],
      v15ServiceTickets: [{ id: 'tkt-a1', schoolId: 'school-v306-a' }],
      v15Partnerships: [{ id: 'ptr-a1', schoolId: 'school-v306-a' }],
    };
    const recDrift = await reconcileV306DomainData(syntheticSourceDb, exec, ['school-v306-a']);
    // Note: alm-a1 + Bob PG Alumni inserted in V306-03 = 2 vs source 1 → must detect drift!
    assert.strictEqual(recDrift.passed, false);
    const recOk = await reconcileV306DomainData(
      { ...syntheticSourceDb, v16AlumniProfiles: [{ id: 'alm-a1', schoolId: 'school-v306-a' }, { id: 'alm-a2', schoolId: 'school-v306-a' }] },
      exec,
      ['school-v306-a']
    );
    assert.strictEqual(recOk.passed, true);
    results.push({ id: 'V306-05', ok: true, detail: `driftDetected=${!recDrift.passed}, exactMatchPassed=${recOk.passed}, protectedIntact=${recOk.protectedInstitutionsIntact}` });

    // V306-06: 8-state Cutover Gate honest transitions
    setCutoverApproval(null);
    const gateNoPg = await evaluateV306CutoverGate({ execOverride: null });
    assert.strictEqual(gateNoPg.status, 'NOT_CONFIGURED');

    const emptyPg = new PGlite();
    const emptyExec = makeExec(emptyPg);
    const gatePending = await evaluateV306CutoverGate({ execOverride: emptyExec });
    assert.strictEqual(gatePending.status, 'MIGRATIONS_PENDING');
    await emptyPg.close();

    const gateMismatch = await evaluateV306CutoverGate({ execOverride: exec });
    assert.strictEqual(gateMismatch.status, 'RECONCILIATION_FAILED');

    const gateSec = await evaluateV306CutoverGate({ execOverride: exec, reconciliationOverride: recOk });
    assert.strictEqual(gateSec.status, 'SECURITY_CHECK_FAILED');

    results.push({
      id: 'V306-06',
      ok: true,
      detail: `noPg=${gateNoPg.status}, empty=${gatePending.status}, recFail=${gateMismatch.status}, secFail=${gateSec.status}, autoCutover=${gateNoPg.autoCutoverDisabled}`,
    });

    // V306-07: /api/v306 RBAC & approval blocking
    const apiServer = await startTestApp((app) => {
      app.use('/api/v306', v306CutoverRouter);
    });
    try {
      const rUnauth = await fetch(`${apiServer.baseUrl}/api/v306/cutover/status`);
      const rStu = await fetch(`${apiServer.baseUrl}/api/v306/cutover/status`, { headers: { 'x-test-role': 'Student' } });
      const rAdm = await fetch(`${apiServer.baseUrl}/api/v306/cutover/status`, { headers: { 'x-test-role': 'Administrator' } });
      const rInv = await (await fetch(`${apiServer.baseUrl}/api/v306/routes/inventory`, { headers: { 'x-test-role': 'Administrator' } })).json();
      const rApprove = await fetch(`${apiServer.baseUrl}/api/v306/cutover/approve`, {
        method: 'POST',
        headers: { 'x-test-role': 'Administrator', 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: 'attempt while blocked' }),
      });
      assert.strictEqual(rUnauth.status, 401);
      assert.strictEqual(rStu.status, 403);
      assert.strictEqual(rAdm.status, 200);
      assert.strictEqual(rApprove.status, 409);
      results.push({
        id: 'V306-07',
        ok: true,
        detail: `unauth=${rUnauth.status}, stu=${rStu.status}, adm=${rAdm.status}, approveBlocked=${rApprove.status}, pgAware=${rInv.usesPgOrRepo}, jsonOnly=${rInv.jsonOnlyCount}/${rInv.totalRoutes}`,
      });
    } finally {
      apiServer.server.close();
    }

    // V306-08: Live JSON DB byte-identical & schemaVersion unchanged
    const raw = fs.readFileSync(path.join(process.cwd(), 'data', 'schoolsoul_db.json'));
    const actualSha = crypto.createHash('sha256').update(raw).digest('hex');
    const parsed = JSON.parse(raw.toString('utf8'));
    const routeAudit = auditRouteStorageCoverage();
    assert.strictEqual(actualSha, EXPECTED_DB_SHA256, `DB checksum changed! Expected ${EXPECTED_DB_SHA256}, got ${actualSha}`);
    assert.strictEqual(parsed.schemaVersion, '2026.9.0');
    results.push({
      id: 'V306-08',
      ok: true,
      detail: `hashMatch=true, schemaVersion=${parsed.schemaVersion}, auditTotal=${routeAudit.totalRoutes}, pgAware=${routeAudit.usesPgOrRepo}, jsonOnly=${routeAudit.jsonOnlyCount}`,
    });

    for (const r of results) {
      console.log(`PASS ${r.id}: ${r.detail}`);
    }
    console.log(`\nV30.6 SUITE SUMMARY: ${results.length}/${results.length} PASSED, 0 FAILED`);
  } finally {
    setOperationalPgExecutor(null);
    await pg.close();
  }
}

run().catch((err) => {
  console.error('V30.6 SUITE FAILED:', err);
  process.exit(1);
});
