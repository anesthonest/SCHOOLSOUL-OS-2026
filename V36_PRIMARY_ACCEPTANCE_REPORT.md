# SchoolSoul OS V36.0 — Primary & Nursery Sector Acceptance Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V36.0 (Baseline: V35.0)  
**Honest Release Classification:** `INTERNAL TESTING READY`  
**Sector Scope:** Primary & Nursery (independent sector system under Mother System)

---

## 1. Environment Separation

| Environment | Status | Notes |
| --- | --- | --- |
| Local Development (`port 3000`) | Verified (Automated) | Regression suites, build, lint, and headless CDP checks passed |
| Staging (Managed PG + HTTPS) | **BLOCKED** | `DATABASE_URL`, `PGSSLMODE`, `STORAGE_ENGINE`, and production secrets are `UNSET` |
| Production / Live Pilot School | **NOT STARTED** | No authorized pilot Primary/Nursery school has signed off |

---

## 2. Automated Verification Evidence

- **V31.0 Sector Workflows Suite (`tests/verifyV31_0*.ts`):** `7/7 PASSED` (includes `30/30` cross-sector workflow checks across Primary & Nursery, Secondary, and Higher Education / TVET).
- **V30.6 Expanded Suite:** `9/9 PASSED`.
- **V30.6 Cutover Suite:** `8/8 PASSED` (`98/92` RLS schema coverage, `71` PG-aware routes, `0` JSON-only operational routes, `1` static reference file).
- **V33.0 Identity & Migration Suite:** `7/7 PASSED` (`6,634` mapped rows, `327` FKs remapped, `250,895,000` UGX exact, rollback `0` rows, repeat-import `0` duplicates).
- **Non-Superuser RLS Check (`V36-01`, `LOCAL_ISOLATED_PGLITE`):** `schoolsoul_app_runtime` (`rolsuper=false`, `rolbypassrls=false`) enforced strict isolation with zero cross-tenant reads, updates, deletes, or inserts.
- **Browser CDP QA (`V30.1`):** `8/8 PASSED` on desktop (`1280×800`) and mobile (`390×844`) viewports with `0` runtime exceptions and `0` console errors.

---

## 3. Protected Institution Boundary

The following protected institutions remain **`SECONDARY`-locked** and are strictly excluded from Primary & Nursery pilot testing:
- `school-acceptance-1796468424301` (`SECONDARY`, `sectorLocked: true`)
- `demo-tenant-v20` (`SECONDARY`, `sectorLocked: true`)

Live database checksum remains byte-identical:
`0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`

---

## 4. Human Acceptance Status

Automated checks are complete, but **human acceptance testing has NOT been executed** for Primary & Nursery. All corresponding items in the 46-item acceptance checklist remain in `NOT_TESTED` status:

| Status | Count (Global 46-Item Checklist) |
| --- | --- |
| `NOT_TESTED` | 46 |
| `IN_PROGRESS` | 0 |
| `BLOCKED` | 0 |
| `PASSED` | 0 |
| `FAILED` | 0 |
| `SIGNED_OFF` | 0 |

No tester names, signatures, dates, or live school observations are recorded. Automated sign-off (`isAutomated: true`) and anonymous `PASSED` submissions are rejected with `HTTP 400` by `POST /api/v360/acceptance-execution/record`.

---

## 5. Required Actions Before Primary & Nursery Pilot Sign-Off

1. Provision managed staging PostgreSQL, inject required runtime secrets, and re-run `schoolsoul_app_runtime` RLS verification on staging.
2. Onboard an authorized Primary/Nursery pilot school (never a protected tenant) using the 18-step onboarding workflow (`GET /api/v360/pilot-onboarding/steps`).
3. Execute physical-device human UAT with real teachers, bursars, parents, and headteacher covering attendance, early-childhood observations, report cards, fee collection, and offline fallback.
4. Record named human evidence via `POST /api/v360/acceptance-execution/record`.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
