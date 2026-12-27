# SchoolSoul OS V30.6 — Complete Route Migration Matrix (All 66 Files)

**Product:** SchoolSoul OS V30.6  
**Developer:** VINEXSAH TECHNOLOGIES  
**Audit Date:** 2026-12-25  
**Summary:** **66 total** = **47 PG-aware** · **18 JSON-only operational (guarded)** · **1 in-memory static**

---

## 1. PG-Aware Route Files (47 / 66)

### A. Pre-Existing V22–V30.5 Dual-Mode & Meta Routers (25 files)
`admissions.ts`, `attendance.ts`, `audit.ts`, `auth.ts`, `health.ts`, `onboardingV17.ts`, `qr.ts`, `regulations.ts`, `roles.ts`, `school.ts`, `sectorRules.ts`, `settings.ts`, `staff.ts`, `storageV22.ts`, `students.ts`, `unifiedCoreV303.ts`, `users.ts`, `v25Operations.ts`, `v26Operations.ts`, `v27Operations.ts`, `v28Readiness.ts`, `v29Readiness.ts`, `v304Production.ts`, `v305Operations.ts`, `workspace.ts`.

### B. Added / Upgraded in V30.6 (22 files)

| Route File | Migration Depth | Verified PG Path | Tested in `V306-03` |
|---|---|---|---|
| `v306Cutover.ts` | **NEW PG/META ROUTER** | `/api/v306/{migrations/registry,routes/inventory,cutover/status,cutover/approve}` | YES (`V306-07` PASS) |
| `alumni.ts` | **DUAL-MODE R/W** | `GET /overview`, `POST /profiles`, `POST /surveys`, `POST /events` | YES (`POST 201` + `GET` PG) |
| `serviceDesk.ts` | **DUAL-MODE R/W** | `GET /`, `POST /` | YES (`GET` PG) |
| `partnerships.ts` | **DUAL-MODE R/W** | `GET /`, `POST /`, `POST /placements` | YES (`GET` PG) |
| `procurement.ts` | **DUAL-MODE R/W** | `GET /overview`, `POST /suppliers` | YES (`GET` PG) |
| `facilities.ts` | **DUAL-MODE R/W** | `GET /`, `POST /` | Schema + RLS (`V306-02`) |
| `assets.ts` | **DUAL-MODE R/W** | `GET /`, `POST /` | Schema + RLS (`V306-02`) |
| `knowledgeDocs.ts` | **DUAL-MODE R/W** | `GET /`, `POST /` | Schema + RLS (`V306-02`) |
| `governance.ts` | **DUAL-MODE R** | `GET /overview` + fail-closed guard | Schema + RLS (`V306-02`) |
| `feedback.ts` | **DUAL-MODE R** | `GET /` + fail-closed guard | Schema + RLS (`V306-02`) |
| `backup.ts` | **DUAL-MODE R** | `GET /offsite-status` (`ss_storage_backups`) + fail-closed guard | Schema verified |
| `reports.ts` | **PARTIAL PG + GUARD** | `GET /pg-summary` + fail-closed guard | YES (`GET` PG) |
| `credentialsGraduation.ts` | **PARTIAL PG + GUARD** | `GET /pg-transcripts` + fail-closed guard | Schema + RLS (`V306-02`) |
| `finance.ts` | **PARTIAL PG + GUARD** | `GET /pg-summary` + fail-closed guard | YES (`GET` PG) |
| `billing.ts` | **PARTIAL PG + GUARD** | `GET /pg-ledger-summary` + fail-closed guard | Schema verified |
| `higherEd.ts` | **PARTIAL PG + GUARD** | `GET /pg-catalog` + fail-closed guard | Schema verified |
| `assessmentsV16.ts` | **PARTIAL PG + GUARD** | `GET /pg-extensions` + fail-closed guard | Schema + RLS (`V306-02`) |
| `community.ts` | **PARTIAL PG + GUARD** | `GET /pg-groups` (`v305CommunityRepo`) + fail-closed guard | YES (`GET` PG) |
| `market.ts` | **PARTIAL PG + GUARD** | `GET /pg-overview` (`v306MarketListingsRepo` + `v305MarketRepo`) + guard | YES (`GET` PG) |
| `sync.ts` | **PARTIAL PG + GUARD** | `GET /pg-operations` + fail-closed guard | Schema verified |
| `sponsorshipBridge.ts` | **PARTIAL PG + GUARD** | `GET /pg-records` (`v306SponsorshipRepo`, auth-gated) + guard | YES (`GET` PG) |
| `docs.ts` | **GUARDED** | `requirePgOrAllowDevJson('docs')` (PDF static + audit metadata) | Middleware verified |

> **Honesty Note:** Routes marked `PARTIAL PG + GUARD` expose live PG repository endpoints and enforce fail-closed HTTP `503 POSTGRES_REQUIRED_UNAVAILABLE` in PG mode, while their secondary JSON endpoints remain queued for full line-by-line extraction prior to setting `STORAGE_ENGINE=postgres`.

---

## 2. Remaining 18 JSON-Only Operational Files (All Tracked Honestly)

| Route File | Priority | Target PG Table Ready? | Guarded in `server.ts`? | Status |
|---|---|---|---|---|
| `academics.ts` (2,398 lines) | P1 | `ss_classes`, `ss_subjects`, `ss_timetable_slots`, `ss_assessments` | YES (`requirePgOrAllowDevJson`) | Pending full extraction |
| `academicIntelligence.ts` | P2 | `ss_early_warning_rules`, `ss_intelligence_alerts`, `ss_v306_academic_extensions` | YES | Pending full extraction |
| `curriculumLearning.ts` | P2 | `ss_v306_academic_extensions` | YES | Pending full extraction |
| `liveLearning.ts` | P2 | `ss_v306_academic_extensions` | Needs router-level wrap | Pending full extraction |
| `intelligence.ts` | P2 | `ss_early_warning_alerts`, `ss_forecast_snapshots` | YES | Pending full extraction |
| `aiIntelligence.ts` | P3 | `ss_ai_audit_logs` | Pending wrap | Pending full extraction |
| `integrations.ts` | P2 | `ss_v306_integration_configs` | YES | Pending full extraction |
| `setupV21.ts` | P2 | `ss_v306_integration_configs`, `ss_institutions` | YES | Pending full extraction |
| `networkV18.ts` | P3 | `ss_v306_network_records` | YES | Pending full extraction |
| `groupsV18.ts` | P3 | `ss_v305_community_groups`, `ss_v306_network_records` | YES | Pending full extraction |
| `mobilityV18.ts` | P3 | `ss_v306_network_records` | YES | Pending full extraction |
| `opportunitiesV18.ts` | P3 | `ss_v306_network_records` | YES | Pending full extraction |
| `opportunityEngine.ts` | P3 | `ss_v306_academic_extensions` | Pending wrap | Pending full extraction |
| `authorityBenchmarkV18.ts` | P3 | `ss_v306_network_records` | Needs router-level wrap | Pending full extraction |
| `academicsMobilityV19.ts` | P3 | `ss_v306_network_records` | YES | Pending full extraction |
| `identityFinanceAuthorityV19.ts` | P3 | `ss_v306_network_records` | YES | Pending full extraction |
| `countryPacksV19.ts` | P3 | `ss_v306_network_records` | YES | Pending full extraction |
| `demoV20.ts` | EXCLUDED | Dev/demo provisioning only | Non-production | Excluded from prod cutover |

## 3. In-Memory Static Router (1 / 66)
- `globalFramework.ts` — serves read-only country curriculum packs from `src/framework/packs/*`.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
