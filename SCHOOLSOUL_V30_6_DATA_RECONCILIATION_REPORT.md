# SchoolSoul OS V30.6 — Data Reconciliation Report

**Product:** SchoolSoul OS V30.6  
**Developer:** VINEXSAH TECHNOLOGIES  
**Audit Date:** 2026-12-25  
**Live Managed PG Reconciliation:** **BLOCKED (`DATABASE_URL` unset)**  
**Isolated PGlite Reconciliation Engine (`reconcileV306DomainData`):** **PASS (`V306-05`)**

---

## 1. Live JSON Database Baseline (Pre- & Post-V30.6 Byte-Identical)

| Metric | Value | Status |
|---|---|---|
| File Path | `data/schoolsoul_db.json` | Preserved |
| Pre-V30.6 SHA-256 | `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` | Verified |
| Post-V30.6 SHA-256 | `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` | **IDENTICAL** |
| Legacy `schemaVersion` | `"2026.9.0"` | Preserved |
| Effective Release Marker | `v29SchemaVersion = "2026.29.0"` (17 additive markers) | Preserved |
| Pre-version Backups (`data/backups/*.json`) | 18 snapshot files | Preserved |
| Key Counts | `users=115`, `students=571`, `staff=39`, `subjects=23`, `studentAttendance=1009`, `assessments=6`, `feePayments=0`, `marketListings=306`, `marketOrders=0`, `marketDiscounts=0`, `communityGroups=109`, `auditLogs=697`, `v17Institutions=2` | Unchanged |

---

## 2. Protected Institution Integrity

| Institution ID | Sector | `sectorLocked` | Live JSON Mutated? | Isolated PG Reconciliation Check |
|---|---|---|---|---|
| `school-acceptance-1796468424301` | `SECONDARY` | `true` | NO | **PASS** (queries real `ss_institutions.sector_locked`) |
| `demo-tenant-v20` | `SECONDARY` | `true` | NO | **PASS** (queries real `ss_institutions.sector_locked`) |

---

## 3. Isolated Reconciliation Test Evidence (`V306-05`)

- Tested `reconcileV306DomainData()` inside isolated in-memory PGlite (never touching live `data/schoolsoul_db.json`).
- **Drift Detection:** When source had `1` alumni profile vs target PG `2` (after `V306-03` HTTP `POST`), reconciliation returned `passed=false` (`driftDetected=true`) and cutover gate returned `RECONCILIATION_FAILED`.
- **Exact Match:** When source and target counts aligned and both protected institutions carried `operating_sector='SECONDARY'` and `sector_locked=TRUE`, reconciliation returned `passed=true` (`exactMatchPassed=true`, `protectedIntact=true`).
- **Live Reconciliation Status:** Remains **BLOCKED** until managed PostgreSQL (`DATABASE_URL`) is provisioned and baseline migration is run.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
