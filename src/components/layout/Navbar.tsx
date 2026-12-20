import React, { useState, useEffect, useRef } from 'react';
import {
  Bell,
  Sun,
  Moon,
  Search,
  Wifi,
  WifiOff,
  User as UserIcon,
  LogOut,
  ChevronDown,
  Shield,
  Layers,
  CheckCircle,
  Menu,
  BookOpen,
  QrCode,
  HelpCircle,
  Compass,
  X,
  ArrowRight,
  Loader2,
  Building2,
  Globe,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSync } from '../../context/SyncContext';
import { useTheme } from '../../context/ThemeContext';
import { useLocalization } from '../../context/LocalizationContext';
import { saveV19LanguagePreference } from '../../services/v19FrameworkApi';
import { SIMPLE_VIEW_LABELS } from '../../context/NavigationContext';
import { normalizeRole } from '../../security/accessControl';
import { searchUniversal, type UniversalSearchResult } from '../../services/workspaceApi';
import { Badge } from '../common/Badge';
import { CommandPaletteModal } from '../common/CommandPaletteModal';
import { SchoolSoulMarkSVG } from '../common/SchoolSoulLogo';
import { UniversalQRScannerModal } from '../common/UniversalQRScannerModal';
import { SchoolQRCodeModal } from '../common/SchoolQRCodeModal';
import { OnboardingGuideModal } from '../common/OnboardingGuideModal';
import { HelpDrawerModal } from '../common/HelpDrawerModal';
import { SyncCenterModal } from '../common/SyncCenterModal';
import { PWAInstallButton } from '../common/PWAInstallBanner';

interface NavbarProps {
  onToggleSidebarMobile: () => void;
  activeView: string;
  onNavigate?: (view: string) => void;
}

const ADMIN_PREVIEW_ROLES = new Set([
  'Administrator',
  'Super Administrator',
  'ICT Administrator',
  'School Owner',
]);

const CANONICAL_INSPECTION_ROLES: string[] = [
  'School Owner',
  'Administrator',
  'Headteacher',
  'Deputy Headteacher',
  'Academic Administrator',
  'Department Head',
  'Bursar',
  'Accountant',
  'Registrar',
  'Class Teacher',
  'Teacher',
  'Student',
  'Parent',
  'Other Staff',
  'Vice Chancellor',
  'Academic Registrar',
  'Dean',
  'Lecturer',
];

export const Navbar: React.FC<NavbarProps> = ({ onToggleSidebarMobile, activeView, onNavigate }) => {
  const { user, activeRole, setActiveRole, schoolProfile, roles, logout, isDevUnrestrictedAccess } = useAuth();
  const { isOnline, syncStatus, isSyncing, pendingQueueCount } = useSync();
  const { theme, toggleTheme } = useTheme();
  const { language, setLanguage, availableLanguages, t } = useLocalization();

  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [showRoleSwitcher, setShowRoleSwitcher] = useState(false);
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isSchoolQROpen, setIsSchoolQROpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [isHelpDrawerOpen, setIsHelpDrawerOpen] = useState(false);
  const [isSyncCenterOpen, setIsSyncCenterOpen] = useState(false);
  const [logoLoadError, setLogoLoadError] = useState(false);

  // Header Universal Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UniversalSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const rightControlsRef = useRef<HTMLDivElement>(null);

  const canSwitchPreviewRole =
    ADMIN_PREVIEW_ROLES.has(normalizeRole(user?.role || '')) || isDevUnrestrictedAccess;

  const inspectionRoleOptions = React.useMemo(() => {
    const names = new Set<string>(CANONICAL_INSPECTION_ROLES);
    for (const r of roles) {
      if (r?.name) names.add(r.name);
    }
    if (user?.role) names.add(user.role);
    return Array.from(names);
  }, [roles, user?.role]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowSearchDropdown(false);
      }
      if (rightControlsRef.current && !rightControlsRef.current.contains(e.target as Node)) {
        setShowNotifDropdown(false);
        setShowRoleSwitcher(false);
        setShowUserDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const clean = searchQuery.trim();
    if (clean.length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      const data = await searchUniversal(clean, 'ALL');
      if (!cancelled) {
        setSearchResults(data.results);
        setIsSearching(false);
        setShowSearchDropdown(true);
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  const handleDismissOnboarding = () => {
    if (user && activeRole) {
      localStorage.setItem(`schoolsoul_onboarded_${user.id}_${activeRole}`, 'true');
    }
    setIsOnboardingOpen(false);
  };

  const schoolName = schoolProfile?.schoolName || (schoolProfile as any)?.name || 'SchoolSoul OS';
  const schoolLogo = schoolProfile?.schoolLogo || (schoolProfile as any)?.optionalLogo || '';
  const activeViewLabel = SIMPLE_VIEW_LABELS[activeView] || activeView.replace(/-/g, ' ');

  return (
    <header
      id="app-top-navbar"
      className="sticky top-0 z-30 bg-white/95 dark:bg-[#081022]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800/90 transition-colors duration-200"
    >
      <div className="flex items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2">
        {/* Left: Mobile menu button, Logo & Page Title */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
          <button
            id="mobile-sidebar-toggle-btn"
            onClick={onToggleSidebarMobile}
            aria-label="Open navigation menu"
            className="lg:hidden p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>

          {schoolLogo && !logoLoadError ? (
            <img
              src={schoolLogo}
              alt={schoolName}
              onError={() => setLogoLoadError(true)}
              className="hidden sm:block w-8 h-8 rounded-xl object-contain bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700 shrink-0"
            />
          ) : (
            <div className="hidden sm:flex w-8 h-8 rounded-xl bg-slate-900 border border-slate-800 p-0.5 items-center justify-center shrink-0">
              <SchoolSoulMarkSVG size={22} idPrefix="ss-nav-top" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="hidden sm:flex items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 truncate max-w-[180px] lg:max-w-[220px]">
                {schoolName}
              </span>
              {schoolProfile?.academicTerm && (
                <span className="hidden 2xl:inline-block text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  · {schoolProfile.academicTerm} {schoolProfile.academicYear}
                </span>
              )}
            </div>
            <h1 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate leading-tight">
              {activeViewLabel}
            </h1>
          </div>
        </div>

        {/* Center: Universal School Search Bar + Ctrl+K Trigger */}
        <div className="hidden 2xl:flex items-center gap-2 flex-1 min-w-0 max-w-md mx-2" ref={searchBoxRef}>
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              id="universal-header-search-input"
              type="text"
              size={1}
              value={searchQuery}
              onFocus={() => {
                if (searchQuery.trim().length >= 2) setShowSearchDropdown(true);
              }}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchResults.length > 0) {
                  e.preventDefault();
                  onNavigate?.(searchResults[0].targetView);
                  setShowSearchDropdown(false);
                }
              }}
              placeholder={t('header.searchPlaceholder', 'Search students, staff, classes, subjects, receipts...')}
              aria-label="Universal school search"
              className="w-full min-w-0 pl-9 pr-8 py-2 min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {isSearching && (
              <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin absolute right-3 top-3" />
            )}
            {!isSearching && searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchResults([]);
                  setShowSearchDropdown(false);
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            {showSearchDropdown && searchQuery.trim().length >= 2 && (
              <div className="absolute left-0 right-0 mt-2 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden z-50">
                <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-semibold text-slate-500">
                  <span>Search Results ({searchResults.length})</span>
                  <span>Filtered for {activeRole}</span>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {searchResults.length === 0 ? (
                    <div className="p-5 text-center text-xs text-slate-500">
                      {isSearching ? 'Searching school records...' : 'No matching records available for your account.'}
                    </div>
                  ) : (
                    searchResults.slice(0, 12).map((res) => (
                      <button
                        key={`${res.category}-${res.id}`}
                        type="button"
                        onClick={() => {
                          onNavigate?.(res.targetView);
                          setShowSearchDropdown(false);
                        }}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 shrink-0">
                              {res.category}
                            </span>
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {res.title}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {res.subtitle}
                            {res.meta ? ` • ${res.meta}` : ''}
                          </p>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <CommandPaletteModal />
        </div>

        {/* Right: Sync status, QR Scan, Help, Theme, Notifications & Profile */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0" ref={rightControlsRef}>
          <button
            id="navbar-sync-trigger-btn"
            onClick={() => setIsSyncCenterOpen(true)}
            title={
              isSyncing
                ? 'Syncing local records with server'
                : !isOnline
                ? 'Working offline — changes saved locally'
                : syncStatus === 'SYNC_ERROR'
                ? 'Sync failed — click to review queue'
                : 'Connected to school server'
            }
            className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer min-h-[40px] ${
              !isOnline
                ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                : syncStatus === 'SYNC_ERROR'
                ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
            }`}
          >
            {isOnline ? (
              <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            )}
            <span>
              {isSyncing
                ? t('header.syncing', 'Syncing')
                : !isOnline
                ? t('header.offline', 'Offline')
                : syncStatus === 'SYNC_ERROR'
                ? 'Sync Error'
                : syncStatus === 'SYNCED'
                ? t('header.synced', 'Synced')
                : t('header.online', 'Online')}
            </span>
            {pendingQueueCount > 0 && (
              <span className="px-1.5 py-0.2 rounded bg-amber-600 text-white font-bold text-[10px] tabular-nums">
                {pendingQueueCount}
              </span>
            )}
          </button>

          <div className="hidden 2xl:flex shrink-0">
            <PWAInstallButton className="min-h-[40px]" />
          </div>

          <button
            id="navbar-school-qr-btn"
            type="button"
            onClick={() => setIsSchoolQROpen(true)}
            title="Show School QR Code"
            className="hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition cursor-pointer min-h-[40px]"
          >
            <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="hidden 2xl:inline">School QR</span>
          </button>

          <button
            id="mobile-universal-search-btn"
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('schoolsoul-open-search'))}
            aria-label="Search school records and pages"
            title="Search"
            className="2xl:hidden p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer min-h-[44px] min-w-[44px] md:min-h-[40px] md:min-w-[40px] flex items-center justify-center shrink-0"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            id="navbar-open-qr-scanner-btn"
            onClick={() => setIsScannerOpen(true)}
            title="Scan QR Code"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 bg-blue-50 hover:bg-blue-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-slate-700 transition cursor-pointer min-h-[44px] md:min-h-[40px]"
          >
            <QrCode className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="hidden 2xl:inline">Scan QR</span>
          </button>

          <button
            id="navbar-help-drawer-btn"
            onClick={() => setIsHelpDrawerOpen(true)}
            title="Help and Guides"
            aria-label="Open Help and Guides"
            className="hidden sm:flex p-2 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer min-h-[44px] min-w-[44px] md:min-h-[40px] md:min-w-[40px] items-center justify-center shrink-0"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          <div className="hidden md:flex items-center shrink-0">
            <label htmlFor="navbar-language-select" className="sr-only">
              Interface Language
            </label>
            <div className="relative flex items-center">
              <Globe className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 pointer-events-none absolute left-2" />
              <select
                id="navbar-language-select"
                aria-label="Interface language"
                value={language}
                onChange={(e) => {
                  const nextLang = e.target.value;
                  setLanguage(nextLang);
                  if (user) {
                    saveV19LanguagePreference(nextLang).catch(() => {});
                  }
                }}
                className="min-h-[40px] pl-7 pr-2 py-1 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {availableLanguages.map((langPack) => (
                  <option key={langPack.code} value={langPack.code}>
                    {langPack.code.toUpperCase()} · {langPack.nativeName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            id="theme-toggle-btn"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="p-2 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer min-h-[44px] min-w-[44px] md:min-h-[40px] md:min-w-[40px] flex items-center justify-center"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-slate-700" />
            )}
          </button>

          {/* Notifications */}
          <div className="relative">
            <button
              id="notif-dropdown-btn"
              onClick={() => setShowNotifDropdown(!showNotifDropdown)}
              aria-label="View notifications"
              className="p-2 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl relative transition-colors cursor-pointer min-h-[44px] min-w-[44px] md:min-h-[40px] md:min-w-[40px] flex items-center justify-center"
            >
              <Bell className="w-4 h-4" />
            </button>

            {showNotifDropdown && (
              <div className="absolute right-0 mt-2 w-72 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 p-4 z-40">
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">Notifications</span>
                  <Badge variant="primary" size="sm">Ready</Badge>
                </div>
                <div className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNotifDropdown(false);
                      onNavigate?.('announcements');
                    }}
                    className="w-full text-left p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 hover:border-blue-400 transition cursor-pointer"
                  >
                    <p className="font-semibold text-slate-900 dark:text-slate-100">School Announcements</p>
                    <p className="mt-0.5 text-slate-500 dark:text-slate-400 text-[11px]">
                      View recent circulars and school notices.
                    </p>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Role Preview Switcher — Enabled for Executive Admin or verified Controlled Dev Inspection Mode */}
          {canSwitchPreviewRole && (
            <div className="relative hidden lg:block shrink-0">
              <button
                id="role-switcher-dropdown-btn"
                onClick={() => setShowRoleSwitcher(!showRoleSwitcher)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 min-h-[40px] max-w-[155px] 2xl:max-w-[220px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="truncate">
                  {isDevUnrestrictedAccess ? 'Role:' : 'View:'} <strong>{activeRole}</strong>
                </span>
                <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
              </button>

              {showRoleSwitcher && (
                <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 py-2 z-40">
                  <div className="px-3 py-1.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                      Preview Workspace Role
                    </span>
                    {isDevUnrestrictedAccess && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/25 text-[9px] font-bold uppercase">
                        Dev Mode
                      </span>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto py-1">
                    {inspectionRoleOptions.map((roleName) => (
                      <button
                        key={roleName}
                        onClick={() => {
                          setActiveRole(roleName);
                          setShowRoleSwitcher(false);
                        }}
                        className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
                          activeRole === roleName
                            ? 'font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <span className="truncate">{roleName}</span>
                        {activeRole === roleName && <CheckCircle className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* User Profile Menu */}
          <div className="relative">
            <button
              id="user-profile-dropdown-btn"
              onClick={() => setShowUserDropdown(!showUserDropdown)}
              className="flex items-center gap-2 p-1 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer min-h-[42px]"
            >
              <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-sm shrink-0">
                {user?.fullName ? user.fullName.charAt(0) : 'U'}
              </div>
              <div className="hidden 2xl:block text-left pr-1">
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate max-w-[120px]">
                  {user?.fullName || 'User'}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate max-w-[120px]">{activeRole}</p>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {showUserDropdown && (
              <div className="absolute right-0 mt-2 w-68 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 p-2 z-40">
                <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl mb-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{user?.fullName}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">@{user?.username}</p>
                  <div className="mt-1 flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-600 dark:text-blue-400 truncate">
                      <Shield className="w-3 h-3 shrink-0" />
                      {activeRole}
                    </span>
                    {isDevUnrestrictedAccess && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[9px] font-bold uppercase shrink-0">
                        Dev Inspection
                      </span>
                    )}
                  </div>
                </div>

                {canSwitchPreviewRole && (
                  <div className="lg:hidden px-2 pb-2 mb-1 border-b border-slate-100 dark:border-slate-800">
                    <label htmlFor="mobile-role-preview-select" className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                      Preview Role
                    </label>
                    <select
                      id="mobile-role-preview-select"
                      value={activeRole}
                      onChange={(e) => {
                        setActiveRole(e.target.value);
                        setShowUserDropdown(false);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-xs min-h-[38px]"
                    >
                      {inspectionRoleOptions.map((roleName) => (
                        <option key={roleName} value={roleName}>
                          {roleName}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="md:hidden px-2 pb-2 mb-1 border-b border-slate-100 dark:border-slate-800">
                  <label htmlFor="mobile-navbar-language-select" className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    {t('header.language', 'Language')}
                  </label>
                  <select
                    id="mobile-navbar-language-select"
                    aria-label="Mobile interface language"
                    value={language}
                    onChange={(e) => {
                      const nextLang = e.target.value;
                      setLanguage(nextLang);
                      if (user) {
                        saveV19LanguagePreference(nextLang).catch(() => {});
                      }
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg text-xs min-h-[40px] bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700"
                  >
                    {availableLanguages.map((langPack) => (
                      <option key={langPack.code} value={langPack.code}>
                        {langPack.code.toUpperCase()} · {langPack.nativeName} ({langPack.direction.toUpperCase()})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-0.5 text-xs text-slate-700 dark:text-slate-300">
                  <button
                    type="button"
                    onClick={() => {
                      setShowUserDropdown(false);
                      setIsOnboardingOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left cursor-pointer font-medium"
                  >
                    <Compass className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>Quick Start Guide</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowUserDropdown(false);
                      onNavigate?.('profile');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left cursor-pointer"
                  >
                    <UserIcon className="w-4 h-4 text-slate-500" />
                    <span>{t('header.profile', 'My Profile')}</span>
                  </button>

                  <button
                    id="navbar-user-guide-btn"
                    type="button"
                    onClick={() => {
                      setShowUserDropdown(false);
                      onNavigate?.('user-guide');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors text-left font-medium cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4 text-slate-500" />
                    <span>User Guide</span>
                  </button>

                  <button
                    id="navbar-logout-btn"
                    onClick={() => {
                      setShowUserDropdown(false);
                      logout();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors text-left cursor-pointer font-semibold"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{t('header.signOut', 'Sign Out')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modals */}
      <UniversalQRScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onSelectStudent={() => onNavigate?.('student-detail')}
      />

      <SchoolQRCodeModal
        isOpen={isSchoolQROpen}
        onClose={() => setIsSchoolQROpen(false)}
        onOpenScanner={() => setIsScannerOpen(true)}
      />

      <OnboardingGuideModal
        isOpen={isOnboardingOpen}
        onClose={handleDismissOnboarding}
        role={activeRole}
        userName={user?.fullName}
        onNavigate={(view) => onNavigate?.(view)}
      />

      <HelpDrawerModal
        isOpen={isHelpDrawerOpen}
        onClose={() => setIsHelpDrawerOpen(false)}
        onReplayOnboarding={() => setIsOnboardingOpen(true)}
        onNavigate={(view) => onNavigate?.(view)}
      />

      <SyncCenterModal
        isOpen={isSyncCenterOpen}
        onClose={() => setIsSyncCenterOpen(false)}
      />
    </header>
  );
};
