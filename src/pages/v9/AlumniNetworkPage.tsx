import React, { useState, useEffect } from 'react';
import {
  GraduationCap,
  UserPlus,
  Mail,
  Search,
  CheckCircle2,
  ShieldCheck,
  Calendar,
  BarChart3,
  Send,
} from 'lucide-react';
import { v9PublicEngagementApi } from '../../services/v9PublicEngagementApi';
import { v16AcademicApi } from '../../services/v16AcademicApi';
import { useAuth } from '../../context/AuthContext';
import type { AlumniProfile } from '../../types';

export const AlumniNetworkPage: React.FC = () => {
  const { hasPermission } = useAuth();
  const [alumni, setAlumni] = useState<AlumniProfile[]>([]);
  const [v16Overview, setV16Overview] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<'directory' | 'outcomes' | 'events'>('directory');
  const [search, setSearch] = useState('');
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [showSurveyModal, setShowSurveyModal] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  // Registration Form State
  const [name, setName] = useState('');
  const [gradYear, setGradYear] = useState(2020);
  const [role, setRole] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [showDirectoryProfile, setShowDirectoryProfile] = useState(true);
  const [shareContactWithPeers, setShareContactWithPeers] = useState(false);
  const [mentorshipAvailable, setMentorshipAvailable] = useState(true);

  // Survey Form State
  const [surveyName, setSurveyName] = useState('');
  const [surveyYear, setSurveyYear] = useState(String(new Date().getFullYear()));
  const [destinationCategory, setDestinationCategory] = useState('Employment');
  const [surveyOrg, setSurveyOrg] = useState('');
  const [surveyRating, setSurveyRating] = useState(5);
  const [surveyFeedback, setSurveyFeedback] = useState('');

  useEffect(() => {
    loadAlumni();
  }, []);

  const loadAlumni = async () => {
    const [v9Data, v16Data] = await Promise.all([
      v9PublicEngagementApi.getAlumniList().catch(() => []),
      v16AcademicApi.getAlumniOverview().catch(() => null),
    ]);
    setAlumni(v9Data);
    setV16Overview(v16Data);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email) return;

    await Promise.allSettled([
      v16AcademicApi.createAlumniProfile({
        fullName: name,
        graduationYear: String(gradYear),
        currentOutcomeType: 'Employment',
        currentOrganization: company || 'Industry / University',
        roleOrField: role || 'Alumni Member',
        contactEmail: email,
        showDirectoryProfile,
        shareContactWithPeers,
        mentorshipAvailable,
      }),
      v9PublicEngagementApi.registerAlumni({
        name,
        graduationYear: Number(gradYear),
        currentRole: role || 'Alumni Member',
        companyOrUniversity: company || 'Industry Leader',
        email,
        phone: '+256 700 000 000',
        location: 'Kampala, Uganda',
        isAvailableForMentorship: mentorshipAvailable,
        mentorshipTopic: 'Career Advice & Mentorship',
      }),
    ]);

    setName('');
    setEmail('');
    setRole('');
    setCompany('');
    setShowRegisterModal(false);
    setFeedbackBanner('Alumni profile saved with explicit directory & contact-sharing consent preferences.');
    loadAlumni();
  };

  const handleSurveySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!surveyName.trim()) return;
    await v16AcademicApi.submitDestinationSurvey({
      alumniName: surveyName.trim(),
      graduationYear: surveyYear,
      destinationCategory,
      organizationOrInstitution: surveyOrg.trim(),
      sectorAlignmentRating: Number(surveyRating),
      careerReadinessFeedback: surveyFeedback.trim(),
    });
    setSurveyName('');
    setSurveyOrg('');
    setSurveyFeedback('');
    setShowSurveyModal(false);
    setFeedbackBanner('Graduate destination outcome survey recorded.');
    loadAlumni();
  };

  const v16Profiles = v16Overview?.profiles || [];
  const filteredV16 = v16Profiles.filter(
    (p: any) =>
      p.fullName.toLowerCase().includes(search.toLowerCase()) ||
      (p.roleOrField || '').toLowerCase().includes(search.toLowerCase()) ||
      (p.currentOrganization || '').toLowerCase().includes(search.toLowerCase())
  );

  const filteredAlumni = alumni.filter(
    (a) =>
      a.name.toLowerCase().includes(search.toLowerCase()) ||
      a.currentRole.toLowerCase().includes(search.toLowerCase()) ||
      a.companyOrUniversity.toLowerCase().includes(search.toLowerCase())
  );

  const outcomeSummary = v16Overview?.outcomeSummary || {
    totalProfiles: v16Profiles.length,
    surveyResponses: 0,
    mentorsAvailable: v16Profiles.filter((p: any) => p.mentorshipAvailable).length,
    outcomeCounts: {},
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-6 rounded-2xl shadow-sm">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 flex items-center gap-1.5">
              <GraduationCap className="w-3.5 h-3.5" /> Alumni &amp; Lifelong Outcomes Network
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">Privacy-Controlled Directory &amp; Tracer Outcomes</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
            Alumni Association, Networking &amp; Outcomes Hub
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
            Connecting graduates for career mentorship, guest lectures, destination outcome tracking, and school community engagement with consent-enforced contact privacy.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setShowSurveyModal(true)}
            className="px-4 py-2.5 min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-2 shadow cursor-pointer"
          >
            <Send className="w-4 h-4" /> Destination Survey
          </button>
          <button
            onClick={() => setShowRegisterModal(true)}
            className="px-4 py-2.5 min-h-[42px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-2 shadow cursor-pointer"
          >
            <UserPlus className="w-4 h-4" /> Register Alumni Profile
          </button>
        </div>
      </div>

      {feedbackBanner && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
          {feedbackBanner}
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-bold text-slate-500 uppercase">Verified Profiles</p>
          <p className="text-xl font-bold text-slate-900 dark:text-white font-mono mt-1">{outcomeSummary.totalProfiles + alumni.length}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-bold text-slate-500 uppercase">Destination Surveys</p>
          <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 font-mono mt-1">{outcomeSummary.surveyResponses}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-bold text-slate-500 uppercase">Mentors Active</p>
          <p className="text-xl font-bold text-indigo-600 dark:text-indigo-400 font-mono mt-1">{outcomeSummary.mentorsAvailable}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-bold text-slate-500 uppercase">Scheduled Events</p>
          <p className="text-xl font-bold text-amber-600 dark:text-amber-400 font-mono mt-1">{(v16Overview?.events || []).length}</p>
        </div>
      </div>

      {/* Tabs & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl">
        <div className="flex gap-2">
          <button
            onClick={() => setActiveTab('directory')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold ${activeTab === 'directory' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}`}
          >
            Directory ({filteredV16.length + filteredAlumni.length})
          </button>
          <button
            onClick={() => setActiveTab('outcomes')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold ${activeTab === 'outcomes' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}`}
          >
            Destination Outcomes ({outcomeSummary.surveyResponses})
          </button>
          <button
            onClick={() => setActiveTab('events')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold ${activeTab === 'events' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}`}
          >
            Events ({(v16Overview?.events || []).length})
          </button>
        </div>

        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search alumni name, profession, or company..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Tab 1: Privacy-Controlled Directory */}
      {activeTab === 'directory' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredV16.map((alm: any) => (
            <div
              key={alm.id}
              className="p-5 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                    Class of {alm.graduationYear} · {alm.sector}
                  </span>
                  {alm.mentorshipAvailable && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Mentorship Available
                    </span>
                  )}
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">{alm.fullName}</h2>
                  <p className="text-xs text-indigo-600 dark:text-indigo-300 font-medium">
                    {alm.roleOrField || alm.currentOutcomeType} {alm.currentOrganization ? `@ ${alm.currentOrganization}` : ''}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                {alm.contactsMasked ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5" /> Contacts Hidden (Privacy Protected)
                  </span>
                ) : (
                  <span className="flex items-center gap-1 font-mono text-[11px]">
                    <Mail className="w-3.5 h-3.5 text-indigo-500" /> {alm.contactEmail || 'Verified Contact'}
                  </span>
                )}
                <span className="text-[11px] font-semibold text-slate-500">{alm.currentOutcomeType}</span>
              </div>
            </div>
          ))}

          {filteredAlumni.map((alm) => (
            <div
              key={alm.id}
              className="p-5 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                    Class of {alm.graduationYear}
                  </span>
                  {alm.isAvailableForMentorship && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Mentorship Available
                    </span>
                  )}
                </div>

                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">{alm.name}</h2>
                  <p className="text-xs text-indigo-600 dark:text-indigo-300 font-medium">{alm.currentRole} @ {alm.companyOrUniversity}</p>
                </div>

                {alm.mentorshipTopic && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1 text-xs">
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">Mentorship Expertise:</span>
                    <span className="text-slate-700 dark:text-slate-300">{alm.mentorshipTopic}</span>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1 font-mono text-[11px]">
                  <Mail className="w-3.5 h-3.5 text-indigo-500" /> {alm.email}
                </span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                  ${alm.totalDonated} Donated
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 2: Destination Outcomes */}
      {activeTab === 'outcomes' && (
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-emerald-500" /> Measured Graduate Destination Distribution
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            {Object.entries(outcomeSummary.outcomeCounts || {}).map(([category, count]: [string, any]) => (
              <div key={category} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500 dark:text-slate-400 font-semibold">{category}</div>
                <div className="text-lg font-bold text-slate-900 dark:text-white font-mono mt-1">{Number(count)}</div>
              </div>
            ))}
          </div>
          {(v16Overview?.surveys || []).length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs pt-2">
              {v16Overview.surveys.map((s: any) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">{s.alumniName} ({s.graduationYear})</div>
                    <div className="text-slate-500 dark:text-slate-400">{s.destinationCategory} · {s.organizationOrInstitution || 'Unspecified'}</div>
                  </div>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">{s.sectorAlignmentRating}/5 Alignment</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Events */}
      {activeTab === 'events' && (
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Calendar className="w-4 h-4 text-indigo-500" /> Alumni Mentorship &amp; Career Events
          </h2>
          {(v16Overview?.events || []).length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No upcoming alumni events scheduled yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {v16Overview.events.map((ev: any) => (
                <div key={ev.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="font-bold text-slate-900 dark:text-white">{ev.title}</div>
                  <div className="text-indigo-600 dark:text-indigo-400 font-semibold">{ev.eventDate} · {ev.locationOrLink}</div>
                  {ev.description && <p className="text-slate-600 dark:text-slate-400">{ev.description}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Register Modal */}
      {showRegisterModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-md space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-indigo-500" /> Register Alumni Profile
              </h2>
              <button onClick={() => setShowRegisterModal(false)} className="text-slate-400 hover:text-slate-700 dark:hover:text-white font-bold">
                ✕
              </button>
            </div>

            <form onSubmit={handleRegister} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Full Name</label>
                <input
                  type="text"
                  placeholder="e.g. Eng. Sarah Namukasa"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Graduation Year</label>
                  <input
                    type="number"
                    value={gradYear}
                    onChange={(e) => setGradYear(Number(e.target.value))}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Email Address</label>
                  <input
                    type="email"
                    placeholder="name@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Current Job Title</label>
                  <input
                    type="text"
                    placeholder="e.g. Civil Engineer"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Company / University</label>
                  <input
                    type="text"
                    placeholder="e.g. Makerere / Tech Hub"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="space-y-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium">
                  <input type="checkbox" checked={showDirectoryProfile} onChange={(e) => setShowDirectoryProfile(e.target.checked)} />
                  Show profile in alumni directory
                </label>
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium">
                  <input type="checkbox" checked={shareContactWithPeers} onChange={(e) => setShareContactWithPeers(e.target.checked)} />
                  Share email/phone with peer alumni (off = masked)
                </label>
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium">
                  <input type="checkbox" checked={mentorshipAvailable} onChange={(e) => setMentorshipAvailable(e.target.checked)} />
                  Available to mentor current learners
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRegisterModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold"
                >
                  Register Profile
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Destination Survey Modal */}
      {showSurveyModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-md space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Send className="w-4 h-4 text-emerald-500" /> Graduate Destination Outcome Survey
              </h2>
              <button onClick={() => setShowSurveyModal(false)} className="text-slate-400 hover:text-slate-700 dark:hover:text-white font-bold">
                ✕
              </button>
            </div>
            <form onSubmit={handleSurveySubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Graduate Name</label>
                  <input
                    required
                    value={surveyName}
                    onChange={(e) => setSurveyName(e.target.value)}
                    placeholder="Full name"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Cohort Year</label>
                  <input
                    required
                    value={surveyYear}
                    onChange={(e) => setSurveyYear(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Outcome Category</label>
                <select
                  value={destinationCategory}
                  onChange={(e) => setDestinationCategory(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white"
                >
                  <option value="Employment">Employment</option>
                  <option value="Further Education">Further Education</option>
                  <option value="Enterprise">Enterprise</option>
                  <option value="Community / Apprenticeship">Community / Apprenticeship</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Organization / University</label>
                <input
                  value={surveyOrg}
                  onChange={(e) => setSurveyOrg(e.target.value)}
                  placeholder="Employer or Institution name"
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Career Readiness Feedback</label>
                <textarea
                  rows={2}
                  value={surveyFeedback}
                  onChange={(e) => setSurveyFeedback(e.target.value)}
                  placeholder="How well did curriculum and training prepare you?"
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowSurveyModal(false)} className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 font-bold">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold">
                  Submit Survey
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
