import React from 'react';
import { ShieldAlert, ArrowLeft, Home, Lock, HelpCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getDefaultHomeRouteForRole, ROUTE_SECURITY_MATRIX } from '../../security/accessControl';

interface RouteAccessDeniedProps {
  attemptedView: string;
  onNavigate: (view: string) => void;
  customReason?: string;
}

export const RouteAccessDenied: React.FC<RouteAccessDeniedProps> = ({
  attemptedView,
  onNavigate,
  customReason,
}) => {
  const { user, activeRole } = useAuth();
  const rule = ROUTE_SECURITY_MATRIX[attemptedView];
  const safeHome = getDefaultHomeRouteForRole(activeRole || user?.role || '');

  return (
    <div className="min-h-[460px] flex items-center justify-center p-4">
      <div className="max-w-lg w-full p-8 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 text-center space-y-6">
        <div className="w-14 h-14 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-7 h-7" />
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
            <Lock className="w-3.5 h-3.5" />
            <span>Restricted Access</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            {rule ? rule.title : 'Restricted Section'}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-md mx-auto">
            {customReason ||
              `You do not have permission to open this area under the "${activeRole || user?.role}" role.`}
          </p>
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-left text-xs space-y-2 max-w-sm mx-auto">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>Signed in as</span>
            <span className="font-semibold text-slate-900 dark:text-white">{user?.fullName || 'User'}</span>
          </div>
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>Active role</span>
            <span className="font-semibold text-blue-700 dark:text-blue-400">
              {activeRole || user?.role}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>Module</span>
            <span className="font-mono text-slate-700 dark:text-slate-300">#{attemptedView}</span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => onNavigate(safeHome)}
            className="w-full sm:w-auto px-5 py-2.5 min-h-[42px] rounded-xl bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Home className="w-4 h-4" />
            Return to {activeRole || 'Role'} Workspace
          </button>

          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="w-full sm:w-auto px-4 py-2.5 min-h-[42px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold border border-slate-200 dark:border-slate-700 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Main Dashboard
          </button>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1">
          <HelpCircle className="w-3.5 h-3.5 shrink-0" />
          Contact your School Administrator to adjust role permissions.
        </p>
      </div>
    </div>
  );
};
