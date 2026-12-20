import React, { useState, useEffect } from 'react';
import {
  Search,
  QrCode,
  FileSpreadsheet,
  Plus,
  ChevronRight,
  GraduationCap,
  LayoutGrid,
  List,
  Download,
  ArrowRightLeft,
  CheckCircle2,
  AlertTriangle,
  Printer,
  Users,
  Phone,
  Edit2,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchAllStudents,
  createStudentPassport,
  promoteOrTransferStudents,
  fetchGuardiansDirectory,
  exportGuardiansDirectory,
  createDirectoryGuardian,
  updateDirectoryGuardian,
  deleteDirectoryGuardian,
  type GuardianDirectoryEntry,
} from '../services/studentApi';
import { getSchoolClasses } from '../services/academicsApi';
import {
  getSectorTerminology,
  getDefaultClassesForSector,
  resolveInstitutionSector,
} from '../services/sectorConfig';
import { QRScannerModal } from '../components/students/QRScannerModal';
import { BulkImportModal } from '../components/students/BulkImportModal';
import { exportRecordsToCSV, exportRecordsToExcelXls, exportTableToPrintablePDF, triggerPrint } from '../utils/exportUtils';
import type { Student, ResidenceType, SchoolClass } from '../types';

interface StudentPassportListPageProps {
  onSelectStudent: (studentId: string) => void;
}

export const StudentPassportListPage: React.FC<StudentPassportListPageProps> = ({ onSelectStudent }) => {
  const { user, schoolProfile, hasPermission } = useAuth();
  const terms = getSectorTerminology(schoolProfile);
  const { sector, subType, supportedSectors } = resolveInstitutionSector(schoolProfile);
  const defaultSectorGrades = getDefaultClassesForSector(sector, subType, supportedSectors);
  const defaultClassGrade = defaultSectorGrades[0] || (terms.isHigherEd ? 'Year 1 - Semester 1' : terms.isPrimary ? 'Primary 1' : 'Senior 1');

  const [directoryTab, setDirectoryTab] = useState<'students' | 'guardians'>('students');
  const [students, setStudents] = useState<Student[]>([]);
  const [schoolClasses, setSchoolClasses] = useState<SchoolClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');

  // Parent Contacts Directory State
  const [guardiansList, setGuardiansList] = useState<GuardianDirectoryEntry[]>([]);
  const [guardiansLoading, setGuardiansLoading] = useState(false);
  const [canExportContacts, setCanExportContacts] = useState(false);
  const [guardianSearch, setGuardianSearch] = useState('');
  const [guardianClassFilter, setGuardianClassFilter] = useState('ALL');
  const [showGuardianModal, setShowGuardianModal] = useState(false);
  const [editingGuardian, setEditingGuardian] = useState<GuardianDirectoryEntry | null>(null);
  const [confirmDeleteGuardianId, setConfirmDeleteGuardianId] = useState<string | null>(null);
  const [guardianStudentSearch, setGuardianStudentSearch] = useState('');
  const [guardianForm, setGuardianForm] = useState({
    fullName: '',
    relationship: 'Parent',
    phoneNumber: '',
    alternatePhone: '',
    email: '',
    nationalId: '',
    occupation: '',
    residentialAddress: '',
    isPrimaryContact: true,
    isEmergencyContact: true,
    studentIds: [] as string[],
  });

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('Active');
  const [residenceFilter, setResidenceFilter] = useState('All');

  // Bulk selection & Promotion/Transfer/Graduation/Withdrawal
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showPromoteModal, setShowPromoteModal] = useState(false);
  const [promoAction, setPromoAction] = useState<'PROMOTE' | 'TRANSFER' | 'GRADUATE' | 'WITHDRAW' | 'TRANSFER_OUT'>('PROMOTE');
  const [promoTargetClass, setPromoTargetClass] = useState(defaultSectorGrades[1] || defaultClassGrade);
  const [promoTargetStream, setPromoTargetStream] = useState('A');
  const [promoReason, setPromoReason] = useState('');
  const [bannerMsg, setBannerMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modals
  const [showQRModal, setShowQRModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // New Student Passport Form
  const [formData, setFormData] = useState({
    admissionNumber: '',
    firstName: '',
    middleName: '',
    lastName: '',
    gender: 'Male' as 'Male' | 'Female',
    dateOfBirth: terms.isHigherEd ? '2004-05-15' : terms.isPrimary ? '2018-05-15' : '2012-05-15',
    classGrade: defaultClassGrade,
    stream: 'A',
    residenceType: 'Day' as ResidenceType,
    guardianName: '',
    guardianPhone: '',
    guardianRelationship: terms.isHigherEd ? 'Sponsor' : 'Parent',
  });
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    loadStudents();
  }, [classFilter, statusFilter]);

  useEffect(() => {
    if (directoryTab === 'guardians') {
      loadGuardiansDirectory();
    }
  }, [directoryTab, guardianClassFilter]);

  const loadStudents = async () => {
    setLoading(true);
    try {
      const [list, clsList] = await Promise.all([
        fetchAllStudents(searchQuery, classFilter, statusFilter),
        getSchoolClasses().catch(() => [] as SchoolClass[]),
      ]);
      setStudents(list);
      setSchoolClasses(clsList);
    } catch (err) {
      console.error('Failed to fetch student list:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadGuardiansDirectory = async () => {
    setGuardiansLoading(true);
    try {
      const res = await fetchGuardiansDirectory({
        search: guardianSearch.trim() || undefined,
        classGrade: guardianClassFilter !== 'ALL' ? guardianClassFilter : undefined,
      });
      setGuardiansList(res.guardians);
      setCanExportContacts(res.canExport);
    } catch (err: any) {
      setBannerMsg({ type: 'error', text: err.message || 'Could not load parent contacts.' });
    } finally {
      setGuardiansLoading(false);
    }
  };

  const filteredStudents = students.filter((s) => {
    if (residenceFilter !== 'All' && s.residenceType !== residenceFilter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      s.fullName.toLowerCase().includes(q) ||
      s.studentId.toLowerCase().includes(q) ||
      s.admissionNumber.toLowerCase().includes(q) ||
      (s.nationalIdOrBirthCert && s.nationalIdOrBirthCert.toLowerCase().includes(q))
    );
  });

  const filteredGuardians = guardiansList.filter((g) => {
    if (!guardianSearch.trim()) return true;
    const q = guardianSearch.toLowerCase().trim();
    const childText = (g.linkedStudents || []).map((s) => `${s.fullName} ${s.admissionNumber}`).join(' ').toLowerCase();
    return (
      g.fullName.toLowerCase().includes(q) ||
      g.phoneNumber.toLowerCase().includes(q) ||
      (g.alternatePhone || '').toLowerCase().includes(q) ||
      (g.email || '').toLowerCase().includes(q) ||
      childText.includes(q)
    );
  });

  const openAddGuardianModal = () => {
    setEditingGuardian(null);
    setGuardianStudentSearch('');
    setGuardianForm({
      fullName: '',
      relationship: 'Parent',
      phoneNumber: '',
      alternatePhone: '',
      email: '',
      nationalId: '',
      occupation: '',
      residentialAddress: '',
      isPrimaryContact: true,
      isEmergencyContact: true,
      studentIds: [],
    });
    setShowGuardianModal(true);
  };

  const openEditGuardianModal = (g: GuardianDirectoryEntry) => {
    setEditingGuardian(g);
    setGuardianStudentSearch('');
    setGuardianForm({
      fullName: g.fullName || '',
      relationship: g.relationship || 'Parent',
      phoneNumber: g.phoneNumber || '',
      alternatePhone: g.alternatePhone || '',
      email: g.email || '',
      nationalId: g.nationalId || '',
      occupation: g.occupation || '',
      residentialAddress: g.residentialAddress || '',
      isPrimaryContact: Boolean(g.isPrimaryContact),
      isEmergencyContact: Boolean(g.isEmergencyContact),
      studentIds: g.linkedStudentIds?.length ? g.linkedStudentIds : g.studentId ? [g.studentId] : [],
    });
    setShowGuardianModal(true);
  };

  const handleSaveDirectoryGuardian = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guardianForm.fullName.trim() || !guardianForm.phoneNumber.trim()) {
      setBannerMsg({ type: 'error', text: 'Parent full name and phone number are required.' });
      return;
    }
    if (guardianForm.studentIds.length === 0) {
      setBannerMsg({ type: 'error', text: 'Select at least one child linked to this parent or guardian.' });
      return;
    }
    setSubmitting(true);
    setBannerMsg(null);
    try {
      if (editingGuardian) {
        await updateDirectoryGuardian(editingGuardian.id, {
          ...guardianForm,
          linkedStudentIds: guardianForm.studentIds,
        });
        setBannerMsg({ type: 'success', text: `Updated contact details for ${guardianForm.fullName}.` });
      } else {
        await createDirectoryGuardian(guardianForm);
        setBannerMsg({ type: 'success', text: `Added parent contact for ${guardianForm.fullName}.` });
      }
      setShowGuardianModal(false);
      await loadGuardiansDirectory();
    } catch (err: any) {
      setBannerMsg({ type: 'error', text: err.message || 'Could not save parent contact.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteGuardian = async (guardianId: string) => {
    setSubmitting(true);
    try {
      await deleteDirectoryGuardian(guardianId);
      setConfirmDeleteGuardianId(null);
      setBannerMsg({ type: 'success', text: 'Parent contact removed.' });
      await loadGuardiansDirectory();
    } catch (err: any) {
      setBannerMsg({ type: 'error', text: err.message || 'Failed to remove parent contact.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportGuardians = async (fmt: 'csv' | 'excel' | 'pdf') => {
    try {
      const rows = await exportGuardiansDirectory({
        search: guardianSearch.trim() || undefined,
        classGrade: guardianClassFilter !== 'ALL' ? guardianClassFilter : undefined,
      });
      const cols = [
        { key: 'fullName', label: 'Parent / Guardian' },
        { key: 'relationship', label: 'Relationship' },
        { key: 'phoneNumber', label: 'Phone Number' },
        { key: 'alternatePhone', label: 'Other Phone' },
        { key: 'email', label: 'Email' },
        { key: 'linkedStudentsLabel', label: 'Child(ren)' },
        { key: 'classesLabel', label: 'Class(es)' },
        { key: 'residentialAddress', label: 'Address' },
      ];
      const normalizedRows = rows.map((r) => ({
        ...r,
        linkedStudentsLabel: r.linkedStudentsLabel || r.studentNames || '',
        classesLabel: r.classesLabel || r.classGrades || '',
      }));
      const fname = `SchoolSoul_Parent_Contacts_${new Date().toISOString().split('T')[0]}`;
      if (fmt === 'csv') exportRecordsToCSV(fname, cols, normalizedRows);
      if (fmt === 'excel') exportRecordsToExcelXls(fname, 'Parent Contacts', cols, normalizedRows);
      if (fmt === 'pdf') {
        exportTableToPrintablePDF({
          title: 'School Parent & Guardian Contacts Directory',
          subtitle: `Filter: ${guardianClassFilter} • ${normalizedRows.length} contact(s)`,
          schoolName: schoolProfile?.schoolName || 'SchoolSoul Academy',
          columns: cols,
          rows: normalizedRows,
        });
      }
    } catch (err: any) {
      setBannerMsg({ type: 'error', text: err.message || 'You do not have permission to export parent contacts.' });
    }
  };

  const handleCreatePassportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!formData.firstName.trim() || !formData.lastName.trim() || !formData.guardianPhone.trim()) {
      setFormError('Please fill in First Name, Last Name, and Guardian Phone.');
      return;
    }

    const proposedFullName = [
      formData.firstName.trim(),
      (formData.middleName || '').trim(),
      formData.lastName.trim(),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    const isDuplicate = students.some(
      (s) =>
        (s.fullName.toLowerCase() === proposedFullName && s.dateOfBirth === formData.dateOfBirth) ||
        (formData.admissionNumber.trim() &&
          s.admissionNumber.toLowerCase() === formData.admissionNumber.trim().toLowerCase())
    );
    if (isDuplicate) {
      setFormError('Duplicate student detected: matching admission number or full name + date of birth already exists.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = { ...formData };
      if (!payload.admissionNumber.trim()) delete (payload as any).admissionNumber;
      const created = await createStudentPassport(payload, user?.id, user?.fullName);
      setShowCreateModal(false);
      setFormData({
        admissionNumber: '',
        firstName: '',
        middleName: '',
        lastName: '',
        gender: 'Male',
        dateOfBirth: terms.isHigherEd ? '2004-05-15' : terms.isPrimary ? '2018-05-15' : '2012-05-15',
        classGrade: defaultClassGrade,
        stream: 'A',
        residenceType: 'Day',
        guardianName: '',
        guardianPhone: '',
        guardianRelationship: terms.isHigherEd ? 'Sponsor' : 'Parent',
      });
      loadStudents();
      if (created?.id) onSelectStudent(created.id);
    } catch (err: any) {
      setFormError(err.message || 'Failed to register student passport.');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleSelect = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredStudents.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredStudents.map((s) => s.id));
    }
  };

  const handleBulkTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    setSubmitting(true);
    setBannerMsg(null);
    try {
      await promoteOrTransferStudents({
        studentIds: selectedIds,
        action: promoAction,
        targetClass: promoAction === 'PROMOTE' || promoAction === 'TRANSFER' ? promoTargetClass : undefined,
        targetStream: promoAction === 'PROMOTE' || promoAction === 'TRANSFER' ? promoTargetStream : undefined,
        academicYear: schoolProfile?.academicYear || '2026',
        reason: promoReason || `${promoAction} executed in bulk`,
      });
      setShowPromoteModal(false);
      setSelectedIds([]);
      setPromoReason('');
      setBannerMsg({ type: 'success', text: `Updated ${selectedIds.length} student record(s) and preserved placement history.` });
      await loadStudents();
    } catch (err: any) {
      setBannerMsg({ type: 'error', text: err.message || 'Failed to update selected students' });
    } finally {
      setSubmitting(false);
    }
  };

  const exportCols = [
    { key: 'admissionNumber', label: 'Admission No.' },
    { key: 'studentId', label: 'LIN / ID' },
    { key: 'fullName', label: 'Full Name' },
    { key: 'gender', label: 'Gender' },
    { key: 'classGrade', label: 'Class' },
    { key: 'stream', label: 'Stream' },
    { key: 'residenceType', label: 'Residence' },
    { key: 'status', label: 'Status' },
    { key: 'enrolmentDate', label: 'Enrolled' },
  ];

  const handleExport = (fmt: 'csv' | 'excel' | 'pdf') => {
    if (filteredStudents.length === 0) return;
    const filename = `SchoolSoul_Student_Directory_${new Date().toISOString().split('T')[0]}`;
    if (fmt === 'csv') exportRecordsToCSV(filename, exportCols, filteredStudents);
    if (fmt === 'excel') exportRecordsToExcelXls(filename, 'Students', exportCols, filteredStudents);
    if (fmt === 'pdf') {
      exportTableToPrintablePDF({
        title: 'Registered Student Directory',
        subtitle: `Filter: ${classFilter} • Status: ${statusFilter} • ${filteredStudents.length} learner(s)`,
        schoolName: schoolProfile?.schoolName || 'SchoolSoul Academy',
        columns: exportCols,
        rows: filteredStudents,
      });
    }
  };

  const totalCount = students.length;
  const activeCount = students.filter((s) => s.status === 'Active').length;
  const boardingCount = students.filter((s) => s.residenceType === 'Boarding').length;
  const classOptions = Array.from(
    new Set([
      ...schoolClasses.map((c) => c.className).filter(Boolean),
      ...defaultSectorGrades,
      ...students.map((s) => s.classGrade).filter(Boolean),
    ])
  );
  const allowParentContactExport =
    canExportContacts &&
    hasPermission('Student Passport', 'Export') &&
    user?.role !== 'Parent' &&
    user?.role !== 'Student';

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider mb-1">
            <GraduationCap className="w-4 h-4" /> {terms.learnerSingular} Lifecycle Engine
          </div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            {terms.learnerSingular} Passport Registry
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            360-degree {terms.learnerSingular.toLowerCase()} records, unique ADM-YYYY-XXXX numbering, bulk promotion/transfer &amp; validated imports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowQRModal(true)}
            className="px-3 py-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-xl text-xs font-bold hover:bg-slate-800 transition shadow-xs flex items-center gap-2"
          >
            <QrCode className="w-4 h-4" /> Verify QR / Scan ID
          </button>

          {hasPermission('Student Passport', 'Edit') && selectedIds.length > 0 && (
            <button
              onClick={() => setShowPromoteModal(true)}
              className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center gap-2"
            >
              <ArrowRightLeft className="w-4 h-4" /> Promote / Transition ({selectedIds.length})
            </button>
          )}

          {hasPermission('Student Passport', 'Create') && directoryTab === 'students' && (
            <>
              <button
                onClick={() => setShowImportModal(true)}
                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center gap-2"
              >
                <FileSpreadsheet className="w-4 h-4" /> Bulk Import
              </button>

              <button
                onClick={() => setShowCreateModal(true)}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-md shadow-blue-600/20 flex items-center gap-2"
              >
                <Plus className="w-4 h-4" /> New {terms.learnerSingular} Passport
              </button>
            </>
          )}

          {hasPermission('Student Passport', 'Edit') && directoryTab === 'guardians' && (
            <button
              onClick={openAddGuardianModal}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-md shadow-blue-600/20 flex items-center gap-2"
            >
              <Plus className="w-4 h-4" /> Add Parent Contact
            </button>
          )}
        </div>
      </div>

      {/* Directory Tab Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          onClick={() => setDirectoryTab('students')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
            directoryTab === 'students'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          <span>{terms.learnerPlural} ({students.length})</span>
        </button>
        <button
          onClick={() => setDirectoryTab('guardians')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
            directoryTab === 'guardians'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>{terms.isHigherEd ? 'Sponsors & Next of Kin' : 'Parent Contacts'}</span>
        </button>
      </div>

      {bannerMsg && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            bannerMsg.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
          }`}
        >
          {bannerMsg.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{bannerMsg.text}</span>
        </div>
      )}

      {directoryTab === 'guardians' ? (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search parent name, phone, email, or child..."
                  value={guardianSearch}
                  onChange={(e) => setGuardianSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs"
                />
              </div>
              <select
                value={guardianClassFilter}
                onChange={(e) => setGuardianClassFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs"
              >
                <option value="ALL">All Classes</option>
                {classOptions.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {allowParentContactExport && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => handleExportGuardians('pdf')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" /> PDF
                </button>
                <button
                  onClick={() => handleExportGuardians('excel')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
                </button>
                <button
                  onClick={() => handleExportGuardians('csv')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
                <button
                  onClick={triggerPrint}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
            {guardiansLoading ? (
              <div className="p-10 text-center text-xs text-slate-400">Loading parent and guardian contacts...</div>
            ) : filteredGuardians.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">No parent or guardian contacts match your search.</div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredGuardians.map((g) => (
                    <div key={g.id} className="p-4 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 dark:text-white text-sm truncate">{g.fullName}</div>
                          <div className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 mt-0.5">
                            {g.relationship}
                            {g.isPrimaryContact ? ' · Primary' : ''}
                            {g.isEmergencyContact ? ' · Emergency' : ''}
                          </div>
                        </div>
                        {hasPermission('Student Passport', 'Edit') && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditGuardianModal(g)}
                              className="p-2 min-h-[40px] min-w-[40px] rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 flex items-center justify-center"
                              aria-label={`Edit ${g.fullName}`}
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteGuardianId(g.id)}
                              className="p-2 min-h-[40px] min-w-[40px] rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center justify-center"
                              aria-label={`Delete ${g.fullName}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="font-mono font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{g.phoneNumber}</span>
                        {g.alternatePhone && <span className="text-slate-400">· {g.alternatePhone}</span>}
                      </div>
                      {(g.email || g.residentialAddress) && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {[g.email, g.residentialAddress].filter(Boolean).join(' · ')}
                        </div>
                      )}
                      {confirmDeleteGuardianId === g.id && (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteGuardian(g.id)}
                            className="px-3 py-2 min-h-[40px] bg-rose-600 text-white rounded-lg text-xs font-bold"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteGuardianId(null)}
                            className="px-3 py-2 min-h-[40px] bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(g.linkedStudents || []).map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => onSelectStudent(st.id)}
                            className="px-2.5 py-1.5 min-h-[36px] rounded-lg bg-slate-100 hover:bg-blue-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold"
                          >
                            {st.fullName} ({st.classGrade})
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100/70 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="p-3.5 pl-4">Parent / Guardian</th>
                        <th className="p-3.5">Phone Numbers</th>
                        <th className="p-3.5">Email &amp; Address</th>
                        <th className="p-3.5">Linked {terms.learnerSingular}(ren)</th>
                        {hasPermission('Student Passport', 'Edit') && <th className="p-3.5 text-right pr-4">Actions</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredGuardians.map((g) => (
                        <tr key={g.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="p-3.5 pl-4">
                            <div className="font-bold text-slate-900 dark:text-white">{g.fullName}</div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] font-semibold text-slate-500">
                              <span className="text-blue-600 dark:text-blue-400">{g.relationship}</span>
                              {g.isPrimaryContact && <span className="text-emerald-600 dark:text-emerald-400">· Primary</span>}
                              {g.isEmergencyContact && <span className="text-amber-600 dark:text-amber-400">· Emergency</span>}
                            </div>
                          </td>
                          <td className="p-3.5 font-mono">
                            <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1">
                              <Phone className="w-3 h-3 text-slate-400" /> {g.phoneNumber}
                            </div>
                            {g.alternatePhone && (
                              <div className="text-[11px] text-slate-400 mt-0.5">{g.alternatePhone}</div>
                            )}
                          </td>
                          <td className="p-3.5 text-slate-600 dark:text-slate-300">
                            <div>{g.email || '—'}</div>
                            <div className="text-[11px] text-slate-400">{g.residentialAddress || '—'}</div>
                          </td>
                          <td className="p-3.5">
                            <div className="flex flex-wrap gap-1">
                              {(g.linkedStudents || []).length === 0 ? (
                                <span className="text-slate-400">No linked record</span>
                              ) : (
                                (g.linkedStudents || []).map((st) => (
                                  <button
                                    key={st.id}
                                    type="button"
                                    onClick={() => onSelectStudent(st.id)}
                                    className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-blue-950/40 text-slate-700 dark:text-slate-200 text-[11px] font-semibold"
                                  >
                                    {st.fullName} ({st.classGrade})
                                  </button>
                                ))
                              )}
                            </div>
                          </td>
                          {hasPermission('Student Passport', 'Edit') && (
                            <td className="p-3.5 pr-4 text-right">
                              {confirmDeleteGuardianId === g.id ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    onClick={() => handleDeleteGuardian(g.id)}
                                    className="px-2 py-1 bg-rose-600 text-white rounded-lg text-[11px] font-bold"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    onClick={() => setConfirmDeleteGuardianId(null)}
                                    className="px-2 py-1 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-[11px] font-semibold"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    onClick={() => openEditGuardianModal(g)}
                                    className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                                    title="Edit Parent Contact"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => setConfirmDeleteGuardianId(g.id)}
                                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                                    title="Delete Parent Contact"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
      <>
      {/* Metrics Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
            Total Passports
          </span>
          <div className="text-2xl font-black text-slate-900 dark:text-white font-mono tabular-nums">{totalCount}</div>
          <span className="text-[11px] text-slate-400">Registered in School DB</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
            Active {terms.learnerPlural}
          </span>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">{activeCount}</div>
          <span className="text-[11px] text-emerald-500/80">Currently Enrolled</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
            Boarders Ratio
          </span>
          <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 font-mono tabular-nums">{boardingCount}</div>
          <span className="text-[11px] text-indigo-500/80">Boarding Section</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1.5">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Export Directory
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => handleExport('pdf')}
              className="flex-1 min-w-[54px] px-2 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1"
            >
              <Printer className="w-3 h-3" /> PDF
            </button>
            <button
              onClick={() => handleExport('excel')}
              className="flex-1 min-w-[54px] px-2 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1"
            >
              <FileSpreadsheet className="w-3 h-3" /> Excel
            </button>
            <button
              onClick={() => handleExport('csv')}
              className="flex-1 min-w-[54px] px-2 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1"
            >
              <Download className="w-3 h-3" /> CSV
            </button>
          </div>
        </div>
      </div>

      {/* Main Table Container */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50/50 dark:bg-slate-900/50">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <input
                type="text"
                placeholder={`Search ${terms.learnerSingular} Name, LIN, ${terms.isHigherEd ? 'Reg' : 'Admission'} No...`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            </div>

            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              <option value="All">All {terms.cohortSingular} Levels</option>
              {classOptions.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              <option value="All">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Suspended">Suspended</option>
              <option value="Transferred">Transferred</option>
              <option value="Graduated">Graduated</option>
              <option value="Withdrawn">Withdrawn</option>
            </select>

            <select
              value={residenceFilter}
              onChange={(e) => setResidenceFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              <option value="All">All Residence</option>
              <option value="Day">Day</option>
              <option value="Boarding">Boarding</option>
            </select>
          </div>

          <div className="flex items-center gap-1 border border-slate-200 dark:border-slate-800 rounded-xl p-1 bg-white dark:bg-slate-950">
            <button
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-lg text-xs transition ${
                viewMode === 'table' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-lg text-xs transition ${
                viewMode === 'grid' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center text-slate-400 text-xs">Loading {terms.learnerSingular.toLowerCase()} passports...</div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-12 text-center text-slate-400 text-xs">
            No {terms.learnerSingular.toLowerCase()} passport records found matching search filters.
          </div>
        ) : viewMode === 'table' ? (
          <>
            {/* Mobile Card List (Phones) */}
            <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
              {filteredStudents.map((s) => (
                <div
                  key={s.id}
                  onClick={() => onSelectStudent(s.id)}
                  className="p-4 space-y-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div onClick={(e) => toggleSelect(s.id, e)} className="pt-1">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(s.id)}
                          onChange={() => {}}
                          aria-label={`Select ${s.fullName}`}
                          className="w-4 h-4 rounded border-slate-300"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white text-sm truncate">{s.fullName}</div>
                        <div className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
                          {s.admissionNumber} · LIN {s.studentId}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-bold shrink-0 ${
                        s.status === 'Active' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {s.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pl-6 text-xs text-slate-600 dark:text-slate-300">
                    <div className="truncate">
                      {s.classGrade} ({s.stream || 'A'}) · {s.residenceType}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectStudent(s.id);
                      }}
                      className="px-3 py-2 min-h-[40px] bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl text-xs font-bold inline-flex items-center gap-1 shrink-0"
                    >
                      360° Passport <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Data Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100/70 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3.5 pl-4 w-8">
                      <input
                        type="checkbox"
                        checked={filteredStudents.length > 0 && selectedIds.length === filteredStudents.length}
                        onChange={toggleSelectAll}
                        className="rounded border-slate-300"
                      />
                    </th>
                    <th className="p-3.5">{terms.isHigherEd ? 'Reg No. / ID' : 'Admission / LIN'}</th>
                    <th className="p-3.5">Full Name</th>
                    <th className="p-3.5">{terms.cohortSingular} &amp; Stream</th>
                    <th className="p-3.5">Residence</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5 text-right pr-4">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredStudents.map((s) => (
                    <tr
                      key={s.id}
                      onClick={() => onSelectStudent(s.id)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition cursor-pointer"
                    >
                      <td className="p-3.5 pl-4" onClick={(e) => toggleSelect(s.id, e)}>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(s.id)}
                          onChange={() => {}}
                          className="rounded border-slate-300"
                        />
                      </td>
                      <td className="p-3.5 font-mono font-bold text-blue-600 dark:text-blue-400">
                        {s.admissionNumber}
                        <span className="block text-[10px] text-slate-400 font-normal">
                          LIN: {s.studentId}
                        </span>
                      </td>
                      <td className="p-3.5 font-semibold text-slate-900 dark:text-white">
                        {s.fullName}
                        <span className="block text-[10px] text-slate-400 font-normal">
                          {s.gender} • DOB: {s.dateOfBirth}
                        </span>
                      </td>
                      <td className="p-3.5 font-medium text-slate-700 dark:text-slate-300">
                        {s.classGrade} ({s.stream || 'A'})
                        {terms.isHigherEd && (s as any).programmeName && (
                          <span className="block text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold">
                            {(s as any).programmeName}
                          </span>
                        )}
                      </td>
                      <td className="p-3.5">
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                          {s.residenceType}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`text-xs font-bold ${
                            s.status === 'Active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="p-3.5 pr-4 text-right">
                        <button className="px-3 py-1.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-xl text-xs font-bold transition inline-flex items-center gap-1">
                          Open 360° Passport <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredStudents.map((s) => (
              <div
                key={s.id}
                onClick={() => onSelectStudent(s.id)}
                className="p-4 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 transition cursor-pointer shadow-xs space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                    {s.admissionNumber}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      s.status === 'Active'
                        ? 'bg-emerald-500/10 text-emerald-600'
                        : 'bg-amber-500/10 text-amber-600'
                    }`}
                  >
                    {s.status}
                  </span>
                </div>

                <div>
                  <h3 className="font-black text-slate-900 dark:text-white text-sm">{s.fullName}</h3>
                  <p className="text-xs text-slate-500">
                    {s.classGrade} ({s.stream || 'A'}) • {s.residenceType}
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500">
                  <span>Enrolled: {s.enrolmentDate}</span>
                  <span className="text-blue-600 dark:text-blue-400 font-bold flex items-center gap-1">
                    View 360° Passport <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      </>
      )}

      {/* Add / Edit Parent Contact Modal */}
      {showGuardianModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-xl w-full shadow-2xl p-6 space-y-4 my-8">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingGuardian ? 'Edit Parent / Guardian Contact' : 'Add Parent / Guardian Contact'}
              </h3>
              <button onClick={() => setShowGuardianModal(false)} className="text-slate-400 hover:text-slate-700">
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDirectoryGuardian} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={guardianForm.fullName}
                    onChange={(e) => setGuardianForm({ ...guardianForm, fullName: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Relationship</label>
                  <select
                    value={guardianForm.relationship}
                    onChange={(e) => setGuardianForm({ ...guardianForm, relationship: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="Parent">Parent</option>
                    <option value="Mother">Mother</option>
                    <option value="Father">Father</option>
                    <option value="Guardian">Guardian</option>
                    <option value="Sponsor">Sponsor</option>
                    <option value="Relative">Relative</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Phone Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="+256 772 000 000"
                    value={guardianForm.phoneNumber}
                    onChange={(e) => setGuardianForm({ ...guardianForm, phoneNumber: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Alternate Phone</label>
                  <input
                    type="text"
                    placeholder="+256 700 000 000"
                    value={guardianForm.alternatePhone}
                    onChange={(e) => setGuardianForm({ ...guardianForm, alternatePhone: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Email</label>
                  <input
                    type="email"
                    value={guardianForm.email}
                    onChange={(e) => setGuardianForm({ ...guardianForm, email: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Residential Address</label>
                  <input
                    type="text"
                    value={guardianForm.residentialAddress}
                    onChange={(e) => setGuardianForm({ ...guardianForm, residentialAddress: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex items-center gap-4 pt-1">
                <label className="flex items-center gap-1.5 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={guardianForm.isPrimaryContact}
                    onChange={(e) => setGuardianForm({ ...guardianForm, isPrimaryContact: e.target.checked })}
                  />
                  Primary Contact
                </label>
                <label className="flex items-center gap-1.5 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={guardianForm.isEmergencyContact}
                    onChange={(e) => setGuardianForm({ ...guardianForm, isEmergencyContact: e.target.checked })}
                  />
                  Emergency Contact
                </label>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-bold text-slate-800 dark:text-slate-200">
                    Link Child / Siblings ({guardianForm.studentIds.length} selected) *
                  </label>
                  <input
                    type="text"
                    placeholder="Filter learners..."
                    value={guardianStudentSearch}
                    onChange={(e) => setGuardianStudentSearch(e.target.value)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div className="max-h-40 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {students
                    .filter((st) => {
                      const q = guardianStudentSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        st.fullName.toLowerCase().includes(q) ||
                        st.admissionNumber.toLowerCase().includes(q) ||
                        st.classGrade.toLowerCase().includes(q)
                      );
                    })
                    .slice(0, 80)
                    .map((st) => {
                      const checked = guardianForm.studentIds.includes(st.id);
                      return (
                        <label key={st.id} className="flex items-center gap-2 p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setGuardianForm((prev) => ({
                                ...prev,
                                studentIds: e.target.checked
                                  ? [...prev.studentIds, st.id]
                                  : prev.studentIds.filter((id) => id !== st.id),
                              }));
                            }}
                          />
                          <span className="truncate font-medium">{st.fullName}</span>
                          <span className="ml-auto font-mono text-[10px] text-slate-400">{st.classGrade}</span>
                        </label>
                      );
                    })}
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowGuardianModal(false)}
                  className="px-4 py-2 text-slate-600 dark:text-slate-300 rounded-xl font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold"
                >
                  {submitting ? 'Saving...' : editingGuardian ? 'Save Changes' : 'Save Parent Contact'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <QRScannerModal
        isOpen={showQRModal}
        onClose={() => setShowQRModal(false)}
        onSelectStudent={onSelectStudent}
      />

      <BulkImportModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onImportComplete={loadStudents}
      />

      {/* Bulk Promotion / Transfer / Graduation / Withdrawal Modal */}
      {showPromoteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Student Lifecycle Transition ({selectedIds.length} selected)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Historical academic, fee, and attendance records remain intact and archived after any transition.
            </p>
            <form onSubmit={handleBulkTransition} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Action</label>
                <select
                  value={promoAction}
                  onChange={(e) => setPromoAction(e.target.value as any)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="PROMOTE">Promote to Next Class</option>
                  <option value="TRANSFER">Transfer Class / Stream</option>
                  <option value="GRADUATE">Mark as Graduated</option>
                  <option value="TRANSFER_OUT">Transfer Out to Another School</option>
                  <option value="WITHDRAW">Withdraw Student</option>
                </select>
              </div>

              {(promoAction === 'PROMOTE' || promoAction === 'TRANSFER') && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold mb-1">Target Class</label>
                    <select
                      value={promoTargetClass}
                      onChange={(e) => setPromoTargetClass(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                    >
                      {classOptions.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Target Stream</label>
                    <input
                      type="text"
                      value={promoTargetStream}
                      onChange={(e) => setPromoTargetStream(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block font-semibold mb-1">Reason / Academic Resolution</label>
                <input
                  type="text"
                  placeholder="e.g. End of Year 2026 Class Promotion"
                  value={promoReason}
                  onChange={(e) => setPromoReason(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPromoteModal(false)}
                  className="px-4 py-2 text-slate-600 dark:text-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold"
                >
                  {submitting ? 'Applying...' : 'Confirm Transition'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Direct Student Passport Creation Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-xl w-full shadow-2xl p-6 space-y-4 my-8">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Direct {terms.learnerSingular} Passport Registration
            </h3>

            <form onSubmit={handleCreatePassportSubmit} className="space-y-3 text-xs">
              {formError && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-600 dark:text-rose-400 font-medium">
                  {formError}
                </div>
              )}

              <div>
                <label className="block font-semibold mb-1">
                  {terms.isHigherEd ? 'Registration Number' : 'Admission Number'} <span className="text-[10px] text-slate-400 font-normal">(Leave blank for auto ADM-YYYY-XXXX)</span>
                </label>
                <input
                  type="text"
                  placeholder="Auto-generated if left blank"
                  value={formData.admissionNumber}
                  onChange={(e) => setFormData({ ...formData, admissionNumber: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold mb-1">First Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.firstName}
                    onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Middle Name</label>
                  <input
                    type="text"
                    value={formData.middleName}
                    onChange={(e) => setFormData({ ...formData, middleName: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Last Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.lastName}
                    onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Gender</label>
                  <select
                    value={formData.gender}
                    onChange={(e) => setFormData({ ...formData, gender: e.target.value as 'Male' | 'Female' })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={formData.dateOfBirth}
                    onChange={(e) => setFormData({ ...formData, dateOfBirth: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">{terms.cohortSingular}</label>
                  <select
                    value={formData.classGrade}
                    onChange={(e) => setFormData({ ...formData, classGrade: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {classOptions.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Stream / Residence</label>
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={formData.stream}
                      onChange={(e) => setFormData({ ...formData, stream: e.target.value })}
                      className="w-1/2 p-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                    />
                    <select
                      value={formData.residenceType}
                      onChange={(e) => setFormData({ ...formData, residenceType: e.target.value as ResidenceType })}
                      className="w-1/2 p-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                    >
                      <option value="Day">Day</option>
                      <option value="Boarding">Board</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <h4 className="font-bold text-slate-800 dark:text-slate-200 mb-2">Primary {terms.guardianLabel} Contact</h4>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold mb-1">{terms.guardianLabel} Name *</label>
                    <input
                      type="text"
                      required
                      value={formData.guardianName}
                      onChange={(e) => setFormData({ ...formData, guardianName: e.target.value })}
                      className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">{terms.guardianLabel} Phone *</label>
                    <input
                      type="text"
                      required
                      placeholder="+256 700 000 000"
                      value={formData.guardianPhone}
                      onChange={(e) => setFormData({ ...formData, guardianPhone: e.target.value })}
                      className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-slate-600 rounded-xl font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold"
                >
                  {submitting ? 'Registering...' : 'Create Passport'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
