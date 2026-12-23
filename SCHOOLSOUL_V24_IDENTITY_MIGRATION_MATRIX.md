# SchoolSoul OS — V24.0 Identity Migration Matrix

**Release:** V24.0 (`2026.24.0`)  
**Repository Layer:** `server/db/relational/v24Repositories.ts`, `v24Migrator.ts`, `v24Reconciliation.ts`  
**Schema:** 55 PostgreSQL tables (`5` global + `50` tenant-scoped FORCE RLS)

## 1. New V24 Tables (9 Added; Zero Duplication of `ss_roles` or `ss_system_config`)

| Table | Scope | Purpose |
|---|---|---|
| `ss_onboarding_registrations` | Global | Pre-tenant institution onboarding registration & idempotency key tracking |
| `ss_tenant_memberships` | Tenant (`FORCE RLS`) | Authoritative per-tenant user role, secondary roles, and membership status |
| `ss_user_sessions` | Tenant (`FORCE RLS`) | Active/revoked sessions (`token_jti`, SHA-256 refresh token digest, expiry) |
| `ss_auth_security_events` | Tenant (`FORCE RLS`) | Append-only auth security events (never logs plaintext secrets) |
| `ss_account_requests` | Tenant (`FORCE RLS`) | User account approval requests with PostgreSQL SoD `CHECK` constraint |
| `ss_account_recovery_requests` | Tenant (`FORCE RLS`) | Password recovery workflows storing SHA-256 OTP and reset token digests |
| `ss_institution_verifications` | Tenant (`FORCE RLS`) | Verification evidence & status gating atomic onboarding provisioning |
| `ss_headteacher_history` | Tenant (`FORCE RLS`) | Historical Headteacher assignment records per tenant |
| `ss_academic_calendar_events` | Tenant (`FORCE RLS`) | Tenant-scoped institutional calendar events |

## 2. Migrated / PostgreSQL-Wired Modules (V24 Batch A)

| Module | Mount / Hook | Repository | Endpoints Wired |
|---|---|---|---|
| `server/middleware/authMiddleware.ts` | `requireAuth` | `v24Repo` | Session `jti` revocation, `password_changed_at` invalidation, membership & status enforcement (V23 pre-upgrade compatible) |
| `server/routes/auth.ts` | `/api/auth` | `v24Repo` | `POST /login`, `POST /logout`, `POST /refresh-token`, `POST /change-password`, `POST /reset-password`, `POST /register-request`, `GET /check-status/:identifier`, `POST /recovery/request`, `POST /recovery/verify-otp`, `POST /recovery/complete-reset`, `GET /recovery/requests` |
| `server/routes/users.ts` | `/api/users` | `v24Repo` | `GET /`, `POST /`, `PUT /:id`, `PUT /:id/status`, `GET /approval-requests`, `POST /approval-requests/:id/approve`, `POST /approval-requests/:id/reject`, `POST /approval-requests/:id/suspend`, `POST /approval-requests/:id/revoke` |
| `server/routes/school.ts` | `/api/school` | `v24Repo` | `GET /profile`, `PUT /profile`, `GET /check-duplicates`, `GET /memberships`, `GET /headteacher-history` |
| `server/routes/onboardingV17.ts` | `/api/onboarding` | `v24Repo` | `POST /register`, `POST /verify`, `POST /provision`, `GET /status/:reference` |
| `server/routes/sectorRules.ts` | `/api/sector` | `v24Repo` + `systemRepo` | `GET /config`, `PUT /config` |
| `server/routes/storageV22.ts` (extended) | `/api/v22/storage` | `operationalAdapter` | Added `GET /v24-status`, `GET /v24-setup-summary` |

## 3. Dual-Mode JSON Fallback Footprint (Static Scan)

Because live production remains on `JSON_OPERATIONAL_STORAGE` (`DATABASE_URL` unset, `cutoverPermitted: false`), each migrated route preserves its guarded JSON fallback branch behind `resolveOperationalPgExecutor()`. Static scan across `server/` (excluding `tests/`) + `server.ts`:

- Files containing `readServerDB()` or `writeServerDB()`: **`61`**
- `readServerDB()` call sites: **`519`**
- `writeServerDB()` call sites: **`354`**
- Total call sites: **`873`**

Removing fallback branches occurs only after remote managed PostgreSQL verification passes and live cutover is formally authorized.
