# SCHOOLSOUL OS V28.0 — END-TO-END WORKFLOW REPORT

All 7 institutional journeys were executed on **isolated test tenants** (`v28-prim-a`, `v28-sec-a`, `v28-sec-b`, `v28-he-a`) and **isolated in-memory PGlite** with zero writes to live `data/schoolsoul_db.json`.

| # | Journey | Result | Evidence |
|---|---|---|---|
| 1 | Student registration → guardian link → placement → digital QR ID | `PASS` | Verified in `V25-ADM-01`, `V25-STU-01`, `V25-QR-01`, `V28-12` (valid/revoked/expired QR checks) |
| 2 | Attendance marking → absence alert queue | `PASS` | `V28-08` (offline attendance sync), `V28-12` (`POST /api/v25/communications/send` → `201`, honest `PROVIDER_NOT_CONFIGURED`) |
| 3 | Examination setup → mark entry → draft publish blocked (`409`) → approval → publish | `PASS` | `V26-EXM-01` (`draftPub=409`, `appPub=200`), `V28-13` (SoD transcript `selfApprove=403`, `vcApprove=200`) |
| 4 | Fee collection → idempotency → ledger split → receipts → CoA/TB/BS/CF | `PASS` | `V25-ACCT-01`, `V26-FIN-01`, `V26-FIN-02` (`SCHOOL_FEES` vs `PLATFORM_SUBSCRIPTION`), `V28-14` (`coa=201`, `stmts=200`, `periods=200`), `V28-11` |
| 5 | Parent journey → linked child only, cross-family/finance/audit blocked | `PASS` | `V25-PAR-01` (`crossFamily=403`), `V27-14`, `V28-15` (`finance=403`, `aiAudit=403`, `crossSector=403`) |
| 6 | Higher Ed journey → semester registration → prerequisite block → GPA/CGPA → transcript SoD → TVET | `PASS` | `V26-HE-01`, `V26-TRN-01`, `V26-TVET-01`, `V28-13` (`prereq=200`, `gpa=200`, `selfApprove=403`, `vcApprove=200`) |
| 7 | Timetable journey → conflict block (`409`) → clean publish → utilization rationale | `PASS` | `V26-TT-01` (`conflictPub=409`, `okPub=201`), `V27-09`, `V28-17` (`slots=2`, `conflicts=2`, `rationale=1`) |
