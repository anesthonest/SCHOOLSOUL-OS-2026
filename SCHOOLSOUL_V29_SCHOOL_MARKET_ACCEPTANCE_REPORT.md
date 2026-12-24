# SchoolSoul OS V29.0 — School Market Acceptance Report

**Status:** `COMPLETE_AND_VERIFIED` (Internal Market & Ledger Isolation; Live Digital Settlement `EXTERNAL_DEPENDENCY`)  
**Files:** `server/routes/market.ts`, `src/pages/v9/StudentMarketplacePage.tsx`

## Remediations Completed in V29.0
1. **Authentication Across Operational Routes:** Enforced `requireAuth` across `/listings`, `/orders`, `/wishlist`, `/wishlist/toggle`, `/reviews/:itemId`, `/banners`, `/seller/*`, `/canteen/*`, and `/categories` (`V29-08`: all probed read routes return `401` unauthenticated).
2. **Authoritative Tenant & Role Resolution:** Replaced spoofable `x-school-id` / `x-user-role` / query precedence with `req.user` (`V29-08`: spoofed headers ignored).
3. **Sector Ownership & Separate Ledger:** New listings and orders carry `tenantId`, `sector`, `marketLabel`, `ledgerScope: 'SCHOOL_MARKET'`, and `guardianOversightRequired`. `PRIMARY` student listings default to `Pending Moderation` (`isPublished: false`) (`V29-07`).
4. **Honest Payment Lifecycle:**
   - Digital orders start at `PENDING_VERIFICATION`; cash orders start at `PENDING_BURSAR_VERIFICATION` (`V29-09`).
   - Removed fake Pesapal catch fallback (`{ verified: true }`); returns `502` when verification fails.
   - `POST /api/market/orders/pesapal-ipn` fails closed (`503` when webhook secret unset, `401` on invalid signature).
   - Manual `PUT /orders/:orderId/status` overwrite to `PAID_VERIFIED` / `PAID` / `COMPLETED` / `SETTLED` blocked (`403`, `V29-09`).
   - Cash on Delivery records `CASH_RECORDED_PENDING_RECONCILIATION`.
5. **Financial & RBAC Guards:** Payout exceeding balance blocked (`400`, `V29-09`); canteen stock edit requires staff role (`403`, `V29-09`); cross-tenant order cancellation blocked (`404`/`403`, `V29-09`).
6. **Honest UI Badge:** Updated `StudentMarketplacePage.tsx` to display sector-owned market badge, separate ledger notice, and Primary moderation notice.
