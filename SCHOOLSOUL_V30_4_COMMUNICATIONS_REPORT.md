# SchoolSoul OS V30.4 — Communications & Notifications Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Product:** SchoolSoul OS V30.4  
**Gate Status:** **BLOCKED** for external channels (In-App **Operational**; SMS, WhatsApp, Email return honest `UNCONFIGURED_PROVIDER`)

---

## 1. Honest Delivery Lifecycle State Machine (`V304-05` PASS)

Implemented `resolveCommunicationChannelState` in `server/services/v304OperationsHub.ts` and exposed `GET /api/v304/communications/states` (RBAC-gated; `401` unauthenticated on live port `3000`):

Supported states: `QUEUED` | `SENT` | `DELIVERED` | `FAILED` | `UNCONFIGURED_PROVIDER`.

| Channel | Configured | Default State | External Confirmation |
|---|---|---|---|
| **In-App** (`IN_APP`) | `true` | `DELIVERED` | Internal DB confirmation |
| **SMS** | `false` | `UNCONFIGURED_PROVIDER` | Requires provider callback |
| **WhatsApp** | `false` | `UNCONFIGURED_PROVIDER` | Requires webhook callback |
| **Email / SMTP** | `false` | `UNCONFIGURED_PROVIDER` | Requires SMTP/provider confirmation |

## 2. Consent, Privacy & RBAC Safeguards (`V303-09` PASS)

- External channel sends require `consentVerified: true` (otherwise **`400 CONSENT_REQUIRED`**).
- Students are blocked from broadcasting announcements (**`403`**).
- Never fabricates `DELIVERED` when credentials are missing (`fabricatedExternalDelivery: false`).
- Safeguarding/medical details are excluded from alerts and briefings.

## 3. Required External Credentials to Activate

- **SMS:** `AT_API_KEY` + `AT_USERNAME` (or `SMS_PROVIDER_API_KEY` + `SMS_SENDER_ID`).
- **WhatsApp:** `WHATSAPP_ACCESS_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID`.
- **Email:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` (or `SENDGRID_API_KEY`).
- **USSD:** `USSD_GATEWAY_SECRET` (menu API already available at `/api/v25/ussd/session`).
