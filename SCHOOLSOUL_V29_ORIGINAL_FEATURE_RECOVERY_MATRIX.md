# SchoolSoul OS V29.0 — Original Feature Recovery Matrix

| Feature | Found In Baseline | Issue Detected in V29 Audit | Action Taken | Verification |
|---|---|---|---|---|
| QR School Identity Card | `SchoolQRInviteCard.tsx` | Generic label without sector context | Added `resolveInstitutionSector` sector label & Primary oversight hint | `compile_applet` PASS |
| QR Invitation & Join Modal | `UniversalQRScannerModal.tsx` | Missing explicit consent checkbox; misleading `PESAPAL 3.0 LOCKED` footer | Added required consent checkbox (`consentAccepted: true`) & updated badge to `SECTOR-OWNED QR COMMUNITY` | V29-05 PASS |
| QR Community Backend | `server/routes/qr.ts` | Hardcoded secret fallback, `consentAccepted !== false` default bug, missing `rotate-school-qr` RBAC, unminimized `/verify` PII, missing cross-tenant pickup check | Remediated all 5 issues + tagged sector metadata | V29-04, V29-05, V29-06 PASS |
| School Market Backend | `server/routes/market.ts` | Missing `requireAuth` on routes, header-spoofing helpers, fake `PAID_VERIFIED`, fake Pesapal fallback, unsigned IPN, missing payout balance guard, missing canteen RBAC | Remediated all 7 issues + added sector/ledger tags & Primary moderation | V29-07, V29-08, V29-09 PASS |
| School Market UI | `StudentMarketplacePage.tsx` | Misleading `"Pesapal 3.0 Verified & Bursar Integrated"` badge | Replaced with honest sector market badge, separate ledger indicator & Primary moderation notice | `compile_applet` PASS |
| Live Learning Token Signing | `liveLearningSocket.ts`, `liveLearning.ts` | Hardcoded fallback signing secret; header preference | Shared `getRoomTokenSecret()` with runtime random bytes; timing-safe check always on; prefer `req.user` | V29-10 PASS |
| Flutterwave Webhook Secret | `flutterwaveService.ts`, `billing.ts` | Hardcoded fallback secret string | Removed fallback; diagnostics report `SKIPPED` when env unset | V29-10 PASS |
| Original Dashboards & Navigation | `Sidebar.tsx`, `MobileBottomNav.tsx`, `App.tsx` | None — intact | Preserved without redesign | `compile_applet` PASS |
