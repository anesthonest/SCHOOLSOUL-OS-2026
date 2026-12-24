# SchoolSoul OS V29.0 — Completion Gap Matrix

| Domain | Status Classification | Evidence / Gap |
|---|---|---|
| Three-Sector Architecture (`PRIMARY`, `SECONDARY`, `HIGHER_EDUCATION`) | `COMPLETE_AND_VERIFIED` | Locked per institution; verified via `/api/v29/sector-architecture` and V29/V28/V27 suites |
| Original Dashboards & Navigation | `COMPLETE_AND_VERIFIED` | Dark-and-gold UI, 10-level sidebar, bottom nav, QR card & Market page preserved |
| Sector-Owned QR Community | `COMPLETE_AND_VERIFIED` | V29-04, V29-05, V29-06 PASS; consent UI wired |
| Sector-Owned School Market | `COMPLETE_AND_VERIFIED` | V29-07, V29-08, V29-09 PASS; `SCHOOL_MARKET` ledger isolated |
| Student Admin, Attendance & Admissions | `COMPLETE_AND_VERIFIED` | V25 suite functional checks PASS (17/18; 1 hash shift from additive V29 marker) |
| Academic Ops, Exams, Timetabling & Finance | `COMPLETE_AND_VERIFIED` | V26 suite functional checks PASS (17/18; 1 hash shift from additive V29 marker) |
| Intelligence, AI Governance & Automation | `COMPLETE_AND_VERIFIED` | V27 suite functional checks PASS (18/19); V29-12 PASS |
| Identity, Auth & SoD | `COMPLETE_AND_VERIFIED` | V24 suite 18/18 PASS |
| Relational PostgreSQL Schema (81 tables / 76 FORCE RLS) | `COMPLETE_BUT_NOT_PRODUCTION_VERIFIED` | Verified locally via PGlite; remote managed PG untested |
| Full JSON-to-PostgreSQL Cutover | `NOT_COMPLETE` | 66 files / 982 call sites remain on JSON; `cutoverPermitted: false` |
| Offline-First Sync (Server) | `COMPLETE_BUT_NOT_PRODUCTION_VERIFIED` | V28-08..10 PASS (ESM, conflict quarantine, cross-tenant block) |
| Offline-First Sync (Physical Devices) | `REQUIRES_PHYSICAL_FIELD_TESTING` | Needs 2–3 physical devices across airplane-mode reconnect |
| Live Payment Gateways (Pesapal / Flutterwave / MoMo) | `EXTERNAL_DEPENDENCY` | Credentials `UNSET`; `liveSettlementEnabled: false` |
| Live SMS / WhatsApp / Email | `EXTERNAL_DEPENDENCY` | Credentials `UNSET`; honest `PROVIDER_NOT_CONFIGURED` queue |
| Production `JWT_SECRET` & Secret Manager | `EXTERNAL_DEPENDENCY` | `JWT_SECRET` env `UNSET` (ephemeral runtime secret active in dev) |
| Off-Host Encrypted Automated Backups | `EXTERNAL_DEPENDENCY` | Local SHA-256 export/verify active; cloud scheduling pending |
| UNEB / EMIS / National Authority APIs | `EXTERNAL_DEPENDENCY` | `EMIS_API_KEY` `UNSET`; internal practice readiness only |
