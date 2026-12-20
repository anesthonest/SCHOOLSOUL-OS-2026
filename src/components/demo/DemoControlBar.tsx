import React, { useState } from 'react';
import {
  Sparkles,
  Users,
  ChevronDown,
  ChevronUp,
  X,
  Play,
  ArrowRight,
  ShieldAlert,
  UserCheck,
  Building2,
  Check,
} from 'lucide-react';
import { useDemoMode } from '../../context/DemoModeContext';
import { DEMO_PERSONAS } from '../../services/demoModeService';
import { Button } from '../ui/Button';

interface DemoControlBarProps {
  onGoToRegisterSchool?: () => void;
  onNavigateToView?: (view: string) => void;
}

export const DemoControlBar: React.FC<DemoControlBarProps> = ({
  onGoToRegisterSchool,
  onNavigateToView,
}) => {
  const {
    isDemoMode,
    activePersona,
    switchPersona,
    exitDemoMode,
    openTrialModal,
    openWorkflowModal,
  } = useDemoMode();

  const [isCollapsed, setIsCollapsed] = useState(false);

  if (!isDemoMode) return null;

  return (
    <aside
      aria-label="Demonstration Controls"
      className="fixed bottom-0 inset-x-0 z-40 bg-slate-900/95 dark:bg-slate-950/95 text-white backdrop-blur-md border-t border-slate-700/80 shadow-2xl transition-all duration-200"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5">
        <div className="flex flex-col md:flex-row items-center justify-between gap-3">
          {/* Zone 1: Demo Brand & Active Persona Identity */}
          <div className="flex items-center justify-between w-full md:w-auto gap-3">
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-xs sm:text-sm tracking-wide text-white uppercase whitespace-nowrap">
                SchoolSoul OS
              </span>
              <span className="text-slate-500">/</span>
              <span className="text-[11px] font-semibold text-emerald-400 whitespace-nowrap">
                Interactive Demo
              </span>
            </div>

            {/* Collapse / Expand toggle on mobile */}
            <button
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="md:hidden p-1 text-slate-400 hover:text-white rounded"
              aria-label={isCollapsed ? 'Expand demo bar' : 'Collapse demo bar'}
            >
              {isCollapsed ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>

          {/* Zone 2: Role Switcher & Persona Tabs */}
          {!isCollapsed && (
            <div className="flex items-center gap-1 overflow-x-auto w-full md:w-auto py-1 md:py-0">
              <span className="text-[11px] text-slate-400 font-medium mr-1 hidden lg:inline">
                Acting as:
              </span>
              {Object.values(DEMO_PERSONAS).map((persona) => {
                const isActive = activePersona.key === persona.key;
                return (
                  <button
                    key={persona.key}
                    type="button"
                    onClick={() => {
                      switchPersona(persona.key);
                      if (onNavigateToView && persona.defaultView) {
                        onNavigateToView(persona.defaultView);
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-xs ring-1 ring-blue-400'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <span>{persona.label}</span>
                    {isActive && <Check className="w-3 h-3 text-white shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}

          {/* Zone 3: Workflow Trigger & Conversion CTAs */}
          {!isCollapsed && (
            <div className="flex items-center gap-2 w-full md:w-auto justify-end">
              <button
                type="button"
                onClick={() => openWorkflowModal()}
                className="px-3 py-1.5 text-xs font-bold rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 text-blue-400 fill-blue-400" />
                <span>Workflows</span>
              </button>

              <button
                type="button"
                onClick={openTrialModal}
                className="px-3.5 py-1.5 text-xs font-extrabold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                START FREE TRIAL
              </button>

              {onGoToRegisterSchool && (
                <button
                  type="button"
                  onClick={onGoToRegisterSchool}
                  className="hidden sm:inline-flex px-3 py-1.5 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  REGISTER SCHOOL
                </button>
              )}

              <button
                type="button"
                onClick={exitDemoMode}
                className="p-1.5 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer rounded-lg hover:bg-slate-800"
                title="Exit Interactive Demo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
