# SchoolSoul OS — V24.0 Rollback and Recovery Guide

**Release:** V24.0 (`2026.24.0`)  
**Current Live Mode:** `JSON_OPERATIONAL_STORAGE` (`cutoverPermitted: false`)

## 1. Pre-V24 Verified Backups

| Artifact | Size | SHA-256 |
|---|---:|---|
| `data/backups/schoolsoul_db_pre_v24_backup.json` | `4.2M` | `cccb37c285e6aac681436349ed76449b0215916685d9ef990ad9db9ab3ac4910` |
| `data/backups/src_pre_v24_backup.tar.gz` | `31M` | `fe04a419ed65dd8d8dd9c4f3adc923d7a790ab831ab89056abede9b63bbd5eb7` |

Live `data/schoolsoul_db.json` matches the pre-V24 backup byte-for-byte (`cccb37c285e6aac681436349ed76449b0215916685d9ef990ad9db9ab3ac4910`).

## 2. Additive JSON Metadata Rollback

- V24 additive JSON migrations (`server/db/v24IdentityMigration.ts`) are non-destructive and reversible in memory (`V24-L-01`: `version=2026.24.0, migrated=false, alreadyCurrent=true, rolledBack=true`).
- Never overwrite `data/schoolsoul_db.json` in place without verifying a checksum match and stopping the server first.

## 3. PostgreSQL Runtime Rollback (Post-Cutover Safety Procedure)

If PostgreSQL is later enabled (`STORAGE_ENGINE=postgres` + `DATABASE_URL`) and must be rolled back:

1. **Immediate traffic fallback:** Unset `STORAGE_ENGINE=postgres` (revert to `JSON_OPERATIONAL_STORAGE`) only after confirming no un-synced PostgreSQL writes occurred — or enter maintenance mode first and export delta records.
2. **Schema rollback:** V24 tables (`ss_onboarding_registrations` and the 8 tenant-scoped `V24_TENANT_SCOPED_TABLES`) are purely additive and do not alter V22/V23 core tables (`ss_roles`, `ss_system_config`, finance, or academics). Pre-V24 application code continues operating against V23.0 schema (`validateSessionState` gracefully respects the `2026.24.0` row in `ss_schema_migrations`).
3. **Source rollback (last resort):** Restore from `data/backups/src_pre_v24_backup.tar.gz` and verify `sha256sum` before rebuilding.

## 4. Cutover Readiness Gate

Production cutover remains **disabled** (`cutoverPermitted: false`, `liveSettlementEnabled: false`) until:
- A real managed PostgreSQL instance (`DATABASE_URL`) is provisioned.
- Non-superuser application credentials (`NOBYPASSRLS`) and TLS are configured.
- All V22, V23, and V24 suites pass against the target managed PostgreSQL instance.
- Remaining operational modules (students, academics, exams, finance) complete migration and reconciliation.
