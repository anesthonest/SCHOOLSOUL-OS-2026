# SchoolSoul OS V29.0 — Risk Register

| Risk ID | Description | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| `R-01` | Premature cutover to PostgreSQL before remaining 982 JSON call sites migrate | Low | Critical | Hard-gated by `cutoverPermitted: false` and fail-closed `503` guard |
| `R-02` | Ephemeral dev JWT secret across multi-instance production restarts | High (if unset) | High | Explicit warning in `environmentValidator.ts` and `PG-03` gate requiring `JWT_SECRET` env var |
| `R-03` | Live payment claims without real gateway settlement | Eliminated | High | `liveSettlementEnabled: false`, fail-closed webhooks (`503`/`401`), fake fallbacks removed |
| `R-04` | Multi-device offline sync edge cases in poor-connectivity schools | Medium | Medium | Server conflict quarantine verified; physical field testing required (`PG-06`) |
| `R-05` | Single-host backup loss | Medium | High | Local SHA-256 export/verify active; off-host KMS-encrypted backups required (`PG-07`) |
| `R-06` | Regression to protected institutional records during updates | Very Low | Critical | Automated SHA-256 and tenant-lock verification before/after every release (`school-acceptance-1796468424301`, `demo-tenant-v20`) |
