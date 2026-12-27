# SchoolSoul OS — V32.0 Regression and Browser QA Report

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Combined Automated Result:** **119 / 119 PASSED, 0 FAILED**

| Suite | Passed / Total | Notes |
|---|---|---|
| `verifyV32_0PilotPreparationSuite.ts` | **7/7** | Route audit `67/68`, `globalFramework` `401/403`, monitoring PII-free, duplicate ID reconciliation, 46 UAT items, QR, Market, DB hash |
| `verifyV31_0ProductionReadinessSuite.ts` | **7/7** | All 18 migrated PG routes, 30/30 sector workflows, RLS, rollback, audit |
| `verifyV30_6ExpandedOperationsSuite.ts` | **9/9** | 11 `/api/v306/ops` workflows & 3 isolated sector demos |
| `verifyV30_6CutoverAndMigrationSuite.ts` | **8/8** | 98/92 RLS schema, 8-version checksums, 503 guard, `pgAware=67/68, jsonOnly=0` |
| `verifyV30_1BrowserCDPQASuite.ts` | **8/8** | Headless Chromium desktop/mobile/offline, staff/student RBAC, zero JS/console errors, zero legacy keys |
| Prior V29–V30.5 suites (9 suites) | **80/80** | Regression baseline preserved |

- **Build (`compile_applet`):** PASSED | **TypeScript (`lint_applet`):** PASSED (0 errors)
- **Live Port-3000 Probes:** `/api/health=200`, `/api/v320/monitoring/overview=401`, `/api/v320/reconciliation/dry-run=401`, `/api/v320/acceptance/checklists=401`, `/api/framework/school-config/school-001` (`PUT`)=`401`, `/api/framework/transfer/submit` (`POST`)=`401`, `/api/framework/organizations` (`POST`)=`401`, `/api/framework/countries=200`.
