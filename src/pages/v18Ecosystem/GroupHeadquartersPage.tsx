import React, { useEffect, useState } from 'react';
import { Building2, Shield, Users, Lock, CheckCircle2, AlertTriangle, Plus } from 'lucide-react';
import {
  fetchEducationGroups,
  createEducationGroup,
  inviteGroupMember,
  updateGroupMemberPolicy,
  fetchGroupHqDashboard,
  delegateGroupRole,
  revokeGroupRole,
  fetchOversightConsole,
  submitOversightDispute,
} from '../../services/v18EcosystemApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export const GroupHeadquartersPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const addToast = (title: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => showToast({ type, title });
  const [groups, setGroups] = useState<any[]>([]);
  const [memberships, setMemberships] = useState<any[]>([]);
  const [roleAssignments, setRoleAssignments] = useState<any[]>([]);
  const [availableInstitutions, setAvailableInstitutions] = useState<any[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [hqDashboard, setHqDashboard] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<'HQ' | 'MEMBERS' | 'ROLES' | 'OVERSIGHT'>('HQ');

  // Create Group form
  const [groupName, setGroupName] = useState('');
  const [hqCountry, setHqCountry] = useState('Uganda');
  const [governanceModel, setGovernanceModel] = useState('FEDERATED_GROUP');

  // Link Member form
  const [targetSchoolId, setTargetSchoolId] = useState('');
  const [shareFinance, setShareFinance] = useState(false);

  // Delegate Role form
  const [delegateUserId, setDelegateUserId] = useState('');
  const [delegateUserName, setDelegateUserName] = useState('');
  const [delegateRole, setDelegateRole] = useState('Group Executive');
  const [delegateExpiry, setDelegateExpiry] = useState('');

  // Oversight Console Reason Gate
  const [oversightReason, setOversightReason] = useState('');
  const [oversightData, setOversightData] = useState<any>(null);
  const [disputeTitle, setDisputeTitle] = useState('');
  const [disputeDesc, setDisputeDesc] = useState('');

  const loadAll = async () => {
    try {
      const res = await fetchEducationGroups();
      setGroups(res.groups || []);
      setMemberships(res.memberships || []);
      setRoleAssignments(res.roleAssignments || []);
      setAvailableInstitutions(res.availableInstitutions || []);
      const gid = selectedGroupId || res.groups?.[0]?.id || '';
      setSelectedGroupId(gid);
      if (gid) {
        try {
          const hq = await fetchGroupHqDashboard(gid);
          setHqDashboard(hq);
        } catch {
          setHqDashboard(null);
        }
      }
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (!selectedGroupId) return;
    fetchGroupHqDashboard(selectedGroupId).then(setHqDashboard).catch(() => setHqDashboard(null));
  }, [selectedGroupId]);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await createEducationGroup({ groupName, headquartersCountry: hqCountry, governanceModel });
      setGroupName('');
      if (res.group?.id) setSelectedGroupId(res.group.id);
      addToast('Education Group created with strict tenant & sector isolation.', 'success');
      loadAll();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroupId || !targetSchoolId) return;
    try {
      await inviteGroupMember(selectedGroupId, {
        targetSchoolId,
        activateImmediately: true,
        sharingPolicy: {
          enrollmentStats: true,
          attendanceSummary: true,
          financeSummary: shareFinance,
          academicSummary: true,
          staffSummary: true,
        },
      });
      setTargetSchoolId('');
      addToast('Institution linked to Education Group without altering its operating sector.', 'success');
      loadAll();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleToggleFinanceShare = async (m: any) => {
    try {
      await updateGroupMemberPolicy(m.groupId, m.id, {
        sharingPolicy: { ...m.sharingPolicy, financeSummary: !m.sharingPolicy.financeSummary },
      });
      addToast('Institution sharing consent updated.', 'success');
      loadAll();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleDelegateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroupId) return;
    try {
      await delegateGroupRole(selectedGroupId, {
        userId: delegateUserId || user?.id,
        userName: delegateUserName || user?.fullName || 'Delegated Officer',
        groupRole: delegateRole,
        expiresAt: delegateExpiry || undefined,
      });
      setDelegateUserId('');
      setDelegateUserName('');
      addToast('Scoped Group Role delegated.', 'success');
      loadAll();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleOpenOversight = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetchOversightConsole(oversightReason, 'GOVERNANCE-AUDIT');
      setOversightData(res);
      addToast('Platform Oversight access granted and logged.', 'info');
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleCreateDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await submitOversightDispute({ title: disputeTitle, description: disputeDesc });
      setDisputeTitle('');
      setDisputeDesc('');
      addToast('Governance dispute logged for oversight review.', 'success');
      if (oversightReason.length >= 8) {
        fetchOversightConsole(oversightReason).then(setOversightData).catch(() => {});
      }
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const currentMembers = memberships.filter((m) => m.groupId === selectedGroupId);
  const currentRoles = roleAssignments.filter((r) => r.groupId === selectedGroupId);

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <Building2 className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            Group Headquarters & Separate Platform Oversight
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Govern multiple independent institutions under shared group leadership without merging tenants or overriding individual operating sectors.
          </p>
        </div>

        {groups.length > 0 && (
          <select
            value={selectedGroupId}
            onChange={(e) => setSelectedGroupId(e.target.value)}
            className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.groupName} ({g.groupCode})
              </option>
            ))}
          </select>
        )}
      </header>

      <nav className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'HQ', label: 'Group HQ Workspace', icon: Building2 },
          { id: 'MEMBERS', label: 'Institutions & Sharing Policies', icon: Lock },
          { id: 'ROLES', label: 'Delegated Group Roles', icon: Users },
          { id: 'OVERSIGHT', label: 'Platform Oversight Console', icon: Shield },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as any)}
              className={`min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 border cursor-pointer ${
                active
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </nav>

      {activeTab === 'HQ' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleCreateGroup} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 h-fit">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-600" /> Create Institutional Group
            </h2>
            <input
              type="text"
              required
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Education Group / Trust / Diocese Name"
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={hqCountry}
              onChange={(e) => setHqCountry(e.target.value)}
              placeholder="Headquarters Country"
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
            <select
              value={governanceModel}
              onChange={(e) => setGovernanceModel(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="FEDERATED_GROUP">Federated Multi-School Group</option>
              <option value="TRUST_PROPRIETOR">Trust / Proprietor Network</option>
              <option value="FAITH_BASED_NETWORK">Faith-Based Education Secretariat</option>
              <option value="MINISTRY_CLUSTER">District / Ministry Cluster</option>
            </select>
            <button type="submit" className="w-full min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
              Provision Group Workspace
            </button>
          </form>

          <div className="lg:col-span-2 space-y-4">
            {!hqDashboard ? (
              <div className="p-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                Create or select an Education Group to view its separate Group Headquarters Workspace.
              </div>
            ) : (
              <>
                <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-xs text-blue-800 dark:text-blue-300">
                  {hqDashboard.workspaceIsolationNote}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                  <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500">Member Schools</p>
                    <p className="text-xl font-bold text-slate-900 dark:text-white">{hqDashboard.consolidatedSummary.activeMemberInstitutionsCount}</p>
                  </div>
                  <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500">Authorized Learners</p>
                    <p className="text-xl font-bold text-slate-900 dark:text-white">{hqDashboard.consolidatedSummary.authorizedTotalLearners}</p>
                  </div>
                  <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500">Authorized Finance</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">UGX {hqDashboard.consolidatedSummary.authorizedTotalCollectedUGX.toLocaleString()}</p>
                  </div>
                  <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500">Sectors Active</p>
                    <p className="text-xs font-bold text-slate-900 dark:text-white mt-1">{hqDashboard.consolidatedSummary.sectorsRepresented.join(', ') || 'None'}</p>
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Member Institution Breakdowns</h3>
                  {hqDashboard.institutionBreakdowns.map((b: any) => (
                    <div key={b.schoolId} className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 tabular-nums">
                      <div>
                        <p className="font-bold text-sm text-slate-900 dark:text-white">{b.schoolName}</p>
                        <p className="text-xs text-slate-500">Dedicated Sector: <strong>{b.operatingSector}</strong> (Preserved)</p>
                      </div>
                      <div className="flex flex-wrap gap-3 text-xs">
                        <span>Learners: <strong>{b.totalLearners !== null ? b.totalLearners : 'Withheld'}</strong></span>
                        <span>Attendance: <strong>{b.attendanceRatePercent !== null ? `${b.attendanceRatePercent}%` : 'Withheld'}</strong></span>
                        <span>Collected: <strong>{b.totalCollectedUGX !== null ? `UGX ${b.totalCollectedUGX.toLocaleString()}` : 'Restricted by Consent'}</strong></span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {activeTab === 'MEMBERS' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleInviteMember} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 h-fit">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Link Tenant Institution to Group</h2>
            <select
              required
              value={targetSchoolId}
              onChange={(e) => setTargetSchoolId(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="">Select Registered Institution...</option>
              {availableInstitutions.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.schoolName} ({inst.operatingSector})
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 min-h-[44px] cursor-pointer">
              <input type="checkbox" checked={shareFinance} onChange={(e) => setShareFinance(e.target.checked)} className="w-4 h-4 rounded" />
              Authorize Group HQ Finance Summary Access
            </label>
            <button type="submit" className="w-full min-h-[44px] rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer">
              Add Institution (Preserve Tenant & Sector)
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {currentMembers.map((m) => (
              <div key={m.id} className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-sm text-slate-900 dark:text-white">{m.schoolName}</p>
                  <p className="text-xs text-slate-500">Sector: {m.operatingSector} · Membership: {m.status}</p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Finance Summary Consent: <strong>{m.sharingPolicy?.financeSummary ? 'AUTHORIZED' : 'RESTRICTED'}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleFinanceShare(m)}
                  className="min-h-[44px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {m.sharingPolicy?.financeSummary ? 'Revoke Finance Sharing' : 'Authorize Finance Sharing'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'ROLES' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleDelegateRole} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 h-fit">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Delegate Scoped Group Role</h2>
            <input
              type="text"
              value={delegateUserName}
              onChange={(e) => setDelegateUserName(e.target.value)}
              placeholder="Officer Full Name"
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
            <select
              value={delegateRole}
              onChange={(e) => setDelegateRole(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            >
              {['Group Owner', 'Group Administrator', 'Group Executive', 'Group Finance Officer', 'Group Academic Director', 'Institution Head', 'Institution Administrator'].map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Optional Expiration Date</label>
              <input
                type="date"
                value={delegateExpiry}
                onChange={(e) => setDelegateExpiry(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <button type="submit" className="w-full min-h-[44px] rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer">
              Assign Group Role
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {currentRoles.length === 0 ? (
              <div className="p-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                No delegated group roles recorded yet.
              </div>
            ) : (
              currentRoles.map((r) => (
                <div key={r.id} className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-sm text-slate-900 dark:text-white">{r.userName} — {r.groupRole}</p>
                    <p className="text-xs text-slate-500">Status: {r.status} {r.expiresAt ? `· Expires: ${r.expiresAt}` : '· No Expiry'}</p>
                  </div>
                  {r.status === 'ACTIVE' && (
                    <button
                      type="button"
                      onClick={() => revokeGroupRole(selectedGroupId, r.id).then(loadAll)}
                      className="min-h-[40px] px-3 py-1 rounded-lg border border-rose-300 text-rose-700 text-xs font-semibold cursor-pointer"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'OVERSIGHT' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit">
            <form onSubmit={handleOpenOversight} className="space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Shield className="w-4 h-4 text-amber-600" /> Reason-Gated Platform Oversight Access
              </h2>
              <p className="text-xs text-slate-500">
                Platform oversight never exposes private student grades or confidential school finance. Every session requires an explicit audit reason.
              </p>
              <input
                type="text"
                required
                minLength={8}
                value={oversightReason}
                onChange={(e) => setOversightReason(e.target.value)}
                placeholder="Enter lawful governance reason (min 8 chars)..."
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
              <button type="submit" className="w-full min-h-[44px] rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-bold cursor-pointer">
                Unlock Audited Oversight View
              </button>
            </form>

            <form onSubmit={handleCreateDispute} className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">Log Governance / Partner Dispute</h3>
              <input
                type="text"
                required
                value={disputeTitle}
                onChange={(e) => setDisputeTitle(e.target.value)}
                placeholder="Dispute Title"
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              />
              <textarea
                rows={2}
                required
                value={disputeDesc}
                onChange={(e) => setDisputeDesc(e.target.value)}
                placeholder="Describe compliance or partner dispute..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              />
              <button type="submit" className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer">
                Submit Dispute Case
              </button>
            </form>
          </div>

          <div className="space-y-3">
            {!oversightData ? (
              <div className="p-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                Enter an explicit governance reason on the left to unlock audited oversight queues.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 text-xs text-emerald-800 dark:text-emerald-300">
                  {oversightData.privacyBoundary}
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <h3 className="text-xs font-bold mb-2">Pending Partner Verifications: {oversightData.unverifiedPartnersQueue.length}</h3>
                  <h3 className="text-xs font-bold mb-2">Disputes Logged: {oversightData.disputes.length}</h3>
                  <h3 className="text-xs font-bold mb-1">Recent Audited Console Accesses:</h3>
                  <div className="space-y-1 max-h-48 overflow-y-auto text-[11px] text-slate-500">
                    {oversightData.recentAccessLogs.map((l: any) => (
                      <div key={l.id}>{l.actorName} — "{l.accessReason}" ({new Date(l.accessedAt).toLocaleString()})</div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
