/**
 * SchoolSoul OS — V26.0 Tenant-Scoped PostgreSQL Repositories
 * Covers Grading Scales, PLE Readiness, Official Transcripts (w/ SoD), TVET Assessments,
 * Timetable Versions, Chart of Accounts, Financial Periods (Open/Close/Reopen),
 * Period-Guarded Double-Entry Journals, and Bank Reconciliations.
 */

import crypto from 'crypto';
import type { SqlExecutor } from './storageEngine';
import { withTenantContext } from './storageEngine';
import {
  computeFinancialStatements,
  type GradingScaleConfig,
  type JournalLineInput,
} from '../../services/v26AcademicFinanceEngine';

function safeJson(val: any): string {
  return JSON.stringify(val ?? {});
}

export const v26AcademicRepo = {
  async listGradingScales(exec: SqlExecutor, schoolId: string, sector?: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const conds = ['school_id = $1'];
      const params: any[] = [schoolId];
      if (sector) {
        conds.push('sector = $2');
        params.push(sector);
      }
      const r = await tx.query(
        `SELECT * FROM ss_grading_scales WHERE ${conds.join(' AND ')} ORDER BY is_default DESC, created_at DESC`,
        params
      );
      return r.rows.map((row: any) => ({
        id: row.id,
        schoolId: row.school_id,
        name: row.name,
        sector: row.sector,
        scaleType: row.scale_type,
        maxGpa: row.max_gpa !== null ? Number(row.max_gpa) : undefined,
        boundaries: Array.isArray(row.boundaries) ? row.boundaries : [],
        rankingEnabled: Boolean(row.ranking_enabled),
        tiePolicy: row.tie_policy,
        isDefault: Boolean(row.is_default),
        approvedByUserId: row.approved_by_user_id || undefined,
      }));
    });
  },

  async upsertGradingScale(
    exec: SqlExecutor,
    schoolId: string,
    cfg: GradingScaleConfig & { isDefault?: boolean },
    actorUserId: string
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = cfg.id || `gs-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      if (cfg.isDefault) {
        await tx.query(
          `UPDATE ss_grading_scales SET is_default = FALSE WHERE school_id = $1 AND sector = $2`,
          [schoolId, cfg.sector]
        );
      }
      const r = await tx.query(
        `INSERT INTO ss_grading_scales
          (id, school_id, name, sector, scale_type, max_gpa, boundaries, ranking_enabled, tie_policy, is_default, approved_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           boundaries = EXCLUDED.boundaries,
           max_gpa = EXCLUDED.max_gpa,
           ranking_enabled = EXCLUDED.ranking_enabled,
           tie_policy = EXCLUDED.tie_policy,
           is_default = EXCLUDED.is_default,
           updated_at = NOW()
         RETURNING *`,
        [
          id,
          schoolId,
          cfg.name,
          cfg.sector,
          cfg.scaleType,
          cfg.maxGpa ?? null,
          safeJson(cfg.boundaries),
          cfg.rankingEnabled !== false,
          cfg.tiePolicy || 'COMPETITION_1224',
          Boolean(cfg.isDefault),
          actorUserId,
        ]
      );
      const row = r.rows[0];
      return {
        id: row.id,
        schoolId: row.school_id,
        name: row.name,
        sector: row.sector,
        scaleType: row.scale_type,
        maxGpa: row.max_gpa !== null ? Number(row.max_gpa) : undefined,
        boundaries: row.boundaries,
        rankingEnabled: Boolean(row.ranking_enabled),
        tiePolicy: row.tie_policy,
        isDefault: Boolean(row.is_default),
      };
    });
  },

  async listPleReadiness(exec: SqlExecutor, schoolId: string, academicYear?: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const conds = ['school_id = $1'];
      const params: any[] = [schoolId];
      if (academicYear) { conds.push('academic_year = $2'); params.push(academicYear); }
      const r = await tx.query(
        `SELECT * FROM ss_ple_readiness_records WHERE ${conds.join(' AND ')} ORDER BY created_at DESC`,
        params
      );
      return r.rows.map((row: any) => ({
        id: row.id,
        schoolId: row.school_id,
        studentId: row.student_id,
        academicYear: row.academic_year,
        term: row.term,
        subjectScores: row.subject_scores,
        practiceAggregate: row.practice_aggregate !== null ? Number(row.practice_aggregate) : null,
        readinessBand: row.readiness_band,
        dataSource: row.data_source,
        teacherNotes: row.teacher_notes || '',
      }));
    });
  },

  async upsertPleReadiness(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      studentId: string;
      academicYear: string;
      term: string;
      subjectScores: Record<string, number>;
      practiceAggregate?: number;
      readinessBand: string;
      teacherNotes?: string;
    },
    actorUserId: string
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = `ple-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const r = await tx.query(
        `INSERT INTO ss_ple_readiness_records
          (id, school_id, student_id, academic_year, term, subject_scores, practice_aggregate, readiness_band, data_source, teacher_notes, recorded_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,'INTERNAL_PRACTICE_ONLY',$9,$10)
         ON CONFLICT (school_id, student_id, academic_year, term) DO UPDATE SET
           subject_scores = EXCLUDED.subject_scores,
           practice_aggregate = EXCLUDED.practice_aggregate,
           readiness_band = EXCLUDED.readiness_band,
           teacher_notes = EXCLUDED.teacher_notes
         RETURNING *`,
        [
          id,
          schoolId,
          input.studentId,
          input.academicYear,
          input.term,
          safeJson(input.subjectScores),
          input.practiceAggregate ?? null,
          input.readinessBand,
          input.teacherNotes || '',
          actorUserId,
        ]
      );
      return r.rows[0];
    });
  },

  async createTranscript(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      studentId: string;
      programmeId?: string;
      gpa: number;
      cgpa: number;
      maxScaleGpa: number;
      creditsEarned: number;
      academicStanding: string;
      snapshotPayload: Record<string, any>;
    },
    actorUserId: string
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = `trn-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const ref = `TR-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const hash = crypto
        .createHash('sha256')
        .update(`${schoolId}:${input.studentId}:${ref}:${JSON.stringify(input.snapshotPayload)}`)
        .digest('hex');
      const r = await tx.query(
        `INSERT INTO ss_transcripts
          (id, school_id, student_id, programme_id, reference_number, verification_hash, status, gpa, cgpa, max_scale_gpa, credits_earned, academic_standing, snapshot_payload, generated_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,'PENDING_APPROVAL',$7,$8,$9,$10,$11,$12::jsonb,$13)
         RETURNING *`,
        [
          id,
          schoolId,
          input.studentId,
          input.programmeId || null,
          ref,
          hash,
          input.gpa,
          input.cgpa,
          input.maxScaleGpa,
          input.creditsEarned,
          input.academicStanding,
          safeJson(input.snapshotPayload),
          actorUserId,
        ]
      );
      return r.rows[0];
    });
  },

  async approveTranscript(exec: SqlExecutor, schoolId: string, transcriptId: string, approverUserId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const cur = await tx.query(`SELECT * FROM ss_transcripts WHERE school_id = $1 AND id = $2 LIMIT 1`, [schoolId, transcriptId]);
      if (!cur.rows[0]) return { status: 404, error: 'Transcript not found.' };
      if (cur.rows[0].generated_by_user_id === approverUserId) {
        return { status: 403, code: 'SOD_VIOLATION', error: 'Separation of duties: generator cannot approve their own transcript.' };
      }
      const r = await tx.query(
        `UPDATE ss_transcripts
         SET status = 'APPROVED', approved_by_user_id = $1, approved_at = NOW()
         WHERE school_id = $2 AND id = $3
         RETURNING *`,
        [approverUserId, schoolId, transcriptId]
      );
      return { status: 200, transcript: r.rows[0] };
    });
  },

  async verifyTranscriptByRef(exec: SqlExecutor, ref: string) {
    const r = await exec.query(
      `SELECT id, school_id, student_id, reference_number, status, gpa, cgpa, max_scale_gpa, credits_earned, academic_standing, approved_at
       FROM ss_transcripts WHERE reference_number = $1 LIMIT 1`,
      [ref]
    );
    if (!r.rows[0]) return null;
    return r.rows[0];
  },

  async listTranscripts(exec: SqlExecutor, schoolId: string, studentId?: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const conds = ['school_id = $1'];
      const params: any[] = [schoolId];
      if (studentId) { conds.push('student_id = $2'); params.push(studentId); }
      const r = await tx.query(`SELECT * FROM ss_transcripts WHERE ${conds.join(' AND ')} ORDER BY created_at DESC`, params);
      return r.rows;
    });
  },

  async createTvetAssessment(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      studentId: string;
      assessmentType: string;
      moduleOrUnit: string;
      competencyStatus: string;
      equipmentUsed?: string;
      supervisorName?: string;
      supervisorEvaluation?: string;
      assessedDate?: string;
    },
    actorUserId: string
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = `tvet-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const r = await tx.query(
        `INSERT INTO ss_tvet_assessments
          (id, school_id, student_id, assessment_type, module_or_unit, competency_status, equipment_used, supervisor_name, supervisor_evaluation, assessed_date, recorded_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::date,$11)
         RETURNING *`,
        [
          id,
          schoolId,
          input.studentId,
          input.assessmentType,
          input.moduleOrUnit,
          input.competencyStatus,
          input.equipmentUsed || '',
          input.supervisorName || '',
          input.supervisorEvaluation || '',
          input.assessedDate || new Date().toISOString().split('T')[0],
          actorUserId,
        ]
      );
      return r.rows[0];
    });
  },

  async listTvetAssessments(exec: SqlExecutor, schoolId: string, studentId?: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const conds = ['school_id = $1'];
      const params: any[] = [schoolId];
      if (studentId) { conds.push('student_id = $2'); params.push(studentId); }
      const r = await tx.query(`SELECT * FROM ss_tvet_assessments WHERE ${conds.join(' AND ')} ORDER BY assessed_date DESC`, params);
      return r.rows;
    });
  },

  async publishTimetableVersion(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      versionLabel: string;
      academicYear?: string;
      periodLabel?: string;
      conflictCount: number;
      slotsSnapshot: any[];
    },
    actorUserId: string
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      await tx.query(
        `UPDATE ss_timetable_versions SET status = 'SUPERSEDED' WHERE school_id = $1 AND status = 'PUBLISHED'`,
        [schoolId]
      );
      const id = `ttv-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const r = await tx.query(
        `INSERT INTO ss_timetable_versions
          (id, school_id, version_label, academic_year, period_label, solver_engine, conflict_count, status, slots_snapshot, created_by_user_id, approved_by_user_id)
         VALUES ($1,$2,$3,$4,$5,'CONSTRAINT_SOLVER_DETERMINISTIC',$6,'PUBLISHED',$7::jsonb,$8,$8)
         RETURNING *`,
        [id, schoolId, input.versionLabel, input.academicYear || '', input.periodLabel || '', input.conflictCount, safeJson(input.slotsSnapshot), actorUserId]
      );
      return r.rows[0];
    });
  },

  async listTimetableVersions(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const r = await tx.query(`SELECT * FROM ss_timetable_versions WHERE school_id = $1 ORDER BY published_at DESC LIMIT 20`, [schoolId]);
      return r.rows;
    });
  },
};

export const v26FinanceRepo = {
  async listChartOfAccounts(exec: SqlExecutor, schoolId: string, ledgerScope?: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const conds = ['school_id = $1'];
      const params: any[] = [schoolId];
      if (ledgerScope) { conds.push('ledger_scope = $2'); params.push(ledgerScope); }
      const r = await tx.query(`SELECT * FROM ss_chart_of_accounts WHERE ${conds.join(' AND ')} ORDER BY ledger_scope, account_code`, params);
      return r.rows;
    });
  },

  async upsertAccount(
    exec: SqlExecutor,
    schoolId: string,
    input: { ledgerScope: 'SCHOOL_FEES' | 'PLATFORM_SUBSCRIPTION'; accountCode: string; accountName: string; accountType: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = `coa-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const r = await tx.query(
        `INSERT INTO ss_chart_of_accounts (id, school_id, ledger_scope, account_code, account_name, account_type)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (school_id, ledger_scope, account_code) DO UPDATE SET
           account_name = EXCLUDED.account_name,
           account_type = EXCLUDED.account_type
         RETURNING *`,
        [id, schoolId, input.ledgerScope, input.accountCode.trim(), input.accountName.trim(), input.accountType]
      );
      return r.rows[0];
    });
  },

  async listFinancialPeriods(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const r = await tx.query(`SELECT * FROM ss_financial_periods WHERE school_id = $1 ORDER BY start_date DESC`, [schoolId]);
      return r.rows;
    });
  },

  async createFinancialPeriod(
    exec: SqlExecutor,
    schoolId: string,
    input: { periodLabel: string; startDate: string; endDate: string; accountingBasis?: 'ACCRUAL' | 'CASH' }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = `fp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const r = await tx.query(
        `INSERT INTO ss_financial_periods (id, school_id, period_label, start_date, end_date, accounting_basis, status)
         VALUES ($1,$2,$3,$4::date,$5::date,$6,'OPEN')
         RETURNING *`,
        [id, schoolId, input.periodLabel, input.startDate, input.endDate, input.accountingBasis || 'ACCRUAL']
      );
      return r.rows[0];
    });
  },

  async closeFinancialPeriod(exec: SqlExecutor, schoolId: string, periodId: string, actorUserId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const r = await tx.query(
        `UPDATE ss_financial_periods SET status = 'CLOSED', closed_by_user_id = $1, closed_at = NOW()
         WHERE school_id = $2 AND id = $3 RETURNING *`,
        [actorUserId, schoolId, periodId]
      );
      return r.rows[0] || null;
    });
  },

  async reopenFinancialPeriod(exec: SqlExecutor, schoolId: string, periodId: string, reason: string, actorUserId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const r = await tx.query(
        `UPDATE ss_financial_periods SET status = 'REOPENED', reopen_reason = $1, reopened_by_user_id = $2
         WHERE school_id = $3 AND id = $4 RETURNING *`,
        [reason, actorUserId, schoolId, periodId]
      );
      return r.rows[0] || null;
    });
  },

  async postBalancedJournalWithPeriodCheck(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      ledgerScope: 'SCHOOL_FEES' | 'PLATFORM_SUBSCRIPTION';
      entryDate: string;
      description?: string;
      sourceRef?: string;
      lines: JournalLineInput[];
    },
    actorUserId: string
  ) {
    const totalDebit = input.lines.reduce((s, l) => s + Number(l.debitAmount || 0), 0);
    const totalCredit = input.lines.reduce((s, l) => s + Number(l.creditAmount || 0), 0);
    if (input.lines.length < 2 || Math.abs(totalDebit - totalCredit) >= 0.01) {
      return { status: 400, code: 'UNBALANCED_JOURNAL', error: `Journal entry must balance (debit=${totalDebit.toFixed(2)}, credit=${totalCredit.toFixed(2)}).` };
    }

    return withTenantContext(exec, schoolId, async (tx) => {
      const closedPeriod = await tx.query(
        `SELECT period_label FROM ss_financial_periods
         WHERE school_id = $1 AND status = 'CLOSED' AND $2::date BETWEEN start_date AND end_date LIMIT 1`,
        [schoolId, input.entryDate]
      );
      if (closedPeriod.rows[0]) {
        return {
          status: 409,
          code: 'PERIOD_CLOSED',
          error: `Posting rejected: financial period "${closedPeriod.rows[0].period_label}" is CLOSED.`,
        };
      }

      const journalRef = `JRN-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const inserted: any[] = [];
      for (const l of input.lines) {
        const id = `ae-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
        const r = await tx.query(
          `INSERT INTO ss_accounting_entries
            (id, school_id, ledger_scope, journal_ref, entry_date, account_code, account_name, account_type, debit_amount, credit_amount, description, source_ref, created_by_user_id)
           VALUES ($1,$2,$3,$4,$5::date,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
          [
            id,
            schoolId,
            input.ledgerScope,
            journalRef,
            input.entryDate,
            l.accountCode,
            l.accountName,
            l.accountType,
            Number(l.debitAmount || 0),
            Number(l.creditAmount || 0),
            input.description || '',
            input.sourceRef || journalRef,
            actorUserId,
          ]
        );
        inserted.push(r.rows[0]);
      }

      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'JOURNAL_POSTED',$4,$5::jsonb)`,
        [
          `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          schoolId,
          actorUserId,
          `Posted balanced journal ${journalRef} (${input.ledgerScope}) debit=${totalDebit.toFixed(2)}`,
          safeJson({ journalRef, ledgerScope: input.ledgerScope, totalDebit }),
        ]
      );

      return { status: 201, journalRef, totalDebit, totalCredit, entries: inserted };
    });
  },

  async getStatements(
    exec: SqlExecutor,
    schoolId: string,
    options: { ledgerScope: 'SCHOOL_FEES' | 'PLATFORM_SUBSCRIPTION'; startDate?: string; endDate?: string; accountingBasis?: 'ACCRUAL' | 'CASH' }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const conds = ['school_id = $1', 'ledger_scope = $2'];
      const params: any[] = [schoolId, options.ledgerScope];
      let i = 3;
      if (options.startDate) { conds.push(`entry_date >= $${i++}::date`); params.push(options.startDate); }
      if (options.endDate) { conds.push(`entry_date <= $${i++}::date`); params.push(options.endDate); }
      const r = await tx.query(`SELECT * FROM ss_accounting_entries WHERE ${conds.join(' AND ')} ORDER BY entry_date ASC`, params);
      const lines: JournalLineInput[] = r.rows.map((row: any) => ({
        accountCode: row.account_code,
        accountName: row.account_name,
        accountType: row.account_type,
        debitAmount: Number(row.debit_amount || 0),
        creditAmount: Number(row.credit_amount || 0),
      }));
      const periodLabel = options.startDate || options.endDate
        ? `${options.startDate || 'START'} to ${options.endDate || 'PRESENT'}`
        : 'ALL_OPEN_AND_POSTED';
      return computeFinancialStatements(lines, {
        ledgerScope: options.ledgerScope,
        periodLabel,
        accountingBasis: options.accountingBasis || 'ACCRUAL',
      });
    });
  },

  async createReconciliation(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      ledgerScope?: 'SCHOOL_FEES' | 'PLATFORM_SUBSCRIPTION';
      accountLabel: string;
      statementDate: string;
      statementBalance: number;
      cashbookBalance: number;
      unmatchedItems?: any[];
    },
    actorUserId: string
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const variance = Number((Number(input.statementBalance) - Number(input.cashbookBalance)).toFixed(2));
      const status = Math.abs(variance) < 0.01 ? 'RECONCILED' : 'DISCREPANCY_OPEN';
      const id = `brec-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const r = await tx.query(
        `INSERT INTO ss_bank_reconciliations
          (id, school_id, ledger_scope, account_label, statement_date, statement_balance, cashbook_balance, variance, unmatched_items, status, prepared_by_user_id)
         VALUES ($1,$2,$3,$4,$5::date,$6,$7,$8,$9::jsonb,$10,$11) RETURNING *`,
        [
          id,
          schoolId,
          input.ledgerScope || 'SCHOOL_FEES',
          input.accountLabel,
          input.statementDate,
          Number(input.statementBalance),
          Number(input.cashbookBalance),
          variance,
          safeJson(input.unmatchedItems || []),
          status,
          actorUserId,
        ]
      );
      return r.rows[0];
    });
  },

  async listReconciliations(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const r = await tx.query(`SELECT * FROM ss_bank_reconciliations WHERE school_id = $1 ORDER BY statement_date DESC`, [schoolId]);
      return r.rows;
    });
  },
};
