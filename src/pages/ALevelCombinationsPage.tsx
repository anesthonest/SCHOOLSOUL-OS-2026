import React, { useState, useEffect, useCallback } from 'react';
import {
  Layers,
  Plus,
  Search,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ArrowRightLeft,
  Download,
  FileSpreadsheet,
  Printer,
  Edit3,
  Power,
  Trash2,
  Users,
  BookOpen,
  History,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { ALevelCombination, CombinationEnrolment, Student, Subject, SchoolClass, StaffMember } from '../types';
import {
  fetchCombinations,
  createCombination,
  updateCombination,
  deleteCombination,
  fetchCombinationEnrolments,
  assignStudentCombination,
  changeStudentCombination,
  fetchCombinationSummaryReport,
  getSubjects,
  getSchoolClasses,
} from '../services/academicsApi';
import { fetchAllStudents } from '../services/studentApi';
import { fetchStaffDirectory } from '../services/staffApi';
import { exportToCSV, exportToExcelXLS, exportTableToPDF, triggerPrint } from '../utils/exportUtils';

const UGANDA_ALEVEL_PRESETS: Array<{
  code: string;
  name: string;
  track: 'Sciences' | 'Arts' | 'Humanities' | 'Vocational' | 'Mixed';
  principalSubjectsText: string;
  subsidiarySubjectsText: string;
}> = [
  { code: 'PCM', name: 'Physics, Chemistry, Mathematics', track: 'Sciences', principalSubjectsText: 'Physics, Chemistry, Mathematics', subsidiarySubjectsText: 'General Paper, Sub-ICT' },
  { code: 'PCB', name: 'Physics, Chemistry, Biology', track: 'Sciences', principalSubjectsText: 'Physics, Chemistry, Biology', subsidiarySubjectsText: 'General Paper, Sub-Maths' },
  { code: 'BCM', name: 'Biology, Chemistry, Mathematics', track: 'Sciences', principalSubjectsText: 'Biology, Chemistry, Mathematics', subsidiarySubjectsText: 'General Paper, Sub-ICT' },
  { code: 'MEG', name: 'Mathematics, Economics, Geography', track: 'Mixed', principalSubjectsText: 'Mathematics, Economics, Geography', subsidiarySubjectsText: 'General Paper, Sub-ICT' },
  { code: 'HEG', name: 'History, Economics, Geography', track: 'Humanities', principalSubjectsText: 'History, Economics, Geography', subsidiarySubjectsText: 'General Paper, Sub-ICT' },
];

export const ALevelCombinationsPage: React.FC = () => {
  const { schoolProfile } = useAuth();
  const { showSuccess, showError, showInfo } = useToast();

  const [activeTab, setActiveTab] = useState<'registry' | 'placement' | 'reports'>('registry');
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [combinations, setCombinations] = useState<Array<ALevelCombination & { enrolledCount?: number }>>([]);
  const [enrolments, setEnrolments] = useState<CombinationEnrolment[]>([]);
  const [changeLogs, setChangeLogs] = useState<any[]>([]);
  const [summaryReport, setSummaryReport] = useState<{
    totalActiveEnrolments: number;
    byCombination: any[];
    bySubject: any[];
  } | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);

  const [trackFilter, setTrackFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedYear, setSelectedYear] = useState(schoolProfile?.academicYear || '2026');
  const [reportComboId, setReportComboId] = useState('ALL');

  // Create / Edit combination modal state
  const [isComboModalOpen, setIsComboModalOpen] = useState(false);
  const [editingCombo, setEditingCombo] = useState<ALevelCombination | null>(null);
  const [comboForm, setComboForm] = useState({
    code: '',
    name: '',
    track: 'Sciences' as 'Sciences' | 'Arts' | 'Humanities' | 'Vocational' | 'Mixed',
    principalSubjectsText: '',
    subsidiarySubjectsText: 'General Paper, Sub-ICT',
    eligibleClasses: ['Senior 5', 'Senior 6'],
    subjectTeachers: {} as Record<string, string[]>,
    description: '',
  });
  const [savingCombo, setSavingCombo] = useState(false);

  // Assign student modal/form state
  const [assignForm, setAssignForm] = useState({
    studentId: '',
    combinationId: '',
    academicYear: schoolProfile?.academicYear || '2026',
    term: schoolProfile?.academicTerm || 'Term 1',
    reason: 'Initial A-Level placement',
  });
  const [assigning, setAssigning] = useState(false);

  // Transfer modal state
  const [transferTarget, setTransferTarget] = useState<CombinationEnrolment | null>(null);
  const [transferNewComboId, setTransferNewComboId] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [transferring, setTransferring] = useState(false);

  const loadAllData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [comboRes, enrRes, sumRes, stuList, subjList, clsList, staffRes] = await Promise.all([
        fetchCombinations({ track: trackFilter }),
        fetchCombinationEnrolments({ academicYear: selectedYear }),
        fetchCombinationSummaryReport(selectedYear),
        fetchAllStudents(),
        getSubjects(),
        getSchoolClasses(),
        fetchStaffDirectory().catch(() => [] as StaffMember[]),
      ]);
      setEnabled(comboRes.enabled);
      setCombinations(comboRes.combinations || []);
      setEnrolments(enrRes.enrolments || []);
      setChangeLogs(enrRes.changeLogs || []);
      setSummaryReport(sumRes);
      setStudents(stuList || []);
      setSubjects(subjList || []);
      setClasses(clsList || []);
      setStaffList(staffRes || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load A-Level combinations data');
    } finally {
      setLoading(false);
    }
  }, [trackFilter, selectedYear]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  const openCreateModal = () => {
    setEditingCombo(null);
    setComboForm({
      code: '',
      name: '',
      track: 'Sciences',
      principalSubjectsText: '',
      subsidiarySubjectsText: 'General Paper, Sub-ICT',
      eligibleClasses: ['Senior 5', 'Senior 6'],
      subjectTeachers: {},
      description: '',
    });
    setIsComboModalOpen(true);
  };

  const openEditModal = (c: ALevelCombination) => {
    setEditingCombo(c);
    setComboForm({
      code: c.code,
      name: c.name,
      track: (c.track === 'General' ? 'Mixed' : c.track) || 'Sciences',
      principalSubjectsText: (c.principalSubjects || c.subjectNames || []).join(', '),
      subsidiarySubjectsText: (c.subsidiarySubjects || []).join(', '),
      eligibleClasses: c.eligibleClasses?.length ? c.eligibleClasses : ['Senior 5', 'Senior 6'],
      subjectTeachers: c.subjectTeachers ? { ...c.subjectTeachers } : {},
      description: c.description || '',
    });
    setIsComboModalOpen(true);
  };

  const handleSaveCombo = async (e: React.FormEvent) => {
    e.preventDefault();
    const principalSubjects = comboForm.principalSubjectsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const subsidiarySubjects = comboForm.subsidiarySubjectsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (principalSubjects.length < 2) {
      showError('Enter at least 2 principal subjects separated by commas.');
      return;
    }

    setSavingCombo(true);
    try {
      const payload = {
        code: comboForm.code.trim().toUpperCase(),
        name: comboForm.name.trim(),
        track: comboForm.track,
        principalSubjects,
        subsidiarySubjects,
        eligibleClasses: comboForm.eligibleClasses,
        subjectTeachers: comboForm.subjectTeachers,
        description: comboForm.description.trim(),
      };
      if (editingCombo) {
        await updateCombination(editingCombo.id, payload);
        showSuccess(`Combination ${payload.code} updated.`);
      } else {
        await createCombination(payload);
        showSuccess(`Combination ${payload.code} created.`);
      }
      setIsComboModalOpen(false);
      await loadAllData();
    } catch (err: any) {
      showError(err.message || 'Failed to save combination');
    } finally {
      setSavingCombo(false);
    }
  };

  const handleToggleActive = async (combo: ALevelCombination) => {
    try {
      await updateCombination(combo.id, { isActive: !combo.isActive });
      showSuccess(
        `${combo.code} ${combo.isActive ? 'deactivated (historical records preserved)' : 'activated'}.`
      );
      await loadAllData();
    } catch (err: any) {
      showError(err.message || 'Failed to update status');
    }
  };

  const handleDeleteCombo = async (combo: ALevelCombination) => {
    try {
      const res = await deleteCombination(combo.id);
      showInfo(
        res.softDeleted
          ? `${combo.code} deactivated because historical student records exist.`
          : `${combo.code} removed.`
      );
      await loadAllData();
    } catch (err: any) {
      showError(err.message || 'Failed to remove combination');
    }
  };

  const handleAssignStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignForm.studentId || !assignForm.combinationId) {
      showError('Select both a student and an active combination.');
      return;
    }
    setAssigning(true);
    try {
      await assignStudentCombination(assignForm);
      showSuccess('Student assigned to A-Level combination.');
      setAssignForm((prev) => ({ ...prev, studentId: '', reason: 'Initial A-Level placement' }));
      await loadAllData();
    } catch (err: any) {
      showError(err.message || 'Failed to assign combination');
    } finally {
      setAssigning(false);
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferTarget || !transferNewComboId || !transferReason.trim()) {
      showError('Select target combination and enter transfer reason.');
      return;
    }
    setTransferring(true);
    try {
      await changeStudentCombination(transferTarget.id, transferNewComboId, transferReason.trim());
      showSuccess('Learner combination transferred with audit history preserved.');
      setTransferTarget(null);
      setTransferNewComboId('');
      setTransferReason('');
      await loadAllData();
    } catch (err: any) {
      showError(err.message || 'Transfer failed');
    } finally {
      setTransferring(false);
    }
  };

  const filteredCombinations = combinations.filter((c) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      c.code.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      (c.principalSubjects || c.subjectNames || []).some((p) => p.toLowerCase().includes(q))
    );
  });

  const activeEnrolments = enrolments.filter((e) => e.isActive !== false && e.status !== 'Transferred');
  const reportEnrolments = activeEnrolments.filter(
    (e) => reportComboId === 'ALL' || e.combinationId === reportComboId
  );

  const exportCombinationList = async (format: 'pdf' | 'excel' | 'csv') => {
    const cols = [
      { key: 'admissionNumber', label: 'Admission No.' },
      { key: 'studentName', label: 'Student Name' },
      { key: 'classGrade', label: 'Class' },
      { key: 'combinationCode', label: 'Combination' },
      { key: 'combinationName', label: 'Subjects Summary' },
      { key: 'academicYear', label: 'Year' },
    ];
    const rows = reportEnrolments.map((e) => ({
      admissionNumber: e.admissionNumber,
      studentName: e.studentName,
      classGrade: e.classGrade,
      combinationCode: e.combinationCode,
      combinationName: e.combinationName,
      academicYear: e.academicYear,
    }));

    const schoolName = schoolProfile?.schoolName || 'SchoolSoul Institution';
    const title = `A-Level Combination Class List (${selectedYear})`;
    if (format === 'csv') exportToCSV(`alevel_combinations_${selectedYear}`, cols, rows);
    else if (format === 'excel') exportToExcelXLS(`alevel_combinations_${selectedYear}`, title, schoolName, cols, rows);
    else {
      await exportTableToPDF(`alevel_combinations_${selectedYear}`, {
        title,
        schoolName,
        subtitle: `Active Enrolments: ${rows.length}`,
        columns: cols,
        rows,
      });
    }
  };

  const activeCombinations = combinations.filter((c) => c.isActive);
  const aLevelStudents = students.filter(
    (s) => !['Withdrawn', 'Graduated', 'Transferred Out'].includes(s.status)
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Layers className="w-6 h-6 text-blue-600" />
            A-Level Subject Combinations
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Configure school-specific A-Level combinations, place Upper Secondary learners, and track audited transfers.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
          >
            <option value="2026">Year 2026</option>
            <option value="2025">Year 2025</option>
            <option value="2024">Year 2024</option>
          </select>
          <button
            onClick={loadAllData}
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            onClick={openCreateModal}
            disabled={!enabled}
            className="px-4 py-2 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Combination
          </button>
        </div>
      </div>

      {!enabled && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
          <div>
            <p className="font-bold">A-Level Combinations Module Disabled</p>
            <p className="mt-0.5">
              This school currently has A-Level Combinations toggled off in School Settings &rarr; Academic Calendar.
              Existing historical records remain readable below; enable the setting to add or assign new combinations.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
          {error}
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl w-fit">
        <button
          onClick={() => setActiveTab('registry')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            activeTab === 'registry'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Combinations Registry ({combinations.length})
        </button>
        <button
          onClick={() => setActiveTab('placement')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            activeTab === 'placement'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Learner Placement &amp; Transfers ({activeEnrolments.length})
        </button>
        <button
          onClick={() => setActiveTab('reports')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            activeTab === 'reports'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Class Lists &amp; Enrolment Summary
        </button>
      </div>

      {/* TAB 1: COMBINATIONS REGISTRY */}
      {activeTab === 'registry' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search code (PCM, HEG) or subject..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex items-center gap-2">
              {['ALL', 'Sciences', 'Arts', 'Humanities', 'Vocational', 'Mixed'].map((trk) => (
                <button
                  key={trk}
                  onClick={() => setTrackFilter(trk)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    trackFilter === trk
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {trk}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
              Loading A-Level combinations...
            </div>
          ) : filteredCombinations.length === 0 ? (
            <div className="p-10 text-center bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
              <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                No A-Level Combinations Configured Yet
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Create your school&apos;s Upper Secondary combinations (e.g. PCM, BCM, MEG, HEG) with principal and subsidiary subjects.
              </p>
              {enabled && (
                <button
                  onClick={openCreateModal}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-blue-600 text-white hover:bg-blue-500"
                >
                  Create First Combination
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredCombinations.map((c) => (
                <div
                  key={c.id}
                  className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white font-mono">
                          {c.code}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {c.track} &middot; {c.isActive ? 'Active' : 'Inactive'} &middot;{' '}
                          <span className="tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                            {c.enrolledCount ?? 0} learners
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => openEditModal(c)}
                          title="Edit combination"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleToggleActive(c)}
                          title={c.isActive ? 'Deactivate' : 'Activate'}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Power className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteCombo(c)}
                          title="Delete or soft-deactivate"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">{c.name}</p>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs">
                      <p className="text-slate-600 dark:text-slate-300">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">Principals:</span>{' '}
                        {(c.principalSubjects || []).join(', ')}
                      </p>
                      {c.subsidiarySubjects && c.subsidiarySubjects.length > 0 && (
                        <p className="text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">Subsidiaries:</span>{' '}
                          {c.subsidiarySubjects.join(', ')}
                        </p>
                      )}
                      <p className="text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">Classes:</span>{' '}
                        {(c.eligibleClasses || []).join(', ')}
                      </p>
                      {c.subjectTeachers && Object.keys(c.subjectTeachers).length > 0 && (
                        <div className="pt-1 space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-slate-700 dark:text-slate-300 block">Assigned Subject Teachers:</span>
                          {Object.entries(c.subjectTeachers).map(([subjName, ids]) => {
                            if (!ids || ids.length === 0) return null;
                            const names = ids
                              .map((id) => staffList.find((st) => st.id === id)?.fullName || id)
                              .join(', ');
                            return (
                              <p key={subjName}>
                                <span className="font-medium text-slate-700 dark:text-slate-200">{subjName}:</span> {names}
                              </p>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LEARNER PLACEMENT & TRANSFERS */}
      {activeTab === 'placement' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Assign Form */}
          <form
            onSubmit={handleAssignStudent}
            className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 h-fit"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" />
              Assign Learner to Combination
            </h3>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Student
              </label>
              <select
                value={assignForm.studentId}
                onChange={(e) => setAssignForm({ ...assignForm, studentId: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                required
              >
                <option value="">Select Upper Secondary learner...</option>
                {aLevelStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.admissionNumber}) - {s.classGrade}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Active A-Level Combination
              </label>
              <select
                value={assignForm.combinationId}
                onChange={(e) => setAssignForm({ ...assignForm, combinationId: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                required
              >
                <option value="">Select combination...</option>
                {activeCombinations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Academic Year
                </label>
                <input
                  type="text"
                  value={assignForm.academicYear}
                  onChange={(e) => setAssignForm({ ...assignForm, academicYear: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Term
                </label>
                <select
                  value={assignForm.term}
                  onChange={(e) => setAssignForm({ ...assignForm, term: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="Term 1">Term 1</option>
                  <option value="Term 2">Term 2</option>
                  <option value="Term 3">Term 3</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Placement Notes
              </label>
              <input
                type="text"
                value={assignForm.reason}
                onChange={(e) => setAssignForm({ ...assignForm, reason: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={assigning || !enabled}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              {assigning ? 'Assigning...' : 'Confirm Combination Placement'}
            </button>
          </form>

          {/* Enrolments & Transfer Audit */}
          <div className="lg:col-span-2 space-y-6">
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Current &amp; Historical Combination Placements ({selectedYear})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Admission No.</th>
                      <th className="py-2.5 px-4 font-semibold">Student</th>
                      <th className="py-2.5 px-4 font-semibold">Class</th>
                      <th className="py-2.5 px-4 font-semibold">Combination</th>
                      <th className="py-2.5 px-4 font-semibold">Status</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {enrolments.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          No learners placed in combinations for {selectedYear} yet.
                        </td>
                      </tr>
                    ) : (
                      enrolments.map((e) => (
                        <tr key={e.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {e.admissionNumber}
                          </td>
                          <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                            {e.studentName}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{e.classGrade}</td>
                          <td className="py-2.5 px-4">
                            <span className="font-mono font-bold text-slate-900 dark:text-white">
                              {e.combinationCode}
                            </span>{' '}
                            <span className="text-slate-500">— {e.combinationName}</span>
                          </td>
                          <td className="py-2.5 px-4">
                            <span
                              className={`font-semibold ${
                                e.isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                              }`}
                            >
                              {e.isActive ? 'Active' : 'Transferred'}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            {e.isActive && (
                              <button
                                onClick={() => {
                                  setTransferTarget(e);
                                  setTransferNewComboId('');
                                  setTransferReason('');
                                }}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 inline-flex items-center gap-1"
                              >
                                <ArrowRightLeft className="w-3 h-3" />
                                Transfer
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Combination Transfer History */}
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
                <History className="w-4 h-4 text-slate-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Combination Change &amp; Transfer Audit Logs
                </h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {changeLogs.length === 0 ? (
                  <p className="p-6 text-center text-slate-500">No combination transfers logged yet.</p>
                ) : (
                  changeLogs.map((log) => (
                    <div key={log.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {log.studentName}: <span className="font-mono">{log.fromCombinationCode}</span> &rarr;{' '}
                          <span className="font-mono text-blue-600">{log.toCombinationCode}</span>
                        </p>
                        <p className="text-slate-500 mt-0.5">Reason: {log.reason}</p>
                      </div>
                      <div className="text-slate-400 tabular-nums shrink-0">
                        {log.changedByName} &middot; {String(log.changedAt || '').split('T')[0]}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: CLASS LISTS & ENROLMENT SUMMARY */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Enrolment Count by Combination ({selectedYear})
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {(summaryReport?.byCombination || []).map((row) => (
                  <div key={row.combinationId} className="py-2 flex items-center justify-between">
                    <div>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{row.code}</span>{' '}
                      <span className="text-slate-500">&middot; {row.name}</span>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                      {row.studentCount}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                A-Level Subject Demand Breakdown
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-64 overflow-y-auto">
                {(summaryReport?.bySubject || []).map((row) => (
                  <div key={row.subjectName} className="py-2 flex items-center justify-between">
                    <span className="text-slate-800 dark:text-slate-200 font-medium">
                      {row.subjectName} ({row.combinationCount} combos)
                    </span>
                    <span className="font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
                      {row.studentCount} learners
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Combination Class List ({reportEnrolments.length})
                </h3>
                <select
                  value={reportComboId}
                  onChange={(e) => setReportComboId(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="ALL">All Combinations</option>
                  {combinations.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => exportCombinationList('pdf')}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-rose-600" />
                  PDF
                </button>
                <button
                  onClick={() => exportCombinationList('excel')}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                  Excel
                </button>
                <button
                  onClick={() => exportCombinationList('csv')}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
                >
                  CSV
                </button>
                <button
                  onClick={triggerPrint}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">#</th>
                    <th className="py-2.5 px-4 font-semibold">Admission No.</th>
                    <th className="py-2.5 px-4 font-semibold">Student Name</th>
                    <th className="py-2.5 px-4 font-semibold">Class</th>
                    <th className="py-2.5 px-4 font-semibold">Combination</th>
                    <th className="py-2.5 px-4 font-semibold">Academic Year</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {reportEnrolments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        No students matched the selected combination filter.
                      </td>
                    </tr>
                  ) : (
                    reportEnrolments.map((row, idx) => (
                      <tr key={row.id}>
                        <td className="py-2.5 px-4 tabular-nums text-slate-500">{idx + 1}</td>
                        <td className="py-2.5 px-4 font-mono tabular-nums">{row.admissionNumber}</td>
                        <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">{row.studentName}</td>
                        <td className="py-2.5 px-4">{row.classGrade}</td>
                        <td className="py-2.5 px-4 font-mono font-bold">
                          {row.combinationCode} — {row.combinationName}
                        </td>
                        <td className="py-2.5 px-4 tabular-nums">{row.academicYear}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* CREATE / EDIT COMBINATION MODAL */}
      {isComboModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveCombo}
            className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto my-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingCombo ? `Edit Combination ${editingCombo.code}` : 'Create A-Level Subject Combination'}
              </h3>
              <button
                type="button"
                onClick={() => setIsComboModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!editingCombo && (
              <div className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-400 block">Quick-fill common Ugandan presets:</span>
                <div className="flex flex-wrap gap-1.5">
                  {UGANDA_ALEVEL_PRESETS.map((preset) => (
                    <button
                      key={preset.code}
                      type="button"
                      onClick={() =>
                        setComboForm((prev) => ({
                          ...prev,
                          code: preset.code,
                          name: preset.name,
                          track: preset.track,
                          principalSubjectsText: preset.principalSubjectsText,
                          subsidiarySubjectsText: preset.subsidiarySubjectsText,
                        }))
                      }
                      className="px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-bold text-[11px] hover:bg-blue-100"
                    >
                      {preset.code}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Combination Code *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. PCM or HEG"
                  value={comboForm.code}
                  onChange={(e) => setComboForm({ ...comboForm, code: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono uppercase"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Track</label>
                <select
                  value={comboForm.track}
                  onChange={(e) => setComboForm({ ...comboForm, track: e.target.value as any })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="Sciences">Sciences</option>
                  <option value="Arts">Arts</option>
                  <option value="Humanities">Humanities</option>
                  <option value="Vocational">Vocational</option>
                  <option value="Mixed">Mixed</option>
                </select>
              </div>
            </div>

            <div className="text-xs">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Combination Full Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Physics, Chemistry, Mathematics"
                value={comboForm.name}
                onChange={(e) => setComboForm({ ...comboForm, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div className="text-xs">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Principal Subjects (comma-separated, min 2) *
              </label>
              <input
                type="text"
                required
                placeholder="Physics, Chemistry, Mathematics"
                value={comboForm.principalSubjectsText}
                onChange={(e) => setComboForm({ ...comboForm, principalSubjectsText: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
              {subjects.length > 0 && (
                <p className="text-[11px] text-slate-400 mt-1">
                  Configured subjects include: {subjects.slice(0, 6).map((s) => s.subjectName).join(', ')}
                </p>
              )}
            </div>

            <div className="text-xs">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Subsidiary Subjects (comma-separated)
              </label>
              <input
                type="text"
                placeholder="General Paper, Sub-ICT"
                value={comboForm.subsidiarySubjectsText}
                onChange={(e) => setComboForm({ ...comboForm, subsidiarySubjectsText: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div className="text-xs">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Eligible Classes
              </label>
              <div className="flex flex-wrap gap-2">
                {(classes.length > 0 ? classes.map((c) => c.className) : ['Senior 5', 'Senior 6']).map((clsName) => {
                  const checked = comboForm.eligibleClasses.includes(clsName);
                  return (
                    <label key={clsName} className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setComboForm((prev) => ({
                            ...prev,
                            eligibleClasses: checked
                              ? prev.eligibleClasses.filter((c) => c !== clsName)
                              : [...prev.eligibleClasses, clsName],
                          }));
                        }}
                      />
                      {clsName}
                    </label>
                  );
                })}
              </div>
            </div>

            {(() => {
              const principalList = comboForm.principalSubjectsText
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
              if (principalList.length === 0) return null;
              return (
                <div className="text-xs space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Assign Teachers per Principal Subject
                  </label>
                  <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                    {principalList.map((subjName) => {
                      const assigned = comboForm.subjectTeachers[subjName] || [];
                      return (
                        <div key={subjName} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
                          <div className="font-bold text-slate-800 dark:text-slate-200">{subjName}</div>
                          <div className="flex flex-wrap gap-1.5">
                            {staffList.slice(0, 24).map((st) => {
                              const isSelected = assigned.includes(st.id);
                              return (
                                <button
                                  key={st.id}
                                  type="button"
                                  onClick={() => {
                                    setComboForm((prev) => {
                                      const curr = prev.subjectTeachers[subjName] || [];
                                      const next = curr.includes(st.id)
                                        ? curr.filter((x) => x !== st.id)
                                        : [...curr, st.id];
                                      return {
                                        ...prev,
                                        subjectTeachers: { ...prev.subjectTeachers, [subjName]: next },
                                      };
                                    });
                                  }}
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                                    isSelected
                                      ? 'bg-blue-600 text-white border-blue-600'
                                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  {st.fullName}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsComboModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCombo}
                className="px-5 py-2 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-500 text-white"
              >
                {savingCombo ? 'Saving...' : editingCombo ? 'Save Changes' : 'Create Combination'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TRANSFER COMBINATION MODAL */}
      {transferTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleTransferSubmit}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl text-xs"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Transfer Combination for {transferTarget.studentName}
            </h3>
            <p className="text-slate-500">
              Current active combination: <strong className="font-mono">{transferTarget.combinationCode}</strong>. Historical
              records remain preserved.
            </p>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                New Target Combination *
              </label>
              <select
                required
                value={transferNewComboId}
                onChange={(e) => setTransferNewComboId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="">Select new combination...</option>
                {activeCombinations
                  .filter((c) => c.id !== transferTarget.combinationId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Transfer Reason (Audit Mandatory) *
              </label>
              <textarea
                required
                rows={3}
                placeholder="e.g. Parent & DoS approved stream change from PCM to BCM"
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTransferTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={transferring}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold"
              >
                {transferring ? 'Transferring...' : 'Confirm Transfer'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
