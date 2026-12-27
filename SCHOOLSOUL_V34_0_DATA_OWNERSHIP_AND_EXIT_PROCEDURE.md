# SCHOOLSOUL OS V34.0 — DATA OWNERSHIP AND EXIT PROCEDURE

**Developer:** VINEXSAH TECHNOLOGIES

---

## School Data Ownership Principles

- Every participating institution owns its learner, staff, attendance, assessment, financial, and community records.
- SchoolSoul OS never merges records across tenants and never uses protected or pilot school data for unrelated institutions.
- Every record retains strict `schoolId` isolation in both local development storage and PostgreSQL FORCE RLS (`92` RLS tables).

## Controlled Pilot Export & Exit Procedure

1. **Notice & Freeze:** Pause new writes/invitations for the exiting `schoolId` (keep read-only admin access active).
2. **Formula-Safe Export:** Export tenant-scoped CSV/JSON datasets (verified RBAC-protected in `EXP-04`; students blocked) covering learners, guardians, attendance, marks/transcripts, fee ledgers, receipts, and audit trail.
3. **Reconciliation Sign-Off:** Deliver SHA-256 checksums + record-count & financial-sum certificate signed by the school Administrator.
4. **Retention & Secure Decommissioning:** Retain encrypted archive for agreed statutory period under Object Lock, then purge active tenant rows only after written school sign-off without touching any other tenant or protected institution.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
