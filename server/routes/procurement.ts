import { Router } from 'express';
import crypto from 'crypto';
import { readServerDB, writeServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  belongsToCampus,
  belongsToTenant,
  enforceSeparationOfDuties,
  getEffectiveRolesForRequest,
  hasServerPermission,
  requireAuth,
  requirePermission,
  resolveTenantSchoolId,
  resolveUserCampusId,
} from '../middleware/authMiddleware';

import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v306ProcurementRepo, requirePgOrAllowDevJson, safeSector } from '../db/relational/v306Repositories';

const router = Router();
router.use(requirePgOrAllowDevJson('procurement'));

export const PROCUREMENT_STAGE_ORDER = [
  'Department Request',
  'Department Head Review',
  'Finance Review',
  'Authorized Approval',
  'Purchase Order',
  'Delivery',
  'Verification',
  'Payment',
] as const;

// GET /api/procurement/overview — Suppliers, purchase requests, POs, goods receipts, and finance-linked expenditure summary
router.get('/overview', requireAuth, requirePermission('Procurement', 'View'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    const rows = await v306ProcurementRepo.listBySchool(pgExec, schoolId);
    const suppliers = rows.filter((r: any) => r.record_type === 'SUPPLIER').map((r: any) => ({ id: r.id, schoolId: r.school_id, ...r.payload }));
    const requests = rows.filter((r: any) => r.record_type === 'REQUEST').map((r: any) => ({ id: r.id, schoolId: r.school_id, ...r.payload }));
    const purchaseOrders = rows.filter((r: any) => r.record_type === 'PURCHASE_ORDER').map((r: any) => ({ id: r.id, schoolId: r.school_id, ...r.payload }));
    const goodsReceipts = rows.filter((r: any) => r.record_type === 'GOODS_RECEIPT').map((r: any) => ({ id: r.id, schoolId: r.school_id, ...r.payload }));
    return res.json({
      storage: 'POSTGRES_RELATIONAL',
      suppliers,
      requests,
      purchaseOrders,
      goodsReceipts,
      budgets: [],
      analytics: { totalSuppliers: suppliers.length, totalRequests: requests.length, pendingApprovals: 0, totalCommittedUGX: 0, totalPaidUGX: 0, byDepartment: {}, byCategory: {} },
    });
  }

  const suppliers = (db.v15Suppliers || []).filter(
    (s: any) => belongsToTenant(s.schoolId, schoolId) && belongsToCampus(s.campusId, userCampusId)
  );
  const requests = (db.v15ProcurementRequests || []).filter(
    (r: any) => belongsToTenant(r.schoolId, schoolId) && belongsToCampus(r.campusId, userCampusId)
  );
  const purchaseOrders = (db.v15PurchaseOrders || []).filter(
    (po: any) => belongsToTenant(po.schoolId, schoolId) && belongsToCampus(po.campusId, userCampusId)
  );
  const goodsReceipts = (db.v15GoodsReceipts || []).filter(
    (gr: any) => belongsToTenant(gr.schoolId, schoolId) && belongsToCampus(gr.campusId, userCampusId)
  );
  const budgets = (db.budgets || []).filter((b: any) => belongsToTenant(b.schoolId, schoolId));

  const byDepartment: Record<string, number> = {};
  const byCategory: Record<string, number> = {};
  let totalCommittedUGX = 0;
  let totalPaidUGX = 0;

  for (const r of requests) {
    if (r.stage === 'Rejected') continue;
    const amt = Number(r.estimatedTotalUGX || 0);
    if (['Purchase Order', 'Delivery', 'Verification', 'Payment'].includes(r.stage)) {
      totalCommittedUGX += amt;
    }
    if (r.stage === 'Payment') {
      totalPaidUGX += amt;
    }
    const dept = r.department || 'General';
    byDepartment[dept] = (byDepartment[dept] || 0) + amt;
    for (const item of r.items || []) {
      const cat = item.category || 'Supplies';
      byCategory[cat] = (byCategory[cat] || 0) + Number(item.quantity || 1) * Number(item.unitPriceUGX || 0);
    }
  }

  res.json({
    suppliers,
    requests,
    purchaseOrders,
    goodsReceipts,
    budgets,
    analytics: {
      totalSuppliers: suppliers.length,
      totalRequests: requests.length,
      pendingApprovals: requests.filter((r: any) =>
        ['Department Request', 'Department Head Review', 'Finance Review', 'Authorized Approval'].includes(r.stage)
      ).length,
      totalCommittedUGX,
      totalPaidUGX,
      byDepartment,
      byCategory,
    },
  });
});

// POST /api/procurement/suppliers — Add supplier
router.post('/suppliers', requireAuth, requirePermission('Procurement', 'Create'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { name, category, contactPerson, phone, email, taxId, contractRef, performanceRating, campusId } = req.body || {};

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Supplier name is required.' });
  }

  const now = new Date().toISOString();
  const supplier = {
    id: `sup-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || (campusId ? String(campusId) : undefined),
    name: String(name).trim(),
    category: category || 'General Supplies',
    contactPerson: contactPerson || 'Account Representative',
    phone: phone || '',
    email: email || '',
    taxId: taxId || '',
    contractRef: contractRef || '',
    performanceRating: Math.min(5, Math.max(1, Number(performanceRating || 4.5))),
    status: 'Active',
    createdAt: now,
  };

  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    await v306ProcurementRepo.upsert(pgExec, {
      id: supplier.id,
      schoolId,
      sector: safeSector(db.schoolProfile?.educationSector),
      recordType: 'SUPPLIER',
      refCode: supplier.contractRef || supplier.id,
      status: supplier.status,
      payload: supplier,
      createdBy: req.user?.id,
    });
    return res.status(201).json({ success: true, storage: 'POSTGRES_RELATIONAL', supplier });
  }

  db.v15Suppliers = db.v15Suppliers || [];
  db.v15Suppliers.unshift(supplier);
  writeServerDB(db);
  res.status(201).json({ success: true, supplier });
});

// PUT /api/procurement/suppliers/:id — Update supplier contract / performance / status
router.put('/suppliers/:id', requireAuth, requirePermission('Procurement', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const supplier = (db.v15Suppliers || []).find((s: any) => s.id === req.params.id);
  if (!supplier) return res.status(404).json({ error: 'Supplier not found.' });
  if (!belongsToTenant(supplier.schoolId, schoolId) || !belongsToCampus(supplier.campusId, userCampusId)) {
    return res.status(403).json({ error: 'Access denied to supplier record.' });
  }

  const { status, performanceRating, contractRef, contactPerson, phone } = req.body || {};
  if (status) supplier.status = status;
  if (performanceRating !== undefined) supplier.performanceRating = Math.min(5, Math.max(1, Number(performanceRating)));
  if (contractRef !== undefined) supplier.contractRef = contractRef;
  if (contactPerson !== undefined) supplier.contactPerson = contactPerson;
  if (phone !== undefined) supplier.phone = phone;
  supplier.updatedAt = new Date().toISOString();

  writeServerDB(db);
  res.json({ success: true, supplier });
});

// POST /api/procurement/requests — Submit Department Purchase Request
router.post('/requests', requireAuth, requirePermission('Procurement', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { title, department, items, preferredSupplierId, budgetId, campusId } = req.body || {};

  if (!title || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Request title and at least one line item are required.' });
  }

  const normalizedItems = items.map((it: any) => ({
    name: String(it.name || 'Item').trim(),
    quantity: Math.max(1, Number(it.quantity || 1)),
    unitPriceUGX: Math.max(0, Number(it.unitPriceUGX || 0)),
    category: it.category || 'Supplies',
  }));
  const estimatedTotalUGX = normalizedItems.reduce((sum: number, i: any) => sum + i.quantity * i.unitPriceUGX, 0);
  const now = new Date().toISOString();

  const pr = {
    id: `pr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || (campusId ? String(campusId) : undefined),
    requestNumber: `PR-${new Date().getFullYear()}-${String((db.v15ProcurementRequests || []).length + 101).padStart(4, '0')}`,
    title: String(title).trim(),
    department: department || req.user?.department || 'Administration',
    requestedByUserId: req.user?.id || 'system',
    requestedByName: req.user?.fullName || req.user?.username || 'Staff',
    estimatedTotalUGX,
    stage: 'Department Request',
    items: normalizedItems,
    preferredSupplierId: preferredSupplierId || undefined,
    budgetId: budgetId || undefined,
    approvalHistory: [
      {
        stage: 'Department Request',
        actorId: req.user?.id || 'system',
        actorName: req.user?.fullName || req.user?.username || 'Requester',
        decision: 'Submitted',
        timestamp: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  db.v15ProcurementRequests = db.v15ProcurementRequests || [];
  db.v15ProcurementRequests.unshift(pr);
  writeServerDB(db);
  res.status(201).json({ success: true, request: pr });
});

// POST /api/procurement/requests/:id/advance — Multi-stage review & approval with non-self-approval enforcement
router.post('/requests/:id/advance', requireAuth, requirePermission('Procurement', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { decision, note, supplierId } = req.body || {}; // decision: 'approve' | 'reject'

  const pr = (db.v15ProcurementRequests || []).find((r: any) => r.id === req.params.id || r.requestNumber === req.params.id);
  if (!pr) return res.status(404).json({ error: 'Purchase request not found.' });
  if (!belongsToTenant(pr.schoolId, schoolId) || !belongsToCampus(pr.campusId, userCampusId)) {
    return res.status(403).json({ error: 'Access denied to procurement request.' });
  }
  if (pr.stage === 'Rejected' || pr.stage === 'Payment') {
    return res.status(400).json({ error: `Purchase request is already finalized at stage '${pr.stage}'.` });
  }

  // Enforce non-self-approval across review/approval steps
  if (decision !== 'reject') {
    if (!enforceSeparationOfDuties(req, pr.requestedByUserId, res, 'purchase request')) {
      return;
    }
  }

  const roles = getEffectiveRolesForRequest(req, db);
  const hasApprovePerm = roles.some((r) => hasServerPermission(db, r, 'Procurement', 'Approve'));
  const hasEditPerm = roles.some((r) => hasServerPermission(db, r, 'Procurement', 'Edit'));
  if (!hasApprovePerm && !hasEditPerm) {
    return res.status(403).json({ error: 'Insufficient permission to review or advance procurement workflow.' });
  }

  // Authorized Approval and Finance Review require explicit Approve permission
  if ((pr.stage === 'Finance Review' || pr.stage === 'Authorized Approval') && !hasApprovePerm) {
    return res.status(403).json({
      error: `Stage '${pr.stage}' requires Procurement/Finance approval authority.`,
    });
  }

  const now = new Date().toISOString();
  if (decision === 'reject') {
    pr.stage = 'Rejected';
    pr.updatedAt = now;
    pr.approvalHistory.push({
      stage: 'Rejected',
      actorId: req.user?.id || 'system',
      actorName: req.user?.fullName || req.user?.username || 'Reviewer',
      decision: 'Rejected',
      note: note || 'Rejected during procurement review.',
      timestamp: now,
    });
    writeServerDB(db);
    return res.json({ success: true, request: pr });
  }

  const currentIdx = PROCUREMENT_STAGE_ORDER.indexOf(pr.stage);
  const nextStage = PROCUREMENT_STAGE_ORDER[Math.min(currentIdx + 1, PROCUREMENT_STAGE_ORDER.length - 1)];
  pr.stage = nextStage;
  pr.updatedAt = now;
  if (supplierId) pr.preferredSupplierId = supplierId;

  pr.approvalHistory.push({
    stage: nextStage,
    actorId: req.user?.id || 'system',
    actorName: req.user?.fullName || req.user?.username || 'Approver',
    decision: 'Approved',
    note: note || `Advanced to ${nextStage}`,
    timestamp: now,
  });

  let createdPO: any = null;
  if (nextStage === 'Purchase Order') {
    const supplier = (db.v15Suppliers || []).find((s: any) => s.id === (supplierId || pr.preferredSupplierId));
    if (supplier && supplier.status === 'Blacklisted') {
      return res.status(400).json({ error: `Cannot issue Purchase Order to blacklisted supplier '${supplier.name}'.` });
    }
    createdPO = {
      id: `po-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      schoolId,
      campusId: pr.campusId,
      poNumber: `PO-${new Date().getFullYear()}-${String((db.v15PurchaseOrders || []).length + 101).padStart(4, '0')}`,
      requestId: pr.id,
      requestNumber: pr.requestNumber,
      supplierId: supplier?.id || pr.preferredSupplierId || 'unassigned',
      supplierName: supplier?.name || 'Approved Vendor',
      items: pr.items.map((i: any) => ({ ...i, receivedQuantity: 0, rejectedQuantity: 0 })),
      totalAmountUGX: pr.estimatedTotalUGX,
      status: 'Issued',
      issuedBy: req.user?.fullName || req.user?.username || 'Procurement Officer',
      issuedAt: now,
    };
    db.v15PurchaseOrders = db.v15PurchaseOrders || [];
    db.v15PurchaseOrders.unshift(createdPO);
  }

  db.auditLogs.unshift({
    id: `audit-${Date.now()}`,
    timestamp: now,
    userId: req.user?.id,
    username: req.user?.username,
    userRole: req.user?.role,
    action: 'V15_PROCUREMENT_STAGE_ADVANCED',
    details: `${pr.requestNumber} advanced to '${nextStage}'`,
  });

  writeServerDB(db);
  res.json({ success: true, request: pr, purchaseOrder: createdPO });
});

// POST /api/procurement/purchase-orders/:id/receive — Record partial, full, or rejected delivery verification
router.post('/purchase-orders/:id/receive', requireAuth, requirePermission('Procurement', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { receivedItems, discrepancyNotes, verified } = req.body || {};

  const po = (db.v15PurchaseOrders || []).find((p: any) => p.id === req.params.id || p.poNumber === req.params.id);
  if (!po) return res.status(404).json({ error: 'Purchase order not found.' });
  if (!belongsToTenant(po.schoolId, schoolId) || !belongsToCampus(po.campusId, userCampusId)) {
    return res.status(403).json({ error: 'Access denied to purchase order.' });
  }

  const pr = (db.v15ProcurementRequests || []).find((r: any) => r.id === po.requestId);
  const now = new Date().toISOString();
  let totalAccepted = 0;
  let totalOrdered = 0;
  let totalRejected = 0;

  for (let idx = 0; idx < (po.items || []).length; idx++) {
    const line = po.items[idx];
    const incoming = Array.isArray(receivedItems) ? receivedItems[idx] : null;
    const addAccept = Math.max(0, Number(incoming?.acceptedQuantity ?? line.quantity));
    const addReject = Math.max(0, Number(incoming?.rejectedQuantity ?? 0));
    if (line.receivedQuantity + addAccept > line.quantity) {
      return res.status(400).json({
        error: `Accepted quantity exceeds ordered quantity for '${line.name}'.`,
      });
    }
    line.receivedQuantity = (line.receivedQuantity || 0) + addAccept;
    line.rejectedQuantity = (line.rejectedQuantity || 0) + addReject;
    totalOrdered += Number(line.quantity || 0);
    totalAccepted += line.receivedQuantity;
    totalRejected += line.rejectedQuantity;
  }

  const fullyAccepted = totalAccepted >= totalOrdered;
  po.status = fullyAccepted ? (verified !== false ? 'Verified' : 'Delivered') : 'Partially Delivered';
  po.updatedAt = now;

  const receipt = {
    id: `grn-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: po.campusId,
    grnNumber: `GRN-${new Date().getFullYear()}-${String((db.v15GoodsReceipts || []).length + 101).padStart(4, '0')}`,
    purchaseOrderId: po.id,
    poNumber: po.poNumber,
    totalOrdered,
    totalAccepted,
    totalRejected,
    discrepancyNotes: discrepancyNotes || '',
    verifiedBy: req.user?.fullName || req.user?.username || 'Receiving Officer',
    receivedAt: now,
  };
  db.v15GoodsReceipts = db.v15GoodsReceipts || [];
  db.v15GoodsReceipts.unshift(receipt);

  if (pr) {
    pr.stage = verified !== false && totalAccepted > 0 ? 'Verification' : 'Delivery';
    pr.updatedAt = now;
    pr.approvalHistory.push({
      stage: pr.stage,
      actorId: req.user?.id || 'system',
      actorName: receipt.verifiedBy,
      decision: fullyAccepted ? 'Verified Delivery' : 'Partial / Discrepancy Logged',
      note: discrepancyNotes || `Accepted ${totalAccepted}/${totalOrdered}, Rejected ${totalRejected}`,
      timestamp: now,
    });
  }

  writeServerDB(db);
  res.json({ success: true, purchaseOrder: po, goodsReceipt: receipt, request: pr });
});

// POST /api/procurement/requests/:id/post-payment — Settle verified procurement into existing finance ledger (budgets + financialTransactions)
router.post('/requests/:id/post-payment', requireAuth, requirePermission('Procurement', 'Approve'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { paymentMethod, voucherNumber, amountUGX, budgetId } = req.body || {};

  const pr = (db.v15ProcurementRequests || []).find((r: any) => r.id === req.params.id || r.requestNumber === req.params.id);
  if (!pr) return res.status(404).json({ error: 'Purchase request not found.' });
  if (!belongsToTenant(pr.schoolId, schoolId) || !belongsToCampus(pr.campusId, userCampusId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  if (!enforceSeparationOfDuties(req, pr.requestedByUserId, res, 'procurement payment')) {
    return;
  }
  if (pr.stage !== 'Verification') {
    return res.status(400).json({
      error: `Payment blocked: Procurement '${pr.requestNumber}' must complete Delivery Verification first (current stage: '${pr.stage}').`,
      code: 'PROCUREMENT_NOT_VERIFIED',
    });
  }

  const paidAmount = Math.max(0, Number(amountUGX || pr.estimatedTotalUGX));
  const now = new Date().toISOString();
  const supplier = (db.v15Suppliers || []).find((s: any) => s.id === pr.preferredSupplierId);

  const tx = {
    id: `tx-proc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: pr.campusId,
    transactionType: 'Expense',
    category: 'Supplies',
    amountUGX: paidAmount,
    description: `Procurement settlement (${pr.requestNumber}): ${pr.title}`,
    voucherNumber: voucherNumber || `VCH-${pr.requestNumber}`,
    receiptOrRefNumber: pr.requestNumber,
    paymentMethod: paymentMethod || 'Bank Transfer',
    payerOrPayeeName: supplier?.name || 'Approved Supplier',
    approvalStatus: 'Approved',
    approvedBy: req.user?.fullName || req.user?.username || 'Bursar',
    recordedBy: req.user?.fullName || req.user?.username || 'Bursar',
    date: now.slice(0, 10),
    timestamp: now,
    sourceModule: 'Procurement',
    procurementRequestId: pr.id,
  };

  db.financialTransactions = db.financialTransactions || [];
  db.financialTransactions.unshift(tx);

  // Reflect actual spend in matching existing budget record if linked
  const targetBudgetId = budgetId || pr.budgetId;
  let updatedBudget: any = null;
  if (targetBudgetId) {
    updatedBudget = (db.budgets || []).find((b: any) => b.id === targetBudgetId && belongsToTenant(b.schoolId, schoolId));
    if (updatedBudget) {
      updatedBudget.actualSpentUGX = Number(updatedBudget.actualSpentUGX || 0) + paidAmount;
      updatedBudget.remainingAmountUGX = Number(updatedBudget.allocatedAmountUGX || 0) - updatedBudget.actualSpentUGX;
      updatedBudget.varianceUGX = updatedBudget.remainingAmountUGX;
      updatedBudget.status = updatedBudget.remainingAmountUGX < 0 ? 'Exceeded' : 'On Track';
      updatedBudget.updatedAt = now;
    }
  }

  pr.stage = 'Payment';
  pr.financeTransactionId = tx.id;
  pr.updatedAt = now;
  pr.approvalHistory.push({
    stage: 'Payment',
    actorId: req.user?.id || 'system',
    actorName: tx.approvedBy,
    decision: 'Paid & Reconciled to Finance Ledger',
    note: `Voucher ${tx.voucherNumber} (${paidAmount} UGX)`,
    timestamp: now,
  });

  db.auditLogs.unshift({
    id: `audit-${Date.now()}`,
    timestamp: now,
    userId: req.user?.id,
    username: req.user?.username,
    userRole: req.user?.role,
    action: 'V15_PROCUREMENT_PAYMENT_POSTED',
    details: `Posted ${paidAmount} UGX for ${pr.requestNumber} to finance ledger (${tx.id})`,
  });

  writeServerDB(db);
  res.json({ success: true, request: pr, transaction: tx, budget: updatedBudget });
});

export default router;
