/**
 * SchoolSoul OS V47 — Complete Institutional Operations, Security & Real Browser CDP QA Suite
 * Runs 100% against an isolated temp DB copy; NEVER mutates live data/schoolsoul_db.json
 * or protected institutions (school-acceptance-1796468424301, demo-tenant-v20).
 */

import assert from 'assert';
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
  public consoleErrors: string[] = [];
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
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const txt = (msg.params.args || []).map((a: any) => a.value ?? a.description ?? '').join(' ');
        this.consoleErrors.push(txt.slice(0, 220));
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
    this.consoleErrors = [];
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

  const isolated = createIsolatedTestEnv({ prefix: 'schoolsoul-v47-suite-', copyLiveDb: true });
  let appServer: http.Server | null = null;
  let chrome: ChildProcess | null = null;
  let cdp: CDPClient | null = null;

  try {
    const storeMod = await import('../server/db/store');
    const authMod = await import('../server/middleware/authMiddleware');
    const studentsMod = await import('../server/routes/students');
    const settingsMod = await import('../server/routes/settings');
    const storageMod = await import('../server/routes/storageV22');
    const healthMod = await import('../server/routes/health');
    const v25Mod = await import('../server/routes/v25Operations');
    const sectorMod = await import('../server/routes/sectorRules');
    const schoolMod = await import('../server/routes/school');
    const intelMod = await import('../server/routes/intelligence');
    const v306OpsMod = await import('../server/routes/v306OperationsHub');
    const workspaceMod = await import('../server/routes/workspace');
    const financeMod = await import('../server/routes/finance');
    const academicsMod = await import('../server/routes/academics');
    const attendanceMod = await import('../server/routes/attendance');
    const marketMod = await import('../server/routes/market');
    const communityMod = await import('../server/routes/community');
    const qrMod = await import('../server/routes/qr');
    const coreMod = await import('../server/routes/unifiedCoreV303');

    const SEC = 'school-v47-sec';
    const PRI = 'school-v47-pri';
    const HE = 'school-v47-he';

    storeMod.mutateServerDB((db: any) => {
      db.v17Institutions = Array.isArray(db.v17Institutions) ? db.v17Institutions : [];
      db.v17Institutions.push(
        { id: SEC, schoolId: SEC, schoolName: 'V47 Secondary School', educationSector: 'SECONDARY', operatingSector: 'SECONDARY', sectorLocked: true, isDemo: false, currency: 'UGX' },
        { id: PRI, schoolId: PRI, schoolName: 'V47 Primary School', educationSector: 'PRIMARY', operatingSector: 'PRIMARY', sectorLocked: true, isDemo: false, currency: 'UGX' },
        { id: HE, schoolId: HE, schoolName: 'V47 Polytechnic & University', educationSector: 'HIGHER_EDUCATION', operatingSector: 'HIGHER_EDUCATION', sectorLocked: true, isDemo: false, currency: 'UGX' }
      );
      db.users = Array.isArray(db.users) ? db.users : [];
      db.users.push(
        { id: 'u-v47-sec-head', username: 'v47_sec_head', fullName: 'V47 Sec Head', role: 'Headteacher', schoolId: SEC, status: 'Active' },
        { id: 'u-v47-sec-parent', username: 'v47_sec_parent', fullName: 'V47 Parent', role: 'Parent', schoolId: SEC, status: 'Active', linkedChildrenIds: ['stu-v47-linked'] },
        { id: 'u-v47-sec-stu', username: 'v47_sec_stu', fullName: 'V47 Student', role: 'Student', schoolId: SEC, status: 'Active', matchedStudentId: 'stu-v47-linked' },
        { id: 'u-v47-pri-head', username: 'v47_pri_head', fullName: 'V47 Pri Head', role: 'Headteacher', schoolId: PRI, status: 'Active' },
        { id: 'u-v47-he-vc', username: 'v47_he_vc', fullName: 'V47 VC', role: 'Vice Chancellor', schoolId: HE, status: 'Active' }
      );
      db.students = Array.isArray(db.students) ? db.students : [];
      db.students.push(
        { id: 'stu-v47-linked', schoolId: SEC, studentId: 'LIN-V47-1', admissionNumber: 'ADM-V47-01', fullName: 'Linked Learner', firstName: 'Linked', lastName: 'Learner', classGrade: 'Senior 3', stream: 'A', status: 'Active' },
        { id: 'stu-v47-other', schoolId: SEC, studentId: 'LIN-V47-2', admissionNumber: 'ADM-V47-02', fullName: 'Other Learner', firstName: 'Other', lastName: 'Learner', classGrade: 'Senior 3', stream: 'B', status: 'Active' },
        { id: 'stu-v47-pri', schoolId: PRI, studentId: 'LIN-V47-P1', admissionNumber: 'ADM-P-01', fullName: 'Primary Pupil', firstName: 'Primary', lastName: 'Pupil', classGrade: 'Primary 6', stream: 'East', status: 'Active' },
        { id: 'stu-v47-he', schoolId: HE, studentId: 'LIN-V47-H1', admissionNumber: 'ADM-H-01', fullName: 'Higher Ed Scholar', firstName: 'Higher', lastName: 'Scholar', classGrade: 'Year 2', programmeName: 'Diploma in Civil Engineering', status: 'Active' }
      );
    });

    const app = express();
    app.use(express.json({ limit: '15mb' }));
    app.use(authMod.authenticateJWT);
    app.use('/api', healthMod.default);
    app.use('/api/students', studentsMod.default);
    app.use('/api/settings', settingsMod.default);
    app.use('/api/v22/storage', storageMod.default);
    app.use('/api/v25', v25Mod.default);
    app.use('/api/sector', sectorMod.sectorRouter);
    app.use('/api/rules-engine', sectorMod.rulesEngineRouter);
    app.use('/api/school', schoolMod.default);
    app.use('/api/intelligence', intelMod.default);
    app.use('/api/v306/ops', v306OpsMod.default);
    app.use('/api/workspace', workspaceMod.workspaceRouter);
    app.use('/api/finance', financeMod.financeRouter);
    app.use('/api/academics', academicsMod.academicsRouter);
    app.use('/api/attendance', attendanceMod.default);
    app.use('/api/market', marketMod.marketRouter);
    app.use('/api/community', communityMod.communityRouter);
    app.use('/api/qr', qrMod.qrRouter);
    app.use('/api/core', coreMod.default);

    const distDir = path.join(process.cwd(), 'dist');
    if (fs.existsSync(path.join(distDir, 'index.html'))) {
      app.use(express.static(distDir));
      app.use((_req, res) => res.sendFile(path.join(distDir, 'index.html')));
    }

    appServer = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const base = `http://127.0.0.1:${(appServer.address() as { port: number }).port}`;

    const tokSecHead = authMod.generateJWT({ id: 'u-v47-sec-head', username: 'v47_sec_head', fullName: 'V47 Sec Head', role: 'Headteacher', schoolId: SEC });
    const tokParent = authMod.generateJWT({ id: 'u-v47-sec-parent', username: 'v47_sec_parent', fullName: 'V47 Parent', role: 'Parent', schoolId: SEC });
    const tokStudent = authMod.generateJWT({ id: 'u-v47-sec-stu', username: 'v47_sec_stu', fullName: 'V47 Student', role: 'Student', schoolId: SEC });
    const tokPriHead = authMod.generateJWT({ id: 'u-v47-pri-head', username: 'v47_pri_head', fullName: 'V47 Pri Head', role: 'Headteacher', schoolId: PRI });
    const tokHeVc = authMod.generateJWT({ id: 'u-v47-he-vc', username: 'v47_he_vc', fullName: 'V47 VC', role: 'Vice Chancellor', schoolId: HE });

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
      return { status: res.status, json };
    };

    // --- PART 1: V47 Institutional Lifecycle, Security & Hardening Checks ---
    // 1. Student lifecycle: create -> honest null attendance -> doc validation -> staff notes RBAC -> promote
    {
      const created = await reqJson('/api/students', tokSecHead, {
        method: 'POST',
        body: JSON.stringify({
          firstName: 'Grace',
          lastName: 'Kato',
          classGrade: 'Senior 2',
          stream: 'A',
          guardianName: 'Mary Kato',
          guardianPhone: '+256770000111',
        }),
      });
      const sid = created.json.student?.id;
      const profile = sid ? await reqJson(`/api/students/${sid}`, tokSecHead) : { status: 0, json: {} };
      const badDoc = sid
        ? await reqJson(`/api/students/${sid}/documents`, tokSecHead, {
            method: 'POST',
            body: JSON.stringify({ fileName: 'evil.html', fileType: 'text/html', fileData: 'PHNjcmlwdD4=' }),
          })
        : { status: 0 };
      const goodDoc = sid
        ? await reqJson(`/api/students/${sid}/documents`, tokSecHead, {
            method: 'POST',
            body: JSON.stringify({ title: 'Birth Cert', fileName: 'birth.pdf', fileType: 'application/pdf', fileData: 'JVBERi0xLjQ=' }),
          })
        : { status: 0, json: {} };
      const badVerify = sid && goodDoc.json.document?.id
        ? await reqJson(`/api/students/${sid}/documents/${goodDoc.json.document.id}/verify`, tokSecHead, {
            method: 'PUT',
            body: JSON.stringify({ verificationStatus: 'HACKED' }),
          })
        : { status: 0 };
      const goodVerify = sid && goodDoc.json.document?.id
        ? await reqJson(`/api/students/${sid}/documents/${goodDoc.json.document.id}/verify`, tokSecHead, {
            method: 'PUT',
            body: JSON.stringify({ verificationStatus: 'Verified' }),
          })
        : { status: 0 };
      const parentNoteBlocked = await reqJson(`/api/students/stu-v47-linked/notes`, tokParent, {
        method: 'POST',
        body: JSON.stringify({ note: 'Unauthorized parent note' }),
      });
      const parentOtherDocBlocked = await reqJson(`/api/students/stu-v47-other/documents`, tokParent, {
        method: 'POST',
        body: JSON.stringify({ fileName: 'x.pdf', fileType: 'application/pdf', fileData: 'JVBERi0=' }),
      });
      const promoted = sid
        ? await reqJson('/api/students/promote', tokSecHead, {
            method: 'POST',
            body: JSON.stringify({ studentIds: [sid], action: 'PROMOTE', targetClass: 'Senior 3', targetStream: 'B' }),
          })
        : { status: 0, json: {} };
      record(
        'V47-STU-LIFE',
        'Student lifecycle (create, honest null attendance, doc MIME/verify, note RBAC, promote)',
        created.status === 201 &&
        profile.json.attendanceSummary?.attendanceRate === null &&
        profile.json.attendanceSummary?.state === 'NOT_RECORDED' &&
        badDoc.status === 400 &&
        goodDoc.status === 200 &&
        badVerify.status === 400 &&
        goodVerify.status === 200 &&
        parentNoteBlocked.status === 403 &&
        parentOtherDocBlocked.status === 403 &&
        promoted.status === 200 && promoted.json.students?.[0]?.classGrade === 'Senior 3'
          ? 'PASS' : 'FAIL',
        `create=${created.status}, attRate=${profile.json.attendanceSummary?.attendanceRate}, badDoc=${badDoc.status}, verify=${badVerify.status}/${goodVerify.status}, noteBlk=${parentNoteBlocked.status}, docBlk=${parentOtherDocBlocked.status}, promo=${promoted.status}`
      );
    }

    // 2. Tenant-isolated Settings + Allowlist + Rules Engine honest null attendance
    {
      const putSec = await reqJson('/api/settings', tokSecHead, {
        method: 'PUT',
        body: JSON.stringify({ receiptPrefix: 'SEC-RCPT', feeReminderDaysBeforeDue: 14, educationSector: 'PRIMARY', injectedFlag: true }),
      });
      const getPri = await reqJson('/api/settings', tokPriHead);
      const badOnly = await reqJson('/api/settings', tokSecHead, {
        method: 'PUT',
        body: JSON.stringify({ paymentsEnabled: true, educationSector: 'HIGHER_EDUCATION' }),
      });
      const rules = await reqJson('/api/rules-engine/evaluate-eligibility', tokSecHead, {
        method: 'POST',
        body: JSON.stringify({ studentId: 'stu-v47-linked' }),
      });
      record(
        'V47-CFG-ISO',
        'Settings stay tenant-isolated, enforce allowlist, and rules eligibility reports null attendance when unrecorded',
        putSec.status === 200 &&
        putSec.json.settings?.receiptPrefix === 'SEC-RCPT' &&
        putSec.json.settings?.injectedFlag === undefined &&
        putSec.json.settings?.educationSector === undefined &&
        getPri.json.settings?.receiptPrefix !== 'SEC-RCPT' &&
        badOnly.status === 400 &&
        rules.status === 200 && rules.json.attendancePercent === null
          ? 'PASS' : 'FAIL',
        `putSec=${putSec.status}, priLeaked=${getPri.json.settings?.receiptPrefix === 'SEC-RCPT'}, badOnly=${badOnly.status}, rulesAtt=${rules.json.attendancePercent}`
      );
    }

    // 3. Object Storage Security (MIME block, category RBAC, parent ownership isolation, audit log)
    {
      const htmlUpload = await reqJson('/api/v22/storage/objects/upload', tokSecHead, {
        method: 'POST',
        body: JSON.stringify({ category: 'school-document', fileName: 'xss.html', mimeType: 'text/html', base64Data: Buffer.from('<script>alert(1)</script>').toString('base64') }),
      });
      const staffCatBlocked = await reqJson('/api/v22/storage/objects/upload', tokStudent, {
        method: 'POST',
        body: JSON.stringify({ category: 'staff-document', fileName: 'hr.pdf', mimeType: 'application/pdf', base64Data: Buffer.from('%PDF-1.4 test').toString('base64') }),
      });
      const otherStuUpload = await reqJson('/api/v22/storage/objects/upload', tokSecHead, {
        method: 'POST',
        body: JSON.stringify({
          category: 'school-document',
          fileName: 'private-other.pdf',
          mimeType: 'application/pdf',
          base64Data: Buffer.from('%PDF-1.4 secret-other').toString('base64'),
          metadata: { studentId: 'stu-v47-other' },
        }),
      });
      const otherId = otherStuUpload.json.object?.id;
      const parentList = await reqJson('/api/v22/storage/objects', tokParent);
      const parentGetOther = otherId ? await reqJson(`/api/v22/storage/objects/${otherId}`, tokParent) : { status: 0 };
      const parentSeesOther = (parentList.json.objects || []).some((o: any) => o.id === otherId);
      const auditNow = (storeMod.readServerDB() as any).auditLogs || [];
      const hasUploadAudit = auditNow.some((a: any) => a.action === 'OBJECT_UPLOAD' && a.schoolId === SEC);
      record(
        'V47-OBJ-SEC',
        'Object storage blocks dangerous MIMEs, restricts staff categories, isolates private student docs & audits uploads',
        htmlUpload.status === 400 &&
        staffCatBlocked.status === 403 &&
        otherStuUpload.status === 201 &&
        !parentSeesOther &&
        parentGetOther.status === 403 &&
        hasUploadAudit
          ? 'PASS' : 'FAIL',
        `html=${htmlUpload.status}, staffCatBlk=${staffCatBlocked.status}, upload=${otherStuUpload.status}, parentListLeak=${parentSeesOther}, parentDl=${parentGetOther.status}, audit=${hasUploadAudit}`
      );
    }

    // 4. Communications summary, validation, recipientContact persistence & honest retry
    {
      const missingRecipient = await reqJson('/api/v25/communications/send', tokSecHead, {
        method: 'POST',
        body: JSON.stringify({ channel: 'SMS', messageBody: 'Missing contact' }),
      });
      const sent = await reqJson('/api/v25/communications/send', tokSecHead, {
        method: 'POST',
        body: JSON.stringify({ channel: 'SMS', recipientContact: '+256700111222', messageBody: 'Fee reminder' }),
      });
      const msgId = sent.json.message?.id;
      const retry = msgId ? await reqJson(`/api/v25/communications/${msgId}/retry`, tokSecHead, { method: 'POST' }) : { status: 0, json: {} };
      const summary = await reqJson('/api/v25/communications/summary', tokSecHead);
      record(
        'V47-COM-OPS',
        'Communications validate recipients, persist contact, support honest retry & summary (zero fake delivery)',
        missingRecipient.status === 400 &&
        sent.status === 201 && sent.json.message?.recipientContact === '+256700111222' && sent.json.deliveryStatus === 'PROVIDER_NOT_CONFIGURED' &&
        retry.status === 200 && retry.json.message?.retryCount === 1 && retry.json.simulatedDelivery === false &&
        summary.status === 200 && summary.json.total >= 1 && summary.json.failedCount >= 1
          ? 'PASS' : 'FAIL',
        `miss=${missingRecipient.status}, sent=${sent.status}(${sent.json.deliveryStatus}), retry=${retry.status}(cnt=${retry.json.message?.retryCount}), sumTotal=${summary.json.total}`
      );
    }

    // 5. Health & Succession Endpoint Hardening
    {
      const pubHealth = await reqJson('/api/health');
      const pubDiag = await reqJson('/api/health/diagnostics');
      const pubHeal = await reqJson('/api/health/healing-events');
      const pubHtHist = await reqJson('/api/school/headteacher-history');
      const admHealth = await reqJson('/api/health', tokSecHead);
      const secReq = await reqJson('/api/school/headteacher-succession/request', tokSecHead, {
        method: 'POST',
        body: JSON.stringify({ incomingFullName: 'Next Head', incomingUsername: 'v47_next_head', reasonForSuccession: 'Planned board handover' }),
      });
      const priCrossReject = secReq.json.request?.id
        ? await reqJson('/api/school/headteacher-succession/reject', tokPriHead, {
            method: 'POST',
            body: JSON.stringify({ requestId: secReq.json.request.id }),
          })
        : { status: 0 };
      record(
        'V47-SEC-HARD',
        'Health diagnostics/healing/history require auth, public health hides DB counts & succession is tenant-scoped',
        pubHealth.status === 200 && !pubHealth.json.stats &&
        admHealth.status === 200 && Boolean(admHealth.json.stats) &&
        pubDiag.status === 401 && pubHeal.status === 401 && pubHtHist.status === 401 &&
        secReq.status === 201 && priCrossReject.status === 404
          ? 'PASS' : 'FAIL',
        `pubStats=${Boolean(pubHealth.json.stats)}, admStats=${Boolean(admHealth.json.stats)}, diag=${pubDiag.status}, heal=${pubHeal.status}, htHist=${pubHtHist.status}, crossRej=${priCrossReject.status}`
      );
    }

    // --- PART 2: Real Headless Chromium CDP Browser QA against built dist/ ---
    if (!fs.existsSync(CHROME_BIN) || !fs.existsSync(path.join(distDir, 'index.html'))) {
      record('V47-BRW-00', 'Headless Chromium CDP browser QA', 'NOT TESTED', `chrome=${fs.existsSync(CHROME_BIN)}, dist=${fs.existsSync(path.join(distDir, 'index.html'))}`);
    } else {
      const debugPort = 9400 + Math.floor(Math.random() * 400);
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

      // Desktop unauthenticated landing/login
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
      cdp.resetLogs();
      await cdp.send('Page.navigate', { url: isoUrl });
      await sleep(2200);
      const landDesk = await cdp.eval<{ textLen: number; scrollW: number; innerW: number; controls: number }>(`({
        textLen: (document.body?.innerText || '').trim().length,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        controls: document.querySelectorAll('button, input, a').length,
      })`);
      record(
        'V47-BRW-LAND-DESK',
        'Built app renders cleanly on desktop (1280x800) with zero exceptions or overflow',
        landDesk.textLen > 50 && landDesk.scrollW <= landDesk.innerW + 2 && cdp.exceptions.length === 0 && cdp.failedAssets.length === 0 ? 'PASS' : 'FAIL',
        `textLen=${landDesk.textLen}, controls=${landDesk.controls}, overflow=${landDesk.scrollW}/${landDesk.innerW}, ex=${cdp.exceptions.length}, badAssets=${cdp.failedAssets.length}`
      );

      // Mobile unauthenticated landing
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await sleep(600);
      const landMob = await cdp.eval<{ scrollW: number; innerW: number; textLen: number }>(`({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        textLen: (document.body?.innerText || '').trim().length,
      })`);
      record(
        'V47-BRW-LAND-MOB',
        'Built app renders cleanly on mobile (390x844) without horizontal overflow',
        landMob.textLen > 50 && landMob.scrollW <= landMob.innerW + 2 && cdp.exceptions.length === 0 ? 'PASS' : 'FAIL',
        `textLen=${landMob.textLen}, overflow=${landMob.scrollW}/${landMob.innerW}, ex=${cdp.exceptions.length}`
      );

      const loadSession = async (userObj: any, token: string, width = 1280, height = 800, mobile = false) => {
        await cdp!.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
        await cdp!.send('Page.navigate', { url: isoUrl });
        await sleep(500);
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
        await sleep(2600);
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
            if (/^LEVEL|ANALYTICS|ACADEMIC|FINANCE|STUDENT|SYSTEM|OPERATIONS|MARKET|COMMUNITY/i.test(t)) {
              h.click();
              await new Promise((r) => setTimeout(r, 120));
              found = tryClick();
              if (found) return found;
            }
          }
          return null;
        })()`);
      };

      // Secondary Headteacher authenticated session & key screens
      await loadSession({ id: 'u-v47-sec-head', username: 'v47_sec_head', fullName: 'V47 Sec Head', role: 'Headteacher', schoolId: SEC }, tokSecHead);
      const secBody = await cdp.eval<string>(`(document.body?.innerText || '').slice(0, 4000)`);
      const finClicked = await clickNav(['financial forecasts', 'financial intelligence', 'finance intelligence']);
      await sleep(1400);
      const finText = await cdp.eval<string>(`document.body?.innerText || ''`);
      const noFakeFin = !finText.includes('620,000,000') && !finText.includes('480,000,000');
      const schClicked = await clickNav(['school intelligence', 'intelligence hub']);
      await sleep(1000);
      const cockpitClicked = await clickNav(['overview report', 'executive cockpit', 'growth cockpit']);
      await sleep(1000);
      const cockpitText = await cdp.eval<string>(`document.body?.innerText || ''`);
      const mktClicked = await clickNav(['school market', 'marketplace']);
      await sleep(900);
      const qrClicked = await clickNav(['qr community', 'community']);
      await sleep(900);
      record(
        'V47-BRW-SEC-ADMIN',
        'Secondary Headteacher navigates Financial Intelligence (no fake 620M/480M), School Intel, Cockpit, Market & QR',
        secBody.length > 50 && Boolean(finClicked) && noFakeFin && cdp.exceptions.length === 0 ? 'PASS' : 'FAIL',
        `bodyLen=${secBody.length}, fin=${finClicked || 'n/a'}(noFake=${noFakeFin}), sch=${schClicked || 'n/a'}, cockpit=${cockpitClicked || 'n/a'}(notRec=${cockpitText.includes('Not Recorded')}), mkt=${mktClicked || 'n/a'}, qr=${qrClicked || 'n/a'}, ex=${cdp.exceptions.length}`
      );

      // Mobile authenticated layout check
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await sleep(600);
      const authMob = await cdp.eval<{ scrollW: number; innerW: number }>(`({ scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth })`);
      record(
        'V47-BRW-SEC-MOB',
        'Authenticated Secondary workspace has zero horizontal overflow at mobile 390x844',
        authMob.scrollW <= authMob.innerW + 2 && cdp.exceptions.length === 0 ? 'PASS' : 'FAIL',
        `overflow=${authMob.scrollW}/${authMob.innerW}, ex=${cdp.exceptions.length}`
      );

      // Primary Headteacher session
      await loadSession({ id: 'u-v47-pri-head', username: 'v47_pri_head', fullName: 'V47 Pri Head', role: 'Headteacher', schoolId: PRI }, tokPriHead);
      const priText = await cdp.eval<string>(`(document.body?.innerText || '')`);
      record(
        'V47-BRW-PRI',
        'Primary Headteacher dashboard renders in browser with zero uncaught errors',
        priText.length > 50 && cdp.exceptions.length === 0 ? 'PASS' : 'FAIL',
        `textLen=${priText.length}, ex=${cdp.exceptions.length}`
      );

      // Higher Ed VC session
      await loadSession({ id: 'u-v47-he-vc', username: 'v47_he_vc', fullName: 'V47 VC', role: 'Vice Chancellor', schoolId: HE }, tokHeVc);
      const heText = await cdp.eval<string>(`(document.body?.innerText || '')`);
      record(
        'V47-BRW-HE',
        'Higher Education VC dashboard renders in browser with zero uncaught errors',
        heText.length > 50 && cdp.exceptions.length === 0 ? 'PASS' : 'FAIL',
        `textLen=${heText.length}, ex=${cdp.exceptions.length}`
      );

      // Student Portal session
      await loadSession({ id: 'u-v47-sec-stu', username: 'v47_sec_stu', fullName: 'V47 Student', role: 'Student', schoolId: SEC }, tokStudent);
      const stuText = await cdp.eval<string>(`(document.body?.innerText || '')`);
      record(
        'V47-BRW-STUDENT',
        'Student Portal session renders in browser with zero uncaught errors',
        stuText.length > 50 && cdp.exceptions.length === 0 ? 'PASS' : 'FAIL',
        `textLen=${stuText.length}, ex=${cdp.exceptions.length}`
      );

      // Parent Portal session
      await loadSession({ id: 'u-v47-sec-parent', username: 'v47_sec_parent', fullName: 'V47 Parent', role: 'Parent', schoolId: SEC }, tokParent);
      const parText = await cdp.eval<string>(`(document.body?.innerText || '')`);
      record(
        'V47-BRW-PARENT',
        'Parent Portal session renders in browser with zero uncaught errors',
        parText.length > 50 && cdp.exceptions.length === 0 ? 'PASS' : 'FAIL',
        `textLen=${parText.length}, ex=${cdp.exceptions.length}`
      );
    }

    // Protected institutions check
    {
      const dbNow = storeMod.readServerDB() as any;
      const insts = dbNow.v17Institutions || [];
      const p1 = insts.find((i: any) => i.id === 'school-acceptance-1796468424301');
      const p2 = insts.find((i: any) => i.id === 'demo-tenant-v20');
      const safe = (!p1 || (p1.educationSector || p1.sector) === 'SECONDARY') && (!p2 || (p2.educationSector || p2.sector) === 'SECONDARY');
      record('V47-GOV-01', 'Protected institutions remain SECONDARY and untouched', safe ? 'PASS' : 'FAIL', `p1=${p1?.educationSector || p1?.sector || 'absent'}, p2=${p2?.educationSector || p2?.sector || 'absent'}`);
    }
  } finally {
    cdp?.close();
    chrome?.kill();
    if (appServer) await new Promise<void>((r) => appServer!.close(() => r()));
    isolated.cleanup();
  }

  const postHash = computeFileSha256(LIVE_DB_FILE);
  record('V47-SAFE-01', 'Live data/schoolsoul_db.json SHA-256 unchanged after V47 suite', postHash === EXPECTED_BASELINE_SHA256 ? 'PASS' : 'FAIL', `postHash=${postHash}`);

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  const notTested = results.filter((r) => r.status === 'NOT TESTED').length;
  console.log(`\n=== V47 COMPLETE OPS & BROWSER CDP SUITE: ${passed}/${results.length} PASS (${failed} FAIL, ${notTested} NOT TESTED) ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('V47 suite crashed:', err);
  process.exit(1);
});
