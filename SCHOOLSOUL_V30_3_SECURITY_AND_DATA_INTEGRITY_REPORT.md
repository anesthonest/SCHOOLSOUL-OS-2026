# SchoolSoul OS V30.3 — Security & Data Integrity Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS V30.3

---

## 1. Live Database Preservation Check (Byte-Identical Proof)

| Metric | Pre-V30.3 Baseline | Post-V30.3 Final | Match |
|---|---|---|---|
| File | `data/schoolsoul_db.json` | `data/schoolsoul_db.json` | — |
| `SHA-256` | `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` | `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64` | **IDENTICAL** |
| Top-level keys | `308` | `308` | **IDENTICAL** |
| `users` | `115` | `115` | **IDENTICAL** |
| `students` | `571` | `571` | **IDENTICAL** |
| `staff` | `39` | `39` | **IDENTICAL** |
| `subjects` | `23` | `23` | **IDENTICAL** |
| `studentAttendance` | `1009` | `1009` | **IDENTICAL** |
| `assessments` | `6` | `6` | **IDENTICAL** |
| `feePayments` | `0` | `0` | **IDENTICAL** |
| `marketListings` | `306` | `306` | **IDENTICAL** |
| `marketOrders` | `0` | `0` | **IDENTICAL** |
| `marketDiscounts` | `0` | `0` | **IDENTICAL** |
| `communityGroups` | `109` | `109` | **IDENTICAL** |
| `auditLogs` | `697` | `697` | **IDENTICAL** |
| `v17Institutions` | `2` | `2` | **IDENTICAL** |

Protected institutions verified intact and locked to `SECONDARY`:
- `school-acceptance-1796468424301` (`operatingSector: "SECONDARY"`, `educationSector: "SECONDARY"`, `sectorLocked: true`)
- `demo-tenant-v20` (`operatingSector: "SECONDARY"`, `educationSector: "SECONDARY"`, `sectorLocked: true`)

## 2. Verified Security Controls (V30.3 + Regressions)

- **Authentication Enforcement (`V303-01` & Live Probes):** All `/api/core/*` endpoints require valid JWT (`401` unauthenticated). Verified both in suite and against live port `3000`.
- **RBAC & Anti-Spoofing (`V303-02`, `V303-04`, `V303-08`, `V303-09`, `E2E-09`):** Server-authoritative role checks block students/parents from approval queues, timetable conflict reports, financial reconciliation, and announcements (`403`). Spoofed `x-user-role` and `x-school-id` headers are ignored (`403`).
- **Parent/Student Data Minimization (`V303-02`, `V303-05`):** Unified search and summary use canonical `resolveAuthorizedStudentIdsForUser` (`linkedChildrenIds` / `matchedStudentId` / `guardians`). Unlinked learners (`parHid=0`), staff (`stuStaff=0`), unpublished market drafts (`stuDraft=0`), and cross-tenant records (`cross=0`) are strictly excluded.
- **Canonical Fail-Closed Sector Isolation (`V303-03`, `SEC-ISO-01..04`):** Conflicting sector fields fail closed (`409 SECTOR_FIELD_CONFLICT`) in API routes and PostgreSQL/V24 migrators alike.
- **Secret Hygiene (`V29-10`):** Zero hardcoded webhook/room/QR signing secret fallbacks in production `server/`.
- **Encrypted Backup & Recovery (`DR-01..03`):** `AES-256-GCM` + `scrypt` KDF rejects weak keys, wrong keys, and tampered ciphertexts; refuses overwriting live DB directories; logs `DISASTER_RECOVERY_DRILL` audit entries inside isolated restore.
- **AI Safety (`V303-10`, `V29-12`):** Blocks autonomous decisions (`403 AI_AUTONOMOUS_DECISION_BLOCKED`), strips safeguarding/medical context, redacts PII before prompt dispatch, and gates financial summaries by role.
- **Webhook Fail-Closed (`PAY-MSG-01`, Live Probe):** `POST /api/market/orders/pesapal-ipn` returns `503` when credentials/secrets are unset.

## 3. Open Security / Operational Blockers (Honest Disclosure)

- `JWT_SECRET`, `QR_SIGNING_SECRET`, and `BACKUP_ENCRYPTION_KEY` are currently **UNSET** in runtime environment variables (must be provisioned before external pilot).
- PostgreSQL (`DATABASE_URL`, `STORAGE_ENGINE=postgres`) and automated off-site encrypted backup target (`BACKUP_S3_BUCKET`) are **UNSET**.
- Human penetration test / external security audit is **Not Verified**.
