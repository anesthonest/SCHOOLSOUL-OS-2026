/**
 * SchoolSoul OS — V27.0 Tenant-Scoped PostgreSQL Repositories
 * Covers Early-Warning Rules, Intelligence Alerts, Learner Interventions,
 * Forecast Snapshots, AI Metadata Audit Logs (no raw PII), Human-Confirmed
 * AI Action Proposals, and Automation Rules/Jobs Queue.
 */

import crypto from 'crypto';
import type { SqlExecutor } from './storageEngine';
import { withTenantContext } from './storageEngine';

export interface EarlyWarningRuleInput {
  attendanceMinPct?: number;
  consecutiveAbsencesThreshold?: number;
  repeatedLatenessThreshold?: number;
  failingMarkThresholdPct?: number;
  gradeDeclineDeltaPct?: number;
}

export const v27IntelligenceRepo = {
  async getOrDefaultRules(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const r = await tx.query(`SELECT * FROM ss_early_warning_rules WHERE school_id = $1 LIMIT 1`, [schoolId]);
      if (r.rows[0]) {
        const row: any = r.rows[0];
        return {
          id: row.id,
          schoolId: row.school_id,
          attendanceMinPct: Number(row.attendance_min_pct),
          consecutiveAbsencesThreshold: Number(row.consecutive_absences_threshold),
          repeatedLatenessThreshold: Number(row.repeated_lateness_threshold),
          failingMarkThresholdPct: Number(row.failing_mark_threshold_pct),
          gradeDeclineDeltaPct: Number(row.grade_decline_delta_pct),
          updatedAt: row.updated_at,
        };
      }
      return {
        id: `ewr-${schoolId}`,
        schoolId,
        attendanceMinPct: 80,
        consecutiveAbsencesThreshold: 3,
        repeatedLatenessThreshold: 4,
        failingMarkThresholdPct: 50,
        gradeDeclineDeltaPct: 12,
        updatedAt: null,
      };
    });
  },

  async upsertRules(exec: SqlExecutor, schoolId: string, input: EarlyWarningRuleInput, actorUserId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const cur = await tx.query(`SELECT * FROM ss_early_warning_rules WHERE school_id = $1 LIMIT 1`, [schoolId]);
      const base: any = cur.rows[0] || {};
      const id = base.id || `ewr-${schoolId}`;
      const attendanceMinPct = Math.max(40, Math.min(99, Number(input.attendanceMinPct ?? base.attendance_min_pct ?? 80)));
      const consecutiveAbsencesThreshold = Math.max(2, Math.min(30, Math.round(Number(input.consecutiveAbsencesThreshold ?? base.consecutive_absences_threshold ?? 3))));
      const repeatedLatenessThreshold = Math.max(2, Math.min(30, Math.round(Number(input.repeatedLatenessThreshold ?? base.repeated_lateness_threshold ?? 4))));
      const failingMarkThresholdPct = Math.max(20, Math.min(80, Number(input.failingMarkThresholdPct ?? base.failing_mark_threshold_pct ?? 50)));
      const gradeDeclineDeltaPct = Math.max(5, Math.min(40, Number(input.gradeDeclineDeltaPct ?? base.grade_decline_delta_pct ?? 12)));

      const r = await tx.query(
        `INSERT INTO ss_early_warning_rules
          (id, school_id, attendance_min_pct, consecutive_absences_threshold, repeated_lateness_threshold, failing_mark_threshold_pct, grade_decline_delta_pct, updated_by_user_id, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW())
         ON CONFLICT (school_id) DO UPDATE SET
           attendance_min_pct = EXCLUDED.attendance_min_pct,
           consecutive_absences_threshold = EXCLUDED.consecutive_absences_threshold,
           repeated_lateness_threshold = EXCLUDED.repeated_lateness_threshold,
           failing_mark_threshold_pct = EXCLUDED.failing_mark_threshold_pct,
           grade_decline_delta_pct = EXCLUDED.grade_decline_delta_pct,
           updated_by_user_id = EXCLUDED.updated_by_user_id,
           updated_at = NOW()
         RETURNING *`,
        [id, schoolId, attendanceMinPct, consecutiveAbsencesThreshold, repeatedLatenessThreshold, failingMarkThresholdPct, gradeDeclineDeltaPct, actorUserId]
      );
      const row: any = r.rows[0];
      return {
        id: row.id,
        schoolId: row.school_id,
        attendanceMinPct: Number(row.attendance_min_pct),
        consecutiveAbsencesThreshold: Number(row.consecutive_absences_threshold),
        repeatedLatenessThreshold: Number(row.repeated_lateness_threshold),
        failingMarkThresholdPct: Number(row.failing_mark_threshold_pct),
        gradeDeclineDeltaPct: Number(row.grade_decline_delta_pct),
        updatedAt: row.updated_at,
      };
    });
  },

  async createAlert(exec: SqlExecutor, schoolId: string, alert: {
    id?: string;
    studentId?: string | null;
    sector: 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION';
    alertCategory: 'ATTENDANCE' | 'ACADEMIC' | 'COMBINED' | 'FINANCE_ANOMALY' | 'TIMETABLE_WORKLOAD' | 'PROGRESSION';
    severity: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
    title: string;
    evidenceSummary: string;
    indicators: any[];
  }) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = alert.id || `ia27-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const r = await tx.query(
        `INSERT INTO ss_intelligence_alerts
          (id, school_id, student_id, sector, alert_category, severity, title, evidence_summary, indicators, non_punitive_support_only, safeguarding_excluded, review_status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,TRUE,TRUE,'OPEN')
         RETURNING *`,
        [id, schoolId, alert.studentId || null, alert.sector, alert.alertCategory, alert.severity, alert.title, alert.evidenceSummary, JSON.stringify(alert.indicators || [])]
      );
      return r.rows[0];
    });
  },

  async listAlerts(exec: SqlExecutor, schoolId: string, filters?: { studentIds?: string[]; category?: string; status?: string }) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const conds = ['school_id = $1'];
      const params: any[] = [schoolId];
      if (filters?.category) {
        params.push(filters.category);
        conds.push(`alert_category = $${params.length}`);
      }
      if (filters?.status) {
        params.push(filters.status);
        conds.push(`review_status = $${params.length}`);
      }
      if (filters?.studentIds) {
        if (filters.studentIds.length === 0) return [];
        params.push(filters.studentIds);
        conds.push(`student_id = ANY($${params.length}::text[])`);
      }
      const r = await tx.query(`SELECT * FROM ss_intelligence_alerts WHERE ${conds.join(' AND ')} ORDER BY created_at DESC LIMIT 200`, params);
      return r.rows;
    });
  },

  async reviewAlert(exec: SqlExecutor, schoolId: string, alertId: string, reviewStatus: string, reviewNotes: string, reviewerUserId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const r = await tx.query(
        `UPDATE ss_intelligence_alerts
         SET review_status = $1, review_notes = $2, reviewed_by_user_id = $3, reviewed_at = NOW()
         WHERE school_id = $4 AND id = $5 RETURNING *`,
        [reviewStatus, reviewNotes, reviewerUserId, schoolId, alertId]
      );
      return r.rows[0] || null;
    });
  },

  async createIntervention(exec: SqlExecutor, schoolId: string, input: {
    alertId?: string | null;
    studentId: string;
    interventionType: string;
    actionPlan: string;
    assignedStaffUserId?: string | null;
    followUpDate?: string | null;
  }, creatorUserId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = `intv-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const r = await tx.query(
        `INSERT INTO ss_learner_interventions
          (id, school_id, alert_id, student_id, intervention_type, action_plan, assigned_staff_user_id, follow_up_date, status, created_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,'ACTIVE',$9) RETURNING *`,
        [id, schoolId, input.alertId || null, input.studentId, input.interventionType, input.actionPlan, input.assignedStaffUserId || null, input.followUpDate || null, creatorUserId]
      );
      return r.rows[0];
    });
  },

  async saveForecastSnapshot(exec: SqlExecutor, schoolId: string, snap: {
    forecastType: string;
    horizonLabel: string;
    baselineValue: number | null;
    projectedValue: number | null;
    unit: string;
    coveragePct: number;
    confidenceLevel: 'LOW' | 'MEDIUM' | 'HIGH';
    assumptions: string[];
    limitations: string[];
  }, userId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = `fcs-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const r = await tx.query(
        `INSERT INTO ss_forecast_snapshots
          (id, school_id, forecast_type, horizon_label, baseline_value, projected_value, unit, coverage_pct, confidence_level, assumptions, limitations, is_forecast, generated_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,TRUE,$12) RETURNING *`,
        [id, schoolId, snap.forecastType, snap.horizonLabel, snap.baselineValue, snap.projectedValue, snap.unit, snap.coveragePct, snap.confidenceLevel, JSON.stringify(snap.assumptions), JSON.stringify(snap.limitations), userId]
      );
      return r.rows[0];
    });
  },

  async logAiAudit(exec: SqlExecutor, schoolId: string, entry: {
    userId: string;
    userRole: string;
    sector: string;
    featureKey: string;
    provider: string;
    modelName: string;
    promptSha256: string;
    latencyMs: number;
    tokenEstimate: number;
    estimatedCostUsd: number;
    fallbackUsed: boolean;
    aiGenerated: boolean;
    outcomeStatus: string;
  }) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = `aia-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const r = await tx.query(
        `INSERT INTO ss_ai_audit_logs
          (id, school_id, user_id, user_role, sector, feature_key, provider, model_name, prompt_sha256, latency_ms, token_estimate, estimated_cost_usd, fallback_used, ai_generated, requires_human_review, pii_minimized, outcome_status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,TRUE,TRUE,$15) RETURNING *`,
        [id, schoolId, entry.userId, entry.userRole, entry.sector, entry.featureKey, entry.provider, entry.modelName, entry.promptSha256, entry.latencyMs, entry.tokenEstimate, entry.estimatedCostUsd, entry.fallbackUsed, entry.aiGenerated, entry.outcomeStatus]
      );
      return r.rows[0];
    });
  },

  async listAiAudit(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const r = await tx.query(`SELECT * FROM ss_ai_audit_logs WHERE school_id = $1 ORDER BY created_at DESC LIMIT 100`, [schoolId]);
      return r.rows;
    });
  },

  async createActionProposal(exec: SqlExecutor, schoolId: string, input: {
    proposedByUserId: string;
    proposedByRole: string;
    actionType: string;
    summary: string;
    payload: Record<string, any>;
    status?: 'DRAFT' | 'BLOCKED';
    blockedReason?: string | null;
  }) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = `aip-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const r = await tx.query(
        `INSERT INTO ss_ai_action_proposals
          (id, school_id, proposed_by_user_id, proposed_by_role, action_type, summary, payload, status, blocked_reason)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9) RETURNING *`,
        [id, schoolId, input.proposedByUserId, input.proposedByRole, input.actionType, input.summary, JSON.stringify(input.payload || {}), input.status || 'DRAFT', input.blockedReason || null]
      );
      return r.rows[0];
    });
  },

  async confirmActionProposal(exec: SqlExecutor, schoolId: string, proposalId: string, confirm: boolean, actorUserId: string, resultPayload: any) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const r = await tx.query(
        `UPDATE ss_ai_action_proposals
         SET status = $1, confirmed_by_user_id = $2, confirmed_at = NOW(), execution_result = $3::jsonb
         WHERE school_id = $4 AND id = $5 AND status = 'DRAFT' RETURNING *`,
        [confirm ? 'CONFIRMED' : 'REJECTED', actorUserId, JSON.stringify(resultPayload || {}), schoolId, proposalId]
      );
      return r.rows[0] || null;
    });
  },

  async createAutomationRule(exec: SqlExecutor, schoolId: string, input: {
    ruleName: string;
    triggerEvent: string;
    channel: 'IN_APP' | 'SMS' | 'WHATSAPP' | 'EMAIL';
    requiresConsent?: boolean;
    frequencyCapPerWeek?: number;
    cooldownHours?: number;
  }, userId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = `autr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const r = await tx.query(
        `INSERT INTO ss_automation_rules
          (id, school_id, rule_name, trigger_event, channel, requires_consent, frequency_cap_per_week, cooldown_hours, is_enabled, created_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9) RETURNING *`,
        [id, schoolId, input.ruleName, input.triggerEvent, input.channel, input.requiresConsent ?? true, input.frequencyCapPerWeek ?? 3, input.cooldownHours ?? 24, userId]
      );
      return r.rows[0];
    });
  },

  async listAutomationRules(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const r = await tx.query(`SELECT * FROM ss_automation_rules WHERE school_id = $1 ORDER BY created_at DESC`, [schoolId]);
      return r.rows;
    });
  },

  async enqueueAutomationJob(exec: SqlExecutor, schoolId: string, input: {
    ruleId?: string | null;
    dedupeKey: string;
    triggerEvent: string;
    channel: 'IN_APP' | 'SMS' | 'WHATSAPP' | 'EMAIL';
    recipientRef: string;
    consentVerified: boolean;
    messageSummary: string;
  }) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const existing = await tx.query(`SELECT * FROM ss_automation_jobs WHERE school_id = $1 AND dedupe_key = $2 LIMIT 1`, [schoolId, input.dedupeKey]);
      if (existing.rows[0]) {
        return { duplicate: true, job: existing.rows[0] };
      }
      const isExternal = input.channel !== 'IN_APP';
      let deliveryStatus = 'DELIVERED_IN_APP';
      let providerStatus = 'INTERNAL_IN_APP';
      let errorReason: string | null = null;
      if (isExternal && !input.consentVerified) {
        deliveryStatus = 'SKIPPED_NO_CONSENT';
        providerStatus = 'CONSENT_REQUIRED';
        errorReason = 'Recipient consent not verified for external channel.';
      } else if (isExternal) {
        deliveryStatus = 'PROVIDER_NOT_CONFIGURED';
        providerStatus = 'NOT_CONFIGURED';
        errorReason = `${input.channel} provider is not configured in this environment.`;
      }
      const id = `autoj-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const r = await tx.query(
        `INSERT INTO ss_automation_jobs
          (id, school_id, rule_id, dedupe_key, trigger_event, channel, recipient_ref, consent_verified, delivery_status, provider_status, retry_count, max_retries, message_summary, error_reason)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,0,3,$11,$12) RETURNING *`,
        [id, schoolId, input.ruleId || null, input.dedupeKey, input.triggerEvent, input.channel, input.recipientRef, input.consentVerified, deliveryStatus, providerStatus, input.messageSummary, errorReason]
      );
      return { duplicate: false, job: r.rows[0] };
    });
  },

  async listAutomationJobs(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const r = await tx.query(`SELECT * FROM ss_automation_jobs WHERE school_id = $1 ORDER BY created_at DESC LIMIT 100`, [schoolId]);
      return r.rows;
    });
  },

  async retryAutomationJob(exec: SqlExecutor, schoolId: string, jobId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const cur = await tx.query(`SELECT * FROM ss_automation_jobs WHERE school_id = $1 AND id = $2 LIMIT 1`, [schoolId, jobId]);
      const job: any = cur.rows[0];
      if (!job) return { status: 404, error: 'Automation job not found.' };
      if (Number(job.retry_count) >= Number(job.max_retries)) {
        return { status: 409, error: `Maximum retry limit (${job.max_retries}) reached.`, job };
      }
      const isExternal = job.channel !== 'IN_APP';
      const nextStatus = isExternal ? (job.consent_verified ? 'PROVIDER_NOT_CONFIGURED' : 'SKIPPED_NO_CONSENT') : 'DELIVERED_IN_APP';
      const r = await tx.query(
        `UPDATE ss_automation_jobs
         SET retry_count = retry_count + 1, last_attempt_at = NOW(), delivery_status = $1
         WHERE school_id = $2 AND id = $3 RETURNING *`,
        [nextStatus, schoolId, jobId]
      );
      return { status: 200, job: r.rows[0] };
    });
  },
};
