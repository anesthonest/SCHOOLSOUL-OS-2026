/**
 * SchoolSoul OS V46 — Live Historical Financial, Academic & Operational Intelligence Engine
 * Zero fabricated defaults. Excludes SYNTHETIC_DEMO_DATA and TEST_DATA from real institution metrics.
 * Enforces strict 3-ledger separation: SCHOOL_FEES vs SCHOOL_MARKET vs SAAS_SUBSCRIPTION.
 */

import { belongsToTenant } from '../middleware/authMiddleware';

export interface ProvenanceCounts {
  REAL_INSTITUTIONAL_DATA: number;
  IMPORTED_INSTITUTIONAL_DATA: number;
  SYNTHETIC_DEMO_DATA: number;
  TEST_DATA: number;
  excludedFromRealMetrics: number;
}

function normalizeProvenance(record: any): keyof Omit<ProvenanceCounts, 'excludedFromRealMetrics'> {
  const raw = String(record?.dataProvenance || 'REAL_INSTITUTIONAL_DATA').toUpperCase();
  if (raw === 'IMPORTED_INSTITUTIONAL_DATA') return 'IMPORTED_INSTITUTIONAL_DATA';
  if (raw === 'SYNTHETIC_DEMO_DATA') return 'SYNTHETIC_DEMO_DATA';
  if (raw === 'TEST_DATA') return 'TEST_DATA';
  return 'REAL_INSTITUTIONAL_DATA';
}

function isProductionRecord(record: any, isDemoTenant: boolean): boolean {
  if (isDemoTenant) return true;
  const prov = normalizeProvenance(record);
  return prov !== 'SYNTHETIC_DEMO_DATA' && prov !== 'TEST_DATA';
}

function extractMonthKey(value: any): string | null {
  if (!value) return null;
  const str = String(value);
  const match = str.match(/^(\d{4}-\d{2})/);
  if (match) return match[1];
  const parsed = Date.parse(str);
  if (!Number.isFinite(parsed)) return null;
  return new Date(parsed).toISOString().slice(0, 7);
}

function daysSince(value: any): number | null {
  if (!value) return null;
  const parsed = Date.parse(String(value));
  if (!Number.isFinite(parsed)) return null;
  return Math.max(0, Math.floor((Date.now() - parsed) / (1000 * 60 * 60 * 24)));
}

function countProvenance(records: any[]): ProvenanceCounts {
  const counts: ProvenanceCounts = {
    REAL_INSTITUTIONAL_DATA: 0,
    IMPORTED_INSTITUTIONAL_DATA: 0,
    SYNTHETIC_DEMO_DATA: 0,
    TEST_DATA: 0,
    excludedFromRealMetrics: 0,
  };
  for (const r of records) {
    const p = normalizeProvenance(r);
    counts[p] += 1;
    if (p === 'SYNTHETIC_DEMO_DATA' || p === 'TEST_DATA') {
      counts.excludedFromRealMetrics += 1;
    }
  }
  return counts;
}

function resolveInstMeta(db: any, schoolId: string) {
  const inst = (Array.isArray(db?.v17Institutions) ? db.v17Institutions : []).find(
    (i: any) => i.id === schoolId || i.schoolId === schoolId
  );
  const sector = String(inst?.educationSector || inst?.sector || db?.schoolProfile?.educationSector || 'SECONDARY').toUpperCase();
  const name = inst?.schoolName || inst?.name || db?.schoolProfile?.schoolName || schoolId;
  const isDemoTenant = Boolean(inst?.isDemo || inst?.environment === 'DEMO' || schoolId.includes('demo'));
  const currency = inst?.currency || db?.schoolProfile?.currency || 'UGX';
  return { inst, sector, name, isDemoTenant, currency };
}

function paymentAmount(p: any): number {
  return Number(p?.amountUGX ?? p?.amountPaidUGX ?? p?.amount ?? 0);
}

function isSettledPayment(p: any): boolean {
  const st = String(p?.status || '').toUpperCase();
  return st === 'COMPLETED' || st === 'VERIFIED' || st === 'SETTLED' || st === 'PAID';
}

export function computeFinancialIntelligence(db: any, schoolId: string) {
  const meta = resolveInstMeta(db, schoolId);
  const allStudents = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  const studentMap = new Map<string, any>();
  for (const s of allStudents) {
    studentMap.set(String(s.id), s);
    if (s.studentId) studentMap.set(String(s.studentId), s);
  }

  const rawAccounts = (db.studentFeeAccounts || []).filter((f: any) => belongsToTenant(f.schoolId, schoolId));
  const accounts = rawAccounts.filter((f: any) => isProductionRecord(f, meta.isDemoTenant));

  const rawPayments = (db.paymentRecords || []).filter((p: any) => belongsToTenant(p.schoolId, schoolId));
  const payments = rawPayments.filter((p: any) => isProductionRecord(p, meta.isDemoTenant));

  // Strict 3-ledger separation
  const feePayments = payments.filter(
    (p: any) => p.ledgerScope !== 'SCHOOL_MARKET' && p.ledgerScope !== 'SAAS_SUBSCRIPTION'
  );
  const marketPayments = payments.filter((p: any) => p.ledgerScope === 'SCHOOL_MARKET');
  const saasPayments = payments.filter((p: any) => p.ledgerScope === 'SAAS_SUBSCRIPTION');

  const settledFeePayments = feePayments.filter(isSettledPayment);
  const marketOrders = ((db as any).marketOrders || []).filter(
    (o: any) => belongsToTenant(o.schoolId, schoolId) && isProductionRecord(o, meta.isDemoTenant)
  );
  const settledMarketTotal =
    marketPayments.filter(isSettledPayment).reduce((s: number, p: any) => s + paymentAmount(p), 0) ||
    marketOrders
      .filter((o: any) => ['PAID', 'COMPLETED', 'DELIVERED', 'FULFILLED'].includes(String(o.status || '').toUpperCase()))
      .reduce((s: number, o: any) => s + Number(o.totalAmountUGX ?? o.totalAmount ?? o.subtotalUGX ?? 0), 0);
  const settledSaasTotal = saasPayments.filter(isSettledPayment).reduce((s: number, p: any) => s + paymentAmount(p), 0);

  // Recalculate fee totals per account from settled SCHOOL_FEES payments when present
  const paidByStudent = new Map<string, number>();
  for (const p of settledFeePayments) {
    if (!p.studentId) continue;
    const key = String(p.studentId);
    paidByStudent.set(key, (paidByStudent.get(key) || 0) + paymentAmount(p));
  }

  let totalBilled = 0;
  let totalPaidFromAccounts = 0;
  let totalOutstanding = 0;

  const ageingBuckets: Record<'0-30' | '31-60' | '61-90' | '90+', { count: number; amount: number }> = {
    '0-30': { count: 0, amount: 0 },
    '31-60': { count: 0, amount: 0 },
    '61-90': { count: 0, amount: 0 },
    '90+': { count: 0, amount: 0 },
  };

  const classMap = new Map<string, { label: string; studentCount: number; billed: number; paid: number; outstanding: number }>();

  for (const acc of accounts) {
    const billed = Number(acc.netBilledUGX ?? acc.totalBilledUGX ?? 0);
    const paidFromTx = paidByStudent.get(String(acc.studentId));
    const paid = paidFromTx !== undefined ? paidFromTx : Number(acc.totalPaidUGX ?? 0);
    const outstanding = Math.max(0, billed - paid);

    totalBilled += billed;
    totalPaidFromAccounts += paid;
    totalOutstanding += outstanding;

    if (outstanding > 0) {
      const age = daysSince(acc.dueDate || acc.createdAt || acc.updatedAt) ?? 0;
      const bucket = age <= 30 ? '0-30' : age <= 60 ? '31-60' : age <= 90 ? '61-90' : '90+';
      ageingBuckets[bucket].count += 1;
      ageingBuckets[bucket].amount += outstanding;
    }

    const stu = studentMap.get(String(acc.studentId));
    const groupLabel = String(
      stu?.programmeName || stu?.classGrade || acc.classGrade || acc.programmeName || 'Unassigned'
    );
    const curr = classMap.get(groupLabel) || { label: groupLabel, studentCount: 0, billed: 0, paid: 0, outstanding: 0 };
    curr.studentCount += 1;
    curr.billed += billed;
    curr.paid += paid;
    curr.outstanding += outstanding;
    classMap.set(groupLabel, curr);
  }

  const totalCollected = settledFeePayments.length > 0
    ? settledFeePayments.reduce((s: number, p: any) => s + paymentAmount(p), 0)
    : totalPaidFromAccounts;

  const collectionRatePct = totalBilled > 0 ? Math.round((Math.min(totalBilled, totalCollected) / totalBilled) * 1000) / 10 : null;

  // Recorded expenditure (budgets actualSpent or procurement approved/paid expenses)
  const budgets = (db.budgets || []).filter(
    (b: any) => belongsToTenant(b.schoolId, schoolId) && isProductionRecord(b, meta.isDemoTenant)
  );
  const procurement = (db.v15ProcurementRequests || []).filter(
    (p: any) => belongsToTenant(p.schoolId, schoolId) && isProductionRecord(p, meta.isDemoTenant)
  );
  const totalBudgetAllocated = budgets.reduce((s: number, b: any) => s + Number(b.allocatedAmountUGX ?? b.allocatedAmount ?? b.amount ?? 0), 0);
  const budgetActualSpent = budgets.reduce((s: number, b: any) => s + Number(b.spentAmountUGX ?? b.actualSpent ?? b.spent ?? 0), 0);
  const rawExpenses = (Array.isArray((db as any).expenses) ? (db as any).expenses : []).filter(
    (e: any) => belongsToTenant(e.schoolId, schoolId) && isProductionRecord(e, meta.isDemoTenant)
  );
  const expenseRecordsTotal = rawExpenses.reduce((s: number, e: any) => s + Number(e.amountUGX ?? e.amount ?? 0), 0);
  const approvedProcurementTotal = procurement
    .filter((p: any) => ['APPROVED', 'PAID', 'COMPLETED', 'DELIVERED'].includes(String(p.status || p.stage || '').toUpperCase()))
    .reduce((s: number, p: any) => s + Number(p.estimatedTotalUGX ?? p.totalAmountUGX ?? p.amount ?? 0), 0);
  const totalExpenditureRecorded = expenseRecordsTotal + approvedProcurementTotal || budgetActualSpent;
  const hasExpenditureData = rawExpenses.length > 0 || approvedProcurementTotal > 0 || budgetActualSpent > 0;

  // Monthly historical trend series (actual recorded SCHOOL_FEES inflows vs recorded outflows)
  const monthlyMap = new Map<string, { month: string; incomeUGX: number; expenditureUGX: number; txCount: number }>();
  for (const p of settledFeePayments) {
    const mk = extractMonthKey(p.paymentDate || p.date || p.timestamp || p.createdAt);
    if (!mk) continue;
    const curr = monthlyMap.get(mk) || { month: mk, incomeUGX: 0, expenditureUGX: 0, txCount: 0 };
    curr.incomeUGX += paymentAmount(p);
    curr.txCount += 1;
    monthlyMap.set(mk, curr);
  }
  for (const e of rawExpenses) {
    const mk = extractMonthKey(e.date || e.createdAt);
    if (!mk) continue;
    const curr = monthlyMap.get(mk) || { month: mk, incomeUGX: 0, expenditureUGX: 0, txCount: 0 };
    curr.expenditureUGX += Number(e.amountUGX ?? e.amount ?? 0);
    monthlyMap.set(mk, curr);
  }
  const monthlySeries = Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month));

  // Period-over-period comparison (latest vs previous month if >= 2 months)
  const latestMonth = monthlySeries.length >= 1 ? monthlySeries[monthlySeries.length - 1] : null;
  const prevMonth = monthlySeries.length >= 2 ? monthlySeries[monthlySeries.length - 2] : null;
  const incomeDeltaPct =
    latestMonth && prevMonth && prevMonth.incomeUGX > 0
      ? Math.round(((latestMonth.incomeUGX - prevMonth.incomeUGX) / prevMonth.incomeUGX) * 1000) / 10
      : null;

  // Reconciliation summary
  const reconciliations = (Array.isArray((db as any).v26BankReconciliations) ? (db as any).v26BankReconciliations : []).filter(
    (r: any) => belongsToTenant(r.schoolId, schoolId)
  );
  const openDiscrepancies = reconciliations.filter((r: any) => r.status === 'DISCREPANCY_OPEN');
  const totalAbsVariance = reconciliations.reduce((s: number, r: any) => s + Math.abs(Number(r.variance || 0)), 0);

  // Transparent Historical Forecast — strictly INSUFFICIENT_DATA if < 2 months of real payments
  const monthsWithIncome = monthlySeries.filter((m) => m.incomeUGX > 0);
  const forecast =
    monthsWithIncome.length >= 2
      ? {
          status: 'AVAILABLE' as const,
          isForecast: true,
          method: 'Simple Moving Average of recorded monthly settled SCHOOL_FEES inflows',
          sampleMonths: monthsWithIncome.length,
          projectedMonthlyIncomeUGX: Math.round(
            monthsWithIncome.reduce((s, m) => s + m.incomeUGX, 0) / monthsWithIncome.length
          ),
          projectedMonthlyExpenditureUGX: hasExpenditureData
            ? Math.round(totalExpenditureRecorded / Math.max(1, monthsWithIncome.length))
            : null,
          confidence: monthsWithIncome.length >= 6 ? 'MEDIUM' : 'LOW',
          assumptions: [
            `Derived exclusively from ${monthsWithIncome.length} historical month(s) of settled SCHOOL_FEES transactions.`,
            'Excludes SCHOOL_MARKET, SAAS_SUBSCRIPTION, SYNTHETIC_DEMO_DATA, and TEST_DATA.',
          ],
          reason: null,
        }
      : {
          status: 'INSUFFICIENT_DATA' as const,
          isForecast: true,
          method: 'Simple Moving Average (requires >= 2 distinct historical months)',
          sampleMonths: monthsWithIncome.length,
          projectedMonthlyIncomeUGX: null,
          projectedMonthlyExpenditureUGX: null,
          confidence: 'NONE',
          assumptions: [],
          reason: `Only ${monthsWithIncome.length} month(s) of settled SCHOOL_FEES history recorded. At least 2 months are required to compute a historical forecast.`,
        };

  return {
    generatedAt: new Date().toISOString(),
    schoolId,
    schoolName: meta.name,
    sector: meta.sector,
    currency: meta.currency,
    isDemoTenant: meta.isDemoTenant,
    dataState: accounts.length === 0 && payments.length === 0 ? 'NOT_RECORDED' : 'AVAILABLE',
    provenance: {
      accounts: countProvenance(rawAccounts),
      payments: countProvenance(rawPayments),
    },
    ledgers: {
      SCHOOL_FEES: {
        accountsCount: accounts.length,
        totalBilledUGX: totalBilled,
        totalCollectedUGX: totalCollected,
        totalOutstandingUGX: totalOutstanding,
        collectionRatePct,
        settledTxCount: settledFeePayments.length,
      },
      SCHOOL_MARKET: {
        ordersCount: marketOrders.length,
        settledTotalUGX: settledMarketTotal,
        separateLedger: true,
      },
      SAAS_SUBSCRIPTION: {
        txCount: saasPayments.length,
        settledTotalUGX: settledSaasTotal,
        separateLedger: true,
      },
    },
    expenditure: {
      state: hasExpenditureData ? 'AVAILABLE' : 'NOT_RECORDED',
      totalRecordedUGX: hasExpenditureData ? totalExpenditureRecorded : null,
      budgetAllocatedUGX: budgets.length > 0 ? totalBudgetAllocated : null,
      budgetCount: budgets.length,
      budgetVarianceUGX:
        budgets.length > 0 && hasExpenditureData ? totalBudgetAllocated - totalExpenditureRecorded : null,
      netCashflowUGX: hasExpenditureData ? totalCollected - totalExpenditureRecorded : null,
    },
    monthlySeries,
    periodComparison: {
      latestMonth,
      previousMonth: prevMonth,
      incomeDeltaPct,
    },
    feeAgeing: ageingBuckets,
    byClassOrProgramme: Array.from(classMap.values()).sort((a, b) => b.outstanding - a.outstanding),
    reconciliationSummary: {
      totalCount: reconciliations.length,
      reconciledCount: reconciliations.filter((r: any) => r.status === 'RECONCILED').length,
      openDiscrepanciesCount: openDiscrepancies.length,
      totalAbsVarianceUGX: totalAbsVariance,
    },
    forecast,
  };
}

export function computeSchoolIntelligence(db: any, schoolId: string) {
  const meta = resolveInstMeta(db, schoolId);

  const rawStudents = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  const students = rawStudents.filter((s: any) => isProductionRecord(s, meta.isDemoTenant));
  const activeStudents = students.filter((s: any) => !['Withdrawn', 'Transferred Out', 'Graduated'].includes(String(s.status || 'Active')));
  const withdrawnCount = students.filter((s: any) => String(s.status || '') === 'Withdrawn').length;
  const transferredCount = students.filter((s: any) => String(s.status || '') === 'Transferred Out').length;
  const graduatedCount = students.filter((s: any) => String(s.status || '') === 'Graduated').length;

  const enrolmentByMonthMap = new Map<string, number>();
  const classBreakdownMap = new Map<string, number>();
  for (const s of activeStudents) {
    const mk = extractMonthKey(s.enrolmentDate || s.createdAt);
    if (mk) enrolmentByMonthMap.set(mk, (enrolmentByMonthMap.get(mk) || 0) + 1);
    const label = String(s.programmeName || s.classGrade || 'Unassigned');
    classBreakdownMap.set(label, (classBreakdownMap.get(label) || 0) + 1);
  }
  const enrolmentTrend = Array.from(enrolmentByMonthMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, count]) => ({ month, newEnrolments: count }));

  // Attendance analytics
  const rawAtt = (db.studentAttendance || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
  const attendance = rawAtt.filter((a: any) => isProductionRecord(a, meta.isDemoTenant));
  const presentOrLate = attendance.filter((a: any) => a.status === 'Present' || a.status === 'Late').length;
  const attendanceRatePct = attendance.length > 0 ? Math.round((presentOrLate / attendance.length) * 1000) / 10 : null;

  const attByMonth = new Map<string, { month: string; total: number; presentOrLate: number; absent: number }>();
  const attByStudent = new Map<string, { total: number; presentOrLate: number; absent: number }>();
  for (const a of attendance) {
    const mk = extractMonthKey(a.date || a.createdAt);
    if (mk) {
      const m = attByMonth.get(mk) || { month: mk, total: 0, presentOrLate: 0, absent: 0 };
      m.total += 1;
      if (a.status === 'Present' || a.status === 'Late') m.presentOrLate += 1;
      if (a.status === 'Absent') m.absent += 1;
      attByMonth.set(mk, m);
    }
    if (a.studentId) {
      const key = String(a.studentId);
      const st = attByStudent.get(key) || { total: 0, presentOrLate: 0, absent: 0 };
      st.total += 1;
      if (a.status === 'Present' || a.status === 'Late') st.presentOrLate += 1;
      if (a.status === 'Absent') st.absent += 1;
      attByStudent.set(key, st);
    }
  }
  const attendanceTrend = Array.from(attByMonth.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((m) => ({
      month: m.month,
      recordsCount: m.total,
      ratePct: m.total > 0 ? Math.round((m.presentOrLate / m.total) * 1000) / 10 : null,
      absentCount: m.absent,
    }));

  // Academic marks & report cards
  const rawMarks = (db.studentMarks || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId));
  const marks = rawMarks.filter((m: any) => isProductionRecord(m, meta.isDemoTenant));
  const scoredMarks = marks.filter((m: any) => Number.isFinite(Number(m.score ?? m.totalScore)));
  const meanScorePct =
    scoredMarks.length > 0
      ? Math.round((scoredMarks.reduce((s: number, m: any) => s + Number(m.score ?? m.totalScore), 0) / scoredMarks.length) * 10) / 10
      : null;

  const subjectPerfMap = new Map<string, { subject: string; count: number; total: number; passCount: number }>();
  const marksByStudent = new Map<string, number[]>();
  const gradeDist: Record<string, number> = {};
  for (const m of scoredMarks) {
    const score = Number(m.score ?? m.totalScore);
    const subj = String(m.subjectName || m.subjectCode || m.subjectId || 'Unspecified');
    const sRec = subjectPerfMap.get(subj) || { subject: subj, count: 0, total: 0, passCount: 0 };
    sRec.count += 1;
    sRec.total += score;
    if (score >= 50) sRec.passCount += 1;
    subjectPerfMap.set(subj, sRec);

    if (m.studentId) {
      const k = String(m.studentId);
      const arr = marksByStudent.get(k) || [];
      arr.push(score);
      marksByStudent.set(k, arr);
    }
    const g = String(m.grade || 'Ungraded');
    gradeDist[g] = (gradeDist[g] || 0) + 1;
  }

  const subjectPerformance = Array.from(subjectPerfMap.values())
    .map((s) => ({
      subject: s.subject,
      records: s.count,
      meanScorePct: Math.round((s.total / s.count) * 10) / 10,
      passRatePct: Math.round((s.passCount / s.count) * 1000) / 10,
    }))
    .sort((a, b) => b.records - a.records);

  const reportCards = (db.reportCards || []).filter(
    (rc: any) => belongsToTenant(rc.schoolId, schoolId) && isProductionRecord(rc, meta.isDemoTenant)
  );
  const markSheets = (db.markSheets || []).filter((ms: any) => belongsToTenant(ms.schoolId, schoolId));
  const pendingMarkSheets = markSheets.filter((ms: any) => ms.status !== 'Approved' && ms.status !== 'Published').length;

  // Sector-specific academic intelligence
  let sectorIntelligence: Record<string, any> = {};
  if (meta.sector === 'PRIMARY') {
    const ple = (Array.isArray((db as any).v26PleReadinessRecords) ? (db as any).v26PleReadinessRecords : []).filter((r: any) =>
      belongsToTenant(r.schoolId, schoolId)
    );
    const bandCounts: Record<string, number> = {};
    for (const r of ple) {
      const b = String(r.readinessBand || 'UNCLASSIFIED');
      bandCounts[b] = (bandCounts[b] || 0) + 1;
    }
    sectorIntelligence = {
      sector: 'PRIMARY',
      pleReadinessCount: ple.length,
      officialUnebConnected: false,
      readinessBands: bandCounts,
      learningAreasTracked: subjectPerformance.length,
    };
  } else if (meta.sector === 'HIGHER_EDUCATION') {
    const regs = (Array.isArray((db as any).courseRegistrations) ? (db as any).courseRegistrations : []).filter((r: any) =>
      belongsToTenant(r.schoolId, schoolId)
    );
    const completed = regs.filter((r: any) => r.status === 'Completed' && typeof r.gradePoint === 'number');
    const totalCreds = completed.reduce((s: number, r: any) => s + Number(r.creditUnits || 0), 0);
    const avgCgpa =
      totalCreds > 0
        ? Math.round((completed.reduce((s: number, r: any) => s + Number(r.gradePoint) * Number(r.creditUnits || 0), 0) / totalCreds) * 100) / 100
        : null;
    const tvet = (Array.isArray((db as any).v26TvetAssessments) ? (db as any).v26TvetAssessments : []).filter((r: any) =>
      belongsToTenant(r.schoolId, schoolId)
    );
    const tvetCounts = {
      COMPETENT: tvet.filter((t: any) => t.competencyStatus === 'COMPETENT').length,
      NOT_YET_COMPETENT: tvet.filter((t: any) => t.competencyStatus === 'NOT_YET_COMPETENT').length,
      IN_PROGRESS: tvet.filter((t: any) => t.competencyStatus === 'IN_PROGRESS').length,
    };
    const internships = (Array.isArray((db as any).internships) ? (db as any).internships : []).filter((r: any) =>
      belongsToTenant(r.schoolId, schoolId)
    );
    sectorIntelligence = {
      sector: 'HIGHER_EDUCATION',
      courseRegistrationsCount: regs.length,
      completedCoursesCount: completed.length,
      passedCoursesCount: completed.filter((c: any) => c.passed).length,
      repeatOrFailedCount: completed.filter((c: any) => c.passed === false).length,
      meanCgpa: avgCgpa,
      tvetAssessmentsTotal: tvet.length,
      tvetStatusBreakdown: tvetCounts,
      internshipsCount: internships.length,
    };
  } else {
    const aLevelCombos = (Array.isArray((db as any).aLevelCombinations) ? (db as any).aLevelCombinations : []).filter((c: any) =>
      belongsToTenant(c.schoolId, schoolId)
    );
    const dorms = (Array.isArray((db as any).dormitories) ? (db as any).dormitories : []).filter((d: any) =>
      belongsToTenant(d.schoolId, schoolId)
    );
    const exeats = (Array.isArray((db as any).exeatPasses) ? (db as any).exeatPasses : []).filter((e: any) =>
      belongsToTenant(e.schoolId, schoolId)
    );
    sectorIntelligence = {
      sector: 'SECONDARY',
      aLevelCombinationsCount: aLevelCombos.length,
      dormitoriesCount: dorms.length,
      activeExeatsCount: exeats.filter((e: any) => e.status === 'Approved' || e.status === 'Pending').length,
      pendingReportCardsCount: reportCards.filter((rc: any) => rc.status !== 'Approved').length,
      pendingMarkSheetsCount: pendingMarkSheets,
    };
  }

  // Staff workload & attendance
  const staff = (db.staff || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  const responsibilities = (db.staffResponsibilities || []).filter(
    (r: any) => belongsToTenant(r.schoolId, schoolId) && r.isActive !== false
  );
  const staffAtt = (Array.isArray(db.staffAttendance) ? db.staffAttendance : []).filter((a: any) =>
    belongsToTenant(a.schoolId, schoolId)
  );
  const staffPresent = staffAtt.filter((a: any) => a.status === 'Present' || a.status === 'Late').length;
  const staffAttRatePct = staffAtt.length > 0 ? Math.round((staffPresent / staffAtt.length) * 1000) / 10 : null;

  const workloadByStaff = staff.slice(0, 50).map((st: any) => {
    const assigned = responsibilities.filter((r: any) => r.staffId === st.id);
    const stAtt = staffAtt.filter((a: any) => a.staffId === st.id);
    const stPres = stAtt.filter((a: any) => a.status === 'Present' || a.status === 'Late').length;
    return {
      staffId: st.id,
      fullName: st.fullName || st.name || 'Unnamed Staff',
      department: st.department || '',
      assignedClassesCount: new Set(assigned.map((r: any) => r.classGrade).filter(Boolean)).size,
      assignedSubjectsCount: new Set(assigned.map((r: any) => r.subjectName).filter(Boolean)).size,
      attendanceRatePct: stAtt.length > 0 ? Math.round((stPres / stAtt.length) * 1000) / 10 : null,
    };
  });

  // Evidence-backed Early Warning Indicators (ZERO invented risk classifications!)
  const earlyWarnings: Array<{
    studentId: string;
    studentName: string;
    classGrade: string;
    severity: 'HIGH' | 'MEDIUM';
    evidence: string[];
  }> = [];

  const feeAccounts = (db.studentFeeAccounts || []).filter(
    (f: any) => belongsToTenant(f.schoolId, schoolId) && isProductionRecord(f, meta.isDemoTenant)
  );
  const feeByStudent = new Map<string, any>();
  for (const fa of feeAccounts) {
    feeByStudent.set(String(fa.studentId), fa);
  }

  const rawFeePayments = (db.paymentRecords || []).filter(
    (p: any) =>
      belongsToTenant(p.schoolId, schoolId) &&
      isProductionRecord(p, meta.isDemoTenant) &&
      p.ledgerScope !== 'SCHOOL_MARKET' &&
      p.ledgerScope !== 'SAAS_SUBSCRIPTION' &&
      isSettledPayment(p)
  );
  const feePaidByStudent = new Map<string, number>();
  for (const p of rawFeePayments) {
    if (!p.studentId) continue;
    const key = String(p.studentId);
    feePaidByStudent.set(key, (feePaidByStudent.get(key) || 0) + paymentAmount(p));
  }

  for (const s of activeStudents) {
    const evidence: string[] = [];
    const stAtt = attByStudent.get(String(s.id)) || attByStudent.get(String(s.studentId));
    if (stAtt && stAtt.total >= 3) {
      const rate = Math.round((stAtt.presentOrLate / stAtt.total) * 100);
      if (rate < 75) {
        evidence.push(`Attendance rate is ${rate}% across ${stAtt.total} marked days (${stAtt.absent} absent).`);
      }
    }
    const stMarks = marksByStudent.get(String(s.id)) || marksByStudent.get(String(s.studentId));
    if (stMarks && stMarks.length >= 2) {
      const mean = Math.round((stMarks.reduce((a, b) => a + b, 0) / stMarks.length) * 10) / 10;
      if (mean < 40) {
        evidence.push(`Mean recorded score is ${mean}% across ${stMarks.length} assessments.`);
      }
    }
    const fa = feeByStudent.get(String(s.id)) || feeByStudent.get(String(s.studentId));
    if (fa) {
      const billed = Number(fa.netBilledUGX ?? fa.totalBilledUGX ?? 0);
      const paidFromTx =
        feePaidByStudent.get(String(s.id)) ??
        (s.studentId ? feePaidByStudent.get(String(s.studentId)) : undefined);
      const paid = paidFromTx !== undefined ? paidFromTx : Number(fa.totalPaidUGX ?? 0);
      const bal = billed > 0 ? Math.max(0, billed - paid) : Number(fa.outstandingBalanceUGX ?? 0);
      const age = daysSince(fa.dueDate || fa.createdAt);
      if (bal > 0 && age !== null && age > 60) {
        evidence.push(`Outstanding school fee balance of ${meta.currency} ${bal.toLocaleString()} aged ${age} days.`);
      }
    }
    if (evidence.length > 0) {
      earlyWarnings.push({
        studentId: s.id,
        studentName: s.fullName || 'Unnamed Learner',
        classGrade: s.programmeName || s.classGrade || '',
        severity: evidence.length >= 2 ? 'HIGH' : 'MEDIUM',
        evidence,
      });
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    schoolId,
    schoolName: meta.name,
    sector: meta.sector,
    isDemoTenant: meta.isDemoTenant,
    provenance: {
      students: countProvenance(rawStudents),
      attendance: countProvenance(rawAtt),
      marks: countProvenance(rawMarks),
    },
    enrolment: {
      totalRecorded: students.length,
      activeCount: activeStudents.length,
      withdrawnCount,
      transferredCount,
      graduatedCount,
      retentionRatePct:
        students.length > 0 ? Math.round(((students.length - withdrawnCount) / students.length) * 1000) / 10 : null,
      byClassOrProgramme: Array.from(classBreakdownMap.entries())
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count),
      trend: enrolmentTrend,
    },
    attendance: {
      state: attendance.length > 0 ? 'AVAILABLE' : 'NOT_RECORDED',
      totalRecords: attendance.length,
      ratePct: attendanceRatePct,
      trend: attendanceTrend,
    },
    academics: {
      state: scoredMarks.length > 0 ? 'AVAILABLE' : 'NOT_RECORDED',
      recordedMarksCount: scoredMarks.length,
      meanScorePct,
      approvedReportCardsCount: reportCards.filter((rc: any) => rc.status === 'Approved').length,
      pendingMarkSheetsCount: pendingMarkSheets,
      gradeDistribution: gradeDist,
      subjectPerformance,
      sectorIntelligence,
    },
    staffing: {
      totalStaff: staff.length,
      attendanceState: staffAtt.length > 0 ? 'AVAILABLE' : 'NOT_RECORDED',
      attendanceRatePct: staffAttRatePct,
      workload: workloadByStaff,
    },
    earlyWarnings: {
      totalFlagged: earlyWarnings.length,
      highSeverityCount: earlyWarnings.filter((w) => w.severity === 'HIGH').length,
      items: earlyWarnings.slice(0, 50),
    },
  };
}
