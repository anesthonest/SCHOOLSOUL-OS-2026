# SchoolSoul OS V27.0 — PostgreSQL Migration Matrix

## 1. Schema Evolution Summary
- **V26 Baseline:** 73 tables (5 global + 68 tenant-scoped `FORCE RLS`).
- **V27 Addition (`2026.27.0`):** +8 tenant-scoped `FORCE RLS` tables -> **81 total tables (5 global + 76 FORCE RLS)**.
  1. `ss_early_warning_rules`
  2. `ss_intelligence_alerts`
  3. `ss_learner_interventions`
  4. `ss_forecast_snapshots`
  5. `ss_ai_audit_logs`
  6. `ss_ai_action_proposals`
  7. `ss_automation_rules`
  8. `ss_automation_jobs`

## 2. Operational JSON Call-Site Footprint (Excludes `tests/` & `server/tests/`)
| Metric | V26 Baseline | V27 Current | Delta |
|---|---:|---:|---:|
| Files with JSON access | 63 | 64 | +1 (`server/routes/v27Operations.ts`) |
| `readServerDB(` calls | 563 | 586 | +23 |
| `writeServerDB(` calls | 377 | 388 | +11 |
| **Total JSON call sites** | **940** | **974** | **+34** (dual-mode fallback while `DATABASE_URL` unset) |

## 3. Cutover Status
- `activeStorage`: `JSON_OPERATIONAL_STORAGE`
- `managedPostgresUrlConfigured`: `false` (`DATABASE_URL` unset)
- `cutoverPermitted`: `false`
- **Verification Environment:** Local isolated **PGlite (PostgreSQL 19.0 WASM)**. Remote managed PostgreSQL remains untested.
