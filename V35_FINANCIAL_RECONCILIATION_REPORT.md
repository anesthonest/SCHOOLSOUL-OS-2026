# V35.0 FINANCIAL RECONCILIATION REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Verification:** `V33-04`, `V33-06`, `V34-01`, `V35-04`, `V35-06`

---

## Strict Three-Ledger Separation

| Ledger | Record Count | Raw Total (UGX) | Non-Positive Rows | Invoice-Level Valid Rows | Status |
|--------|-------------:|----------------:|------------------:|-------------------------:|--------|
| `SCHOOL_FEES` (`paymentRecords`) | 386 | **250,895,000** | 0 | `36/36` without `studentId` carry valid `invoiceId` (`13,695,000` UGX) | **EXACT MATCH** |
| `SCHOOL_MARKET` (`marketOrders`) | 0 | 0 | 0 | — | **EXACT MATCH** |
| `PLATFORM_SUBSCRIPTIONS` | 0 | 0 | 0 | — | **EXACT MATCH** |

- **Hard-Stop Guard:** `+1 UGX` discrepancy throws `FINANCIAL_RECONCILIATION_MISMATCH` before commit (`V33-04`).
- **Isolated PGlite SQL `SUM(amount_paid)`:** Verified exact **`250,895,000` UGX** before and after repeat import.
- **Pricing Model Preserved:** 30-day free trial + student-count subscription model intact (no artificial Pro/Premium tiers added).

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
