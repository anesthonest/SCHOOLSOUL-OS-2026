/**
 * SchoolSoul OS — V22.0 Transactional PostgreSQL Repositories
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Implements ACID multi-step workflows inside parameterized transactions with
 * PostgreSQL Row-Level Security tenant scoping (app.current_school_id).
 */

import crypto from 'crypto';
import { type SqlExecutor, withTenantContext, withTransaction } from './storageEngine';

export async function registerStudentWithGuardianTx(
  exec: SqlExecutor,
  params: {
    schoolId: string;
    studentId: string;
    admissionNumber: string;
    studentName: string;
    classGrade: string;
    stream?: string;
    guardianId: string;
    guardianName: string;
    guardianPhone: string;
    relationship?: string;
  }
): Promise<{ studentId: string; guardianId: string; linked: boolean }> {
  return withTenantContext(exec, params.schoolId, async (tx) => {
    await tx.query(
      `INSERT INTO ss_students (id, school_id, admission_number, full_name, class_grade, stream, status)
       VALUES ($1,$2,$3,$4,$5,$6,'Active')`,
      [
        params.studentId,
        params.schoolId,
        params.admissionNumber,
        params.studentName,
        params.classGrade,
        params.stream || 'Main',
      ]
    );
    await tx.query(
      `INSERT INTO ss_guardians (id, school_id, full_name, phone_number, relationship)
       VALUES ($1,$2,$3,$4,$5)`,
      [
        params.guardianId,
        params.schoolId,
        params.guardianName,
        params.guardianPhone,
        params.relationship || 'Parent',
      ]
    );
    await tx.query(
      `INSERT INTO ss_student_guardians (school_id, student_id, guardian_id, is_primary)
       VALUES ($1,$2,$3,TRUE)`,
      [params.schoolId, params.studentId, params.guardianId]
    );
    await tx.query(
      `INSERT INTO ss_audit_events (id, school_id, action, details)
       VALUES ($1,$2,'STUDENT_GUARDIAN_REGISTERED',$3)`,
      [
        `aud-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        params.schoolId,
        `Registered student ${params.studentId} with guardian ${params.guardianId}`,
      ]
    );
    return { studentId: params.studentId, guardianId: params.guardianId, linked: true };
  });
}

export async function recordAttendanceBatchTx(
  exec: SqlExecutor,
  schoolId: string,
  entries: Array<{
    id: string;
    studentId: string;
    attendanceDate: string;
    session?: string;
    status: string;
    classGrade?: string;
  }>
): Promise<{ inserted: number }> {
  return withTenantContext(exec, schoolId, async (tx) => {
    let inserted = 0;
    for (const e of entries) {
      await tx.query(
        `INSERT INTO ss_student_attendance (id, school_id, student_id, attendance_date, session, status, class_grade)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          e.id,
          schoolId,
          e.studentId,
          e.attendanceDate,
          e.session || 'Morning',
          e.status,
          e.classGrade || null,
        ]
      );
      inserted++;
    }
    return { inserted };
  });
}

export async function recordFeePaymentAndReceiptTx(
  exec: SqlExecutor,
  params: {
    schoolId: string;
    paymentId: string;
    receiptId: string;
    receiptNumber: string;
    studentId: string;
    feeAccountId: string;
    amount: number;
    currencyCode?: string;
    paymentMethod: string;
    idempotencyKey?: string;
    transactionReference?: string;
    /** Strictly for ACID rollback verification tests */
    simulateReceiptFailure?: boolean;
  }
): Promise<{ paymentId: string; receiptId: string; newBalance: number }> {
  return withTenantContext(exec, params.schoolId, async (tx) => {
    await tx.query(
      `INSERT INTO ss_payment_records (
        id, school_id, student_id, amount_paid, currency_code, payment_method,
        transaction_reference, idempotency_key, status, ledger_category
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Completed','SCHOOL_FEES')`,
      [
        params.paymentId,
        params.schoolId,
        params.studentId,
        params.amount,
        params.currencyCode || 'UGX',
        params.paymentMethod,
        params.transactionReference || null,
        params.idempotencyKey || null,
      ]
    );

    if (params.simulateReceiptFailure) {
      throw new Error('SIMULATED_MID_TRANSACTION_FAILURE');
    }

    await tx.query(
      `INSERT INTO ss_fee_receipts (
        id, school_id, payment_id, student_id, receipt_number, amount_paid, currency_code
      ) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        params.receiptId,
        params.schoolId,
        params.paymentId,
        params.studentId,
        params.receiptNumber,
        params.amount,
        params.currencyCode || 'UGX',
      ]
    );

    const upd = await tx.query<{ outstanding_balance: string }>(
      `UPDATE ss_student_fee_accounts
       SET total_paid = total_paid + $1,
           outstanding_balance = total_billed - (total_paid + $1),
           updated_at = NOW()
       WHERE id = $2 AND school_id = $3
       RETURNING outstanding_balance::text`,
      [params.amount, params.feeAccountId, params.schoolId]
    );
    const newBalance = Number(upd.rows[0]?.outstanding_balance ?? 0);

    await tx.query(
      `INSERT INTO ss_audit_events (id, school_id, action, details)
       VALUES ($1,$2,'FEE_PAYMENT_RECORDED',$3)`,
      [
        `aud-pay-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        params.schoolId,
        `Payment ${params.paymentId} (${params.amount} ${params.currencyCode || 'UGX'}) receipt ${params.receiptNumber}`,
      ]
    );

    return { paymentId: params.paymentId, receiptId: params.receiptId, newBalance };
  });
}

export async function reversePaymentTx(
  exec: SqlExecutor,
  params: {
    schoolId: string;
    originalPaymentId: string;
    reversalPaymentId: string;
    feeAccountId: string;
    reason: string;
  }
): Promise<{ reversed: true; reversalPaymentId: string }> {
  return withTenantContext(exec, params.schoolId, async (tx) => {
    const origRes = await tx.query<{
      amount_paid: string;
      student_id: string;
      currency_code: string;
      status: string;
    }>(
      `SELECT amount_paid::text, student_id, currency_code, status
       FROM ss_payment_records WHERE id = $1 AND school_id = $2`,
      [params.originalPaymentId, params.schoolId]
    );
    const orig = origRes.rows[0];
    if (!orig) throw new Error('ORIGINAL_PAYMENT_NOT_FOUND');
    if (orig.status === 'Reversed') throw new Error('PAYMENT_ALREADY_REVERSED');

    const amount = Number(orig.amount_paid);

    await tx.query(
      `INSERT INTO ss_payment_records (
        id, school_id, student_id, amount_paid, currency_code, payment_method,
        status, ledger_category, metadata
      ) VALUES ($1,$2,$3,$4,$5,'REVERSAL','Completed','REVERSAL',$6::jsonb)`,
      [
        params.reversalPaymentId,
        params.schoolId,
        orig.student_id,
        amount,
        orig.currency_code,
        JSON.stringify({ reversesPaymentId: params.originalPaymentId, reason: params.reason }),
      ]
    );

    await tx.query(
      `UPDATE ss_payment_records
       SET status = 'Reversed', reversed_by_payment_id = $1
       WHERE id = $2 AND school_id = $3`,
      [params.reversalPaymentId, params.originalPaymentId, params.schoolId]
    );

    await tx.query(
      `UPDATE ss_student_fee_accounts
       SET total_paid = GREATEST(0, total_paid - $1),
           outstanding_balance = total_billed - GREATEST(0, total_paid - $1),
           updated_at = NOW()
       WHERE id = $2 AND school_id = $3`,
      [amount, params.feeAccountId, params.schoolId]
    );

    await tx.query(
      `INSERT INTO ss_audit_events (id, school_id, action, details)
       VALUES ($1,$2,'FEE_PAYMENT_REVERSED',$3)`,
      [
        `aud-rev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        params.schoolId,
        `Reversed ${params.originalPaymentId} via ${params.reversalPaymentId}: ${params.reason}`,
      ]
    );

    return { reversed: true, reversalPaymentId: params.reversalPaymentId };
  });
}

export async function registerCourseTx(
  exec: SqlExecutor,
  params: {
    schoolId: string;
    id: string;
    studentId: string;
    courseId: string;
    academicYear: string;
    semester: string;
  }
): Promise<{ registrationId: string }> {
  return withTenantContext(exec, params.schoolId, async (tx) => {
    await tx.query(
      `INSERT INTO ss_course_registrations (id, school_id, student_id, course_id, academic_year, semester, status)
       VALUES ($1,$2,$3,$4,$5,$6,'Registered')`,
      [params.id, params.schoolId, params.studentId, params.courseId, params.academicYear, params.semester]
    );
    return { registrationId: params.id };
  });
}

export async function approveRegulationTx(
  exec: SqlExecutor,
  params: {
    schoolId: string;
    regulationId: string;
    approverUserId: string;
  }
): Promise<{ regulationId: string; status: string }> {
  return withTenantContext(exec, params.schoolId, async (tx) => {
    await tx.query(
      `UPDATE ss_school_regulations
       SET status = 'APPROVED', approved_by_user_id = $1
       WHERE id = $2 AND school_id = $3`,
      [params.approverUserId, params.regulationId, params.schoolId]
    );
    return { regulationId: params.regulationId, status: 'APPROVED' };
  });
}

const BACKUP_TABLES_ORDER = [
  'ss_institutions',
  'ss_roles',
  'ss_users',
  'ss_staff',
  'ss_staff_responsibilities',
  'ss_academic_years',
  'ss_academic_terms',
  'ss_classes',
  'ss_streams',
  'ss_subjects',
  'ss_a_level_combinations',
  'ss_students',
  'ss_admissions',
  'ss_guardians',
  'ss_student_guardians',
  'ss_subject_enrolments',
  'ss_faculties',
  'ss_departments',
  'ss_programmes',
  'ss_courses',
  'ss_course_registrations',
  'ss_timetable_slots',
  'ss_student_attendance',
  'ss_assessments',
  'ss_mark_sheets',
  'ss_student_marks',
  'ss_report_cards',
  'ss_fee_structures',
  'ss_student_fee_accounts',
  'ss_payment_records',
  'ss_fee_receipts',
  'ss_school_regulations',
  'ss_safeguarding_cases',
  'ss_audit_events',
] as const;

export interface RelationalBackupSnapshot {
  createdAt: string;
  sha256: string;
  tableCounts: Record<string, number>;
  tables: Record<string, any[]>;
}

export async function exportRelationalBackupSnapshot(
  exec: SqlExecutor
): Promise<RelationalBackupSnapshot> {
  const tables: Record<string, any[]> = {};
  const tableCounts: Record<string, number> = {};

  await withTransaction(exec, async (tx) => {
    await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
    for (const tbl of BACKUP_TABLES_ORDER) {
      const res = await tx.query(`SELECT * FROM ${tbl}`);
      tables[tbl] = res.rows;
      tableCounts[tbl] = res.rows.length;
    }
  });

  const sha256 = crypto
    .createHash('sha256')
    .update(JSON.stringify(tables))
    .digest('hex');

  return {
    createdAt: new Date().toISOString(),
    sha256,
    tableCounts,
    tables,
  };
}

export async function restoreRelationalBackupSnapshotTx(
  exec: SqlExecutor,
  snapshot: RelationalBackupSnapshot
): Promise<{
  checksumVerified: boolean;
  restoredCounts: Record<string, number>;
  allMatched: boolean;
}> {
  const computed = crypto
    .createHash('sha256')
    .update(JSON.stringify(snapshot.tables))
    .digest('hex');
  if (computed !== snapshot.sha256) {
    throw new Error('BACKUP_CHECKSUM_MISMATCH: Snapshot integrity verification failed.');
  }

  const restoredCounts: Record<string, number> = {};
  await withTransaction(exec, async (tx) => {
    await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
    for (const tbl of BACKUP_TABLES_ORDER) {
      const rows = snapshot.tables[tbl] || [];
      for (const row of rows) {
        const cols = Object.keys(row);
        if (cols.length === 0) continue;
        const vals = cols.map((c) => {
          const v = row[c];
          if (v !== null && typeof v === 'object' && !(v instanceof Date)) {
            return JSON.stringify(v);
          }
          if (v instanceof Date) {
            return v.toISOString();
          }
          return v;
        });
        const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(',');
        await tx.query(
          `INSERT INTO ${tbl} (${cols.join(',')}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`,
          vals
        );
      }
      const cntRes = await tx.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM ${tbl}`);
      restoredCounts[tbl] = Number(cntRes.rows[0]?.cnt || 0);
    }
  });

  const allMatched = BACKUP_TABLES_ORDER.every(
    (tbl) => (restoredCounts[tbl] || 0) === (snapshot.tableCounts[tbl] || 0)
  );
  return { checksumVerified: true, restoredCounts, allMatched };
}
