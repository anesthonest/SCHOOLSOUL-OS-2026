# SchoolSoul OS V25.0 — Feature Gap Matrix

Classification legend: `EXISTING_AND_VERIFIED` | `EXISTING_BUT_INCOMPLETE` | `BROKEN` | `MISSING` | `EXTERNAL_INTEGRATION_REQUIRED`

| Domain | Requested Feature | Classification | Sector / Role | Existing Asset / V25 Action |
|---|---|---|---|---|
| Student Admin | Registration, biodata, LIN/ID, duplicate check, bulk import | `EXISTING_BUT_INCOMPLETE` | All / Registrar, Admin | `server/routes/students.ts` JSON-only; wire PostgreSQL-first via `v25StudentRepo` |
| Student Admin | Digital ID & QR verification with **expiry & revocation** | `EXISTING_BUT_INCOMPLETE` | All / Registrar, Security | `POST /:id/digital-id`, `POST /verify-qr` lack revocation endpoint & strict expiry check; add `POST /:id/qr-revoke` + enforce expiry |
| Student Admin | Multiple guardians, sibling linking, parent child-only access | `EXISTING_BUT_INCOMPLETE` | All / Parent, Registrar | `resolveAuthorizedStudentIdsForUser` exists on JSON; mirror strict scoping in PostgreSQL repo + CSV export RBAC |
| Student Admin | Admissions review, approval, waiting list, atomic enrollment | `EXISTING_BUT_INCOMPLETE` | All / Admissions, Registrar | `GET/POST` wired in V23; `PUT /:id` & `POST /:id/enroll` still JSON-only; wire atomic PG tx |
| Student Admin | Transfers, promotion, withdrawal, completion + history | `EXISTING_BUT_INCOMPLETE` | All / DOS, Registrar | `POST /promote` & `/:id/class-transfer` JSON-only; wire PG tx + `ss_class_assignment_logs` + `ss_student_timeline` |
| Primary Ops | Nursery competencies & PLE readiness | `EXISTING_BUT_INCOMPLETE` | `PRIMARY` / Teacher, HT | Exists in `academics.ts` (JSON-only); add `ss_nursery_competencies` PG table + repo |
| Primary Ops | Daily attendance, bulk marking, percentage & absence alerts | `EXISTING_BUT_INCOMPLETE` | `PRIMARY` / Teacher | `attendance.ts` JSON-only; wire PG-first + monthly/term analytics + absence pattern detection |
| Primary Ops | Authorized pickup & sick-bay logs (confidential perms) | `EXISTING_AND_VERIFIED` | `PRIMARY` / Nurse, Security | `GET/POST /guardian-pickups` (`requireSector('PRIMARY')`), `/sick-bay` in `attendance.ts` |
| Primary Ops | Meals & transport daily tracking | `MISSING` | `PRIMARY` / Admin, Bursar | Add `/api/v25/primary/meals-transport` endpoints |
| Secondary Ops | S1–S6 classes, streams, O/A-Level subjects & combinations | `EXISTING_AND_VERIFIED` | `SECONDARY` / DOS, Admin | `academics.ts` (`/combinations`, `/combination-enrolments`, `requireSector('SECONDARY')`) |
| Secondary Ops | Conflict-free timetable generation, double lessons & approval gate | `EXISTING_BUT_INCOMPLETE` | All / DOS, Admin | Manual CRUD + conflict check exist; **missing** deterministic solver, conflict audit, and approval lock (`409` if conflicts remain) |
| Secondary Ops | Boarding dormitories, beds, exeat passes (SoD) | `EXISTING_BUT_INCOMPLETE` | `SECONDARY` / Warden, HT | JSON-only in `academics.ts`; add PG tables (`ss_dormitories`, `ss_bed_allocations`, `ss_exeat_passes` w/ SoD CHECK) |
| Secondary Ops | Boarding attendance, house points & pocket-money log | `MISSING` | `SECONDARY` / Warden, Bursar | Add `/api/v25/boarding/*` endpoints (sector-locked `SECONDARY`) |
| Secondary Ops | Marks, moderation, approval, report cards (configurable scales) | `EXISTING_AND_VERIFIED` | `PRIMARY`/`SECONDARY` / Teacher, HT | `academics.ts` (`/mark-sheets`, `/report-cards/generate`) & `assessmentsV16.ts` |
| Higher Ed | Faculties, depts, programmes, courses, prerequisites, GPA, transcripts | `EXISTING_AND_VERIFIED` | `HIGHER_EDUCATION` / Registrar, Dean | `server/routes/higherEd.ts` & `credentialsGraduation.ts` already enforce sector & progression |
| Finance | Fee structures, accounts, payments, receipts, reversals (SoD) | `EXISTING_AND_VERIFIED` | All / Bursar, Accountant | `server/routes/finance.ts` + V22/V23 `financeRepo` |
| Finance | Trial Balance, P&L, Balance Sheet, Cashbook, GL, AR/AP & ledger split | `MISSING` | All / Bursar, Owner | Add `ss_accounting_entries` + `/api/v25/accounting/statements` separating `SCHOOL_FEES` vs `PLATFORM_SUBSCRIPTION` |
| Comms | Unified SMS/WhatsApp/USSD/notice dispatch & honest provider status | `EXTERNAL_INTEGRATION_REQUIRED` | All / Admin, HT | Add `ss_communication_messages`, `/api/v25/communications/*`, `/api/v25/ussd/session`, `/api/v25/providers/status` |
| Payments | MTN MoMo, Airtel Money, Pesapal, Bank channels | `EXTERNAL_INTEGRATION_REQUIRED` | All / Bursar | Adapters exist in `server/services/`; expose truthful 5-state registry (`NOT_CONFIGURED` unless env keys verified) |
| Staff Admin | Staff profiles, attendance, leave, workload, reviews, CPD | `EXISTING_AND_VERIFIED` | All / HR, HT | `server/routes/staff.ts` + existing HR pages (payroll marked NOT complete until statutory rules added) |
| Import/Export | Controlled RBAC CSV export across core entities | `EXISTING_BUT_INCOMPLETE` | All / Registrar, Admin | Add `/api/v25/export/:entity` enforcing tenant isolation, RBAC & column projection |
| National Rpt | National education authority reporting interfaces | `EXTERNAL_INTEGRATION_REQUIRED` | All / Admin, Owner | Tracked in `/api/v25/providers/status` as `NOT_CONFIGURED` |
