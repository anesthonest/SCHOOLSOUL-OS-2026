# SCHOOLSOUL OS V33.0 — SCHOOL MARKET REGRESSION REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V33.0  
**Suites Executed:** `V33.0`, `V32.0`, `V31.0`, `V30.1 Browser CDP QA`

---

## Critical V33.0 Discovery: Within-Same-Tenant Duplicates in `marketListings`

Forensic scanning identified `marketListings` as the **only** collection in `data/schoolsoul_db.json` containing duplicate IDs **within the same tenant**:

- `school-market-tenant-B::mkt-test-draft-school-b` — **99** occurrences
- `school-market-tenant-B::mkt-test-pub-school-b` — **99** occurrences
- `school-market-tenant-A::mkt-test-prod-lifecycle-1` — **99** occurrences

Total: **`306`** rows, **`12`** unique global IDs, **`294`** within-same-tenant extra rows.

## Verified Resolution & Regression Results

- **Zero Loss / Zero Overwrite:** Deterministic occurrence-indexed surrogate keys assigned unique IDs to all **`306 / 306`** `marketListings` rows.
- **Isolated PG Persistence:** All **`306`** listings persisted in `ss_v306_market_listings` with `0` duplicates on repeat import and verified RLS tenant boundary (`school-market-tenant-A` sees only its own rows).
- **Ledger Separation:** `SCHOOL_MARKET` (`0` orders) stays strictly separated from `SCHOOL_FEES` (`386` records / `250,895,000` UGX).
- **RBAC & Help Rules (`V32-06`, `W-D-01`):** Unauthenticated access → `401`, help rules → `200`, student coupon creation → `403`.
- **Browser QA (`CDP-05`, `CDP-07`):** Staff sees Coupons tab; Student hides Coupons tab and uses scoped `v2` cache keys (`0` legacy keys).

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
