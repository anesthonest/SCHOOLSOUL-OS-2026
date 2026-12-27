/**
 * SchoolSoul OS — V34.0 Controlled Pilot Execution & Final Deployment Gate Suite
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Verifies 5-category identity classification, production secret startup refusal,
 * honest S3/PG/provider BLOCKED reporting, pilot tenant onboarding guard,
 * zero-PII/zero-secret RBAC on /api/v340/*, and byte-identical live DB preservation.
 */

import assert from 'assert';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import { auditRouteStorageCoverage } from '../server/db/relational/v304MigrationTooling';
import { evaluateProductionSecrets, enforceProductionSecretsOrThrow } from '../server/config/productionSecrets';
import { getS3OffsiteConfig } from '../server/services/s3BackupAdapter';
import {
  classifyAllIdentityFindings,
  evaluateControlledPilotGate,
  evaluateProvidersStatus,
  validatePilotTenantCandidate,
} from '../server/services/v340PilotGateService';
import v340PilotGateRoutes from '../server/routes/v340PilotGate';

const EXPECTED_SHA256 = '0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64';

function sha256(rel: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(path.join(process.cwd(), rel))).digest('hex');
}

function reqJson(url: string, opts: { method?: string; headers?: Record<string, string>; body?: any } = {}): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const data = opts.body !== undefined ? JSON.stringify(opts.body) : undefined;
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        method: opts.method || 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
          ...(opts.headers || {}),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          try { resolve({ status: res.statusCode || 0, body: raw ? JSON.parse(raw) : {} }); }
          catch { resolve({ status: res.statusCode || 0, body: { raw } }); }
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function run() {
  const results: Array<{ id: string; ok: boolean; detail: string }> = [];
  const check = (id: string, fn: () => Promise<string> | string) =>
    Promise.resolve()
      .then(fn)
      .then((detail) => results.push({ id, ok: true, detail }))
      .catch((err: any) => results.push({ id, ok: false, detail: err?.message || String(err) }));

  const db = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', 'schoolsoul_db.json'), 'utf8'));

  // 1. 5-category identity taxonomy verification
  await check('V34-01-FIVE-CATEGORY-IDENTITY-TAXONOMY', () => {
    const cls = classifyAllIdentityFindings(db);
    assert.strictEqual(cls.collidingCollectionsCount, 20);
    assert.strictEqual(cls.exactDuplicateBusinessRowCount, 196, 'Expected 98+98 exact byte-identical marketListings rows');
    assert.strictEqual(cls.crossEntityReuseCount, 8, 'Expected 8 pending user IDs reused in users <-> students/staff');
    assert.strictEqual(cls.invoiceLevelPaymentsWithoutStudentId.total, 36);
    assert.strictEqual(cls.invoiceLevelPaymentsWithoutStudentId.withInvoiceId, 36);
    assert.strictEqual(cls.invoiceLevelPaymentsWithoutStudentId.trueOrphansWithoutInvoice, 0);
    assert.ok(cls.findingCountsByCategory.SAME_ENTITY_SAME_TENANT_DUPLICATE === 3);
    assert.ok(cls.findingCountsByCategory.CROSS_TENANT_GLOBAL_DUPLICATE === 19);
    assert.ok(cls.findingCountsByCategory.CROSS_ENTITY_LEGITIMATE_REUSE === 1);
    assert.ok(cls.findingCountsByCategory.TRUE_DUPLICATE_BUSINESS_RECORD === 2);
    assert.ok(cls.findingCountsByCategory.INVALID_OR_AMBIGUOUS_REFERENCE >= 4);
    return `5 categories verified: sameTenant=3, crossTenant=19, crossEntityReuse=8, exactDupRows=196, invoicePayNoStu=36/36 valid, missingSchoolOps=${cls.findingCountsByCategory.INVALID_OR_AMBIGUOUS_REFERENCE}`;
  });

  // 2. Production secrets startup guard (never allows prod boot without unique >=32-char secrets)
  await check('V34-02-PRODUCTION-SECRETS-GUARD', () => {
    const emptyProd = evaluateProductionSecrets({ NODE_ENV: 'production' });
    assert.strictEqual(emptyProd.startupAllowed, false);
    assert.throws(() => enforceProductionSecretsOrThrow({ NODE_ENV: 'production' }), /PRODUCTION STARTUP REFUSED/);

    const reusedProd = evaluateProductionSecrets({
      NODE_ENV: 'production',
      JWT_SECRET: 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8',
      QR_SIGNING_SECRET: 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8',
      BACKUP_ENCRYPTION_KEY: 'Z9y8X7w6V5u4T3s2R1q0P9o8N7m6L5k4J3h2',
    });
    assert.strictEqual(reusedProd.startupAllowed, false, 'Reused secrets across domains must be refused');

    const distinctProd = evaluateProductionSecrets({
      NODE_ENV: 'production',
      JWT_SECRET: 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8',
      QR_SIGNING_SECRET: 'M1n2O3p4Q5r6S7t8U9v0W1x2Y3z4A5b6C7d8',
      BACKUP_ENCRYPTION_KEY: 'Z9y8X7w6V5u4T3s2R1q0P9o8N7m6L5k4J3h2',
    });
    assert.strictEqual(distinctProd.startupAllowed, true);
    return `prod boot refused when missing/reused; allowed only with 3 unique >=32-char secrets`;
  });

  // 3. Honest S3, Managed PG, and Provider status reporting (zero fake readiness)
  await check('V34-03-HONEST-INFRA-AND-PROVIDER-GATE', () => {
    const s3 = getS3OffsiteConfig();
    const gate = evaluateControlledPilotGate(db);
    const providers = evaluateProvidersStatus();
    assert.strictEqual(gate.releaseDecision, 'INTERNAL TESTING READY', 'Must honestly stay INTERNAL TESTING READY while external gates are unset');
    assert.strictEqual(gate.gates.managedPostgresDeployment.status, process.env.DATABASE_URL ? 'CONFIGURED BUT NOT VERIFIED' : 'BLOCKED');
    assert.strictEqual(gate.gates.encryptedOffsiteBackup.status, s3.configured ? 'CONFIGURED BUT NOT VERIFIED' : 'BLOCKED');
    assert.strictEqual(gate.gates.encryptedOffsiteBackup.backupInventory.localEncryptedBackups, 0);
    assert.strictEqual(gate.gates.encryptedOffsiteBackup.backupInventory.verifiedOffsiteS3Backups, 0);
    assert.strictEqual(gate.gates.humanAcceptance46Items.signedOff, 0);
    assert.strictEqual(gate.gates.humanAcceptance46Items.total, 46);
    assert.strictEqual(providers.length, 6);
    assert.ok(providers.every((p) => p.liveTransactionOrDeliveryVerified === false));
    return `decision=${gate.releaseDecision}; pg=${gate.gates.managedPostgresDeployment.status}; s3=${gate.gates.encryptedOffsiteBackup.status}; secrets=${gate.gates.productionSecrets.status}; uat=0/46`;
  });

  // 4. Pilot tenant onboarding guard (never allows protected or test tenants)
  await check('V34-04-PILOT-TENANT-ONBOARDING-GUARD', () => {
    assert.strictEqual(validatePilotTenantCandidate('school-acceptance-1796468424301').allowed, false);
    assert.strictEqual(validatePilotTenantCandidate('demo-tenant-v20').allowed, false);
    assert.strictEqual(validatePilotTenantCandidate('demo-primary-v306').allowed, false);
    assert.strictEqual(validatePilotTenantCandidate('school-market-tenant-A').allowed, false);
    assert.strictEqual(validatePilotTenantCandidate('school-acceptance-99999').allowed, false);
    assert.strictEqual(validatePilotTenantCandidate('pilot-kampala-high-2027').allowed, true);
    return `protected, demo, and test tenant IDs rejected; clean pilot tenant ID accepted`;
  });

  // 5. /api/v340 RBAC, zero-PII, route coverage & DB byte-identical check
  await check('V34-05-API-RBAC-COVERAGE-AND-DB-IMMUTABILITY', async () => {
    const app = express();
    app.use(express.json());
    app.use((req: any, _res, next) => {
      const role = req.headers['x-test-role'];
      if (role) {
        req.user = { id: `u-${role}`, role: String(role), schoolId: 'school-acceptance-1796468424301', sector: 'SECONDARY' };
      }
      next();
    });
    app.use('/api/v340', v340PilotGateRoutes);
    const server = http.createServer(app);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

    try {
      assert.strictEqual((await reqJson(`${baseUrl}/api/v340/gate-status`)).status, 401);
      assert.strictEqual((await reqJson(`${baseUrl}/api/v340/gate-status`, { headers: { 'x-test-role': 'Student' } })).status, 403);
      const gs = await reqJson(`${baseUrl}/api/v340/gate-status`, { headers: { 'x-test-role': 'Administrator' } });
      assert.strictEqual(gs.status, 200);
      assert.strictEqual(gs.body.releaseDecision, 'INTERNAL TESTING READY');
      assert.strictEqual(gs.body.sourceMutated, false);

      const ic = await reqJson(`${baseUrl}/api/v340/identity-classification`, { headers: { 'x-test-role': 'Administrator' } });
      assert.strictEqual(ic.status, 200);
      assert.strictEqual(ic.body.piiExcluded, true);

      const badPilot = await reqJson(`${baseUrl}/api/v340/pilot-tenant/validate`, {
        method: 'POST',
        headers: { 'x-test-role': 'Administrator' },
        body: { schoolId: 'demo-tenant-v20' },
      });
      assert.strictEqual(badPilot.status, 400);

      const goodPilot = await reqJson(`${baseUrl}/api/v340/pilot-tenant/validate`, {
        method: 'POST',
        headers: { 'x-test-role': 'Administrator' },
        body: { schoolId: 'pilot-kampala-high-2027' },
      });
      assert.strictEqual(goodPilot.status, 200);

      const cov = auditRouteStorageCoverage();
      assert.strictEqual(cov.jsonOnlyCount, 0, `Unexpected JSON-only routes: ${cov.jsonOnlyFiles.join(', ')}`);

      assert.strictEqual(sha256('data/schoolsoul_db.json'), EXPECTED_SHA256);
      assert.strictEqual(sha256('data/backups/schoolsoul_v31_0_baseline_backup.json'), EXPECTED_SHA256);
      return `401/403/200 RBAC verified, pilot guard 400/200 verified, jsonOnly=${cov.jsonOnlyCount}/${cov.totalRoutes}, pgAware=${cov.usesPgOrRepo}, SHA-256 unchanged`;
    } finally {
      server.close();
    }
  });

  const passed = results.filter((r) => r.ok).length;
  console.log(`\n=== V34.0 CONTROLLED PILOT EXECUTION SUITE: ${passed}/${results.length} PASSED ===`);
  for (const r of results) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'} [${r.id}] ${r.detail}`);
  }
  if (passed !== results.length) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal V34.0 suite error:', err);
  process.exit(1);
});
