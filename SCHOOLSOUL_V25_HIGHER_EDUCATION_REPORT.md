# SchoolSoul OS — V25.0 Higher Education & TVET Report

**Target Schema:** `2026.25.0` | **Sector:** `HIGHER_EDUCATION` | **Report Date:** 2026-12-22

## 1. Existing Modules Reused & Preserved

SchoolSoul OS already ships `server/routes/higherEd.ts` supporting:
- Faculties, departments, and programmes.
- Course units, credit hours, and prerequisite rules.
- Semester registration and GPA / CGPA calculation.
- Transcript generation and academic standing workflows.

Per V25 instructions, no duplicate Higher Education menus or empty replacement modules were created.

## 2. V25 Shared Infrastructure Benefits for Higher Ed & TVET

- **Sector Isolation:** `v25-he-a` (`HIGHER_EDUCATION`, `sector_locked = TRUE`) validated in PostgreSQL schema; `requireSector` now resolves sector authoritatively from `ss_institutions.operating_sector` when PostgreSQL is active.
- **Digital Student IDs & QR Security:** `ss_digital_id_cards` issuance, verification, revocation, and expiry enforcement apply identically to tertiary learners.
- **Admissions-to-Enrolment:** `POST /api/admissions/:id/enroll` preserves `programmeId` and `programmeName` through atomic enrollment.
- **Accounting Ledger Separation & CSV Export:** Double-entry journals and RBAC CSV exports apply to Higher Education / TVET institutions under strict tenant isolation.
- **Provider Registry:** Communication and payment gateway states are reported honestly across all sectors (`9/9 NOT_CONFIGURED`).

## 3. Honest Scope Note

- `server/routes/higherEd.ts` was not rewritten onto PostgreSQL repositories in V25; it remains on JSON operational storage and continues to be scheduled for a dedicated Higher Ed repository migration batch prior to full PostgreSQL cutover.
