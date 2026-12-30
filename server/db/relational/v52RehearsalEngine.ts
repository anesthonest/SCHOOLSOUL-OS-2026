/**
 * SchoolSoul OS — V52 Non-Destructive JSON-to-PostgreSQL Migration Rehearsal & Reconciliation
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Strictly read-only against the source JSON database.
 * Audits inventory, duplicates, orphans, tenant ownership, sector locks, payment ledger
 * classifications, quarantined records, and audit-chain integrity.
 * Runs forward-only migrations (V22–V30.6 + V52) against an isolated PostgreSQL executor,
 * verifies actual table & FORCE RLS counts directly from pg_catalog, and reconciles totals.
 */

import crypto from 'crypto';
import { type SqlExecutor, withTenantContext } from './storageEngine';
import { runV306Migrations, verifyMigrationChecksums } from './v306MigrationRegistry';
import { runV52DistributedJobMigration } from './v52DistributedJobs';
import { resolveTrustedLedgerScope } from '../../services/paymentErrorContract';

const PROTECTED_IDS = ['school-acceptance-1796468424301', 'demo-tenant-v20'] as const;

export interface SourceInventoryReport {
  entityCounts: Record<string, number>;
  duplicateIds: Record<string, number>;
  missingSchoolIdCounts: Record<string, number>;
  orphanStudentRefs: number;
  quarantinedCount: number;
  paymentClassification: {
    SCHOOL_FEES: number;
    SCHOOL_MARKET: number;
    SAAS_SUBSCRIPTION: number;
    UNCLASSIFIED_EXCEPTION: number;
    totalSettledAmount: number;
    totalPendingAmount: number;
  };
  protectedInstitutions: Array<{
    id: string;
    present: boolean;
    educationSector: string | null;
    operatingSector: string | null;
    sectorLocked: boolean;
  }>;
  auditChainSummary: {
    totalLogs: number;
    chainedLogs: number;
    legacyUnchainedLogs: number;
    brokenLinks: number;
    tamperedEntries: number;
  };
}

function countDuplicates(items: any[]): number {
  const seen = new Set<string>();
  let dup = 0;
  for (const item of items) {
    const id = item?.id;
    if (!id) continue;
    if (seen.has(String(id))) dup++;
    else seen.add(String(id));
  }
  return dup;
}

function computeAuditEntryHash(entry: Record<string, any>): string {
  const material = [
    entry.prevHash || 'GENESIS',
    entry.schoolId || '',
    entry.timestamp || '',
    entry.userId || '',
    entry.action || '',
    entry.target || '',
    entry.outcome || '',
    entry.details || '',
  ].join('|');
  return crypto.createHash('sha256').update(material).digest('hex');
}

export function analyzeSourceJsonInventory(sourceDb: Record<string, any>): SourceInventoryReport {
  const collections = [
    'v17Institutions',
    'users',
    'students',
    'staff',
    'guardians',
    'studentAttendance',
    'studentMarks',
    'reportCards',
    'feeStructures',
    'studentFeeAccounts',
    'paymentRecords',
    'feeReceipts',
    'auditLogs',
    'marketListings',
    'marketOrders',
    'communityGroups',
    'communicationMessages',
    'quarantinedOperations',
  ];

  const entityCounts: Record<string, number> = {};
  const duplicateIds: Record<string, number> = {};
  const missingSchoolIdCounts: Record<string, number> = {};

  for (const col of collections) {
    const arr = Array.isArray(sourceDb[col]) ? sourceDb[col] : [];
    entityCounts[col] = arr.length;
    duplicateIds[col] = countDuplicates(arr);
    if (col !== 'v17Institutions' && col !== 'quarantinedOperations') {
      missingSchoolIdCounts[col] = arr.filter((r: any) => r && !r.schoolId).length;
    }
  }

  const studentIds = new Set(
    (Array.isArray(sourceDb.students) ? sourceDb.students : []).map((s: any) => String(s?.id || '')).filter(Boolean)
  );
  const orphanStudentRefs = (Array.isArray(sourceDb.studentAttendance) ? sourceDb.studentAttendance : []).filter(
    (a: any) => a?.studentId && !studentIds.has(String(a.studentId))
  ).length;

  const paymentClassification = {
    SCHOOL_FEES: 0,
    SCHOOL_MARKET: 0,
    SAAS_SUBSCRIPTION: 0,
    UNCLASSIFIED_EXCEPTION: 0,
    totalSettledAmount: 0,
    totalPendingAmount: 0,
  };
  for (const p of Array.isArray(sourceDb.paymentRecords) ? sourceDb.paymentRecords : []) {
    const scope = resolveTrustedLedgerScope(sourceDb, {
      schoolId: p?.schoolId || sourceDb.schoolProfile?.id || '',
      invoiceId: p?.invoiceId,
      studentId: p?.studentId,
      subscriptionId: p?.subscriptionId,
      marketOrderId: p?.marketOrderId,
      ledgerScope: p?.ledgerScope,
      paymentType: p?.paymentType,
      metadata: p?.metadata,
    });
    const bucket = scope.ok && scope.ledgerScope ? scope.ledgerScope : 'UNCLASSIFIED_EXCEPTION';
    paymentClassification[bucket] += 1;
    const amt = Number(p?.amountPaidUGX ?? p?.amount ?? 0);
    const st = String(p?.status || '').toUpperCase();
    if (['COMPLETED', 'VERIFIED_PAID', 'SETTLED', 'PAID', 'SUCCESS'].includes(st)) {
      paymentClassification.totalSettledAmount += Number.isFinite(amt) ? amt : 0;
    } else if (['PENDING', 'PROCESSING', 'CREATED'].includes(st)) {
      paymentClassification.totalPendingAmount += Number.isFinite(amt) ? amt : 0;
    }
  }

  const insts: any[] = Array.isArray(sourceDb.v17Institutions) ? sourceDb.v17Institutions : [];
  const protectedInstitutions = PROTECTED_IDS.map((pid) => {
    const found = insts.find((i: any) => i?.id === pid || i?.schoolId === pid);
    return {
      id: pid,
      present: Boolean(found),
      educationSector: found?.educationSector || null,
      operatingSector: found?.operatingSector || null,
      sectorLocked: Boolean(found?.sectorLocked === true),
    };
  });

  const logs: any[] = Array.isArray(sourceDb.auditLogs) ? sourceDb.auditLogs : [];
  const bySchoolChained = new Map<string, any[]>();
  let chainedLogs = 0;
  for (const l of logs) {
    if (typeof l?.entryHash === 'string') {
      chainedLogs++;
      const sid = String(l.schoolId || 'default');
      if (!bySchoolChained.has(sid)) bySchoolChained.set(sid, []);
      bySchoolChained.get(sid)!.push(l);
    }
  }
  let brokenLinks = 0;
  let tamperedEntries = 0;
  for (const [, list] of bySchoolChained.entries()) {
    const chrono = [...list].reverse();
    for (let i = 0; i < chrono.length; i++) {
      if (chrono[i].entryHash !== computeAuditEntryHash(chrono[i])) tamperedEntries++;
      if (i > 0 && chrono[i].prevHash !== chrono[i - 1].entryHash) brokenLinks++;
    }
  }

  return {
    entityCounts,
    duplicateIds,
    missingSchoolIdCounts,
    orphanStudentRefs,
    quarantinedCount: Array.isArray(sourceDb.quarantinedOperations) ? sourceDb.quarantinedOperations.length : 0,
    paymentClassification,
    protectedInstitutions,
    auditChainSummary: {
      totalLogs: logs.length,
      chainedLogs,
      legacyUnchainedLogs: logs.length - chainedLogs,
      brokenLinks,
      tamperedEntries,
    },
  };
}

export interface LiveSchemaAudit {
  totalPublicBaseTables: number;
  rlsEnabledTables: number;
  forceRlsTables: number;
  tenantTablesMissingForceRls: string[];
  migrationChecksumsVerified: boolean;
  appliedMigrations: string[];
  checksumMissingVersions: string[];
  checksumMismatches: Array<{ version: string; expected: string; actual: string }>;
}

/**
 * Queries real pg_catalog tables inside PostgreSQL — never uses hardcoded table counts as proof.
 */
export async function inspectActualPostgresCatalog(exec: SqlExecutor): Promise<LiveSchemaAudit> {
  const tableStats = await exec.query<{
    tablename: string;
    rowsecurity: boolean;
    relforcerowsecurity: boolean;
    has_school_id: boolean;
  }>(`
    SELECT c.relname AS tablename,
           c.relrowsecurity AS rowsecurity,
           c.relforcerowsecurity AS relforcerowsecurity,
           EXISTS (
             SELECT 1 FROM information_schema.columns ic
             WHERE ic.table_schema = 'public'
               AND ic.table_name = c.relname
               AND ic.column_name = 'school_id'
           ) AS has_school_id
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
    ORDER BY c.relname ASC
  `);

  const rows = tableStats.rows || [];
  const totalPublicBaseTables = rows.length;
  const rlsEnabledTables = rows.filter((r) => r.rowsecurity).length;
  const forceRlsTables = rows.filter((r) => r.relforcerowsecurity).length;

  // Exclude global/coordination tables that intentionally store school_id as metadata only
  const GLOBAL_EXEMPT = new Set(['ss_job_leases', 'ss_schema_migrations', 'ss_v306_migration_checksums']);
  const tenantTablesMissingForceRls = rows
    .filter((r) => r.has_school_id && !GLOBAL_EXEMPT.has(r.tablename) && !r.relforcerowsecurity)
    .map((r) => r.tablename);

  const checksums = await verifyMigrationChecksums(exec);
  const migs = await exec.query<{ version: string }>(
    `SELECT version FROM ss_schema_migrations ORDER BY version ASC`
  );

  return {
    totalPublicBaseTables,
    rlsEnabledTables,
    forceRlsTables,
    tenantTablesMissingForceRls,
    migrationChecksumsVerified: checksums.verified,
    appliedMigrations: (migs.rows || []).map((r) => r.version),
    checksumMissingVersions: checksums.missingVersions,
    checksumMismatches: checksums.mismatches,
  };
}

/**
 * Executes a full non-destructive migration rehearsal on an isolated PostgreSQL executor.
 * Never mutates the source JSON object.
 */
export async function runIsolatedMigrationRehearsal(
  exec: SqlExecutor,
  sourceDb: Record<string, any>
): Promise<{
  inventory: SourceInventoryReport;
  catalog: LiveSchemaAudit;
  targetCounts: {
    institutions: number;
    users: number;
    students: number;
    staff: number;
  };
  exceptions: Array<{ entity: string; id: string; reason: string }>;
  protectedIntactInTarget: boolean;
}> {
  const inventory = analyzeSourceJsonInventory(sourceDb);

  // 1. Run full forward-only migration chain (V22–V30.6 + V52)
  await runV306Migrations(exec);
  await runV52DistributedJobMigration(exec);

  const exceptions: Array<{ entity: string; id: string; reason: string }> = [];
  const normalizeSector = (s?: string) => {
    const up = String(s || '').toUpperCase();
    if (up === 'PRIMARY' || up === 'NURSERY' || up === 'PRIMARY_NURSERY') return 'PRIMARY';
    if (up === 'HIGHER_EDUCATION' || up === 'HIGHER_ED' || up === 'TERTIARY' || up === 'UNIVERSITY' || up === 'TVET') {
      return 'HIGHER_EDUCATION';
    }
    if (up === 'SECONDARY') return 'SECONDARY';
    return null;
  };

  // 2. Seed institutions idempotently (preserve exact sector & lock)
  const insts: any[] = Array.isArray(sourceDb.v17Institutions) ? sourceDb.v17Institutions : [];
  const validSchoolIds = new Set<string>();
  for (const inst of insts) {
    const id = String(inst?.id || inst?.schoolId || '').trim();
    const sector = normalizeSector(inst?.operatingSector || inst?.educationSector || inst?.sector);
    if (!id || !sector) {
      exceptions.push({ entity: 'institution', id: id || 'missing', reason: 'Missing ID or ambiguous sector.' });
      continue;
    }
    await exec.query(
      `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO NOTHING`,
      [id, String(inst.name || id).slice(0, 255), sector, Boolean(inst.sectorLocked)]
    );
    validSchoolIds.add(id);
  }

  // 3. Rehearse tenant-scoped users, students, staff inside withTenantContext
  const instSectorById = new Map<string, string>();
  for (const inst of insts) {
    const id = String(inst?.id || inst?.schoolId || '').trim();
    const sector = normalizeSector(inst?.operatingSector || inst?.educationSector || inst?.sector);
    if (id && sector) instSectorById.set(id, sector);
  }
  const users: any[] = Array.isArray(sourceDb.users) ? sourceDb.users : [];
  for (const u of users) {
    const sid = String(u?.schoolId || '').trim();
    const id = String(u?.id || '').trim();
    if (!id || !sid || !validSchoolIds.has(sid)) {
      exceptions.push({ entity: 'user', id: id || 'missing', reason: `Unresolved schoolId '${sid}'.` });
      continue;
    }
    const opSector = normalizeSector(u?.operatingSector || u?.educationSector) || instSectorById.get(sid) || 'SECONDARY';
    await withTenantContext(exec, sid, async (tx) => {
      await tx.query(
        `INSERT INTO ss_users (id, school_id, role_name, username, full_name, status, operating_sector)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [
          id,
          sid,
          String(u.role || 'Staff').slice(0, 128),
          String(u.username || id).slice(0, 160),
          String(u.fullName || u.username || id).slice(0, 255),
          u.active === false ? 'Inactive' : 'Active',
          opSector,
        ]
      );
    }).catch((err: any) => {
      exceptions.push({ entity: 'user', id, reason: String(err?.message || 'insert failed').slice(0, 120) });
    });
  }

  const students: any[] = Array.isArray(sourceDb.students) ? sourceDb.students : [];
  for (const s of students) {
    const sid = String(s?.schoolId || '').trim();
    const id = String(s?.id || '').trim();
    if (!id || !sid || !validSchoolIds.has(sid)) {
      exceptions.push({ entity: 'student', id: id || 'missing', reason: `Unresolved schoolId '${sid}'.` });
      continue;
    }
    await withTenantContext(exec, sid, async (tx) => {
      await tx.query(
        `INSERT INTO ss_students (id, school_id, admission_number, full_name, status)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO NOTHING`,
        [
          id,
          sid,
          s.admissionNumber ? String(s.admissionNumber).slice(0, 64) : null,
          String(s.fullName || `${s.firstName || ''} ${s.lastName || ''}`.trim() || id).slice(0, 255),
          String(s.status || 'ACTIVE').slice(0, 32),
        ]
      );
    }).catch((err: any) => {
      exceptions.push({ entity: 'student', id, reason: String(err?.message || 'insert failed').slice(0, 120) });
    });
  }

  const staff: any[] = Array.isArray(sourceDb.staff) ? sourceDb.staff : [];
  for (const st of staff) {
    const sid = String(st?.schoolId || '').trim();
    const id = String(st?.id || '').trim();
    if (!id || !sid || !validSchoolIds.has(sid)) {
      exceptions.push({ entity: 'staff', id: id || 'missing', reason: `Unresolved schoolId '${sid}'.` });
      continue;
    }
    await withTenantContext(exec, sid, async (tx) => {
      await tx.query(
        `INSERT INTO ss_staff (id, school_id, full_name, status)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO NOTHING`,
        [
          id,
          sid,
          String(st.fullName || id).slice(0, 255),
          String(st.employmentStatus || st.status || 'ACTIVE').slice(0, 32),
        ]
      );
    }).catch((err: any) => {
      exceptions.push({ entity: 'staff', id, reason: String(err?.message || 'insert failed').slice(0, 120) });
    });
  }

  // 4. Inspect real pg_catalog schema & checksums
  const catalog = await inspectActualPostgresCatalog(exec);

  // 5. Verify target counts with bypassRls for admin reconciliation audit only
  const instCountRes = await exec.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM ss_institutions`);
  const protRes = await exec.query<{ id: string; operating_sector: string; sector_locked: boolean }>(
    `SELECT id, operating_sector, sector_locked FROM ss_institutions WHERE id = ANY($1::text[])`,
    [[...PROTECTED_IDS]]
  );
  const protectedIntactInTarget =
    PROTECTED_IDS.every((pid) => {
      const src = inventory.protectedInstitutions.find((x) => x.id === pid);
      if (!src?.present) return true; // synthetic-only snapshot case
      const tgt = (protRes.rows || []).find((r) => r.id === pid);
      return Boolean(tgt && tgt.operating_sector === 'SECONDARY' && tgt.sector_locked === true);
    });

  let userCount = 0;
  let studentCount = 0;
  let staffCount = 0;
  await withTenantContext(
    exec,
    '',
    async (tx) => {
      userCount = Number((await tx.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM ss_users`)).rows[0]?.cnt || 0);
      studentCount = Number((await tx.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM ss_students`)).rows[0]?.cnt || 0);
      staffCount = Number((await tx.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM ss_staff`)).rows[0]?.cnt || 0);
    },
    { bypassRls: true }
  );

  return {
    inventory,
    catalog,
    targetCounts: {
      institutions: Number(instCountRes.rows[0]?.cnt || 0),
      users: userCount,
      students: studentCount,
      staff: staffCount,
    },
    exceptions,
    protectedIntactInTarget,
  };
}
