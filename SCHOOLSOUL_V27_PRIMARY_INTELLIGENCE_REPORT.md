# SchoolSoul OS V27.0 — Primary & Nursery Intelligence Report

- **Endpoint:** `GET /api/v27/sector/primary/insights` (`requireSector('PRIMARY')`, `requireRoles(...STAFF_ROLES)`).
- **Calculator:** `computePrimaryInsights(db, schoolId)` in `server/services/v27IntelligenceEngine.ts`.
- **Outputs:**
  - Nursery/Primary competency assessment totals grouped by learning area (`needsSupport` vs `mastered`).
  - Internal PLE practice readiness distribution (`v26PleReadinessRecords`), explicitly labeled `officialUnebConnected: false` and `dataSource: 'INTERNAL_SCHOOL_RECORDS'`.
  - Teacher workload period counts from `timetableSlots`.
  - Non-ranking parent-friendly summary string.
- **Cross-Sector Isolation:** Higher Education and Secondary tenants receive HTTP `403` (`V27-07 PASS`).
- **Verification:** `V27-06 PASS` (`primPle=1`, `officialUnebConnected=false`).
