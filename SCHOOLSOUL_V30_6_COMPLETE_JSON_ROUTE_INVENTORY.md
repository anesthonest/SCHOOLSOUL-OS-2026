# SchoolSoul OS V30.6 — Complete JSON Route & Storage Inventory

**Product:** SchoolSoul OS V30.6  
**Developer:** VINEXSAH TECHNOLOGIES  
**Audit Date:** 2026-12-25  
**Total Route Files Inspected:** **66** `.ts` files in `server/routes/` (65 pre-V30.6 + new `v306Cutover.ts`)

---

## 1. Critical Finding: Correction of V30.5 Audit Count

V30.5 reported `22` remaining JSON-only route files due to two defects in `auditRouteStorageCoverage()` (`server/db/relational/v304MigrationTooling.ts`):
- Matching the substring `Repo` caught unrelated identifiers such as `Report`, `studentReport`, and `createReport`.
- It did not check `getServerDB`, `mutateServerDB`, or `writeAtomicFile` (used by `community.ts`, `market.ts`, `liveLearning.ts`, `opportunityEngine.ts`, and `sponsorshipBridge.ts`).

**True Pre-V30.6 Baseline (65 files):** **25** PG-aware · **39** JSON-only operational · **1** in-memory static (`globalFramework.ts`).  
**Actual Post-V30.6 State (66 files):** **47** PG-aware · **18** JSON-only operational (all explicitly guarded by `requirePgOrAllowDevJson` in `server.ts`, excluding dev-only `demoV20.ts`) · **1** in-memory static (`globalFramework.ts`).

---

## 2. Complete Inventory of All 21 Operational Files Upgraded in V30.6

| Route File | Mount Path | Primary Data Entities | Target PG Table(s) / Repo | Storage Guard |
|---|---|---|---|---|
| `alumni.ts` | `/api/alumni` | `v16AlumniProfiles`, `v16DestinationSurveys`, `v16AlumniEvents` | `ss_v306_alumni_profiles` (`v306AlumniRepo`) | `requirePgOrAllowDevJson` |
| `serviceDesk.ts` | `/api/service-desk` | `v15ServiceTickets`, `v15ServiceRoutingRules` | `ss_v306_service_tickets` (`v306ServiceDeskRepo`) | `requirePgOrAllowDevJson` |
| `partnerships.ts` | `/api/partnerships` | `v15Partnerships`, `v15EmployerPlacements`, `v15SponsorCommitments` | `ss_v306_partnerships` (`v306PartnershipsRepo`) | `requirePgOrAllowDevJson` |
| `procurement.ts` | `/api/procurement` | `v15Suppliers`, `v15ProcurementRequests`, `v15PurchaseOrders`, `v15GoodsReceipts` | `ss_v306_procurement_records` (`v306ProcurementRepo`) | `requirePgOrAllowDevJson` |
| `facilities.ts` | `/api/facilities` | `v15Facilities`, `v15MaintenanceRequests`, `v15MaintenancePlans` | `ss_v306_facilities_assets` (`v306FacilitiesAssetsRepo`) | `requirePgOrAllowDevJson` |
| `assets.ts` | `/api/assets` | `v15Assets`, `v15InventoryItems`, `v15StockMovements` | `ss_v306_facilities_assets` (`v306FacilitiesAssetsRepo`) | `requirePgOrAllowDevJson` |
| `knowledgeDocs.ts` | `/api/knowledge-docs` | `v15KnowledgeDocuments`, `v15DocumentVersions` | `ss_v306_governance_records` (`v306GovernanceRepo`) | `requirePgOrAllowDevJson` |
| `governance.ts` | `/api/governance` | `v15Committees`, `v15Meetings`, `v15RiskRegister` | `ss_v306_governance_records` (`v306GovernanceRepo`) | `requirePgOrAllowDevJson` |
| `feedback.ts` | `/api/feedback` | `systemFeedback`, `technicalErrorReports` | `ss_v306_governance_records` (`v306GovernanceRepo`) | `requirePgOrAllowDevJson` |
| `docs.ts` | `/api/docs` | `auditLogs`, PDF filesystem metadata | `ss_audit_events` + guard | `requirePgOrAllowDevJson` |
| `backup.ts` | `/api/backup` | `backupHistory`, `v15DisasterRecoveryTests` | `ss_storage_backups` (`v306CoreBridgeRepo`) | `requirePgOrAllowDevJson` |
| `reports.ts` | `/api/reports` | `students`, `staff`, `studentAttendance`, `studentMarks`, `paymentRecords` | `v306CoreBridgeRepo.getOperationalReportsSummary` | `requirePgOrAllowDevJson` |
| `credentialsGraduation.ts` | `/api/credentials` | `v16Credentials`, `v16GraduationClearances` | `ss_transcripts`, `ss_v306_academic_extensions` | `requirePgOrAllowDevJson` |
| `finance.ts` | `/api/finance` | `studentFeeAccounts`, `paymentRecords`, `financialTransactions` | `ss_student_fee_accounts`, `ss_invoices`, `ss_payment_records` | `requirePgOrAllowDevJson` |
| `billing.ts` | `/api/billing`, `/api/payments` | `paymentRecords`, `providerTransactions` | `ss_provider_transactions`, `v306CoreBridgeRepo` | `requirePgOrAllowDevJson` |
| `higherEd.ts` | `/api/higher-ed` | `faculties`, `departments`, `academicProgrammes`, `courseCatalogue` | `ss_faculties`, `ss_departments`, `ss_programmes`, `ss_courses` | `requirePgOrAllowDevJson` |
| `assessmentsV16.ts` | `/api/assessments-v16` | `v16QuestionBank`, `v16GeneratedPapers`, `v16ExamSessions` | `ss_v306_academic_extensions` (`v306AcademicExtRepo`) | `requirePgOrAllowDevJson` |
| `community.ts` | `/api/community` | Community groups, messages, announcements | `ss_v305_community_groups`, `ss_v305_community_messages` | `requirePgOrAllowDevJson` |
| `market.ts` | `/api/market`, `/api/marketplace` | `marketListings`, `marketOrders`, `marketDiscounts` | `ss_v306_market_listings`, `ss_v305_market_orders`, `ss_v305_market_coupons` | `requirePgOrAllowDevJson` |
| `sync.ts` | `/api/sync` | Offline sync operations | `ss_sync_operations` (`v306CoreBridgeRepo`) | `requirePgOrAllowDevJson` |
| `sponsorshipBridge.ts` | `/api/sponsorship` | `data/sponsorship_db.json` (eliminates separate JSON silo in PG mode) | `ss_v306_sponsorship_records` (`v306SponsorshipRepo`) | `requirePgOrAllowDevJson` |

---

## 3. Classification of All JSON Files in Workspace

| Path | Classification | Action |
|---|---|---|
| `data/schoolsoul_db.json` | Active operational JSON store (local dev) & legacy migration source | Preserved byte-identical (`SHA-256 = 0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`) |
| `data/sponsorship_db.json` | Active operational JSON store (separate silo) | Replaced in PG mode by `ss_v306_sponsorship_records`; retained untouched for local dev |
| `data/backups/*.json` (18 files) | Backup / recovery artifacts | Retained intact |
| `data/.runtime_secrets.json` | Local runtime fallback secret metadata | Never read/exposed in reports |
| `SCHOOLSOUL_SOURCE_INTEGRITY_MANIFEST.json` | Non-operational integrity metadata | Retained intact |
| `metadata.json`, `package.json`, `package-lock.json`, `tsconfig.json` | Static configuration | Retained intact |

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
