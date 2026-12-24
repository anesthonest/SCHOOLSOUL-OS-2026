# SchoolSoul OS V27.0 — Test Evidence Report

**Execution Date:** 2026-12-22  
**PostgreSQL Test Engine:** Isolated in-memory PGlite (PostgreSQL 19.0 WASM) — remote managed PostgreSQL NOT tested.

## 1. Automated Verification Suites (Run Sequentially)
| Suite | Command | Result |
|---|---|---|
| **V27 Intelligence & Automation** | `npx tsx tests/verifyV27IntelligenceAutomationSuite.ts` | **19/19 PASS** |
| **V26 Academic & Finance** | `npx tsx tests/verifyV26AcademicFinanceSuite.ts` | **18/18 PASS** |
| **V25 Market Upgrade** | `npx tsx tests/verifyV25MarketUpgradeSuite.ts` | **18/18 PASS** |
| **V24 Identity & Institution** | `npx tsx tests/verifyV24IdentityInstitutionPostgresSuite.ts` | **18/18 PASS** |
| **V23 Operational Postgres** | `npx tsx tests/verifyV23OperationalPostgresSuite.ts` | **exit 0** |

## 2. V27 Individual Check Results
`V27-01` Additive migration/rollback PASS · `V27-02` 81 tables / 76 FORCE RLS PASS · `V27-03` Reconciliation 0 discrepancies PASS · `V27-04` Combined early-warning engine PASS · `V27-05` Rules/review/intervention PG persistence PASS · `V27-06` Primary/Secondary/HigherEd+TVET engines PASS · `V27-07` Cross-sector 403 PASS · `V27-08` Finance anomalies & forecast PASS · `V27-09` Timetable utilization PASS · `V27-10` PII minimization (`redactedCount=5`) PASS · `V27-11` Unavailable provider honest fallback + metadata audit PASS · `V27-12` `403 AI_AUTONOMOUS_DECISION_BLOCKED` PASS · `V27-13` `DRAFT -> CONFIRMED` human confirmation PASS · `V27-14` Parent RBAC isolation PASS · `V27-15` Forecast snapshot & finance Q&A citations PASS · `V27-16` Automation consent/dedupe/retry/`PROVIDER_NOT_CONFIGURED` PASS · `V27-17` `NOBYPASSRLS` FORCE RLS isolation PASS · `V27-18` Fail-closed 503 PASS · `V27-19` Protected institutions & SHA-256 unchanged PASS.

## 3. Build, Typecheck & Live HTTP Probes
- **`npx tsc --noEmit`:** exit 0 (`TSC_EXIT_0`)
- **`compile_applet`:** `Build succeeded - the applet is compiled`
- **Dev server restart (`restart_dev_server`):** succeeded on port 3000
- **Live HTTP probes (`http://127.0.0.1:3000`):** **21/21 OK** (`GET /api/health -> 200`; all 20 `/api/v27/*` endpoints -> `401` unauthenticated).
- **Browser automation:** Not executed in this turn.
