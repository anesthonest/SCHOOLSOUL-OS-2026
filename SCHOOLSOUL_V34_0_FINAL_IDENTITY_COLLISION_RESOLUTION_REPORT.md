# SCHOOLSOUL OS V34.0 — FINAL IDENTITY COLLISION RESOLUTION REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Classifier:** `classifyAllIdentityFindings()` (`/server/services/v340PilotGateService.ts`)  
**API:** `GET /api/v340/identity-classification` (admin-only, read-only, zero PII)

---

## Five-Category Forensic Classification (All 85 Collections Scanned)

| # | Category | Findings | Measured Scope & Detail | Resolution |
|---|----------|---------:|-------------------------|------------|
| 1 | `SAME_ENTITY_SAME_TENANT_DUPLICATE` | 3 | `marketListings` keys repeated `99` times each inside `school-market-tenant-B` (`mkt-test-draft-school-b`, `mkt-test-pub-school-b`) and `school-market-tenant-A` (`mkt-test-prod-lifecycle-1`). Differing fields on `mkt-test-prod-lifecycle-1`: `['orders', 'createdAt', 'updatedAt']` (`99` distinct payloads). | Fingerprint-sorted occurrence surrogate IDs (`occ#0..occ#98`); all `306/306` listings preserved with zero overwrite. |
| 2 | `CROSS_TENANT_GLOBAL_DUPLICATE` | 19 | `19` collections (`591` extra rows) where fixed acceptance IDs (`std-test-rec-1`, `pay-test-001`, `grp-acceptance-debate`, `msg-test-safe`, `prj-test-101`, etc.) repeat across different `schoolId` values. | Deterministic tenant-scoped surrogate keys (`ts_<prefix>_<16hex>`) preserving `legacyLocalId` in `ss_v330_id_map`. |
| 3 | `CROSS_ENTITY_LEGITIMATE_REUSE` | 1 (8 IDs) | `4` Student IDs (`usr-pending-1793391921498`, `...2026293`, `...2052923`, `...2108933`) and `4` Teacher IDs (`usr-pending-1793391922327`, `...2027193`, `...2053349`, `...2109874`) reused across `users` and `students`/`staff` inside `school-acceptance-1793302748865`. Separate relational table PK spaces. | Journal PK scoped to `(collection_name, target_id)`. Note: `userId` field on peer rows is currently unpopulated; backfill recommended during staging onboarding cleanup. |
| 4 | `TRUE_DUPLICATE_BUSINESS_RECORD` | 2 (196 rows) | `mkt-test-draft-school-b` (`98` extra byte-identical rows, `distinctPayloads=1`) and `mkt-test-pub-school-b` (`98` extra byte-identical rows, `distinctPayloads=1`). | Preserved untouched in live JSON; assigned unique surrogate IDs for rehearsal; archive-only cleanup deferred until explicit operator approval on staging. |
| 5 | `INVALID_OR_AMBIGUOUS_REFERENCE` | 4 | Operational collections missing `schoolId` (global reference tables like `roles`, `v19CountryPacks` excluded): `users` (`2` active `Former Headteacher` accounts: `usr-1787162416946`, `usr-1787824700901`), `auditLogs` (`663/697` legacy pre-multi-tenant entries), `notifications` (`36/36`), `staffProfiles` (`2/2`). | Never auto-assigned to protected or pilot tenants; route to explicit global archive or operator-verified `schoolId` backfill during staging cutover. |

## Invoice-Level Payments Verification (Not Orphans)

All **`36 / 36`** `paymentRecords` lacking a `studentId` carry a valid **`invoiceId`** (`35` carry `receiptNumber`, sum = **`13,695,000` UGX**, `3` schools, statuses `SUCCESS`/`PENDING`). True orphaned payments lacking both `studentId` and `invoiceId` = **`0`**.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
