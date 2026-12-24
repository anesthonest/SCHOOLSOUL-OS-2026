# SchoolSoul OS V30.2 — Human Acceptance Test Guide

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS (`29.0.0-RC1` / Schema `2026.29.0`)  
**Status:** **`PENDING HUMAN EXECUTION`** *(Do NOT mark any row `PASS` until an authorized human tester executes it and attaches evidence.)*  
**Important Rule:** Run human UAT against **dedicated test institutions** — NEVER alter `school-acceptance-1796468424301` or `demo-tenant-v20`.

---

## Global Evidence & Sign-Off Rules
- **Tester records:** Tester name, role, institution ID, sector, date/time, browser/device, desktop (`1280x800`) + mobile (`390x844`).
- **Evidence to capture per workflow:** Screenshot of valid submit result, screenshot of invalid input rejection, Network tab HTTP status (no PII exposed in public reports), and API/DB confirmation.
- **Pass criteria:** Valid input persists across browser refresh; invalid input is rejected cleanly with honest message; unauthorized roles receive `403` / hidden controls; zero uncaught JS console errors.

---

## A. Primary and Nursery Sector (`PRIMARY`) — 10 Workflows

| # | Form / Workflow | Screen & Nav Path | Role | Test Data | Valid Input | Invalid Input | Expected Result | API / DB Check | Evidence to Capture | Pass/Fail Criteria | Human Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P-01 | Institution setup | Onboarding / Sector Setup | School Owner / Headteacher | `UAT Primary Academy`, `PRIMARY` | Name, country `UG`, sector `PRIMARY`, term calendar | Empty name or attempt to switch locked sector to `SECONDARY` | Saves & locks `PRIMARY`; cross-sector switch blocked (`403`) | `v17Institutions` row has `sectorLocked: true` | Locked badge + 403 error screenshot | Reload keeps `PRIMARY` lock | `[ ] NOT TESTED` |
| P-02 | Student registration | `Students` → Add Pupil | Headteacher / Registrar | `Grace Kato`, `P.5 East`, `UAT-PR-001` | Full name, class `P.5`, DOB, admission no. | Missing name or duplicate admission no. | Pupil created; duplicate rejected (`409`) | `GET /api/students` includes record | List row + duplicate rejection | Persists after refresh | `[ ] NOT TESTED` |
| P-03 | Guardian registration | `Students` → Pupil Profile → Guardians | Headteacher / Registrar | `Mary Kato`, `+256700000001` | Name, relationship `Mother`, valid phone | Invalid/empty phone or unlinked parent access | Guardian linked to `UAT-PR-001` only | Linked ID matches student | Profile link screenshot | Unlinked parent gets `403` | `[ ] NOT TESTED` |
| P-04 | Class allocation | `Academics` → Classes / Streams | Headteacher / DOS | `P.5`, stream `East` | Valid class code/name & teacher | Duplicate class code or student role submit | Class saved; student blocked (`403`) | `GET /api/academics/classes` | Class roster screenshot | Appears in attendance picker | `[ ] NOT TESTED` |
| P-05 | Attendance | `Attendance` → Daily Register | Class Teacher | `P.5 East`, today, `Present` | Mark all pupils, submit Morning session | Re-submit same date/session or student submits | First submit `200`; duplicate `409`; student `403` | `studentAttendance` count +1 | Success toast + duplicate alert | Zero duplicate records | `[ ] NOT TESTED` |
| P-06 | Assessments | `Academics` → Nursery / Primary Assessments & PLE Readiness | Teacher / DOS | Term 1 Literacy / Numeracy competency | Valid score/rating within range | Negative score or score > max; Secondary tenant access | Valid saved; invalid `400`; Secondary `403` | `GET /api/academics/nursery-competencies` / `ple-readiness` (`officialUnebConnected: false`) | Saved competency + honesty banner | No fake UNEB connection claim | `[ ] NOT TESTED` |
| P-07 | Fees and receipts | `Finance` → Fee Structures & Receipts | Bursar | `P.5 Term 1 Fees`, `350,000 UGX` | Title, class `P.5`, line items > 0 | Negative amount or student creating fee | Created `201`; manual/unverified payment stays pending | `GET /api/finance/fee-structures` | Structure + receipt status badge | Never fake `PAID_VERIFIED` | `[ ] NOT TESTED` |
| P-08 | Parent portal | Login as Parent → Dashboard / Child View | Parent | Linked `UAT-PR-001` | View own child attendance, fees, assessments | Attempt URL/API of unlinked pupil | Shows only linked child; unlinked returns `403` | `GET /api/students/<unlinked>` -> `403` | Child view + 403 network proof | Zero sibling/other-child leaks | `[ ] NOT TESTED` |
| P-09 | QR Community | `Digital Community Hub` → Groups / QR Invite | Headteacher & Parent | `P.5 Parents Group` | Staff creates group, posts notice, generates 15-min invite QR | Parent attempts group create/pin; Alumni role join on Primary | Staff succeeds; parent `403`; Alumni blocked `403`; consent required | `POST /api/community/groups` & `/api/qr/*` | Group + invite QR + 403 check | Identity QR distinct from Invite QR | `[ ] NOT TESTED` |
| P-10 | School Market | `School Market & Canteen` | Pupil & Staff | `Primary Art Craft`, `10,000 UGX` | Pupil submits listing; Staff moderates | Pupil self-approves listing or opens `Coupons` tab | Listing starts unapproved; minor anonymized (`Grace N.`); `Coupons` hidden for pupil | `GET /api/market/listings` (`isPublished: false` until approved) | Pending moderation + anonymization + staff tab | Reload shows scoped `schoolsoul_mkt_v2:*` | `[ ] NOT TESTED` |

---

## B. Secondary Sector (`SECONDARY` — O-Level & A-Level) — 10 Workflows

| # | Form / Workflow | Screen & Nav Path | Role | Test Data | Valid Input | Invalid Input | Expected Result | API / DB Check | Evidence to Capture | Pass/Fail Criteria | Human Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S-01 | Institution setup | Onboarding / Sector Setup | Admin / Headteacher | `UAT Secondary College`, `SECONDARY` | Name, country `UG`, O-Level & A-Level flags | Attempt cross-sector switch to `PRIMARY` after lock | Locked `SECONDARY`; switch blocked (`403`) | `v17Institutions` locked `SECONDARY` | Lock status + 403 response | Unchanged after refresh | `[ ] NOT TESTED` |
| S-02 | O-Level & A-Level structures | `Academics` → Classes / Streams | DOS / Admin | `S.3 North`, `S.5 Science` | Distinct codes, capacity > 0 | Duplicate code or Primary endpoint access | Classes saved; Primary-only routes return `403` | `GET /api/academics/classes` | Both levels shown | Correct sector terminology | `[ ] NOT TESTED` |
| S-03 | Subject & combination management | `Academics` → Subjects / A-Level Combinations | DOS | `PCM/ICT` (Physics, Chem, Math + Sub-ICT) | 3 principals + subsidiary | Empty subject list or Primary tenant access | Saved; Primary gets `403` | `GET /api/academics/combinations` | Combination card screenshot | Shows in S.5 allocation | `[ ] NOT TESTED` |
| S-04 | Student admission | `Admissions` / `Students` | Registrar / Admin | `Brian Ochieng`, `S.3`, `UAT-SC-001` | Complete admission form | Duplicate admission no. or missing class | Admitted `201`; duplicate rejected | `GET /api/students` | Student passport screenshot | Persists after reload | `[ ] NOT TESTED` |
| S-05 | Attendance | `Attendance` → Register + Boarding Exeat | Teacher / Warden | `S.3 North`, Morning; Exeat pass | Valid register mark & exeat dates | Duplicate mark (`409`); Primary accesses exeat (`403`) | First `200`; duplicate `409`; Primary `403` | `studentAttendance` & `/api/academics/boarding/exeat` | Register + exeat proof | Zero duplicates | `[ ] NOT TESTED` |
| S-06 | Examinations and results | `Academics` → Exams / Grade Evaluation | DOS / Teacher | Score `85` on UNEB Scale (`D1`) | Valid marks inside 0–100 + DOS approval | Score > 100 or unapproved result publish | Evaluates `D1`; unapproved publish blocked | `POST /api/v26/academic/grade-evaluate` | Grade evaluation + approval state | Cannot publish drafts | `[ ] NOT TESTED` |
| S-07 | Fees and receipts | `Finance` → Fee Structures & Receipts | Bursar | `S.3 Term 1 Tuition`, `450,000 UGX` | Valid mandatory fee items | Negative fee, student submit, or fake `PAID_VERIFIED` | Created `201`; student `403`; unverified stays `PENDING_VERIFICATION` | `GET /api/finance/fee-structures` | Structure + receipt verification | Isolated from Primary & Market | `[ ] NOT TESTED` |
| S-08 | Parent / Student portals | Login as Parent & Student | Parent, Student | Linked `UAT-SC-001` | View own marks, fees, timetable | Access sibling/other learner or Admin actions | Scoped strictly to own/linked learner | `403` on foreign student ID | Both portal screenshots | Zero PII leaks | `[ ] NOT TESTED` |
| S-09 | QR Community | `Digital Community Hub` | Admin & Student | `S.3 Revision Club` | Admin creates, pins, posts announcement | Student attempts create/pin/announce; spoofed headers | Admin succeeds; student `403`; spoof ignored | `POST /api/community/groups` | Pinned post + 403 capture | Sender bound to auth user | `[ ] NOT TESTED` |
| S-10 | School Market | `School Market & Canteen` | Staff & Student | `Revision Guide`, `25,000 UGX`, coupon `BACK10` | Staff creates coupon, student applies at checkout | Spoofed client price/discount; student opens `Coupons` | Server recalculates discount; expired/over-limit blocked; tab hidden for student | `GET /api/market/discounts?manage=true` (`403` for student) | Staff tab + student checkout + 403 | Zero legacy global cache keys | `[ ] NOT TESTED` |

---

## C. Higher Education and TVET Sector (`HIGHER_EDUCATION`) — 10 Workflows

| # | Form / Workflow | Screen & Nav Path | Role | Test Data | Valid Input | Invalid Input | Expected Result | API / DB Check | Evidence to Capture | Pass/Fail Criteria | Human Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| H-01 | Institution setup | Onboarding / Sector Setup | VC / Admin | `UAT TVET Institute`, `HIGHER_EDUCATION` | Name, credit label `CU` or `ECTS`, GPA scale | Attempt instant switch to `SECONDARY` | Locked `HIGHER_EDUCATION`; switch `403` | `v17Institutions` locked `HIGHER_EDUCATION` | Institutional profile screenshot | Terminology reflects HE/TVET | `[ ] NOT TESTED` |
| H-02 | Programme & course registration | `Higher Ed` → Programmes | Academic Registrar / Admin | `DIT` — `Diploma in IT`, `2 yrs` | `programmeCode`, `programmeName`, award level | Missing code, duplicate code (`409`), or Primary access (`403`) | Created `201`; dup `409`; Primary `403` | `POST /api/higher-ed/programmes` | Programme catalog screenshot | Persists after refresh | `[ ] NOT TESTED` |
| H-03 | Student registration | `Students` / Admissions | Registrar | `Mercy Atuhaire`, `Year 1 ICT`, `UAT-HE-001` | Valid student + programme link | Duplicate ID/admission no. | Registered cleanly | `GET /api/students` | HE student record | Appears in course allocation | `[ ] NOT TESTED` |
| H-04 | Academic periods | `Academics` → Periods | Academic Registrar | `2026`, `Semester 1 2026`, `SEMESTER` | Valid start < end dates | End date before start date | Period saved cleanly | `POST /api/v26/academic/periods` | Active semester screenshot | Selectable in grading | `[ ] NOT TESTED` |
| H-05 | Course allocation | `Higher Ed` → Modules / Allocations | Dean / Coordinator | Assign lecturer to `DIT-101` | Valid lecturer + module + semester | Student role attempting allocation | Allocation persisted; student `403` | Course allocation list | Allocation table screenshot | Visible to assigned lecturer | `[ ] NOT TESTED` |
| H-06 | Assessment & results | `Higher Ed` → TVET Assessments | Lecturer / Exams Officer | Practical competency rubric | Valid score & rubric criteria | Primary/Secondary tenant access (`403`) | Saved; cross-sector blocked (`403`) | `GET /api/v26/higher-ed/tvet-assessments` | Rubric + saved assessment | Drafts blocked from QR verify | `[ ] NOT TESTED` |
| H-07 | Fees & financial records | `Finance` → Fee Structures | Bursar | `DIT Semester 1 Tuition`, `900,000 UGX` | Valid tuition line items | Student mutation or fake payment claim | Created `201`; student `403`; pending until verified | `GET /api/finance/fee-structures` | HE invoice/fee screen | Separate from Market/Subscriptions | `[ ] NOT TESTED` |
| H-08 | Student portal | Login as HE Student | Student | `UAT-HE-001` | View own programme, semester, results, fees | View another student or admin controls | Strictly scoped to `UAT-HE-001` | `403` on foreign ID | HE portal screenshot | Zero leaked PII | `[ ] NOT TESTED` |
| H-09 | QR Community | `Digital Community Hub` | Admin & Student | `ICT Alumni & Students` | Allowlisted categories (`Student`, `Applicant`, `Lecturer`, `Staff`, `Alumni`, `Community Member`) | Cross-tenant draft QR credential verify (`403`) | Issued credential shows real institution/sector; draft blocked `403` | `GET /api/qr/verify` | Issued vs draft-blocked proof | Distinct from Primary rules | `[ ] NOT TESTED` |
| H-10 | School Market | `School Market & Canteen` | Staff & Student | `Lab Manual`, variants `Print/PDF` | Variants saved, adult seller attribution (`David Okello`), coupon CRUD | Non-buyer submitting dispute (`403`) | Variants & verified-buyer badge work; non-buyer dispute `403` | `POST /api/market/listings` & disputes | Variant checkout + 403 dispute | Scoped v2 cache only | `[ ] NOT TESTED` |

---

## Human Acceptance Sign-Off Block
- **Primary & Nursery Tester:** ______________________ Date: __________ Verdict: `[ ] PASS  [ ] FAIL`
- **Secondary Tester:** ____________________________ Date: __________ Verdict: `[ ] PASS  [ ] FAIL`
- **Higher Education / TVET Tester:** ______________ Date: __________ Verdict: `[ ] PASS  [ ] FAIL`
- **Final Pilot Approver:** ________________________ Date: __________ Verdict: `[ ] APPROVED  [ ] REJECTED`
