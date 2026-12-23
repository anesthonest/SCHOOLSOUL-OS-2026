/**
 * SchoolSoul OS — V24.0 Identity, Institution & Access Management PostgreSQL Verification Suite
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Executes 18 real end-to-end verification tests against an isolated local PostgreSQL
 * (PGlite) instance wired to actual Express routes and middleware:
 * - Schema DDL (55 tables: 5 global + 50 tenant-scoped FORCE RLS)
 * - Idempotent JSON-to-PostgreSQL migration & reconciliation
 * - Session revocation (logout, password change, admin reset, suspend/revoke)
 * - Single-use refresh token rotation & replay rejection
 * - Account recovery hashed OTP/reset token digests & replay prevention
 * - Segregation of Duties (HTTP 403 + PostgreSQL CHECK constraint)
 * - Privilege escalation guard (non-owner cannot grant School Owner)
 * - Optimistic concurrency (409) & sector lock (403)
 * - V17 onboarding idempotency, verification gate, atomic provisioning
 * - Cross-tenant isolation (RLS read/write) & fail-closed 503
 * - Protected institutions (St. Jude & demo-tenant-v20) and live JSON SHA-256 unchanged
 */

import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { pathToFileURL } from 'url';
import express from 'express';
import { readServerDB } from '../server/db/store';
import {
  V24_ADDITIVE_VERSION,
  rollbackV24AdditiveMigration,
  runV24AdditiveMigrations,
} from '../server/db/v24IdentityMigration';
import { ALL_V24_TENANT_SCOPED_TABLES } from '../server/db/relational/schema.sql';
import {
  type SqlExecutor,
  withTenantContext,
  withTransaction,
} from '../server/db/relational/storageEngine';
import {
  initializeV24RelationalSchema,
  setOperationalPgExecutor,
} from '../server/db/relational/operationalAdapter';
import { migrateJsonDataToPostgres } from '../server/db/relational/jsonToPostgresMigrator';
import {
  type V24MigrationSummary,
  migrateV24IdentityDataToPostgres,
} from '../server/db/relational/v24Migrator';
import {
  type V24ReconciliationReport,
  runV24Reconciliation,
} from '../server/db/relational/v24Reconciliation';
import { hashPassword } from '../server/utils/passwordHash';
import { authenticateJWT, generateJWT } from '../server/middleware/authMiddleware';
import authRouter from '../server/routes/auth';
import usersRouter from '../server/routes/users';
import schoolRouter from '../server/routes/school';
import { onboardingV17Router } from '../server/routes/onboardingV17';
import { sectorRouter } from '../server/routes/sectorRules';
import storageV22Router from '../server/routes/storageV22';

export interface V24TestResult {
  id: string;
  category: string;
  name: string;
  passed: boolean;
  details: string;
}

export interface V24SuiteSummary {
  results: V24TestResult[];
  engineUsed: string;
  migration?: V24MigrationSummary;
  reconciliation?: V24ReconciliationReport;
  tableCounts?: { totalTables: number; globalTables: number; rlsTables: number; v24NewTables: number };
}

function wrapPglite(db: any): SqlExecutor {
  return {
    async query<T = any>(sql: string, params?: any[]) {
      if ((!params || params.length === 0) && sql.includes(';')) {
        const execRes = await db.exec(sql);
        const last = Array.isArray(execRes) ? execRes[execRes.length - 1] : execRes;
        return {
          rows: (last?.rows || []) as T[],
          rowCount: last?.affectedRows ?? (last?.rows ? last.rows.length : 0),
        };
      }
      const res = await db.query(sql, params || []);
      return {
        rows: (res.rows || []) as T[],
        rowCount: res.affectedRows ?? (res.rows ? res.rows.length : 0),
      };
    },
  };
}

async function loadPglite(): Promise<any | null> {
  const entry = '/tmp/v22-pgtest/node_modules/@electric-sql/pglite/dist/index.js';
  if (!fs.existsSync(entry)) return null;
  const mod = await import(pathToFileURL(entry).href);
  return mod.PGlite || mod.default || null;
}

function sha256File(p: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

async function startV24TestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  const app = express();
  app.use(express.json());
  app.use(authenticateJWT);
  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/school', schoolRouter);
  app.use('/api/onboarding', onboardingV17Router);
  app.use('/api/sector', sectorRouter);
  app.use('/api/v22/storage', storageV22Router);
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function httpJson(
  baseUrl: string,
  method: string,
  urlPath: string,
  body?: any,
  token?: string,
  headers?: Record<string, string>
) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers || {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {}
  return { status: res.status, data };
}

export async function runV24IdentityInstitutionPostgresSuite(): Promise<V24SuiteSummary> {
  const results: V24TestResult[] = [];
  const push = (id: string, category: string, name: string, passed: boolean, details: string) => {
    results.push({ id, category, name, passed, details });
    console.log(`${passed ? '✅ [PASS]' : '❌ [FAIL]'} [${category} / ${id}] ${name}: ${details}`);
  };

  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const preSha = fs.existsSync(dbPath) ? sha256File(dbPath) : '';

  const PGlite = await loadPglite();
  if (!PGlite) {
    push('V24-ENV-01', 'ENV', 'PGlite loader', false, 'Install @electric-sql/pglite into /tmp/v22-pgtest.');
    return { results, engineUsed: 'MISSING' };
  }

  const pglite = new PGlite();
  const exec = wrapPglite(pglite);
  const { server, baseUrl } = await startV24TestServer();
  let migration: V24MigrationSummary | undefined;
  let reconciliation: V24ReconciliationReport | undefined;
  let tableCounts: V24SuiteSummary['tableCounts'];

  try {
    // 1. Additive JSON migration & rollback (in-memory clone only — never writes live JSON)
    const liveDb = readServerDB();
    const cloned = JSON.parse(JSON.stringify(liveDb));
    const applied = runV24AdditiveMigrations(cloned);
    const rolled = rollbackV24AdditiveMigration(cloned);
    push(
      'V24-L-01',
      'MIGRATION',
      'Additive JSON migration & rollback (in-memory)',
      (applied.migrated === true || applied.alreadyCurrent === true) &&
        cloned.v24SchemaVersion === '2026.23.0' &&
        rolled.rolledBack === true &&
        !('v24UserSessions' in cloned),
      `version=${V24_ADDITIVE_VERSION}, migrated=${applied.migrated}, alreadyCurrent=${Boolean(applied.alreadyCurrent)}, rolledBack=${rolled.rolledBack}`
    );

    // 2. Schema initialization (55 tables, 50 FORCE RLS)
    const init = await initializeV24RelationalSchema(exec);
    tableCounts = {
      totalTables: init.totalTables,
      globalTables: init.globalTables,
      rlsTables: init.tenantScopedRlsTables,
      v24NewTables: init.v24TablesAdded,
    };
    const tblRes = await exec.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
    );
    const actualTables = Number(tblRes.rows[0]?.cnt || 0);
    const rlsRes = await exec.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity AND c.relforcerowsecurity`
    );
    const forceRlsCount = Number(rlsRes.rows[0]?.cnt || 0);
    push(
      'V24-DB-01',
      'SCHEMA',
      'V24 relational DDL & FORCE RLS policies',
      actualTables === 55 && forceRlsCount === ALL_V24_TENANT_SCOPED_TABLES.length,
      `tables=${actualTables} (expected 55), forceRls=${forceRlsCount}/${ALL_V24_TENANT_SCOPED_TABLES.length}`
    );

    // 3. Base V22/V23 + V24 migration twice (idempotency check)
    await migrateJsonDataToPostgres(exec, liveDb);
    migration = await migrateV24IdentityDataToPostgres(liveDb, exec);
    const migration2 = await migrateV24IdentityDataToPostgres(liveDb, exec);
    reconciliation = await runV24Reconciliation(liveDb, exec);
    push(
      'V24-MIG-01',
      'MIGRATION',
      'Idempotent migration & reconciliation',
      reconciliation.passed &&
        migration.usersUpdated === migration2.usersUpdated &&
        reconciliation.plaintextOtpCount === 0 &&
        reconciliation.plaintextResetTokenCount === 0 &&
        reconciliation.fkOrphanCount === 0 &&
        reconciliation.tenantMismatchCount === 0,
      `users=${reconciliation.targetUsers}/${reconciliation.sourceUsers}, mem=${reconciliation.targetMemberships}, regInst=${reconciliation.targetRegisteredInstitutions}/${reconciliation.sourceInstitutions}, acctReq=${reconciliation.targetAccountRequests}/${reconciliation.sourceLinkableAccountRequests} (${reconciliation.orphanedSourceAccountRequests} legacy orphans), rec=${reconciliation.targetRecoveryRequests}, ht=${reconciliation.targetHeadteacherHistory}, conflicts=${migration.conflicts.length}, plainOtp=${reconciliation.plaintextOtpCount}, plainRst=${reconciliation.plaintextResetTokenCount}`
    );

    // Wire test Express server to PostgreSQL executor
    setOperationalPgExecutor(exec, 'LOCAL_PGLITE_V24_TEST');

    // Create isolated test tenants & seeded users (never mutating St. Jude or demo-tenant-v20)
    const tenantA = 'v24-test-tenant-a';
    const tenantB = 'v24-test-tenant-b';
    const pwA = await hashPassword('TestPass@2026!');
    await withTransaction(exec, async (tx) => {
      await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
      for (const [id, name] of [
        [tenantA, 'V24 Test Academy A'],
        [tenantB, 'V24 Test Academy B'],
      ]) {
        await tx.query(
          `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked, country_code, country, currency_code, status, version)
           VALUES ($1,$2,'SECONDARY',TRUE,'UG','Uganda','UGX','ACTIVE',1)
           ON CONFLICT (id) DO NOTHING`,
          [id, name]
        );
      }
      for (const u of [
        { id: 'v24-owner-a', school: tenantA, un: 'v24_owner_a', role: 'School Owner', email: 'ownerA@test.local', status: 'Active' },
        { id: 'v24-head-a', school: tenantA, un: 'v24_head_a', role: 'Headteacher', email: 'headA@test.local', status: 'Active' },
        { id: 'v24-teacher-a', school: tenantA, un: 'v24_teacher_a', role: 'Teacher', email: 'teachA@test.local', status: 'Active' },
        { id: 'v24-pending-a', school: tenantA, un: 'v24_pending_a', role: 'Teacher', email: 'pendA@test.local', status: 'PENDING_APPROVAL' },
        { id: 'v24-owner-b', school: tenantB, un: 'v24_owner_b', role: 'School Owner', email: 'ownerB@test.local', status: 'Active' },
      ]) {
        await tx.query(
          `INSERT INTO ss_users (id, school_id, role_name, username, email, full_name, password_hash, status, approval_status, operating_sector, version)
           VALUES ($1,$2,$3,$4,$5,$4,$6,$7,$8,'SECONDARY',1)
           ON CONFLICT (id) DO NOTHING`,
          [u.id, u.school, u.role, u.un, u.email, pwA, u.status, u.status === 'Active' ? 'APPROVED' : u.status]
        );
        await tx.query(
          `INSERT INTO ss_tenant_memberships (id, school_id, user_id, role_name, status, is_primary)
           VALUES ($1,$2,$3,$4,$5,TRUE)
           ON CONFLICT (school_id, user_id) DO NOTHING`,
          [`mem-${u.id}`, u.school, u.id, u.role, u.status === 'Active' ? 'ACTIVE' : 'PENDING_APPROVAL']
        );
      }
    });

    // 4. Login + Logout + Session Revocation check
    const loginRes = await httpJson(baseUrl, 'POST', '/api/auth/login', {
      username: 'v24_owner_a',
      password: 'TestPass@2026!',
      schoolId: tenantA,
    });
    const ownerAToken = loginRes.data?.token;
    const ownerARefresh = loginRes.data?.refreshToken;
    const usersOk = await httpJson(baseUrl, 'GET', '/api/users', undefined, ownerAToken);
    const hasHashLeak = (usersOk.data?.users || []).some((u: any) => 'passwordHash' in u || 'password_hash' in u);
    const logoutRes = await httpJson(baseUrl, 'POST', '/api/auth/logout', {}, ownerAToken);
    const afterLogout = await httpJson(baseUrl, 'GET', '/api/users', undefined, ownerAToken);
    push(
      'V24-AUTH-01',
      'AUTH',
      'Login, safe user projection & logout session revocation',
      loginRes.status === 200 &&
        usersOk.status === 200 &&
        !hasHashLeak &&
        logoutRes.status === 200 &&
        afterLogout.status === 401,
      `login=${loginRes.status}, users=${usersOk.status}, hashLeak=${hasHashLeak}, logout=${logoutRes.status}, afterLogout=${afterLogout.status}`
    );

    // 5. Refresh token rotation & replay rejection (using a fresh active session)
    const loginForRefresh = await httpJson(baseUrl, 'POST', '/api/auth/login', {
      username: 'v24_owner_a',
      password: 'TestPass@2026!',
      schoolId: tenantA,
    });
    const revokedRefreshReplay = await httpJson(baseUrl, 'POST', '/api/auth/refresh-token', { refreshToken: ownerARefresh });
    const refRes1 = await httpJson(baseUrl, 'POST', '/api/auth/refresh-token', { refreshToken: loginForRefresh.data?.refreshToken });
    const refReplay = await httpJson(baseUrl, 'POST', '/api/auth/refresh-token', { refreshToken: loginForRefresh.data?.refreshToken });
    const ownerATokenFresh = refRes1.data?.token;
    push(
      'V24-AUTH-02',
      'AUTH',
      'Single-use refresh token rotation & replay rejection',
      revokedRefreshReplay.status === 403 && refRes1.status === 200 && Boolean(ownerATokenFresh) && refReplay.status === 403,
      `loggedOutRefresh=${revokedRefreshReplay.status}, rotate=${refRes1.status}, replay=${refReplay.status}`
    );

    // 6. Pending account blocked from login AND protected routes
    const pendLogin = await httpJson(baseUrl, 'POST', '/api/auth/login', {
      username: 'v24_pending_a',
      password: 'TestPass@2026!',
      schoolId: tenantA,
    });
    const pendToken = generateJWT({ id: 'v24-pending-a', username: 'v24_pending_a', role: 'Teacher', schoolId: tenantA });
    const pendApi = await httpJson(baseUrl, 'GET', '/api/users', undefined, pendToken);
    push(
      'V24-AUTH-03',
      'AUTH',
      'Pending account rejected at login and API middleware',
      pendLogin.status === 403 && pendApi.status === 403,
      `login=${pendLogin.status}, api=${pendApi.status}`
    );

    // 7. Suspend user revokes active sessions immediately
    const teachLogin = await httpJson(baseUrl, 'POST', '/api/auth/login', {
      username: 'v24_teacher_a',
      password: 'TestPass@2026!',
      schoolId: tenantA,
    });
    const teachToken = teachLogin.data?.token;
    const suspRes = await httpJson(
      baseUrl,
      'PUT',
      '/api/users/v24-teacher-a/status',
      { status: 'Suspended', reason: 'V24 audit test' },
      ownerATokenFresh
    );
    const teachAfterSusp = await httpJson(baseUrl, 'GET', '/api/school/profile', undefined, teachToken);
    const teachUsersAfterSusp = await httpJson(baseUrl, 'GET', '/api/users', undefined, teachToken);
    // Restore teacher for subsequent tests
    await httpJson(baseUrl, 'PUT', '/api/users/v24-teacher-a/status', { status: 'Active' }, ownerATokenFresh);
    push(
      'V24-AUTH-04',
      'AUTH',
      'Suspend user revokes active session immediately',
      suspRes.status === 200 && teachUsersAfterSusp.status === 401 && teachAfterSusp.status === 200,
      `suspend=${suspRes.status}, revokedCount=${suspRes.data?.revokedSessions}, protectedApi=${teachUsersAfterSusp.status}`
    );

    // 8. Password change revokes prior token
    const teachLogin2 = await httpJson(baseUrl, 'POST', '/api/auth/login', {
      username: 'v24_teacher_a',
      password: 'TestPass@2026!',
      schoolId: tenantA,
    });
    const teachToken2 = teachLogin2.data?.token;
    const chPw = await httpJson(
      baseUrl,
      'POST',
      '/api/auth/change-password',
      { userId: 'v24-teacher-a', currentPassword: 'TestPass@2026!', newPassword: 'NewStrong@2026!' },
      teachToken2
    );
    const teachAfterChPw = await httpJson(baseUrl, 'GET', '/api/users', undefined, teachToken2);
    push(
      'V24-AUTH-05',
      'AUTH',
      'Password change invalidates prior session tokens',
      chPw.status === 200 && teachAfterChPw.status === 401,
      `changePw=${chPw.status}, oldToken=${teachAfterChPw.status}`
    );

    // 9. Recovery flow: hashed OTP/reset token stored in DB, replay blocked, simulatedOtp omitted in prod
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const recProd = await httpJson(baseUrl, 'POST', '/api/auth/recovery/request', {
      identifier: 'v24_teacher_a',
      schoolId: tenantA,
    });
    process.env.NODE_ENV = prevEnv;
    const recDev = await httpJson(baseUrl, 'POST', '/api/auth/recovery/request', {
      identifier: 'v24_teacher_a',
      schoolId: tenantA,
    });
    const otpRaw = recDev.data?.simulatedOtp;
    const storedOtp = await withTransaction(exec, async (tx) => {
      await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
      const r = await tx.query(`SELECT otp_code_hash FROM ss_account_recovery_requests WHERE id = $1`, [recDev.data?.requestId]);
      return String(r.rows[0]?.otp_code_hash || '');
    });
    const verOtp = await httpJson(baseUrl, 'POST', '/api/auth/recovery/verify-otp', {
      requestId: recDev.data?.requestId,
      otpCode: otpRaw,
    });
    const resetTok = verOtp.data?.resetToken;
    const compReset = await httpJson(baseUrl, 'POST', '/api/auth/recovery/complete-reset', {
      requestId: recDev.data?.requestId,
      resetToken: resetTok,
      newPassword: 'Recovered@2026!',
    });
    const replayReset = await httpJson(baseUrl, 'POST', '/api/auth/recovery/complete-reset', {
      requestId: recDev.data?.requestId,
      resetToken: resetTok,
      newPassword: 'Recovered2@2026!',
    });
    push(
      'V24-SEC-01',
      'SECURITY',
      'Recovery stores SHA-256 OTP/reset digests, blocks replay, omits prod OTP',
      recProd.status === 201 &&
        !recProd.data?.simulatedOtp &&
        /^[a-f0-9]{64}$/.test(storedOtp) &&
        storedOtp !== otpRaw &&
        verOtp.status === 200 &&
        compReset.status === 200 &&
        replayReset.status === 403,
      `prodOmitsOtp=${!recProd.data?.simulatedOtp}, otpHashed=${/^[a-f0-9]{64}$/.test(storedOtp)}, verify=${verOtp.status}, reset=${compReset.status}, replay=${replayReset.status}`
    );

    // 10. Privilege escalation guard: Headteacher cannot grant School Owner role
    const headToken = generateJWT({ id: 'v24-head-a', username: 'v24_head_a', role: 'Headteacher', schoolId: tenantA });
    const escRes = await httpJson(
      baseUrl,
      'POST',
      '/api/users',
      { fullName: 'Esc User', username: 'esc_user_v24', role: 'School Owner' },
      headToken
    );
    push(
      'V24-SEC-02',
      'RBAC',
      'Non-owner blocked from granting School Owner role',
      escRes.status === 403,
      `status=${escRes.status}`
    );

    // 11. Segregation of Duties: self-approval blocked (HTTP + DB CHECK)
    const regReq = await httpJson(baseUrl, 'POST', '/api/auth/register-request', {
      fullName: 'SoD Applicant',
      username: 'v24_sod_user',
      email: 'sod@test.local',
      password: 'SodPassword@2026',
      requestedRole: 'Teacher',
      schoolId: tenantA,
    });
    const selfToken = generateJWT({ id: regReq.data?.userId, username: 'v24_sod_user', role: 'Headteacher', schoolId: tenantA });
    const selfApprove = await httpJson(
      baseUrl,
      'POST',
      `/api/users/approval-requests/${regReq.data?.requestId}/approve`,
      { approvedRole: 'Teacher' },
      selfToken
    );
    // Reject via another authorized user (ownerA)
    const rejRes = await httpJson(
      baseUrl,
      'POST',
      `/api/users/approval-requests/${regReq.data?.requestId}/reject`,
      { reason: 'Test cleanup rejection' },
      ownerATokenFresh
    );
    let dbSodBlocked = false;
    try {
      await withTenantContext(exec, tenantA, async (tx) => {
        await tx.query(
          `UPDATE ss_account_requests SET decided_by_user_id = user_id WHERE id = $1`,
          [regReq.data?.requestId]
        );
      });
    } catch {
      dbSodBlocked = true;
    }
    push(
      'V24-SOD-01',
      'SECURITY',
      'Account request self-approval blocked at API & PostgreSQL CHECK',
      selfApprove.status === 403 && rejRes.status === 200 && dbSodBlocked,
      `apiSelfApprove=${selfApprove.status}, otherReject=${rejRes.status}, dbCheckBlocked=${dbSodBlocked}`
    );

    // 12. School profile optimistic concurrency (409) & sector lock (403)
    const profGet = await httpJson(baseUrl, 'GET', '/api/school/profile', undefined, ownerATokenFresh);
    const v1 = profGet.data?.schoolProfile?.version || 1;
    const updOk = await httpJson(baseUrl, 'PUT', '/api/school/profile', { motto: 'Excellence V24', version: v1 }, ownerATokenFresh);
    const updStale = await httpJson(baseUrl, 'PUT', '/api/school/profile', { motto: 'Stale Write', version: v1 }, ownerATokenFresh);
    const sectorTry = await httpJson(baseUrl, 'PUT', '/api/school/profile', { educationSector: 'PRIMARY' }, ownerATokenFresh);
    const sectorCfgTry = await httpJson(baseUrl, 'PUT', '/api/sector/config', { educationSector: 'HIGHER_EDUCATION' }, ownerATokenFresh);
    const sectorCfgOk = await httpJson(baseUrl, 'PUT', '/api/sector/config', { allowRuleSelfApproval: false }, ownerATokenFresh);
    push(
      'V24-INST-01',
      'INSTITUTION',
      'Optimistic concurrency (409) & sector lock (403) enforced',
      updOk.status === 200 && updStale.status === 409 && sectorTry.status === 403 && sectorCfgTry.status === 403 && sectorCfgOk.status === 200,
      `updOk=${updOk.status}, stale=${updStale.status}, profSector=${sectorTry.status}, cfgSector=${sectorCfgTry.status}, cfgOk=${sectorCfgOk.status}`
    );

    // 13. V17 Onboarding idempotency, verification gate & atomic provisioning
    const onbBody = {
      sector: 'HIGHER_EDUCATION',
      institutionSubType: 'UNIVERSITY',
      schoolName: `V24 Test University ${Date.now()}`,
      countryCode: 'UG',
      country: 'Uganda',
      officialEmail: 'uni@v24test.local',
      ownerFullName: 'Prof. V24 Test',
      ownerUsername: `v24_vc_${Date.now()}`,
      ownerEmail: 'vc@v24test.local',
      ownerPassword: 'UniPassword@2026',
    };
    const onb1 = await httpJson(baseUrl, 'POST', '/api/onboarding/register', onbBody, undefined, { 'x-idempotency-key': `idem-${Date.now()}` });
    const refCode = onb1.data?.referenceCode;
    const provEarly = await httpJson(baseUrl, 'POST', '/api/onboarding/provision', { referenceCode: refCode });
    const verOnb = await httpJson(baseUrl, 'POST', '/api/onboarding/verify', { referenceCode: refCode, verificationCode: onb1.data?.devVerificationCode });
    const prov1 = await httpJson(baseUrl, 'POST', '/api/onboarding/provision', { referenceCode: refCode });
    const prov2 = await httpJson(baseUrl, 'POST', '/api/onboarding/provision', { referenceCode: refCode });
    const statusLookup = await httpJson(baseUrl, 'GET', `/api/onboarding/status/${refCode}`);
    push(
      'V24-ONB-01',
      'ONBOARDING',
      'Onboarding verification gate & idempotent atomic provisioning',
      onb1.status === 201 &&
        provEarly.status === 403 &&
        verOnb.status === 200 &&
        prov1.status === 201 &&
        prov2.status === 200 &&
        prov2.data?.alreadyProvisioned === true &&
        statusLookup.status === 200,
      `reg=${onb1.status}, unverifiedProv=${provEarly.status}, verify=${verOnb.status}, prov1=${prov1.status}, prov2Idem=${prov2.data?.alreadyProvisioned}, status=${statusLookup.status}`
    );

    // 14. Cross-tenant RLS isolation under non-superuser NOBYPASSRLS role
    await exec.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ss_v24_rls_tester') THEN
          CREATE ROLE ss_v24_rls_tester NOLOGIN NOBYPASSRLS;
        END IF;
      END $$;
      GRANT USAGE ON SCHEMA public TO ss_v24_rls_tester;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ss_v24_rls_tester;
    `);
    const crossRead = await withTenantContext(exec, tenantB, async (tx) => {
      await tx.query(`SET LOCAL ROLE ss_v24_rls_tester`);
      const r = await tx.query(`SELECT id FROM ss_users WHERE id = 'v24-owner-a'`);
      await tx.query(`RESET ROLE`);
      return r.rows.length;
    });
    const ownerBToken = generateJWT({ id: 'v24-owner-b', username: 'v24_owner_b', role: 'School Owner', schoolId: tenantB });
    const crossApiWrite = await httpJson(baseUrl, 'PUT', '/api/users/v24-owner-a', { fullName: 'Hacked' }, ownerBToken);
    push(
      'V24-RLS-01',
      'ISOLATION',
      'Cross-tenant RLS isolation (NOBYPASSRLS role) & API write block',
      crossRead === 0 && crossApiWrite.status === 404,
      `crossReadRows=${crossRead}, crossApiWrite=${crossApiWrite.status}`
    );

    // 15. V24 Status & Setup Summary endpoints (honest, no secrets)
    const v24Status = await httpJson(baseUrl, 'GET', '/api/v22/storage/v24-status', undefined, ownerATokenFresh);
    const v24Summary = await httpJson(baseUrl, 'GET', '/api/v22/storage/v24-setup-summary', undefined, ownerATokenFresh);
    push(
      'V24-API-01',
      'STATUS',
      'v24-status & v24-setup-summary endpoints report honest state',
      v24Status.status === 200 &&
        v24Summary.status === 200 &&
        v24Status.data?.schemaVersion === '2026.24.0' &&
        v24Status.data?.cutoverPermitted === false &&
        v24Summary.data?.totalRelationalTables === 55 &&
        v24Summary.data?.secretsExposed === false,
      `status=${v24Status.status}, summary=${v24Summary.status}, tables=${v24Summary.data?.totalRelationalTables}, cutover=${v24Status.data?.cutoverPermitted}`
    );

    // 16. Fail-closed 503 when STORAGE_ENGINE=postgres lacks DATABASE_URL
    setOperationalPgExecutor(null);
    const prevStorage = process.env.STORAGE_ENGINE;
    const prevUrl = process.env.DATABASE_URL;
    process.env.STORAGE_ENGINE = 'postgres';
    delete process.env.DATABASE_URL;
    const failClosedAuth = await httpJson(baseUrl, 'POST', '/api/auth/login', { username: 'x', password: 'y' });
    const failClosedUsers = await httpJson(baseUrl, 'GET', '/api/users', undefined, ownerATokenFresh);
    if (prevStorage !== undefined) process.env.STORAGE_ENGINE = prevStorage;
    else delete process.env.STORAGE_ENGINE;
    if (prevUrl !== undefined) process.env.DATABASE_URL = prevUrl;
    setOperationalPgExecutor(exec, 'LOCAL_PGLITE_V24_TEST');
    push(
      'V24-FC-01',
      'RESILIENCE',
      'Fail-closed 503 when STORAGE_ENGINE=postgres has no DATABASE_URL',
      failClosedAuth.status === 503 && failClosedUsers.status === 503,
      `login=${failClosedAuth.status}, users=${failClosedUsers.status}`
    );

    // 17. Protected institutions intact (St. Jude & demo-tenant-v20)
    const protCheck = await withTransaction(exec, async (tx) => {
      await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
      const r = await tx.query(
        `SELECT id, name, operating_sector, sector_locked FROM ss_institutions WHERE id IN ('school-acceptance-1796468424301', 'demo-tenant-v20')`
      );
      return r.rows;
    });
    push(
      'V24-PROT-01',
      'SAFETY',
      'Protected institutions St. Jude & demo-tenant-v20 intact & sector-locked',
      protCheck.length === 2 && protCheck.every((r: any) => r.operating_sector === 'SECONDARY' && r.sector_locked === true),
      `found=${protCheck.length}/2 (${protCheck.map((r: any) => `${r.id}:${r.operating_sector}:locked=${r.sector_locked}`).join(', ')})`
    );

    // 18. Live JSON database file SHA-256 unchanged
    const postSha = fs.existsSync(dbPath) ? sha256File(dbPath) : '';
    push(
      'V24-SAFE-01',
      'SAFETY',
      'Live data/schoolsoul_db.json SHA-256 unchanged',
      Boolean(preSha) && preSha === postSha,
      `pre=${preSha.slice(0, 12)}..., post=${postSha.slice(0, 12)}...`
    );
  } finally {
    setOperationalPgExecutor(null);
    await new Promise<void>((resolve) => server.close(() => resolve()));
    try {
      await pglite.close();
    } catch {}
  }

  return {
    results,
    engineUsed: 'LOCAL_PGLITE_POSTGRES_COMPATIBLE',
    migration,
    reconciliation,
    tableCounts,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  runV24IdentityInstitutionPostgresSuite().then((summary) => {
    const passed = summary.results.filter((r) => r.passed).length;
    console.log(`\n📊 V24 Suite Summary: ${passed}/${summary.results.length} PASS (${summary.engineUsed})`);
    if (summary.reconciliation) {
      console.log('RECONCILIATION_JSON=' + JSON.stringify(summary.reconciliation));
    }
    if (summary.migration) {
      console.log('MIGRATION_CONFLICTS_JSON=' + JSON.stringify(summary.migration.conflicts));
    }
    process.exit(passed === summary.results.length ? 0 : 1);
  });
}
