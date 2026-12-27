# SchoolSoul OS V38.0 — Tenant Isolation Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V38.0 (Baseline: V37.0)  
**Honest Release Classification:** `INTERNAL TESTING READY`

---

## 1. Verified Controls

- **Non-superuser PostgreSQL RLS (`V37-02`, `V36-01`, `LOCAL_ISOLATED_PGLITE`):** `schoolsoul_app_runtime` (`rolsuper=false`, `rolbypassrls=false`) returned `missingCtx=0/blocked`, `crossRead=0`, `crossUpd=0`, `crossDel=0`, `crossIns=blocked`.
- **Cross-tenant FK enforcement (`V33-03`):** Identical synthetic IDs across Schools A & B isolated; cross-tenant link blocked (`fkCrossTenantBlocked=1`).
- **Protected tenants:** `school-acceptance-1796468424301` and `demo-tenant-v20` untouched, `SECONDARY`-locked, blocked from pilot selection and UI-approved legacy migration (`403`).
- **Managed staging PostgreSQL re-verification:** **`BLOCKED`** pending `DATABASE_URL`.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
