# SchoolSoul OS V29.0 — Original-to-V29 Source Mapping

> **Important:** `SCHOOLSOUL-OS-2026-main.zip` is held externally and was **not** supplied to this workspace. Mapping below compares the listed original module paths directly against their live V29 workspace counterparts and historical matrices/reports on disk.

| Original Module Path | Present in V29? | V29 Status & Key Differences | Changes Applied in This Continuation |
|---|---|---|---|
| `server/routes/market.ts` | Yes (2,964→3,070+ lines) | All core Market APIs present; V29 previously hardened auth, webhooks, payouts & sector tagging | Added `anonymizeStudentCreator`, `variants` persistence, moderation bypass block, `expiresAt` check, verified-buyer `&&` fix, dispute ownership `403`, and `GET`/`POST`/`DELETE /discounts` |
| `server/routes/qr.ts` | Yes (1,277 lines) | Dual QR (`SCHOOL_IDENTITY` + 15-min revocable `SCHOOL_INVITATION`), HMAC runtime secret, consent, RBAC, PII minimization | Already hardened in V29; verified via `RESTORE-05` & `V29-04..06` |
| `server/routes/community.ts` | Yes (2,464→2,531 lines) | Previously **unauthenticated** & trusted spoofable headers/body roles | Added `communityRouter.use(requireAuth)`, authoritative `req.user` helpers, sector helper, staff RBAC on `requests/:id/review` & `reports/:id/action`, real decoded media size, SVG/HTML block, replaced `reviewerRole` with `authRole` in audit logs |
| `src/pages/v9/StudentMarketplacePage.tsx` | Yes (106 KB) | Preserved original layout with V29 honest sector/ledger badge & Primary moderation notice | Preserved untouched |
| `src/pages/DigitalCommunityPage.tsx` | Yes (102 KB) | Uses `digitalCommunityApi.ts` which already sends Bearer token via `getAuthHeaders` | Preserved untouched |
| `src/components/marketplace/` | Yes (11 files) | Includes `MarketBannerCarousel`, `MarketCanteenFastStock`, `MarketCartDrawer`, `MarketDisputesModal`, `MarketHelpRulesModal`, `MarketListingFormModal`, `MarketMediaGallery`, `MarketOrderReceiptModal`, `MarketProductDetailModal`, `MarketSellerHub`, `MarketWishlistDrawer` | Preserved untouched |
| `src/components/common/UniversalQRScannerModal.tsx` | Yes (76 KB) | Camera/upload/manual scanner + join request form with required consent checkbox & sector badge | Preserved (enhanced earlier in V29) |
| `src/components/common/SchoolQRCodeModal.tsx` | Yes (12 KB) | Official Identity QR view, download PNG, print badge, rotate signature | Added sector community label & explicit Identity-vs-Invitation notice |
| `src/components/dashboard/SchoolQRInviteCard.tsx` | Yes (16 KB) | Dual-tab dashboard card with live countdown, regenerate, copy link & pending requests badge | Preserved (sector-labeled earlier in V29) |
| `src/services/marketplaceApi.ts` | Yes (39 KB) | Sends Bearer token via `getBaseAuthHeaders` | Preserved untouched |
| `src/services/marketplaceService.ts` | Yes (8 KB) | Market client helper | Preserved untouched |
| `src/services/qrApi.ts` | Yes (7.6 KB) | Includes `consentAccepted?: boolean` in `QRJoinPayload` | Preserved |
| `src/services/digitalCommunityApi.ts` | Yes (41 KB) | Already sends `Authorization: Bearer <token>` via `getAuthHeaders(extra)` | Compatible with `communityRouter.use(requireAuth)` |
| Original Test Suites (`server/tests/test*.ts`) | Yes (13 suites) | Media, PWA Market, Universal QR, Subjects & QR Invitation suites exist on disk | Retained intact; added `tests/verifyV29OriginalRestorationSuite.ts` (`6/6 PASS`) |
| Historical Matrices (`SCHOOL_MARKET_*.md`, `FINAL_SUBJECTS_AND_QR_INVITATION_AUDIT_REPORT.md`) | Yes | Used as baseline reference to detect missing discount CRUD, review bug, dispute ownership, and community auth gap | Documented honestly; obsolete `"Pesapal 3.0 Exclusive"` claims intentionally NOT restored |
