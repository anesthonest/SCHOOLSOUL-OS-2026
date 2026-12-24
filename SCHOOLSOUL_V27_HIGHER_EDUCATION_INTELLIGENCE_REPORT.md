# SchoolSoul OS V27.0 — Higher Education & TVET Intelligence Report

- **Endpoint:** `GET /api/v27/sector/higher-ed/insights` (`requireSector('HIGHER_EDUCATION')`, `requireRoles(...STAFF_ROLES)`).
- **Calculator:** `computeHigherEdInsights(db, schoolId)` in `server/services/v27IntelligenceEngine.ts`.
- **Outputs:**
  - GPA/CGPA summary across `v26Transcripts` (`transcriptsTracked`, `meanCgpa`, `probationStandingCount`).
  - Credit accumulation & estimated graduation readiness (`isEstimateOnly: true`, explicitly requiring Registrar/Senate approval).
  - Failure pattern across `studentMarks` (`belowPassCount`, `failureRatePct`).
  - TVET practical competency status breakdown (`v26TvetAssessments`, independent from GPA).
- **Cross-Sector Isolation:** Primary and Secondary tenants receive HTTP `403` (`V27-07 PASS`).
- **Verification:** `V27-06 PASS` (`heGradEst=1`, `COMPETENT=1`).
