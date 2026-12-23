import type { SqlExecutor } from './storageEngine';
import { withTransaction } from './storageEngine';
import type { ServerDBData } from '../store';

export interface V25ReconciliationReport {
  checkedAt: string;
  sourceStudents: number;
  targetStudents: number;
  sourceGuardians: number;
  targetGuardians: number;
  sourceAdmissions: number;
  targetAdmissions: number;
  sourceAttendance: number;
  targetAttendance: number;
  sourceTimetableSlots: number;
  targetTimetableSlots: number;
  sourceFeeAccounts: number;
  targetFeeAccounts: number;
  sourcePayments: number;
  targetPayments: number;
  sourceReceipts: number;
  targetReceipts: number;
  targetAccountingEntries: number;
  targetCommunicationMessages: number;
  fkOrphanCount: number;
  crossLedgerMixCount: number;
  discrepancies: string[];
  passed: boolean;
}

export async function runV25Reconciliation(
  exec: SqlExecutor,
  db: ServerDBData
): Promise<V25ReconciliationReport> {
  const discrepancies: string[] = [];

  return withTransaction(exec, async (tx) => {
    await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);

    const countOf = async (table: string) => {
      const r = await tx.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM ${table}`);
      return Number(r.rows[0]?.cnt || 0);
    };

    const targetStudents = await countOf('ss_students');
    const targetGuardians = await countOf('ss_guardians');
    const targetAdmissions = await countOf('ss_admissions');
    const targetAttendance = await countOf('ss_student_attendance');
    const targetTimetableSlots = await countOf('ss_timetable_slots');
    const targetFeeAccounts = await countOf('ss_student_fee_accounts');
    const targetPayments = await countOf('ss_payment_records');
    const targetReceipts = await countOf('ss_fee_receipts');
    const targetAccountingEntries = await countOf('ss_accounting_entries');
    const targetCommunicationMessages = await countOf('ss_communication_messages');

    const sourceStudents = (db.students || []).length;
    const sourceGuardians = (db.guardians || []).length;
    const sourceAdmissions = (db.admissions || []).length;
    const sourceAttendance = (db.studentAttendance || []).length;
    const sourceTimetableSlots = (db.timetableSlots || []).length;
    const sourceFeeAccounts = (db.studentFeeAccounts || []).length;
    const sourcePayments = (db.paymentRecords || []).length;
    const sourceReceipts = (db.feeReceipts || []).length;

    const checks: Array<[string, number, number]> = [
      ['students', sourceStudents, targetStudents],
      ['guardians', sourceGuardians, targetGuardians],
      ['admissions', sourceAdmissions, targetAdmissions],
      ['attendance', sourceAttendance, targetAttendance],
      ['timetableSlots', sourceTimetableSlots, targetTimetableSlots],
      ['feeAccounts', sourceFeeAccounts, targetFeeAccounts],
      ['payments', sourcePayments, targetPayments],
      ['receipts', sourceReceipts, targetReceipts],
    ];
    for (const [label, s, t] of checks) {
      if (s !== t) discrepancies.push(`${label} mismatch: source=${s}, target=${t}`);
    }

    const orphanRes = await tx.query<{ cnt: string }>(`
      SELECT (
        (SELECT COUNT(*) FROM ss_student_guardians sg LEFT JOIN ss_students s ON s.id = sg.student_id WHERE s.id IS NULL) +
        (SELECT COUNT(*) FROM ss_student_attendance a LEFT JOIN ss_students s ON s.id = a.student_id WHERE s.id IS NULL) +
        (SELECT COUNT(*) FROM ss_digital_id_cards c LEFT JOIN ss_students s ON s.id = c.student_id WHERE s.id IS NULL)
      )::text AS cnt
    `);
    const fkOrphanCount = Number(orphanRes.rows[0]?.cnt || 0);
    if (fkOrphanCount > 0) discrepancies.push(`fkOrphanCount=${fkOrphanCount}`);

    const mixRes = await tx.query<{ cnt: string }>(`
      SELECT COUNT(*)::text AS cnt FROM ss_accounting_entries
      WHERE ledger_scope NOT IN ('SCHOOL_FEES', 'PLATFORM_SUBSCRIPTION')
    `);
    const crossLedgerMixCount = Number(mixRes.rows[0]?.cnt || 0);
    if (crossLedgerMixCount > 0) discrepancies.push(`crossLedgerMixCount=${crossLedgerMixCount}`);

    return {
      checkedAt: new Date().toISOString(),
      sourceStudents,
      targetStudents,
      sourceGuardians,
      targetGuardians,
      sourceAdmissions,
      targetAdmissions,
      sourceAttendance,
      targetAttendance,
      sourceTimetableSlots,
      targetTimetableSlots,
      sourceFeeAccounts,
      targetFeeAccounts,
      sourcePayments,
      targetPayments,
      sourceReceipts,
      targetReceipts,
      targetAccountingEntries,
      targetCommunicationMessages,
      fkOrphanCount,
      crossLedgerMixCount,
      discrepancies,
      passed: discrepancies.length === 0,
    };
  });
}
