# SCHOOLSOUL OS V34.0 — OUTSTANDING EXTERNAL DEPENDENCIES REGISTER

**Developer:** VINEXSAH TECHNOLOGIES

---

## External Blockers Remaining Before Controlled Pilot Ready

| ID | Dependency | Current Status | Owner | Exit Criterion |
|----|------------|----------------|-------|----------------|
| EXT-01 | Managed PostgreSQL 15+ (staging + production) with TLS | **BLOCKED (`DATABASE_URL` unset)** | Hosting / Infra | Staging migration rehearsal, row/financial match, RLS, restart & rollback verified |
| EXT-02 | Unique production secrets (`JWT_SECRET`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY`) | **BLOCKED (all 3 unset)** | Security / Ops | Injected via secrets manager; `NODE_ENV=production` startup passes |
| EXT-03 | S3-compatible encrypted off-site backup destination (`BACKUP_S3_*`) | **BLOCKED (all unset; `0` `.enc`, `0` off-site)** | Hosting / Ops | Encrypted upload + isolated decrypt/restore drill with measured RTO |
| EXT-04 | Payment gateways (`Pesapal`, `MTN MoMo`, `Airtel Money`) | **BLOCKED (all unset)** | Vendor / Finance | Sandbox & live test payment + IPN verification |
| EXT-05 | Messaging providers (`Twilio SMS`, `WhatsApp`, `Resend/SMTP`) | **UNCONFIGURED (all unset)** | Vendor / Ops | Real handset/inbox delivery verification + SPF/DKIM/DMARC |
| EXT-06 | 46-item physical-device human acceptance testing | **NOT_TESTED (`0/46`)** | Pilot Schools / QA | Real tester sign-off recorded via `POST /api/v320/acceptance/record` |
| DATA-01 | Archive/review `196` exact-dup `marketListings` rows & `2` missing-`schoolId` `Former Headteacher` accounts | **DEFERRED TO STAGING** | Operator / Data Owner | Reviewed during staging migration window without touching live JSON |

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
