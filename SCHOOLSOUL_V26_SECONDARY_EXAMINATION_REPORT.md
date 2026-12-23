# SchoolSoul OS — V26.0 Secondary Examination Report (O-Level & A-Level)

**Target Schema:** `2026.26.0` | **Sector:** `SECONDARY` | **Report Date:** 2026-12-22

## 1. O-Level & A-Level Academic Structure

- Reuses S.1–S.6 classes, compulsory/elective subject catalogues (`23` subjects, `1,200` subject enrolments), and A-Level combinations (`4` combinations, `80` combination enrolments) inside `server/routes/academics.ts`.
- Added **`POST /api/v26/secondary/combinations/validate`** (`evaluateCombinationEligibility`) supporting PCM, PCB, HEG, and custom institution-defined combinations while detecting:
  - Missing combination codes.
  - Incomplete principal subject sets.
  - Subjects duplicated across principal and subsidiary slots.
  - Capacity limits.
  - Incompatible subject pairings.

## 2. Examination Lifecycle, Ranking, Analytics & Publish Lock

- Existing `Draft -> Submitted -> Approved -> Locked` mark-sheet workflow with SoD and reopen audit trail in `server/routes/academics.ts` is preserved.
- Extended `ss_mark_sheets` with `is_published`, `published_at`, and `published_by_user_id`.
- Added:
  - `POST /api/v26/secondary/exams/calculate-ranking` (`COMPETITION_1224` and `DENSE_1223` tie policies).
  - `POST /api/v26/secondary/exams/analytics` (grade distribution, pass rate, absent/missing counts, deterministic support threshold flags with explicit human-review note).
  - `POST /api/v26/secondary/exams/:markSheetId/publish` (rejects unapproved/draft mark sheets with **HTTP `409`**; locks published results).
- Mounted compact `V26GradingScaleBar` inside `src/pages/AssessmentExamsPage.tsx` preserving the original dark-and-gold design.

## 3. Verified Evidence

- `V26-SEC-01` PASS: `pcmEligible=true, badEligible=false, issues=2`.
- `V26-EXM-01` PASS: `pos3=3, support=1, draftPub=409, appPub=200`.
