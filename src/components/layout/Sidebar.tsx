import React, { useState, useMemo, useEffect } from 'react';
import {
  LayoutDashboard,
  Users,
  ShieldCheck,
  FileText,
  Settings,
  DatabaseBackup,
  Activity,
  User,
  GraduationCap,
  CheckSquare,
  UserCheck,
  FileSpreadsheet,
  Calendar,
  Building2,
  Wallet,
  Layers,
  CreditCard,
  Award,
  BookOpen,
  Bell,
  MessageSquare,
  HelpCircle,
  FileCheck,
  AlertTriangle,
  LifeBuoy,
  ShoppingBag,
  Smartphone,
  Video,
  Briefcase,
  QrCode,
  Search,
  ChevronDown,
  ChevronRight,
  X,
  Receipt,
  HeartPulse,
  Package,
  Radio,
  Key,
  Globe,
  Sparkles,
  Cpu,
  BarChart3,
  Lock,
  Clock,
  Newspaper,
  Handshake,
  ShieldAlert,
  TrendingUp,
  Compass,
  MapPin,
  ArrowLeftRight,
  Landmark,
  Languages,
  Scale,
  BadgeCheck,
  Banknote,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLocalization } from '../../context/LocalizationContext';
import type { ModuleName } from '../../types';
import { checkRouteAccess, normalizeRole } from '../../security/accessControl';
import { resolveInstitutionSector, getSectorTerminology } from '../../services/sectorConfig';
import { apiClient, isServerOnline } from '../../services/api';
import { db } from '../../db/indexedDB';
import { SchoolSoulMarkSVG } from '../common/SchoolSoulLogo';
import { UniversalQRScannerModal } from '../common/UniversalQRScannerModal';
import { SchoolQRCodeModal } from '../common/SchoolQRCodeModal';

interface SidebarProps {
  activeView: string;
  onNavigate: (view: string) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

export interface NavItemConfig {
  id: string;
  label: string;
  module: ModuleName;
  icon: React.ElementType;
  level: number;
  levelName: string;
  routeOverrideForParent?: string;
  statusTag?: 'Available' | 'Not Configured';
}

export const NAVIGATION_LEVELS = [
  { level: 1, name: 'LEVEL 1: SCHOOL OVERVIEW', short: 'Overview' },
  { level: 2, name: 'LEVEL 2: ADMISSIONS & PEOPLE', short: 'Admissions' },
  { level: 3, name: 'LEVEL 3: ACADEMIC STRUCTURE', short: 'Academic Setup' },
  { level: 4, name: 'LEVEL 4: TEACHING & LEARNING', short: 'Teaching' },
  { level: 5, name: 'LEVEL 5: STUDENT DEVELOPMENT', short: 'Student Dev' },
  { level: 6, name: 'LEVEL 6: SCHOOL OPERATIONS', short: 'Operations' },
  { level: 7, name: 'LEVEL 7: COMMUNICATION', short: 'Comms' },
  { level: 8, name: 'LEVEL 8: FINANCE & COMMERCE', short: 'Finance' },
  { level: 9, name: 'LEVEL 9: REPORTING & INTELLIGENCE', short: 'Reports' },
  { level: 10, name: 'LEVEL 10: SYSTEM ADMINISTRATION', short: 'System' },
];

export const NAV_ITEMS: NavItemConfig[] = [
  // ==========================================
  // LEVEL 1: SCHOOL OVERVIEW
  // ==========================================
  { id: 'dashboard', label: 'Central Dashboard', module: 'Dashboard', icon: LayoutDashboard, level: 1, levelName: 'LEVEL 1: SCHOOL OVERVIEW' },
  { id: 'executive-cockpit', label: 'Executive Growth Cockpit', module: 'Dashboard', icon: TrendingUp, level: 1, levelName: 'LEVEL 1: SCHOOL OVERVIEW' },
  { id: 'v8-intelligence-hub', label: 'School Intelligence Hub', module: 'Dashboard', icon: Sparkles, level: 1, levelName: 'LEVEL 1: SCHOOL OVERVIEW' },
  { id: 'global-framework', label: 'Global Education Framework', module: 'School Settings', icon: Globe, level: 1, levelName: 'LEVEL 1: SCHOOL OVERVIEW' },
  { id: 'real-world-activation', label: 'Real-World Activation', module: 'School Settings', icon: Compass, level: 1, levelName: 'LEVEL 1: SCHOOL OVERVIEW' },
  { id: 'emergency-alerts', label: 'Emergency Alerts', module: 'Emergency Alerts', icon: ShieldAlert, level: 1, levelName: 'LEVEL 1: SCHOOL OVERVIEW' },

  // ==========================================
  // LEVEL 2: ADMISSIONS & PEOPLE
  // ==========================================
  { id: 'admissions', label: 'Student Registration', module: 'Admissions Engine', icon: FileText, level: 2, levelName: 'LEVEL 2: ADMISSIONS & PEOPLE' },
  { id: 'students', label: 'Students', module: 'Student Passport', icon: GraduationCap, level: 2, levelName: 'LEVEL 2: ADMISSIONS & PEOPLE' },
  { id: 'staff-hr', label: 'Staff and Teachers', module: 'Staff HR Management', icon: Briefcase, level: 2, levelName: 'LEVEL 2: ADMISSIONS & PEOPLE' },
  { id: 'teacher-intelligence', label: 'Teacher Workload & Insights', module: 'Dashboard', icon: Users, level: 2, levelName: 'LEVEL 2: ADMISSIONS & PEOPLE' },
  { id: 'parent-portal', label: 'Parent and Guardian Portal', module: 'Parent Portal', icon: Users, level: 2, levelName: 'LEVEL 2: ADMISSIONS & PEOPLE' },
  { id: 'student-portal', label: 'Student Self-Service Portal', module: 'Student Passport', icon: GraduationCap, level: 2, levelName: 'LEVEL 2: ADMISSIONS & PEOPLE' },
  { id: 'ptm-meetings', label: 'Parent-Teacher Meetings', module: 'Parent-Teacher Meetings', icon: Calendar, level: 2, levelName: 'LEVEL 2: ADMISSIONS & PEOPLE' },

  // ==========================================
  // LEVEL 3: ACADEMIC STRUCTURE
  // ==========================================
  { id: 'academic-calendar', label: 'Academic Calendar', module: 'Academic Calendar', icon: Calendar, level: 3, levelName: 'LEVEL 3: ACADEMIC STRUCTURE' },
  { id: 'timetable-engine', label: 'Timetable Generator', module: 'Timetable Engine', icon: Clock, level: 3, levelName: 'LEVEL 3: ACADEMIC STRUCTURE' },
  { id: 'academic-structure', label: 'Classes and Streams', module: 'Academic Structure', icon: Layers, level: 3, levelName: 'LEVEL 3: ACADEMIC STRUCTURE' },
  { id: 'subject-management', label: 'Subjects', module: 'Subject Management', icon: BookOpen, level: 3, levelName: 'LEVEL 3: ACADEMIC STRUCTURE' },
  { id: 'a-level-combinations', label: 'A-Level Combinations', module: 'A-Level Combinations', icon: Layers, level: 3, levelName: 'LEVEL 3: ACADEMIC STRUCTURE' },
  { id: 'settings-sector', label: 'Sector & Rules Config', module: 'School Settings', icon: Settings, level: 3, levelName: 'LEVEL 3: ACADEMIC STRUCTURE' },
  { id: 'curriculum-intelligence', label: 'Curriculum Intelligence', module: 'Curriculum Intelligence', icon: Layers, level: 3, levelName: 'LEVEL 3: ACADEMIC STRUCTURE' },
  { id: 'qualification-mapping', label: 'Qualification Mapping & NQF', module: 'Qualification Mapping', icon: Scale, level: 3, levelName: 'LEVEL 3: ACADEMIC STRUCTURE' },
  { id: 'lesson-planner', label: 'Lesson Planner', module: 'Lesson Planner', icon: FileText, level: 3, levelName: 'LEVEL 3: ACADEMIC STRUCTURE' },

  // ==========================================
  // LEVEL 4: TEACHING & LEARNING
  // ==========================================
  { id: 'academics-hub', label: 'Academics Hub', module: 'Academic Structure', icon: GraduationCap, level: 4, levelName: 'LEVEL 4: TEACHING & LEARNING' },
  { id: 'live-learning', label: 'Live Virtual Classroom', module: 'Academics', icon: Video, level: 4, levelName: 'LEVEL 4: TEACHING & LEARNING' },
  { id: 'homework-assignments', label: 'Homework & Tasks', module: 'Homework & Assignments', icon: FileText, level: 4, levelName: 'LEVEL 4: TEACHING & LEARNING' },
  { id: 'class-lists-mark-sheets', label: 'Grading and Examinations', module: 'Mark Sheets & Results', icon: FileSpreadsheet, level: 4, levelName: 'LEVEL 4: TEACHING & LEARNING' },
  { id: 'assessment-exams', label: 'Assessments & Exams', module: 'Assessment Engine', icon: FileCheck, level: 4, levelName: 'LEVEL 4: TEACHING & LEARNING' },
  { id: 'question-bank-moderation', label: 'Question Bank & Moderation', module: 'Question Bank & Exams', icon: ShieldCheck, level: 4, levelName: 'LEVEL 4: TEACHING & LEARNING' },
  { id: 'teacher-gradebook', label: 'Teacher Gradebook', module: 'Teacher Gradebook', icon: BookOpen, level: 4, levelName: 'LEVEL 4: TEACHING & LEARNING' },
  { id: 'student-attendance', label: 'Attendance', module: 'Attendance Engine', icon: CheckSquare, level: 4, levelName: 'LEVEL 4: TEACHING & LEARNING' },
  { id: 'daily-register', label: 'Daily Master Register', module: 'Attendance Engine', icon: CheckSquare, level: 4, levelName: 'LEVEL 4: TEACHING & LEARNING' },
  { id: 'attendance-analytics', label: 'Attendance Summary', module: 'Attendance Engine', icon: BarChart3, level: 4, levelName: 'LEVEL 4: TEACHING & LEARNING' },
  { id: 'report-cards', label: 'Reports and Report Cards', module: 'Report Card Engine', icon: Award, level: 4, levelName: 'LEVEL 4: TEACHING & LEARNING' },
  { id: 'certificates-transcripts', label: 'Certificates & Transcripts', module: 'Certificates & Transcripts', icon: Award, level: 4, levelName: 'LEVEL 4: TEACHING & LEARNING' },
  { id: 'graduation-clearance', label: 'Graduation & Credentials', module: 'Graduation & Clearance', icon: GraduationCap, level: 4, levelName: 'LEVEL 4: TEACHING & LEARNING' },
  { id: 'credential-verify', label: 'Verify Credential (QR)', module: 'Dashboard', icon: QrCode, level: 4, levelName: 'LEVEL 4: TEACHING & LEARNING' },

  // ==========================================
  // LEVEL 5: STUDENT DEVELOPMENT
  // ==========================================
  { id: 'v9-hub', label: 'V9 Engagement Hub', module: 'Dashboard', icon: Sparkles, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'skills-passport', label: 'Student Skills Passport', module: 'Student Skills Passport', icon: Award, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'opportunity-hub', label: 'Opportunity & Achievement Hub', module: 'Opportunity & Achievement Engine', icon: Compass, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'digital-portfolio', label: 'Verified Digital Portfolio', module: 'Verified Digital Portfolio', icon: FileCheck, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'v25-learnguard', label: 'SchoolSoul LearnGuard', module: 'Dashboard', icon: Smartphone, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'v11-student-innovation-hub', label: 'Student Innovation Hub', module: 'Dashboard', icon: Cpu, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'v9-innovation-hub', label: 'Innovation & STEM Hub', module: 'Dashboard', icon: Cpu, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'school-missions', label: 'School Missions & Challenges', module: 'School Missions', icon: Sparkles, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'opportunity-board', label: 'Opportunity Board', module: 'Opportunity Board', icon: Compass, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'achievements-certs', label: 'Achievements & Digital Certs', module: 'Achievement System', icon: Award, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'school-showcase', label: 'School Showcase & Projects', module: 'School Showcase', icon: Sparkles, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'clubs-mentorship', label: 'Clubs & Mentorship Guild', module: 'Clubs & Activities', icon: Users, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'v9-student-voice', label: 'Student Voice & Proposals', module: 'Dashboard', icon: MessageSquare, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'v9-student-portfolio', label: 'Student Digital Portfolio', module: 'Dashboard', icon: GraduationCap, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'v9-school-clubs', label: 'School Clubs & Societies', module: 'Dashboard', icon: Users, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'sponsorship-bridge', label: 'Sponsorship Bridge', module: 'Sponsorship & Opportunity Bridge', icon: Handshake, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'sponsor-dashboard', label: 'Sponsor Portal', module: 'Sponsor Dashboard', icon: Handshake, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'school-sponsorship', label: 'School Sponsorship Center', module: 'School Sponsorship Center', icon: Handshake, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'scholarships-grants', label: 'Scholarships & Innovation Grants', module: 'Scholarships & Grants', icon: Award, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },
  { id: 'opportunities-exchange', label: 'Opportunities & Mobility Exchange', module: 'Opportunities Exchange', icon: Award, level: 5, levelName: 'LEVEL 5: STUDENT DEVELOPMENT' },

  // ==========================================
  // LEVEL 6: SCHOOL OPERATIONS
  // ==========================================
  { id: 'daily-operations', label: 'Daily Operations Centre', module: 'Daily Operations', icon: Activity, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS', statusTag: 'Not Configured' },
  { id: 'administration-dashboards', label: 'School Management & Welfare', module: 'Dashboard', icon: LayoutDashboard, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'visitor-management', label: 'Visitor Register', module: 'Visitor Register', icon: Users, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'staff-attendance-leave', label: 'Staff Attendance & Leave', module: 'Staff Leave Engine', icon: UserCheck, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'staff-leave', label: 'Staff Leave Requests', module: 'Staff Leave Engine', icon: Calendar, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'staff-appraisals', label: 'Staff Performance Reviews', module: 'User Management', icon: Award, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'staff-cpd', label: 'Staff Training (CPD)', module: 'User Management', icon: BookOpen, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'inventory-management', label: 'Library & Stores', module: 'School Settings', icon: Package, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'asset-management', label: 'School Assets', module: 'School Settings', icon: Building2, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'facilities-maintenance', label: 'Facilities & Maintenance', module: 'Facilities Management', icon: Building2, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'service-desk', label: 'Institutional Service Desk', module: 'Service Desk', icon: LifeBuoy, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'school-health-centre', label: 'School Clinic / Health Centre', module: 'User Management', icon: HeartPulse, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'safeguarding-centre', label: 'Student Safety & Welfare', module: 'User Management', icon: ShieldCheck, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'student-welfare', label: 'Student Support', module: 'User Management', icon: Users, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'behaviour-discipline', label: 'Student Conduct & Discipline', module: 'User Management', icon: ShieldAlert, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'counselling-services', label: 'Guidance & Counselling', module: 'User Management', icon: HeartPulse, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'incident-management', label: 'Safety Incidents Log', module: 'User Management', icon: AlertTriangle, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'policy-centre', label: 'SchoolSoul Rules', module: 'School Regulations', icon: FileCheck, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'school-administration', label: 'School Administration Desk', module: 'School Settings', icon: Building2, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },
  { id: 'compliance-audit', label: 'Compliance & Audit', module: 'Audit System', icon: ShieldCheck, level: 6, levelName: 'LEVEL 6: SCHOOL OPERATIONS' },

  // ==========================================
  // LEVEL 7: COMMUNICATION
  // ==========================================
  { id: 'direct-messaging', label: 'School Messaging', module: 'Direct Messaging', icon: MessageSquare, level: 7, levelName: 'LEVEL 7: COMMUNICATION' },
  { id: 'announcements', label: 'Announcements & Notices', module: 'Announcement Center', icon: Bell, level: 7, levelName: 'LEVEL 7: COMMUNICATION' },
  { id: 'sms-engine', label: 'SMS Gateway Engine', module: 'SMS Engine', icon: Smartphone, level: 7, levelName: 'LEVEL 7: COMMUNICATION' },
  { id: 'whatsapp-integration', label: 'WhatsApp Notices', module: 'WhatsApp Integration', icon: MessageSquare, level: 7, levelName: 'LEVEL 7: COMMUNICATION' },
  { id: 'school-news', label: 'School News', module: 'School News', icon: Newspaper, level: 7, levelName: 'LEVEL 7: COMMUNICATION' },
  { id: 'events-management', label: 'Events & Calendar', module: 'Events & Calendar', icon: Calendar, level: 7, levelName: 'LEVEL 7: COMMUNICATION' },
  { id: 'consent-forms', label: 'Digital Consent Slips', module: 'Digital Consent Forms', icon: FileCheck, level: 7, levelName: 'LEVEL 7: COMMUNICATION' },
  { id: 'feedback-surveys', label: 'Feedback & Surveys', module: 'Feedback & Surveys', icon: FileText, level: 7, levelName: 'LEVEL 7: COMMUNICATION' },
  { id: 'help-centre', label: 'Help and Support', module: 'School Help Centre', icon: LifeBuoy, level: 7, levelName: 'LEVEL 7: COMMUNICATION' },
  { id: 'digital-community', label: 'Digital Community Hub', module: 'Digital Community', icon: Users, level: 7, levelName: 'LEVEL 7: COMMUNICATION' },
  { id: 'community-groups', label: 'Community Groups & PTA', module: 'Community Groups', icon: Users, level: 7, levelName: 'LEVEL 7: COMMUNICATION' },
  { id: 'v14-communication-suite', label: 'Mail Merge & Outreach (V14)', module: 'Direct Messaging', icon: MessageSquare, level: 7, levelName: 'LEVEL 7: COMMUNICATION' },
  { id: 'v13-connect', label: 'Offline Peer Sync (Connect)', module: 'Dashboard', icon: Radio, level: 7, levelName: 'LEVEL 7: COMMUNICATION' },
  { id: 'communication-dashboards', label: 'Communication Overview', module: 'Parent Portal', icon: LayoutDashboard, level: 7, levelName: 'LEVEL 7: COMMUNICATION' },
  { id: 'communication-analytics', label: 'Communication Summary', module: 'Communication Analytics', icon: BarChart3, level: 7, levelName: 'LEVEL 7: COMMUNICATION' },
  { id: 'education-network', label: 'Education Network & Partners', module: 'Education Network', icon: Globe, level: 7, levelName: 'LEVEL 7: COMMUNICATION' },

  // ==========================================
  // LEVEL 8: FINANCE & COMMERCE
  // ==========================================
  {
    id: 'finance-hub',
    label: 'Fees and Finance',
    module: 'Financial Reporting',
    icon: Wallet,
    level: 8,
    levelName: 'LEVEL 8: FINANCE & COMMERCE',
    routeOverrideForParent: 'student-fee-accounts',
  },
  { id: 'fee-structures', label: 'Fee Structures', module: 'Fee Structure', icon: FileSpreadsheet, level: 8, levelName: 'LEVEL 8: FINANCE & COMMERCE' },
  { id: 'student-fee-accounts', label: 'Student Fee Accounts', module: 'Fee Accounts', icon: Wallet, level: 8, levelName: 'LEVEL 8: FINANCE & COMMERCE' },
  { id: 'payment-processing', label: 'Record Payment', module: 'Payment Engine', icon: CreditCard, level: 8, levelName: 'LEVEL 8: FINANCE & COMMERCE' },
  { id: 'receipts-management', label: 'Receipts', module: 'Receipt Engine', icon: Receipt, level: 8, levelName: 'LEVEL 8: FINANCE & COMMERCE' },
  { id: 'income-expenditure', label: 'Income and Expenses', module: 'Income & Expenditure', icon: FileText, level: 8, levelName: 'LEVEL 8: FINANCE & COMMERCE' },
  { id: 'budget-management', label: 'School Budget', module: 'Budget Management', icon: BarChart3, level: 8, levelName: 'LEVEL 8: FINANCE & COMMERCE' },
  { id: 'procurement-suppliers', label: 'Procurement & Suppliers', module: 'Procurement', icon: ShoppingBag, level: 8, levelName: 'LEVEL 8: FINANCE & COMMERCE' },
  { id: 'scholarships-discounts', label: 'Bursaries & Discounts', module: 'Scholarships & Discounts', icon: Award, level: 8, levelName: 'LEVEL 8: FINANCE & COMMERCE' },
  { id: 'financial-reports', label: 'Financial Reports', module: 'Financial Reporting', icon: FileSpreadsheet, level: 8, levelName: 'LEVEL 8: FINANCE & COMMERCE' },
  { id: 'financial-dashboards', label: 'Finance Overview', module: 'Financial Reporting', icon: TrendingUp, level: 8, levelName: 'LEVEL 8: FINANCE & COMMERCE' },
  { id: 'payment-reminders', label: 'Fee Reminders', module: 'Notifications', icon: Bell, level: 8, levelName: 'LEVEL 8: FINANCE & COMMERCE' },
  { id: 'v9-student-marketplace', label: 'School Market & Canteen', module: 'Dashboard', icon: ShoppingBag, level: 8, levelName: 'LEVEL 8: FINANCE & COMMERCE' },
  { id: 'commercial-value-center', label: 'Commercial & Value Center', module: 'School Settings', icon: CreditCard, level: 8, levelName: 'LEVEL 8: FINANCE & COMMERCE' },
  { id: 'global-finance', label: 'Multi-Currency Finance & FX', module: 'Global Finance Config', icon: Banknote, level: 8, levelName: 'LEVEL 8: FINANCE & COMMERCE' },
  { id: 'unified-subscription', label: 'Subscription and Billing', module: 'School Settings', icon: CreditCard, level: 8, levelName: 'LEVEL 8: FINANCE & COMMERCE' },

  // ==========================================
  // LEVEL 9: REPORTING & INTELLIGENCE
  // ==========================================
  { id: 'report-designer', label: 'School Documents & Reports', module: 'Report Designer', icon: FileText, level: 9, levelName: 'LEVEL 9: REPORTING & INTELLIGENCE' },
  { id: 'academic-analytics', label: 'Academic Analytics', module: 'Academic Analytics', icon: BarChart3, level: 9, levelName: 'LEVEL 9: REPORTING & INTELLIGENCE' },
  { id: 'performance-analytics', label: 'Performance & Resources', module: 'Dashboard', icon: Activity, level: 9, levelName: 'LEVEL 9: REPORTING & INTELLIGENCE' },
  { id: 'student-intelligence', label: 'Student Progress Insights', module: 'Dashboard', icon: GraduationCap, level: 9, levelName: 'LEVEL 9: REPORTING & INTELLIGENCE' },
  { id: 'progression-research', label: 'Early Warning, Progression & Research', module: 'Progression & Research', icon: Compass, level: 9, levelName: 'LEVEL 9: REPORTING & INTELLIGENCE' },
  { id: 'financial-intelligence', label: 'Financial Forecasts', module: 'Dashboard', icon: TrendingUp, level: 9, levelName: 'LEVEL 9: REPORTING & INTELLIGENCE' },
  { id: 'board-reporting', label: 'Board Reports', module: 'Dashboard', icon: FileSpreadsheet, level: 9, levelName: 'LEVEL 9: REPORTING & INTELLIGENCE' },
  { id: 'improvement-tracker', label: 'School Improvement Tracker', module: 'Dashboard', icon: CheckSquare, level: 9, levelName: 'LEVEL 9: REPORTING & INTELLIGENCE' },
  { id: 'knowledge-centre', label: 'Knowledge & Policy Search', module: 'Dashboard', icon: BookOpen, level: 9, levelName: 'LEVEL 9: REPORTING & INTELLIGENCE' },
  { id: 'ai-assistant', label: 'AI Assistant & Reports', module: 'Dashboard', icon: Sparkles, level: 9, levelName: 'LEVEL 9: REPORTING & INTELLIGENCE' },
  { id: 'school-impact', label: 'School Impact & Accreditation', module: 'School Impact Dashboard', icon: Award, level: 9, levelName: 'LEVEL 9: REPORTING & INTELLIGENCE' },
  { id: 'v9-public-analytics', label: 'Public Engagement Stats', module: 'Dashboard', icon: BarChart3, level: 9, levelName: 'LEVEL 9: REPORTING & INTELLIGENCE' },
  { id: 'ai-governance', label: 'AI Controls & Audit', module: 'Dashboard', icon: Lock, level: 9, levelName: 'LEVEL 9: REPORTING & INTELLIGENCE' },
  { id: 'governance-risk', label: 'Governance & Risk Register', module: 'Governance & Risk', icon: ShieldCheck, level: 9, levelName: 'LEVEL 9: REPORTING & INTELLIGENCE' },
  { id: 'authority-interop', label: 'National Authority & Interop', module: 'Authority & Interop', icon: Landmark, level: 9, levelName: 'LEVEL 9: REPORTING & INTELLIGENCE' },
  { id: 'ecosystem-benchmarking', label: 'Ecosystem Peer Benchmarking', module: 'Ecosystem Benchmarking', icon: BarChart3, level: 9, levelName: 'LEVEL 9: REPORTING & INTELLIGENCE' },

  // ==========================================
  // LEVEL 10: SYSTEM ADMINISTRATION
  // ==========================================
  { id: 'users', label: 'User Accounts & Approvals', module: 'User Management', icon: Users, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'roles', label: 'Roles and Permissions', module: 'Roles & Permissions', icon: ShieldCheck, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'settings', label: 'School Settings', module: 'School Settings', icon: Settings, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'backup', label: 'Backup and Data Management', module: 'Backup & Restore', icon: DatabaseBackup, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'audit', label: 'System Activity', module: 'Audit System', icon: AlertTriangle, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'health', label: 'System Health', module: 'System Health', icon: Activity, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'partnerships-ecosystem', label: 'Partnerships & Campuses', module: 'Partnerships & Ecosystem', icon: Handshake, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'group-headquarters', label: 'Institutional Group HQ & Oversight', module: 'Group Management', icon: Building2, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'student-mobility', label: 'Student Mobility & Transfers', module: 'Student Mobility', icon: ArrowLeftRight, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'global-country-config', label: 'Country & Language Packs', module: 'Global Country Config', icon: Languages, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'institution-verification', label: 'Institutional Identity Verification', module: 'Institution Verification', icon: BadgeCheck, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'integrations-api', label: 'Developer API & Bulk Import', module: 'Developer API', icon: Key, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'v26-final-system-integrity', label: 'System Security Check (V26)', module: 'School Settings', icon: Key, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'admin-feedback', label: 'Feedback & Error Reports', module: 'School Settings', icon: AlertTriangle, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'user-guide', label: 'User Guide', module: 'Dashboard', icon: HelpCircle, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'profile', label: 'My Profile', module: 'Dashboard', icon: User, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'v24-final-pre-deployment-pilot', label: 'Pre-Deployment Pilot (V24)', module: 'School Settings', icon: CheckSquare, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'v23-unified-education-os', label: 'Unified Education OS (V23)', module: 'School Settings', icon: Layers, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'v21-final-production-release', label: 'Production Release (V21)', module: 'School Settings', icon: ShieldCheck, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'v37-quarantine-reconciliation', label: 'Legacy Quarantine (V37)', module: 'School Settings', icon: AlertTriangle, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'v40-staging-pilot-readiness', label: 'Staging & Pilot Readiness (V40)', module: 'School Settings', icon: ShieldCheck, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'v20-vinexsah-control-center', label: 'VINEXSAH Control Center', module: 'School Settings', icon: Cpu, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'v19-deployment-success', label: 'Customer Success & Support', module: 'School Settings', icon: LifeBuoy, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'v18-mobile-license-integration', label: 'Mobile License Sync (V18)', module: 'School Settings', icon: Smartphone, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'v16-market-readiness', label: 'Market Readiness (V16)', module: 'School Settings', icon: Compass, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'pilot-release-center', label: 'Pilot Release Center', module: 'School Settings', icon: Compass, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
  { id: 'v15-license-management', label: 'Enterprise Licensing (V15)', module: 'School Settings', icon: Key, level: 10, levelName: 'LEVEL 10: SYSTEM ADMINISTRATION' },
];

const SIDEBAR_STORAGE_KEY = 'schoolsoul_sidebar_10levels_v2';

const DEFAULT_EXPANDED: Record<number, boolean> = {
  1: true,
  2: false,
  3: true,
  4: false,
  5: false,
  6: true,
  7: false,
  8: false,
  9: false,
  10: false,
};

function loadExpandedSections(): Record<number, boolean> {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return DEFAULT_EXPANDED;
  }
  try {
    const raw = localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return { ...DEFAULT_EXPANDED, ...parsed };
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_EXPANDED;
}

const OTHER_STAFF_ALLOWED_IDS = new Set([
  'dashboard',
  'daily-operations',
  'staff-attendance-leave',
  'staff-leave',
  'policy-centre',
  'academic-calendar',
  'direct-messaging',
  'announcements',
  'school-news',
  'events-management',
  'feedback-surveys',
  'help-centre',
  'v9-student-marketplace',
  'user-guide',
  'profile',
  'service-desk',
]);

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onNavigate,
  isOpenMobile,
  onCloseMobile,
}) => {
  const { user, activeRole, schoolProfile, hasPermission } = useAuth();
  const { t } = useLocalization();
  const [searchFilter, setSearchFilter] = useState('');
  const [expandedLevels, setExpandedLevels] = useState<Record<number, boolean>>(loadExpandedSections);
  const [aLevelEnabled, setALevelEnabled] = useState(true);
  const [transportConfigured, setTransportConfigured] = useState(false);
  const [libraryEnabled, setLibraryEnabled] = useState(true);
  const [clinicEnabled, setClinicEnabled] = useState(true);
  const [marketEnabled, setMarketEnabled] = useState(true);

  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isSchoolQROpen, setIsSchoolQROpen] = useState(false);
  const [logoLoadError, setLogoLoadError] = useState(false);

  const normalizedActiveRole = normalizeRole(activeRole || user?.role || '');
  const isParentRole = normalizedActiveRole === 'Parent';
  const isStudentRole = normalizedActiveRole === 'Student';
  const isOtherStaffRole = normalizedActiveRole === 'Other Staff';

  // Read A-Level and Campus Operations configuration from server settings & IndexedDB cache
  useEffect(() => {
    let mounted = true;
    const applySettingsObj = (s: any) => {
      if (!mounted || !s) return;
      if (typeof s.enableALevelCombinations === 'boolean') setALevelEnabled(s.enableALevelCombinations);
      if (typeof s.enableTransport === 'boolean') setTransportConfigured(s.enableTransport);
      if (typeof s.enableLibrary === 'boolean') setLibraryEnabled(s.enableLibrary);
      if (typeof s.enableClinic === 'boolean') setClinicEnabled(s.enableClinic);
      if (typeof s.enableMarket === 'boolean') setMarketEnabled(s.enableMarket);
    };
    const loadSettings = async () => {
      try {
        const rows = await db.settings.toArray().catch(() => []);
        if (rows && rows.length > 0) applySettingsObj(rows[0]);
        if (await isServerOnline()) {
          const res = await apiClient.get('/settings');
          if (res.ok) {
            const data = await res.json();
            applySettingsObj(data?.settings || data);
          }
        }
      } catch {
        // offline fallback preserved
      }
    };
    loadSettings();
    window.addEventListener('schoolsoul-settings-updated', loadSettings);
    return () => {
      mounted = false;
      window.removeEventListener('schoolsoul-settings-updated', loadSettings);
    };
  }, [activeView, schoolProfile?.educationSector, schoolProfile?.institutionSubType]);

  // Lock body scroll and listen for Escape when mobile drawer is open
  useEffect(() => {
    if (!isOpenMobile || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpenMobile, onCloseMobile]);

  // Ensure section containing activeView opens automatically
  useEffect(() => {
    const activeItem = NAV_ITEMS.find(
      (i) => i.id === activeView || (isParentRole && i.routeOverrideForParent === activeView)
    );
    if (activeItem) {
      setExpandedLevels((prev) => {
        if (prev[activeItem.level]) return prev;
        const next = { ...prev, [activeItem.level]: true };
        try {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify(next));
          }
        } catch {
          // ignore
        }
        return next;
      });
    }
  }, [activeView, isParentRole]);

  const toggleLevel = (lvl: number) => {
    setExpandedLevels((prev) => {
      const next = { ...prev, [lvl]: !prev[lvl] };
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify(next));
        }
      } catch {
        // ignore
      }
      return next;
    });
  };

  const { sector, subType } = useMemo(() => resolveInstitutionSector(schoolProfile), [schoolProfile]);
  const terminology = useMemo(() => getSectorTerminology(schoolProfile), [schoolProfile]);

  const getSectorLabel = (item: NavItemConfig): string => {
    if (sector === 'PRIMARY') {
      switch (item.id) {
        case 'admissions': return 'Pupil Registration';
        case 'students': return 'Pupils (Nursery & P1–P7)';
        case 'academic-structure': return 'Primary Classes & Streams';
        case 'subject-management': return 'Subjects & Learning Areas';
        case 'student-attendance': return 'Pupil Daily Roll Call';
        case 'report-cards': return 'Pupil Progress Report Cards';
        case 'student-fee-accounts': return 'Pupil Fee Accounts';
        case 'policy-centre': return 'SchoolSoul Rules';
        default: return item.label;
      }
    }
    if (sector === 'HIGHER_EDUCATION') {
      switch (item.id) {
        case 'admissions': return 'Admissions & Matriculation';
        case 'students': return terminology.learnerPlural;
        case 'staff-hr': return terminology.educatorPlural;
        case 'academic-structure': return terminology.structureLabel;
        case 'subject-management': return terminology.unitPlural;
        case 'class-lists-mark-sheets': return 'Examinations & GPA Grading';
        case 'student-attendance': return 'Lecture & Lab Attendance';
        case 'report-cards': return 'Transcripts & Degree Audit';
        case 'certificates-transcripts': return 'Verified Transcripts & Credentials';
        case 'policy-centre': return 'SchoolSoul Rules (Regulations)';
        case 'fee-structures': return 'Tuition & Fee Structures';
        case 'student-fee-accounts': return `${terminology.learnerSingular} Fee Accounts`;
        case 'scholarships-discounts': return 'Scholarships & Sponsorships';
        default: return item.label;
      }
    }
    switch (item.id) {
      case 'global-country-config': return t('nav.globalFramework', item.label);
      case 'qualification-mapping': return t('nav.qualificationMapping', item.label);
      case 'institution-verification': return t('nav.institutionVerification', item.label);
      case 'global-finance': return t('nav.globalFinance', item.label);
      case 'student-mobility': return t('nav.studentMobility', item.label);
      case 'authority-interop': return t('nav.authorityInterop', item.label);
      case 'ecosystem-benchmarking': return t('nav.benchmarking', item.label);
      case 'academic-structure': return subType === 'O_LEVEL' ? 'Classes & Streams (S1–S4)' : 'Classes & Streams (S1–S6)';
      case 'subject-management': return subType === 'O_LEVEL' ? 'O-Level Subjects' : 'O/A-Level Subjects';
      case 'policy-centre': return 'SchoolSoul Rules';
      default: return item.label;
    }
  };

  // Filter items strictly by access permissions, role scoping, sector & Campus Operations toggles, and search filter
  const accessibleItems = useMemo(() => {
    const showALevel = sector === 'SECONDARY' && subType !== 'O_LEVEL' && aLevelEnabled;
    return NAV_ITEMS.filter((item) => {
      if (item.id === 'a-level-combinations' && !showALevel) return false;
      if (sector === 'HIGHER_EDUCATION' && (item.id === 'ptm-meetings' || item.id === 'consent-forms')) return false;
      if (item.id === 'inventory-management' && !libraryEnabled) return false;
      if (item.id === 'school-health-centre' && !clinicEnabled) return false;
      if (item.id === 'v9-student-marketplace' && !marketEnabled) return false;

      if (isOtherStaffRole && !OTHER_STAFF_ALLOWED_IDS.has(item.id)) {
        return false;
      }

      const effectiveRouteId =
        isParentRole && item.routeOverrideForParent ? item.routeOverrideForParent : item.id;

      // Keep bursar-only hub hidden from student; student-fee-accounts remains available for parents
      if (isStudentRole && (item.id === 'finance-hub' || item.id === 'receipts-management')) {
        return false;
      }

      const access = checkRouteAccess(user, activeRole, effectiveRouteId, hasPermission, undefined, schoolProfile);
      if (!access.allowed && item.id !== 'dashboard' && item.id !== 'profile') {
        return false;
      }

      if (searchFilter.trim()) {
        const query = searchFilter.toLowerCase().trim();
        const displayLabel = getSectorLabel(item).toLowerCase();
        return (
          displayLabel.includes(query) ||
          item.label.toLowerCase().includes(query) ||
          item.levelName.toLowerCase().includes(query) ||
          item.id.toLowerCase().includes(query)
        );
      }
      return true;
    });
  }, [
    user,
    activeRole,
    schoolProfile,
    hasPermission,
    searchFilter,
    aLevelEnabled,
    libraryEnabled,
    clinicEnabled,
    marketEnabled,
    sector,
    subType,
    isParentRole,
    isStudentRole,
    isOtherStaffRole,
  ]);

  const groupedByLevel = useMemo(() => {
    const map: Record<number, NavItemConfig[]> = {};
    for (const lvl of NAVIGATION_LEVELS) {
      map[lvl.level] = accessibleItems.filter((i) => i.level === lvl.level);
    }
    return map;
  }, [accessibleItems]);

  const schoolName = schoolProfile?.schoolName || (schoolProfile as any)?.name || 'SchoolSoul OS';
  const schoolLogo = schoolProfile?.schoolLogo || (schoolProfile as any)?.optionalLogo || '';
  const schoolLocation = [schoolProfile?.district, schoolProfile?.country || 'Uganda']
    .filter(Boolean)
    .join(', ');

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#081022] text-slate-100 border-r border-slate-800/90 w-[min(86vw,18rem)] lg:w-64 select-none">
      {/* Upper School Identity Header */}
      <div className="p-3.5 border-b border-slate-800/90 flex items-start justify-between gap-2 shrink-0">
        <div className="flex items-start gap-2.5 overflow-hidden">
          {schoolLogo && !logoLoadError ? (
            <img
              src={schoolLogo}
              alt={schoolName}
              onError={() => setLogoLoadError(true)}
              className="w-9 h-9 rounded-xl object-contain bg-slate-900 p-0.5 border border-slate-700 shrink-0 mt-0.5"
            />
          ) : (
            <div className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-700 p-1 flex items-center justify-center shrink-0 mt-0.5">
              <SchoolSoulMarkSVG size={28} idPrefix="ss-sidebar-header" />
            </div>
          )}
          <div className="overflow-hidden min-w-0">
            <h2 className="font-bold text-xs text-white truncate tracking-tight">
              {schoolName}
            </h2>
            <p className="text-[11px] font-semibold text-blue-400 truncate mt-0.5">
              {activeRole || user?.role || 'Staff'}
            </p>
            <div className="flex items-center gap-1.5 mt-1">
              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30 text-[9px] font-bold uppercase tracking-wider">
                {sector === 'PRIMARY' ? 'Primary' : sector === 'HIGHER_EDUCATION' ? 'Higher Ed' : 'Secondary'}
              </span>
              <span className="text-[10px] text-slate-400 truncate flex items-center gap-1">
                <MapPin className="w-2.5 h-2.5 shrink-0 text-slate-500" />
                <span className="truncate">{schoolLocation}</span>
              </span>
            </div>
          </div>
        </div>

        <button
          id="sidebar-mobile-close-btn"
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Quick QR Scanner & School QR Strip */}
      <div className="px-3 pt-2.5 pb-2 grid grid-cols-2 gap-1.5 border-b border-slate-800/90 shrink-0">
        <button
          id="sidebar-quick-scan-qr-btn"
          type="button"
          onClick={() => setIsScannerOpen(true)}
          className="min-h-[44px] py-1.5 px-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white border border-blue-500 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer shadow-xs"
        >
          <QrCode className="w-3.5 h-3.5" /> Scan QR
        </button>
        <button
          id="sidebar-quick-school-qr-btn"
          type="button"
          onClick={() => setIsSchoolQROpen(true)}
          className="min-h-[44px] py-1.5 px-2 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
        >
          <Building2 className="w-3.5 h-3.5 text-blue-400" /> School QR
        </button>
      </div>

      {/* Search Dashboards & Tools */}
      <div className="p-2.5 pb-1.5">
        <div className="relative">
          <input
            id="sidebar-menu-search-input"
            type="text"
            placeholder="Search dashboards and tools..."
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            aria-label="Search dashboards and tools"
            className="w-full pl-8 pr-11 py-2 rounded-lg bg-slate-900/90 border border-slate-700 text-white placeholder-slate-400 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
          {searchFilter && (
            <button
              type="button"
              onClick={() => setSearchFilter('')}
              className="absolute right-2 top-2 text-[11px] text-slate-400 hover:text-white cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Original 10-Level Numbered Expandable Menu Hierarchy */}
      <nav aria-label="Main School Menu" className="flex-1 overflow-y-auto px-2.5 py-2 space-y-2">
        {NAVIGATION_LEVELS.map((lvl) => {
          const items = groupedByLevel[lvl.level] || [];
          if (items.length === 0) return null;

          const isExpanded = searchFilter.trim() ? true : Boolean(expandedLevels[lvl.level]);
          const hasActiveChild = items.some(
            (i) => i.id === activeView || (isParentRole && i.routeOverrideForParent === activeView)
          );

          return (
            <div key={lvl.level} className="space-y-1">
              <button
                id={`sidebar-level-${lvl.level}-toggle`}
                type="button"
                onClick={() => toggleLevel(lvl.level)}
                aria-expanded={isExpanded}
                className={`w-full flex items-center justify-between px-2.5 py-2 min-h-[44px] lg:min-h-[40px] rounded-lg text-[10px] font-bold uppercase tracking-wider transition cursor-pointer ${
                  hasActiveChild
                    ? 'text-blue-300 bg-blue-950/60 border border-blue-800/50'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                <span className="truncate text-left">{lvl.name}</span>
                <div className="flex items-center gap-1.5 shrink-0 ml-1">
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-300 tabular-nums">
                    {items.length}
                  </span>
                  {isExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </div>
              </button>

              {isExpanded && (
                <div className="space-y-0.5 pt-0.5 pl-1">
                  {items.map((item) => {
                    const Icon = item.icon;
                    const targetRoute =
                      isParentRole && item.routeOverrideForParent ? item.routeOverrideForParent : item.id;
                    const isActive = activeView === targetRoute;
                    const showSetupBadge =
                      item.id === 'daily-operations' && !transportConfigured && item.statusTag === 'Not Configured';

                    return (
                      <button
                        key={item.id}
                        id={`nav-link-${item.id}`}
                        type="button"
                        onClick={() => {
                          onNavigate(targetRoute);
                          onCloseMobile();
                        }}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 min-h-[44px] lg:min-h-[40px] rounded-xl text-xs font-semibold transition-colors text-left cursor-pointer ${
                          isActive
                            ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/30'
                            : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                        }`}
                      >
                        <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                        <span className="truncate flex-1">{getSectorLabel(item)}</span>
                        {showSetupBadge && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700 shrink-0">
                            Setup
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Pinned Quick Links: User Guide & My Profile */}
      <div className="px-2.5 py-2 border-t border-slate-800/90 space-y-1 shrink-0">
        {(!searchFilter.trim() || 'user guide'.includes(searchFilter.toLowerCase().trim())) && (
          <button
            id="nav-link-user-guide"
            type="button"
            onClick={() => {
              onNavigate('user-guide');
              onCloseMobile();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 min-h-[44px] lg:min-h-[40px] rounded-xl text-xs font-semibold transition-colors text-left cursor-pointer ${
              activeView === 'user-guide'
                ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/30'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <HelpCircle className={`w-4 h-4 shrink-0 ${activeView === 'user-guide' ? 'text-white' : 'text-slate-400'}`} />
            <span className="truncate">User Guide</span>
          </button>
        )}
        {(!searchFilter.trim() || 'my profile'.includes(searchFilter.toLowerCase().trim())) && (
          <button
            id="nav-link-profile"
            type="button"
            onClick={() => {
              onNavigate('profile');
              onCloseMobile();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 min-h-[44px] lg:min-h-[40px] rounded-xl text-xs font-semibold transition-colors text-left cursor-pointer ${
              activeView === 'profile'
                ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/30'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <User className={`w-4 h-4 shrink-0 ${activeView === 'profile' ? 'text-white' : 'text-slate-400'}`} />
            <span className="truncate">My Profile</span>
          </button>
        )}
      </div>

      {/* Footer Attribution */}
      <div className="p-3 border-t border-slate-800/90 text-[11px] text-slate-400 shrink-0">
        <div className="flex items-center justify-between">
          <p className="font-semibold text-slate-200">SchoolSoul OS</p>
          <span className="text-[10px] text-slate-400 font-mono">V19.1 · 2026</span>
        </div>
        <p className="text-[10px] text-slate-500 mt-0.5 truncate">
          VINEXSAH TECHNOLOGIES
        </p>
      </div>

      {/* Global Modals Mounted on Sidebar */}
      <UniversalQRScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onSelectStudent={() => {
          onNavigate('student-detail');
        }}
      />

      <SchoolQRCodeModal
        isOpen={isSchoolQROpen}
        onClose={() => setIsSchoolQROpen(false)}
        onOpenScanner={() => setIsScannerOpen(true)}
      />
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">
        {sidebarContent}
      </aside>

      {isOpenMobile && (
        <div
          id="mobile-sidebar-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="SchoolSoul Navigation Drawer"
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs" onClick={onCloseMobile} />
          <div className="relative z-10 w-[min(86vw,18rem)] h-[100dvh] shadow-2xl">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
