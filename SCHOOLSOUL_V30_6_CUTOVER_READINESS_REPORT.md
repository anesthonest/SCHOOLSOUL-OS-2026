# SchoolSoul OS V30.6 — PostgreSQL Cutover Readiness Report

**Product:** SchoolSoul OS V30.6  
**Developer:** VINEXSAH TECHNOLOGIES  
**Evaluation Date:** 2026-12-25  
**Current Live Cutover Gate Status:** **`NOT_CONFIGURED`** *(Auto-cutover disabled; `cutoverPermitted: false`)*

---

## 1. 8-State Cutover Gate (`server/db/relational/v306CutoverGate.ts`)

| State | Meaning | Tested in `V306-06` |
|---|---|---|
| `NOT_CONFIGURED` | `DATABASE_URL` unset (current environment) | **PASS** |
| `DATABASE_UNAVAILABLE` | Pool failed or ping probe failed | Verified in code |
| `MIGRATIONS_PENDING` | Reachable PG missing `2026.30.6` or checksum ledger (empty-DB bug fixed in V30.6!) | **PASS** |
| `RECONCILIATION_FAILED` | Count or protected-institution mismatch | **PASS** |
| `SECURITY_CHECK_FAILED` | Checksum drift or missing/weak production secrets | **PASS** |
| `BACKUP_NOT_VERIFIED` | Off-site encrypted backup target unconfigured / unverified | Verified in code |
| `READY_FOR_APPROVED_CUTOVER` | All technical gates pass; awaiting explicit admin approval | Verified in code |
| `OPERATIONAL` | `STORAGE_ENGINE=postgres` + explicit admin approval recorded | Never auto-activated |

---

## 2. Live 12-Check Cutover Evaluation (`GET /api/v306/cutover/status`)

| Check | Requirement | Current Status | Details |
|---|---|---|---|
| **CUT-01** | Managed PostgreSQL connectivity | **BLOCKED** | `DATABASE_URL` unset |
| **CUT-02** | Production secrets & DB credentials | **BLOCKED** | `JWT_SECRET`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY` unset |
| **CUT-03** | Required relational schema (98 / 92 FORCE RLS) | **BLOCKED** | Verified in isolated PGlite; live PG pending |
| **CUT-04** | Forward-only migration checksums (8 versions) | **BLOCKED** | Verified in isolated PGlite; live PG pending |
| **CUT-05** | Route storage coverage & fail-closed guard | **BLOCKED** | 47 PG-aware, 18 JSON-only remaining across 66 files (fail-closed guard active) |
| **CUT-06** | Source-to-target data reconciliation | **BLOCKED** | Verified in isolated PGlite; live PG pending |
| **CUT-07** | Tenant isolation (FORCE RLS) | **BLOCKED** | 92/92 verified in isolated PGlite; live PG pending |
| **CUT-08** | Sector isolation & protected institutions | **PASS** | Both protected IDs remain `SECONDARY` and `sectorLocked=true` |
| **CUT-09** | Financial integrity & immutability triggers | **BLOCKED** | Trigger + tx partial unique index ready; live PG pending |
| **CUT-10** | Off-site encrypted backup availability | **BLOCKED** | 18 local backups present; S3 off-site `UNCONFIGURED` |
| **CUT-11** | Recovery procedure verified | **PASS** | Isolated AES-256-GCM recovery restored 308/308 keys losslessly |
| **CUT-12** | Explicit administrative cutover approval | **NOT TESTED** | `POST /api/v306/cutover/approve` returns `409` while prerequisites are blocked |

---

## 3. Approved Cutover & Rollback Runbook (For When Infrastructure Is Provisioned)

1. Confirm valid `JWT_SECRET`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY`, and `DATABASE_URL` (SSL).
2. Configure S3-compatible off-site encrypted backup (`BACKUP_S3_*`) and execute a cold-restore test.
3. Take a fresh AES-256-GCM baseline backup of `data/schoolsoul_db.json` and verify its SHA-256.
4. Run `runV306Migrations(pool)` (acquires advisory lock `202630601`, verifies all 8 SHA-256 checksums, creates 98 tables / 92 FORCE RLS).
5. Migrate the remaining 18 JSON-only route files (`academics.ts` first!) and confirm `jsonOnlyCount === 0` (excluding `demoV20.ts`).
6. Migrate institutional records and run `reconcileV306DomainData()` — confirm zero discrepancies and both protected tenants locked `SECONDARY`.
7. Call `POST /api/v306/cutover/approve` as an authorized administrator.
8. Only during an approved maintenance window, set `STORAGE_ENGINE=postgres`, restart, and smoke-test all 3 sectors.
9. **Rollback:** If any post-cutover verification fails, revert `STORAGE_ENGINE` and restore the verified pre-cutover encrypted baseline backup without overwriting audit logs.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
