# SchoolSoul OS — V25.0 Finance & Communication Report

**Target Schema:** `2026.25.0` | **Report Date:** 2026-12-22

## 1. Double-Entry Accounting & Ledger Separation

- Added **`ss_accounting_entries`** (tenant-scoped, **FORCE RLS**) with strict PostgreSQL `CHECK` constraints:
  - `ledger_scope IN ('SCHOOL_FEES', 'PLATFORM_SUBSCRIPTION')` — prevents mixing institutional tuition/fees revenue with platform SaaS subscription expenses.
  - `account_type IN ('ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE')`.
  - Single-sided line invariant: `((debit_amount > 0 AND credit_amount = 0) OR (credit_amount > 0 AND debit_amount = 0))`.
- Added routes in `server/routes/v25Operations.ts`:
  - `GET /api/v25/accounting/statements`
  - `POST /api/v25/accounting/journals` — rejects unbalanced journals (`sum(debit) !== sum(credit)`) with **HTTP `400`**.
- Existing tuition/payment tables reconciled in local PGlite: `feeAccounts: 398/398`, `paymentRecords: 386/386`, `feeReceipts: 180/180`, `crossLedgerMixCount: 0`.
- **Verified:** `V25-ACCT-01` PASS (`unbal=400, feesInc=750000, subExp=150000, balanced=true`).
- **Live Settlement Status:** `liveSettlementEnabled: false` (`paymentsEnabled: false` in `/api/health`).

## 2. Unified Communication Centre (Truthful Delivery States)

- Added **`ss_communication_messages`** (tenant-scoped, **FORCE RLS**) with strict `CHECK` constraints:
  - `channel IN ('SMS', 'WHATSAPP', 'USSD', 'NOTICE', 'EMAIL')`
  - `provider_status IN ('NOT_CONFIGURED', 'CONFIGURED_NOT_VERIFIED', 'SANDBOX_VERIFIED', 'LIVE_VERIFIED', 'FAILED_OR_SUSPENDED')`
  - `delivery_status IN ('PROVIDER_NOT_CONFIGURED', 'QUEUED_PENDING_GATEWAY', 'FAILED', 'RECORDED_NOTICE', 'SANDBOX_LOGGED', 'SENT')`
- Added routes in `server/routes/v25Operations.ts`:
  - `GET /api/v25/communications`
  - `POST /api/v25/communications/send` (honestly records `PROVIDER_NOT_CONFIGURED` when gateway credentials are absent; never fabricates `SENT`).
  - `POST /api/v25/ussd/session` (stateless USSD menu response API ready for future telco binding).

## 3. Fake SMS Mock Removed in UI

- `src/pages/SmsEnginePage.tsx` previously simulated sending to a hardcoded `mockRecipients` list (`60`/`450`) and displayed `"SMS message queued and sent successfully."`.
- V25 replaced this with live calls to `/api/v25/providers/status` and `/api/v25/communications/send`, displaying an honest `PROVIDER_NOT_CONFIGURED` banner when no gateway is configured.
- **Verified:** `V25-COM-01` PASS (`providers=9, liveVerified=0, smsStatus=PROVIDER_NOT_CONFIGURED, ussdOk=true`).
