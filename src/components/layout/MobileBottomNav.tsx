import React, { useState } from 'react';
import {
  LayoutDashboard,
  CheckSquare,
  Wallet,
  Menu,
  QrCode,
  FileCheck,
  Receipt,
  BookOpen,
  UserPlus,
  FileSpreadsheet,
  Users,
  CalendarClock,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { checkRouteAccess, normalizeRole } from '../../security/accessControl';
import { resolveInstitutionSector } from '../../services/sectorConfig';
import type { EducationSector, ModuleName, PermissionAction, SchoolProfile, User } from '../../types';
import { UniversalQRScannerModal } from '../common/UniversalQRScannerModal';

interface MobileBottomNavProps {
  activeView: string;
  onNavigate: (view: string) => void;
  onOpenMenu: () => void;
}

export interface BottomNavConfig {
  secondRoute: string;
  secondLabel: string;
  fourthRoute: string;
  fourthLabel: string;
}

export function getMobileBottomNavConfig(
  activeRole: string,
  user: User | null,
  hasPermissionFn?: (module: ModuleName, action: PermissionAction) => boolean,
  sector: EducationSector = 'SECONDARY',
  schoolProfile?: Partial<SchoolProfile> | null
): BottomNavConfig {
  const normRole = normalizeRole(activeRole || user?.role || '');
  const isPrimary = sector === 'PRIMARY';
  const isHigherEd = sector === 'HIGHER_EDUCATION';

  const attLabel = isPrimary ? 'Roll Call' : isHigherEd ? 'Lectures' : 'Attendance';
  const feeLabel = isPrimary ? 'Pupil Fees' : isHigherEd ? 'Tuition' : 'Fees';
  const markLabel = isHigherEd ? 'Grading' : 'Marks';

  let candidateSecond: { route: string; label: string } = {
    route: 'student-attendance',
    label: attLabel,
  };
  let candidateFourth: { route: string; label: string } = {
    route: 'finance-hub',
    label: feeLabel,
  };

  if (normRole === 'Parent' || normRole === 'Student') {
    candidateSecond = { route: 'student-attendance', label: attLabel };
    candidateFourth = { route: 'student-fee-accounts', label: feeLabel };
  } else if (normRole === 'Bursar' || normRole === 'Accountant') {
    candidateSecond = { route: 'staff-attendance-leave', label: 'Staff Att' };
    candidateFourth = { route: 'finance-hub', label: feeLabel };
  } else if (normRole === 'Registrar' || normRole === 'Academic Registrar') {
    candidateSecond = { route: 'student-attendance', label: attLabel };
    candidateFourth = { route: 'admissions', label: isHigherEd ? 'Matriculate' : 'Register' };
  } else if (
    normRole === 'Teacher' ||
    normRole === 'Class Teacher' ||
    normRole === 'Lecturer' ||
    normRole === 'Dean' ||
    normRole === 'Deputy Headteacher' ||
    normRole === 'Academic Administrator' ||
    normRole === 'Department Head'
  ) {
    candidateSecond = { route: 'student-attendance', label: attLabel };
    candidateFourth = { route: 'class-lists-mark-sheets', label: markLabel };
  } else if (normRole === 'Other Staff') {
    candidateSecond = { route: 'staff-attendance-leave', label: 'Attendance' };
    candidateFourth = { route: 'policy-centre', label: 'Rules' };
  } else if (normRole === 'School Nurse') {
    candidateSecond = { route: 'staff-attendance-leave', label: 'Attendance' };
    candidateFourth = { route: 'school-health-centre', label: 'Clinic' };
  } else if (normRole === 'Librarian') {
    candidateSecond = { route: 'staff-attendance-leave', label: 'Attendance' };
    candidateFourth = { route: 'inventory-management', label: 'Library' };
  }

  // Strictly enforce RBAC matrix so no role ever sees a dead-end 403 bottom tab
  if (user) {
    const secondCheck = checkRouteAccess(user, activeRole, candidateSecond.route, hasPermissionFn, undefined, schoolProfile);
    if (!secondCheck.allowed) {
      const staffAttCheck = checkRouteAccess(user, activeRole, 'staff-attendance-leave', hasPermissionFn, undefined, schoolProfile);
      if (staffAttCheck.allowed) {
        candidateSecond = { route: 'staff-attendance-leave', label: 'Attendance' };
      } else {
        candidateSecond = { route: 'policy-centre', label: 'Rules' };
      }
    }
    const fourthCheck = checkRouteAccess(user, activeRole, candidateFourth.route, hasPermissionFn, undefined, schoolProfile);
    if (!fourthCheck.allowed) {
      candidateFourth = { route: 'policy-centre', label: 'Rules' };
    }
  }

  return {
    secondRoute: candidateSecond.route,
    secondLabel: candidateSecond.label,
    fourthRoute: candidateFourth.route,
    fourthLabel: candidateFourth.label,
  };
}

function getIconForRoute(route: string) {
  switch (route) {
    case 'receipts-management':
      return Receipt;
    case 'subject-management':
      return BookOpen;
    case 'admissions':
      return UserPlus;
    case 'class-lists-mark-sheets':
      return FileSpreadsheet;
    case 'parent-portal':
      return Users;
    case 'staff-attendance-leave':
      return CalendarClock;
    case 'finance-hub':
    case 'student-fee-accounts':
      return Wallet;
    case 'policy-centre':
      return FileCheck;
    default:
      return CheckSquare;
  }
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeView,
  onNavigate,
  onOpenMenu,
}) => {
  const { user, activeRole, schoolProfile, hasPermission } = useAuth();
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const { sector } = resolveInstitutionSector(schoolProfile);

  const { secondRoute, secondLabel, fourthRoute, fourthLabel } = getMobileBottomNavConfig(
    activeRole,
    user,
    hasPermission,
    sector,
    schoolProfile
  );

  const SecondIcon = getIconForRoute(secondRoute);
  const FourthIcon = getIconForRoute(fourthRoute);

  return (
    <>
      <nav
        id="mobile-bottom-navigation"
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#081022]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800/90 px-2 py-1 shadow-lg"
      >
        <div className="flex items-center justify-around max-w-lg mx-auto">
          <button
            onClick={() => onNavigate('dashboard')}
            className={`flex-1 flex flex-col items-center justify-center py-1.5 px-1 min-h-[48px] rounded-xl text-center transition-colors cursor-pointer ${
              activeView === 'dashboard'
                ? 'text-blue-600 dark:text-blue-400 font-bold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 tracking-tight truncate max-w-[64px]">Home</span>
          </button>

          <button
            onClick={() => onNavigate(secondRoute)}
            className={`flex-1 flex flex-col items-center justify-center py-1.5 px-1 min-h-[48px] rounded-xl text-center transition-colors cursor-pointer ${
              activeView === secondRoute
                ? 'text-blue-600 dark:text-blue-400 font-bold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <SecondIcon className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 tracking-tight truncate max-w-[64px]">
              {secondLabel}
            </span>
          </button>

          <button
            id="mobile-center-qr-scan-btn"
            onClick={() => setIsScannerOpen(true)}
            aria-label="Scan QR Code"
            className="flex-1 flex flex-col items-center justify-center relative -mt-4 cursor-pointer min-h-[48px]"
          >
            <div className="w-12 h-12 rounded-full bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center shadow-lg shadow-blue-600/35 border-4 border-white dark:border-[#040817] transition-colors">
              <QrCode className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 mt-0.5 tracking-tight">
              Scan QR
            </span>
          </button>

          <button
            onClick={() => onNavigate(fourthRoute)}
            className={`flex-1 flex flex-col items-center justify-center py-1.5 px-1 min-h-[48px] rounded-xl text-center transition-colors cursor-pointer ${
              activeView === fourthRoute
                ? 'text-blue-600 dark:text-blue-400 font-bold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <FourthIcon className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 tracking-tight truncate max-w-[64px]">{fourthLabel}</span>
          </button>

          <button
            onClick={onOpenMenu}
            aria-label="Open All Menus"
            className="flex-1 flex flex-col items-center justify-center py-1.5 px-1 min-h-[48px] rounded-xl text-center text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition-colors cursor-pointer"
          >
            <Menu className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 tracking-tight">Menu</span>
          </button>
        </div>
      </nav>

      {isScannerOpen && (
        <UniversalQRScannerModal
          isOpen={isScannerOpen}
          onClose={() => setIsScannerOpen(false)}
          onSelectStudent={() => onNavigate('students')}
        />
      )}
    </>
  );
};
