# SchoolSoul OS V37.0 — Tenant & Sector Isolation Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V37.0 (Baseline: V36.0)  
**Honest Release Classification:** `INTERNAL TESTING READY`

---

## 1. Independent Sector Systems Verified (`LOCAL_ISOLATED_PGLITE` + Automated Suites)

- **Three independent sector workflows (`W-J-30`):** `30/30 PASSED` (`10` Primary & Nursery + `10` Secondary O-Level/A-Level + `10` Higher Education & TVET).
- **Daily operations across 3 synthetic sectors (`V35-04`):** Full student, staff, attendance, and payment flows with SoD self-approval blocked and **`0` cross-sector leaks**.
- **Permanent sector locks (`V37-02`, `EXP-01`):** `PRIMARY` and `HIGHER_EDUCATION` locks enforced cleanly; invalid sector rejected with `HTTP 400`.
- **Protected `SECONDARY`-locked institutions:** `school-acceptance-1796468424301` and `demo-tenant-v20` remain untouched, locked, and blocked from pilot onboarding and UI-approved legacy migration (`HTTP 403`).

---

## 2. Non-Superuser Tenant Isolation (`V37-02`, `V36-01`, `V33-03`)

- `schoolsoul_app_runtime` (`rolsuper=false`, `rolbypassrls=false`) enforced `missingCtx=0/blocked`, `crossRead=0`, `crossUpd=0`, `crossDel=0`, `crossIns=blocked`.
- Identical student/entity IDs across Schools A & B remain fully isolated; cross-tenant FK link in School C blocked (`fkCrossTenantBlocked=1`).
- **Staging caveat:** Re-execution on managed staging PostgreSQL remains **`BLOCKED`** pending `DATABASE_URL`.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
