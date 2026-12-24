# SCHOOLSOUL OS V28.0 — SECURITY AUDIT REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Release Candidate:** `28.0.0-RC1` (`SS-V28-RC1-20261223`)  
**Schema Version:** `2026.28.0`  
**Audit Posture:** **HARDENED FOR CONTROLLED PILOT** (open production secret/infra gates documented below)

## Executive Summary
V28.0 audited authentication, RBAC, separation of duties (SoD), multi-tenant isolation, PostgreSQL row-level security, offline sync authorization, billing webhook/endpoint guards, and operational self-healing routes. Critical security gaps discovered during the audit were patched and verified with automated tests and live HTTP probes.

## Controls Verified & Hardened in V28
- **Authentication Enforcement (`16/16` live HTTP probes):**
  - Protected endpoints (`POST /api/health/self-heal`, all 4 `/api/v28/*` routes, `/api/v27/assistant/audit`, `/api/v26/finance/statements`, `/api/v25/communications`, `/api/backup/export`, `/api/backup/restore`, `/api/sync/operations`, `/api/billing/pesapal/audit-logs`, `/api/billing/pesapal/register-ipn`) return `401` without valid credentials.
  - `POST /api/billing/payments/webhook/pesapal` rejects unsigned/invalid payloads (returns `400` on invalid request, `401` on missing/invalid signature, `503` when webhook secret is unconfigured).
- **RBAC & Separation of Duties (SoD):**
  - `server/routes/v26Operations.ts` updated so built-in academic leadership roles (`Academic Registrar`, `Vice Chancellor`, `Deputy Headteacher`) are correctly included in `ACAD_ADMIN_ROLES` without loosening student/parent/unprivileged access.
  - `server/routes/v28Readiness.ts` gated by `requireAuth` and `READINESS_ROLES`.
  - `server/routes/health.ts` restricts `POST /api/health/self-heal` to authenticated administrators.
  - `server/routes/billing.ts` enforces `requireAuth` + role checks on `/pesapal/register-ipn`, `/pesapal/ipn-list`, `/pesapal/reconcile`, and tenant-scoped `/pesapal/audit-logs`.
  - Role normalization in `server/services/syncService.ts` uses `normalizeServerRoleName()`.
- **Multi-Tenant & Sector Isolation:**
  - `server/routes/sync.ts` enforces `belongsToTenant` on `conflicts/:id/resolve`, `conflicts/resolve-all`, `quarantined/:operationId/resolve`, `quarantined/resolve-all`, `role` CREATE/UPDATE, and staff-only `audit` push.
  - `server/services/syncService.ts` checks `belongsToTenant` on entity lookup, `applyMutation`, and `resolveConflict`, and quarantines cross-tenant entity ID collisions.
  - Sensitive server-controlled transitions (`publish_results`, `issue_credential`, `payment_settlement_claim`, `mark_invoice_paid`) are explicitly blocked from raw offline push.
  - `server/routes/billing.ts` guards global `db.schoolProfile` mutation in `recordAuthoritativeSettlement` by matching `schoolId` and scopes payment verification/lookup strictly to the authenticated tenant (`404` missing, `409` unsettled).
- **PostgreSQL Row-Level Security (Local PGlite Verified):**
  - `81` relational tables total: `5` global platform tables and `76` tenant-scoped tables enforcing `FORCE ROW LEVEL SECURITY` under non-bypass application roles (`NOBYPASSRLS`).
  - Fail-closed behavior verified when `STORAGE_ENGINE=postgres` is enabled without a healthy connection (`503`).
- **Backup Integrity & Tamper Resistance:**
  - `POST /api/backup/restore` enforces mandatory SHA-256 verification (`422 CHECKSUM_MISMATCH` / `MISSING_CHECKSUM`) before mutating state.
- **Webhook Authenticity:**
  - `POST /api/billing/payments/webhook/:provider` applies timing-safe HMAC/secret signature verification.

## Legacy Advisories (Preserved Unaltered)
- `9` legacy user records with empty `password_hash` and `6` user records with blank/non-standard status (normalized in relational target) remain preserved in the JSON source without destructive modification.
- `45` legacy orphaned account requests remain preserved in the JSON source.

## Open Production Security Gates (Required Before General Cutover)
- **`JWT_SECRET=UNSET` in sandbox:** Must be provisioned with a high-entropy secret in production before hosting real user sessions.
- **Remote PostgreSQL TLS & RLS:** Managed PostgreSQL (`DATABASE_URL`) has not yet been provisioned or penetration-tested with production credentials.
- **External Provider Secrets:** All 9 payment, messaging, and EMIS provider secrets are currently `UNSET` (`liveSettlementEnabled: false`).
- **Secret Handling:** No API keys or secrets are stored in client bundles or committed source files; all sensitive keys remain server-side environment variables.
