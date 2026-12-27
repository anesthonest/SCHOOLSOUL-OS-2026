# SchoolSoul OS V37.0 — Off-Site Backup Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V37.0 (Baseline: V36.0)  
**Off-Site S3 Backup Status:** **`BLOCKED`** (`BACKUP_S3_*` and `BACKUP_ENCRYPTION_KEY` are `UNSET`)  
**Honest Release Classification:** `INTERNAL TESTING READY`

---

## 1. Current Backup Inventory (`data/backups/`)

| Category | Count | Location |
| --- | --- | --- |
| Local JSON snapshots | `21` *(incl. fresh V37.0 baseline)* | Local container disk only |
| Local `.tar.gz` archives | `12` | Local container disk only |
| Local `.enc` encrypted files | `0` | — |
| **Verified off-site S3 copies** | **`0`** | **Not configured** |
| **Total local files** | **`33`** | Local only |

Local snapshots (`data/schoolsoul_db.json`, V31.0, V36.0, V37.0) all match `SHA-256: 0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`.

---

## 2. Adapter Enhancements Completed in V37.0

Extended `server/services/s3BackupAdapter.ts` (zero extra dependencies, native HTTPS + AWS SigV4):
- Refuses unencrypted payloads (`EncryptedBackupEnvelope` AES-256-GCM only).
- Enforces HTTPS and blocks SSRF (`localhost`, loopback, link-local metadata, RFC1918 private IPs).
- Added **`HEAD`** metadata existence verification (`headEncryptedBackupOnS3`) and **`GET`** download (`downloadEncryptedBackupFromS3`).
- Updated `/deploy/staging.env.example` with `BACKUP_RETENTION_DAYS=30` placeholder.

---

## 3. Required External Setup

Configure `BACKUP_S3_BUCKET`, `BACKUP_S3_REGION`, `BACKUP_S3_ENDPOINT` (HTTPS), `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, and `BACKUP_ENCRYPTION_KEY` (Object Lock recommended) in the staging secret manager.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
