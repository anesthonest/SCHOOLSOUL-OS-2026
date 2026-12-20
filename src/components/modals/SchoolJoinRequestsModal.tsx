import React, { useState, useEffect } from 'react';
import {
  Users,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  X,
  AlertTriangle,
  RefreshCw,
  Search,
  Filter,
  UserCheck,
} from 'lucide-react';
import { API_BASE, getAuthHeaders } from '../../services/api';

interface JoinRequest {
  id: string;
  schoolId: string;
  schoolName?: string;
  fullName: string;
  username: string;
  email?: string;
  phone?: string;
  memberCategory?: string;
  requestedRole: string;
  effectiveRole?: string;
  approvedRole?: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
  requestOrigin?: string;
  invitationToken?: string;
  employeeNumber?: string;
  notes?: string;
  requestedAt: string;
  reviewerComment?: string;
  decisionReason?: string;
  // Role-specific fields
  dateOfBirth?: string;
  classGrade?: string;
  stream?: string;
  admissionNumber?: string;
  relationship?: string;
  childName?: string;
  childAdmissionNumber?: string;
  childClass?: string;
  department?: string;
  subjectsTaught?: string | string[];
  staffCategory?: string;
  jobTitle?: string;
  staffId?: string;
  position?: string;
  requiresAdminVerification?: boolean;
}

interface SchoolJoinRequestsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUpdated?: () => void;
}

export const SchoolJoinRequestsModal: React.FC<SchoolJoinRequestsModalProps> = ({
  isOpen,
  onClose,
  onUpdated,
}) => {
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [selectedRoleOverride, setSelectedRoleOverride] = useState<Record<string, string>>({});
  const [reviewComment, setReviewComment] = useState<Record<string, string>>({});
  const [rejectTarget, setRejectTarget] = useState<JoinRequest | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('Information could not be verified by administration');

  useEffect(() => {
    if (isOpen) {
      loadRequests();
    }
  }, [isOpen, statusFilter]);

  const loadRequests = async () => {
    setLoading(true);
    setActionError(null);
    try {
      const headers = getAuthHeaders();
      const res = await fetch(`${API_BASE}/users/approval-requests?status=${statusFilter}`, {
        headers,
      });
      if (res.ok) {
        const data = await res.json();
        setRequests(data.requests || []);
      }
    } catch (err: any) {
      setActionError(err.message || 'Failed to load join requests.');
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (req: JoinRequest) => {
    setProcessingId(req.id);
    setActionError(null);
    setActionSuccess(null);

    const effectiveRole = selectedRoleOverride[req.id] || req.requestedRole || 'Teacher';
    const comment = reviewComment[req.id] || 'Approved by School Administrator via QR Queue';

    try {
      const headers = getAuthHeaders();
      const res = await fetch(`${API_BASE}/users/approval-requests/${req.id}/approve`, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          effectiveRole,
          comment,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Approval failed' }));
        throw new Error(err.error || `HTTP ${res.status}`);
      }

      setActionSuccess(`Approved ${req.fullName} as ${effectiveRole}. Access has been activated.`);
      await loadRequests();
      if (onUpdated) onUpdated();
    } catch (err: any) {
      setActionError(err.message || 'Failed to approve request.');
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (req: JoinRequest) => {
    setProcessingId(req.id);
    setActionError(null);
    setActionSuccess(null);

    try {
      const headers = getAuthHeaders();
      const res = await fetch(`${API_BASE}/users/approval-requests/${req.id}/reject`, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          reason: rejectReason.trim() || 'Information could not be verified',
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Rejection failed' }));
        throw new Error(err.error || `HTTP ${res.status}`);
      }

      setActionSuccess(`Rejected join request for ${req.fullName}.`);
      setRejectTarget(null);
      await loadRequests();
      if (onUpdated) onUpdated();
    } catch (err: any) {
      setActionError(err.message || 'Failed to reject request.');
    } finally {
      setProcessingId(null);
    }
  };

  if (!isOpen) return null;

  const pendingCount = requests.filter((r) => r.status === 'PENDING_APPROVAL').length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-3xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900/90">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                QR Join & Account Approval Queue
                {pendingCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 text-xs font-bold">
                    {pendingCount} Pending
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Authoritative verification gate. No user receives school access without explicit administrative approval.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="px-6 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-500 dark:text-slate-400">Filter Status:</span>
            {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 rounded-lg font-bold transition cursor-pointer ${
                  statusFilter === st
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <button
            onClick={loadRequests}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white flex items-center gap-1 cursor-pointer font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Feedback banners */}
        {actionSuccess && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionSuccess}</span>
          </div>
        )}

        {actionError && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {/* Request List */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1">
          {loading && requests.length === 0 ? (
            <div className="py-12 text-center text-slate-400 space-y-2">
              <RefreshCw className="w-6 h-6 mx-auto animate-spin text-indigo-500" />
              <p className="text-xs">Loading pending join requests...</p>
            </div>
          ) : requests.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs space-y-2">
              <ShieldCheck className="w-8 h-8 mx-auto text-emerald-500" />
              <p className="font-bold text-slate-700 dark:text-slate-300">Approval Queue Clear</p>
              <p className="text-[11px]">There are currently no {statusFilter.toLowerCase()} join requests awaiting verification.</p>
            </div>
          ) : (
            requests.map((r) => {
              const isPending = r.status === 'PENDING_APPROVAL';
              const isProcessing = processingId === r.id;

              return (
                <div
                  key={r.id}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-3 transition-all"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900 dark:text-white text-sm">
                          {r.fullName}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold">
                          Requested: {r.requestedRole}
                        </span>
                        {r.requestOrigin === 'QR_INVITATION' && (
                          <span className="px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300 text-[10px] font-mono font-semibold">
                            QR Invite #{r.invitationToken || 'Verified'}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            r.status === 'PENDING_APPROVAL'
                              ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-400 dark:border-amber-800'
                              : r.status === 'APPROVED'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-400 dark:border-emerald-800'
                              : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-400 dark:border-rose-800'
                          }`}
                        >
                          {r.status}
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-3 flex-wrap">
                        {r.phone && <span>Phone: {r.phone}</span>}
                        {r.email && <span>Email: {r.email}</span>}
                        {r.employeeNumber && <span>ID: {r.employeeNumber}</span>}
                        <span>Requested: {new Date(r.requestedAt).toLocaleDateString()}</span>
                      </div>

                      {/* Role-Specific Credential Breakdown */}
                      <div className="mt-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] space-y-1">
                        {r.memberCategory === 'Student' && (
                          <div className="flex items-center gap-3 flex-wrap text-blue-700 dark:text-blue-300">
                            <span className="font-bold">Student Record:</span>
                            {r.classGrade && <span>Class: <strong>{r.classGrade}</strong> ({r.stream || 'Stream A'})</span>}
                            {r.admissionNumber && <span>LIN/Admission: <strong>{r.admissionNumber}</strong></span>}
                            {r.dateOfBirth && <span>DOB: {r.dateOfBirth}</span>}
                          </div>
                        )}

                        {r.memberCategory === 'Parent' && (
                          <div className="flex items-center gap-3 flex-wrap text-emerald-700 dark:text-emerald-300">
                            <span className="font-bold">Parent / Guardian:</span>
                            <span>Relationship: <strong>{r.relationship || 'Guardian'}</strong></span>
                            {r.childName && <span>Linked Child: <strong>{r.childName}</strong></span>}
                            {r.childAdmissionNumber && <span>Child LIN: <strong>{r.childAdmissionNumber}</strong></span>}
                            {r.childClass && <span>Child Class: {r.childClass}</span>}
                          </div>
                        )}

                        {r.memberCategory === 'Teacher' && (
                          <div className="flex items-center gap-3 flex-wrap text-purple-700 dark:text-purple-300">
                            <span className="font-bold">Teacher Qualifications:</span>
                            {r.department && <span>Dept: <strong>{r.department}</strong></span>}
                            {r.subjectsTaught && <span>Subjects: <strong>{Array.isArray(r.subjectsTaught) ? r.subjectsTaught.join(', ') : r.subjectsTaught}</strong></span>}
                            {r.employeeNumber && <span>Staff No: {r.employeeNumber}</span>}
                          </div>
                        )}

                        {r.memberCategory === 'Staff' && (
                          <div className="flex items-center gap-3 flex-wrap text-amber-700 dark:text-amber-300">
                            <span className="font-bold">Operational Staff:</span>
                            {r.staffCategory && <span>Category: <strong>{r.staffCategory}</strong></span>}
                            {r.jobTitle && <span>Duties: <strong>{r.jobTitle}</strong></span>}
                            {r.employeeNumber && <span>Staff ID: {r.employeeNumber}</span>}
                          </div>
                        )}

                        {r.memberCategory === 'Administrator' && (
                          <div className="flex items-center gap-3 flex-wrap text-rose-700 dark:text-rose-300">
                            <span className="font-bold">Executive / Leadership:</span>
                            {r.position && <span>Designation: <strong>{r.position}</strong></span>}
                            {r.staffId && <span>Staff ID: {r.staffId}</span>}
                            <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950 font-bold text-[10px]">
                              Requires In-Person Clearance
                            </span>
                          </div>
                        )}
                      </div>

                      {r.notes && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 bg-slate-100 dark:bg-slate-900/60 p-2 rounded-lg border border-slate-200 dark:border-slate-800 italic">
                          "{r.notes}"
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Actions for pending requests */}
                  {isPending && (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          Final Role:
                        </label>
                        <select
                          value={selectedRoleOverride[r.id] || r.requestedRole}
                          onChange={(e) =>
                            setSelectedRoleOverride({ ...selectedRoleOverride, [r.id]: e.target.value })
                          }
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white"
                        >
                          <option value="Teacher">Teacher</option>
                          <option value="Student">Student</option>
                          <option value="Parent">Parent / Guardian</option>
                          <option value="Staff">General Staff</option>
                          <option value="Administrator">Administrator</option>
                        </select>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          disabled={isProcessing}
                          onClick={() => {
                            setRejectTarget(r);
                            setRejectReason('Information could not be verified by administration');
                          }}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-200 hover:bg-rose-100 dark:bg-slate-700 dark:hover:bg-rose-950/60 text-slate-700 dark:text-slate-300 hover:text-rose-600 font-bold text-xs transition cursor-pointer"
                        >
                          Reject
                        </button>
                        <button
                          disabled={isProcessing}
                          onClick={() => handleApprove(r)}
                          className="min-h-[40px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 transition cursor-pointer flex items-center gap-1.5"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve Access</span>
                        </button>
                      </div>

                      {rejectTarget?.id === r.id && (
                        <div className="w-full mt-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 space-y-2">
                          <label className="block text-[11px] font-bold text-rose-800 dark:text-rose-200">
                            Reason for rejecting {r.fullName}:
                          </label>
                          <input
                            type="text"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            className="w-full px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 text-slate-900 dark:text-white"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setRejectTarget(null)}
                              className="px-3 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={isProcessing}
                              onClick={() => handleReject(r)}
                              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                            >
                              Confirm Reject
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
