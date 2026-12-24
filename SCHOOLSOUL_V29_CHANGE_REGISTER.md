# SchoolSoul OS V29.0 — Change Register

| File | Type | Summary |
|---|---|---|
| `server/routes/qr.ts` | Modified | Runtime random QR secret, sector ownership configs, `rotate-school-qr` RBAC, strict `consentAccepted === true`, allowedRoles + super-role block, duplicate `409`, cross-tenant `MARKET_PICKUP` `403`, PII minimization |
| `server/routes/market.ts` | Modified | `requireAuth` across operational routes (incl. `/listings`, `/wishlist`, `/reviews/:itemId`, `/banners`), authoritative `req.user` helpers, path-traversal guard, fail-closed webhook IPN, no fake `PAID_VERIFIED` / Pesapal fallback, sector/ledger tags, Primary moderation, payout balance check, canteen stock RBAC |
| `server/services/flutterwaveService.ts` | Modified | Removed hardcoded webhook secret fallback |
| `server/routes/billing.ts` | Modified | Removed hardcoded webhook secret fallback in diagnostic checks |
| `server/services/liveLearningSocket.ts` | Modified | Exported shared `getRoomTokenSecret()` with runtime random bytes; always-on timing-safe HMAC verification |
| `server/routes/liveLearning.ts` | Modified | Imported shared `getRoomTokenSecret()`; preferred `req.user` over headers |
| `server/db/v29ReleaseMigration.ts` | Created | Strictly additive, idempotent, reversible `2026.29.0` marker migration |
| `server/db/migrations.ts` | Modified | Wired `runV29AdditiveMigrations` into `runServerMigrations` |
| `server/db/store.ts` | Modified | Added `v29SchemaVersion` and `v29MigrationHistory` |
| `server/config/version.ts` | Modified | Added `SCHOOLSOUL_V29_MANIFEST` (`29.0.0-RC1`, `2026.29.0`) keeping backward aliases |
| `server/routes/v29Readiness.ts` | Created | Auth/role-gated `/api/v29/{manifest,readiness,sector-architecture,backup/isolated-verify,postgres-migration-matrix}` |
| `server.ts` | Modified | Mounted `/api/v29` |
| `src/pages/v9/StudentMarketplacePage.tsx` | Modified | Honest sector-owned market badge, separate ledger label, Primary moderation notice |
| `src/components/dashboard/SchoolQRInviteCard.tsx` | Modified | Sector-specific QR Community label and Primary oversight hint |
| `src/services/qrApi.ts` | Modified | Added optional `consentAccepted` to `QRJoinPayload` |
| `src/components/common/UniversalQRScannerModal.tsx` | Modified | Required consent checkbox wired to `consentAccepted`; replaced inaccurate footer badge |
| `tests/verifyV29UnifiedCompletionSuite.ts` | Created | 14-check isolated V29 verification suite |
