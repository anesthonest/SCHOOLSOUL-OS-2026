# SchoolSoul OS V30.5 — Payment and Communication Certification Report

**Product:** SchoolSoul OS  
**Release:** V30.5 — PostgreSQL Operational Migration & Controlled Pilot Gate Closure  
**Developer:** VINEXSAH TECHNOLOGIES  
**Audit Date:** 2026-12-25  
**Certification Verdict:** **BLOCKED FOR LIVE CERTIFICATION (Provider Credentials Unconfigured)**

---

## 1. Executive Summary

SchoolSoul OS V30.5 preserves and verifies all fail-closed payment webhook, idempotency, and honest communication delivery controls built across V30.3–V30.4, and adds PostgreSQL-backed provider transaction idempotency (`ss_provider_transactions` partial unique index `idx_v305_ptx_provider_ref` on `(provider, external_ref) WHERE external_ref IS NOT NULL`).

No live payment gateway or messaging provider credentials are configured in the workspace environment. Accordingly, **no live payment settlement, refund, SMS, Email, or WhatsApp certification is claimed**. All unconfigured endpoints fail closed rather than fabricating delivery or settlement success.

---

## 2. Environment Provider Configuration State

| Subsystem | Provider Keys Checked | Current State | Fail-Closed Behavior |
|---|---|---|---|
| Mobile Money / Cards (Pesapal) | `PESAPAL_*` | UNCONFIGURED | `POST /api/market/orders/pesapal-ipn` returns `503` (verified live on port 3000) |
| Alternative Payment Webhooks | Gateway secret / API keys | UNCONFIGURED | HMAC signature verification & idempotency enforced in `v304OperationsHub.ts` |
| SMS Delivery | SMS provider credentials | UNCONFIGURED | Honest state machine reports unconfigured / queued — never fabricates `SENT` |
| Email Delivery | SMTP / Email provider credentials | UNCONFIGURED | Honest state machine reports unconfigured / failed — never fabricates `DELIVERED` |
| WhatsApp Delivery | WhatsApp Business API credentials | UNCONFIGURED | Honest state machine reports unconfigured — never fabricates delivery |
| AI Features (Out of scope here) | `GEMINI_API_KEY` | SET | Not used for payment or messaging certification |

---

## 3. Code-Level & Automated Verification Evidence

| Check | Evidence | Status |
|---|---|---|
| Live Pesapal IPN fail-closed probe | `POST /api/market/orders/pesapal-ipn` → HTTP `503` on port 3000 | **PASS** |
| PostgreSQL provider transaction idempotency | `V305-02`: `idx_v305_ptx_provider_ref` partial unique index prevents duplicate `(provider, external_ref)` rows (`txDup=false`) | **PASS** |
| Market coupon & order tenant isolation (PG) | `V305-02`: `ordA/B=0/1` verified with `withTenantContext()` under FORCE RLS | **PASS** |
| Webhook HMAC & idempotency verification | `verifyV30_4ProductionSuite.ts` (10/10 passed) | **PASS** |
| Honest messaging state machine | `verifyV30_4ProductionSuite.ts` confirms zero false-positive `DELIVERED` states when unconfigured | **PASS** |
| Marketplace coupon & offline cache isolation | `verifyV30CouponAndReadinessSuite.ts` (4/4) & `verifyV29MarketCacheIsolationSuite.ts` (6/6) | **PASS** |
| Live sandbox / production payment charge & refund | Requires merchant sandbox + live webhook tunnel | **BLOCKED** |
| Live IPN replay against real provider callbacks | Requires active gateway credentials | **BLOCKED** |
| Live SMS / Email / WhatsApp delivery receipt verification | Requires provider API keys + approved sender IDs | **BLOCKED** |

---

## 4. Database Safety & Preservation

- No synthetic fee payments, market orders, or fake notification receipts were inserted into the live database (`feePayments=0`, `marketOrders=0`, `marketDiscounts=0`).
- Live `data/schoolsoul_db.json` remained byte-identical: `SHA-256 = 0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`.

---

## 5. Required Steps to Certify for Controlled Pilot

1. Provision merchant **sandbox** credentials (and later production keys) for payment gateway(s) in deployment secrets — never in repository files.
2. Verify end-to-end payment checkout, signed IPN callback, duplicate replay rejection, failed charge rollback, and reconciliation ledger posting against `ss_provider_transactions` on managed PostgreSQL.
3. Configure verified SMS, Email, and WhatsApp provider credentials and sender IDs; capture real provider message IDs and delivery/bounce callbacks.
4. Execute pilot dry-run transactions exclusively in a dedicated pilot tenant (never in `school-acceptance-1796468424301` or `demo-tenant-v20`).

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
