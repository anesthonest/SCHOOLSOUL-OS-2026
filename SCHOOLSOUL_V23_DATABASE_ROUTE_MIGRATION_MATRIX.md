# SchoolSoul OS — V23.0 Database Route Migration Matrix
**Audited Baseline (`server/` + `server.ts`, excluding `tests/`):** `61` files | `519` `readServerDB()` | `354` `writeServerDB()` | **`873` total call sites** | `4` direct JSON path references.

## Migrated / PostgreSQL-Wired Route Modules (6)
| Batch | Route File | Mount Path | Target Repository | Tenant Protection | Tx Required | Status |
|---|---|---|---|---|---|---|
| A | `server/routes/roles.ts` | `/api/roles` | `identityRepo` | RLS + server `schoolId` | Yes (with audit) | **Wired (GET/POST/PUT)** |
| A | `server/routes/settings.ts` | `/api/settings` | `systemRepo` | RLS + server `schoolId` | Yes (with audit) | **Wired (GET/PUT)** |
| B | `server/routes/admissions.ts` | `/api/admissions` | `operationsRepo` | RLS + server `schoolId` | Yes (with audit) | **Wired (GET/GET:id/POST)**; PUT & enroll pending |
| D | `server/routes/regulations.ts` | `/api/regulations` | `operationsRepo` | RLS + role Draft guard | No (read) | **Wired (GET)**; mutations pending |
| F | `server/routes/audit.ts` | `/api/audit` | `systemRepo` | RLS + `requireAuth` added | Yes | **Wired (GET/POST)** |
| F | `server/routes/storageV22.ts` | `/api/v22/storage` | `operationalAdapter` | Admin/ICT RBAC | No | **Wired (status/inventory/v23-status/cutover-gate)** |

## Pending Route & Service Files (55 Remaining JSON-Backed Files)
| File | `readServerDB` | `writeServerDB` | Target Repository | Status |
|---|---:|---:|---|---|
| `server/routes/academics.ts` | 51 | 33 | `academicRepo` | Pending (Batch C) |
| `server/routes/higherEd.ts` | 34 | 19 | `institutionRepo` / `academicRepo` | Pending (Batch C) |
| `server/routes/attendance.ts` | 29 | 17 | `operationsRepo` | Pending (Batch D) |
| `server/routes/finance.ts` | 24 | 15 | `financeRepo` | Pending (Batch E) |
| `server/routes/students.ts` | 22 | 16 | `academicRepo` | Pending (Batch B) |
| `server/routes/staff.ts` | 17 | 10 | `identityRepo` | Pending (Batch A) |
| `server/routes/assessmentsV16.ts` | 15 | 9 | `academicRepo` | Pending (Batch C) |
| `server/routes/curriculumLearning.ts` | 14 | 11 | `academicRepo` | Pending (Batch C) |
| `server/routes/academicIntelligence.ts` | 13 | 9 | `academicRepo` | Pending (Batch C) |
| `server/routes/identityFinanceAuthorityV19.ts` | 13 | 10 | `identityRepo` / `financeRepo` | Pending (Batch A/E) |
| `server/routes/countryPacksV19.ts` | 12 | 6 | `systemRepo` | Pending (Batch F) |
| `server/routes/networkV18.ts` | 12 | 10 | `institutionRepo` | Pending (Batch A) |
| `server/routes/sectorRules.ts` | 12 | 7 | `institutionRepo` | Pending (Batch A) |
| `server/routes/governance.ts` | 11 | 9 | `operationsRepo` | Pending (Batch D) |
| `server/routes/school.ts` | 11 | 7 | `institutionRepo` | Pending (Batch A) |
| `server/routes/auth.ts` | 10 | 14 | `identityRepo` | Pending (Batch A) |
| `server/routes/feedback.ts` | 9 | 7 | `systemRepo` | Pending (Batch F) |
| `server/routes/groupsV18.ts` | 9 | 9 | `institutionRepo` | Pending (Batch A) |
| `server/routes/integrations.ts` | 9 | 5 | `systemRepo` | Pending (Batch F) |
| `server/routes/sync.ts` | 9 | 3 | `systemRepo` | Pending (Batch F) |
| `server/routes/users.ts` | 9 | 7 | `identityRepo` | Pending (Batch A) |
| Remaining 34 routes/services (`academicsMobilityV19`, `aiIntelligence`, `alumni`, `assets`, `authorityBenchmarkV18`, `backup`, `billing`, `credentialsGraduation`, `demoV20`, `docs`, `facilities`, `health`, `intelligence`, `knowledgeDocs`, `mobilityV18`, `onboardingV17`, `opportunitiesV18`, `partnerships`, `procurement`, `qr`, `reports`, `serviceDesk`, `setupV21`, `workspace`, `authMiddleware`, `store`, payment/sync/worker services) | 189 | 126 | Domain V23 repos | Pending |

---

## V24.0 Status Update (2026-12-22)

The following **Batch A Identity, Institution & Access Management** modules listed as pending above are now **wired PostgreSQL-first** via `v24Repo` (with guarded JSON fallbacks preserved while `DATABASE_URL` is unset and `cutoverPermitted: false`):

- `server/middleware/authMiddleware.ts` (`requireAuth`)
- `server/routes/auth.ts` (`/api/auth`)
- `server/routes/users.ts` (`/api/users`)
- `server/routes/school.ts` (`/api/school`)
- `server/routes/onboardingV17.ts` (`/api/onboarding`)
- `server/routes/sectorRules.ts` (`/api/sector`)
- `server/routes/storageV22.ts` (extended with `GET /v24-status` and `GET /v24-setup-summary`)

See `SCHOOLSOUL_V24_IDENTITY_MIGRATION_MATRIX.md` and `SCHOOLSOUL_V24_FINAL_ACCEPTANCE_REPORT.md` for full details (V24: `18/18 PASS`, V23: `14/14 PASS`, V22: exit `0` locally on PGlite PostgreSQL 19.0; remote managed PostgreSQL not yet tested).

