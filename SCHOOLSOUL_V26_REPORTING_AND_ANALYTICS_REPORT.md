# SchoolSoul OS — V26.0 Reporting & Analytics Report

**Target Schema:** `2026.26.0` | **Report Date:** 2026-12-22

## 1. Unified Reporting Centre

- Existing `server/routes/reports.ts` (report designer, templates, generation) preserved.
- Added **`GET /api/v26/reports/summary`** returning tenant- and sector-scoped operational counts (`studentsCount`, `markSheetsCount`, `reportCardsCount`, `timetableSlotsCount`, `feeAccountsCount`, `paymentsCount`, `totalFeePaymentsRecorded`).
- Added **`GET /api/v26/reports/export/:entity`** (`students`, `payments`, `mark-sheets`) generating properly quoted CSV downloads guarded strictly by server-side RBAC.

## 2. Examination & Financial Analytics

- `POST /api/v26/secondary/exams/analytics` produces grade distribution, pass rate, absent/missing candidate counts, and deterministic threshold-based learner support flags with an explicit non-AI human-review disclaimer.
- `GET /api/v26/finance/statements` produces period-labeled Trial Balance, Income & Expenditure, Balance Sheet, and Cash Flow summaries with accounting basis declared (`ACCRUAL` / `CASH`).

## 3. Verified Evidence

- `V26-EXM-01` PASS: explainable exam analytics verified (`support=1`).
- `V26-EXP-01` PASS: CSV export denied for Parent (`403`) and permitted for School Owner (`200`).
- Live port 3000 probes: `/api/v26/reports/summary -> 401`, `/api/v26/reports/export/students -> 401` unauthenticated.

## 4. Remaining Work

- Dedicated server-side PDF/Excel binary generation for V26 statement templates can be expanded on top of the existing JSON/CSV data layer; client-side printable/PDF export remains active on existing pages.
