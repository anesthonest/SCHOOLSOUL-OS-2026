# SchoolSoul OS — V26.0 Feature Gap Matrix

**Target Schema:** `2026.26.0` | **Audit Date:** 2026-12-22

Classification legend: `EXISTING_AND_VERIFIED` | `EXISTING_BUT_INCOMPLETE` | `BROKEN` | `MISSING` | `EXTERNAL_INTEGRATION_REQUIRED`

| Domain | Feature | Pre-V26 State | V26 Planned Action |
|---|---|---|---|
| Universal Academic | Academic Years & Terms | `EXISTING_AND_VERIFIED` | Extend period types (`TERM`, `SEMESTER`, `TRIMESTER`) & preserve historical years via `/api/v26/academic/periods` |
| Universal Academic | Configurable Grading Scales (Numeric & GPA) | `MISSING` | Add `ss_grading_scales` (FORCE RLS) + deterministic evaluator (`v26AcademicFinanceEngine.ts`) |
| Primary / Nursery | Baby/Middle/Top, P.1–P.7, Nursery Competencies | `EXISTING_BUT_INCOMPLETE` | Reuse `academics.ts` + PG table `ss_nursery_competencies`; add `/api/v26/primary/*` summary & report-card integration |
| Primary / Nursery | PLE Preparation & Readiness | `MISSING` | Add `ss_ple_readiness_records` (FORCE RLS) + `/api/v26/primary/ple-readiness` (no fake UNEB claim) |
| Primary / Nursery | Official UNEB Integration | `EXTERNAL_INTEGRATION_REQUIRED` | Keep honestly marked unconfigured; never fabricate UNEB results |
| Secondary | O-Level Subjects & Classes | `EXISTING_AND_VERIFIED` | Reuse `academics.ts` & `ss_subjects`/`ss_subject_enrolments` |
| Secondary | A-Level Combinations (PCM, PCB, HEG, custom) | `EXISTING_BUT_INCOMPLETE` | Reuse `academics.ts`; add `/api/v26/secondary/combinations/validate` detecting incomplete/incompatible setups |
| Secondary | Examination Workflow (`Draft -> Submitted -> Approved -> Locked`) | `EXISTING_AND_VERIFIED` | Reuse SoD mark sheets; add `/api/v26/secondary/exams/:id/publish` protecting published results |
| Secondary | Configurable Grading, Aggregate & Ranking | `EXISTING_BUT_INCOMPLETE` | Add `/api/v26/secondary/exams/calculate-ranking` driven by institution `ss_grading_scales` |
| Secondary | Examination Analytics & Support Flags | `MISSING` | Add `/api/v26/secondary/exams/:id/analytics` (explainable non-AI statistical diagnostics) |
| Higher Ed / TVET | Faculties, Programmes, Courses, Prerequisites | `EXISTING_AND_VERIFIED` | Reuse `higherEd.ts`; add `/api/v26/higher-ed/check-prerequisites` server-side validator |
| Higher Ed / TVET | GPA / CGPA (4.0, 5.0, custom scales) & Standing | `EXISTING_BUT_INCOMPLETE` | Add reproducible `/api/v26/higher-ed/gpa-calculate` engine supporting 4.0, 5.0, custom |
| Higher Ed / TVET | Official Transcripts w/ Unique Ref & SoD | `EXISTING_BUT_INCOMPLETE` | Add `ss_transcripts` (FORCE RLS + SoD `CHECK`) + approve/verify API |
| Higher Ed / TVET | TVET Practical & Industrial Attachment Assessments | `MISSING` | Add `ss_tvet_assessments` (FORCE RLS) separate from GPA grading |
| Timetabling | Deterministic Constraint Solver & Conflict Detect | `EXISTING_AND_VERIFIED` | Reuse `timetableSolver.ts` (`CONSTRAINT_SOLVER_DETERMINISTIC`) |
| Timetabling | Published Versions, Role Views & Alternative Slots | `MISSING` | Add `ss_timetable_versions` (FORCE RLS) + `/api/v26/timetable/*` + UI wiring |
| Finance | Fee Structures, Accounts, Immutable Payments, Reversals | `EXISTING_AND_VERIFIED` | Reuse `finance.ts` (immutable PUT/DELETE blocked, SoD reversal) |
| Finance | Chart of Accounts | `MISSING` | Add `ss_chart_of_accounts` (FORCE RLS) separated by `SCHOOL_FEES` vs `PLATFORM_SUBSCRIPTION` |
| Finance | Financial Periods (Open/Close/Reopen Lock) | `MISSING` | Add `ss_financial_periods` (FORCE RLS) blocking postings to closed periods |
| Finance | Double-Entry Journals & Ledger Split | `EXISTING_AND_VERIFIED` | Upgrade via `/api/v26/finance/journals` enforcing balance + period lock + ledger split |
| Finance | Trial Balance, I&E, Balance Sheet, Cash Flow | `MISSING` | Add `/api/v26/finance/statements` strictly refusing fabricated output from unbalanced journals |
| Finance | Bank & Mobile Money Reconciliation | `EXISTING_BUT_INCOMPLETE` | Add `ss_bank_reconciliations` (FORCE RLS) + `/api/v26/finance/reconciliations` |
| Finance | Live Mobile Money / Pesapal / Bank Settlement | `EXTERNAL_INTEGRATION_REQUIRED` | Keep `9/9 NOT_CONFIGURED`, `liveSettlementEnabled: false` |
| Comms | SMS / WhatsApp / Email / USSD Delivery | `EXTERNAL_INTEGRATION_REQUIRED` | Keep `PROVIDER_NOT_CONFIGURED` honest status |
| Reporting | Unified Reporting Centre & RBAC Exports | `EXISTING_BUT_INCOMPLETE` | Add `/api/v26/reports/summary` and `/api/v26/reports/export/:entity` (CSV, RBAC) |
| Database | Remote Managed PostgreSQL Cutover | `EXTERNAL_INTEGRATION_REQUIRED` | Keep `cutoverPermitted: false`; verify V26 on isolated local PGlite PostgreSQL 19.0 |
