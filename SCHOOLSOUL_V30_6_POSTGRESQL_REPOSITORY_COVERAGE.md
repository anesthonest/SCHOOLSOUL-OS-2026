# SchoolSoul OS V30.6 — PostgreSQL Repository Coverage Report

**Product:** SchoolSoul OS V30.6  
**Developer:** VINEXSAH TECHNOLOGIES  
**Audit Date:** 2026-12-25  
**Architecture Rule:** Single repository pattern (`withTenantContext()` + parameterized SQL + `executeWithQueryTimeout`). Zero duplicate repository architectures introduced.

---

## 1. V30.6 Repository Modules (`server/db/relational/v306Repositories.ts`)

| Repository | Table Bound | Primary Key / Scope | Tenant Isolation (FORCE RLS) | Verified in `V306-02` |
|---|---|---|---|---|
| `v306AlumniRepo` | `ss_v306_alumni_profiles` | `id`, `school_id`, `sector` | YES (non-superuser `v306_app_user`) | **PASS** (0 cross-reads) |
| `v306ProcurementRepo` | `ss_v306_procurement_records` | `id`, `school_id`, `sector` | YES | **PASS** (0 cross-reads) |
| `v306ServiceDeskRepo` | `ss_v306_service_tickets` | `id`, `school_id`, `sector` | YES | **PASS** (0 cross-reads) |
| `v306PartnershipsRepo` | `ss_v306_partnerships` | `id`, `school_id`, `sector` | YES | **PASS** (0 cross-reads) |
| `v306MarketListingsRepo` | `ss_v306_market_listings` | `id`, `school_id`, `sector` | YES | **PASS** (0 cross-reads) |
| `v306FacilitiesAssetsRepo` | `ss_v306_facilities_assets` | `id`, `school_id`, `sector` | YES | **PASS** (0 cross-reads) |
| `v306GovernanceRepo` | `ss_v306_governance_records` | `id`, `school_id`, `sector` | YES | **PASS** (0 cross-reads) |
| `v306NetworkRepo` | `ss_v306_network_records` | `id`, `school_id`, `sector` | YES | **PASS** (0 cross-reads) |
| `v306IntegrationRepo` | `ss_v306_integration_configs` | `id`, `school_id`, `sector` | YES | **PASS** (0 cross-reads) |
| `v306AcademicExtRepo` | `ss_v306_academic_extensions` | `id`, `school_id`, `sector` | YES | **PASS** (0 cross-reads) |
| `v306SponsorshipRepo` | `ss_v306_sponsorship_records` | `id`, `school_id`, `sector` | YES | **PASS** (0 cross-reads) |
| `v306CoreBridgeRepo` | Existing V22–V30.5 core tables (`ss_student_fee_accounts`, `ss_invoices`, `ss_payment_records`, `ss_provider_transactions`, `ss_faculties`, `ss_departments`, `ss_programmes`, `ss_courses`, `ss_transcripts`, `ss_storage_backups`, `ss_sync_operations`, `ss_audit_events`, `ss_students`, `ss_staff`, `ss_student_attendance`, `ss_student_marks`, `ss_report_cards`) | `school_id` scoped (except global `ss_storage_backups`) | YES | **PASS** |

---

## 2. Safeguards Enforced Across Every Repository

- **Strict Table Allowlist:** `makeTypedDomainRepo` validates every table name against a hardcoded `Set` of the 11 V30.6 tables before constructing SQL.
- **Parameterized Values:** 100% of filter and insert/update values use positional `$1, $2, ...` parameters.
- **Tenant & Sector Integrity:** All 11 tables carry `school_id REFERENCES ss_institutions(id) ON DELETE RESTRICT`, `sector CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION'))`, and `FORCE ROW LEVEL SECURITY` policies using `app.current_school_id`.
- **Upsert Ownership Guard:** Every `ON CONFLICT (id) DO UPDATE` clause enforces `WHERE <table>.school_id = EXCLUDED.school_id` so one tenant can never overwrite another tenant's record by guessing its ID.
- **Query Timeouts:** Reads and writes execute via `executeWithQueryTimeout()` (`PG_QUERY_TIMEOUT`).
- **Existing V22–V30.5 Repositories Preserved:** `identityRepo`, `systemRepo`, `operationsRepo`, `academicRepo`, `v24Repo`, `v25StudentRepo`, `v25AttendanceRepo`, `v25OpsRepo`, `v26Repo`, `v27Repo`, `v305StaffRepo`, `v305QrRepo`, `v305CommunityRepo`, `v305MarketRepo`, `v305ProviderTxRepo`.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
