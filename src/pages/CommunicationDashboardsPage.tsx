import React, { useState, useEffect, useMemo } from 'react';
import {
  LayoutDashboard,
  MessageSquare,
  Bell,
  Calendar,
  HelpCircle,
  RefreshCw,
  ArrowRight,
  Lock,
  Send,
  Filter,
  X,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { fetchWorkspaceDashboard, type WorkspaceDashboardPayload } from '../services/workspaceApi';
import {
  getAnnouncements,
  getConversations,
  getHelpDeskTickets,
  getPtmSlots,
  getSmsLogs,
  getWhatsAppLogs,
  getSchoolEvents,
} from '../services/communicationApi';
import { normalizeRole } from '../security/accessControl';
import { getSectorTerminology } from '../services/sectorConfig';
import type {
  Announcement,
  MessageConversation,
  HelpDeskTicket,
  ParentTeacherMeetingSlot,
  SmsLog,
  WhatsAppLog,
  SchoolEventItem,
} from '../types';

interface CommunicationDashboardsPageProps {
  onNavigate?: (view: string) => void;
}

type CommRoleView = 'Leadership' | 'Teacher' | 'Parent';
type ChannelFilter = 'ALL' | 'SMS' | 'WHATSAPP' | 'NOTICES' | 'MESSAGES';

const EXECUTIVE_ROLES = new Set([
  'Administrator',
  'Super Administrator',
  'ICT Administrator',
  'School Owner',
  'Vice Chancellor',
  'Academic Registrar',
]);

export const CommunicationDashboardsPage: React.FC<CommunicationDashboardsPageProps> = ({ onNavigate }) => {
  const { user, activeRole, schoolProfile } = useAuth();
  const terms = getSectorTerminology(schoolProfile);
  const normalizedRole = normalizeRole(activeRole || user?.role || '');
  const canSwitchPreview = EXECUTIVE_ROLES.has(normalizedRole);

  const defaultPerspective: CommRoleView =
    normalizedRole === 'Parent' || normalizedRole === 'Student'
      ? 'Parent'
      : normalizedRole === 'Teacher' || normalizedRole === 'Class Teacher' || normalizedRole === 'Lecturer' || normalizedRole === 'Dean' || normalizedRole === 'Department Head'
      ? 'Teacher'
      : 'Leadership';

  const [roleView, setRoleView] = useState<CommRoleView>(defaultPerspective);
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('ALL');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [workspace, setWorkspace] = useState<WorkspaceDashboardPayload | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [conversations, setConversations] = useState<MessageConversation[]>([]);
  const [tickets, setTickets] = useState<HelpDeskTicket[]>([]);
  const [ptmSlots, setPtmSlots] = useState<ParentTeacherMeetingSlot[]>([]);
  const [smsLogs, setSmsLogs] = useState<SmsLog[]>([]);
  const [whatsAppLogs, setWhatsAppLogs] = useState<WhatsAppLog[]>([]);
  const [schoolEvents, setSchoolEvents] = useState<SchoolEventItem[]>([]);
  const [previewItem, setPreviewItem] = useState<{
    title: string;
    channel: string;
    subtitle: string;
    body: string;
    targetView?: string;
  } | null>(null);

  useEffect(() => {
    setRoleView(defaultPerspective);
  }, [defaultPerspective]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [ws, anns, convs, tks, slots, sms, wa, evts] = await Promise.all([
        fetchWorkspaceDashboard(user, activeRole),
        getAnnouncements().catch(() => [] as Announcement[]),
        getConversations().catch(() => [] as MessageConversation[]),
        getHelpDeskTickets().catch(() => [] as HelpDeskTicket[]),
        getPtmSlots().catch(() => [] as ParentTeacherMeetingSlot[]),
        getSmsLogs().catch(() => [] as SmsLog[]),
        getWhatsAppLogs().catch(() => [] as WhatsAppLog[]),
        getSchoolEvents().catch(() => [] as SchoolEventItem[]),
      ]);
      setWorkspace(ws);
      setAnnouncements(anns);
      setConversations(convs);
      setTickets(tks);
      setPtmSlots(slots);
      setSmsLogs(sms);
      setWhatsAppLogs(wa);
      setSchoolEvents(evts);
    } catch (err) {
      console.error('Failed to load communication overview:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user?.id, activeRole]);

  const activeView: CommRoleView = canSwitchPreview ? roleView : defaultPerspective;
  const schoolName = workspace?.school?.schoolName || schoolProfile?.schoolName || 'SchoolSoul OS';
  const serverNotices = workspace?.notices || [];
  const linkedChildren = workspace?.linkedChildren || [];

  const matchesDate = (dateStr?: string) => {
    if (!dateFilter) return true;
    if (!dateStr) return false;
    return dateStr.slice(0, 10) === dateFilter;
  };

  const filteredSms = useMemo(() => smsLogs.filter((s) => matchesDate(s.sentAt)), [smsLogs, dateFilter]);
  const filteredWa = useMemo(() => whatsAppLogs.filter((w) => matchesDate(w.sentAt)), [whatsAppLogs, dateFilter]);
  const filteredAnnouncements = useMemo(
    () => announcements.filter((a) => matchesDate(a.createdAt)),
    [announcements, dateFilter]
  );
  const filteredServerNotices = useMemo(
    () => serverNotices.filter((n: any) => matchesDate(n.createdAt || n.date)),
    [serverNotices, dateFilter]
  );
  const filteredConversations = useMemo(
    () => conversations.filter((c) => matchesDate(c.lastMessageTimestamp)),
    [conversations, dateFilter]
  );
  const filteredEvents = useMemo(
    () => schoolEvents.filter((e) => matchesDate(e.startDate)),
    [schoolEvents, dateFilter]
  );

  const openTickets = tickets.filter((t) => t.status !== 'Resolved' && t.status !== 'Closed');
  const bookedPtm = ptmSlots.filter((s) => s.isBooked);

  const totalDispatched = filteredSms.length + filteredWa.length;
  const deliveredSmsCount = filteredSms.filter((s) => s.status === 'Delivered' || s.status === 'Sent').length;
  const deliveredWaCount = filteredWa.filter(
    (w) => w.providerStatus === 'Delivered' || w.providerStatus === 'Read' || w.providerStatus === 'Sent'
  ).length;
  const deliveryRatePercent =
    totalDispatched > 0 ? Math.round(((deliveredSmsCount + deliveredWaCount) / totalDispatched) * 100) : 0;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[360px]">
        <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
        <div>
          <div className="text-xs font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-2">
            <LayoutDashboard className="w-4 h-4" />
            <span>{schoolName}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            Communication and Notices Overview
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Real {terms.institutionNoun.toLowerCase()} announcements, SMS &amp; WhatsApp delivery telemetry, {terms.isHigherEd ? 'academic consultations' : 'PTMs'}, messages, and help requests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          <button
            onClick={loadData}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>

          {canSwitchPreview && (
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
              {(['Leadership', 'Teacher', 'Parent'] as const).map((view) => (
                <button
                  key={view}
                  onClick={() => setRoleView(view)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    activeView === view
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {view === 'Teacher' ? terms.educatorSingular : view === 'Parent' && terms.isHigherEd ? 'Student / Sponsor' : view}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mr-2">
            <Filter className="w-3.5 h-3.5" /> Channel:
          </span>
          {(['ALL', 'SMS', 'WHATSAPP', 'NOTICES', 'MESSAGES'] as const).map((ch) => (
            <button
              key={ch}
              onClick={() => setChannelFilter(ch)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                channelFilter === ch
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {ch === 'ALL' ? 'All Channels' : ch}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Date:</label>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200"
          />
          {dateFilter && (
            <button
              onClick={() => setDateFilter('')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Real Metric Counters */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
            SMS + WhatsApp Sent
          </span>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 font-mono tabular-nums">
            {totalDispatched}
          </p>
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 font-semibold font-mono tabular-nums">
            {deliveryRatePercent}% Delivery Rate
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
            {terms.institutionNoun} Notices
          </span>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 font-mono tabular-nums">
            {filteredServerNotices.length + filteredAnnouncements.length}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {filteredEvents.length} Scheduled Event(s)
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
            Message Conversations
          </span>
          <p className="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1 font-mono tabular-nums">
            {filteredConversations.length}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">Active threads</p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
            Booked Meetings
          </span>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 font-mono tabular-nums">
            {bookedPtm.length}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            Of {ptmSlots.length} total slots
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 col-span-2 md:col-span-1">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
            Open Help Requests
          </span>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1 font-mono tabular-nums">
            {openTickets.length}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {tickets.length} Total ticket(s)
          </p>
        </div>
      </div>

      {/* LEADERSHIP VIEW */}
      {activeView === 'Leadership' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {(channelFilter === 'ALL' || channelFilter === 'NOTICES') && (
              <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Bell className="w-4 h-4 text-blue-500" /> Published Announcements &amp; Events
                  </h2>
                  {onNavigate && (
                    <button
                      onClick={() => onNavigate('announcements')}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      Open Notices <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {filteredServerNotices.length === 0 && filteredAnnouncements.length === 0 && filteredEvents.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                    No announcements or events matching the current filter.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {filteredServerNotices.slice(0, 3).map((n: any) => (
                      <button
                        type="button"
                        key={n.id}
                        onClick={() =>
                          setPreviewItem({
                            title: n.title,
                            channel: 'Official Notice',
                            subtitle: n.category || 'School Notice',
                            body: n.content || 'Official notice published to school portal.',
                            targetView: 'announcements',
                          })
                        }
                        className="w-full text-left p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 transition text-xs cursor-pointer"
                      >
                        <div className="font-bold text-slate-900 dark:text-white">{n.title}</div>
                        <p className="text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">{n.content || n.category}</p>
                      </button>
                    ))}
                    {filteredAnnouncements.slice(0, 3).map((a) => (
                      <button
                        type="button"
                        key={a.id}
                        onClick={() =>
                          setPreviewItem({
                            title: a.title,
                            channel: a.category,
                            subtitle: `${a.authorName} (${a.authorRole})`,
                            body: a.content,
                            targetView: 'announcements',
                          })
                        }
                        className="w-full text-left p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 transition text-xs cursor-pointer"
                      >
                        <div className="font-bold text-slate-900 dark:text-white">{a.title}</div>
                        <p className="text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">{a.content}</p>
                      </button>
                    ))}
                    {filteredEvents.slice(0, 2).map((evt) => (
                      <button
                        type="button"
                        key={evt.id}
                        onClick={() =>
                          setPreviewItem({
                            title: evt.title,
                            channel: 'School Event',
                            subtitle: `${evt.startDate} • ${evt.startTime} @ ${evt.location}`,
                            body: evt.description,
                            targetView: 'events-management',
                          })
                        }
                        className="w-full text-left p-3 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200/70 dark:border-blue-900/50 hover:border-blue-400 transition text-xs cursor-pointer"
                      >
                        <div className="font-bold text-slate-900 dark:text-white flex items-center justify-between">
                          <span>{evt.title}</span>
                          <span className="text-[11px] text-blue-600 dark:text-blue-400">{evt.startDate}</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400 mt-0.5">{evt.location}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 text-amber-500" /> Support &amp; Help Requests
                </h2>
                {onNavigate && (
                  <button
                    onClick={() => onNavigate('help-centre')}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    Open Help Centre <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {tickets.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  No support requests recorded.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {tickets.slice(0, 5).map((t) => (
                    <button
                      type="button"
                      key={t.id}
                      onClick={() =>
                        setPreviewItem({
                          title: t.subject,
                          channel: `Help Ticket (${t.status})`,
                          subtitle: `${t.ticketNumber} • ${t.requesterName} (${t.requesterRole})`,
                          body: t.description,
                          targetView: 'help-centre',
                        })
                      }
                      className="w-full text-left p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-amber-400 transition flex items-start justify-between gap-3 text-xs cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white">{t.subject}</div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {t.ticketNumber} &bull; {t.requesterName}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-[11px] shrink-0">
                        {t.status}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* SMS & WhatsApp Dispatch Telemetry Feed */}
          {(channelFilter === 'ALL' || channelFilter === 'SMS' || channelFilter === 'WHATSAPP') && (
            <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Send className="w-4 h-4 text-emerald-500" /> SMS &amp; WhatsApp Dispatch Logs
                </h2>
                {onNavigate && (
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => onNavigate('sms-engine')}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      SMS Engine <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => onNavigate('whatsapp-integration')}
                      className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      WhatsApp Console <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => onNavigate('direct-messaging')}
                      className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      Messaging <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(channelFilter === 'ALL' || channelFilter === 'SMS') && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <span>Recent SMS Dispatches ({filteredSms.length})</span>
                      <span>
                        {filteredSms.length > 0
                          ? `${Math.round((deliveredSmsCount / filteredSms.length) * 100)}% delivered`
                          : '0% delivered'}
                      </span>
                    </div>
                    {filteredSms.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 py-3">No SMS dispatches found.</p>
                    ) : (
                      filteredSms.slice(0, 4).map((s) => (
                        <button
                          type="button"
                          key={s.id}
                          onClick={() =>
                            setPreviewItem({
                              title: `SMS to ${s.recipientName}`,
                              channel: `SMS (${s.provider})`,
                              subtitle: `${s.recipientPhone} • ${s.triggerType}`,
                              body: s.messageText,
                              targetView: 'sms-engine',
                            })
                          }
                          className="w-full text-left p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-400 transition text-xs cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900 dark:text-white">{s.recipientName}</span>
                            <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold text-[11px] flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> {s.status}
                            </span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-400 mt-1 line-clamp-1">{s.messageText}</p>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {(channelFilter === 'ALL' || channelFilter === 'WHATSAPP') && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <span>Recent WhatsApp Messages ({filteredWa.length})</span>
                      <span>
                        {filteredWa.length > 0
                          ? `${Math.round((deliveredWaCount / filteredWa.length) * 100)}% delivered/read`
                          : '0% delivered/read'}
                      </span>
                    </div>
                    {filteredWa.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 py-3">No WhatsApp messages found.</p>
                    ) : (
                      filteredWa.slice(0, 4).map((w) => (
                        <button
                          type="button"
                          key={w.id}
                          onClick={() =>
                            setPreviewItem({
                              title: `WhatsApp to ${w.recipientName}`,
                              channel: `WhatsApp (${w.providerStatus})`,
                              subtitle: `${w.recipientPhone} • Template: ${w.templateName}`,
                              body: w.messageContent,
                              targetView: 'whatsapp-integration',
                            })
                          }
                          className="w-full text-left p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-emerald-400 transition text-xs cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900 dark:text-white">{w.recipientName}</span>
                            <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold text-[11px]">
                              {w.providerStatus}
                            </span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-400 mt-1 line-clamp-1">{w.messageContent}</p>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TEACHER VIEW */}
      {activeView === 'Teacher' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-blue-500" /> {terms.isHigherEd ? 'Student & Course Messages' : 'Parent & Class Messages'}
              </h2>
              {onNavigate && (
                <button
                  onClick={() => onNavigate('direct-messaging')}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  Open Inbox <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {filteredConversations.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">No active conversations yet.</p>
            ) : (
              <div className="space-y-2">
                {filteredConversations.slice(0, 6).map((c) => (
                  <button
                    type="button"
                    key={c.id}
                    onClick={() =>
                      setPreviewItem({
                        title: c.title,
                        channel: c.conversationType,
                        subtitle: c.participantNames.join(', '),
                        body: c.lastMessageText,
                        targetView: 'direct-messaging',
                      })
                    }
                    className="w-full text-left p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-400 transition text-xs cursor-pointer"
                  >
                    <p className="font-bold text-slate-900 dark:text-white">{c.title}</p>
                    <p className="text-slate-600 dark:text-slate-400 mt-0.5 truncate">{c.lastMessageText}</p>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Calendar className="w-4 h-4 text-emerald-500" /> {terms.isHigherEd ? 'Advisor & Office Hour Slots' : 'Parent-Teacher Meeting Slots'}
              </h2>
              {onNavigate && (
                <button
                  onClick={() => onNavigate('ptm-meetings')}
                  className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  Manage {terms.isHigherEd ? 'Consultations' : 'PTMs'} <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {ptmSlots.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">No meeting slots scheduled.</p>
            ) : (
              <div className="space-y-2">
                {ptmSlots.slice(0, 6).map((slot) => (
                  <div
                    key={slot.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">
                        {slot.date} &bull; {slot.startTime} - {slot.endTime}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">
                        {slot.isBooked
                          ? `${slot.parentName || 'Parent'} (${slot.studentName || 'Student'})`
                          : `${slot.teacherName} (${slot.subject})`}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        slot.isBooked
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {slot.isBooked ? 'Booked' : 'Open'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PARENT VIEW */}
      {activeView === 'Parent' && (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Your Child Updates &amp; School Notices
            </h2>
            {onNavigate && (
              <button
                onClick={() => onNavigate('parent-portal')}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
              >
                Open Parent Portal
              </button>
            )}
          </div>

          {linkedChildren.length === 0 ? (
            <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center space-y-1.5">
              <Lock className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                No linked children found on this account yet.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                School-wide notices still appear below once published.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {linkedChildren.map((child) => {
                const totalDays = child.attendanceSummary?.totalDays ?? 0;
                const attendancePct = totalDays > 0 ? child.attendanceSummary?.attendanceRate ?? 0 : 0;
                return (
                  <div
                    key={child.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                  >
                    <p className="font-bold text-slate-900 dark:text-white">
                      {child.fullName} ({child.classGrade})
                    </p>
                    <p className="text-slate-600 dark:text-slate-400">
                      Attendance: {attendancePct}% ({child.attendanceSummary?.presentDays ?? 0} of {totalDays} days marked)
                    </p>
                    <p className="text-slate-600 dark:text-slate-400">
                      Fee Balance: UGX {Number(child.feeSummary?.outstandingBalanceUGX || 0).toLocaleString()}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {filteredServerNotices.length > 0 && (
            <div className="space-y-2 pt-2">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                School Notices
              </h3>
              {filteredServerNotices.slice(0, 5).map((n: any) => (
                <div
                  key={n.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                >
                  <p className="font-bold text-slate-900 dark:text-white">{n.title}</p>
                  {n.content && <p className="text-slate-600 dark:text-slate-400 mt-0.5">{n.content}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  {previewItem.channel}
                </span>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">{previewItem.title}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{previewItem.subtitle}</p>
              </div>
              <button
                onClick={() => setPreviewItem(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {previewItem.body}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                onClick={() => setPreviewItem(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Close
              </button>
              {onNavigate && previewItem.targetView && (
                <button
                  onClick={() => {
                    const target = previewItem.targetView!;
                    setPreviewItem(null);
                    onNavigate(target);
                  }}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  Open Module <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

