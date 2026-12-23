# SchoolSoul OS — V25.0 Backup & Recovery Report

**Target Schema:** `2026.25.0` | **Report Date:** 2026-12-22

## 1. Verified Pre-V25 Backups

| Artifact | Path | SHA-256 Checksum |
|---|---|---|
| Pre-V25 JSON Database Backup | `data/backups/schoolsoul_db_pre_v25_backup.json` | `0fe9f72434db4584d8bae4f33aff0da4e9d44c2573fef3d56d7a187f3336d062` |
| Pre-V25 Source Archive | `data/backups/src_pre_v25_backup.tar.gz` | `4531c7cef183a8c16750c549973417f756658302aa8a3ef1f48742e0891dd2c2` |

## 2. Live Database Integrity & Post-Startup-Migration Checksum

- Live `data/schoolsoul_db.json` SHA-256 (after V25 additive startup migration `runV25AdditiveMigrations` ran on dev server boot): `a5c5129114f405f1b370e6477412efd48efdf6fe480f942ac491e4d8b05cef8a`.
- Exact diff vs `data/backups/schoolsoul_db_pre_v25_backup.json`:
  - `changedArrayCounts: {}` — **zero existing records altered, duplicated, or deleted.**
  - `addedKeys`: `["v25SchemaVersion", "v25MigrationHistory", "communicationMessages", "accountingEntries", "boardingAttendanceLogs", "housePointsLogs", "pocketMoneyLedger", "primaryMealsTransportLogs"]`.
  - All 4 verification suites (V25, V24, V23, V22) verified `preSha === postSha` (`a5c5129114f4...`).

## 3. Isolated Recovery & Rollback Evidence

- **V25 Additive JSON Migration & Rollback (`V25-MIG-01`):** PASS (in-memory only — `ver=2026.25.0, migrated=true, idempotent=true, rolledBack=true`).
- **V24 Additive JSON Migration & Rollback (`V24-L-01`):** PASS (in-memory only — `rolledBack=true`).
- **V23 Additive JSON Migration & Rollback (`V23-MIG-01`):** PASS (in-memory only — `rollback=true`).
- **V22 Snapshot Export & Isolated PG Restore (`V22-BKP-11`):** PASS (`allCountsMatched=true, restoredStudents=573`, isolated PGlite database — never touched live JSON).
- **V22 Schema Rollback & Clean Re-apply (`V22-RB-12`):** PASS (`dropped=46, afterDrop=0, afterReapply=40`).

## 4. Rollback Procedure (If Ever Needed)

1. Stop the dev/application server.
2. Restore JSON database from backup: `cp data/backups/schoolsoul_db_pre_v25_backup.json data/schoolsoul_db.json`.
3. Verify checksum matches `0fe9f72434db4584d8bae4f33aff0da4e9d44c2573fef3d56d7a187f3336d062`.
4. To roll back source code, extract `data/backups/src_pre_v25_backup.tar.gz` into an isolated directory first, inspect, and restore selectively.
5. Note: Never run destructive restores against live data without first taking a fresh checksummed snapshot.
