import type { SqlExecutor } from './storageEngine';
import { withTransaction } from './storageEngine';
import { migrateV25DataToPostgres } from './v25Migrator';
import type { ServerDBData } from '../store';

export interface V26MigrationDataResult {
  version: string;
  migratedGradingScales: number;
  migratedPleRecords: number;
  migratedTranscripts: number;
  migratedTvetAssessments: number;
  migratedTimetableVersions: number;
  migratedAccounts: number;
  migratedPeriods: number;
  migratedReconciliations: number;
}

export async function migrateV26DataToPostgres(
  exec: SqlExecutor,
  db: ServerDBData
): Promise<V26MigrationDataResult> {
  await migrateV25DataToPostgres(exec, db);

  let migratedGradingScales = 0;
  let migratedPleRecords = 0;
  let migratedTranscripts = 0;
  let migratedTvetAssessments = 0;
  let migratedTimetableVersions = 0;
  let migratedAccounts = 0;
  let migratedPeriods = 0;
  let migratedReconciliations = 0;

  await withTransaction(exec, async (tx) => {
    await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);

    for (const gs of (db as any).v26GradingScales || []) {
      await tx.query(
        `INSERT INTO ss_grading_scales (id, school_id, name, sector, scale_type, max_gpa, boundaries, ranking_enabled, tie_policy, is_default)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
        [gs.id, gs.schoolId, gs.name, gs.sector || 'SECONDARY', gs.scaleType || 'NUMERIC_PERCENT', gs.maxGpa ?? null, JSON.stringify(gs.boundaries || []), Boolean(gs.rankingEnabled ?? true), gs.tiePolicy || 'COMPETITION_1224', Boolean(gs.isDefault)]
      );
      migratedGradingScales++;
    }

    for (const ple of (db as any).v26PleReadinessRecords || []) {
      await tx.query(
        `INSERT INTO ss_ple_readiness_records (id, school_id, student_id, academic_year, term, subject_scores, practice_aggregate, readiness_band, data_source, teacher_notes)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,'INTERNAL_PRACTICE_ONLY',$9) ON CONFLICT (id) DO NOTHING`,
        [ple.id, ple.schoolId, ple.studentId, ple.academicYear || '2026', ple.term || 'Term I', JSON.stringify(ple.subjectScores || {}), ple.practiceAggregate ?? null, ple.readinessBand || 'DEVELOPING', ple.teacherNotes || '']
      );
      migratedPleRecords++;
    }

    for (const tr of (db as any).v26Transcripts || []) {
      const genBy = tr.generatedByUserId || 'registrar';
      const appBy = tr.approvedByUserId && tr.approvedByUserId !== genBy ? tr.approvedByUserId : null;
      await tx.query(
        `INSERT INTO ss_transcripts (id, school_id, student_id, programme_id, reference_number, verification_hash, status, gpa, cgpa, max_scale_gpa, credits_earned, academic_standing, snapshot_payload, generated_by_user_id, approved_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15) ON CONFLICT (id) DO NOTHING`,
        [tr.id, tr.schoolId, tr.studentId, tr.programmeId || null, tr.referenceNumber, tr.verificationHash, tr.status || 'DRAFT', tr.gpa ?? null, tr.cgpa ?? null, tr.maxScaleGpa ?? null, tr.creditsEarned ?? 0, tr.academicStanding || 'GOOD_STANDING', JSON.stringify(tr.snapshotPayload || {}), genBy, appBy]
      );
      migratedTranscripts++;
    }

    for (const tv of (db as any).v26TvetAssessments || []) {
      await tx.query(
        `INSERT INTO ss_tvet_assessments (id, school_id, student_id, assessment_type, module_or_unit, competency_status, equipment_used, supervisor_name, supervisor_evaluation, assessed_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::date) ON CONFLICT (id) DO NOTHING`,
        [tv.id, tv.schoolId, tv.studentId, tv.assessmentType || 'PRACTICAL', tv.moduleOrUnit, tv.competencyStatus || 'IN_PROGRESS', tv.equipmentUsed || '', tv.supervisorName || '', tv.supervisorEvaluation || '', tv.assessedDate || '2026-01-01']
      );
      migratedTvetAssessments++;
    }

    for (const tvv of (db as any).v26TimetableVersions || []) {
      await tx.query(
        `INSERT INTO ss_timetable_versions (id, school_id, version_label, academic_year, period_label, solver_engine, conflict_count, status, slots_snapshot)
         VALUES ($1,$2,$3,$4,$5,'CONSTRAINT_SOLVER_DETERMINISTIC',$6,$7,$8::jsonb) ON CONFLICT (id) DO NOTHING`,
        [tvv.id, tvv.schoolId, tvv.versionLabel, tvv.academicYear || '', tvv.periodLabel || '', tvv.conflictCount || 0, tvv.status || 'PUBLISHED', JSON.stringify(tvv.slotsSnapshot || [])]
      );
      migratedTimetableVersions++;
    }

    for (const coa of (db as any).v26ChartOfAccounts || []) {
      await tx.query(
        `INSERT INTO ss_chart_of_accounts (id, school_id, ledger_scope, account_code, account_name, account_type)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
        [coa.id, coa.schoolId, coa.ledgerScope || 'SCHOOL_FEES', coa.accountCode, coa.accountName, coa.accountType]
      );
      migratedAccounts++;
    }

    for (const fp of (db as any).v26FinancialPeriods || []) {
      await tx.query(
        `INSERT INTO ss_financial_periods (id, school_id, period_label, start_date, end_date, accounting_basis, status)
         VALUES ($1,$2,$3,$4::date,$5::date,$6,$7) ON CONFLICT (id) DO NOTHING`,
        [fp.id, fp.schoolId, fp.periodLabel, fp.startDate, fp.endDate, fp.accountingBasis || 'ACCRUAL', fp.status || 'OPEN']
      );
      migratedPeriods++;
    }

    for (const br of (db as any).v26BankReconciliations || []) {
      await tx.query(
        `INSERT INTO ss_bank_reconciliations (id, school_id, ledger_scope, account_label, statement_date, statement_balance, cashbook_balance, variance, status)
         VALUES ($1,$2,$3,$4,$5::date,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
        [br.id, br.schoolId, br.ledgerScope || 'SCHOOL_FEES', br.accountLabel, br.statementDate, br.statementBalance, br.cashbookBalance, br.variance, br.status || 'DRAFT']
      );
      migratedReconciliations++;
    }
  });

  return {
    version: '2026.26.0',
    migratedGradingScales,
    migratedPleRecords,
    migratedTranscripts,
    migratedTvetAssessments,
    migratedTimetableVersions,
    migratedAccounts,
    migratedPeriods,
    migratedReconciliations,
  };
}
