/**
 * SchoolSoul OS — V20.0 Dedicated Synthetic Demo Tenant & Core Operations Baseline
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Additive, idempotent, reversible migration that seeds an isolated DEMO tenant
 * (`demo-tenant-v20`) with internally consistent synthetic data so the Interactive
 * Demo and end-to-end workflows operate against real backend records without ever
 * touching production school data (e.g. St. Jude real baseline).
 */

import type { ServerDBData } from './store';

export const V20_ADDITIVE_VERSION = '2026.20.0';
export const DEMO_TENANT_ID = 'demo-tenant-v20';
export const DEMO_SCHOOL_NAME = 'St. Jude International Academy (DEMO)';

export interface DemoPersonaDefinition {
  key:
    | 'headteacher'
    | 'administrator'
    | 'teacher'
    | 'class-teacher'
    | 'bursar'
    | 'accountant'
    | 'registrar'
    | 'parent'
    | 'student';
  userId: string;
  username: string;
  label: string;
  roleName: string;
  fullName: string;
  title: string;
  badge: string;
  email: string;
  phone: string;
  avatarInitials: string;
  themeColor: string;
  focus: string;
  defaultView: string;
  employeeNumber: string;
}

export const V20_DEMO_PERSONAS: DemoPersonaDefinition[] = [
  {
    key: 'headteacher',
    userId: 'demo-usr-headteacher',
    username: 'demo.headteacher',
    label: 'Headteacher',
    roleName: 'Headteacher',
    fullName: 'Dr. Sarah Namubiru',
    title: 'Headteacher & Executive Director (DEMO)',
    badge: 'Executive',
    email: 'headteacher@demo.schoolsoul.local',
    phone: '+256 772 100 200',
    avatarInitials: 'SN',
    themeColor: 'blue',
    focus: 'School overview, approvals, rules governance, safeguarding oversight',
    defaultView: 'dashboard',
    employeeNumber: 'DEMO-EMP-001',
  },
  {
    key: 'administrator',
    userId: 'demo-usr-administrator',
    username: 'demo.admin',
    label: 'Administrator',
    roleName: 'Administrator',
    fullName: 'Mr. Daniel Mukasa',
    title: 'System & School Administrator (DEMO)',
    badge: 'Operations',
    email: 'admin@demo.schoolsoul.local',
    phone: '+256 772 100 201',
    avatarInitials: 'DM',
    themeColor: 'indigo',
    focus: 'Classes, subjects, timetables, staff responsibilities, settings',
    defaultView: 'dashboard',
    employeeNumber: 'DEMO-EMP-002',
  },
  {
    key: 'teacher',
    userId: 'demo-usr-teacher',
    username: 'demo.teacher',
    label: 'Teacher',
    roleName: 'Teacher',
    fullName: 'Mr. Patrick Okello',
    title: 'Subject Teacher — Mathematics & Physics (DEMO)',
    badge: 'Teaching',
    email: 'teacher@demo.schoolsoul.local',
    phone: '+256 701 445 678',
    avatarInitials: 'PO',
    themeColor: 'emerald',
    focus: 'Attendance marking, lessons, assessments, mark sheets',
    defaultView: 'teacher-gradebook',
    employeeNumber: 'DEMO-EMP-003',
  },
  {
    key: 'class-teacher',
    userId: 'demo-usr-class-teacher',
    username: 'demo.classteacher',
    label: 'Class Teacher',
    roleName: 'Class Teacher',
    fullName: 'Mrs. Stella Babirye',
    title: 'Class Teacher — S.2 East (DEMO)',
    badge: 'Pastoral',
    email: 'classteacher@demo.schoolsoul.local',
    phone: '+256 702 334 890',
    avatarInitials: 'SB',
    themeColor: 'teal',
    focus: 'Class registers, daily attendance, student welfare, report comments',
    defaultView: 'student-attendance',
    employeeNumber: 'DEMO-EMP-004',
  },
  {
    key: 'bursar',
    userId: 'demo-usr-bursar',
    username: 'demo.bursar',
    label: 'Bursar',
    roleName: 'Bursar',
    fullName: 'Ms. Florence Kyomugisha',
    title: 'School Bursar (DEMO)',
    badge: 'Fees',
    email: 'bursar@demo.schoolsoul.local',
    phone: '+256 782 990 112',
    avatarInitials: 'FK',
    themeColor: 'amber',
    focus: 'Fee structures, student invoices, demo payments, receipts',
    defaultView: 'student-fee-accounts',
    employeeNumber: 'DEMO-EMP-005',
  },
  {
    key: 'accountant',
    userId: 'demo-usr-accountant',
    username: 'demo.accountant',
    label: 'Accountant',
    roleName: 'Accountant',
    fullName: 'Mr. Ronald Ssekandi',
    title: 'School Accountant (DEMO)',
    badge: 'Accounts',
    email: 'accountant@demo.schoolsoul.local',
    phone: '+256 783 221 045',
    avatarInitials: 'RS',
    themeColor: 'orange',
    focus: 'Financial reports, daily collections, outstanding balances, reconciliations',
    defaultView: 'financial-reports',
    employeeNumber: 'DEMO-EMP-006',
  },
  {
    key: 'registrar',
    userId: 'demo-usr-registrar',
    username: 'demo.registrar',
    label: 'Registrar',
    roleName: 'Registrar',
    fullName: 'Ms. Irene Nabukeera',
    title: 'Admissions & Academic Registrar (DEMO)',
    badge: 'Records',
    email: 'registrar@demo.schoolsoul.local',
    phone: '+256 752 889 102',
    avatarInitials: 'IN',
    themeColor: 'violet',
    focus: 'Student registration, parent linking, class lists, transfers',
    defaultView: 'admissions',
    employeeNumber: 'DEMO-EMP-007',
  },
  {
    key: 'parent',
    userId: 'demo-usr-parent',
    username: 'demo.parent',
    label: 'Parent',
    roleName: 'Parent',
    fullName: 'Mrs. Grace Nakato',
    title: 'Parent — Samuel & Amina Kateregga (DEMO)',
    badge: 'Family',
    email: 'parent@demo.schoolsoul.local',
    phone: '+256 776 554 321',
    avatarInitials: 'GN',
    themeColor: 'purple',
    focus: 'Linked children, attendance, results, fee balances, receipts',
    defaultView: 'parent-portal',
    employeeNumber: 'DEMO-PAR-001',
  },
  {
    key: 'student',
    userId: 'demo-usr-student',
    username: 'demo.student',
    label: 'Student',
    roleName: 'Student',
    fullName: 'Samuel Kateregga',
    title: 'Student — S.2 East (DEMO)',
    badge: 'Learner',
    email: 'student@demo.schoolsoul.local',
    phone: '+256 750 332 110',
    avatarInitials: 'SK',
    themeColor: 'cyan',
    focus: 'My subjects, timetable, attendance, results, assignments',
    defaultView: 'student-portal',
    employeeNumber: 'DEMO-STU-001',
  },
];

// Deterministic synthetic name pools (realistic, clearly synthetic)
const FIRST_NAMES_M = [
  'Samuel', 'Brian', 'David', 'Isaac', 'Joshua', 'Allan', 'Peter', 'Moses', 'Timothy', 'Noah',
  'Emmanuel', 'Daniel', 'Caleb', 'Joel', 'Elijah', 'Andrew', 'Ivan', 'Martin', 'Francis', 'Paul',
  'Kenneth', 'George', 'Henry', 'Stephen', 'Robert', 'James', 'Joseph', 'Simon', 'Mark', 'Luke',
];
const FIRST_NAMES_F = [
  'Amina', 'Joan', 'Faith', 'Grace', 'Esther', 'Ruth', 'Sarah', 'Rebecca', 'Hannah', 'Miriam',
  'Gloria', 'Patricia', 'Lydia', 'Joyce', 'Brenda', 'Sharon', 'Beatrice', 'Agnes', 'Claire', 'Evelyn',
  'Martha', 'Diana', 'Florence', 'Doreen', 'Carol', 'Janet', 'Betty', 'Winnie', 'Sandra', 'Priscilla',
];
const LAST_NAMES = [
  'Kateregga', 'Nabatanzi', 'Mukasa', 'Atuhaire', 'Ochieng', 'Tumusiime', 'Kato', 'Okello', 'Babirye', 'Ssemwanga',
  'Wasswa', 'Kiwanuka', 'Namukasa', 'Lubega', 'Kyomugisha', 'Byaruhanga', 'Kigozi', 'Opio', 'Nsubuga', 'Achieng',
  'Mbabazi', 'Nankya', 'Ssekandi', 'Turyahikayo', 'Busingye', 'Otieno', 'Kabagambe', 'Nakalema', 'Lule', 'Ouma',
];

function computeGrade(score: number, isALevel: boolean): { grade: string; points: number } {
  if (isALevel) {
    if (score >= 80) return { grade: 'A', points: 6 };
    if (score >= 70) return { grade: 'B', points: 5 };
    if (score >= 60) return { grade: 'C', points: 4 };
    if (score >= 50) return { grade: 'D', points: 3 };
    if (score >= 45) return { grade: 'E', points: 2 };
    if (score >= 35) return { grade: 'O', points: 1 };
    return { grade: 'F', points: 0 };
  }
  if (score >= 80) return { grade: 'D1', points: 1 };
  if (score >= 75) return { grade: 'D2', points: 2 };
  if (score >= 65) return { grade: 'C3', points: 3 };
  if (score >= 60) return { grade: 'C4', points: 4 };
  if (score >= 55) return { grade: 'C5', points: 5 };
  if (score >= 50) return { grade: 'C6', points: 6 };
  if (score >= 45) return { grade: 'P7', points: 7 };
  if (score >= 35) return { grade: 'P8', points: 8 };
  return { grade: 'F9', points: 9 };
}

function purgeDemoTenantRecords(db: any) {
  const isDemo = (rec: any) => rec && (rec.schoolId === DEMO_TENANT_ID || rec.id === DEMO_TENANT_ID);

  const arrayKeys = [
    'v17Institutions',
    'institutionalRulesConfig',
    'users',
    'staff',
    'staffResponsibilities',
    'staffResponsibilityHistory',
    'academicYears',
    'academicTerms',
    'academicDepartments',
    'schoolClasses',
    'academicStreams',
    'subjects',
    'subjectEnrolments',
    'aLevelCombinations',
    'combinationEnrolments',
    'students',
    'guardians',
    'studentAttendance',
    'calendarEvents',
    'timetableSlots',
    'feeStructures',
    'studentFeeAccounts',
    'paymentRecords',
    'feeReceipts',
    'assessments',
    'markSheets',
    'studentMarks',
    'reportCards',
    'reportTemplates',
    'schoolRegulations',
    'regulationAcknowledgements',
    'regulationHistory',
    'v15SafeguardingCases',
    'communityAnnouncements',
    'v19SchoolCountryConfigs',
    'v19InstitutionVerifications',
  ];

  for (const key of arrayKeys) {
    if (Array.isArray(db[key])) {
      db[key] = db[key].filter((item: any) => !isDemo(item));
    }
  }
}

export function seedV20DemoTenant(db: ServerDBData, forceReset = false): {
  seeded: boolean;
  demoCounts: Record<string, number>;
} {
  const anyDb = db as any;
  const alreadyExists =
    Array.isArray(anyDb.v17Institutions) &&
    anyDb.v17Institutions.some((i: any) => i.id === DEMO_TENANT_ID && i.demoRevision === 2) &&
    Array.isArray(anyDb.students) &&
    anyDb.students.filter((s: any) => s.schoolId === DEMO_TENANT_ID).length >= 300;

  if (alreadyExists && !forceReset) {
    return {
      seeded: false,
      demoCounts: computeDemoCounts(db),
    };
  }

  // Only purge DEMO tenant records; NEVER touch St. Jude real baseline or any other tenant
  purgeDemoTenantRecords(anyDb);

  const now = new Date().toISOString();
  const ensureArr = (k: string) => {
    if (!Array.isArray(anyDb[k])) anyDb[k] = [];
    return anyDb[k];
  };

  // 1. Demo Institution in V17 Registry (SECONDARY, sectorLocked: true, isDemo: true)
  ensureArr('v17Institutions').push({
    id: DEMO_TENANT_ID,
    institutionName: DEMO_SCHOOL_NAME,
    name: DEMO_SCHOOL_NAME,
    operatingSector: 'SECONDARY',
    educationSector: 'SECONDARY',
    subType: 'COMBINED_SECONDARY',
    sectorLocked: true,
    isDemo: true,
    demoRevision: 2,
    status: 'ACTIVE',
    countryCode: 'UG',
    primaryLanguage: 'en',
    currency: 'UGX',
    district: 'Wakiso (Synthetic Demo)',
    motto: 'Excellence Through Integrity — Interactive Demo',
    createdAt: now,
    updatedAt: now,
  });

  ensureArr('institutionalRulesConfig').push({
    id: 'rules-demo-v20',
    schoolId: DEMO_TENANT_ID,
    isDemo: true,
    educationSector: 'SECONDARY',
    gradingModel: 'UNEB_O_AND_A_LEVEL',
    periodSystem: 'TERMS',
    creditUnitLabel: 'Subject',
    allowALevelCombinations: true,
    updatedAt: now,
  });

  ensureArr('v19SchoolCountryConfigs').push({
    id: 'v19-cfg-demo-v20',
    schoolId: DEMO_TENANT_ID,
    isDemo: true,
    countryCode: 'UG',
    packVersion: '2026.19.0',
    defaultLanguage: 'en',
    primaryCurrency: 'UGX',
    timeZone: 'Africa/Kampala',
    direction: 'ltr',
    dataRetentionDays: 2555,
    operatingSector: 'SECONDARY',
    sectorLocked: true,
    updatedAt: now,
  });

  ensureArr('v19InstitutionVerifications').push({
    id: 'v19-ver-demo-v20',
    schoolId: DEMO_TENANT_ID,
    isDemo: true,
    institutionName: DEMO_SCHOOL_NAME,
    countryCode: 'UG',
    operatingSector: 'SECONDARY',
    networkStatus: 'UNVERIFIED',
    governmentAccreditationStatus: 'DEMO_ENVIRONMENT',
    history: [
      {
        status: 'UNVERIFIED',
        note: 'Synthetic interactive demo environment — not an accredited production school.',
        actor: 'V20 Demo Seeder',
        timestamp: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  });

  // 2. Demo Users (9 role personas, NO reusable password hashes exposed)
  const usersArr = ensureArr('users');
  for (const p of V20_DEMO_PERSONAS) {
    usersArr.push({
      id: p.userId,
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      username: p.username,
      fullName: p.fullName,
      email: p.email,
      phone: p.phone,
      employeeNumber: p.employeeNumber,
      role: p.roleName,
      roles: [p.roleName],
      linkedChildrenIds: p.key === 'parent' ? ['stu-demo-061', 'stu-demo-001'] : undefined,
      status: 'Active',
      failedLoginAttempts: 0,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 3. Academic Year, Terms & Calendar Events
  ensureArr('academicYears').push({
    id: 'ay-demo-2026',
    schoolId: DEMO_TENANT_ID,
    isDemo: true,
    name: '2026 Academic Year',
    code: '2026',
    startDate: '2026-02-02',
    endDate: '2026-12-04',
    isCurrent: true,
    status: 'Active',
    createdAt: now,
  });

  const termDefs = [
    { id: 'term-demo-1', name: 'Term 1', start: '2026-02-02', end: '2026-05-01', current: true },
    { id: 'term-demo-2', name: 'Term 2', start: '2026-05-25', end: '2026-08-21', current: false },
    { id: 'term-demo-3', name: 'Term 3', start: '2026-09-14', end: '2026-12-04', current: false },
  ];
  for (const t of termDefs) {
    ensureArr('academicTerms').push({
      id: t.id,
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      academicYearId: 'ay-demo-2026',
      name: t.name,
      startDate: t.start,
      endDate: t.end,
      isCurrent: t.current,
      status: t.current ? 'Active' : 'Scheduled',
    });
  }

  const calEvents = [
    { title: 'Term 1 Opening Day (DEMO)', date: '2026-02-02', type: 'Opening' },
    { title: 'Mid-Term Continuous Assessment Week', date: '2026-03-16', type: 'Exam' },
    { title: 'Parent-Teacher Academic Clinic', date: '2026-04-04', type: 'Event' },
    { title: 'End of Term 1 Examinations', date: '2026-04-20', type: 'Exam' },
    { title: 'Term 1 Closing & Report Collection', date: '2026-05-01', type: 'Closing' },
    { title: 'Term 2 Opening Day (DEMO)', date: '2026-05-25', type: 'Opening' },
  ];
  calEvents.forEach((ev, idx) => {
    ensureArr('calendarEvents').push({
      id: `cal-demo-${idx + 1}`,
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      title: ev.title,
      date: ev.date,
      eventType: ev.type,
      academicYear: '2026',
      term: idx < 5 ? 'Term 1' : 'Term 2',
      createdAt: now,
    });
  });

  // 4. Departments (6)
  const deptDefs = [
    { id: 'dept-demo-sci', name: 'Sciences & Mathematics', code: 'SCI', hod: 'Mr. Patrick Okello' },
    { id: 'dept-demo-hum', name: 'Humanities & Languages', code: 'HUM', hod: 'Mrs. Stella Babirye' },
    { id: 'dept-demo-ict', name: 'ICT & Technical Studies', code: 'ICT', hod: 'Mr. Allan Byaruhanga' },
    { id: 'dept-demo-bus', name: 'Business & Economics', code: 'BUS', hod: 'Ms. Florence Kyomugisha' },
    { id: 'dept-demo-adm', name: 'Administration & Registry', code: 'ADM', hod: 'Ms. Irene Nabukeera' },
    { id: 'dept-demo-wel', name: 'Pastoral & Welfare', code: 'WEL', hod: 'Dr. Sarah Namubiru' },
  ];
  for (const d of deptDefs) {
    ensureArr('academicDepartments').push({
      id: d.id,
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      name: d.name,
      code: d.code,
      headOfDepartmentName: d.hod,
    });
  }

  // 5. Staff: 25 Teaching + 10 Non-Teaching = 35 Demo Staff
  const staffArr = ensureArr('staff');
  const teachingRoles = [
    'Senior Teacher', 'Subject Teacher', 'Class Teacher', 'Head of Department', 'Lab Teacher',
  ];
  const nonTeachingRoles = [
    { title: 'School Bursar', dept: 'Business & Economics', role: 'Bursar', name: 'Ms. Florence Kyomugisha' },
    { title: 'School Accountant', dept: 'Business & Economics', role: 'Accountant', name: 'Mr. Ronald Ssekandi' },
    { title: 'Academic Registrar', dept: 'Administration & Registry', role: 'Registrar', name: 'Ms. Irene Nabukeera' },
    { title: 'School Nurse', dept: 'Pastoral & Welfare', role: 'Nurse', name: 'Sister Clare Namutebi' },
    { title: 'Librarian', dept: 'Humanities & Languages', role: 'Librarian', name: 'Mr. Peter Wasswa' },
    { title: 'Lab Technician', dept: 'Sciences & Mathematics', role: 'Lab Technician', name: 'Mr. David Kato' },
    { title: 'Head of Security', dept: 'Administration & Registry', role: 'Security', name: 'Mr. Moses Ouma' },
    { title: 'Dormitory Warden', dept: 'Pastoral & Welfare', role: 'Warden', name: 'Mrs. Joyce Mbabazi' },
    { title: 'Catering Supervisor', dept: 'Pastoral & Welfare', role: 'Staff', name: 'Ms. Beatrice Nankya' },
    { title: 'Estates Officer', dept: 'Administration & Registry', role: 'Staff', name: 'Mr. Henry Kigozi' },
  ];

  const teachingStaffIds: string[] = [];
  const teachingStaffNames: string[] = [];
  for (let i = 0; i < 25; i++) {
    const id = `staff-demo-tch-${String(i + 1).padStart(3, '0')}`;
    const isFemale = i % 2 === 1;
    let fullName = `${isFemale ? 'Ms.' : 'Mr.'} ${isFemale ? FIRST_NAMES_F[i % FIRST_NAMES_F.length] : FIRST_NAMES_M[i % FIRST_NAMES_M.length]} ${LAST_NAMES[(i * 3) % LAST_NAMES.length]}`;
    let userId: string | undefined;
    let roleName = 'Teacher';
    if (i === 0) { fullName = 'Dr. Sarah Namubiru'; userId = 'demo-usr-headteacher'; roleName = 'Headteacher'; }
    if (i === 1) { fullName = 'Mr. Patrick Okello'; userId = 'demo-usr-teacher'; roleName = 'Teacher'; }
    if (i === 2) { fullName = 'Mrs. Stella Babirye'; userId = 'demo-usr-class-teacher'; roleName = 'Class Teacher'; }
    if (i === 3) { fullName = 'Mr. Daniel Mukasa'; userId = 'demo-usr-administrator'; roleName = 'Administrator'; }

    teachingStaffIds.push(id);
    teachingStaffNames.push(fullName);

    const deptObj = deptDefs[i % 4];
    staffArr.push({
      id,
      userId,
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      employeeNumber: `DEMO-TCH-${String(i + 1).padStart(3, '0')}`,
      fullName,
      category: 'Teaching',
      department: deptObj.name,
      jobTitle: i === 0 ? 'Headteacher' : teachingRoles[i % teachingRoles.length],
      role: roleName,
      email: `teacher${i + 1}@demo.schoolsoul.local`,
      phone: `+256 70${i % 10} ${String(100 + i).padStart(3, '0')} ${String(200 + i).padStart(3, '0')}`,
      qualification: i === 0 ? 'PhD Education' : i % 3 === 0 ? 'M.Ed' : 'B.Sc (Ed)',
      status: 'Active',
      hireDate: '2023-01-15',
      createdAt: now,
      updatedAt: now,
    });
  }

  for (let i = 0; i < 10; i++) {
    const nt = nonTeachingRoles[i];
    const id = `staff-demo-nt-${String(i + 1).padStart(3, '0')}`;
    const userId =
      i === 0 ? 'demo-usr-bursar' :
      i === 1 ? 'demo-usr-accountant' :
      i === 2 ? 'demo-usr-registrar' : undefined;
    staffArr.push({
      id,
      userId,
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      employeeNumber: `DEMO-NTS-${String(i + 1).padStart(3, '0')}`,
      fullName: nt.name,
      category: 'Non-Teaching',
      department: nt.dept,
      jobTitle: nt.title,
      role: nt.role,
      email: `staff.nt${i + 1}@demo.schoolsoul.local`,
      phone: `+256 78${i % 10} ${String(300 + i).padStart(3, '0')} ${String(400 + i).padStart(3, '0')}`,
      qualification: i < 3 ? 'B.Com / Diploma' : 'Diploma / Certificate',
      status: 'Active',
      hireDate: '2023-02-01',
      createdAt: now,
      updatedAt: now,
    });
  }

  // Staff Responsibilities (8)
  const respDefs = [
    { staffIdx: 0, title: 'Overall Academic & Safeguarding Lead', dept: 'Administration & Registry' },
    { staffIdx: 1, title: 'Mathematics Department Coordinator', dept: 'Sciences & Mathematics' },
    { staffIdx: 2, title: 'S.2 East Class Teacher & Welfare Officer', dept: 'Pastoral & Welfare' },
    { staffIdx: 3, title: 'Timetable & Examinations Officer', dept: 'Administration & Registry' },
    { staffIdx: 4, title: 'Science Laboratory Coordinator', dept: 'Sciences & Mathematics' },
    { staffIdx: 5, title: 'Debate & Languages Club Patron', dept: 'Humanities & Languages' },
    { staffIdx: 6, title: 'ICT Integration Lead', dept: 'ICT & Technical Studies' },
    { staffIdx: 7, title: 'Sports & Co-Curricular Master', dept: 'Pastoral & Welfare' },
  ];
  respDefs.forEach((r, idx) => {
    ensureArr('staffResponsibilities').push({
      id: `resp-demo-${idx + 1}`,
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      staffId: teachingStaffIds[r.staffIdx],
      staffName: teachingStaffNames[r.staffIdx],
      title: r.title,
      department: r.dept,
      reportingTo: teachingStaffNames[0],
      effectiveFrom: '2026-02-02',
      status: 'Active',
      createdAt: now,
    });
  });

  // 6. Classes & Streams (15 classes/stream units across Senior 1–Senior 6)
  const classDefs = [
    { id: 'cls-demo-s1e', grade: 'Senior 1', stream: 'East', level: 'Lower Secondary', teacherIdx: 4, capacity: 25 },
    { id: 'cls-demo-s1w', grade: 'Senior 1', stream: 'West', level: 'Lower Secondary', teacherIdx: 5, capacity: 25 },
    { id: 'cls-demo-s1n', grade: 'Senior 1', stream: 'North', level: 'Lower Secondary', teacherIdx: 6, capacity: 25 },
    { id: 'cls-demo-s2e', grade: 'Senior 2', stream: 'East', level: 'Lower Secondary', teacherIdx: 2, capacity: 25 },
    { id: 'cls-demo-s2w', grade: 'Senior 2', stream: 'West', level: 'Lower Secondary', teacherIdx: 7, capacity: 25 },
    { id: 'cls-demo-s2n', grade: 'Senior 2', stream: 'North', level: 'Lower Secondary', teacherIdx: 8, capacity: 25 },
    { id: 'cls-demo-s3e', grade: 'Senior 3', stream: 'East', level: 'Lower Secondary', teacherIdx: 9, capacity: 25 },
    { id: 'cls-demo-s3w', grade: 'Senior 3', stream: 'West', level: 'Lower Secondary', teacherIdx: 10, capacity: 25 },
    { id: 'cls-demo-s3n', grade: 'Senior 3', stream: 'North', level: 'Lower Secondary', teacherIdx: 11, capacity: 25 },
    { id: 'cls-demo-s4e', grade: 'Senior 4', stream: 'East', level: 'Lower Secondary', teacherIdx: 12, capacity: 25 },
    { id: 'cls-demo-s4w', grade: 'Senior 4', stream: 'West', level: 'Lower Secondary', teacherIdx: 13, capacity: 25 },
    { id: 'cls-demo-s5s', grade: 'Senior 5', stream: 'Science', level: 'Upper Secondary (A-Level)', teacherIdx: 1, capacity: 25 },
    { id: 'cls-demo-s5a', grade: 'Senior 5', stream: 'Arts', level: 'Upper Secondary (A-Level)', teacherIdx: 14, capacity: 25 },
    { id: 'cls-demo-s6s', grade: 'Senior 6', stream: 'Science', level: 'Upper Secondary (A-Level)', teacherIdx: 15, capacity: 25 },
    { id: 'cls-demo-s6a', grade: 'Senior 6', stream: 'Arts', level: 'Upper Secondary (A-Level)', teacherIdx: 16, capacity: 25 },
  ];

  for (const c of classDefs) {
    ensureArr('schoolClasses').push({
      id: c.id,
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      className: `${c.grade} ${c.stream}`,
      classCode: `${c.grade.replace('.', '')}-${c.stream.slice(0, 3).toUpperCase()}`,
      classGrade: c.grade,
      stream: c.stream,
      level: c.level,
      curriculumType: c.level.includes('A-Level') ? 'UNEB A-Level' : 'Ugandan CBC (NCDC)',
      streams: [c.stream],
      capacity: c.capacity,
      classTeacherId: teachingStaffIds[c.teacherIdx],
      classTeacherName: teachingStaffNames[c.teacherIdx],
      academicYear: '2026',
      createdAt: now,
    });
    ensureArr('academicStreams').push({
      id: `strm-${c.id}`,
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      classId: c.id,
      classGrade: c.grade,
      streamName: c.stream,
      capacity: c.capacity,
      classTeacherId: teachingStaffIds[c.teacherIdx],
      classTeacherName: teachingStaffNames[c.teacherIdx],
    });
  }

  // 7. Subjects (22 Secondary Subjects: O-Level & A-Level)
  const subjectDefs = [
    { code: 'MAT-O', name: 'Mathematics', level: 'O-Level', dept: 'Sciences & Mathematics', compulsory: true },
    { code: 'ENG-O', name: 'English Language', level: 'O-Level', dept: 'Humanities & Languages', compulsory: true },
    { code: 'PHY-O', name: 'Physics', level: 'O-Level', dept: 'Sciences & Mathematics', compulsory: true },
    { code: 'CHE-O', name: 'Chemistry', level: 'O-Level', dept: 'Sciences & Mathematics', compulsory: true },
    { code: 'BIO-O', name: 'Biology', level: 'O-Level', dept: 'Sciences & Mathematics', compulsory: true },
    { code: 'HIS-O', name: 'History & Political Education', level: 'O-Level', dept: 'Humanities & Languages', compulsory: true },
    { code: 'GEO-O', name: 'Geography', level: 'O-Level', dept: 'Humanities & Languages', compulsory: true },
    { code: 'CRE-O', name: 'Christian Religious Education', level: 'O-Level', dept: 'Humanities & Languages', compulsory: false },
    { code: 'ENT-O', name: 'Entrepreneurship', level: 'O-Level', dept: 'Business & Economics', compulsory: false },
    { code: 'ICT-O', name: 'Information & Communication Technology', level: 'O-Level', dept: 'ICT & Technical Studies', compulsory: false },
    { code: 'AGR-O', name: 'Agriculture', level: 'O-Level', dept: 'Sciences & Mathematics', compulsory: false },
    { code: 'LIT-O', name: 'Literature in English', level: 'O-Level', dept: 'Humanities & Languages', compulsory: false },
    { code: 'KIS-O', name: 'Kiswahili', level: 'O-Level', dept: 'Humanities & Languages', compulsory: false },
    { code: 'ART-O', name: 'Fine Art & Design', level: 'O-Level', dept: 'Humanities & Languages', compulsory: false },
    { code: 'MAT-A', name: 'Principal Mathematics', level: 'A-Level', dept: 'Sciences & Mathematics', compulsory: false },
    { code: 'PHY-A', name: 'Principal Physics', level: 'A-Level', dept: 'Sciences & Mathematics', compulsory: false },
    { code: 'CHE-A', name: 'Principal Chemistry', level: 'A-Level', dept: 'Sciences & Mathematics', compulsory: false },
    { code: 'BIO-A', name: 'Principal Biology', level: 'A-Level', dept: 'Sciences & Mathematics', compulsory: false },
    { code: 'ECO-A', name: 'Principal Economics', level: 'A-Level', dept: 'Business & Economics', compulsory: false },
    { code: 'HIS-A', name: 'Principal History', level: 'A-Level', dept: 'Humanities & Languages', compulsory: false },
    { code: 'GEO-A', name: 'Principal Geography', level: 'A-Level', dept: 'Humanities & Languages', compulsory: false },
    { code: 'GP-A', name: 'General Paper', level: 'A-Level', dept: 'Humanities & Languages', compulsory: true },
  ];

  const subjectIdsByCode: Record<string, string> = {};
  subjectDefs.forEach((s, idx) => {
    const id = `subj-demo-${s.code.toLowerCase()}`;
    subjectIdsByCode[s.code] = id;
    ensureArr('subjects').push({
      id,
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      name: s.name,
      subjectName: s.name,
      code: s.code,
      subjectCode: s.code,
      level: s.level,
      department: s.dept,
      isCompulsory: s.compulsory,
      educationSector: 'SECONDARY',
      teacherId: teachingStaffIds[idx % teachingStaffIds.length],
      teacherName: teachingStaffNames[idx % teachingStaffNames.length],
      assignedClasses: s.level === 'A-Level' ? ['Senior 5', 'Senior 6'] : ['Senior 1', 'Senior 2', 'Senior 3', 'Senior 4'],
      status: 'Active',
      createdAt: now,
    });
  });

  // 8. A-Level Combinations (4)
  const comboDefs = [
    { id: 'comb-demo-pcm', code: 'PCM/ICT', name: 'Physics, Chemistry, Mathematics & ICT', track: 'Sciences', subjects: ['PHY-A', 'CHE-A', 'MAT-A', 'GP-A'] },
    { id: 'comb-demo-bcm', code: 'BCM/SM', name: 'Biology, Chemistry, Mathematics & Sub-Math', track: 'Sciences', subjects: ['BIO-A', 'CHE-A', 'MAT-A', 'GP-A'] },
    { id: 'comb-demo-meg', code: 'MEG/ICT', name: 'Mathematics, Economics, Geography & ICT', track: 'Arts', subjects: ['MAT-A', 'ECO-A', 'GEO-A', 'GP-A'] },
    { id: 'comb-demo-heg', code: 'HEG/SM', name: 'History, Economics, Geography & Sub-Math', track: 'Arts', subjects: ['HIS-A', 'ECO-A', 'GEO-A', 'GP-A'] },
  ];
  for (const cb of comboDefs) {
    ensureArr('aLevelCombinations').push({
      id: cb.id,
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      combinationCode: cb.code,
      code: cb.code,
      combinationName: cb.name,
      name: cb.name,
      track: cb.track,
      principalSubjectIds: cb.subjects.slice(0, 3).map((code) => subjectIdsByCode[code]),
      principalSubjectCodes: cb.subjects.slice(0, 3),
      subsidiarySubjects: ['General Paper', cb.code.includes('ICT') ? 'Sub-ICT' : 'Sub-Math'],
      educationSector: 'SECONDARY',
      status: 'Active',
      createdAt: now,
    });
  }

  // 9. Fee Structures (3)
  const feeStructDefs = [
    { id: 'fee-demo-olevel-day', name: 'O-Level Day Tuition', level: 'O-Level', residence: 'Day', amount: 650000 },
    { id: 'fee-demo-olevel-brd', name: 'O-Level Boarding Tuition', level: 'O-Level', residence: 'Boarding', amount: 1150000 },
    { id: 'fee-demo-alevel-all', name: 'A-Level Tuition & Lab', level: 'A-Level', residence: 'Boarding', amount: 1350000 },
  ];
  for (const f of feeStructDefs) {
    ensureArr('feeStructures').push({
      id: f.id,
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      name: f.name,
      classLevel: f.level,
      residenceType: f.residence,
      term: 'Term 1',
      academicYear: '2026',
      currency: 'UGX',
      totalAmount: f.amount,
      totalMandatoryAmountUGX: f.amount,
      items: [
        { label: 'Tuition Fee', amount: Math.round(f.amount * 0.72) },
        { label: 'Library & ICT Levy', amount: Math.round(f.amount * 0.12) },
        { label: f.residence === 'Boarding' ? 'Boarding & Meals' : 'Lunch Program', amount: Math.round(f.amount * 0.16) },
      ],
      status: 'Active',
      createdAt: now,
    });
  }

  // 10. 300 Synthetic Students (20 per class × 15 classes = 300), Guardians, Fee Accounts, Payments & Receipts
  const studentsArr = ensureArr('students');
  const guardiansArr = ensureArr('guardians');
  const feeAccountsArr = ensureArr('studentFeeAccounts');
  const paymentsArr = ensureArr('paymentRecords');
  const receiptsArr = ensureArr('feeReceipts');
  const subjEnrolArr = ensureArr('subjectEnrolments');
  const comboEnrolArr = ensureArr('combinationEnrolments');
  const attArr = ensureArr('studentAttendance');

  const demoDates = ['2026-04-06', '2026-04-07', '2026-04-08'];
  const paymentRails = ['MTN Mobile Money', 'Airtel Money', 'Bank Payment', 'Pesapal'];

  let stuIndex = 0;
  let guardianCounter = 0;
  const studentIdsByClass: Record<string, Array<{ id: string; fullName: string; grade: string; stream: string }>> = {};

  for (let cIdx = 0; cIdx < classDefs.length; cIdx++) {
    const cls = classDefs[cIdx];
    studentIdsByClass[cls.id] = [];

    for (let sInClass = 0; sInClass < 20; sInClass++) {
      stuIndex++;
      const stuId = `stu-demo-${String(stuIndex).padStart(3, '0')}`;
      const admNo = `DEMO-ADM-2026-${String(stuIndex).padStart(4, '0')}`;
      const isFemale = stuIndex % 2 === 0;
      let firstName = isFemale
        ? FIRST_NAMES_F[stuIndex % FIRST_NAMES_F.length]
        : FIRST_NAMES_M[stuIndex % FIRST_NAMES_M.length];
      let lastName = LAST_NAMES[(stuIndex + cIdx * 2) % LAST_NAMES.length];
      let fullName = `${firstName} ${lastName}`;

      // Pin Samuel Kateregga (DEMO Student persona) into S.2 East, first slot
      const isDemoStudentPersona = cls.id === 'cls-demo-s2e' && sInClass === 0;
      const isDemoSibling = cls.id === 'cls-demo-s1e' && sInClass === 0;
      if (isDemoStudentPersona) {
        firstName = 'Samuel';
        lastName = 'Kateregga';
        fullName = 'Samuel Kateregga';
      } else if (isDemoSibling) {
        firstName = 'Amina';
        lastName = 'Kateregga';
        fullName = 'Amina Kateregga';
      }

      const isALevel = cls.grade === 'Senior 5' || cls.grade === 'Senior 6';
      const residenceType = isALevel || stuIndex % 3 === 0 ? 'Boarding' : 'Day';
      const linkedGuardianId =
        isDemoStudentPersona || isDemoSibling
          ? 'grd-demo-parent-persona'
          : `grd-demo-${String(Math.ceil(stuIndex / 2)).padStart(3, '0')}`;

      studentsArr.push({
        id: stuId,
        schoolId: DEMO_TENANT_ID,
        isDemo: true,
        userId: isDemoStudentPersona ? 'demo-usr-student' : undefined,
        studentId: `DEMO-LIN-2026-${String(stuIndex).padStart(4, '0')}`,
        admissionNumber: admNo,
        firstName,
        lastName,
        fullName,
        gender: isDemoStudentPersona ? 'Male' : isDemoSibling ? 'Female' : isFemale ? 'Female' : 'Male',
        dateOfBirth: `${2012 - Math.floor(cIdx / 3)}-${String((stuIndex % 12) + 1).padStart(2, '0')}-${String((stuIndex % 27) + 1).padStart(2, '0')}`,
        classGrade: cls.grade,
        stream: cls.stream,
        residenceType,
        enrolmentDate: '2026-02-02',
        status: 'Active',
        guardianName: isDemoStudentPersona || isDemoSibling ? 'Mrs. Grace Nakato' : `${stuIndex % 2 === 0 ? 'Mr.' : 'Mrs.'} ${LAST_NAMES[(stuIndex + 5) % LAST_NAMES.length]}`,
        guardianPhone: isDemoStudentPersona || isDemoSibling ? '+256 776 554 321' : `+256 77${stuIndex % 10} ${String(400 + (stuIndex % 500)).padStart(3, '0')} ${String(100 + (stuIndex % 800)).padStart(3, '0')}`,
        linkedGuardianId,
        createdAt: now,
        updatedAt: now,
      });

      studentIdsByClass[cls.id].push({ id: stuId, fullName, grade: cls.grade, stream: cls.stream });

      // Guardians (150+ realistic family links: 2 students per family + pinned Demo Parent)
      if (isDemoStudentPersona) {
        guardiansArr.push({
          id: 'grd-demo-parent-persona',
          schoolId: DEMO_TENANT_ID,
          isDemo: true,
          userId: 'demo-usr-parent',
          studentId: stuId,
          linkedStudentIds: [stuId, 'stu-demo-001'],
          fullName: 'Mrs. Grace Nakato',
          relationship: 'Mother',
          phoneNumber: '+256 776 554 321',
          phone: '+256 776 554 321',
          email: 'parent@demo.schoolsoul.local',
          isPrimary: true,
          isEmergencyContact: true,
          createdAt: now,
        });
      } else if (!isDemoSibling && sInClass % 2 === 0) {
        guardianCounter++;
        const partnerId = sInClass + 1 < 20 ? `stu-demo-${String(stuIndex + 1).padStart(3, '0')}` : undefined;
        guardiansArr.push({
          id: linkedGuardianId,
          schoolId: DEMO_TENANT_ID,
          isDemo: true,
          studentId: stuId,
          linkedStudentIds: partnerId ? [stuId, partnerId] : [stuId],
          fullName: `${guardianCounter % 2 === 0 ? 'Mrs.' : 'Mr.'} ${LAST_NAMES[(guardianCounter * 2) % LAST_NAMES.length]} ${FIRST_NAMES_M[guardianCounter % FIRST_NAMES_M.length]}`,
          relationship: guardianCounter % 2 === 0 ? 'Mother' : 'Father',
          phoneNumber: `+256 77${guardianCounter % 10} ${String(200 + guardianCounter).padStart(3, '0')} ${String(300 + guardianCounter).padStart(3, '0')}`,
          phone: `+256 77${guardianCounter % 10} ${String(200 + guardianCounter).padStart(3, '0')} ${String(300 + guardianCounter).padStart(3, '0')}`,
          email: `guardian${guardianCounter}@demo.schoolsoul.local`,
          isPrimary: true,
          isEmergencyContact: true,
          createdAt: now,
        });
      }

      // Subject enrolments (3 core subjects per student linked cleanly)
      const enrolCodes = isALevel
        ? (cls.stream === 'Science' ? comboDefs[sInClass % 2].subjects : comboDefs[2 + (sInClass % 2)].subjects)
        : ['MAT-O', 'ENG-O', 'PHY-O', 'CHE-O'];
      for (const sc of enrolCodes) {
        subjEnrolArr.push({
          id: `senr-demo-${stuIndex}-${sc.toLowerCase()}`,
          schoolId: DEMO_TENANT_ID,
          isDemo: true,
          studentId: stuId,
          subjectId: subjectIdsByCode[sc],
          subjectCode: sc,
          classGrade: cls.grade,
          stream: cls.stream,
          academicYear: '2026',
          status: 'Active',
        });
      }

      if (isALevel) {
        const combo = cls.stream === 'Science' ? comboDefs[sInClass % 2] : comboDefs[2 + (sInClass % 2)];
        comboEnrolArr.push({
          id: `cenr-demo-${stuIndex}`,
          schoolId: DEMO_TENANT_ID,
          isDemo: true,
          studentId: stuId,
          studentName: fullName,
          combinationId: combo.id,
          combinationCode: combo.code,
          combinationName: combo.name,
          classGrade: cls.grade,
          stream: cls.stream,
          academicYear: '2026',
          isActive: true,
          createdAt: now,
        });
      }

      // Fee Account (300 linked accounts)
      const feeStruct = isALevel
        ? feeStructDefs[2]
        : residenceType === 'Boarding' ? feeStructDefs[1] : feeStructDefs[0];
      const shouldHavePayment = stuIndex <= 180; // 180 paid/partial demo invoices -> 180 receipts
      const paidAmount = shouldHavePayment
        ? (stuIndex % 3 === 0 ? feeStruct.amount : Math.round(feeStruct.amount * 0.6))
        : 0;
      const balance = Math.max(0, feeStruct.amount - paidAmount);
      const feeAccId = `feeacc-demo-${String(stuIndex).padStart(3, '0')}`;

      feeAccountsArr.push({
        id: feeAccId,
        schoolId: DEMO_TENANT_ID,
        isDemo: true,
        studentId: stuId,
        studentName: fullName,
        admissionNumber: admNo,
        classGrade: cls.grade,
        stream: cls.stream,
        residenceType,
        feeStructureId: feeStruct.id,
        term: 'Term 1',
        academicYear: '2026',
        currency: 'UGX',
        totalBilled: feeStruct.amount,
        totalBilledUGX: feeStruct.amount,
        totalScholarshipUGX: 0,
        totalDiscountUGX: 0,
        netBilledUGX: feeStruct.amount,
        totalPaid: paidAmount,
        totalPaidUGX: paidAmount,
        balance,
        outstandingBalanceUGX: balance,
        overpaymentUGX: 0,
        status: balance === 0 ? 'Cleared' : paidAmount > 0 ? 'Partial' : 'Unpaid',
        updatedAt: now,
      });

      if (shouldHavePayment) {
        const payId = `pay-demo-${String(stuIndex).padStart(3, '0')}`;
        const recNo = `DEMO-REC-2026-${String(stuIndex).padStart(4, '0')}`;
        const rail = paymentRails[stuIndex % paymentRails.length];
        const verCode = `DEMO-VER-${String(1000 + stuIndex)}`;
        paymentsArr.push({
          id: payId,
          schoolId: DEMO_TENANT_ID,
          isDemo: true,
          ledgerType: 'SCHOOL_FEES_DEMO',
          studentId: stuId,
          studentName: fullName,
          feeAccountId: feeAccId,
          amount: paidAmount,
          amountPaidUGX: paidAmount,
          currency: 'UGX',
          paymentMethod: rail,
          referenceNumber: `DEMO-TXN-${String(100000 + stuIndex)}`,
          receiptNumber: recNo,
          status: 'Completed',
          recordedBy: 'Ms. Florence Kyomugisha (DEMO)',
          notes: 'Synthetic demo fee payment — not a live financial transaction.',
          createdAt: now,
        });
        receiptsArr.push({
          id: `rcpt-demo-${String(stuIndex).padStart(3, '0')}`,
          schoolId: DEMO_TENANT_ID,
          isDemo: true,
          paymentId: payId,
          studentId: stuId,
          studentName: fullName,
          classGrade: cls.grade,
          stream: cls.stream,
          receiptNumber: recNo,
          verificationCode: verCode,
          amount: paidAmount,
          amountPaidUGX: paidAmount,
          balanceAfter: balance,
          balanceAfterUGX: balance,
          currency: 'UGX',
          paymentMethod: rail,
          issuedAt: now,
          status: 'Issued',
        });
      }

      // Attendance (3 school days × 300 students = 900 records)
      for (let dIdx = 0; dIdx < demoDates.length; dIdx++) {
        const roll = (stuIndex + dIdx * 7) % 20;
        const status = roll === 0 ? 'Absent' : roll === 1 ? 'Late' : roll === 2 ? 'Authorised Absence' : 'Present';
        attArr.push({
          id: `att-demo-${stuIndex}-d${dIdx + 1}`,
          schoolId: DEMO_TENANT_ID,
          isDemo: true,
          studentId: stuId,
          studentName: fullName,
          classGrade: cls.grade,
          stream: cls.stream,
          date: demoDates[dIdx],
          session: 'Morning',
          subject: 'General Register',
          status,
          absenceReason: status === 'Absent' ? 'Pending Guardian Confirmation' : status === 'Authorised Absence' ? 'Medical Note (DEMO)' : undefined,
          recordedBy: teachingStaffNames[cls.teacherIdx],
          syncStatus: 'Synced',
          createdAt: now,
        });
      }
    }
  }

  // 11. Timetable Slots (30 conflict-free slots: 2 slots per class × 15 classes)
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  classDefs.forEach((cls, idx) => {
    const isALevel = cls.grade === 'Senior 5' || cls.grade === 'Senior 6';
    const day1 = days[idx % 5];
    const day2 = days[(idx + 2) % 5];
    const p1 = Math.floor(idx / 5) + 1;
    const p2 = p1 + 3;
    const subj1Code = isALevel ? 'MAT-A' : 'MAT-O';
    const subj2Code = isALevel ? 'GP-A' : 'ENG-O';
    const tIdx1 = idx % 10;
    const tIdx2 = 10 + (idx % 10);

    ensureArr('timetableSlots').push(
      {
        id: `tt-demo-${idx + 1}-a`,
        schoolId: DEMO_TENANT_ID,
        isDemo: true,
        classGrade: cls.grade,
        stream: cls.stream,
        dayOfWeek: day1,
        periodNumber: p1,
        startTime: p1 === 1 ? '08:00' : p1 === 2 ? '08:40' : '09:20',
        endTime: p1 === 1 ? '08:40' : p1 === 2 ? '09:20' : '10:00',
        subjectId: subjectIdsByCode[subj1Code],
        subjectName: isALevel ? 'Principal Mathematics' : 'Mathematics',
        teacherId: teachingStaffIds[tIdx1],
        teacherName: teachingStaffNames[tIdx1],
        roomName: `Demo Room ${idx + 1}`,
        createdAt: now,
      },
      {
        id: `tt-demo-${idx + 1}-b`,
        schoolId: DEMO_TENANT_ID,
        isDemo: true,
        classGrade: cls.grade,
        stream: cls.stream,
        dayOfWeek: day2,
        periodNumber: p2,
        startTime: p2 === 4 ? '10:40' : p2 === 5 ? '11:20' : '12:00',
        endTime: p2 === 4 ? '11:20' : p2 === 5 ? '12:00' : '12:40',
        subjectId: subjectIdsByCode[subj2Code],
        subjectName: isALevel ? 'General Paper' : 'English Language',
        teacherId: teachingStaffIds[tIdx2],
        teacherName: teachingStaffNames[tIdx2],
        roomName: `Demo Room ${idx + 1}`,
        createdAt: now,
      }
    );
  });

  // 12. Assessments (6), Mark Sheets (15), Marks (300), Report Cards (60), Template (1)
  const assessDefs = [
    { id: 'asmt-demo-ca-1', name: 'Term 1 Continuous Assessment', type: 'CA', weight: 20, maxScore: 20 },
    { id: 'asmt-demo-eot-1', name: 'Term 1 End-of-Term Examination', type: 'EXAM', weight: 80, maxScore: 80 },
    { id: 'asmt-demo-ca-2', name: 'Term 1 Practical Lab Assessment', type: 'CA', weight: 20, maxScore: 20 },
    { id: 'asmt-demo-eot-2', name: 'Term 1 Mid-Term Test', type: 'TEST', weight: 30, maxScore: 30 },
    { id: 'asmt-demo-a-ca', name: 'A-Level Term 1 Coursework', type: 'CA', weight: 30, maxScore: 30 },
    { id: 'asmt-demo-a-eot', name: 'A-Level Term 1 Mock Examination', type: 'EXAM', weight: 70, maxScore: 70 },
  ];
  for (const a of assessDefs) {
    ensureArr('assessments').push({
      id: a.id,
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      name: a.name,
      assessmentType: a.type,
      weightPercent: a.weight,
      maxScore: a.maxScore,
      term: 'Term 1',
      academicYear: '2026',
      status: 'Active',
      createdAt: now,
    });
  }

  classDefs.forEach((cls, cIdx) => {
    const isALevel = cls.grade === 'Senior 5' || cls.grade === 'Senior 6';
    const subjCode = isALevel ? 'MAT-A' : 'MAT-O';
    const subjName = isALevel ? 'Principal Mathematics' : 'Mathematics';
    const msId = `ms-demo-${cls.id}`;
    const roster = studentIdsByClass[cls.id] || [];

    ensureArr('markSheets').push({
      id: msId,
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      assessmentId: isALevel ? 'asmt-demo-a-eot' : 'asmt-demo-eot-1',
      assessmentName: isALevel ? 'A-Level Term 1 Mock Examination' : 'Term 1 End-of-Term Examination',
      classGrade: cls.grade,
      stream: cls.stream,
      subjectId: subjectIdsByCode[subjCode],
      subjectName: subjName,
      term: 'Term 1',
      academicYear: '2026',
      teacherId: teachingStaffIds[1],
      teacherName: teachingStaffNames[1],
      status: cIdx < 3 ? 'Approved' : 'Submitted',
      maxScore: 100,
      createdAt: now,
    });

    roster.forEach((st, sIdx) => {
      const caScore = 12 + ((cIdx + sIdx) % 8); // 12..19 out of 20
      const examScore = 44 + ((cIdx * 3 + sIdx * 5) % 34); // 44..77 out of 80
      const total = Math.min(100, caScore + examScore);
      const { grade, points } = computeGrade(total, isALevel);

      ensureArr('studentMarks').push({
        id: `mk-demo-${msId}-${sIdx + 1}`,
        schoolId: DEMO_TENANT_ID,
        isDemo: true,
        markSheetId: msId,
        studentId: st.id,
        studentName: st.fullName,
        classGrade: cls.grade,
        stream: cls.stream,
        subjectId: subjectIdsByCode[subjCode],
        subjectName: subjName,
        caScore,
        examScore,
        totalScore: total,
        grade,
        points,
        term: 'Term 1',
        academicYear: '2026',
        comment: total >= 75 ? 'Excellent progress.' : total >= 55 ? 'Consistent effort; keep revising.' : 'Extra coaching recommended.',
        updatedAt: now,
      });

      // Generate 60 full report cards (first 4 classes -> 4 × 15 = 60, plus always Samuel Kateregga!)
      if (cIdx < 3 || (cls.id === 'cls-demo-s2e' && sIdx < 15)) {
        ensureArr('reportCards').push({
          id: `rc-demo-${st.id}-t1`,
          schoolId: DEMO_TENANT_ID,
          isDemo: true,
          studentId: st.id,
          studentName: st.fullName,
          classGrade: cls.grade,
          stream: cls.stream,
          term: 'Term 1',
          academicYear: '2026',
          status: 'Approved',
          averageScore: total,
          overallGrade: grade,
          attendanceRatePercent: 95,
          subjects: [
            { subjectName: subjName, caScore, examScore, totalScore: total, grade, comment: total >= 70 ? 'Strong mastery.' : 'Good progress.' },
            { subjectName: isALevel ? 'General Paper' : 'English Language', caScore: Math.max(10, caScore - 1), examScore: Math.max(40, examScore - 2), totalScore: Math.max(50, total - 3), grade: computeGrade(Math.max(50, total - 3), isALevel).grade, comment: 'Clear expression.' },
          ],
          classTeacherComment: 'Courteous learner with steady attendance.',
          headteacherComment: 'Promising Term 1 standing — DEMO report card.',
          generatedAt: now,
        });
      }
    });
  });

  ensureArr('reportTemplates').push({
    id: 'rtpl-demo-secondary',
    schoolId: DEMO_TENANT_ID,
    isDemo: true,
    name: 'Secondary Termly Report Card (DEMO)',
    sector: 'SECONDARY',
    showAttendance: true,
    showTeacherComments: true,
    showHeadteacherComment: true,
    showCompetencies: true,
    isDefault: true,
    createdAt: now,
  });

  // 13. School Regulations (4 covering lifecycle states)
  const regDefs = [
    { id: 'reg-demo-1', title: 'Learner Code of Conduct (DEMO)', category: 'Student Rules', status: 'PUBLISHED' },
    { id: 'reg-demo-2', title: 'Safeguarding & Child Protection Policy (DEMO)', category: 'Safeguarding', status: 'PUBLISHED' },
    { id: 'reg-demo-3', title: 'Boarding House & Exeat Guidelines (DEMO)', category: 'Boarding Rules', status: 'APPROVED' },
    { id: 'reg-demo-4', title: 'Updated Examination Integrity Charter (DEMO)', category: 'Academic Policy', status: 'DRAFT' },
  ];
  for (const r of regDefs) {
    ensureArr('schoolRegulations').push({
      id: r.id,
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      title: r.title,
      category: r.category,
      version: '1.0',
      content: `Synthetic demonstration regulation text for ${r.title}.`,
      status: r.status,
      authorId: 'demo-usr-headteacher',
      authorName: 'Dr. Sarah Namubiru',
      createdAt: now,
      updatedAt: now,
    });
  }

  // 14. Safeguarding Cases (2 confidential demo cases for RBAC blocking verification)
  ensureArr('v15SafeguardingCases').push(
    {
      id: 'sg-demo-001',
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      studentId: 'stu-demo-005',
      category: 'Welfare Follow-up (DEMO)',
      severity: 'LOW',
      status: 'OPEN',
      summary: 'Synthetic safeguarding demo case — restricted to authorized officers only.',
      reportedBy: 'Mrs. Stella Babirye (DEMO)',
      createdAt: now,
    },
    {
      id: 'sg-demo-002',
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      studentId: 'stu-demo-014',
      category: 'Attendance Concern (DEMO)',
      severity: 'MEDIUM',
      status: 'UNDER_REVIEW',
      summary: 'Synthetic attendance welfare review — restricted access.',
      reportedBy: 'Dr. Sarah Namubiru (DEMO)',
      createdAt: now,
    }
  );

  // 15. Demo Announcements (2)
  ensureArr('communityAnnouncements').push(
    {
      id: 'ann-demo-1',
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      title: 'Welcome to St. Jude Interactive DEMO',
      body: 'All learners, payments, marks, and reports in this workspace are synthetic demo records.',
      audience: 'ALL',
      authorName: 'Dr. Sarah Namubiru (DEMO)',
      createdAt: now,
    },
    {
      id: 'ann-demo-2',
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      title: 'Term 1 Parent-Teacher Clinic — 4 April 2026',
      body: 'Parents and guardians may review Term 1 attendance and continuous assessment progress.',
      audience: 'PARENTS',
      authorName: 'Ms. Irene Nabukeera (DEMO)',
      createdAt: now,
    }
  );

  return {
    seeded: true,
    demoCounts: computeDemoCounts(db),
  };
}

export function computeDemoCounts(db: ServerDBData): Record<string, number> {
  const anyDb = db as any;
  const count = (key: string) =>
    Array.isArray(anyDb[key]) ? anyDb[key].filter((r: any) => r?.schoolId === DEMO_TENANT_ID).length : 0;

  return {
    students: count('students'),
    teachingStaff: Array.isArray(anyDb.staff)
      ? anyDb.staff.filter((r: any) => r?.schoolId === DEMO_TENANT_ID && r.category === 'Teaching').length
      : 0,
    nonTeachingStaff: Array.isArray(anyDb.staff)
      ? anyDb.staff.filter((r: any) => r?.schoolId === DEMO_TENANT_ID && r.category === 'Non-Teaching').length
      : 0,
    staff: count('staff'),
    classes: count('schoolClasses'),
    streams: count('academicStreams'),
    subjects: count('subjects'),
    combinations: count('aLevelCombinations'),
    guardians: count('guardians'),
    feeAccounts: count('studentFeeAccounts'),
    payments: count('paymentRecords'),
    receipts: count('feeReceipts'),
    attendance: count('studentAttendance'),
    assessments: count('assessments'),
    markSheets: count('markSheets'),
    marks: count('studentMarks'),
    reportCards: count('reportCards'),
    timetableSlots: count('timetableSlots'),
    responsibilities: count('staffResponsibilities'),
    regulations: count('schoolRegulations'),
    safeguardingCases: count('v15SafeguardingCases'),
    demoUsers: count('users'),
  };
}

export function runV20AdditiveMigrations(db: ServerDBData): { migrated: boolean; version: string; demoCounts: Record<string, number> } {
  const anyDb = db as any;
  if (!Array.isArray(anyDb.v20MigrationHistory)) anyDb.v20MigrationHistory = [];

  const res = seedV20DemoTenant(db, false);
  const alreadyRecorded = anyDb.v20SchemaVersion === V20_ADDITIVE_VERSION;
  anyDb.v20SchemaVersion = V20_ADDITIVE_VERSION;

  if (!alreadyRecorded || res.seeded) {
    anyDb.v20MigrationHistory.push({
      version: V20_ADDITIVE_VERSION,
      appliedAt: new Date().toISOString(),
      description: 'V20.0 additive dedicated synthetic DEMO tenant activation (demo-tenant-v20)',
      seeded: res.seeded,
    });
  }

  return {
    migrated: res.seeded || !alreadyRecorded,
    version: V20_ADDITIVE_VERSION,
    demoCounts: res.demoCounts,
  };
}

export function rollbackV20AdditiveMigration(db: ServerDBData): { success: boolean; version: string; message: string } {
  const anyDb = db as any;
  purgeDemoTenantRecords(anyDb);
  anyDb.v20SchemaVersion = undefined;
  return {
    success: true,
    version: '2026.19.0',
    message: 'Rolled back V20.0 synthetic demo tenant (demo-tenant-v20) cleanly. Production records untouched.',
  };
}
