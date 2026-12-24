# SchoolSoul OS V30.3 — Unified Core Architecture Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS V30.3

---

## 1. Architectural Principle: Consolidate, Do Not Duplicate

Instead of rebuilding SchoolSoul OS or creating parallel engines, V30.3 introduces a thin **Mother System Facade** over existing production services:

```
Dashboard.tsx
  └── UnifiedOperationsStrip (dark #0b1429 / gold #f59e0b)
        └── /api/core/*  (server/routes/unifiedCoreV303.ts, auth-gated via authenticateJWT)
              └── server/services/unifiedCoreEngine.ts
                    ├── server/services/sectorResolution.ts       (Reused: canonical conflict-aware resolver)
                    ├── server/middleware/authMiddleware.ts       (Reused: RBAC + resolveAuthorizedStudentIdsForUser)
                    ├── server/services/timetableSolver.ts        (Reused: detectTimetableConflicts)
                    ├── server/services/aiProviderService.ts      (Reused: Gemini Interactions API + PII minimizer)
                    └── server/db/store.ts                        (Reused: tenant-scoped JSON operational store)
```

## 2. Core Endpoints (`/api/core`)

| Method & Route | Purpose | Auth / Scope | Status |
|---|---|---|---|
| `GET /api/core/operations-summary` | Role-, sector-, and tenant-scoped snapshot (counts or personal summary, approval preview, separated finance snapshot) | Authenticated; finance omitted for non-finance roles; student/parent get personal summary only | **Implemented** |
| `GET /api/core/approval-queue` | Unified queue aggregating admissions, market moderations, payment verifications, early warnings, sector governance | Authenticated staff (`403` for students/parents) | **Implemented** |
| `GET /api/core/search?q=...` | Cross-module scoped search (students, staff, subjects, market listings, community groups) | Authenticated; hides unlinked learners, staff, drafts, and cross-tenant records | **Implemented** |
| `GET /api/core/automation/timetable-conflicts` | Exposes `detectTimetableConflicts` with `publishBlocked` flag | Authenticated staff (`403` for students/parents) | **Implemented** |
| `POST /api/core/automation/bulk-students/validate` | Pure dry-run validator (max 500 rows, intra-batch/existing duplicates, sector class format checks, zero DB write) | Authenticated staff | **Implemented** |
| `GET /api/core/finance/reconciliation` | Strictly separated 3-domain ledger summary (Institutional Fees, School Market, Platform Subscriptions) | Bursar / Administrator / Headteacher (`403` for teachers/students) | **Implemented** |
| `GET /api/core/communications/status` | Honest provider configuration readiness per channel | Authenticated | **Implemented** |
| `POST /api/core/communications/send` | Sends `IN_APP` or honestly returns `UNCONFIGURED_PROVIDER` for external channels (enforces `consentVerified: true`) | Authenticated staff (`403` for students) | **Implemented** |
| `POST /api/core/ai/briefing` | Role-gated executive/operational briefing reusing `aiProviderService.ts` with `deterministicOnly` dry-run option | Authenticated; blocks autonomous actions (`403`), gates finance mode | **Implemented** |

## 3. Core Engine Functions (`server/services/unifiedCoreEngine.ts`)

- `classifyCoreRole` — normalizes server roles into deterministic permission buckets.
- `buildUnifiedOperationsSummary` — returns tenant- and sector-isolated operational KPIs for staff, or strictly personal linkage summaries for students/parents.
- `buildUnifiedApprovalQueue` — eliminates fragmented inbox polling across admissions, marketplace moderation, and payment verification.
- `performScopedUnifiedSearch` — single tenant/role-safe search entrypoint across five domains.
- `validateBulkStudentRegistrationBatch` — prevents dirty imports before commit with zero DB mutation.
- `buildThreeDomainReconciliation` — guarantees Institutional Fees, School Market, and Platform Subscriptions are never commingled.
- `getCommunicationsProviderStatus` — inspects real environment variables without hardcoding or fabricating readiness.

## 4. Dashboard Integration

- `src/components/common/UnifiedOperationsStrip.tsx` is mounted inside `src/pages/Dashboard.tsx` directly above `<SectorWorkspaceOverview />`.
- Uses existing dark (`#0b1429` / `#070e1d`) and gold/amber (`#f59e0b`) styling.
- Preserves all original dashboard panels, sidebar structure, and role navigation.
- Handles loading, offline/unreachable fallback, error banner, empty search hits, and clean mobile/desktop responsiveness.

## 5. Known Architectural Limits

- Currently executes against the JSON operational store (`data/schoolsoul_db.json`) because `DATABASE_URL` / `STORAGE_ENGINE=postgres` are unset in this environment (**Blocked** for production multi-instance scale).
- Runtime manifest intentionally remains `29.0.0-RC1` / schema `2026.29.0` to avoid breaking existing release contracts prior to pilot gate clearance.
