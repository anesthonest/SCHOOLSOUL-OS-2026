# SchoolSoul OS — V30.6 Attendance and Offline Report

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Status Summary:** **WORKING** (attendance marking, leave review, primary guardian pickups, sick bay visits, unmarked learner detection, offline transition safety); **NOT TESTED** (physical low-bandwidth/multi-day rural offline conflict drills).

## 1. Capabilities
- **Existing Attendance Engine (`attendance.ts`, PG V25):** Bulk daily marking, Present/Absent/Late/Excused statuses, leave requests with review, PRIMARY-sector authorized guardian pickups, and restricted sick bay visits preserved untouched.
- **Unmarked Learners Check (`GET /api/v306/ops/attendance/unmarked`):** Filters by `date` and optional `classGrade`, returning `totalLearners`, `markedCount`, `unmarkedCount`, and the exact `unmarkedLearners` list so teachers can verify completion before closing roll call.
- **Offline Transition Safety:**
  - Verified in headless Chromium (`CDP-03`) — browser transitions cleanly to `navigator.onLine=false` with zero uncaught JS exceptions.
  - Offline sync (`sync.ts`) scoped by tenant and user authorization with fail-closed PG guard when `STORAGE_ENGINE=postgres`.
  - School Market offline cache (`marketplaceApi.ts`) strictly scoped by school ID (`v2` keys; `0` legacy keys verified in `CDP-01`, `CDP-04`, `CDP-07`).

## 2. Verification
- `EXP-03` (unmarked attendance check returning exact learner counts): **PASS**
- `CDP-03` (offline browser transition stability): **PASS**
- Multi-device concurrent offline sync conflict resolution in live PG: **NOT TESTED**
