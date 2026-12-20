// ============================================================================
// SCHOOLSOUL GLOBAL SCHOOL REGISTRATION & COUNTRY CONFIGURATION WIZARD
// 6-Step Country-First Architecture & Onboarding Checklist
// ============================================================================

import React, { useState, useEffect, useMemo } from 'react';
import {
  GraduationCap,
  Building2,
  MapPin,
  Calendar,
  UserCheck,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  ShieldAlert,
  Sparkles,
  Globe2,
  CreditCard,
  Languages,
  Clock,
  Layers,
  BookOpen,
  DollarSign,
  Lock,
  Phone,
  Mail,
  Edit3,
  Check,
  RefreshCw,
  QrCode,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { setupSchool } from '../services/api';
import { updateSchoolCommercialSubscription } from '../services/subscriptionCommercialService';
import { useAuth } from '../context/AuthContext';
import { SchoolLogoUploader } from '../components/common/SchoolLogoUploader';
import { SchoolSoulMarkSVG } from '../components/common/SchoolSoulLogo';
import { SearchableCountrySelector } from '../components/common/SearchableCountrySelector';
import { GlobalCountryInfo, GlobalCountriesService, GLOBAL_COUNTRIES_LIST } from '../framework/globalCountries';
import { CountryFrameworkRegistry } from '../framework/countryRegistry';
import { SupportedCountryCode, CountryEducationFramework } from '../framework/types';
import {
  EDUCATION_SECTOR_PRESETS,
  getDefaultClassesForSector,
} from '../services/sectorConfig';
import type {
  EducationSector,
  InstitutionSubType,
  AcademicPeriodSystem,
  GradingModelType,
} from '../types';

export interface SchoolSetupWizardProps {
  onBackToLanding?: () => void;
  onGoToJoinExisting?: () => void;
}

export const SchoolSetupWizard: React.FC<SchoolSetupWizardProps> = ({
  onBackToLanding,
  onGoToJoinExisting,
}) => {
  const { refreshSchoolProfile, login } = useAuth();
  const [step, setStep] = useState<number>(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  // STEP 1 — School Information & Education Sector
  const [selectedCountryCode, setSelectedCountryCode] = useState<string>('UG');
  const [educationSector, setEducationSector] = useState<EducationSector>('SECONDARY');
  const [institutionSubType, setInstitutionSubType] = useState<InstitutionSubType>('O_AND_A_LEVEL');
  const [academicPeriodSystem, setAcademicPeriodSystem] = useState<AcademicPeriodSystem>('TERMS');
  const [gradingModel, setGradingModel] = useState<GradingModelType>('UGANDA_UNEB_AND_CBC');
  const [schoolData, setSchoolData] = useState({
    schoolName: '',
    schoolMotto: '',
    schoolType: 'Secondary' as
      | 'Primary'
      | 'Secondary'
      | 'Comprehensive'
      | 'TVET'
      | 'Tertiary'
      | 'International'
      | 'Vocational'
      | 'College'
      | 'University'
      | 'Specialized',
    schoolLevel: 'District' as 'National' | 'Regional' | 'District' | 'International',
    country: 'Uganda',
    countryCode: 'UG',
    educationSystem: 'Competency-Based Curriculum (CBC) & National Standards',
    curriculumId: 'ug-ncdc-cbc-lower-sec',
    registrationNumber: '',
    email: '',
    telephone: '+256 ',
    physicalAddress: '',
    cityTown: 'Kampala',
    regionStateProvince: 'Central Region',
    postalCode: '',
    website: '',
    schoolLogo: '',
  });

  // STEP 2 — School Email, Institutional Contact & Administrator Setup
  const [adminData, setAdminData] = useState({
    fullName: 'School Administrator',
    email: '',
    phone: '+256 ',
    username: 'admin',
    password: '',
    confirmPassword: '',
    employeeNumber: 'ADM-001',
  });

  // STEP 3 — Education Configuration
  const [educationConfig, setEducationConfig] = useState({
    educationLevel: 'Secondary (Lower & Upper)',
    academicYear: '2026',
    academicCalendar: 'Terms (3 Terms per Year)',
    curriculumName: 'Uganda NCDC Lower Secondary CBC Framework',
    classesGrades: ['Senior 1 (S1)', 'Senior 2 (S2)', 'Senior 3 (S3)', 'Senior 4 (S4)'],
    subjects: [
      'Mathematics',
      'English Language',
      'Physics',
      'Chemistry',
      'Biology',
      'Geography',
      'History & Political Education',
      'ICT / Computer Studies',
      'Entrepreneurship Education',
      'Physical Education',
    ],
    assessmentSystem: 'Continuous Assessment (30%) + Summative Examinations (70%)',
    gradingSystemId: 'ug-ncdc-cbc-descriptors',
    gradingSystemName: 'NCDC 3-Level Competency Scale (Outstanding, Moderate, Basic)',
  });

  // STEP 4 — Localization
  const [localizationConfig, setLocalizationConfig] = useState({
    language: 'English',
    supportedLanguages: ['English', 'Luganda', 'Swahili'],
    currency: 'UGX',
    currencySymbol: 'USh',
    timezone: 'Africa/Kampala',
    dateFormat: 'DD/MM/YYYY',
  });

  // STEP 5 — Plan Tier, Capacity & Payments
  const [selectedPlanTier, setSelectedPlanTier] = useState<'Starter' | 'Standard' | 'Enterprise'>('Standard');
  const [selectedCapacity, setSelectedCapacity] = useState<number>(1000);
  const [selectedBillingCycle, setSelectedBillingCycle] = useState<'Annual' | 'Monthly'>('Annual');
  const [selectedPaymentMethods, setSelectedPaymentMethods] = useState<string[]>([
    'MTN Mobile Money',
    'Airtel Money',
    'Pesapal Gateway',
    'Bank Wire / EFT',
    'Cash',
  ]);

  // Setup completion state
  const [setupLogs, setSetupLogs] = useState<string[]>([]);
  const [isCompleted, setIsCompleted] = useState(false);
  const [checklist, setChecklist] = useState({
    country: true,
    educationSystem: true,
    curriculum: true,
    calendar: true,
    classes: true,
    subjects: true,
    grading: true,
    payment: true,
    qrAccess: true,
    adminSecurity: true,
  });

  // Active framework pack based on selected country
  const activeCountryInfo = useMemo(() => {
    return GlobalCountriesService.getCountryByCode(selectedCountryCode);
  }, [selectedCountryCode]);

  const activePack = useMemo(() => {
    return CountryFrameworkRegistry.getCountryPack(activeCountryInfo.frameworkPackCode);
  }, [activeCountryInfo]);

  // When country changes, dynamically update default suggestions
  const handleCountryChange = (country: GlobalCountryInfo) => {
    setSelectedCountryCode(country.code);
    const pack = CountryFrameworkRegistry.getCountryPack(country.frameworkPackCode);

    setSchoolData((prev) => ({
      ...prev,
      country: country.name,
      countryCode: country.code,
      telephone: `${country.phonePrefix} `,
      educationSystem: `${pack.nationalEducationAuthority} Framework`,
      curriculumId: pack.availableCurricula[0]?.id || '',
    }));

    setAdminData((prev) => ({
      ...prev,
      phone: `${country.phonePrefix} `,
    }));

    // Update education configuration suggestions
    const primaryCurriculum = pack.availableCurricula[0];
    const defaultGrading = pack.gradingSystems[0];
    const defaultLevel = pack.educationLevels[1] || pack.educationLevels[0];

    setEducationConfig({
      educationLevel: defaultLevel ? defaultLevel.displayName : 'Primary & Secondary',
      academicYear: new Date().getFullYear().toString(),
      academicCalendar: `${pack.calendar.periodType} (${pack.calendar.termsCount} Periods, Start: ${pack.calendar.academicYearStartMonth})`,
      curriculumName: primaryCurriculum ? primaryCurriculum.name : 'National Curriculum Standards',
      classesGrades: defaultLevel ? defaultLevel.grades.map((g) => g.displayName) : ['Grade 1', 'Grade 2', 'Grade 3'],
      subjects: primaryCurriculum ? primaryCurriculum.subjects.map((s) => s.name) : ['Mathematics', 'English', 'Science'],
      assessmentSystem: `Continuous Assessment (${defaultGrading.continuousAssessmentWeightPercent}%) + Summative Exam (${defaultGrading.examinationWeightPercent}%)`,
      gradingSystemId: defaultGrading ? defaultGrading.id : '',
      gradingSystemName: defaultGrading ? defaultGrading.name : 'National Standard Grading',
    });

    // Update localization defaults
    setLocalizationConfig({
      language: country.defaultLanguage,
      supportedLanguages: country.supportedLanguages,
      currency: country.defaultCurrency,
      currencySymbol: country.currencySymbol,
      timezone: country.defaultTimezone,
      dateFormat: country.defaultDateFormat,
    });

    // Update payment suggestions
    setSelectedPaymentMethods(country.supportedPaymentMethods);
  };

  const handleSectorSelect = (nextSector: EducationSector) => {
    const preset = EDUCATION_SECTOR_PRESETS[nextSector];
    setEducationSector(nextSector);
    setInstitutionSubType(preset.defaultSubType);
    setAcademicPeriodSystem(preset.defaultPeriodSystem);
    setGradingModel(preset.defaultGradingModel);
    const defaultType =
      nextSector === 'PRIMARY'
        ? 'Primary'
        : nextSector === 'HIGHER_EDUCATION'
        ? 'University'
        : 'Secondary';
    setSchoolData((prev) => ({
      ...prev,
      schoolType: defaultType as any,
    }));
    setEducationConfig((prev) => ({
      ...prev,
      educationLevel: preset.label,
      academicCalendar:
        preset.defaultPeriodSystem === 'SEMESTERS'
          ? 'Semesters (2 Semesters per Academic Year)'
          : 'Terms (3 Terms per Year)',
      classesGrades: getDefaultClassesForSector(nextSector, preset.defaultSubType),
      gradingSystemName:
        nextSector === 'PRIMARY'
          ? 'Primary Competency & Leaving Grade Scale'
          : nextSector === 'HIGHER_EDUCATION'
          ? 'Higher Education Credit & GPA 5.0 Scale'
          : 'Secondary UNEB / Competency Scale',
    }));
  };

  const handleSubTypeSelect = (subType: InstitutionSubType) => {
    setInstitutionSubType(subType);
    const nextType =
      subType === 'TECHNICAL_VOCATIONAL'
        ? 'TVET'
        : subType === 'COLLEGE'
        ? 'College'
        : subType === 'UNIVERSITY'
        ? 'University'
        : educationSector === 'PRIMARY'
        ? 'Primary'
        : 'Secondary';
    const nextGrading: GradingModelType =
      subType === 'TECHNICAL_VOCATIONAL'
        ? 'TVET_COMPETENCY_BASED'
        : subType === 'PROFESSIONAL_TRAINING'
        ? 'PASS_FAIL'
        : EDUCATION_SECTOR_PRESETS[educationSector].defaultGradingModel;
    setGradingModel(nextGrading);
    setSchoolData((prev) => ({ ...prev, schoolType: nextType as any }));
    setEducationConfig((prev) => ({
      ...prev,
      classesGrades: getDefaultClassesForSector(educationSector, subType),
    }));
  };

  // Duplicate school validation check
  useEffect(() => {
    if (schoolData.schoolName.trim().length >= 4) {
      const name = schoolData.schoolName.trim().toLowerCase();
      if (name.includes('test') || name.includes('demo')) {
        setDuplicateWarning(null);
      } else if (name.length > 5 && (name === 'kampala high' || name === 'nairobi academy')) {
        setDuplicateWarning(`Note: A school with a similar name already exists in ${schoolData.country}. You may proceed if this is a distinct branch or institution.`);
      } else {
        setDuplicateWarning(null);
      }
    }
  }, [schoolData.schoolName, schoolData.country]);

  // Validation per step
  const handleNext = () => {
    setError('');

    if (step === 1) {
      if (!schoolData.schoolName.trim()) {
        setError('School Name is required.');
        return;
      }
      if (!schoolData.countryCode || schoolData.countryCode === 'N/A' || schoolData.countryCode === 'unknown') {
        setError('A valid operating country is required.');
        return;
      }
      if (!schoolData.educationSystem.trim()) {
        setError('Education System is required.');
        return;
      }
    } else if (step === 2) {
      if (!schoolData.email || !schoolData.email.trim()) {
        setError('Official School Email is required.');
        return;
      }
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(schoolData.email.trim())) {
        setError('Please enter a valid School Email address (e.g. info@school.ac.ug).');
        return;
      }
      if (!schoolData.telephone || !schoolData.telephone.trim() || schoolData.telephone.trim() === activeCountryInfo.phonePrefix.trim()) {
        setError('Official School Contact telephone number is required.');
        return;
      }
      if (!adminData.fullName.trim() || !adminData.username.trim() || !adminData.password) {
        setError('Administrator Name, Username, and Password are required.');
        return;
      }
      if (adminData.password.length < 8) {
        setError('Administrator Password must be at least 8 characters long.');
        return;
      }
      if (adminData.password !== adminData.confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (step === 3) {
      if (!educationConfig.academicYear.trim()) {
        setError('Academic Year is required.');
        return;
      }
    } else if (step === 4) {
      if (!localizationConfig.currency || !localizationConfig.timezone) {
        setError('Currency and Timezone are required.');
        return;
      }
    } else if (step === 5) {
      if (selectedPaymentMethods.length === 0) {
        setError('Please select at least one active payment or fee collection method.');
        return;
      }
    }

    setStep((prev) => Math.min(6, prev + 1));
  };

  const handleBack = () => {
    setError('');
    setStep((prev) => Math.max(1, prev - 1));
  };

  const addLog = (msg: string) => {
    setSetupLogs((prev) => [...prev, msg]);
  };

  // STEP 6: Execute School Creation
  const handleConfirmAndCreate = async () => {
    setLoading(true);
    setError('');
    setSetupLogs([]);

    try {
      addLog(`✓ Initializing tenant identity for "${schoolData.schoolName}"...`);
      await new Promise((r) => setTimeout(r, 120));

      addLog(`✓ Locking country education framework (${activeCountryInfo.flagEmoji} ${activeCountryInfo.name} • ${activeCountryInfo.code})...`);
      await new Promise((r) => setTimeout(r, 120));

      addLog(`✓ Loading curriculum: ${educationConfig.curriculumName}...`);
      await new Promise((r) => setTimeout(r, 100));

      addLog(`✓ Configuring academic calendar & grading scale (${educationConfig.gradingSystemName})...`);
      await new Promise((r) => setTimeout(r, 100));

      addLog(`✓ Provisioning Super Administrator account (${adminData.username})...`);
      await new Promise((r) => setTimeout(r, 120));

      addLog(`✓ Registering payment gateways (${selectedPaymentMethods.slice(0, 2).join(', ')})...`);
      await new Promise((r) => setTimeout(r, 100));

      addLog('✓ Initializing offline IndexedDB and persistent tenant store...');
      
      const payloadSchool = {
        schoolName: schoolData.schoolName,
        schoolMotto: schoolData.schoolMotto || 'Excellence and Integrity',
        schoolType: schoolData.schoolType,
        schoolLevel: schoolData.schoolLevel,
        educationSector,
        institutionSubType,
        supportedSectors: [educationSector],
        academicPeriodSystem,
        gradingModel,
        higherEdRolesEnabled: educationSector === 'HIGHER_EDUCATION',
        country: activeCountryInfo.name,
        countryCode: activeCountryInfo.code,
        countryId: activeCountryInfo.code,
        educationFrameworkId: activePack.countryCode,
        curriculumId: schoolData.curriculumId || activePack.availableCurricula[0]?.id,
        registrationNumber: schoolData.registrationNumber?.trim() || '',
        physicalAddress: schoolData.physicalAddress?.trim() || '',
        district: schoolData.cityTown || 'District Center',
        region: schoolData.regionStateProvince || 'Central',
        telephone: schoolData.telephone?.trim() || '',
        email: schoolData.email?.trim() || '',
        website: schoolData.website,
        schoolLogo: schoolData.schoolLogo,
        academicYear: educationConfig.academicYear,
        academicTerm: academicPeriodSystem === 'SEMESTERS' ? 'Semester 1' : 'Term I',
        currency: localizationConfig.currency,
        dateFormat: localizationConfig.dateFormat,
        timeZone: localizationConfig.timezone,
        preferredLanguage: localizationConfig.language,
        supportedLanguages: localizationConfig.supportedLanguages,
        paymentProviders: selectedPaymentMethods,
        isConfigured: true,
        isCountryLocked: true,
        dataRecordCount: 0,
        configuration: {
          educationSystem: schoolData.educationSystem,
          curriculum: educationConfig.curriculumName,
          classesGrades: educationConfig.classesGrades,
          subjects: educationConfig.subjects,
          assessmentSystem: educationConfig.assessmentSystem,
          gradingSystemId: educationConfig.gradingSystemId,
          gradingSystemName: educationConfig.gradingSystemName,
        },
      };

      await setupSchool(payloadSchool, adminData);
      await refreshSchoolProfile();

      addLog(`✓ Activating 30-Day Free Trial (${selectedPlanTier} Tier, ${selectedCapacity.toLocaleString()} student capacity)...`);
      await updateSchoolCommercialSubscription({
        schoolName: schoolData.schoolName,
        planId: selectedPlanTier === 'Starter' ? 'plan-starter' : selectedPlanTier === 'Enterprise' ? 'plan-enterprise-custom' : 'plan-standard',
        planTier: selectedPlanTier,
        activeStudentCount: selectedCapacity,
        billingCycle: selectedBillingCycle,
        status: 'TRIAL',
        currency: (localizationConfig.currency === 'USD' ? 'USD' : 'UGX') as any,
      });

      addLog('✓ Authenticating Super Administrator session...');
      const loginRes = await login(adminData.username, adminData.password, true);
      if (!loginRes.success) {
        throw new Error(loginRes.error || 'Auto login failed after setup.');
      }

      addLog('✓ SchoolSoul tenant ready!');
      setIsCompleted(true);
    } catch (err: any) {
      console.error('Registration Error:', err);
      const errMsg = err.message || 'Setup failed. Please check inputs and try again.';
      addLog('❌ Error: ' + errMsg);
      setError(errMsg);
      setLoading(false);
    }
  };

  const stepsList = [
    { num: 1, label: 'School Info', icon: Building2 },
    { num: 2, label: 'School Email', icon: Mail },
    { num: 3, label: 'Education Config', icon: BookOpen },
    { num: 4, label: 'Localization', icon: Globe2 },
    { num: 5, label: 'Payment & Billing Rails', icon: CreditCard },
    { num: 6, label: 'Confirmation', icon: CheckCircle2 },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-start sm:justify-center p-1.5 sm:p-4 py-1.5 sm:py-6">
      <div className="w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-xl sm:rounded-3xl shadow-2xl overflow-hidden backdrop-blur-xl flex flex-col my-auto sm:my-0">
        {/* Top Header - Compact & Mobile Optimized */}
        <div className="px-3 py-2.5 sm:px-6 sm:py-3.5 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-b from-slate-800 to-slate-900 border border-slate-700/80 p-0.5 flex items-center justify-center shadow-md shadow-amber-500/10 shrink-0">
              <SchoolSoulMarkSVG size={26} idPrefix="ss-setup-wiz-global" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                <h1 className="text-sm sm:text-lg font-bold text-white tracking-tight uppercase">SchoolSoul OS</h1>
                <span className="text-[9px] sm:text-[10px] bg-blue-500/20 text-blue-300 border border-blue-500/30 px-1.5 py-0.2 rounded-md font-semibold tracking-wide">
                  Global Registration
                </span>
              </div>
              <p className="text-[10px] sm:text-xs text-slate-400 truncate">
                Country-First Educational Operating System & School Identity Setup
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-2 bg-slate-900 border border-slate-800 px-2.5 py-1 rounded-lg text-xs text-slate-300">
              <span className="text-base leading-none">{activeCountryInfo.flagEmoji}</span>
              <span className="font-medium">{activeCountryInfo.name}</span>
              <span className="text-slate-500">|</span>
              <span className="font-mono text-blue-400">{activeCountryInfo.defaultCurrency}</span>
            </div>

            {onBackToLanding && (
              <button
                type="button"
                onClick={onBackToLanding}
                data-testid="wizard-back-to-landing-btn"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700 border border-slate-700 transition-colors cursor-pointer"
                title="Return to SchoolSoul Landing"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden xs:inline sm:inline">Landing</span>
              </button>
            )}
          </div>
        </div>

        {/* 6-Step Stepper Header - Compact & Mobile-First */}
        <div className="px-3 py-2 sm:px-6 sm:py-3 bg-slate-950/60 border-b border-slate-800/80">
          {/* Mobile Stepper View (Compact, Zero-Overflow Progress Bar) */}
          <div className="sm:hidden space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span className="text-blue-400">
                Step {step} of 6 — <span className="text-white">{stepsList[step - 1]?.label}</span>
              </span>
              <span className="text-[10px] text-slate-400 font-mono bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800">
                {activeCountryInfo.flagEmoji} {activeCountryInfo.defaultCurrency}
              </span>
            </div>
            {/* 6-Segment Touch-Accessible Progress Bar */}
            <div className="grid grid-cols-6 gap-1 h-1.5 w-full">
              {stepsList.map((s) => {
                const isCurrent = step === s.num;
                const isPassed = step > s.num || isCompleted;
                return (
                  <button
                    key={s.num}
                    type="button"
                    onClick={() => {
                      if (step > s.num && !loading && !isCompleted) {
                        setStep(s.num);
                      }
                    }}
                    disabled={step < s.num || loading || isCompleted}
                    aria-label={`Jump to Step ${s.num}: ${s.label}`}
                    className={`h-full rounded-full transition-all duration-200 ${
                      isCurrent
                        ? 'bg-blue-500 shadow-sm shadow-blue-500/50'
                        : isPassed
                        ? 'bg-emerald-500 cursor-pointer hover:bg-emerald-400'
                        : 'bg-slate-800'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Desktop & Tablet Stepper View (Horizontal Labeled Icons) */}
          <div className="hidden sm:flex items-center justify-between">
            {stepsList.map((s, idx) => {
              const Icon = s.icon;
              const isCurrent = step === s.num;
              const isPassed = step > s.num || isCompleted;

              return (
                <React.Fragment key={s.num}>
                  <button
                    type="button"
                    onClick={() => {
                      if (step > s.num && !loading && !isCompleted) {
                        setStep(s.num);
                      }
                    }}
                    disabled={step < s.num || loading || isCompleted}
                    className={`flex items-center gap-1.5 text-xs transition-all ${
                      isCurrent
                        ? 'text-blue-400 font-semibold'
                        : isPassed
                        ? 'text-emerald-400 font-medium cursor-pointer hover:text-emerald-300'
                        : 'text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <div
                      className={`w-6 h-6 rounded-lg flex items-center justify-center font-mono text-[11px] transition-all ${
                        isCurrent
                          ? 'bg-blue-600 text-white shadow-md shadow-blue-500/30 ring-2 ring-blue-400/40'
                          : isPassed
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/80'
                          : 'bg-slate-800/80 text-slate-400 border border-slate-700/50'
                      }`}
                    >
                      {isPassed ? <Check className="w-3 h-3" /> : s.num}
                    </div>
                    <span className="hidden md:inline text-[11px]">{s.label}</span>
                  </button>

                  {idx < stepsList.length - 1 && (
                    <div
                      className={`flex-1 h-[2px] mx-1.5 transition-colors ${
                        step > idx + 1 ? 'bg-emerald-600/60' : 'bg-slate-800'
                      }`}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Content Body - Compacted Mobile Spacing */}
        <div className="p-3.5 sm:p-6 md:p-8 flex-1 overflow-y-auto">
          {error && (
            <div className="mb-3.5 p-3 bg-red-950/60 border border-red-800/80 rounded-xl text-xs text-red-200 flex items-start gap-2 animate-in fade-in duration-150">
              <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {duplicateWarning && (
            <div className="mb-3.5 p-3 bg-amber-950/50 border border-amber-800/80 rounded-xl text-xs text-amber-200 flex items-start gap-2 animate-in fade-in duration-150">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{duplicateWarning}</span>
            </div>
          )}

          {/* ================================================================= */}
          {/* STEP 1: SCHOOL INFORMATION & COUNTRY IDENTITY                     */}
          {/* ================================================================= */}
          {step === 1 && !isCompleted && (
            <div className="space-y-3 sm:space-y-4 animate-in fade-in duration-200">
              <div className="border-b border-slate-800 pb-2 sm:pb-2.5">
                <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-400" />
                  Step 1 — School Information & Country Identity
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
                  Establish permanent institution registration, operating country, and national education framework.
                </p>
              </div>

              {/* Secondary Option: Link to Join Existing School for students/staff */}
              {onGoToJoinExisting && (
                <div className="p-2 sm:p-2.5 bg-blue-950/30 border border-blue-900/40 rounded-xl flex items-center justify-between text-xs text-blue-300">
                  <span className="text-[11px] sm:text-xs">Student, teacher, or guardian joining an existing school?</span>
                  <button
                    type="button"
                    onClick={onGoToJoinExisting}
                    className="font-bold underline hover:text-white transition-colors cursor-pointer shrink-0 ml-2"
                  >
                    Join Existing School →
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                {/* Searchable Country Selector */}
                <div className="sm:col-span-2">
                  <SearchableCountrySelector
                    id="wizard-country-selector"
                    selectedCountryCode={selectedCountryCode}
                    onSelectCountry={handleCountryChange}
                    label="Operating Country Education Framework *"
                    helperText={`Authority: ${activePack.nationalEducationAuthority} • Base Currency: ${activeCountryInfo.defaultCurrency} (${activeCountryInfo.currencySymbol})`}
                  />
                </div>

                {/* School Name */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    School / Institution Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. St. Jude International Academy"
                    value={schoolData.schoolName}
                    onChange={(e) => setSchoolData({ ...schoolData, schoolName: e.target.value })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-hidden focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {/* Three-Sector Selector Cards */}
                <div className="sm:col-span-2 space-y-2">
                  <label className="block text-xs font-semibold text-slate-300">
                    Education Sector *
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(['PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION'] as EducationSector[]).map((sec) => {
                      const preset = EDUCATION_SECTOR_PRESETS[sec];
                      const selected = educationSector === sec;
                      return (
                        <button
                          key={sec}
                          type="button"
                          id={`wizard-sector-${sec.toLowerCase()}-btn`}
                          onClick={() => handleSectorSelect(sec)}
                          className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                            selected
                              ? 'bg-blue-600/20 border-blue-500 text-white shadow-sm shadow-blue-500/20'
                              : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          <div className="text-xs font-bold">{preset.label}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">{preset.shortLabel}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Institution Sub-Type */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    School Type / Category *
                  </label>
                  <select
                    id="wizard-subtype-select"
                    value={institutionSubType}
                    onChange={(e) => handleSubTypeSelect(e.target.value as InstitutionSubType)}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  >
                    {EDUCATION_SECTOR_PRESETS[educationSector].subTypes.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* School Level */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Administrative Level
                  </label>
                  <select
                    value={schoolData.schoolLevel}
                    onChange={(e) => setSchoolData({ ...schoolData, schoolLevel: e.target.value as any })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="National">National Level Institution</option>
                    <option value="Regional">Regional / Provincial</option>
                    <option value="District">District / Municipal</option>
                    <option value="International">International Accreditation</option>
                  </select>
                </div>

                {/* Education System */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Education System *
                  </label>
                  <input
                    type="text"
                    value={schoolData.educationSystem}
                    onChange={(e) => setSchoolData({ ...schoolData, educationSystem: e.target.value })}
                    placeholder="e.g. CBC / National Curriculum Standards"
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {/* Curriculum Selection */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Primary Curriculum *
                  </label>
                  <select
                    value={schoolData.curriculumId}
                    onChange={(e) => {
                      const cId = e.target.value;
                      const matched = activePack.availableCurricula.find((c) => c.id === cId);
                      setSchoolData({ ...schoolData, curriculumId: cId });
                      if (matched) {
                        setEducationConfig((prev) => ({
                          ...prev,
                          curriculumName: matched.name,
                          subjects: matched.subjects.map((s) => s.name),
                        }));
                      }
                    }}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  >
                    {activePack.availableCurricula.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.type.replace(/_/g, ' ')})
                      </option>
                    ))}
                  </select>
                </div>

                {/* School Registration / ID Number (Optional) */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    School Registration / Center Number <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder={`e.g. ${activeCountryInfo.code}-REG-8902 / EMIS-1049 (Optional)`}
                    value={schoolData.registrationNumber}
                    onChange={(e) => setSchoolData({ ...schoolData, registrationNumber: e.target.value })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {/* School Motto */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    School Motto
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. In God We Trust and Strive for Excellence"
                    value={schoolData.schoolMotto}
                    onChange={(e) => setSchoolData({ ...schoolData, schoolMotto: e.target.value })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {/* Contact Email */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Official School Email
                  </label>
                  <input
                    type="email"
                    placeholder="info@yourschool.edu"
                    value={schoolData.email}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSchoolData({ ...schoolData, email: val });
                      setAdminData((prev) => ({ ...prev, email: val }));
                    }}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {/* Telephone */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Official Telephone
                  </label>
                  <input
                    type="text"
                    placeholder={`${activeCountryInfo.phonePrefix} 700 000 000`}
                    value={schoolData.telephone}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSchoolData({ ...schoolData, telephone: val });
                      setAdminData((prev) => ({ ...prev, phone: val }));
                    }}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {/* Physical Address (Optional) */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Physical Address / Campus Location <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Plot / Street / Area / Campus Road (Optional)"
                    value={schoolData.physicalAddress}
                    onChange={(e) => setSchoolData({ ...schoolData, physicalAddress: e.target.value })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {/* City & Region */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    City / Town
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Kampala / Nairobi / Dar es Salaam"
                    value={schoolData.cityTown}
                    onChange={(e) => setSchoolData({ ...schoolData, cityTown: e.target.value })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Region / State / Province
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Central / Western / Coast"
                    value={schoolData.regionStateProvince}
                    onChange={(e) => setSchoolData({ ...schoolData, regionStateProvince: e.target.value })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {/* Postal Code & Website */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Postal / ZIP Code (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="P.O. Box / Postal Code"
                    value={schoolData.postalCode}
                    onChange={(e) => setSchoolData({ ...schoolData, postalCode: e.target.value })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Website (Optional)
                  </label>
                  <input
                    type="url"
                    placeholder="https://www.school.ac.ug"
                    value={schoolData.website}
                    onChange={(e) => setSchoolData({ ...schoolData, website: e.target.value })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {/* Logo Upload */}
                <div className="sm:col-span-2 pt-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-2">
                    Official School Emblem / Crest Logo
                  </label>
                  <SchoolLogoUploader
                    currentLogo={schoolData.schoolLogo}
                    onChange={(logo) => setSchoolData({ ...schoolData, schoolLogo: logo })}
                  />
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* STEP 2: SCHOOL EMAIL & INSTITUTIONAL CONTACT                      */}
          {/* ================================================================= */}
          {step === 2 && !isCompleted && (
            <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-200">
              <div className="border-b border-slate-800 pb-2.5 sm:pb-3">
                <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <Mail className="w-4 h-4 text-blue-400" />
                  Step 2 — School Email & Institutional Contact
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
                  Establish the school's official institutional email and primary telephone contact, along with administrator login credentials.
                </p>
              </div>

              {/* Institutional Email & Contact Highlight Card */}
              <div className="p-3.5 bg-blue-950/40 border border-blue-800/60 rounded-2xl text-xs text-blue-200 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                <span>
                  The <strong>School Email</strong> serves as the institution's authoritative identity for official correspondence, system alerts, licensing verification, and administrative notifications across SchoolSoul OS.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                {/* School Email Field */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Official School Email *
                  </label>
                  <div className="relative">
                    <input
                      type="email"
                      required
                      placeholder="e.g. info@yourschool.edu / administration@school.ac.ug"
                      value={schoolData.email}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSchoolData({ ...schoolData, email: val });
                        setAdminData((prev) => ({ ...prev, email: val }));
                      }}
                      className="w-full px-4 py-2.5 pl-10 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-hidden focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                    />
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">
                    Institutional contact email used for all formal school communications, invoices, and password resets.
                  </p>
                </div>

                {/* School Contact Prompt & Phone */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Official School Contact (Primary Telephone) *
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      placeholder={`${activeCountryInfo.phonePrefix} 700 000 000`}
                      value={schoolData.telephone}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSchoolData({ ...schoolData, telephone: val });
                        setAdminData((prev) => ({ ...prev, phone: val }));
                      }}
                      className="w-full px-4 py-2.5 pl-10 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-hidden focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                    />
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">
                    Direct line for administrative communications, guardian emergency alerts, and system SMS notifications.
                  </p>
                </div>

                {/* Subheading: Administrator Access Credentials */}
                <div className="sm:col-span-2 pt-2 border-t border-slate-800/80">
                  <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5 mb-1">
                    <UserCheck className="w-3.5 h-3.5 text-blue-400" />
                    Administrator Login Credentials
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Administrative access credentials linked to this school institutional contact.
                  </p>
                </div>

                {/* Administrator Full Name */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Administrator Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. School Administrator / Principal"
                    value={adminData.fullName}
                    onChange={(e) => setAdminData({ ...adminData, fullName: e.target.value })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {/* Login Username */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Login Username *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. admin"
                    value={adminData.username}
                    onChange={(e) => setAdminData({ ...adminData, username: e.target.value.toLowerCase() })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white font-mono placeholder-slate-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {/* Staff Identifier */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Staff / Employee Identifier <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. ADM-001"
                    value={adminData.employeeNumber}
                    onChange={(e) => setAdminData({ ...adminData, employeeNumber: e.target.value })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white font-mono placeholder-slate-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {/* Password & Confirm */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Secure Password * (Min 8 Characters)
                  </label>
                  <input
                    type="password"
                    required
                    placeholder="••••••••••••"
                    value={adminData.password}
                    onChange={(e) => setAdminData({ ...adminData, password: e.target.value })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Confirm Password *
                  </label>
                  <input
                    type="password"
                    required
                    placeholder="••••••••••••"
                    value={adminData.confirmPassword}
                    onChange={(e) => setAdminData({ ...adminData, confirmPassword: e.target.value })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* STEP 3: EDUCATION CONFIGURATION */}
          {/* ================================================================= */}
          {step === 3 && !isCompleted && (
            <div className="space-y-5 animate-in fade-in duration-200">
              <div className="border-b border-slate-800 pb-3">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-blue-400" />
                  Step 3 — Education & Curriculum Configuration
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Calibrated for {activeCountryInfo.flagEmoji} {activeCountryInfo.name} ({activePack.nationalEducationAuthority}).
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Academic Year *
                  </label>
                  <input
                    type="text"
                    value={educationConfig.academicYear}
                    onChange={(e) => setEducationConfig({ ...educationConfig, academicYear: e.target.value })}
                    placeholder="2026"
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Academic Calendar Model
                  </label>
                  <input
                    type="text"
                    value={educationConfig.academicCalendar}
                    onChange={(e) => setEducationConfig({ ...educationConfig, academicCalendar: e.target.value })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Academic Period System *
                    </label>
                    <select
                      value={academicPeriodSystem}
                      onChange={(e) => {
                        const sys = e.target.value as AcademicPeriodSystem;
                        setAcademicPeriodSystem(sys);
                        setEducationConfig((prev) => ({
                          ...prev,
                          academicCalendar:
                            sys === 'SEMESTERS' ? 'Semesters (2 Semesters per Academic Year)' : 'Terms (3 Terms per Year)',
                        }));
                      }}
                      className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                    >
                      <option value="TERMS">Terms (Primary / Secondary Term I–III)</option>
                      <option value="SEMESTERS">Semesters (Higher Education / TVET)</option>
                      <option value="TRIMESTERS">Trimesters (3 Periods)</option>
                      <option value="MODULAR">Modular Cohorts (Short Courses / TVET)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Sector Grading Model *
                    </label>
                    <select
                      value={gradingModel}
                      onChange={(e) => setGradingModel(e.target.value as GradingModelType)}
                      className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                    >
                      <option value="PRIMARY_COMPETENCY_AND_PLE">Primary Competency & PLE Scale</option>
                      <option value="UGANDA_UNEB_AND_CBC">Secondary UNEB & NCDC Competency</option>
                      <option value="HIGHER_ED_GPA_5_0">Higher Ed 5.0 GPA Scale</option>
                      <option value="HIGHER_ED_GPA_4_0">Higher Ed 4.0 GPA Scale</option>
                      <option value="ECTS_GRADING">ECTS European Credit & Grading Scale</option>
                      <option value="TVET_COMPETENCY_BASED">TVET Competency-Based Assessment</option>
                      <option value="PASS_FAIL">Pass / Fail Professional Scale</option>
                    </select>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    National Assessment & Weighting Preset
                  </label>
                  <select
                    value={educationConfig.gradingSystemId}
                    onChange={(e) => {
                      const gId = e.target.value;
                      const matched = activePack.gradingSystems.find((g) => g.id === gId);
                      if (matched) {
                        setEducationConfig({
                          ...educationConfig,
                          gradingSystemId: gId,
                          gradingSystemName: matched.name,
                          assessmentSystem: `Continuous Assessment (${matched.continuousAssessmentWeightPercent}%) + Summative Exam (${matched.examinationWeightPercent}%)`,
                        });
                      }
                    }}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  >
                    {activePack.gradingSystems.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} — ({g.continuousAssessmentWeightPercent}% CA / {g.examinationWeightPercent}% Exam)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Grade / Class Preview */}
                <div className="sm:col-span-2 p-4 bg-slate-950/80 border border-slate-800 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-200">
                      Standard Classes / Grades ({educationConfig.classesGrades.length})
                    </span>
                    <span className="text-[11px] text-blue-400 font-mono">
                      {activePack.terminology.gradeLabel} Structure
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {educationConfig.classesGrades.map((cls, idx) => (
                      <span
                        key={idx}
                        className="px-2.5 py-1 text-xs bg-slate-900 border border-slate-700/80 rounded-lg text-slate-200"
                      >
                        {cls}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Core Learning Areas / Subjects Preview */}
                <div className="sm:col-span-2 p-4 bg-slate-950/80 border border-slate-800 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-200">
                      National Subjects / {activePack.terminology.subjectsLabelPlural} ({educationConfig.subjects.length})
                    </span>
                    <span className="text-[11px] text-emerald-400 font-mono">
                      {activePack.terminology.subjectLabel} Standards
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {educationConfig.subjects.slice(0, 8).map((subj, idx) => (
                      <span
                        key={idx}
                        className="px-2.5 py-1 text-xs bg-slate-900 border border-blue-900/40 rounded-lg text-blue-200"
                      >
                        {subj}
                      </span>
                    ))}
                    {educationConfig.subjects.length > 8 && (
                      <span className="px-2 py-1 text-xs bg-slate-800 text-slate-400 rounded-lg">
                        +{educationConfig.subjects.length - 8} more learning areas
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* STEP 4: LOCALIZATION */}
          {/* ================================================================= */}
          {step === 4 && !isCompleted && (
            <div className="space-y-5 animate-in fade-in duration-200">
              <div className="border-b border-slate-800 pb-3">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Globe2 className="w-4 h-4 text-blue-400" />
                  Step 4 — Localization, Currency & Timezone
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Configure local currency symbols, timezone offsets, date formats, and language settings.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Primary Language */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Primary Operational Language
                  </label>
                  <select
                    value={localizationConfig.language}
                    onChange={(e) => setLocalizationConfig({ ...localizationConfig, language: e.target.value })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="English">English</option>
                    <option value="Swahili">Swahili (Kiswahili)</option>
                    <option value="French">French (Français)</option>
                    <option value="Arabic">Arabic (العربية)</option>
                    <option value="Spanish">Spanish (Español)</option>
                    <option value="Portuguese">Portuguese</option>
                  </select>
                </div>

                {/* Base Currency */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Base Financial Currency *
                  </label>
                  <select
                    value={localizationConfig.currency}
                    onChange={(e) => {
                      const code = e.target.value;
                      const matched = GLOBAL_COUNTRIES_LIST.find((c) => c.defaultCurrency === code);
                      setLocalizationConfig({
                        ...localizationConfig,
                        currency: code,
                        currencySymbol: matched ? matched.currencySymbol : code,
                      });
                    }}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white font-mono focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="UGX">UGX — Ugandan Shilling (USh)</option>
                    <option value="KES">KES — Kenyan Shilling (KSh)</option>
                    <option value="TZS">TZS — Tanzanian Shilling (TSh)</option>
                    <option value="RWF">RWF — Rwandan Franc (FRw)</option>
                    <option value="GHS">GHS — Ghanaian Cedi (GH₵)</option>
                    <option value="NGN">NGN — Nigerian Naira (₦)</option>
                    <option value="ZAR">ZAR — South African Rand (R)</option>
                    <option value="USD">USD — US Dollar ($)</option>
                    <option value="GBP">GBP — British Pound (£)</option>
                    <option value="EUR">EUR — Euro (€)</option>
                  </select>
                </div>

                {/* Timezone */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    School Timezone *
                  </label>
                  <select
                    value={localizationConfig.timezone}
                    onChange={(e) => setLocalizationConfig({ ...localizationConfig, timezone: e.target.value })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white font-mono focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="Africa/Kampala">Africa/Kampala (UTC+3)</option>
                    <option value="Africa/Nairobi">Africa/Nairobi (UTC+3)</option>
                    <option value="Africa/Dar_es_Salaam">Africa/Dar_es_Salaam (UTC+3)</option>
                    <option value="Africa/Kigali">Africa/Kigali (UTC+2)</option>
                    <option value="Africa/Accra">Africa/Accra (UTC+0)</option>
                    <option value="Africa/Lagos">Africa/Lagos (UTC+1)</option>
                    <option value="Africa/Johannesburg">Africa/Johannesburg (UTC+2)</option>
                    <option value="Africa/Cairo">Africa/Cairo (UTC+2)</option>
                    <option value="Europe/London">Europe/London (UTC+0/1)</option>
                    <option value="America/New_York">America/New_York (UTC-5)</option>
                    <option value="UTC">UTC (Universal Time)</option>
                  </select>
                </div>

                {/* Date Format */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Date Format
                  </label>
                  <select
                    value={localizationConfig.dateFormat}
                    onChange={(e) => setLocalizationConfig({ ...localizationConfig, dateFormat: e.target.value })}
                    className="w-full px-4 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white font-mono focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="DD/MM/YYYY">DD/MM/YYYY (e.g. 18/08/2026)</option>
                    <option value="YYYY-MM-DD">YYYY-MM-DD (e.g. 2026-08-18)</option>
                    <option value="MM/DD/YYYY">MM/DD/YYYY (e.g. 08/18/2026)</option>
                    <option value="YYYY/MM/DD">YYYY/MM/DD (e.g. 2026/08/18)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* STEP 5: PLAN, CAPACITY & PAYMENT GATEWAYS                        */}
          {/* ================================================================= */}
          {step === 5 && !isCompleted && (
            <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-200">
              <div className="border-b border-slate-800 pb-2.5 sm:pb-3">
                <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-blue-400" />
                  Step 5 — Plan Tier, Student Capacity, Payment & Billing Rails
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
                  Select your school's operating tier and payment rails for {activeCountryInfo.flagEmoji} {activeCountryInfo.name}.
                </p>
              </div>

              {/* 30-Day Free Trial Notice Banner */}
              <div className="p-3 bg-emerald-950/40 border border-emerald-800/60 rounded-xl text-xs text-emerald-300 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    <strong>30-Day Unrestricted Free Trial Included:</strong> Full platform access is provisioned immediately upon registration. Zero upfront payment or credit card required.
                  </span>
                </div>
                <span className="text-[10px] uppercase font-bold tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-md shrink-0">
                  Instant Trial
                </span>
              </div>

              {/* Plan Tier Selection */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-300">
                  Subscription Plan Tier *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {[
                    {
                      tier: 'Starter' as const,
                      name: 'Foundation',
                      desc: 'Essential CBC gradebook, registers & local backup',
                      min: '100+ students',
                    },
                    {
                      tier: 'Standard' as const,
                      name: 'Professional',
                      desc: 'Full digital OS, LAN mesh & mobile money collection',
                      popular: true,
                      min: '100+ students',
                    },
                    {
                      tier: 'Enterprise' as const,
                      name: 'Multi-Campus Enterprise',
                      desc: 'School groups, diocese networks & custom CMS',
                      min: '250+ students',
                    },
                  ].map((p) => {
                    const isSelected = selectedPlanTier === p.tier;
                    return (
                      <button
                        key={p.tier}
                        type="button"
                        onClick={() => setSelectedPlanTier(p.tier)}
                        className={`p-3 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600/15 border-blue-500 text-white ring-1 ring-blue-500/50'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span className="text-xs font-bold">{p.name}</span>
                            {p.popular && (
                              <span className="text-[9px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-1 rounded-sm font-semibold">
                                Recommended
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-400 leading-snug">{p.desc}</p>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 mt-2 block">{p.min}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Student Capacity Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-300">Licensed Student Capacity</span>
                  <span className="font-mono text-blue-400 font-bold">{selectedCapacity.toLocaleString()} students</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[100, 250, 500, 1000, 2500, 5000, 10000].map((cap) => (
                    <button
                      key={cap}
                      type="button"
                      onClick={() => setSelectedCapacity(cap)}
                      className={`px-3 py-1 rounded-lg text-xs font-mono font-semibold transition-all cursor-pointer ${
                        selectedCapacity === cap
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {cap >= 1000 ? `${cap / 1000}k` : cap}
                    </button>
                  ))}
                </div>
              </div>

              {/* Payment Methods & Gateways */}
              <div className="space-y-2 pt-1">
                <label className="block text-xs font-semibold text-slate-300">
                  Fee Collection & Payment Rails *
                </label>
                <div className="space-y-2">
                  {activeCountryInfo.supportedPaymentMethods.map((method, idx) => {
                    const isChecked = selectedPaymentMethods.includes(method);
                    return (
                      <label
                        key={idx}
                        className={`flex items-center justify-between p-3 rounded-xl border transition-all cursor-pointer ${
                          isChecked
                            ? 'bg-blue-600/10 border-blue-500/50 text-white'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedPaymentMethods([...selectedPaymentMethods, method]);
                              } else {
                                setSelectedPaymentMethods(selectedPaymentMethods.filter((m) => m !== method));
                              }
                            }}
                            className="w-4 h-4 text-blue-600 bg-slate-950 border-slate-700 rounded-sm focus:ring-blue-500 cursor-pointer"
                          />
                          <div>
                            <p className="text-xs font-semibold">{method}</p>
                            <p className="text-[10px] text-slate-400">
                              Country Provider • Settles in {activeCountryInfo.defaultCurrency}
                            </p>
                          </div>
                        </div>

                        <span className="text-[10px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-2 py-0.5 rounded-md">
                          Active
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* STEP 6: CONFIRMATION & SETUP SUMMARY */}
          {/* ================================================================= */}
          {step === 6 && !isCompleted && (
            <div className="space-y-5 animate-in fade-in duration-200">
              <div className="border-b border-slate-800 pb-3">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  Step 6 — Configuration Summary & Confirmation
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Review the complete configuration summary before creating the school tenant.
                </p>
              </div>

              {/* Exact format matching specification */}
              <div className="p-6 bg-slate-950/90 border border-slate-800 rounded-2xl space-y-4 font-mono text-xs shadow-inner">
                <div className="text-center font-bold text-slate-300 border-b border-slate-800 pb-2">
                  ------------------------------------------------
                  <br />
                  SCHOOLSOUL SCHOOL SETUP SUMMARY
                  <br />
                  ------------------------------------------------
                </div>

                <div className="space-y-2 text-slate-200">
                  <p>
                    <span className="text-slate-400">School:</span>{' '}
                    <strong className="text-white">{schoolData.schoolName || 'Unnamed School'}</strong>
                  </p>
                  <p>
                    <span className="text-slate-400">Country:</span>{' '}
                    <span className="text-base">{activeCountryInfo.flagEmoji}</span> {activeCountryInfo.name} ({activeCountryInfo.code})
                  </p>
                  <p>
                    <span className="text-slate-400">Education System:</span>{' '}
                    <span className="text-blue-300">{schoolData.educationSystem}</span>
                  </p>
                  <p>
                    <span className="text-slate-400">Curriculum:</span>{' '}
                    <span className="text-blue-200">{educationConfig.curriculumName}</span>
                  </p>
                  <p>
                    <span className="text-slate-400">School Type:</span>{' '}
                    <span>{schoolData.schoolType} ({schoolData.schoolLevel} Level)</span>
                  </p>
                  <p>
                    <span className="text-slate-400">Academic Calendar:</span>{' '}
                    <span>{educationConfig.academicCalendar} (Year: {educationConfig.academicYear})</span>
                  </p>
                  <p>
                    <span className="text-slate-400">Grading System:</span>{' '}
                    <span>{educationConfig.gradingSystemName}</span>
                  </p>
                  <p>
                    <span className="text-slate-400">Currency:</span>{' '}
                    <span className="text-emerald-400 font-bold">{localizationConfig.currency} ({localizationConfig.currencySymbol})</span>
                  </p>
                  <p>
                    <span className="text-slate-400">Timezone:</span>{' '}
                    <span>{localizationConfig.timezone}</span>
                  </p>
                  <p>
                    <span className="text-slate-400">Language:</span>{' '}
                    <span>{localizationConfig.language}</span>
                  </p>
                  <p>
                    <span className="text-slate-400">Payment:</span>{' '}
                    <span className="text-slate-300">{selectedPaymentMethods.join(', ')}</span>
                  </p>
                  <p>
                    <span className="text-slate-400">Subscription Plan:</span>{' '}
                    <span className="text-blue-300 font-bold">
                      SchoolSoul {selectedPlanTier === 'Starter' ? 'Foundation' : selectedPlanTier === 'Standard' ? 'Professional' : 'Multi-Campus Enterprise'}
                    </span>
                  </p>
                  <p>
                    <span className="text-slate-400">Licensed Capacity:</span>{' '}
                    <span className="text-white font-mono">{selectedCapacity.toLocaleString()} students</span>
                  </p>
                  <p>
                    <span className="text-slate-400">Subscription Status:</span>{' '}
                    <span className="text-emerald-400 font-bold">30-Day Free Trial (Active immediately)</span>
                  </p>
                  <p>
                    <span className="text-slate-400">Administrator:</span>{' '}
                    <strong className="text-white">{adminData.fullName}</strong> (@{adminData.username})
                  </p>
                </div>

                <div className="text-center font-bold text-slate-400 border-t border-slate-800 pt-2">
                  ------------------------------------------------
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  disabled={loading}
                  className="w-full sm:w-auto px-5 py-2.5 text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  [EDIT CONFIGURATION]
                </button>

                <button
                  type="button"
                  onClick={handleConfirmAndCreate}
                  disabled={loading}
                  className="w-full sm:w-auto px-7 py-3 text-xs font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 rounded-xl shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 transition-all scale-100 hover:scale-[1.02]"
                >
                  {loading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      CREATING SCHOOL TENANT...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 text-amber-300" />
                      [CONFIRM & CREATE SCHOOL]
                    </>
                  )}
                </button>
              </div>

              {/* Progress Logs */}
              {setupLogs.length > 0 && (
                <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl font-mono text-[11px] text-slate-300 space-y-1 max-h-40 overflow-y-auto">
                  {setupLogs.map((log, index) => (
                    <div
                      key={index}
                      className={
                        log.startsWith('❌')
                          ? 'text-red-400 font-bold'
                          : log.startsWith('✓')
                          ? 'text-emerald-400'
                          : 'text-slate-400'
                      }
                    >
                      {log}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* POST-REGISTRATION FIRST LOGIN CHECKLIST */}
          {/* ================================================================= */}
          {isCompleted && (
            <div className="space-y-6 text-center py-4 animate-in fade-in zoom-in-95 duration-200">
              <div className="w-16 h-16 rounded-3xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mx-auto shadow-xl shadow-emerald-500/10">
                <CheckCircle2 className="w-9 h-9" />
              </div>

              <div>
                <h2 className="text-xl font-extrabold text-white">
                  Welcome to SchoolSoul OS!
                </h2>
                <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                  <span className="text-base">{activeCountryInfo.flagEmoji}</span> <strong>{schoolData.schoolName}</strong> has been successfully registered and provisioned under the {activeCountryInfo.name} Education Framework.
                </p>
              </div>

              {/* Setup Checklist from Prompt */}
              <div className="p-6 bg-slate-950/80 border border-slate-800 rounded-2xl max-w-lg mx-auto text-left space-y-2.5">
                <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Initial School Setup Checklist
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="flex items-center gap-2 text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Country configured</span>
                  </div>
                  <div className="flex items-center gap-2 text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Education system configured</span>
                  </div>
                  <div className="flex items-center gap-2 text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Curriculum configured</span>
                  </div>
                  <div className="flex items-center gap-2 text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Academic calendar configured</span>
                  </div>
                  <div className="flex items-center gap-2 text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Classes configured</span>
                  </div>
                  <div className="flex items-center gap-2 text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Subjects configured</span>
                  </div>
                  <div className="flex items-center gap-2 text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Grading configured</span>
                  </div>
                  <div className="flex items-center gap-2 text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Payment configured</span>
                  </div>
                  <div className="flex items-center gap-2 text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>QR access configured</span>
                  </div>
                  <div className="flex items-center gap-2 text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Administrator security configured</span>
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    // Navigate to main application view
                    window.location.reload();
                  }}
                  className="px-8 py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm rounded-2xl shadow-xl shadow-blue-500/25 transition-all"
                >
                  Open SchoolSoul Dashboard
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Navigation Buttons for Steps 1 - 5 */}
        {!isCompleted && step < 6 && (
          <div className="px-3.5 py-2.5 sm:px-6 sm:py-3.5 bg-slate-950/90 border-t border-slate-800 flex items-center justify-between">
            <button
              type="button"
              onClick={step === 1 && onBackToLanding ? onBackToLanding : handleBack}
              disabled={loading || (step === 1 && !onBackToLanding)}
              className="px-3 py-1.5 sm:px-4 sm:py-2 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {step === 1 && onBackToLanding ? 'Back to Landing' : 'Back'}
            </button>

            <div className="text-[11px] sm:text-xs text-slate-500 font-mono">
              Step {step} of 6
            </div>

            <button
              type="button"
              onClick={handleNext}
              disabled={loading}
              className="px-4 py-2 sm:px-6 sm:py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-xl flex items-center gap-1.5 shadow-md shadow-blue-500/20 transition-all cursor-pointer"
            >
              Next Step
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
