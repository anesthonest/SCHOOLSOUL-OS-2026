# SchoolSoul OS — V32.0 Database Migration Reconciliation Report

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Measured by:** `POST /api/v320/reconciliation/dry-run` (read-only, idempotent, `sourceMutated: false`)  
**Source SHA-256:** `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`

## 1. Global Primary-Key Collision Audit (Real Production-Impact Finding!)
| Collection | Total Records | Unique Global IDs | Global Collisions | Requires Composite Remap (`schoolId::id`) |
|---|---|---|---|---|
| `users` | `115` | `115` | `0` | No |
| `students` | `571` | `463` | **`108`** | **YES** |
| `staff` | `39` | `39` | `0` | No |
| `subjects` | `23` | `23` | `0` | No |
| `studentAttendance` | `1009` | `1009` | `0` | No |
| `assessments` | `6` | `6` | `0` | No |
| `paymentRecords` | `386` | `278` | **`108`** | **YES** |
| `marketListings` | `306` | `12` | **`294`** | **YES** |
| `marketOrders` | `0` | `0` | `0` | No |
| `communityGroups` | `109` | `1` | **`108`** | **YES** |
| `auditLogs` | `697` | `697` | `0` | No |

*Root Cause:* Historical `school-acceptance-*` test tenants reused generic seed IDs (e.g., `std-test-rec-1`). Live `data/schoolsoul_db.json` was **NOT** altered; future PG import must remap colliding IDs using tenant-scoped composite keys (`schoolId::id`).

## 2. Financial Separation & Protected Institutions
- `paymentRecords`: `386` (School Fees) | `marketOrders`: `0` (School Market) | `platformSubscriptions`: `0` — **strictly separated**.
- `school-acceptance-1796468424301`: `SECONDARY`, `sectorLocked: true` — **INTACT**
- `demo-tenant-v20`: `SECONDARY`, `sectorLocked: true` — **INTACT**
