import type { SqlExecutor } from './storageEngine';
import { withTransaction } from './storageEngine';
import { migrateV26DataToPostgres } from './v26Migrator';
import type { ServerDBData } from '../store';

export interface V27MigrationDataResult {
  version: string;
  migratedRules: number;
  migratedAlerts: number;
  migratedInterventions: number;
  migratedForecasts: number;
  migratedAiAuditLogs: number;
  migratedProposals: number;
  migratedAutomationRules: number;
  migratedAutomationJobs: number;
}

export async function migrateV27DataToPostgres(
  exec: SqlExecutor,
  db: ServerDBData
): Promise<V27MigrationDataResult> {
  await migrateV26DataToPostgres(exec, db);

  let migratedRules = 0;
  let migratedAlerts = 0;
  let migratedInterventions = 0;
  let migratedForecasts = 0;
  let migratedAiAuditLogs = 0;
  let migratedProposals = 0;
  let migratedAutomationRules = 0;
  let migratedAutomationJobs = 0;

  await withTransaction(exec, async (tx) => {
    await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);

    for (const r of (db as any).v27EarlyWarningRules || []) {
      await tx.query(
        `INSERT INTO ss_early_warning_rules (id, school_id, attendance_min_pct, consecutive_absences_threshold, repeated_lateness_threshold, failing_mark_threshold_pct, grade_decline_delta_pct)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (school_id) DO NOTHING`,
        [r.id, r.schoolId, r.attendanceMinPct ?? 80, r.consecutiveAbsencesThreshold ?? 3, r.repeatedLatenessThreshold ?? 4, r.failingMarkThresholdPct ?? 50, r.gradeDeclineDeltaPct ?? 12]
      );
      migratedRules++;
    }

    for (const a of (db as any).v27IntelligenceAlerts || []) {
      await tx.query(
        `INSERT INTO ss_intelligence_alerts (id, school_id, student_id, sector, alert_category, severity, title, evidence_summary, indicators, non_punitive_support_only, safeguarding_excluded, review_status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,TRUE,TRUE,$10) ON CONFLICT (id) DO NOTHING`,
        [a.id, a.schoolId, a.studentId || null, a.sector || 'SECONDARY', a.alertCategory || 'COMBINED', a.severity || 'MODERATE', a.title, a.evidenceSummary || '', JSON.stringify(a.indicators || []), a.reviewStatus || 'OPEN']
      );
      migratedAlerts++;
    }

    for (const iv of (db as any).v27LearnerInterventions || []) {
      await tx.query(
        `INSERT INTO ss_learner_interventions (id, school_id, alert_id, student_id, intervention_type, action_plan, status, created_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        [iv.id, iv.schoolId, iv.alertId || null, iv.studentId, iv.interventionType || 'SUPPORT_PLAN', iv.actionPlan || '', iv.status || 'ACTIVE', iv.createdByUserId || 'staff']
      );
      migratedInterventions++;
    }

    for (const fc of (db as any).v27ForecastSnapshots || []) {
      await tx.query(
        `INSERT INTO ss_forecast_snapshots (id, school_id, forecast_type, horizon_label, baseline_value, projected_value, unit, coverage_pct, confidence_level, assumptions, limitations, is_forecast)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,TRUE) ON CONFLICT (id) DO NOTHING`,
        [fc.id, fc.schoolId, fc.forecastType, fc.horizonLabel, fc.baselineValue ?? null, fc.projectedValue ?? null, fc.unit || 'UGX', fc.coveragePct ?? 0, fc.confidenceLevel || 'LOW', JSON.stringify(fc.assumptions || []), JSON.stringify(fc.limitations || [])]
      );
      migratedForecasts++;
    }

    for (const al of (db as any).v27AiAuditLogs || []) {
      await tx.query(
        `INSERT INTO ss_ai_audit_logs (id, school_id, user_id, user_role, sector, feature_key, provider, model_name, prompt_sha256, latency_ms, token_estimate, estimated_cost_usd, fallback_used, ai_generated, outcome_status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) ON CONFLICT (id) DO NOTHING`,
        [al.id, al.schoolId, al.userId, al.userRole, al.sector, al.featureKey, al.provider, al.modelName, al.promptSha256, al.latencyMs || 0, al.tokenEstimate || 0, al.estimatedCostUsd || 0, Boolean(al.fallbackUsed), Boolean(al.aiGenerated), al.outcomeStatus || 'OK']
      );
      migratedAiAuditLogs++;
    }

    for (const p of (db as any).v27AiActionProposals || []) {
      await tx.query(
        `INSERT INTO ss_ai_action_proposals (id, school_id, proposed_by_user_id, proposed_by_role, action_type, summary, payload, status, blocked_reason)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9) ON CONFLICT (id) DO NOTHING`,
        [p.id, p.schoolId, p.proposedByUserId, p.proposedByRole, p.actionType, p.summary, JSON.stringify(p.payload || {}), p.status || 'DRAFT', p.blockedReason || null]
      );
      migratedProposals++;
    }

    for (const ar of (db as any).v27AutomationRules || []) {
      await tx.query(
        `INSERT INTO ss_automation_rules (id, school_id, rule_name, trigger_event, channel, requires_consent, frequency_cap_per_week, cooldown_hours, is_enabled)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
        [ar.id, ar.schoolId, ar.ruleName, ar.triggerEvent, ar.channel || 'IN_APP', Boolean(ar.requiresConsent ?? true), ar.frequencyCapPerWeek ?? 3, ar.cooldownHours ?? 24, Boolean(ar.isEnabled ?? true)]
      );
      migratedAutomationRules++;
    }

    for (const aj of (db as any).v27AutomationJobs || []) {
      await tx.query(
        `INSERT INTO ss_automation_jobs (id, school_id, rule_id, dedupe_key, trigger_event, channel, recipient_ref, consent_verified, delivery_status, provider_status, retry_count, max_retries, message_summary, error_reason)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) ON CONFLICT (school_id, dedupe_key) DO NOTHING`,
        [aj.id, aj.schoolId, aj.ruleId || null, aj.dedupeKey, aj.triggerEvent, aj.channel || 'IN_APP', aj.recipientRef, Boolean(aj.consentVerified), aj.deliveryStatus || 'QUEUED', aj.providerStatus || 'NOT_CONFIGURED', aj.retryCount || 0, aj.maxRetries || 3, aj.messageSummary || '', aj.errorReason || null]
      );
      migratedAutomationJobs++;
    }
  });

  return {
    version: '2026.27.0',
    migratedRules,
    migratedAlerts,
    migratedInterventions,
    migratedForecasts,
    migratedAiAuditLogs,
    migratedProposals,
    migratedAutomationRules,
    migratedAutomationJobs,
  };
}
