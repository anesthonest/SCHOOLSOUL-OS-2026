# SchoolSoul OS V30.4 — Payment Integration Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS V30.4  
**Gate Status:** **BLOCKED** (Live provider credentials & webhook secrets unset; `liveSettlementEnabled: false`; fail-closed guards **PASS**)

---

## 1. Three Strictly Separated Financial Domains

Verified across `unifiedCoreEngine.ts` (`V303-08`), `v304OperationsHub.ts` (`V304-04`), and `PAY-MSG-01`:
- **A. School Fees (`SCHOOL_FEES`):** `paymentRecords` / `feePayments` — verified vs pending totals isolated (`450,000` / `200,000` in test fixture).
- **B. School Market (`SCHOOL_MARKET`):** `marketOrders` — seller balances, platform fees, refunds, disputes & payouts strictly isolated (`30,000` / `15,000` in test fixture).
- **C. Platform Subscriptions (`PLATFORM_SUBSCRIPTION`):** `subscriptionRecords` — school plans, trial/billing & activation isolated.

## 2. Fail-Closed Webhook Signature & Idempotency Guard (`V304-04` PASS)

Implemented `verifyAndGuardWebhook` in `server/services/v304OperationsHub.ts` and diagnostic route `POST /api/v304/payments/webhook-verify-check`:
- Unconfigured secret → **`503 PROVIDER_UNCONFIGURED`**.
- Missing signature header → **`401 SIGNATURE_MISSING`**.
- Invalid/tampered HMAC signature → **`401 SIGNATURE_INVALID`**.
- Duplicate delivery with same `idempotencyKey` (scoped by `domain:provider:key`) → **`200 IDEMPOTENCY_DUPLICATE`** (`duplicate: true`).
- Valid signature while settlement disabled → **`503 LIVE_SETTLEMENT_DISABLED`** (never marks funds settled without certified provider rollout).
- Live probe verified: `POST /api/market/orders/pesapal-ipn` → **`503`**.

## 3. Provider Configuration Requirements (Currently Unset)

| Provider | Existing Adapter | Required Env Vars | Status |
|---|---|---|---|
| **Pesapal API 3.0** | `pesapalService.ts` | `PESAPAL_CONSUMER_KEY`, `PESAPAL_CONSUMER_SECRET`, `PESAPAL_IPN_ID`, `PESAPAL_WEBHOOK_SECRET` | **NOT_CONFIGURED** |
| **MTN Mobile Money** | `mtnMoMoService.ts` | `MTN_MOMO_SUBSCRIPTION_KEY`, `MTN_MOMO_API_USER`, `MTN_MOMO_API_KEY`, `MTN_MOMO_WEBHOOK_SECRET` | **NOT_CONFIGURED** |
| **Airtel Money** | `airtelMoneyService.ts` | `AIRTEL_MONEY_CLIENT_ID`, `AIRTEL_MONEY_CLIENT_SECRET`, `AIRTEL_MONEY_WEBHOOK_SECRET` | **NOT_CONFIGURED** |
| **Bank Reconciliation** | `bankPaymentService.ts` | `BANK_GATEWAY_API_URL`, `BANK_GATEWAY_API_KEY`, `BANK_WEBHOOK_SECRET` | **NOT_CONFIGURED** |

*Flutterwave remains registered as a disabled abstraction for this release.*
