# SchoolSoul OS V30.2 — Payment & Messaging Readiness Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS (`29.0.0-RC1` / Schema `2026.29.0`)  
**Inspection Date:** 2026-12-24  
**Flags:** `cutoverPermitted: false` | `liveSettlementEnabled: false`

---

## 1. Fail-Closed Payment Safety Verification

| Safeguard | Code Location / Test | Verified Behavior | Status |
| --- | --- | --- | --- |
| Unverified orders never become paid | `server/routes/market.ts:1272`, `V29-09` | Checkout remains `PENDING_VERIFICATION` until provider or Bursar verification | **PASS** |
| Manual/client overwrite to paid blocked | `server/routes/market.ts:2366–2367`, `V29-09` | Rejects arbitrary `PAID_VERIFIED` / `PAID` / `COMPLETED` / `SETTLED` payloads (`403`) | **PASS** |
| Constant-time webhook verification | `server/routes/market.ts:128–152` | Uses `crypto.timingSafeEqual` for webhook secret & HMAC; returns `503` when unconfigured | **PASS** |
| Unsigned/unconfigured IPN rejected | Live `POST /api/market/orders/pesapal-ipn`, `PAY-MSG-01` | Returns HTTP **`503`** | **PASS** |
| Duplicate payment notification idempotency | `server/routes/market.ts:1911–1914` | Already-verified order safely returns `"Order is already verified as paid."` without double-posting | **PASS** |
| Receipts/payouts tied to verified transactions only | `server/routes/market.ts:2879`, `V29-09` | Payouts sum strictly `paymentStatus === 'PAID_VERIFIED'`; over-payout rejected (`400`) | **PASS** |
| Ledger separation | `PAY-MSG-01` | School Market (`marketOrders`), school fees (`paymentRecords`), and SchoolSoul subscriptions remain strictly separate collections | **PASS** |

---

## 2. Fail-Closed Messaging Safety Verification

| Channel | Runtime Env Status | Verified Behavior | Corrupts School Records? | Status |
| --- | --- | --- | --- | --- |
| In-App Network Inbox | Active | Synchronous local delivery (`DELIVERED_IN_APP`) | No | **PASS** |
| Email (`SMTP_HOST`) | **`UNSET`** | Returns `UNCONFIGURED_PROVIDER` honestly (`server/routes/networkV18.ts:587–589`) | No | **PASS** (fail-closed) |
| SMS (`AFRICASTALKING_API_KEY`, `SMS_API_KEY`, `TWILIO_ACCOUNT_SID`) | **`UNSET`** | Returns `UNCONFIGURED_PROVIDER` honestly (`server/routes/networkV18.ts:590–591`) | No | **PASS** (fail-closed) |
| WhatsApp (`WHATSAPP_TOKEN`) | **`UNSET`** | Returns `UNCONFIGURED_PROVIDER` honestly (`server/routes/networkV18.ts:590–591`) | No | **PASS** (fail-closed) |

---

## 3. External Credentials Needed for Live Activation

- **Payments (choose at least one to pilot live, or keep manual Bursar verification):** `PESAPAL_CONSUMER_KEY` + `PESAPAL_CONSUMER_SECRET` + `PESAPAL_WEBHOOK_SECRET`, or `MTN_MOMO_*`, `AIRTEL_MONEY_*`, `FLW_SECRET_KEY`, `STRIPE_SECRET_KEY`.
- **Messaging (optional for manual-notice pilot):** `SMTP_HOST` (+ credentials), `AFRICASTALKING_API_KEY` or `TWILIO_ACCOUNT_SID`, `WHATSAPP_TOKEN`.

**Production Settlement Permitted?** **`NO`** (`liveSettlementEnabled: false`).
