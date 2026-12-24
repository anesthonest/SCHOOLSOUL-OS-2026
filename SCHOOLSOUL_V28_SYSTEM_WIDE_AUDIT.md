# SCHOOLSOUL OS V28.0 — SYSTEM-WIDE AUDIT

**Developer:** VINEXSAH TECHNOLOGIES  
**Milestone:** V28.0 Release Candidate 1 (`2026.28.0`)  
**Previous Baseline:** V27.0 (`2026.27.0`)  
**Audit Date:** 2026-12-23  
**Active Storage Engine:** `JSON_OPERATIONAL_STORAGE` (`DATABASE_URL` unset; `cutoverPermitted: false`)

## 1. Pre-V28 Backups & Protected Institutions

| Artifact | Path | SHA-256 |
|---|---|---|
| Live JSON DB (pre-V28) | `data/schoolsoul_db.json` | `b89b7668c992a5c39022dc5133131b0bb01877eebe8978f0204b6bfbca0b0de4` |
| Verified DB Backup | `data/backups/schoolsoul_db_pre_v28_backup.json` | `b89b7668c992a5c39022dc5133131b0bb01877eebe8978f0204b6bfbca0b0de4` |
| Verified Source Backup | `data/backups/src_pre_v28_backup.tar.gz` | `11718f77c017b505ec5c7b4f0023fd24f2daebbd04b8339b21031ea0a16d1725` |

Protected institutions verified intact and excluded from all test writes:
- **St. Jude International Academy & Technical Institute:** `school-acceptance-1796468424301` (`SECONDARY`, `sectorLocked: true`, `PROVISIONED_ACTIVE`)
- **St. Jude International Academy (DEMO):** `demo-tenant-v20` (`SECONDARY`, `sectorLocked: true`)

## 2. Live Database Inventory (Measured Pre-V28)

- Top-level keys in `data/schoolsoul_db.json`: **304**
- Core counts: `students: 571`, `guardians: 155`, `admissions: 1`, `users: 115`, `roles: 22`, `staff: 39`, `schoolClasses: 15`, `subjects: 23`, `aLevelCombinations: 4`, `studentAttendance: 1009`, `timetableSlots: 30`, `assessments: 6`, `markSheets: 15`, `studentMarks: 300`, `reportCards: 75`, `feeStructures: 3`, `studentFeeAccounts: 398`, `paymentRecords: 386`, `feeReceipts: 180`, `v15SafeguardingCases: 2`, `auditLogs: 697`.
- JSON access footprint (`server.ts` + `server/{routes,middleware,services,db,config}`, excl. tests): **115** scoped files, **64** files with JSON access, **586** `readServerDB(`, **388** `writeServerDB(`, **974** total call sites.
- PostgreSQL relational schema: **81 tables** (5 global + 76 `FORCE ROW LEVEL SECURITY`).

## 3. Environment & External Provider Audit (Presence Only — Zero Secret Values Logged)

| Variable | State | Notes |
|---|---|---|
| `DATABASE_URL` | `UNSET` | Managed PostgreSQL not connected |
| `STORAGE_ENGINE` | `UNSET` | Defaults to JSON operational storage |
| `GEMINI_API_KEY` | `SET` | Used server-side via `@google/genai` Interactions API (`store: false`) |
| `JWT_SECRET` | `UNSET` | Uses fallback; MUST be set to high-entropy secret in production |
| `PESAPAL_CONSUMER_KEY` / `PESAPAL_CONSUMER_SECRET` | `UNSET` | `NOT_CONFIGURED` |
| `MTN_MOMO_API_KEY` | `UNSET` | `NOT_CONFIGURED` |
| `AIRTEL_CLIENT_ID` / `AIRTEL_MONEY_CLIENT_ID` | `UNSET` | `NOT_CONFIGURED` |
| `FLUTTERWAVE_SECRET_KEY` | `UNSET` | `NOT_CONFIGURED` (disabled for primary release) |
| `AFRICASTALKING_API_KEY` / `AT_API_KEY` | `UNSET` | `NOT_CONFIGURED` |
| `WHATSAPP_ACCESS_TOKEN` | `UNSET` | `NOT_CONFIGURED` |
| `SMTP_HOST` | `UNSET` | `NOT_CONFIGURED` |
| `UNEB_API_KEY` | `UNSET` | `NOT_CONFIGURED` |

## 4. Module Status Classification

Taxonomy: `COMPLETE_AND_VERIFIED` | `COMPLETE_BUT_NOT_PRODUCTION_VERIFIED` | `INCOMPLETE` | `BROKEN` | `NOT_IMPLEMENTED` | `EXTERNAL_DEPENDENCY` | `REQUIRES_FIELD_TESTING`

| Module / Capability | Pre-V28 Status | Post-V28 Target | Evidence / Notes |
|---|---|---|---|
| Three-sector architecture & sector locks | `COMPLETE_AND_VERIFIED` | `COMPLETE_AND_VERIFIED` | Primary, Secondary, Higher Ed/TVET strictly locked |
| Student administration, guardians, QR IDs | `COMPLETE_AND_VERIFIED` | `COMPLETE_AND_VERIFIED` | 571 live records preserved; E2E tested |
| Academic ops, exams, approval SoD, transcripts | `COMPLETE_AND_VERIFIED` | `COMPLETE_AND_VERIFIED` | V26 18/18 verified; draft publish blocked |
| Double-entry accounting & financial reporting | `COMPLETE_AND_VERIFIED` | `COMPLETE_AND_VERIFIED` | Trial balance, BS, CF balanced; school-fee vs SaaS separated |
| V27 AI intelligence, early warning & automation | `COMPLETE_AND_VERIFIED` | `COMPLETE_AND_VERIFIED` | V27 19/19 verified; PII minimization, `403` autonomous block |
| Backup export / verify / restore / dry-run | `BROKEN` | `COMPLETE_AND_VERIFIED` | Fixed in V28 (was omitting V20–V27 keys & skipping SHA-256 check on restore) |
| Offline sync `/api/sync/operations` & conflict engine | `BROKEN` | `COMPLETE_BUT_NOT_PRODUCTION_VERIFIED` | Fixed in V28 (ESM `require()` crash, cross-tenant conflict/quarantine bugs, role norm); physical multi-device still `REQUIRES_FIELD_TESTING` |
| Subscription billing & verification endpoints | `BROKEN` | `COMPLETE_BUT_NOT_PRODUCTION_VERIFIED` | Fixed in V28 (fake `CONFIRMED`/`VERIFIED_SETTLED`/`ALL_MATCHED_CLEAN`, global `schoolProfile` mutation, missing auth on Pesapal ops) |
| Release manifest & `/api/health` version | `INCOMPLETE` | `COMPLETE_AND_VERIFIED` | Fixed in V28 (`28.0.0-RC1`, `2026.28.0`; `POST /api/health/self-heal` auth-gated) |
| Provider registry env var alignment | `INCOMPLETE` | `COMPLETE_AND_VERIFIED` | Fixed in V28 (supports `*_ENVIRONMENT` & `AFRICASTALKING_*` aliases) |
| Managed PostgreSQL remote cutover | `EXTERNAL_DEPENDENCY` | `EXTERNAL_DEPENDENCY` | Local PGlite verified (81 tables); remote DB untested; `DATABASE_URL` unset |
| Live MTN MoMo / Airtel / Pesapal / Bank settlement | `EXTERNAL_DEPENDENCY` | `EXTERNAL_DEPENDENCY` | Merchant credentials & callbacks required |
| Live SMS / WhatsApp / Email / USSD / EMIS | `EXTERNAL_DEPENDENCY` | `EXTERNAL_DEPENDENCY` | Provider credentials & telco binding required |
| Physical 2–3 device offline sync field test | `REQUIRES_FIELD_TESTING` | `REQUIRES_FIELD_TESTING` | Protocol documented in `SCHOOLSOUL_V28_OFFLINE_AND_SYNC_REPORT.md` |

## 5. Detailed Findings (All 8 Required Fields for Every Broken/Incomplete Item)

### D-01: Lossy Backup Export & Unverified Restore (`server/routes/backup.ts`)
- **Affected module:** Backup & Disaster Recovery (`/api/backup/*`)
- **Severity:** CRITICAL
- **Evidence:** Export hardcoded `version: '5.0.0'` and omitted ~130 of 304 keys (all V20–V27 collections, `timetableSlots`, `feeReceipts`, `nurseryCompetencies`, `dormitories`, `exeatPasses`, `communicationMessages`, `accountingEntries`). Restore silently discarded those keys and never rejected mismatched `sha256Checksum`.
- **Root cause:** Manual hardcoded collection list never updated after V19; missing checksum gate before `writeServerDB`.
- **Impact:** Data loss on restore; tampered backup acceptance.
- **Required fix:** Dynamic full-DB collection export (all V1–V28 keys), mandatory SHA-256 verification (`422 CHECKSUM_MISMATCH`) on `/restore`, preserve all keys on `/restore`, full V1–V28 integrity check on `/test-restore` (non-mutating by default for dry-run).
- **Responsible phase:** V28 Phase 1 Core Hardening
- **Verification method:** `tests/verifyV28ReleaseCandidateSuite.ts` (tampered checksum -> `422`, round-trip V1–V28 keys preserved).

### D-02: ESM `require()` Runtime Crash & Cross-Tenant Sync Resolution (`server/routes/sync.ts`, `server/services/syncService.ts`)
- **Affected module:** Offline Sync Engine (`/api/sync/operations`, `/api/sync/conflicts/*`, `/api/sync/quarantined/*`)
- **Severity:** CRITICAL
- **Evidence:** CommonJS `require('../services/syncService')` at lines 404, 457, 484 under ESM `"type": "module"`. Missing `belongsToTenant` checks on `resolve-all`, `quarantined/:id/resolve`, `quarantined/resolve-all`, `resolveConflict`, and `applyMutation`. Unnormalized role checks in `verifyOperationPermission`.
- **Root cause:** Legacy V5 sync code not updated during V17–V27 ESM and multi-tenant hardening.
- **Impact:** Potential runtime crash on sync operations; cross-tenant conflict/record mutation.
- **Required fix:** Top-level ES `import { syncEngine }`, strict tenant filtering on every conflict/quarantine/mutation lookup, normalized role checks via `normalizeServerRoleName`, preserve version conflict quarantine without overwriting newer records.
- **Responsible phase:** V28 Phase 1 Core Hardening
- **Verification method:** `tests/verifyV28ReleaseCandidateSuite.ts` (ESM call succeeds, cross-tenant blocked, stale op quarantined, duplicate op idempotent).

### D-03: Billing Fake Verification, Global Profile Mutation & Missing Auth (`server/routes/billing.ts`)
- **Affected module:** SaaS Billing & Payment Routes (`/api/billing/*`)
- **Severity:** CRITICAL
- **Evidence:** `payments/initiate` marked non-sandbox orders `CONFIRMED`/`PAID` immediately and trusted client `schoolId`; `payments/verify` always returned `verified: true`; `payments/webhook/:provider` ignored signature and returned `verified: true`; `reconciliation` returned hardcoded `12/12`; `recordAuthoritativeSettlement` mutated global `db.schoolProfile` regardless of tenant; Pesapal admin ops lacked `requireAuth`.
- **Root cause:** Early prototype scaffolding left in place alongside real provider services.
- **Impact:** Unverified revenue/subscription activation, cross-tenant subscription corruption, unauthorized access to Pesapal admin endpoints.
- **Required fix:** Tenant-scope `payments/initiate` to authenticated school with honest `PENDING_VERIFICATION` status; verify real stored record / return `422`/`503` on unverified `verify` and unsigned webhooks; compute real reconciliation counts from `db.paymentRecords`; guard global `schoolProfile` update to matching `schoolId`; require auth + admin roles on Pesapal ops/reconcile/audit endpoints.
- **Responsible phase:** V28 Phase 1 Core Hardening
- **Verification method:** `tests/verifyV28ReleaseCandidateSuite.ts` + HTTP unauthenticated `401` probe.

### D-04: Stale V6 Release Manifest & Unauthenticated Self-Heal (`server/config/version.ts`, `server/routes/health.ts`)
- **Affected module:** Versioning & Health Probes
- **Severity:** MEDIUM
- **Evidence:** `version.ts` reported `6.0.0-RELEASE-CANDIDATE` / `2026.6.0`; `POST /api/health/self-heal` lacked authentication.
- **Root cause:** Version manifest never bumped past V6.
- **Impact:** Misleading deployment version reporting; unauthenticated trigger of cache/queue repair endpoint.
- **Required fix:** Export `SCHOOLSOUL_V28_MANIFEST` (`28.0.0-RC1`, `2026.28.0`, retaining V6 alias for backward compatibility), update `/api/health` to surface V28 manifest, protect `POST /api/health/self-heal` with `requireAuth` + admin role check.
- **Responsible phase:** V28 Phase 1 Core Hardening
- **Verification method:** Live `/api/health` probe + unauthenticated `401` on `POST /api/health/self-heal`.

### D-05: Provider Registry Environment Alias Drift (`server/services/providerRegistry.ts`)
- **Affected module:** External Provider Registry
- **Severity:** LOW
- **Evidence:** Checked `MTN_MOMO_ENV`/`AIRTEL_MONEY_ENV`/`PESAPAL_ENV`/`AT_API_KEY` without checking `*_ENVIRONMENT` / `AFRICASTALKING_API_KEY` used elsewhere.
- **Root cause:** Parallel naming conventions across milestones.
- **Impact:** False `sandboxFlag` or `NOT_CONFIGURED` status if standard alias env vars are set in production.
- **Required fix:** Check both aliases consistently while never falsely asserting `LIVE_VERIFIED`.
- **Responsible phase:** V28 Phase 1 Core Hardening
- **Verification method:** Verified in `GET /api/v28/manifest` and V28 suite.

### D-06: Remaining JSON Operational Call Sites (`586` reads / `388` writes across `64` files)
- **Affected module:** Legacy Operational Routes (pre-V23 modules)
- **Severity:** HIGH (Production Cutover Blocker)
- **Evidence:** Static grep shows 974 JSON call sites still active in `server/` while `DATABASE_URL` is unset.
- **Root cause:** Incremental V23–V27 migration strategy preserved JSON runtime stability while adding PostgreSQL repositories for 81 tables.
- **Impact:** Multi-instance horizontal scaling and managed PostgreSQL cutover remain disabled (`cutoverPermitted: false`).
- **Required fix:** Execute remote PostgreSQL provisioning + staged repository cutover per `SCHOOLSOUL_V28_POSTGRES_MIGRATION_REPORT.md`.
- **Responsible phase:** Post-RC1 Production Cutover
- **Verification method:** `cutoverPermitted` gate evaluates `false` until zero unmigrated write paths and remote DB verified.

### D-07: External Payment, Communication & National Reporting Credentials Unset
- **Affected module:** MTN MoMo, Airtel Money, Pesapal, Bank, SMS, WhatsApp, Email, USSD, EMIS
- **Severity:** HIGH (External Pilot Blocker)
- **Evidence:** All 9 external providers report `NOT_CONFIGURED` in current runtime env.
- **Root cause:** Live vendor accounts/keys are external institutional dependencies.
- **Impact:** Live settlement and real outbound SMS/WhatsApp/Email delivery cannot execute yet; honest queuing (`PROVIDER_NOT_CONFIGURED`) is active.
- **Required fix:** Supply merchant/gateway credentials and execute real sandbox → live verification tests.
- **Responsible phase:** External Deployment Onboarding
- **Verification method:** Provider registry strictly reports `NOT_CONFIGURED` / `liveSettlementEnabled: false`.

### D-08: Physical Multi-Device Offline Sync Field Test Pending
- **Affected module:** Client PWA Offline Queue & Conflict Recovery
- **Severity:** MEDIUM (Controlled Pilot Validation)
- **Evidence:** Server-side sync API tested in isolation; physical Android/iOS/desktop multi-device flight-mode reconnection has not been performed in this cloud container.
- **Root cause:** Containerized environment lacks physical field devices.
- **Impact:** Real-world IndexedDB persistence across OS kills, low-bandwidth retries, and clock skew remain `REQUIRES_FIELD_TESTING`.
- **Required fix:** Execute the 2/3-device protocol in `SCHOOLSOUL_V28_OFFLINE_AND_SYNC_REPORT.md` during controlled pilot.
- **Responsible phase:** Controlled Pilot Field Test
- **Verification method:** Signed field test evidence log before general availability.
