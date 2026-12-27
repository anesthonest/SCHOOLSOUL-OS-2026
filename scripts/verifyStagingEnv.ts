/**
 * SchoolSoul OS — V39.0 Real External Staging Verifier CLI
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Run against a real managed staging environment:
 *   npx tsx scripts/verifyStagingEnv.ts
 *
 * Rules:
 * - NEVER substitutes PGlite, SQLite, JSON, or in-memory storage for managed PostgreSQL staging.
 * - NEVER prints secret values, passwords, or PII.
 * - Honestly reports BLOCKED_UNCONFIGURED for any missing external dependency.
 */

import { evaluateProductionSecrets } from '../server/config/productionSecrets';
import { getPostgresPool, getPostgresPoolDiagnostics, checkPostgresHealth, closePostgresPool } from '../server/db/postgresStore';
import { getS3OffsiteConfig } from '../server/services/s3BackupAdapter';
import { getEmailProviderConfig } from '../server/services/emailService';

async function main() {
  const pgDiag = getPostgresPoolDiagnostics();
  const secrets = evaluateProductionSecrets();
  const s3 = getS3OffsiteConfig();
  const email = getEmailProviderConfig();

  const report: Record<string, any> = {
    tool: 'SchoolSoul OS V39.0 External Staging Verifier',
    checkedAt: new Date().toISOString(),
    secretsExcluded: true,
    managedPostgres: {
      configured: pgDiag.databaseUrlConfigured,
      storageEngineRequested: pgDiag.storageEngineRequested,
      pgSslMode: pgDiag.ssl.pgSslMode,
      sslEnabled: pgDiag.ssl.sslEnabled,
      status: 'BLOCKED_UNCONFIGURED',
    },
    productionSecrets: {
      environmentTier: secrets.environmentTier,
      allMandatoryValid: secrets.allMandatoryValid,
      distinctSecretsVerified: secrets.distinctSecretsVerified,
      status: secrets.allMandatoryValid ? 'CONFIGURED' : 'BLOCKED_UNCONFIGURED',
      slots: secrets.slots.map((s) => ({
        name: s.name,
        configured: s.configured,
        strengthOk: s.strengthOk,
        rotationPreviousConfigured: s.rotationPreviousConfigured,
      })),
    },
    offsiteS3Backup: {
      configured: s3.configured,
      environmentTag: s3.environmentTag,
      retentionDays: s3.retentionDays,
      status: s3.configured ? 'CONFIGURED_DRILL_REQUIRED' : 'BLOCKED_UNCONFIGURED',
      missingVars: s3.missingVars,
    },
    externalEmail: {
      configured: email.configured,
      activeProvider: email.activeProvider,
      status: email.configured ? 'CONFIGURED_LIVE_SEND_REQUIRED' : 'BLOCKED_UNCONFIGURED',
      missingVars: email.missingVars,
    },
  };

  if (pgDiag.databaseUrlConfigured) {
    const health = await checkPostgresHealth();
    report.managedPostgres.connected = health.connected;
    report.managedPostgres.error = health.error || null;
    if (health.connected) {
      const pool = getPostgresPool();
      if (pool) {
        const client = await pool.connect();
        try {
          const roleRes = await client.query<{ rolname: string; rolsuper: boolean; rolbypassrls: boolean }>(
            `SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`
          );
          const role = roleRes.rows[0];
          const nonSuperuser = Boolean(role && !role.rolsuper && !role.rolbypassrls);

          const rlsRes = await client.query<{ total_tables: string; force_rls_tables: string }>(
            `SELECT COUNT(*)::text AS total_tables,
                    COUNT(*) FILTER (WHERE c.relforcerowsecurity)::text AS force_rls_tables
             FROM pg_class c
             JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname LIKE 'ss_%'`
          );

          const migRes = await client.query<{ count: string }>(
            `SELECT COUNT(*)::text AS count FROM ss_schema_migrations`
          ).catch(() => ({ rows: [{ count: '0' }] }));

          report.managedPostgres.runtimeRoleNonSuperuser = nonSuperuser;
          report.managedPostgres.tablesFound = Number(rlsRes.rows[0]?.total_tables || 0);
          report.managedPostgres.forceRlsTables = Number(rlsRes.rows[0]?.force_rls_tables || 0);
          report.managedPostgres.migrationCount = Number(migRes.rows[0]?.count || 0);
          report.managedPostgres.status =
            pgDiag.ssl.sslEnabled && nonSuperuser && Number(migRes.rows[0]?.count || 0) > 0
              ? 'VERIFIED_STAGING_PG'
              : 'CONNECTED_CHECKS_INCOMPLETE';
        } finally {
          client.release();
        }
      }
      await closePostgresPool();
    } else {
      report.managedPostgres.status = 'CONNECTION_FAILED';
    }
  }

  const stagingVerified =
    report.managedPostgres.status === 'VERIFIED_STAGING_PG' &&
    report.productionSecrets.status === 'CONFIGURED' &&
    report.offsiteS3Backup.status === 'CONFIGURED_DRILL_REQUIRED';

  report.overallHint = stagingVerified
    ? 'Managed PG & secrets verified; run POST /api/v370/backup/remote-restore-drill to complete remote restore proof.'
    : 'INTERNAL TESTING READY — external staging requirements remain BLOCKED_UNCONFIGURED.';

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error('Staging verifier failed safely:', String(err?.message || err).slice(0, 200));
  process.exit(1);
});
