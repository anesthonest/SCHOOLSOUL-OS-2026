# SchoolSoul OS V30.3 — Offline Safety & Measured Performance Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS V30.3

---

## 1. Honest Measured Benchmarks (Isolated Synthetic 2,000-Student Tenant)

Executed inside `tests/verifyV30_3UnifiedSystemSuite.ts` (`V303-11`) against an isolated temporary copy of `data/schoolsoul_db.json` with a synthetic **2,000-student**, **120-timetable-slot** Secondary tenant and a **500-row** bulk registration batch.

| Endpoint / Operation | Workload | Measured p50 | Measured p95 | Single-Run |
|---|---|---|---|---|
| `GET /api/core/operations-summary` | 2,000 students, 120 slots (10 iterations) | **2.69 ms** | **4.14 ms** | — |
| `GET /api/core/search?q=Student199` | 2,000 students across 5 domains (10 iterations) | **3.56 ms** | **6.15 ms** | — |
| `GET /api/core/automation/timetable-conflicts` | 120 timetable slots (10 iterations) | **2.07 ms** | — | — |
| `POST /api/core/automation/bulk-students/validate` | 500-row dry-run validation | — | — | **5.57 ms** |

### Important Honesty Caveat
These numbers measure **local single-process Node.js + in-memory/JSON store performance** inside an isolated test harness. **No** 10,000-institution PostgreSQL load-test or distributed concurrency claims are made. Real multi-tenant PostgreSQL load benchmarking remains **Blocked** until `DATABASE_URL` and a hosted PostgreSQL instance are provisioned.

## 2. Offline Safety & Scoped Cache Isolation

- **Market Cache Isolation (Reused & Re-verified — `CACHE-01` to `CACHE-06`, 6/6 PASS):**
  - Cache keys are strictly scoped by `schoolId`, `sector`, and `userId` (`schoolsoul_mkt_v2:*`).
  - Tampered cross-tenant cache envelopes are rejected.
  - Logout / account switch purges carts, wishlists, v1 tenant keys, and legacy global keys.
  - Stale cached/server snapshots cannot overwrite newer cached envelopes.
  - Partial filter queries cannot overwrite the full catalog offline fallback.
  - Zero remaining global marketplace `localStorage` key usages outside purge list.
- **Dashboard Strip Offline Behavior (`UnifiedOperationsStrip.tsx`):**
  - Catches network failures gracefully and renders `"Offline or unreachable — showing saved workspace only."` without crashing or showing blank screens.
- **Headless Chromium CDP Offline Transition (`CDP-03` PASS):**
  - `Network.emulateNetworkConditions({ offline: true })` + `offline` event keeps UI stable (`navigator.onLine=false`, `textLen=1562`, `exceptions=0`).
- **Desktop & Mobile Responsiveness (`CDP-01` & `CDP-02` PASS):**
  - `1280x800`: `overflow=1280/1280`, `exceptions=0`, `badAssets=0`, `consoleErr=0`, `legacyKeys=0`.
  - `390x844`: `overflow=390/390`, `exceptions=0`.
- **Authenticated Student Market Cache Verification (`CDP-07` PASS):**
  - Coupons management tab hidden (`couponsTabHidden=true`), `scopedKeys=4`, `legacyKeys=0`, `exceptions=0`.
