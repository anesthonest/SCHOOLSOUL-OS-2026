import React, { useState, useEffect } from 'react';
import {
  FileText,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  Clock,
  UserCheck,
  Building2,
  Phone,
  ChevronRight,
  Eye,
  GraduationCap,
  Sparkles,
  RefreshCw,
  AlertCircle,
  FileUp,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchAllAdmissions,
  createAdmissionApplication,
  updateAdmissionStatus,
  enrollAdmissionApplicant,
} from '../services/studentApi';
import { getSchoolClasses } from '../services/academicsApi';
import { fetchProgrammes, fetchCampuses, fetchFaculties } from '../services/higherEdApi';
import {
  getSectorTerminology,
  getDefaultClassesForSector,
  resolveInstitutionSector,
} from '../services/sectorConfig';
import type {
  AdmissionApplication,
  AdmissionStatus,
  ResidenceType,
  SchoolClass,
  AcademicProgramme,
  Campus,
  Faculty,
} from '../types';

interface AdmissionsPageProps {
  onNavigateToStudent?: (studentId: string) => void;
}

export const AdmissionsPage: React.FC<AdmissionsPageProps> = ({ onNavigateToStudent }) => {
  const { user, schoolProfile, hasPermission } = useAuth();
  const terms = getSectorTerminology(schoolProfile);
  const { sector, subType, supportedSectors } = resolveInstitutionSector(schoolProfile);
  const defaultSectorGrades = getDefaultClassesForSector(sector, subType, supportedSectors);
  const defaultAppliedGrade = defaultSectorGrades[0] || (terms.isHigherEd ? 'Year 1 - Semester 1' : terms.isPrimary ? 'Primary 1' : 'Senior 1');

  const [admissions, setAdmissions] = useState<AdmissionApplication[]>([]);
  const [schoolClasses, setSchoolClasses] = useState<SchoolClass[]>([]);
  const [programmes, setProgrammes] = useState<AcademicProgramme[]>([]);
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState('All');
  const [intakeFilter, setIntakeFilter] = useState('All');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modal States
  const [showNewAppModal, setShowNewAppModal] = useState(false);
  const [selectedApp, setSelectedApp] = useState<AdmissionApplication | null>(null);
  const [showEnrollModal, setShowEnrollModal] = useState(false);

  // New Application Form State
  const [formData, setFormData] = useState({
    applicantFirstName: '',
    applicantMiddleName: '',
    applicantLastName: '',
    dateOfBirth: terms.isHigherEd ? '2004-01-01' : terms.isPrimary ? '2018-01-01' : '2012-01-01',
    gender: 'Male' as 'Male' | 'Female' | 'Other',
    appliedGrade: defaultAppliedGrade,
    residenceType: 'Day' as ResidenceType,
    previousSchoolName: '',
    previousGrade: '',
    previousAggregate: '',
    guardianName: '',
    guardianPhone: '',
    guardianRelationship: terms.isHigherEd ? 'Sponsor' : 'Parent',
    guardianEmail: '',
    guardianAddress: '',
    medicalNotes: '',
    specialNeeds: '',
    programmeId: '',
    programmeName: '',
    facultyName: '',
    campusName: '',
    studyMode: 'Full-Time' as 'Full-Time' | 'Part-Time' | 'Weekend' | 'Distance / Online',
    academicIntake: terms.isHigherEd ? 'September' : '',
    entryQualification: '',
    status: 'Submitted' as AdmissionStatus,
  });

  // Enroll Form State
  const [enrollGrade, setEnrollGrade] = useState('');
  const [enrollStream, setEnrollStream] = useState('A');
  const [enrollHouse, setEnrollHouse] = useState('Main Hall');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const showBanner = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4500);
  };

  useEffect(() => {
    loadAdmissions();
  }, [activeTab, gradeFilter, intakeFilter, sector]);

  const loadAdmissions = async () => {
    setLoading(true);
    try {
      const [data, clsList, progList, campList, facList] = await Promise.all([
        fetchAllAdmissions(activeTab, gradeFilter, intakeFilter),
        getSchoolClasses().catch(() => [] as SchoolClass[]),
        terms.isHigherEd ? fetchProgrammes().catch(() => [] as AcademicProgramme[]) : Promise.resolve([] as AcademicProgramme[]),
        terms.isHigherEd ? fetchCampuses().catch(() => [] as Campus[]) : Promise.resolve([] as Campus[]),
        terms.isHigherEd ? fetchFaculties().catch(() => [] as Faculty[]) : Promise.resolve([] as Faculty[]),
      ]);
      setAdmissions(data);
      setSchoolClasses(clsList);
      setProgrammes(progList);
      setCampuses(campList);
      setFaculties(facList);
    } catch (err) {
      console.error('Failed to load admissions:', err);
    } finally {
      setLoading(false);
    }
  };

  const gradeOptions = Array.from(
    new Set([
      ...schoolClasses.map((c) => c.className).filter(Boolean),
      ...defaultSectorGrades,
      ...admissions.map((a) => a.appliedGrade).filter(Boolean),
    ])
  );

  const filteredAdmissions = admissions.filter((a) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      a.applicationNumber.toLowerCase().includes(q) ||
      a.applicantFullName.toLowerCase().includes(q) ||
      a.guardianName.toLowerCase().includes(q) ||
      a.guardianPhone.includes(q)
    );
  });

  const handleCreateApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!formData.applicantFirstName.trim() || !formData.applicantLastName.trim() || !formData.guardianPhone.trim()) {
      setFormError('Please fill in all required fields (First Name, Last Name, Guardian Phone).');
      return;
    }

    const proposedFullName = [
      formData.applicantFirstName.trim(),
      (formData.applicantMiddleName || '').trim(),
      formData.applicantLastName.trim(),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    // Check duplicate admission application
    const isDuplicate = admissions.some(
      (a) =>
        a.applicantFullName.toLowerCase() === proposedFullName &&
        a.dateOfBirth === formData.dateOfBirth
    );
    if (isDuplicate) {
      setFormError(`An admission application for "${formData.applicantFirstName} ${formData.applicantLastName}" with DOB (${formData.dateOfBirth}) already exists.`);
      return;
    }

    setSubmitting(true);
    try {
      await createAdmissionApplication(
        {
          ...formData,
          educationSector: sector,
          stage: formData.status === 'Enquiry' ? 'Enquiry' : 'Application',
        },
        user?.id,
        user?.fullName
      );
      setShowNewAppModal(false);
      setFormData({
        applicantFirstName: '',
        applicantMiddleName: '',
        applicantLastName: '',
        dateOfBirth: terms.isHigherEd ? '2004-01-01' : terms.isPrimary ? '2018-01-01' : '2012-01-01',
        gender: 'Male',
        appliedGrade: defaultAppliedGrade,
        residenceType: 'Day',
        previousSchoolName: '',
        previousGrade: '',
        previousAggregate: '',
        guardianName: '',
        guardianPhone: '',
        guardianRelationship: terms.isHigherEd ? 'Sponsor' : 'Parent',
        guardianEmail: '',
        guardianAddress: '',
        medicalNotes: '',
        specialNeeds: '',
        programmeId: '',
        programmeName: '',
        facultyName: '',
        campusName: '',
        studyMode: 'Full-Time',
        academicIntake: terms.isHigherEd ? 'September' : '',
        entryQualification: '',
        status: 'Submitted',
      });
      loadAdmissions();
    } catch (err: any) {
      setFormError(err.message || 'Failed to submit application.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (id: string, newStatus: AdmissionStatus) => {
    try {
      await updateAdmissionStatus(id, newStatus, 'Status updated in admissions dashboard', user?.id, user?.fullName);
      if (selectedApp?.id === id) {
        setSelectedApp({ ...selectedApp, status: newStatus });
      }
      showBanner('success', `Application status updated to ${newStatus}.`);
      loadAdmissions();
    } catch (err: any) {
      showBanner('error', err?.message || 'Failed to update application status.');
    }
  };

  const handleEnrollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApp) return;

    setSubmitting(true);
    try {
      const result = await enrollAdmissionApplicant(
        selectedApp.id,
        enrollGrade || selectedApp.appliedGrade,
        enrollStream,
        enrollHouse,
        user?.id,
        user?.fullName,
        terms.isHigherEd
          ? {
              programmeId: selectedApp.programmeId,
              programmeName: selectedApp.programmeName,
              facultyName: selectedApp.facultyName,
              campusName: selectedApp.campusName,
              studyMode: selectedApp.studyMode,
            }
          : undefined
      );
      setShowEnrollModal(false);
      setSelectedApp(null);
      showBanner('success', `${terms.learnerSingular} ${terms.isHigherEd ? 'matriculated' : 'enrolled'} with number ${result.student?.admissionNumber || ''}.`);
      loadAdmissions();
      if (onNavigateToStudent && result.student?.id) {
        onNavigateToStudent(result.student.id);
      }
    } catch (err: any) {
      showBanner('error', err?.message || 'Failed to enroll applicant.');
    } finally {
      setSubmitting(false);
    }
  };

  // Metrics
  const totalApps = admissions.length;
  const pendingCount = admissions.filter((a) => ['Enquiry', 'Submitted', 'Under Review', 'Offer Issued', 'Accepted'].includes(a.status)).length;
  const approvedCount = admissions.filter((a) => ['Approved', 'Offer Issued', 'Accepted'].includes(a.status)).length;
  const enrolledCount = admissions.filter((a) => a.status === 'Enrolled' || a.status === 'Matriculated').length;

  const statusTabs = terms.isHigherEd
    ? ['All', 'Enquiry', 'Submitted', 'Under Review', 'Offer Issued', 'Accepted', 'Matriculated', 'Waitlisted', 'Rejected']
    : ['All', 'Submitted', 'Under Review', 'Approved', 'Enrolled', 'Waitlisted', 'Rejected'];

  return (
    <div className="space-y-6">
      {/* Page Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider mb-1">
            <Sparkles className="w-4 h-4" /> {terms.admissionsTitle}
          </div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            {terms.admissionsTitle}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {terms.isHigherEd
              ? 'Manage prospect enquiries, programme applications, conditional/unconditional offers, acceptance, and student matriculation.'
              : terms.isPrimary
              ? 'Review nursery and primary pupil intake applications and complete enrolment.'
              : 'Review new student applications, verify details, and enroll admitted learners.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadAdmissions}
            className="p-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl hover:bg-slate-50 transition"
            title="Refresh Data"
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          {hasPermission('Admissions Engine', 'Create') && (
            <button
              onClick={() => setShowNewAppModal(true)}
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs transition shadow-md shadow-blue-600/20 flex items-center gap-2"
            >
              <Plus className="w-4 h-4" /> {terms.isHigherEd ? 'New Enquiry / Application' : 'New Admission Application'}
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
          }`}
        >
          {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Metrics Banner */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
            <span className="text-xs font-bold uppercase tracking-wider">Total Applications</span>
            <FileText className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white">{totalApps}</div>
          <span className="text-[11px] text-slate-400">Academic Year 2026</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
            <span className="text-xs font-bold uppercase tracking-wider">Pending Review</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400">{pendingCount}</div>
          <span className="text-[11px] text-amber-500/80">Requires Registrar Action</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
            <span className="text-xs font-bold uppercase tracking-wider">Approved</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">{approvedCount}</div>
          <span className="text-[11px] text-emerald-500/80">Ready for Enrolment</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
            <span className="text-xs font-bold uppercase tracking-wider">Enrolled Passports</span>
            <UserCheck className="w-4 h-4 text-purple-500" />
          </div>
          <div className="text-2xl font-black text-purple-600 dark:text-purple-400">{enrolledCount}</div>
          <span className="text-[11px] text-purple-500/80">Active Student Passports</span>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
        {/* Filter Bar */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50/50 dark:bg-slate-900/50">
          {/* Status Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0">
            {statusTabs.map((status) => (
              <button
                key={status}
                onClick={() => setActiveTab(status)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                  activeTab === status
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                {status}
              </button>
            ))}
          </div>

          {/* Search & Grade Filter */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 md:w-64">
              <input
                type="text"
                placeholder={`Search applicant or ${terms.guardianLabel.toLowerCase()}...`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            </div>

            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              <option value="All">All {terms.cohortPlural}</option>
              {gradeOptions.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>

            {terms.isHigherEd && (
              <select
                aria-label="Academic Intake Filter"
                value={intakeFilter}
                onChange={(e) => setIntakeFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="All">All Intakes</option>
                <option value="January">January Intake</option>
                <option value="May">May Intake</option>
                <option value="September">September Intake</option>
                <option value="Custom">Modular / Custom Intake</option>
              </select>
            )}
          </div>
        </div>

        {/* Applications List */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100/70 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="p-3.5 pl-4">Application No</th>
                <th className="p-3.5">Applicant Name</th>
                <th className="p-3.5">{terms.isHigherEd ? 'Programme / Level' : `Applied ${terms.cohortSingular}`}</th>
                <th className="p-3.5">{terms.isHigherEd ? 'Study Mode' : 'Residence'}</th>
                <th className="p-3.5">{terms.guardianLabel}</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right pr-4">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    Loading admissions applications...
                  </td>
                </tr>
              ) : filteredAdmissions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    No admission records match your filters.
                  </td>
                </tr>
              ) : (
                filteredAdmissions.map((app) => {
                  let statusBadge = (
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {app.status}
                    </span>
                  );
                  if (app.status === 'Approved') {
                    statusBadge = (
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                        Approved
                      </span>
                    );
                  } else if (app.status === 'Under Review' || app.status === 'Submitted') {
                    statusBadge = (
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-600 border border-amber-500/20">
                        {app.status}
                      </span>
                    );
                  } else if (app.status === 'Enrolled') {
                    statusBadge = (
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-purple-500/10 text-purple-600 border border-purple-500/20">
                        Enrolled
                      </span>
                    );
                  } else if (app.status === 'Rejected') {
                    statusBadge = (
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-600 border border-rose-500/20">
                        Rejected
                      </span>
                    );
                  }

                  return (
                    <tr
                      key={app.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition cursor-pointer"
                      onClick={() => setSelectedApp(app)}
                    >
                      <td className="p-3.5 pl-4 font-mono font-bold text-blue-600 dark:text-blue-400">
                        {app.applicationNumber}
                      </td>
                      <td className="p-3.5 font-semibold text-slate-900 dark:text-white">
                        {app.applicantFullName}
                        <span className="block text-[10px] text-slate-400 font-normal">
                          DOB: {app.dateOfBirth} ({app.gender})
                        </span>
                      </td>
                      <td className="p-3.5 font-medium text-slate-700 dark:text-slate-300">
                        {terms.isHigherEd && app.programmeName ? (
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">{app.programmeName}</div>
                            <div className="text-[10px] text-slate-400">
                              {app.appliedGrade}{app.academicIntake ? ` • ${app.academicIntake} Intake` : ''}{app.campusName ? ` • ${app.campusName}` : ''}
                            </div>
                          </div>
                        ) : (
                          app.appliedGrade
                        )}
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                            app.residenceType === 'Boarding'
                              ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {terms.isHigherEd ? (app.studyMode || app.residenceType) : app.residenceType}
                        </span>
                      </td>
                      <td className="p-3.5 text-slate-600 dark:text-slate-300">
                        <div className="font-medium">{app.guardianName}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{app.guardianPhone}</div>
                      </td>
                      <td className="p-3.5">{statusBadge}</td>
                      <td className="p-3.5 pr-4 text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedApp(app);
                          }}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" /> View Application
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Application Detail & Review Drawer / Modal */}
      {selectedApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900/50">
              <div>
                <span className="text-xs font-mono font-bold text-blue-600 dark:text-blue-400">
                  {selectedApp.applicationNumber}
                </span>
                <h3 className="text-lg font-black text-slate-900 dark:text-white">
                  {selectedApp.applicantFullName}
                </h3>
              </div>
              <button
                onClick={() => setSelectedApp(null)}
                className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6 overflow-y-auto">
              {/* Status Banner */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
                <div className="text-xs">
                  <span className="text-slate-400 block uppercase font-bold text-[10px]">Current Workflow Status</span>
                  <span className="font-bold text-slate-900 dark:text-white text-sm">{selectedApp.status}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {terms.isHigherEd && ['Enquiry', 'Submitted', 'Under Review'].includes(selectedApp.status) && (
                    <button
                      onClick={() => handleStatusChange(selectedApp.id, 'Offer Issued')}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-xs transition"
                    >
                      Issue Admission Offer
                    </button>
                  )}
                  {terms.isHigherEd && selectedApp.status === 'Offer Issued' && (
                    <button
                      onClick={() => handleStatusChange(selectedApp.id, 'Accepted')}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs transition"
                    >
                      Mark Offer Accepted
                    </button>
                  )}
                  {!terms.isHigherEd && selectedApp.status !== 'Approved' && selectedApp.status !== 'Enrolled' && (
                    <button
                      onClick={() => handleStatusChange(selectedApp.id, 'Approved')}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs transition"
                    >
                      Approve Application
                    </button>
                  )}
                  {(selectedApp.status === 'Approved' || selectedApp.status === 'Accepted' || (terms.isHigherEd && selectedApp.status === 'Offer Issued')) && (
                    <button
                      onClick={() => {
                        setEnrollGrade(selectedApp.appliedGrade);
                        setShowEnrollModal(true);
                      }}
                      className="px-4 py-1.5 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-lg text-xs transition flex items-center gap-1.5 shadow-md shadow-purple-600/20"
                    >
                      <GraduationCap className="w-4 h-4" /> {terms.isHigherEd ? 'Matriculate & Issue Student ID' : `Enroll & Create ${terms.learnerSingular} Passport`}
                    </button>
                  )}
                  {(selectedApp.status === 'Enrolled' || selectedApp.status === 'Matriculated') && selectedApp.createdStudentId && (
                    <button
                      onClick={() => {
                        if (onNavigateToStudent && selectedApp.createdStudentId) {
                          onNavigateToStudent(selectedApp.createdStudentId);
                        }
                      }}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-xs transition"
                    >
                      View {terms.learnerSingular} Passport
                    </button>
                  )}
                </div>
              </div>

              {/* Applicant Bio */}
              <div>
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Applicant Details</h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200/60 dark:border-slate-800 text-xs">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Applied Grade</span>
                    <span className="font-bold text-slate-900 dark:text-white">{selectedApp.appliedGrade}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Residence Type</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">{selectedApp.residenceType}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Gender</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">{selectedApp.gender}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Date of Birth</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">{selectedApp.dateOfBirth}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Previous School</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">{selectedApp.previousSchoolName || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Previous Score</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">{selectedApp.previousAggregate || 'N/A'}</span>
                  </div>
                </div>
              </div>

              {/* Guardian Contact */}
              <div>
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Parent / Guardian Information</h4>
                <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200/60 dark:border-slate-800 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 dark:text-white text-sm">{selectedApp.guardianName}</span>
                    <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 font-semibold text-[10px]">
                      {selectedApp.guardianRelationship}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-slate-600 dark:text-slate-300">
                    <div>Phone: <span className="font-mono font-medium">{selectedApp.guardianPhone}</span></div>
                    <div>Email: <span className="font-medium">{selectedApp.guardianEmail || 'N/A'}</span></div>
                    <div className="col-span-2">Address: <span className="font-medium">{selectedApp.guardianAddress || 'N/A'}</span></div>
                  </div>
                </div>
              </div>

              {/* Medical & Special Notes */}
              {(selectedApp.medicalNotes || selectedApp.specialNeeds) && (
                <div>
                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Medical & Special Conditions</h4>
                  <div className="bg-amber-500/10 border border-amber-500/20 p-3 rounded-xl text-xs text-amber-900 dark:text-amber-200 space-y-1">
                    {selectedApp.medicalNotes && <p><strong>Medical Notes:</strong> {selectedApp.medicalNotes}</p>}
                    {selectedApp.specialNeeds && <p><strong>Special Needs:</strong> {selectedApp.specialNeeds}</p>}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* New Application Modal */}
      {showNewAppModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900/50">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                New Admission Application Registration
              </h3>
              <button
                onClick={() => setShowNewAppModal(false)}
                className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateApplication} className="p-6 space-y-4 overflow-y-auto text-xs">
              {formError && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-600 dark:text-rose-400 font-medium">
                  {formError}
                </div>
              )}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">First Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.applicantFirstName}
                    onChange={(e) => setFormData({ ...formData, applicantFirstName: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Middle Name</label>
                  <input
                    type="text"
                    value={formData.applicantMiddleName}
                    onChange={(e) => setFormData({ ...formData, applicantMiddleName: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Last Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.applicantLastName}
                    onChange={(e) => setFormData({ ...formData, applicantLastName: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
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
                  <label className="block font-semibold mb-1">Gender</label>
                  <select
                    value={formData.gender}
                    onChange={(e) => setFormData({ ...formData, gender: e.target.value as any })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">{terms.isHigherEd ? 'Intake Level / Semester' : `Applied ${terms.cohortSingular}`}</label>
                  <select
                    value={formData.appliedGrade}
                    onChange={(e) => setFormData({ ...formData, appliedGrade: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {gradeOptions.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </div>
              </div>

              {terms.isHigherEd && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/50">
                  <div>
                    <label className="block font-semibold mb-1">Academic Programme</label>
                    <select
                      value={formData.programmeId}
                      onChange={(e) => {
                        const prog = programmes.find((p) => p.id === e.target.value);
                        const fac = faculties.find((f) => f.id === prog?.facultyId);
                        setFormData({
                          ...formData,
                          programmeId: e.target.value,
                          programmeName: prog?.programmeName || '',
                          facultyName: fac?.name || prog?.facultyName || '',
                        });
                      }}
                      className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                    >
                      <option value="">Select Programme...</option>
                      {programmes.map((p) => (
                        <option key={p.id} value={p.id}>{p.programmeCode} — {p.programmeName}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Campus &amp; Study Mode</label>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={formData.campusName}
                        onChange={(e) => setFormData({ ...formData, campusName: e.target.value })}
                        className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                      >
                        <option value="">Main Campus</option>
                        {campuses.map((c) => (
                          <option key={c.id} value={c.name}>{c.name}</option>
                        ))}
                      </select>
                      <select
                        value={formData.studyMode}
                        onChange={(e) => setFormData({ ...formData, studyMode: e.target.value as any })}
                        className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                      >
                        <option value="Full-Time">Full-Time</option>
                        <option value="Part-Time">Part-Time</option>
                        <option value="Weekend">Weekend</option>
                        <option value="Distance / Online">Distance / Online</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Academic Intake &amp; Stage</label>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={formData.academicIntake}
                        onChange={(e) => setFormData({ ...formData, academicIntake: e.target.value })}
                        className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                      >
                        <option value="January">January Intake</option>
                        <option value="May">May Intake</option>
                        <option value="September">September Intake</option>
                        <option value="Custom">Custom Cohort</option>
                      </select>
                      <select
                        value={formData.status}
                        onChange={(e) => setFormData({ ...formData, status: e.target.value as AdmissionStatus })}
                        className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                      >
                        <option value="Enquiry">Prospect Enquiry</option>
                        <option value="Submitted">Submitted Application</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Entry Qualification</label>
                    <input
                      type="text"
                      placeholder="e.g. UACE 16 pts / Diploma / TVET Cert"
                      value={formData.entryQualification}
                      onChange={(e) => setFormData({ ...formData, entryQualification: e.target.value })}
                      className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Residence Type</label>
                  <select
                    value={formData.residenceType}
                    onChange={(e) => setFormData({ ...formData, residenceType: e.target.value as ResidenceType })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="Day">{terms.isHigherEd ? 'Non-Resident' : `Day ${terms.learnerSingular}`}</option>
                    <option value="Boarding">{terms.isHigherEd ? 'University Hostel / Resident' : `Boarding ${terms.learnerSingular}`}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Previous Institution / School</label>
                  <input
                    type="text"
                    value={formData.previousSchoolName}
                    onChange={(e) => setFormData({ ...formData, previousSchoolName: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <h4 className="font-bold text-slate-800 dark:text-slate-200 mb-2">Guardian / Parent Contact Details</h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Guardian Full Name *</label>
                    <input
                      type="text"
                      required
                      value={formData.guardianName}
                      onChange={(e) => setFormData({ ...formData, guardianName: e.target.value })}
                      className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Guardian Phone Number *</label>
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

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewAppModal(false)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-xl font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold"
                >
                  {submitting ? 'Submitting...' : 'Submit Application'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Enroll Modal */}
      {showEnrollModal && selectedApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Enroll Student & Issue Passport
            </h3>
            <p className="text-xs text-slate-500">
              Assign final class and stream for <strong>{selectedApp.applicantFullName}</strong>. This will auto-generate a LIN Student ID, Digital ID Card, and Guardian File.
            </p>

            <form onSubmit={handleEnrollSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Assigned Grade/Class</label>
                <input
                  type="text"
                  required
                  value={enrollGrade}
                  onChange={(e) => setEnrollGrade(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Assigned Stream</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. A, East, Blue"
                  value={enrollStream}
                  onChange={(e) => setEnrollStream(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">House / Dormitory (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Nyerere House"
                  value={enrollHouse}
                  onChange={(e) => setEnrollHouse(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEnrollModal(false)}
                  className="px-4 py-2 text-slate-600 rounded-xl font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold shadow-md shadow-purple-600/20"
                >
                  {submitting ? 'Enrolling...' : 'Confirm Enrolment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
