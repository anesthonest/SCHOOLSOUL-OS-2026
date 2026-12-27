# SchoolSoul OS V41.0 — External Dependencies

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V41.0

| Dependency | Status | Owner Action |
| --- | --- | --- |
| Managed PostgreSQL 16 (SSL + `schoolsoul_app_runtime`) | `BLOCKED_UNCONFIGURED` | Provision PG 16, run role SQL, set `DATABASE_URL` + `PGSSLMODE=verify-full` + `STORAGE_ENGINE=postgres` |
| 3 Independent Production Secrets | `BLOCKED_UNCONFIGURED` | Generate via `openssl rand -hex 48` in hosting secret manager |
| HTTPS S3-Compatible Bucket + Object Lock | `BLOCKED_UNCONFIGURED` | Provision bucket, set `BACKUP_S3_*`, run remote restore drill |
| Resend Email (Verified Domain) | `BLOCKED_UNCONFIGURED` | Configure `RESEND_API_KEY` + `RESEND_FROM_EMAIL`, verify real inbox receipt |
| Optional Payments & Messaging | `OPTIONAL_DEFERRED` | Keep `PAYMENTS_ENABLED=false` until authorized by pilot school |
| 703 Legacy Quarantine Review | `PENDING_HUMAN` | Two-person admin review (`0/703` completed) |
| 46-Item Human Acceptance (`23` physical devices) | `PENDING_HUMAN` | Execute real human & physical-device testing (`0/46`) |
| Authorized Pilot School | `PENDING_HUMAN` | Complete 18-step onboarding on dedicated non-protected tenant (`0/18`) |
