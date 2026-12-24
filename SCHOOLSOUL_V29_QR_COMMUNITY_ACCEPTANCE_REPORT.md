# SchoolSoul OS V29.0 — QR Community Acceptance Report

**Status:** `COMPLETE_AND_VERIFIED`  
**Files:** `server/routes/qr.ts`, `src/services/qrApi.ts`, `src/components/dashboard/SchoolQRInviteCard.tsx`, `src/components/common/UniversalQRScannerModal.tsx`

## Sector-Owned Community Profiles
- **PRIMARY (`Primary & Nursery QR Community`):** Member categories `Student`, `Parent`, `Teacher`, `Staff`, `Community Member`; `guardianOversightRequiredForMinors: true`.
- **SECONDARY (`Secondary QR Community`):** Member categories `Student`, `Parent`, `Teacher`, `Staff`, `Community Member`.
- **HIGHER_EDUCATION (`Higher Education & TVET QR Community`):** Member categories `Student`, `Applicant`, `Lecturer`, `Staff`, `Alumni`, `Community Member`.

## Security & Privacy Controls Verified
- `POST /api/qr/rotate-school-qr`: Unauthenticated → `401`; non-admin Student → `403` (`V29-05`).
- `POST /api/qr/submit-join-request`:
  - Blocked super/root role self-elevation → `403` (`V29-05`).
  - Disallowed cross-sector role (e.g. `Alumni` on `PRIMARY`) → `403` (`V29-05`).
  - Explicit consent required (`req.body.consentAccepted === true`; fixed from `!== false` default) → `400` when omitted or false (`V29-05`), backed by required checkbox in `UniversalQRScannerModal.tsx`.
  - Valid request → `201` (`PENDING_APPROVAL`).
  - Duplicate pending request → `409 DUPLICATE_JOIN_REQUEST` (`V29-05`).
- `POST /api/qr/verify`:
  - Cross-tenant `MARKET_PICKUP` → `403` (`V29-06`).
  - Non-staff pickup scan omits `buyerPhone` and `deliveryPin` (`V29-06`).
  - Authenticated staff scan retains operational verification fields (`V29-06`).
- Signing secret uses `process.env.QR_SIGNING_SECRET` with runtime `crypto.randomBytes(32)` fallback (`0` hardcoded secrets).
