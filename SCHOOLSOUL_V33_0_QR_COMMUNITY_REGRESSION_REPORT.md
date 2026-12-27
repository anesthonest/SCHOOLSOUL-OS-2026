# SCHOOLSOUL OS V33.0 — QR COMMUNITY REGRESSION REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V33.0  
**Suites Executed:** `V33.0`, `V32.0`, `V31.0`, `V30.1 Browser CDP QA`

---

## Verified QR Community Integrity

1. **Identity Collision Resolution (`communityGroups`, `communityMessages`, `communityProjects`, `schoolInvitations`):**
   - `communityGroups`: `109` rows (`108` global collisions) → `109 / 109` unique tenant-scoped IDs.
   - `communityMessages`: `109` rows (`108` global collisions) → `109 / 109` unique tenant-scoped IDs, with all `109` `groupId` foreign keys remapped strictly inside the same `schoolId`.
   - `communityProjects`: `109` rows (`108` global collisions) → `109 / 109` unique tenant-scoped IDs.
   - `schoolInvitations`: `46` rows (`14` global collisions) → `46 / 46` unique tenant-scoped IDs.
2. **Isolated PostgreSQL Rehearsal:** Persisted `109` groups and `109` messages cleanly with intact FK integrity and `0` duplicates on repeat import.
3. **QR Token Validation (`V32-05`, `W-C-01`):** Valid school QR identity returned `HTTP 200`; forged, expired, revoked, and cross-tenant tokens rejected (`verified=false`).
4. **Browser Community Hub (`CDP-06`):** Authenticated staff navigation to Digital Community Hub completed with `0` uncaught JS exceptions.

## Remaining Human UAT

8 physical-device QR Community scenarios (`QR-UAT-01`..`QR-UAT-08`, incl. live camera scan & QR image upload) remain honestly marked `NOT_TESTED`.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
