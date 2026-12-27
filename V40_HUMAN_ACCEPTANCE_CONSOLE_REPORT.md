# SchoolSoul OS V40.0 — Human Acceptance Console Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Status:** **`0/46` SIGNED OFF — `46 NOT_TESTED`**

## Exact Checklist Breakdown (`V350_CHECKLIST_META`)
| Sector / Domain | Total | Physical Device Flagged | Status |
| --- | ---: | ---: | --- |
| Primary & Nursery (`PRI-UAT-01..10`) | 10 | 8 | `NOT_TESTED` |
| Secondary O-Level & A-Level (`SEC-UAT-01..10`) | 10 | 4 | `NOT_TESTED` |
| Higher Education & TVET (`HE-UAT-01..10`) | 10 | 2 | `NOT_TESTED` |
| QR Community (`QR-UAT-01..08`) | 8 | 4 | `NOT_TESTED` |
| School Market (`MKT-UAT-01..08`) | 8 | 5 | `NOT_TESTED` |
| **Total** | **46** | **23** *(exact metadata count)* | **`NOT_TESTED`** |

*Note: Prior release summaries rounded physical-device items to 24; exact `V350_CHECKLIST_META` audit shows **23** flagged `requiresPhysicalDevice: true`.*

## Guardrails Verified (`V40.0` Test 2)
- Automated sign-off rejected (`HTTP 400`).
- Anonymous `PASS` rejected (`HTTP 400`).
- Browser emulation claiming physical device rejected (`HTTP 400`).
- Physical-device items require explicit `isPhysicalDevice: true`.
- Transitioning `FAIL` -> `PASS` requires a documented `retestOutcome` (`HTTP 400`).
