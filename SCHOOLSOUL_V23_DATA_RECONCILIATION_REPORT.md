# SchoolSoul OS — V23.0 Data Reconciliation Report
**Source Snapshot:** `data/backups/schoolsoul_db_pre_v23_backup.json`  
**Source SHA-256:** `1c8d471cd6e5fae82249a7dc90d7c5eda55bf8d57d4fc7bb370a500d2eb61b1b`  
**Target Engine:** Isolated local PostgreSQL 19.0 (PGlite 0.6.4)  
**Reconciliation Engine:** `server/db/relational/reconciliation.ts`

## Summary
- **Completion:** **`100%`** (`28/28` populated tables matched)
- **Foreign-Key Orphans:** **`0`**
- **Cross-Tenant Ownership Mismatches:** **`0`**
- **Sector Lock Check:** **`114/114` institutions locked (`unlockedCount: 0`)**
- **Unresolved Conflicts:** **`0`** (`[]`)
- **Overall Result:** **`PASS`**

## Financial Totals Reconciliation (UGX)
| Segment | Source JSON (UGX) | Target PostgreSQL (UGX) | Match |
|---|---:|---:|---|
| Main (`school-acceptance-1796468424301`) | `750,000` | `750,000` | **EXACT** |
| Demo (`demo-tenant-v20`) | `115,800,000` | `115,800,000` | **EXACT** |
| All Non-Demo Combined | `135,095,000` | `135,095,000` | **EXACT** |

## Historical Legacy Data Notes (Preserved Without Data Loss)
- `108` duplicate legacy student PKs (`std-test-rec-1` across historical test runs) deterministically tenant-scoped (`${schoolId}::${rawId}`), preserving `legacyId` in `metadata`.
- `65` duplicate legacy `(schoolId, admissionNumber)` rows (`ADM-TEST-1`) deterministically disambiguated (`legacyAdmissionNumber` retained in `metadata`).
- `108` duplicate legacy payment PKs (`pay-test-001`) deterministically tenant-scoped (`legacyId` retained in `metadata`).
- `112` stub `ss_institutions` entries registered (`is_legacy_test = true`, `sector_locked = true`) alongside the `2` active `v17Institutions` so zero historical rows were dropped and every foreign key holds strictly.
