# V35.0 TENANT ISOLATION REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Verification Suites:** `V35-04`, `V33-03`, `V33-06`, `V31-02`, `V306-01`, `V306-02`

---

## Verified Tenant & Sector Isolation Controls

- **PostgreSQL `FORCE ROW LEVEL SECURITY`:** Confirmed `92 / 92` RLS tables in schema registry (`V306-01`) and explicitly queried `pg_class.relforcerowsecurity = true` on `ss_students`, `ss_staff`, `ss_student_attendance`, and `ss_payment_records` (`V35-04`).
- **Superuser Honesty Note:** Embedded PGlite connects as PostgreSQL superuser (which bypasses RLS unless queried with explicit `WHERE school_id = $1` or under a non-superuser role). On managed staging PostgreSQL, connect the application via a dedicated **non-superuser** DB role so RLS enforces isolation even if a query omits a `WHERE` clause.
- **3-Sector Synthetic Daily Operations (`V35-04`):** `pilot-synth-pri-v35` (`PRIMARY`), `pilot-synth-sec-v35` (`SECONDARY`), and `pilot-synth-he-v35` (`HIGHER_EDUCATION`) executed connected workflows with zero cross-sector reads.
- **Cross-Tenant FK Rejection (`V33-03`):** Synthetic `school-c` orphan payment referencing `school-a`/`school-b` student ID was refused (`studentId = null`, `fkCrossTenantBlocked = 1`).
- **Protected Institutions Locked:** `school-acceptance-1796468424301` and `demo-tenant-v20` remain `SECONDARY` + `sectorLocked: true` and are rejected (`HTTP 400`) by both onboarding and lifecycle APIs.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
