import React from 'react';
import {
  FileText,
  GraduationCap,
  BookOpen,
  Layers,
  FileSpreadsheet,
  CheckSquare,
  Award,
  Wallet,
  Receipt,
  ArrowRight,
} from 'lucide-react';
import type { CoreOperationItem, WorkspaceArchetype } from '../../services/workspaceApi';

interface CoreOperationsGridProps {
  operations: CoreOperationItem[];
  archetype: WorkspaceArchetype;
  onNavigate: (view: string) => void;
}

const OP_ICONS: Record<string, React.ElementType> = {
  admissions: FileText,
  students: GraduationCap,
  'subject-management': BookOpen,
  'academic-structure': Layers,
  'a-level-combinations': Layers,
  'class-lists-mark-sheets': FileSpreadsheet,
  'student-attendance': CheckSquare,
  'report-cards': Award,
  'finance-hub': Wallet,
  'receipts-management': Receipt,
};

export const CoreOperationsGrid: React.FC<CoreOperationsGridProps> = ({
  operations,
  archetype,
  onNavigate,
}) => {
  if (!operations || operations.length === 0) return null;

  const resolveRoute = (id: string) => {
    if (archetype === 'PARENT' && id === 'finance-hub') {
      return 'student-fee-accounts';
    }
    return id;
  };

  return (
    <section
      aria-label="Core School Operations"
      className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4"
    >
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Core Operations
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Primary workflows enabled for your current role
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {operations.map((op) => {
          const Icon = OP_ICONS[op.id] || FileText;
          const targetRoute = resolveRoute(op.id);
          return (
            <button
              key={op.id}
              type="button"
              onClick={() => onNavigate(targetRoute)}
              className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-[#111c38]/70 hover:bg-blue-50/80 dark:hover:bg-blue-950/40 border border-slate-200/80 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-700 text-left transition-colors cursor-pointer flex flex-col justify-between min-h-[100px] group"
            >
              <div className="flex items-center justify-between">
                <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors" />
              </div>
              <div className="mt-2.5">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                  {op.label}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2 leading-relaxed">
                  {op.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
