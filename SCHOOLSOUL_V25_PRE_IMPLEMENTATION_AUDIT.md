# SchoolSoul OS V25.0 — Pre-Implementation Audit

**Developer:** VINEXSAH TECHNOLOGIES  
**Date:** 2026-12-22  
**Baseline:** V24.0 (`2026.24.0`) → Target V25.0 (`2026.25.0`)  
**Active Runtime Storage:** `JSON_OPERATIONAL_STORAGE` (`DATABASE_URL` not configured; `cutoverPermitted: false`)

## 1. Verified Pre-V25 Backups & Protected Institutions

| Artifact | SHA-256 Checksum |
|---|---|
| `data/schoolsoul_db.json` (live baseline) | `0fe9f72434db4584d8bae4f33aff0da4e9d44c2573fef3d56d7a187f3336d062` |
| `data/backups/schoolsoul_db_pre_v25_backup.json` | `0fe9f72434db4584d8bae4f33aff0da4e9d44c2573fef3d56d7a187f3336d062` |
| `data/backups/src_pre_v25_backup.tar.gz` | `4531c7cef183a8c16750c549973417f756658302aa8a3ef1f48742e0891dd2c2` |

Protected tenants verified intact:
- **St. Jude International Academy & Technical Institute** (`school-acceptance-1796468424301`): `SECONDARY`, `sectorLocked: true`
- **St. Jude International Academy (DEMO)** (`demo-tenant-v20`): `SECONDARY`, `sectorLocked: true`

## 2. Live Database Record Inventory (Baseline Snapshot)

Total array collections inspected in `data/schoolsoul_db.json`: **`261`**. Key operational counts:
- Core identity & structure: `users: 115`, `roles: 22`, `staff: 39`, `academicYears: 1`, `academicTerms: 3`, `academicDepartments: 6`, `schoolClasses: 15`, `academicStreams: 15`, `subjects: 23`, `aLevelCombinations: 4`, `v17Institutions: 2`
- Learner lifecycle: `students: 571`, `guardians: 155`, `admissions: 1`, `subjectEnrolments: 1200`, `combinationEnrolments: 80`, `studentAttendance: 1009`
- Assessments & timetable: `assessments: 6`, `markSheets: 15`, `studentMarks: 300`, `reportCards: 75`, `timetableSlots: 30`, `schoolQRCodes: 5`, `reportTemplates: 1`
- Finance: `feeStructures: 3`, `studentFeeAccounts: 398`, `paymentRecords: 386`, `feeReceipts: 180`
- Empty/ready operational collections: `nurseryCompetencies: 0`, `dormitories: 0`, `bedAllocations: 0`, `exeatPasses: 0`, `sickBayVisits: 0`, `guardianPickups: 0`, `visitors: 0`, `digitalIdCards: 0`, `studentDocuments: 0`, `studentTimeline: 0`, `academicProgrammes: 0`, `courseCatalogue: 0`, `courseRegistrations: 0`

## 3. Re-Audited JSON Operational Call Sites (`server/` + `server.ts`, excluding `tests/`)

- **Files with `readServerDB()` / `writeServerDB()`:** **`61`**
- **`readServerDB()` calls:** **`519`**
- **`writeServerDB()` calls:** **`354`**
- **Total call sites:** **`873`**

Top 10 JSON-heavy route files:
1. `server/routes/academics.ts` (`51R / 33W = 84`)
2. `server/routes/higherEd.ts` (`34R / 19W = 53`)
3. `server/routes/attendance.ts` (`29R / 17W = 46`)
4. `server/routes/finance.ts` (`24R / 15W = 39`)
5. `server/routes/students.ts` (`22R / 16W = 38`)
6. `server/routes/staff.ts` (`17R / 10W = 27`)
7. `server/routes/curriculumLearning.ts` (`14R / 11W = 25`)
8. `server/routes/assessmentsV16.ts` (`15R / 9W = 24`)
9. `server/routes/auth.ts` (`10R / 14W = 24` — dual-mode wired in V24)
10. `server/routes/identityFinanceAuthorityV19.ts` (`13R / 10W = 23`)

## 4. Existing PostgreSQL Architecture (V24 Baseline)

- **Tables:** `55` (`5` global + `50` tenant-scoped with `FORCE ROW LEVEL SECURITY`)
- **Dual-mode wired modules (12):**
  - V23 (6): `roles.ts`, `settings.ts`, `admissions.ts` (`GET/GET:id/POST` only), `regulations.ts` (`GET` only), `audit.ts`, `storageV22.ts`
  - V24 (6): `authMiddleware.ts`, `auth.ts`, `users.ts`, `school.ts`, `onboardingV17.ts`, `sectorRules.ts`

## 5. Existing UI Architecture (Preserved)

Original dark-and-gold visual identity, sidebar/navbar/mobile bottom nav (`src/components/layout/`), role-focused dashboards (`src/components/dashboard/`), and dedicated pages in `src/pages/` already exist for students (`StudentPassportListPage`, `StudentPassportDetailPage`), admissions (`AdmissionsPage`), attendance (`StudentAttendancePage`, `DailySchoolRegisterPage`, `AttendanceAnalyticsPage`), timetable (`TimetableEnginePage`), exams/report cards (`TeacherGradebookPage`, `AssessmentExamsPage`, `ReportCardEnginePage`), finance (`FinanceOperationsHubPage`, `FinancialReportingPage`, `FeeStructureManagementPage`, `PaymentProcessingPage`, `ReceiptsManagementPage`), communication (`SmsEnginePage`, `WhatsAppIntegrationPage`, `AnnouncementsPage`, `DirectMessagingPage`), staff (`StaffHrManagementPage`, `StaffAttendanceAndLeavePage`, `StaffLeaveManagementPage`, `StaffPerformanceAppraisalPage`, `StaffCpdPage`), and health/visitors/assets (`SchoolHealthCentrePage`, `VisitorManagementPage`, `AssetManagementPage`, `InventoryManagementPage`).

**Design decision:** Enhance existing APIs and plug missing operational controls directly into existing dark-and-gold pages without replacing the visual identity or navigation.
