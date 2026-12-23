# SchoolSoul OS — V25.0 Data Reconciliation Report

**Target Schema:** `2026.25.0` | **Environment:** Local PGlite PostgreSQL 19.0 WASM | **Report Date:** 2026-12-22

## 1. V25 Full Migration & Reconciliation (`V25-REC-01` — PASS)

Measured directly from `RECONCILIATION_JSON` emitted by `npx tsx tests/verifyV25MarketUpgradeSuite.ts` (`2026-12-22T19:41:13.086Z`):

| Entity | JSON Source Count | PostgreSQL Target Count | Variance | Status |
|---|---:|---:|---:|---|
| Students | 571 | 571 | 0 | MATCH |
| Guardians | 155 | 155 | 0 | MATCH |
| Admissions | 1 | 1 | 0 | MATCH |
| Student Attendance | 1009 | 1009 | 0 | MATCH |
| Timetable Slots | 30 | 30 | 0 | MATCH |
| Fee Accounts | 398 | 398 | 0 | MATCH |
| Payment Records | 386 | 386 | 0 | MATCH |
| Fee Receipts | 180 | 180 | 0 | MATCH |
| Accounting Entries (new V25 table) | 0 | 0 | 0 | MATCH |
| Communication Messages (new V25 table) | 0 | 0 | 0 | MATCH |

- **Foreign-Key Orphans:** `0`
- **Cross-Ledger Mix Count (`SCHOOL_FEES` vs `PLATFORM_SUBSCRIPTION`):** `0`
- **Discrepancies:** `[]`
- **Overall Result:** `passed: true`

## 2. V24 Identity Reconciliation (`V24-MIG-01` — PASS, regression)

Measured from `RECONCILIATION_JSON` (`2026-12-22T19:41:26.559Z`):
- Users: `115/115` (`targetMemberships: 115`, `9` legacy users with empty `password_hash` preserved as `null` without fabricating credentials; `6` blank/non-standard statuses normalized to `ACTIVE` in memberships).
- Registered Institutions: `2/2` (`targetTotalInstitutions: 114` including `112` legacy stubs).
- Account Requests: `20/20` linkable (`45` legacy orphan requests referencing missing `user_id` preserved in JSON without fabricating users).
- Recovery Requests: `156/156` (`plaintextOtpCount: 0`, `plaintextResetTokenCount: 0`).
- Headteacher History: `79/79`; Academic Years: `1/1`; Terms: `3/3`; Departments: `6/6`; Roles: `22/22`.
- `fkOrphanCount: 0`, `tenantMismatchCount: 0`, `discrepancies: []`, `passed: true`.

## 3. V23 Financial Totals Reconciliation (`V23-REC-04` — PASS, regression)

- `completion: 100%`, `fkOrphans: 0`, `tenantMismatch: 0`
- `mainUGX: 750000`
- `nonDemoUGX: 135095000`
- `demoUGX: 115800000`

## 4. Protected Institutions Delta (Live JSON vs Pre-V25 Backup)

- `changedArrayCounts: {}` (zero existing array lengths modified).
- Protected institutions verified intact:
  - `school-acceptance-1796468424301`: `SECONDARY`, `sectorLocked: true`.
  - `demo-tenant-v20` (`St. Jude International Academy (DEMO)`): `SECONDARY`, `sectorLocked: true`.
