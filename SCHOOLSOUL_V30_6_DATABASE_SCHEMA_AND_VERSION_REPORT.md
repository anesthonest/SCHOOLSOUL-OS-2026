# SchoolSoul OS V30.6 — Database Schema & Version Control Report

**Product:** SchoolSoul OS V30.6  
**Developer:** VINEXSAH TECHNOLOGIES  
**Audit Date:** 2026-12-25

---

## 1. Preserved Legacy Marker Explanation

`schemaVersion: "2026.9.0"` in `data/schoolsoul_db.json` remains **intentionally untouched**. As verified in V30.5 (`server/db/migrations.ts:98`, `CURRENT_SCHEMA_VERSION = '2026.9.0'`), it is the V9.0 base compatibility marker keeping V9–V27 regression checks green. All **17** additive release version markers (`v13SchemaVersion` → `v29SchemaVersion = "2026.29.0"`) remain intact.

---

## 2. Authoritative Forward-Only Migration Registry (`server/db/relational/v306MigrationRegistry.ts`)

| Order | Version | Description | SHA-256 Checksum Verified |
|---|---|---|---|
| 1 | `2026.22.0` | Core normalized relational schema, FORCE RLS, immutable payment trigger | YES |
| 2 | `2026.23.0` | Notices, notifications, payment allocations, discipline, config & SoD approvals | YES |
| 3 | `2026.24.0` | Identity, memberships, sessions, auth events, recovery & onboarding | YES |
| 4 | `2026.25.0` | Student docs, timeline, digital IDs, nursery, boarding/exeats, comms & accounting | YES |
| 5 | `2026.26.0` | Grading scales, PLE readiness, transcripts SoD, TVET & finance periods | YES |
| 6 | `2026.27.0` | Early warning rules/alerts, interventions, forecasts, AI audit & automation | YES |
| 7 | `2026.30.5` | QR invitations, community groups/messages, market coupons/orders & tx index | YES |
| 8 | `2026.30.6` | 11 domain repositories (FORCE RLS) + global `ss_v306_migration_checksums` ledger | YES |

---

## 3. Relational Schema Totals & Integrity Controls

- **Total Base Tables (isolated PGlite):** **98** (`86` from V22–V30.5 + `11` V30.6 tenant-scoped + `1` global `ss_v306_migration_checksums`)
- **Total FORCE RLS Tables:** **92** (`81` from V22–V30.5 + `11` V30.6 tenant-scoped)
- **Migration Locking:** Uses PostgreSQL advisory lock (`pg_try_advisory_lock(202630601)` / `pg_advisory_unlock`) with explicit `SINGLE_CONNECTION_FALLBACK` reporting for embedded PGlite.
- **Drift / Tamper Detection:** Tampering with a recorded SHA-256 checksum throws `MIGRATION_CHECKSUM_MISMATCH` and rolls back without overwriting migration history (`V306-01`: `driftCaught=true`).
- **Idempotency:** Running `runV306Migrations()` twice back-to-back completes cleanly with zero mismatches (`idempotent=true`).
- **Empty-DB Fix Delivered in V30.6:** Fixed `inspectPostgresSchemaHealth()` (`server/db/relational/v304MigrationTooling.ts`) to handle brand-new reachable PostgreSQL databases lacking `ss_schema_migrations` so they correctly report `MIGRATIONS_PENDING` instead of `DATABASE_UNAVAILABLE`.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
