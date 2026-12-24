# SchoolSoul OS V29.0 — Payment Integration Report

**Live Settlement Enabled:** **`false`**  
**Status:** Internal ledgers & security controls `COMPLETE_AND_VERIFIED`; external payment settlement `EXTERNAL_DEPENDENCY`.

## External Gateway Env Presence (No Secret Values)
| Variable | State |
|---|---|
| `PESAPAL_CONSUMER_KEY` | `UNSET` |
| `PESAPAL_CONSUMER_SECRET` | `UNSET` |
| `PESAPAL_IPN_SECRET` | `UNSET` |
| `FLUTTERWAVE_SECRET_KEY` | `UNSET` |
| `FLUTTERWAVE_WEBHOOK_HASH` | `UNSET` |

## Verified Payment & Ledger Controls
- **Billing (`V28-11` PASS):** Cross-tenant init `403`; new transaction starts `PENDING_VERIFICATION`; fake verify `404`; unsigned Pesapal webhook `401`; reconciliation honestly reports `externalGatewayReconciled: false`; Pesapal admin routes require auth (`401`).
- **School Market (`V29-09` PASS):** Orders never default to `PAID_VERIFIED`; fake Pesapal catch fallback removed (`502`); `POST /api/market/orders/pesapal-ipn` fails closed (`503` live probe confirmed); manual status overwrite to `PAID_VERIFIED` blocked (`403`); cash delivery stays `CASH_RECORDED_PENDING_RECONCILIATION`; payout requests validate seller balance (`400`).
- **Ledger Separation (`V26-FIN-02`, `V29-07` PASS):** `SCHOOL_FEES`, `SCHOOL_MARKET`, and `PLATFORM_SUBSCRIPTION` ledgers remain strictly isolated.
- **Flutterwave Secret Hygiene (`V29-10` PASS):** Hardcoded webhook fallback removed; diagnostics report `SKIPPED` when env unset.
