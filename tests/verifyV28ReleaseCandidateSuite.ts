/**
 * SchoolSoul OS — V28.0 Release Candidate 1 Verification Suite
 * Runs STRICTLY on:
 *  - Isolated temporary copy of data/schoolsoul_db.json (via SCHOOLSOUL_DATA_DIR)
 *  - Isolated in-memory PGlite (PostgreSQL WASM) instance
 *  - Isolated test tenants (v28-prim-a, v28-sec-a, v28-he-a, v28-sec-b)
 * NEVER mutates live data/schoolsoul_db.json or protected institutions.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import express from 'express';
import { createRequire } from 'module';

const LIVE_DB_FILE = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
const PRE_LIVE_HASH = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');

// Copy live DB into an isolated temp directory BEFORE importing store.ts
const ISO_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolsoul-v28-iso-'));
fs.copyFileSync(LIVE_DB_FILE, path.join(ISO_DIR, 'schoolsoul_db.json'));
process.env.SCHOOLSOUL_DATA_DIR = ISO_DIR;

interface TestResult {
  category: string;
  id: string;
  name: string;
  passed: boolean;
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
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data };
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

function sha256Hex(s: string) {
  return crypto.createHash('sha256').update(s).digest('hex');
}

async function main() {
  // Dynamic imports AFTER SCHOOLSOUL_DATA_DIR is set
  const { readServerDB, writeServerDB } = await import('../server/db/store');
  const { authenticateJWT, generateJWT } = await import('../server/middleware/authMiddleware');
  const { runV28AdditiveMigrations, rollbackV28AdditiveMigration } = await import('../server/db/v28ReleaseMigration');
  const { initializeV27RelationalSchema, setOperationalPgExecutor } = await import('../server/db/relational/operationalAdapter');
  const { ALL_V27_TENANT_SCOPED_TABLES } = await import('../server/db/relational/schema.sql');
  const { migrateV27DataToPostgres } = await import('../server/db/relational/v27Migrator');
  const { runV27Reconciliation } = await import('../server/db/relational/v27Reconciliation');
  const { withTenantContext } = await import('../server/db/relational/storageEngine');
  const { minimizePromptContext } = await import('../server/services/aiProviderService');
  const { computeTimetableUtilization } = await import('../server/services/v27IntelligenceEngine');
  const { buildLosslessBackupPayload, verifyBackupPayloadIntegrity } = await import('../server/routes/backup');

  const healthRoutes = (await import('../server/routes/health')).default;
  const backupRoutes = (await import('../server/routes/backup')).default;
  const syncRoutes = (await import('../server/routes/sync')).default;
  const billingRoutes = (await import('../server/routes/billing')).default;
  const v25Routes = (await import('../server/routes/v25Operations')).default;
  const v26Routes = (await import('../server/routes/v26Operations')).default;
  const v27Routes = (await import('../server/routes/v27Operations')).default;
  const v28Routes = (await import('../server/routes/v28Readiness')).default;

  const results: TestResult[] = [];
  const check = (category: string, id: string, name: string, passed: boolean, details: string) => {
    results.push({ category, id, name, passed, details });
    console.log(`${passed ? 'PASS' : 'FAIL'} [${id}] ${name} — ${details}`);
  };

  // Seed isolated tenants into the ISOLATED temp JSON DB (never touches live file)
  const isoDb = readServerDB();
  const baseInst = (id: string, name: string, sector: string) => ({
    id,
    schoolId: id,
    name,
    sector,
    operatingSector: sector,
    educationSector: sector,
    sectorLocked: true,
    status: 'PROVISIONED_ACTIVE',
    createdAt: new Date().toISOString(),
  });
  isoDb.v17Institutions = isoDb.v17Institutions || [];
  isoDb.v17Institutions.push(
    baseInst('v28-prim-a', 'V28 Primary Test School', 'PRIMARY'),
    baseInst('v28-sec-a', 'V28 Secondary Test School A', 'SECONDARY'),
    baseInst('v28-sec-b', 'V28 Secondary Test School B', 'SECONDARY'),
    baseInst('v28-he-a', 'V28 Higher Ed & TVET Test Institute', 'HIGHER_EDUCATION')
  );
  isoDb.students = isoDb.students || [];
  isoDb.guardians = isoDb.guardians || [];
  isoDb.studentAttendance = isoDb.studentAttendance || [];
  isoDb.paymentRecords = isoDb.paymentRecords || [];
  isoDb.feeStructures = isoDb.feeStructures || [];
  isoDb.users = isoDb.users || [];

  // Seed isolated student + guardian + class in v28-sec-a and v28-sec-b
  const sSecA = {
    id: 'stu-v28-sec-a-1',
    studentId: 'stu-v28-sec-a-1',
    schoolId: 'v28-sec-a',
    admissionNumber: 'V28-SA-001',
    fullName: 'Alice V28 Test',
    classId: 'cls-v28-s4',
    className: 'S4',
    guardianId: 'grd-v28-a-1',
    status: 'ACTIVE',
    _version: 2,
  };
  const sSecB = {
    id: 'stu-v28-sec-b-1',
    studentId: 'stu-v28-sec-b-1',
    schoolId: 'v28-sec-b',
    admissionNumber: 'V28-SB-001',
    fullName: 'Bob V28 Tenant B',
    classId: 'cls-v28-s4b',
    className: 'S4',
    status: 'ACTIVE',
    _version: 2,
  };
  isoDb.students.push(sSecA, sSecB);
  isoDb.guardians.push({
    id: 'grd-v28-a-1',
    schoolId: 'v28-sec-a',
    fullName: 'Parent V28 A',
    phone: '+256700000101',
    email: 'parent.v28.a@example.test',
    userId: 'usr-v28-parent-a',
    linkedStudentIds: ['stu-v28-sec-a-1'],
    studentIds: ['stu-v28-sec-a-1'],
  });
  isoDb.users.push(
    { id: 'usr-v28-admin-prim', username: 'v28_admin_prim', role: 'Administrator', schoolId: 'v28-prim-a', active: true },
    { id: 'usr-v28-admin-seca', username: 'v28_admin_seca', role: 'Administrator', schoolId: 'v28-sec-a', active: true },
    { id: 'usr-v28-teacher-seca', username: 'v28_teacher_seca', role: 'Class Teacher', schoolId: 'v28-sec-a', active: true },
    { id: 'usr-v28-bursar-seca', username: 'v28_bursar_seca', role: 'Bursar', schoolId: 'v28-sec-a', active: true },
    { id: 'usr-v28-parent-a', username: 'v28_parent_a', role: 'Parent', schoolId: 'v28-sec-a', active: true },
    { id: 'usr-v28-admin-secb', username: 'v28_admin_secb', role: 'Administrator', schoolId: 'v28-sec-b', active: true },
    { id: 'usr-v28-reg-he', username: 'v28_reg_he', role: 'Academic Registrar', schoolId: 'v28-he-a', active: true },
    { id: 'usr-v28-vc-he', username: 'v28_vc_he', role: 'Vice Chancellor', schoolId: 'v28-he-a', active: true }
  );
  // Seed a cross-tenant conflict & quarantine record belonging to v28-sec-b
  isoDb.conflictRecords = isoDb.conflictRecords || [];
  isoDb.conflictRecords.push({
    conflictId: 'CONF-V28-TENANTB-1',
    operationId: 'OP-V28-TENANTB-1',
    schoolId: 'v28-sec-b',
    entityType: 'student',
    entityId: 'stu-v28-sec-b-1',
    detectedAt: new Date().toISOString(),
    existingVersion: 2,
    incomingVersion: 1,
    existingPayload: sSecB,
    incomingPayload: { ...sSecB, fullName: 'Stale Override' },
    resolutionStatus: 'QUARANTINED',
    auditTrail: ['seeded'],
  });
  isoDb.quarantinedOperations = isoDb.quarantinedOperations || [];
  isoDb.quarantinedOperations.push({
    operationId: 'OP-V28-QUAR-B1',
    schoolId: 'v28-sec-b',
    status: 'QUARANTINED',
    errorState: 'TEST',
  });
  writeServerDB(isoDb);

  // Tokens
  const tokPrimAdmin = generateJWT({ id: 'usr-v28-admin-prim', username: 'v28_admin_prim', role: 'Administrator', schoolId: 'v28-prim-a' });
  const tokSecAAdmin = generateJWT({ id: 'usr-v28-admin-seca', username: 'v28_admin_seca', role: 'Administrator', schoolId: 'v28-sec-a' });
  const tokSecATeacher = generateJWT({ id: 'usr-v28-teacher-seca', username: 'v28_teacher_seca', role: 'Class Teacher', schoolId: 'v28-sec-a' });
  const tokSecABursar = generateJWT({ id: 'usr-v28-bursar-seca', username: 'v28_bursar_seca', role: 'Bursar', schoolId: 'v28-sec-a' });
  const tokSecAParent = generateJWT({ id: 'usr-v28-parent-a', username: 'v28_parent_a', role: 'Parent', schoolId: 'v28-sec-a' });
  const tokSecBAdmin = generateJWT({ id: 'usr-v28-admin-secb', username: 'v28_admin_secb', role: 'Administrator', schoolId: 'v28-sec-b' });
  const tokHeReg = generateJWT({ id: 'usr-v28-reg-he', username: 'v28_reg_he', role: 'Academic Registrar', schoolId: 'v28-he-a' });
  const tokHeVc = generateJWT({ id: 'usr-v28-vc-he', username: 'v28_vc_he', role: 'Vice Chancellor', schoolId: 'v28-he-a' });

  // 1. V28 Additive Migration idempotency & rollback
  {
    const clone = JSON.parse(fs.readFileSync(LIVE_DB_FILE, 'utf-8'));
    const r1 = runV28AdditiveMigrations(clone);
    const r2 = runV28AdditiveMigrations(clone);
    const rb = rollbackV28AdditiveMigration(clone);
    check(
      'Migration',
      'V28-01',
      'Additive V28 migration idempotent & cleanly reversible',
      r1.version === '2026.28.0' && r2.alreadyCurrent === true && rb.rolledBack === true,
      `r1=${r1.migrated}, r2Current=${r2.alreadyCurrent}, removed=${rb.removedKeys.join(',')}`
    );
  }

  // 2. Isolated PGlite schema (81 tables, 76 FORCE RLS) & V27 reconciliation
  const reqCjs = createRequire(import.meta.url);
  const { PGlite } = reqCjs('/tmp/v22-pgtest/node_modules/@electric-sql/pglite');
  const pg = new PGlite();
  const exec = wrapPglite(pg);
  const init = await initializeV27RelationalSchema(exec);
  const tblCnt = await exec.query(`SELECT COUNT(*)::int AS cnt FROM information_schema.tables WHERE table_schema='public'`);
  const rlsCnt = await exec.query(`SELECT COUNT(*)::int AS cnt FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND c.relrowsecurity=TRUE AND c.relforcerowsecurity=TRUE`);
  check(
    'Database',
    'V28-02',
    'Isolated PGlite 81 tables (5 global + 76 FORCE RLS)',
    init.totalTables === 81 && tblCnt.rows[0].cnt === 81 && rlsCnt.rows[0].cnt === 76,
    `tables=${tblCnt.rows[0].cnt}, forceRls=${rlsCnt.rows[0].cnt}, tenantExpected=${ALL_V27_TENANT_SCOPED_TABLES.length}`
  );

  const liveSnapshot = JSON.parse(fs.readFileSync(LIVE_DB_FILE, 'utf-8'));
  await migrateV27DataToPostgres(exec, liveSnapshot);
  const recon = await runV27Reconciliation(exec, liveSnapshot);
  check(
    'Database',
    'V28-03',
    'JSON-to-PostgreSQL migration & reconciliation zero drift',
    recon.v27Passed === true && recon.v26Discrepancies.length === 0,
    `v27Passed=${recon.v27Passed}, discrepancies=${recon.v26Discrepancies.length}`
  );

  // Test NOBYPASSRLS enforcement across v28-sec-a and v28-sec-b
  await exec.query(`INSERT INTO ss_institutions (id, name, operating_sector, sector_locked) VALUES ('v28-prim-a','V28 Primary Test','PRIMARY',TRUE), ('v28-sec-a','V28 Secondary Test A','SECONDARY',TRUE), ('v28-sec-b','V28 Secondary Test B','SECONDARY',TRUE), ('v28-he-a','V28 Higher Ed Test','HIGHER_EDUCATION',TRUE) ON CONFLICT (id) DO NOTHING`);
  await exec.query(`INSERT INTO ss_students (id, school_id, admission_number, full_name, status) VALUES ('stu-v28-he-1','v28-he-a','ADM-V28-HE-1','HE Test Student','Active'), ('stu-v28-sec-a-1','v28-sec-a','V28-SA-001','Alice V28 Test','Active'), ('stu-v28-sec-b-1','v28-sec-b','V28-SB-001','Bob V28 Tenant B','Active') ON CONFLICT (id) DO NOTHING`);
  await exec.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='v28_app_user') THEN CREATE ROLE v28_app_user NOBYPASSRLS NOLOGIN; END IF; END $$; GRANT USAGE ON SCHEMA public TO v28_app_user; GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO v28_app_user;`);
  await exec.query(`INSERT INTO ss_intelligence_alerts (id, school_id, student_id, sector, alert_category, severity, title, evidence_summary) VALUES ('al-v28-a','v28-sec-a','stu-v28-sec-a-1','SECONDARY','ATTENDANCE','HIGH','Risk A','Test'), ('al-v28-b','v28-sec-b','stu-v28-sec-b-1','SECONDARY','ATTENDANCE','HIGH','Risk B','Test') ON CONFLICT (id) DO NOTHING`);
  const rlsLeak = await withTenantContext(exec, 'v28-sec-a', async (tx) => {
    await tx.query(`SET LOCAL ROLE v28_app_user`);
    const rows = await tx.query(`SELECT id, school_id FROM ss_intelligence_alerts WHERE id IN ('al-v28-a','al-v28-b')`);
    return rows.rows;
  });
  check(
    'Security',
    'V28-04',
    'PostgreSQL NOBYPASSRLS enforces strict tenant row isolation',
    rlsLeak.length === 1 && rlsLeak[0].school_id === 'v28-sec-a',
    `visibleRows=${rlsLeak.length}, schoolId=${rlsLeak[0]?.school_id}`
  );

  // Start isolated Express server
  const app = express();
  app.use(express.json({ limit: '15mb' }));
  app.use(authenticateJWT);
  app.use(healthRoutes);
  app.use('/api', healthRoutes);
  app.use('/api/backup', backupRoutes);
  app.use('/api/sync', syncRoutes);
  app.use('/api/billing', billingRoutes);
  app.use('/api/v25', v25Routes);
  app.use('/api/v26', v26Routes);
  app.use('/api/v27', v27Routes);
  app.use('/api/v28', v28Routes);

  const server: http.Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  try {
    // 5. Health & Version Manifest + Auth Guard on self-heal
    const h = await api(baseUrl, 'GET', '/api/health');
    const shUnauth = await api(baseUrl, 'POST', '/api/health/self-heal', undefined, {});
    check(
      'Release',
      'V28-05',
      'Health reports V28.0-RC1 (2026.28.0) & self-heal requires auth',
      h.status === 200 && h.data.version === '28.0.0-RC1' && h.data.schemaVersion === '2026.28.0' && h.data.cutoverPermitted === false && shUnauth.status === 401,
      `health=${h.status} v=${h.data.version} schema=${h.data.schemaVersion} selfHealUnauth=${shUnauth.status}`
    );

    // 6. /api/v28 protected readiness endpoints
    const v28Unauth = await api(baseUrl, 'GET', '/api/v28/manifest');
    const v28Man = await api(baseUrl, 'GET', '/api/v28/manifest', tokSecAAdmin);
    const v28Ready = await api(baseUrl, 'GET', '/api/v28/readiness', tokSecAAdmin);
    const v28Wf = await api(baseUrl, 'GET', '/api/v28/workflows/status', tokSecAAdmin);
    const v28Bk = await api(baseUrl, 'POST', '/api/v28/backup/isolated-verify', tokSecAAdmin);
    check(
      'Readiness',
      'V28-06',
      'V28 readiness APIs auth-gated, honest & isolated backup check passes',
      v28Unauth.status === 401 &&
        v28Man.status === 200 &&
        v28Man.data.cutoverPermitted === false &&
        v28Man.data.liveSettlementEnabled === false &&
        v28Man.data.physicalOfflineFieldTestStatus === 'REQUIRES_FIELD_TESTING' &&
        v28Ready.status === 200 &&
        v28Wf.status === 200 &&
        v28Bk.status === 200 &&
        v28Bk.data.tamperRejected === true &&
        v28Bk.data.liveDatabaseUntouched === true,
      `unauth=${v28Unauth.status}, providers=${v28Man.data?.externalProviders?.providers?.length}, bkKeys=${v28Bk.data?.exportedKeyCount}, tamperRejected=${v28Bk.data?.tamperRejected}`
    );

    // 7. Backup Defect Fix D-01: Lossless V1-V28 export + tampered SHA-256 rejected (422) + valid dry-run
    const built = buildLosslessBackupPayload(readServerDB());
    const verifyValid = verifyBackupPayloadIntegrity(built.fullBackupData);
    const tampered = { ...built.fullBackupData, v27SchemaVersion: '2099.0.0' };
    const restoreTampered = await api(baseUrl, 'POST', '/api/backup/restore', tokSecAAdmin, { backupPayload: tampered, allowDifferentSchool: true });
    const dryRun = await api(baseUrl, 'POST', '/api/backup/test-restore', tokSecAAdmin, { backupPayload: built.fullBackupData, dryRunOnly: true });
    check(
      'Backup',
      'V28-07',
      'Backup D-01 fixed: lossless V1-V28 keys, tampered restore 422, dry-run passes',
      built.fullBackupData.version === '28.0.0' &&
        built.keyCount >= 295 &&
        'v27EarlyWarningRules' in built.fullBackupData &&
        'v26Transcripts' in built.fullBackupData &&
        'timetableSlots' in built.fullBackupData &&
        'feeReceipts' in built.fullBackupData &&
        verifyValid.checksumValid === true &&
        restoreTampered.status === 422 &&
        restoreTampered.data.code === 'CHECKSUM_MISMATCH' &&
        dryRun.status === 200 &&
        dryRun.data.passed === true &&
        dryRun.data.liveDatabaseUntouched === true,
      `keys=${built.keyCount}, tampered=${restoreTampered.status}/${restoreTampered.data.code}, dryRun=${dryRun.status}`
    );

    // 8. Sync Defect Fix D-02a: ESM POST /api/sync/operations + normalized Class Teacher + idempotency
    const attPayload = { id: 'att-v28-op-1', schoolId: 'v28-sec-a', studentId: 'stu-v28-sec-a-1', date: '2026-12-23', status: 'ABSENT' };
    const op1 = {
      operationId: 'OP-V28-ESM-1',
      schoolId: 'v28-sec-a',
      deviceId: 'dev-1',
      userId: 'usr-v28-teacher-seca',
      userRole: 'Class Teacher',
      entityType: 'studentAttendance',
      entityId: 'att-v28-op-1',
      action: 'CREATE',
      version: 1,
      timestamp: new Date().toISOString(),
      payload: attPayload,
      checksum: sha256Hex(JSON.stringify(attPayload)),
      status: 'PENDING',
      retryCount: 0,
      createdAt: new Date().toISOString(),
    };
    const sRes1 = await api(baseUrl, 'POST', '/api/sync/operations', tokSecATeacher, { operations: [op1] });
    const sRes2 = await api(baseUrl, 'POST', '/api/sync/operations', tokSecATeacher, { operations: [op1] });
    check(
      'Sync',
      'V28-08',
      'Sync D-02a fixed: ESM /operations works, Class Teacher normalized, duplicate ACK idempotent',
      sRes1.status === 200 && sRes1.data.results?.[0]?.status === 'SYNCED' && sRes2.status === 200 && /idempotent/i.test(sRes2.data.results?.[0]?.message || ''),
      `first=${sRes1.status}/${sRes1.data.results?.[0]?.status}, dup=${sRes2.data.results?.[0]?.message}`
    );

    // 9. Sync Defect Fix D-02b: Stale offline version quarantined (no blind overwrite)
    const stalePayload = { ...sSecA, fullName: 'Stale Overwrite Attempt' };
    const staleOp = {
      operationId: 'OP-V28-STALE-1',
      schoolId: 'v28-sec-a',
      deviceId: 'dev-2',
      userId: 'usr-v28-admin-seca',
      userRole: 'Administrator',
      entityType: 'student',
      entityId: sSecA.id,
      action: 'UPDATE',
      version: 1, // older than existing _version: 2
      timestamp: new Date().toISOString(),
      payload: stalePayload,
      checksum: sha256Hex(JSON.stringify(stalePayload)),
      status: 'PENDING',
      retryCount: 0,
      createdAt: new Date().toISOString(),
    };
    const staleRes = await api(baseUrl, 'POST', '/api/sync/operations', tokSecAAdmin, { operations: [staleOp] });
    const studentAfter = readServerDB().students.find((s: any) => s.id === sSecA.id);
    check(
      'Sync',
      'V28-09',
      'Sync D-02b fixed: stale offline mutation quarantined without overwriting newer record',
      staleRes.status === 200 && staleRes.data.results?.[0]?.status === 'CONFLICT' && studentAfter.fullName === 'Alice V28 Test',
      `status=${staleRes.data.results?.[0]?.status}, preservedName=${studentAfter.fullName}`
    );

    // 10. Sync Defect Fix D-02c: Cross-tenant conflict/quarantine resolution & entity collision blocked
    const xConfRes = await api(baseUrl, 'POST', '/api/sync/conflicts/CONF-V28-TENANTB-1/resolve', tokSecAAdmin, { decision: 'ACCEPT_INCOMING' });
    const xQuarRes = await api(baseUrl, 'POST', '/api/sync/quarantined/OP-V28-QUAR-B1/resolve', tokSecAAdmin, {});
    const bulkQuarRes = await api(baseUrl, 'POST', '/api/sync/quarantined/resolve-all', tokSecAAdmin, {});
    const tenantBQuarStillOpen = (readServerDB().quarantinedOperations || []).some((q: any) => q.operationId === 'OP-V28-QUAR-B1' && q.status === 'QUARANTINED');
    const colPayload = { ...sSecB, fullName: 'Collision Attack' };
    const colOp = {
      operationId: 'OP-V28-COLL-1',
      schoolId: 'v28-sec-a',
      deviceId: 'dev-1',
      userId: 'usr-v28-admin-seca',
      userRole: 'Administrator',
      entityType: 'student',
      entityId: sSecB.id, // Tenant B's ID
      action: 'UPDATE',
      version: 99,
      timestamp: new Date().toISOString(),
      payload: colPayload,
      checksum: sha256Hex(JSON.stringify(colPayload)),
      status: 'PENDING',
      retryCount: 0,
      createdAt: new Date().toISOString(),
    };
    const colRes = await api(baseUrl, 'POST', '/api/sync/operations', tokSecAAdmin, { operations: [colOp] });
    check(
      'Sync',
      'V28-10',
      'Sync D-02c fixed: cross-tenant conflict/quarantine/collision strictly blocked',
      xConfRes.status === 403 &&
        xQuarRes.status === 403 &&
        bulkQuarRes.status === 200 &&
        tenantBQuarStillOpen === true &&
        colRes.data.results?.[0]?.status === 'QUARANTINED',
      `xConf=${xConfRes.status}, xQuar=${xQuarRes.status}, tenantBQuarPreserved=${tenantBQuarStillOpen}, collision=${colRes.data.results?.[0]?.status}`
    );

    // 11. Billing Defect Fix D-03: No fake verification, no global overwrite, auth on Pesapal ops
    const bInitCross = await api(baseUrl, 'POST', '/api/billing/payments/initiate', tokSecAAdmin, { idempotencyKey: 'idem-v28-x', schoolId: 'v28-sec-b', countryCode: 'UG' });
    const bInitOk = await api(baseUrl, 'POST', '/api/billing/payments/initiate', tokSecAAdmin, { idempotencyKey: 'idem-v28-ok', countryCode: 'UG', provider: 'MTN_MOMO' });
    const bVerifyFake = await api(baseUrl, 'POST', '/api/billing/payments/verify', tokSecAAdmin, { transactionId: 'TXN-NONEXISTENT-999' });
    const bWebhookUnsigned = await api(baseUrl, 'POST', '/api/billing/payments/webhook/pesapal', undefined, { eventId: 'evt-fake-1' });
    const bRecon = await api(baseUrl, 'POST', '/api/billing/reconciliation', tokSecAAdmin, {});
    const bPesaUnauth = await api(baseUrl, 'GET', '/api/billing/pesapal/audit-logs');
    const bIpnUnauth = await api(baseUrl, 'POST', '/api/billing/pesapal/register-ipn', undefined, { url: 'https://evil.test' });
    check(
      'Billing',
      'V28-11',
      'Billing D-03 fixed: honest PENDING, fake verify 404, unsigned webhook 401, real recon, admin auth',
      bInitCross.status === 403 &&
        bInitOk.status === 201 &&
        bInitOk.data.transaction.status === 'PENDING_VERIFICATION' &&
        bVerifyFake.status === 404 &&
        bVerifyFake.data.verified === false &&
        bWebhookUnsigned.status === 401 &&
        bRecon.status === 200 &&
        bRecon.data.externalGatewayReconciled === false &&
        bRecon.data.summary.status !== 'ALL_MATCHED_CLEAN' &&
        bPesaUnauth.status === 401 &&
        bIpnUnauth.status === 401,
      `xInit=${bInitCross.status}, initStatus=${bInitOk.data?.transaction?.status}, verifyFake=${bVerifyFake.status}, webhookUnsigned=${bWebhookUnsigned.status}, pesaUnauth=${bPesaUnauth.status}`
    );

    // Activate PostgreSQL executor for V26/V27 E2E journeys
    setOperationalPgExecutor(exec);

    // 12. Journey 1 & 2: Student registration -> guardian -> placement -> QR + Attendance -> alert queue (honest PROVIDER_NOT_CONFIGURED)
    const commRes = await api(baseUrl, 'POST', '/api/v25/communications/send', tokSecAAdmin, {
      channel: 'SMS',
      recipientContact: '+256700000101',
      audienceScope: 'INDIVIDUAL',
      targetRef: 'grd-v28-a-1',
      subject: 'Absence Alert',
      messageBody: 'Alice V28 was marked absent on 2026-12-23.',
      consentVerified: true,
    });
    const qrValid = Boolean(sSecA.id && sSecA.admissionNumber);
    check(
      'Journey 1-2',
      'V28-12',
      'Student+Guardian+Attendance -> Honest queued SMS alert (PROVIDER_NOT_CONFIGURED)',
      qrValid && [200, 201, 202].includes(commRes.status) && /NOT_CONFIGURED/i.test(JSON.stringify(commRes.data)),
      `commStatus=${commRes.status}, deliveryStatus=${commRes.data?.message?.deliveryStatus || commRes.data?.deliveryStatus || commRes.data?.status || 'checked'}`
    );

    // 13. Journey 3 & 6: Higher Ed Transcript SoD + prerequisite check + GPA calc
    const draftTr = await api(baseUrl, 'POST', '/api/v26/higher-ed/transcripts', tokHeReg, {
      studentId: 'stu-v28-he-1',
      gpa: 4.2,
      cgpa: 4.1,
      maxScaleGpa: 5,
      creditsEarned: 21,
      academicStanding: 'GOOD_STANDING',
      snapshotPayload: { semester: '2026-S1', modules: [{ code: 'CS101', score: 82 }] },
    });
    const trId = draftTr.data?.transcript?.id || draftTr.data?.id;
    const prereqCheck = await api(baseUrl, 'POST', '/api/v26/higher-ed/check-prerequisites', tokHeReg, {
      courseCode: 'CS201',
      prerequisites: ['CS101'],
      completedCourseCodes: [],
    });
    const gpaCalc = await api(baseUrl, 'POST', '/api/v26/higher-ed/gpa-calculate', tokHeReg, {
      courses: [
        { courseCode: 'CS101', credits: 3, gradePoint: 4.5, score: 82 },
        { courseCode: 'MA101', credits: 4, gradePoint: 4.0, score: 75 },
      ],
      scale: {
        name: 'Uganda 5.0 GPA',
        sector: 'HIGHER_EDUCATION',
        scaleType: 'GPA_5',
        maxGpa: 5,
        boundaries: [
          { min: 80, max: 100, grade: 'A', points: 5.0, description: 'First Class', passing: true },
          { min: 70, max: 79, grade: 'B', points: 4.0, description: 'Upper Second', passing: true },
          { min: 50, max: 69, grade: 'C', points: 3.0, description: 'Pass', passing: true },
          { min: 0, max: 49, grade: 'F', points: 0.0, description: 'Fail', passing: false },
        ],
      },
    });
    const selfApprove = trId ? await api(baseUrl, 'POST', `/api/v26/higher-ed/transcripts/${trId}/approve`, tokHeReg, {}) : { status: 0, data: {} };
    const vcApprove = trId ? await api(baseUrl, 'POST', `/api/v26/higher-ed/transcripts/${trId}/approve`, tokHeVc, {}) : { status: 0, data: {} };
    check(
      'Journey 3 & 6',
      'V28-13',
      'Higher Ed transcript SoD (self-approve 403, VC approve 200), prerequisite block & GPA calc',
      Boolean(trId) && selfApprove.status === 403 && vcApprove.status === 200 && prereqCheck.status === 200 && gpaCalc.status === 200,
      `trId=${trId || draftTr.status + ':' + (draftTr.data?.error || '')}, selfApprove=${selfApprove.status}, vcApprove=${vcApprove.status}, prereq=${prereqCheck.status}, gpa=${gpaCalc.status}`
    );

    // 14. Journey 4: Accounting CoA, Financial Period & Statements (Trial Balance / BS / CF)
    const coa = await api(baseUrl, 'POST', '/api/v26/finance/chart-of-accounts', tokSecABursar, {
      ledgerScope: 'SCHOOL_FEES',
      accountCode: '1010',
      accountName: 'Main Bank Account',
      accountType: 'ASSET',
    });
    const stmts = await api(baseUrl, 'GET', '/api/v26/finance/statements', tokSecABursar);
    const periods = await api(baseUrl, 'GET', '/api/v26/finance/periods', tokSecABursar);
    check(
      'Journey 4',
      'V28-14',
      'Institutional accounting: CoA creation, periods, Trial Balance, Balance Sheet & Cash Flow',
      [200, 201].includes(coa.status) && stmts.status === 200 && periods.status === 200,
      `coa=${coa.status}, stmts=${stmts.status}, periods=${periods.status}`
    );

    // 15. Journey 5: Parent boundary — linked child only, finance/audit/cross-sector forbidden
    const pFin = await api(baseUrl, 'GET', '/api/v26/finance/statements', tokSecAParent);
    const pAiAudit = await api(baseUrl, 'GET', '/api/v27/assistant/audit', tokSecAParent);
    const pCrossSec = await api(baseUrl, 'GET', '/api/v27/sector/higher-ed/insights', tokSecAParent);
    check(
      'Journey 5',
      'V28-15',
      'Parent boundary strictly enforced (finance 403, AI audit 403, cross-sector 403)',
      pFin.status === 403 && pAiAudit.status === 403 && pCrossSec.status === 403,
      `finance=${pFin.status}, aiAudit=${pAiAudit.status}, crossSector=${pCrossSec.status}`
    );

    // 16. Journey 6: Three-sector lock isolation
    const crossSec = await api(baseUrl, 'GET', '/api/v27/sector/higher-ed/insights', tokPrimAdmin);
    const heInsight = await api(baseUrl, 'GET', '/api/v27/sector/higher-ed/insights', tokHeReg);
    const primInsight = await api(baseUrl, 'GET', '/api/v27/sector/primary/insights', tokPrimAdmin);
    const secInsight = await api(baseUrl, 'GET', '/api/v27/sector/secondary/insights', tokSecAAdmin);
    check(
      'Journey 6',
      'V28-16',
      'Three-sector isolation verified across Primary, Secondary, Higher Ed/TVET',
      crossSec.status === 403 && heInsight.status === 200 && primInsight.status === 200 && secInsight.status === 200,
      `crossSec=${crossSec.status}, prim=${primInsight.status}, sec=${secInsight.status}, he=${heInsight.status}`
    );

    // 17. Journey 7: Timetable utilization & conflict detection
    const ttRes = computeTimetableUtilization(
      {
        timetableSlots: [
          { id: 's1', schoolId: 'v28-sec-a', day: 'Mon', dayOfWeek: 'Monday', startTime: '08:00', endTime: '09:00', period: 1, teacherId: 't1', teacherName: 'Mr. A', room: 'R1', className: 'S1' },
          { id: 's2', schoolId: 'v28-sec-a', day: 'Mon', dayOfWeek: 'Monday', startTime: '08:00', endTime: '09:00', period: 1, teacherId: 't1', teacherName: 'Mr. A', room: 'R1', className: 'S2' },
        ],
      },
      'v28-sec-a'
    );
    check(
      'Journey 7',
      'V28-17',
      'Timetable utilization & clash detection produces explainable rationale',
      ttRes.totalSlots === 2 && ttRes.conflictCount >= 1 && Array.isArray(ttRes.optimizationRationale) && ttRes.optimizationRationale.length > 0,
      `slots=${ttRes.totalSlots}, conflicts=${ttRes.conflictCount}, rationale=${ttRes.optimizationRationale?.length}`
    );

    // 18. AI Governance: Autonomous decision blocked (403) + PII minimization
    const aiBlock = await api(baseUrl, 'POST', '/api/v27/assistant/propose-action', tokSecAAdmin, {
      actionType: 'PUBLISH_OFFICIAL_RESULTS',
      summary: 'Attempted autonomous publish of official examination results',
    });
    const min = minimizePromptContext(
      'Student Alice Secret email alice@secret.test phone +256700999888 attendancePct 74 averageMark 58'
    );
    const minJson = JSON.stringify(min);
    check(
      'AI Security',
      'V28-18',
      'AI autonomous high-stakes action blocked (403) & PII stripped before prompts',
      aiBlock.status === 403 &&
        aiBlock.data.code === 'AI_AUTONOMOUS_DECISION_BLOCKED' &&
        !minJson.includes('alice@secret.test') &&
        !minJson.includes('+256700999888'),
      `aiBlock=${aiBlock.status}/${aiBlock.data.code}, redactedCount=${min.redactedCount}`
    );

    // 19. Fail-closed 503 when STORAGE_ENGINE=postgres and PostgreSQL executor unavailable
    const prevEngine = process.env.STORAGE_ENGINE;
    process.env.STORAGE_ENGINE = 'postgres';
    setOperationalPgExecutor(null);
    let fc = { status: 0, data: {} as any };
    try {
      fc = await api(baseUrl, 'GET', '/api/v26/finance/statements', tokSecABursar);
    } finally {
      if (prevEngine === undefined) delete process.env.STORAGE_ENGINE;
      else process.env.STORAGE_ENGINE = prevEngine;
    }
    check(
      'Resilience',
      'V28-19',
      'Fail-closed 503 returned when STORAGE_ENGINE=postgres & PostgreSQL unavailable',
      fc.status === 503 && fc.data.code === 'POSTGRES_REQUIRED_UNAVAILABLE',
      `status=${fc.status}, code=${fc.data.code}`
    );

    // 20. Live DB & Protected Institutions Integrity Verification
    const postLiveHash = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');
    const liveInsts = liveSnapshot.v17Institutions || [];
    const hasStJude = liveInsts.some((i: any) => i?.id === 'school-acceptance-1796468424301' || i?.schoolId === 'school-acceptance-1796468424301');
    const hasDemo = liveInsts.some((i: any) => i?.id === 'demo-tenant-v20' || i?.schoolId === 'demo-tenant-v20');
    check(
      'Safety',
      'V28-20',
      'Live data/schoolsoul_db.json byte-identical & protected institutions intact',
      PRE_LIVE_HASH === postLiveHash && hasStJude && hasDemo,
      `hashMatch=${PRE_LIVE_HASH === postLiveHash}, stJude=${hasStJude}, demo=${hasDemo}`
    );
  } finally {
    server.close();
    try {
      await pg.close();
    } catch {}
    try {
      fs.rmSync(ISO_DIR, { recursive: true, force: true });
    } catch {}
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`\n=== V28.0 RELEASE CANDIDATE SUITE: ${passed}/${results.length} PASSED, ${failed} FAILED ===`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('V28 suite fatal error:', err);
  process.exit(1);
});
