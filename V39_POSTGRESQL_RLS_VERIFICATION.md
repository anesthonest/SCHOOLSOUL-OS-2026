# SchoolSoul OS V39.0 — PostgreSQL RLS Verification

**Developer:** VINEXSAH TECHNOLOGIES  
**External Staging Status:** **`BLOCKED_UNCONFIGURED`**

## Verification Matrix
| Check | Local Isolated PGlite | Managed Staging PG 16 |
| --- | --- | --- |
| Non-superuser role (`schoolsoul_app_runtime`) | PASS (`rolsuper=false, rolbypassrls=false`) | `BLOCKED_UNCONFIGURED` |
| Missing tenant context fail-closed | PASS (`0` rows / insert blocked) | `BLOCKED_UNCONFIGURED` |
| Cross-tenant SELECT/UPDATE/DELETE/INSERT blocked | PASS (`0` leaks) | `BLOCKED_UNCONFIGURED` |
| `FORCE ROW LEVEL SECURITY` table coverage | PASS (`92/92` tenant tables) | `BLOCKED_UNCONFIGURED` |
| Transaction rollback on failure | PASS (`0` partial rows) | `BLOCKED_UNCONFIGURED` |

## Operator Command Once Staging PG Is Connected
```bash
npx tsx scripts/verifyStagingEnv.ts
```
Confirms live `pg_roles` (`rolsuper=false`, `rolbypassrls=false`), `relforcerowsecurity` count, `ss_schema_migrations`, and SSL enabled.
- **Note:** Local PGlite results are strictly separated and never reported as managed PostgreSQL staging proof.
