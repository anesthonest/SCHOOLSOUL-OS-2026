# SchoolSoul OS — V26.0 Security & Tenant Isolation Report

**Target Schema:** `2026.26.0` | **Report Date:** 2026-12-22

## 1. PostgreSQL FORCE RLS Isolation

- All **68** tenant-scoped tables enforce **FORCE ROW LEVEL SECURITY** under `app.current_school_id`.
- `V26-RLS-01` PASS: under `NOBYPASSRLS` role `ss_v26_rls_tester`, `crossTenantRowsVisible=0` on `ss_chart_of_accounts`.
- Regressions confirmed: `V25-RLS-01` (`0`), `V24-RLS-01` (`0`), `V22-RLS-06` (`0`), `V23-POOL-12` (`0` pool leakage).

## 2. Sector Isolation & Segregation of Duties (SoD)

- `requireSector` queries PostgreSQL `ss_institutions.operating_sector` first when PG is active.
- `V26-PRIM-01` PASS: Secondary user denied Primary PLE endpoint (`crossSector=403`).
- `V26-TRN-01` PASS: Transcript generator blocked from self-approving (`selfApp=403`); backed by PostgreSQL `CHECK` constraint (`approved_by_user_id <> generated_by_user_id`).
- `V25-SEC-01` PASS: Boarding exeat self-approval blocked by DB `CHECK`.
- `V24-SOD-01` PASS: Account request self-approval blocked (`403` + DB `CHECK`).

## 3. Published Result, Period Lock & Export Protections

- `V26-EXM-01` PASS: Draft mark sheet publish blocked (`409`).
- `V26-FIN-01` PASS: Unbalanced journal rejected (`400`); posting to closed period rejected (`409`); reopening restricted to Owner/Admin with mandatory reason.
- `V26-FIN-02` PASS: `SCHOOL_FEES` strictly isolated from `PLATFORM_SUBSCRIPTION`.
- `V26-EXP-01` PASS: CSV export blocked for Parent (`403`), permitted for School Owner (`200`).
- Live port 3000 probes verified HTTP `401` on all 16 probed protected endpoints.

## 4. Fail-Closed PostgreSQL Mode

- `V26-FC-01` PASS: `STORAGE_ENGINE=postgres` without `DATABASE_URL` returns HTTP **`503`** (no silent JSON fallback).
- Confirmed across V25 (`503`), V24 (`503`), and V23 (`503`).
