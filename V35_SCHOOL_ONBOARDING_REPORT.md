# V35.0 SCHOOL ONBOARDING REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**New Pilot Lifecycle APIs:** `GET /api/v350/pilot-tenants`, `POST /api/v350/pilot-tenants/:schoolId/lifecycle`  
**Onboarding Guard:** `POST /api/v340/pilot-tenant/validate`

---

## Verified Onboarding & Lifecycle Safeguards (`V35-06`, `V34-04`)

- **Supported Safe Transitions:** `SUSPEND` → `RESUME` → `EXPORT_READY` → `CLOSE` (persisted to `ss_v306_governance_records` when PostgreSQL is active; never deletes institutional data).
- **Protected & Reserved ID Refusal:** `school-acceptance-1796468424301`, `demo-tenant-v20`, `demo-*`, `school-acceptance-*`, and `school-market-tenant-*` are **rejected with `HTTP 400`**.
- **Pricing Model Preserved:** `30_DAY_FREE_TRIAL_STUDENT_COUNT` model retained untouched (no Pro/Premium tiers added).
- **Full 15-Step Onboarding Sequence Ready:** Registration → verification → sector selection & permanent lock → admin setup → branding → staff → learner import → QR invitations → roles → school config → trial activation → subscription readiness → backup check → acceptance handover → ongoing support.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
