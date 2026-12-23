# SchoolSoul OS — V25.0 Student Administration Report

**Target Schema:** `2026.25.0` | **Report Date:** 2026-12-22

## 1. Admissions-to-Enrolment Workflow

- `PUT /api/admissions/:id` and `POST /api/admissions/:id/enroll` in `server/routes/admissions.ts` are wired PG-first via `operationsRepo` and `v25StudentRepo`.
- `POST /api/admissions/:id/enroll` executes atomically inside a single tenant-scoped transaction:
  1. Checks if the admission is already `Enrolled` (returns `idempotentReplay: true` without duplicating the learner, guardian, or ID card).
  2. Creates `ss_students` record with unique admission number.
  3. Links guardian via `ss_guardians` and `ss_student_guardians` when guardian contact details exist.
  4. Issues `ss_digital_id_cards` entry with SHA-256 QR payload hash and expiry date.
  5. Writes `ss_student_timeline` (`ENROLMENT`) and `ss_audit_events` (`ADMISSION_ENROLL`).
- **Verified:** `V25-ADM-01` PASS (`adm=200, enr1=200(pg=POSTGRES_RELATIONAL), enr2Replay=true`).

## 2. Student Registry, Deduplication & Promotions

- `server/routes/students.ts` routes `GET /`, `GET /:id`, `POST /`, `POST /promote`, `GET /guardians`, `POST /guardians` PG-first when PostgreSQL is active, with JSON fallback while production remains on JSON.
- Duplicate admission numbers within a tenant are rejected with **HTTP `409`** (`DUPLICATE_STUDENT`).
- Bulk promotions/transfers (`POST /api/students/promote`) log each move in `ss_class_assignment_logs` and update student grade/stream/status transactionally.
- **Verified:** `V25-STU-01` PASS (`create=201, dup=409, promo=200(->Senior 2)`).

## 3. Digital Student ID & QR Security

- Added `POST /api/students/:id/qr-revoke` and upgraded `POST /api/students/:id/digital-id` and `POST /api/students/verify-qr` in both PG and JSON paths.
- Verification enforces card status (`Active` vs `Revoked` / `Replaced`) and expiration (`expires_at`).
- **Verified:** `V25-QR-01` PASS (`ok=true, revoked=Revoked, expired=Expired`).

## 4. Strict Parent-Child Ownership Isolation

- `v25StudentRepo.resolveAuthorizedStudentIdsForUser` scopes `Parent`/`Guardian` and `Student` users strictly to linked `ss_student_guardians` / `ss_students.user_id` records inside the active tenant.
- Cross-family single-student reads return **HTTP `403`**.
- **Verified:** `V25-PAR-01` PASS (`parACount=1, crossFamily=403, parBCount=0`).

## 5. Bulk Attendance & Chronic Absence Detection

- `server/routes/attendance.ts` wires `GET /students`, `POST /students/batch`, and `GET /summary` PG-first via `v25AttendanceRepo`.
- Automatically computes attendance rate (`Present / total`) and flags chronic absence patterns (`>= 3` absences).
- Records absence alerts honestly in `ss_communication_messages` with `delivery_status = 'PROVIDER_NOT_CONFIGURED'` (no simulated SMS dispatch).
- **Verified:** `V25-ATT-01` PASS (`saved=4, alerts=3, rate=25%, chronic=1`).

## 6. Schema Audit Alignment Fixed

During suite execution, 4 `INSERT INTO ss_audit_events` statements in `v25Repositories.ts` were aligned to the actual `ss_audit_events` columns `(id, school_id, user_id, action, details, metadata)`, placing `username`, `userRole`, `entityType`, and `entityId` inside `metadata::jsonb`.
