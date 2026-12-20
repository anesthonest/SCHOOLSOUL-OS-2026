import { apiClient, API_BASE, getAuthHeaders } from './api';

async function parseJson<T = any>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data?.code;
    err.data = data;
    throw err;
  }
  return data as T;
}

export const V15_ASSET_STAGES = [
  'Requested',
  'Approved',
  'Purchased',
  'Received',
  'Registered',
  'Assigned',
  'In use',
  'Under maintenance',
  'Transferred',
  'Retired',
  'Disposed',
] as const;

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

export const MAINTENANCE_STAGES = [
  'Reported',
  'Reviewed',
  'Assigned',
  'In Progress',
  'Awaiting Parts',
  'Completed',
  'Verified',
  'Closed',
] as const;

export const SERVICE_DESK_CATEGORIES = [
  'Student services',
  'Parent inquiries',
  'Admissions assistance',
  'Finance inquiries',
  'Academic support',
  'ICT support',
  'Maintenance',
  'Library services',
  'Transport',
  'Hostel services',
  'Staff requests',
  'General administration',
] as const;

export const DOC_STAGES = ['Draft', 'Review', 'Approved', 'Published', 'Archived', 'Disposed'] as const;

export const enterpriseV15Api = {
  // ==========================================
  // 1. ASSETS & INVENTORY
  // ==========================================
  getAssetsOverview: async () => parseJson(await apiClient.get('/assets')),

  createAsset: async (payload: {
    name: string;
    category?: string;
    lifecycleStage?: string;
    department?: string;
    location?: string;
    custodianName?: string;
    serialNumber?: string;
    purchaseCostUGX?: number;
    purchaseDate?: string;
    warrantyExpiry?: string;
    condition?: string;
    campusId?: string;
  }) => parseJson(await apiClient.post('/assets', payload)),

  transitionAsset: async (
    id: string,
    payload: {
      targetStage: string;
      location?: string;
      custodianName?: string;
      department?: string;
      condition?: string;
      notes?: string;
      eventType?: string;
    }
  ) => parseJson(await apiClient.post(`/assets/${encodeURIComponent(id)}/transition`, payload)),

  qrAssetAction: async (
    idOrPayload: string,
    payload: { action: 'lookup' | 'inspect' | 'transfer' | 'report_fault'; notes?: string; newLocation?: string; newCustodian?: string }
  ) => parseJson(await apiClient.post(`/assets/${encodeURIComponent(idOrPayload)}/qr-action`, payload)),

  getInventoryOverview: async () => parseJson(await apiClient.get('/assets/inventory')),

  createInventoryItem: async (payload: {
    name: string;
    category?: string;
    unit?: string;
    quantityOnHand: number;
    reorderLevel?: number;
    unitCostUGX?: number;
    storeLocation?: string;
    expiryDate?: string;
    campusId?: string;
  }) => parseJson(await apiClient.post('/assets/inventory', payload)),

  recordStockMovement: async (
    id: string,
    payload: {
      movementType: 'Receipt' | 'Issue' | 'Transfer' | 'Adjustment' | 'Wastage' | 'Reconciliation';
      quantity?: number;
      countedPhysicalStock?: number;
      department?: string;
      reason?: string;
    }
  ) => parseJson(await apiClient.post(`/assets/inventory/${encodeURIComponent(id)}/movement`, payload)),

  // ==========================================
  // 2. PROCUREMENT & SUPPLIERS
  // ==========================================
  getProcurementOverview: async () => parseJson(await apiClient.get('/procurement/overview')),

  createSupplier: async (payload: {
    name: string;
    category?: string;
    contactPerson?: string;
    phone?: string;
    email?: string;
    taxId?: string;
    contractRef?: string;
    performanceRating?: number;
  }) => parseJson(await apiClient.post('/procurement/suppliers', payload)),

  updateSupplier: async (id: string, payload: Record<string, any>) =>
    parseJson(await apiClient.put(`/procurement/suppliers/${encodeURIComponent(id)}`, payload)),

  createPurchaseRequest: async (payload: {
    title: string;
    department?: string;
    preferredSupplierId?: string;
    budgetId?: string;
    items: Array<{ name: string; quantity: number; unitPriceUGX: number; category?: string }>;
  }) => parseJson(await apiClient.post('/procurement/requests', payload)),

  advancePurchaseRequest: async (
    id: string,
    payload: { decision: 'approve' | 'reject'; note?: string; supplierId?: string }
  ) => parseJson(await apiClient.post(`/procurement/requests/${encodeURIComponent(id)}/advance`, payload)),

  receivePurchaseOrder: async (
    poId: string,
    payload: {
      receivedItems: Array<{ acceptedQuantity: number; rejectedQuantity?: number }>;
      discrepancyNotes?: string;
      verified?: boolean;
    }
  ) => parseJson(await apiClient.post(`/procurement/purchase-orders/${encodeURIComponent(poId)}/receive`, payload)),

  postProcurementPayment: async (
    requestId: string,
    payload: { paymentMethod?: string; voucherNumber?: string; amountUGX?: number; budgetId?: string }
  ) => parseJson(await apiClient.post(`/procurement/requests/${encodeURIComponent(requestId)}/post-payment`, payload)),

  // ==========================================
  // 3. HR & WORKFORCE INTELLIGENCE
  // ==========================================
  getStaffAttendanceLogs: async () => parseJson(await apiClient.get('/staff/attendance')),

  recordStaffCheckIn: async (payload: {
    staffId?: string;
    staffName?: string;
    date?: string;
    checkInTime?: string;
    checkOutTime?: string;
    method?: 'Manual Check-In' | 'QR Check-In' | string;
    status?: string;
    remarks?: string;
  }) => parseJson(await apiClient.post('/staff/attendance', payload)),

  correctStaffAttendance: async (id: string, payload: Record<string, any>) =>
    parseJson(await apiClient.put(`/staff/attendance/${encodeURIComponent(id)}/correct`, payload)),

  getStaffLeaveOverview: async () => parseJson(await apiClient.get('/staff/leave')),

  submitStaffLeave: async (payload: {
    staffId?: string;
    staffName?: string;
    leaveType: string;
    startDate: string;
    endDate: string;
    reliefStaffName?: string;
    reason: string;
  }) => parseJson(await apiClient.post('/staff/leave', payload)),

  decideStaffLeave: async (id: string, payload: { decision: 'approve' | 'reject'; reviewerComments?: string }) =>
    parseJson(await apiClient.post(`/staff/leave/${encodeURIComponent(id)}/decide`, payload)),

  getStaffPerformance: async () => parseJson(await apiClient.get('/staff/performance')),

  saveStaffReview: async (payload: {
    staffId?: string;
    staffName?: string;
    reviewType?: string;
    periodLabel?: string;
    objectives?: string[];
    selfReviewNotes?: string;
    supervisorComments?: string;
    rating?: string;
    cpdHours?: number;
  }) => parseJson(await apiClient.post('/staff/performance', payload)),

  getStaffWorkload: async () => parseJson(await apiClient.get('/staff/workload')),

  // ==========================================
  // 4. FACILITIES, MAINTENANCE & UTILITIES
  // ==========================================
  getFacilitiesOverview: async () => parseJson(await apiClient.get('/facilities')),

  createFacility: async (payload: {
    name: string;
    code?: string;
    facilityType?: string;
    blockOrFloor?: string;
    capacity?: number;
    condition?: string;
  }) => parseJson(await apiClient.post('/facilities', payload)),

  updateFacility: async (id: string, payload: Record<string, any>) =>
    parseJson(await apiClient.put(`/facilities/${encodeURIComponent(id)}`, payload)),

  checkFacilityAllocation: async (id: string) =>
    parseJson(await apiClient.post(`/facilities/${encodeURIComponent(id)}/allocate-check`, {})),

  reportMaintenance: async (payload: {
    facilityId?: string;
    assetId?: string;
    workshopAssetId?: string;
    title: string;
    description?: string;
    priority?: string;
  }) => parseJson(await apiClient.post('/facilities/maintenance', payload)),

  transitionMaintenance: async (
    id: string,
    payload: {
      targetStage?: string;
      assignedToName?: string;
      partsUsed?: string;
      repairCostUGX?: number;
      notes?: string;
      action?: 'reopen';
    }
  ) => parseJson(await apiClient.post(`/facilities/maintenance/${encodeURIComponent(id)}/transition`, payload)),

  createMaintenancePlan: async (payload: {
    title: string;
    facilityId?: string;
    workshopAssetId?: string;
    frequencyDays?: number;
    nextDueDate?: string;
    assignedTechnician?: string;
    purpose?: string;
  }) => parseJson(await apiClient.post('/facilities/plans', payload)),

  recordUtilityReading: async (payload: {
    utilityType: 'Electricity' | 'Water' | 'Fuel' | 'Gas' | 'Solar' | string;
    meterNumber?: string;
    readingDate?: string;
    unitsConsumed: number;
    unit?: string;
    costUGX?: number;
    notes?: string;
  }) => parseJson(await apiClient.post('/facilities/utilities', payload)),

  // ==========================================
  // 5. SERVICE DESK
  // ==========================================
  getServiceDeskOverview: async () => parseJson(await apiClient.get('/service-desk')),

  suggestTicketCategory: async (text: string) =>
    parseJson(await apiClient.post('/service-desk/suggest-category', { text })),

  createServiceTicket: async (payload: {
    category: string;
    subject: string;
    description?: string;
    priority?: string;
    isConfidential?: boolean;
  }) => parseJson(await apiClient.post('/service-desk', payload)),

  updateServiceTicket: async (
    id: string,
    payload: {
      status?: string;
      assignedDepartment?: string;
      assignedUserName?: string;
      comment?: string;
      satisfactionRating?: number;
    }
  ) => parseJson(await apiClient.post(`/service-desk/${encodeURIComponent(id)}/update`, payload)),

  saveRoutingRule: async (payload: {
    category: string;
    department: string;
    slaHours: number;
    defaultAssigneeName?: string;
  }) => parseJson(await apiClient.post('/service-desk/routing-rules', payload)),

  // ==========================================
  // 6. ADVANCED INSTITUTIONAL INTELLIGENCE
  // ==========================================
  getHealthIndex: async () => parseJson(await apiClient.get('/intelligence/health-index')),

  getForecasts: async () => parseJson(await apiClient.get('/intelligence/forecasts')),

  askExecutiveSupport: async (question: string) =>
    parseJson(await apiClient.post('/intelligence/ask', { question })),

  getManagementReportJson: async () => parseJson(await apiClient.get('/intelligence/reports?format=json')),

  downloadManagementReportCsv: async () => {
    const res = await fetch(`${API_BASE}/intelligence/reports?format=csv`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      throw new Error(`CSV download failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `schoolsoul_management_report_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  },

  // ==========================================
  // 7. KNOWLEDGE & DOCUMENT MANAGEMENT
  // ==========================================
  getKnowledgeDocs: async (query?: string) =>
    parseJson(await apiClient.get(`/knowledge-docs${query ? `?q=${encodeURIComponent(query)}` : ''}`)),

  createKnowledgeDoc: async (payload: {
    title: string;
    category?: string;
    department?: string;
    visibilityScope?: 'Institution' | 'Department' | 'Role' | 'Confidential';
    allowedRoles?: string[];
    contentSummary?: string;
    bodyText?: string;
    status?: string;
  }) => parseJson(await apiClient.post('/knowledge-docs', payload)),

  publishKnowledgeVersion: async (
    id: string,
    payload: { title?: string; contentSummary?: string; bodyText?: string; status?: string }
  ) => parseJson(await apiClient.post(`/knowledge-docs/${encodeURIComponent(id)}/version`, payload)),

  askKnowledgeAssistant: async (query: string) =>
    parseJson(await apiClient.post('/knowledge-docs/assistant', { query })),

  // ==========================================
  // 8. GOVERNANCE, RISK & SAFEGUARDING
  // ==========================================
  getGovernanceOverview: async () => parseJson(await apiClient.get('/governance/overview')),

  createCommittee: async (payload: { name: string; mandate?: string; chairName?: string; members?: string[] }) =>
    parseJson(await apiClient.post('/governance/committees', payload)),

  createMeeting: async (payload: {
    committeeId?: string;
    title: string;
    meetingDate?: string;
    agenda?: string;
    minutes?: string;
    attendees?: string[];
  }) => parseJson(await apiClient.post('/governance/meetings', payload)),

  createStrategicPlan: async (payload: {
    title: string;
    horizon?: string;
    objective?: string;
    targetMetric?: string;
    currentMetric?: string;
    linkedRuleIds?: string[];
    ownerName?: string;
  }) => parseJson(await apiClient.post('/governance/strategic-plans', payload)),

  createGovernanceDecision: async (payload: {
    meetingId?: string;
    title: string;
    summary: string;
    approveNow?: boolean;
  }) => parseJson(await apiClient.post('/governance/decisions', payload)),

  updateGovernanceDecision: async (id: string, payload: { title?: string; summary?: string; approveNow?: boolean }) =>
    parseJson(await apiClient.put(`/governance/decisions/${encodeURIComponent(id)}`, payload)),

  getSafeguardingConfidential: async () => parseJson(await apiClient.get('/governance/safeguarding')),

  createSafeguardingConfidential: async (payload: {
    subjectName: string;
    category?: string;
    severity?: string;
    summary: string;
  }) => parseJson(await apiClient.post('/governance/safeguarding', payload)),

  createRiskItem: async (payload: {
    title: string;
    category?: string;
    likelihood: number;
    impact: number;
    ownerName?: string;
    mitigationPlan?: string;
  }) => parseJson(await apiClient.post('/governance/risks', payload)),

  updateRiskItem: async (id: string, payload: Record<string, any>) =>
    parseJson(await apiClient.put(`/governance/risks/${encodeURIComponent(id)}`, payload)),

  createIncidentReport: async (payload: {
    title: string;
    category?: string;
    severity?: string;
    location?: string;
    description?: string;
  }) => parseJson(await apiClient.post('/governance/incidents', payload)),

  // ==========================================
  // 9. PARTNERSHIPS & MULTI-CAMPUS CONTROLS
  // ==========================================
  getPartnershipsOverview: async () => parseJson(await apiClient.get('/partnerships')),

  createPartnership: async (payload: {
    partnerName: string;
    partnerType?: string;
    contactName?: string;
    contactEmail?: string;
    agreementStatus?: string;
    startDate?: string;
    notes?: string;
  }) => parseJson(await apiClient.post('/partnerships', payload)),

  createPlacement: async (payload: {
    partnershipId?: string;
    employerName: string;
    programmeOrTrade: string;
    slotsAvailable?: number;
    coordinatorName?: string;
    stipendUGX?: number;
  }) => parseJson(await apiClient.post('/partnerships/placements', payload)),

  createSponsorCommitment: async (payload: {
    sponsorName: string;
    commitmentTitle: string;
    totalCommittedUGX?: number;
    disbursedUGX?: number;
    beneficiariesCount?: number;
    renewalDate?: string;
  }) => parseJson(await apiClient.post('/partnerships/sponsors', payload)),

  updateMultiCampusGovernance: async (payload: {
    mode: 'MULTI_CAMPUS' | 'SINGLE_INSTITUTION';
    centralizedFinance: boolean;
    centralizedPolicy: boolean;
    campusLocalAssetControl: boolean;
  }) => parseJson(await apiClient.put('/partnerships/multi-campus-governance', payload)),

  // ==========================================
  // 10. DEVELOPER API, BULK IMPORT/EXPORT & RECOVERY TESTING
  // ==========================================
  getIntegrationsOverview: async () => parseJson(await apiClient.get('/integrations')),

  createApiKey: async (payload: { label: string; scopes: string[]; expiresInDays?: number; rateLimitPerMin?: number }) =>
    parseJson(await apiClient.post('/integrations/api-keys', payload)),

  revokeApiKey: async (id: string) =>
    parseJson(await apiClient.post(`/integrations/api-keys/${encodeURIComponent(id)}/revoke`, {})),

  createWebhook: async (payload: { name: string; targetUrl: string; events?: string[] }) =>
    parseJson(await apiClient.post('/integrations/webhooks', payload)),

  verifyWebhookSignature: async (id: string, payload: { payload: any; signature: string }) =>
    parseJson(await apiClient.post(`/integrations/webhooks/${encodeURIComponent(id)}/verify`, payload)),

  previewBulkImport: async (payload: { entity: 'inventory' | 'assets' | 'students'; rows?: any[]; csvText?: string }) =>
    parseJson(await apiClient.post('/integrations/import/preview', payload)),

  commitBulkImport: async (payload: { entity: 'inventory' | 'assets' | 'students'; rows: any[] }) =>
    parseJson(await apiClient.post('/integrations/import/commit', payload)),

  exportStructuredCsv: async (entity: 'assets' | 'inventory' | 'procurement' | 'service_tickets' | 'students') => {
    const res = await fetch(`${API_BASE}/integrations/export/${encodeURIComponent(entity)}?format=csv`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `schoolsoul_export_${entity}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  },

  testBackupRestore: async (backupPayload: any) =>
    parseJson(await apiClient.post('/backup/test-restore', { backupPayload })),

  getRecoveryHistory: async () => parseJson(await apiClient.get('/backup/recovery-history')),

  exportLiveBackupPayload: async () => parseJson(await apiClient.get('/backup/export')),
};
