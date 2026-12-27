# SchoolSoul OS V37.0 — Non-Superuser RLS Verification Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V37.0 (Baseline: V36.0)  
**Honest Release Classification:** `INTERNAL TESTING READY`

---

## 1. Local Isolated PGlite Proof (`V37-02` & `V36-01`)

Using a genuine `NOSUPERUSER NOBYPASSRLS` PostgreSQL role (`schoolsoul_app_runtime`), **without** any SQL `WHERE school_id = ...` filter:

| Check | Result (`LOCAL_ISOLATED_PGLITE`) |
| --- | --- |
| `rolsuper` | `false` |
| `rolbypassrls` | `false` |
| Missing tenant context `SELECT` row count | `0` |
| Missing tenant context `INSERT` | **Blocked** |
| Tenant A cross-tenant `SELECT` count | `0` |
| Tenant A cross-tenant `UPDATE` affected rows | `0` |
| Tenant A cross-tenant `DELETE` affected rows | `0` |
| Tenant A cross-tenant `INSERT` (into Tenant B) | **Blocked** |
| Tenant B isolated `SELECT` | Tenant B only |
| Transaction rollback (`ss_institutions`) | **Verified** (`0` residual rows) |
| Cross-sector lock preservation | **Verified** (`PRIMARY`/`HIGHER_EDUCATION` locked) |

---

## 2. Managed Staging PG Verification Status

**`BLOCKED`** — Embedded PGlite does **not** satisfy managed PostgreSQL staging verification. Once `DATABASE_URL` is configured, re-run `runStagingIntegrityProbe(exec, 'MANAGED_STAGING_PG')` using the real staging runtime role.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
