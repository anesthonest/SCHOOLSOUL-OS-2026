# SchoolSoul OS — V26.0 Higher Education & TVET Report

**Target Schema:** `2026.26.0` | **Sector:** `HIGHER_EDUCATION` | **Report Date:** 2026-12-22

## 1. Existing Modules Reused

- Preserved `server/routes/higherEd.ts` (campuses, faculties, programmes, courses, registrations, degree audit, graduation eligibility, research, internships, TVET workshops & assets, academic standing, financial standing).

## 2. V26 Server-Side Prerequisite & GPA/CGPA Engine

- Added `POST /api/v26/higher-ed/check-prerequisites` enforcing missing prerequisite courses and semester credit load limits on the server.
- Added `POST /api/v26/higher-ed/gpa-calculate` supporting configurable `4.0`, `5.0`, or custom institution scales, computing exact semester GPA, cumulative CGPA, retake course codes, and academic standing (`GOOD_STANDING`, `ACADEMIC_WARNING`, `ACADEMIC_PROBATION`).

## 3. Official Transcripts with SoD & Verification

- Added **`ss_transcripts`** (tenant-scoped, **FORCE RLS**) with unique `reference_number`, SHA-256 `verification_hash`, status lifecycle (`DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `REVOKED`), and PostgreSQL **SoD `CHECK`**: `approved_by_user_id IS NULL OR approved_by_user_id <> generated_by_user_id`.
- Unapproved transcripts are explicitly returned with `isOfficial: false`.
- Added `GET/POST /api/v26/higher-ed/transcripts`, `POST /api/v26/higher-ed/transcripts/:id/approve`, and `GET /api/v26/higher-ed/transcripts/verify/:ref`.

## 4. TVET Competency & Practical Assessments

- Added **`ss_tvet_assessments`** (tenant-scoped, **FORCE RLS**) separating `PRACTICAL`, `WORKSHOP`, `SKILLS_DEMO`, `INDUSTRIAL_ATTACHMENT`, and `WORKPLACE_EVAL` records (`COMPETENT`, `NOT_YET_COMPETENT`, `IN_PROGRESS`, `WITH_DISTINCTION`) from conventional GPA calculations.
- Added `GET/POST /api/v26/higher-ed/tvet-assessments`.

## 5. Verified Evidence

- `V26-HE-01` PASS: `prereqAllowed=false, missing=MTH101, gpa=4.5`.
- `V26-TRN-01` PASS: `create=201, selfApp=403, deanApp=200, verified=true`.
- `V26-TVET-01` PASS: `status=201, comp=COMPETENT`.

## 6. Honest Limitation

- Legacy `server/routes/higherEd.ts` routes remain on JSON operational storage; new `/api/v26/higher-ed/*` routes are PG-first with JSON fallback.
