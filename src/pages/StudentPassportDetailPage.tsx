import React, { useState, useEffect } from 'react';
import {
  User,
  ArrowLeft,
  FileText,
  Clock,
  QrCode,
  Users,
  FileUp,
  Award,
  AlertTriangle,
  CheckCircle2,
  GraduationCap,
  Plus,
  RefreshCw,
  XCircle,
  Printer,
  Lock,
  Tag,
  HeartPulse,
  Edit2,
  Trash2,
  Wallet,
  Calendar,
  BookOpen,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchStudent360Passport,
  updateStudentStatus,
  transferStudentClass,
  uploadStudentDocument,
  verifyStudentDocument,
  addStudentNote,
  generateDigitalIdCard,
  updateStudentBiodata,
  addStudentGuardian,
  deleteStudentGuardian,
} from '../services/studentApi';
import { getSectorTerminology, resolveInstitutionSector } from '../services/sectorConfig';
import { fetchStudentDegreeAudit } from '../services/higherEdApi';
import type {
  Student,
  Guardian,
  StudentDocument,
  StudentNote,
  StudentTimelineEvent,
  ClassAssignmentLog,
  DigitalIDCard,
  StudentStatus,
  CourseRegistrationRecord,
} from '../types';

interface StudentPassportDetailPageProps {
  studentId: string;
  onBack: () => void;
}

export const StudentPassportDetailPage: React.FC<StudentPassportDetailPageProps> = ({
  studentId,
  onBack,
}) => {
  const { user, schoolProfile, hasPermission } = useAuth();
  const sectorInfo = resolveInstitutionSector(schoolProfile);
  const terms = getSectorTerminology(schoolProfile);
  const isALevelSecondary = sectorInfo.sector === 'SECONDARY' && sectorInfo.subType !== 'O_LEVEL';
  const [higherEdAudit, setHigherEdAudit] = useState<any>(null);
  const [higherEdCourses, setHigherEdCourses] = useState<CourseRegistrationRecord[]>([]);
  const [data, setData] = useState<{
    student: Student;
    guardians: Guardian[];
    documents: StudentDocument[];
    notes: StudentNote[];
    timeline: StudentTimelineEvent[];
    classLogs: ClassAssignmentLog[];
    digitalId: DigitalIDCard | null;
    subjectEnrolments?: any[];
    combinationEnrolments?: any[];
    attendanceHistory?: any[];
    attendanceSummary?: any;
    examResults?: any[];
    feeAccount?: any;
    paymentHistory?: any[];
    feeReceipts?: any[];
    reportCards?: any[];
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<
    'profile' | 'guardians' | 'academics' | 'attendance' | 'finance' | 'documents' | 'timeline' | 'notes' | 'digitalId'
  >('profile');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modal States
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [showDocModal, setShowDocModal] = useState(false);
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [showEditBioModal, setShowEditBioModal] = useState(false);
  const [showAddGuardianModal, setShowAddGuardianModal] = useState(false);
  const [confirmRemoveGuardianId, setConfirmRemoveGuardianId] = useState<string | null>(null);

  // Guardian Form
  const [gdnForm, setGdnForm] = useState({
    fullName: '',
    relationship: 'Parent',
    phoneNumber: '',
    alternatePhone: '',
    email: '',
    nationalId: '',
    occupation: '',
    residentialAddress: '',
    isPrimaryContact: false,
    isEmergencyContact: true,
  });

  // Edit Biodata Form
  const [bioFirstName, setBioFirstName] = useState('');
  const [bioMiddleName, setBioMiddleName] = useState('');
  const [bioLastName, setBioLastName] = useState('');
  const [bioGender, setBioGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [bioDob, setBioDob] = useState('2013-01-01');
  const [bioNationalId, setBioNationalId] = useState('');
  const [bioBloodGroup, setBioBloodGroup] = useState('');
  const [bioNationality, setBioNationality] = useState('Ugandan');
  const [bioPrimaryLanguage, setBioPrimaryLanguage] = useState('English');
  const [bioResidenceType, setBioResidenceType] = useState<any>('Day');
  const [bioAllergies, setBioAllergies] = useState('');
  const [bioSpecialNeeds, setBioSpecialNeeds] = useState('');

  // Status Change Form
  const [newStatus, setNewStatus] = useState<StudentStatus>('Active');
  const [statusReason, setStatusReason] = useState('');

  // Class Transfer Form
  const [transferClass, setTransferClass] = useState('');
  const [transferStream, setTransferStream] = useState('');
  const [transferReason, setTransferReason] = useState('');

  // Upload Document Form
  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState<StudentDocument['category']>('Birth Certificate');
  const [docFile, setDocFile] = useState<File | null>(null);

  // Note Form
  const [noteCategory, setNoteCategory] = useState<StudentNote['category']>('General');
  const [noteContent, setNoteContent] = useState('');
  const [isConfidential, setIsConfidential] = useState(false);

  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    load360Passport();
  }, [studentId]);

  const showToastNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4500);
  };

  const load360Passport = async () => {
    setLoading(true);
    try {
      const res = await fetchStudent360Passport(studentId);
      setData(res);
      setNewStatus(res.student.status);
      setTransferClass(res.student.classGrade);
      setTransferStream(res.student.stream || 'A');
      if (terms.isHigherEd) {
        fetchStudentDegreeAudit(studentId)
          .then((da) => {
            setHigherEdAudit(da.audit);
            setHigherEdCourses(da.courses || []);
          })
          .catch(() => {
            setHigherEdAudit(null);
            setHigherEdCourses([]);
          });
      }
    } catch (err) {
      console.error('Failed to load student passport:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="p-12 text-center text-slate-400 text-xs">
        Loading 360-degree Student Passport profile...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-center space-y-4">
        <p className="text-slate-500 text-sm">Student Passport record not found.</p>
        <button
          onClick={onBack}
          className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-semibold"
        >
          Return to Student Directory
        </button>
      </div>
    );
  }

  const {
    student,
    guardians,
    documents,
    notes,
    timeline,
    classLogs,
    digitalId,
    subjectEnrolments = [],
    combinationEnrolments = [],
    attendanceHistory = [],
    attendanceSummary,
    examResults = [],
    feeAccount,
    paymentHistory = [],
    feeReceipts = [],
    reportCards = [],
  } = data;

  const handleStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await updateStudentStatus(student.id, newStatus, statusReason, user?.id, user?.fullName);
      setShowStatusModal(false);
      setStatusReason('');
      showToastNotice('success', `Student status updated to ${newStatus}.`);
      load360Passport();
    } catch (err: any) {
      showToastNotice('error', err.message || 'Failed to update status');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await transferStudentClass(
        student.id,
        transferClass,
        transferStream,
        transferReason,
        user?.id,
        user?.fullName
      );
      setShowTransferModal(false);
      setTransferReason('');
      showToastNotice('success', `Transferred to ${transferClass} (${transferStream}).`);
      load360Passport();
    } catch (err: any) {
      showToastNotice('error', err.message || 'Failed to reassign class');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddGuardianSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gdnForm.fullName.trim() || !gdnForm.phoneNumber.trim()) {
      showToastNotice('error', 'Guardian full name and phone number are required.');
      return;
    }
    setSubmitting(true);
    try {
      await addStudentGuardian(student.id, gdnForm);
      setShowAddGuardianModal(false);
      setGdnForm({
        fullName: '',
        relationship: 'Parent',
        phoneNumber: '',
        alternatePhone: '',
        email: '',
        nationalId: '',
        occupation: '',
        residentialAddress: '',
        isPrimaryContact: false,
        isEmergencyContact: true,
      });
      showToastNotice('success', 'Guardian / emergency contact added.');
      load360Passport();
    } catch (err: any) {
      showToastNotice('error', err.message || 'Failed to add guardian contact.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteGuardianConfirm = async (guardianId: string) => {
    setSubmitting(true);
    try {
      await deleteStudentGuardian(student.id, guardianId);
      setConfirmRemoveGuardianId(null);
      showToastNotice('success', 'Guardian contact removed.');
      load360Passport();
    } catch (err: any) {
      showToastNotice('error', err.message || 'Failed to remove guardian contact.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDocUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle) return;

    setSubmitting(true);
    try {
      let fileData = '';
      if (docFile) {
        fileData = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.readAsDataURL(docFile);
        });
      }

      await uploadStudentDocument(
        student.id,
        docTitle,
        docCategory,
        docFile?.name || `${docTitle}.pdf`,
        fileData,
        docFile?.size || 0,
        user?.id,
        user?.fullName
      );

      setShowDocModal(false);
      setDocTitle('');
      setDocFile(null);
      showToastNotice('success', 'Document uploaded to student repository.');
      load360Passport();
    } catch (err: any) {
      showToastNotice('error', err.message || 'Failed to upload document');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyDocument = async (docId: string, status: 'Verified' | 'Rejected') => {
    try {
      await verifyStudentDocument(student.id, docId, status, user?.id, user?.fullName);
      showToastNotice('success', `Document marked as ${status}.`);
      load360Passport();
    } catch (err: any) {
      showToastNotice('error', err.message || 'Failed to update document verification');
    }
  };

  const handleAddNoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteContent) return;

    setSubmitting(true);
    try {
      await addStudentNote(
        student.id,
        noteCategory,
        noteContent,
        isConfidential,
        user?.id || 'usr-1',
        user?.fullName || 'Staff Member'
      );
      setShowNoteModal(false);
      setNoteContent('');
      showToastNotice('success', 'Staff note saved.');
      load360Passport();
    } catch (err: any) {
      showToastNotice('error', err.message || 'Failed to add note');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEditBioModal = () => {
    setBioFirstName(student.firstName || '');
    setBioMiddleName(student.middleName || '');
    setBioLastName(student.lastName || '');
    setBioGender((student.gender as any) || 'Male');
    setBioDob(student.dateOfBirth || '2013-01-01');
    setBioNationalId(student.nationalIdOrBirthCert || '');
    setBioBloodGroup(student.bloodGroup || '');
    setBioNationality(student.nationality || 'Ugandan');
    setBioPrimaryLanguage(student.primaryLanguage || 'English');
    setBioResidenceType(student.residenceType || 'Day');
    setBioAllergies(student.medicalInfo?.allergies || '');
    setBioSpecialNeeds(student.specialNeeds || '');
    setShowEditBioModal(true);
  };

  const handleBioSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bioFirstName.trim() || !bioLastName.trim()) {
      showToastNotice('error', 'First Name and Last Name are required.');
      return;
    }
    setSubmitting(true);
    try {
      await updateStudentBiodata(
        student.id,
        {
          firstName: bioFirstName.trim(),
          middleName: bioMiddleName.trim(),
          lastName: bioLastName.trim(),
          gender: bioGender,
          dateOfBirth: bioDob,
          nationalIdOrBirthCert: bioNationalId.trim(),
          bloodGroup: bioBloodGroup ? (bioBloodGroup as any) : undefined,
          nationality: bioNationality.trim(),
          primaryLanguage: bioPrimaryLanguage.trim(),
          residenceType: bioResidenceType,
          medicalInfo: {
            ...student.medicalInfo,
            allergies: bioAllergies.trim() || 'None',
          },
          specialNeeds: bioSpecialNeeds.trim(),
        },
        user?.id,
        user?.fullName
      );
      setShowEditBioModal(false);
      showToastNotice('success', 'Student biodata updated.');
      await load360Passport();
    } catch (err: any) {
      showToastNotice('error', err.message || 'Failed to update student profile information');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReissueDigitalID = async () => {
    setSubmitting(true);
    try {
      await generateDigitalIdCard(student.id, user?.id, user?.fullName);
      showToastNotice('success', 'Digital Student ID Card generated.');
      load360Passport();
      setActiveTab('digitalId');
    } catch (err: any) {
      showToastNotice('error', err.message || 'Failed to generate Digital ID Card');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-xl transition"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Student Directory
        </button>

        <button
          onClick={load360Passport}
          className="p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition"
          title="Refresh Passport Data"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
          }`}
        >
          {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Header Profile Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xs space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white font-black text-2xl flex items-center justify-center shrink-0 shadow-lg shadow-blue-500/20 uppercase">
              {(student.firstName?.[0] || student.fullName?.[0] || 'S')}
              {(student.lastName?.[0] || '')}
            </div>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-md bg-blue-600/10 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400 font-mono font-bold text-xs">
                  Adm: {student.admissionNumber}
                </span>
                <span className="text-xs font-mono text-slate-400">
                  LIN: {student.studentId}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    student.status === 'Active'
                      ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20'
                      : 'bg-amber-500/10 text-amber-600 border border-amber-500/20'
                  }`}
                >
                  {student.status}
                </span>
              </div>

              <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                {student.fullName}
              </h1>

              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                <span><strong>Grade:</strong> {student.classGrade} ({student.stream || 'A'})</span>
                <span>•</span>
                <span><strong>Residence:</strong> {student.residenceType}</span>
                <span>•</span>
                <span><strong>Enrolled:</strong> {student.enrolmentDate}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasPermission('Student Passport', 'Edit') && (
              <>
                <button
                  onClick={() => setShowStatusModal(true)}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold transition"
                >
                  Change Status
                </button>
                <button
                  onClick={() => setShowTransferModal(true)}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold transition"
                >
                  Class Transfer
                </button>
              </>
            )}

            <button
              onClick={handleReissueDigitalID}
              disabled={submitting}
              className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-md shadow-blue-600/20"
            >
              <QrCode className="w-3.5 h-3.5" /> Digital ID Card
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto pt-2">
          {[
            { id: 'profile', label: 'Biodata & Medical', icon: User },
            { id: 'guardians', label: `${terms.isHigherEd ? 'Sponsors & Next of Kin' : 'Guardians'} (${guardians.length})`, icon: Users },
            { id: 'academics', label: terms.isHigherEd ? 'Programme, Courses & GPA' : `Class & ${terms.unitPlural}`, icon: GraduationCap },
            { id: 'attendance', label: 'Attendance & Exams', icon: Calendar },
            { id: 'finance', label: 'Fees & Reports', icon: Wallet },
            { id: 'documents', label: `Documents (${documents.length})`, icon: FileText },
            { id: 'timeline', label: `Timeline (${timeline.length})`, icon: Clock },
            { id: 'notes', label: `Notes (${notes.length})`, icon: Tag },
            { id: 'digitalId', label: 'Digital ID', icon: QrCode },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`px-3.5 py-2.5 text-xs font-bold whitespace-nowrap transition border-b-2 flex items-center gap-1.5 ${
                  isActive
                    ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab 1: Profile & Biodata */}
      {activeTab === 'profile' && (
        <div className="space-y-6">
          {student.medicalInfo?.allergies && student.medicalInfo.allergies !== 'None' && (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 flex items-start gap-3">
              <HeartPulse className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <h4 className="font-bold">Medical Alert & Emergency Protocols</h4>
                <p><strong>Allergies:</strong> {student.medicalInfo.allergies}</p>
                {student.medicalInfo.chronicConditions && (
                  <p><strong>Chronic Conditions:</strong> {student.medicalInfo.chronicConditions}</p>
                )}
                {student.medicalInfo.emergencyInstructions && (
                  <p><strong>Emergency Action:</strong> {student.medicalInfo.emergencyInstructions}</p>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <User className="w-4 h-4 text-blue-500" /> Primary Student Biodata
                </h3>
                {hasPermission('Student Passport', 'Edit') && (
                  <button
                    onClick={handleOpenEditBioModal}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg transition"
                  >
                    <Edit2 className="w-3 h-3" /> Edit Biodata
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px]">National ID / Birth Cert</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {student.nationalIdOrBirthCert || 'BC-UNREGISTERED'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Gender</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{student.gender}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Date of Birth</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{student.dateOfBirth}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Blood Group</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{student.bloodGroup || 'Unspecified'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Nationality</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{student.nationality || 'Ugandan'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Primary Language</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{student.primaryLanguage || 'English'}</span>
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                <Award className="w-4 h-4 text-purple-500" /> Previous School & Special Needs
              </h3>
              <div className="space-y-3 text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px]">Former School Attended</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {student.previousSchool?.name || 'N/A'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Last Grade Passed</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {student.previousSchool?.lastGradePassed || 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Aggregate Score / Division</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {student.previousSchool?.aggregateScore || 'N/A'}
                    </span>
                  </div>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Special Educational Accommodations</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {student.specialNeeds || 'None recorded'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Parent/Guardian & Emergency Contacts Directory */}
      {activeTab === 'guardians' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
              Linked Parents, Guardians & Emergency Contacts
            </h3>
            {hasPermission('Student Passport', 'Edit') && (
              <button
                onClick={() => setShowAddGuardianModal(true)}
                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Add Guardian / Emergency Contact
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {guardians.length === 0 ? (
              <p className="text-xs text-slate-400 col-span-2 p-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-center">
                No guardian or emergency contact linked yet.
              </p>
            ) : (
              guardians.map((g) => (
                <div
                  key={g.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-slate-900 dark:text-white text-sm block">{g.fullName}</span>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 font-bold text-[10px]">
                          {g.relationship}
                        </span>
                        {g.isPrimaryContact && (
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 font-bold text-[10px]">
                            Primary
                          </span>
                        )}
                        {g.isEmergencyContact && (
                          <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 font-bold text-[10px]">
                            Emergency Contact
                          </span>
                        )}
                      </div>
                    </div>

                    {hasPermission('Student Passport', 'Edit') && (
                      confirmRemoveGuardianId === g.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => handleDeleteGuardianConfirm(g.id)}
                            className="px-2 py-1 bg-rose-600 text-white rounded-lg text-[10px] font-bold"
                          >
                            Confirm
                          </button>
                          <button
                            onClick={() => setConfirmRemoveGuardianId(null)}
                            className="px-2 py-1 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg text-[10px] font-bold"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmRemoveGuardianId(g.id)}
                          className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg"
                          title="Remove Contact"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-slate-600 dark:text-slate-300">
                    <div>
                      <span className="text-slate-400 block text-[10px]">Phone Number</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{g.phoneNumber}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">National ID (NIN)</span>
                      <span className="font-mono font-semibold">{g.nationalId || 'N/A'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Email Address</span>
                      <span>{g.email || 'N/A'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Occupation</span>
                      <span>{g.occupation || 'N/A'}</span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-slate-400 block text-[10px]">Residential Address</span>
                      <span>{g.residentialAddress || 'Uganda'}</span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Class, Subjects / Programme, Courses & GPA */}
      {activeTab === 'academics' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
            <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
              {terms.isHigherEd
                ? 'Programme Enrolment, Credits & Academic Standing'
                : isALevelSecondary
                ? 'Current Academic Placement & A-Level Combinations'
                : `Current ${terms.cohortSingular} & Stream Placement`}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <span className="text-slate-400 block text-[10px]">{terms.isHigherEd ? 'Level / Semester' : `${terms.cohortSingular}`}</span>
                <span className="font-bold text-slate-900 dark:text-white text-base">{student.classGrade}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">{terms.isHigherEd ? 'Cohort / Section' : 'Stream'}</span>
                <span className="font-bold text-slate-900 dark:text-white text-base">{student.stream || 'A'}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">{terms.isHigherEd ? 'Programme' : 'House / Dormitory'}</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200 text-sm">
                  {terms.isHigherEd ? ((student as any).programmeName || 'General Studies') : (student.houseOrDorm || 'Unassigned')}
                </span>
              </div>
              {terms.isHigherEd ? (
                <div>
                  <span className="text-slate-400 block text-[10px]">CGPA / Academic Standing</span>
                  <span className="font-bold text-indigo-600 dark:text-indigo-400 text-sm tabular-nums">
                    {higherEdAudit ? `${Number(higherEdAudit.cgpa || 0).toFixed(2)} • ${higherEdAudit.academicStanding || 'Good Standing'}` : 'N/A'}
                  </span>
                </div>
              ) : isALevelSecondary ? (
                <div>
                  <span className="text-slate-400 block text-[10px]">A-Level Combination</span>
                  <span className="font-bold text-indigo-600 dark:text-indigo-400 text-sm">
                    {combinationEnrolments.find((c) => c.status === 'Active')?.combinationCode ||
                      combinationEnrolments[0]?.combinationCode ||
                      'N/A'}
                  </span>
                </div>
              ) : (
                <div>
                  <span className="text-slate-400 block text-[10px]">Residence Mode</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200 text-sm">{student.residenceType}</span>
                </div>
              )}
            </div>

            {terms.isHigherEd && higherEdAudit && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Credits Earned / Required</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {higherEdAudit.earnedCredits || 0} / {higherEdAudit.requiredCredits || 120} {higherEdAudit.creditUnitLabel || terms.creditUnitLabel}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Remaining Credits</span>
                  <span className="font-mono font-bold text-amber-600 tabular-nums">
                    {higherEdAudit.remainingCredits ?? 0} {higherEdAudit.creditUnitLabel || terms.creditUnitLabel}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Registered Courses</span>
                  <span className="font-mono font-bold text-blue-600 tabular-nums">{higherEdCourses.length}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Graduation Status</span>
                  <span className="font-bold text-emerald-600">
                    {(higherEdAudit.eligibleForGraduation ?? higherEdAudit.graduationEligible) ? 'Eligible' : 'In Progress'}
                  </span>
                </div>
              </div>
            )}
          </div>

          {terms.isHigherEd && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-indigo-500" /> Registered {terms.unitPlural} ({higherEdCourses.length})
              </h3>
              {higherEdCourses.length === 0 ? (
                <p className="text-xs text-slate-400">No semester course registrations recorded for this {terms.learnerSingular.toLowerCase()} yet.</p>
              ) : (
                <div className="overflow-x-auto text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-500 font-bold uppercase">
                      <tr>
                        <th className="p-2.5">Code</th>
                        <th className="p-2.5">Course Title</th>
                        <th className="p-2.5">Semester</th>
                        <th className="p-2.5 text-center">Credits</th>
                        <th className="p-2.5 text-center">Grade</th>
                        <th className="p-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {higherEdCourses.map((cr) => (
                        <tr key={cr.id}>
                          <td className="p-2.5 font-mono font-bold text-indigo-600">{cr.courseCode}</td>
                          <td className="p-2.5 font-semibold">{cr.courseTitle}</td>
                          <td className="p-2.5">{cr.semester} {cr.academicYear}</td>
                          <td className="p-2.5 text-center font-mono tabular-nums">{cr.creditUnits}</td>
                          <td className="p-2.5 text-center font-bold">{cr.letterGrade || '—'}</td>
                          <td className="p-2.5">{cr.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
            <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-emerald-500" /> Enrolled {terms.unitPlural} ({subjectEnrolments.length})
            </h3>
            {subjectEnrolments.length === 0 ? (
              <p className="text-xs text-slate-400">No explicit enrolments recorded yet.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                {subjectEnrolments.map((se: any) => (
                  <div key={se.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-[11px]">
                      {se.subjectCode || se.subjectId}
                    </span>
                    <p className="font-bold text-slate-900 dark:text-white">{se.subjectName || terms.unitSingular}</p>
                    <p className="text-[10px] text-slate-400">{se.academicYear || '2026'}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
            <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
              Class Assignment & Promotion History
            </h3>
            {classLogs.length === 0 ? (
              <p className="text-xs text-slate-400">No previous class transfer logs recorded.</p>
            ) : (
              <div className="overflow-x-auto text-xs">
                <table className="w-full text-left">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-slate-500 font-bold uppercase">
                    <tr>
                      <th className="p-2.5">Date</th>
                      <th className="p-2.5">Previous Class</th>
                      <th className="p-2.5">New Class</th>
                      <th className="p-2.5">Assigned By</th>
                      <th className="p-2.5">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {classLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="p-2.5 font-mono">{log.timestamp.split('T')[0]}</td>
                        <td className="p-2.5">{log.previousClass} ({log.previousStream || 'A'})</td>
                        <td className="p-2.5 font-bold text-blue-600">{log.newClass} ({log.newStream || 'A'})</td>
                        <td className="p-2.5">{log.assignedBy}</td>
                        <td className="p-2.5">{log.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Attendance History & Exam Results */}
      {activeTab === 'attendance' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Present</span>
              <span className="text-xl font-black text-emerald-600 font-mono tabular-nums">
                {attendanceSummary?.present ?? attendanceHistory.filter((a: any) => a.status === 'Present').length}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Absent</span>
              <span className="text-xl font-black text-rose-600 font-mono tabular-nums">
                {attendanceSummary?.absent ?? attendanceHistory.filter((a: any) => a.status === 'Absent').length}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Late</span>
              <span className="text-xl font-black text-amber-600 font-mono tabular-nums">
                {attendanceSummary?.late ?? attendanceHistory.filter((a: any) => a.status === 'Late').length}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Authorised Absence</span>
              <span className="text-xl font-black text-blue-600 font-mono tabular-nums">
                {attendanceSummary?.authorisedAbsence ?? attendanceHistory.filter((a: any) => a.status === 'Authorised Absence').length}
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
              Exam & Mark Sheet Results ({examResults.length})
            </h3>
            {examResults.length === 0 ? (
              <p className="text-xs text-slate-400">No exam or mark sheet scores recorded for this student yet.</p>
            ) : (
              <div className="overflow-x-auto text-xs">
                <table className="w-full text-left">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-slate-500 font-bold uppercase">
                    <tr>
                      <th className="p-2.5">{terms.unitSingular} / Exam</th>
                      <th className="p-2.5">{terms.periodSingular} / Year</th>
                      <th className="p-2.5 text-center">Score</th>
                      <th className="p-2.5 text-center">Grade</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {examResults.map((er: any, idx: number) => (
                      <tr key={idx}>
                        <td className="p-2.5 font-semibold">{er.subjectName || er.examTitle || er.subjectId}</td>
                        <td className="p-2.5">{er.term} {er.academicYear}</td>
                        <td className="p-2.5 text-center font-mono tabular-nums font-bold">
                          {er.score !== null && er.score !== undefined ? `${er.score} / ${er.maxScore || 100}` : '—'}
                        </td>
                        <td className="p-2.5 text-center font-bold">{er.grade || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 5: Fee Account, Payment History, Receipts & Report Cards */}
      {activeTab === 'finance' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Total Billed</span>
              <span className="text-xl font-black text-slate-900 dark:text-white font-mono tabular-nums">
                UGX {(feeAccount?.totalBilledUGX || 0).toLocaleString()}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Total Paid</span>
              <span className="text-xl font-black text-emerald-600 font-mono tabular-nums">
                UGX {(feeAccount?.totalPaidUGX || 0).toLocaleString()}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Outstanding Balance</span>
              <span className="text-xl font-black text-rose-600 font-mono tabular-nums">
                UGX {(feeAccount?.outstandingBalanceUGX || 0).toLocaleString()}
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
              School Fee Payments & Official Receipts ({paymentHistory.length} payments / {feeReceipts.length} receipts)
            </h3>
            {paymentHistory.length === 0 ? (
              <p className="text-xs text-slate-400">No school fee payments recorded for this learner.</p>
            ) : (
              <div className="overflow-x-auto text-xs">
                <table className="w-full text-left">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-slate-500 font-bold uppercase">
                    <tr>
                      <th className="p-2.5">Date</th>
                      <th className="p-2.5">Method & Ref</th>
                      <th className="p-2.5 text-right">Amount (UGX)</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5">Receipt No.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {paymentHistory.map((p: any) => (
                      <tr key={p.id}>
                        <td className="p-2.5 font-mono">{(p.paymentDate || p.createdAt || '').split('T')[0]}</td>
                        <td className="p-2.5">{p.method} • <span className="font-mono">{p.referenceNumber}</span></td>
                        <td className="p-2.5 text-right font-mono tabular-nums font-bold">UGX {(p.amountUGX || 0).toLocaleString()}</td>
                        <td className="p-2.5 font-semibold">{p.status}</td>
                        <td className="p-2.5 font-mono text-blue-600">{p.receiptNumber || 'Pending'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
              Generated Terminal Report Cards ({reportCards.length})
            </h3>
            {reportCards.length === 0 ? (
              <p className="text-xs text-slate-400">No report cards archived yet.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {reportCards.map((rc: any) => (
                  <div key={rc.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">{rc.term} {rc.academicYear} — {rc.classGrade}</p>
                      <p className="text-[11px] text-slate-500">Overall Grade: {rc.overallGrade || 'N/A'} • {rc.promotionStatus}</p>
                    </div>
                    <span className="font-mono font-bold text-emerald-600 tabular-nums">{rc.averageScore}%</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 6: Documents Repository */}
      {activeTab === 'documents' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
              Student Documents
            </h3>
            {hasPermission('Documents', 'Create') && (
              <button
                onClick={() => setShowDocModal(true)}
                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-2"
              >
                <FileUp className="w-4 h-4" /> Upload Document
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {documents.length === 0 ? (
              <p className="text-xs text-slate-400 col-span-2 p-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-center">
                No verified documents uploaded for this student yet.
              </p>
            ) : (
              documents.map((doc) => (
                <div key={doc.id} className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 font-semibold text-[10px] block w-fit mb-1">
                        {doc.category}
                      </span>
                      <h4 className="font-bold text-slate-900 dark:text-white text-sm">{doc.title}</h4>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                      {doc.verificationStatus}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 space-y-0.5">
                    <p>File: {doc.fileName}</p>
                    <p>Uploaded by {doc.uploadedBy} on {doc.uploadedAt.split('T')[0]}</p>
                  </div>
                  {hasPermission('Documents', 'Approve') && doc.verificationStatus === 'Pending' && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                      <button
                        onClick={() => handleVerifyDocument(doc.id, 'Rejected')}
                        className="px-2.5 py-1 bg-rose-50 text-rose-600 rounded-lg text-[11px] font-semibold"
                      >
                        Reject
                      </button>
                      <button
                        onClick={() => handleVerifyDocument(doc.id, 'Verified')}
                        className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg text-[11px] font-semibold"
                      >
                        Verify Document
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tab 7: Timeline & Audit Trail */}
      {activeTab === 'timeline' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
            Chronological Passport History
          </h3>
          <div className="space-y-4 relative pl-4 border-l-2 border-slate-200 dark:border-slate-800">
            {timeline.map((evt) => (
              <div key={evt.id} className="relative group space-y-1 text-xs">
                <div className="w-3 h-3 rounded-full bg-blue-600 absolute -left-[23px] top-1 border-2 border-white dark:border-slate-900" />
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-white">{evt.title}</span>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {new Date(evt.timestamp).toLocaleString()}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-300">{evt.description}</p>
                <p className="text-[10px] text-slate-400">By {evt.performedBy}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 8: Notes */}
      {activeTab === 'notes' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
              Staff Notes & Records
            </h3>
            <button
              onClick={() => setShowNoteModal(true)}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-2"
            >
              <Plus className="w-4 h-4" /> Add Staff Note
            </button>
          </div>
          <div className="space-y-3">
            {notes.map((n) => (
              <div
                key={n.id}
                className={`p-4 rounded-2xl border ${
                  n.isConfidential ? 'bg-rose-500/5 border-rose-500/30' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                } space-y-2 text-xs`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-700 font-bold text-[10px]">{n.category}</span>
                    {n.isConfidential && (
                      <span className="px-2 py-0.5 rounded bg-rose-500 text-white font-bold text-[10px] flex items-center gap-1">
                        <Lock className="w-3 h-3" /> Confidential
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {new Date(n.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-slate-800 dark:text-slate-200 leading-relaxed">{n.note}</p>
                <p className="text-[10px] text-slate-400">Author: {n.authorName}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 9: Digital ID Card */}
      {activeTab === 'digitalId' && (
        <div className="space-y-6">
          <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 max-w-md mx-auto shadow-2xl space-y-4">
            <div className="bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 text-white rounded-2xl p-5 border border-blue-500/30 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                  <h4 className="font-black text-sm tracking-wider text-blue-400 uppercase">
                    {schoolProfile?.schoolName || 'SCHOOLSOUL ACADEMIA'}
                  </h4>
                  <p className="text-[9px] text-slate-300">OFFICIAL STUDENT DIGITAL PASSPORT</p>
                </div>
                <div className="w-7 h-7 rounded-lg bg-blue-500/20 flex items-center justify-center font-black text-xs text-blue-300">
                  SS
                </div>
              </div>

              <div className="flex items-center gap-4">
                <div className="w-16 h-20 rounded-xl bg-slate-800 border-2 border-blue-500/40 flex items-center justify-center text-white font-black text-xl shrink-0">
                  {(student.firstName?.[0] || student.fullName?.[0] || 'S')}
                  {(student.lastName?.[0] || '')}
                </div>
                <div className="space-y-1 text-xs">
                  <h3 className="font-black text-sm text-white">{student.fullName}</h3>
                  <p className="text-blue-300 font-mono font-bold text-[11px]">Adm: {student.admissionNumber}</p>
                  <p className="text-slate-300 text-[10px]">Grade: <strong>{student.classGrade}</strong> ({student.stream || 'A'})</p>
                  <p className="text-slate-300 text-[10px]">Residence: <strong>{student.residenceType}</strong></p>
                </div>
              </div>

              <div className="pt-3 border-t border-white/10 flex items-center justify-between text-[10px]">
                <div className="space-y-0.5">
                  <p className="text-slate-400">Card Serial No:</p>
                  <p className="font-mono font-bold text-white">{digitalId?.cardSerialNumber || 'ID-2026-PENDING'}</p>
                  <p className="text-emerald-400 font-bold mt-1">STATUS: VERIFIED {student.status.toUpperCase()}</p>
                </div>
                <div className="w-14 h-14 bg-white p-1 rounded-lg shrink-0 flex items-center justify-center">
                  <QrCode className="w-12 h-12 text-slate-900" />
                </div>
              </div>
            </div>

            <button
              onClick={() => window.print()}
              className="w-full py-2.5 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-xl font-bold text-xs transition flex items-center justify-center gap-2"
            >
              <Printer className="w-4 h-4" /> Print / Export Official ID Card
            </button>
          </div>
        </div>
      )}

      {/* Add Guardian Modal */}
      {showAddGuardianModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full shadow-2xl p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Add Guardian / Emergency Contact</h3>
            <form onSubmit={handleAddGuardianSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={gdnForm.fullName}
                    onChange={(e) => setGdnForm({ ...gdnForm, fullName: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Relationship *</label>
                  <select
                    value={gdnForm.relationship}
                    onChange={(e) => setGdnForm({ ...gdnForm, relationship: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="Mother">Mother</option>
                    <option value="Father">Father</option>
                    <option value="Guardian">Guardian</option>
                    <option value="Uncle / Aunt">Uncle / Aunt</option>
                    <option value="Sibling">Sibling</option>
                    <option value="Sponsor">Sponsor</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Phone Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="+256 7XX XXX XXX"
                    value={gdnForm.phoneNumber}
                    onChange={(e) => setGdnForm({ ...gdnForm, phoneNumber: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Alternate Phone</label>
                  <input
                    type="text"
                    value={gdnForm.alternatePhone}
                    onChange={(e) => setGdnForm({ ...gdnForm, alternatePhone: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Email</label>
                  <input
                    type="email"
                    value={gdnForm.email}
                    onChange={(e) => setGdnForm({ ...gdnForm, email: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">National ID (NIN)</label>
                  <input
                    type="text"
                    value={gdnForm.nationalId}
                    onChange={(e) => setGdnForm({ ...gdnForm, nationalId: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center gap-4 pt-1">
                <label className="flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={gdnForm.isPrimaryContact}
                    onChange={(e) => setGdnForm({ ...gdnForm, isPrimaryContact: e.target.checked })}
                  />
                  Primary Contact
                </label>
                <label className="flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={gdnForm.isEmergencyContact}
                    onChange={(e) => setGdnForm({ ...gdnForm, isEmergencyContact: e.target.checked })}
                  />
                  Emergency Contact
                </label>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowAddGuardianModal(false)} className="px-4 py-2 text-slate-600 font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-5 py-2 bg-blue-600 text-white rounded-xl font-bold">
                  {submitting ? 'Saving...' : 'Save Contact'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Existing Modals: Status, Transfer, Document, Note, Edit Biodata */}
      {showStatusModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Change Student Status</h3>
            <form onSubmit={handleStatusSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">New Status</label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as StudentStatus)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="Active">Active</option>
                  <option value="Suspended">Suspended</option>
                  <option value="Transferred">Transferred</option>
                  <option value="Graduated">Graduated</option>
                  <option value="Expelled">Expelled</option>
                  <option value="Withdrawn">Withdrawn</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Reason for Status Change</label>
                <textarea
                  rows={3}
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowStatusModal(false)} className="px-4 py-2 text-slate-600 font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold">
                  Update Status
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showTransferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Class & Stream Transfer</h3>
            <form onSubmit={handleTransferSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Target Class Grade</label>
                <input
                  type="text"
                  required
                  value={transferClass}
                  onChange={(e) => setTransferClass(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Stream</label>
                <input
                  type="text"
                  required
                  value={transferStream}
                  onChange={(e) => setTransferStream(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Transfer Reason</label>
                <input
                  type="text"
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowTransferModal(false)} className="px-4 py-2 text-slate-600 font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold">
                  Confirm Reassignment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showDocModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Upload Student Document</h3>
            <form onSubmit={handleDocUploadSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Document Title *</label>
                <input
                  type="text"
                  required
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Document Category</label>
                <select
                  value={docCategory}
                  onChange={(e) => setDocCategory(e.target.value as any)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="Birth Certificate">Birth Certificate</option>
                  <option value="PLE Slip">PLE Slip / UNEB Results</option>
                  <option value="Medical Record">Medical Record</option>
                  <option value="Conduct Letter">Conduct Letter</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Select File</label>
                <input
                  type="file"
                  onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                  className="w-full p-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowDocModal(false)} className="px-4 py-2 text-slate-600 font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold">
                  Upload
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showNoteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Add Staff Record Note</h3>
            <form onSubmit={handleAddNoteSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Category</label>
                <select
                  value={noteCategory}
                  onChange={(e) => setNoteCategory(e.target.value as any)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="General">General</option>
                  <option value="Academic">Academic</option>
                  <option value="Disciplinary">Disciplinary</option>
                  <option value="Medical">Medical</option>
                  <option value="Financial">Financial</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Note Content *</label>
                <textarea
                  rows={4}
                  required
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="confidential"
                  checked={isConfidential}
                  onChange={(e) => setIsConfidential(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <label htmlFor="confidential" className="font-semibold text-slate-700 dark:text-slate-300">
                  Mark as Confidential (Restricted access)
                </label>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowNoteModal(false)} className="px-4 py-2 text-slate-600 font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold">
                  Save Note
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showEditBioModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-xl w-full shadow-2xl p-6 space-y-4 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <User className="w-5 h-5 text-blue-600" /> Edit Student Biodata & Profile
              </h3>
              <button type="button" onClick={() => setShowEditBioModal(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-white">
                <XCircle className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleBioSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">First Name *</label>
                  <input type="text" required value={bioFirstName} onChange={(e) => setBioFirstName(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Middle Name</label>
                  <input type="text" value={bioMiddleName} onChange={(e) => setBioMiddleName(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Last Name *</label>
                  <input type="text" required value={bioLastName} onChange={(e) => setBioLastName(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Gender</label>
                  <select value={bioGender} onChange={(e) => setBioGender(e.target.value as any)} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Date of Birth</label>
                  <input type="date" value={bioDob} onChange={(e) => setBioDob(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">NIN / Birth Cert</label>
                  <input type="text" value={bioNationalId} onChange={(e) => setBioNationalId(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Blood Group</label>
                  <select value={bioBloodGroup} onChange={(e) => setBioBloodGroup(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                    <option value="">Unspecified</option>
                    {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => <option key={bg} value={bg}>{bg}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Nationality</label>
                  <input type="text" value={bioNationality} onChange={(e) => setBioNationality(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Primary Language</label>
                  <input type="text" value={bioPrimaryLanguage} onChange={(e) => setBioPrimaryLanguage(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Residence</label>
                  <select value={bioResidenceType} onChange={(e) => setBioResidenceType(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                    <option value="Day">Day Scholar</option>
                    <option value="Boarding">Boarding Student</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Medical Allergies</label>
                  <input type="text" value={bioAllergies} onChange={(e) => setBioAllergies(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Special Educational Needs</label>
                <input type="text" value={bioSpecialNeeds} onChange={(e) => setBioSpecialNeeds(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div className="pt-3 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setShowEditBioModal(false)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold">
                  {submitting ? 'Saving...' : 'Update Student Biodata'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
