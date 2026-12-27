# SchoolSoul OS — V30.6 Finance and Receipts Report

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Status Summary:** **WORKING** (ledger, separated financial domains, fee-statement export, bulk fee dry-run validation, honest analytics); **BLOCKED** (live payment settlement & Pesapal/mobile-money webhooks await external production gateway credentials).

## 1. Financial Separation & Safeguards
- Three financial domains stay strictly separated in `UnifiedOperationsStrip.tsx` and `/api/core/operations-summary`:
  1. **Institutional School Fees** (verified vs pending count)
  2. **School Market** (verified vs pending verification count)
  3. **Platform Subscriptions** (active/paid vs pending count)
- **Fee Statements Export (`GET /api/v306/ops/exports/fee-statements`):** Staff/Bursar-only (`403` for students/parents), formula-safe CSV or JSON export. Reads tenant-scoped `paymentRecords` / `feePayments` cleanly.
- **Bulk Fees Dry-Run (`POST /api/v306/ops/bulk-import/validate`, `category: "fees"`):** Rejects zero/negative/non-numeric UGX amounts before commit.
- **External Gateways:** Production Pesapal / mobile-money / bank API keys are **UNSET** in this environment; live payment settlement remains **BLOCKED** and intentionally disabled.

## 2. Verification
- `EXP-04` (Bursar JSON fee-statements export & Student `403`): **PASS**
- `CDP-05`, `CDP-07` (School Market Coupons tab visible to staff, hidden from students): **PASS**
- Live payment provider settlement test: **BLOCKED**
