# SchoolSoul OS V25.0 — Database Migration Plan (`2026.25.0`)

**Baseline:** V24.0 (`55` tables: `5` global + `50` tenant-scoped FORCE RLS)  
**Target:** V25.0 (`65` tables: `5` global + `60` tenant-scoped FORCE RLS)  
**Migration Strategy:** Strictly additive, idempotent, zero-data-loss, dual-mode preserved (`JSON_OPERATIONAL_STORAGE` stays active until managed PostgreSQL passes all cutover gates).

## 1. New Tenant-Scoped FORCE RLS Tables (10)

| Table | Primary Domain | Key Integrity Constraints |
|---|---|---|
| `ss_student_documents` | Student Admin | `school_id` FK, `student_id` FK, confidential scope flag |
| `ss_student_timeline` | Student Admin | Immutable event log per student (`school_id`, `student_id` FK) |
| `ss_digital_id_cards` | Student Admin | Unique `card_serial_number`, `expires_at`, `revoked_at`, status CHECK |
| `ss_class_assignment_logs` | Student Admin | Immutable promotion/transfer history (`previous_class` → `new_class`) |
| `ss_nursery_competencies` | Primary Ops | Unique `(school_id, student_id, term, academic_year)`, sector-scoped |
| `ss_dormitories` | Secondary Ops | Positive `capacity CHECK`, gender/level scope |
| `ss_bed_allocations` | Secondary Ops | `dormitory_id` & `student_id` FK, status CHECK (`Active`/`Vacated`) |
| `ss_exeat_passes` | Secondary Ops | PostgreSQL **SoD CHECK** (`reviewed_by_user_id IS NULL OR reviewed_by_user_id <> requested_by_user_id`) |
| `ss_communication_messages` | Cross-Sector Comms | Channel CHECK (`SMS`/`WHATSAPP`/`NOTICE`/`USSD`), honest `delivery_status`, zero fake `LIVE` |
| `ss_accounting_entries` | Finance / Accounting | Balanced debit/credit journal lines, `ledger_scope CHECK ('SCHOOL_FEES','PLATFORM_SUBSCRIPTION')` |

## 2. Additive JSON Metadata Migration (`server/db/v25StudentOpsMigration.ts`)

- Adds non-destructive empty arrays (`communicationMessages`, `accountingEntries`, `boardingAttendanceLogs`, `housePointsLogs`, `pocketMoneyLedger`, `primaryMealsTransportLogs`) and `v25MigrationHistory` metadata entry without touching St. Jude (`school-acceptance-1796468424301`) or `demo-tenant-v20` records.
- Supports in-memory dry-run and rollback verification.

## 3. Priority Route Migration Sequence (V25 Batch)

1. `server/routes/admissions.ts` — Complete `PUT /:id` and atomic `POST /:id/enroll` on PostgreSQL (`operationsRepo` + `v25StudentRepo`).
2. `server/routes/students.ts` — Core CRUD, status change, class transfer, bulk promotion, bulk import, guardian management, digital ID issuance/revocation, QR verification with expiry/revocation.
3. `server/routes/attendance.ts` — Student bulk attendance, summaries, absence-pattern alerts, parent notification dispatch logging.
4. `server/routes/academics.ts` — Deterministic timetable solver, conflict detector, approval gate, nursery competencies, boarding dorms/beds/exeats.
5. `server/routes/v25Operations.ts` — New V25 status, provider registry, communications/USSD, double-entry accounting statements, boarding ops, primary meals/transport, RBAC CSV export.

## 4. Safety & Rollback

- Live `data/schoolsoul_db.json` is never reset or overwritten for testing; all V25 tests run on isolated PGlite instances and isolated test tenants (`v25-prim-*`, `v25-sec-*`, `v25-he-*`).
- All 10 new tables are purely additive; V22/V23/V24 code remains 100% compatible.
