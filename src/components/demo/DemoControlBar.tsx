import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  X,
  Play,
  RotateCcw,
  Check,
} from 'lucide-react';
import { useDemoMode } from '../../context/DemoModeContext';
import { DEMO_PERSONAS } from '../../services/demoModeService';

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
    demoSummary,
    switchPersona,
    resetDemoData,
    exitDemoMode,
    openTrialModal,
    openWorkflowModal,
  } = useDemoMode();

  const [isCollapsed, setIsCollapsed] = useState(false);

  if (!isDemoMode) return null;

  return (
    <aside
      aria-label="Demonstration Controls"
      className="fixed bottom-0 inset-x-0 z-40 bg-slate-900/95 dark:bg-slate-950/95 text-white backdrop-blur-md border-t border-amber-500/40 shadow-2xl transition-all duration-200"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2">
        <div className="flex flex-col lg:flex-row items-center justify-between gap-2">
          {/* Zone 1: Clear DEMO label + live DB counts */}
          <div className="flex items-center justify-between w-full lg:w-auto gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-black text-[10px] tracking-wider uppercase shrink-0">
                DEMO
              </span>
              <span className="text-[11px] font-semibold text-slate-200 whitespace-nowrap truncate">
                {demoSummary
                  ? `${demoSummary.students} Students · ${demoSummary.staff} Staff · ${demoSummary.classes} Classes`
                  : 'Interactive Demo'}
              </span>
            </div>

            <button
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="lg:hidden p-1 text-slate-400 hover:text-white rounded"
              aria-label={isCollapsed ? 'Expand demo bar' : 'Collapse demo bar'}
            >
              {isCollapsed ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>

          {/* Zone 2: All 9 Role Switcher Buttons */}
          {!isCollapsed && (
            <div className="flex items-center gap-1 overflow-x-auto w-full lg:w-auto py-0.5 max-w-full">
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
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1 shrink-0 ${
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

          {/* Zone 3: Actions */}
          {!isCollapsed && (
            <div className="flex items-center gap-1.5 w-full lg:w-auto justify-end shrink-0">
              <button
                type="button"
                onClick={() => openWorkflowModal()}
                className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3 h-3 text-blue-400 fill-blue-400" />
                <span>Workflows</span>
              </button>

              <button
                type="button"
                onClick={() => void resetDemoData()}
                className="px-2 py-1 text-[11px] font-bold rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                title="Reset DEMO tenant data only"
              >
                <RotateCcw className="w-3 h-3" />
                <span className="hidden xl:inline">Reset</span>
              </button>

              <button
                type="button"
                onClick={openTrialModal}
                className="px-2.5 py-1 text-[11px] font-extrabold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                Start Trial
              </button>

              {onGoToRegisterSchool && (
                <button
                  type="button"
                  onClick={onGoToRegisterSchool}
                  className="hidden 2xl:inline-flex px-2.5 py-1 text-[11px] font-bold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  Register
                </button>
              )}

              <button
                type="button"
                onClick={exitDemoMode}
                className="p-1 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer rounded-lg hover:bg-slate-800"
                title="Exit Demo"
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
