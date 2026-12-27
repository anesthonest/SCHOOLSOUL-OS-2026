# SchoolSoul OS V38.0 — Exact External Staging Operator Guide

**Developer:** VINEXSAH TECHNOLOGIES  
**Purpose:** Step-by-step instructions to provision, connect, verify, and roll back a **genuinely external managed staging environment** without exposing secrets in source control or chat.

---

## 1. Required Managed Services & Secret Manager Slots

| Service | Purpose | Environment Variable(s) (Hosting Secret Manager Only) |
| --- | --- | --- |
| Managed PostgreSQL 16 (isolated staging DB) | Operational storage with SSL & RLS | `DATABASE_URL` *(runtime role)*, `PGSSLMODE=verify-full`, optional `PGSSLROOTCERT`, `STORAGE_ENGINE=postgres` |
| Hosting Secret Manager | Three unique `>= 48`-byte random keys | `JWT_SECRET`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY` |
| S3-Compatible Object Storage (HTTPS + Object Lock) | Encrypted off-site backups & remote restore | `BACKUP_S3_BUCKET`, `BACKUP_S3_REGION`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_RETENTION_DAYS=30` |
| Resend (Verified Sender Domain) | Minimum recommended external email provider | `RESEND_API_KEY`, `RESEND_FROM_EMAIL` |

*(Optional providers — SMS, WhatsApp, Pesapal, MTN MoMo, Airtel Money — remain unset until an authorized pilot school requires them.)*

---

## 2. Generate Three Distinct Secrets (Run Locally in Operator Shell — Never Paste into Chat)

```bash
# Run once per secret and paste directly into your hosting secret manager:
openssl rand -hex 48   # -> JWT_SECRET
openssl rand -hex 48   # -> QR_SIGNING_SECRET
openssl rand -hex 48   # -> BACKUP_ENCRYPTION_KEY
```

---

## 3. Provision Non-Superuser PostgreSQL Runtime Role (Run Using Owner Account Once)

```sql
-- Replace <STRONG_RUNTIME_PASSWORD> in your secure SQL console (never commit)
CREATE ROLE schoolsoul_app_runtime
  WITH LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE
  PASSWORD '<STRONG_RUNTIME_PASSWORD>';

GRANT CONNECT ON DATABASE schoolsoul_staging TO schoolsoul_app_runtime;
GRANT USAGE ON SCHEMA public TO schoolsoul_app_runtime;

-- Confirm privileges (expected: rolsuper = false, rolbypassrls = false)
SELECT rolname, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
FROM pg_roles
WHERE rolname = 'schoolsoul_app_runtime';
```

After running migrations with the **owner** account, grant DML privileges to the runtime role:

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO schoolsoul_app_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO schoolsoul_app_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO schoolsoul_app_runtime;
```

---

## 4. Deploy, Migrate & Verify Staging

```bash
# 1. Build & start using deploy/render.staging.yaml (or equivalent host)
npm install --include=dev && npm run build
npm start

# 2. Check liveness & SSL/pool diagnostics (admin Bearer token required for /api/v370/*)
curl -sf https://<STAGING_HOST>/api/health
curl -sf -H "Authorization: Bearer <ADMIN_JWT>" https://<STAGING_HOST>/api/v370/postgres/diagnostics
curl -sf -H "Authorization: Bearer <ADMIN_JWT>" https://<STAGING_HOST>/api/v370/secrets/status

# Expected:
# - /api/health -> HTTP 200, database.postgresActive = true
# - /api/v370/postgres/diagnostics -> ssl.sslEnabled = true, ssl.pgSslMode = "verify-full"
# - /api/v370/secrets/status -> allMandatoryValid = true, secretValuesExposed = false

# 3. Execute real off-site S3 upload -> HEAD -> download -> isolated restore drill
curl -sf -X POST -H "Authorization: Bearer <ADMIN_JWT>" \
  https://<STAGING_HOST>/api/v370/backup/remote-restore-drill
# Expected: status = "VERIFIED", remoteHeadConfirmed = true, sha256Match = true, isolatedRestoreVerified = true

# 4. Send real verification email to an authorized VINEXSAH inbox
curl -sf -X POST -H "Authorization: Bearer <ADMIN_JWT>" -H "Content-Type: application/json" \
  -d '{"to":"<AUTHORIZED_TEST_INBOX>"}' \
  https://<STAGING_HOST>/api/v370/email/test
# Expected: HTTP 200, record.status = "PROVIDER_ACCEPTED" (then verify actual inbox receipt)
```

---

## 5. Rollback Procedure

1. Pause staging traffic or disable auto-deploy on the hosting platform.
2. Redeploy the previous healthy application build image.
3. If a staging database change must be reverted, restore from the verified S3 encrypted backup into a **new isolated PostgreSQL database** (never overwrite the live/protected baseline), verify record counts and RLS checks, then switch staging `DATABASE_URL` to the restored database.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
