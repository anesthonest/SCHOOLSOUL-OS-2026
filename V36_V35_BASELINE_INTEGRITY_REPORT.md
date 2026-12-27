# V36.0 V35 BASELINE INTEGRITY REPORT

**Developer:** VINEXSAH TECHNOLOGIES

---

## Verified Checksums & Backups

| Artifact | SHA-256 | Match |
|----------|---------|-------|
| `data/schoolsoul_db.json` (live dev DB) | `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` | Baseline |
| `data/backups/schoolsoul_v31_0_baseline_backup.json` | `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` | **MATCH** |
| `data/backups/schoolsoul_v36_0_baseline_backup.json` *(new)* | `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` | **MATCH** |

- **V35.0 Reports Verified:** `20 / 20` `V35_*.md` present.
- **Protected Institutions Intact:** `school-acceptance-1796468424301` (`SECONDARY`, `sectorLocked: true`) & `demo-tenant-v20` (`SECONDARY`, `sectorLocked: true`).
- **Route Audit:** `72` total route files (`71` PG-aware, `0` JSON-only, `1` static reference `globalFramework.ts`).
- **Local Backup Inventory (`data/backups/`):** `32` total entries (`20` `.json`, `12` `.tar.gz`, `0` `.enc`, `0` off-site S3).

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
