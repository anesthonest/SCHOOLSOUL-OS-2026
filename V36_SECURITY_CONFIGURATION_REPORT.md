# V36.0 SECURITY CONFIGURATION REPORT

**Developer:** VINEXSAH TECHNOLOGIES  
**Status:** **`BLOCKED`** *(Production secrets unset)*

---

## Configuration Checklist (SET / UNSET Only — Never Reveal Values)

| Variable | Policy | Current Status |
|----------|--------|----------------|
| `JWT_SECRET` | Unique, `>=32` random chars | **UNSET** |
| `QR_SIGNING_SECRET` | Unique, `>=32` random chars (distinct from JWT) | **UNSET** |
| `BACKUP_ENCRYPTION_KEY` | Unique, `>=32` random chars (distinct from JWT & QR) | **UNSET** |
| `DATABASE_URL` | TLS PostgreSQL connection string (`nosuperuser`) | **UNSET** |
| `PGSSLMODE` | `require` or `verify-full` | **UNSET** |

- **Startup Refusal Verified (`V34-02`, `V35-02`):** `NODE_ENV=production` refuses boot when any mandatory secret is missing, weak, default, or reused across security domains.
- **No Chat Secret Sharing:** Inject secrets exclusively via your hosting secrets manager; never paste secret values into code or chat.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
