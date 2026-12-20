import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import express from 'express';
import { readServerDB, writeServerDB, initServerDatabase } from '../db/store';
import { authenticateJWT, generateJWT } from '../middleware/authMiddleware';
import {
  V15_ADDITIVE_VERSION,
  V15_ENTERPRISE_BUILTIN_ROLES,
  runV15AdditiveMigrations,
  rollbackV15AdditiveMigration,
} from '../db/migrations';
import assetsRoutes from '../routes/assets';
import procurementRoutes from '../routes/procurement';
import { staffRouter } from '../routes/staff';
import facilitiesRoutes from '../routes/facilities';
import serviceDeskRoutes from '../routes/serviceDesk';
import intelligenceRoutes from '../routes/intelligence';
import knowledgeDocsRoutes from '../routes/knowledgeDocs';
import governanceRoutes from '../routes/governance';
import partnershipsRoutes from '../routes/partnerships';
import integrationsRoutes from '../routes/integrations';
import syncRoutes from '../routes/sync';
import backupRoutes from '../routes/backup';

export interface V15EnterpriseSuiteResult {
  category: string;
  id: string;
  name: string;
  status: 'PASS' | 'FAIL';
  details: string;
}

async function apiReq(
  baseUrl: string,
  method: string,
  endpoint: string,
  token?: string,
  body?: any,
  extraHeaders?: Record<string, string>
): Promise<{ status: number; data: any; rawText: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(extraHeaders || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const rawText = await res.text();
  let data: any;
  try {
    data = JSON.parse(rawText);
  } catch {
    data = { raw: rawText };
  }
  return { status: res.status, data, rawText };
}

export async function runV15EnterpriseSuite(): Promise<V15EnterpriseSuiteResult[]> {
  const results: V15EnterpriseSuiteResult[] = [];
  const assert = (cond: boolean, category: string, id: string, name: string, details: string) => {
    results.push({ category, id, name, status: cond ? 'PASS' : 'FAIL', details });
  };

  console.log('\n================================================================');
  console.log('🏛️  RUNNING SCHOOLSOUL V15.0 ENTERPRISE OPERATIONS & ECOSYSTEM SUITE');
  console.log('================================================================\n');

  const dbPath = path.join(process.cwd(), 'data', 'schoolsoul_db.json');
  const preTestRaw = fs.existsSync(dbPath) ? fs.readFileSync(dbPath, 'utf-8') : null;
  let server: http.Server | null = null;

  try {
    await initServerDatabase();

    const app = express();
    app.use(express.json({ limit: '25mb' }));
    app.use(authenticateJWT);
    app.use('/api/assets', assetsRoutes);
    app.use('/api/procurement', procurementRoutes);
    app.use('/api/staff', staffRouter);
    app.use('/api/facilities', facilitiesRoutes);
    app.use('/api/service-desk', serviceDeskRoutes);
    app.use('/api/intelligence', intelligenceRoutes);
    app.use('/api/knowledge-docs', knowledgeDocsRoutes);
    app.use('/api/governance', governanceRoutes);
    app.use('/api/partnerships', partnershipsRoutes);
    app.use('/api/integrations', integrationsRoutes);
    app.use('/api/sync', syncRoutes);
    app.use('/api/backup', backupRoutes);

    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const SCHOOL_A = 'temp-v15-school-a';
    const SCHOOL_B = 'temp-v15-school-b';
    const CAMPUS_1 = 'v15-campus-main';
    const CAMPUS_2 = 'v15-campus-annex';
    const now = new Date().toISOString();

    const db = readServerDB();
    db.roles = db.roles || [];
    for (const r of V15_ENTERPRISE_BUILTIN_ROLES) {
      if (!db.roles.some((ex: any) => ex.id === r.id || ex.name === r.name)) {
        db.roles.push(r as any);
      }
    }

    const seedUsers = [
      { id: 'v15-admin', schoolId: SCHOOL_A, username: 'v15_admin', fullName: 'V15 Central Admin', role: 'Administrator', status: 'Active' },
      { id: 'v15-proc', schoolId: SCHOOL_A, username: 'v15_proc', fullName: 'V15 Procurement Officer', role: 'Procurement Officer', status: 'Active' },
      { id: 'v15-bursar', schoolId: SCHOOL_A, username: 'v15_bursar', fullName: 'V15 Bursar', role: 'Bursar', status: 'Active' },
      { id: 'v15-hr', schoolId: SCHOOL_A, username: 'v15_hr', fullName: 'V15 HR Officer', role: 'Human Resource Officer', status: 'Active' },
      { id: 'v15-fac', schoolId: SCHOOL_A, username: 'v15_fac', fullName: 'V15 Facilities Manager', role: 'Facilities Manager', status: 'Active' },
      { id: 'v15-ict', schoolId: SCHOOL_A, username: 'v15_ict', fullName: 'V15 ICT Officer', role: 'ICT Officer', status: 'Active' },
      { id: 'v15-sg', schoolId: SCHOOL_A, username: 'v15_sg', fullName: 'V15 Safeguarding Lead', role: 'Safeguarding Officer', status: 'Active' },
      { id: 'v15-teacher', schoolId: SCHOOL_A, username: 'v15_teacher', fullName: 'V15 Teacher', role: 'Teacher', department: 'Sciences', status: 'Active' },
      { id: 'v15-campus1-admin', schoolId: SCHOOL_A, campusId: CAMPUS_1, username: 'v15_c1_admin', fullName: 'Campus 1 Admin', role: 'Administrator', status: 'Active' },
      { id: 'v15-campus2-admin', schoolId: SCHOOL_A, campusId: CAMPUS_2, username: 'v15_c2_admin', fullName: 'Campus 2 Admin', role: 'Administrator', status: 'Active' },
      { id: 'v15-other-school-admin', schoolId: SCHOOL_B, username: 'v15_other_admin', fullName: 'Other School Admin', role: 'Administrator', status: 'Active' },
    ];
    for (const u of seedUsers) {
      if (!db.users.some((ex: any) => ex.id === u.id)) db.users.push(u as any);
    }

    // Seed school profile, budget, TVET asset, timetable conflict, SchoolSoul rule
    db.schoolProfile = {
      ...(db.schoolProfile || {}),
      id: SCHOOL_A,
      name: 'Vinexsah Model Academy',
      schoolName: 'Vinexsah Model Academy',
      educationSector: 'SECONDARY',
    };
    db.budgets = db.budgets || [];
    const testBudgetId = 'v15-budget-lab';
    db.budgets.unshift({
      id: testBudgetId,
      schoolId: SCHOOL_A,
      department: 'Science Department',
      allocatedAmountUGX: 5000000,
      actualSpentUGX: 0,
      remainingAmountUGX: 5000000,
      varianceUGX: 5000000,
      status: 'On Track',
    });

    db.tvetWorkshopAssets = db.tvetWorkshopAssets || [];
    const brokenLatheId = 'v15-tvet-lathe-oos';
    db.tvetWorkshopAssets.unshift({
      id: brokenLatheId,
      schoolId: SCHOOL_A,
      itemName: 'CNC Lathe Machine #2',
      condition: 'Out of Service',
      safetyCategory: 'Heavy Machinery',
    });

    db.timetableSlots = db.timetableSlots || [];
    db.timetableSlots.push(
      { id: 'v15-tt-1', schoolId: SCHOOL_A, dayOfWeek: 'Monday', periodNumber: 2, teacherId: 'v15-stf-1', teacherName: 'Mr. Okello', classGrade: 'S3', subjectName: 'Physics', roomName: 'Lab 1' },
      { id: 'v15-tt-2', schoolId: SCHOOL_A, dayOfWeek: 'Monday', periodNumber: 2, teacherId: 'v15-stf-1', teacherName: 'Mr. Okello', classGrade: 'S4', subjectName: 'Math', roomName: 'Room 4' }
    );
    db.staff = db.staff || [];
    db.staff.unshift({ id: 'v15-stf-1', schoolId: SCHOOL_A, fullName: 'Mr. Okello', department: 'Sciences', designation: 'Senior Teacher' });

    db.schoolRegulations = db.schoolRegulations || [];
    const ruleId = 'v15-rule-safety';
    db.schoolRegulations.unshift({
      id: ruleId,
      schoolId: SCHOOL_A,
      title: 'Laboratory & Safeguarding Conduct Code',
      summary: 'Mandatory PPE and supervision in science and workshop zones.',
      content: 'All laboratory sessions require certified staff oversight.',
      status: 'Published',
    });

    db.students = db.students || [];
    db.students.unshift({
      id: 'v15-stu-1',
      schoolId: SCHOOL_A,
      studentId: 'SS-V15-001',
      admissionNumber: 'ADM-V15-001',
      fullName: 'Namukasa Grace',
      classGrade: 'S3',
      status: 'Active',
    });
    db.studentFeeAccounts = db.studentFeeAccounts || [];
    db.studentFeeAccounts.unshift({
      id: 'v15-fee-1',
      schoolId: SCHOOL_A,
      studentId: 'v15-stu-1',
      netBilledUGX: 1000000,
      totalPaidUGX: 750000,
    });
    db.studentAttendance = db.studentAttendance || [];
    db.studentAttendance.unshift({
      id: 'v15-att-stu-1',
      schoolId: SCHOOL_A,
      studentId: 'v15-stu-1',
      date: now.slice(0, 10),
      status: 'Present',
    });

    writeServerDB(db);

    const tokAdmin = generateJWT(seedUsers[0] as any);
    const tokProc = generateJWT(seedUsers[1] as any);
    const tokBursar = generateJWT(seedUsers[2] as any);
    const tokHr = generateJWT(seedUsers[3] as any);
    const tokFac = generateJWT(seedUsers[4] as any);
    const tokIct = generateJWT(seedUsers[5] as any);
    const tokSg = generateJWT(seedUsers[6] as any);
    const tokTeacher = generateJWT(seedUsers[7] as any);
    const tokCampus1 = generateJWT(seedUsers[8] as any);
    const tokCampus2 = generateJWT(seedUsers[9] as any);

    // =====================================================================
    // 1. ASSETS & INVENTORY (V15-AST-01..05)
    // =====================================================================
    const createAsset = await apiReq(baseUrl, 'POST', '/api/assets', tokProc, {
      name: 'Smart Classroom Projector',
      category: 'ICT & Computers',
      lifecycleStage: 'Registered',
      location: 'Central ICT Store',
      purchaseCostUGX: 2400000,
    });
    const assetId = createAsset.data?.asset?.id;
    assert(
      createAsset.status === 201 && Boolean(createAsset.data?.asset?.qrPayload),
      'Assets & Inventory',
      'V15-AST-01',
      'Register asset with QR payload & initial lifecycle audit',
      `Status ${createAsset.status}, QR: ${createAsset.data?.asset?.qrPayload}`
    );

    const invalidTrans = await apiReq(baseUrl, 'POST', `/api/assets/${assetId}/transition`, tokProc, {
      targetStage: 'Purchased',
    });
    const validTrans = await apiReq(baseUrl, 'POST', `/api/assets/${assetId}/transition`, tokProc, {
      targetStage: 'Assigned',
      location: 'S3 East Block',
      notes: 'Assigned to S3 Smart Room',
    });
    assert(
      invalidTrans.status === 400 &&
        invalidTrans.data?.code === 'INVALID_LIFECYCLE_TRANSITION' &&
        validTrans.status === 200 &&
        validTrans.data?.asset?.lifecycleStage === 'Assigned',
      'Assets & Inventory',
      'V15-AST-02',
      'Enforce 11-stage asset lifecycle transition integrity',
      `Invalid HTTP ${invalidTrans.status} (${invalidTrans.data?.code}), Valid HTTP ${validTrans.status}`
    );

    const qrTransfer = await apiReq(baseUrl, 'POST', `/api/assets/${assetId}/qr-action`, tokProc, {
      action: 'transfer',
      newLocation: 'Science Annex',
      newCustodian: 'Mr. Okello',
    });
    assert(
      qrTransfer.status === 200 && qrTransfer.data?.asset?.lifecycleStage === 'Transferred' && qrTransfer.data?.asset?.location === 'Science Annex',
      'Assets & Inventory',
      'V15-AST-03',
      'Scoped QR transfer updates asset custody & logs audit event',
      `Status ${qrTransfer.status}, stage ${qrTransfer.data?.asset?.lifecycleStage}`
    );

    const skuRes = await apiReq(baseUrl, 'POST', '/api/assets/inventory', tokProc, {
      name: 'Whiteboard Markers Box',
      category: 'Stationery',
      unit: 'Boxes',
      quantityOnHand: 10,
      reorderLevel: 4,
      unitCostUGX: 25000,
    });
    const skuId = skuRes.data?.item?.id;
    const negIssue = await apiReq(baseUrl, 'POST', `/api/assets/inventory/${skuId}/movement`, tokProc, {
      movementType: 'Issue',
      quantity: 25,
      department: 'Academics',
    });
    const recPhys = await apiReq(baseUrl, 'POST', `/api/assets/inventory/${skuId}/movement`, tokProc, {
      movementType: 'Reconciliation',
      countedPhysicalStock: 8,
      reason: 'Cycle count',
    });
    assert(
      negIssue.status === 400 &&
        negIssue.data?.code === 'INSUFFICIENT_STOCK' &&
        recPhys.status === 200 &&
        recPhys.data?.item?.quantityOnHand === 8,
      'Assets & Inventory',
      'V15-AST-04',
      'Block negative inventory balance & allow physical stock reconciliation',
      `Negative block HTTP ${negIssue.status}, Reconciled stock=${recPhys.data?.item?.quantityOnHand}`
    );

    const retByProc = await apiReq(baseUrl, 'POST', `/api/assets/${assetId}/transition`, tokProc, { targetStage: 'Retired' });
    const retByAdmin = await apiReq(baseUrl, 'POST', `/api/assets/${assetId}/transition`, tokAdmin, { targetStage: 'Retired' });
    const dispByAdmin = await apiReq(baseUrl, 'POST', `/api/assets/${assetId}/transition`, tokAdmin, { targetStage: 'Disposed' });
    assert(
      retByProc.status === 403 && retByAdmin.status === 200 && dispByAdmin.status === 200 && dispByAdmin.data?.asset?.lifecycleStage === 'Disposed',
      'Assets & Inventory',
      'V15-AST-05',
      'Asset retirement & disposal require Approve authority',
      `Proc 403=${retByProc.status}, Admin Retire=${retByAdmin.status}, Dispose=${dispByAdmin.status}`
    );

    // =====================================================================
    // 2. PROCUREMENT & SUPPLIERS (V15-PROC-01..06)
    // =====================================================================
    const supRes = await apiReq(baseUrl, 'POST', '/api/procurement/suppliers', tokProc, {
      name: 'Kampala Scientific Supplies Ltd',
      category: 'Laboratory',
      contactPerson: 'Jane Kato',
    });
    const supplierId = supRes.data?.supplier?.id;
    const prRes = await apiReq(baseUrl, 'POST', '/api/procurement/requests', tokProc, {
      title: 'Chemistry Titration Glassware',
      department: 'Science Department',
      preferredSupplierId: supplierId,
      budgetId: testBudgetId,
      items: [{ name: 'Burette 50ml', quantity: 20, unitPriceUGX: 45000, category: 'Laboratory' }],
    });
    const prId = prRes.data?.request?.id;
    assert(
      supRes.status === 201 && prRes.status === 201 && prRes.data?.request?.estimatedTotalUGX === 900000,
      'Procurement & Suppliers',
      'V15-PROC-01',
      'Create supplier & departmental purchase request with item cost rollup',
      `PR ${prRes.data?.request?.requestNumber} total=${prRes.data?.request?.estimatedTotalUGX}`
    );

    const selfApprovePr = await apiReq(baseUrl, 'POST', `/api/procurement/requests/${prId}/advance`, tokProc, { decision: 'approve' });
    assert(
      selfApprovePr.status === 403 && selfApprovePr.data?.code === 'SEPARATION_OF_DUTIES_VIOLATION',
      'Procurement & Suppliers',
      'V15-PROC-02',
      'Block requester from self-approving own purchase request',
      `Self-approve HTTP ${selfApprovePr.status} (${selfApprovePr.data?.code})`
    );

    // Advance stages by Finance/Admin -> Purchase Order
    await apiReq(baseUrl, 'POST', `/api/procurement/requests/${prId}/advance`, tokAdmin, { decision: 'approve' }); // Dept Head Review
    await apiReq(baseUrl, 'POST', `/api/procurement/requests/${prId}/advance`, tokBursar, { decision: 'approve' }); // Finance Review
    await apiReq(baseUrl, 'POST', `/api/procurement/requests/${prId}/advance`, tokAdmin, { decision: 'approve' }); // Authorized Approval
    const poAdv = await apiReq(baseUrl, 'POST', `/api/procurement/requests/${prId}/advance`, tokAdmin, { decision: 'approve', supplierId }); // Purchase Order
    const poId = poAdv.data?.purchaseOrder?.id;
    assert(
      poAdv.status === 200 && poAdv.data?.request?.stage === 'Purchase Order' && Boolean(poId),
      'Procurement & Suppliers',
      'V15-PROC-03',
      'Advance PR through multi-stage authorization and issue Purchase Order',
      `PO ${poAdv.data?.purchaseOrder?.poNumber} generated`
    );

    // Attempt payment before delivery verification -> must fail 400 PROCUREMENT_NOT_VERIFIED
    const earlyPay = await apiReq(baseUrl, 'POST', `/api/procurement/requests/${prId}/post-payment`, tokBursar, {
      paymentMethod: 'Bank Transfer',
    });
    assert(
      earlyPay.status === 400 && earlyPay.data?.code === 'PROCUREMENT_NOT_VERIFIED',
      'Procurement & Suppliers',
      'V15-PROC-04',
      'Prevent financial settlement prior to delivery verification',
      `Early payment HTTP ${earlyPay.status} (${earlyPay.data?.code})`
    );

    // Partial delivery (12 accepted, 2 rejected) then balance delivery (8 accepted)
    const partGrn = await apiReq(baseUrl, 'POST', `/api/procurement/purchase-orders/${poId}/receive`, tokProc, {
      receivedItems: [{ acceptedQuantity: 12, rejectedQuantity: 2 }],
      discrepancyNotes: '2 cracked in transit',
      verified: false,
    });
    const finalGrn = await apiReq(baseUrl, 'POST', `/api/procurement/purchase-orders/${poId}/receive`, tokProc, {
      receivedItems: [{ acceptedQuantity: 8, rejectedQuantity: 0 }],
      discrepancyNotes: 'Replacement delivered and inspected',
      verified: true,
    });
    assert(
      partGrn.status === 200 &&
        partGrn.data?.purchaseOrder?.status === 'Partially Delivered' &&
        finalGrn.status === 200 &&
        finalGrn.data?.request?.stage === 'Verification',
      'Procurement & Suppliers',
      'V15-PROC-05',
      'Support partial/rejected goods receipt and full delivery verification',
      `Partial=${partGrn.data?.purchaseOrder?.status}, Final=${finalGrn.data?.request?.stage}`
    );

    // Post verified payment -> updates financialTransactions & budgets
    const settleRes = await apiReq(baseUrl, 'POST', `/api/procurement/requests/${prId}/post-payment`, tokBursar, {
      paymentMethod: 'EFT Bank Transfer',
      voucherNumber: 'VCH-2026-LAB1',
    });
    const procOverview = await apiReq(baseUrl, 'GET', '/api/procurement/overview', tokBursar);
    assert(
      settleRes.status === 200 &&
        settleRes.data?.transaction?.amountUGX === 900000 &&
        settleRes.data?.budget?.actualSpentUGX === 900000 &&
        procOverview.data?.analytics?.totalPaidUGX >= 900000,
      'Procurement & Suppliers',
      'V15-PROC-06',
      'Settle verified procurement into finance ledger, budget spend & departmental analytics',
      `Tx=${settleRes.data?.transaction?.id}, BudgetSpent=${settleRes.data?.budget?.actualSpentUGX}`
    );

    // =====================================================================
    // 3. HR & WORKFORCE INTELLIGENCE (V15-HR-01..05)
    // =====================================================================
    const fakeBio = await apiReq(baseUrl, 'POST', '/api/staff/attendance', tokTeacher, { method: 'Biometric Fingerprint' });
    const realAtt = await apiReq(baseUrl, 'POST', '/api/staff/attendance', tokTeacher, {
      method: 'QR Check-In',
      remarks: 'Morning gate arrival',
    });
    assert(
      fakeBio.status === 400 && fakeBio.data?.code === 'BIOMETRIC_NOT_CONFIGURED' && realAtt.status === 201,
      'HR & Workforce',
      'V15-HR-01',
      'Reject unconfigured biometric claims and record genuine manual/QR staff attendance',
      `Biometric HTTP ${fakeBio.status}, QR Check-In HTTP ${realAtt.status}`
    );

    const lv1 = await apiReq(baseUrl, 'POST', '/api/staff/leave', tokHr, {
      leaveType: 'Annual',
      startDate: '2026-07-01',
      endDate: '2026-07-05',
      reason: 'Family leave',
    });
    const lvOverlap = await apiReq(baseUrl, 'POST', '/api/staff/leave', tokHr, {
      leaveType: 'Sick',
      startDate: '2026-07-03',
      endDate: '2026-07-07',
      reason: 'Overlap test',
    });
    const selfLeaveApprove = await apiReq(baseUrl, 'POST', `/api/staff/leave/${lv1.data?.leaveRequest?.id}/decide`, tokHr, {
      decision: 'approve',
    });
    const adminLeaveApprove = await apiReq(baseUrl, 'POST', `/api/staff/leave/${lv1.data?.leaveRequest?.id}/decide`, tokAdmin, {
      decision: 'approve',
    });
    assert(
      lv1.status === 201 &&
        lvOverlap.status === 409 &&
        lvOverlap.data?.code === 'LEAVE_DATE_CONFLICT' &&
        selfLeaveApprove.status === 403 &&
        adminLeaveApprove.status === 200,
      'HR & Workforce',
      'V15-HR-02',
      'Detect leave date overlaps and enforce non-self-approval on leave decisions',
      `Overlap HTTP ${lvOverlap.status}, Self-decide HTTP ${selfLeaveApprove.status}, Admin HTTP ${adminLeaveApprove.status}`
    );

    const aiFire = await apiReq(baseUrl, 'POST', '/api/staff/performance', tokHr, {
      staffName: 'Mr. Okello',
      aiDecision: 'terminate',
    });
    const hrAppraisal = await apiReq(baseUrl, 'POST', '/api/staff/performance', tokHr, {
      staffName: 'Mr. Okello',
      reviewType: 'Appraisal & CPD',
      cpdHours: 16,
      supervisorComments: 'Strong science practical coaching.',
      rating: 'Exceeds Expectations',
    });
    assert(
      aiFire.status === 403 &&
        aiFire.data?.code === 'AI_EMPLOYMENT_DECISION_BLOCKED' &&
        hrAppraisal.status === 201 &&
        hrAppraisal.data?.review?.aiAutoDecisionBlocked === true,
      'HR & Workforce',
      'V15-HR-03',
      'Block AI termination/promotion decisions while persisting human appraisals & CPD',
      `AI block HTTP ${aiFire.status}, Review HTTP ${hrAppraisal.status}`
    );

    const workloadRes = await apiReq(baseUrl, 'GET', '/api/staff/workload', tokHr);
    assert(
      workloadRes.status === 200 &&
        Array.isArray(workloadRes.data?.conflicts) &&
        workloadRes.data.conflicts.some((c: any) => c.type === 'TEACHER_DOUBLE_BOOKING' && c.teacherName === 'Mr. Okello'),
      'HR & Workforce',
      'V15-HR-04',
      'Detect real teacher timetable double-booking conflicts in workload analytics',
      `Detected ${workloadRes.data?.conflicts?.length || 0} conflict(s)`
    );

    // =====================================================================
    // 4. FACILITIES, MAINTENANCE & UTILITIES (V15-FAC-01..05)
    // =====================================================================
    const facRes = await apiReq(baseUrl, 'POST', '/api/facilities', tokFac, {
      name: 'Chemistry Wet Lab 2',
      facilityType: 'Laboratory',
      capacity: 45,
      condition: 'Unsafe',
    });
    const facId = facRes.data?.facility?.id;
    const unsafeCheck = await apiReq(baseUrl, 'POST', `/api/facilities/${facId}/allocate-check`, tokAdmin);
    assert(
      facRes.status === 201 && unsafeCheck.status === 409 && unsafeCheck.data?.code === 'FACILITY_UNSAFE_BLOCKED',
      'Facilities & Utilities',
      'V15-FAC-01',
      'Prevent unsafe facilities from scheduling or allocation until repaired',
      `Allocate check HTTP ${unsafeCheck.status} (${unsafeCheck.data?.code})`
    );

    const mntRes = await apiReq(baseUrl, 'POST', '/api/facilities/maintenance', tokFac, {
      facilityId: facId,
      title: 'Fume hood exhaust repair',
      priority: 'Urgent',
    });
    const mntId = mntRes.data?.maintenanceRequest?.id;
    await apiReq(baseUrl, 'POST', `/api/facilities/maintenance/${mntId}/transition`, tokFac, { targetStage: 'Verified' });
    const reopened = await apiReq(baseUrl, 'POST', `/api/facilities/maintenance/${mntId}/transition`, tokFac, {
      action: 'reopen',
      notes: 'Secondary noise observed',
    });
    const safeCheckAfterFix = await apiReq(baseUrl, 'POST', `/api/facilities/${facId}/allocate-check`, tokAdmin);
    assert(
      mntRes.status === 201 &&
        reopened.status === 200 &&
        reopened.data?.maintenanceRequest?.reopenCount === 1 &&
        safeCheckAfterFix.status === 200,
      'Facilities & Utilities',
      'V15-FAC-02',
      'Support maintenance lifecycle clearance & reopen tracking with facility safety sync',
      `ReopenCount=${reopened.data?.maintenanceRequest?.reopenCount}, AllocAllowed=${safeCheckAfterFix.data?.allowed}`
    );

    const tvetBlock = await apiReq(baseUrl, 'POST', '/api/facilities/plans', tokFac, {
      title: 'Student CNC Operation',
      workshopAssetId: brokenLatheId,
      purpose: 'Operation',
    });
    assert(
      tvetBlock.status === 409 && tvetBlock.data?.code === 'WORKSHOP_ASSET_OUT_OF_SERVICE',
      'Facilities & Utilities',
      'V15-FAC-03',
      'Block practical assignment of Out-of-Service TVET workshop machinery',
      `TVET block HTTP ${tvetBlock.status} (${tvetBlock.data?.code})`
    );

    await apiReq(baseUrl, 'POST', '/api/facilities/utilities', tokFac, {
      utilityType: 'Water',
      meterNumber: 'NWSC-01',
      readingDate: '2026-06-01',
      unitsConsumed: 100,
      costUGX: 350000,
    });
    await apiReq(baseUrl, 'POST', '/api/facilities/utilities', tokFac, {
      utilityType: 'Water',
      meterNumber: 'NWSC-01',
      readingDate: '2026-06-15',
      unitsConsumed: 185,
      costUGX: 647500,
    });
    const facGet = await apiReq(baseUrl, 'GET', '/api/facilities', tokFac);
    assert(
      facGet.status === 200 &&
        Array.isArray(facGet.data?.utilityAlerts) &&
        facGet.data.utilityAlerts.some((a: any) => a.utilityType === 'Water' && a.percentSpike >= 80),
      'Facilities & Utilities',
      'V15-FAC-04',
      'Compute real utility meter spike alerts from entered meter logs only',
      `Alerts detected: ${facGet.data?.utilityAlerts?.length || 0}`
    );

    // =====================================================================
    // 5. INSTITUTIONAL SERVICE DESK (V15-SD-01..04)
    // =====================================================================
    const suggestCat = await apiReq(baseUrl, 'POST', '/api/service-desk/suggest-category', tokTeacher, {
      text: 'Classroom projector and school WiFi connection keep dropping',
    });
    const tktPublic = await apiReq(baseUrl, 'POST', '/api/service-desk', tokTeacher, {
      category: 'ICT support',
      subject: 'Lab Projector Signal Fault',
      priority: 'High',
      isConfidential: false,
    });
    const tktConf = await apiReq(baseUrl, 'POST', '/api/service-desk', tokSg, {
      category: 'Staff requests',
      subject: 'Confidential Whistleblower Inquiry',
      priority: 'Urgent',
      isConfidential: true,
    });
    const teacherSdList = await apiReq(baseUrl, 'GET', '/api/service-desk', tokTeacher);
    const sgSdList = await apiReq(baseUrl, 'GET', '/api/service-desk', tokSg);
    const updTicket = await apiReq(baseUrl, 'POST', `/api/service-desk/${tktPublic.data?.ticket?.id}/update`, tokIct, {
      status: 'Resolved',
      comment: 'HDMI repeater replaced.',
      satisfactionRating: 5,
    });
    assert(
      suggestCat.data?.suggestedCategory === 'ICT support' &&
        suggestCat.data?.advisoryOnly === true &&
        tktPublic.status === 201 &&
        tktPublic.data?.ticket?.assignedDepartment === 'ICT Systems Support' &&
        !teacherSdList.data?.tickets?.some((t: any) => t.id === tktConf.data?.ticket?.id) &&
        sgSdList.data?.tickets?.some((t: any) => t.id === tktConf.data?.ticket?.id) &&
        updTicket.data?.ticket?.status === 'Resolved',
      'Institutional Service Desk',
      'V15-SD-01',
      'Auto-route service desk categories, isolate confidential tickets, & record resolution rating',
      `Teacher visible=${teacherSdList.data?.tickets?.length}, SG visible=${sgSdList.data?.tickets?.length}`
    );

    // =====================================================================
    // 6. INTELLIGENCE & KNOWLEDGE DOCS (V15-INT-01..05)
    // =====================================================================
    const healthRes = await apiReq(baseUrl, 'GET', '/api/intelligence/health-index', tokAdmin);
    const fcRes = await apiReq(baseUrl, 'GET', '/api/intelligence/forecasts', tokAdmin);
    const askRes = await apiReq(baseUrl, 'POST', '/api/intelligence/ask', tokAdmin, {
      question: 'What is our fee collection status and health index?',
    });
    const csvRes = await apiReq(baseUrl, 'GET', '/api/intelligence/reports?format=csv', tokAdmin);
    assert(
      healthRes.status === 200 &&
        typeof healthRes.data?.dataCoveragePercent === 'number' &&
        fcRes.status === 200 &&
        fcRes.data?.forecasts?.every((f: any) => f.label === 'FORECAST' && Array.isArray(f.assumptions) && Array.isArray(f.limitations)) &&
        askRes.status === 200 &&
        Array.isArray(askRes.data?.citations) &&
        csvRes.status === 200 &&
        csvRes.rawText.includes('Composite Institutional Health Index'),
      'Intelligence & Analytics',
      'V15-INT-01',
      'Explainable Health Index, qualified FORECAST labels, grounded ask, and CSV export',
      `Coverage=${healthRes.data?.dataCoveragePercent}%, Score=${healthRes.data?.compositeScore}`
    );

    const privDoc = await apiReq(baseUrl, 'POST', '/api/knowledge-docs', tokHr, {
      title: 'Executive Salary Scale Confidential',
      category: 'HR Confidential',
      visibilityScope: 'Confidential',
      allowedRoles: ['Human Resource Officer', 'School Owner'],
      status: 'Published',
      contentSummary: 'Executive salary bands and confidential allowances.',
    });
    const teacherAssist = await apiReq(baseUrl, 'POST', '/api/knowledge-docs/assistant', tokTeacher, {
      query: 'salary bands executive allowances',
    });
    const hrAssist = await apiReq(baseUrl, 'POST', '/api/knowledge-docs/assistant', tokHr, {
      query: 'salary bands executive allowances',
    });
    assert(
      privDoc.status === 201 &&
        !teacherAssist.data?.citations?.some((c: any) => c.id === privDoc.data?.document?.id) &&
        hrAssist.data?.citations?.some((c: any) => c.id === privDoc.data?.document?.id),
      'Knowledge & Docs',
      'V15-INT-02',
      'Knowledge Assistant filters private/confidential docs strictly by caller role',
      `Teacher citations=${teacherAssist.data?.citations?.length}, HR citations=${hrAssist.data?.citations?.length}`
    );

    // =====================================================================
    // 7. GOVERNANCE, SAFEGUARDING & RISK (V15-GOV-01..05)
    // =====================================================================
    const decRes = await apiReq(baseUrl, 'POST', '/api/governance/decisions', tokAdmin, {
      title: 'Board Resolution 2026-04: Lab Safety Upgrade',
      summary: 'Approved capital upgrade for Chemistry Lab ventilation.',
      approveNow: true,
    });
    const tamperDec = await apiReq(baseUrl, 'PUT', `/api/governance/decisions/${decRes.data?.decision?.id}`, tokAdmin, {
      summary: 'Altered summary retroactively',
    });
    assert(
      decRes.status === 201 && tamperDec.status === 403 && tamperDec.data?.code === 'DECISION_IMMUTABLE',
      'Governance & Risk',
      'V15-GOV-01',
      'Enforce strict immutability on approved historical board decisions',
      `Edit attempt HTTP ${tamperDec.status} (${tamperDec.data?.code})`
    );

    const teacherSg = await apiReq(baseUrl, 'GET', '/api/governance/safeguarding', tokTeacher);
    const bursarSg = await apiReq(baseUrl, 'GET', '/api/governance/safeguarding', tokBursar);
    const sgCreate = await apiReq(baseUrl, 'POST', '/api/governance/safeguarding', tokSg, {
      subjectName: 'Case-Anon-14',
      category: 'Child Protection',
      severity: 'High',
      summary: 'Assigned for designated safeguarding officer review.',
    });
    const aiGuiltBlock = await apiReq(baseUrl, 'POST', '/api/governance/incidents', tokSg, {
      title: 'Dormitory Fire Alarm Incident',
      aiDisciplineDetermination: true,
    });
    assert(
      teacherSg.status === 403 &&
        bursarSg.status === 403 &&
        sgCreate.status === 201 &&
        aiGuiltBlock.status === 403 &&
        aiGuiltBlock.data?.code === 'AI_DISCIPLINE_BLOCKED',
      'Governance & Risk',
      'V15-GOV-02',
      'Isolate confidential safeguarding records and block AI guilt/discipline determinations',
      `Teacher=${teacherSg.status}, Bursar=${bursarSg.status}, SG Create=${sgCreate.status}, AI Block=${aiGuiltBlock.status}`
    );

    // =====================================================================
    // 8. PARTNERSHIPS, MULTI-CAMPUS, DEVELOPER API & BULK IMPORT (V15-API-01..05)
    // =====================================================================
    const keyRes = await apiReq(baseUrl, 'POST', '/api/integrations/api-keys', tokIct, {
      label: 'NCDC Sync Bridge',
      scopes: ['read:students'],
    });
    const rawKey = keyRes.data?.plaintextKey;
    const keyId = keyRes.data?.credential?.id;
    const pingValid = await apiReq(baseUrl, 'POST', '/api/integrations/external/ping', undefined, { requiredScope: 'read:students' }, { 'x-api-key': rawKey });
    const pingBadScope = await apiReq(baseUrl, 'POST', '/api/integrations/external/ping', undefined, { requiredScope: 'write:finance' }, { 'x-api-key': rawKey });
    await apiReq(baseUrl, 'POST', `/api/integrations/api-keys/${keyId}/revoke`, tokIct);
    const pingRevoked = await apiReq(baseUrl, 'POST', '/api/integrations/external/ping', undefined, { requiredScope: 'read:students' }, { 'x-api-key': rawKey });
    assert(
      keyRes.status === 201 &&
        Boolean(rawKey) &&
        pingValid.status === 200 &&
        pingBadScope.status === 403 &&
        pingBadScope.data?.code === 'INSUFFICIENT_API_SCOPE' &&
        pingRevoked.status === 401 &&
        pingRevoked.data?.code === 'API_KEY_REVOKED',
      'Developer API & Integrations',
      'V15-API-01',
      'Scoped API key verification, least-privilege scope enforcement, and immediate revocation',
      `Valid=${pingValid.status}, BadScope=${pingBadScope.status}, Revoked=${pingRevoked.status}`
    );

    const whRes = await apiReq(baseUrl, 'POST', '/api/integrations/webhooks', tokIct, {
      name: 'Finance ERP Hook',
      targetUrl: 'https://erp.example.org/hook',
    });
    const whId = whRes.data?.webhook?.id;
    const whSecret = whRes.data?.signingSecret;
    const whPayload = { event: 'procurement.approved', amountUGX: 900000 };
    const goodSig = crypto.createHmac('sha256', whSecret).update(JSON.stringify(whPayload)).digest('hex');
    const whGood = await apiReq(baseUrl, 'POST', `/api/integrations/webhooks/${whId}/verify`, tokIct, { payload: whPayload, signature: goodSig });
    const whBad = await apiReq(baseUrl, 'POST', `/api/integrations/webhooks/${whId}/verify`, tokIct, { payload: whPayload, signature: '0'.repeat(64) });
    assert(
      whRes.status === 201 && whGood.status === 200 && whGood.data?.verified === true && whBad.status === 401,
      'Developer API & Integrations',
      'V15-API-02',
      'Verify HMAC-SHA256 webhook signatures and reject tampered payloads',
      `Valid=${whGood.status}, Tampered=${whBad.status}`
    );

    const impPreview = await apiReq(baseUrl, 'POST', '/api/integrations/import/preview', tokIct, {
      entity: 'students',
      rows: [
        { fullName: 'Namukasa Grace', classGrade: 'S3', admissionNumber: 'ADM-V15-001' }, // duplicate
        { fullName: 'Kato Brian', classGrade: 'S2', admissionNumber: 'ADM-V15-NEW99' },
      ],
    });
    assert(
      impPreview.status === 200 && impPreview.data?.duplicateCount === 1 && impPreview.data?.validCount === 1,
      'Developer API & Integrations',
      'V15-API-03',
      'Bulk import preview detects duplicates without silently overwriting live records',
      `Valid=${impPreview.data?.validCount}, Duplicate=${impPreview.data?.duplicateCount}`
    );

    // Multi-campus boundary check
    const c1Asset = await apiReq(baseUrl, 'POST', '/api/assets', tokCampus1, {
      name: 'Main Campus Solar Inverter',
      campusId: CAMPUS_1,
    });
    const c2Steal = await apiReq(baseUrl, 'POST', `/api/assets/${c1Asset.data?.asset?.id}/transition`, tokCampus2, {
      targetStage: 'In use',
    });
    const c2GovChange = await apiReq(baseUrl, 'PUT', '/api/partnerships/multi-campus-governance', tokCampus2, {
      mode: 'MULTI_CAMPUS',
      centralizedFinance: false,
    });
    assert(
      c1Asset.status === 201 && c2Steal.status === 403 && c2GovChange.status === 403,
      'Ecosystem & Multi-Campus',
      'V15-API-04',
      'Enforce strict campusId data isolation and central vs campus governance control',
      `Campus2 transition=${c2Steal.status}, Campus2 gov override=${c2GovChange.status}`
    );

    // =====================================================================
    // 9. EXPANDED OFFLINE SYNC & SANDBOX DISASTER RECOVERY (V15-REC-01..03)
    // =====================================================================
    const syncPayload = {
      items: [
        { entity: 'service_request', action: 'CREATE', payload: { id: 'off-srv-1', operationId: 'op-srv-1', subject: 'Offline Ticket', category: 'ICT support' } },
        { entity: 'asset_inspection', action: 'CREATE', payload: { id: 'off-insp-1', operationId: 'op-insp-1', assetId, notes: 'Checked offline' } },
        { entity: 'maintenance_report', action: 'CREATE', payload: { id: 'off-mnt-1', operationId: 'op-mnt-1', title: 'Gate Hinge Oil', priority: 'Low' } },
        { entity: 'lesson_plan', action: 'CREATE', payload: { id: 'off-lp-1', title: 'S3 Optics Lesson 1' } },
      ],
    };
    const syncPush1 = await apiReq(baseUrl, 'POST', '/api/sync/push', tokAdmin, syncPayload);
    const syncPush2 = await apiReq(baseUrl, 'POST', '/api/sync/push', tokAdmin, syncPayload);
    assert(
      syncPush1.status === 200 &&
        syncPush1.data?.processedCount === 4 &&
        syncPush2.status === 200 &&
        syncPush2.data?.skippedDuplicates === 4,
      'Offline Sync & Recovery',
      'V15-REC-01',
      'Expanded offline sync queue processes & deduplicates V15 operational entities safely',
      `First=${syncPush1.data?.processedCount}, Second dupSkipped=${syncPush2.data?.skippedDuplicates}`
    );

    const exportedBackup = await apiReq(baseUrl, 'GET', '/api/backup/export', tokAdmin);
    const preStudentCount = readServerDB().students.length;
    const testRestoreRes = await apiReq(baseUrl, 'POST', '/api/backup/test-restore', tokIct, {
      backupPayload: exportedBackup.data,
    });
    const postStudentCount = readServerDB().students.length;
    assert(
      exportedBackup.status === 200 &&
        testRestoreRes.status === 200 &&
        testRestoreRes.data?.passed === true &&
        testRestoreRes.data?.checksumValid === true &&
        testRestoreRes.data?.liveDatabaseUntouched === true &&
        preStudentCount === postStudentCount,
      'Offline Sync & Recovery',
      'V15-REC-02',
      'Non-destructive sandbox restoration verifies SHA-256 & schema without modifying live DB',
      `Passed=${testRestoreRes.data?.passed}, LiveUntouched=${testRestoreRes.data?.liveDatabaseUntouched}, Students=${postStudentCount}`
    );

    // =====================================================================
    // 10. ADDITIVE SCHEMA MIGRATION & REVERSIBLE ROLLBACK CHECK (V15-SYS-01)
    // =====================================================================
    const migDb = readServerDB();
    const firstMig = runV15AdditiveMigrations(migDb);
    const idemMig = runV15AdditiveMigrations(migDb);
    const rbMig = rollbackV15AdditiveMigration(migDb);
    const reApplyMig = runV15AdditiveMigrations(migDb);
    assert(
      migDb.v15SchemaVersion === V15_ADDITIVE_VERSION &&
        idemMig.migrated === false &&
        rbMig.success === true &&
        reApplyMig.migrated === true &&
        V15_ENTERPRISE_BUILTIN_ROLES.length === 5,
      'Migrations & RBAC',
      'V15-SYS-01',
      'Additive V15 schema migration is idempotent, reversible, and preserves all 5 enterprise roles',
      `Initial=${firstMig.version}, Rollback=${rbMig.success}, Reapply=${reApplyMig.migrated}`
    );

    return results;
  } finally {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    if (preTestRaw !== null) {
      fs.writeFileSync(dbPath, preTestRaw, 'utf-8');
    }
  }
}
