# SCHOOLSOUL OS V33.0 — PRODUCTION INFRASTRUCTURE BLOCKERS

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V33.0  
**Scope:** External Infrastructure & Onboarding Gates Blocking Cutover / Pilot Launch

---

## Environment & Provider Status (No Secret Values Exposed)

| Infrastructure / Provider | Env Key(s) Required | Current Status | Blocks |
|---------------------------|---------------------|----------------|--------|
| Managed Staging & Production PostgreSQL | `DATABASE_URL`, `STORAGE_ENGINE=postgres` | **UNSET** | Live cutover & staging migration rehearsal |
| Production JWT Signing | `JWT_SECRET` | **UNSET** | Production boot (`enforceProductionSecretsOrThrow`) |
| Production QR Signing | `QR_SIGNING_SECRET` | **UNSET** | Production QR identity signatures |
| Encrypted Off-Site Backups | `BACKUP_ENCRYPTION_KEY`, `BACKUP_S3_*` | **UNSET** (`0` `.enc`, `0` off-site) | Disaster recovery & off-site restore drill |
| Payment Gateways | `PESAPAL_*`, `MTN_MOMO_*`, `AIRTEL_MONEY_*` | **BLOCKED (UNSET)** | Live school fee / market settlement |
| Messaging Providers | `TWILIO_*`, `WHATSAPP_*`, `RESEND_*` / `SMTP_*` | **UNCONFIGURED (UNSET)** | Live SMS, WhatsApp, and email notifications |
| Gemini AI (Advisory Only) | `GEMINI_API_KEY` | **CONFIGURED** (Not autonomous) | Advisory insights only |

## Backup Inventory Honesty Note

`data/backups/` holds **31** local entries (`19` `.json` snapshots, `12` `.tar.gz` archives, **`0`** `.enc` encrypted backups, **`0`** off-site S3 uploads). Local files on the same host are **not** off-site disaster-recovery backups.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
