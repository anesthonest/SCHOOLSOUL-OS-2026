# SchoolSoul OS — V32.0 Outstanding Defects Register

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**

| ID | Description | Severity | Status | Action |
|---|---|---|---|---|
| `V32-DEF-01` | 3 unauthenticated mutating in-memory endpoints in `globalFramework.ts` | High | **CLOSED** | Protected with `requireAuth` (`401`) & admin `requireRoles` (`403`) |
| `V32-DEF-02` | `monitoring/overview` initially counted `.json`/`.enc` generically | Low | **CLOSED** | Broken down cleanly into `19` `.json`, `12` `.tar.gz`, `0` `.enc` |
| `V32-DATA-01` | Historical cross-tenant duplicate global `id`s (`students:108`, `paymentRecords:108`, `marketListings:294`, `communityGroups:108`) in `data/schoolsoul_db.json` | High (Cutover) | **OPEN (Flagged)** | Must remap via `${schoolId}::${id}` during managed PG import |
| `V32-DEP-01` | Managed PostgreSQL (`DATABASE_URL`, `STORAGE_ENGINE=postgres`) unset | Blocker | **BLOCKED** | Provision external DB |
| `V32-DEP-02` | Production secrets (`JWT_SECRET`, `QR_SIGNING_SECRET`, `BACKUP_ENCRYPTION_KEY`) unset | Blocker | **BLOCKED** | Provision secure env vars |
| `V32-DEP-03` | Off-site S3 backup credentials (`BACKUP_S3_*`) unset | Blocker | **BLOCKED** | Provision S3 bucket + run restore drill |
| `V32-DEP-04` | Pesapal, MTN MoMo, Airtel Money, SMS, WhatsApp, Email credentials unset | Blocker | **BLOCKED** | Onboard live providers |
| `V32-DEP-05` | 46 human UAT checklist items + physical Android device & rural offline drills | Blocker | **NOT TESTED** | Execute with real pilot school team |
