import React, { useState } from 'react';
import { RefreshCw, Settings, CreditCard, Layers, Sparkles } from 'lucide-react';
import type { WorkspaceDashboardPayload } from '../../services/workspaceApi';
import { SchoolSoulMarkSVG } from '../common/SchoolSoulLogo';
import { useAuth } from '../../context/AuthContext';
import { checkRouteAccess } from '../../security/accessControl';
import { getSectorTerminology, EDUCATION_SECTOR_PRESETS, resolveInstitutionSector } from '../../services/sectorConfig';

interface WorkspaceHeaderBannerProps {
  workspace: WorkspaceDashboardPayload;
  isSyncing: boolean;
  onSync: () => void;
  onNavigate: (view: string) => void;
}

export const WorkspaceHeaderBanner: React.FC<WorkspaceHeaderBannerProps> = ({
  workspace,
  isSyncing,
  onSync,
  onNavigate,
}) => {
  const { user: authUser, activeRole, hasPermission, schoolProfile } = useAuth();
  const [logoLoadError, setLogoLoadError] = useState(false);
  const { school, user } = workspace;
  const sectorInfo = resolveInstitutionSector(schoolProfile);
  const terms = getSectorTerminology(schoolProfile);
  const sectorPreset = EDUCATION_SECTOR_PRESETS[sectorInfo.sector];

  const canOpenCommercial = authUser
    ? checkRouteAccess(authUser, activeRole || user.role, 'commercial-value-center', hasPermission, undefined, schoolProfile).allowed
    : false;
  const canOpenV9Hub = authUser
    ? checkRouteAccess(authUser, activeRole || user.role, 'v9-hub', hasPermission, undefined, schoolProfile).allowed
    : true;
  const canOpenSettings = authUser
    ? checkRouteAccess(authUser, activeRole || user.role, 'settings', hasPermission, undefined, schoolProfile).allowed
    : false;

  const specificRoleView = user.specificRoleView || user.workspaceType;
  const roleContextText =
    specificRoleView === 'SCHOOL_OWNER'
      ? `${terms.institutionNoun} Owner & Governance Overview`
      : specificRoleView === 'ADMINISTRATOR'
      ? 'System & User Administration'
      : specificRoleView === 'HEADTEACHER'
      ? `Whole-${terms.institutionNoun} Leadership View`
      : specificRoleView === 'DEPUTY_HEADTEACHER'
      ? 'Attendance, Discipline & Staff Supervision'
      : specificRoleView === 'DOS'
      ? terms.isHigherEd
        ? 'Academic Programmes, Credit Units & Transcripts'
        : 'Academic Programs, Exams & Report Cards'
      : specificRoleView === 'DEPARTMENT_HEAD'
      ? `Department ${terms.unitPlural} & Mark Sheet Review`
      : specificRoleView === 'BURSAR'
      ? `${terms.institutionNoun} Fee Collections & Receipts`
      : specificRoleView === 'ACCOUNTANT'
      ? 'Financial Ledgers, Income & Expenditure'
      : specificRoleView === 'REGISTRAR'
      ? `${terms.learnerSingular} Registration & Admissions`
      : specificRoleView === 'CLASS_TEACHER'
      ? `${terms.cohortSingular} Register, Attendance & Grading`
      : specificRoleView === 'TEACHER'
      ? terms.isHigherEd
        ? `Teaching ${terms.unitPlural} & Course Grading`
        : 'Teaching Subjects & Exam Marks'
      : specificRoleView === 'STUDENT'
      ? terms.isHigherEd
        ? 'My Registered Courses, Attendance & GPA'
        : 'My Subjects, Attendance & Results'
      : specificRoleView === 'PARENT'
      ? terms.isHigherEd
        ? 'Sponsored Learners, Fees & Transcripts'
        : 'Linked Children, Fees & Report Cards'
      : `Staff Duties & ${terms.institutionNoun} Services`;

  const currentDateStr = new Date().toLocaleDateString('en-UG', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const primaryRoleLabel = user.roleBadges[0] || user.role;
  const extraBadges = user.roleBadges.slice(1);

  return (
    <section
      id="workspace-welcome-banner"
      aria-label="School Workspace Header"
      className="rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 p-5 sm:p-6"
    >
      <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 sm:gap-4 min-w-0 flex-1">
          {school.schoolLogo && !logoLoadError ? (
            <img
              src={school.schoolLogo}
              alt={school.schoolName}
              onError={() => setLogoLoadError(true)}
              className="w-12 h-12 rounded-xl object-contain bg-slate-50 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/70 p-1.5 flex items-center justify-center shrink-0">
              <SchoolSoulMarkSVG size={32} idPrefix="ss-dash-banner" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-blue-700 dark:text-blue-400">
                {primaryRoleLabel}
              </span>
              {extraBadges.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-600 dark:text-slate-300">
                    {extraBadges.join(' · ')}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span id="workspace-active-sector-badge" className="font-medium text-slate-700 dark:text-slate-200">
                {sectorPreset.label}
              </span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">{currentDateStr}</span>
            </div>

            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-1 leading-snug text-balance">
              Welcome back, {user.fullName}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
              {school.schoolName} · {school.academicTerm} {school.academicYear} · {roleContextText}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canOpenSettings && (
            <button
              id="dashboard-sector-config-btn"
              type="button"
              onClick={() => onNavigate('settings-sector')}
              className="px-3.5 py-2 min-h-[40px] rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              Sector Config
            </button>
          )}

          {canOpenCommercial && (
            <button
              id="dashboard-commercial-value-btn"
              type="button"
              onClick={() => onNavigate('commercial-value-center')}
              className="px-3.5 py-2 min-h-[40px] rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CreditCard className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              Commercial &amp; Value
            </button>
          )}

          {canOpenV9Hub && (
            <button
              id="dashboard-v9-engagement-btn"
              type="button"
              onClick={() => onNavigate('v9-hub')}
              className="px-3.5 py-2 min-h-[40px] rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              Engagement Hub
            </button>
          )}

          {canOpenSettings && (
            <button
              id="dashboard-settings-btn"
              type="button"
              onClick={() => onNavigate('settings')}
              className="px-3.5 py-2 min-h-[40px] rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" />
              {terms.institutionNoun} Settings
            </button>
          )}

          <button
            id="dashboard-sync-btn"
            type="button"
            onClick={onSync}
            disabled={isSyncing}
            className="px-4 py-2 min-h-[40px] rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSyncing ? 'animate-spin' : ''}`} />
            {isSyncing ? 'Syncing...' : 'Sync Server'}
          </button>
        </div>
      </div>
    </section>
  );
};
