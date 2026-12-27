# SchoolSoul OS V30.5 — JSON Route Migration Matrix

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS V30.5  
**Inventory Summary (64 total files in `server/routes/`):**
- **38** Dual-mode / repository- or PG-adapter-aware routes *(up from 35 in V30.4)*
- **4** Stateless / service-delegating routes (`globalFramework.ts`, `liveLearning.ts`, `market.ts`, `opportunityEngine.ts`)
- **22** Remaining JSON-only route files *(down from 25 in V30.4)*

---

## 1. Routes Wired / Advanced in V30.5 (25 → 22 JSON-Only)

| File Path | Previous Storage | V30.5 Integration / Repo | Tables Involved | Endpoints Affected | Tests | Status |
|---|---|---|---|---|---|---|
| `server/routes/staff.ts` | JSON (`readServerDB`) | `v305StaffRepo` via `resolveOperationalPgExecutor()` | `ss_staff` | `GET /api/staff` | `V305-03` PASS | **DUAL-MODE WIRED** (remaining write ops pending live PG) |
| `server/routes/qr.ts` | JSON (`readServerDB`) | `v305QrRepo` + `resolveInstitutionSectorRecord` | `ss_v305_qr_invitations` | Institution resolution & repo ready | `V305-02`, `RESTORE-05`, `V29-04..06` | **REPO & ADAPTER READY** (full route cutover pending live PG) |
| `server/routes/unifiedCoreV303.ts` | JSON (`readServerDB`) | `evaluatePostgresOperationalState` + `resolveEffectiveSchemaVersion` | `ss_schema_migrations` | `GET /api/core/system/storage-state` | `V305-01`, `V305-04`, Live `401` | **DUAL-MODE AWARE** |
| `server/routes/backup.ts` | JSON / local adapter | `getS3OffsiteConfig` (`s3BackupAdapter.ts`) | `ss_storage_backups` | `GET /api/backup/offsite-status` | `V305-05`, Live `401` | **S3 ADAPTER READY** (creds unset) |

## 2. Remaining 22 JSON-Only Route Files (Honest Classification)

| Route File | Domain | Existing PG Table(s) Ready? | Status |
|---|---|---|---|
| `billing.ts` | Subscriptions & Payments | `ss_provider_transactions`, `ss_payment_records` (`v305ProviderTxRepo` ready) | Pending full PG extraction |
| `higherEd.ts` | Higher Education & TVET | `ss_faculties`, `ss_departments`, `ss_programmes`, `ss_courses` | Pending full PG extraction |
| `assessmentsV16.ts` | Assessments & Marking | `ss_assessments`, `ss_mark_sheets`, `ss_student_marks` | Pending full PG extraction |
| `academicIntelligence.ts` | Academic Analytics | `ss_forecast_snapshots`, `ss_intelligence_alerts` | Pending full PG extraction |
| `credentialsGraduation.ts` | Credentials & Transcripts | `ss_transcripts` | Pending full PG extraction |
| `alumni.ts` | Alumni Management | Schema extension planned | Pending PG extraction |
| `docs.ts` | Documents Metadata | `ss_student_documents` | Pending PG + blob store |
| `procurement.ts` | Procurement | Schema extension planned | Pending PG extraction |
| `serviceDesk.ts` | Service Desk | Schema extension planned | Pending PG extraction |
| `partnerships.ts` | Partnerships | Schema extension planned | Pending PG extraction |
| `integrations.ts` | External Integrations | `ss_system_config` | Pending PG extraction |
| `intelligence.ts` | Intelligence Engine | `ss_early_warning_rules`, `ss_intelligence_alerts` | Pending PG extraction |
| `academicsMobilityV19.ts` | Academic Mobility | Additive table planned | Pending PG extraction |
| `identityFinanceAuthorityV19.ts` | Authority Interop | `ss_institutions`, `ss_payment_records` | Pending PG extraction |
| `authorityBenchmarkV18.ts` | Authority Benchmarks | Additive table planned | Pending PG extraction |
| `groupsV18.ts` | Network Groups | `ss_v305_community_groups` | Pending PG extraction |
| `mobilityV18.ts` | Mobility Records | Additive table planned | Pending PG extraction |
| `networkV18.ts` | Network Exchange | Additive table planned | Pending PG extraction |
| `opportunitiesV18.ts` | Opportunities | Additive table planned | Pending PG extraction |
| `demoV20.ts` | Demo Provisioning | Dev/demo only (non-production) | Excluded from prod cutover |
| `setupV21.ts` | Initial Setup Wizard | `ss_institutions`, `ss_system_config` | Pending PG extraction |
| `backup.ts` | Backup Operations | `ss_storage_backups` (`s3BackupAdapter` wired) | S3 creds unconfigured |

*(Note: `v304Production.ts` and `v305Operations.ts` are newly added operational routers wired to `postgresState`, `v304MigrationTooling`, and `s3BackupAdapter`.)*
