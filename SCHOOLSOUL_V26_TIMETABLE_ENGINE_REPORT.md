# SchoolSoul OS — V26.0 Timetable Engine Report

**Target Schema:** `2026.26.0` | **Engine:** `CONSTRAINT_SOLVER_DETERMINISTIC` | **Report Date:** 2026-12-22

## 1. Shared Scheduling & Conflict Detection

- Reuses `server/services/timetableSolver.ts` (deterministic constraint satisfaction — **not** AI-powered) covering double periods, break exclusion, and teacher/room/class conflict detection.
- Existing V25 solver controls (`Check Conflicts`, `Auto-Generate`, `Approve`) in `src/pages/TimetableEnginePage.tsx` remain active.

## 2. V26 Timetable Versioning, Role Views & Alternative Suggestions

- Added **`ss_timetable_versions`** (tenant-scoped, **FORCE RLS**) recording immutable published snapshots (`DRAFT`, `PUBLISHED`, `SUPERSEDED`, `ARCHIVED`), solver engine tag, conflict count, author, and approver.
- Added endpoints in `server/routes/v26Operations.ts`:
  - `GET /api/v26/timetable/versions`
  - `POST /api/v26/timetable/versions/publish` (rejects publishing with **HTTP `409`** if any conflict exists; marks prior published version `SUPERSEDED`).
  - `GET /api/v26/timetable/view/:mode` (`teacher`, `class`, `room`, `overview`).
  - `POST /api/v26/timetable/suggest-alternatives` (returns up to 10 conflict-free alternative day/period slots).
- Mounted `V26TimetableVersionBar` inside `src/pages/TimetableEnginePage.tsx` preserving the original layout.

## 3. Verified Evidence

- `V26-TT-01` PASS: `conflictPub=409, okPub=201, altCount=10`.
- `V25-TT-01` PASS (regression): `engine=CONSTRAINT_SOLVER_DETERMINISTIC, placed=10, unplaced=0, conflicts=0, injectedDetect=2`.
