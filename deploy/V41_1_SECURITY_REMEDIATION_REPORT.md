# SchoolSoul OS V41.1 — Security Remediation Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Application:** SchoolSoul OS  
**Release:** `41.1.0-STABILISATION` (`SS-V41.1-STAB-20261227`)  
**Date:** `2026-12-27`

---

## 1. Dependency Vulnerability Remediation (`npm audit --omit=dev`)

| Severity | Pre-V41.1 Baseline | Post-V41.1 (`--omit=dev`) | Post-V41.1 (Full Audit) |
|---|---:|---:|---:|
| Critical | `3` | **`0`** | **`0`** |
| High | `3` | **`0`** | **`0`** |
| Moderate | `8` | **`4`** | **`4`** |
| Low / Info | `0` | `0` | `0` |
| **Total** | **`14`** | **`4`** | **`4`** |

### Patched & Verified Installed Versions (`node_modules/` + `package-lock.json` Synced)
| Package | Pre-V41.1 Version | Post-V41.1 Version | Original Severity |
|---|---|---|---|
| `vite` | `6.4.3` | **`6.4.6`** | Critical |
| `cross-spawn` | `7.0.6` | **`7.1.2`** | Critical |
| `proxy-addr` | `2.0.7` | **`2.0.8`** | Critical |
| `express` | `4.22.2` | **`4.22.3`** | Direct parent upgrade |
| `body-parser` | `1.20.6` | **`1.20.9`** | High |
| `source-map-js` | `1.2.1` | **`1.3.0`** | High |
| `ws` | `8.21.1` | **`8.23.4`** | High |
| `qs` | `6.15.3` | **`6.17.2`** | Moderate |
| `terser` | `5.51.2` | **`5.51.4`** | Moderate |
| `protobufjs` | `7.6.5` | **`7.6.6`** | Moderate |
| `semver` (`@babel/*`) | `6.3.1` | **`6.3.2`** | Moderate |
| `semver` (`jsonwebtoken`) | `7.8.5` | **`7.8.6`** | Moderate |

> **Lockfile Note:** Running `npm install --package-lock-only` was critical. Prior to that step, `package-lock.json` still pinned old vulnerable versions even after `node_modules/` updated, which would have broken `npm ci` builds on Render.

### Remaining Residual Advisories (`4` Moderate — Build-Time Only)
All 4 remaining moderate entries trace to a single build-time chain: `vite-plugin-pwa@2.0.0` → `workbox-build@7.4.1` → `glob@11.1.0` → `minimatch@10.2.6`. `npm audit` offers only a major downgrade (`vite-plugin-pwa@1.1.0`). These packages are NOT executed at runtime on user HTTP requests in production; the downgrade was intentionally avoided to preserve PWA v2 service-worker generation.

---

## 2. `APP_URL` Development Fallback Leak Removal & Payment Fail-Closed Guards

- **Vulnerability:** Live Render (`29.0.0-RC1`) `GET /api/payments/pesapal/health` leaked a hardcoded development preview URL (`https://ais-dev-ioqtaww2wrsgv5y3hif4v5-945644866497.europe-west2.run.app/...`) via `pesapalService.ts`.
- **Remediation:**
  1. `resolveTrustedAppBaseUrl()` in `server/config/environmentValidator.ts` rejects `ais-dev-*`, `*.run.app`, `localhost`, `127.0.0.1`, `0.0.0.0`, `::1`, `*.local`, and plain `http://` when `NODE_ENV=production`.
  2. `server/services/pesapalService.ts` sets `callbackUrl` and `ipnUrl` to `''` when no trusted host URL is configured.
  3. `pesapalProvider.submitOrder()` now fails closed with an explicit error if `callbackUrl` is empty instead of sending a blank `callback_url`. (`registerIPN()` already fails closed when `targetUrl` is empty.)
  4. `server/routes/health.ts` redacts `ipnUrl`, `ipnId`, `consumerKeyMasked`, `lastError`, and `baseUrl` on `/payments/pesapal/health` and `/billing/pesapal/health` for unauthenticated/non-admin callers and strips raw `err.message` on errors.
- **Verified (`23/23` checks passing):**
  - `NODE_ENV=production APP_URL=https://ais-dev-...run.app` → `resolveTrustedAppBaseUrl` returns `{ valid: false, url: null }` and `pesapalProvider.getConfig().ipnUrl === ''`.
  - `NODE_ENV=production APP_URL=http://schoolsoul-os.onrender.com` → rejected (`valid: false`).
  - `NODE_ENV=production APP_URL=http://localhost:3000` → rejected (`valid: false`).
  - `NODE_ENV=production APP_URL=https://schoolsoul-os.onrender.com/` → accepted (`https://schoolsoul-os.onrender.com`).
  - Unauthenticated `/payments/pesapal/health` returns only `["environment","paymentsEnabled","credentialsConfigured","ipnConfigured","status"]`.
  - `submitOrder` throws when `callbackUrl` is empty.
- **Deployment Caveat:** This fix is verified in V41.1 source code and is **NOT yet deployed** to live Render (`https://schoolsoul-os.onrender.com/`).

---

## 3. Production Security Headers & Proxy Trust

`app.set('trust proxy', 1)` is configured in `server.ts` so Express accurately reads `x-forwarded-proto` and client IPs behind Render's TLS proxy. `applySecurityHeaders()` in `server/middleware/authMiddleware.ts` emits:

| Header | Value / Verification |
|---|---|
| `Content-Security-Policy` | Enforced (`SCHOOLSOUL_CSP_POLICY`): preserves QR camera (`media-src 'self' data: blob:`), uploads (`img-src 'self' data: blob: https:`), PWA (`worker-src 'self' blob:`), Google Fonts, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'self'`. |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` (on production/HTTPS) |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `SAMEORIGIN` |
| `Referrer-Policy` | Preserved strict policy |
| `Cross-Origin-Opener-Policy` | `same-origin-allow-popups` |
| `X-Permitted-Cross-Domain-Policies` | `none` |
| `Permissions-Policy` | `camera=(self), microphone=(self), geolocation=()` |

> **CSP Note:** `script-src 'self' 'unsafe-inline'` is retained temporarily to support the existing inline WebSocket-suppression `<script>` in `index.html`. Nonce-based CSP is a recommended future hardening step.

---

## 4. Tenant & Sector Isolation Security Fixes

- **Fixed cross-tenant sector leakage** (`server/services/sectorResolution.ts`): legacy `db.settings` sector fallback no longer bleeds `SECONDARY` onto unrelated PostgreSQL-only tenants.
- **Fixed PostgreSQL-first sector resolution** (`server/routes/v27Operations.ts`): `early-warning/evaluate`, `finance/ask`, and `assistant/query` now read `ss_institutions.operating_sector` from PostgreSQL before falling back to legacy JSON, preserving strict `403` cross-sector blocking.
- **Verified:** `FORCE RLS` under non-superuser `schoolsoul_app_runtime` (`NOBYPASSRLS`) passed across `V25`, `V26`, `V27`, `V33`, `V36`, with `0` cross-tenant rows visible.

---

## 5. Remaining Owner Security Actions

1. Set a valid HTTPS `APP_URL` (e.g., `https://schoolsoul-os.onrender.com`) on Render before enabling any webhook/callback integration.
2. Confirm `PAYMENTS_ENABLED=false` stays set until staging payment certification is completed.
3. Deploy V41.1 to an **isolated staging service first** before updating live Render production.
4. Keep backups off-site in real S3-compatible storage (current `ResilientCloudStorageProvider` is in-memory only; `s3BackupAdapter.ts` awaits credentials).
