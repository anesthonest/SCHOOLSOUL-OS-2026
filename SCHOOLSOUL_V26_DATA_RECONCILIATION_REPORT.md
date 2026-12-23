# SchoolSoul OS — V26.0 Data Reconciliation Report

**Target Schema:** `2026.26.0` | **Environment:** Local PGlite PostgreSQL 19.0 WASM | **Report Date:** 2026-12-22

## 1. V26 Academic & Finance Reconciliation (`V26-REC-01` — PASS)

Measured from `RECONCILIATION_V26_JSON`:

| Entity | JSON Source | PostgreSQL Target | Variance | Status |
|---|---:|---:|---:|---|
| Students | 571 | 571 | 0 | MATCH |
| Subjects | 23 | 23 | 0 | MATCH |
| Assessments | 6 | 6 | 0 | MATCH |
| Mark Sheets | 15 | 15 | 0 | MATCH |
| Student Marks | 300 | 300 | 0 | MATCH |
| Report Cards | 75 | 75 | 0 | MATCH |
| Guardians | 155 | 155 | 0 | MATCH |
| Admissions | 1 | 1 | 0 | MATCH |
| Student Attendance | 1009 | 1009 | 0 | MATCH |
| Timetable Slots | 30 | 30 | 0 | MATCH |
| Fee Accounts | 398 | 398 | 0 | MATCH |
| Payment Records | 386 | 386 | 0 | MATCH |
| Fee Receipts | 180 | 180 | 0 | MATCH |

New V26 tables (migrated clean, empty baseline): `gradingScales: 0`, `pleReadinessRecords: 0`, `transcripts: 0`, `tvetAssessments: 0`, `timetableVersions: 0`, `chartOfAccounts: 0`, `financialPeriods: 0`, `bankReconciliations: 0`.

- **FK Orphans:** `0`
- **Cross-Ledger Mix Count:** `0`
- **Discrepancies:** `[]`
- **`v26Passed`:** `true`

## 2. Live JSON vs Pre-V26 Backup Integrity

- `changedArrayCounts: {}` (zero existing records altered, added, or deleted).
- Protected institutions verified intact:
  - `school-acceptance-1796468424301`: `SECONDARY`, `sectorLocked: true`.
  - `demo-tenant-v20` (`St. Jude International Academy (DEMO)`): `SECONDARY`, `sectorLocked: true`.
