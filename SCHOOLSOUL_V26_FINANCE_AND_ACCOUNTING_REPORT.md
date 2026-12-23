# SchoolSoul OS — V26.0 Finance & Accounting Report

**Target Schema:** `2026.26.0` | **Report Date:** 2026-12-22

## 1. Existing Financial Controls Preserved

- `server/routes/finance.ts` preserves fee structures (`3`), student fee accounts (`398`), immutable payment records (`386`, PUT/DELETE blocked), fee receipts (`180`), SoD reversal approvals, scholarships, and budgets.
- `liveSettlementEnabled: false` (`MTN_MOMO`, `AIRTEL_MONEY`, `PESAPAL`, `BANK_TRANSFER` remain `NOT_CONFIGURED`).

## 2. V26 Double-Entry Accounting Tables (FORCE RLS)

- **`ss_chart_of_accounts`:** Institutional accounts separated by `ledger_scope IN ('SCHOOL_FEES', 'PLATFORM_SUBSCRIPTION')`.
- **`ss_financial_periods`:** Accounting periods (`ACCRUAL`/`CASH`) with `OPEN`, `CLOSED`, and `REOPENED` lock states. Reopening requires explicit reason + Owner/Admin role.
- **`ss_bank_reconciliations`:** Statement balance vs cashbook balance, calculated variance, unmatched items, and status (`DRAFT`, `RECONCILED`, `DISCREPANCY_OPEN`).
- Builds directly on V25 **`ss_accounting_entries`** with balanced journal validation (`sum(debit) === sum(credit)`).

## 3. V26 Accounting APIs & Statements

- `GET/POST /api/v26/finance/chart-of-accounts`
- `GET/POST /api/v26/finance/periods`, `POST .../close`, `POST .../reopen`
- `POST /api/v26/finance/journals` — rejects unbalanced entries (**HTTP `400`**) and postings into closed periods (**HTTP `409`**), logging `JOURNAL_POSTED` in `ss_audit_events`.
- `GET /api/v26/finance/statements` — generates **Trial Balance**, **Income & Expenditure**, **Balance Sheet** (verifying `Assets = Liabilities + Equity + Surplus`), and **Cash Flow** strictly partitioned by `ledgerScope`.
- `GET/POST /api/v26/finance/reconciliations`
- Mounted `V26AccountingStatementsBar` inside `src/pages/FinancialReportingPage.tsx` preserving the original layout.

## 4. Verified Evidence

- `V26-FIN-01` PASS: `coa=201, unbal=400, bal=201, closedPost=409, reopen=200, tbBal=true, bsBal=true, recon=RECONCILED`.
- `V26-FIN-02` PASS: `schoolFeesDr=1000000, platformSubDr=0` (complete ledger separation).
