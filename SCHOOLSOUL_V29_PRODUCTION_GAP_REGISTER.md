# SchoolSoul OS V29.0 — Production Gap Register

| ID | Gap | Severity | Classification | Required Action |
|---|---|---|---|---|
| `PG-01` | Remote managed PostgreSQL 15+ not provisioned or tested | **HIGH** | `EXTERNAL_DEPENDENCY` | Provision TLS-enabled PG, set `DATABASE_URL`, apply 81-table schema with `NOBYPASSRLS` |
| `PG-02` | `66` files / `982` JSON operational call sites remain (`594` reads, `388` writes) | **HIGH** | `NOT_COMPLETE` | Migrate remaining operational routes to transactional PG repositories before cutover |
| `PG-03` | `JWT_SECRET` env var `UNSET` (dev uses ephemeral runtime secret) | **HIGH** | `EXTERNAL_DEPENDENCY` | Set high-entropy `JWT_SECRET` in production secret manager |
| `PG-04` | Payment gateways (`PESAPAL_*`, `FLUTTERWAVE_*`) `UNSET` | **HIGH** | `EXTERNAL_DEPENDENCY` | Configure live merchant keys + webhook secrets; run sandbox→live reconciliation |
| `PG-05` | Communication providers (`AFRICASTALKING_*`, `WHATSAPP_*`, `SMTP_*`) `UNSET` | **MEDIUM** | `EXTERNAL_DEPENDENCY` | Configure credentials and verify delivery receipts |
| `PG-06` | Physical multi-device offline sync field testing pending | **MEDIUM** | `REQUIRES_PHYSICAL_FIELD_TESTING` | Test 2–3 physical devices across airplane-mode reconnect and conflict UI |
| `PG-07` | Off-host encrypted scheduled backups not configured | **HIGH** | `EXTERNAL_DEPENDENCY` | Enable automated KMS-encrypted object storage backups + quarterly restore drill |
| `PG-08` | UNEB / EMIS authority APIs (`EMIS_API_KEY`) `UNSET` | **LOW** | `EXTERNAL_DEPENDENCY` | Obtain official partner credentials when integrating national portals |
| `PG-09` | Legacy data advisories (`9` empty password hashes, `45` orphan account requests) | **LOW** | `DATA_HYGIENE` | Review with school administrators before production PG enforcement |
