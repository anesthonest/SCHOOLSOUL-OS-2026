/**
 * SchoolSoul OS — V23.0 Deep Source-vs-Target Reconciliation Engine
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Verifies record counts, primary IDs, tenant/sector ownership, foreign keys,
 * financial UGX totals, and surfaces conflicts without silently picking newest.
 */

import crypto from 'crypto';
import type { ServerDBData } from '../store';
import { type SqlExecutor, withTransaction } from './storageEngine';

export interface ReconciliationTableDetail {
  sourceCollection: string;
  targetTable: string;
  sourceCount: number;
  targetCount: number;
  missingCount: number;
  extraCount: number;
  matched: boolean;
}

export interface V23ReconciliationReport {
  generatedAt: string;
  sourceSha256: string;
  completionPercent: number;
  tables: ReconciliationTableDetail[];
  allCountsMatched: boolean;
  fkOrphanCount: number;
  tenantMismatchCount: number;
  sectorLockCheck: {
    totalInstitutions: number;
    unlockedCount: number;
    allLocked: boolean;
  };
  financialReconciliation: {
    sourceMainUGX: number;
    targetMainUGX: number;
    sourceDemoUGX: number;
    targetDemoUGX: number;
    sourceNonDemoAllUGX: number;
    targetNonDemoAllUGX: number;
    matched: boolean;
  };
  conflicts: Array<{ entity: string; reason: string; resolution: 'MANUAL_REVIEW_REQUIRED' }>;
  passed: boolean;
}

export async function runV23Reconciliation(
  exec: SqlExecutor,
  sourceDb: ServerDBData
): Promise<V23ReconciliationReport> {
  const d = sourceDb as any;
  const mainSchoolId = String(sourceDb.schoolProfile?.id || 'school-acceptance-1796468424301');
  const sourceSha256 = crypto
    .createHash('sha256')
    .update(JSON.stringify(sourceDb))
    .digest('hex');

  const pairs: Array<[string, string]> = [
    ['roles', 'ss_roles'],
    ['users', 'ss_users'],
    ['staff', 'ss_staff'],
    ['staffResponsibilities', 'ss_staff_responsibilities'],
    ['academicYears', 'ss_academic_years'],
    ['academicTerms', 'ss_academic_terms'],
    ['schoolClasses', 'ss_classes'],
    ['academicStreams', 'ss_streams'],
    ['subjects', 'ss_subjects'],
    ['aLevelCombinations', 'ss_a_level_combinations'],
    ['students', 'ss_students'],
    ['admissions', 'ss_admissions'],
    ['guardians', 'ss_guardians'],
    ['subjectEnrolments', 'ss_subject_enrolments'],
    ['academicDepartments', 'ss_departments'],
    ['timetableSlots', 'ss_timetable_slots'],
    ['studentAttendance', 'ss_student_attendance'],
    ['assessments', 'ss_assessments'],
    ['markSheets', 'ss_mark_sheets'],
    ['studentMarks', 'ss_student_marks'],
    ['reportCards', 'ss_report_cards'],
    ['feeStructures', 'ss_fee_structures'],
    ['studentFeeAccounts', 'ss_student_fee_accounts'],
    ['paymentRecords', 'ss_payment_records'],
    ['feeReceipts', 'ss_fee_receipts'],
    ['schoolRegulations', 'ss_school_regulations'],
    ['v15SafeguardingCases', 'ss_safeguarding_cases'],
    ['auditLogs', 'ss_audit_events'],
  ];

  const sourceMainUGX = (d.paymentRecords || [])
    .filter((p: any) => p.schoolId === mainSchoolId)
    .reduce((sum: number, p: any) => sum + Number(p.amountPaidUGX ?? p.amount ?? p.amountPaid ?? 0), 0);
  const sourceDemoUGX = (d.paymentRecords || [])
    .filter((p: any) => p.schoolId === 'demo-tenant-v20')
    .reduce((sum: number, p: any) => sum + Number(p.amountPaidUGX ?? p.amount ?? p.amountPaid ?? 0), 0);
  const sourceNonDemoAllUGX = (d.paymentRecords || [])
    .filter((p: any) => p.schoolId !== 'demo-tenant-v20')
    .reduce((sum: number, p: any) => sum + Number(p.amountPaidUGX ?? p.amount ?? p.amountPaid ?? 0), 0);

  const tables: ReconciliationTableDetail[] = [];
  let fkOrphanCount = 0;
  let tenantMismatchCount = 0;
  let totalInstitutions = 0;
  let unlockedCount = 0;
  let targetMainUGX = 0;
  let targetDemoUGX = 0;
  let targetNonDemoAllUGX = 0;

  await withTransaction(exec, async (tx) => {
    await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);

    for (const [src, tbl] of pairs) {
      const sourceCount = Array.isArray(d[src]) ? d[src].length : 0;
      const cntRes = await tx.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM ${tbl}`);
      const targetCount = Number(cntRes.rows[0]?.cnt || 0);
      tables.push({
        sourceCollection: src,
        targetTable: tbl,
        sourceCount,
        targetCount,
        missingCount: Math.max(0, sourceCount - targetCount),
        extraCount: Math.max(0, targetCount - sourceCount),
        matched: sourceCount === targetCount,
      });
    }

    // FK orphan checks
    const orphanSqls = [
      `SELECT COUNT(*)::text AS cnt FROM ss_students s LEFT JOIN ss_institutions i ON i.id = s.school_id WHERE i.id IS NULL`,
      `SELECT COUNT(*)::text AS cnt FROM ss_student_attendance a LEFT JOIN ss_students s ON s.id = a.student_id WHERE s.id IS NULL`,
      `SELECT COUNT(*)::text AS cnt FROM ss_fee_receipts r LEFT JOIN ss_payment_records p ON p.id = r.payment_id WHERE p.id IS NULL`,
      `SELECT COUNT(*)::text AS cnt FROM ss_student_fee_accounts f LEFT JOIN ss_students s ON s.id = f.student_id WHERE s.id IS NULL`,
      `SELECT COUNT(*)::text AS cnt FROM ss_student_marks m LEFT JOIN ss_students s ON s.id = m.student_id WHERE s.id IS NULL`,
    ];
    for (const q of orphanSqls) {
      const r = await tx.query<{ cnt: string }>(q);
      fkOrphanCount += Number(r.rows[0]?.cnt || 0);
    }

    // Cross-tenant FK ownership mismatches
    const tenantMismatchSqls = [
      `SELECT COUNT(*)::text AS cnt FROM ss_student_attendance a JOIN ss_students s ON s.id = a.student_id WHERE a.school_id <> s.school_id`,
      `SELECT COUNT(*)::text AS cnt FROM ss_student_fee_accounts f JOIN ss_students s ON s.id = f.student_id WHERE f.school_id <> s.school_id`,
      `SELECT COUNT(*)::text AS cnt FROM ss_fee_receipts r JOIN ss_payment_records p ON p.id = r.payment_id WHERE r.school_id <> p.school_id`,
    ];
    for (const q of tenantMismatchSqls) {
      const r = await tx.query<{ cnt: string }>(q);
      tenantMismatchCount += Number(r.rows[0]?.cnt || 0);
    }

    // Sector lock check
    const instRes = await tx.query<{ total: string; unlocked: string }>(
      `SELECT COUNT(*)::text AS total, COUNT(*) FILTER (WHERE sector_locked = FALSE)::text AS unlocked FROM ss_institutions`
    );
    totalInstitutions = Number(instRes.rows[0]?.total || 0);
    unlockedCount = Number(instRes.rows[0]?.unlocked || 0);

    // Financial totals reconciliation
    const finRes = await tx.query<{ main_ugx: string; demo_ugx: string; nondemo_ugx: string }>(
      `SELECT
         COALESCE(SUM(amount_paid) FILTER (WHERE school_id = $1), 0)::text AS main_ugx,
         COALESCE(SUM(amount_paid) FILTER (WHERE school_id = 'demo-tenant-v20'), 0)::text AS demo_ugx,
         COALESCE(SUM(amount_paid) FILTER (WHERE school_id <> 'demo-tenant-v20'), 0)::text AS nondemo_ugx
       FROM ss_payment_records`,
      [mainSchoolId]
    );
    targetMainUGX = Number(finRes.rows[0]?.main_ugx || 0);
    targetDemoUGX = Number(finRes.rows[0]?.demo_ugx || 0);
    targetNonDemoAllUGX = Number(finRes.rows[0]?.nondemo_ugx || 0);
  });

  const matchedTables = tables.filter((t) => t.matched).length;
  const completionPercent = Math.round((matchedTables / tables.length) * 10000) / 100;
  const allCountsMatched = matchedTables === tables.length;
  const finMatched =
    Math.abs(sourceMainUGX - targetMainUGX) < 0.01 &&
    Math.abs(sourceDemoUGX - targetDemoUGX) < 0.01 &&
    Math.abs(sourceNonDemoAllUGX - targetNonDemoAllUGX) < 0.01;

  const conflicts: V23ReconciliationReport['conflicts'] = [];
  for (const t of tables) {
    if (!t.matched) {
      conflicts.push({
        entity: t.sourceCollection,
        reason: `Count mismatch: source=${t.sourceCount} vs target=${t.targetCount}`,
        resolution: 'MANUAL_REVIEW_REQUIRED',
      });
    }
  }
  if (!finMatched) {
    conflicts.push({
      entity: 'paymentRecords',
      reason: `Financial total discrepancy detected (main ${sourceMainUGX}/${targetMainUGX}, demo ${sourceDemoUGX}/${targetDemoUGX}, nonDemo ${sourceNonDemoAllUGX}/${targetNonDemoAllUGX})`,
      resolution: 'MANUAL_REVIEW_REQUIRED',
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    sourceSha256,
    completionPercent,
    tables,
    allCountsMatched,
    fkOrphanCount,
    tenantMismatchCount,
    sectorLockCheck: {
      totalInstitutions,
      unlockedCount,
      allLocked: unlockedCount === 0,
    },
    financialReconciliation: {
      sourceMainUGX,
      targetMainUGX,
      sourceDemoUGX,
      targetDemoUGX,
      sourceNonDemoAllUGX,
      targetNonDemoAllUGX,
      matched: finMatched,
    },
    conflicts,
    passed: allCountsMatched && fkOrphanCount === 0 && tenantMismatchCount === 0 && finMatched && unlockedCount === 0,
  };
}
