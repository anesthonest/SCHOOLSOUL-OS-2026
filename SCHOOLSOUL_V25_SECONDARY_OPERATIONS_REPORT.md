# SchoolSoul OS — V25.0 Secondary Operations Report (O-Level & A-Level)

**Target Schema:** `2026.25.0` | **Sector:** `SECONDARY` | **Report Date:** 2026-12-22

## 1. Existing Secondary Assets Preserved

- S.1–S.6 structures, O-Level & A-Level subject combinations, mark sheets (`15`), student marks (`300`), report cards (`75`), and timetable slots (`30`) remain preserved and reconciled.
- Protected secondary institutions (`school-acceptance-1796468424301` and `demo-tenant-v20`) remain `SECONDARY` with `sectorLocked: true`.

## 2. Deterministic Constraint-Satisfaction Timetable Solver

- Added `server/services/timetableSolver.ts` implementing a purely deterministic constraint-satisfaction solver (`engine: 'CONSTRAINT_SOLVER_DETERMINISTIC'`, **NOT** AI-powered).
- Features:
  - Double-period placement (`allowDouble: true`).
  - Automatic exclusion of break slots (`breakAfterPeriods`).
  - Teacher, room, and class collision avoidance.
  - Conflict detector (`detectTimetableConflicts`) returning exact conflict entries.
- Wired routes in `server/routes/academics.ts`:
  - `GET /api/academics/timetable/conflicts`
  - `POST /api/academics/timetable/generate`
  - `POST /api/academics/timetable/approve` (blocks approval with **HTTP `409`** if unresolved conflicts exist).
- Wired UI controls in `src/pages/TimetableEnginePage.tsx`: `Check Conflicts`, `Auto-Generate`, and `Approve` buttons with status banner while preserving the original dark-and-gold design.
- **Verified:** `V25-TT-01` PASS (`engine=CONSTRAINT_SOLVER_DETERMINISTIC, placed=10, unplaced=0, conflicts=0, injectedDetect=2`).

## 3. Boarding, Dormitories, Beds & Exeat Segregation of Duties

- Added V25 PostgreSQL **FORCE RLS** tables:
  - `ss_dormitories`
  - `ss_bed_allocations`
  - `ss_exeat_passes` with database-level **Segregation of Duties (SoD) `CHECK` constraint** blocking self-approval (`reviewed_by_user_id <> requested_by_user_id`).
- Added `/api/v25/boarding/summary`, `POST /api/v25/boarding/attendance`, `POST /api/v25/boarding/house-points`, and `POST /api/v25/boarding/pocket-money` in `server/routes/v25Operations.ts`.
- **Verified:** `V25-SEC-01` PASS (`dbCheckBlockedSelfApproval=true`).

## 4. Honest Limitation

- Existing `academics.ts` boarding/dormitory/exeat HTTP routes remain on JSON fallback at the HTTP layer; the PG schema, migrator, and DB-level SoD `CHECK` are verified on local PGlite PostgreSQL 19.0.
