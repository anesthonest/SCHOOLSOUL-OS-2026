# SchoolSoul OS — Post-Upgrade Full System Verification Report

**Product:** SchoolSoul OS  
**Developer:** VINEXSAH TECHNOLOGIES  
**Existing Public URL:** `https://schoolsoul-os.onrender.com/`  
**Previous Baseline:** V41.0  
**Audit Type:** Comprehensive Post-Upgrade Verification (READ-ONLY + isolated synthetic tests only)  
**Audit Window:** `2026-12-27T11:51:17Z` – `2026-12-27T11:57:04Z`  
**Final Release Classification:** **`INTERNAL TESTING READY`** *(NO staging verification, NO pilot readiness, NO production cutover approval issued)*

---

## Classification Legend
- **VERIFIED** — Directly confirmed by live evidence (HTTP probe, automated test, build, or source inspection).
- **NOT VERIFIED** — Unavailable from this environment (private Render dashboard, authenticated live admin APIs, physical devices, real external providers).
- **BLOCKED** — Requires owner provisioning, credentials, authorization, or human review.
- **FAILED** — A test actually failed (reported with exact status/output).
- **NOT APPLICABLE** — Does not apply to current state.

---

## 1. Executive Summary

**CRITICAL FINDING #1 — Live Render Was Upgraded, But PostgreSQL Is Still NOT Connected:**
- Compared to the earlier audit (`10:09Z`, which observed `6.0.0-RELEASE-CANDIDATE`), `https://schoolsoul-os.onrender.com/` was upgraded around **`11:23Z`** (`uptimeSeconds: 1687` at `11:51:17Z`) and is now serving the V40/V41 codebase (`GET /api/v400/readiness-matrix`, `GET /api/v400/acceptance`, `POST /api/v400/run-live-checks`, `GET /api/v370/status`, and `GET /api/v22/storage/status` all return HTTP `401` auth-required instead of SPA HTML fallback).
- **HOWEVER**, `GET /api/health` and `GET /health` report **`database.type: "LocalPersistentStore"`**, **`postgresActive: false`**, and **`poolActive: false`**. Managed PostgreSQL is **NOT** connected on the live Render deployment.
- `server/config/version.ts` was not bumped past `29.0.0-RC1`, so `/api/health` reports `version: "29.0.0-RC1"`, `schemaVersion: "2026.29.0"`, `buildIdentifier: "SS-V29-RC1-20261223"`, `cutoverPermitted: false`, and `liveSettlementEnabled: false`.

**CRITICAL FINDING #2 — New Defects / Risks Identified:**
1. **Misconfigured Live Pesapal IPN Callback URL (HIGH):** `GET https://schoolsoul-os.onrender.com/api/payments/pesapal/health` (unauthenticated) returns `"ipnUrl": "https://ais-dev-ioqtaww2wrsgv5y3hif4v5-945644866497.europe-west2.run.app/api/billing/pesapal/ipn"` because `server/services/pesapalService.ts:211` falls back to the hardcoded AI Studio dev URL when `APP_URL` is unset on Render. *(Payments remain disabled.)*
2. **Production Dependency Vulnerabilities (HIGH):** `npm audit --omit=dev` reports **`14` vulnerabilities** (`3 critical`: `cross-spawn`, `proxy-addr`, `vite`; `3 high`: `body-parser`, `source-map-js`, `ws`; `8 moderate`).
3. **Monolithic Frontend Bundle (MEDIUM):** `vite build` produces a single `9,400.74 kB` (`1,612.14 kB` gzip) JS chunk (`dist/assets/index-DhoQZtL4.js`).
4. **Legacy Test Regressions / Sector-Conflict Status Drift (MEDIUM — 6 assertions):** `verifyV25` (`17/18`), `verifyV26` (`14/18`), and `verifyV27` (`18/19`) hit HTTP `409` on older synthetic fixtures (details in Section 15 & Section 21).
5. **Historical JSON Data Quality (MEDIUM — handled by V33 deterministic migrator):** `108` dup student IDs (`std-test-rec-1`), `108` dup payment IDs (`pay-test-001`), `294` extra dup market listings (`3` keys), `9` empty `password_hash` users, `6` blank-status users, `45` orphan account requests, and `703` missing-`schoolId` quarantined legacy rows.

**Automated Verification Totals (This Turn):**
- `tsc --noEmit`: **PASS** (`81.2s`, 0 errors)
- `npm run build`: **PASS** (Vite `30.76s` + esbuild `697ms`)
- Modern Suites (`V30.6`, `V30.6-Expanded`, `V33`, `V35`, `V36`, `V37`, `V38`, `V39`, `V40`): **`9/9` suites, `57/57` checks PASSED**
- Legacy/Domain Suites (`V23`, `V24`, `V25`, `V26`, `V27`, `V29-Cache`): `V23` (exit `0`), `V24` (`18/18`), `V29-Cache` (`6/6`), `V25` (`17/18` — 1 `FAILED`), `V26` (`14/18` — 4 `FAILED`), `V27` (`18/19` — 1 `FAILED`)
- Live local DB `SHA-256`: **unchanged** (`0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`)

---

## 2. Actual Deployed Version

| Test ID | Actual Operation | Environment | Result | Evidence | Timestamp | Data |
| --- | --- | --- | --- | --- | --- | --- |
| VER-01 | `GET /` | Live Render | **VERIFIED** | HTTP `200`, `0.349s`, `2,670` B, `<title>SchoolSoul OS</title>`, `x-render-origin-server: Render` | `2026-12-27T11:51:17Z` | Read-only |
| VER-02 | `GET /api/health` | Live Render | **VERIFIED** | HTTP `200`, `0.362s`, `version: "29.0.0-RC1"`, `schemaVersion: "2026.29.0"`, `buildIdentifier: "SS-V29-RC1-20261223"`, `freezeStatus: "RC_HARDENING"`, `cutoverPermitted: false`, `liveSettlementEnabled: false`, `environment: "production"`, `uptimeSeconds: 1687` | `2026-12-27T11:51:17Z` | Read-only |
| VER-03 | `GET /health` | Live Render | **VERIFIED** | HTTP `200`, `0.340s`, identical payload to `/api/health` | `2026-12-27T11:51:18Z` | Read-only |
| VER-04 | `GET /api/ready` & `GET /ready` | Live Render | **VERIFIED** | Both HTTP `200` (`0.267s` / `0.356s`), `{"ready":true,"status":"READY","service":"SchoolSoul Web Service"}` | `2026-12-27T11:51:18Z` | Read-only |
| VER-05 | `GET /api/v400/readiness-matrix`, `GET /api/v400/acceptance`, `POST /api/v400/run-live-checks`, `GET /api/v370/status`, `GET /api/v22/storage/status` | Live Render | **VERIFIED** | All returned HTTP `401` `{"error":"Authentication required to access this resource."}` (`0.261s`–`0.387s`), confirming V22–V41 routes are deployed & auth-gated | `2026-12-27T11:51:27Z`–`11:54:02Z` | Read-only |
| VER-06 | Compare live vs local `server/config/version.ts` | Live vs Local | **VERIFIED** | Exact match (`29.0.0-RC1` / `2026.29.0` / `SS-V29-RC1-20261223`). Note: `server/config/version.ts` has NOT been bumped for V40/V41 releases; misleadingly displays `29.0.0-RC1`. | `2026-12-27T11:51:20Z` | Read-only |
| VER-07 | Exact Git commit SHA on Render & local | Live & Local | **NOT VERIFIED** | Private Render dashboard inaccessible; local workspace has `GIT=ABSENT` (`no-git`). | `2026-12-27T11:51:19Z` | Read-only |

---

## 3. Render Deployment Status

- **Existing Public URL:** `https://schoolsoul-os.onrender.com/` (`server: cloudflare`, `x-render-origin-server: Render`, `x-powered-by: Express`). — **VERIFIED**
- **Deployment Upgraded Since `10:09Z`:** Yes (`6.0.0-RELEASE-CANDIDATE` → `29.0.0-RC1` + V37/V40/V41 API routes, uptime `1687s`). — **VERIFIED**
- **Separate Staging Service (`schoolsoul-v41-staging`):** Not accessible / not verified from this workspace. — **NOT VERIFIED**
- **Render Dashboard Private Settings (service name, plan, region, branch, `autoDeploy`, persistent disk mount, env var names, logs):** Not accessible from this workspace. — **NOT VERIFIED**
- **Missing `APP_URL` Evidence:** `GET /api/payments/pesapal/health` returned the hardcoded AI Studio dev fallback URL, strongly indicating `APP_URL` is **not** set on live Render. — **VERIFIED** (symptom) / **NOT VERIFIED** (dashboard env list)
- **Live Render Persistent Disk / Upload Survival:** Cannot be verified without private Render dashboard inspection. — **NOT VERIFIED**
- **`server.ts:93` `PORT`:** Hardcoded `const PORT = 3000;`. — **VERIFIED** (source)
- **Node Runtime (local):** `v22.24.0`. — **VERIFIED** (local) / **NOT VERIFIED** (live)

---

## 4. PostgreSQL Connectivity

| Test ID | Check | Environment | Result | Evidence | Timestamp | Data |
| --- | --- | --- | --- | --- | --- | --- |
| PG-01 | Managed PostgreSQL active on live Render | Live Render | **FAILED** (not connected) | `GET /api/health`: `database.type="LocalPersistentStore"`, `connected=true`, `postgresActive=false`, `poolActive=false` | `2026-12-27T11:51:17Z` | Read-only |
| PG-02 | `DATABASE_URL` configured locally | Local Workspace | **BLOCKED** | `UNSET`; `scripts/verifyStagingEnv.ts` reports `managedPostgres.status="BLOCKED_UNCONFIGURED"`, `sslEnabled=false` | `2026-12-27T11:51:21Z` | Read-only |
| PG-03 | Silent JSON fallback blocked when PG required | Local (isolated test) | **VERIFIED** | `V306-04`, `V25-FC-01`, `V26-FC-01`, `V27-18`: HTTP `503` `POSTGRES_REQUIRED_UNAVAILABLE` when `STORAGE_ENGINE=postgres` without `DATABASE_URL` | `2026-12-27T11:53:52Z`–`56:15Z` | Synthetic |
| PG-04 | Readiness endpoint reports PG outage | Source code | **VERIFIED** | `server/routes/health.ts:76` returns HTTP `503 DEGRADED` when `databaseType === 'PostgreSQL' && !pgHealth.connected` | `2026-12-27T11:51Z` | Code |
| PG-05 | Actual managed PG provider, DB name, PG version, region, SSL mode | Managed PG | **BLOCKED** | No managed PostgreSQL instance connected to live or local workspace | `2026-12-27T11:51:21Z` | N/A |

---

## 5. Runtime Database Role

| Test ID | Check | Environment | Result | Evidence | Timestamp | Data |
| --- | --- | --- | --- | --- | --- | --- |
| ROLE-01 | Non-superuser runtime role enforcement in isolated PG-compatible engine | Local PGlite | **VERIFIED** | `V36-01`, `V37-02`: `role=schoolsoul_app_runtime` (`rolsuper=false`, `rolbypassrls=false`, `NOCREATEDB`, `NOCREATEROLE`) | `2026-12-27T11:54:55Z`–`55:19Z` | Synthetic |
| ROLE-02 | Actual managed PG runtime role & owner separation | Managed PG | **BLOCKED** | Managed PG not connected (`DATABASE_URL` unset / `postgresActive: false`) | `2026-12-27T11:51:21Z` | N/A |
| ROLE-03 | Frontend/log exposure of runtime DB credentials | Local source/CLI | **VERIFIED** | `scripts/verifyStagingEnv.ts` sets `secretsExcluded: true`; `postgresStore.ts` redacts host/credentials | `2026-12-27T11:51:21Z` | Read-only |

---

## 6. Schema and Migration Verification

- **Authoritative Latest Expected Relational Schema (Verified from Source):**
  - `server/db/relational/v306MigrationRegistry.ts:23-25`: **`V306_RELATIONAL_VERSION = '2026.30.6'`**, **`V306_EXPECTED_TABLES = 98`**, **`V306_EXPECTED_FORCE_RLS = 92`**, `8` authoritative migration entries (`V22` → `V30.6`).
  - Note: `server/config/version.ts:43-44` still displays stale manifest values (`postgresTables: 81`, `postgresForceRlsTables: 76` from V27/V29) — **documentation/manifest drift**.
- **Isolated PGlite Schema Verification (`V306-01`):** **VERIFIED** — `tables=98/98`, `forceRls=92/92`, `registry=8`, `idempotent=true`, `driftCaught=true` (`2026-12-27T11:53:52Z`, synthetic PGlite).
- **Live Managed PostgreSQL Schema & Checksums:** **BLOCKED** — no managed PostgreSQL connected.
- **Migration Rehearsal & Rollback (`V33-05`, `V33-06`):** **VERIFIED** (synthetic PGlite) — atomic rollback on interruption (`0` partial rows, `sum=0`), clean commit (`students=571`, `payments=386/250895000`, `att=1009`, `mkt=306`, `groups=109`, `msgs=109`), idempotent repeat import (`0` dups), deterministic `idMap=6634`.

---

## 7. RLS and Tenant Isolation

| Test ID | Check | Environment | Result | Evidence | Timestamp | Data |
| --- | --- | --- | --- | --- | --- | --- |
| RLS-01 | `FORCE ROW LEVEL SECURITY` coverage | Local PGlite | **VERIFIED** | `92/92` tenant-scoped tables enforced (`V306-01`) | `2026-12-27T11:53:52Z` | Synthetic |
| RLS-02 | Non-superuser cross-tenant SELECT/UPDATE/DELETE/INSERT & missing-context denial | Local PGlite | **VERIFIED** | `V36-01`: `missingCtx=0/blocked`, `crossRead=0`, `crossUpd=0`, `crossDel=0`, `crossIns=blocked` | `2026-12-27T11:55:00Z` | Synthetic |
| RLS-03 | All 11 V30.6 repos isolated across tenants | Local PGlite | **VERIFIED** | `V306-02`: `all11ReposWritten=11`, `tenantBCrossReads=0` | `2026-12-27T11:53:52Z` | Synthetic |
| RLS-04 | V26/V27 RLS enforcement under `NOBYPASSRLS` | Local PGlite | **VERIFIED** | `V26-RLS-01` (`crossTenantRowsVisible=0`), `V27-17` (`leakedFromSecToPrim=0`) | `2026-12-27T11:56:15Z`–`24Z` | Synthetic |
| RLS-05 | Real managed PostgreSQL RLS enforcement | Managed PG | **BLOCKED** | Managed PG not connected | `2026-12-27T11:51:21Z` | N/A |

---

## 8. Actual Database Read/Write Test

- **On Managed PostgreSQL (live or staging):** **BLOCKED** — no managed PostgreSQL database is connected (`postgresActive: false` on live Render; `DATABASE_URL` unset locally).
- **On Isolated PGlite (synthetic tenant, rolled back):** **VERIFIED**
  - `V306-02` / `V306-03` (`11:53:52Z`): `11` V30.6 repositories written & read back, `postStatus=201`, `tenantBCrossReads=0`.
  - `V33-05` (`11:54:25Z`): Interrupted migration rolled back cleanly (`0` partial rows).
  - `V37-02` (`11:55:19Z`): `role=schoolsoul_app_runtime`, `migrations=8`, `rollback=ok`, `sector=ok`.

---

## 9. Data Integrity

### 9.1 Local Baseline (`data/schoolsoul_db.json`, `2026-12-27T11:51:20Z` & `11:56:27Z`) — **VERIFIED**
- **SHA-256:** `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` (byte-identical to `data/backups/schoolsoul_v41_0_baseline_backup.json` before and after every test suite).
- **Schema Version (JSON):** `2026.9.0`.
- **Counts:** `users: 115`, `roles: 22`, `students: 571`, `staff: 39`, `guardians: 155`, `studentAttendance: 1009`, `studentMarks: 300`, `reportCards: 75`, `paymentRecords: 386`, `feeReceipts: 180`, `studentFeeAccounts: 398`, `schoolInvitations: 46`, `schoolQRCodes: 5`, `communityGroups: 109`, `communityMessages: 109`, `marketListings: 306`, `marketOrders: 0`, `auditLogs: 697`, `notifications: 36`, `syncQueue: 246`, `v17Institutions: 2`, `backups: 37 files`.
- **Orphan Student Foreign Keys:** `attendanceWithoutMatchingStudent: 0`, `paymentWithoutMatchingStudent: 0`, `marksWithoutMatchingStudent: 0`.
- **Historical Data Quality Findings (read-only, untouched):**
  - Duplicate IDs: `students` (`108` extra rows sharing `std-test-rec-1` across historical `school-acceptance-*` test tenants), `paymentRecords` (`108` extra rows sharing `pay-test-001` across test tenants), `marketListings` (`294` extra rows across `3` same-tenant test keys in `school-market-tenant-A`/`B`). Remapped cleanly by V33 deterministic ID map (`V33-02`, `remapped=926`, `fkRemapped=327`).
  - From V24 reconciliation (`11:55:49Z`): `9` users with empty `password_hash` (left `NULL`), `6` users with blank/non-standard status (normalized to `ACTIVE`), `45` orphan legacy `accountRequests` (preserved in JSON, excluded from FK table).
  - **Missing `schoolId` (`703` quarantined legacy rows):** `users: 2`, `staffProfiles: 2`, `auditLogs: 663`, `notifications: 36` — exact classification (`VERIFIED_GLOBAL_OWNERSHIP: 386`, `UNRESOLVED_OWNERSHIP: 142`, `VERIFIED_HISTORICAL_RECORD: 132`, `CONFIRMED_DUPLICATE: 27`, `VERIFIED_TENANT_OWNERSHIP: 16`), **all `PENDING_REVIEW` (`0` approved, `0` rejected, `0` hard-deleted)**.
- **Protected Institutions (local):**
  - `school-acceptance-1796468424301`: `SECONDARY`, **`sectorLocked: true`** — **VERIFIED**
  - `demo-tenant-v20`: `SECONDARY`, **`sectorLocked: true`** — **VERIFIED**
  - Live Render protected-institution IDs/locks: **NOT VERIFIED** (not exposed publicly).

---

## 10. Persistent Storage and Backups

- **Live Render Storage:** `LocalPersistentStore` (`postgresActive: false`); persistent disk attachment on Render is **NOT VERIFIED** (see `deploy/V41_LIVE_DATA_PROTECTION_AND_BACKUP_PLAN.md`).
- **Hardcoded Path Risk (source):** Only `schoolsoul_db.json` honors `SCHOOLSOUL_DATA_DIR`; `sponsorship_db.json`, `uploads/market/`, `.runtime_secrets.json`, `backups/`, and `schoolsoul_pre_restore_*.bak.json` hardcode `process.cwd()/data/`. — **VERIFIED**
- **In-Memory Cloud Adapter:** `ResilientCloudStorageProvider` (`server/services/cloudStorageService.ts`) uses heap `Map` instances — **NOT** durable off-site storage. — **VERIFIED**
- **Encrypted Backup Adapter & DR Drill (`V35-03`):** **VERIFIED** locally (`AES-256-GCM` isolated DR drill `469ms`, wrong key rejected, protected intact).
- **Off-Site S3 Backup (`s3BackupAdapter.ts`):** **BLOCKED** (`BACKUP_S3_*` and `BACKUP_ENCRYPTION_KEY` unset; `V37-03`, `V39 [2]` pass unit checks for SigV4, SSRF, plaintext/traversal rejection).
- **Fresh Off-Site Backup of Live Render Data:** **BLOCKED** (requires owner execution).

---

## 11. QR Community Verification

- **Route & Data Presence:** `schoolQRCodes: 5`, `schoolInvitations: 46`, `communityGroups: 109`, `communityMessages: 109`. — **VERIFIED**
- **PostgreSQL / Route Coverage:** `qr`, `community` routes guarded by `requirePgOrAllowDevJson`; V33 rehearsal verified `groups=109, msgs=109` & FK remapping (`V33-06`). — **VERIFIED** (synthetic)
- **Live Camera Scanning & Physical-Device UX:** **NOT VERIFIED** (requires physical devices — `23` items in the `46`-item human acceptance checklist).

---

## 12. School Market Verification

- **Cache & Tenant Isolation (`verifyV29MarketCacheIsolationSuite.ts`):** **VERIFIED** — **`6/6 PASSED`** (`oneOffline=2`, `twoOffline=0`, `statsIso=2/0`, `wishIso=1/0`, `legacyHits=0`).
- **Separate Financial Ledgers (`V33-04`):** **VERIFIED** — `SCHOOL_FEES=386/250895000` vs `SCHOOL_MARKET=0`, 1-UGX tamper throws `FINANCIAL_RECONCILIATION_MISMATCH`.
- **Market PostgreSQL Lifecycle (`V306-03`, `V33-06`):** **VERIFIED** (`mktListings` persisted in PGlite, `306/306` unique after deterministic remap).
- **Live Market Media Upload Persistence on Render:** **NOT VERIFIED** (disk unverified; `uploads/market/` hardcoded outside `SCHOOLSOUL_DATA_DIR`).
- **Real Payment Checkout:** **BLOCKED** (`PAYMENTS_ENABLED=false`, sandbox only).

---

## 13. Academic Module Verification

- **Expanded Operations (`verifyV30_6ExpandedOperationsSuite.ts`):** **VERIFIED** — **`9/9 PASSED`** (`EXP-02` draft admissions, `EXP-03` attendance + parent `403`, `EXP-04` RBAC exports, `EXP-05` bulk import dry-run, `EXP-06` GPA `4.29` / `5.0` scale, `EXP-07` digital regulations, `EXP-08` portals, `EXP-09` `401` + SHA-256 unchanged).
- **Legacy V26 Academic Tests (`verifyV26AcademicFinanceSuite.ts`):** **`14/18 PASS`, `4 FAILED`** — `V26-PRIM-01` (`ple=409`), `V26-HE-01` (`undefined` after `409`), `V26-TRN-01` (`create=409, selfApp=409, deanApp=409`), `V26-TVET-01` (`status=409`). See Section 21.

---

## 14. Finance Verification

- **Financial Ledger Reconciliation & Hard-Stop (`V33-04`, `V33-06`):** **VERIFIED** (synthetic PGlite) — `SCHOOL_FEES=386` totaling `250,895,000` UGX exact, `0` partial rows on rollback, `1`-UGX mismatch throws `FINANCIAL_RECONCILIATION_MISMATCH`.
- **Fee Receipts & Accounts (local JSON):** `feeReceipts: 180`, `studentFeeAccounts: 398`, `paymentRecords: 386` (`0` orphan student refs). — **VERIFIED**
- **Real Settlement / Live Payments:** **BLOCKED / DISABLED** (`paymentsEnabled: false`, `liveSettlementEnabled: false`).

---

## 15. Three-Sector Verification

- **End-to-End 3-Sector Operations (`V35-04`):** **VERIFIED** (synthetic PGlite) — Primary, Secondary, and Higher Education executed student+staff+attendance+payment flows; SoD self-approval blocked; **`0` cross-sector leak**.
- **Protected Secondary Locks:** `school-acceptance-1796468424301` & `demo-tenant-v20` locked `SECONDARY`. — **VERIFIED** (local)
- **Legacy Sector-Guard Status Code Drift (`verifyV25` `17/18`, `verifyV27` `18/19`):**
  - `V25-PRIM-01`: **FAILED** (`mealStatus=409`).
  - `V27-07`: **FAILED** (`prim->sec=409`, `sec->he=403`, `he->prim=409` — cross-sector access **remained blocked**, returning `409` rather than expected `403`).

---

## 16. Offline and Communication Verification

- **Offline Sync Queue (local JSON):** `syncQueue: 246` (`0` duplicate IDs). — **VERIFIED**
- **Email Adapter (`V37-05`, `V39 [3]`):** **VERIFIED** (unit/adapter) — CRLF stripping, template validation, rate limits, idempotency, retry/401-stop, honest `BLOCKED_UNCONFIGURED` state. **Real external delivery: BLOCKED** (`RESEND_*`/`SMTP_*`/`SENDGRID_*` unset).
- **SMS / WhatsApp Providers:** Adapters exist; credentials **`UNSET`**, real delivery **BLOCKED**.
- **Offline Marketplace Cache Isolation (`verifyV29MarketCacheIsolationSuite.ts`):** **VERIFIED** (`6/6 PASSED`).

---

## 17. Security Audit

| Severity | Finding | Evidence | Status |
| --- | --- | --- | --- |
| **CRITICAL** | `3` critical production npm vulnerabilities (`cross-spawn`, `proxy-addr`, `vite`) — `fixAvailable: true` | `npm audit --omit=dev` (`11:54:03Z`) | **FAILED** (needs upgrade) |
| **HIGH** | `3` high production npm vulnerabilities (`body-parser`, `source-map-js`, `ws`) — `fixAvailable: true` | `npm audit --omit=dev` (`11:54:03Z`) | **FAILED** (needs upgrade) |
| **HIGH** | Live Pesapal `ipnUrl` falls back to hardcoded AI Studio dev URL (`https://ais-dev-ioqtaww2wrsgv5y3hif4v5-945644866497.europe-west2.run.app/api/billing/pesapal/ipn`) on `https://schoolsoul-os.onrender.com/` & endpoint `/api/payments/pesapal/health` is unauthenticated | Live GET probe + `pesapalService.ts:211` | **FAILED** (fix `APP_URL` + auth/remove fallback) |
| **MEDIUM** | `8` moderate production npm vulnerabilities (`glob`, `minimatch`, `protobufjs`, `qs`, `semver`, `terser`, `vite-plugin-pwa`, `workbox-build`) | `npm audit --omit=dev` | **FAILED** (needs review) |
| **MEDIUM** | `applySecurityHeaders()` sets `X-Content-Type-Options`, `X-Frame-Options`, `X-XSS-Protection`, `Referrer-Policy`, `Permissions-Policy`, but omits `Strict-Transport-Security` and `Content-Security-Policy` | `authMiddleware.ts:136-143` | **VERIFIED** (gap noted) |
| **MEDIUM** | `server/config/productionSecrets.ts` refuses prod boot without 3 distinct secrets (`V35-02`, `V39 [1]`), two-person quarantine approval (`V38-01`), and `401`/`403` RBAC (`V306-07`, `V33-07`) | Automated suites | **VERIFIED** |

---

## 18. External Integrations

| Service | Configured (Local) | Configured (Live Render) | Connection Verified | Real Delivery/Txn Verified | Failure Mode Safe? | Prod Authorized? | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Render Managed PostgreSQL 16 | NO (`UNSET`) | **NO** (`postgresActive: false`) | NO | NO | YES (`503` fail-closed) | NO | **BLOCKED** |
| Off-site S3-Compatible Backup | NO (`UNSET`) | **NOT VERIFIED** | NO | NO | YES (`BLOCKED_UNCONFIGURED`, refuses plaintext/SSRF) | NO | **BLOCKED** |
| Resend / Email | NO (`UNSET`) | **NOT VERIFIED** | NO | NO | YES (`BLOCKED_UNCONFIGURED`, CRLF/rate-limit) | NO | **BLOCKED** |
| Pesapal API 3.0 | NO (`UNSET`) | **NO** (`NOT_CONFIGURED`, `paymentsEnabled: false`) | NO | NO | **PARTIAL** (disabled safely, but `ipnUrl` falls back to dev URL) | NO | **BLOCKED** |
| MTN Mobile Money | NO (`UNSET`) | **NOT VERIFIED** | NO | NO | YES (disabled) | NO | **BLOCKED** |
| Airtel Money | NO (`UNSET`) | **NOT VERIFIED** | NO | NO | YES (disabled) | NO | **BLOCKED** |
| SMS Provider | NO (`UNSET`) | **NOT VERIFIED** | NO | NO | YES (`UNSET`) | NO | **BLOCKED** |
| WhatsApp Provider | NO (`UNSET`) | **NOT VERIFIED** | NO | NO | YES (`UNSET`) | NO | **BLOCKED** |
| Gemini AI (`GEMINI_API_KEY`) | `SET` (server-side) | **NOT VERIFIED** | NO live prompt run | NO | YES (server-only env) | N/A | **NOT VERIFIED** |

---

## 19. Performance and Reliability

- `npm run lint` (`tsc --noEmit`): **PASS** (`81,181 ms`, 0 errors).
- `npm run build` (`vite build && esbuild server.ts`): **PASS** — Vite **`30.76s`** (`dist/assets/index-DhoQZtL4.js`: **`9,400.74 kB`** / gzip **`1,612.14 kB`** — **monolithic bundle warning**), esbuild **`697ms`** (`dist/server.cjs`: `2.9mb`).
- Synthetic Load Benchmark (`V40 [4]`, `1,781ms`): `10,500` synthetic students — `ingest=19ms`, `tenantScan=2ms`, `concurrent100=0ms`, `dupsRejected=50`.
- Live Render Response Times: `0.261s`–`0.655s` across all 9 GET/unauth-POST probes (`rssMb: 164`, `heapUsedMb: 65`).
- Test Execution Timings: `V30.6` (`8/8`), `V30.6-Expanded` (`9/9`, `8.5s`), `V33` (`7/7`, `29.9s`), `V35` (`7/7`, `18.1s`), `V36` (`5/5`, `17.5s`), `V37` (`6/6`, `7.7s`), `V38` (`5/5`, `1.6s`), `V39` (`5/5`, `2.1s`), `V40` (`5/5`, `1.8s`), `V23` (`RC=0`, `2.6s`), `V24` (`18/18`, `13.2s`), `V25` (`17/18`, `11.3s`), `V26` (`14/18`, `11.0s`), `V27` (`18/19`, `10.7s`), `V29-Cache` (`6/6`, `1.8s`).
- Restart/persistence test on isolated managed staging: **BLOCKED** (staging PG not provisioned).

---

## 20. User Experience

- **Dark-and-Gold Theme Preserved (source check):** `src/pages/admin/V40StagingPilotReadinessPage.tsx` uses `#0d1424`, `amber-400/500`, `slate-900` consistent with SchoolSoul dark-and-gold design. — **VERIFIED** (code)
- **Live Browser & Physical Mobile Device UX (`23` physical-device checks in `46`-item checklist):** **`0/46` signed off (`46 NOT_TESTED`)** — **NOT VERIFIED / BLOCKED** (requires human acceptance testing on real devices).

---

## 21. Outstanding Defects

1. **[CRITICAL]** `3` critical + `3` high + `8` moderate production dependency vulnerabilities (`npm audit --omit=dev`).
2. **[HIGH]** Live Render `https://schoolsoul-os.onrender.com/` is **still on `LocalPersistentStore`** (`postgresActive: false`, `poolActive: false`).
3. **[HIGH]** Live `GET /api/payments/pesapal/health` leaks hardcoded dev fallback `ipnUrl` (`pesapalService.ts:211`) because `APP_URL` is unset on Render.
4. **[MEDIUM]** `server/config/version.ts` reports stale `29.0.0-RC1` / `postgresTables: 81` / `postgresForceRlsTables: 76` instead of actual V41.0 / `98` tables / `92` `FORCE RLS`.
5. **[MEDIUM]** Legacy synthetic suites hit HTTP `409` under newer strict sector-lock guards: `V25-PRIM-01` (`409`), `V26-PRIM-01` (`409`), `V26-HE-01` (`409`), `V26-TRN-01` (`409`), `V26-TVET-01` (`409`), `V27-07` (`409` instead of `403`).
6. **[MEDIUM]** Single monolithic frontend JS bundle (`9.4 MB` raw / `1.61 MB` gzip) needs route-level code splitting for low-bandwidth East African networks.
7. **[MEDIUM]** Missing `Strict-Transport-Security` and `Content-Security-Policy` headers in `applySecurityHeaders()`.
8. **[MEDIUM]** `data/` path fragmentation (`sponsorship_db.json`, `uploads/market/`, `.runtime_secrets.json`, `backups/`) ignores `SCHOOLSOUL_DATA_DIR`, and `ResilientCloudStorageProvider` is RAM-only.

---

## 22. Required Owner Actions

1. **Set `APP_URL=https://schoolsoul-os.onrender.com` on Render** (and remove the dev fallback URL in `pesapalService.ts` in a future fix release).
2. **Audit Render dashboard** (persistent disk attached `YES/NO`, mount path, existing DBs, env var names only) and capture a **fresh off-site encrypted backup** of live data (per `deploy/V41_LIVE_DATA_PROTECTION_AND_BACKUP_PLAN.md`).
3. **Provision isolated Render PostgreSQL 16 staging** (`schoolsoul-postgres-staging`, `schoolsoul_staging`, non-superuser `schoolsoul_app_runtime`), generate 3 distinct secrets, configure `BACKUP_S3_*` and `RESEND_*`, run `runV306Migrations()`, and execute `npx tsx scripts/verifyStagingEnv.ts` + `POST /api/v370/backup/remote-restore-drill` + `POST /api/v370/email/test`.
4. **Upgrade vulnerable npm dependencies** (`vite`, `proxy-addr`, `cross-spawn`, `body-parser`, `ws`, `source-map-js`, etc.) and resolve the `V25`/`V26`/`V27` HTTP `409` test-fixture mismatches before staging sign-off.
5. **Complete human governance & acceptance:** Review the `703` quarantined legacy rows (dual-person approval, zero auto-assign) and sign off the `46`-item acceptance checklist (`23` physical-device checks).

---

## 23. Production Readiness Decision

- **Release Classification:** **`INTERNAL TESTING READY`**
- **Rationale:** Even though `https://schoolsoul-os.onrender.com/` was upgraded to run V40/V41 code paths (`29.0.0-RC1` manifest), it is **NOT** connected to managed PostgreSQL (`LocalPersistentStore`, `postgresActive: false`), off-site S3 backup and external email are unconfigured, `14` npm vulnerabilities exist (`3` critical, `3` high), `6` legacy suite checks returned HTTP `409`, and `0/46` human acceptance checks are signed off. **No staging verification, pilot authorization, or production cutover approval is issued.**

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
