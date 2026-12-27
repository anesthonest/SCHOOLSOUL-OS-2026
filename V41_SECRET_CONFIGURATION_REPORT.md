# SchoolSoul OS V41.0 — Secret Configuration Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Status:** **`BLOCKED_UNCONFIGURED`** *(zero secret values revealed)*

| Slot | Runtime Status | Rotation Support |
| --- | --- | --- |
| `JWT_SECRET` | `UNSET` | `JWT_SECRET_PREVIOUS` + `JWT_REVOKE_BEFORE` |
| `QR_SIGNING_SECRET` | `UNSET` | `QR_SIGNING_SECRET_PREVIOUS` |
| `BACKUP_ENCRYPTION_KEY` | `UNSET` | `BACKUP_ENCRYPTION_KEY_PREVIOUS` |

- `V39.0` suite confirmed distinctness enforcement, weak/placeholder refusal, and zero secret exposure.
- Owner must generate three independent keys via `openssl rand -hex 48` and store them directly in the hosting secret manager.
