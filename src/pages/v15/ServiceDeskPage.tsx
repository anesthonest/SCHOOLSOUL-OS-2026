import React, { useEffect, useState } from 'react';
import {
  LifeBuoy,
  Plus,
  Sparkles,
  Clock,
  CheckCircle2,
  ArrowUpRight,
  Lock,
  Star,
} from 'lucide-react';
import { enterpriseV15Api, SERVICE_DESK_CATEGORIES } from '../../services/enterpriseV15Api';
import { Modal } from '../../components/common/Modal';

export const ServiceDeskPage: React.FC = () => {
  const [tickets, setTickets] = useState<any[]>([]);
  const [routingRules, setRoutingRules] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>({});
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>('ICT support');
  const [priority, setPriority] = useState('Medium');
  const [isConfidential, setIsConfidential] = useState(false);
  const [advisorySuggestion, setAdvisorySuggestion] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await enterpriseV15Api.getServiceDeskOverview();
      setTickets(data.tickets || []);
      setRoutingRules(data.routingRules || []);
      setAnalytics(data.analytics || {});
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSuggestCategory = async () => {
    if (!subject && !description) return;
    try {
      const res = await enterpriseV15Api.suggestTicketCategory(`${subject} ${description}`);
      setCategory(res.suggestedCategory);
      setAdvisorySuggestion(`Advisory suggestion: ${res.suggestedCategory} -> ${res.recommendedDepartment} (${res.suggestedSlaHours}h SLA). Please confirm before submitting.`);
    } catch {
      // ignore suggestion failure
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const res = await enterpriseV15Api.createServiceTicket({
        category,
        subject,
        description,
        priority,
        isConfidential,
      });
      setShowModal(false);
      setSubject('');
      setDescription('');
      setAdvisorySuggestion(null);
      setIsConfidential(false);
      setSuccessMsg(`Ticket ${res.ticket?.ticketNumber} routed to ${res.ticket?.assignedDepartment}.`);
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
            Unified Institutional Helpdesk &amp; SLA Tracking
          </p>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            Institutional Service Desk
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
            Twelve service categories with automated department routing, SLA countdowns, escalations, confidential ticket isolation, and satisfaction feedback.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="px-4 py-2 min-h-[40px] rounded-xl bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Submit Service Request
        </button>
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

      {/* Analytics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">Open Tickets</span>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">{analytics.openCount || 0}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">Escalated</span>
          <p className="text-2xl font-black text-amber-700 dark:text-amber-400 mt-1 tabular-nums">{analytics.escalatedCount || 0}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">SLA Breaches</span>
          <p className="text-2xl font-black text-rose-700 dark:text-rose-400 mt-1 tabular-nums">{analytics.slaBreachedCount || 0}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">Avg Satisfaction</span>
          <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
            {analytics.avgSatisfaction ? `${analytics.avgSatisfaction} / 5` : '—'}
          </p>
        </div>
      </div>

      {/* Tickets List */}
      <div className="rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading service requests...</div>
        ) : tickets.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No service requests yet. Click &quot;Submit Service Request&quot; to log and route an institutional request.
          </div>
        ) : (
          tickets.map((t) => (
            <div key={t.id} className="p-5 flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400">{t.ticketNumber}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold">{t.category}</span>
                  <span className="text-xs text-slate-500">→ {t.assignedDepartment}</span>
                  {t.isConfidential && (
                    <span className="text-xs font-semibold text-rose-700 dark:text-rose-400 flex items-center gap-1">
                      <Lock className="w-3 h-3" /> Confidential
                    </span>
                  )}
                  {t.slaBreached && (
                    <span className="text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> SLA Breached
                    </span>
                  )}
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.subject}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.requesterName} ({t.requesterRole}) · Status: <strong>{t.status}</strong> · Priority: {t.priority}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {t.status !== 'Resolved' && t.status !== 'Closed' ? (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        await enterpriseV15Api.updateServiceTicket(t.id, { status: 'Escalated', comment: 'Escalated for SLA attention' });
                        loadData();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" /> Escalate
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await enterpriseV15Api.updateServiceTicket(t.id, { status: 'Resolved', comment: 'Resolved via Service Desk' });
                        loadData();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                    </button>
                  </>
                ) : (
                  <div className="flex items-center gap-1.5 text-xs">
                    <Star className="w-3.5 h-3.5 text-amber-500" />
                    <span>{t.satisfactionRating ? `Rated ${t.satisfactionRating}/5` : 'Resolved'}</span>
                    {!t.satisfactionRating && (
                      <button
                        type="button"
                        onClick={async () => {
                          await enterpriseV15Api.updateServiceTicket(t.id, { satisfactionRating: 5 });
                          loadData();
                        }}
                        className="ml-1 px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 font-semibold cursor-pointer"
                      >
                        Rate 5/5
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {routingRules.length > 0 && (
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 text-xs">
          <p className="font-bold mb-2 flex items-center gap-1.5"><LifeBuoy className="w-4 h-4 text-blue-600" /> Custom Routing Overrides</p>
          {routingRules.map((r) => (
            <div key={r.id} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
              <span>{r.category}</span>
              <span className="font-semibold">{r.department} ({r.slaHours}h SLA)</span>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="Submit Institutional Service Request">
        <form onSubmit={handleCreateTicket} className="space-y-3 text-xs">
          <input required placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <textarea rows={3} placeholder="Describe the support issue..." value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={handleSuggestCategory} className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-semibold flex items-center gap-1 cursor-pointer">
              <Sparkles className="w-3.5 h-3.5 text-blue-600" /> Suggest Category (Advisory)
            </button>
          </div>
          {advisorySuggestion && (
            <p className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 text-[11px]">{advisorySuggestion}</p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
              {SERVICE_DESK_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select value={priority} onChange={(e) => setPriority(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
              <option>Low</option>
              <option>Medium</option>
              <option>High</option>
              <option>Urgent</option>
            </select>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={isConfidential} onChange={(e) => setIsConfidential(e.target.checked)} />
            <span>Mark as Confidential (Restricted to authorized officers &amp; requester)</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold">Create Ticket</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
