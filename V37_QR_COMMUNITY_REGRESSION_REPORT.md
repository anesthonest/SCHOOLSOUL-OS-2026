# SchoolSoul OS V37.0 — QR Community Regression Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V37.0 (Baseline: V36.0)  
**Honest Release Classification:** `INTERNAL TESTING READY`

---

## 1. Automated Verification Results

- **V32-05 & W-C-01 (QR Identity & Forgery Rejection):** QR identity endpoint returns `200`; forged and cross-tenant tokens are strictly rejected (`verified=false`).
- **CDP-06 (Headless Browser Community View):** Authenticated staff opens `Digital Community Hub` cleanly with **`0` uncaught JS exceptions**.
- **Quarantine Protection:** All `36` legacy `notifications` rows (including repeated `New QR Membership Request` test entries missing `schoolId`) remain quarantined; `27` exact repeats are classified `CONFIRMED_DUPLICATE` and `9` first occurrences remain `UNRESOLVED_OWNERSHIP` with **`0` auto-assigned**.

---

## 2. Remaining Staging & Field Requirements

- `QR_SIGNING_SECRET` remains **`UNSET`** (required for staging/production signed QR tokens).
- Physical-device camera scanning, printed QR card validation, low-light tests, and offline revocation replay remain **`NOT TESTED`** until physical-device human UAT occurs.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
