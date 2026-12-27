# SchoolSoul OS V41 — Existing Render Deployment & Managed PostgreSQL Activation Guide

**Developer:** VINEXSAH TECHNOLOGIES  
**Existing Live Service:** `https://schoolsoul-os.onrender.com/`  
**Hosting Provider:** Render  
**Release Baseline:** V41.0 (local repo schema `2026.9.0`, relational target `2026.30.6`)  
**Status:** **PREPARED — NOT DEPLOYED, NOT MIGRATED, POSTGRESQL NOT CONNECTED**

> **STOP / SAFETY NOTICE**  
> This guide documents the safe, owner-executed procedure to provision an isolated Render-managed PostgreSQL 16 database and activate a separate staging service **without touching, resetting, replacing, or pointing staging at** `https://schoolsoul-os.onrender.com/` or either protected institution (`school-acceptance-1796468424301`, `demo-tenant-v20`).  
> Do **not** commit credentials, paste secrets into chat, enable `PAYMENTS_ENABLED`, or auto-approve the `703` quarantined legacy records.

---

## 1. Existing Render Deployment Findings (Code vs. Live Probe vs. Inaccessible Dashboard)

### 1.1 Live Public Health Probe (Read-Only `GET https://schoolsoul-os.onrender.com/api/health`)
- **HTTP Status / Latency:** `200 OK` (`0.248s`, checked `2026-12-27T10:00:34Z`)
- **Deployed Version:** `6.0.0-RELEASE-CANDIDATE` (`schemaVersion: 2026.6.0`, `buildIdentifier: SS-V6-RC-20260902`, `freezeStatus: LOCKED`)
- **Environment:** `production` (`uptimeSeconds: 236`, `rssMb: 167`, `heapUsedMb: 60`)
- **Active Database:** `LocalPersistentStore` (`connected: true`, **`postgresActive: false`**, **`poolActive: false`**)
- **Live Record Counts (matching local baseline):** `studentsCount: 571`, `usersCount: 115`, `rolesCount: 22`, `auditLogsCount: 697`, `financialRecordsCount: 386`
- **Payments Gateway:** Pesapal `sandbox`, `SANDBOX_CONFIG_REQUIRED`, **`paymentsEnabled: false`**, `ipnConfigured: false`
- **Key Takeaway:** The existing live Render URL is running an **older V6 RC build on local JSON persistence**, **not** V41.0 and **not** PostgreSQL.

### 1.2 Private Render Dashboard / Git Repository State (Not Accessible Here)
- The private Render dashboard, service env vars, attached disks, deploy history, billing plan, and connected GitHub repository/branches are **not accessible** from this workspace.
- This workspace container has **no `.git` directory** (`no-git`), so Git branch topology cannot be inspected locally. On Render, staging isolation should use a dedicated `staging` branch in the owner's GitHub repo connected to a separate staging web service (`autoDeploy: false`).

### 1.3 Source Code & Blueprint Inspection Findings
| File | Verified Finding | Risk / Action Before Deploying V41.0 |
| --- | --- | --- |
| `render.yaml` (existing root blueprint) | `name: schoolsoul-web`, `APP_URL`/`API_URL: https://schoolsoul-web.onrender.com`, `healthCheckPath: /health`, `autoDeploy: true`, `region: frankfurt`, `plan: starter`, `buildCommand: npm install --include=dev && npm run build`, `startCommand: npm start`. | Name/URL mismatch against live `https://schoolsoul-os.onrender.com/`. Do **not** blindly sync `render.yaml` over the live service. |
| `render.yaml` database block | Defines `schoolsoul-postgres` (`databaseName: schoolsouldb`, `user: schoolsoul_admin`, PG `16`, `plan: starter`, `region: frankfurt`). | Uses owner role `schoolsoul_admin` for `DATABASE_URL` instead of a non-superuser runtime role (`NOSUPERUSER NOBYPASSRLS`). |
| `render.yaml` missing mandatory V41.0 vars | Omits `STORAGE_ENGINE`, `PGSSLMODE`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY`, `BACKUP_S3_*`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `PORT`. Includes legacy `REFRESH_SECRET` and `SESSION_SECRET`. | **CRITICAL:** Current `server.ts` calls `enforceProductionSecretsOrThrow()` (`server/config/productionSecrets.ts`) and **refuses to boot** when `NODE_ENV=production` unless `JWT_SECRET`, `QR_SIGNING_SECRET`, and `BACKUP_ENCRYPTION_KEY` are all set and distinct (`>=32` chars each). |
| `deploy/render.staging.yaml` (isolated staging blueprint) | Defines `schoolsoul-staging` + `schoolsoul-postgres-staging` (`schoolsoul_staging`, `schoolsoul_staging_owner`, PG `16`, `autoDeploy: false`, `healthCheckPath: /api/health`, `STORAGE_ENGINE: postgres`, `PGSSLMODE: require`, all three secrets, S3 & Resend placeholders, `PAYMENTS_ENABLED: "false"`). | Recommended blueprint for isolated staging. Add `SCHOOLSOUL_ENV=staging` and `PORT=3000` in the Render dashboard. |
| `server.ts` (line 93) | Hardcodes `const PORT = 3000;` (listens on `0.0.0.0`). | Set `PORT=3000` explicitly in Render service env vars (Render defaults to `10000` otherwise). |
| `server.ts` (lines 115, 118) & `server/routes/health.ts` | Mounts `/health`, `/api/health` (liveness, always HTTP `200`) and `/ready`, `/api/ready` (readiness, returns HTTP `503 DEGRADED` when `PostgreSQL` is configured and unreachable). | Both `/health` and `/api/health` work for liveness; use `/api/ready` to verify actual database reachability. |
| `server/db/store.ts` (lines 673–699) | `initServerDatabase()` only runs `initializePostgresSchema()` (legacy `schoolsoul_state`, `schoolsoul_audit_events`, `schoolsoul_payments`, `schoolsoul_community_*`) and falls back to `readServerDB()` on empty/error. | **Does NOT run the normalized V30.6 relational DDL (`98` tables / `92` `FORCE RLS`).** Run `runV306Migrations()` explicitly with the PG owner role before switching to `schoolsoul_app_runtime`. |
| `server/db/relational/v306Repositories.ts` (line 26) & `storageEngine.ts` (line 54) | When `STORAGE_ENGINE=postgres` (or `NODE_ENV=production` with `DATABASE_URL`), `requirePgOrAllowDevJson` fails closed with HTTP `503` (`POSTGRES_REQUIRED_UNAVAILABLE`). | Silent JSON fallback is blocked on guarded operational routes. |
| `package.json` | `"build": "vite build && esbuild server.ts --bundle --platform=node --format=cjs --packages=external --sourcemap --outfile=dist/server.cjs"`, `"start": "node dist/server.cjs"`, `"lint": "tsc --noEmit"`. No `"engines"` field. Workspace Node is `v22.24.0`. | Note: there is **no** `npm run migrate` script or `scripts/migrate.ts` in this repository. |

### 1.4 Existing Service Identification Checklist (Complete in Render Dashboard)
Before making any changes, record (without pasting secrets anywhere):
1. Confirm which Render service maps to `https://schoolsoul-os.onrender.com/` (Dashboard → Service → Settings → Name, Custom Domains, Region, Plan).
2. Record the connected GitHub repository, branch, and Auto-Deploy setting.
3. Confirm whether a persistent Disk is attached (storing `data/schoolsoul_db.json` and `data/backups/`).
4. Record whether any Render PostgreSQL database already exists in the same workspace/region (e.g., `schoolsoul-postgres` / `schoolsouldb`) — **do not point staging at it**.
5. Download/snapshot a fresh copy of `data/schoolsoul_db.json` from the live service before any future production cutover (verify SHA-256 against the local baseline `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`).

---

## 2. Provisioning an Isolated Render-Managed PostgreSQL 16 Staging Database

**Do NOT modify or attach to the existing live service.** Create a **separate** staging database in the same Render region (`frankfurt`, matching `render.yaml` and `deploy/render.staging.yaml`):

1. In Render Dashboard → **New +** → **PostgreSQL**.
2. Name: `schoolsoul-postgres-staging`
3. Database: `schoolsoul_staging`
4. User (owner role — used **only** for migrations & role creation): `schoolsoul_staging_owner`
5. Region: `frankfurt` (same region as the web service for private networking & low latency)
6. PostgreSQL Version: `16`
7. Plan: `starter` (or higher if load testing requires more RAM/connections; `server/db/postgresStore.ts` pool `max: 20`)
8. **Enable SSL/TLS** (Render enforces SSL on external connections; download the CA certificate if using `PGSSLMODE=verify-full` + `PGSSLROOTCERT`).

### 2.1 Create the Non-Superuser Runtime Role (Run Once as `schoolsoul_staging_owner`)
Connect via `psql` using the owner connection string **locally or via Render Shell** (never commit or paste passwords):

```sql
CREATE ROLE schoolsoul_app_runtime
  WITH LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE
  PASSWORD '<STRONG_RANDOM_PASSWORD_GENERATED_LOCALLY>';

GRANT CONNECT ON DATABASE schoolsoul_staging TO schoolsoul_app_runtime;
GRANT USAGE ON SCHEMA public TO schoolsoul_app_runtime;

-- Verify non-superuser / non-bypass RLS flags (both MUST be false)
SELECT rolname, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
FROM pg_roles
WHERE rolname = 'schoolsoul_app_runtime';
```

> **After** running the owner-role migrations in Section 4, grant runtime DML privileges (repeat after any future DDL migration):
```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO schoolsoul_app_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO schoolsoul_app_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO schoolsoul_app_runtime;
```

---

## 3. Exact Verified Environment Variables (Zero Secret Values)

Every variable name below is verified directly against `server/config/productionSecrets.ts`, `server/db/postgresStore.ts`, `server/db/relational/storageEngine.ts`, `server/services/s3BackupAdapter.ts`, `server/services/emailService.ts`, `server/config/environmentValidator.ts`, `deploy/render.staging.yaml`, and `.env.example`.

Generate three **distinct** cryptographically random keys locally (do **not** reuse across services or domains):
```bash
openssl rand -hex 48   # -> JWT_SECRET
openssl rand -hex 48   # -> QR_SIGNING_SECRET
openssl rand -hex 48   # -> BACKUP_ENCRYPTION_KEY
```

### 3.1 Core Staging Runtime Variables (Set in Render Dashboard → Staging Service → Environment)
| Variable | Staging Value / Source | Verified In |
| --- | --- | --- |
| `NODE_ENV` | `production` | `server/config/productionSecrets.ts` |
| `SCHOOLSOUL_ENV` | `staging` | `server/config/productionSecrets.ts`, `s3BackupAdapter.ts` |
| `PORT` | `3000` *(required because `server.ts:93` hardcodes `3000`)* | `server.ts`, `environmentValidator.ts` |
| `NPM_CONFIG_PRODUCTION` | `false` *(ensures Vite/esbuild devDeps install for build)* | `render.yaml`, `deploy/render.staging.yaml` |
| `STORAGE_ENGINE` | `postgres` *(enforces fail-closed HTTP `503` on PG outage)* | `server/db/relational/storageEngine.ts` |
| `DATABASE_URL` | `postgresql://schoolsoul_app_runtime:<PASSWORD>@<HOST>:5432/schoolsoul_staging?sslmode=verify-full` *(non-superuser runtime role only)* | `server/db/postgresStore.ts` |
| `PGSSLMODE` | `verify-full` *(or `require` if provider CA bundle is unavailable)* | `server/db/postgresStore.ts` |
| `PGSSLROOTCERT` | *(optional CA file path or inline PEM when using `verify-full` / `verify-ca`)* | `server/db/postgresStore.ts` |
| `APP_URL` | `https://<STAGING_SERVICE_NAME>.onrender.com` | `environmentValidator.ts` |
| `API_URL` | `https://<STAGING_SERVICE_NAME>.onrender.com` | `render.yaml`, `.env.example` |
| `JWT_SECRET` | `<48-byte hex — unique>` | `productionSecrets.ts` |
| `QR_SIGNING_SECRET` | `<48-byte hex — unique>` | `productionSecrets.ts` |
| `BACKUP_ENCRYPTION_KEY` | `<48-byte hex — unique>` | `productionSecrets.ts` |
| `JWT_SECRET_PREVIOUS` | *(empty until rotating)* | `productionSecrets.ts` |
| `QR_SIGNING_SECRET_PREVIOUS` | *(empty until rotating)* | `productionSecrets.ts` |
| `BACKUP_ENCRYPTION_KEY_PREVIOUS` | *(empty until rotating)* | `productionSecrets.ts` |
| `JWT_REVOKE_BEFORE` | *(empty unless emergency ISO-timestamp revocation)* | `productionSecrets.ts` |

### 3.2 Off-Site Encrypted Backup Storage (S3-Compatible, HTTPS + Object Lock Recommended)
- `BACKUP_S3_BUCKET`
- `BACKUP_S3_REGION`
- `BACKUP_S3_ENDPOINT` (`https://...` — `s3BackupAdapter.ts` rejects plain HTTP and loopback/private/metadata SSRF hosts)
- `BACKUP_S3_ACCESS_KEY_ID`
- `BACKUP_S3_SECRET_ACCESS_KEY`
- `BACKUP_RETENTION_DAYS` (`30`)

> **Note:** The `37` files in local `data/backups/` are **local disk backups**, NOT off-site backups.

### 3.3 External Email Provider (Minimum Recommended for First Pilot)
- `RESEND_API_KEY`
- `RESEND_FROM_EMAIL` (verified sender domain; `EMAIL_FROM` is accepted as fallback)
- *(Alternatives detected by `emailService.ts`: `SENDGRID_API_KEY`, or `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`)*

### 3.4 Payments & Optional Integrations (Keep Disabled in Staging)
- `PAYMENTS_ENABLED` = `"false"`
- `PESAPAL_ENVIRONMENT` = `sandbox`
- `MTN_MOMO_ENABLED` = `"false"` (`MTN_MOMO_ENVIRONMENT` = `sandbox`)
- `AIRTEL_MONEY_ENABLED` = `"false"` (`AIRTEL_MONEY_ENVIRONMENT` = `sandbox`)
- `GEMINI_API_KEY` *(optional server-side only; never expose to browser)*
- `DISABLE_WORKER` = `"false"`

---

## 4. Safe Staging Connection & Exact Migration Procedure

**Keep `https://schoolsoul-os.onrender.com/` untouched throughout all steps below.**

1. **Create an isolated staging web service** using `deploy/render.staging.yaml` (connected to a dedicated `staging` branch in GitHub, `autoDeploy: false`, region `frankfurt`).
2. **Apply the staging env vars** from Section 3 — keep `DATABASE_URL` pointing **only** to `schoolsoul-postgres-staging` (`schoolsoul_app_runtime`).
3. **Run the authoritative forward-only relational migration ONCE using the PG owner role** (`schoolsoul_staging_owner`) from an authorized operator shell with `DATABASE_URL` temporarily exported to the owner connection string (never in the Render runtime env var!).
   There is **no** `npm run migrate` script in `package.json`; invoke the real exported functions directly:
   ```bash
   # Export OWNER DATABASE_URL in a temporary operator shell only (never save to repo or runtime env):
   # export DATABASE_URL="postgresql://schoolsoul_staging_owner:<PASSWORD>@<HOST>:5432/schoolsoul_staging?sslmode=verify-full"
   # export PGSSLMODE="verify-full"

   npx tsx -e "
     import { createPgPoolExecutor } from './server/db/relational/storageEngine';
     import { runV306Migrations, verifyMigrationChecksums } from './server/db/relational/v306MigrationRegistry';
     import { closePostgresPool } from './server/db/postgresStore';
     const exec = createPgPoolExecutor();
     const mig = await runV306Migrations(exec);
     const chk = await verifyMigrationChecksums(exec);
     console.log(JSON.stringify({ migration: mig, checksums: chk }, null, 2));
     await closePostgresPool();
   "
   ```
   Expected result:
   - `lockMode`: `"ADVISORY_LOCK"` (`lockAcquired: true`)
   - `totalExpectedTables`: `98` (`ss_*` relational base tables)
   - `totalExpectedForceRls`: `92` (`FORCE ROW LEVEL SECURITY` tenant-scoped tables)
   - `checksumMismatches`: `[]`
   - `checksums.verified`: `true`
4. **Grant DML permissions to `schoolsoul_app_runtime`** using the SQL in Section 2.1.
5. **Do NOT import, overwrite, or unlock** protected institutions or quarantined records:
   - Protected institutions remain locked (`sectorLocked: true`): `school-acceptance-1796468424301`, `demo-tenant-v20`.
   - Quarantined legacy records remain untouched (`703` total: `386` global, `132` historical, `27` duplicates, `16` proposed protected-tenant blocked `403`, `142` unresolved `400`; `0` human-reviewed, `0` auto-assigned, `0` hard-deleted).
6. **Deploy the staging web service** (manually triggered, `autoDeploy: false`) with `DATABASE_URL` set to **`schoolsoul_app_runtime`**.

### 4.1 Migration Rollback Procedure (Forward-Only DDL Safety)
- `runV306Migrations()` uses a PostgreSQL advisory lock (`202630601`), transactional DDL, and SHA-256 checksum drift checks in `ss_v306_migration_checksums`. It **never** overwrites migration history and rolls back automatically on failure or checksum mismatch.
- If a staging migration fails mid-way or produces unexpected state:
  1. Do **not** drop tables or run destructive resets on any shared/live database.
  2. Inspect `ss_schema_migrations` and `ss_v306_migration_checksums` for status/checksum mismatches.
  3. Roll back the staging web service to the previous deploy commit in Render.
  4. Restore from the encrypted S3 backup into a **brand-new isolated PostgreSQL database**, run verification (Section 5), and only then swap `DATABASE_URL`.

---

## 5. Exact Verification Commands (RLS, Tenant Isolation, Backups & Live Readiness)

Run these against the **staging** service **only after** Section 2–4 are completed by the owner:

```bash
# 1. Verify managed PG 16, SSL, non-superuser runtime role, FORCE RLS count, migrations & 3 distinct secrets
#    (Never uses PGlite, SQLite, JSON, or in-memory fallbacks; never prints secret values)
npx tsx scripts/verifyStagingEnv.ts

# 2. Verify liveness & PostgreSQL readiness on staging
curl -sf https://<STAGING_HOST>/api/health
curl -sf https://<STAGING_HOST>/api/ready   # Must return HTTP 200 READY (returns 503 DEGRADED if PG unreachable)

# 3. Trigger live verification checks (V40 Staging & Pilot Readiness Dashboard backend)
curl -sf -X POST -H "Authorization: Bearer <STAGING_ADMIN_JWT>" \
  https://<STAGING_HOST>/api/v400/run-live-checks

# 4. Execute real off-site S3 backup upload -> HEAD -> download -> isolated restore drill
curl -sf -X POST -H "Authorization: Bearer <STAGING_ADMIN_JWT>" \
  https://<STAGING_HOST>/api/v370/backup/remote-restore-drill

# 5. Send real email verification to an authorized test inbox (separate gate)
curl -sf -X POST -H "Authorization: Bearer <STAGING_ADMIN_JWT>" \
  -H "Content-Type: application/json" \
  -d '{"to":"<AUTHORIZED_TEST_INBOX>"}' \
  https://<STAGING_HOST>/api/v370/email/test
```

### 5.1 Non-Superuser RLS & Cross-Tenant Isolation SQL Check (Run as `schoolsoul_app_runtime`)
```sql
-- Must return rolsuper = false AND rolbypassrls = false
SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user;

-- Must report 92 FORCE RLS tables across public ss_* tables
SELECT COUNT(*) AS total_ss_tables,
       COUNT(*) FILTER (WHERE c.relforcerowsecurity) AS force_rls_tables
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname LIKE 'ss_%';
```

### 5.2 Local Non-Destructive Regression Verification (Already Supported Offline)
```bash
sha256sum data/schoolsoul_db.json data/backups/schoolsoul_v41_0_baseline_backup.json
npx tsx tests/verifyV40_0StagingAndPilotSuite.ts
```

---

## 6. Production Cutover Gate & Rollback (`https://schoolsoul-os.onrender.com/`)

**Do NOT cut over `https://schoolsoul-os.onrender.com/` until ALL of the following gates pass with verifiable evidence:**
1. Dedicated Render staging service passes `scripts/verifyStagingEnv.ts` (`VERIFIED_STAGING_PG`, `CONFIGURED`).
2. `POST /api/v370/backup/remote-restore-drill` succeeds against real HTTPS S3-compatible object storage with restore audit entry.
3. Fresh backup of live `https://schoolsoul-os.onrender.com/` `data/schoolsoul_db.json` is captured, encrypted, uploaded off-site, and SHA-256 verified.
4. Production Render PostgreSQL 16 (separate from staging) is provisioned with a dedicated `schoolsoul_app_runtime` non-superuser role, SSL enabled, and all three distinct production secrets (`JWT_SECRET`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY`) configured in Render's env vars **before** deploying V41.0 (remember: V41.0 refuses to boot without all three!).
5. `PORT=3000`, `STORAGE_ENGINE=postgres`, `PGSSLMODE=verify-full`, `PAYMENTS_ENABLED=false` are explicitly configured on the production service.
6. Explicit owner approval is recorded for the `703` quarantined legacy rows (never auto-migrated) and for the 46-item human acceptance checklist (currently `0/46` signed off; `23` items require physical devices).
7. Protected institutions (`school-acceptance-1796468424301`, `demo-tenant-v20`) are verified intact with `sectorLocked: true`.

### Production Rollback Plan
1. Disable `autoDeploy` on the production Render service (`https://schoolsoul-os.onrender.com/`) before cutover.
2. Keep the pre-cutover Render deploy artifact and encrypted JSON snapshot intact.
3. If any post-cutover health check (`/api/ready`), RLS check, or data-count reconciliation fails: immediately roll back to the previous Render deploy commit (`6.0.0-RELEASE-CANDIDATE` baseline) and isolate the new PostgreSQL database for forensic inspection — never overwrite or truncate the pre-cutover snapshot.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
