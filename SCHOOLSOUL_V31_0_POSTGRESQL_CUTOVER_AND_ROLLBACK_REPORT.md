# SchoolSoul OS — V31.0 PostgreSQL Cutover and Rollback Readiness Report

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Live Cutover Status:** **BLOCKED** (`DATABASE_URL` and `STORAGE_ENGINE` are **UNSET** in this environment; auto-cutover permanently disabled; zero fake cutover claimed).

## 1. Controlled Cutover Procedure (Ready to Execute Once Live PG Provisioned)
1. **Connection Verification:** Confirm reachable managed PostgreSQL via `DATABASE_URL` (TLS required in production).
2. **Schema & Migration Verification:** Run `runV306Migrations(exec)` (98 tables / 92 FORCE RLS, schema `2026.30.6`, 8-version SHA-256 registry, advisory lock `202630601`). Verify zero `MIGRATION_CHECKSUM_MISMATCH`.
3. **Pre-Cutover Backup:** Snapshot JSON & PostgreSQL, encrypt with `BACKUP_ENCRYPTION_KEY`, upload off-site via `BACKUP_S3_*`, record SHA-256.
4. **Record-Count & FK Reconciliation:** Run `reconcileV306DomainData()` verifying exact match across `users`, `students`, `staff`, `subjects`, `studentAttendance`, `assessments`, `paymentRecords`, `marketListings`, `communityGroups`, `auditLogs`, and `v17Institutions`.
5. **Tenant & Sector Reconciliation:** Confirm both protected institutions (`school-acceptance-1796468424301`, `demo-tenant-v20`) have `operating_sector = 'SECONDARY'` and `sector_locked = TRUE`.
6. **Financial Ledger Reconciliation:** Verify `ss_payment_records` matches `paymentRecords=386`, separated from Market orders (`0`) and platform subscriptions.
7. **Explicit Approval Gate:** `POST /api/v306/cutover/approve` (currently returns `409` while any of `CUT-01`..`CUT-12` fails).

## 2. Rollback Procedure
- Stop incoming writes, restore previous `STORAGE_ENGINE` pointer or verified encrypted backup (`data/backups/schoolsoul_v31_0_baseline_backup.json` matches SHA-256 `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`), re-run integrity checksums, and reopen reads before writes.
- Verified rollback test (`TX_ROLLBACK_VERIFIED`) passed on all 17 CRUD-migrated endpoints in PGlite (`W-A-02`).
