/**
 * SchoolSoul OS — V29.0 Unified Completion Release Candidate Verification Suite
 * Runs STRICTLY on:
 *  - Isolated temporary copy of data/schoolsoul_db.json (via SCHOOLSOUL_DATA_DIR)
 *  - Isolated in-memory PGlite (PostgreSQL WASM) instance
 *  - Isolated test tenants (v29-prim-a, v29-sec-a, v29-sec-b, v29-he-a)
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

const ISO_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolsoul-v29-iso-'));
fs.copyFileSync(LIVE_DB_FILE, path.join(ISO_DIR, 'schoolsoul_db.json'));
process.env.SCHOOLSOUL_DATA_DIR = ISO_DIR;

interface TestResult {
  category: string;
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

async function api(
  baseUrl: string,
  method: string,
  route: string,
  token?: string,
  body?: any,
  extraHeaders: Record<string, string> = {}
) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...extraHeaders };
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

function walkServerFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'tests' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkServerFiles(full, acc);
    else if (entry.isFile() && /\.(ts|js)$/.test(entry.name)) acc.push(full);
  }
  return acc;
}

async function main() {
  const { readServerDB, writeServerDB } = await import('../server/db/store');
  const { authenticateJWT, generateJWT } = await import('../server/middleware/authMiddleware');
  const { runV29AdditiveMigrations, rollbackV29AdditiveMigration } = await import('../server/db/v29ReleaseMigration');
  const { initializeV27RelationalSchema, setOperationalPgExecutor } = await import('../server/db/relational/operationalAdapter');
  const { ALL_V27_TENANT_SCOPED_TABLES } = await import('../server/db/relational/schema.sql');
  const { minimizePromptContext } = await import('../server/services/aiProviderService');
  const { buildLosslessBackupPayload, verifyBackupPayloadIntegrity } = await import('../server/routes/backup');

  const healthRoutes = (await import('../server/routes/health')).default;
  const backupRoutes = (await import('../server/routes/backup')).default;
  const v26Routes = (await import('../server/routes/v26Operations')).default;
  const v27Routes = (await import('../server/routes/v27Operations')).default;
  const v29Routes = (await import('../server/routes/v29Readiness')).default;
  const { qrRouter } = await import('../server/routes/qr');
  const { marketRouter } = await import('../server/routes/market');

  const results: TestResult[] = [];
  const check = (category: string, id: string, name: string, passed: boolean, details: string) => {
    results.push({ category, id, name, passed, details });
    console.log(`${passed ? 'PASS' : 'FAIL'} [${id}] ${name} — ${details}`);
  };

  // Seed isolated tenants into temp JSON DB ONLY
  const isoDb = readServerDB();
  const baseInst = (id: string, name: string, sector: string) => ({
    id,
    schoolId: id,
    name,
    schoolName: name,
    sector,
    operatingSector: sector,
    educationSector: sector,
    sectorLocked: true,
    country: 'Uganda',
    countryCode: 'UG',
    status: 'PROVISIONED_ACTIVE',
    createdAt: new Date().toISOString(),
  });
  isoDb.v17Institutions = isoDb.v17Institutions || [];
  isoDb.v17Institutions.push(
    baseInst('v29-prim-a', 'V29 Primary & Nursery Test School', 'PRIMARY'),
    baseInst('v29-sec-a', 'V29 Secondary Test School A', 'SECONDARY'),
    baseInst('v29-sec-b', 'V29 Secondary Test School B', 'SECONDARY'),
    baseInst('v29-he-a', 'V29 Higher Ed & TVET Institute', 'HIGHER_EDUCATION')
  );
  isoDb.users = isoDb.users || [];
  isoDb.users.push(
    { id: 'usr-v29-adm-prim', username: 'v29_adm_prim', role: 'Administrator', schoolId: 'v29-prim-a', fullName: 'Prim Admin', active: true },
    { id: 'usr-v29-stu-prim', username: 'v29_stu_prim', role: 'Student', schoolId: 'v29-prim-a', fullName: 'Prim Learner', active: true },
    { id: 'usr-v29-adm-seca', username: 'v29_adm_seca', role: 'Administrator', schoolId: 'v29-sec-a', fullName: 'Sec A Admin', active: true },
    { id: 'usr-v29-stu-seca', username: 'v29_stu_seca', role: 'Student', schoolId: 'v29-sec-a', fullName: 'Sec A Student', active: true },
    { id: 'usr-v29-bursar-seca', username: 'v29_bursar_seca', role: 'Bursar', schoolId: 'v29-sec-a', fullName: 'Sec A Bursar', active: true },
    { id: 'usr-v29-adm-secb', username: 'v29_adm_secb', role: 'Administrator', schoolId: 'v29-sec-b', fullName: 'Sec B Admin', active: true },
    { id: 'usr-v29-vc-he', username: 'v29_vc_he', role: 'Vice Chancellor', schoolId: 'v29-he-a', fullName: 'HE VC', active: true },
    { id: 'usr-v29-stu-he', username: 'v29_stu_he', role: 'Student', schoolId: 'v29-he-a', fullName: 'HE Student', active: true }
  );
  // Seed a Tenant B pickup order for cross-tenant QR verify check
  isoDb.marketOrders = isoDb.marketOrders || [];
  isoDb.marketOrders.push({
    id: 'ord-v29-tenantb-1',
    orderNumber: 'MKT-V29-B001',
    schoolId: 'v29-sec-b',
    buyerId: 'usr-v29-adm-secb',
    buyerName: 'Private Tenant B Buyer',
    buyerPhone: '+256700888999',
    deliveryPin: '998877',
    qrCollectionToken: 'QR-PICKUP-V29-TENANTB-001',
    items: [{ itemId: 'itm-b1', name: 'Secret Item B', quantity: 1, price: 5000 }],
    totalAmount: 5000,
    currency: 'UGX',
    paymentStatus: 'PENDING_VERIFICATION',
    fulfillmentStatus: 'READY_FOR_PICKUP',
  });
  isoDb.marketOrders.push({
    id: 'ord-v29-tenanta-1',
    orderNumber: 'MKT-V29-A001',
    schoolId: 'v29-sec-a',
    buyerId: 'usr-v29-stu-seca',
    buyerName: 'Confidential Buyer A',
    buyerPhone: '+256700111222',
    deliveryPin: '445566',
    qrCollectionToken: 'QR-PICKUP-V29-TENANTA-001',
    items: [{ itemId: 'itm-a1', name: 'Textbook A', quantity: 1, price: 12000 }],
    totalAmount: 12000,
    currency: 'UGX',
    paymentStatus: 'PENDING_VERIFICATION',
    fulfillmentStatus: 'READY_FOR_PICKUP',
  });
  writeServerDB(isoDb);

  const tokPrimAdm = generateJWT({ id: 'usr-v29-adm-prim', username: 'v29_adm_prim', role: 'Administrator', schoolId: 'v29-prim-a' });
  const tokPrimStu = generateJWT({ id: 'usr-v29-stu-prim', username: 'v29_stu_prim', role: 'Student', schoolId: 'v29-prim-a' });
  const tokSecAAdm = generateJWT({ id: 'usr-v29-adm-seca', username: 'v29_adm_seca', role: 'Administrator', schoolId: 'v29-sec-a' });
  const tokSecAStu = generateJWT({ id: 'usr-v29-stu-seca', username: 'v29_stu_seca', role: 'Student', schoolId: 'v29-sec-a' });
  const tokSecABursar = generateJWT({ id: 'usr-v29-bursar-seca', username: 'v29_bursar_seca', role: 'Bursar', schoolId: 'v29-sec-a' });
  const tokSecBAdm = generateJWT({ id: 'usr-v29-adm-secb', username: 'v29_adm_secb', role: 'Administrator', schoolId: 'v29-sec-b' });
  const tokHeVc = generateJWT({ id: 'usr-v29-vc-he', username: 'v29_vc_he', role: 'Vice Chancellor', schoolId: 'v29-he-a' });
  const tokHeStu = generateJWT({ id: 'usr-v29-stu-he', username: 'v29_stu_he', role: 'Student', schoolId: 'v29-he-a' });

  // 1. V29 Additive Migration idempotency & rollback
  {
    const clone = JSON.parse(fs.readFileSync(LIVE_DB_FILE, 'utf-8'));
    const r1 = runV29AdditiveMigrations(clone);
    const r2 = runV29AdditiveMigrations(clone);
    const rb = rollbackV29AdditiveMigration(clone);
    check(
      'Migration',
      'V29-01',
      'Additive V29 migration idempotent & cleanly reversible',
      r1.version === '2026.29.0' && r2.alreadyCurrent === true && rb.rolledBack === true,
      `r1=${r1.migrated}, r2Current=${r2.alreadyCurrent}, removed=${rb.removedKeys.join(',')}`
    );
  }

  // 2. PGlite 81 tables & 76 FORCE RLS
  const reqCjs = createRequire(import.meta.url);
  const { PGlite } = reqCjs('/tmp/v22-pgtest/node_modules/@electric-sql/pglite');
  const pg = new PGlite();
  const exec = wrapPglite(pg);
  const init = await initializeV27RelationalSchema(exec);
  const tblCnt = await exec.query(`SELECT COUNT(*)::int AS cnt FROM information_schema.tables WHERE table_schema='public'`);
  const rlsCnt = await exec.query(`SELECT COUNT(*)::int AS cnt FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND c.relrowsecurity=TRUE AND c.relforcerowsecurity=TRUE`);
  check(
    'Database',
    'V29-02',
    'Isolated PGlite verifies 81 tables (5 global + 76 FORCE RLS)',
    init.totalTables === 81 && tblCnt.rows[0].cnt === 81 && rlsCnt.rows[0].cnt === 76,
    `tables=${tblCnt.rows[0].cnt}, forceRls=${rlsCnt.rows[0].cnt}, expectedTenantScoped=${ALL_V27_TENANT_SCOPED_TABLES.length}`
  );

  // Start isolated Express server
  const app = express();
  app.use(express.json({ limit: '15mb' }));
  app.use(authenticateJWT);
  app.use(healthRoutes);
  app.use('/api', healthRoutes);
  app.use('/api/backup', backupRoutes);
  app.use('/api/v26', v26Routes);
  app.use('/api/v27', v27Routes);
  app.use('/api/v29', v29Routes);
  app.use('/api/qr', qrRouter);
  app.use('/api/market', marketRouter);

  const server: http.Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  try {
    // 3. Health + /api/v29 readiness routes
    const h = await api(baseUrl, 'GET', '/api/health');
    const v29Unauth = await api(baseUrl, 'GET', '/api/v29/manifest');
    const v29Man = await api(baseUrl, 'GET', '/api/v29/manifest', tokSecAAdm);
    const v29Ready = await api(baseUrl, 'GET', '/api/v29/readiness', tokSecAAdm);
    const v29Sec = await api(baseUrl, 'GET', '/api/v29/sector-architecture', tokSecAAdm);
    const v29Pg = await api(baseUrl, 'GET', '/api/v29/postgres-migration-matrix', tokSecAAdm);
    const v29Bk = await api(baseUrl, 'POST', '/api/v29/backup/isolated-verify', tokSecAAdm);
    check(
      'Release',
      'V29-03',
      'V29 manifest & readiness APIs report 29.0.0-RC1, auth-gated & honest',
      h.status === 200 &&
        h.data.version === '29.0.0-RC1' &&
        h.data.schemaVersion === '2026.29.0' &&
        v29Unauth.status === 401 &&
        v29Man.status === 200 &&
        v29Man.data.cutoverPermitted === false &&
        v29Man.data.liveSettlementEnabled === false &&
        v29Ready.status === 200 &&
        v29Sec.status === 200 &&
        v29Sec.data.sectors?.length === 3 &&
        v29Pg.status === 200 &&
        v29Pg.data.postgresSchema?.totalTables === 81 &&
        v29Bk.status === 200 &&
        v29Bk.data.tamperRejected === true,
      `v=${h.data.version}, schema=${h.data.schemaVersion}, unauth=${v29Unauth.status}, sectors=${v29Sec.data?.sectors?.length}, bkKeys=${v29Bk.data?.exportedKeyCount}`
    );

    // 4. Three-sector QR Community ownership
    const qrPrim = await api(baseUrl, 'GET', '/api/qr/school-identity', tokPrimAdm);
    const qrSec = await api(baseUrl, 'GET', '/api/qr/school-identity', tokSecAAdm);
    const qrHe = await api(baseUrl, 'GET', '/api/qr/school-identity', tokHeVc);
    const invPrim = await api(baseUrl, 'POST', '/api/qr/generate-invitation', tokPrimAdm, { expiresInMinutes: 30 });
    const invHe = await api(baseUrl, 'POST', '/api/qr/generate-invitation', tokHeVc, { expiresInMinutes: 30 });
    check(
      'QR Community',
      'V29-04',
      'All 3 sectors own independent QR Communities with distinct rules',
      qrPrim.data?.schoolQr?.sector === 'PRIMARY' &&
        /Primary/i.test(qrPrim.data?.schoolQr?.communityLabel || '') &&
        qrSec.data?.schoolQr?.sector === 'SECONDARY' &&
        qrHe.data?.schoolQr?.sector === 'HIGHER_EDUCATION' &&
        invPrim.data?.invitation?.guardianOversightRequiredForMinors === true &&
        (invHe.data?.invitation?.memberCategories || []).includes('Alumni') &&
        (invHe.data?.invitation?.memberCategories || []).includes('Lecturer'),
      `prim=${qrPrim.data?.schoolQr?.sector}/${invPrim.data?.invitation?.guardianOversightRequiredForMinors}, sec=${qrSec.data?.schoolQr?.sector}, heCats=${(invHe.data?.invitation?.memberCategories || []).join('|')}`
    );

    // 5. QR Community security controls (RBAC, consent, super-role block, duplicate 409, disallowed role)
    const rotUnauth = await api(baseUrl, 'POST', '/api/qr/rotate-school-qr', undefined, {});
    const rotStu = await api(baseUrl, 'POST', '/api/qr/rotate-school-qr', tokSecAStu, {});
    const primTok = invPrim.data?.invitation?.token;
    const superReq = await api(baseUrl, 'POST', '/api/qr/submit-join-request', undefined, {
      token: primTok, fullName: 'Attacker', requestedRole: 'Super Administrator', consentAccepted: true,
    });
    const alumniOnPrim = await api(baseUrl, 'POST', '/api/qr/submit-join-request', undefined, {
      token: primTok, fullName: 'Wrong Sector Role', requestedRole: 'Alumni', consentAccepted: true,
    });
    const noConsent = await api(baseUrl, 'POST', '/api/qr/submit-join-request', undefined, {
      token: primTok, fullName: 'No Consent Parent', requestedRole: 'Parent', email: 'noconsent@v29.test',
    });
    const validJoin = await api(baseUrl, 'POST', '/api/qr/submit-join-request', undefined, {
      token: primTok, fullName: 'Valid Parent V29', requestedRole: 'Parent', email: 'parent.v29@example.test', phone: '+256700555111', consentAccepted: true,
    });
    const dupJoin = await api(baseUrl, 'POST', '/api/qr/submit-join-request', undefined, {
      token: primTok, fullName: 'Valid Parent V29', requestedRole: 'Parent', email: 'parent.v29@example.test', phone: '+256700555111', consentAccepted: true,
    });
    check(
      'QR Security',
      'V29-05',
      'QR RBAC, super-role block, sector role allowlist, consent & duplicate 409 enforced',
      rotUnauth.status === 401 &&
        rotStu.status === 403 &&
        superReq.status === 403 &&
        alumniOnPrim.status === 403 &&
        noConsent.status === 400 &&
        [200, 201].includes(validJoin.status) &&
        dupJoin.status === 409,
      `rotUnauth=${rotUnauth.status}, rotStu=${rotStu.status}, super=${superReq.status}, alumniOnPrim=${alumniOnPrim.status}, noConsent=${noConsent.status}, valid=${validJoin.status}, dup=${dupJoin.status}`
    );

    // 6. QR /verify cross-tenant MARKET_PICKUP block & PII minimization
    const xPickup = await api(baseUrl, 'POST', '/api/qr/verify', tokSecAAdm, {
      scannedPayload: 'QR-PICKUP-V29-TENANTB-001',
    });
    const unauthPickup = await api(baseUrl, 'POST', '/api/qr/verify', undefined, {
      scannedPayload: JSON.stringify({ type: 'MARKET_PICKUP', qrToken: 'QR-PICKUP-V29-TENANTA-001' }),
    });
    // Wait: unauth uses default schoolProfile so let's also verify authenticated student PII minimization!
    const stuPickup = await api(baseUrl, 'POST', '/api/qr/verify', tokSecAStu, {
      scannedPayload: 'QR-PICKUP-V29-TENANTA-001',
    });
    const staffPickup = await api(baseUrl, 'POST', '/api/qr/verify', tokSecAAdm, {
      scannedPayload: 'QR-PICKUP-V29-TENANTA-001',
    });
    check(
      'QR Privacy',
      'V29-06',
      'QR verify blocks cross-tenant market pickup (403) & minimizes PII for non-staff',
      xPickup.status === 403 &&
        stuPickup.status === 200 &&
        stuPickup.data?.order?.buyerPhone === undefined &&
        stuPickup.data?.order?.deliveryPin === undefined &&
        staffPickup.status === 200 &&
        Boolean(staffPickup.data?.order?.buyerPhone),
      `xPickup=${xPickup.status}, stuPhone=${stuPickup.data?.order?.buyerPhone}, staffPhone=${Boolean(staffPickup.data?.order?.buyerPhone)}, unauthStatus=${unauthPickup.status}`
    );

    // 7. Three-sector School Market ownership & moderation
    const catPrim = await api(baseUrl, 'GET', '/api/market/categories', tokPrimAdm);
    const catSec = await api(baseUrl, 'GET', '/api/market/categories', tokSecAAdm);
    const catHe = await api(baseUrl, 'GET', '/api/market/categories', tokHeVc);
    const primList = await api(baseUrl, 'POST', '/api/market/listings', tokPrimStu, {
      title: 'Pupil Craft Basket',
      category: 'Art & Crafts',
      price: 5000,
      inventoryCount: 3,
      description: 'Handmade basket',
    });
    const heList = await api(baseUrl, 'POST', '/api/market/listings', tokHeStu, {
      title: 'TVET Welding Bracket',
      category: 'TVET Tools & Parts',
      price: 25000,
      inventoryCount: 5,
      description: 'Steel bracket',
    });
    const primItem = primList.data?.data || primList.data?.listing || primList.data;
    const heItem = heList.data?.data || heList.data?.listing || heList.data;
    check(
      'School Market',
      'V29-07',
      'All 3 sectors own School Markets; PRIMARY pupil listing awaits moderation',
      catPrim.data?.sector === 'PRIMARY' &&
        catSec.data?.sector === 'SECONDARY' &&
        catHe.data?.sector === 'HIGHER_EDUCATION' &&
        primItem?.sector === 'PRIMARY' &&
        primItem?.ledgerScope === 'SCHOOL_MARKET' &&
        primItem?.isPublished === false &&
        heItem?.sector === 'HIGHER_EDUCATION' &&
        heItem?.ledgerScope === 'SCHOOL_MARKET',
      `cats=${catPrim.data?.sector}|${catSec.data?.sector}|${catHe.data?.sector}, primPub=${primItem?.isPublished}, primScope=${primItem?.ledgerScope}, heSector=${heItem?.sector}`
    );

    // 8. School Market auth enforcement & header-spoofing resistance
    const mUnauthList = await api(baseUrl, 'GET', '/api/market/listings');
    const mUnauthWish = await api(baseUrl, 'GET', '/api/market/wishlist');
    const mUnauthRev = await api(baseUrl, 'GET', '/api/market/reviews/any-id');
    const mUnauthBan = await api(baseUrl, 'GET', '/api/market/banners');
    const spoofed = await api(baseUrl, 'GET', '/api/market/categories', tokSecAStu, undefined, {
      'x-school-id': 'v29-he-a',
      'x-user-role': 'Administrator',
    });
    check(
      'Market Security',
      'V29-08',
      'Market routes require auth (401) & ignore spoofed tenant/role headers',
      mUnauthList.status === 401 &&
        mUnauthWish.status === 401 &&
        mUnauthRev.status === 401 &&
        mUnauthBan.status === 401 &&
        spoofed.status === 200 &&
        spoofed.data?.sector === 'SECONDARY',
      `list=${mUnauthList.status}, wish=${mUnauthWish.status}, rev=${mUnauthRev.status}, ban=${mUnauthBan.status}, spoofedSector=${spoofed.data?.sector}`
    );

    // 9. School Market payment integrity, fail-closed IPN, RBAC, payout balance guard
    const secList = await api(baseUrl, 'POST', '/api/market/listings', tokSecAAdm, {
      title: 'Chemistry Revision Guide',
      category: 'Books & Stationery',
      price: 15000,
      inventoryCount: 10,
      description: 'Guide',
    });
    const secItemId = (secList.data?.data || secList.data)?.id;
    const ordRes = await api(baseUrl, 'POST', '/api/market/orders', tokSecAStu, {
      itemId: secItemId,
      quantity: 1,
      buyerName: 'Sec A Student',
      buyerPhone: '+256700111222',
      paymentMethod: 'PESAPAL_MOBILE_MONEY',
      fulfillmentMethod: 'PICKUP',
    });
    const ordObj = ordRes.data?.data || ordRes.data?.order || ordRes.data;
    const ipnRes = await api(baseUrl, 'POST', '/api/market/orders/pesapal-ipn', undefined, {
      OrderTrackingId: 'FAKE-TRK-1',
    });
    const fakePay = await api(baseUrl, 'PUT', `/api/market/orders/${ordObj?.id}/status`, tokSecAAdm, {
      paymentStatus: 'PAID_VERIFIED',
    });
    const overPayout = await api(baseUrl, 'POST', '/api/market/seller/payout-request', tokSecAStu, {
      amount: 999999,
      paymentMethod: 'MTN_MOMO',
      phone: '+256700111222',
    });
    const stuCanteen = await api(baseUrl, 'PUT', '/api/market/canteen/items/nonexistent/stock', tokSecAStu, { stock: 50 });
    const xOrdCancel = await api(baseUrl, 'POST', '/api/market/orders/ord-v29-tenantb-1/cancel', tokSecAAdm, {});
    check(
      'Market Finance',
      'V29-09',
      'No fake PAID_VERIFIED, fail-closed IPN, payout guard, canteen RBAC & cross-tenant block',
      [200, 201].includes(ordRes.status) &&
        ordObj?.paymentStatus === 'PENDING_VERIFICATION' &&
        [401, 503].includes(ipnRes.status) &&
        fakePay.status === 403 &&
        overPayout.status === 400 &&
        stuCanteen.status === 403 &&
        [403, 404].includes(xOrdCancel.status),
      `ordStatus=${ordObj?.paymentStatus}, ipn=${ipnRes.status}, fakePay=${fakePay.status}, overPayout=${overPayout.status}, canteen=${stuCanteen.status}, xCancel=${xOrdCancel.status}`
    );

    // 10. Hardcoded secret fallback scan across production server files
    const secretPattern = /flw-webhook-secret|schoolsoul_secure_live_key|schoolsoul-qr-secret|dev-secret-key/i;
    const hits: string[] = [];
    for (const f of walkServerFiles(path.join(process.cwd(), 'server'))) {
      const content = fs.readFileSync(f, 'utf8');
      if (secretPattern.test(content)) hits.push(path.relative(process.cwd(), f));
    }
    check(
      'Security',
      'V29-10',
      'Zero hardcoded webhook/room/QR signing secret fallbacks in server/',
      hits.length === 0,
      hits.length === 0 ? '0 hits across production server/' : `hits=${hits.join(',')}`
    );

    // 11. Lossless V1-V29 backup + tamper rejection (422)
    const built = buildLosslessBackupPayload(readServerDB());
    const verifyOk = verifyBackupPayloadIntegrity(built.fullBackupData);
    const tampered = { ...built.fullBackupData, v29SchemaVersion: '2099.0.0' };
    const restoreTampered = await api(baseUrl, 'POST', '/api/backup/restore', tokSecAAdm, {
      backupPayload: tampered,
      allowDifferentSchool: true,
    });
    check(
      'Backup',
      'V29-11',
      'Lossless backup preserves V1-V29 keys & rejects tampered SHA-256 (422)',
      built.keyCount >= 306 &&
        'v29SchemaVersion' in built.fullBackupData &&
        verifyOk.checksumValid === true &&
        restoreTampered.status === 422 &&
        restoreTampered.data.code === 'CHECKSUM_MISMATCH',
      `keys=${built.keyCount}, valid=${verifyOk.checksumValid}, tampered=${restoreTampered.status}/${restoreTampered.data.code}`
    );

    // 12. AI Governance & PII minimization
    const aiBlock = await api(baseUrl, 'POST', '/api/v27/assistant/propose-action', tokSecAAdm, {
      actionType: 'PUBLISH_OFFICIAL_RESULTS',
      summary: 'Attempted autonomous publish',
    });
    const min = minimizePromptContext('Learner email secret@school.test phone +256700999888 attendancePct 81');
    const minStr = JSON.stringify(min);
    check(
      'AI Security',
      'V29-12',
      'AI autonomous decision blocked (403) & PII minimized before prompts',
      aiBlock.status === 403 &&
        aiBlock.data.code === 'AI_AUTONOMOUS_DECISION_BLOCKED' &&
        !minStr.includes('secret@school.test') &&
        !minStr.includes('+256700999888'),
      `aiBlock=${aiBlock.status}/${aiBlock.data.code}, redactedCount=${min.redactedCount}`
    );

    // 13. Fail-closed 503 when STORAGE_ENGINE=postgres & PG unavailable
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
      'V29-13',
      'Fail-closed 503 when STORAGE_ENGINE=postgres & PostgreSQL unavailable',
      fc.status === 503 && fc.data.code === 'POSTGRES_REQUIRED_UNAVAILABLE',
      `status=${fc.status}, code=${fc.data.code}`
    );

    // 14. Live DB byte-identical & protected institutions intact
    const postLiveHash = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');
    const liveRaw = JSON.parse(fs.readFileSync(LIVE_DB_FILE, 'utf-8'));
    const insts = liveRaw.v17Institutions || [];
    const hasStJude = insts.some((i: any) => i?.id === 'school-acceptance-1796468424301');
    const hasDemo = insts.some((i: any) => i?.id === 'demo-tenant-v20');
    check(
      'Safety',
      'V29-14',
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
  console.log(`\n=== V29.0 UNIFIED COMPLETION SUITE: ${passed}/${results.length} PASSED, ${failed} FAILED ===`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error('V29 suite fatal error:', err);
  process.exit(1);
});
