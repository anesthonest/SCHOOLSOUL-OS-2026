/**
 * SchoolSoul OS — V38.0 Legacy Governance, Two-Person Approval, Reversible Archival & Staging Blueprint Verification Suite
 * Developed by VINEXSAH TECHNOLOGIES
 */

import assert from 'assert';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  analyzeQuarantinedLegacyRows,
  recordQuarantineDecision,
  recordSecondPersonApproval,
  executeReversibleQuarantineAction,
  getQuarantineDispositionSummary,
  getQuarantineArchiveJournal,
  __resetQuarantineDecisionsForTests,
} from '../server/services/v370QuarantineReconciliation';

const LIVE_DB_PATH = path.join(process.cwd(), 'data', 'schoolsoul_db.json');

function sha256File(p: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

async function run() {
  const results: Array<{ id: string; name: string; pass: boolean; detail: string }> = [];
  const startHash = sha256File(LIVE_DB_PATH);
  const db = JSON.parse(fs.readFileSync(LIVE_DB_PATH, 'utf8'));

  // V38-01: Two-person approval enforces distinct independent approver & blocks self-approval
  try {
    __resetQuarantineDecisionsForTests();
    const analysis = analyzeQuarantinedLegacyRows(db);
    const dup = analysis.records.find((r) => r.proposedClassification === 'CONFIRMED_DUPLICATE');
    assert.ok(dup);

    const first = await recordQuarantineDecision(
      null,
      'default',
      {
        collection: dup!.collection,
        recordId: dup!.id,
        decision: 'APPROVED',
        finalClassification: 'CONFIRMED_DUPLICATE',
        reviewerName: 'Reviewer Alpha',
        reviewerRole: 'Administrator',
        evidenceNote: 'Exact duplicate verified against original notification timestamp group.',
      },
      db
    );
    assert.strictEqual(first.ok, true);

    // Archive before second-person approval MUST fail (409)
    const prematureArchive = executeReversibleQuarantineAction({
      collection: dup!.collection,
      recordId: dup!.id,
      action: 'ARCHIVE',
      actorName: 'Reviewer Alpha',
      reason: 'Attempting premature archival without second approval.',
      db,
    });
    assert.strictEqual(prematureArchive.ok, false);
    assert.strictEqual(prematureArchive.status, 409);

    // Self-approval MUST fail (403)
    const selfApprove = await recordSecondPersonApproval(
      null,
      'default',
      {
        collection: dup!.collection,
        recordId: dup!.id,
        approverName: 'reviewer alpha',
        approverRole: 'Super Administrator',
        approvalNote: 'Trying to self-approve must be strictly denied.',
      },
      db
    );
    assert.strictEqual(selfApprove.ok, false);
    assert.strictEqual(selfApprove.status, 403);

    // Independent second approver succeeds (200)
    const second = await recordSecondPersonApproval(
      null,
      'default',
      {
        collection: dup!.collection,
        recordId: dup!.id,
        approverName: 'Reviewer Beta',
        approverRole: 'Headteacher',
        approvalNote: 'Independently confirmed duplicate record match against source.',
      },
      db
    );
    assert.strictEqual(second.ok, true);
    results.push({ id: 'V38-01', name: 'Two-person approval & self-approval block', pass: true, detail: 'premature=409, self=403, independent=200' });
  } catch (e: any) {
    results.push({ id: 'V38-01', name: 'Two-person approval & self-approval block', pass: false, detail: e.message });
  }

  // V38-02: Reversible archival (zero hard-delete) + rollback + disposition totals
  try {
    const analysis = analyzeQuarantinedLegacyRows(db);
    const dup = analysis.records.find((r) => r.proposedClassification === 'CONFIRMED_DUPLICATE')!;

    const arc = executeReversibleQuarantineAction({
      collection: dup.collection,
      recordId: dup.id,
      action: 'ARCHIVE',
      actorName: 'Reviewer Beta',
      reason: 'Reversible archival after dual approval (zero hard deletion).',
      db,
    });
    assert.strictEqual(arc.ok, true);
    assert.strictEqual(arc.entry?.hardDeleted, false);
    assert.strictEqual(arc.entry?.reversible, true);

    const midDisp = getQuarantineDispositionSummary(db);
    assert.strictEqual(midDisp.totalQuarantinedSourceRows, 703);
    assert.strictEqual(midDisp.approved, 1);
    assert.strictEqual(midDisp.archived, 1);
    assert.strictEqual(midDisp.stillQuarantined, 702);
    assert.strictEqual(midDisp.hardDeletedCount, 0);

    const rbk = executeReversibleQuarantineAction({
      collection: dup.collection,
      recordId: dup.id,
      action: 'ROLLBACK',
      actorName: 'Reviewer Beta',
      reason: 'Reversing test archive to keep baseline strictly quarantined.',
      db,
    });
    assert.strictEqual(rbk.ok, true);
    assert.strictEqual(rbk.entry?.disposition, 'QUARANTINED');
    assert.strictEqual(getQuarantineArchiveJournal().length, 2);

    const afterDisp = getQuarantineDispositionSummary(db);
    assert.strictEqual(afterDisp.archived, 0);
    assert.strictEqual(afterDisp.stillQuarantined, 703);
    __resetQuarantineDecisionsForTests();

    results.push({ id: 'V38-02', name: 'Reversible archival, rollback & disposition', pass: true, detail: 'hardDelete=0, rollback=703 quarantined, journal=2' });
  } catch (e: any) {
    results.push({ id: 'V38-02', name: 'Reversible archival, rollback & disposition', pass: false, detail: e.message });
  }

  // V38-03: Protected tenant & UNRESOLVED records remain blocked
  try {
    const analysis = analyzeQuarantinedLegacyRows(db);
    const prot = analysis.records.find((r) => r.candidateTenantIsProtected && r.proposedClassification === 'VERIFIED_TENANT_OWNERSHIP')!;
    const resProt = await recordQuarantineDecision(
      null,
      'default',
      {
        collection: prot.collection,
        recordId: prot.id,
        decision: 'APPROVED',
        finalClassification: 'VERIFIED_TENANT_OWNERSHIP',
        reviewerName: 'Reviewer Gamma',
        reviewerRole: 'Administrator',
        evidenceNote: 'Attempted protected tenant migration must remain blocked.',
      },
      db
    );
    assert.strictEqual(resProt.ok, false);
    assert.strictEqual(resProt.status, 403);
    results.push({ id: 'V38-03', name: 'Protected tenant migration hard block', pass: true, detail: 'status=403' });
  } catch (e: any) {
    results.push({ id: 'V38-03', name: 'Protected tenant migration hard block', pass: false, detail: e.message });
  }

  // V38-04: Staging blueprint & operator guide exist and contain zero hardcoded secrets
  try {
    const bp = fs.readFileSync(path.join(process.cwd(), 'deploy', 'render.staging.yaml'), 'utf8');
    const guide = fs.readFileSync(path.join(process.cwd(), 'deploy', 'V38_STAGING_OPERATOR_GUIDE.md'), 'utf8');
    assert.ok(bp.includes('STORAGE_ENGINE'));
    assert.ok(bp.includes('PGSSLMODE'));
    assert.ok(bp.includes('QR_SIGNING_SECRET'));
    assert.ok(bp.includes('BACKUP_ENCRYPTION_KEY'));
    assert.ok(bp.includes('RESEND_API_KEY'));
    assert.ok(!/re_[a-zA-Z0-9]{20,}|AKIA[0-9A-Z]{16}/.test(bp + guide));
    assert.ok(guide.includes('schoolsoul_app_runtime'));
    results.push({ id: 'V38-04', name: 'Staging blueprint & operator guide hygiene', pass: true, detail: 'all vars present, zero secrets' });
  } catch (e: any) {
    results.push({ id: 'V38-04', name: 'Staging blueprint & operator guide hygiene', pass: false, detail: e.message });
  }

  // V38-05: Live DB byte-identical across V38 tests
  try {
    const endHash = sha256File(LIVE_DB_PATH);
    assert.strictEqual(endHash, startHash);
    results.push({ id: 'V38-05', name: 'Live database SHA-256 unchanged', pass: true, detail: endHash.slice(0, 16) + '...' });
  } catch (e: any) {
    results.push({ id: 'V38-05', name: 'Live database SHA-256 unchanged', pass: false, detail: e.message });
  }

  let passed = 0;
  for (const r of results) {
    console.log(`[${r.pass ? 'PASS' : 'FAIL'}] ${r.id} ${r.name} — ${r.detail}`);
    if (r.pass) passed++;
  }
  console.log(`\nV38.0 Suite Summary: ${passed}/${results.length} PASSED`);
  if (passed !== results.length) process.exit(1);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
