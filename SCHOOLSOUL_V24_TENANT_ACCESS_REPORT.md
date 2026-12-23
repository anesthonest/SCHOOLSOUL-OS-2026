# SchoolSoul OS — V24.0 Tenant Access & Isolation Report

**Release:** V24.0 (`2026.24.0`)  
**Total Relational Tables:** `55` (`5` global + `50` tenant-scoped with `FORCE ROW LEVEL SECURITY`)  
**Verification Engine:** Local PGlite (PostgreSQL 19.0 WASM) — Remote managed PostgreSQL not yet tested

## 1. Row-Level Security Verification (`V24-RLS-01`)

- All `50` tenant-scoped tables have `FORCE ROW LEVEL SECURITY` enabled (`forceRls=50/50` in `V24-DB-01`).
- Because the default PGlite connection runs as a superuser that bypasses RLS, `V24-RLS-01` explicitly created a restricted role (`ss_v24_rls_tester NOLOGIN NOBYPASSRLS`) and ran cross-tenant queries under `SET LOCAL ROLE ss_v24_rls_tester` inside `withTenantContext`.
- **Measured Result:** `crossReadRows=0`, `crossApiWrite=404` (tenant B could neither read tenant A rows via SQL nor mutate tenant A records via HTTP API).
- **Pool Leakage Regression (`V23-POOL-12`):** `visibleRowsWithoutTenantContext=0` after `COMMIT`/`ROLLBACK`.

## 2. Institution Concurrency & Sector-Lock Enforcement (`V24-INST-01`)

| Test Action | Expected Status | Measured Status |
|---|---:|---:|
| Valid profile update with current version | `200` | `200` |
| Stale optimistic lock version update | `409` | `409` |
| Cross-sector change via `PUT /api/school/profile` | `403` | `403` |
| Cross-sector change via `PUT /api/sector/config` | `403` | `403` |
| Valid within-sector config update | `200` | `200` |

## 3. Onboarding Verification Gate & Atomic Provisioning (`V24-ONB-01`)

- `POST /api/onboarding/register` (with `x-idempotency-key`) → `201`
- `POST /api/onboarding/provision` before verification → `403` (blocked)
- `POST /api/onboarding/verify` → `200`
- `POST /api/onboarding/provision` (1st call) → `201`
- `POST /api/onboarding/provision` (2nd call, idempotent replay) → `prov2Idem=true`
- `GET /api/onboarding/status/:reference` → `200`

## 4. Production Isolation Caveat

While local PostgreSQL RLS isolation passed under a `NOBYPASSRLS` role, **remote managed PostgreSQL** role grants, connection pooling (e.g., PgBouncer transaction pooling), and live network TLS settings have not yet been tested because `DATABASE_URL` is not configured in this environment.
