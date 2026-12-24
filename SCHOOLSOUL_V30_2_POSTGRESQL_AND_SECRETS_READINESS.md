# SchoolSoul OS V30.2 — PostgreSQL & Secrets Readiness

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS (`29.0.0-RC1` / Schema `2026.29.0`)  
**Inspection Date:** 2026-12-24  
**Security Rule:** Zero secret values are exposed in this report, source code, or browser responses.

---

## 1. Infrastructure & Secret Configuration Matrix

| Service / Secret | Runtime Status | Required External Account / Credential | Safe Setup Procedure | Verification Procedure | Failure Behavior | Production Activation Permitted? |
| --- | --- | --- | --- | --- | --- | --- |
| **Managed PostgreSQL** (`DATABASE_URL`, `STORAGE_ENGINE=postgres`) | **`UNSET`** *(local JSON store active)* | Cloud SQL / managed Postgres 15+ instance with TLS & least-privilege app role | Provision DB, run `initializeV27RelationalSchema`, migrate JSON copy via `migrateJsonDataToPostgres` + `migrateV24IdentityDataToPostgres`, verify `81` tables / `76` FORCE RLS, set `DATABASE_URL` & `STORAGE_ENGINE=postgres` in hosting secret manager | `GET /api/health` shows `postgresActive: true`; confirm RLS cross-tenant query returns 0 rows; run count reconciliation | Fails closed **`503 POSTGRES_REQUIRED_UNAVAILABLE`** if `STORAGE_ENGINE=postgres` without DB (`V29-13`) | **NO** |
| **JWT Signing Secret** (`JWT_SECRET`) | **`UNSET`** | CSPRNG secret (`>= 64` hex chars) | Generate offline (`openssl rand -hex 32`), store ONLY in server secret manager (never `.env` committed or `VITE_*`) | Confirm login succeeds across server restarts; confirm tampered token returns `401` | Runtime fallback uses ephemeral/local file — unsafe for multi-instance prod | **NO** |
| **QR Signing Secret** (`QR_SIGNING_SECRET`) | **`UNSET`** | CSPRNG secret (`>= 64` hex chars) | Generate independently from `JWT_SECRET`, store in server secret manager | Issue QR credential/invite, verify signature passes; alter 1 char and confirm rejection | Fails closed (zero hardcoded signing fallbacks verified by `V29-10`) | **NO** |
| **Secret Rotation** | **`NOT SCHEDULED`** | Hosting secret manager + rotation runbook | Rotate every 90 days (or immediately on exposure): dual-verify old/new briefly for JWT/QR or drain sessions cleanly; log rotation timestamp in audit trail | Verify newly issued tokens verify with new secret & retired secret rejects after grace window | Unauthorized / expired tokens return `401` | **NO** |
| **Encrypted Off-Site Backups** (`BACKUP_S3_BUCKET`, `BACKUP_ENCRYPTION_KEY`) | **`UNSET`** | Object storage bucket (private, versioning + Object Lock) + separate `>= 32`-char AES-256-GCM passphrase | Create private bucket with IAM write-only policy for app, store passphrase in KMS/secret manager separately from bucket | Upload encrypted envelope (`createEncryptedLosslessBackup`), run isolated restore drill | Refuses weak/missing keys (zero hardcoded fallbacks) | **NO** |
| **Pesapal Payments** (`PESAPAL_CONSUMER_KEY`, `PESAPAL_CONSUMER_SECRET`, `PESAPAL_WEBHOOK_SECRET`) | **`UNSET`** | Verified Pesapal merchant account + registered IPN URL | Configure in server secret manager; register HTTPS IPN URL; keep `PESAPAL_ENVIRONMENT=sandbox` until live sign-off | Sandbox checkout + signed IPN transitions order to `PAID_VERIFIED`; unsigned IPN rejected | Fails closed **`503`** (`paymentsEnabled: false`, `ipnConfigured: false`) | **NO** |
| **Mobile Money / Cards** (`MTN_MOMO_*`, `AIRTEL_MONEY_*`, `FLW_SECRET_KEY`, `STRIPE_SECRET_KEY`) | **`UNSET`** | Merchant API accounts | Store keys server-side only; configure webhook signing secrets | Sandbox test confirming idempotent replay handling | Orders remain `PENDING_VERIFICATION`; no fake settlement | **NO** |
| **Messaging** (`AFRICASTALKING_API_KEY`, `SMS_API_KEY`, `SMTP_HOST`, `TWILIO_ACCOUNT_SID`, `WHATSAPP_TOKEN`) | **`UNSET`** | SMS / SMTP / WhatsApp Business accounts | Store keys server-side only; configure sender ID / SPF+DKIM for email | Send test to internal QA phone/inbox; confirm delivery receipt | Reports **`UNCONFIGURED_PROVIDER`** honestly without corrupting records | **NO** |
| **AI Provider** (`GEMINI_API_KEY`) | **`SET`** | Server-side Gemini API key (already present in env) | Already isolated server-side; autonomous decisions disabled (`403`) & PII redacted (`V29-12`) | Verify prompt PII redaction & `AI_AUTONOMOUS_DECISION_BLOCKED` | Guardrails remain active; non-AI workflows continue normally | **YES (Assistive Only)** |
| **Production Deployment Config** | **`DEVELOPMENT`** | Container hosting, TLS cert, custom domain, `NODE_ENV=production`, `trust proxy` | Set `NODE_ENV=production`, enforce HTTPS, keep `cutoverPermitted: false` until pilot gates signed off | Probe `/api/health`, `/api/ready`, unauth `401`, CSP/CORS headers | Safe default: `cutoverPermitted: false`, `liveSettlementEnabled: false` | **NO** |

## 2. Summary

**Infrastructure Readiness Gate: `BLOCKED` pending external provisioning** of managed PostgreSQL, server signing secrets, encrypted off-site backup credentials, and chosen payment/messaging provider accounts.
