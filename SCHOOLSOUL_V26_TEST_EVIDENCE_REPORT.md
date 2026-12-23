# SchoolSoul OS — V26.0 Test Evidence Report

**Target Schema:** `2026.26.0` | **Report Date:** 2026-12-22  
**Database Engine:** Isolated local **PGlite PostgreSQL 19.0 WASM**  
**Remote Managed PostgreSQL:** `NOT_TESTED`  

---

## 1. V26 Academic & Finance Suite — `18/18 PASS` (Exit 0)

Command: `npx tsx tests/verifyV26AcademicFinanceSuite.ts`

| ID | Category | Result | Measured Output |
|---|---|---|---|
| `V26-MIG-01` | MIGRATION | PASS | `ver=2026.26.0, migrated=true, idempotent=true, rolledBack=true` |
| `V26-DB-01` | SCHEMA | PASS | `tables=73/73, forceRls=68/68, added=8` |
| `V26-REC-01` | RECONCILIATION | PASS | `stu=571/571, subj=23/23, ass=6/6, ms=15/15, marks=300/300, rc=75/75, orphans=0` |
| `V26-ACAD-01` | ACADEMIC_BASE | PASS | `term=201(TERM), sem=201(SEMESTER)` |
| `V26-GRD-01` | GRADING | PASS | `scale=201, evalGrade=A, pts=5` |
| `V26-PRIM-01` | PRIMARY | PASS | `ple=201, src=INTERNAL_PRACTICE_ONLY, uneb=false, crossSector=403` |
| `V26-SEC-01` | SECONDARY | PASS | `pcmEligible=true, badEligible=false, issues=2` |
| `V26-EXM-01` | EXAMS | PASS | `pos3=3, support=1, draftPub=409, appPub=200` |
| `V26-HE-01` | HIGHER_ED | PASS | `prereqAllowed=false, missing=MTH101, gpa=4.5` |
| `V26-TRN-01` | TRANSCRIPTS | PASS | `create=201, selfApp=403, deanApp=200, verified=true` |
| `V26-TVET-01` | TVET | PASS | `status=201, comp=COMPETENT` |
| `V26-TT-01` | TIMETABLE | PASS | `conflictPub=409, okPub=201, altCount=10` |
| `V26-FIN-01` | FINANCE | PASS | `coa=201, unbal=400, bal=201, closedPost=409, reopen=200, tbBal=true, bsBal=true, recon=RECONCILED` |
| `V26-FIN-02` | LEDGER_SPLIT | PASS | `schoolFeesDr=1000000, platformSubDr=0` |
| `V26-EXP-01` | EXPORT_RBAC | PASS | `parent=403, owner=200` |
| `V26-RLS-01` | RLS_ISOLATION | PASS | `crossTenantRowsVisible=0` |
| `V26-FC-01` | FAIL_CLOSED | PASS | `status=503` |
| `V26-SAFE-01` | SAFETY | PASS | `stJude=SECONDARY:locked=true, demo=SECONDARY:locked=true, shaMatch=true` |

## 2. Full Regression Sweep (Sequential)

- **V25 Suite:** **18/18 PASS** (Exit 0, `tables=65/65, forceRls=60/60, pre=9f115b5eb6da..., post=9f115b5eb6da...`).
- **V24 Suite:** **18/18 PASS** (Exit 0, `tables=55, forceRls=50/50, users=115/115, cutover=false`).
- **V23 Suite:** **14/14 PASS** (Exit 0, `tables=46/46, tenantScopedRls=42, gatesPassed=0/10, bench 1000: 124.49ms/2.4ms`).
- **V22 Suite:** **14/14 PASS** (Exit 0, `40/40 base tables, restoredStudents=573, bench 1000: 125.01ms/3.19ms`).

## 3. Typecheck, Build, Restart & Live Probes

- `npx tsc --noEmit`: **Exit 0** (0 errors).
- `compile_applet`: **Build succeeded - the applet is compiled**.
- `restart_dev_server`: **Dev server restarted successfully**.
- **Live HTTP Probes (`http://127.0.0.1:3000`):** `17/17` expected (`/api/health -> 200`; all 16 protected V26/V25/V22 endpoints -> `401`).

## 4. Not Executed / Unverified

- Automated Playwright/browser click-through across desktop/tablet/mobile viewports was not run in this environment.
- Remote managed PostgreSQL connection and load testing beyond 1,000 rows were not executed.
- Live external SMS/WhatsApp/Email/USSD, Mobile Money/Pesapal/Bank callbacks, and UNEB/EMIS APIs were not tested (unconfigured).
