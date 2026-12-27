# SchoolSoul OS — V31.0 Database Integrity and Protected Institution Report

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Integrity Verdict:** **WORKING (Byte-Identical Baseline Preserved)**

## 1. Authoritative Measurements (Verified Before & After V31.0)
- **Live JSON Store:** `data/schoolsoul_db.json`
- **Baseline & Final SHA-256:** `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`
- **V31.0 Recovery Backup:** `data/backups/schoolsoul_v31_0_baseline_backup.json` — **exact SHA-256 match** (`0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`)
- **Total Backup Files in `data/backups/`:** `31` (30 pre-existing + 1 new V31.0 baseline recovery copy)
- **Schema Metadata (Unchanged / Never Downgraded):**
  - `schemaVersion`: `"2026.9.0"` (base compatibility marker)
  - `v29SchemaVersion`: `"2026.29.0"`
  - Isolated PG migration target: `"2026.30.6"` (98 tables / 92 FORCE RLS)

## 2. Authoritative Record Counts
| Collection | Count | Note |
|---|---|---|
| `users` | `115` | Preserved |
| `students` | `571` | Preserved |
| `staff` | `39` | Preserved |
| `subjects` | `23` | Preserved |
| `studentAttendance` | `1009` | Preserved |
| `assessments` | `6` | Preserved |
| `paymentRecords` | `386` | Authoritative ledger field (`feePayments` legacy alias is `null`) |
| `marketListings` | `306` | Preserved |
| `marketOrders` | `0` | Preserved |
| `marketDiscounts` | `0` | Preserved |
| `communityGroups` | `109` | Preserved |
| `auditLogs` | `697` | Preserved |
| `v17Institutions` | `2` | Both protected & locked |

## 3. Protected Institutions
- `school-acceptance-1796468424301`: `operatingSector = "SECONDARY"`, `sectorLocked = true` — **INTACT**
- `demo-tenant-v20`: `operatingSector = "SECONDARY"`, `sectorLocked = true` — **INTACT**
