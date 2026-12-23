# SchoolSoul OS — V24.0 Authentication & Security Report

**Release:** V24.0 (`2026.24.0`)  
**Scope:** Session lifecycle, credential hygiene, recovery flows, RBAC, SoD, and fail-closed startup guards  
**Verification Engine:** Local PGlite (PostgreSQL 19.0 WASM) — Remote managed PostgreSQL not yet tested

## 1. Security Controls Implemented & Verified

| Control | Test ID | Measured Evidence |
|---|---|---|
| Safe user API projections (no password hash leakage) | `V24-AUTH-01` | `login=200, users=200, hashLeak=false` |
| Server-side logout session revocation (`token_jti`) | `V24-AUTH-01` | `logout=200, afterLogout=401` |
| Single-use refresh token rotation & replay block | `V24-AUTH-02` | `loggedOutRefresh=403, rotate=200, replay=403` |
| Pending approval account blocked at login & middleware | `V24-AUTH-03` | `login=403, api=403` |
| Administrative suspend immediately revokes active sessions | `V24-AUTH-04` | `suspend=200, revokedCount=1, protectedApi=401` |
| Password change invalidates prior issued JWTs (`password_changed_at`) | `V24-AUTH-05` | `changePw=200, oldToken=401` |
| SHA-256 OTP & reset token hashing, replay block, no prod OTP leak | `V24-SEC-01` | `prodOmitsOtp=true, otpHashed=true, verify=200, reset=200, replay=403` |
| Non-owner blocked from granting `School Owner` role | `V24-SEC-02` | `status=403` |
| Separation of Duties self-approval block (API + PostgreSQL `CHECK`) | `V24-SOD-01` | `apiSelfApprove=403, otherReject=200, dbCheckBlocked=true` |
| Fail-closed `503` when `STORAGE_ENGINE=postgres` has no `DATABASE_URL` | `V24-FC-01` | `login=503, users=503` |

## 2. Live Server Unauthenticated Access Probes (`http://127.0.0.1:3000`)

- `GET /api/health` → `200`
- `GET /api/v22/storage/v24-status` → `401`
- `GET /api/v22/storage/v24-setup-summary` → `401`
- `GET /api/users` → `401`
- `GET /api/v22/storage/cutover-gate` → `401`

## 3. Data Hygiene & Non-Fabrication

- Zero plaintext passwords, refresh tokens, OTP codes, or reset tokens stored in PostgreSQL or logged in `ss_auth_security_events`.
- Reconciliation verified `plaintextOtpCount: 0` and `plaintextResetTokenCount: 0` across all `156` migrated recovery requests.
- `9` legacy users with empty `password_hash` remain `NULL` without fabricating passwords.
- Parameterized SQL queries are used exclusively across `v24Repositories.ts`, `v24Migrator.ts`, and `v24Reconciliation.ts`.

## 4. V23 Pre-Upgrade Compatibility Fix

During regression verification, `V23-RT-05` caught that a database initialized at schema `2026.23.0` lacked V24's `ss_tenant_memberships`, `ss_user_sessions`, and `ss_users.password_changed_at`, causing `requireAuth` to return `503`. `v24Repo.validateSessionState` now checks `ss_schema_migrations` for `2026.24.0`:
- On **V24.0 databases**, all session `jti`, `password_changed_at`, and membership checks remain strictly enforced and fail-closed (`503` on error).
- On **pre-V24 (V23.0) databases**, `ss_users.status` is still validated directly in PostgreSQL without failing on unapplied V24 tables.
