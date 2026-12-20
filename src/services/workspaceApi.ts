import { apiClient, getAuthHeaders, isServerOnline } from './api';
import { db } from '../db/indexedDB';
import type { User } from '../types';

export type WorkspaceArchetype =
  | 'SCHOOL_OWNER_ADMIN'
  | 'HEADTEACHER'
  | 'DOS'
  | 'REGISTRAR'
  | 'BURSAR'
  | 'CLASS_TEACHER'
  | 'TEACHER'
  | 'STUDENT'
  | 'PARENT'
  | 'OTHER_STAFF';

export interface WorkspaceKpi {
  id: string;
  label: string;
  value: string | number;
  format: 'number' | 'currency' | 'text';
  targetView: string;
}

export interface CoreOperationItem {
  id: string;
  label: string;
  description: string;
  order: number;
}

export interface SchoolServiceStatus {
  id: string;
  label: string;
  status: 'AVAILABLE' | 'NOT_CONFIGURED';
  note: string;
}

export interface WorkspacePendingTask {
  id: string;
  title: string;
  count: number;
  targetView: string;
  actionLabel: string;
}

export interface WorkspaceDashboardPayload {
  success: boolean;
  schemaVersion?: string;
  source?: 'server' | 'offline-cache';
  school: {
    id: string;
    schoolName: string;
    schoolLogo?: string;
    academicYear: string;
    academicTerm: string;
    country?: string;
    currency?: string;
    educationSector?: string;
    institutionSubType?: string;
    academicPeriodSystem?: string;
    gradingModel?: string;
    creditUnitLabel?: string;
  };
  sectorConfig?: {
    sector: 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION';
    label: string;
    institutionSubType: string;
    academicPeriodSystem: string;
    gradingModel: string;
    higherEdRolesEnabled: boolean;
  };
  terminology?: any;
  rulesConfig?: any;
  campusServices?: Record<string, boolean>;
  sectorInsights?: Record<string, any>;
  higherEdSummary?: {
    campusesCount: number;
    facultiesCount: number;
    departmentsCount?: number;
    programmesCount: number;
    coursesCount: number;
    courseRegistrationsCount: number;
    researchCount: number;
    internshipsCount: number;
    workshopsCount: number;
  };
  user: {
    id: string;
    username: string;
    fullName: string;
    role: string;
    normalizedRole: string;
    workspaceType: WorkspaceArchetype;
    specificRoleView?: string;
    roleBadges: string[];
    isMultiRole: boolean;
  };
  assignedResponsibilities?: any[];
  permittedCoreOperations: CoreOperationItem[];
  availableServices: SchoolServiceStatus[];
  notices: any[];
  regulations: any[];
  kpis: WorkspaceKpi[];
  pendingTasks: WorkspacePendingTask[];
  recentActivity: Array<{
    id: string;
    action: string;
    details: string;
    actor: string;
    timestamp: string;
  }>;
  linkedChildren?: any[];
  studentProfile?: any;
  financeSummary?: any;
  dutyProfile?: any;
  teachingSummary?: any;
  academicSummary?: any;
  registrarSummary?: any;
  executiveSummary?: any;
  systemSummary?: {
    databaseEngine: string;
    storageMode: 'POSTGRES_DUAL' | 'LOCAL_JSON' | 'INDEXEDDB_OFFLINE';
    postgresConnected: boolean;
    offlineEngine: string;
    academicPeriod: string;
    canViewSystemUsers: boolean;
    totalSystemUsers?: number;
  };
}

export interface UniversalSearchResult {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  meta?: string;
  targetView: string;
}

const ALL_CORE_FALLBACK: CoreOperationItem[] = [
  { id: 'admissions', label: 'Student Registration', description: 'Register new students and review applications', order: 1 },
  { id: 'students', label: 'Students', description: 'View student profiles, classes, and details', order: 2 },
  { id: 'subject-management', label: 'Subjects', description: 'Manage subjects and student subject enrolment', order: 3 },
  { id: 'academic-structure', label: 'Classes and Streams', description: 'Organize school classes, streams, and academic terms', order: 4 },
  { id: 'a-level-combinations', label: 'A-Level Combinations', description: 'Assign and manage A-Level subject combinations', order: 5 },
  { id: 'class-lists-mark-sheets', label: 'Grading and Examinations', description: 'Enter exam marks, check missing scores, and publish results', order: 6 },
  { id: 'student-attendance', label: 'Attendance', description: 'Take daily roll call and review attendance registers', order: 7 },
  { id: 'report-cards', label: 'Reports and Report Cards', description: 'Prepare, approve, and print student report cards', order: 8 },
  { id: 'finance-hub', label: 'Fees and Finance', description: 'Record fee payments, balances, and check accounts', order: 9 },
  { id: 'receipts-management', label: 'Receipts', description: 'Print, check, and manage official fee receipts', order: 10 },
];

function inferArchetype(role: string): WorkspaceArchetype {
  const clean = (role || '').trim().toLowerCase();
  if (['school owner', 'owner', 'administrator', 'admin', 'super administrator', 'super admin', 'ict administrator', 'ict'].includes(clean)) {
    return 'SCHOOL_OWNER_ADMIN';
  }
  if (['headteacher', 'head teacher', 'principal', 'deputy headteacher', 'deputy', 'vice chancellor'].includes(clean)) {
    return 'HEADTEACHER';
  }
  if (['academic administrator', 'director of studies', 'dos', 'department head', 'hod', 'academic registrar', 'dean', 'course coordinator', 'examinations officer'].includes(clean)) {
    return 'DOS';
  }
  if (['registrar', 'faculty administrator', 'admissions officer', 'student affairs officer'].includes(clean)) {
    return 'REGISTRAR';
  }
  if (['bursar', 'accountant', 'finance officer'].includes(clean)) {
    return 'BURSAR';
  }
  if (clean === 'class teacher') return 'CLASS_TEACHER';
  if (['teacher', 'educator', 'lecturer', 'research supervisor'].includes(clean)) return 'TEACHER';
  if (['student', 'pupil', 'learner', 'trainee'].includes(clean)) return 'STUDENT';
  if (['parent', 'guardian', 'sponsor'].includes(clean)) return 'PARENT';
  return 'OTHER_STAFF';
}

export async function fetchWorkspaceDashboard(currentUser?: User | null, activeRole?: string): Promise<WorkspaceDashboardPayload> {
  try {
    const headers = getAuthHeaders();
    if (headers['Authorization'] && (await isServerOnline())) {
      const res = await apiClient.get('/workspace/dashboard');
      if (res.ok) {
        const data = await res.json();
        if (data?.success) {
          return { ...data, source: 'server' };
        }
      }
    }
  } catch (err) {
    console.warn('Workspace dashboard network fetch failed, using offline IndexedDB cache:', err);
  }

  // Offline IndexedDB fallback
  const [profiles, students, users, regulations, settingsArr] = await Promise.all([
    db.schoolProfile.toArray().catch(() => []),
    db.students.toArray().catch(() => []),
    db.users.toArray().catch(() => []),
    db.schoolRegulations.toArray().catch(() => []),
    db.settings.toArray().catch(() => []),
  ]);

  const profile: any = profiles[0] || {};
  const settings: any = settingsArr[0] || {};
  const roleName = activeRole || currentUser?.role || 'Staff';
  const archetype = inferArchetype(roleName);
  const aLevelEnabled = settings.enableALevelCombinations !== false;

  const coreOps = ALL_CORE_FALLBACK.filter((op) => {
    if (op.id === 'a-level-combinations' && !aLevelEnabled) return false;
    if (archetype === 'OTHER_STAFF') return false;
    if (archetype === 'REGISTRAR') return ['admissions', 'students', 'academic-structure', 'class-lists-mark-sheets', 'student-attendance'].includes(op.id);
    if (archetype === 'BURSAR') return ['students', 'finance-hub', 'receipts-management'].includes(op.id);
    if (archetype === 'PARENT') return ['students', 'class-lists-mark-sheets', 'student-attendance', 'report-cards', 'finance-hub', 'receipts-management'].includes(op.id);
    if (archetype === 'STUDENT') return ['students', 'subject-management', 'class-lists-mark-sheets', 'student-attendance', 'report-cards'].includes(op.id);
    if (archetype === 'TEACHER' || archetype === 'CLASS_TEACHER') {
      return ['students', 'subject-management', 'academic-structure', 'a-level-combinations', 'class-lists-mark-sheets', 'student-attendance', 'report-cards'].includes(op.id);
    }
    return true;
  });

  const kpis: WorkspaceKpi[] =
    archetype === 'BURSAR'
      ? [
          { id: 'expected', label: 'Expected Fees', value: 0, format: 'currency', targetView: 'finance-hub' },
          { id: 'received', label: 'Money Received', value: 0, format: 'currency', targetView: 'finance-hub' },
          { id: 'outstanding', label: 'Outstanding Fees', value: 0, format: 'currency', targetView: 'finance-hub' },
          { id: 'today', label: "Today's Collections", value: 0, format: 'currency', targetView: 'finance-hub' },
        ]
      : archetype === 'OTHER_STAFF'
      ? [
          { id: 'duties', label: 'Assigned Responsibilities', value: 0, format: 'number', targetView: 'dashboard' },
          { id: 'rules', label: 'School Rules', value: regulations.length, format: 'number', targetView: 'policy-centre' },
        ]
      : [
          { id: 'students', label: 'Students', value: students.length, format: 'number', targetView: 'students' },
          { id: 'users', label: 'Active Accounts', value: users.length, format: 'number', targetView: 'users' },
          { id: 'rules', label: 'School Rules', value: regulations.length, format: 'number', targetView: 'policy-centre' },
        ];

  const normRoleLower = roleName.trim().toLowerCase();
  const canViewSystemUsers = [
    'school owner',
    'owner',
    'director',
    'administrator',
    'admin',
    'super administrator',
    'super admin',
    'ict administrator',
    'ict',
    'headteacher',
    'head teacher',
    'principal',
  ].includes(normRoleLower);

  return {
    success: true,
    source: 'offline-cache',
    schemaVersion: '2026.8.0',
    school: {
      id: profile.id || 'default',
      schoolName: profile.schoolName || profile.name || 'SchoolSoul OS',
      schoolLogo: profile.schoolLogo || profile.optionalLogo || '',
      academicYear: profile.academicYear || '2026',
      academicTerm: profile.academicTerm || 'Term I',
      country: profile.country || 'Uganda',
      currency: profile.currency || 'UGX',
    },
    user: {
      id: currentUser?.id || '',
      username: currentUser?.username || '',
      fullName: currentUser?.fullName || currentUser?.username || 'User',
      role: roleName,
      normalizedRole: roleName,
      workspaceType: archetype,
      specificRoleView: archetype,
      roleBadges: [roleName],
      isMultiRole: false,
    },
    systemSummary: {
      databaseEngine: 'Local IndexedDB Cache (Offline)',
      storageMode: 'INDEXEDDB_OFFLINE',
      postgresConnected: false,
      offlineEngine: 'IndexedDB (Dexie Offline Queue)',
      academicPeriod: `${profile.academicTerm || 'Term I'} · ${profile.academicYear || '2026'}`,
      canViewSystemUsers,
      ...(canViewSystemUsers ? { totalSystemUsers: users.length } : {}),
    },
    assignedResponsibilities: [],
    permittedCoreOperations: coreOps,
    availableServices: [
      { id: 'digital-library', label: 'Library & Stores', status: 'NOT_CONFIGURED', note: 'Offline cache' },
      { id: 'health-welfare', label: 'School Clinic / Health Centre', status: 'NOT_CONFIGURED', note: 'Offline cache' },
      { id: 'school-market', label: 'School Market / Canteen', status: 'AVAILABLE', note: 'Available' },
      { id: 'clubs-societies', label: 'School Clubs & Activities', status: 'AVAILABLE', note: 'Available' },
      { id: 'student-safety-welfare', label: 'Student Safety & Welfare', status: 'AVAILABLE', note: 'Available' },
      { id: 'live-learning', label: 'Student Learning Mode', status: 'AVAILABLE', note: 'Available' },
      { id: 'school-transport', label: 'School Transport', status: 'NOT_CONFIGURED', note: 'Not Configured' },
    ],
    notices: [],
    regulations: regulations.slice(0, 5),
    kpis,
    pendingTasks: [],
    recentActivity: [],
  };
}

export async function searchUniversal(query: string, category = 'ALL'): Promise<{ total: number; results: UniversalSearchResult[] }> {
  const clean = query.trim();
  if (!clean) return { total: 0, results: [] };

  try {
    if (await isServerOnline()) {
      const res = await apiClient.get(`/search/universal?q=${encodeURIComponent(clean)}&category=${encodeURIComponent(category)}`);
      if (res.ok) {
        const data = await res.json();
        return {
          total: Number(data.total || 0),
          results: Array.isArray(data.results) ? data.results : [],
        };
      }
    }
  } catch (err) {
    console.warn('Universal search network error:', err);
  }

  return { total: 0, results: [] };
}

export interface MultiCampusOverview {
  success: boolean;
  schoolName: string;
  primarySector: 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION';
  supportedSectors: Array<'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION'>;
  totalStudents: number;
  totalCampuses: number;
  campuses: Array<{
    id: string;
    code: string;
    name: string;
    location: string;
    isMain: boolean;
    facultiesCount: number;
    studentsCount: number;
  }>;
  sectorBreakdown: Array<{
    sector: 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION';
    label: string;
    enabled: boolean;
    isPrimaryActive: boolean;
    learnersCount: number;
  }>;
}

export async function fetchMultiCampusOverview(): Promise<MultiCampusOverview | null> {
  try {
    const res = await apiClient.get('/workspace/multi-campus');
    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    console.warn('Failed to load multi-campus overview:', err);
  }
  return null;
}

