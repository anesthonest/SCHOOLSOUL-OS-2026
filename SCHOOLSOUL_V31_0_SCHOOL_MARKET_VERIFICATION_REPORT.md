# SchoolSoul OS — V31.0 Original School Market Restoration and Verification Report

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Overall Status:** **WORKING (Catalogue, Cart, Orders, Moderation, Coupons, Canteen, Disputes, Scoped Cache)** | **Live Pesapal Settlement:** **BLOCKED** (gateway keys unset).

## 1. Audited Original Functionality (`server/routes/market.ts`, PG-aware)
- **Catalogue & Media:** `GET/POST/PUT/DELETE /listings`, media upload/replace/delete (image & video), publish, moderate, categories, banners.
- **Buyer Flows:** Wishlist toggle, server-side cart validation (`POST /cart/validate`), checkout (`POST /orders/checkout`), order tracking, delivery assignment & confirmation, cancel/refund, verified-buyer reviews, disputes & resolution.
- **Seller & Canteen Flows:** Seller balance, payout requests, canteen stock management (`/canteen/items`, `/stock`), coupons/discounts CRUD (`/discounts` — staff-only; students denied `403` and hidden in UI).
- **Financial Separation:** School Fees (`paymentRecords`), School Market (`marketOrders`), and Platform Subscriptions remain strictly separated across APIs and the Unified Operations Overview strip.
- **Offline Cache Isolation:** School-ID-scoped `v2` keys only (`0` legacy keys verified in `CDP-01`, `CDP-04`, `CDP-07`).

## 2. Live Verification
- `W-D-01` (unauth `401`, help-rules `200`, student coupon creation `403`): **PASS**
- `CDP-05` (Staff sees Coupons management tab) & `CDP-07` (Student Coupons tab hidden, scoped `v2` keys): **PASS**
- Live Pesapal payment & IPN settlement test: **BLOCKED** (`PESAPAL_CONSUMER_KEY` / `PESAPAL_CONSUMER_SECRET` UNSET)
