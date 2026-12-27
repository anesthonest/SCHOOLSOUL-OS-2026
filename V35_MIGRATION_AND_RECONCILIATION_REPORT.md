# V35.0 MIGRATION AND RECONCILIATION REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Engine Preserved:** `server/db/relational/v330IdentityMigrationEngine.ts` (`2026.33.0`)  
**Suites Verified:** `V33.0` (`7/7 PASSED`), `V34.0` (`5/5 PASSED`), `V30.6 Cutover` (`8/8 PASSED`)

---

## Verified Migration Evidence (Live DB Read-Only → Isolated PGlite)

- **Mapping Checksum (SHA-256):** `844aafc7365e5aa9dad303fc07324423cd81aed4337d28ec6dd29a3f01e73f7f` (repeatable)
- **Records Mapped:** `6,634 / 6,634` unique reversible entries in `ss_v330_id_map` (`PRIMARY KEY (collection_name, target_id)`)
- **Collisions Resolved:** `20` colliding collections (`885` global extra rows: `591` cross-tenant + `294` same-tenant in `marketListings`, incl. `196` exact byte-identical rows + `99` distinct-timestamp lifecycle rows)
- **Cross-Entity Reuse Handled:** `8` `usr-pending-*` IDs shared between `users` and `students`/`staff`
- **Same-Tenant FKs Remapped:** `327` (`109` attendance, `109` payments, `109` community messages), `0` unresolved
- **Persisted Counts in Isolated PGlite:** `students=571`, `studentAttendance=1,009`, `paymentRecords=386` (`250,895,000` UGX exact), `marketListings=306`, `communityGroups=109`, `communityMessages=109`, `idMap=6,634`
- **Interruption Rollback (`PAYMENTS_WRITTEN`):** Atomic `ROLLBACK`, `0` partial rows persisted, `SUM=0`
- **Repeat-Import Idempotency:** `0` duplicate rows, `0` overwrites, identical `250,895,000` UGX sum
- **Live DB Unchanged:** `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
