# SchoolSoul OS V41 — Existing Render Production Deployment Audit

**Developer:** VINEXSAH TECHNOLOGIES  
**Application:** SchoolSoul OS  
**Existing Public URL:** `https://schoolsoul-os.onrender.com/`  
**Target Development Release:** V41.0  
**Hosting Provider:** Render  
**Audit Type:** **READ-ONLY** (no deployments, no config changes, no DB creation, no migrations, no mutations)  
**Audit Timestamp:** `2026-12-27T10:09:24Z` – `2026-12-27T10:09:49Z`  
**Final Classification:** **`INTERNAL TESTING READY` (NO PRODUCTION CUTOVER APPROVAL ISSUED)**

---

## Classification Legend
- **VERIFIED** — Directly supported by observed evidence (source-code inspection, read-only public HTTP GET probe, or read-only local filesystem/script check).
- **NOT VERIFIED** — Information unavailable from this environment (private Render dashboard, GitHub repository/branches, attached persistent disks, Render env var values).
- **BLOCKED** — Cannot progress without owner action or external infrastructure provisioning.
- **FAILED** — A check was executed and actually failed.

---

## 1. Executive Summary

| Finding | Classification | Evidence Source |
| --- | --- | --- |
| Live `https://schoolsoul-os.onrender.com/` is online and serving **`6.0.0-RELEASE-CANDIDATE`** (`schemaVersion: 2026.6.0`), **NOT V41.0**. | **VERIFIED** | Public GET `/api/health` (`2026-12-27T10:09:25Z`) |
| Live service database is **`LocalPersistentStore`** (`postgresActive: false`, `poolActive: false`). No managed PostgreSQL connection is active. | **VERIFIED** | Public GET `/api/health` (`2026-12-27T10:09:25Z`) |
| Whether a Render **persistent disk** is attached to the live service cannot be observed publicly. | **NOT VERIFIED** | Requires owner inspection of Render dashboard |
| If no persistent disk is mounted at `<app_root>/data`, **all** live operational writes (JSON DB, `sponsorship_db.json`, `uploads/market/`, `.runtime_secrets.json`, local backups) are **ephemeral and wiped on restart/redeploy**. | **VERIFIED** (code behavior) / **NOT VERIFIED** (live disk state) | Source inspection of `server/db/store.ts`, `server/routes/market.ts`, `server/routes/sponsorshipBridge.ts`, `server/middleware/authMiddleware.ts` |
| Off-site encrypted backup storage (S3-compatible) is **unconfigured locally** and **not verifiable** on live Render. `GET /api/backup/export` mirrors to an **in-memory `Map`** (`ResilientCloudStorageProvider`), NOT real cloud storage. | **BLOCKED** (local) / **NOT VERIFIED** (live) | `server/services/cloudStorageService.ts:58-62`, `server/routes/backup.ts:143`, `scripts/verifyStagingEnv.ts` |
| Both protected institutions (`school-acceptance-1796468424301`, `demo-tenant-v20`) remain intact and `SECONDARY` `sectorLocked: true` **locally**. Live Render verification is separate and cannot be performed via public endpoints. | **VERIFIED** (local) / **NOT VERIFIED** (live) | Local `data/schoolsoul_db.json` read-only check (`2026-12-27T10:09:26Z`) |
| All **`703`** quarantined legacy rows remain `PENDING_REVIEW` (`0` approved, `0` rejected, `0` auto-assigned) **locally**. | **VERIFIED** (local) | `analyzeQuarantinedLegacyRows(db)` (`2026-12-27T10:09:49Z`) |
| Separate V41 staging architecture (`schoolsoul-v41-staging` + `schoolsoul-postgres-staging` / `schoolsoul_staging`) is **architecturally safe** to run alongside production, **provided** the owner isolates Git branch, service, database, secrets, and backups. | **VERIFIED** (design) / **BLOCKED** (provisioning) | Blueprint & source code review |

---

## 2. Public Application Runtime Findings (Read-Only HTTP GET Probes)

Probed at `2026-12-27T10:09:24Z` – `2026-12-27T10:09:26Z`. **No** POST, PUT, PATCH, DELETE, migration, admin, or backup-mutating endpoints were called.

| Endpoint | HTTP Status | Response Time | Size | Observed Headers | Key Response Fields | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `GET /` | `200` | `0.292s` | `2,670` B | `server: cloudflare`, `x-render-origin-server: Render`, `x-powered-by: Express`, `cache-control: public, max-age=0` | `<title>SchoolSoul OS</title>` (`text/html`) | **VERIFIED** |
| `GET /api/health` | `200` | `0.319s` | `713` B | `server: cloudflare`, `x-render-origin-server: Render`, `content-type: application/json` | `version: "6.0.0-RELEASE-CANDIDATE"`, `schemaVersion: "2026.6.0"`, `buildIdentifier: "SS-V6-RC-20260902"`, `freezeStatus: "LOCKED"`, `environment: "production"`, `uptimeSeconds: 766` | **VERIFIED** |
| `GET /api/ready` | `200` | `0.379s` | `105` B | `server: cloudflare`, `x-render-origin-server: Render`, `content-type: application/json` | `{"ready":true,"status":"READY","service":"SchoolSoul Web Service"}` | **VERIFIED** |
| `GET /health` | `200` | `0.460s` | `713` B | Same as `/api/health` | Identical liveness payload (`uptimeSeconds: 767`) | **VERIFIED** |
| `GET /ready` | `200` | `0.367s` | `105` B | Same as `/api/ready` | Identical readiness payload (`ready: true`, `status: "READY"`) | **VERIFIED** |

### Live Runtime Telemetry Details (from `/api/health`, `2026-12-27T10:09:24.991Z`)
1. **Application version:** `6.0.0-RELEASE-CANDIDATE` *(local repo is V41.0)*
2. **Build identifier:** `SS-V6-RC-20260902`
3. **Schema version:** `2026.6.0` *(local repo JSON marker is `2026.9.0`; relational target is `2026.30.6`)*
4. **Reported runtime environment:** `production`
5. **Database adapter:** `LocalPersistentStore`
6. **PostgreSQL connected:** **`false`**
7. **Connection pool active:** **`false`**
8. **Degraded readiness reported:** **`false`** (`/ready` and `/api/ready` return HTTP `200 READY`; in `server/routes/health.ts:76` they only return `503 DEGRADED` when `PostgreSQL` is selected and unreachable)
9. **School configured flag:** `schoolConfigured: false`
10. **Payments gateway:** Pesapal `environment: "sandbox"`, `status: "SANDBOX_CONFIG_REQUIRED"`, `paymentsEnabled: false`, `ipnConfigured: false`
11. **Live record counts:** `studentsCount: 571`, `usersCount: 115`, `rolesCount: 22`, `auditLogsCount: 697`, `financialRecordsCount: 386` *(match local baseline counts)*
12. **Memory usage:** `rssMb: 168`, `heapUsedMb: 60`

*Note:* The `x-render-origin-server: Render` response header independently confirms the live URL is hosted on Render behind Cloudflare.

---

## 3. Existing Deployment Configuration Findings (Source Inspection)

### 3.1 Root `render.yaml` vs. `deploy/render.staging.yaml` vs. Live Service
Evidence: `/render.yaml`, `/deploy/render.staging.yaml`, `/package.json`, `/server.ts` (`2026-12-27T10:09Z`).

| Setting | Root `render.yaml` (existing) | `deploy/render.staging.yaml` (V38+ template) | Observed Live Service | Status / Mismatch |
| --- | --- | --- | --- | --- |
| Service name | `schoolsoul-web` | `schoolsoul-staging` | `schoolsoul-os` *(inferred from URL only)* | **MISMATCH** — repo says `schoolsoul-web`, URL is `schoolsoul-os.onrender.com` |
| Public URL (`APP_URL`/`API_URL`) | `https://schoolsoul-web.onrender.com` | *(unset / sync: false)* | `https://schoolsoul-os.onrender.com/` | **MISMATCH** |
| Region | `frankfurt` | `frankfurt` | Unknown publicly | **NOT VERIFIED** on live |
| Branch | *(not specified in YAML)* | *(not specified in YAML)* | Unknown (`no-git` in workspace) | **NOT VERIFIED** |
| Auto-deploy | `autoDeploy: true` | `autoDeploy: false` | Unknown publicly | **NOT VERIFIED** on live |
| Plan | `starter` | `starter` | Unknown publicly | **NOT VERIFIED** on live |
| Build command | `npm install --include=dev && npm run build` | `npm install --include=dev && npm run build` | Unknown publicly | **VERIFIED** (in YAML) |
| Start command | `npm start` (`node dist/server.cjs`) | `npm start` (`node dist/server.cjs`) | Running Express Node server | **VERIFIED** (in YAML + `package.json`) |
| Node version | No `"engines"` field in `package.json` | No `"engines"` field in `package.json` | Workspace Node is `v22.24.0` | **NOT VERIFIED** on live |
| Health-check path | `/health` | `/api/health` | Both return HTTP `200` | **VERIFIED** (both active) |
| `PORT` env var | **Omitted** in `render.yaml` | **Omitted** in `deploy/render.staging.yaml` | `server.ts:93` hardcodes `const PORT = 3000;` | **MISMATCH / RISK** — Render defaults to `10000` unless `PORT=3000` is set explicitly |
| `STORAGE_ENGINE` | **Omitted** | `postgres` | Live uses `LocalPersistentStore` | **MISMATCH** |
| `PGSSLMODE` | **Omitted** | `require` | N/A (no PG active) | **NOT VERIFIED** |
| Mandatory secrets | `JWT_SECRET`, `REFRESH_SECRET`, `SESSION_SECRET` | `JWT_SECRET`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY` | Unknown | **CRITICAL** — V41.0 `enforceProductionSecretsOrThrow()` refuses production boot without all 3 distinct `>=32`-char keys (`JWT_SECRET`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY`) |
| Database definition | `schoolsoul-postgres` (`schoolsouldb`, owner user `schoolsoul_admin`, PG `16`) | `schoolsoul-postgres-staging` (`schoolsoul_staging`, owner user `schoolsoul_staging_owner`, PG `16`) | Live has **`postgresActive: false`** | **MISMATCH** — root YAML declares PG, but live is running JSON |

### 3.2 Git Metadata
- **Local Workspace:** `GIT=ABSENT` (`no-git` — container does not contain `.git`). Branch history, commit SHA, and remote URL cannot be verified from here. **Status: NOT VERIFIED.**

### 3.3 `server/config/productionSecrets.ts` & `authMiddleware.ts`
- **VERIFIED (source):** In V41.0, `server.ts:98` calls `enforceProductionSecretsOrThrow()`, which **blocks startup** in `NODE_ENV=production` unless `JWT_SECRET`, `QR_SIGNING_SECRET`, and `BACKUP_ENCRYPTION_KEY` are all configured, `>=32` characters, high-diversity, non-placeholder, and mutually distinct.
- **VERIFIED (source):** `server/middleware/authMiddleware.ts:22` also writes fallback secrets to `data/.runtime_secrets.json` if env vars are absent in non-strict builds (this file exists locally at `172` bytes — contents **not** read).

---

## 4. Persistent Disk Findings

| Question | Finding | Evidence | Status |
| --- | --- | --- | --- |
| Is a Render persistent disk attached to `https://schoolsoul-os.onrender.com/`? | Cannot be determined from public HTTP requests or repo YAML (`render.yaml` declares **no** `disk:` section). | `/render.yaml`, public probes | **NOT VERIFIED** |
| Does the repository require a persistent disk when running in `LocalPersistentStore` mode? | **YES.** Without PostgreSQL or a persistent disk, Render's container filesystem is ephemeral and resets on every deploy, restart, or instance replacement. | `server/db/store.ts` | **VERIFIED** |
| Could operational data be lost on restart/redeploy without a disk? | **YES.** New students, attendance, payments, audit logs, sponsorship records, uploaded market media, pre-restore snapshots, and runtime secrets written since the last Git commit would be lost. | Source inspection | **VERIFIED** |
| Does `SCHOOLSOUL_DATA_DIR` cover all filesystem writes? | **NO.** Only `server/db/store.ts` honors `SCHOOLSOUL_DATA_DIR`. Four other paths hardcode `path.join(process.cwd(), 'data', ...)`. | See Section 5.1 table below | **VERIFIED** |

---

## 5. Database and Storage Findings

### 5.1 All Local Filesystem Storage Paths (Verified in Source Code)
| Data Type | Path Written | Honors `SCHOOLSOUL_DATA_DIR`? | Evidence | Local Workspace State |
| --- | --- | --- | --- | --- |
| Main operational JSON DB | `data/schoolsoul_db.json` (or `$SCHOOLSOUL_DATA_DIR/schoolsoul_db.json`) | **YES** | `server/db/store.ts:11-14` | `4,400,634` B, `SHA-256: 0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` |
| Sponsorship & opportunities DB | `data/sponsorship_db.json` | **NO** (hardcoded `process.cwd()`) | `server/routes/sponsorshipBridge.ts:59`, `server/routes/opportunitiesV18.ts:22` | `72,642` B |
| Uploaded market media | `data/uploads/market/` | **NO** (hardcoded `process.cwd()`) | `server/routes/market.ts:50` | Directory present (`0` files locally) |
| Fallback runtime JWT secrets | `data/.runtime_secrets.json` | **NO** (hardcoded `process.cwd()`) | `server/middleware/authMiddleware.ts:22` | `172` B *(contents NOT read)* |
| Pre-restore safety snapshots | `data/schoolsoul_pre_restore_<ts>.bak.json` | **NO** (hardcoded `process.cwd()`) | `server/routes/backup.ts:249-255` | None currently |
| Local backup directory | `data/backups/` | **NO** (hardcoded `process.cwd()`) | `v306CutoverGate.ts:206`, `v340–v400` services | `37` files (`25` `.json` + `12` `.tar.gz`) |
| `cloudBackupProvider` mirror | **In-memory `Map` only** | N/A (RAM only — lost on restart) | `server/services/cloudStorageService.ts:58-62`, `server/routes/backup.ts:143` | Ephemeral |

### 5.2 PostgreSQL & Storage Engine Behavior
- **Live Render:** `LocalPersistentStore` (`postgresActive: false`, `poolActive: false`) — **VERIFIED** via `/api/health`.
- **Local Workspace:** `DATABASE_URL` and `STORAGE_ENGINE` are `UNSET`; `scripts/verifyStagingEnv.ts` reports `managedPostgres.status: "BLOCKED_UNCONFIGURED"`. — **VERIFIED**.
- **Repository PostgreSQL Readiness:** `server/db/relational/storageEngine.ts` implements fail-closed behavior (`STORAGE_ENGINE=postgres` or production + `DATABASE_URL` causes `requirePgOrAllowDevJson` to return HTTP `503 POSTGRES_REQUIRED_UNAVAILABLE` rather than silently writing JSON). `server/db/store.ts:673-699` (`initServerDatabase()`) only initializes legacy `schoolsoul_state` tables — it does **not** execute `runV306Migrations()` (`98` tables / `92` `FORCE RLS`). — **VERIFIED**.

---

## 6. Render Dashboard Owner Inspection Checklist

*The owner must inspect the existing Render dashboard manually without modifying settings. Do **not** paste secret values, passwords, or connection strings into chat or commits.*

### A. Web Service (`https://schoolsoul-os.onrender.com/`)
- [ ] Exact Service Name: `___________________`
- [ ] Service ID (if visible): `___________________`
- [ ] Public URL / Custom Domains: `___________________`
- [ ] Region: `___________________`
- [ ] Runtime / Instance Plan: `___________________`
- [ ] Connected GitHub Repository: `___________________`
- [ ] Deployment Branch: `___________________`
- [ ] Auto-Deploy Status: `[ ] ON  [ ] OFF`
- [ ] Build Command: `___________________`
- [ ] Start Command: `___________________`
- [ ] Health-Check Path: `___________________`
- [ ] Current Deployed Commit SHA: `___________________`
- [ ] Last Successful Deployment Time (UTC): `___________________`

### B. Persistent Disk
- [ ] Persistent Disk Attached? `[ ] YES  [ ] NO  [ ] UNKNOWN`
- [ ] Disk Name: `___________________`
- [ ] Mount Path (check whether it matches `<app_root>/data`): `___________________`
- [ ] Disk Size & Current Usage: `___________________`
- [ ] Does the app write `schoolsoul_db.json`, `sponsorship_db.json`, `uploads/market/`, and `backups/` onto this mount? `[ ] YES  [ ] NO  [ ] UNKNOWN`
- [ ] Is the disk attached to any other service? `[ ] YES  [ ] NO`

### C. Existing Render-Managed PostgreSQL Databases
List every PostgreSQL database visible in the Render account (**never record passwords or connection strings**):
- [ ] Database Name | Region | PG Version | Status | Connected to SchoolSoul Web Service? (`YES/NO`)
  - `______________________________________________________________`
  - `______________________________________________________________`

### D. Environment Variables (Record **EXISTENCE ONLY**, NEVER Values)
- [ ] `NODE_ENV` — `PRESENT / ABSENT`
- [ ] `PORT` — `PRESENT / ABSENT`
- [ ] `DATABASE_URL` — `PRESENT / ABSENT`
- [ ] `STORAGE_ENGINE` — `PRESENT / ABSENT`
- [ ] `PGSSLMODE` — `PRESENT / ABSENT`
- [ ] `JWT_SECRET` — `PRESENT / ABSENT`
- [ ] `QR_SIGNING_SECRET` — `PRESENT / ABSENT`
- [ ] `BACKUP_ENCRYPTION_KEY` — `PRESENT / ABSENT`
- [ ] `BACKUP_S3_BUCKET` — `PRESENT / ABSENT`
- [ ] `BACKUP_S3_REGION` — `PRESENT / ABSENT`
- [ ] `BACKUP_S3_ENDPOINT` — `PRESENT / ABSENT`
- [ ] `BACKUP_S3_ACCESS_KEY_ID` — `PRESENT / ABSENT`
- [ ] `BACKUP_S3_SECRET_ACCESS_KEY` — `PRESENT / ABSENT`
- [ ] `RESEND_API_KEY` — `PRESENT / ABSENT`
- [ ] `RESEND_FROM_EMAIL` — `PRESENT / ABSENT`
- [ ] Other app-specific variable names observed (names only, e.g. `SCHOOLSOUL_DATA_DIR`, `REFRESH_SECRET`, `SESSION_SECRET`, `PESAPAL_*`, `GEMINI_API_KEY`): `___________________`

---

## 7. Environment Variable Inventory (Names Only — Zero Values)

### 7.1 Local Workspace Presence Check (`2026-12-27T10:09:44Z`)
| Variable Name | Local Workspace | Live Render Dashboard |
| --- | --- | --- |
| `NODE_ENV` | `SET` | **NOT VERIFIED** |
| `PORT` | `SET` | **NOT VERIFIED** |
| `GEMINI_API_KEY` | `SET` | **NOT VERIFIED** |
| `DATABASE_URL` | `UNSET` | **NOT VERIFIED** *(live `/api/health` shows `postgresActive: false`)* |
| `STORAGE_ENGINE` | `UNSET` | **NOT VERIFIED** |
| `PGSSLMODE` | `UNSET` | **NOT VERIFIED** |
| `PGSSLROOTCERT` | `UNSET` | **NOT VERIFIED** |
| `SCHOOLSOUL_ENV` | `UNSET` | **NOT VERIFIED** |
| `SCHOOLSOUL_DATA_DIR` | `UNSET` | **NOT VERIFIED** |
| `JWT_SECRET` | `UNSET` | **NOT VERIFIED** |
| `QR_SIGNING_SECRET` | `UNSET` | **NOT VERIFIED** |
| `BACKUP_ENCRYPTION_KEY` | `UNSET` | **NOT VERIFIED** |
| `BACKUP_S3_BUCKET` | `UNSET` | **NOT VERIFIED** |
| `BACKUP_S3_REGION` | `UNSET` | **NOT VERIFIED** |
| `BACKUP_S3_ENDPOINT` | `UNSET` | **NOT VERIFIED** |
| `BACKUP_S3_ACCESS_KEY_ID` | `UNSET` | **NOT VERIFIED** |
| `BACKUP_S3_SECRET_ACCESS_KEY` | `UNSET` | **NOT VERIFIED** |
| `RESEND_API_KEY` | `UNSET` | **NOT VERIFIED** |
| `RESEND_FROM_EMAIL` | `UNSET` | **NOT VERIFIED** |
| `SMTP_HOST` | `UNSET` | **NOT VERIFIED** |
| `SENDGRID_API_KEY` | `UNSET` | **NOT VERIFIED** |
| `PAYMENTS_ENABLED` | `UNSET` | **VERIFIED** `false` (via `/api/health`) |

*(All other `process.env.*` names referenced across `server/` include `PESAPAL_*`, `MTN_MOMO_*`, `AIRTEL_MONEY_*`, `FLW_*`/`FLUTTERWAVE_*`, `BANK_*`, `TWILIO_ACCOUNT_SID`, `WHATSAPP_*`, `SMS_API_KEY`, `AFRICASTALKING_API_KEY`, `EMIS_API_URL`, `MINISTRY_API_URL`, `UNEB_API_URL`, `PLAGIARISM_*`, `STRIPE_SECRET_KEY`, `CREDENTIAL_HMAC_SECRET`, `ROOM_TOKEN_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `REFRESH_SECRET`, `DISABLE_WORKER`, `SCHOOLSOUL_DISABLE_PG`, `SCHOOLSOUL_DEV_UNRESTRICTED_ACCESS`, `APP_URL`, `RENDER_EXTERNAL_URL`.)*

---

## 8. Data Preservation and Backup Findings

| Item | Finding | Evidence | Status |
| --- | --- | --- | --- |
| Current live database location | `LocalPersistentStore` on Render container (exact disk vs. ephemeral path unknown). | `/api/health`, `server/db/store.ts` | **NOT VERIFIED** (disk) |
| Live Render disk holds `schoolsoul_db.json`? | Requires manual Render dashboard check. | Section 6B | **NOT VERIFIED** |
| Verified local backup mechanism | `server/routes/backup.ts` (`GET /api/backup/export`, `POST /api/backup/verify`, `POST /api/backup/test-restore`) computes SHA-256 checksums and blocks tampered restores (`422 CHECKSUM_MISMATCH`). | `server/routes/backup.ts:37-133, 222-233` | **VERIFIED** (code) |
| Off-site encrypted backup present? | **NO (local).** `BACKUP_S3_*` and `BACKUP_ENCRYPTION_KEY` are `UNSET`. `cloudBackupProvider` is an in-memory `Map`. The `37` files in `data/backups/` (`25` `.json` + `12` `.tar.gz`) are **local disk only**. | `s3BackupAdapter.ts`, `cloudStorageService.ts`, `scripts/verifyStagingEnv.ts` | **BLOCKED** (local) / **NOT VERIFIED** (live) |
| Backup encryption implemented? | **YES (code):** `server/services/encryptedRecovery.ts` uses AES-256-GCM + `scrypt` per-backup random salt & IV (`SCHOOLSOUL_ENC_BACKUP_V1`), refusing keys `<32` chars. Not active without `BACKUP_ENCRYPTION_KEY`. | `server/services/encryptedRecovery.ts:18-93` | **VERIFIED** (code) / **BLOCKED** (key unset) |
| Backup retention configured? | Code defaults `BACKUP_RETENTION_DAYS` to `30` days (`s3BackupAdapter.ts:158`) and `scheduleConfig.retentionDays: 30` (`backup.ts:370`), but no active S3 lifecycle policy exists yet. | Source inspection | **BLOCKED** |
| Restore procedure documented? | **YES** (`deploy/V41_EXISTING_RENDER_POSTGRES_ACTIVATION.md`, `deploy/V41_OWNER_EXECUTION_GUIDE.md`). No remote restore drill executed yet. | `deploy/` | **VERIFIED** (doc) / **BLOCKED** (drill) |
| Historical SHA-256 assumed current on live? | **NO.** Local baseline `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` is verified **locally only**; the live Render `schoolsoul_db.json` checksum MUST be computed directly from a fresh export. | Section 8.1 below | **VERIFIED** (local only) |

### 8.1 Approved Owner Procedure to Capture a Fresh Live Backup (Read-Only Export)
> Do **not** run restore operations or overwrite anything on live.
1. Log into `https://schoolsoul-os.onrender.com/` as an authorized **Administrator / School Owner** (or use Render Shell read-only).
2. Download a fresh lossless export via the authenticated admin backup screen (calls `GET /api/backup/export` — note: this writes one `BACKUP_CREATED` audit log entry to the live DB). Alternatively, if Render Shell is available and you want **strictly zero mutation**, copy `data/schoolsoul_db.json` and `data/sponsorship_db.json` via secure download without invoking API routes.
3. Store the downloaded copy in an **encrypted off-site location** (outside Render) and compute its SHA-256 locally:
   ```bash
   sha256sum SchoolSoul_V28_Backup_<DATE>.json
   ```
4. Compare the live export's SHA-256 and counts against the local baseline (`0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`, `students: 571`, `users: 115`, `paymentRecords: 386`, `auditLogs: 697`).

---

## 9. Protected Institution Integrity Findings

### 9.1 Local Development Verification (`2026-12-27T10:09:26Z` – `10:09:49Z`) — **VERIFIED**
- **Live local DB:** `data/schoolsoul_db.json` (`4,400,634` B, `schemaVersion: 2026.9.0`)
- **SHA-256:** `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` (matches `data/backups/schoolsoul_v41_0_baseline_backup.json`)
- **Protected institutions (`v17Institutions` & `schoolProfile`):**
  - `school-acceptance-1796468424301`: `sector: "SECONDARY"`, **`sectorLocked: true`** (intact)
  - `demo-tenant-v20`: `sector: "SECONDARY"`, **`sectorLocked: true`** (intact)
- **Quarantined legacy records (`analyzeQuarantinedLegacyRows(db)`):**
  - `totalQuarantined`: **`703`**
  - By classification: `VERIFIED_GLOBAL_OWNERSHIP: 386`, `UNRESOLVED_OWNERSHIP: 142`, `VERIFIED_HISTORICAL_RECORD: 132`, `CONFIRMED_DUPLICATE: 27`, `VERIFIED_TENANT_OWNERSHIP: 16`
  - By review state: **`PENDING_REVIEW: 703`**, `APPROVED: 0`, `REJECTED: 0`, `KEEP_QUARANTINED: 0`
  - By collection: `auditLogs: 663`, `notifications: 36`, `users: 2`, `staffProfiles: 2`
- **No staging database points to these institutions; no SQL migration or destructive reset was executed.**

### 9.2 Live Render Protected Institution Verification — **NOT VERIFIED**
- Public endpoints (`/api/health`, `/api/ready`) do not expose institution IDs, `sectorLocked` flags, or quarantine records. Confirming protected institution state on `https://schoolsoul-os.onrender.com/` requires authenticated admin access or a fresh backup export.

---

## 10. V41 Staging Architecture Assessment

Proposed isolated topology alongside `https://schoolsoul-os.onrender.com/`:
- **Staging Web Service:** `schoolsoul-v41-staging` *(note: `deploy/render.staging.yaml` currently uses `schoolsoul-staging` — align name when creating)*
- **Staging PostgreSQL:** `schoolsoul-postgres-staging` (PG `16`, region `frankfurt`, SSL enabled)
- **Staging Database:** `schoolsoul_staging` (owner `schoolsoul_staging_owner`, runtime non-superuser `schoolsoul_app_runtime`)

**Assessment:** **YES — Architecturally SAFE to operate alongside the existing live service**, provided all 7 separation controls are enforced:
1. **Git branch separation:** Push V41.0 to a dedicated `staging` branch (do **not** push to the branch feeding `https://schoolsoul-os.onrender.com/`; disable `autoDeploy` on staging).
2. **Render service separation:** Create a brand-new web service (`schoolsoul-v41-staging`); never reuse or modify the existing `schoolsoul-os` service or its disk.
3. **PostgreSQL separation:** Dedicated `schoolsoul-postgres-staging` / `schoolsoul_staging` — never connect to any DB used by production.
4. **Secret separation:** Generate 3 brand-new distinct 48-byte hex secrets (`JWT_SECRET`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY`) unique to staging.
5. **Backup separation:** Use a dedicated staging S3 bucket/prefix (`schoolsoul-backups/staging/...`) and IAM user with least privilege.
6. **Environment separation:** Set `NODE_ENV=production`, `SCHOOLSOUL_ENV=staging`, `PORT=3000`, `STORAGE_ENGINE=postgres`, `PGSSLMODE=verify-full`, `PAYMENTS_ENABLED=false`.
7. **Tenant-isolation verification:** Run `npx tsx scripts/verifyStagingEnv.ts` and non-superuser RLS checks (`rolsuper = false`, `rolbypassrls = false`, `92` `FORCE RLS` tables) before importing any test data.

**Configuration conflicts noted (do NOT fix during this audit):**
- Root `render.yaml` has `name: schoolsoul-web` and `autoDeploy: true`; avoid Render Blueprint auto-sync against the root file on the live service.
- `deploy/render.staging.yaml` names the staging service `schoolsoul-staging` instead of `schoolsoul-v41-staging` and omits `PORT=3000` and `SCHOOLSOUL_ENV=staging`.
- `server.ts:93` hardcodes `PORT = 3000` (Render defaults to `10000` unless `PORT=3000` is explicitly set).

---

## 11. Deployment Blockers

1. **BLOCKED — Owner Render dashboard audit incomplete:** Service name, branch, attached disk, and existing Render DB inventory are unverified.
2. **BLOCKED — No fresh off-site backup of live Render data:** Live `LocalPersistentStore` data has no verified off-site encrypted backup.
3. **BLOCKED — Managed PostgreSQL 16 staging not provisioned:** `DATABASE_URL` and `schoolsoul_app_runtime` do not exist yet.
4. **BLOCKED — Mandatory V41.0 secrets absent:** `JWT_SECRET`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY` must be generated independently (V41.0 refuses production startup without all three).
5. **BLOCKED — Off-site S3 backup storage & restore drill not executed:** `BACKUP_S3_*` unset; local `cloudBackupProvider` is RAM-only.
6. **BLOCKED — External email provider (`RESEND_*`) unconfigured.**
7. **BLOCKED — `703` quarantined legacy rows (`PENDING_REVIEW`) and `46` human acceptance checks (`0/46` signed off; `23` require physical devices).**

---

## 12. Exact Owner Actions in Execution Order

1. **Inspect existing Render dashboard (read-only)** using Section 6 (confirm service name, branch, auto-deploy, **persistent disk YES/NO**, existing PostgreSQL DBs, and env var names only — zero values).
2. **Capture a fresh backup of live `https://schoolsoul-os.onrender.com/`** using Section 8.1 and store it encrypted off-site with its SHA-256 recorded.
3. **Verify Git branch isolation** in GitHub: confirm which branch deploys live `https://schoolsoul-os.onrender.com/` and create a separate `staging` branch for V41.0.
4. **Provision isolated `schoolsoul-postgres-staging`** (PG `16`, `frankfurt`, SSL enabled, DB `schoolsoul_staging`) — do **not** attach it to the live service.
5. **Create `schoolsoul_app_runtime`** (`NOSUPERUSER NOBYPASSRLS`) and run `runV306Migrations()` using the owner role following `deploy/V41_EXISTING_RENDER_POSTGRES_ACTIVATION.md`.
6. **Create isolated `schoolsoul-v41-staging` web service** (`autoDeploy: false`, `PORT=3000`, `SCHOOLSOUL_ENV=staging`, `STORAGE_ENGINE=postgres`, `PGSSLMODE=verify-full`, 3 distinct secrets, S3 backup vars, Resend vars, `PAYMENTS_ENABLED=false`).
7. **Verify staging** with `npx tsx scripts/verifyStagingEnv.ts`, `GET /api/ready`, `POST /api/v400/run-live-checks`, `POST /api/v370/backup/remote-restore-drill`, and `POST /api/v370/email/test`.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
