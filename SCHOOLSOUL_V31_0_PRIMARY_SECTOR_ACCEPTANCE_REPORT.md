# SchoolSoul OS — V31.0 Primary Sector Acceptance Report

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Overall Automated Status:** **WORKING (10/10 Automated Workflows Passed on PGlite)** | **Human Field UAT:** **NOT TESTED**

| ID | Workflow | Role | Backend / PG Result | Final Status |
|---|---|---|---|---|
| P01 | Nursery & Primary admission draft | Headteacher | `POST /api/v306/ops/admissions/draft` → `201` (PG) | WORKING |
| P02 | Multi-guardian access restriction | Parent (unlinked) | `GET /api/v306/ops/guardians/by-student/unlinked` → `403` | WORKING |
| P03 | Class assignment (`Baby Class`) | Headteacher | `POST /api/academics/pg-records` (`PRIMARY_CLASS`) → `201` | WORKING |
| P04 | Subject assignment (`Literacy`) | Headteacher | `POST /api/academics/pg-records` (`PRIMARY_SUBJECT`) → `201` | WORKING |
| P05 | Teacher allocation (`P4`) | Headteacher | `POST /api/academics/pg-records` (`TEACHER_ALLOC`) → `201` | WORKING |
| P06 | Daily unmarked attendance check | Teacher | `GET /api/v306/ops/attendance/unmarked` → `200` | WORKING |
| P07 | Nursery competency isolated demo | Public/Demo | `GET /api/demo/sector/PRIMARY/snapshot` → `200` | WORKING |
| P08 | Authorized guardian pickup record | Headteacher | `POST /api/academics/pg-records` (`GUARDIAN_PICKUP`) → `201` | WORKING |
| P09 | Restricted sick-bay record | Headteacher | `POST /api/academics/pg-records` (`SICK_BAY`) → `201` | WORKING |
| P10 | Primary rules acknowledgment | Parent | `POST /api/v306/ops/regulations/pri-rules/acknowledge` → `201` | WORKING |

*Note:* Mobile teacher attendance speed on physical low-end Android phones remains **NOT TESTED** (viewport responsiveness verified at `390x844` in `CDP-02`).
