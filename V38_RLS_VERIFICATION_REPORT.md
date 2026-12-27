# SchoolSoul OS V38.0 — RLS Verification Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V38.0 (Baseline: V37.0)  
**Honest Release Classification:** `INTERNAL TESTING READY`

---

## 1. Local Non-Superuser RLS Evidence (`LOCAL_ISOLATED_PGLITE`)

Re-verified in both `V37-02` and `V36-01` using dedicated `NOSUPERUSER NOBYPASSRLS` role `schoolsoul_app_runtime`:
- `rolsuper = false`, `rolbypassrls = false`
- Missing tenant context `SELECT`: `0` rows; `INSERT`: **blocked**
- Tenant A cross-tenant `SELECT`: `0`, `UPDATE`: `0`, `DELETE`: `0`, `INSERT` (for Tenant B): **blocked**
- Tenant B isolated `SELECT`: Tenant B only
- Schema registry: `98/98` tables, **`92/92` `FORCE ROW LEVEL SECURITY`** policies (`V306-01`)

---

## 2. Managed Staging PG RLS Status

**`BLOCKED`** — Local isolated PGlite does not count as managed staging verification. Run `runStagingIntegrityProbe(exec, 'MANAGED_STAGING_PG')` using the real staging `schoolsoul_app_runtime` login role once provisioned per `deploy/V38_STAGING_OPERATOR_GUIDE.md`.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
