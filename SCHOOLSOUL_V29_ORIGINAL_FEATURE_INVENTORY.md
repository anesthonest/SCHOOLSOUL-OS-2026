# SchoolSoul OS V29.0 — Original Feature Inventory

Sources audited: `src/App.tsx` (`KNOWN_VIEWS`), `src/components/layout/Sidebar.tsx`, `src/components/layout/MobileBottomNav.tsx`, `src/components/dashboard/SchoolQRInviteCard.tsx`, `src/pages/v9/StudentMarketplacePage.tsx`, `server.ts`, `SchoolSoul_OS_User_Guideline_Book_2026.1.0.pdf`, and historical `data/backups/src_pre_v*.tar.gz`.

| Historical Area | Key Modules / Routes | Sector Scope | Status |
|---|---|---|---|
| Core Dashboard & Executive Overview | `Dashboard.tsx`, `SchoolQRInviteCard.tsx` | All 3 sectors | Preserved |
| Student Passport & Admissions | `/api/students`, `/api/admissions`, `/api/v25` | All 3 sectors | Preserved |
| Attendance, Visitors & Alerts | `/api/attendance`, `/api/v25` | All 3 sectors | Preserved |
| Academics, Subjects, A-Level Combos & Timetables | `/api/academics`, `/api/v26` | Primary / Secondary | Preserved |
| Higher Ed & TVET (Programmes, GPA, Transcripts, Workshops) | `/api/higher-ed`, `/api/v26` | Higher Ed & TVET | Preserved |
| Fees, Receipts, Accounting & Billing | `/api/finance`, `/api/billing`, `/api/v26` | All 3 sectors | Preserved |
| Universal QR Identity & Community Joining | `/api/qr`, `UniversalQRScannerModal.tsx` | All 3 sectors (sector-owned) | Preserved & Hardened |
| School Market / Student Enterprise | `/api/market`, `StudentMarketplacePage.tsx` | All 3 sectors (sector-owned) | Preserved & Hardened |
| Community Hub, Groups, Announcements & Projects | `/api/community`, `/api/groups` | All 3 sectors | Preserved |
| Staff HR, Leave, Responsibilities & Payroll | `/api/staff` | All 3 sectors | Preserved |
| School Regulations & Document Engine | `/api/regulations`, `/api/docs`, `/api/knowledge-docs` | All 3 sectors | Preserved |
| Enterprise Operations (V15) | `/api/assets`, `/api/procurement`, `/api/facilities`, `/api/service-desk`, `/api/governance`, `/api/partnerships` | All 3 sectors | Preserved |
| Learning Intelligence & Credentials (V16) | `/api/curriculum`, `/api/assessments-v16`, `/api/academic-intelligence`, `/api/credentials`, `/api/alumni` | All 3 sectors | Preserved |
| Global Country Packs & Mobility (V18–V19) | `/api/network`, `/api/mobility`, `/api/v19` | All 3 sectors | Preserved |
| Live Learning (WebSocket) | `liveLearningSocket.ts`, `liveLearning.ts` | All 3 sectors | Preserved & Hardened |
| AI Intelligence & Automation (V27) | `/api/ai`, `/api/v27` | All 3 sectors | Preserved |
| Sync, Backup & Readiness (V20–V29) | `/api/demo`, `/api/v21`, `/api/v22/storage`, `/api/sync`, `/api/backup`, `/api/v28`, `/api/v29` | Platform | Preserved & Extended |
