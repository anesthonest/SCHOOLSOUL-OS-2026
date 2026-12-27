# SchoolSoul OS V39.0 — Staging Activation & Secret Key Rotation Runbook

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V39.0  
**Scope:** External managed PostgreSQL 16 staging, independent secrets, zero-downtime key rotation, HTTPS S3 encrypted backups, remote restore drill, Resend email verification, and rollback.  
**Security Rule:** Never commit secrets, never paste secrets into chat, and never substitute local storage for external staging verification.

---

## 1. Staging Activation Steps

1. Provision an isolated managed **PostgreSQL 16** database (`schoolsoul_staging`) using `deploy/render.staging.yaml` or an equivalent cloud provider.
2. Create the dedicated non-superuser runtime role (`schoolsoul_app_runtime`) with `NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE` using the SQL in `deploy/V38_STAGING_OPERATOR_GUIDE.md`.
3. Set `SCHOOLSOUL_ENV=staging`, `NODE_ENV=production`, `STORAGE_ENGINE=postgres`, `PGSSLMODE=verify-full`, optional `PGSSLROOTCERT`, and runtime `DATABASE_URL` inside the hosting secret manager.
4. Generate three independent secrets in your local operator shell and paste each directly into the hosting secret manager:
   ```bash
   openssl rand -hex 48   # -> JWT_SECRET
   openssl rand -hex 48   # -> QR_SIGNING_SECRET
   openssl rand -hex 48   # -> BACKUP_ENCRYPTION_KEY
   ```
5. Provision an HTTPS S3-compatible bucket with Object Lock / versioning and configure `BACKUP_S3_BUCKET`, `BACKUP_S3_REGION`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, and `BACKUP_RETENTION_DAYS=30`.
6. Optionally configure Resend (`RESEND_API_KEY`, `RESEND_FROM_EMAIL` on a verified domain). Leave `PAYMENTS_ENABLED=false` until pilot authorization.
7. Run the real staging verifier (never falls back to PGlite or JSON):
   ```bash
   npx tsx scripts/verifyStagingEnv.ts
   ```
8. Verify remote backup upload, HEAD check, download, checksum match, and isolated restore:
   ```bash
   curl -sf -X POST -H "Authorization: Bearer <ADMIN_JWT>" \
     https://<STAGING_HOST>/api/v370/backup/remote-restore-drill
   ```
9. Verify outbound email (separate gate) using an authorized VINEXSAH test inbox:
   ```bash
   curl -sf -X POST -H "Authorization: Bearer <ADMIN_JWT>" -H "Content-Type: application/json" \
     -d '{"to":"<AUTHORIZED_TEST_INBOX>"}' \
     https://<STAGING_HOST>/api/v370/email/test
   ```

---

## 2. Zero-Downtime Secret Key Rotation Procedure

### A. `JWT_SECRET`
1. Copy the current `JWT_SECRET` value into `JWT_SECRET_PREVIOUS`.
2. Generate a new 48-byte key (`openssl rand -hex 48`) and set it as `JWT_SECRET`.
3. Restart staging. Existing tokens continue to verify during the grace window; all newly issued tokens use the new key.
4. After the maximum session TTL expires, remove `JWT_SECRET_PREVIOUS`.
5. For emergency compromise, set `JWT_REVOKE_BEFORE=<ISO_TIMESTAMP>` to immediately reject older tokens.

### B. `QR_SIGNING_SECRET`
1. Copy the current `QR_SIGNING_SECRET` value into `QR_SIGNING_SECRET_PREVIOUS`.
2. Set a newly generated 48-byte key as `QR_SIGNING_SECRET`.
3. Restart staging. Existing unexpired QR codes verify against `PREVIOUS`; new QR codes are signed with the new primary key.
4. After old invitations expire or are reissued, clear `QR_SIGNING_SECRET_PREVIOUS`.

### C. `BACKUP_ENCRYPTION_KEY`
1. Copy the current `BACKUP_ENCRYPTION_KEY` into `BACKUP_ENCRYPTION_KEY_PREVIOUS` so older encrypted archives remain decryptable during transition.
2. Set a newly generated 48-byte key as `BACKUP_ENCRYPTION_KEY`.
3. Trigger a fresh encrypted backup + remote restore drill under the new key.
4. Re-encrypt retained historical backups if required, confirm checksums and isolated restore, and only then retire `BACKUP_ENCRYPTION_KEY_PREVIOUS`.
5. Never delete the previous key while any retained backup depends on it.

---

## 3. Rollback Procedure
- Pause staging traffic and redeploy the previous verified build.
- For database recovery, restore an encrypted S3 backup into a **new isolated PostgreSQL database** (never overwrite live/protected records), verify schema, RLS, and record counts, then point staging `DATABASE_URL` to the restored database.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
