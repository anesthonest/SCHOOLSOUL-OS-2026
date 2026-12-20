import { API_BASE } from './api';
import type {
  AcademicPeriodSystem,
  EducationSector,
  GradingModelType,
  InstitutionSubType,
  V17OnboardingDraft,
  V17RegistrationRecord,
  V17InstitutionRecord,
} from '../types';

export interface OnboardingSectorCatalogItem {
  sector: EducationSector;
  label: string;
  shortLabel: string;
  title: string;
  actionLabel: string;
  tagline: string;
  description: string;
  subTypes: Array<{ id: InstitutionSubType; label: string; description: string }>;
  defaultSubType: InstitutionSubType;
  defaultPeriodSystem: AcademicPeriodSystem;
  defaultGradingModel: GradingModelType;
}

export async function fetchOnboardingSectors(): Promise<{
  success: boolean;
  sectors: OnboardingSectorCatalogItem[];
}> {
  const res = await fetch(`${API_BASE}/onboarding/sectors`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load sector catalog');
  return data;
}

export async function saveOnboardingDraft(payload: {
  draftId?: string;
  selectedSector: EducationSector;
  institutionSubType?: InstitutionSubType;
  institutionName?: string;
  country?: string;
  countryCode?: string;
  preferredLanguage?: string;
  district?: string;
  contactEmail?: string;
  contactPhone?: string;
  sectorConfiguration?: Record<string, any>;
  currentStep?: number;
}): Promise<{ success: boolean; draft: V17OnboardingDraft }> {
  const res = await fetch(`${API_BASE}/onboarding/draft`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      draftId: payload.draftId,
      sector: payload.selectedSector,
      institutionSubType: payload.institutionSubType,
      currentStep: payload.currentStep,
      payload: {
        institutionName: payload.institutionName,
        country: payload.country,
        countryCode: payload.countryCode,
        preferredLanguage: payload.preferredLanguage,
        district: payload.district,
        contactEmail: payload.contactEmail,
        contactPhone: payload.contactPhone,
        sectorConfiguration: payload.sectorConfiguration,
      },
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to save registration draft');
  return data;
}

export async function fetchOnboardingDraft(draftId: string): Promise<{ success: boolean; draft: V17OnboardingDraft }> {
  const res = await fetch(`${API_BASE}/onboarding/draft/${encodeURIComponent(draftId)}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Registration draft not found');
  return data;
}

export async function registerInstitutionOnboarding(payload: {
  draftId?: string;
  selectedSector: EducationSector;
  institutionSubType?: InstitutionSubType;
  schoolName: string;
  country: string;
  countryCode?: string;
  preferredLanguage?: string;
  district?: string;
  physicalAddress?: string;
  officialEmail: string;
  officialPhone?: string;
  academicPeriodSystem?: AcademicPeriodSystem;
  gradingModel?: GradingModelType;
  creditUnitLabel?: 'CU' | 'ECTS' | 'Credits';
  enableALevelCombinations?: boolean;
  sectorConfiguration?: Record<string, any>;
  ownerFullName: string;
  ownerUsername: string;
  ownerEmail: string;
  ownerPhone?: string;
  ownerRole?: string;
  ownerPassword: string;
}): Promise<{
  success: boolean;
  registration: V17RegistrationRecord;
  referenceCode: string;
  devVerificationCode?: string;
  verificationChallengeHint?: string;
}> {
  const res = await fetch(`${API_BASE}/onboarding/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      draftId: payload.draftId,
      sector: payload.selectedSector,
      institutionSubType: payload.institutionSubType,
      schoolName: payload.schoolName,
      country: payload.country,
      countryCode: payload.countryCode || 'UG',
      preferredLanguage: payload.preferredLanguage || 'en',
      district: payload.district,
      physicalAddress: payload.physicalAddress,
      officialEmail: payload.officialEmail,
      officialPhone: payload.officialPhone,
      sectorDetails: {
        academicPeriodSystem: payload.academicPeriodSystem,
        gradingModel: payload.gradingModel,
        creditUnitLabel: payload.creditUnitLabel,
        enableALevelCombinations: payload.enableALevelCombinations,
        ...(payload.sectorConfiguration || {}),
      },
      ownerFullName: payload.ownerFullName,
      ownerUsername: payload.ownerUsername,
      ownerEmail: payload.ownerEmail,
      ownerPhone: payload.ownerPhone,
      ownerRole: payload.ownerRole,
      ownerPassword: payload.ownerPassword,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Registration submission failed');
  return data;
}

export async function verifyInstitutionOnboarding(payload: {
  reference: string;
  verificationCode: string;
}): Promise<{
  success: boolean;
  alreadyVerified?: boolean;
  verificationStatus: string;
  status: string;
  registration: V17RegistrationRecord;
}> {
  const res = await fetch(`${API_BASE}/onboarding/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      referenceCode: payload.reference,
      verificationCode: payload.verificationCode,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Verification failed');
  return data;
}

export async function provisionInstitutionOnboarding(payload: {
  reference: string;
}): Promise<{
  success: boolean;
  alreadyProvisioned?: boolean;
  institution: V17InstitutionRecord;
  registration: V17RegistrationRecord;
  ownerUsername: string;
  trialStatus: string;
}> {
  const res = await fetch(`${API_BASE}/onboarding/provision`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      referenceCode: payload.reference,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Environment provisioning failed');
  return {
    ...data,
    ownerUsername: data.ownerUser?.username || data.registration?.ownerUsername || data.loginHint?.username || '',
  };
}

export async function checkInstitutionRegistrationStatus(reference: string): Promise<{
  success: boolean;
  registration: {
    registrationReference: string;
    schoolName: string;
    selectedSector: EducationSector;
    institutionSubType: InstitutionSubType;
    country: string;
    registrationStatus: string;
    verificationStatus: string;
    provisionedInstitutionId?: string | null;
    submittedAt: string;
    updatedAt?: string;
  };
}> {
  const res = await fetch(`${API_BASE}/onboarding/status/${encodeURIComponent(reference.trim())}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Registration reference not found');
  const s = data.statusSummary || data.registration;
  return {
    success: true,
    registration: {
      registrationReference: s.referenceCode || s.registrationReference,
      schoolName: s.schoolName,
      selectedSector: s.sector || s.selectedSector,
      institutionSubType: s.institutionSubType,
      country: s.country,
      registrationStatus: s.status || s.registrationStatus,
      verificationStatus: s.verificationStatus,
      provisionedInstitutionId: s.provisionedSchoolId ?? s.provisionedInstitutionId,
      submittedAt: s.createdAt || s.submittedAt,
      updatedAt: s.updatedAt,
    },
  };
}
