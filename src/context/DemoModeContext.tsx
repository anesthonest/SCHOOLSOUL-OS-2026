import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  DemoPersona,
  DEMO_PERSONAS,
  isDemoModeActive,
  getActiveDemoPersonaKey,
  setDemoModeActive,
  isDemoOfflineSimulated,
  setDemoOfflineSimulated,
} from '../services/demoModeService';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

interface DemoModeContextType {
  isDemoMode: boolean;
  activePersona: DemoPersona;
  enterDemoMode: (personaKey?: string) => void;
  exitDemoMode: () => void;
  switchPersona: (personaKey: string) => void;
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
  const { showSuccess, showInfo } = useToast();

  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => isDemoModeActive());
  const [personaKey, setPersonaKey] = useState<string>(() => getActiveDemoPersonaKey());
  const [offlineSimulated, setOfflineSimulatedState] = useState<boolean>(() => isDemoOfflineSimulated());
  const [isTrialModalOpen, setIsTrialModalOpen] = useState<boolean>(false);
  const [isWorkflowModalOpen, setIsWorkflowModalOpen] = useState<boolean>(false);
  const [activeWorkflowId, setActiveWorkflowId] = useState<string | null>(null);

  const activePersona: DemoPersona = DEMO_PERSONAS[personaKey] || DEMO_PERSONAS.headteacher;

  // Sync auth state when entering/switching persona in demo mode
  const syncDemoUserSession = useCallback(
    (persona: DemoPersona) => {
      if (setUserDirectly) {
        setUserDirectly(persona.userObject, persona.roleName);
      }
      // Set hash view if current view is not dashboard or persona-specific
      if (persona.defaultView) {
        const curHash = window.location.hash.replace(/^#\/?/, '');
        if (!curHash || curHash === 'dashboard' || curHash === 'login') {
          window.location.hash = `#${persona.defaultView}`;
        }
      }
    },
    [setUserDirectly]
  );

  const enterDemoMode = useCallback(
    (initialPersonaKey: string = 'headteacher') => {
      const selectedPersona = DEMO_PERSONAS[initialPersonaKey] || DEMO_PERSONAS.headteacher;
      setDemoModeActive(true, selectedPersona.key);
      setIsDemoMode(true);
      setPersonaKey(selectedPersona.key);
      syncDemoUserSession(selectedPersona);
      showSuccess(`Demo Workspace Active: Acting as ${selectedPersona.fullName} (${selectedPersona.roleName})`);
    },
    [syncDemoUserSession, showSuccess]
  );

  const switchPersona = useCallback(
    (targetPersonaKey: string) => {
      const targetPersona = DEMO_PERSONAS[targetPersonaKey];
      if (!targetPersona) return;
      setDemoModeActive(true, targetPersona.key);
      setPersonaKey(targetPersona.key);
      syncDemoUserSession(targetPersona);
      showInfo(`Switched role to: ${targetPersona.fullName} (${targetPersona.roleName})`);
    },
    [syncDemoUserSession, showInfo]
  );

  const exitDemoMode = useCallback(async () => {
    setDemoModeActive(false);
    setIsDemoMode(false);
    setDemoOfflineSimulated(false);
    setOfflineSimulatedState(false);
    setIsTrialModalOpen(false);
    setIsWorkflowModalOpen(false);
    if (logout) {
      await logout();
    } else if (setUserDirectly) {
      setUserDirectly(null);
    }
    window.location.hash = '';
    showInfo('Exited interactive demonstration mode. Returned to production entry.');
  }, [logout, setUserDirectly, showInfo]);

  const toggleOfflineSimulation = useCallback(() => {
    const newState = !offlineSimulated;
    setDemoOfflineSimulated(newState);
    setOfflineSimulatedState(newState);
    if (newState) {
      showInfo('Offline LAN mode simulated. Actions will store in local-first encrypted queue.');
    } else {
      showSuccess('Reconnected to school LAN & Cloud mesh. All pending records synchronized.');
    }
  }, [offlineSimulated, showInfo, showSuccess]);

  const openTrialModal = useCallback(() => {
    setIsTrialModalOpen(true);
  }, []);

  const closeTrialModal = useCallback(() => {
    setIsTrialModalOpen(false);
  }, []);

  const openWorkflowModal = useCallback((workflowId?: string) => {
    setActiveWorkflowId(workflowId || null);
    setIsWorkflowModalOpen(true);
  }, []);

  const closeWorkflowModal = useCallback(() => {
    setIsWorkflowModalOpen(false);
    setActiveWorkflowId(null);
  }, []);

  // When demo mode is initialized from storage on boot, sync user
  useEffect(() => {
    if (isDemoMode && !user) {
      const persona = DEMO_PERSONAS[personaKey] || DEMO_PERSONAS.headteacher;
      syncDemoUserSession(persona);
    }
  }, [isDemoMode, user, personaKey, syncDemoUserSession]);

  return (
    <DemoModeContext.Provider
      value={{
        isDemoMode,
        activePersona,
        enterDemoMode,
        exitDemoMode,
        switchPersona,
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
