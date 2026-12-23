# SchoolSoul OS — V25.0 Tenant & Sector Security Report

**Target Schema:** `2026.25.0` | **Report Date:** 2026-12-22

## 1. Multi-Tenant FORCE RLS Isolation

- All **60** tenant-scoped tables enforce PostgreSQL **FORCE ROW LEVEL SECURITY** under `app.current_school_id`.
- Verified under non-superuser `NOBYPASSRLS` role (`ss_v25_rls_tester`):
  - `V25-RLS-01`: `crossTenantRowsVisible=0` across `ss_accounting_entries` and `ss_digital_id_cards`.
  - `V24-RLS-01`: `crossReadRows=0, crossApiWrite=404`.
  - `V22-RLS-06`: `visibleA=1, crossReadB=0, crossInsertBlocked=true, stJudeSeesDemo=0`.
  - `V23-POOL-12`: `visibleRowsWithoutTenantContext=0` after COMMIT/ROLLBACK (zero pool leakage).

## 2. Authoritative Sector Isolation (PG-First Upgrade)

- `requireSector` in `server/middleware/authMiddleware.ts` never trusts client headers, query params, or request bodies.
- Upgraded in V25 to query PostgreSQL `ss_institutions.operating_sector` FIRST when an operational PG executor is active, falling back to JSON `v17Institutions` / `schoolProfile` / `institutionalRulesConfig` only when PG is inactive.
- Verified with isolated tenants `v25-prim-a` (`PRIMARY`), `v25-sec-a` (`SECONDARY`), and `v25-he-a` (`HIGHER_EDUCATION`).
- Protected tenants `school-acceptance-1796468424301` and `demo-tenant-v20` remain `SECONDARY` with `sectorLocked: true`.

## 3. Authentication, RBAC & Parent-Child Ownership

- **Unauthenticated Route Protection:** Live port 3000 probes verified HTTP **`401`** on all 14 probed protected endpoints (`/api/v25/*`, `/api/students`, `/api/admissions`, `/api/academics/timetable/conflicts`, `/api/v22/storage/*`).
- **Parent-Child Isolation (`V25-PAR-01`):** Parent Alpha sees only linked child (`parACount=1`), receives HTTP **`403`** requesting another family's student (`crossFamily=403`), and Parent Beta sees `0` records (`parBCount=0`).
- **CSV Export RBAC (`V25-EXP-01`):** Admin permitted (`200`), Parent denied (`403`).
- **QR Digital ID Security (`V25-QR-01`):** Active cards verify (`ok=true`); revoked cards return `verified: false, status: 'Revoked'`; expired cards return `verified: false, status: 'Expired'`.

## 4. Database-Level Segregation of Duties (SoD)

- **`ss_exeat_passes` (`V25-SEC-01`):** Self-approval (`reviewed_by_user_id = requested_by_user_id`) blocked directly by PostgreSQL `CHECK` constraint (`dbCheckBlockedSelfApproval=true`).
- **`ss_account_requests` (`V24-SOD-01`):** API self-approval blocked (`403`) and PostgreSQL `CHECK` verified (`dbCheckBlocked=true`).

## 5. Fail-Closed PostgreSQL Mode

- **`V25-FC-01`:** When `STORAGE_ENGINE=postgres` without `DATABASE_URL`, `/api/students` returns HTTP **`503`** without silently falling back to JSON.
- **`V24-FC-01`:** `login=503, users=503`.
- **`V23-FC-02`:** `status503WithoutJsonFallback=true`.

## 6. Security Caveat

- Remote managed PostgreSQL TLS/network credentials, external WAF/rate limiting, and real telco webhook HMAC verification remain untested until those external services are provisioned.
