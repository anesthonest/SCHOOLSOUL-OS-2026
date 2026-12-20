import { API_BASE, getAuthHeaders } from './api';
import type {
  Campus,
  Faculty,
  AcademicProgramme,
  CourseUnit,
  CourseRegistrationRecord,
  ResearchSupervisionRecord,
  InternshipPlacementRecord,
  TvetWorkshopRecord,
  TvetWorkshopAsset,
  TvetToolCheckoutRecord,
  InternshipLogbookEntry,
} from '../types';

export async function fetchCampuses(): Promise<Campus[]> {
  const res = await fetch(`${API_BASE}/higher-ed/campuses`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch campuses');
  return data.campuses || [];
}

export async function createCampus(payload: Partial<Campus>): Promise<Campus> {
  const res = await fetch(`${API_BASE}/higher-ed/campuses`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create campus');
  return data.campus;
}

export async function deleteCampus(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/higher-ed/campuses/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to remove campus');
}

export async function fetchFaculties(): Promise<Faculty[]> {
  const res = await fetch(`${API_BASE}/higher-ed/faculties`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch faculties');
  return data.faculties || [];
}

export async function createFaculty(payload: Partial<Faculty>): Promise<Faculty> {
  const res = await fetch(`${API_BASE}/higher-ed/faculties`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create faculty');
  return data.faculty;
}

export async function deleteFaculty(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/higher-ed/faculties/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to remove faculty');
}

export async function fetchProgrammes(): Promise<AcademicProgramme[]> {
  const res = await fetch(`${API_BASE}/higher-ed/programmes`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch programmes');
  return data.programmes || [];
}

export async function createProgramme(payload: Partial<AcademicProgramme>): Promise<AcademicProgramme> {
  const res = await fetch(`${API_BASE}/higher-ed/programmes`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create programme');
  return data.programme;
}

export async function deleteProgramme(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/higher-ed/programmes/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to remove programme');
}

export async function fetchCourses(programmeId?: string): Promise<CourseUnit[]> {
  const q = programmeId && programmeId !== 'ALL' ? `?programmeId=${encodeURIComponent(programmeId)}` : '';
  const res = await fetch(`${API_BASE}/higher-ed/courses${q}`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch course catalogue');
  return data.courses || [];
}

export async function createCourse(payload: Partial<CourseUnit>): Promise<CourseUnit> {
  const res = await fetch(`${API_BASE}/higher-ed/courses`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create course unit');
  return data.course;
}

export async function deleteCourse(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/higher-ed/courses/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to remove course unit');
}

export async function fetchCourseRegistrations(filters?: { studentId?: string; semester?: string; academicYear?: string }): Promise<CourseRegistrationRecord[]> {
  const params = new URLSearchParams();
  if (filters?.studentId) params.set('studentId', filters.studentId);
  if (filters?.semester && filters.semester !== 'ALL') params.set('semester', filters.semester);
  if (filters?.academicYear && filters.academicYear !== 'ALL') params.set('academicYear', filters.academicYear);
  const res = await fetch(`${API_BASE}/higher-ed/registrations?${params.toString()}`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch course registrations');
  return data.registrations || [];
}

export async function registerCourseForStudent(payload: {
  studentId: string;
  courseId: string;
  academicYear?: string;
  semester?: string;
  attemptType?: 'Normal' | 'Retake' | 'Audit';
}): Promise<CourseRegistrationRecord> {
  const res = await fetch(`${API_BASE}/higher-ed/registrations`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to register course unit');
  return data.registration;
}

export async function gradeCourseRegistration(id: string, score: number): Promise<CourseRegistrationRecord> {
  const res = await fetch(`${API_BASE}/higher-ed/registrations/${id}/grade`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ score }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to grade course registration');
  return data.registration;
}

export async function dropCourseRegistration(id: string, defer = false): Promise<CourseRegistrationRecord> {
  const res = await fetch(`${API_BASE}/higher-ed/registrations/${id}/drop`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ defer }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to drop course registration');
  return data.registration;
}

export async function fetchStudentDegreeAudit(studentId: string) {
  const res = await fetch(`${API_BASE}/higher-ed/students/${studentId}/degree-audit`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load degree audit');
  return { audit: data.audit, courses: (data.courses || []) as CourseRegistrationRecord[] };
}

export async function fetchGraduationEligibility() {
  const res = await fetch(`${API_BASE}/higher-ed/graduation-eligibility`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load graduation eligibility');
  return data.candidates || [];
}

export async function fetchOfficialTranscript(studentId: string) {
  const res = await fetch(`${API_BASE}/higher-ed/transcript/${studentId}`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load academic transcript');
  return data;
}

export async function fetchResearchSupervisions(): Promise<ResearchSupervisionRecord[]> {
  const res = await fetch(`${API_BASE}/higher-ed/research`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load research records');
  return data.research || [];
}

export async function createResearchSupervision(payload: Partial<ResearchSupervisionRecord>): Promise<ResearchSupervisionRecord> {
  const res = await fetch(`${API_BASE}/higher-ed/research`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create research supervision record');
  return data.research;
}

export async function fetchInternships(): Promise<InternshipPlacementRecord[]> {
  const res = await fetch(`${API_BASE}/higher-ed/internships`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load internships');
  return data.internships || [];
}

export async function createInternship(payload: Partial<InternshipPlacementRecord>): Promise<InternshipPlacementRecord> {
  const res = await fetch(`${API_BASE}/higher-ed/internships`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to record internship placement');
  return data.internship;
}

export async function fetchTvetWorkshops(): Promise<TvetWorkshopRecord[]> {
  const res = await fetch(`${API_BASE}/higher-ed/tvet-workshops`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load TVET workshops');
  return data.workshops || [];
}

export async function createTvetWorkshop(payload: Partial<TvetWorkshopRecord>): Promise<TvetWorkshopRecord> {
  const res = await fetch(`${API_BASE}/higher-ed/tvet-workshops`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create TVET workshop');
  return data.workshop;
}

export async function fetchUnifiedDocuments() {
  const res = await fetch(`${API_BASE}/higher-ed/documents`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch issued documents');
  return data.documents || [];
}

export async function issueUnifiedDocument(payload: {
  studentId: string;
  documentType: string;
  summaryTitle?: string;
  detailsText?: string;
}) {
  const res = await fetch(`${API_BASE}/higher-ed/documents`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to issue credential document');
  return data.document;
}

// =========================================================================
// V13 HIGHER-ED & TVET: STANDING ROSTER, TVET EQUIPMENT, LOGBOOKS & BILLING
// =========================================================================

export async function fetchAcademicStandingRoster(): Promise<{
  summary: { totalEvaluated: number; probationCount: number; retakePendingCount: number; goodStandingCount: number };
  probation: any[];
  retakePending: any[];
  roster: any[];
}> {
  const res = await fetch(`${API_BASE}/higher-ed/academic-standing-roster`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load academic standing roster');
  return data;
}

export async function fetchTvetAssets(): Promise<{ assets: TvetWorkshopAsset[]; checkouts: TvetToolCheckoutRecord[] }> {
  const res = await fetch(`${API_BASE}/higher-ed/tvet-assets`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch TVET equipment & tools');
  return { assets: data.assets || [], checkouts: data.checkouts || [] };
}

export async function createTvetAsset(payload: Partial<TvetWorkshopAsset>): Promise<TvetWorkshopAsset> {
  const res = await fetch(`${API_BASE}/higher-ed/tvet-assets`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to add workshop asset');
  return data.asset;
}

export async function checkoutTvetAsset(
  id: string,
  payload: { borrowerStudentId?: string; borrowerName: string; quantity: number; action: 'Checked Out' | 'Returned' | 'Consumed'; safetyVerified?: boolean; notes?: string }
): Promise<{ asset: TvetWorkshopAsset; checkout: TvetToolCheckoutRecord }> {
  const res = await fetch(`${API_BASE}/higher-ed/tvet-assets/${id}/checkout`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to process tool checkout/return');
  return data;
}

export async function addInternshipLogbook(
  internshipId: string,
  payload: Partial<InternshipLogbookEntry>
) {
  const res = await fetch(`${API_BASE}/higher-ed/internships/${internshipId}/logbook`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to log internship activity');
  return data.internship;
}

export async function reviewInternshipPlacement(
  internshipId: string,
  payload: { assessmentScore?: number; competencyOutcome?: string; status?: string; industrySupervisor?: string; supervisorRemarks?: string }
) {
  const res = await fetch(`${API_BASE}/higher-ed/internships/${internshipId}/review`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to save supervisor review');
  return data.internship;
}

export interface StudentFinancialStanding {
  studentId: string;
  studentName: string;
  creditUnitLabel: string;
  registeredCredits: number;
  registeredCoursesCount: number;
  feePerCreditUGX: number;
  creditBasedTuitionUGX: number;
  totalBilledUGX: number;
  sponsorName: string;
  sponsorCoverageUGX: number;
  sponsorPercent: number;
  paidByStudentUGX: number;
  outstandingBalanceUGX: number;
  examFeeHoldActive: boolean;
  transcriptFeeHoldActive: boolean;
}

export async function fetchStudentFinancialStanding(studentId: string): Promise<StudentFinancialStanding> {
  const res = await fetch(`${API_BASE}/higher-ed/students/${studentId}/financial-standing`, {
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load financial standing');
  return data;
}

