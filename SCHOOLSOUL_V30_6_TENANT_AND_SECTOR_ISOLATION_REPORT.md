# SchoolSoul OS V30.6 — Tenant & Sector Isolation Report

**Product:** SchoolSoul OS V30.6  
**Developer:** VINEXSAH TECHNOLOGIES  
**Audit Date:** 2026-12-25  
**Verdict:** **PASS (Isolated PGlite Non-Superuser RLS + API RBAC + Browser QA)**

---

## 1. Database-Level Isolation (Non-Superuser FORCE RLS)

- In `V306-01` and `V306-02`, tests ran under a dedicated non-superuser role (`v306_app_user NOINHERIT`) so PostgreSQL genuinely enforced **FORCE ROW LEVEL SECURITY** (superuser connections bypass RLS).
- **Schema Totals:** **92 FORCE RLS tables** out of 98 base tables (the 6 global tables are `ss_schema_migrations`, `ss_v306_migration_checksums`, `ss_institutions`, `ss_storage_backups`, and the existing global system/registry tables from V22–V27).
- **All 11 V30.6 Repositories Verified:** Synthetic Tenant A (`school-v306-a`, `SECONDARY`) inserted records across all 11 tables; Synthetic Tenant B (`school-v306-b`, `PRIMARY`) read **`0` rows** across every single table (`tenantBCrossReads=0`).
- **Cross-Tenant Upsert Protection:** Every `ON CONFLICT (id) DO UPDATE` includes `WHERE <table>.school_id = EXCLUDED.school_id`.

---

## 2. API, Header-Spoofing & Sector Lock Verification

| Test | Evidence | Status |
|---|---|---|
| Spoofed `x-user-role` / `x-school-id` rejection | `E2E-09` (`verifyV30_1FullSystemOperationalSuite.ts`): `comm=403, mkt=403, qr=403` | **PASS** |
| Sector-specific locks (Primary / Secondary / Higher Ed) | `E2E-07` & `E2E-08`: Guardian Pickups, PLE, A-Level Combinations, Programmes, TVET, Nursery, Boarding Exeat | **PASS** |
| Market coupon & offline cache isolation | `V30-01..03` & `CACHE-03..06`: school-scoped `v2` keys, zero legacy global keys | **PASS** |
| Community RBAC & QR credential verification | `RESTORE-07` & `RESTORE-08`: draft cross-tenant `403`, student admin actions `403` | **PASS** |
| `/api/v306/*` admin RBAC | `V306-07`: `unauth=401, stu=403, adm=200`, `approveBlocked=409` | **PASS** |
| `/api/sponsorship/pg-records` auth gate | Enforces `requireAuth` | **PASS** |
| Fail-closed PG guard (`STORAGE_ENGINE=postgres`, no URL) | `V306-04`: HTTP `503 POSTGRES_REQUIRED_UNAVAILABLE` | **PASS** |
| Headless Chromium Staff vs Student isolation | `CDP-05` & `CDP-07`: Coupons tab visible to Staff, hidden from Student, scoped `v2` cache only | **PASS** |

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
