import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  GraduationCap,
  KeyRound,
  Lock,
  Mail,
  Moon,
  RefreshCw,
  Save,
  School,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
  AlertCircle,
  Globe,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { PasswordInput } from '../components/ui/PasswordInput';
import { Select } from '../components/ui/Select';
import { SchoolSoulMarkSVG } from '../components/common/SchoolSoulLogo';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import type {
  AcademicPeriodSystem,
  EducationSector,
  GradingModelType,
  InstitutionSubType,
  V17InstitutionRecord,
  V17RegistrationRecord,
} from '../types';
import {
  checkInstitutionRegistrationStatus,
  fetchOnboardingDraft,
  provisionInstitutionOnboarding,
  registerInstitutionOnboarding,
  saveOnboardingDraft,
  verifyInstitutionOnboarding,
} from '../services/v17OnboardingApi';
import { fetchPublicV19Countries, fetchPublicV19Languages } from '../services/v19FrameworkApi';

interface SectorRegistrationPageProps {
  initialSector?: EducationSector;
  onBackToWelcome: () => void;
  onGoToSignIn: (prefillUsername?: string) => void;
  onGoToJoinExisting: () => void;
}

const SECTOR_META: Record<
  EducationSector,
  {
    title: string;
    shortTitle: string;
    subtitle: string;
    accentBg: string;
    accentBorder: string;
    accentText: string;
    defaultSubType: InstitutionSubType;
    defaultPeriodSystem: AcademicPeriodSystem;
    defaultGradingModel: GradingModelType;
    defaultRole: string;
    roles: string[];
    subTypes: Array<{ value: InstitutionSubType; label: string; description: string }>;
  }
> = {
  PRIMARY: {
    title: 'Primary & Nursery Education',
    shortTitle: 'Primary & Nursery',
    subtitle: 'Baby Class, Middle, Top Class & Primary 1–Primary 7',
    accentBg: 'bg-emerald-50 dark:bg-emerald-950/30',
    accentBorder: 'border-emerald-200 dark:border-emerald-800/70',
    accentText: 'text-emerald-700 dark:text-emerald-300',
    defaultSubType: 'NURSERY_PRIMARY',
    defaultPeriodSystem: 'TERMS',
    defaultGradingModel: 'PRIMARY_COMPETENCY_AND_PLE',
    defaultRole: 'Headteacher',
    roles: ['Headteacher', 'School Owner', 'Administrator'],
    subTypes: [
      { value: 'NURSERY_PRIMARY', label: 'Nursery & Primary (Baby–P7)', description: 'Combined Early Childhood Development and Primary 1–7 school' },
      { value: 'PRIMARY', label: 'Primary School Only (P1–P7)', description: 'Lower and Upper Primary streams leading to PLE' },
      { value: 'NURSERY', label: 'Nursery / Kindergarten Only', description: 'Baby, Middle, and Top Class care and play-based milestones' },
    ],
  },
  SECONDARY: {
    title: 'Secondary Education',
    shortTitle: 'Secondary (O & A-Level)',
    subtitle: 'Senior 1–Senior 4 (O-Level) & Senior 5–Senior 6 (A-Level)',
    accentBg: 'bg-blue-50 dark:bg-blue-950/30',
    accentBorder: 'border-blue-200 dark:border-blue-800/70',
    accentText: 'text-blue-700 dark:text-blue-300',
    defaultSubType: 'O_AND_A_LEVEL',
    defaultPeriodSystem: 'TERMS',
    defaultGradingModel: 'UGANDA_UNEB_AND_CBC',
    defaultRole: 'Headteacher',
    roles: ['Headteacher', 'School Owner', 'Administrator', 'Academic Administrator'],
    subTypes: [
      { value: 'O_AND_A_LEVEL', label: 'O-Level & A-Level (S1–S6)', description: 'Full Lower Secondary NCDC/UNEB plus Senior 5–6 subject combinations' },
      { value: 'O_LEVEL', label: 'O-Level Only (S1–S4)', description: 'Lower Secondary NCDC Competency-Based & UCE examination track' },
      { value: 'A_LEVEL', label: 'A-Level Only (S5–S6)', description: 'Upper Secondary Principal & Subsidiary combination academy' },
    ],
  },
  HIGHER_EDUCATION: {
    title: 'Higher Education & TVET',
    shortTitle: 'Higher Ed & TVET',
    subtitle: 'Universities, Colleges, Technical & Vocational Institutions',
    accentBg: 'bg-indigo-50 dark:bg-indigo-950/30',
    accentBorder: 'border-indigo-200 dark:border-indigo-800/70',
    accentText: 'text-indigo-700 dark:text-indigo-300',
    defaultSubType: 'UNIVERSITY',
    defaultPeriodSystem: 'SEMESTERS',
    defaultGradingModel: 'HIGHER_ED_GPA_5_0',
    defaultRole: 'Vice Chancellor',
    roles: ['Vice Chancellor', 'Academic Registrar', 'School Owner', 'Administrator'],
    subTypes: [
      { value: 'UNIVERSITY', label: 'University', description: 'Campuses, Faculties, Senate governance, Programmes & GPA Degree Audit' },
      { value: 'COLLEGE', label: 'Diploma / Certificate College', description: 'Teacher training, business, nursing, or diploma institutes' },
      { value: 'TECHNICAL_VOCATIONAL', label: 'TVET / Technical & Vocational', description: 'Workshops, industrial training, trades & UBTEB/CBET competency' },
    ],
  },
};

const FALLBACK_COUNTRIES = [
  { code: 'UG', name: 'Uganda', defaultLanguageCode: 'en' },
  { code: 'KE', name: 'Kenya', defaultLanguageCode: 'en' },
  { code: 'TZ', name: 'Tanzania', defaultLanguageCode: 'sw' },
  { code: 'RW', name: 'Rwanda', defaultLanguageCode: 'en' },
  { code: 'BI', name: 'Burundi', defaultLanguageCode: 'fr' },
  { code: 'CD', name: 'Democratic Republic of the Congo', defaultLanguageCode: 'fr' },
  { code: 'SS', name: 'South Sudan', defaultLanguageCode: 'en' },
  { code: 'ET', name: 'Ethiopia', defaultLanguageCode: 'en' },
  { code: 'GH', name: 'Ghana', defaultLanguageCode: 'en' },
  { code: 'NG', name: 'Nigeria', defaultLanguageCode: 'en' },
  { code: 'ZA', name: 'South Africa', defaultLanguageCode: 'en' },
  { code: 'INTL', name: 'International / UNESCO ISCED', defaultLanguageCode: 'en' },
  { code: 'GB', name: 'United Kingdom', defaultLanguageCode: 'en' },
  { code: 'US', name: 'United States', defaultLanguageCode: 'en' },
];

const LANGUAGE_OPTIONS = [
  { value: 'en', label: 'English (LTR)' },
  { value: 'sw', label: 'Kiswahili (LTR)' },
  { value: 'fr', label: 'Français (LTR)' },
  { value: 'ar', label: 'العربية / Arabic (RTL)' },
  { value: 'pt', label: 'Português (LTR)' },
];

const DRAFT_STORAGE_KEY = 'schoolsoul_v17_onboarding_draft_id';

export const SectorRegistrationPage: React.FC<SectorRegistrationPageProps> = ({
  initialSector = 'SECONDARY',
  onBackToWelcome,
  onGoToSignIn,
  onGoToJoinExisting,
}) => {
  const { theme, toggleTheme } = useTheme();
  const { showSuccess, showError } = useToast();

  const [step, setStep] = useState<number>(1);
  const [sector, setSector] = useState<EducationSector>(initialSector);
  const meta = SECTOR_META[sector];

  const [subType, setSubType] = useState<InstitutionSubType>(meta.defaultSubType);
  const [academicPeriodSystem, setAcademicPeriodSystem] = useState<AcademicPeriodSystem>(meta.defaultPeriodSystem);
  const [gradingModel, setGradingModel] = useState<GradingModelType>(meta.defaultGradingModel);
  const [creditUnitLabel, setCreditUnitLabel] = useState<'CU' | 'ECTS' | 'Credits'>('CU');

  // Step 2: Institution details
  const [countriesCatalog, setCountriesCatalog] = useState<Array<{
    code: string;
    name: string;
    defaultLanguageCode: string;
    currencyCode?: string;
    timeZone?: string;
    authority?: string;
    calendarSystem?: string;
    approvalStatus?: string;
    version?: string;
  }>>(FALLBACK_COUNTRIES);
  const [languagesCatalog, setLanguagesCatalog] = useState<Array<{
    value: string;
    label: string;
    direction: 'ltr' | 'rtl';
    nativeName: string;
  }>>(
    LANGUAGE_OPTIONS.map((l) => ({
      value: l.value,
      label: l.label,
      direction: l.value === 'ar' ? 'rtl' : 'ltr',
      nativeName: l.label,
    }))
  );
  const [catalogStatus, setCatalogStatus] = useState<'loading' | 'loaded' | 'empty' | 'error'>('loading');
  const [catalogError, setCatalogError] = useState<string>('');
  const [schoolName, setSchoolName] = useState('');
  const [countryCode, setCountryCode] = useState('UG');
  const [preferredLanguage, setPreferredLanguage] = useState('en');
  const [langManuallyChosen, setLangManuallyChosen] = useState(false);
  const [district, setDistrict] = useState('');
  const [physicalAddress, setPhysicalAddress] = useState('');
  const [officialEmail, setOfficialEmail] = useState('');
  const [officialPhone, setOfficialPhone] = useState('+256 ');

  // Sector-specific options
  const [enableALevelCombinations, setEnableALevelCombinations] = useState(true);
  const [enableBoarding, setEnableBoarding] = useState(false);
  const [nurseryCareMode, setNurseryCareMode] = useState(true);
  const [enableTvetWorkshops, setEnableTvetWorkshops] = useState(false);

  // Step 3: Owner account
  const [ownerFullName, setOwnerFullName] = useState('');
  const [ownerRole, setOwnerRole] = useState(meta.defaultRole);
  const [ownerUsername, setOwnerUsername] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('+256 ');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [ownerConfirmPassword, setOwnerConfirmPassword] = useState('');

  // Draft & Submission State
  const [draftId, setDraftId] = useState<string>(() => {
    try {
      return sessionStorage.getItem(DRAFT_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [resumeDraftInput, setResumeDraftInput] = useState('');
  const [savingDraft, setSavingDraft] = useState(false);

  // Registration -> Verification -> Provisioning state
  const [registration, setRegistration] = useState<V17RegistrationRecord | null>(null);
  const [devCode, setDevCode] = useState<string>('');
  const [verificationCode, setVerificationCode] = useState('');
  const [provisionedInstitution, setProvisionedInstitution] = useState<V17InstitutionRecord | null>(null);
  const [provisionedUsername, setProvisionedUsername] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Sync defaults when sector changes before submission
  const handleSelectSector = (nextSector: EducationSector) => {
    if (registration) return;
    const nextMeta = SECTOR_META[nextSector];
    setSector(nextSector);
    setSubType(nextMeta.defaultSubType);
    setAcademicPeriodSystem(nextMeta.defaultPeriodSystem);
    setGradingModel(nextMeta.defaultGradingModel);
    setOwnerRole(nextMeta.defaultRole);
    setEnableALevelCombinations(nextSector === 'SECONDARY' && nextMeta.defaultSubType !== 'O_LEVEL');
    setEnableTvetWorkshops(false);
    setError('');
  };

  // Sync subType adjustments
  const handleSubTypeChange = (nextSubType: InstitutionSubType) => {
    setSubType(nextSubType);
    if (sector === 'SECONDARY') {
      setEnableALevelCombinations(nextSubType !== 'O_LEVEL');
    }
    if (sector === 'HIGHER_EDUCATION' && nextSubType === 'TECHNICAL_VOCATIONAL') {
      setGradingModel('TVET_COMPETENCY_BASED');
      setEnableTvetWorkshops(true);
    } else if (sector === 'HIGHER_EDUCATION' && nextSubType === 'UNIVERSITY') {
      setGradingModel('HIGHER_ED_GPA_5_0');
    }
  };

  // Load dynamic V19 public country and language catalogs
  const loadPublicCatalogs = () => {
    setCatalogStatus('loading');
    setCatalogError('');
    Promise.all([fetchPublicV19Countries(), fetchPublicV19Languages()])
      .then(([countriesRes, languagesRes]) => {
        let gotCountries = false;
        if (Array.isArray(countriesRes?.countries) && countriesRes.countries.length > 0) {
          gotCountries = true;
          const dynamicList = countriesRes.countries.map((c: any) => ({
            code: c.countryCode,
            name: c.countryName,
            defaultLanguageCode: c.defaultLanguageCode || 'en',
            currencyCode: c.currency?.code || c.currencyCode,
            timeZone: c.timeZone,
            authority: c.nationalEducationAuthority,
            calendarSystem: c.calendar?.academicPeriodSystem,
            approvalStatus: c.approvalStatus,
            version: c.version,
          }));
          setCountriesCatalog(dynamicList);
        }
        if (Array.isArray(languagesRes?.languages) && languagesRes.languages.length > 0) {
          setLanguagesCatalog(
            languagesRes.languages.map((l: any) => ({
              value: l.code,
              label: `${l.nativeName || l.name} (${String(l.code).toUpperCase()} · ${String(l.direction || 'ltr').toUpperCase()})`,
              direction: l.direction === 'rtl' ? 'rtl' : 'ltr',
              nativeName: l.nativeName || l.name,
            }))
          );
        }
        setCatalogStatus(gotCountries ? 'loaded' : 'empty');
      })
      .catch((err: any) => {
        setCatalogStatus('error');
        setCatalogError(err?.message || 'Unable to load live country and language catalogs. Using offline defaults.');
      });
  };

  useEffect(() => {
    loadPublicCatalogs();
  }, []);

  // Auto-restore draft if present and empty form
  useEffect(() => {
    if (!draftId || schoolName || registration) return;
    fetchOnboardingDraft(draftId)
      .then((res) => {
        if (res.draft && res.draft.status === 'DRAFT' && res.draft.sector === initialSector) {
          const p = res.draft.payload || {};
          setSector(res.draft.sector);
          if (res.draft.institutionSubType) setSubType(res.draft.institutionSubType);
          if (p.institutionName) setSchoolName(p.institutionName);
          if (p.countryCode) setCountryCode(p.countryCode);
          if (p.preferredLanguage) setPreferredLanguage(p.preferredLanguage);
          if (p.district) setDistrict(p.district);
          if (p.contactEmail) setOfficialEmail(p.contactEmail);
          if (p.contactPhone) setOfficialPhone(p.contactPhone);
        }
      })
      .catch(() => {});
  }, [draftId, initialSector, schoolName, registration]);

  const selectedCountry = useMemo(
    () => countriesCatalog.find((c) => c.code === countryCode) || countriesCatalog[0],
    [countryCode, countriesCatalog]
  );

  const selectedLangOption = useMemo(
    () => languagesCatalog.find((l) => l.value === preferredLanguage) || languagesCatalog[0],
    [preferredLanguage, languagesCatalog]
  );

  const handleSaveDraft = async () => {
    setSavingDraft(true);
    setError('');
    try {
      const res = await saveOnboardingDraft({
        draftId: draftId || undefined,
        selectedSector: sector,
        institutionSubType: subType,
        institutionName: schoolName,
        country: selectedCountry.name,
        countryCode: selectedCountry.code,
        preferredLanguage,
        district,
        contactEmail: officialEmail,
        contactPhone: officialPhone,
        sectorConfiguration: {
          academicPeriodSystem,
          gradingModel,
          creditUnitLabel,
          enableALevelCombinations,
          enableBoarding,
          nurseryCareMode,
          enableTvetWorkshops,
        },
        currentStep: step,
      });
      setDraftId(res.draft.id);
      try {
        sessionStorage.setItem(DRAFT_STORAGE_KEY, res.draft.id);
      } catch {
        // ignore storage errors
      }
      showSuccess('Draft Saved', `Registration draft ${res.draft.id} saved securely.`);
    } catch (err: any) {
      setError(err.message || 'Could not save draft');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleResumeDraftById = async () => {
    if (!resumeDraftInput.trim()) return;
    setError('');
    try {
      const q = resumeDraftInput.trim();
      if (q.toUpperCase().startsWith('SS-') || q.toUpperCase().startsWith('REG-')) {
        const statusRes = await checkInstitutionRegistrationStatus(q);
        setError(
          `Reference ${statusRes.registration.registrationReference} (${statusRes.registration.schoolName}) is currently ${statusRes.registration.registrationStatus}. Please sign in or use the Status Lookup modal.`
        );
        return;
      }
      const res = await fetchOnboardingDraft(q);
      const d = res.draft;
      const p = d.payload || {};
      setDraftId(d.id);
      setSector(d.sector);
      if (d.institutionSubType) setSubType(d.institutionSubType);
      if (p.institutionName) setSchoolName(p.institutionName);
      if (p.countryCode) setCountryCode(p.countryCode);
      if (p.preferredLanguage) setPreferredLanguage(p.preferredLanguage);
      if (p.district) setDistrict(p.district);
      if (p.contactEmail) setOfficialEmail(p.contactEmail);
      if (p.contactPhone) setOfficialPhone(p.contactPhone);
      if (d.currentStep && d.currentStep >= 1 && d.currentStep <= 3) setStep(d.currentStep);
      showSuccess('Draft Loaded', `Resumed registration for ${p.institutionName || d.sector}.`);
    } catch (err: any) {
      setError(err.message || 'Draft not found');
    }
  };

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!schoolName.trim() || schoolName.trim().length < 3) {
      setError('Institution name is required (at least 3 characters).');
      return;
    }
    if (!officialEmail.trim() || !officialEmail.includes('@')) {
      setError('A valid official institution email is required.');
      return;
    }
    if (!ownerFullName.trim() || ownerUsername.trim().length < 3) {
      setError('Executive administrator full name and username (3+ chars) are required.');
      return;
    }
    if (!ownerPassword || ownerPassword.length < 8) {
      setError('Administrator password must be at least 8 characters long.');
      return;
    }
    if (ownerPassword !== ownerConfirmPassword) {
      setError('Administrator passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await registerInstitutionOnboarding({
        draftId: draftId || undefined,
        selectedSector: sector,
        institutionSubType: subType,
        schoolName: schoolName.trim(),
        country: selectedCountry.name,
        countryCode: selectedCountry.code,
        preferredLanguage,
        district: district.trim(),
        physicalAddress: physicalAddress.trim(),
        officialEmail: officialEmail.trim(),
        officialPhone: officialPhone.trim(),
        academicPeriodSystem,
        gradingModel,
        creditUnitLabel: sector === 'HIGHER_EDUCATION' ? creditUnitLabel : undefined,
        enableALevelCombinations: sector === 'SECONDARY' && subType !== 'O_LEVEL' && enableALevelCombinations,
        sectorConfiguration: {
          enableBoarding,
          nurseryCareMode,
          enableTvetWorkshops,
        },
        ownerFullName: ownerFullName.trim(),
        ownerUsername: ownerUsername.trim(),
        ownerEmail: (ownerEmail || officialEmail).trim(),
        ownerPhone: ownerPhone.trim(),
        ownerRole,
        ownerPassword,
      });

      setRegistration(res.registration);
      setDevCode(res.devVerificationCode || '');
      if (res.devVerificationCode) {
        setVerificationCode(res.devVerificationCode);
      }
      setOwnerPassword('');
      setOwnerConfirmPassword('');
      setStep(4);
      showSuccess('Registration Submitted', `Reference: ${res.registration.referenceCode}`);
    } catch (err: any) {
      setError(err.message || 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!registration) return;
    if (!verificationCode.trim()) {
      setError('Enter the verification code sent to your registration contact.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const verifyRes = await verifyInstitutionOnboarding({
        reference: registration.referenceCode,
        verificationCode: verificationCode.trim(),
      });
      setRegistration(verifyRes.registration);
      showSuccess('Verification Confirmed', 'Provisioning your dedicated sector environment...');

      const provRes = await provisionInstitutionOnboarding({
        reference: registration.referenceCode,
      });
      setProvisionedInstitution(provRes.institution);
      setRegistration(provRes.registration);
      setProvisionedUsername(provRes.ownerUsername);
      try {
        sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // ignore
      }
      setStep(5);
    } catch (err: any) {
      setError(err.message || 'Verification failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryProvisioning = async () => {
    if (!registration) return;
    setSubmitting(true);
    setError('');
    try {
      const provRes = await provisionInstitutionOnboarding({
        reference: registration.referenceCode,
      });
      setProvisionedInstitution(provRes.institution);
      setRegistration(provRes.registration);
      setProvisionedUsername(provRes.ownerUsername);
      setStep(5);
    } catch (err: any) {
      setError(err.message || 'Provisioning retry failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      id="sector-registration-page"
      className="min-h-screen flex flex-col justify-between bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors"
    >
      {/* Top Bar */}
      <header className="shrink-0 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6">
        <div className="max-w-5xl mx-auto h-full flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToWelcome}
              data-testid="reg-back-welcome-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Change Sector</span>
            </button>
            <div className="hidden sm:flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-slate-900 flex items-center justify-center">
                <SchoolSoulMarkSVG size={18} idPrefix="ss-reg-hdr" />
              </div>
              <span className="text-xs font-black uppercase tracking-tight">SchoolSoul OS · Institution Setup</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onGoToJoinExisting}
              className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 px-2.5 py-1.5 cursor-pointer"
            >
              Join Existing School
            </button>
            <button
              type="button"
              onClick={() => onGoToSignIn()}
              className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline px-2 py-1.5 cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="grow max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Selected Sector Banner */}
        <section className={`rounded-2xl border p-4 sm:p-5 ${meta.accentBg} ${meta.accentBorder}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className={`text-[11px] font-black uppercase tracking-wider ${meta.accentText}`}>
                  Selected Education Sector
                </span>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  · Dedicated Environment
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                Register {meta.title} Institution
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                {meta.subtitle}. Once activated, your workspace locks cleanly to this environment.
              </p>
            </div>

            {!registration && step < 4 && (
              <div className="flex flex-wrap gap-1.5 shrink-0">
                {(['PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION'] as EducationSector[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => handleSelectSector(s)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      sector === s
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-900 dark:border-white'
                        : 'bg-white/80 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                    }`}
                  >
                    {SECTOR_META[s].shortTitle}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Stepper */}
        <nav aria-label="Registration steps" className="grid grid-cols-5 gap-2">
          {[
            { num: 1, label: 'Sector Type' },
            { num: 2, label: 'Institution' },
            { num: 3, label: 'Owner Account' },
            { num: 4, label: 'Verify' },
            { num: 5, label: 'Activated' },
          ].map((item) => {
            const active = step === item.num;
            const completed = step > item.num;
            return (
              <div
                key={item.num}
                className={`rounded-xl border px-2.5 py-2 text-center transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : completed
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500'
                }`}
              >
                <div className="text-[11px] font-black">{completed ? '✓' : item.num}</div>
                <div className="text-[10px] sm:text-xs font-bold truncate">{item.label}</div>
              </div>
            );
          })}
        </nav>

        {/* Error Banner */}
        {error && (
          <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3.5 flex items-start gap-2.5 text-xs sm:text-sm text-rose-800 dark:text-rose-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {/* Main Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm p-5 sm:p-7 space-y-6">
          {/* STEP 1: INSTITUTION TYPE & ACADEMIC STRUCTURE */}
          {step === 1 && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="text-lg font-black text-slate-900 dark:text-white">
                    1. Choose Institutional Category
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tailors grade levels, curriculum standards, and navigation modules to your exact model.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={resumeDraftInput}
                    onChange={(e) => setResumeDraftInput(e.target.value)}
                    placeholder="Draft ID (draft-...)"
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 w-36"
                  />
                  <Button type="button" size="sm" variant="outline" onClick={handleResumeDraftById}>
                    Resume
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {meta.subTypes.map((st) => {
                  const selected = subType === st.value;
                  return (
                    <button
                      key={st.value}
                      type="button"
                      data-testid={`subtype-${st.value}`}
                      onClick={() => handleSubTypeChange(st.value)}
                      className={`text-left p-4 rounded-xl border-2 transition-all cursor-pointer space-y-1.5 ${
                        selected
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-extrabold text-slate-900 dark:text-white">{st.label}</span>
                        {selected && <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{st.description}</p>
                    </button>
                  );
                })}
              </div>

              {/* Sector-Specific Academic Options */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                {sector === 'HIGHER_EDUCATION' ? (
                  <>
                    <Select
                      label="Academic Calendar Structure"
                      value={academicPeriodSystem}
                      onChange={(e) => setAcademicPeriodSystem(e.target.value as AcademicPeriodSystem)}
                      options={[
                        { value: 'SEMESTERS', label: 'Semesters (Semester 1 & 2)' },
                        { value: 'TERMS', label: 'Terms / Trimesters' },
                        { value: 'MODULAR', label: 'Modular Competency Intakes' },
                      ]}
                    />
                    <Select
                      label="Grading & Assessment Model"
                      value={gradingModel}
                      onChange={(e) => {
                        const val = e.target.value as GradingModelType;
                        setGradingModel(val);
                        if (val === 'ECTS_GRADING') setCreditUnitLabel('ECTS');
                      }}
                      options={[
                        { value: 'HIGHER_ED_GPA_5_0', label: 'GPA 5.0 University Scale (Uganda / EA)' },
                        { value: 'HIGHER_ED_GPA_4_0', label: 'GPA 4.0 Scale' },
                        { value: 'ECTS_GRADING', label: 'ECTS European Credit Transfer Scale' },
                        { value: 'TVET_COMPETENCY_BASED', label: 'TVET Competency Assessment (COMP / NYC)' },
                      ]}
                    />
                  </>
                ) : (
                  <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {sector === 'PRIMARY' && (
                      <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={nurseryCareMode}
                          onChange={(e) => setNurseryCareMode(e.target.checked)}
                          className="mt-1 rounded border-slate-300"
                        />
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            Enable Early Childhood, Guardian Pickup & Sick-Bay
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Tracks Nursery developmental milestones and verified gate pickups.
                          </div>
                        </div>
                      </label>
                    )}
                    {sector === 'SECONDARY' && subType !== 'O_LEVEL' && (
                      <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={enableALevelCombinations}
                          onChange={(e) => setEnableALevelCombinations(e.target.checked)}
                          className="mt-1 rounded border-slate-300"
                        />
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            Enable A-Level Subject Combinations (S5–S6)
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Configures Principal/Subsidiary combinations (PCM, PCB, HEG, etc.).
                          </div>
                        </div>
                      </label>
                    )}
                    {sector === 'SECONDARY' && (
                      <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={enableBoarding}
                          onChange={(e) => setEnableBoarding(e.target.checked)}
                          className="mt-1 rounded border-slate-300"
                        />
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            Enable Boarding Houses & Exeat Passes
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Dormitory bed allocation, warden logs, and learner exeat approvals.
                          </div>
                        </div>
                      </label>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                <Button type="button" variant="outline" size="sm" onClick={handleSaveDraft} isLoading={savingDraft} iconLeading={<Save className="w-3.5 h-3.5" />}>
                  Save Draft
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  data-testid="reg-step1-next"
                  onClick={() => setStep(2)}
                  iconTrailing={<ArrowRight className="w-4 h-4" />}
                >
                  Continue to Institution Profile
                </Button>
              </div>
            </div>
          )}

          {/* STEP 2: INSTITUTION PROFILE */}
          {step === 2 && (
            <div className="space-y-5">
              <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-lg font-black text-slate-900 dark:text-white">
                  2. Institution Identity & Contact
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Official details used on your transcripts, report cards, fee receipts, and credential verification.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <Input
                    label="Official Institution Name"
                    required
                    data-testid="reg-school-name"
                    placeholder={
                      sector === 'PRIMARY'
                        ? 'e.g., Kampala Bright Beginnings Primary School'
                        : sector === 'SECONDARY'
                        ? 'e.g., St. Francis Model High School'
                        : 'e.g., East African Institute of Technology'
                    }
                    value={schoolName}
                    onChange={(e) => setSchoolName(e.target.value)}
                  />
                </div>

                <Select
                  label="Country"
                  value={countryCode}
                  onChange={(e) => {
                    const nextCC = e.target.value;
                    setCountryCode(nextCC);
                    const matched = countriesCatalog.find((c) => c.code === nextCC);
                    if (!langManuallyChosen && matched?.defaultLanguageCode) {
                      setPreferredLanguage(matched.defaultLanguageCode);
                    }
                  }}
                  options={countriesCatalog.map((c) => ({ value: c.code, label: `${c.name} (${c.code})` }))}
                />

                <Select
                  label="Preferred Institutional Language"
                  value={preferredLanguage}
                  onChange={(e) => {
                    setLangManuallyChosen(true);
                    setPreferredLanguage(e.target.value);
                  }}
                  options={languagesCatalog.map((l) => ({ value: l.value, label: l.label }))}
                />

                {/* V19 Dynamic Country & Language Pack Status / Preview */}
                <div
                  data-testid="onboarding-country-lang-preview"
                  dir={selectedLangOption?.direction || 'ltr'}
                  className="sm:col-span-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 p-3.5 text-xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                      <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>
                        {selectedCountry.name} ({selectedCountry.code})
                        {selectedCountry.version ? ` · Pack v${selectedCountry.version}` : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {catalogStatus === 'loading' && (
                        <span className="text-[11px] text-slate-500">Loading live catalogs...</span>
                      )}
                      {catalogStatus === 'loaded' && (
                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          {countriesCatalog.length} countries · {languagesCatalog.length} languages live
                        </span>
                      )}
                      {(catalogStatus === 'error' || catalogStatus === 'empty') && (
                        <button
                          type="button"
                          onClick={loadPublicCatalogs}
                          className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          Retry Live Catalog
                        </button>
                      )}
                    </div>
                  </div>
                  {catalogError && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">{catalogError}</p>
                  )}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                    <div>
                      <span className="text-slate-400 block">Currency</span>
                      <strong className="text-slate-800 dark:text-slate-100">{selectedCountry.currencyCode || 'Configured on activation'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Calendar</span>
                      <strong className="text-slate-800 dark:text-slate-100">{selectedCountry.calendarSystem || academicPeriodSystem}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Direction</span>
                      <strong className="text-slate-800 dark:text-slate-100">{(selectedLangOption?.direction || 'ltr').toUpperCase()} ({preferredLanguage.toUpperCase()})</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Sector Lock</span>
                      <strong className="text-slate-800 dark:text-slate-100">{sector} (Locked)</strong>
                    </div>
                  </div>
                  {selectedCountry.authority && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Authority: <span className="font-medium text-slate-700 dark:text-slate-200">{selectedCountry.authority}</span>
                    </p>
                  )}
                </div>

                <Input
                  label="District / City"
                  placeholder="e.g., Kampala / Wakiso"
                  data-testid="reg-district"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                />

                <Input
                  label="Official Institution Email"
                  type="email"
                  required
                  data-testid="reg-official-email"
                  placeholder="admin@institution.ac.ug"
                  value={officialEmail}
                  onChange={(e) => setOfficialEmail(e.target.value)}
                />

                <Input
                  label="Official Phone Number"
                  type="tel"
                  data-testid="reg-official-phone"
                  placeholder="+256 700 000 000"
                  value={officialPhone}
                  onChange={(e) => setOfficialPhone(e.target.value)}
                />

                <div className="sm:col-span-2">
                  <Input
                    label="Physical Address / Campus Location (Optional)"
                    placeholder="Plot / Street / Town"
                    value={physicalAddress}
                    onChange={(e) => setPhysicalAddress(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" size="md" onClick={() => setStep(1)} iconLeading={<ArrowLeft className="w-4 h-4" />}>
                    Back
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={handleSaveDraft} isLoading={savingDraft} iconLeading={<Save className="w-3.5 h-3.5" />}>
                    Save Draft
                  </Button>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  data-testid="reg-step2-next"
                  onClick={() => {
                    if (!schoolName.trim() || schoolName.trim().length < 3) {
                      setError('Please enter your official institution name (3+ characters).');
                      return;
                    }
                    if (!officialEmail.trim() || !officialEmail.includes('@')) {
                      setError('Please provide a valid official email address.');
                      return;
                    }
                    setError('');
                    if (!ownerEmail) setOwnerEmail(officialEmail.trim());
                    setStep(3);
                  }}
                  iconTrailing={<ArrowRight className="w-4 h-4" />}
                >
                  Continue to Owner Account
                </Button>
              </div>
            </div>
          )}

          {/* STEP 3: EXECUTIVE ADMINISTRATOR ACCOUNT */}
          {step === 3 && (
            <form onSubmit={handleSubmitRegistration} className="space-y-5">
              <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-lg font-black text-slate-900 dark:text-white">
                  3. Create Institution Owner / Head Account
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Credentials are encrypted using Argon2id and unlocked immediately once registration verification succeeds.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Executive Full Name"
                  required
                  data-testid="reg-owner-fullname"
                  placeholder="e.g., Sarah Namukasa"
                  value={ownerFullName}
                  onChange={(e) => setOwnerFullName(e.target.value)}
                />

                <Select
                  label="Executive Institutional Role"
                  value={ownerRole}
                  onChange={(e) => setOwnerRole(e.target.value)}
                  options={meta.roles.map((r) => ({ value: r, label: r }))}
                />

                <Input
                  label="Admin Username"
                  required
                  data-testid="reg-owner-username"
                  placeholder="e.g., snamukasa_admin"
                  value={ownerUsername}
                  onChange={(e) => setOwnerUsername(e.target.value)}
                />

                <Input
                  label="Admin Recovery Email"
                  type="email"
                  required
                  data-testid="reg-owner-email"
                  placeholder="head@institution.ac.ug"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                />

                <PasswordInput
                  label="Password (min. 8 characters)"
                  required
                  data-testid="reg-owner-password"
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                />

                <PasswordInput
                  label="Confirm Password"
                  required
                  data-testid="reg-owner-confirm-password"
                  value={ownerConfirmPassword}
                  onChange={(e) => setOwnerConfirmPassword(e.target.value)}
                />
              </div>

              <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/20 p-3.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div>
                  <span className="font-bold">Sector Lock Agreement:</span>{' '}
                  This institution will be provisioned and locked strictly as <strong>{meta.title}</strong>. Cross-sector switching later requires a formal governance change request.
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <Button type="button" variant="outline" size="md" onClick={() => setStep(2)} iconLeading={<ArrowLeft className="w-4 h-4" />}>
                  Back
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  data-testid="reg-submit-btn"
                  isLoading={submitting}
                  loadingText="Submitting Registration..."
                  iconLeading={<ShieldCheck className="w-4 h-4" />}
                >
                  Submit & Request Verification
                </Button>
              </div>
            </form>
          )}

          {/* STEP 4: VERIFICATION CHALLENGE */}
          {step === 4 && registration && (
            <form onSubmit={handleVerifyRegistration} className="space-y-5">
              <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-lg font-black text-slate-900 dark:text-white">
                  4. Verify Registration Challenge
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Admin access and environment provisioning remain locked until verification passes.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <div className="text-slate-500">Registration Reference</div>
                  <div className="font-mono font-black text-slate-900 dark:text-white" data-testid="reg-reference-code">
                    {registration.referenceCode}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Institution</div>
                  <div className="font-bold text-slate-900 dark:text-white">{registration.schoolName}</div>
                </div>
                <div>
                  <div className="text-slate-500">Locked Sector</div>
                  <div className={`font-bold ${meta.accentText}`}>{meta.title}</div>
                </div>
              </div>

              {devCode && (
                <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 p-3.5 text-xs text-blue-900 dark:text-blue-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Mail className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span>
                      Development Verification Code: <strong className="font-mono text-sm" data-testid="dev-verification-code">{devCode}</strong>
                    </span>
                  </div>
                </div>
              )}

              <Input
                label="6-Digit Verification Code"
                required
                data-testid="reg-verification-input"
                placeholder="Enter 6-digit code"
                value={verificationCode}
                onChange={(e) => setVerificationCode(e.target.value)}
              />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                {registration.verificationStatus === 'VERIFIED' ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    data-testid="reg-retry-provision-btn"
                    onClick={handleRetryProvisioning}
                    isLoading={submitting}
                    iconLeading={<RefreshCw className="w-4 h-4" />}
                  >
                    Provision Dedicated Environment
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    data-testid="reg-verify-provision-btn"
                    isLoading={submitting}
                    loadingText="Verifying & Provisioning..."
                    iconLeading={<KeyRound className="w-4 h-4" />}
                  >
                    Verify & Activate Institution
                  </Button>
                )}
              </div>
            </form>
          )}

          {/* STEP 5: PROVISIONED & DEDICATED ENVIRONMENT READY */}
          {step === 5 && provisionedInstitution && (
            <div className="space-y-5 text-center sm:text-left" data-testid="reg-provisioned-panel">
              <div className="flex flex-col sm:flex-row items-center gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <div>
                  <div className="text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Environment Provisioned & Locked
                  </div>
                  <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                    {provisionedInstitution.schoolName} is Ready
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                    Your SchoolSoul OS workspace has been initialized with zero fabricated payment records and active {meta.title} modules.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-left text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Operating Sector</div>
                  <div className="font-black text-slate-900 dark:text-white">{meta.title}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Registration Ref</div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white">
                    {provisionedInstitution.registrationReference}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Subscription Status</div>
                  <div className="font-bold text-emerald-700 dark:text-emerald-400">
                    {provisionedInstitution.trialStatus} (30 Days)
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Owner Username</div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white">{provisionedUsername}</div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                <Button type="button" variant="outline" size="md" onClick={onBackToWelcome}>
                  Return to Welcome Portal
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  data-testid="reg-signin-workspace-btn"
                  onClick={() => onGoToSignIn(provisionedUsername)}
                  iconTrailing={<ArrowRight className="w-4 h-4" />}
                >
                  Sign In to Dedicated Workspace
                </Button>
              </div>
            </div>
          )}
        </div>
      </main>

      <footer className="shrink-0 border-t border-slate-200 dark:border-slate-800 py-4 px-4 text-center text-[11px] text-slate-500 dark:text-slate-400">
        SchoolSoul OS V19.0 — VINEXSAH TECHNOLOGIES
      </footer>
    </div>
  );
};
