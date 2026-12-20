import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { WorkspaceKpi, WorkspaceArchetype } from '../../services/workspaceApi';
import { formatUGX } from '../../services/financeApi';

interface RoleKpiGridProps {
  kpis: WorkspaceKpi[];
  archetype: WorkspaceArchetype;
  onNavigate: (view: string) => void;
}

export const RoleKpiGrid: React.FC<RoleKpiGridProps> = ({ kpis, archetype, onNavigate }) => {
  if (!kpis || kpis.length === 0) return null;

  const resolveSafeTarget = (target: string) => {
    if (archetype === 'PARENT' && target === 'finance-hub') {
      return 'student-fee-accounts';
    }
    return target;
  };

  return (
    <section aria-label="Key School Figures" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {kpis.map((kpi) => {
        const displayVal =
          kpi.format === 'currency'
            ? formatUGX(Number(kpi.value || 0))
            : typeof kpi.value === 'number'
            ? kpi.value.toLocaleString()
            : kpi.value;

        return (
          <button
            key={kpi.id}
            type="button"
            onClick={() => onNavigate(resolveSafeTarget(kpi.targetView))}
            className="text-left p-5 rounded-xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 hover:border-blue-500/60 dark:hover:border-blue-600 transition-colors cursor-pointer group flex flex-col justify-between min-h-[112px]"
          >
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {kpi.label}
            </span>
            <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2 tabular-nums truncate">
              {displayVal}
            </p>
            <span className="mt-3 text-xs font-medium text-blue-700 dark:text-blue-400 flex items-center gap-1">
              Open details
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </button>
        );
      })}
    </section>
  );
};
