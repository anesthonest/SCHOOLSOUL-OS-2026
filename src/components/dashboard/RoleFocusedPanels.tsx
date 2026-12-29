import React from 'react';
import {
  Users,
  GraduationCap,
  Wallet,
  Receipt,
  CheckSquare,
  FileSpreadsheet,
  Briefcase,
  Activity,
  Award,
  ArrowRight,
  BookOpen,
} from 'lucide-react';
import type { WorkspaceDashboardPayload } from '../../services/workspaceApi';
import { formatUGX } from '../../services/financeApi';
import { EmptyState } from '../ui/EmptyState';

interface RoleFocusedPanelsProps {
  workspace: WorkspaceDashboardPayload;
  onNavigate: (view: string) => void;
}

export const RoleFocusedPanels: React.FC<RoleFocusedPanelsProps> = ({ workspace, onNavigate }) => {
  const { workspaceType, specificRoleView } = workspace.user;
  const sector = workspace.sectorConfig?.sector || 'SECONDARY';
  const terms = workspace.terminology;
  const isHigherEd = sector === 'HIGHER_EDUCATION';
  const isPrimary = sector === 'PRIMARY';
  const learnerSingular = terms?.learnerSingular || (isPrimary ? 'Pupil' : 'Student');
  const learnerPlural = terms?.learnerPlural || (isPrimary ? 'Pupils' : 'Students');
  const cohortPlural = terms?.cohortPlural || (isHigherEd ? 'Programmes & Levels' : 'Classes');
  const unitPlural = terms?.unitPlural || (isHigherEd ? 'Courses' : isPrimary ? 'Learning Areas' : 'Subjects');
  const educatorPlural = terms?.educatorPlural || (isHigherEd ? 'Lecturers' : 'Teachers');
  const reportLabel = terms?.reportLabel || (isHigherEd ? 'Transcript' : 'Report Card');
  const aLevelAllowed = sector === 'SECONDARY' && workspace.campusServices?.enableALevelCombinations !== false;

  // =========================================================================
  // 1. PARENT WORKSPACE
  // =========================================================================
  if (workspaceType === 'PARENT') {
    const children = workspace.linkedChildren || [];
    return (
      <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            My Linked Children
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('parent-portal')}
            className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
          >
            Open Parent Portal
          </button>
        </div>

        {children.length === 0 ? (
          <EmptyState
            title="No Children Linked to This Account Yet"
            description="Ask the school office or headteacher to link your child's student profile to your parent phone or email."
            actionLabel="Contact School Office"
            onAction={() => onNavigate('direct-messaging')}
          />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {children.map((child: any) => (
              <div key={child.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {child.fullName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {child.classGrade} {child.stream ? `· ${child.stream}` : ''} · {child.admissionNumber || child.studentId}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {child.status}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-3 text-xs pt-1">
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Attendance</span>
                    <strong className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {typeof child.attendanceSummary?.attendanceRate === 'number'
                        ? `${child.attendanceSummary.attendanceRate}%`
                        : 'Not Recorded'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Fee Balance</span>
                    <strong className="text-sm font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                      {formatUGX(child.feeSummary?.outstandingBalanceUGX || 0)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">{reportLabel}s</span>
                    <strong className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {child.reportCards?.length || 0} ready
                    </strong>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate(isHigherEd ? 'certificates-transcripts' : 'report-cards')}
                    className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    View {reportLabel}s
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('student-fee-accounts')}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Fee Statement
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('receipts-management')}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Receipts
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // 2. STUDENT WORKSPACE
  // =========================================================================
  if (workspaceType === 'STUDENT') {
    const sp = workspace.studentProfile || {};
    const me = sp.profile;
    return (
      <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            My Academic Workspace
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('v9-student-portfolio')}
            className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
          >
            Open My Portfolio
          </button>
        </div>

        {!me ? (
          <EmptyState
            title="Student Record Not Linked Yet"
            description="Ask the school office to verify your student admission number with your login account."
            actionLabel="School Helpdesk"
            onAction={() => onNavigate('help-centre')}
          />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-3 border-b border-slate-100 dark:border-slate-800 text-xs">
              <div>
                <p className="text-slate-500 dark:text-slate-400">{learnerSingular} Name &amp; Number</p>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">{me.fullName}</p>
                <p className="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {me.admissionNumber || me.studentId} · {me.classGrade} {me.stream || ''}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">
                  {isHigherEd ? 'Lecture Attendance Rate' : isPrimary ? 'Daily Roll Call Rate' : 'Attendance Rate'}
                </p>
                <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
                  {sp.attendanceSummary?.attendanceRate ?? 100}%
                </p>
                <p className="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  Present {sp.attendanceSummary?.presentDays ?? 0} sessions
                </p>
              </div>
            </div>

            {isHigherEd && sp.degreeAuditSummary && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs">
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Programme</span>
                  <strong className="font-bold text-slate-900 dark:text-slate-100 truncate block mt-0.5">
                    {sp.degreeAuditSummary.programmeName}
                  </strong>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    Credits Earned / Attempted
                  </span>
                  <strong className="font-bold text-blue-700 dark:text-blue-400 tabular-nums mt-0.5 block">
                    {sp.degreeAuditSummary.earnedCredits} / {sp.degreeAuditSummary.totalCreditsAttempted} {terms?.creditUnitLabel || 'Credits'}
                  </strong>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Cumulative GPA</span>
                  <strong className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5 block">
                    {Number(sp.degreeAuditSummary.cgpa || 0).toFixed(2)}
                  </strong>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('subject-management')}
                className="px-3.5 py-2 min-h-[40px] rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <BookOpen className="w-4 h-4" /> My {unitPlural} ({isHigherEd ? (sp.courseRegistrations?.length || sp.subjects?.length || 0) : (sp.subjects?.length || 0)})
              </button>
              <button
                type="button"
                onClick={() => onNavigate(isHigherEd ? 'certificates-transcripts' : 'report-cards')}
                className="px-3.5 py-2 min-h-[40px] rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Award className="w-4 h-4" /> My {reportLabel}s ({sp.ownReportCards?.length || 0})
              </button>
              <button
                type="button"
                onClick={() => onNavigate('timetable-engine')}
                className="px-3.5 py-2 min-h-[40px] rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Timetable
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // 3. BURSAR & ACCOUNTANT WORKSPACES
  // =========================================================================
  if (workspaceType === 'BURSAR') {
    const fin = workspace.financeSummary || {};
    const recentPayments = fin.recentPayments || [];
    const isAccountant = specificRoleView === 'ACCOUNTANT';

    return (
      <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              {isAccountant ? 'School Accounts, Budgets & Ledgers' : 'Recent School Fee Payments'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {isAccountant
                ? `${fin.feeStructuresCount || 0} fee structures · ${fin.receiptsIssuedCount || 0} receipts · ${fin.unverifiedTransactionsCount || 0} entries needing check`
                : `${fin.receiptsIssuedCount || 0} official receipts issued · ${fin.unverifiedTransactionsCount || 0} payments awaiting verification`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAccountant ? (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('income-expenditure')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Income &amp; Expenses
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('budget-management')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  School Budgets
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('financial-reports')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Financial Statements
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('payment-processing')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Record Payment
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('receipts-management')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Receipts
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('report-designer')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Finance Reports
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('procurement-suppliers')}
                  className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200 text-xs font-semibold cursor-pointer"
                >
                  Procurement &amp; Suppliers
                </button>
              </>
            )}
          </div>
        </div>

        {recentPayments.length === 0 ? (
          <EmptyState
            title="No Fee Payments Recorded Yet"
            description="Record cash, bank deposit, MTN Mobile Money, Airtel Money, or Pesapal fee payments."
            actionLabel={isAccountant ? 'Open Fees & Finance' : 'Record Fee Payment'}
            onAction={() => onNavigate(isAccountant ? 'finance-hub' : 'payment-processing')}
          />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {recentPayments.slice(0, 6).map((p: any) => (
              <div key={p.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {p.studentName} {p.classGrade ? `· ${p.classGrade}` : ''}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                    {p.paymentMethod} · {p.receiptNumber || p.transactionReference} · {p.date}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatUGX(p.amountPaidUGX)}
                  </p>
                  <span
                    className={`text-[11px] font-medium ${
                      p.status === 'Completed'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {p.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // 4. OTHER STAFF & ENTERPRISE SPECIALIST OFFICER WORKSPACE
  // =========================================================================
  if (workspaceType === 'OTHER_STAFF') {
    const dp = workspace.dutyProfile || {};
    const responsibilities = dp.responsibilities || [];
    const roleStr = String(workspace.user.role || '').toLowerCase();
    const isProcurement = roleStr.includes('procurement');
    const isHR = roleStr.includes('human resource') || roleStr === 'hr officer';
    const isFacilities = roleStr.includes('facilities');
    const isICT = roleStr.includes('ict');
    const isSafeguarding = roleStr.includes('safeguarding');

    const roleShortcuts: Array<{ id: string; label: string; primary?: boolean }> = [];
    if (isProcurement) {
      roleShortcuts.push(
        { id: 'procurement-suppliers', label: 'Procurement & Suppliers', primary: true },
        { id: 'inventory', label: 'Inventory & Stock' },
        { id: 'assets', label: 'Asset Register' }
      );
    } else if (isHR) {
      roleShortcuts.push(
        { id: 'staff-attendance-leave', label: 'HR Attendance & Leave', primary: true },
        { id: 'staff', label: 'Staff Directory & Appraisals' },
        { id: 'teacher-intelligence', label: 'Workload & Conflicts' }
      );
    } else if (isFacilities) {
      roleShortcuts.push(
        { id: 'facilities-maintenance', label: 'Facilities & Maintenance', primary: true },
        { id: 'assets', label: 'Assets & Equipment' },
        { id: 'service-desk', label: 'Service Tickets' }
      );
    } else if (isICT) {
      roleShortcuts.push(
        { id: 'integrations-api', label: 'Developer API & Imports', primary: true },
        { id: 'service-desk', label: 'ICT Service Desk' },
        { id: 'backup', label: 'Backup & Sandbox' },
        { id: 'assets', label: 'ICT Asset Tracking' }
      );
    } else if (isSafeguarding) {
      roleShortcuts.push(
        { id: 'safeguarding', label: 'Confidential Safeguarding', primary: true },
        { id: 'governance-risk', label: 'Governance, Risk & Incidents' },
        { id: 'behaviour-discipline', label: 'Discipline Records' }
      );
    }
    roleShortcuts.push(
      { id: 'service-desk', label: 'Institutional Service Desk', primary: roleShortcuts.length === 0 },
      { id: 'knowledge-centre', label: 'Knowledge & Docs' }
    );

    const seenShortcutIds = new Set<string>();
    const uniqueShortcuts = roleShortcuts.filter((s) => {
      if (seenShortcutIds.has(s.id)) return false;
      seenShortcutIds.add(s.id);
      return true;
    });

    return (
      <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              {workspace.user.role} Workspace
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {dp.designation || workspace.user.role} · {dp.department || 'Institutional Operations'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {uniqueShortcuts.map((shortcut) => (
              <button
                key={shortcut.id}
                type="button"
                onClick={() => onNavigate(shortcut.id)}
                className={
                  shortcut.primary
                    ? 'px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold cursor-pointer'
                    : 'px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer'
                }
              >
                {shortcut.label}
              </button>
            ))}
          </div>
        </div>

        {responsibilities.length === 0 ? (
          <EmptyState
            title="Operational Tools Ready"
            description="Access your assigned department tools above, log or resolve service desk requests, or review official policy documents."
            actionLabel="Open Service Desk"
            onAction={() => onNavigate('service-desk')}
          />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {responsibilities.map((r: any) => (
              <div key={r.id} className="py-2.5 first:pt-0 last:pb-0 text-xs flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">{r.title}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {r.responsibilityType} · Started {r.startDate}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // 4B. REGISTRAR WORKSPACE
  // =========================================================================
  if (workspaceType === 'REGISTRAR') {
    const reg = workspace.registrarSummary || {};
    const recentAdmissions = reg.recentAdmissions || [];
    return (
      <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              {isHigherEd ? 'Academic Registrar & Admissions Office' : `Registrar ${learnerSingular} & Parent Records Office`}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {reg.totalStudents ?? 0} {learnerPlural.toLowerCase()} · {reg.guardianContactsCount ?? 0} {isHigherEd ? 'sponsor / next-of-kin contacts' : 'parent contacts'} · {reg.pendingAdmissionsCount ?? 0} pending admissions
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('admissions')}
              className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
            >
              Register New {learnerSingular}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
            >
              {learnerPlural} &amp; {isHigherEd ? 'Contacts' : 'Parent Contacts'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('report-designer')}
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
            >
              {learnerSingular} &amp; {terms?.cohortSingular || 'Class'} Reports
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-3 border-b border-slate-100 dark:border-slate-800 text-xs">
          <div>
            <span className="text-slate-500 dark:text-slate-400">Registered {learnerPlural}</span>
            <p className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
              {reg.totalStudents ?? 0}
            </p>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">{isHigherEd ? 'Sponsors & Next of Kin' : 'Parent Contacts'}</span>
            <p className="text-xl font-bold text-blue-700 dark:text-blue-400 mt-1 tabular-nums">
              {reg.guardianContactsCount ?? 0}
            </p>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Pending Applications</span>
            <p className="text-xl font-bold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">
              {reg.pendingAdmissionsCount ?? 0}
            </p>
          </div>
        </div>

        {recentAdmissions.length === 0 ? (
          <EmptyState
            title="No Recent Admission Forms"
            description="Register new students directly or download school class lists and student reports."
            actionLabel="Open Student Registration"
            onAction={() => onNavigate('admissions')}
          />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {recentAdmissions.slice(0, 5).map((adm: any) => (
              <div key={adm.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {adm.applicantFullName || `${adm.applicantFirstName || ''} ${adm.applicantLastName || ''}`}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {adm.appliedGrade} · {adm.applicationNumber} · Guardian: {adm.guardianName || '—'}
                  </p>
                </div>
                <span
                  className={`text-xs font-semibold shrink-0 ${
                    adm.status === 'Enrolled' || adm.status === 'Approved'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {adm.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // 5. TEACHER & CLASS TEACHER WORKSPACE
  // =========================================================================
  if (workspaceType === 'TEACHER' || workspaceType === 'CLASS_TEACHER') {
    const ts = workspace.teachingSummary || {};
    const classTeacherClasses = ts.classTeacherClasses || [];
    const assignedSubjects = ts.assignedSubjects || [];
    const assignedClasses = ts.assignedClasses || [];
    const responsibilities = ts.responsibilities || [];
    const myMarkSheets = ts.myMarkSheets || [];

    return (
      <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              {isHigherEd
                ? 'Lecturer & Course Instruction Overview'
                : ts.isClassTeacher
                ? 'Class Teacher & Teaching Overview'
                : 'My Teaching Workspace'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {assignedSubjects.length > 0
                ? `My ${unitPlural}: ${assignedSubjects.join(', ')}`
                : `Access your ${cohortPlural.toLowerCase()}, ${isHigherEd ? 'lecture attendance' : 'attendance register'}, and mark sheets`}
              {assignedClasses.length > 0 ? ` · ${cohortPlural}: ${assignedClasses.join(', ')}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('class-lists-mark-sheets')}
            className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
          >
            {isHigherEd ? 'Enter Course Marks & GPA' : 'Enter Exam Marks'}
          </button>
        </div>

        {classTeacherClasses.length > 0 && (
          <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <p className="font-bold text-blue-900 dark:text-blue-200">
                {isHigherEd ? 'Cohort Adviser Responsibility' : 'Class Teacher Responsibility'}
              </p>
              <p className="text-blue-700 dark:text-blue-300 mt-0.5">
                {classTeacherClasses
                  .map((c: any) => `${c.classGrade}${c.stream ? ` (${c.stream})` : ''}`)
                  .join(', ')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('student-attendance')}
              className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white font-semibold cursor-pointer"
            >
              {isPrimary ? 'Take Daily Roll Call' : isHigherEd ? 'Take Lecture Attendance' : 'Take Class Attendance'}
            </button>
          </div>
        )}

        {responsibilities.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              My Assigned Duties
            </p>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {responsibilities.map((r: any) => (
                <div key={r.id} className="py-2 text-xs flex items-center gap-2">
                  <span className="font-semibold text-blue-700 dark:text-blue-400">{r.responsibilityType}</span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{r.title}</span>
                  {r.classGrade && (
                    <>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="text-slate-500 dark:text-slate-400">{r.classGrade}</span>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {myMarkSheets.length === 0 ? (
          <EmptyState
            title="No Mark Sheets Created Yet"
            description="Open Grading and Examinations to download class lists or create an exam mark sheet."
            actionLabel="Open Grading & Exams"
            onAction={() => onNavigate('class-lists-mark-sheets')}
          />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {myMarkSheets.slice(0, 5).map((ms: any) => (
              <button
                key={ms.id}
                type="button"
                onClick={() => onNavigate('class-lists-mark-sheets')}
                className="w-full text-left py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs hover:opacity-80 cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-slate-900 dark:text-slate-100 truncate block">
                    {ms.subjectName} · {ms.classGrade}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">{ms.examTitle}</span>
                </div>
                <span
                  className={`font-semibold shrink-0 ${
                    ms.status === 'Approved'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {ms.status}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // 6. DOS (DIRECTOR OF STUDIES) & DEPARTMENT HEAD WORKSPACE
  // =========================================================================
  if (workspaceType === 'DOS') {
    const ac = workspace.academicSummary || {};
    const isHod = specificRoleView === 'DEPARTMENT_HEAD';
    return (
      <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Award className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              {isHod
                ? `${ac.departmentName || 'Department'} Academic Overview`
                : isHigherEd
                ? 'Dean & Academic Affairs Overview'
                : 'Director of Studies Academic Overview'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {isHod
                ? `${ac.departmentSubjectsCount ?? 0} department ${unitPlural.toLowerCase()} · ${ac.submittedMarkSheetsCount ?? 0} mark sheets waiting review`
                : isHigherEd
                ? `${workspace.higherEdSummary?.programmesCount ?? ac.totalClasses ?? 0} programmes · ${workspace.higherEdSummary?.coursesCount ?? ac.totalSubjects ?? 0} courses · ${ac.reportCardsCount ?? 0} transcripts/audits`
                : `${ac.totalClasses ?? 0} classes · ${ac.totalSubjects ?? 0} ${unitPlural.toLowerCase()} · ${ac.reportCardsCount ?? 0} ${reportLabel.toLowerCase()}s prepared`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(isHigherEd ? 'certificates-transcripts' : 'report-cards')}
            className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
          >
            {isHigherEd ? 'Transcripts & Audit' : `${reportLabel}s`}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-3 border-b border-slate-100 dark:border-slate-800 text-xs">
          <div>
            <span className="text-slate-500 dark:text-slate-400">
              {isHod ? `Department ${unitPlural}` : `Active ${learnerPlural}`}
            </span>
            <p className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
              {isHod ? (ac.departmentSubjectsCount ?? 0) : (ac.totalStudents ?? 0)}
            </p>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">
              {isHigherEd
                ? 'Active Programmes'
                : aLevelAllowed
                ? 'A-Level Combinations'
                : `${terms?.cohortSingular || 'Class'} Sections`}
            </span>
            <p className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
              {isHigherEd
                ? (workspace.higherEdSummary?.programmesCount ?? ac.totalClasses ?? 0)
                : aLevelAllowed
                ? (ac.aLevelCombinationsCount ?? 0)
                : (ac.totalClasses ?? 0)}
            </p>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Attendance Corrections</span>
            <p className="text-xl font-bold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">
              {ac.pendingAttendanceCorrectionsCount ?? 0} pending
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('class-lists-mark-sheets')}
            className="px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <CheckSquare className="w-4 h-4" /> Review Submitted Marks
          </button>
          <button
            type="button"
            onClick={() => onNavigate('timetable-engine')}
            className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
          >
            {terms?.institutionNoun || 'School'} Timetable
          </button>
          {!isHod && (
            <button
              type="button"
              onClick={() => onNavigate('staff-hr')}
              className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
            >
              {educatorPlural} Assignments
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('report-designer')}
            className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
          >
            Academic &amp; Exam Reports
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 7. HEADTEACHER, DEPUTY HEADTEACHER, SCHOOL OWNER & ADMINISTRATOR
  // =========================================================================
  const exec = workspace.executiveSummary || {};
  const recentActivity = workspace.recentActivity || [];
  const isDeputy = specificRoleView === 'DEPUTY_HEADTEACHER';
  const isAdminOnly = specificRoleView === 'ADMINISTRATOR';

  return (
    <div className="space-y-6">
      {isDeputy && (
        <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Deputy Headteacher Supervision &amp; Daily Operations
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                Daily attendance rate today: {exec.attendanceRateToday ?? 100}% · {exec.pendingLeaveCount ?? 0} pending leave requests
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('student-attendance')}
                className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
              >
                Attendance &amp; Corrections
              </button>
              <button
                type="button"
                onClick={() => onNavigate('behaviour-discipline')}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Discipline Log
              </button>
              <button
                type="button"
                onClick={() => onNavigate('staff-attendance-leave')}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Staff Leave
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400">Today&apos;s Attendance Rate</span>
              <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                {exec.attendanceRateToday ?? 100}%
              </p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Attendance Change Requests</span>
              <p className="text-lg font-bold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">
                {exec.pendingAttendanceCorrectionsCount ?? 0}
              </p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Submitted Mark Sheets</span>
              <p className="text-lg font-bold text-blue-700 dark:text-blue-400 mt-1 tabular-nums">
                {exec.pendingMarkSheetsCount ?? 0}
              </p>
            </div>
          </div>
        </div>
      )}

      {isAdminOnly && (
        <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                System &amp; User Account Administration
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {exec.totalUsersCount ?? 0} user accounts · {exec.pendingAccountApprovalsCount ?? 0} waiting approval
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('users')}
                className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
              >
                User Accounts
              </button>
              <button
                type="button"
                onClick={() => onNavigate('roles')}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Roles &amp; Permissions
              </button>
              <button
                type="button"
                onClick={() => onNavigate('backup')}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Backup &amp; Data
              </button>
            </div>
          </div>
        </div>
      )}

      {!isDeputy && exec.canViewFinance && exec.financeSummary && (
        <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Receipt className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              {isHigherEd ? 'Semester Tuition & Bursary Summary' : 'Term Fees Summary'}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('finance-hub')}
              className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              Open {isHigherEd ? 'Tuition & Bursary' : 'Fees & Finance'} <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400">Expected Fees</span>
              <p className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                {formatUGX(exec.financeSummary.expectedFeesUGX || 0)}
              </p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Money Received</span>
              <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                {formatUGX(exec.financeSummary.moneyReceivedUGX || 0)}
              </p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Outstanding Balance</span>
              <p className="text-lg font-bold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">
                {formatUGX(exec.financeSummary.outstandingFeesUGX || 0)}
              </p>
            </div>
          </div>
        </div>
      )}

      {!isDeputy && (
        <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Institutional Operations, Governance &amp; Ecosystem
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Procurement, facilities &amp; utilities, service desk, board governance, risk, and external partners
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('procurement-suppliers')}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Procurement
              </button>
              <button
                type="button"
                onClick={() => onNavigate('facilities-maintenance')}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Facilities &amp; Utilities
              </button>
              <button
                type="button"
                onClick={() => onNavigate('service-desk')}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Service Desk
              </button>
              <button
                type="button"
                onClick={() => onNavigate('governance-risk')}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Governance &amp; Risk
              </button>
              <button
                type="button"
                onClick={() => onNavigate('partnerships-ecosystem')}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Partnerships
              </button>
              {isAdminOnly && (
                <button
                  type="button"
                  onClick={() => onNavigate('integrations-api')}
                  className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200 text-xs font-semibold cursor-pointer"
                >
                  API &amp; Bulk Import
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Recent School Activity
          </h3>
          <button
            id="view-all-audit-logs-btn"
            type="button"
            onClick={() => onNavigate('audit')}
            className="text-xs text-blue-700 dark:text-blue-400 hover:underline font-semibold cursor-pointer"
          >
            View All Activity
          </button>
        </div>

        {recentActivity.length === 0 ? (
          <EmptyState
            title="No Recent System Activity"
            description="Staff logins, student admissions, mark approvals, and fee receipts appear here automatically."
            actionLabel="Open System Activity"
            onAction={() => onNavigate('audit')}
          />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {recentActivity.slice(0, 6).map((item) => (
              <div key={item.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-blue-700 dark:text-blue-400">{item.action}</span>
                    <span aria-hidden="true" className="text-slate-400">·</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {item.actor}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 mt-0.5">{item.details}</p>
                </div>
                <span className="text-[11px] text-slate-400 dark:text-slate-500 font-mono whitespace-nowrap shrink-0 tabular-nums">
                  {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
