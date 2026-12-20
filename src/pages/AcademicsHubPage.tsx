import React, { useState, useEffect } from 'react';
import {
  GraduationCap,
  BookOpen,
  Clock,
  FileCheck,
  Award,
  Layers,
  TrendingUp,
  BarChart3,
  FileText,
  Bookmark,
  ArrowRight,
} from 'lucide-react';
import { getAcademicAnalyticsOverview } from '../services/academicsApi';
import { fetchWorkspaceDashboard } from '../services/workspaceApi';
import { getSectorTerminology, resolveInstitutionSector } from '../services/sectorConfig';
import { useAuth } from '../context/AuthContext';
import { checkRouteAccess } from '../security/accessControl';
import { db } from '../db/indexedDB';

interface AcademicsHubProps {
  onNavigate: (view: string) => void;
}

export const AcademicsHubPage: React.FC<AcademicsHubProps> = ({ onNavigate }) => {
  const { user, activeRole, hasPermission, schoolProfile } = useAuth();
  const sectorInfo = resolveInstitutionSector(schoolProfile);
  const terms = getSectorTerminology(schoolProfile);
  const [loading, setLoading] = useState(true);
  const [aLevelEnabled, setALevelEnabled] = useState(true);
  const [stats, setStats] = useState({
    totalClasses: 0,
    totalSubjects: 0,
    generatedReportsCount: 0,
    passRateLabel: '—',
  });

  useEffect(() => {
    loadOverview();
  }, [user?.id, activeRole, sectorInfo.sector]);

  const loadOverview = async () => {
    setLoading(true);
    try {
      const [ws, analytics, settingsArr] = await Promise.all([
        fetchWorkspaceDashboard(user, activeRole).catch(() => null),
        getAcademicAnalyticsOverview().catch(() => null),
        db.settings.toArray().catch(() => []),
      ]);

      const settingsRow: any = settingsArr[0] || {};
      setALevelEnabled(settingsRow.enableALevelCombinations !== false);

      const serverSummary = ws?.academicSummary || ws?.executiveSummary;
      const totalReports =
        serverSummary?.reportCardsCount ?? analytics?.generatedReportsCount ?? 0;

      setStats({
        totalClasses: serverSummary?.totalClasses ?? analytics?.totalClasses ?? 0,
        totalSubjects: serverSummary?.totalSubjects ?? analytics?.totalSubjects ?? 0,
        generatedReportsCount: totalReports,
        passRateLabel:
          totalReports > 0 && analytics?.overallPassRatePercent !== undefined
            ? `${analytics.overallPassRatePercent}%`
            : '—',
      });
    } catch (err) {
      console.error('Failed to load academics hub overview:', err);
    } finally {
      setLoading(false);
    }
  };

  const academicModules = [
    {
      id: 'academic-structure',
      title: terms.structureLabel,
      description: terms.isHigherEd
        ? 'Manage campuses, faculties, accredited degree/TVET programmes, research & internships.'
        : terms.isPrimary
        ? 'Organize Nursery & Primary classes, streams, learning terms, and pupil houses.'
        : 'Organize academic years, school terms, O/A-Level classes, streams, and departments.',
      icon: Layers,
      accent: 'text-blue-500 dark:text-blue-400',
    },
    {
      id: 'subject-management',
      title: terms.unitPlural,
      description: terms.isHigherEd
        ? 'Manage course catalogues, credit units, prerequisites, and semester course registration.'
        : terms.isPrimary
        ? 'Manage Primary learning areas, class allocations, and pupil enrolments.'
        : 'Manage O/A-Level subjects, subject codes, teachers, and learner subject lists.',
      icon: BookOpen,
      accent: 'text-emerald-500 dark:text-emerald-400',
    },
    {
      id: 'a-level-combinations',
      title: 'A-Level Combinations',
      description: 'Set up S.5 and S.6 subject combinations (PCM, PCB, HEG) and assign students.',
      icon: Layers,
      accent: 'text-violet-500 dark:text-violet-400',
    },
    {
      id: 'class-lists-mark-sheets',
      title: terms.isHigherEd ? 'Examinations & GPA Grading' : 'Grading and Examinations',
      description: terms.isHigherEd
        ? 'Enter coursework & exam scores with automated 5.0/4.0 GPA or TVET competency calculation.'
        : 'Download class lists, enter continuous assessment & exam marks, and submit for approval.',
      icon: FileCheck,
      accent: 'text-teal-500 dark:text-teal-400',
    },
    {
      id: 'teacher-gradebook',
      title: terms.isHigherEd ? 'Lecturer Mark Sheet' : 'Teacher Mark Sheet',
      description: 'Enter continuous assessment and exam scores with automatic grade calculation.',
      icon: BarChart3,
      accent: 'text-indigo-500 dark:text-indigo-400',
    },
    {
      id: 'report-cards',
      title: terms.isHigherEd ? 'Semester Grade Reports' : terms.reportLabel,
      description: terms.isHigherEd
        ? 'Prepare, verify, and print semester academic performance reports.'
        : 'Prepare, approve, verify, and print official learner progress report cards.',
      icon: GraduationCap,
      accent: 'text-emerald-500 dark:text-emerald-400',
    },
    {
      id: 'timetable-engine',
      title: terms.isHigherEd ? 'Lecture & Lab Timetables' : 'Class Timetables',
      description: `Create and view ${terms.cohortSingular.toLowerCase()} schedules, ${terms.educatorSingular.toLowerCase()} periods, and room allocations.`,
      icon: Clock,
      accent: 'text-purple-500 dark:text-purple-400',
    },
    {
      id: 'lesson-planner',
      title: terms.isHigherEd ? 'Course Syllabi & Lecture Notes' : 'Lesson Plans',
      description: 'Write and review instructional plans, learning goals, and teaching notes.',
      icon: FileText,
      accent: 'text-amber-500 dark:text-amber-400',
    },
    {
      id: 'homework-assignments',
      title: terms.isHigherEd ? 'Coursework & Assignments' : 'Homework',
      description: 'Assign tasks, check submissions, and record continuous assessment marks.',
      icon: Bookmark,
      accent: 'text-cyan-500 dark:text-cyan-400',
    },
    {
      id: 'assessment-exams',
      title: `${terms.periodSingular} Exams Schedule`,
      description: `Plan ${terms.periodSingular.toLowerCase()} tests, exam timetables, candidate lists, and moderation.`,
      icon: FileCheck,
      accent: 'text-rose-500 dark:text-rose-400',
    },
    {
      id: 'academic-analytics',
      title: 'Academic Results Summary',
      description: `Compare ${terms.cohortSingular.toLowerCase()} performance, pass rates, and ${terms.unitSingular.toLowerCase()} trends.`,
      icon: TrendingUp,
      accent: 'text-sky-500 dark:text-sky-400',
    },
    {
      id: 'certificates-transcripts',
      title: terms.isHigherEd ? 'Transcripts & Degree Audit' : 'Transcripts & Certificates',
      description: terms.isHigherEd
        ? 'Generate verified GPA/CGPA transcripts, graduation credit audits, and credentials.'
        : 'Generate verified transcripts, leaving certificates, and learner testimonials.',
      icon: Award,
      accent: 'text-yellow-500 dark:text-yellow-400',
    },
  ];

  const showALevel = sectorInfo.sector === 'SECONDARY' && aLevelEnabled;
  const visibleModules = academicModules.filter((mod) => {
    if (mod.id === 'a-level-combinations' && !showALevel) return false;
    return checkRouteAccess(user, activeRole || user?.role || '', mod.id, hasPermission).allowed;
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[360px]">
        <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-6 md:p-8 border border-slate-800 text-white">
        <div className="max-w-3xl">
          <div className="text-xs font-semibold text-blue-400 mb-1">
            {schoolProfile?.schoolName || 'SchoolSoul OS'} · {terms.structureLabel}
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight">
            {terms.isHigherEd
              ? 'Programmes, Courses, Grading & Transcripts'
              : terms.isPrimary
              ? 'Primary Learning Areas, Assessment & Pupil Reports'
              : 'Teaching, Grading and Reports'}
          </h1>
          <p className="text-sm text-slate-300 mt-2 leading-relaxed">
            {terms.isHigherEd
              ? 'Manage university/TVET programmes, credit units, semester registrations, GPA grading, and verified transcripts.'
              : `Manage ${terms.cohortPlural.toLowerCase()}, ${terms.unitPlural.toLowerCase()}, timetables, exam marks, and ${terms.reportLabel.toLowerCase()} in one place.`}
          </p>
        </div>

        {/* Real Stats Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-6 border-t border-slate-800">
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-xs font-semibold text-slate-400">{terms.cohortPlural}</p>
            <p className="text-xl font-bold text-white mt-0.5 tabular-nums">{stats.totalClasses}</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-xs font-semibold text-slate-400">{terms.unitPlural}</p>
            <p className="text-xl font-bold text-emerald-400 mt-0.5 tabular-nums">{stats.totalSubjects}</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-xs font-semibold text-slate-400">{terms.isHigherEd ? 'Transcripts / Reports' : terms.reportLabel}</p>
            <p className="text-xl font-bold text-purple-400 mt-0.5 tabular-nums">{stats.generatedReportsCount}</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-xs font-semibold text-slate-400">Pass Rate</p>
            <p className="text-xl font-bold text-blue-400 mt-0.5 tabular-nums">{stats.passRateLabel}</p>
          </div>
        </div>
      </div>

      {/* Modules Directory Grid */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-blue-500" /> Available {terms.educatorSingular} &amp; Academic Tools
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleModules.map((mod) => {
            const IconComp = mod.icon;
            return (
              <button
                key={mod.id}
                onClick={() => onNavigate(mod.id)}
                className="text-left p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 transition-colors flex flex-col justify-between gap-4 min-h-[144px] cursor-pointer"
              >
                <div className="w-full">
                  <div className="flex items-center justify-between mb-3">
                    <div className={`p-2.5 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 ${mod.accent}`}>
                      <IconComp className="w-5 h-5" />
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400" />
                  </div>

                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {mod.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    {mod.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
