import type { SqlExecutor } from './storageEngine';
import { withTransaction } from './storageEngine';
import { runV26Reconciliation, type V26ReconciliationReport } from './v26Reconciliation';
import type { ServerDBData } from '../store';

export interface V27ReconciliationReport extends V26ReconciliationReport {
  v27Tables: {
    earlyWarningRules: number;
    intelligenceAlerts: number;
    learnerInterventions: number;
    forecastSnapshots: number;
    aiAuditLogs: number;
    aiActionProposals: number;
    automationRules: number;
    automationJobs: number;
  };
  v27Passed: boolean;
}

export async function runV27Reconciliation(exec: SqlExecutor, db: ServerDBData): Promise<V27ReconciliationReport> {
  const base = await runV26Reconciliation(exec, db);
  const count = async (tx: SqlExecutor, sql: string) => Number((await tx.query<{ cnt: string }>(sql)).rows[0]?.cnt || 0);

  return withTransaction(exec, async (tx) => {
    await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);

    const v27Tables = {
      earlyWarningRules: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_early_warning_rules`),
      intelligenceAlerts: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_intelligence_alerts`),
      learnerInterventions: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_learner_interventions`),
      forecastSnapshots: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_forecast_snapshots`),
      aiAuditLogs: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_ai_audit_logs`),
      aiActionProposals: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_ai_action_proposals`),
      automationRules: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_automation_rules`),
      automationJobs: await count(tx, `SELECT COUNT(*)::text AS cnt FROM ss_automation_jobs`),
    };

    return {
      ...base,
      v27Tables,
      v27Passed: base.v26Passed,
    };
  });
}
