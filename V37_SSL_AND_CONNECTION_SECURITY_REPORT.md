# SchoolSoul OS V37.0 — SSL & Connection Security Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V37.0 (Baseline: V36.0)  
**Honest Release Classification:** `INTERNAL TESTING READY`

---

## 1. Improvements Implemented in V37.0

Upgraded `server/db/postgresStore.ts` (`resolvePgSslConfig`, `getPostgresPoolDiagnostics`) so connection security no longer blindly sets `rejectUnauthorized: false`:

- Honors explicit `PGSSLMODE` values: `disable`, `prefer`, `require`, `verify-ca`, `verify-full` (and parses URL `?sslmode=` when env var is omitted).
- Supports optional `PGSSLROOTCERT` (either PEM string or certificate file path loaded cleanly via ES `import fs from 'fs'`).
- Enforces `rejectUnauthorized: true` whenever `verify-ca`, `verify-full`, or a CA root certificate is configured.
- Keeps pool limits bounded (`max: 20`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 10000`).
- Redacts credentials and full hostnames in `GET /api/v370/postgres/diagnostics` (unauthenticated probe returns `401`).

---

## 2. Automated Verification (`V37-01`)

- `disable` -> `sslEnabled=false`
- `verify-full` -> `sslEnabled=true`, `rejectUnauthorized=true`
- `require` -> `sslEnabled=true`
- Diagnostics JSON verified to contain **zero** username/password fragments from synthetic `DATABASE_URL`.

---

## 3. Staging Status

Real TLS/SSL handshake, certificate chain verification, and pool contention under network latency remain **`BLOCKED`** until a managed staging PostgreSQL `DATABASE_URL` and `PGSSLMODE` are supplied.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
