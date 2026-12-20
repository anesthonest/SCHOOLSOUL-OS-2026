import { API_BASE, getAuthHeaders } from './api';
import { db } from '../db/indexedDB';
import type { SchoolRegulation } from '../types';

export async function fetchRegulations(filters?: { category?: string; status?: string; sectorScope?: string }) {
  try {
    const params = new URLSearchParams();
    if (filters?.category && filters.category !== 'ALL') params.set('category', filters.category);
    if (filters?.status && filters.status !== 'ALL') params.set('status', filters.status);
    if (filters?.sectorScope && filters.sectorScope !== 'ALL') params.set('sectorScope', filters.sectorScope);
    const res = await fetch(`${API_BASE}/regulations?${params.toString()}`, { headers: getAuthHeaders() });
    const data = await res.json();
    if (res.ok && Array.isArray(data.regulations)) {
      await db.schoolRegulations.bulkPut(data.regulations).catch(() => {});
      return data.regulations as SchoolRegulation[];
    }
  } catch {
    // Offline fallback
  }
  return db.schoolRegulations.toArray();
}

export async function createRegulation(payload: Partial<SchoolRegulation> & Record<string, any>) {
  const res = await fetch(`${API_BASE}/regulations`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create regulation');
  if (data.regulation) await db.schoolRegulations.put(data.regulation).catch(() => {});
  return data.regulation as SchoolRegulation;
}

export async function updateRegulation(id: string, payload: Partial<SchoolRegulation> & Record<string, any> & { changeNote?: string }) {
  const res = await fetch(`${API_BASE}/regulations/${id}`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to update regulation');
  if (data.regulation) await db.schoolRegulations.put(data.regulation).catch(() => {});
  return data.regulation as SchoolRegulation;
}

export async function submitRegulationForApproval(id: string) {
  const res = await fetch(`${API_BASE}/regulations/${id}/submit-approval`, { method: 'POST', headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to submit regulation for approval');
  return data.regulation as SchoolRegulation;
}

export async function approveRegulation(id: string, note?: string) {
  const res = await fetch(`${API_BASE}/regulations/${id}/approve`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ note }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to approve regulation');
  return data.regulation as SchoolRegulation;
}

export async function rejectRegulation(id: string, reason: string) {
  const res = await fetch(`${API_BASE}/regulations/${id}/reject`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ reason }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to return regulation for revision');
  return data.regulation as SchoolRegulation;
}

export async function publishRegulation(id: string) {
  const res = await fetch(`${API_BASE}/regulations/${id}/publish`, { method: 'POST', headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to publish regulation');
  return data.regulation as SchoolRegulation;
}

export async function archiveRegulation(id: string) {
  const res = await fetch(`${API_BASE}/regulations/${id}/archive`, { method: 'POST', headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to archive regulation');
  return data.regulation as SchoolRegulation;
}

export async function acknowledgeRegulation(id: string) {
  const res = await fetch(`${API_BASE}/regulations/${id}/acknowledge`, { method: 'POST', headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to acknowledge regulation');
  return data.acknowledgement;
}

export async function fetchRegulationHistory(id: string) {
  const res = await fetch(`${API_BASE}/regulations/${id}/history`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch history');
  return { history: data.history || [], acknowledgements: data.acknowledgements || [] };
}

export interface RegulationComplianceRow {
  regulationId: string;
  code: string;
  title: string;
  category: string;
  enforcementArea: string | null;
  totalTargetUsers: number;
  acknowledgedCount: number;
  pendingCount: number;
  pendingUsers: Array<{ id: string; fullName: string; role: string }>;
  complianceRatePercent: number;
  isExpired: boolean;
  expiryDate: string | null;
  reviewDate: string | null;
}

export async function fetchRegulationsComplianceReport(): Promise<{ report: RegulationComplianceRow[]; totalMandatoryRules: number }> {
  const res = await fetch(`${API_BASE}/regulations/compliance-report`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch compliance report');
  return { report: data.report || [], totalMandatoryRules: Number(data.totalMandatoryRules || 0) };
}
