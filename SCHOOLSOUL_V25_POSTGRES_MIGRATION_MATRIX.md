# SchoolSoul OS — V25.0 PostgreSQL Migration Matrix

**Target Schema:** `2026.25.0` | **Report Date:** 2026-12-22

## 1. Schema Evolution Summary

| Release | Total Tables | Global Tables | Tenant-Scoped FORCE RLS Tables | New Tables Added |
|---|---:|---:|---:|---:|
| V22.0 | 40 | 4 | 36 (later 42 w/ V23 DDL) | 40 |
| V23.0 | 46 | 4 | 42 | 6 |
| V24.0 | 55 | 5 | 50 | 9 |
| **V25.0** | **65** | **5** | **60** | **10** |

## 2. Ten New V25 Tenant-Scoped FORCE RLS Tables

1. `ss_student_documents`
2. `ss_student_timeline`
3. `ss_digital_id_cards`
4. `ss_class_assignment_logs`
5. `ss_nursery_competencies`
6. `ss_dormitories`
7. `ss_bed_allocations`
8. `ss_exeat_passes` (includes DB-level SoD `CHECK`: `reviewed_by_user_id <> requested_by_user_id`)
9. `ss_communication_messages` (strict channel / provider_status / delivery_status `CHECK`s)
10. `ss_accounting_entries` (`SCHOOL_FEES` vs `PLATFORM_SUBSCRIPTION` `CHECK` + single-sided line invariant)

Plus additive columns on timetable slots for approval workflow and double-period flagging.

## 3. Operational Route Migration Status

| Route Module / Endpoint Group | V25 Status | Persistence Path |
|---|---|---|
| `server/routes/admissions.ts` (`PUT /:id`, `POST /:id/enroll`) | **PG-First** | `operationsRepo` + `v25StudentRepo` (JSON fallback) |
| `server/routes/students.ts` (`GET /`, `GET /:id`, `POST /`, `POST /promote`, `GET/POST /guardians`, `POST /:id/digital-id`, `POST /:id/qr-revoke`, `POST /verify-qr`) | **PG-First** | `v25StudentRepo` (JSON fallback) |
| `server/routes/attendance.ts` (`GET /students`, `POST /students/batch`, `GET /summary`) | **PG-First** | `v25AttendanceRepo` (JSON fallback) |
| `server/routes/v25Operations.ts` (`/communications`, `/accounting/*`, `/primary/meals-transport`, `/export/:entity`, `/status`, `/providers/status`) | **PG-First** | `v25OpsRepo` / `ss_audit_events` (JSON fallback where applicable) |
| `server/routes/v25Operations.ts` (`/boarding/*`) | **Hybrid / JSON** | JSON arrays (`boardingAttendanceLogs`, `housePointsLogs`, `pocketMoneyLedger`); PG schema provisioned for dorms/beds/exeats |
| `server/routes/academics.ts` (timetable solver endpoints, nursery, boarding) | **Hybrid / JSON** | Timetable solver runs deterministically in-memory; nursery/boarding HTTP routes remain JSON fallback |
| `server/routes/higherEd.ts`, `finance.ts`, `staff.ts`, etc. | **Not Yet Migrated** | JSON operational storage |

## 4. Remaining JSON Call-Site Footprint (Measured 2026-12-22)

Scan across `server/` and `server.ts` (excluding `tests/` and `verifyV*`):
- Files containing `readServerDB(` or `writeServerDB(`: **62**
- `readServerDB(` call sites: **535**
- `writeServerDB(` call sites: **363**
- Total call sites: **898**

*(Up from V24 baseline of 61 files / 873 call sites due to JSON-mode fallback branches inside new V25 routes while production remains on JSON.)*

## 5. Production Cutover Readiness

- **Live Storage Engine:** `JSON_OPERATIONAL_STORAGE` (`DATABASE_URL` unset).
- **Remote Managed PostgreSQL:** `NOT_TESTED`.
- **Cutover Permitted:** **`false`** (`HYBRID_TRANSITION`, `0/10` cutover gates passed).
