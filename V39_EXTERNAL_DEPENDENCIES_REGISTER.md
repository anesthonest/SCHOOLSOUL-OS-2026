# SchoolSoul OS V39.0 — External Dependencies Register

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V39.0

| ID | Dependency | Current State | Owner Action Required |
| --- | --- | --- | --- |
| `DEP-01` | Managed PostgreSQL 16 (SSL + non-superuser role) | `BLOCKED_UNCONFIGURED` | Provision PG 16, create `schoolsoul_app_runtime`, set `DATABASE_URL`, `PGSSLMODE=verify-full`, `STORAGE_ENGINE=postgres` |
| `DEP-02` | 3 Unique Production Secrets | `BLOCKED_UNCONFIGURED` | Generate via `openssl rand -hex 48` for `JWT_SECRET`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY` in hosting secret manager |
| `DEP-03` | HTTPS S3-Compatible Backup Bucket | `BLOCKED_UNCONFIGURED` | Provision bucket + Object Lock, set `BACKUP_S3_*`, run `POST /api/v370/backup/remote-restore-drill` |
| `DEP-04` | Resend Email (Separate Gate) | `BLOCKED_UNCONFIGURED` | Add `RESEND_API_KEY` + verified `RESEND_FROM_EMAIL`, send test email to authorized inbox & verify receipt |
| `DEP-05` | 703 Legacy Quarantined Rows | `AWAITING_HUMAN_REVIEW` | Two-person admin review via `Legacy Quarantine Reconciliation` console (`deploy/V39_LEGACY_QUARANTINE_ADMIN_GUIDE.md`) |
| `DEP-06` | Pilot School & 46-Item UAT (24 Physical Devices) | `NOT_TESTED` | Authorize pilot school and execute physical-device testing + sign-off |
| `DEP-07` | SMS, WhatsApp, Pesapal, MTN MoMo, Airtel Money | `OPTIONAL_DEFERRED` | Remain unset (`PAYMENTS_ENABLED=false`) until explicitly authorized by pilot school |
