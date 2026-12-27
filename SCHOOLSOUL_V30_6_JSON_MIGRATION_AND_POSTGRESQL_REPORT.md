# SchoolSoul OS — V30.6 JSON Migration and PostgreSQL Report

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Status Summary:** **WORKING** (isolated PGlite schema, 8-version SHA-256 registry, 12 unified repositories, fail-closed `503` guard, 8-state cutover gate); **BLOCKED** (live PostgreSQL cutover awaits external `DATABASE_URL`, `STORAGE_ENGINE=postgres`, production secrets, S3 backup keys, and migration of the remaining 18 JSON-only routes).

## 1. Authoritative Route Coverage (67 Route Files in `server/routes/`)
Verified live by `auditRouteStorageCoverage()` in `verifyV30_6CutoverAndMigrationSuite.ts` (`V306-07`, `V306-08`):
- **PG-aware routes:** **48 / 67** (includes newly mounted `v306OperationsHub.ts` backed by `v306AcademicExtRepo` & `v306GovernanceRepo`)
- **JSON-only operational routes (guarded fail-closed in `server.ts` when `STORAGE_ENGINE=postgres`):** **18 / 67** (`academics.ts`, `academicIntelligence.ts`, `academicsMobilityV19.ts`, `aiIntelligence.ts`, `authorityBenchmarkV18.ts`, `countryPacksV19.ts`, `curriculumLearning.ts`, `demoV20.ts`, `groupsV18.ts`, `identityFinanceAuthorityV19.ts`, `integrations.ts`, `intelligence.ts`, `liveLearning.ts`, `mobilityV18.ts`, `networkV18.ts`, `opportunitiesV18.ts`, `opportunityEngine.ts`, `setupV21.ts`)
- **In-memory static reference route:** **1 / 67** (`globalFramework.ts`)

## 2. Schema, Isolation & Cutover Gate
- **Tables / RLS (`2026.30.6`):** **98 tables / 92 FORCE RLS** verified on isolated PGlite (`V306-01`).
- **Migration Registry:** 8 versioned forward-only SHA-256 checksummed migrations with advisory lock `202630601` and tamper drift detection (`MIGRATION_CHECKSUM_MISMATCH`).
- **Fail-Closed Policy:** `requirePgOrAllowDevJson` returns HTTP `503` (`POSTGRES_REQUIRED_UNAVAILABLE`) when `STORAGE_ENGINE=postgres` or production `DATABASE_URL` is active without a healthy PG executor — zero silent fallback to JSON.
- **Cutover Gate (`/api/v306`):** 8 states (`NOT_CONFIGURED`..`OPERATIONAL`), auto-cutover permanently disabled, `POST /api/v306/cutover/approve` returns `409` while blocked (`V306-06`, `V306-07`).

## 3. Live Environment Blockers
- Unset environment variables: `DATABASE_URL`, `STORAGE_ENGINE`, `JWT_SECRET`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY`, `BACKUP_S3_*`, and all payment/SMS/Email/WhatsApp provider keys.
- Live JSON database remains untouched: `data/schoolsoul_db.json` SHA-256 = `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`.
