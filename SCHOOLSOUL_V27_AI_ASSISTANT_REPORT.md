# SchoolSoul OS V27.0 — AI Assistant & Governance Report

- **Provider Abstraction:** `server/services/aiProviderService.ts`
  - Uses `@google/genai` `GoogleGenAI` (`model: 'gemini-4-hydrogen'`) via `ai.interactions.create(..., { store: false })` with `User-Agent: aistudio-build`.
  - Server-side `GEMINI_API_KEY` only; never exposed to browser; no UI for API keys.
  - Per-user sliding-window rate guard (20 requests / 60s) and timeout protection.
  - Honest fallback: when key missing or upstream unavailable, returns `aiGenerated: false`, `fallbackUsed: true`, `providerStatus` (`UNAVAILABLE_NO_API_KEY` / `PROVIDER_ERROR` / `RATE_LIMITED`) and clearly labeled deterministic server metrics.
- **Legacy Bug Fixed:** `server/routes/aiIntelligence.ts` line 29 updated from `db.schoolProfile?.educationSector || 'SECONDARY'` to `resolveAuthoritativeSector(db, schoolId)`.
- **New V27 Assistant Endpoints:**
  - `GET /api/v27/ai/provider-health`
  - `POST /api/v27/assistant/query` (role-aware, tenant/sector/parent-child scoped, safeguarding excluded)
  - `POST /api/v27/assistant/propose-action` (blocks prohibited high-stakes decisions with `403 AI_AUTONOMOUS_DECISION_BLOCKED`)
  - `POST /api/v27/assistant/confirm-action/:id` (`DRAFT` -> `CONFIRMED` / `REJECTED` human confirmation)
  - `GET /api/v27/assistant/audit` (leadership-only metadata audit, zero raw PII)
- **UI:** `V27AssistantGovernancePanel` mounted in `src/pages/AiAssistantPage.tsx`.
- **Verification:** `V27-10`, `V27-11`, `V27-12`, `V27-13`, `V27-14` all **PASS**.
