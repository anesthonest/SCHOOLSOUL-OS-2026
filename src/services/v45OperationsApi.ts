/**
 * SchoolSoul OS V45 — Typed Client for Connected V25/V26/V30.6 Operational APIs
 */

import { getAuthHeaders } from './api';

async function jsonRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...getAuthHeaders(),
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (HTTP ${res.status})`);
  }
  return data as T;
}

// ---------------------------------------------------------------------------
// Student Self-Service Portal
// ---------------------------------------------------------------------------
export interface StudentPortalPayload {
  success: boolean;
  sector: 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION';
  profile: {
    id: string;
    studentId?: string;
    admissionNumber: string;
    fullName: string;
    classGrade: string;
    stream: string | null;
    programmeName: string | null;
    status: string;
  } | null;
  attendance: {
    state: 'AVAILABLE' | 'NOT_RECORDED';
    total: number;
    present: number;
    late: number;
    absent: number;
    excused: number;
    ratePct: number | null;
    recent: any[];
  };
  subjects: Array<{ id: string; name: string; code: string }>;
  courseRegistrations: any[];
  cgpa: number | null;
  earnedCredits: number;
  timetable: Array<{ day: string; startTime: string; endTime: string; subjectName: string; room: string | null }>;
  recentMarks: any[];
  reportCards: Array<{
    id: string;
    term: string;
    academicYear: string;
    averageScore: number | null;
    overallGrade: string | null;
    isFeeBlocked: boolean;
    subjectGrades: any[];
    pdfUrl: string | null;
  }>;
  transcriptPdfUrl: string | null;
  fees: {
    state: 'AVAILABLE' | 'NOT_RECORDED';
    ledgerScope: 'SCHOOL_FEES';
    totalBilledUGX: number | null;
    totalPaidUGX: number | null;
    outstandingBalanceUGX: number | null;
    currency: string;
    status: string;
    statementPdfUrl: string | null;
    clearancePdfUrl: string | null;
  };
  receipts: Array<{ id: string; receiptNumber: string; amountUGX: number; issuedAt: string }>;
  recentPayments: any[];
  announcements: any[];
}

export const fetchStudentPortal = () =>
  jsonRequest<StudentPortalPayload>('/api/v306/ops/portal/student');

// ---------------------------------------------------------------------------
// Primary: Meals, Transport & PLE Readiness (Internal Practice Only)
// ---------------------------------------------------------------------------
export const fetchPrimaryMealsTransport = () =>
  jsonRequest<{ success: boolean; storageEngine: string; logs: any[] }>('/api/v25/primary/meals-transport');

export const logPrimaryMealOrTransport = (payload: {
  type: 'MEAL' | 'TRANSPORT';
  date?: string;
  studentId?: string;
  routeOrMealPlan: string;
  status: string;
  notes?: string;
}) =>
  jsonRequest<{ success: boolean; entry: any }>('/api/v25/primary/meals-transport', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const fetchPrimaryPleReadiness = (academicYear?: string) =>
  jsonRequest<{ success: boolean; officialUnebConnected: boolean; records: any[] }>(
    `/api/v26/primary/ple-readiness${academicYear ? `?academicYear=${encodeURIComponent(academicYear)}` : ''}`
  );

export const savePrimaryPleReadiness = (payload: {
  studentId: string;
  academicYear: string;
  term: string;
  subjectScores: Record<string, number>;
  practiceAggregate?: number | null;
  readinessBand: string;
  teacherNotes?: string;
}) =>
  jsonRequest<{ success: boolean; officialUnebConnected: boolean; record: any }>('/api/v26/primary/ple-readiness', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

// ---------------------------------------------------------------------------
// Secondary: Boarding Daily Ops (Roll Call, House Points, Pocket Money)
// ---------------------------------------------------------------------------
export const fetchSecondaryBoardingSummary = () =>
  jsonRequest<{
    success: boolean;
    attendanceLogs: any[];
    housePoints: any[];
    pocketMoney: any[];
  }>('/api/v25/boarding/summary');

export const recordBoardingAttendance = (payload: {
  dormitoryId?: string;
  studentId: string;
  date?: string;
  session?: string;
  status: string;
}) =>
  jsonRequest<{ success: boolean; entry: any }>('/api/v25/boarding/attendance', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const recordHousePoints = (payload: {
  houseName: string;
  studentId?: string;
  points: number;
  reason?: string;
}) =>
  jsonRequest<{ success: boolean; entry: any }>('/api/v25/boarding/house-points', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const recordPocketMoneyTransaction = (payload: {
  studentId: string;
  type: 'DEPOSIT' | 'WITHDRAWAL';
  amount: number;
  notes?: string;
}) =>
  jsonRequest<{ success: boolean; entry: any }>('/api/v25/boarding/pocket-money', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

// ---------------------------------------------------------------------------
// Higher Education & TVET: Practical Competency Assessments
// ---------------------------------------------------------------------------
export const fetchTvetAssessments = (studentId?: string) =>
  jsonRequest<{ success: boolean; records: any[] }>(
    `/api/v26/higher-ed/tvet-assessments${studentId ? `?studentId=${encodeURIComponent(studentId)}` : ''}`
  );

export const createTvetAssessment = (payload: {
  studentId: string;
  assessmentType?: string;
  moduleOrUnit: string;
  competencyStatus: 'COMPETENT' | 'NOT_YET_COMPETENT' | 'IN_PROGRESS';
  equipmentUsed?: string;
  supervisorName?: string;
  supervisorEvaluation?: string;
  assessedDate?: string;
}) =>
  jsonRequest<{ success: boolean; record: any }>('/api/v26/higher-ed/tvet-assessments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

// ---------------------------------------------------------------------------
// Shared Finance: Payment Reference Reconciliations & Statements
// ---------------------------------------------------------------------------
export const fetchFinanceReconciliations = () =>
  jsonRequest<{ success: boolean; reconciliations: any[] }>('/api/v26/finance/reconciliations');

export const createFinanceReconciliation = (payload: {
  ledgerScope?: 'SCHOOL_FEES' | 'SCHOOL_MARKET' | 'SAAS_SUBSCRIPTION';
  accountLabel: string;
  statementDate: string;
  statementBalance: number;
  cashbookBalance: number;
  unmatchedItems?: Array<{ reference: string; amount: number; reason: string }>;
}) =>
  jsonRequest<{ success: boolean; reconciliation: any }>('/api/v26/finance/reconciliations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

// ---------------------------------------------------------------------------
// Shared Communications: Provider Readiness & Honest Logs
// ---------------------------------------------------------------------------
export const fetchCommunicationProviderStatus = () =>
  jsonRequest<{ success: boolean; providers: Array<{ id: string; state: string; label?: string }> }>('/api/v25/providers/status');

export const fetchV25Communications = () =>
  jsonRequest<{ success: boolean; messages: any[] }>('/api/v25/communications');

export const dispatchV25Communication = (payload: {
  channel: 'SMS' | 'WHATSAPP' | 'USSD' | 'EMAIL' | 'NOTICE';
  recipientContact?: string;
  audienceScope?: string;
  targetRef?: string;
  subject?: string;
  messageBody: string;
  consentVerified?: boolean;
}) =>
  jsonRequest<{
    success: boolean;
    simulatedDelivery: boolean;
    providerStatus: string;
    deliveryStatus: string;
    message: any;
  }>('/api/v25/communications/send', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
