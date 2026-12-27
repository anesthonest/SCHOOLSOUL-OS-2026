# SchoolSoul OS V40.0 — Security & RBAC Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V40.0

## Verified Safeguards
- **Live port-3000 probes:** `GET /api/health -> 200`; all 10 probed `/api/v370/*` & `/api/v400/*` GET/POST routes -> **`HTTP 401`** unauthenticated.
- **RBAC (`V30.6`–`V40.0`):** `401` unauth, `403` student/unauthorized, `200` authorized admin enforced.
- **Client navigation guard:** `v40-staging-pilot-readiness` restricted to `Super Administrator`, `ICT Administrator`, `Administrator`, `Headteacher`, `School Owner`.
- **Zero-secret & zero-PII posture:** Readiness dashboard, secret status API, backup inventory, and reports expose no secret values or sensitive learner data.
- **Protected-tenant & emulation guards:** Protected/demo tenants locked (`HTTP 403`); browser emulation refused as physical-device testing (`HTTP 400`).
