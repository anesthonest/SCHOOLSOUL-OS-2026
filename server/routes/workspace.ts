import { Router } from 'express';
import { readServerDB } from '../db/store';
import { checkPostgresHealth } from '../db/postgresStore';
import {
  requireAuth,
  hasServerPermission,
  normalizeServerRoleName,
  getEffectiveRolesForRequest,
  resolveAuthorizedStudentIdsForUser,
  resolveTenantSchoolId,
  belongsToTenant,
  getDevPreviewRoleOverride,
  isDevUnrestrictedAccessEnabled,
  resolveAuthoritativeInstitution,
  resolveAuthoritativeSector,
  resolveTenantSubType,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import {
  getSectorTerminology,
  EDUCATION_SECTOR_PRESETS,
  DEFAULT_ACADEMIC_RULES_BY_SECTOR,
} from '../../src/services/sectorConfig';
import type { EducationSector } from '../../src/types';

export const workspaceRouter = Router();
export const searchRouter = Router();

workspaceRouter.use(requireAuth);
searchRouter.use(requireAuth);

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

export interface CoreOperationMeta {
  id: string;
  label: string;
  description: string;
  order: number;
}

const ALL_CORE_OPERATIONS: CoreOperationMeta[] = [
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

function resolveStaffContext(db: any, schoolId: string, req: AuthenticatedRequest) {
  const userId = req.user?.id;
  const username = String(req.user?.username || '').trim().toLowerCase();
  const fullName = String(req.user?.fullName || '').trim().toLowerCase();

  const staffProfile =
    (db.staff || []).find(
      (s: any) =>
        belongsToTenant(s.schoolId, schoolId) &&
        (s.linkedUserId === userId ||
          (username && String(s.username || '').trim().toLowerCase() === username) ||
          (fullName && String(s.fullName || '').trim().toLowerCase() === fullName))
    ) || null;

  const responsibilities = staffProfile
    ? (db.staffResponsibilities || []).filter(
        (r: any) => belongsToTenant(r.schoolId, schoolId) && r.staffId === staffProfile.id && r.isActive !== false
      )
    : [];

  const classTeacherAssignments = responsibilities.filter((r: any) => r.responsibilityType === 'Class Teacher');
  const assignedClasses = Array.from(
    new Set(
      responsibilities
        .map((r: any) => (r.classGrade ? `${r.classGrade}${r.stream ? ` (${r.stream})` : ''}` : null))
        .filter(Boolean)
    )
  ) as string[];
  const assignedClassGrades = Array.from(
    new Set(responsibilities.map((r: any) => r.classGrade).filter(Boolean))
  ) as string[];
  const assignedSubjects = Array.from(
    new Set(responsibilities.map((r: any) => r.subjectName).filter(Boolean))
  ) as string[];

  return {
    staffProfile,
    responsibilities,
    isClassTeacherAssigned: classTeacherAssignments.length > 0,
    classTeacherClasses: classTeacherAssignments.map((r: any) => ({
      classGrade: r.classGrade,
      stream: r.stream || '',
      title: r.title,
    })),
    assignedClasses,
    assignedClassGrades,
    assignedSubjects,
  };
}

function resolveWorkspaceArchetype(role: string, isClassTeacherAssigned: boolean): WorkspaceArchetype {
  const norm = normalizeServerRoleName(role);
  if (norm === 'school owner' || norm === 'administrator' || norm === 'super administrator' || norm === 'ict administrator') {
    return 'SCHOOL_OWNER_ADMIN';
  }
  if (
    norm === 'headteacher' ||
    norm === 'deputy headteacher' ||
    norm === 'vice chancellor' ||
    (norm === 'former headteacher' && isDevUnrestrictedAccessEnabled())
  ) {
    return 'HEADTEACHER';
  }
  if (
    norm === 'academic administrator' ||
    norm === 'department head' ||
    norm === 'dean' ||
    norm === 'academic registrar' ||
    norm === 'course coordinator' ||
    norm === 'examinations officer'
  ) {
    return 'DOS';
  }
  if (norm === 'registrar' || norm === 'faculty administrator' || norm === 'admissions officer' || norm === 'student affairs officer') {
    return 'REGISTRAR';
  }
  if (norm === 'bursar' || norm === 'accountant') {
    return 'BURSAR';
  }
  if (norm === 'class teacher' || (norm === 'teacher' && isClassTeacherAssigned)) {
    return 'CLASS_TEACHER';
  }
  if (norm === 'teacher' || norm === 'lecturer' || norm === 'research supervisor') {
    return 'TEACHER';
  }
  if (norm === 'student') {
    return 'STUDENT';
  }
  if (norm === 'parent') {
    return 'PARENT';
  }
  return 'OTHER_STAFF';
}

function getSectorCoreOperations(sector: EducationSector, institutionSubType?: string): CoreOperationMeta[] {
  const isTvet = institutionSubType === 'TECHNICAL_VOCATIONAL';
  if (sector === 'HIGHER_EDUCATION') {
    return [
      { id: 'admissions', label: 'Admissions & Matriculation', description: 'Enquiry, application, offer & matriculation workflow', order: 1 },
      { id: 'students', label: isTvet ? 'Trainee Profiles' : 'Student Registry', description: 'Manage enrolled student records and academic standing', order: 2 },
      { id: 'subject-management', label: isTvet ? 'Trades & Modules' : 'Course Catalogue & Credits', description: 'Manage course units, credit values, prerequisites & registration', order: 3 },
      { id: 'academic-structure', label: isTvet ? 'Campuses & Workshops' : 'Campuses, Faculties & Programmes', description: 'Organize campuses, faculties, degree programmes, and semesters', order: 4 },
      { id: 'a-level-combinations', label: 'A-Level Combinations', description: 'Assign and manage A-Level subject combinations', order: 5 },
      { id: 'class-lists-mark-sheets', label: 'Examinations & GPA Grading', description: 'Enter coursework/exam marks, compute GPA/CGPA & publish results', order: 6 },
      { id: 'student-attendance', label: 'Lecture & Lab Attendance', description: 'Track attendance eligibility across lectures, labs & workshops', order: 7 },
      { id: 'report-cards', label: 'Transcripts & Degree Audit', description: 'Academic transcripts, graduation eligibility & audit records', order: 8 },
      { id: 'finance-hub', label: 'Tuition & Bursary', description: 'Manage tuition billing, clearances, balances & accounts', order: 9 },
      { id: 'receipts-management', label: 'Receipts', description: 'Issue, verify, and manage official payment receipts', order: 10 },
    ];
  }
  if (sector === 'PRIMARY') {
    return [
      { id: 'admissions', label: 'Pupil Registration', description: 'Register new pupils and review admissions', order: 1 },
      { id: 'students', label: 'Pupil Profiles', description: 'View pupil profiles, classes, and parent contacts', order: 2 },
      { id: 'subject-management', label: 'Learning Areas & Subjects', description: 'Manage primary subjects and early learning areas', order: 3 },
      { id: 'academic-structure', label: 'Classes & Streams', description: 'Organize Nursery and Primary classes, streams, and terms', order: 4 },
      { id: 'a-level-combinations', label: 'A-Level Combinations', description: 'Assign and manage A-Level subject combinations', order: 5 },
      { id: 'class-lists-mark-sheets', label: 'Assessments & Mark Sheets', description: 'Enter assessment scores and monitor learner progress', order: 6 },
      { id: 'student-attendance', label: 'Daily Roll Call', description: 'Take daily pupil attendance and safety sign-ins', order: 7 },
      { id: 'report-cards', label: 'Progress Report Cards', description: 'Prepare, approve, and print termly progress reports', order: 8 },
      { id: 'finance-hub', label: 'Fees and Finance', description: 'Record fee payments, balances, and check accounts', order: 9 },
      { id: 'receipts-management', label: 'Receipts', description: 'Print, check, and manage official fee receipts', order: 10 },
    ];
  }
  return ALL_CORE_OPERATIONS;
}

function filterCoreOperationsForRole(
  db: any,
  roles: string[],
  archetype: WorkspaceArchetype,
  aLevelEnabled: boolean,
  sector: EducationSector,
  institutionSubType?: string
): CoreOperationMeta[] {
  const can = (mod: string, act = 'View') => roles.some((r) => hasServerPermission(db, r, mod, act));
  const pool = getSectorCoreOperations(sector, institutionSubType);
  const allowALevel = sector === 'SECONDARY' && aLevelEnabled;
  const filtered = pool.filter((op) => {
    if (op.id === 'a-level-combinations' && !allowALevel) return false;
    switch (op.id) {
      case 'admissions':
        return archetype === 'SCHOOL_OWNER_ADMIN' || archetype === 'HEADTEACHER' || archetype === 'DOS' || archetype === 'REGISTRAR' || can('Admissions Engine');
      case 'students':
        return archetype === 'STUDENT' || archetype === 'PARENT' || archetype === 'REGISTRAR' || can('Student Passport');
      case 'subject-management':
        return archetype === 'STUDENT' || can('Subject Management');
      case 'academic-structure':
        return archetype === 'SCHOOL_OWNER_ADMIN' || archetype === 'HEADTEACHER' || archetype === 'DOS' || archetype === 'REGISTRAR' || can('Academic Structure');
      case 'a-level-combinations':
        return can('A-Level Combinations');
      case 'class-lists-mark-sheets':
        return archetype === 'STUDENT' || archetype === 'PARENT' || can('Mark Sheets & Results');
      case 'student-attendance':
        return archetype === 'STUDENT' || archetype === 'PARENT' || archetype === 'REGISTRAR' || can('Attendance Engine');
      case 'report-cards':
        return archetype === 'STUDENT' || archetype === 'PARENT' || can('Report Card Engine');
      case 'finance-hub':
        return archetype === 'PARENT' || archetype === 'BURSAR' || can('Fee Accounts') || can('Financial Reporting');
      case 'receipts-management':
        return archetype === 'PARENT' || archetype === 'BURSAR' || can('Receipt Engine');
      default:
        return false;
    }
  });
  return filtered;
}

function buildSchoolServicesStatus(db: any, schoolId: string) {
  const tenantFilter = (arr: any[]) => (arr || []).filter((x: any) => belongsToTenant(x.schoolId, schoolId));
  const tenantSettings =
    (db as any).tenantSettings?.[schoolId] ??
    (db.schoolProfile?.id === schoolId ? db.settings : undefined) ??
    {};
  const marketCount = tenantFilter(db.marketListings || []).length;
  const clubsCount = tenantFilter(db.schoolClubs || []).length;
  const liveCount = tenantFilter(db.liveClasses || []).length;
  const transportConfigured = Boolean(tenantSettings.enableTransport || tenantFilter((db as any).transportRoutes || []).length);
  const clinicConfigured = Boolean(tenantSettings.enableClinic || tenantFilter((db as any).clinicVisits || []).length || tenantFilter(db.staff || []).some((s: any) => /nurse|clinic|health/i.test(String(s.designation || ''))));
  const libraryConfigured = Boolean(tenantSettings.enableLibrary || tenantFilter((db as any).libraryBooks || []).length || tenantFilter(db.staff || []).some((s: any) => /librar|store/i.test(String(s.designation || ''))));

  return [
    { id: 'digital-library', label: 'Library & Stores', status: libraryConfigured ? 'AVAILABLE' : 'NOT_CONFIGURED', note: libraryConfigured ? 'Available' : 'Not configured yet' },
    { id: 'health-welfare', label: 'School Clinic / Health Centre', status: clinicConfigured ? 'AVAILABLE' : 'NOT_CONFIGURED', note: clinicConfigured ? 'Available' : 'Not configured yet' },
    { id: 'school-market', label: 'School Market / Canteen', status: marketCount > 0 || tenantSettings.enableMarket !== false ? 'AVAILABLE' : 'NOT_CONFIGURED', note: marketCount > 0 ? `${marketCount} items listed` : 'Available' },
    { id: 'clubs-societies', label: 'School Clubs & Activities', status: clubsCount > 0 ? 'AVAILABLE' : 'AVAILABLE', note: clubsCount > 0 ? `${clubsCount} active clubs` : 'Available' },
    { id: 'student-safety-welfare', label: 'Student Safety & Welfare', status: 'AVAILABLE', note: 'Available' },
    { id: 'live-learning', label: 'Student Learning Mode', status: liveCount > 0 ? 'AVAILABLE' : 'AVAILABLE', note: liveCount > 0 ? `${liveCount} active sessions` : 'Available' },
    { id: 'school-transport', label: 'School Transport', status: transportConfigured ? 'AVAILABLE' : 'NOT_CONFIGURED', note: transportConfigured ? 'Available' : 'Not Configured' },
  ];
}

// =========================================================================
// GET /api/workspace/dashboard — Unified Role-Scoped SchoolSoul Workspace
// =========================================================================

workspaceRouter.get('/dashboard', async (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const pgHealth = await checkPostgresHealth();
    const schoolId = resolveTenantSchoolId(req, db);
    const freshUser = (db.users || []).find((u: any) => u.id === req.user?.id) || req.user;
    const devPreviewRole = getDevPreviewRoleOverride(req);
    const userRole = devPreviewRole || freshUser?.role || req.user?.role || 'Staff';
    const secondaryRoles: string[] = devPreviewRole
      ? []
      : Array.isArray((freshUser as any)?.secondaryRoles)
      ? (freshUser as any).secondaryRoles
      : Array.isArray(req.user?.secondaryRoles)
      ? req.user.secondaryRoles
      : [];
    const allUserRoles = Array.from(new Set([userRole, ...secondaryRoles].filter(Boolean)));
    const normRole = normalizeServerRoleName(userRole);
    const staffCtx = resolveStaffContext(db, schoolId, req);
    const archetype = resolveWorkspaceArchetype(userRole, staffCtx.isClassTeacherAssigned);

    const tenantInst = resolveAuthoritativeInstitution(db, schoolId);
    const sector = resolveAuthoritativeSector(db, schoolId);
    const subType = resolveTenantSubType(db, schoolId, sector);
    const effectiveProfile = tenantInst || db.schoolProfile;

    const schoolName = effectiveProfile?.schoolName || effectiveProfile?.name || 'SchoolSoul Institution';
    const schoolLogo = effectiveProfile?.schoolLogo || effectiveProfile?.optionalLogo || '';
    const academicYear = effectiveProfile?.academicYear || db.schoolProfile?.academicYear || String(new Date().getFullYear());
    const academicTerm = effectiveProfile?.academicTerm || db.schoolProfile?.academicTerm || 'Term I';

    const preset = EDUCATION_SECTOR_PRESETS[sector];
    const tenantSettings =
      (db as any).tenantSettings?.[schoolId] ??
      (db.schoolProfile?.id === schoolId ? db.settings : undefined) ??
      {};
    const terminology = getSectorTerminology({ ...(effectiveProfile || {}), educationSector: sector, institutionSubType: subType, sectorLocked: true } as any, tenantSettings);
    const storedRules = Array.isArray((db as any).institutionalRulesConfig)
      ? (db as any).institutionalRulesConfig.find((r: any) => belongsToTenant(r.schoolId, schoolId))
      : null;
    const rulesConfig = storedRules || { ...DEFAULT_ACADEMIC_RULES_BY_SECTOR[sector], schoolId };
    const aLevelEnabled =
      sector === 'SECONDARY' &&
      subType !== 'O_LEVEL' &&
      tenantSettings.enableALevelCombinations !== false &&
      (storedRules ? storedRules.enableALevelCombinations !== false : true);

    const roleBadges: string[] = [...allUserRoles];
    if (normRole === 'teacher' && staffCtx.isClassTeacherAssigned && !roleBadges.includes('Class Teacher')) {
      roleBadges.push('Class Teacher');
    }
    if ((normRole === 'academic administrator' || normRole === 'department head') && staffCtx.assignedSubjects.length > 0) {
      roleBadges.push('Subject Teacher');
    }

    const permittedCoreOperations = filterCoreOperationsForRole(
      db,
      allUserRoles,
      archetype,
      aLevelEnabled,
      sector,
      subType
    );
    const availableServices = buildSchoolServicesStatus(db, schoolId);

    const isLegacyMainTenant = schoolId === (db.schoolProfile?.id || 'school-ug-001');
    const activeNotices = (db.notifications || [])
      .filter((n: any) => (isLegacyMainTenant && !n.schoolId) || belongsToTenant(n.schoolId, schoolId))
      .slice(0, 8);

    const activeRegulations = (db.schoolRegulations || [])
      .filter((r: any) => belongsToTenant(r.schoolId, schoolId) && r.status === 'Published')
      .slice(0, 5);

    const schoolStudents = (db.students || []).filter(
      (s: any) => belongsToTenant(s.schoolId, schoolId) && !['Withdrawn', 'Transferred Out'].includes(s.status)
    );
    const todayStr = new Date().toISOString().split('T')[0];

    const specificRoleView =
      normRole === 'deputy headteacher'
        ? 'DEPUTY_HEADTEACHER'
        : normRole === 'accountant'
        ? 'ACCOUNTANT'
        : normRole === 'department head'
        ? 'DEPARTMENT_HEAD'
        : normRole === 'school owner'
        ? 'SCHOOL_OWNER'
        : normRole === 'vice chancellor'
        ? 'VICE_CHANCELLOR'
        : normRole === 'academic registrar'
        ? 'ACADEMIC_REGISTRAR'
        : normRole === 'dean'
        ? 'DEAN'
        : normRole === 'lecturer'
        ? 'LECTURER'
        : normRole === 'administrator' || normRole === 'super administrator' || normRole === 'ict administrator'
        ? 'ADMINISTRATOR'
        : archetype;

    const isLearnerOrGuardian = archetype === 'PARENT' || archetype === 'STUDENT';
    const canViewSystemUsers = [
      'school owner',
      'administrator',
      'super administrator',
      'ict administrator',
      'headteacher',
      'vice chancellor',
      ...(isDevUnrestrictedAccessEnabled() ? ['former headteacher'] : []),
    ].includes(normRole);
    const tenantUsersCount = canViewSystemUsers
      ? (db.users || []).filter((u: any) => belongsToTenant(u.schoolId, schoolId)).length
      : undefined;

    const schoolClassesAll = (db.schoolClasses || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
    const subjectsAll = (db.subjects || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId) && s.isActive !== false);
    const markSheetsAll = (db.markSheets || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId));
    const attendanceTodayAll = (db.studentAttendance || []).filter(
      (a: any) => belongsToTenant(a.schoolId, schoolId) && a.date === todayStr
    );
    const reportCardsAll = (db.reportCards || []).filter((rc: any) => belongsToTenant(rc.schoolId, schoolId));
    const presentTodayAll = attendanceTodayAll.filter((a: any) => a.status === 'Present' || a.status === 'Late').length;
    const rollCallRateAll = attendanceTodayAll.length > 0 ? Math.round((presentTodayAll / attendanceTodayAll.length) * 100) : null;

    const higherEdSummary =
      sector === 'HIGHER_EDUCATION'
        ? {
            campusesCount: ((db as any).campuses || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId)).length,
            facultiesCount: ((db as any).faculties || []).filter((f: any) => belongsToTenant(f.schoolId, schoolId)).length,
            departmentsCount: ((db as any).academicDepartments || []).filter((d: any) => belongsToTenant(d.schoolId, schoolId)).length,
            programmesCount: ((db as any).academicProgrammes || []).filter((p: any) => belongsToTenant(p.schoolId, schoolId)).length,
            coursesCount: ((db as any).courseCatalogue || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId)).length,
            courseRegistrationsCount: ((db as any).courseRegistrations || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId) && r.status !== 'Dropped').length,
            researchCount: ((db as any).researchSupervisions || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId)).length,
            internshipsCount: ((db as any).internshipPlacements || []).filter((i: any) => belongsToTenant(i.schoolId, schoolId)).length,
            workshopsCount: ((db as any).tvetWorkshops || []).filter((w: any) => belongsToTenant(w.schoolId, schoolId)).length,
          }
        : undefined;

    const campusServices = {
      enableALevelCombinations: aLevelEnabled,
      enableLibrary: tenantSettings.enableLibrary !== false,
      enableClinic: tenantSettings.enableClinic !== false,
      enableTransport: Boolean(tenantSettings.enableTransport),
      enableMarket: tenantSettings.enableMarket !== false,
      enableHostels: Boolean(tenantSettings.enableHostels),
      enableCafeteria: tenantSettings.enableCafeteria !== false,
      enableClubs: tenantSettings.enableClubs !== false,
      enableResearch: tenantSettings.enableResearch !== false,
      enableInternships: tenantSettings.enableInternships !== false,
      enableWorkshops: tenantSettings.enableWorkshops !== false,
    };

    const tenantPickups = ((db as any).guardianPickups || []).filter((p: any) => belongsToTenant(p.schoolId, schoolId));
    const tenantSickBay = ((db as any).sickBayVisits || []).filter((v: any) => belongsToTenant(v.schoolId, schoolId));
    const tenantNurseryComps = ((db as any).nurseryCompetencies || []).filter((n: any) => belongsToTenant(n.schoolId, schoolId));
    const tenantFeeAccounts = (db.studentFeeAccounts || []).filter((f: any) => belongsToTenant(f.schoolId, schoolId));
    const tenantDormitories = ((db as any).dormitories || []).filter((d: any) => belongsToTenant(d.schoolId, schoolId));
    const tenantExeatPasses = ((db as any).exeatPasses || []).filter((p: any) => belongsToTenant(p.schoolId, schoolId));
    const tenantAdmissions = (db.admissions || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
    const tenantTvetAssets = ((db as any).tvetWorkshopAssets || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
    const tenantRegistrations = ((db as any).courseRegistrations || []).filter(
      (r: any) => belongsToTenant(r.schoolId, schoolId) && r.status !== 'Dropped'
    );

    const regByStudent = new Map<string, any[]>();
    for (const r of tenantRegistrations) {
      const sid = String(r.studentId || '');
      if (!sid) continue;
      if (!regByStudent.has(sid)) regByStudent.set(sid, []);
      regByStudent.get(sid)!.push(r);
    }
    let heProbationCount = 0;
    let heRetakePendingCount = 0;
    for (const regs of regByStudent.values()) {
      const graded = regs.filter((r: any) => typeof r.gradePoint === 'number');
      const totalCredits = graded.reduce((acc: number, r: any) => acc + Number(r.creditUnits || 3), 0);
      const totalPts = graded.reduce((acc: number, r: any) => acc + Number(r.gradePoint || 0) * Number(r.creditUnits || 3), 0);
      const cgpa = totalCredits > 0 ? totalPts / totalCredits : 0;
      const retakes = regs.filter((r: any) => r.status === 'Retake' || (typeof r.score === 'number' && r.score < 50)).length;
      if (retakes > 0) heRetakePendingCount += 1;
      if (graded.length > 0 && cgpa < 2.0) heProbationCount += 1;
    }

    const sectorInsights =
      !isLearnerOrGuardian && archetype !== 'OTHER_STAFF'
        ? sector === 'PRIMARY'
          ? {
              sector: 'PRIMARY',
              subType,
              nurseryPupilsCount: schoolStudents.filter((s: any) => /baby|middle|top|nursery|kg|pre/i.test(String(s.classGrade || ''))).length,
              lowerPrimaryCount: schoolStudents.filter((s: any) => /^(p1|p2|p3|primary 1|primary 2|primary 3)\b/i.test(String(s.classGrade || '').trim())).length,
              upperPrimaryCount: schoolStudents.filter((s: any) => /^(p4|p5|p6|p7|primary 4|primary 5|primary 6|primary 7)\b/i.test(String(s.classGrade || '').trim())).length,
              totalClassesCount: schoolClassesAll.length,
              learningAreasCount: subjectsAll.length,
              rollCallTodayCount: attendanceTodayAll.length,
              rollCallRate: rollCallRateAll,
              reportCardsCount: reportCardsAll.length,
              guardianPickupsToday: tenantPickups.filter((p: any) => String(p.pickupTime || p.createdAt || '').startsWith(todayStr)).length,
              sickBayActiveCount: tenantSickBay.filter((v: any) => v.clearanceStatus === 'In Sick Bay').length,
              nurseryCompetenciesCount: tenantNurseryComps.length,
              pendingFeesCount: tenantFeeAccounts.filter((f: any) => Number(f.outstandingBalanceUGX || 0) > 0).length,
            }
          : sector === 'HIGHER_EDUCATION'
          ? {
              sector: 'HIGHER_EDUCATION',
              subType,
              ...higherEdSummary,
              totalStudentsCount: schoolStudents.length,
              creditUnitLabel: rulesConfig.creditUnitLabel || terminology.creditUnitLabel,
              minCreditsPerSemester: rulesConfig.minCreditsPerSemester,
              maxCreditsPerSemester: rulesConfig.maxCreditsPerSemester,
              intakesSummary: {
                January: tenantAdmissions.filter((a: any) => String(a.academicIntake || '').toLowerCase().includes('jan')).length,
                May: tenantAdmissions.filter((a: any) => String(a.academicIntake || '').toLowerCase().includes('may')).length,
                September: tenantAdmissions.filter((a: any) => String(a.academicIntake || '').toLowerCase().includes('sep')).length,
              },
              probationCount: heProbationCount,
              retakePendingCount: heRetakePendingCount,
              tvetAssetsCount: tenantTvetAssets.length,
              tvetSafetyCompliantCount: tenantTvetAssets.filter((a: any) => a.condition === 'Good').length,
              tvetWorkshopsCount: higherEdSummary?.workshopsCount || 0,
            }
          : {
              sector: 'SECONDARY',
              subType,
              oLevelStudentsCount: schoolStudents.filter((s: any) => /^(s1|s2|s3|s4|senior 1|senior 2|senior 3|senior 4|form [1-4])\b/i.test(String(s.classGrade || '').trim())).length,
              aLevelStudentsCount: schoolStudents.filter((s: any) => /^(s5|s6|senior 5|senior 6|form [5-6])\b/i.test(String(s.classGrade || '').trim())).length,
              aLevelCombinationsCount: ((db as any).aLevelCombinations || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId) && c.isActive !== false).length,
              aLevelEnabled: campusServices.enableALevelCombinations,
              totalClassesCount: schoolClassesAll.length,
              subjectsCount: subjectsAll.length,
              markSheetsCount: markSheetsAll.length,
              reportCardsCount: reportCardsAll.length,
              periodAttendanceRate: rollCallRateAll,
              boardingStudentsCount: schoolStudents.filter((s: any) => String(s.residenceType || '').toLowerCase() === 'boarding').length,
              dayStudentsCount: schoolStudents.filter((s: any) => String(s.residenceType || '').toLowerCase() !== 'boarding').length,
              dormitoriesCount: tenantDormitories.length,
              activeExeatPassesCount: tenantExeatPasses.filter((p: any) => ['Pending', 'Approved', 'Signed Out'].includes(p.status)).length,
            }
        : undefined;

    const basePayload: any = {
      success: true,
      schemaVersion: db.v17SchemaVersion || db.schemaVersion || '2026.17.0',
      school: {
        id: schoolId,
        schoolName,
        schoolLogo,
        academicYear,
        academicTerm,
        country: effectiveProfile?.country || 'Uganda',
        currency: effectiveProfile?.currency || 'UGX',
        educationSector: sector,
        institutionSubType: subType || preset.defaultSubType,
        academicPeriodSystem: effectiveProfile?.academicPeriodSystem || preset.defaultPeriodSystem,
        gradingModel: effectiveProfile?.gradingModel || preset.defaultGradingModel,
        creditUnitLabel: rulesConfig.creditUnitLabel || terminology.creditUnitLabel,
        supportedSectors: [sector],
        sectorLocked: tenantInst?.sectorLocked !== false,
      },
      sectorConfig: {
        sector,
        label: preset.label,
        institutionSubType: subType || preset.defaultSubType,
        academicPeriodSystem: effectiveProfile?.academicPeriodSystem || preset.defaultPeriodSystem,
        gradingModel: effectiveProfile?.gradingModel || preset.defaultGradingModel,
        higherEdRolesEnabled: Boolean(effectiveProfile?.higherEdRolesEnabled || sector === 'HIGHER_EDUCATION'),
        sectorLocked: tenantInst?.sectorLocked !== false,
      },
      terminology,
      rulesConfig,
      campusServices,
      ...(higherEdSummary ? { higherEdSummary } : {}),
      ...(sectorInsights ? { sectorInsights } : {}),
      user: {
        id: freshUser?.id || req.user?.id,
        username: freshUser?.username || req.user?.username,
        fullName: freshUser?.fullName || req.user?.fullName || freshUser?.username,
        role: userRole,
        secondaryRoles,
        normalizedRole: normRole,
        workspaceType: archetype,
        specificRoleView,
        roleBadges,
        isMultiRole: roleBadges.length > 1,
      },
      systemSummary: {
        databaseEngine: pgHealth.connected
          ? 'PostgreSQL + Local JSON + IndexedDB'
          : 'Local Atomic JSON + IndexedDB (Offline-Ready)',
        storageMode: pgHealth.connected ? 'POSTGRES_DUAL' : 'LOCAL_JSON',
        postgresConnected: pgHealth.connected,
        offlineEngine: 'IndexedDB (Dexie Offline Queue)',
        academicPeriod: `${academicTerm} · ${academicYear}`,
        canViewSystemUsers,
        ...(canViewSystemUsers ? { totalSystemUsers: tenantUsersCount } : {}),
      },
      assignedResponsibilities: isLearnerOrGuardian ? [] : staffCtx.responsibilities,
      permittedCoreOperations,
      availableServices,
      notices: activeNotices,
      regulations: activeRegulations,
      v16AcademicSummary: (() => {
        const authIds = isLearnerOrGuardian ? resolveAuthorizedStudentIdsForUser(db, schoolId, req.user) : null;
        const topics = (db.v16CurriculumTopics || []).filter((t: any) => belongsToTenant(t.schoolId, schoolId));
        const planned = topics.reduce((s: number, t: any) => s + Number(t.plannedPeriods || 0), 0);
        const covered = topics.reduce((s: number, t: any) => s + Number(t.coveredPeriods || 0), 0);
        const assignments = (db.v16Assignments || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId) && (!isLearnerOrGuardian || a.status !== 'Draft'));
        const submissions = (db.v16AssignmentSubmissions || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId) && (!authIds || authIds.has(s.studentId)));
        const alerts = (db.v16EarlyWarningAlerts || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId) && (!authIds || authIds.has(a.studentId)));
        const credentials = (db.v16Credentials || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId) && (!authIds || authIds.has(c.studentId)));
        const clearances = (db.v16GraduationClearances || []).filter((g: any) => belongsToTenant(g.schoolId, schoolId) && (!authIds || authIds.has(g.studentId)));
        return {
          syllabusCoveragePct: planned > 0 ? Math.min(100, Math.round((covered / planned) * 100)) : 0,
          activeAssignmentsCount: assignments.length,
          submissionsCount: submissions.length,
          openEarlyWarningsCount: alerts.filter((a: any) => a.resolutionStatus === 'Open' || a.resolutionStatus === 'Under Review').length,
          issuedCredentialsCount: credentials.filter((c: any) => c.status === 'Issued' || c.status === 'Verified').length,
          clearancesEvaluatedCount: clearances.length,
          pendingModerationsCount: isLearnerOrGuardian
            ? 0
            : (db.v16ResultModerations || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId) && m.status === 'Submitted For Moderation').length,
          questionBankCount: isLearnerOrGuardian
            ? 0
            : (db.v16QuestionBank || []).filter((q: any) => belongsToTenant(q.schoolId, schoolId)).length,
        };
      })(),
      kpis: [] as any[],
      pendingTasks: [] as any[],
      recentActivity: [] as any[],
    };

    // =========================================================================
    // ARCHETYPE 1: PARENT / GUARDIAN (STRICTLY LINKED CHILDREN ONLY)
    // =========================================================================
    if (archetype === 'PARENT') {
      const authorizedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
      const children = (db.students || []).filter(
        (s: any) => belongsToTenant(s.schoolId, schoolId) && (authorizedIds.has(String(s.id)) || (s.studentId && authorizedIds.has(String(s.studentId))))
      );

      const linkedChildren = children.map((child: any) => {
        const attendanceRows = (db.studentAttendance || []).filter(
          (a: any) => belongsToTenant(a.schoolId, schoolId) && (a.studentId === child.id || a.studentId === child.studentId)
        );
        const presentDays = attendanceRows.filter((a: any) => a.status === 'Present' || a.status === 'Late').length;
        const absentDays = attendanceRows.filter((a: any) => a.status === 'Absent').length;
        const attendanceRate = attendanceRows.length > 0 ? Math.round((presentDays / attendanceRows.length) * 100) : null;

        const feeAccount = (db.studentFeeAccounts || []).find(
          (f: any) => belongsToTenant(f.schoolId, schoolId) && (f.studentId === child.id || f.studentId === child.studentId)
        );
        const recentPayments = (db.paymentRecords || [])
          .filter(
            (p: any) =>
              belongsToTenant(p.schoolId, schoolId) &&
              p.ledgerScope !== 'SAAS_SUBSCRIPTION' &&
              p.ledgerScope !== 'SCHOOL_MARKET' &&
              (p.studentId === child.id || p.studentId === child.studentId)
          )
          .slice(0, 6);
        const receipts = (db.feeReceipts || [])
          .filter((r: any) => belongsToTenant(r.schoolId, schoolId) && (r.studentId === child.id || r.studentId === child.studentId))
          .slice(0, 6);
        const reportCards = (db.reportCards || [])
          .filter((rc: any) => belongsToTenant(rc.schoolId, schoolId) && (rc.studentId === child.id || rc.studentId === child.studentId))
          .slice(0, 4)
          .map((rc: any) => ({
            ...rc,
            pdfUrl: `/api/academics/report-cards/${encodeURIComponent(rc.id)}/pdf`,
          }));
        const recentResults = (db.studentMarks || [])
          .filter((m: any) => belongsToTenant(m.schoolId, schoolId) && (m.studentId === child.id || m.studentId === child.studentId))
          .slice(0, 10);

        return {
          id: child.id,
          studentId: child.studentId,
          admissionNumber: child.admissionNumber,
          fullName: child.fullName,
          classGrade: child.classGrade,
          stream: child.stream || '',
          residenceType: child.residenceType || '',
          status: child.status || 'Active',
          attendanceSummary: {
            state: attendanceRows.length > 0 ? 'AVAILABLE' : 'NOT_RECORDED',
            totalDays: attendanceRows.length,
            presentDays,
            absentDays,
            attendanceRate,
          },
          feeSummary: {
            state: feeAccount ? 'AVAILABLE' : 'NOT_RECORDED',
            totalBilledUGX: Number(feeAccount?.netBilledUGX || feeAccount?.totalBilledUGX || 0),
            totalPaidUGX: Number(feeAccount?.totalPaidUGX || 0),
            outstandingBalanceUGX: Number(feeAccount?.outstandingBalanceUGX || 0),
            status: feeAccount?.status || 'No Fee Account',
            statementPdfUrl: feeAccount ? `/api/finance/accounts/${encodeURIComponent(child.id)}/statement-pdf` : null,
            clearancePdfUrl:
              feeAccount && Number(feeAccount.outstandingBalanceUGX || 0) === 0
                ? `/api/finance/accounts/${encodeURIComponent(child.id)}/clearance-pdf`
                : null,
          },
          recentPayments,
          receipts,
          reportCards,
          recentResults,
        };
      });

      const totalBalanceUGX = linkedChildren.reduce((sum: number, c: any) => sum + Number(c.feeSummary.outstandingBalanceUGX || 0), 0);
      basePayload.linkedChildren = linkedChildren;
      basePayload.kpis = [
        { id: 'children', label: 'Linked Children', value: linkedChildren.length, format: 'number', targetView: 'parent-portal' },
        { id: 'balance', label: 'Total Fee Balance', value: totalBalanceUGX, format: 'currency', targetView: 'finance-hub' },
        { id: 'reports', label: 'Report Cards Ready', value: linkedChildren.reduce((s: number, c: any) => s + c.reportCards.length, 0), format: 'number', targetView: 'report-cards' },
        { id: 'notices', label: 'School Notices', value: activeNotices.length, format: 'number', targetView: 'communication-dashboards' },
      ];
      return res.json(basePayload);
    }

    // =========================================================================
    // ARCHETYPE 2: STUDENT (STRICTLY OWN RECORDS ONLY)
    // =========================================================================
    if (archetype === 'STUDENT') {
      const authorizedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
      const me = (db.students || []).find(
        (s: any) => belongsToTenant(s.schoolId, schoolId) && (authorizedIds.has(String(s.id)) || (s.studentId && authorizedIds.has(String(s.studentId))))
      ) || null;

      const subjects = me
        ? (db.subjectEnrolments || []).filter(
            (e: any) => belongsToTenant(e.schoolId, schoolId) && e.isActive !== false && (e.studentId === me.id || e.studentId === me.studentId)
          )
        : [];
      const attendanceRows = me
        ? (db.studentAttendance || []).filter(
            (a: any) => belongsToTenant(a.schoolId, schoolId) && (a.studentId === me.id || a.studentId === me.studentId)
          )
        : [];
      const presentDays = attendanceRows.filter((a: any) => a.status === 'Present' || a.status === 'Late').length;
      const attendanceRate = attendanceRows.length > 0 ? Math.round((presentDays / attendanceRows.length) * 100) : null;
      const ownMarks = me
        ? (db.studentMarks || []).filter(
            (m: any) => belongsToTenant(m.schoolId, schoolId) && (m.studentId === me.id || m.studentId === me.studentId)
          ).slice(0, 12)
        : [];
      const ownReportCards = me
        ? (db.reportCards || []).filter(
            (rc: any) => belongsToTenant(rc.schoolId, schoolId) && (rc.studentId === me.id || rc.studentId === me.studentId)
          )
        : [];
      const timetable = me
        ? (db.timetableSlots || []).filter(
            (ts: any) => belongsToTenant(ts.schoolId, schoolId) && ts.classGrade === me.classGrade && (!me.stream || !ts.stream || ts.stream === me.stream)
          )
        : [];

      const courseRegs = me && sector === 'HIGHER_EDUCATION'
        ? ((db as any).courseRegistrations || []).filter(
            (cr: any) => belongsToTenant(cr.schoolId, schoolId) && (cr.studentId === me.id || cr.studentId === me.studentId)
          )
        : [];
      const completedCourseRegs = courseRegs.filter((cr: any) => cr.status === 'Completed' && typeof cr.gradePoint === 'number');
      const totalCreditsAttempted = courseRegs.filter((cr: any) => cr.status !== 'Dropped').reduce((s: number, cr: any) => s + Number(cr.creditUnits || 0), 0);
      const earnedCredits = completedCourseRegs.filter((cr: any) => cr.passed).reduce((s: number, cr: any) => s + Number(cr.creditUnits || 0), 0);
      const cgpa = completedCourseRegs.length > 0
        ? Number((completedCourseRegs.reduce((s: number, cr: any) => s + Number(cr.gradePoint || 0) * Number(cr.creditUnits || 1), 0) / Math.max(1, completedCourseRegs.reduce((s: number, cr: any) => s + Number(cr.creditUnits || 1), 0))).toFixed(2))
        : 0;

      basePayload.studentProfile = {
        profile: me,
        subjects,
        courseRegistrations: courseRegs,
        degreeAuditSummary: sector === 'HIGHER_EDUCATION' ? {
          programmeName: me?.programmeName || 'General Programme',
          totalCreditsAttempted,
          earnedCredits,
          cgpa,
          minCreditsPerSemester: rulesConfig.minCreditsPerSemester,
          maxCreditsPerSemester: rulesConfig.maxCreditsPerSemester,
        } : undefined,
        attendanceSummary: {
          state: attendanceRows.length > 0 ? 'AVAILABLE' : 'NOT_RECORDED',
          totalDays: attendanceRows.length,
          presentDays,
          absentDays: attendanceRows.filter((a: any) => a.status === 'Absent').length,
          attendanceRate,
        },
        ownMarks,
        ownReportCards,
        timetable,
      };
      basePayload.kpis = sector === 'HIGHER_EDUCATION'
        ? [
            { id: 'programme', label: 'My Programme', value: me ? `${me.programmeName || me.classGrade}` : 'Not Linked', format: 'text', targetView: 'students' },
            { id: 'courses', label: 'Registered Courses', value: courseRegs.filter((cr: any) => cr.status !== 'Dropped').length, format: 'number', targetView: 'subject-management' },
            { id: 'credits', label: 'Credits Earned / GPA', value: `${earnedCredits} cr · CGPA ${cgpa.toFixed(2)}`, format: 'text', targetView: 'certificates-transcripts' },
            { id: 'attendance', label: 'Lecture Attendance', value: attendanceRate === null ? 'Not Recorded' : `${attendanceRate}%`, format: 'text', targetView: 'student-attendance' },
          ]
        : [
            { id: 'class', label: `My ${terminology.cohortSingular}`, value: me ? `${me.classGrade} ${me.stream || ''}`.trim() : 'Not Linked', format: 'text', targetView: 'students' },
            { id: 'subjects', label: `My ${terminology.unitPlural}`, value: subjects.length, format: 'number', targetView: 'subject-management' },
            { id: 'attendance', label: 'My Attendance', value: attendanceRate === null ? 'Not Recorded' : `${attendanceRate}%`, format: 'text', targetView: 'student-attendance' },
            { id: 'reports', label: `My ${terminology.reportLabel}s`, value: ownReportCards.length, format: 'number', targetView: 'report-cards' },
          ];
      return res.json(basePayload);
    }

    // =========================================================================
    // ARCHETYPE 3: BURSAR / ACCOUNTANT (ISOLATED FINANCE WORKSPACE)
    // =========================================================================
    if (archetype === 'BURSAR') {
      const feeAccounts = (db.studentFeeAccounts || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
      const payments = (db.paymentRecords || []).filter(
        (p: any) => belongsToTenant(p.schoolId, schoolId) && p.ledgerScope !== 'SAAS_SUBSCRIPTION'
      );
      const receipts = (db.feeReceipts || []).filter((r: any) => belongsToTenant(r.schoolId, schoolId));
      const adjustments = (db.feeAdjustments || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));

      const expectedFeesUGX = feeAccounts.reduce((s: number, a: any) => s + Number(a.netBilledUGX || a.totalBilledUGX || 0), 0);
      const moneyReceivedUGX = feeAccounts.reduce((s: number, a: any) => s + Number(a.totalPaidUGX || 0), 0);
      const outstandingFeesUGX = feeAccounts.reduce((s: number, a: any) => s + Number(a.outstandingBalanceUGX || 0), 0);
      const completedPayments = payments.filter((p: any) => p.status === 'Completed');
      const todaysCollectionsUGX = completedPayments
        .filter((p: any) => p.date === todayStr)
        .reduce((s: number, p: any) => s + Number(p.amountPaidUGX || 0), 0);
      const unverifiedCount = payments.filter((p: any) => p.status === 'Pending Verification' || p.verificationStatus === 'PENDING_VERIFICATION').length;
      const pendingReversalsCount = adjustments.filter((a: any) => a.status === 'PENDING_APPROVAL').length;
      const receiptsIssuedCount = receipts.filter((r: any) => r.status === 'ISSUED').length;

      const feeStructuresCount = (db.feeStructures || []).filter((f: any) => belongsToTenant(f.schoolId, schoolId)).length;
      const expensesList = (db.financialTransactions || []).filter(
        (e: any) => belongsToTenant(e.schoolId, schoolId) && e.ledgerScope !== 'SAAS_SUBSCRIPTION'
      );
      const totalExpenditureUGX = expensesList
        .filter((e: any) => String(e.transactionType || e.type || '').toLowerCase().includes('exp'))
        .reduce((s: number, e: any) => s + Number(e.amountUGX || e.amount || 0), 0);

      basePayload.financeSummary = {
        expectedFeesUGX,
        moneyReceivedUGX,
        outstandingFeesUGX,
        todaysCollectionsUGX,
        unverifiedTransactionsCount: unverifiedCount,
        receiptsIssuedCount,
        pendingReversalsCount,
        feeStructuresCount,
        totalExpenditureUGX,
        recentPayments: payments.slice(0, 10),
        recentReceipts: receipts.slice(0, 8),
      };

      if (specificRoleView === 'ACCOUNTANT') {
        basePayload.kpis = [
          { id: 'received', label: 'Fee Collections Ledger', value: moneyReceivedUGX, format: 'currency', targetView: 'income-expenditure' },
          { id: 'outstanding', label: 'Receivables Balance', value: outstandingFeesUGX, format: 'currency', targetView: 'financial-reports' },
          { id: 'expenditure', label: 'Recorded Expenditure', value: totalExpenditureUGX, format: 'currency', targetView: 'income-expenditure' },
          { id: 'receipts', label: 'Verified Receipts', value: receiptsIssuedCount, format: 'number', targetView: 'receipts-management' },
        ];
        basePayload.pendingTasks = [
          ...(unverifiedCount > 0 ? [{ id: 'acc-unverified', title: 'Reconcile Unverified Bank / Mobile Money Entries', count: unverifiedCount, targetView: 'finance-hub', actionLabel: 'Reconcile Entries' }] : []),
          ...(pendingReversalsCount > 0 ? [{ id: 'acc-reversals', title: 'Review Reversal & Adjustment Requests', count: pendingReversalsCount, targetView: 'finance-hub', actionLabel: 'Open Ledger' }] : []),
          { id: 'acc-reports', title: 'Prepare Financial Statements & Cashbook', count: feeStructuresCount, targetView: 'financial-reports', actionLabel: 'Open Reports' },
        ];
      } else {
        basePayload.kpis = [
          { id: 'expected', label: 'Expected Fees', value: expectedFeesUGX, format: 'currency', targetView: 'finance-hub' },
          { id: 'received', label: 'Money Received', value: moneyReceivedUGX, format: 'currency', targetView: 'finance-hub' },
          { id: 'outstanding', label: 'Outstanding Fees', value: outstandingFeesUGX, format: 'currency', targetView: 'finance-hub' },
          { id: 'today', label: "Today's Collections", value: todaysCollectionsUGX, format: 'currency', targetView: 'finance-hub' },
        ];
        basePayload.pendingTasks = [
          ...(unverifiedCount > 0 ? [{ id: 'task-unverified', title: 'Check Unverified Mobile Money / Bank Payments', count: unverifiedCount, targetView: 'finance-hub', actionLabel: 'Check Payments' }] : []),
          ...(pendingReversalsCount > 0 ? [{ id: 'task-reversals', title: 'Pending Payment Reversal Requests', count: pendingReversalsCount, targetView: 'finance-hub', actionLabel: 'View Requests' }] : []),
          { id: 'task-receipts', title: 'Receipts Issued This Term', count: receiptsIssuedCount, targetView: 'receipts-management', actionLabel: 'Open Receipts' },
        ];
      }
      return res.json(basePayload);
    }

    // =========================================================================
    // ARCHETYPE 4: OTHER STAFF (DUTY-FOCUSED, NO UNRELATED STUDENT/FINANCE DATA)
    // =========================================================================
    if (archetype === 'OTHER_STAFF') {
      basePayload.dutyProfile = {
        staffProfile: staffCtx.staffProfile,
        designation: staffCtx.staffProfile?.designation || userRole,
        department: staffCtx.staffProfile?.department || 'School Support Services',
        responsibilities: staffCtx.responsibilities,
      };
      basePayload.kpis = [
        { id: 'duties', label: 'Assigned Responsibilities', value: staffCtx.responsibilities.length, format: 'number', targetView: 'dashboard' },
        { id: 'notices', label: 'School Notices', value: activeNotices.length, format: 'number', targetView: 'communication-dashboards' },
        { id: 'rules', label: 'School Rules', value: activeRegulations.length, format: 'number', targetView: 'policy-centre' },
      ];
      return res.json(basePayload);
    }

    // =========================================================================
    // ARCHETYPES 5-9: TEACHER, CLASS TEACHER, DOS, HEADTEACHER, SCHOOL OWNER/ADMIN
    // =========================================================================
    const subjects = (db.subjects || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId) && s.isActive !== false);
    const schoolClasses = (db.schoolClasses || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
    const markSheets = (db.markSheets || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId));
    const attendanceToday = (db.studentAttendance || []).filter(
      (a: any) => belongsToTenant(a.schoolId, schoolId) && a.date === todayStr
    );
    const pendingCorrections = (db.attendanceCorrectionRequests || []).filter(
      (c: any) => belongsToTenant(c.schoolId, schoolId) && c.status === 'PENDING'
    );
    const pendingAccountRequests = (db.accountRequests || []).filter(
      (r: any) => (!r.schoolId || belongsToTenant(r.schoolId, schoolId)) && r.status === 'PENDING_APPROVAL'
    );
    const pendingAdmissions = (db.admissions || []).filter(
      (a: any) =>
        (!a.schoolId || belongsToTenant(a.schoolId, schoolId)) &&
        ['Pending', 'PENDING', 'Submitted', 'Under Review'].includes(String(a.status || ''))
    );

    if (archetype === 'REGISTRAR') {
      const guardianCount = (db.guardians || []).filter((g: any) => belongsToTenant(g.schoolId, schoolId)).length;
      const allAdmissions = (db.admissions || []).filter(
        (a: any) => !a.schoolId || belongsToTenant(a.schoolId, schoolId)
      );

      basePayload.registrarSummary = {
        totalStudents: schoolStudents.length,
        pendingAdmissionsCount: pendingAdmissions.length,
        guardianContactsCount: guardianCount,
        attendanceTodayCount: attendanceToday.length,
        totalClasses: schoolClasses.length,
        recentAdmissions: allAdmissions.slice(0, 6),
      };
      basePayload.kpis = [
        { id: 'students', label: `Registered ${terminology.learnerPlural}`, value: schoolStudents.length, format: 'number', targetView: 'students' },
        { id: 'admissions', label: sector === 'HIGHER_EDUCATION' ? 'Pending Matriculations' : 'Pending Admissions', value: pendingAdmissions.length, format: 'number', targetView: 'admissions' },
        { id: 'guardians', label: sector === 'HIGHER_EDUCATION' ? 'Sponsors & Contacts' : 'Parent Contacts', value: guardianCount, format: 'number', targetView: 'students' },
        { id: 'attendance', label: sector === 'PRIMARY' ? 'Roll Call Today' : sector === 'HIGHER_EDUCATION' ? 'Lecture Attendance Today' : 'Attendance Today', value: attendanceToday.length, format: 'number', targetView: 'student-attendance' },
      ];
      basePayload.pendingTasks = [
        { id: 'reg-add', title: `Register New ${terminology.learnerPlural} or Review Applications`, count: pendingAdmissions.length, targetView: 'admissions', actionLabel: 'Open Registration' },
        { id: 'reg-contacts', title: sector === 'HIGHER_EDUCATION' ? 'Sponsors & Next of Kin Directory' : 'Parent & Guardian Contacts Directory', count: guardianCount, targetView: 'students', actionLabel: 'View Contacts' },
        { id: 'reg-lists', title: `Download ${terminology.cohortSingular} Lists`, count: schoolClasses.length, targetView: 'class-lists-mark-sheets', actionLabel: `Open ${terminology.cohortSingular} Lists` },
        { id: 'reg-att', title: sector === 'PRIMARY' ? 'Take or Review Roll Call' : 'Take or Review Attendance', count: attendanceToday.length, targetView: 'student-attendance', actionLabel: 'Open Attendance' },
      ];
      return res.json(basePayload);
    }

    if (archetype === 'TEACHER' || archetype === 'CLASS_TEACHER') {
      const myClassesSet = new Set(staffCtx.assignedClassGrades);
      const scopedStudents = myClassesSet.size > 0
        ? schoolStudents.filter((s: any) => myClassesSet.has(s.classGrade))
        : schoolStudents;
      const myMarkSheets = markSheets.filter(
        (m: any) =>
          m.createdByUserId === freshUser?.id ||
          myClassesSet.size === 0 ||
          myClassesSet.has(m.classGrade)
      );
      const draftMarkSheets = myMarkSheets.filter((m: any) => m.status === 'Draft');
      const myTimetable = (db.timetableSlots || []).filter(
        (ts: any) =>
          belongsToTenant(ts.schoolId, schoolId) &&
          ((staffCtx.staffProfile && ts.teacherId === staffCtx.staffProfile.id) ||
            (freshUser?.fullName && ts.teacherName === freshUser.fullName))
      );

      basePayload.teachingSummary = {
        isClassTeacher: archetype === 'CLASS_TEACHER',
        classTeacherClasses: staffCtx.classTeacherClasses,
        assignedClasses: staffCtx.assignedClasses,
        assignedSubjects: staffCtx.assignedSubjects,
        responsibilities: staffCtx.responsibilities,
        myStudentsCount: scopedStudents.length,
        myMarkSheets: myMarkSheets.slice(0, 8),
        todayTimetable: myTimetable.slice(0, 8),
      };
      basePayload.kpis = [
        { id: 'classes', label: archetype === 'CLASS_TEACHER' ? `My ${terminology.cohortSingular} Register` : `My ${terminology.cohortPlural}`, value: staffCtx.assignedClasses.length || schoolClasses.length, format: 'number', targetView: 'class-lists-mark-sheets' },
        { id: 'subjects', label: `My ${terminology.unitPlural}`, value: staffCtx.assignedSubjects.length || subjects.length, format: 'number', targetView: 'subject-management' },
        { id: 'students', label: `My ${terminology.learnerPlural}`, value: scopedStudents.length, format: 'number', targetView: 'students' },
        { id: 'marks', label: 'Pending Mark Sheets', value: draftMarkSheets.length, format: 'number', targetView: 'class-lists-mark-sheets' },
      ];
      basePayload.pendingTasks = [
        { id: 'task-att', title: sector === 'PRIMARY' ? 'Take Daily Roll Call' : sector === 'HIGHER_EDUCATION' ? 'Record Lecture / Lab Attendance' : 'Take Daily Attendance', count: attendanceToday.length, targetView: 'student-attendance', actionLabel: 'Open Attendance' },
        { id: 'task-marks', title: sector === 'HIGHER_EDUCATION' ? 'Enter Coursework & Exam Marks' : 'Enter or Finish Exam Marks', count: draftMarkSheets.length, targetView: 'class-lists-mark-sheets', actionLabel: 'Enter Marks' },
      ];
      return res.json(basePayload);
    }

    if (archetype === 'DOS') {
      const submittedSheets = markSheets.filter((m: any) => m.status === 'Submitted');
      const missingMarksCount = markSheets.reduce(
        (sum: number, sheet: any) => sum + (sheet.entries || []).filter((e: any) => e.score === null || e.score === undefined).length,
        0
      );
      const combosCount = (db.aLevelCombinations || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId) && c.isActive !== false).length;
      const myDepartment = staffCtx.staffProfile?.department || '';
      const deptSubjects = myDepartment
        ? subjects.filter((s: any) => String(s.department || '').toLowerCase() === myDepartment.toLowerCase())
        : subjects;

      basePayload.academicSummary = {
        totalStudents: schoolStudents.length,
        totalClasses: schoolClasses.length,
        totalSubjects: subjects.length,
        departmentName: myDepartment || 'Academic Department',
        departmentSubjectsCount: deptSubjects.length,
        aLevelCombinationsCount: combosCount,
        submittedMarkSheetsCount: submittedSheets.length,
        missingMarksCount,
        pendingAttendanceCorrectionsCount: pendingCorrections.length,
        reportCardsCount: (db.reportCards || []).filter((rc: any) => belongsToTenant(rc.schoolId, schoolId)).length,
      };
      if (specificRoleView === 'DEPARTMENT_HEAD') {
        basePayload.kpis = [
          { id: 'dept-subjects', label: `Department ${terminology.unitPlural}`, value: deptSubjects.length, format: 'number', targetView: 'subject-management' },
          { id: 'submitted', label: 'Marks Waiting Review', value: submittedSheets.length, format: 'number', targetView: 'class-lists-mark-sheets' },
          { id: 'missing', label: 'Missing Exam Marks', value: missingMarksCount, format: 'number', targetView: 'class-lists-mark-sheets' },
          { id: 'students', label: `Enrolled ${terminology.learnerPlural}`, value: schoolStudents.length, format: 'number', targetView: 'students' },
        ];
      } else {
        basePayload.kpis = [
          { id: 'classes', label: terminology.structureLabel, value: sector === 'HIGHER_EDUCATION' ? (higherEdSummary?.programmesCount ?? schoolClasses.length) : schoolClasses.length, format: 'number', targetView: 'academic-structure' },
          { id: 'subjects', label: terminology.unitPlural, value: sector === 'HIGHER_EDUCATION' ? (higherEdSummary?.coursesCount ?? subjects.length) : subjects.length, format: 'number', targetView: 'subject-management' },
          { id: 'submitted', label: 'Marks Waiting Approval', value: submittedSheets.length, format: 'number', targetView: 'class-lists-mark-sheets' },
          { id: 'missing', label: 'Missing Exam Marks', value: missingMarksCount, format: 'number', targetView: 'class-lists-mark-sheets' },
        ];
      }
      basePayload.pendingTasks = [
        ...(submittedSheets.length > 0 ? [{ id: 'dos-marks', title: 'Approve Submitted Mark Sheets', count: submittedSheets.length, targetView: 'class-lists-mark-sheets', actionLabel: 'Review Marks' }] : []),
        ...(pendingCorrections.length > 0 ? [{ id: 'dos-att', title: 'Attendance Change Requests', count: pendingCorrections.length, targetView: 'student-attendance', actionLabel: 'Review' }] : []),
        {
          id: 'dos-reports',
          title: sector === 'HIGHER_EDUCATION' ? 'Prepare Transcripts & Degree Audits' : `Prepare ${terminology.periodSingular} ${terminology.reportLabel}s`,
          count: schoolStudents.length,
          targetView: sector === 'HIGHER_EDUCATION' ? 'certificates-transcripts' : 'report-cards',
          actionLabel: 'Open Reports',
        },
      ];
      return res.json(basePayload);
    }

    // HEADTEACHER, DEPUTY HEADTEACHER & SCHOOL OWNER / ADMIN
    const totalStaffCount = (db.staff || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId)).length;
    const presentTodayCount = attendanceToday.filter((a: any) => a.status === 'Present' || a.status === 'Late').length;
    const attendanceRateToday = attendanceToday.length > 0 ? Math.round((presentTodayCount / attendanceToday.length) * 100) : null;
    const canViewFinance = allUserRoles.some((r) => hasServerPermission(db, r, 'Financial Reporting', 'View'));

    const pendingReversals = (db.feeAdjustments || []).filter(
      (a: any) => belongsToTenant(a.schoolId, schoolId) && a.status === 'PENDING_APPROVAL'
    );
    const submittedSheets = markSheets.filter((m: any) => m.status === 'Submitted');
    const pendingLeaveCount = (db.staffLeave || []).filter(
      (l: any) => belongsToTenant(l.schoolId, schoolId) && l.status === 'Pending'
    ).length;

    let financeSummary: any = undefined;
    if (canViewFinance) {
      const accounts = (db.studentFeeAccounts || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
      financeSummary = {
        expectedFeesUGX: accounts.reduce((s: number, a: any) => s + Number(a.netBilledUGX || a.totalBilledUGX || 0), 0),
        moneyReceivedUGX: accounts.reduce((s: number, a: any) => s + Number(a.totalPaidUGX || 0), 0),
        outstandingFeesUGX: accounts.reduce((s: number, a: any) => s + Number(a.outstandingBalanceUGX || 0), 0),
        pendingReversalsCount: pendingReversals.length,
      };
    }

    basePayload.executiveSummary = {
      totalStudents: schoolStudents.length,
      totalStaff: totalStaffCount,
      totalSubjects: subjects.length,
      totalClasses: schoolClasses.length,
      attendanceRateToday,
      pendingAccountApprovalsCount: pendingAccountRequests.length,
      pendingAdmissionsCount: pendingAdmissions.length,
      pendingMarkSheetsCount: submittedSheets.length,
      pendingAttendanceCorrectionsCount: pendingCorrections.length,
      pendingLeaveCount,
      totalUsersCount: (db.users || []).filter((u: any) => belongsToTenant(u.schoolId, schoolId)).length,
      canViewFinance,
      financeSummary,
    };

    if (specificRoleView === 'DEPUTY_HEADTEACHER') {
      basePayload.kpis = [
        { id: 'attendance', label: 'Attendance Today', value: attendanceToday.length, format: 'number', targetView: 'student-attendance' },
        { id: 'corrections', label: 'Attendance Requests', value: pendingCorrections.length, format: 'number', targetView: 'student-attendance' },
        { id: 'staff', label: 'Teaching & Support Staff', value: totalStaffCount, format: 'number', targetView: 'staff-hr' },
        { id: 'marks', label: 'Marks Pending Review', value: submittedSheets.length, format: 'number', targetView: 'class-lists-mark-sheets' },
      ];
      basePayload.pendingTasks = [
        ...(pendingCorrections.length > 0 ? [{ id: 'dep-att', title: 'Review Attendance Change Requests', count: pendingCorrections.length, targetView: 'student-attendance', actionLabel: 'Review' }] : []),
        ...(pendingLeaveCount > 0 ? [{ id: 'dep-leave', title: 'Staff Leave Requests', count: pendingLeaveCount, targetView: 'staff-attendance-leave', actionLabel: 'Check Leave' }] : []),
        ...(submittedSheets.length > 0 ? [{ id: 'dep-marks', title: 'Submitted Exam Mark Sheets', count: submittedSheets.length, targetView: 'class-lists-mark-sheets', actionLabel: 'Review Marks' }] : []),
        ...(pendingAdmissions.length > 0 ? [{ id: 'dep-adm', title: 'Pending Student Registrations', count: pendingAdmissions.length, targetView: 'admissions', actionLabel: 'Review' }] : []),
      ];
    } else if (specificRoleView === 'ADMINISTRATOR') {
      basePayload.kpis = [
        { id: 'approvals', label: 'Pending Account Requests', value: pendingAccountRequests.length, format: 'number', targetView: 'users' },
        { id: 'users', label: `${terminology.institutionNoun} User Accounts`, value: basePayload.executiveSummary.totalUsersCount, format: 'number', targetView: 'users' },
        { id: 'students', label: `${terminology.learnerPlural} Enrolled`, value: schoolStudents.length, format: 'number', targetView: 'students' },
        { id: 'staff', label: 'Staff Records', value: totalStaffCount, format: 'number', targetView: 'staff-hr' },
      ];
      basePayload.pendingTasks = [
        ...(pendingAccountRequests.length > 0 ? [{ id: 'adm-acc', title: 'Approve New User Accounts', count: pendingAccountRequests.length, targetView: 'users', actionLabel: 'Review Accounts' }] : []),
        ...(pendingAdmissions.length > 0 ? [{ id: 'adm-stu', title: `Pending ${terminology.learnerSingular} Registrations`, count: pendingAdmissions.length, targetView: 'admissions', actionLabel: 'Review' }] : []),
        { id: 'adm-backup', title: 'Check Backup & System Health', count: 1, targetView: 'backup', actionLabel: 'Open Backup' },
      ];
    } else {
      basePayload.kpis = [
        { id: 'students', label: terminology.learnerPlural, value: schoolStudents.length, format: 'number', targetView: 'students' },
        { id: 'staff', label: `Staff & ${terminology.educatorPlural}`, value: totalStaffCount, format: 'number', targetView: 'staff-hr' },
        { id: 'attendance', label: sector === 'PRIMARY' ? 'Roll Call Recorded Today' : 'Attendance Recorded Today', value: attendanceToday.length, format: 'number', targetView: 'student-attendance' },
        canViewFinance && financeSummary
          ? { id: 'fees', label: sector === 'HIGHER_EDUCATION' ? 'Tuition Received' : 'Fees Received', value: financeSummary.moneyReceivedUGX, format: 'currency', targetView: 'finance-hub' }
          : { id: 'approvals', label: 'Pending Approvals', value: pendingAccountRequests.length + submittedSheets.length, format: 'number', targetView: 'users' },
      ];

      basePayload.pendingTasks = [
        ...(pendingAccountRequests.length > 0 ? [{ id: 'exec-acc', title: 'New Account Approval Requests', count: pendingAccountRequests.length, targetView: 'users', actionLabel: 'Review Accounts' }] : []),
        ...(pendingAdmissions.length > 0 ? [{ id: 'exec-adm', title: `Pending ${terminology.learnerSingular} Registrations`, count: pendingAdmissions.length, targetView: 'admissions', actionLabel: `Review ${terminology.learnerPlural}` }] : []),
        ...(submittedSheets.length > 0 ? [{ id: 'exec-marks', title: 'Exam Mark Sheets Waiting Approval', count: submittedSheets.length, targetView: 'class-lists-mark-sheets', actionLabel: 'Review Marks' }] : []),
        ...(canViewFinance && pendingReversals.length > 0 ? [{ id: 'exec-rev', title: 'Payment Reversal Requests', count: pendingReversals.length, targetView: 'finance-hub', actionLabel: 'Review Finance' }] : []),
      ];
    }

    basePayload.recentActivity = (db.auditLogs || [])
      .filter((a: any) => (isLegacyMainTenant && !a.schoolId) || belongsToTenant(a.schoolId, schoolId))
      .slice(0, 8)
      .map((a: any) => ({
        id: a.id,
        action: a.action,
        details: a.details,
        actor: a.username,
        timestamp: a.timestamp,
      }));

    return res.json(basePayload);
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Failed to load workspace dashboard' });
  }
});

// =========================================================================
// GET /api/workspace/multi-campus — Multi-Campus & Supported Sectors Rollup
// =========================================================================

workspaceRouter.get('/multi-campus', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const tenantInst = resolveAuthoritativeInstitution(db, schoolId);
    const sector = resolveAuthoritativeSector(db, schoolId);
    const supportedSectors: EducationSector[] = [sector];

    const activeStudents = (db.students || []).filter(
      (s: any) => belongsToTenant(s.schoolId, schoolId) && (s.status || 'Active') !== 'Graduated'
    );
    const campusesRaw = ((db as any).campuses || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
    const facultiesRaw = ((db as any).faculties || []).filter((f: any) => belongsToTenant(f.schoolId, schoolId));

    const instName = tenantInst?.schoolName || db.schoolProfile?.schoolName || 'SchoolSoul Institution';
    const instDistrict = tenantInst?.district || db.schoolProfile?.district || 'Main Campus';
    const campuses =
      campusesRaw.length > 0
        ? campusesRaw.map((c: any) => {
            const facCount = facultiesRaw.filter((f: any) => f.campusId === c.id).length;
            const campusStudents = activeStudents.filter(
              (s: any) => s.campusId === c.id || (c.isMain && !s.campusId)
            ).length;
            return {
              id: c.id,
              schoolId: c.schoolId || schoolId,
              code: c.code,
              name: c.name,
              location: c.location || instDistrict,
              isMain: Boolean(c.isMain),
              facultiesCount: facCount,
              studentsCount: campusStudents,
            };
          })
        : [
            {
              id: 'campus-primary-site',
              schoolId,
              code: 'MAIN',
              name: `${instName} — Main Campus`,
              location: instDistrict || tenantInst?.physicalAddress || 'Main Site',
              isMain: true,
              facultiesCount: facultiesRaw.length,
              studentsCount: activeStudents.length,
            },
          ];

    const allSectorDefinitions = [
      {
        sector: 'PRIMARY' as EducationSector,
        label: 'Primary Education (Nursery & P1–P7)',
        enabled: sector === 'PRIMARY',
        isPrimaryActive: sector === 'PRIMARY',
        learnersCount: activeStudents.filter((s: any) =>
          /^(baby|middle|top|nursery|kg|p\.?\s*[1-7]|primary)/i.test(String(s.classGrade || '').trim())
        ).length,
      },
      {
        sector: 'SECONDARY' as EducationSector,
        label: 'Secondary Education (O-Level & A-Level)',
        enabled: sector === 'SECONDARY',
        isPrimaryActive: sector === 'SECONDARY',
        learnersCount: activeStudents.filter((s: any) =>
          /^(s\.?\s*[1-6]|senior\s*[1-6]|form\s*[1-6])/i.test(String(s.classGrade || '').trim())
        ).length,
      },
      {
        sector: 'HIGHER_EDUCATION' as EducationSector,
        label: 'Higher Education & TVET',
        enabled: sector === 'HIGHER_EDUCATION',
        isPrimaryActive: sector === 'HIGHER_EDUCATION',
        learnersCount: activeStudents.filter((s: any) =>
          /^(year|level|dip|cert|bsc|ba|tvet|semester)/i.test(String(s.classGrade || '').trim()) || Boolean(s.programmeId || s.programmeName)
        ).length,
      },
    ];
    const sectorBreakdown = allSectorDefinitions.filter((entry) => entry.sector === sector);

    res.json({
      success: true,
      schoolName: instName,
      primarySector: sector,
      supportedSectors,
      sectorLocked: tenantInst?.sectorLocked !== false,
      totalStudents: activeStudents.length,
      totalCampuses: campuses.length,
      campuses,
      sectorBreakdown,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Failed to load multi-campus overview' });
  }
});

// =========================================================================
// GET /api/search/universal — Strict Permission-Aware Universal School Search
// =========================================================================

searchRouter.get('/universal', (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const q = String(req.query.q || '').trim().toLowerCase();
    const category = String(req.query.category || 'ALL').trim().toUpperCase();

    if (!q) {
      return res.json({ success: true, query: '', total: 0, results: [] });
    }

    const tenantInst = resolveAuthoritativeInstitution(db, schoolId);
    const sector = resolveAuthoritativeSector(db, schoolId);
    const subType = resolveTenantSubType(db, schoolId, sector);
    const storedRules = Array.isArray((db as any).institutionalRulesConfig)
      ? (db as any).institutionalRulesConfig.find((r: any) => belongsToTenant(r.schoolId, schoolId))
      : null;
    const terminology = getSectorTerminology({ ...(tenantInst || db.schoolProfile || {}), educationSector: sector, institutionSubType: subType, sectorLocked: true } as any, db.settings);
    const aLevelAllowed =
      sector === 'SECONDARY' &&
      subType !== 'O_LEVEL' &&
      db.settings?.enableALevelCombinations !== false &&
      (storedRules ? storedRules.enableALevelCombinations !== false : true);

    const allUserRoles = getEffectiveRolesForRequest(req, db);
    const userRole = allUserRoles[0] || req.user?.role || 'Staff';
    const normRole = normalizeServerRoleName(userRole);
    const hasPerm = (mod: string, act = 'View') => allUserRoles.some((r) => hasServerPermission(db, r, mod, act));
    const hasNormRole = (...targets: string[]) => allUserRoles.some((r) => targets.includes(normalizeServerRoleName(r)));
    const isParentOrStudent = normRole === 'parent' || normRole === 'student';
    const authorizedStudentIds = isParentOrStudent ? resolveAuthorizedStudentIdsForUser(db, schoolId, req.user) : new Set<string>();

    const results: Array<{
      id: string;
      category: string;
      title: string;
      subtitle: string;
      meta?: string;
      targetView: string;
    }> = [];

    const want = (cat: string) => category === 'ALL' || category === cat;

    // 1. Students (strictly scoped)
    if (want('STUDENTS')) {
      const canViewAllStudents = !isParentOrStudent && hasPerm('Student Passport', 'View');
      if (canViewAllStudents || isParentOrStudent) {
        const studentPool = (db.students || []).filter((s: any) => {
          if (!belongsToTenant(s.schoolId, schoolId)) return false;
          if (isParentOrStudent) {
            return authorizedStudentIds.has(String(s.id)) || (s.studentId && authorizedStudentIds.has(String(s.studentId)));
          }
          return true;
        });

        for (const s of studentPool) {
          if (
            String(s.fullName || '').toLowerCase().includes(q) ||
            String(s.admissionNumber || '').toLowerCase().includes(q) ||
            String(s.studentId || '').toLowerCase().includes(q) ||
            String(s.classGrade || '').toLowerCase().includes(q)
          ) {
            results.push({
              id: s.id,
              category: terminology.learnerPlural,
              title: s.fullName,
              subtitle: `${s.classGrade || ''}${s.stream ? ` • ${s.stream}` : ''}`,
              meta: s.admissionNumber || s.studentId,
              targetView: isParentOrStudent && normRole === 'parent' ? 'parent-portal' : 'students',
            });
          }
          if (results.length >= 40) break;
        }
      }
    }

    // 2. Staff (only users permitted to view Staff HR)
    if (want('STAFF') && !isParentOrStudent && hasPerm('Staff HR Management', 'View')) {
      for (const st of db.staff || []) {
        if (!belongsToTenant(st.schoolId, schoolId)) continue;
        if (
          String(st.fullName || '').toLowerCase().includes(q) ||
          String(st.designation || '').toLowerCase().includes(q) ||
          String(st.department || '').toLowerCase().includes(q) ||
          String(st.staffNumber || '').toLowerCase().includes(q)
        ) {
          results.push({
            id: st.id,
            category: 'Staff',
            title: st.fullName,
            subtitle: `${st.designation || 'Staff'} • ${st.department || 'General'}`,
            meta: st.staffNumber,
            targetView: 'staff-hr',
          });
        }
      }
    }

    // 2b. Parent / Guardian Contacts (for permitted staff only)
    if ((want('PARENTS') || want('GUARDIANS')) && !isParentOrStudent && hasPerm('Student Passport', 'View')) {
      for (const g of db.guardians || []) {
        if (!belongsToTenant(g.schoolId, schoolId)) continue;
        if (
          String(g.fullName || '').toLowerCase().includes(q) ||
          String(g.phoneNumber || g.phone || '').toLowerCase().includes(q) ||
          String(g.email || '').toLowerCase().includes(q)
        ) {
          results.push({
            id: g.id,
            category: 'Parent Contacts',
            title: g.fullName,
            subtitle: `${g.relationship || 'Guardian'} • ${g.phoneNumber || g.phone || 'No phone'}`,
            meta: g.email || undefined,
            targetView: 'students',
          });
        }
      }
    }

    // 3. Classes and Streams
    if (want('CLASSES') && (isParentOrStudent || hasPerm('Academic Structure', 'View') || hasNormRole('teacher', 'class teacher'))) {
      for (const cls of db.schoolClasses || []) {
        if (!belongsToTenant(cls.schoolId, schoolId)) continue;
        if (
          String(cls.className || '').toLowerCase().includes(q) ||
          String(cls.classCode || '').toLowerCase().includes(q) ||
          String(cls.level || '').toLowerCase().includes(q)
        ) {
          results.push({
            id: cls.id,
            category: 'Classes',
            title: cls.className,
            subtitle: `${cls.level || 'Class'} • Streams: ${(cls.streams || []).join(', ') || 'Main'}`,
            meta: cls.classCode,
            targetView: 'academic-structure',
          });
        }
      }
    }

    // 4. Subjects, Course Catalogue, Programmes & A-Level Combinations (Strictly sector-isolated)
    if (want('SUBJECTS') && (isParentOrStudent || hasPerm('Subject Management', 'View'))) {
      for (const sub of db.subjects || []) {
        if (!belongsToTenant(sub.schoolId, schoolId) || sub.isActive === false) continue;
        if (
          String(sub.subjectName || sub.name || '').toLowerCase().includes(q) ||
          String(sub.subjectCode || sub.code || '').toLowerCase().includes(q) ||
          String(sub.department || '').toLowerCase().includes(q)
        ) {
          results.push({
            id: sub.id,
            category: terminology.unitPlural,
            title: sub.subjectName || sub.name,
            subtitle: `${sub.department || 'Academics'} • ${sub.classification || 'Core'}`,
            meta: sub.subjectCode || sub.code,
            targetView: 'subject-management',
          });
        }
      }
      if (sector === 'HIGHER_EDUCATION') {
        for (const crs of (db as any).courseCatalogue || []) {
          if (!belongsToTenant(crs.schoolId, schoolId)) continue;
          if (
            String(crs.courseTitle || '').toLowerCase().includes(q) ||
            String(crs.courseCode || '').toLowerCase().includes(q) ||
            String(crs.programmeName || '').toLowerCase().includes(q)
          ) {
            results.push({
              id: crs.id,
              category: 'Courses',
              title: `${crs.courseCode} — ${crs.courseTitle}`,
              subtitle: `${crs.programmeName || 'Higher Ed Course'} • ${crs.studyLevel || ''}`,
              meta: `${crs.creditUnits} ${terminology.creditUnitLabel}`,
              targetView: 'subject-management',
            });
          }
        }
      }
    }

    if (sector === 'HIGHER_EDUCATION' && want('CLASSES') && (isParentOrStudent || hasPerm('Academic Structure', 'View'))) {
      for (const prog of (db as any).academicProgrammes || []) {
        if (!belongsToTenant(prog.schoolId, schoolId)) continue;
        if (
          String(prog.programmeName || '').toLowerCase().includes(q) ||
          String(prog.programmeCode || '').toLowerCase().includes(q) ||
          String(prog.facultyName || '').toLowerCase().includes(q)
        ) {
          results.push({
            id: prog.id,
            category: 'Programmes',
            title: `${prog.programmeCode} — ${prog.programmeName}`,
            subtitle: `${prog.awardLevel || 'Programme'} • ${prog.facultyName || ''}`,
            meta: `${prog.totalCreditsRequired || 120} ${terminology.creditUnitLabel}`,
            targetView: 'academic-structure',
          });
        }
      }
    }

    if (aLevelAllowed && want('SUBJECTS') && !isParentOrStudent && hasPerm('A-Level Combinations', 'View')) {
      for (const combo of (db as any).aLevelCombinations || []) {
        if (!belongsToTenant(combo.schoolId, schoolId) || combo.isActive === false) continue;
        if (
          String(combo.combinationCode || '').toLowerCase().includes(q) ||
          String(combo.combinationName || '').toLowerCase().includes(q)
        ) {
          results.push({
            id: combo.id,
            category: 'Combinations',
            title: `${combo.combinationCode} — ${combo.combinationName}`,
            subtitle: `${combo.track || 'A-Level'} • ${Array.isArray(combo.principalSubjects) ? combo.principalSubjects.join(', ') : ''}`,
            meta: 'A-Level',
            targetView: 'a-level-combinations',
          });
        }
      }
    }

    // 5. Receipts & Payments (Strictly Finance roles OR own/linked-child Parent/Student)
    const canViewReceiptsAll = !isParentOrStudent && hasPerm('Receipt Engine', 'View');
    if (want('RECEIPTS') && (canViewReceiptsAll || isParentOrStudent)) {
      for (const r of db.feeReceipts || []) {
        if (!belongsToTenant(r.schoolId, schoolId)) continue;
        if (isParentOrStudent && !authorizedStudentIds.has(String(r.studentId))) continue;
        if (
          String(r.receiptNumber || '').toLowerCase().includes(q) ||
          String(r.studentName || '').toLowerCase().includes(q) ||
          String(r.verificationCode || '').toLowerCase().includes(q) ||
          String(r.transactionReference || '').toLowerCase().includes(q)
        ) {
          results.push({
            id: r.id,
            category: 'Receipts',
            title: `${r.receiptNumber} — ${r.studentName}`,
            subtitle: `UGX ${Number(r.amountPaidUGX || 0).toLocaleString()} • ${r.paymentMethod}`,
            meta: r.status,
            targetView: 'receipts-management',
          });
        }
      }
    }

    const canViewPaymentsAll = !isParentOrStudent && hasPerm('Payment Engine', 'View');
    if (want('PAYMENTS') && (canViewPaymentsAll || isParentOrStudent)) {
      for (const p of db.paymentRecords || []) {
        if (!belongsToTenant(p.schoolId, schoolId) || p.ledgerScope === 'SAAS_SUBSCRIPTION') continue;
        if (isParentOrStudent && !authorizedStudentIds.has(String(p.studentId))) continue;
        if (
          String(p.studentName || '').toLowerCase().includes(q) ||
          String(p.transactionReference || '').toLowerCase().includes(q) ||
          String(p.receiptNumber || '').toLowerCase().includes(q) ||
          String(p.paymentMethod || '').toLowerCase().includes(q)
        ) {
          results.push({
            id: p.id,
            category: 'Payments',
            title: `${p.studentName || 'Payment'} — UGX ${Number(p.amountPaidUGX || 0).toLocaleString()}`,
            subtitle: `${p.paymentMethod} • ${p.date}`,
            meta: p.status,
            targetView: 'finance-hub',
          });
        }
      }
    }

    // 6. Reports & Report Cards
    const canViewReportsAll = !isParentOrStudent && hasPerm('Report Card Engine', 'View');
    if (want('REPORTS') && (canViewReportsAll || isParentOrStudent)) {
      for (const rc of db.reportCards || []) {
        if (!belongsToTenant(rc.schoolId, schoolId)) continue;
        if (isParentOrStudent && !authorizedStudentIds.has(String(rc.studentId))) continue;
        if (
          String(rc.studentName || '').toLowerCase().includes(q) ||
          String(rc.classGrade || '').toLowerCase().includes(q) ||
          String(rc.term || '').toLowerCase().includes(q)
        ) {
          results.push({
            id: rc.id,
            category: 'Reports',
            title: `${rc.studentName} ${terminology.reportLabel}`,
            subtitle: `${rc.classGrade} • ${rc.term} ${rc.academicYear} (Avg: ${rc.averageScore}%)`,
            meta: rc.overallGrade,
            targetView: sector === 'HIGHER_EDUCATION' ? 'certificates-transcripts' : 'report-cards',
          });
        }
      }
    }

    // 7. Academic Records (Mark sheets for academic roles + School Rules for all)
    if (want('RECORDS')) {
      if (!isParentOrStudent && hasPerm('Mark Sheets & Results', 'View')) {
        for (const ms of db.markSheets || []) {
          if (!belongsToTenant(ms.schoolId, schoolId)) continue;
          if (
            String(ms.examTitle || '').toLowerCase().includes(q) ||
            String(ms.subjectName || '').toLowerCase().includes(q) ||
            String(ms.classGrade || '').toLowerCase().includes(q)
          ) {
            results.push({
              id: ms.id,
              category: 'Records',
              title: `${ms.examTitle} — ${ms.subjectName}`,
              subtitle: `${ms.classGrade} • ${ms.term} ${ms.academicYear}`,
              meta: ms.status,
              targetView: 'class-lists-mark-sheets',
            });
          }
        }
      }

      for (const reg of db.schoolRegulations || []) {
        if (!belongsToTenant(reg.schoolId, schoolId) || reg.status !== 'Published') continue;
        if (
          String(reg.title || '').toLowerCase().includes(q) ||
          String(reg.category || '').toLowerCase().includes(q)
        ) {
          results.push({
            id: reg.id,
            category: 'Rules & Notices',
            title: reg.title,
            subtitle: reg.category || 'School Rule',
            meta: 'Published',
            targetView: 'policy-centre',
          });
        }
      }
    }

    res.json({
      success: true,
      query: req.query.q,
      total: results.length,
      results: results.slice(0, 30),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Search failed' });
  }
});
