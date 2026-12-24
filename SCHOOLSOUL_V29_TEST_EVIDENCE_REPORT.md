# SchoolSoul OS V29.0 — Test Evidence Report

**Date:** 2026-12-23  
**Build & Type Checks:**
- `npx tsc --noEmit` → Exit `0` (0 errors)
- `compile_applet` → `Build succeeded - the applet is compiled`
- `lint_applet` → `Linting completed successfully` (`tsc --noEmit`)

## Automated Suites Executed
| Suite | Result | Honest Notes |
|---|---|---|
| `tests/verifyV29UnifiedCompletionSuite.ts` | **14/14 PASS** | Full isolated V29 suite (sectors, QR Community, School Market, secret hygiene, PGlite 81/76 RLS, backup, AI, fail-closed 503, protected tenants) |
| `tests/verifyV28ReleaseCandidateSuite.ts` | **19/20 PASS** | Only `V28-05` asserts historical `28.0.0-RC1` / `2026.28.0`, while `/api/health` now reports `29.0.0-RC1` / `2026.29.0` |
| `tests/verifyV27IntelligenceAutomationSuite.ts` | **18/19 PASS** | All 18 functional/RLS/AI tests passed; `V27-19` observed live DB SHA-256 shift from additive V29 marker (`5b98aa707e74` → `0d44a3e38774`, zero removed/changed keys) |
| `tests/verifyV26AcademicFinanceSuite.ts` | **17/18 PASS** | All 17 functional/RLS/finance tests passed; `V26-SAFE-01` observed same additive V29 marker shift |
| `tests/verifyV25MarketUpgradeSuite.ts` | **17/18 PASS** | All 17 functional/RLS/admissions tests passed; `V25-SAFE-01` observed same additive V29 marker shift |
| `tests/verifyV24IdentityInstitutionPostgresSuite.ts` | **18/18 PASS** | All identity, auth, SoD, onboarding, RLS, and protected tenant checks passed |
| `tests/verifyV23OperationalPostgresSuite.ts` | **Exit 0** | Completed cleanly |

## Note on Exact Live DB Verification
Post-suite diff between `data/backups/schoolsoul_db_pre_v29_backup.json` (`306` keys) and `data/schoolsoul_db.json` (`308` keys): `added: ["v29SchemaVersion", "v29MigrationHistory"]`, `removed: []`, `changed: []`.
