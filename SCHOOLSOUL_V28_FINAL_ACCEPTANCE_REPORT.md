# SCHOOLSOUL OS V28.0 — FINAL ACCEPTANCE REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Release Candidate:** `28.0.0-RC1` (`SS-V28-RC1-20261223`)  
**Schema Version:** `2026.28.0`  
**Decision:** **CONTROLLED PILOT RELEASE CANDIDATE ONLY** (NOT general production cutover)

## Executive Summary
SchoolSoul OS V28.0 consolidated V1–V27 capabilities, closed **6 real code/security defects**, preserved the existing dark-and-gold interface and all live institutional records, and passed every automated test suite and live HTTP probe.

## Verified Evidence Summary
- **V28 Release Candidate Suite (`tests/verifyV28ReleaseCandidateSuite.ts`):** `20/20 PASS`
- **V27 Intelligence & Automation Suite:** `19/19 PASS`
- **V26 Academic & Finance Suite:** `18/18 PASS`
- **V25 Market Upgrade Suite:** `18/18 PASS`
- **V24 Identity & Institution Suite:** `18/18 PASS`
- **V23 Operational PostgreSQL Suite:** exit `0`
- **TypeScript (`npx tsc --noEmit`):** exit `0`
- **Production Build (`compile_applet`):** succeeded
- **Live HTTP Safety Probes:** `16/16 OK` (`GET /api/health` → `28.0.0-RC1`, `2026.28.0`, `cutoverPermitted: false`)

## Defects Fixed in V28
1. **`server/routes/backup.ts`:** Replaced lossy hardcoded V19 export with dynamic lossless V1–V28 export (306 keys incl. V20–V28), enforced mandatory SHA-256 verification on `/restore` (`422 CHECKSUM_MISMATCH`), preserved all collections on restore, upgraded `/test-restore` dry-run reporting.
2. **`server/routes/sync.ts` & `server/services/syncService.ts`:** Replaced 3 CommonJS `require()` calls with ES `import { syncEngine }`, enforced `belongsToTenant` across conflict/quarantine resolution and `applyMutation`, blocked cross-tenant entity collisions, normalized role checks via `normalizeServerRoleName`.
3. **`server/routes/billing.ts`:** Eliminated fake `CONFIRMED`/`PAID` initiate, fake `VERIFIED_SETTLED` verify, unsigned webhook acceptance, and hardcoded `12/12` reconciliation; guarded global `db.schoolProfile` mutation by `schoolId`; required auth + admin roles on Pesapal ops/reconcile/audit endpoints.
4. **`server/config/version.ts` & `server/routes/health.ts`:** Updated manifest to `28.0.0-RC1` / `2026.28.0`, protected `POST /api/health/self-heal` with admin auth.
5. **`server/services/providerRegistry.ts`:** Aligned `*_ENVIRONMENT`, `AIRTEL_CLIENT_*`, `AFRICASTALKING_*`, and `UNEB_API_KEY` env aliases while keeping honest `NOT_CONFIGURED` / `liveSettlementEnabled: false` status.
6. **`server/routes/v26Operations.ts`:** Added `'Academic Registrar'`, `'Vice Chancellor'`, and `'Deputy Headteacher'` to `ACAD_ADMIN_ROLES` so built-in Higher Ed and Secondary academic leaders are properly authorized.

## Live Data & Protected Institutions
- Pre-V28 SHA-256 (`data/backups/schoolsoul_db_pre_v28_backup.json`): `b89b7668c992a5c39022dc5133131b0bb01877eebe8978f0204b6bfbca0b0de4`
- Post-V28 SHA-256 (`data/schoolsoul_db.json`): `5b98aa707e7442be09ebb2f97e185625407fb90a6577ec0f722b36cc9b90efb0`
- Exact diff vs pre-V28 backup: `added: ["v28SchemaVersion", "v28MigrationHistory"]`, `removed: []`, `changedArrayCounts: {}`.
- Protected institutions verified intact and sector-locked: `school-acceptance-1796468424301` (`SECONDARY`, `sectorLocked: true`) and `demo-tenant-v20` (`SECONDARY`, `sectorLocked: true`).

## Honest Open Gates (NOT Claimed Complete)
- `cutoverPermitted: false` — remote managed PostgreSQL (`DATABASE_URL`) is unset/untested; `64` files / `974` JSON call sites remain outside V23–V27 repositories.
- `liveSettlementEnabled: false` — all 9 external payment/communication/reporting providers are `NOT_CONFIGURED`.
- `JWT_SECRET` uses development fallback in this sandbox and must be set to a high-entropy secret before deployment.
- Physical 2–3 device offline sync testing across flight-mode reconnection remains `REQUIRES_FIELD_TESTING`.
