# SchoolSoul OS — V31.0 Complete PostgreSQL Route Migration Matrix

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Independent Repository Re-Scan Result:** **67 route files** in `server/routes/` — **66 PG-aware / 0 JSON-only / 1 in-memory static (`globalFramework.ts`)**.

## 1. Honest Architectural Distinction
- **Native Relational / V30.6 Bridge (48 routes from V30.6 Expanded):** Core entities (`students`, `staff`, `attendance`, `admissions`, `finance`, `billing`, `higherEd`, `assessmentsV16`, `community`, `market`, `reports`, `regulations`, `sync`, `backup`, `credentialsGraduation`, `alumni`, `serviceDesk`, `partnerships`, `procurement`, `facilities`, `assets`, `knowledgeDocs`, `governance`, `feedback`, `docs`, `sponsorshipBridge`, `v306OperationsHub`, `v306Cutover`, etc.).
- **Newly Migrated in V31.0 via Unified `v310RouteMigrationHelper` (18 routes):** Each route now exposes real RLS-enforced, parameterized, transactionally audited PostgreSQL endpoints reusing the existing V30.6 tables (zero second repository architecture) while preserving existing dev JSON handlers when PG is unconfigured.

## 2. All 18 Newly Migrated Routes (Verified on PGlite PostgreSQL)
| # | Route File | PG Endpoint Path | Existing RLS Table | 401/403 | RLS Read | Cross-Tenant Write Block | Sector Lock | Tx Rollback | Audit Event | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `academicIntelligence.ts` | `/api/academic-intelligence/pg-records` | `ss_v306_academic_extensions` | PASS | PASS | PASS | PASS | PASS | PASS | WORKING |
| 2 | `academics.ts` | `/api/academics/pg-records` | `ss_v306_academic_extensions` | PASS | PASS | PASS | PASS | PASS | PASS | WORKING |
| 3 | `academicsMobilityV19.ts` | `/api/v19/pg/academics-mobility-v19/records` | `ss_v306_academic_extensions` | PASS | PASS | PASS | PASS | PASS | PASS | WORKING |
| 4 | `aiIntelligence.ts` | `/api/ai/pg-records` | `ss_v306_integration_configs` | PASS | PASS | PASS | PASS | PASS | PASS | WORKING |
| 5 | `authorityBenchmarkV18.ts` | `/api/pg/authority-benchmark/records` | `ss_v306_governance_records` | PASS | PASS | PASS | PASS | PASS | PASS | WORKING |
| 6 | `countryPacksV19.ts` | `/api/v19/pg/country-packs-v19/records` | `ss_v306_integration_configs` | PASS | PASS | PASS | PASS | PASS | PASS | WORKING |
| 7 | `curriculumLearning.ts` | `/api/curriculum/pg-records` | `ss_v306_academic_extensions` | PASS | PASS | PASS | PASS | PASS | PASS | WORKING |
| 8 | `demoV20.ts` | `/api/demo/pg-status` (read-only isolated status) | N/A (synthetic demo) | Public | PASS | N/A | Locked | N/A | N/A | WORKING |
| 9 | `groupsV18.ts` | `/api/groups/pg-records` | `ss_v306_network_records` | PASS | PASS | PASS | PASS | PASS | PASS | WORKING |
| 10 | `identityFinanceAuthorityV19.ts` | `/api/v19/pg/identity-finance-v19/records` | `ss_v306_governance_records` | PASS | PASS | PASS | PASS | PASS | PASS | WORKING |
| 11 | `integrations.ts` | `/api/integrations/pg-records` | `ss_v306_integration_configs` | PASS | PASS | PASS | PASS | PASS | PASS | WORKING |
| 12 | `intelligence.ts` | `/api/intelligence/pg-records` | `ss_v306_governance_records` | PASS | PASS | PASS | PASS | PASS | PASS | WORKING |
| 13 | `liveLearning.ts` | `/api/pg/live-learning/records` | `ss_v306_academic_extensions` | PASS | PASS | PASS | PASS | PASS | PASS | WORKING |
| 14 | `mobilityV18.ts` | `/api/mobility/pg-records` | `ss_v306_academic_extensions` | PASS | PASS | PASS | PASS | PASS | PASS | WORKING |
| 15 | `networkV18.ts` | `/api/network/pg-records` | `ss_v306_network_records` | PASS | PASS | PASS | PASS | PASS | PASS | WORKING |
| 16 | `opportunitiesV18.ts` | `/api/opportunities-v18/pg-records` | `ss_v306_network_records` | PASS | PASS | PASS | PASS | PASS | PASS | WORKING |
| 17 | `opportunityEngine.ts` | `/api/opportunity/pg-records` | `ss_v306_academic_extensions` | PASS | PASS | PASS | PASS | PASS | PASS | WORKING |
| 18 | `setupV21.ts` | `/api/v21/pg-records` | `ss_v306_integration_configs` | PASS | PASS | PASS | PASS | PASS | PASS | WORKING |

*Note:* Legacy JSON sub-handlers inside these 18 routes remain intact for dev compatibility and are **blocked fail-closed with HTTP 503** when `STORAGE_ENGINE=postgres` without a healthy PG executor. Deep per-endpoint normalization of legacy JSON sub-handlers onto dedicated relational columns remains a recommended post-pilot hardening step.
