# SchoolSoul OS V27.0 — Pre-Implementation Audit

**Developer:** VINEXSAH TECHNOLOGIES  
**Base Milestone:** V26.0 (`2026.26.0`)  
**Target Milestone:** V27.0 (`2026.27.0`)  
**Audit Date:** 2026-12-22

---

## 1. Verified Pre-V27 Backups & Protected Institutions

| Artifact | SHA-256 Checksum | Status |
|---|---|---|
| `data/schoolsoul_db.json` | `9f115b5eb6daee17815a39a1c2d4e073c274eaf65df7e88023cfaee6c3549eda` | Live baseline verified |
| `data/backups/schoolsoul_db_pre_v27_backup.json` | `9f115b5eb6daee17815a39a1c2d4e073c274eaf65df7e88023cfaee6c3549eda` | Verified match |
| `data/backups/src_pre_v27_backup.tar.gz` | `3760e2918a05b8d61cf13207633b3748cfe3b9e486d7b803a4f357f4960b0754` | Verified archive |

Protected institutions (never altered, reset, or seeded with test data):
- **St. Jude International Academy & Technical Institute:** `school-acceptance-1796468424301` (`SECONDARY`, `sectorLocked: true`)
- **St. Jude International Academy (DEMO):** `demo-tenant-v20` (`SECONDARY`, `sectorLocked: true`)

---

## 2. Existing V26 Database & Storage State

- **Active Runtime Storage:** `JSON_OPERATIONAL_STORAGE` (`DATABASE_URL` unset; `cutoverPermitted: false`; `liveSettlementEnabled: false`).
- **PostgreSQL Relational Schema (V26):** 73 tables total (5 global + 68 tenant-scoped `FORCE ROW LEVEL SECURITY`).
- **JSON Operational Call-Site Footprint:** 63 files, 563 `readServerDB(`, 377 `writeServerDB(`, 940 total call sites.
- **External Providers:** 9/9 external SMS, WhatsApp, Email, payment, and UNEB integrations remain `NOT_CONFIGURED`.
- **Key Baseline JSON Record Counts:** `students: 571`, `guardians: 155`, `admissions: 1`, `studentAttendance: 1009`, `timetableSlots: 30`, `subjects: 23`, `aLevelCombinations: 4`, `assessments: 6`, `markSheets: 15`, `studentMarks: 300`, `reportCards: 75`, `feeStructures: 3`, `studentFeeAccounts: 398`, `paymentRecords: 386`, `feeReceipts: 180`, `users: 115`, `roles: 22`, `v17Institutions: 2`.

---

## 3. Existing AI & Intelligence Modules Inspected (Reuse — Do Not Duplicate)

| File | Route / Mount | Capabilities | Defect / Gap Found |
|---|---|---|---|
| `server/routes/aiIntelligence.ts` | `/api/ai/query` | Tenant- & self/parent-scoped live summary using `@google/genai` (`gemini-4-hydrogen`) + offline fallback | **Defect (line 29):** reads `db.schoolProfile?.educationSector \|\| 'SECONDARY'` instead of `resolveAuthoritativeSector(db, schoolId)`. Will be fixed in V27. |
| `server/routes/intelligence.ts` | `/api/intelligence/*` | Explainable 5-component health index, forecasts, executive Q&A, CSV/JSON management reports, academic overview | Read-only executive lens; lacks dedicated anomaly detection, finance Q&A, and audit logging table. |
| `server/routes/academicIntelligence.ts` | `/api/academic-intelligence/*` | Configurable early-warning rules, alerts, `403 AI_AUTONOMOUS_DECISION_BLOCKED` guard, teacher-reviewed study packs (`ai.interactions.create`), progression & remedial plans | Lacks PostgreSQL FORCE RLS persistence, separate learner intervention records, consecutive-absence/lateness detectors, and safeguarding isolation guarantees. |
| `src/pages/SchoolIntelligenceHubPage.tsx` | UI | Executive health hub | Will receive compact V27 sector/automation status panel. |
| `src/pages/StudentSuccessIntelligencePage.tsx` | UI | Student success & early warning UI | Will receive compact V27 early-warning & interventions panel. |
| `src/pages/FinancialIntelligencePage.tsx` | UI | Finance intelligence UI | Will receive compact V27 anomalies & forecast panel. |
| `src/pages/AiAssistantPage.tsx` | UI | SchoolSoul AI assistant UI | Will receive compact V27 provider health, action confirmation & audit panel. |

---

## 4. AI SDK & Environment Findings

- `@google/genai` `^2.4.0` is installed in `package.json`.
- `GEMINI_API_KEY` is present server-side (never exposed to frontend or logged).
- Existing model convention: `gemini-4-hydrogen` via server-side client (`httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }`).
- New V27 provider abstraction (`server/services/aiProviderService.ts`) uses `ai.interactions.create` with `store: false` and explicit unavailability/fallback metadata (never pretends deterministic rules output is AI-generated).

---

## 5. V27 Relational Extension Plan

Add **8 tenant-scoped `FORCE ROW LEVEL SECURITY` tables** (bringing schema to **81 tables: 5 global + 76 FORCE RLS**):
1. `ss_early_warning_rules`
2. `ss_intelligence_alerts`
3. `ss_learner_interventions`
4. `ss_forecast_snapshots`
5. `ss_ai_audit_logs`
6. `ss_ai_action_proposals`
7. `ss_automation_rules`
8. `ss_automation_jobs`
