# SchoolSoul OS — V30.6 Report Card and Examination Report

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Status Summary:** **WORKING** (report designer/templates, mark-sheet formula-safe export, bulk marks dry-run validation, configurable GPA engine); **PARTIALLY WORKING** (full live examination moderation cycle awaiting human school UAT).

## 1. Existing & Upgraded Features
- **Assessments & Moderation (`assessmentsV16.ts`, `reports.ts`):** Continuous assessment entry, grading, report card templates, and official credential verification (unpublished drafts rejected by QR verification). Both routes are PG-aware via V30.6 repositories.
- **Mark-Sheet Export (`GET /api/v306/ops/exports/mark-sheet`):** Branded, RBAC-gated (`Student`/`Parent` denied `403`), tenant-scoped, formula-injection neutralized CSV/JSON export.
- **Bulk Marks Dry-Run (`POST /api/v306/ops/bulk-import/validate`, `category: "marks"`):** Validates duplicate `(studentId, subjectCode, term)` entries and rejects out-of-range scores outside `0..maxScore`.
- **Higher Ed Configurable GPA (`POST /api/v306/ops/higher-ed/calculate-gpa`):** Institution-supplied grading scale, retakes, failed attempt history count, and exemptions.

## 2. Verification
- `EXP-04`, `EXP-05`, `EXP-06`: **PASS**
- Official registrar print/PDF sign-off on real examination cycle: **NOT TESTED**
