# SchoolSoul OS V40.0 — Secret & Environment Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Status:** **`NOT_CONFIGURED`** *(zero secret values exposed anywhere)*

## Status-Only Slot Audit
| Secret | Configured | Rotation Fallback |
| --- | --- | --- |
| `JWT_SECRET` | `UNSET` | `JWT_SECRET_PREVIOUS` supported |
| `QR_SIGNING_SECRET` | `UNSET` | `QR_SIGNING_SECRET_PREVIOUS` supported |
| `BACKUP_ENCRYPTION_KEY` | `UNSET` | `BACKUP_ENCRYPTION_KEY_PREVIOUS` supported |

- Verified locally (`V34-02`, `V35-02`, `V39.0`): production boot refuses missing, weak, placeholder, or reused secrets across domains; status API exposes zero values.
- **Owner action:** Generate three distinct keys via `openssl rand -hex 48` inside the hosting secret manager (never paste into chat). See `deploy/V39_STAGING_ACTIVATION_AND_KEY_ROTATION_GUIDE.md`.
