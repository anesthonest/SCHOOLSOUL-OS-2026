# SchoolSoul OS V29.0 — Original Source-Code Restoration Report

**Date:** 2026-12-23  
**Product:** SchoolSoul OS (`29.0.0-RC1`, schema `2026.29.0`)  
**Developer:** VINEXSAH TECHNOLOGIES

## 1. Honest Source-of-Truth Statement
- **`SCHOOLSOUL-OS-2026-main.zip` is NOT present in this Google AI Studio workspace** (confirmed via full workspace search), and **the two supplied `https://chatgpt.com/` reference download links cannot be accessed from Google AI Studio**. We do **not** claim to have opened or inspected those external documents or the ZIP archive.
- **In-workspace baseline modules & historical references inspected directly:**
  - Live V29 modules corresponding to the original archive: `server/routes/market.ts`, `server/routes/qr.ts`, `server/routes/community.ts`, `src/pages/v9/StudentMarketplacePage.tsx`, `src/pages/DigitalCommunityPage.tsx`, `src/components/marketplace/` (all 11 components), `src/components/common/UniversalQRScannerModal.tsx`, `src/components/common/SchoolQRCodeModal.tsx`, `src/components/dashboard/SchoolQRInviteCard.tsx`, `src/services/marketplaceApi.ts`, `src/services/marketplaceService.ts`, `src/services/qrApi.ts`, `src/services/digitalCommunityApi.ts`.
  - Historical specifications & audits on disk: `SCHOOL_MARKET_COMPLETE_FEATURE_MATRIX.md`, `SCHOOL_MARKET_GAP_CLOSURE_REPORT.md`, `FINAL_SUBJECTS_AND_QR_INVITATION_AUDIT_REPORT.md`, plus historical source snapshots `data/backups/src_pre_v19_3_backup.tar.gz` through `src_pre_v29_backup.tar.gz`.
  - Original test suites on disk: `server/tests/testMarketMediaSuite.ts`, `server/tests/testPWAMarketReadinessSuite.ts`, `server/tests/testUniversalQRSuite.ts`, `server/tests/testSubjectsAndQRInvitationSuite.ts`.
- **When the owner supplies extracted files from `SCHOOLSOUL-OS-2026-main.zip` or pastes the two reference documents**, we can perform a direct line-by-line diff against those exact files for any further historical detail.

## 2. Gaps Found & Selectively Restored Inside V29 (Zero Rebuild / Zero DB Replacement)
1. **Digital Community Router Auth, RBAC, Sector Tagging & Media Safeguarding (`server/routes/community.ts`):**
   - Previously **no routes** on `/api/community/*` enforced `requireAuth`, and lookups trusted spoofable `x-school-id`, `query.schoolId`, `x-user-id`, and body `reviewerRole` / `moderatorId`.
   - Restored full `requireAuth` protection across the router, authoritative `req.user` tenant/user/role resolution, sector ownership tagging (`PRIMARY`, `SECONDARY`, `HIGHER_EDUCATION`), staff RBAC on `POST /requests/:id/review` and `POST /reports/:id/action` (`403` for students/parents), decoded base64 size verification (25 MB limit), and SVG/HTML/script upload blocking (`400`).
2. **School Market Discount / Coupon Code Engine (`server/routes/market.ts`):**
   - `marketDiscounts` was read at cart validation & checkout, but had no CRUD routes.
   - Restored tenant- and sector-scoped `GET /discounts`, `POST /discounts`, and `DELETE /discounts/:id` (`403` for non-staff, `409` duplicate active code, `90%` percentage cap) and enforced `expiresAt` validation in `/cart/validate` and `/orders/checkout`.
3. **Minor Student Attribution Safeguarding (`server/routes/market.ts`):**
   - Added `anonymizeStudentCreator(rawName, sector)` so `PRIMARY` and `SECONDARY` personal creator names render as First Name + Initial (e.g. `Grace Namukasa` → `Grace N.`) while preserving club/department names and full attribution for `HIGHER_EDUCATION`.
4. **Product Variants & Moderation Bypass Prevention (`server/routes/market.ts`):**
   - Preserved `variants` array on `POST /listings` and `PUT /listings/:id`.
   - Blocked non-staff sellers from bypassing `PRIMARY` moderation (`Pending Moderation` / `isPublished: false`) via `PUT /listings/:id`.
5. **Verified-Buyer Review Accuracy (`server/routes/market.ts`):**
   - Fixed `POST /reviews` bug where `||` allowed any user to appear `verifiedPurchase: true` if someone else bought the item; now strictly requires `o.buyerId === userId && (o.itemId === itemId || o.items.some(...))`.
6. **Dispute Ownership Check (`server/routes/market.ts`):**
   - Restricted `POST /disputes` to the actual order buyer or authorized school staff (`403` otherwise), resolved `sellerId`/`sellerName` from the real listing, and tagged disputes with `tenantId`, `sector`, and `ledgerScope: 'SCHOOL_MARKET'`.
7. **Dual QR Distinction Clarity (`src/components/common/SchoolQRCodeModal.tsx`):**
   - Displayed the sector community label and added an explicit notice distinguishing verify-only **School Identity QR** from the 15-minute revocable **Join Invitation QR**.
8. **Community Group/Pin/Announcement RBAC, Mass-Assignment Lock & Offline Sync Identity (`server/routes/community.ts`):**
   - Enforced `isCommunityStaffRole(authRole)` (`403`) on `POST /groups`, `PUT /groups/:id`, `POST /messages/:id/pin`, and `POST /announcements`.
   - Replaced `...req.body` spread on `PUT /groups/:id` with an explicit allowlist and locked `schoolId: current.schoolId`.
   - Forced `senderId`, `senderName`, `senderRole`, and `sector` from authenticated session on `POST /sync` (instead of trusting client `pendingMessages`).
9. **QR Credential Verification Tenant & Issuer Accuracy (`server/routes/qr.ts`, Workflow D `CREDENTIAL_AUTHENTICATION`):**
   - Blocked cross-tenant verification of unpublished/draft `v16Credentials` and `digitalCertificates` (`403 crossSchoolBreach`).
   - Returned the real issuing institution's `institutionName` and `sector` instead of mislabeling another school's credential with the scanner's active school name.
10. **Tenant-Scoped Market Offline Cache & Discount Client Helpers (`src/services/marketplaceApi.ts`):**
    - Scoped offline `localStorage` keys and added `fetchMarketDiscounts`, `createMarketDiscount`, and `deactivateMarketDiscount` API helpers for `/api/market/discounts`.
11. **Priority 1 Closure — Legacy Cache, Cart Scoping, Stale Protection & Logout Cleanup (`src/services/marketplaceCache.ts`, `src/services/marketplaceService.ts`, `src/services/marketplaceApi.ts`, `src/pages/v9/StudentMarketplacePage.tsx`, `src/context/AuthContext.tsx`, `src/pages/pilot/RealWorldActivationPage.tsx`):**
    - Introduced versioned `schoolsoul_mkt_v2:{schoolId}:{sector}[:{userId}]:{resource}` envelopes verifying `schoolId`, `sector`, and `userId` on every read and rejecting stale timestamps from overwriting newer server snapshots.
    - Eliminated remaining global keys in `marketplaceService.ts` (`schoolsoul_marketplace_items`, `schoolsoul_marketplace_orders`), `marketplaceApi.ts` (`fetchMarketStats`), and `StudentMarketplacePage.tsx` (`schoolsoul_market_cart`).
    - Prevented in-memory mutation of `DEFAULT_MARKETPLACE_ITEMS` across schools and ensured cart reloads cleanly on account/school/sector switching.
    - Updated `AuthContext.tsx` `logout()` to call `clearMarketSessionCaches({ removeLegacyGlobalKeys: true })`.
    - Updated `RealWorldActivationPage.tsx` to pass school/sector scope into `marketplaceService` and reflect real `paymentStatus` (`REQUIRES_BURSAR_VERIFICATION` when unverified) instead of hardcoding `SUCCESS_VERIFIED`.

## 3. Data & Security Preservation
- No database snapshot from any archive was imported.
- No hardcoded secrets or obsolete payment bypasses were reintroduced.
- Protected institutions (`school-acceptance-1796468424301`, `demo-tenant-v20`) and live `data/schoolsoul_db.json` remain untouched (`0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`).
- `cutoverPermitted: false` and `liveSettlementEnabled: false` remain enforced.

## 4. Verification Summary
- `tests/verifyV29MarketCacheIsolationSuite.ts`: **6/6 PASS** (`CACHE-01` through `CACHE-06`)
- `tests/verifyV29OriginalRestorationSuite.ts`: **8/8 PASS** (`RESTORE-01` through `RESTORE-08`)
- `tests/verifyV29UnifiedCompletionSuite.ts`: **14/14 PASS** (`V29-01` through `V29-14`)
- `compile_applet` (production build) and `lint_applet` (`tsc --noEmit`): **PASS**
- Live port-3000 HTTP checks: `GET /api/health` (`200`, `29.0.0-RC1`, `2026.29.0`, `cutoverPermitted: false`), `GET /api/ready` (`200`), protected endpoints (`401` unauth), `POST /api/market/orders/pesapal-ipn` (`503` fail-closed).
- Live `data/schoolsoul_db.json`: SHA-256 `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` (`308` keys), protected institutions intact in `v17Institutions` (`school-acceptance-1796468424301` and `demo-tenant-v20`, both `SECONDARY`, `sectorLocked: true`).
- Pre-V29 backups verified present: `data/backups/schoolsoul_db_pre_v29_backup.json`, `data/backups/src_pre_v29_backup.tar.gz`.
- **Remaining Limitations / Not Verified:**
  - External `https://chatgpt.com/` reference links and `SCHOOLSOUL-OS-2026-main.zip` are inaccessible here (`NOT VERIFIED` — no line-by-line original source diff claimed).
  - Live payment/SMS/email/WhatsApp providers require external credentials (`NOT VERIFIED`; `liveSettlementEnabled: false`).
  - Authenticated live browser click-through QA could not run automatically because Chromium/Playwright is not installed in this container (`NOT VERIFIED`).
  - Staff coupon management UI panel is not yet embedded in `StudentMarketplacePage` (`PRESENT BUT INCOMPLETE`; backend CRUD + client helpers + cart validation exist).
  - Production PostgreSQL cutover remains disabled (`cutoverPermitted: false`; `DATABASE_URL`/`STORAGE_ENGINE`/`JWT_SECRET` unset).
