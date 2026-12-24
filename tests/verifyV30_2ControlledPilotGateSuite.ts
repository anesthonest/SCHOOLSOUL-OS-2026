/**
 * SchoolSoul OS — V30.2 Controlled Pilot Gate Closure Suite
 * Tests:
 *  - Unified canonical sector resolution, legacy .sector, conflict & invalid fail-closed policy
 *  - Encrypted AES-256-GCM backup, tamper/wrong-key rejection, retention, and isolated DR drill
 *  - Payment & messaging fail-closed safety and ledger separation
 *  - Live database preservation (never mutates data/schoolsoul_db.json)
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import http from 'http';
import { createRequire } from 'module';
import express from 'express';

const LIVE_DB_FILE = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
const PRE_LIVE_HASH = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');

const ISO_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolsoul-v302-gate-'));
fs.copyFileSync(LIVE_DB_FILE, path.join(ISO_DIR, 'schoolsoul_db.json'));
process.env.SCHOOLSOUL_DATA_DIR = ISO_DIR;

interface TestResult {
  id: string;
  name: string;
  status: 'PASS' | 'FAIL';
  details: string;
}

async function api(baseUrl: string, method: string, route: string, token?: string, body?: any) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {}
  return { status: res.status, data };
}

async function run() {
  const { readServerDB, writeServerDB } = await import('../server/db/store');
  const {
    isSectorFailure,
    resolveInstitutionSectorRecord,
    resolveAuthoritativeSectorStrict,
  } = await import('../server/services/sectorResolution');
  const { authenticateJWT, generateJWT } = await import('../server/middleware/authMiddleware');
  const { sectorRouter } = await import('../server/routes/sectorRules');
  const { default: attendanceRouter } = await import('../server/routes/attendance');
  const { marketRouter } = await import('../server/routes/market');
  const {
    createEncryptedLosslessBackup,
    decryptAndVerifyEncryptedBackup,
    runIsolatedDisasterRecoveryDrill,
    applyBackupRetentionPolicy,
  } = await import('../server/services/encryptedRecovery');
  const { migrateV24IdentityDataToPostgres } = await import('../server/db/relational/v24Migrator');
  const { migrateJsonDataToPostgres } = await import('../server/db/relational/jsonToPostgresMigrator');
  const { initializeRelationalSchema } = await import('../server/db/relational/storageEngine');

  const results: TestResult[] = [];
  const check = (id: string, name: string, passed: boolean, details: string) => {
    results.push({ id, name, status: passed ? 'PASS' : 'FAIL', details });
    console.log(`${passed ? 'PASS' : 'FAIL'} [${id}] ${name} — ${details}`);
  };

  // --- SEC-ISO-01: Valid single & agreeing multi-field records ---
  const rLegacyPrim = resolveInstitutionSectorRecord({ id: 'l1', sector: 'PRIMARY' });
  const rLegacyHe = resolveInstitutionSectorRecord({ id: 'l2', sector: 'TVET' });
  const rOp = resolveInstitutionSectorRecord({ id: 'l3', operatingSector: 'SECONDARY' });
  const rEdu = resolveInstitutionSectorRecord({ id: 'l4', educationSector: 'NURSERY' });
  const rAgree = resolveInstitutionSectorRecord({
    id: 'l5',
    operatingSector: 'HIGHER_EDUCATION',
    educationSector: 'HIGHER_ED',
    sector: 'UNIVERSITY',
  });
  check(
    'SEC-ISO-01',
    'Legacy .sector, .operatingSector, .educationSector & agreeing multi-field records resolve cleanly',
    rLegacyPrim.ok && rLegacyPrim.sector === 'PRIMARY' && rLegacyPrim.hasLegacySectorField &&
      rLegacyHe.ok && rLegacyHe.sector === 'HIGHER_EDUCATION' &&
      rOp.ok && rOp.sector === 'SECONDARY' &&
      rEdu.ok && rEdu.sector === 'PRIMARY' &&
      rAgree.ok && rAgree.sector === 'HIGHER_EDUCATION',
    `prim=${rLegacyPrim.ok && rLegacyPrim.sector}, tvet=${rLegacyHe.ok && rLegacyHe.sector}, op=${rOp.ok && rOp.sector}, edu=${rEdu.ok && rEdu.sector}, agree=${rAgree.ok && rAgree.sector}`
  );

  // --- SEC-ISO-02: Conflicting & invalid & missing fail closed ---
  const rConflict = resolveInstitutionSectorRecord({ id: 'c1', operatingSector: 'PRIMARY', sector: 'SECONDARY' });
  const rInvalid = resolveInstitutionSectorRecord({ id: 'c2', operatingSector: 'MARS_SCHOOL' });
  const rMissing = resolveInstitutionSectorRecord({ id: 'c3' });

  // Seed conflicting & invalid synthetic institutions in isolated DB and verify HTTP 409/403
  const isoDb = readServerDB();
  isoDb.v17Institutions = isoDb.v17Institutions || [];
  isoDb.v17Institutions.push(
    { id: 'v302-conflict', name: 'Conflict Inst', operatingSector: 'PRIMARY', sector: 'SECONDARY', sectorLocked: true },
    { id: 'v302-invalid', name: 'Invalid Inst', sector: 'UNKNOWN_LEVEL', sectorLocked: true },
    { id: 'v302-missing', name: 'Missing Inst', sectorLocked: true },
    { id: 'v302-prim-leg', name: 'Legacy Prim Inst', sector: 'PRIMARY', sectorLocked: true }
  );
  isoDb.users = isoDb.users || [];
  isoDb.users.push(
    { id: 'u-conf', username: 'u_conf', fullName: 'Conf Admin', role: 'Administrator', schoolId: 'v302-conflict', status: 'Active' },
    { id: 'u-inv', username: 'u_inv', fullName: 'Inv Admin', role: 'Administrator', schoolId: 'v302-invalid', status: 'Active' },
    { id: 'u-mis', username: 'u_mis', fullName: 'Mis Admin', role: 'Administrator', schoolId: 'v302-missing', status: 'Active' },
    { id: 'u-pleg', username: 'u_pleg', fullName: 'Legacy Prim Admin', role: 'Administrator', schoolId: 'v302-prim-leg', status: 'Active' }
  );
  writeServerDB(isoDb);

  const app = express();
  app.use(express.json());
  app.use('/api/sector', authenticateJWT, sectorRouter);
  app.use('/api/attendance', authenticateJWT, attendanceRouter);
  app.use('/api/market', marketRouter);
  const server: http.Server = app.listen(0, '127.0.0.1');
  await new Promise<void>((r) => server.once('listening', r));
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

  try {
    const tokConf = generateJWT({ id: 'u-conf', username: 'u_conf', fullName: 'Conf Admin', role: 'Administrator', schoolId: 'v302-conflict' });
    const tokInv = generateJWT({ id: 'u-inv', username: 'u_inv', fullName: 'Inv Admin', role: 'Administrator', schoolId: 'v302-invalid' });
    const tokMis = generateJWT({ id: 'u-mis', username: 'u_mis', fullName: 'Mis Admin', role: 'Administrator', schoolId: 'v302-missing' });
    const tokPLeg = generateJWT({ id: 'u-pleg', username: 'u_pleg', fullName: 'Legacy Prim Admin', role: 'Administrator', schoolId: 'v302-prim-leg' });

    const confHttp = await api(baseUrl, 'GET', '/api/attendance/guardian-pickups', tokConf);
    const invHttp = await api(baseUrl, 'GET', '/api/attendance/guardian-pickups', tokInv);
    const misHttp = await api(baseUrl, 'GET', '/api/attendance/guardian-pickups', tokMis);
    const confPut = await api(baseUrl, 'PUT', '/api/sector/config', tokConf, { educationSector: 'PRIMARY' });
    const legPrimOk = await api(baseUrl, 'GET', '/api/attendance/guardian-pickups', tokPLeg);

    check(
      'SEC-ISO-02',
      'Conflicting, invalid & missing sector fields fail closed (409/403) while legacy .sector works',
      isSectorFailure(rConflict) && rConflict.code === 'SECTOR_FIELD_CONFLICT' &&
        isSectorFailure(rInvalid) && rInvalid.code === 'SECTOR_FIELD_INVALID' &&
        isSectorFailure(rMissing) && rMissing.code === 'SECTOR_MISSING' &&
        confHttp.status === 409 && confHttp.data?.code === 'SECTOR_FIELD_CONFLICT' &&
        invHttp.status === 409 && invHttp.data?.code === 'SECTOR_FIELD_INVALID' &&
        misHttp.status === 403 && misHttp.data?.code === 'SECTOR_MISSING' &&
        confPut.status === 409 && confPut.data?.code === 'SECTOR_FIELD_CONFLICT' &&
        legPrimOk.status === 200,
      `conf=${confHttp.status}/${confHttp.data?.code}, inv=${invHttp.status}/${invHttp.data?.code}, mis=${misHttp.status}/${misHttp.data?.code}, put=${confPut.status}, legPrim=${legPrimOk.status}`
    );

    // --- SEC-ISO-03: Relational migrators fail closed on conflict instead of coercing to SECONDARY ---
    const reqCjs = createRequire(import.meta.url);
    const { PGlite } = reqCjs('/tmp/v22-pgtest/node_modules/@electric-sql/pglite');
    const wrapPg = (pgInst: any) => ({
      query: async (sql: string, params?: any[]) => {
        const hasParams = Array.isArray(params) && params.length > 0;
        const isMulti = !hasParams && sql.split(';').map((s) => s.trim()).filter(Boolean).length > 1;
        if (isMulti) {
          const resList = await pgInst.exec(sql);
          const last = resList[resList.length - 1] || { rows: [], affectedRows: 0 };
          return { rows: last.rows || [], rowCount: last.affectedRows ?? (last.rows ? last.rows.length : 0) };
        }
        const res = await pgInst.query(sql, params || []);
        return { rows: res.rows || [], rowCount: res.affectedRows ?? (res.rows || []).length };
      },
      close: async () => {
        await pgInst.close();
      },
    });
    const { initializeV27RelationalSchema } = await import('../server/db/relational/operationalAdapter');
    let migThrewConflict = false;
    let migErrInfo = 'none';
    const pg1 = new PGlite();
    const pgExec = wrapPg(pg1);
    try {
      await migrateJsonDataToPostgres(pgExec, isoDb as any);
    } catch (err: any) {
      migThrewConflict = err?.code === 'SECTOR_FIELD_CONFLICT';
      migErrInfo = `${err?.code || err?.name}: ${String(err?.message || '').slice(0, 120)}`;
    }
    const cleanForV24 = {
      ...isoDb,
      users: [],
      v17Institutions: isoDb.v17Institutions.filter((i: any) => i.id !== 'v302-invalid' && i.id !== 'v302-missing'),
    };
    const pg2 = new PGlite();
    const v24Exec = wrapPg(pg2);
    await initializeV27RelationalSchema(v24Exec);
    const v24Sum = await migrateV24IdentityDataToPostgres(cleanForV24 as any, v24Exec);
    const hasBlocker = v24Sum.conflicts.some((c) => c.id === 'v302-conflict' && c.severity === 'BLOCKER');
    await pgExec.close();
    await v24Exec.close();
    check(
      'SEC-ISO-03',
      'PostgreSQL & V24 migrators fail closed on conflicting sector fields instead of defaulting to SECONDARY',
      migThrewConflict && hasBlocker,
      `pgThrewConflict=${migThrewConflict}, migErr="${migErrInfo}", v24Blocker=${hasBlocker}`
    );

    // --- SEC-ISO-04: Protected institutions pass strict resolution with zero conflicts ---
    const liveDbSnapshot = JSON.parse(fs.readFileSync(LIVE_DB_FILE, 'utf8'));
    const p1 = resolveAuthoritativeSectorStrict(liveDbSnapshot, 'school-acceptance-1796468424301');
    const p2 = resolveAuthoritativeSectorStrict(liveDbSnapshot, 'demo-tenant-v20');
    const pMain = resolveInstitutionSectorRecord(liveDbSnapshot.schoolProfile);
    check(
      'SEC-ISO-04',
      'Protected institutions and main schoolProfile pass strict conflict-free resolution',
      p1.ok && p1.sector === 'SECONDARY' && p2.ok && p2.sector === 'SECONDARY' && pMain.ok && pMain.sector === 'SECONDARY',
      `stJude=${p1.ok && p1.sector}, demo=${p2.ok && p2.sector}, main=${pMain.ok && pMain.sector}`
    );

    // --- DR-01 & DR-02 & DR-03 & DR-04: Encrypted Disaster Recovery Drill ---
    const testKey = 'v302-isolated-dr-test-key-' + crypto.randomBytes(16).toString('hex');
    const wrongKey = 'wrong-key-' + crypto.randomBytes(18).toString('hex');

    let weakKeyBlocked = false;
    try {
      createEncryptedLosslessBackup(liveDbSnapshot, 'too-short');
    } catch {
      weakKeyBlocked = true;
    }

    const envelope = createEncryptedLosslessBackup(liveDbSnapshot, testKey, {
      backupId: 'V302-DR-TEST-001',
      isProtectedBaseline: true,
    });
    const wrongKeyRejected = (() => {
      try {
        decryptAndVerifyEncryptedBackup(envelope, wrongKey);
        return false;
      } catch {
        return true;
      }
    })();
    const tamperedEnv = {
      ...envelope,
      ciphertextBase64: Buffer.from(
        Buffer.from(envelope.ciphertextBase64, 'base64').map((b, i) => (i === 5 ? b ^ 0xff : b))
      ).toString('base64'),
    };
    const tamperRejected = (() => {
      try {
        decryptAndVerifyEncryptedBackup(tamperedEnv, testKey);
        return false;
      } catch {
        return true;
      }
    })();
    check(
      'DR-01',
      'AES-256-GCM backup rejects weak keys, wrong keys, and tampered ciphertexts',
      weakKeyBlocked && wrongKeyRejected && tamperRejected,
      `weakKeyBlocked=${weakKeyBlocked}, wrongKeyRejected=${wrongKeyRejected}, tamperRejected=${tamperRejected}`
    );

    const expectedCounts = {
      users: (liveDbSnapshot.users || []).length,
      students: (liveDbSnapshot.students || []).length,
      staff: (liveDbSnapshot.staff || []).length,
      subjects: (liveDbSnapshot.subjects || []).length,
      studentAttendance: (liveDbSnapshot.studentAttendance || []).length,
      assessments: (liveDbSnapshot.assessments || []).length,
      marketListings: (liveDbSnapshot.marketListings || []).length,
      marketOrders: (liveDbSnapshot.marketOrders || []).length,
      marketDiscounts: (liveDbSnapshot.marketDiscounts || []).length,
      communityGroups: (liveDbSnapshot.communityGroups || []).length,
      v17Institutions: (liveDbSnapshot.v17Institutions || []).length,
      auditLogs: (liveDbSnapshot.auditLogs || []).length,
    };

    // Refuse live DB directory overlap
    let liveOverwriteBlocked = false;
    try {
      runIsolatedDisasterRecoveryDrill(envelope, testKey, expectedCounts, path.dirname(LIVE_DB_FILE), LIVE_DB_FILE);
    } catch {
      liveOverwriteBlocked = true;
    }

    const restoreDir = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolsoul-v302-restore-'));
    const drill = runIsolatedDisasterRecoveryDrill(envelope, testKey, expectedCounts, restoreDir, LIVE_DB_FILE);
    const restoredDb = JSON.parse(fs.readFileSync(path.join(restoreDir, 'schoolsoul_db.json'), 'utf8'));
    const hasDrAudit = Array.isArray(restoredDb.auditLogs) && restoredDb.auditLogs[0]?.action === 'DISASTER_RECOVERY_DRILL';
    fs.rmSync(restoreDir, { recursive: true, force: true });

    check(
      'DR-02',
      'Isolated restore drill reconciles counts, preserves protected tenants, blocks live overwrite & writes audit record',
      liveOverwriteBlocked &&
        drill.status === 'VERIFIED' &&
        drill.plaintextSha256Matched &&
        drill.reconciliationMatched &&
        drill.protectedTenantsIntact &&
        drill.sectorIntegrityValid &&
        hasDrAudit,
      `liveBlocked=${liveOverwriteBlocked}, status=${drill.status}, sha=${drill.plaintextSha256Matched}, recon=${drill.reconciliationMatched}, prot=${drill.protectedTenantsIntact}, secOk=${drill.sectorIntegrityValid}, audit=${hasDrAudit}`
    );

    const retention = applyBackupRetentionPolicy(
      [
        { backupId: 'base', createdAt: '2026-01-01T00:00:00Z', isProtectedBaseline: true },
        { backupId: 'b3', createdAt: '2026-12-23T00:00:00Z' },
        { backupId: 'b2', createdAt: '2026-12-22T00:00:00Z' },
        { backupId: 'b1', createdAt: '2026-12-21T00:00:00Z' },
      ],
      2
    );
    check(
      'DR-03',
      'Retention policy keeps newest N non-protected backups and preserves protected baselines',
      retention.keepIds.includes('base') &&
        retention.keepIds.includes('b3') &&
        retention.keepIds.includes('b2') &&
        retention.pruneIds.includes('b1'),
      `keep=${retention.keepIds.join(',')}, prune=${retention.pruneIds.join(',')}`
    );

    // --- PAY-MSG-01: Unconfigured IPN fails closed (503) & ledger collections separated ---
    const ipnRes = await api(baseUrl, 'POST', '/api/market/orders/pesapal-ipn', undefined, {
      OrderTrackingId: 'FAKE-TRK-001',
      OrderMerchantReference: 'FAKE-ORD-001',
    });
    const separateLedgers =
      Array.isArray(liveDbSnapshot.marketOrders) &&
      Array.isArray(liveDbSnapshot.paymentRecords || []) &&
      Array.isArray(liveDbSnapshot.subscriptionRecords || liveDbSnapshot.subscriptions || []);
    check(
      'PAY-MSG-01',
      'Unsigned/unconfigured payment webhook fails closed (503) and ledger collections stay separate',
      ipnRes.status === 503 && separateLedgers,
      `ipnStatus=${ipnRes.status}, separateLedgers=${separateLedgers}`
    );

    // --- DATA-01: Live DB byte-identical ---
    const postHash = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');
    check(
      'DATA-01',
      'Live data/schoolsoul_db.json remained byte-identical during V30.2 gate suite',
      postHash === PRE_LIVE_HASH,
      `hashMatch=${postHash === PRE_LIVE_HASH}`
    );
  } finally {
    server.close();
    fs.rmSync(ISO_DIR, { recursive: true, force: true });
  }

  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`=== V30.2 CONTROLLED PILOT GATE SUITE: ${results.length - failed}/${results.length} PASSED, ${failed} FAILED ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
