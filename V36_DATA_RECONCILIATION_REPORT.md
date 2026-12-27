# V36.0 DATA RECONCILIATION REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Quarantine Endpoint:** `GET /api/v360/quarantine-manifest` (admin-only, zero PII)

---

## Core Records & Financial Totals Verified

| Collection / Ledger | Live JSON | Isolated PGlite | Result |
|---------------------|----------:|----------------:|--------|
| `students` | 571 | **571** | EXACT |
| `studentAttendance` | 1,009 | **1,009** | EXACT |
| `paymentRecords` (`SCHOOL_FEES`) | 386 (`250,895,000` UGX) | **386 (`250,895,000` UGX)** | EXACT |
| `marketListings` | 306 | **306** | EXACT |
| `communityGroups` / `communityMessages` | 109 / 109 | **109 / 109** | EXACT |
| `ss_v330_id_map` | 6,634 | **6,634** | EXACT |

## Quarantined Legacy Records Missing `schoolId` (`703` Total — Never Auto-Assigned)

| Collection | Missing `schoolId` | Total | Quarantine Policy |
|------------|-------------------:|------:|-------------------|
| `users` | **2** (`Former Headteacher` accounts) | 115 | `OPERATOR_BACKFILL_REVIEW` |
| `staffProfiles` | **2** | 2 | `OPERATOR_BACKFILL_REVIEW` |
| `auditLogs` | **663** | 697 | `GLOBAL_AUDIT_ARCHIVE` |
| `notifications` | **36** | 36 | `LEGACY_NOTIFICATION_ARCHIVE` |

- `36/36` `paymentRecords` without `studentId` carry valid `invoiceId` (`13,695,000` UGX) — **0 true orphans**.
- `8` `usr-pending-*` cross-entity IDs (`users` ↔ `students`/`staff`) preserved cleanly without deletion.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
