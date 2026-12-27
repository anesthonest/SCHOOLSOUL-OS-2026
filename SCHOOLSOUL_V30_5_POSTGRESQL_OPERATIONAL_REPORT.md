# SchoolSoul OS V30.5 — PostgreSQL Operational Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS V30.5  
**Managed PostgreSQL Gate Status:** **BLOCKED** (`DATABASE_URL` unset; isolated PGlite verification **PASS**)

---

## 1. Five-State Operational Classifier (`server/db/relational/postgresState.ts`)

Verified in `V305-01`:
- `DATABASE_NOT_CONFIGURED` — returned when `DATABASE_URL` is absent (live runtime currently reports this honestly).
- `DATABASE_UNAVAILABLE` — returned when pool initialization or ping fails (never silently falls back to JSON when `STORAGE_ENGINE=postgres` or in production with `DATABASE_URL`).
- `MIGRATIONS_PENDING` — detected on isolated PGlite initialized only to V27 (missing `2026.30.5`).
- `SCHEMA_MISMATCH` — detected when table or `FORCE ROW LEVEL SECURITY` counts fall below `86 / 81`.
- `DATABASE_READY` — verified on isolated PGlite after running `initializeV305RelationalSchema` (`86` tables / `81` FORCE RLS tables / `2026.30.5` recorded).

## 2. Query Timeout & Pool Safeguards

- `executeWithQueryTimeout` enforces bounded query execution (`500 ms`–`60,000 ms`, throwing `PG_QUERY_TIMEOUT`) — verified in `V305-01`.
- `server/db/postgresStore.ts` maintains pool limits (`max: 20`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 10000`), TLS for managed cloud hosts, and graceful `SIGTERM`/`SIGINT` pool shutdown.

## 3. Additive V30.5 Schema & Repositories

- Added `5` tenant- and sector-locked `FORCE ROW LEVEL SECURITY` tables (`81 → 86` total tables; `76 → 81` FORCE RLS tables):
  - `ss_v305_qr_invitations` (token hash unique, expiry, revocation, sector check)
  - `ss_v305_community_groups`
  - `ss_v305_community_messages` (unique `(school_id, client_message_id)` for idempotent offline sync)
  - `ss_v305_market_coupons` (unique `(school_id, code)`, `0 < discount_percent <= 90`)
  - `ss_v305_market_orders` (strictly separated from school fees)
- Added DB-level partial unique index `idx_v305_ptx_provider_ref` on `ss_provider_transactions(provider, external_ref)`.
- Verified tenant isolation, revocation, and idempotency in `V305-02`: `qrCross=null, msgDup=false, grpsB=0, ordA/B=0/1, txDup=false`.
- **Important Honesty Note:** Isolated PGlite tests confirm schema and SQL correctness only; they do **not** prove connectivity to a hosted managed PostgreSQL instance.
