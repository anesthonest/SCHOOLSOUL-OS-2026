# SchoolSoul OS — V30.6 Bulk Import and Export Report

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Status Summary:** **WORKING** (templates, dry-run validation, formula-safe RFC-4180 CSV & JSON filtered exports, RBAC enforcement).

## 1. Formula-Safe Filtered Exports (`GET /api/v306/ops/exports/:entity`)
- Supported entities: `class-list`, `student-register`, `staff-list`, `subject-list`, `attendance-register`, `fee-statements`, `mark-sheet` (invalid entity returns `400`).
- **Security Controls:**
  - Protected by `requireRoles(...STAFF_EXPORT_ROLES)` (`Student` and `Parent` receive `403`).
  - Strictly tenant-scoped via `belongsToTenant(record.schoolId, schoolId)`.
  - Neutralizes CSV formula injection: leading `=`, `+`, `-`, `@`, `\t`, or `\r` prefixed with `'` and wrapped with doubled-quote RFC-4180 escaping.
  - Includes branded institutional metadata header (`# <School> | <Year> | <Term> | Records: <N>`).
  - Supports `?format=json` and `?classGrade=` filtering.

## 2. Bulk-Import Templates & Dry-Run Validation
- Templates (`GET /api/v306/ops/bulk-import/templates/:category`): `students`, `guardians`, `staff`, `marks`, `fees`, `attendance`.
- Atomic dry-run validator (`POST /api/v306/ops/bulk-import/validate`): max 5,000 rows per batch; detects in-batch duplicates, missing required learner fields, out-of-range marks (`0..maxScore`), non-positive fee amounts, and invalid attendance statuses; returns `canCommit: false` whenever any error exists.
- Existing client-side `src/services/bulkImportService.ts` preserved without duplication.

## 3. Verification
- `EXP-04` (RBAC block `403`, branded CSV header, `400` invalid entity, JSON fee-statement export): **PASS**
- `EXP-05` (templates & dry-run catching duplicates and out-of-range scores): **PASS**
