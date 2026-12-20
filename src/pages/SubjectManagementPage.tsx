import React, { useState, useEffect, useMemo } from 'react';
import {
  BookOpen,
  Plus,
  Search,
  CheckCircle2,
  Edit3,
  Trash2,
  AlertTriangle,
  ShieldAlert,
  ChevronDown,
  Users,
  XCircle,
  FileSpreadsheet,
  Download,
  Printer,
  Upload,
  GraduationCap,
  Layers,
} from 'lucide-react';
import {
  getSubjects,
  getAcademicDepartments,
  getSchoolClasses,
  addSubject,
  updateSubject,
  deleteSubject,
  toggleSubjectStatus,
  bulkImportSubjects,
  fetchSubjectEnrolments,
  enrollStudentsInSubject,
  removeSubjectEnrolment,
} from '../services/academicsApi';
import { fetchAllStudents } from '../services/studentApi';
import { fetchStaffDirectory } from '../services/staffApi';
import {
  fetchCourses,
  createCourse,
  deleteCourse,
  fetchCourseRegistrations,
  registerCourseForStudent,
  dropCourseRegistration,
  fetchProgrammes,
} from '../services/higherEdApi';
import { fetchAcademicRules } from '../services/sectorApi';
import {
  getSectorTerminology,
  resolveInstitutionSector,
  getDefaultClassesForSector,
} from '../services/sectorConfig';
import { exportRecordsToCSV, exportRecordsToExcelXls, exportTableToPrintablePDF, parseCSVText, triggerPrint } from '../utils/exportUtils';
import type {
  Subject,
  AcademicDepartment,
  SchoolClass,
  CurriculumType,
  Student,
  SubjectEnrolment,
  StaffMember,
  AcademicProgramme,
  CourseUnit,
  CourseRegistrationRecord,
  AcademicRulesConfig,
} from '../types';
import { useAuth } from '../context/AuthContext';

export const SubjectManagementPage: React.FC = () => {
  const { user, activeRole, schoolProfile } = useAuth();
  const sectorInfo = useMemo(() => resolveInstitutionSector(schoolProfile), [schoolProfile]);
  const terms = useMemo(() => getSectorTerminology(schoolProfile), [schoolProfile]);
  const isHigherEd = terms.isHigherEd;
  const isPrimary = terms.isPrimary;
  const isStudentView = activeRole === 'Student' || user?.role === 'Student';

  const [higherEdTab, setHigherEdTab] = useState<'catalogue' | 'registration' | 'subjects'>(
    isHigherEd ? (isStudentView ? 'registration' : 'catalogue') : 'subjects'
  );
  const [programmes, setProgrammes] = useState<AcademicProgramme[]>([]);
  const [courses, setCourses] = useState<CourseUnit[]>([]);
  const [registrations, setRegistrations] = useState<CourseRegistrationRecord[]>([]);
  const [rulesConfig, setRulesConfig] = useState<AcademicRulesConfig | null>(null);
  const creditUnitLabel = rulesConfig?.creditUnitLabel || terms.creditUnitLabel;
  const [courseProgrammeFilter, setCourseProgrammeFilter] = useState<string>('ALL');
  const [regStudentId, setRegStudentId] = useState<string>('');
  const [regCourseId, setRegCourseId] = useState<string>('');
  const [regSemester, setRegSemester] = useState<string>('Semester 1');
  const [regAcademicYear, setRegAcademicYear] = useState<string>(schoolProfile?.academicYear || '2026');
  const [regAttemptType, setRegAttemptType] = useState<'Normal' | 'Retake' | 'Audit'>('Normal');
  const [regSaving, setRegSaving] = useState(false);
  const [regFormError, setRegFormError] = useState<string | null>(null);

  const [showAddCourseModal, setShowAddCourseModal] = useState(false);
  const [newCourseCode, setNewCourseCode] = useState('');
  const [newCourseTitle, setNewCourseTitle] = useState('');
  const [newCourseProgrammeId, setNewCourseProgrammeId] = useState('');
  const [newCourseCredits, setNewCourseCredits] = useState(3);
  const [newCourseStudyLevel, setNewCourseStudyLevel] = useState(
    getDefaultClassesForSector('HIGHER_EDUCATION')[0] || 'Year 1 - Semester 1'
  );
  const [newCourseClassification, setNewCourseClassification] = useState<CourseUnit['classification']>('Core');
  const [newCoursePrerequisites, setNewCoursePrerequisites] = useState('');
  const [newCoursePassMark, setNewCoursePassMark] = useState(50);
  const [courseFormError, setCourseFormError] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [departments, setDepartments] = useState<AcademicDepartment[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [allStudents, setAllStudents] = useState<Student[]>([]);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDept, setSelectedDept] = useState<string>('ALL');
  const [selectedLevel, setSelectedLevel] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<Subject | null>(null);

  // Learner Enrolment Modal
  const [enrolSubject, setEnrolSubject] = useState<Subject | null>(null);
  const [enrolments, setEnrolments] = useState<SubjectEnrolment[]>([]);
  const [selectedEnrolStudentIds, setSelectedEnrolStudentIds] = useState<string[]>([]);
  const [enrolLoading, setEnrolLoading] = useState(false);

  // Bulk Import Modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [importCsvText, setImportCsvText] = useState('');
  const [importing, setImporting] = useState(false);

  // Form Fields
  const [subjectCode, setSubjectCode] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [department, setDepartment] = useState('');
  const [classification, setClassification] = useState<'Core' | 'Elective' | 'Vocational' | 'Practical / Lab'>('Core');
  const [educationLevel, setEducationLevel] = useState<'Primary' | 'Lower Secondary' | 'Upper Secondary' | 'TVET' | 'All Levels'>(
    isPrimary ? 'Primary' : isHigherEd ? 'TVET' : 'Lower Secondary'
  );
  const [curriculumType, setCurriculumType] = useState<CurriculumType>(
    isPrimary ? 'Primary Thematic' : 'Ugandan CBC (NCDC)'
  );
  const [description, setDescription] = useState('');
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [selectedTeacherIds, setSelectedTeacherIds] = useState<string[]>([]);

  const canManageSubjects =
    activeRole === 'Administrator' ||
    activeRole === 'School Owner' ||
    activeRole === 'Head Teacher' ||
    activeRole === 'Headteacher' ||
    activeRole === 'Deputy Headteacher' ||
    activeRole === 'Academic Administrator' ||
    activeRole === 'Platform Administrator' ||
    user?.role === 'Administrator' ||
    user?.role === 'Headteacher' ||
    user?.role === 'School Owner';

  const isBursarBlocked = activeRole === 'Bursar' || activeRole === 'Accountant' || activeRole === 'Finance Officer' || user?.role === 'Bursar';

  useEffect(() => {
    setHigherEdTab(isHigherEd ? (isStudentView ? 'registration' : 'catalogue') : 'subjects');
  }, [isHigherEd, isStudentView]);

  useEffect(() => {
    loadData();
  }, [isHigherEd]);

  const flashNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [subjs, depts, cls, staff] = await Promise.all([
        getSubjects(),
        getAcademicDepartments(),
        getSchoolClasses(),
        fetchStaffDirectory().catch(() => [] as StaffMember[]),
      ]);
      setSubjects(subjs);
      setDepartments(depts);
      setClasses(cls);
      setStaffList(staff);
      if (depts.length > 0 && !department) {
        setDepartment(depts[0].name);
      }

      if (isHigherEd) {
        const [progs, crs, regs, rules, studs] = await Promise.all([
          fetchProgrammes().catch(() => [] as AcademicProgramme[]),
          fetchCourses().catch(() => [] as CourseUnit[]),
          fetchCourseRegistrations().catch(() => [] as CourseRegistrationRecord[]),
          fetchAcademicRules().catch(() => null),
          allStudents.length > 0 ? Promise.resolve(allStudents) : fetchAllStudents('', 'All', 'Active').catch(() => [] as Student[]),
        ]);
        setProgrammes(progs);
        setCourses(crs);
        setRegistrations(regs);
        setRulesConfig(rules);
        if (studs.length > 0 && allStudents.length === 0) setAllStudents(studs);
        if (progs.length > 0 && !newCourseProgrammeId) setNewCourseProgrammeId(progs[0].id);
        if (crs.length > 0 && !regCourseId) setRegCourseId(crs[0].id);
        if (studs.length > 0 && !regStudentId) {
          const selfMatch = isStudentView
            ? studs.find(
                (s) =>
                  s.id === (user as any)?.matchedStudentId ||
                  (s as any).userId === user?.id ||
                  (Boolean((user as any)?.studentIdOrLin) &&
                    (s.admissionNumber === (user as any)?.studentIdOrLin || s.studentId === (user as any)?.studentIdOrLin)) ||
                  (Boolean(user?.fullName) && s.fullName?.toLowerCase() === user.fullName.toLowerCase())
              )
            : null;
          setRegStudentId((selfMatch || studs[0]).id);
        }
      }
    } catch (err) {
      console.error('Error loading subjects:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCreateModal = () => {
    setEditingSubjectId(null);
    setFormError(null);
    setSubjectCode('');
    setSubjectName('');
    setClassification('Core');
    setEducationLevel(isPrimary ? 'Primary' : isHigherEd ? 'TVET' : 'Lower Secondary');
    setCurriculumType(isPrimary ? 'Primary Thematic' : 'Ugandan CBC (NCDC)');
    setDescription('');
    setSelectedClassIds(classes.map((c) => c.id));
    setSelectedTeacherIds([]);
    if (departments.length > 0) setDepartment(departments[0].name);
    setIsModalOpen(true);
  };

  const handleCreateCourseUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCourseFormError(null);
    if (!newCourseCode.trim() || !newCourseTitle.trim()) {
      setCourseFormError('Course code and title are required.');
      return;
    }
    try {
      const selectedProg = programmes.find((p) => p.id === newCourseProgrammeId);
      const prereqs = newCoursePrerequisites
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      await createCourse({
        courseCode: newCourseCode.trim().toUpperCase(),
        courseTitle: newCourseTitle.trim(),
        programmeId: newCourseProgrammeId || undefined,
        programmeName: selectedProg?.programmeName,
        creditUnits: Number(newCourseCredits) || 3,
        studyLevel: newCourseStudyLevel,
        classification: newCourseClassification,
        prerequisites: prereqs,
        passMarkPercent: Number(newCoursePassMark) || 50,
      });
      setShowAddCourseModal(false);
      setNewCourseCode('');
      setNewCourseTitle('');
      setNewCoursePrerequisites('');
      flashNotice('success', 'Course unit added to catalogue.');
      const crs = await fetchCourses();
      setCourses(crs);
    } catch (err: any) {
      setCourseFormError(err.message || 'Failed to add course unit.');
    }
  };

  const handleLoadStarterCourses = async () => {
    try {
      const prog = programmes[0];
      const cs101 = await createCourse({
        courseCode: 'CSC1101',
        courseTitle: 'Structured Programming & Algorithms',
        programmeId: prog?.id,
        programmeName: prog?.programmeName || 'BSc Computer Science',
        creditUnits: 4,
        studyLevel: 'Year 1 - Semester 1',
        classification: 'Core',
        prerequisites: [],
        passMarkPercent: 50,
      });
      await createCourse({
        courseCode: 'CSC1204',
        courseTitle: 'Data Structures & Software Systems',
        programmeId: prog?.id,
        programmeName: prog?.programmeName || 'BSc Computer Science',
        creditUnits: 4,
        studyLevel: 'Year 1 - Semester 2',
        classification: 'Core',
        prerequisites: [cs101.courseCode],
        passMarkPercent: 50,
      });
      await createCourse({
        courseCode: 'MTH1102',
        courseTitle: 'Discrete Mathematics & Applied Calculus',
        programmeId: prog?.id,
        programmeName: prog?.programmeName || 'BSc Computer Science',
        creditUnits: 3,
        studyLevel: 'Year 1 - Semester 1',
        classification: 'Core',
        prerequisites: [],
        passMarkPercent: 50,
      });
      flashNotice('success', 'Loaded starter Higher Education course units into Course Catalogue.');
      const crs = await fetchCourses();
      setCourses(crs);
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to load starter course units.');
    }
  };

  const handleDeleteCourseUnit = async (c: CourseUnit) => {
    try {
      await deleteCourse(c.id);
      flashNotice('success', `Removed course ${c.courseCode}.`);
      setCourses((prev) => prev.filter((item) => item.id !== c.id));
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to remove course unit.');
    }
  };

  const handleRegisterStudentCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegFormError(null);
    if (!regStudentId || !regCourseId) {
      const msg = `Select both a ${terms.learnerSingular.toLowerCase()} and a course unit.`;
      setRegFormError(msg);
      flashNotice('error', msg);
      return;
    }
    setRegSaving(true);
    try {
      const created = await registerCourseForStudent({
        studentId: regStudentId,
        courseId: regCourseId,
        academicYear: regAcademicYear,
        semester: regSemester,
        attemptType: regAttemptType,
      });
      flashNotice(
        'success',
        `Registered ${created.courseCode} (${created.creditUnits} ${creditUnitLabel}) for ${created.studentName}.`
      );
      const regs = await fetchCourseRegistrations();
      setRegistrations(regs);
    } catch (err: any) {
      const errMsg = err.message || 'Course registration blocked by rules.';
      setRegFormError(errMsg);
      flashNotice('error', errMsg);
    } finally {
      setRegSaving(false);
    }
  };

  const handleDropOrDeferRegistration = async (regId: string, defer: boolean) => {
    try {
      await dropCourseRegistration(regId, defer);
      flashNotice('success', defer ? 'Course registration deferred.' : 'Course dropped cleanly.');
      const regs = await fetchCourseRegistrations();
      setRegistrations(regs);
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to update course registration.');
    }
  };

  const handleOpenEditModal = (s: Subject) => {
    setEditingSubjectId(s.id);
    setFormError(null);
    setSubjectCode(s.subjectCode);
    setSubjectName(s.subjectName);
    setDepartment(s.department);
    setClassification(s.classification as any);
    setEducationLevel((s.educationLevel as any) || 'Lower Secondary');
    setCurriculumType(s.curriculumType);
    setDescription(s.description || '');
    setSelectedClassIds(s.classIds || []);
    setSelectedTeacherIds(s.teacherIds || []);
    setIsModalOpen(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const normCode = subjectCode.trim().toUpperCase();
    const normName = subjectName.trim();

    if (!normCode || !normName || !department) {
      setFormError('Please fill in Subject Code, Subject Name, and Department.');
      return;
    }

    const isDup = subjects.some(
      (s) => s.id !== editingSubjectId && s.subjectCode.toUpperCase() === normCode
    );
    if (isDup) {
      setFormError(`Subject code "${normCode}" is already taken by another subject.`);
      return;
    }

    try {
      if (editingSubjectId) {
        await updateSubject(editingSubjectId, {
          subjectCode: normCode,
          subjectName: normName,
          department,
          classification,
          educationLevel,
          curriculumType,
          description,
          classIds: selectedClassIds,
          teacherIds: selectedTeacherIds,
        });
        flashNotice('success', `Updated subject "${normName}".`);
      } else {
        await addSubject({
          subjectCode: normCode,
          subjectName: normName,
          department,
          classification,
          educationLevel,
          curriculumType,
          description,
          classIds: selectedClassIds,
          teacherIds: selectedTeacherIds,
          isActive: true,
          schoolId: schoolProfile?.id,
        });
        flashNotice('success', `Created subject "${normName}".`);
      }

      setIsModalOpen(false);
      setEditingSubjectId(null);
      await loadData();
    } catch (err: any) {
      setFormError(err.message || 'Failed to save subject.');
    }
  };

  const confirmDeleteSubject = async () => {
    if (!confirmDeleteTarget) return;
    try {
      await deleteSubject(confirmDeleteTarget.id);
      flashNotice('success', `Processed removal/deactivation for "${confirmDeleteTarget.subjectName}". Historical records preserved.`);
      setConfirmDeleteTarget(null);
      await loadData();
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to delete subject.');
    }
  };

  const handleToggleStatus = async (subj: Subject) => {
    try {
      await toggleSubjectStatus(subj.id, subj.isActive === false);
      flashNotice('success', `${subj.subjectName} is now ${subj.isActive === false ? 'Active' : 'Inactive'}. Historical records remain safe.`);
      await loadData();
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to change subject status.');
    }
  };

  const handleOpenEnrolments = async (subj: Subject) => {
    setEnrolSubject(subj);
    setEnrolLoading(true);
    setSelectedEnrolStudentIds([]);
    try {
      const [list, studentsList] = await Promise.all([
        fetchSubjectEnrolments(subj.id, schoolProfile?.academicYear || '2026'),
        allStudents.length > 0 ? Promise.resolve(allStudents) : fetchAllStudents('', 'All', 'Active'),
      ]);
      setEnrolments(list);
      setAllStudents(studentsList);
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to fetch subject enrolments');
    } finally {
      setEnrolLoading(false);
    }
  };

  const handleEnrollSelected = async () => {
    if (!enrolSubject || selectedEnrolStudentIds.length === 0) return;
    setEnrolLoading(true);
    try {
      await enrollStudentsInSubject(
        enrolSubject.id,
        selectedEnrolStudentIds,
        schoolProfile?.academicYear || '2026',
        schoolProfile?.academicTerm || 'Term 1'
      );
      setSelectedEnrolStudentIds([]);
      const updated = await fetchSubjectEnrolments(enrolSubject.id, schoolProfile?.academicYear || '2026');
      setEnrolments(updated);
      flashNotice('success', 'Enrolled selected learners in subject.');
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to enroll learners');
    } finally {
      setEnrolLoading(false);
    }
  };

  const handleRemoveEnrolment = async (enrolmentId: string) => {
    if (!enrolSubject) return;
    try {
      await removeSubjectEnrolment(enrolSubject.id, enrolmentId);
      setEnrolments((prev) => prev.filter((e) => e.id !== enrolmentId));
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to remove learner enrolment');
    }
  };

  const handleBulkImportSubjects = async () => {
    const parsed = parseCSVText(importCsvText);
    if (parsed.length === 0) {
      flashNotice('error', 'Paste CSV rows with headers: subjectCode,subjectName,department,classification,educationLevel');
      return;
    }
    setImporting(true);
    try {
      const payload = parsed.map((row) => ({
        subjectCode: row.subjectCode || row.code || '',
        subjectName: row.subjectName || row.name || '',
        department: row.department || departments[0]?.name || 'General',
        classification: row.classification || 'Core',
        educationLevel: row.educationLevel || 'Lower Secondary',
        curriculumType: row.curriculumType || 'Ugandan CBC (NCDC)',
      }));
      const res = await bulkImportSubjects(payload);
      setShowImportModal(false);
      setImportCsvText('');
      flashNotice('success', `Imported ${res.importedCount ?? payload.length} subject(s), skipped ${res.skippedCount ?? 0}.`);
      await loadData();
    } catch (err: any) {
      flashNotice('error', err.message || 'Bulk subject import failed');
    } finally {
      setImporting(false);
    }
  };

  const toggleClassSelection = (classId: string) => {
    setSelectedClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId]
    );
  };

  const toggleTeacherSelection = (teacherId: string) => {
    setSelectedTeacherIds((prev) =>
      prev.includes(teacherId) ? prev.filter((id) => id !== teacherId) : [...prev, teacherId]
    );
  };

  const resolveSubjectTeachers = (subj: Subject): string[] => {
    if (Array.isArray(subj.teacherNames) && subj.teacherNames.length > 0) return subj.teacherNames;
    if (!Array.isArray(subj.teacherIds) || subj.teacherIds.length === 0) return [];
    return subj.teacherIds.map((tid) => {
      const found = staffList.find((st) => st.id === tid || st.userId === tid);
      return found ? found.fullName : tid;
    });
  };

  const handleExportSubjectEnrolments = (fmt: 'pdf' | 'excel' | 'csv') => {
    if (!enrolSubject) return;
    const assignedTeachers = resolveSubjectTeachers(enrolSubject).join(', ') || 'Unassigned';
    const cols = [
      { key: 'admissionNumber', label: 'Admission No.' },
      { key: 'studentName', label: 'Learner Name' },
      { key: 'classGrade', label: 'Class' },
      { key: 'stream', label: 'Stream' },
      { key: 'academicYear', label: 'Academic Year' },
      { key: 'term', label: 'Term' },
      { key: 'teachers', label: 'Subject Teachers' },
    ];
    const rows = enrolments.map((enr) => ({
      admissionNumber: enr.admissionNumber,
      studentName: enr.studentName,
      classGrade: enr.classGrade,
      stream: enr.stream || '—',
      academicYear: enr.academicYear,
      term: enr.term || schoolProfile?.academicTerm || 'Term 1',
      teachers: assignedTeachers,
    }));
    const fname = `Subject_Enrolment_${enrolSubject.subjectCode.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}`;
    if (fmt === 'csv') exportRecordsToCSV(fname, cols, rows);
    if (fmt === 'excel') exportRecordsToExcelXls(fname, enrolSubject.subjectName, cols, rows);
    if (fmt === 'pdf') {
      exportTableToPrintablePDF({
        title: `Subject Enrolment Record: ${enrolSubject.subjectCode} ${enrolSubject.subjectName}`,
        subtitle: `Teachers: ${assignedTeachers} • ${rows.length} learner(s) enrolled`,
        schoolName: schoolProfile?.schoolName || 'SchoolSoul Academy',
        columns: cols,
        rows,
      });
    }
  };

  const filteredSubjects = useMemo(() => {
    return subjects.filter((s) => {
      const q = searchTerm.toLowerCase();
      const matchesSearch =
        s.subjectName.toLowerCase().includes(q) ||
        s.subjectCode.toLowerCase().includes(q) ||
        (s.description && s.description.toLowerCase().includes(q));

      const matchesDept = selectedDept === 'ALL' || s.department === selectedDept;
      const matchesLevel = selectedLevel === 'ALL' || (s.educationLevel || 'Lower Secondary') === selectedLevel;
      const matchesStatus =
        selectedStatus === 'ALL' ||
        (selectedStatus === 'ACTIVE' && s.isActive !== false) ||
        (selectedStatus === 'INACTIVE' && s.isActive === false);

      return matchesSearch && matchesDept && matchesLevel && matchesStatus;
    });
  }, [subjects, searchTerm, selectedDept, selectedLevel, selectedStatus]);

  const exportCols = [
    { key: 'subjectCode', label: 'Code' },
    { key: 'subjectName', label: 'Subject Name' },
    { key: 'department', label: 'Department' },
    { key: 'classification', label: 'Classification' },
    { key: 'educationLevel', label: 'Level' },
    { key: 'curriculumType', label: 'Curriculum' },
    { key: 'statusLabel', label: 'Status' },
  ];

  const handleExport = (fmt: 'csv' | 'excel' | 'pdf') => {
    const rows = filteredSubjects.map((s) => ({
      ...s,
      statusLabel: s.isActive !== false ? 'Active' : 'Inactive',
    }));
    const fname = `SchoolSoul_Subjects_${new Date().toISOString().split('T')[0]}`;
    if (fmt === 'csv') exportRecordsToCSV(fname, exportCols, rows);
    if (fmt === 'excel') exportRecordsToExcelXls(fname, 'Subjects', exportCols, rows);
    if (fmt === 'pdf') {
      exportTableToPrintablePDF({
        title: 'Curriculum Subject Registry',
        subtitle: `${rows.length} subject(s)`,
        schoolName: schoolProfile?.schoolName || 'SchoolSoul Academy',
        columns: exportCols,
        rows,
      });
    }
  };

  if (isBursarBlocked) {
    return (
      <div className="p-8 rounded-3xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 max-w-2xl mx-auto my-12 space-y-4 text-center">
        <ShieldAlert className="w-12 h-12 text-amber-600 dark:text-amber-400 mx-auto" />
        <h2 className="text-lg font-bold">Academic Administration Access Boundary</h2>
        <p className="text-xs leading-relaxed">
          Subject and curriculum syllabus administration is reserved for Academic Leadership. Finance roles are scoped to fee operations.
        </p>
      </div>
    );
  }

  if (loading && subjects.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            {terms.unitPlural} Administration
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isHigherEd
              ? 'Manage university/TVET course catalogues, prerequisites, credit units, and semester course registration.'
              : isPrimary
              ? 'Primary learning areas, class allocations, pupil enrolments & safe historical preservation.'
              : 'School-configured subject catalog, learner enrolments, bulk import/export & safe historical deactivation.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(!isHigherEd || higherEdTab === 'subjects') && (
            <>
              <button
                onClick={() => handleExport('pdf')}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> PDF
              </button>
              <button
                onClick={() => handleExport('excel')}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
              </button>
              <button
                onClick={() => handleExport('csv')}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> CSV
              </button>
            </>
          )}

          {canManageSubjects && (!isHigherEd || higherEdTab === 'subjects') && (
            <>
              <button
                onClick={() => setShowImportModal(true)}
                className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" /> Import CSV
              </button>
              <button
                onClick={handleOpenCreateModal}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/30 transition-all flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add {terms.unitSingular}
              </button>
            </>
          )}

          {canManageSubjects && isHigherEd && higherEdTab === 'catalogue' && (
            <button
              onClick={() => {
                setCourseFormError(null);
                setShowAddCourseModal(true);
              }}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/30 transition-all flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Course Unit
            </button>
          )}
        </div>
      </div>

      {isHigherEd && (
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setHigherEdTab('catalogue')}
            className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 ${
              higherEdTab === 'catalogue'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5 text-blue-600" />
            Course Catalogue &amp; Prerequisites ({courses.length})
          </button>
          <button
            type="button"
            onClick={() => setHigherEdTab('registration')}
            className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 ${
              higherEdTab === 'registration'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-purple-600" />
            Semester Course Registration ({registrations.length})
          </button>
          {!isStudentView && (
            <button
              type="button"
              onClick={() => setHigherEdTab('subjects')}
              className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-colors ${
                higherEdTab === 'subjects'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Legacy / Foundation Subjects ({subjects.length})
            </button>
          )}
        </div>
      )}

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

      {/* HIGHER ED TAB 1: COURSE CATALOGUE & PREREQUISITES */}
      {isHigherEd && higherEdTab === 'catalogue' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <label className="font-bold text-slate-600 dark:text-slate-400">Filter by Programme:</label>
              <select
                value={courseProgrammeFilter}
                onChange={(e) => setCourseProgrammeFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-semibold"
              >
                <option value="ALL">All Programmes ({courses.length} units)</option>
                {programmes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.programmeCode} — {p.programmeName}
                  </option>
                ))}
              </select>
            </div>
            <span className="text-[11px] text-slate-500">
              Institution: <strong>{schoolProfile?.schoolName || 'Higher Education Institution'}</strong> · Sector: {sectorInfo.subType}
            </span>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[760px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold uppercase text-[10px] tracking-wider">
                  <th className="pb-3">Course Code &amp; Title</th>
                  <th className="pb-3">Programme</th>
                  <th className="pb-3">Study Level</th>
                  <th className="pb-3 text-center">Credits ({creditUnitLabel})</th>
                  <th className="pb-3">Type</th>
                  <th className="pb-3">Prerequisites</th>
                  <th className="pb-3 text-center">Pass %</th>
                  {canManageSubjects && <th className="pb-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-700 dark:text-slate-300">
                {courses
                  .filter((c) => courseProgrammeFilter === 'ALL' || c.programmeId === courseProgrammeFilter)
                  .map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-1 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-mono text-[11px] font-bold">
                            {c.courseCode}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white">{c.courseTitle}</span>
                        </div>
                      </td>
                      <td className="py-3 text-[11px]">{c.programmeName || 'General / Cross-Faculty'}</td>
                      <td className="py-3 text-[11px]">{c.studyLevel}</td>
                      <td className="py-3 text-center font-mono font-bold tabular-nums">{c.creditUnits} {creditUnitLabel}</td>
                      <td className="py-3 text-[11px]">{c.classification}</td>
                      <td className="py-3">
                        {Array.isArray(c.prerequisites) && c.prerequisites.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {c.prerequisites.map((pre) => (
                              <span key={pre} className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-mono text-[10px] font-bold">
                                {pre}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">None</span>
                        )}
                      </td>
                      <td className="py-3 text-center font-mono">{c.passMarkPercent}%</td>
                      {canManageSubjects && (
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteCourseUnit(c)}
                            className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-rose-600 dark:text-rose-400"
                            title="Delete Course Unit"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                {courses.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500 dark:text-slate-400 space-y-3">
                      <p>No Higher Education course units defined yet. Click &ldquo;Add Course Unit&rdquo; or load starter course units.</p>
                      {canManageSubjects && (
                        <div>
                          <button
                            id="load-starter-courses-btn"
                            type="button"
                            onClick={handleLoadStarterCourses}
                            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                          >
                            Load Starter Course Units
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* HIGHER ED TAB 2: SEMESTER COURSE REGISTRATION */}
      {isHigherEd && higherEdTab === 'registration' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleRegisterStudentCourse}
            className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3.5 text-xs h-fit"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {isStudentView
                ? `Self-Service ${terms.periodSingular} Course Registration`
                : `Register ${terms.learnerSingular} for ${terms.periodSingular} Course`}
            </h3>
            {rulesConfig && (
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-[11px] text-blue-800 dark:text-blue-200 space-y-0.5">
                <p className="font-bold">Active {terms.periodSingular} Credit Rules:</p>
                <p>
                  Min Load: <strong>{rulesConfig.minCreditsPerSemester} {creditUnitLabel}</strong> · Max Load:{' '}
                  <strong>{rulesConfig.maxCreditsPerSemester} {creditUnitLabel}</strong>
                </p>
                <p>Prerequisites &amp; credit caps are validated automatically upon submission.</p>
              </div>
            )}
            {regFormError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-700 dark:text-rose-300 font-semibold flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{regFormError}</span>
              </div>
            )}

            <div>
              <label className="block font-bold mb-1 text-[10px] uppercase text-slate-500">{terms.learnerSingular}</label>
              <select
                value={regStudentId}
                disabled={isStudentView && allStudents.length <= 1}
                onChange={(e) => setRegStudentId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 disabled:opacity-75"
              >
                <option value="">Select {terms.learnerSingular}...</option>
                {allStudents.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.fullName} ({st.admissionNumber} · {st.classGrade})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-bold mb-1 text-[10px] uppercase text-slate-500">Academic Year</label>
                <input
                  type="text"
                  value={regAcademicYear}
                  onChange={(e) => setRegAcademicYear(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block font-bold mb-1 text-[10px] uppercase text-slate-500">{terms.periodSingular}</label>
                <select
                  value={regSemester}
                  onChange={(e) => setRegSemester(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                >
                  <option value="Semester 1">Semester 1</option>
                  <option value="Semester 2">Semester 2</option>
                  <option value="Summer Term">Summer Term</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-bold mb-1 text-[10px] uppercase text-slate-500">Course Unit</label>
              <select
                value={regCourseId}
                onChange={(e) => setRegCourseId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
              >
                <option value="">Select Course Unit...</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.courseCode} — {c.courseTitle} ({c.creditUnits} {creditUnitLabel})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold mb-1 text-[10px] uppercase text-slate-500">Attempt Type</label>
              <select
                value={regAttemptType}
                onChange={(e) => setRegAttemptType(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
              >
                <option value="Normal">Normal</option>
                <option value="Retake">Retake / Carryover</option>
                <option value="Audit">Audit</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={regSaving}
              className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold disabled:opacity-50"
            >
              {regSaving ? 'Validating & Registering...' : 'Register Course Unit'}
            </button>
          </form>

          <div className="lg:col-span-2 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            {(() => {
              const studentRegs = registrations.filter(
                (r) => (!regStudentId || r.studentId === regStudentId) && r.semester === regSemester && r.academicYear === regAcademicYear
              );
              const activeCredits = studentRegs
                .filter((r) => r.status !== 'Dropped' && r.status !== 'Deferred')
                .reduce((acc, r) => acc + (Number(r.creditUnits) || 0), 0);
              const maxCu = rulesConfig?.maxCreditsPerSemester || 24;
              const minCu = rulesConfig?.minCreditsPerSemester || 12;
              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Registered Course Units ({regAcademicYear} · {regSemester})
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Active {terms.periodSingular} Credit Load:{' '}
                        <strong className={activeCredits > maxCu ? 'text-rose-600' : 'text-emerald-600'}>
                          {activeCredits} / {maxCu} {creditUnitLabel}
                        </strong>{' '}
                        (Min required: {minCu} {creditUnitLabel})
                      </p>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs min-w-[600px]">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-[10px] uppercase">
                          <th className="pb-2">{terms.learnerSingular}</th>
                          <th className="pb-2">Course</th>
                          <th className="pb-2 text-center">{creditUnitLabel}</th>
                          <th className="pb-2">Attempt</th>
                          <th className="pb-2">Status</th>
                          <th className="pb-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {studentRegs.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-slate-400">
                              No course registrations for the selected {terms.learnerSingular.toLowerCase()} and {terms.periodSingular.toLowerCase()}.
                            </td>
                          </tr>
                        ) : (
                          studentRegs.map((reg) => (
                            <tr key={reg.id}>
                              <td className="py-2.5 font-semibold">{reg.studentName}</td>
                              <td className="py-2.5">
                                <span className="font-mono font-bold text-blue-600 mr-1.5">{reg.courseCode}</span>
                                {reg.courseTitle}
                              </td>
                              <td className="py-2.5 text-center font-mono font-bold">{reg.creditUnits}</td>
                              <td className="py-2.5">{reg.attemptType}</td>
                              <td className="py-2.5 font-semibold">{reg.status}</td>
                              <td className="py-2.5 text-right space-x-2">
                                {reg.status !== 'Dropped' && reg.status !== 'Deferred' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleDropOrDeferRegistration(reg.id, false)}
                                      className="text-rose-600 hover:underline text-[11px] font-semibold"
                                    >
                                      Drop
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDropOrDeferRegistration(reg.id, true)}
                                      className="text-amber-600 hover:underline text-[11px] font-semibold"
                                    >
                                      Defer
                                    </button>
                                  </>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {(!isHigherEd || higherEdTab === 'subjects') && (
        <>

      {/* Filter Bar */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search by code or title..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white"
            />
          </div>

          <div className="relative">
            <select
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value)}
              className="w-full min-h-[44px] appearance-none rounded-xl px-3.5 py-2.5 pr-10 text-xs font-semibold bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700"
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.name}>{d.name} ({d.code})</option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-500" />
          </div>

          <div className="relative">
            <select
              value={selectedLevel}
              onChange={(e) => setSelectedLevel(e.target.value)}
              className="w-full min-h-[44px] appearance-none rounded-xl px-3.5 py-2.5 pr-10 text-xs font-semibold bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700"
            >
              <option value="ALL">All Education Levels</option>
              <option value="Primary">Primary</option>
              <option value="Lower Secondary">Lower Secondary</option>
              <option value="Upper Secondary">Upper Secondary</option>
              <option value="TVET">TVET / Vocational</option>
              <option value="All Levels">All Levels</option>
            </select>
            <ChevronDown className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-500" />
          </div>

          <div className="relative">
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full min-h-[44px] appearance-none rounded-xl px-3.5 py-2.5 pr-10 text-xs font-semibold bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700"
            >
              <option value="ALL">All Statuses ({subjects.length})</option>
              <option value="ACTIVE">Active Only</option>
              <option value="INACTIVE">Inactive Only</option>
            </select>
            <ChevronDown className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-500" />
          </div>
        </div>
      </div>

      {/* Subjects Table */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
            Registered Curriculum Subjects ({filteredSubjects.length})
          </h2>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            School: {schoolProfile?.schoolName || 'SchoolSoul Academy'}
          </span>
        </div>

        {filteredSubjects.length === 0 ? (
          <div className="py-12 text-center text-slate-400 text-xs">
            No subjects match your filter criteria.
          </div>
        ) : (
          <table className="w-full text-left text-xs min-w-[720px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold uppercase text-[10px] tracking-wider">
                <th className="pb-3">Subject Code & Name</th>
                <th className="pb-3">Department</th>
                <th className="pb-3">Teachers</th>
                <th className="pb-3">Classification</th>
                <th className="pb-3">Education Level</th>
                <th className="pb-3">Curriculum</th>
                <th className="pb-3 text-center">Status</th>
                {canManageSubjects && <th className="pb-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-700 dark:text-slate-300">
              {filteredSubjects.map((s) => {
                const teachers = resolveSubjectTeachers(s);
                return (
                <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 font-mono text-[11px] font-bold border border-slate-200 dark:border-slate-700">
                        {s.subjectCode}
                      </span>
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white text-xs block">{s.subjectName}</span>
                        {s.description && (
                          <span className="text-[10px] text-slate-400 truncate max-w-xs block">{s.description}</span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 font-medium">{s.department}</td>
                  <td className="py-3.5">
                    {teachers.length === 0 ? (
                      <span className="text-[11px] text-slate-400">Unassigned</span>
                    ) : (
                      <div className="flex flex-wrap gap-1 max-w-[180px]">
                        {teachers.map((name, idx) => (
                          <span key={idx} className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-semibold">
                            {name}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="py-3.5">{s.classification}</td>
                  <td className="py-3.5">{s.educationLevel || 'Lower Secondary'}</td>
                  <td className="py-3.5 text-[11px] text-slate-500">{s.curriculumType}</td>
                  <td className="py-3.5 text-center">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                        s.isActive !== false
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
                          : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
                      }`}
                    >
                      {s.isActive !== false ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  {canManageSubjects && (
                    <td className="py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleOpenEnrolments(s)}
                          className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 text-[11px] font-semibold flex items-center gap-1"
                        >
                          <Users className="w-3 h-3" /> Learners
                        </button>
                        <button
                          onClick={() => handleToggleStatus(s)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${
                            s.isActive !== false
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                              : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {s.isActive !== false ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          onClick={() => handleOpenEditModal(s)}
                          className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400"
                          title="Edit Subject"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setConfirmDeleteTarget(s)}
                          className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-rose-600 dark:text-rose-400"
                          title="Remove Subject"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              );
              })}
            </tbody>
          </table>
        )}
      </div>
        </>
      )}

      {/* Confirm Deactivate/Delete Modal */}
      {confirmDeleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Remove or Deactivate "{confirmDeleteTarget.subjectName}"?
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              If historical timetable slots, mark sheets, or exams reference this subject, it will be safely deactivated to protect historical academic records.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setConfirmDeleteTarget(null)} className="px-4 py-2 text-xs font-semibold text-slate-600">
                Cancel
              </button>
              <button onClick={confirmDeleteSubject} className="px-4 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold">
                Confirm Removal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Learner Enrolments Modal */}
      {enrolSubject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4 my-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Learner Enrolments — {enrolSubject.subjectCode} {enrolSubject.subjectName}
                </h3>
                <p className="text-xs text-slate-500">
                  Enrolled learners: {enrolments.length} • Teachers: {resolveSubjectTeachers(enrolSubject).join(', ') || 'Unassigned'}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleExportSubjectEnrolments('pdf')}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center gap-1"
                >
                  <Printer className="w-3 h-3" /> PDF
                </button>
                <button
                  type="button"
                  onClick={() => handleExportSubjectEnrolments('excel')}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center gap-1"
                >
                  <FileSpreadsheet className="w-3 h-3" /> Excel
                </button>
                <button
                  type="button"
                  onClick={() => handleExportSubjectEnrolments('csv')}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center gap-1"
                >
                  <Download className="w-3 h-3" /> CSV
                </button>
                <button
                  type="button"
                  onClick={triggerPrint}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold"
                >
                  Print
                </button>
                <button onClick={() => setEnrolSubject(null)} className="text-slate-400 hover:text-slate-700 ml-1">
                  <XCircle className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                <label className="font-bold block">Add Active Learners to Subject:</label>
                <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {allStudents
                    .filter((st) => !enrolments.some((e) => e.studentId === st.id))
                    .slice(0, 60)
                    .map((st) => (
                      <label key={st.id} className="flex items-center gap-2 p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedEnrolStudentIds.includes(st.id)}
                          onChange={(e) => {
                            setSelectedEnrolStudentIds((prev) =>
                              e.target.checked ? [...prev, st.id] : prev.filter((id) => id !== st.id)
                            );
                          }}
                        />
                        <span className="font-medium truncate">{st.fullName}</span>
                        <span className="font-mono text-[10px] text-slate-400 ml-auto">{st.classGrade}</span>
                      </label>
                    ))}
                </div>
                <div className="flex justify-end">
                  <button
                    onClick={handleEnrollSelected}
                    disabled={enrolLoading || selectedEnrolStudentIds.length === 0}
                    className="px-4 py-1.5 bg-emerald-600 disabled:opacity-50 text-white rounded-xl font-bold"
                  >
                    Enroll Selected ({selectedEnrolStudentIds.length})
                  </button>
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
                {enrolLoading ? (
                  <p className="p-4 text-center text-slate-400">Loading enrolments...</p>
                ) : enrolments.length === 0 ? (
                  <p className="p-4 text-center text-slate-400">No learners enrolled yet.</p>
                ) : (
                  enrolments.map((enr) => (
                    <div key={enr.id} className="p-2.5 flex items-center justify-between">
                      <div>
                        <span className="font-bold">{enr.studentName}</span>
                        <span className="text-[11px] text-slate-400 ml-2 font-mono">
                          {enr.admissionNumber} • {enr.classGrade}
                        </span>
                      </div>
                      <button
                        onClick={() => handleRemoveEnrolment(enr.id)}
                        className="text-rose-500 hover:underline text-[11px] font-semibold"
                      >
                        Remove
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Subject Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Bulk CSV Subject Import</h3>
              <button onClick={() => setShowImportModal(false)} className="text-slate-400"><XCircle className="w-5 h-5" /></button>
            </div>
            <p className="text-xs text-slate-500">
              Headers: <code className="font-mono">subjectCode,subjectName,department,classification,educationLevel</code>
            </p>
            <textarea
              rows={6}
              value={importCsvText}
              onChange={(e) => setImportCsvText(e.target.value)}
              placeholder={'subjectCode,subjectName,department,classification,educationLevel\nART101,Fine Art,Creative Arts,Elective,Lower Secondary'}
              className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowImportModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">Cancel</button>
              <button
                onClick={handleBulkImportSubjects}
                disabled={importing || !importCsvText.trim()}
                className="px-4 py-2 bg-emerald-600 disabled:opacity-50 text-white rounded-xl text-xs font-bold"
              >
                {importing ? 'Importing...' : 'Import Subjects'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Add or Edit Subject */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                {editingSubjectId ? 'Edit Subject Configuration' : 'Register New Curriculum Subject'}
              </h2>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-700 p-1">
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="mt-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSaveSubject} className="space-y-4 mt-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">Subject Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. MTH 101"
                    value={subjectCode}
                    onChange={(e) => setSubjectCode(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono font-bold uppercase"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">Subject Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Mathematics"
                    value={subjectName}
                    onChange={(e) => setSubjectName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">Department *</label>
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full rounded-xl px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                  >
                    {departments.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">Classification *</label>
                  <select
                    value={classification}
                    onChange={(e) => setClassification(e.target.value as any)}
                    className="w-full rounded-xl px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                  >
                    <option value="Core">Core Subject</option>
                    <option value="Elective">Elective</option>
                    <option value="Vocational">Vocational</option>
                    <option value="Practical / Lab">Practical / Lab</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">Education Level</label>
                  <select
                    value={educationLevel}
                    onChange={(e) => setEducationLevel(e.target.value as any)}
                    className="w-full rounded-xl px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                  >
                    {isPrimary && <option value="Primary">Primary / Nursery</option>}
                    {sectorInfo.sector === 'SECONDARY' && (
                      <>
                        <option value="Lower Secondary">Lower Secondary (O-Level)</option>
                        {sectorInfo.subType !== 'O_LEVEL' && (
                          <option value="Upper Secondary">Upper Secondary (A-Level)</option>
                        )}
                      </>
                    )}
                    {isHigherEd && <option value="TVET">Higher Ed / TVET</option>}
                    <option value="All Levels">All Levels</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">Curriculum Framework</label>
                  <select
                    value={curriculumType}
                    onChange={(e) => setCurriculumType(e.target.value as any)}
                    className="w-full rounded-xl px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                  >
                    <option value="Ugandan CBC (NCDC)">Ugandan CBC (NCDC)</option>
                    <option value="Ugandan UNEB Traditional">Ugandan UNEB Traditional</option>
                    <option value="Primary Thematic">Primary Thematic</option>
                    <option value="Cambridge International">Cambridge International</option>
                    <option value="IB World School">IB World School</option>
                    <option value="Custom Curriculum">Custom Curriculum</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                  Assign Subject Teachers ({selectedTeacherIds.length} selected)
                </label>
                <div className="max-h-32 overflow-y-auto p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {staffList.length === 0 ? (
                    <span className="text-[11px] text-slate-400 col-span-2">No staff profiles registered yet.</span>
                  ) : (
                    staffList.map((st) => {
                      const isChecked = selectedTeacherIds.includes(st.id);
                      return (
                        <label
                          key={st.id}
                          className="flex items-center gap-2 p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-900 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleTeacherSelection(st.id)}
                          />
                          <span className="truncate font-medium text-slate-800 dark:text-slate-200">{st.fullName}</span>
                          <span className="ml-auto text-[10px] text-slate-400">{st.roleCategory}</span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">Target Classes</label>
                <div className="flex flex-wrap gap-1.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 max-h-28 overflow-y-auto">
                  {classes.map((c) => {
                    const isSelected = selectedClassIds.includes(c.id);
                    return (
                      <button
                        type="button"
                        key={c.id}
                        onClick={() => toggleClassSelection(c.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                          isSelected
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {c.className}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 resize-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold">
                  {editingSubjectId ? 'Update Subject' : 'Save Subject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Higher Ed Add Course Unit Modal */}
      {showAddCourseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl my-8 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-emerald-600" />
                Add Higher Education Course Unit
              </h2>
              <button onClick={() => setShowAddCourseModal(false)} className="text-slate-400 hover:text-slate-700 p-1">
                <XCircle className="w-5 h-5" />
              </button>
            </div>
            {courseFormError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
                {courseFormError}
              </div>
            )}
            <form onSubmit={handleCreateCourseUnit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1 text-[10px] uppercase">Course Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. CSC 2101"
                    value={newCourseCode}
                    onChange={(e) => setNewCourseCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1 text-[10px] uppercase">Course Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Data Structures"
                    value={newCourseTitle}
                    onChange={(e) => setNewCourseTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1 text-[10px] uppercase">Academic Programme</label>
                  <select
                    value={newCourseProgrammeId}
                    onChange={(e) => setNewCourseProgrammeId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                  >
                    <option value="">General / All Programmes</option>
                    {programmes.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.programmeCode} — {p.programmeName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1 text-[10px] uppercase">Study Level</label>
                  <select
                    value={newCourseStudyLevel}
                    onChange={(e) => setNewCourseStudyLevel(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                  >
                    {getDefaultClassesForSector('HIGHER_EDUCATION').map((lvl) => (
                      <option key={lvl} value={lvl}>{lvl}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold mb-1 text-[10px] uppercase">Credit Units</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={newCourseCredits}
                    onChange={(e) => setNewCourseCredits(Number(e.target.value) || 3)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1 text-[10px] uppercase">Classification</label>
                  <select
                    value={newCourseClassification}
                    onChange={(e) => setNewCourseClassification(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                  >
                    <option value="Core">Core</option>
                    <option value="Elective">Elective</option>
                    <option value="Practical / Workshop">Practical / Workshop</option>
                    <option value="Research">Research</option>
                    <option value="Audit">Audit</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1 text-[10px] uppercase">Pass %</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={newCoursePassMark}
                    onChange={(e) => setNewCoursePassMark(Number(e.target.value) || 50)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1 text-[10px] uppercase">Prerequisite Course Codes (comma-separated)</label>
                <input
                  type="text"
                  placeholder="e.g. CSC 1101, MTH 1102"
                  value={newCoursePrerequisites}
                  onChange={(e) => setNewCoursePrerequisites(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono uppercase"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setShowAddCourseModal(false)} className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold">
                  Save Course Unit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
