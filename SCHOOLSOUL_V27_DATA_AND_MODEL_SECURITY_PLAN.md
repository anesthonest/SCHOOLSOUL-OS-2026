# SchoolSoul OS V27.0 — Data & Model Security Plan

**Developer:** VINEXSAH TECHNOLOGIES  
**Schema Target:** `2026.27.0`

## 1. Core Security Principles

1. **Deterministic Core vs. Advisory AI:** Grades, GPA/CGPA, attendance rates, rankings, fee totals, balances, forecasts, and anomaly flags are computed deterministically on the server. AI models only summarize, explain, and draft recommendations.
2. **No Autonomous High-Stakes Decisions:** Admissions, grading, promotion, expulsion, credit awards, graduation, transcript release, and financial settlement cannot be executed autonomously by AI (`AI_AUTONOMOUS_DECISION_BLOCKED`, HTTP `403`).
3. **Human Confirmation for Actions:** Any state-changing assistant workflow uses `ss_ai_action_proposals` (`DRAFT` → explicit human `CONFIRMED` or `REJECTED`), recording actor ID and timestamp.
4. **Server-Side Provider Isolation:** `GEMINI_API_KEY` stays strictly in server `process.env`. Browser clients never import `@google/genai` or receive API keys. No UI exists for entering API keys.
5. **Data Minimization & Pseudonymization:** Before any outbound model request, `aiProviderService.ts` strips direct PII fields (student full names when unnecessary, phone numbers, emails, national IDs, medical notes, and safeguarding records), passing only tenant-authorized aggregate metrics or pseudonymized learner tokens.
6. **Zero Prompt Retention Upstream:** New server calls use `ai.interactions.create({ model: 'gemini-4-hydrogen', ..., store: false })` so prompts are not persisted in provider-side session storage.
7. **Safeguarding & Welfare Isolation:** `v15SafeguardingCases` and confidential medical/disciplinary records are strictly excluded from general AI assistant context and parent/student responses.
8. **Audit Metadata Without Raw PII:** `ss_ai_audit_logs` records `role`, `sector`, `feature`, `provider`, `model`, `latency_ms`, `token_estimate`, `fallback_used`, `requires_human_review`, and a short redacted summary hash/label — never raw prompt dumps or sensitive learner details.
9. **Tenant, Sector & Parent-Child Isolation:** Every `/api/v27/*` route enforces `requireAuth`, `resolveTenantSchoolId`, `requireSector` where sector-specific, role checks (`requireRoles`), and `resolveAuthorizedStudentIdsForUser` for parents and students. PostgreSQL tables enforce `FORCE ROW LEVEL SECURITY` using `app.current_school_id`.
10. **Honest Provider & Storage Reporting:** If `GEMINI_API_KEY` is missing or the upstream call fails/times out, the server returns `providerStatus: 'UNAVAILABLE'`, `aiGenerated: false`, `fallbackUsed: true`, and clearly labeled deterministic server metrics — never fake AI responses. Unconfigured SMS/WhatsApp/Email automation jobs record `deliveryStatus: 'PROVIDER_NOT_CONFIGURED'` (never `SENT`).
11. **Parameterized SQL Only:** All PostgreSQL repository queries use bound `$1, $2, ...` placeholders.
