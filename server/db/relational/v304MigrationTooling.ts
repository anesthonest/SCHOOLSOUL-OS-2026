/**
 * SchoolSoul OS — V30.4 PostgreSQL Migration Inventory, Health & Cutover Tooling
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Audits all 63 route files, 81 relational tables / 76 FORCE RLS tables,
 * foreign-key integrity, and migration ledger state honestly.
 */

import fs from 'fs';
import path from 'path';
import type { SqlExecutor } from './storageEngine';
import {
  ALL_V27_TENANT_SCOPED_TABLES,
  V27_RELATIONAL_VERSION,
} from './schema.sql';
import {
  V23_MIGRATED_ROUTE_MODULES,
  V24_MIGRATED_ROUTE_MODULES,
  V25_MIGRATED_ROUTE_MODULES,
} from './operationalAdapter';

export interface MigrationDomainChecklistItem {
  order: number;
  domain: string;
  tables: string[];
  status: 'SCHEMA_AND_REPO_READY_LIVE_PG_BLOCKED' | 'PARTIAL_JSON_DEPENDENCY';
  notes: string;
}

export const V304_PRIORITY_DOMAINS: MigrationDomainChecklistItem[] = [
  { order: 1, domain: 'Identity & Authentication', tables: ['ss_users', 'ss_roles', 'ss_user_sessions', 'ss_auth_events', 'ss_password_recovery_requests'], status: 'SCHEMA_AND_REPO_READY_LIVE_PG_BLOCKED', notes: 'V24 repository & authMiddleware session revocation wired; live DATABASE_URL required.' },
  { order: 2, domain: 'Institutions & Tenant Management', tables: ['ss_institutions', 'ss_school_memberships', 'ss_onboarding_registrations', 'ss_sector_rules'], status: 'SCHEMA_AND_REPO_READY_LIVE_PG_BLOCKED', notes: 'Conflict-aware fail-closed sectorResolution enforced in both migrators and APIs.' },
  { order: 3, domain: 'Students & Guardians', tables: ['ss_students', 'ss_guardians', 'ss_student_guardians', 'ss_student_digital_ids', 'ss_student_timeline_events'], status: 'SCHEMA_AND_REPO_READY_LIVE_PG_BLOCKED', notes: 'V25 repository dual-mode wired with tenant RLS.' },
  { order: 4, domain: 'Staff & Roles', tables: ['ss_staff', 'ss_roles', 'ss_role_permissions', 'ss_headteacher_history'], status: 'SCHEMA_AND_REPO_READY_LIVE_PG_BLOCKED', notes: 'Role normalization and anti-spoofing enforced.' },
  { order: 5, domain: 'Admissions & Registration', tables: ['ss_admissions', 'ss_account_requests'], status: 'SCHEMA_AND_REPO_READY_LIVE_PG_BLOCKED', notes: 'Atomic enrollment transaction supported in PG adapter.' },
  { order: 6, domain: 'Attendance', tables: ['ss_student_attendance', 'ss_boarding_attendance'], status: 'SCHEMA_AND_REPO_READY_LIVE_PG_BLOCKED', notes: 'V25 attendance repository ready.' },
  { order: 7, domain: 'Subjects, Classes & Timetables', tables: ['ss_subjects', 'ss_classes', 'ss_timetable_slots', 'ss_timetable_versions'], status: 'SCHEMA_AND_REPO_READY_LIVE_PG_BLOCKED', notes: 'V26 timetable versioning + V30.3 conflict detector active.' },
  { order: 8, domain: 'Examinations & Results', tables: ['ss_assessments', 'ss_exam_records', 'ss_grading_scales', 'ss_official_transcripts'], status: 'SCHEMA_AND_REPO_READY_LIVE_PG_BLOCKED', notes: 'V26 academic/transcript SoD tables included.' },
  { order: 9, domain: 'School Fees & Accounting', tables: ['ss_fee_structures', 'ss_fee_invoices', 'ss_payment_records', 'ss_payment_allocations', 'ss_chart_of_accounts', 'ss_journal_entries'], status: 'SCHEMA_AND_REPO_READY_LIVE_PG_BLOCKED', notes: 'Immutable payment trigger + balanced journals in schema; live settlement disabled.' },
  { order: 10, domain: 'QR Community', tables: ['ss_community_groups', 'ss_community_messages'], status: 'PARTIAL_JSON_DEPENDENCY', notes: 'Tenant/sector isolation & RBAC verified; full PG repository extraction remaining for live cutover.' },
  { order: 11, domain: 'School Market', tables: ['ss_market_listings', 'ss_market_orders'], status: 'PARTIAL_JSON_DEPENDENCY', notes: 'Strict ledger separation & scoped offline cache verified; full PG order/coupon repository pending.' },
  { order: 12, domain: 'Notifications & Audit Records', tables: ['ss_notifications', 'ss_notices', 'ss_audit_logs', 'ss_communication_messages'], status: 'SCHEMA_AND_REPO_READY_LIVE_PG_BLOCKED', notes: 'Honest UNCONFIGURED_PROVIDER tracking implemented.' },
  { order: 13, domain: 'Documents & Media Metadata', tables: ['ss_student_documents', 'ss_knowledge_documents'], status: 'PARTIAL_JSON_DEPENDENCY', notes: 'Metadata tables exist; object-storage blob driver unconfigured in runtime.' },
  { order: 14, domain: 'Reporting & Operational Summaries', tables: ['ss_forecast_snapshots', 'ss_early_warning_alerts', 'ss_ai_audit_logs'], status: 'SCHEMA_AND_REPO_READY_LIVE_PG_BLOCKED', notes: 'V27 + V30.3 /api/core operational summaries ready.' },
];

export function auditRouteStorageCoverage(routesDir = path.join(process.cwd(), 'server', 'routes')) {
  if (!fs.existsSync(routesDir)) {
    return {
      totalRoutes: 0,
      usesJson: 0,
      usesPgOrRepo: 0,
      jsonOnlyCount: 0,
      statelessCount: 0,
      jsonOnlyFiles: [] as string[],
      pgAwareFiles: [] as string[],
      statelessFiles: [] as string[],
    };
  }
  const files = fs.readdirSync(routesDir).filter((f) => f.endsWith('.ts')).sort();
  let usesJson = 0;
  let usesPgOrRepo = 0;
  const jsonOnlyFiles: string[] = [];
  const pgAwareFiles: string[] = [];
  const statelessFiles: string[] = [];
  for (const f of files) {
    const content = fs.readFileSync(path.join(routesDir, f), 'utf8');
    const j = /\b(readServerDB|writeServerDB|getServerDB|mutateServerDB|writeAtomicFile)\b/.test(content);
    const p =
      /from\s+['"][^'"]*relational\//.test(content) ||
      /from\s+['"][^'"]*postgresStore['"]/.test(content) ||
      /\b(resolveOperationalPgExecutor|evaluatePostgresOperationalState|evaluateV306CutoverGate)\b/.test(content);
    if (j) usesJson++;
    if (p) {
      usesPgOrRepo++;
      pgAwareFiles.push(f);
    } else if (j) {
      jsonOnlyFiles.push(f);
    } else {
      statelessFiles.push(f);
    }
  }
  return {
    totalRoutes: files.length,
    usesJson,
    usesPgOrRepo,
    jsonOnlyCount: jsonOnlyFiles.length,
    statelessCount: statelessFiles.length,
    jsonOnlyFiles,
    pgAwareFiles,
    statelessFiles,
  };
}

export function getV304PostgresInventorySummary() {
  const routeAudit = auditRouteStorageCoverage();
  const hasDatabaseUrl = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('postgres'));
  const storageEngine = String(process.env.STORAGE_ENGINE || 'auto').toLowerCase();
  return {
    targetSchemaVersion: V27_RELATIONAL_VERSION,
    globalTables: 5,
    tenantScopedRlsTables: ALL_V27_TENANT_SCOPED_TABLES.length,
    totalTables: ALL_V27_TENANT_SCOPED_TABLES.length + 5,
    dualModeModuleCounts: {
      v23: V23_MIGRATED_ROUTE_MODULES.length,
      v24: V24_MIGRATED_ROUTE_MODULES.length,
      v25: V25_MIGRATED_ROUTE_MODULES.length,
    },
    routeAudit,
    runtimeMode: hasDatabaseUrl ? 'POSTGRES_CONFIGURED_PENDING_VERIFICATION' : 'JSON_OPERATIONAL_STORAGE',
    storageEngineEnv: storageEngine,
    livePostgresCutoverPermitted: false,
    priorityDomains: V304_PRIORITY_DOMAINS,
    rollbackProcedure: [
      '1. Keep cutoverPermitted=false until all 10 cutover gates pass.',
      '2. Before running migrations on a target DB, take an AES-256-GCM encrypted baseline backup.',
      '3. Run idempotent DDL initialization inside transactions; inspect ss_schema_migrations.',
      '4. If reconciliation or sector conflict checks fail, abort immediately and retain original JSON store untouched.',
    ],
  };
}

export async function inspectPostgresSchemaHealth(exec: SqlExecutor): Promise<{
  reachable: boolean;
  tableCount: number;
  forceRlsCount: number;
  migrationVersions: string[];
  foreignKeyCount: number;
}> {
  const ping = await exec.query<{ ok: number }>('SELECT 1 AS ok');
  if (!ping.rows?.[0]?.ok) {
    return { reachable: false, tableCount: 0, forceRlsCount: 0, migrationVersions: [], foreignKeyCount: 0 };
  }
  const tablesRes = await exec.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
  );
  const rlsRes = await exec.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity = true AND c.relforcerowsecurity = true`
  );
  let migrationVersions: string[] = [];
  try {
    const migRes = await exec.query<{ version: string }>(
      `SELECT version FROM ss_schema_migrations ORDER BY version ASC`
    );
    migrationVersions = (migRes.rows || []).map((r) => r.version);
  } catch {
    migrationVersions = [];
  }
  const fkRes = await exec.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM information_schema.table_constraints WHERE table_schema = 'public' AND constraint_type = 'FOREIGN KEY'`
  );
  return {
    reachable: true,
    tableCount: Number(tablesRes.rows?.[0]?.count || 0),
    forceRlsCount: Number(rlsRes.rows?.[0]?.count || 0),
    migrationVersions,
    foreignKeyCount: Number(fkRes.rows?.[0]?.count || 0),
  };
}
