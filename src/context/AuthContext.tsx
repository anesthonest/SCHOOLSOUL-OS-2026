import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import type { User, SchoolProfile, RoleDefinition, PermissionAction, ModuleName } from '../types';
import { db } from '../db/indexedDB';
import { fetchSchoolProfile, logAuditEvent, initializeLocalStoreDefaults, fetchAllRoles, isServerOnline, API_BASE } from '../services/api';
import { setDevUnrestrictedAccessCache } from '../security/accessControl';
import { clearMarketSessionCaches } from '../services/marketplaceCache';

interface AuthContextType {
  user: User | null;
  activeRole: string;
  setActiveRole: (role: string) => void;
  schoolProfile: SchoolProfile | null;
  roles: RoleDefinition[];
  isAuthenticated: boolean;
  isSetupComplete: boolean;
  isLoading: boolean;
  loading: boolean;
  isLockedDueToInactivity: boolean;
  isLocked: boolean;
  isDevUnrestrictedAccess: boolean;
  lockSession: () => void;
  login: (usernameOrEmail: string, password: string, rememberMe: boolean) => Promise<{ success: boolean; error?: string; status?: string; requestedRole?: string }>;
  logout: () => Promise<void>;
  unlockSession: (password: string) => Promise<{ success: boolean; error?: string }>;
  hasPermission: (module: ModuleName, action: PermissionAction) => boolean;
  refreshSchoolProfile: () => Promise<void>;
  refreshUsersAndRoles: () => Promise<void>;
  setUserDirectly?: (user: User | null, role?: string) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function normalizeRoleKey(role: string): string {
  const clean = (role || '').trim().toLowerCase();
  if (['super administrator', 'super admin', 'super-admin', 'platform admin'].includes(clean)) return 'super administrator';
  if (['administrator', 'admin', 'school admin', 'school administrator'].includes(clean)) return 'administrator';
  if (['ict administrator', 'ict admin', 'ict', 'it admin'].includes(clean)) return 'ict administrator';
  if (['school owner', 'owner', 'director'].includes(clean)) return 'school owner';
  if (['headteacher', 'head teacher', 'principal'].includes(clean)) return 'headteacher';
  if (['deputy headteacher', 'deputy'].includes(clean)) return 'deputy headteacher';
  if (['academic administrator', 'director of studies', 'dos', 'director of studies (dos)'].includes(clean)) return 'academic administrator';
  if (['department head', 'hod'].includes(clean)) return 'department head';
  if (['bursar', 'finance', 'finance officer'].includes(clean)) return 'bursar';
  if (clean === 'accountant') return 'accountant';
  if (clean === 'class teacher') return 'class teacher';
  if (clean === 'teacher' || clean === 'educator') return 'teacher';
  if (clean === 'registrar') return 'registrar';
  if (['vice chancellor', 'vc', 'rector', 'provost'].includes(clean)) return 'vice chancellor';
  if (clean === 'academic registrar') return 'academic registrar';
  if (['dean', 'dean of faculty', 'dean of school'].includes(clean)) return 'dean';
  if (['examinations officer', 'exam officer'].includes(clean)) return 'examinations officer';
  if (clean === 'admissions officer') return 'admissions officer';
  if (clean === 'group owner') return 'group owner';
  if (['group administrator', 'group admin'].includes(clean)) return 'group administrator';
  if (['group executive', 'group director'].includes(clean)) return 'group executive';
  if (['group finance officer', 'group bursar'].includes(clean)) return 'group finance officer';
  if (clean === 'group academic director') return 'group academic director';
  if (['institution head', 'institution administrator'].includes(clean)) return 'institution head';
  if (clean === 'parent' || clean === 'guardian') return 'parent';
  if (clean === 'student' || clean === 'pupil' || clean === 'learner') return 'student';
  if (clean === 'former headteacher') return 'former headteacher';
  if (['other staff', 'staff', 'support staff', 'security', 'driver', 'technician', 'matron', 'warden', 'lab technician', 'storekeeper'].includes(clean)) {
    return 'other staff';
  }
  return clean;
}

const EXECUTIVE_ADMIN_ROLES = new Set([
  'administrator',
  'super administrator',
  'ict administrator',
  'school owner',
]);

const HEADTEACHER_FINANCE_LIMITED_MODULES = new Set<string>([
  'Payment Engine',
  'Fee Structure',
  'Fee Accounts',
  'Income & Expenditure',
]);

function normalizeSchoolProfile(raw: any): SchoolProfile | null {
  if (!raw) return null;
  return {
    ...raw,
    schoolName: raw.schoolName || raw.name || 'SchoolSoul OS Institution',
    schoolLogo: raw.schoolLogo || raw.optionalLogo || '',
  };
}

function persistSessionMetadata(loggedUser: User, rememberMe: boolean, token?: string) {
  const storage = rememberMe ? localStorage : sessionStorage;
  storage.setItem('schoolsoul_user', JSON.stringify(loggedUser));
  if (token) {
    storage.setItem('schoolsoul_token', token);
  }
  localStorage.setItem('schoolsoul_user_role', loggedUser.role);
  localStorage.setItem('schoolsoul_user_id', loggedUser.id);
  localStorage.setItem('schoolsoul_user_name', loggedUser.fullName || loggedUser.username);
  if ((loggedUser as any).schoolId) {
    localStorage.setItem('schoolsoul_active_school_id', (loggedUser as any).schoolId);
  }
}

const SAFE_SHARED_VIEW_MODULES = new Set<string>([
  'Dashboard',
  'Notifications',
  'School Regulations',
  'School Help Centre',
  'Academic Calendar',
  'Events & Calendar',
  'Announcement Center',
  'School News',
  'Feedback & Surveys',
  'Direct Messaging',
  'Digital Community',
]);

const STUDENT_AND_PARENT_OPPORTUNITY_MODULES = new Set<string>([
  'Opportunity & Achievement Engine',
  'Student Skills Passport',
  'Skills Passport',
  'School Missions',
  'Opportunity Board',
  'Verified Digital Portfolio',
  'Achievement System',
  'School Showcase',
  'Clubs & Activities',
  'Sponsorship & Opportunity Bridge',
  'Scholarships & Grants',
]);

function evaluateBuiltInRoleBaseline(
  norm: string,
  module: ModuleName,
  action: PermissionAction,
  devUnrestrictedAccess = false
): boolean {
  // Controlled Temporary Development Inspection Mode: lift Former Headteacher limits in dev only
  if (norm === 'former headteacher') {
    if (devUnrestrictedAccess) {
      return true;
    }
    return action === 'View' && (module === 'Dashboard' || module === 'School Regulations');
  }

  // Headteacher / Vice Chancellor oversight baseline (respecting separation of duties)
  if (norm === 'headteacher' || norm === 'vice chancellor') {
    if (module === 'Backup & Restore' && action === 'Manage Backup') {
      return false;
    }
    if (HEADTEACHER_FINANCE_LIMITED_MODULES.has(module)) {
      return ['View', 'Approve', 'Export', 'View Reports'].includes(action);
    }
    if (module === 'Platform Oversight') {
      return false;
    }
    return true;
  }

  const v18EcosystemModules = [
    'Education Network',
    'Group Management',
    'Opportunities Exchange',
    'Student Mobility',
    'Authority & Interop',
    'Ecosystem Benchmarking',
  ];
  const v19GlobalModules = [
    'Global Country Config',
    'Qualification Mapping',
    'Institution Verification',
    'Global Finance Config',
  ];

  if (['group owner', 'group administrator', 'group executive'].includes(norm)) {
    if (
      [
        'Education Network',
        'Group Management',
        'Opportunities Exchange',
        'Authority & Interop',
        'Ecosystem Benchmarking',
        ...v19GlobalModules,
      ].includes(module)
    ) {
      return action !== 'Delete' || norm === 'group owner' || norm === 'group administrator';
    }
    if (module === 'Dashboard') return ['View', 'View Reports'].includes(action);
    return false;
  }

  if (norm === 'group finance officer') {
    return (
      ['Group Management', 'Opportunities Exchange', 'Ecosystem Benchmarking', 'Financial Reporting', 'Global Finance Config'].includes(module) &&
      ['View', 'View Reports', 'Export', 'Create', 'Edit'].includes(action)
    );
  }

  if (norm === 'group academic director') {
    return (
      ['Group Management', 'Education Network', 'Student Mobility', 'Authority & Interop', 'Ecosystem Benchmarking', 'Qualification Mapping', 'Global Country Config'].includes(module) &&
      ['View', 'View Reports', 'Export', 'Approve'].includes(action)
    );
  }

  if (norm === 'institution head') {
    return [...v18EcosystemModules, ...v19GlobalModules, 'Dashboard'].includes(module) && action !== 'Delete';
  }

  if (norm === 'deputy headteacher' || norm === 'academic administrator') {
    if (['Fee Structure', 'Fee Accounts', 'Payment Engine', 'Receipt Engine'].includes(module)) {
      return action === 'View' || action === 'View Reports';
    }
    if (module === 'Backup & Restore' || module === 'Roles & Permissions' || module === 'Platform Oversight') {
      return false;
    }
    if (module === 'Financial Reporting' && action !== 'View' && action !== 'View Reports') {
      return false;
    }
    return true;
  }

  if (norm === 'academic registrar' || norm === 'dean' || norm === 'examinations officer') {
    if (['Fee Structure', 'Fee Accounts', 'Payment Engine', 'Receipt Engine'].includes(module)) {
      return action === 'View' || action === 'View Reports';
    }
    if (
      [
        'Curriculum Intelligence',
        'Digital Learning',
        'Question Bank & Exams',
        'Progression & Research',
        'AI Academic Intelligence',
        'Verified Credentials',
        'Graduation & Clearance',
        'Alumni & Outcomes',
        'Education Network',
        'Opportunities Exchange',
        'Student Mobility',
        'Authority & Interop',
        'Ecosystem Benchmarking',
        'Global Country Config',
        'Qualification Mapping',
        'Institution Verification',
      ].includes(module)
    ) {
      return action !== 'Delete';
    }
    if (
      [
        'Academic Structure',
        'Subject Management',
        'Mark Sheets & Results',
        'Report Card Engine',
        'Assessment Engine',
        'Certificates & Transcripts',
        'Attendance Engine',
        'Student Passport',
        'Admissions Engine',
        'Report Designer',
        'School Regulations',
        'Staff HR Management',
        'Dashboard',
      ].includes(module)
    ) {
      return true;
    }
    return action === 'View' && SAFE_SHARED_VIEW_MODULES.has(module);
  }

  if (norm === 'admissions officer') {
    if (['Admissions Engine', 'Student Passport', 'Qualification Mapping', 'Student Mobility', 'Academic Structure'].includes(module)) {
      return action !== 'Delete';
    }
    return action === 'View' && SAFE_SHARED_VIEW_MODULES.has(module);
  }

  if (norm === 'other staff') {
    if (module === 'Staff Leave Engine') {
      return action === 'View' || action === 'Create';
    }
    if (module === 'Daily Operations') {
      return action === 'View';
    }
    return action === 'View' && SAFE_SHARED_VIEW_MODULES.has(module);
  }

  if (norm === 'parent') {
    if (action !== 'View' && module !== 'Parent-Teacher Meetings' && module !== 'Digital Consent Forms') {
      return false;
    }
    if (module === 'Parent-Teacher Meetings' || module === 'Digital Consent Forms') {
      return action === 'View' || action === 'Create';
    }
    return (
      SAFE_SHARED_VIEW_MODULES.has(module) ||
      STUDENT_AND_PARENT_OPPORTUNITY_MODULES.has(module) ||
      [
        'Parent Portal',
        'Student Passport',
        'Fee Accounts',
        'Receipt Engine',
        'Mark Sheets & Results',
        'Report Card Engine',
        'Attendance Engine',
        'Community Groups',
        'Timetable Engine',
        'Homework & Assignments',
        'Academics',
        'Digital Learning',
        'Progression & Research',
        'Graduation & Clearance',
        'Verified Credentials',
        'Alumni & Outcomes',
      ].includes(module)
    );
  }

  if (norm === 'student') {
    if (module === 'Digital Community' || module === 'Homework & Assignments' || module === 'Digital Learning') {
      return action === 'View' || action === 'Create';
    }
    if (action !== 'View') return false;
    return (
      SAFE_SHARED_VIEW_MODULES.has(module) ||
      STUDENT_AND_PARENT_OPPORTUNITY_MODULES.has(module) ||
      [
        'Student Passport',
        'Subject Management',
        'Timetable Engine',
        'Mark Sheets & Results',
        'Report Card Engine',
        'Attendance Engine',
        'Fee Accounts',
        'Receipt Engine',
        'Academics',
        'School Market',
        'Canteen Operations',
        'Progression & Research',
        'Graduation & Clearance',
        'Verified Credentials',
        'Alumni & Outcomes',
      ].includes(module)
    );
  }

  if (norm === 'teacher' || norm === 'class teacher' || norm === 'department head' || norm === 'lecturer' || norm === 'course coordinator') {
    if (module === 'Mark Sheets & Results') {
      if (action === 'Approve') return norm === 'department head';
      return ['View', 'Create', 'Edit', 'Export'].includes(action);
    }
    if (module === 'Teacher Gradebook') {
      return ['View', 'Create', 'Edit', 'Export'].includes(action);
    }
    if (module === 'Report Card Engine') {
      return ['View', 'Edit', 'Export'].includes(action);
    }
    if (module === 'Attendance Engine') {
      return ['View', 'Create', 'Edit', 'Export'].includes(action);
    }
    if (module === 'Subject Management' || module === 'A-Level Combinations' || module === 'Academic Structure') {
      if (norm === 'department head') return ['View', 'Edit', 'Export'].includes(action);
      return action === 'View';
    }
    if (module === 'Student Passport') {
      return ['View', 'Edit', 'Export'].includes(action);
    }
    if (
      [
        'Lesson Planner',
        'Homework & Assignments',
        'Assessment Engine',
        'Timetable Engine',
        'Academic Analytics',
        'Certificates & Transcripts',
        'Academics',
        'Daily Operations',
        'Curriculum Intelligence',
        'Digital Learning',
        'Question Bank & Exams',
        'AI Academic Intelligence',
        'Progression & Research',
      ].includes(module)
    ) {
      if (action === 'Approve' && norm === 'department head' && (module === 'Question Bank & Exams' || module === 'Curriculum Intelligence')) {
        return true;
      }
      return ['View', 'Create', 'Edit'].includes(action);
    }
    if (module === 'Verified Credentials' || module === 'Graduation & Clearance' || module === 'Alumni & Outcomes') {
      return action === 'View';
    }
    if (['Staff Leave Engine', 'Parent Portal', 'Parent-Teacher Meetings', 'Digital Consent Forms', 'Community Groups', 'SMS Engine'].includes(module)) {
      return ['View', 'Create', 'Edit'].includes(action);
    }
    if (module === 'User Management') {
      // Allows Welfare/Behaviour/CPD views; 'users' route still requires 'Manage Users' + restricted allowedRoles
      return action === 'View';
    }
    if (module === 'Staff HR Management') {
      return norm === 'department head' && action === 'View';
    }
    if (STUDENT_AND_PARENT_OPPORTUNITY_MODULES.has(module) || SAFE_SHARED_VIEW_MODULES.has(module)) {
      return ['View', 'Create', 'Edit'].includes(action);
    }
    return false;
  }

  if (norm === 'bursar' || norm === 'accountant') {
    if (
      [
        'Fee Structure',
        'Fee Accounts',
        'Payment Engine',
        'Mobile Money',
        'Receipt Engine',
        'Scholarships & Discounts',
        'Budget Management',
        'Income & Expenditure',
        'Cashbook & Ledger',
        'Financial Reporting',
        'Financial Security',
        'Global Finance Config',
      ].includes(module)
    ) {
      if (norm === 'accountant' && action === 'Delete') return false;
      return true;
    }
    if (module === 'Graduation & Clearance') {
      return action === 'View' || (norm === 'bursar' && action === 'Approve');
    }
    if (module === 'Student Passport' || module === 'Report Designer') {
      return ['View', 'Export', 'View Reports'].includes(action);
    }
    if (module === 'Admissions Engine' || module === 'SMS Engine' || module === 'WhatsApp Integration') {
      return ['View', 'Create'].includes(action);
    }
    if (module === 'Staff Leave Engine') {
      return action === 'View' || action === 'Create';
    }
    if (module === 'School Settings') {
      // Allows 'unified-subscription', 'inventory-management', 'asset-management' (View), while 'settings' requires 'Manage School'
      return action === 'View';
    }
    return action === 'View' && (SAFE_SHARED_VIEW_MODULES.has(module) || STUDENT_AND_PARENT_OPPORTUNITY_MODULES.has(module));
  }

  if (norm === 'registrar') {
    if (
      [
        'Student Passport',
        'Admissions Engine',
        'Attendance Engine',
        'Report Designer',
        'Verified Credentials',
        'Graduation & Clearance',
        'Alumni & Outcomes',
        'Qualification Mapping',
        'Student Mobility',
      ].includes(module)
    ) {
      return action !== 'Delete';
    }
    if (module === 'Mark Sheets & Results' || module === 'Curriculum Intelligence' || module === 'Question Bank & Exams' || module === 'Progression & Research') {
      return action === 'View';
    }
    return action === 'View' && SAFE_SHARED_VIEW_MODULES.has(module);
  }

  if (norm === 'librarian') {
    if (module === 'School Settings' || module === 'Student Passport' || module === 'Graduation & Clearance' || module === 'Digital Learning') {
      return action === 'View';
    }
    if (module === 'Staff Leave Engine') {
      return action === 'View' || action === 'Create';
    }
    return action === 'View' && SAFE_SHARED_VIEW_MODULES.has(module);
  }

  if (norm === 'school nurse') {
    if (module === 'User Management' || module === 'Emergency Alerts') {
      return action === 'View';
    }
    if (module === 'Staff Leave Engine') {
      return action === 'View' || action === 'Create';
    }
    return action === 'View' && SAFE_SHARED_VIEW_MODULES.has(module);
  }

  return false;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [activeRole, setActiveRoleState] = useState<string>('');
  const [schoolProfile, setSchoolProfile] = useState<SchoolProfile | null>(null);
  const [roles, setRoles] = useState<RoleDefinition[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isLockedDueToInactivity, setIsLockedDueToInactivity] = useState<boolean>(false);
  const [isDevUnrestrictedAccess, setIsDevUnrestrictedAccess] = useState<boolean>(false);

  const inactivityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setActiveRole = useCallback(
    (nextRole: string) => {
      setActiveRoleState(nextRole);
      if (typeof sessionStorage !== 'undefined') {
        if (isDevUnrestrictedAccess && user && nextRole && normalizeRoleKey(nextRole) !== normalizeRoleKey(user.role)) {
          sessionStorage.setItem('schoolsoul_dev_preview_role', nextRole);
        } else {
          sessionStorage.removeItem('schoolsoul_dev_preview_role');
        }
      }
    },
    [isDevUnrestrictedAccess, user]
  );

  const refreshSchoolProfile = useCallback(async () => {
    const data = await fetchSchoolProfile();
    setSchoolProfile(normalizeSchoolProfile(data.schoolProfile));
  }, []);

  const refreshUsersAndRoles = useCallback(async () => {
    const fetchedRoles = await fetchAllRoles();
    setRoles(fetchedRoles);
  }, []);

  // Initialize Session & Local DB
  useEffect(() => {
    async function init() {
      setIsLoading(true);
      await initializeLocalStoreDefaults();
      await refreshSchoolProfile();
      await refreshUsersAndRoles();

      let devAccess = false;
      const isProdVite = typeof import.meta !== 'undefined' && Boolean((import.meta as any).env?.PROD);
      if (!isProdVite) {
        try {
          const devRes = await fetch(`${API_BASE}/auth/dev-mode-status`);
          if (devRes.ok) {
            const devData = await devRes.json();
            devAccess = Boolean(devData?.devUnrestrictedAccess);
          }
        } catch {
          devAccess = false;
        }
      }
      setIsDevUnrestrictedAccess(devAccess);
      setDevUnrestrictedAccessCache(devAccess);
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('schoolsoul_dev_mode', devAccess ? 'true' : 'false');
        if (!devAccess) sessionStorage.removeItem('schoolsoul_dev_preview_role');
      }

      const savedUserStr = localStorage.getItem('schoolsoul_user') || sessionStorage.getItem('schoolsoul_user');
      if (savedUserStr) {
        try {
          const parsedUser: User = JSON.parse(savedUserStr);
          setUser(parsedUser);
          const storedPreview = devAccess && typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('schoolsoul_dev_preview_role') : null;
          setActiveRoleState(storedPreview || parsedUser.role);
        } catch {
          localStorage.removeItem('schoolsoul_user');
          sessionStorage.removeItem('schoolsoul_user');
        }
      }
      setIsLoading(false);
    }
    init();
  }, [refreshSchoolProfile, refreshUsersAndRoles]);

  // Inactivity Lock Timer
  const resetInactivityTimer = useCallback(() => {
    if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    if (user && !isLockedDueToInactivity) {
      inactivityTimerRef.current = setTimeout(() => {
        setIsLockedDueToInactivity(true);
      }, 15 * 60 * 1000);
    }
  }, [user, isLockedDueToInactivity]);

  useEffect(() => {
    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    const handleActivity = () => resetInactivityTimer();

    events.forEach((evt) => window.addEventListener(evt, handleActivity));
    resetInactivityTimer();

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, handleActivity));
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    };
  }, [resetInactivityTimer]);

  // Login handler
  const login = async (usernameOrEmail: string, password: string, rememberMe: boolean) => {
    try {
      const online = await isServerOnline();
      if (online) {
        const res = await fetch(`${API_BASE}/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ usernameOrEmail, password, rememberMe }),
        });
        const data = await res.json();
        if (!res.ok) {
          return {
            success: false,
            error: data.error || 'Login failed',
            status: data.status,
            requestedRole: data.requestedRole,
          };
        }

        const loggedUser: User = data.user;
        setUser(loggedUser);
        setActiveRole(loggedUser.role);
        setIsLockedDueToInactivity(false);

        persistSessionMetadata(loggedUser, rememberMe, data.token);
        await db.users.put(loggedUser).catch(() => {});
        await refreshSchoolProfile().catch(() => {});
        refreshUsersAndRoles().catch(() => {});
        return { success: true };
      } else {
        // Offline Local Login
        const localUsers = await db.users.toArray();
        const found = localUsers.find(
          (u) =>
            u.username.toLowerCase() === usernameOrEmail.toLowerCase() ||
            (u.email && u.email.toLowerCase() === usernameOrEmail.toLowerCase())
        );

        if (!found) {
          return { success: false, error: 'User not found in local database.' };
        }

        if (found.status === 'Suspended') {
          return { success: false, error: 'Account is suspended.' };
        }

        setUser(found);
        setActiveRole(found.role);
        setIsLockedDueToInactivity(false);
        persistSessionMetadata(found, rememberMe);

        await logAuditEvent(found.id, found.username, found.role, 'LOGIN_SUCCESS', 'Offline session initiated');
        return { success: true };
      }
    } catch (err: any) {
      return { success: false, error: err.message || 'Login attempt failed' };
    }
  };

  // Unlock session with password
  const unlockSession = async (password: string) => {
    if (!user) return { success: false, error: 'No active session' };
    try {
      if (await isServerOnline()) {
        const res = await fetch(`${API_BASE}/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ usernameOrEmail: user.username, password }),
        });
        if (!res.ok) return { success: false, error: 'Invalid password' };
      }
      setIsLockedDueToInactivity(false);
      resetInactivityTimer();
      return { success: true };
    } catch {
      setIsLockedDueToInactivity(false);
      return { success: true };
    }
  };

  // Logout handler
  const logout = async () => {
    if (user) {
      await logAuditEvent(user.id, user.username, user.role, 'LOGOUT', 'User logged out');
    }
    setUser(null);
    setActiveRoleState('');
    setIsLockedDueToInactivity(false);
    localStorage.removeItem('schoolsoul_user');
    localStorage.removeItem('schoolsoul_token');
    localStorage.removeItem('schoolsoul_user_role');
    localStorage.removeItem('schoolsoul_user_id');
    localStorage.removeItem('schoolsoul_user_name');
    sessionStorage.removeItem('schoolsoul_user');
    sessionStorage.removeItem('schoolsoul_token');
    sessionStorage.removeItem('schoolsoul_dev_preview_role');
    clearMarketSessionCaches({ removeLegacyGlobalKeys: true });
    await refreshSchoolProfile().catch(() => {});
  };

  // RBAC Permission checking (Fail-Closed & aligned with server/middleware/authMiddleware.ts)
  const hasPermission = useCallback(
    (module: ModuleName, action: PermissionAction): boolean => {
      if (!user) return false;
      const effectivePrimary = activeRole || user.role;
      const candidateRoles =
        !activeRole || normalizeRoleKey(activeRole) === normalizeRoleKey(user.role)
          ? Array.from(new Set([effectivePrimary, ...((user.secondaryRoles as string[]) || [])].filter(Boolean)))
          : [effectivePrimary];

      for (const candidateRole of candidateRoles) {
        const norm = normalizeRoleKey(candidateRole);

        // 1. Platform / Executive Admins
        if (EXECUTIVE_ADMIN_ROLES.has(norm) || (isDevUnrestrictedAccess && norm === 'former headteacher')) {
          return true;
        }

        // 2. Explicit DB / Custom Role Definition Lookup
        const currentRoleDef = roles.find(
          (r) =>
            r.name === candidateRole ||
            normalizeRoleKey(r.name) === norm
        );

        if (currentRoleDef) {
          const modulePerm = currentRoleDef.permissions.find((p) => p.module === module);
          if (modulePerm) {
            if (modulePerm.actions.includes(action)) return true;
            continue;
          }
          // Custom non-built-in roles fail-closed for unlisted modules (except basic Dashboard/Help view)
          if (!currentRoleDef.isBuiltIn) {
            if (action === 'View' && (module === 'Dashboard' || module === 'School Help Centre')) return true;
            continue;
          }
        }

        // 3. Authoritative built-in operational baseline (aligned with server/middleware/authMiddleware.ts)
        if (evaluateBuiltInRoleBaseline(norm, module, action, isDevUnrestrictedAccess)) {
          return true;
        }
      }

      return false;
    },
    [user, activeRole, roles, isDevUnrestrictedAccess]
  );

  const lockSession = useCallback(() => {
    setIsLockedDueToInactivity(true);
  }, []);

  const isSetupComplete = Boolean(
    schoolProfile &&
      (schoolProfile.isConfigured ||
        (schoolProfile as any).status === 'ACTIVE' ||
        (schoolProfile as any).name ||
        schoolProfile.schoolName)
  );

  const setUserDirectly = useCallback((newUser: User | null, newRole?: string) => {
    setUser(newUser);
    if (newRole) {
      setActiveRoleState(newRole);
    } else if (newUser) {
      setActiveRoleState(newUser.role);
    }
    setIsLockedDueToInactivity(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        activeRole,
        setActiveRole,
        schoolProfile,
        roles,
        isAuthenticated: Boolean(user),
        isSetupComplete,
        isLoading,
        loading: isLoading,
        isLockedDueToInactivity,
        isLocked: isLockedDueToInactivity,
        isDevUnrestrictedAccess,
        lockSession,
        login,
        logout,
        unlockSession,
        hasPermission,
        refreshSchoolProfile,
        refreshUsersAndRoles,
        setUserDirectly,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
