# SchoolSoul OS V30.0 — Production Integration Readiness

**Date:** 2026-12-24  
**Runtime Flags:** `cutoverPermitted: false`, `liveSettlementEnabled: false`

## 1. Integration Status Classification

| Integration | Environment Variables Checked | Status | Observed Behavior |
|---|---|---|---|
| Managed PostgreSQL | `DATABASE_URL` (`UNSET`), `STORAGE_ENGINE` (`UNSET`) | `NOT CONFIGURED` | Isolated PGlite schema verified (`V29-02`: 81 tables, 76 FORCE RLS). Fails closed with `503` if `STORAGE_ENGINE=postgres` is forced without DB (`V29-13`). |
| Production Signing Secrets | `JWT_SECRET` (`UNSET`), `QR_SIGNING_SECRET` (`UNSET`) | `NOT CONFIGURED` | Zero hardcoded secret fallbacks remain in `server/` (`V29-10`). Runtime ephemeral random fallback is active for dev only; persistent secrets required before pilot/prod. |
| Pesapal | `PESAPAL_CONSUMER_KEY` (`UNSET`), `PESAPAL_CONSUMER_SECRET` (`UNSET`), `PESAPAL_IPN_SECRET` (`UNSET`) | `NOT CONFIGURED` | `POST /api/market/orders/pesapal-ipn` fails closed with HTTP `503`; no fake `PAID_VERIFIED` fallback (`V29-09`). |
| MTN Mobile Money | `MTN_MOMO_API_KEY` (`UNSET`), `MTN_MOMO_API_USER` (`UNSET`) | `NOT CONFIGURED` | Orders remain `PENDING_BURSAR_VERIFICATION` until verified externally. |
| Airtel Money | `AIRTEL_MONEY_CLIENT_ID` (`UNSET`), `AIRTEL_MONEY_CLIENT_SECRET` (`UNSET`) | `NOT CONFIGURED` | Orders remain `PENDING_BURSAR_VERIFICATION` until verified externally. |
| Flutterwave | `FLW_SECRET_KEY` (`UNSET`), `FLW_WEBHOOK_SECRET` (`UNSET`) | `NOT CONFIGURED` | Hardcoded webhook secret fallbacks removed (`V29-10`). |
| SMS Provider | `AT_API_KEY` (`UNSET`), `SMS_API_KEY` (`UNSET`), `TWILIO_ACCOUNT_SID` (`UNSET`) | `NOT CONFIGURED` | No live SMS delivery verified. |
| WhatsApp Provider | `WHATSAPP_TOKEN` (`UNSET`) | `NOT CONFIGURED` | No live WhatsApp delivery verified. |
| Email / SMTP | `SMTP_HOST` (`UNSET`) | `NOT CONFIGURED` | No live email delivery verified. |
| Off-site Encrypted Backups | `BACKUP_S3_BUCKET` (`UNSET`), `BACKUP_ENCRYPTION_KEY` (`UNSET`) | `NOT CONFIGURED` | Local lossless pre-V29 backups exist (`data/backups/schoolsoul_db_pre_v29_backup.json`, `src_pre_v29_backup.tar.gz`) with SHA-256 verification (`V29-11`), but off-site encrypted replication is not configured. |
| Gemini API (server env) | `GEMINI_API_KEY` (`SET`) | `CONFIGURED BUT NOT VERIFIED` | Key exists in environment; live end-to-end prompt test not executed in V30 scope. |

## 2. Guardrail Confirmation
- No credentials were invented or hardcoded.
- No payment is marked successful without verified provider confirmation.
- Production PostgreSQL cutover and live payment settlement remain intentionally **disabled** (`cutoverPermitted: false`, `liveSettlementEnabled: false`).
