import React, { useState } from 'react';
import {
  Lock,
  QrCode,
  CreditCard,
  Smartphone,
  Building2,
  Check,
  X,
  ShieldCheck,
  ArrowRight,
  Sun,
  Moon,
  Sparkles,
  Play,
  BookOpen,
  GraduationCap,
  School,
  Search,
  CheckCircle2,
  AlertCircle,
  Globe,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { SchoolSoulMarkSVG } from '../components/common/SchoolSoulLogo';
import { PWAInstallButton } from '../components/common/PWAInstallBanner';
import { useTheme } from '../context/ThemeContext';
import { useDemoMode } from '../context/DemoModeContext';
import { TrialActivationModal } from '../components/demo/TrialActivationModal';
import { DEFAULT_COMMERCIAL_PLANS } from '../services/subscriptionCommercialService';
import { DEFAULT_COUNTRY_PRICING_RULES } from '../services/pricingEngineService';
import { UniversalPaymentSelector, PaymentItemDetails } from '../components/billing/UniversalPaymentSelector';
import { checkInstitutionRegistrationStatus } from '../services/v17OnboardingApi';
import { PublicEcosystemDirectoryModal } from './v18Ecosystem/PublicEcosystemDirectoryModal';
import type { EducationSector } from '../types';

interface PublicLandingPageProps {
  onGoToAuth: (initialTab?: 'LOGIN' | 'REGISTER' | 'STATUS') => void;
  onSelectSector?: (sector: EducationSector) => void;
  onGoToRegisterSchool?: () => void;
  schoolName?: string;
  schoolLogo?: string;
}

const SECTOR_CARDS: Array<{
  sector: EducationSector;
  id: string;
  testId: string;
  title: string;
  audience: string;
  description: string;
  bullets: string[];
  ctaLabel: string;
  icon: React.ReactNode;
  accentCard: string;
  accentBadge: string;
  ctaStyle: string;
}> = [
  {
    sector: 'PRIMARY',
    id: 'choose-primary-btn',
    testId: 'sector-card-primary',
    title: 'Primary & Nursery Education',
    audience: 'Baby Class, Middle, Top & Primary 1–Primary 7',
    description:
      'Dedicated child-centered environment for Early Childhood Development, Lower Primary and Upper Primary schools.',
    bullets: [
      'Nursery competencies & PLE readiness tracking',
      'Guardian pickup verification & sick-bay care logs',
      'Pupil terminology, learning areas & parent updates',
    ],
    ctaLabel: 'Choose Primary Education',
    icon: <School className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />,
    accentCard:
      'border-emerald-200 dark:border-emerald-800/70 hover:border-emerald-500 dark:hover:border-emerald-500',
    accentBadge: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50',
    ctaStyle: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
  {
    sector: 'SECONDARY',
    id: 'choose-secondary-btn',
    testId: 'sector-card-secondary',
    title: 'Secondary Education',
    audience: 'O-Level (S1–S4) & A-Level (S5–S6)',
    description:
      'Purpose-built secondary operating environment for O-Level schools, A-Level academies, and combined high schools.',
    bullets: [
      'Uganda NCDC Competency-Based & UNEB grading',
      'O-Level / A-Level track & subject combinations',
      'Boarding dormitories, bed allocation & exeat passes',
    ],
    ctaLabel: 'Choose Secondary Education',
    icon: <BookOpen className="w-6 h-6 text-blue-600 dark:text-blue-400" />,
    accentCard:
      'border-blue-200 dark:border-blue-800/70 hover:border-blue-500 dark:hover:border-blue-500',
    accentBadge: 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50',
    ctaStyle: 'bg-blue-600 hover:bg-blue-700 text-white',
  },
  {
    sector: 'HIGHER_EDUCATION',
    id: 'choose-higher-ed-btn',
    testId: 'sector-card-higher-ed',
    title: 'Higher Education & TVET',
    audience: 'Universities, Colleges, Technical & Vocational Institutes',
    description:
      'Enterprise tertiary management system structured for campuses, faculties, programmes, semesters, and workshops.',
    bullets: [
      'Faculties, academic programmes & course prerequisites',
      'Credit-unit enforcement, GPA 5.0 / 4.0 / ECTS & TVET',
      'Verified academic transcripts, research & internships',
    ],
    ctaLabel: 'Choose Higher Education & TVET',
    icon: <GraduationCap className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />,
    accentCard:
      'border-indigo-200 dark:border-indigo-800/70 hover:border-indigo-500 dark:hover:border-indigo-500',
    accentBadge: 'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50',
    ctaStyle: 'bg-indigo-600 hover:bg-indigo-700 text-white',
  },
];

export const PublicLandingPage: React.FC<PublicLandingPageProps> = ({
  onGoToAuth,
  onSelectSector,
  onGoToRegisterSchool,
  schoolName = 'SchoolSoul OS',
  schoolLogo,
}) => {
  const { theme, toggleTheme } = useTheme();
  const { enterDemoMode, openTrialModal, isTrialModalOpen, closeTrialModal } = useDemoMode();

  const [showPricingModal, setShowPricingModal] = useState<boolean>(false);
  const [showPaymentModal, setShowPaymentModal] = useState<boolean>(false);
  const [showPaymentPreviewModal, setShowPaymentPreviewModal] = useState<boolean>(false);
  const [showPublicDirectoryModal, setShowPublicDirectoryModal] = useState<boolean>(false);
  const [paymentReceiptNotice, setPaymentReceiptNotice] = useState<{ receiptNumber: string; paymentMethod: string } | null>(null);

  // Registration status lookup modal
  const [showStatusModal, setShowStatusModal] = useState<boolean>(false);
  const [statusRefInput, setStatusRefInput] = useState<string>('');
  const [statusLoading, setStatusLoading] = useState<boolean>(false);
  const [statusError, setStatusError] = useState<string>('');
  const [statusData, setStatusData] = useState<any>(null);

  // Pricing Modal State
  const [selectedCurrency, setSelectedCurrency] = useState<string>('UGX');
  const [billingCycle, setBillingCycle] = useState<'Monthly' | 'Annual'>('Monthly');

  const previewPaymentItem: PaymentItemDetails = {
    purpose: 'SUBSCRIPTION_RENEWAL',
    title: 'SchoolSoul Professional Tier — Termly License',
    subtitle: 'Institutional operating license including gradebook, LAN sync, and portals',
    schoolId: 'demo-school-001',
    schoolName: schoolName || 'SchoolSoul Institution',
    amount: selectedCurrency === 'USD' ? 79 : selectedCurrency === 'KES' ? 10500 : 295000,
    currency: selectedCurrency,
    billingCycle: 'Monthly',
    studentCount: 650,
  };

  const currentPricingRule =
    DEFAULT_COUNTRY_PRICING_RULES.find((r) => r.currency === selectedCurrency) || DEFAULT_COUNTRY_PRICING_RULES[1];

  const handleSectorChoice = (sector: EducationSector) => {
    if (onSelectSector) {
      onSelectSector(sector);
    } else if (onGoToRegisterSchool) {
      onGoToRegisterSchool();
    } else {
      onGoToAuth('REGISTER');
    }
  };

  const handleStatusLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusRefInput.trim()) return;
    setStatusLoading(true);
    setStatusError('');
    setStatusData(null);
    try {
      const res = await checkInstitutionRegistrationStatus(statusRefInput.trim());
      setStatusData(res.registration);
    } catch (err: any) {
      setStatusError(err.message || 'Registration reference not found.');
    } finally {
      setStatusLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 selection:bg-blue-500 selection:text-white transition-colors duration-200">
      {/* 1. Compact Header */}
      <header className="shrink-0 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto h-full flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {schoolLogo ? (
              <img
                src={schoolLogo}
                alt={schoolName}
                className="w-8 h-8 rounded-lg object-contain bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
                <SchoolSoulMarkSVG size={22} idPrefix="ss-header-brand" />
              </div>
            )}
            <div className="truncate">
              <span className="font-black text-sm tracking-tight text-slate-900 dark:text-slate-100 uppercase">
                SchoolSoul OS
              </span>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold tracking-wider uppercase truncate">
                Universal Three-Sector Platform
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:inline-flex">
              <PWAInstallButton />
            </div>
            <Button
              variant="outline"
              size="sm"
              data-testid="header-signin-btn"
              onClick={() => onGoToAuth('LOGIN')}
              iconLeading={<Lock className="w-3.5 h-3.5" />}
              className="cursor-pointer font-bold text-xs"
            >
              Sign In
            </Button>
            <button
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* 2. Welcome & Three-Sector Selection Viewport */}
      <main className="grow flex items-center justify-center px-4 sm:px-6 py-8 sm:py-10">
        <div className="w-full max-w-6xl mx-auto space-y-8">
          {/* Welcome Headline */}
          <div className="max-w-3xl mx-auto text-center space-y-2.5">
            <h1
              data-testid="welcome-heading"
              className="text-2xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight leading-tight uppercase"
            >
              WELCOME TO SCHOOLSOUL OS
            </h1>
            <p className="text-sm sm:text-lg font-bold text-blue-700 dark:text-blue-400">
              Your institution. Your education sector. One powerful operating system.
            </p>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-2xl mx-auto leading-relaxed">
              Choose the education sector your institution operates. SchoolSoul OS will configure the right environment, tools and dashboards for your institution.
            </p>
          </div>

          {/* Exactly Three Clear Education Sector Selection Cards */}
          <section
            aria-label="Choose your education sector"
            className="grid grid-cols-1 md:grid-cols-3 gap-5"
          >
            {SECTOR_CARDS.map((card) => (
              <article
                key={card.sector}
                className={`flex flex-col justify-between bg-white dark:bg-slate-900 rounded-2xl border-2 p-5 sm:p-6 shadow-xs transition-all ${card.accentCard}`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                      {card.icon}
                    </div>
                    <span className={`px-2.5 py-1 rounded-md text-[10px] font-extrabold uppercase tracking-wider ${card.accentBadge}`}>
                      Dedicated System
                    </span>
                  </div>

                  <div>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white tracking-tight">
                      {card.title}
                    </h2>
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                      {card.audience}
                    </p>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {card.description}
                  </p>

                  <ul className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                    {card.bullets.map((b) => (
                      <li key={b} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-5 mt-5 border-t border-slate-100 dark:border-slate-800">
                  <Button
                    id={card.id}
                    data-testid={card.testId}
                    variant="primary"
                    size="lg"
                    onClick={() => handleSectorChoice(card.sector)}
                    iconTrailing={<ArrowRight className="w-4 h-4" />}
                    className={`w-full justify-center min-h-[48px] rounded-xl font-extrabold text-xs sm:text-sm cursor-pointer ${card.ctaStyle}`}
                  >
                    {card.ctaLabel}
                  </Button>
                </div>
              </article>
            ))}
          </section>

          {/* Clean Secondary Utility Actions */}
          <section className="max-w-4xl mx-auto pt-2">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
              <Button
                variant="primary"
                size="md"
                data-testid="first-screen-login-btn"
                onClick={() => onGoToAuth('LOGIN')}
                iconLeading={<Lock className="w-4 h-4" />}
                className="min-h-[44px] px-5 font-extrabold text-xs uppercase cursor-pointer"
              >
                Sign In
              </Button>

              <Button
                variant="secondary"
                size="md"
                data-testid="first-screen-join-btn"
                onClick={() => onGoToAuth('REGISTER')}
                iconLeading={<QrCode className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />}
                className="min-h-[44px] px-4 font-bold text-xs uppercase cursor-pointer"
              >
                Join Existing School
              </Button>

              <Button
                variant="outline"
                size="md"
                data-testid="first-screen-status-btn"
                onClick={() => setShowStatusModal(true)}
                iconLeading={<Search className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
                className="min-h-[44px] px-4 font-bold text-xs uppercase cursor-pointer"
              >
                Check Registration Status
              </Button>

              <Button
                variant="outline"
                size="md"
                data-testid="first-screen-verify-credential-btn"
                onClick={() => {
                  window.location.hash = '#credential-verify';
                }}
                iconLeading={<ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
                className="min-h-[44px] px-4 font-bold text-xs uppercase cursor-pointer"
              >
                Verify Credential
              </Button>

              <Button
                variant="outline"
                size="md"
                data-testid="first-screen-network-map-btn"
                onClick={() => setShowPublicDirectoryModal(true)}
                iconLeading={<Globe className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
                className="min-h-[44px] px-4 font-bold text-xs uppercase cursor-pointer"
              >
                Education Network &amp; Map
              </Button>

              <Button
                variant="outline"
                size="md"
                data-testid="first-screen-pricing-btn"
                onClick={() => setShowPricingModal(true)}
                iconLeading={<CreditCard className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
                className="min-h-[44px] px-4 font-bold text-xs uppercase cursor-pointer"
              >
                Pricing
              </Button>

              <Button
                variant="outline"
                size="md"
                data-testid="first-screen-payment-options-btn"
                onClick={() => setShowPaymentModal(true)}
                iconLeading={<Smartphone className="w-4 h-4 text-amber-600 dark:text-amber-400" />}
                className="min-h-[44px] px-4 font-bold text-xs uppercase cursor-pointer"
              >
                Payment Options
              </Button>

              <Button
                variant="outline"
                size="md"
                data-testid="first-screen-demo-btn"
                onClick={() => enterDemoMode('headteacher')}
                iconLeading={<Play className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
                className="min-h-[44px] px-4 font-bold text-xs uppercase cursor-pointer"
              >
                Explore Demo
              </Button>
            </div>
          </section>
        </div>
      </main>

      {/* 3. Attribution Footer */}
      <footer className="shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-4 px-4 text-center space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center justify-center gap-3 font-medium">
          <button onClick={() => onGoToAuth('LOGIN')} className="hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer">
            Sign In
          </button>
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <button onClick={() => onGoToAuth('REGISTER')} className="hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer">
            Join Existing School
          </button>
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <button onClick={() => setShowStatusModal(true)} className="hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer">
            Registration Status
          </button>
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <button onClick={() => setShowPricingModal(true)} className="hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer">
            Pricing Plans
          </button>
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <button onClick={() => setShowPaymentModal(true)} className="hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer">
            Payment Methods
          </button>
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <button onClick={() => setShowPublicDirectoryModal(true)} className="hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer">
            Public Network &amp; Map
          </button>
        </div>
        <p className="text-[11px] text-slate-400 dark:text-slate-500">
          SchoolSoul OS — Developed under VINEXSAH TECHNOLOGIES. All rights reserved.
        </p>
      </footer>

      {/* CHECK REGISTRATION STATUS MODAL */}
      {showStatusModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900 dark:text-white uppercase">
                Check Institution Registration
              </h3>
              <button
                onClick={() => setShowStatusModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleStatusLookup} className="space-y-3">
              <Input
                label="Registration Reference Code"
                placeholder="e.g., REG-2026-XXXXXX"
                value={statusRefInput}
                onChange={(e) => setStatusRefInput(e.target.value)}
                required
              />
              <Button type="submit" variant="primary" size="md" isLoading={statusLoading} className="w-full justify-center">
                Look Up Status
              </Button>
            </form>
            {statusError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{statusError}</span>
              </div>
            )}
            {statusData && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-2">
                <div className="flex items-center gap-2 font-black text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{statusData.schoolName}</span>
                </div>
                <p><span className="text-slate-500">Reference:</span> <strong className="font-mono">{statusData.registrationReference}</strong></p>
                <p><span className="text-slate-500">Sector:</span> <strong>{statusData.selectedSector}</strong></p>
                <p><span className="text-slate-500">Status:</span> <strong>{statusData.registrationStatus}</strong></p>
                <p><span className="text-slate-500">Verification:</span> <strong>{statusData.verificationStatus}</strong></p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PRICING MODAL */}
      {showPricingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-4xl p-6 sm:p-8 shadow-2xl relative my-8"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pricing-modal-title"
          >
            <button
              onClick={() => setShowPricingModal(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Close pricing modal"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-center max-w-xl mx-auto mb-6">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-bold uppercase tracking-wider mb-2">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Authoritative Institutional Plans</span>
              </div>
              <h2 id="pricing-modal-title" className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 uppercase tracking-tight">
                Simple, Transparent School Pricing
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
                Includes dedicated sector environment, offline-first vault, role dashboards, and curriculum updates.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 mt-4">
                <div className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl">
                  {DEFAULT_COUNTRY_PRICING_RULES.map((rule) => (
                    <button
                      key={rule.currency}
                      onClick={() => setSelectedCurrency(rule.currency)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        selectedCurrency === rule.currency
                          ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                          : 'hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {rule.currency}
                    </button>
                  ))}
                </div>

                <div className="inline-flex items-center gap-1 text-xs font-semibold bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl">
                  <button
                    onClick={() => setBillingCycle('Monthly')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      billingCycle === 'Monthly'
                        ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    onClick={() => setBillingCycle('Annual')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                      billingCycle === 'Annual'
                        ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    <span>Annual</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
              {DEFAULT_COMMERCIAL_PLANS.map((plan) => {
                let displayPrice = 0;
                const symbol = currentPricingRule.currencySymbol;
                if (selectedCurrency === 'USD') {
                  const base = plan.tier === 'Starter' ? 32 : plan.tier === 'Enterprise' ? 320 : 79;
                  displayPrice = billingCycle === 'Annual' ? base * 10 : base;
                } else if (selectedCurrency === 'UGX') {
                  const base = plan.monthlyBaseUGX;
                  displayPrice = billingCycle === 'Annual' ? plan.annualBaseUGX : base;
                } else {
                  const ratio = currentPricingRule.monthlyPrice / 295000;
                  const converted = Math.round((plan.monthlyBaseUGX * ratio) / 100) * 100;
                  displayPrice = billingCycle === 'Annual' ? converted * 10 : converted;
                }

                return (
                  <div
                    key={plan.id}
                    className={`rounded-2xl p-5 sm:p-6 flex flex-col justify-between border transition-all ${
                      plan.isPopular
                        ? 'border-blue-500 bg-blue-50/20 dark:bg-blue-950/20 shadow-lg ring-2 ring-blue-500/20'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60'
                    }`}
                  >
                    <div>
                      <h3 className="text-lg font-black text-slate-900 dark:text-slate-100 uppercase tracking-tight">
                        {plan.name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{plan.tagline}</p>

                      <div className="mt-4 mb-4">
                        <div className="flex items-baseline gap-1">
                          <span className="text-xs font-bold text-slate-500 dark:text-slate-400">{symbol}</span>
                          <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
                            {displayPrice.toLocaleString()}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                            /{billingCycle === 'Annual' ? 'year' : 'month'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                          Up to {plan.entitlements.maxStudents.toLocaleString()} learners · {plan.entitlements.maxStaff} staff
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <Button
                        variant={plan.isPopular ? 'primary' : 'secondary'}
                        size="md"
                        className="w-full justify-center text-xs font-extrabold uppercase min-h-[44px] cursor-pointer"
                        onClick={() => {
                          setShowPricingModal(false);
                          handleSectorChoice('SECONDARY');
                        }}
                      >
                        Choose Sector & Register
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
              <p>Multi-campus diocese or university enterprise quotes: enterprise@vinexsah.com.</p>
              <Button variant="outline" size="sm" onClick={() => setShowPricingModal(false)} className="cursor-pointer">
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* PAYMENT OPTIONS MODAL */}
      {showPaymentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-3xl p-6 sm:p-8 shadow-2xl relative my-8"
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-modal-title"
          >
            <button
              onClick={() => setShowPaymentModal(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Close payment options modal"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-center max-w-xl mx-auto mb-6">
              <h2 id="payment-modal-title" className="text-2xl font-black text-slate-900 dark:text-slate-100 uppercase tracking-tight">
                SchoolSoul OS Payment Methods
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
                MTN Mobile Money, Airtel Money, Pesapal (Visa/MC), and verified Bank Transfer.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-amber-300/80 dark:border-amber-700/60 bg-amber-50/40 dark:bg-amber-950/20 space-y-2">
                <h4 className="font-extrabold text-sm text-slate-900 dark:text-slate-100">MTN Mobile Money (*165#)</h4>
                <p className="text-xs text-slate-600 dark:text-slate-400">Direct USSD push with webhook reconciliation.</p>
              </div>
              <div className="p-4 rounded-xl border border-rose-300/80 dark:border-rose-700/60 bg-rose-50/40 dark:bg-rose-950/20 space-y-2">
                <h4 className="font-extrabold text-sm text-slate-900 dark:text-slate-100">Airtel Money (*185#)</h4>
                <p className="text-xs text-slate-600 dark:text-slate-400">Automated regional mobile money collection.</p>
              </div>
              <div className="p-4 rounded-xl border border-blue-300/80 dark:border-blue-700/60 bg-blue-50/40 dark:bg-blue-950/20 space-y-2">
                <h4 className="font-extrabold text-sm text-slate-900 dark:text-slate-100">Pesapal (Visa · MC · Amex)</h4>
                <p className="text-xs text-slate-600 dark:text-slate-400">Regional cards and wallets with IPN confirmation.</p>
              </div>
              <div className="p-4 rounded-xl border border-emerald-300/80 dark:border-emerald-700/60 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2">
                <h4 className="font-extrabold text-sm text-slate-900 dark:text-slate-100">Bank Deposit / EFT</h4>
                <p className="text-xs text-slate-600 dark:text-slate-400">Slip reference with admin verification audit.</p>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <Button
                variant="primary"
                size="md"
                onClick={() => {
                  setShowPaymentModal(false);
                  setShowPaymentPreviewModal(true);
                }}
                iconLeading={<Smartphone className="w-4 h-4" />}
                className="cursor-pointer font-bold text-xs uppercase"
              >
                Launch Payment Selector
              </Button>
              <Button variant="outline" size="sm" onClick={() => setShowPaymentModal(false)} className="cursor-pointer">
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {showPaymentPreviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl p-6 shadow-2xl relative my-8">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-black text-slate-900 dark:text-slate-100 uppercase">
                Universal Payment Selector
              </h3>
              <button
                onClick={() => setShowPaymentPreviewModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <UniversalPaymentSelector
              item={previewPaymentItem}
              initialMethod="MTN_MOMO"
              onSuccess={(receipt) => {
                setPaymentReceiptNotice({
                  receiptNumber: receipt.receiptNumber,
                  paymentMethod: receipt.paymentMethod,
                });
                setShowPaymentPreviewModal(false);
              }}
              onCancel={() => setShowPaymentPreviewModal(false)}
            />
          </div>
        </div>
      )}

      {paymentReceiptNotice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-emerald-500/40 rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold text-sm">
              <Check className="w-5 h-5" />
              <span>Payment Receipt Generated</span>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <p><span className="font-bold">Receipt No:</span> {paymentReceiptNotice.receiptNumber}</p>
              <p><span className="font-bold">Method:</span> {paymentReceiptNotice.paymentMethod}</p>
            </div>
            <div className="flex justify-end">
              <Button variant="primary" size="sm" onClick={() => setPaymentReceiptNotice(null)}>
                Done
              </Button>
            </div>
          </div>
        </div>
      )}

      <TrialActivationModal
        isOpen={isTrialModalOpen}
        onClose={closeTrialModal}
        onGoToRegisterSchool={() => handleSectorChoice('SECONDARY')}
      />

      <PublicEcosystemDirectoryModal
        isOpen={showPublicDirectoryModal}
        onClose={() => setShowPublicDirectoryModal(false)}
      />
    </div>
  );
};
