# SchoolSoul OS V30.5 — Three-Sector UAT Report

**Product:** SchoolSoul OS  
**Release:** V30.5 — PostgreSQL Operational Migration & Controlled Pilot Gate Closure  
**Developer:** VINEXSAH TECHNOLOGIES  
**Audit Date:** 2026-12-25  
**UAT Verdict:** **AUTOMATED CHECKS PASSED — HUMAN INSTITUTIONAL UAT PENDING (NOT TESTED)**

---

## 1. Executive Summary

Automated verification across SchoolSoul OS's three education sectors (**PRIMARY**, **SECONDARY**, and **TERTIARY**) passed across both backend API/PostgreSQL tests and headless Chromium CDP UI checks (**88/88 total checks passed**). All sector locks on protected institutions remained intact.

However, **human end-to-end institutional UAT** (30 real-world role workflows executed by actual school administrators, bursars, teachers, lecturers, parents, and students across all three sectors) has **NOT been conducted** in this engineering session and is explicitly recorded as `NOT TESTED`.

---

## 2. Protected Institution Integrity

| Institution ID | `operatingSector` | `educationSector` | `sectorLocked` | Test Mutations Applied |
|---|---|---|---|---|
| `school-acceptance-1796468424301` | `SECONDARY` | `SECONDARY` | `true` | None (preserved byte-identical) |
| `demo-tenant-v20` | `SECONDARY` | `SECONDARY` | `true` | None (preserved byte-identical) |

---

## 3. Automated Three-Sector & Role Verification Matrix

| Area | Automated Evidence | Sector Scope | Status |
|---|---|---|---|
| Canonical sector resolution & lock enforcement | `verifyV30_2ControlledPilotGateSuite.ts` (9/9) + `qr.ts` conflict-aware `resolveInstitutionSectorRecord` | PRIMARY, SECONDARY, TERTIARY | **PASS** |
| Operational cross-sector workflows | `verifyV30_1FullSystemOperationalSuite.ts` (10/10) | PRIMARY, SECONDARY, TERTIARY | **PASS** |
| Unified Core Engine & Operations Strip integration | `verifyV30_3UnifiedSystemSuite.ts` (12/12) | All 3 sectors | **PASS** |
| PostgreSQL tenant & FORCE RLS isolation (`ss_v305_*`) | `verifyV30_5MigrationSuite.ts` (`V305-02`: `qrCross=null`, `grpsB=0`, `ordA/B=0/1`) | Multi-tenant / CanonicalEducationSector | **PASS** |
| Dual-mode `GET /api/staff` RBAC & PG mode | `verifyV30_5MigrationSuite.ts` (`V305-03`: `status=200`, `storage=POSTGRES_RELATIONAL`, `count=1`) | Multi-tenant | **PASS** |
| Original QR credential verification & draft rejection | `verifyV29OriginalRestorationSuite.ts` (8/8) | Actual issuing institution & sector | **PASS** |
| Digital Community creation, editing, pinning, offline auth | `verifyV29OriginalRestorationSuite.ts` (8/8) + `verifyV29UnifiedCompletionSuite.ts` (14/14) | Multi-tenant | **PASS** |
| School Market cache isolation & coupon helpers | `verifyV29MarketCacheIsolationSuite.ts` (6/6) + `verifyV30CouponAndReadinessSuite.ts` (4/4) | School-scoped | **PASS** |
| Headless Chromium browser QA | `verifyV30_1BrowserCDPQASuite.ts` (8/8) | Original dark-and-gold UI preserved | **PASS** |
| Live `GET /api/v305/*` & `/api/core/*` auth gating | `V305-06` (`unauth=401, stu=403, adm=200`) + port-3000 probes (`401`) | Admin-only operational endpoints | **PASS** |

---

## 4. Human Institutional UAT Status (30 Workflows)

| Sector | Target Workflows | Engineering Automated Check | Human Operator Sign-Off |
|---|---|---|---|
| **PRIMARY** (Pupil attendance, CBC/primary grading, parent notices, bursar fees, QR IDs) | 10 workflows | Covered by automated baseline suites | **NOT TESTED** |
| **SECONDARY** (Timetabling, streams/terms, assessments, boarding/conduct, Market, Community) | 10 workflows | Covered by automated baseline suites | **NOT TESTED** |
| **TERTIARY** (Departments/programs, units/lecturers, transcripts, QR credential issuance, portal) | 10 workflows | Covered by automated baseline suites | **NOT TESTED** |

> **Honesty Rule:** Automated tests prove code integrity and tenant isolation; they do **not** replace human sign-off from real institutional staff operating across PRIMARY, SECONDARY, and TERTIARY workflows.

---

## 5. Required Human UAT Exit Criteria

1. Provision dedicated UAT tenants for each sector (`PRIMARY`, `SECONDARY`, `TERTIARY`) on managed PostgreSQL.
2. Execute all 30 role-specific workflows with real operators (Admin, Teacher/Lecturer, Bursar, Parent, Student).
3. Record pass/fail defects, verify zero cross-sector UI bleed, and capture signed institutional acceptance before enabling a controlled pilot.

---

*SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.*
