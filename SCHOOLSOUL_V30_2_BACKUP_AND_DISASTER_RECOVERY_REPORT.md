# SchoolSoul OS V30.2 — Backup & Disaster Recovery Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS (`29.0.0-RC1` / Schema `2026.29.0`)  
**Drill Date:** 2026-12-24  
**Live Database Status:** `data/schoolsoul_db.json` **NEVER overwritten** (`SHA-256: 0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`)

---

## 1. Controlled Recovery Implementation

V30.2 introduced **`server/services/encryptedRecovery.ts`** wrapping the existing lossless V29 backup helpers (`server/routes/backup.ts`):
- **Encryption:** `AES-256-GCM` authenticated encryption with per-backup random 16-byte salt, 12-byte IV, 16-byte auth tag, and `scrypt` key derivation.
- **Key Guard:** Requires passphrase `>= 32` characters (`BACKUP_ENCRYPTION_KEY`); **zero hardcoded fallback keys**.
- **Dual Integrity Check:** Validates both GCM auth tag *and* plaintext `SHA-256` against the envelope manifest before accepting a restore.
- **Live DB Safety Lock:** `runIsolatedDisasterRecoveryDrill()` refuses any target directory that equals or is inside the live database directory (`path.resolve` + `path.sep` boundary check).
- **Audit Trail:** Appends a `DISASTER_RECOVERY_DRILL` entry to `auditLogs` **inside the isolated restored copy**.
- **Retention Policy:** `applyBackupRetentionPolicy()` retains the newest `N` non-protected backups and never prunes protected baselines (`isProtectedBaseline: true`).

---

## 2. Executed Isolated Recovery Drill Results

Executed by `tests/verifyV30_2ControlledPilotGateSuite.ts` against a snapshot of the live DB restored into an ephemeral temp directory (destroyed after verification):

| Test | Check | Expected | Actual | Status |
| --- | --- | --- | --- | --- |
| `DR-01` | Weak key rejection | Throws error (< 32 chars) | `weakKeyBlocked=true` | **PASS** |
| `DR-01` | Wrong decryption key rejection | Throws GCM auth failure | `wrongKeyRejected=true` | **PASS** |
| `DR-01` | Tampered ciphertext rejection | Throws GCM auth failure | `tamperRejected=true` | **PASS** |
| `DR-02` | Refuse live DB overwrite | Throws safety refusal | `liveBlocked=true` | **PASS** |
| `DR-02` | Plaintext SHA-256 match | Matches envelope | `sha=true` | **PASS** |
| `DR-02` | Exact record count reconciliation (`users=115, students=571, staff=39, subjects=23, studentAttendance=1009, assessments=6, marketListings=306, marketOrders=0, marketDiscounts=0, communityGroups=109, v17Institutions=2, auditLogs=697`) | 100% match | `recon=true` | **PASS** |
| `DR-02` | Protected institutions intact & locked (`school-acceptance-1796468424301`, `demo-tenant-v20`) | Both intact, locked `SECONDARY` | `prot=true` | **PASS** |
| `DR-02` | Post-restore sector integrity (canonical resolver) | All pass conflict-free | `secOk=true` | **PASS** |
| `DR-02` | Recovery audit record written inside isolated DB | `DISASTER_RECOVERY_DRILL` entry present | `audit=true` | **PASS** |
| `DR-03` | Retention policy keeps newest 2 + protected baseline | Keep `base, b3, b2`; prune `b1` | `keep=b3,b2,base, prune=b1` | **PASS** |
| `DATA-01` | Live DB byte-identical after drill | SHA-256 match | `hashMatch=true` | **PASS** |

## 3. Existing Pre-V29 Backups Preserved
- `data/backups/schoolsoul_db_pre_v29_backup.json` — intact
- `data/backups/src_pre_v29_backup.tar.gz` — intact

## 4. Remaining External Gap
- Off-site cloud replication (`BACKUP_S3_BUCKET`) and production KMS passphrase (`BACKUP_ENCRYPTION_KEY`) are **`UNSET`**. Local automated encryption & isolated restore logic are verified (**`PASS`**); **off-site production backup delivery remains `BLOCKED` pending bucket/key provisioning.**
