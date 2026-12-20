// ============================================================================
// COUNTRY EDUCATION PACK: BURUNDI (BI)
// Ministère de l'Éducation Nationale et de la Recherche Scientifique (MENRS)
// ============================================================================

import { CountryEducationFramework } from '../types';

export const burundiFrameworkPack: CountryEducationFramework = {
  countryCode: 'BI',
  countryName: 'Burundi',
  officialFlagEmoji: '🇧🇮',
  nationalEducationAuthority: "Ministère de l'Éducation Nationale et de la Recherche Scientifique (MENRS)",
  defaultLanguage: 'French',
  supportedLanguages: [
    { code: 'fr', name: 'Français', isOfficial: true },
    { code: 'rn', name: 'Kirundi', isOfficial: true },
    { code: 'en', name: 'English', isOfficial: true },
    { code: 'sw', name: 'Kiswahili', isOfficial: false },
  ],
  timeZone: 'Africa/Bujumbura',
  currency: {
    code: 'BIF',
    symbol: 'FBu',
    name: 'Burundian Franc',
    decimals: 0,
    formatPattern: '#,##0',
    symbolPosition: 'SUFFIX',
  },
  calendar: {
    periodType: 'TRIMESTERS_3',
    termsCount: 3,
    academicYearStartMonth: 'September',
    academicYearFormat: 'SPLIT_YEAR',
    defaultHolidaysWeeks: 8,
    terms: [
      { termNumber: 1, name: 'Premier Trimestre', defaultStartMonth: 'September', defaultEndMonth: 'December', weeksDuration: 13 },
      { termNumber: 2, name: 'Deuxième Trimestre', defaultStartMonth: 'January', defaultEndMonth: 'April', weeksDuration: 13 },
      { termNumber: 3, name: 'Troisième Trimestre', defaultStartMonth: 'April', defaultEndMonth: 'July', weeksDuration: 12 },
    ],
  },
  educationLevels: [
    {
      id: 'bi-fondamental',
      levelKey: 'PRIMARY',
      displayName: 'Enseignement Fondamental (1ère – 9e Année)',
      typicalAgeRange: '6 - 15 Years',
      sortOrder: 1,
      grades: [
        { gradeKey: 'AF1', displayName: '1ère Année Fondamentale', code: '1AF', standardAge: 6 },
        { gradeKey: 'AF6', displayName: '6ème Année Fondamentale', code: '6AF', standardAge: 11 },
        { gradeKey: 'AF9', displayName: '9ème Année (Concours National)', code: '9AF', standardAge: 14 },
      ],
    },
    {
      id: 'bi-post-fondamental',
      levelKey: 'UPPER_SECONDARY',
      displayName: 'Enseignement Post-Fondamental (1ère – 3e)',
      typicalAgeRange: '16 - 18 Years',
      sortOrder: 2,
      grades: [
        { gradeKey: 'PF1', displayName: '1ère Post-Fondamentale', code: '1PF', standardAge: 15 },
        { gradeKey: 'PF2', displayName: '2ème Post-Fondamentale', code: '2PF', standardAge: 16 },
        { gradeKey: 'PF3', displayName: '3ème Post-Fondamentale (Examen d’État)', code: '3PF', standardAge: 17 },
      ],
    },
    {
      id: 'bi-he-tvet',
      levelKey: 'HIGHER_EDUCATION',
      displayName: 'Enseignement Supérieur (BMD) & FTP',
      typicalAgeRange: '18+ Years',
      sortOrder: 3,
      grades: [
        { gradeKey: 'BAC1', displayName: 'Baccalauréat 1 (L1)', code: 'L1', standardAge: 18 },
        { gradeKey: 'BAC3', displayName: 'Baccalauréat 3 (L3)', code: 'L3', standardAge: 20 },
      ],
    },
  ],
  availableCurricula: [
    {
      id: 'bi-menrs-fondamental',
      code: 'BI-MENRS-FOND',
      name: 'Programme National du Fondamental & Post-Fondamental (BMD/EAC)',
      countryCode: 'BI',
      type: 'STANDARDS_BASED',
      authority: 'MENRS Burundi (Requires Regulatory Confirmation per Track)',
      description: 'Structured 9-year fundamental education and post-fundamental general, pedagogical, and technical pathways.',
      isNationalStandard: true,
      version: '2026.1-config',
      effectiveYear: 2026,
      applicableLevels: ['bi-fondamental', 'bi-post-fondamental'],
      subjects: [
        { code: 'FRA', name: 'Français', category: 'Core', isCompulsory: true },
        { code: 'KIR', name: 'Kirundi', category: 'Core', isCompulsory: true },
        { code: 'ENG', name: 'Anglais', category: 'Core', isCompulsory: true },
        { code: 'MTH', name: 'Mathématiques', category: 'Core', isCompulsory: true },
        { code: 'SCI', name: 'Sciences et Technologie', category: 'Core', isCompulsory: true },
        { code: 'SWA', name: 'Kiswahili', category: 'Elective', isCompulsory: false },
      ],
    },
  ],
  gradingSystems: [
    {
      id: 'bi-percentage-20',
      name: 'Burundi Standard Percentage & /20 Scale (Requires Local Weight Confirmation)',
      scaleType: 'CUSTOM_PERCENTAGE',
      description: 'Percentage and 20-point national examination scale (50% minimum pass threshold).',
      continuousAssessmentWeightPercent: 40,
      examinationWeightPercent: 60,
      supportsRubrics: true,
      scales: [
        { grade: 'Grande Distinction (80–100%)', minPercentage: 80, maxPercentage: 100, points: 4, descriptor: 'Très Bien / Distinction', classification: 'Distinction', isPassingGrade: true },
        { grade: 'Distinction (70–79%)', minPercentage: 70, maxPercentage: 79, points: 3, descriptor: 'Bien', classification: 'Credit', isPassingGrade: true },
        { grade: 'Satisfaction (50–69%)', minPercentage: 50, maxPercentage: 69, points: 2, descriptor: 'Assez Bien / Passable', classification: 'Pass', isPassingGrade: true },
        { grade: 'Ajourné (0–49%)', minPercentage: 0, maxPercentage: 49, points: 0, descriptor: 'Insuffisant', classification: 'Fail', isPassingGrade: false },
      ],
    },
  ],
  terminology: {
    subjectLabel: 'Matière',
    subjectsLabelPlural: 'Matières',
    gradeLabel: 'Classe',
    termLabel: 'Trimestre',
    headOfSchoolLabel: 'Directeur / Proviseur',
    deputyHeadLabel: 'Préfet des Études',
    directorOfStudiesLabel: 'Directeur des Études',
    reportCardLabel: 'Bulletin Scolaire',
    nationalExamLabel: 'Examen d’État / Concours National',
    bursarLabel: 'Économe / Intendant',
  },
  paymentGateways: [
    {
      providerId: 'bi-bank-transfer',
      displayName: 'Burundi Bank Deposit / EFT (Manual Reconciliation)',
      type: 'CARD_BANK',
      isPopularInCountry: true,
      supportedMethods: ['Bank Slip', 'EFT'],
      integrationStatus: 'AVAILABLE',
      currencyCode: 'BIF',
    },
  ],
  governmentReporting: [
    {
      adapterId: 'bi-menrs-stat',
      systemName: 'MENRS Annuaire Statistique (Export Adapter)',
      authorityName: 'MENRS Burundi',
      supportedFormats: ['JSON', 'CSV'],
      samplePayloadSummary: 'Enrollment, gender parity, and staff counts (export ready; requires MENRS portal confirmation).',
      complianceVersion: 'BI-MENRS-2026.1-UNVERIFIED',
    },
  ],
  dataPrivacyPolicy: {
    legislationName: 'Burundi Personal Data & Education Governance Rules (Requires Legal Review)',
    dataResidencyDefaultRegion: 'Africa-East (EAC)',
    parentalConsentAgeThreshold: 18,
    dataRetentionYears: 7,
    allowCrossBorderAnonymizedData: false,
    studentPIIRestrictionLevel: 'STRICT',
  },
  packageVersion: '2026.19.0-config',
  lastUpdated: '2026-12-18',
};
