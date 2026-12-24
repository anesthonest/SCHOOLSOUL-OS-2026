import type { ServerDBData } from './store';
import {
  buildV19AuthorityAdapters,
  buildV19CountryPackRecords,
  buildV19ExchangeRates,
  buildV19LanguagePacks,
  buildV19QualificationFrameworks,
} from './v19Seeds';

import {
  V20_ADDITIVE_VERSION,
  runV20AdditiveMigrations,
  rollbackV20AdditiveMigration,
} from './v20DemoMigration';

export { V20_ADDITIVE_VERSION, runV20AdditiveMigrations, rollbackV20AdditiveMigration };

import {
  V21_ADDITIVE_VERSION,
  runV21AdditiveMigrations,
  rollbackV21AdditiveMigration,
} from './v21ProductionReadinessMigration';

export { V21_ADDITIVE_VERSION, runV21AdditiveMigrations, rollbackV21AdditiveMigration };

import {
  V21_1_ADDITIVE_VERSION,
  runV21_1AdditiveMigrations,
  rollbackV21_1AdditiveMigration,
} from './v21_1Migration';

export { V21_1_ADDITIVE_VERSION, runV21_1AdditiveMigrations, rollbackV21_1AdditiveMigration };

import {
  V22_ADDITIVE_VERSION,
  runV22AdditiveMigrations,
  rollbackV22AdditiveMigration,
} from './v22RelationalMigration';

export { V22_ADDITIVE_VERSION, runV22AdditiveMigrations, rollbackV22AdditiveMigration };

import {
  V23_ADDITIVE_VERSION,
  runV23AdditiveMigrations,
  rollbackV23AdditiveMigration,
} from './v23OperationalMigration';

export { V23_ADDITIVE_VERSION, runV23AdditiveMigrations, rollbackV23AdditiveMigration };

import {
  V24_ADDITIVE_VERSION,
  runV24AdditiveMigrations,
  rollbackV24AdditiveMigration,
} from './v24IdentityMigration';

export { V24_ADDITIVE_VERSION, runV24AdditiveMigrations, rollbackV24AdditiveMigration };

import {
  V25_ADDITIVE_VERSION,
  runV25AdditiveMigrations,
  rollbackV25AdditiveMigration,
} from './v25StudentOpsMigration';

export { V25_ADDITIVE_VERSION, runV25AdditiveMigrations, rollbackV25AdditiveMigration };

import {
  V26_SCHEMA_VERSION,
  runV26AdditiveMigrations,
  rollbackV26AdditiveMigration,
} from './v26AcademicFinanceMigration';

export { V26_SCHEMA_VERSION, runV26AdditiveMigrations, rollbackV26AdditiveMigration };

import {
  V27_SCHEMA_VERSION,
  runV27AdditiveMigrations,
  rollbackV27AdditiveMigration,
} from './v27IntelligenceMigration';

export { V27_SCHEMA_VERSION, runV27AdditiveMigrations, rollbackV27AdditiveMigration };

import {
  V28_SCHEMA_VERSION,
  runV28AdditiveMigrations,
  rollbackV28AdditiveMigration,
} from './v28ReleaseMigration';

export { V28_SCHEMA_VERSION, runV28AdditiveMigrations, rollbackV28AdditiveMigration };

import {
  V29_SCHEMA_VERSION,
  runV29AdditiveMigrations,
  rollbackV29AdditiveMigration,
} from './v29ReleaseMigration';

export { V29_SCHEMA_VERSION, runV29AdditiveMigrations, rollbackV29AdditiveMigration };

export const CURRENT_SCHEMA_VERSION = '2026.9.0';
export const V13_ADDITIVE_VERSION = '2026.13.0';
export const V15_ADDITIVE_VERSION = '2026.15.0';
export const V16_ADDITIVE_VERSION = '2026.16.0';
export const V17_ADDITIVE_VERSION = '2026.17.0';
export const V18_ADDITIVE_VERSION = '2026.18.0';
export const V19_ADDITIVE_VERSION = '2026.19.0';

export interface MigrationHistoryEntry {
  id: string;
  version: string;
  name: string;
  appliedAt: string;
  rolledBackAt?: string;
  status: 'APPLIED' | 'ROLLED_BACK';
  reversible: boolean;
  details: string;
  backfilledRecordCount: number;
}

export const V7_UGANDA_BUILTIN_ROLES = [
  {
    id: 'role-school-owner',
    name: 'School Owner',
    description: 'Institutional Owner / Director with full governance, finance oversight, and leadership control',
    isBuiltIn: true,
    permissions: [
      { module: 'School Profile', actions: ['View', 'Create', 'Edit', 'Delete', 'Approve', 'Export', 'Manage Users', 'Manage Settings', 'Manage School', 'View Reports', 'Manage Backup', 'Manage Audit'] },
      { module: 'User Management', actions: ['View', 'Create', 'Edit', 'Delete', 'Approve', 'Export', 'Manage Users'] },
      { module: 'Roles & Permissions', actions: ['View', 'Create', 'Edit', 'Delete', 'Manage Settings'] },
      { module: 'Dashboard', actions: ['View', 'View Reports', 'Export'] },
      { module: 'Student Passport', actions: ['View', 'Create', 'Edit', 'Delete', 'Approve', 'Export', 'View Reports'] },
      { module: 'Academic Structure', actions: ['View', 'Create', 'Edit', 'Delete', 'Approve', 'Export'] },
      { module: 'Subject Management', actions: ['View', 'Create', 'Edit', 'Delete', 'Approve', 'Export'] },
      { module: 'A-Level Combinations', actions: ['View', 'Create', 'Edit', 'Delete', 'Approve', 'Export'] },
      { module: 'Mark Sheets & Results', actions: ['View', 'Approve', 'Export', 'View Reports'] },
      { module: 'Attendance Engine', actions: ['View', 'Approve', 'Export', 'View Reports'] },
      { module: 'Fee Structure', actions: ['View', 'Create', 'Edit', 'Approve', 'Export'] },
      { module: 'Fee Accounts', actions: ['View', 'Approve', 'Export', 'View Reports'] },
      { module: 'Payment Engine', actions: ['View', 'Approve', 'Export', 'View Reports'] },
      { module: 'Receipt Engine', actions: ['View', 'Approve', 'Export'] },
      { module: 'Financial Reporting', actions: ['View', 'Export', 'View Reports'] },
      { module: 'Report Designer', actions: ['View', 'Create', 'Edit', 'Delete', 'Export', 'View Reports'] },
      { module: 'Staff HR Management', actions: ['View', 'Create', 'Edit', 'Delete', 'Approve', 'Export'] },
      { module: 'School Regulations', actions: ['View', 'Create', 'Edit', 'Delete', 'Approve', 'Export'] },
      { module: 'Audit System', actions: ['View', 'Export', 'Manage Audit'] },
      { module: 'School Settings', actions: ['View', 'Edit', 'Manage Settings'] },
    ],
  },
  {
    id: 'role-academic-administrator',
    name: 'Academic Administrator',
    description: 'Director of Studies (DOS) managing curriculum, subjects, A-level combinations, mark sheets, and class lists',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View', 'View Reports', 'Export'] },
      { module: 'Student Passport', actions: ['View', 'Create', 'Edit', 'Approve', 'Export', 'View Reports'] },
      { module: 'Admissions Engine', actions: ['View', 'Create', 'Edit', 'Approve', 'Export'] },
      { module: 'Academic Structure', actions: ['View', 'Create', 'Edit', 'Delete', 'Approve', 'Export'] },
      { module: 'Subject Management', actions: ['View', 'Create', 'Edit', 'Delete', 'Approve', 'Export'] },
      { module: 'A-Level Combinations', actions: ['View', 'Create', 'Edit', 'Delete', 'Approve', 'Export'] },
      { module: 'Timetable Engine', actions: ['View', 'Create', 'Edit', 'Delete', 'Export'] },
      { module: 'Assessment Engine', actions: ['View', 'Create', 'Edit', 'Delete', 'Approve', 'Export'] },
      { module: 'Mark Sheets & Results', actions: ['View', 'Create', 'Edit', 'Approve', 'Export', 'View Reports'] },
      { module: 'Report Card Engine', actions: ['View', 'Create', 'Edit', 'Approve', 'Export', 'View Reports'] },
      { module: 'Attendance Engine', actions: ['View', 'Create', 'Edit', 'Approve', 'Export', 'View Reports'] },
      { module: 'Report Designer', actions: ['View', 'Create', 'Edit', 'Export', 'View Reports'] },
      { module: 'School Regulations', actions: ['View', 'Create', 'Edit'] },
    ],
  },
  {
    id: 'role-accountant',
    name: 'Accountant',
    description: 'School Accounts & Reconciliation Officer handling tuition billing, receipts, and financial ledgers',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View', 'View Reports', 'Export'] },
      { module: 'Student Passport', actions: ['View', 'Export'] },
      { module: 'Fee Structure', actions: ['View', 'Create', 'Edit', 'Export'] },
      { module: 'Fee Accounts', actions: ['View', 'Create', 'Edit', 'Export', 'View Reports'] },
      { module: 'Payment Engine', actions: ['View', 'Create', 'Export', 'View Reports'] },
      { module: 'Receipt Engine', actions: ['View', 'Create', 'Export'] },
      { module: 'Scholarships & Discounts', actions: ['View', 'Create', 'Edit'] },
      { module: 'Income & Expenditure', actions: ['View', 'Create', 'Edit', 'Export'] },
      { module: 'Budget Management', actions: ['View', 'Create', 'Edit', 'Export'] },
      { module: 'Financial Reporting', actions: ['View', 'Export', 'View Reports'] },
      { module: 'Report Designer', actions: ['View', 'Export', 'View Reports'] },
      { module: 'School Regulations', actions: ['View'] },
    ],
  },
  {
    id: 'role-class-teacher',
    name: 'Class Teacher',
    description: 'Class Stream Coordinator managing class attendance registers, class lists, and report card remarks',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View'] },
      { module: 'Student Passport', actions: ['View', 'Edit'] },
      { module: 'Subject Management', actions: ['View'] },
      { module: 'A-Level Combinations', actions: ['View'] },
      { module: 'Mark Sheets & Results', actions: ['View', 'Create', 'Edit', 'Export'] },
      { module: 'Report Card Engine', actions: ['View', 'Edit', 'Export'] },
      { module: 'Attendance Engine', actions: ['View', 'Create', 'Edit', 'Export'] },
      { module: 'School Regulations', actions: ['View'] },
    ],
  },
  {
    id: 'role-department-head',
    name: 'Department Head',
    description: 'Head of Academic Department supervising subject teachers, mark moderation, and syllabus delivery',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View', 'View Reports'] },
      { module: 'Student Passport', actions: ['View'] },
      { module: 'Subject Management', actions: ['View', 'Edit', 'Export'] },
      { module: 'A-Level Combinations', actions: ['View'] },
      { module: 'Mark Sheets & Results', actions: ['View', 'Create', 'Edit', 'Approve', 'Export', 'View Reports'] },
      { module: 'Attendance Engine', actions: ['View', 'Export'] },
      { module: 'Staff HR Management', actions: ['View'] },
      { module: 'School Regulations', actions: ['View'] },
    ],
  },
  {
    id: 'role-other-staff',
    name: 'Other Staff',
    description: 'Support staff (Librarian, Nurse, Security, Driver, Technician, Matron) with duty-focused workspace access',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View'] },
      { module: 'School Regulations', actions: ['View'] },
    ],
  },
];

/**
 * V9.0 Higher Education & TVET Role Catalog (Activated optionally per Higher Education institution)
 */
export const V9_HIGHER_ED_ROLE_TEMPLATES = [
  {
    id: 'role-he-vice-chancellor',
    name: 'Vice Chancellor',
    sector: 'HIGHER_EDUCATION',
    description: 'Chief Executive & Academic Head of University / Higher Learning Institution',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View', 'View Reports', 'Export'] },
      { module: 'School Profile', actions: ['View', 'Edit', 'Approve', 'Export', 'View Reports'] },
      { module: 'Academic Structure', actions: ['View', 'Create', 'Edit', 'Approve', 'Export'] },
      { module: 'School Regulations', actions: ['View', 'Create', 'Edit', 'Approve', 'Export'] },
      { module: 'Mark Sheets & Results', actions: ['View', 'Approve', 'Export', 'View Reports'] },
      { module: 'Financial Reporting', actions: ['View', 'Approve', 'Export', 'View Reports'] },
      { module: 'Staff HR Management', actions: ['View', 'Approve', 'Export'] },
      { module: 'Audit System', actions: ['View', 'Export'] },
    ],
  },
  {
    id: 'role-he-academic-registrar',
    name: 'Academic Registrar',
    sector: 'HIGHER_EDUCATION',
    description: 'University Academic Registrar managing admissions, matriculation, programmes, course registration, and official transcripts',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View', 'View Reports', 'Export'] },
      { module: 'Admissions Engine', actions: ['View', 'Create', 'Edit', 'Approve', 'Export'] },
      { module: 'Student Passport', actions: ['View', 'Create', 'Edit', 'Approve', 'Export', 'View Reports'] },
      { module: 'Academic Structure', actions: ['View', 'Create', 'Edit', 'Delete', 'Approve', 'Export'] },
      { module: 'Subject Management', actions: ['View', 'Create', 'Edit', 'Delete', 'Approve', 'Export'] },
      { module: 'Mark Sheets & Results', actions: ['View', 'Approve', 'Export', 'View Reports'] },
      { module: 'Report Card Engine', actions: ['View', 'Create', 'Edit', 'Approve', 'Export'] },
      { module: 'Certificates & Transcripts', actions: ['View', 'Create', 'Edit', 'Approve', 'Export'] },
      { module: 'School Regulations', actions: ['View', 'Create', 'Edit', 'Approve'] },
    ],
  },
  {
    id: 'role-he-dean',
    name: 'Dean',
    sector: 'HIGHER_EDUCATION',
    description: 'Dean of Faculty / School overseeing programmes, academic standing, research supervision, and departmental boards',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View', 'View Reports', 'Export'] },
      { module: 'Student Passport', actions: ['View', 'Edit', 'Export'] },
      { module: 'Academic Structure', actions: ['View', 'Create', 'Edit', 'Approve', 'Export'] },
      { module: 'Subject Management', actions: ['View', 'Create', 'Edit', 'Approve', 'Export'] },
      { module: 'Mark Sheets & Results', actions: ['View', 'Approve', 'Export', 'View Reports'] },
      { module: 'School Regulations', actions: ['View', 'Create', 'Edit'] },
      { module: 'Staff HR Management', actions: ['View', 'Export'] },
    ],
  },
  {
    id: 'role-he-faculty-admin',
    name: 'Faculty Administrator',
    sector: 'HIGHER_EDUCATION',
    description: 'Faculty administrative coordinator handling student advising records, course registration, and timetable allocation',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View'] },
      { module: 'Student Passport', actions: ['View', 'Edit', 'Export'] },
      { module: 'Academic Structure', actions: ['View', 'Create', 'Edit'] },
      { module: 'Subject Management', actions: ['View', 'Edit'] },
      { module: 'Attendance Engine', actions: ['View', 'Export'] },
      { module: 'School Regulations', actions: ['View'] },
    ],
  },
  {
    id: 'role-he-lecturer',
    name: 'Lecturer',
    sector: 'HIGHER_EDUCATION',
    description: 'University Lecturer / Instructor managing course modules, coursework assessments, mark entry, and attendance',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View'] },
      { module: 'Student Passport', actions: ['View'] },
      { module: 'Subject Management', actions: ['View'] },
      { module: 'Mark Sheets & Results', actions: ['View', 'Create', 'Edit', 'Export'] },
      { module: 'Attendance Engine', actions: ['View', 'Create', 'Edit', 'Export'] },
      { module: 'School Regulations', actions: ['View'] },
    ],
  },
  {
    id: 'role-he-course-coordinator',
    name: 'Course Coordinator',
    sector: 'HIGHER_EDUCATION',
    description: 'Programme / Course Coordinator tracking module prerequisites, syllabus pacing, and cohort progression',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View', 'View Reports'] },
      { module: 'Academic Structure', actions: ['View', 'Edit'] },
      { module: 'Subject Management', actions: ['View', 'Create', 'Edit', 'Export'] },
      { module: 'Mark Sheets & Results', actions: ['View', 'Edit', 'Export'] },
      { module: 'Attendance Engine', actions: ['View', 'Export'] },
      { module: 'School Regulations', actions: ['View'] },
    ],
  },
  {
    id: 'role-he-exams-officer',
    name: 'Examinations Officer',
    sector: 'HIGHER_EDUCATION',
    description: 'Central Examinations Officer managing semester exam timetables, mark moderation, GPA computation, and transcript verification',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View', 'View Reports', 'Export'] },
      { module: 'Assessment Engine', actions: ['View', 'Create', 'Edit', 'Approve', 'Export'] },
      { module: 'Mark Sheets & Results', actions: ['View', 'Create', 'Edit', 'Approve', 'Export', 'View Reports'] },
      { module: 'Report Card Engine', actions: ['View', 'Create', 'Edit', 'Approve', 'Export'] },
      { module: 'Certificates & Transcripts', actions: ['View', 'Create', 'Approve', 'Export'] },
      { module: 'School Regulations', actions: ['View'] },
    ],
  },
  {
    id: 'role-he-research-supervisor',
    name: 'Research Supervisor',
    sector: 'HIGHER_EDUCATION',
    description: 'Thesis, Dissertation & Capstone Supervisor tracking milestones, proposals, and viva evaluations',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View'] },
      { module: 'Student Passport', actions: ['View'] },
      { module: 'Academic Structure', actions: ['View'] },
      { module: 'School Regulations', actions: ['View'] },
    ],
  },
  {
    id: 'role-he-student-affairs',
    name: 'Student Affairs Officer',
    sector: 'HIGHER_EDUCATION',
    description: 'Dean of Students / Student Affairs Office overseeing welfare, student rules compliance, counselling, and halls',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View'] },
      { module: 'Student Passport', actions: ['View', 'Edit'] },
      { module: 'Attendance Engine', actions: ['View', 'Export'] },
      { module: 'School Regulations', actions: ['View', 'Create', 'Edit'] },
    ],
  },
  {
    id: 'role-he-admissions-officer',
    name: 'Admissions Officer',
    sector: 'HIGHER_EDUCATION',
    description: 'Higher Education Admissions Officer reviewing applicant qualifications, offers, and matriculation',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View'] },
      { module: 'Admissions Engine', actions: ['View', 'Create', 'Edit', 'Approve', 'Export'] },
      { module: 'Student Passport', actions: ['View', 'Create', 'Edit'] },
      { module: 'School Regulations', actions: ['View'] },
    ],
  },
  {
    id: 'role-he-library-staff',
    name: 'Library Staff',
    sector: 'HIGHER_EDUCATION',
    description: 'University / College Librarian managing academic resources, borrowing clearances, and research repositories',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View'] },
      { module: 'Student Passport', actions: ['View'] },
      { module: 'School Regulations', actions: ['View'] },
    ],
  },
];

/**
 * V15.0 Enterprise Operational Built-In Roles (Additive across all three education sectors)
 */
export const V15_ENTERPRISE_BUILTIN_ROLES = [
  {
    id: 'role-v15-procurement-officer',
    name: 'Procurement Officer',
    description: 'Manages suppliers, purchase requests, purchase orders, receiving verification, and institutional inventory/assets',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View', 'View Reports'] },
      { module: 'Asset & Inventory', actions: ['View', 'Create', 'Edit', 'Export', 'View Reports'] },
      { module: 'Procurement', actions: ['View', 'Create', 'Edit', 'Export', 'View Reports'] },
      { module: 'Service Desk', actions: ['View', 'Create', 'Edit'] },
      { module: 'Knowledge Repository', actions: ['View'] },
      { module: 'School Regulations', actions: ['View'] },
    ],
  },
  {
    id: 'role-v15-hr-officer',
    name: 'Human Resource Officer',
    description: 'Manages staff lifecycle, attendance corrections, leave balances, appraisals, CPD, and teaching workload oversight',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View', 'View Reports', 'Export'] },
      { module: 'Staff HR Management', actions: ['View', 'Create', 'Edit', 'Approve', 'Export', 'View Reports'] },
      { module: 'Staff Leave Engine', actions: ['View', 'Create', 'Edit', 'Approve', 'Export'] },
      { module: 'Service Desk', actions: ['View', 'Create', 'Edit'] },
      { module: 'Knowledge Repository', actions: ['View', 'Create', 'Edit'] },
      { module: 'School Regulations', actions: ['View'] },
    ],
  },
  {
    id: 'role-v15-facilities-manager',
    name: 'Facilities Manager',
    description: 'Manages buildings, rooms, preventive maintenance plans, work orders, utilities meters, and facility safety clearances',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View', 'View Reports'] },
      { module: 'Asset & Inventory', actions: ['View', 'Create', 'Edit', 'Export'] },
      { module: 'Facilities Management', actions: ['View', 'Create', 'Edit', 'Approve', 'Export', 'View Reports'] },
      { module: 'Service Desk', actions: ['View', 'Create', 'Edit'] },
      { module: 'Knowledge Repository', actions: ['View'] },
      { module: 'School Regulations', actions: ['View'] },
    ],
  },
  {
    id: 'role-v15-ict-officer',
    name: 'ICT Officer',
    description: 'Manages ICT service tickets, developer API keys, webhooks, bulk import/export validation, and disaster recovery verification',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View', 'View Reports'] },
      { module: 'Asset & Inventory', actions: ['View', 'Create', 'Edit'] },
      { module: 'Service Desk', actions: ['View', 'Create', 'Edit', 'Approve'] },
      { module: 'Developer API', actions: ['View', 'Create', 'Edit', 'Delete', 'Export'] },
      { module: 'Knowledge Repository', actions: ['View', 'Create', 'Edit'] },
      { module: 'School Regulations', actions: ['View'] },
    ],
  },
  {
    id: 'role-v15-safeguarding-officer',
    name: 'Safeguarding Officer',
    description: 'Restricted safeguarding lead handling confidential child protection cases, risk controls, and incident escalations',
    isBuiltIn: true,
    permissions: [
      { module: 'Dashboard', actions: ['View', 'View Reports'] },
      { module: 'Safeguarding Confidential', actions: ['View', 'Create', 'Edit', 'Approve', 'Export', 'View Reports'] },
      { module: 'Governance & Risk', actions: ['View', 'Create', 'Edit'] },
      { module: 'Service Desk', actions: ['View', 'Create', 'Edit'] },
      { module: 'Knowledge Repository', actions: ['View'] },
      { module: 'School Regulations', actions: ['View'] },
    ],
  },
];

/**
 * Ensures all V7.0, V8.0, and V9.0 Three-Sector collections and baseline roles exist safely without data loss.
 */
export function runServerMigrations(db: ServerDBData): { migrated: boolean; backfilledCount: number } {
  let migrated = false;
  let backfilledCount = 0;

  // Ensure V7/V8 + V9 arrays exist safely
  const allArrayFields: (keyof ServerDBData)[] = [
    'migrationHistory',
    'academicDepartments',
    'academicStreams',
    'subjectEnrolments',
    'aLevelCombinations',
    'combinationEnrolments',
    'combinationChangeLogs',
    'assessments',
    'examSchedules',
    'examSlots',
    'markSheets',
    'studentMarks',
    'markAuditLogs',
    'reportCards',
    'feeReceipts',
    'feeAdjustments',
    'attendanceCorrectionRequests',
    'staffResponsibilities',
    'staffResponsibilityHistory',
    'schoolRegulations',
    'regulationAcknowledgements',
    'regulationHistory',
    'reportTemplates',
    // V9.0 collections
    'campuses',
    'faculties',
    'academicProgrammes',
    'courseCatalogue',
    'courseRegistrations',
    'studentAcademicPlans',
    'academicStandingRules',
    'researchSupervisions',
    'internshipPlacements',
    'tvetWorkshops',
    'institutionalRulesConfig',
    'unifiedDocuments',
    // V13.0 Sector Operations collections
    'guardianPickups',
    'sickBayVisits',
    'nurseryCompetencies',
    'dormitories',
    'bedAllocations',
    'exeatPasses',
    'tvetWorkshopAssets',
    'tvetToolCheckouts',
    'v13MigrationHistory',
    // V15.0 Enterprise collections
    'v15Assets',
    'v15AssetEvents',
    'v15InventoryItems',
    'v15StockMovements',
    'v15Suppliers',
    'v15ProcurementRequests',
    'v15PurchaseOrders',
    'v15GoodsReceipts',
    'v15StaffAttendanceLogs',
    'v15StaffLeaveRequests',
    'v15StaffReviews',
    'v15Facilities',
    'v15MaintenanceRequests',
    'v15MaintenancePlans',
    'v15UtilityReadings',
    'v15ServiceTickets',
    'v15ServiceRoutingRules',
    'v15KnowledgeDocuments',
    'v15DocumentVersions',
    'v15Committees',
    'v15Meetings',
    'v15StrategicPlans',
    'v15GovernanceDecisions',
    'v15SafeguardingCases',
    'v15RiskRegister',
    'v15IncidentReports',
    'v15Partnerships',
    'v15EmployerPlacements',
    'v15SponsorCommitments',
    'v15Integrations',
    'v15ApiCredentials',
    'v15Webhooks',
    'v15ApiUsageLogs',
    'v15ImportJobs',
    'v15DisasterRecoveryTests',
    'v15MigrationHistory',
  ];

  for (const field of allArrayFields) {
    if (!Array.isArray((db as any)[field])) {
      (db as any)[field] = [];
      migrated = true;
    }
  }

  // Non-destructive schoolProfile alias compatibility (name -> schoolName, optionalLogo -> schoolLogo)
  if (db.schoolProfile) {
    if (!db.schoolProfile.schoolName && db.schoolProfile.name) {
      db.schoolProfile.schoolName = db.schoolProfile.name;
      migrated = true;
    }
    if (!db.schoolProfile.schoolLogo && db.schoolProfile.optionalLogo) {
      db.schoolProfile.schoolLogo = db.schoolProfile.optionalLogo;
      migrated = true;
    }
    // Non-destructive V9.0 sector mapping for existing institutions
    if (!db.schoolProfile.educationSector) {
      const rawType = String(db.schoolProfile.schoolType || '').toLowerCase();
      if (rawType.includes('university') || rawType.includes('college') || rawType.includes('tvet') || rawType.includes('tertiary') || rawType.includes('vocational')) {
        db.schoolProfile.educationSector = 'HIGHER_EDUCATION';
        db.schoolProfile.institutionSubType = rawType.includes('tvet') || rawType.includes('vocational') ? 'TECHNICAL_VOCATIONAL' : rawType.includes('college') ? 'COLLEGE' : 'UNIVERSITY';
        db.schoolProfile.supportedSectors = ['HIGHER_EDUCATION'];
        db.schoolProfile.academicPeriodSystem = 'SEMESTERS';
        db.schoolProfile.gradingModel = 'HIGHER_ED_GPA_5_0';
      } else if (rawType === 'primary' || rawType.includes('nursery')) {
        db.schoolProfile.educationSector = 'PRIMARY';
        db.schoolProfile.institutionSubType = 'NURSERY_PRIMARY';
        db.schoolProfile.supportedSectors = ['PRIMARY'];
        db.schoolProfile.academicPeriodSystem = 'TERMS';
        db.schoolProfile.gradingModel = 'PRIMARY_COMPETENCY_AND_PLE';
      } else {
        db.schoolProfile.educationSector = 'SECONDARY';
        db.schoolProfile.institutionSubType = 'O_AND_A_LEVEL';
        db.schoolProfile.supportedSectors = rawType.includes('combined') || rawType.includes('comprehensive')
          ? ['PRIMARY', 'SECONDARY']
          : ['SECONDARY'];
        db.schoolProfile.academicPeriodSystem = 'TERMS';
        db.schoolProfile.gradingModel = 'UGANDA_UNEB_AND_CBC';
      }
      migrated = true;
    }
  }

  // Ensure default schoolId backfill on legacy tenant-bound arrays
  const defaultSchoolId = db.schoolProfile?.id || 'school-ug-001';
  const tenantCollections: (keyof ServerDBData)[] = [
    'students',
    'guardians',
    'admissions',
    'studentDocuments',
    'studentTimeline',
    'studentNotes',
    'classAssignmentLogs',
    'digitalIdCards',
    'studentAttendance',
    'staffAttendance',
    'visitors',
    'staffLeave',
    'calendarEvents',
    'attendanceAlerts',
    'parentNotifications',
    'feeStructures',
    'studentFeeAccounts',
    'paymentRecords',
    'scholarships',
    'budgets',
    'financialTransactions',
    'academicYears',
    'academicTerms',
    'schoolClasses',
    'subjects',
    'timetableSlots',
    'staff',
  ];

  for (const col of tenantCollections) {
    const arr = (db as any)[col];
    if (Array.isArray(arr)) {
      for (const item of arr) {
        if (item && typeof item === 'object' && !item.schoolId) {
          item.schoolId = defaultSchoolId;
          backfilledCount++;
          migrated = true;
        }
      }
    }
  }

  // Ensure settings flags exist non-destructively
  if (!db.settings) {
    db.settings = {
      id: 'system-settings-default',
      theme: 'light',
      primaryColor: '#0052cc',
    };
    migrated = true;
  }
  if (db.settings.enableALevelCombinations === undefined) {
    db.settings.enableALevelCombinations = true;
    migrated = true;
  }
  if (db.settings.allowRuleSelfApproval === undefined) {
    db.settings.allowRuleSelfApproval = false;
    migrated = true;
  }
  if (!db.settings.educationSector && db.schoolProfile?.educationSector) {
    db.settings.educationSector = db.schoolProfile.educationSector;
    db.settings.institutionSubType = db.schoolProfile.institutionSubType;
    db.settings.supportedSectors = db.schoolProfile.supportedSectors;
    migrated = true;
  }
  if (!db.settings.receiptSettings) {
    db.settings.receiptSettings = {
      headerText: db.schoolProfile?.schoolName || db.schoolProfile?.name || 'Official School Fees Receipt',
      subHeaderText: db.schoolProfile?.schoolMotto || 'Excellence & Integrity',
      footerText: 'Official Receipt — Keep safely for clearance verification.',
      showVerificationQr: true,
      showAmountInWords: true,
      showPreviousAndNewBalance: true,
      multiSessionAttendance: false,
    };
    migrated = true;
  }

  // Ensure V7/V8 built-in roles exist if not already present (never overwrite customized roles)
  if (!Array.isArray(db.roles)) {
    db.roles = [];
  }
  const now = new Date().toISOString();
  for (const roleDef of V7_UGANDA_BUILTIN_ROLES) {
    const exists = db.roles.some(
      (r: any) => r.id === roleDef.id || String(r.name).toLowerCase() === roleDef.name.toLowerCase()
    );
    if (!exists) {
      db.roles.push({
        ...roleDef,
        createdAt: now,
        updatedAt: now,
      });
      migrated = true;
    }
  }

  // Only seed Higher Education roles automatically if the institution itself is configured as HIGHER_EDUCATION
  if (db.schoolProfile?.educationSector === 'HIGHER_EDUCATION' || db.schoolProfile?.higherEdRolesEnabled) {
    for (const heRole of V9_HIGHER_ED_ROLE_TEMPLATES) {
      const exists = db.roles.some(
        (r: any) => r.id === heRole.id || String(r.name).toLowerCase() === heRole.name.toLowerCase()
      );
      if (!exists) {
        db.roles.push({
          ...heRole,
          createdAt: now,
          updatedAt: now,
        });
        migrated = true;
      }
    }
  }

  // Record V9.0 schema migration entry if not yet recorded
  const alreadyV9 = db.schemaVersion === CURRENT_SCHEMA_VERSION &&
    (db.migrationHistory || []).some((m: any) => m.version === CURRENT_SCHEMA_VERSION && m.status === 'APPLIED');

  if (!alreadyV9) {
    db.schemaVersion = CURRENT_SCHEMA_VERSION;
    db.migrationHistory = db.migrationHistory || [];
    db.migrationHistory.unshift({
      id: `mig-v9-${Date.now()}`,
      version: CURRENT_SCHEMA_VERSION,
      name: 'v9_0_0_three_sector_universal_education_os',
      appliedAt: now,
      status: 'APPLIED',
      reversible: true,
      details: `Upgraded safely to SchoolSoul OS V9.0 Three-Sector Universal Education System (Primary, Secondary, Higher Education/TVET collections, configurable Academic Rules Engine, and non-destructive sector mapping). Backfilled ${backfilledCount} legacy tenant records.`,
      backfilledRecordCount: backfilledCount,
    });
    migrated = true;
  }

  // Ensure V15.0 Enterprise Operational built-in roles exist safely
  for (const v15Role of V15_ENTERPRISE_BUILTIN_ROLES) {
    const exists = db.roles.some(
      (r: any) => r.id === v15Role.id || String(r.name).toLowerCase() === v15Role.name.toLowerCase()
    );
    if (!exists) {
      db.roles.push({
        ...v15Role,
        createdAt: now,
        updatedAt: now,
      });
      migrated = true;
    }
  }

  // Non-destructive V13.0 additive schema initialization
  const v13RolledBack = (db.v13MigrationHistory || []).some(
    (m: any) => m.version === V13_ADDITIVE_VERSION && m.status === 'ROLLED_BACK'
  );
  if (!v13RolledBack && db.v13SchemaVersion !== V13_ADDITIVE_VERSION) {
    const v13Res = runV13AdditiveMigrations(db);
    if (v13Res.migrated) migrated = true;
  }

  // Non-destructive V15.0 additive schema initialization
  const v15RolledBack = (db.v15MigrationHistory || []).some(
    (m: any) => m.version === V15_ADDITIVE_VERSION && m.status === 'ROLLED_BACK'
  );
  if (!v15RolledBack && db.v15SchemaVersion !== V15_ADDITIVE_VERSION) {
    const v15Res = runV15AdditiveMigrations(db);
    if (v15Res.migrated) migrated = true;
  }

  // Non-destructive V16.0 additive schema initialization
  const v16RolledBack = (db.v16MigrationHistory || []).some(
    (m: any) => m.version === V16_ADDITIVE_VERSION && m.status === 'ROLLED_BACK'
  );
  if (!v16RolledBack && db.v16SchemaVersion !== V16_ADDITIVE_VERSION) {
    const v16Res = runV16AdditiveMigrations(db);
    if (v16Res.migrated) migrated = true;
  }

  // Non-destructive V17.0 additive schema & institution-sector binding initialization
  const v17RolledBack = (db.v17MigrationHistory || []).some(
    (m: any) => m.version === V17_ADDITIVE_VERSION && m.status === 'ROLLED_BACK'
  );
  const mainMissingFromV17 = Boolean(
    db.schoolProfile?.id && !(db.v17Institutions || []).some((i: any) => i.id === db.schoolProfile.id)
  );
  if (!v17RolledBack && (db.v17SchemaVersion !== V17_ADDITIVE_VERSION || mainMissingFromV17)) {
    const v17Res = runV17AdditiveMigrations(db);
    if (v17Res.migrated || mainMissingFromV17) migrated = true;
  }

  // Non-destructive V18.0 additive schema initialization
  const v18RolledBack = (db.v18MigrationHistory || []).some(
    (m: any) => m.version === V18_ADDITIVE_VERSION && m.status === 'ROLLED_BACK'
  );
  if (!v18RolledBack && db.v18SchemaVersion !== V18_ADDITIVE_VERSION) {
    const v18Res = runV18AdditiveMigrations(db);
    if (v18Res.migrated) migrated = true;
  }

  // Non-destructive V19.0 additive schema initialization
  const v19RolledBack = (db.v19MigrationHistory || []).some(
    (m: any) => m.version === V19_ADDITIVE_VERSION && m.status === 'ROLLED_BACK'
  );
  if (!v19RolledBack && db.v19SchemaVersion !== V19_ADDITIVE_VERSION) {
    const v19Res = runV19AdditiveMigrations(db);
    if (v19Res.migrated) migrated = true;
  }

  // Non-destructive V20.0 additive dedicated synthetic DEMO tenant activation
  const v20RolledBack = ((db as any).v20MigrationHistory || []).some(
    (m: any) => m.version === V20_ADDITIVE_VERSION && m.status === 'ROLLED_BACK'
  );
  if (!v20RolledBack && (db as any).v20SchemaVersion !== V20_ADDITIVE_VERSION) {
    const v20Res = runV20AdditiveMigrations(db);
    if (v20Res.migrated) migrated = true;
  }

  // Non-destructive V21.0 additive production readiness & setup tracking schema
  const v21RolledBack = ((db as any).v21MigrationHistory || []).some(
    (m: any) => m.version === V21_ADDITIVE_VERSION && m.status === 'ROLLED_BACK'
  );
  if (!v21RolledBack && (db as any).v21SchemaVersion !== V21_ADDITIVE_VERSION) {
    const v21Res = runV21AdditiveMigrations(db);
    if (v21Res.migrated) migrated = true;
  }

  // Non-destructive V21.1 additive acceptance & restore evidence tracking schema
  const v21_1RolledBack = ((db as any).v21_1MigrationHistory || []).some(
    (m: any) => m.version === V21_1_ADDITIVE_VERSION && m.status === 'ROLLED_BACK'
  );
  if (!v21_1RolledBack && (db as any).v21_1SchemaVersion !== V21_1_ADDITIVE_VERSION) {
    const v21_1Res = runV21_1AdditiveMigrations(db);
    if (v21_1Res.migrated) migrated = true;
  }

  // Non-destructive V22.0 additive relational schema metadata tracking
  const v22RolledBack = ((db as any).v22MigrationHistory || []).some(
    (m: any) => m.version === V22_ADDITIVE_VERSION && m.status === 'ROLLED_BACK'
  );
  if (!v22RolledBack && (db as any).v22SchemaVersion !== V22_ADDITIVE_VERSION) {
    const v22Res = runV22AdditiveMigrations(db);
    if (v22Res.migrated) migrated = true;
  }

  // Non-destructive V23.0 additive operational PostgreSQL metadata tracking
  const v23RolledBack = ((db as any).v23MigrationHistory || []).some(
    (m: any) => m.version === V23_ADDITIVE_VERSION && m.status === 'ROLLED_BACK'
  );
  if (!v23RolledBack && (db as any).v23SchemaVersion !== V23_ADDITIVE_VERSION) {
    const v23Res = runV23AdditiveMigrations(db);
    if (v23Res.migrated) migrated = true;
  }

  // Non-destructive V24.0 additive identity, institution & access PostgreSQL metadata tracking
  const v24RolledBack = ((db as any).v24MigrationHistory || []).some(
    (m: any) => m.version === V24_ADDITIVE_VERSION && m.status === 'ROLLED_BACK'
  );
  if (!v24RolledBack && (db as any).v24SchemaVersion !== V24_ADDITIVE_VERSION) {
    const v24Res = runV24AdditiveMigrations(db);
    if (v24Res.migrated) migrated = true;
  }

  // Non-destructive V25.0 additive student administration & daily operations metadata tracking
  const v25RolledBack = ((db as any).v25MigrationHistory || []).some(
    (m: any) => m.version === V25_ADDITIVE_VERSION && m.status === 'ROLLED_BACK'
  );
  if (!v25RolledBack && (db as any).v25SchemaVersion !== V25_ADDITIVE_VERSION) {
    const v25Res = runV25AdditiveMigrations(db);
    if (v25Res.migrated) migrated = true;
  }

  // Non-destructive V26.0 additive academic operations, examinations, timetabling & finance metadata tracking
  const v26RolledBack = ((db as any).v26MigrationHistory || []).some(
    (m: any) => m.version === V26_SCHEMA_VERSION && m.status === 'ROLLED_BACK'
  );
  if (!v26RolledBack && (db as any).v26SchemaVersion !== V26_SCHEMA_VERSION) {
    const v26Res = runV26AdditiveMigrations(db);
    if (v26Res.migrated) migrated = true;
  }

  // Non-destructive V27.0 additive intelligence, AI & operational automation metadata tracking
  const v27RolledBack = ((db as any).v27MigrationHistory || []).some(
    (m: any) => m.version === V27_SCHEMA_VERSION && m.status === 'ROLLED_BACK'
  );
  if (!v27RolledBack && (db as any).v27SchemaVersion !== V27_SCHEMA_VERSION) {
    const v27Res = runV27AdditiveMigrations(db);
    if (v27Res.migrated) migrated = true;
  }

  // Non-destructive V28.0 Release Candidate 1 marker
  const v28RolledBack = ((db as any).v28MigrationHistory || []).some(
    (m: any) => m.version === V28_SCHEMA_VERSION && m.status === 'ROLLED_BACK'
  );
  if (!v28RolledBack && (db as any).v28SchemaVersion !== V28_SCHEMA_VERSION) {
    const v28Res = runV28AdditiveMigrations(db);
    if (v28Res.migrated) migrated = true;
  }

  // Non-destructive V29.0 Unified Completion Release Candidate 1 marker
  const v29RolledBack = ((db as any).v29MigrationHistory || []).some(
    (m: any) => m.version === V29_SCHEMA_VERSION && m.status === 'ROLLED_BACK'
  );
  if (!v29RolledBack && (db as any).v29SchemaVersion !== V29_SCHEMA_VERSION) {
    const v29Res = runV29AdditiveMigrations(db);
    if (v29Res.migrated) migrated = true;
  }

  return { migrated, backfilledCount };
}

export function runV15AdditiveMigrations(db: ServerDBData): { migrated: boolean; version: string } {
  const now = new Date().toISOString();
  const v15Arrays: (keyof ServerDBData)[] = [
    'v15Assets',
    'v15AssetEvents',
    'v15InventoryItems',
    'v15StockMovements',
    'v15Suppliers',
    'v15ProcurementRequests',
    'v15PurchaseOrders',
    'v15GoodsReceipts',
    'v15StaffAttendanceLogs',
    'v15StaffLeaveRequests',
    'v15StaffReviews',
    'v15Facilities',
    'v15MaintenanceRequests',
    'v15MaintenancePlans',
    'v15UtilityReadings',
    'v15ServiceTickets',
    'v15ServiceRoutingRules',
    'v15KnowledgeDocuments',
    'v15DocumentVersions',
    'v15Committees',
    'v15Meetings',
    'v15StrategicPlans',
    'v15GovernanceDecisions',
    'v15SafeguardingCases',
    'v15RiskRegister',
    'v15IncidentReports',
    'v15Partnerships',
    'v15EmployerPlacements',
    'v15SponsorCommitments',
    'v15Integrations',
    'v15ApiCredentials',
    'v15Webhooks',
    'v15ApiUsageLogs',
    'v15ImportJobs',
    'v15DisasterRecoveryTests',
    'v15MigrationHistory',
  ];
  for (const field of v15Arrays) {
    if (!Array.isArray((db as any)[field])) {
      (db as any)[field] = [];
    }
  }
  const alreadyApplied =
    db.v15SchemaVersion === V15_ADDITIVE_VERSION &&
    (db.v15MigrationHistory || []).some((m: any) => m.version === V15_ADDITIVE_VERSION && m.status === 'APPLIED');
  if (!alreadyApplied) {
    db.v15SchemaVersion = V15_ADDITIVE_VERSION;
    db.v15MigrationHistory = db.v15MigrationHistory || [];
    db.v15MigrationHistory.unshift({
      id: `mig-v15-${Date.now()}`,
      version: V15_ADDITIVE_VERSION,
      name: 'v15_0_0_institutional_intelligence_and_enterprise_operations',
      appliedAt: now,
      status: 'APPLIED',
      reversible: true,
      details:
        'Initialized V15 enterprise collections (Assets/Inventory, Procurement/Suppliers, HR Lifecycle/Workload, Facilities/Utilities, Unified Service Desk, Governance/Risk/Safeguarding, Knowledge Docs, Partnerships, Developer API & Disaster Recovery Tests) additively without modifying V1-V14 records.',
    });
    return { migrated: true, version: V15_ADDITIVE_VERSION };
  }
  return { migrated: false, version: V15_ADDITIVE_VERSION };
}

export function rollbackV15AdditiveMigration(db: ServerDBData): { success: boolean; version: string; message: string } {
  db.v15MigrationHistory = db.v15MigrationHistory || [];
  const latest = db.v15MigrationHistory.find((m: any) => m.version === V15_ADDITIVE_VERSION && m.status === 'APPLIED');
  if (!latest) {
    return { success: false, version: V15_ADDITIVE_VERSION, message: 'No active V15 additive migration to roll back.' };
  }
  latest.status = 'ROLLED_BACK';
  latest.rolledBackAt = new Date().toISOString();
  db.v15SchemaVersion = V13_ADDITIVE_VERSION;
  return {
    success: true,
    version: V15_ADDITIVE_VERSION,
    message: `Safely rolled back V15 additive marker (${V15_ADDITIVE_VERSION} -> ${V13_ADDITIVE_VERSION}) without destroying existing V1-V15 records.`,
  };
}

export function runV16AdditiveMigrations(db: ServerDBData): { migrated: boolean; version: string } {
  const now = new Date().toISOString();
  const v16Arrays: (keyof ServerDBData)[] = [
    'v16CurriculumFrameworks',
    'v16CurriculumTopics',
    'v16WeeklyPlans',
    'v16LessonDeliveryLogs',
    'v16DigitalClassrooms',
    'v16ClassroomResources',
    'v16Assignments',
    'v16AssignmentSubmissions',
    'v16ClassDiscussions',
    'v16LearningProgress',
    'v16QuestionBank',
    'v16GeneratedPapers',
    'v16ExamSessions',
    'v16Rubrics',
    'v16ResultModerations',
    'v16OriginalityDeclarations',
    'v16IntegrityCases',
    'v16EarlyWarningRules',
    'v16EarlyWarningAlerts',
    'v16AiStudyPacks',
    'v16ProgressionEvaluations',
    'v16RemedialPlans',
    'v16AcademicProjects',
    'v16Credentials',
    'v16CredentialAuditLogs',
    'v16ClearanceRules',
    'v16GraduationClearances',
    'v16AlumniProfiles',
    'v16DestinationSurveys',
    'v16AlumniEvents',
    'v16MigrationHistory',
  ];
  for (const field of v16Arrays) {
    if (!Array.isArray((db as any)[field])) {
      (db as any)[field] = [];
    }
  }
  const alreadyApplied =
    db.v16SchemaVersion === V16_ADDITIVE_VERSION &&
    (db.v16MigrationHistory || []).some((m: any) => m.version === V16_ADDITIVE_VERSION && m.status === 'APPLIED');
  if (!alreadyApplied) {
    db.v16SchemaVersion = V16_ADDITIVE_VERSION;
    db.v16MigrationHistory = db.v16MigrationHistory || [];
    db.v16MigrationHistory.unshift({
      id: `mig-v16-${Date.now()}`,
      version: V16_ADDITIVE_VERSION,
      name: 'v16_0_0_learning_intelligence_assessment_credentials_and_outcomes',
      appliedAt: now,
      status: 'APPLIED',
      reversible: true,
      details:
        'Initialized V16 academic collections (Curriculum Intelligence, Digital Classrooms, Question Bank & Exam Moderation, Academic Integrity, AI Early Warnings, Progression & Research, Verified Credentials & QR Verification, Graduation Clearance, and Alumni Outcomes) additively without modifying V1-V15 records.',
    });
    return { migrated: true, version: V16_ADDITIVE_VERSION };
  }
  return { migrated: false, version: V16_ADDITIVE_VERSION };
}

export function rollbackV16AdditiveMigration(db: ServerDBData): { success: boolean; version: string; message: string } {
  db.v16MigrationHistory = db.v16MigrationHistory || [];
  const latest = db.v16MigrationHistory.find((m: any) => m.version === V16_ADDITIVE_VERSION && m.status === 'APPLIED');
  if (!latest) {
    return { success: false, version: V16_ADDITIVE_VERSION, message: 'No active V16 additive migration to roll back.' };
  }
  latest.status = 'ROLLED_BACK';
  latest.rolledBackAt = new Date().toISOString();
  db.v16SchemaVersion = V15_ADDITIVE_VERSION;
  return {
    success: true,
    version: V16_ADDITIVE_VERSION,
    message: `Safely rolled back V16 additive marker (${V16_ADDITIVE_VERSION} -> ${V15_ADDITIVE_VERSION}) without destroying existing V1-V16 records.`,
  };
}

function normalizeV17SectorCode(raw?: string | null): 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION' {
  const val = String(raw || '').trim().toUpperCase();
  if (val === 'PRIMARY' || val === 'NURSERY' || val === 'NURSERY_PRIMARY') return 'PRIMARY';
  if (val === 'HIGHER_EDUCATION' || val === 'HIGHER_EDUCATION_TVET' || val === 'HIGHER_ED' || val === 'TVET' || val === 'UNIVERSITY') {
    return 'HIGHER_EDUCATION';
  }
  return 'SECONDARY';
}

export function runV17AdditiveMigrations(db: ServerDBData): { migrated: boolean; version: string } {
  const now = new Date().toISOString();
  const v17Arrays: (keyof ServerDBData)[] = [
    'v17Institutions',
    'v17OnboardingDrafts',
    'v17Registrations',
    'v17SectorChangeRequests',
    'v17AmbiguousSectorFlags',
    'v17SectorMigrationLogs',
    'v17MigrationHistory',
  ];
  for (const field of v17Arrays) {
    if (!Array.isArray((db as any)[field])) {
      (db as any)[field] = [];
    }
  }

  // Safely migrate existing configured schoolProfile into v17Institutions without altering historical V1-V16 records
  if (db.schoolProfile && db.schoolProfile.id) {
    const profile = db.schoolProfile;
    const rawSector = profile.educationSector || db.settings?.educationSector || 'SECONDARY';
    const operatingSector = normalizeV17SectorCode(rawSector);
    const existingInst = (db.v17Institutions || []).find((i: any) => i.id === profile.id);

    if (!existingInst) {
      db.v17Institutions = db.v17Institutions || [];
      db.v17Institutions.push({
        id: profile.id,
        schoolName: profile.schoolName || profile.name || 'SchoolSoul OS Institution',
        countryCode: profile.countryCode || 'UG',
        country: profile.country || 'Uganda',
        operatingSector,
        educationSector: operatingSector,
        institutionSubType:
          profile.institutionSubType ||
          (operatingSector === 'PRIMARY'
            ? 'NURSERY_PRIMARY'
            : operatingSector === 'HIGHER_EDUCATION'
            ? 'UNIVERSITY'
            : 'O_AND_A_LEVEL'),
        academicPeriodSystem:
          profile.academicPeriodSystem || (operatingSector === 'HIGHER_EDUCATION' ? 'SEMESTERS' : 'TERMS'),
        gradingModel:
          profile.gradingModel ||
          (operatingSector === 'PRIMARY'
            ? 'PRIMARY_COMPETENCY_AND_PLE'
            : operatingSector === 'HIGHER_EDUCATION'
            ? 'HIGHER_ED_GPA_5_0'
            : 'UGANDA_UNEB_AND_CBC'),
        supportedSectors: [operatingSector],
        sectorLocked: true,
        registrationStatus: 'PROVISIONED_ACTIVE',
        verificationStatus: 'VERIFIED',
        trialStatus: 'LEGACY_ACTIVE',
        migratedFromVersion: db.v16SchemaVersion || db.schemaVersion || '2026.16.0',
        createdAt: profile.createdAt || now,
        updatedAt: now,
      });

      db.schoolProfile.sectorLocked = true;
      db.schoolProfile.educationSector = operatingSector;

      db.v17SectorMigrationLogs = db.v17SectorMigrationLogs || [];
      db.v17SectorMigrationLogs.unshift({
        id: `smig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        schoolId: profile.id,
        action: 'LEGACY_INSTITUTION_MIGRATED',
        previousSector: rawSector,
        newSector: operatingSector,
        actor: 'System Migration (2026.17.0)',
        details: `Migrated existing institution '${profile.schoolName || profile.id}' into locked single-sector registry (${operatingSector}) while preserving all ${(db.students || []).length} learner records.`,
        createdAt: now,
      });
    } else if (!existingInst.sectorLocked) {
      existingInst.sectorLocked = true;
      existingInst.operatingSector = normalizeV17SectorCode(existingInst.operatingSector || operatingSector);
      existingInst.supportedSectors = [existingInst.operatingSector];
      existingInst.updatedAt = now;
    }

    // Flag conflicting multi-sector indicators cleanly for authorized governance review (do not silently drop history)
    const rawType = String(profile.schoolType || '').trim();
    const rawSupported = Array.isArray(profile.supportedSectors) ? profile.supportedSectors : [];
    const hasConflict =
      /combined|k12|multi/i.test(rawType) ||
      rawSupported.length > 1 ||
      (rawSupported.length === 1 && normalizeV17SectorCode(rawSupported[0]) !== operatingSector);

    if (hasConflict) {
      const alreadyFlagged = (db.v17AmbiguousSectorFlags || []).some(
        (f: any) => f.schoolId === profile.id && f.status === 'OPEN_REVIEW'
      );
      if (!alreadyFlagged) {
        db.v17AmbiguousSectorFlags = db.v17AmbiguousSectorFlags || [];
        db.v17AmbiguousSectorFlags.unshift({
          id: `sflag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          schoolId: profile.id,
          schoolName: profile.schoolName || profile.name || profile.id,
          lockedOperatingSector: operatingSector,
          legacySchoolType: rawType || 'Unspecified',
          legacySupportedSectors: rawSupported,
          status: 'OPEN_REVIEW',
          reason: `Legacy profile contains multi-sector indicator ('${rawType || rawSupported.join(', ')}') alongside operating sector '${operatingSector}'. Institution is safely locked to '${operatingSector}' pending authorized review.`,
          flaggedAt: now,
        });
      }
    }
  }

  const alreadyApplied =
    db.v17SchemaVersion === V17_ADDITIVE_VERSION &&
    (db.v17MigrationHistory || []).some((m: any) => m.version === V17_ADDITIVE_VERSION && m.status === 'APPLIED');
  if (!alreadyApplied) {
    db.v17SchemaVersion = V17_ADDITIVE_VERSION;
    db.v17MigrationHistory = db.v17MigrationHistory || [];
    db.v17MigrationHistory.unshift({
      id: `mig-v17-${Date.now()}`,
      version: V17_ADDITIVE_VERSION,
      name: 'v17_0_0_three_sector_onboarding_and_dedicated_environments',
      appliedAt: now,
      status: 'APPLIED',
      reversible: true,
      details:
        'Initialized V17 Three-Sector Onboarding, Institution Registration, Authoritative Sector Locking, Ambiguous Migration Review Flags, and Governed Sector-Change Requests additively while preserving all V1-V16 records.',
    });
    return { migrated: true, version: V17_ADDITIVE_VERSION };
  }
  return { migrated: false, version: V17_ADDITIVE_VERSION };
}

export function rollbackV17AdditiveMigration(db: ServerDBData): { success: boolean; version: string; message: string } {
  db.v17MigrationHistory = db.v17MigrationHistory || [];
  const latest = db.v17MigrationHistory.find((m: any) => m.version === V17_ADDITIVE_VERSION && m.status === 'APPLIED');
  if (!latest) {
    return { success: false, version: V17_ADDITIVE_VERSION, message: 'No active V17 additive migration to roll back.' };
  }
  latest.status = 'ROLLED_BACK';
  latest.rolledBackAt = new Date().toISOString();
  db.v17SchemaVersion = V16_ADDITIVE_VERSION;
  return {
    success: true,
    version: V17_ADDITIVE_VERSION,
    message: `Safely rolled back V17 additive marker (${V17_ADDITIVE_VERSION} -> ${V16_ADDITIVE_VERSION}) without destroying existing V1-V17 records.`,
  };
}

export function runV18AdditiveMigrations(db: ServerDBData): { migrated: boolean; version: string } {
  const now = new Date().toISOString();
  const v18Arrays: (keyof ServerDBData)[] = [
    'v18NetworkProfiles',
    'v18PartnerProfiles',
    'v18PartnershipInvitations',
    'v18CollaborationSpaces',
    'v18CollaborationActivities',
    'v18NetworkMessages',
    'v18NetworkAuditLogs',
    'v18EducationGroups',
    'v18GroupMemberships',
    'v18GroupRoleAssignments',
    'v18OversightDisputes',
    'v18OversightAccessLogs',
    'v18OpportunityPrograms',
    'v18OpportunityApplications',
    'v18OpportunityDisbursements',
    'v18EconomicSkillSignals',
    'v18TransferPackages',
    'v18AuthorityProfiles',
    'v18AuthoritySubmissions',
    'v18InteropSchemas',
    'v18InteropImportJobs',
    'v18BenchmarkSnapshots',
    'v18MigrationHistory',
  ];
  for (const field of v18Arrays) {
    if (!Array.isArray((db as any)[field])) {
      (db as any)[field] = [];
    }
  }

  // Non-destructively ensure primary institution has a safe private/network profile stub if none exists yet
  if (db.schoolProfile?.id) {
    const inst = (db.v17Institutions || []).find((i: any) => i.id === db.schoolProfile.id) || db.schoolProfile;
    const hasNetProfile = (db.v18NetworkProfiles || []).some((p: any) => p.schoolId === db.schoolProfile.id);
    if (!hasNetProfile) {
      db.v18NetworkProfiles!.push({
        id: `netprof-${db.schoolProfile.id}`,
        schoolId: db.schoolProfile.id,
        institutionName: inst.schoolName || db.schoolProfile.schoolName || db.schoolProfile.name || 'Registered Institution',
        operatingSector: inst.operatingSector || db.schoolProfile.educationSector || 'SECONDARY',
        institutionSubType: inst.institutionSubType || db.schoolProfile.institutionSubType || 'O_AND_A_LEVEL',
        countryCode: inst.countryCode || db.schoolProfile.countryCode || 'UG',
        country: inst.country || db.schoolProfile.country || 'Uganda',
        region: inst.region || db.schoolProfile.region || '',
        district: inst.district || db.schoolProfile.district || '',
        summary: db.schoolProfile.schoolMotto || 'Accredited educational institution on SchoolSoul OS.',
        profileVisibility: 'network',
        fieldVisibility: {
          contact: 'network',
          summary: 'public',
          programmes: 'public',
          enrollmentStats: 'private',
          coordinates: 'private',
        },
        verificationStatus: inst.verificationStatus === 'VERIFIED' ? 'VERIFIED' : 'UNVERIFIED',
        verifiedBadgeAuthority: inst.verificationStatus === 'VERIFIED' ? 'Institution Registry' : undefined,
        verifiedCoordinates: null,
        programmesSummary: [],
        discoverableOnPublicMap: false,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  // Seed default provider-independent National Authority Profiles if empty
  if ((db.v18AuthorityProfiles || []).length === 0) {
    db.v18AuthorityProfiles = [
      {
        id: 'auth-ug-moes-emis',
        countryCode: 'UG',
        countryName: 'Uganda',
        authorityName: 'Ministry of Education and Sports (MoES EMIS)',
        authorityCode: 'UG-MOES-EMIS',
        supportedSectors: ['PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION'],
        submissionMode: 'EXPORT_ONLY',
        apiConfigured: false,
        requiredFields: ['institutionName', 'operatingSector', 'totalLearners', 'genderDisaggregation', 'staffCount', 'attendanceRatePercent'],
        schemaVersion: 'UG-EMIS-2026.1',
        createdAt: now,
      },
      {
        id: 'auth-ug-uneb',
        countryCode: 'UG',
        countryName: 'Uganda',
        authorityName: 'Uganda National Examinations Board (UNEB)',
        authorityCode: 'UG-UNEB',
        supportedSectors: ['PRIMARY', 'SECONDARY'],
        submissionMode: 'EXPORT_ONLY',
        apiConfigured: false,
        requiredFields: ['institutionName', 'operatingSector', 'candidateCohortCount', 'subjectOfferingsCount'],
        schemaVersion: 'UG-UNEB-2026.1',
        createdAt: now,
      },
      {
        id: 'auth-ug-nche-uvtab',
        countryCode: 'UG',
        countryName: 'Uganda',
        authorityName: 'NCHE & UVTAB Higher Ed / TVET Authority',
        authorityCode: 'UG-NCHE-UVTAB',
        supportedSectors: ['HIGHER_EDUCATION'],
        submissionMode: 'EXPORT_ONLY',
        apiConfigured: false,
        requiredFields: ['institutionName', 'programmesCount', 'totalLearners', 'creditSystem'],
        schemaVersion: 'UG-NCHE-2026.1',
        createdAt: now,
      },
      {
        id: 'auth-ke-nemis',
        countryCode: 'KE',
        countryName: 'Kenya',
        authorityName: 'Kenya National Education Management Information System (NEMIS)',
        authorityCode: 'KE-NEMIS',
        supportedSectors: ['PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION'],
        submissionMode: 'EXPORT_ONLY',
        apiConfigured: false,
        requiredFields: ['institutionName', 'operatingSector', 'totalLearners', 'staffCount'],
        schemaVersion: 'KE-NEMIS-2026.1',
        createdAt: now,
      },
    ];
  }

  // Seed versioned Interoperability Schemas across sectors if empty
  if ((db.v18InteropSchemas || []).length === 0) {
    db.v18InteropSchemas = [
      {
        id: 'schema-ug-primary-v1',
        schemaCode: 'SS-INTEROP-UG-PRIMARY-V1',
        version: '1.0.0',
        countryCode: 'UG',
        sector: 'PRIMARY',
        title: 'Uganda Primary (P1-P7 & PLE) Competency & Enrollment Schema',
        gradeScale: ['D1', 'D2', 'C3', 'C4', 'C5', 'C6', 'P7', 'P8', 'F9', 'COMPETENT'],
        requiredFields: ['studentCode', 'fullName', 'classLevel', 'academicYear', 'attendanceRate'],
        status: 'ACTIVE',
        createdAt: now,
      },
      {
        id: 'schema-ug-secondary-v1',
        schemaCode: 'SS-INTEROP-UG-SEC-V1',
        version: '1.0.0',
        countryCode: 'UG',
        sector: 'SECONDARY',
        title: 'Uganda Secondary (S1-S6 CBC & UNEB UCE/UACE) Schema',
        gradeScale: ['Level 3 (Outstanding)', 'Level 2 (Satisfactory)', 'Level 1 (Basic)', 'A', 'B', 'C', 'D', 'E', 'O', 'F'],
        requiredFields: ['studentCode', 'fullName', 'classLevel', 'subjects', 'academicYear'],
        status: 'ACTIVE',
        createdAt: now,
      },
      {
        id: 'schema-he-tvet-v1',
        schemaCode: 'SS-INTEROP-HE-TVET-V1',
        version: '1.0.0',
        countryCode: 'INTL',
        sector: 'HIGHER_EDUCATION',
        title: 'Higher Education & TVET Credit Unit / ECTS & Competency Transcript Schema',
        gradeScale: ['5.0-GPA', 'ECTS-A..F', 'COMPETENT/NYC'],
        requiredFields: ['studentCode', 'fullName', 'programmeCode', 'creditUnitsCompleted', 'cgpaOrStanding'],
        status: 'ACTIVE',
        createdAt: now,
      },
    ];
  }

  const alreadyApplied =
    db.v18SchemaVersion === V18_ADDITIVE_VERSION &&
    (db.v18MigrationHistory || []).some((m: any) => m.version === V18_ADDITIVE_VERSION && m.status === 'APPLIED');
  if (!alreadyApplied) {
    db.v18SchemaVersion = V18_ADDITIVE_VERSION;
    db.v18MigrationHistory = db.v18MigrationHistory || [];
    db.v18MigrationHistory.unshift({
      id: `mig-v18-${Date.now()}`,
      version: V18_ADDITIVE_VERSION,
      name: 'v18_0_0_global_education_network_groups_and_interoperability',
      appliedAt: now,
      status: 'APPLIED',
      reversible: true,
      details:
        'Initialized V18 Global Education Network, Verified Partner Registry, Multi-Institution Group Governance, Opportunities Exchange Extension, Consent-Gated Student Mobility Portability, National Authority Reporting, Interoperability Schemas, and Privacy-Preserving Benchmarking additively while preserving all V1-V17 records.',
    });
    return { migrated: true, version: V18_ADDITIVE_VERSION };
  }
  return { migrated: false, version: V18_ADDITIVE_VERSION };
}

export function rollbackV18AdditiveMigration(db: ServerDBData): { success: boolean; version: string; message: string } {
  db.v18MigrationHistory = db.v18MigrationHistory || [];
  const latest = db.v18MigrationHistory.find((m: any) => m.version === V18_ADDITIVE_VERSION && m.status === 'APPLIED');
  if (!latest) {
    return { success: false, version: V18_ADDITIVE_VERSION, message: 'No active V18 additive migration to roll back.' };
  }
  latest.status = 'ROLLED_BACK';
  latest.rolledBackAt = new Date().toISOString();
  db.v18SchemaVersion = V17_ADDITIVE_VERSION;
  return {
    success: true,
    version: V18_ADDITIVE_VERSION,
    message: `Safely rolled back V18 additive marker (${V18_ADDITIVE_VERSION} -> ${V17_ADDITIVE_VERSION}) without destroying existing V1-V18 records.`,
  };
}

export function runV19AdditiveMigrations(db: ServerDBData): { migrated: boolean; version: string } {
  const now = new Date().toISOString();
  const v19Arrays: (keyof ServerDBData)[] = [
    'v19CountryPacks',
    'v19SchoolCountryConfigs',
    'v19LanguagePacks',
    'v19UserLanguagePreferences',
    'v19QualificationFrameworks',
    'v19QualificationMappings',
    'v19InternationalMobilityCases',
    'v19InstitutionVerifications',
    'v19ExchangeRates',
    'v19MultiCurrencyInvoices',
    'v19AuthorityAdapters',
    'v19AuthoritySubmissions',
    'v19GlobalAuditLogs',
    'v19MigrationHistory',
  ];
  for (const field of v19Arrays) {
    if (!Array.isArray((db as any)[field])) {
      (db as any)[field] = [];
    }
  }

  if ((db.v19CountryPacks || []).length === 0) {
    db.v19CountryPacks = buildV19CountryPackRecords(now);
  }
  if ((db.v19LanguagePacks || []).length === 0) {
    db.v19LanguagePacks = buildV19LanguagePacks(now);
  }
  if ((db.v19QualificationFrameworks || []).length === 0) {
    db.v19QualificationFrameworks = buildV19QualificationFrameworks(now);
  }
  if ((db.v19AuthorityAdapters || []).length === 0) {
    db.v19AuthorityAdapters = buildV19AuthorityAdapters(now);
  }
  if ((db.v19ExchangeRates || []).length === 0) {
    db.v19ExchangeRates = buildV19ExchangeRates(now);
  }

  // Non-destructively assign approved country configuration & verification record for existing active institutions
  const knownInsts = [
    ...(db.v17Institutions || []),
    ...(db.schoolProfile?.id && !(db.v17Institutions || []).some((i: any) => i.id === db.schoolProfile.id)
      ? [db.schoolProfile]
      : []),
  ];
  for (const inst of knownInsts) {
    if (!inst?.id) continue;
    const countryCode = String(inst.countryCode || 'UG').toUpperCase();
    const pack = (db.v19CountryPacks || []).find((p: any) => p.countryCode === countryCode) || db.v19CountryPacks![0];
    if (!(db.v19SchoolCountryConfigs || []).some((c: any) => c.schoolId === inst.id)) {
      db.v19SchoolCountryConfigs!.push({
        id: `scc-${inst.id}`,
        schoolId: inst.id,
        countryCode: pack?.countryCode || countryCode,
        countryPackId: pack?.id || `v19-cpack-${countryCode}`,
        countryPackVersion: pack?.version || V19_ADDITIVE_VERSION,
        operatingSector: inst.operatingSector || inst.educationSector || 'SECONDARY',
        sectorLocked: true,
        preferredLanguage: inst.preferredLanguage || pack?.defaultLanguageCode || 'en',
        supportedLanguages: pack?.supportedLanguages?.map((l: any) => l.code) || [pack?.defaultLanguageCode || 'en', 'en'],
        currencyCode: inst.currency || pack?.currency?.code || 'UGX',
        acceptedCurrencies: Array.from(new Set([inst.currency || pack?.currency?.code || 'UGX', 'USD'])),
        timeZone: inst.timeZone || pack?.timeZone || 'Africa/Kampala',
        calendarSystem: pack?.calendar?.academicPeriodSystem || 'TERMS',
        primaryCurriculumId: pack?.availableCurricula?.[0]?.id || '',
        activeGradingSystemId: pack?.gradingSystems?.[0]?.id || '',
        dataResidencyRegion: pack?.dataPrivacyPolicy?.region || 'AFRICA_EAST_CONFIGURABLE',
        retentionDays: pack?.dataPrivacyPolicy?.retentionDays || 2555,
        requiresRegulatoryConfirmation: pack?.approvalStatus !== 'REFERENCE_ENVIRONMENT',
        createdAt: now,
        updatedAt: now,
        updatedBy: 'V19 Migration Baseline',
      });
    }
    if (!(db.v19InstitutionVerifications || []).some((v: any) => v.schoolId === inst.id)) {
      const initStatus = inst.verificationStatus === 'VERIFIED' ? 'VERIFIED' : 'UNVERIFIED';
      db.v19InstitutionVerifications!.push({
        id: `vfy-${inst.id}`,
        schoolId: inst.id,
        schoolName: inst.schoolName || inst.name || 'Registered Institution',
        countryCode: pack?.countryCode || countryCode,
        operatingSector: inst.operatingSector || inst.educationSector || 'SECONDARY',
        status: initStatus,
        reviewMethod: 'DOCUMENT_BASED_REVIEW',
        schoolSoulNetworkVerified: initStatus === 'VERIFIED',
        officialGovernmentAccreditation: 'NOT_VERIFIED_EXTERNALLY',
        accreditationDisclaimer:
          'SchoolSoul Network Verification confirms institutional portal identity via document review and NEVER replaces Official Government Accreditation.',
        documents: [],
        history: [
          {
            status: initStatus,
            actor: 'V19 Migration Baseline',
            note: 'Initialized global verification lifecycle record without altering existing tenant status.',
            timestamp: now,
          },
        ],
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  const alreadyApplied =
    db.v19SchemaVersion === V19_ADDITIVE_VERSION &&
    (db.v19MigrationHistory || []).some((m: any) => m.version === V19_ADDITIVE_VERSION && m.status === 'APPLIED');
  if (!alreadyApplied) {
    db.v19SchemaVersion = V19_ADDITIVE_VERSION;
    db.v19MigrationHistory = db.v19MigrationHistory || [];
    db.v19MigrationHistory.unshift({
      id: `mig-v19-${Date.now()}`,
      version: V19_ADDITIVE_VERSION,
      name: 'v19_0_0_continental_and_global_education_operating_framework',
      appliedAt: now,
      status: 'APPLIED',
      reversible: true,
      details:
        'Initialized V19 Multi-Country Packs (12 packs), Multilingual Localization (5 core packs + RTL), Qualification Frameworks (ACQF/EAC/National/ISCED), Cross-Border Mobility 2.0, Institutional Verification Lifecycle, Multi-Currency FX Ledger, and Authority Adapters additively while preserving 100% of V1-V18 data and sector locks.',
    });
    return { migrated: true, version: V19_ADDITIVE_VERSION };
  }
  return { migrated: false, version: V19_ADDITIVE_VERSION };
}

export function rollbackV19AdditiveMigration(db: ServerDBData): { success: boolean; version: string; message: string } {
  db.v19MigrationHistory = db.v19MigrationHistory || [];
  const latest = db.v19MigrationHistory.find((m: any) => m.version === V19_ADDITIVE_VERSION && m.status === 'APPLIED');
  if (!latest) {
    return { success: false, version: V19_ADDITIVE_VERSION, message: 'No active V19 additive migration to roll back.' };
  }
  latest.status = 'ROLLED_BACK';
  latest.rolledBackAt = new Date().toISOString();
  db.v19SchemaVersion = V18_ADDITIVE_VERSION;
  return {
    success: true,
    version: V19_ADDITIVE_VERSION,
    message: `Safely rolled back V19 additive marker (${V19_ADDITIVE_VERSION} -> ${V18_ADDITIVE_VERSION}) without destroying existing V1-V19 records.`,
  };
}

export function runV13AdditiveMigrations(db: ServerDBData): { migrated: boolean; version: string } {
  const now = new Date().toISOString();
  const v13Arrays: (keyof ServerDBData)[] = [
    'guardianPickups',
    'sickBayVisits',
    'nurseryCompetencies',
    'dormitories',
    'bedAllocations',
    'exeatPasses',
    'tvetWorkshopAssets',
    'tvetToolCheckouts',
    'v13MigrationHistory',
  ];
  for (const field of v13Arrays) {
    if (!Array.isArray((db as any)[field])) {
      (db as any)[field] = [];
    }
  }
  const alreadyApplied =
    db.v13SchemaVersion === V13_ADDITIVE_VERSION &&
    (db.v13MigrationHistory || []).some((m: any) => m.version === V13_ADDITIVE_VERSION && m.status === 'APPLIED');
  if (!alreadyApplied) {
    db.v13SchemaVersion = V13_ADDITIVE_VERSION;
    db.v13MigrationHistory = db.v13MigrationHistory || [];
    db.v13MigrationHistory.unshift({
      id: `mig-v13-${Date.now()}`,
      version: V13_ADDITIVE_VERSION,
      name: 'v13_0_0_three_sector_operations_and_security',
      appliedAt: now,
      status: 'APPLIED',
      reversible: true,
      details:
        'Initialized V13 Primary (guardian pickups, sick-bay welfare, nursery competencies), Secondary (dormitories, bed allocations, exeat passes), and Higher-Ed/TVET (workshop assets, tool checkouts, supervisor logbooks, multi-intake admissions) collections additively.',
    });
    return { migrated: true, version: V13_ADDITIVE_VERSION };
  }
  return { migrated: false, version: V13_ADDITIVE_VERSION };
}

export function rollbackV13AdditiveMigration(db: ServerDBData): { success: boolean; version: string; message: string } {
  db.v13MigrationHistory = db.v13MigrationHistory || [];
  const latest = db.v13MigrationHistory.find((m: any) => m.version === V13_ADDITIVE_VERSION && m.status === 'APPLIED');
  if (!latest) {
    return { success: false, version: V13_ADDITIVE_VERSION, message: 'No active V13 additive migration to roll back.' };
  }
  latest.status = 'ROLLED_BACK';
  latest.rolledBackAt = new Date().toISOString();
  db.v13SchemaVersion = CURRENT_SCHEMA_VERSION;
  return {
    success: true,
    version: V13_ADDITIVE_VERSION,
    message: `Safely rolled back V13 additive marker (${V13_ADDITIVE_VERSION} -> ${CURRENT_SCHEMA_VERSION}) without destroying existing V1-V13 records.`,
  };
}

/**
 * Reversible down-migration marker for latest applied schema migration (preserves all live data safely).
 */
export function rollbackLastMigration(db: ServerDBData): { success: boolean; rolledBackVersion?: string; message: string } {
  db.migrationHistory = db.migrationHistory || [];
  const latestApplied = db.migrationHistory.find((m: any) => m.status === 'APPLIED');
  if (!latestApplied) {
    return { success: false, message: 'No applied migration found to roll back.' };
  }
  latestApplied.status = 'ROLLED_BACK';
  latestApplied.rolledBackAt = new Date().toISOString();
  db.schemaVersion =
    latestApplied.version === '2026.9.0'
      ? '2026.8.0'
      : latestApplied.version === '2026.8.0'
      ? '2026.7.0'
      : '2026.6.0';
  return {
    success: true,
    rolledBackVersion: latestApplied.version,
    message: `Safely marked migration ${latestApplied.version} as ROLLED_BACK without destroying user or student records.`,
  };
}

