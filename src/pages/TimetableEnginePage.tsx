import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Clock,
  Plus,
  Printer,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  XCircle,
  Building,
  User,
  BookOpen,
  Edit2,
  Trash2,
  ChevronDown,
} from 'lucide-react';
import { V26TimetableVersionBar } from '../components/V26Panels';
import {
  getTimetableSlots,
  getSchoolClasses,
  getSubjects,
  getAcademicYears,
  getAcademicTerms,
  addTimetableSlot,
  updateTimetableSlot,
  deleteTimetableSlot,
} from '../services/academicsApi';
import { useAuth } from '../context/AuthContext';
import { API_BASE, getAuthHeaders } from '../services/api';
import { getSectorTerminology, resolveInstitutionSector, getDefaultClassesForSector } from '../services/sectorConfig';
import type { TimetableSlot, SchoolClass, Subject, AcademicYearConfig, AcademicTermConfig } from '../types';

export const TimetableEnginePage: React.FC = () => {
  const { schoolProfile } = useAuth();
  const sectorInfo = resolveInstitutionSector(schoolProfile);
  const sectorTerms = getSectorTerminology(schoolProfile);
  const defaultSectorClasses = getDefaultClassesForSector(sectorInfo.sector, sectorInfo.subType, sectorInfo.supportedSectors);

  const [loading, setLoading] = useState(true);
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [years, setYears] = useState<AcademicYearConfig[]>([]);
  const [terms, setTerms] = useState<AcademicTermConfig[]>([]);

  const [selectedYear, setSelectedYear] = useState('2026');
  const [selectedTerm, setSelectedTerm] = useState(sectorTerms.isHigherEd ? 'Semester 1' : 'Term 1');
  const [selectedClass, setSelectedClass] = useState(defaultSectorClasses[0] || (sectorTerms.isHigherEd ? 'Year 1 - Semester 1' : sectorTerms.isPrimary ? 'Primary 1' : 'Senior 1'));
  const [selectedStream, setSelectedStream] = useState('North');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [dayOfWeek, setDayOfWeek] = useState<'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday'>('Monday');
  const [periodNumber, setPeriodNumber] = useState<number>(1);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [teacherName, setTeacherName] = useState('Mr. Okello Patrick');
  const [roomName, setRoomName] = useState('Room 101');
  const [confirmDeleteSlotId, setConfirmDeleteSlotId] = useState<string | null>(null);
  const [solverStatus, setSolverStatus] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [solverBusy, setSolverBusy] = useState(false);

  const days: ('Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday')[] = useMemo(
    () => ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    []
  );

  const periods = useMemo(
    () => [
      { num: 1, time: '08:00 - 08:40' },
      { num: 2, time: '08:40 - 09:20' },
      { num: 3, time: '09:20 - 10:00' },
      { num: 4, time: '10:30 - 11:10' },
      { num: 5, time: '11:10 - 11:50' },
      { num: 6, time: '11:50 - 12:30' },
      { num: 7, time: '14:00 - 14:40' },
      { num: 8, time: '14:40 - 15:20' },
    ],
    []
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [sList, cList, subjList, yList, tList] = await Promise.all([
        getTimetableSlots(selectedClass, selectedStream),
        getSchoolClasses(),
        getSubjects(),
        getAcademicYears(),
        getAcademicTerms(),
      ]);
      setSlots(sList);
      setClasses(cList);
      setSubjects(subjList);
      setYears(yList);
      setTerms(tList);
      if (subjList.length > 0 && !selectedSubjectId) {
        setSelectedSubjectId(subjList[0].id);
      }
    } catch (err) {
      console.error('Failed to load timetable data:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedClass, selectedStream, selectedSubjectId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Conflict Detection Logic (Memoized)
  const conflicts = useMemo(() => {
    const teacherMap = new Map<string, string>();
    const roomMap = new Map<string, string>();
    const conflictList: string[] = [];

    slots.forEach((s) => {
      const keyTeacher = `${s.dayOfWeek}-P${s.periodNumber}-${s.teacherName}`;
      if (teacherMap.has(keyTeacher)) {
        conflictList.push(`Teacher Collision: ${s.teacherName} double booked on ${s.dayOfWeek} Period ${s.periodNumber}`);
      } else {
        teacherMap.set(keyTeacher, s.id);
      }

      const keyRoom = `${s.dayOfWeek}-P${s.periodNumber}-${s.roomName}`;
      if (roomMap.has(keyRoom)) {
        conflictList.push(`Room Collision: ${s.roomName} occupied on ${s.dayOfWeek} Period ${s.periodNumber}`);
      } else {
        roomMap.set(keyRoom, s.id);
      }
    });

    return conflictList;
  }, [slots]);

  const handleOpenAddModal = (presetDay?: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday', presetPeriod?: number) => {
    setEditingSlotId(null);
    if (presetDay) setDayOfWeek(presetDay);
    if (presetPeriod) setPeriodNumber(presetPeriod);
    if (subjects.length > 0) setSelectedSubjectId(subjects[0].id);
    setTeacherName('Mr. Okello Patrick');
    setRoomName('Room 101');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (slot: TimetableSlot) => {
    setEditingSlotId(slot.id);
    setDayOfWeek(slot.dayOfWeek as any);
    setPeriodNumber(slot.periodNumber);
    setSelectedSubjectId(slot.subjectId);
    setTeacherName(slot.teacherName);
    setRoomName(slot.roomName);
    setIsModalOpen(true);
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    const subj = subjects.find((s) => s.id === selectedSubjectId);
    if (!subj) return;

    const periodTimes: Record<number, { start: string; end: string }> = {
      1: { start: '08:00', end: '08:40' },
      2: { start: '08:40', end: '09:20' },
      3: { start: '09:20', end: '10:00' },
      4: { start: '10:30', end: '11:10' },
      5: { start: '11:10', end: '11:50' },
      6: { start: '11:50', end: '12:30' },
      7: { start: '14:00', end: '14:40' },
      8: { start: '14:40', end: '15:20' },
    };

    try {
      if (editingSlotId) {
        await updateTimetableSlot(editingSlotId, {
          classGrade: selectedClass,
          stream: selectedStream,
          dayOfWeek,
          periodNumber,
          startTime: periodTimes[periodNumber]?.start || '08:00',
          endTime: periodTimes[periodNumber]?.end || '08:40',
          subjectId: subj.id,
          subjectName: subj.subjectName,
          teacherName,
          roomName,
        });
      } else {
        await addTimetableSlot({
          classGrade: selectedClass,
          stream: selectedStream,
          dayOfWeek,
          periodNumber,
          startTime: periodTimes[periodNumber]?.start || '08:00',
          endTime: periodTimes[periodNumber]?.end || '08:40',
          subjectId: subj.id,
          subjectName: subj.subjectName,
          teacherId: 't-assigned',
          teacherName,
          roomName,
        });
      }

      setIsModalOpen(false);
      setEditingSlotId(null);
      await loadData();
    } catch (err) {
      console.error('Error saving timetable slot:', err);
    }
  };

  const handleDelete = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setConfirmDeleteSlotId(id);
  };

  const confirmDeleteSlotAction = async () => {
    if (!confirmDeleteSlotId) return;
    try {
      await deleteTimetableSlot(confirmDeleteSlotId);
      setConfirmDeleteSlotId(null);
      await loadData();
    } catch (err) {
      console.error('Error deleting timetable slot:', err);
    }
  };

  if (loading && slots.length === 0 && classes.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <V26TimetableVersionBar />
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Clock className="w-5 h-5 text-purple-500 dark:text-purple-400" /> {sectorTerms.isHigherEd ? 'Lecture & Lab Timetable Matrix' : 'Timetable Engine & Schedule Matrix'}
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Live interactive timetable builder, {sectorTerms.cohortSingular.toLowerCase()} allocations, {sectorTerms.educatorSingular.toLowerCase()} schedule matrix, and conflict detector.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            disabled={solverBusy}
            onClick={async () => {
              setSolverBusy(true);
              try {
                const res = await fetch(`${API_BASE}/academics/timetable/conflicts`, { headers: getAuthHeaders() });
                const data = await res.json();
                setSolverStatus({
                  type: data.conflictCount > 0 ? 'warn' : 'ok',
                  text: data.conflictCount > 0
                    ? `${data.conflictCount} unresolved conflict(s) found.`
                    : `No conflicts across ${data.slotCount || 0} slot(s). Ready to approve.`,
                });
              } catch (err: any) {
                setSolverStatus({ type: 'err', text: err?.message || 'Conflict check failed.' });
              } finally {
                setSolverBusy(false);
              }
            }}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold border border-amber-500/30 flex items-center gap-1.5"
          >
            <AlertTriangle className="w-3.5 h-3.5" /> Check Conflicts
          </button>
          <button
            disabled={solverBusy || subjects.length === 0}
            onClick={async () => {
              setSolverBusy(true);
              try {
                const reqs = subjects.slice(0, 6).map((subj, idx) => ({
                  classGrade: selectedClass,
                  stream: selectedStream,
                  subjectId: subj.id,
                  subjectName: subj.subjectName,
                  teacherId: `t-${idx + 1}`,
                  teacherName: teacherName || 'Staff Teacher',
                  roomName: `Room ${101 + idx}`,
                  periodsPerWeek: idx < 2 ? 4 : 3,
                  allowDouble: idx === 0,
                }));
                const res = await fetch(`${API_BASE}/academics/timetable/generate`, {
                  method: 'POST',
                  headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
                  body: JSON.stringify({ requests: reqs, commit: true, breakAfterPeriods: [3, 6] }),
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'Generation failed.');
                setSolverStatus({
                  type: data.conflicts?.length ? 'warn' : 'ok',
                  text: `Constraint solver placed ${data.generatedSlots?.length || 0} slot(s); ${data.unplaced?.length || 0} unplaced; ${data.conflicts?.length || 0} conflicts.`,
                });
                await loadData();
              } catch (err: any) {
                setSolverStatus({ type: 'err', text: err?.message || 'Generation failed.' });
              } finally {
                setSolverBusy(false);
              }
            }}
            className="px-3 py-2 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 text-xs font-bold border border-amber-500/40 flex items-center gap-1.5"
          >
            <Calendar className="w-3.5 h-3.5" /> Auto-Generate
          </button>
          <button
            disabled={solverBusy}
            onClick={async () => {
              setSolverBusy(true);
              try {
                const res = await fetch(`${API_BASE}/academics/timetable/approve`, {
                  method: 'POST',
                  headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
                });
                const data = await res.json();
                if (!res.ok) {
                  setSolverStatus({ type: 'warn', text: data.error || 'Cannot approve timetable.' });
                } else {
                  setSolverStatus({ type: 'ok', text: `Approved ${data.approvedCount || 0} conflict-free slot(s).` });
                  await loadData();
                }
              } catch (err: any) {
                setSolverStatus({ type: 'err', text: err?.message || 'Approval failed.' });
              } finally {
                setSolverBusy(false);
              }
            }}
            className="px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 text-xs font-bold border border-emerald-500/40 flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
          </button>
          <button
            onClick={() => window.print()}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 flex items-center gap-2"
          >
            <Printer className="w-4 h-4" /> Print Timetable
          </button>
          <button
            onClick={() => handleOpenAddModal()}
            className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shadow-lg shadow-purple-600/30 flex items-center gap-2"
          >
            <Plus className="w-4 h-4" /> Add Slot
          </button>
        </div>
      </div>

      {solverStatus && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            solverStatus.type === 'ok'
              ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
              : solverStatus.type === 'warn'
                ? 'bg-amber-950/40 border-amber-500/40 text-amber-200'
                : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
          }`}
        >
          {solverStatus.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{solverStatus.text}</span>
        </div>
      )}

      {/* Selector Bar: Responsive Matrix with 48px touch targets */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* Academic Year Selector */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              Academic Year
            </label>
            <div className="relative">
              <select
                aria-label="Select Academic Year"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-full min-h-[48px] appearance-none rounded-xl px-3.5 py-3 pr-10 text-xs font-bold bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 cursor-pointer transition-all"
              >
                {years.length > 0 ? (
                  years.map((y) => (
                    <option key={y.id} value={y.yearName} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                      Year {y.yearName} {y.isCurrent ? '(Current)' : ''}
                    </option>
                  ))
                ) : (
                  <>
                    <option value="2026" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Year 2026 (Current)</option>
                    <option value="2027" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Year 2027</option>
                  </>
                )}
              </select>
              <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-slate-600 dark:text-slate-300">
                <ChevronDown className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
              </div>
            </div>
          </div>

          {/* Academic Term / Semester Selector */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              {sectorTerms.isHigherEd ? `Academic ${sectorTerms.periodSingular}` : 'Academic Term'}
            </label>
            <div className="relative">
              <select
                aria-label={sectorTerms.isHigherEd ? `Select Academic ${sectorTerms.periodSingular}` : 'Select Academic Term'}
                value={selectedTerm}
                onChange={(e) => setSelectedTerm(e.target.value)}
                className="w-full min-h-[48px] appearance-none rounded-xl px-3.5 py-3 pr-10 text-xs font-bold bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 cursor-pointer transition-all"
              >
                {terms.length > 0 ? (
                  terms.map((t) => (
                    <option key={t.id} value={t.termName} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                      {t.termName} {t.isCurrent ? '(Active)' : ''}
                    </option>
                  ))
                ) : sectorTerms.isHigherEd ? (
                  <>
                    <option value="Semester 1" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Semester 1 (Active)</option>
                    <option value="Semester 2" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Semester 2</option>
                    <option value="Recess / Summer" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Recess / Summer</option>
                  </>
                ) : (
                  <>
                    <option value="Term 1" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Term 1 (Active)</option>
                    <option value="Term 2" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Term 2</option>
                    <option value="Term 3" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Term 3</option>
                  </>
                )}
              </select>
              <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-slate-600 dark:text-slate-300">
                <ChevronDown className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
              </div>
            </div>
          </div>

          {/* School Class / Cohort Selector */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              {sectorTerms.isHigherEd ? `Select ${sectorTerms.cohortSingular}` : 'Select Class'}
            </label>
            <div className="relative">
              <select
                aria-label={sectorTerms.isHigherEd ? `Select ${sectorTerms.cohortSingular}` : 'Select Class'}
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="w-full min-h-[48px] appearance-none rounded-xl px-3.5 py-3 pr-10 text-xs font-bold bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 cursor-pointer transition-all"
              >
                {classes.length > 0 ? (
                  classes.map((c) => (
                    <option key={c.id} value={c.className} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                      {c.className} ({c.classCode})
                    </option>
                  ))
                ) : (
                  defaultSectorClasses.map((clsName) => (
                    <option key={clsName} value={clsName} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                      {clsName}
                    </option>
                  ))
                )}
              </select>
              <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-slate-600 dark:text-slate-300">
                <ChevronDown className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
              </div>
            </div>
          </div>

          {/* Stream Selector */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              Select Stream
            </label>
            <div className="relative">
              <select
                aria-label="Select Stream"
                value={selectedStream}
                onChange={(e) => setSelectedStream(e.target.value)}
                className="w-full min-h-[48px] appearance-none rounded-xl px-3.5 py-3 pr-10 text-xs font-bold bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 cursor-pointer transition-all"
              >
                <option value="North" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">North Stream</option>
                <option value="South" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">South Stream</option>
                <option value="East" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">East Stream</option>
                <option value="West" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">West Stream</option>
                <option value="A" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Stream A</option>
                <option value="B" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Stream B</option>
                <option value="Science" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Science</option>
                <option value="Arts" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Arts</option>
              </select>
              <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-slate-600 dark:text-slate-300">
                <ChevronDown className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
              </div>
            </div>
          </div>
        </div>

        {/* Schedule Conflict Status Banner */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
          {conflicts.length > 0 ? (
            <div className="px-3.5 py-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 dark:text-rose-400 text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{conflicts.length} Conflict(s) Detected in Schedule Matrix</span>
            </div>
          ) : (
            <div className="px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Schedule Matrix Conflict-Free ({selectedClass} - {selectedStream} Stream, {selectedYear} {selectedTerm})</span>
            </div>
          )}
        </div>
      </div>

      {/* Timetable Grid Matrix */}
      <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 overflow-x-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xs font-bold text-white uppercase tracking-wider">
            Weekly Schedule Matrix for {selectedClass} - {selectedStream} Stream
          </h2>
          <span className="text-[11px] text-slate-400">Click any free cell to add a lesson, or click a lesson to edit</span>
        </div>

        <table className="w-full text-center border-collapse min-w-[700px]">
          <thead>
            <tr className="bg-slate-950 text-slate-400 text-[10px] uppercase font-bold tracking-wider border-b border-slate-800">
              <th className="p-3 text-left w-28 border-r border-slate-800">Period / Time</th>
              {days.map((day) => (
                <th key={day} className="p-3 border-r border-slate-800/60 last:border-r-0">
                  {day}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 text-xs">
            {periods.map((p) => (
              <tr key={p.num} className="hover:bg-slate-800/30 transition-colors">
                <td className="p-3 text-left bg-slate-950/60 font-mono text-[11px] text-slate-300 font-bold border-r border-slate-800">
                  <div>P{p.num}</div>
                  <div className="text-[9px] text-slate-500 font-normal">{p.time}</div>
                </td>

                {days.map((day) => {
                  const slot = slots.find((s) => s.dayOfWeek === day && s.periodNumber === p.num);
                  return (
                    <td key={day} className="p-2 border-r border-slate-800/40 last:border-r-0 align-top h-20">
                      {slot ? (
                        <div
                          onClick={() => handleOpenEditModal(slot)}
                          className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-purple-500/50 hover:bg-slate-900 transition-all text-left relative group cursor-pointer shadow-xs"
                        >
                          <div className="flex items-center justify-between">
                            <div className="font-bold text-purple-300 text-xs">{slot.subjectName}</div>
                            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenEditModal(slot);
                                }}
                                className="text-slate-400 hover:text-white p-0.5"
                                title="Edit Slot"
                              >
                                <Edit2 className="w-3 h-3" />
                              </button>
                              <button
                                onClick={(e) => handleDelete(slot.id, e)}
                                className="text-rose-400 hover:text-rose-300 p-0.5"
                                title="Remove Slot"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-1 flex items-center gap-1">
                            <User className="w-2.5 h-2.5 text-slate-500" /> {slot.teacherName}
                          </div>
                          <div className="text-[9px] text-slate-500 font-mono mt-0.5 flex items-center gap-1">
                            <Building className="w-2.5 h-2.5 text-slate-600" /> {slot.roomName}
                          </div>
                        </div>
                      ) : (
                        <button
                          onClick={() => handleOpenAddModal(day, p.num)}
                          className="w-full h-full min-h-[60px] rounded-xl border border-dashed border-slate-800/60 hover:border-purple-500/50 hover:bg-purple-950/20 flex flex-col items-center justify-center text-[10px] text-slate-600 hover:text-purple-400 transition-all group"
                        >
                          <Plus className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                          <span>Free</span>
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Modal: Add or Edit Slot */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Clock className="w-5 h-5 text-purple-400" />
                {editingSlotId ? 'Edit Timetable Slot' : 'Allocate Timetable Slot'}
              </h2>
              <button
                onClick={() => {
                  setIsModalOpen(false);
                  setEditingSlotId(null);
                }}
                className="text-slate-400 hover:text-white p-1"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSlot} className="space-y-4 mt-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[10px] tracking-wider">
                    Day of Week
                  </label>
                  <div className="relative">
                    <select
                      aria-label="Day of Week"
                      value={dayOfWeek}
                      onChange={(e) => setDayOfWeek(e.target.value as any)}
                      className="w-full min-h-[48px] appearance-none rounded-xl px-3.5 py-3 pr-10 text-xs font-semibold bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 cursor-pointer transition-all"
                    >
                      {days.map((d) => (
                        <option key={d} value={d} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                          {d}
                        </option>
                      ))}
                    </select>
                    <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-slate-600 dark:text-slate-300">
                      <ChevronDown className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[10px] tracking-wider">
                    Period Number & Time
                  </label>
                  <div className="relative">
                    <select
                      aria-label="Period Number"
                      value={periodNumber}
                      onChange={(e) => setPeriodNumber(Number(e.target.value))}
                      className="w-full min-h-[48px] appearance-none rounded-xl px-3.5 py-3 pr-10 text-xs font-semibold bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 cursor-pointer transition-all"
                    >
                      {periods.map((p) => (
                        <option key={p.num} value={p.num} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                          Period {p.num} ({p.time})
                        </option>
                      ))}
                    </select>
                    <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-slate-600 dark:text-slate-300">
                      <ChevronDown className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[10px] tracking-wider">
                  Select Subject
                </label>
                <div className="relative">
                  <select
                    aria-label="Select Subject"
                    value={selectedSubjectId}
                    onChange={(e) => setSelectedSubjectId(e.target.value)}
                    className="w-full min-h-[48px] appearance-none rounded-xl px-3.5 py-3 pr-10 text-xs font-semibold bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 cursor-pointer transition-all"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                        {s.subjectName} ({s.subjectCode}) — {s.department}
                      </option>
                    ))}
                  </select>
                  <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-slate-600 dark:text-slate-300">
                    <ChevronDown className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[10px] tracking-wider">
                  Assigned Teacher
                </label>
                <input
                  type="text"
                  required
                  value={teacherName}
                  onChange={(e) => setTeacherName(e.target.value)}
                  className="w-full min-h-[48px] rounded-xl px-3.5 py-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-medium focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 transition-all"
                  placeholder="e.g. Mr. Okello Patrick"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[10px] tracking-wider">
                  Classroom / Lab Room
                </label>
                <input
                  type="text"
                  required
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  className="w-full min-h-[48px] rounded-xl px-3.5 py-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-medium focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 transition-all"
                  placeholder="e.g. Room 101, Science Lab 2"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsModalOpen(false);
                    setEditingSlotId(null);
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold shadow-md shadow-purple-600/30 flex items-center gap-2 transition-all cursor-pointer"
                >
                  {editingSlotId ? 'Update Slot' : 'Save Slot'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Slot Modal */}
      {confirmDeleteSlotId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white">Remove Timetable Slot?</h3>
            <p className="text-xs text-slate-300">
              Are you sure you want to remove this lesson from the timetable?
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteSlotId(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteSlotAction}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                Remove Slot
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
