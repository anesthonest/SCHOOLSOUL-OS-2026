# SchoolSoul OS V27.0 — Operational Automation Report

- **Tables Added (`FORCE RLS`):** `ss_automation_rules`, `ss_automation_jobs` (with `UNIQUE (school_id, dedupe_key)`).
- **Endpoints:**
  - `GET/POST /api/v27/automation/rules`
  - `POST /api/v27/automation/trigger`
  - `GET /api/v27/automation/jobs`
  - `POST /api/v27/automation/jobs/:id/retry`
- **Safeguards:**
  - **Consent Gate:** External channels (`SMS`, `WHATSAPP`, `EMAIL`) without `consentVerified: true` transition to `SKIPPED_NO_CONSENT`.
  - **Honest Delivery State:** Configured external messaging providers are `0/9` in this environment. External jobs with verified consent record `delivery_status: 'PROVIDER_NOT_CONFIGURED'` and `provider_status: 'NOT_CONFIGURED'` (never `SENT`). Internal `IN_APP` jobs record `DELIVERED_IN_APP`.
  - **Idempotency Deduplication:** Repeated triggers sharing `(school_id, dedupe_key)` return the existing job with `duplicatePrevented: true`.
  - **Retry Cap:** `retry_count` increments per retry and halts with HTTP `409` at `max_retries` (default `3`).
- **Verification:** `V27-16 PASS` (`nc=SKIPPED_NO_CONSENT, wa=PROVIDER_NOT_CONFIGURED, dup=true, retry=1`).
