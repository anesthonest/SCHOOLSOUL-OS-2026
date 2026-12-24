# SCHOOLSOUL OS V28.0 — ONBOARDING AND SUBSCRIPTION REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Release Candidate:** `28.0.0-RC1` (`SS-V28-RC1-20261223`)  
**Schema Version:** `2026.28.0`  
**Status:** **CONTROLLED PILOT READY** (`liveSettlementEnabled: false`)

## Executive Summary
Institutional onboarding, sector locking, ledger separation between student tuition and platform subscriptions, and subscription billing verification were audited and hardened in V28.0. All previously simulated settlement responses in `server/routes/billing.ts` were replaced with honest, tenant-scoped, verification-gated state transitions.

## Institutional Onboarding & Sector Integrity
- **Verification Gate & Idempotent Provisioning (V24 Baseline):**
  - New institution onboarding preserves V24 verification checks and idempotent provisioning behavior so retries do not duplicate tenants, roles, or academic defaults.
  - Sector selection (`PRIMARY`, `SECONDARY`, `HIGHER_ED_TVET`) is locked once provisioned (`sectorLocked: true`) to prevent cross-sector schema drift or misrouted academic templates.
- **Protected Institutions Verified Untouched:**
  - **St. Jude International Academy & Technical Institute (`school-acceptance-1796468424301`):** `SECONDARY`, `sectorLocked: true` — intact.
  - **St. Jude International Academy (DEMO) (`demo-tenant-v20`):** `SECONDARY`, `sectorLocked: true` — intact.
  - Zero synthetic test records were written to either institution during V28 verification.

## Ledger Separation: School Fees vs. Platform Subscriptions
- `SCHOOL_FEES` (student tuition, bursary, institutional revenue) and `PLATFORM_SUBSCRIPTION` (SaaS licensing paid to VINEXSAH TECHNOLOGIES) remain strictly separated via explicit `ledgerScope` tags.
- `POST /api/billing/payments/initiate` records subscription intents strictly under `ledgerScope: 'PLATFORM_SUBSCRIPTION'`.
- Global `db.schoolProfile` updates inside `recordAuthoritativeSettlement` are now guarded to match the target `schoolId`, preventing one tenant's billing event from overwriting another institution's profile state.

## Billing Hardening Completed in V28 (`server/routes/billing.ts`)
- **Removed Fake Confirmation Responses:**
  - `POST /api/billing/payments/initiate` returns honest `PENDING_VERIFICATION` / `SANDBOX_PENDING_CONFIRMATION` status instead of synthetic `CONFIRMED` / `PAID`.
  - `POST /api/billing/payments/verify` performs a real tenant-scoped database lookup (`404` if missing, `409` if unsettled) instead of returning fake `VERIFIED_SETTLED`.
- **Authenticated Webhook & Pesapal Operations:**
  - `POST /api/billing/payments/webhook/:provider` enforces timing-safe HMAC/secret signature verification (`401` missing/invalid signature, `503` unconfigured secret).
  - `/pesapal/register-ipn`, `/pesapal/ipn-list`, and `/pesapal/reconcile` require `requireAuth` + authorized roles; `/pesapal/audit-logs` is strictly tenant-scoped.
- **Honest Reconciliation:**
  - `POST /api/billing/reconciliation` computes actual counts from `db.paymentRecords` with `externalGatewayReconciled: false` rather than hardcoded `12/12` placeholders.

## Open Gates Before Commercial Billing Launch
- Live payment provider keys (`Pesapal`, `MTN MoMo`, `Airtel Money`, etc.) are currently `NOT_CONFIGURED` (`liveSettlementEnabled: false`).
- End-to-end sandbox webhook callbacks and real-money settlement reconciliation require external merchant credentials and staging HTTPS callbacks.
