# SchoolSoul OS V30.6 — Regression, Browser & Performance Report

**Product:** SchoolSoul OS V30.6  
**Developer:** VINEXSAH TECHNOLOGIES  
**Audit Date:** 2026-12-25  
**Overall Automated Result:** **96/96 PASSED, 0 FAILED**

---

## 1. Full Suite-by-Suite Regression Results

| Suite | Checks | Status | Highlights |
|---|---|---|---|
| `verifyV30_6CutoverAndMigrationSuite.ts` | **8/8** | **PASS** | 98/92 schema, 8 checksums, drift detection, 11 repos RLS, 9 HTTP routes PG-backed, fail-closed `503`, reconciliation, 8-state gate, `/api/v306` RBAC |
| `verifyV30_5MigrationSuite.ts` | **7/7** | **PASS** | 5-state PG classifier, `86/81` additive check, SigV4 S3 adapter, SSRF & plaintext rejection, `/api/v305` 19 gates |
| `verifyV30_4ProductionSuite.ts` | **10/10** | **PASS** | Secrets guard, lossless 308-key recovery, webhook HMAC/idempotency, 100–10K benchmarks |
| `verifyV30_3UnifiedSystemSuite.ts` | **12/12** | **PASS** | Unified Core Engine, honest comms, AI decision block (`403`), 2K benchmark |
| `verifyV30_2ControlledPilotGateSuite.ts` | **9/9** | **PASS** | Isolated DR restore drill, retention policy, fail-closed IPN (`503`) |
| `verifyV30_1FullSystemOperationalSuite.ts` | **10/10** | **PASS** | Three-sector locks, spoofed-header rejection (`403`) |
| `verifyV30CouponAndReadinessSuite.ts` | **4/4** | **PASS** | Coupon rules, checkout scoping, RBAC |
| `verifyV29MarketCacheIsolationSuite.ts` | **6/6** | **PASS** | School-scoped `v2` cache, logout purge, zero legacy keys |
| `verifyV29OriginalRestorationSuite.ts` | **8/8** | **PASS** | Community RBAC, QR draft rejection, real issuing institution |
| `verifyV29UnifiedCompletionSuite.ts` | **14/14** | **PASS** | End-to-end completion & fail-closed `503` |
| `verifyV30_1BrowserCDPQASuite.ts` (Headless Chromium) | **8/8** | **PASS** | Desktop `1280x800`, Mobile `390x844`, Offline mode, Staff/Student views, Unified Strip, Market Coupons, zero JS errors |
| **Grand Total** | **96/96** | **PASS** | **0 FAILED** |

---

## 2. Build, Lint & Live Port-3000 Probes

- **`compile_applet`:** PASS
- **`lint_applet` (`tsc --noEmit`):** PASS (0 errors — fixed 10 `executeWithQueryTimeout<{ count: number }>` generic annotations in `v306Repositories.ts`)
- **Live Port-3000 Probes (after `restart_dev_server`):**
  - `GET /api/health` → `200`
  - `GET /api/ready` → `200`
  - `GET /api/v305/readiness` → `401`
  - `GET /api/v306/migrations/registry` → `401`
  - `GET /api/v306/routes/inventory` → `401`
  - `GET /api/v306/cutover/status` → `401`
  - `POST /api/v306/cutover/approve` → `401`
  - `POST /api/market/orders/pesapal-ipn` → `503`

---

## 3. Measured Benchmarks (Local JSON Store — Isolated Synthetic Tenants)

Captured during V30.6 regression run (`V303-11` & `V304-09`):

| Synthetic Scale | Summary p50 / p95 | Search p50 / p95 | Timetable p50 | Bulk 500 Ops |
|---|---|---|---|---|
| **2,000** (`V303-11`) | `3.76ms` / `13.87ms` | `4.21ms` / `5.38ms` | `2.91ms` | `7.42ms` |
| **5,000** (`V304-09`) | `4.75ms` / `8.33ms` | `7.33ms` / `38.01ms` | `3.76ms` | `7.75ms` |
| **10,000** (`V304-09`) | `4.48ms` / `46.97ms` | `6.74ms` / `39.36ms` | `3.53ms` | `11.31ms` |

> **Scope Caveat:** Benchmarks reflect single-node **local JSON-store** synthetic loads — **not** concurrent multi-school HTTP traffic on managed PostgreSQL. Real PostgreSQL load testing remains **BLOCKED** until `DATABASE_URL` is provisioned.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
