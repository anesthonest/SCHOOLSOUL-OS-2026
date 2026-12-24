# SchoolSoul OS V27.0 — Data Security & Isolation Report

- **Authentication & RBAC:** Every `/api/v27/*` route requires `requireAuth` and explicit role checks (`LEADERSHIP_ROLES`, `STAFF_ROLES`, `FIN_ROLES`). Unauthenticated probes return `401` (20/20 verified live).
- **Tenant & Row-Level Security:** All 8 new V27 PostgreSQL tables enforce `FORCE ROW LEVEL SECURITY` using `app.current_school_id`. Non-superuser `NOBYPASSRLS` test role `ss_v27_app` saw `0` cross-tenant rows (`V27-17 PASS`).
- **Sector Isolation:** Cross-sector calls to Primary, Secondary, and Higher Ed insights return `403` (`V27-07 PASS`).
- **Parent-Child Isolation:** Parents see zero unlinked alerts and receive `403` on finance intelligence and AI audit endpoints (`V27-14 PASS`).
- **PII Minimization & Safeguarding Exclusion:** `minimizePromptContext()` redacts emails, phone numbers, Uganda NIN-like tokens, and strips safeguarding/medical lines (`V27-10 PASS`, `redactedCount=5`). `ss_ai_audit_logs` stores `prompt_sha256` and operational metadata only (`rawEmailInAudit=false`, `V27-11 PASS`).
- **SQL Injection Prevention:** All queries in `v27Repositories.ts`, `v27Migrator.ts`, and `v27Reconciliation.ts` use parameterized placeholders (`$1, $2, ...`).
- **Fail-Closed Database Mode:** `STORAGE_ENGINE=postgres` without `DATABASE_URL` returns `503 POSTGRES_REQUIRED_UNAVAILABLE` (`V27-18 PASS`).
- **Secrets Hygiene:** `GEMINI_API_KEY` is read strictly server-side from `process.env`; never sent to frontend or logged.
