# SCHOOLSOUL OS V28.0 — POSTGRESQL MIGRATION REPORT

**Active Storage Engine:** `JSON_OPERATIONAL_STORAGE` (`DATABASE_URL` unset)  
**Cutover Permitted:** `false`  
**Remote Managed PostgreSQL Tested:** `NO` (only local in-memory PGlite WASM tested)

## Verified Relational Schema Status
- **Total Tables:** `81` (`5` global + `76` tenant-scoped with `ENABLE` + `FORCE ROW LEVEL SECURITY`)
- **NOBYPASSRLS Tenant Isolation:** Verified in `V24-RLS-01`, `V25-RLS-01`, `V26-RLS-01`, `V27-17`, and `V28-04` (`visibleRows=1`, zero cross-tenant leaks)
- **Fail-Closed Gate:** Verified in `V28-19` (`STORAGE_ENGINE=postgres` without `DATABASE_URL` returns `503 POSTGRES_REQUIRED_UNAVAILABLE`)
- **Reconciliation (Live JSON Copy → Isolated PGlite):**
  - `students: 571/571`, `guardians: 155/155`, `admissions: 1/1`, `studentAttendance: 1009/1009`, `timetableSlots: 30/30`, `studentFeeAccounts: 398/398`, `paymentRecords: 386/386`, `feeReceipts: 180/180`
  - `subjects: 23/23`, `assessments: 6/6`, `markSheets: 15/15`, `studentMarks: 300/300`, `reportCards: 75/75`
  - `discrepancies: 0`, `fkOrphanCount: 0`, `crossLedgerMixCount: 0`
- **Known Legacy Source Data Advisories (Preserved Unaltered):** `9` users with empty `password_hash` (left null), `6` users with blank/non-standard status (normalized in target), `45` legacy orphaned account requests (preserved in JSON source).

## Remaining JSON Footprint (Measured Pre-V28)
- Scoped server files: `115`
- Files with JSON access: `64`
- `readServerDB(` call sites: `586`
- `writeServerDB(` call sites: `388`
- Total call sites: `974`
- Migrated route modules (V23–V27): `v22Storage`, `v23Operational`, `v24Identity`, `v25Operations`, `v26Operations`, `v27Operations`.

## Remote PostgreSQL Deployment Checklist
1. Provision managed PostgreSQL 15+ with TLS required and automated PITR backups.
2. Create a `NOBYPASSRLS` application runtime role (separate from migration owner role).
3. Configure `DATABASE_URL`, `STORAGE_ENGINE=postgres` (only after migration parity), and high-entropy `JWT_SECRET`.
4. Execute `initializeV27RelationalSchema()` on an isolated staging DB first.
5. Run V22–V27 migrators against a verified backup copy of live data.
6. Verify reconciliation (`v27Passed === true`, `0` discrepancies, `0` FK orphans) and run smoke tests before switching live traffic.
7. Keep encrypted pre-cutover JSON snapshot intact for instant rollback during the pilot window.
