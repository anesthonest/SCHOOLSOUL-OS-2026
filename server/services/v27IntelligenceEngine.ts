/**
 * SchoolSoul OS — V27.0 Deterministic Intelligence & Analytics Engine
 *
 * All quantitative metrics, early-warning evaluations, financial forecasts,
 * anomaly detections, and timetable utilization figures are computed
 * deterministically on the server from authorized tenant records.
 *
 * Safeguarding records are strictly excluded. Early-warning outputs are
 * strictly non-punitive support indicators requiring human educator review.
 */

import { belongsToTenant } from '../middleware/authMiddleware';
import { detectTimetableConflicts } from './timetableSolver';

export interface EarlyWarningRulesConfig {
  attendanceMinPct: number;
  consecutiveAbsencesThreshold: number;
  repeatedLatenessThreshold: number;
  failingMarkThresholdPct: number;
  gradeDeclineDeltaPct: number;
}

export interface EvaluatedAlert {
  studentId: string;
  studentLabel: string;
  sector: 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION';
  alertCategory: 'ATTENDANCE' | 'ACADEMIC' | 'COMBINED';
  severity: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  title: string;
  evidenceSummary: string;
  indicators: Array<{ code: string; value: number; threshold: number; detail: string }>;
  nonPunitiveSupportOnly: true;
  safeguardingExcluded: true;
}

const POSITIVE_ATT = new Set(['Present', 'Late', 'Authorised Absence', 'Excused', 'School Activity']);

function longestConsecutiveAbsences(logs: any[]): number {
  const sorted = [...logs].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  let maxStreak = 0;
  let cur = 0;
  for (const log of sorted) {
    if (String(log.status || '').toLowerCase() === 'absent' || String(log.status || '').toLowerCase() === 'unauthorised absence') {
      cur++;
      if (cur > maxStreak) maxStreak = cur;
    } else {
      cur = 0;
    }
  }
  return maxStreak;
}

function pearsonCorrelation(xs: number[], ys: number[]): number | null {
  if (xs.length < 3 || xs.length !== ys.length) return null;
  const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
  const meanY = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < xs.length; i++) {
    const a = xs[i] - meanX;
    const b = ys[i] - meanY;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const denom = Math.sqrt(dx * dy);
  if (denom === 0) return null;
  return Math.round((num / denom) * 100) / 100;
}

export function evaluateStudentEarlyWarnings(input: {
  students: any[];
  attendance: any[];
  marks: any[];
  rules: EarlyWarningRulesConfig;
  defaultSector: 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION';
}): EvaluatedAlert[] {
  const alerts: EvaluatedAlert[] = [];
  const { students, attendance, marks, rules, defaultSector } = input;

  for (const st of students) {
    const stuId = String(st.id);
    const stAtt = attendance.filter((a) => String(a.studentId) === stuId);
    const stMarks = marks.filter((m) => String(m.studentId) === stuId && Number.isFinite(Number(m.score)));
    const indicators: Array<{ code: string; value: number; threshold: number; detail: string }> = [];

    let hasAttendanceFlag = false;
    let hasAcademicFlag = false;

    if (stAtt.length > 0) {
      const positive = stAtt.filter((a) => POSITIVE_ATT.has(String(a.status))).length;
      const pct = Math.round((positive / stAtt.length) * 1000) / 10;
      if (stAtt.length >= 2 && pct < rules.attendanceMinPct) {
        hasAttendanceFlag = true;
        indicators.push({
          code: 'ATTENDANCE_BELOW_THRESHOLD',
          value: pct,
          threshold: rules.attendanceMinPct,
          detail: `${positive}/${stAtt.length} positive sessions (${pct}%) below ${rules.attendanceMinPct}% threshold.`,
        });
      }
      const consec = longestConsecutiveAbsences(stAtt);
      if (consec >= rules.consecutiveAbsencesThreshold) {
        hasAttendanceFlag = true;
        indicators.push({
          code: 'CONSECUTIVE_ABSENCES',
          value: consec,
          threshold: rules.consecutiveAbsencesThreshold,
          detail: `${consec} consecutive unexcused/absent sessions (threshold: ${rules.consecutiveAbsencesThreshold}).`,
        });
      }
      const lateCount = stAtt.filter((a) => String(a.status) === 'Late').length;
      if (lateCount >= rules.repeatedLatenessThreshold) {
        hasAttendanceFlag = true;
        indicators.push({
          code: 'REPEATED_LATENESS',
          value: lateCount,
          threshold: rules.repeatedLatenessThreshold,
          detail: `${lateCount} late arrivals logged (threshold: ${rules.repeatedLatenessThreshold}).`,
        });
      }
    }

    if (stMarks.length > 0) {
      const lowMarks = stMarks.filter((m) => Number(m.score) < rules.failingMarkThresholdPct);
      if (lowMarks.length >= 2) {
        hasAcademicFlag = true;
        indicators.push({
          code: 'LOW_ASSESSMENT_SCORES',
          value: lowMarks.length,
          threshold: 2,
          detail: `${lowMarks.length} recorded assessments below ${rules.failingMarkThresholdPct}%.`,
        });
      }
      const sortedMarks = [...stMarks].sort((a, b) =>
        String(a.updatedAt || a.createdAt || '').localeCompare(String(b.updatedAt || b.createdAt || ''))
      );
      if (sortedMarks.length >= 4) {
        const half = Math.floor(sortedMarks.length / 2);
        const earlyAvg = sortedMarks.slice(0, half).reduce((s, m) => s + Number(m.score), 0) / half;
        const recentAvg = sortedMarks.slice(half).reduce((s, m) => s + Number(m.score), 0) / (sortedMarks.length - half);
        const decline = Math.round((earlyAvg - recentAvg) * 10) / 10;
        if (decline >= rules.gradeDeclineDeltaPct) {
          hasAcademicFlag = true;
          indicators.push({
            code: 'ACADEMIC_DECLINE_TREND',
            value: decline,
            threshold: rules.gradeDeclineDeltaPct,
            detail: `Recent mean (${Math.round(recentAvg)}%) declined by ${decline} pts from prior mean (${Math.round(earlyAvg)}%).`,
          });
        }
      }
    }

    if (indicators.length === 0) continue;

    const category: 'ATTENDANCE' | 'ACADEMIC' | 'COMBINED' =
      hasAttendanceFlag && hasAcademicFlag ? 'COMBINED' : hasAttendanceFlag ? 'ATTENDANCE' : 'ACADEMIC';
    const severity: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL' =
      category === 'COMBINED' && indicators.length >= 3
        ? 'CRITICAL'
        : category === 'COMBINED' || indicators.length >= 2
        ? 'HIGH'
        : 'MODERATE';

    alerts.push({
      studentId: stuId,
      studentLabel: st.classGrade ? `Learner (${st.classGrade})` : 'Learner',
      sector: (['PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION'].includes(String(st.sector || '').toUpperCase())
        ? String(st.sector).toUpperCase()
        : defaultSector) as 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION',
      alertCategory: category,
      severity,
      title:
        category === 'COMBINED'
          ? 'Combined attendance & academic support flag'
          : category === 'ATTENDANCE'
          ? 'Attendance support indicator triggered'
          : 'Academic support indicator triggered',
      evidenceSummary: indicators.map((i) => i.detail).join(' '),
      indicators,
      nonPunitiveSupportOnly: true,
      safeguardingExcluded: true,
    });
  }

  return alerts;
}

export function computePrimaryInsights(db: any, schoolId: string) {
  const students = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  const competencies = (db.nurseryCompetencies || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
  const pleRecords = (db.v26PleReadinessRecords || []).filter((p: any) => belongsToTenant(p.schoolId, schoolId));
  const slots = (db.timetableSlots || []).filter((t: any) => belongsToTenant(t.schoolId, schoolId));

  const compCounts: Record<string, { area: string; total: number; needsSupport: number; mastered: number }> = {};
  for (const c of competencies) {
    const area = String(c.learningArea || c.competency || c.domain || 'General');
    if (!compCounts[area]) compCounts[area] = { area, total: 0, needsSupport: 0, mastered: 0 };
    compCounts[area].total++;
    const lvl = String(c.level || c.rating || c.status || '').toUpperCase();
    if (lvl.includes('SUPPORT') || lvl.includes('EMERGING') || lvl.includes('BEGINNING') || lvl.includes('BELOW')) {
      compCounts[area].needsSupport++;
    } else if (lvl.includes('MASTER') || lvl.includes('EXCEED') || lvl.includes('ACHIEV') || lvl.includes('PROFICIENT')) {
      compCounts[area].mastered++;
    }
  }

  const pleBands: Record<string, number> = {};
  for (const p of pleRecords) {
    const b = String(p.readinessBand || 'DEVELOPING').toUpperCase();
    pleBands[b] = (pleBands[b] || 0) + 1;
  }

  const teacherPeriods: Record<string, number> = {};
  for (const sl of slots) {
    const key = String(sl.teacherName || sl.teacherId || 'Unassigned');
    teacherPeriods[key] = (teacherPeriods[key] || 0) + 1;
  }

  return {
    sector: 'PRIMARY' as const,
    officialUnebConnected: false,
    dataSource: 'INTERNAL_SCHOOL_RECORDS',
    learnersCount: students.length,
    competencySummary: {
      totalAssessments: competencies.length,
      areas: Object.values(compCounts).sort((a, b) => b.needsSupport - a.needsSupport),
    },
    plePracticeReadiness: {
      totalRecords: pleRecords.length,
      bands: pleBands,
      disclaimer: 'Internal practice readiness only. Official UNEB integration is NOT configured.',
    },
    teacherWorkload: Object.entries(teacherPeriods)
      .map(([teacher, periods]) => ({ teacher, periods }))
      .sort((a, b) => b.periods - a.periods),
    parentFriendlySummary:
      students.length > 0
        ? `Your school currently tracks ${students.length} primary/nursery learner(s), ${competencies.length} competency observations, and ${pleRecords.length} internal PLE practice record(s). Support recommendations are shared for encouragement, never ranking or punishment.`
        : 'No primary learner records are logged yet for this institution.',
  };
}

export function computeSecondaryInsights(db: any, schoolId: string) {
  const students = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  const marks = (db.studentMarks || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId) && Number.isFinite(Number(m.score)));
  const attendance = (db.studentAttendance || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
  const exeats = (db.exeatPasses || []).filter((e: any) => belongsToTenant(e.schoolId, schoolId));
  const combinations = (db.aLevelCombinations || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));

  const subjBuckets: Record<string, number[]> = {};
  for (const m of marks) {
    const subj = String(m.subjectName || m.subjectId || 'General');
    if (!subjBuckets[subj]) subjBuckets[subj] = [];
    subjBuckets[subj].push(Number(m.score));
  }

  const subjectDifficulty = Object.entries(subjBuckets)
    .map(([subject, scores]) => {
      const mean = Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10;
      const belowPass = scores.filter((s) => s < 50).length;
      return {
        subject,
        sampleSize: scores.length,
        meanScorePct: mean,
        belowPassPct: Math.round((belowPass / scores.length) * 1000) / 10,
      };
    })
    .sort((a, b) => a.meanScorePct - b.meanScorePct);

  // Student-level attendance vs mean mark correlation
  const attRates: number[] = [];
  const markMeans: number[] = [];
  for (const st of students) {
    const stAtt = attendance.filter((a: any) => String(a.studentId) === String(st.id));
    const stM = marks.filter((m: any) => String(m.studentId) === String(st.id));
    if (stAtt.length >= 2 && stM.length >= 1) {
      const pos = stAtt.filter((a: any) => POSITIVE_ATT.has(String(a.status))).length;
      attRates.push((pos / stAtt.length) * 100);
      markMeans.push(stM.reduce((s: number, m: any) => s + Number(m.score), 0) / stM.length);
    }
  }
  const correlation = pearsonCorrelation(attRates, markMeans);

  const pendingExeats = exeats.filter((e: any) => ['PENDING', 'Pending'].includes(String(e.status))).length;
  const approvedExeats = exeats.filter((e: any) => ['APPROVED', 'Approved'].includes(String(e.status))).length;

  return {
    sector: 'SECONDARY' as const,
    officialUnebConnected: false,
    learnersCount: students.length,
    marksSampleSize: marks.length,
    aLevelCombinationsCount: combinations.length,
    subjectDifficultyRanking: subjectDifficulty,
    attendanceMarkCorrelation: {
      pearsonR: correlation,
      pairedLearners: attRates.length,
      interpretation:
        correlation === null
          ? 'Insufficient paired attendance and mark samples for correlation.'
          : correlation >= 0.4
          ? 'Moderate-to-strong positive correlation observed between attendance and scores (correlation does not prove causation).'
          : correlation >= 0.15
          ? 'Mild positive association observed between attendance and scores.'
          : 'Weak linear relationship in current sample.',
    },
    boardingAndExeatPatterns: {
      totalExeatRequests: exeats.length,
      pendingExeats,
      approvedExeats,
    },
  };
}

export function computeHigherEdInsights(db: any, schoolId: string) {
  const students = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  const transcripts = (db.v26Transcripts || []).filter((t: any) => belongsToTenant(t.schoolId, schoolId));
  const tvet = (db.v26TvetAssessments || []).filter((t: any) => belongsToTenant(t.schoolId, schoolId));
  const registrations = (db.courseRegistrations || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
  const marks = (db.studentMarks || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId) && Number.isFinite(Number(m.score)));

  const gpas = transcripts.map((t: any) => Number(t.cgpa ?? t.gpa)).filter((n: number) => Number.isFinite(n) && n > 0);
  const meanCgpa = gpas.length > 0 ? Math.round((gpas.reduce((a, b) => a + b, 0) / gpas.length) * 100) / 100 : null;
  const probationCount = transcripts.filter((t: any) => String(t.academicStanding || '').toUpperCase().includes('PROBATION')).length;

  const creditValues = transcripts.map((t: any) => Number(t.creditsEarned || 0));
  const avgCredits = creditValues.length > 0 ? Math.round((creditValues.reduce((a, b) => a + b, 0) / creditValues.length) * 10) / 10 : null;
  const gradReadyEstimate = transcripts.filter((t: any) => Number(t.creditsEarned || 0) >= 120 && String(t.status) === 'APPROVED').length;

  const failedMarks = marks.filter((m: any) => Number(m.score) < 50).length;
  const failRatePct = marks.length > 0 ? Math.round((failedMarks / marks.length) * 1000) / 10 : null;

  const tvetCounts: Record<string, number> = {};
  for (const tv of tvet) {
    const st = String(tv.competencyStatus || 'IN_PROGRESS').toUpperCase();
    tvetCounts[st] = (tvetCounts[st] || 0) + 1;
  }

  return {
    sector: 'HIGHER_EDUCATION' as const,
    learnersCount: students.length,
    courseRegistrationsCount: registrations.length,
    gpaSummary: {
      transcriptsTracked: transcripts.length,
      meanCgpa,
      probationStandingCount: probationCount,
    },
    progressionAndCredits: {
      averageCreditsEarned: avgCredits,
      estimatedGraduationReadyCount: gradReadyEstimate,
      isEstimateOnly: true,
      note: 'Final graduation clearance requires authorized Registrar/Senate sign-off.',
    },
    failurePattern: {
      assessedMarksCount: marks.length,
      belowPassCount: failedMarks,
      failureRatePct: failRatePct,
    },
    tvetPracticalSkills: {
      totalAssessments: tvet.length,
      byCompetencyStatus: tvetCounts,
    },
  };
}

export function computeFinanceIntelligence(db: any, schoolId: string) {
  const feeAccounts = (db.studentFeeAccounts || []).filter((f: any) => belongsToTenant(f.schoolId, schoolId));
  const payments = (db.paymentRecords || []).filter((p: any) => belongsToTenant(p.schoolId, schoolId));
  const receipts = (db.feeReceipts || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
  const recons = (db.v26BankReconciliations || []).filter((b: any) => belongsToTenant(b.schoolId, schoolId));

  const totalBilledUGX = feeAccounts.reduce((s: number, f: any) => s + Number(f.netBilledUGX || 0), 0);
  const totalPaidUGX = feeAccounts.reduce((s: number, f: any) => s + Number(f.totalPaidUGX || 0), 0);
  const outstandingUGX = Math.max(0, totalBilledUGX - totalPaidUGX);
  const collectionRatePct = totalBilledUGX > 0 ? Math.round((totalPaidUGX / totalBilledUGX) * 1000) / 10 : 0;

  // Deterministic forecast with explicit assumptions
  const ratio = totalBilledUGX > 0 ? totalPaidUGX / totalBilledUGX : 0;
  const projectedRecoveryFactor = Math.min(0.85, Math.max(0.2, ratio));
  const projectedTotalCollectedUGX = Math.round(totalPaidUGX + outstandingUGX * projectedRecoveryFactor);
  const confidenceLevel: 'LOW' | 'MEDIUM' | 'HIGH' =
    feeAccounts.length >= 100 ? 'HIGH' : feeAccounts.length >= 20 ? 'MEDIUM' : 'LOW';

  // Advisory anomaly detection (never accuses fraud, never auto-blocks)
  const anomalies: Array<{
    type: 'DUPLICATE_PAYMENT_SIGNATURE' | 'UNUSUAL_REVERSAL' | 'UNALLOCATED_PAYMENT' | 'RECONCILIATION_DISCREPANCY';
    severity: 'LOW' | 'MODERATE' | 'HIGH';
    referenceId: string;
    amountUGX: number;
    description: string;
    status: 'ADVISORY_REVIEW_REQUIRED';
  }> = [];

  const sigMap = new Map<string, any[]>();
  for (const p of payments) {
    const amt = Number(p.amountUGX || p.amount || 0);
    const day = String(p.paymentDate || p.date || p.createdAt || '').slice(0, 10);
    const sig = `${p.studentId || 'anon'}:${amt}:${day}`;
    const bucket = sigMap.get(sig) || [];
    bucket.push(p);
    sigMap.set(sig, bucket);

    if (String(p.status || '').toUpperCase().includes('REVERS') || amt < 0) {
      anomalies.push({
        type: 'UNUSUAL_REVERSAL',
        severity: 'MODERATE',
        referenceId: String(p.id || 'unknown'),
        amountUGX: Math.abs(amt),
        description: `Payment reversal or negative amount entry detected for review.`,
        status: 'ADVISORY_REVIEW_REQUIRED',
      });
    }
    if (!p.studentId && !p.allocatedToAccountId) {
      anomalies.push({
        type: 'UNALLOCATED_PAYMENT',
        severity: 'LOW',
        referenceId: String(p.id || 'unknown'),
        amountUGX: Math.abs(amt),
        description: `Payment record lacks a linked student/fee account allocation.`,
        status: 'ADVISORY_REVIEW_REQUIRED',
      });
    }
  }

  for (const [, bucket] of sigMap.entries()) {
    if (bucket.length > 1) {
      const first = bucket[0];
      anomalies.push({
        type: 'DUPLICATE_PAYMENT_SIGNATURE',
        severity: 'HIGH',
        referenceId: bucket.map((x) => x.id).join(', '),
        amountUGX: Number(first.amountUGX || first.amount || 0),
        description: `${bucket.length} payments share identical learner, amount, and date signature. Verify whether intentional installments or duplicate entry.`,
        status: 'ADVISORY_REVIEW_REQUIRED',
      });
    }
  }

  for (const rec of recons) {
    const variance = Number(rec.variance || 0);
    if (Math.abs(variance) >= 0.01) {
      anomalies.push({
        type: 'RECONCILIATION_DISCREPANCY',
        severity: Math.abs(variance) >= 100_000 ? 'HIGH' : 'MODERATE',
        referenceId: String(rec.id || 'recon'),
        amountUGX: Math.abs(variance),
        description: `Bank reconciliation variance of UGX ${Math.abs(variance).toLocaleString()} remains open for "${rec.accountLabel || 'Account'}".`,
        status: 'ADVISORY_REVIEW_REQUIRED',
      });
    }
  }

  return {
    liveSettlementEnabled: false as const,
    measured: {
      feeAccountsCount: feeAccounts.length,
      paymentsCount: payments.length,
      receiptsCount: receipts.length,
      totalBilledUGX,
      totalPaidUGX,
      outstandingUGX,
      collectionRatePct,
    },
    forecast: {
      isForecast: true,
      horizonLabel: 'END_OF_CURRENT_TERM',
      baselineValue: totalPaidUGX,
      projectedValue: projectedTotalCollectedUGX,
      unit: 'UGX',
      coveragePct: totalBilledUGX > 0 ? 100 : 0,
      confidenceLevel,
      assumptions: [
        `Applies capped recovery ratio (${Math.round(projectedRecoveryFactor * 100)}%) derived from current collection velocity.`,
        'Assumes no major fee waiver or enrolment withdrawal shocks.',
      ],
      limitations: [
        'External household payment cycles and unrecorded bank deposits are excluded.',
      ],
    },
    anomalies,
    advisoryNotice: 'Anomaly flags are advisory indicators for Bursar review only and do not accuse fraud or block transactions.',
  };
}

export function computeTimetableUtilization(db: any, schoolId: string) {
  const slots = (db.timetableSlots || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  const conflicts = detectTimetableConflicts(slots);

  const teacherLoads: Record<string, number> = {};
  const roomLoads: Record<string, number> = {};
  for (const s of slots) {
    const tKey = String(s.teacherName || s.teacherId || 'Unassigned');
    const rKey = String(s.roomName || s.room || 'Unassigned');
    teacherLoads[tKey] = (teacherLoads[tKey] || 0) + 1;
    roomLoads[rKey] = (roomLoads[rKey] || 0) + 1;
  }

  const tValues = Object.values(teacherLoads);
  const avgLoad = tValues.length > 0 ? Math.round((tValues.reduce((a, b) => a + b, 0) / tValues.length) * 10) / 10 : 0;
  const maxLoad = tValues.length > 0 ? Math.max(...tValues) : 0;
  const minLoad = tValues.length > 0 ? Math.min(...tValues) : 0;

  // Standard 40-period week assumption (5 days x 8 periods)
  const weeklyCapacityPerRoom = 40;
  const roomUtilization = Object.entries(roomLoads)
    .map(([room, periods]) => ({
      room,
      periods,
      utilizationPct: Math.min(100, Math.round((periods / weeklyCapacityPerRoom) * 1000) / 10),
    }))
    .sort((a, b) => b.utilizationPct - a.utilizationPct);

  const teacherWorkload = Object.entries(teacherLoads)
    .map(([teacher, periods]) => ({
      teacher,
      periods,
      balanceTag: avgLoad > 0 && periods > avgLoad * 1.3 ? 'OVERLOADED' : avgLoad > 0 && periods < avgLoad * 0.6 ? 'UNDERUTILIZED' : 'BALANCED',
    }))
    .sort((a, b) => b.periods - a.periods);

  const rationale: string[] = [];
  if (conflicts.length > 0) {
    rationale.push(`${conflicts.length} hard constraint conflict(s) detected; resolve before publishing a timetable snapshot.`);
  } else {
    rationale.push('No hard constraint conflicts detected across scheduled slots.');
  }
  const overloaded = teacherWorkload.filter((t) => t.balanceTag === 'OVERLOADED');
  if (overloaded.length > 0) {
    rationale.push(`${overloaded.length} teacher(s) exceed 130% of the institutional average (${avgLoad} periods); consider redistributing optional/cover periods without violating subject specialization.`);
  }

  return {
    solverEngine: 'CONSTRAINT_SOLVER_DETERMINISTIC',
    hardConstraintsOverridableByAi: false,
    totalSlots: slots.length,
    conflictCount: conflicts.length,
    conflicts,
    workloadStats: { avgPeriodsPerTeacher: avgLoad, minPeriods: minLoad, maxPeriods: maxLoad },
    teacherWorkload,
    roomUtilization,
    optimizationRationale: rationale,
  };
}
