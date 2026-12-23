# SchoolSoul OS — V26.0 Backup & Recovery Report

**Target Schema:** `2026.26.0` | **Report Date:** 2026-12-22

## 1. Verified Pre-V26 Backups

| Artifact | Path | SHA-256 Checksum |
|---|---|---|
| Pre-V26 JSON DB Backup | `data/backups/schoolsoul_db_pre_v26_backup.json` | `a5c5129114f405f1b370e6477412efd48efdf6fe480f942ac491e4d8b05cef8a` |
| Pre-V26 Source Archive | `data/backups/src_pre_v26_backup.tar.gz` | `cd8098ac0f6803a6a7677cf125811b366dd23e0cf98e90873581e76a194d3f1f` |

## 2. Post-V26 Live Database Checksum & Diff

- Live `data/schoolsoul_db.json` SHA-256: `9f115b5eb6daee17815a39a1c2d4e073c274eaf65df7e88023cfaee6c3549eda`.
- Diff vs pre-V26 backup:
  - `changedArrayCounts: {}` (zero existing records modified, duplicated, or deleted).
  - Strictly additive keys added: `v26SchemaVersion` (`"2026.26.0"`), `v26MigrationHistory`, `v26GradingScales`, `v26PleReadinessRecords`, `v26Transcripts`, `v26TvetAssessments`, `v26TimetableVersions`, `v26ChartOfAccounts`, `v26FinancialPeriods`, `v26BankReconciliations`.
- All 5 automated verification suites (V26, V25, V24, V23, V22) verified `preSha === postSha` (`9f115b5eb6da...`).

## 3. Isolated Recovery & Rollback Evidence

- `V26-MIG-01` PASS: in-memory additive migration, idempotency, and rollback verified.
- `V25-MIG-01`, `V24-L-01`, `V23-MIG-01`, `V22-MIG-03` PASS (in-memory rollbacks).
- `V22-BKP-11` PASS: relational snapshot export & isolated PGlite restore (`allCountsMatched=true, restoredStudents=573`).
- `V22-RB-12` PASS: schema drop & clean re-apply (`dropped=46, afterDrop=0, afterReapply=40`).

## 4. Rollback Procedure

1. Stop the application server.
2. Restore JSON DB: `cp data/backups/schoolsoul_db_pre_v26_backup.json data/schoolsoul_db.json`.
3. Verify SHA-256 matches `a5c5129114f405f1b370e6477412efd48efdf6fe480f942ac491e4d8b05cef8a`.
4. To roll back source code, extract `data/backups/src_pre_v26_backup.tar.gz` into a temporary directory first, compare, and restore selectively.
