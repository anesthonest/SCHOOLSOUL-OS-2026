# SchoolSoul OS V27.0 — Early-Warning & Learner Support Report

## Architecture & Safeguards
- **Tables Added (`FORCE RLS`):** `ss_early_warning_rules`, `ss_intelligence_alerts`, `ss_learner_interventions`.
- **Engine:** `evaluateStudentEarlyWarnings()` in `server/services/v27IntelligenceEngine.ts`.
- **Routes:** `GET/PUT /api/v27/early-warning/rules`, `POST /api/v27/early-warning/evaluate`, `GET /api/v27/early-warning/alerts`, `PATCH /api/v27/early-warning/alerts/:id/review`, `POST /api/v27/early-warning/interventions`.
- **UI:** `V27EarlyWarningPanel` mounted in `src/pages/StudentSuccessIntelligencePage.tsx`.

## Configurable Rules
- `attendanceMinPct` (40–99, default `80`)
- `consecutiveAbsencesThreshold` (2–30, default `3`)
- `repeatedLatenessThreshold` (2–30, default `4`)
- `failingMarkThresholdPct` (20–80, default `50`)
- `gradeDeclineDeltaPct` (5–40, default `12`)

## Verified Guarantees
- **Non-punitive support only:** Every alert sets `nonPunitiveSupportOnly: true`.
- **Safeguarding isolation:** Every alert sets `safeguardingExcluded: true`; `v15SafeguardingCases` are never read by early-warning evaluation.
- **Data minimization:** Engine labels output as `Learner (<class>)` rather than exposing unnecessary PII.
- **Parent-child isolation:** Parents querying `GET /api/v27/early-warning/alerts` only receive records linked to their authorized student IDs (`V27-14 PASS`: unlinked parent sees `0`).
- **Verified checks:** `V27-04 PASS` (combined consecutive absence, lateness, decline flag), `V27-05 PASS` (rules, alert review & intervention persistence in PostgreSQL).
