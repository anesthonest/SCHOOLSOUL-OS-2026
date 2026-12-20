import { API_BASE, getAuthHeaders } from './api';
import { db } from '../db/indexedDB';
import type { ReportTemplate } from '../types';

export async function fetchReportMetadata() {
  const res = await fetch(`${API_BASE}/reports/metadata`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch report metadata');
  return {
    categories: (data.categories || []) as string[],
    fieldsByCategory: (data.fieldsByCategory || {}) as Record<string, Array<{ key: string; label: string }>>,
  };
}

export async function fetchReportTemplates(): Promise<ReportTemplate[]> {
  try {
    const res = await fetch(`${API_BASE}/reports/templates`, { headers: getAuthHeaders() });
    const data = await res.json();
    if (res.ok && Array.isArray(data.templates)) {
      await db.reportTemplates.bulkPut(data.templates).catch(() => {});
      return data.templates;
    }
  } catch {
    // Offline fallback
  }
  return db.reportTemplates.toArray();
}

export async function saveReportTemplate(payload: Partial<ReportTemplate>): Promise<ReportTemplate> {
  const res = await fetch(`${API_BASE}/reports/templates`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to save report template');
  if (data.template) await db.reportTemplates.put(data.template).catch(() => {});
  return data.template;
}

export async function updateReportTemplate(id: string, payload: Partial<ReportTemplate>): Promise<ReportTemplate> {
  const res = await fetch(`${API_BASE}/reports/templates/${id}`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to update report template');
  return data.template;
}

export async function duplicateReportTemplate(id: string): Promise<ReportTemplate> {
  const res = await fetch(`${API_BASE}/reports/templates/${id}/duplicate`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to duplicate report template');
  return data.template;
}

export async function deleteReportTemplate(id: string) {
  const res = await fetch(`${API_BASE}/reports/templates/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to delete template');
  await db.reportTemplates.delete(id).catch(() => {});
}

export async function generateCustomReport(payload: {
  templateId?: string;
  name?: string;
  category?: string;
  selectedFields?: string[];
  filters?: Record<string, any>;
  branding?: { includeSchoolLogo?: boolean; headerText?: string; footerText?: string };
}) {
  const res = await fetch(`${API_BASE}/reports/generate`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to generate report');
  return data.report;
}
