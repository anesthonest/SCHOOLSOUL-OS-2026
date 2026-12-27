# V35.0 DATABASE DEPLOYMENT REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Managed PostgreSQL Status:** **`BLOCKED`** *(`DATABASE_URL`, `STORAGE_ENGINE`, and `PGSSLMODE` are `UNSET`)*

---

## Route Classification Audit (`71` Total Route Files)

- **PostgreSQL-aware routes:** **`70 / 71`**
- **JSON-only routes:** **`0 / 71`**
- **Static reference route:** **`1 / 71`** (`server/routes/globalFramework.ts`)
  - `GET /countries` & `GET /country/:countryCode` serve static multi-country curriculum reference packs (`200`).
  - Mutating endpoints (`PUT /school-config/:schoolId`, `POST /transfer/submit`, `POST /organizations`) require `requireAuth` + `requireRoles`.
  - **`GET /audit-logs` hardened in V35.0** with `requireAuth` + `requireRoles(...)` (`401` unauth / `403` student / `200` admin).

## Isolated PostgreSQL (PGlite) Verification Note

Embedded PGlite (`@electric-sql/pglite` under `/tmp/v22-pgtest`) verified `98` tables / `92` `FORCE ROW LEVEL SECURITY` policies, parameterized queries, foreign keys, Segregation-of-Duties `CHECK` constraints, migrations, rollback, and repeat-import idempotency. **Embedded PGlite is NOT a substitute for a managed production PostgreSQL instance.**

## Reversible Staging Cutover Procedure (Requires Explicit Human Authorization)

1. Provision managed PostgreSQL 15+ staging instance with TLS (`PGSSLMODE=require`) and point-in-time recovery snapshots.
2. Supply `DATABASE_URL` via secure environment injection (never log or commit).
3. Run `runV306Migrations()` and `runIsolatedPgMigrationRehearsal()` against the **staging** target first.
4. Reconcile exact row counts, `SUM(amount_paid) = 250,895,000 UGX`, `FORCE RLS` under a **non-superuser** application role, route smoke tests, restart persistence, and rollback.
5. Only after explicit human approval, set `STORAGE_ENGINE=postgres` on production (fail-closed `HTTP 503` guard already verified).

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
