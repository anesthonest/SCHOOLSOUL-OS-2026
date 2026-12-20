// ============================================================================
// COUNTRY EDUCATION PACK: ETHIOPIA (ET)
// Ministry of Education (MoE Ethiopia) / EAES
// ============================================================================

import { CountryEducationFramework } from '../types';

export const ethiopiaFrameworkPack: CountryEducationFramework = {
  countryCode: 'ET',
  countryName: 'Ethiopia',
  officialFlagEmoji: '🇪🇹',
  nationalEducationAuthority: 'Ministry of Education Ethiopia (MoE) & EAES',
  defaultLanguage: 'English',
  supportedLanguages: [
    { code: 'en', name: 'English', isOfficial: true },
    { code: 'am', name: 'Amharic (አማርኛ)', isOfficial: true },
    { code: 'om', name: 'Afan Oromo', isOfficial: false },
    { code: 'ar', name: 'Arabic', isOfficial: false },
  ],
  timeZone: 'Africa/Addis_Ababa',
  currency: {
    code: 'ETB',
    symbol: 'Br',
    name: 'Ethiopian Birr',
    decimals: 2,
    formatPattern: '#,##0.00',
    symbolPosition: 'PREFIX',
  },
  calendar: {
    periodType: 'SEMESTERS_2',
    termsCount: 2,
    academicYearStartMonth: 'September',
    academicYearFormat: 'SPLIT_YEAR',
    defaultHolidaysWeeks: 8,
    terms: [
      { termNumber: 1, name: 'Semester I', defaultStartMonth: 'September', defaultEndMonth: 'January', weeksDuration: 18 },
      { termNumber: 2, name: 'Semester II', defaultStartMonth: 'February', defaultEndMonth: 'June', weeksDuration: 18 },
    ],
  },
  educationLevels: [
    {
      id: 'et-primary',
      levelKey: 'PRIMARY',
      displayName: 'Primary School (Grades 1 – 6)',
      typicalAgeRange: '7 - 12 Years',
      sortOrder: 1,
      grades: [
        { gradeKey: 'G1', displayName: 'Grade 1', code: 'G1', standardAge: 7 },
        { gradeKey: 'G4', displayName: 'Grade 4', code: 'G4', standardAge: 10 },
        { gradeKey: 'G6', displayName: 'Grade 6 (Regional Exam)', code: 'G6', standardAge: 12 },
      ],
    },
    {
      id: 'et-middle-secondary',
      levelKey: 'SECONDARY',
      displayName: 'Middle & Secondary School (Grades 7 – 12, ESLCE)',
      typicalAgeRange: '13 - 18 Years',
      sortOrder: 2,
      grades: [
        { gradeKey: 'G7', displayName: 'Grade 7 (Middle)', code: 'G7', standardAge: 13 },
        { gradeKey: 'G8', displayName: 'Grade 8 (Regional Exam)', code: 'G8', standardAge: 14 },
        { gradeKey: 'G10', displayName: 'Grade 10', code: 'G10', standardAge: 16 },
        { gradeKey: 'G12', displayName: 'Grade 12 (University Entrance ESLCE)', code: 'G12', standardAge: 18 },
      ],
    },
    {
      id: 'et-he-tvet',
      levelKey: 'HIGHER_EDUCATION',
      displayName: 'Higher Education & TVET Levels I–V',
      typicalAgeRange: '18+ Years',
      sortOrder: 3,
      grades: [
        { gradeKey: 'FRESHMAN', displayName: 'Freshman Year 1', code: 'Y1', standardAge: 18 },
        { gradeKey: 'DEGREE', displayName: 'Undergraduate / TVET Level IV-V', code: 'Y3', standardAge: 21 },
      ],
    },
  ],
  availableCurricula: [
    {
      id: 'et-moe-general-2023',
      code: 'ET-MOE-6-2-4',
      name: 'Ethiopia MoE General Education Framework (6-2-4)',
      countryCode: 'ET',
      type: 'STANDARDS_BASED',
      authority: 'Ministry of Education Ethiopia (Requires Regional Bureau Confirmation)',
      description: '6-year primary, 2-year middle, and 4-year secondary curriculum plus TVET Occupational Standards and University ECTS/4.0 GPA.',
      isNationalStandard: true,
      version: '2026.1-config',
      effectiveYear: 2026,
      applicableLevels: ['et-primary', 'et-middle-secondary'],
      subjects: [
        { code: 'ENG', name: 'English', category: 'Core', isCompulsory: true },
        { code: 'MTH', name: 'Mathematics', category: 'Core', isCompulsory: true },
        { code: 'PHY', name: 'Physics', category: 'Core', isCompulsory: true },
        { code: 'CHM', name: 'Chemistry', category: 'Core', isCompulsory: true },
        { code: 'BIO', name: 'Biology', category: 'Core', isCompulsory: true },
        { code: 'CIT', name: 'Citizenship & Moral Education', category: 'Core', isCompulsory: true },
      ],
    },
  ],
  gradingSystems: [
    {
      id: 'et-moe-percent-gpa',
      name: 'Ethiopia MoE School Percentage & 4.0 University GPA',
      scaleType: 'GPA_4_POINT',
      description: 'Supports percentage grading (K-12) and 4.0 cumulative GPA for higher education.',
      continuousAssessmentWeightPercent: 50,
      examinationWeightPercent: 50,
      supportsRubrics: true,
      scales: [
        { grade: 'A (85–100%)', minPercentage: 85, maxPercentage: 100, points: 4.0, descriptor: 'Excellent', classification: 'Distinction', isPassingGrade: true },
        { grade: 'B (70–84%)', minPercentage: 70, maxPercentage: 84, points: 3.0, descriptor: 'Very Good / Good', classification: 'Credit', isPassingGrade: true },
        { grade: 'C (50–69%)', minPercentage: 50, maxPercentage: 69, points: 2.0, descriptor: 'Satisfactory', classification: 'Pass', isPassingGrade: true },
        { grade: 'F (<50%)', minPercentage: 0, maxPercentage: 49, points: 0.0, descriptor: 'Fail', classification: 'Fail', isPassingGrade: false },
      ],
    },
  ],
  terminology: {
    subjectLabel: 'Subject',
    subjectsLabelPlural: 'Subjects',
    gradeLabel: 'Grade',
    termLabel: 'Semester',
    headOfSchoolLabel: 'School Director / Principal',
    deputyHeadLabel: 'Vice Director',
    directorOfStudiesLabel: 'Academic Vice Director',
    reportCardLabel: 'Semester Transcript / Roster',
    nationalExamLabel: 'Grade 8 / Grade 12 ESLCE',
    bursarLabel: 'Finance Officer',
  },
  paymentGateways: [
    {
      providerId: 'et-bank-telebirr',
      displayName: 'Telebirr / CBE Bank Verification (Credentials Required)',
      type: 'MOBILE_MONEY',
      isPopularInCountry: true,
      supportedMethods: ['Bank Slip', 'Telebirr (Unconfigured)'],
      integrationStatus: 'AVAILABLE',
      currencyCode: 'ETB',
    },
  ],
  governmentReporting: [
    {
      adapterId: 'et-moe-emis',
      systemName: 'Ethiopia MoE EMIS (Export Adapter)',
      authorityName: 'Ministry of Education Ethiopia',
      supportedFormats: ['JSON', 'CSV'],
      samplePayloadSummary: 'Annual MoE EMIS learner, teacher, and facility statistical export (manual submission).',
      complianceVersion: 'ET-EMIS-2026.1-UNVERIFIED',
    },
  ],
  dataPrivacyPolicy: {
    legislationName: 'Ethiopia Education & Personal Data Governance (Requires Legal Review)',
    dataResidencyDefaultRegion: 'Africa-East (Horn of Africa)',
    parentalConsentAgeThreshold: 18,
    dataRetentionYears: 10,
    allowCrossBorderAnonymizedData: false,
    studentPIIRestrictionLevel: 'STRICT',
  },
  packageVersion: '2026.19.0-config',
  lastUpdated: '2026-12-18',
};
