# SchoolSoul OS V39.0 — Administrator Guide: Legacy 703-Row Quarantine Review

**Developer:** VINEXSAH TECHNOLOGIES  
**Release:** V39.0  
**Console Location:** Admin Navigation -> **Legacy Quarantine Reconciliation** (`v37-quarantine-reconciliation`)

---

## 1. Exact Baseline Classifications (0 Auto-Assigned, 0 Hard-Deleted)

| Classification | Count | Required Disposition Path |
| --- | ---: | --- |
| Verified global ownership | 386 | System/global audit events (`ResilienceEngine`, anonymous guide access). Two-person approval allowed before reversible archive/global tagging. |
| Verified historical records | 132 | Historical `CONFLICT_RESOLVED`, `SYNC_CONFLICT_QUARANTINED`, `SETTINGS_UPDATE`, `PAYMENT_RECORD` entries. Retain read-only with evidence note. |
| Confirmed duplicates | 27 | Repeated notification test copies (`9` groups x `3` copies). Review individually against `duplicateOfKey`, then two-person approve before reversible archival. |
| Proposed protected-tenant ownership | 16 | References protected institution `school-acceptance-1796468424301`. **STRICTLY BLOCKED** from UI approval or migration (`HTTP 403`). |
| Unresolved ownership | 142 | Missing schoolId/FK or references unregistered historical tenant `school-acceptance-1793302748865`. **MUST REMAIN QUARANTINED** (`HTTP 400` on approval). |
| **Total** | **703** | **All 703 remain quarantined until authorized human admins complete review.** |

---

## 2. Two-Person Approval Workflow (Mandatory)

1. **Reviewer 1** inspects the sanitized record (PII masked, password hashes redacted), confirms explicit foreign-key evidence, enters Reviewer Name + Evidence Note (>=10 chars), and submits **Initial Decision** (`APPROVED`, `REJECTED`, or `KEEP_QUARANTINED`).
2. **Reviewer 2** (must be a **different** administrator — self-approval is rejected with `HTTP 403`) independently verifies the evidence note and submits **2nd Approve**.
3. **Reversible Archival** (`Archive (Rev.)`) is unlocked only after both independent approvals exist (`HTTP 409` otherwise). It marks the disposition `ARCHIVED_REVERSIBLE` with `hardDeleted: false` and appends an immutable entry to the archive journal.
4. **Rollback** (`Rollback`) restores any archived record strictly back to `QUARANTINED` without losing source data or audit history.

---

## 3. Prohibited Actions

- Never guess tenant ownership from names, timestamps, or message text.
- Never approve your own initial decision using a second alias.
- Never attempt to migrate or archive the `16` proposed protected-tenant records through the UI.
- Never hard-delete any record from `users`, `staffProfiles`, `auditLogs`, or `notifications`.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
