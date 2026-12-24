# SchoolSoul OS V27.0 — Financial Intelligence Report

- **Endpoints:**
  - `GET /api/v27/finance/intelligence`
  - `GET /api/v27/finance/anomalies`
  - `POST /api/v27/finance/forecast` (persists to `ss_forecast_snapshots` / `v27ForecastSnapshots`)
  - `POST /api/v27/finance/ask` (deterministic figures + source citation + metadata-only AI audit)
- **Access Control:** Restricted to finance/leadership roles (`403` for Parent/Student; `V27-14 PASS`).
- **UI:** `V27FinanceAnomalyPanel` mounted in `src/pages/FinancialIntelligencePage.tsx`.

## Advisory Anomaly Detection
Detects and flags with `status: 'ADVISORY_REVIEW_REQUIRED'` (never accuses fraud, never auto-blocks):
1. `DUPLICATE_PAYMENT_SIGNATURE` (identical learner, amount, date)
2. `UNUSUAL_REVERSAL` (reversal status or negative amount)
3. `UNALLOCATED_PAYMENT` (missing learner/account allocation)
4. `RECONCILIATION_DISCREPANCY` (open bank reconciliation variance)

## Honest Disclosure & Verification
- `liveSettlementEnabled: false`.
- Forecasts include `horizonLabel`, `coveragePct`, `confidenceLevel`, `assumptions[]`, and `limitations[]`.
- **Verified:** `V27-08 PASS` (all 4 anomaly classes + forecast), `V27-15 PASS` (snapshot persistence + grounded Q&A citations).
