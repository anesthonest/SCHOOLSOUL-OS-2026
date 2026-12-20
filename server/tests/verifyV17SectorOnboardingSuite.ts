import http from 'http';
import fs from 'fs';
import path from 'path';
import express from 'express';
import { readServerDB, writeServerDB, initServerDatabase } from '../db/store';
import { authenticateJWT, generateJWT } from '../middleware/authMiddleware';
import {
  V17_ADDITIVE_VERSION,
  runV17AdditiveMigrations,
  rollbackV17AdditiveMigration,
} from '../db/migrations';
import onboardingV17Routes from '../routes/onboardingV17';
import authRouter from '../routes/auth';
import { sectorRouter, rulesEngineRouter } from '../routes/sectorRules';
import schoolRoutes from '../routes/school';
import { academicsRouter as academicsRoutes } from '../routes/academics';
import attendanceRoutes from '../routes/attendance';
import { higherEdRouter } from '../routes/higherEd';
import { workspaceRouter as workspaceRoutes, searchRouter } from '../routes/workspace';
import backupRouter from '../routes/backup';

export interface V17SuiteResult {
  category: string;
  id: string;
  name: string;
  status: 'PASS' | 'FAIL';
  details: string;
}

async function apiReq(
  baseUrl: string,
  method: string,
  endpoint: string,
  token?: string,
  body?: any,
  extraHeaders: Record<string, string> = {}
): Promise<{ status: number; data: any; rawText: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...extraHeaders };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const rawText = await res.text();
  let data: any;
  try {
    data = JSON.parse(rawText);
  } catch {
    data = { raw: rawText };
  }
  return { status: res.status, data, rawText };
}

export async function runV17SectorOnboardingVerification(): Promise<V17SuiteResult[]> {
  const results: V17SuiteResult[] = [];
  const assert = (cond: boolean, category: string, id: string, name: string, details: string) => {
    results.push({ category, id, name, status: cond ? 'PASS' : 'FAIL', details });
  };

  console.log('\n================================================================');
  console.log('🏫 RUNNING SCHOOLSOUL V17.0 SECTOR ONBOARDING & ISOLATION SUITE');
  console.log('================================================================\n');

  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const preTestRaw = fs.existsSync(dbPath) ? fs.readFileSync(dbPath, 'utf-8') : null;
  let server: http.Server | null = null;

  try {
    await initServerDatabase();

    const app = express();
    app.use(express.json({ limit: '25mb' }));
    app.use(authenticateJWT);
    app.use('/api/onboarding', onboardingV17Routes);
    app.use('/api/auth', authRouter);
    app.use('/api/sector', sectorRouter);
    app.use('/api/rules-engine', rulesEngineRouter);
    app.use('/api/school', schoolRoutes);
    app.use('/api/academics', academicsRoutes);
    app.use('/api/attendance', attendanceRoutes);
    app.use('/api/higher-ed', higherEdRouter);
    app.use('/api/workspace', workspaceRoutes);
    app.use('/api/search', searchRouter);
    app.use('/api/backup', backupRouter);

    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const initialDb = readServerDB();
    if (
      initialDb.schoolProfile?.id &&
      !(initialDb.v17Institutions || []).some((i: any) => i.id === initialDb.schoolProfile.id)
    ) {
      runV17AdditiveMigrations(initialDb);
      writeServerDB(initialDb);
    }
    const baselineCounts = {
      students: (initialDb.students || []).length,
      users: (initialDb.users || []).length,
      paymentRecords: (initialDb.paymentRecords || []).length,
      roles: (initialDb.roles || []).length,
    };

    // ------------------------------------------------------------------
    // 1. PUBLIC SECTOR CATALOG & ONBOARDING DRAFTS (V17-ONB)
    // ------------------------------------------------------------------
    const sectorsRes = await apiReq(baseUrl, 'GET', '/api/onboarding/sectors');
    const sectorIds = (sectorsRes.data?.sectors || []).map((s: any) => s.sector);
    assert(
      sectorsRes.status === 200 &&
        sectorIds.includes('PRIMARY') &&
        sectorIds.includes('SECONDARY') &&
        sectorIds.includes('HIGHER_EDUCATION'),
      'Onboarding Entry',
      'V17-ONB-01',
      'Public onboarding exposes all three education sectors cleanly',
      `Status=${sectorsRes.status}, Sectors=${sectorIds.join(',')}`
    );

    const badDraftRes = await apiReq(baseUrl, 'POST', '/api/onboarding/draft', undefined, {
      sector: 'UNKNOWN_SECTOR',
      payload: { schoolName: 'Bad Sector' },
    });
    assert(
      badDraftRes.status === 400,
      'Onboarding Entry',
      'V17-ONB-02',
      'Rejects invalid education sector on draft save',
      `Status=${badDraftRes.status}`
    );

    const draftSaveRes = await apiReq(baseUrl, 'POST', '/api/onboarding/draft', undefined, {
      sector: 'PRIMARY',
      institutionSubType: 'NURSERY_PRIMARY',
      currentStep: 2,
      payload: {
        schoolName: 'Sunrise Primary Test Academy',
        district: 'Wakiso',
        ownerPassword: 'ShouldNeverBeStoredInDraft123!',
      },
    });
    const draftId = draftSaveRes.data?.draft?.id;
    const draftResumeRes = await apiReq(baseUrl, 'GET', `/api/onboarding/draft/${draftId}`);
    assert(
      draftSaveRes.status === 201 &&
        draftResumeRes.status === 200 &&
        draftResumeRes.data?.draft?.payload?.schoolName === 'Sunrise Primary Test Academy' &&
        draftResumeRes.data?.draft?.payload?.ownerPassword === undefined,
      'Onboarding Entry',
      'V17-ONB-03',
      'Draft save/resume restores non-sensitive progress and strips passwords',
      `DraftId=${draftId}, ResumeStatus=${draftResumeRes.status}`
    );

    // Ensure raw stored draft in DB has zero plaintext password fields
    const dbAfterDraft = readServerDB();
    const rawDraft = (dbAfterDraft.v17OnboardingDrafts || []).find((d: any) => d.id === draftId);
    assert(
      Boolean(rawDraft) &&
        !JSON.stringify(rawDraft).includes('ShouldNeverBeStoredInDraft123!'),
      'Onboarding Entry',
      'V17-ONB-04',
      'Persisted onboarding draft never stores plaintext password secrets',
      `DraftFound=${Boolean(rawDraft)}`
    );

    // ------------------------------------------------------------------
    // 2. VALIDATION, PASSWORD HASHING & VERIFICATION GATING (V17-REG)
    // ------------------------------------------------------------------
    const invalidRegRes = await apiReq(baseUrl, 'POST', '/api/onboarding/register', undefined, {
      sector: '',
      schoolName: 'AB',
      countryCode: '',
      country: '',
      ownerUsername: 'x',
      ownerPassword: '123',
    });
    assert(
      invalidRegRes.status === 400,
      'Institution Registration',
      'V17-REG-01',
      'Registration rejects missing sector, weak password, and incomplete details',
      `Status=${invalidRegRes.status}`
    );

    const priRegRes = await apiReq(baseUrl, 'POST', '/api/onboarding/register', undefined, {
      sector: 'PRIMARY',
      institutionSubType: 'NURSERY_PRIMARY',
      schoolName: 'Kampala Bright Primary School',
      countryCode: 'UG',
      country: 'Uganda',
      district: 'Kampala',
      officialEmail: 'office@kampalabright.ac.ug',
      officialPhone: '+256700112233',
      ownerFullName: 'Grace Namukasa',
      ownerUsername: 'v17_pri_owner',
      ownerEmail: 'grace@kampalabright.ac.ug',
      ownerRole: 'Headteacher',
      ownerPassword: 'StrongPrimaryPassword!2026',
      draftId,
    });
    const priRegId = priRegRes.data?.registration?.id;
    const priRef = priRegRes.data?.referenceCode;
    const priCode = priRegRes.data?.devVerificationCode;
    assert(
      priRegRes.status === 201 && Boolean(priRegId) && Boolean(priRef) && Boolean(priCode),
      'Institution Registration',
      'V17-REG-02',
      'Primary registration creates pending record and verification challenge',
      `Status=${priRegRes.status}, Ref=${priRef}`
    );

    // Block provisioning BEFORE verification
    const unverifiedProvRes = await apiReq(baseUrl, 'POST', '/api/onboarding/provision', undefined, {
      registrationId: priRegId,
    });
    assert(
      unverifiedProvRes.status === 403 && unverifiedProvRes.data?.code === 'VERIFICATION_REQUIRED',
      'Verification Gate',
      'V17-REG-03',
      'Blocks tenant provisioning prior to verification',
      `Status=${unverifiedProvRes.status}, Code=${unverifiedProvRes.data?.code}`
    );

    // Verify stored registration password is Argon2id hashed and verification rejects wrong code
    const dbPending = readServerDB();
    const pendingReg = (dbPending.v17Registrations || []).find((r: any) => r.id === priRegId);
    const wrongVerifyRes = await apiReq(baseUrl, 'POST', '/api/onboarding/verify', undefined, {
      registrationId: priRegId,
      verificationCode: '000000',
    });
    assert(
      Boolean(pendingReg?.ownerPasswordHash?.startsWith('$argon2id$')) &&
        !JSON.stringify(pendingReg).includes('StrongPrimaryPassword!2026') &&
        wrongVerifyRes.status === 400,
      'Verification Gate',
      'V17-REG-04',
      'Owner password is Argon2id hashed and wrong verification code is rejected',
      `HashPrefix=${pendingReg?.ownerPasswordHash?.slice(0, 10)}, WrongVerifyStatus=${wrongVerifyRes.status}`
    );

    // Correct verification unlocks provisioning + public status lookup works
    const verifyOkRes = await apiReq(baseUrl, 'POST', '/api/onboarding/verify', undefined, {
      registrationId: priRegId,
      verificationCode: priCode,
    });
    const statusCheckRes = await apiReq(baseUrl, 'GET', `/api/onboarding/status/${priRef}`);
    assert(
      verifyOkRes.status === 200 &&
        verifyOkRes.data?.verificationStatus === 'VERIFIED' &&
        statusCheckRes.status === 200 &&
        statusCheckRes.data?.statusSummary?.verificationStatus === 'VERIFIED',
      'Verification Gate',
      'V17-REG-05',
      'Valid verification code unlocks provisioning and public status endpoint reports VERIFIED',
      `Verify=${verifyOkRes.status}, StatusLookup=${statusCheckRes.data?.statusSummary?.status}`
    );

    // ------------------------------------------------------------------
    // 3. IDEMPOTENT PROVISIONING FOR ALL THREE SECTORS (V17-PRV)
    // ------------------------------------------------------------------
    const paymentsBeforeProvision = (readServerDB().paymentRecords || []).length;
    const priProv1 = await apiReq(baseUrl, 'POST', '/api/onboarding/provision', undefined, {
      registrationId: priRegId,
    });
    const priProv2 = await apiReq(baseUrl, 'POST', '/api/onboarding/provision', undefined, {
      registrationId: priRegId,
    });
    const paymentsAfterProvision = (readServerDB().paymentRecords || []).length;
    const priSchoolId = priProv1.data?.institution?.id;
    assert(
      priProv1.status === 201 &&
        priProv1.data?.trialStatus === 'TRIAL_ACTIVE' &&
        priProv2.status === 200 &&
        priProv2.data?.alreadyProvisioned === true &&
        priProv2.data?.institution?.id === priSchoolId &&
        paymentsBeforeProvision === paymentsAfterProvision,
      'Tenant Provisioning',
      'V17-PRV-01',
      'Primary provisioning is idempotent, starts TRIAL_ACTIVE, and creates zero fake payments',
      `SchoolId=${priSchoolId}, RetryIdempotent=${priProv2.data?.alreadyProvisioned}, PaymentsDelta=${paymentsAfterProvision - paymentsBeforeProvision}`
    );

    // Duplicate institution / username prevention after provisioning
    const dupInstRes = await apiReq(baseUrl, 'POST', '/api/onboarding/register', undefined, {
      sector: 'PRIMARY',
      schoolName: 'Kampala Bright Primary School',
      countryCode: 'UG',
      country: 'Uganda',
      officialEmail: 'dup@kampalabright.ac.ug',
      ownerFullName: 'Dup Owner',
      ownerUsername: 'v17_dup_owner_x',
      ownerEmail: 'dupowner@kampalabright.ac.ug',
      ownerPassword: 'Password123!',
    });
    const dupUserRes = await apiReq(baseUrl, 'POST', '/api/onboarding/register', undefined, {
      sector: 'PRIMARY',
      schoolName: 'Unique Primary School',
      countryCode: 'UG',
      country: 'Uganda',
      officialEmail: 'uniq@school.ac.ug',
      ownerFullName: 'Dup User',
      ownerUsername: 'v17_pri_owner',
      ownerEmail: 'dup@school.ac.ug',
      ownerPassword: 'Password123!',
    });
    assert(
      dupInstRes.status === 409 && dupUserRes.status === 409,
      'Tenant Provisioning',
      'V17-PRV-02',
      'Duplicate institution name/country and duplicate username return 409 Conflict',
      `DupInst=${dupInstRes.status}, DupUser=${dupUserRes.status}`
    );

    // Register, verify, and provision O-Level Secondary + Higher-Ed TVET tenants
    const secReg = await apiReq(baseUrl, 'POST', '/api/onboarding/register', undefined, {
      sector: 'SECONDARY',
      institutionSubType: 'O_LEVEL',
      schoolName: 'Mbale Hills Secondary School',
      countryCode: 'UG',
      country: 'Uganda',
      district: 'Mbale',
      officialEmail: 'admin@mbalehills.ac.ug',
      ownerFullName: 'Peter Wanyama',
      ownerUsername: 'v17_sec_owner',
      ownerEmail: 'pwanyama@mbalehills.ac.ug',
      ownerRole: 'Headteacher',
      ownerPassword: 'StrongSecondaryPassword!2026',
    });
    await apiReq(baseUrl, 'POST', '/api/onboarding/verify', undefined, {
      registrationId: secReg.data?.registration?.id,
      verificationCode: secReg.data?.devVerificationCode,
    });
    const secProv = await apiReq(baseUrl, 'POST', '/api/onboarding/provision', undefined, {
      registrationId: secReg.data?.registration?.id,
    });
    const secSchoolId = secProv.data?.institution?.id;

    const heReg = await apiReq(baseUrl, 'POST', '/api/onboarding/register', undefined, {
      sector: 'HIGHER_EDUCATION',
      institutionSubType: 'TECHNICAL_VOCATIONAL',
      schoolName: 'Jinja Technical Institute',
      countryCode: 'UG',
      country: 'Uganda',
      district: 'Jinja',
      officialEmail: 'registrar@jinjatech.ac.ug',
      ownerFullName: 'Eng. Sarah Kigozi',
      ownerUsername: 'v17_he_owner',
      ownerEmail: 'skigozi@jinjatech.ac.ug',
      ownerRole: 'Vice Chancellor',
      ownerPassword: 'StrongHigherEdPassword!2026',
    });
    await apiReq(baseUrl, 'POST', '/api/onboarding/verify', undefined, {
      registrationId: heReg.data?.registration?.id,
      verificationCode: heReg.data?.devVerificationCode,
    });
    const heProv = await apiReq(baseUrl, 'POST', '/api/onboarding/provision', undefined, {
      registrationId: heReg.data?.registration?.id,
    });
    const heSchoolId = heProv.data?.institution?.id;

    const dbProvCheck = readServerDB();
    const priClasses = (dbProvCheck.schoolClasses || []).filter((c: any) => c.schoolId === priSchoolId);
    const heWorkshops = (dbProvCheck.tvetWorkshops || []).filter((w: any) => w.schoolId === heSchoolId);
    assert(
      secProv.status === 201 &&
        heProv.status === 201 &&
        priClasses.some((c: any) => /primary/i.test(c.className)) &&
        heWorkshops.length >= 1,
      'Tenant Provisioning',
      'V17-PRV-03',
      'Sector-tailored structures provisioned cleanly (Primary classes vs Higher-Ed/TVET campus & workshop)',
      `SecStatus=${secProv.status}, HeStatus=${heProv.status}, PriClasses=${priClasses.length}, HeWorkshops=${heWorkshops.length}`
    );

    // ------------------------------------------------------------------
    // 4. DEDICATED SECTOR ISOLATION, API GUARDS & TENANT SCOPING (V17-SEC)
    // ------------------------------------------------------------------
    const priLogin = await apiReq(baseUrl, 'POST', '/api/auth/login', undefined, {
      username: 'v17_pri_owner',
      password: 'StrongPrimaryPassword!2026',
    });
    const secLogin = await apiReq(baseUrl, 'POST', '/api/auth/login', undefined, {
      username: 'v17_sec_owner',
      password: 'StrongSecondaryPassword!2026',
    });
    const heLogin = await apiReq(baseUrl, 'POST', '/api/auth/login', undefined, {
      username: 'v17_he_owner',
      password: 'StrongHigherEdPassword!2026',
    });

    const priToken = priLogin.data?.token;
    const secToken = secLogin.data?.token;
    const heToken = heLogin.data?.token;

    assert(
      priLogin.status === 200 && Boolean(priToken) && secLogin.status === 200 && Boolean(secToken) && heLogin.status === 200 && Boolean(heToken),
      'Dedicated Environments',
      'V17-SEC-01',
      'Provisioned owners log in cleanly using Argon2id credentials',
      `Pri=${priLogin.status}, Sec=${secLogin.status}, He=${heLogin.status}`
    );

    // Primary tenant must receive 403 on Higher Ed & Secondary A-Level endpoints, even with spoofed headers
    const priCrossHe = await apiReq(baseUrl, 'GET', '/api/higher-ed/campuses', priToken, undefined, {
      'x-school-id': heSchoolId,
    });
    const priCrossSec = await apiReq(baseUrl, 'GET', '/api/academics/combinations', priToken);
    assert(
      priCrossHe.status === 403 &&
        priCrossHe.data?.code === 'SECTOR_ACCESS_DENIED' &&
        priCrossSec.status === 403 &&
        priCrossSec.data?.code === 'SECTOR_ACCESS_DENIED',
      'Dedicated Environments',
      'V17-SEC-02',
      'Primary tenant blocked (403 SECTOR_ACCESS_DENIED) from Secondary and Higher-Ed routes even with spoofed tenant header',
      `CrossHe=${priCrossHe.status}, CrossSec=${priCrossSec.status}`
    );

    // O-Level Secondary tenant blocked from A-Level combinations & Primary pickups
    const oLevelComboBlocked = await apiReq(baseUrl, 'GET', '/api/academics/combinations', secToken);
    const secPickupBlocked = await apiReq(baseUrl, 'GET', '/api/attendance/guardian-pickups', secToken);
    assert(
      oLevelComboBlocked.status === 403 && secPickupBlocked.status === 403,
      'Dedicated Environments',
      'V17-SEC-03',
      'O-Level Secondary tenant blocked from A-Level combinations and Primary guardian pickups',
      `Combo=${oLevelComboBlocked.status}, Pickups=${secPickupBlocked.status}`
    );

    // Higher Ed tenant accesses campuses cleanly & blocked from Primary/Secondary routes
    const heCampusesRes = await apiReq(baseUrl, 'GET', '/api/higher-ed/campuses', heToken);
    const hePickupsBlocked = await apiReq(baseUrl, 'GET', '/api/attendance/guardian-pickups', heToken);
    const heBoardingBlocked = await apiReq(baseUrl, 'GET', '/api/academics/boarding/dormitories', heToken);
    assert(
      heCampusesRes.status === 200 &&
        (heCampusesRes.data?.campuses || []).length === 1 &&
        hePickupsBlocked.status === 403 &&
        heBoardingBlocked.status === 403,
      'Dedicated Environments',
      'V17-SEC-04',
      'Higher-Ed tenant sees only its own campus and is blocked from Primary/Secondary modules',
      `Campuses=${heCampusesRes.data?.campuses?.length}, Pickups=${hePickupsBlocked.status}, Boarding=${heBoardingBlocked.status}`
    );

    // Workspace Dashboard, Multi-Campus & Search are strictly tenant- and sector-scoped
    const priDash = await apiReq(baseUrl, 'GET', '/api/workspace/dashboard', priToken);
    const heMulti = await apiReq(baseUrl, 'GET', '/api/workspace/multi-campus', heToken);
    const priSearch = await apiReq(baseUrl, 'GET', '/api/search/universal?q=Namono', priToken);
    assert(
      priDash.status === 200 &&
        priDash.data?.school?.educationSector === 'PRIMARY' &&
        JSON.stringify(priDash.data?.school?.supportedSectors) === '["PRIMARY"]' &&
        heMulti.status === 200 &&
        (heMulti.data?.campuses || []).every((c: any) => c.schoolId === heSchoolId) &&
        priSearch.status === 200 &&
        (priSearch.data?.results || []).length === 0,
      'Dedicated Environments',
      'V17-SEC-05',
      'Workspace dashboard, multi-campus & universal search strictly enforce tenant + single-sector boundaries',
      `PriSector=${priDash.data?.school?.educationSector}, HeCampuses=${heMulti.data?.campuses?.length}, PriLeakSearchCount=${priSearch.data?.results?.length}`
    );

    // Secondary Boarding tenant access passes cleanly while Primary is denied boarding
    const secBoardingOk = await apiReq(baseUrl, 'GET', '/api/academics/boarding/dormitories', secToken);
    const priBoardingDenied = await apiReq(baseUrl, 'GET', '/api/academics/boarding/dormitories', priToken);
    assert(
      secBoardingOk.status === 200 && priBoardingDenied.status === 403,
      'Dedicated Environments',
      'V17-SEC-06',
      'Secondary tenant accesses Secondary boarding dormitories while Primary receives 403',
      `SecBoarding=${secBoardingOk.status}, PriBoarding=${priBoardingDenied.status}`
    );

    // ------------------------------------------------------------------
    // 5. SECTOR LOCK & GOVERNED SECTOR-CHANGE WORKFLOW (V17-GOV)
    // ------------------------------------------------------------------
    const directSwitchSectorCfg = await apiReq(baseUrl, 'PUT', '/api/sector/config', priToken, {
      educationSector: 'SECONDARY',
    });
    const directSwitchSchoolProf = await apiReq(baseUrl, 'PUT', '/api/school/profile', priToken, {
      educationSector: 'HIGHER_EDUCATION',
    });
    assert(
      directSwitchSectorCfg.status === 403 &&
        directSwitchSectorCfg.data?.code === 'SECTOR_LOCKED_USE_GOVERNANCE' &&
        directSwitchSchoolProf.status === 403 &&
        directSwitchSchoolProf.data?.code === 'SECTOR_LOCKED_USE_GOVERNANCE',
      'Sector Governance',
      'V17-GOV-01',
      'Instant sector switches via settings APIs return 403 SECTOR_LOCKED_USE_GOVERNANCE',
      `SectorCfg=${directSwitchSectorCfg.status}, Profile=${directSwitchSchoolProf.status}`
    );

    // Seed second executive officer in Primary school for SoD check
    const dbForGov = readServerDB();
    const priApproverUser = {
      id: `usr-v17-pri-approver`,
      schoolId: priSchoolId,
      fullName: 'Samuel Okurut',
      username: 'v17_pri_approver',
      role: 'Administrator',
      status: 'Active',
    };
    dbForGov.users.push(priApproverUser as any);
    writeServerDB(dbForGov);
    const priApproverToken = generateJWT({
      id: priApproverUser.id,
      username: priApproverUser.username,
      role: priApproverUser.role,
      schoolId: priSchoolId,
    });

    const submitGovRes = await apiReq(baseUrl, 'POST', '/api/sector/change-requests', priToken, {
      requestedSector: 'SECONDARY',
      requestedSubType: 'O_LEVEL',
      justification: 'Board resolution #2026-14 transitioning campus charter to O-Level Secondary.',
    });
    const govReqId = submitGovRes.data?.request?.id;
    assert(
      submitGovRes.status === 201 && Boolean(govReqId) && submitGovRes.data?.request?.status === 'PENDING_ASSESSMENT',
      'Sector Governance',
      'V17-GOV-02',
      'Authorized officer submits formal sector-change request',
      `Status=${submitGovRes.status}, ReqId=${govReqId}`
    );

    const assessGovRes = await apiReq(
      baseUrl,
      'POST',
      `/api/sector/change-requests/${govReqId}/assess`,
      priToken
    );
    const dbAfterAssess = readServerDB();
    const snapId = assessGovRes.data?.request?.backupSnapshotId;
    const snapRecorded = (dbAfterAssess.backupHistory || []).some((b: any) => b.id === snapId);
    assert(
      assessGovRes.status === 200 && Boolean(snapId) && snapRecorded,
      'Sector Governance',
      'V17-GOV-03',
      'Compatibility assessment generates impact summary and records pre-migration backup snapshot',
      `Assess=${assessGovRes.status}, Snapshot=${snapId}, Recorded=${snapRecorded}`
    );

    // Same user trying to approve own request MUST hit Separation of Duties (403)
    const selfApproveRes = await apiReq(
      baseUrl,
      'POST',
      `/api/sector/change-requests/${govReqId}/decide`,
      priToken,
      { decision: 'APPROVE', decisionNotes: 'Self approve attempt' }
    );
    assert(
      selfApproveRes.status === 403,
      'Sector Governance',
      'V17-GOV-04',
      'Separation of Duties prevents requester from approving their own sector change',
      `SelfApproveStatus=${selfApproveRes.status}`
    );

    // Second executive officer approves the transition cleanly -> institution locks to new sector
    const secondApproveRes = await apiReq(
      baseUrl,
      'POST',
      `/api/sector/change-requests/${govReqId}/decide`,
      priApproverToken,
      { decision: 'APPROVE', decisionNotes: 'Verified charter and pre-change backup.' }
    );
    const priAfterGov = await apiReq(baseUrl, 'GET', '/api/sector/config', priToken);
    assert(
      secondApproveRes.status === 200 &&
        secondApproveRes.data?.activeSector === 'SECONDARY' &&
        priAfterGov.data?.sector === 'SECONDARY',
      'Sector Governance',
      'V17-GOV-05',
      'Second executive officer approves governed sector change and updates tenant lock cleanly',
      `Decide=${secondApproveRes.status}, NewSector=${priAfterGov.data?.sector}`
    );

    // ------------------------------------------------------------------
    // 6. EXISTING INSTITUTION MIGRATION, FLAGS & ROLLBACK SAFETY (V17-MIG)
    // ------------------------------------------------------------------
    const migDbCheck = readServerDB();
    const mainSchoolId = migDbCheck.schoolProfile?.id || 'school-ug-001';
    const migratedMainInst = (migDbCheck.v17Institutions || []).find((i: any) => i.id === mainSchoolId);
    assert(
      migDbCheck.v17SchemaVersion === V17_ADDITIVE_VERSION &&
        Boolean(migratedMainInst?.sectorLocked) &&
        baselineCounts.students === (migDbCheck.students || []).length &&
        baselineCounts.users <= (migDbCheck.users || []).length &&
        baselineCounts.roles <= (migDbCheck.roles || []).length,
      'Legacy Migration',
      'V17-MIG-01',
      '2026.17.0 migration locks existing main institution while preserving all V1-V16 records',
      `Schema=${migDbCheck.v17SchemaVersion}, Locked=${migratedMainInst?.sectorLocked}, Students=${(migDbCheck.students || []).length}`
    );

    // Simulate legacy conflicting schoolType + supportedSectors -> migration flags ambiguity without silent data loss
    const conflictDb = readServerDB();
    conflictDb.v17MigrationHistory = (conflictDb.v17MigrationHistory || []).filter(
      (m: any) => m.version !== V17_ADDITIVE_VERSION
    );
    conflictDb.v17SchemaVersion = '2026.16.0';
    conflictDb.schoolProfile.schoolType = 'K12_COMBINED';
    conflictDb.schoolProfile.supportedSectors = ['PRIMARY', 'SECONDARY'];
    conflictDb.v17AmbiguousSectorFlags = [];
    const migSecondPass = runV17AdditiveMigrations(conflictDb);
    const migThirdPass = runV17AdditiveMigrations(conflictDb);
    const createdFlag = (conflictDb.v17AmbiguousSectorFlags || []).find(
      (f: any) => f.schoolId === conflictDb.schoolProfile.id && f.status === 'OPEN_REVIEW'
    );
    assert(
      migSecondPass.migrated &&
        !migThirdPass.migrated &&
        Boolean(createdFlag),
      'Legacy Migration',
      'V17-MIG-02',
      'V17 migration is idempotent and flags ambiguous multi-sector legacy profiles cleanly',
      `SecondRun=${migSecondPass.migrated}, IdempotentThird=${!migThirdPass.migrated}, FlagId=${createdFlag?.id}`
    );

    writeServerDB(conflictDb);

    // Resolve the ambiguous flag via governance endpoint using existing admin
    const adminUser = (conflictDb.users || []).find(
      (u: any) => u.schoolId === conflictDb.schoolProfile.id && (u.role === 'Administrator' || u.role === 'Headteacher')
    );
    const mainAdminToken = generateJWT({
      id: adminUser.id,
      username: adminUser.username,
      role: adminUser.role,
      schoolId: conflictDb.schoolProfile.id,
    });
    const resolveFlagRes = await apiReq(
      baseUrl,
      'POST',
      `/api/sector/migration-flags/${createdFlag.id}/resolve`,
      mainAdminToken,
      {
        confirmedSector: 'SECONDARY',
        confirmedSubType: 'O_AND_A_LEVEL',
        resolutionNote: 'Confirmed Secondary campus with O-Level & A-Level divisions.',
      }
    );
    assert(
      resolveFlagRes.status === 200 &&
        resolveFlagRes.data?.flag?.status === 'CONFIRMED_LOCKED' &&
        resolveFlagRes.data?.activeSector === 'SECONDARY',
      'Legacy Migration',
      'V17-MIG-03',
      'Authorized admin confirms and resolves ambiguous migration flag cleanly',
      `ResolveStatus=${resolveFlagRes.status}, FlagStatus=${resolveFlagRes.data?.flag?.status}`
    );

    // Reversible rollback + re-apply preserves all records
    const rbDb = readServerDB();
    const studentsCountBeforeRollback = (rbDb.students || []).length;
    const rbResult = rollbackV17AdditiveMigration(rbDb);
    const reapplyResult = runV17AdditiveMigrations(rbDb);
    assert(
      rbResult.success &&
        reapplyResult.migrated &&
        (rbDb.students || []).length === studentsCountBeforeRollback &&
        rbDb.v17SchemaVersion === V17_ADDITIVE_VERSION,
      'Legacy Migration',
      'V17-MIG-04',
      'V17 migration rollback & re-apply executes safely with zero learner record loss',
      `Rollback=${rbResult.success}, Reapply=${reapplyResult.migrated}, Students=${(rbDb.students || []).length}`
    );

    console.log('\n================================================================');
    console.log('✅ V17.0 SECTOR ONBOARDING & ISOLATION SUITE COMPLETED');
    console.log('================================================================\n');
    return results;
  } finally {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    if (preTestRaw !== null) {
      fs.writeFileSync(dbPath, preTestRaw, 'utf-8');
    }
  }
}
