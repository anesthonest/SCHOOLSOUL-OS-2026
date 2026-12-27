# SchoolSoul OS — V30.6 Higher Education Completion Report

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Status Summary:** **WORKING** (faculties, programmes, courses, configurable credit-weighted GPA engine with retakes/exemptions, isolated Higher Ed & TVET demo); **BLOCKED** (live university registrar UAT & external PG deployment).

## 1. Institution-Configurable GPA Engine (`POST /api/v306/ops/higher-ed/calculate-gpa`)
- Accepts institution-supplied `maxScale` (e.g., `5.0`, `4.0`) and `passPoint` — no universal hardcoded grading policy.
- Rejects out-of-scale grade points (`400`) and invalid grading scale bounds.
- **Retake Handling:** Latest attempt per course code supersedes earlier attempts for GPA computation while preserving `failedAttemptsHistoryCount`.
- **Exemption Handling:** Courses flagged `exempted: true` are counted in `exemptionsCount` and excluded from attempted credit denominator.
- Returns `gpa`, `totalAttemptedCredits`, `earnedCredits`, `failedAttemptsHistoryCount`, `exemptionsCount`, `academicStanding`, and explicit `policyNote`.

## 2. Existing Higher Ed & TVET Module + Independent Demo
- Existing `higherEd.ts` (PG-aware via V30.6 bridge) covers faculties, programmes, courses, degree audit, research supervision, internships, and TVET.
- Independent synthetic demo `demo-highered-v306` (**East Africa Polytechnic & University (Synthetic Demo)**) available via `GET /api/demo/sector/HIGHER_EDUCATION/snapshot` and `POST /api/demo/sector-session` with 4 personas (Academic Registrar, Lecturer, Student, Sponsor/Guardian).

## 3. Verification
- `EXP-06` (`5.0` scale retake+exemption = `4.29`, `4.0` scale rejects `4.5` with `400`): **PASS**
- `EXP-01` (isolated Higher Ed demo & JWT binding): **PASS**
- Live port-3000 `/api/demo/sector/HIGHER_EDUCATION/snapshot`: **HTTP 200**
