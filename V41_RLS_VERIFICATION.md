# SchoolSoul OS V41.0 — RLS Verification

**Developer:** VINEXSAH TECHNOLOGIES  
**Managed Staging PG RLS Status:** **`BLOCKED_UNCONFIGURED`** (`pgRuntimeNonSuperuser: null`, `pgForceRlsTables: null`)

- **Local isolated PGlite check (`V36-01`, `V37-02`):** PASS (`schoolsoul_app_runtime` non-superuser, `rolbypassrls=false`, missing context `0`/blocked, cross-tenant SELECT/UPDATE/DELETE/INSERT blocked, `92/92` FORCE RLS tables).
- *Note: Local PGlite verification does NOT satisfy external managed PostgreSQL staging requirements.*
- Live query logic is now wired into `POST /api/v400/run-live-checks` to verify real `pg_roles` and `relforcerowsecurity` immediately once staging PG is connected.
