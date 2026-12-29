import React, { useEffect, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  CheckCircle,
  AlertTriangle,
  XCircle,
  Download,
  RefreshCw,
  Layers,
  Users,
  GraduationCap,
  BookOpen,
  DollarSign,
  History,
  RotateCcw,
  Calendar,
  Award,
  X,
} from 'lucide-react';
import {
  commitRealImportCsv,
  downloadRealImportTemplateCsv,
  fetchRealImportBatches,
  rollbackRealImportBatch,
  validateRealImportCsv,
  type RealDataProvenance,
  type RealImportBatch,
  type RealImportCategory,
  type RealImportValidationResponse,
} from '../../services/realDataImportApi';
import type { ImportCategory, ImportResult } from '../../services/bulkImportService';

interface BulkDataImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultCategory?: ImportCategory | RealImportCategory;
  onImportComplete?: (result: ImportResult) => void;
}

const CATEGORY_OPTIONS: Array<{ id: RealImportCategory; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'students', label: 'Students', icon: GraduationCap },
  { id: 'guardians', label: 'Guardians', icon: Users },
  { id: 'staff', label: 'Staff & Teachers', icon: Users },
  { id: 'classes', label: 'Classes & Streams', icon: Layers },
  { id: 'subjects', label: 'Subjects & Courses', icon: BookOpen },
  { id: 'programmes', label: 'Programmes (HE/TVET)', icon: Award },
  { id: 'fee-structures', label: 'Fee Structures', icon: DollarSign },
  { id: 'fee-balances', label: 'Opening Balances', icon: DollarSign },
  { id: 'academic-results', label: 'Academic Results', icon: FileSpreadsheet },
  { id: 'attendance', label: 'Attendance History', icon: Calendar },
];

function mapInitialCategory(raw?: string): RealImportCategory {
  if (raw === 'fees') return 'fee-structures';
  const match = CATEGORY_OPTIONS.find((c) => c.id === raw);
  return match ? match.id : 'students';
}

export const BulkDataImportModal: React.FC<BulkDataImportModalProps> = ({
  isOpen,
  onClose,
  defaultCategory = 'students',
  onImportComplete,
}) => {
  const [activeTab, setActiveTab] = useState<'import' | 'history'>('import');
  const [activeCategory, setActiveCategory] = useState<RealImportCategory>(mapInitialCategory(defaultCategory));
  const [provenance, setProvenance] = useState<RealDataProvenance>('IMPORTED_INSTITUTIONAL_DATA');
  const [step, setStep] = useState<'upload' | 'validate' | 'preview' | 'complete'>('upload');
  const [fileContent, setFileContent] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [validation, setValidation] = useState<RealImportValidationResponse | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [committedBatch, setCommittedBatch] = useState<RealImportBatch | null>(null);
  const [batches, setBatches] = useState<RealImportBatch[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [skipInvalidRows, setSkipInvalidRows] = useState(false);

  const loadHistory = async () => {
    setLoadingHistory(true);
    setErrorMsg(null);
    try {
      const list = await fetchRealImportBatches();
      setBatches(list);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load import history.');
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (isOpen && activeTab === 'history') {
      loadHistory();
    }
  }, [isOpen, activeTab]);

  if (!isOpen) return null;

  const handleDownloadTemplate = async () => {
    setErrorMsg(null);
    try {
      await downloadRealImportTemplateCsv(activeCategory);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to download template.');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = async (evt) => {
      const text = String(evt.target?.result || '');
      setFileContent(text);
      await runValidation(text);
    };
    reader.readAsText(file);
  };

  const runValidation = async (text: string) => {
    setIsProcessing(true);
    setErrorMsg(null);
    setStep('validate');
    try {
      const summary = await validateRealImportCsv({
        category: activeCategory,
        csvText: text,
      });
      setValidation(summary);
      setStep('preview');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Validation failed.');
      setStep('upload');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCommit = async () => {
    if (!validation || !fileContent) return;
    setIsProcessing(true);
    setErrorMsg(null);
    try {
      const res = await commitRealImportCsv({
        category: activeCategory,
        csvText: fileContent,
        fileName: fileName || `${activeCategory}-import.csv`,
        provenance,
        skipInvalidRows,
      });
      setCommittedBatch(res.batch);
      setStep('complete');
      if (onImportComplete) {
        onImportComplete({
          category: (activeCategory === 'fee-structures' ? 'fees' : activeCategory) as ImportCategory,
          totalProcessed: res.batch.totalRows,
          successfullyImported: res.batch.createdCount,
          skipped: res.batch.skippedCount,
          timestamp: res.batch.importedAt,
          auditId: res.batch.id,
        });
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Commit failed. No records were imported.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRollback = async (batchId: string) => {
    setErrorMsg(null);
    try {
      await rollbackRealImportBatch(batchId);
      await loadHistory();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Rollback blocked.');
    }
  };

  const resetState = () => {
    setStep('upload');
    setFileContent('');
    setFileName('');
    setValidation(null);
    setCommittedBatch(null);
    setErrorMsg(null);
    setSkipInvalidRows(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-800 w-full max-w-5xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Real Institutional Data Importer</h2>
              <p className="text-xs text-slate-400">
                Server-authoritative CSV/TSV import • Zero fabricated defaults • Reconciliation &amp; Rollback
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('import')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                activeTab === 'import' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'text-slate-400 hover:text-white'
              }`}
            >
              Import Wizard
            </button>
            <button
              onClick={() => setActiveTab('history')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                activeTab === 'history' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'text-slate-400 hover:text-white'
              }`}
            >
              <History className="w-3.5 h-3.5" /> History &amp; Rollback
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Error Banner */}
        {errorMsg && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-red-950/40 border border-red-800/60 text-xs text-red-200 flex items-center gap-2">
            <XCircle className="w-4 h-4 shrink-0 text-red-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {activeTab === 'history' ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-white">Committed Import Batches</div>
                <button
                  onClick={loadHistory}
                  disabled={loadingHistory}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-200 hover:bg-slate-700 flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin' : ''}`} /> Refresh
                </button>
              </div>
              {batches.length === 0 ? (
                <div className="p-8 text-center rounded-xl bg-slate-950/40 border border-slate-800 text-xs text-slate-400">
                  {loadingHistory ? 'Loading import history...' : 'No institutional data import batches have been recorded for this tenant yet.'}
                </div>
              ) : (
                <div className="border border-slate-800 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="p-3">Batch / File</th>
                        <th className="p-3">Category</th>
                        <th className="p-3">Provenance</th>
                        <th className="p-3">Created / Skipped</th>
                        <th className="p-3">Status</th>
                        <th className="p-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 text-slate-200">
                      {batches.map((b) => (
                        <tr key={b.id}>
                          <td className="p-3">
                            <div className="font-mono text-[11px] text-amber-300">{b.id}</div>
                            <div className="text-[11px] text-slate-400">{b.fileName}</div>
                          </td>
                          <td className="p-3 uppercase text-[10px] font-bold">{b.category}</td>
                          <td className="p-3 text-[10px] font-mono text-slate-300">{b.provenance}</td>
                          <td className="p-3 font-mono">{b.createdCount} / {b.skippedCount}</td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                b.status === 'COMMITTED'
                                  ? 'bg-emerald-500/10 text-emerald-400'
                                  : 'bg-slate-700/40 text-slate-400'
                              }`}
                            >
                              {b.status}
                            </span>
                          </td>
                          <td className="p-3 text-right">
                            {b.status === 'COMMITTED' && (
                              <button
                                onClick={() => handleRollback(b.id)}
                                className="px-2.5 py-1 rounded-lg bg-red-950/60 hover:bg-red-900/60 border border-red-800/60 text-red-300 text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <RotateCcw className="w-3 h-3" /> Rollback
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : step === 'upload' ? (
            <div className="space-y-5">
              {/* Category Selector */}
              <div className="flex flex-wrap gap-2">
                {CATEGORY_OPTIONS.map((cat) => {
                  const Icon = cat.icon;
                  const active = activeCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      onClick={() => {
                        setActiveCategory(cat.id);
                        resetState();
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                        active
                          ? 'bg-amber-600 text-white'
                          : 'bg-slate-800/70 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {/* Provenance Classification */}
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-white uppercase tracking-wide">Data Provenance Classification</div>
                  <div className="text-[11px] text-slate-400">
                    Real institutions strictly block SYNTHETIC_DEMO_DATA and TEST_DATA imports.
                  </div>
                </div>
                <select
                  value={provenance}
                  onChange={(e) => setProvenance(e.target.value as RealDataProvenance)}
                  className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-amber-300"
                >
                  <option value="IMPORTED_INSTITUTIONAL_DATA">IMPORTED_INSTITUTIONAL_DATA</option>
                  <option value="REAL_INSTITUTIONAL_DATA">REAL_INSTITUTIONAL_DATA</option>
                  <option value="SYNTHETIC_DEMO_DATA">SYNTHETIC_DEMO_DATA</option>
                  <option value="TEST_DATA">TEST_DATA</option>
                </select>
              </div>

              {/* Template Download */}
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-white">Download official CSV template</div>
                  <div className="text-xs text-slate-400">
                    Authoritative column headers for <span className="text-amber-300 font-mono">{activeCategory}</span> (compatible with Excel export).
                  </div>
                </div>
                <button
                  onClick={handleDownloadTemplate}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold flex items-center gap-2 border border-slate-700 shrink-0"
                >
                  <Download className="w-4 h-4 text-amber-400" /> Download CSV
                </button>
              </div>

              {/* File Dropzone */}
              <label className="border-2 border-dashed border-slate-700 hover:border-amber-500/50 bg-slate-950/40 rounded-2xl p-8 flex flex-col items-center justify-center cursor-pointer transition-all">
                <input
                  type="file"
                  accept=".csv,.tsv,.txt"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <Upload className="w-8 h-8 text-amber-400 mb-3" />
                <div className="text-sm font-bold text-white mb-1">Choose CSV or TSV file</div>
                <div className="text-xs text-slate-400">Validated on server before any record is saved (max 5,000 rows).</div>
              </label>
            </div>
          ) : step === 'validate' ? (
            <div className="py-12 text-center text-slate-300 text-sm flex flex-col items-center gap-3">
              <RefreshCw className="w-6 h-6 animate-spin text-amber-400" />
              Validating rows against live institutional records...
            </div>
          ) : step === 'preview' && validation ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Total Rows</div>
                  <div className="text-xl font-bold text-white mt-1">{validation.totalRows}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-900/40">
                  <div className="text-[11px] text-emerald-400">Valid Rows</div>
                  <div className="text-xl font-bold text-emerald-400 mt-1">{validation.validRowsCount}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-900/40">
                  <div className="text-[11px] text-amber-400">Duplicates</div>
                  <div className="text-xl font-bold text-amber-400 mt-1">{validation.duplicateCount}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-red-950/20 border border-red-900/40">
                  <div className="text-[11px] text-red-400">Errors</div>
                  <div className="text-xl font-bold text-red-400 mt-1">{validation.errorRowsCount}</div>
                </div>
              </div>

              {typeof validation.reconciliationPreview.estimatedFinancialTotal === 'number' && (
                <div className="p-3 rounded-xl bg-slate-950/60 border border-amber-500/30 text-xs text-amber-200 font-mono">
                  Reconciliation Preview: {validation.reconciliationPreview.currency || 'UGX'}{' '}
                  {validation.reconciliationPreview.estimatedFinancialTotal.toLocaleString()} across {validation.validRowsCount} valid rows.
                </div>
              )}

              {validation.errorRowsCount > 0 && validation.validRowsCount > 0 && (
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={skipInvalidRows}
                    onChange={(e) => setSkipInvalidRows(e.target.checked)}
                    className="rounded border-slate-600"
                  />
                  Skip invalid rows and commit only the {validation.validRowsCount} validated row(s)
                </label>
              )}

              <div className="border border-slate-800 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 sticky top-0 border-b border-slate-800">
                    <tr>
                      <th className="p-2.5">Row</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5">Preview</th>
                      <th className="p-2.5">Validation Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-slate-300">
                    {validation.normalizedPreview.slice(0, 60).map((row) => (
                      <tr key={row.rowNumber} className={!row.valid ? 'bg-red-950/10' : ''}>
                        <td className="p-2.5 font-mono text-slate-500">#{row.rowNumber}</td>
                        <td className="p-2.5">
                          {row.valid ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400 font-bold text-[10px]">
                              <CheckCircle className="w-3 h-3" /> VALID
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-red-400 font-bold text-[10px]">
                              <AlertTriangle className="w-3 h-3" /> ERROR
                            </span>
                          )}
                        </td>
                        <td className="p-2.5 font-mono text-[11px] truncate max-w-xs">
                          {row.data.fullName || row.data.subjectName || row.data.className || row.data.name || row.data.studentAdmissionNumber || 'Record'}
                        </td>
                        <td className="p-2.5 text-slate-400">
                          {row.errors.length > 0 ? row.errors.join('; ') : 'Ready for commit'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : step === 'complete' && committedBatch ? (
            <div className="p-8 text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 mx-auto">
                <CheckCircle className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-white">Real-Data Import Committed</h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Created {committedBatch.createdCount} record(s) (skipped {committedBatch.skippedCount}) classified as{' '}
                <span className="text-amber-300 font-mono">{committedBatch.provenance}</span>.
              </p>
              <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl text-xs font-mono text-slate-300 inline-block">
                Batch ID: {committedBatch.id}
              </div>
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/50 flex items-center justify-between">
          {activeTab === 'import' && step === 'preview' ? (
            <>
              <button
                onClick={resetState}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
              >
                Upload Different File
              </button>
              <button
                onClick={handleCommit}
                disabled={isProcessing || !validation || validation.validRowsCount === 0 || (!validation.canCommit && !skipInvalidRows)}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2"
              >
                {isProcessing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                Commit {validation?.validRowsCount || 0} Valid Records
              </button>
            </>
          ) : activeTab === 'import' && step === 'complete' ? (
            <div className="flex items-center gap-2 ml-auto">
              <button
                onClick={() => setActiveTab('history')}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
              >
                View Batch History
              </button>
              <button
                onClick={onClose}
                className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold"
              >
                Done
              </button>
            </div>
          ) : (
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold ml-auto"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
