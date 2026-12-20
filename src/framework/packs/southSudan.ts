// ============================================================================
// COUNTRY EDUCATION PACK: SOUTH SUDAN (SS)
// Ministry of General Education and Instruction (MoGEI)
// ============================================================================

import { CountryEducationFramework } from '../types';

export const southSudanFrameworkPack: CountryEducationFramework = {
  countryCode: 'SS',
  countryName: 'South Sudan',
  officialFlagEmoji: '🇸🇸',
  nationalEducationAuthority: 'Ministry of General Education and Instruction (MoGEI) / NEC',
  defaultLanguage: 'English',
  supportedLanguages: [
    { code: 'en', name: 'English', isOfficial: true },
    { code: 'ar', name: 'Arabic (Juba / Standard)', isOfficial: false },
    { code: 'sw', name: 'Kiswahili', isOfficial: false },
  ],
  timeZone: 'Africa/Juba',
  currency: {
    code: 'SSP',
    symbol: 'SSP',
    name: 'South Sudanese Pound',
    decimals: 2,
    formatPattern: '#,##0.00',
    symbolPosition: 'PREFIX',
  },
  calendar: {
    periodType: 'TERMS_3',
    termsCount: 3,
    academicYearStartMonth: 'January',
    academicYearFormat: 'SINGLE_YEAR',
    defaultHolidaysWeeks: 6,
    terms: [
      { termNumber: 1, name: 'Term 1', defaultStartMonth: 'February', defaultEndMonth: 'May', weeksDuration: 13 },
      { termNumber: 2, name: 'Term 2', defaultStartMonth: 'May', defaultEndMonth: 'August', weeksDuration: 13 },
      { termNumber: 3, name: 'Term 3', defaultStartMonth: 'September', defaultEndMonth: 'December', weeksDuration: 13 },
    ],
  },
  educationLevels: [
    {
      id: 'ss-primary',
      levelKey: 'PRIMARY',
      displayName: 'Primary Education (P1 – P8, CPE)',
      typicalAgeRange: '6 - 13 Years',
      sortOrder: 1,
      grades: [
        { gradeKey: 'P1', displayName: 'Primary 1', code: 'P1', standardAge: 6 },
        { gradeKey: 'P5', displayName: 'Primary 5', code: 'P5', standardAge: 10 },
        { gradeKey: 'P8', displayName: 'Primary 8 (CPE Candidate)', code: 'P8', standardAge: 13 },
      ],
    },
    {
      id: 'ss-secondary',
      levelKey: 'SECONDARY',
      displayName: 'Secondary Education (S1 – S4, CSE)',
      typicalAgeRange: '14 - 17 Years',
      sortOrder: 2,
      grades: [
        { gradeKey: 'S1', displayName: 'Senior 1', code: 'S1', standardAge: 14 },
        { gradeKey: 'S2', displayName: 'Senior 2', code: 'S2', standardAge: 15 },
        { gradeKey: 'S3', displayName: 'Senior 3', code: 'S3', standardAge: 16 },
        { gradeKey: 'S4', displayName: 'Senior 4 (CSE Candidate)', code: 'S4', standardAge: 17 },
      ],
    },
    {
      id: 'ss-he-tvet',
      levelKey: 'HIGHER_EDUCATION',
      displayName: 'Higher Education & TVET',
      typicalAgeRange: '18+ Years',
      sortOrder: 3,
      grades: [
        { gradeKey: 'Y1', displayName: 'Year 1 Certificate / Degree', code: 'Y1', standardAge: 18 },
        { gradeKey: 'Y2', displayName: 'Year 2 Diploma / Degree', code: 'Y2', standardAge: 19 },
      ],
    },
  ],
  availableCurricula: [
    {
      id: 'ss-mogei-curriculum',
      code: 'SS-MOGEI-CBC',
      name: 'South Sudan National Curriculum (MoGEI)',
      countryCode: 'SS',
      type: 'COMPETENCY_BASED',
      authority: 'MoGEI Directorate of Curriculum Development (Requires Local Confirmation)',
      description: '8-4-4 primary (P1–P8) and secondary (S1–S4) structure leading to Certificate of Primary Education (CPE) and Certificate of Secondary Education (CSE).',
      isNationalStandard: true,
      version: '2026.1-config',
      effectiveYear: 2026,
      applicableLevels: ['ss-primary', 'ss-secondary'],
      subjects: [
        { code: 'ENG', name: 'English Language', category: 'Core', isCompulsory: true },
        { code: 'MTH', name: 'Mathematics', category: 'Core', isCompulsory: true },
        { code: 'SCI', name: 'Science', category: 'Core', isCompulsory: true },
        { code: 'SST', name: 'Social Studies & Citizenship', category: 'Core', isCompulsory: true },
        { code: 'CRE', name: 'Christian / Islamic Religious Education', category: 'Elective', isCompulsory: false },
      ],
    },
  ],
  gradingSystems: [
    {
      id: 'ss-cse-percentage',
      name: 'South Sudan CPE / CSE Grading Model',
      scaleType: 'LETTER_GRADES_5',
      description: 'Standard percentage grading aligned to East African and NEC examinations (requires institutional verification).',
      continuousAssessmentWeightPercent: 30,
      examinationWeightPercent: 70,
      supportsRubrics: true,
      scales: [
        { grade: 'A', minPercentage: 80, maxPercentage: 100, points: 5, descriptor: 'Distinction', classification: 'Distinction', isPassingGrade: true },
        { grade: 'B', minPercentage: 70, maxPercentage: 79, points: 4, descriptor: 'Credit', classification: 'Credit', isPassingGrade: true },
        { grade: 'C', minPercentage: 55, maxPercentage: 69, points: 3, descriptor: 'Average / Pass', classification: 'Pass', isPassingGrade: true },
        { grade: 'D', minPercentage: 45, maxPercentage: 54, points: 2, descriptor: 'Marginal Pass', classification: 'Pass', isPassingGrade: true },
        { grade: 'F', minPercentage: 0, maxPercentage: 44, points: 0, descriptor: 'Fail', classification: 'Fail', isPassingGrade: false },
      ],
    },
  ],
  terminology: {
    subjectLabel: 'Subject',
    subjectsLabelPlural: 'Subjects',
    gradeLabel: 'Class',
    termLabel: 'Term',
    headOfSchoolLabel: 'Headteacher / Principal',
    deputyHeadLabel: 'Deputy Headteacher',
    directorOfStudiesLabel: 'Director of Studies',
    reportCardLabel: 'Terminal Report Card',
    nationalExamLabel: 'CPE / CSE Examination',
    bursarLabel: 'Bursar',
  },
  paymentGateways: [
    {
      providerId: 'ss-bank-cash',
      displayName: 'Bank Deposit / Cash Verification (Provider Unconfigured)',
      type: 'CARD_BANK',
      isPopularInCountry: true,
      supportedMethods: ['Bank Slip', 'Cash Desk'],
      integrationStatus: 'AVAILABLE',
      currencyCode: 'SSP',
    },
  ],
  governmentReporting: [
    {
      adapterId: 'ss-mogei-sams',
      systemName: 'South Sudan SAMS / MoGEI Reporting (Export Adapter)',
      authorityName: 'MoGEI South Sudan',
      supportedFormats: ['JSON', 'CSV'],
      samplePayloadSummary: 'Pupil enrollment and teacher census schema for manual MoGEI portal upload.',
      complianceVersion: 'SS-SAMS-2026.1-UNVERIFIED',
    },
  ],
  dataPrivacyPolicy: {
    legislationName: 'MoGEI Student Data Confidentiality Policy (Requires Regulatory Confirmation)',
    dataResidencyDefaultRegion: 'Africa-East (EAC)',
    parentalConsentAgeThreshold: 18,
    dataRetentionYears: 7,
    allowCrossBorderAnonymizedData: false,
    studentPIIRestrictionLevel: 'STRICT',
  },
  packageVersion: '2026.19.0-config',
  lastUpdated: '2026-12-18',
};
