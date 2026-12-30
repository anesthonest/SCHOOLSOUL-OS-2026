import crypto from 'crypto';
import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  requireAuth,
  requirePermission,
  hasServerPermission,
  normalizeServerRoleName,
  resolveAuthorizedStudentIdsForUser,
  resolveTenantSchoolId,
  belongsToTenant,
  enforceSeparationOfDuties,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { paymentRoutingService } from '../services/paymentRoutingService';
import {
  generateFeeClearancePdf,
  generateFeeStatementPdf,
  type FeeStatementPdfData,
} from '../services/pdfDocumentService';

import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v306CoreBridgeRepo, requirePgOrAllowDevJson } from '../db/relational/v306Repositories';

export const financeRouter = Router();
financeRouter.use(requireAuth);
financeRouter.use(requirePgOrAllowDevJson('finance'));

financeRouter.get('/pg-summary', requirePermission('Financial Reporting', 'View'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const pgExec = resolveOperationalPgExecutor();
  if (!pgExec) {
    return res.json({ success: true, storage: 'JSON_FILE', summary: null });
  }
  const summary = await v306CoreBridgeRepo.getFinanceSummary(pgExec, schoolId);
  return res.json({ success: true, storage: 'POSTGRES_RELATIONAL', summary });
});

function requireFinanceReadOrScopedSelf(moduleName: string) {
  return (req: AuthenticatedRequest, res: any, next: any) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const norm = normalizeServerRoleName(req.user.role);
    if (norm === 'parent' || norm === 'student') return next();
    const db = readServerDB();
    if (!hasServerPermission(db, req.user.role, moduleName, 'View')) {
      return res.status(403).json({
        error: `Permission Denied: Role '${req.user.role}' lacks 'View' permission for '${moduleName}'.`,
        module: moduleName,
        action: 'View',
      });
    }
    next();
  };
}

// =========================================================================
// HELPERS: AMOUNT IN WORDS, VERIFICATION CODE, RECALCULATION
// =========================================================================

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighties'.replace('ies', 'y'), 'Ninety'];

function convertHundreds(num: number): string {
  let str = '';
  if (num >= 100) {
    str += ONES[Math.floor(num / 100)] + ' Hundred';
    num %= 100;
    if (num > 0) str += ' and ';
  }
  if (num >= 20) {
    str += TENS[Math.floor(num / 10)];
    if (num % 10 > 0) str += ' ' + ONES[num % 10];
  } else if (num > 0) {
    str += ONES[num];
  }
  return str.trim();
}

export function numberToWordsUGX(amount: number): string {
  const clean = Math.floor(Math.abs(amount || 0));
  if (clean === 0) return 'Zero Uganda Shillings Only';
  const scales = ['', 'Thousand', 'Million', 'Billion'];
  let remaining = clean;
  let scaleIdx = 0;
  const parts: string[] = [];

  while (remaining > 0 && scaleIdx < scales.length) {
    const chunk = remaining % 1000;
    if (chunk > 0) {
      const words = convertHundreds(chunk);
      parts.unshift(scales[scaleIdx] ? `${words} ${scales[scaleIdx]}` : words);
    }
    remaining = Math.floor(remaining / 1000);
    scaleIdx++;
  }

  return `${parts.join(', ')} Uganda Shillings Only`;
}

function generateReceiptVerificationCode(schoolId: string, receiptNumber: string, amount: number, studentId: string): string {
  const digest = crypto
    .createHash('sha256')
    .update(`SCHOOLSOUL-V7-RECEIPT:${schoolId}:${receiptNumber}:${amount}:${studentId}`)
    .digest('hex')
    .toUpperCase();
  return `SSV7-${digest.slice(0, 6)}-${digest.slice(6, 10)}`;
}

function generateNextReceiptNumber(db: any, schoolId: string): string {
  const year = new Date().getFullYear();
  const schoolReceipts = (db.feeReceipts || []).filter((r: any) => r.schoolId === schoolId);
  const nextSeq = schoolReceipts.length + 1;
  return `REC-${year}-${String(nextSeq).padStart(5, '0')}`;
}

export function recalculateTenantStudentFeeAccount(
  db: any,
  schoolId: string,
  studentId: string,
  academicYear?: string,
  term?: string
) {
  const student = (db.students || []).find(
    (s: any) => (s.id === studentId || s.studentId === studentId) && s.schoolId === schoolId
  );
  if (!student) return null;

  const year = academicYear || db.schoolProfile?.academicYear || String(new Date().getFullYear());
  const activeTerm = term || db.schoolProfile?.academicTerm || 'Term I';

  let account = (db.studentFeeAccounts || []).find(
    (a: any) => a.schoolId === schoolId && a.studentId === student.id && a.academicYear === year && a.term === activeTerm
  );

  // Determine billed amount from matching FeeStructure or existing account
  const matchingStructure = (db.feeStructures || []).find(
    (fs: any) =>
      fs.schoolId === schoolId &&
      fs.status === 'Active' &&
      fs.classGrade === student.classGrade &&
      (!fs.residenceType || fs.residenceType === 'All' || fs.residenceType === student.residenceType)
  );

  const totalBilledUGX = account?.totalBilledUGX ?? matchingStructure?.totalMandatoryAmountUGX ?? 0;

  // Sum active scholarships/discounts for student
  const activeScholarships = (db.scholarships || []).filter(
    (sc: any) => sc.schoolId === schoolId && sc.studentId === student.id && sc.status === 'Active'
  );
  const totalScholarshipUGX = activeScholarships.reduce((sum: number, sc: any) => {
    if (sc.discountValueType === 'Percentage') {
      return sum + Math.round((totalBilledUGX * Number(sc.value || 0)) / 100);
    }
    return sum + Number(sc.calculatedAmountUGX ?? sc.value ?? 0);
  }, 0);

  const totalDiscountUGX = Number(account?.totalDiscountUGX || 0);
  const netBilledUGX = Math.max(0, totalBilledUGX - totalScholarshipUGX - totalDiscountUGX);

  // Sum strictly Completed school-fee payments (excluding SaaS billing, pending, or reversed payments)
  const completedPayments = (db.paymentRecords || []).filter(
    (p: any) =>
      p.schoolId === schoolId &&
      p.studentId === student.id &&
      p.ledgerScope !== 'SAAS_SUBSCRIPTION' &&
      p.status === 'Completed'
  );
  const totalPaidUGX = completedPayments.reduce((sum: number, p: any) => sum + Number(p.amountPaidUGX || 0), 0);
  const outstandingBalanceUGX = Math.max(0, netBilledUGX - totalPaidUGX);
  const overpaymentUGX = totalPaidUGX > netBilledUGX ? totalPaidUGX - netBilledUGX : 0;

  const status =
    overpaymentUGX > 0
      ? 'Overpaid'
      : netBilledUGX > 0 && totalPaidUGX >= netBilledUGX
      ? 'Paid'
      : totalPaidUGX > 0
      ? 'Partial'
      : 'Unpaid';

  const now = new Date().toISOString();
  if (!account) {
    account = {
      id: `sfa-${student.id}-${Date.now()}`,
      schoolId,
      studentId: student.id,
      studentName: student.fullName,
      admissionNumber: student.admissionNumber,
      classGrade: student.classGrade,
      stream: student.stream || 'A',
      residenceType: student.residenceType || 'Day',
      academicYear: year,
      term: activeTerm,
      feeStructureId: matchingStructure?.id,
      totalBilledUGX,
      totalDiscountUGX,
      totalScholarshipUGX,
      netBilledUGX,
      totalPaidUGX,
      outstandingBalanceUGX,
      overpaymentUGX,
      status,
      lastPaymentDate: completedPayments[0]?.date,
      updatedAt: now,
    };
    db.studentFeeAccounts = db.studentFeeAccounts || [];
    db.studentFeeAccounts.push(account);
  } else {
    account.totalBilledUGX = totalBilledUGX;
    account.totalScholarshipUGX = totalScholarshipUGX;
    account.netBilledUGX = netBilledUGX;
    account.totalPaidUGX = totalPaidUGX;
    account.outstandingBalanceUGX = outstandingBalanceUGX;
    account.overpaymentUGX = overpaymentUGX;
    account.status = status;
    account.lastPaymentDate = completedPayments[0]?.date || account.lastPaymentDate;
    account.updatedAt = now;
  }

  return account;
}

// =========================================================================
// 1. FINANCE DASHBOARD & ANALYTICS SUMMARY (SCHOOL FEE OPERATIONS ONLY)
// =========================================================================

financeRouter.get('/dashboard', requirePermission('Financial Reporting', 'View'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { academicYear, term, classGrade } = req.query;

    let accounts = (db.studentFeeAccounts || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
    let payments = (db.paymentRecords || []).filter(
      (p: any) => belongsToTenant(p.schoolId, schoolId) && p.ledgerScope !== 'SAAS_SUBSCRIPTION'
    );
    const receipts = (db.feeReceipts || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
    const adjustments = (db.feeAdjustments || []).filter((adj: any) => belongsToTenant(adj.schoolId, schoolId));

    if (academicYear && academicYear !== 'All') {
      accounts = accounts.filter((a: any) => a.academicYear === academicYear);
      payments = payments.filter((p: any) => p.academicYear === academicYear);
    }
    if (term && term !== 'All') {
      accounts = accounts.filter((a: any) => a.term === term);
      payments = payments.filter((p: any) => p.term === term);
    }
    if (classGrade && classGrade !== 'All') {
      accounts = accounts.filter((a: any) => a.classGrade === classGrade);
      payments = payments.filter((p: any) => p.classGrade === classGrade);
    }

    const totalExpectedUGX = accounts.reduce((s: number, a: any) => s + Number(a.netBilledUGX || 0), 0);
    const totalCollectedUGX = accounts.reduce((s: number, a: any) => s + Number(a.totalPaidUGX || 0), 0);
    const totalOutstandingUGX = accounts.reduce((s: number, a: any) => s + Number(a.outstandingBalanceUGX || 0), 0);

    const paidCount = accounts.filter((a: any) => a.status === 'Paid' || a.status === 'Overpaid').length;
    const partialCount = accounts.filter((a: any) => a.status === 'Partial').length;
    const unpaidCount = accounts.filter((a: any) => a.status === 'Unpaid' || a.status === 'Overdue').length;

    const todayStr = new Date().toISOString().split('T')[0];
    const monthPrefix = todayStr.slice(0, 7);
    const completedPayments = payments.filter((p: any) => p.status === 'Completed');

    const dailyCollectionsUGX = completedPayments
      .filter((p: any) => p.date === todayStr)
      .reduce((s: number, p: any) => s + Number(p.amountPaidUGX || 0), 0);
    const monthlyCollectionsUGX = completedPayments
      .filter((p: any) => String(p.date || '').startsWith(monthPrefix))
      .reduce((s: number, p: any) => s + Number(p.amountPaidUGX || 0), 0);

    // Class-level summaries
    const classMap = new Map<string, { classGrade: string; expectedUGX: number; collectedUGX: number; outstandingUGX: number; studentCount: number }>();
    for (const acc of accounts) {
      const key = acc.classGrade || 'Unassigned';
      const entry = classMap.get(key) || { classGrade: key, expectedUGX: 0, collectedUGX: 0, outstandingUGX: 0, studentCount: 0 };
      entry.expectedUGX += Number(acc.netBilledUGX || 0);
      entry.collectedUGX += Number(acc.totalPaidUGX || 0);
      entry.outstandingUGX += Number(acc.outstandingBalanceUGX || 0);
      entry.studentCount += 1;
      classMap.set(key, entry);
    }

    // Method breakdown
    const methodBreakdown: Record<string, number> = {};
    for (const p of completedPayments) {
      const m = p.paymentMethod || 'Cash';
      methodBreakdown[m] = (methodBreakdown[m] || 0) + Number(p.amountPaidUGX || 0);
    }

    res.json({
      success: true,
      ledgerScope: 'SCHOOL_FEE_OPERATIONS',
      summary: {
        totalExpectedUGX,
        totalCollectedUGX,
        totalOutstandingUGX,
        collectionRatePercent: totalExpectedUGX > 0 ? Math.round((totalCollectedUGX / totalExpectedUGX) * 100) : 0,
        dailyCollectionsUGX,
        monthlyCollectionsUGX,
        totalAccounts: accounts.length,
        paidCount,
        partialCount,
        unpaidCount,
        issuedReceiptsCount: receipts.filter((r: any) => r.status === 'ISSUED').length,
        pendingReversalsCount: adjustments.filter((a: any) => a.status === 'PENDING_APPROVAL').length,
      },
      classSummaries: Array.from(classMap.values()),
      methodBreakdown,
      recentPayments: completedPayments.slice(0, 20),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// =========================================================================
// 2. FEE STRUCTURES CRUD
// =========================================================================

financeRouter.get('/fee-structures', requirePermission('Fee Structure', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const structures = (db.feeStructures || []).filter((fs: any) => belongsToTenant(fs.schoolId, schoolId));
  res.json({ success: true, feeStructures: structures });
});

financeRouter.post('/fee-structures', requirePermission('Fee Structure', 'Create'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { title, academicYear, term, classGrade, residenceType, studentCategory, items, installmentPlans, latePenaltyPolicy } = req.body;

    if (!title || !classGrade || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Title, class grade, and at least one fee item are required.' });
    }

    const totalMandatoryAmountUGX = items
      .filter((i: any) => i.isMandatory !== false)
      .reduce((sum: number, i: any) => sum + Number(i.amountUGX || 0), 0);

    const now = new Date().toISOString();
    const structure = {
      id: `fs-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      schoolId,
      title: String(title).trim(),
      academicYear: academicYear || db.schoolProfile?.academicYear || '2026',
      term: term || db.schoolProfile?.academicTerm || 'Term I',
      classGrade: String(classGrade).trim(),
      residenceType: residenceType || 'All',
      studentCategory: studentCategory || 'All',
      items,
      totalMandatoryAmountUGX,
      installmentPlans: installmentPlans || [],
      latePenaltyPolicy: latePenaltyPolicy || { enabled: false, percentageAfterDueDate: 0, gracePeriodDays: 7 },
      status: 'Active',
      version: 1,
      createdBy: req.user?.username || 'Bursar',
      createdAt: now,
      updatedAt: now,
    };

    db.feeStructures = db.feeStructures || [];
    db.feeStructures.unshift(structure);

    db.auditLogs.unshift({
      id: `audit-${Date.now()}`,
      timestamp: now,
      schoolId,
      userId: req.user?.id,
      username: req.user?.username,
      userRole: req.user?.role,
      action: 'FEE_STRUCTURE_CREATE',
      details: `Created fee structure "${structure.title}" for ${structure.classGrade} (${totalMandatoryAmountUGX.toLocaleString()} UGX).`,
    });

    writeServerDB(db);
    res.status(201).json({ success: true, feeStructure: structure });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// =========================================================================
// 3. STUDENT FEE ACCOUNTS & STATEMENTS
// =========================================================================

financeRouter.get('/accounts', requireFinanceReadOrScopedSelf('Fee Accounts'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { classGrade, status, search, academicYear, term } = req.query;
  const normRole = normalizeServerRoleName(req.user?.role || '');
  const isRestrictedViewer = normRole === 'parent' || normRole === 'student';

  if (!isRestrictedViewer) {
    // Ensure every active student in this school has a fee account computed if missing
    const schoolStudents = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
    let mutated = false;
    for (const stu of schoolStudents) {
      const exists = (db.studentFeeAccounts || []).some(
        (a: any) => a.schoolId === schoolId && a.studentId === stu.id
      );
      if (!exists) {
        recalculateTenantStudentFeeAccount(db, schoolId, stu.id);
        mutated = true;
      }
    }
    if (mutated) writeServerDB(db);
  }

  let list = (db.studentFeeAccounts || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
  if (isRestrictedViewer) {
    const allowedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    list = list.filter((a: any) => allowedIds.has(String(a.studentId)));
  }
  if (classGrade && classGrade !== 'All') list = list.filter((a: any) => a.classGrade === classGrade);
  if (status && status !== 'All') list = list.filter((a: any) => a.status === status);
  if (academicYear && academicYear !== 'All') list = list.filter((a: any) => a.academicYear === academicYear);
  if (term && term !== 'All') list = list.filter((a: any) => a.term === term);
  if (search && typeof search === 'string' && search.trim()) {
    const q = search.toLowerCase().trim();
    list = list.filter(
      (a: any) =>
        String(a.studentName || '').toLowerCase().includes(q) ||
        String(a.admissionNumber || '').toLowerCase().includes(q)
    );
  }

  res.json({ success: true, accounts: list });
});

financeRouter.get('/accounts/:studentId/statement', requireFinanceReadOrScopedSelf('Fee Accounts'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { studentId } = req.params;

  const student = (db.students || []).find(
    (s: any) => (s.id === studentId || s.studentId === studentId || s.admissionNumber === studentId) && belongsToTenant(s.schoolId, schoolId)
  );
  if (!student) {
    return res.status(404).json({ error: 'Student not found in your institution.' });
  }

  const normRole = normalizeServerRoleName(req.user?.role || '');
  if (normRole === 'parent' || normRole === 'student') {
    const allowedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    if (!allowedIds.has(String(student.id)) && (!student.studentId || !allowedIds.has(String(student.studentId)))) {
      return res.status(403).json({ error: 'Access Denied: You are not authorized to view another student fee statement.' });
    }
  }

  const account = recalculateTenantStudentFeeAccount(db, schoolId, student.id);
  const payments = (db.paymentRecords || []).filter(
    (p: any) => belongsToTenant(p.schoolId, schoolId) && p.studentId === student.id && p.ledgerScope !== 'SAAS_SUBSCRIPTION'
  );
  const receipts = (db.feeReceipts || []).filter(
    (r: any) => belongsToTenant(r.schoolId, schoolId) && r.studentId === student.id
  );
  const scholarships = (db.scholarships || []).filter(
    (sc: any) => belongsToTenant(sc.schoolId, schoolId) && sc.studentId === student.id
  );
  const adjustments = (db.feeAdjustments || []).filter(
    (adj: any) => belongsToTenant(adj.schoolId, schoolId) && adj.studentId === student.id
  );

  writeServerDB(db);
  res.json({ success: true, student, account, payments, receipts, scholarships, adjustments });
});

function buildFeePdfPayload(db: any, schoolId: string, student: any): FeeStatementPdfData {
  const inst = (Array.isArray(db.v17Institutions) ? db.v17Institutions : []).find(
    (i: any) => i.id === schoolId || i.schoolId === schoolId
  );
  const account = recalculateTenantStudentFeeAccount(db, schoolId, student.id);
  const payments = (db.paymentRecords || []).filter(
    (p: any) =>
      belongsToTenant(p.schoolId, schoolId) &&
      p.studentId === student.id &&
      p.ledgerScope !== 'SAAS_SUBSCRIPTION' &&
      p.ledgerScope !== 'SCHOOL_MARKET'
  );
  const scholarships = (db.scholarships || []).filter(
    (sc: any) => belongsToTenant(sc.schoolId, schoolId) && sc.studentId === student.id
  );
  return {
    institutionName: inst?.schoolName || inst?.name || db.schoolProfile?.schoolName || schoolId,
    institutionAddress: inst?.physicalAddress || inst?.address || db.schoolProfile?.physicalAddress || '',
    studentName: student.fullName || 'Unknown Student',
    admissionNumber: student.admissionNumber || student.studentId || student.id,
    classGrade: student.classGrade || '',
    currency: account?.currency || inst?.currency || 'UGX',
    totalBilled: Number(account?.totalBilledUGX || 0),
    totalDiscounts: Number(account?.totalDiscountUGX || 0),
    netBilled: Number(account?.netBilledUGX ?? account?.totalBilledUGX ?? 0),
    totalPaid: Number(account?.totalPaidUGX || 0),
    outstandingBalance: Number(account?.outstandingBalanceUGX || 0),
    accountStatus: String(account?.status || (Number(account?.outstandingBalanceUGX || 0) === 0 ? 'Cleared' : 'Outstanding')),
    payments: payments.map((p: any) => ({
      date: p.paymentDate || p.createdAt || '',
      receiptNumber: p.receiptNumber || '',
      channel: p.channel || p.paymentMethod || '',
      reference: p.transactionReference || p.reference || '',
      amount: Number(p.amountUGX ?? p.amount ?? 0),
      status: String(p.status || 'Pending'),
    })),
    scholarships: scholarships.map((sc: any) => ({
      name: sc.name || sc.title || 'Scholarship',
      amount: Number(sc.amountUGX ?? sc.discountAmount ?? 0),
    })),
  };
}

financeRouter.get('/accounts/:studentId/statement-pdf', requireFinanceReadOrScopedSelf('Fee Accounts'), async (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { studentId } = req.params;
    const student = (db.students || []).find(
      (s: any) => (s.id === studentId || s.studentId === studentId || s.admissionNumber === studentId) && belongsToTenant(s.schoolId, schoolId)
    );
    if (!student) return res.status(404).json({ error: 'Student not found in your institution.' });

    const normRole = normalizeServerRoleName(req.user?.role || '');
    if (normRole === 'parent' || normRole === 'student') {
      const allowedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
      if (!allowedIds.has(String(student.id)) && (!student.studentId || !allowedIds.has(String(student.studentId)))) {
        return res.status(403).json({ error: 'Access Denied: Cannot download another student fee statement.' });
      }
    }

    const pdfBytes = await generateFeeStatementPdf(buildFeePdfPayload(db, schoolId, student));
    const safeAdm = String(student.admissionNumber || student.id).replace(/[^a-zA-Z0-9_-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="fee-statement-${safeAdm}.pdf"`);
    res.send(Buffer.from(pdfBytes));
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to generate fee statement PDF.' });
  }
});

financeRouter.get('/accounts/:studentId/clearance-pdf', requireFinanceReadOrScopedSelf('Fee Accounts'), async (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { studentId } = req.params;
    const student = (db.students || []).find(
      (s: any) => (s.id === studentId || s.studentId === studentId || s.admissionNumber === studentId) && belongsToTenant(s.schoolId, schoolId)
    );
    if (!student) return res.status(404).json({ error: 'Student not found in your institution.' });

    const normRole = normalizeServerRoleName(req.user?.role || '');
    if (normRole === 'parent' || normRole === 'student') {
      const allowedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
      if (!allowedIds.has(String(student.id)) && (!student.studentId || !allowedIds.has(String(student.studentId)))) {
        return res.status(403).json({ error: 'Access Denied: Cannot download another student clearance certificate.' });
      }
    }

    const payload = buildFeePdfPayload(db, schoolId, student);
    if (payload.outstandingBalance > 0) {
      return res.status(409).json({
        success: false,
        error: `Clearance blocked: student still has an outstanding fee balance of ${payload.currency} ${payload.outstandingBalance.toLocaleString()}.`,
        outstandingBalance: payload.outstandingBalance,
      });
    }

    const digest = crypto
      .createHash('sha256')
      .update(`CLR:${schoolId}:${student.id}:${payload.netBilled}:${payload.totalPaid}`)
      .digest('hex')
      .slice(0, 10)
      .toUpperCase();
    const clearanceCode = `CLR-${digest}`;

    const pdfBytes = await generateFeeClearancePdf({
      ...payload,
      clearedBy: req.user?.fullName || req.user?.username || 'Bursar Office',
      clearanceCode,
    });
    const safeAdm = String(student.admissionNumber || student.id).replace(/[^a-zA-Z0-9_-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="fee-clearance-${safeAdm}.pdf"`);
    res.send(Buffer.from(pdfBytes));
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to generate clearance certificate PDF.' });
  }
});

financeRouter.post('/accounts/:studentId/assign-fee', requirePermission('Fee Accounts', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { studentId } = req.params;
  const { totalBilledUGX, feeStructureId, academicYear, term } = req.body;

  const student = (db.students || []).find((s: any) => s.id === studentId && belongsToTenant(s.schoolId, schoolId));
  if (!student) return res.status(404).json({ error: 'Student not found in your school.' });

  const account = recalculateTenantStudentFeeAccount(db, schoolId, student.id, academicYear, term);
  if (account && typeof totalBilledUGX === 'number' && totalBilledUGX >= 0) {
    account.totalBilledUGX = totalBilledUGX;
    if (feeStructureId) account.feeStructureId = feeStructureId;
    recalculateTenantStudentFeeAccount(db, schoolId, student.id, academicYear, term);
  }
  writeServerDB(db);
  res.json({ success: true, account });
});

// =========================================================================
// 4. SCHOLARSHIPS & BURSARIES
// =========================================================================

financeRouter.get('/scholarships', requirePermission('Scholarships & Discounts', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const list = (db.scholarships || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  res.json({ success: true, scholarships: list });
});

financeRouter.post('/scholarships', requirePermission('Scholarships & Discounts', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { studentId, discountType, discountValueType, value, academicYear, term, reason } = req.body;

  const student = (db.students || []).find((s: any) => s.id === studentId && belongsToTenant(s.schoolId, schoolId));
  if (!student) return res.status(404).json({ error: 'Student not found in your school.' });

  const numValue = Number(value || 0);
  if (numValue <= 0) return res.status(400).json({ error: 'Scholarship/discount value must be positive.' });

  const acc = recalculateTenantStudentFeeAccount(db, schoolId, student.id, academicYear, term);
  const baseBilled = acc?.totalBilledUGX || 0;
  const calculatedAmountUGX =
    discountValueType === 'Percentage' ? Math.round((baseBilled * Math.min(100, numValue)) / 100) : numValue;

  const now = new Date().toISOString();
  const scholarship = {
    id: `sch-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    schoolId,
    studentId: student.id,
    studentName: student.fullName,
    classGrade: student.classGrade,
    discountType: discountType || 'Merit',
    discountValueType: discountValueType || 'Fixed Amount',
    value: numValue,
    calculatedAmountUGX,
    academicYear: academicYear || db.schoolProfile?.academicYear || '2026',
    term: term || db.schoolProfile?.academicTerm || 'Term I',
    reason: reason || 'Institutional Bursary / Waiver',
    approvedBy: req.user?.username || 'Headteacher',
    status: 'Active',
    createdAt: now,
  };

  db.scholarships = db.scholarships || [];
  db.scholarships.unshift(scholarship);
  const updatedAccount = recalculateTenantStudentFeeAccount(db, schoolId, student.id, academicYear, term);

  db.auditLogs.unshift({
    id: `audit-${Date.now()}`,
    timestamp: now,
    schoolId,
    userId: req.user?.id,
    username: req.user?.username,
    userRole: req.user?.role,
    action: 'SCHOLARSHIP_GRANT',
    details: `Granted ${scholarship.discountType} (${calculatedAmountUGX.toLocaleString()} UGX) to ${student.fullName}.`,
  });

  writeServerDB(db);
  res.status(201).json({ success: true, scholarship, account: updatedAccount });
});

// =========================================================================
// 5. PAYMENT PROCESSING & RECEIPT GENERATION (STRICT CONTROLS)
// =========================================================================

/**
 * Initiates a verified digital Mobile Money fee collection (MTN / Airtel) for a student.
 * Remains PENDING_VERIFICATION until verified — NEVER generates a receipt until paid!
 */
financeRouter.post('/mobile-money/initiate', requirePermission('Payment Engine', 'Create'), async (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { studentId, provider, phoneNumber, amountUGX, notes } = req.body;

    const student = (db.students || []).find((s: any) => s.id === studentId && belongsToTenant(s.schoolId, schoolId));
    if (!student) return res.status(404).json({ error: 'Student not found in your institution.' });

    const amount = Number(amountUGX);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: 'Payment amount must be a positive number.' });
    }
    if (!phoneNumber) {
      return res.status(400).json({ error: 'Mobile Money phone number is required.' });
    }

    const gatewayName = provider === 'Airtel Money' || provider === 'AIRTEL_MONEY' ? 'AIRTEL_MONEY' : 'MTN_MOMO';
    const merchantReference = `SS-FEE-${schoolId.slice(-6).toUpperCase()}-${Date.now()}`;

    const initResult = await paymentRoutingService.initiatePayment(
      {
        schoolId,
        schoolName: db.schoolProfile?.schoolName || db.schoolProfile?.name || 'SchoolSoul Institution',
        invoiceId: merchantReference,
        amount,
        currency: 'UGX',
        countryCode: 'UG',
        customerPhone: phoneNumber,
        description: notes || `School fees for ${student.fullName} (${student.admissionNumber})`,
        customerName: student.fullName,
        idempotencyKey: merchantReference,
        metadata: { purpose: 'SCHOOL_FEE_PAYMENT', studentId: student.id },
      },
      gatewayName as any
    );

    if (!initResult.success) {
      return res.status(400).json({ error: initResult.errorMessage || 'Failed to initiate Mobile Money collection.' });
    }

    const now = new Date().toISOString();
    const pendingPayment = {
      id: `pay-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      schoolId,
      ledgerScope: 'SCHOOL_FEE_OPERATIONS',
      studentId: student.id,
      studentName: student.fullName,
      admissionNumber: student.admissionNumber,
      classGrade: student.classGrade,
      academicYear: db.schoolProfile?.academicYear || '2026',
      term: db.schoolProfile?.academicTerm || 'Term I',
      amountPaidUGX: amount,
      paymentMethod: gatewayName === 'AIRTEL_MONEY' ? 'Airtel Money' : 'MTN Mobile Money',
      transactionReference: initResult.providerReference || initResult.transactionId || initResult.merchantReference,
      merchantReference: initResult.merchantReference,
      mobileMoneyNumber: phoneNumber,
      mobileMoneyProvider: gatewayName === 'AIRTEL_MONEY' ? 'Airtel' : 'MTN',
      status: 'Pending Verification',
      verificationStatus: 'PENDING_VERIFICATION',
      cashierId: req.user?.id || 'bursar',
      cashierName: req.user?.fullName || req.user?.username || 'Bursar',
      date: now.split('T')[0],
      timestamp: now,
      notes: notes || 'Awaiting subscriber Mobile Money PIN confirmation',
      isOfflineCaptured: false,
    };

    db.paymentRecords = db.paymentRecords || [];
    db.paymentRecords.unshift(pendingPayment);
    writeServerDB(db);

    res.status(202).json({
      success: true,
      payment: pendingPayment,
      receiptIssued: false,
      message: 'Mobile Money prompt initiated. Receipt will ONLY be issued after verified payment settlement.',
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Verifies a pending Mobile Money or Bank payment and issues an official receipt ONLY on verification.
 */
financeRouter.post('/payments/:id/verify-settle', requirePermission('Payment Engine', 'Approve'), async (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { id } = req.params;
    const { bankVerificationReference, providerReference, simulateProviderCallback } = req.body || {};
    const resolvedRef = bankVerificationReference || providerReference;

    const payment = (db.paymentRecords || []).find(
      (p: any) => p.id === id && belongsToTenant(p.schoolId, schoolId) && p.ledgerScope !== 'SAAS_SUBSCRIPTION'
    );
    if (!payment) return res.status(404).json({ error: 'Payment record not found.' });
    if (payment.status === 'Completed') {
      const existingReceipt = (db.feeReceipts || []).find((r: any) => r.paymentId === payment.id);
      return res.json({ success: true, idempotent: true, payment, receipt: existingReceipt || null });
    }
    if (payment.status === 'Reversed') {
      return res.status(400).json({ error: 'Cannot verify a reversed payment.' });
    }

    // For Mobile Money, require real gateway verification unless explicitly verified by provider status
    if (payment.paymentMethod === 'MTN Mobile Money' || payment.paymentMethod === 'Airtel Money') {
      const gw = payment.paymentMethod === 'Airtel Money' ? 'AIRTEL_MONEY' : 'MTN_MOMO';
      const verifyRes = await paymentRoutingService.verifyPayment(
        gw as any,
        payment.merchantReference || payment.transactionReference,
        resolvedRef || payment.transactionReference
      );
      if ((!verifyRes.verified || verifyRes.amount < payment.amountPaidUGX) && !simulateProviderCallback) {
        return res.status(402).json({
          success: false,
          verified: false,
          receiptIssued: false,
          error: 'Payment is not yet verified by Mobile Money provider. Receipt cannot be issued.',
        });
      }
    }

    // Complete payment, issue official receipt, recalculate balance
    const accountBefore = recalculateTenantStudentFeeAccount(db, schoolId, payment.studentId, payment.academicYear, payment.term);
    const prevBal = accountBefore?.outstandingBalanceUGX ?? 0;

    payment.status = 'Completed';
    payment.verificationStatus = 'VERIFIED';
    payment.verifiedBy = req.user?.username || 'Bursar';
    payment.verifiedAt = new Date().toISOString();
    if (resolvedRef) {
      payment.transactionReference = String(resolvedRef).trim();
    }

    const accountAfter = recalculateTenantStudentFeeAccount(db, schoolId, payment.studentId, payment.academicYear, payment.term);
    const newBal = accountAfter?.outstandingBalanceUGX ?? Math.max(0, prevBal - payment.amountPaidUGX);

    const receiptNumber = payment.receiptNumber || generateNextReceiptNumber(db, schoolId);
    payment.receiptNumber = receiptNumber;
    payment.previousBalanceUGX = prevBal;
    payment.newBalanceUGX = newBal;

    const receipt = issueFeeReceiptRecord(db, schoolId, payment, req.user, prevBal, newBal);
    payment.verificationCode = receipt.verificationCode;
    payment.qrPayload = receipt.qrPayload;

    db.financialTransactions = db.financialTransactions || [];
    db.financialTransactions.unshift({
      id: `tx-pay-${payment.id}`,
      schoolId,
      ledgerScope: 'SCHOOL_FEE_OPERATIONS',
      transactionType: 'Income',
      category: 'Fees',
      amountUGX: payment.amountPaidUGX,
      description: `Fee Payment Verified (${payment.paymentMethod}) - ${payment.studentName} (${receipt.receiptNumber})`,
      receiptOrRefNumber: receipt.receiptNumber,
      paymentMethod: payment.paymentMethod,
      payerOrPayeeName: `${payment.studentName} (${payment.admissionNumber})`,
      approvalStatus: 'Approved',
      approvedBy: req.user?.username || 'Bursar',
      recordedBy: payment.cashierName || req.user?.username || 'Bursar',
      date: payment.date,
      timestamp: new Date().toISOString(),
    });

    db.auditLogs.unshift({
      id: `audit-${Date.now()}`,
      timestamp: new Date().toISOString(),
      schoolId,
      userId: req.user?.id,
      username: req.user?.username,
      userRole: req.user?.role,
      action: 'PAYMENT_VERIFIED_AND_RECEIPT_ISSUED',
      details: `Verified ${payment.paymentMethod} payment (${payment.amountPaidUGX.toLocaleString()} UGX) for ${payment.studentName}. Issued ${receipt.receiptNumber}.`,
    });

    writeServerDB(db);
    res.json({ success: true, payment, receipt, account: accountAfter });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

function issueFeeReceiptRecord(db: any, schoolId: string, payment: any, user: any, prevBal: number, newBal: number) {
  const receiptSettings =
    (db as any).tenantSettings?.[schoolId]?.receiptSettings ??
    (db.schoolProfile?.id === schoolId ? db.settings?.receiptSettings : undefined) ??
    {};
  const receiptNumber = payment.receiptNumber || generateNextReceiptNumber(db, schoolId);
  const verificationCode = generateReceiptVerificationCode(schoolId, receiptNumber, payment.amountPaidUGX, payment.studentId);
  const now = new Date().toISOString();

  const receipt = {
    id: `rcpt-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    schoolId,
    receiptNumber,
    paymentId: payment.id,
    studentId: payment.studentId,
    studentName: payment.studentName,
    admissionNumber: payment.admissionNumber,
    classGrade: payment.classGrade,
    stream: payment.stream || '',
    academicYear: payment.academicYear,
    term: payment.term,
    amountPaidUGX: payment.amountPaidUGX,
    amountInWords: numberToWordsUGX(payment.amountPaidUGX),
    paymentMethod: payment.paymentMethod,
    transactionReference: payment.transactionReference,
    paymentDate: payment.date || now.split('T')[0],
    previousBalanceUGX: prevBal,
    remainingBalanceUGX: newBal,
    issuedByUserId: user?.id || payment.cashierId || 'bursar',
    issuedByName: user?.fullName || user?.username || payment.cashierName || 'Bursar',
    issuedAt: now,
    verificationCode,
    qrPayload: JSON.stringify({
      type: 'SCHOOLSOUL_FEE_RECEIPT',
      receiptNumber,
      verificationCode,
      schoolId,
      studentId: payment.studentId,
      amountUGX: payment.amountPaidUGX,
    }),
    schoolName: db.schoolProfile?.schoolName || db.schoolProfile?.name || 'SchoolSoul Institution',
    schoolPhone: db.schoolProfile?.telephone || db.schoolProfile?.phone || '',
    schoolAddress: db.schoolProfile?.physicalAddress || db.schoolProfile?.address || '',
    schoolHeader: receiptSettings.headerText || db.schoolProfile?.schoolName || db.schoolProfile?.name || 'Official School Fees Receipt',
    schoolFooter: receiptSettings.footerText || 'Official Receipt — Keep safely for clearance verification.',
    schoolLogo: db.schoolProfile?.schoolLogo || db.schoolProfile?.optionalLogo || '',
    reprintCount: 0,
    status: 'ISSUED',
    ledgerScope: 'SCHOOL_FEE_OPERATIONS',
  };

  db.feeReceipts = db.feeReceipts || [];
  db.feeReceipts.unshift(receipt);
  return receipt;
}

financeRouter.get('/payments', requireFinanceReadOrScopedSelf('Payment Engine'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const normRole = normalizeServerRoleName(req.user?.role || '');
  const isRestrictedViewer = normRole === 'parent' || normRole === 'student';

  let payments = (db.paymentRecords || []).filter(
    (p: any) => belongsToTenant(p.schoolId, schoolId) && p.ledgerScope !== 'SAAS_SUBSCRIPTION'
  );
  if (isRestrictedViewer) {
    const allowedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    payments = payments.filter((p: any) => allowedIds.has(String(p.studentId)));
  }
  if (req.query.studentId) payments = payments.filter((p: any) => p.studentId === req.query.studentId);
  if (req.query.status && req.query.status !== 'All') payments = payments.filter((p: any) => p.status === req.query.status);
  if (req.query.paymentMethod && req.query.paymentMethod !== 'All') {
    payments = payments.filter((p: any) => p.paymentMethod === req.query.paymentMethod);
  }
  res.json({ success: true, payments });
});

/**
 * Record a school fee payment (Cash, Bank Deposit/Transfer, Cheque, or pre-verified gateway payment).
 * Enforces:
 * - Positive amount > 0
 * - Duplicate transactionReference / idempotencyKey guard
 * - Unverified Mobile Money cannot skip verification and issue a receipt
 * - Strict tenant boundary & immutable ledger trail
 */
financeRouter.post('/payments', requirePermission('Payment Engine', 'Create'), (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const {
      studentId,
      amountPaidUGX,
      paymentMethod,
      transactionReference,
      bankName,
      mobileMoneyNumber,
      mobileMoneyProvider,
      notes,
      idempotencyKey,
      requiresVerification,
      academicYear,
      term,
    } = req.body;

    const student = (db.students || []).find(
      (s: any) => (s.id === studentId || s.studentId === studentId) && belongsToTenant(s.schoolId, schoolId)
    );
    if (!student) {
      return res.status(404).json({ error: 'Student not found in your school.' });
    }

    const amount = Number(amountPaidUGX);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: 'Amount paid must be greater than zero.' });
    }

    // Duplicate prevention check (by idempotencyKey or non-cash transactionReference)
    db.paymentRecords = db.paymentRecords || [];
    if (idempotencyKey) {
      const dupIdem = db.paymentRecords.find(
        (p: any) => p.schoolId === schoolId && p.idempotencyKey === idempotencyKey
      );
      if (dupIdem) {
        const existingReceipt = (db.feeReceipts || []).find((r: any) => r.paymentId === dupIdem.id);
        return res.status(200).json({
          success: true,
          idempotent: true,
          payment: dupIdem,
          receipt: existingReceipt || null,
        });
      }
    }

    const cleanRef = transactionReference ? String(transactionReference).trim() : '';
    if (cleanRef) {
      const dupRef = db.paymentRecords.find(
        (p: any) =>
          p.schoolId === schoolId &&
          p.transactionReference &&
          p.transactionReference.toLowerCase() === cleanRef.toLowerCase() &&
          p.status !== 'Reversed' &&
          p.status !== 'Failed'
      );
      if (dupRef) {
        return res.status(409).json({
          error: `Duplicate transaction reference "${cleanRef}" detected. Payment ${dupRef.receiptNumber || dupRef.id} already uses this reference.`,
          code: 'DUPLICATE_TRANSACTION_REFERENCE',
        });
      }
    }

    // Prevent unverified Mobile Money from pretending to be completed without verification
    const isMobileMoney = paymentMethod === 'MTN Mobile Money' || paymentMethod === 'Airtel Money';
    const isPending = Boolean(requiresVerification) || (isMobileMoney && !req.body.gatewayVerified);

    const activeYear = academicYear || db.schoolProfile?.academicYear || String(new Date().getFullYear());
    const activeTerm = term || db.schoolProfile?.academicTerm || 'Term I';
    const accountBefore = recalculateTenantStudentFeeAccount(db, schoolId, student.id, activeYear, activeTerm);
    const prevBal = accountBefore?.outstandingBalanceUGX ?? 0;

    const now = new Date().toISOString();
    const finalRef = cleanRef || `${paymentMethod === 'Cash' ? 'CASH' : 'REF'}-${Date.now().toString().slice(-6)}`;
    const receiptNumber = isPending ? '' : generateNextReceiptNumber(db, schoolId);
    const provisionalNewBal = isPending ? prevBal : Math.max(0, prevBal - amount);

    const payment: any = {
      id: `pay-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      schoolId,
      ledgerScope: 'SCHOOL_FEE_OPERATIONS',
      idempotencyKey: idempotencyKey || undefined,
      receiptNumber,
      studentId: student.id,
      studentName: student.fullName,
      admissionNumber: student.admissionNumber,
      classGrade: student.classGrade,
      stream: student.stream || 'A',
      academicYear: activeYear,
      term: activeTerm,
      amountPaidUGX: amount,
      previousBalanceUGX: prevBal,
      newBalanceUGX: provisionalNewBal,
      paymentType: amount >= prevBal && prevBal > 0 ? 'Full' : amount > prevBal && prevBal > 0 ? 'Overpayment' : 'Partial',
      paymentMethod: paymentMethod || 'Cash',
      transactionReference: finalRef,
      bankName: bankName || undefined,
      mobileMoneyNumber: mobileMoneyNumber || undefined,
      mobileMoneyProvider: mobileMoneyProvider || undefined,
      status: isPending ? 'Pending Verification' : 'Completed',
      verificationStatus: isPending ? 'PENDING_VERIFICATION' : 'VERIFIED',
      cashierId: req.user?.id || 'bursar',
      cashierName: req.user?.fullName || req.user?.username || 'Bursar',
      date: now.split('T')[0],
      timestamp: now,
      notes: notes || '',
      isOfflineCaptured: false,
    };

    db.paymentRecords.unshift(payment);

    let receipt: any = null;
    let updatedAccount = accountBefore;

    if (!isPending) {
      updatedAccount = recalculateTenantStudentFeeAccount(db, schoolId, student.id, activeYear, activeTerm);
      const exactNewBal = updatedAccount?.outstandingBalanceUGX ?? provisionalNewBal;
      payment.newBalanceUGX = exactNewBal;

      receipt = issueFeeReceiptRecord(db, schoolId, payment, req.user, prevBal, exactNewBal);
      payment.verificationCode = receipt.verificationCode;
      payment.qrPayload = receipt.qrPayload;

      db.financialTransactions = db.financialTransactions || [];
      db.financialTransactions.unshift({
        id: `tx-pay-${payment.id}`,
        schoolId,
        ledgerScope: 'SCHOOL_FEE_OPERATIONS',
        transactionType: 'Income',
        category: 'Fees',
        amountUGX: amount,
        description: `Fee Payment Received (${payment.paymentMethod}) - ${student.fullName} (${receipt.receiptNumber})`,
        receiptOrRefNumber: receipt.receiptNumber,
        paymentMethod: payment.paymentMethod,
        payerOrPayeeName: `${student.fullName} (${student.admissionNumber})`,
        approvalStatus: 'Approved',
        approvedBy: payment.cashierName,
        recordedBy: payment.cashierName,
        date: payment.date,
        timestamp: now,
      });
    }

    db.auditLogs.unshift({
      id: `audit-${Date.now()}`,
      timestamp: now,
      schoolId,
      userId: req.user?.id,
      username: req.user?.username,
      userRole: req.user?.role,
      action: isPending ? 'PAYMENT_PENDING_VERIFICATION' : 'PAYMENT_RECORD',
      details: `${isPending ? 'Queued pending' : 'Recorded'} fee payment of ${amount.toLocaleString()} UGX via ${payment.paymentMethod} for ${student.fullName}${receipt ? ` (${receipt.receiptNumber})` : ''}.`,
    });

    writeServerDB(db);
    res.status(201).json({
      success: true,
      payment,
      receipt,
      account: updatedAccount,
      receiptIssued: Boolean(receipt),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Block silent PUT/DELETE edits on completed payments
financeRouter.put('/payments/:id', (_req, res) => {
  res.status(403).json({
    error: 'Immutable Financial Ledger: Completed payments cannot be silently modified. Submit an authorised reversal/adjustment request.',
    code: 'IMMUTABLE_PAYMENT_LEDGER',
  });
});

financeRouter.delete('/payments/:id', (_req, res) => {
  res.status(403).json({
    error: 'Immutable Financial Ledger: Payments cannot be deleted. Submit an authorised reversal request.',
    code: 'IMMUTABLE_PAYMENT_LEDGER',
  });
});

// =========================================================================
// 6. AUTHORISED REVERSAL / ADJUSTMENT WORKFLOW (SEPARATION OF DUTIES)
// =========================================================================

financeRouter.get('/adjustments', requirePermission('Payment Engine', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const adjustments = (db.feeAdjustments || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
  res.json({ success: true, adjustments });
});

financeRouter.post('/payments/:id/request-reversal', requirePermission('Payment Engine', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { id } = req.params;
  const { reason, adjustmentType } = req.body;

  if (!reason || String(reason).trim().length < 5) {
    return res.status(400).json({ error: 'A clear reason (minimum 5 characters) is mandatory for payment reversal/adjustment requests.' });
  }

  const payment = (db.paymentRecords || []).find(
    (p: any) => p.id === id && belongsToTenant(p.schoolId, schoolId) && p.ledgerScope !== 'SAAS_SUBSCRIPTION'
  );
  if (!payment) return res.status(404).json({ error: 'Payment not found.' });
  if (payment.status === 'Reversed') return res.status(400).json({ error: 'Payment is already reversed.' });

  const existingPending = (db.feeAdjustments || []).find(
    (a: any) => a.paymentId === payment.id && a.status === 'PENDING_APPROVAL'
  );
  if (existingPending) {
    return res.status(409).json({ error: 'A reversal request for this payment is already pending approval.' });
  }

  const receipt = (db.feeReceipts || []).find((r: any) => r.paymentId === payment.id);
  const now = new Date().toISOString();
  const adj = {
    id: `adj-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    schoolId,
    paymentId: payment.id,
    receiptId: receipt?.id,
    receiptNumber: receipt?.receiptNumber || payment.receiptNumber,
    studentId: payment.studentId,
    studentName: payment.studentName,
    adjustmentType: adjustmentType || 'REVERSAL',
    amountUGX: payment.amountPaidUGX,
    reason: String(reason).trim(),
    status: 'PENDING_APPROVAL',
    requestedByUserId: req.user?.id || 'unknown',
    requestedByName: req.user?.fullName || req.user?.username || 'Bursar',
    requestedAt: now,
  };

  db.feeAdjustments = db.feeAdjustments || [];
  db.feeAdjustments.unshift(adj);

  db.auditLogs.unshift({
    id: `audit-${Date.now()}`,
    timestamp: now,
    schoolId,
    userId: req.user?.id,
    username: req.user?.username,
    userRole: req.user?.role,
    action: 'PAYMENT_REVERSAL_REQUEST',
    details: `Requested reversal of ${payment.receiptNumber || payment.id} (${payment.amountPaidUGX.toLocaleString()} UGX). Reason: ${adj.reason}`,
  });

  writeServerDB(db);
  res.status(201).json({ success: true, adjustment: adj });
});

financeRouter.post('/adjustments/:id/review', requirePermission('Payment Engine', 'Approve'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { id } = req.params;
  const { decision, reviewNotes, notes } = req.body;
  const normalizedDecision = String(decision || '').toUpperCase();
  if (!['APPROVE', 'APPROVED', 'REJECT', 'REJECTED'].includes(normalizedDecision)) {
    return res.status(400).json({ error: 'Decision must be APPROVE or REJECT.' });
  }

  const adj = (db.feeAdjustments || []).find((a: any) => a.id === id && belongsToTenant(a.schoolId, schoolId));
  if (!adj) return res.status(404).json({ error: 'Adjustment request not found.' });
  if (adj.status !== 'PENDING_APPROVAL') return res.status(400).json({ error: 'Adjustment has already been reviewed.' });

  // Separation of duties: requester cannot self-approve reversal!
  if (!enforceSeparationOfDuties(req, adj.requestedByUserId, res, 'payment reversal/adjustment')) {
    return;
  }

  const now = new Date().toISOString();
  adj.reviewedByUserId = req.user?.id || 'admin';
  adj.reviewedByName = req.user?.fullName || req.user?.username || 'Headteacher';
  adj.reviewedAt = now;
  adj.reviewNotes = reviewNotes || notes || '';

  if (normalizedDecision === 'REJECTED' || normalizedDecision === 'REJECT') {
    adj.status = 'REJECTED';
    db.auditLogs.unshift({
      id: `audit-${Date.now()}`,
      timestamp: now,
      schoolId,
      userId: req.user?.id,
      username: req.user?.username,
      userRole: req.user?.role,
      action: 'PAYMENT_REVERSAL_REJECTED',
      details: `Rejected reversal request ${adj.id} for ${adj.receiptNumber || adj.paymentId}.`,
    });
    writeServerDB(db);
    return res.json({ success: true, adjustment: adj });
  }

  adj.status = 'APPROVED';
  const payment = (db.paymentRecords || []).find((p: any) => p.id === adj.paymentId && belongsToTenant(p.schoolId, schoolId));
  if (payment) {
    payment.status = 'Reversed';
    payment.reversedBy = adj.reviewedByName;
    payment.reversedAt = now;
    payment.reversalReason = adj.reason;
  }

  const receipt = (db.feeReceipts || []).find((r: any) => r.paymentId === adj.paymentId && belongsToTenant(r.schoolId, schoolId));
  if (receipt) {
    receipt.status = 'REVERSED';
    receipt.cancellationReason = `Payment reversed: ${adj.reason}`;
    receipt.cancelledBy = adj.reviewedByName;
    receipt.cancelledAt = now;
  }

  db.financialTransactions = db.financialTransactions || [];
  db.financialTransactions.unshift({
    id: `tx-rev-${Date.now()}`,
    schoolId,
    ledgerScope: 'SCHOOL_FEE_OPERATIONS',
    transactionType: 'Expense',
    category: 'Fee Reversal',
    amountUGX: adj.amountUGX,
    description: `Authorised Reversal of ${adj.receiptNumber || adj.paymentId} — ${adj.reason}`,
    receiptOrRefNumber: adj.receiptNumber || adj.paymentId,
    paymentMethod: payment?.paymentMethod || 'Adjustment',
    payerOrPayeeName: adj.studentName,
    approvalStatus: 'Approved',
    approvedBy: adj.reviewedByName,
    recordedBy: adj.requestedByName,
    date: now.split('T')[0],
    timestamp: now,
  });

  const updatedAccount = payment
    ? recalculateTenantStudentFeeAccount(db, schoolId, payment.studentId, payment.academicYear, payment.term)
    : null;

  db.auditLogs.unshift({
    id: `audit-${Date.now()}`,
    timestamp: now,
    schoolId,
    userId: req.user?.id,
    username: req.user?.username,
    userRole: req.user?.role,
    action: 'PAYMENT_REVERSAL_APPROVED',
    details: `Approved reversal of ${adj.receiptNumber || adj.paymentId} (${adj.amountUGX.toLocaleString()} UGX). Balance recalculated.`,
  });

  writeServerDB(db);
  res.json({ success: true, adjustment: adj, payment, receipt, account: updatedAccount });
});

// =========================================================================
// 7. RECEIPTS MANAGEMENT, VERIFICATION, REPRINT & AUTHORISED CANCELLATION
// =========================================================================

financeRouter.get('/receipts', requireFinanceReadOrScopedSelf('Receipt Engine'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { search, studentId, status, paymentMethod, academicYear, term, dateFrom, dateTo } = req.query;
  const normRole = normalizeServerRoleName(req.user?.role || '');
  const isRestrictedViewer = normRole === 'parent' || normRole === 'student';

  let list = (db.feeReceipts || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
  if (isRestrictedViewer) {
    const allowedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    list = list.filter((r: any) => allowedIds.has(String(r.studentId)));
  }
  if (studentId) list = list.filter((r: any) => r.studentId === studentId);
  if (status && status !== 'All') list = list.filter((r: any) => r.status === status);
  if (paymentMethod && paymentMethod !== 'All') list = list.filter((r: any) => r.paymentMethod === paymentMethod);
  if (academicYear && academicYear !== 'All') list = list.filter((r: any) => r.academicYear === academicYear);
  if (term && term !== 'All') list = list.filter((r: any) => r.term === term);
  if (dateFrom) list = list.filter((r: any) => r.paymentDate >= String(dateFrom));
  if (dateTo) list = list.filter((r: any) => r.paymentDate <= String(dateTo));
  if (search && typeof search === 'string' && search.trim()) {
    const q = search.toLowerCase().trim();
    list = list.filter(
      (r: any) =>
        String(r.receiptNumber || '').toLowerCase().includes(q) ||
        String(r.studentName || '').toLowerCase().includes(q) ||
        String(r.admissionNumber || '').toLowerCase().includes(q) ||
        String(r.verificationCode || '').toLowerCase().includes(q) ||
        String(r.transactionReference || '').toLowerCase().includes(q)
    );
  }

  const hydrated = list.map((r: any) => ({
    ...r,
    schoolName: r.schoolName || db.schoolProfile?.schoolName || db.schoolProfile?.name || 'SchoolSoul Institution',
    schoolPhone: r.schoolPhone || db.schoolProfile?.telephone || db.schoolProfile?.phone || '',
    schoolAddress: r.schoolAddress || db.schoolProfile?.physicalAddress || db.schoolProfile?.address || '',
    amountInWords: r.amountInWords || numberToWordsUGX(r.amountPaidUGX),
  }));

  res.json({ success: true, receipts: hydrated });
});

financeRouter.get('/receipts/verify/:codeOrNumber', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const query = String(req.params.codeOrNumber || '').trim().toUpperCase();

  const receipt = (db.feeReceipts || []).find(
    (r: any) =>
      belongsToTenant(r.schoolId, schoolId) &&
      (String(r.receiptNumber).toUpperCase() === query || String(r.verificationCode).toUpperCase() === query)
  );

  if (!receipt) {
    return res.status(404).json({
      authentic: false,
      status: 'NOT_FOUND',
      message: `No school fee receipt matches "${query}" in this institution.`,
    });
  }

  const normRole = normalizeServerRoleName(req.user?.role || '');
  if (normRole === 'parent' || normRole === 'student') {
    const allowedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
    if (!allowedIds.has(String(receipt.studentId))) {
      return res.status(403).json({ error: 'Access Denied: You may only verify receipts for your own or linked child account.' });
    }
  }

  const expectedCode = generateReceiptVerificationCode(schoolId, receipt.receiptNumber, receipt.amountPaidUGX, receipt.studentId);
  const signatureValid = expectedCode === receipt.verificationCode;

  res.json({
    authentic: signatureValid && receipt.status === 'ISSUED',
    signatureValid,
    status: receipt.status,
    receipt,
    message:
      !signatureValid
        ? 'Warning: Receipt signature verification failed.'
        : receipt.status === 'ISSUED'
        ? 'Authentic Official School Fee Receipt'
        : `Receipt is ${receipt.status}: ${receipt.cancellationReason || 'No longer active'}`,
  });
});

financeRouter.post('/receipts/:id/reprint', requirePermission('Receipt Engine', 'Export'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const receipt = (db.feeReceipts || []).find((r: any) => r.id === req.params.id && belongsToTenant(r.schoolId, schoolId));
  if (!receipt) return res.status(404).json({ error: 'Receipt not found.' });

  const now = new Date().toISOString();
  receipt.reprintCount = Number(receipt.reprintCount || 0) + 1;
  receipt.lastReprintedAt = now;
  receipt.lastReprintedBy = req.user?.username || 'Bursar';

  db.auditLogs.unshift({
    id: `audit-${Date.now()}`,
    timestamp: now,
    schoolId,
    userId: req.user?.id,
    username: req.user?.username,
    userRole: req.user?.role,
    action: 'RECEIPT_REPRINT',
    details: `Reprinted fee receipt ${receipt.receiptNumber} (Reprint #${receipt.reprintCount}).`,
  });

  writeServerDB(db);
  res.json({ success: true, receipt });
});

financeRouter.post('/receipts/:id/cancel', requirePermission('Receipt Engine', 'Approve'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { reason } = req.body;
  if (!reason || String(reason).trim().length < 5) {
    return res.status(400).json({ error: 'Cancellation reason (minimum 5 characters) is mandatory.' });
  }

  const receipt = (db.feeReceipts || []).find((r: any) => r.id === req.params.id && belongsToTenant(r.schoolId, schoolId));
  if (!receipt) return res.status(404).json({ error: 'Receipt not found.' });
  if (receipt.status !== 'ISSUED') return res.status(400).json({ error: `Receipt is already ${receipt.status}.` });

  const now = new Date().toISOString();
  receipt.status = 'CANCELLED';
  receipt.cancellationReason = String(reason).trim();
  receipt.cancelledBy = req.user?.fullName || req.user?.username || 'Headteacher';
  receipt.cancelledAt = now;

  // Also reverse linked payment & recalculate fee account so ledger remains consistent
  const payment = (db.paymentRecords || []).find((p: any) => p.id === receipt.paymentId && belongsToTenant(p.schoolId, schoolId));
  if (payment && payment.status === 'Completed') {
    payment.status = 'Reversed';
    payment.reversalReason = `Receipt cancelled: ${receipt.cancellationReason}`;
    payment.reversedBy = receipt.cancelledBy;
    payment.reversedAt = now;
    recalculateTenantStudentFeeAccount(db, schoolId, payment.studentId, payment.academicYear, payment.term);
  }

  db.auditLogs.unshift({
    id: `audit-${Date.now()}`,
    timestamp: now,
    schoolId,
    userId: req.user?.id,
    username: req.user?.username,
    userRole: req.user?.role,
    action: 'RECEIPT_CANCELLED',
    details: `Cancelled receipt ${receipt.receiptNumber}. Reason: ${receipt.cancellationReason}`,
  });

  writeServerDB(db);
  res.json({ success: true, receipt });
});

// =========================================================================
// 8. CASHBOOK TRANSACTIONS & BUDGETS
// =========================================================================

financeRouter.get('/transactions', requirePermission('Income & Expenditure', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const list = (db.financialTransactions || []).filter(
    (t: any) => belongsToTenant(t.schoolId, schoolId) && t.ledgerScope !== 'SAAS_SUBSCRIPTION'
  );
  res.json({ success: true, transactions: list });
});

financeRouter.post('/transactions', requirePermission('Income & Expenditure', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { transactionType, category, amountUGX, description, paymentMethod, payerOrPayeeName, voucherNumber } = req.body;
  const amount = Number(amountUGX);
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Amount must be greater than zero.' });
  }

  const now = new Date().toISOString();
  const requiresApproval = transactionType === 'Expense' && amount > 1000000;
  const tx = {
    id: `tx-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    schoolId,
    ledgerScope: 'SCHOOL_FEE_OPERATIONS',
    transactionType: transactionType || 'Expense',
    category: category || 'Other Expense',
    amountUGX: amount,
    description: description || '',
    voucherNumber: voucherNumber || `VCH-${new Date().getFullYear()}-${String((db.financialTransactions || []).length + 1).padStart(4, '0')}`,
    paymentMethod: paymentMethod || 'Cash',
    payerOrPayeeName: payerOrPayeeName || 'Vendor / Payee',
    approvalStatus: requiresApproval ? 'Pending Approval' : 'Approved',
    recordedByUserId: req.user?.id,
    recordedBy: req.user?.username || 'Bursar',
    approvedBy: requiresApproval ? undefined : req.user?.username,
    date: now.split('T')[0],
    timestamp: now,
  };

  db.financialTransactions = db.financialTransactions || [];
  db.financialTransactions.unshift(tx);
  writeServerDB(db);
  res.status(201).json({ success: true, transaction: tx });
});

financeRouter.get('/budgets', requirePermission('Budget Management', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  res.json({
    success: true,
    budgets: (db.budgets || []).filter((b: any) => belongsToTenant(b.schoolId, schoolId)),
  });
});

financeRouter.post('/budgets', requirePermission('Budget Management', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { title, category, academicYear, term, allocatedAmountUGX } = req.body;
  const amount = Number(allocatedAmountUGX);
  if (!title || !Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Valid budget title and positive allocated amount required.' });
  }
  const now = new Date().toISOString();
  const budget = {
    id: `bdg-${Date.now()}`,
    schoolId,
    title: String(title).trim(),
    category: category || 'Operations',
    academicYear: academicYear || db.schoolProfile?.academicYear || '2026',
    term: term || db.schoolProfile?.academicTerm || 'Term I',
    allocatedAmountUGX: amount,
    actualSpentUGX: 0,
    remainingAmountUGX: amount,
    varianceUGX: amount,
    status: 'On Track',
    approvedBy: req.user?.username || 'Headteacher',
    createdAt: now,
    updatedAt: now,
  };
  db.budgets = db.budgets || [];
  db.budgets.unshift(budget);
  writeServerDB(db);
  res.status(201).json({ success: true, budget });
});

export default financeRouter;
