# SCHOOLSOUL OS V34.0 — PILOT TENANT ONBOARDING PROCEDURE

**Developer:** VINEXSAH TECHNOLOGIES  
**Guard Endpoint:** `POST /api/v340/pilot-tenant/validate` (verified `400` on protected/demo/test IDs, `200` on clean pilot IDs)

---

## Mandatory Onboarding Rules

1. **Dedicated Tenant ID:** Always assign a fresh identifier (e.g. `pilot-kampala-high-2027`). `validatePilotTenantCandidate()` explicitly **rejects**:
   - Protected institutions (`school-acceptance-1796468424301`, `demo-tenant-v20`)
   - Demo prefixes (`demo-*`)
   - Historical test prefixes (`school-acceptance-*`, `school-market-tenant-*`, `*test-tenant*`)
2. **Sector Selection & Locking:** Choose `PRIMARY`, `SECONDARY`, or `HIGHER_EDUCATION` once during setup and lock `sectorLocked = true`.
3. **Administrator & Role Setup:** Create initial Headteacher/Administrator account using unique strong credentials; assign granular RBAC roles.
4. **Profile & Branding:** Configure institution name, country pack, currency, academic year/term, and logo.
5. **Safe Data Import:** Run dry-run validation before importing learners/staff; confirm zero duplicates and zero cross-tenant IDs.
6. **QR Invitations:** Issue expiring, revocable school-scoped invitations for staff, parents, and students.
7. **Backup & Monitoring Enrollment:** Confirm daily encrypted off-site backups and monitoring alerts are active before onboarding real learner records.
8. **Safe Pilot Suspension:** Revoke active invitations and disable logins without deleting institutional records; keep read-only audit access for compliance.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
