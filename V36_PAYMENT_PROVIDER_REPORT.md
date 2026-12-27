# SchoolSoul OS V36.0 — Payment Provider Verification Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V36.0 (Baseline: V35.0)  
**Honest Release Classification:** `INTERNAL TESTING READY`

---

## 1. Provider Minimum Pilot Matrix (`GET /api/v360/provider-minimum-matrix`)

No live payment credentials are configured in this environment. No sandbox transactions and no live financial settlements have been executed.

| Provider | Integration State | Sandbox Verified | Live Verified | Live Settlement Authorized | First-Pilot Requirement |
| --- | --- | --- | --- | --- | --- |
| Pesapal v3 | `ADAPTER_IMPLEMENTED` | `false` | `false` | `false` | Optional until authorized by pilot school |
| MTN Mobile Money | `ADAPTER_IMPLEMENTED` | `false` | `false` | `false` | Optional until authorized by pilot school |
| Airtel Money | `ADAPTER_IMPLEMENTED` | `false` | `false` | `false` | Optional until authorized by pilot school |

All payment API keys and webhook secrets remain **`UNSET`**.

---

## 2. Ledger Integrity Baseline

While external payment gateways are unconnected, internal financial reconciliation is verified exact:
- `SCHOOL_FEES`: `386` records totaling **`250,895,000` UGX** exact.
- `paymentRecords` missing `studentId`: `36/36` carry a valid `invoiceId` (totaling **`13,695,000` UGX**).
- `SCHOOL_MARKET`: **`0`**.
- `PLATFORM_SUBSCRIPTIONS`: **`0`**.
- V33.0 rollback & repeat-import tests: `0` residual rows on rollback, `0` duplicates on repeat import.

---

## 3. Recommended First-Pilot Payment Strategy

For the first controlled school pilot, **offline/manual fee receipt recording with paper backup** is recommended while merchant accounts undergo compliance onboarding. Online Mobile Money / Pesapal settlement should only be activated after:
1. Official sandbox credentials are provided in staging secret storage.
2. End-to-end payment initiation, callback/webhook HMAC verification, idempotency, timeout/retry, and reversal tests pass against real provider sandboxes.
3. Written authorization for live settlement is signed by the pilot school bursar/headteacher and VINEXSAH TECHNOLOGIES.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
