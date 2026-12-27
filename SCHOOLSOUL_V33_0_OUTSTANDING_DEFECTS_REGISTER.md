# SCHOOLSOUL OS V33.0 — OUTSTANDING DEFECTS REGISTER

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V33.0

---

## Defects Discovered & Closed in V33.0

| ID | Severity | Description | Resolution in V33.0 | Status |
|----|----------|-------------|---------------------|--------|
| V33-D01 | **HIGH** | V32.0 reported only 4 colliding collections; full scan uncovered **20** colliding collections (`885` extra rows). | Full dynamic scanner `investigateDuplicateIds()` scans all 85 collections. | **RESOLVED (ENGINE)** |
| V33-D02 | **HIGH** | `marketListings` contains **3 within-same-tenant** duplicate IDs repeated `99` times each (`294` extra rows), breaking naive `(school_id, id)` composite PKs. | Canonical fingerprint-sorted `occ#N` deterministic surrogate keys preserve all `306/306` rows. | **RESOLVED (ENGINE)** |
| V33-D03 | **MEDIUM** | **8** historical `usr-pending-*` IDs reused between `users` and `students`/`staff` collided in single-column `ss_v330_id_map` PK. | Changed `reverseMap` key and `ss_v330_id_map` PK to `(collection_name, target_id)` (`6,634/6,634` persisted). | **RESOLVED** |

## Open Items & External Blockers

| ID | Severity | Description | Owner | Status |
|----|----------|-------------|-------|--------|
| EXT-01 | **CRITICAL** | Managed PostgreSQL (`DATABASE_URL`) not provisioned; live server remains on local JSON dev store. | Hosting / Infra | **OPEN** |
| EXT-02 | **CRITICAL** | `JWT_SECRET`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY` unset. | Security / Ops | **OPEN** |
| EXT-03 | **CRITICAL** | Off-site encrypted S3 backup (`BACKUP_S3_*`) not configured; restore drill pending. | Hosting / Ops | **OPEN** |
| EXT-04 | **HIGH** | Live payment (`PESAPAL`, `MTN MoMo`, `Airtel Money`) and messaging (`SMS`, `WhatsApp`, `Email`) keys unset. | Product / Vendor | **OPEN** |
| EXT-05 | **HIGH** | 46-item physical-device human UAT checklist remains `NOT_TESTED`. | Pilot Schools / QA | **OPEN** |
| TECH-01 | **LOW** | Live JSON file still retains historical test-fixture duplicates untouched (by preservation policy). | Migration Cutover Window | **DEFERRED TO STAGING CUTOVER** |

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
