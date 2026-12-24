# SchoolSoul OS V27.0 — Secondary (O-Level & A-Level) Intelligence Report

- **Endpoint:** `GET /api/v27/sector/secondary/insights` (`requireSector('SECONDARY')`, `requireRoles(...STAFF_ROLES)`).
- **Calculator:** `computeSecondaryInsights(db, schoolId)` in `server/services/v27IntelligenceEngine.ts`.
- **Outputs:**
  - Subject difficulty ranking (`sampleSize`, `meanScorePct`, `belowPassPct`) sorted lowest mean first.
  - A-Level combinations count (`aLevelCombinations`).
  - Deterministic Pearson correlation between learner attendance rate and mean mark score, explicitly stating correlation does not prove causation.
  - Boarding/exeat pass counts (`totalExeatRequests`, `pendingExeats`, `approvedExeats`).
  - `officialUnebConnected: false`.
- **Cross-Sector Isolation:** Primary and Higher Education tenants receive HTTP `403` (`V27-07 PASS`).
- **Verification:** `V27-06 PASS` (`secCorr=1` on perfectly correlated test fixture).
