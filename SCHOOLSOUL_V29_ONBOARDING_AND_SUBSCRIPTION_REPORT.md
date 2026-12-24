# SchoolSoul OS V29.0 — Onboarding and Subscription Report

**Status:** Onboarding & ledger separation `COMPLETE_AND_VERIFIED`; live subscription billing `EXTERNAL_DEPENDENCY`.

## Verified Capabilities
- **Institution Onboarding (`V24-ONB-01` PASS):** Registration (`201`), unverified provisioning blocked (`403`), verification gate (`200`), idempotent atomic provisioning (`201` then idempotent replay).
- **Optimistic Concurrency & Sector Lock (`V24-INST-01` PASS):** Stale update blocked (`409`); post-lock sector change rejected (`403`).
- **Role Safety (`V24-SEC-02`, `V24-SOD-01` PASS):** Non-owner cannot grant `School Owner` (`403`); account request self-approval blocked at API and PostgreSQL `CHECK` constraint.
- **QR Community Onboarding (`V29-04`, `V29-05` PASS):** Sector-scoped invitations, consent gate, role allowlist, super-role block, duplicate pending `409`.
- **Subscription Ledger Isolation (`V26-FIN-02`, `V25-ACCT-01` PASS):** `PLATFORM_SUBSCRIPTION` isolated from `SCHOOL_FEES` and `SCHOOL_MARKET`.
- **Live Billing Note:** Payment gateway secrets are `UNSET`; `liveSettlementEnabled: false`.
