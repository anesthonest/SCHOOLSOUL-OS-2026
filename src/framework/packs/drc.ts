// ============================================================================
// COUNTRY EDUCATION PACK: DEMOCRATIC REPUBLIC OF THE CONGO (CD)
// Ministère de l'Éducation Nationale et Nouvelle Citoyenneté (MINEDUC-NC / EPST)
// ============================================================================

import { CountryEducationFramework } from '../types';

export const drcFrameworkPack: CountryEducationFramework = {
  countryCode: 'CD',
  countryName: 'Democratic Republic of the Congo',
  officialFlagEmoji: '🇨🇩',
  nationalEducationAuthority: "Ministère de l'Éducation Nationale (EPST / ESU)",
  defaultLanguage: 'French',
  supportedLanguages: [
    { code: 'fr', name: 'Français', isOfficial: true },
    { code: 'sw', name: 'Kiswahili', isOfficial: false },
    { code: 'ln', name: 'Lingala', isOfficial: false },
    { code: 'en', name: 'English', isOfficial: false },
  ],
  timeZone: 'Africa/Kinshasa',
  currency: {
    code: 'CDF',
    symbol: 'FC',
    name: 'Congolese Franc',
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
      { termNumber: 1, name: '1er Trimestre (1ère & 2ème Périodes)', defaultStartMonth: 'September', defaultEndMonth: 'December', weeksDuration: 14 },
      { termNumber: 2, name: '2ème Trimestre (3ème Période)', defaultStartMonth: 'January', defaultEndMonth: 'April', weeksDuration: 13 },
      { termNumber: 3, name: '3ème Trimestre (4ème Période)', defaultStartMonth: 'April', defaultEndMonth: 'July', weeksDuration: 12 },
    ],
  },
  educationLevels: [
    {
      id: 'cd-primaire',
      levelKey: 'PRIMARY',
      displayName: 'Enseignement Primaire (1ère – 6e Année, TENAFEP)',
      typicalAgeRange: '6 - 11 Years',
      sortOrder: 1,
      grades: [
        { gradeKey: 'P1', displayName: '1ère Primaire', code: '1P', standardAge: 6 },
        { gradeKey: 'P4', displayName: '4ème Primaire', code: '4P', standardAge: 9 },
        { gradeKey: 'P6', displayName: '6ème Primaire (TENAFEP)', code: '6P', standardAge: 11 },
      ],
    },
    {
      id: 'cd-secondaire',
      levelKey: 'SECONDARY',
      displayName: 'Enseignement Secondaire & Humanités (1ère – 6e, EXETAT)',
      typicalAgeRange: '12 - 17 Years',
      sortOrder: 2,
      grades: [
        { gradeKey: 'S1', displayName: '7ème Éducation de Base', code: '7EB', standardAge: 12 },
        { gradeKey: 'S2', displayName: '8ème Éducation de Base (TENASOSP)', code: '8EB', standardAge: 13 },
        { gradeKey: 'H3', displayName: '3ème Humanités', code: '3H', standardAge: 16 },
        { gradeKey: 'H4', displayName: '4ème Humanités (Examen d’État)', code: '4H', standardAge: 17 },
      ],
    },
    {
      id: 'cd-esu',
      levelKey: 'HIGHER_EDUCATION',
      displayName: 'Enseignement Supérieur et Universitaire (Système LMD)',
      typicalAgeRange: '18+ Years',
      sortOrder: 3,
      grades: [
        { gradeKey: 'L1', displayName: 'Licence 1 (LMD)', code: 'L1', standardAge: 18 },
        { gradeKey: 'L3', displayName: 'Licence 3 (LMD)', code: 'L3', standardAge: 20 },
      ],
    },
  ],
  availableCurricula: [
    {
      id: 'cd-epst-base-humanites',
      code: 'CD-EPST-2026',
      name: 'Programme National Éducation de Base & Humanités (RDC)',
      countryCode: 'CD',
      type: 'STANDARDS_BASED',
      authority: 'Ministère EPST (Requires Official Alignment Confirmation)',
      description: 'Congolese national basic education (TENAFEP / TENASOSP), secondary humanities (EXETAT), and LMD tertiary credit structure.',
      isNationalStandard: true,
      version: '2026.1-config',
      effectiveYear: 2026,
      applicableLevels: ['cd-primaire', 'cd-secondaire'],
      subjects: [
        { code: 'FRA', name: 'Français', category: 'Core', isCompulsory: true },
        { code: 'MTH', name: 'Mathématiques', category: 'Core', isCompulsory: true },
        { code: 'PHY', name: 'Physique', category: 'Core', isCompulsory: true },
        { code: 'CHM', name: 'Chimie', category: 'Core', isCompulsory: true },
        { code: 'BIO', name: 'Biologie', category: 'Core', isCompulsory: true },
        { code: 'CIV', name: 'Éducation Civique et Morale', category: 'Core', isCompulsory: true },
      ],
    },
  ],
  gradingSystems: [
    {
      id: 'cd-percent-exetat',
      name: 'RDC Pourcentage & Mentions (50% Seuil de Réussite)',
      scaleType: 'CUSTOM_PERCENTAGE',
      description: 'Percentage system across periods and exams with 50% passing baseline.',
      continuousAssessmentWeightPercent: 50,
      examinationWeightPercent: 50,
      supportsRubrics: true,
      scales: [
        { grade: 'Très Bien (80–100%)', minPercentage: 80, maxPercentage: 100, points: 4, descriptor: 'Plus Grande Distinction', classification: 'Distinction', isPassingGrade: true },
        { grade: 'Bien (70–79%)', minPercentage: 70, maxPercentage: 79, points: 3, descriptor: 'Distinction', classification: 'Credit', isPassingGrade: true },
        { grade: 'Assez Bien (50–69%)', minPercentage: 50, maxPercentage: 69, points: 2, descriptor: 'Satisfaction', classification: 'Pass', isPassingGrade: true },
        { grade: 'Échec (<50%)', minPercentage: 0, maxPercentage: 49, points: 0, descriptor: 'Insuffisant', classification: 'Fail', isPassingGrade: false },
      ],
    },
  ],
  terminology: {
    subjectLabel: 'Cours / Branche',
    subjectsLabelPlural: 'Cours / Branches',
    gradeLabel: 'Classe',
    termLabel: 'Trimestre',
    headOfSchoolLabel: 'Chef d’Établissement / Préfet',
    deputyHeadLabel: 'Directeur des Études',
    directorOfStudiesLabel: 'Directeur des Études',
    reportCardLabel: 'Bulletin Scolaire',
    nationalExamLabel: 'TENAFEP / Examen d’État',
    bursarLabel: 'Intendant / Comptable',
  },
  paymentGateways: [
    {
      providerId: 'cd-bank-mobile',
      displayName: 'RDC Bank / Mobile Wallet (Provider Credentials Required)',
      type: 'MOBILE_MONEY',
      isPopularInCountry: true,
      supportedMethods: ['M-Pesa RDC (Unconfigured)', 'Orange Money (Unconfigured)', 'Bank Deposit'],
      integrationStatus: 'AVAILABLE',
      currencyCode: 'CDF',
    },
  ],
  governmentReporting: [
    {
      adapterId: 'cd-epst-sige',
      systemName: 'SIGE / EPST Annuaire Statistique (Export Adapter)',
      authorityName: 'Ministère de l’Éducation Nationale (RDC)',
      supportedFormats: ['JSON', 'CSV'],
      samplePayloadSummary: 'SIGE census export schema (requires provincial EPST confirmation).',
      complianceVersion: 'CD-SIGE-2026.1-UNVERIFIED',
    },
  ],
  dataPrivacyPolicy: {
    legislationName: 'RDC Code du Numérique / Education Data Rules (Requires Legal Review)',
    dataResidencyDefaultRegion: 'Africa-Central (Multi-Region Policy)',
    parentalConsentAgeThreshold: 18,
    dataRetentionYears: 10,
    allowCrossBorderAnonymizedData: false,
    studentPIIRestrictionLevel: 'STRICT',
  },
  packageVersion: '2026.19.0-config',
  lastUpdated: '2026-12-18',
};
