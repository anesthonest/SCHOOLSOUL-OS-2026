import { getAuthHeaders } from './api';

export type RealDataProvenance =
  | 'REAL_INSTITUTIONAL_DATA'
  | 'IMPORTED_INSTITUTIONAL_DATA'
  | 'SYNTHETIC_DEMO_DATA'
  | 'TEST_DATA';

export type RealImportCategory =
  | 'students'
  | 'guardians'
  | 'staff'
  | 'classes'
  | 'subjects'
  | 'programmes'
  | 'fee-structures'
  | 'fee-balances'
  | 'academic-results'
  | 'attendance';

export interface RealImportValidationIssue {
  rowNumber: number;
  field: string;
  severity: 'error' | 'warning';
  reason: string;
}

export interface RealImportValidationResponse {
  success: boolean;
  schoolId: string;
  category: RealImportCategory;
  totalRows: number;
  validRowsCount: number;
  errorRowsCount: number;
  warningRowsCount: number;
  duplicateCount: number;
  canCommit: boolean;
  reconciliationPreview: {
    estimatedFinancialTotal?: number;
    currency?: string;
    recordsToCreate: number;
  };
  issues: RealImportValidationIssue[];
  normalizedPreview: Array<{
    rowNumber: number;
    valid: boolean;
    data: Record<string, any>;
    errors: string[];
  }>;
  error?: string;
}

export interface RealImportBatch {
  id: string;
  schoolId: string;
  category: RealImportCategory;
  fileName: string;
  provenance: RealDataProvenance;
  status: 'COMMITTED' | 'ROLLED_BACK';
  importedByName: string;
  importedAt: string;
  totalRows: number;
  createdCount: number;
  skippedCount: number;
  reconciliation: {
    financialTotalUGX?: number;
    openingPaidTotalUGX?: number;
    outstandingTotalUGX?: number;
  };
  rolledBackAt?: string;
}

export async function downloadRealImportTemplateCsv(category: RealImportCategory): Promise<void> {
  const res = await fetch(`/api/v43/import/templates/${category}/csv`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(`Failed to download ${category} CSV template (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `schoolsoul-${category}-template.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function validateRealImportCsv(payload: {
  category: RealImportCategory;
  csvText: string;
  fieldMapping?: Record<string, string>;
}): Promise<RealImportValidationResponse> {
  const res = await fetch('/api/v43/import/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Validation failed (HTTP ${res.status}).`);
  }
  return data;
}

export async function commitRealImportCsv(payload: {
  category: RealImportCategory;
  csvText: string;
  fileName: string;
  provenance: RealDataProvenance;
  skipInvalidRows?: boolean;
  fieldMapping?: Record<string, string>;
}): Promise<{ success: boolean; batch: RealImportBatch }> {
  const res = await fetch('/api/v43/import/commit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Commit failed (HTTP ${res.status}).`);
  }
  return data;
}

export async function fetchRealImportBatches(): Promise<RealImportBatch[]> {
  const res = await fetch('/api/v43/import/batches', {
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Failed to load import history (HTTP ${res.status}).`);
  }
  return Array.isArray(data?.batches) ? data.batches : [];
}

export async function rollbackRealImportBatch(batchId: string): Promise<{ batch: RealImportBatch; removedCount: number }> {
  const res = await fetch(`/api/v43/import/batches/${encodeURIComponent(batchId)}/rollback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Rollback failed (HTTP ${res.status}).`);
  }
  return data;
}
