# SchoolSoul OS — V32.0 School Market Acceptance Report

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Automated Verification:** **WORKING (`V32-06`, `W-D-01`, `CDP-05`, `CDP-07`)** | **Live Pesapal Settlement:** **BLOCKED** | **Human UAT (`MKT-UAT-01`..`08`):** **NOT TESTED**

- Unauthenticated `/api/market/listings` returns `401`; public `/api/market/help-rules` returns `200`.
- Student coupon creation (`POST /api/market/discounts`) rejected with `403`, and Coupons management tab is hidden in the student UI (`CDP-07`).
- Staff sees Coupons management tab (`CDP-05`), and offline cache uses school-ID-scoped `v2` keys only (`0` legacy keys).
- Financial ledgers strictly separated: `paymentRecords=386` (School Fees), `marketOrders=0` (School Market), `platformSubscriptions=0`.
- Eight human acceptance items (`MKT-UAT-01`..`08`) are registered in `GET /api/v320/acceptance/checklists` as `NOT_TESTED`.
