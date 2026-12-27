/**
 * SchoolSoul OS — V39.0 Operational Activation, Security & Integrity Test Suite
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Tests both positive AND deliberately failing scenarios across:
 * - Secret validation, distinctness, environment tiering, and rotation fallback
 * - S3 backup path traversal blocking, SSRF blocking, metadata headers, inventory, alerts & restore audit
 * - Email template validation, CRLF injection stripping, rate limiting & honest BLOCKED_UNCONFIGURED
 * - Legacy 703-row quarantine governance (exact counts, two-person approval, protected-tenant lock, rollback)
 * - Staging blueprint/runbook hygiene & zero-mutation DB checksum integrity
 *
 * NOTE: Unit-level fetch stubs NEVER count as real external provider proof.
 */

import assert from 'assert';
import crypto from 'crypto';
import fs from 'fs';
import { evaluateProductionSecrets, enforceProductionSecretsOrThrow } from '../server/config/productionSecrets';
import { createEncryptedLosslessBackup } from '../server/services/encryptedRecovery';
import {
  __resetOffsiteBackupStateForTests,
  downloadEncryptedBackupFromS3,
  getOffsiteBackupGovernanceSnapshot,
  getS3OffsiteConfig,
  headEncryptedBackupOnS3,
  recordOffsiteRestoreAudit,
  uploadEncryptedBackupToS3,
} from '../server/services/s3BackupAdapter';
import { executeRemoteS3RestoreDrill } from '../server/services/v370InfrastructureService';
import {
  __resetEmailQueueForTests,
  getEmailRateLimitStatus,
  queueAndSendEmail,
  validateEmailTemplate,
} from '../server/services/emailService';
import {
  __resetQuarantineDecisionsForTests,
  analyzeQuarantinedLegacyRows,
  executeReversibleQuarantineAction,
  getQuarantineDispositionSummary,
  recordQuarantineDecision,
  recordSecondPersonApproval,
} from '../server/services/v370QuarantineReconciliation';

function sha256(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

async function main() {
  let passed = 0;
  const runCheck = async (name: string, fn: () => Promise<void> | void) => {
    await fn();
    passed++;
    console.log(`PASS [${passed}]: ${name}`);
  };

  const livePath = 'data/schoolsoul_db.json';
  const baselineHash = sha256(livePath);
  const db = JSON.parse(fs.readFileSync(livePath, 'utf8'));

  // 1. Secrets validation, distinctness, environment tier, and rotation fallback
  await runCheck('Secrets validation enforces distinctness, staging tier, and BACKUP_ENCRYPTION_KEY_PREVIOUS', () => {
    const k1 = crypto.randomBytes(32).toString('hex');
    const k2 = crypto.randomBytes(32).toString('hex');
    const k3 = crypto.randomBytes(32).toString('hex');
    const kPrev = crypto.randomBytes(32).toString('hex');

    const okReport = evaluateProductionSecrets({
      NODE_ENV: 'production',
      SCHOOLSOUL_ENV: 'staging',
      JWT_SECRET: k1,
      QR_SIGNING_SECRET: k2,
      BACKUP_ENCRYPTION_KEY: k3,
      BACKUP_ENCRYPTION_KEY_PREVIOUS: kPrev,
    });
    assert.strictEqual(okReport.allMandatoryValid, true);
    assert.strictEqual(okReport.distinctSecretsVerified, true);
    assert.strictEqual(okReport.environmentTier, 'staging');
    assert.strictEqual(okReport.slots.find((s) => s.name === 'BACKUP_ENCRYPTION_KEY')?.rotationPreviousConfigured, true);
    assert.strictEqual(okReport.rotationPolicy.backupSupportsDecryptFallback, true);
    assert.strictEqual(JSON.stringify(okReport).includes(k1), false);
    assert.strictEqual(JSON.stringify(okReport).includes(kPrev), false);

    // Deliberate failure: reused secret across slots in production
    const reused = evaluateProductionSecrets({
      NODE_ENV: 'production',
      JWT_SECRET: k1,
      QR_SIGNING_SECRET: k1,
      BACKUP_ENCRYPTION_KEY: k3,
    });
    assert.strictEqual(reused.distinctSecretsVerified, false);
    assert.strictEqual(reused.allMandatoryValid, false);
    assert.strictEqual(reused.startupAllowed, false);
    assert.throws(() =>
      enforceProductionSecretsOrThrow({
        NODE_ENV: 'production',
        JWT_SECRET: 'changeme',
        QR_SIGNING_SECRET: k2,
        BACKUP_ENCRYPTION_KEY: k3,
      })
    );
  });

  // 2. S3 backup security hardening (unit mock only — never counted as real remote restore)
  await runCheck('S3 backup rejects plaintext, SSRF, and path traversal; tracks inventory, alerts & restore audit (UNIT)', async () => {
    __resetOffsiteBackupStateForTests();
    const realDrill = await executeRemoteS3RestoreDrill(db, {});
    assert.strictEqual(realDrill.status, 'BLOCKED_UNCONFIGURED');

    const testKey = crypto.randomBytes(32).toString('hex');
    const mockEnv: NodeJS.ProcessEnv = {
      SCHOOLSOUL_ENV: 'staging',
      BACKUP_S3_BUCKET: 'schoolsoul-staging-test',
      BACKUP_S3_REGION: 'eu-west-2',
      BACKUP_S3_ENDPOINT: 'https://s3.eu-west-2.amazonaws.com',
      BACKUP_S3_ACCESS_KEY_ID: 'TESTKEYID',
      BACKUP_S3_SECRET_ACCESS_KEY: 'TESTSECRETKEY',
      BACKUP_ENCRYPTION_KEY: testKey,
      BACKUP_RETENTION_DAYS: '45',
    };
    assert.strictEqual(getS3OffsiteConfig(mockEnv).retentionDays, 45);
    assert.strictEqual(getS3OffsiteConfig(mockEnv).environmentTag, 'staging');

    // Reject plaintext payload
    const badUpload = await uploadEncryptedBackupToS3({ format: 'PLAINTEXT' } as any, mockEnv);
    assert.strictEqual(badUpload.success, false);

    // Reject loopback/SSRF endpoint
    const envelope = createEncryptedLosslessBackup({ test: true }, testKey, { backupId: 'v39-unit-check' });
    const ssrfUpload = await uploadEncryptedBackupToS3(envelope, { ...mockEnv, BACKUP_S3_ENDPOINT: 'http://127.0.0.1:9000' });
    assert.strictEqual(ssrfUpload.status, 'REJECTED_INVALID_ENDPOINT');

    // Reject path traversal in HEAD / GET
    const travHead = await headEncryptedBackupOnS3('../secret/config.json', mockEnv);
    assert.strictEqual(travHead.exists, false);
    assert.strictEqual(travHead.status, 'FAILED');
    const travGet = await downloadEncryptedBackupFromS3('schoolsoul-backups/../../etc/passwd', mockEnv);
    assert.strictEqual(travGet.ok, false);
    assert.strictEqual(travGet.status, 'FAILED');

    // Verify metadata headers & inventory tracking via mocked global fetch
    const origFetch = globalThis.fetch;
    let capturedHeaders: Record<string, string> = {};
    globalThis.fetch = (async (_url: any, init?: any) => {
      capturedHeaders = init?.headers || {};
      return new Response('', { status: 200, headers: { 'content-length': '123', etag: '"unit-etag"' } });
    }) as typeof fetch;
    try {
      const okUpload = await uploadEncryptedBackupToS3(envelope, mockEnv, { tenantScope: 'staging-school-1' });
      assert.strictEqual(okUpload.success, true);
      assert.strictEqual(okUpload.objectKey?.startsWith('schoolsoul-backups/staging/staging-school-1/'), true);
      assert.strictEqual(capturedHeaders['x-amz-meta-schoolsoul-env'], 'staging');
      assert.strictEqual(capturedHeaders['x-amz-meta-retention-days'], '45');
      const headOk = await headEncryptedBackupOnS3(okUpload.objectKey!, mockEnv);
      assert.strictEqual(headOk.exists, true);
      recordOffsiteRestoreAudit({
        backupId: 'v39-unit-check',
        objectKey: okUpload.objectKey!,
        authorizedBy: 'Unit Test Admin',
        targetEnvironment: 'UNIT_TEST_ONLY',
        outcome: 'BLOCKED_UNCONFIGURED',
        detail: 'Simulated audit log verification only.',
      });
      const snap = getOffsiteBackupGovernanceSnapshot(10);
      assert.strictEqual(snap.inventoryCount, 1);
      assert.strictEqual(snap.inventory[0].verifiedByHead, true);
      assert.strictEqual(snap.alertCount >= 2, true);
      assert.strictEqual(snap.restoreAuditCount, 1);
    } finally {
      globalThis.fetch = origFetch;
      __resetOffsiteBackupStateForTests();
    }
  });

  // 3. Email template validation, CRLF stripping, rate limiting & honest unconfigured status
  await runCheck('Email validates templates, strips CRLF, enforces rate limits & returns BLOCKED_UNCONFIGURED', async () => {
    __resetEmailQueueForTests();
    const missing = validateEmailTemplate('OFFICIAL_RECEIPT', { reference: 'RCP-1' });
    assert.strictEqual(missing.valid, false);
    assert.strictEqual(missing.missingPlaceholders.includes('schoolName'), true);
    assert.strictEqual(missing.missingPlaceholders.includes('amount'), true);

    const complete = validateEmailTemplate('WELCOME_PILOT', { schoolName: 'Sample School' });
    assert.strictEqual(complete.valid, true);

    // CRLF stripped from subject & unconfigured returns BLOCKED_UNCONFIGURED
    const first = await queueAndSendEmail(
      {
        schoolId: 'unit-school-rl',
        to: 'verify@example.org',
        templateKey: 'WELCOME_PILOT',
        variables: { schoolName: 'Test\r\nBcc:evil@example.com' },
        idempotencyKey: 'v39-crlf-test',
      },
      {}
    );
    assert.strictEqual(first.record.status, 'BLOCKED_UNCONFIGURED');
    assert.strictEqual(/[\r\n]/.test(first.record.subject), false);

    // Trigger per-recipient hourly limit (max 5/hr)
    for (let i = 0; i < 4; i++) {
      await queueAndSendEmail(
        { schoolId: 'unit-school-rl', to: 'verify@example.org', templateKey: 'ADMIN_TEST', idempotencyKey: `v39-rl-${i}` },
        {}
      );
    }
    const rateLimited = await queueAndSendEmail(
      { schoolId: 'unit-school-rl', to: 'verify@example.org', templateKey: 'ADMIN_TEST', idempotencyKey: 'v39-rl-overflow' },
      {}
    );
    assert.strictEqual(rateLimited.ok, false);
    assert.strictEqual(rateLimited.record.status, 'FAILED');
    assert.strictEqual(String(rateLimited.record.lastError).includes('Rate limit exceeded'), true);
    assert.strictEqual(getEmailRateLimitStatus().limits.maxPerHourPerRecipient, 5);
    __resetEmailQueueForTests();
  });

  // 4. Legacy 703-row quarantine preservation + two-person approval + rollback
  await runCheck('Legacy 703 rows retain exact classifications, dual approval, protected locks & rollback', async () => {
    __resetQuarantineDecisionsForTests();
    const analysis = analyzeQuarantinedLegacyRows(db);
    assert.strictEqual(analysis.totalQuarantined, 703);
    assert.strictEqual(analysis.byClassification.VERIFIED_GLOBAL_OWNERSHIP, 386);
    assert.strictEqual(analysis.byClassification.VERIFIED_HISTORICAL_RECORD, 132);
    assert.strictEqual(analysis.byClassification.CONFIRMED_DUPLICATE, 27);
    assert.strictEqual(analysis.byClassification.VERIFIED_TENANT_OWNERSHIP, 16);
    assert.strictEqual(analysis.byClassification.UNRESOLVED_OWNERSHIP, 142);
    assert.strictEqual(analysis.autoAssignedCount, 0);

    const dupRec = analysis.records.find((r) => r.proposedClassification === 'CONFIRMED_DUPLICATE')!;
    const protRec = analysis.records.find((r) => r.proposedClassification === 'VERIFIED_TENANT_OWNERSHIP' && r.candidateTenantIsProtected)!;
    const unresRec = analysis.records.find((r) => r.proposedClassification === 'UNRESOLVED_OWNERSHIP')!;

    // Protected tenant blocked (403)
    const protOut = await recordQuarantineDecision(null, 'unit-school', {
      collection: protRec.collection,
      recordId: protRec.id,
      decision: 'APPROVED',
      finalClassification: 'VERIFIED_TENANT_OWNERSHIP',
      reviewerName: 'Admin One',
      reviewerRole: 'Administrator',
      evidenceNote: 'Attempted protected tenant migration should fail.',
    }, db);
    assert.strictEqual(protOut.status, 403);

    // Unresolved approval blocked (400)
    const unresOut = await recordQuarantineDecision(null, 'unit-school', {
      collection: unresRec.collection,
      recordId: unresRec.id,
      decision: 'APPROVED',
      finalClassification: 'UNRESOLVED_OWNERSHIP',
      reviewerName: 'Admin One',
      reviewerRole: 'Administrator',
      evidenceNote: 'Attempted unresolved approval should fail.',
    }, db);
    assert.strictEqual(unresOut.status, 400);

    // Duplicate two-person approval + self-approval block + reversible archive + rollback
    const init = await recordQuarantineDecision(null, 'unit-school', {
      collection: dupRec.collection,
      recordId: dupRec.id,
      decision: 'APPROVED',
      finalClassification: 'CONFIRMED_DUPLICATE',
      reviewerName: 'Admin Alpha',
      reviewerRole: 'Administrator',
      evidenceNote: 'Confirmed identical notification duplicate during V39 check.',
    }, db);
    assert.strictEqual(init.ok, true);

    const premature = executeReversibleQuarantineAction({
      collection: dupRec.collection,
      recordId: dupRec.id,
      action: 'ARCHIVE',
      actorName: 'Admin Alpha',
      reason: 'Premature single-person archive must be blocked.',
      db,
    });
    assert.strictEqual(premature.status, 409);

    const selfApp = await recordSecondPersonApproval(null, 'unit-school', {
      collection: dupRec.collection,
      recordId: dupRec.id,
      approverName: 'admin alpha',
      approverRole: 'Administrator',
      approvalNote: 'Self approval attempt must be blocked.',
    }, db);
    assert.strictEqual(selfApp.status, 403);

    const secondApp = await recordSecondPersonApproval(null, 'unit-school', {
      collection: dupRec.collection,
      recordId: dupRec.id,
      approverName: 'Admin Beta',
      approverRole: 'Administrator',
      approvalNote: 'Independent verification confirmed exact duplicate.',
    }, db);
    assert.strictEqual(secondApp.ok, true);

    const archived = executeReversibleQuarantineAction({
      collection: dupRec.collection,
      recordId: dupRec.id,
      action: 'ARCHIVE',
      actorName: 'Admin Beta',
      reason: 'Reversible archival test for V39 verification.',
      db,
    });
    assert.strictEqual(archived.ok, true);
    assert.strictEqual(archived.entry?.hardDeleted, false);

    const rollback = executeReversibleQuarantineAction({
      collection: dupRec.collection,
      recordId: dupRec.id,
      action: 'ROLLBACK',
      actorName: 'Admin Beta',
      reason: 'Rollback test restores baseline quarantined state.',
      db,
    });
    assert.strictEqual(rollback.ok, true);
    const disp = getQuarantineDispositionSummary(db);
    assert.strictEqual(disp.stillQuarantined, 703);
    assert.strictEqual(disp.hardDeletedCount, 0);
    __resetQuarantineDecisionsForTests();
  });

  // 5. Runbooks, verifier CLI hygiene & zero DB mutation
  await runCheck('Staging guides & verifier CLI exist with zero hardcoded secrets; DB and backups match SHA-256', () => {
    const requiredFiles = [
      'deploy/render.staging.yaml',
      'deploy/V38_STAGING_OPERATOR_GUIDE.md',
      'deploy/V39_STAGING_ACTIVATION_AND_KEY_ROTATION_GUIDE.md',
      'deploy/V39_LEGACY_QUARANTINE_ADMIN_GUIDE.md',
      'scripts/verifyStagingEnv.ts',
    ];
    for (const f of requiredFiles) {
      assert.strictEqual(fs.existsSync(f), true, `Missing required file: ${f}`);
      const content = fs.readFileSync(f, 'utf8');
      assert.strictEqual(/re_[a-zA-Z0-9]{15,}|AKIA[0-9A-Z]{16}|postgres:\/\/[^<\s]+:[^<\s]+@/.test(content), false, `Potential secret pattern in ${f}`);
    }
    const backups = [
      'data/backups/schoolsoul_v31_0_baseline_backup.json',
      'data/backups/schoolsoul_v36_0_baseline_backup.json',
      'data/backups/schoolsoul_v37_0_baseline_backup.json',
      'data/backups/schoolsoul_v38_0_baseline_backup.json',
      'data/backups/schoolsoul_v39_0_baseline_backup.json',
    ];
    assert.strictEqual(sha256(livePath), baselineHash);
    for (const b of backups) {
      assert.strictEqual(sha256(b), baselineHash, `Backup hash mismatch: ${b}`);
    }
  });

  console.log(`\nV39.0 Operational Activation Suite: ${passed}/5 PASSED`);
}

main().catch((err) => {
  console.error('V39.0 suite FAILED:', err);
  process.exit(1);
});
