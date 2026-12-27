# SCHOOLSOUL OS V34.0 — PRODUCTION SECRETS READINESS REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Workstream C Status:** **`BLOCKED`** *(Mandatory Production Secrets Unset in Current Environment)*  
**Startup Validator:** `/server/config/productionSecrets.ts`

---

## Live Environment Audit (SET/UNSET Only — Zero Values Exposed)

| Secret Variable | Minimum Requirement | Current Status |
|-----------------|---------------------|----------------|
| `JWT_SECRET` | Unique, `>=32` chars, `>=8` distinct chars, non-default | **UNSET** |
| `QR_SIGNING_SECRET` | Unique, `>=32` chars, distinct from `JWT_SECRET` | **UNSET** |
| `BACKUP_ENCRYPTION_KEY` | Unique, `>=32` chars, distinct from JWT & QR keys | **UNSET** |
| `DATABASE_URL` | Managed PostgreSQL TLS connection string | **UNSET** |
| Payment/Messaging Keys | Provider-issued secrets | **UNSET** |

## Verified Startup & Rotation Controls (`V34-02`)

- **Refuses Production Boot:** Verified `enforceProductionSecretsOrThrow({ NODE_ENV: 'production' })` throws `PRODUCTION STARTUP REFUSED` when secrets are missing, short, weak, forbidden defaults, or reused across security domains.
- **Rotation Support:** Constant-time HMAC verifier `verifyHmacWithKeyRotation()` supports dual active + `*_PREVIOUS` key grace windows (`JWT_SECRET_PREVIOUS`, `QR_SIGNING_SECRET_PREVIOUS`).
- **Emergency Revocation:** `JWT_REVOKE_BEFORE` ISO timestamp cutoff immediately invalidates tokens issued prior to the incident timestamp.

## Required External Rotation & Recovery Procedure

1. Generate 3 distinct 48-byte CSPRNG values via your secrets manager (never commit to git or paste in chat/reports).
2. During scheduled rotation: place old key in `*_PREVIOUS`, deploy new primary key, monitor for 24h, then remove `*_PREVIOUS`.
3. During suspected compromise: rotate immediately AND set `JWT_REVOKE_BEFORE` to current UTC ISO timestamp.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
