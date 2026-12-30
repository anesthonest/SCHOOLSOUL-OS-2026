/**
 * SchoolSoul OS V49 — Integration Hardening, Payment Reliability,
 * AI Honesty, Comms Validation, Observability & Real Browser CDP Suite.
 * Runs 100% against an isolated temp DB copy; NEVER mutates live data/schoolsoul_db.json
 * or protected institutions (school-acceptance-1796468424301, demo-tenant-v20).
 */

import assert from 'assert';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { spawn, type ChildProcess } from 'child_process';
import express from 'express';
import {
  computeFileSha256,
  createIsolatedTestEnv,
  LIVE_DB_FILE,
} from '../server/tests/helpers/isolatedTestEnv';

const CHROME_BIN = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
const EXPECTED_BASELINE_SHA256 = process.env.EXPECTED_BASELINE_SHA256 || '0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64';

interface CheckResult {
  id: string;
  name: string;
  status: 'PASS' | 'FAIL' | 'NOT TESTED';
  detail: string;
}

class CDPClient {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void }>();
  public exceptions: string[] = [];
  public failedAssets: string[] = [];

  private constructor(ws: WebSocket) {
    this.ws = ws;
    this.ws.addEventListener('message', (ev: any) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id)!;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else p.resolve(msg.result);
        return;
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        const desc = msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'Uncaught exception';
        this.exceptions.push(String(desc).slice(0, 220));
      } else if (msg.method === 'Network.responseReceived') {
        const status = Number(msg.params?.response?.status || 0);
        const url = String(msg.params?.response?.url || '');
        if (status >= 400 && !url.includes('/api/')) {
          this.failedAssets.push(`${status}:${url}`);
        }
      }
    });
  }

  static async connect(wsUrl: string): Promise<CDPClient> {
    const ws = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('CDP open timeout')), 10000);
      ws.addEventListener('open', () => { clearTimeout(t); resolve(); });
      ws.addEventListener('error', (err) => { clearTimeout(t); reject(err); });
    });
    return new CDPClient(ws);
  }

  send(method: string, params: Record<string, any> = {}): Promise<any> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout on ${method}`));
      }, 15000);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(t); resolve(v); },
        reject: (e) => { clearTimeout(t); reject(e); },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval<T = any>(expression: string): Promise<T> {
    const res = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res?.exceptionDetails) {
      throw new Error(res.exceptionDetails?.exception?.description || res.exceptionDetails?.text || 'Eval error');
    }
    return res?.result?.value as T;
  }

  resetLogs() {
    this.exceptions = [];
    this.failedAssets = [];
  }

  close() {
    try { this.ws.close(); } catch {}
  }
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForPort(url: string, timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await sleep(200);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function run() {
  const results: CheckResult[] = [];
  const record = (id: string, name: string, status: CheckResult['status'], detail: string) => {
    results.push({ id, name, status, detail });
    console.log(`${status} [${id}] ${name} — ${detail}`);
  };

  const preHash = computeFileSha256(LIVE_DB_FILE);
  assert.strictEqual(preHash, EXPECTED_BASELINE_SHA256, `Unexpected pre-run live DB hash: ${preHash}`);

  const isolated = createIsolatedTestEnv({ prefix: 'schoolsoul-v49-suite-', copyLiveDb: true });
  let appServer: http.Server | null = null;
  let chrome: ChildProcess | null = null;
  let cdp: CDPClient | null = null;

  try {
    const storeMod = await import('../server/db/store');
    const authMod = await import('../server/middleware/authMiddleware');
    const billingMod = await import('../server/routes/billing');
    const healthMod = await import('../server/routes/health');
    const v25Mod = await import('../server/routes/v25Operations');
    const aiMod = await import('../server/routes/aiIntelligence');
    const aiSvcMod = await import('../server/services/aiProviderService');
    const mtnMod = await import('../server/services/mtnMoMoService');
    const airtelMod = await import('../server/services/airtelMoneyService');
    const pesapalMod = await import('../server/services/pesapalService');
    const bankMod = await import('../server/services/bankPaymentService');
    const objMod = await import('../server/services/objectStorageService');
    const avMod = await import('../server/services/malwareScannerService');
    const opAdapterMod = await import('../server/db/relational/operationalAdapter');
    const authRoutesMod = await import('../server/routes/auth');
    const schoolMod = await import('../server/routes/school');
    const usersMod = await import('../server/routes/users');
    const rolesMod = await import('../server/routes/roles');
    const workspaceMod = await import('../server/routes/workspace');
    const financeMod = await import('../server/routes/finance');
    const studentsMod = await import('../server/routes/students');
    const marketMod = await import('../server/routes/market');
    const storageMod = await import('../server/routes/storageV22');
    const settingsMod = await import('../server/routes/settings');
    const sectorMod = await import('../server/routes/sectorRules');
    const v306OpsMod = await import('../server/routes/v306OperationsHub');
    const coreMod = await import('../server/routes/unifiedCoreV303');

    const SEC = 'school-v49-sec';
    const OTHER = 'school-v49-other';

    storeMod.mutateServerDB((db: any) => {
      db.v17Institutions = Array.isArray(db.v17Institutions) ? db.v17Institutions : [];
      db.v17Institutions.push(
        { id: SEC, schoolId: SEC, schoolName: 'V49 Horizon Secondary', educationSector: 'SECONDARY', operatingSector: 'SECONDARY', sectorLocked: true, isDemo: false, currency: 'UGX' },
        { id: OTHER, schoolId: OTHER, schoolName: 'V49 Other College', educationSector: 'SECONDARY', operatingSector: 'SECONDARY', sectorLocked: true, isDemo: false, currency: 'UGX' }
      );
      db.users = Array.isArray(db.users) ? db.users : [];
      db.users.push(
        { id: 'u-v49-head', username: 'v49_head', fullName: 'V49 Head', role: 'Headteacher', schoolId: SEC, status: 'Active' },
        { id: 'u-v49-bursar', username: 'v49_bursar', fullName: 'V49 Bursar', role: 'Bursar', schoolId: SEC, status: 'Active' },
        { id: 'u-v49-parent', username: 'v49_parent', fullName: 'V49 Parent', role: 'Parent', schoolId: SEC, status: 'Active', linkedChildrenIds: ['stu-v49-1'] },
        { id: 'u-v49-student', username: 'v49_student', fullName: 'V49 Student', role: 'Student', schoolId: SEC, status: 'Active', matchedStudentId: 'stu-v49-1' }
      );
      db.students = Array.isArray(db.students) ? db.students : [];
      db.students.push(
        { id: 'stu-v49-1', schoolId: SEC, studentId: 'LIN-V49-1', admissionNumber: 'ADM-V49-1', fullName: 'Samuel Okello', firstName: 'Samuel', lastName: 'Okello', classGrade: 'Senior 4', status: 'Active' }
      );
    });

    const app = express();
    app.use((req, res, next) => {
      const incoming = String(req.headers['x-correlation-id'] || '').trim();
      const cid = incoming || `req-v49-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      res.setHeader('X-Correlation-Id', cid);
      next();
    });
    app.use(express.json({ limit: '15mb' }));
    app.use(authMod.authenticateJWT);
    app.use('/api', healthMod.default);
    app.use('/api/billing', billingMod.default);
    app.use('/api/payments', billingMod.default);
    app.use('/api/v25', v25Mod.default);
    app.use('/api/ai', aiMod.default);
    app.use('/api/auth', authRoutesMod.default);
    app.use('/api/school', schoolMod.default);
    app.use('/api/users', usersMod.default);
    app.use('/api/roles', rolesMod.default);
    app.use('/api/workspace', workspaceMod.workspaceRouter);
    app.use('/api/finance', financeMod.financeRouter);
    app.use('/api/students', studentsMod.default);
    app.use('/api/market', marketMod.marketRouter);
    app.use('/api/v22/storage', storageMod.default);
    app.use('/api/settings', settingsMod.default);
    app.use('/api/sector', sectorMod.sectorRouter);
    app.use('/api/v306/ops', v306OpsMod.default);
    app.use('/api/core', coreMod.default);
    app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found' }));

    const distDir = path.join(process.cwd(), 'dist');
    if (fs.existsSync(path.join(distDir, 'index.html'))) {
      app.use(express.static(distDir));
      app.use((_req, res) => res.sendFile(path.join(distDir, 'index.html')));
    }

    appServer = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const base = `http://127.0.0.1:${(appServer.address() as { port: number }).port}`;

    const mkTok = (id: string, username: string, fullName: string, role: string, schoolId: string) =>
      authMod.generateJWT({ id, username, fullName, role, schoolId });

    const tokHead = mkTok('u-v49-head', 'v49_head', 'V49 Head', 'Headteacher', SEC);
    const tokParent = mkTok('u-v49-parent', 'v49_parent', 'V49 Parent', 'Parent', SEC);
    const tokStudent = mkTok('u-v49-student', 'v49_student', 'V49 Student', 'Student', SEC);

    const reqJson = async (urlPath: string, token?: string, opts: RequestInit = {}) => {
      const res = await fetch(`${base}${urlPath}`, {
        ...opts,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          'Content-Type': 'application/json',
          ...(opts.headers || {}),
        },
      });
      const json = await res.json().catch(() => ({}));
      return { status: res.status, json, headers: res.headers };
    };

    // 1. V49 Payment Harmonization — Disabled (403), Unauthenticated (401), Unconfigured (503) — ZERO HTTP 500s
    {
      const savedTestMode = process.env.SCHOOLSOUL_TEST_MODE;
      const savedPayEnabled = process.env.PAYMENTS_ENABLED;
      const savedMtnPay = process.env.MTN_MOMO_PAYMENTS_ENABLED;
      const savedAirtelPay = process.env.AIRTEL_MONEY_PAYMENTS_ENABLED;
      try {
        process.env.SCHOOLSOUL_TEST_MODE = 'false';
        process.env.PAYMENTS_ENABLED = 'false';
        delete process.env.MTN_MOMO_PAYMENTS_ENABLED;
        delete process.env.AIRTEL_MONEY_PAYMENTS_ENABLED;
        pesapalMod.pesapalProvider.reloadConfig();
        mtnMod.mtnMoMoProvider.reloadConfig();
        airtelMod.airtelMoneyProvider.reloadConfig();

        const unauth = await reqJson('/api/payments/pesapal/order', undefined, { method: 'POST', body: '{}' });
        const pesDisabled = await reqJson('/api/payments/pesapal/order', tokHead, { method: 'POST', body: JSON.stringify({ billingCycle: 'Annual' }) });
        const mtnDisabled = await reqJson('/api/payments/mtn/initiate', tokHead, { method: 'POST', body: JSON.stringify({ amount: 50000, phone: '0772123456', ledgerScope: 'SCHOOL_FEES' }) });
        const airtelDisabled = await reqJson('/api/payments/airtel/initiate', tokHead, { method: 'POST', body: JSON.stringify({ amount: 50000, phone: '0702123456', ledgerScope: 'SCHOOL_FEES' }) });
        const flwDisabled = await reqJson('/api/payments/flutterwave/order', tokHead, { method: 'POST', body: '{}' });
        const flwVerDisabled = await reqJson('/api/payments/flutterwave/verify', tokHead, { method: 'POST', body: '{}' });
        const feeDisabled = await reqJson('/api/payments/fees/initiate', tokHead, { method: 'POST', body: JSON.stringify({ studentId: 'stu-v49-1', amount: 50000, phone: '0772123456', paymentMethod: 'MTN Mobile Money' }) });
        const mtnSandboxBlk = await reqJson('/api/payments/mtn/sandbox-test', tokHead, { method: 'POST', body: '{}' });
        const airtelSandboxBlk = await reqJson('/api/payments/airtel/sandbox-test', tokHead, { method: 'POST', body: '{}' });

        // Now enable PAYMENTS_ENABLED=true without credentials -> must return 503 PROVIDER_NOT_CONFIGURED (never 500!)
        process.env.PAYMENTS_ENABLED = 'true';
        pesapalMod.pesapalProvider.reloadConfig();
        mtnMod.mtnMoMoProvider.reloadConfig();
        airtelMod.airtelMoneyProvider.reloadConfig();

        const pesUnconf = await reqJson('/api/payments/pesapal/order', tokHead, { method: 'POST', body: JSON.stringify({ billingCycle: 'Annual' }) });
        const mtnUnconf = await reqJson('/api/payments/mtn/initiate', tokHead, { method: 'POST', body: JSON.stringify({ amount: 50000, phone: '0772123456', ledgerScope: 'SCHOOL_FEES' }) });
        const airtelUnconf = await reqJson('/api/payments/airtel/initiate', tokHead, { method: 'POST', body: JSON.stringify({ amount: 50000, phone: '0702123456', ledgerScope: 'SCHOOL_FEES' }) });

        const ok =
          unauth.status === 401 &&
          pesDisabled.status === 403 && pesDisabled.json.code === 'PAYMENTS_DISABLED' &&
          mtnDisabled.status === 403 && mtnDisabled.json.code === 'PAYMENTS_DISABLED' &&
          airtelDisabled.status === 403 && airtelDisabled.json.code === 'PAYMENTS_DISABLED' &&
          flwDisabled.status === 403 && flwDisabled.json.code === 'PAYMENTS_DISABLED' &&
          flwVerDisabled.status === 403 && flwVerDisabled.json.code === 'PAYMENTS_DISABLED' &&
          feeDisabled.status === 403 && feeDisabled.json.code === 'PAYMENTS_DISABLED' &&
          mtnSandboxBlk.status === 403 && airtelSandboxBlk.status === 403 &&
          pesUnconf.status === 503 && pesUnconf.json.code === 'PROVIDER_NOT_CONFIGURED' &&
          mtnUnconf.status === 503 && mtnUnconf.json.code === 'PROVIDER_NOT_CONFIGURED' &&
          airtelUnconf.status === 503 && airtelUnconf.json.code === 'PROVIDER_NOT_CONFIGURED';

        record(
          'V49-PAY-CONTRACT',
          'All payment providers fail closed with consistent 401/403/503 contract codes and zero HTTP 500s',
          ok ? 'PASS' : 'FAIL',
          `unauth=${unauth.status}, dis=${pesDisabled.status}/${mtnDisabled.status}/${airtelDisabled.status}/${flwDisabled.status}/${feeDisabled.status}, sbx=${mtnSandboxBlk.status}/${airtelSandboxBlk.status}, unconf=${pesUnconf.status}/${mtnUnconf.status}/${airtelUnconf.status}`
        );
      } finally {
        if (savedTestMode !== undefined) process.env.SCHOOLSOUL_TEST_MODE = savedTestMode; else delete process.env.SCHOOLSOUL_TEST_MODE;
        if (savedPayEnabled !== undefined) process.env.PAYMENTS_ENABLED = savedPayEnabled; else delete process.env.PAYMENTS_ENABLED;
        if (savedMtnPay !== undefined) process.env.MTN_MOMO_PAYMENTS_ENABLED = savedMtnPay;
        if (savedAirtelPay !== undefined) process.env.AIRTEL_MONEY_PAYMENTS_ENABLED = savedAirtelPay;
        pesapalMod.pesapalProvider.reloadConfig();
        mtnMod.mtnMoMoProvider.reloadConfig();
        airtelMod.airtelMoneyProvider.reloadConfig();
      }
    }

    // 2. Webhook HMAC verification, duplicate callback dedup, amount/currency mismatch rejection & idempotency replay
    {
      const savedMtnSec = process.env.MTN_MOMO_WEBHOOK_SECRET;
      const savedAirtelSec = process.env.AIRTEL_MONEY_WEBHOOK_SECRET;
      try {
        process.env.SCHOOLSOUL_TEST_MODE = 'true';
        process.env.MTN_MOMO_WEBHOOK_SECRET = 'test-mtn-hmac-secret-v49';
        process.env.AIRTEL_MONEY_WEBHOOK_SECRET = 'test-airtel-hmac-secret-v49';

        // Real idempotency replay check across MTN, Airtel, and Bank
        const m1 = await mtnMod.mtnMoMoProvider.createPayment({
          schoolId: SEC, invoiceId: 'inv-mtn-idem', ledgerScope: 'SCHOOL_FEES', amount: 120000, currency: 'UGX',
          customerPhone: '0772123456', customerName: 'Test Payer', description: 'V49 idem', idempotencyKey: 'idem-mtn-v49',
        });
        const m2 = await mtnMod.mtnMoMoProvider.createPayment({
          schoolId: SEC, invoiceId: 'inv-mtn-idem', ledgerScope: 'SCHOOL_FEES', amount: 120000, currency: 'UGX',
          customerPhone: '0772123456', customerName: 'Test Payer', description: 'V49 idem', idempotencyKey: 'idem-mtn-v49',
        });
        const a1 = await airtelMod.airtelMoneyProvider.createPayment({
          schoolId: SEC, invoiceId: 'inv-airtel-idem', ledgerScope: 'SCHOOL_FEES', amount: 85000, currency: 'UGX',
          customerPhone: '0702123456', customerName: 'Test Payer', description: 'V49 idem', idempotencyKey: 'idem-airtel-v49',
        });
        const a2 = await airtelMod.airtelMoneyProvider.createPayment({
          schoolId: SEC, invoiceId: 'inv-airtel-idem', ledgerScope: 'SCHOOL_FEES', amount: 85000, currency: 'UGX',
          customerPhone: '0702123456', customerName: 'Test Payer', description: 'V49 idem', idempotencyKey: 'idem-airtel-v49',
        });
        const b1 = await bankMod.bankPaymentProvider.createPayment({
          schoolId: SEC, invoiceId: 'inv-bank-idem', ledgerScope: 'SCHOOL_FEES', amount: 250000, currency: 'UGX',
          customerName: 'Test Payer', description: 'V49 bank idem', idempotencyKey: 'idem-bank-v49',
        });
        const b2 = await bankMod.bankPaymentProvider.createPayment({
          schoolId: SEC, invoiceId: 'inv-bank-idem', ledgerScope: 'SCHOOL_FEES', amount: 250000, currency: 'UGX',
          customerName: 'Test Payer', description: 'V49 bank idem', idempotencyKey: 'idem-bank-v49',
        });

        // Unsigned / tampered webhook rejected
        const mNoSig = await mtnMod.mtnMoMoProvider.handleWebhook({}, { externalId: m1.merchantReference, status: 'SUCCESSFUL' });
        const mBadSig = await mtnMod.mtnMoMoProvider.handleWebhook({ 'x-mtn-signature': 'deadbeef' }, { externalId: m1.merchantReference, status: 'SUCCESSFUL' });

        // Amount mismatch rejected even with valid signature
        const badAmtBody = { externalId: m1.merchantReference, status: 'SUCCESSFUL', amount: 1 };
        const badAmtSig = crypto.createHmac('sha256', 'test-mtn-hmac-secret-v49').update(JSON.stringify(badAmtBody)).digest('hex');
        const mBadAmt = await mtnMod.mtnMoMoProvider.handleWebhook({ 'x-mtn-signature': badAmtSig }, badAmtBody);

        // Valid signed callback confirms once; duplicate replay ignored
        const goodBody = { externalId: m1.merchantReference, status: 'SUCCESSFUL', amount: 120000, currency: 'UGX', financialTransactionId: 'FIN-MTN-V49' };
        const goodSig = crypto.createHmac('sha256', 'test-mtn-hmac-secret-v49').update(JSON.stringify(goodBody)).digest('hex');
        const mGood = await mtnMod.mtnMoMoProvider.handleWebhook({ 'x-mtn-signature': goodSig }, goodBody);
        const mDup = await mtnMod.mtnMoMoProvider.handleWebhook({ 'x-mtn-signature': goodSig }, goodBody);

        // Airtel unsigned rejected; valid signed succeeds + dup ignored
        const aNoSig = await airtelMod.airtelMoneyProvider.handleWebhook({}, { transaction: { id: a1.merchantReference, status: 'TS' } });
        const aBody = { transaction: { id: a1.merchantReference, status: 'TS', amount: 85000, currency: 'UGX', airtel_money_id: 'FIN-AIR-V49' } };
        const aSig = crypto.createHmac('sha256', 'test-airtel-hmac-secret-v49').update(JSON.stringify(aBody)).digest('hex');
        const aGood = await airtelMod.airtelMoneyProvider.handleWebhook({ 'x-airtel-signature': aSig }, aBody);
        const aDup = await airtelMod.airtelMoneyProvider.handleWebhook({ 'x-airtel-signature': aSig }, aBody);

        const ok =
          m1.merchantReference === m2.merchantReference && Boolean(m2.isIdempotentReplay) &&
          a1.merchantReference === a2.merchantReference && Boolean(a2.isIdempotentReplay) &&
          b1.merchantReference === b2.merchantReference && Boolean(b2.isIdempotentReplay) &&
          !mNoSig.signatureValid && !mBadSig.signatureValid &&
          !mBadAmt.handled &&
          mGood.handled && mGood.status === 'SUCCESS' && mDup.isDuplicate === true &&
          !aNoSig.signatureValid &&
          aGood.handled && aGood.status === 'SUCCESS' && aDup.isDuplicate === true;

        record(
          'V49-PAY-WEBHOOK-IDEM',
          'Idempotency replays deduplicate across MTN/Airtel/Bank; webhooks enforce HMAC, amount match & replay dedup',
          ok ? 'PASS' : 'FAIL',
          `idem=${m2.isIdempotentReplay}/${a2.isIdempotentReplay}/${b2.isIdempotentReplay}, mNoSig=${mNoSig.signatureValid}, mBadAmt=${mBadAmt.handled}, mDup=${mDup.isDuplicate}, aNoSig=${aNoSig.signatureValid}, aDup=${aDup.isDuplicate}`
        );
      } finally {
        if (savedMtnSec !== undefined) process.env.MTN_MOMO_WEBHOOK_SECRET = savedMtnSec; else delete process.env.MTN_MOMO_WEBHOOK_SECRET;
        if (savedAirtelSec !== undefined) process.env.AIRTEL_MONEY_WEBHOOK_SECRET = savedAirtelSec; else delete process.env.AIRTEL_MONEY_WEBHOOK_SECRET;
      }
    }

    // 3. Enhanced Reconciliation & Strict 3-Ledger Separation
    {
      const preRec = await reqJson('/api/billing/reconciliation', tokHead, { method: 'POST', body: '{}' });
      const preBl = preRec.json.byLedger || {};
      const preFees = Number(preBl.SCHOOL_FEES?.settledAmount || 0);
      const preMarket = Number(preBl.SCHOOL_MARKET?.settledAmount || 0);
      const preSaas = Number(preBl.SAAS_SUBSCRIPTION?.settledAmount || 0);
      storeMod.mutateServerDB((db: any) => {
        db.paymentRecords = Array.isArray(db.paymentRecords) ? db.paymentRecords : [];
        const oldDate = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
        db.paymentRecords.push(
          { id: 'pr-v49-1', schoolId: SEC, ledgerScope: 'SCHOOL_FEES', status: 'COMPLETED', amount: 300000, currency: 'UGX', merchantReference: 'DUP-REF-V49', receiptNumber: 'RCPT-1' },
          { id: 'pr-v49-2', schoolId: SEC, ledgerScope: 'SCHOOL_FEES', status: 'COMPLETED', amount: 300000, expectedAmount: 350000, currency: 'UGX', merchantReference: 'DUP-REF-V49' },
          { id: 'pr-v49-3', schoolId: SEC, ledgerScope: 'SCHOOL_MARKET', status: 'COMPLETED', amount: 50000, currency: 'UGX', merchantReference: 'MKT-REF-V49', receiptNumber: 'RCPT-M1' },
          { id: 'pr-v49-4', schoolId: SEC, ledgerScope: 'SAAS_SUBSCRIPTION', status: 'COMPLETED', amount: 295000, currency: 'UGX', merchantReference: 'SUB-REF-V49', receiptNumber: 'RCPT-S1' },
          { id: 'pr-v49-5', schoolId: SEC, ledgerScope: 'SCHOOL_FEES', status: 'PENDING', amount: 100000, currency: 'UGX', merchantReference: 'OLD-REF-V49', createdAt: oldDate },
          { id: 'pr-v49-6', schoolId: SEC, ledgerScope: 'SCHOOL_FEES', status: 'REVERSED', amount: 20000, currency: 'UGX', merchantReference: 'REV-REF-V49' },
          { id: 'pr-v49-7', schoolId: SEC, ledgerScope: 'SCHOOL_FEES', status: 'REFUNDED', amount: 10000, currency: 'UGX', merchantReference: 'RFD-REF-V49' }
        );
      });
      const rec = await reqJson('/api/billing/reconciliation', tokHead, { method: 'POST', body: '{}' });
      const s = rec.json.summary || {};
      const bl = rec.json.byLedger || {};
      const dFees = Number(bl.SCHOOL_FEES?.settledAmount || 0) - preFees;
      const dMarket = Number(bl.SCHOOL_MARKET?.settledAmount || 0) - preMarket;
      const dSaas = Number(bl.SAAS_SUBSCRIPTION?.settledAmount || 0) - preSaas;
      const ok =
        preRec.status === 200 &&
        rec.status === 200 &&
        s.duplicateReferencesCount >= 1 &&
        s.amountOrCurrencyMismatchCount >= 1 &&
        s.delayedPendingCount >= 1 &&
        s.reversedCount >= 1 &&
        s.refundedCount >= 1 &&
        s.status === 'RECONCILIATION_REQUIRED' &&
        dFees === 600000 &&
        dMarket === 50000 &&
        dSaas === 295000 &&
        (rec.json.unmatchedQueue || []).length >= 1;
      record(
        'V49-RECON-01',
        'Reconciliation separates 3 ledgers, catches duplicates, mismatches, delayed pending, reversals, refunds & unmatched queue',
        ok ? 'PASS' : 'FAIL',
        `status=${s.status}, dup=${s.duplicateReferencesCount}, mis=${s.amountOrCurrencyMismatchCount}, delay=${s.delayedPendingCount}, rev=${s.reversedCount}, rfd=${s.refundedCount}, deltas=${dFees}/${dMarket}/${dSaas}, pre=${preFees}/${preMarket}/${preSaas}`
      );
    }

    // 4. Communications Validation, Idempotency, Retry Policy & Honest States
    {
      const badEmail = await reqJson('/api/v25/communications/send', tokHead, {
        method: 'POST',
        body: JSON.stringify({ channel: 'EMAIL', recipientContact: 'not-an-email', messageBody: 'Hi' }),
      });
      const badPhone = await reqJson('/api/v25/communications/send', tokHead, {
        method: 'POST',
        body: JSON.stringify({ channel: 'SMS', recipientContact: '123', messageBody: 'Hi' }),
      });
      const send1 = await reqJson('/api/v25/communications/send', tokHead, {
        method: 'POST',
        body: JSON.stringify({ channel: 'SMS', recipientContact: '+256772111222', messageBody: 'V49 reminder', idempotencyKey: 'comm-idem-v49' }),
      });
      const send2 = await reqJson('/api/v25/communications/send', tokHead, {
        method: 'POST',
        body: JSON.stringify({ channel: 'SMS', recipientContact: '+256772111222', messageBody: 'V49 reminder', idempotencyKey: 'comm-idem-v49' }),
      });
      const cid = send1.json.message?.id;
      const r1 = await reqJson(`/api/v25/communications/${cid}/retry`, tokHead, { method: 'POST' });
      const r2 = await reqJson(`/api/v25/communications/${cid}/retry`, tokHead, { method: 'POST' });
      const r3 = await reqJson(`/api/v25/communications/${cid}/retry`, tokHead, { method: 'POST' });
      const r4 = await reqJson(`/api/v25/communications/${cid}/retry`, tokHead, { method: 'POST' });
      record(
        'V49-COMMS-01',
        'Communications validate recipients, dedup via idempotencyKey, enforce maxRetries=3 & never fake delivery',
        badEmail.status === 400 && badPhone.status === 400 &&
        send1.status === 201 && send1.json.deliveryStatus === 'PROVIDER_NOT_CONFIGURED' &&
        send2.status === 200 && send2.json.isIdempotentReplay === true &&
        r1.status === 200 && r2.status === 200 && r3.status === 200 && r4.status === 409
          ? 'PASS' : 'FAIL',
        `bad=${badEmail.status}/${badPhone.status}, send=${send1.status}(${send1.json.deliveryStatus}), replay=${send2.status}(${send2.json.isIdempotentReplay}), retries=${r1.status}/${r2.status}/${r3.status}/${r4.status}`
      );
    }

    // 5. Gemini AI Honesty, Secret/PII Minimization & Tenant Name Isolation
    {
      const min = aiSvcMod.minimizePromptContext('Email a@b.com password=SuperSecret123! phone +256772999888 card 4111-1111-1111-1111\nsafeguarding: private note');
      const savedKey = process.env.GEMINI_API_KEY;
      try {
        delete process.env.GEMINI_API_KEY;
        const aiRes = await reqJson('/api/ai/query', tokHead, {
          method: 'POST',
          body: JSON.stringify({ prompt: 'Summarize V49 attendance and password=LeakMePlease' }),
        });
        const usageLogs = ((storeMod.readServerDB() as any).aiUsageLogs || []).filter((l: any) => l.schoolId === SEC);
        const latestLog = usageLogs[0];
        const noPromptLeak = latestLog && !JSON.stringify(latestLog).includes('LeakMePlease');
        const usesOwnSchool = String(aiRes.json.text || '').includes('V49 Horizon Secondary');
        const ok =
          !min.sanitized.includes('SuperSecret123') &&
          !min.sanitized.includes('a@b.com') &&
          !min.sanitized.includes('4111') &&
          !min.sanitized.toLowerCase().includes('safeguarding') &&
          aiRes.status === 200 &&
          aiRes.json.responseClassification === 'RULE_BASED_RESPONSE' &&
          aiRes.json.aiGenerated === false &&
          aiRes.json.piiMinimized === true &&
          aiRes.json.redactedFieldsCount >= 1 &&
          usesOwnSchool &&
          Boolean(latestLog?.promptSha256) &&
          Boolean(noPromptLeak);
        record(
          'V49-AI-HONEST',
          'AI classifies RULE_BASED_RESPONSE honestly, scopes institution name per tenant, redacts secrets/PII & logs metadata only',
          ok ? 'PASS' : 'FAIL',
          `class=${aiRes.json.responseClassification}, aiGen=${aiRes.json.aiGenerated}, ownSchool=${usesOwnSchool}, redacted=${aiRes.json.redactedFieldsCount}, noPromptLeak=${noPromptLeak}`
        );
      } finally {
        if (savedKey !== undefined) process.env.GEMINI_API_KEY = savedKey;
      }
    }

    // 6. Observability, Correlation IDs, Provider Health & PG Fail-Closed Readiness
    {
      const pubH = await reqJson('/api/health');
      const unauthProv = await reqJson('/api/health/providers');
      const authProv = await reqJson('/api/health/providers', tokHead);
      const cid = authProv.headers.get('x-correlation-id');
      const objStatus = objMod.getObjectStorageStatus();
      const avStatus = avMod.getMalwareScannerStatus();

      let pgFailClosed = false;
      const savedEng = process.env.STORAGE_ENGINE;
      const savedDbUrl = process.env.DATABASE_URL;
      try {
        process.env.STORAGE_ENGINE = 'postgres';
        delete process.env.DATABASE_URL;
        opAdapterMod.resolveOperationalPgExecutor();
      } catch (e: any) {
        pgFailClosed = e?.code === 'POSTGRES_REQUIRED_UNAVAILABLE';
      } finally {
        if (savedEng !== undefined) process.env.STORAGE_ENGINE = savedEng; else delete process.env.STORAGE_ENGINE;
        if (savedDbUrl !== undefined) process.env.DATABASE_URL = savedDbUrl;
      }

      const ok =
        pubH.status === 200 && !pubH.json.stats && !pubH.json.memory &&
        unauthProv.status === 401 &&
        authProv.status === 200 &&
        Boolean(cid) &&
        objStatus.backend === 'LOCAL_DURABLE_DISK' && objStatus.durableCloud === false &&
        avStatus.configured === false &&
        pgFailClosed;
      record(
        'V49-INFRA-OBS',
        'Health/provider diagnostics secured, correlation IDs echoed, PG fails closed without JSON fallback & storage/AV stay honest',
        ok ? 'PASS' : 'FAIL',
        `pubClean=${!pubH.json.stats}, provAuth=${unauthProv.status}/${authProv.status}, cid=${Boolean(cid)}, obj=${objStatus.backend}, avCfg=${avStatus.configured}, pgFailClosed=${pgFailClosed}`
      );
    }

    // 7. Real Headless Chromium CDP Browser Verification (Desktop & Mobile)
    if (!fs.existsSync(CHROME_BIN) || !fs.existsSync(path.join(distDir, 'index.html'))) {
      record('V49-BRW-00', 'Headless Chromium CDP browser verification', 'NOT TESTED', `chrome=${fs.existsSync(CHROME_BIN)}, dist=${fs.existsSync(path.join(distDir, 'index.html'))}`);
    } else {
      const debugPort = 9600 + Math.floor(Math.random() * 350);
      chrome = spawn(
        CHROME_BIN,
        ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', `--remote-debugging-port=${debugPort}`, '--window-size=1280,800', 'about:blank'],
        { stdio: 'ignore' }
      );
      await waitForPort(`http://127.0.0.1:${debugPort}/json/version`, 15000);
      const listRes = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      const targets: any[] = await listRes.json();
      let pageTarget = targets.find((t) => t.type === 'page');
      if (!pageTarget) {
        const created = await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' });
        pageTarget = await created.json();
      }
      cdp = await CDPClient.connect(pageTarget.webSocketDebuggerUrl);
      await cdp.send('Page.enable');
      await cdp.send('Runtime.enable');
      await cdp.send('Network.enable');

      const isoUrl = `${base}/`;
      const loadSession = async (userObj: any, token: string, width = 1280, height = 800, mobile = false) => {
        await cdp!.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
        await cdp!.send('Page.navigate', { url: isoUrl });
        await sleep(400);
        await cdp!.eval(`(() => {
          localStorage.clear(); sessionStorage.clear();
          localStorage.setItem('schoolsoul_user', ${JSON.stringify(JSON.stringify(userObj))});
          localStorage.setItem('schoolsoul_token', ${JSON.stringify(token)});
          localStorage.setItem('schoolsoul_user_role', ${JSON.stringify(userObj.role)});
          localStorage.setItem('schoolsoul_user_id', ${JSON.stringify(userObj.id)});
          localStorage.setItem('schoolsoul_user_name', ${JSON.stringify(userObj.fullName)});
          localStorage.setItem('schoolsoul_active_school_id', ${JSON.stringify(userObj.schoolId)});
        })()`);
        cdp!.resetLogs();
        await cdp!.send('Page.navigate', { url: isoUrl });
        await sleep(2300);
      };

      const clickNav = async (patterns: string[]): Promise<string | null> => {
        return cdp!.eval<string | null>(`(async () => {
          const pats = ${JSON.stringify(patterns)};
          const tryClick = () => {
            const els = Array.from(document.querySelectorAll('button, a, [role="button"]'));
            for (const p of pats) {
              const re = new RegExp(p, 'i');
              const hit = els.find((el) => {
                const t = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
                const r = el.getBoundingClientRect();
                return t.length > 0 && t.length < 64 && re.test(t) && r.width > 0 && r.height > 0;
              });
              if (hit) { hit.scrollIntoView({ block: 'center' }); hit.click(); return (hit.innerText || '').replace(/\\s+/g, ' ').trim(); }
            }
            return null;
          };
          let found = tryClick();
          if (found) return found;
          const headers = Array.from(document.querySelectorAll('aside button, nav button'));
          for (const h of headers) {
            const t = (h.innerText || '').trim();
            if (/^LEVEL|ANALYTICS|ACADEMIC|FINANCE|STUDENT|SYSTEM|OPERATIONS|MARKET|COMMUNITY|SETTINGS|SUBSCRIPTION|BILLING|COMMUNICATION|DIAGNOSTIC/i.test(t)) {
              h.click();
              await new Promise((r) => setTimeout(r, 100));
              found = tryClick();
              if (found) return found;
            }
          }
          return null;
        })()`);
      };

      await loadSession({ id: 'u-v49-head', username: 'v49_head', fullName: 'V49 Head', role: 'Headteacher', schoolId: SEC }, tokHead);
      const targetsToWalk = [
        { k: 'fees', p: ['student fee accounts', 'fee accounts'] },
        { k: 'billing', p: ['billing', 'subscription'] },
        { k: 'market', p: ['school market', 'marketplace'] },
        { k: 'ai', p: ['school intelligence', 'ai intelligence', 'intelligence hub'] },
        { k: 'settings', p: ['school settings', 'settings'] },
      ];
      const visited: string[] = [];
      for (const t of targetsToWalk) {
        const hit = await clickNav(t.p);
        if (hit) {
          await sleep(750);
          visited.push(`${t.k}:${hit}`);
        }
      }
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await sleep(500);
      const mob = await cdp.eval<{ scrollW: number; innerW: number }>(`({ scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth })`);
      record(
        'V49-BRW-ADMIN',
        'Headteacher navigates Fees, Billing, Market, Intelligence & Settings on desktop and mobile with zero errors/overflow',
        visited.length >= 3 && cdp.exceptions.length === 0 && mob.scrollW <= mob.innerW + 2 ? 'PASS' : 'FAIL',
        `visited=${visited.length}[${visited.join(', ')}], mob=${mob.scrollW}/${mob.innerW}, ex=${cdp.exceptions.length}`
      );

      await loadSession({ id: 'u-v49-parent', username: 'v49_parent', fullName: 'V49 Parent', role: 'Parent', schoolId: SEC }, tokParent);
      const pText = await cdp.eval<string>(`(document.body?.innerText || '').trim()`);
      const pEx = cdp.exceptions.length;
      await loadSession({ id: 'u-v49-student', username: 'v49_student', fullName: 'V49 Student', role: 'Student', schoolId: SEC }, tokStudent);
      const sText = await cdp.eval<string>(`(document.body?.innerText || '').trim()`);
      const sEx = cdp.exceptions.length;
      record(
        'V49-BRW-PORTALS',
        'Parent and Student Portals render cleanly with zero uncaught errors',
        pText.length > 50 && sText.length > 50 && pEx === 0 && sEx === 0 ? 'PASS' : 'FAIL',
        `parent=${pText.length}(ex=${pEx}), student=${sText.length}(ex=${sEx})`
      );
    }

    // 8. Protected institutions check
    {
      const dbNow = storeMod.readServerDB() as any;
      const insts = dbNow.v17Institutions || [];
      const p1 = insts.find((i: any) => i.id === 'school-acceptance-1796468424301');
      const p2 = insts.find((i: any) => i.id === 'demo-tenant-v20');
      const safe = (!p1 || (p1.educationSector || p1.sector) === 'SECONDARY') && (!p2 || (p2.educationSector || p2.sector) === 'SECONDARY');
      record('V49-GOV-01', 'Protected institutions remain SECONDARY and untouched', safe ? 'PASS' : 'FAIL', `p1=${p1?.educationSector || p1?.sector || 'absent'}, p2=${p2?.educationSector || p2?.sector || 'absent'}`);
    }
  } finally {
    cdp?.close();
    chrome?.kill();
    if (appServer) await new Promise<void>((r) => appServer!.close(() => r()));
    isolated.cleanup();
  }

  const postHash = computeFileSha256(LIVE_DB_FILE);
  record('V49-SAFE-01', 'Live data/schoolsoul_db.json SHA-256 unchanged after V49 suite', postHash === EXPECTED_BASELINE_SHA256 ? 'PASS' : 'FAIL', `postHash=${postHash}`);

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  const notTested = results.filter((r) => r.status === 'NOT TESTED').length;
  console.log(`\n=== V49 INTEGRATION HARDENING & RELIABILITY SUITE: ${passed}/${results.length} PASS (${failed} FAIL, ${notTested} NOT TESTED) ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('V49 suite crashed:', err);
  process.exit(1);
});
