# SCHOOLSOUL OS V28.0 — DEPLOYMENT REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Release Candidate:** `28.0.0-RC1` (`SS-V28-RC1-20261223`)  
**Schema Version:** `2026.28.0`  
**Release Channel:** `controlled-pilot-rc` (`freezeStatus: RC_HARDENING`)  
**Runtime Port:** `3000`

## Environment Verification
- **Development URL:** `https://ais-dev-ioqtaww2wrsgv5y3hif4v5-945644866497.europe-west2.run.app`
- **Shared Preview URL:** `https://ais-pre-ioqtaww2wrsgv5y3hif4v5-945644866497.europe-west2.run.app`
- **Build & Type Check:**
  - `npx tsc --noEmit` → exit `0`
  - `compile_applet` → **Build succeeded - the applet is compiled**
  - `restart_dev_server` → **Dev server restarted successfully**
- **Live Health & Readiness Probes (`http://127.0.0.1:3000`):**
  - `GET /api/health` → `200` (`version: 28.0.0-RC1`, `schemaVersion: 2026.28.0`, `cutoverPermitted: false`)
  - `GET /api/ready` → `200`
  - Total live HTTP safety probes: **`16/16 OK`**

## Current Environment Variable Presence (Values Never Exposed)
| Variable | Current State | Production Requirement |
| :--- | :--- | :--- |
| `NODE_ENV` | `SET` | `production` |
| `GEMINI_API_KEY` | `SET` | Keep server-side only |
| `JWT_SECRET` | `UNSET` | **REQUIRED:** high-entropy secret |
| `DATABASE_URL` | `UNSET` | **REQUIRED before PG cutover** |
| `STORAGE_ENGINE` | `UNSET` (JSON active) | Set `postgres` **only after** full migration & reconciliation |
| `APP_URL` | Managed preview | **REQUIRED:** canonical HTTPS URL |
| External Payment/SMS/WhatsApp/Email/EMIS Keys (9 providers) | `UNSET` (`NOT_CONFIGURED`) | Configure per active provider before enabling live settlement/delivery |

## Operational Notes
- **Dual Storage Engine State:** `JSON_OPERATIONAL_STORAGE (Active) + PostgreSQL 81-Table Schema (Cutover Gated)`.
- **No Destructive Startup Behavior:** Startup migrations (`runV28AdditiveMigrations`) are strictly additive, idempotent, and reversible.
- **No Runtime Dependency Bloat:** `package.json` was not polluted with local test packages (`@electric-sql/pglite` isolated in `/tmp/v22-pgtest`).
- **ESM Compatibility Fixed:** Eliminated remaining CommonJS `require()` calls in `server/routes/sync.ts`.

## Pre-Production Deployment Checklist (Open Gates)
1. Provision a high-entropy `JWT_SECRET` and HTTPS `APP_URL`.
2. Provision managed PostgreSQL (`DATABASE_URL`), apply the 81-table schema (`76` `FORCE RLS`), complete migration of remaining `64` JSON-accessing files (`974` call sites), and verify fail-closed staging cutover before setting `STORAGE_ENGINE=postgres`.
3. Provision encrypted, scheduled off-host backups and test cloud restore drills.
4. Configure and sandbox-verify real credentials for payment, SMS/WhatsApp/Email, and UNEB/EMIS providers before flipping `liveSettlementEnabled` from `false`.
5. Complete physical 2–3 device offline synchronization field testing across flight-mode reconnection.
