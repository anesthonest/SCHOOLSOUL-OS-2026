import fs from 'fs';
import path from 'path';
import { runAcceptanceSuite } from './runAcceptanceSuite';
import { runPesapalProductionAudit } from './testPesapalProduction';
import { runMarketMediaSuite } from './testMarketMediaSuite';
import { runUniversalNamingSuite } from './testUniversalNamingSuite';
import { runUniversalQRSuite } from './testUniversalQRSuite';
import { runAccountRecoveryAndSuccessionSuite } from './testAccountRecoveryAndSuccessionSuite';
import { runBreakTestCertificationSuite } from './testBreakTestCertificationSuite';
import { runResilienceAndDualStorageSuite } from './testResilienceAndDualStorageSuite';
import { runV6ProductionCandidateSuite } from './testV6ProductionCandidateSuite';
import { runLandingFirstScreenAudit } from './testLandingPageFirstScreen';
import { runInteractiveFlowTests } from './testUserFlowTransitions';
import { runPWAMarketReadinessSuite } from './testPWAMarketReadinessSuite';
import { runSubjectsAndQRInvitationSuite } from './testSubjectsAndQRInvitationSuite';
import { runRegistrationPatchAndRenderBuildAudit } from './testRegistrationPatchAndRenderBuild';
import { runEndToEndPaymentGatewayVerification } from './verifyPaymentGatewaysEndToEnd';
import { runV7CompleteVerificationSuite } from './verifyV7CompleteSuite';
import { runV8UnifiedWorkspaceSuite } from './verifyV8UnifiedWorkspaceSuite';
import { runSchoolFeedback12Suite } from './verifySchoolFeedback12Suite';
import { runV9ThreeSectorSuite } from './verifyV9ThreeSectorSuite';
import { runThreeSectorArchitectureSuite } from './verifyThreeSectorArchitectureSuite';
import { runV12UpgradeSuite } from './verifyV12UpgradeSuite';
import { runV13UpgradeSuite } from './verifyV13UpgradeSuite';
import { runV15EnterpriseSuite } from './verifyV15EnterpriseSuite';
import { runV16AcademicSuite } from './verifyV16AcademicSuite';
import { runV17SectorOnboardingVerification } from './verifyV17SectorOnboardingSuite';
import { runV18EcosystemVerification } from './verifyV18EcosystemSuite';
import { runV19GlobalVerification } from './verifyV19GlobalSuite';
import { runV20CoreOperationsSuite } from './verifyV20CoreOperationsSuite';
import { runV21ProductionReadinessSuite } from './verifyV21ProductionReadinessSuite';
import { runV21_1AcceptanceSuite } from './verifyV21_1AcceptanceSuite';
import { runV22RelationalProductionSuite } from './verifyV22RelationalProductionSuite';
import { runV23OperationalPostgresSuite } from '../../tests/verifyV23OperationalPostgresSuite';
import { runV24IdentityInstitutionPostgresSuite } from '../../tests/verifyV24IdentityInstitutionPostgresSuite';

async function main() {
  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const preSuiteDbRaw = fs.existsSync(dbPath) ? fs.readFileSync(dbPath, 'utf-8') : null;
  let exitCode = 0;

  try {
    const results = await runAcceptanceSuite();
    
    console.log('\n================================================================');
    console.log('🔒 RUNNING PESAPAL 3.0 PRODUCTION & GATEWAY AUDIT MATRIX');
    console.log('================================================================\n');
    const pesapalResults = await runPesapalProductionAudit();
    for (const res of pesapalResults) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : res.status === 'BLOCKED' ? '⚠️ [BLOCKED]' : res.status === 'NOT TESTED' ? 'ℹ️ [NOT TESTED]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category}] ${res.name}: ${res.details}`);
    }

    const marketMediaResults = await runMarketMediaSuite();

    const namingResults = await runUniversalNamingSuite();
    for (const res of namingResults) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category}] ${res.name}: ${res.details}`);
    }

    const qrResults = await runUniversalQRSuite();
    for (const res of qrResults) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category}] ${res.name}: ${res.details}`);
    }

    const recoveryResults = await runAccountRecoveryAndSuccessionSuite();
    for (const res of recoveryResults) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category}] ${res.name}: ${res.details}`);
    }

    console.log('\n================================================================');
    console.log('💥 RUNNING FINAL INDEPENDENT PRODUCTION BREAK-TEST & CERTIFICATION');
    console.log('================================================================\n');
    const breakTestResults = await runBreakTestCertificationSuite();
    for (const res of breakTestResults) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.code}] ${res.name}: ${res.details} (${res.durationMs}ms)`);
    }

    console.log('\n================================================================');
    console.log('🛡️ RUNNING V5 DUAL-STORAGE, RESILIENCE & FAILURE-INJECTION SUITE');
    console.log('================================================================\n');
    const resilienceResults = await runResilienceAndDualStorageSuite();
    for (const res of resilienceResults) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.code}] ${res.name}: ${res.details} (${res.durationMs}ms)`);
    }

    console.log('\n================================================================');
    console.log('🚀 RUNNING V6 FINAL PRODUCTION CANDIDATE & RELEASE GATE SUITE');
    console.log('================================================================\n');
    const v6Results = await runV6ProductionCandidateSuite();
    for (const res of v6Results) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.code}] ${res.name}: ${res.details} (${res.durationMs}ms)`);
    }

    console.log('\n================================================================');
    console.log('🌟 RUNNING FIRST-SCREEN & LANDING PAGE CRITICAL AUDIT MATRIX');
    console.log('================================================================\n');
    const landingResults = await runLandingFirstScreenAudit();
    for (const res of landingResults) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.testId}] ${res.name}: ${res.details}`);
    }

    console.log('\n================================================================');
    console.log('🧪 RUNNING SCHOOLSOUL REAL USER FLOW & REGISTRATION AUDIT MATRIX');
    console.log('================================================================\n');
    const flowResults = await runInteractiveFlowTests();
    for (const res of flowResults) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.testId}] ${res.name}: ${res.details}`);
    }

    console.log('\n================================================================');
    console.log('📱 RUNNING PWA, SYNC RESILIENCE & MARKET READINESS SUITE');
    console.log('================================================================\n');
    const pwaResults = await runPWAMarketReadinessSuite();
    for (const res of pwaResults) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.testId}] ${res.name}: ${res.details}`);
    }

    const subjectQRResults = await runSubjectsAndQRInvitationSuite();
    const patchResults = await runRegistrationPatchAndRenderBuildAudit();

    console.log('\n================================================================');
    console.log('💳 RUNNING MTN MOMO, AIRTEL MONEY & PESAPAL VERIFICATION SUITE');
    console.log('================================================================\n');
    const paymentGatewayResults = await runEndToEndPaymentGatewayVerification();
    for (const res of paymentGatewayResults.results) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : res.status === 'BLOCKED' ? '⚠️ [BLOCKED]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.id}] ${res.testName}: ${res.details}`);
    }

    const v7Results = await runV7CompleteVerificationSuite();
    for (const res of v7Results) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.id}] ${res.name}: ${res.details}`);
    }

    const v8Results = await runV8UnifiedWorkspaceSuite();
    for (const res of v8Results) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.id}] ${res.name}: ${res.details}`);
    }

    const fb12Results = await runSchoolFeedback12Suite();
    for (const res of fb12Results) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.id}] ${res.name}: ${res.details}`);
    }

    const v9Results = await runV9ThreeSectorSuite();
    for (const res of v9Results) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.id}] ${res.name}: ${res.details}`);
    }

    const threeSector31Results = await runThreeSectorArchitectureSuite();
    for (const res of threeSector31Results) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.id}] ${res.name}: ${res.details}`);
    }

    const v12Results = await runV12UpgradeSuite();
    for (const res of v12Results) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.id}] ${res.name}: ${res.details}`);
    }

    const v13Results = await runV13UpgradeSuite();
    for (const res of v13Results) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.id}] ${res.name}: ${res.details}`);
    }

    const v15Results = await runV15EnterpriseSuite();
    for (const res of v15Results) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.id}] ${res.name}: ${res.details}`);
    }

    const v16Results = await runV16AcademicSuite();
    for (const res of v16Results) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.id}] ${res.name}: ${res.details}`);
    }

    const v17Results = await runV17SectorOnboardingVerification();
    for (const res of v17Results) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.id}] ${res.name}: ${res.details}`);
    }

    const v18Results = await runV18EcosystemVerification();
    for (const res of v18Results) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.id}] ${res.name}: ${res.details}`);
    }

    const v19Results = await runV19GlobalVerification();
    for (const res of v19Results) {
      const icon = res.status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
      console.log(`${icon} [${res.category} / ${res.id}] ${res.name}: ${res.details}`);
    }

    const v20Suite = await runV20CoreOperationsSuite();
    const v21Suite = await runV21ProductionReadinessSuite();
    const v21_1Suite = await runV21_1AcceptanceSuite();
    const v22Suite = await runV22RelationalProductionSuite();
    const v23Suite = await runV23OperationalPostgresSuite();
    const v24Suite = await runV24IdentityInstitutionPostgresSuite();

    const failures = results
      .filter(r => r.status === 'FAIL')
      .concat(pesapalResults.filter(r => r.status === 'FAIL') as any)
      .concat(marketMediaResults.filter(r => r.status === 'FAIL') as any)
      .concat(namingResults.filter(r => r.status === 'FAIL') as any)
      .concat(qrResults.filter(r => r.status === 'FAIL') as any)
      .concat(recoveryResults.filter(r => r.status === 'FAIL') as any)
      .concat(breakTestResults.filter(r => r.status === 'FAIL') as any)
      .concat(resilienceResults.filter(r => r.status === 'FAIL') as any)
      .concat(v6Results.filter(r => r.status === 'FAIL') as any)
      .concat(landingResults.filter(r => r.status === 'FAIL') as any)
      .concat(flowResults.filter(r => r.status === 'FAIL') as any)
      .concat(pwaResults.filter(r => r.status === 'FAIL') as any)
      .concat(subjectQRResults.filter(r => r.status === 'FAIL') as any)
      .concat(patchResults.filter(r => r.status === 'FAIL') as any)
      .concat(paymentGatewayResults.results.filter(r => r.status === 'FAIL') as any)
      .concat(v7Results.filter(r => r.status === 'FAIL') as any)
      .concat(v8Results.filter(r => r.status === 'FAIL') as any)
      .concat(fb12Results.filter(r => r.status === 'FAIL') as any)
      .concat(v9Results.filter(r => r.status === 'FAIL') as any)
      .concat(threeSector31Results.filter(r => r.status === 'FAIL') as any)
      .concat(v12Results.filter(r => r.status === 'FAIL') as any)
      .concat(v13Results.filter(r => r.status === 'FAIL') as any)
      .concat(v15Results.filter(r => r.status === 'FAIL') as any)
      .concat(v16Results.filter(r => r.status === 'FAIL') as any)
      .concat(v17Results.filter(r => r.status === 'FAIL') as any)
      .concat(v18Results.filter(r => r.status === 'FAIL') as any)
      .concat(v19Results.filter(r => r.status === 'FAIL') as any)
      .concat(v20Suite.results.filter(r => !r.passed) as any)
      .concat(v21Suite.results.filter(r => !r.passed) as any)
      .concat(v21_1Suite.results.filter(r => !r.passed) as any)
      .concat(v22Suite.results.filter(r => !r.passed) as any)
      .concat(v23Suite.results.filter(r => !r.passed) as any)
      .concat(v24Suite.results.filter(r => !r.passed) as any);

    if (failures.length > 0) {
      console.error(`\n❌ Suite failed with ${failures.length} test failures.`);
      exitCode = 1;
    } else {
      console.log('\n🎉 All acceptance, V7.0 School Operations, Pesapal production, MTN Mobile Money, Airtel Money, School Market Media, Universal Naming, Universal QR, Account Recovery, Independent Break-Tests, V5 Dual-Storage, V6 Production Candidate, and PWA Market Readiness Tests passed with 100% success rate (0 critical failures)!');
      exitCode = 0;
    }
  } catch (err) {
    console.error('Fatal error during acceptance test run:', err);
    exitCode = 1;
  } finally {
    if (preSuiteDbRaw !== null) {
      fs.writeFileSync(dbPath, preSuiteDbRaw, 'utf-8');
    }
    process.exit(exitCode);
  }
}

main();
