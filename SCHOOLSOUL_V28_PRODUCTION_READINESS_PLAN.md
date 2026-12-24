# SCHOOLSOUL OS V28.0 — PRODUCTION READINESS PLAN

**Developer:** VINEXSAH TECHNOLOGIES  
**Target Release:** V28.0 Release Candidate 1 (`2026.28.0`)  
**Decision:** Controlled Pilot Release Candidate ONLY — NOT General Production Cutover

## Phase 1 — Core Hardening & Defect Closure (This Milestone)
1. Upgrade `server/routes/backup.ts` to dynamic lossless V1–V28 export/restore with mandatory SHA-256 verification.
2. Fix ESM `require()` bugs, cross-tenant conflict/quarantine resolution, `applyMutation` tenant isolation, and normalized role checks in `server/routes/sync.ts` and `server/services/syncService.ts`.
3. Harden `server/routes/billing.ts` to eliminate fake verification/reconciliation responses, prevent cross-tenant `schoolProfile` overwrites, and require auth on Pesapal administrative endpoints.
4. Update `server/config/version.ts` to V28.0-RC1 (`2026.28.0`), update `/api/health`, protect `POST /api/health/self-heal`, and align `providerRegistry.ts` environment aliases.
5. Add idempotent additive `server/db/v28ReleaseMigration.ts` and protected `/api/v28/*` readiness endpoints.

## Phase 2 — Automated Verification (This Milestone)
1. Execute `tests/verifyV28ReleaseCandidateSuite.ts` covering all 7 core institutional journeys, V28 defect regressions, RLS/security checks, and isolated backup round-trips.
2. Re-run V27, V26, V25, V24, and V23 regression suites sequentially.
3. Verify `npx tsc --noEmit`, `compile_applet`, server restart, live HTTP probes, and zero unintended mutations to `data/schoolsoul_db.json` or protected institutions.

## Phase 3 — External Infrastructure Onboarding (Pre-Pilot / Post-RC1)
1. Provision managed PostgreSQL (`DATABASE_URL` with TLS) and run schema creation (81 tables, 76 `FORCE RLS`).
2. Set high-entropy `JWT_SECRET` and production `APP_URL` (HTTPS).
3. Migrate remaining JSON operational routes in controlled batches until read/write reconciliation hits 100% parity.
4. Configure external payment merchant keys (MTN MoMo, Airtel Money, Pesapal, Bank) and communication providers (SMS, WhatsApp, Email, USSD) in sandbox first, verify webhooks, then approve live cutover.

## Phase 4 — Controlled Pilot Field Validation
1. Execute the 2/3-device physical offline sync test protocol (`SCHOOLSOUL_V28_OFFLINE_AND_SYNC_REPORT.md`).
2. Confirm automated daily encrypted off-host backups and execute a real non-production restore drill against the managed PostgreSQL instance.
3. Sign off pilot institution onboarding checklist before flipping `cutoverPermitted` or `liveSettlementEnabled`.
