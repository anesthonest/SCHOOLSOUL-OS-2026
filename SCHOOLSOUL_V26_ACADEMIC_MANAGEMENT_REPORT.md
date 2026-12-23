# SchoolSoul OS — V26.0 Academic Management Report

**Target Schema:** `2026.26.0` | **Report Date:** 2026-12-22

## 1. Universal Academic Foundation

- Reused `ss_academic_years`, `ss_academic_terms`, `ss_classes`, `ss_streams`, `ss_subjects`, `ss_departments`, `ss_faculties`, and `ss_programmes`.
- Extended `ss_academic_terms` with `period_type` (`TERM`, `SEMESTER`, `TRIMESTER`) so school terms and university semesters coexist accurately inside separate institutional calendars.
- Added `GET/POST /api/v26/academic/periods` (PG-first via `withTenantContext` + JSON fallback).
- Added **`ss_grading_scales`** (FORCE RLS) supporting institution-configurable `NUMERIC_PERCENT`, `AGGREGATE_POINTS`, `GPA_4`, `GPA_5`, and `CUSTOM_GPA` scales with tie-breaking policies (`COMPETITION_1224` vs `DENSE_1223`).
- Added `GET/POST /api/v26/academic/grading-scales` and `POST /api/v26/academic/grade-evaluate`.

## 2. Historical Record Preservation

- Academic years and periods are created additively (`is_active: FALSE` unless switched explicitly); adding a new year or term never overwrites historical mark sheets, report cards, or transcripts.

## 3. Verified Evidence

- `V26-ACAD-01` PASS: `term=201(TERM), sem=201(SEMESTER)` persisted cleanly in PostgreSQL.
- `V26-GRD-01` PASS: `scale=201, evalGrade=A, pts=5`.
- `V26-REC-01` PASS: `subj=23/23, ass=6/6, ms=15/15, marks=300/300, rc=75/75, orphans=0`.
