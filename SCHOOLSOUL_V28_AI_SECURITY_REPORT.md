# SCHOOLSOUL OS V28.0 — AI SECURITY REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Release Candidate:** `28.0.0-RC1` (`SS-V28-RC1-20261223`)  
**Schema Version:** `2026.28.0`  
**Status:** **HUMAN-IN-THE-LOOP CONTROLS VERIFIED**

## Executive Summary
SchoolSoul OS V28.0 verified the V27 intelligence and automation layer's security boundaries across server-side credential isolation, PII minimization, safeguarding exclusions, human confirmation gates, metadata-only audit logging, and deterministic offline fallback. No autonomous AI authority over student grades, credentials, fees, or disciplinary decisions is permitted.

## Key Security Controls Verified
- **Server-Side Credential & API Isolation:**
  - Gemini integration runs exclusively server-side via the `@google/genai` Interactions API using `process.env.GEMINI_API_KEY` (`SET` in this environment).
  - No API keys are exposed to the React client bundle or user-facing configuration dialogs.
  - Stateless request handling (`store: false`) prevents unintended upstream persistence of institutional prompt data.
- **PII Minimization & Data Redaction:**
  - Context payloads pass through `minimizePromptContext` prior to model invocation (`V27-10` and `V28-18` verified).
  - Sensitive safeguarding records and raw student identifiers are excluded from AI prompts and recommendations.
- **Autonomous Decision Block & Human-in-the-Loop Workflow:**
  - Attempts by AI endpoints or automation payloads to directly execute irreversible actions are rejected with `403 AI_AUTONOMOUS_DECISION_BLOCKED`.
  - AI-assisted operational proposals follow a mandatory `DRAFT -> CONFIRMED` workflow requiring explicit human review and authorization before state mutation.
- **Auditability & Tenant Scoping:**
  - `/api/v27/assistant/audit` requires authentication (verified `401` on live unauthenticated probe) and stores metadata-only audit records scoped to the active tenant.
  - Cross-tenant data retrieval inside intelligence alerts (`ss_intelligence_alerts`) and assistant summaries is blocked by tenant isolation filters.
- **Deterministic Offline Fallback:**
  - Core institutional workflows (attendance, grading, timetabling, fee ledgers, reporting) continue functioning with deterministic rule-based analytics when external AI connectivity is unavailable.

## Verification Evidence
- **`tests/verifyV27IntelligenceAutomationSuite.ts`:** `19/19 PASS`
- **`tests/verifyV28ReleaseCandidateSuite.ts`:** `20/20 PASS` (includes `V28-18` PII minimization and AI security checks)
- **Live HTTP Probe (`GET /api/v27/assistant/audit`):** `401 Unauthorized` when unauthenticated

## Open Production Considerations
- Monitor Gemini API rate limits, billing quotas, and institutional opt-in settings per tenant before enabling AI workflows for pilot institutions.
- Review institutional data-processing agreements (DPAs) regarding cloud AI inference prior to uploading sensitive student cohorts.
