# SchoolSoul OS V27.0 — Timetable Intelligence Report

- **Endpoint:** `GET /api/v27/timetable/utilization` (`requireRoles(...STAFF_ROLES)`).
- **Calculator:** `computeTimetableUtilization(db, schoolId)` in `server/services/v27IntelligenceEngine.ts` reusing deterministic `detectTimetableConflicts()` from `server/services/timetableSolver.ts`.
- **Outputs:**
  - `solverEngine: 'CONSTRAINT_SOLVER_DETERMINISTIC'`
  - `hardConstraintsOverridableByAi: false`
  - Teacher workload balance (`avgPeriodsPerTeacher`, `minPeriods`, `maxPeriods`, `balanceTag`: `OVERLOADED` / `BALANCED` / `UNDERUTILIZED`).
  - Room/lab utilization percentage against a 40-period weekly capacity baseline.
  - Plain-language optimization rationale strings for academic leadership.
- **Verification:** `V27-09 PASS` (`slots=4, avgLoad=2, rooms=2, hardConstraintsOverridableByAi=false`).
