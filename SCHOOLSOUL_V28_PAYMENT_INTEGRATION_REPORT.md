# SCHOOLSOUL OS V28.0 — PAYMENT INTEGRATION REPORT

**Live Settlement Enabled:** `false`  
**External Payment Gateways Verified Live:** `0 / 4` (`NOT_CONFIGURED`)

## Provider Status Matrix (Honest Env Check)
| Provider | State | Env Keys Checked |
|---|---|---|
| MTN Mobile Money | `NOT_CONFIGURED` | `MTN_MOMO_API_USER`, `MTN_MOMO_API_KEY`, `MTN_MOMO_SUBSCRIPTION_KEY` |
| Airtel Money | `NOT_CONFIGURED` | `AIRTEL_MONEY_CLIENT_ID`/`SECRET` or `AIRTEL_CLIENT_ID`/`SECRET` |
| Pesapal 3.0 | `NOT_CONFIGURED` | `PESAPAL_CONSUMER_KEY`, `PESAPAL_CONSUMER_SECRET` |
| Bank Transfer Channel | `NOT_CONFIGURED` | `BANK_GATEWAY_API_URL`, `BANK_GATEWAY_API_KEY` |

## Defects Fixed in V28 (`D-03`)
1. **`recordAuthoritativeSettlement`:** Fixed global `db.schoolProfile.subscriptionStatus` mutation so it only updates when `db.schoolProfile.id === params.schoolId`.
2. **`POST /api/billing/payments/initiate`:** Enforced authenticated tenant `schoolId` (`403` on mismatch/missing), tagged `ledgerScope: 'PLATFORM_SUBSCRIPTION'`, stopped falsely marking non-sandbox orders `CONFIRMED`/`PAID` (now `PENDING_VERIFICATION` / `SANDBOX_PENDING_CONFIRMATION`).
3. **`POST /api/billing/payments/verify`:** Removed fabricated `VERIFIED_SETTLED` response; now validates against real tenant-scoped `db.paymentRecords` (`404` if missing, `409` if unsettled).
4. **`POST /api/billing/payments/webhook/:provider`:** Enforced cryptographic HMAC/secret verification (`401` on missing/invalid signature, `503` if secret unconfigured) with timing-safe comparison and idempotent event registry.
5. **`POST /api/billing/reconciliation`:** Replaced hardcoded `12/12 ALL_MATCHED_CLEAN` with real counts from tenant-scoped `db.paymentRecords` and honest `externalGatewayReconciled: false`.
6. **Pesapal Admin Endpoints:** Added `requireAuth` + role checks on `/pesapal/register-ipn`, `/pesapal/ipn-list`, `/pesapal/reconcile`, and `/pesapal/audit-logs` (tenant-scoped payment filter).

## Accounting & Ledger Separation
- Verified in `V26-FIN-01`, `V26-FIN-02`, and `V28-14`: institutional `SCHOOL_FEES` tuition ledger is strictly separated from `PLATFORM_SUBSCRIPTION` SaaS billing.
- Live settlement remains blocked until merchant credentials, HTTPS `APP_URL`, webhook secrets, and sandbox → live callback tests are completed.
