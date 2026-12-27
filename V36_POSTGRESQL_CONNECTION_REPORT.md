# V36.0 POSTGRESQL CONNECTION REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Managed Staging PostgreSQL:** **`BLOCKED`** *(`DATABASE_URL`, `PGSSLMODE`, `STORAGE_ENGINE` are `UNSET`)*

---

## Local vs. Managed PostgreSQL Status

- **Local Isolated PGlite (embedded test engine):** Connected & verified across `V36.0`, `V35.0`, `V33.0`, `V31.0`, `V30.6 Expanded`, and `V30.6 Cutover`.
- **Managed Staging PostgreSQL:** **NOT CONNECTED** (`DATABASE_URL` unset). Fail-closed `HTTP 503 POSTGRES_REQUIRED_UNAVAILABLE` guard verified when `STORAGE_ENGINE=postgres` is requested without a database.

## External Action Required

Hosting/Infrastructure owner must provision a managed PostgreSQL 15+ staging database with TLS (`sslmode=require`), create a `NOSUPERUSER NOBYPASSRLS` application role (`schoolsoul_app_runtime`), and inject `DATABASE_URL` + `PGSSLMODE=require` via secrets manager.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
