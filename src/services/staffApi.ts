import { API_BASE, getAuthHeaders } from './api';
import { db } from '../db/indexedDB';
import type { StaffResponsibility } from '../types';

export async function fetchStaffDirectory(filters?: { department?: string; employmentStatus?: string; search?: string }) {
  const params = new URLSearchParams();
  if (filters?.department && filters.department !== 'ALL') params.set('department', filters.department);
  if (filters?.employmentStatus && filters.employmentStatus !== 'ALL') params.set('employmentStatus', filters.employmentStatus);
  if (filters?.search) params.set('search', filters.search);
  const res = await fetch(`${API_BASE}/staff?${params.toString()}`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load staff directory');
  return data.staff || [];
}

export async function createStaffProfile(payload: Record<string, any>) {
  const res = await fetch(`${API_BASE}/staff`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create staff profile');
  return data.staff;
}

export async function updateStaffProfile(id: string, updates: Record<string, any>) {
  const res = await fetch(`${API_BASE}/staff/${id}`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(updates),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to update staff profile');
  return data.staff;
}

export async function fetchStaffResponsibilities(staffId: string): Promise<StaffResponsibility[]> {
  const res = await fetch(`${API_BASE}/staff/${staffId}/responsibilities`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load staff responsibilities');
  if (Array.isArray(data.responsibilities)) {
    await db.staffResponsibilities.bulkPut(data.responsibilities).catch(() => {});
  }
  return data.responsibilities || [];
}

export async function assignStaffResponsibility(staffId: string, payload: Partial<StaffResponsibility>) {
  const res = await fetch(`${API_BASE}/staff/${staffId}/responsibilities`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to assign responsibility');
  if (data.responsibility) {
    await db.staffResponsibilities.put(data.responsibility).catch(() => {});
  }
  return data.responsibility as StaffResponsibility;
}

export async function updateStaffResponsibility(respId: string, payload: Partial<StaffResponsibility>) {
  const res = await fetch(`${API_BASE}/staff/responsibilities/${respId}`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to update responsibility');
  if (data.responsibility) {
    await db.staffResponsibilities.put(data.responsibility).catch(() => {});
  }
  return data.responsibility as StaffResponsibility;
}

export async function endStaffResponsibility(respId: string, endDate?: string) {
  const res = await fetch(`${API_BASE}/staff/responsibilities/${respId}/end`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ endDate }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to end responsibility');
  return data.responsibility as StaffResponsibility;
}

export async function fetchMyStaffDashboard() {
  const res = await fetch(`${API_BASE}/staff/me/dashboard`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load staff dashboard');
  return data;
}
