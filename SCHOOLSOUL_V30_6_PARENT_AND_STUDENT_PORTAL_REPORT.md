# SchoolSoul OS — V30.6 Parent and Student Portal Report

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Status Summary:** **WORKING** (strict linked-child authorization, confidential data exclusion, scoped Market cache, unlinked access blocked with `403`).

## 1. Parent Portal (`GET /api/v306/ops/portal/parent`)
- Uses `resolveAuthorizedStudentIdsForUser(db, schoolId, req.user)` returning a `Set<string>` of linked learners.
- Requests for an unlinked `?studentId=` immediately return `403 Forbidden`.
- Exposes only safe learner fields (`id`, `admissionNumber`, `fullName`, `classGrade`, `stream`, `status`) and tenant-scoped notices.

## 2. Student Portal (`GET /api/v306/ops/portal/student`)
- Resolves strictly the signed-in student's own linked profile, tenant subjects, and announcements.
- Sets `confidentialDataExcluded: true` — excludes staff HR records, disciplinary private notes, sick bay restricted entries, and other learners' profiles.
- Verified in headless Chromium (`CDP-07`): Student Market hides Coupon management tabs and stores offline cache strictly under scoped `v2` keys (`0` legacy keys).

## 3. Verification
- `EXP-03` (unlinked parent guardian lookup `403`): **PASS**
- `EXP-08` (parent portal unlinked child `403`, student portal `confidentialDataExcluded: true`): **PASS**
- `CDP-07` (student browser isolation): **PASS**
