# SCHOOLSOUL OS V28.0 — TEST EVIDENCE REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Release Candidate:** `28.0.0-RC1` (`SS-V28-RC1-20261223`)  
**Schema Version:** `2026.28.0`  
**Verification Mode:** Isolated test data (`SCHOOLSOUL_DATA_DIR` temp copy + in-memory PGlite) — zero mutation to protected production tenants

## Automated Test Suite Results
| Suite / Check | Result | Exit Status | Notes |
| :--- | :--- | :--- | :--- |
| `tests/verifyV28ReleaseCandidateSuite.ts` | **20/20 PASSED, 0 FAILED** | `0` | Covers manifest, backup lossless export & tamper reject, sync tenant isolation, billing guards, RBAC, AI PII minimization, PG fail-closed 503 |
| `tests/verifyV27IntelligenceAutomationSuite.ts` | **19/19 PASSED** | `0` | Full intelligence, automation, safeguarding, and human-confirmation regression |
| `tests/verifyV26AcademicFinanceSuite.ts` | **18/18 PASS** | `0` | Academic lifecycle, exams, timetabling, GPA/standing, institutional finance |
| `tests/verifyV25MarketUpgradeSuite.ts` | **18/18 PASS** | `0` | Daily operations, communications, and three-sector administration |
| `tests/verifyV24IdentityInstitutionPostgresSuite.ts` | **18/18 PASS** | `0` | Identity, onboarding verification gate, sector lock, PG repositories |
| `tests/verifyV23OperationalPostgresSuite.ts` | **PASS** | `0` | Operational PostgreSQL repository and transaction controls |
| TypeScript (`npx tsc --noEmit`) | **PASS** | `0` | Zero type errors after `backup.ts` and V28 suite typing fixes |
| Production Build (`compile_applet`) | **SUCCEEDED** | `0` | Applet compiled cleanly |
| Server Restart (`restart_dev_server`) | **SUCCEEDED** | `0` | Running on port `3000` |

## Live HTTP Probe Evidence (`http://127.0.0.1:3000` — `16/16 OK`)
| Endpoint | Method | Observed Status / Payload |
| :--- | :--- | :--- |
| `/api/health` | `GET` | `200` (`v=28.0.0-RC1`, `schema=2026.28.0`, `cutover=false`) |
| `/api/ready` | `GET` | `200` |
| `/api/health/self-heal` | `POST` | `401` (auth enforced) |
| `/api/v28/manifest` | `GET` | `401` (auth enforced) |
| `/api/v28/readiness` | `GET` | `401` (auth enforced) |
| `/api/v28/backup/isolated-verify` | `POST` | `401` (auth enforced) |
| `/api/v28/workflows/status` | `GET` | `401` (auth enforced) |
| `/api/v27/assistant/audit` | `GET` | `401` (auth enforced) |
| `/api/v26/finance/statements` | `GET` | `401` (auth enforced) |
| `/api/v25/communications` | `GET` | `401` (auth enforced) |
| `/api/backup/export` | `GET` | `401` (auth enforced) |
| `/api/backup/restore` | `POST` | `401` (auth enforced) |
| `/api/sync/operations` | `GET` | `401` (auth enforced) |
| `/api/billing/pesapal/audit-logs` | `GET` | `401` (auth enforced) |
| `/api/billing/pesapal/register-ipn` | `POST` | `401` (auth enforced) |
| `/api/billing/payments/webhook/pesapal` | `POST` | `400` (unsigned/invalid request rejected) |

## Real Defects Caught & Resolved During Verification
1. `v26Operations.ts`: `ACAD_ADMIN_ROLES` was missing `'Academic Registrar'`, `'Vice Chancellor'`, and `'Deputy Headteacher'` — caught by V28 E2E suite, fixed, and re-verified (`20/20`).
2. `backup.ts` return type annotation (`Record<string, any>`) and `minimizePromptContext` argument type in V28 suite — caught by `npx tsc --noEmit`, fixed, and re-verified (`exit 0`).
3. V27 first regression pass surfaced `18/19` solely due to expected additive V28 marker keys (`v28SchemaVersion`, `v28MigrationHistory`) — confirmed exact zero-loss diff (`removed: []`, `changed: {}`), re-ran V27 (`19/19 PASSED`).

## Live Data Integrity Proof
- **Pre-V28 backup hash:** `b89b7668c992a5c39022dc5133131b0bb01877eebe8978f0204b6bfbca0b0de4`
- **Post-V28 live DB hash:** `5b98aa707e7442be09ebb2f97e185625407fb90a6577ec0f722b36cc9b90efb0`
- **Exact diff:** `added: ["v28SchemaVersion", "v28MigrationHistory"]`, `removed: []`, `changed: {}`
- **Protected tenants:** `school-acceptance-1796468424301` and `demo-tenant-v20` confirmed preserved and sector-locked.

## Explicitly Untested Outside This Sandbox
- Remote managed PostgreSQL connectivity, failover, and live RLS enforcement.
- Live external payment gateway settlement and webhook callbacks (9/9 providers `NOT_CONFIGURED`).
- Live SMS, WhatsApp, Email, and UNEB/EMIS API delivery.
- Physical 2–3 device offline flight-mode synchronization (`REQUIRES_FIELD_TESTING`).
