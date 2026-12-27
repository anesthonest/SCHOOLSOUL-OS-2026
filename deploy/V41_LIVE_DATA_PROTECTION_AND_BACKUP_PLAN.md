# SchoolSoul OS V41 — Existing Render Live Data Protection & Backup Plan

**Developer:** VINEXSAH TECHNOLOGIES  
**Existing Live Application:** `https://schoolsoul-os.onrender.com/`  
**Current Live Release:** `6.0.0-RELEASE-CANDIDATE` (`schemaVersion: 2026.6.0`, `LocalPersistentStore`)  
**Target Development Release:** V41.0 (`schemaVersion: 2026.9.0`, relational target `2026.30.6`)  
**Classification:** **READ-ONLY INSPECTION & BACKUP PREPARATION** (no deploy, no restart, no disk creation, no source edits, no backups/restores executed)  
**Inspection Timestamp:** `2026-12-27T10:14:52Z` – `2026-12-27T10:15:01Z`  
**Final Release Classification:** **`INTERNAL TESTING READY` (NO PRODUCTION CUTOVER APPROVAL)**

---

## Classification Legend
- **VERIFIED** — Directly confirmed by source-code inspection, read-only local filesystem checks, or prior read-only HTTP GET probes.
- **NOT VERIFIED** — Unavailable from this workspace (private Render dashboard, attached disks, live filesystem contents, live Render env vars).
- **BLOCKED** — Requires owner authorization, credentials, or external infrastructure.
- **FAILED** — A check was executed and actually failed.

---

## 1. Complete Operational Data-Path Inventory

All filesystem read/write paths found via exhaustive inspection of `server/` and `server.ts`. Total local `data/` footprint: **`260M`** (`256M` in `data/backups/`, `4.2M` `schoolsoul_db.json`, `71K` `sponsorship_db.json`, `512` B allocated `.runtime_secrets.json`, `0` B `uploads/market/`).

| # | Data Path / Artifact | Source-Code Location | Runtime Path Pattern | Configurable via `SCHOOLSOUL_DATA_DIR`? | Persisted Across Render Restart (NO Disk)? | Included in `GET /api/backup/export`? | Sensitive Data? | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Main operational JSON DB (`308` top-level keys) | `server/db/store.ts:11-14, 1046-1053` | `$SCHOOLSOUL_DATA_DIR/schoolsoul_db.json` (default `<cwd>/data/schoolsoul_db.json`) | **YES** | **NO** (ephemeral unless disk mounted) | **YES** (`buildLosslessBackupPayload`, SHA-256 verified) | **YES** (PII, users/hashes, students, guardians, payments, audit logs) | **VERIFIED** (code/local) / **NOT VERIFIED** (live disk) |
| 2 | Sponsorship & Opportunities DB (`3` tenants locally) | `server/routes/sponsorshipBridge.ts:59, 77-83`, `server/routes/opportunitiesV18.ts:22` | `<cwd>/data/sponsorship_db.json` | **NO** (hardcoded `process.cwd()`) | **NO** | **NO** | **YES** (sponsors, applications, messages, safeguarding reports, audit logs) | **VERIFIED** (code/local) / **NOT VERIFIED** (live disk) |
| 3 | Uploaded School Market media (images `<=5MB`, videos `<=30MB`) | `server/routes/market.ts:50, 639, 747` | `<cwd>/data/uploads/market/` | **NO** (hardcoded `process.cwd()`) | **NO** | **NO** (binary files omitted; note `market.ts:645, 752` *also* embeds `data:` base64 URIs in `schoolsoul_db.json`) | **MEDIUM** (uploaded school product media) | **VERIFIED** (code/local) / **NOT VERIFIED** (live disk) |
| 4 | Runtime fallback signing secrets (`mode: 0o600`) | `server/middleware/authMiddleware.ts:22, 46` | `<cwd>/data/.runtime_secrets.json` | **NO** (hardcoded `process.cwd()`) | **NO** | **NO** *(must NOT be exported plaintext)* | **CRITICAL** (fallback `jwtSecret` & `refreshSecret`; contents **NOT** read) | **VERIFIED** (code/local) / **NOT VERIFIED** (live disk) |
| 5 | Local backup directory (`37` files: `25` `.json` + `12` `.tar.gz`, `256M`) | `v306CutoverGate.ts:206`, `v340–v400` services | `<cwd>/data/backups/` | **NO** (hardcoded `process.cwd()`) | **NO** | **NO** | **YES** (contains historical DB snapshots & source tarballs) | **VERIFIED** (local) / **NOT VERIFIED** (live disk) |
| 6 | Pre-restore safety snapshots | `server/routes/backup.ts:249-255` | `<cwd>/data/schoolsoul_pre_restore_<ts>.bak.json` | **NO** (hardcoded `process.cwd()`) | **NO** | **NO** | **YES** (full DB snapshot) | **VERIFIED** (code) |
| 7 | Corrupt-DB quarantine files | `server/db/store.ts:728, 750` | `$SCHOOLSOUL_DATA_DIR/schoolsoul_db.json.corrupt-{zero,bak}-<ts>` | **YES** | **NO** | **NO** | **YES** (corrupt DB raw payload) | **VERIFIED** (code) |
| 8 | Health-monitor write probe & stale `.tmp` cleanup | `server/services/healthMonitor.ts:116-123`, `server/services/resilienceEngine.ts:236-248` | `<cwd>/data/.probe_<ts>.tmp`, `<cwd>/data/*.tmp` | **NO** (hardcoded `process.cwd()`) | N/A (transient) | N/A | NO | **VERIFIED** (code) |
| 9 | Isolated remote-restore drill temp dir | `server/services/v370InfrastructureService.ts:137` | `os.tmpdir()/schoolsoul-v37-remote-restore-<ts>` | N/A (temp) | N/A (ephemeral) | N/A | Temporary decrypted drill copy | **VERIFIED** (code) |
| 10 | `ResilientCloudStorageProvider` (`cloudBackupProvider`) | `server/services/cloudStorageService.ts:58-62, 182-221`, `server/routes/backup.ts:143` | **Process RAM only** (`Map`) | N/A | **NO (wiped on every restart)** | **NOT durable storage** | Holds full backup payloads in heap RAM | **VERIFIED** (code) |

### 1.1 Collections Verified Inside `data/schoolsoul_db.json` (Local Baseline, `308` Keys)
- **Operational / Identity:** `students: 571`, `users: 115`, `staff: 39`, `staffProfiles: 2`, `guardians: 155`, `studentAttendance: 1009`, `studentMarks: 300`, `reportCards: 75`, `schoolInvitations: 46`
- **Receipts & Financial Records:** `paymentRecords: 386`, `feeReceipts: 180`, `studentFeeAccounts: 398`, `v19MultiCurrencyInvoices: 0` *(no separate receipt PDF directory exists on disk)*
- **Audit Records:** `auditLogs: 697`, `markAuditLogs: 0`, `v16CredentialAuditLogs: 0`, `v18NetworkAuditLogs: 0`, `v19GlobalAuditLogs: 0`, `v27AiAuditLogs: 0`
- **Offline Sync & Devices:** `syncQueue: 246`, `devices: 0`, `trustedDevices: 0`
- **QR & Community Data:** `schoolQRCodes: 5`, `communityGroups: 109`, `communityMessages: 109`, `communityProjects: 109`, `communityAnnouncements: 2`, `communityAttachments: 0`, `communityReports: 0`, `communityModerationActions: 0`, `groupInvitations: 0`
- **School Market Orders & Listings:** `marketListings: 306`, `marketOrders: 0`, `marketDisputes: 0`, `marketReviews: 0`, `marketWishlists: 0`, `marketBanners: 0`, `marketDiscounts: 0`, `marketRefunds: 0`, `marketPayouts: 0`
- **Documents & Media Metadata:** `studentDocuments: 0`, `unifiedDocuments: 0`, `v15KnowledgeDocuments: 0`, `v15DocumentVersions: 0`, `v15GoodsReceipts: 0`, `mediaItems: 6`, `mediaProcessingJobs: 0`, `studentPortfolios: 2` *(no separate school-documents directory exists on disk; metadata is stored inside `schoolsoul_db.json`)*
- **Embedded Backup Metadata:** `backups: 109`, `backupHistory: 0`, `v21BackupVerificationLogs: 0`, `v21_1RestoreTestEvidence: 0`

---

## 2. Data-Loss Risk Analysis (Redeploy Without a Render Persistent Disk)

| Data Asset | Consequence of Redeploy / Restart **Without** Persistent Disk | Severity |
| --- | --- | --- |
| `data/schoolsoul_db.json` | **Total rollback** to whatever snapshot was committed in Git — all new students, payments, receipts, attendance, audit logs, sync queue items, QR codes, community messages, and market listings are **permanently lost**. | **CRITICAL** |
| `data/sponsorship_db.json` | **Total rollback/loss** of sponsors, scholarships, applications, equipment records, messages, and safeguarding reports added after the last commit. | **HIGH** |
| `data/uploads/market/` | Binary files on disk are **permanently deleted**. (Embedded `data:` base64 URIs in `schoolsoul_db.json` survive only if `schoolsoul_db.json` itself survives.) | **MEDIUM–HIGH** |
| `data/.runtime_secrets.json` | Regenerated on boot with new random keys → **all active JWT/refresh sessions are immediately invalidated** (if `JWT_SECRET` / `REFRESH_SECRET` env vars are unset). | **MEDIUM** |
| `data/backups/` & `pre_restore` snapshots | **All local recovery snapshots are permanently wiped** on restart/redeploy. | **HIGH** |
| `ResilientCloudStorageProvider` (`Map`) | **100% wiped on every restart/redeploy** — memory-only, NOT a backup. | **CRITICAL (false sense of safety)** |

---

## 3. Backup Coverage Matrix

| Data Asset | `GET /api/backup/export` | `encryptedRecovery.ts` (`AES-256-GCM`) | `ResilientCloudStorageProvider` | `s3BackupAdapter.ts` (Off-Site S3) |
| --- | --- | --- | --- | --- |
| `schoolsoul_db.json` (students, receipts, finance, audit, sync, QR, community, market metadata, documents metadata) | **YES** (lossless, SHA-256) | **YES** (wraps `buildLosslessBackupPayload`) | In-memory `Map` only (**NOT durable**) | **BLOCKED** (`BACKUP_S3_*` & `BACKUP_ENCRYPTION_KEY` unset) |
| `sponsorship_db.json` | **NO** | **NO** | **NO** | **NO** |
| `uploads/market/` binary files | **NO** (base64 URI copy may exist inside JSON) | **NO** | **NO** | **NO** |
| `.runtime_secrets.json` | **NO** (intentionally excluded; use secret manager env vars instead) | **NO** | **NO** | **NO** |
| `data/backups/` & pre-restore snapshots | **NO** | **NO** | **NO** | **NO** |
| Uploaded receipts/documents (separate files) | N/A (stored inside JSON collections, no separate disk dir found) | N/A | N/A | N/A |

### Finding on `ResilientCloudStorageProvider` (`server/services/cloudStorageService.ts`)
- **VERIFIED (source):** `ResilientCloudStorageProvider` stores `objectStore`, `snapshots`, and `backups` strictly in **JavaScript `Map` instances in Node.js heap memory** (`lines 60-62`).
- It performs **zero** disk writes and **zero** network requests to AWS S3, GCS, Azure Blob, or Render Object Storage.
- **Calling `cloudBackupProvider.uploadVerifiedBackup(...)` in `server/routes/backup.ts:143` provides ZERO durability and MUST NOT be described as an off-site backup.**
- The **real** off-site backup adapter is `server/services/s3BackupAdapter.ts` (AWS SigV4 HTTPS, SSRF-protected, refuses plaintext envelopes), which is currently **`BLOCKED_UNCONFIGURED`**.

---

## 4. Render Persistent Disk Requirements (For Existing Live Service)

> **Do NOT modify `render.yaml` or attach/delete disks during this read-only workstream.**

- **Recommended Mount Path:** **`/opt/render/project/src/data`** (i.e., **`<app_root>/data`**, matching `process.cwd()/data` — **verify the exact `pwd` in Render Shell first!**).
- **Why `<app_root>/data` (and NOT just setting `SCHOOLSOUL_DATA_DIR` elsewhere)?**
  - Setting `SCHOOLSOUL_DATA_DIR` to a separate mount (e.g., `/var/data`) protects **only** `schoolsoul_db.json` (and `.corrupt-*` files).
  - Mounting the persistent disk **directly at `<app_root>/data`** simultaneously protects **ALL** operational paths (`schoolsoul_db.json`, `sponsorship_db.json`, `uploads/market/`, `.runtime_secrets.json`, `backups/`, and `schoolsoul_pre_restore_*.bak.json`) **without requiring source changes**.
- **Required Application Changes (Future Workstream — Do NOT Edit Now):**
  - Refactor `sponsorshipBridge.ts:59`, `opportunitiesV18.ts:22`, `market.ts:50`, `authMiddleware.ts:22`, `backup.ts:249`, `healthMonitor.ts:116`, `resilienceEngine.ts:236`, and `backups/` lookups to derive from a single exported `DATA_DIR` helper honoring `SCHOOLSOUL_DATA_DIR`.
  - Remove hardcoded base64 media duplication once object storage is active, and eliminate misleading in-memory `cloudBackupProvider` backup mirroring.
- **Capacity Consideration:** Current local `data/` is `260M` (`256M` is historical `data/backups/`, `4.2M` operational JSON). Minimum recommended disk size for the existing JSON-based live service: **`2–5 GB`** (allowing growth for media uploads up to `30MB`/video and pre-restore snapshots), with periodic off-site archival of `data/backups/`.
- **Multi-Service Sharing:** **NO.** Render persistent disks are attached to a **single service instance** and **cannot** safely be shared across multiple services or replicas (concurrent writes to `schoolsoul_db.json` / `sponsorship_db.json` risk race conditions and data loss). Isolated staging (`schoolsoul-v41-staging`) MUST use its own managed PostgreSQL 16 database.
- **Important Caveat:** On Render, mounting a brand-new empty persistent disk **shadows** any files committed inside `<app_root>/data` in the Git image — you **MUST** capture and verify an off-site backup *before* ever attaching a new disk to an existing live service!

---

## 5. Encryption Requirements

- **Approved Format (already implemented in `server/services/encryptedRecovery.ts`):** `SCHOOLSOUL_ENC_BACKUP_V1` — **AES-256-GCM** authenticated encryption, **`scrypt`** KDF, per-backup random 16-byte salt & 12-byte IV, auth tag verified before decrypting, `plaintextSha256` verified after decrypting.
- **Key Requirements:** Dedicated `BACKUP_ENCRYPTION_KEY` (`>=32` chars; recommended `openssl rand -hex 48`), distinct from `JWT_SECRET` and `QR_SIGNING_SECRET`.
- **Forbidden:** Never use hardcoded fallback keys, never commit encryption keys, never store the encryption key in the same bucket as the encrypted archive, and never bundle `.runtime_secrets.json` into a plaintext archive.

---

## 6. Owner-Executable Full Live Backup Procedure (DO NOT Execute Automatically)

*Run in an authorized Render Shell (for zero API write mutation) or secure operator workstation. **Never print passwords, keys, or connection strings.***

1. **Identify the live data directory (read-only):**
   ```bash
   pwd
   ls -lh data/ data/uploads/market/ data/backups/ 2>/dev/null
   du -sh data data/* 2>/dev/null
   ```
2. **Create a consistent snapshot archive without interrupting production writes or overwriting historical backups:**
   *(Exclude `.runtime_secrets.json` so fallback secrets never leave the host!)*
   ```bash
   SNAP_TS=$(date -u +"%Y%m%dT%H%M%SZ")
   SNAP_DIR="/tmp/schoolsoul_live_snap_${SNAP_TS}"
   mkdir -p "${SNAP_DIR}"

   # Atomic single-file copies of JSON operational stores (avoids mutating live files)
   cp -p data/schoolsoul_db.json "${SNAP_DIR}/schoolsoul_db.json"
   [ -f data/sponsorship_db.json ] && cp -p data/sponsorship_db.json "${SNAP_DIR}/sponsorship_db.json"
   [ -d data/uploads/market ] && cp -rp data/uploads "${SNAP_DIR}/uploads"

   # Package into a timestamped archive (never overwrites existing backups)
   tar -czf "/tmp/schoolsoul_live_full_${SNAP_TS}.tar.gz" -C "${SNAP_DIR}" .
   ```
   *(If `schoolsoul_db.json` is actively receiving writes, copy twice ~2 seconds apart or compare `sha256sum` before and after `cp` to confirm a clean snapshot without tearing.)*
3. **Calculate plaintext SHA-256 of the archive and individual JSON stores:**
   ```bash
   sha256sum "${SNAP_DIR}/schoolsoul_db.json"
   [ -f "${SNAP_DIR}/sponsorship_db.json" ] && sha256sum "${SNAP_DIR}/sponsorship_db.json"
   sha256sum "/tmp/schoolsoul_live_full_${SNAP_TS}.tar.gz" > "/tmp/schoolsoul_live_full_${SNAP_TS}.tar.gz.sha256"
   cat "/tmp/schoolsoul_live_full_${SNAP_TS}.tar.gz.sha256"
   ```
4. **Encrypt the archive before leaving the host (owner enters passphrase interactively — never on CLI history or env logs):**
   ```bash
   openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt \
     -in "/tmp/schoolsoul_live_full_${SNAP_TS}.tar.gz" \
     -out "/tmp/schoolsoul_live_full_${SNAP_TS}.tar.gz.enc"
   sha256sum "/tmp/schoolsoul_live_full_${SNAP_TS}.tar.gz.enc" > "/tmp/schoolsoul_live_full_${SNAP_TS}.tar.gz.enc.sha256"
   ```
   *(For JSON-only `SCHOOLSOUL_ENC_BACKUP_V1` envelopes, use `createEncryptedLosslessBackup()` once `BACKUP_ENCRYPTION_KEY` is configured in the host secret manager.)*
5. **Copy the encrypted archive + `.sha256` files to an independent off-site destination** (e.g., encrypted AWS S3 / Cloudflare R2 / Backblaze B2 bucket with Object Lock & versioning, or owner-controlled encrypted offline vault — separate from Render).
6. **Verify upload integrity** by downloading/HEAD-checking the encrypted file and comparing its `sha256sum` against `/tmp/schoolsoul_live_full_${SNAP_TS}.tar.gz.enc.sha256`.
7. **Remove temporary plaintext snapshot from `/tmp` after verified off-site storage:**
   ```bash
   rm -rf "${SNAP_DIR}" "/tmp/schoolsoul_live_full_${SNAP_TS}.tar.gz"
   ```
8. **Store the decryption passphrase separately** in the owner's password manager (never alongside the encrypted backup).

---

## 7. Isolated Restore-Test Procedure (Prepare Only — DO NOT Execute on Production)

Run strictly in an **isolated temporary directory** on a non-production workstation (never against `https://schoolsoul-os.onrender.com/`, never writing to `data/`, never connecting to live DBs, never modifying protected institutions):

```bash
# 1. Create isolated restore directory
RESTORE_DIR=$(mktemp -d /tmp/schoolsoul-isolated-restore-XXXXXX)
echo "Isolated target: ${RESTORE_DIR}"

# 2. Verify encrypted archive checksum matches off-site manifest
sha256sum -c "schoolsoul_live_full_<SNAP_TS>.tar.gz.enc.sha256"

# 3. Decrypt into the isolated temp directory (prompts interactively for passphrase)
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 \
  -in "schoolsoul_live_full_<SNAP_TS>.tar.gz.enc" \
  -out "${RESTORE_DIR}/restored.tar.gz"

# 4. Verify plaintext archive checksum & extract strictly inside RESTORE_DIR
sha256sum -c "schoolsoul_live_full_<SNAP_TS>.tar.gz.sha256"
mkdir -p "${RESTORE_DIR}/files"
tar -xzf "${RESTORE_DIR}/restored.tar.gz" -C "${RESTORE_DIR}/files"

# 5. Read-only structural, count, protected-tenant, and media verification
node -e "
const fs = require('fs');
const path = require('path');
const base = process.argv[1];
const db = JSON.parse(fs.readFileSync(path.join(base, 'schoolsoul_db.json'), 'utf8'));
const spPath = path.join(base, 'sponsorship_db.json');
const sp = fs.existsSync(spPath) ? JSON.parse(fs.readFileSync(spPath, 'utf8')) : null;
const mediaDir = path.join(base, 'uploads', 'market');
const mediaFiles = fs.existsSync(mediaDir) ? fs.readdirSync(mediaDir, { recursive: true }) : [];
console.log(JSON.stringify({
  schemaVersion: db.schemaVersion,
  topLevelKeys: Object.keys(db).length,
  counts: {
    students: (db.students||[]).length,
    users: (db.users||[]).length,
    guardians: (db.guardians||[]).length,
    paymentRecords: (db.paymentRecords||[]).length,
    feeReceipts: (db.feeReceipts||[]).length,
    studentAttendance: (db.studentAttendance||[]).length,
    marketListings: (db.marketListings||[]).length,
    auditLogs: (db.auditLogs||[]).length,
    syncQueue: (db.syncQueue||[]).length,
    schoolQRCodes: (db.schoolQRCodes||[]).length,
    communityGroups: (db.communityGroups||[]).length,
    communityMessages: (db.communityMessages||[]).length
  },
  protectedInstitutions: (db.v17Institutions||[]).filter(i => ['school-acceptance-1796468424301','demo-tenant-v20'].includes(i.id)).map(i => ({ id: i.id, sector: i.sector || i.educationSector, sectorLocked: i.sectorLocked })),
  sponsorshipTenants: sp ? Object.keys(sp) : [],
  mediaFileCount: mediaFiles.length
}, null, 2));
" "${RESTORE_DIR}/files"

# 6. Clean up isolated temporary directory once verified
rm -rf "${RESTORE_DIR}"
```

**Pass Criteria for Isolated Restore Test:**
- Both `.sha256` checks return `OK`.
- `schoolsoul_db.json` parses cleanly; `schemaVersion`, `topLevelKeys`, and all record counts reconcile with the live export.
- `school-acceptance-1796468424301` and `demo-tenant-v20` are both present with `sector: "SECONDARY"` and `sectorLocked: true`.
- `sponsorship_db.json` parses cleanly and tenant keys match.
- `uploads/market/` file count matches pre-backup `find data/uploads/market -type f | wc -l`.
- Zero files written to production `data/` or live DB.

---

## 8. Recovery Instructions (Emergency Only — Requires Explicit Owner Authorization)

1. Halt further mutations / disable `autoDeploy` on the affected service.
2. Preserve the damaged/current state as a forensic copy (never overwrite in place).
3. Restore the verified encrypted off-site archive into a **new isolated environment** or **brand-new PostgreSQL database** first — run the Section 7 verification checks before swapping traffic.
4. For future PostgreSQL staging/production cutover, use `POST /api/v370/backup/remote-restore-drill` and `npx tsx scripts/verifyStagingEnv.ts` before directing traffic.
5. Re-configure `JWT_SECRET`, `QR_SIGNING_SECRET`, and `BACKUP_ENCRYPTION_KEY` from the secrets manager (do **not** rely on `.runtime_secrets.json`).

---

## 9. Protected Data Controls Confirmation

| Control | Local Verification (`2026-12-27`) | Live Render Verification | Status |
| --- | --- | --- | --- |
| `school-acceptance-1796468424301` (`SECONDARY`, `sectorLocked: true`) | Unchanged (`0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`) | Not exposed by `/api/health` | **VERIFIED** (local) / **NOT VERIFIED** (live) |
| `demo-tenant-v20` (`SECONDARY`, `sectorLocked: true`) | Unchanged (`0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`) | Not exposed by `/api/health` | **VERIFIED** (local) / **NOT VERIFIED** (live) |
| `703` quarantined legacy records | `PENDING_REVIEW: 703` (`0` approved, `0` rejected, `0` auto-assigned) | Not exposed by `/api/health` | **VERIFIED** (local) / **NOT VERIFIED** (live) |
| Production DB & live Render service untouched | Zero writes, zero deploys, zero restarts, zero disk changes | Confirmed read-only audit | **VERIFIED** |

---

## 10. Owner Approval Checkpoints

Before advancing to **any** infrastructure or deployment action, the owner must explicitly sign off each gate:

- [ ] **Gate 1 — Render Dashboard Audit Complete:** Confirm live service name, GitHub branch, attached persistent disk (`YES/NO` + mount path), existing Render DBs, and env var names (zero values).
- [ ] **Gate 2 — Fresh Off-Site Encrypted Full Backup Captured:** Execute Section 6 covering `schoolsoul_db.json`, `sponsorship_db.json`, and `uploads/market/`; verify SHA-256 off-site.
- [ ] **Gate 3 — Isolated Restore Test Passed:** Execute Section 7 in a temporary directory and verify structure, counts, media, checksum, and protected-tenant lock.
- [ ] **Gate 4 — Authorize Isolated Staging Provisioning:** Approve creation of separate `schoolsoul-postgres-staging` (`schoolsoul_staging`) + `schoolsoul-v41-staging` (no touch to `https://schoolsoul-os.onrender.com/`).
- [ ] **Gate 5 — Separate Production Cutover Approval:** Not issued by this document. Requires verified staging, remote S3 restore drill, email verification, `703` legacy quarantine governance, and `46/46` human acceptance sign-offs (`23` physical-device checks).

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
