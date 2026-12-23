# SchoolSoul OS — V26.0 Primary & Nursery Assessment Report

**Target Schema:** `2026.26.0` | **Sector:** `PRIMARY` | **Report Date:** 2026-12-22

## 1. Existing Primary & Nursery Workflows Preserved

- Baby/Middle/Top Class, P.1–P.7 hierarchies, nursery competencies (`ss_nursery_competencies`), guardian pickups, sick bay welfare, and V25 primary meals/transport logs (`/api/v25/primary/meals-transport`) remain intact.

## 2. V26 PLE Preparation & Readiness

- Added **`ss_ple_readiness_records`** (tenant-scoped, **FORCE RLS**): stores learner `subject_scores`, `practice_aggregate`, `readiness_band`, `teacher_notes`, and strict `data_source = 'INTERNAL_PRACTICE_ONLY'`.
- Added `GET/POST /api/v26/primary/ple-readiness` guarded by `requireSector('PRIMARY')` and `requireRoles(...)`.
- Responses explicitly include `officialUnebConnected: false` so internal practice records are never mislabeled as official UNEB results.

## 3. Verified Evidence

- `V26-PRIM-01` PASS: `ple=201, src=INTERNAL_PRACTICE_ONLY, uneb=false, crossSector=403`.

## 4. Honest Limitations & External Blockers

- Official UNEB examination result integration: `EXTERNAL_INTEGRATION_REQUIRED` (no authorised connection configured).
- Existing `academics.ts` nursery competency HTTP handlers still use JSON fallback at the HTTP layer; PG tables and migrator are verified.
