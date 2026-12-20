import { apiClient, API_BASE } from './api';

const OFFLINE_CACHE_PREFIX = 'schoolsoul_v18_cache_';

function saveOfflineCache(key: string, payload: any) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${OFFLINE_CACHE_PREFIX}${key}`, JSON.stringify({ savedAt: new Date().toISOString(), payload }));
    }
  } catch {}
}

export function readOfflineCache<T = any>(key: string): { savedAt: string; payload: T } | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(`${OFFLINE_CACHE_PREFIX}${key}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function parseJsonOrThrow(res: Response) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchPublicEcosystemDirectory(params?: { sector?: string; countryCode?: string; q?: string }) {
  const sp = new URLSearchParams();
  if (params?.sector) sp.set('sector', params.sector);
  if (params?.countryCode) sp.set('countryCode', params.countryCode);
  if (params?.q) sp.set('q', params.q);
  const res = await fetch(`${API_BASE}/network/public/directory?${sp.toString()}`);
  const data = await parseJsonOrThrow(res);
  saveOfflineCache('public_directory', data);
  return data;
}

export async function fetchNetworkDiscovery(params?: { sector?: string; countryCode?: string; q?: string }) {
  const sp = new URLSearchParams();
  if (params?.sector) sp.set('sector', params.sector);
  if (params?.countryCode) sp.set('countryCode', params.countryCode);
  if (params?.q) sp.set('q', params.q);
  const data = await parseJsonOrThrow(await apiClient.get(`/network/discovery?${sp.toString()}`));
  saveOfflineCache('network_discovery', data);
  return data;
}

export async function updateNetworkProfile(payload: any) {
  return parseJsonOrThrow(await apiClient.put('/network/profile', payload));
}

export async function registerPartnerProfile(payload: any) {
  return parseJsonOrThrow(await apiClient.post('/network/partners', payload));
}

export async function verifyPartnerProfile(partnerId: string, decision: 'VERIFIED' | 'SUSPENDED' | 'REVOKED', note?: string) {
  return parseJsonOrThrow(await apiClient.patch(`/network/partners/${partnerId}/verify`, { decision, note }));
}

export async function sendPartnershipInvitation(payload: any) {
  return parseJsonOrThrow(await apiClient.post('/network/invitations', payload));
}

export async function respondPartnershipInvitation(id: string, action: 'ACCEPT' | 'REJECT' | 'WITHDRAW' | 'END', reason?: string) {
  return parseJsonOrThrow(await apiClient.post(`/network/invitations/${id}/respond`, { action, reason }));
}

export async function logPartnershipActivity(id: string, title: string, date?: string) {
  return parseJsonOrThrow(await apiClient.post(`/network/invitations/${id}/activities`, { title, date }));
}

export async function createCollaborationSpace(payload: any) {
  return parseJsonOrThrow(await apiClient.post('/network/collaboration/spaces', payload));
}

export async function postCollaborationActivity(spaceId: string, title: string, content: string) {
  return parseJsonOrThrow(await apiClient.post(`/network/collaboration/spaces/${spaceId}/activities`, { title, content }));
}

export async function moderateCollaborationActivity(activityId: string, decision: 'APPROVED' | 'FLAGGED', reason?: string) {
  return parseJsonOrThrow(await apiClient.patch(`/network/collaboration/activities/${activityId}/moderate`, { decision, reason }));
}

export async function dispatchNetworkMessage(payload: { recipientTarget: string; channel: string; subject: string; body: string }) {
  return parseJsonOrThrow(await apiClient.post('/network/messages/dispatch', payload));
}

// LAYER 2: GROUPS & OVERSIGHT
export async function fetchEducationGroups() {
  const data = await parseJsonOrThrow(await apiClient.get('/groups'));
  saveOfflineCache('groups_list', data);
  return data;
}

export async function createEducationGroup(payload: any) {
  return parseJsonOrThrow(await apiClient.post('/groups', payload));
}

export async function inviteGroupMember(groupId: string, payload: any) {
  return parseJsonOrThrow(await apiClient.post(`/groups/${groupId}/members`, payload));
}

export async function updateGroupMemberPolicy(groupId: string, membershipId: string, payload: any) {
  return parseJsonOrThrow(await apiClient.patch(`/groups/${groupId}/members/${membershipId}/policy`, payload));
}

export async function fetchGroupHqDashboard(groupId: string) {
  const data = await parseJsonOrThrow(await apiClient.get(`/groups/${groupId}/hq-dashboard`));
  saveOfflineCache(`group_hq_${groupId}`, data);
  return data;
}

export async function delegateGroupRole(groupId: string, payload: any) {
  return parseJsonOrThrow(await apiClient.post(`/groups/${groupId}/roles`, payload));
}

export async function revokeGroupRole(groupId: string, roleId: string, reason?: string) {
  return parseJsonOrThrow(await apiClient.patch(`/groups/${groupId}/roles/${roleId}/revoke`, { reason }));
}

export async function fetchOversightConsole(accessReason: string, ticketRef?: string) {
  const sp = new URLSearchParams({ accessReason });
  if (ticketRef) sp.set('ticketRef', ticketRef);
  return parseJsonOrThrow(await apiClient.get(`/groups/oversight/console?${sp.toString()}`));
}

export async function submitOversightDispute(payload: any) {
  return parseJsonOrThrow(await apiClient.post('/groups/oversight/disputes', payload));
}

// LAYER 3: OPPORTUNITIES EXCHANGE & INTELLIGENCE
export async function fetchOpportunitiesExchange(params?: { category?: string; sectorOnly?: boolean }) {
  const sp = new URLSearchParams();
  if (params?.category) sp.set('category', params.category);
  if (params?.sectorOnly) sp.set('sectorOnly', 'true');
  const data = await parseJsonOrThrow(await apiClient.get(`/opportunities-v18?${sp.toString()}`));
  saveOfflineCache('opportunities_v18', data);
  return data;
}

export async function createOpportunityProgram(payload: any) {
  return parseJsonOrThrow(await apiClient.post('/opportunities-v18/programs', payload));
}

export async function applyToOpportunityProgram(programId: string, payload: any) {
  return parseJsonOrThrow(await apiClient.post(`/opportunities-v18/programs/${programId}/apply`, payload));
}

export async function reviewOpportunityApplication(appId: string, decision: string, note?: string) {
  return parseJsonOrThrow(await apiClient.patch(`/opportunities-v18/applications/${appId}/review`, { decision, note }));
}

export async function recordOpportunityDisbursement(payload: any) {
  return parseJsonOrThrow(await apiClient.post('/opportunities-v18/disbursements', payload));
}

export async function generateOpportunityIntelligence(focusSkill?: string) {
  return parseJsonOrThrow(await apiClient.post('/opportunities-v18/intelligence/recommendations', { focusSkill }));
}

// LAYER 4: STUDENT MOBILITY & RECORD PORTABILITY
export async function fetchMobilityTransfers() {
  const data = await parseJsonOrThrow(await apiClient.get('/mobility/transfers'));
  saveOfflineCache('mobility_transfers', data);
  return data;
}

export async function createTransferPackage(payload: any) {
  return parseJsonOrThrow(await apiClient.post('/mobility/transfers', payload));
}

export async function recordTransferConsent(transferId: string, payload: any) {
  return parseJsonOrThrow(await apiClient.post(`/mobility/transfers/${transferId}/consent`, payload));
}

export async function releaseAndSignTransfer(transferId: string) {
  return parseJsonOrThrow(await apiClient.post(`/mobility/transfers/${transferId}/release-and-sign`, {}));
}

export async function verifyTransferPackageSignature(transferId: string) {
  return parseJsonOrThrow(await apiClient.post(`/mobility/transfers/${transferId}/verify-package`, {}));
}

export async function executeTransferReceiveAction(transferId: string, action: 'CHECK_DUPLICATES_AND_PREVIEW' | 'ACCEPT_AND_ENROLL' | 'REJECT') {
  return parseJsonOrThrow(await apiClient.post(`/mobility/transfers/${transferId}/receive-action`, { action }));
}

// LAYER 5 & 6: AUTHORITY REPORTING, INTEROP & BENCHMARKING
export async function fetchAuthorityOverview() {
  const data = await parseJsonOrThrow(await apiClient.get('/authority/overview'));
  saveOfflineCache('authority_overview', data);
  return data;
}

export async function createAuthorityProfile(payload: any) {
  return parseJsonOrThrow(await apiClient.post('/authority/profiles', payload));
}

export async function prepareAuthoritySubmission(authorityProfileId: string, reportingPeriod: string) {
  return parseJsonOrThrow(await apiClient.post('/authority/submissions/prepare', { authorityProfileId, reportingPeriod }));
}

export async function approveAuthoritySubmission(id: string) {
  return parseJsonOrThrow(await apiClient.post(`/authority/submissions/${id}/approve-and-export`, {}));
}

export async function fetchInteropSchemas() {
  return parseJsonOrThrow(await apiClient.get('/interop/schemas'));
}

export async function createInteropSchema(payload: any) {
  return parseJsonOrThrow(await apiClient.post('/interop/schemas', payload));
}

export async function previewInteropImport(schemaId: string, rows: any[]) {
  return parseJsonOrThrow(await apiClient.post('/interop/import-preview', { schemaId, rows }));
}

export async function fetchEcosystemBenchmarking() {
  const data = await parseJsonOrThrow(await apiClient.get('/benchmarking/cohort'));
  saveOfflineCache('benchmark_cohort', data);
  return data;
}
