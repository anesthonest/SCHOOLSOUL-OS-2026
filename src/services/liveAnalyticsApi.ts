/**
 * SchoolSoul OS V46 — Typed Frontend Client for Live Historical Intelligence APIs
 */

import { getAuthHeaders } from './api';

export interface LiveFinancialIntelligence {
  generatedAt: string;
  schoolId: string;
  schoolName: string;
  sector: string;
  currency: string;
  isDemoTenant: boolean;
  dataState: 'AVAILABLE' | 'NOT_RECORDED';
  provenance: {
    accounts: {
      REAL_INSTITUTIONAL_DATA: number;
      IMPORTED_INSTITUTIONAL_DATA: number;
      SYNTHETIC_DEMO_DATA: number;
      TEST_DATA: number;
      excludedFromRealMetrics: number;
    };
    payments: {
      REAL_INSTITUTIONAL_DATA: number;
      IMPORTED_INSTITUTIONAL_DATA: number;
      SYNTHETIC_DEMO_DATA: number;
      TEST_DATA: number;
      excludedFromRealMetrics: number;
    };
  };
  ledgers: {
    SCHOOL_FEES: {
      accountsCount: number;
      totalBilledUGX: number;
      totalCollectedUGX: number;
      totalOutstandingUGX: number;
      collectionRatePct: number | null;
      settledTxCount: number;
    };
    SCHOOL_MARKET: {
      ordersCount: number;
      settledTotalUGX: number;
      separateLedger: boolean;
    };
    SAAS_SUBSCRIPTION: {
      txCount: number;
      settledTotalUGX: number;
      separateLedger: boolean;
    };
  };
  expenditure: {
    state: 'AVAILABLE' | 'NOT_RECORDED';
    totalRecordedUGX: number | null;
    budgetAllocatedUGX: number | null;
    budgetCount: number;
    budgetVarianceUGX: number | null;
    netCashflowUGX: number | null;
  };
  monthlySeries: Array<{ month: string; incomeUGX: number; expenditureUGX: number; txCount: number }>;
  periodComparison: {
    latestMonth: { month: string; incomeUGX: number; expenditureUGX: number; txCount: number } | null;
    previousMonth: { month: string; incomeUGX: number; expenditureUGX: number; txCount: number } | null;
    incomeDeltaPct: number | null;
  };
  feeAgeing: Record<'0-30' | '31-60' | '61-90' | '90+', { count: number; amount: number }>;
  byClassOrProgramme: Array<{
    label: string;
    studentCount: number;
    billed: number;
    paid: number;
    outstanding: number;
  }>;
  reconciliationSummary: {
    totalCount: number;
    reconciledCount: number;
    openDiscrepanciesCount: number;
    totalAbsVarianceUGX: number;
  };
  forecast: {
    status: 'AVAILABLE' | 'INSUFFICIENT_DATA';
    isForecast: true;
    method: string;
    sampleMonths: number;
    projectedMonthlyIncomeUGX: number | null;
    projectedMonthlyExpenditureUGX: number | null;
    confidence: string;
    assumptions: string[];
    reason: string | null;
  };
}

export interface LiveSchoolIntelligence {
  generatedAt: string;
  schoolId: string;
  schoolName: string;
  sector: string;
  isDemoTenant: boolean;
  provenance: {
    students: { excludedFromRealMetrics: number; REAL_INSTITUTIONAL_DATA: number; IMPORTED_INSTITUTIONAL_DATA: number };
    attendance: { excludedFromRealMetrics: number };
    marks: { excludedFromRealMetrics: number };
  };
  enrolment: {
    totalRecorded: number;
    activeCount: number;
    withdrawnCount: number;
    transferredCount: number;
    graduatedCount: number;
    retentionRatePct: number | null;
    byClassOrProgramme: Array<{ label: string; count: number }>;
    trend: Array<{ month: string; newEnrolments: number }>;
  };
  attendance: {
    state: 'AVAILABLE' | 'NOT_RECORDED';
    totalRecords: number;
    ratePct: number | null;
    trend: Array<{ month: string; recordsCount: number; ratePct: number | null; absentCount: number }>;
  };
  academics: {
    state: 'AVAILABLE' | 'NOT_RECORDED';
    recordedMarksCount: number;
    meanScorePct: number | null;
    approvedReportCardsCount: number;
    pendingMarkSheetsCount: number;
    gradeDistribution: Record<string, number>;
    subjectPerformance: Array<{ subject: string; records: number; meanScorePct: number; passRatePct: number }>;
    sectorIntelligence: Record<string, any>;
  };
  staffing: {
    totalStaff: number;
    attendanceState: 'AVAILABLE' | 'NOT_RECORDED';
    attendanceRatePct: number | null;
    workload: Array<{
      staffId: string;
      fullName: string;
      department: string;
      assignedClassesCount: number;
      assignedSubjectsCount: number;
      attendanceRatePct: number | null;
    }>;
  };
  earlyWarnings: {
    totalFlagged: number;
    highSeverityCount: number;
    items: Array<{
      studentId: string;
      studentName: string;
      classGrade: string;
      severity: 'HIGH' | 'MEDIUM';
      evidence: string[];
    }>;
  };
}

export async function fetchLiveFinancialIntelligence(): Promise<LiveFinancialIntelligence> {
  const res = await fetch('/api/intelligence/financial-live', { headers: getAuthHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Failed to load financial intelligence (HTTP ${res.status})`);
  return data as LiveFinancialIntelligence;
}

export async function fetchLiveSchoolIntelligence(): Promise<LiveSchoolIntelligence> {
  const res = await fetch('/api/intelligence/school-live', { headers: getAuthHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Failed to load school intelligence (HTTP ${res.status})`);
  return data as LiveSchoolIntelligence;
}

export async function downloadIntelligenceCsv(kind: 'financial' | 'school'): Promise<void> {
  const res = await fetch(`/api/intelligence/export/${kind}-csv`, { headers: getAuthHeaders() });
  if (!res.ok) throw new Error(`Export failed (HTTP ${res.status})`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${kind}-intelligence-export.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
