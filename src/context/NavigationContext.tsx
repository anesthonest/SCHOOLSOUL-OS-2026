import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';

export interface BreadcrumbItem {
  view: string;
  label: string;
  params?: Record<string, any>;
}

export interface NavigationEntry {
  view: string;
  label: string;
  params?: Record<string, any>;
  scrollY?: number;
  timestamp: number;
}

export interface UnsavedChangesConfig {
  message?: string;
  onSave?: () => Promise<boolean | void> | boolean | void;
}

interface NavigationContextType {
  currentView: string;
  historyStack: NavigationEntry[];
  canGoBack: boolean;
  breadcrumbs: BreadcrumbItem[];
  hasUnsavedChanges: boolean;
  unsavedConfig: UnsavedChangesConfig | null;
  showUnsavedModal: boolean;
  navigateTo: (view: string, options?: { replace?: boolean; params?: Record<string, any> }) => void;
  goBack: () => void;
  setHasUnsavedChanges: (isDirty: boolean, config?: UnsavedChangesConfig) => void;
  confirmLeaveWithoutSaving: () => void;
  confirmSaveAndLeave: () => Promise<void>;
  cancelLeave: () => void;
  currentParams: Record<string, any>;
  getPreviousViewLabel: () => string;
}

export const SIMPLE_VIEW_LABELS: Record<string, string> = {
  'dashboard': 'Home Workspace',
  'admissions': 'Student Registration',
  'students': 'Students',
  'student-detail': 'Student Profile',
  'subject-management': 'Subjects',
  'academic-structure': 'Classes and Streams',
  'a-level-combinations': 'A-Level Combinations',
  'class-lists-mark-sheets': 'Grading and Examinations',
  'teacher-gradebook': 'Teacher Gradebook',
  'student-attendance': 'Attendance',
  'daily-register': 'Daily Attendance Register',
  'attendance-analytics': 'Attendance Summary',
  'report-cards': 'Reports and Report Cards',
  'finance-hub': 'Fees and Finance',
  'fee-structures': 'Fee Structures',
  'student-fee-accounts': 'Student Fee Accounts',
  'payment-processing': 'Record Payment',
  'receipts-management': 'Receipts',
  'income-expenditure': 'Income and Expenses',
  'budget-management': 'School Budget',
  'scholarships-discounts': 'Bursaries and Discounts',
  'financial-reports': 'Financial Reports',
  'financial-dashboards': 'Finance Overview',
  'payment-reminders': 'Fee Reminders',
  'staff-hr': 'Staff and Teachers',
  'staff-leave': 'Staff Leave',
  'staff-attendance-leave': 'Staff Attendance and Leave',
  'timetable-engine': 'School Timetable',
  'lesson-planner': 'Lesson Plans',
  'homework-assignments': 'Homework and Assignments',
  'assessment-exams': 'Exams and Tests',
  'academics-hub': 'Academics Overview',
  'daily-operations': 'Daily Operations',
  'visitor-management': 'Visitor Register',
  'parent-portal': 'Parent Portal',
  'direct-messaging': 'School Messages',
  'sms-engine': 'SMS Messages',
  'whatsapp-integration': 'WhatsApp Notices',
  'announcements': 'Announcements and Notices',
  'school-news': 'School News',
  'events-management': 'School Events',
  'ptm-meetings': 'Parent-Teacher Meetings',
  'consent-forms': 'Consent Forms',
  'feedback-surveys': 'Feedback and Surveys',
  'help-centre': 'Help and Support',
  'digital-community': 'School Community',
  'community-groups': 'Parent and Class Groups',
  'communication-dashboards': 'Communication Centre',
  'communication-analytics': 'Communication Summary',
    'policy-centre': 'SchoolSoul Rules',
  'school-regulations': 'SchoolSoul Rules',
  'report-designer': 'School Documents and Reports',
  'inventory-management': 'Library and Stores',
  'asset-management': 'School Property',
  'school-health-centre': 'School Clinic / Health Centre',
  'safeguarding-centre': 'Student Safety and Welfare',
  'student-welfare': 'Student Welfare',
  'behaviour-discipline': 'Student Conduct',
  'counselling-services': 'Guidance and Counselling',
  'incident-management': 'Incident Reports',
  'v9-student-marketplace': 'School Market / Canteen',
  'clubs-mentorship': 'School Clubs and Activities',
  'v9-school-clubs': 'School Clubs and Activities',
  'v25-learnguard': 'Student Learning Mode',
  'live-learning': 'Live Virtual Classroom',
  'v9-student-portfolio': 'Student Portfolio',
  'settings': 'School Settings',
  'settings-sector': 'Sector & Rules Configuration',
  'users': 'User Accounts',
  'roles': 'Roles and Permissions',
  'academic-calendar': 'Academic Year and Terms',
  'unified-subscription': 'Subscription and Billing',
  'commercial-value-center': 'Subscription and Billing',
  'backup': 'Backup and Data Management',
  'audit': 'System Activity',
  'health': 'System Health',
  'profile': 'My Profile',
  'v13-connect': 'Offline Peer Sync',
  'v26-final-system-integrity': 'System Security Check',
  'executive-cockpit': 'School Overview Report',
  'administration-dashboards': 'Administration Overview',
  'v9-hub': 'V9 Engagement Hub',
  'v8-intelligence-hub': 'School Intelligence Hub',
  'global-framework': 'Global Education Framework',
  'real-world-activation': 'Real-World Activation',
  'v37-quarantine-reconciliation': 'Legacy Quarantine Reconciliation',
  'v40-staging-pilot-readiness': 'Staging & Pilot Readiness (V40)',
  'global-country-config': 'Country & Language',
  'qualification-mapping': 'Qualification Mapping',
  'institution-verification': 'School Verification',
  'global-finance': 'Multi-Currency & FX',
  'education-network': 'School Network',
  'group-headquarters': 'School Groups',
  'opportunities-exchange': 'Scholarships & Opportunities',
  'student-mobility': 'Student Transfers',
  'authority-interop': 'Ministry Reports',
  'ecosystem-benchmarking': 'Peer Benchmarking',
  'academic-analytics': 'Academic Reports',
  'user-guide': 'User Guide',
};

// Master view metadata & hierarchy mapping for views
const BREADCRUMB_HIERARCHY: Record<string, BreadcrumbItem[]> = {
  'dashboard': [{ view: 'dashboard', label: 'Home Workspace' }],
  'v13-connect': [{ view: 'dashboard', label: 'Home' }, { view: 'v13-connect', label: 'Offline Peer Sync' }],
  'v11-student-innovation-hub': [{ view: 'dashboard', label: 'Home' }, { view: 'v11-student-innovation-hub', label: 'Student Projects' }],

  // Admissions & Students
  'admissions': [{ view: 'dashboard', label: 'Home' }, { view: 'admissions', label: 'Student Registration' }],
  'students': [{ view: 'dashboard', label: 'Home' }, { view: 'students', label: 'Students' }],
  'student-detail': [{ view: 'dashboard', label: 'Home' }, { view: 'students', label: 'Students' }, { view: 'student-detail', label: 'Student Profile' }],

  // Daily Operations
  'daily-operations': [{ view: 'dashboard', label: 'Home' }, { view: 'daily-operations', label: 'Daily Operations' }],
  'student-attendance': [{ view: 'dashboard', label: 'Home' }, { view: 'student-attendance', label: 'Attendance' }],
  'staff-attendance-leave': [{ view: 'dashboard', label: 'Home' }, { view: 'staff-hr', label: 'Staff and Teachers' }, { view: 'staff-attendance-leave', label: 'Staff Attendance and Leave' }],
  'daily-register': [{ view: 'dashboard', label: 'Home' }, { view: 'student-attendance', label: 'Attendance' }, { view: 'daily-register', label: 'Daily Master Register' }],
  'visitor-management': [{ view: 'dashboard', label: 'Home' }, { view: 'daily-operations', label: 'Daily Operations' }, { view: 'visitor-management', label: 'Visitor Register' }],
  'attendance-analytics': [{ view: 'dashboard', label: 'Home' }, { view: 'student-attendance', label: 'Attendance' }, { view: 'attendance-analytics', label: 'Attendance Summary' }],
  'academic-calendar': [{ view: 'dashboard', label: 'Home' }, { view: 'academic-calendar', label: 'Academic Year and Terms' }],

  // Academics
  'academics-hub': [{ view: 'dashboard', label: 'Home' }, { view: 'academics-hub', label: 'Academics Overview' }],
  'academic-structure': [{ view: 'dashboard', label: 'Home' }, { view: 'academic-structure', label: 'Classes and Streams' }],
  'subject-management': [{ view: 'dashboard', label: 'Home' }, { view: 'subject-management', label: 'Subjects' }],
  'a-level-combinations': [{ view: 'dashboard', label: 'Home' }, { view: 'a-level-combinations', label: 'A-Level Combinations' }],
  'timetable-engine': [{ view: 'dashboard', label: 'Home' }, { view: 'timetable-engine', label: 'School Timetable' }],
  'lesson-planner': [{ view: 'dashboard', label: 'Home' }, { view: 'lesson-planner', label: 'Lesson Plans' }],
  'homework-assignments': [{ view: 'dashboard', label: 'Home' }, { view: 'homework-assignments', label: 'Homework and Assignments' }],
  'assessment-exams': [{ view: 'dashboard', label: 'Home' }, { view: 'assessment-exams', label: 'Exams and Tests' }],
  'teacher-gradebook': [{ view: 'dashboard', label: 'Home' }, { view: 'teacher-gradebook', label: 'Teacher Gradebook' }],
  'class-lists-mark-sheets': [{ view: 'dashboard', label: 'Home' }, { view: 'class-lists-mark-sheets', label: 'Grading and Examinations' }],
  'report-cards': [{ view: 'dashboard', label: 'Home' }, { view: 'report-cards', label: 'Reports and Report Cards' }],
  'academic-analytics': [{ view: 'dashboard', label: 'Home' }, { view: 'academic-analytics', label: 'Academic Reports' }],
  'certificates-transcripts': [{ view: 'dashboard', label: 'Home' }, { view: 'certificates-transcripts', label: 'Certificates and Transcripts' }],

  // Finance
  'finance-hub': [{ view: 'dashboard', label: 'Home' }, { view: 'finance-hub', label: 'Fees and Finance' }],
  'fee-structures': [{ view: 'dashboard', label: 'Home' }, { view: 'finance-hub', label: 'Fees and Finance' }, { view: 'fee-structures', label: 'Fee Structures' }],
  'student-fee-accounts': [{ view: 'dashboard', label: 'Home' }, { view: 'student-fee-accounts', label: 'Student Fee Accounts' }],
  'payment-processing': [{ view: 'dashboard', label: 'Home' }, { view: 'finance-hub', label: 'Fees and Finance' }, { view: 'payment-processing', label: 'Record Payment' }],
  'receipts-management': [{ view: 'dashboard', label: 'Home' }, { view: 'receipts-management', label: 'Receipts' }],
  'scholarships-discounts': [{ view: 'dashboard', label: 'Home' }, { view: 'finance-hub', label: 'Fees and Finance' }, { view: 'scholarships-discounts', label: 'Bursaries and Discounts' }],
  'budget-management': [{ view: 'dashboard', label: 'Home' }, { view: 'finance-hub', label: 'Fees and Finance' }, { view: 'budget-management', label: 'School Budget' }],
  'income-expenditure': [{ view: 'dashboard', label: 'Home' }, { view: 'finance-hub', label: 'Fees and Finance' }, { view: 'income-expenditure', label: 'Income and Expenses' }],
  'financial-reports': [{ view: 'dashboard', label: 'Home' }, { view: 'finance-hub', label: 'Fees and Finance' }, { view: 'financial-reports', label: 'Financial Reports' }],
  'financial-dashboards': [{ view: 'dashboard', label: 'Home' }, { view: 'finance-hub', label: 'Fees and Finance' }, { view: 'financial-dashboards', label: 'Finance Overview' }],
  'payment-reminders': [{ view: 'dashboard', label: 'Home' }, { view: 'finance-hub', label: 'Fees and Finance' }, { view: 'payment-reminders', label: 'Fee Reminders' }],

  // Communication
  'communication-dashboards': [{ view: 'dashboard', label: 'Home' }, { view: 'communication-dashboards', label: 'Communication Centre' }],
  'parent-portal': [{ view: 'dashboard', label: 'Home' }, { view: 'parent-portal', label: 'Parent Portal' }],
  'direct-messaging': [{ view: 'dashboard', label: 'Home' }, { view: 'direct-messaging', label: 'School Messages' }],
  'sms-engine': [{ view: 'dashboard', label: 'Home' }, { view: 'sms-engine', label: 'SMS Messages' }],
  'whatsapp-integration': [{ view: 'dashboard', label: 'Home' }, { view: 'whatsapp-integration', label: 'WhatsApp Notices' }],
  'announcements': [{ view: 'dashboard', label: 'Home' }, { view: 'announcements', label: 'Announcements and Notices' }],
  'school-news': [{ view: 'dashboard', label: 'Home' }, { view: 'school-news', label: 'School News' }],
  'events-management': [{ view: 'dashboard', label: 'Home' }, { view: 'events-management', label: 'School Events' }],
  'ptm-meetings': [{ view: 'dashboard', label: 'Home' }, { view: 'ptm-meetings', label: 'Parent-Teacher Meetings' }],
  'consent-forms': [{ view: 'dashboard', label: 'Home' }, { view: 'consent-forms', label: 'Consent Forms' }],
  'feedback-surveys': [{ view: 'dashboard', label: 'Home' }, { view: 'feedback-surveys', label: 'Feedback and Surveys' }],
  'help-centre': [{ view: 'dashboard', label: 'Home' }, { view: 'help-centre', label: 'Help and Support' }],
  'community-groups': [{ view: 'dashboard', label: 'Home' }, { view: 'community-groups', label: 'Parent and Class Groups' }],
  'emergency-alerts': [{ view: 'dashboard', label: 'Home' }, { view: 'emergency-alerts', label: 'Emergency Alerts' }],
  'communication-analytics': [{ view: 'dashboard', label: 'Home' }, { view: 'communication-analytics', label: 'Communication Summary' }],

  // Management & Services
  'administration-dashboards': [{ view: 'dashboard', label: 'Home' }, { view: 'administration-dashboards', label: 'Administration Overview' }],
  'safeguarding-centre': [{ view: 'dashboard', label: 'Home' }, { view: 'safeguarding-centre', label: 'Student Safety and Welfare' }],
  'student-welfare': [{ view: 'dashboard', label: 'Home' }, { view: 'student-welfare', label: 'Student Welfare' }],
  'behaviour-discipline': [{ view: 'dashboard', label: 'Home' }, { view: 'behaviour-discipline', label: 'Student Conduct' }],
  'counselling-services': [{ view: 'dashboard', label: 'Home' }, { view: 'counselling-services', label: 'Guidance and Counselling' }],
  'school-health-centre': [{ view: 'dashboard', label: 'Home' }, { view: 'school-health-centre', label: 'School Clinic / Health Centre' }],
  'incident-management': [{ view: 'dashboard', label: 'Home' }, { view: 'incident-management', label: 'Incident Reports' }],
  'staff-hr': [{ view: 'dashboard', label: 'Home' }, { view: 'staff-hr', label: 'Staff and Teachers' }],
  'staff-leave': [{ view: 'dashboard', label: 'Home' }, { view: 'staff-leave', label: 'Staff Leave' }],
  'asset-management': [{ view: 'dashboard', label: 'Home' }, { view: 'asset-management', label: 'School Property' }],
  'inventory-management': [{ view: 'dashboard', label: 'Home' }, { view: 'inventory-management', label: 'Library and Stores' }],
  'policy-centre': [{ view: 'dashboard', label: 'Home' }, { view: 'policy-centre', label: 'SchoolSoul Rules' }],
  'school-regulations': [{ view: 'dashboard', label: 'Home' }, { view: 'school-regulations', label: 'SchoolSoul Rules' }],
  'report-designer': [{ view: 'dashboard', label: 'Home' }, { view: 'report-designer', label: 'School Documents and Reports' }],
  'v9-student-marketplace': [{ view: 'dashboard', label: 'Home' }, { view: 'v9-student-marketplace', label: 'School Market / Canteen' }],
  'clubs-mentorship': [{ view: 'dashboard', label: 'Home' }, { view: 'clubs-mentorship', label: 'School Clubs and Activities' }],
  'v25-learnguard': [{ view: 'dashboard', label: 'Home' }, { view: 'v25-learnguard', label: 'Student Learning Mode' }],
  'live-learning': [{ view: 'dashboard', label: 'Home' }, { view: 'live-learning', label: 'Live Virtual Classroom' }],

  // System Settings & Admin
  'users': [{ view: 'dashboard', label: 'Home' }, { view: 'users', label: 'User Accounts' }],
  'roles': [{ view: 'dashboard', label: 'Home' }, { view: 'roles', label: 'Roles and Permissions' }],
  'audit': [{ view: 'dashboard', label: 'Home' }, { view: 'audit', label: 'System Activity' }],
  'settings': [{ view: 'dashboard', label: 'Home' }, { view: 'settings', label: 'School Settings' }],
  'settings-sector': [{ view: 'dashboard', label: 'Home' }, { view: 'settings', label: 'School Settings' }, { view: 'settings-sector', label: 'Sector & Rules Configuration' }],
  'unified-subscription': [{ view: 'dashboard', label: 'Home' }, { view: 'unified-subscription', label: 'Subscription and Billing' }],
  'commercial-value-center': [{ view: 'dashboard', label: 'Home' }, { view: 'commercial-value-center', label: 'Subscription and Billing' }],
  'backup': [{ view: 'dashboard', label: 'Home' }, { view: 'backup', label: 'Backup and Data Management' }],
  'health': [{ view: 'dashboard', label: 'Home' }, { view: 'health', label: 'System Health' }],
  'profile': [{ view: 'dashboard', label: 'Home' }, { view: 'profile', label: 'My Profile' }],
  'executive-cockpit': [{ view: 'dashboard', label: 'Home' }, { view: 'executive-cockpit', label: 'School Overview Report' }],
  'global-country-config': [{ view: 'dashboard', label: 'Home' }, { view: 'global-country-config', label: 'Country & Language Packs' }],
  'qualification-mapping': [{ view: 'dashboard', label: 'Home' }, { view: 'qualification-mapping', label: 'Qualification Mapping & NQF' }],
  'institution-verification': [{ view: 'dashboard', label: 'Home' }, { view: 'institution-verification', label: 'Institutional Identity & Verification' }],
  'global-finance': [{ view: 'dashboard', label: 'Home' }, { view: 'global-finance', label: 'Multi-Currency Finance & FX' }],
};

const NavigationContext = createContext<NavigationContextType | null>(null);

interface NavigationProviderProps {
  children: React.ReactNode;
  activeView: string;
  onNavigate: (view: string) => void;
}

export const NavigationProvider: React.FC<NavigationProviderProps> = ({ children, activeView, onNavigate }) => {
  const resolveLabel = (view: string) =>
    BREADCRUMB_HIERARCHY[view]?.[BREADCRUMB_HIERARCHY[view].length - 1]?.label ||
    SIMPLE_VIEW_LABELS[view] ||
    view.replace(/-/g, ' ');

  const [historyStack, setHistoryStack] = useState<NavigationEntry[]>(() => [
    { view: 'dashboard', label: 'Home Workspace', timestamp: Date.now() },
    ...(activeView !== 'dashboard' ? [{ view: activeView, label: resolveLabel(activeView), timestamp: Date.now() }] : []),
  ]);

  const [currentParams, setCurrentParams] = useState<Record<string, any>>({});
  const [hasUnsavedChanges, setHasUnsavedChangesState] = useState<boolean>(false);
  const [unsavedConfig, setUnsavedConfig] = useState<UnsavedChangesConfig | null>(null);
  const [showUnsavedModal, setShowUnsavedModal] = useState<boolean>(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);

  useEffect(() => {
    setHistoryStack((prev) => {
      const top = prev[prev.length - 1];
      if (top?.view === activeView) return prev;
      return [...prev, { view: activeView, label: resolveLabel(activeView), timestamp: Date.now() }];
    });
  }, [activeView]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = unsavedConfig?.message || 'You have unsaved changes. Are you sure you want to leave?';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges, unsavedConfig]);

  const setHasUnsavedChanges = useCallback((isDirty: boolean, config?: UnsavedChangesConfig) => {
    setHasUnsavedChangesState(isDirty);
    if (isDirty && config) {
      setUnsavedConfig(config);
    } else if (!isDirty) {
      setUnsavedConfig(null);
    }
  }, []);

  const performNavigation = useCallback(
    (targetView: string, params?: Record<string, any>) => {
      if (params) setCurrentParams(params);
      setHistoryStack((prev) => {
        if (prev[prev.length - 1]?.view === targetView) return prev;
        return [...prev, { view: targetView, label: resolveLabel(targetView), params, timestamp: Date.now() }];
      });
      onNavigate(targetView);
    },
    [onNavigate]
  );

  const navigateTo = useCallback(
    (view: string, options?: { replace?: boolean; params?: Record<string, any> }) => {
      const action = () => performNavigation(view, options?.params);
      if (hasUnsavedChanges) {
        setPendingAction(() => action);
        setShowUnsavedModal(true);
        return;
      }
      action();
    },
    [hasUnsavedChanges, performNavigation]
  );

  const goBack = useCallback(() => {
    const action = () => {
      if (historyStack.length > 1) {
        const updatedStack = [...historyStack];
        updatedStack.pop();
        const prevEntry = updatedStack[updatedStack.length - 1];
        setHistoryStack(updatedStack);
        if (prevEntry) {
          if (prevEntry.params) setCurrentParams(prevEntry.params);
          onNavigate(prevEntry.view);
          return;
        }
      }

      const currentHierarchy = BREADCRUMB_HIERARCHY[activeView];
      if (currentHierarchy && currentHierarchy.length > 1) {
        const parent = currentHierarchy[currentHierarchy.length - 2];
        onNavigate(parent.view);
      } else {
        onNavigate('dashboard');
      }
    };

    if (hasUnsavedChanges) {
      setPendingAction(() => action);
      setShowUnsavedModal(true);
      return;
    }
    action();
  }, [activeView, hasUnsavedChanges, historyStack, onNavigate]);

  const confirmLeaveWithoutSaving = useCallback(() => {
    setHasUnsavedChangesState(false);
    setUnsavedConfig(null);
    setShowUnsavedModal(false);
    if (pendingAction) {
      pendingAction();
      setPendingAction(null);
    }
  }, [pendingAction]);

  const confirmSaveAndLeave = useCallback(async () => {
    if (unsavedConfig?.onSave) {
      try {
        const result = await unsavedConfig.onSave();
        if (result === false) return;
      } catch (err) {
        console.error('Error auto-saving before navigation:', err);
        return;
      }
    }
    confirmLeaveWithoutSaving();
  }, [confirmLeaveWithoutSaving, unsavedConfig]);

  const cancelLeave = useCallback(() => {
    setShowUnsavedModal(false);
    setPendingAction(null);
  }, []);

  const getBreadcrumbs = useCallback((): BreadcrumbItem[] => {
    const defaultHierarchy = BREADCRUMB_HIERARCHY[activeView];
    if (defaultHierarchy) return defaultHierarchy;
    return [
      { view: 'dashboard', label: 'Home Workspace' },
      { view: activeView, label: SIMPLE_VIEW_LABELS[activeView] || activeView.replace(/-/g, ' ') },
    ];
  }, [activeView]);

  const getPreviousViewLabel = useCallback((): string => {
    if (historyStack.length > 1) {
      return historyStack[historyStack.length - 2].label;
    }
    const breadcrumbs = BREADCRUMB_HIERARCHY[activeView];
    if (breadcrumbs && breadcrumbs.length > 1) {
      return breadcrumbs[breadcrumbs.length - 2].label;
    }
    return 'Home Workspace';
  }, [activeView, historyStack]);

  const canGoBack = activeView !== 'dashboard';

  return (
    <NavigationContext.Provider
      value={{
        currentView: activeView,
        historyStack,
        canGoBack,
        breadcrumbs: getBreadcrumbs(),
        hasUnsavedChanges,
        unsavedConfig,
        showUnsavedModal,
        navigateTo,
        goBack,
        setHasUnsavedChanges,
        confirmLeaveWithoutSaving,
        confirmSaveAndLeave,
        cancelLeave,
        currentParams,
        getPreviousViewLabel,
      }}
    >
      {children}
    </NavigationContext.Provider>
  );
};

export const useNavigation = (): NavigationContextType => {
  const context = useContext(NavigationContext);
  if (!context) {
    throw new Error('useNavigation must be used within a NavigationProvider');
  }
  return context;
};
