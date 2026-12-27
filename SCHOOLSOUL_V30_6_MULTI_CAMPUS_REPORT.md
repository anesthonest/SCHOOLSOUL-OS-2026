# SchoolSoul OS — V30.6 Multi-Campus Report

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Status Summary:** **WORKING** (tenant-scoped consolidated campus summary endpoint); **STRUCTURE ONLY** (multi-campus cross-branch financial consolidation & live transfer workflows require multi-campus pilot data).

## 1. Consolidated Summary (`GET /api/v306/ops/campuses/summary`)
- Protected by `requireRoles(...STAFF_EXPORT_ROLES)` and strictly scoped to the caller's tenant (`belongsToTenant`).
- Returns:
  - `mode`: `"MULTI_CAMPUS"` when `campuses.length > 1`, otherwise `"SINGLE_CAMPUS"`
  - `campusCount`, `totalStudents`, `totalStaff`
  - Per-campus breakdown (`campusId`, `name`, `studentCount`, `staffCount`)
- Preserves strict tenant isolation — no cross-institution aggregation leaks.

## 2. Verification
- `EXP-08` (endpoint returns valid `SINGLE_CAMPUS` / `MULTI_CAMPUS` mode and tenant-scoped counts): **PASS**
- Multi-campus live institution pilot test: **NOT TESTED**
