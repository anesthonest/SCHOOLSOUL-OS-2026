import React from 'react';
import {
  BookOpen,
  Building2,
  CheckSquare,
  FileSpreadsheet,
  GraduationCap,
  Layers,
  Award,
  ArrowRight,
  Compass,
} from 'lucide-react';
import type { SchoolProfile } from '../../types';
import type { WorkspaceDashboardPayload } from '../../services/workspaceApi';
import { getSectorTerminology, resolveInstitutionSector } from '../../services/sectorConfig';

interface SectorWorkspaceOverviewProps {
  workspace: WorkspaceDashboardPayload;
  schoolProfile: SchoolProfile | null;
  onNavigate: (view: string) => void;
}

export const SectorWorkspaceOverview: React.FC<SectorWorkspaceOverviewProps> = ({
  workspace,
  schoolProfile,
  onNavigate,
}) => {
  const { sector, subType } = resolveInstitutionSector(schoolProfile);
  const terms = getSectorTerminology(schoolProfile);
  const insights = workspace.sectorInsights || {};
  const archetype = workspace.user?.workspaceType;

  // Keep Parent / Student / Other Staff views strictly scoped to their dedicated personal widgets
  if (!workspace.sectorInsights || archetype === 'PARENT' || archetype === 'STUDENT' || archetype === 'OTHER_STAFF') {
    return null;
  }

  const campusOps = workspace.campusServices || {};

  if (sector === 'PRIMARY') {
    const nurseryCount = Number(insights.nurseryPupilsCount || 0);
    const lowerPrimaryCount = Number(insights.lowerPrimaryCount || 0);
    const upperPrimaryCount = Number(insights.upperPrimaryCount || 0);
    const learningAreasCount = Number(insights.learningAreasCount || 0);
    const rollCallRate = Number(insights.rollCallRate ?? 100);
    const rollCallToday = Number(insights.rollCallTodayCount || 0);

    return (
      <section
        id="sector-management-dashboard-primary"
        aria-label="Primary School Management Overview"
        className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Primary School Management System
            </p>
            <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
              Nursery &amp; Primary Learner Cohorts, Learning Areas &amp; Roll Call
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('student-attendance')}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <CheckSquare className="w-3.5 h-3.5" /> Take Daily Roll Call
            </button>
            <button
              type="button"
              onClick={() => onNavigate('report-cards')}
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
            >
              Pupil Progress Reports
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={() => onNavigate('academic-structure')}
            className="text-left p-4 rounded-xl bg-slate-50/70 dark:bg-[#081022] border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 transition-colors cursor-pointer"
          >
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Nursery (Baby–Top)</span>
            <p className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">{nurseryCount}</p>
            <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1 mt-1">
              Early Childhood <ArrowRight className="w-3 h-3" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('students')}
            className="text-left p-4 rounded-xl bg-slate-50/70 dark:bg-[#081022] border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 transition-colors cursor-pointer"
          >
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Lower Primary (P1–P3)</span>
            <p className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">{lowerPrimaryCount}</p>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">Thematic Competency</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('students')}
            className="text-left p-4 rounded-xl bg-slate-50/70 dark:bg-[#081022] border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 transition-colors cursor-pointer"
          >
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Upper Primary (P4–P7)</span>
            <p className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">{upperPrimaryCount}</p>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">PLE Readiness &amp; Grading</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('subject-management')}
            className="text-left p-4 rounded-xl bg-slate-50/70 dark:bg-[#081022] border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 transition-colors cursor-pointer"
          >
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Learning Areas &amp; Roll Call</span>
            <p className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
              {learningAreasCount} <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">· {rollCallRate}%</span>
            </p>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block tabular-nums">
              {rollCallToday} roll call logs today
            </span>
          </button>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>Guardian Pickups Today: <strong className="text-slate-900 dark:text-white tabular-nums">{Number(insights.guardianPickupsToday || 0)}</strong></span>
            <span>Sick-Bay Active: <strong className="text-amber-600 dark:text-amber-400 tabular-nums">{Number(insights.sickBayActiveCount || 0)}</strong></span>
            <span>Nursery Competencies: <strong className="text-emerald-600 dark:text-emerald-400 tabular-nums">{Number(insights.nurseryCompetenciesCount || 0)}</strong></span>
            <span>Unpaid Fee Accounts: <strong className="text-slate-900 dark:text-white tabular-nums">{Number(insights.pendingFeesCount || 0)}</strong></span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('student-attendance')}
            className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
          >
            Open Pickups &amp; Sick-Bay &rarr;
          </button>
        </div>
      </section>
    );
  }

  if (sector === 'HIGHER_EDUCATION') {
    const unitLabel = insights.creditUnitLabel || terms.creditUnitLabel;
    const isTvet = subType === 'TECHNICAL_VOCATIONAL';

    return (
      <section
        id="sector-management-dashboard-higher-ed"
        aria-label="Higher Education Management Overview"
        className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
              {isTvet ? 'TVET & Vocational Management System' : 'Higher Education & University Management System'}
            </p>
            <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
              Campuses, Faculties, Programmes, {unitLabel} Credits &amp; Academic Standing
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('subject-management')}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" /> Course Catalogue &amp; Registration
            </button>
            <button
              type="button"
              onClick={() => onNavigate('certificates-transcripts')}
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
            >
              Official Transcripts &amp; Degree Audit
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={() => onNavigate('academic-structure')}
            className="text-left p-4 rounded-xl bg-slate-50/70 dark:bg-[#081022] border border-slate-200 dark:border-slate-800 hover:border-indigo-500/50 transition-colors cursor-pointer"
          >
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Campuses &amp; Faculties</span>
            <p className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
              {Number(insights.campusesCount || 0)} · {Number(insights.facultiesCount || 0)}
            </p>
            <span className="text-[11px] text-indigo-700 dark:text-indigo-400 font-medium inline-flex items-center gap-1 mt-1">
              {Number(insights.programmesCount || 0)} Programmes <ArrowRight className="w-3 h-3" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('subject-management')}
            className="text-left p-4 rounded-xl bg-slate-50/70 dark:bg-[#081022] border border-slate-200 dark:border-slate-800 hover:border-indigo-500/50 transition-colors cursor-pointer"
          >
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Course Units &amp; Enrolments</span>
            <p className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
              {Number(insights.coursesCount || 0)} <span className="text-xs font-semibold text-slate-500">({Number(insights.courseRegistrationsCount || 0)} reg)</span>
            </p>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block tabular-nums">
              Load: {insights.minCreditsPerSemester ?? 12}–{insights.maxCreditsPerSemester ?? 24} {unitLabel} / sem
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('class-lists-mark-sheets')}
            className="text-left p-4 rounded-xl bg-slate-50/70 dark:bg-[#081022] border border-slate-200 dark:border-slate-800 hover:border-indigo-500/50 transition-colors cursor-pointer"
          >
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Research &amp; Internships</span>
            <p className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
              {Number(insights.researchCount || 0)} · {Number(insights.internshipsCount || 0)}
            </p>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block tabular-nums">
              {Number(insights.workshopsCount || 0)} TVET Workshops Active
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('certificates-transcripts')}
            className="text-left p-4 rounded-xl bg-slate-50/70 dark:bg-[#081022] border border-slate-200 dark:border-slate-800 hover:border-indigo-500/50 transition-colors cursor-pointer"
          >
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Grading &amp; Transcripts</span>
            <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">
              {workspace.school?.gradingModel === 'ECTS_GRADING' ? 'ECTS A–F' : 'GPA / CGPA'}
            </p>
            <span className="text-[11px] text-indigo-700 dark:text-indigo-400 font-medium inline-flex items-center gap-1 mt-1">
              Degree Audit <ArrowRight className="w-3 h-3" />
            </span>
          </button>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
              <Compass className="w-3.5 h-3.5 text-indigo-500" /> Academic Standing &amp; TVET:
            </span>
            <span>Probation: <strong className="text-rose-600 dark:text-rose-400 tabular-nums">{Number(insights.probationCount || 0)}</strong></span>
            <span>Retakes Due: <strong className="text-amber-600 dark:text-amber-400 tabular-nums">{Number(insights.retakePendingCount || 0)}</strong></span>
            <span>TVET Tools Safe: <strong className="text-emerald-600 dark:text-emerald-400 tabular-nums">{Number(insights.tvetSafetyCompliantCount || 0)}/{Number(insights.tvetAssetsCount || 0)}</strong></span>
            <span>
              Intakes (Jan/May/Sep):{' '}
              <strong className="text-slate-900 dark:text-white tabular-nums">
                {Number(insights.intakesSummary?.January || 0)}/{Number(insights.intakesSummary?.May || 0)}/{Number(insights.intakesSummary?.September || 0)}
              </strong>
            </span>
          </div>
          {(campusOps.enableResearch || campusOps.enableInternships || campusOps.enableWorkshops) && (
            <button
              type="button"
              onClick={() => onNavigate('academic-structure')}
              className="text-indigo-700 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
            >
              TVET Tools &amp; Logbooks &rarr;
            </button>
          )}
        </div>
      </section>
    );
  }

  // SECTOR 2: SECONDARY SCHOOL MANAGEMENT SYSTEM (O-LEVEL & A-LEVEL)
  const oLevelCount = Number(insights.oLevelStudentsCount || 0);
  const aLevelCount = Number(insights.aLevelStudentsCount || 0);
  const combosCount = Number(insights.aLevelCombinationsCount || 0);
  const aLevelEnabled = insights.aLevelEnabled !== false && subType !== 'O_LEVEL';

  return (
    <section
      id="sector-management-dashboard-secondary"
      aria-label="Secondary School Management Overview"
      className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-400">
            Secondary School Management System
          </p>
          <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
            O-Level (S1–S4 NCDC CBC) &amp; A-Level (S5–S6 Combinations) Operations
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {aLevelEnabled && (
            <button
              type="button"
              onClick={() => onNavigate('a-level-combinations')}
              className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" /> A-Level Combinations
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('class-lists-mark-sheets')}
            className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Subject Mark Sheets
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => onNavigate('academic-structure')}
          className="text-left p-4 rounded-xl bg-slate-50/70 dark:bg-[#081022] border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">O-Level Learners (S1–S4)</span>
          <p className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">{oLevelCount}</p>
          <span className="text-[11px] text-blue-700 dark:text-blue-400 font-medium inline-flex items-center gap-1 mt-1">
            NCDC CBC &amp; UCE <ArrowRight className="w-3 h-3" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(aLevelEnabled ? 'a-level-combinations' : 'academic-structure')}
          className="text-left p-4 rounded-xl bg-slate-50/70 dark:bg-[#081022] border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {aLevelEnabled ? 'A-Level Learners (S5–S6)' : 'Classes & Streams'}
          </span>
          <p className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {aLevelEnabled ? aLevelCount : Number(insights.totalClassesCount || 0)}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block tabular-nums">
            {aLevelEnabled ? `${combosCount} Active Combinations` : 'O-Level Configuration'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('subject-management')}
          className="text-left p-4 rounded-xl bg-slate-50/70 dark:bg-[#081022] border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Active Subjects</span>
          <p className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {Number(insights.subjectsCount || 0)}
          </p>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">Subject Enrolment Ready</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('report-cards')}
          className="text-left p-4 rounded-xl bg-slate-50/70 dark:bg-[#081022] border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Mark Sheets &amp; Reports</span>
          <p className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {Number(insights.markSheetsCount || 0)} · {Number(insights.reportCardsCount || 0)}
          </p>
          <span className="text-[11px] text-blue-700 dark:text-blue-400 font-medium inline-flex items-center gap-1 mt-1">
            O/A-Level Report Engine <ArrowRight className="w-3 h-3" />
          </span>
        </button>
      </div>

      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>Boarding / Day: <strong className="text-slate-900 dark:text-white tabular-nums">{Number(insights.boardingStudentsCount || 0)}</strong> / <strong className="text-slate-900 dark:text-white tabular-nums">{Number(insights.dayStudentsCount || 0)}</strong></span>
          <span>Dormitories: <strong className="text-slate-900 dark:text-white tabular-nums">{Number(insights.dormitoriesCount || 0)}</strong></span>
          <span>Active Exeat Passes: <strong className="text-amber-600 dark:text-amber-400 tabular-nums">{Number(insights.activeExeatPassesCount || 0)}</strong></span>
          <span>Roll Call Rate: <strong className="text-emerald-600 dark:text-emerald-400 tabular-nums">{Number(insights.periodAttendanceRate ?? 100)}%</strong></span>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('student-welfare')}
          className="text-blue-700 dark:text-blue-400 font-semibold hover:underline cursor-pointer"
        >
          Manage Boarding &amp; Exeat &rarr;
        </button>
      </div>
    </section>
  );
};
