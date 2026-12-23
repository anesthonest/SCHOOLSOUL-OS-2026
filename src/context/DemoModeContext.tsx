import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  DemoPersona,
  DEMO_PERSONAS,
  isDemoModeActive,
  getActiveDemoPersonaKey,
  getDemoAuthToken,
  setDemoAuthToken,
  setDemoModeActive,
  isDemoOfflineSimulated,
  setDemoOfflineSimulated,
} from '../services/demoModeService';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

export interface DemoSummaryCounts {
  students: number;
  teachingStaff: number;
  nonTeachingStaff: number;
  staff: number;
  classes: number;
  streams: number;
  subjects: number;
  combinations: number;
  guardians: number;
  feeAccounts: number;
  payments: number;
  receipts: number;
  attendance: number;
  assessments: number;
  markSheets: number;
  marks: number;
  reportCards: number;
  timetableSlots: number;
  responsibilities: number;
  regulations: number;
  safeguardingCases: number;
  demoUsers: number;
}

interface DemoModeContextType {
  isDemoMode: boolean;
  activePersona: DemoPersona;
  demoSummary: DemoSummaryCounts | null;
  demoSchoolName: string;
  enterDemoMode: (personaKey?: string) => void;
  exitDemoMode: () => void;
  switchPersona: (personaKey: string) => void;
  refreshDemoSummary: () => Promise<void>;
  resetDemoData: () => Promise<void>;
  isTrialModalOpen: boolean;
  openTrialModal: () => void;
  closeTrialModal: () => void;
  isWorkflowModalOpen: boolean;
  activeWorkflowId: string | null;
  openWorkflowModal: (workflowId?: string) => void;
  closeWorkflowModal: () => void;
  offlineSimulated: boolean;
  toggleOfflineSimulation: () => void;
}

const DemoModeContext = createContext<DemoModeContextType | undefined>(undefined);

export const DemoModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { setUserDirectly, user, logout } = useAuth();
  const { showSuccess, showInfo, showError } = useToast();

  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => isDemoModeActive());
  const [personaKey, setPersonaKey] = useState<string>(() => getActiveDemoPersonaKey());
  const [demoSummary, setDemoSummary] = useState<DemoSummaryCounts | null>(null);
  const [demoSchoolName, setDemoSchoolName] = useState<string>('St. Jude International Academy (DEMO)');
  const [offlineSimulated, setOfflineSimulatedState] = useState<boolean>(() => isDemoOfflineSimulated());
  const [isTrialModalOpen, setIsTrialModalOpen] = useState<boolean>(false);
  const [isWorkflowModalOpen, setIsWorkflowModalOpen] = useState<boolean>(false);
  const [activeWorkflowId, setActiveWorkflowId] = useState<string | null>(null);

  const activePersona: DemoPersona = DEMO_PERSONAS[personaKey] || DEMO_PERSONAS.headteacher;

  const refreshDemoSummary = useCallback(async () => {
    try {
      const res = await fetch('/api/demo/summary');
      if (!res.ok) return;
      const data = await res.json();
      if (data?.counts) setDemoSummary(data.counts);
      if (data?.schoolName) setDemoSchoolName(data.schoolName);
    } catch {
      // Offline fallback: keep last loaded summary without fabricating numbers
    }
  }, []);

  const acquireBackendDemoSession = useCallback(async (key: string, fallbackPersona: DemoPersona) => {
    try {
      const res = await fetch('/api/demo/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ personaKey: key }),
      });
      if (!res.ok) return fallbackPersona.userObject;
      const data = await res.json();
      if (data?.token) {
        setDemoAuthToken(data.token);
      }
      if (data?.user && typeof window !== 'undefined') {
        sessionStorage.setItem('schoolsoul_demo_user', JSON.stringify(data.user));
        return data.user;
      }
    } catch {
      // Offline fallback keeps demo persona object without fabricating server token
    }
    return fallbackPersona.userObject;
  }, []);

  // Sync auth state when entering/switching persona in demo mode
  const syncDemoUserSession = useCallback(
    async (persona: DemoPersona, updateHash = true) => {
      const serverUser = await acquireBackendDemoSession(persona.key, persona);
      if (setUserDirectly) {
        setUserDirectly(serverUser, persona.roleName);
      }
      if (updateHash && persona.defaultView) {
        window.location.hash = `#${persona.defaultView}`;
      }
      void refreshDemoSummary();
    },
    [acquireBackendDemoSession, setUserDirectly, refreshDemoSummary]
  );

  const enterDemoMode = useCallback(
    (initialPersonaKey: string = 'headteacher') => {
      const selectedPersona = DEMO_PERSONAS[initialPersonaKey] || DEMO_PERSONAS.headteacher;
      setDemoModeActive(true, selectedPersona.key);
      setIsDemoMode(true);
      setPersonaKey(selectedPersona.key);
      void syncDemoUserSession(selectedPersona, true);
      showSuccess(`DEMO active: ${selectedPersona.fullName} (${selectedPersona.roleName})`);
    },
    [syncDemoUserSession, showSuccess]
  );

  const switchPersona = useCallback(
    (targetPersonaKey: string) => {
      const targetPersona = DEMO_PERSONAS[targetPersonaKey];
      if (!targetPersona) return;
      setDemoModeActive(true, targetPersona.key);
      setPersonaKey(targetPersona.key);
      void syncDemoUserSession(targetPersona, true);
      showInfo(`DEMO role: ${targetPersona.fullName} (${targetPersona.roleName})`);
    },
    [syncDemoUserSession, showInfo]
  );

  const resetDemoData = useCallback(async () => {
    try {
      const token = getDemoAuthToken();
      if (!token) {
        showError('Demo session token missing. Re-enter Demo Mode to reset.');
        return;
      }
      const res = await fetch('/api/demo/reset', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (!res.ok) {
        showError(data?.error || 'Could not reset demo data.');
        return;
      }
      if (data?.counts) setDemoSummary(data.counts);
      showSuccess('DEMO data reset cleanly.');
    } catch {
      showError('Could not reset demo data while offline.');
    }
  }, [showSuccess, showError]);

  const exitDemoMode = useCallback(async () => {
    setDemoModeActive(false);
    setIsDemoMode(false);
    setDemoOfflineSimulated(false);
    setOfflineSimulatedState(false);
    setIsTrialModalOpen(false);
    setIsWorkflowModalOpen(false);
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('schoolsoul_demo_user');
    }
    if (logout) {
      await logout();
    } else if (setUserDirectly) {
      setUserDirectly(null);
    }
    window.location.hash = '';
    showInfo('Exited Interactive Demo.');
  }, [logout, setUserDirectly, showInfo]);

  const toggleOfflineSimulation = useCallback(() => {
    const newState = !offlineSimulated;
    setDemoOfflineSimulated(newState);
    setOfflineSimulatedState(newState);
    if (newState) {
      showInfo('Offline mode simulated. Changes stay local until synced.');
    } else {
      showSuccess('Reconnected. Queued records ready to sync.');
    }
  }, [offlineSimulated, showInfo, showSuccess]);

  const openTrialModal = useCallback(() => setIsTrialModalOpen(true), []);
  const closeTrialModal = useCallback(() => setIsTrialModalOpen(false), []);
  const openWorkflowModal = useCallback((workflowId?: string) => {
    setActiveWorkflowId(workflowId || null);
    setIsWorkflowModalOpen(true);
  }, []);
  const closeWorkflowModal = useCallback(() => {
    setIsWorkflowModalOpen(false);
    setActiveWorkflowId(null);
  }, []);

  // Hydrate backend demo session & live summary when booting into active demo mode
  useEffect(() => {
    if (isDemoMode) {
      const persona = DEMO_PERSONAS[personaKey] || DEMO_PERSONAS.headteacher;
      if (!user || !getDemoAuthToken()) {
        void syncDemoUserSession(persona, false);
      } else {
        void refreshDemoSummary();
      }
    }
  }, [isDemoMode, user, personaKey, syncDemoUserSession, refreshDemoSummary]);

  return (
    <DemoModeContext.Provider
      value={{
        isDemoMode,
        activePersona,
        demoSummary,
        demoSchoolName,
        enterDemoMode,
        exitDemoMode,
        switchPersona,
        refreshDemoSummary,
        resetDemoData,
        isTrialModalOpen,
        openTrialModal,
        closeTrialModal,
        isWorkflowModalOpen,
        activeWorkflowId,
        openWorkflowModal,
        closeWorkflowModal,
        offlineSimulated,
        toggleOfflineSimulation,
      }}
    >
      {children}
    </DemoModeContext.Provider>
  );
};

export const useDemoMode = () => {
  const context = useContext(DemoModeContext);
  if (!context) {
    throw new Error('useDemoMode must be used within a DemoModeProvider');
  }
  return context;
};
