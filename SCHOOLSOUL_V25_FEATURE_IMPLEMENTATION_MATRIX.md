# SchoolSoul OS — V25.0 Feature Implementation Matrix

**Target Schema:** `2026.25.0` | **Report Date:** 2026-12-22

| Feature Area | Reuse / New | Files Changed or Reused | Backend Status | UI Status | Verification |
|---|---|---|---|---|---|
| Admissions-to-Enrolment (Atomic + Idempotent) | Upgraded | `server/routes/admissions.ts`, `server/db/relational/v25Repositories.ts` | PG-first + JSON fallback | Existing admissions UI preserved | `V25-ADM-01` PASS |
| Student Registry, Duplicate 409 Block & Promotion | Upgraded | `server/routes/students.ts`, `server/db/relational/v25Repositories.ts` | PG-first + JSON fallback | Existing `StudentPassportListPage.tsx` preserved | `V25-STU-01` PASS |
| Digital Student ID QR Issue, Verify, Revoke & Expiry | Upgraded | `server/routes/students.ts`, `ss_digital_id_cards` | PG-first + JSON fallback | Existing QR flow preserved | `V25-QR-01` PASS |
| Parent-Child Strict Isolation | Upgraded | `server/routes/students.ts`, `v25StudentRepo.resolveAuthorizedStudentIdsForUser` | PG-first + JSON fallback | Existing parent portal preserved | `V25-PAR-01` PASS (`403` cross-family) |
| Bulk Attendance, Rate Calculation & Chronic Absence | Upgraded | `server/routes/attendance.ts`, `v25AttendanceRepo` | PG-first + JSON fallback | Existing attendance UI preserved | `V25-ATT-01` PASS |
| Honest Absence Alert Logging (No Fake SMS) | New | `server/routes/attendance.ts`, `ss_communication_messages` | Records `PROVIDER_NOT_CONFIGURED` | Truthful notice | `V25-ATT-01` PASS |
| Deterministic Constraint-Satisfaction Timetable Solver | New | `server/services/timetableSolver.ts`, `server/routes/academics.ts` | `CONSTRAINT_SOLVER_DETERMINISTIC` (double lessons, breaks, conflict `409`) | `src/pages/TimetableEnginePage.tsx` buttons wired | `V25-TT-01` PASS |
| Primary Nursery Competencies | Schema + Repo | `ss_nursery_competencies`, `server/db/relational/v25Migrator.ts`, `server/routes/academics.ts` (reused) | PG table w/ FORCE RLS; HTTP route still JSON fallback | Existing nursery UI preserved | `V25-PRIM-01` PASS (PG SQL) |
| Primary Meals & Transport Logs | New | `server/routes/v25Operations.ts` (`/api/v25/primary/meals-transport`) | PG-first (`ss_audit_events`) + JSON fallback | API ready | `V25-PRIM-01` PASS (`201`) |
| Secondary Boarding (Dorms, Beds, Exeat SoD) | Schema + Repo + Ops | `ss_dormitories`, `ss_bed_allocations`, `ss_exeat_passes` (SoD `CHECK`), `server/routes/v25Operations.ts` (`/boarding/*`) | PG SoD `CHECK` verified; `academics.ts` boarding HTTP routes still JSON | Existing boarding UI preserved | `V25-SEC-01` PASS |
| Higher Ed / TVET (Programmes, Courses, GPA, Transcripts) | Reused | `server/routes/higherEd.ts` (existing) | Operational on JSON (unchanged in V25) | Existing Higher Ed dashboards preserved | Preserved; `v25-he-a` sector isolation in V25 DDL |
| Double-Entry Accounting (`SCHOOL_FEES` vs `PLATFORM_SUBSCRIPTION`) | New | `ss_accounting_entries`, `v25OpsRepo`, `server/routes/v25Operations.ts` (`/accounting/*`) | Unbalanced blocked (`400`); ledger split `CHECK` | API ready | `V25-ACCT-01` PASS |
| Honest External Provider Registry (9 Providers) | New | `server/services/providerRegistry.ts`, `/api/v25/providers/status` | **9/9 `NOT_CONFIGURED`**, `0 LIVE_VERIFIED` | Integrated in `SmsEnginePage.tsx` | `V25-COM-01` PASS |
| SMS Engine Truthful UI | Fixed | `src/pages/SmsEnginePage.tsx` | Removed fake mock loop; calls `/api/v25/communications/send` | Displays `PROVIDER_NOT_CONFIGURED` honestly | Build + `V25-COM-01` PASS |
| USSD Session Menu API | New | `server/routes/v25Operations.ts` (`/api/v25/ussd/session`) | Stateless menu API ready; telco gateway `NOT_CONFIGURED` | N/A (API) | `V25-COM-01` PASS |
| RBAC & Tenant-Scoped CSV Export | New | `server/routes/v25Operations.ts` (`/api/v25/export/:entity`) | Admin `200`, Parent `403`, CSV formula/quoting safe | API ready | `V25-EXP-01` PASS |
| Sector Lock PG-First Resolution | Fixed | `server/middleware/authMiddleware.ts` (`requireSector`) | Reads PG `ss_institutions.operating_sector` first when PG active | Transparent | `V25-PRIM-01` PASS |
