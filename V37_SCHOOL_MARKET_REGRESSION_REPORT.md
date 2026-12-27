# SchoolSoul OS V37.0 — School Market Regression Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V37.0 (Baseline: V36.0)  
**Honest Release Classification:** `INTERNAL TESTING READY`

---

## 1. Automated Verification Results

- **V32-06 & W-D-01 (RBAC & Guardrails):** Unauthenticated Market request -> `401`; public help rules -> `200`; student coupon creation attempt -> **`403`**.
- **CDP-05 (Staff Market & Coupons Tab):** Staff navigates to `School Market / Canteen Available` and sees Coupons management UI cleanly with `0` exceptions.
- **CDP-07 (Student Market Isolation):** Student Market hides Coupons management tab and uses scoped `v2` cache keys (`scopedKeys=4`, `legacyKeys=0`, `0` exceptions).
- **V33-01 & V33-02 (Deterministic Listing Mapping):** `306/306` unique mapped market listings preserved cleanly across historical collision resolution (`3` same-tenant dup keys / `294` extra rows resolved in dry-run map without mutating live DB).

---

## 2. Financial Separation & Live Status

- `SCHOOL_MARKET` ledger total remains **`0`**, strictly separated from `SCHOOL_FEES` (`250,895,000` UGX) and `PLATFORM_SUBSCRIPTIONS` (`0`).
- Online payment gateways (`Pesapal`, `MTN MoMo`, `Airtel Money`) remain unconfigured and unauthorized for live settlement.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
