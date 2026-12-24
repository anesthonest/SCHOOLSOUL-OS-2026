# SchoolSoul OS V30.4 — Security & Secrets Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS V30.4  
**Gate Status:** **BLOCKED** for production deployment (Mandatory runtime secrets `JWT_SECRET`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY` are currently `UNSET`; enforcement code **PASS**)

---

## 1. Startup Enforcement & Strength Validation (`server/config/productionSecrets.ts`)

`enforceProductionSecretsOrThrow()` is wired into `server.ts` at startup:
- **Mandatory Secrets Checked:** `JWT_SECRET`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY`.
- **Policy:** Minimum **32 characters**, minimum **8 distinct characters**, rejects known placeholder/default strings (e.g. `schoolsoul-master-secret-key-2026`), and requires all three keys to be distinct from each other.
- **Production Behavior (`NODE_ENV=production`):** **REFUSES STARTUP** with error code `MISSING_PRODUCTION_SECRETS` if any mandatory secret is missing, weak, or reused (`V304-01` PASS).
- **Development Behavior (`NODE_ENV=development`):** Logs non-secret diagnostic notices without printing values so local development stays usable.

## 2. Secret Rotation & Token Revocation (`V304-02` PASS)

- Supports graceful dual-key verification via `JWT_SECRET_PREVIOUS` and `QR_SIGNING_SECRET_PREVIOUS` using constant-time `crypto.timingSafeEqual`.
- `JWT_REVOKE_BEFORE` ISO timestamp invalidates tokens issued before the configured cutoff.
- Zero secret values are ever logged, returned by `/api/v304/readiness`, or written to reports.

## 3. Clean Environment Template

Updated `/.env.example` with complete variable names and descriptions (zero fabricated credentials), covering:
- `STORAGE_ENGINE`, `DATABASE_URL`
- `JWT_SECRET`, `JWT_SECRET_PREVIOUS`, `JWT_REVOKE_BEFORE`, `QR_SIGNING_SECRET`, `QR_SIGNING_SECRET_PREVIOUS`, `BACKUP_ENCRYPTION_KEY`
- `BACKUP_S3_BUCKET`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`
- Pesapal, MTN MoMo, Airtel Money, Bank Webhook, SMS, WhatsApp, Email/SMTP, USSD, and `GEMINI_API_KEY` (server-side only).

## 4. Action Required Before External Pilot

Provision strong, unique `>=32`-character values for `JWT_SECRET`, `QR_SIGNING_SECRET`, and `BACKUP_ENCRYPTION_KEY` in the deployment secret manager before running `NODE_ENV=production`.
