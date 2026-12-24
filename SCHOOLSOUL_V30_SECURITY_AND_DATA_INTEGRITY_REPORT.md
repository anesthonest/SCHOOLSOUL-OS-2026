# SchoolSoul OS V30.0 — Security and Data Integrity Report

**Date:** 2026-12-24  
**Database File:** `data/schoolsoul_db.json`

## 1. Security Verification Matrix

| Control | Verification | Result |
|---|---|---|
| Tenant isolation (API & PostgreSQL RLS blueprint) | `V29-02` (76 FORCE RLS tables), `V29-06`, `V29-08`, `V29-09`, `RESTORE-08`, `V30-03` | PASS |
| Three-sector isolation (`PRIMARY`, `SECONDARY`, `HIGHER_EDUCATION`) | `V29-04`, `V29-07`, `V30-01`, `CACHE-01`, `CACHE-02` | PASS |
| Server-side authorization (RBAC) | `V29-05`, `V29-08`, `RESTORE-01`, `RESTORE-07`, `V30-01`, `V30-03`, live `401` probes | PASS |
| Parent/student data boundaries & minor safeguarding | `V29-06` (non-staff PII minimization), `RESTORE-02` (`First L.` anonymization), `CACHE-02`, `V30-03` (students blocked from internal coupon activityLog) | PASS |
| Marketplace seller & coupon permissions | `V29-09` (over-payout `400`, canteen `403`, fake `PAID_VERIFIED` `403`), `RESTORE-04` (dispute `403`), `V30-01`..`V30-03` (coupon RBAC, limits, dates, scope) | PASS |
| QR expiry, consent, revocation & replay controls | `V29-05`, `RESTORE-05`, `RESTORE-08` (draft cross-tenant `403`, real issuer) | PASS |
| Payment webhook signature fail-closed | `V29-09`, `V29-10` (0 hardcoded secrets), live `POST /api/market/orders/pesapal-ipn` → `503` | PASS |
| Audit logging | Coupon create/update/activate/deactivate/redeem, orders, community reviews/reports/groups/pins | PASS |
| Offline cache isolation & stale-overwrite guard | `CACHE-01`..`CACHE-06` (6/6 PASS; zero global keys outside purge list) | PASS |
| Session & logout cache clearing | `AuthContext.tsx` `logout()` calls `clearMarketSessionCaches({ removeLegacyGlobalKeys: true })`; verified in `CACHE-03` | PASS |
| Backup integrity & tamper detection | `V29-11` (`308` keys lossless, tampered SHA-256 rejected `422 CHECKSUM_MISMATCH`) | PASS |

## 2. Before-and-After Database Integrity Comparison

| Check | Before V30 | After V30 | Match |
|---|---|---|---|
| `data/schoolsoul_db.json` SHA-256 | `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` | `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` | EXACT |
| Top-level key count | `308` | `308` | EXACT |
| `users` | `115` | `115` | EXACT |
| `students` | `571` | `571` | EXACT |
| `payments` | `0` | `0` | EXACT |
| `marketItems` | `0` | `0` | EXACT |
| `marketDiscounts` | `0` | `0` | EXACT |
| `communityGroups` | `109` | `109` | EXACT |
| `auditLogs` | `697` | `697` | EXACT |
| `school-acceptance-1796468424301` | `SECONDARY`, `sectorLocked: true` | `SECONDARY`, `sectorLocked: true` | INTACT |
| `demo-tenant-v20` | `SECONDARY`, `sectorLocked: true` | `SECONDARY`, `sectorLocked: true` | INTACT |
