/**
 * SchoolSoul OS — Demonstration Experience Engine
 * School Operating System
 *
 * Provides strictly isolated interactive demo personas, guided workflows,
 * and sandbox simulation states without contaminating production databases or real payment rails.
 */

import type { User } from '../types';

export interface DemoPersona {
  id: string;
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
  userObject: User;
}

export const DEMO_PERSONAS: Record<string, DemoPersona> = {
  headteacher: {
    id: 'demo-usr-headteacher',
    key: 'headteacher',
    label: 'Headteacher',
    roleName: 'Headteacher',
    fullName: 'Dr. Sarah Namubiru',
    title: 'Headteacher & Executive Director',
    badge: 'Executive Oversight',
    email: 'headteacher@stjude.academy.ug',
    phone: '+256 772 100 200',
    avatarInitials: 'SN',
    themeColor: 'blue',
    focus: 'Institutional Leadership, QR Join Approvals, Fee Audits, Timetable Governance',
    defaultView: 'dashboard',
    userObject: {
      id: 'demo-usr-headteacher',
      username: 'dr.namubiru',
      fullName: 'Dr. Sarah Namubiru',
      email: 'headteacher@stjude.academy.ug',
      phone: '+256 772 100 200',
      employeeNumber: 'DEMO-EMP-001',
      role: 'Headteacher',
      status: 'Active',
      failedLoginAttempts: 0,
      createdAt: '2026-01-10T08:00:00.000Z',
      updatedAt: '2026-01-10T08:00:00.000Z',
    },
  },
  administrator: {
    id: 'demo-usr-administrator',
    key: 'administrator',
    label: 'Administrator',
    roleName: 'Administrator',
    fullName: 'Mr. Daniel Mukasa',
    title: 'School & System Administrator (DEMO)',
    badge: 'Operations',
    email: 'admin@demo.schoolsoul.local',
    phone: '+256 772 100 201',
    avatarInitials: 'DM',
    themeColor: 'indigo',
    focus: 'Classes, subjects, timetables, staff responsibilities, settings',
    defaultView: 'dashboard',
    userObject: {
      id: 'demo-usr-administrator',
      username: 'demo.admin',
      fullName: 'Mr. Daniel Mukasa',
      email: 'admin@demo.schoolsoul.local',
      phone: '+256 772 100 201',
      employeeNumber: 'DEMO-EMP-002',
      role: 'Administrator',
      status: 'Active',
      failedLoginAttempts: 0,
      createdAt: '2026-01-10T08:00:00.000Z',
      updatedAt: '2026-01-10T08:00:00.000Z',
    },
  },
  teacher: {
    id: 'demo-usr-teacher',
    key: 'teacher',
    label: 'Teacher',
    roleName: 'Teacher',
    fullName: 'Mr. Patrick Okello',
    title: 'Senior Teacher (Mathematics & Science)',
    badge: 'Curriculum & CBC',
    email: 'okello.patrick@stjude.academy.ug',
    phone: '+256 701 445 678',
    avatarInitials: 'PO',
    themeColor: 'emerald',
    focus: 'Daily Attendance Marking, CBC Competency Assessments, Continuous Scoring',
    defaultView: 'teacher-gradebook',
    userObject: {
      id: 'demo-usr-teacher',
      username: 'pat.okello',
      fullName: 'Mr. Patrick Okello',
      email: 'okello.patrick@stjude.academy.ug',
      phone: '+256 701 445 678',
      employeeNumber: 'DEMO-EMP-002',
      role: 'Teacher',
      status: 'Active',
      failedLoginAttempts: 0,
      createdAt: '2026-01-10T08:00:00.000Z',
      updatedAt: '2026-01-10T08:00:00.000Z',
    },
  },
  'class-teacher': {
    id: 'demo-usr-class-teacher',
    key: 'class-teacher',
    label: 'Class Teacher',
    roleName: 'Class Teacher',
    fullName: 'Mrs. Stella Babirye',
    title: 'Class Teacher — S.2 East (DEMO)',
    badge: 'Pastoral',
    email: 'classteacher@demo.schoolsoul.local',
    phone: '+256 702 334 890',
    avatarInitials: 'SB',
    themeColor: 'teal',
    focus: 'Class registers, attendance, student welfare, report comments',
    defaultView: 'student-attendance',
    userObject: {
      id: 'demo-usr-class-teacher',
      username: 'demo.classteacher',
      fullName: 'Mrs. Stella Babirye',
      email: 'classteacher@demo.schoolsoul.local',
      phone: '+256 702 334 890',
      employeeNumber: 'DEMO-EMP-004',
      role: 'Class Teacher',
      status: 'Active',
      failedLoginAttempts: 0,
      createdAt: '2026-01-10T08:00:00.000Z',
      updatedAt: '2026-01-10T08:00:00.000Z',
    },
  },
  bursar: {
    id: 'demo-usr-bursar',
    key: 'bursar',
    label: 'Bursar',
    roleName: 'Bursar',
    fullName: 'Ms. Florence Kyomugisha',
    title: 'Bursar & Chief Accountant',
    badge: 'Financial Operations',
    email: 'bursar@stjude.academy.ug',
    phone: '+256 782 990 112',
    avatarInitials: 'FK',
    themeColor: 'amber',
    focus: 'Fee Collections, MTN & Airtel MoMo Settlements, Bank Transfers, Ledger Balance',
    defaultView: 'student-fee-accounts',
    userObject: {
      id: 'demo-usr-bursar',
      username: 'f.kyomugisha',
      fullName: 'Ms. Florence Kyomugisha',
      email: 'bursar@stjude.academy.ug',
      phone: '+256 782 990 112',
      employeeNumber: 'DEMO-EMP-003',
      role: 'Bursar',
      status: 'Active',
      failedLoginAttempts: 0,
      createdAt: '2026-01-10T08:00:00.000Z',
      updatedAt: '2026-01-10T08:00:00.000Z',
    },
  },
  accountant: {
    id: 'demo-usr-accountant',
    key: 'accountant',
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
    userObject: {
      id: 'demo-usr-accountant',
      username: 'demo.accountant',
      fullName: 'Mr. Ronald Ssekandi',
      email: 'accountant@demo.schoolsoul.local',
      phone: '+256 783 221 045',
      employeeNumber: 'DEMO-EMP-006',
      role: 'Accountant',
      status: 'Active',
      failedLoginAttempts: 0,
      createdAt: '2026-01-10T08:00:00.000Z',
      updatedAt: '2026-01-10T08:00:00.000Z',
    },
  },
  registrar: {
    id: 'demo-usr-registrar',
    key: 'registrar',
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
    userObject: {
      id: 'demo-usr-registrar',
      username: 'demo.registrar',
      fullName: 'Ms. Irene Nabukeera',
      email: 'registrar@demo.schoolsoul.local',
      phone: '+256 752 889 102',
      employeeNumber: 'DEMO-EMP-007',
      role: 'Registrar',
      status: 'Active',
      failedLoginAttempts: 0,
      createdAt: '2026-01-10T08:00:00.000Z',
      updatedAt: '2026-01-10T08:00:00.000Z',
    },
  },
  parent: {
    id: 'demo-usr-parent',
    key: 'parent',
    label: 'Parent',
    roleName: 'Parent',
    fullName: 'Mrs. Grace Nakato',
    title: 'Parent (Guardian of Samuel Kateregga)',
    badge: 'Family & Learner Passport',
    email: 'grace.nakato@parent.ug',
    phone: '+256 776 554 321',
    avatarInitials: 'GN',
    themeColor: 'purple',
    focus: 'Real-Time Fee Balances, Mobile Money Tuition Payments, Student Attendance Tracking',
    defaultView: 'parent-portal',
    userObject: {
      id: 'demo-usr-parent',
      username: 'g.nakato',
      fullName: 'Mrs. Grace Nakato',
      email: 'grace.nakato@parent.ug',
      phone: '+256 776 554 321',
      employeeNumber: 'DEMO-PAR-001',
      role: 'Parent',
      status: 'Active',
      failedLoginAttempts: 0,
      createdAt: '2026-01-10T08:00:00.000Z',
      updatedAt: '2026-01-10T08:00:00.000Z',
    },
  },
  student: {
    id: 'demo-usr-student',
    key: 'student',
    label: 'Student',
    roleName: 'Student',
    fullName: 'Samuel Kateregga',
    title: 'Student (Senior 2 Blue)',
    badge: 'Learner & Skills',
    email: 'samuel.kateregga@student.stjude.academy.ug',
    phone: '+256 750 332 110',
    avatarInitials: 'SK',
    themeColor: 'cyan',
    focus: 'Weekly Timetable, Continuous Competency Records, Homework Assignments',
    defaultView: 'dashboard',
    userObject: {
      id: 'demo-usr-student',
      username: 's.kateregga',
      fullName: 'Samuel Kateregga',
      email: 'samuel.kateregga@student.stjude.academy.ug',
      phone: '+256 750 332 110',
      employeeNumber: 'DEMO-STU-001',
      role: 'Student',
      status: 'Active',
      failedLoginAttempts: 0,
      createdAt: '2026-01-10T08:00:00.000Z',
      updatedAt: '2026-01-10T08:00:00.000Z',
    },
  },
};

// Demo State Storage Keys (strictly isolated to sessionStorage)
const DEMO_ACTIVE_KEY = 'schoolsoul_demo_active';
const DEMO_PERSONA_KEY = 'schoolsoul_demo_persona';
const DEMO_TOKEN_KEY = 'schoolsoul_demo_token';
const DEMO_OFFLINE_SIMULATED_KEY = 'schoolsoul_demo_offline';
const DEMO_ATTENDANCE_KEY = 'schoolsoul_demo_attendance';
const DEMO_CBC_MARKS_KEY = 'schoolsoul_demo_cbc_marks';
const DEMO_PAYMENTS_KEY = 'schoolsoul_demo_payments';
const DEMO_QR_REQUESTS_KEY = 'schoolsoul_demo_qr_requests';

export function isDemoModeActive(): boolean {
  if (typeof window === 'undefined') return false;
  return sessionStorage.getItem(DEMO_ACTIVE_KEY) === 'true';
}

export function getActiveDemoPersonaKey(): string {
  if (typeof window === 'undefined') return 'headteacher';
  return sessionStorage.getItem(DEMO_PERSONA_KEY) || 'headteacher';
}

export function getDemoAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  return sessionStorage.getItem(DEMO_TOKEN_KEY);
}

export function setDemoAuthToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  if (token) {
    sessionStorage.setItem(DEMO_TOKEN_KEY, token);
  } else {
    sessionStorage.removeItem(DEMO_TOKEN_KEY);
  }
}

export function setDemoModeActive(active: boolean, personaKey: string = 'headteacher'): void {
  if (typeof window === 'undefined') return;
  if (active) {
    sessionStorage.setItem(DEMO_ACTIVE_KEY, 'true');
    sessionStorage.setItem(DEMO_PERSONA_KEY, personaKey);
  } else {
    sessionStorage.removeItem(DEMO_ACTIVE_KEY);
    sessionStorage.removeItem(DEMO_PERSONA_KEY);
    sessionStorage.removeItem(DEMO_TOKEN_KEY);
    sessionStorage.removeItem(DEMO_OFFLINE_SIMULATED_KEY);
  }
}

export function isDemoOfflineSimulated(): boolean {
  if (typeof window === 'undefined') return false;
  return sessionStorage.getItem(DEMO_OFFLINE_SIMULATED_KEY) === 'true';
}

export function setDemoOfflineSimulated(simulated: boolean): void {
  if (typeof window === 'undefined') return;
  if (simulated) {
    sessionStorage.setItem(DEMO_OFFLINE_SIMULATED_KEY, 'true');
  } else {
    sessionStorage.removeItem(DEMO_OFFLINE_SIMULATED_KEY);
  }
}

// -------------------------------------------------------------
// Interactive Workflow 1: Attendance Marking & Real-Time Sync
// -------------------------------------------------------------
export interface DemoAttendanceStudent {
  id: string;
  name: string;
  regNo: string;
  status: 'PRESENT' | 'LATE' | 'ABSENT';
  remarks?: string;
}

export const INITIAL_DEMO_ATTENDANCE: DemoAttendanceStudent[] = [
  { id: 'att-1', name: 'Samuel Kateregga', regNo: 'S2B/2026/012', status: 'PRESENT' },
  { id: 'att-2', name: 'Amina Nabatanzi', regNo: 'S2B/2026/019', status: 'PRESENT' },
  { id: 'att-3', name: 'Brian Mukasa', regNo: 'S2B/2026/024', status: 'LATE', remarks: 'Arrived 8:20 AM' },
  { id: 'att-4', name: 'Joan Atuhaire', regNo: 'S2B/2026/031', status: 'PRESENT' },
  { id: 'att-5', name: 'David Ochieng', regNo: 'S2B/2026/045', status: 'ABSENT', remarks: 'Reported fever' },
];

export function getDemoAttendance(): DemoAttendanceStudent[] {
  if (typeof window === 'undefined') return INITIAL_DEMO_ATTENDANCE;
  const stored = sessionStorage.getItem(DEMO_ATTENDANCE_KEY);
  if (!stored) {
    sessionStorage.setItem(DEMO_ATTENDANCE_KEY, JSON.stringify(INITIAL_DEMO_ATTENDANCE));
    return INITIAL_DEMO_ATTENDANCE;
  }
  try {
    return JSON.parse(stored);
  } catch {
    return INITIAL_DEMO_ATTENDANCE;
  }
}

export function saveDemoAttendance(updated: DemoAttendanceStudent[]): { success: boolean; syncId: string; timestamp: string } {
  if (typeof window !== 'undefined') {
    sessionStorage.setItem(DEMO_ATTENDANCE_KEY, JSON.stringify(updated));
  }
  return {
    success: true,
    syncId: 'SYNC-LAN-' + Math.random().toString(36).substring(2, 9).toUpperCase(),
    timestamp: new Date().toLocaleTimeString(),
  };
}

// -------------------------------------------------------------
// Interactive Workflow 2: CBC Gradebook & Assessment Entry
// -------------------------------------------------------------
export interface DemoCbcRecord {
  id: string;
  studentName: string;
  subject: string;
  competenceTopic: string;
  activityOfIntegration: string;
  formativeScore: 1 | 2 | 3;
  descriptor: 'Below Basic' | 'Proficient' | 'Exceptional';
  teacherRemarks: string;
  updatedAt: string;
}

export const INITIAL_DEMO_CBC_RECORDS: DemoCbcRecord[] = [
  {
    id: 'cbc-1',
    studentName: 'Samuel Kateregga',
    subject: 'Mathematics',
    competenceTopic: 'Algebraic Expressions & Linear Equations',
    activityOfIntegration: 'Designing a School Canteen Budget Matrix',
    formativeScore: 3,
    descriptor: 'Exceptional',
    teacherRemarks: 'Demonstrated mastery in formulating multi-variable linear expressions independently.',
    updatedAt: new Date(Date.now() - 3600000).toISOString(),
  },
  {
    id: 'cbc-2',
    studentName: 'Amina Nabatanzi',
    subject: 'Integrated Science',
    competenceTopic: 'Photosynthesis & Plant Transport',
    activityOfIntegration: 'Starch Leaf Experimentation in Laboratory',
    formativeScore: 2,
    descriptor: 'Proficient',
    teacherRemarks: 'Correctly identified iodine color shifts with thorough lab notes.',
    updatedAt: new Date(Date.now() - 7200000).toISOString(),
  },
];

export function getDemoCbcRecords(): DemoCbcRecord[] {
  if (typeof window === 'undefined') return INITIAL_DEMO_CBC_RECORDS;
  const stored = sessionStorage.getItem(DEMO_CBC_MARKS_KEY);
  if (!stored) {
    sessionStorage.setItem(DEMO_CBC_MARKS_KEY, JSON.stringify(INITIAL_DEMO_CBC_RECORDS));
    return INITIAL_DEMO_CBC_RECORDS;
  }
  try {
    return JSON.parse(stored);
  } catch {
    return INITIAL_DEMO_CBC_RECORDS;
  }
}

export function addDemoCbcRecord(record: Omit<DemoCbcRecord, 'id' | 'updatedAt'>): DemoCbcRecord {
  const current = getDemoCbcRecords();
  const newRec: DemoCbcRecord = {
    ...record,
    id: 'cbc-' + Date.now(),
    updatedAt: new Date().toISOString(),
  };
  const updated = [newRec, ...current];
  if (typeof window !== 'undefined') {
    sessionStorage.setItem(DEMO_CBC_MARKS_KEY, JSON.stringify(updated));
  }
  return newRec;
}

// -------------------------------------------------------------
// Interactive Workflow 3: Fees & Instant Mobile Money / Bank
// -------------------------------------------------------------
export interface DemoPaymentRecord {
  id: string;
  receiptNumber: string;
  studentName: string;
  classGrade: string;
  amountUGX: number;
  paymentRail: 'MTN Mobile Money' | 'Airtel Money' | 'Pesapal' | 'Bank Payment';
  phoneOrAccount: string;
  transactionReference: string;
  newBalanceUGX: number;
  timestamp: string;
  verificationCode: string;
}

export const INITIAL_DEMO_PAYMENTS: DemoPaymentRecord[] = [
  {
    id: 'pay-demo-1',
    receiptNumber: 'REC-2026-0891',
    studentName: 'Samuel Kateregga',
    classGrade: 'Senior 2 Blue',
    amountUGX: 350000,
    paymentRail: 'MTN Mobile Money',
    phoneOrAccount: '+256 772 123 456',
    transactionReference: 'MTN-MM-992144810',
    newBalanceUGX: 150000,
    timestamp: 'Today, 09:14 AM',
    verificationCode: 'SS-VER-7712',
  },
];

export function getDemoPayments(): DemoPaymentRecord[] {
  if (typeof window === 'undefined') return INITIAL_DEMO_PAYMENTS;
  const stored = sessionStorage.getItem(DEMO_PAYMENTS_KEY);
  if (!stored) {
    sessionStorage.setItem(DEMO_PAYMENTS_KEY, JSON.stringify(INITIAL_DEMO_PAYMENTS));
    return INITIAL_DEMO_PAYMENTS;
  }
  try {
    return JSON.parse(stored);
  } catch {
    return INITIAL_DEMO_PAYMENTS;
  }
}

export function simulateDemoPayment(params: {
  studentName: string;
  classGrade: string;
  amountUGX: number;
  paymentRail: 'MTN Mobile Money' | 'Airtel Money' | 'Pesapal' | 'Bank Payment';
  phoneOrAccount: string;
}): DemoPaymentRecord {
  const current = getDemoPayments();
  const currentBalance = 500000;
  const newBalance = Math.max(0, currentBalance - params.amountUGX);
  const randRef =
    params.paymentRail === 'MTN Mobile Money'
      ? 'MTN-MM-' + Math.floor(100000000 + Math.random() * 900000000)
      : params.paymentRail === 'Airtel Money'
      ? 'AIR-MO-' + Math.floor(100000000 + Math.random() * 900000000)
      : params.paymentRail === 'Pesapal'
      ? 'PSP-ORD-' + Math.random().toString(36).substring(2, 10).toUpperCase()
      : 'BNK-REF-' + Math.random().toString(36).substring(2, 10).toUpperCase();

  const newRec: DemoPaymentRecord = {
    id: 'pay-demo-' + Date.now(),
    receiptNumber: 'REC-2026-' + Math.floor(1000 + Math.random() * 9000),
    studentName: params.studentName,
    classGrade: params.classGrade,
    amountUGX: params.amountUGX,
    paymentRail: params.paymentRail,
    phoneOrAccount: params.phoneOrAccount,
    transactionReference: randRef,
    newBalanceUGX: newBalance,
    timestamp: 'Just now',
    verificationCode: 'SS-VER-' + Math.floor(1000 + Math.random() * 9000),
  };

  const updated = [newRec, ...current];
  if (typeof window !== 'undefined') {
    sessionStorage.setItem(DEMO_PAYMENTS_KEY, JSON.stringify(updated));
  }
  return newRec;
}

// -------------------------------------------------------------
// Interactive Workflow 4: Universal QR School Door & Membership
// -------------------------------------------------------------
export interface DemoJoinRequest {
  id: string;
  fullName: string;
  memberType: 'Student' | 'Parent' | 'Teacher' | 'Staff';
  identifierOrPhone: string;
  details: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
  requestedAt: string;
}

export const INITIAL_DEMO_QR_REQUESTS: DemoJoinRequest[] = [
  {
    id: 'join-req-1',
    fullName: 'Moses Tumusiime',
    memberType: 'Parent',
    identifierOrPhone: '+256 782 555 444',
    details: 'Guardian of Faith Tumusiime (Admitted S.1 Green)',
    status: 'PENDING_APPROVAL',
    requestedAt: '12 mins ago',
  },
  {
    id: 'join-req-2',
    fullName: 'Sister Clare Namutebi',
    memberType: 'Staff',
    identifierOrPhone: '+256 700 889 911',
    details: 'Appointed Assistant School Nurse',
    status: 'APPROVED',
    requestedAt: 'Yesterday',
  },
];

export function getDemoJoinRequests(): DemoJoinRequest[] {
  if (typeof window === 'undefined') return INITIAL_DEMO_QR_REQUESTS;
  const stored = sessionStorage.getItem(DEMO_QR_REQUESTS_KEY);
  if (!stored) {
    sessionStorage.setItem(DEMO_QR_REQUESTS_KEY, JSON.stringify(INITIAL_DEMO_QR_REQUESTS));
    return INITIAL_DEMO_QR_REQUESTS;
  }
  try {
    return JSON.parse(stored);
  } catch {
    return INITIAL_DEMO_QR_REQUESTS;
  }
}

export function submitDemoJoinRequest(req: Omit<DemoJoinRequest, 'id' | 'status' | 'requestedAt'>): DemoJoinRequest {
  const current = getDemoJoinRequests();
  const newReq: DemoJoinRequest = {
    ...req,
    id: 'join-req-' + Date.now(),
    status: 'PENDING_APPROVAL',
    requestedAt: 'Just now',
  };
  const updated = [newReq, ...current];
  if (typeof window !== 'undefined') {
    sessionStorage.setItem(DEMO_QR_REQUESTS_KEY, JSON.stringify(updated));
  }
  return newReq;
}

export function updateDemoJoinRequestStatus(id: string, status: 'APPROVED' | 'REJECTED'): void {
  const current = getDemoJoinRequests();
  const updated = current.map((item) => (item.id === id ? { ...item, status } : item));
  if (typeof window !== 'undefined') {
    sessionStorage.setItem(DEMO_QR_REQUESTS_KEY, JSON.stringify(updated));
  }
}

// -------------------------------------------------------------
// Interactive Workflow 5: Timetable Conflict Detector
// -------------------------------------------------------------
export interface TimetableSlotItem {
  id: string;
  day: string;
  period: number;
  timeSlot: string;
  className: string;
  subject: string;
  teacher: string;
  room: string;
}

export const INITIAL_TIMETABLE_SLOTS: TimetableSlotItem[] = [
  { id: 'tt-1', day: 'Monday', period: 1, timeSlot: '08:00 - 08:45', className: 'S.2 Blue', subject: 'Mathematics', teacher: 'Mr. Patrick Okello', room: 'Classroom 2B' },
  { id: 'tt-2', day: 'Monday', period: 2, timeSlot: '08:45 - 09:30', className: 'S.3 Green', subject: 'Physics', teacher: 'Mr. Patrick Okello', room: 'Science Lab 1' },
  { id: 'tt-3', day: 'Monday', period: 3, timeSlot: '09:30 - 10:15', className: 'S.1 Red', subject: 'English', teacher: 'Mrs. Stella Babirye', room: 'Classroom 1A' },
  { id: 'tt-4', day: 'Tuesday', period: 2, timeSlot: '08:45 - 09:30', className: 'S.4 Gold', subject: 'Chemistry', teacher: 'Dr. Joseph Musoke', room: 'Science Lab 1' },
];

export function detectTimetableConflict(proposed: {
  day: string;
  period: number;
  teacher: string;
  room: string;
  className: string;
}): { hasConflict: boolean; message?: string; conflictType?: 'TEACHER' | 'ROOM' | 'CLASS' } {
  // Check against existing slots
  for (const slot of INITIAL_TIMETABLE_SLOTS) {
    if (slot.day === proposed.day && slot.period === proposed.period) {
      if (slot.teacher.toLowerCase() === proposed.teacher.toLowerCase()) {
        return {
          hasConflict: true,
          conflictType: 'TEACHER',
          message: `Collision alert: ${slot.teacher} is already assigned to ${slot.className} in ${slot.room} on ${slot.day} Period ${slot.period}.`,
        };
      }
      if (slot.room.toLowerCase() === proposed.room.toLowerCase()) {
        return {
          hasConflict: true,
          conflictType: 'ROOM',
          message: `Room conflict: ${slot.room} is already booked by ${slot.className} (${slot.teacher}) on ${slot.day} Period ${slot.period}.`,
        };
      }
      if (slot.className.toLowerCase() === proposed.className.toLowerCase()) {
        return {
          hasConflict: true,
          conflictType: 'CLASS',
          message: `Class conflict: ${slot.className} is already taking ${slot.subject} with ${slot.teacher} on ${slot.day} Period ${slot.period}.`,
        };
      }
    }
  }
  return { hasConflict: false };
}
