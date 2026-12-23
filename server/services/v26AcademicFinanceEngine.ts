/**
 * SchoolSoul OS — V26.0 Pure Reproducible Academic & Financial Engine
 * Deterministic, configurable, auditable calculations across Primary, Secondary,
 * Higher Education / TVET, Timetabling, and Double-Entry Institutional Finance.
 * Zero AI claims. Zero hardcoded universal grading regulations.
 */

export interface GradeBoundary {
  grade: string;
  minScore: number;
  maxScore: number;
  points: number;
  description: string;
  passing?: boolean;
}

export interface GradingScaleConfig {
  id?: string;
  name: string;
  sector: 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION';
  scaleType: 'NUMERIC_PERCENT' | 'AGGREGATE_POINTS' | 'GPA_4' | 'GPA_5' | 'CUSTOM_GPA';
  maxGpa?: number;
  boundaries: GradeBoundary[];
  rankingEnabled?: boolean;
  tiePolicy?: 'COMPETITION_1224' | 'DENSE_1223';
}

export function evaluateConfigurableGrade(score: number, scale: GradingScaleConfig): {
  grade: string;
  points: number;
  description: string;
  passing: boolean;
  score: number;
  scaleName: string;
} {
  if (!Number.isFinite(score) || score < 0) {
    throw new Error('Score must be a non-negative finite number.');
  }
  if (!scale?.boundaries?.length) {
    throw new Error('Grading scale must define at least one boundary.');
  }
  const sorted = [...scale.boundaries].sort((a, b) => b.minScore - a.minScore);
  const match = sorted.find((b) => score >= b.minScore && score <= b.maxScore)
    || sorted.find((b) => score >= b.minScore)
    || sorted[sorted.length - 1];

  return {
    score,
    grade: match.grade,
    points: Number(match.points),
    description: match.description || match.grade,
    passing: match.passing !== undefined ? Boolean(match.passing) : match.points > 0,
    scaleName: scale.name,
  };
}

export function evaluateClassRanking(
  entries: Array<{ studentId: string; totalScore: number; studentName?: string }>,
  tiePolicy: 'COMPETITION_1224' | 'DENSE_1223' = 'COMPETITION_1224'
): Array<{ studentId: string; studentName?: string; totalScore: number; position: number; outOf: number }> {
  const sorted = [...entries].sort((a, b) => b.totalScore - a.totalScore || a.studentId.localeCompare(b.studentId));
  const outOf = sorted.length;
  let lastScore: number | null = null;
  let lastPos = 0;
  let densePos = 0;

  return sorted.map((item, idx) => {
    let position: number;
    if (lastScore !== null && item.totalScore === lastScore) {
      position = lastPos;
    } else if (tiePolicy === 'DENSE_1223') {
      densePos += 1;
      position = densePos;
    } else {
      position = idx + 1;
    }
    lastScore = item.totalScore;
    lastPos = position;
    return {
      studentId: item.studentId,
      studentName: item.studentName,
      totalScore: Number(item.totalScore.toFixed(2)),
      position,
      outOf,
    };
  });
}

export function evaluateCombinationEligibility(input: {
  combinationCode: string;
  principalSubjectIds: string[];
  subsidiarySubjectIds?: string[];
  requiredPrincipalCount?: number;
  maxCapacity?: number;
  currentEnrolled?: number;
  incompatiblePairs?: Array<[string, string]>;
}): {
  eligible: boolean;
  complete: boolean;
  issues: string[];
} {
  const issues: string[] = [];
  const required = input.requiredPrincipalCount ?? 3;
  const principals = [...new Set((input.principalSubjectIds || []).filter(Boolean))];
  const subsidiaries = [...new Set((input.subsidiarySubjectIds || []).filter(Boolean))];

  if (!input.combinationCode?.trim()) {
    issues.push('Combination code is required.');
  }
  const complete = principals.length >= required;
  if (!complete) {
    issues.push(`Incomplete combination: ${principals.length} principal subject(s) configured; ${required} required.`);
  }
  const overlap = principals.filter((p) => subsidiaries.includes(p));
  if (overlap.length > 0) {
    issues.push(`Subject(s) cannot be both principal and subsidiary: ${overlap.join(', ')}.`);
  }
  if (input.maxCapacity !== undefined && input.currentEnrolled !== undefined && input.currentEnrolled >= input.maxCapacity) {
    issues.push(`Combination capacity reached (${input.currentEnrolled}/${input.maxCapacity}).`);
  }
  const allSet = new Set([...principals, ...subsidiaries]);
  for (const [a, b] of input.incompatiblePairs || []) {
    if (allSet.has(a) && allSet.has(b)) {
      issues.push(`Incompatible subject pairing detected: ${a} and ${b}.`);
    }
  }
  return {
    eligible: issues.length === 0,
    complete,
    issues,
  };
}

export function evaluateExamAnalytics(input: {
  scores: Array<{ studentId: string; studentName?: string; score: number; status?: string; teacherName?: string }>;
  scale: GradingScaleConfig;
  supportThreshold?: number;
}): {
  totalCandidates: number;
  gradedCount: number;
  absentCount: number;
  missingCount: number;
  averageScore: number;
  highestScore: number;
  lowestScore: number;
  passRate: number;
  gradeDistribution: Record<string, number>;
  learnersRequiringSupport: Array<{ studentId: string; studentName?: string; score: number; reason: string }>;
  explainableNote: string;
} {
  const supportThreshold = input.supportThreshold ?? 50;
  const dist: Record<string, number> = {};
  let sum = 0;
  let passed = 0;
  let absentCount = 0;
  let missingCount = 0;
  let gradedCount = 0;
  let highest = 0;
  let lowest = Number.POSITIVE_INFINITY;
  const support: Array<{ studentId: string; studentName?: string; score: number; reason: string }> = [];

  for (const s of input.scores || []) {
    const st = String(s.status || 'PRESENT').toUpperCase();
    if (st === 'ABSENT') { absentCount++; continue; }
    if (st === 'MISSING' || s.score === null || s.score === undefined || !Number.isFinite(Number(s.score))) {
      missingCount++;
      continue;
    }
    const val = Number(s.score);
    const g = evaluateConfigurableGrade(val, input.scale);
    gradedCount++;
    sum += val;
    if (val > highest) highest = val;
    if (val < lowest) lowest = val;
    dist[g.grade] = (dist[g.grade] || 0) + 1;
    if (g.passing) passed++;
    if (val < supportThreshold) {
      support.push({
        studentId: s.studentId,
        studentName: s.studentName,
        score: val,
        reason: `Score ${val} is below institutional support threshold (${supportThreshold}).`,
      });
    }
  }

  return {
    totalCandidates: (input.scores || []).length,
    gradedCount,
    absentCount,
    missingCount,
    averageScore: gradedCount > 0 ? Number((sum / gradedCount).toFixed(2)) : 0,
    highestScore: gradedCount > 0 ? highest : 0,
    lowestScore: gradedCount > 0 ? lowest : 0,
    passRate: gradedCount > 0 ? Number(((passed / gradedCount) * 100).toFixed(2)) : 0,
    gradeDistribution: dist,
    learnersRequiringSupport: support,
    explainableNote: 'Deterministic threshold-based academic summary. Requires human review before any learner intervention or promotion decision.',
  };
}

export function evaluateGpaAndStanding(input: {
  courses: Array<{
    courseCode: string;
    credits: number;
    score?: number;
    gradePoint?: number;
    isRetake?: boolean;
  }>;
  scale: GradingScaleConfig;
  priorQualityPoints?: number;
  priorCredits?: number;
  goodStandingThreshold?: number;
  probationThreshold?: number;
}): {
  semesterCreditsAttempted: number;
  semesterCreditsEarned: number;
  semesterQualityPoints: number;
  semesterGpa: number;
  cumulativeCredits: number;
  cgpa: number;
  maxScaleGpa: number;
  academicStanding: 'GOOD_STANDING' | 'ACADEMIC_WARNING' | 'ACADEMIC_PROBATION';
  retakeCourseCodes: string[];
  breakdown: Array<{ courseCode: string; credits: number; grade: string; gradePoint: number; qualityPoints: number; passing: boolean }>;
} {
  let attempted = 0;
  let earned = 0;
  let qp = 0;
  const retakes: string[] = [];
  const breakdown: Array<{ courseCode: string; credits: number; grade: string; gradePoint: number; qualityPoints: number; passing: boolean }> = [];

  for (const c of input.courses || []) {
    const credits = Math.max(0, Number(c.credits || 0));
    if (credits <= 0) continue;
    let grade = 'N/A';
    let gp = 0;
    let passing = false;

    if (typeof c.gradePoint === 'number' && Number.isFinite(c.gradePoint)) {
      gp = c.gradePoint;
      passing = gp > 0;
      grade = `${gp.toFixed(1)}GP`;
    } else if (typeof c.score === 'number' && Number.isFinite(c.score)) {
      const ev = evaluateConfigurableGrade(c.score, input.scale);
      grade = ev.grade;
      gp = ev.points;
      passing = ev.passing;
    }

    const lineQp = Number((credits * gp).toFixed(4));
    attempted += credits;
    if (passing) earned += credits;
    else retakes.push(c.courseCode);
    qp += lineQp;
    breakdown.push({ courseCode: c.courseCode, credits, grade, gradePoint: gp, qualityPoints: lineQp, passing });
  }

  const maxScaleGpa = input.scale.maxGpa || (input.scale.scaleType === 'GPA_4' ? 4.0 : 5.0);
  const semesterGpa = attempted > 0 ? Number((qp / attempted).toFixed(2)) : 0;
  const totalQp = (input.priorQualityPoints || 0) + qp;
  const totalCr = (input.priorCredits || 0) + attempted;
  const cgpa = totalCr > 0 ? Number((totalQp / totalCr).toFixed(2)) : semesterGpa;

  const goodMin = input.goodStandingThreshold ?? (maxScaleGpa * 0.5);
  const probMax = input.probationThreshold ?? (maxScaleGpa * 0.4);
  let standing: 'GOOD_STANDING' | 'ACADEMIC_WARNING' | 'ACADEMIC_PROBATION' = 'GOOD_STANDING';
  if (cgpa < probMax) standing = 'ACADEMIC_PROBATION';
  else if (cgpa < goodMin) standing = 'ACADEMIC_WARNING';

  return {
    semesterCreditsAttempted: attempted,
    semesterCreditsEarned: earned,
    semesterQualityPoints: Number(qp.toFixed(2)),
    semesterGpa,
    cumulativeCredits: totalCr,
    cgpa,
    maxScaleGpa,
    academicStanding: standing,
    retakeCourseCodes: [...new Set(retakes)],
    breakdown,
  };
}

export function checkCoursePrerequisites(input: {
  courseCode: string;
  prerequisiteCodes: string[];
  passedCourseCodes: string[];
  currentCredits: number;
  courseCredits: number;
  maxCreditLoad?: number;
}): {
  allowed: boolean;
  missingPrerequisites: string[];
  creditLoadExceeded: boolean;
  reasons: string[];
} {
  const passed = new Set((input.passedCourseCodes || []).map((c) => c.trim().toUpperCase()));
  const missing = (input.prerequisiteCodes || [])
    .map((c) => c.trim().toUpperCase())
    .filter((c) => c && !passed.has(c));
  const maxLoad = input.maxCreditLoad ?? 24;
  const projected = Number(input.currentCredits || 0) + Number(input.courseCredits || 0);
  const creditLoadExceeded = projected > maxLoad;
  const reasons: string[] = [];
  if (missing.length > 0) reasons.push(`Missing prerequisite course(s): ${missing.join(', ')}.`);
  if (creditLoadExceeded) reasons.push(`Credit load limit exceeded (${projected}/${maxLoad} credits).`);
  return {
    allowed: reasons.length === 0,
    missingPrerequisites: missing,
    creditLoadExceeded,
    reasons,
  };
}

export interface JournalLineInput {
  accountCode: string;
  accountName: string;
  accountType: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'INCOME' | 'EXPENSE';
  debitAmount: number;
  creditAmount: number;
}

export function computeFinancialStatements(
  entries: JournalLineInput[],
  options: { ledgerScope: string; periodLabel: string; accountingBasis?: 'ACCRUAL' | 'CASH' }
) {
  const byAccount = new Map<string, { accountCode: string; accountName: string; accountType: string; debit: number; credit: number }>();
  let totalDebits = 0;
  let totalCredits = 0;
  let income = 0;
  let expenses = 0;
  let assets = 0;
  let liabilities = 0;
  let equity = 0;
  let cashIn = 0;
  let cashOut = 0;

  for (const e of entries) {
    const d = Number(e.debitAmount || 0);
    const c = Number(e.creditAmount || 0);
    totalDebits += d;
    totalCredits += c;
    const prev = byAccount.get(e.accountCode) || {
      accountCode: e.accountCode,
      accountName: e.accountName,
      accountType: e.accountType,
      debit: 0,
      credit: 0,
    };
    prev.debit += d;
    prev.credit += c;
    byAccount.set(e.accountCode, prev);

    if (e.accountType === 'INCOME') income += c - d;
    if (e.accountType === 'EXPENSE') expenses += d - c;
    if (e.accountType === 'ASSET') {
      assets += d - c;
      if (/^1(0|1)/i.test(e.accountCode) || /cash|bank|momo/i.test(e.accountName)) {
        cashIn += d;
        cashOut += c;
      }
    }
    if (e.accountType === 'LIABILITY') liabilities += c - d;
    if (e.accountType === 'EQUITY') equity += c - d;
  }

  const balanced = Math.abs(totalDebits - totalCredits) < 0.01;
  const surplusOrDeficit = Number((income - expenses).toFixed(2));
  const equityWithSurplus = Number((equity + surplusOrDeficit).toFixed(2));

  return {
    ledgerScope: options.ledgerScope,
    periodLabel: options.periodLabel,
    accountingBasis: options.accountingBasis || 'ACCRUAL',
    balanced,
    totalDebits: Number(totalDebits.toFixed(2)),
    totalCredits: Number(totalCredits.toFixed(2)),
    variance: Number((totalDebits - totalCredits).toFixed(2)),
    trialBalance: [...byAccount.values()].sort((a, b) => a.accountCode.localeCompare(b.accountCode)),
    incomeAndExpenditure: {
      totalIncome: Number(income.toFixed(2)),
      totalExpenses: Number(expenses.toFixed(2)),
      surplusOrDeficit,
    },
    balanceSheet: {
      totalAssets: Number(assets.toFixed(2)),
      totalLiabilities: Number(liabilities.toFixed(2)),
      baseEquity: Number(equity.toFixed(2)),
      currentSurplus: surplusOrDeficit,
      totalEquityAndFunds: equityWithSurplus,
      accountingEquationBalanced: Math.abs(assets - (liabilities + equityWithSurplus)) < 0.01,
    },
    cashFlow: {
      operatingCashInflows: Number(cashIn.toFixed(2)),
      operatingCashOutflows: Number(cashOut.toFixed(2)),
      netCashFlow: Number((cashIn - cashOut).toFixed(2)),
    },
  };
}
