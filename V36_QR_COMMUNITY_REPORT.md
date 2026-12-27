# SchoolSoul OS V36.0 — QR Community Verification Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V36.0 (Baseline: V35.0)  
**Honest Release Classification:** `INTERNAL TESTING READY`

---

## 1. Current Verification Status

| Environment | Status | Evidence |
| --- | --- | --- |
| Local Development (`port 3000`) | Verified (Automated) | Browser CDP QA (`V30.1`) `8/8 PASSED`, including Community view check (`CDP-04..07`) with `0` console errors and `0` exceptions |
| Staging (Signed QR + Managed PG) | **BLOCKED** | `QR_SIGNING_SECRET`, `JWT_SECRET`, and `DATABASE_URL` are `UNSET` |
| Production / Physical-Device Scanning | **NOT TESTED** | No live school QR cards printed or scanned with physical cameras in the field |

---

## 2. Security & Signing Configuration

- `QR_SIGNING_SECRET` is currently **`UNSET`** in this environment.
- Secret-free staging template `/deploy/staging.env.example` documents `QR_SIGNING_SECRET` as mandatory before staging or pilot activation.
- Route protection remains intact across `71` PG-aware routes (`0` JSON-only operational routes).
- Legacy quarantine manifest protects `703` rows missing `schoolId` (`users=2`, `staffProfiles=2`, `auditLogs=663`, `notifications=36`) from being auto-assigned into Community tenants.

---

## 3. Data Integrity & Identity Isolation

- Protected tenants (`school-acceptance-1796468424301`, `demo-tenant-v20`) remain intact and `SECONDARY`-locked.
- Cross-tenant isolation verified via `schoolsoul_app_runtime` (`NOSUPERUSER NOBYPASSRLS`) in isolated PGlite: `crossRead=0`, `crossUpd=0`, `crossDel=0`, `crossIns=blocked`.
- Live database SHA-256 unchanged: `0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64`.

---

## 4. What Remains Blocked / Not Tested

1. Provision `QR_SIGNING_SECRET` in staging/production secret manager (never commit secret values).
2. Test signed QR token issuance, expiry, tamper rejection, and cross-tenant scan rejection on managed staging PostgreSQL.
3. Conduct physical-device camera scanning tests (Android/iOS browsers, low light, offline queue replay) with pilot school staff and parents.
4. Record named human UAT outcomes in the 46-item acceptance tracker.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
