import type { SqlExecutor } from './storageEngine';
import { withTransaction } from './storageEngine';
import { runV25Reconciliation, type V25ReconciliationReport } from './v25Reconciliation';
import type { ServerDBData } from '../store';

export interface V26ReconciliationReport extends V25ReconciliationReport {
  v26Tables: {
    gradingScales: number;
    pleReadinessRecords: number;
    transcripts: number;
    tvetAssessments: number;
    timetableVersions: number;
    chartOfAccounts: number;
    financialPeriods: number;
    bankReconciliations: number;
  };
  academicCounts: {
    sourceSubjects: number;
    targetSubjects: number;
    sourceAssessments: number;
    targetAssessments: number;
    sourceMarkSheets: number;
    targetMarkSheets: number;
    sourceStudentMarks: number;
    targetStudentMarks: number;
    sourceReportCards: number;
    targetReportCards: number;
  };
  v26Discrepancies: string[];
  v26Passed: boolean;
}

export async function runV26Reconciliation(exec: SqlExecutor, db: ServerDBData): Promise<V26ReconciliationReport> {
  const base = await runV25Reconciliation(exec, db);
  const count = async (tx: SqlExecutor, sql: string) => Number((await tx.query<{ cnt: string }>(sql)).rows[0]?.cnt || 0);

  return withTransaction(exec, async (tx) => {
    await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);

    const v26Tables = {
      gradingScales: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_grading_scales`),
      pleReadinessRecords: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_ple_readiness_records`),
      transcripts: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_transcripts`),
      tvetAssessments: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_tvet_assessments`),
      timetableVersions: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_timetable_versions`),
      chartOfAccounts: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_chart_of_accounts`),
      financialPeriods: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_financial_periods`),
      bankReconciliations: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_bank_reconciliations`),
    };

    const academicCounts = {
      sourceSubjects: (db.subjects || []).length,
      targetSubjects: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_subjects`),
      sourceAssessments: (db.assessments || []).length,
      targetAssessments: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_assessments`),
      sourceMarkSheets: (db.markSheets || []).length,
      targetMarkSheets: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_mark_sheets`),
      sourceStudentMarks: (db.studentMarks || []).length,
      targetStudentMarks: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_student_marks`),
      sourceReportCards: (db.reportCards || []).length,
      targetReportCards: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_report_cards`),
    };

    const v26Discrepancies = [...base.discrepancies];
    if (academicCounts.sourceSubjects !== academicCounts.targetSubjects) {
      v26Discrepancies.push(`Subjects mismatch: source=${academicCounts.sourceSubjects}, target=${academicCounts.targetSubjects}`);
    }
    if (academicCounts.sourceAssessments !== academicCounts.targetAssessments) {
      v26Discrepancies.push(`Assessments mismatch: source=${academicCounts.sourceAssessments}, target=${academicCounts.targetAssessments}`);
    }
    if (academicCounts.sourceMarkSheets !== academicCounts.targetMarkSheets) {
      v26Discrepancies.push(`MarkSheets mismatch: source=${academicCounts.sourceMarkSheets}, target=${academicCounts.targetMarkSheets}`);
    }
    if (academicCounts.sourceStudentMarks !== academicCounts.targetStudentMarks) {
      v26Discrepancies.push(`StudentMarks mismatch: source=${academicCounts.sourceStudentMarks}, target=${academicCounts.targetStudentMarks}`);
    }
    if (academicCounts.sourceReportCards !== academicCounts.targetReportCards) {
      v26Discrepancies.push(`ReportCards mismatch: source=${academicCounts.sourceReportCards}, target=${academicCounts.targetReportCards}`);
    }

    return {
      ...base,
      v26Tables,
      academicCounts,
      v26Discrepancies,
      v26Passed: base.passed && v26Discrepancies.length === 0,
    };
  });
}
