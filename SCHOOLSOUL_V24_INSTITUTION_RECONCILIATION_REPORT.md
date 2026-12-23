# SchoolSoul OS — V24.0 Institution Reconciliation Report

**Measured Against:** Live backup snapshot (`cccb37c285e6aac681436349ed76449b0215916685d9ef990ad9db9ab3ac4910`)  
**Engine:** Local PostgreSQL 19.0 (PGlite 0.6.4 WASM) — Remote managed PostgreSQL not yet tested  
**Timestamp:** `2026-12-22T17:21:58.175Z`  
**Reconciliation Verdict:** **`passed: true` (`discrepancies: []`)**

## 1. Entity Reconciliation Counts

| Entity | Source JSON | Target PostgreSQL | Notes |
|---|---:|---:|---|
| Users (`ss_users`) | `115` | `115` | Exact match |
| Tenant Memberships (`ss_tenant_memberships`) | `115` (derived) | `115` | 1:1 membership created per user |
| Registered Institutions (`ss_institutions`) | `2` | `2` (`114` total w/ legacy stubs) | 112 legacy stub tenant rows preserve FK integrity |
| Account Requests (`ss_account_requests`) | `65` (`20` linkable) | `20` | `45` legacy orphans preserved in JSON & logged as `WARN` |
| Recovery Requests (`ss_account_recovery_requests`) | `156` | `156` | Exact match; zero plaintext OTPs or reset tokens |
| Headteacher History (`ss_headteacher_history`) | `79` | `79` | Exact match |
| Academic Years (`ss_academic_years`) | `1` | `1` | Exact match |
| Academic Terms (`ss_academic_terms`) | `3` | `3` | Exact match |
| Departments (`ss_departments`) | `6` | `6` | Exact match |
| Roles (`ss_roles`) | `22` | `22` | Existing table reused (no duplication) |

## 2. Integrity & Security Audit Counters

| Check | Measured Value | Target |
|---|---:|---:|
| `plaintextOtpCount` | `0` | `0` |
| `plaintextResetTokenCount` | `0` | `0` |
| `fkOrphanCount` | `0` | `0` |
| `tenantMismatchCount` | `0` | `0` |
| `discrepancies` | `[]` | Empty |

## 3. Explicitly Logged Migration Conflicts (`WARN` — Non-Destructive)

1. **`ss_users` (`9_records`):** 9 user record(s) have empty `password_hash`; left `NULL` without fabricating credentials.
2. **`ss_users` (`6_records`):** 6 user record(s) had blank or non-standard status; normalized to `ACTIVE` in `ss_tenant_memberships`.
3. **`ss_account_requests` (`45_orphans`):** 45 legacy account request(s) reference missing `user_id` records not present in `db.users`. Preserved untouched in `data/schoolsoul_db.json` and excluded from the FK-enforced `ss_account_requests` table without fabricating users.

## 4. Protected Institutions Check (`V24-PROT-01`)

| Institution | Tenant ID | Sector | Sector Lock | Status |
|---|---|---|---|---|
| St. Jude International Academy & Technical Institute | `school-acceptance-1796468424301` | `SECONDARY` | `true` | **Intact** |
| Demo Tenant | `demo-tenant-v20` | `SECONDARY` | `true` | **Intact** |

## 5. V22/V23 Financial Baseline Check (Regression)

From `V23-REC-04` (`2026-12-22`): `completion=100%`, `fkOrphans=0`, `tenantMismatch=0`, `mainUGX=750000`, `nonDemoUGX=135095000`, `demoUGX=115800000`.
