# SchoolSoul OS — V25.0 Primary & Nursery Operations Report

**Target Schema:** `2026.25.0` | **Sector:** `PRIMARY` | **Report Date:** 2026-12-22

## 1. Existing Primary Capabilities Preserved

- Nursery & Primary class hierarchies (Baby/Middle/Top, P.1–P.7), PLE readiness fields, guardian pickup logs, and sick bay records remain intact in `server/routes/academics.ts` and `server/routes/attendance.ts`.

## 2. V25 PostgreSQL Schema Additions

- **`ss_nursery_competencies`** (tenant-scoped, **FORCE RLS**): stores developmental domains (`language_literacy`, `numeracy_discovery`, `social_emotional`, `motor_skills_health`), `ple_readiness_status`, `teacher_observation`, and `assessed_by`, keyed uniquely per `(school_id, student_id, term, academic_year)`.
- Verified migration mapping in `server/db/relational/v25Migrator.ts`.

## 3. Meals & Transport Tracking API

- Added `GET /api/v25/primary/meals-transport` and `POST /api/v25/primary/meals-transport` guarded by `requireSector('PRIMARY')` and `requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Teacher', 'Bursar')`.
- Supports `type: 'MEAL' | 'TRANSPORT'`, recording route/meal plan, status, student linkage (optional), date, notes, and recorder.
- **PG-first persistence fix:** When an operational PG executor is active, entries persist into `ss_audit_events` (`PRIMARY_MEAL_LOG` / `PRIMARY_TRANSPORT_LOG`) inside tenant context without mutating `data/schoolsoul_db.json`; falls back to `db.primaryMealsTransportLogs` in JSON mode.

## 4. Sector Isolation Fix (`requireSector`)

- During V25 testing, `requireSector('PRIMARY')` originally checked only JSON `v17Institutions`, returning `403` for PG-only tenant `v25-prim-a`.
- `requireSector` in `server/middleware/authMiddleware.ts` now queries `ss_institutions.operating_sector` via the operational PG executor first, falling back to JSON only when PG is inactive.
- **Verified:** `V25-PRIM-01` PASS (`nurseryId=nc-v25-1, mealStatus=201`).

## 5. Honest Limitation

- Existing nursery competency HTTP routes inside `server/routes/academics.ts` remain on JSON operational storage; only the DDL/schema, migrator, and repository layers are currently PostgreSQL-ready.
