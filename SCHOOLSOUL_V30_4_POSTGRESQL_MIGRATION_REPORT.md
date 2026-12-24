# SchoolSoul OS V30.4 — PostgreSQL Migration Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS V30.4  
**Gate Status:** **BLOCKED** (Live `DATABASE_URL` not provisioned in this environment; isolated PGlite schema & health checks **PASS**)

---

## 1. Current Storage Posture (Honest Assessment)

- **Active Runtime Engine:** `JSON_OPERATIONAL_STORAGE` (`data/schoolsoul_db.json`).
- **`DATABASE_URL`:** `UNSET`.
- **`STORAGE_ENGINE`:** `UNSET` (defaults to `auto`; fails closed with `503 POSTGRES_REQUIRED_UNAVAILABLE` if set to `postgres` without a reachable DB — verified by `V29-13`).
- **`cutoverPermitted`:** `false` (strictly enforced).
- **Route Audit (`auditRouteStorageCoverage` across 63 route files):**
  - `56` route files reference `readServerDB` / `writeServerDB`.
  - `34` route files contain dual-mode / PostgreSQL repository references.
  - **`25`** route files remain **JSON-only**.

## 2. Isolated PGlite Verification (`V304-07` PASS)

Executed against an isolated in-memory PGlite PostgreSQL instance via `initializeV27RelationalSchema` + `inspectPostgresSchemaHealth`:
- **Total Tables:** **81** (`5` global + **`76` FORCE ROW LEVEL SECURITY** tenant-scoped tables).
- **Migration Ledger Versions Recorded:** **6** (`ss_schema_migrations`).
- **Foreign Keys Verified:** **130**.
- **Sector Conflict Fail-Closed (`SEC-ISO-03` PASS):** Both `jsonToPostgresMigrator.ts` and `v24Migrator.ts` abort with `SECTOR_FIELD_CONFLICT` instead of defaulting conflicting institutions to `SECONDARY`.

## 3. Fourteen Priority Migration Domains

1. Identity & Authentication — Schema & Repo Ready (Live PG Blocked)
2. Institutions & Tenant Management — Schema & Repo Ready (Live PG Blocked)
3. Students & Guardians — Schema & Repo Ready (Live PG Blocked)
4. Staff & Roles — Schema & Repo Ready (Live PG Blocked)
5. Admissions & Registration — Schema & Repo Ready (Live PG Blocked)
6. Attendance — Schema & Repo Ready (Live PG Blocked)
7. Subjects, Classes & Timetables — Schema & Repo Ready (Live PG Blocked)
8. Examinations & Results — Schema & Repo Ready (Live PG Blocked)
9. School Fees & Accounting — Schema & Repo Ready (Live PG Blocked)
10. QR Community — **Partial JSON Dependency** (full PG repository extraction pending)
11. School Market — **Partial JSON Dependency** (full PG order/coupon repository pending)
12. Notifications & Audit Records — Schema & Repo Ready (Live PG Blocked)
13. Documents & Media Metadata — **Partial JSON Dependency** (blob storage unconfigured)
14. Reporting & Operational Summaries — Schema & Repo Ready (Live PG Blocked)

## 4. Safe Cutover & Rollback Procedure

1. Keep `cutoverPermitted: false` until all 10 cutover gates pass.
2. Provision hosted PostgreSQL (`DATABASE_URL` with TLS `sslmode=require`) and set `STORAGE_ENGINE=postgres`.
3. Capture an `AES-256-GCM` encrypted lossless baseline backup before migration.
4. Execute idempotent DDL migrations inside transactions; confirm `ss_schema_migrations` and `inspectPostgresSchemaHealth`.
5. Run row-count, FK, financial, and cross-tenant RLS reconciliation. Abort and retain JSON untouched on any discrepancy.
