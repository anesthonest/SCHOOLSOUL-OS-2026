import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  Search,
  Plus,
  Lock,
  Clock,
  AlertTriangle,
  ExternalLink,
  CheckCircle,
  Send,
  Shield,
  HeartPulse,
  Award,
  HeartHandshake,
} from 'lucide-react';
import { v7Api } from '../services/v7Api';
import type { SafeguardingCase, SafeguardingCaseNote } from '../types';
import { useAuth } from '../context/AuthContext';
import { normalizeRole } from '../security/accessControl';
import { getSectorTerminology } from '../services/sectorConfig';

const AUTHORIZED_SAFEGUARDING_ROLES = new Set([
  'Super Administrator',
  'ICT Administrator',
  'Administrator',
  'Headteacher',
  'Head Teacher',
  'Deputy Headteacher',
  'School Nurse',
  'School Owner',
  'Senior Woman Teacher',
  'Senior Man Teacher',
  'Counselor',
  'Vice Chancellor',
  'Academic Registrar',
  'Dean',
  'Academic Administrator',
  'Safeguarding Officer',
]);

export const SafeguardingCentrePage: React.FC = () => {
  const { user, activeRole, isDevUnrestrictedAccess, schoolProfile } = useAuth();
  const terms = getSectorTerminology(schoolProfile);
  const normalizedRole = normalizeRole(activeRole || user?.role || '');
  const isAuthorised = isDevUnrestrictedAccess || AUTHORIZED_SAFEGUARDING_ROLES.has(normalizedRole);

  const [cases, setCases] = useState<SafeguardingCase[]>([]);
  const [welfareMetrics, setWelfareMetrics] = useState({
    clinicVisits: 0,
    netMeritPoints: 0,
    activeWelfareCount: 0,
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [severityFilter, setSeverityFilter] = useState<string>('All');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [selectedCase, setSelectedCase] = useState<SafeguardingCase | null>(null);
  const [showNewModal, setShowNewModal] = useState<boolean>(false);
  const [newNoteText, setNewNoteText] = useState<string>('');
  const [isNoteConfidential, setIsNoteConfidential] = useState<boolean>(true);

  const emptyFormState = () => ({
    studentId: '',
    studentName: '',
    classGrade: '',
    category: 'Child Protection' as SafeguardingCase['category'],
    severity: 'High' as SafeguardingCase['severity'],
    reportedBy: user?.fullName || '',
    assignedTo: user?.fullName || 'Safeguarding Lead',
    description: '',
    externalReferralOrg: '',
  });

  const [formData, setFormData] = useState(emptyFormState);

  useEffect(() => {
    loadCases();
  }, []);

  const loadCases = async () => {
    setLoading(true);
    try {
      const [data, medicalProfiles, behaviourRecords, welfareObs] = await Promise.all([
        v7Api.getSafeguardingCases(),
        v7Api.getMedicalProfiles().catch((): Awaited<ReturnType<typeof v7Api.getMedicalProfiles>> => []),
        v7Api.getBehaviourRecords().catch((): Awaited<ReturnType<typeof v7Api.getBehaviourRecords>> => []),
        v7Api.getWelfareObservations().catch((): Awaited<ReturnType<typeof v7Api.getWelfareObservations>> => []),
      ]);
      setCases(data);
      if (data.length > 0 && !selectedCase) {
        setSelectedCase(data[0]);
      }

      const clinicVisits = medicalProfiles.reduce(
        (sum: number, prof) => sum + (Array.isArray(prof.clinicVisits) ? prof.clinicVisits.length : 0),
        0
      );
      const netMeritPoints = behaviourRecords.reduce((sum: number, rec) => sum + Number(rec.points || 0), 0);
      const activeWelfareCount = welfareObs.filter((w) => w.status !== 'Resolved').length;

      setWelfareMetrics({
        clinicVisits,
        netMeritPoints,
        activeWelfareCount,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.studentName.trim() || !formData.description.trim()) return;

    const created = await v7Api.saveSafeguardingCase({
      ...formData,
      studentId: formData.studentId.trim() || `STU-${Date.now().toString().slice(-4)}`,
      reportedBy: formData.reportedBy || user?.fullName || 'Authorized Staff',
      status: 'Open',
      confidentialNotes: [
        {
          id: `n-${Date.now()}`,
          authorName: user?.fullName || 'Safeguarding Officer',
          authorRole: normalizedRole || 'Safeguarding Lead',
          note: `Case initialized: ${formData.description}`,
          isConfidential: true,
          createdAt: new Date().toISOString().replace('T', ' ').substring(0, 16),
        },
      ],
    });

    setCases([created, ...cases]);
    setSelectedCase(created);
    setShowNewModal(false);
    setFormData(emptyFormState());
  };

  const handleAddCaseNote = async () => {
    if (!selectedCase || !newNoteText.trim()) return;

    const newNote: SafeguardingCaseNote = {
      id: `note-${Date.now()}`,
      authorName: user?.fullName || 'Authorized Staff',
      authorRole: normalizedRole || 'Staff Member',
      note: newNoteText.trim(),
      isConfidential: isNoteConfidential,
      createdAt: new Date().toISOString().replace('T', ' ').substring(0, 16),
    };

    const updatedNotes = [...selectedCase.confidentialNotes, newNote];
    const updatedCase = await v7Api.saveSafeguardingCase({
      ...selectedCase,
      confidentialNotes: updatedNotes,
    });

    setCases(cases.map((c) => (c.id === updatedCase.id ? updatedCase : c)));
    setSelectedCase(updatedCase);
    setNewNoteText('');
  };

  const handleUpdateStatus = async (newStatus: SafeguardingCase['status']) => {
    if (!selectedCase) return;
    const updated = await v7Api.saveSafeguardingCase({
      ...selectedCase,
      status: newStatus,
    });
    setCases(cases.map((c) => (c.id === updated.id ? updated : c)));
    setSelectedCase(updated);
  };

  const filteredCases = cases.filter((c) => {
    const matchesSearch =
      String(c.studentName || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      String(c.caseNumber || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      String(c.classGrade || '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = categoryFilter === 'All' || c.category === categoryFilter;
    const matchesStatus = statusFilter === 'All' || c.status === statusFilter;
    const matchesSeverity = severityFilter === 'All' || c.severity === severityFilter;
    const matchesDate = !dateFilter || String(c.createdAt || '').startsWith(dateFilter);
    return matchesSearch && matchesCategory && matchesStatus && matchesSeverity && matchesDate;
  });

  if (!isAuthorised) {
    return (
      <div className="p-8 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl text-slate-700 dark:text-slate-300 my-8 max-w-2xl mx-auto">
        <Lock className="w-12 h-12 text-rose-500 mx-auto mb-3" />
        <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Strict Safeguarding Access Restrictions</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Safeguarding and child protection records are encrypted and restricted exclusively to designated Safeguarding Officers, Headteachers, and School Nurses under the SchoolSoul Child Safeguarding Framework.
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[320px]">
        <div className="w-8 h-8 border-4 border-purple-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="bg-white dark:bg-[#0b1429] p-6 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-2 text-purple-600 dark:text-purple-400 font-semibold text-xs uppercase tracking-wider mb-1">
            <Shield className="w-4 h-4" />
            <span>
              {terms.isHigherEd
                ? 'Campus Safeguarding, Student Welfare & Compliance Engine'
                : 'SchoolSoul Safeguarding & Child Protection Engine'}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            {terms.isHigherEd ? 'Campus Safeguarding & Student Support Centre' : 'Safeguarding & Welfare Centre'}
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl mt-1">
            Confidential case management, {terms.isHigherEd ? 'institutional welfare referrals' : 'child protection referrals'}, clinic welfare tracking, and {terms.learnerSingular.toLowerCase()} conduct telemetry.
          </p>
        </div>

        <button
          onClick={() => setShowNewModal(true)}
          className="px-4 py-2.5 min-h-[44px] rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition-colors flex items-center gap-2 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Report Safeguarding Concern</span>
        </button>
      </div>

      {/* Safeguarding Case KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <div className="flex justify-between items-center text-slate-500 dark:text-slate-400 text-xs font-semibold">
            <span>Total Active Cases</span>
            <ShieldAlert className="w-4 h-4 text-purple-500 dark:text-purple-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-2 font-mono tabular-nums">
            {cases.filter((c) => c.status !== 'Closed').length}
          </p>
          <p className="text-[10px] text-purple-600 dark:text-purple-400 font-medium mt-1">Requires active oversight</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <div className="flex justify-between items-center text-slate-500 dark:text-slate-400 text-xs font-semibold">
            <span>Under Investigation</span>
            <Clock className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-2 font-mono tabular-nums">
            {cases.filter((c) => c.status === 'Under Investigation').length}
          </p>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium mt-1">Active evidence gathering</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <div className="flex justify-between items-center text-slate-500 dark:text-slate-400 text-xs font-semibold">
            <span>Escalated / Referred</span>
            <ExternalLink className="w-4 h-4 text-rose-500 dark:text-rose-400" />
          </div>
          <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-2 font-mono tabular-nums">
            {cases.filter((c) => c.status === 'Escalated' || c.status === 'Referred').length}
          </p>
          <p className="text-[10px] text-rose-600 dark:text-rose-400 font-medium mt-1">Ministry or Police notified</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <div className="flex justify-between items-center text-slate-500 dark:text-slate-400 text-xs font-semibold">
            <span>Resolved / Closed</span>
            <CheckCircle className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-2 font-mono tabular-nums">
            {cases.filter((c) => c.status === 'Resolved' || c.status === 'Closed').length}
          </p>
          <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium mt-1">Safety plan implemented</p>
        </div>
      </div>

      {/* Cross-Module Welfare, Medical & Behaviour Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Medical Clinic Visits</span>
            <p className="text-xl font-black text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
              {welfareMetrics.clinicVisits}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-rose-500/10 text-rose-500">
            <HeartPulse className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Net Merit &amp; Conduct Points</span>
            <p className="text-xl font-black text-blue-600 dark:text-blue-400 mt-1 tabular-nums">
              {welfareMetrics.netMeritPoints >= 0 ? `+${welfareMetrics.netMeritPoints}` : welfareMetrics.netMeritPoints}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-500">
            <Award className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Active Welfare Interventions</span>
            <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
              {welfareMetrics.activeWelfareCount}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-500">
            <HeartHandshake className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Main Grid: Case List vs Detailed Case View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Side: Search & Filter Case List */}
        <div className="lg:col-span-5 space-y-4">
          <div className="p-4 rounded-xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                placeholder={`Search case #, ${terms.learnerSingular.toLowerCase()} name, ${terms.cohortSingular.toLowerCase()}...`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 pl-9 pr-4 py-2.5 rounded-xl focus:outline-none focus:border-purple-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <select
                aria-label="Category Filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 p-2 rounded-lg focus:outline-none"
              >
                <option value="All">All Categories</option>
                <option value="Child Protection">Child Protection</option>
                <option value="Neglect">Neglect</option>
                <option value="Physical Abuse">Physical Abuse</option>
                <option value="Bullying">Bullying</option>
                <option value="Online Safety">Online Safety</option>
                <option value="Mental Health">Mental Health</option>
              </select>

              <select
                aria-label="Status Filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 p-2 rounded-lg focus:outline-none"
              >
                <option value="All">All Statuses</option>
                <option value="Open">Open</option>
                <option value="Under Investigation">Under Investigation</option>
                <option value="Escalated">Escalated</option>
                <option value="Resolved">Resolved</option>
                <option value="Closed">Closed</option>
              </select>

              <select
                aria-label="Severity Filter"
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 p-2 rounded-lg focus:outline-none"
              >
                <option value="All">All Severities</option>
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>

              <input
                type="date"
                aria-label="Date Filter"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 p-2 rounded-lg focus:outline-none"
              />
            </div>
          </div>

          {/* List Cards */}
          <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
            {filteredCases.length === 0 ? (
              <div className="p-6 text-center rounded-xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                No safeguarding cases match the current filters.
              </div>
            ) : (
              filteredCases.map((c) => {
                const isSelected = selectedCase?.id === c.id;
                return (
                  <div
                    key={c.id}
                    onClick={() => setSelectedCase(c)}
                    className={`p-4 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-purple-50 dark:bg-purple-950/40 border-purple-500 shadow-md dark:shadow-purple-950/50'
                        : 'bg-white dark:bg-[#0b1429] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex justify-between items-start mb-1.5">
                      <span className="text-[11px] font-mono font-bold text-purple-600 dark:text-purple-400">{c.caseNumber}</span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                          c.severity === 'Critical'
                            ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800'
                            : c.severity === 'High'
                            ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {c.severity} Priority
                      </span>
                    </div>

                    <h3 className="font-bold text-sm text-slate-900 dark:text-white">{c.studentName}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{c.classGrade}</p>

                    <div className="mt-3 flex items-center justify-between text-[11px]">
                      <span className="text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-950 px-2 py-0.5 rounded text-[10px] border border-slate-200 dark:border-slate-800">
                        {c.category}
                      </span>
                      <span
                        className={`font-semibold ${
                          c.status === 'Resolved' || c.status === 'Closed'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : c.status === 'Under Investigation'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-purple-600 dark:text-purple-400'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Side: Case Workspace & Confidential Log */}
        <div className="lg:col-span-7">
          {selectedCase ? (
            <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-6">
              {/* Header */}
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-purple-600 dark:text-purple-400">{selectedCase.caseNumber}</span>
                    <span className="px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 text-[10px] font-bold border border-purple-200 dark:border-purple-800">
                      {selectedCase.category}
                    </span>
                  </div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-1">{selectedCase.studentName}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{selectedCase.classGrade} &bull; ID: {selectedCase.studentId}</p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={selectedCase.status}
                    onChange={(e) => handleUpdateStatus(e.target.value as any)}
                    className="bg-slate-50 dark:bg-slate-950 border border-purple-400 dark:border-purple-600/50 text-xs text-purple-700 dark:text-purple-300 font-semibold p-2 rounded-xl focus:outline-none"
                  >
                    <option value="Open">Status: Open</option>
                    <option value="Under Investigation">Status: Under Investigation</option>
                    <option value="Escalated">Status: Escalated</option>
                    <option value="Referred">Status: Referred</option>
                    <option value="Resolved">Status: Resolved</option>
                    <option value="Closed">Status: Closed</option>
                  </select>
                </div>
              </div>

              {/* Case Metadata */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-slate-500 text-[10px] uppercase font-bold block">Reported By</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{selectedCase.reportedBy}</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] uppercase font-bold block">Assigned Officer</span>
                  <span className="font-semibold text-purple-600 dark:text-purple-400">{selectedCase.assignedTo}</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] uppercase font-bold block">Date Reported</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{selectedCase.createdAt}</span>
                </div>
              </div>

              {/* Description */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Initial Incident Statement</h4>
                <p className="text-xs text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-950/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800/80 leading-relaxed">
                  {selectedCase.description}
                </p>
              </div>

              {/* External Referral Info */}
              {selectedCase.externalReferralOrg && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 flex items-center gap-3 text-xs text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="w-5 h-5 shrink-0 text-rose-500 dark:text-rose-400" />
                  <div>
                    <span className="font-bold block">External Authority Referral:</span>
                    <span>{selectedCase.externalReferralOrg}</span>
                  </div>
                </div>
              )}

              {/* Confidential Notes & Case Timeline */}
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 text-purple-500 dark:text-purple-400" />
                    <span>Confidential Case Notes ({selectedCase.confidentialNotes.length})</span>
                  </h4>
                </div>

                <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
                  {selectedCase.confidentialNotes.map((note) => (
                    <div key={note.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="font-bold text-purple-600 dark:text-purple-400">{note.authorName} ({note.authorRole})</span>
                        <span className="text-slate-500">{note.createdAt}</span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{note.note}</p>
                    </div>
                  ))}
                </div>

                {/* Add Confidential Note Box */}
                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <textarea
                    rows={2}
                    placeholder="Enter confidential observation, interview notes, or action taken..."
                    value={newNoteText}
                    onChange={(e) => setNewNoteText(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 p-3 rounded-xl focus:outline-none focus:border-purple-500"
                  />
                  <div className="flex justify-between items-center">
                    <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <input
                        type="checkbox"
                        checked={isNoteConfidential}
                        onChange={(e) => setIsNoteConfidential(e.target.checked)}
                        className="rounded border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 text-purple-600 focus:ring-0"
                      />
                      <span>Encrypt &amp; Mark Confidential</span>
                    </label>

                    <button
                      onClick={handleAddCaseNote}
                      className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center gap-1.5 transition-all"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Add Note</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-12 text-center bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 rounded-2xl text-slate-500">
              <ShieldAlert className="w-10 h-10 mx-auto mb-2 opacity-50" />
              <p className="text-xs">Select a safeguarding case from the list to review details and notes.</p>
            </div>
          )}
        </div>
      </div>

      {/* New Safeguarding Case Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg p-6 space-y-4 text-slate-900 dark:text-white shadow-2xl">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-bold text-base flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-purple-500 dark:text-purple-400" />
                <span>New Safeguarding Report</span>
              </h3>
              <button onClick={() => setShowNewModal(false)} className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white text-xs">
                &times; Close
              </button>
            </div>

            <form onSubmit={handleCreateCase} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">{terms.learnerSingular} Name &amp; {terms.cohortSingular}</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={formData.studentName}
                    onChange={(e) => setFormData({ ...formData, studentName: e.target.value })}
                    className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200"
                    placeholder={`${terms.learnerSingular} Full Name`}
                    required
                  />
                  <input
                    type="text"
                    value={formData.classGrade}
                    onChange={(e) => setFormData({ ...formData, classGrade: e.target.value })}
                    className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200"
                    placeholder={`${terms.cohortSingular} (e.g., ${terms.isHigherEd ? 'Year 2 Semester 1' : terms.isPrimary ? 'Primary 5' : 'Senior 3'})`}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Category</label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value as any })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200"
                  >
                    <option value="Child Protection">Child Protection</option>
                    <option value="Neglect">Neglect</option>
                    <option value="Physical Abuse">Physical Abuse</option>
                    <option value="Emotional Abuse">Emotional Abuse</option>
                    <option value="Bullying">Bullying</option>
                    <option value="Online Safety">Online Safety</option>
                    <option value="Mental Health">Mental Health</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Severity / Urgency</label>
                  <select
                    value={formData.severity}
                    onChange={(e) => setFormData({ ...formData, severity: e.target.value as any })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Critical">Critical</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Description of Concern / Disclosure</label>
                <textarea
                  rows={3}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Provide objective facts regarding observed behavior, statements, or signs..."
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200 focus:outline-none focus:border-purple-500"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">External Authority Referral (Optional)</label>
                <input
                  type="text"
                  value={formData.externalReferralOrg}
                  onChange={(e) => setFormData({ ...formData, externalReferralOrg: e.target.value })}
                  placeholder="e.g., Kampala Ministry of Gender or Police Child Protection Unit"
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold"
                >
                  Submit Safeguarding Case
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

