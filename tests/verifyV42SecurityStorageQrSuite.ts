import assert from 'assert';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import {
  computeFileSha256,
  createIsolatedTestEnv,
  LIVE_DB_FILE,
  LIVE_OBJECTS_DIR,
} from '../server/tests/helpers/isolatedTestEnv';

interface CheckResult {
  id: string;
  name: string;
  pass: boolean;
  detail: string;
}

const EXPECTED_BASELINE_SHA256 = '0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64';

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
]);

const VALID_PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 'utf8');

async function startTempServer(app: express.Express): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function run() {
  const results: CheckResult[] = [];
  const record = (id: string, name: string, pass: boolean, detail: string) => {
    results.push({ id, name, pass, detail });
    console.log(`${pass ? 'PASS' : 'FAIL'} [${id}] ${name} — ${detail}`);
  };

  // Pre-flight baseline verification
  const preHash = computeFileSha256(LIVE_DB_FILE);
  assert.strictEqual(preHash, EXPECTED_BASELINE_SHA256, `Unexpected pre-run live DB hash: ${preHash}`);

  const isolated = createIsolatedTestEnv({ prefix: 'schoolsoul-v42-suite-', copyLiveDb: true });
  let appServer: http.Server | null = null;
  let mockS3Server: http.Server | null = null;
  let mockAvServer: http.Server | null = null;

  try {
    const storeMod = await import('../server/db/store');
    const authMod = await import('../server/middleware/authMiddleware');
    const objMod = await import('../server/services/objectStorageService');
    const avMod = await import('../server/services/malwareScannerService');
    const qrMod = await import('../server/routes/qr');
    const storageRouterMod = await import('../server/routes/storageV22');
    const marketMod = await import('../server/routes/market');

    // ------------------------------------------------------------------
    // 1. Test Isolation Guard (must throw instead of writing to live data)
    // ------------------------------------------------------------------
    try {
      const savedDataDir = process.env.SCHOOLSOUL_DATA_DIR;
      const savedObjectsDir = process.env.SCHOOLSOUL_OBJECTS_DIR;
      delete process.env.SCHOOLSOUL_DATA_DIR;
      delete process.env.SCHOOLSOUL_OBJECTS_DIR;

      let dbBlocked = false;
      try {
        storeMod.assertTestWriteIsolation(LIVE_DB_FILE);
      } catch (e: any) {
        dbBlocked = String(e.message).includes('TEST_ISOLATION_GUARD');
      }

      let objBlocked = false;
      try {
        await objMod.storeObject({
          schoolId: 'school-guard-test',
          category: 'student-photo',
          fileName: 'guard.png',
          mimeType: 'image/png',
          buffer: VALID_PNG,
          uploadedByUserId: 'tester',
        });
      } catch (e: any) {
        objBlocked = String(e.message).includes('TEST_ISOLATION_GUARD');
      }

      process.env.SCHOOLSOUL_DATA_DIR = savedDataDir;
      process.env.SCHOOLSOUL_OBJECTS_DIR = savedObjectsDir;

      record(
        'V42-ISO-01',
        'Architectural SCHOOLSOUL_TEST_MODE write guard blocks live DB and object writes',
        dbBlocked && objBlocked,
        `dbBlocked=${dbBlocked}, objBlocked=${objBlocked}`
      );
    } catch (e: any) {
      record('V42-ISO-01', 'Architectural test isolation guard', false, e.message);
    }

    // ------------------------------------------------------------------
    // 2. QR Signing Secret Hardening (fail-closed prod, persisted dev, rotation)
    // ------------------------------------------------------------------
    try {
      const savedNodeEnv = process.env.NODE_ENV;
      const savedQr = process.env.QR_SIGNING_SECRET;
      const savedPrev = process.env.QR_SIGNING_SECRET_PREVIOUS;

      // 2a: Production without secret fails closed
      process.env.NODE_ENV = 'production';
      delete process.env.QR_SIGNING_SECRET;
      let prodMissingThrows = false;
      try {
        qrMod.getQrSigningSecret();
      } catch {
        prodMissingThrows = true;
      }

      // 2b: Production with short secret fails closed
      process.env.QR_SIGNING_SECRET = 'too-short';
      let prodShortThrows = false;
      try {
        qrMod.getQrSigningSecret();
      } catch {
        prodShortThrows = true;
      }

      // 2c: Non-production persists stably across cache reset
      process.env.NODE_ENV = 'development';
      delete process.env.QR_SIGNING_SECRET;
      delete process.env.QR_SIGNING_SECRET_PREVIOUS;
      qrMod.resetQrSecretCacheForTests();
      const s1 = qrMod.getQrSigningSecret();
      qrMod.resetQrSecretCacheForTests();
      const s2 = qrMod.getQrSigningSecret();
      const secretsFile = path.join(isolated.dataDir, '.runtime_secrets.json');
      const modeOctal = (fs.statSync(secretsFile).mode & 0o777).toString(8);

      // 2d: Rotation with QR_SIGNING_SECRET_PREVIOUS + constant-time verify
      const oldSecret = crypto.randomBytes(32).toString('hex');
      const newSecret = crypto.randomBytes(32).toString('hex');
      const ts = new Date().toISOString();
      process.env.QR_SIGNING_SECRET = oldSecret;
      delete process.env.QR_SIGNING_SECRET_PREVIOUS;
      const oldSig = qrMod.signSchoolPayload('school-rot-1', ts);

      process.env.QR_SIGNING_SECRET = newSecret;
      process.env.QR_SIGNING_SECRET_PREVIOUS = oldSecret;
      const newSig = qrMod.signSchoolPayload('school-rot-1', ts);

      const vOld = qrMod.verifySchoolPayload('school-rot-1', ts, oldSig);
      const vNew = qrMod.verifySchoolPayload('school-rot-1', ts, newSig);
      const vBad = qrMod.verifySchoolPayload('school-rot-1', ts, 'DEADBEEF12345678');

      // Restore env
      if (savedNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = savedNodeEnv;
      if (savedQr === undefined) delete process.env.QR_SIGNING_SECRET;
      else process.env.QR_SIGNING_SECRET = savedQr;
      if (savedPrev === undefined) delete process.env.QR_SIGNING_SECRET_PREVIOUS;
      else process.env.QR_SIGNING_SECRET_PREVIOUS = savedPrev;

      const ok =
        prodMissingThrows &&
        prodShortThrows &&
        s1.length === 64 &&
        s1 === s2 &&
        modeOctal === '600' &&
        vOld.valid && vOld.matchedKey === 'PREVIOUS' &&
        vNew.valid && vNew.matchedKey === 'CURRENT' &&
        !vBad.valid && vBad.matchedKey === null;

      record(
        'V42-QR-01',
        'QR secret fail-closed in prod, 0600 dev persistence, and PREVIOUS-key rotation',
        ok,
        `prodMissing=${prodMissingThrows}, prodShort=${prodShortThrows}, persisted=${s1 === s2}, mode=0${modeOctal}, rotPrev=${vOld.matchedKey}, rotCurr=${vNew.matchedKey}, badRejected=${!vBad.valid}`
      );
    } catch (e: any) {
      record('V42-QR-01', 'QR secret hardening', false, e.message);
    }

    // ------------------------------------------------------------------
    // 3. CSP & Externalized Script Hardening
    // ------------------------------------------------------------------
    try {
      const csp = authMod.SCHOOLSOUL_CSP_POLICY;
      const scriptSrcMatch = csp.match(/script-src\s+([^;]+)/i);
      const scriptSrc = scriptSrcMatch ? scriptSrcMatch[1].trim() : '';
      const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
      const wsGuardExists = fs.existsSync(path.resolve(process.cwd(), 'public', 'ws-guard.js'));
      const inlineScriptTags = (indexHtml.match(/<script(?![^>]*\bsrc=)[^>]*>/gi) || []).length;

      const ok =
        scriptSrc === "'self'" &&
        !scriptSrc.includes('unsafe-inline') &&
        indexHtml.includes('src="/ws-guard.js"') &&
        inlineScriptTags === 0 &&
        wsGuardExists;

      record(
        'V42-CSP-01',
        'Strict script-src CSP without unsafe-inline and externalized ws-guard.js',
        ok,
        `scriptSrc="${scriptSrc}", inlineScripts=${inlineScriptTags}, wsGuardExists=${wsGuardExists}`
      );
    } catch (e: any) {
      record('V42-CSP-01', 'CSP hardening', false, e.message);
    }

    // ------------------------------------------------------------------
    // 4. Malware Scanner Adapter (honest UNCONFIGURED + EICAR + mock HTTP AV)
    // ------------------------------------------------------------------
    try {
      delete process.env.MALWARE_SCAN_HOST;
      delete process.env.MALWARE_SCAN_WEBHOOK_URL;
      delete process.env.MALWARE_SCAN_REQUIRED;

      const uncfgStatus = avMod.getMalwareScannerStatus();
      const uncfgScan = await avMod.scanBufferForMalware({
        buffer: VALID_PNG,
        fileName: 'clean.png',
        mimeType: 'image/png',
      });
      const eicarBuf = Buffer.from(`%PDF-1.4\n${avMod.EICAR_TEST_SIGNATURE}\n%%EOF`, 'utf8');
      const eicarScan = await avMod.scanBufferForMalware({
        buffer: eicarBuf,
        fileName: 'eicar.pdf',
        mimeType: 'application/pdf',
      });

      // Mock HTTP malware scanner
      let avMode: 'CLEAN' | 'INFECTED' | 'DOWN' = 'CLEAN';
      mockAvServer = http.createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          if (avMode === 'DOWN') {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'scanner unavailable' }));
          } else if (avMode === 'INFECTED') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ clean: false, infected: true, signature: 'MOCK:TROJAN' }));
          } else {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ clean: true, infected: false }));
          }
        });
      });
      const mockAv = await startTempServer(mockAvServer as any);
      process.env.MALWARE_SCAN_WEBHOOK_URL = `${mockAv.baseUrl}/scan`;

      const cleanAvRes = await avMod.scanBufferForMalware({ buffer: VALID_PNG, fileName: 'a.png', mimeType: 'image/png' });
      avMode = 'INFECTED';
      const infAvRes = await avMod.scanBufferForMalware({ buffer: VALID_PNG, fileName: 'b.png', mimeType: 'image/png' });
      avMode = 'DOWN';
      const failAvRes = await avMod.scanBufferForMalware({ buffer: VALID_PNG, fileName: 'c.png', mimeType: 'image/png' });

      process.env.MALWARE_SCAN_REQUIRED = 'true';
      const blockedOnRequired =
        avMod.shouldBlockDownloadForScanStatus('QUARANTINED_UNSCANNED') &&
        avMod.shouldBlockDownloadForScanStatus('SCAN_FAILED') &&
        avMod.shouldBlockDownloadForScanStatus('INFECTED') &&
        !avMod.shouldBlockDownloadForScanStatus('CLEAN');

      delete process.env.MALWARE_SCAN_WEBHOOK_URL;
      delete process.env.MALWARE_SCAN_REQUIRED;

      const ok =
        uncfgStatus.configured === false &&
        uncfgStatus.engine === 'UNCONFIGURED' &&
        uncfgScan.status === 'QUARANTINED_UNSCANNED' &&
        eicarScan.status === 'INFECTED' &&
        eicarScan.signature === 'HEURISTIC:EICAR-TEST-FILE' &&
        cleanAvRes.status === 'CLEAN' &&
        infAvRes.status === 'INFECTED' &&
        failAvRes.status === 'SCAN_FAILED' &&
        blockedOnRequired;

      record(
        'V42-AV-01',
        'Malware scanner adapter honest UNCONFIGURED, EICAR block, HTTP AV clean/infected/down & quarantine',
        ok,
        `uncfg=${uncfgScan.status}, eicar=${eicarScan.status}, httpClean=${cleanAvRes.status}, httpInf=${infAvRes.status}, httpDown=${failAvRes.status}, quarantinePolicy=${blockedOnRequired}`
      );
    } catch (e: any) {
      record('V42-AV-01', 'Malware scanner adapter', false, e.message);
    }

    // ------------------------------------------------------------------
    // 5. Object Storage Local Disk + Mock S3 SigV4 Round-Trip & Error Handling
    // ------------------------------------------------------------------
    try {
      const s3Store = new Map<string, { body: Buffer; contentType: string; authHeader: string }>();
      let s3Force503 = false;
      mockS3Server = http.createServer((req, res) => {
        if (s3Force503) {
          res.writeHead(503);
          res.end('Service Unavailable');
          return;
        }
        const key = String(req.url || '/');
        if (req.method === 'PUT') {
          const chunks: Buffer[] = [];
          req.on('data', (c) => chunks.push(c));
          req.on('end', () => {
            const auth = String(req.headers.authorization || '');
            s3Store.set(key, {
              body: Buffer.concat(chunks),
              contentType: String(req.headers['content-type'] || 'application/octet-stream'),
              authHeader: auth,
            });
            res.writeHead(200);
            res.end();
          });
        } else if (req.method === 'GET') {
          const entry = s3Store.get(key);
          if (!entry) {
            res.writeHead(404);
            res.end();
            return;
          }
          res.writeHead(200, { 'Content-Type': entry.contentType });
          res.end(entry.body);
        } else if (req.method === 'DELETE') {
          s3Store.delete(key);
          res.writeHead(204);
          res.end();
        } else {
          res.writeHead(405);
          res.end();
        }
      });
      const mockS3 = await startTempServer(mockS3Server as any);

      process.env.OBJECT_STORAGE_ALLOW_LOOPBACK_TEST = 'true';
      process.env.OBJECT_STORAGE_S3_ENDPOINT = mockS3.baseUrl;
      process.env.OBJECT_STORAGE_S3_BUCKET = 'schoolsoul-test-bucket';
      process.env.OBJECT_STORAGE_S3_REGION = 'eu-west-2';
      process.env.OBJECT_STORAGE_S3_ACCESS_KEY_ID = 'AKIAV42TESTKEY';
      process.env.OBJECT_STORAGE_S3_SECRET_ACCESS_KEY = 'v42-test-secret-access-key-not-real';

      const s3Rec = await objMod.storeObject({
        schoolId: 'school-s3-a',
        category: 'market-media',
        fileName: 'honey.png',
        mimeType: 'image/png',
        buffer: VALID_PNG,
        uploadedByUserId: 'usr-admin-a',
      });
      const storedEntry = [...s3Store.values()][0];
      const fetchedS3 = await objMod.retrieveTenantObject('school-s3-a', s3Rec.id);
      const crossTenantRead = await objMod.retrieveTenantObject('school-s3-b', s3Rec.id);

      // Provider-unavailable 503 handling
      s3Force503 = true;
      let provider503Handled = false;
      try {
        await objMod.storeObject({
          schoolId: 'school-s3-a',
          category: 'report-card',
          fileName: 'down.pdf',
          mimeType: 'application/pdf',
          buffer: VALID_PDF,
          uploadedByUserId: 'usr-admin-a',
        });
      } catch (err: any) {
        provider503Handled = String(err.message).includes('503');
      }

      delete process.env.OBJECT_STORAGE_ALLOW_LOOPBACK_TEST;
      delete process.env.OBJECT_STORAGE_S3_ENDPOINT;
      delete process.env.OBJECT_STORAGE_S3_BUCKET;
      delete process.env.OBJECT_STORAGE_S3_REGION;
      delete process.env.OBJECT_STORAGE_S3_ACCESS_KEY_ID;
      delete process.env.OBJECT_STORAGE_S3_SECRET_ACCESS_KEY;

      const ok =
        s3Rec.backend === 'S3_COMPATIBLE' &&
        storedEntry?.authHeader?.startsWith('AWS4-HMAC-SHA256 ') &&
        storedEntry?.authHeader?.includes('eu-west-2/s3/aws4_request') &&
        fetchedS3 !== null &&
        Buffer.compare(fetchedS3.buffer, VALID_PNG) === 0 &&
        crossTenantRead === null &&
        provider503Handled;

      record(
        'V42-STR-01',
        'S3 SigV4 PUT/GET round-trip, tenant isolation & provider-503 failure handling',
        ok,
        `backend=${s3Rec.backend}, sigV4=${storedEntry?.authHeader?.startsWith('AWS4-HMAC-SHA256 ')}, byteMatch=${fetchedS3 ? Buffer.compare(fetchedS3.buffer, VALID_PNG) === 0 : false}, crossTenantBlocked=${crossTenantRead === null}, fail503=${provider503Handled}`
      );
    } catch (e: any) {
      record('V42-STR-01', 'S3 SigV4 verification', false, e.message);
    }

    // ------------------------------------------------------------------
    // 6. Isolated Express Runtime Checks: Storage API, QR Community, Market
    // ------------------------------------------------------------------
    const app = express();
    app.use(express.json({ limit: '10mb' }));
    app.use(authMod.applySecurityHeaders);
    app.use(authMod.authenticateJWT);
    app.use('/api/v22/storage', storageRouterMod.default);
    app.use('/api/qr', qrMod.qrRouter);
    app.use('/api/market', marketMod.marketRouter);
    const live = await startTempServer(app);
    appServer = live.server;

    // Seed isolated test institutions & users (NEVER touching live DB)
    const db = storeMod.readServerDB();
    db.v17Institutions = Array.isArray(db.v17Institutions) ? db.v17Institutions : [];
    const schoolA = 'v42-iso-school-a';
    const schoolB = 'v42-iso-school-b';
    db.v17Institutions.push(
      { id: schoolA, name: 'V42 Primary Academy', educationSector: 'PRIMARY', sector: 'PRIMARY', sectorLocked: true, countryCode: 'UG', currency: 'UGX' },
      { id: schoolB, name: 'V42 Higher Tech Institute', educationSector: 'HIGHER_EDUCATION', sector: 'HIGHER_EDUCATION', sectorLocked: true, countryCode: 'UG', currency: 'UGX' }
    );
    db.users = Array.isArray(db.users) ? db.users : [];
    db.users.push(
      { id: 'usr-v42-admin-a', username: 'v42admina', role: 'Administrator', schoolId: schoolA, status: 'Active', fullName: 'V42 Admin A' },
      { id: 'usr-v42-admin-b', username: 'v42adminb', role: 'Administrator', schoolId: schoolB, status: 'Active', fullName: 'V42 Admin B' }
    );
    db.marketListings = Array.isArray(db.marketListings) ? db.marketListings : [];
    db.marketListings.push({
      id: 'mkt-v42-item-1',
      schoolId: schoolA,
      title: 'V42 Apiary Honey',
      category: 'Agricultural Produce',
      price: 20000,
      currency: 'UGX',
      inventoryCount: 4,
      studentCreator: 'P6 Agri Club',
      grade: 'P6',
      description: 'Test honey',
      status: 'Active',
      isPublished: true,
      qrCode: 'SCH-V42-HONEY',
      sellerId: 'usr-v42-admin-a',
      orders: [],
    });
    const feeCountBefore = (db.paymentRecords || []).length;
    const subCountBefore = ((db as any).subscriptionPayments || (db as any).platformSubscriptionPayments || []).length;
    storeMod.writeServerDB(db);

    const tokenA = authMod.generateJWT({ id: 'usr-v42-admin-a', username: 'v42admina', role: 'Administrator', schoolId: schoolA, fullName: 'V42 Admin A' });
    const tokenB = authMod.generateJWT({ id: 'usr-v42-admin-b', username: 'v42adminb', role: 'Administrator', schoolId: schoolB, fullName: 'V42 Admin B' });

    // 6a: Object Storage API upload (SVG blocked, EICAR blocked 422, valid PNG 201, cross-tenant 403, retention 409, delete 200)
    try {
      const svgRes = await fetch(`${live.baseUrl}/api/v22/storage/objects/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({
          category: 'student-photo',
          fileName: 'xss.svg',
          mimeType: 'image/svg+xml',
          base64Data: Buffer.from('<svg onload=alert(1)></svg>').toString('base64'),
        }),
      });
      const eicarRes = await fetch(`${live.baseUrl}/api/v22/storage/objects/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({
          category: 'school-document',
          fileName: 'eicar.pdf',
          mimeType: 'application/pdf',
          base64Data: Buffer.from(`%PDF-1.4\n${avMod.EICAR_TEST_SIGNATURE}\n%%EOF`).toString('base64'),
        }),
      });
      const okRes = await fetch(`${live.baseUrl}/api/v22/storage/objects/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({
          category: 'student-photo',
          fileName: 'portrait.png',
          mimeType: 'image/png',
          base64Data: VALID_PNG.toString('base64'),
          retentionDays: 7,
        }),
      });
      const okJson: any = await okRes.json();
      const objId = okJson?.object?.id;

      const dlA = await fetch(`${live.baseUrl}/api/v22/storage/objects/${objId}`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      const dlB = await fetch(`${live.baseUrl}/api/v22/storage/objects/${objId}`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      const delLocked = await fetch(`${live.baseUrl}/api/v22/storage/objects/${objId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenA}` },
      });

      const ok =
        svgRes.status === 400 &&
        eicarRes.status === 422 &&
        okRes.status === 201 &&
        dlA.status === 200 &&
        dlA.headers.get('x-malware-scan-status') === 'QUARANTINED_UNSCANNED' &&
        dlA.headers.get('content-security-policy')?.includes("script-src 'self'") &&
        !dlA.headers.get('content-security-policy')?.includes("script-src 'self' 'unsafe-inline'") &&
        dlB.status === 403 &&
        delLocked.status === 409;

      record(
        'V42-STR-02',
        'Storage API rejects SVG/EICAR, enforces tenant isolation, retention lock & scan headers',
        ok,
        `svg=${svgRes.status}, eicar=${eicarRes.status}, upload=${okRes.status}, dlA=${dlA.status}(${dlA.headers.get('x-malware-scan-status')}), dlB=${dlB.status}, retention=${delLocked.status}`
      );
    } catch (e: any) {
      record('V42-STR-02', 'Storage API security checks', false, e.message);
    }

    // 6b: QR Community lifecycle (generate, validate, blocked root role, consent check, pending join, duplicate 409, revoke)
    try {
      const genRes = await fetch(`${live.baseUrl}/api/qr/generate-invitation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ expiresInMinutes: 15 }),
      });
      const genJson: any = await genRes.json();
      const invToken = genJson?.invitation?.token;

      const valRes = await fetch(`${live.baseUrl}/api/qr/validate-invitation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: invToken }),
      });
      const valJson: any = await valRes.json();

      const rootBlocked = await fetch(`${live.baseUrl}/api/qr/submit-join-request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: invToken, fullName: 'Eve', requestedRole: 'Platform Administrator', consentAccepted: true }),
      });
      const noConsent = await fetch(`${live.baseUrl}/api/qr/submit-join-request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: invToken, fullName: 'Alice Student', memberCategory: 'Student', requestedRole: 'Student', consentAccepted: false }),
      });
      const joinOk = await fetch(`${live.baseUrl}/api/qr/submit-join-request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: invToken,
          fullName: 'Alice Student',
          username: 'alice.v42',
          email: 'alice.v42@example.test',
          memberCategory: 'Student',
          requestedRole: 'Student',
          consentAccepted: true,
        }),
      });
      const joinJson: any = await joinOk.json();
      const dupJoin = await fetch(`${live.baseUrl}/api/qr/submit-join-request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: invToken,
          fullName: 'Alice Student',
          username: 'alice.v42',
          email: 'alice.v42@example.test',
          memberCategory: 'Student',
          requestedRole: 'Student',
          consentAccepted: true,
        }),
      });
      const revokeRes = await fetch(`${live.baseUrl}/api/qr/revoke-invitation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      });
      const valAfterRevoke = await fetch(`${live.baseUrl}/api/qr/validate-invitation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: invToken }),
      });

      const ok =
        genRes.status === 201 &&
        Boolean(invToken) &&
        valRes.status === 200 &&
        valJson?.school?.sector === 'PRIMARY' &&
        valJson?.guardianOversightRequiredForMinors === true &&
        rootBlocked.status === 403 &&
        noConsent.status === 400 &&
        (joinOk.status === 200 || joinOk.status === 201) &&
        (joinJson?.status === 'PENDING_APPROVAL' || joinJson?.accountRequest?.status === 'PENDING_APPROVAL' || joinJson?.request?.status === 'PENDING_APPROVAL') &&
        dupJoin.status === 409 &&
        revokeRes.status === 200 &&
        valAfterRevoke.status === 400;

      record(
        'V42-QR-02',
        'QR Community lifecycle (Primary oversight, root block, consent, PENDING_APPROVAL, dedup, revoke)',
        ok,
        `gen=${genRes.status}, val=${valRes.status}(${valJson?.school?.sector}), root=${rootBlocked.status}, noConsent=${noConsent.status}, join=${joinOk.status}, dup=${dupJoin.status}, revoked=${valAfterRevoke.status}`
      );
    } catch (e: any) {
      record('V42-QR-02', 'QR Community lifecycle', false, e.message);
    }

    // 6c: School Market checkout hardening (duplicate lines, fractional qty, tampered price, tenant isolation, 3-ledger split)
    try {
      const dupLineOver = await fetch(`${live.baseUrl}/api/market/orders/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({
          buyerName: 'Parent Buyer',
          buyerPhone: '+256700000001',
          items: [
            { itemId: 'mkt-v42-item-1', quantity: 3, price: 1 },
            { itemId: 'mkt-v42-item-1', quantity: 2, price: 1 },
          ],
        }),
      });
      const fracQty = await fetch(`${live.baseUrl}/api/market/orders/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({
          buyerName: 'Parent Buyer',
          buyerPhone: '+256700000001',
          items: [{ itemId: 'mkt-v42-item-1', quantity: 1.5 }],
        }),
      });
      const crossTenantOrder = await fetch(`${live.baseUrl}/api/market/orders/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
        body: JSON.stringify({
          buyerName: 'Other School Buyer',
          buyerPhone: '+256700000002',
          items: [{ itemId: 'mkt-v42-item-1', quantity: 1 }],
        }),
      });
      const validCheckout = await fetch(`${live.baseUrl}/api/market/orders/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({
          buyerName: 'Parent Buyer',
          buyerPhone: '+256700000001',
          items: [{ itemId: 'mkt-v42-item-1', quantity: 2, price: 1 }],
        }),
      });
      const validJson: any = await validCheckout.json();
      const postDb = storeMod.readServerDB();
      const updatedItem = (postDb.marketListings || []).find((i: any) => i.id === 'mkt-v42-item-1');
      const feeCountAfter = (postDb.paymentRecords || []).length;
      const subCountAfter = ((postDb as any).subscriptionPayments || (postDb as any).platformSubscriptionPayments || []).length;

      const orderData = validJson?.data ?? validJson?.order;
      const authoritativeSubtotal = orderData?.subtotalPrice ?? orderData?.subtotal;
      const ok =
        dupLineOver.status === 400 &&
        fracQty.status === 400 &&
        crossTenantOrder.status === 400 &&
        validCheckout.status === 201 &&
        authoritativeSubtotal === 40000 &&
        updatedItem?.inventoryCount === 2 &&
        orderData?.ledgerScope === 'SCHOOL_MARKET' &&
        typeof orderData?.qrCollectionToken === 'string' &&
        orderData.qrCollectionToken.startsWith('QR-MKT-') &&
        feeCountAfter === feeCountBefore &&
        subCountAfter === subCountBefore;

      record(
        'V42-MKT-01',
        'Market checkout blocks dup-line oversell, fractional qty, tampered price, cross-tenant & preserves 3-ledger split',
        ok,
        `dupOver=${dupLineOver.status}, frac=${fracQty.status}, cross=${crossTenantOrder.status}, ok=${validCheckout.status}, subtotal=${authoritativeSubtotal}, remainingStock=${updatedItem?.inventoryCount}, feeDelta=${feeCountAfter - feeCountBefore}, subDelta=${subCountAfter - subCountBefore}`
      );
    } catch (e: any) {
      record('V42-MKT-01', 'Market checkout hardening', false, e.message);
    }

    // ------------------------------------------------------------------
    // 7. Live Data & Upload Directory Cleanliness
    // ------------------------------------------------------------------
    const postHash = computeFileSha256(LIVE_DB_FILE);
    const liveObjFiles = fs.existsSync(LIVE_OBJECTS_DIR) ? fs.readdirSync(LIVE_OBJECTS_DIR) : [];
    record(
      'V42-SAFE-01',
      'Live schoolsoul_db.json SHA-256 unchanged & data/uploads/objects/ clean',
      postHash === EXPECTED_BASELINE_SHA256 && liveObjFiles.length === 0,
      `sha256=${postHash.slice(0, 12)}..., liveObjectsCount=${liveObjFiles.length}`
    );
  } finally {
    if (appServer) appServer.close();
    if (mockS3Server) mockS3Server.close();
    if (mockAvServer) mockAvServer.close();
    isolated.cleanup();
  }

  const passed = results.filter((r) => r.pass).length;
  console.log(`\nV42 Security/Storage/QR/Market Suite Summary: ${passed}/${results.length} PASSED`);
  if (passed !== results.length) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('V42 suite fatal error:', err);
  process.exit(1);
});
