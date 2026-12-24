# SchoolSoul OS V30.4 — Offline Reliability & Multi-Scale Performance Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS V30.4  
**Test Environment:** Single-process Node.js v22.24.0, isolated temporary copy of `data/schoolsoul_db.json` (JSON/in-memory store). **No** hosted PostgreSQL or distributed concurrency claims are made.

---

## 1. Offline-First & Idempotent Sync Reliability

- **New in V30.4 — `processIdempotentOfflineBatch` (`server/services/v304OperationsHub.ts`, `V304-06` PASS):**
  - Accepts valid tenant-matched operations (`ACCEPTED`, `serverConfirmed: true`).
  - Deduplicates repeated `idempotencyKey` retries (`DUPLICATE_SKIPPED`).
  - Detects optimistic version mismatches when `clientVersion < serverVersion` (`CONFLICT`, `serverConfirmed: false`).
  - Rejects cross-tenant payloads (`REJECTED_TENANT_MISMATCH`, `serverConfirmed: false`).
- **Market Scoped Offline Cache (`CACHE-01..06`, 6/6 PASS):** Tenant/sector/user-scoped keys, tamper rejection, stale-overwrite prevention, partial-filter catalog protection, and logout purge.
- **Browser Offline Transition (`CDP-03` PASS):** Offline network emulation preserves UI cleanly (`navigator.onLine=false`, `textLen=1562`, `exceptions=0`).

## 2. Measured Multi-Scale Benchmarks (`V304-09` PASS — Synthetic Tenants)

Each scale runs in an isolated temporary tenant inside `tests/verifyV30_4ProductionSuite.ts` (6 iterations per read endpoint + 500-row bulk dry-run):

| Synthetic Students | Operations Summary p50 / p95 | Unified Search p50 / p95 | Timetable Conflicts p50 | Bulk Validate (500 rows) | Error Rate |
|---|---|---|---|---|---|
| **100** | 3.62 ms / 65.75 ms* | 3.32 ms / 39.64 ms* | 2.56 ms | 25.22 ms | 0% |
| **500** | 3.24 ms / 7.32 ms | 2.64 ms / 3.21 ms | 2.10 ms | 6.34 ms | 0% |
| **2,000** | 2.88 ms / 4.09 ms | 2.97 ms / 3.53 ms | 1.92 ms | 46.03 ms | 0% |
| **5,000** | 3.11 ms / 4.82 ms | 4.16 ms / 6.54 ms | 2.52 ms | 7.75 ms | 0% |
| **10,000** | 4.05 ms / 6.76 ms | 6.75 ms / 37.08 ms | 2.63 ms | 8.45 ms | 0% |

*\*First-tier warmup includes initial Express/JSON cache load.*

### Honesty & Capacity Note
These measurements establish a **local single-process JSON-store baseline** only. They do **NOT** certify 10,000-student concurrent multi-device production capacity. Real multi-instance PostgreSQL load testing (connection pooling, concurrent writes, RLS overhead, disk I/O) remains **BLOCKED** until hosted PostgreSQL is provisioned.
