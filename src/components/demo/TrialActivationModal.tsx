import React, { useState } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  Building2,
  Mail,
  Phone,
  User,
  Users,
  Globe2,
  ArrowRight,
  Sparkles,
  Zap,
  Lock,
  X,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../ui/Button';
import { SchoolSoulMarkSVG } from '../common/SchoolSoulLogo';
import { useToast } from '../../context/ToastContext';

interface TrialActivationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGoToRegisterSchool?: () => void;
}

export const TrialActivationModal: React.FC<TrialActivationModalProps> = ({
  isOpen,
  onClose,
  onGoToRegisterSchool,
}) => {
  const { showSuccess } = useToast();

  const [schoolName, setSchoolName] = useState('St. Jude International Academy');
  const [adminName, setAdminName] = useState('Dr. Sarah Namubiru');
  const [email, setEmail] = useState('headteacher@stjude.academy.ug');
  const [phone, setPhone] = useState('+256 772 100 200');
  const [country, setCountry] = useState('Uganda');
  const [studentTier, setStudentTier] = useState('500 - 1,000 Students');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activatedSuccess, setActivatedSuccess] = useState(false);

  const handleActivateTrial = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    setTimeout(() => {
      setIsSubmitting(false);
      setActivatedSuccess(true);
      showSuccess(`Trial provisioned for ${schoolName}! 30 days active.`);
    }, 800);
  };

  const resetAndClose = () => {
    setActivatedSuccess(false);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={resetAndClose}
      title="Start Your 30-Day Free Institutional Trial"
      maxWidth="2xl"
      id="trial-activation-modal"
    >
      <div className="space-y-6 text-slate-900 dark:text-slate-100">
        {/* Brand Kicker */}
        <div className="flex items-center gap-3 p-4 rounded-2xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/60">
          <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center shrink-0 shadow-sm">
            <SchoolSoulMarkSVG size={22} idPrefix="trial-modal-brand" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-sm text-slate-900 dark:text-slate-50 uppercase tracking-tight">
                SchoolSoul OS
              </span>
              <span className="text-slate-400">·</span>
              <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                Institutional Trial
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              30 days unrestricted access to all modules with zero setup fees or payment cards required.
            </p>
          </div>
        </div>

        {activatedSuccess ? (
          <div className="p-6 text-center space-y-4 bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 rounded-2xl">
            <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900 dark:text-slate-50">
                Institutional Trial Activated!
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-md mx-auto">
                <span className="font-bold text-slate-900 dark:text-slate-100">{schoolName}</span> has been
                provisioned with a full 30-day operating license. An activation receipt and offline setup keys
                have been generated.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 max-w-sm mx-auto text-left text-xs bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Expires</span>
                <span className="font-semibold">30 Days from today</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Capacity</span>
                <span className="font-semibold">{studentTier}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Administrator</span>
                <span className="font-semibold">{adminName}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Payment Rails</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">MTN / Airtel / Pesapal</span>
              </div>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row gap-2 justify-center">
              <Button
                variant="primary"
                onClick={resetAndClose}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-2.5 rounded-xl"
              >
                Enter Active School Workspace
              </Button>
              {onGoToRegisterSchool && (
                <Button
                  variant="outline"
                  onClick={() => {
                    resetAndClose();
                    onGoToRegisterSchool();
                  }}
                  className="font-bold px-6 py-2.5 rounded-xl"
                >
                  Configure Advanced School Settings
                </Button>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleActivateTrial} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  School Name <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={schoolName}
                    onChange={(e) => setSchoolName(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="e.g. St. Jude International Academy"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Country / Regional Curriculum <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Globe2 className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="Uganda">Uganda (UNEB / NCDC CBC Lower Secondary)</option>
                    <option value="Kenya">Kenya (KNEC / CBC Junior & Senior Secondary)</option>
                    <option value="Tanzania">Tanzania (NECTA National Curriculum)</option>
                    <option value="Rwanda">Rwanda (REB Competence-Based Curriculum)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Headteacher / Admin Name <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="e.g. Dr. Sarah Namubiru"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Official Email Address <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="admin@school.ac.ug"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Telephone (MoMo / SMS alerts) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="+256 772 100 200"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Estimated Student Enrollment
                </label>
                <div className="relative">
                  <Users className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                  <select
                    value={studentTier}
                    onChange={(e) => setStudentTier(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="Under 250 Students">Under 250 Students (Small / Startup)</option>
                    <option value="250 - 500 Students">250 - 500 Students (Medium)</option>
                    <option value="500 - 1,000 Students">500 - 1,000 Students (Standard)</option>
                    <option value="1,000 - 2,500 Students">1,000 - 2,500 Students (Large Campus)</option>
                    <option value="2,500+ Students">2,500+ Students (Multi-Campus Institution)</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Feature Highlights Unboxed */}
            <div className="p-3.5 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-bold text-slate-900 dark:text-slate-100 block">
                Included in Your 30-Day Institutional Trial:
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>100% Offline-First Local LAN mesh</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>MTN, Airtel & Pesapal fee integration</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>CBC Formative Gradebook & Report Cards</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Universal QR enrollment & School Door</span>
                </div>
              </div>
            </div>

            {/* CTAs */}
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800">
              {onGoToRegisterSchool ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToRegisterSchool();
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                >
                  Or run full setup wizard →
                </button>
              ) : (
                <span className="text-[11px] text-slate-400">Cancel anytime. No lock-in.</span>
              )}

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <Button variant="outline" size="sm" type="button" onClick={onClose} className="w-1/2 sm:w-auto">
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  type="submit"
                  disabled={isSubmitting}
                  iconTrailing={<ArrowRight className="w-4 h-4" />}
                  className="w-1/2 sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-5 py-2.5 rounded-xl shadow-md shadow-emerald-600/20"
                >
                  {isSubmitting ? 'Provisioning...' : 'START YOUR FREE TRIAL'}
                </Button>
              </div>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
};
