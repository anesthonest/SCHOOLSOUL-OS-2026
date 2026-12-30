/**
 * SchoolSoul OS — V50 Financial Integrity, Data Recovery & Operational Completion Suite
 * Fully isolated: never touches live data/schoolsoul_db.json or protected tenants.
 */

import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import { createIsolatedTestEnv } from '../server/tests/helpers/isolatedTestEnv';

const PROTECTED_1 = 'school-acceptance-1796468424301';
const PROTECTED_2 = 'demo-tenant-v20';
const LIVE_DB_PATH = path.resolve(process.cwd(), 'data', 'schoolsoul_db.json');

interface CheckResult {
  id: string;
  label: string;
  status: 'PASS' | 'FAIL';
  detail: string;
}

const results: CheckResult[] = [];
function record(id: string, label: string, status: 'PASS' | 'FAIL', detail: string) {
  results.push({ id, label, status, detail });
  console.log(`${status} [${id}] ${label} — ${detail}`);
}

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

async function main() {
  const preHash = sha256File(LIVE_DB_PATH);
  const env = createIsolatedTestEnv({ prefix: 'schoolsoul-v50-' });
  const SEC = 'school-v50-sec-test';
  const OTHER = 'school-v50-other-test';

  let server: http.Server | null = null;
  const origEncKey = process.env.BACKUP_ENCRYPTION_KEY;

  try {
    const storeMod = await import('../server/db/store');
    const authMod = await import('../server/middleware/authMiddleware');
    const billingMod = await import('../server/routes/billing');
    const backupMod = await import('../server/routes/backup');
    const auditMod = await import('../server/routes/audit');
    const v306Mod = await import('../server/routes/v306OperationsHub');
    const impMod = await import('../server/routes/realDataImport');
    const mtnMod = await import('../server/services/mtnMoMoService');
    const airtelMod = await import('../server/services/airtelMoneyService');
    const payContract = await import('../server/services/paymentErrorContract');

    // Seed isolated test tenants (never protected IDs)
    storeMod.mutateServerDB((db: any) => {
      db.v17Institutions = Array.isArray(db.v17Institutions) ? db.v17Institutions : [];
      db.v17Institutions.push(
        { id: SEC, name: 'V50 Secondary College', sector: 'SECONDARY', sectorLocked: true, isDemo: true, environment: 'DEMO' },
        { id: OTHER, name: 'V50 Other Institute', sector: 'HIGHER_ED', sectorLocked: true, isDemo: true, environment: 'DEMO' }
      );
      db.students = Array.isArray(db.students) ? db.students : [];
      db.students.push(
        { id: 'stu-v50-1', schoolId: SEC, fullName: 'Amina Okello', admissionNumber: 'V50-001', classGrade: 'S.3', status: 'ACTIVE' },
        { id: 'stu-v50-other', schoolId: OTHER, fullName: 'Secret Other Student', admissionNumber: 'OTH-001', classGrade: 'Year 1', status: 'ACTIVE' }
      );
      db.staff = Array.isArray(db.staff) ? db.staff : [];
      db.staff.push(
        { id: 'stf-v50-1', schoolId: SEC, fullName: 'James Kato', staffNumber: 'STF-V50-1', department: 'Mathematics', employmentStatus: 'ACTIVE' }
      );
      db.guardians = Array.isArray(db.guardians) ? db.guardians : [];
      db.guardians.push(
        { id: 'grd-v50-1', schoolId: SEC, fullName: 'Mary Okello', phone: '+256772000111', relationship: 'Mother', linkedStudentIds: ['stu-v50-1'], passwordHash: 'SHOULD_BE_SCRUBBED' }
      );
      db.users = Array.isArray(db.users) ? db.users : [];
      db.users.push(
        { id: 'usr-v50-head', schoolId: SEC, username: 'head-v50', fullName: 'V50 Headteacher', role: 'Headteacher', active: true },
        { id: 'usr-v50-bursar', schoolId: SEC, username: 'bursar-v50', fullName: 'V50 Bursar', role: 'Bursar', active: true },
        { id: 'usr-v50-parent', schoolId: SEC, username: 'parent-v50', fullName: 'V50 Parent', role: 'Parent', active: true },
        { id: 'usr-v50-other', schoolId: OTHER, username: 'head-other', fullName: 'Other Head', role: 'Headteacher', active: true }
      );
      db.marketOrders = Array.isArray(db.marketOrders) ? db.marketOrders : [];
      db.marketOrders.push({ id: 'mkt-ord-v50', schoolId: SEC, totalAmount: 65000, status: 'PENDING', ledgerScope: 'SCHOOL_MARKET' });
      db.billingInvoices = Array.isArray(db.billingInvoices) ? db.billingInvoices : [];
      db.billingInvoices.push({ id: 'saas-inv-v50', schoolId: SEC, amount: 295000, status: 'PENDING', ledgerScope: 'SAAS_SUBSCRIPTION' });
    });

    const app = express();
    app.use(express.json({ limit: '25mb' }));
    app.use(authMod.authenticateJWT);
    app.use('/api/billing', billingMod.default);
    app.use('/api/payments', billingMod.default);
    app.use('/api/backup', backupMod.default);
    app.use('/api/audit', auditMod.default);
    app.use('/api/v306/ops', v306Mod.default);
    app.use('/api/v43/import', impMod.default);

    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as any;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const tokHead = authMod.generateJWT({ id: 'usr-v50-head', username: 'head-v50', role: 'Headteacher', schoolId: SEC, fullName: 'V50 Headteacher' });
    const tokBursar = authMod.generateJWT({ id: 'usr-v50-bursar', username: 'bursar-v50', role: 'Bursar', schoolId: SEC, fullName: 'V50 Bursar' });
    const tokParent = authMod.generateJWT({ id: 'usr-v50-parent', username: 'parent-v50', role: 'Parent', schoolId: SEC, fullName: 'V50 Parent' });

    const reqJson = async (urlPath: string, token?: string, init?: RequestInit) => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(init?.headers as any) };
      if (token) headers.Authorization = `Bearer ${token}`;
      const r = await fetch(`${baseUrl}${urlPath}`, { ...init, headers });
      const text = await r.text();
      let json: any = {};
      try { json = JSON.parse(text); } catch { json = { raw: text }; }
      return { status: r.status, json, text };
    };

    // 1. V50-LEDGER-01: Valid explicit ledger scopes across MTN (SCHOOL_FEES), Airtel (SCHOOL_MARKET), and SAAS_SUBSCRIPTION
    {
      process.env.MTN_MOMO_WEBHOOK_SECRET = 'v50-mtn-hmac-secret';
      process.env.AIRTEL_MONEY_WEBHOOK_SECRET = 'v50-airtel-hmac-secret';

      const mtnFee = await mtnMod.mtnMoMoProvider.createPayment({
        schoolId: SEC, invoiceId: 'fee-inv-v50-1', ledgerScope: 'SCHOOL_FEES', amount: 150000, currency: 'UGX',
        customerPhone: '0772111222', customerName: 'Amina Guardian', description: 'Term Fees', idempotencyKey: 'v50-mtn-fee',
      });
      const mtnFeeWhBody = { externalId: mtnFee.merchantReference, status: 'SUCCESSFUL', amount: 150000, currency: 'UGX', ledgerScope: 'SCHOOL_FEES', financialTransactionId: 'FIN-MTN-FEE-50' };
      const mtnFeeSig = crypto.createHmac('sha256', 'v50-mtn-hmac-secret').update(JSON.stringify(mtnFeeWhBody)).digest('hex');
      const mtnFeeWh = await mtnMod.mtnMoMoProvider.handleWebhook({ 'x-mtn-signature': mtnFeeSig }, mtnFeeWhBody);
      const mtnFeeDup = await mtnMod.mtnMoMoProvider.handleWebhook({ 'x-mtn-signature': mtnFeeSig }, mtnFeeWhBody);

      const airtelMkt = await airtelMod.airtelMoneyProvider.createPayment({
        schoolId: SEC, invoiceId: 'mkt-ord-v50', ledgerScope: 'SCHOOL_MARKET', amount: 65000, currency: 'UGX',
        customerPhone: '0702111222', customerName: 'Amina Guardian', description: 'Uniform Order', idempotencyKey: 'v50-airtel-mkt',
      });
      const airtelMktBody = { transaction: { id: airtelMkt.merchantReference, status: 'TS', amount: 65000, currency: 'UGX', ledgerScope: 'SCHOOL_MARKET', airtel_money_id: 'FIN-AIR-MKT-50' } };
      const airtelMktSig = crypto.createHmac('sha256', 'v50-airtel-hmac-secret').update(JSON.stringify(airtelMktBody)).digest('hex');
      const airtelMktWh = await airtelMod.airtelMoneyProvider.handleWebhook({ 'x-airtel-signature': airtelMktSig }, airtelMktBody);

      const saasSettle = billingMod.recordAuthoritativeSettlement({
        schoolId: SEC, invoiceId: 'saas-inv-v50', ledgerScope: 'SAAS_SUBSCRIPTION', amount: 295000, currency: 'UGX',
        provider: 'MTN_MOMO', paymentMethod: 'MTN Mobile Money', merchantReference: 'SS-SAAS-V50', providerReference: 'FIN-SAAS-50',
      });

      const ok =
        mtnFeeWh.handled && mtnFeeWh.ledgerScope === 'SCHOOL_FEES' && mtnFeeDup.isDuplicate === true &&
        airtelMktWh.handled && airtelMktWh.ledgerScope === 'SCHOOL_MARKET' &&
        (saasSettle as any).ledgerScope === 'SAAS_SUBSCRIPTION' && !(saasSettle as any).heldForReconciliation;

      record(
        'V50-LEDGER-01',
        'MTN SCHOOL_FEES, Airtel SCHOOL_MARKET & SAAS_SUBSCRIPTION validate explicitly and dedup duplicates',
        ok ? 'PASS' : 'FAIL',
        `mtn=${mtnFeeWh.ledgerScope}(dup=${mtnFeeDup.isDuplicate}), airtel=${airtelMktWh.ledgerScope}, saas=${(saasSettle as any).ledgerScope}`
      );
    }

    // 2. V50-LEDGER-02: Missing, invalid, conflicting, cross-tenant, cross-ledger, amount/currency mismatch rejections
    {
      // Missing scope rejected at payment creation
      let missingThrew = false;
      try {
        await mtnMod.mtnMoMoProvider.createPayment({
          schoolId: SEC, invoiceId: 'inv-no-scope', amount: 10000, currency: 'UGX',
          customerPhone: '0772111222', customerName: 'No Scope', description: 'Missing', idempotencyKey: 'v50-no-scope',
        });
      } catch { missingThrew = true; }

      // Invalid scope returns INVALID_LEDGER_SCOPE (never defaults to SCHOOL_FEES)
      const invRes = payContract.resolveTrustedLedgerScope(storeMod.readServerDB(), { schoolId: SEC, invoiceId: 'x', ledgerScope: 'BOGUS_LEDGER' });
      const missRes = payContract.resolveTrustedLedgerScope(storeMod.readServerDB(), { schoolId: SEC, invoiceId: 'x-unknown' });
      const conflictRes = payContract.resolveTrustedLedgerScope(storeMod.readServerDB(), { schoolId: SEC, invoiceId: 'mkt-ord-v50', ledgerScope: 'SCHOOL_FEES' });
      const crossLedgerRes = payContract.resolveTrustedLedgerScope(storeMod.readServerDB(), { schoolId: SEC, invoiceId: 'saas-inv-v50', ledgerScope: 'SCHOOL_FEES', marketOrderId: 'mkt-ord-v50' });

      // Cross-tenant & conflicting webhook scope rejected
      const mtnConflictTarget = await mtnMod.mtnMoMoProvider.createPayment({
        schoolId: SEC, invoiceId: 'fee-inv-v50-conf', ledgerScope: 'SCHOOL_FEES', amount: 90000, currency: 'UGX',
        customerPhone: '0772333444', customerName: 'Conf Test', description: 'Conflict', idempotencyKey: 'v50-mtn-conf',
      });
      const xTenantBody = { schoolId: OTHER, externalId: mtnConflictTarget.merchantReference, status: 'SUCCESSFUL', amount: 90000, currency: 'UGX', ledgerScope: 'SCHOOL_FEES' };
      const xTenantSig = crypto.createHmac('sha256', 'v50-mtn-hmac-secret').update(JSON.stringify(xTenantBody)).digest('hex');
      const xTenantWh = await mtnMod.mtnMoMoProvider.handleWebhook({ 'x-mtn-signature': xTenantSig }, xTenantBody);

      const confBody = { externalId: mtnConflictTarget.merchantReference, status: 'SUCCESSFUL', amount: 90000, currency: 'UGX', ledgerScope: 'SCHOOL_MARKET' };
      const confSig = crypto.createHmac('sha256', 'v50-mtn-hmac-secret').update(JSON.stringify(confBody)).digest('hex');
      const confWh = await mtnMod.mtnMoMoProvider.handleWebhook({ 'x-mtn-signature': confSig }, confBody);

      const badCurBody = { externalId: mtnConflictTarget.merchantReference, status: 'SUCCESSFUL', amount: 90000, currency: 'USD', ledgerScope: 'SCHOOL_FEES' };
      const badCurSig = crypto.createHmac('sha256', 'v50-mtn-hmac-secret').update(JSON.stringify(badCurBody)).digest('hex');
      const badCurWh = await mtnMod.mtnMoMoProvider.handleWebhook({ 'x-mtn-signature': badCurSig }, badCurBody);

      // Settlement without ledgerScope MUST be held, never silently settled
      const heldSettle = billingMod.recordAuthoritativeSettlement({
        schoolId: SEC, invoiceId: 'ambig-inv-v50', amount: 44000, currency: 'UGX',
        provider: 'MTN_MOMO', paymentMethod: 'MTN Mobile Money', merchantReference: 'SS-AMBIG-V50', providerReference: 'FIN-AMBIG-50',
      });

      const ok =
        missingThrew &&
        payContract.normalizeLedgerScope(undefined) === null &&
        payContract.normalizeLedgerScope('NOT_REAL') === null &&
        invRes.exceptionCode === 'INVALID_LEDGER_SCOPE' &&
        missRes.exceptionCode === 'MISSING_LEDGER_SCOPE' &&
        conflictRes.exceptionCode === 'CONFLICTING_LEDGER_SCOPE' &&
        crossLedgerRes.exceptionCode === 'CROSS_LEDGER_SETTLEMENT_BLOCKED' &&
        !xTenantWh.handled && xTenantWh.exceptionCode === 'CROSS_TENANT_REFERENCE' &&
        !confWh.handled && confWh.exceptionCode === 'CONFLICTING_LEDGER_SCOPE' &&
        !badCurWh.handled &&
        (heldSettle as any).heldForReconciliation === true;

      record(
        'V50-LEDGER-02',
        'Missing, invalid, conflicting, cross-tenant, cross-ledger & currency mismatch payments fail closed',
        ok ? 'PASS' : 'FAIL',
        `miss=${missingThrew}, inv=${invRes.exceptionCode}, conf=${conflictRes.exceptionCode}, xTen=${xTenantWh.exceptionCode}, whConf=${confWh.exceptionCode}, held=${(heldSettle as any).heldForReconciliation}`
      );
    }

    // 3. V50-RECON-01: Enhanced reconciliation, statement matching, partial/overpayment & manual review
    {
      const oldDate = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
      storeMod.mutateServerDB((db: any) => {
        db.paymentRecords = Array.isArray(db.paymentRecords) ? db.paymentRecords : [];
        db.paymentRecords.push(
          { id: 'pr-v50-miss', schoolId: SEC, invoiceId: 'unk-v50-1', status: 'COMPLETED', amount: 40000, currency: 'UGX', merchantReference: 'MISS-REF-V50', receiptNumber: 'R-M' },
          { id: 'pr-v50-inv', schoolId: SEC, ledgerScope: 'INVALID_SCOPE_X', status: 'COMPLETED', amount: 30000, currency: 'UGX', merchantReference: 'INV-REF-V50', receiptNumber: 'R-I' },
          { id: 'pr-v50-part', schoolId: SEC, ledgerScope: 'SCHOOL_FEES', status: 'COMPLETED', amount: 100000, expectedAmount: 200000, currency: 'UGX', merchantReference: 'PART-REF-V50', receiptNumber: 'R-P' },
          { id: 'pr-v50-over', schoolId: SEC, ledgerScope: 'SCHOOL_FEES', status: 'COMPLETED', amount: 250000, expectedAmount: 200000, currency: 'UGX', merchantReference: 'OVER-REF-V50', receiptNumber: 'R-O' },
          { id: 'pr-v50-rev', schoolId: SEC, ledgerScope: 'SCHOOL_FEES', status: 'REVERSED', amount: 15000, currency: 'UGX', merchantReference: 'REV-REF-V50' },
          { id: 'pr-v50-rfd', schoolId: SEC, ledgerScope: 'SCHOOL_FEES', status: 'REFUNDED', amount: 12000, currency: 'UGX', merchantReference: 'RFD-REF-V50' },
          { id: 'pr-v50-old', schoolId: SEC, ledgerScope: 'SCHOOL_FEES', status: 'PENDING', amount: 50000, currency: 'UGX', merchantReference: 'OLD-REF-V50', createdAt: oldDate },
          { id: 'pr-v50-other', schoolId: OTHER, ledgerScope: 'SCHOOL_FEES', status: 'COMPLETED', amount: 999999, currency: 'UGX', merchantReference: 'OTH-REF-V50' }
        );
      });

      const badFilter = await reqJson('/api/billing/reconciliation', tokBursar, { method: 'POST', body: JSON.stringify({ ledgerScope: 'FAKE_LEDGER' }) });
      const rec = await reqJson('/api/billing/reconciliation', tokBursar, {
        method: 'POST',
        body: JSON.stringify({
          providerStatements: [
            { reference: 'PART-REF-V50', amount: 100000, currency: 'UGX' },
            { reference: 'UNMATCHED-STMT-999', amount: 77000, currency: 'UGX' },
          ],
        }),
      });
      const s = rec.json.summary || {};
      const excBucket = rec.json.byLedger?.UNCLASSIFIED_EXCEPTION;

      // Manual review & scope assignment (preserves historical reference)
      const resolveBad = await reqJson('/api/billing/reconciliation/exceptions/pr-v50-miss/resolve', tokBursar, {
        method: 'POST',
        body: JSON.stringify({ action: 'MARK_RECONCILED', note: 'Tried without scope' }),
      });
      const resolveOk = await reqJson('/api/billing/reconciliation/exceptions/pr-v50-miss/resolve', tokBursar, {
        method: 'POST',
        body: JSON.stringify({ action: 'ASSIGN_LEDGER_SCOPE', assignedLedgerScope: 'SCHOOL_MARKET', note: 'Verified against canteen receipt book #44' }),
      });
      const hist = await reqJson('/api/billing/reconciliation/history', tokBursar);

      const ok =
        badFilter.status === 400 &&
        rec.status === 200 &&
        excBucket?.exceptionCount >= 2 &&
        s.partialPaymentsCount >= 1 &&
        s.overpaymentsCount >= 1 &&
        s.reversedCount >= 1 &&
        s.refundedCount >= 1 &&
        s.delayedPendingCount >= 1 &&
        s.matchedStatementsCount === 1 &&
        s.unmatchedStatementsCount === 1 &&
        resolveBad.status === 409 &&
        resolveOk.status === 200 && resolveOk.json.payment?.merchantReference === 'MISS-REF-V50' &&
        hist.status === 200 && hist.json.reviews.length >= 1;

      record(
        'V50-RECON-01',
        'Reconciliation flags unscoped/invalid/partial/overpay/statement mismatches & supports audited manual resolution',
        ok ? 'PASS' : 'FAIL',
        `exc=${excBucket?.exceptionCount}, part=${s.partialPaymentsCount}, over=${s.overpaymentsCount}, stmt=${s.matchedStatementsCount}/${s.unmatchedStatementsCount}, resolve=${resolveBad.status}/${resolveOk.status}`
      );
    }

    // 4. V50-BACKUP-01: Schedule/RPO/RTO, fail-closed encryption, verified create, isolated restore drill & tamper reject
    {
      const putSched = await reqJson('/api/backup/schedule', tokHead, {
        method: 'PUT',
        body: JSON.stringify({ frequency: 'Daily', retentionDays: 90, rpoMinutes: 360, rtoMinutes: 120 }),
      });
      delete process.env.BACKUP_ENCRYPTION_KEY;
      const noKey = await reqJson('/api/backup/encrypted-create', tokHead, { method: 'POST', body: '{}' });

      process.env.BACKUP_ENCRYPTION_KEY = 'v50-isolated-test-backup-encryption-key-64chars-long!!';
      const created = await reqJson('/api/backup/encrypted-create', tokHead, { method: 'POST', body: JSON.stringify({ isProtectedBaseline: true }) });
      const envObj = created.json.envelope;
      const drill = await reqJson('/api/backup/drill-isolated', tokHead, { method: 'POST', body: JSON.stringify({ envelope: envObj }) });

      const tampered = { ...envObj, authTagHex: '00'.repeat(16) };
      const drillTampered = await reqJson('/api/backup/drill-isolated', tokHead, { method: 'POST', body: JSON.stringify({ envelope: tampered }) });

      const ok =
        putSched.status === 200 && putSched.json.scheduleConfig?.rpoMinutes === 360 &&
        noKey.status === 503 && noKey.json.code === 'ENCRYPTION_KEY_NOT_CONFIGURED' &&
        created.status === 201 && created.json.metadata?.restoreTested === false && created.json.metadata?.storageTier === 'LOCAL_ONLY' &&
        drill.status === 200 && drill.json.liveDatabaseUntouched === true && drill.json.drill?.plaintextSha256Matched === true &&
        drillTampered.status === 422 && drillTampered.json.liveDatabaseUntouched === true;

      record(
        'V50-BACKUP-01',
        'Backup schedule, fail-closed encryption, decrypt-verified create, isolated restore drill & tamper rejection',
        ok ? 'PASS' : 'FAIL',
        `sched=${putSched.status}, noKey=${noKey.status}, created=${created.status}(tested=${created.json.metadata?.restoreTested}), drill=${drill.status}, tampered=${drillTampered.status}`
      );
    }

    // 5. V50-EXPORT-01: Data portability package RBAC, zero cross-tenant leak, secret scrubbing & CSV entity exports
    {
      const parBlock = await reqJson('/api/v306/ops/portability/export', tokParent);
      const pkg = await reqJson('/api/v306/ops/portability/export', tokHead);
      const csvGuard = await reqJson('/api/v306/ops/exports/guardians', tokHead);
      const csvRecon = await reqJson('/api/v306/ops/exports/payment-reconciliation', tokHead);
      const rawJson = JSON.stringify(pkg.json.data || {});

      const ok =
        parBlock.status === 403 &&
        pkg.status === 200 &&
        typeof pkg.json.sha256Checksum === 'string' && pkg.json.sha256Checksum.length === 64 &&
        !rawJson.includes('Secret Other Student') &&
        !rawJson.includes('SHOULD_BE_SCRUBBED') &&
        !rawJson.includes('passwordHash') &&
        (pkg.json.manifest?.excludedByPolicy || []).length >= 3 &&
        csvGuard.status === 200 && csvRecon.status === 200;

      record(
        'V50-EXPORT-01',
        'Institution portability export enforces RBAC, tenant isolation, secret scrubbing & manifest provenance',
        ok ? 'PASS' : 'FAIL',
        `par=${parBlock.status}, pkg=${pkg.status}, noLeak=${!rawJson.includes('Secret Other Student')}, scrubbed=${!rawJson.includes('SHOULD_BE_SCRUBBED')}`
      );
    }

    // 6. V50-IMPORT-01: Preview dry-run with field mapping + interrupted import batch recovery
    {
      const prev = await reqJson('/api/v43/import/preview', tokHead, {
        method: 'POST',
        body: JSON.stringify({
          category: 'students',
          fieldMapping: { first_name: 'firstName', last_name: 'lastName', adm: 'admissionNumber' },
          rows: [
            { first_name: 'Preview', last_name: 'Student', adm: 'PRV-001', classGrade: 'S.2', gender: 'Female' },
            { first_name: '', last_name: 'Bad', adm: 'PRV-BAD', classGrade: 'S.2', gender: 'Male' },
          ],
        }),
      });
      storeMod.mutateServerDB((db: any) => {
        db.dataImportBatches = Array.isArray(db.dataImportBatches) ? db.dataImportBatches : [];
        db.dataImportBatches.push({ batchId: 'batch-int-v50', schoolId: SEC, status: 'IN_PROGRESS', category: 'students' });
        db.students.push({ id: 'stu-partial-v50', schoolId: SEC, fullName: 'Partial Row', importBatchId: 'batch-int-v50' });
      });
      const recBatch = await reqJson('/api/v43/import/batches/batch-int-v50/recover', tokHead, { method: 'POST', body: '{}' });

      const ok =
        prev.status === 200 && prev.json.dryRun === true && prev.json.canCommit === false && prev.json.failedRowNumbers?.length === 1 &&
        recBatch.status === 200 && recBatch.json.action === 'RECOVERED_ROLLED_BACK' && recBatch.json.cleanedCount === 1;

      record(
        'V50-IMPORT-01',
        'Import preview maps fields/flags failed rows safely & recovers interrupted batches cleanly',
        ok ? 'PASS' : 'FAIL',
        `prev=${prev.status}(failed=${prev.json.failedRowNumbers?.length}), rec=${recBatch.json.action}(cleaned=${recBatch.json.cleanedCount})`
      );
    }

    // 7. V50-AUDIT-01: Hash-chained audit entries, secret redaction, chain verification & immutability
    {
      const a1 = await reqJson('/api/audit', tokHead, {
        method: 'POST',
        body: JSON.stringify({ action: 'TEST_CHAIN_1', target: 'stu-v50-1', outcome: 'OK', details: 'Check password=SuperSecret123 token=abc999' }),
      });
      const a2 = await reqJson('/api/audit', tokHead, {
        method: 'POST',
        body: JSON.stringify({ action: 'TEST_CHAIN_2', target: 'stu-v50-1', outcome: 'OK', details: 'Second link' }),
      });
      const ver = await reqJson('/api/audit/verify-chain', tokHead);
      const putBlk = await reqJson(`/api/audit/${a1.json.log?.id}`, tokHead, { method: 'PUT', body: '{}' });
      const delBlk = await reqJson(`/api/audit/${a1.json.log?.id}`, tokHead, { method: 'DELETE' });

      const ok =
        a1.status === 200 && !String(a1.json.log?.details || '').includes('SuperSecret123') &&
        a2.json.log?.prevHash === a1.json.log?.entryHash &&
        ver.status === 200 && ver.json.chainIntact === true && ver.json.chainedEntriesChecked >= 2 &&
        putBlk.status === 403 && delBlk.status === 403;

      record(
        'V50-AUDIT-01',
        'Audit logs redact secrets, hash-chain entries, verify integrity & block mutations (403)',
        ok ? 'PASS' : 'FAIL',
        `redacted=${!String(a1.json.log?.details || '').includes('SuperSecret123')}, chained=${a2.json.log?.prevHash === a1.json.log?.entryHash}, intact=${ver.json.chainIntact}, blk=${putBlk.status}/${delBlk.status}`
      );
    }

    // 8. V50-LIFECYCLE-01: Retention locks, controlled transitions & legal deletion hold
    {
      const pol = await reqJson('/api/v306/ops/lifecycle/policies', tokHead, {
        method: 'PUT',
        body: JSON.stringify({ financialRecordsMinYears: 1, autoDeleteFinancialRecords: true }),
      });
      const stuTr = await reqJson('/api/v306/ops/lifecycle/students/stu-v50-1/transition', tokHead, {
        method: 'POST',
        body: JSON.stringify({ status: 'GRADUATED', reason: 'Completed S.6 final exams' }),
      });
      const stfTr = await reqJson('/api/v306/ops/lifecycle/staff/stf-v50-1/transition', tokHead, {
        method: 'POST',
        body: JSON.stringify({ status: 'FORMER', reason: 'Contract ended cleanly' }),
      });
      const delFin = await reqJson('/api/v306/ops/lifecycle/requests', tokHead, {
        method: 'POST',
        body: JSON.stringify({ entityType: 'PAYMENT', entityId: 'pr-v50-part', requestType: 'DELETE', reason: 'Try delete' }),
      });
      const archReq = await reqJson('/api/v306/ops/lifecycle/requests', tokHead, {
        method: 'POST',
        body: JSON.stringify({ entityType: 'DOCUMENT', entityId: 'tmp-doc-1', requestType: 'ARCHIVE', reason: 'Expired draft' }),
      });

      const ok =
        pol.status === 200 && pol.json.policy?.financialRecordsMinYears >= 7 && pol.json.policy?.autoDeleteFinancialRecords === false &&
        stuTr.status === 200 && stuTr.json.student?.status === 'GRADUATED' &&
        stfTr.status === 200 && stfTr.json.staff?.employmentStatus === 'FORMER' &&
        delFin.status === 409 && delFin.json.code === 'LEGAL_RETENTION_REQUIRED' &&
        archReq.status === 201 && archReq.json.request?.status === 'PENDING_LEGAL_REVIEW';

      record(
        'V50-LIFECYCLE-01',
        'Retention enforces 7y financial lock, student/staff transitions preserve history & block financial deletes',
        ok ? 'PASS' : 'FAIL',
        `minY=${pol.json.policy?.financialRecordsMinYears}, autoDel=${pol.json.policy?.autoDeleteFinancialRecords}, stu=${stuTr.json.student?.status}, stf=${stfTr.json.staff?.employmentStatus}, delFin=${delFin.status}`
      );
    }

    // 9. V50-GOV-01: Protected institutions untouched & SECONDARY
    {
      const liveDb = JSON.parse(fs.readFileSync(LIVE_DB_PATH, 'utf8'));
      const insts = liveDb.v17Institutions || [];
      const p1 = insts.find((i: any) => i.id === PROTECTED_1);
      const p2 = insts.find((i: any) => i.id === PROTECTED_2);
      const p1Sec = p1?.educationSector || p1?.operatingSector || p1?.sector;
      const p2Sec = p2?.educationSector || p2?.operatingSector || p2?.sector;
      const ok = p1Sec === 'SECONDARY' && p1?.sectorLocked === true && p2Sec === 'SECONDARY' && p2?.sectorLocked === true;
      record('V50-GOV-01', 'Protected institutions remain SECONDARY and untouched', ok ? 'PASS' : 'FAIL', `p1=${p1Sec}(locked=${p1?.sectorLocked}), p2=${p2Sec}(locked=${p2?.sectorLocked})`);
    }

    // 10. V50-SAFE-01: Live DB hash unchanged
    {
      const postHash = sha256File(LIVE_DB_PATH);
      const ok = postHash === preHash;
      record('V50-SAFE-01', 'Live data/schoolsoul_db.json SHA-256 unchanged after V50 suite', ok ? 'PASS' : 'FAIL', `postHash=${postHash}`);
    }
  } finally {
    if (origEncKey === undefined) delete process.env.BACKUP_ENCRYPTION_KEY;
    else process.env.BACKUP_ENCRYPTION_KEY = origEncKey;
    if (server) await new Promise((r) => server!.close(r));
    env.cleanup();
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\n=== V50 FINANCIAL INTEGRITY & DATA RECOVERY SUITE: ${passed}/${results.length} PASS (${failed} FAIL) ===`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('V50 suite crashed:', err);
  process.exit(1);
});
