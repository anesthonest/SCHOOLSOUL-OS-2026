import React from 'react';
import { ArrowRight, Bell, Briefcase, CheckCircle2, FileCheck, Layers } from 'lucide-react';
import type {
  WorkspacePendingTask,
  SchoolServiceStatus,
  WorkspaceArchetype,
} from '../../services/workspaceApi';

interface PendingTasksPanelProps {
  pendingTasks: WorkspacePendingTask[];
  assignedResponsibilities?: any[];
  notices: any[];
  regulations: any[];
  availableServices: SchoolServiceStatus[];
  archetype: WorkspaceArchetype;
  onNavigate: (view: string) => void;
}

const SERVICE_ROUTES: Record<string, string> = {
  'digital-library': 'inventory-management',
  'health-welfare': 'school-health-centre',
  'school-market': 'v9-student-marketplace',
  'clubs-societies': 'clubs-mentorship',
  'student-safety-welfare': 'safeguarding-centre',
  'live-learning': 'v25-learnguard',
  'school-transport': 'daily-operations',
};

const OTHER_STAFF_PERMITTED_SERVICES = new Set([
  'school-market',
  'clubs-societies',
  'live-learning',
  'school-transport',
]);

export const PendingTasksPanel: React.FC<PendingTasksPanelProps> = ({
  pendingTasks,
  assignedResponsibilities = [],
  notices,
  regulations,
  availableServices,
  archetype,
  onNavigate,
}) => {
  const isStaffMember = archetype !== 'PARENT' && archetype !== 'STUDENT';
  const displayedServices =
    archetype === 'OTHER_STAFF'
      ? availableServices.filter((s) => OTHER_STAFF_PERMITTED_SERVICES.has(s.id))
      : availableServices;

  return (
    <div className="space-y-5">
      {/* Pending Tasks */}
      {pendingTasks.length > 0 && (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Items Needing Attention
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pendingTasks.map((task) => (
              <button
                key={task.id}
                type="button"
                onClick={() => onNavigate(task.targetView)}
                className="w-full py-2.5 first:pt-0 last:pb-0 text-left flex items-center justify-between gap-3 hover:opacity-80 transition-opacity cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {task.title}
                  </p>
                  <p className="text-[11px] text-blue-700 dark:text-blue-400 font-medium mt-0.5">
                    {task.actionLabel}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                    {task.count}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Assigned Responsibilities */}
      {isStaffMember && (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              Assigned Responsibilities
            </h3>
            <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
              {assignedResponsibilities.length}
            </span>
          </div>

          {assignedResponsibilities.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No extra school responsibilities assigned yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {assignedResponsibilities.slice(0, 4).map((resp: any) => (
                <div key={resp.id} className="py-2 first:pt-0 last:pb-0 text-xs">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {resp.title}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {resp.responsibilityType}
                    {resp.classGrade ? ` · ${resp.classGrade}` : ''}
                    {resp.subjectName ? ` · ${resp.subjectName}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* School Notices */}
      <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Bell className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            School Notices
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('announcements')}
            className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
          >
            View All
          </button>
        </div>

        {notices.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No school notices published yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {notices.slice(0, 3).map((n: any, idx: number) => (
              <div key={n.id || idx} className="py-2 first:pt-0 last:pb-0 text-xs">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {n.title || 'School Notice'}
                </p>
                {n.message && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                    {n.message}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* School Rules */}
      <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <FileCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            SchoolSoul Rules
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('policy-centre')}
            className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
          >
            Open Rules
          </button>
        </div>

        {regulations.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No school rules published yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {regulations.slice(0, 3).map((reg: any) => (
              <button
                key={reg.id}
                type="button"
                onClick={() => onNavigate('policy-centre')}
                className="w-full text-left py-2 first:pt-0 last:pb-0 hover:text-blue-700 dark:hover:text-blue-400 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors"
              >
                <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                  {reg.title}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                  {reg.status || 'Published'}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Honest School Services Status */}
      {displayedServices.length > 0 && (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-slate-500" />
            School Services
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {displayedServices.map((svc) => {
              const target = SERVICE_ROUTES[svc.id] || 'dashboard';
              const isConfigured = svc.status === 'AVAILABLE';
              return (
                <button
                  key={svc.id}
                  type="button"
                  onClick={() => isConfigured && onNavigate(target)}
                  disabled={!isConfigured}
                  className={`w-full py-2 first:pt-0 last:pb-0 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                    isConfigured
                      ? 'text-slate-800 dark:text-slate-200 hover:text-blue-700 dark:hover:text-blue-400 cursor-pointer'
                      : 'text-slate-400 dark:text-slate-500 cursor-default'
                  }`}
                >
                  <span className="font-medium truncate">{svc.label}</span>
                  <span
                    className={`text-[11px] font-semibold shrink-0 flex items-center gap-1 ${
                      isConfigured
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {isConfigured && <CheckCircle2 className="w-3 h-3" />}
                    {isConfigured ? 'Available' : 'Not Configured'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
