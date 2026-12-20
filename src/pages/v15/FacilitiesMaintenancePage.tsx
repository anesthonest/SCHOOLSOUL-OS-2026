import React, { useEffect, useState } from 'react';
import {
  Building2,
  Wrench,
  Zap,
  Plus,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  CalendarClock,
  ShieldAlert,
} from 'lucide-react';
import { enterpriseV15Api, MAINTENANCE_STAGES } from '../../services/enterpriseV15Api';
import { formatUGX } from '../../services/financeApi';
import { Modal } from '../../components/common/Modal';

export const FacilitiesMaintenancePage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'facilities' | 'maintenance' | 'preventive' | 'utilities'>('facilities');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [facilities, setFacilities] = useState<any[]>([]);
  const [maintenanceRequests, setMaintenanceRequests] = useState<any[]>([]);
  const [maintenancePlans, setMaintenancePlans] = useState<any[]>([]);
  const [utilityReadings, setUtilityReadings] = useState<any[]>([]);
  const [workshopAssets, setWorkshopAssets] = useState<any[]>([]);
  const [utilityAlerts, setUtilityAlerts] = useState<any[]>([]);

  const [showFacModal, setShowFacModal] = useState(false);
  const [facForm, setFacForm] = useState({ name: '', facilityType: 'Classroom', blockOrFloor: 'Main Block', capacity: 40, condition: 'Good' });

  const [showMntModal, setShowMntModal] = useState(false);
  const [mntForm, setMntForm] = useState({ title: '', facilityId: '', workshopAssetId: '', priority: 'Medium', description: '' });

  const [showUtlModal, setShowUtlModal] = useState(false);
  const [utlForm, setUtlForm] = useState({ utilityType: 'Electricity', meterNumber: 'MAIN-METER', unitsConsumed: 0, costUGX: 0, notes: '' });

  const loadData = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await enterpriseV15Api.getFacilitiesOverview();
      setFacilities(data.facilities || []);
      setMaintenanceRequests(data.maintenanceRequests || []);
      setMaintenancePlans(data.maintenancePlans || []);
      setUtilityReadings(data.utilityReadings || []);
      setWorkshopAssets(data.workshopAssets || []);
      setUtilityAlerts(data.utilityAlerts || []);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await enterpriseV15Api.createFacility(facForm);
      setShowFacModal(false);
      setFacForm({ name: '', facilityType: 'Classroom', blockOrFloor: 'Main Block', capacity: 40, condition: 'Good' });
      setSuccessMsg('Facility registered.');
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleCreateMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await enterpriseV15Api.reportMaintenance({
        title: mntForm.title,
        facilityId: mntForm.facilityId || undefined,
        workshopAssetId: mntForm.workshopAssetId || undefined,
        priority: mntForm.priority,
        description: mntForm.description,
      });
      setShowMntModal(false);
      setMntForm({ title: '', facilityId: '', workshopAssetId: '', priority: 'Medium', description: '' });
      setSuccessMsg('Maintenance work order logged.');
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleRecordUtility = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await enterpriseV15Api.recordUtilityReading({
        ...utlForm,
        unitsConsumed: Number(utlForm.unitsConsumed),
        costUGX: Number(utlForm.costUGX),
      });
      setShowUtlModal(false);
      setUtlForm({ utilityType: 'Electricity', meterNumber: 'MAIN-METER', unitsConsumed: 0, costUGX: 0, notes: '' });
      setSuccessMsg('Utility meter reading recorded.');
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
            Campus Infrastructure &amp; Estates
          </p>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            Facilities, Maintenance &amp; Utilities
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
            Manage classrooms, laboratories, workshops, 8-stage maintenance repairs, TVET equipment safety synchronization, and real meter-based utility logs.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowFacModal(true)}
            className="px-3.5 py-2 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Register Facility
          </button>
          <button
            type="button"
            onClick={() => setShowMntModal(true)}
            className="px-3.5 py-2 min-h-[40px] rounded-xl bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Wrench className="w-4 h-4" /> Report Issue
          </button>
          <button
            type="button"
            onClick={() => setShowUtlModal(true)}
            className="px-3.5 py-2 min-h-[40px] rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Zap className="w-4 h-4" /> Log Utility Meter
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-medium">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-medium">
          {successMsg}
        </div>
      )}

      {utilityAlerts.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-1">
          <p className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" /> Real Utility Consumption Spike Alert
          </p>
          {utilityAlerts.map((a) => (
            <p key={a.key} className="text-xs text-amber-700 dark:text-amber-200">{a.message}</p>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'facilities', label: `Facilities (${facilities.length})` },
          { id: 'maintenance', label: `Work Orders (${maintenanceRequests.length})` },
          { id: 'preventive', label: `Preventive Plans & TVET (${maintenancePlans.length + workshopAssets.length})` },
          { id: 'utilities', label: `Utilities Ledger (${utilityReadings.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'bg-blue-700 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500">Loading facilities...</div>
      ) : activeTab === 'facilities' ? (
        <div className="rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-3 px-4 font-semibold">Code</th>
                <th className="py-3 px-4 font-semibold">Facility</th>
                <th className="py-3 px-4 font-semibold">Type &amp; Block</th>
                <th className="py-3 px-4 font-semibold">Capacity</th>
                <th className="py-3 px-4 font-semibold">Condition</th>
                <th className="py-3 px-4 font-semibold text-right">Safety Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {facilities.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">No facilities registered yet.</td>
                </tr>
              ) : (
                facilities.map((f) => (
                  <tr key={f.id}>
                    <td className="py-3 px-4 font-mono font-bold text-blue-700 dark:text-blue-400">{f.code}</td>
                    <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">{f.name}</td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{f.facilityType} · {f.blockOrFloor}</td>
                    <td className="py-3 px-4 tabular-nums">{f.capacity}</td>
                    <td className="py-3 px-4">
                      <span className={`font-semibold ${f.condition === 'Unsafe' ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                        {f.condition}{f.allocationRestricted ? ' (Blocked from Booking)' : ''}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await enterpriseV15Api.updateFacility(f.id, { condition: f.condition === 'Unsafe' ? 'Good' : 'Unsafe' });
                          loadData();
                        }}
                        className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                      >
                        {f.condition === 'Unsafe' ? 'Mark Safe' : 'Mark Unsafe'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : activeTab === 'maintenance' ? (
        <div className="rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {maintenanceRequests.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No maintenance work orders logged.</div>
          ) : (
            maintenanceRequests.map((m) => {
              const curIdx = MAINTENANCE_STAGES.indexOf(m.stage);
              const nextStage = MAINTENANCE_STAGES[Math.min(curIdx + 1, MAINTENANCE_STAGES.length - 1)];
              return (
                <div key={m.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400">{m.ticketCode}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold">{m.stage}</span>
                      <span className="text-xs text-slate-500">Priority: {m.priority}</span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-1">{m.title}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {m.facilityName ? `Facility: ${m.facilityName} · ` : ''}Reported by {m.reportedByName}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {m.stage !== 'Closed' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await enterpriseV15Api.transitionMaintenance(m.id, { targetStage: nextStage });
                          loadData();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Move to {nextStage}
                      </button>
                    )}
                    {(m.stage === 'Verified' || m.stage === 'Closed') && (
                      <button
                        type="button"
                        onClick={async () => {
                          await enterpriseV15Api.transitionMaintenance(m.id, { action: 'reopen', notes: 'Follow-up required' });
                          loadData();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Reopen
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : activeTab === 'preventive' ? (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-blue-600" /> Preventive Maintenance &amp; TVET Workshop Safety
            </h3>
            <button
              type="button"
              onClick={async () => {
                await enterpriseV15Api.createMaintenancePlan({ title: `Scheduled Safety Inspection (${new Date().toISOString().slice(0, 7)})`, frequencyDays: 30 });
                loadData();
              }}
              className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold cursor-pointer"
            >
              + Add 30-Day Inspection Plan
            </button>
          </div>
          {workshopAssets.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">TVET Workshop Equipment Status</p>
              {workshopAssets.map((wa) => (
                <div key={wa.id} className="flex justify-between items-center py-2 border-b border-slate-100 dark:border-slate-800 text-xs">
                  <span className="font-semibold">{wa.itemName}</span>
                  <span className={wa.condition === 'Out of Service' ? 'text-rose-600 font-bold flex items-center gap-1' : 'text-emerald-700 dark:text-emerald-400 font-semibold'}>
                    {wa.condition === 'Out of Service' && <ShieldAlert className="w-3.5 h-3.5" />}
                    {wa.condition}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Preventive Schedules</p>
            {maintenancePlans.length === 0 ? (
              <p className="text-xs text-slate-500">No preventive plans scheduled yet.</p>
            ) : (
              maintenancePlans.map((p) => (
                <div key={p.id} className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-white">{p.title}</span>
                  <span className="text-slate-500 tabular-nums">Next Due: {p.nextDueDate} · {p.assignedTechnician}</span>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-3 px-4 font-semibold">Date</th>
                <th className="py-3 px-4 font-semibold">Utility</th>
                <th className="py-3 px-4 font-semibold">Meter</th>
                <th className="py-3 px-4 font-semibold">Consumed</th>
                <th className="py-3 px-4 font-semibold">Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {utilityReadings.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">No utility meter readings recorded yet.</td>
                </tr>
              ) : (
                utilityReadings.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4 tabular-nums">{u.readingDate}</td>
                    <td className="py-3 px-4 font-bold">{u.utilityType}</td>
                    <td className="py-3 px-4 font-mono">{u.meterNumber}</td>
                    <td className="py-3 px-4 tabular-nums">{u.unitsConsumed} {u.unit}</td>
                    <td className="py-3 px-4 tabular-nums font-semibold">{formatUGX(u.costUGX || 0)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modals */}
      <Modal isOpen={showFacModal} onClose={() => setShowFacModal(false)} title="Register Facility or Room">
        <form onSubmit={handleCreateFacility} className="space-y-3 text-xs">
          <input required placeholder="Facility Name (e.g. Chemistry Lab 1)" value={facForm.name} onChange={(e) => setFacForm({ ...facForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <div className="grid grid-cols-2 gap-2">
            <select value={facForm.facilityType} onChange={(e) => setFacForm({ ...facForm, facilityType: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
              <option>Classroom</option>
              <option>Science Laboratory</option>
              <option>ICT Lab</option>
              <option>TVET Workshop</option>
              <option>Dormitory / Hostel</option>
              <option>Sanitation Block</option>
            </select>
            <input placeholder="Block / Floor" value={facForm.blockOrFloor} onChange={(e) => setFacForm({ ...facForm, blockOrFloor: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input type="number" placeholder="Capacity" value={facForm.capacity} onChange={(e) => setFacForm({ ...facForm, capacity: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
            <select value={facForm.condition} onChange={(e) => setFacForm({ ...facForm, condition: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
              <option>Good</option>
              <option>Needs Repair</option>
              <option>Unsafe</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowFacModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold">Save Facility</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={showMntModal} onClose={() => setShowMntModal(false)} title="Report Maintenance Issue">
        <form onSubmit={handleCreateMaintenance} className="space-y-3 text-xs">
          <input required placeholder="Issue Title" value={mntForm.title} onChange={(e) => setMntForm({ ...mntForm, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <div className="grid grid-cols-2 gap-2">
            <select value={mntForm.facilityId} onChange={(e) => setMntForm({ ...mntForm, facilityId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
              <option value="">General Campus</option>
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>
            <select value={mntForm.priority} onChange={(e) => setMntForm({ ...mntForm, priority: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
              <option>Low</option>
              <option>Medium</option>
              <option>High</option>
              <option>Urgent</option>
            </select>
          </div>
          <textarea rows={2} placeholder="Description of fault" value={mntForm.description} onChange={(e) => setMntForm({ ...mntForm, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowMntModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold">Submit Work Order</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={showUtlModal} onClose={() => setShowUtlModal(false)} title="Record Real Utility Meter Reading">
        <form onSubmit={handleRecordUtility} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <select value={utlForm.utilityType} onChange={(e) => setUtlForm({ ...utlForm, utilityType: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
              <option>Electricity</option>
              <option>Water</option>
              <option>Fuel</option>
              <option>Gas</option>
            </select>
            <input placeholder="Meter Number" value={utlForm.meterNumber} onChange={(e) => setUtlForm({ ...utlForm, meterNumber: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input type="number" min={0} required placeholder="Units Consumed" value={utlForm.unitsConsumed} onChange={(e) => setUtlForm({ ...utlForm, unitsConsumed: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
            <input type="number" min={0} placeholder="Cost UGX" value={utlForm.costUGX} onChange={(e) => setUtlForm({ ...utlForm, costUGX: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowUtlModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-700 text-white font-semibold">Save Reading</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
