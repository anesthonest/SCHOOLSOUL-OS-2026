import React, { useState, useEffect } from 'react';
import {
  HeartHandshake,
  Search,
  Plus,
  BedDouble,
  DoorOpen,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { v7Api } from '../services/v7Api';
import {
  fetchDormitories,
  createDormitory,
  allocateDormitoryBed,
  fetchExeatPasses,
  createExeatPass,
  reviewExeatPass,
} from '../services/academicsApi';
import { fetchAllStudents } from '../services/studentApi';
import { useAuth } from '../context/AuthContext';
import { resolveInstitutionSector } from '../services/sectorConfig';
import { SecondaryBoardingOpsPanel } from '../components/operations/SectorOperationsPanels';
import type {
  WelfareObservation,
  DormitoryRecord,
  BedAllocationRecord,
  ExeatPassRecord,
  Student,
} from '../types';

export const StudentWelfarePage: React.FC = () => {
  const { schoolProfile } = useAuth();
  const sectorInfo = resolveInstitutionSector(schoolProfile);

  const [activeTab, setActiveTab] = useState<'welfare' | 'boarding'>('welfare');
  const [observations, setObservations] = useState<WelfareObservation[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [showModal, setShowModal] = useState<boolean>(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Boarding & Exeat state
  const [dormitories, setDormitories] = useState<DormitoryRecord[]>([]);
  const [allocations, setAllocations] = useState<BedAllocationRecord[]>([]);
  const [exeatPasses, setExeatPasses] = useState<ExeatPassRecord[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [showDormModal, setShowDormModal] = useState(false);
  const [showBedModal, setShowBedModal] = useState(false);
  const [showExeatModal, setShowExeatModal] = useState(false);
  const [dormForm, setDormForm] = useState({ name: '', gender: 'Mixed' as DormitoryRecord['gender'], levelScope: 'ALL' as DormitoryRecord['levelScope'], capacity: 40, matronOrWarden: '' });
  const [bedForm, setBedForm] = useState({ dormitoryId: '', studentId: '', bedNumber: '' });
  const [exeatForm, setExeatForm] = useState({ studentId: '', reason: '', destination: '', escortGuardian: '', departureDate: new Date().toISOString().split('T')[0], expectedReturnDate: new Date().toISOString().split('T')[0] });

  const [formData, setFormData] = useState({
    studentId: 'STU-1015',
    studentName: 'Joshua Katende',
    classGrade: 'Senior 2 Yellow',
    category: 'Financial Hardship' as WelfareObservation['category'],
    concernLevel: 'Moderate' as WelfareObservation['concernLevel'],
    description: '',
    actionPlan: '',
    assignedOfficer: 'Akello Susan (Welfare Officer)',
  });

  useEffect(() => {
    loadWelfare();
  }, []);

  const flashNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4500);
  };

  const loadWelfare = async () => {
    setLoading(true);
    const [data, boardingData, passes, stList] = await Promise.all([
      v7Api.getWelfareObservations().catch(() => []),
      fetchDormitories().catch(() => ({ dormitories: [], allocations: [] })),
      fetchExeatPasses().catch(() => []),
      fetchAllStudents('', 'All', 'Active').catch(() => []),
    ]);
    setObservations(data);
    setDormitories(boardingData.dormitories);
    setAllocations(boardingData.allocations);
    setExeatPasses(passes);
    setStudents(stList);
    if (boardingData.dormitories.length > 0 && !bedForm.dormitoryId) {
      setBedForm((b) => ({ ...b, dormitoryId: boardingData.dormitories[0].id }));
    }
    if (stList.length > 0) {
      setBedForm((b) => ({ ...b, studentId: b.studentId || stList[0].id }));
      setExeatForm((ex) => ({ ...ex, studentId: ex.studentId || stList[0].id }));
    }
    setLoading(false);
  };

  const handleCreateObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.description) return;

    const created = await v7Api.saveWelfareObservation({
      ...formData,
      status: 'Active Monitoring',
    });

    setObservations([created, ...observations]);
    setShowModal(false);
    setFormData({
      studentId: 'STU-1015',
      studentName: 'Joshua Katende',
      classGrade: 'Senior 2 Yellow',
      category: 'Financial Hardship',
      concernLevel: 'Moderate',
      description: '',
      actionPlan: '',
      assignedOfficer: 'Akello Susan (Welfare Officer)',
    });
  };

  const handleUpdateStatus = async (id: string, newStatus: WelfareObservation['status']) => {
    const target = observations.find((o) => o.id === id);
    if (!target) return;
    const updated = await v7Api.saveWelfareObservation({ ...target, status: newStatus });
    setObservations(observations.map((o) => (o.id === updated.id ? updated : o)));
  };

  const handleCreateDorm = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await createDormitory(dormForm);
      setDormitories((prev) => [...prev, created]);
      setBedForm((b) => ({ ...b, dormitoryId: created.id }));
      setShowDormModal(false);
      setDormForm({ name: '', gender: 'Mixed', levelScope: 'ALL', capacity: 40, matronOrWarden: '' });
      flashNotice('success', `Created dormitory ${created.name}.`);
    } catch (err: any) {
      flashNotice('error', err?.message || 'Failed to create dormitory.');
    }
  };

  const handleAllocateBed = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await allocateDormitoryBed(bedForm);
      setShowBedModal(false);
      setBedForm((b) => ({ ...b, bedNumber: '' }));
      await loadWelfare();
      flashNotice('success', 'Student bed allocation saved.');
    } catch (err: any) {
      flashNotice('error', err?.message || 'Failed to allocate bed.');
    }
  };

  const handleCreateExeat = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await createExeatPass(exeatForm);
      setExeatPasses((prev) => [created, ...prev]);
      setShowExeatModal(false);
      setExeatForm((ex) => ({ ...ex, reason: '', destination: '', escortGuardian: '' }));
      flashNotice('success', `Exeat pass created for ${created.studentName}. Awaiting independent officer approval.`);
    } catch (err: any) {
      flashNotice('error', err?.message || 'Failed to create exeat pass.');
    }
  };

  const handleReviewExeat = async (id: string, status: ExeatPassRecord['status']) => {
    try {
      const updated = await reviewExeatPass(id, status);
      setExeatPasses((prev) => prev.map((p) => (p.id === id ? updated : p)));
      flashNotice('success', `Exeat pass marked ${status}.`);
    } catch (err: any) {
      flashNotice('error', err?.message || 'Unable to update exeat pass.');
    }
  };

  const filtered = observations.filter((o) => {
    const matchesSearch =
      o.studentName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      o.classGrade.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = categoryFilter === 'All' || o.category === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="space-y-6 pb-10">
      {/* Banner */}
      <div className="bg-gradient-to-r from-emerald-900 via-slate-900 to-teal-950 p-6 rounded-2xl border border-emerald-800/50 text-white shadow-xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs uppercase tracking-wider mb-1">
            <HeartHandshake className="w-4 h-4" />
            <span>SchoolSoul Student Support, Boarding &amp; Welfare System</span>
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight">Student Welfare, Boarding &amp; Exeat</h1>
          <p className="text-xs text-slate-300 max-w-2xl mt-1">
            Track emotional wellbeing, financial hardship support, dormitory bed allocations, and dual-control exeat gate passes.
          </p>
        </div>

        <button
          onClick={() => setShowModal(true)}
          className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-lg flex items-center gap-2 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Log Welfare Observation</span>
        </button>
      </div>

      {notice && (
        <div className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${notice.type === 'success' ? 'bg-emerald-950/60 border-emerald-700 text-emerald-200' : 'bg-rose-950/60 border-rose-700 text-rose-200'}`}>
          {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Section Tabs (Welfare Cases vs Boarding & Exeat) */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab('welfare')}
          className={`px-4 py-2 rounded-xl font-bold flex items-center gap-2 ${activeTab === 'welfare' ? 'bg-emerald-600 text-white' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'}`}
        >
          <HeartHandshake className="w-4 h-4" /> Welfare &amp; Hardship Cases ({observations.length})
        </button>
        {(sectorInfo.sector === 'SECONDARY' || dormitories.length > 0 || exeatPasses.length > 0) && (
          <button
            type="button"
            id="welfare-boarding-tab-btn"
            onClick={() => setActiveTab('boarding')}
            className={`px-4 py-2 rounded-xl font-bold flex items-center gap-2 ${activeTab === 'boarding' ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'}`}
          >
            <BedDouble className="w-4 h-4" /> Boarding, Dormitories &amp; Exeat Passes ({dormitories.length} Dorms / {exeatPasses.length} Passes)
          </button>
        )}
      </div>

      {activeTab === 'boarding' ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2 justify-end">
            <button type="button" onClick={() => setShowDormModal(true)} className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold">
              + Add Dormitory / Wing
            </button>
            <button type="button" onClick={() => setShowBedModal(true)} disabled={dormitories.length === 0} className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold disabled:opacity-50">
              + Allocate Student Bed
            </button>
            <button type="button" onClick={() => setShowExeatModal(true)} className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1.5">
              <DoorOpen className="w-4 h-4" /> Issue Exeat Pass
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Dormitories & Bed Allocations */}
            <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 text-xs text-white">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <BedDouble className="w-4 h-4 text-indigo-400" /> Dormitories &amp; Bed Occupancy ({dormitories.length})
              </h2>
              {dormitories.length === 0 ? (
                <p className="text-slate-400 py-6 text-center">No dormitories registered yet. Add O-Level or A-Level boarding wings above.</p>
              ) : (
                <div className="space-y-2.5">
                  {dormitories.map((d) => (
                    <div key={d.id} className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-sm">{d.name}</div>
                        <div className="text-slate-400 text-[11px]">
                          {d.gender} &bull; {d.levelScope === 'ALL' ? 'O & A-Level' : d.levelScope.replace('_', '-')} &bull; Warden: {d.matronOrWarden}
                        </div>
                      </div>
                      <div className="text-right font-mono">
                        <span className="font-bold text-indigo-400">{d.occupiedBeds}</span> / {d.capacity} beds
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {allocations.length > 0 && (
                <div className="pt-3 border-t border-slate-800 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase text-slate-400">Active Bed Allocations ({allocations.length})</div>
                  {allocations.slice(0, 6).map((a) => (
                    <div key={a.id} className="flex justify-between text-[11px] bg-slate-950/60 px-3 py-1.5 rounded-lg border border-slate-800/70">
                      <span>{a.studentName} ({a.classGrade})</span>
                      <span className="font-mono text-emerald-400">{a.dormitoryName} · Bed {a.bedNumber}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Exeat Gate Passes */}
            <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 text-xs text-white">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <DoorOpen className="w-4 h-4 text-amber-400" /> Student Exeat / Gate Passes ({exeatPasses.length})
              </h2>
              {exeatPasses.length === 0 ? (
                <p className="text-slate-400 py-6 text-center">No exeat passes issued yet.</p>
              ) : (
                <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
                  {exeatPasses.map((ex) => (
                    <div key={ex.id} className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-sm">{ex.studentName} ({ex.classGrade})</div>
                          <div className="text-slate-400 text-[11px]">
                            Destination: {ex.destination} &bull; Reason: {ex.reason} &bull; Escort: {ex.escortGuardian}
                          </div>
                          <div className="text-slate-500 text-[10px]">
                            Out: {ex.departureDate} &rarr; Return: {ex.expectedReturnDate} &bull; Requested by {ex.requestedByName}
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${ex.status === 'Approved' || ex.status === 'Returned' ? 'bg-emerald-950 text-emerald-300' : ex.status === 'Declined' ? 'bg-rose-950 text-rose-300' : 'bg-amber-950 text-amber-300'}`}>
                          {ex.status}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {ex.status === 'Pending Approval' && (
                          <>
                            <button type="button" onClick={() => handleReviewExeat(ex.id, 'Approved')} className="px-2.5 py-1 rounded bg-emerald-600 text-white font-bold text-[11px]">Approve Pass</button>
                            <button type="button" onClick={() => handleReviewExeat(ex.id, 'Declined')} className="px-2.5 py-1 rounded bg-slate-800 text-rose-300 font-semibold text-[11px]">Decline</button>
                          </>
                        )}
                        {ex.status === 'Approved' && (
                          <button type="button" onClick={() => handleReviewExeat(ex.id, 'Signed Out')} className="px-2.5 py-1 rounded bg-blue-600 text-white font-bold text-[11px]">Gate Sign-Out</button>
                        )}
                        {ex.status === 'Signed Out' && (
                          <button type="button" onClick={() => handleReviewExeat(ex.id, 'Returned')} className="px-2.5 py-1 rounded bg-emerald-600 text-white font-bold text-[11px]">Confirm Return</button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-xs text-slate-400 font-semibold block">Total Welfare Cases</span>
              <p className="text-2xl font-black text-white mt-1">{observations.length}</p>
            </div>
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-xs text-slate-400 font-semibold block">Active Interventions</span>
              <p className="text-2xl font-black text-emerald-400 mt-1">
                {observations.filter((o) => o.status === 'Intervention Active' || o.status === 'Active Monitoring').length}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-xs text-slate-400 font-semibold block">Financial Hardship Bursaries</span>
              <p className="text-2xl font-black text-amber-400 mt-1">
                {observations.filter((o) => o.category === 'Financial Hardship').length}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-xs text-slate-400 font-semibold block">Resolved Outcomes</span>
              <p className="text-2xl font-black text-sky-400 mt-1">
                {observations.filter((o) => o.status === 'Resolved').length}
              </p>
            </div>
          </div>

          {/* Filter bar */}
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-col md:flex-row gap-3 justify-between items-center">
            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                placeholder="Search student or class..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 text-xs text-slate-200 pl-9 pr-4 py-2 rounded-xl focus:outline-none focus:border-emerald-500"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="bg-slate-950 border border-slate-800 text-xs text-slate-200 p-2.5 rounded-xl focus:outline-none w-full md:w-auto"
            >
              <option value="All">All Categories</option>
              <option value="Financial Hardship">Financial Hardship</option>
              <option value="Attendance Concern">Attendance Concern</option>
              <option value="Family Distress">Family Distress</option>
              <option value="Emotional Wellbeing">Emotional Wellbeing</option>
              <option value="Academic Support">Academic Support</option>
              <option value="Boarding Welfare">Boarding Welfare</option>
            </select>
          </div>

          {/* Grid of Welfare Cases */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((o) => (
              <div key={o.id} className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                <div className="flex justify-between items-start">
                  <div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-800">
                      {o.category}
                    </span>
                    <h3 className="text-base font-bold text-white mt-1.5">{o.studentName}</h3>
                    <p className="text-xs text-slate-400">{o.classGrade}</p>
                  </div>

                  <select
                    value={o.status}
                    onChange={(e) => handleUpdateStatus(o.id, e.target.value as any)}
                    className="bg-slate-950 border border-slate-800 text-[11px] font-semibold text-slate-300 p-1.5 rounded-lg focus:outline-none"
                  >
                    <option value="Active Monitoring">Active Monitoring</option>
                    <option value="Intervention Active">Intervention Active</option>
                    <option value="Resolved">Resolved</option>
                    <option value="Escalated">Escalated</option>
                  </select>
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800/80 text-xs space-y-1.5">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Observation</span>
                  <p className="text-slate-300 leading-relaxed">{o.description}</p>
                </div>

                <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-800/40 text-xs space-y-1">
                  <span className="text-[10px] font-bold uppercase text-emerald-400 block">Action Plan</span>
                  <p className="text-emerald-200">{o.actionPlan}</p>
                </div>

                {o.outcomesTracked && (
                  <div className="text-[11px] text-slate-400 bg-slate-950/40 p-2 rounded-lg border border-slate-800">
                    <span className="font-bold text-slate-300">Outcome:</span> {o.outcomesTracked}
                  </div>
                )}

                <div className="pt-2 border-t border-slate-800 flex justify-between text-[11px] text-slate-500">
                  <span>Assigned: {o.assignedOfficer}</span>
                  <span>{o.createdAt}</span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Modal: Log Welfare Observation */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 space-y-4 text-white shadow-2xl">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h3 className="font-bold text-base flex items-center gap-2">
                <HeartHandshake className="w-5 h-5 text-emerald-400" />
                <span>Log Welfare &amp; Support Plan</span>
              </h3>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-white text-xs">✕ Close</button>
            </div>
            <form onSubmit={handleCreateObservation} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <input type="text" value={formData.studentName} onChange={(e) => setFormData({ ...formData, studentName: e.target.value })} placeholder="Student Name" className="bg-slate-950 border border-slate-800 p-2.5 rounded-xl text-slate-200" required />
                <input type="text" value={formData.classGrade} onChange={(e) => setFormData({ ...formData, classGrade: e.target.value })} placeholder="Class Grade" className="bg-slate-950 border border-slate-800 p-2.5 rounded-xl text-slate-200" required />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select value={formData.category} onChange={(e) => setFormData({ ...formData, category: e.target.value as any })} className="w-full bg-slate-950 border border-slate-800 p-2.5 rounded-xl text-slate-200">
                  <option value="Financial Hardship">Financial Hardship</option>
                  <option value="Attendance Concern">Attendance Concern</option>
                  <option value="Family Distress">Family Distress</option>
                  <option value="Emotional Wellbeing">Emotional Wellbeing</option>
                  <option value="Academic Support">Academic Support</option>
                  <option value="Boarding Welfare">Boarding Welfare</option>
                </select>
                <select value={formData.concernLevel} onChange={(e) => setFormData({ ...formData, concernLevel: e.target.value as any })} className="w-full bg-slate-950 border border-slate-800 p-2.5 rounded-xl text-slate-200">
                  <option value="Low">Low</option>
                  <option value="Moderate">Moderate</option>
                  <option value="Severe">Severe</option>
                </select>
              </div>
              <textarea rows={3} value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} placeholder="Describe observed student needs..." className="w-full bg-slate-950 border border-slate-800 p-2.5 rounded-xl text-slate-200" required />
              <textarea rows={2} value={formData.actionPlan} onChange={(e) => setFormData({ ...formData, actionPlan: e.target.value })} placeholder="Proposed action plan..." className="w-full bg-slate-950 border border-slate-800 p-2.5 rounded-xl text-slate-200" required />
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold">Save Welfare Plan</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Create Dormitory */}
      {showDormModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <form onSubmit={handleCreateDorm} className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 space-y-3 text-xs text-white">
            <h3 className="font-bold text-base">Register Boarding Dormitory</h3>
            <input required placeholder="Dormitory Name (e.g. Mandela Wing A)" value={dormForm.name} onChange={(e) => setDormForm({ ...dormForm, name: e.target.value })} className="w-full bg-slate-950 border border-slate-800 p-2.5 rounded-xl" />
            <div className="grid grid-cols-3 gap-2">
              <select value={dormForm.gender} onChange={(e) => setDormForm({ ...dormForm, gender: e.target.value as any })} className="bg-slate-950 border border-slate-800 p-2.5 rounded-xl">
                <option value="Mixed">Mixed</option>
                <option value="Boys">Boys</option>
                <option value="Girls">Girls</option>
              </select>
              <select value={dormForm.levelScope} onChange={(e) => setDormForm({ ...dormForm, levelScope: e.target.value as any })} className="bg-slate-950 border border-slate-800 p-2.5 rounded-xl">
                <option value="ALL">All Levels</option>
                <option value="O_LEVEL">O-Level</option>
                <option value="A_LEVEL">A-Level</option>
              </select>
              <input type="number" min={1} value={dormForm.capacity} onChange={(e) => setDormForm({ ...dormForm, capacity: Number(e.target.value) })} className="bg-slate-950 border border-slate-800 p-2.5 rounded-xl" />
            </div>
            <input placeholder="Matron / Warden Name" value={dormForm.matronOrWarden} onChange={(e) => setDormForm({ ...dormForm, matronOrWarden: e.target.value })} className="w-full bg-slate-950 border border-slate-800 p-2.5 rounded-xl" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowDormModal(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold">Save Dormitory</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Allocate Bed */}
      {showBedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <form onSubmit={handleAllocateBed} className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 space-y-3 text-xs text-white">
            <h3 className="font-bold text-base">Allocate Boarding Bed</h3>
            <select value={bedForm.dormitoryId} onChange={(e) => setBedForm({ ...bedForm, dormitoryId: e.target.value })} className="w-full bg-slate-950 border border-slate-800 p-2.5 rounded-xl">
              {dormitories.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.occupiedBeds}/{d.capacity})</option>)}
            </select>
            <select value={bedForm.studentId} onChange={(e) => setBedForm({ ...bedForm, studentId: e.target.value })} className="w-full bg-slate-950 border border-slate-800 p-2.5 rounded-xl">
              {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.classGrade})</option>)}
            </select>
            <input required placeholder="Bed / Bunk Number (e.g. B-14)" value={bedForm.bedNumber} onChange={(e) => setBedForm({ ...bedForm, bedNumber: e.target.value })} className="w-full bg-slate-950 border border-slate-800 p-2.5 rounded-xl" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowBedModal(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold">Allocate Bed</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Issue Exeat Pass */}
      {sectorInfo.sector === 'SECONDARY' && <SecondaryBoardingOpsPanel students={students} />}

      {showExeatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <form onSubmit={handleCreateExeat} className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 space-y-3 text-xs text-white">
            <h3 className="font-bold text-base">Request Student Exeat / Gate Pass</h3>
            <select value={exeatForm.studentId} onChange={(e) => setExeatForm({ ...exeatForm, studentId: e.target.value })} className="w-full bg-slate-950 border border-slate-800 p-2.5 rounded-xl">
              {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.classGrade})</option>)}
            </select>
            <input required placeholder="Reason (e.g. Medical checkup, family event)" value={exeatForm.reason} onChange={(e) => setExeatForm({ ...exeatForm, reason: e.target.value })} className="w-full bg-slate-950 border border-slate-800 p-2.5 rounded-xl" />
            <input required placeholder="Destination" value={exeatForm.destination} onChange={(e) => setExeatForm({ ...exeatForm, destination: e.target.value })} className="w-full bg-slate-950 border border-slate-800 p-2.5 rounded-xl" />
            <input placeholder="Authorized Escort / Guardian" value={exeatForm.escortGuardian} onChange={(e) => setExeatForm({ ...exeatForm, escortGuardian: e.target.value })} className="w-full bg-slate-950 border border-slate-800 p-2.5 rounded-xl" />
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={exeatForm.departureDate} onChange={(e) => setExeatForm({ ...exeatForm, departureDate: e.target.value })} className="bg-slate-950 border border-slate-800 p-2.5 rounded-xl" />
              <input type="date" value={exeatForm.expectedReturnDate} onChange={(e) => setExeatForm({ ...exeatForm, expectedReturnDate: e.target.value })} className="bg-slate-950 border border-slate-800 p-2.5 rounded-xl" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowExeatModal(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-amber-600 text-white font-bold">Submit Exeat Pass</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

