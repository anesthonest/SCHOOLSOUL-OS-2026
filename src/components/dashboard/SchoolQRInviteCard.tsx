import React, { useState, useEffect } from 'react';
import {
  QrCode,
  Users,
  RefreshCw,
  Copy,
  Check,
  Printer,
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react';
import {
  fetchSchoolQRIdentity,
  fetchActiveSchoolInvitation,
  generateSchoolInvitation,
  revokeSchoolInvitation,
  type SchoolQRIdentityResponse,
  type SchoolInvitationInfo,
} from '../../services/qrApi';
import { useAuth } from '../../context/AuthContext';
import { resolveInstitutionSector } from '../../services/sectorConfig';
import { SchoolJoinRequestsModal } from '../modals/SchoolJoinRequestsModal';

export const SchoolQRInviteCard: React.FC = () => {
  const { schoolProfile, activeRole, user, isDevUnrestrictedAccess } = useAuth();
  const { sector } = resolveInstitutionSector(schoolProfile);
  const sectorCommunityLabel =
    sector === 'PRIMARY'
      ? 'Primary & Nursery QR Community'
      : sector === 'HIGHER_EDUCATION'
      ? 'Higher Education & TVET QR Community'
      : 'Secondary QR Community';

  const [activeTab, setActiveTab] = useState<'invite' | 'identity'>('invite');
  const [identityData, setIdentityData] = useState<SchoolQRIdentityResponse | null>(null);
  const [invitationData, setInvitationData] = useState<SchoolInvitationInfo | null>(null);
  const [inviteQrDataUrl, setInviteQrDataUrl] = useState<string>('');
  const [inviteUrl, setInviteUrl] = useState<string>('');
  const [pendingRequestsCount, setPendingRequestsCount] = useState<number>(0);

  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [timeRemaining, setTimeRemaining] = useState<string>('');
  const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);
  const [qrNotice, setQrNotice] = useState<string | null>(null);
  const [showRevokeConfirm, setShowRevokeConfirm] = useState(false);

  const isAdmin =
    isDevUnrestrictedAccess ||
    activeRole === 'Administrator' ||
    activeRole === 'School Owner' ||
    activeRole === 'Head Teacher' ||
    activeRole === 'Headteacher' ||
    activeRole === 'Platform Administrator' ||
    user?.role === 'Administrator' ||
    user?.role === 'Headteacher';

  useEffect(() => {
    loadAll();
  }, []);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [identRes, inviteRes] = await Promise.all([
        fetchSchoolQRIdentity().catch(() => null),
        fetchActiveSchoolInvitation().catch(() => null),
      ]);

      if (identRes) setIdentityData(identRes);
      if (inviteRes) {
        setInvitationData(inviteRes.invitation);
        setInviteQrDataUrl(inviteRes.qrDataUrl);
        setInviteUrl(inviteRes.inviteUrl);
        setPendingRequestsCount(inviteRes.pendingCount || 0);
      }
    } catch (err) {
      console.warn('Failed to load QR data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!invitationData?.expiresAt) {
      setTimeRemaining('');
      return;
    }

    const interval = setInterval(() => {
      const remainingMs = new Date(invitationData.expiresAt).getTime() - Date.now();
      if (remainingMs <= 0) {
        setTimeRemaining('Expired');
      } else {
        const mins = Math.floor(remainingMs / 60000);
        const secs = Math.floor((remainingMs % 60000) / 1000);
        setTimeRemaining(`${mins}:${secs < 10 ? '0' : ''}${secs}`);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [invitationData?.expiresAt]);

  const handleRegenerateInvite = async () => {
    setRegenerating(true);
    setQrNotice(null);
    try {
      const res = await generateSchoolInvitation(15);
      setInvitationData(res.invitation);
      setInviteQrDataUrl(res.qrDataUrl);
      setInviteUrl(res.inviteUrl);
    } catch (err: any) {
      setQrNotice(err.message || 'Could not generate a new invite QR code.');
    } finally {
      setRegenerating(false);
    }
  };

  const handleRevokeInvite = async () => {
    if (!invitationData?.token) return;
    setShowRevokeConfirm(false);
    setRevoking(true);
    setQrNotice(null);
    try {
      await revokeSchoolInvitation(invitationData.token);
      setTimeRemaining('Revoked');
      setInvitationData((prev) => (prev ? { ...prev, status: 'REVOKED' } : null));
      await loadAll();
    } catch (err: any) {
      setQrNotice(err.message || 'Could not turn off the invite QR code.');
    } finally {
      setRevoking(false);
    }
  };

  const handleCopyInviteLink = () => {
    const link = inviteUrl || (invitationData ? `https://schoolsoul.org/join?token=${invitationData.token}` : '');
    if (!link) return;
    navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <QrCode className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {sectorCommunityLabel} QR
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Scan to join or verify authenticity{sector === 'PRIMARY' ? ' · Guardian oversight active' : ''}
              </p>
            </div>
          </div>

          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 self-start">
            <button
              type="button"
              onClick={() => setActiveTab('invite')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'invite'
                  ? 'bg-white dark:bg-[#0b1429] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Join QR
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('identity')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'identity'
                  ? 'bg-white dark:bg-[#0b1429] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Identity QR
            </button>
          </div>
        </div>

        {activeTab === 'invite' && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <span>
                School members scan this QR code to request access; submissions wait in the Administrator Approval Queue.
              </span>
            </p>

            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="relative p-2.5 rounded-xl bg-white border border-slate-200 shrink-0">
                {!loading && inviteQrDataUrl ? (
                  <img
                    src={inviteQrDataUrl}
                    alt="School Join QR Code"
                    className="w-32 h-32 object-contain rounded-lg"
                  />
                ) : (
                  <div className="w-32 h-32 flex items-center justify-center bg-slate-100 rounded-lg text-slate-400">
                    <RefreshCw className="w-5 h-5 animate-spin text-blue-600" />
                  </div>
                )}
              </div>

              <div className="space-y-2.5 flex-1 min-w-0 w-full text-xs">
                <div>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Join Token Code ·{' '}
                    {invitationData?.status === 'REVOKED'
                      ? 'Revoked'
                      : timeRemaining
                      ? `${timeRemaining} remaining`
                      : '15-min validity'}
                  </span>
                  <div className="font-mono font-bold text-slate-900 dark:text-white text-sm tracking-wide break-all mt-0.5">
                    {invitationData?.token || 'INV-SCAN-READY'}
                  </div>
                </div>

                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Target: <strong className="text-slate-800 dark:text-slate-200">{schoolProfile?.schoolName || 'SchoolSoul Institution'}</strong>
                </div>

                <div className="pt-1 flex items-center gap-2 flex-wrap">
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={regenerating}
                      onClick={handleRegenerateInvite}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white font-semibold text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                      <span>Regenerate</span>
                    </button>
                  )}

                  {isAdmin && invitationData && invitationData.status !== 'REVOKED' && (
                    <button
                      type="button"
                      disabled={revoking}
                      onClick={() => setShowRevokeConfirm(true)}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 font-semibold text-xs border border-rose-200 dark:border-rose-800 transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                      <span>{revoking ? 'Stopping...' : 'Stop QR'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleCopyInviteLink}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy Link'}</span>
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setIsJoinModalOpen(true)}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold text-xs border border-slate-200 dark:border-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Join Requests ({pendingRequestsCount})</span>
                    </button>
                  )}
                </div>

                {qrNotice && (
                  <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
                    {qrNotice}
                  </div>
                )}

                {showRevokeConfirm && (
                  <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 space-y-2 text-xs">
                    <p className="font-semibold">
                      Turn off this School Join QR code now? Anyone scanning it afterwards will be blocked.
                    </p>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowRevokeConfirm(false)}
                        className="px-3 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleRevokeInvite}
                        className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                      >
                        Confirm Stop
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'identity' && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <span>
                Official digital stamp for physical school gate banners, letterheads, and report card verification.
              </span>
            </p>

            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="p-2.5 rounded-xl bg-white border border-slate-200 shrink-0">
                {identityData?.qrDataUrl ? (
                  <img
                    src={identityData.qrDataUrl}
                    alt="School Identity QR"
                    className="w-32 h-32 object-contain rounded-lg"
                  />
                ) : (
                  <div className="w-32 h-32 flex items-center justify-center bg-slate-100 rounded-lg text-slate-400">
                    <RefreshCw className="w-5 h-5 animate-spin text-blue-600" />
                  </div>
                )}
              </div>

              <div className="space-y-2 flex-1 w-full text-xs">
                <div>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">School Code</span>
                  <div className="font-mono font-bold text-slate-900 dark:text-white text-sm">
                    {identityData?.schoolQr?.code || 'SCH-ID-UG-001'}
                  </div>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  School: <strong className="text-slate-800 dark:text-slate-200">{schoolProfile?.schoolName || 'SchoolSoul Institution'}</strong>
                </div>

                <div className="pt-1 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white font-semibold text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Identity Badge</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {isJoinModalOpen && (
        <SchoolJoinRequestsModal
          isOpen={isJoinModalOpen}
          onClose={() => setIsJoinModalOpen(false)}
          onUpdated={loadAll}
        />
      )}
    </>
  );
};
