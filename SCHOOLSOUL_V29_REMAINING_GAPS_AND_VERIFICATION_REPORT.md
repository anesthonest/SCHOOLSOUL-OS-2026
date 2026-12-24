# SchoolSoul OS V29.0 — Remaining Gaps and Verification Report

**Date:** 2026-12-24  
**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS **V29.0 RC1** (`29.0.0-RC1`, schema `2026.29.0`)

## 1. Source Access Honesty Notice
- The original `SCHOOLSOUL-OS-2026-main.zip` archive and external ChatGPT download links are **not accessible** inside this Google AI Studio workspace.
- Verification below compares the embedded V29 feature recovery specification and in-workspace historical records against the actual V29 source files on disk.
- We do **not** claim line-by-line inspection of the external original ZIP source code.

## 2. Priority Gaps Addressed in This Pass
1. **Priority 1 — Legacy & Global Marketplace Offline Cache Leaks (`CLOSED`):**
   - Created `src/services/marketplaceCache.ts` with versioned `schoolsoul_mkt_v2:{schoolId}:{sector}[:{userId}]:{resource}` envelopes, envelope ownership verification, stale-timestamp overwrite protection, and `clearMarketSessionCaches()`.
   - Refactored `src/services/marketplaceService.ts` to eliminate global `schoolsoul_marketplace_items` / `schoolsoul_marketplace_orders` keys and prevent in-memory mutation of `DEFAULT_MARKETPLACE_ITEMS`.
   - Fixed the remaining global `schoolsoul_marketplace_items` read in `src/services/marketplaceApi.ts` (`fetchMarketStats`), added unfiltered catalog caching with timestamps, and guarded against filtered searches clobbering the offline catalog.
   - Replaced the global `schoolsoul_market_cart` key in `src/pages/v9/StudentMarketplacePage.tsx` with a `schoolId` + `sector` + `userId` scoped cart that reloads safely on account/school/sector switching.
   - Hooked `clearMarketSessionCaches({ removeLegacyGlobalKeys: true })` into `src/context/AuthContext.tsx` `logout()`.
   - Scoped `src/pages/pilot/RealWorldActivationPage.tsx` `marketplaceService` calls and replaced hardcoded `SUCCESS_VERIFIED` with `REQUIRES_BURSAR_VERIFICATION` when payment is unverified.
2. **Priority 2 — Authenticated Browser Click-Through QA (`NOT VERIFIED`):**
   - Checked container environment: `chromium`, `google-chrome`, and `playwright` are not installed.
   - No fake or simulated browser clicks are reported. Interactive browser click-through across all 3 sectors remains to be performed with authorized test accounts in a browser environment.
3. **Priority 3 — External Service & Cutover Readiness (`NOT VERIFIED` / Intentionally Disabled):**
   - Verified runtime environment variables: `GEMINI_API_KEY=SET`; `DATABASE_URL`, `STORAGE_ENGINE`, `JWT_SECRET`, `QR_SIGNING_SECRET`, `PESAPAL_CONSUMER_KEY`, `PESAPAL_CONSUMER_SECRET`, `PESAPAL_IPN_SECRET`, `MTN_MOMO_API_KEY`, `AIRTEL_MONEY_CLIENT_ID`, `FLW_SECRET_KEY`, `FLW_WEBHOOK_SECRET`, `AT_API_KEY`, `SMTP_HOST`, `TWILIO_ACCOUNT_SID`, `WHATSAPP_TOKEN` are all `UNSET`.
   - `cutoverPermitted: false` and `liveSettlementEnabled: false` remain enforced.
   - `POST /api/market/orders/pesapal-ipn` fails closed with HTTP `503`.
   - Pre-V29 backups confirmed intact: `data/backups/schoolsoul_db_pre_v29_backup.json` and `data/backups/src_pre_v29_backup.tar.gz`.

## 3. Feature-by-Feature Status Matrix

| Sector Scope | Feature / Workflow | Source Files | Endpoints | Auth & Isolation | Automated Test | Result | Status | Remaining Limitation |
|---|---|---|---|---|---|---|---|---|
| All 3 (`PRIMARY`, `SECONDARY`, `HIGHER_EDUCATION`) | Marketplace Catalog, Search, Sort, Filter, Categories & Variants | `server/routes/market.ts`, `src/pages/v9/StudentMarketplacePage.tsx` | `GET /api/market/listings`, `/categories` | `requireAuth`, `schoolId` + `sector` scoped | `V29-07`, `V29-08`, `RESTORE-02` | PASS | `PRESENT AND WORKING` | Authenticated browser UI click-through pending |
| All 3 | Listing Create/Edit, Media Upload & Moderation | `server/routes/market.ts`, `MarketListingFormModal.tsx`, `MarketMediaGallery.tsx` | `POST/PUT/DELETE /listings`, `/upload/image`, `/upload/video`, `/moderate` | Owner/staff RBAC (`403`); Primary defaults `Pending Moderation`; magic-byte check | `V29-07`, `RESTORE-02` | PASS | `PRESENT AND WORKING` | Authenticated browser UI click-through pending |
| All 3 | Cart, Wishlist & Server-Recalculated Checkout | `MarketCartDrawer.tsx`, `MarketWishlistDrawer.tsx`, `marketplaceApi.ts`, `marketplaceCache.ts` | `POST /cart/validate`, `/orders/checkout`, `GET /wishlist`, `POST /wishlist/toggle` | `requireAuth`; client prices ignored; cart/wishlist scoped by `schoolId`+`sector`+`userId` | `RESTORE-03`, `CACHE-01`, `CACHE-03`, `CACHE-05` | PASS | `PRESENT AND WORKING` | Live browser checkout click-through pending |
| All 3 | Coupons & Discounts | `server/routes/market.ts`, `src/services/marketplaceApi.ts`, `MarketCartDrawer.tsx` | `GET/POST /discounts`, `DELETE /discounts/:id` | Staff RBAC (`403`), dup (`409`), 90% cap, `expiresAt` enforced | `RESTORE-03` | PASS | `PRESENT BUT INCOMPLETE` | Admin coupon creation/deactivation UI panel not yet embedded in `StudentMarketplacePage` |
| All 3 | Orders, Receipts, QR Pickup & Canteen Fast Stock | `server/routes/market.ts`, `server/routes/qr.ts`, `MarketOrderReceiptModal.tsx`, `MarketCanteenFastStock.tsx` | `GET /orders`, `/canteen/items`, `PUT /canteen/items/:id/stock`, `POST /api/qr/verify` | No fake `PAID_VERIFIED`; canteen RBAC (`403`); cross-tenant pickup (`403`); PII minimized | `V29-06`, `V29-09` | PASS | `PRESENT AND WORKING` | Authenticated browser click-through pending |
| All 3 | Seller Dashboard, Commissions, Payout Ledger, Reviews & Disputes | `server/routes/market.ts`, `MarketSellerHub.tsx`, `MarketDisputesModal.tsx`, `MarketProductDetailModal.tsx` | `GET /stats`, `/seller/balance`, `POST /seller/payout-request`, `/reviews`, `/disputes` | Balance check (`400`), verified-buyer `&&` check, buyer/staff dispute RBAC (`403`), `SCHOOL_MARKET` ledger | `V29-09`, `RESTORE-04` | PASS | `PRESENT AND WORKING` | Live browser click-through pending |
| All 3 | Student Safeguarding & Attribution | `server/routes/market.ts`, `src/services/marketplaceService.ts` | `POST/PUT /listings` | Minor names anonymized (`First L.`); clubs kept; `HIGHER_EDUCATION` full name | `RESTORE-02`, `CACHE-02` | PASS | `PRESENT AND WORKING` | None identified in automated tests |
| All 3 | Offline Market Cache (`marketplaceApi` + `marketplaceService` + Cart + Logout) | `src/services/marketplaceCache.ts`, `marketplaceApi.ts`, `marketplaceService.ts`, `StudentMarketplacePage.tsx`, `AuthContext.tsx`, `RealWorldActivationPage.tsx` | Client `localStorage` v2 envelopes | `schoolId` + `sector` (+ `userId` for cart/wishlist); stale overwrite blocked; logout purge | `CACHE-01`..`CACHE-06` | PASS (6/6) | `PRESENT AND WORKING` | None in automated suite; browser multi-tab test pending |
| All 3 | Dual QR: School Identity QR vs 15-min Revocable Join Invitation QR | `server/routes/qr.ts`, `SchoolQRCodeModal.tsx`, `SchoolQRInviteCard.tsx` | `GET /school-identity`, `POST /rotate-school-qr`, `/generate-invitation`, `/submit-join-request` | Rotate RBAC (`401`/`403`), consent `400`, dup `409`, rate limit `429`, super-role block `403` | `V29-04`, `V29-05`, `RESTORE-05` | PASS | `PRESENT AND WORKING` | Browser camera scanning not tested here |
| All 3 | Universal QR Scanner & Credential Verification (Workflow D) | `UniversalQRScannerModal.tsx`, `server/routes/qr.ts` | `POST /api/qr/verify` | Cross-tenant draft blocked (`403`); real issuing institution & sector returned | `V29-06`, `RESTORE-08` | PASS | `PRESENT BUT INCOMPLETE` | Camera/upload live browser QA pending |
| All 3 | Digital Community Hub, Groups, Pins, Announcements, Media & Offline Sync | `server/routes/community.ts`, `src/pages/DigitalCommunityPage.tsx` | `/api/community/*` | `requireAuth`; staff RBAC (`403`) on review/reports/groups/pin/announcements; `schoolId` lock; sync `senderId` bound; SVG blocked (`400`) | `V29-04`, `RESTORE-01`, `RESTORE-07` | PASS | `PRESENT AND WORKING` | Authenticated browser click-through pending |
| All 3 | Live Payment, SMS, Email & WhatsApp Gateways | `server/routes/market.ts`, `server/services/flutterwaveService.ts` | `POST /api/market/orders/pesapal-ipn`, `/pesapal-init` | Fail-closed (`503`/`401`); zero hardcoded secret fallbacks | `V29-09`, `V29-10`, live `503` probe | PASS (fail-closed) | `NOT VERIFIED` | External provider keys unset; `liveSettlementEnabled: false` |
| External | PostgreSQL Production Cutover | `server/db/*`, `server/config/version.ts` | `/api/health`, `/api/v29/*` | Fail-closed `503` if PG required & unavailable | `V29-01`, `V29-02`, `V29-13` | PASS (isolated PGlite) | `NOT VERIFIED` | `DATABASE_URL` & `STORAGE_ENGINE` unset; `cutoverPermitted: false` |
| External | Direct Line-by-Line Diff vs Original ZIP / ChatGPT Docs | N/A | N/A | N/A | Not run | N/A | `NOT VERIFIED` | Source ZIP & ChatGPT links inaccessible from workspace |

## 4. Separation of Verification Evidence

### A. Automated Tests (Executed 2026-12-24)
- `tests/verifyV29MarketCacheIsolationSuite.ts`: **6/6 PASS**
- `tests/verifyV29OriginalRestorationSuite.ts`: **8/8 PASS**
- `tests/verifyV29UnifiedCompletionSuite.ts`: **14/14 PASS**
- `compile_applet` (Vite + esbuild production build): **PASS**
- `lint_applet` (`tsc --noEmit`): **PASS**
- Live `http://127.0.0.1:3000` endpoint checks: `GET /api/health` (`200`, `29.0.0-RC1`, `2026.29.0`, `cutoverPermitted: false`), `GET /api/ready` (`200`), protected endpoints (`401`), `POST /api/market/orders/pesapal-ipn` (`503`).

### B. Authenticated Browser Click-Through Tests
- **NOT VERIFIED** — no headless browser binary (`chromium`, `google-chrome`, `playwright`) is installed in this workspace container.

### C. External Provider End-to-End Tests
- **NOT VERIFIED** — external payment, SMS, WhatsApp, email, and managed PostgreSQL credentials are unset.

## 5. Database & Protected Institution Verification
- **Pre-Check `data/schoolsoul_db.json`:** SHA-256 `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` (`308` keys)
- **Post-Check `data/schoolsoul_db.json`:** SHA-256 `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` (`308` keys) — **BYTE-IDENTICAL**
- **Protected Institutions (`v17Institutions`):**
  - `school-acceptance-1796468424301`: `SECONDARY`, `sectorLocked: true` (intact)
  - `demo-tenant-v20`: `SECONDARY`, `sectorLocked: true` (intact)
