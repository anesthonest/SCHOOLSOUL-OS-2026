# SchoolSoul OS V37.0 — Managed PostgreSQL Deployment Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V37.0 (Baseline: V36.0)  
**Managed Staging PostgreSQL Status:** **`BLOCKED`** (`DATABASE_URL`, `PGSSLMODE`, `STORAGE_ENGINE` are `UNSET`)  
**Honest Release Classification:** `INTERNAL TESTING READY`

---

## 1. Environment Check

| Variable | Current Status | Required for Staging |
| --- | --- | --- |
| `DATABASE_URL` | `UNSET` | Non-superuser `schoolsoul_app_runtime` connection URL |
| `PGSSLMODE` | `UNSET` | `verify-full` (recommended) or `require` |
| `PGSSLROOTCERT` | `UNSET` | Optional CA root cert path or PEM for `verify-full` |
| `STORAGE_ENGINE` | `UNSET` | `postgres` |

---

## 2. Architectural Note

SchoolSoul OS already implements a complete `pg.Pool` + `DATABASE_URL` + `PGSSLMODE` relational architecture (`98/98` tables, `92/92` FORCE RLS policies, `8` versioned migrations). Rather than replacing the existing architecture or authentication system with an incompatible ORM/auth stack, V37.0 preserves the existing PostgreSQL layer and awaits an external managed staging PostgreSQL `DATABASE_URL`.

---

## 3. Verification Matrix

| Check | Local Isolated PGlite | Managed Staging PG |
| --- | --- | --- |
| Schema migrations (`8` versions) | **PASS** | **BLOCKED** (no `DATABASE_URL`) |
| Non-superuser RLS (`schoolsoul_app_runtime`) | **PASS** | **BLOCKED** |
| Transaction rollback integrity | **PASS** | **BLOCKED** |
| Cross-sector locking | **PASS** | **BLOCKED** |
| Fail-closed HTTP `503` when PG required & absent | **PASS** (`V306-04`, `W-A-03`) | **BLOCKED** |
| Real TLS/SSL handshake & pooling across network | Not applicable to embedded PGlite | **BLOCKED** |

---

## 4. Operator Provisioning Checklist

1. Provision an isolated managed PostgreSQL staging database (e.g. RDS, Neon, Supabase, Render, or Cloud SQL with TCP/SSL).
2. Create a non-superuser runtime role `schoolsoul_app_runtime` with `NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`.
3. Configure `DATABASE_URL`, `PGSSLMODE=verify-full`, optional `PGSSLROOTCERT`, and `STORAGE_ENGINE=postgres` using `/deploy/staging.env.example`.
4. Run `runV306Migrations` with an owner/migration account, then start the server using `schoolsoul_app_runtime`.
5. Run `runStagingIntegrityProbe(exec, 'MANAGED_STAGING_PG')` and confirm `GET /api/v370/postgres/diagnostics` reports connected pool + active SSL.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
