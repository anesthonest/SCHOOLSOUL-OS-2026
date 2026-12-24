/**
 * SchoolSoul OS — V29.0 Original Source-Code Restoration Verification Suite
 * Runs STRICTLY on an isolated temporary copy of data/schoolsoul_db.json.
 * NEVER mutates live data/schoolsoul_db.json or protected institutions.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import express from 'express';

const LIVE_DB_FILE = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
const PRE_LIVE_HASH = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');

const ISO_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolsoul-v29-restore-'));
fs.copyFileSync(LIVE_DB_FILE, path.join(ISO_DIR, 'schoolsoul_db.json'));
process.env.SCHOOLSOUL_DATA_DIR = ISO_DIR;

interface TestResult {
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

async function api(baseUrl: string, method: string, route: string, token?: string, body?: any, extraHeaders: Record<string, string> = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...extraHeaders };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

async function main() {
  const { readServerDB, writeServerDB } = await import('../server/db/store');
  const { authenticateJWT, generateJWT } = await import('../server/middleware/authMiddleware');
  const { marketRouter } = await import('../server/routes/market');
  const { qrRouter } = await import('../server/routes/qr');
  const { communityRouter } = await import('../server/routes/community');

  const results: TestResult[] = [];
  const check = (id: string, name: string, passed: boolean, details: string) => {
    results.push({ id, name, passed, details });
    console.log(`${passed ? 'PASS' : 'FAIL'} [${id}] ${name} — ${details}`);
  };

  const isoDb = readServerDB();
  isoDb.v17Institutions = isoDb.v17Institutions || [];
  isoDb.v17Institutions.push(
    { id: 'res-prim', schoolId: 'res-prim', name: 'Restore Primary', operatingSector: 'PRIMARY', sector: 'PRIMARY', educationSector: 'PRIMARY', sectorLocked: true },
    { id: 'res-sec', schoolId: 'res-sec', name: 'Restore Secondary', operatingSector: 'SECONDARY', sector: 'SECONDARY', educationSector: 'SECONDARY', sectorLocked: true },
    { id: 'res-he', schoolId: 'res-he', name: 'Restore Higher Ed', operatingSector: 'HIGHER_EDUCATION', sector: 'HIGHER_EDUCATION', educationSector: 'HIGHER_EDUCATION', sectorLocked: true }
  );
  isoDb.users = isoDb.users || [];
  isoDb.users.push(
    { id: 'u-res-prim-stu', username: 'res_prim_stu', role: 'Student', schoolId: 'res-prim', fullName: 'Grace Namukasa', active: true },
    { id: 'u-res-sec-adm', username: 'res_sec_adm', role: 'Administrator', schoolId: 'res-sec', fullName: 'Sec Admin', active: true },
    { id: 'u-res-sec-stu1', username: 'res_sec_stu1', role: 'Student', schoolId: 'res-sec', fullName: 'Buyer One', active: true },
    { id: 'u-res-sec-stu2', username: 'res_sec_stu2', role: 'Student', schoolId: 'res-sec', fullName: 'Other Student', active: true },
    { id: 'u-res-he-stu', username: 'res_he_stu', role: 'Student', schoolId: 'res-he', fullName: 'Samuel Okello', active: true }
  );
  writeServerDB(isoDb);

  const tokPrimStu = generateJWT({ id: 'u-res-prim-stu', username: 'res_prim_stu', role: 'Student', schoolId: 'res-prim' });
  const tokSecAdm = generateJWT({ id: 'u-res-sec-adm', username: 'res_sec_adm', role: 'Administrator', schoolId: 'res-sec' });
  const tokSecStu1 = generateJWT({ id: 'u-res-sec-stu1', username: 'res_sec_stu1', role: 'Student', schoolId: 'res-sec' });
  const tokSecStu2 = generateJWT({ id: 'u-res-sec-stu2', username: 'res_sec_stu2', role: 'Student', schoolId: 'res-sec' });
  const tokHeStu = generateJWT({ id: 'u-res-he-stu', username: 'res_he_stu', role: 'Student', schoolId: 'res-he' });

  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(authenticateJWT);
  app.use('/api/market', marketRouter);
  app.use('/api/qr', qrRouter);
  app.use('/api/community', communityRouter);

  const server: http.Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  try {
    // 1. Community router auth, RBAC, and SVG safeguarding
    const cUnauthGroups = await api(baseUrl, 'GET', '/api/community/groups');
    const cUnauthReq = await api(baseUrl, 'GET', '/api/community/requests');
    const cStuReview = await api(baseUrl, 'POST', '/api/community/requests/any-id/review', tokSecStu1, { action: 'APPROVE' });
    const cStuMod = await api(baseUrl, 'POST', '/api/community/reports/any-id/action', tokSecStu1, { actionType: 'HIDE' });
    const cSvg = await api(baseUrl, 'POST', '/api/community/media/upload', tokSecStu1, {
      fileName: 'evil.svg',
      mimeType: 'image/svg+xml',
      base64Data: Buffer.from('<svg onload=alert(1)></svg>').toString('base64'),
    });
    const pngBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const cPng = await api(baseUrl, 'POST', '/api/community/media/upload', tokSecStu1, {
      fileName: 'safe.png',
      mimeType: 'image/png',
      fileSize: 1, // spoofed small size
      base64Data: pngBytes.toString('base64'),
    });
    check(
      'RESTORE-01',
      'Community routes require auth, enforce staff RBAC, block SVG & compute real media size',
      cUnauthGroups.status === 401 &&
        cUnauthReq.status === 401 &&
        cStuReview.status === 403 &&
        cStuMod.status === 403 &&
        cSvg.status === 400 &&
        cPng.status === 201 &&
        cPng.data?.data?.fileSize === pngBytes.length,
      `unauth=${cUnauthGroups.status}/${cUnauthReq.status}, rbac=${cStuReview.status}/${cStuMod.status}, svg=${cSvg.status}, pngBytes=${cPng.data?.data?.fileSize}`
    );

    // 2. Safeguarding: anonymized student attribution & Primary moderation bypass block
    const primList = await api(baseUrl, 'POST', '/api/market/listings', tokPrimStu, {
      title: 'Clay Pot',
      category: 'Art & Crafts',
      price: 8000,
      inventoryCount: 2,
      studentCreator: 'Grace Namukasa',
    });
    const primId = primList.data?.data?.id;
    const bypassAttempt = await api(baseUrl, 'PUT', `/api/market/listings/${primId}`, tokPrimStu, {
      isPublished: true,
      status: 'Active',
    });
    const clubList = await api(baseUrl, 'POST', '/api/market/listings', tokPrimStu, {
      title: 'Club Poster',
      category: 'Art & Crafts',
      price: 4000,
      inventoryCount: 5,
      studentCreator: 'Primary Art Club',
    });
    const heList = await api(baseUrl, 'POST', '/api/market/listings', tokHeStu, {
      title: 'TVET Circuit Kit',
      category: 'TVET Tools & Parts',
      price: 30000,
      inventoryCount: 4,
      studentCreator: 'Samuel Okello',
      variants: [{ id: 'v-std', name: 'Standard', priceModifier: 0 }, { id: 'v-pro', name: 'Pro Pack', priceModifier: 5000 }],
    });
    check(
      'RESTORE-02',
      'Minor attribution anonymized, club names kept, Primary moderation bypass blocked, variants saved',
      primList.data?.data?.studentCreator === 'Grace N.' &&
        bypassAttempt.data?.data?.isPublished === false &&
        bypassAttempt.data?.data?.status === 'Pending Moderation' &&
        clubList.data?.data?.studentCreator === 'Primary Art Club' &&
        heList.data?.data?.studentCreator === 'Samuel Okello' &&
        heList.data?.data?.variants?.length === 2,
      `primCreator=${primList.data?.data?.studentCreator}, bypassPub=${bypassAttempt.data?.data?.isPublished}, club=${clubList.data?.data?.studentCreator}, heVariants=${heList.data?.data?.variants?.length}`
    );

    // 3. Coupon / Discount Code Engine + server-recalculated cart validation
    const secProd = await api(baseUrl, 'POST', '/api/market/listings', tokSecAdm, {
      title: 'Lab Coat',
      category: 'Uniforms',
      price: 20000,
      inventoryCount: 10,
      variants: [{ id: 'sz-m', name: 'M', priceModifier: 0 }, { id: 'sz-xl', name: 'XL', priceModifier: 5000 }],
    });
    const secProdId = secProd.data?.data?.id;
    const stuDisc = await api(baseUrl, 'POST', '/api/market/discounts', tokSecStu1, { code: 'HACK50', type: 'PERCENTAGE', value: 50 });
    const admDisc = await api(baseUrl, 'POST', '/api/market/discounts', tokSecAdm, { code: 'SAVE10', type: 'PERCENTAGE', value: 10 });
    const dupDisc = await api(baseUrl, 'POST', '/api/market/discounts', tokSecAdm, { code: 'SAVE10', type: 'PERCENTAGE', value: 10 });
    const cartOk = await api(baseUrl, 'POST', '/api/market/cart/validate', tokSecStu1, {
      items: [{ itemId: secProdId, quantity: 1, selectedVariant: { id: 'sz-xl', name: 'XL' } }],
      discountCode: 'SAVE10',
    });
    const delDisc = await api(baseUrl, 'DELETE', `/api/market/discounts/${admDisc.data?.data?.id}`, tokSecAdm);
    const cartAfterDel = await api(baseUrl, 'POST', '/api/market/cart/validate', tokSecStu1, {
      items: [{ itemId: secProdId, quantity: 1 }],
      discountCode: 'SAVE10',
    });
    check(
      'RESTORE-03',
      'Discount/Coupon CRUD, RBAC (403), dup (409), variant + server recalc checkout, deactivation',
      stuDisc.status === 403 &&
        admDisc.status === 201 &&
        dupDisc.status === 409 &&
        cartOk.data?.data?.subtotal === 25000 &&
        cartOk.data?.data?.discountAmount === 2500 &&
        delDisc.status === 200 &&
        cartAfterDel.data?.data?.discountAmount === 0,
      `stu=${stuDisc.status}, adm=${admDisc.status}, dup=${dupDisc.status}, sub=${cartOk.data?.data?.subtotal}, disc=${cartOk.data?.data?.discountAmount}, afterDel=${cartAfterDel.data?.data?.discountAmount}`
    );

    // 4. Verified-buyer review fix & Dispute buyer ownership fix
    const ord = await api(baseUrl, 'POST', '/api/market/orders/checkout', tokSecStu1, {
      buyerName: 'Buyer One',
      buyerPhone: '+256700111333',
      items: [{ itemId: secProdId, quantity: 1 }],
      paymentMethod: 'Bursar Collection',
    });
    const ordId = ord.data?.data?.id;
    const revBuyer = await api(baseUrl, 'POST', '/api/market/reviews', tokSecStu1, { itemId: secProdId, rating: 5, comment: 'Great coat!' });
    const revOther = await api(baseUrl, 'POST', '/api/market/reviews', tokSecStu2, { itemId: secProdId, rating: 1, comment: 'Never bought it' });
    const dispOther = await api(baseUrl, 'POST', '/api/market/disputes', tokSecStu2, { orderId: ordId, itemId: secProdId, reason: 'WRONG_ITEM', details: 'Sneaky attempt' });
    const dispBuyer = await api(baseUrl, 'POST', '/api/market/disputes', tokSecStu1, { orderId: ordId, itemId: secProdId, reason: 'SIZE_ISSUE', details: 'Need larger size' });
    check(
      'RESTORE-04',
      'Verified-buyer review accurately distinguishes buyer vs non-buyer; dispute blocks non-buyer (403)',
      revBuyer.data?.data?.verifiedPurchase === true &&
        revOther.data?.data?.verifiedPurchase === false &&
        dispOther.status === 403 &&
        dispBuyer.status === 201 &&
        dispBuyer.data?.data?.sector === 'SECONDARY' &&
        dispBuyer.data?.data?.ledgerScope === 'SCHOOL_MARKET',
      `buyerVerified=${revBuyer.data?.data?.verifiedPurchase}, otherVerified=${revOther.data?.data?.verifiedPurchase}, otherDisp=${dispOther.status}, buyerDisp=${dispBuyer.status}`
    );

    // 5. Dual QR distinction (Identity QR vs revocable Invitation QR)
    const idQr = await api(baseUrl, 'GET', '/api/qr/school-identity', tokSecAdm);
    const invQr = await api(baseUrl, 'POST', '/api/qr/generate-invitation', tokSecAdm, { expiresInMinutes: 15 });
    check(
      'RESTORE-05',
      'Dual QR keeps Identity QR distinct from 15-min revocable sector-tagged Invitation QR',
      Boolean(idQr.data?.schoolQr?.code) &&
        idQr.data?.schoolQr?.sector === 'SECONDARY' &&
        invQr.data?.invitation?.token?.startsWith('INV-') &&
        invQr.data?.invitation?.token !== idQr.data?.schoolQr?.code &&
        invQr.data?.invitation?.sector === 'SECONDARY',
      `idCode=${idQr.data?.schoolQr?.code?.slice(0, 14)}, invToken=${invQr.data?.invitation?.token}`
    );

    // 6. Community RBAC (groups, pin, announcements), mass-assignment block & sync identity binding
    const cStuGrp = await api(baseUrl, 'POST', '/api/community/groups', tokSecStu1, { name: 'Fake Official', type: 'SCHOOL', ownerRole: 'Administrator' });
    const cAdmGrp = await api(baseUrl, 'POST', '/api/community/groups', tokSecAdm, { name: 'Sec Science Club', type: 'CLUB', ownerId: 'spoof-id' });
    const cGrpId = cAdmGrp.data?.data?.id;
    const cAdmPut = await api(baseUrl, 'PUT', `/api/community/groups/${cGrpId}`, tokSecAdm, { description: 'Updated desc', schoolId: 'res-prim' });
    const cStuPin = await api(baseUrl, 'POST', '/api/community/messages/any-id/pin', tokSecStu1, { isPinned: true });
    const cStuAnn = await api(baseUrl, 'POST', '/api/community/announcements', tokSecStu1, { title: 'Spoof', content: 'Spoofed notice' });
    const cSync = await api(baseUrl, 'POST', '/api/community/sync', tokSecStu1, {
      pendingMessages: [{ clientMessageId: 'cli-sync-1', groupId: cGrpId, senderId: 'u-spoof-admin', senderRole: 'Administrator', content: 'Hello team' }],
    });
    const syncedMsg = (readServerDB().communityMessages || []).find((m: any) => m.clientMessageId === 'cli-sync-1');
    check(
      'RESTORE-07',
      'Community RBAC blocks student groups/pin/announcements, prevents schoolId overwrite & binds sync senderId',
      cStuGrp.status === 403 &&
        cAdmGrp.status === 201 &&
        cAdmGrp.data?.data?.ownerId === 'u-res-sec-adm' &&
        cAdmGrp.data?.data?.sector === 'SECONDARY' &&
        cAdmPut.data?.data?.schoolId === 'res-sec' &&
        cStuPin.status === 403 &&
        cStuAnn.status === 403 &&
        cSync.status === 200 &&
        syncedMsg?.senderId === 'u-res-sec-stu1' &&
        syncedMsg?.senderRole === 'Student',
      `stuGrp=${cStuGrp.status}, admOwner=${cAdmGrp.data?.data?.ownerId}, keptSchool=${cAdmPut.data?.data?.schoolId}, pin=${cStuPin.status}, ann=${cStuAnn.status}, syncSender=${syncedMsg?.senderId}/${syncedMsg?.senderRole}`
    );

    // 7. QR Credential Workflow D: real issuing institution name & cross-tenant Draft block
    const curIso = readServerDB();
    curIso.digitalCertificates = curIso.digitalCertificates || [];
    curIso.digitalCertificates.push(
      { id: 'cert-he-draft', certificateCode: 'CERT-HE-DRAFT-1', schoolId: 'res-he', title: 'Draft Diploma', studentName: 'Samuel O.', status: 'Draft' },
      { id: 'cert-he-issued', certificateCode: 'CERT-HE-ISSUED-1', schoolId: 'res-he', title: 'Diploma in Electrical Tech', studentName: 'Samuel O.', status: 'Issued' }
    );
    writeServerDB(curIso);
    const scanDraftCross = await api(baseUrl, 'POST', '/api/qr/verify', tokSecAdm, { scannedPayload: 'CERT-HE-DRAFT-1' });
    const scanIssuedCross = await api(baseUrl, 'POST', '/api/qr/verify', tokSecAdm, { scannedPayload: 'CERT-HE-ISSUED-1' });
    check(
      'RESTORE-08',
      'QR Credential verify blocks cross-tenant drafts (403) & shows real issuing institution',
      scanDraftCross.status === 403 &&
        scanIssuedCross.status === 200 &&
        scanIssuedCross.data?.credential?.institutionName === 'Restore Higher Ed' &&
        scanIssuedCross.data?.credential?.sector === 'HIGHER_EDUCATION',
      `draftCross=${scanDraftCross.status}, issuedInst=${scanIssuedCross.data?.credential?.institutionName}/${scanIssuedCross.data?.credential?.sector}`
    );

    // 8. Live DB untouched
    const postHash = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');
    check('RESTORE-06', 'Live data/schoolsoul_db.json byte-identical during restoration suite', PRE_LIVE_HASH === postHash, `hashMatch=${PRE_LIVE_HASH === postHash}`);
  } finally {
    server.close();
    try {
      fs.rmSync(ISO_DIR, { recursive: true, force: true });
    } catch {}
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`\n=== V29.0 ORIGINAL RESTORATION SUITE: ${passed}/${results.length} PASSED, ${failed} FAILED ===`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error('Restoration suite fatal error:', err);
  process.exit(1);
});
