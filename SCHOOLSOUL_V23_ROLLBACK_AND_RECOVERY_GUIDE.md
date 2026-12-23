# SchoolSoul OS — V23.0 Rollback & Recovery Guide

## 1. Protected Recovery Artifacts
- Pre-V23 JSON Backup: `data/backups/schoolsoul_db_pre_v23_backup.json` (SHA-256: `1c8d471cd6e5fae82249a7dc90d7c5eda55bf8d57d4fc7bb370a500d2eb61b1b`)
- Pre-V23 Source Backup: `data/backups/src_pre_v23_backup.tar.gz` (SHA-256: `93bdc67096b3a45e9b9b253be824e8c3bb856cbab0b9cb1866807e23425b82e2`)
- Never delete `data/schoolsoul_db.json` or `data/backups/*` until managed PostgreSQL cutover and post-cutover verification succeed.

## 2. Reversible Rollback Procedures
1. **Application Storage Engine Rollback:** Set `STORAGE_ENGINE=json` and restart the server. Migrated routes will cleanly serve from JSON without code changes.
2. **Additive V23 JSON Metadata Rollback:** Invoke `rollbackV23AdditiveMigration(db)` (`server/db/v23OperationalMigration.ts`). Preserves all institutional data.
3. **PostgreSQL Relational Schema Rollback (Isolated / Pre-Cutover Only):** Invoke `rollbackV22RelationalSchema(exec)` (`server/db/relational/jsonToPostgresMigrator.ts`). Drops all `46` `ss_*` tables and trigger cleanly in reverse dependency order (`46 → 0`), verified in `V22-RB-12`.
4. **Snapshot Export & Restore:** Use `exportRelationalBackupSnapshot(exec)` and `restoreRelationalBackupSnapshotTx(exec, snapshot)` (`server/db/relational/repositories.ts`). Verifies SHA-256 checksum before inserting and fails closed on mismatch (`BACKUP_CHECKSUM_MISMATCH`).
5. **Emergency JSON Restore:** Copy `data/backups/schoolsoul_db_pre_v23_backup.json` to `data/schoolsoul_db.json` after verifying SHA-256 checksum, then restart the server.

## 3. Production Cutover Checklist
Do **not** set `STORAGE_ENGINE=postgres` in production until all 10 gates reported by `GET /api/v22/storage/cutover-gate` return `passed: true` and `cutoverPermitted: true`.
