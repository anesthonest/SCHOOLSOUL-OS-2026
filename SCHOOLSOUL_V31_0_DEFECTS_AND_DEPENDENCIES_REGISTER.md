# SchoolSoul OS — V31.0 Outstanding Defects and External Dependencies Register

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**

| ID | Category | Description | Severity | Status | Resolution Owner |
|---|---|---|---|---|---|
| `DEF-01` | Fixed in V31.0 | `ss_v306_integration_configs` / `ss_v306_governance_records` CHECK constraint mismatch (`23514`) on custom `record_type` values | High | **CLOSED** | Fixed in `v310RouteMigrationHelper.ts` + 5 route bindings |
| `DEP-01` | External Infra | Managed PostgreSQL (`DATABASE_URL`, `STORAGE_ENGINE=postgres`) not provisioned | Blocker | **BLOCKED** | DevOps / Infrastructure |
| `DEP-02` | Security | Production `JWT_SECRET`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY` unset | Blocker | **BLOCKED** | Security / DevOps |
| `DEP-03` | Recovery | Off-site encrypted S3 backup bucket (`BACKUP_S3_*`) unset | Blocker | **BLOCKED** | DevOps |
| `DEP-04` | Payments | Pesapal, MTN MoMo, and Airtel Money production credentials unset | Blocker | **BLOCKED** | Finance / Provider Onboarding |
| `DEP-05` | Messaging | SMS (Twilio), Email (Resend/SMTP), and WhatsApp API credentials unset | High | **BLOCKED** | Operations / Provider Onboarding |
| `DEP-06` | Architecture | Legacy JSON sub-handlers inside the 18 newly migrated routes still run in dev JSON mode (fail-closed `503` in PG mode); deep normalization recommended post-pilot | Medium | **OPEN** | Engineering |
| `DEP-07` | UAT | Human 30-workflow acceptance testing, physical camera QR scan, and multi-day rural offline sync drills | Blocker | **NOT TESTED** | Pilot School Team |
