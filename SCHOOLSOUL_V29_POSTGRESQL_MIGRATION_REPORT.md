# SchoolSoul OS V29.0 — PostgreSQL Migration Report

**Active Runtime Engine:** `JSON_OPERATIONAL_STORAGE` (`DATABASE_URL=UNSET`, `STORAGE_ENGINE=UNSET`)  
**Cutover Permitted:** **`false`**  
**Remote Managed PostgreSQL Tested:** **`false`**

## Relational Schema Readiness (Verified Locally via PGlite)
- **Total Tables:** `81` (`5` global + `76` `FORCE ROW LEVEL SECURITY`)
- **Verification:** `V29-02` PASS (`tables=81, forceRls=76`), `V28-03` PASS (`zero drift`), `V28-04` PASS (`NOBYPASSRLS` row isolation), `V29-13` PASS (fail-closed `503 POSTGRES_REQUIRED_UNAVAILABLE` when `STORAGE_ENGINE=postgres` without DB).
- **Migrated Modules (`v22–v27`):** `v22Storage`, `v23Operational`, `v24Identity`, `v25Operations`, `v26Operations`, `v27Operations`.

## Exact Remaining JSON Operational Footprint (Post-V29 Scan)
Scope: `server.ts` + `server/{routes,middleware,services,db,config}` (excluding `tests/`).
- **Scoped files:** `119`
- **Files with JSON access:** `66`
- **`readServerDB(` calls:** `594`
- **`writeServerDB(` calls:** `388`
- **Total call sites:** `982`

### Top 10 Remaining Modules
| File | Reads | Writes | Total |
|---|---|---|---|
| `server/routes/academics.ts` | 54 | 35 | 89 |
| `server/routes/higherEd.ts` | 34 | 19 | 53 |
| `server/routes/attendance.ts` | 29 | 17 | 46 |
| `server/routes/v26Operations.ts` | 28 | 14 | 42 |
| `server/routes/students.ts` | 23 | 17 | 40 |
| `server/routes/finance.ts` | 24 | 15 | 39 |
| `server/routes/v27Operations.ts` | 23 | 11 | 34 |
| `server/routes/staff.ts` | 17 | 10 | 27 |
| `server/routes/curriculumLearning.ts` | 14 | 11 | 25 |
| `server/routes/assessmentsV16.ts` | 15 | 9 | 24 |

## Cutover Prerequisites
1. Provision managed PostgreSQL 15+ with TLS and `NOBYPASSRLS` runtime role.
2. Migrate remaining JSON write paths to transactional PG repositories.
3. Run reconciliation against staging copy with zero count/sum drift.
4. Obtain formal sign-off before enabling `cutoverPermitted`.
