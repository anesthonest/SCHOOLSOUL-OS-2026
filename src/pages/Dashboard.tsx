import React, { useEffect, useState } from 'react';
import {
  Building2,
  ShieldCheck,
  RefreshCw,
  WifiOff,
  AlertTriangle,
  Users,
  Database,
  Calendar,
  GraduationCap,
  Lock,
  BookOpen,
  FileCheck,
  Settings,
  Globe,
  BadgeCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSync } from '../context/SyncContext';
import { useLocalization } from '../context/LocalizationContext';
import { checkRouteAccess } from '../security/accessControl';
import { fetchWorkspaceDashboard, type WorkspaceDashboardPayload } from '../services/workspaceApi';
import { fetchV19SchoolCountryConfig, fetchV19VerificationOverview } from '../services/v19FrameworkApi';
import {
  getSectorTerminology,
  EDUCATION_SECTOR_PRESETS,
  resolveInstitutionSector,
} from '../services/sectorConfig';
import {
  fetchCampuses,
  fetchFaculties,
  fetchProgrammes,
  fetchCourseRegistrations,
} from '../services/higherEdApi';
import { WorkspaceHeaderBanner } from '../components/dashboard/WorkspaceHeaderBanner';
import { RoleKpiGrid } from '../components/dashboard/RoleKpiGrid';
import { CoreOperationsGrid } from '../components/dashboard/CoreOperationsGrid';
import { PendingTasksPanel } from '../components/dashboard/PendingTasksPanel';
import { RoleFocusedPanels } from '../components/dashboard/RoleFocusedPanels';
import { SchoolQRInviteCard } from '../components/dashboard/SchoolQRInviteCard';
import { SectorWorkspaceOverview } from '../components/dashboard/SectorWorkspaceOverview';
import { UnifiedOperationsStrip } from '../components/common/UnifiedOperationsStrip';

interface DashboardProps {
  onNavigate: (view: string) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ onNavigate }) => {
  const { user, activeRole, schoolProfile, hasPermission, refreshSchoolProfile } = useAuth();
  const { language, direction, t } = useLocalization();
  const {
    isOnline,
    isSyncing,
    syncStatus,
    pendingQueueCount,
    lastSyncTime,
    lastSyncMessage,
    triggerSyncNow,
  } = useSync();

  const [workspace, setWorkspace] = useState<WorkspaceDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTermFilter, setSelectedTermFilter] = useState<string>('ALL');
  const [v19Summary, setV19Summary] = useState<{
    countryCode: string;
    countryPackVersion?: string;
    currencyCode: string;
    timeZone?: string;
    verificationStatus?: string;
    govtAccreditation?: string;
  } | null>(null);
  const [higherEdStats, setHigherEdStats] = useState<{
    campuses: number;
    faculties: number;
    programmes: number;
    registrations: number;
  } | null>(null);

  const sectorInfo = resolveInstitutionSector(schoolProfile);
  const terms = getSectorTerminology(schoolProfile);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const data = await fetchWorkspaceDashboard(user, activeRole);
        if (!cancelled) {
          setWorkspace(data);
        }
        if (terms.isHigherEd) {
          const [campuses, faculties, programmes, registrations] = await Promise.all([
            fetchCampuses().catch(() => []),
            fetchFaculties().catch(() => []),
            fetchProgrammes().catch(() => []),
            fetchCourseRegistrations().catch(() => []),
          ]);
          if (!cancelled) {
            setHigherEdStats({
              campuses: campuses.length,
              faculties: faculties.length,
              programmes: programmes.length,
              registrations: registrations.filter((r) => r.status !== 'Dropped').length,
            });
          }
        } else if (!cancelled) {
          setHigherEdStats(null);
        }
        // Load V19 global country/verification summary non-blockingly for authorized roles
        const canFetchV19Config = user
          ? checkRouteAccess(user, activeRole, 'global-country-config', hasPermission, undefined, schoolProfile).allowed
          : false;
        const canFetchV19Verify = user
          ? checkRouteAccess(user, activeRole, 'institution-verification', hasPermission, undefined, schoolProfile).allowed
          : false;
        if (canFetchV19Config || canFetchV19Verify) {
          const [cfgRes, vfyRes] = await Promise.all([
            canFetchV19Config ? fetchV19SchoolCountryConfig().catch(() => null) : Promise.resolve(null),
            canFetchV19Verify ? fetchV19VerificationOverview().catch(() => null) : Promise.resolve(null),
          ]);
          if (!cancelled && (cfgRes?.config || vfyRes?.ownVerification)) {
            setV19Summary({
              countryCode: cfgRes?.config?.countryCode || vfyRes?.ownVerification?.countryCode || schoolProfile?.countryCode || 'UG',
              countryPackVersion: cfgRes?.config?.countryPackVersion,
              currencyCode: cfgRes?.config?.currencyCode || (schoolProfile as any)?.currency || 'UGX',
              timeZone: cfgRes?.config?.timeZone,
              verificationStatus: vfyRes?.ownVerification?.status,
              govtAccreditation: vfyRes?.ownVerification?.officialGovernmentAccreditation,
            });
          }
        } else if (!cancelled) {
          setV19Summary(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    const handleSettingsRefresh = () => {
      refreshSchoolProfile().catch(() => {});
      load();
    };
    window.addEventListener('schoolsoul-settings-updated', handleSettingsRefresh);
    return () => {
      cancelled = true;
      window.removeEventListener('schoolsoul-settings-updated', handleSettingsRefresh);
    };
  }, [user, activeRole, terms.isHigherEd, sectorInfo.sector, sectorInfo.subType]);

  if (loading || !workspace) {
    return (
      <div className="space-y-6" role="status" aria-label="Loading workspace...">
        <div className="h-32 rounded-2xl bg-slate-200/80 dark:bg-slate-800/80" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="h-28 rounded-xl bg-slate-200/80 dark:bg-slate-800/80" />
          <div className="h-28 rounded-xl bg-slate-200/80 dark:bg-slate-800/80" />
          <div className="h-28 rounded-xl bg-slate-200/80 dark:bg-slate-800/80" />
          <div className="h-28 rounded-xl bg-slate-200/80 dark:bg-slate-800/80" />
        </div>
        <div className="h-64 rounded-2xl bg-slate-200/80 dark:bg-slate-800/80" />
      </div>
    );
  }

  const isExecutiveOrAdmin =
    workspace.user.workspaceType === 'SCHOOL_OWNER_ADMIN' ||
    workspace.user.workspaceType === 'HEADTEACHER';

  const schoolName =
    schoolProfile?.schoolName ||
    (schoolProfile as any)?.name ||
    workspace.school.schoolName;

  const formattedSyncTime = lastSyncTime
    ? new Date(lastSyncTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  let syncStatusLabel = 'Server Reachable — Ready to Sync';
  let syncStatusTone = 'text-slate-600 dark:text-slate-300';
  let SyncIcon: React.ElementType = ShieldCheck;

  if (isSyncing || syncStatus === 'SYNCING') {
    syncStatusLabel = 'Syncing with school server...';
    syncStatusTone = 'text-blue-600 dark:text-blue-400';
    SyncIcon = RefreshCw;
  } else if (!isOnline || syncStatus === 'OFFLINE') {
    syncStatusLabel =
      pendingQueueCount > 0
        ? `Working Offline (${pendingQueueCount} change${pendingQueueCount === 1 ? '' : 's'} queued)`
        : 'Working Offline — Local Cache Active';
    syncStatusTone = 'text-amber-700 dark:text-amber-400';
    SyncIcon = WifiOff;
  } else if (syncStatus === 'SYNC_ERROR') {
    syncStatusLabel = lastSyncMessage || 'Sync Failed — Saved Locally';
    syncStatusTone = 'text-rose-600 dark:text-rose-400';
    SyncIcon = AlertTriangle;
  } else if (pendingQueueCount > 0) {
    syncStatusLabel = `Online — ${pendingQueueCount} local change${pendingQueueCount === 1 ? '' : 's'} pending`;
    syncStatusTone = 'text-amber-700 dark:text-amber-400';
    SyncIcon = RefreshCw;
  } else if (syncStatus === 'SYNCED' && formattedSyncTime) {
    syncStatusLabel = `Server Synced (${formattedSyncTime})`;
    syncStatusTone = 'text-emerald-700 dark:text-emerald-400';
    SyncIcon = ShieldCheck;
  }

  const showTotalSystemUsersCard =
    Boolean(workspace.systemSummary?.canViewSystemUsers) &&
    typeof workspace.systemSummary?.totalSystemUsers === 'number';
  const canOpenUsersView = user
    ? checkRouteAccess(user, activeRole, 'users', hasPermission, undefined, schoolProfile).allowed
    : false;
  const canOpenCalendarView = user
    ? checkRouteAccess(user, activeRole, 'academic-calendar', hasPermission, undefined, schoolProfile).allowed
    : false;
  const canOpenSettingsView = user
    ? checkRouteAccess(user, activeRole, 'settings', hasPermission, undefined, schoolProfile).allowed
    : false;
  const activeDbEngine =
    workspace.systemSummary?.databaseEngine ||
    (isOnline ? 'Local Atomic JSON + IndexedDB (Offline-Ready)' : 'Local IndexedDB Cache (Offline)');
  const baseTermLabel =
    terms.isHigherEd && String(workspace.school.academicTerm || '').startsWith('Term')
      ? 'Semester 1'
      : workspace.school.academicTerm || (terms.isHigherEd ? 'Semester 1' : 'Term 1');
  const activeTermDisplay = selectedTermFilter === 'ALL' ? baseTermLabel : selectedTermFilter;
  const academicPeriodLabel =
    selectedTermFilter === 'ALL'
      ? workspace.systemSummary?.academicPeriod || `${baseTermLabel} · ${workspace.school.academicYear}`
      : `${selectedTermFilter} · ${workspace.school.academicYear}`;
  const periodOptions = terms.isHigherEd
    ? ['ALL', 'Semester 1', 'Semester 2', 'Summer Term']
    : ['ALL', 'Term 1', 'Term 2', 'Term 3'];

  const activePreset = EDUCATION_SECTOR_PRESETS[sectorInfo.sector];
  const activeSubTypeLabel =
    activePreset.subTypes.find((st) => st.id === sectorInfo.subType)?.label || sectorInfo.subType;

  return (
    <div className="space-y-6">
      <WorkspaceHeaderBanner
        workspace={workspace}
        isSyncing={isSyncing}
        onSync={triggerSyncNow}
        onNavigate={onNavigate}
      />

      {/* Original Central Dashboard System Information Cards */}
      <section
        id="dashboard-system-info-cards"
        aria-label="School System Overview Cards"
        className={`grid grid-cols-1 gap-4 ${
          showTotalSystemUsersCard ? 'md:grid-cols-3' : 'md:grid-cols-2'
        }`}
      >
        {showTotalSystemUsersCard && (
          <button
            id="card-total-system-users"
            type="button"
            disabled={!canOpenUsersView}
            onClick={() => canOpenUsersView && onNavigate('users')}
            className="text-left p-4 sm:p-5 rounded-xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 transition-colors flex items-center justify-between gap-3 cursor-pointer disabled:cursor-default"
          >
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Active Users
              </p>
              <p className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                {workspace.systemSummary?.totalSystemUsers?.toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Registered users in {schoolName}
              </p>
            </div>
            <Users className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
          </button>
        )}

        <div
          id="card-database-engine"
          className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Sync Status
            </p>
            <p className="text-sm font-semibold text-slate-900 dark:text-white mt-1 truncate">
              {activeDbEngine}
            </p>
            <p className={`text-[11px] font-medium mt-0.5 truncate ${syncStatusTone}`}>
              {syncStatusLabel}
            </p>
          </div>
          <Database className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
        </div>

        <div
          id="card-academic-period"
          className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3"
        >
          <div className="flex items-start justify-between gap-3">
            <button
              type="button"
              disabled={!canOpenCalendarView}
              onClick={() => canOpenCalendarView && onNavigate('academic-calendar')}
              className="min-w-0 text-left cursor-pointer disabled:cursor-default"
            >
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Academic Period
              </p>
              <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5 truncate tabular-nums">
                {academicPeriodLabel}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Active focus: {activeTermDisplay}
              </p>
            </button>
            <Calendar className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 w-full sm:w-auto sm:self-start flex-wrap">
            {periodOptions.map((termOption) => (
              <button
                key={termOption}
                type="button"
                onClick={() => setSelectedTermFilter(termOption)}
                className={`px-3 py-1.5 min-h-[38px] sm:min-h-[32px] rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  selectedTermFilter === termOption
                    ? 'bg-white dark:bg-[#0b1429] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {termOption === 'ALL' ? 'Current' : termOption}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Dedicated Single-Sector Institution Environment Panel */}
      <section
        id="dashboard-dedicated-sector-panel"
        aria-label="Dedicated Education Sector Environment"
        className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center shrink-0 mt-0.5">
              <Lock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {activePreset.label}
                </h3>
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold">
                  Locked Sector
                </span>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  · {activeSubTypeLabel}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                {activePreset.description}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              id="dedicated-sector-rules-shortcut-btn"
              type="button"
              onClick={() => onNavigate('policy-centre')}
              className="px-3.5 py-2 min-h-[40px] rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              SchoolSoul Rules
            </button>
            {canOpenSettingsView && (
              <button
                id="dedicated-sector-governance-btn"
                type="button"
                onClick={() => onNavigate('settings-sector')}
                className="px-3.5 py-2 min-h-[40px] rounded-lg bg-slate-900 dark:bg-blue-700 hover:bg-slate-800 dark:hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Settings className="w-4 h-4 shrink-0" />
                Sector &amp; Governance
              </button>
            )}
          </div>
        </div>

        {/* Active Sector Dedicated Quick Entry Strip */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {terms.isHigherEd ? (
              <GraduationCap className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            ) : (
              <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            )}
            <div className="text-xs">
              <span className="font-bold text-slate-900 dark:text-white">
                {terms.isHigherEd
                  ? 'Higher Education & TVET:'
                  : terms.isPrimary
                  ? 'Primary Education:'
                  : sectorInfo.subType === 'O_LEVEL'
                  ? 'Secondary O-Level (S1–S4):'
                  : 'Secondary O-Level & A-Level:'}
              </span>{' '}
              <span className="text-slate-600 dark:text-slate-400 tabular-nums">
                {terms.isHigherEd && higherEdStats
                  ? `${higherEdStats.campuses} Campuses · ${higherEdStats.faculties} Faculties · ${higherEdStats.programmes} Programmes · ${higherEdStats.registrations} Course Registrations`
                  : terms.isPrimary
                  ? `Pupils (${workspace.executiveSummary?.totalStudents ?? workspace.academicSummary?.totalStudents ?? 0}) · Competency Grading & Learning Areas`
                  : sectorInfo.subType === 'O_LEVEL'
                  ? `${workspace.academicSummary?.totalClasses ?? workspace.executiveSummary?.totalClasses ?? 0} Classes · ${workspace.academicSummary?.totalSubjects ?? workspace.executiveSummary?.totalSubjects ?? 0} Subjects · NCDC CBC & UCE`
                  : `${workspace.academicSummary?.totalClasses ?? workspace.executiveSummary?.totalClasses ?? 0} Classes · ${workspace.academicSummary?.totalSubjects ?? workspace.executiveSummary?.totalSubjects ?? 0} Subjects · O-Level & A-Level Combinations`}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              id="sector-entry-structure-btn"
              type="button"
              onClick={() => onNavigate('academic-structure')}
              className="px-3 py-2 min-h-[40px] rounded-lg bg-blue-700 hover:bg-blue-600 text-white font-semibold cursor-pointer whitespace-nowrap"
            >
              {terms.structureLabel}
            </button>
            <button
              id="sector-entry-units-btn"
              type="button"
              onClick={() => onNavigate('subject-management')}
              className="px-3 py-2 min-h-[40px] rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold border border-slate-200 dark:border-slate-700 cursor-pointer whitespace-nowrap"
            >
              {terms.unitPlural}
            </button>
            {sectorInfo.sector === 'SECONDARY' &&
              sectorInfo.subType !== 'O_LEVEL' &&
              workspace.campusServices?.enableALevelCombinations !== false && (
                <button
                  id="sector-entry-alevel-btn"
                  type="button"
                  onClick={() => onNavigate('a-level-combinations')}
                  className="px-3 py-2 min-h-[40px] rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold border border-slate-200 dark:border-slate-700 cursor-pointer whitespace-nowrap"
                >
                  A-Level Combinations
                </button>
              )}
            <button
              id="sector-entry-assessment-btn"
              type="button"
              onClick={() => onNavigate('class-lists-mark-sheets')}
              className="px-3 py-2 min-h-[40px] rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold border border-slate-200 dark:border-slate-700 cursor-pointer whitespace-nowrap"
            >
              {terms.isHigherEd ? 'Exams & GPA Grading' : 'Mark Sheets & Grading'}
            </button>
            <button
              id="sector-entry-reports-btn"
              type="button"
              onClick={() => onNavigate(terms.isHigherEd ? 'certificates-transcripts' : 'report-cards')}
              className="px-3 py-2 min-h-[40px] rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold border border-slate-200 dark:border-slate-700 cursor-pointer whitespace-nowrap"
            >
              {terms.isHigherEd ? 'Transcripts & Degree Audit' : terms.reportLabel}
            </button>
          </div>
        </div>
      </section>

      {/* V19.0 Global Framework & Localization Summary Strip (Role-Scoped) */}
      {(() => {
        const v19Links = [
          { id: 'global-country-config', label: t('nav.globalFramework', 'Country & Language') },
          { id: 'qualification-mapping', label: t('nav.qualificationMapping', 'Qualification Mapping') },
          { id: 'institution-verification', label: t('nav.institutionVerification', 'Verification') },
          { id: 'global-finance', label: t('nav.globalFinance', 'Multi-Currency FX') },
          { id: 'student-mobility', label: t('nav.studentMobility', 'Student Mobility') },
          { id: 'authority-interop', label: t('nav.authorityInterop', 'Authority Interop') },
          { id: 'ecosystem-benchmarking', label: t('nav.benchmarking', 'Benchmarking') },
        ].filter((link) =>
          user ? checkRouteAccess(user, activeRole, link.id, hasPermission, undefined, schoolProfile).allowed : false
        );

        if (v19Links.length === 0) return null;

        const displayCountry = v19Summary?.countryCode || schoolProfile?.countryCode || 'UG';
        const displayCurrency = v19Summary?.currencyCode || (schoolProfile as any)?.currency || 'UGX';

        return (
          <section
            id="dashboard-v19-global-panel"
            aria-label="Global Education Framework Summary"
            className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-center justify-center shrink-0">
                  <Globe className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                </div>
                <div className="space-y-0.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Country &amp; Language
                    </h3>
                    <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {displayCountry}
                      {v19Summary?.countryPackVersion ? ` · v${v19Summary.countryPackVersion}` : ''}
                      {' · '}
                      {displayCurrency}
                      {' · '}
                      {language.toUpperCase()} ({direction.toUpperCase()})
                    </span>
                    {v19Summary?.verificationStatus && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <BadgeCheck className="w-3.5 h-3.5" />
                        {v19Summary.verificationStatus}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('verification.govtDisclaimer')}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {v19Links.map((link) => (
                  <button
                    key={link.id}
                    id={`dashboard-v19-link-${link.id}`}
                    type="button"
                    onClick={() => onNavigate(link.id)}
                    className="px-3 py-1.5 min-h-[38px] rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-slate-800 dark:text-slate-100 hover:text-blue-700 dark:hover:text-blue-300 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {link.label}
                  </button>
                ))}
              </div>
            </div>
          </section>
        );
      })()}

      <UnifiedOperationsStrip onNavigate={onNavigate} />

      <SectorWorkspaceOverview
        workspace={workspace}
        schoolProfile={schoolProfile}
        onNavigate={onNavigate}
      />

      <RoleKpiGrid
        kpis={workspace.kpis}
        archetype={workspace.user.workspaceType}
        onNavigate={onNavigate}
      />

      <CoreOperationsGrid
        operations={workspace.permittedCoreOperations}
        archetype={workspace.user.workspaceType}
        onNavigate={onNavigate}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <RoleFocusedPanels workspace={workspace} onNavigate={onNavigate} />
        </div>

        <div className="space-y-5">
          <PendingTasksPanel
            pendingTasks={workspace.pendingTasks}
            assignedResponsibilities={workspace.assignedResponsibilities || []}
            notices={workspace.notices}
            regulations={workspace.regulations}
            availableServices={workspace.availableServices}
            archetype={workspace.user.workspaceType}
            onNavigate={onNavigate}
          />

          {isExecutiveOrAdmin && <SchoolQRInviteCard />}

          <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              {terms.institutionNoun} Information
            </h3>
            <p className="text-slate-700 dark:text-slate-300">
              <strong className="font-semibold text-slate-900 dark:text-slate-100">Name:</strong> {schoolName}
            </p>
            {schoolProfile?.registrationNumber && (
              <p className="text-slate-700 dark:text-slate-300 tabular-nums">
                <strong className="font-semibold text-slate-900 dark:text-slate-100">Registration:</strong> {schoolProfile.registrationNumber}
              </p>
            )}
            {schoolProfile?.district && (
              <p className="text-slate-700 dark:text-slate-300">
                <strong className="font-semibold text-slate-900 dark:text-slate-100">Location:</strong> {schoolProfile.district}, {schoolProfile.region || schoolProfile.country || 'Uganda'}
              </p>
            )}
            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5 text-[11px]">
              <SyncIcon className={`w-3.5 h-3.5 shrink-0 ${isSyncing ? 'animate-spin' : ''}`} />
              <span className={`font-medium ${syncStatusTone}`}>{syncStatusLabel}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
