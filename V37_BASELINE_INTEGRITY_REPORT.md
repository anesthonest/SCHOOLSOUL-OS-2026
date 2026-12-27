# SchoolSoul OS V37.0 — Baseline Integrity & Protected Institutions Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V37.0 (Baseline: V36.0)  
**Honest Release Classification:** `INTERNAL TESTING READY`

---

## 1. Byte-Identical Database & Recovery Copies

A fresh V37.0 baseline recovery copy was created before making changes. All four files share the exact same SHA-256 digest before and after all V37.0 changes and tests:

| File | SHA-256 | Status |
| --- | --- | --- |
| `data/schoolsoul_db.json` (live) | `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` | Unchanged |
| `data/backups/schoolsoul_v31_0_baseline_backup.json` | `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` | Verified Match |
| `data/backups/schoolsoul_v36_0_baseline_backup.json` | `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` | Verified Match |
| `data/backups/schoolsoul_v37_0_baseline_backup.json` *(new)* | `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` | Verified Match |

Schema version remains `2026.9.0`. Total local backup artifacts: `33` (`21` `.json`, `12` `.tar.gz`, `0` `.enc`, `0` verified off-site S3).

---

## 2. Protected Institutions Verified Intact

| Institution ID | Sector | Sector Locked | Excluded from Pilot & Auto-Migration |
| --- | --- | --- | --- |
| `school-acceptance-1796468424301` | `SECONDARY` | `true` | Yes (enforced in API & UI) |
| `demo-tenant-v20` | `SECONDARY` | `true` | Yes (enforced in API & UI) |

---

## 3. Route Migration Preservation

Adding `/api/v370` (`server/routes/v370Infrastructure.ts`) increased total route files from `72` to **`73`**:
- **PG-aware routes:** `72`
- **JSON-only operational routes:** `0`
- **Static reference route:** `1` (`server/routes/globalFramework.ts`)

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
