# SchoolSoul OS V30.1 — Offline & Multi-User Test Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS (`29.0.0-RC1` / Schema `2026.29.0`)  
**Date:** 2026-12-24

---

## 1. Summary

SchoolSoul OS V30.1 verified offline marketplace cache isolation, stale-timestamp overwrite protection, logout/account-switch purging, offline sync idempotency/deduplication, cross-tenant offline push rejection, privileged offline action blocking, and real headless Chromium offline network transition.

| Test | Scope | Role | Expected | Actual | Status |
| --- | --- | --- | --- | --- | --- |
| `E2E-05` Cross-tenant sync push | API (`POST /api/sync/push`) | DOS (`v301-sec`) targeting `v301-prim` | Reject batch `403`, `rejectedCrossTenant >= 1` | `cross=403/rej=1` | PASS |
| `E2E-05` Teacher privileged offline claim | API (`POST /api/sync/push`) | Teacher | Block `payment_settlement_claim` & `user` (`403`) | `tchPay=403, tchUsr=403` | PASS |
| `E2E-05` Student unauthorized offline push | API (`POST /api/sync/push`) | Student | Block `student` create (`403`) | `stu=403` | PASS |
| `E2E-05` Attendance replay deduplication | API (`POST /api/sync/push`) | Teacher | First push processed `1`, replay skipped `1` | `dup1=1, dup2skip=1` | PASS |
| `CACHE-01` Scoped cache keys & tamper rejection | Client (`marketplaceCache.ts`) | Multi-tenant | Keys scoped by `schoolId`, `sector`, `userId`; tampered envelopes rejected | `keysDistinct=true, tamperedRejected=true` | PASS |
| `CACHE-03` Logout & account-switch purge | Client (`AuthContext.tsx`) | Multi-user | Removes carts, wishlists, v1/v2 & legacy global keys | `removed=9, legacyPurged=true, cartsCleared=true` | PASS |
| `CACHE-04` Stale overwrite guard | Client (`marketplaceCache.ts`) | Multi-device | Older timestamp cannot overwrite newer envelope | `newer=true, stale=false, freshest=true` | PASS |
| `CACHE-05` Offline API fallback isolation | Client (`marketplaceApi.ts`) | Multi-tenant | Ignores legacy keys; tenant 1 sees `2`, tenant 2 sees `0`; stats/wishlist isolated | `oneOffline=2, twoOffline=0, statsIso=2/0, wishIso=1/0, partialSearchBlocked=true` | PASS |
| `CACHE-06` Static scan for legacy global keys | Source | Static | 0 legacy global reads/writes outside purge list | `checked=3, legacyHits=0` | PASS |
| `CDP-03` Browser offline transition | Headless Chromium (live port 3000) | Unauth | App stays mounted without crash on `offline` event | `navigator.onLine=false, textLen=1562, exceptions=0` | PASS |
| `CDP-07` Browser scoped cache keys | Headless Chromium (`dist/` + API) | Student | Uses `schoolsoul_mkt_v2:*` keys only, 0 legacy keys | `scopedKeys=4, legacyKeys=0` | PASS |

## 2. Multi-User & Multi-Device Observations

1. **Duplicate Prevention Works:** Offline attendance push replays are cleanly deduplicated by `id`/`idempotencyKey` (`skippedDuplicates: 1`).
2. **Sensitive Actions Blocked Offline:** `publish_results`, `issue_credential`, `payment_settlement_claim`, `mark_invoice_paid`, and `forceMarkedPaid: true` are rejected server-side with `403`.
3. **Least-Privilege Note (Non-Blocking, Flagged for Review):** In `server/routes/sync.ts`, `ACADEMIC_SYNC_ROLES` includes `teacher` and permits `entity: 'student'` CREATE/UPDATE offline sync pushes. This is documented as a medium hardening recommendation in `SCHOOLSOUL_V30_1_SECURITY_AUDIT.md`.
4. **Cross-Device Server Sync Test Gap:** Multi-device concurrent conflict resolution against a real networked **PostgreSQL** instance remains **`BLOCKED`** because `DATABASE_URL` is not configured.
