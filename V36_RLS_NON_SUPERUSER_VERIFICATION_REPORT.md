# V36.0 RLS NON-SUPERUSER VERIFICATION REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Test ID:** `V36-01-NON-SUPERUSER-RLS-ENFORCEMENT` (`runNonSuperuserRlsVerification()`)  
**Runtime Tested:** **`LOCAL_ISOLATED_PGLITE`** *(must be re-run against managed staging PostgreSQL once provisioned)*

---

## Actual Query Execution Results Under `NOSUPERUSER NOBYPASSRLS` Role

- **Runtime Role:** `schoolsoul_app_runtime`
- **`pg_roles.rolsuper`:** **`false`**
- **`pg_roles.rolbypassrls`:** **`false`**

| Security Test (Executed WITHOUT `WHERE school_id = ...`) | Result | Measured Outcome |
|----------------------------------------------------------|--------|------------------|
| Missing `app.current_school_id` → `SELECT` | **PASS** | **`0` rows returned** (fails closed) |
| Missing `app.current_school_id` → `INSERT` | **PASS** | **BLOCKED** by RLS `WITH CHECK` |
| Tenant A context → `SELECT` | **PASS** | Only `v36-rls-tenant-a`; **`0` Tenant B rows leaked** |
| Tenant A context → `UPDATE` targeting Tenant B row | **PASS** | **`0` rows affected** |
| Tenant A context → `DELETE` targeting Tenant B row | **PASS** | **`0` rows affected** |
| Tenant A context → `INSERT` forged Tenant B row | **PASS** | **BLOCKED** by RLS `WITH CHECK` |
| Tenant B context → `SELECT` | **PASS** | Only `v36-rls-tenant-b` |

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
