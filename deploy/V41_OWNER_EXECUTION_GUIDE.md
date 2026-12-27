# SchoolSoul OS V41.0 — Owner External Staging Execution Guide

**Developer:** VINEXSAH TECHNOLOGIES  
**Purpose:** Exact owner-led steps to activate a genuine external staging environment using the existing `deploy/render.staging.yaml` blueprint. **Never commit credentials or paste secrets into chat.**

---

## 1. Required Provider Accounts
1. **Hosting + Managed PostgreSQL 16** (e.g. Render using `deploy/render.staging.yaml`, AWS RDS, Neon, or Supabase Postgres 16).
2. **S3-Compatible HTTPS Object Storage** (e.g. AWS S3, Cloudflare R2, Backblaze B2, or Wasabi) with Object Lock / versioning enabled.
3. **Resend Account** with a verified sender domain *(recommended email gate; tracked separately)*.

---

## 2. Database Setup & Runtime Role (Run Once as PG Owner)
```sql
CREATE ROLE schoolsoul_app_runtime
  WITH LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE
  PASSWORD '<STRONG_RANDOM_PASSWORD_SET_IN_CONSOLE>';

GRANT CONNECT ON DATABASE schoolsoul_staging TO schoolsoul_app_runtime;
GRANT USAGE ON SCHEMA public TO schoolsoul_app_runtime;

-- Must return rolsuper = false, rolbypassrls = false
SELECT rolname, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
FROM pg_roles WHERE rolname = 'schoolsoul_app_runtime';
```
After running migrations with the **owner** role, grant DML privileges:
```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO schoolsoul_app_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO schoolsoul_app_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO schoolsoul_app_runtime;
```

---

## 3. Hosting Secret Manager Environment Variables
Generate three independent secrets in your local terminal and enter them **only** in the hosting provider's secret manager:
```bash
openssl rand -hex 48   # -> JWT_SECRET
openssl rand -hex 48   # -> QR_SIGNING_SECRET
openssl rand -hex 48   # -> BACKUP_ENCRYPTION_KEY
```

Set these exact environment variables:
- `NODE_ENV=production`
- `SCHOOLSOUL_ENV=staging`
- `STORAGE_ENGINE=postgres` *(fails closed HTTP 503 if PG is unavailable — never silently writes JSON)*
- `PGSSLMODE=verify-full` *(plus `PGSSLROOTCERT` if your provider supplies a CA bundle)*
- `DATABASE_URL=postgresql://schoolsoul_app_runtime:<PASSWORD>@<HOST>:5432/schoolsoul_staging?sslmode=verify-full`
- `JWT_SECRET`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY` *(three unique keys)*
- `BACKUP_S3_BUCKET`, `BACKUP_S3_REGION`, `BACKUP_S3_ENDPOINT` (`https://...`), `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_RETENTION_DAYS=30`
- `RESEND_API_KEY`, `RESEND_FROM_EMAIL` *(verified domain; separate gate)*
- `PAYMENTS_ENABLED=false` *(keep disabled until pilot authorization)*

---

## 4. Minimum Least-Privilege S3 Bucket Access Policy
Grant the staging IAM user only:
- `s3:PutObject`, `s3:GetObject`, `s3:HeadObject` scoped to `arn:aws:s3:::<STAGING_BACKUP_BUCKET>/schoolsoul-backups/staging/*`
- Deny `s3:DeleteObject` and `s3:PutObjectAcl` for public access; enable default bucket encryption + versioning / Object Lock.

---

## 5. Deploy & Verify Commands
```bash
# 1. Verify connected PG 16, SSL, non-superuser role, RLS & secrets (never uses PGlite/JSON)
npx tsx scripts/verifyStagingEnv.ts

# 2. Trigger live checks from the V40 Staging & Pilot Readiness Dashboard or API:
curl -sf -X POST -H "Authorization: Bearer <ADMIN_JWT>" \
  https://<STAGING_HOST>/api/v400/run-live-checks

# 3. Execute real off-site S3 upload -> HEAD -> download -> isolated restore drill:
curl -sf -X POST -H "Authorization: Bearer <ADMIN_JWT>" \
  https://<STAGING_HOST>/api/v370/backup/remote-restore-drill

# 4. Send real email verification to authorized inbox (separate gate):
curl -sf -X POST -H "Authorization: Bearer <ADMIN_JWT>" -H "Content-Type: application/json" \
  -d '{"to":"<AUTHORIZED_TEST_INBOX>"}' \
  https://<STAGING_HOST>/api/v370/email/test
```

---

## 6. Rollback Procedure
1. Disable auto-deploy and roll back to the previous verified staging image.
2. Restore from an encrypted S3 backup into a **new isolated PostgreSQL database** (never overwrite live/protected data).
3. Run `npx tsx scripts/verifyStagingEnv.ts` against the restored database before pointing `DATABASE_URL` to it.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
