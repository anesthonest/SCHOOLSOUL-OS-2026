# SCHOOLSOUL OS V28.0 — RELEASE MANIFEST

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS  
**Build Status:** **CONTROLLED PILOT RELEASE CANDIDATE (`28.0.0-RC1`)**

## Authoritative Version Manifest (`server/config/version.ts`)
| Field | Value |
| :--- | :--- |
| `version` | `28.0.0-RC1` |
| `schemaVersion` | `2026.28.0` |
| `buildIdentifier` | `SS-V28-RC1-20261223` |
| `releaseDate` | `2026-12-23` |
| `releaseChannel` | `controlled-pilot-rc` |
| `freezeStatus` | `RC_HARDENING` |
| `dualStorageEngine` | `JSON_OPERATIONAL_STORAGE (Active) + PostgreSQL 81-Table Schema (Cutover Gated)` |
| `resilienceEngineLevel` | `4` |
| `postgresTables` | `81` (`5` global + `76` `FORCE ROW LEVEL SECURITY`) |
| `postgresForceRlsTables` | `76` |
| `cutoverPermitted` | `false` |
| `liveSettlementEnabled` | `false` |

### Supported Curricula
- Uganda (UNEB / NCDC CBC)
- Kenya (CBC / KNEC)
- Tanzania (NECTA)
- Rwanda (REB / CBC)
- Ghana (GES / NaCCA)
- Nigeria (NERDC / WAEC)
- South Africa (CAPS / IEB)
- International (Cambridge / IB)

## External Integration & Readiness Flags
- **External Providers (9/9):** `NOT_CONFIGURED` (`liveSettlementEnabled: false`)
- **Remote Managed PostgreSQL:** `UNTESTED` (`DATABASE_URL=UNSET`, `STORAGE_ENGINE=UNSET`)
- **Remaining JSON Footprint (Pre-V28 Baseline):** `64` files / `974` call sites (`586` reads, `388` writes) across `115` scoped server files
- **Physical Multi-Device Offline Sync Testing:** `REQUIRES_FIELD_TESTING`
- **Production `JWT_SECRET`:** `UNSET` (must be provisioned before live pilot deployment)

## Cryptographic Snapshot Hashes
- `data/backups/schoolsoul_db_pre_v28_backup.json`: `b89b7668c992a5c39022dc5133131b0bb01877eebe8978f0204b6bfbca0b0de4`
- `data/backups/src_pre_v28_backup.tar.gz`: `11718f77c017b505ec5c7b4f0023fd24f2daebbd04b8339b21031ea0a16d1725`
- `data/schoolsoul_db.json` (post-V28 live state): `5b98aa707e7442be09ebb2f97e185625407fb90a6577ec0f722b36cc9b90efb0`

## Complete V28.0 Deliverable Index (17/17)
1. `SCHOOLSOUL_V28_SYSTEM_WIDE_AUDIT.md`
2. `SCHOOLSOUL_V28_COMPLETION_GAP_MATRIX.md`
3. `SCHOOLSOUL_V28_PRODUCTION_READINESS_PLAN.md`
4. `SCHOOLSOUL_V28_FINAL_ACCEPTANCE_REPORT.md`
5. `SCHOOLSOUL_V28_SECTOR_COMPLETION_REPORT.md`
6. `SCHOOLSOUL_V28_END_TO_END_WORKFLOW_REPORT.md`
7. `SCHOOLSOUL_V28_POSTGRES_MIGRATION_REPORT.md`
8. `SCHOOLSOUL_V28_OFFLINE_AND_SYNC_REPORT.md`
9. `SCHOOLSOUL_V28_PAYMENT_INTEGRATION_REPORT.md`
10. `SCHOOLSOUL_V28_COMMUNICATION_INTEGRATION_REPORT.md`
11. `SCHOOLSOUL_V28_SECURITY_AUDIT_REPORT.md`
12. `SCHOOLSOUL_V28_AI_SECURITY_REPORT.md`
13. `SCHOOLSOUL_V28_ONBOARDING_AND_SUBSCRIPTION_REPORT.md`
14. `SCHOOLSOUL_V28_BACKUP_AND_DISASTER_RECOVERY_REPORT.md`
15. `SCHOOLSOUL_V28_DEPLOYMENT_REPORT.md`
16. `SCHOOLSOUL_V28_TEST_EVIDENCE_REPORT.md`
17. `SCHOOLSOUL_V28_RELEASE_MANIFEST.md`

## Core V28.0 Implementation Artifacts
- `server/config/version.ts` — Single source of truth for `28.0.0-RC1` / `2026.28.0`
- `server/db/v28ReleaseMigration.ts` — Additive, idempotent, reversible release marker migration
- `server/routes/v28Readiness.ts` — Authenticated `/api/v28` readiness, manifest, isolated backup verification, and workflow status routes
- `server/routes/backup.ts`, `server/routes/sync.ts`, `server/services/syncService.ts`, `server/routes/billing.ts`, `server/routes/health.ts`, `server/services/providerRegistry.ts`, `server/routes/v26Operations.ts` — Hardened V28 defect fixes
- `tests/verifyV28ReleaseCandidateSuite.ts` — Isolated 20-check release candidate verification suite (`20/20 PASS`)
