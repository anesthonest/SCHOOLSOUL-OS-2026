# SchoolSoul OS V40.0 — RLS & Tenant Isolation Report

**Developer:** VINEXSAH TECHNOLOGIES  
**External Staging Status:** **`BLOCKED`** (awaiting managed PG 16)

## Evidence
- **Local isolated PGlite (`V36-01`, `V37-02`):** Non-superuser `schoolsoul_app_runtime` (`rolsuper=false, rolbypassrls=false`); missing context returns `0` / blocks INSERT; cross-tenant SELECT/UPDATE/DELETE/INSERT blocked (`0` leaks); `92/92` tenant tables have `FORCE ROW LEVEL SECURITY`.
- **Synthetic multi-tenant FK isolation (`V33-03`):** School A/B identical IDs isolated; cross-tenant FK link blocked (`fkCrossTenantBlocked=1`).
- **Protected institutions:** `school-acceptance-1796468424301` and `demo-tenant-v20` locked from pilot onboarding (`HTTP 403`) and UI legacy migration (`HTTP 403`).
- **External managed PG verification:** Pending owner database provisioning.
