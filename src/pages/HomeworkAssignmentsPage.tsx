import React, { useState, useEffect } from 'react';
import {
  Bookmark,
  Plus,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Upload,
  User,
  XCircle,
  Edit3,
  Trash2,
  Send,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import {
  getHomeworkAssignments,
  getSchoolClasses,
  getSubjects,
  createHomeworkAssignment,
  updateHomeworkAssignment,
  deleteHomeworkAssignment,
  submitHomework,
} from '../services/academicsApi';
import { v16AcademicApi } from '../services/v16AcademicApi';
import { syncEngine } from '../services/syncEngine';
import { useAuth } from '../context/AuthContext';
import { getSectorTerminology, resolveInstitutionSector, getDefaultClassesForSector } from '../services/sectorConfig';
import type { HomeworkAssignment, SchoolClass, Subject } from '../types';

export const HomeworkAssignmentsPage: React.FC = () => {
  const { user, schoolProfile, hasPermission } = useAuth();
  const sectorInfo = resolveInstitutionSector(schoolProfile);
  const terms = getSectorTerminology(schoolProfile);
  const defaultSectorClasses = getDefaultClassesForSector(sectorInfo.sector, sectorInfo.subType, sectorInfo.supportedSectors);
  const canManageHomework = hasPermission('Homework & Assignments', 'Create') || hasPermission('Digital Learning', 'Create');

  const [loading, setLoading] = useState(true);
  const [assignments, setAssignments] = useState<HomeworkAssignment[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [offlineDrafts, setOfflineDrafts] = useState<any[]>([]);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const [selectedClass, setSelectedClass] = useState('ALL');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingHwId, setEditingHwId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [classGrade, setClassGrade] = useState(defaultSectorClasses[0] || (terms.isHigherEd ? 'Year 1 - Semester 1' : terms.isPrimary ? 'Primary 1' : 'Senior 1'));
  const [dueDate, setDueDate] = useState('');
  const [totalPoints, setTotalPoints] = useState(20);
  const [attachmentName, setAttachmentName] = useState('');

  // Submit Modal State
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [submittingHw, setSubmittingHw] = useState<HomeworkAssignment | null>(null);
  const [studentName, setStudentName] = useState(user?.fullName || user?.username || '');
  const [submissionText, setSubmissionText] = useState('');
  const [originalityDeclared, setOriginalityDeclared] = useState(true);
  const [confirmDeleteHw, setConfirmDeleteHw] = useState<{ id: string; title: string } | null>(null);

  useEffect(() => {
    if (user) {
      setStudentName(user.fullName || user.username || '');
    }
  }, [user?.id, user?.fullName, user?.username]);

  useEffect(() => {
    loadData();
  }, [selectedClass]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [hList, cList, sList, drafts] = await Promise.all([
        getHomeworkAssignments(selectedClass === 'ALL' ? undefined : selectedClass),
        getSchoolClasses(),
        getSubjects(),
        v16AcademicApi.getOfflineSubmissionDrafts().catch(() => []),
      ]);
      setAssignments(hList);
      setClasses(cList);
      setSubjects(sList);
      setOfflineDrafts(drafts);
      if (sList.length > 0 && !subjectId) {
        setSubjectId(sList[0].id);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCreateModal = () => {
    setEditingHwId(null);
    setTitle('');
    setDescription('');
    setAttachmentName('');
    setDueDate('');
    setTotalPoints(20);
    if (subjects.length > 0) setSubjectId(subjects[0].id);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (hw: HomeworkAssignment) => {
    setEditingHwId(hw.id);
    setTitle(hw.title);
    setDescription(hw.description);
    setSubjectId(hw.subjectId);
    setClassGrade(hw.classGrade);
    setDueDate(hw.dueDate);
    setTotalPoints(hw.totalPoints);
    setAttachmentName(hw.attachmentName || '');
    setIsModalOpen(true);
  };

  const handleSaveAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    const subj = subjects.find((s) => s.id === subjectId);
    if (!subj || !title) return;

    try {
      if (editingHwId) {
        await updateHomeworkAssignment(editingHwId, {
          title,
          description,
          subjectId: subj.id,
          subjectName: subj.subjectName,
          classGrade,
          dueDate: dueDate || new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0],
          totalPoints,
          attachmentName,
        });
      } else {
        await createHomeworkAssignment({
          title,
          description,
          subjectId: subj.id,
          subjectName: subj.subjectName,
          classGrade,
          stream: 'North',
          teacherId: user?.id || 'staff-educator',
          teacherName: user?.fullName || user?.username || 'Educator',
          dueDate: dueDate || new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0],
          totalPoints,
          attachmentName,
        });
      }

      setIsModalOpen(false);
      setEditingHwId(null);
      setTitle('');
      setDescription('');
      setAttachmentName('');
      await loadData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteAssignment = (id: string, hwTitle: string) => {
    setConfirmDeleteHw({ id, title: hwTitle });
  };

  const confirmDeleteHwAction = async () => {
    if (!confirmDeleteHw) return;
    try {
      await deleteHomeworkAssignment(confirmDeleteHw.id);
      setConfirmDeleteHw(null);
      await loadData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleOpenSubmitModal = (hw: HomeworkAssignment) => {
    setSubmittingHw(hw);
    setSubmissionText('');
    setOriginalityDeclared(true);
    setIsSubmitModalOpen(true);
  };

  const resolvedStudentId = user?.matchedStudentId || user?.id || 'authenticated-learner';

  const handleQueueOfflineDraft = async () => {
    if (!submittingHw || !submissionText.trim()) return;
    const queued = await v16AcademicApi.queueOfflineSubmission({
      assignmentId: submittingHw.id,
      studentId: resolvedStudentId,
      responseText: submissionText.trim(),
      originalityDeclared,
    });
    setSyncNotice(`Queued offline draft (${queued.syncStatus}). It will synchronize once verified with server.`);
    setIsSubmitModalOpen(false);
    setSubmittingHw(null);
    await loadData();
  };

  const handleTriggerSync = async () => {
    setSyncing(true);
    try {
      const result = await syncEngine.triggerSync();
      setSyncNotice(result.message);
      await loadData();
    } finally {
      setSyncing(false);
    }
  };

  const handleSubmitWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submittingHw) return;

    try {
      if (!navigator.onLine) {
        await handleQueueOfflineDraft();
        return;
      }
      await submitHomework({
        homeworkId: submittingHw.id,
        studentId: resolvedStudentId,
        studentName: studentName || user?.fullName || user?.username || 'Authenticated Learner',
        classGrade: submittingHw.classGrade,
        submissionText: submissionText || 'Answer sheet submitted online',
        status: 'Pending',
      });
      setSyncNotice('Submission delivered to server.');
      setIsSubmitModalOpen(false);
      setSubmittingHw(null);
      await loadData();
    } catch (err) {
      console.error(err);
      await handleQueueOfflineDraft();
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Bookmark className="w-5 h-5 text-cyan-500 dark:text-cyan-400" /> {terms.isHigherEd ? 'Coursework & Assignment Submissions' : 'Homework & Submissions Manager'}
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Assign {terms.isHigherEd ? 'coursework tasks' : 'homework tasks'}, set submission deadlines, attach worksheets, and record {terms.learnerSingular.toLowerCase()} submissions.
          </p>
        </div>

        {canManageHomework && (
          <button
            onClick={handleOpenCreateModal}
            className="px-4 py-2.5 min-h-[44px] rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold shadow-lg shadow-cyan-600/30 transition-all flex items-center gap-2 self-start"
          >
            <Plus className="w-4 h-4" /> {terms.isHigherEd ? 'Create Coursework' : 'Create Homework'}
          </button>
        )}
      </div>

      {syncNotice && (
        <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs text-blue-700 dark:text-blue-300 font-semibold">
          {syncNotice}
        </div>
      )}

      {offlineDrafts.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/50 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <WifiOff className="w-4 h-4" /> Offline Assignment Drafts ({offlineDrafts.filter((d) => d.syncStatus === 'PENDING_SYNC').length} Pending Server Sync)
            </span>
            <button
              onClick={handleTriggerSync}
              disabled={syncing}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : 'Sync Queued Work'}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {offlineDrafts.slice(0, 4).map((draft) => (
              <div key={draft.id} className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="truncate font-medium text-slate-800 dark:text-slate-200">{draft.responseText}</span>
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${draft.syncStatus === 'SYNCED' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'}`}>
                  {draft.syncStatus}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{terms.cohortSingular} Filter:</label>
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="px-3 py-2 min-h-[40px] rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs text-slate-900 dark:text-white font-bold"
          >
            <option value="ALL">All {terms.cohortPlural}</option>
            {classes.map((c) => (
              <option key={c.id} value={c.className}>
                {c.className}
              </option>
            ))}
          </select>
        </div>

        <span className="text-xs text-cyan-600 dark:text-cyan-400 font-bold tabular-nums">
          {assignments.length} {terms.isHigherEd ? 'Coursework' : 'Homework'} Item(s) Active
        </span>
      </div>

      {/* Homework Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {assignments.map((hw) => (
          <div key={hw.id} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 flex flex-col justify-between shadow-sm">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="px-2.5 py-1 rounded-lg bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 text-[10px] font-bold border border-cyan-500/20">
                  {hw.subjectName} • {hw.classGrade}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> Due: {hw.dueDate}
                  </span>
                  {canManageHomework && (
                    <>
                      <button
                        onClick={() => handleOpenEditModal(hw)}
                        className="p-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-blue-600 dark:text-blue-400 transition-all"
                        title="Edit Assignment"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteAssignment(hw.id, hw.title)}
                        className="p-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 transition-all"
                        title="Delete Assignment"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{hw.title}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">{hw.description}</p>

              {hw.attachmentName && (
                <div className="mt-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-blue-600 dark:text-blue-400 font-medium">
                  <FileText className="w-4 h-4 shrink-0" />
                  <span className="truncate">{hw.attachmentName}</span>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Points: <strong className="text-slate-900 dark:text-white">{hw.totalPoints} Marks</strong></span>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-[10px]">
                  {hw.submissionsCount} Submissions
                </span>
                <button
                  onClick={() => handleOpenSubmitModal(hw)}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-700 dark:text-emerald-400 font-bold text-[10px] border border-emerald-500/30 flex items-center gap-1 transition-all"
                >
                  <Send className="w-3 h-3" /> Submit
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Modal: Create/Edit Homework */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Bookmark className="w-5 h-5 text-cyan-400" />
                {editingHwId ? 'Edit Homework' : 'Assign Homework'}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAssignment} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Assignment Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Physics Wave Calculations Sheet"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Subject</label>
                  <select
                    value={subjectId}
                    onChange={(e) => setSubjectId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.subjectName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Class Grade</label>
                  <select
                    value={classGrade}
                    onChange={(e) => setClassGrade(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.className}>
                        {c.className}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Instructions / Description</label>
                <textarea
                  rows={2}
                  required
                  placeholder="Provide detailed instructions for students..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-sans"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Due Date</label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Total Points / Marks</label>
                  <input
                    type="number"
                    required
                    value={totalPoints}
                    onChange={(e) => setTotalPoints(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Worksheet Attachment Name (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Physics_Worksheet_01.pdf"
                  value={attachmentName}
                  onChange={(e) => setAttachmentName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold shadow-md shadow-cyan-600/30 flex items-center gap-2"
                >
                  {editingHwId ? 'Update Homework' : 'Publish Homework'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Submit Homework */}
      {isSubmitModalOpen && submittingHw && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Send className="w-5 h-5 text-emerald-400" /> Submit Homework Work
              </h2>
              <button
                onClick={() => setIsSubmitModalOpen(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitWork} className="space-y-4 mt-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-[10px] text-slate-400 uppercase font-bold">Assignment</span>
                <p className="text-white font-bold">{submittingHw.title} ({submittingHw.subjectName})</p>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Student Name</label>
                <input
                  type="text"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Answers / Work Submission Details</label>
                <textarea
                  rows={4}
                  required
                  placeholder="Enter answers, working steps, or submission notes..."
                  value={submissionText}
                  onChange={(e) => setSubmissionText(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-sans"
                />
              </div>

              <label className="flex items-center gap-2 text-slate-300 font-medium">
                <input
                  type="checkbox"
                  checked={originalityDeclared}
                  onChange={(e) => setOriginalityDeclared(e.target.checked)}
                />
                I declare this submission represents my own original academic work.
              </label>

              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsSubmitModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleQueueOfflineDraft}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold flex items-center gap-1.5"
                >
                  <WifiOff className="w-3.5 h-3.5" /> Save Offline Draft
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold shadow-md shadow-emerald-600/30 flex items-center gap-2"
                >
                  Confirm Submission
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Homework Confirmation Modal */}
      {confirmDeleteHw && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white">Delete Assignment?</h3>
            <p className="text-xs text-slate-300">
              Are you sure you want to delete assignment <span className="font-bold text-white">"{confirmDeleteHw.title}"</span>?
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteHw(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteHwAction}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
