/**
 * SchoolSoul OS — V33.0 Tenant Data Integrity, Collision Resolution & Migration Readiness Suite
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Tests read-only collision inventory, deterministic ID mapping, same-tenant FK remapping,
 * financial reconciliation hard-stop, isolated PGlite migration rehearsal, mid-migration
 * interruption/rollback, idempotent repeat imports, RBAC/zero-PII API security, and live DB immutability.
 */

import assert from 'assert';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import { createRequire } from 'module';
import type { SqlExecutor } from '../server/db/relational/storageEngine';
import { withTenantContext } from '../server/db/relational/storageEngine';
import { auditRouteStorageCoverage } from '../server/db/relational/v304MigrationTooling';
import {
  PROTECTED_INSTITUTION_IDS,
  assertFinancialIntegrityOrThrow,
  buildDeterministicIdMap,
  deriveTenantScopedId,
  investigateDuplicateIds,
  reconcileFinancialIntegrity,
  runIsolatedPgMigrationRehearsal,
} from '../server/db/relational/v330IdentityMigrationEngine';
import v330MigrationRoutes from '../server/routes/v330Migration';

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
          try {
            resolve({ status: res.statusCode || 0, body: raw ? JSON.parse(raw) : {} });
          } catch {
            resolve({ status: res.statusCode || 0, body: { raw } });
          }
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
      .catch((err: any) => {
        results.push({ id, ok: false, detail: err?.message || String(err) });
      });

  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const liveDb = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
  const startSha = sha256('data/schoolsoul_db.json');
  const backupSha = sha256('data/backups/schoolsoul_v31_0_baseline_backup.json');

  // 1. Complete collision inventory across ALL collections
  await check('V33-01-COLLISION-INVENTORY', () => {
    assert.strictEqual(startSha, EXPECTED_SHA256, 'Baseline live DB checksum mismatch');
    assert.strictEqual(backupSha, EXPECTED_SHA256, 'Recovery backup checksum mismatch');
    const inv = investigateDuplicateIds(liveDb);
    assert.strictEqual(inv.collidingCollectionsCount, 20, `Expected 20 colliding collections, got ${inv.collidingCollectionsCount}`);
    assert.deepStrictEqual(inv.collectionsWithSameTenantDups, ['marketListings'], 'Expected marketListings to be the sole same-tenant dup collection');
    const mkt = inv.collidingCollections.find((c) => c.collection === 'marketListings')!;
    assert.strictEqual(mkt.totalRecords, 306);
    assert.strictEqual(mkt.uniqueGlobalIds, 12);
    assert.strictEqual(mkt.globalCollisions, 294);
    assert.strictEqual(mkt.sameTenantDuplicateKeyCount, 3);
    assert.strictEqual(mkt.sameTenantExtraRows, 294);
    assert.ok(inv.protectedInstitutions.every((p) => p.intact), 'Protected institutions must be intact');
    const attRef = inv.crossReferences.find((x) => x.childCollection === 'studentAttendance' && x.foreignKeyField === 'studentId')!;
    const payRef = inv.crossReferences.find((x) => x.childCollection === 'paymentRecords' && x.foreignKeyField === 'studentId')!;
    const msgRef = inv.crossReferences.find((x) => x.childCollection === 'communityMessages' && x.foreignKeyField === 'groupId')!;
    assert.strictEqual(attRef.refsToCollidingParentId, 109);
    assert.strictEqual(payRef.refsToCollidingParentId, 109);
    assert.strictEqual(msgRef.refsToCollidingParentId, 109);
    return `20 colliding collections verified (marketListings: 3 same-tenant dup keys / 294 extra rows); refs=(att:109, pay:109, msg:109); protected=2/2 intact`;
  });

  // 2. Deterministic ID mapping + reversibility + non-colliding preservation
  await check('V33-02-DETERMINISTIC-ID-MAP', () => {
    const run1 = buildDeterministicIdMap(liveDb, 'COLLISION_ONLY');
    const run2 = buildDeterministicIdMap(liveDb, 'COLLISION_ONLY');
    assert.strictEqual(run1.mappingChecksumSha256, run2.mappingChecksumSha256, 'Repeat mapping checksum must be identical');
    assert.strictEqual(run1.totalMappedRecords, run2.totalMappedRecords);
    assert.strictEqual(run1.totalRemappedIds, run2.totalRemappedIds);
    assert.strictEqual(Object.keys(run1.reverseMap).length, run1.totalMappedRecords, 'Every targetId must be unique and reversible');
    // Verify marketListings has 306 distinct targetIds after remapping (0 dropped / 0 overwritten!)
    const mktTargetIds = new Set(run1.mapped.marketListings.map((l) => l.id));
    assert.strictEqual(mktTargetIds.size, 306, 'All 306 marketListings must receive distinct target IDs');
    // Verify students has 571 distinct targetIds
    const stuTargetIds = new Set(run1.mapped.students.map((s) => s.id));
    assert.strictEqual(stuTargetIds.size, 571, 'All 571 students must receive distinct target IDs');
    // Verify paymentRecords has 386 distinct targetIds
    const payTargetIds = new Set(run1.mapped.paymentRecords.map((p) => p.id));
    assert.strictEqual(payTargetIds.size, 386, 'All 386 paymentRecords must receive distinct target IDs');
    // Verify reverse lookup works for a protected-tenant colliding student
    const sampleProt = run1.idMap.find((m) => m.collection === 'students' && m.remapped && m.protectedTenant)!;
    const rev = run1.reverseMap[`${sampleProt.collection}::${sampleProt.targetId}`];
    assert.strictEqual(rev.schoolId, sampleProt.schoolId);
    assert.strictEqual(rev.legacyLocalId, sampleProt.legacyLocalId);
    // Verify non-colliding IDs remain untouched in COLLISION_ONLY mode
    const untouched = run1.idMap.find((m) => !m.remapped && m.collisionType === 'NONE');
    assert.ok(untouched && untouched.targetId === untouched.legacyLocalId, 'Unique IDs should remain unchanged in COLLISION_ONLY mode');
    return `checksum=${run1.mappingChecksumSha256.slice(0, 16)}...; total=${run1.totalMappedRecords}, remapped=${run1.totalRemappedIds}, fkRemapped=${run1.fkLinksRemapped}, mktUnique=306/306, stuUnique=571/571`;
  });

  // 3. Synthetic two-tenant identical-ID collision + cross-tenant link rejection
  await check('V33-03-SYNTHETIC-TENANT-FK-ISOLATION', () => {
    const synthetic = {
      v17Institutions: [
        { id: 'school-a', operatingSector: 'SECONDARY', sectorLocked: true },
        { id: 'school-b', operatingSector: 'PRIMARY', sectorLocked: true },
        { id: 'school-c', operatingSector: 'HIGHER_EDUCATION', sectorLocked: true },
      ],
      students: [
        { id: 'stu-shared', schoolId: 'school-a', firstName: 'Alpha', lastName: 'Learner' },
        { id: 'stu-shared', schoolId: 'school-b', firstName: 'Beta', lastName: 'Learner' },
      ],
      paymentRecords: [
        { id: 'pay-shared', schoolId: 'school-a', studentId: 'stu-shared', amount: 500000, currency: 'UGX' },
        { id: 'pay-shared', schoolId: 'school-b', studentId: 'stu-shared', amount: 250000, currency: 'UGX' },
        // School C references 'stu-shared' which ONLY exists in A and B — MUST NOT link across tenants!
        { id: 'pay-orphan', schoolId: 'school-c', studentId: 'stu-shared', amount: 100000, currency: 'UGX' },
      ],
      communityGroups: [
        { id: 'grp-shared', schoolId: 'school-a', name: 'Group A' },
        { id: 'grp-shared', schoolId: 'school-b', name: 'Group B' },
      ],
      communityMessages: [
        { id: 'msg-shared', schoolId: 'school-a', groupId: 'grp-shared', content: 'A message' },
        { id: 'msg-shared', schoolId: 'school-b', groupId: 'grp-shared', content: 'B message' },
      ],
      marketListings: [
        { id: 'mkt-shared', schoolId: 'school-a', title: 'Book A', price: 10000 },
        { id: 'mkt-shared', schoolId: 'school-b', title: 'Book B', price: 20000 },
      ],
    };
    const res = buildDeterministicIdMap(synthetic, 'COLLISION_ONLY');
    const stuA = res.mapped.students.find((s) => s._schoolIdResolved === 'school-a')!;
    const stuB = res.mapped.students.find((s) => s._schoolIdResolved === 'school-b')!;
    assert.notStrictEqual(stuA.id, stuB.id, 'Identical local IDs across tenants must map to different surrogate IDs');
    const payA = res.mapped.paymentRecords.find((p) => p._schoolIdResolved === 'school-a')!;
    const payB = res.mapped.paymentRecords.find((p) => p._schoolIdResolved === 'school-b')!;
    const payC = res.mapped.paymentRecords.find((p) => p._schoolIdResolved === 'school-c')!;
    assert.strictEqual(payA.studentId, stuA.id, 'School A payment must link strictly to School A student');
    assert.strictEqual(payB.studentId, stuB.id, 'School B payment must link strictly to School B student');
    assert.strictEqual(payC.studentId, null, 'School C orphan FK must NOT cross-link to School A or B student');
    assert.strictEqual(res.fkCrossTenantBlocked, 1, 'Cross-tenant orphan match must be blocked & counted');
    return `School A/B identical IDs fully isolated; cross-tenant link in School C blocked (fkCrossTenantBlocked=1)`;
  });

  // 4. Financial integrity hard-stop verification (250,895,000 UGX exact)
  await check('V33-04-FINANCIAL-HARD-STOP', () => {
    const mapped = buildDeterministicIdMap(liveDb, 'COLLISION_ONLY');
    const good = reconcileFinancialIntegrity(liveDb, mapped.mapped.paymentRecords, mapped.mapped.marketOrders);
    assert.strictEqual(good.verified, true);
    assert.strictEqual(good.ledgersSeparated, true);
    assert.strictEqual(good.source[0].recordCount, 386);
    assert.strictEqual(good.source[0].totalAmountRaw, 250895000);
    assert.strictEqual(good.target[0].totalAmountRaw, 250895000);
    assert.strictEqual(good.source[1].recordCount, 0);
    // Deliberate 1-UGX tampering must trigger hard error
    const tampered = mapped.mapped.paymentRecords.map((p, i) => (i === 0 ? { ...p, amount: Number(p.amount) + 1 } : p));
    const bad = reconcileFinancialIntegrity(liveDb, tampered, mapped.mapped.marketOrders);
    assert.strictEqual(bad.verified, false);
    assert.throws(() => assertFinancialIntegrityOrThrow(bad), /FINANCIAL_RECONCILIATION_MISMATCH/);
    return `SCHOOL_FEES=386/250895000 exact, SCHOOL_MARKET=0 separated; 1-UGX tamper threw FINANCIAL_RECONCILIATION_MISMATCH`;
  });

  // 5. Isolated PostgreSQL (PGlite): deliberate mid-migration interruption + FULL ROLLBACK
  const PGlite = loadPGlite();
  await check('V33-05-PG-INTERRUPTION-ROLLBACK', async () => {
    const pgRollback = new PGlite();
    const execRollback = makeExec(pgRollback);
    const res = await runIsolatedPgMigrationRehearsal(execRollback, liveDb, {
      runId: 'v330-rollback-test',
      simulateInterruptAtStep: 'PAYMENTS_WRITTEN',
    });
    assert.strictEqual(res.status, 'ROLLED_BACK');
    assert.strictEqual(res.interruptedAtStep, 'PAYMENTS_WRITTEN');
    assert.strictEqual(res.persistedCountsInDb.students, 0, 'Students must be 0 after rollback');
    assert.strictEqual(res.persistedCountsInDb.paymentRecords, 0, 'Payments must be 0 after rollback');
    assert.strictEqual(res.persistedCountsInDb.studentAttendance, 0, 'Attendance must be 0 after rollback');
    assert.strictEqual(res.persistedCountsInDb.journalMappings, 0, 'Journal mappings must be 0 after rollback');
    assert.strictEqual(res.paymentSumInDb, 0);
    return `interrupted at PAYMENTS_WRITTEN -> atomic ROLLBACK verified (0 partial rows, sum=0)`;
  });

  // 6. Isolated PostgreSQL (PGlite): full migration + RLS + idempotent repeat-import + reverse lookup
  await check('V33-06-PG-REHEARSAL-AND-IDEMPOTENCY', async () => {
    const pgMain = new PGlite();
    const execMain = makeExec(pgMain);

    const first = await runIsolatedPgMigrationRehearsal(execMain, liveDb, { runId: 'v330-main-run-1' });
    assert.strictEqual(first.status, 'COMMITTED', `Migration failed: ${first.errorMessage}`);
    assert.strictEqual(first.persistedCountsInDb.students, 571);
    assert.strictEqual(first.persistedCountsInDb.paymentRecords, 386);
    assert.strictEqual(first.persistedCountsInDb.marketListings, 306);
    assert.strictEqual(first.persistedCountsInDb.communityGroups, 109);
    assert.strictEqual(first.persistedCountsInDb.communityMessages, 109);
    assert.strictEqual(first.paymentSumSource, 250895000);
    assert.strictEqual(first.paymentSumInDb, 250895000);
    assert.strictEqual(first.financialReconciliationPassed, true);
    assert.strictEqual(first.protectedInstitutionsVerified, true);
    assert.strictEqual(first.idempotentNoDuplicatesVerified, true);

    // Repeat import (idempotency check — ZERO duplicates, ZERO overwrites!)
    const second = await runIsolatedPgMigrationRehearsal(execMain, liveDb, {
      runId: 'v330-main-run-2',
      isRepeatImport: true,
    });
    assert.strictEqual(second.status, 'COMMITTED', `Repeat import failed: ${second.errorMessage}`);
    assert.deepStrictEqual(second.persistedCountsInDb, first.persistedCountsInDb, 'Repeat import must not duplicate or drop any row');
    assert.strictEqual(second.paymentSumInDb, 250895000);

    // Verify RLS / tenant isolation inside isolated PGlite
    const tenantARows = await withTenantContext(execMain, 'school-market-tenant-A', async (tx) => {
      const r = await tx.query<{ school_id: string }>(`SELECT DISTINCT school_id FROM ss_v306_market_listings WHERE school_id = $1`, ['school-market-tenant-A']);
      return r.rows;
    });
    assert.strictEqual(tenantARows.length, 1);
    assert.strictEqual(tenantARows[0].school_id, 'school-market-tenant-A');

    // Verify reversible journal lookup for colliding student ID
    const revRow = await execMain.query<{ target_id: string; school_id: string; legacy_local_id: string }>(
      `SELECT target_id, school_id, legacy_local_id FROM ss_v330_id_map WHERE collection_name = 'students' AND school_id = $1 LIMIT 1`,
      [PROTECTED_INSTITUTION_IDS[0]]
    );
    assert.strictEqual(revRow.rows.length, 1);
    assert.strictEqual(revRow.rows[0].school_id, PROTECTED_INSTITUTION_IDS[0]);

    // Offline composite-key safety check (different tenants, same local ID yield unique keys)
    const keyA = deriveTenantScopedId('school-a', 'students', 'offline-001', 0);
    const keyB = deriveTenantScopedId('school-b', 'students', 'offline-001', 0);
    assert.notStrictEqual(keyA, keyB);

    assert.strictEqual(first.persistedCountsInDb.journalMappings, 6634, 'All 6634 idMap entries (incl. cross-collection pending user IDs) must persist');
    return `COMMITTED (students=571, payments=386/250895000, att=${first.persistedCountsInDb.studentAttendance}, mkt=306, groups=109, msgs=109); repeat-import=0 dups; idMap=${first.persistedCountsInDb.journalMappings}`;
  });

  // 7. Read-only /api/v330 RBAC, zero-PII & zero-mutation check
  await check('V33-07-API-RBAC-ZERO-PII-AND-DB-IMMUTABILITY', async () => {
    const app = express();
    app.use(express.json());
    app.use((req: any, _res, next) => {
      const role = req.headers['x-test-role'];
      if (role) {
        req.user = {
          id: `u-${role}`,
          username: `u_${role}`,
          fullName: `Test ${role}`,
          role: String(role),
          schoolId: PROTECTED_INSTITUTION_IDS[0],
          sector: 'SECONDARY',
        };
      }
      next();
    });
    app.use('/api/v330', v330MigrationRoutes);
    const server = http.createServer(app);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

    try {
      const unauth = await reqJson(`${baseUrl}/api/v330/collision-inventory`);
      assert.strictEqual(unauth.status, 401);

      const forbidden = await reqJson(`${baseUrl}/api/v330/collision-inventory`, {
        headers: { 'x-test-role': 'Student' },
      });
      assert.strictEqual(forbidden.status, 403);

      const adminInv = await reqJson(`${baseUrl}/api/v330/collision-inventory`, {
        headers: { 'x-test-role': 'Administrator' },
      });
      assert.strictEqual(adminInv.status, 200);
      assert.strictEqual(adminInv.body.collidingCollectionsCount, 20);
      assert.strictEqual(adminInv.body.piiExcluded, true);
      assert.strictEqual(adminInv.body.sourceMutated, false);
      const serialized = JSON.stringify(adminInv.body);
      assert.ok(!serialized.includes('customerEmail') && !serialized.includes('parentContact') && !serialized.includes('JWT_SECRET'), 'No PII or secrets allowed');

      const adminMap = await reqJson(`${baseUrl}/api/v330/dry-run-mapping`, {
        method: 'POST',
        headers: { 'x-test-role': 'Administrator' },
        body: { mode: 'COLLISION_ONLY' },
      });
      assert.strictEqual(adminMap.status, 200);
      assert.strictEqual(adminMap.body.dryRun, true);
      assert.strictEqual(adminMap.body.sourceMutated, false);

      const adminFin = await reqJson(`${baseUrl}/api/v330/financial-reconciliation`, {
        headers: { 'x-test-role': 'Administrator' },
      });
      assert.strictEqual(adminFin.status, 200);
      assert.strictEqual(adminFin.body.verified, true);
      assert.strictEqual(adminFin.body.source[0].totalAmountRaw, 250895000);

      // Route coverage audit (ensure 0 JSON-only operational routes!)
      const cov = auditRouteStorageCoverage();
      assert.strictEqual(cov.jsonOnlyCount, 0, `Unexpected JSON-only routes: ${cov.jsonOnlyFiles.join(', ')}`);

      // Live DB & backup byte-identical verification
      const endSha = sha256('data/schoolsoul_db.json');
      const endBackupSha = sha256('data/backups/schoolsoul_v31_0_baseline_backup.json');
      assert.strictEqual(endSha, EXPECTED_SHA256, 'Live DB was mutated!');
      assert.strictEqual(endBackupSha, EXPECTED_SHA256, 'Recovery backup was mutated!');

      return `401/403/200 RBAC verified, zero PII/secrets, jsonOnly=${cov.jsonOnlyCount}/${cov.totalRoutes}, pgAware=${cov.usesPgOrRepo}, SHA-256 unchanged`;
    } finally {
      server.close();
    }
  });

  const passed = results.filter((r) => r.ok).length;
  console.log(`\n=== V33.0 IDENTITY & MIGRATION READINESS SUITE: ${passed}/${results.length} PASSED ===`);
  for (const r of results) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'} [${r.id}] ${r.detail}`);
  }
  if (passed !== results.length) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Fatal V33.0 suite error:', err);
  process.exit(1);
});
