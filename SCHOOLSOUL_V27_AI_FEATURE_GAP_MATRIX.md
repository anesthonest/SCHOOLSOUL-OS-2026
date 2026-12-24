# SchoolSoul OS V27.0 — AI & Intelligence Feature Gap Matrix

**Developer:** VINEXSAH TECHNOLOGIES  
**Schema Target:** `2026.27.0`

| Capability | Existing V26 State | Gap Identified | V27.0 Implementation |
|---|---|---|---|
| Authoritative sector in `/api/ai/query` | Used `schoolProfile.educationSector` | Could mislabel multi-tenant institution sector | Fix line 29 to call `resolveAuthoritativeSector(db, schoolId)` |
| Student early warning (configurable thresholds) | Basic attendance % + low marks in JSON | No consecutive absence, repeated lateness, combined risk, PG RLS, or separate intervention table | `ss_early_warning_rules`, `ss_intelligence_alerts`, `ss_learner_interventions`, deterministic engine in `v27IntelligenceEngine.ts` |
| Non-punitive & safeguarding separation | Basic disclaimer text | Needs explicit non-punitive flag + safeguarding exclusion | Alert records carry `nonPunitiveSupportOnly: true`, never pull `v15SafeguardingCases` into general AI prompts |
| Primary & Nursery intelligence | Minimal checklist in progression route | No dedicated sector insights endpoint | `GET /api/v27/sector/primary/insights` (`requireSector('PRIMARY')`) |
| Secondary O/A-Level intelligence | Generic marks average | No subject difficulty, attendance-mark correlation, boarding/exeat patterns | `GET /api/v27/sector/secondary/insights` (`requireSector('SECONDARY')`) |
| Higher Ed & TVET intelligence | Generic progression checklist | No GPA/CGPA trend, prerequisite risk, credit/graduation readiness, TVET competency summary | `GET /api/v27/sector/higher-ed/insights` (`requireSector('HIGHER_EDUCATION')`) |
| Financial intelligence & anomalies | Basic ratio + forecast in `intelligence.ts` | No duplicate payment / unusual reversal / unallocated payment / reconciliation discrepancy detector or finance Q&A | `GET /api/v27/finance/intelligence`, `/finance/anomalies`, `POST /finance/forecast`, `POST /finance/ask` |
| Timetable intelligence | Conflict detector & version publishing (V26) | No teacher workload balance, room/lab utilization, or optimization rationale | `GET /api/v27/timetable/utilization` |
| AI provider abstraction | Direct `GoogleGenAI` calls inside routes | No centralized timeout, rate limit, data minimization, metadata audit, or honest unavailable state | `server/services/aiProviderService.ts` using `ai.interactions.create` (`store: false`) |
| Human-confirmed assistant actions | Read-only Q&A | No draft/confirm/reject workflow for state-changing assistant actions | `ss_ai_action_proposals`, `POST /assistant/propose-action`, `POST /assistant/confirm-action/:id` |
| Autonomous high-stakes decision block | `403 AI_AUTONOMOUS_DECISION_BLOCKED` in `academicIntelligence.ts` | Needs cross-route reinforcement & audit logging | Preserved in `academicIntelligence.ts` and enforced in `v27Operations.ts` proposal validation |
| Operational automation queue | None | No trigger rules, consent check, frequency cap, dedupe key, retry tracking, or honest provider status | `ss_automation_rules`, `ss_automation_jobs`, `/api/v27/automation/*` returning `PROVIDER_NOT_CONFIGURED` honestly |
| PostgreSQL persistence & FORCE RLS | 73 tables (68 RLS) | No V27 relational schema/migrator/reconciliation | 81 tables (76 FORCE RLS) via `v27Repositories.ts`, `v27Migrator.ts`, `v27Reconciliation.ts` |
