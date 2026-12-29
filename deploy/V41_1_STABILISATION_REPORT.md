# SchoolSoul OS V41.1 — Stabilisation Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Application:** SchoolSoul OS  
**Target Release:** `41.1.0-STABILISATION` (`SS-V41.1-STAB-20261227`)  
**Previous Public Baseline:** `29.0.0-RC1` (Live on `https://schoolsoul-os.onrender.com/`, not yet updated with V41.1)  
**Development Baseline:** V41.0  
**Date:** `2026-12-27`  
**Classification:** **`INTERNAL TESTING READY`** (NOT deployed to Render; managed PostgreSQL NOT yet connected)

---

## 1. Executive Summary

V41.1 stabilises the existing SchoolSoul OS codebase without redesigning the UI, removing modules, or adding new readiness dashboards. All original dark-and-gold branding, three-sector Mother System architecture (`PRIMARY`, `SECONDARY`, `HIGHER_EDUCATION`), QR Community, School Market, academic management, finance/payments ledgers, offline-first support, and RBAC protections are preserved intact.

Key outcomes verified in this workspace:
- **Production dependency advisories reduced from `14` (`3` critical, `3` high, `8` moderate) to `4` (`0` critical, `0` high, `4` moderate build-time only)** and `package-lock.json` synchronised with installed patched versions.
- **Hardcoded preview/dev `APP_URL` fallback removed** from Pesapal callback/IPN resolution; unauthenticated health responses redact sensitive fields; `submitOrder` fails closed without a trusted `callback_url`.
- **Production security headers hardened** (`Content-Security-Policy`, `Strict-Transport-Security`, `Cross-Origin-Opener-Policy`, `X-Permitted-Cross-Domain-Policies`, scoped `Permissions-Policy`) plus `app.set('trust proxy', 1)` for Render TLS termination.
- **Authoritative release metadata unified** in `server/config/version.ts` derived directly from `server/db/relational/v306MigrationRegistry.ts`.
- **Entry frontend bundle reduced by `83.7%` raw (`83.3%` gzip)** via route-level `React.lazy()` + `<Suspense>` and vendor chunk splitting (`9,400.74 kB` → `1,531.42 kB` raw; `1,612.14 kB` → `268.75 kB` gzip).
- **All 6 legacy HTTP `409` cross-tenant sector failures resolved** plus **2 newly uncovered V27 PostgreSQL-only sector lookup `500` errors fixed** — yielding `18/18` (V25), `18/18` (V26), and `19/19` (V27) passing.

---

## 2. Modified Files & Root-Cause Rationale

| File | Change Summary |
|---|---|
| `package.json`, `package-lock.json` | Bumped `express` → `^4.22.3`, `vite` → `^6.4.6`; added same-major `overrides` for `proxy-addr@2.0.8`, `body-parser@1.20.9`, `ws@8.23.4`, `cross-spawn@7.1.2`, `source-map-js@1.3.0`, `qs@6.17.2`, `terser@5.51.4`, `protobufjs@7.6.6`, `@babel/*` `semver@6.3.2`, `jsonwebtoken` `semver@7.8.6`; ran `npm install --package-lock-only` so `npm ci` deploys on Render match patched versions. |
| `server/config/environmentValidator.ts` | Added `resolveTrustedAppBaseUrl(env)` rejecting `ais-dev-*`, `*.run.app`, `localhost`, loopback, `.local`, and non-HTTPS schemes when `NODE_ENV=production`; updated `validateEnvironment()`. |
| `server/services/pesapalService.ts` | Replaced hardcoded dev-preview fallback with `resolveTrustedAppBaseUrl()`; defaults `callbackUrl`/`ipnUrl` to `''` when unset/untrusted; added fail-closed guard in `submitOrder()` refusing to send an empty `callback_url`. |
| `server/routes/health.ts` | Surfaced authoritative `relationalSchemaVersion`, `migrationCount`, `expectedPostgresTables`, `expectedForceRlsTables` from `SCHOOLSOUL_RELEASE_MANIFEST`; redacted `ipnUrl`, `ipnId`, `consumerKeyMasked`, `lastError`, and `baseUrl` on `/payments/pesapal/health` & `/billing/pesapal/health` for unauthenticated/non-admin callers; removed raw `err.message` leakage. |
| `server/config/version.ts` | Consolidated `SCHOOLSOUL_RELEASE_MANIFEST` (`41.1.0-STABILISATION`, `schemaVersion: '2026.9.0'`, `relationalSchemaVersion: '2026.30.6'`, `postgresTables: 98`, `postgresForceRlsTables: 92`, `migrationCount: 8`, `cutoverPermitted: false`, `liveSettlementEnabled: false`) pulling directly from `v306MigrationRegistry.ts`. Preserved backward-compatible aliases (`SCHOOLSOUL_V29_MANIFEST`, `SCHOOLSOUL_V28_MANIFEST`, `SCHOOLSOUL_V6_MANIFEST`). |
| `server/middleware/authMiddleware.ts` | Exported `SCHOOLSOUL_CSP_POLICY` preserving QR camera (`media-src`), uploads (`img-src`), PWA service worker (`worker-src`), and Google Fonts; hardened `applySecurityHeaders()` with CSP, COOP, `X-Permitted-Cross-Domain-Policies: none`, tighter `Permissions-Policy`, and production/HTTPS `HSTS`. |
| `server.ts` | Added `app.set('trust proxy', 1);` immediately after Express instantiation for accurate protocol/IP resolution behind Render's reverse proxy. |
| `server/services/sectorResolution.ts` | Fixed cross-tenant bug in `resolveAuthoritativeSectorStrict()`: scoped the legacy `db.settings` sector fallback strictly to `(!schoolId || !db?.schoolProfile?.id || db.schoolProfile.id === schoolId)`. Previously, global `db.settings` (`SECONDARY`) leaked onto PostgreSQL-only `PRIMARY` and `HIGHER_EDUCATION` tenants, triggering false HTTP `409 SECTOR_FIELD_CONFLICT`. |
| `server/routes/v27Operations.ts` | Added `resolveTenantSectorPgFirst(exec, db, schoolId)` checking PostgreSQL `ss_institutions.operating_sector` before legacy JSON fallback (fixing HTTP `500` errors on `V27-11` `/api/v27/assistant/query` and `V27-15` `/api/v27/finance/ask` for PostgreSQL-only tenants). Typed return strictly as `'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION'`. |
| `vite.config.ts` | Added `build.rollupOptions.output.manualChunks` splitting `vendor-react`, `vendor-icons`, `vendor-motion`, `vendor-pdf`, `vendor-qr`, and `vendor-dexie`. |
| `src/App.tsx` | Converted secondary page imports to `React.lazy()` wrapped in `<Suspense>` (including unauthenticated `PesapalCallbackPage` and `CredentialVerifyPage`) while keeping core providers, `AppLayout`, `Login`, `SchoolSetupWizard`, and `Dashboard` eager. |

---

## 3. Frontend Bundle Optimisation (Before vs After)

| Metric | Pre-V41.1 Baseline | Post-V41.1 Verified | Change |
|---|---:|---:|---:|
| Main Entry JS (`dist/assets/index-*.js`) raw | `9,400.74 kB` | `1,531.42 kB` | **-83.7%** |
| Main Entry JS gzip | `1,612.14 kB` | `268.75 kB` | **-83.3%** |
| Total JS Chunks Emitted (`dist/assets/*.js`) | `1` monolithic entry | `173` split chunks | Route-level splitting |
| Server Bundle (`dist/server.cjs`) | `2.9 mb` (`697 ms`) | `2.9 mb` (`532 ms`) | Preserved |
| Vite Production Build Time | `30.76 s` | `32.78 s` | +2.02 s (chunking + PWA) |
| PWA Precache | `generateSW` | `190 entries (9799.97 KiB)` | Preserved |

Notable cacheable vendor chunks:
- `vendor-pdf`: `430.78 kB` (`178.18 kB` gzip) — loaded on demand for PDF generation
- `vendor-react`: `396.84 kB` (`118.86 kB` gzip)
- `vendor-motion`: `131.37 kB` (`43.68 kB` gzip)
- `vendor-qr`: `130.34 kB` (`47.30 kB` gzip)
- `vendor-dexie`: `99.55 kB` (`32.57 kB` gzip)
- `vendor-icons`: `91.40 kB` (`17.98 kB` gzip)

*(Note: `dist/assets/index-*.js` still exceeds Vite's default `500 kB` warning threshold because core shell, `Dashboard`, `Login`, `SchoolSetupWizard`, and shared context/services remain eager. Further splitting is optional post-V41.1.)*

---

## 4. Legacy Cross-Tenant HTTP `409` Resolution

All 6 historical `409` failures (`V25-PRIM-01`, `V26-PRIM-01`, `V26-HE-01`, `V26-TRN-01`, `V26-TVET-01`, `V27-07`) shared one root cause: `resolveAuthoritativeSectorStrict()` fell back to the global `db.settings` sector (belonging to `school-acceptance-1796468424301` = `SECONDARY`) for any tenant not present in legacy JSON. Fixing the scope — **without weakening RBAC or sector enforcement** — resolved every failure and surfaced 2 genuine `500` defects in `v27Operations.ts` (`V27-11`, `V27-15`) which are now also fixed.

---

## 5. Protected Data & Live Environment Confirmation

- `data/schoolsoul_db.json` SHA-256 **unchanged:** `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`
- Protected institutions intact & locked: `school-acceptance-1796468424301` (`SECONDARY`, `sectorLocked: true`), `demo-tenant-v20` (`SECONDARY`, `sectorLocked: true`)
- Quarantined legacy rows untouched: `703` rows (`PENDING_REVIEW`; `0` approved/rejected/auto-assigned)
- `PAYMENTS_ENABLED=false` preserved
- **Live Render (`https://schoolsoul-os.onrender.com/`)** has **NOT** been modified or redeployed in this turn.
