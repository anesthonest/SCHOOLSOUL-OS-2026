# SCHOOLSOUL OS V28.0 — OFFLINE & SYNC REPORT

**Server Sync Engine Status:** `COMPLETE_BUT_NOT_PRODUCTION_VERIFIED`  
**Physical Multi-Device Field Test Status:** `REQUIRES_FIELD_TESTING`

## Server-Side Defects Fixed in V28 (`D-02`)
1. **ESM Runtime Crash Fix (`server/routes/sync.ts`):** Replaced 3 CommonJS `require('../services/syncService')` calls with top-level ES `import { syncEngine } from '../services/syncService'`.
2. **Cross-Tenant Isolation Fixes (`sync.ts`, `syncService.ts`):**
   - Scoped `POST /api/sync/conflicts/:id/resolve`, `POST /api/sync/conflicts/resolve-all`, `POST /api/sync/quarantined/:operationId/resolve`, `POST /api/sync/quarantined/resolve-all`, and `applyMutation` strictly to `belongsToTenant(schoolId, tenantSchoolId)`.
   - Added cross-tenant entity ID collision guard (quarantines foreign ID attacks safely).
   - Scoped `role` CREATE/UPDATE and staff-only `audit` push by tenant.
3. **Role Normalization & Safety (`syncService.ts`):** Normalized roles with `normalizeServerRoleName()` (so `'Class Teacher'`, `'Accountant'`, `'Academic Registrar'`, etc. match consistently) and explicitly blocked `publish_results`, `issue_credential`, `payment_settlement_claim`, and `mark_invoice_paid` from raw offline push.

## Automated Evidence (`tests/verifyV28ReleaseCandidateSuite.ts`)
- **`V28-08`:** ESM `POST /api/sync/operations` works, `Class Teacher` role normalized, duplicate op returns idempotent ACK.
- **`V28-09`:** Stale offline version (`v1` vs existing `v2`) is quarantined (`CONFLICT`) without overwriting newer server record.
- **`V28-10`:** Cross-tenant conflict resolve (`403`), quarantine resolve (`403`), bulk clear preserves Tenant B records, cross-tenant entity collision quarantined.

## Reproducible Physical 2–3 Device Field Test Protocol (Pending Pilot Execution)
Perform with **Device A (Android phone)**, **Device B (secondary phone/tablet)**, and **Device C (laptop browser)** on an isolated pilot test tenant:
1. **Baseline Sync:** Log in on A, B, and C with test Teacher/Admin accounts; verify online pull matches record counts.
2. **Airplane Mode Capture (A & B):** Enable airplane mode on A and B. On A, mark attendance for test class + draft a service request. On B, edit the same student record. Force-close browser/app on A, reopen, confirm queued ops survive restart.
3. **Online Conflicting Edit (C):** While A and B are offline, update the same student record on C so server `_version` increments.
4. **Reconnect A (Normal Sync):** Disable airplane mode on A; verify attendance syncs once. Replay/retry once to confirm zero duplicates (idempotent ACK).
5. **Reconnect B (Conflict Quarantine):** Disable airplane mode on B; verify stale student edit is quarantined in `/api/sync/conflicts` and C's newer record is preserved untouched.
6. **Admin Resolution (C):** Log in as Admin on C; resolve conflict explicitly (`KEEP_EXISTING` / `ACCEPT_INCOMING` / `MANUAL_MERGE`) and verify audit trail entry.
7. **Cross-Tenant Negative Test:** Confirm a second tenant Admin cannot view or resolve the pilot tenant's conflict or quarantine entries (`403`).
8. **Sign-Off:** Record timestamps, device OS/browser versions, battery/network type, screenshots, and SHA-256 check of server state before promoting past `REQUIRES_FIELD_TESTING`.
