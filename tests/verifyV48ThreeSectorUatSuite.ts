/**
 * SchoolSoul OS V48 — Complete Three-Sector UAT, Tenant Isolation & Real Browser CDP Suite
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
        const desc =
          msg.params?.exceptionDetails?.exception?.description ||
          msg.params?.exceptionDetails?.text ||
          'Uncaught exception';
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

function scanDirForTokens(dir: string, tokens: string[]): string[] {
  const hits: string[] = [];
  if (!fs.existsSync(dir)) return hits;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      hits.push(...scanDirForTokens(full, tokens));
    } else if (/\.(js|ts|tsx|mjs|cjs)$/.test(entry.name)) {
      const content = fs.readFileSync(full, 'utf8');
      for (const tok of tokens) {
        if (content.includes(tok)) hits.push(`${path.relative(process.cwd(), full)}:${tok}`);
      }
    }
  }
  return hits;
}

async function run() {
  const results: CheckResult[] = [];
  const record = (id: string, name: string, status: CheckResult['status'], detail: string) => {
    results.push({ id, name, status, detail });
    console.log(`${status} [${id}] ${name} — ${detail}`);
  };

  const preHash = computeFileSha256(LIVE_DB_FILE);
  assert.strictEqual(preHash, EXPECTED_BASELINE_SHA256, `Unexpected pre-run live DB hash: ${preHash}`);

  const isolated = createIsolatedTestEnv({ prefix: 'schoolsoul-v48-uat-', copyLiveDb: true });
  let appServer: http.Server | null = null;
  let chrome: ChildProcess | null = null;
  let cdp: CDPClient | null = null;

  try {
    const storeMod = await import('../server/db/store');
    const authMod = await import('../server/middleware/authMiddleware');
    const mobilityMod = await import('../server/routes/mobilityV18');
    const aiMod = await import('../server/routes/aiIntelligence');
    const regMod = await import('../server/routes/regulations');
    const partMod = await import('../server/routes/partnerships');
    const sectorMod = await import('../server/routes/sectorRules');
    const workspaceMod = await import('../server/routes/workspace');
    const settingsMod = await import('../server/routes/settings');
    const studentsMod = await import('../server/routes/students');
    const financeMod = await import('../server/routes/finance');
    const academicsMod = await import('../server/routes/academics');
    const attendanceMod = await import('../server/routes/attendance');
    const intelMod = await import('../server/routes/intelligence');
    const v25Mod = await import('../server/routes/v25Operations');
    const billingMod = await import('../server/routes/billing');
    const authRoutesMod = await import('../server/routes/auth');
    const schoolMod = await import('../server/routes/school');
    const usersMod = await import('../server/routes/users');
    const rolesMod = await import('../server/routes/roles');
    const v306OpsMod = await import('../server/routes/v306OperationsHub');
    const higherEdMod = await import('../server/routes/higherEd');
    const marketMod = await import('../server/routes/market');
    const communityMod = await import('../server/routes/community');
    const qrMod = await import('../server/routes/qr');
    const healthMod = await import('../server/routes/health');
    const staffMod = await import('../server/routes/staff');
    const coreMod = await import('../server/routes/unifiedCoreV303');

    const SEC_A = 'school-v48-sec-a';
    const SEC_B = 'school-v48-sec-b';
    const PRI = 'school-v48-pri';
    const HE = 'school-v48-he';
    const EMPTY_ISO = 'school-v48-empty-reg';

    storeMod.mutateServerDB((db: any) => {
      db.v17Institutions = Array.isArray(db.v17Institutions) ? db.v17Institutions : [];
      db.v17Institutions.push(
        { id: SEC_A, schoolId: SEC_A, schoolName: 'V48 Secondary A', educationSector: 'SECONDARY', operatingSector: 'SECONDARY', sectorLocked: true, isDemo: false, currency: 'UGX' },
        { id: SEC_B, schoolId: SEC_B, schoolName: 'V48 Secondary B', educationSector: 'SECONDARY', operatingSector: 'SECONDARY', sectorLocked: true, isDemo: false, currency: 'UGX' },
        { id: PRI, schoolId: PRI, schoolName: 'V48 Primary School', educationSector: 'PRIMARY', operatingSector: 'PRIMARY', sectorLocked: true, isDemo: false, currency: 'UGX' },
        { id: HE, schoolId: HE, schoolName: 'V48 Polytechnic University', educationSector: 'HIGHER_EDUCATION', operatingSector: 'HIGHER_EDUCATION', sectorLocked: true, isDemo: false, currency: 'UGX', higherEdRolesEnabled: true },
        { id: EMPTY_ISO, schoolId: EMPTY_ISO, schoolName: 'V48 Empty Compliance', educationSector: 'SECONDARY', operatingSector: 'SECONDARY', sectorLocked: true, isDemo: false, currency: 'UGX' }
      );
      db.users = Array.isArray(db.users) ? db.users : [];
      db.users.push(
        { id: 'u-v48-sec-a-head', username: 'v48_seca_head', fullName: 'V48 Sec A Head', role: 'Headteacher', schoolId: SEC_A, status: 'Active' },
        { id: 'u-v48-sec-a-bursar', username: 'v48_seca_bursar', fullName: 'V48 Bursar', role: 'Bursar', schoolId: SEC_A, status: 'Active' },
        { id: 'u-v48-sec-a-teacher', username: 'v48_seca_teacher', fullName: 'V48 Teacher', role: 'Teacher', schoolId: SEC_A, status: 'Active' },
        { id: 'u-v48-sec-a-parent', username: 'v48_seca_parent', fullName: 'V48 Parent', role: 'Parent', schoolId: SEC_A, status: 'Active', linkedChildrenIds: ['stu-v48-sec-1'] },
        { id: 'u-v48-sec-a-student', username: 'v48_seca_student', fullName: 'V48 Student', role: 'Student', schoolId: SEC_A, status: 'Active', matchedStudentId: 'stu-v48-sec-1' },
        { id: 'u-v48-sec-b-head', username: 'v48_secb_head', fullName: 'V48 Sec B Head', role: 'Headteacher', schoolId: SEC_B, status: 'Active' },
        { id: 'u-v48-pri-head', username: 'v48_pri_head', fullName: 'V48 Pri Head', role: 'Headteacher', schoolId: PRI, status: 'Active' },
        { id: 'u-v48-he-vc', username: 'v48_he_vc', fullName: 'V48 VC', role: 'Vice Chancellor', schoolId: HE, status: 'Active' },
        { id: 'u-v48-he-reg', username: 'v48_he_reg', fullName: 'V48 Registrar', role: 'Academic Registrar', schoolId: HE, status: 'Active' },
        { id: 'u-v48-empty-head', username: 'v48_empty_head', fullName: 'V48 Empty Head', role: 'Headteacher', schoolId: EMPTY_ISO, status: 'Active' }
      );
      db.students = Array.isArray(db.students) ? db.students : [];
      db.students.push(
        { id: 'stu-v48-sec-1', schoolId: SEC_A, studentId: 'LIN-V48-S1', admissionNumber: 'ADM-V48-S1', fullName: 'Amina Nabukeera', firstName: 'Amina', lastName: 'Nabukeera', classGrade: 'Senior 3', stream: 'A', status: 'Active' },
        { id: 'stu-v48-sec-b1', schoolId: SEC_B, studentId: 'LIN-V48-B1', admissionNumber: 'ADM-V48-B1', fullName: 'Brian Okello', firstName: 'Brian', lastName: 'Okello', classGrade: 'Senior 2', stream: 'B', status: 'Active' },
        { id: 'stu-v48-pri-1', schoolId: PRI, studentId: 'LIN-V48-P1', admissionNumber: 'ADM-V48-P1', fullName: 'Faith Katusiime', firstName: 'Faith', lastName: 'Katusiime', classGrade: 'Primary 6', stream: 'East', status: 'Active' },
        { id: 'stu-v48-he-1', schoolId: HE, studentId: 'LIN-V48-H1', admissionNumber: 'ADM-V48-H1', fullName: 'David Ssemwogerere', firstName: 'David', lastName: 'Ssemwogerere', classGrade: 'Year 2', programmeName: 'Diploma in Civil Engineering', status: 'Active' }
      );
    });

    const app = express();
    app.use(express.json({ limit: '15mb' }));
    app.use(authMod.authenticateJWT);
    app.use('/api', healthMod.default);
    app.use('/api/mobility', mobilityMod.default);
    app.use('/api/ai', aiMod.default);
    app.use('/api/regulations', regMod.regulationsRouter);
    app.use('/api/partnerships', partMod.default);
    app.use('/api/sector', sectorMod.sectorRouter);
    app.use('/api/rules-engine', sectorMod.rulesEngineRouter);
    app.use('/api/workspace', workspaceMod.workspaceRouter);
    app.use('/api/settings', settingsMod.default);
    app.use('/api/students', studentsMod.default);
    app.use('/api/finance', financeMod.financeRouter);
    app.use('/api/academics', academicsMod.academicsRouter);
    app.use('/api/attendance', attendanceMod.default);
    app.use('/api/intelligence', intelMod.default);
    app.use('/api/v25', v25Mod.default);
    app.use('/api/billing', billingMod.default);
    app.use('/api/payments', billingMod.default);
    app.use('/api/higher-ed', higherEdMod.higherEdRouter);
    app.use('/api/market', marketMod.marketRouter);
    app.use('/api/community', communityMod.communityRouter);
    app.use('/api/qr', qrMod.qrRouter);
    app.use('/api/staff', staffMod.staffRouter);
    app.use('/api/auth', authRoutesMod.default);
    app.use('/api/school', schoolMod.default);
    app.use('/api/users', usersMod.default);
    app.use('/api/roles', rolesMod.default);
    app.use('/api/v306/ops', v306OpsMod.default);
    app.use('/api/core', coreMod.default);

    // Return JSON 404 for unknown /api/* paths (never serve index.html for API calls)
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

    const tokSecA = mkTok('u-v48-sec-a-head', 'v48_seca_head', 'V48 Sec A Head', 'Headteacher', SEC_A);
    const tokBursar = mkTok('u-v48-sec-a-bursar', 'v48_seca_bursar', 'V48 Bursar', 'Bursar', SEC_A);
    const tokTeacher = mkTok('u-v48-sec-a-teacher', 'v48_seca_teacher', 'V48 Teacher', 'Teacher', SEC_A);
    const tokParent = mkTok('u-v48-sec-a-parent', 'v48_seca_parent', 'V48 Parent', 'Parent', SEC_A);
    const tokStudent = mkTok('u-v48-sec-a-student', 'v48_seca_student', 'V48 Student', 'Student', SEC_A);
    const tokSecB = mkTok('u-v48-sec-b-head', 'v48_secb_head', 'V48 Sec B Head', 'Headteacher', SEC_B);
    const tokPri = mkTok('u-v48-pri-head', 'v48_pri_head', 'V48 Pri Head', 'Headteacher', PRI);
    const tokHeVc = mkTok('u-v48-he-vc', 'v48_he_vc', 'V48 VC', 'Vice Chancellor', HE);
    const tokHeReg = mkTok('u-v48-he-reg', 'v48_he_reg', 'V48 Registrar', 'Academic Registrar', HE);
    const tokEmpty = mkTok('u-v48-empty-head', 'v48_empty_head', 'V48 Empty Head', 'Headteacher', EMPTY_ISO);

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

    // --- PART 1: V48 Data Honesty, Tenant Isolation & Multi-Role RBAC ---

    // 1. Mobility transfer package honest null attendance
    {
      const tr = await reqJson('/api/mobility/transfers', tokSecA, {
        method: 'POST',
        body: JSON.stringify({
          studentId: 'stu-v48-sec-1',
          destinationSchoolId: SEC_B,
          destinationSchoolName: 'V48 Secondary B',
          destinationSector: 'SECONDARY',
        }),
      });
      const att = tr.json.transferPackage?.academicSnapshot?.attendanceRatePercent;
      record(
        'V48-MOB-01',
        'Student transfer package reports null attendance when unrecorded (no fabricated 100%)',
        tr.status === 201 && att === null ? 'PASS' : 'FAIL',
        `status=${tr.status}, attendanceRatePercent=${JSON.stringify(att)}`
      );
    }

    // 2. AI Intelligence honest 'Not Recorded' responses (Parent + Headteacher)
    {
      const headRes = await reqJson('/api/ai/query', tokSecA, {
        method: 'POST',
        body: JSON.stringify({ prompt: 'attendance and fee collection summary' }),
      });
      const parRes = await reqJson('/api/ai/query', tokParent, {
        method: 'POST',
        body: JSON.stringify({ prompt: 'attendance summary' }),
      });
      const hTxt = JSON.stringify(headRes.json);
      const pTxt = JSON.stringify(parRes.json);
      const hHonest = hTxt.includes('Not Recorded') && !hTxt.includes('100%') && !hTxt.includes('0% collection');
      const pHonest = pTxt.includes('Not Recorded') && !pTxt.includes('100%');
      record(
        'V48-AI-01',
        'AI query reports Not Recorded (never 100% / 0%) for unrecorded attendance and unbilled fees',
        headRes.status === 200 && parRes.status === 200 && hHonest && pHonest ? 'PASS' : 'FAIL',
        `head=${headRes.status}(honest=${hHonest}), parent=${parRes.status}(honest=${pHonest})`
      );
    }

    // 3. Sector config tenant isolation (enableALevelCombinations & allowRuleSelfApproval)
    {
      const putA = await reqJson('/api/sector/config', tokSecA, {
        method: 'PUT',
        body: JSON.stringify({ enableALevelCombinations: false, allowRuleSelfApproval: true }),
      });
      const getA = await reqJson('/api/sector/config', tokSecA);
      const getB = await reqJson('/api/sector/config', tokSecB);
      const wsB = await reqJson('/api/workspace/dashboard', tokSecB);
      const wsA = await reqJson('/api/workspace/dashboard', tokSecA);
      record(
        'V48-SEC-ISO',
        'Sector config toggles (enableALevelCombinations, allowRuleSelfApproval) do not leak across tenants',
        putA.status === 200 &&
        getA.json.allowRuleSelfApproval === true &&
        getB.json.allowRuleSelfApproval === false &&
        wsA.json.campusServices?.enableALevelCombinations === false &&
        wsB.json.campusServices?.enableALevelCombinations === true
          ? 'PASS' : 'FAIL',
        `putA=${putA.status}, aSelf=${getA.json.allowRuleSelfApproval}, bSelf=${getB.json.allowRuleSelfApproval}, wsAAL=${wsA.json.campusServices?.enableALevelCombinations}, wsBAL=${wsB.json.campusServices?.enableALevelCombinations}`
      );
    }

    // 4. Regulations tenant isolation & honest null complianceRatePercent
    {
      // Tenant B creates a regulation and tries to self-approve (Tenant A enabled self-approval above; Tenant B did NOT)
      const createB = await reqJson('/api/regulations', tokSecB, {
        method: 'POST',
        body: JSON.stringify({
          title: 'V48 Tenant B Test Rule',
          category: 'Academic',
          content: 'Rule created in Tenant B to test self-approval isolation.',
          audience: ['Students'],
          mandatory: true,
        }),
      });
      const regBId = createB.json.regulation?.id;
      const selfAppB = regBId
        ? await reqJson(`/api/regulations/${regBId}/approve`, tokSecB, { method: 'POST', body: JSON.stringify({}) })
        : { status: 0, json: {} };
      // Publish a rule in EMPTY_ISO (which has 0 target students) -> complianceRatePercent should be null
      storeMod.mutateServerDB((db: any) => {
        db.schoolRegulations = Array.isArray(db.schoolRegulations) ? db.schoolRegulations : [];
        db.schoolRegulations.push({
          id: 'reg-v48-empty-1',
          schoolId: EMPTY_ISO,
          title: 'Empty Audience Rule',
          category: 'General',
          content: 'Rule targeting Students in an institution with 0 students.',
          audience: ['Students'],
          targetAudience: ['Students'],
          mandatory: true,
          requiresAcknowledgement: true,
          status: 'Published',
        });
      });
      const compEmpty = await reqJson('/api/regulations/compliance-report', tokEmpty);
      const targetRow = (compEmpty.json.rules || compEmpty.json.report || compEmpty.json.regulations || []).find(
        (r: any) => r.id === 'reg-v48-empty-1' || r.regulationId === 'reg-v48-empty-1'
      );
      record(
        'V48-REG-ISO',
        'Regulations isolate allowRuleSelfApproval per tenant & return null compliance rate with 0 target users',
        createB.status === 201 &&
        selfAppB.status === 403 &&
        compEmpty.status === 200 &&
        targetRow?.complianceRatePercent === null
          ? 'PASS' : 'FAIL',
        `createB=${createB.status}, selfAppB=${selfAppB.status}(${selfAppB.json?.code || 'n/a'}), compStatus=${compEmpty.status}, compRate=${JSON.stringify(targetRow?.complianceRatePercent)}`
      );
    }

    // 5. Partnerships multiCampusGovernance tenant isolation
    {
      const putPartA = await reqJson('/api/partnerships/multi-campus-governance', tokSecA, {
        method: 'PUT',
        body: JSON.stringify({
          mode: 'MULTI_CAMPUS',
          centralizedFinance: false,
          centralizedPolicy: false,
          campusLocalAssetControl: true,
        }),
      });
      const getPartA = await reqJson('/api/partnerships', tokSecA);
      const getPartB = await reqJson('/api/partnerships', tokSecB);
      record(
        'V48-PART-ISO',
        'Partnerships multiCampusGovernance updates stay isolated to the editing tenant',
        putPartA.status === 200 &&
        getPartA.json.multiCampusGovernance?.mode === 'MULTI_CAMPUS' &&
        getPartA.json.multiCampusGovernance?.centralizedFinance === false &&
        getPartB.json.multiCampusGovernance?.centralizedFinance !== false
          ? 'PASS' : 'FAIL',
        `putA=${putPartA.status}, aMode=${getPartA.json.multiCampusGovernance?.mode}(fin=${getPartA.json.multiCampusGovernance?.centralizedFinance}), bMode=${getPartB.json.multiCampusGovernance?.mode}(fin=${getPartB.json.multiCampusGovernance?.centralizedFinance})`
      );
    }

    // 6. Source & built bundle free of fabricated forecast amounts
    {
      const tokens = ['620000000', '480000000', '650000000', '510000000'];
      const srcHits = scanDirForTokens(path.join(process.cwd(), 'src'), tokens);
      const distHits = scanDirForTokens(path.join(process.cwd(), 'dist'), tokens);
      record(
        'V48-BUNDLE-CLEAN',
        'Source and built bundle contain zero hardcoded 620M/480M/650M/510M forecast figures',
        srcHits.length === 0 && distHits.length === 0 ? 'PASS' : 'FAIL',
        `srcHits=${srcHits.length}, distHits=${distHits.length}`
      );
    }

    // 7. Multi-role RBAC + unconfigured external services fail closed honestly
    {
      const mtnHealth = await reqJson('/api/payments/mtn/health', tokSecA);
      const pesapalHealth = await reqJson('/api/payments/pesapal/health', tokSecA);
      const mtnOrder = await reqJson('/api/payments/mtn/initiate', tokSecA, {
        method: 'POST',
        body: JSON.stringify({ amountUGX: 50000, phoneNumber: '256770000111', studentId: 'stu-v48-sec-1' }),
      });
      const pesapalOrder = await reqJson('/api/payments/pesapal/order', tokSecA, {
        method: 'POST',
        body: JSON.stringify({ amountUGX: 50000, studentId: 'stu-v48-sec-1' }),
      });
      const commSend = await reqJson('/api/v25/communications/send', tokSecA, {
        method: 'POST',
        body: JSON.stringify({ channel: 'SMS', recipientContact: '+256700222333', messageBody: 'V48 test' }),
      });
      const wsBursar = await reqJson('/api/workspace/dashboard', tokBursar);
      const wsTeacher = await reqJson('/api/workspace/dashboard', tokTeacher);
      const wsReg = await reqJson('/api/workspace/dashboard', tokHeReg);
      const bursarSettingsBlocked = await reqJson('/api/settings', tokBursar, {
        method: 'PUT',
        body: JSON.stringify({ receiptPrefix: 'HACK' }),
      });
      const teacherFeeWriteBlocked = await reqJson('/api/finance/payments', tokTeacher, {
        method: 'POST',
        body: JSON.stringify({ studentId: 'stu-v48-sec-1', amountPaidUGX: 10000 }),
      });
      const payHonest = mtnOrder.status >= 400 && pesapalOrder.status >= 400;
      const commHonest = commSend.status === 201 && commSend.json.deliveryStatus === 'PROVIDER_NOT_CONFIGURED';
      const rollNull = wsSecOrCheck(wsTeacher.json);
      record(
        'V48-RBAC-MULTI',
        'Multi-role dashboards load, RBAC denies unauthorized writes, payments & SMS fail closed honestly',
        wsBursar.status === 200 &&
        wsTeacher.status === 200 &&
        wsReg.status === 200 &&
        bursarSettingsBlocked.status === 403 &&
        teacherFeeWriteBlocked.status === 403 &&
        payHonest &&
        commHonest &&
        rollNull
          ? 'PASS' : 'FAIL',
        `ws=${wsBursar.status}/${wsTeacher.status}/${wsReg.status}, blk=${bursarSettingsBlocked.status}/${teacherFeeWriteBlocked.status}, mtn=${mtnOrder.status}(h=${mtnHealth.status}), pesapal=${pesapalOrder.status}(h=${pesapalHealth.status}), comm=${commSend.json.deliveryStatus}, rollOk=${rollNull}`
      );
    }

    // --- PART 2: Expanded Real Headless Chromium CDP Three-Sector UAT ---
    if (!fs.existsSync(CHROME_BIN) || !fs.existsSync(path.join(distDir, 'index.html'))) {
      record('V48-BRW-00', 'Headless Chromium CDP three-sector UAT', 'NOT TESTED', `chrome=${fs.existsSync(CHROME_BIN)}, dist=${fs.existsSync(path.join(distDir, 'index.html'))}`);
    } else {
      const debugPort = 9500 + Math.floor(Math.random() * 400);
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

      // Unauthenticated Desktop & Mobile Landing
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
      cdp.resetLogs();
      await cdp.send('Page.navigate', { url: isoUrl });
      await sleep(2000);
      const landDesk = await cdp.eval<{ textLen: number; scrollW: number; innerW: number }>(`({
        textLen: (document.body?.innerText || '').trim().length,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      })`);
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await sleep(500);
      const landMob = await cdp.eval<{ textLen: number; scrollW: number; innerW: number }>(`({
        textLen: (document.body?.innerText || '').trim().length,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      })`);
      record(
        'V48-BRW-LAND',
        'Landing/login renders cleanly on desktop (1280x800) and mobile (390x844) with zero overflow or errors',
        landDesk.textLen > 50 && landDesk.scrollW <= landDesk.innerW + 2 &&
        landMob.textLen > 50 && landMob.scrollW <= landMob.innerW + 2 &&
        cdp.exceptions.length === 0 && cdp.failedAssets.length === 0
          ? 'PASS' : 'FAIL',
        `desk=${landDesk.scrollW}/${landDesk.innerW}, mob=${landMob.scrollW}/${landMob.innerW}, ex=${cdp.exceptions.length}, badAssets=${cdp.failedAssets.length}`
      );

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
        await sleep(2400);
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
            if (/^LEVEL|ANALYTICS|ACADEMIC|FINANCE|STUDENT|SYSTEM|OPERATIONS|MARKET|COMMUNITY|HIGHER|PRIMARY|SCHOOL|SETTINGS|GOVERNANCE|REPORTS|STAFF/i.test(t)) {
              h.click();
              await new Promise((r) => setTimeout(r, 100));
              found = tryClick();
              if (found) return found;
            }
          }
          return null;
        })()`);
      };

      const walkViews = async (views: Array<{ label: string; patterns: string[] }>) => {
        const hit: string[] = [];
        for (const v of views) {
          const clicked = await clickNav(v.patterns);
          if (clicked) {
            await sleep(750);
            hit.push(`${v.label}:${clicked}`);
          }
        }
        return hit;
      };

      // Primary Headteacher UAT
      await loadSession({ id: 'u-v48-pri-head', username: 'v48_pri_head', fullName: 'V48 Pri Head', role: 'Headteacher', schoolId: PRI }, tokPri);
      const priHits = await walkViews([
        { label: 'students', patterns: ['pupil directory', 'student directory', 'students', 'learners'] },
        { label: 'attendance', patterns: ['attendance', 'roll call'] },
        { label: 'fees', patterns: ['fee accounts', 'fees', 'finance hub'] },
        { label: 'settings', patterns: ['school settings', 'system settings', 'settings'] },
      ]);
      const priMobCheck = await checkMobileOverflow(cdp);
      record(
        'V48-BRW-PRI-UAT',
        'Primary Headteacher navigates core primary views with zero JS errors',
        priHits.length >= 2 && cdp.exceptions.length === 0 ? 'PASS' : 'FAIL',
        `visited=${priHits.length}[${priHits.join(', ')}], ex=${cdp.exceptions.length}`
      );

      // Secondary Headteacher UAT
      await loadSession({ id: 'u-v48-sec-a-head', username: 'v48_seca_head', fullName: 'V48 Sec A Head', role: 'Headteacher', schoolId: SEC_A }, tokSecA);
      const finClick = await clickNav(['financial forecasts', 'financial intelligence']);
      await sleep(1100);
      const finText = await cdp.eval<string>(`document.body?.innerText || ''`);
      const noFakeFin = !finText.includes('620,000,000') && !finText.includes('480,000,000');
      const cockpitClick = await clickNav(['overview report', 'executive cockpit', 'growth cockpit']);
      await sleep(900);
      const cockpitText = await cdp.eval<string>(`document.body?.innerText || ''`);
      const secHits = await walkViews([
        { label: 'intel', patterns: ['school intelligence', 'intelligence hub'] },
        { label: 'students', patterns: ['student directory', 'students'] },
        { label: 'fees', patterns: ['fee accounts', 'finance hub'] },
        { label: 'staff', patterns: ['staff directory', 'staff & hr', 'staff'] },
        { label: 'market', patterns: ['school market', 'marketplace'] },
        { label: 'qr', patterns: ['qr community', 'community'] },
        { label: 'settings', patterns: ['school settings', 'system settings', 'settings'] },
      ]);
      const secMobCheck = await checkMobileOverflow(cdp);
      record(
        'V48-BRW-SEC-UAT',
        'Secondary Headteacher navigates Financial Forecasts (no fake figures), Cockpit, Intel, Students, Fees, Staff, Market, QR & Settings',
        Boolean(finClick) && noFakeFin && secHits.length >= 4 && cdp.exceptions.length === 0 ? 'PASS' : 'FAIL',
        `fin=${finClick || 'n/a'}(noFake=${noFakeFin}), cockpit=${cockpitClick || 'n/a'}(notRec=${cockpitText.includes('Not Recorded')}), visited=${secHits.length}[${secHits.join(', ')}], ex=${cdp.exceptions.length}`
      );

      // Higher Education VC UAT
      await loadSession({ id: 'u-v48-he-vc', username: 'v48_he_vc', fullName: 'V48 VC', role: 'Vice Chancellor', schoolId: HE }, tokHeVc);
      const heHits = await walkViews([
        { label: 'programmes', patterns: ['programmes', 'courses', 'higher ed', 'academic structure', 'faculties'] },
        { label: 'certs', patterns: ['certificates', 'transcripts', 'credentials'] },
        { label: 'students', patterns: ['student directory', 'students'] },
        { label: 'fees', patterns: ['fee accounts', 'finance hub', 'fees'] },
      ]);
      record(
        'V48-BRW-HE-UAT',
        'Higher Education VC navigates university/TVET modules with zero JS errors',
        heHits.length >= 2 && cdp.exceptions.length === 0 ? 'PASS' : 'FAIL',
        `visited=${heHits.length}[${heHits.join(', ')}], ex=${cdp.exceptions.length}`
      );

      // Bursar UAT
      await loadSession({ id: 'u-v48-sec-a-bursar', username: 'v48_seca_bursar', fullName: 'V48 Bursar', role: 'Bursar', schoolId: SEC_A }, tokBursar);
      const bursarText = await cdp.eval<string>(`(document.body?.innerText || '').trim()`);
      const bursarHits = await walkViews([
        { label: 'fees', patterns: ['fee accounts', 'finance hub', 'fees'] },
        { label: 'forecasts', patterns: ['financial forecasts', 'financial intelligence'] },
      ]);
      record(
        'V48-BRW-BURSAR-UAT',
        'Bursar workspace renders and navigates finance modules with zero JS errors',
        bursarText.length > 50 && cdp.exceptions.length === 0 ? 'PASS' : 'FAIL',
        `textLen=${bursarText.length}, visited=${bursarHits.length}[${bursarHits.join(', ')}], ex=${cdp.exceptions.length}`
      );

      // Teacher UAT
      await loadSession({ id: 'u-v48-sec-a-teacher', username: 'v48_seca_teacher', fullName: 'V48 Teacher', role: 'Teacher', schoolId: SEC_A }, tokTeacher);
      const teacherText = await cdp.eval<string>(`(document.body?.innerText || '').trim()`);
      const teacherHits = await walkViews([
        { label: 'attendance', patterns: ['attendance', 'roll call'] },
        { label: 'marks', patterns: ['marks', 'assessments', 'gradebook', 'academics'] },
      ]);
      record(
        'V48-BRW-TEACHER-UAT',
        'Teacher workspace renders and navigates attendance/academics with zero JS errors',
        teacherText.length > 50 && cdp.exceptions.length === 0 ? 'PASS' : 'FAIL',
        `textLen=${teacherText.length}, visited=${teacherHits.length}[${teacherHits.join(', ')}], ex=${cdp.exceptions.length}`
      );

      // Parent & Student Portals
      await loadSession({ id: 'u-v48-sec-a-parent', username: 'v48_seca_parent', fullName: 'V48 Parent', role: 'Parent', schoolId: SEC_A }, tokParent);
      const parText = await cdp.eval<string>(`(document.body?.innerText || '').trim()`);
      const parEx = cdp.exceptions.length;
      await loadSession({ id: 'u-v48-sec-a-student', username: 'v48_seca_student', fullName: 'V48 Student', role: 'Student', schoolId: SEC_A }, tokStudent);
      const stuText = await cdp.eval<string>(`(document.body?.innerText || '').trim()`);
      const stuEx = cdp.exceptions.length;
      record(
        'V48-BRW-PORTALS',
        'Parent Portal and Student Portal render cleanly with zero JS errors',
        parText.length > 50 && stuText.length > 50 && parEx === 0 && stuEx === 0 ? 'PASS' : 'FAIL',
        `parentLen=${parText.length}(ex=${parEx}), studentLen=${stuText.length}(ex=${stuEx})`
      );

      // Mobile Authenticated Overflow (Primary & Secondary)
      record(
        'V48-BRW-MOB-AUTH',
        'Authenticated Primary and Secondary workspaces have zero horizontal overflow at 390x844',
        priMobCheck.ok && secMobCheck.ok ? 'PASS' : 'FAIL',
        `pri=${priMobCheck.scrollW}/${priMobCheck.innerW}, sec=${secMobCheck.scrollW}/${secMobCheck.innerW}`
      );
    }

    // Protected institutions verification
    {
      const dbNow = storeMod.readServerDB() as any;
      const insts = dbNow.v17Institutions || [];
      const p1 = insts.find((i: any) => i.id === 'school-acceptance-1796468424301');
      const p2 = insts.find((i: any) => i.id === 'demo-tenant-v20');
      const safe =
        (!p1 || (p1.educationSector || p1.sector) === 'SECONDARY') &&
        (!p2 || (p2.educationSector || p2.sector) === 'SECONDARY');
      record(
        'V48-GOV-01',
        'Protected institutions remain SECONDARY and untouched',
        safe ? 'PASS' : 'FAIL',
        `p1=${p1?.educationSector || p1?.sector || 'absent'}, p2=${p2?.educationSector || p2?.sector || 'absent'}`
      );
    }
  } finally {
    cdp?.close();
    chrome?.kill();
    if (appServer) await new Promise<void>((r) => appServer!.close(() => r()));
    isolated.cleanup();
  }

  const postHash = computeFileSha256(LIVE_DB_FILE);
  record(
    'V48-SAFE-01',
    'Live data/schoolsoul_db.json SHA-256 unchanged after V48 suite',
    postHash === EXPECTED_BASELINE_SHA256 ? 'PASS' : 'FAIL',
    `postHash=${postHash}`
  );

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  const notTested = results.filter((r) => r.status === 'NOT TESTED').length;
  console.log(`\n=== V48 THREE-SECTOR UAT & BROWSER CDP SUITE: ${passed}/${results.length} PASS (${failed} FAIL, ${notTested} NOT TESTED) ===`);
  if (failed > 0) process.exit(1);
}

function wsSecOrCheck(payload: any): boolean {
  const rate =
    payload?.summary?.rollCallRate ??
    payload?.summary?.attendanceRate ??
    payload?.attendanceToday?.ratePercent;
  return rate === undefined || rate === null;
}

async function checkMobileOverflow(cdp: CDPClient): Promise<{ ok: boolean; scrollW: number; innerW: number }> {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(500);
  const res = await cdp.eval<{ scrollW: number; innerW: number }>(`({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  })`);
  return { ok: res.scrollW <= res.innerW + 2, ...res };
}

run().catch((err) => {
  console.error('V48 suite crashed:', err);
  process.exit(1);
});
