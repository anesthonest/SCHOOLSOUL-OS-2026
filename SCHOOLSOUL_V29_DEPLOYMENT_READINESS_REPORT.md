# SchoolSoul OS V29.0 — Deployment Readiness Report

**Decision:** **CONTROLLED STAGING / PILOT RC ONLY — NOT FULL PRODUCTION CUTOVER**

## Runtime Status (Verified Live on Port 3000)
| Probe | HTTP Status | Response Summary |
|---|---|---|
| `GET /api/health` | `200` | `version: "29.0.0-RC1"`, `schemaVersion: "2026.29.0"`, `cutoverPermitted: false` |
| `GET /api/ready` | `200` | `status: "READY"` |
| `GET /api/v29/manifest` | `401` | Authentication required |
| `GET /api/v29/readiness` | `401` | Authentication required |
| `GET /api/v29/sector-architecture` | `401` | Authentication required |
| `GET /api/v29/postgres-migration-matrix` | `401` | Authentication required |
| `POST /api/v29/backup/isolated-verify` | `401` | Authentication required |
| `GET /api/v28/manifest` | `401` | Authentication required |
| `GET /api/market/listings` | `401` | Authentication required |
| `GET /api/market/wishlist` | `401` | Authentication required |
| `GET /api/market/reviews/test-id` | `401` | Authentication required |
| `GET /api/market/banners` | `401` | Authentication required |
| `POST /api/market/orders/pesapal-ipn` | `503` | Fail-closed (`Payment webhook secret is not configured.`) |
| `POST /api/qr/rotate-school-qr` | `401` | Authentication required |
| `POST /api/health/self-heal` | `401` | Authentication required |

## Environments
- **Dev URL:** `https://ais-dev-ioqtaww2wrsgv5y3hif4v5-945644866497.europe-west2.run.app`
- **Shared URL:** `https://ais-pre-ioqtaww2wrsgv5y3hif4v5-945644866497.europe-west2.run.app`
- **Env Presence:** `NODE_ENV=SET`, `PORT=SET`, `APP_URL=SET`, `GEMINI_API_KEY=SET`; `DATABASE_URL=UNSET`, `STORAGE_ENGINE=UNSET`, `JWT_SECRET=UNSET`, all 9 external payment/SMS/WhatsApp/Email/EMIS keys `UNSET`.
