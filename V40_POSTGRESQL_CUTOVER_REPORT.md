# SchoolSoul OS V40.0 — PostgreSQL Cutover Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Status:** **`NOT_CONFIGURED` / `BLOCKED`** (External Managed PostgreSQL 16 not yet provisioned)

## Evidence
- `DATABASE_URL`, `PGSSLMODE`, `PGSSLROOTCERT`, and `STORAGE_ENGINE` are all **`UNSET`**.
- `npx tsx scripts/verifyStagingEnv.ts` honestly returns `managedPostgres.status = "BLOCKED_UNCONFIGURED"`.
- Route audit: **`73/74` route files PG-aware**, `0` JSON-only, `1` static reference (`server/routes/globalFramework.ts`).
- Isolated local PGlite verification (`V30.6`, `V37.0`) passed (`98/98` tables, `8` registry migrations, transaction rollback verified) — **strictly NOT counted as managed PostgreSQL staging.**
- **Required owner action:** Provision managed PostgreSQL 16 with `deploy/render.staging.yaml`, create non-superuser `schoolsoul_app_runtime`, set `DATABASE_URL` + `PGSSLMODE=verify-full` + `STORAGE_ENGINE=postgres`, and run `npx tsx scripts/verifyStagingEnv.ts`.
