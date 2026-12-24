# SchoolSoul OS V27.0 — Data Reconciliation Report

## 1. Pre-V27 vs Post-V27 Live JSON Store Integrity
| Artifact | SHA-256 |
|---|---|
| `data/backups/schoolsoul_db_pre_v27_backup.json` | `9f115b5eb6daee17815a39a1c2d4e073c274eaf65df7e88023cfaee6c3549eda` |
| `data/backups/src_pre_v27_backup.tar.gz` | `3760e2918a05b8d61cf13207633b3748cfe3b9e486d7b803a4f357f4960b0754` |
| `data/schoolsoul_db.json` (post additive startup migration) | `b89b7668c992a5c39022dc5133131b0bb01877eebe8978f0204b6bfbca0b0de4` |

- **Added Keys (10 strictly additive empty structures):** `v27SchemaVersion`, `v27MigrationHistory`, `v27EarlyWarningRules`, `v27IntelligenceAlerts`, `v27LearnerInterventions`, `v27ForecastSnapshots`, `v27AiAuditLogs`, `v27AiActionProposals`, `v27AutomationRules`, `v27AutomationJobs`.
- **Removed Keys:** `[]`
- **Changed Existing Array Counts:** `{}` (zero existing records modified, added, or removed).
- **Post-migration Test Stability:** `V27-19`, `V26`, `V25`, and `V24` all confirmed `b89b7668c992...` unchanged before and after execution.

## 2. JSON-to-PostgreSQL (PGlite) Reconciliation (`runV27Reconciliation`)
- **Result:** `v27Passed: true`, `discrepancies: []`
- **Verified Counts:** `students: 571/571`, `guardians: 155/155`, `admissions: 1/1`, `attendance: 1009/1009`, `timetableSlots: 30/30`, `subjects: 23/23`, `assessments: 6/6`, `markSheets: 15/15`, `studentMarks: 300/300`, `reportCards: 75/75`, `feeAccounts: 398/398`, `payments: 386/386`, `receipts: 180/180`, `users: 115/115`, `roles: 22/22`, `fkOrphanCount: 0`, `crossLedgerMixCount: 0`.
- **Protected Institutions Verified:**
  - `school-acceptance-1796468424301` (`SECONDARY`, `sectorLocked: true`)
  - `demo-tenant-v20` (`SECONDARY`, `sectorLocked: true`)
