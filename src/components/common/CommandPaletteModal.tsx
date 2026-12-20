import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  Command,
  ArrowRight,
  Shield,
  User,
  Settings,
  Database,
  FileText,
  DollarSign,
  Users,
  Calendar,
  Sun,
  Moon,
  Wifi,
  BookOpen,
  Activity,
  Award,
  CheckSquare,
  Receipt,
  Layers,
  Loader2,
  Globe,
  ArrowLeftRight,
  Landmark,
} from 'lucide-react';
import { useNavigation } from '../../context/NavigationContext';
import { useTheme } from '../../context/ThemeContext';
import { useSync } from '../../context/SyncContext';
import { useAuth } from '../../context/AuthContext';
import { checkRouteAccess } from '../../security/accessControl';
import { searchUniversal, type UniversalSearchResult } from '../../services/workspaceApi';
import { getSectorTerminology, resolveInstitutionSector } from '../../services/sectorConfig';

interface CommandItem {
  id: string;
  title: string;
  description: string;
  category: 'Core' | 'Actions' | 'Records' | 'Settings';
  icon: React.ElementType;
  viewId?: string;
  shortcut?: string;
  action: () => void;
}

export const CommandPaletteModal: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [liveResults, setLiveResults] = useState<UniversalSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const { navigateTo } = useNavigation();
  const { theme, toggleTheme } = useTheme();
  const { triggerSyncNow } = useSync();
  const { user, activeRole, schoolProfile, hasPermission } = useAuth();
  const sectorInfo = useMemo(() => resolveInstitutionSector(schoolProfile), [schoolProfile]);
  const terms = useMemo(() => getSectorTerminology(schoolProfile), [schoolProfile]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    const handleOpenEvent = () => {
      setIsOpen(true);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('schoolsoul-open-search', handleOpenEvent);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('schoolsoul-open-search', handleOpenEvent);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
      setSelectedIndex(0);
    } else {
      setQuery('');
      setLiveResults([]);
    }
  }, [isOpen]);

  // Live backend role-scoped search
  useEffect(() => {
    const clean = query.trim();
    if (!isOpen || clean.length < 2) {
      setLiveResults([]);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      const res = await searchUniversal(clean, 'ALL');
      if (!cancelled) {
        setLiveResults(res.results);
        setIsSearching(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, isOpen]);

  const commandList: CommandItem[] = useMemo(() => {
    const allItems: CommandItem[] = [
      {
        id: 'cmd-dashboard',
        title: 'Home Workspace',
        description: 'Return to your school home dashboard',
        category: 'Core',
        icon: Activity,
        viewId: 'dashboard',
        action: () => navigateTo('dashboard'),
      },
      {
        id: 'cmd-admissions',
        title: terms.isHigherEd ? 'Admissions & Matriculation' : terms.isPrimary ? 'Pupil Registration' : 'Student Registration',
        description: `Register new ${terms.learnerPlural.toLowerCase()} and review applications`,
        category: 'Core',
        icon: FileText,
        viewId: 'admissions',
        action: () => navigateTo('admissions'),
      },
      {
        id: 'cmd-students',
        title: terms.learnerPlural,
        description: `View ${terms.learnerSingular.toLowerCase()} profiles, ${terms.cohortPlural.toLowerCase()}, and details`,
        category: 'Core',
        icon: Users,
        viewId: 'students',
        action: () => navigateTo('students'),
      },
      {
        id: 'cmd-subjects',
        title: terms.unitPlural,
        description: `Manage ${terms.unitPlural.toLowerCase()} and enrolment`,
        category: 'Core',
        icon: BookOpen,
        viewId: 'subject-management',
        action: () => navigateTo('subject-management'),
      },
      {
        id: 'cmd-classes',
        title: terms.structureLabel,
        description: `Manage ${terms.cohortPlural.toLowerCase()} and academic structure`,
        category: 'Core',
        icon: Layers,
        viewId: 'academic-structure',
        action: () => navigateTo('academic-structure'),
      },
      ...(sectorInfo.sector === 'SECONDARY' && sectorInfo.subType !== 'O_LEVEL'
        ? [
            {
              id: 'cmd-alevel-combos',
              title: 'A-Level Combinations',
              description: 'Manage Senior 5 & 6 principal subject combinations',
              category: 'Core' as const,
              icon: Layers,
              viewId: 'a-level-combinations',
              action: () => navigateTo('a-level-combinations'),
            },
          ]
        : []),
      {
        id: 'cmd-marks',
        title: terms.isHigherEd ? 'Examinations & GPA Grading' : 'Grading and Examinations',
        description: 'Enter exam marks and approve mark sheets',
        category: 'Core',
        icon: Award,
        viewId: 'class-lists-mark-sheets',
        action: () => navigateTo('class-lists-mark-sheets'),
      },
      {
        id: 'cmd-attendance',
        title: terms.isPrimary ? 'Pupil Daily Roll Call' : terms.isHigherEd ? 'Lecture & Lab Attendance' : 'Attendance',
        description: 'Take roll call and review attendance registers',
        category: 'Core',
        icon: CheckSquare,
        viewId: 'student-attendance',
        action: () => navigateTo('student-attendance'),
      },
      {
        id: 'cmd-reports',
        title: terms.isHigherEd ? 'Transcripts & Degree Audit' : terms.reportLabel,
        description: terms.isHigherEd ? 'Generate official GPA transcripts and audit graduation credits' : 'Prepare and print report cards',
        category: 'Core',
        icon: FileText,
        viewId: terms.isHigherEd ? 'certificates-transcripts' : 'report-cards',
        action: () => navigateTo(terms.isHigherEd ? 'certificates-transcripts' : 'report-cards'),
      },
      {
        id: 'cmd-finance',
        title: terms.isHigherEd ? 'Tuition & Bursary' : 'Fees and Finance',
        description: 'Record fee payments, check balances, and school accounts',
        category: 'Core',
        icon: DollarSign,
        viewId: 'finance-hub',
        action: () => navigateTo('finance-hub'),
      },
      {
        id: 'cmd-receipts',
        title: 'Receipts',
        description: 'Print and verify official fee receipts',
        category: 'Core',
        icon: Receipt,
        viewId: 'receipts-management',
        action: () => navigateTo('receipts-management'),
      },
      {
        id: 'cmd-rules',
        title: 'SchoolSoul Rules',
        description: 'View published rules and institutional regulations',
        category: 'Core',
        icon: BookOpen,
        viewId: 'policy-centre',
        action: () => navigateTo('policy-centre'),
      },
      {
        id: 'cmd-staff',
        title: terms.educatorPlural,
        description: 'Manage staff profiles and teaching duties',
        category: 'Core',
        icon: User,
        viewId: 'staff-hr',
        action: () => navigateTo('staff-hr'),
      },
      {
        id: 'cmd-calendar',
        title: `Academic Year and ${terms.periodPlural}`,
        description: `Manage ${terms.periodPlural.toLowerCase()} dates and calendar`,
        category: 'Settings',
        icon: Calendar,
        viewId: 'academic-calendar',
        action: () => navigateTo('academic-calendar'),
      },
      {
        id: 'cmd-toggle-theme',
        title: `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`,
        description: 'Change screen brightness appearance',
        category: 'Actions',
        icon: theme === 'dark' ? Sun : Moon,
        action: () => toggleTheme(),
      },
      {
        id: 'cmd-trigger-sync',
        title: 'Sync with School Server',
        description: 'Refresh data and sync saved offline changes',
        category: 'Actions',
        icon: Wifi,
        action: () => triggerSyncNow(),
      },
      {
        id: 'cmd-school-settings',
        title: `${terms.institutionNoun} Settings`,
        description: 'Update institution details, sector, grading, and operations',
        category: 'Settings',
        icon: Settings,
        viewId: 'settings',
        action: () => navigateTo('settings'),
      },
      {
        id: 'cmd-user-roles',
        title: 'Roles and Permissions',
        description: 'Manage staff permissions and access levels',
        category: 'Settings',
        icon: Shield,
        viewId: 'roles',
        action: () => navigateTo('roles'),
      },
      {
        id: 'cmd-backup',
        title: 'Backup and Data Management',
        description: 'Export backups and manage recovery points',
        category: 'Settings',
        icon: Database,
        viewId: 'backup',
        action: () => navigateTo('backup'),
      },
      {
        id: 'cmd-procurement',
        title: 'Procurement & Suppliers',
        description: 'Submit requisitions, approve POs, verify delivery, and settle ledger payments',
        category: 'Core',
        icon: DollarSign,
        viewId: 'procurement-suppliers',
        action: () => navigateTo('procurement-suppliers'),
      },
      {
        id: 'cmd-facilities',
        title: 'Facilities, Maintenance & Utilities',
        description: 'Manage campus rooms, work orders, TVET safety, and utility meters',
        category: 'Core',
        icon: Layers,
        viewId: 'facilities-maintenance',
        action: () => navigateTo('facilities-maintenance'),
      },
      {
        id: 'cmd-service-desk',
        title: 'Institutional Service Desk',
        description: 'Submit and route campus support requests with SLA tracking',
        category: 'Core',
        icon: Activity,
        viewId: 'service-desk',
        action: () => navigateTo('service-desk'),
      },
      {
        id: 'cmd-governance',
        title: 'Governance, Planning & Risk',
        description: 'Committees, immutable resolutions, strategic plans, and risk register',
        category: 'Settings',
        icon: Shield,
        viewId: 'governance-risk',
        action: () => navigateTo('governance-risk'),
      },
      {
        id: 'cmd-ecosystem',
        title: 'Partnerships & Multi-Campus',
        description: 'Partner universities, employer placements, sponsors, and campus boundaries',
        category: 'Settings',
        icon: Layers,
        viewId: 'partnerships-ecosystem',
        action: () => navigateTo('partnerships-ecosystem'),
      },
      {
        id: 'cmd-integrations',
        title: 'Developer API & Bulk Import',
        description: 'Scoped SHA-256 API keys, HMAC webhooks, and duplicate-safe CSV import',
        category: 'Settings',
        icon: Database,
        viewId: 'integrations-api',
        action: () => navigateTo('integrations-api'),
      },
      {
        id: 'cmd-curriculum-v16',
        title: 'Curriculum Intelligence & Coverage',
        description: 'Configurable curriculum frameworks, syllabus topics, and lesson coverage',
        category: 'Core',
        icon: BookOpen,
        viewId: 'curriculum-intelligence',
        action: () => navigateTo('curriculum-intelligence'),
      },
      {
        id: 'cmd-question-bank-v16',
        title: 'Question Bank, Exam Moderation & Integrity',
        description: 'Approved question bank, blueprint generator, moderation & originality controls',
        category: 'Core',
        icon: Shield,
        viewId: 'question-bank-moderation',
        action: () => navigateTo('question-bank-moderation'),
      },
      {
        id: 'cmd-progression-v16',
        title: 'Early Warnings, Progression & Research',
        description: 'Explainable academic alerts, sector progression checklists & research/TVET practicals',
        category: 'Core',
        icon: Activity,
        viewId: 'progression-research',
        action: () => navigateTo('progression-research'),
      },
      {
        id: 'cmd-graduation-v16',
        title: 'Graduation Clearance & Verified Credentials',
        description: 'Multi-department graduation clearance and HMAC-SHA256 credential issuance',
        category: 'Core',
        icon: Award,
        viewId: 'graduation-clearance',
        action: () => navigateTo('graduation-clearance'),
      },
      {
        id: 'cmd-credential-verify',
        title: 'Public Credential & QR Verification',
        description: 'Verify authentic certificates, testimonials, diplomas and revocation status',
        category: 'Core',
        icon: Shield,
        viewId: 'credential-verify',
        action: () => navigateTo('credential-verify'),
      },
      {
        id: 'cmd-v18-network',
        title: 'Education Network & Partnerships',
        description: 'Institution discovery, field visibility, verified partners, and moderated collaboration',
        category: 'Core',
        icon: Globe,
        viewId: 'education-network',
        action: () => navigateTo('education-network'),
      },
      {
        id: 'cmd-v18-groups',
        title: 'Institutional Group HQ & Oversight',
        description: 'Federated group dashboard, time-bound delegated roles, and reason-gated oversight',
        category: 'Settings',
        icon: Layers,
        viewId: 'group-headquarters',
        action: () => navigateTo('group-headquarters'),
      },
      {
        id: 'cmd-v18-opportunities',
        title: 'Opportunities & Mobility Exchange',
        description: 'Scholarships, sponsorships, employer internships, human review, and advisory AI',
        category: 'Core',
        icon: Award,
        viewId: 'opportunities-exchange',
        action: () => navigateTo('opportunities-exchange'),
      },
      {
        id: 'cmd-v18-mobility',
        title: 'Student Mobility & Transfers',
        description: '11-step consent-gated transfer package assembly, HMAC verification, and enrollment',
        category: 'Core',
        icon: ArrowLeftRight,
        viewId: 'student-mobility',
        action: () => navigateTo('student-mobility'),
      },
      {
        id: 'cmd-v18-authority',
        title: 'National Authority & Interoperability',
        description: 'Live statutory reporting returns and versioned schema duplicate-safe import preview',
        category: 'Settings',
        icon: Landmark,
        viewId: 'authority-interop',
        action: () => navigateTo('authority-interop'),
      },
      {
        id: 'cmd-v18-benchmarking',
        title: 'Ecosystem Peer Benchmarking',
        description: 'Anonymized peer comparisons enforcing k>=3 privacy threshold and coverage disclosure',
        category: 'Core',
        icon: Activity,
        viewId: 'ecosystem-benchmarking',
        action: () => navigateTo('ecosystem-benchmarking'),
      },
      {
        id: 'cmd-v19-country-config',
        title: 'Country & Language Packs (V19)',
        description: 'Configure national education pack, grading, academic calendar, and RTL localization',
        category: 'Settings',
        icon: Globe,
        viewId: 'global-country-config',
        action: () => navigateTo('global-country-config'),
      },
      {
        id: 'cmd-v19-qualification-mapping',
        title: 'Qualification Mapping & NQF (V19)',
        description: 'Evaluate cross-border qualification equivalence via ACQF, IUCEA-EAC & ISCED-2011',
        category: 'Core',
        icon: Award,
        viewId: 'qualification-mapping',
        action: () => navigateTo('qualification-mapping'),
      },
      {
        id: 'cmd-v19-verification',
        title: 'Institutional Identity & Verification (V19)',
        description: 'Manage global institutional verification documents and non-self-verified review status',
        category: 'Settings',
        icon: Shield,
        viewId: 'institution-verification',
        action: () => navigateTo('institution-verification'),
      },
      {
        id: 'cmd-v19-finance',
        title: 'Multi-Currency Finance & FX (V19)',
        description: 'Multi-currency fee invoicing, immutable FX rate snapshots, and gateway config',
        category: 'Core',
        icon: DollarSign,
        viewId: 'global-finance',
        action: () => navigateTo('global-finance'),
      },
    ];

    return allItems.filter((item) => {
      if (!item.viewId) return true;
      return checkRouteAccess(user, activeRole, item.viewId, hasPermission, undefined, schoolProfile).allowed;
    });
  }, [navigateTo, theme, toggleTheme, triggerSyncNow, user, activeRole, schoolProfile, hasPermission, terms, sectorInfo]);

  const combinedItems: CommandItem[] = useMemo(() => {
    const mappedRecords: CommandItem[] = liveResults.map((r) => ({
      id: `rec-${r.category}-${r.id}`,
      title: r.title,
      description: `${r.subtitle}${r.meta ? ` • ${r.meta}` : ''}`,
      category: 'Records',
      icon: Search,
      shortcut: r.category,
      action: () => navigateTo(r.targetView),
    }));

    const localFiltered = commandList.filter((item) => {
      const matchesCategory = activeCategory === 'All' || item.category === activeCategory;
      const qLower = query.toLowerCase();
      const matchesQuery =
        !qLower ||
        item.title.toLowerCase().includes(qLower) ||
        item.description.toLowerCase().includes(qLower);
      return matchesCategory && matchesQuery;
    });

    if (activeCategory === 'Records') return mappedRecords;
    if (activeCategory === 'All' && query.trim().length >= 2) {
      return [...mappedRecords, ...localFiltered];
    }
    return localFiltered;
  }, [liveResults, commandList, activeCategory, query, navigateTo]);

  const handleKeyDownList = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % (combinedItems.length || 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + combinedItems.length) % (combinedItems.length || 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const selected = combinedItems[selectedIndex];
      if (selected) {
        selected.action();
        setIsOpen(false);
      }
    }
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="flex items-center gap-2 px-3 py-2 min-h-[40px] bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-xl border border-slate-200 dark:border-slate-700 text-xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        title="Quick Menu Search (Ctrl+K)"
      >
        <Command className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
        <span className="hidden 2xl:inline">Shortcuts</span>
        <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded font-bold whitespace-nowrap">
          Ctrl K
        </kbd>
      </button>
    );
  }

  const modalContent = (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-12 sm:pt-24 px-3 sm:px-4 bg-slate-950/70 backdrop-blur-md">
      <div
        id="command-palette-modal"
        role="dialog"
        aria-modal="true"
        aria-label="School Search and Quick Navigation"
        className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col"
      >
        <div className="flex items-center px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
          {isSearching ? (
            <Loader2 className="w-5 h-5 text-blue-600 animate-spin shrink-0 mr-3" />
          ) : (
            <Search className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mr-3" />
          )}
          <input
            ref={inputRef}
            type="text"
            placeholder={`Search ${terms.learnerPlural.toLowerCase()}, ${terms.educatorPlural.toLowerCase()}, ${terms.cohortPlural.toLowerCase()}, ${terms.unitPlural.toLowerCase()}, receipts...`}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDownList}
            className="w-full bg-transparent text-sm sm:text-base text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-hidden"
          />
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="px-2.5 py-1.5 min-h-[36px] text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 bg-slate-200/70 dark:bg-slate-800 rounded-md shrink-0 cursor-pointer"
          >
            ESC
          </button>
        </div>

        <div className="flex items-center gap-1.5 px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 overflow-x-auto">
          {['All', 'Records', 'Core', 'Actions', 'Settings'].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setActiveCategory(cat);
                setSelectedIndex(0);
              }}
              className={`px-3 py-1.5 min-h-[34px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeCategory === cat
                  ? 'bg-blue-600 text-white font-bold'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="max-h-[60vh] sm:max-h-96 overflow-y-auto p-2 space-y-1">
          {combinedItems.length === 0 ? (
            <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-xs">
              No matching records or pages found for &quot;<span className="font-bold">{query}</span>&quot;.
            </div>
          ) : (
            combinedItems.map((item, index) => {
              const Icon = item.icon;
              const isSelected = index === selectedIndex;
              return (
                <div
                  key={item.id}
                  onClick={() => {
                    item.action();
                    setIsOpen(false);
                  }}
                  onMouseEnter={() => setSelectedIndex(index)}
                  className={`w-full flex items-center justify-between p-3 min-h-[44px] rounded-xl cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-blue-50 dark:bg-blue-950/70 border border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-100'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`p-2 rounded-xl shrink-0 ${
                        isSelected
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="truncate">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.description}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 ml-3">
                    {item.shortcut && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                        {item.shortcut}
                      </span>
                    )}
                    <ArrowRight className={`w-3.5 h-3.5 ${isSelected ? 'text-blue-600 dark:text-blue-400' : 'opacity-0'}`} />
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 dark:bg-slate-950/80 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span>↑↓ Move</span>
            <span>↵ Open</span>
            <span>ESC Close</span>
          </div>
          <span className="font-semibold text-blue-600 dark:text-blue-400">
            SchoolSoul Universal Search
          </span>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
