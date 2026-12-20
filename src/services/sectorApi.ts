import { API_BASE, getAuthHeaders } from './api';
import type { AcademicRulesConfig, EducationSector, InstitutionSubType, AcademicPeriodSystem, GradingModelType } from '../types';
import type { SectorPresetDefinition, SectorTerminology } from './sectorConfig';

export interface SectorConfigResponse {
  success: boolean;
  schoolId: string;
  sector: EducationSector;
  subType: InstitutionSubType;
  supportedSectors: EducationSector[];
  terminology: SectorTerminology;
  rulesConfig: AcademicRulesConfig;
  presets: Record<EducationSector, SectorPresetDefinition>;
  allowRuleSelfApproval?: boolean;
  higherEdRolesEnabled: boolean;
  higherEdRoleTemplates: Array<{ id: string; name: string; description: string }>;
}

export async function fetchSectorConfig(): Promise<SectorConfigResponse> {
  const res = await fetch(`${API_BASE}/sector/config`, {
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch sector configuration');
  return data;
}

export async function updateSectorConfig(payload: {
  educationSector?: EducationSector;
  institutionSubType?: InstitutionSubType;
  supportedSectors?: EducationSector[];
  academicPeriodSystem?: AcademicPeriodSystem;
  gradingModel?: GradingModelType;
  creditUnitLabel?: 'CU' | 'ECTS' | 'Credits';
  enableALevelCombinations?: boolean;
  enableHigherEdRoles?: boolean;
  allowRuleSelfApproval?: boolean;
}) {
  const res = await fetch(`${API_BASE}/sector/config`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to update sector configuration');
  return data;
}

export async function fetchAcademicRules(): Promise<AcademicRulesConfig> {
  const res = await fetch(`${API_BASE}/rules-engine`, {
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load academic rules configuration');
  return data.rulesConfig as AcademicRulesConfig;
}

export async function updateAcademicRules(payload: Partial<AcademicRulesConfig>): Promise<AcademicRulesConfig> {
  const res = await fetch(`${API_BASE}/rules-engine`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to save academic rules configuration');
  return data.rulesConfig as AcademicRulesConfig;
}

export interface EligibilityEvaluationResult {
  success: boolean;
  studentId: string;
  studentName: string;
  attendancePercent: number;
  outstandingBalanceUGX: number;
  eligibleByRules: boolean;
  requiresHumanReview: boolean;
  decisionNote: string;
  flags: Array<{ rule: string; status: 'PASS' | 'REVIEW_REQUIRED'; detail: string }>;
}

export async function evaluateRuleEligibility(studentId: string): Promise<EligibilityEvaluationResult> {
  const res = await fetch(`${API_BASE}/rules-engine/evaluate-eligibility`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ studentId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to evaluate eligibility rules');
  return data;
}

export async function fetchSectorModules() {
  const res = await fetch(`${API_BASE}/sector/modules`, {
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load sector modules');
  return data;
}

export async function fetchSectorChangeRequests() {
  const res = await fetch(`${API_BASE}/sector/change-requests`, {
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load sector-change governance requests');
  return data as {
    success: boolean;
    schoolId: string;
    currentSector: EducationSector;
    sectorLocked: boolean;
    requests: any[];
    ambiguousFlags: any[];
    migrationLogs: any[];
  };
}

export async function submitSectorChangeRequest(payload: {
  requestedSector: EducationSector;
  requestedSubType?: InstitutionSubType;
  justification: string;
}) {
  const res = await fetch(`${API_BASE}/sector/change-requests`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to submit sector-change request');
  return data;
}

export async function assessSectorChangeRequest(id: string) {
  const res = await fetch(`${API_BASE}/sector/change-requests/${encodeURIComponent(id)}/assess`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to run compatibility assessment');
  return data;
}

export async function decideSectorChangeRequest(
  id: string,
  payload: { decision: 'APPROVE' | 'REJECT'; decisionNotes?: string; overrideBlockers?: boolean }
) {
  const res = await fetch(`${API_BASE}/sector/change-requests/${encodeURIComponent(id)}/decide`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to decide sector-change request');
  return data;
}

export async function resolveAmbiguousMigrationFlag(
  id: string,
  payload: { confirmedSector: EducationSector; confirmedSubType?: InstitutionSubType; resolutionNote?: string }
) {
  const res = await fetch(`${API_BASE}/sector/migration-flags/${encodeURIComponent(id)}/resolve`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to resolve migration flag');
  return data;
}

