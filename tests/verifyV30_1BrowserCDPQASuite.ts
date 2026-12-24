/**
 * SchoolSoul OS — V30.1 Real Headless Chromium CDP Browser QA Suite
 * Uses installed /ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell
 * and Node 22 native globalThis.WebSocket over CDP.
 *
 * - Read-only checks against live http://127.0.0.1:3000/ (desktop 1280x800 + mobile 390x844 + offline mode)
 * - Authenticated interactive click-through checks against an isolated temp server backed by a temp copy
 *   of data/schoolsoul_db.json serving the built dist/ SPA (NEVER mutates live data/schoolsoul_db.json).
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import { spawn, type ChildProcess } from 'child_process';
import express from 'express';

const CHROME_BIN = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
const LIVE_URL = 'http://127.0.0.1:3000/';
const LIVE_DB_FILE = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
const PRE_LIVE_HASH = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');

interface CheckResult {
  id: string;
  scope: string;
  name: string;
  status: 'PASS' | 'FAIL' | 'NOT TESTED';
  details: string;
}

class CDPClient {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void }>();
  public consoleErrors: string[] = [];
  public exceptions: string[] = [];
  public failedRequests: Array<{ url: string; status: number; type?: string }> = [];
  public requestsById = new Map<string, string>();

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
        this.exceptions.push(String(desc).slice(0, 240));
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const txt = (msg.params.args || []).map((a: any) => a.value ?? a.description ?? '').join(' ');
        this.consoleErrors.push(txt.slice(0, 240));
      } else if (msg.method === 'Network.requestWillBeSent') {
        this.requestsById.set(msg.params.requestId, msg.params.request?.url || '');
      } else if (msg.method === 'Network.responseReceived') {
        const status = Number(msg.params?.response?.status || 0);
        const url = String(msg.params?.response?.url || '');
        if (status >= 400) {
          this.failedRequests.push({ url, status, type: msg.params?.type });
        }
      }
    });
  }

  static async connect(wsUrl: string): Promise<CDPClient> {
    const ws = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('CDP WebSocket open timeout')), 10000);
      ws.addEventListener('open', () => {
        clearTimeout(t);
        resolve();
      });
      ws.addEventListener('error', (err) => {
        clearTimeout(t);
        reject(err);
      });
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
        resolve: (v) => {
          clearTimeout(t);
          resolve(v);
        },
        reject: (e) => {
          clearTimeout(t);
          reject(e);
        },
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
    this.consoleErrors = [];
    this.exceptions = [];
    this.failedRequests = [];
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

async function waitForPort(url: string, timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  const results: CheckResult[] = [];
  const record = (id: string, scope: string, name: string, status: CheckResult['status'], details: string) => {
    results.push({ id, scope, name, status, details });
    console.log(`${status} [${id}] (${scope}) ${name} — ${details}`);
  };

  if (!fs.existsSync(CHROME_BIN)) {
    record('CDP-00', 'SETUP', 'Chromium binary available', 'NOT TESTED', `Missing ${CHROME_BIN}`);
    process.exit(1);
  }

  const debugPort = 9333 + Math.floor(Math.random() * 500);
  const chrome: ChildProcess = spawn(
    CHROME_BIN,
    [
      '--headless',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      `--remote-debugging-port=${debugPort}`,
      '--window-size=1280,800',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  // Isolated temp server serving dist/ + real API routers
  const ISO_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolsoul-v301-cdp-'));
  fs.copyFileSync(LIVE_DB_FILE, path.join(ISO_DIR, 'schoolsoul_db.json'));
  process.env.SCHOOLSOUL_DATA_DIR = ISO_DIR;

  let isoServer: http.Server | null = null;
  let cdp: CDPClient | null = null;

  try {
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

    // --- PART 1: Live port-3000 Read-Only Desktop (1280x800) ---
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    cdp.resetLogs();
    await cdp.send('Page.navigate', { url: LIVE_URL });
    // Wait up to 18s for Vite cold-transform + React mount
    let deskTextLen = 0;
    for (let i = 0; i < 36; i++) {
      deskTextLen = await cdp.eval<number>(`(document.body?.innerText || '').trim().length`).catch(() => 0);
      if (deskTextLen > 20) break;
      await sleep(500);
    }
    const deskMetrics = await cdp.eval<{
      title: string;
      textLen: number;
      rootHtmlLen: number;
      scrollW: number;
      innerW: number;
      hasInputs: number;
      legacyKeys: string[];
    }>(`(() => {
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) || '';
        if (/^schoolsoul_market_(listings|orders|cart|wishlist|reviews|analytics|settings)$/i.test(k)) keys.push(k);
      }
      return {
        title: document.title,
        textLen: (document.body?.innerText || '').trim().length,
        rootHtmlLen: (document.getElementById('root')?.innerHTML || '').length,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        hasInputs: document.querySelectorAll('input, button').length,
        legacyKeys: keys,
      };
    })()`);
    const liveDeskBadStatic = cdp.failedRequests.filter(
      (r) => r.url.startsWith(LIVE_URL) && !r.url.includes('/api/') && r.status >= 400
    );
    const deskFatal = cdp.exceptions.length === 0 && liveDeskBadStatic.length === 0;
    record(
      'CDP-01',
      'LIVE_DESKTOP',
      'Live port-3000 renders cleanly at 1280x800 with zero uncaught errors & zero legacy market keys',
      deskFatal && deskMetrics.textLen > 20 && deskMetrics.legacyKeys.length === 0 && deskMetrics.scrollW <= deskMetrics.innerW + 2
        ? 'PASS'
        : 'FAIL',
      `title="${deskMetrics.title}", textLen=${deskMetrics.textLen}, rootHtml=${deskMetrics.rootHtmlLen}, controls=${deskMetrics.hasInputs}, overflow=${deskMetrics.scrollW}/${deskMetrics.innerW}, exceptions=${cdp.exceptions.length}, badAssets=${liveDeskBadStatic.length}, consoleErr=${cdp.consoleErrors.length}, legacyKeys=${deskMetrics.legacyKeys.length}${cdp.exceptions.length ? ' ex=' + cdp.exceptions[0].slice(0, 120) : ''}${cdp.consoleErrors.length ? ' ce=' + cdp.consoleErrors[0].slice(0, 120) : ''}`
    );

    // --- PART 2: Live port-3000 Read-Only Mobile (390x844) ---
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    cdp.resetLogs();
    await sleep(800);
    const mobMetrics = await cdp.eval<{ scrollW: number; innerW: number; textLen: number }>(
      `({ scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth, textLen: (document.body?.innerText || '').trim().length })`
    );
    record(
      'CDP-02',
      'LIVE_MOBILE',
      'Live port-3000 renders cleanly at mobile 390x844 without horizontal overflow',
      mobMetrics.textLen > 20 && mobMetrics.scrollW <= mobMetrics.innerW + 2 && cdp.exceptions.length === 0 ? 'PASS' : 'FAIL',
      `textLen=${mobMetrics.textLen}, overflow=${mobMetrics.scrollW}/${mobMetrics.innerW}, exceptions=${cdp.exceptions.length}`
    );

    // --- PART 3: Offline Simulation ---
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await sleep(400);
    const offlineState = await cdp.eval<{ onLine: boolean; textLen: number }>(
      `(() => { window.dispatchEvent(new Event('offline')); return { onLine: navigator.onLine, textLen: (document.body?.innerText || '').trim().length }; })()`
    );
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await cdp.eval(`window.dispatchEvent(new Event('online'));`);
    await sleep(300);
    record(
      'CDP-03',
      'LIVE_OFFLINE',
      'Browser handles offline transition cleanly without crashing UI',
      offlineState.textLen > 20 && cdp.exceptions.length === 0 ? 'PASS' : 'FAIL',
      `navigator.onLine=${offlineState.onLine}, textLen=${offlineState.textLen}, exceptions=${cdp.exceptions.length}`
    );

    // --- PART 4: Isolated Authenticated Click-Through (Real Built dist/ + Real Routers) ---
    const distDir = path.join(process.cwd(), 'dist');
    if (!fs.existsSync(path.join(distDir, 'index.html'))) {
      record('CDP-04', 'ISO_AUTH', 'Authenticated click-through against dist/', 'NOT TESTED', 'dist/index.html missing');
    } else {
      const { readServerDB, writeServerDB } = await import('../server/db/store');
      const { authenticateJWT, generateJWT } = await import('../server/middleware/authMiddleware');
      const { marketRouter } = await import('../server/routes/market');
      const { communityRouter } = await import('../server/routes/community');
      const { qrRouter } = await import('../server/routes/qr');
      const { financeRouter } = await import('../server/routes/finance');
      const { default: studentsRouter } = await import('../server/routes/students');
      const { staffRouter } = await import('../server/routes/staff');
      const { academicsRouter } = await import('../server/routes/academics');
      const { default: attendanceRouter } = await import('../server/routes/attendance');
      const { sectorRouter, rulesEngineRouter } = await import('../server/routes/sectorRules');
      const { default: schoolRouter } = await import('../server/routes/school');
      const { default: authRouter } = await import('../server/routes/auth');
      const { default: unifiedCoreRouter } = await import('../server/routes/unifiedCoreV303');

      const isoDb = readServerDB();
      isoDb.v17Institutions = isoDb.v17Institutions || [];
      isoDb.v17Institutions.push({
        id: 'cdp-sec-inst',
        name: 'CDP Isolated Secondary',
        schoolName: 'CDP Isolated Secondary',
        sector: 'SECONDARY',
        operatingSector: 'SECONDARY',
        educationSector: 'SECONDARY',
        sectorLocked: true,
        status: 'ACTIVE',
      });
      isoDb.users = isoDb.users || [];
      const staffUser = {
        id: 'cdp-u-adm',
        username: 'cdp_admin',
        fullName: 'CDP Test Admin',
        role: 'Administrator',
        schoolId: 'cdp-sec-inst',
        status: 'Active',
        permissions: ['*'],
      };
      const studentUser = {
        id: 'cdp-u-stu',
        username: 'cdp_student',
        fullName: 'CDP Test Student',
        role: 'Student',
        schoolId: 'cdp-sec-inst',
        status: 'Active',
        studentId: 'cdp-stu-1',
      };
      isoDb.users.push(staffUser, studentUser);
      isoDb.students = isoDb.students || [];
      isoDb.students.push({
        id: 'cdp-stu-1',
        schoolId: 'cdp-sec-inst',
        firstName: 'CDP',
        lastName: 'Learner',
        classGrade: 'S.3',
        stream: 'A',
        status: 'Active',
        admissionNumber: 'CDP-001',
      });
      writeServerDB(isoDb);

      const app = express();
      app.use(express.json({ limit: '5mb' }));
      app.get('/api/health', (_req, res) => res.json({ status: 'ok', version: '29.0.0-RC1' }));
      app.use('/api/auth', authRouter);
      app.use('/api/school', authenticateJWT, schoolRouter);
      app.use('/api/sector', authenticateJWT, sectorRouter);
      app.use('/api/rules', authenticateJWT, rulesEngineRouter);
      app.use('/api/students', authenticateJWT, studentsRouter);
      app.use('/api/staff', authenticateJWT, staffRouter);
      app.use('/api/academics', authenticateJWT, academicsRouter);
      app.use('/api/attendance', authenticateJWT, attendanceRouter);
      app.use('/api/finance', authenticateJWT, financeRouter);
      app.use('/api/market', authenticateJWT, marketRouter);
      app.use('/api/community', authenticateJWT, communityRouter);
      app.use('/api/qr', authenticateJWT, qrRouter);
      app.use('/api/core', authenticateJWT, unifiedCoreRouter);
      app.use(express.static(distDir));
      app.use((_req, res) => res.sendFile(path.join(distDir, 'index.html')));

      isoServer = app.listen(0, '127.0.0.1');
      await new Promise<void>((r) => isoServer!.once('listening', r));
      const isoPort = (isoServer.address() as any).port;
      const isoUrl = `http://127.0.0.1:${isoPort}/`;

      const staffToken = generateJWT({
        id: staffUser.id,
        username: staffUser.username,
        fullName: staffUser.fullName,
        role: staffUser.role,
        schoolId: staffUser.schoolId,
      });
      const studentToken = generateJWT({
        id: studentUser.id,
        username: studentUser.username,
        fullName: studentUser.fullName,
        role: studentUser.role,
        schoolId: studentUser.schoolId,
      });

      // Helper to load authenticated session into isolated origin
      const loadSession = async (userObj: any, token: string) => {
        await cdp!.send('Page.navigate', { url: isoUrl });
        await sleep(500);
        await cdp!.eval(`(() => {
          localStorage.clear();
          sessionStorage.clear();
          localStorage.setItem('schoolsoul_user', ${JSON.stringify(JSON.stringify(userObj))});
          localStorage.setItem('schoolsoul_token', ${JSON.stringify(token)});
          localStorage.setItem('schoolsoul_user_role', ${JSON.stringify(userObj.role)});
          localStorage.setItem('schoolsoul_user_id', ${JSON.stringify(userObj.id)});
          localStorage.setItem('schoolsoul_user_name', ${JSON.stringify(userObj.fullName)});
          localStorage.setItem('schoolsoul_active_school_id', ${JSON.stringify(userObj.schoolId)});
        })()`);
        cdp!.resetLogs();
        await cdp!.send('Page.navigate', { url: isoUrl });
        await sleep(3000);
      };

      const clickNavByText = async (patterns: string[], levelHint?: string): Promise<string | null> => {
        return cdp!.eval<string | null>(`(async () => {
          const pats = ${JSON.stringify(patterns)};
          const tryClick = () => {
            const els = Array.from(document.querySelectorAll('button, a, [role="button"]'));
            for (const pat of pats) {
              const re = new RegExp(pat, 'i');
              const hit = els.find((el) => {
                const txt = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
                const rect = el.getBoundingClientRect();
                return txt.length > 0 && txt.length < 60 && re.test(txt) && rect.width > 0 && rect.height > 0;
              });
              if (hit) {
                hit.scrollIntoView({ block: 'center' });
                hit.click();
                return (hit.innerText || hit.textContent || '').replace(/\\s+/g, ' ').trim();
              }
            }
            return null;
          };
          let found = tryClick();
          if (found) return found;
          // Try expanding matching sidebar level header or all collapsed level headers
          const headers = Array.from(document.querySelectorAll('aside button, nav button')).filter((b) => {
            const t = (b.innerText || b.textContent || '').trim();
            return /LEVEL\\s+\\d+/i.test(t) ${levelHint ? `&& /${levelHint}/i.test(t)` : ''};
          });
          for (const h of headers) {
            h.click();
            await new Promise((r) => setTimeout(r, 150));
            found = tryClick();
            if (found) return found;
          }
          // Try opening mobile/collapsed sidebar menu if any
          const menuBtn = document.querySelector('button[aria-label*="menu" i], button[aria-label*="sidebar" i]');
          if (menuBtn) { menuBtn.click(); await new Promise((r) => setTimeout(r, 250)); }
          return tryClick();
        })()`);
      };

      // Staff Authenticated Flow
      await loadSession(staffUser, staffToken);
      const staffBoot = await cdp.eval<{ textLen: number; bodySample: string; hasLegacy: boolean; hasCoreStrip: boolean; coreStripText: string }>(`(() => {
        const legacy = Object.keys(localStorage).some((k) => /^schoolsoul_market_(listings|orders|cart|wishlist)$/i.test(k));
        const strip = document.getElementById('dashboard-v303-unified-core-strip');
        return {
          textLen: (document.body?.innerText || '').trim().length,
          bodySample: (document.body?.innerText || '').replace(/\\s+/g, ' ').slice(0, 120),
          hasLegacy: legacy,
          hasCoreStrip: !!strip,
          coreStripText: (strip?.innerText || '').replace(/\\s+/g, ' ').slice(0, 100),
        };
      })()`);
      record(
        'CDP-04',
        'ISO_AUTH_STAFF',
        'Authenticated Administrator loads dashboard & V30.3 Unified Operations Strip cleanly',
        staffBoot.textLen > 50 && !staffBoot.hasLegacy && staffBoot.hasCoreStrip && cdp.exceptions.length === 0 ? 'PASS' : 'FAIL',
        `textLen=${staffBoot.textLen}, coreStrip=${staffBoot.hasCoreStrip}, exceptions=${cdp.exceptions.length}, legacyKeys=${staffBoot.hasLegacy}, strip="${staffBoot.coreStripText.slice(0, 70)}"`
      );

      // Visit School Market as Staff & check Coupons tab
      const clickedMkt = await clickNavByText(['School Market & Canteen', 'Student Marketplace', 'School Market'], 'LEVEL\\s+8');
      await sleep(2200);
      const mktStaffCheck = await cdp.eval<{ hasCouponsTab: boolean; bodyHasCouponUI: boolean; bodySample: string }>(`(async () => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const couponBtn = buttons.find((b) => /coupons/i.test((b.innerText || '').trim()) && (b.innerText || '').trim().length < 25);
        let bodyHasCouponUI = false;
        if (couponBtn) {
          couponBtn.click();
          await new Promise((r) => setTimeout(r, 700));
          bodyHasCouponUI = /coupon|discount|create|promo/i.test(document.body?.innerText || '');
        }
        const navDump = Array.from(document.querySelectorAll('aside button, nav button')).slice(0, 12).map((b) => (b.innerText || '').replace(/\\s+/g, ' ').trim()).filter(Boolean).join('|');
        return { hasCouponsTab: !!couponBtn, bodyHasCouponUI, bodySample: navDump.slice(0, 140) };
      })()`);
      record(
        'CDP-05',
        'ISO_AUTH_STAFF',
        'Staff navigates to School Market and sees Coupons management tab',
        clickedMkt && mktStaffCheck.hasCouponsTab && mktStaffCheck.bodyHasCouponUI && cdp.exceptions.length === 0 ? 'PASS' : 'FAIL',
        `nav="${clickedMkt}", couponsTab=${mktStaffCheck.hasCouponsTab}, couponUI=${mktStaffCheck.bodyHasCouponUI}, exceptions=${cdp.exceptions.length}, sidebar="${mktStaffCheck.bodySample}"`
      );

      // Visit Students + Finance + Community as Staff
      const clickedStu = await clickNavByText(['^Students$', 'Pupils', 'Student Passport'], 'LEVEL\\s+2');
      await sleep(1200);
      const clickedFin = await clickNavByText(['Finance', 'Fees'], 'LEVEL\\s+8');
      await sleep(1200);
      const clickedComm = await clickNavByText(['Digital Community Hub', 'Community'], 'LEVEL\\s+7');
      await sleep(1200);
      const staffNavExceptions = cdp.exceptions.length;
      record(
        'CDP-06',
        'ISO_AUTH_STAFF',
        'Staff clicks across Students, Finance, and Community views without uncaught JS crashes',
        staffNavExceptions === 0 && Boolean(clickedStu) && Boolean(clickedFin) && Boolean(clickedComm) ? 'PASS' : 'FAIL',
        `students="${clickedStu}", finance="${clickedFin}", community="${clickedComm}", exceptions=${staffNavExceptions}`
      );

      // Student Authenticated Flow: verify Coupons tab is hidden for Student
      await loadSession(studentUser, studentToken);
      const clickedStuMkt = await clickNavByText(['School Market & Canteen', 'Student Marketplace', 'School Market'], 'LEVEL\\s+8');
      await sleep(2000);
      const stuCouponCheck = await cdp.eval<{ hasCouponsTab: boolean; scopedKeys: string[]; legacyKeys: string[] }>(`(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const couponBtn = buttons.find((b) => /coupons/i.test((b.innerText || '').trim()) && (b.innerText || '').trim().length < 25);
        const scoped = Object.keys(localStorage).filter((k) => k.startsWith('schoolsoul_mkt_v2:'));
        const legacy = Object.keys(localStorage).filter((k) => /^schoolsoul_market_(listings|orders|cart|wishlist|reviews|analytics|settings)$/i.test(k));
        return { hasCouponsTab: !!couponBtn, scopedKeys: scoped, legacyKeys: legacy };
      })()`);
      record(
        'CDP-07',
        'ISO_AUTH_STUDENT',
        'Student Market hides Coupons management tab and uses scoped v2 cache keys only',
        Boolean(clickedStuMkt) && !stuCouponCheck.hasCouponsTab && stuCouponCheck.legacyKeys.length === 0 && cdp.exceptions.length === 0 ? 'PASS' : 'FAIL',
        `nav="${clickedStuMkt}", couponsTabHidden=${!stuCouponCheck.hasCouponsTab}, scopedKeys=${stuCouponCheck.scopedKeys.length}, legacyKeys=${stuCouponCheck.legacyKeys.length}, exceptions=${cdp.exceptions.length}`
      );
    }

    // --- PART 5: Live DB Preservation Check ---
    const postHash = crypto.createHash('sha256').update(fs.readFileSync(LIVE_DB_FILE)).digest('hex');
    record(
      'CDP-08',
      'DATA_INTEGRITY',
      'Live data/schoolsoul_db.json remained byte-identical during headless Chromium QA',
      postHash === PRE_LIVE_HASH ? 'PASS' : 'FAIL',
      `hashMatch=${postHash === PRE_LIVE_HASH}`
    );
  } finally {
    if (cdp) cdp.close();
    if (isoServer) isoServer.close();
    try {
      chrome.kill('SIGKILL');
    } catch {}
    fs.rmSync(ISO_DIR, { recursive: true, force: true });
  }

  const failed = results.filter((r) => r.status === 'FAIL').length;
  const passed = results.filter((r) => r.status === 'PASS').length;
  console.log(`=== V30.1 HEADLESS CHROMIUM CDP QA SUITE: ${passed}/${results.length} PASSED, ${failed} FAILED ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
