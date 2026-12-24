# SchoolSoul OS V30.4 — QR Community & School Market Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS V30.4  
**Automated Gate Status:** **PASS** (Preserved original capabilities — zero simplification or replacement)

---

## 1. QR Community Verification (`RESTORE-01`, `RESTORE-05`, `RESTORE-07`, `RESTORE-08`, `V29-04..06`)

- **Dual QR System:** School Identity QR remains distinct from 15-minute revocable, sector-tagged Invitation QR tokens (`RESTORE-05`).
- **Sector Ownership:** All 3 sectors own independent QR Communities with distinct category allowlists (`V29-04`, `V29-05` — e.g., Alumni blocked on Primary).
- **RBAC & Security:** Unauthenticated requests return `401`; students blocked from group creation, pinning, and announcements (`403`); SVG uploads blocked (`400`); sync binds real authenticated `senderId`; spoofed `schoolId` cannot overwrite tenant (`RESTORE-07`).
- **Credential Verification:** Rejects unpublished cross-tenant drafts (`403`) and shows real issuing institution & sector (`RESTORE-08`).
- **QR Market Pickup:** Cross-tenant pickup verification blocked (`403`); PII minimized for non-staff (`V29-06`).

## 2. School Market Verification (`RESTORE-02..04`, `V29-07..09`, `V30-01..03`, `CACHE-01..06`, `CDP-05`, `CDP-07`)

- **Listings, Variants, Categories & Moderation:** All 3 sectors own isolated markets; Primary pupil listings await moderation before publishing; minor attribution anonymized (`RESTORE-02`, `V29-07`).
- **Coupons & Server-Side Checkout Recalculation:** RBAC (`403` students), duplicate prevention (`409`), 90% max discount cap, date-order checks, category scoping, expiry/usage limits, and server-side price recalculation ignoring spoofed client values (`V30-01..03`, `RESTORE-03`).
- **Reviews & Disputes:** Verified-buyer check accurately differentiates buyers vs non-buyers; non-buyers blocked from raising disputes (`403`, `RESTORE-04`).
- **Financial Separation:** Market orders remain strictly separated from School Fees and Platform Subscriptions (`V303-08`).
- **Scoped Offline Cache (`CACHE-01..06`):** `schoolsoul_mkt_v2:*` scoped by `schoolId`, `sector`, and `userId`; logout purges carts/wishlists/legacy keys; zero global legacy keys used.
- **Browser Verification:**
  - `CDP-05` (Staff): Navigates to School Market, sees and opens Coupons management tab (`exceptions=0`).
  - `CDP-07` (Student): Coupons tab hidden (`couponsTabHidden=true`), `scopedKeys=4`, `legacyKeys=0`, `exceptions=0`.

## 3. Known Remaining Item

- Full PostgreSQL repository extraction for QR Community and School Market order/coupon tables remains pending prior to live PostgreSQL cutover (see `SCHOOLSOUL_V30_4_POSTGRESQL_MIGRATION_REPORT.md`).
