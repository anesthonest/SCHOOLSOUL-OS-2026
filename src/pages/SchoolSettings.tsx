import React, { useState, useEffect } from 'react';
import {
  Settings,
  Building2,
  Calendar,
  Shield,
  Palette,
  MessageSquare,
  Save,
  CheckCircle2,
  Sparkles,
  Globe2,
  Lock,
  ArrowRightLeft,
  AlertTriangle,
  Sliders,
  Layers,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNavigation } from '../context/NavigationContext';
import { db } from '../db/indexedDB';
import { logAuditEvent, isServerOnline, API_BASE, getAuthHeaders } from '../services/api';
import {
  fetchSectorConfig,
  updateSectorConfig,
  updateAcademicRules,
  fetchSectorChangeRequests,
  submitSectorChangeRequest,
  assessSectorChangeRequest,
  decideSectorChangeRequest,
  resolveAmbiguousMigrationFlag,
} from '../services/sectorApi';
import {
  EDUCATION_SECTOR_PRESETS,
  DEFAULT_ACADEMIC_RULES_BY_SECTOR,
  resolveInstitutionSector,
} from '../services/sectorConfig';
import type {
  EducationSector,
  InstitutionSubType,
  AcademicPeriodSystem,
  GradingModelType,
  AcademicRulesConfig,
} from '../types';
import { SchoolLogoUploader } from '../components/common/SchoolLogoUploader';
import { CountryMigrationModal } from '../components/modals/CountryMigrationModal';
import { GlobalCountriesService } from '../framework/globalCountries';
import { CountryFrameworkRegistry } from '../framework/countryRegistry';
import { SupportedCountryCode } from '../framework/types';
import { SetupReadinessCard } from '../components/settings/SetupReadinessCard';

interface SchoolSettingsProps {
  initialTab?: 'profile' | 'sector' | 'branding' | 'academic' | 'operations' | 'country' | 'security' | 'notifications';
}

export const SchoolSettings: React.FC<SchoolSettingsProps> = ({ initialTab }) => {
  const { schoolProfile, user, refreshSchoolProfile } = useAuth();
  const { setHasUnsavedChanges, currentParams } = useNavigation();

  const resolvedInitialTab = (currentParams?.tab || initialTab || 'profile') as
    | 'profile'
    | 'sector'
    | 'branding'
    | 'academic'
    | 'operations'
    | 'country'
    | 'security'
    | 'notifications';

  const [activeTab, setActiveTab] = useState<'profile' | 'sector' | 'branding' | 'academic' | 'operations' | 'country' | 'security' | 'notifications'>(resolvedInitialTab);
  const [saveSuccess, setSaveSuccess] = useState('');
  const [saveError, setSaveError] = useState('');
  const [brandingLogo, setBrandingLogo] = useState<string | undefined>(schoolProfile?.schoolLogo);
  const [isMigrationModalOpen, setIsMigrationModalOpen] = useState(false);

  useEffect(() => {
    const requestedTab = currentParams?.tab || initialTab;
    if (requestedTab) {
      setActiveTab(requestedTab);
    }
  }, [initialTab, currentParams?.tab]);

  const initialSector = resolveInstitutionSector(schoolProfile);
  const [sectorForm, setSectorForm] = useState<{
    educationSector: EducationSector;
    institutionSubType: InstitutionSubType;
    supportedSectors: EducationSector[];
    academicPeriodSystem: AcademicPeriodSystem;
    gradingModel: GradingModelType;
    creditUnitLabel: 'CU' | 'ECTS' | 'Credits';
    enableHigherEdRoles: boolean;
    allowRuleSelfApproval: boolean;
  }>({
    educationSector: initialSector.sector,
    institutionSubType: initialSector.subType,
    supportedSectors:
      Array.isArray(schoolProfile?.supportedSectors) && schoolProfile.supportedSectors.length > 0
        ? schoolProfile.supportedSectors
        : [initialSector.sector],
    academicPeriodSystem: schoolProfile?.academicPeriodSystem || EDUCATION_SECTOR_PRESETS[initialSector.sector].defaultPeriodSystem,
    gradingModel: schoolProfile?.gradingModel || EDUCATION_SECTOR_PRESETS[initialSector.sector].defaultGradingModel,
    creditUnitLabel: schoolProfile?.creditUnitLabel || (schoolProfile?.gradingModel === 'ECTS_GRADING' ? 'ECTS' : 'CU'),
    enableHigherEdRoles: Boolean(schoolProfile?.higherEdRolesEnabled || initialSector.sector === 'HIGHER_EDUCATION'),
    allowRuleSelfApproval: false,
  });
  const [rulesForm, setRulesForm] = useState<Partial<AcademicRulesConfig>>({
    ...DEFAULT_ACADEMIC_RULES_BY_SECTOR[initialSector.sector],
  });
  const [savingSectorRules, setSavingSectorRules] = useState(false);

  // V17 Sector Lock & Controlled Governance State
  const [governanceState, setGovernanceState] = useState<{
    sectorLocked: boolean;
    requests: any[];
    ambiguousFlags: any[];
    migrationLogs: any[];
  }>({
    sectorLocked: true,
    requests: [],
    ambiguousFlags: [],
    migrationLogs: [],
  });
  const [changeRequestForm, setChangeRequestForm] = useState<{
    requestedSector: EducationSector;
    requestedSubType: InstitutionSubType;
    justification: string;
  }>({
    requestedSector: initialSector.sector === 'PRIMARY' ? 'SECONDARY' : 'PRIMARY',
    requestedSubType:
      EDUCATION_SECTOR_PRESETS[initialSector.sector === 'PRIMARY' ? 'SECONDARY' : 'PRIMARY']
        .defaultSubType,
    justification: '',
  });
  const [govActionBusy, setGovActionBusy] = useState<string | null>(null);
  const [flagSelectionMap, setFlagSelectionMap] = useState<
    Record<string, { sector: EducationSector; subType: InstitutionSubType; note: string }>
  >({});

  const refreshGovernance = async () => {
    try {
      const gov = await fetchSectorChangeRequests();
      setGovernanceState({
        sectorLocked: Boolean(gov.sectorLocked),
        requests: gov.requests || [],
        ambiguousFlags: gov.ambiguousFlags || [],
        migrationLogs: gov.migrationLogs || [],
      });
    } catch {
      // Non-admin or offline roles may not access governance list
    }
  };

  const [v7Settings, setV7Settings] = useState({
    enableALevelCombinations: true,
    multiSessionAttendanceEnabled: true,
    enableLessonAttendance: false,
    enableLibrary: true,
    enableClinic: true,
    enableTransport: true,
    enableMarket: true,
    enableAccommodation: true,
    enableResearch: true,
    enableInternships: true,
    enableTvetWorkshops: true,
    receiptSettings: {
      headerText: 'OFFICIAL SCHOOL FEE RECEIPT',
      footerText: 'Fees once paid are non-refundable unless formally authorised by Administration.',
      showSchoolLogo: true,
    },
  });
  const [savingV7, setSavingV7] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (await isServerOnline()) {
          const [settingsRes, sectorCfg] = await Promise.all([
            fetch(`${API_BASE}/settings`, { headers: getAuthHeaders() }),
            fetchSectorConfig().catch(() => null),
          ]);
          if (settingsRes.ok && active) {
            const data = await settingsRes.json();
            const s = data.settings || data;
            setV7Settings({
              enableALevelCombinations: s.enableALevelCombinations !== false,
              multiSessionAttendanceEnabled: s.multiSessionAttendanceEnabled !== false,
              enableLessonAttendance: Boolean(s.enableLessonAttendance),
              enableLibrary: s.enableLibrary !== false,
              enableClinic: s.enableClinic !== false,
              enableTransport: s.enableTransport !== false,
              enableMarket: s.enableMarket !== false,
              enableAccommodation: s.enableAccommodation !== false,
              enableResearch: s.enableResearch !== false,
              enableInternships: s.enableInternships !== false,
              enableTvetWorkshops: s.enableTvetWorkshops !== false,
              receiptSettings: {
                headerText: s.receiptSettings?.headerText || 'OFFICIAL SCHOOL FEE RECEIPT',
                footerText:
                  s.receiptSettings?.footerText ||
                  'Fees once paid are non-refundable unless formally authorised by Administration.',
                showSchoolLogo: s.receiptSettings?.showSchoolLogo !== false,
              },
            });
          }
          if (sectorCfg && active) {
            const loadedGrading = sectorCfg.rulesConfig?.gradingModel || EDUCATION_SECTOR_PRESETS[sectorCfg.sector].defaultGradingModel;
            setSectorForm({
              educationSector: sectorCfg.sector,
              institutionSubType: sectorCfg.subType,
              supportedSectors: [sectorCfg.sector],
              academicPeriodSystem: sectorCfg.rulesConfig?.periodSystem || EDUCATION_SECTOR_PRESETS[sectorCfg.sector].defaultPeriodSystem,
              gradingModel: loadedGrading,
              creditUnitLabel:
                sectorCfg.rulesConfig?.creditUnitLabel ||
                (loadedGrading === 'ECTS_GRADING' ? 'ECTS' : 'CU'),
              enableHigherEdRoles: sectorCfg.higherEdRolesEnabled,
              allowRuleSelfApproval: Boolean(sectorCfg.allowRuleSelfApproval),
            });
            if (sectorCfg.rulesConfig) setRulesForm(sectorCfg.rulesConfig);
            const fallbackTarget: EducationSector =
              sectorCfg.sector === 'PRIMARY' ? 'SECONDARY' : 'PRIMARY';
            setChangeRequestForm((prev) => ({
              ...prev,
              requestedSector: prev.requestedSector === sectorCfg.sector ? fallbackTarget : prev.requestedSector,
              requestedSubType:
                EDUCATION_SECTOR_PRESETS[
                  prev.requestedSector === sectorCfg.sector ? fallbackTarget : prev.requestedSector
                ].defaultSubType,
            }));
          }
          await refreshGovernance();
        }
      } catch {
        // Fallback to default settings state when offline
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // School Profile Form State
  const [profileForm, setProfileForm] = useState({
    schoolName: schoolProfile?.schoolName || '',
    schoolMotto: schoolProfile?.schoolMotto || '',
    registrationNumber: schoolProfile?.registrationNumber || '',
    physicalAddress: schoolProfile?.physicalAddress || '',
    district: schoolProfile?.district || '',
    region: schoolProfile?.region || '',
    telephone: schoolProfile?.telephone || '',
    email: schoolProfile?.email || '',
    website: schoolProfile?.website || '',
  });

  // Academic Period State
  const [academicForm, setAcademicForm] = useState({
    academicYear: schoolProfile?.academicYear || '2026',
    academicTerm: schoolProfile?.academicTerm || 'Term I',
  });

  // Security Policy State
  const [securityForm, setSecurityForm] = useState({
    inactivityTimeoutMinutes: 15,
    maxFailedLoginAttempts: 5,
    lockoutDurationMinutes: 15,
    requireStrongPassword: true,
  });

  // Notifications Provider State
  const [notifForm, setNotifForm] = useState({
    inApp: true,
    smsEnabled: false,
    smsApiKey: '',
    emailEnabled: false,
    smtpHost: '',
    whatsAppEnabled: false,
    whatsAppApiKey: '',
  });

  const updateProfileField = (field: string, value: any) => {
    setProfileForm((prev) => ({ ...prev, [field]: value }));
    setHasUnsavedChanges(true, {
      message: 'You have modified School Settings without saving. Leaving will discard these changes.',
      onSave: async () => {
        if (!schoolProfile) return true;
        const updated = {
          ...schoolProfile,
          ...profileForm,
          [field]: value,
          updatedAt: new Date().toISOString(),
        };
        await db.schoolProfile.put(updated as any);
        await refreshSchoolProfile();
        setHasUnsavedChanges(false);
        return true;
      },
    });
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (!schoolProfile) return;
      const updated = {
        ...schoolProfile,
        ...profileForm,
        updatedAt: new Date().toISOString(),
      };

      await db.schoolProfile.put(updated);

      if (await isServerOnline()) {
        await fetch(`${API_BASE}/school/profile`, {
          method: 'PUT',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(profileForm),
        });
      }

      await logAuditEvent(
        user?.id || 'admin',
        user?.username || 'Admin',
        user?.role || 'Administrator',
        'SETTINGS_UPDATE',
        'Updated School Profile settings'
      );

      await refreshSchoolProfile();
      setHasUnsavedChanges(false);
      setSaveError('');
      setSaveSuccess('School Profile updated successfully.');
      setTimeout(() => setSaveSuccess(''), 3000);
    } catch (err: any) {
      setSaveError('Failed to save profile: ' + (err.message || 'Unknown error'));
      setTimeout(() => setSaveError(''), 4000);
    }
  };

  const handleSaveAcademic = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (!schoolProfile) return;
      const updated = {
        ...schoolProfile,
        ...academicForm,
        updatedAt: new Date().toISOString(),
      };

      await db.schoolProfile.put(updated as any);

      if (await isServerOnline()) {
        await fetch(`${API_BASE}/school/profile`, {
          method: 'PUT',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(academicForm),
        });
      }

      await logAuditEvent(
        user?.id || 'admin',
        user?.username || 'Admin',
        user?.role || 'Administrator',
        'SETTINGS_UPDATE',
        `Academic period set to ${academicForm.academicTerm} ${academicForm.academicYear}`
      );

      await refreshSchoolProfile();
      setSaveError('');
      setSaveSuccess('Academic year and term updated.');
      setTimeout(() => setSaveSuccess(''), 3000);
    } catch (err: any) {
      setSaveError('Failed to save calendar: ' + (err.message || 'Unknown error'));
      setTimeout(() => setSaveError(''), 4000);
    }
  };

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (!schoolProfile) return;
      const updated = {
        ...schoolProfile,
        schoolLogo: brandingLogo || '',
        updatedAt: new Date().toISOString(),
      };

      await db.schoolProfile.put(updated as any);

      if (await isServerOnline()) {
        await fetch(`${API_BASE}/school/profile`, {
          method: 'PUT',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ schoolLogo: brandingLogo || '' }),
        });
      }

      await logAuditEvent(
        user?.id || 'admin',
        user?.username || 'Admin',
        user?.role || 'Administrator',
        'SETTINGS_UPDATE',
        'Updated official School Logo & Branding settings'
      );

      await refreshSchoolProfile();
      setSaveError('');
      setSaveSuccess('Official School Logo & Branding updated successfully.');
      setTimeout(() => setSaveSuccess(''), 3000);
    } catch (err: any) {
      setSaveError('Failed to save branding: ' + (err.message || 'Unknown error'));
      setTimeout(() => setSaveError(''), 4000);
    }
  };

  const handleSaveV7Settings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingV7(true);
    try {
      if (await isServerOnline()) {
        const res = await fetch(`${API_BASE}/settings`, {
          method: 'PUT',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(v7Settings),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'Failed to persist school module settings');
        }
      }
      window.dispatchEvent(new CustomEvent('schoolsoul-settings-updated', { detail: v7Settings }));
      await logAuditEvent(
        user?.id || 'admin',
        user?.username || 'Admin',
        user?.role || 'Administrator',
        'SETTINGS_UPDATE',
        `Updated Campus Operational Modules (A-Level Combos: ${v7Settings.enableALevelCombinations}, Lesson Attendance: ${v7Settings.enableLessonAttendance})`
      );
      setSaveError('');
      setSaveSuccess('Operational modules & receipt branding configuration saved.');
      setTimeout(() => setSaveSuccess(''), 3500);
    } catch (err: any) {
      setSaveError(err.message || 'Failed to save operational settings');
      setTimeout(() => setSaveError(''), 4000);
    } finally {
      setSavingV7(false);
    }
  };

  const handleSaveSectorAndRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSectorRules(true);
    setSaveError('');
    try {
      await updateSectorConfig({
        institutionSubType: sectorForm.institutionSubType,
        academicPeriodSystem: sectorForm.academicPeriodSystem,
        gradingModel: sectorForm.gradingModel,
        creditUnitLabel: sectorForm.creditUnitLabel,
        enableHigherEdRoles: sectorForm.enableHigherEdRoles,
        allowRuleSelfApproval: sectorForm.allowRuleSelfApproval,
        enableALevelCombinations:
          sectorForm.educationSector === 'SECONDARY' && sectorForm.institutionSubType !== 'O_LEVEL'
            ? v7Settings.enableALevelCombinations
            : false,
      });
      await updateAcademicRules({
        ...rulesForm,
        educationSector: sectorForm.educationSector,
        gradingModel: sectorForm.gradingModel,
        creditUnitLabel: sectorForm.creditUnitLabel,
        periodSystem: sectorForm.academicPeriodSystem,
      });
      if (schoolProfile) {
        await db.schoolProfile.put({
          ...schoolProfile,
          educationSector: sectorForm.educationSector,
          institutionSubType: sectorForm.institutionSubType,
          supportedSectors: [sectorForm.educationSector],
          academicPeriodSystem: sectorForm.academicPeriodSystem,
          gradingModel: sectorForm.gradingModel,
          creditUnitLabel: sectorForm.creditUnitLabel,
          higherEdRolesEnabled: sectorForm.enableHigherEdRoles,
          updatedAt: new Date().toISOString(),
        } as any);
      }
      const existingSettingsRows = await db.settings.toArray().catch(() => []);
      if (existingSettingsRows.length > 0) {
        await db.settings.put({
          ...existingSettingsRows[0],
          educationSector: sectorForm.educationSector,
          institutionSubType: sectorForm.institutionSubType,
          supportedSectors: [sectorForm.educationSector],
          creditUnitLabel: sectorForm.creditUnitLabel,
          allowRuleSelfApproval: sectorForm.allowRuleSelfApproval,
          enableALevelCombinations:
            sectorForm.educationSector === 'SECONDARY' && sectorForm.institutionSubType !== 'O_LEVEL'
              ? v7Settings.enableALevelCombinations
              : false,
        } as any);
      }
      await refreshSchoolProfile();
      window.dispatchEvent(new CustomEvent('schoolsoul-settings-updated', { detail: { ...v7Settings, educationSector: sectorForm.educationSector, institutionSubType: sectorForm.institutionSubType } }));
      setSaveSuccess('Sector Rules Engine configuration saved cleanly.');
      setTimeout(() => setSaveSuccess(''), 3500);
    } catch (err: any) {
      setSaveError(err.message || 'Failed to save sector & academic rules configuration.');
      setTimeout(() => setSaveError(''), 4000);
    } finally {
      setSavingSectorRules(false);
    }
  };

  const handleSubmitSectorChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!changeRequestForm.justification.trim()) {
      setSaveError('Please provide an institutional justification before submitting a sector-change request.');
      return;
    }
    setGovActionBusy('submit');
    setSaveError('');
    try {
      await submitSectorChangeRequest({
        requestedSector: changeRequestForm.requestedSector,
        requestedSubType: changeRequestForm.requestedSubType,
        justification: changeRequestForm.justification.trim(),
      });
      setChangeRequestForm((prev) => ({ ...prev, justification: '' }));
      await refreshGovernance();
      setSaveSuccess('Sector-change request submitted. Run a compatibility assessment before executive sign-off.');
      setTimeout(() => setSaveSuccess(''), 4000);
    } catch (err: any) {
      setSaveError(err?.message || 'Failed to submit sector-change request.');
    } finally {
      setGovActionBusy(null);
    }
  };

  const handleAssessSectorChange = async (id: string) => {
    setGovActionBusy(`assess-${id}`);
    setSaveError('');
    try {
      await assessSectorChangeRequest(id);
      await refreshGovernance();
      setSaveSuccess('Compatibility assessment & backup snapshot completed.');
      setTimeout(() => setSaveSuccess(''), 3500);
    } catch (err: any) {
      setSaveError(err?.message || 'Failed to run compatibility assessment.');
    } finally {
      setGovActionBusy(null);
    }
  };

  const handleDecideSectorChange = async (id: string, decision: 'APPROVE' | 'REJECT') => {
    setGovActionBusy(`decide-${id}`);
    setSaveError('');
    try {
      await decideSectorChangeRequest(id, {
        decision,
        decisionNotes: decision === 'APPROVE' ? 'Approved through V17 sector governance.' : 'Rejected after review.',
        overrideBlockers: false,
      });
      await refreshGovernance();
      await refreshSchoolProfile();
      const updatedCfg = await fetchSectorConfig().catch(() => null);
      if (updatedCfg) {
        setSectorForm((prev) => ({
          ...prev,
          educationSector: updatedCfg.sector,
          institutionSubType: updatedCfg.subType,
          supportedSectors: [updatedCfg.sector],
        }));
      }
      setSaveSuccess(
        decision === 'APPROVE'
          ? 'Sector change approved and applied safely with pre-migration snapshot.'
          : 'Sector-change request rejected.'
      );
      setTimeout(() => setSaveSuccess(''), 4000);
    } catch (err: any) {
      setSaveError(err?.message || 'Unable to record sector-change decision.');
    } finally {
      setGovActionBusy(null);
    }
  };

  const handleResolveFlag = async (flagId: string) => {
    const sel = flagSelectionMap[flagId] || {
      sector: sectorForm.educationSector,
      subType: sectorForm.institutionSubType,
      note: 'Verified authoritative operating sector via School Settings',
    };
    setGovActionBusy(`flag-${flagId}`);
    setSaveError('');
    try {
      await resolveAmbiguousMigrationFlag(flagId, {
        confirmedSector: sel.sector,
        confirmedSubType: sel.subType,
        resolutionNote: sel.note,
      });
      await refreshGovernance();
      await refreshSchoolProfile();
      setSaveSuccess('Legacy sector migration flag confirmed and resolved.');
      setTimeout(() => setSaveSuccess(''), 3500);
    } catch (err: any) {
      setSaveError(err?.message || 'Failed to resolve ambiguous sector flag.');
    } finally {
      setGovActionBusy(null);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2 tracking-tight">
          <Settings className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          School & System Settings
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Configure institution identity, education sector, branding, academic calendar, security, and notification channels.
        </p>
      </div>

      {saveSuccess && (
        <div className="p-3 text-xs text-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl flex items-center gap-2 font-semibold">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{saveSuccess}</span>
        </div>
      )}

      {saveError && (
        <div className="p-3 text-xs text-rose-800 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl flex items-center gap-2 font-semibold">
          <AlertTriangle className="w-4 h-4 text-rose-600" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Settings Navigation Tabs */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 overflow-x-auto text-xs font-semibold gap-2">
        <button
          id="tab-profile-btn"
          onClick={() => setActiveTab('profile')}
          className={`pb-3 px-3 border-b-2 flex items-center gap-2 transition-colors whitespace-nowrap ${
            activeTab === 'profile'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Building2 className="w-4 h-4" />
          School Profile
        </button>

        <button
          id="tab-sector-btn"
          onClick={() => setActiveTab('sector')}
          className={`pb-3 px-3 border-b-2 flex items-center gap-2 transition-colors whitespace-nowrap ${
            activeTab === 'sector'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Layers className="w-4 h-4" />
          Sector &amp; Rules Engine
        </button>

        <button
          id="tab-branding-btn"
          onClick={() => setActiveTab('branding')}
          className={`pb-3 px-3 border-b-2 flex items-center gap-2 transition-colors whitespace-nowrap ${
            activeTab === 'branding'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Palette className="w-4 h-4" />
          Branding & Logo
        </button>

        <button
          id="tab-country-btn"
          onClick={() => setActiveTab('country')}
          className={`pb-3 px-3 border-b-2 flex items-center gap-2 transition-colors whitespace-nowrap ${
            activeTab === 'country'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Globe2 className="w-4 h-4" />
          Country & Framework
        </button>

        <button
          id="tab-academic-btn"
          onClick={() => setActiveTab('academic')}
          className={`pb-3 px-3 border-b-2 flex items-center gap-2 transition-colors whitespace-nowrap ${
            activeTab === 'academic'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Calendar className="w-4 h-4" />
          Academic Calendar
        </button>

        <button
          id="tab-operations-btn"
          onClick={() => setActiveTab('operations')}
          className={`pb-3 px-3 border-b-2 flex items-center gap-2 transition-colors whitespace-nowrap ${
            activeTab === 'operations'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Sliders className="w-4 h-4" />
          Operations & Receipts
        </button>

        <button
          id="tab-security-btn"
          onClick={() => setActiveTab('security')}
          className={`pb-3 px-3 border-b-2 flex items-center gap-2 transition-colors whitespace-nowrap ${
            activeTab === 'security'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Shield className="w-4 h-4" />
          Security Policies
        </button>

        <button
          id="tab-notifications-btn"
          onClick={() => setActiveTab('notifications')}
          className={`pb-3 px-3 border-b-2 flex items-center gap-2 transition-colors whitespace-nowrap ${
            activeTab === 'notifications'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          Notification Providers
        </button>
      </div>

      {/* TAB CONTENT: School Profile */}
      {activeTab === 'profile' && (
        <div className="space-y-4">
          <SetupReadinessCard />
          <form onSubmit={handleSaveProfile} className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 shadow-xs space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">School Name</label>
              <input
                type="text"
                value={profileForm.schoolName}
                onChange={(e) => updateProfileField('schoolName', e.target.value)}
                className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">School Motto</label>
              <input
                type="text"
                value={profileForm.schoolMotto}
                onChange={(e) => updateProfileField('schoolMotto', e.target.value)}
                className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Registration / EMIS Number</label>
              <input
                type="text"
                value={profileForm.registrationNumber}
                onChange={(e) => updateProfileField('registrationNumber', e.target.value)}
                className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">District</label>
              <input
                type="text"
                value={profileForm.district}
                onChange={(e) => updateProfileField('district', e.target.value)}
                className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Physical Address</label>
              <input
                type="text"
                value={profileForm.physicalAddress}
                onChange={(e) => setProfileForm({ ...profileForm, physicalAddress: e.target.value })}
                className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Telephone</label>
              <input
                type="text"
                value={profileForm.telephone}
                onChange={(e) => setProfileForm({ ...profileForm, telephone: e.target.value })}
                className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Official Email</label>
              <input
                type="email"
                value={profileForm.email}
                onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              id="save-school-profile-btn"
              type="submit"
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl shadow-md shadow-blue-600/30 flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              Save Profile Changes
            </button>
          </div>
          </form>
        </div>
      )}

      {/* TAB CONTENT: Locked Sector Environment, Academic Rules & Governance */}
      {activeTab === 'sector' && (
        <div className="space-y-6 max-w-4xl">
          <form onSubmit={handleSaveSectorAndRules} className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 shadow-xs space-y-6 text-xs">
            <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Lock className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {EDUCATION_SECTOR_PRESETS[sectorForm.educationSector].label}
                    </h3>
                    <span id="settings-sector-locked-badge" className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold">
                      {governanceState.sectorLocked ? 'Permanent Sector Lock Active' : 'Dedicated Environment'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                    {EDUCATION_SECTOR_PRESETS[sectorForm.educationSector].description} Direct sector switching is disabled; use the Sector-Change Governance workflow below to request a formal migration.
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-mono font-semibold text-blue-800 dark:text-blue-300 shrink-0">
                {EDUCATION_SECTOR_PRESETS[sectorForm.educationSector].shortLabel}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Institution Sub-Type</label>
                <select
                  id="settings-subtype-select"
                  value={sectorForm.institutionSubType}
                  onChange={(e) => setSectorForm({ ...sectorForm, institutionSubType: e.target.value as InstitutionSubType })}
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                >
                  {EDUCATION_SECTOR_PRESETS[sectorForm.educationSector].subTypes.map((st) => (
                    <option key={st.id} value={st.id}>{st.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Academic Period System</label>
                <select
                  value={sectorForm.academicPeriodSystem}
                  onChange={(e) => setSectorForm({ ...sectorForm, academicPeriodSystem: e.target.value as AcademicPeriodSystem })}
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                >
                  <option value="TERMS">Terms (Term I / II / III)</option>
                  <option value="SEMESTERS">Semesters (Semester 1 / 2)</option>
                  <option value="TRIMESTERS">Trimesters (3 Periods)</option>
                  <option value="MODULAR">Modular Cohorts</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Grading Scale Model</label>
                <select
                  id="sector-grading-model-select"
                  value={sectorForm.gradingModel}
                  onChange={(e) => {
                    const gm = e.target.value as GradingModelType;
                    setSectorForm({
                      ...sectorForm,
                      gradingModel: gm,
                      creditUnitLabel: gm === 'ECTS_GRADING' ? 'ECTS' : sectorForm.creditUnitLabel,
                    });
                  }}
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                >
                  {sectorForm.educationSector === 'PRIMARY' && (
                    <>
                      <option value="PRIMARY_COMPETENCY_AND_PLE">Primary Competency &amp; PLE</option>
                      <option value="PASS_FAIL">Pass / Fail Scale</option>
                    </>
                  )}
                  {sectorForm.educationSector === 'SECONDARY' && (
                    <>
                      <option value="UGANDA_UNEB_AND_CBC">Secondary UNEB &amp; NCDC CBC</option>
                      <option value="PASS_FAIL">Pass / Fail Scale</option>
                    </>
                  )}
                  {sectorForm.educationSector === 'HIGHER_EDUCATION' && (
                    <>
                      <option value="HIGHER_ED_GPA_5_0">Higher Ed 5.0 GPA Scale</option>
                      <option value="HIGHER_ED_GPA_4_0">Higher Ed 4.0 GPA Scale</option>
                      <option value="ECTS_GRADING">ECTS Credit &amp; Grading Scale (A–F / FX)</option>
                      <option value="TVET_COMPETENCY_BASED">TVET Competency-Based</option>
                      <option value="PASS_FAIL">Pass / Fail Scale</option>
                    </>
                  )}
                </select>
              </div>

              {sectorForm.educationSector === 'HIGHER_EDUCATION' && (
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Credit Unit Label</label>
                  <select
                    id="sector-credit-unit-label-select"
                    value={sectorForm.creditUnitLabel}
                    onChange={(e) => setSectorForm({ ...sectorForm, creditUnitLabel: e.target.value as 'CU' | 'ECTS' | 'Credits' })}
                    className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                  >
                    <option value="CU">Credit Units (CU)</option>
                    <option value="ECTS">ECTS Credits</option>
                    <option value="Credits">Academic Credits</option>
                  </select>
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Pass Mark (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={rulesForm.passMarkPercent ?? 50}
                  onChange={(e) => setRulesForm({ ...rulesForm, passMarkPercent: Number(e.target.value) })}
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Min Attendance for Exams (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={rulesForm.minimumAttendancePercentForExam ?? 75}
                  onChange={(e) => setRulesForm({ ...rulesForm, minimumAttendancePercentForExam: Number(e.target.value) })}
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Promotion Min Average (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={rulesForm.promotionMinimumAveragePercent ?? 50}
                  onChange={(e) => setRulesForm({ ...rulesForm, promotionMinimumAveragePercent: Number(e.target.value) })}
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>

              {sectorForm.educationSector === 'HIGHER_EDUCATION' && (
                <>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Min Credits / Semester</label>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={rulesForm.minCreditsPerSemester ?? 12}
                      onChange={(e) => setRulesForm({ ...rulesForm, minCreditsPerSemester: Number(e.target.value) })}
                      className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Max Credits / Semester</label>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={rulesForm.maxCreditsPerSemester ?? 24}
                      onChange={(e) => setRulesForm({ ...rulesForm, maxCreditsPerSemester: Number(e.target.value) })}
                      className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Graduation Minimum Credits</label>
                    <input
                      type="number"
                      min={0}
                      max={400}
                      value={rulesForm.graduationMinimumCredits ?? 120}
                      onChange={(e) => setRulesForm({ ...rulesForm, graduationMinimumCredits: Number(e.target.value) })}
                      className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(rulesForm.requireFeeClearanceForExams)}
                  onChange={(e) => setRulesForm({ ...rulesForm, requireFeeClearanceForExams: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className="font-semibold text-slate-700 dark:text-slate-200">Flag Fee Clearance Check for Exams (Human Reviewed)</span>
              </label>

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(rulesForm.requireFeeClearanceForTranscripts)}
                  onChange={(e) => setRulesForm({ ...rulesForm, requireFeeClearanceForTranscripts: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className="font-semibold text-slate-700 dark:text-slate-200">Require Fee Clearance for Official Transcripts</span>
              </label>

              {sectorForm.educationSector === 'HIGHER_EDUCATION' && (
                <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 cursor-pointer sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={sectorForm.enableHigherEdRoles}
                    onChange={(e) => setSectorForm({ ...sectorForm, enableHigherEdRoles: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Enable Higher-Education &amp; TVET Roles (Vice Chancellor, Academic Registrar, Dean, Lecturer, Course Coordinator)
                  </span>
                </label>
              )}

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 cursor-pointer sm:col-span-2">
                <input
                  id="allow-rule-self-approval-checkbox"
                  type="checkbox"
                  checked={sectorForm.allowRuleSelfApproval}
                  onChange={(e) => setSectorForm({ ...sectorForm, allowRuleSelfApproval: e.target.checked })}
                  className="h-4 w-4 mt-0.5 rounded border-amber-400 text-amber-600"
                />
                <div>
                  <span className="font-semibold text-amber-950 dark:text-amber-200 block">
                    Explicitly Authorize Rule Creator Self-Approval (Single-Admin Mode)
                  </span>
                  <span className="text-[11px] text-amber-800 dark:text-amber-300/80">
                    By default, SchoolSoul Rules enforces separation of duties (creators cannot approve their own rules). Enable only if one officer handles both drafting and executive sign-off.
                  </span>
                </div>
              </label>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                id="save-sector-rules-btn"
                type="submit"
                disabled={savingSectorRules}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-bold rounded-xl shadow-md shadow-blue-600/30 flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {savingSectorRules ? 'Saving...' : 'Save Sector & Rules Configuration'}
              </button>
            </div>
          </form>

          {/* V17 Controlled Sector-Change Governance Workflow */}
          <div id="sector-governance-panel" className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 shadow-xs space-y-5 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <ArrowRightLeft className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  Controlled Sector-Change Governance
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Sector transitions require a formal justification, compatibility &amp; snapshot assessment, and separation-of-duties authorization.
                </p>
              </div>
              <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                {governanceState.requests.length} Request{governanceState.requests.length === 1 ? '' : 's'}
              </span>
            </div>

            <form onSubmit={handleSubmitSectorChange} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Target Education Sector</label>
                  <select
                    id="gov-target-sector-select"
                    value={changeRequestForm.requestedSector}
                    onChange={(e) => {
                      const target = e.target.value as EducationSector;
                      setChangeRequestForm({
                        ...changeRequestForm,
                        requestedSector: target,
                        requestedSubType: EDUCATION_SECTOR_PRESETS[target].defaultSubType,
                      });
                    }}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                  >
                    {(['PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION'] as EducationSector[])
                      .filter((sec) => sec !== sectorForm.educationSector)
                      .map((sec) => (
                        <option key={sec} value={sec}>
                          {EDUCATION_SECTOR_PRESETS[sec].label}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Target Sub-Type</label>
                  <select
                    id="gov-target-subtype-select"
                    value={changeRequestForm.requestedSubType}
                    onChange={(e) =>
                      setChangeRequestForm({ ...changeRequestForm, requestedSubType: e.target.value as InstitutionSubType })
                    }
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                  >
                    {EDUCATION_SECTOR_PRESETS[changeRequestForm.requestedSector].subTypes.map((st) => (
                      <option key={st.id} value={st.id}>{st.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Institutional Justification</label>
                <textarea
                  id="gov-justification-input"
                  rows={2}
                  value={changeRequestForm.justification}
                  onChange={(e) => setChangeRequestForm({ ...changeRequestForm, justification: e.target.value })}
                  placeholder="Document regulatory authorization, campus restructuring, or board approval..."
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end">
                <button
                  id="gov-submit-change-btn"
                  type="submit"
                  disabled={govActionBusy === 'submit'}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white font-bold cursor-pointer"
                >
                  {govActionBusy === 'submit' ? 'Submitting...' : 'Submit Sector-Change Request'}
                </button>
              </div>
            </form>

            {governanceState.requests.length > 0 && (
              <div className="space-y-3">
                {governanceState.requests.map((req) => (
                  <div
                    key={req.id}
                    className="p-4 rounded-xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {req.currentSector} &rarr; {req.requestedSector}{' '}
                        <span className="font-normal text-slate-500 dark:text-slate-400">({req.requestedSubType})</span>
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 font-bold text-[11px]">
                        {req.status}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{req.justification || req.reason}</p>
                    {(req.compatibilitySummary || req.impactAssessment) && (
                      <div className="p-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1 text-[11px]">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          Compatibility Impact · Snapshot: {req.backupSnapshotId || req.impactAssessment?.backupSnapshotId || 'Recorded'}
                        </div>
                        {Array.isArray((req.compatibilitySummary || req.impactAssessment)?.warnings) &&
                          (req.compatibilitySummary || req.impactAssessment).warnings.length > 0 && (
                            <div className="text-amber-700 dark:text-amber-300">
                              Warnings: {(req.compatibilitySummary || req.impactAssessment).warnings.join(' | ')}
                            </div>
                          )}
                        {Array.isArray((req.compatibilitySummary || req.impactAssessment)?.blockers) &&
                          (req.compatibilitySummary || req.impactAssessment).blockers.length > 0 && (
                            <div className="text-rose-600 dark:text-rose-400 font-semibold">
                              Blockers: {(req.compatibilitySummary || req.impactAssessment).blockers.join(' | ')}
                            </div>
                          )}
                      </div>
                    )}
                    {req.status !== 'APPROVED' && req.status !== 'REJECTED' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={govActionBusy === `assess-${req.id}`}
                          onClick={() => handleAssessSectorChange(req.id)}
                          className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-semibold cursor-pointer"
                        >
                          {govActionBusy === `assess-${req.id}` ? 'Assessing...' : 'Run Compatibility Assessment'}
                        </button>
                        {(req.status === 'ASSESSED_READY' ||
                          req.status === 'BLOCKED_COMPATIBILITY' ||
                          req.status === 'ASSESSMENT_READY') && (
                          <>
                            <button
                              type="button"
                              disabled={govActionBusy === `decide-${req.id}`}
                              onClick={() => handleDecideSectorChange(req.id, 'APPROVE')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                            >
                              Approve Migration
                            </button>
                            <button
                              type="button"
                              disabled={govActionBusy === `decide-${req.id}`}
                              onClick={() => handleDecideSectorChange(req.id, 'REJECT')}
                              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer"
                            >
                              Reject
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {governanceState.ambiguousFlags.length > 0 && (
              <div id="ambiguous-migration-flags-panel" className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <h4 className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Legacy Sector Migration Review Flags
                </h4>
                {governanceState.ambiguousFlags.map((flag) => {
                  const sel = flagSelectionMap[flag.id] || {
                    sector: (flag.suggestedSector || flag.lockedOperatingSector || sectorForm.educationSector) as EducationSector,
                    subType: sectorForm.institutionSubType,
                    note: '',
                  };
                  return (
                    <div
                      key={flag.id}
                      className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-amber-950 dark:text-amber-100">
                          {flag.reason}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 text-[11px] font-bold text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                          {flag.status}
                        </span>
                      </div>
                      {(flag.status === 'OPEN_REVIEW' || flag.status === 'PENDING_REVIEW') && (
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={sel.sector}
                            onChange={(e) => {
                              const s = e.target.value as EducationSector;
                              setFlagSelectionMap((prev) => ({
                                ...prev,
                                [flag.id]: {
                                  sector: s,
                                  subType: EDUCATION_SECTOR_PRESETS[s].defaultSubType,
                                  note: sel.note,
                                },
                              }));
                            }}
                            className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 text-slate-900 dark:text-slate-100"
                          >
                            {(['PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION'] as EducationSector[]).map((sec) => (
                              <option key={sec} value={sec}>{EDUCATION_SECTOR_PRESETS[sec].label}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={govActionBusy === `flag-${flag.id}`}
                            onClick={() => handleResolveFlag(flag.id)}
                            className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer"
                          >
                            {govActionBusy === `flag-${flag.id}` ? 'Confirming...' : 'Confirm & Lock Sector'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB CONTENT: School Branding & Logo */}
      {activeTab === 'branding' && (
        <form onSubmit={handleSaveBranding} className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 shadow-xs space-y-6 text-xs max-w-4xl">
          <SchoolLogoUploader
            currentLogo={brandingLogo}
            schoolName={schoolProfile?.schoolName}
            schoolMotto={schoolProfile?.schoolMotto}
            registrationNumber={schoolProfile?.registrationNumber}
            academicTerm={schoolProfile?.academicTerm}
            academicYear={schoolProfile?.academicYear}
            onChange={(logoBase64) => setBrandingLogo(logoBase64)}
            showPreview={true}
          />

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-end">
            <button
              id="save-school-branding-btn"
              type="submit"
              className="px-6 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl shadow-md shadow-blue-600/30 flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              Save Branding Changes
            </button>
          </div>
        </form>
      )}

      {/* TAB CONTENT: Academic Calendar */}
      {activeTab === 'academic' && (
        <form onSubmit={handleSaveAcademic} className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 shadow-xs space-y-4 text-xs max-w-lg">
          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Academic Year</label>
            <input
              type="text"
              value={academicForm.academicYear}
              onChange={(e) => setAcademicForm({ ...academicForm, academicYear: e.target.value })}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {sectorForm.academicPeriodSystem === 'SEMESTERS' ? 'Academic Semester' : 'Academic Term'}
            </label>
            <select
              value={academicForm.academicTerm}
              onChange={(e) => setAcademicForm({ ...academicForm, academicTerm: e.target.value as any })}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
            >
              {sectorForm.academicPeriodSystem === 'SEMESTERS' ? (
                <>
                  <option value="Semester 1">Semester 1</option>
                  <option value="Semester 2">Semester 2</option>
                  <option value="Recess Term">Recess / Modular Term</option>
                </>
              ) : (
                <>
                  <option value="Term I">Term I</option>
                  <option value="Term II">Term II</option>
                  <option value="Term III">Term III</option>
                </>
              )}
            </select>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              id="save-academic-period-btn"
              type="submit"
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl shadow-md shadow-blue-600/30 flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              Update Term Period
            </button>
          </div>
        </form>
      )}

      {/* TAB CONTENT: Operations, Modules & Receipts */}
      {activeTab === 'operations' && (
        <form onSubmit={handleSaveV7Settings} className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 shadow-xs space-y-5 text-xs max-w-2xl">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Academic & Attendance Modules</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Enable or configure institution-specific operational workflows across your school campus.
            </p>
          </div>

          <div className="space-y-3">
            {sectorForm.educationSector === 'SECONDARY' && sectorForm.institutionSubType !== 'O_LEVEL' && (
              <label className="flex items-start justify-between gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 cursor-pointer">
                <div>
                  <p className="font-bold text-slate-900 dark:text-slate-100">Enable A-Level Subject Combinations</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Activates principal + subsidiary combination setup (e.g. PCM, HEG, BCM) and S.5/S.6 learner placement.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={v7Settings.enableALevelCombinations}
                  onChange={(e) => setV7Settings({ ...v7Settings, enableALevelCombinations: e.target.checked })}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600"
                />
              </label>
            )}

            <label className="flex items-start justify-between gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 cursor-pointer">
              <div>
                <p className="font-bold text-slate-900 dark:text-slate-100">Multi-Session Attendance Tracking</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Allows marking Morning, Afternoon, Evening, or Full Day attendance sessions independently with duplicate protection.
                </p>
              </div>
              <input
                type="checkbox"
                checked={v7Settings.multiSessionAttendanceEnabled}
                onChange={(e) => setV7Settings({ ...v7Settings, multiSessionAttendanceEnabled: e.target.checked })}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600"
              />
            </label>

            <label className="flex items-start justify-between gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 cursor-pointer">
              <div>
                <p className="font-bold text-slate-900 dark:text-slate-100">Lesson / Lecture Attendance Register</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Enables optional subject-by-subject and lecture-session attendance tracking alongside daily roll call.
                </p>
              </div>
              <input
                type="checkbox"
                checked={v7Settings.enableLessonAttendance}
                onChange={(e) => setV7Settings({ ...v7Settings, enableLessonAttendance: e.target.checked })}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600"
              />
            </label>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Configurable Campus Services &amp; Operations</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Toggle optional modules per institution so Primary, Secondary, and Higher Education workspaces show only relevant campus facilities.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                { key: 'enableLibrary', label: 'Library, Bookshop & Stores' },
                { key: 'enableClinic', label: 'Health Centre / Clinic' },
                { key: 'enableTransport', label: 'Transport & Gate Operations' },
                { key: 'enableMarket', label: 'School Market & Canteen' },
                { key: 'enableAccommodation', label: 'Boarding / Hostels & Houses' },
                { key: 'enableResearch', label: 'Research & Thesis Supervision' },
                { key: 'enableInternships', label: 'Industrial Training & Internships' },
                { key: 'enableTvetWorkshops', label: 'TVET Practical Workshops' },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean((v7Settings as any)[item.key])}
                    onChange={(e) => setV7Settings({ ...v7Settings, [item.key]: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Official Receipt Branding</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Printed and PDF-exported fee receipts automatically include sequential numbers, UGX words, and SHA-256 verification codes.
              </p>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Receipt Header Title</label>
              <input
                type="text"
                value={v7Settings.receiptSettings.headerText}
                onChange={(e) =>
                  setV7Settings({
                    ...v7Settings,
                    receiptSettings: { ...v7Settings.receiptSettings, headerText: e.target.value },
                  })
                }
                className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Receipt Footer / Legal Notice</label>
              <textarea
                rows={2}
                value={v7Settings.receiptSettings.footerText}
                onChange={(e) =>
                  setV7Settings({
                    ...v7Settings,
                    receiptSettings: { ...v7Settings.receiptSettings, footerText: e.target.value },
                  })
                }
                className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
              />
            </div>

            <label className="flex items-center gap-2.5 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={v7Settings.receiptSettings.showSchoolLogo}
                onChange={(e) =>
                  setV7Settings({
                    ...v7Settings,
                    receiptSettings: { ...v7Settings.receiptSettings, showSchoolLogo: e.target.checked },
                  })
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Display School Crest / Logo on Generated Fee Receipts
            </label>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              id="save-v7-operations-btn"
              type="submit"
              disabled={savingV7}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-bold rounded-xl shadow-md shadow-blue-600/30 flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              {savingV7 ? 'Saving...' : 'Save Operational Settings'}
            </button>
          </div>
        </form>
      )}

      {/* TAB CONTENT: Country & Framework */}
      {activeTab === 'country' && (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 shadow-xs space-y-6 text-xs max-w-4xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-3xl">
                {GlobalCountriesService.getCountryByCode(schoolProfile?.countryCode || 'UG').flagEmoji}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {schoolProfile?.country || 'Uganda'}
                  </h3>
                  <span className="font-mono tabular-nums text-xs px-2 py-0.5 rounded-md bg-blue-100 dark:bg-blue-900/50 text-blue-800 dark:text-blue-300 font-bold border border-blue-200 dark:border-blue-800">
                    {schoolProfile?.countryCode || 'UG'}
                  </span>
                  <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-300 dark:border-emerald-800">
                    <Lock className="w-3 h-3" />
                    Locked & Verified
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  National Authority: {CountryFrameworkRegistry.getCountryPack((schoolProfile?.countryCode || 'UG') as SupportedCountryCode).nationalEducationAuthority}
                </p>
              </div>
            </div>

            <button
              type="button"
              id="open-country-migration-btn"
              onClick={() => setIsMigrationModalOpen(true)}
              className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl shadow-md flex items-center justify-center gap-2 transition-colors shrink-0"
            >
              <ArrowRightLeft className="w-4 h-4" />
              Relocate School / Migrate Country
            </button>
          </div>

          {/* Framework Specifications Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 space-y-1">
              <span className="text-slate-400 text-[11px] uppercase font-semibold">Active Currency</span>
              <p className="text-base font-bold text-slate-900 dark:text-white font-mono">
                {schoolProfile?.currency || 'UGX'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Primary financial ledger currency
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 space-y-1">
              <span className="text-slate-400 text-[11px] uppercase font-semibold">School Timezone</span>
              <p className="text-sm font-bold text-slate-900 dark:text-white font-mono truncate">
                {schoolProfile?.timeZone || 'Africa/Kampala'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Attendance & timestamp sync
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 space-y-1">
              <span className="text-slate-400 text-[11px] uppercase font-semibold">Operating Language</span>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {schoolProfile?.preferredLanguage || 'English'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Report card & UI localization
              </p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-amber-900 dark:text-amber-100">
                Country-First Tenant Protection Notice
              </p>
              <p className="text-[11px] leading-relaxed">
                School country identity is protected to guarantee student marks and fee records are not disrupted.
                If this school is opening a new campus or relocating across borders, please use the Relocation & Migration workflow to preserve historical record fidelity.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Country Relocation & Migration Modal */}
      <CountryMigrationModal
        isOpen={isMigrationModalOpen}
        onClose={() => setIsMigrationModalOpen(false)}
        currentCountryCode={schoolProfile?.countryCode || 'UG'}
        onMigrationComplete={() => {
          setSaveSuccess('School country framework successfully migrated.');
          setTimeout(() => setSaveSuccess(''), 4000);
        }}
      />

      {/* TAB CONTENT: Security Policies */}
      {activeTab === 'security' && (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 shadow-xs space-y-4 text-xs max-w-lg">
          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Inactivity Lockout Timeout (Minutes)
            </label>
            <input
              type="number"
              value={securityForm.inactivityTimeoutMinutes}
              onChange={(e) => setSecurityForm({ ...securityForm, inactivityTimeoutMinutes: parseInt(e.target.value) || 15 })}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Max Failed Login Attempts before Lockout
            </label>
            <input
              type="number"
              value={securityForm.maxFailedLoginAttempts}
              onChange={(e) => setSecurityForm({ ...securityForm, maxFailedLoginAttempts: parseInt(e.target.value) || 5 })}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="p-3 bg-blue-50 dark:bg-blue-950/40 rounded-xl border border-blue-100 dark:border-blue-900 text-blue-900 dark:text-blue-200">
            <p className="font-bold mb-1">Active Password Hashing Algorithm:</p>
            <p>Bcrypt JS 10-round salt & JWT RSA secret signature active.</p>
          </div>
        </div>
      )}

      {/* TAB CONTENT: Notification Channels */}
      {activeTab === 'notifications' && (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 shadow-xs space-y-4 text-xs max-w-xl">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <div>
              <p className="font-bold text-slate-900 dark:text-slate-100">In-App Notification Engine</p>
              <p className="text-slate-500 text-[11px]">Always active in local IndexedDB storage.</p>
            </div>
            <span className="text-emerald-600 font-bold">ENABLED</span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <div>
              <p className="font-bold text-slate-900 dark:text-slate-100">SMS Gateway Abstraction</p>
              <p className="text-slate-500 text-[11px]">Africa's Talking / Twilio interface ready for API keys.</p>
            </div>
            <span className="text-slate-400 font-medium">READY</span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <div>
              <p className="font-bold text-slate-900 dark:text-slate-100">WhatsApp Business Cloud API</p>
              <p className="text-slate-500 text-[11px]">Meta webhook & API provider abstraction.</p>
            </div>
            <span className="text-slate-400 font-medium">READY</span>
          </div>
        </div>
      )}
    </div>
  );
};
