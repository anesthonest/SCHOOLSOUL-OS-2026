/**
 * SchoolSoul OS — V30.0 Coupon Management & Controlled Pilot Readiness Suite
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

const ISO_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolsoul-v30-'));
fs.copyFileSync(LIVE_DB_FILE, path.join(ISO_DIR, 'schoolsoul_db.json'));
process.env.SCHOOLSOUL_DATA_DIR = ISO_DIR;

interface TestResult {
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

  const results: TestResult[] = [];
  const check = (id: string, name: string, passed: boolean, details: string) => {
    results.push({ id, name, passed, details });
    console.log(`${passed ? 'PASS' : 'FAIL'} [${id}] ${name} — ${details}`);
  };

  const isoDb = readServerDB();
  isoDb.v17Institutions = isoDb.v17Institutions || [];
  isoDb.v17Institutions.push(
    { id: 'v30-prim', name: 'V30 Primary School', sector: 'PRIMARY', sectorLocked: true },
    { id: 'v30-sec', name: 'V30 Secondary School', sector: 'SECONDARY', sectorLocked: true },
    { id: 'v30-he', name: 'V30 Higher Ed Institute', sector: 'HIGHER_EDUCATION', sectorLocked: true }
  );
  isoDb.users = isoDb.users || [];
  isoDb.users.push(
    { id: 'u-v30-prim-adm', username: 'p_adm', fullName: 'Primary Admin', role: 'Headteacher', schoolId: 'v30-prim', status: 'Active' },
    { id: 'u-v30-sec-adm', username: 's_adm', fullName: 'Secondary Bursar', role: 'Bursar', schoolId: 'v30-sec', status: 'Active' },
    { id: 'u-v30-sec-stu', username: 's_stu', fullName: 'Secondary Student', role: 'Student', schoolId: 'v30-sec', status: 'Active' },
    { id: 'u-v30-he-adm', username: 'h_adm', fullName: 'HE Admin', role: 'Administrator', schoolId: 'v30-he', status: 'Active' }
  );
  isoDb.marketListings = isoDb.marketListings || [];
  isoDb.marketListings.push(
    {
      id: 'item-sec-book',
      schoolId: 'v30-sec',
      sector: 'SECONDARY',
      title: 'Chemistry Workbook',
      category: 'Books & Stationery',
      price: 20000,
      inventoryCount: 10,
      status: 'Active',
      isPublished: true,
      orders: [],
    },
    {
      id: 'item-sec-snack',
      schoolId: 'v30-sec',
      sector: 'SECONDARY',
      title: 'Canteen Juice',
      category: 'School Canteen & Snacks',
      price: 5000,
      inventoryCount: 20,
      status: 'Active',
      isPublished: true,
      orders: [],
    }
  );
  writeServerDB(isoDb);

  const primAdm = generateJWT({ id: 'u-v30-prim-adm', username: 'p_adm', fullName: 'Primary Admin', role: 'Headteacher', schoolId: 'v30-prim' });
  const secAdm = generateJWT({ id: 'u-v30-sec-adm', username: 's_adm', fullName: 'Secondary Bursar', role: 'Bursar', schoolId: 'v30-sec' });
  const secStu = generateJWT({ id: 'u-v30-sec-stu', username: 's_stu', fullName: 'Secondary Student', role: 'Student', schoolId: 'v30-sec' });
  const heAdm = generateJWT({ id: 'u-v30-he-adm', username: 'h_adm', fullName: 'HE Admin', role: 'Administrator', schoolId: 'v30-he' });

  const app = express();
  app.use(express.json());
  app.use(authenticateJWT);
  app.use('/api/market', marketRouter);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // V30-01: Create coupons across all 3 sectors + validation & RBAC
    const stuCreate = await api(baseUrl, 'POST', '/api/market/discounts', secStu, {
      code: 'HACK90',
      type: 'PERCENTAGE',
      value: 90,
    });
    const badPct = await api(baseUrl, 'POST', '/api/market/discounts', secAdm, {
      code: 'TOO_HIGH',
      type: 'PERCENTAGE',
      value: 95,
    });
    const badDates = await api(baseUrl, 'POST', '/api/market/discounts', secAdm, {
      code: 'BADDATES',
      type: 'FIXED',
      value: 1000,
      validFrom: '2027-02-01T00:00:00.000Z',
      expiresAt: '2027-01-01T00:00:00.000Z',
    });
    const primCreate = await api(baseUrl, 'POST', '/api/market/discounts', primAdm, {
      code: 'PRIM5',
      type: 'PERCENTAGE',
      value: 5,
      usageLimit: 10,
      description: 'Primary reading promo',
    });
    const heCreate = await api(baseUrl, 'POST', '/api/market/discounts', heAdm, {
      code: 'TVET15',
      type: 'PERCENTAGE',
      value: 15,
      usageLimit: 5,
      description: 'TVET lab discount',
    });
    const secBookCoupon = await api(baseUrl, 'POST', '/api/market/discounts', secAdm, {
      code: 'BOOKS10',
      type: 'PERCENTAGE',
      value: 10,
      usageLimit: 1,
      applicableCategories: ['Books & Stationery'],
      description: 'Single-use book promo',
    });
    const secDup = await api(baseUrl, 'POST', '/api/market/discounts', secAdm, {
      code: 'BOOKS10',
      type: 'PERCENTAGE',
      value: 10,
    });
    const futureCoupon = await api(baseUrl, 'POST', '/api/market/discounts', secAdm, {
      code: 'FUTURE20',
      type: 'PERCENTAGE',
      value: 20,
      validFrom: '2099-01-01T00:00:00.000Z',
    });
    const expiredCoupon = await api(baseUrl, 'POST', '/api/market/discounts', secAdm, {
      code: 'OLD20',
      type: 'PERCENTAGE',
      value: 20,
      expiresAt: '2020-01-01T00:00:00.000Z',
    });

    check(
      'V30-01',
      'Coupon creation works across all 3 sectors, enforces RBAC (403), dup (409), 90% cap & date order (400)',
      stuCreate.status === 403 &&
        badPct.status === 400 &&
        badDates.status === 400 &&
        primCreate.status === 201 &&
        primCreate.data?.data?.sector === 'PRIMARY' &&
        heCreate.status === 201 &&
        heCreate.data?.data?.sector === 'HIGHER_EDUCATION' &&
        secBookCoupon.status === 201 &&
        secDup.status === 409 &&
        futureCoupon.status === 201 &&
        expiredCoupon.status === 201,
      `stu=${stuCreate.status}, pct=${badPct.status}, dates=${badDates.status}, dup=${secDup.status}, sectors=${primCreate.data?.data?.sector}|${heCreate.data?.data?.sector}`
    );

    // V30-02: Category eligibility, spoofed client discount ignored, validFrom/expiresAt/usageLimit enforced
    const snackCheck = await api(baseUrl, 'POST', '/api/market/cart/validate', secStu, {
      items: [{ itemId: 'item-sec-snack', quantity: 1 }],
      discountCode: 'BOOKS10',
    });
    const futureCheck = await api(baseUrl, 'POST', '/api/market/orders/checkout', secStu, {
      buyerName: 'Buyer',
      buyerPhone: '+256700000001',
      items: [{ itemId: 'item-sec-book', quantity: 1 }],
      discountCode: 'FUTURE20',
    });
    const expiredCheck = await api(baseUrl, 'POST', '/api/market/orders/checkout', secStu, {
      buyerName: 'Buyer',
      buyerPhone: '+256700000001',
      items: [{ itemId: 'item-sec-book', quantity: 1 }],
      discountCode: 'OLD20',
    });
    const firstRedeem = await api(baseUrl, 'POST', '/api/market/orders/checkout', secStu, {
      buyerName: 'Buyer One',
      buyerPhone: '+256700000001',
      items: [
        { itemId: 'item-sec-book', quantity: 1, price: 1 }, // spoofed price ignored
        { itemId: 'item-sec-snack', quantity: 1 }, // ineligible category
      ],
      discountCode: 'BOOKS10',
      discountAmount: 999999, // spoofed discount ignored
    });
    const secondRedeem = await api(baseUrl, 'POST', '/api/market/orders/checkout', secStu, {
      buyerName: 'Buyer Two',
      buyerPhone: '+256700000002',
      items: [{ itemId: 'item-sec-book', quantity: 1 }],
      discountCode: 'BOOKS10',
    });

    // 10% of 20000 (book only, snack ineligible) = 2000
    check(
      'V30-02',
      'Checkout enforces category scope, validFrom, expiresAt, usageLimit & ignores spoofed client price/discount',
      snackCheck.data?.data?.discountAmount === 0 &&
        futureCheck.status === 400 &&
        expiredCheck.status === 400 &&
        firstRedeem.status === 201 &&
        firstRedeem.data?.data?.discountAmount === 2000 &&
        firstRedeem.data?.data?.subtotalPrice === 25000 &&
        secondRedeem.status === 400,
      `snackDisc=${snackCheck.data?.data?.discountAmount}, future=${futureCheck.status}, exp=${expiredCheck.status}, firstDisc=${firstRedeem.data?.data?.discountAmount}, sub=${firstRedeem.data?.data?.subtotalPrice}, second=${secondRedeem.status}`
    );

    // V30-03: Staff management view, student blocked from manage=true, PATCH activate/deactivate, cross-school block & audit log
    const stuManage = await api(baseUrl, 'GET', '/api/market/discounts?manage=true', secStu);
    const stuList = await api(baseUrl, 'GET', '/api/market/discounts', secStu);
    const admManage = await api(baseUrl, 'GET', '/api/market/discounts?manage=true', secAdm);
    const secCouponId = secBookCoupon.data?.data?.id;
    const crossPatch = await api(baseUrl, 'PATCH', `/api/market/discounts/${secCouponId}`, primAdm, { isActive: false });
    const deactivate = await api(baseUrl, 'PATCH', `/api/market/discounts/${secCouponId}`, secAdm, { isActive: false });
    const reactivate = await api(baseUrl, 'PATCH', `/api/market/discounts/${secCouponId}`, secAdm, { isActive: true, usageLimit: 3 });
    const updatedBooks = (await api(baseUrl, 'GET', '/api/market/discounts?manage=true', secAdm)).data?.data?.find((d: any) => d.id === secCouponId);
    const studentHasActivity = (stuList.data?.data || []).some((d: any) => Array.isArray(d.activityLog));

    check(
      'V30-03',
      'Staff manages coupons, views expired/usage/activityLog; students blocked (403); cross-tenant PATCH blocked (404)',
      stuManage.status === 403 &&
        !studentHasActivity &&
        admManage.status === 200 &&
        admManage.data?.data?.some((d: any) => d.code === 'OLD20' && d.isExpired === true) &&
        crossPatch.status === 404 &&
        deactivate.status === 200 &&
        deactivate.data?.data?.isActive === false &&
        reactivate.status === 200 &&
        reactivate.data?.data?.isActive === true &&
        updatedBooks?.usedCount === 1 &&
        updatedBooks?.usageLimit === 3 &&
        Array.isArray(updatedBooks?.activityLog) &&
        updatedBooks.activityLog.length >= 4,
      `stuManage=${stuManage.status}, stuActivity=${studentHasActivity}, crossPatch=${crossPatch.status}, used=${updatedBooks?.usedCount}/${updatedBooks?.usageLimit}, logs=${updatedBooks?.activityLog?.length}`
    );

    // V30-04: Live DB untouched
    const postHash = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');
    check(
      'V30-04',
      'Live data/schoolsoul_db.json byte-identical during V30 coupon & readiness suite',
      postHash === PRE_LIVE_HASH,
      `hashMatch=${postHash === PRE_LIVE_HASH}`
    );
  } finally {
    server.close();
    fs.rmSync(ISO_DIR, { recursive: true, force: true });
  }

  const failed = results.filter((r) => !r.passed).length;
  console.log(`=== V30.0 COUPON & READINESS SUITE: ${results.length - failed}/${results.length} PASSED, ${failed} FAILED ===`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
