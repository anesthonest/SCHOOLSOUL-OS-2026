# SchoolSoul OS V30.3 — Finance Reconciliation & Universal Communications Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS V30.3

---

## 1. Three-Domain Financial Reconciliation (Strictly Separated)

`GET /api/core/finance/reconciliation` (`buildThreeDomainReconciliation` in `server/services/unifiedCoreEngine.ts`) enforces strict separation across all three monetary domains (`domainsStrictlySeparated: true`):

| Domain | Source Collection | Verified vs Pending Separation | Verified in `V303-08` |
|---|---|---|---|
| **1. Institutional Fees** | `paymentRecords` / `feePayments` | `verifiedTotalUGX` vs `pendingVerificationUGX` | `450,000` verified / `200,000` pending |
| **2. School Market** | `marketOrders` | `verifiedTotalUGX` vs `pendingVerificationUGX` (+ platform fee tracking) | `30,000` verified / `15,000` pending |
| **3. Platform Subscriptions** | `subscriptionRecords` | `activeOrPaidCount` vs `pendingCount` | `1` active/paid |

- **RBAC Verified (`V303-08`):** Bursar (`200`), Teachers (`403`), Students (`403`).
- **Live Probe Check:** `GET /api/core/finance/reconciliation` without auth returns **`401`**.
- **Dashboard Widget:** `UnifiedOperationsStrip` renders the three domains in separate cards showing **Verified vs Pending** distinctly (never summed together into one misleading figure).
- **No Fake Settlement:** `liveSettlementEnabled: false`. `POST /api/market/orders/pesapal-ipn` fails closed with **`503`** (`PAY-MSG-01`, live probe verified).
- **Coupon Integrity (Reused):** `V30-01`, `V30-02`, and `V30-03` confirm server-side recalculation, RBAC, category scoping, expiry/usage limits, and 90% cap.

## 2. Universal Communications Layer

| Channel | Current Runtime Status | Behavior in `POST /api/core/communications/send` |
|---|---|---|
| **In-App** (`IN_APP`) | **Implemented & Operational** | Logs message and returns `DELIVERED_IN_APP` (`201`) |
| **SMS** (`AT_API_KEY`, `AFRICASTALKING_API_KEY`, `SMS_API_KEY`) | **Blocked (Provider Unset)** | Enforces `consentVerified: true` (`400 CONSENT_REQUIRED`), then honestly logs & returns `UNCONFIGURED_PROVIDER` (`fabricatedExternalDelivery: false`) |
| **Email** (`SMTP_HOST`) | **Blocked (Provider Unset)** | Enforces consent guard; returns `UNCONFIGURED_PROVIDER` |
| **WhatsApp / Twilio** (`WHATSAPP_TOKEN`, `TWILIO_ACCOUNT_SID`) | **Blocked (Provider Unset)** | Enforces consent guard; returns `UNCONFIGURED_PROVIDER` |

- **RBAC Verified (`V303-09`):** Students attempting to send announcements are blocked with **`403`**.
- **Audit Logging:** Communications attempts record entries in `v303CommunicationsLog` and `auditLogs`.

## 3. External Provider Readiness (Unchanged Environment)

Unset environment variables blocking live settlement and external messaging:
- Payments: `PESAPAL_*`, `MTN_MOMO_*`, `AIRTEL_MONEY_*`, `FLW_SECRET_KEY`, `STRIPE_SECRET_KEY`
- Messaging: `AT_API_KEY`, `AFRICASTALKING_API_KEY`, `SMS_API_KEY`, `SMTP_HOST`, `TWILIO_ACCOUNT_SID`, `WHATSAPP_TOKEN`
