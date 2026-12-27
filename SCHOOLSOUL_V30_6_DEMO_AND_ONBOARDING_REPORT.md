# SchoolSoul OS — V30.6 Demo and Onboarding Report

**SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.**  
**Status Summary:** **WORKING** (3 independent isolated synthetic sector demos, 10 guided workflows, collapsible UI panels inside `UnifiedOperationsStrip.tsx`, zero impact on locked registered institutions).

## 1. Three Independent Isolated Sector Demos (`/api/demo/sectors`)
| Sector | Demo Tenant ID | Institution Name | Data Isolation |
|---|---|---|---|
| `PRIMARY` | `demo-primary-v306` | BrightSteps Nursery & Primary School (Synthetic Demo) | Isolated synthetic snapshot + scoped JWT (`isDemo: true`, `sectorLocked: true`) |
| `SECONDARY` | `demo-tenant-v20` | SchoolSoul V20 Demo Secondary School (Isolated Demo) | Preserved existing V20 demo tenant untouched |
| `HIGHER_EDUCATION` | `demo-highered-v306` | East Africa Polytechnic & University (Synthetic Demo) | Isolated synthetic snapshot + scoped JWT (`isDemo: true`, `sectorLocked: true`) |

- Endpoints: `GET /api/demo/sectors`, `GET /api/demo/sector/:sectorKey/snapshot`, `POST /api/demo/sector-session`.
- Exploring a demo sector **never** writes to `data/schoolsoul_db.json` and **never** weakens or changes a registered institution's locked sector (`productionSectorLocksAffected: false`).

## 2. Ten Guided School Workflows (`GET /api/v306/ops/guided-workflows`)
1. Register a Student (`students`)
2. Link a Parent (`students`)
3. Mark Attendance (`attendance`)
4. Enter Examination Results (`academics`)
5. Generate Report Cards (`reports`)
6. Record a School Fee Payment (`finance`)
7. Create a Timetable (`academics`)
8. Approve an Admission (`admissions`)
9. Invite via Community QR (`community`)
10. Create a School Market Listing (`marketplace`)

## 3. UI Integration
- Added two compact dark-and-gold collapsible panels inside `src/components/common/UnifiedOperationsStrip.tsx`:
  - **Guided Workflows (10)** (`#unified-strip-toggle-workflows`)
  - **Explore Sector Demos** (`#unified-strip-toggle-demos`) with live snapshot preview and explicit synthetic-data disclaimer.

## 4. Verification
- `EXP-01` (3 isolated demos + JWT + `400` invalid sector): **PASS**
- `EXP-08` (10 guided workflows): **PASS**
- Live port-3000 probes: `/api/demo/sectors=200`, `/api/demo/sector/PRIMARY/snapshot=200`, `/api/demo/sector/HIGHER_EDUCATION/snapshot=200`, `/api/demo/sector/INVALID/snapshot=400`.
