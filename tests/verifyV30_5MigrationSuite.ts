/**
 * SchoolSoul OS — V30.5 PostgreSQL Operational Migration & Gate Closure Suite
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import express from 'express';
import { createRequire } from 'module';

const reqCjs = createRequire(import.meta.url);
const LIVE_DB_FILE = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
const PRE_LIVE_HASH = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');

const ISO_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolsoul-v305-suite-'));
fs.copyFileSync(LIVE_DB_FILE, path.join(ISO_DIR, 'schoolsoul_db.json'));
process.env.SCHOOLSOUL_DATA_DIR = ISO_DIR;

function wrapPg(pg: any) {
  return {
    async query<T = any>(sql: string, params?: any[]) {
      if (!params || params.length === 0) {
        if (sql.includes(';')) {
          const results = await pg.exec(sql);
          const last = results[results.length - 1];
          return { rows: (last?.rows || []) as T[], rowCount: last?.affectedRows ?? null };
        }
        const res = await pg.query(sql);
        return { rows: res.rows as T[], rowCount: res.affectedRows ?? res.rows.length };
      }
      const res = await pg.query(sql, params);
      return { rows: res.rows as T[], rowCount: res.affectedRows ?? res.rows.length };
    },
  };
}

async function run() {
  const {
    evaluatePostgresOperationalState,
    executeWithQueryTimeout,
    V305_EXPECTED_TABLES,
    V305_EXPECTED_FORCE_RLS,
    V305_RELATIONAL_VERSION,
  } = await import('../server/db/relational/postgresState');
  const {
    initializeV305RelationalSchema,
    resolveEffectiveSchemaVersion,
  } = await import('../server/db/relational/v305SchemaAndMigration');
  const { initializeV27RelationalSchema, setOperationalPgExecutor } = await import('../server/db/relational/operationalAdapter');
  const {
    v305QrRepo,
    v305CommunityRepo,
    v305MarketRepo,
    v305ProviderTxRepo,
  } = await import('../server/db/relational/v305Repositories');
  const {
    getS3OffsiteConfig,
    uploadEncryptedBackupToS3,
    buildSigV4Headers,
  } = await import('../server/services/s3BackupAdapter');
  const { readServerDB, writeServerDB } = await import('../server/db/store');
  const { authenticateJWT, generateJWT } = await import('../server/middleware/authMiddleware');
  const { default: v305Router } = await import('../server/routes/v305Operations');
  const { staffRouter } = await import('../server/routes/staff');

  let passed = 0;
  let failed = 0;
  const check = (id: string, name: string, ok: boolean, details: string) => {
    if (ok) passed++;
    else failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'} [${id}] ${name} — ${details}`);
  };

  const { PGlite } = reqCjs('/tmp/v22-pgtest/node_modules/@electric-sql/pglite');

  // V305-01: 5-state PostgreSQL operational classifier + query timeout
  const sNotCfg = await evaluatePostgresOperationalState(null);
  const pg1 = new PGlite();
  let sPending: any;
  let sReady: any;
  let sMismatch: any;
  let timeoutCaught = false;
  try {
    const exec1 = wrapPg(pg1);
    await initializeV27RelationalSchema(exec1);
    sPending = await evaluatePostgresOperationalState(exec1);
    await initializeV305RelationalSchema(exec1);
    // Re-run to verify idempotency
    await initializeV305RelationalSchema(exec1);
    sReady = await evaluatePostgresOperationalState(exec1);
    // Force mismatch check on failing table query in a simulated wrapper
    sMismatch = await evaluatePostgresOperationalState({
      async query<T = any>(sql: string) {
        if (sql.includes('SELECT 1')) return { rows: [{ ok: 1 }] as unknown as T[], rowCount: 1 };
        if (sql.includes('information_schema.tables')) return { rows: [{ count: '10' }] as unknown as T[], rowCount: 1 };
        if (sql.includes('pg_class')) return { rows: [{ count: '5' }] as unknown as T[], rowCount: 1 };
        if (sql.includes('ss_schema_migrations')) return { rows: [{ version: V305_RELATIONAL_VERSION }] as unknown as T[], rowCount: 1 };
        return { rows: [{ count: '0' }] as unknown as T[], rowCount: 1 };
      },
    });
    try {
      await executeWithQueryTimeout(
        {
          query: () => new Promise(() => {}) as any,
        },
        'SELECT 1',
        [],
        500
      );
    } catch (e: any) {
      timeoutCaught = e.code === 'PG_QUERY_TIMEOUT';
    }
    check(
      'V305-01',
      '5-state PostgreSQL classifier detects NOT_CONFIGURED, MIGRATIONS_PENDING, DATABASE_READY, SCHEMA_MISMATCH & enforces query timeout',
      sNotCfg.state === 'DATABASE_NOT_CONFIGURED' &&
        sPending.state === 'MIGRATIONS_PENDING' &&
        sReady.state === 'DATABASE_READY' &&
        sReady.actualTables === V305_EXPECTED_TABLES &&
        sReady.actualForceRlsTables === V305_EXPECTED_FORCE_RLS &&
        sMismatch.state === 'SCHEMA_MISMATCH' &&
        timeoutCaught,
      `notCfg=${sNotCfg.state}, pend=${sPending.state}, ready=${sReady.state}(${sReady.actualTables}/${sReady.actualForceRlsTables}), mismatch=${sMismatch.state}, timeout=${timeoutCaught}`
    );

    // V305-02 & V305-03: V30.5 repositories, idempotency & cross-tenant isolation in isolated PGlite
    await exec1.query(`INSERT INTO ss_institutions (id, name, operating_sector) VALUES ('sch-a', 'School A', 'PRIMARY'), ('sch-b', 'School B', 'SECONDARY') ON CONFLICT (id) DO NOTHING`);
    const qrA = await v305QrRepo.createInvitation(exec1, {
      id: 'qr-a1',
      schoolId: 'sch-a',
      sector: 'PRIMARY',
      tokenHash: 'hash-a1',
      allowedRoles: ['Student', 'Parent'],
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
    });
    const qrCross = await v305QrRepo.findActiveByTokenHash(exec1, 'sch-b', 'hash-a1');
    const qrRevoked = await v305QrRepo.revokeInvitation(exec1, 'sch-a', 'qr-a1');
    const qrAfterRevoke = await v305QrRepo.findActiveByTokenHash(exec1, 'sch-a', 'hash-a1');

    const grpA = await v305CommunityRepo.createGroup(exec1, {
      id: 'grp-a1',
      schoolId: 'sch-a',
      sector: 'PRIMARY',
      name: 'P.5 Parents',
    });
    const msg1 = await v305CommunityRepo.postMessageIdempotent(exec1, {
      id: 'msg-1',
      schoolId: 'sch-a',
      groupId: 'grp-a1',
      clientMessageId: 'cli-1',
      senderId: 'u-1',
      senderRole: 'Teacher',
      body: 'Hello parents',
    });
    const msgDup = await v305CommunityRepo.postMessageIdempotent(exec1, {
      id: 'msg-2',
      schoolId: 'sch-a',
      groupId: 'grp-a1',
      clientMessageId: 'cli-1',
      senderId: 'u-1',
      senderRole: 'Teacher',
      body: 'Hello parents',
    });
    const grpsB = await v305CommunityRepo.listGroups(exec1, 'sch-b');

    await v305MarketRepo.createCoupon(exec1, {
      id: 'cpn-1',
      schoolId: 'sch-b',
      sector: 'SECONDARY',
      code: 'BACK10',
      discountPercent: 10,
    });
    await v305MarketRepo.createOrder(exec1, {
      id: 'ord-1',
      schoolId: 'sch-b',
      sector: 'SECONDARY',
      orderNumber: 'ORD-V305-1',
      buyerUserId: 'u-b1',
      subtotalUgx: 20000,
      discountUgx: 2000,
      platformFeeUgx: 500,
      totalUgx: 18500,
      couponCode: 'BACK10',
    });
    const ordA = await v305MarketRepo.listOrders(exec1, 'sch-a');
    const ordB = await v305MarketRepo.listOrders(exec1, 'sch-b');
    const tx1 = await v305ProviderTxRepo.recordIfAbsent(exec1, {
      id: 'ptx-1',
      schoolId: 'sch-b',
      provider: 'PESAPAL',
      externalRef: 'EXT-305-1',
      amount: 150000,
      currency: 'UGX',
      status: 'PENDING',
    });
    const txDup = await v305ProviderTxRepo.recordIfAbsent(exec1, {
      id: 'ptx-2',
      schoolId: 'sch-b',
      provider: 'PESAPAL',
      externalRef: 'EXT-305-1',
      amount: 150000,
      currency: 'UGX',
      status: 'PENDING',
    });

    check(
      'V305-02',
      'V30.5 QR, Community, Market & ProviderTx repos enforce tenant isolation, revocation & idempotency in PGlite',
      Boolean(qrA) &&
        qrCross === null &&
        qrRevoked?.revoked === true &&
        qrAfterRevoke === null &&
        Boolean(grpA) &&
        msg1.inserted === true &&
        msgDup.inserted === false &&
        grpsB.length === 0 &&
        ordA.length === 0 &&
        ordB.length === 1 &&
        tx1.inserted === true &&
        txDup.inserted === false,
      `qrCross=${qrCross}, msgDup=${msgDup.inserted}, grpsB=${grpsB.length}, ordA/B=${ordA.length}/${ordB.length}, txDup=${txDup.inserted}`
    );

    // V305-03: GET /api/staff dual-mode reads from PostgreSQL executor when active
    await exec1.query(`INSERT INTO ss_staff (id, school_id, full_name, staff_number, department, status) VALUES ('stf-pg-1', 'sch-a', 'PG Teacher One', 'STF-9001', 'Science', 'ACTIVE') ON CONFLICT (id) DO NOTHING`);
    const db: any = readServerDB();
    db.v17Institutions.push({ id: 'sch-a', name: 'School A', operatingSector: 'PRIMARY', sectorLocked: true, status: 'ACTIVE' });
    db.users.push(
      { id: 'u305-adm', username: 'u305_adm', fullName: 'V305 Admin', role: 'Administrator', schoolId: 'sch-a', status: 'Active' },
      { id: 'u305-stu', username: 'u305_stu', fullName: 'V305 Student', role: 'Student', schoolId: 'sch-a', status: 'Active' }
    );
    writeServerDB(db);

    const app = express();
    app.use(express.json());
    app.use(authenticateJWT);
    app.use('/api/v305', v305Router);
    app.use('/api/staff', staffRouter);
    const server: http.Server = app.listen(0, '127.0.0.1');
    await new Promise<void>((r) => server.once('listening', r));
    const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

    try {
      const tokAdm = generateJWT({ id: 'u305-adm', username: 'u305_adm', fullName: 'V305 Admin', role: 'Administrator', schoolId: 'sch-a' });
      const tokStu = generateJWT({ id: 'u305-stu', username: 'u305_stu', fullName: 'V305 Student', role: 'Student', schoolId: 'sch-a' });

      setOperationalPgExecutor(exec1, 'PGLITE_V305_TEST');
      const stfRes = await fetch(`${baseUrl}/api/staff`, { headers: { Authorization: `Bearer ${tokAdm}` } });
      const stfJson = await stfRes.json();
      setOperationalPgExecutor(null);

      check(
        'V305-03',
        'GET /api/staff dual-mode route serves rows directly from PostgreSQL repository when PG executor active',
        stfRes.status === 200 && stfJson.storage === 'POSTGRES_RELATIONAL' && (stfJson.staff || []).some((s: any) => s.id === 'stf-pg-1'),
        `status=${stfRes.status}, storage=${stfJson.storage}, count=${(stfJson.staff || []).length}`
      );

      // V305-06: /api/v305 auth, RBAC, 19 gates & honest verdict
      const rUnauth = await fetch(`${baseUrl}/api/v305/readiness`);
      const rStu = await fetch(`${baseUrl}/api/v305/readiness`, { headers: { Authorization: `Bearer ${tokStu}` } });
      const rAdm = await fetch(`${baseUrl}/api/v305/readiness`, { headers: { Authorization: `Bearer ${tokAdm}` } });
      const rAdmJson = await rAdm.json();
      check(
        'V305-06',
        '/api/v305 enforces auth (401), blocks students (403) & reports 19 honest gates (INTERNAL TESTING READY)',
        rUnauth.status === 401 && rStu.status === 403 && rAdm.status === 200 && rAdmJson.gates?.length === 19 && rAdmJson.verdict === 'INTERNAL TESTING READY',
        `unauth=${rUnauth.status}, stu=${rStu.status}, adm=${rAdm.status}, gates=${rAdmJson.gates?.length}, verdict=${rAdmJson.verdict}`
      );
    } finally {
      setOperationalPgExecutor(null);
      server.close();
    }
  } finally {
    await pg1.close();
  }

  // V305-04: Honest explanation of schemaVersion: 2026.9.0
  const liveRaw = JSON.parse(fs.readFileSync(LIVE_DB_FILE, 'utf8'));
  const schemaInfo = resolveEffectiveSchemaVersion(liveRaw);
  check(
    'V305-04',
    'Forward-only schema resolver explains legacy 2026.9.0 marker & detects full additive chain through 2026.29.0',
    schemaInfo.legacyCompatibilityMarker === '2026.9.0' &&
      schemaInfo.effectiveReleaseSchemaVersion === '2026.29.0' &&
      schemaInfo.additiveVersionChainCount >= 16,
    `legacy=${schemaInfo.legacyCompatibilityMarker}, effective=${schemaInfo.effectiveReleaseSchemaVersion}, chainCount=${schemaInfo.additiveVersionChainCount}`
  );

  // V305-05: S3 off-site adapter honesty, plaintext rejection, SSRF block & SigV4 header generation
  const s3Un = getS3OffsiteConfig({});
  const upUn = await uploadEncryptedBackupToS3(
    {
      format: 'SCHOOLSOUL_ENC_BACKUP_V1',
      algorithm: 'aes-256-gcm',
      kdf: 'scrypt',
      backupId: 'B1',
      createdAt: new Date().toISOString(),
      plaintextSha256: 'abc',
      keyCount: 1,
      saltHex: '00',
      ivHex: '00',
      authTagHex: '00',
      ciphertextBase64: 'AA==',
    },
    {}
  );
  const upPlain = await uploadEncryptedBackupToS3({ format: 'RAW' } as any, {});
  const upSsrf = await uploadEncryptedBackupToS3(
    {
      format: 'SCHOOLSOUL_ENC_BACKUP_V1',
      algorithm: 'aes-256-gcm',
      kdf: 'scrypt',
      backupId: 'B2',
      createdAt: new Date().toISOString(),
      plaintextSha256: 'abc',
      keyCount: 1,
      saltHex: '00',
      ivHex: '00',
      authTagHex: '00',
      ciphertextBase64: 'AA==',
    },
    {
      BACKUP_S3_BUCKET: 'test-bkt',
      BACKUP_S3_ENDPOINT: 'https://169.254.169.254',
      BACKUP_S3_ACCESS_KEY_ID: 'AKIAEXAMPLE',
      BACKUP_S3_SECRET_ACCESS_KEY: 'SECRETEXAMPLE',
      BACKUP_ENCRYPTION_KEY: crypto.randomBytes(24).toString('hex'),
    }
  );
  const sigHeaders = buildSigV4Headers({
    method: 'PUT',
    url: new URL('https://s3.example.com/bkt/obj'),
    region: 'eu-west-2',
    accessKeyId: 'AKIAEXAMPLE',
    secretAccessKey: 'SECRETEXAMPLE',
    bodyBuffer: Buffer.from('{}'),
  });
  check(
    'V305-05',
    'S3 off-site adapter reports UNCONFIGURED honestly, rejects plaintext, blocks SSRF & signs SigV4 headers',
    s3Un.status === 'UNCONFIGURED' &&
      upUn.status === 'UNCONFIGURED' &&
      upPlain.status === 'FAILED' &&
      upSsrf.status === 'REJECTED_INVALID_ENDPOINT' &&
      sigHeaders.Authorization.startsWith('AWS4-HMAC-SHA256 '),
    `cfg=${s3Un.status}, up=${upUn.status}, plain=${upPlain.status}, ssrf=${upSsrf.status}, sigV4=true`
  );

  // V305-07: Live DB byte-identical preservation check
  const postHash = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');
  check('V305-07', 'Live data/schoolsoul_db.json remained byte-identical during V30.5 suite', postHash === PRE_LIVE_HASH, `hashMatch=${postHash === PRE_LIVE_HASH}`);

  fs.rmSync(ISO_DIR, { recursive: true, force: true });
  console.log(`=== V30.5 MIGRATION & GATE CLOSURE SUITE: ${passed}/${passed + failed} PASSED, ${failed} FAILED ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
