# SchoolSoul OS V30.5 — Off-Site Backup & Recovery Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS V30.5  
**Isolated Recovery Drill Gate:** **PASS**  
**Off-Site Encrypted Backup Gate:** **BLOCKED** (`BACKUP_S3_*` credentials `UNCONFIGURED`)

---

## 1. S3-Compatible Off-Site Adapter (`server/services/s3BackupAdapter.ts`)

Implemented using Node.js native `crypto` (AWS Signature Version 4) and `fetch` — zero extra npm dependencies:
- **Refuses Plaintext:** Only uploads `SCHOOLSOUL_ENC_BACKUP_V1` (`aes-256-gcm`) envelopes (`plain=FAILED`).
- **SSRF & Transport Hardening:** Requires `https:` and blocks loopback/private/link-local metadata hosts (`127.0.0.1`, `localhost`, `169.254.169.254`, `10.*`, `172.16-31.*`, `192.168.*`) (`ssrf=REJECTED_INVALID_ENDPOINT`).
- **Honest Configuration Status:** Reports `UNCONFIGURED` with exact missing variable names (`BACKUP_S3_BUCKET`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_ENCRYPTION_KEY`) via `GET /api/v305/backup/offsite-status` and `GET /api/backup/offsite-status`.
- **Access Logging:** Every upload attempt returns a structured `OFFSITE_BACKUP_UPLOAD` audit entry.
- **No Misrepresentation:** Local encrypted envelopes are never labeled off-site backups.

## 2. Isolated Recovery Proof

- `V304-03` verified full `AES-256-GCM` decryption and restoration of **308/308** top-level keys (preserving original `schemaVersion: "2026.9.0"`) inside an isolated temporary directory without overlapping the live database directory.
- Off-site S3 restore drill remains **BLOCKED** until real bucket credentials are provisioned.
