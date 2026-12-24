# SchoolSoul OS V30.1 — External Integration Status

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS (`29.0.0-RC1` / Schema `2026.29.0`)  
**Date:** 2026-12-24  
**Live Environment Flags:** `cutoverPermitted: false` | `liveSettlementEnabled: false`

---

## 1. Environment Variable & Provider Matrix

Inspected directly from runtime `process.env` on `2026-12-24` (values never exposed):

| Category | Integration / Variable | Configured? | Operational Behavior | Live Verification Status |
| --- | --- | --- | --- | --- |
| AI | `GEMINI_API_KEY` | **SET** | Autonomous decisions blocked (`403`); PII redaction active (`V29-12`) | Guardrail verified; live external prompt quality NOT tested in V30.1 |
| Database | `DATABASE_URL` | **UNSET** | Local JSON store active (`data/schoolsoul_db.json`) | `BLOCKED` (PostgreSQL schema/RLS verified in PGlite only: 81 tables, 76 FORCE RLS) |
| Database | `STORAGE_ENGINE` | **UNSET** | Fails closed `503` if set to `postgres` without DB (`V29-13`) | `BLOCKED` |
| Auth / Crypto | `JWT_SECRET` | **UNSET** | Must be provisioned for pilot/production | `NOT CONFIGURED` |
| QR Signing | `QR_SIGNING_SECRET` | **UNSET** | Zero hardcoded fallbacks (`V29-10`) | `NOT CONFIGURED` |
| Payments | `PESAPAL_CONSUMER_KEY` | **UNSET** | `ipnConfigured: false`, `paymentsEnabled: false`, IPN returns `503` | `BLOCKED` (fail-closed verified) |
| Payments | `MTN_MOMO_API_KEY` | **UNSET** | No fake settlement (`PENDING_VERIFICATION` only) | `BLOCKED` |
| Payments | `AIRTEL_MONEY_CLIENT_ID` | **UNSET** | No fake settlement | `BLOCKED` |
| Payments | `FLW_SECRET_KEY` | **UNSET** | No fake settlement | `BLOCKED` |
| SMS | `AT_API_KEY` (Africa's Talking) | **UNSET** | Delivery disabled / unconfigured | `BLOCKED` |
| SMS | `SMS_API_KEY` | **UNSET** | Delivery disabled / unconfigured | `BLOCKED` |
| Email | `SMTP_HOST` | **UNSET** | Delivery disabled / unconfigured | `BLOCKED` |
| Messaging | `TWILIO_ACCOUNT_SID` | **UNSET** | Delivery disabled / unconfigured | `BLOCKED` |
| Messaging | `WHATSAPP_TOKEN` | **UNSET** | Delivery disabled / unconfigured | `BLOCKED` |
| Backups | `BACKUP_S3_BUCKET` | **UNSET** | Local pre-V29 backups exist in `data/backups/` | `BLOCKED` (no off-site replication) |
| Backups | `BACKUP_ENCRYPTION_KEY` | **UNSET** | Local backups unencrypted in workspace | `BLOCKED` |
| National Exam Body | UNEB API | **NOT CONNECTED** | Explicitly reports `officialUnebConnected: false` | Honest / non-connected |
| External Source Archive | `SCHOOLSOUL-OS-2026-main.zip` | **INACCESSIBLE** | Not present in workspace | Not claimed |

---

## 2. Fail-Closed Guarantees Verified

- `POST /api/market/orders/pesapal-ipn` returns **HTTP `503`** when unconfigured (no fake confirmation).
- `GET /api/health` explicitly reports `paymentsEnabled: false`, `ipnConfigured: false`, `ipnIdMasked: "NOT_CONFIGURED"`, `postgresActive: false`, `cutoverPermitted: false`, `liveSettlementEnabled: false`.
- Unconfigured `STORAGE_ENGINE=postgres` returns **HTTP `503 POSTGRES_REQUIRED_UNAVAILABLE`** (`V29-13`).
- Offline/unverified payments never fabricate `PAID_VERIFIED` status (`V29-09`).
