import React, { useState, useEffect, useCallback } from 'react';
import {
  BarChart2,
  Play,
  Save,
  Copy,
  Trash2,
  Download,
  FileSpreadsheet,
  Printer,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  Edit3,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { ReportTemplate, SchoolClass, Subject } from '../types';
import {
  fetchReportMetadata,
  fetchReportTemplates,
  saveReportTemplate,
  updateReportTemplate,
  duplicateReportTemplate,
  deleteReportTemplate,
  generateCustomReport,
} from '../services/reportsApi';
import { getSchoolClasses, getSubjects } from '../services/academicsApi';
import { exportToCSV, exportToExcelXLS, exportTableToPDF, triggerPrint } from '../utils/exportUtils';

export const ReportingDesignerPage: React.FC = () => {
  const { schoolProfile } = useAuth();
  const { showSuccess, showError, showInfo } = useToast();

  const [categories, setCategories] = useState<string[]>([]);
  const [fieldsByCategory, setFieldsByCategory] = useState<Record<string, Array<{ key: string; label: string }>>>({});
  const [templates, setTemplates] = useState<ReportTemplate[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(true);

  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [templateName, setTemplateName] = useState('');
  const [templateDescription, setTemplateDescription] = useState('');
  const [category, setCategory] = useState('Student');
  const [selectedFields, setSelectedFields] = useState<string[]>([]);
  const [filters, setFilters] = useState({
    classGrade: 'ALL',
    stream: 'ALL',
    subjectId: 'ALL',
    academicYear: schoolProfile?.academicYear || '2026',
    term: 'ALL',
    status: 'ALL',
    fromDate: '',
    toDate: '',
  });
  const [branding, setBranding] = useState({
    includeSchoolLogo: true,
    headerText: schoolProfile?.schoolName || 'SchoolSoul OS Official Report',
    footerText: 'Generated from live institutional database',
  });

  const [generating, setGenerating] = useState(false);
  const [generatedReport, setGeneratedReport] = useState<{
    title: string;
    category: string;
    schoolName: string;
    generatedAt: string;
    generatedBy: string;
    branding: { headerText?: string; footerText?: string; includeSchoolLogo?: boolean };
    columns: Array<{ key: string; label: string }>;
    rows: Array<Record<string, any>>;
    summary: Record<string, any>;
  } | null>(null);

  const loadStudio = useCallback(async () => {
    setLoadingMeta(true);
    try {
      const [meta, tpls, cls, subjs] = await Promise.all([
        fetchReportMetadata(),
        fetchReportTemplates(),
        getSchoolClasses(),
        getSubjects().catch(() => []),
      ]);
      setCategories(meta.categories || []);
      setFieldsByCategory(meta.fieldsByCategory || {});
      setTemplates(tpls || []);
      setClasses(cls || []);
      setSubjects(subjs || []);

      if (meta.categories?.length > 0) {
        const initialCat = meta.categories.includes(category) ? category : meta.categories[0];
        setCategory(initialCat);
        const catFields = meta.fieldsByCategory[initialCat] || [];
        setSelectedFields((prev) => (prev.length > 0 ? prev : catFields.map((f) => f.key)));
      }
    } catch (err: any) {
      showError(err.message || 'Failed to load reporting designer metadata');
    } finally {
      setLoadingMeta(false);
    }
  }, [showError]);

  useEffect(() => {
    loadStudio();
  }, [loadStudio]);

  const handleCategoryChange = (nextCat: string) => {
    setCategory(nextCat);
    const available = fieldsByCategory[nextCat] || [];
    setSelectedFields(available.map((f) => f.key));
    setGeneratedReport(null);
  };

  const toggleField = (key: string) => {
    setSelectedFields((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const moveField = (key: string, dir: -1 | 1) => {
    const idx = selectedFields.indexOf(key);
    if (idx === -1) return;
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= selectedFields.length) return;
    const copy = [...selectedFields];
    const [removed] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, removed);
    setSelectedFields(copy);
  };

  const handleGeneratePreview = async () => {
    if (selectedFields.length === 0) {
      showError('Select at least one column to include in the report.');
      return;
    }
    setGenerating(true);
    try {
      const report = await generateCustomReport({
        name: templateName.trim() || `${category} Institutional Report`,
        category,
        selectedFields,
        filters,
        branding,
      });
      setGeneratedReport(report);
      showSuccess(`Generated live ${category} report (${report.rows.length} rows).`);
    } catch (err: any) {
      showError(err.message || 'Failed to generate report');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveTemplate = async () => {
    if (!templateName.trim()) {
      showError('Enter a template name before saving.');
      return;
    }
    try {
      if (editingTemplateId) {
        await updateReportTemplate(editingTemplateId, {
          name: templateName.trim(),
          category: category as any,
          description: templateDescription.trim(),
          selectedFields,
          filters,
          branding,
        });
        showSuccess('Report template updated.');
      } else {
        await saveReportTemplate({
          name: templateName.trim(),
          category: category as any,
          description: templateDescription.trim(),
          selectedFields,
          filters,
          branding,
        });
        showSuccess('Report template saved to library.');
      }
      setEditingTemplateId(null);
      await loadStudio();
    } catch (err: any) {
      showError(err.message || 'Failed to save template');
    }
  };

  const handleLoadTemplate = (tpl: ReportTemplate, autoRun = false) => {
    setEditingTemplateId(tpl.id);
    setTemplateName(tpl.name);
    setTemplateDescription(tpl.description || '');
    setCategory(tpl.category);
    setSelectedFields(tpl.selectedFields || []);
    setFilters({
      classGrade: tpl.filters?.classGrade || 'ALL',
      stream: tpl.filters?.stream || 'ALL',
      subjectId: tpl.filters?.subjectId || 'ALL',
      academicYear: tpl.filters?.academicYear || schoolProfile?.academicYear || '2026',
      term: tpl.filters?.term || 'ALL',
      status: tpl.filters?.status || 'ALL',
      fromDate: tpl.filters?.fromDate || '',
      toDate: tpl.filters?.toDate || '',
    });
    setBranding({
      includeSchoolLogo: tpl.branding?.includeSchoolLogo !== false,
      headerText: tpl.branding?.headerText || schoolProfile?.schoolName || '',
      footerText: tpl.branding?.footerText || '',
    });
    if (autoRun) {
      setGenerating(true);
      generateCustomReport({ templateId: tpl.id })
        .then((report) => setGeneratedReport(report))
        .catch((err) => showError(err.message || 'Failed to run template'))
        .finally(() => setGenerating(false));
    }
  };

  const handleDuplicateTemplate = async (id: string) => {
    try {
      await duplicateReportTemplate(id);
      showSuccess('Template duplicated.');
      await loadStudio();
    } catch (err: any) {
      showError(err.message || 'Failed to duplicate template');
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    try {
      await deleteReportTemplate(id);
      showInfo('Template deleted.');
      if (editingTemplateId === id) setEditingTemplateId(null);
      await loadStudio();
    } catch (err: any) {
      showError(err.message || 'Failed to delete template');
    }
  };

  const exportLiveReport = async (format: 'pdf' | 'excel' | 'csv') => {
    if (!generatedReport) return;
    const baseName = generatedReport.title.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const summaryLines = Object.entries(generatedReport.summary || {}).map(([k, v]) => `${k}: ${v}`);
    if (format === 'csv') exportToCSV(baseName, generatedReport.columns, generatedReport.rows);
    else if (format === 'excel')
      exportToExcelXLS(
        baseName,
        generatedReport.title,
        generatedReport.schoolName,
        generatedReport.columns,
        generatedReport.rows,
        summaryLines
      );
    else
      await exportTableToPDF(baseName, {
        title: generatedReport.title,
        schoolName: generatedReport.schoolName,
        headerText: generatedReport.branding?.headerText,
        footerText: generatedReport.branding?.footerText,
        columns: generatedReport.columns,
        rows: generatedReport.rows,
        summaryLines,
      });
  };

  const availableFields = fieldsByCategory[category] || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart2 className="w-6 h-6 text-blue-600" />
            Advanced Reporting &amp; Configurable Report Designer
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Query live school records across Student, Academic, Attendance, Finance, and Staff modules with reusable templates and PDF/Excel exports.
          </p>
        </div>

        <button
          onClick={loadStudio}
          className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center gap-1.5 w-fit"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingMeta ? 'animate-spin' : ''}`} />
          Sync Metadata
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Designer Controls & Saved Templates */}
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Report Configuration
            </h3>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Report Area / Category
              </label>
              <select
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat} Reports
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Template / Report Title
              </label>
              <input
                type="text"
                placeholder={`e.g. Term 1 ${category} Summary`}
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            {/* Filters */}
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <label className="block text-slate-500 mb-1">Class</label>
                <select
                  value={filters.classGrade}
                  onChange={(e) => setFilters({ ...filters, classGrade: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="ALL">All Classes</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.className}>
                      {c.className}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Subject</label>
                <select
                  value={filters.subjectId}
                  onChange={(e) => setFilters({ ...filters, subjectId: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="ALL">All Subjects</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.subjectName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Academic Year</label>
                <input
                  type="text"
                  value={filters.academicYear}
                  onChange={(e) => setFilters({ ...filters, academicYear: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Term</label>
                <select
                  value={filters.term}
                  onChange={(e) => setFilters({ ...filters, term: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="ALL">All Terms</option>
                  <option value="Term 1">Term 1</option>
                  <option value="Term 2">Term 2</option>
                  <option value="Term 3">Term 3</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">From Date</label>
                <input
                  type="date"
                  value={filters.fromDate}
                  onChange={(e) => setFilters({ ...filters, fromDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">To Date</label>
                <input
                  type="date"
                  value={filters.toDate}
                  onChange={(e) => setFilters({ ...filters, toDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-slate-500 mb-1">Status</label>
                <input
                  type="text"
                  placeholder="ALL (e.g. Active, Present, Completed)"
                  value={filters.status}
                  onChange={(e) => setFilters({ ...filters, status: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
            </div>

            {/* Columns Selector + Order */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-300">
                Select &amp; Order Columns
              </label>
              <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                {availableFields.map((field) => {
                  const checked = selectedFields.includes(field.key);
                  return (
                    <div key={field.key} className="flex items-center justify-between py-1">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleField(field.key)}
                        />
                        <span>{field.label}</span>
                      </label>
                      {checked && (
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => moveField(field.key, -1)}
                            className="p-1 text-slate-400 hover:text-slate-700"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveField(field.key, 1)}
                            className="p-1 text-slate-400 hover:text-slate-700"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Branding */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-300">Report Branding</label>
              <input
                type="text"
                placeholder="Header text"
                value={branding.headerText}
                onChange={(e) => setBranding({ ...branding, headerText: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
              <input
                type="text"
                placeholder="Footer text"
                value={branding.footerText}
                onChange={(e) => setBranding({ ...branding, footerText: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={handleGeneratePreview}
                disabled={generating}
                className="flex-1 py-2.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold flex items-center justify-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" />
                {generating ? 'Querying...' : 'Generate Live Preview'}
              </button>
              <button
                type="button"
                onClick={handleSaveTemplate}
                className="py-2.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1"
              >
                <Save className="w-3.5 h-3.5" />
                {editingTemplateId ? 'Update' : 'Save'}
              </button>
            </div>
          </div>

          {/* Saved Templates */}
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden text-xs">
            <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 font-bold text-slate-900 dark:text-white">
              Saved Report Templates ({templates.length})
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
              {templates.length === 0 ? (
                <p className="p-4 text-center text-slate-500">No saved templates yet.</p>
              ) : (
                templates.map((tpl) => (
                  <div key={tpl.id} className="p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">{tpl.name}</p>
                      <p className="text-slate-400">
                        {tpl.category} &middot; {tpl.selectedFields.length} fields
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => handleLoadTemplate(tpl, true)}
                        title="Run Template"
                        className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleLoadTemplate(tpl, false)}
                        title="Edit Template"
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDuplicateTemplate(tpl.id)}
                        title="Duplicate Template"
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteTemplate(tpl.id)}
                        title="Delete Template"
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right: Live Report Output */}
        <div className="lg:col-span-2">
          {!generatedReport ? (
            <div className="p-12 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-2">
              <BarChart2 className="w-10 h-10 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Configure Filters &amp; Click &ldquo;Generate Live Preview&rdquo;
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Reports query your school&apos;s actual database tables in real time &mdash; zero sample or fabricated figures are ever displayed.
              </p>
            </div>
          ) : (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {generatedReport.title}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {generatedReport.schoolName} &middot; Generated by {generatedReport.generatedBy} &middot;{' '}
                    <span className="tabular-nums">{generatedReport.rows.length} rows</span>
                  </p>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <button
                    onClick={() => exportLiveReport('pdf')}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5 text-rose-600" />
                    PDF
                  </button>
                  <button
                    onClick={() => exportLiveReport('excel')}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    Excel
                  </button>
                  <button
                    onClick={() => exportLiveReport('csv')}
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

              {/* Summary strip */}
              {Object.keys(generatedReport.summary || {}).length > 0 && (
                <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap gap-6 text-xs">
                  {Object.entries(generatedReport.summary).map(([key, val]) => (
                    <div key={key}>
                      <span className="text-slate-400 capitalize">{key.replace(/([A-Z])/g, ' $1')}: </span>
                      <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                        {typeof val === 'number' ? val.toLocaleString() : String(val)}
                      </strong>
                    </div>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      {generatedReport.columns.map((col) => (
                        <th key={col.key} className="py-2.5 px-4 font-semibold whitespace-nowrap">
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {generatedReport.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={Math.max(1, generatedReport.columns.length)}
                          className="py-10 text-center text-slate-500"
                        >
                          No live database records matched your selected filters.
                        </td>
                      </tr>
                    ) : (
                      generatedReport.rows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          {generatedReport.columns.map((col) => (
                            <td key={col.key} className="py-2.5 px-4 tabular-nums">
                              {typeof row[col.key] === 'number'
                                ? row[col.key].toLocaleString()
                                : String(row[col.key] ?? '')}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
