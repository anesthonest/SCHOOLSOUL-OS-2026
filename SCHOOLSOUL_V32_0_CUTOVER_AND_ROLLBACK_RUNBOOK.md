# SchoolSoul OS — V32.0 Database Cutover and Rollback Runbook

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Active Mode:** `LOCAL_JSON_DEV` (auto-cutover disabled; explicit authorized approval required).

## 1. Repeatable Cutover Procedure
1. **Verify Source Integrity:** Run `POST /api/v320/reconciliation/dry-run` and record `sourceSha256` (`0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`).
2. **Backup Source & Destination:** Preserve `data/schoolsoul_db.json` (never delete during migration) and create encrypted off-site backups using `BACKUP_ENCRYPTION_KEY` + `BACKUP_S3_*`.
3. **Provision Target Schema:** Execute `runV306Migrations(exec)` against managed PostgreSQL; verify 98 tables / 92 FORCE RLS and zero checksum drift.
4. **Composite-Key-Safe Import:** Remap colliding historical IDs (`students`, `paymentRecords`, `marketListings`, `communityGroups`) using deterministic tenant-scoped key `${schoolId}::${id}` so zero legacy acceptance-tenant records collide or overwrite.
5. **Reconcile:** Verify record counts, foreign keys, `school-acceptance-1796468424301` & `demo-tenant-v20` (`SECONDARY`, `sector_locked = TRUE`), and separated financial ledgers.
6. **Restart & Smoke Test:** Start server with `STORAGE_ENGINE=postgres`, verify `/api/ready`, `/api/v306/cutover/status`, and authenticated CRUD + restart persistence.
7. **Approve Cutover:** Submit authorized approval to `POST /api/v306/cutover/approve` (returns `409` while any gate is open).

## 2. Rollback Procedure
- Halt writes, restore previous `STORAGE_ENGINE` or verified encrypted backup (`schoolsoul_v31_0_baseline_backup.json` matches exact source SHA-256), re-verify checksums, reopen reads before writes, and log rollback audit event.
