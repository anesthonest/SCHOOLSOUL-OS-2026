import React, { useState, useEffect, useCallback } from 'react';
import {
  FileSpreadsheet,
  Download,
  Printer,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Unlock,
  Upload,
  History,
  Lock,
  AlertTriangle,
  Users,
  RefreshCw,
  ShieldAlert,
  XCircle,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { MarkSheet, MarkAuditLog, SchoolClass, Subject, ALevelCombination } from '../types';
import {
  getSectorTerminology,
  getDefaultClassesForSector,
  resolveInstitutionSector,
} from '../services/sectorConfig';
import { evaluateRuleEligibility, type EligibilityEvaluationResult } from '../services/sectorApi';
import {
  fetchClassList,
  fetchMarkSheets,
  createOrOpenMarkSheet,
  fetchMarkSheetDetail,
  fetchMarkSheetTemplate,
  saveMarkSheetScores,
  importMarkSheetScores,
  submitMarkSheet,
  approveMarkSheet,
  reopenMarkSheet,
  fetchCombinations,
  getSchoolClasses,
  getSubjects,
} from '../services/academicsApi';
import { fetchCourses } from '../services/higherEdApi';
import { exportToCSV, exportToExcelXLS, exportTableToPDF, parseCSVText, triggerPrint, type ExportColumn } from '../utils/exportUtils';

const CLASS_LIST_COLUMNS: Array<{ key: string; label: string; guardianOnly?: boolean }> = [
  { key: 'sn', label: '#' },
  { key: 'admissionNumber', label: 'Admission No.' },
  { key: 'fullName', label: 'Student Name' },
  { key: 'gender', label: 'Gender' },
  { key: 'classGrade', label: 'Class' },
  { key: 'stream', label: 'Stream' },
  { key: 'combinationCode', label: 'Combination' },
  { key: 'status', label: 'Status' },
  { key: 'guardianName', label: 'Guardian Name', guardianOnly: true },
  { key: 'guardianPhone', label: 'Guardian Phone', guardianOnly: true },
];

export const ClassListsAndMarkSheetsPage: React.FC = () => {
  const { schoolProfile } = useAuth();
  const { showSuccess, showError, showInfo } = useToast();
  const sectorInfo = resolveInstitutionSector(schoolProfile);
  const terms = getSectorTerminology(schoolProfile);
  const periodOptions = terms.isHigherEd ? ['Semester 1', 'Semester 2', 'Summer Term'] : ['Term 1', 'Term 2', 'Term 3'];
  const defaultPeriod = terms.isHigherEd ? 'Semester 1' : schoolProfile?.academicTerm || 'Term 1';
  const defaultSectorClasses = getDefaultClassesForSector(sectorInfo.sector, sectorInfo.subType, sectorInfo.supportedSectors);

  const [activeTab, setActiveTab] = useState<'class-lists' | 'mark-sheets'>('class-lists');
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [combinations, setCombinations] = useState<ALevelCombination[]>([]);

  // Class List State
  const [listFilters, setListFilters] = useState({
    academicYear: schoolProfile?.academicYear || '2026',
    term: defaultPeriod,
    classGrade: 'ALL',
    stream: 'ALL',
    combinationId: 'ALL',
    includeGuardians: false,
  });
  const [selectedCols, setSelectedCols] = useState<string[]>([
    'sn',
    'admissionNumber',
    'fullName',
    'gender',
    'classGrade',
    'stream',
    'status',
  ]);
  const [classListRows, setClassListRows] = useState<any[]>([]);
  const [canViewGuardians, setCanViewGuardians] = useState(false);
  const [loadingList, setLoadingList] = useState(false);

  // Mark Sheets State
  const [markSheets, setMarkSheets] = useState<MarkSheet[]>([]);
  const [activeSheet, setActiveSheet] = useState<MarkSheet | null>(null);
  const [sheetAuditLogs, setSheetAuditLogs] = useState<MarkAuditLog[]>([]);
  const [scoreEdits, setScoreEdits] = useState<Record<string, { score: string; comment: string }>>({});
  const [sheetForm, setSheetForm] = useState({
    academicYear: schoolProfile?.academicYear || '2026',
    term: defaultPeriod,
    classGrade: defaultSectorClasses[0] || 'Senior 1',
    stream: 'ALL',
    subjectId: '',
    examTitle: terms.isHigherEd ? 'End of Semester Examinations' : 'End of Term Examinations',
    maxScore: 100,
  });
  const [loadingSheets, setLoadingSheets] = useState(false);
  const [savingScores, setSavingScores] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [showReopenModal, setShowReopenModal] = useState(false);
  const [importErrors, setImportErrors] = useState<any[]>([]);
  const [eligibilityModalResult, setEligibilityModalResult] = useState<EligibilityEvaluationResult | null>(null);
  const [checkingStudentId, setCheckingStudentId] = useState<string | null>(null);

  const classOptions = Array.from(
    new Set([
      ...classes.map((c) => c.className).filter(Boolean),
      ...defaultSectorClasses,
    ])
  );

  useEffect(() => {
    Promise.all([
      getSchoolClasses(),
      getSubjects(),
      fetchCombinations(),
      terms.isHigherEd ? fetchCourses().catch(() => []) : Promise.resolve([]),
    ]).then(([cls, subjs, comboRes, heCourses]) => {
      setClasses(cls || []);
      const baseSubjs: Subject[] = Array.isArray(subjs) ? [...subjs] : [];
      if (terms.isHigherEd && Array.isArray(heCourses)) {
        for (const c of heCourses) {
          if (!baseSubjs.some((s) => s.id === c.id)) {
            baseSubjs.unshift({
              id: c.id,
              subjectCode: c.courseCode,
              subjectName: c.courseTitle,
              department: c.department || 'General Studies',
              classification: 'Core',
              curriculumType: 'Higher Education & TVET',
              classIds: [c.studyLevel || 'Year 1 - Semester 1'],
              teacherIds: [],
              isActive: c.status !== 'Archived',
              createdAt: c.createdAt || new Date().toISOString(),
              updatedAt: c.createdAt || new Date().toISOString(),
            });
          }
        }
      }
      setSubjects(baseSubjs);
      setCombinations(comboRes.combinations || []);
      if (cls?.length && !sheetForm.classGrade) {
        setSheetForm((p) => ({ ...p, classGrade: cls[0].className }));
      }
      if (baseSubjs.length && !sheetForm.subjectId) {
        setSheetForm((p) => ({ ...p, subjectId: baseSubjs[0].id }));
      }
    });
  }, [terms.isHigherEd]);

  const loadClassList = useCallback(async () => {
    setLoadingList(true);
    try {
      const data = await fetchClassList(listFilters);
      setClassListRows(data.rows || []);
      setCanViewGuardians(Boolean(data.canViewGuardianContacts));
    } catch (err: any) {
      showError(err.message || 'Failed to load class list');
    } finally {
      setLoadingList(false);
    }
  }, [listFilters, showError]);

  const loadMarkSheets = useCallback(async () => {
    setLoadingSheets(true);
    try {
      const list = await fetchMarkSheets();
      setMarkSheets(list || []);
    } catch (err: any) {
      showError(err.message || 'Failed to load mark sheets');
    } finally {
      setLoadingSheets(false);
    }
  }, [showError]);

  useEffect(() => {
    if (activeTab === 'class-lists') loadClassList();
    else loadMarkSheets();
  }, [activeTab, loadClassList, loadMarkSheets]);

  const openMarkSheetDetail = async (id: string) => {
    try {
      const { markSheet, auditLogs } = await fetchMarkSheetDetail(id);
      setActiveSheet(markSheet);
      setSheetAuditLogs(auditLogs || []);
      const edits: Record<string, { score: string; comment: string }> = {};
      for (const entry of markSheet.entries || []) {
        edits[entry.studentId] = {
          score: entry.score === null || entry.score === undefined ? '' : String(entry.score),
          comment: entry.comment || '',
        };
      }
      setScoreEdits(edits);
      setImportErrors([]);
    } catch (err: any) {
      showError(err.message || 'Failed to open mark sheet');
    }
  };

  const handleCreateOrOpenSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheetForm.subjectId) {
      showError('Select a subject first.');
      return;
    }
    try {
      const sheet = await createOrOpenMarkSheet(sheetForm);
      showSuccess(`Mark sheet "${sheet.examTitle}" ready.`);
      await loadMarkSheets();
      await openMarkSheetDetail(sheet.id);
    } catch (err: any) {
      showError(err.message || 'Failed to open mark sheet');
    }
  };

  const handleSaveScores = async () => {
    if (!activeSheet) return;
    const entries = (activeSheet.entries || []).map((e) => {
      const edit = scoreEdits[e.studentId] || { score: '', comment: '' };
      const raw = edit.score.trim();
      const scoreVal = raw === '' ? null : Number(raw);
      return {
        studentId: e.studentId,
        admissionNumber: e.admissionNumber,
        score: scoreVal,
        comment: edit.comment,
      };
    });

    // Front-end validation against maxScore and non-negative
    for (const entry of entries) {
      if (entry.score !== null) {
        if (Number.isNaN(entry.score) || entry.score < 0 || entry.score > activeSheet.maxScore) {
          showError(
            `Invalid score (${entry.score}) for ${entry.admissionNumber}. Must be blank or between 0 and ${activeSheet.maxScore}.`
          );
          return;
        }
      }
    }

    setSavingScores(true);
    try {
      const res = await saveMarkSheetScores(activeSheet.id, entries);
      if (res.rejected?.length) {
        setImportErrors(res.rejected);
        showInfo(`Saved ${res.updatedCount} marks, ${res.rejected.length} rejected.`);
      } else {
        showSuccess(`Saved ${res.updatedCount} marks cleanly (blank vs 0 preserved).`);
      }
      await openMarkSheetDetail(activeSheet.id);
      await loadMarkSheets();
    } catch (err: any) {
      showError(err.message || 'Failed to save marks');
    } finally {
      setSavingScores(false);
    }
  };

  const handleDownloadBlankTemplate = async (format: 'csv' | 'excel' | 'pdf') => {
    if (!activeSheet) return;
    try {
      const data = await fetchMarkSheetTemplate(activeSheet.id);
      const cols: ExportColumn[] = [
        { key: 'admissionNumber', label: 'admissionNumber' },
        { key: 'studentName', label: 'studentName' },
        { key: 'classGrade', label: 'classGrade' },
        { key: 'subjectCode', label: 'subjectCode' },
        { key: 'maxScore', label: 'maxScore' },
        { key: 'score', label: 'score' },
        { key: 'comment', label: 'comment' },
      ];
      const baseName = `marksheet_template_${activeSheet.classGrade}_${activeSheet.subjectCode}`.replace(/\s+/g, '_');
      if (format === 'csv') exportToCSV(baseName, cols, data.templateRows);
      else if (format === 'excel')
        exportToExcelXLS(
          baseName,
          `${activeSheet.examTitle} — ${activeSheet.subjectName} (Max: ${activeSheet.maxScore})`,
          schoolProfile?.schoolName || 'SchoolSoul Institution',
          cols,
          data.templateRows
        );
      else
        await exportTableToPDF(baseName, {
          title: `Mark Sheet Template: ${activeSheet.subjectName} (${activeSheet.classGrade})`,
          subtitle: `${activeSheet.examTitle} · Max Score: ${activeSheet.maxScore}`,
          schoolName: schoolProfile?.schoolName || 'SchoolSoul Institution',
          columns: cols,
          rows: data.templateRows,
        });
    } catch (err: any) {
      showError(err.message || 'Failed to download template');
    }
  };

  const handleImportCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!activeSheet || !e.target.files?.[0]) return;
    try {
      const text = await e.target.files[0].text();
      const parsed = parseCSVText(text);
      if (parsed.length === 0) {
        showError('CSV file contained no data rows.');
        return;
      }
      const rows = parsed.map((r) => ({
        admissionNumber: r.admissionNumber || r['Admission No.'] || r.admission_number || '',
        studentId: r.studentId || '',
        score: r.score ?? r.Score ?? r.mark ?? '',
        comment: r.comment || r.Comment || '',
      }));
      const res = await importMarkSheetScores(activeSheet.id, rows);
      setImportErrors(res.rejected || []);
      const msg = `Imported ${res.updatedCount} scores${res.rejected?.length ? ` (${res.rejected.length} rejected)` : ''}.`;
      if (res.rejected?.length) showInfo(msg);
      else showSuccess(msg);
      await openMarkSheetDetail(activeSheet.id);
    } catch (err: any) {
      showError(err.message || 'Failed to import CSV marks');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmitForApproval = async () => {
    if (!activeSheet) return;
    try {
      await submitMarkSheet(activeSheet.id);
      showSuccess('Mark sheet submitted for approval.');
      await openMarkSheetDetail(activeSheet.id);
      await loadMarkSheets();
    } catch (err: any) {
      showError(err.message || 'Failed to submit mark sheet');
    }
  };

  const handleApproveAndLock = async () => {
    if (!activeSheet) return;
    try {
      await approveMarkSheet(activeSheet.id, true);
      showSuccess('Mark sheet approved and locked.');
      await openMarkSheetDetail(activeSheet.id);
      await loadMarkSheets();
    } catch (err: any) {
      showError(err.message || 'Approval denied');
    }
  };

  const handleReopenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSheet || !reopenReason.trim()) return;
    try {
      await reopenMarkSheet(activeSheet.id, reopenReason.trim());
      showInfo('Mark sheet reopened to Draft.');
      setShowReopenModal(false);
      setReopenReason('');
      await openMarkSheetDetail(activeSheet.id);
      await loadMarkSheets();
    } catch (err: any) {
      showError(err.message || 'Failed to reopen mark sheet');
    }
  };

  const handleCheckRulesEligibility = async (studentId: string) => {
    setCheckingStudentId(studentId);
    try {
      const result = await evaluateRuleEligibility(studentId);
      setEligibilityModalResult(result);
    } catch (err: any) {
      showError(err.message || 'Failed to evaluate eligibility rules');
    } finally {
      setCheckingStudentId(null);
    }
  };

  const visibleColumnDefs = CLASS_LIST_COLUMNS.filter(
    (c) => (sectorInfo.sector === 'SECONDARY' || c.key !== 'combinationCode')
  ).map((c) =>
    c.key === 'fullName'
      ? { ...c, label: `${terms.learnerSingular} Name` }
      : c.key === 'classGrade'
      ? { ...c, label: terms.cohortSingular }
      : c
  );

  const activeListColumns: ExportColumn[] = visibleColumnDefs
    .filter((c) => selectedCols.includes(c.key) && (!c.guardianOnly || (listFilters.includeGuardians && canViewGuardians)))
    .map((c) => ({ key: c.key, label: c.label }));

  const exportClassList = async (format: 'pdf' | 'excel' | 'csv') => {
    const schoolName = schoolProfile?.schoolName || 'SchoolSoul Institution';
    const title = `Class List — ${listFilters.classGrade} (${listFilters.academicYear} ${listFilters.term})`;
    if (format === 'csv') exportToCSV(`class_list_${listFilters.classGrade}`, activeListColumns, classListRows);
    else if (format === 'excel')
      exportToExcelXLS(`class_list_${listFilters.classGrade}`, title, schoolName, activeListColumns, classListRows);
    else
      await exportTableToPDF(`class_list_${listFilters.classGrade}`, {
        title,
        subtitle: `Total Learners: ${classListRows.length}`,
        schoolName,
        columns: activeListColumns,
        rows: classListRows,
      });
  };

  const exportActiveMarkSheet = async (format: 'pdf' | 'excel' | 'csv') => {
    if (!activeSheet) return;
    const cols: ExportColumn[] = [
      { key: 'admissionNumber', label: 'Admission No.' },
      { key: 'studentName', label: 'Student Name' },
      { key: 'score', label: `Score (/${activeSheet.maxScore})` },
      { key: 'percentage', label: '%' },
      { key: 'grade', label: 'Grade' },
      { key: 'comment', label: 'Comment' },
    ];
    const rows = (activeSheet.entries || []).map((e) => ({
      admissionNumber: e.admissionNumber,
      studentName: e.studentName,
      score: e.score === null || e.score === undefined ? 'Not Entered' : e.score,
      percentage: e.percentage === null || e.percentage === undefined ? '-' : `${e.percentage}%`,
      grade: e.grade || '-',
      comment: e.comment || '',
    }));
    const schoolName = schoolProfile?.schoolName || 'SchoolSoul Institution';
    const title = `${activeSheet.subjectName} (${activeSheet.classGrade}) — ${activeSheet.examTitle}`;
    if (format === 'csv') exportToCSV(`marks_${activeSheet.subjectCode}`, cols, rows);
    else if (format === 'excel') exportToExcelXLS(`marks_${activeSheet.subjectCode}`, title, schoolName, cols, rows);
    else
      await exportTableToPDF(`marks_${activeSheet.subjectCode}`, {
        title,
        subtitle: `${activeSheet.academicYear} ${activeSheet.term} · Status: ${activeSheet.status}`,
        schoolName,
        columns: cols,
        rows,
      });
  };

  const isLocked = activeSheet?.status === 'Approved' || activeSheet?.status === 'Locked';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileSpreadsheet className="w-6 h-6 text-blue-600" />
            {terms.cohortSingular} Lists &amp; Mark Sheets Engine
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Generate official {terms.cohortSingular.toLowerCase()} registers, download blank mark sheet templates, validate marks, and manage approvals.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl w-fit">
          <button
            onClick={() => setActiveTab('class-lists')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              activeTab === 'class-lists'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            Downloadable {terms.cohortSingular} Lists
          </button>
          <button
            onClick={() => setActiveTab('mark-sheets')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              activeTab === 'mark-sheets'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            Mark Sheets &amp; Approvals
          </button>
        </div>
      </div>

      {/* TAB 1: DOWNLOADABLE CLASS LISTS */}
      {activeTab === 'class-lists' && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className={`grid grid-cols-2 ${sectorInfo.sector === 'SECONDARY' ? 'sm:grid-cols-5' : 'sm:grid-cols-4'} gap-3 text-xs`}>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Year</label>
                <input
                  type="text"
                  value={listFilters.academicYear}
                  onChange={(e) => setListFilters({ ...listFilters, academicYear: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">{terms.periodSingular}</label>
                <select
                  value={listFilters.term}
                  onChange={(e) => setListFilters({ ...listFilters, term: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  {periodOptions.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">{terms.cohortSingular}</label>
                <select
                  value={listFilters.classGrade}
                  onChange={(e) => setListFilters({ ...listFilters, classGrade: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="ALL">All {terms.cohortPlural}</option>
                  {classOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Stream / Section</label>
                <input
                  type="text"
                  placeholder="ALL or North/A"
                  value={listFilters.stream}
                  onChange={(e) => setListFilters({ ...listFilters, stream: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              {sectorInfo.sector === 'SECONDARY' && (
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">A-Level Combo</label>
                  <select
                    value={listFilters.combinationId}
                    onChange={(e) => setListFilters({ ...listFilters, combinationId: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    <option value="ALL">All / Not Filtered</option>
                    {combinations.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Columns:</span>
                {visibleColumnDefs.filter((c) => !c.guardianOnly || canViewGuardians).map((col) => (
                  <label key={col.key} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={selectedCols.includes(col.key)}
                      onChange={() => {
                        setSelectedCols((prev) =>
                          prev.includes(col.key) ? prev.filter((k) => k !== col.key) : [...prev, col.key]
                        );
                      }}
                    />
                    {col.label}
                  </label>
                ))}
                {canViewGuardians && (
                  <label className="inline-flex items-center gap-1.5 font-semibold text-blue-600 dark:text-blue-400">
                    <input
                      type="checkbox"
                      checked={listFilters.includeGuardians}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setListFilters((p) => ({ ...p, includeGuardians: checked }));
                        if (checked) {
                          setSelectedCols((prev) => Array.from(new Set([...prev, 'guardianName', 'guardianPhone'])));
                        }
                      }}
                    />
                    Include Guardian Contacts
                  </label>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={loadClassList}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  onClick={() => exportClassList('pdf')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5 text-rose-600" />
                  PDF
                </button>
                <button
                  onClick={() => exportClassList('excel')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                  Excel
                </button>
                <button
                  onClick={() => exportClassList('csv')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
                >
                  CSV
                </button>
                <button
                  onClick={triggerPrint}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-600" />
                Live Class List Preview ({classListRows.length} learners)
              </span>
              {!canViewGuardians && (
                <span className="text-slate-400">Guardian contact columns restricted by RBAC permissions</span>
              )}
            </div>
            {/* Mobile Class List Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {classListRows.length === 0 ? (
                <div className="py-8 text-center text-slate-500">
                  No active {terms.learnerPlural.toLowerCase()} matched the selected filters.
                </div>
              ) : (
                classListRows.map((row, idx) => (
                  <div key={row.id || idx} className="p-4 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white text-sm truncate">
                          {row.sn ? `${row.sn}. ` : ''}{row.fullName}
                        </div>
                        <div className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
                          {row.admissionNumber}
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                        {row.status || 'Active'}
                      </span>
                    </div>
                    <div className="text-slate-600 dark:text-slate-300">
                      {row.classGrade} {row.stream ? `(${row.stream})` : ''}
                      {row.gender ? ` · ${row.gender}` : ''}
                      {row.combinationCode ? ` · ${row.combinationCode}` : ''}
                    </div>
                    {listFilters.includeGuardians && canViewGuardians && (row.guardianName || row.guardianPhone) && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Guardian: {row.guardianName || '—'} {row.guardianPhone ? `(${row.guardianPhone})` : ''}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Desktop Class List Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    {activeListColumns.map((col) => (
                      <th key={col.key} className="py-2.5 px-4 font-semibold whitespace-nowrap">
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {classListRows.length === 0 ? (
                    <tr>
                      <td colSpan={Math.max(1, activeListColumns.length)} className="py-8 text-center text-slate-500">
                        No active {terms.learnerPlural.toLowerCase()} matched the selected filters.
                      </td>
                    </tr>
                  ) : (
                    classListRows.map((row, idx) => (
                      <tr key={row.id || idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        {activeListColumns.map((col) => (
                          <td key={col.key} className="py-2.5 px-4 tabular-nums">
                            {row[col.key] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MARK SHEETS & RESULTS ENGINE */}
      {activeTab === 'mark-sheets' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Panel: Create / Open & Existing Sheets */}
          <div className="space-y-4">
            <form
              onSubmit={handleCreateOrOpenSheet}
              className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 text-xs"
            >
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-blue-600" />
                Open or Create Mark Sheet
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={sheetForm.academicYear}
                  onChange={(e) => setSheetForm({ ...sheetForm, academicYear: e.target.value })}
                  placeholder="Year"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <select
                  value={sheetForm.term}
                  onChange={(e) => setSheetForm({ ...sheetForm, term: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  {periodOptions.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={sheetForm.classGrade}
                  onChange={(e) => setSheetForm({ ...sheetForm, classGrade: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  {classOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={sheetForm.stream}
                  onChange={(e) => setSheetForm({ ...sheetForm, stream: e.target.value })}
                  placeholder="Stream (ALL)"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>

              <select
                value={sheetForm.subjectId}
                onChange={(e) => setSheetForm({ ...sheetForm, subjectId: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                required
              >
                <option value="">Select {terms.unitSingular}...</option>
                {subjects
                  .filter((s) => s.isActive !== false)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.subjectCode} — {s.subjectName}
                    </option>
                  ))}
              </select>

              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={sheetForm.examTitle}
                  onChange={(e) => setSheetForm({ ...sheetForm, examTitle: e.target.value })}
                  placeholder="Exam Title"
                  className="col-span-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={sheetForm.maxScore}
                  onChange={(e) => setSheetForm({ ...sheetForm, maxScore: Number(e.target.value) || 100 })}
                  title="Max Score"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 tabular-nums"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold"
              >
                Open Mark Sheet Workspace
              </button>
            </form>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-900 dark:text-white">
                  Saved Mark Sheets ({markSheets.length})
                </span>
                {loadingSheets && <RefreshCw className="w-3.5 h-3.5 animate-spin text-slate-400" />}
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto text-xs">
                {markSheets.length === 0 ? (
                  <p className="p-6 text-center text-slate-500">No mark sheets created yet.</p>
                ) : (
                  markSheets.map((ms) => (
                    <button
                      key={ms.id}
                      onClick={() => openMarkSheetDetail(ms.id)}
                      className={`w-full text-left p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors ${
                        activeSheet?.id === ms.id ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {ms.subjectName} · {ms.classGrade}
                        </span>
                        <span
                          className={`font-semibold ${
                            ms.status === 'Locked' || ms.status === 'Approved'
                              ? 'text-emerald-600'
                              : ms.status === 'Submitted'
                              ? 'text-blue-600'
                              : 'text-amber-600'
                          }`}
                        >
                          {ms.status}
                        </span>
                      </div>
                      <p className="text-slate-500 mt-0.5">
                        {ms.examTitle} &middot; {ms.academicYear} {ms.term} &middot; Max {ms.maxScore}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right Panel: Mark Sheet Editor & Lifecycle */}
          <div className="lg:col-span-2 space-y-4">
            {!activeSheet ? (
              <div className="p-12 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-2">
                <FileSpreadsheet className="w-9 h-9 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Select or Create a Mark Sheet
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Leave a score box empty if marks are not yet entered &mdash; typing 0 saves a real zero mark, and scores above the maximum are blocked.
                </p>
              </div>
            ) : (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                {/* Header & Action Bar */}
                <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {activeSheet.subjectName} ({activeSheet.subjectCode}) &mdash; {activeSheet.classGrade}{' '}
                        {activeSheet.stream !== 'ALL' ? `(${activeSheet.stream})` : ''}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {activeSheet.examTitle} &middot; {activeSheet.academicYear} {activeSheet.term} &middot; Max
                        Score: <span className="font-mono font-bold tabular-nums">{activeSheet.maxScore}</span> &middot;
                        Status:{' '}
                        <span className="font-bold text-blue-600 dark:text-blue-400">{activeSheet.status}</span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <button
                        onClick={() => handleDownloadBlankTemplate('pdf')}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5 text-rose-600" />
                        Blank PDF
                      </button>
                      <button
                        onClick={() => handleDownloadBlankTemplate('excel')}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                        Blank Excel
                      </button>
                      <button
                        onClick={() => handleDownloadBlankTemplate('csv')}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Blank CSV
                      </button>
                      {!isLocked && (
                        <label className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                          <Upload className="w-3.5 h-3.5 text-blue-600" />
                          Import CSV Marks
                          <input type="file" accept=".csv,text/csv" onChange={handleImportCSV} className="hidden" />
                        </label>
                      )}
                      <button
                        onClick={() => exportActiveMarkSheet('pdf')}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
                      >
                        PDF
                      </button>
                      <button
                        onClick={() => exportActiveMarkSheet('excel')}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
                      >
                        Excel
                      </button>
                      <button
                        onClick={() => exportActiveMarkSheet('csv')}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
                      >
                        CSV
                      </button>
                      <button
                        onClick={triggerPrint}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Print
                      </button>
                    </div>
                  </div>

                  {isLocked && (
                    <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
                      <span className="flex items-center gap-2 font-semibold">
                        <Lock className="w-4 h-4" />
                        Approved &amp; Locked by {activeSheet.approvedByName || 'Academic Authority'}. Editing blocked.
                      </span>
                      <button
                        onClick={() => setShowReopenModal(true)}
                        className="px-3 py-1 rounded-md bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 font-bold flex items-center gap-1"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        Authorized Reopen
                      </button>
                    </div>
                  )}

                  {importErrors.length > 0 && (
                    <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                      <p className="font-bold flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-amber-600" />
                        Rejected Import / Entry Rows ({importErrors.length})
                      </p>
                      {importErrors.slice(0, 5).map((err, i) => (
                        <p key={i}>
                          &bull; {err.identifier} (value: &quot;{String(err.value)}&quot;): {err.reason}
                        </p>
                      ))}
                    </div>
                  )}
                </div>

                {/* Mobile Mark Entry Cards */}
                <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {(activeSheet.entries || []).length === 0 ? (
                    <div className="py-8 text-center text-slate-500">
                      No {terms.learnerPlural.toLowerCase()} enrolled in {activeSheet.classGrade} ({activeSheet.stream}).
                    </div>
                  ) : (
                    (activeSheet.entries || []).map((entry) => {
                      const edit = scoreEdits[entry.studentId] || { score: '', comment: '' };
                      const num = edit.score.trim() === '' ? null : Number(edit.score);
                      const invalid =
                        num !== null && (Number.isNaN(num) || num < 0 || num > activeSheet.maxScore);
                      return (
                        <div key={entry.studentId} className="p-4 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 dark:text-white text-sm truncate">
                                {entry.studentName}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500">
                                {entry.admissionNumber} · Grade: <strong>{entry.grade || '—'}</strong> ({entry.percentage !== null && entry.percentage !== undefined ? `${entry.percentage}%` : '—'})
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCheckRulesEligibility(entry.studentId)}
                              disabled={checkingStudentId === entry.studentId}
                              className="px-2.5 py-2 min-h-[38px] rounded-lg bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400 text-[11px] font-semibold shrink-0"
                            >
                              {checkingStudentId === entry.studentId ? 'Checking...' : 'Check Rules'}
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-2">
                            <input
                              type="number"
                              step="0.5"
                              min={0}
                              max={activeSheet.maxScore}
                              disabled={isLocked}
                              placeholder={`/${activeSheet.maxScore}`}
                              value={edit.score}
                              onChange={(e) =>
                                setScoreEdits((prev) => ({
                                  ...prev,
                                  [entry.studentId]: { ...edit, score: e.target.value },
                                }))
                              }
                              className={`px-3 py-2 min-h-[44px] rounded-lg border font-mono tabular-nums ${
                                invalid
                                  ? 'border-rose-500 bg-rose-50 text-rose-700'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800'
                              }`}
                            />
                            <input
                              type="text"
                              disabled={isLocked}
                              placeholder="Remark..."
                              value={edit.comment}
                              onChange={(e) =>
                                setScoreEdits((prev) => ({
                                  ...prev,
                                  [entry.studentId]: { ...edit, comment: e.target.value },
                                }))
                              }
                              className="col-span-2 px-3 py-2 min-h-[44px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Desktop Mark Entry Grid */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold">Admission No.</th>
                        <th className="py-2.5 px-4 font-semibold">{terms.learnerSingular} Name</th>
                        <th className="py-2.5 px-4 font-semibold w-32">Score (/{activeSheet.maxScore})</th>
                        <th className="py-2.5 px-4 font-semibold">%</th>
                        <th className="py-2.5 px-4 font-semibold">Grade</th>
                        <th className="py-2.5 px-4 font-semibold">{terms.educatorSingular} Remark</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Rules</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(activeSheet.entries || []).length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-slate-500">
                            No {terms.learnerPlural.toLowerCase()} enrolled in {activeSheet.classGrade} ({activeSheet.stream}).
                          </td>
                        </tr>
                      ) : (
                        (activeSheet.entries || []).map((entry) => {
                          const edit = scoreEdits[entry.studentId] || { score: '', comment: '' };
                          const num = edit.score.trim() === '' ? null : Number(edit.score);
                          const invalid =
                            num !== null && (Number.isNaN(num) || num < 0 || num > activeSheet.maxScore);
                          return (
                            <tr key={entry.studentId} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                              <td className="py-2 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {entry.admissionNumber}
                              </td>
                              <td className="py-2 px-4 font-semibold text-slate-900 dark:text-white">
                                {entry.studentName}
                              </td>
                              <td className="py-2 px-4">
                                <input
                                  type="number"
                                  step="0.5"
                                  min={0}
                                  max={activeSheet.maxScore}
                                  disabled={isLocked}
                                  placeholder="Blank"
                                  value={edit.score}
                                  onChange={(e) =>
                                    setScoreEdits((prev) => ({
                                      ...prev,
                                      [entry.studentId]: { ...edit, score: e.target.value },
                                    }))
                                  }
                                  className={`w-24 px-2.5 py-1.5 rounded-lg border font-mono tabular-nums ${
                                    invalid
                                      ? 'border-rose-500 bg-rose-50 text-rose-700'
                                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800'
                                  }`}
                                />
                              </td>
                              <td className="py-2 px-4 font-mono tabular-nums">
                                {entry.percentage !== null && entry.percentage !== undefined ? `${entry.percentage}%` : '—'}
                              </td>
                              <td className="py-2 px-4 font-bold">{entry.grade || '—'}</td>
                              <td className="py-2 px-4">
                                <input
                                  type="text"
                                  disabled={isLocked}
                                  placeholder="Optional remark..."
                                  value={edit.comment}
                                  onChange={(e) =>
                                    setScoreEdits((prev) => ({
                                      ...prev,
                                      [entry.studentId]: { ...edit, comment: e.target.value },
                                    }))
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                                />
                              </td>
                              <td className="py-2 px-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleCheckRulesEligibility(entry.studentId)}
                                  disabled={checkingStudentId === entry.studentId}
                                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-blue-950/40 text-blue-600 dark:text-blue-400 text-[11px] font-semibold whitespace-nowrap"
                                >
                                  {checkingStudentId === entry.studentId ? 'Checking...' : 'Check Rules'}
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Workflow Footer */}
                {!isLocked && (
                  <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/40">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleSaveScores}
                        disabled={savingScores}
                        className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5"
                      >
                        <Save className="w-4 h-4" />
                        {savingScores ? 'Saving...' : 'Save Draft Marks'}
                      </button>

                      {activeSheet.status === 'Draft' && (
                        <button
                          onClick={handleSubmitForApproval}
                          className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5"
                        >
                          <Send className="w-4 h-4" />
                          Submit for Approval
                        </button>
                      )}
                    </div>

                    {activeSheet.status === 'Submitted' && (
                      <button
                        onClick={handleApproveAndLock}
                        className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        Approve &amp; Lock Results
                      </button>
                    )}
                  </div>
                )}

                {/* Mark Audit Trail */}
                <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                  <h4 className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <History className="w-4 h-4 text-slate-500" />
                    Immutable Mark Change Audit Log ({sheetAuditLogs.length})
                  </h4>
                  {sheetAuditLogs.length === 0 ? (
                    <p className="text-slate-400">No score modifications recorded yet.</p>
                  ) : (
                    <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {sheetAuditLogs.slice(0, 20).map((log) => (
                        <div key={log.id} className="py-1.5 flex items-center justify-between gap-2">
                          <span>
                            <strong>{log.studentName}</strong>: {log.previousScore ?? 'Blank'} &rarr;{' '}
                            <strong>{log.newScore ?? 'Blank'}</strong> ({log.reason})
                          </span>
                          <span className="text-slate-400 tabular-nums shrink-0">
                            {log.changedByName} &middot; {String(log.timestamp).split('T')[0]}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* REOPEN REASON MODAL */}
      {showReopenModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleReopenSubmit}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs shadow-2xl"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Authorize Mark Sheet Reopening
            </h3>
            <p className="text-slate-500">
              Reopening an approved mark sheet returns it to Draft status and writes an immutable entry to the audit log.
            </p>
            <textarea
              required
              rows={3}
              placeholder="Enter mandatory justification for reopening..."
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReopenModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold">
                Reopen Mark Sheet
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ADVISORY ELIGIBILITY CHECK MODAL (HUMAN REVIEW ONLY) */}
      {eligibilityModalResult && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-500" />
                  Advisory Eligibility Check — Human Review Only (No Auto-Blocking)
                </h3>
                <p className="text-slate-500 mt-0.5">
                  {eligibilityModalResult.studentName} · Attendance: <strong>{eligibilityModalResult.attendancePercent}%</strong> · Balance:{' '}
                  <strong>UGX {eligibilityModalResult.outstandingBalanceUGX.toLocaleString()}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setEligibilityModalResult(null)} className="text-slate-400 hover:text-slate-700">
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200">
              {eligibilityModalResult.decisionNote}
            </div>

            <div className="space-y-2">
              {eligibilityModalResult.flags.map((flag, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border flex items-start justify-between gap-2 ${
                    flag.status === 'PASS'
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                      : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                  }`}
                >
                  <div>
                    <p className="font-bold flex items-center gap-1.5">
                      {flag.status === 'PASS' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                      {flag.rule}
                    </p>
                    <p className="mt-0.5 text-[11px]">{flag.detail}</p>
                  </div>
                  <span className="font-mono font-bold text-[10px] px-2 py-0.5 rounded bg-white/70 dark:bg-slate-900/60 shrink-0">
                    {flag.status}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setEligibilityModalResult(null)}
                className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-bold"
              >
                Acknowledge &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
