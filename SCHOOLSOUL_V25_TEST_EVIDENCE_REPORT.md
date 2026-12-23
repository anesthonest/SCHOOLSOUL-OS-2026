# SchoolSoul OS — V25.0 Test Evidence Report

**Target Schema:** `2026.25.0` | **Report Date:** 2026-12-22  
**Test Database Engine:** Isolated in-memory **PGlite PostgreSQL 19.0 WASM** (`/tmp/v22-pgtest/node_modules/@electric-sql/pglite`)  
**Remote Managed PostgreSQL:** `NOT_TESTED`

---

## 1. V25 Market Upgrade Suite — `18/18 PASS` (Exit 0)

Command: `npx tsx tests/verifyV25MarketUpgradeSuite.ts`

| ID | Category | Result | Measured Details |
|---|---|---|---|
| `V25-MIG-01` | MIGRATION | PASS | `ver=2026.25.0, migrated=true, idempotent=true, rolledBack=true` |
| `V25-DB-01` | SCHEMA | PASS | `tables=65/65, forceRls=60/60, added=10` |
| `V25-REC-01` | RECONCILIATION | PASS | `stu=571/571, gdn=155/155, adm=1/1, att=1009/1009, tt=30/30, pay=386/386, rct=180/180, orphans=0, mix=0, conflicts=0` |
| `V25-ADM-01` | ADMISSIONS | PASS | `adm=200, enr1=200(pg=POSTGRES_RELATIONAL), enr2Replay=true` |
| `V25-STU-01` | STUDENTS | PASS | `create=201, dup=409, promo=200(->Senior 2)` |
| `V25-QR-01` | QR_SECURITY | PASS | `ok=true, revoked=Revoked, expired=Expired` |
| `V25-PAR-01` | PARENT_ACCESS | PASS | `parACount=1, crossFamily=403, parBCount=0` |
| `V25-ATT-01` | ATTENDANCE | PASS | `saved=4, alerts=3, rate=25%, chronic=1` |
| `V25-TT-01` | TIMETABLE | PASS | `engine=CONSTRAINT_SOLVER_DETERMINISTIC, placed=10, unplaced=0, conflicts=0, injectedDetect=2` |
| `V25-PRIM-01` | PRIMARY | PASS | `nurseryId=nc-v25-1, mealStatus=201` |
| `V25-SEC-01` | SECONDARY_SOD | PASS | `dbCheckBlockedSelfApproval=true` |
| `V25-ACCT-01` | ACCOUNTING | PASS | `unbal=400, feesInc=750000, subExp=150000, balanced=true` |
| `V25-COM-01` | INTEGRATIONS | PASS | `providers=9, liveVerified=0, smsStatus=PROVIDER_NOT_CONFIGURED, ussdOk=true` |
| `V25-EXP-01` | EXPORT | PASS | `parent=403, admin=200` |
| `V25-RLS-01` | RLS_ISOLATION | PASS | `crossTenantRowsVisible=0` |
| `V25-FC-01` | FAIL_CLOSED | PASS | `studentsStatus=503` |
| `V25-PROT-01` | SAFETY | PASS | `stJude=SECONDARY:locked=true, demo=SECONDARY:locked=true` |
| `V25-SAFE-01` | SAFETY | PASS | `pre=a5c5129114f4..., post=a5c5129114f4...` |

## 2. Regression Suites (Sequential Execution)

- **V24 Suite** (`npx tsx tests/verifyV24IdentityInstitutionPostgresSuite.ts`): **18/18 PASS** (Exit 0). Key metrics: `tables=55`, `forceRls=50/50`, `users=115/115`, `plainOtp=0`, `plainRst=0`, `apiSelfApprove=403`, `dbCheckBlocked=true`, `cutover=false`, `pre=a5c5129114f4..., post=a5c5129114f4...`.
- **V23 Suite** (`runV23OperationalPostgresSuite`): **14/14 PASS** (Exit 0). Key metrics: `tables=46/46`, `tenantScopedRls=42`, `completion=100%`, `fkOrphans=0`, `cutoverPermitted=false`, `gatesPassed=0/10`, `visibleRowsWithoutTenantContext=0`, `preSha=a5c5129114f4... === postSha=a5c5129114f4...`.
  - Benchmarks (local PGlite): `100: ins=16.58ms/sel=6.05ms`, `1000: ins=108.24ms/sel=2.33ms`, `10000: NOT_TESTED`.
- **V22 Suite** (`runV22RelationalProductionSuite`): **14/14 PASS** (Exit 0). Key metrics: `40/40` base tables, `fkOrphans=0`, `crossReadB=0`, `selfApprovalBlocked=true`, `allCountsMatched=true`, `restoredStudents=573`, `dropped=46, afterDrop=0, afterReapply=40`, `preSha=a5c5129114f4... === postSha=a5c5129114f4...`.
  - Benchmarks (local PGlite): `1: 6.21ms/5.4ms`, `10: 7.43ms/2.98ms`, `100: 18.37ms/3.28ms`, `1000: 146.36ms/3.31ms`, `10000: projected`.

## 3. Typecheck, Production Build & Dev Server Restart

- `npx tsc --noEmit`: **Exit 0** (0 errors). *(Fixed 1 TS error in `server/routes/v25Operations.ts:453`: `req.user?.userId` -> `req.user?.id`.)*
- `compile_applet`: **Build succeeded - the applet is compiled**.
- `restart_dev_server`: **Dev server restarted successfully**.
- Note: `package.json` has no `lint` script; `npx tsc --noEmit` + `compile_applet` were used.

## 4. Live HTTP Probes (`http://127.0.0.1:3000`)

| Endpoint | HTTP Status | Result |
|---|---:|---|
| `/api/health` | `200` | `postgresActive: false`, `paymentsEnabled: false`, `studentsCount: 571`, `usersCount: 115`, `rolesCount: 22`, `financialRecordsCount: 386`, `auditLogsCount: 697` |
| `/api/v25/status` | `401` | Protected |
| `/api/v25/providers/status` | `401` | Protected |
| `/api/v25/accounting/statements` | `401` | Protected |
| `/api/v25/export/students` | `401` | Protected |
| `/api/v25/communications` | `401` | Protected |
| `/api/v25/boarding/summary` | `401` | Protected |
| `/api/v25/primary/meals-transport` | `401` | Protected |
| `/api/students` | `401` | Protected |
| `/api/admissions` | `401` | Protected |
| `/api/academics/timetable/conflicts` | `401` | Protected |
| `/api/v22/storage/v24-status` | `401` | Protected |
| `/api/v22/storage/v24-setup-summary` | `401` | Protected |
| `/api/v22/storage/cutover-gate` | `401` | Protected |
| `/api/v22/storage/status` | `401` | Protected |
