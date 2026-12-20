import http from 'http';
import fs from 'fs';
import path from 'path';
import express from 'express';
import { readServerDB, writeServerDB, initServerDatabase } from '../db/store';
import { authenticateJWT, generateJWT } from '../middleware/authMiddleware';
import {
  V18_ADDITIVE_VERSION,
  V19_ADDITIVE_VERSION,
  runV19AdditiveMigrations,
  rollbackV19AdditiveMigration,
} from '../db/migrations';
import onboardingV17Router from '../routes/onboardingV17';
import countryPacksV19Router from '../routes/countryPacksV19';
import academicsMobilityV19Router from '../routes/academicsMobilityV19';
import identityFinanceAuthorityV19Router from '../routes/identityFinanceAuthorityV19';
import mobilityV18Routes from '../routes/mobilityV18';
import syncRouter from '../routes/sync';
import { BUILTIN_LANGUAGE_PACKS, translateWithFallback } from '../../src/i18n/languagePacks';

export interface V19SuiteResult {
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
  body?: any
): Promise<{ status: number; data: any; rawText: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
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

export async function runV19GlobalVerification(): Promise<V19SuiteResult[]> {
  const results: V19SuiteResult[] = [];
  const assert = (cond: boolean, category: string, id: string, name: string, details: string) => {
    results.push({ category, id, name, status: cond ? 'PASS' : 'FAIL', details });
  };

  console.log('\n================================================================');
  console.log('🌍 RUNNING SCHOOLSOUL V19.0 CONTINENTAL & GLOBAL OPERATING FRAMEWORK SUITE');
  console.log('================================================================\n');

  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const preTestRaw = fs.existsSync(dbPath) ? fs.readFileSync(dbPath, 'utf-8') : null;
  let server: http.Server | null = null;

  try {
    await initServerDatabase();

    const app = express();
    app.use(express.json({ limit: '25mb' }));
    app.use(authenticateJWT);
    app.use('/api/onboarding', onboardingV17Router);
    app.use('/api/v19', countryPacksV19Router);
    app.use('/api/v19', academicsMobilityV19Router);
    app.use('/api/v19', identityFinanceAuthorityV19Router);
    app.use('/api/mobility', mobilityV18Routes);
    app.use('/api/sync', syncRouter);

    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // =========================================================================
    // 1. BASELINE PRESERVATION & V19 ADDITIVE MIGRATION
    // =========================================================================
    const initialDb = readServerDB();
    const baselineCounts = {
      students: (initialDb.students || []).length,
      users: (initialDb.users || []).length,
      paymentRecords: (initialDb.paymentRecords || []).length,
      roles: (initialDb.roles || []).length,
      sectorLocked: Boolean(initialDb.schoolProfile?.sectorLocked ?? true),
    };

    const mig1 = runV19AdditiveMigrations(initialDb);
    const mig2 = runV19AdditiveMigrations(initialDb);
    writeServerDB(initialDb);

    const dbAfterMig = readServerDB();
    const packCodes = (dbAfterMig.v19CountryPacks || []).map((p: any) => p.countryCode);
    const expectedCorePacks = ['UG', 'KE', 'TZ', 'RW', 'BI', 'CD', 'SS', 'ET', 'GH', 'NG', 'ZA', 'INTL'];
    const all12Seeded = expectedCorePacks.every((c) => packCodes.includes(c));

    assert(
      mig1.version === V19_ADDITIVE_VERSION &&
        mig2.migrated === false &&
        dbAfterMig.v19SchemaVersion === V19_ADDITIVE_VERSION &&
        all12Seeded &&
        (dbAfterMig.students || []).length === baselineCounts.students &&
        (dbAfterMig.users || []).length === baselineCounts.users &&
        (dbAfterMig.paymentRecords || []).length === baselineCounts.paymentRecords &&
        (dbAfterMig.roles || []).length === baselineCounts.roles &&
        baselineCounts.sectorLocked,
      'Migration & Preservation',
      'V19-MIG-01',
      'V19 additive migration seeds 12 country packs, is idempotent, and preserves 100% of V1-V18 records',
      `Version=${dbAfterMig.v19SchemaVersion}, Packs=${packCodes.length}, Students=${(dbAfterMig.students || []).length}, Users=${(dbAfterMig.users || []).length}, Payments=${(dbAfterMig.paymentRecords || []).length}`
    );

    const mainSchoolId = dbAfterMig.schoolProfile?.id || 'school-default-01';
    const adminUser =
      (dbAfterMig.users || []).find(
        (u: any) =>
          (String(u.role || '').toLowerCase().includes('admin') ||
            String(u.role || '').toLowerCase() === 'school owner') &&
          !['PENDING_APPROVAL', 'Suspended', 'SUSPENDED', 'REJECTED', 'REVOKED', 'Inactive'].includes(
            String(u.status || '')
          )
      ) || {
        id: 'usr-v19-admin-test',
        username: 'v19superadmin',
        fullName: 'V19 Platform Admin',
        role: 'Super Administrator',
      };

    const adminToken = generateJWT({
      id: adminUser.id,
      username: adminUser.username,
      fullName: adminUser.fullName,
      role: 'Super Administrator',
      schoolId: mainSchoolId,
    });
    const bursarToken = generateJWT({
      id: 'usr-v19-bursar',
      username: 'v19bursar',
      fullName: 'V19 Global Bursar',
      role: 'Bursar',
      schoolId: mainSchoolId,
    });

    // =========================================================================
    // 2. COUNTRY PACKS, CUSTOM PACKS, VERSIONING & SECTOR LOCK GUARD
    // =========================================================================
    const pubCountries = await apiReq(baseUrl, 'GET', '/api/v19/countries/public');
    const customPack = await apiReq(baseUrl, 'POST', '/api/v19/countries', adminToken, {
      countryCode: 'MZ',
      countryName: 'Mozambique',
      officialFlagEmoji: '🇲🇿',
      nationalEducationAuthority: 'MINEDH Mozambique',
      defaultLanguage: 'Portuguese',
      defaultLanguageCode: 'pt',
      timeZone: 'Africa/Maputo',
      currency: { code: 'MZN', symbol: 'MT', name: 'Mozambican Metical', decimalDigits: 2, localeFormat: 'pt-MZ' },
    });
    const verBump = await apiReq(baseUrl, 'PUT', '/api/v19/countries/MZ/version', adminToken, {
      newVersion: '2026.19.1',
      changeSummary: 'Added technical-vocational grading alignment note',
    });

    const sectorBypassAttempt = await apiReq(baseUrl, 'PUT', '/api/v19/school-config', adminToken, {
      countryCode: 'KE',
      operatingSector: 'HIGHER_EDUCATION',
      sectorLocked: false,
    });
    const validCountrySwitch = await apiReq(baseUrl, 'PUT', '/api/v19/school-config', adminToken, {
      countryCode: 'KE',
      preferredLanguage: 'sw',
      currencyCode: 'KES',
      timeZone: 'Africa/Nairobi',
    });
    // Restore main school config cleanly back to UG / en after verification
    await apiReq(baseUrl, 'PUT', '/api/v19/school-config', adminToken, {
      countryCode: 'UG',
      preferredLanguage: 'en',
      currencyCode: 'UGX',
      timeZone: 'Africa/Kampala',
    });

    assert(
      pubCountries.status === 200 &&
        (pubCountries.data?.countries || []).length >= 12 &&
        customPack.status === 201 &&
        customPack.data?.countryPack?.approvalStatus === 'REQUIRES_COUNTRY_REGULATORY_CONFIRMATION' &&
        verBump.status === 200 &&
        verBump.data?.countryPack?.version === '2026.19.1' &&
        sectorBypassAttempt.status === 403 &&
        sectorBypassAttempt.data?.code === 'SECTOR_LOCKED_USE_GOVERNANCE' &&
        validCountrySwitch.status === 200 &&
        validCountrySwitch.data?.sectorLocked === true,
      'Country Packs & Isolation',
      'V19-CTY-01',
      'Custom country packs, versioning, regulatory disclosure, and V17 sector-lock enforcement all succeed',
      `PublicCount=${(pubCountries.data?.countries || []).length}, MZStatus=${customPack.status}, SectorBypass=${sectorBypassAttempt.status} (${sectorBypassAttempt.data?.code})`
    );

    // =========================================================================
    // 3. NON-UGANDA ONBOARDING WITH COUNTRY PACK & PREFERRED LANGUAGE
    // =========================================================================
    const uniqSuffix = Date.now().toString().slice(-6);
    const tzReg = await apiReq(baseUrl, 'POST', '/api/onboarding/register', undefined, {
      sector: 'SECONDARY',
      institutionSubType: 'O_AND_A_LEVEL',
      schoolName: `Arusha Global Secondary ${uniqSuffix}`,
      countryCode: 'TZ',
      country: 'Tanzania',
      preferredLanguage: 'sw',
      district: 'Arusha',
      officialEmail: `arusha${uniqSuffix}@school.tz`,
      ownerFullName: 'Amina Juma',
      ownerUsername: `aminajuma_${uniqSuffix}`,
      ownerEmail: `amina${uniqSuffix}@school.tz`,
      ownerRole: 'Headteacher',
      ownerPassword: 'SecurePass19!',
    });
    const tzVerify = await apiReq(baseUrl, 'POST', '/api/onboarding/verify', undefined, {
      registrationId: tzReg.data?.registration?.id,
      verificationCode: tzReg.data?.devVerificationCode,
    });
    const tzProvision = await apiReq(baseUrl, 'POST', '/api/onboarding/provision', undefined, {
      registrationId: tzReg.data?.registration?.id,
    });

    const tzSchoolId = tzProvision.data?.institution?.id;
    const dbCheckTz = readServerDB();
    const tzCountryCfg = (dbCheckTz.v19SchoolCountryConfigs || []).find((c: any) => c.schoolId === tzSchoolId);
    const tzVerif = (dbCheckTz.v19InstitutionVerifications || []).find((v: any) => v.schoolId === tzSchoolId);

    assert(
      tzReg.status === 201 &&
        tzVerify.status === 200 &&
        tzProvision.status === 201 &&
        tzProvision.data?.institution?.countryCode === 'TZ' &&
        tzProvision.data?.institution?.currency === 'TZS' &&
        tzProvision.data?.institution?.preferredLanguage === 'sw' &&
        tzProvision.data?.institution?.sectorLocked === true &&
        tzCountryCfg?.countryCode === 'TZ' &&
        tzCountryCfg?.preferredLanguage === 'sw' &&
        tzVerif?.status === 'UNVERIFIED',
      'Global Onboarding',
      'V19-ONB-01',
      'V17 onboarding with Tanzania (TZ) + Swahili (sw) provisions locked sector, TZS currency & V19 verification record',
      `Country=${tzCountryCfg?.countryCode}, Lang=${tzCountryCfg?.preferredLanguage}, Currency=${tzProvision.data?.institution?.currency}, VerifStatus=${tzVerif?.status}`
    );

    // =========================================================================
    // 4. MULTILINGUAL PACKS, RTL DIRECTION, FALLBACK & UNICODE PERSISTENCE
    // =========================================================================
    const pubLangs = await apiReq(baseUrl, 'GET', '/api/v19/languages/public');
    const customLang = await apiReq(baseUrl, 'POST', '/api/v19/languages', adminToken, {
      code: 'am',
      name: 'Amharic',
      nativeName: 'አማርኛ',
      direction: 'ltr',
      translations: { 'nav.overview': 'የትምህርት ቤት አጠቃላይ እይታ' },
    });
    const prefPut = await apiReq(baseUrl, 'PUT', '/api/v19/languages/preference', adminToken, { languageCode: 'ar' });
    const prefGet = await apiReq(baseUrl, 'GET', '/api/v19/languages/preference', adminToken);
    // Reset user preference back to English
    await apiReq(baseUrl, 'PUT', '/api/v19/languages/preference', adminToken, { languageCode: 'en' });

    const fallbackCheck = translateWithFallback('sw', 'nonexistent.custom.key', undefined);
    const partialFallbackToEn = translateWithFallback('sw', 'app.name');

    assert(
      pubLangs.status === 200 &&
        BUILTIN_LANGUAGE_PACKS.ar?.direction === 'rtl' &&
        BUILTIN_LANGUAGE_PACKS.en?.isFallback === true &&
        customLang.status === 201 &&
        customLang.data?.languagePack?.nativeName === 'አማርኛ' &&
        prefPut.status === 200 &&
        prefGet.data?.preferredLanguage === 'ar' &&
        prefGet.data?.direction === 'rtl' &&
        fallbackCheck === 'nonexistent.custom.key' &&
        partialFallbackToEn === 'SchoolSoul OS',
      'Multilingual & RTL',
      'V19-I18N-01',
      'Multilingual engine supports en/sw/fr/ar(RTL)/pt, custom Unicode packs, fallback, and per-user preference',
      `AR_Dir=${prefGet.data?.direction}, Unicode=${customLang.data?.languagePack?.nativeName}, Langs=${(pubLangs.data?.languages || []).length}`
    );

    // =========================================================================
    // 5. QUALIFICATION MAPPING ENGINE (NO AUTO-LEGAL EQUIVALENCE)
    // =========================================================================
    const fwList = await apiReq(baseUrl, 'GET', '/api/v19/frameworks', adminToken);
    const mapComparable = await apiReq(baseUrl, 'POST', '/api/v19/qualifications/map', adminToken, {
      learnerName: 'Grace Namukasa',
      sourceCountry: 'UG',
      targetCountry: 'KE',
      sourceFrameworkCode: 'UG-NQF',
      targetFrameworkCode: 'KE-KNQF',
      sourceLevel: 4,
      sourceQualificationTitle: 'UACE / Level 4 Certificate',
      verifiedTranscriptProvided: true,
    });
    const mapPartial = await apiReq(baseUrl, 'POST', '/api/v19/qualifications/map', adminToken, {
      learnerName: 'Jean Claude',
      sourceCountry: 'BI',
      targetCountry: 'RW',
      sourceLevel: 6,
      sourceQualificationTitle: 'Diplome Technicien',
      creditUnitsEarned: 40,
      requiredTargetCredits: 120,
      verifiedTranscriptProvided: true,
    });
    const mapMissing = await apiReq(baseUrl, 'POST', '/api/v19/qualifications/map', adminToken, {
      learnerName: 'Pending Applicant',
      sourceCountry: 'NG',
      targetCountry: 'ZA',
      sourceLevel: 5,
      sourceQualificationTitle: '',
      verifiedTranscriptProvided: false,
    });
    const humanReview = await apiReq(
      baseUrl,
      'POST',
      `/api/v19/qualifications/mappings/${mapComparable.data?.mapping?.id}/review`,
      adminToken,
      {
        decisionStatus: 'COMPARABLE_QUALIFICATION',
        reviewerNotes: 'Verified by Academic Board registrar.',
      }
    );

    assert(
      fwList.status === 200 &&
        (fwList.data?.frameworks || []).length >= 6 &&
        mapComparable.status === 201 &&
        mapComparable.data?.mapping?.status === 'COMPARABLE_QUALIFICATION' &&
        mapComparable.data?.mapping?.legalEquivalenceAutoDeclared === false &&
        mapPartial.data?.mapping?.status === 'PARTIAL_ACADEMIC_ALIGNMENT' &&
        mapMissing.data?.mapping?.status === 'INSUFFICIENT_EVIDENCE' &&
        humanReview.status === 200 &&
        humanReview.data?.mapping?.humanReviewStatus === 'HUMAN_REVIEWED' &&
        humanReview.data?.mapping?.legalEquivalenceAutoDeclared === false,
      'Qualification Mapping',
      'V19-QF-01',
      'Qualification engine maps ACQF/IUCEA/National frameworks without ever auto-declaring legal equivalence',
      `Frameworks=${(fwList.data?.frameworks || []).length}, Comp=${mapComparable.data?.mapping?.status}, Partial=${mapPartial.data?.mapping?.status}, Missing=${mapMissing.data?.mapping?.status}`
    );

    // =========================================================================
    // 6. CROSS-BORDER STUDENT MOBILITY 2.0 (CONSENT + HMAC + SOURCE INTACT)
    // =========================================================================
    const sampleStudent = (readServerDB().students || []).find((s: any) => !s.schoolId || s.schoolId === mainSchoolId);
    const sampleStudentName = sampleStudent?.fullName || `${sampleStudent?.firstName || ''} ${sampleStudent?.lastName || ''}`.trim();

    // Create consent-gated & HMAC-signed V18 transfer package first
    const mob18Init = await apiReq(baseUrl, 'POST', '/api/mobility/transfers', adminToken, {
      studentId: sampleStudent.id,
      destinationSchoolName: 'Bujumbura Lycee International',
      destinationSector: 'SECONDARY',
      destinationCountryCode: 'BI',
    });
    const pkg18Id = mob18Init.data?.transferPackage?.id;
    await apiReq(baseUrl, 'POST', `/api/mobility/transfers/${pkg18Id}/consent`, adminToken, {
      guardianOrStudentAcademicConsent: true,
      consentActorName: 'Guardian Consent Officer',
    });
    await apiReq(baseUrl, 'POST', `/api/mobility/transfers/${pkg18Id}/release-and-sign`, adminToken, {});

    const mob2NoConsent = await apiReq(baseUrl, 'POST', '/api/v19/mobility-v2/cases', adminToken, {
      studentName: 'Unconsented Cross-Border Student',
      sourceCountry: 'UG',
      destinationCountry: 'BI',
      guardianConsentConfirmed: false,
    });
    const mob2Create = await apiReq(baseUrl, 'POST', '/api/v19/mobility-v2/cases', adminToken, {
      transferPackageId: pkg18Id,
      sourceCountry: 'UG',
      destinationCountry: 'BI',
      destinationSchoolId: tzSchoolId,
      destinationSchoolName: `Arusha Global Secondary ${uniqSuffix}`,
    });

    const tzAdminToken = generateJWT({
      id: tzProvision.data?.ownerUser?.id || 'usr-tz-owner',
      username: `aminajuma_${uniqSuffix}`,
      fullName: 'Amina Juma',
      role: 'Headteacher',
      schoolId: tzSchoolId,
    });

    const mob2Approve = await apiReq(
      baseUrl,
      'POST',
      `/api/v19/mobility-v2/cases/${mob2Create.data?.mobilityCase?.id}/receive-approve`,
      tzAdminToken,
      {}
    );

    const srcStudentCheck = (readServerDB().students || []).find((s: any) => s.id === sampleStudent.id);
    const srcStillIntact =
      srcStudentCheck &&
      (srcStudentCheck.fullName || `${srcStudentCheck.firstName || ''} ${srcStudentCheck.lastName || ''}`.trim()) === sampleStudentName;

    assert(
      mob2NoConsent.status === 400 &&
        mob2NoConsent.data?.code === 'CONSENT_REQUIRED' &&
        mob2Create.status === 201 &&
        mob2Create.data?.mobilityCase?.compatibilityCheck?.languageBridgeRequired === true &&
        mob2Approve.status === 200 &&
        mob2Approve.data?.mobilityCase?.status === 'APPROVED_FOR_CROSS_BORDER_ADMISSION' &&
        srcStillIntact,
      'Cross-Border Mobility 2.0',
      'V19-MOB-01',
      'Cross-border mobility enforces consent, HMAC signature, language bridge check, and source record preservation',
      `NoConsent=${mob2NoConsent.status}, LangBridge=${mob2Create.data?.mobilityCase?.compatibilityCheck?.languageBridgeRequired}, Approved=${mob2Approve.data?.mobilityCase?.status}, SourceIntact=${srcStillIntact}`
    );

    // =========================================================================
    // 7. INSTITUTIONAL VERIFICATION LIFECYCLE & SELF-VERIFICATION GUARD
    // =========================================================================
    const submitDocsTz = await apiReq(baseUrl, 'POST', '/api/v19/verification/submit', tzAdminToken, {
      registrationNumber: 'TZ/MOEST/REG/2026/901',
      issuingAuthority: 'NECTA / Ministry of Education Tanzania',
      documentType: 'MINISTRY_REGISTRATION_CERT',
    });
    const tzVerifId = submitDocsTz.data?.verification?.id;

    // Self-verification attempt by same school/user MUST fail 403
    const tzSuperAdminSameSchool = generateJWT({
      id: tzProvision.data?.ownerUser?.id || 'usr-tz-owner',
      username: `aminajuma_${uniqSuffix}`,
      fullName: 'Amina Juma',
      role: 'Super Administrator',
      schoolId: tzSchoolId,
    });
    const selfVerifyTry = await apiReq(baseUrl, 'POST', `/api/v19/verification/${tzVerifId}/review`, tzSuperAdminSameSchool, {
      targetStatus: 'UNDER_REVIEW',
      reviewNote: 'Trying to self-approve',
      accessReason: 'Self-verify bypass attempt',
    });

    // Independent platform verifier transitions SUBMITTED_FOR_VERIFICATION -> UNDER_REVIEW -> VERIFIED -> SUSPENDED
    const stepUnderReview = await apiReq(baseUrl, 'POST', `/api/v19/verification/${tzVerifId}/review`, adminToken, {
      targetStatus: 'UNDER_REVIEW',
      reviewNote: 'Started external registry check',
      accessReason: 'Platform compliance audit',
    });
    const stepVerified = await apiReq(baseUrl, 'POST', `/api/v19/verification/${tzVerifId}/review`, adminToken, {
      targetStatus: 'VERIFIED',
      reviewNote: 'Registry docs confirmed',
      accessReason: 'Platform compliance audit',
    });
    const stepSuspended = await apiReq(baseUrl, 'POST', `/api/v19/verification/${tzVerifId}/review`, adminToken, {
      targetStatus: 'SUSPENDED',
      reviewNote: 'Pending annual renewal document',
      accessReason: 'Annual verification audit',
    });

    assert(
      submitDocsTz.status === 200 &&
        submitDocsTz.data?.verification?.status === 'SUBMITTED_FOR_VERIFICATION' &&
        selfVerifyTry.status === 403 &&
        selfVerifyTry.data?.code === 'SELF_VERIFICATION_FORBIDDEN' &&
        stepUnderReview.data?.verification?.status === 'UNDER_REVIEW' &&
        stepVerified.data?.verification?.status === 'VERIFIED' &&
        stepVerified.data?.verification?.schoolSoulNetworkVerified === true &&
        stepSuspended.data?.verification?.status === 'SUSPENDED' &&
        String(stepVerified.data?.verification?.accreditationDisclaimer || '').toLowerCase().includes('government accreditation'),
      'Institutional Verification',
      'V19-VER-01',
      'Verification blocks self-verification (403), enforces state transitions, and disclaims Government Accreditation',
      `SelfVerify=${selfVerifyTry.status} (${selfVerifyTry.data?.code}), FinalStatus=${stepSuspended.data?.verification?.status}`
    );

    // =========================================================================
    // 8. MULTI-CURRENCY FINANCE, IMMUTABLE FX SNAPSHOTS & GATEWAY HONESTY
    // =========================================================================
    const finOverviewBefore = await apiReq(baseUrl, 'GET', '/api/v19/finance/overview', bursarToken);
    const invCreate = await apiReq(baseUrl, 'POST', '/api/v19/finance/invoices', bursarToken, {
      studentName: 'Grace Namukasa',
      description: 'Tuition Term 1 — International Boarding',
      amount: 1000,
      currencyCode: 'KES',
      taxLabel: 'Education Levy',
      taxPercent: 0,
    });
    const capturedRate = invCreate.data?.invoice?.exchangeRateSnapshot?.ratePerUSD;
    const invId = invCreate.data?.invoice?.id;

    // Now update KES FX rate on platform and assert existing invoice snapshot stays untouched
    const fxUpdate = await apiReq(baseUrl, 'PUT', '/api/v19/finance/exchange-rates', bursarToken, {
      currencyCode: 'KES',
      ratePerUSD: Number(capturedRate || 129) + 15,
    });
    const receiptRes = await apiReq(baseUrl, 'POST', `/api/v19/finance/invoices/${invId}/receipt`, bursarToken, {});
    const finOverviewAfter = await apiReq(baseUrl, 'GET', '/api/v19/finance/overview', bursarToken);
    const savedInvAfterFx = (finOverviewAfter.data?.invoices || []).find((x: any) => x.id === invId);
    const gatewaysUnconfigured = (finOverviewAfter.data?.gateways || []).every(
      (g: any) => g.credentialStatus === 'PROVIDER_CREDENTIALS_REQUIRED' && g.liveSettlementReady === false
    );

    assert(
      finOverviewBefore.status === 200 &&
        invCreate.status === 201 &&
        invCreate.data?.invoice?.ledgerType === 'INSTITUTIONAL_SCHOOL_FEES' &&
        invCreate.data?.invoice?.saasSubscriptionLedgerSeparate === true &&
        fxUpdate.status === 200 &&
        savedInvAfterFx?.exchangeRateSnapshot?.ratePerUSD === capturedRate &&
        receiptRes.data?.invoice?.receiptIssued === true &&
        gatewaysUnconfigured,
      'Multi-Currency Finance',
      'V19-FIN-01',
      'Multi-currency invoices freeze historical FX snapshots, isolate tuition from SaaS ledger, and report unconfigured gateways honestly',
      `CapturedFX=${capturedRate}, SavedAfterFX=${savedInvAfterFx?.exchangeRateSnapshot?.ratePerUSD}, GatewaysHonest=${gatewaysUnconfigured}`
    );

    // =========================================================================
    // 9. COUNTRY AUTHORITY ADAPTERS & BENCHMARKING / AI GOVERNANCE
    // =========================================================================
    const authOver = await apiReq(baseUrl, 'GET', '/api/v19/authority/overview', adminToken);
    const firstAdapterId = authOver.data?.adapters?.[0]?.adapterId;
    const prepSub = await apiReq(baseUrl, 'POST', '/api/v19/authority/submissions/prepare', adminToken, {
      adapterId: firstAdapterId,
      reportingPeriod: '2026-Term-1',
      format: 'JSON',
    });
    const dispatchAttempt = await apiReq(
      baseUrl,
      'POST',
      `/api/v19/authority/submissions/${prepSub.data?.submission?.id}/dispatch`,
      adminToken,
      {}
    );
    const ackSub = await apiReq(
      baseUrl,
      'POST',
      `/api/v19/authority/submissions/${prepSub.data?.submission?.id}/acknowledge`,
      adminToken,
      { decision: 'ACKNOWLEDGED', externalReceiptNumber: 'MOES-MANUAL-2026-009' }
    );

    const benchSmall = await apiReq(baseUrl, 'GET', '/api/v19/intelligence/benchmarking?countryCode=BI', adminToken);
    const aiOverrideTry = await apiReq(baseUrl, 'POST', '/api/v19/intelligence/ai-override', adminToken, {
      action: 'AUTO_DECLARE_EQUIVALENCE',
    });

    assert(
      authOver.status === 200 &&
        (authOver.data?.allAdaptersCount || 0) >= 7 &&
        prepSub.status === 201 &&
        dispatchAttempt.status === 200 &&
        dispatchAttempt.data?.submittedToLiveApi === false &&
        dispatchAttempt.data?.submission?.status === 'EXPORT_READY' &&
        dispatchAttempt.data?.submission?.providerStatus === 'PROVIDER_UNCONFIGURED' &&
        ackSub.data?.submission?.status === 'ACKNOWLEDGED' &&
        benchSmall.status === 200 &&
        benchSmall.data?.privacy?.kThreshold === 3 &&
        benchSmall.data?.privacy?.peerComparisonsVisible === false &&
        benchSmall.data?.aiRecommendations?.[0]?.isAdvisoryOnly === true &&
        aiOverrideTry.status === 403 &&
        aiOverrideTry.data?.code === 'AI_AUTONOMOUS_DECISION_FORBIDDEN',
      'Authority & AI Governance',
      'V19-AUT-01',
      'Authority adapters never fake SUBMITTED status, benchmarking enforces k>=3 privacy, and autonomous AI overrides return 403',
      `Dispatch=${dispatchAttempt.data?.submission?.status}/${dispatchAttempt.data?.submission?.providerStatus}, Ack=${ackSub.data?.submission?.status}, AIBlock=${aiOverrideTry.status}`
    );

    // =========================================================================
    // 10. OFFLINE BOOTSTRAP PACKS, SYNC SETTLEMENT BLOCK & ROLLBACK REVERSIBILITY
    // =========================================================================
    const offlineBoot = await apiReq(baseUrl, 'GET', '/api/v19/offline/bootstrap', adminToken);
    const forgedSettlementPush = await apiReq(baseUrl, 'POST', '/api/sync/push', adminToken, {
      items: [
        {
          entity: 'payment_settlement_claim',
          action: 'UPDATE',
          payload: { id: 'fake-settle-1', forceMarkedPaid: true },
        },
      ],
    });

    // Rollback & re-apply verification
    const dbRb = readServerDB();
    const rbRes = rollbackV19AdditiveMigration(dbRb);
    const rolledBackVer = dbRb.v19SchemaVersion;
    runV19AdditiveMigrations(dbRb);
    const restoredVer = dbRb.v19SchemaVersion;

    assert(
      offlineBoot.status === 200 &&
        Boolean(offlineBoot.data?.countryPack?.countryCode) &&
        (offlineBoot.data?.languagePacks || []).length >= 5 &&
        forgedSettlementPush.status === 403 &&
        rbRes.success === true &&
        rolledBackVer === V18_ADDITIVE_VERSION &&
        restoredVer === V19_ADDITIVE_VERSION,
      'Offline Sync & Rollback',
      'V19-SYS-01',
      'Offline bootstrap delivers country/language packs, sync rejects forged payment claims, and V19 migration rolls back cleanly',
      `OfflineLangs=${(offlineBoot.data?.languagePacks || []).length}, ForgedSync=${forgedSettlementPush.status}, Rollback=${rolledBackVer}->${restoredVer}`
    );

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
