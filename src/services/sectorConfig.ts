import type {
  EducationSector,
  InstitutionSubType,
  GradingModelType,
  AcademicPeriodSystem,
  AcademicRulesConfig,
  SchoolProfile,
  SectorModuleAvailabilityMatrix,
} from '../types';

export function normalizeEducationSector(raw?: string | null): EducationSector {
  const val = String(raw || '').trim().toUpperCase();
  if (val === 'PRIMARY' || val === 'NURSERY' || val === 'NURSERY_PRIMARY') {
    return 'PRIMARY';
  }
  if (
    val === 'HIGHER_EDUCATION' ||
    val === 'HIGHER_EDUCATION_TVET' ||
    val === 'HIGHER_ED' ||
    val === 'TVET' ||
    val === 'UNIVERSITY' ||
    val === 'COLLEGE'
  ) {
    return 'HIGHER_EDUCATION';
  }
  return 'SECONDARY';
}

export interface SectorPresetDefinition {
  sector: EducationSector;
  label: string;
  shortLabel: string;
  description: string;
  subTypes: { id: InstitutionSubType; label: string; description: string }[];
  defaultSubType: InstitutionSubType;
  defaultPeriodSystem: AcademicPeriodSystem;
  defaultGradingModel: GradingModelType;
  defaultLevels: string[];
  recommendedModules: string[];
}

export const EDUCATION_SECTOR_PRESETS: Record<EducationSector, SectorPresetDefinition> = {
  PRIMARY: {
    sector: 'PRIMARY',
    label: 'Primary Education',
    shortLabel: 'Primary & Nursery',
    description: 'Early Childhood, Nursery, Kindergarten, and Primary Schools (P1–P7 / Grades 1–6).',
    subTypes: [
      { id: 'NURSERY', label: 'Nursery / Pre-Primary', description: 'Baby, Middle & Top Class early childhood milestones' },
      { id: 'PRIMARY', label: 'Primary School', description: 'Lower & Upper Primary (P1–P7)' },
      { id: 'NURSERY_PRIMARY', label: 'Combined Nursery & Primary', description: 'Unified early years through Primary Leaving' },
    ],
    defaultSubType: 'NURSERY_PRIMARY',
    defaultPeriodSystem: 'TERMS',
    defaultGradingModel: 'PRIMARY_COMPETENCY_AND_PLE',
    defaultLevels: [
      'Baby Class',
      'Middle Class',
      'Top Class',
      'Primary 1',
      'Primary 2',
      'Primary 3',
      'Primary 4',
      'Primary 5',
      'Primary 6',
      'Primary 7',
    ],
    recommendedModules: ['students', 'admissions', 'student-attendance', 'teacher-gradebook', 'report-cards', 'parent-portal', 'finance-hub', 'policy-centre'],
  },
  SECONDARY: {
    sector: 'SECONDARY',
    label: 'Secondary Education',
    shortLabel: 'O-Level & A-Level',
    description: 'Lower Secondary (O-Level S1–S4), Upper Secondary (A-Level S5–S6), and Combined Secondary Schools.',
    subTypes: [
      { id: 'O_LEVEL', label: 'Ordinary Level (O-Level)', description: 'Lower Secondary (S1–S4 / Forms 1–4)' },
      { id: 'A_LEVEL', label: 'Advanced Level (A-Level)', description: 'Upper Secondary with Subject Combinations (S5–S6)' },
      { id: 'O_AND_A_LEVEL', label: 'Combined O-Level & A-Level', description: 'Complete Secondary S1–S6 continuum' },
    ],
    defaultSubType: 'O_AND_A_LEVEL',
    defaultPeriodSystem: 'TERMS',
    defaultGradingModel: 'UGANDA_UNEB_AND_CBC',
    defaultLevels: ['Senior 1', 'Senior 2', 'Senior 3', 'Senior 4', 'Senior 5', 'Senior 6'],
    recommendedModules: ['students', 'admissions', 'subject-management', 'a-level-combinations', 'class-lists-mark-sheets', 'assessment-exams', 'report-cards', 'finance-hub', 'policy-centre'],
  },
  HIGHER_EDUCATION: {
    sector: 'HIGHER_EDUCATION',
    label: 'Higher Education & TVET',
    shortLabel: 'University / College / TVET',
    description: 'Universities, Colleges, Technical & Vocational Institutes (TVET), and Professional Training Institutions.',
    subTypes: [
      { id: 'UNIVERSITY', label: 'University', description: 'Campuses, Faculties, Degrees, Credits, GPA/CGPA & Research' },
      { id: 'COLLEGE', label: 'Tertiary College / Institute', description: 'Diplomas, Certificates, Semesters & GPA/CGPA' },
      { id: 'TECHNICAL_VOCATIONAL', label: 'Technical & Vocational (TVET)', description: 'Trade Certifications, Competency & Industrial Training' },
      { id: 'PROFESSIONAL_TRAINING', label: 'Professional & Continuing Ed', description: 'Modular cohorts, Competency & Pass/Fail credentials' },
    ],
    defaultSubType: 'UNIVERSITY',
    defaultPeriodSystem: 'SEMESTERS',
    defaultGradingModel: 'HIGHER_ED_GPA_5_0',
    defaultLevels: [
      'Year 1 - Semester 1',
      'Year 1 - Semester 2',
      'Year 2 - Semester 1',
      'Year 2 - Semester 2',
      'Year 3 - Semester 1',
      'Year 3 - Semester 2',
      'Year 4 - Semester 1',
      'Year 4 - Semester 2',
      'Postgraduate / Masters',
    ],
    recommendedModules: ['admissions', 'students', 'academic-structure', 'subject-management', 'class-lists-mark-sheets', 'assessment-exams', 'certificates-transcripts', 'finance-hub', 'policy-centre'],
  },
};

export const DEFAULT_ACADEMIC_RULES_BY_SECTOR: Record<EducationSector, Omit<AcademicRulesConfig, 'schoolId' | 'updatedAt' | 'updatedBy'>> = {
  PRIMARY: {
    educationSector: 'PRIMARY',
    gradingModel: 'PRIMARY_COMPETENCY_AND_PLE',
    creditUnitLabel: 'CU',
    periodSystem: 'TERMS',
    passMarkPercent: 50,
    minimumAttendancePercentForExam: 75,
    promotionMinimumAveragePercent: 50,
    maxCreditsPerSemester: 0,
    minCreditsPerSemester: 0,
    graduationMinimumCredits: 0,
    probationGpaThreshold: 0,
    goodStandingGpaThreshold: 0,
    requireFeeClearanceForExams: false,
    requireFeeClearanceForTranscripts: false,
    requireFeeClearanceForReports: false,
    allowCarryoverCourses: false,
    enableResearchSupervision: false,
    enableInternshipTracking: false,
    enableTvetWorkshops: false,
    enableALevelCombinations: false,
    enableCompetencyDescriptors: true,
    gpaScaleMax: 0,
  },
  SECONDARY: {
    educationSector: 'SECONDARY',
    gradingModel: 'UGANDA_UNEB_AND_CBC',
    creditUnitLabel: 'CU',
    periodSystem: 'TERMS',
    passMarkPercent: 45,
    minimumAttendancePercentForExam: 75,
    promotionMinimumAveragePercent: 45,
    maxCreditsPerSemester: 0,
    minCreditsPerSemester: 0,
    graduationMinimumCredits: 0,
    probationGpaThreshold: 0,
    goodStandingGpaThreshold: 0,
    requireFeeClearanceForExams: false,
    requireFeeClearanceForTranscripts: true,
    requireFeeClearanceForReports: false,
    allowCarryoverCourses: false,
    enableResearchSupervision: false,
    enableInternshipTracking: false,
    enableTvetWorkshops: false,
    enableALevelCombinations: true,
    enableCompetencyDescriptors: true,
    gpaScaleMax: 0,
  },
  HIGHER_EDUCATION: {
    educationSector: 'HIGHER_EDUCATION',
    gradingModel: 'HIGHER_ED_GPA_5_0',
    creditUnitLabel: 'CU',
    periodSystem: 'SEMESTERS',
    passMarkPercent: 50,
    minimumAttendancePercentForExam: 75,
    promotionMinimumAveragePercent: 50,
    maxCreditsPerSemester: 24,
    minCreditsPerSemester: 12,
    graduationMinimumCredits: 120,
    probationGpaThreshold: 2.0,
    goodStandingGpaThreshold: 2.0,
    requireFeeClearanceForExams: true,
    requireFeeClearanceForTranscripts: true,
    requireFeeClearanceForReports: false,
    allowCarryoverCourses: true,
    enableResearchSupervision: true,
    enableInternshipTracking: true,
    enableTvetWorkshops: true,
    enableALevelCombinations: false,
    enableCompetencyDescriptors: false,
    gpaScaleMax: 5.0,
  },
};

export interface SectorTerminology {
  sector: EducationSector;
  subType: InstitutionSubType;
  institutionNoun: string;
  learnerSingular: string;
  learnerPlural: string;
  educatorSingular: string;
  educatorPlural: string;
  headNoun: string;
  cohortSingular: string;
  cohortPlural: string;
  unitSingular: string;
  unitPlural: string;
  periodSingular: string;
  periodPlural: string;
  guardianLabel: string;
  rulesPageTitle: string;
  reportLabel: string;
  structureLabel: string;
  admissionsTitle: string;
  creditUnitLabel: 'CU' | 'ECTS' | 'Credits';
  isPrimary: boolean;
  isSecondary: boolean;
  isHigherEd: boolean;
  isMultiSectorK12: boolean;
}

export function resolveInstitutionSector(
  schoolProfile?: Partial<SchoolProfile> | null,
  settings?: Record<string, any> | null
): {
  sector: EducationSector;
  subType: InstitutionSubType;
  supportedSectors: EducationSector[];
} {
  const explicitSectorRaw =
    schoolProfile?.educationSector ||
    (schoolProfile as any)?.operatingSector ||
    settings?.educationSector;
  const explicitSubType = schoolProfile?.institutionSubType || settings?.institutionSubType;
  const rawType = String(schoolProfile?.schoolType || '').toLowerCase();

  let sector: EducationSector = 'SECONDARY';
  let subType: InstitutionSubType = 'O_AND_A_LEVEL';
  let supportedSectors: EducationSector[] = [];

  if (explicitSectorRaw) {
    sector = normalizeEducationSector(String(explicitSectorRaw));
  } else if (
    rawType.includes('university') ||
    rawType.includes('college') ||
    rawType.includes('tvet') ||
    rawType.includes('tertiary') ||
    rawType.includes('vocational')
  ) {
    sector = 'HIGHER_EDUCATION';
  } else if (rawType === 'primary' || rawType.includes('nursery') || rawType.includes('kindergarten')) {
    sector = 'PRIMARY';
  } else {
    sector = 'SECONDARY';
  }

  if (explicitSubType) {
    subType = explicitSubType as InstitutionSubType;
  } else if (sector === 'HIGHER_EDUCATION') {
    if (rawType.includes('tvet') || rawType.includes('vocational')) subType = 'TECHNICAL_VOCATIONAL';
    else if (rawType.includes('college')) subType = 'COLLEGE';
    else subType = 'UNIVERSITY';
  } else if (sector === 'PRIMARY') {
    subType = rawType.includes('nursery') ? 'NURSERY_PRIMARY' : 'PRIMARY';
  } else {
    subType = 'O_AND_A_LEVEL';
  }

  if (schoolProfile?.sectorLocked) {
    supportedSectors = [sector];
  } else {
    const rawSupported = Array.isArray(schoolProfile?.supportedSectors)
      ? (schoolProfile!.supportedSectors as string[])
      : Array.isArray(settings?.supportedSectors)
      ? (settings!.supportedSectors as string[])
      : [];
    supportedSectors = rawSupported.map((s) => normalizeEducationSector(s));
    if (supportedSectors.length === 0) {
      supportedSectors = [sector];
    }
  }

  return { sector, subType, supportedSectors };
}

export function getSectorTerminology(
  schoolProfile?: Partial<SchoolProfile> | null,
  settings?: Record<string, any> | null
): SectorTerminology {
  const { sector, subType, supportedSectors } = resolveInstitutionSector(schoolProfile, settings);
  const isMultiSectorK12 =
    !schoolProfile?.sectorLocked &&
    supportedSectors.includes('PRIMARY') &&
    supportedSectors.includes('SECONDARY');
  const resolvedCreditLabel: 'CU' | 'ECTS' | 'Credits' =
    schoolProfile?.creditUnitLabel ||
    settings?.creditUnitLabel ||
    (schoolProfile?.gradingModel === 'ECTS_GRADING' ? 'ECTS' : 'CU');

  if (sector === 'PRIMARY') {
    return {
      sector,
      subType,
      institutionNoun: 'School',
      learnerSingular: 'Pupil',
      learnerPlural: 'Pupils',
      educatorSingular: 'Teacher',
      educatorPlural: 'Teachers',
      headNoun: 'Headteacher',
      cohortSingular: 'Class',
      cohortPlural: 'Classes & Streams',
      unitSingular: 'Subject',
      unitPlural: 'Subjects & Learning Areas',
      periodSingular: 'Term',
      periodPlural: 'Terms',
      guardianLabel: 'Parent / Guardian',
      rulesPageTitle: 'School Rules & Policies',
      reportLabel: 'Pupil Progress Report',
      structureLabel: 'Classes & Streams',
      admissionsTitle: 'Pupil Enrolment & Intake',
      creditUnitLabel: resolvedCreditLabel,
      isPrimary: true,
      isSecondary: false,
      isHigherEd: false,
      isMultiSectorK12,
    };
  }

  if (sector === 'HIGHER_EDUCATION') {
    const isTvet = subType === 'TECHNICAL_VOCATIONAL';
    return {
      sector,
      subType,
      institutionNoun: isTvet ? 'Institute' : subType === 'COLLEGE' ? 'College' : 'University',
      learnerSingular: isTvet ? 'Trainee' : 'Student',
      learnerPlural: isTvet ? 'Trainees' : 'Students',
      educatorSingular: isTvet ? 'Instructor' : 'Lecturer',
      educatorPlural: isTvet ? 'Instructors' : 'Lecturers & Faculty',
      headNoun: isTvet ? 'Principal' : 'Vice Chancellor',
      cohortSingular: 'Programme',
      cohortPlural: 'Faculties, Programmes & Levels',
      unitSingular: isTvet ? 'Module / Trade Unit' : 'Course Unit',
      unitPlural: isTvet ? 'Modules & Workshops' : 'Course Catalogue',
      periodSingular: 'Semester',
      periodPlural: 'Semesters',
      guardianLabel: 'Sponsor / Next of Kin',
      rulesPageTitle: isTvet ? 'Institute Rules & Governance' : 'University Rules & Academic Regulations',
      reportLabel: 'Academic Transcript & Grade Report',
      structureLabel: 'Campuses, Faculties & Programmes',
      admissionsTitle: 'Higher Education Admissions & Matriculation',
      creditUnitLabel: resolvedCreditLabel,
      isPrimary: false,
      isSecondary: false,
      isHigherEd: true,
      isMultiSectorK12: false,
    };
  }

  return {
    sector,
    subType,
    institutionNoun: 'School',
    learnerSingular: 'Student',
    learnerPlural: 'Students',
    educatorSingular: 'Teacher',
    educatorPlural: 'Teachers',
    headNoun: 'Headteacher',
    cohortSingular: 'Class',
    cohortPlural: 'Classes & Streams',
    unitSingular: 'Subject',
    unitPlural: 'Subjects',
    periodSingular: 'Term',
    periodPlural: 'Terms',
    guardianLabel: 'Parent / Guardian',
    rulesPageTitle: 'School Rules & Policies',
    reportLabel: 'Terminal Report Card',
    structureLabel: 'Classes & Streams',
    admissionsTitle: 'Student Admissions & Registration',
    creditUnitLabel: resolvedCreditLabel,
    isPrimary: false,
    isSecondary: true,
    isHigherEd: false,
    isMultiSectorK12,
  };
}

export function getDefaultClassesForSector(
  sector: EducationSector,
  subType?: InstitutionSubType,
  supportedSectors?: EducationSector[]
): string[] {
  if (supportedSectors && supportedSectors.includes('PRIMARY') && supportedSectors.includes('SECONDARY')) {
    return [...EDUCATION_SECTOR_PRESETS.PRIMARY.defaultLevels, ...EDUCATION_SECTOR_PRESETS.SECONDARY.defaultLevels];
  }
  if (sector === 'PRIMARY') {
    if (subType === 'NURSERY') return ['Baby Class', 'Middle Class', 'Top Class'];
    if (subType === 'PRIMARY') return ['Primary 1', 'Primary 2', 'Primary 3', 'Primary 4', 'Primary 5', 'Primary 6', 'Primary 7'];
    return EDUCATION_SECTOR_PRESETS.PRIMARY.defaultLevels;
  }
  if (sector === 'SECONDARY') {
    if (subType === 'O_LEVEL') return ['Senior 1', 'Senior 2', 'Senior 3', 'Senior 4'];
    if (subType === 'A_LEVEL') return ['Senior 5', 'Senior 6'];
    return EDUCATION_SECTOR_PRESETS.SECONDARY.defaultLevels;
  }
  return EDUCATION_SECTOR_PRESETS.HIGHER_EDUCATION.defaultLevels;
}

export interface ComputedSectorGrade {
  percentage: number;
  letterGrade: string;
  gradePoint: number;
  descriptor: string;
  passed: boolean;
}

export function computeSectorGrade(
  score: number,
  maxScore: number = 100,
  gradingModel: GradingModelType = 'UGANDA_UNEB_AND_CBC',
  passMarkPercent: number = 50
): ComputedSectorGrade {
  const pct = maxScore > 0 ? Math.round((Number(score) / Number(maxScore)) * 1000) / 10 : 0;

  if (gradingModel === 'PRIMARY_COMPETENCY_AND_PLE') {
    if (pct >= 80) return { percentage: pct, letterGrade: 'D1', gradePoint: 1, descriptor: 'Exceeding Expectations (Mastering)', passed: true };
    if (pct >= 70) return { percentage: pct, letterGrade: 'D2', gradePoint: 2, descriptor: 'Meeting Expectations (Strong)', passed: true };
    if (pct >= 60) return { percentage: pct, letterGrade: 'C3', gradePoint: 3, descriptor: 'Approaching Mastery', passed: true };
    if (pct >= 50) return { percentage: pct, letterGrade: 'C5', gradePoint: 5, descriptor: 'Developing Competency', passed: pct >= passMarkPercent };
    if (pct >= 40) return { percentage: pct, letterGrade: 'P7', gradePoint: 7, descriptor: 'Beginning Competency', passed: pct >= passMarkPercent };
    return { percentage: pct, letterGrade: 'F9', gradePoint: 9, descriptor: 'Needs Targeted Support', passed: false };
  }

  if (gradingModel === 'HIGHER_ED_GPA_4_0') {
    if (pct >= 85) return { percentage: pct, letterGrade: 'A', gradePoint: 4.0, descriptor: 'Distinction / Excellent', passed: true };
    if (pct >= 75) return { percentage: pct, letterGrade: 'B+', gradePoint: 3.5, descriptor: 'Very Good', passed: true };
    if (pct >= 65) return { percentage: pct, letterGrade: 'B', gradePoint: 3.0, descriptor: 'Good', passed: true };
    if (pct >= 55) return { percentage: pct, letterGrade: 'C+', gradePoint: 2.5, descriptor: 'Fair / Satisfactory', passed: true };
    if (pct >= 50) return { percentage: pct, letterGrade: 'C', gradePoint: 2.0, descriptor: 'Pass', passed: pct >= passMarkPercent };
    return { percentage: pct, letterGrade: 'F', gradePoint: 0.0, descriptor: 'Retake / Fail', passed: false };
  }

  if (gradingModel === 'HIGHER_ED_GPA_5_0') {
    if (pct >= 80) return { percentage: pct, letterGrade: 'A', gradePoint: 5.0, descriptor: 'First Class / Distinction', passed: true };
    if (pct >= 75) return { percentage: pct, letterGrade: 'B+', gradePoint: 4.5, descriptor: 'Second Upper', passed: true };
    if (pct >= 70) return { percentage: pct, letterGrade: 'B', gradePoint: 4.0, descriptor: 'Second Upper', passed: true };
    if (pct >= 65) return { percentage: pct, letterGrade: 'C+', gradePoint: 3.5, descriptor: 'Second Lower', passed: true };
    if (pct >= 60) return { percentage: pct, letterGrade: 'C', gradePoint: 3.0, descriptor: 'Second Lower', passed: true };
    if (pct >= 55) return { percentage: pct, letterGrade: 'D+', gradePoint: 2.5, descriptor: 'Pass', passed: true };
    if (pct >= 50) return { percentage: pct, letterGrade: 'D', gradePoint: 2.0, descriptor: 'Pass', passed: pct >= passMarkPercent };
    return { percentage: pct, letterGrade: 'F', gradePoint: 0.0, descriptor: 'Fail / Retake', passed: false };
  }

  if (gradingModel === 'ECTS_GRADING') {
    if (pct >= 90) return { percentage: pct, letterGrade: 'A', gradePoint: 4.0, descriptor: 'Excellent (ECTS A)', passed: true };
    if (pct >= 80) return { percentage: pct, letterGrade: 'B', gradePoint: 3.5, descriptor: 'Very Good (ECTS B)', passed: true };
    if (pct >= 70) return { percentage: pct, letterGrade: 'C', gradePoint: 3.0, descriptor: 'Good (ECTS C)', passed: true };
    if (pct >= 60) return { percentage: pct, letterGrade: 'D', gradePoint: 2.5, descriptor: 'Satisfactory (ECTS D)', passed: true };
    if (pct >= 50) return { percentage: pct, letterGrade: 'E', gradePoint: 2.0, descriptor: 'Sufficient (ECTS E)', passed: pct >= passMarkPercent };
    if (pct >= 40) return { percentage: pct, letterGrade: 'FX', gradePoint: 0.0, descriptor: 'Fail - Additional Work Required (ECTS FX)', passed: false };
    return { percentage: pct, letterGrade: 'F', gradePoint: 0.0, descriptor: 'Fail - Considerable Work Required (ECTS F)', passed: false };
  }

  if (gradingModel === 'TVET_COMPETENCY_BASED') {
    if (pct >= 80) return { percentage: pct, letterGrade: 'COMP-DIST', gradePoint: 4.0, descriptor: 'Competent with Distinction', passed: true };
    if (pct >= 65) return { percentage: pct, letterGrade: 'COMP', gradePoint: 3.0, descriptor: 'Competent (Industry Ready)', passed: true };
    if (pct >= 50) return { percentage: pct, letterGrade: 'PASS', gradePoint: 2.0, descriptor: 'Competent (Standard)', passed: pct >= passMarkPercent };
    return { percentage: pct, letterGrade: 'NYC', gradePoint: 0.0, descriptor: 'Not Yet Competent (Re-Assess)', passed: false };
  }

  if (gradingModel === 'PASS_FAIL') {
    const passed = pct >= passMarkPercent;
    return { percentage: pct, letterGrade: passed ? 'PASS' : 'FAIL', gradePoint: passed ? 1.0 : 0.0, descriptor: passed ? 'Passed' : 'Not Passed', passed };
  }

  // Default Secondary UNEB & CBC
  if (pct >= 85) return { percentage: pct, letterGrade: 'D1', gradePoint: 1, descriptor: 'Exceptional (3 - Outstanding)', passed: true };
  if (pct >= 75) return { percentage: pct, letterGrade: 'D2', gradePoint: 2, descriptor: 'Very Good (3 - Outstanding)', passed: true };
  if (pct >= 65) return { percentage: pct, letterGrade: 'C3', gradePoint: 3, descriptor: 'Good (2 - Moderate)', passed: true };
  if (pct >= 60) return { percentage: pct, letterGrade: 'C4', gradePoint: 4, descriptor: 'Fairly Good (2 - Moderate)', passed: true };
  if (pct >= 50) return { percentage: pct, letterGrade: 'C5', gradePoint: 5, descriptor: 'Satisfactory (2 - Moderate)', passed: pct >= passMarkPercent };
  if (pct >= 45) return { percentage: pct, letterGrade: 'C6', gradePoint: 6, descriptor: 'Moderate Pass', passed: pct >= passMarkPercent };
  if (pct >= 40) return { percentage: pct, letterGrade: 'P7', gradePoint: 7, descriptor: 'Basic (1 - Basic)', passed: pct >= passMarkPercent };
  if (pct >= 35) return { percentage: pct, letterGrade: 'P8', gradePoint: 8, descriptor: 'Elementary Pass', passed: pct >= passMarkPercent };
  return { percentage: pct, letterGrade: 'F9', gradePoint: 9, descriptor: 'Needs Support / Fail', passed: false };
}

export function getSectorModuleConfig(
  sector: EducationSector,
  subType?: InstitutionSubType,
  settings?: Record<string, any> | null
): SectorModuleAvailabilityMatrix {
  const normalized = normalizeEducationSector(sector);
  const resolvedSubType: InstitutionSubType =
    subType || EDUCATION_SECTOR_PRESETS[normalized].defaultSubType;

  const sharedModules = [
    'dashboard',
    'admissions',
    'students',
    'academic-structure',
    'subject-management',
    'timetable-engine',
    'class-lists-mark-sheets',
    'assessment-exams',
    'report-cards',
    'student-attendance',
    'finance-hub',
    'fee-structures',
    'student-fee-accounts',
    'payment-processing',
    'receipts-management',
    'staff-hr',
    'procurement-suppliers',
    'asset-management',
    'facilities-maintenance',
    'service-desk',
    'policy-centre',
    'safeguarding-centre',
    'governance-risk',
    'v8-intelligence-hub',
    'curriculum-intelligence',
    'question-bank-moderation',
    'progression-research',
    'graduation-clearance',
    'credential-verify',
    'backup',
    'audit',
    'settings',
    'settings-sector',
  ];

  const optionalFeatures = [
    ...(settings?.enableLibrary !== false ? ['inventory-management'] : []),
    ...(settings?.enableClinic !== false ? ['school-health-centre'] : []),
    ...(settings?.enableMarket !== false ? ['v9-student-marketplace'] : []),
    ...(settings?.enableTransport ? ['daily-operations-transport'] : []),
    ...(normalized === 'SECONDARY' && Boolean(settings?.enableHostels) ? ['boarding-dormitories'] : []),
  ];

  const externalConfigRequiredModules = [
    'sms-engine',
    'whatsapp-integration',
    'pesapal-billing',
    'mobile-money-gateway',
  ];

  const unimplementedModules: string[] = [];

  if (normalized === 'PRIMARY') {
    return {
      sector: 'PRIMARY',
      subType: resolvedSubType,
      sectorSpecificModules: [
        'nursery-competencies',
        'guardian-pickups',
        'sick-bay-welfare',
        'ple-readiness-tracking',
        'parent-portal',
        'ptm-meetings',
        'consent-forms',
      ],
      sharedModules,
      optionalFeatures,
      unimplementedModules,
      externalConfigRequiredModules,
      restrictedRoutes: ['a-level-combinations'],
    };
  }

  if (normalized === 'HIGHER_EDUCATION') {
    return {
      sector: 'HIGHER_EDUCATION',
      subType: resolvedSubType,
      sectorSpecificModules: [
        'higher-ed-campuses-faculties',
        'higher-ed-programmes-courses',
        'higher-ed-credit-registration',
        'higher-ed-gpa-cgpa',
        'higher-ed-degree-audit',
        'higher-ed-research-supervision',
        'higher-ed-internships',
        ...(resolvedSubType === 'TECHNICAL_VOCATIONAL' ? ['higher-ed-tvet-workshops'] : []),
        'certificates-transcripts',
      ],
      sharedModules,
      optionalFeatures,
      unimplementedModules,
      externalConfigRequiredModules,
      restrictedRoutes: ['a-level-combinations', 'ptm-meetings', 'consent-forms'],
    };
  }

  // SECONDARY
  const aLevelAllowed =
    resolvedSubType !== 'O_LEVEL' && settings?.enableALevelCombinations !== false;
  return {
    sector: 'SECONDARY',
    subType: resolvedSubType,
    sectorSpecificModules: [
      ...(aLevelAllowed ? ['a-level-combinations'] : []),
      'uneb-cbc-grading',
      'boarding-dormitories',
      'exeat-passes',
      'parent-portal',
      'ptm-meetings',
      'consent-forms',
    ],
    sharedModules,
    optionalFeatures,
    unimplementedModules,
    externalConfigRequiredModules,
    restrictedRoutes: aLevelAllowed ? [] : ['a-level-combinations'],
  };
}

