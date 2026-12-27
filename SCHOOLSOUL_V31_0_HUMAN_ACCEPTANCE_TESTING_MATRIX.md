# SchoolSoul OS — V31.0 Human Acceptance Testing Matrix

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Overall Human UAT Status:** **NOT TESTED** *(Do not substitute automated tests for real human pilot sign-off.)*

| Role | Sector(s) | Required Human Test Scenario | Automated Test | Human UAT | Sign-Off |
|---|---|---|---|---|---|
| Headteacher / Principal | Primary, Secondary | Approve admission, review honest analytics, lock academic term | PASS | NOT TESTED | Pending |
| Class Teacher | Primary, Secondary | Mark daily attendance on physical phone, enter marks, verify unmarked count | PASS | NOT TESTED | Pending |
| Academic Registrar | Higher Ed & TVET | Configure 5.0/4.0 scale, process retake & exemption, audit graduation | PASS | NOT TESTED | Pending |
| Bursar / Accountant | All 3 | Collect real fee payment, verify Pesapal/MoMo webhook, reconcile receipt | BLOCKED (keys) | NOT TESTED | Pending |
| Parent / Guardian | All 3 | Scan real school QR, wait for admin approval, view linked child only | PASS (API) | NOT TESTED | Pending |
| Student / Pupil | All 3 | Browse Market with scoped cache, view own timetable/subjects only | PASS (CDP) | NOT TESTED | Pending |
| ICT / Security Admin | All 3 | Provision PG, rotate secrets, run encrypted S3 backup + real restore drill | BLOCKED (infra) | NOT TESTED | Pending |
