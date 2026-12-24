# SchoolSoul OS V29.0 — Data Integrity Report

**Live Database:** `data/schoolsoul_db.json`  
**Post-V29 SHA-256:** `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`  
**Pre-V29 SHA-256:** `5b98aa707e7442be09ebb2f97e185625407fb90a6577ec0f722b36cc9b90efb0`  
**Exact Diff:** `added: ["v29SchemaVersion", "v29MigrationHistory"]`, `removed: []`, `changed: []` (`306` → `308` keys).

## Live Record Counts (Verified Post-V29)
| Collection | Count | Collection | Count |
|---|---|---|---|
| `users` | 115 | `paymentRecords` | 386 |
| `students` | 571 | `feeReceipts` | 180 |
| `staff` | 39 | `studentAttendance` | 1,009 |
| `guardians` | 155 | `timetableSlots` | 30 |
| `subjects` | 23 | `roles` | 22 |
| `assessments` | 6 | `auditLogs` | 697 |
| `markSheets` | 15 | `accountRequests` | 65 |
| `studentMarks` | 300 | `schoolQRCodes` | 5 |
| `reportCards` | 75 | `communityGroups` | 109 |
| `marketListings` | 306 | `marketOrders` | 0 |

## Known Legacy Advisories (Preserved Untouched — No Fabricated Data)
- `9` user records with empty `password_hash` (left null in PG migration without fabricating credentials).
- `6` user records with blank/non-standard status (normalized to `ACTIVE` in `ss_tenant_memberships` during PG migration).
- `45` legacy `accountRequests` referencing missing `user_id` records (preserved in JSON source; excluded from FK table without fabricating users).
