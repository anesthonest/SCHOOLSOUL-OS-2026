# SCHOOLSOUL OS V28.0 — SECTOR COMPLETION REPORT

**Schema:** `2026.28.0` | **Architecture:** Mother System with 3 Sector-Locked Subsystems

| Sector | Lock Key | Core Workflows Verified | Isolation Status |
|---|---|---|---|
| **Primary & Nursery** | `PRIMARY` | Admissions, student passport, guardians, attendance, nursery competencies, meals/transport, PLE internal practice readiness (no fake UNEB), early-warning insights | Cross-sector access to Secondary/Higher Ed returns `403` |
| **Secondary (O-Level & A-Level)** | `SECONDARY` | Streams, subjects, A-Level combinations (PCM validation), assessments, ranking ties (`1,1,3`), mark approval/publish gate (`409` on draft), report cards, boarding/dormitories/exeat SoD (PostgreSQL CHECK), timetables | Cross-sector access to Primary/Higher Ed returns `403` |
| **Higher Education & TVET** | `HIGHER_EDUCATION` | Semesters, faculties, programmes, prerequisite enforcement, exact 5.0 GPA/CGPA, official transcripts with SoD (`403` self-approve, `200` VC/Dean approve), TVET competency assessments & tool checkouts | Cross-sector access to Primary/Secondary returns `403` |

## Defect Fixed Affecting Higher Ed & Secondary
- **`server/routes/v26Operations.ts`:** `ACAD_ADMIN_ROLES` now explicitly includes `'Academic Registrar'`, `'Vice Chancellor'`, and `'Deputy Headteacher'` so built-in institutional leadership roles work across all academic, transcript, and timetable endpoints.

## Protected Institutions
- `school-acceptance-1796468424301` — `SECONDARY`, `sectorLocked: true`
- `demo-tenant-v20` — `SECONDARY`, `sectorLocked: true`

Both verified intact across V24, V25, V26, V27, and V28 suites.
