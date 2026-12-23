# SchoolSoul OS — V23.0 Security & Tenant Isolation Report
## Database-Level Protections
- **PostgreSQL `FORCE ROW LEVEL SECURITY`:** Enabled on all **`42` tenant-scoped tables** using parameterized `set_config('app.current_school_id', ..., true)`.
- **Pool-Reuse Safety (`V23-POOL-12`):** Confirmed transaction-local `set_config(..., true)` resets automatically on `COMMIT`/`ROLLBACK` — a subsequent transaction under non-superuser role `schoolsoul_v23_app` without setting tenant context saw **`0` rows**.
- **Non-Superuser Cross-Tenant Tests (`V22-RLS-06`):** Tenant A saw only own learner (`1`), cross-tenant `SELECT` for Tenant B returned `0`, cross-tenant `INSERT` blocked by RLS `WITH CHECK`, and St. Jude saw `0` `demo-tenant-v20` rows.
- **Database Integrity Constraints:**
  - Immutable completed payment trigger (`trg_ss_immutable_payments`) blocks `DELETE` and silent financial-field `UPDATE` (`IMMUTABLE_PAYMENT`).
  - Segregation of Duties `CHECK` constraints block self-approval on both `ss_school_regulations` (`chk_ss_reg_sod`) and `ss_approval_requests` (`chk_ss_approval_sod`).
  - Idempotent partial `UNIQUE` indexes block duplicate payment keys and transaction references.

## Application-Layer Security Fixes in V23
- **`server/routes/audit.ts`:** Closed pre-existing unauthenticated `POST /api/audit` gap (`requireAuth` added) and added strict tenant scoping on `GET /api/audit`.
- **`server/routes/regulations.ts`:** Enforced Draft regulation hiding for non-executive roles on the PostgreSQL code path (`admin=2, teacher=1, tenantB=0`).
- **`server/routes/roles.ts`:** Enforced School Owner authority guard on PostgreSQL role updates and cross-tenant `403` protection.
- **Fail-Closed Storage:** `STORAGE_ENGINE=postgres` without `DATABASE_URL` returns HTTP **`503` (`POSTGRES_REQUIRED_UNAVAILABLE`)** — never silently writes JSON.
- **Parameterized SQL:** All V23 repository methods bind inputs via `$1..$n` placeholders.
- **Zero Live Settlement:** `liveSettlementEnabled` remains `false`; no credentials exposed.
