# SCHOOLSOUL OS V33.0 — DUPLICATE ID INVESTIGATION

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V33.0  
**Scope:** Forensic Read-Only Scan of `data/schoolsoul_db.json` (Zero PII)

---

## Baseline Identity & Scan Scope

- **Source File:** `data/schoolsoul_db.json`
- **Source SHA-256:** `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`
- **Verified Recovery Copy:** `data/backups/schoolsoul_v31_0_baseline_backup.json` (identical SHA-256)
- **Total Array Collections Scanned (with `id` field):** `85`
- **Collections with Collisions:** `20`
- **Total Global Duplicate Extra Rows:** `885` (`591` cross-tenant + `294` within-same-tenant)

## Root Cause Classification

1. **Cross-Tenant Hardcoded Acceptance Fixtures (19 Collections, 591 Extra Rows):**
   Earlier automated acceptance tests ran repeatedly across newly generated tenant IDs (`school-acceptance-*`) using fixed string IDs such as `std-test-rec-1`, `pay-test-001`, `grp-acceptance-debate`, `msg-test-safe`, `prj-test-101`, `inv-revoked-test`, `live-class-*`, `skill-*`, `mission-*`, `opp-*`, and `club-*`. While unique inside each tenant, these IDs collide globally when imported into single-table primary keys (`PRIMARY KEY (id)`).
2. **Within-Same-Tenant Repeated Test IDs (1 Collection: `marketListings`, 294 Extra Rows):**
   Three hardcoded listing IDs were appended **99 times each** inside the same two test tenants:
   - `school-market-tenant-B::mkt-test-draft-school-b` — **99** occurrences
   - `school-market-tenant-B::mkt-test-pub-school-b` — **99** occurrences
   - `school-market-tenant-A::mkt-test-prod-lifecycle-1` — **99** occurrences
   This accounts for `297` rows (`294` extra rows), explaining why `marketListings` has `totalRecords=306` and `uniqueGlobalIds=12`. Even composite keys `(school_id, id)` alone would **fail or silently overwrite** those 294 records without occurrence disambiguation.
3. **Cross-Collection Pending User ID Reuse (8 Keys in `school-acceptance-1793302748865`):**
   Four pending student IDs (`usr-pending-1793391921498`, `usr-pending-1793392026293`, `usr-pending-1793392052923`, `usr-pending-1793392108933`) and four pending staff IDs (`usr-pending-1793391922327`, `usr-pending-1793392027193`, `usr-pending-1793392053349`, `usr-pending-1793392109874`) are reused between `users` and `students`/`staff`. Scoped journal PK `(collection_name, target_id)` prevents any collision in `ss_v330_id_map`.

## Investigation Safety Guarantee

No historical rows were deleted, merged, overwritten, or modified in `data/schoolsoul_db.json`.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
