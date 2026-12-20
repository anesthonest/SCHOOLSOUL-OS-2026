import React, { useState, useEffect, useMemo } from 'react';
import {
  LayoutDashboard,
  ShieldAlert,
  HeartHandshake,
  Award,
  Users,
  Building2,
  Boxes,
  Package,
  FileCheck,
  Activity,
  HeartPulse,
  ArrowRight,
  Search,
  Clock,
  GraduationCap,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { checkRouteAccess } from '../security/accessControl';
import { fetchStaffDirectory } from '../services/staffApi';
import { fetchStaffLeaveRequests } from '../services/attendanceApi';
import { v7Api } from '../services/v7Api';
import { getSectorTerminology } from '../services/sectorConfig';
import type { StaffProfile, StaffAppraisal, CPDTraining } from '../types';

interface AdministrationDashboardsPageProps {
  onNavigate?: (view: string) => void;
}

export const AdministrationDashboardsPage: React.FC<AdministrationDashboardsPageProps> = ({ onNavigate }) => {
  const { user, activeRole, hasPermission, schoolProfile } = useAuth();
  const terms = useMemo(() => getSectorTerminology(schoolProfile), [schoolProfile]);

  const [loadingHR, setLoadingHR] = useState(true);
  const [staffList, setStaffList] = useState<StaffProfile[]>([]);
  const [pendingLeaveCount, setPendingLeaveCount] = useState(0);
  const [totalCpdHours, setTotalCpdHours] = useState(0);
  const [appraisals, setAppraisals] = useState<StaffAppraisal[]>([]);

  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedStaff, setSelectedStaff] = useState<StaffProfile | null>(null);

  useEffect(() => {
    loadHRData();
  }, []);

  const loadHRData = async () => {
    setLoadingHR(true);
    try {
      const [apiStaff, localStaff, apiLeave, localLeave, cpdList, appraisalList] = await Promise.all([
        fetchStaffDirectory().catch(() => [] as StaffProfile[]),
        v7Api.getStaffProfiles().catch(() => [] as StaffProfile[]),
        fetchStaffLeaveRequests().catch(() => []),
        v7Api.getStaffLeaveRequests().catch(() => []),
        v7Api.getCPDTrainings().catch(() => [] as CPDTraining[]),
        v7Api.getStaffAppraisals().catch(() => [] as StaffAppraisal[]),
      ]);

      const mergedStaff = apiStaff.length > 0 ? apiStaff : localStaff;
      setStaffList(mergedStaff);

      const leaveItems = apiLeave.length > 0 ? apiLeave : localLeave;
      setPendingLeaveCount(leaveItems.filter((l: any) => l.status === 'Pending').length);

      const cpdHours = cpdList.reduce((sum, c) => sum + Number(c.durationHours || 0), 0);
      setTotalCpdHours(cpdHours);
      setAppraisals(appraisalList);
    } finally {
      setLoadingHR(false);
    }
  };

  const handleNavigate = (viewId: string) => {
    if (onNavigate) {
      onNavigate(viewId);
    }
  };

  const adminModules = [
    {
      viewId: 'staff-hr',
      title: `Staff and ${terms.educatorPlural}`,
      description: `Manage ${terms.educatorSingular.toLowerCase()} profiles, departments, ${terms.cohortSingular.toLowerCase()} duties, and staff records.`,
      icon: Users,
      accent: 'text-blue-500 dark:text-blue-400',
    },
    {
      viewId: 'staff-leave',
      title: 'Staff Leave',
      description: `Submit leave requests, assign cover ${terms.educatorPlural.toLowerCase()}, and approve absences.`,
      icon: Building2,
      accent: 'text-teal-500 dark:text-teal-400',
    },
    {
      viewId: 'staff-appraisals',
      title: 'Staff Reviews',
      description: `Record ${terms.periodSingular.toLowerCase()}ly ${terms.educatorSingular.toLowerCase()} reviews and improvement targets.`,
      icon: Award,
      accent: 'text-indigo-500 dark:text-indigo-400',
    },
    {
      viewId: 'staff-cpd',
      title: 'Staff Training',
      description: `Track workshops, certificates, and ${terms.educatorSingular.toLowerCase()} training records.`,
      icon: FileCheck,
      accent: 'text-violet-500 dark:text-violet-400',
    },
    {
      viewId: 'policy-centre',
      title: terms.rulesPageTitle,
      description: `Publish ${terms.institutionNoun.toLowerCase()} rules, ${terms.learnerSingular.toLowerCase()} handbooks, and official policies.`,
      icon: FileCheck,
      accent: 'text-purple-500 dark:text-purple-400',
    },
    {
      viewId: 'inventory-management',
      title: 'Library and Stores',
      description: 'Track textbooks, lab supplies, stationery, and stock issues.',
      icon: Package,
      accent: 'text-emerald-500 dark:text-emerald-400',
    },
    {
      viewId: 'asset-management',
      title: `${terms.institutionNoun} Assets`,
      description: 'Keep records of buildings, computers, vehicles, and repairs.',
      icon: Boxes,
      accent: 'text-cyan-500 dark:text-cyan-400',
    },
    {
      viewId: 'school-health-centre',
      title: `${terms.institutionNoun} Clinic / Health Centre`,
      description: 'Record clinic visits, allergies, medical notes, and infirmary care.',
      icon: Activity,
      accent: 'text-rose-500 dark:text-rose-400',
    },
    {
      viewId: 'safeguarding-centre',
      title: `${terms.learnerSingular} Safety and Welfare`,
      description: 'Handle confidential safeguarding reports and welfare follow-ups.',
      icon: ShieldAlert,
      accent: 'text-purple-500 dark:text-purple-400',
    },
    {
      viewId: 'student-welfare',
      title: `${terms.learnerSingular} Support`,
      description: `Track ${terms.learnerSingular.toLowerCase()} support needs, meal plans, and bursary care.`,
      icon: HeartHandshake,
      accent: 'text-emerald-500 dark:text-emerald-400',
    },
    {
      viewId: 'behaviour-discipline',
      title: `${terms.learnerSingular} Conduct`,
      description: 'Record conduct notes, merit awards, and discipline follow-ups.',
      icon: Award,
      accent: 'text-amber-500 dark:text-amber-400',
    },
    {
      viewId: 'counselling-services',
      title: `${terms.learnerSingular} Counselling`,
      description: 'Schedule guidance appointments and keep private support notes.',
      icon: HeartPulse,
      accent: 'text-sky-500 dark:text-sky-400',
    },
    {
      viewId: 'incident-management',
      title: 'Safety Incidents',
      description: 'Log campus incidents, property damage, and follow-up actions.',
      icon: ShieldAlert,
      accent: 'text-orange-500 dark:text-orange-400',
    },
    {
      viewId: 'school-administration',
      title: `${terms.institutionNoun} Administration`,
      description: `${terms.periodSingular} preparation checklists, board records, and compliance tasks.`,
      icon: Building2,
      accent: 'text-indigo-500 dark:text-indigo-400',
    },
  ];

  const permittedModules = adminModules.filter((m) =>
    checkRouteAccess(user, activeRole || user?.role || '', m.viewId, hasPermission).allowed
  );

  const departments = useMemo(
    () => Array.from(new Set(staffList.map((s: any) => s.department).filter(Boolean))).sort(),
    [staffList]
  );
  const roles = useMemo(
    () => Array.from(new Set(staffList.map((s: any) => s.role).filter(Boolean))).sort(),
    [staffList]
  );

  const filteredStaff = useMemo(() => {
    return staffList.filter((s: any) => {
      const status = s.status || s.employmentStatus || 'Active';
      const matchesDept = deptFilter === 'ALL' || s.department === deptFilter;
      const matchesRole = roleFilter === 'ALL' || s.role === roleFilter;
      const matchesStatus = statusFilter === 'ALL' || status === statusFilter;
      const matchesSearch =
        !searchQuery ||
        String(s.fullName || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        String(s.staffCode || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        String(s.department || '').toLowerCase().includes(searchQuery.toLowerCase());
      return matchesDept && matchesRole && matchesStatus && matchesSearch;
    });
  }, [staffList, deptFilter, roleFilter, statusFilter, searchQuery]);

  const activeStaffCount = staffList.filter((s: any) => (s.status || s.employmentStatus || 'Active') === 'Active').length;
  const avgAppraisalScore =
    appraisals.length > 0
      ? Math.round(appraisals.reduce((sum, a) => sum + Number(a.classroomObservationScore || 0), 0) / appraisals.length)
      : 0;

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white dark:bg-[#0b1429] p-6 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-semibold text-xs mb-1">
            <LayoutDashboard className="w-4 h-4" />
            <span>{schoolProfile?.schoolName || 'SchoolSoul OS'}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            {terms.isHigherEd ? 'University & College Management, Faculty HR & Welfare' : 'School Management, HR & Welfare'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl mt-1">
            Manage staff directory, leave requests, {terms.educatorSingular.toLowerCase()} appraisals, {terms.institutionNoun.toLowerCase()} rules, clinic care, {terms.learnerSingular.toLowerCase()} safety, assets, and stores.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => handleNavigate('staff-hr')}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Users className="w-4 h-4" /> Staff HR
          </button>
          <button
            onClick={() => handleNavigate('staff-leave')}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5"
          >
            <Clock className="w-4 h-4" /> Leave Desk
          </button>
        </div>
      </div>

      {/* Live HR & Staff Operations KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Active Staff</span>
            <Users className="w-4 h-4 text-blue-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-2 font-mono tabular-nums">
            {loadingHR ? '—' : activeStaffCount}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {staffList.length} total staff profiles
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Pending Leave</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-2 font-mono tabular-nums">
            {loadingHR ? '—' : pendingLeaveCount}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Awaiting HR / {terms.headNoun} approval
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Total CPD Hours</span>
            <GraduationCap className="w-4 h-4 text-purple-500" />
          </div>
          <p className="text-2xl font-bold text-purple-600 dark:text-purple-400 mt-2 font-mono tabular-nums">
            {loadingHR ? '—' : `${totalCpdHours}h`}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Continuing professional development
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Avg Appraisal Score</span>
            <Award className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-2 font-mono tabular-nums">
            {loadingHR ? '—' : `${avgAppraisalScore}%`}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Across {appraisals.length} finalized reviews
          </p>
        </div>
      </div>

      {/* Filterable Staff Directory & Appraisal Dossier Preview */}
      <div className="bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Staff Directory &amp; Appraisal Dossiers
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click any staff member to inspect qualifications, CPD points, and evaluation metrics.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search staff..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-200"
              />
            </div>

            <select
              aria-label="Department Filter"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>

            <select
              aria-label="Role Filter"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
            >
              <option value="ALL">All Roles</option>
              {roles.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>

            <select
              aria-label="Status Filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
            >
              <option value="ALL">All Statuses</option>
              <option value="Active">Active</option>
              <option value="On Leave">On Leave</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>
        </div>

        {filteredStaff.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
            No staff profiles match the selected filters.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredStaff.slice(0, 9).map((s: any) => (
              <button
                key={s.id}
                onClick={() => setSelectedStaff(s)}
                className="text-left p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-500/60 transition-all space-y-1.5"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{s.staffCode || s.id}</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold">
                    {s.status || s.employmentStatus || 'Active'}
                  </span>
                </div>
                <div className="font-bold text-sm text-slate-900 dark:text-white">{s.fullName}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {s.role} &bull; {s.department || 'General'}
                </div>
                <div className="text-[11px] text-purple-600 dark:text-purple-400 font-semibold">
                  CPD: {s.totalCPDPoints ?? 0} pts &bull; {s.performanceRating || 'Active'}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Modules Grid (Preserved 14 Modules) */}
      <div>
        <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-3">
          Administration &amp; Welfare Workspaces
        </h2>
        {permittedModules.length === 0 ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
            No administration modules are enabled for your current role.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {permittedModules.map((m) => {
              const IconComponent = m.icon;
              return (
                <button
                  key={m.viewId}
                  onClick={() => handleNavigate(m.viewId)}
                  className="text-left p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 transition-colors flex flex-col justify-between gap-4 min-h-[140px]"
                >
                  <div className="flex items-start justify-between w-full">
                    <div className={`p-2.5 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 ${m.accent}`}>
                      <IconComponent className="w-5 h-5" />
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400" />
                  </div>

                  <div>
                    <h3 className="font-bold text-base text-slate-900 dark:text-white">{m.title}</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {m.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Staff Appraisal & Profile Dossier Modal */}
      {selectedStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg p-6 space-y-4 text-slate-900 dark:text-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <span className="text-xs font-mono font-bold text-blue-600 dark:text-blue-400">
                  {selectedStaff.staffCode}
                </span>
                <h3 className="text-lg font-bold mt-0.5">{selectedStaff.fullName}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedStaff.designation || selectedStaff.role} &bull; {selectedStaff.department}
                </p>
              </div>
              <button
                onClick={() => setSelectedStaff(null)}
                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 block">Performance Rating</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  {selectedStaff.performanceRating || 'Meets Expectations'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 block">CPD Credit Points</span>
                <span className="font-bold text-purple-600 dark:text-purple-400">
                  {selectedStaff.totalCPDPoints ?? 0} Points
                </span>
              </div>
            </div>

            {Array.isArray(selectedStaff.qualifications) && selectedStaff.qualifications.length > 0 && (
              <div className="text-xs space-y-1.5">
                <span className="font-bold text-slate-500 uppercase text-[10px]">Verified Qualifications</span>
                <div className="flex flex-wrap gap-1.5">
                  {selectedStaff.qualifications.map((q) => (
                    <span
                      key={q}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                    >
                      {q}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              {selectedStaff.jobDescription || 'Active teaching and school administration duties.'}
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => {
                  setSelectedStaff(null);
                  handleNavigate('staff-appraisals');
                }}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
              >
                Open Staff Reviews
              </button>
              <button
                onClick={() => {
                  setSelectedStaff(null);
                  handleNavigate('staff-hr');
                }}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
              >
                Manage Full HR File
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

