import React, { useEffect, useState } from 'react';
import {
  Globe,
  Building2,
  ShieldCheck,
  Handshake,
  MessageSquare,
  Users,
  Search,
  Lock,
  CheckCircle2,
  AlertTriangle,
  MapPin,
  Send,
  Plus,
} from 'lucide-react';
import {
  fetchNetworkDiscovery,
  updateNetworkProfile,
  registerPartnerProfile,
  verifyPartnerProfile,
  sendPartnershipInvitation,
  respondPartnershipInvitation,
  createCollaborationSpace,
  postCollaborationActivity,
  moderateCollaborationActivity,
  dispatchNetworkMessage,
  readOfflineCache,
} from '../../services/v18EcosystemApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export const EducationNetworkPage: React.FC = () => {
  const { schoolProfile } = useAuth();
  const { showToast } = useToast();
  const addToast = (title: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => showToast({ type, title });
  const [activeTab, setActiveTab] = useState<'DISCOVERY' | 'PROFILE' | 'PARTNERS' | 'INVITATIONS' | 'COLLAB' | 'COMMS'>('DISCOVERY');
  const [loading, setLoading] = useState(true);
  const [offlineNote, setOfflineNote] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sectorFilter, setSectorFilter] = useState('');
  const [data, setData] = useState<any>({
    ownProfile: null,
    institutions: [],
    partners: [],
    invitations: [],
    collaborationSpaces: [],
    collaborationActivities: [],
    messages: [],
  });

  // Profile Visibility Editor state
  const [profileVisibility, setProfileVisibility] = useState<'public' | 'network' | 'private'>('network');
  const [summary, setSummary] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [discoverableMap, setDiscoverableMap] = useState(false);
  const [coordLat, setCoordLat] = useState('');
  const [coordLng, setCoordLng] = useState('');

  // Partner form
  const [partnerName, setPartnerName] = useState('');
  const [partnerCategory, setPartnerCategory] = useState('Employer');
  const [partnerSummary, setPartnerSummary] = useState('');

  // Invitation form
  const [inviteTargetName, setInviteTargetName] = useState('');
  const [inviteObjectives, setInviteObjectives] = useState('');
  const [inviteType, setInviteType] = useState('Joint Academic & STEM Exchange');

  // Collaboration Space form
  const [spaceTitle, setSpaceTitle] = useState('');
  const [spaceType, setSpaceType] = useState('STEM Exhibition');
  const [activitySpaceId, setActivitySpaceId] = useState('');
  const [activityTitle, setActivityTitle] = useState('');
  const [activityContent, setActivityContent] = useState('');

  // Comms form
  const [msgTarget, setMsgTarget] = useState('');
  const [msgChannel, setMsgChannel] = useState('IN_APP_NETWORK');
  const [msgSubject, setMsgSubject] = useState('');
  const [msgBody, setMsgBody] = useState('');

  const loadData = async () => {
    setLoading(true);
    setOfflineNote('');
    try {
      const res = await fetchNetworkDiscovery({ q: searchQuery, sector: sectorFilter });
      setData(res);
      if (res.ownProfile) {
        setProfileVisibility(res.ownProfile.profileVisibility || 'network');
        setSummary(res.ownProfile.summary || '');
        setContactEmail(res.ownProfile.publicContactEmail || '');
        setWebsite(res.ownProfile.publicWebsite || '');
        setDiscoverableMap(Boolean(res.ownProfile.discoverableOnPublicMap));
        if (res.ownProfile.verifiedCoordinates) {
          setCoordLat(String(res.ownProfile.verifiedCoordinates.lat));
          setCoordLng(String(res.ownProfile.verifiedCoordinates.lng));
        }
      }
      if (res.collaborationSpaces?.length && !activitySpaceId) {
        setActivitySpaceId(res.collaborationSpaces[0].id);
      }
    } catch {
      const cached = readOfflineCache('network_discovery');
      if (cached) {
        setData(cached.payload);
        setOfflineNote(`Offline cache loaded (${new Date(cached.savedAt).toLocaleString()}). Write actions require live server confirmation.`);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [sectorFilter]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const parsedCoords =
        coordLat.trim() && coordLng.trim() && !Number.isNaN(Number(coordLat)) && !Number.isNaN(Number(coordLng))
          ? { lat: Number(coordLat), lng: Number(coordLng), verifiedSource: 'Institution Geo Input' }
          : null;
      await updateNetworkProfile({
        summary,
        profileVisibility,
        publicContactEmail: contactEmail,
        publicWebsite: website,
        discoverableOnPublicMap: discoverableMap,
        verifiedCoordinates: parsedCoords,
        fieldVisibility: {
          contact: profileVisibility,
          summary: profileVisibility === 'private' ? 'private' : 'public',
          programmes: 'public',
          enrollmentStats: 'private',
          coordinates: discoverableMap && parsedCoords ? 'public' : 'private',
        },
      });
      addToast('Network profile & field visibility updated cleanly.', 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleRegisterPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await registerPartnerProfile({ partnerName, category: partnerCategory, summary: partnerSummary });
      setPartnerName('');
      setPartnerSummary('');
      addToast('Partner registered with PENDING verification status.', 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleVerifyPartner = async (id: string, decision: 'VERIFIED' | 'SUSPENDED') => {
    try {
      await verifyPartnerProfile(id, decision, `Reviewed via Network Hub`);
      addToast(`Partner verification updated to ${decision}.`, 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await sendPartnershipInvitation({ targetName: inviteTargetName, partnershipType: inviteType, objectives: inviteObjectives });
      setInviteTargetName('');
      setInviteObjectives('');
      addToast('Partnership invitation sent.', 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleInviteAction = async (id: string, action: 'ACCEPT' | 'REJECT' | 'WITHDRAW' | 'END') => {
    try {
      await respondPartnershipInvitation(id, action);
      addToast(`Partnership updated (${action}).`, 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleCreateSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await createCollaborationSpace({ title: spaceTitle, collaborationType: spaceType });
      setSpaceTitle('');
      if (res.space?.id) setActivitySpaceId(res.space.id);
      addToast('Moderated inter-school collaboration space created.', 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handlePostActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activitySpaceId) return;
    try {
      await postCollaborationActivity(activitySpaceId, activityTitle, activityContent);
      setActivityTitle('');
      setActivityContent('');
      addToast('Collaboration activity posted.', 'success');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleDispatchMsg = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await dispatchNetworkMessage({
        recipientTarget: msgTarget,
        channel: msgChannel,
        subject: msgSubject,
        body: msgBody,
      });
      setMsgSubject('');
      setMsgBody('');
      addToast(`Message status: ${res.messageRecord.deliveryStatus}`, 'info');
      loadData();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const tabs = [
    { id: 'DISCOVERY', label: 'Network Discovery', icon: Globe },
    { id: 'PROFILE', label: 'Visibility & Map', icon: Lock },
    { id: 'PARTNERS', label: 'Verified Partners', icon: ShieldCheck },
    { id: 'INVITATIONS', label: 'Partnerships', icon: Handshake },
    { id: 'COLLAB', label: 'Inter-School Collab', icon: Users },
    { id: 'COMMS', label: 'Comms Dispatch', icon: MessageSquare },
  ] as const;

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <Globe className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            SchoolSoul Education Network & Partnerships
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Connected institution discovery, field-level visibility privacy, verified partners, and safeguarded collaboration ({schoolProfile?.schoolName || 'Active Institution'}).
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs tabular-nums">
          <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-semibold text-slate-700 dark:text-slate-300">
            Institutions: {data.institutions.length}
          </div>
          <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-semibold text-slate-700 dark:text-slate-300">
            Partners: {data.partners.length}
          </div>
        </div>
      </header>

      {offlineNote && (
        <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
          {offlineNote}
        </div>
      )}

      <nav className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3" aria-label="Network modules">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer border ${
                active
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </nav>

      {loading ? (
        <div className="p-8 text-center text-sm text-slate-500">Loading Education Network workspace...</div>
      ) : (
        <>
          {activeTab === 'DISCOVERY' && (
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search institutions or countries across the network..."
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <select
                  value={sectorFilter}
                  onChange={(e) => setSectorFilter(e.target.value)}
                  className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="">All Education Sectors</option>
                  <option value="PRIMARY">Primary & Nursery</option>
                  <option value="SECONDARY">Secondary</option>
                  <option value="HIGHER_EDUCATION">Higher Ed & TVET</option>
                </select>
                <button
                  type="button"
                  onClick={loadData}
                  className="min-h-[44px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  Filter Network
                </button>
              </div>

              {data.institutions.length === 0 ? (
                <div className="p-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
                  No discoverable institutions matched your criteria.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {data.institutions.map((inst: any) => (
                    <article
                      key={inst.id}
                      className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-bold text-sm text-slate-900 dark:text-white">{inst.institutionName}</h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {inst.operatingSector} · {inst.country}
                          </p>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                            inst.verificationStatus === 'VERIFIED'
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {inst.verificationStatus}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{inst.summary}</p>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                        <span>Visibility: {inst.profileVisibility}</span>
                        {inst.verifiedCoordinates && (
                          <span className="flex items-center gap-1 text-blue-600 dark:text-blue-400">
                            <MapPin className="w-3 h-3" /> Verified Map Pin
                          </span>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {activeTab === 'PROFILE' && (
            <form
              onSubmit={handleSaveProfile}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 max-w-3xl"
            >
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-blue-600" />
                Institutional Profile Visibility & Public Discovery Map Consent
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Verification badges are authority-issued only and cannot be self-claimed. Private student records, marks, and fee ledgers are never exposed on the network.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Profile Visibility</label>
                  <select
                    value={profileVisibility}
                    onChange={(e) => setProfileVisibility(e.target.value as any)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="private">Private (Hidden from Discovery)</option>
                    <option value="network">Network Only (Authenticated Institutions)</option>
                    <option value="public">Public (Visible on Public Directory)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Public Contact Email</label>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="admissions@institution.edu"
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Institutional Summary</label>
                <textarea
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 min-h-[44px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={discoverableMap}
                    onChange={(e) => setDiscoverableMap(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  Enable Public Map Pin
                </label>
                <input
                  type="text"
                  value={coordLat}
                  onChange={(e) => setCoordLat(e.target.value)}
                  placeholder="Verified Latitude (e.g. 0.3476)"
                  className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                />
                <input
                  type="text"
                  value={coordLng}
                  onChange={(e) => setCoordLng(e.target.value)}
                  placeholder="Verified Longitude (e.g. 32.5825)"
                  className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
              >
                Save Network Profile & Privacy Settings
              </button>
            </form>
          )}

          {activeTab === 'PARTNERS' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <form
                onSubmit={handleRegisterPartner}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 h-fit"
              >
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Plus className="w-4 h-4 text-blue-600" /> Register Ecosystem Partner
                </h2>
                <input
                  type="text"
                  required
                  value={partnerName}
                  onChange={(e) => setPartnerName(e.target.value)}
                  placeholder="Organization / Employer / NGO Name"
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <select
                  value={partnerCategory}
                  onChange={(e) => setPartnerCategory(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                >
                  {['School', 'University', 'TVET', 'Employer', 'NGO', 'Donor', 'Sponsor', 'Research Institute', 'EdTech Partner'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <textarea
                  rows={3}
                  value={partnerSummary}
                  onChange={(e) => setPartnerSummary(e.target.value)}
                  placeholder="Mandate, collaboration focus, and support areas"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <button type="submit" className="w-full min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
                  Submit for Authority Verification
                </button>
              </form>

              <div className="lg:col-span-2 space-y-3">
                {data.partners.length === 0 ? (
                  <div className="p-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                    No verified or pending ecosystem partners recorded yet.
                  </div>
                ) : (
                  data.partners.map((pt: any) => (
                    <div
                      key={pt.id}
                      className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">{pt.partnerName}</span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {pt.category}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                              pt.verificationStatus === 'VERIFIED'
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200'
                                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200'
                            }`}
                          >
                            {pt.verificationStatus}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">{pt.summary}</p>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        {pt.verificationStatus !== 'VERIFIED' && (
                          <button
                            type="button"
                            onClick={() => handleVerifyPartner(pt.id, 'VERIFIED')}
                            className="min-h-[44px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            Verify Badge
                          </button>
                        )}
                        {pt.verificationStatus === 'VERIFIED' && (
                          <button
                            type="button"
                            onClick={() => handleVerifyPartner(pt.id, 'SUSPENDED')}
                            className="min-h-[44px] px-3 py-1.5 rounded-lg border border-rose-300 text-rose-700 dark:text-rose-300 text-xs font-semibold cursor-pointer"
                          >
                            Suspend
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'INVITATIONS' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <form
                onSubmit={handleSendInvite}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 h-fit"
              >
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Send Partnership Invitation</h2>
                <input
                  type="text"
                  required
                  value={inviteTargetName}
                  onChange={(e) => setInviteTargetName(e.target.value)}
                  placeholder="Target Institution or Partner Name"
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={inviteType}
                  onChange={(e) => setInviteType(e.target.value)}
                  placeholder="Partnership Category"
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <textarea
                  rows={3}
                  required
                  value={inviteObjectives}
                  onChange={(e) => setInviteObjectives(e.target.value)}
                  placeholder="Agreement objectives and shared educational scope"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <button type="submit" className="w-full min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
                  Send Invitation
                </button>
              </form>

              <div className="lg:col-span-2 space-y-3">
                {data.invitations.length === 0 ? (
                  <div className="p-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                    No active or pending partnership invitations yet.
                  </div>
                ) : (
                  data.invitations.map((inv: any) => (
                    <div key={inv.id} className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-sm text-slate-900 dark:text-white">{inv.senderName} → {inv.targetName}</p>
                          <p className="text-xs text-slate-500">{inv.partnershipType}</p>
                        </div>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {inv.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">{inv.objectives}</p>
                      <div className="flex flex-wrap gap-2 pt-2">
                        {inv.status === 'PENDING_RESPONSE' && (
                          <>
                            <button type="button" onClick={() => handleInviteAction(inv.id, 'ACCEPT')} className="min-h-[40px] px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer">Accept</button>
                            <button type="button" onClick={() => handleInviteAction(inv.id, 'REJECT')} className="min-h-[40px] px-3 py-1 rounded-lg border border-rose-300 text-rose-700 text-xs font-semibold cursor-pointer">Reject</button>
                            <button type="button" onClick={() => handleInviteAction(inv.id, 'WITHDRAW')} className="min-h-[40px] px-3 py-1 rounded-lg border border-slate-300 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer">Withdraw</button>
                          </>
                        )}
                        {inv.status === 'ACCEPTED' && (
                          <button type="button" onClick={() => handleInviteAction(inv.id, 'END')} className="min-h-[40px] px-3 py-1 rounded-lg border border-slate-300 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer">End Agreement</button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'COLLAB' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="space-y-4">
                <form onSubmit={handleCreateSpace} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">Create Moderated Collaboration Space</h2>
                  <input
                    type="text"
                    required
                    value={spaceTitle}
                    onChange={(e) => setSpaceTitle(e.target.value)}
                    placeholder="e.g., National Inter-School STEM Robotics Challenge 2026"
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <select
                    value={spaceType}
                    onChange={(e) => setSpaceType(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {['Joint Project', 'Inter-School Debate', 'STEM Exhibition', 'Teacher PD', 'Shared Curriculum'].map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                  <button type="submit" className="w-full min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
                    Create Safeguarded Space
                  </button>
                </form>

                {data.collaborationSpaces.length > 0 && (
                  <form onSubmit={handlePostActivity} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">Post Collaboration Activity</h3>
                    <select
                      value={activitySpaceId}
                      onChange={(e) => setActivitySpaceId(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                    >
                      {data.collaborationSpaces.map((s: any) => (
                        <option key={s.id} value={s.id}>{s.title}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      required
                      value={activityTitle}
                      onChange={(e) => setActivityTitle(e.target.value)}
                      placeholder="Milestone or Discussion Title"
                      className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <textarea
                      rows={2}
                      required
                      value={activityContent}
                      onChange={(e) => setActivityContent(e.target.value)}
                      placeholder="Details (subject to Safeguarding moderation)..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <button type="submit" className="w-full min-h-[44px] rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-bold cursor-pointer">
                      Publish Update
                    </button>
                  </form>
                )}
              </div>

              <div className="space-y-3">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Active Spaces & Moderated Feed</h2>
                {data.collaborationSpaces.map((sp: any) => (
                  <div key={sp.id} className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                    <p className="font-bold text-sm text-slate-900 dark:text-white">{sp.title}</p>
                    <p className="text-xs text-slate-500">{sp.collaborationType} · Host: {sp.hostSchoolName} · Policy: {sp.moderationPolicy}</p>
                  </div>
                ))}
                {data.collaborationActivities.map((act: any) => (
                  <div key={act.id} className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-slate-900 dark:text-white">{act.title}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {act.moderationStatus}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{act.content}</p>
                    <div className="flex gap-2">
                      {act.moderationStatus !== 'APPROVED' && (
                        <button type="button" onClick={() => moderateCollaborationActivity(act.id, 'APPROVED').then(loadData)} className="min-h-[36px] px-3 py-1 rounded bg-emerald-600 text-white text-xs cursor-pointer">Approve</button>
                      )}
                      {act.moderationStatus !== 'FLAGGED' && (
                        <button type="button" onClick={() => moderateCollaborationActivity(act.id, 'FLAGGED', 'Moderator flagged').then(loadData)} className="min-h-[36px] px-3 py-1 rounded border border-rose-300 text-rose-700 text-xs cursor-pointer">Flag</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'COMMS' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form onSubmit={handleDispatchMsg} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 h-fit">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Send className="w-4 h-4 text-blue-600" /> Network & Channel Communication Dispatch
                </h2>
                <p className="text-xs text-slate-500">
                  In-App Network messages deliver synchronously. External Email, SMS, and WhatsApp channels honestly report <code className="font-mono">UNCONFIGURED_PROVIDER</code> unless configured on the server.
                </p>
                <input
                  type="text"
                  required
                  value={msgTarget}
                  onChange={(e) => setMsgTarget(e.target.value)}
                  placeholder="Recipient Institution or Contact"
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <select
                  value={msgChannel}
                  onChange={(e) => setMsgChannel(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="IN_APP_NETWORK">In-App Network Inbox (Live)</option>
                  <option value="EMAIL">External Email Gateway</option>
                  <option value="SMS">SMS Gateway</option>
                  <option value="WHATSAPP">WhatsApp Business Gateway</option>
                </select>
                <input
                  type="text"
                  required
                  value={msgSubject}
                  onChange={(e) => setMsgSubject(e.target.value)}
                  placeholder="Subject"
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <textarea
                  rows={3}
                  required
                  value={msgBody}
                  onChange={(e) => setMsgBody(e.target.value)}
                  placeholder="Message body..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <button type="submit" className="w-full min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
                  Dispatch Message
                </button>
              </form>

              <div className="space-y-3">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Channel Delivery Audit Log</h2>
                {data.messages.length === 0 ? (
                  <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    No network messages dispatched yet.
                  </div>
                ) : (
                  data.messages.map((m: any) => (
                    <div key={m.id} className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs text-slate-900 dark:text-white">{m.subject} → {m.recipientTarget}</span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                            m.deliveryStatus === 'DELIVERED_IN_APP'
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200'
                              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200'
                          }`}
                        >
                          {m.deliveryStatus}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">{m.providerNote}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
