# SchoolSoul OS — V26.0 PostgreSQL Migration Matrix

**Target Schema:** `2026.26.0` | **Report Date:** 2026-12-22

## 1. Schema Evolution

| Version | Total Tables | Global Tables | Tenant-Scoped FORCE RLS Tables | Added |
|---|---:|---:|---:|---:|
| V22.0 | 40 | 4 | 36 | 40 |
| V23.0 | 46 | 4 | 42 | 6 |
| V24.0 | 55 | 5 | 50 | 9 |
| V25.0 | 65 | 5 | 60 | 10 |
| **V26.0** | **73** | **5** | **68** | **8** |

## 2. Eight New V26 Tenant-Scoped FORCE RLS Tables

1. `ss_grading_scales`
2. `ss_ple_readiness_records`
3. `ss_transcripts` (DB-level SoD `CHECK`: `approved_by_user_id <> generated_by_user_id`)
4. `ss_tvet_assessments`
5. `ss_timetable_versions`
6. `ss_chart_of_accounts`
7. `ss_financial_periods` (`OPEN` / `CLOSED` / `REOPENED` lock)
8. `ss_bank_reconciliations`

Plus additive columns on `ss_academic_terms` (`period_type`) and `ss_mark_sheets` (`is_published`, `published_at`, `published_by_user_id`).

## 3. Route Module Status

| Module | Status | Notes |
|---|---|---|
| `/api/v26/*` (`v26Operations.ts`) | **PG-First** | Uses `v26AcademicRepo` / `v26FinanceRepo` when PG active, JSON fallback in JSON mode |
| `/api/v25/*` (`v25Operations.ts`) | **PG-First** | Communications, accounting, meals/transport, CSV export PG-first |
| `/api/students`, `/api/admissions`, `/api/attendance` | **PG-First** | Migrated in V25 |
| `/api/roles`, `/api/settings`, `/api/regulations`, `/api/audit` | **PG-First** | Migrated in V23 |
| `academics.ts` (legacy), `higherEd.ts` (legacy), `finance.ts` (legacy) | **JSON Operational** | Schemas & migrators provisioned; HTTP route rewrites pending future batches |

## 4. Measured JSON Footprint (2026-12-22)

Scan of `server/` + `server.ts` (excluding `tests/` and `verifyV*`):
- Files with `readServerDB(` / `writeServerDB(`: **63**
- `readServerDB(` call sites: **563**
- `writeServerDB(` call sites: **377**
- Total call sites: **940**

*(Includes JSON-mode fallback branches inside `v26Operations.ts` while live operational storage remains JSON.)*

## 5. Production Cutover Status

- **Live Operational Engine:** `JSON_OPERATIONAL_STORAGE` (`DATABASE_URL` unset).
- **Remote Managed PostgreSQL:** `NOT_TESTED`.
- **`cutoverPermitted`:** **`false`** (`HYBRID_TRANSITION`, `0/10` gates passed).
