import React, { useState, useEffect, useMemo } from 'react';
import {
  Layers,
  Calendar,
  Building,
  Home,
  Users,
  Plus,
  XCircle,
  Sparkles,
  Shield,
  Edit3,
  Trash2,
  GraduationCap,
  Briefcase,
  Wrench,
  BookOpen,
  MapPin,
} from 'lucide-react';
import {
  getAcademicYears,
  getAcademicTerms,
  getSchoolClasses,
  getAcademicDepartments,
  getSchoolHouses,
  getAcademicClubs,
  addSchoolClass,
  updateSchoolClass,
  deleteSchoolClass,
  addAcademicDepartment,
  deleteAcademicDepartment,
  addSchoolHouse,
  deleteSchoolHouse,
  addAcademicClub,
  deleteAcademicClub,
} from '../services/academicsApi';
import {
  fetchCampuses,
  createCampus,
  deleteCampus,
  fetchFaculties,
  createFaculty,
  deleteFaculty,
  fetchProgrammes,
  createProgramme,
  deleteProgramme,
  fetchResearchSupervisions,
  createResearchSupervision,
  fetchInternships,
  createInternship,
  fetchTvetWorkshops,
  createTvetWorkshop,
  fetchTvetAssets,
  createTvetAsset,
  checkoutTvetAsset,
  addInternshipLogbook,
  reviewInternshipPlacement,
} from '../services/higherEdApi';
import { fetchAllStudents } from '../services/studentApi';
import { useAuth } from '../context/AuthContext';
import { getSectorTerminology, resolveInstitutionSector } from '../services/sectorConfig';
import type {
  AcademicYearConfig,
  AcademicTermConfig,
  SchoolClass,
  AcademicDepartment,
  SchoolHouse,
  AcademicClub,
  CurriculumType,
  Campus,
  Faculty,
  AcademicProgramme,
  GradingModelType,
  ResearchSupervisionRecord,
  InternshipPlacementRecord,
  TvetWorkshopRecord,
  TvetWorkshopAsset,
  TvetToolCheckoutRecord,
  Student,
} from '../types';

type StructureTab =
  | 'CampusesFaculties'
  | 'ProgrammesCredits'
  | 'ResearchWorkshops'
  | 'YearsTerms'
  | 'ClassesStreams'
  | 'Departments'
  | 'HousesClubs'
  | 'Curriculum';

export const AcademicStructurePage: React.FC = () => {
  const { schoolProfile } = useAuth();
  const sectorInfo = useMemo(() => resolveInstitutionSector(schoolProfile), [schoolProfile]);
  const termsInfo = useMemo(() => getSectorTerminology(schoolProfile), [schoolProfile]);

  const [activeTab, setActiveTab] = useState<StructureTab>(
    termsInfo.isHigherEd ? 'CampusesFaculties' : 'ClassesStreams'
  );
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [years, setYears] = useState<AcademicYearConfig[]>([]);
  const [terms, setTerms] = useState<AcademicTermConfig[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [classSubFilter, setClassSubFilter] = useState<'ALL' | 'NURSERY' | 'PRIMARY' | 'O_LEVEL' | 'A_LEVEL'>('ALL');
  const [departments, setDepartments] = useState<AcademicDepartment[]>([]);
  const [houses, setHouses] = useState<SchoolHouse[]>([]);
  const [clubs, setClubs] = useState<AcademicClub[]>([]);

  // Higher Ed state
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [programmes, setProgrammes] = useState<AcademicProgramme[]>([]);
  const [researchRecords, setResearchRecords] = useState<ResearchSupervisionRecord[]>([]);
  const [internships, setInternships] = useState<InternshipPlacementRecord[]>([]);
  const [workshops, setWorkshops] = useState<TvetWorkshopRecord[]>([]);
  const [tvetAssets, setTvetAssets] = useState<TvetWorkshopAsset[]>([]);
  const [tvetCheckouts, setTvetCheckouts] = useState<TvetToolCheckoutRecord[]>([]);
  const [students, setStudents] = useState<Student[]>([]);

  // Sync active tab when sector changes cleanly
  useEffect(() => {
    if (termsInfo.isHigherEd && (activeTab === 'HousesClubs' || activeTab === 'Curriculum')) {
      setActiveTab('CampusesFaculties');
    } else if (!termsInfo.isHigherEd && (activeTab === 'CampusesFaculties' || activeTab === 'ProgrammesCredits' || activeTab === 'ResearchWorkshops')) {
      setActiveTab('ClassesStreams');
    }
  }, [termsInfo.isHigherEd]);

  // Class Modal State
  const [isClassModalOpen, setIsClassModalOpen] = useState(false);
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [newClassName, setNewClassName] = useState('');
  const [newClassCode, setNewClassCode] = useState('');
  const [newLevel, setNewLevel] = useState<'Primary' | 'Lower Secondary' | 'Upper Secondary' | 'TVET' | 'Tertiary'>(
    termsInfo.isPrimary ? 'Primary' : termsInfo.isHigherEd ? 'Tertiary' : 'Lower Secondary'
  );
  const [newCurriculum, setNewCurriculum] = useState<CurriculumType>(
    termsInfo.isPrimary ? 'Primary Thematic' : 'Ugandan CBC (NCDC)'
  );
  const [newStreams, setNewStreams] = useState('North, South, East');

  // Department Modal State
  const [isDeptModalOpen, setIsDeptModalOpen] = useState(false);
  const [deptCode, setDeptCode] = useState('');
  const [deptName, setDeptName] = useState('');
  const [deptHod, setDeptHod] = useState('');

  // House Modal State
  const [isHouseModalOpen, setIsHouseModalOpen] = useState(false);
  const [houseName, setHouseName] = useState('');
  const [houseColor, setHouseColor] = useState('#3b82f6');
  const [housePatron, setHousePatron] = useState('');

  // Club Modal State
  const [isClubModalOpen, setIsClubModalOpen] = useState(false);
  const [clubName, setClubName] = useState('');
  const [clubCategory, setClubCategory] = useState<'Academic' | 'Sports' | 'Social & Leadership' | 'Arts & Culture'>('Academic');
  const [clubPatron, setClubPatron] = useState('');

  // Higher Ed Modals
  const [isCampusModalOpen, setIsCampusModalOpen] = useState(false);
  const [campusCode, setCampusCode] = useState('');
  const [campusName, setCampusName] = useState('');
  const [campusLocation, setCampusLocation] = useState('');
  const [campusIsMain, setCampusIsMain] = useState(false);

  const [isFacultyModalOpen, setIsFacultyModalOpen] = useState(false);
  const [facultyCode, setFacultyCode] = useState('');
  const [facultyName, setFacultyName] = useState('');
  const [facultyCampusId, setFacultyCampusId] = useState('');
  const [facultyDean, setFacultyDean] = useState('');

  const [isProgModalOpen, setIsProgModalOpen] = useState(false);
  const [progCode, setProgCode] = useState('');
  const [progName, setProgName] = useState('');
  const [progFacultyId, setProgFacultyId] = useState('');
  const [progAward, setProgAward] = useState<AcademicProgramme['awardLevel']>('Bachelor Degree');
  const [progDuration, setProgDuration] = useState(3);
  const [progMinCredits, setProgMinCredits] = useState(120);
  const [progGradingModel, setProgGradingModel] = useState<GradingModelType>(
    schoolProfile?.gradingModel || 'HIGHER_ED_GPA_5_0'
  );

  const [isResearchModalOpen, setIsResearchModalOpen] = useState(false);
  const [resStudentId, setResStudentId] = useState('');
  const [resTitle, setResTitle] = useState('');
  const [resType, setResType] = useState<ResearchSupervisionRecord['researchType']>('Capstone Project');
  const [resSupervisor, setResSupervisor] = useState('');
  const [resStage, setResStage] = useState<ResearchSupervisionRecord['stage']>('Proposal');

  const [isInternshipModalOpen, setIsInternshipModalOpen] = useState(false);
  const [intStudentId, setIntStudentId] = useState('');
  const [intHostOrg, setIntHostOrg] = useState('');
  const [intIndustrySup, setIntIndustrySup] = useState('');
  const [intStartDate, setIntStartDate] = useState('');
  const [intEndDate, setIntEndDate] = useState('');

  const [isWorkshopModalOpen, setIsWorkshopModalOpen] = useState(false);
  const [wsCode, setWsCode] = useState('');
  const [wsName, setWsName] = useState('');
  const [wsTradeArea, setWsTradeArea] = useState('');
  const [wsInstructor, setWsInstructor] = useState('');
  const [wsCapacity, setWsCapacity] = useState(25);

  // V13 TVET Assets & Internship Logbooks / Review State
  const [isAssetModalOpen, setIsAssetModalOpen] = useState(false);
  const [assetForm, setAssetForm] = useState({
    workshopId: '',
    itemName: '',
    assetType: 'Equipment' as TvetWorkshopAsset['assetType'],
    assetCode: '',
    totalQuantity: 5,
    condition: 'Good' as TvetWorkshopAsset['condition'],
  });
  const [checkoutTarget, setCheckoutTarget] = useState<TvetWorkshopAsset | null>(null);
  const [checkoutForm, setCheckoutForm] = useState({
    borrowerStudentId: '',
    borrowerName: '',
    quantity: 1,
    action: 'Checked Out' as 'Checked Out' | 'Returned' | 'Consumed',
    safetyVerified: true,
    notes: '',
  });
  const [activeInternship, setActiveInternship] = useState<InternshipPlacementRecord | null>(null);
  const [logbookForm, setLogbookForm] = useState({
    weekLabel: 'Week 1',
    activitiesCompleted: '',
    hoursLogged: 40,
    supervisorComment: '',
  });
  const [reviewForm, setReviewForm] = useState({
    assessmentScore: 80,
    competencyOutcome: 'Competent',
    status: 'Completed',
    supervisorRemarks: '',
  });

  const [pendingDelete, setPendingDelete] = useState<{
    type: 'class' | 'dept' | 'house' | 'club' | 'campus' | 'faculty' | 'programme';
    id: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    if (termsInfo.isHigherEd && (activeTab === 'HousesClubs' || activeTab === 'Curriculum')) {
      setActiveTab('CampusesFaculties');
    } else if (!termsInfo.isHigherEd && (activeTab === 'CampusesFaculties' || activeTab === 'ProgrammesCredits' || activeTab === 'ResearchWorkshops')) {
      setActiveTab('ClassesStreams');
    }
    loadData();
  }, [termsInfo.isHigherEd]);

  const flashNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const basePromises = Promise.all([
        getAcademicYears(),
        getAcademicTerms(),
        getSchoolClasses(),
        getAcademicDepartments(),
        getSchoolHouses(),
        getAcademicClubs(),
      ]);

      const higherEdPromises = termsInfo.isHigherEd
        ? Promise.all([
            fetchCampuses().catch(() => [] as Campus[]),
            fetchFaculties().catch(() => [] as Faculty[]),
            fetchProgrammes().catch(() => [] as AcademicProgramme[]),
            fetchResearchSupervisions().catch(() => [] as ResearchSupervisionRecord[]),
            fetchInternships().catch(() => [] as InternshipPlacementRecord[]),
            fetchTvetWorkshops().catch(() => [] as TvetWorkshopRecord[]),
            fetchAllStudents('', 'All', 'Active').catch(() => [] as Student[]),
            fetchTvetAssets().catch(() => ({ assets: [] as TvetWorkshopAsset[], checkouts: [] as TvetToolCheckoutRecord[] })),
          ])
        : Promise.resolve([[], [], [], [], [], [], [], { assets: [], checkouts: [] }] as const);

      const [[yrs, trms, cls, depts, hs, clbs], [cmps, facs, progs, resList, intList, wsList, stList, tvetBundle]] =
        await Promise.all([basePromises, higherEdPromises]);

      setYears(yrs);
      setTerms(trms);
      setClasses(cls);
      setDepartments(depts);
      setHouses(hs);
      setClubs(clbs);

      setCampuses(cmps as Campus[]);
      setFaculties(facs as Faculty[]);
      setProgrammes(progs as AcademicProgramme[]);
      setResearchRecords(resList as ResearchSupervisionRecord[]);
      setInternships(intList as InternshipPlacementRecord[]);
      setWorkshops(wsList as TvetWorkshopRecord[]);
      setStudents(stList as Student[]);
      setTvetAssets((tvetBundle as any)?.assets || []);
      setTvetCheckouts((tvetBundle as any)?.checkouts || []);
      if ((wsList as TvetWorkshopRecord[]).length > 0 && !assetForm.workshopId) {
        setAssetForm((f) => ({ ...f, workshopId: (wsList as TvetWorkshopRecord[])[0].id }));
      }
      if ((intList as InternshipPlacementRecord[]).length > 0 && activeInternship) {
        const refreshed = (intList as InternshipPlacementRecord[]).find((item) => item.id === activeInternship.id);
        if (refreshed) setActiveInternship(refreshed);
      }

      if ((cmps as Campus[]).length > 0 && !facultyCampusId) {
        setFacultyCampusId((cmps as Campus[])[0].id);
      }
      if ((facs as Faculty[]).length > 0 && !progFacultyId) {
        setProgFacultyId((facs as Faculty[])[0].id);
      }
      if ((stList as Student[]).length > 0) {
        if (!resStudentId) setResStudentId((stList as Student[])[0].id);
        if (!intStudentId) setIntStudentId((stList as Student[])[0].id);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCreateClassModal = () => {
    setEditingClassId(null);
    setNewClassName('');
    setNewClassCode('');
    setNewLevel(termsInfo.isPrimary ? 'Primary' : termsInfo.isHigherEd ? 'Tertiary' : 'Lower Secondary');
    setNewCurriculum(termsInfo.isPrimary ? 'Primary Thematic' : 'Ugandan CBC (NCDC)');
    setNewStreams(termsInfo.isPrimary ? 'Red, Blue' : 'North, South, East');
    setIsClassModalOpen(true);
  };

  const handleOpenEditClassModal = (c: SchoolClass) => {
    setEditingClassId(c.id);
    setNewClassName(c.className);
    setNewClassCode(c.classCode);
    setNewLevel(c.level as any);
    setNewCurriculum(c.curriculumType);
    setNewStreams(c.streams.join(', '));
    setIsClassModalOpen(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName || !newClassCode) return;

    try {
      const streamList = newStreams.split(',').map((s) => s.trim()).filter(Boolean);
      if (editingClassId) {
        await updateSchoolClass(editingClassId, {
          className: newClassName,
          classCode: newClassCode,
          level: newLevel,
          curriculumType: newCurriculum,
          streams: streamList,
        });
      } else {
        await addSchoolClass({
          className: newClassName,
          classCode: newClassCode,
          level: newLevel,
          curriculumType: newCurriculum,
          streams: streamList,
        });
      }

      setIsClassModalOpen(false);
      setEditingClassId(null);
      setNewClassName('');
      setNewClassCode('');
      await loadData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptCode || !deptName) return;

    try {
      await addAcademicDepartment({
        code: deptCode,
        name: deptName,
        headOfDepartmentName: deptHod || 'Unassigned',
      });
      setIsDeptModalOpen(false);
      setDeptCode('');
      setDeptName('');
      setDeptHod('');
      await loadData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveHouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!houseName) return;

    try {
      await addSchoolHouse({
        houseName,
        colorHex: houseColor,
        patronTeacherName: housePatron || 'Unassigned Staff',
      });
      setIsHouseModalOpen(false);
      setHouseName('');
      setHousePatron('');
      await loadData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveClub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clubName) return;

    try {
      await addAcademicClub({
        clubName,
        category: clubCategory,
        patronTeacherName: clubPatron || 'Unassigned Staff',
      });
      setIsClubModalOpen(false);
      setClubName('');
      setClubPatron('');
      await loadData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveCampus = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createCampus({
        code: campusCode.trim().toUpperCase(),
        name: campusName.trim(),
        location: campusLocation.trim() || 'Main Campus',
        isMain: campusIsMain,
      });
      setIsCampusModalOpen(false);
      setCampusCode('');
      setCampusName('');
      setCampusLocation('');
      flashNotice('success', 'Campus created.');
      await loadData();
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to create campus');
    }
  };

  const handleSaveFaculty = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createFaculty({
        code: facultyCode.trim().toUpperCase(),
        name: facultyName.trim(),
        campusId: facultyCampusId || undefined,
        deanName: facultyDean.trim() || 'Dean Pending',
      });
      setIsFacultyModalOpen(false);
      setFacultyCode('');
      setFacultyName('');
      setFacultyDean('');
      flashNotice('success', 'Faculty / School added.');
      await loadData();
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to create faculty');
    }
  };

  const handleSaveProgramme = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const fac = faculties.find((f) => f.id === progFacultyId);
      await createProgramme({
        programmeCode: progCode.trim().toUpperCase(),
        programmeName: progName.trim(),
        facultyId: fac?.id,
        facultyName: fac?.name,
        awardLevel: progAward,
        durationYears: Number(progDuration) || 3,
        minimumCredits: Number(progMinCredits) || 120,
        gradingModel: progGradingModel,
        studyModes: ['Full-Time', 'Part-Time', 'Evening'],
      });
      setIsProgModalOpen(false);
      setProgCode('');
      setProgName('');
      flashNotice('success', 'Academic programme created.');
      await loadData();
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to create programme');
    }
  };

  const handleSaveResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const st = students.find((s) => s.id === resStudentId);
      await createResearchSupervision({
        studentId: resStudentId,
        studentName: st?.fullName || 'Student',
        programmeName: st?.programmeName || programmes[0]?.programmeName || 'Undergraduate Programme',
        title: resTitle.trim(),
        researchType: resType,
        supervisorName: resSupervisor.trim() || 'Academic Supervisor',
        stage: resStage,
        progressPercent: resStage === 'Proposal' ? 20 : resStage === 'Cleared' ? 100 : 55,
      });
      setIsResearchModalOpen(false);
      setResTitle('');
      flashNotice('success', 'Research supervision record saved.');
      await loadData();
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to save research supervision');
    }
  };

  const handleSaveInternship = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const st = students.find((s) => s.id === intStudentId);
      await createInternship({
        studentId: intStudentId,
        studentName: st?.fullName || 'Trainee / Student',
        programmeName: st?.programmeName || programmes[0]?.programmeName || 'Applied Programme',
        hostOrganization: intHostOrg.trim(),
        industrySupervisor: intIndustrySup.trim(),
        startDate: intStartDate || new Date().toISOString().split('T')[0],
        endDate: intEndDate || new Date().toISOString().split('T')[0],
        competencyOutcome: 'In Progress',
        status: 'Active',
      });
      setIsInternshipModalOpen(false);
      setIntHostOrg('');
      setIntIndustrySup('');
      flashNotice('success', 'Internship / Industrial attachment recorded.');
      await loadData();
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to save internship placement');
    }
  };

  const handleSaveWorkshop = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createTvetWorkshop({
        code: wsCode.trim().toUpperCase(),
        workshopName: wsName.trim(),
        tradeArea: wsTradeArea.trim() || 'Applied Engineering',
        instructorName: wsInstructor.trim() || 'Workshop Instructor',
        capacity: Number(wsCapacity) || 25,
        safetyCompliant: true,
      });
      setIsWorkshopModalOpen(false);
      setWsCode('');
      setWsName('');
      setWsTradeArea('');
      flashNotice('success', 'TVET practical workshop registered.');
      await loadData();
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to create TVET workshop');
    }
  };

  const handleSaveTvetAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const ws = workshops.find((w) => w.id === assetForm.workshopId);
      await createTvetAsset({
        workshopId: assetForm.workshopId || workshops[0]?.id || 'ws-general',
        workshopName: ws?.workshopName || 'Practical Workshop',
        itemName: assetForm.itemName.trim(),
        assetType: assetForm.assetType,
        assetCode: assetForm.assetCode.trim() || undefined,
        totalQuantity: Number(assetForm.totalQuantity) || 1,
        availableQuantity: Number(assetForm.totalQuantity) || 1,
        condition: assetForm.condition,
      });
      setIsAssetModalOpen(false);
      setAssetForm((f) => ({ ...f, itemName: '', assetCode: '', totalQuantity: 5 }));
      flashNotice('success', 'Workshop equipment / consumable registered.');
      await loadData();
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to register workshop asset');
    }
  };

  const handleCheckoutTvetAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutTarget) return;
    try {
      const st = students.find((s) => s.id === checkoutForm.borrowerStudentId);
      await checkoutTvetAsset(checkoutTarget.id, {
        borrowerStudentId: checkoutForm.borrowerStudentId || undefined,
        borrowerName: checkoutForm.borrowerName.trim() || st?.fullName || 'Trainee',
        quantity: Number(checkoutForm.quantity) || 1,
        action: checkoutForm.action,
        safetyVerified: checkoutForm.safetyVerified,
        notes: checkoutForm.notes.trim() || undefined,
      });
      setCheckoutTarget(null);
      setCheckoutForm({
        borrowerStudentId: '',
        borrowerName: '',
        quantity: 1,
        action: 'Checked Out',
        safetyVerified: true,
        notes: '',
      });
      flashNotice('success', `Workshop tool ${checkoutForm.action.toLowerCase()} recorded.`);
      await loadData();
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to process workshop tool checkout');
    }
  };

  const handleAddLogbookEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInternship) return;
    try {
      const updated = await addInternshipLogbook(activeInternship.id, {
        weekLabel: logbookForm.weekLabel.trim() || 'Week 1',
        activitiesCompleted: logbookForm.activitiesCompleted.trim(),
        hoursLogged: Number(logbookForm.hoursLogged) || 40,
        supervisorComment: logbookForm.supervisorComment.trim() || undefined,
      });
      setActiveInternship(updated);
      const nextCount = (Array.isArray((updated as any).logbookEntries) ? (updated as any).logbookEntries.length : 1) + 1;
      setLogbookForm({ weekLabel: `Week ${nextCount}`, activitiesCompleted: '', hoursLogged: 40, supervisorComment: '' });
      flashNotice('success', 'Weekly industrial attachment logbook entry saved.');
      await loadData();
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to add logbook entry');
    }
  };

  const handleReviewInternship = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInternship) return;
    try {
      const updated = await reviewInternshipPlacement(activeInternship.id, {
        assessmentScore: Number(reviewForm.assessmentScore),
        competencyOutcome: reviewForm.competencyOutcome,
        status: reviewForm.status,
        supervisorRemarks: reviewForm.supervisorRemarks.trim() || undefined,
      });
      setActiveInternship(updated);
      flashNotice('success', 'Supervisor industrial assessment submitted.');
      await loadData();
    } catch (err: any) {
      flashNotice('error', err.message || 'Failed to save supervisor review');
    }
  };

  const executePendingDelete = async () => {
    if (!pendingDelete) return;
    try {
      if (pendingDelete.type === 'class') await deleteSchoolClass(pendingDelete.id);
      else if (pendingDelete.type === 'dept') await deleteAcademicDepartment(pendingDelete.id);
      else if (pendingDelete.type === 'house') await deleteSchoolHouse(pendingDelete.id);
      else if (pendingDelete.type === 'club') await deleteAcademicClub(pendingDelete.id);
      else if (pendingDelete.type === 'campus') await deleteCampus(pendingDelete.id);
      else if (pendingDelete.type === 'faculty') await deleteFaculty(pendingDelete.id);
      else if (pendingDelete.type === 'programme') await deleteProgramme(pendingDelete.id);
      setPendingDelete(null);
      await loadData();
    } catch (err: any) {
      flashNotice('error', err.message || 'Delete failed');
    }
  };

  const handleLoadHigherEdStarterStructure = async () => {
    try {
      const mainCampus = await createCampus({
        code: 'MAIN',
        name: 'Main University Campus',
        location: schoolProfile?.district || 'Kampala',
        isMain: true,
      });
      const facSci = await createFaculty({
        code: 'FSET',
        name: 'Faculty of Science, Engineering & Technology',
        campusId: mainCampus.id,
        deanName: 'Prof. Okello Andrew',
      });
      const facBus = await createFaculty({
        code: 'FBM',
        name: 'School of Business & Management',
        campusId: mainCampus.id,
        deanName: 'Dr. Namukasa Grace',
      });
      await createProgramme({
        programmeCode: 'BSc-CS',
        programmeName: 'Bachelor of Science in Computer Science',
        facultyId: facSci.id,
        facultyName: facSci.name,
        awardLevel: 'Bachelor Degree',
        durationYears: 3,
        minimumCredits: 120,
        gradingModel: 'HIGHER_ED_GPA_5_0',
      });
      await createProgramme({
        programmeCode: 'DIP-EEE',
        programmeName: 'Diploma in Electrical & Electronics Engineering (TVET)',
        facultyId: facSci.id,
        facultyName: facSci.name,
        awardLevel: 'Diploma',
        durationYears: 2,
        minimumCredits: 84,
        gradingModel: 'TVET_COMPETENCY_BASED',
      });
      await createProgramme({
        programmeCode: 'BBA',
        programmeName: 'Bachelor of Business Administration',
        facultyId: facBus.id,
        facultyName: facBus.name,
        awardLevel: 'Bachelor Degree',
        durationYears: 3,
        minimumCredits: 120,
        gradingModel: 'HIGHER_ED_GPA_5_0',
      });
      flashNotice('success', 'Loaded Higher Education starter Campus, Faculties & Programmes.');
      await loadData();
    } catch (err: any) {
      flashNotice('error', err.message || 'Unable to load starter structure.');
    }
  };

  const visibleClasses = useMemo(() => {
    if (termsInfo.isPrimary) {
      const primaryAll = classes.filter(
        (c) =>
          c.level === 'Primary' ||
          /^(primary|p\.|baby|middle|top|nursery|kg|grade\s*[1-6]\b)/i.test(`${c.className} ${c.classCode}`)
      );
      if (classSubFilter === 'NURSERY' || sectorInfo.subType === 'NURSERY') {
        return primaryAll.filter((c) => /baby|middle|top|nursery|kg|pre/i.test(`${c.className} ${c.classCode}`));
      }
      if (classSubFilter === 'PRIMARY' || sectorInfo.subType === 'PRIMARY') {
        return primaryAll.filter((c) => !/baby|middle|top|nursery|kg|pre/i.test(`${c.className} ${c.classCode}`));
      }
      return primaryAll;
    }
    if (termsInfo.isHigherEd) {
      return classes.filter(
        (c) =>
          c.level === 'TVET' ||
          c.level === 'Tertiary' ||
          /^(year\s*\d|level\s*\d|cert|dip|bsc|ba|semester)/i.test(`${c.className} ${c.classCode}`)
      );
    }
    const secAll = classes.filter(
      (c) =>
        c.level === 'Lower Secondary' ||
        c.level === 'Upper Secondary' ||
        /^(senior|s\.[1-6]|form\s*[1-6])/i.test(`${c.className} ${c.classCode}`)
    );
    if (classSubFilter === 'O_LEVEL' || sectorInfo.subType === 'O_LEVEL') {
      return secAll.filter(
        (c) => c.level === 'Lower Secondary' || /senior\s*[1-4]\b|s\.?\s*[1-4]\b|form\s*[1-4]\b/i.test(`${c.className} ${c.classCode}`)
      );
    }
    if (classSubFilter === 'A_LEVEL' || sectorInfo.subType === 'A_LEVEL') {
      return secAll.filter(
        (c) => c.level === 'Upper Secondary' || /senior\s*[56]\b|s\.?\s*[56]\b|form\s*[56]\b/i.test(`${c.className} ${c.classCode}`)
      );
    }
    return secAll;
  }, [classes, termsInfo.isPrimary, termsInfo.isHigherEd, classSubFilter, sectorInfo.subType]);

  const handleLoadPrimaryStarterClasses = async () => {
    try {
      const starterPrimary: Array<Omit<SchoolClass, 'id'>> = [
        { classCode: 'BABY', className: 'Baby Class (Nursery)', level: 'Primary', curriculumType: 'Primary Thematic', streams: ['Sunbeams', 'Stars'] },
        { classCode: 'MID', className: 'Middle Class (Nursery)', level: 'Primary', curriculumType: 'Primary Thematic', streams: ['Blue', 'Green'] },
        { classCode: 'TOP', className: 'Top Class (Pre-Primary)', level: 'Primary', curriculumType: 'Primary Thematic', streams: ['Blue', 'Green'] },
        { classCode: 'P.1', className: 'Primary 1', level: 'Primary', curriculumType: 'Primary Thematic', streams: ['East', 'West'] },
        { classCode: 'P.2', className: 'Primary 2', level: 'Primary', curriculumType: 'Primary Thematic', streams: ['East', 'West'] },
        { classCode: 'P.3', className: 'Primary 3', level: 'Primary', curriculumType: 'Primary Thematic', streams: ['East', 'West'] },
        { classCode: 'P.4', className: 'Primary 4', level: 'Primary', curriculumType: 'Ugandan UNEB Traditional', streams: ['North', 'South'] },
        { classCode: 'P.5', className: 'Primary 5', level: 'Primary', curriculumType: 'Ugandan UNEB Traditional', streams: ['North', 'South'] },
        { classCode: 'P.6', className: 'Primary 6', level: 'Primary', curriculumType: 'Ugandan UNEB Traditional', streams: ['North', 'South'] },
        { classCode: 'P.7', className: 'Primary 7 (PLE Candidate)', level: 'Primary', curriculumType: 'Ugandan UNEB Traditional', streams: ['Stream A', 'Stream B'] },
      ];
      const existingCodes = new Set(classes.map((c) => c.classCode.toUpperCase()));
      for (const item of starterPrimary) {
        if (!existingCodes.has(item.classCode.toUpperCase())) {
          await addSchoolClass(item);
        }
      }
      flashNotice('success', 'Loaded Nursery & Primary starter classes (Baby Class – Primary 7).');
      await loadData();
    } catch (err: any) {
      flashNotice('error', err.message || 'Unable to load starter Primary classes.');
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
            <Layers className="w-5 h-5 text-blue-600 dark:text-blue-400" /> {termsInfo.structureLabel}
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            {termsInfo.isHigherEd
              ? 'Manage university/college campuses, faculties, accredited academic programmes, semester calendars, research supervision, internships & TVET workshops.'
              : termsInfo.isPrimary
              ? 'Configure Nursery & Primary class levels, streams, academic terms, departments, and co-curricular clubs.'
              : 'Configure Academic Calendar Years, Terms, Classes, Streams, Departments, Houses, Clubs & Ugandan NCDC CBC / UNEB parameters.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          {termsInfo.isPrimary && visibleClasses.length === 0 && (
            <button
              id="load-primary-starter-btn"
              type="button"
              onClick={handleLoadPrimaryStarterClasses}
              className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" /> Load Nursery &amp; Primary Classes
            </button>
          )}
          {termsInfo.isHigherEd && campuses.length === 0 && faculties.length === 0 && (
            <button
              id="load-higher-ed-starter-btn"
              type="button"
              onClick={handleLoadHigherEdStarterStructure}
              className="px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" /> Load Starter Structure
            </button>
          )}
          {activeTab === 'CampusesFaculties' && termsInfo.isHigherEd && (
            <>
              <button
                onClick={() => setIsCampusModalOpen(true)}
                className="px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-lg shadow-blue-600/30 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add Campus
              </button>
              <button
                onClick={() => setIsFacultyModalOpen(true)}
                className="px-3.5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shadow-lg shadow-purple-600/30 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add Faculty / School
              </button>
            </>
          )}

          {activeTab === 'ProgrammesCredits' && termsInfo.isHigherEd && (
            <button
              onClick={() => setIsProgModalOpen(true)}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/30 transition-all flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Academic Programme
            </button>
          )}

          {activeTab === 'ResearchWorkshops' && termsInfo.isHigherEd && (
            <>
              <button
                onClick={() => setIsResearchModalOpen(true)}
                className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add Research
              </button>
              <button
                onClick={() => setIsInternshipModalOpen(true)}
                className="px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add Internship
              </button>
              <button
                onClick={() => setIsWorkshopModalOpen(true)}
                className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add TVET Workshop
              </button>
            </>
          )}

          {activeTab === 'ClassesStreams' && (
            <button
              onClick={handleOpenCreateClassModal}
              className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-lg shadow-blue-600/30 transition-all flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add {termsInfo.cohortSingular} & Streams
            </button>
          )}

          {activeTab === 'Departments' && (
            <button
              onClick={() => setIsDeptModalOpen(true)}
              className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shadow-lg shadow-purple-600/30 transition-all flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Department
            </button>
          )}

          {activeTab === 'HousesClubs' && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsHouseModalOpen(true)}
                className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/30 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add House
              </button>
              <button
                onClick={() => setIsClubModalOpen(true)}
                className="px-3.5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold shadow-lg shadow-cyan-600/30 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add Club
              </button>
            </div>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold ${
            notice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-700 text-rose-800 dark:text-rose-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Tabs Nav */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3 overflow-x-auto text-xs">
        {termsInfo.isHigherEd && (
          <>
            <button
              onClick={() => setActiveTab('CampusesFaculties')}
              className={`px-4 py-2 rounded-xl font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                activeTab === 'CampusesFaculties'
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
              }`}
            >
              <MapPin className="w-4 h-4" /> Campuses & Faculties ({campuses.length + faculties.length})
            </button>

            <button
              onClick={() => setActiveTab('ProgrammesCredits')}
              className={`px-4 py-2 rounded-xl font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                activeTab === 'ProgrammesCredits'
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
              }`}
            >
              <GraduationCap className="w-4 h-4" /> Programmes & Credits ({programmes.length})
            </button>

            <button
              onClick={() => setActiveTab('ResearchWorkshops')}
              className={`px-4 py-2 rounded-xl font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                activeTab === 'ResearchWorkshops'
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
              }`}
            >
              <Briefcase className="w-4 h-4" /> Research, Internships & Workshops
            </button>
          </>
        )}

        <button
          onClick={() => setActiveTab('ClassesStreams')}
          className={`px-4 py-2 rounded-xl font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'ClassesStreams'
              ? 'bg-blue-600 text-white shadow-md'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
          }`}
        >
          <Layers className="w-4 h-4" /> {termsInfo.isHigherEd ? `Study Levels (${visibleClasses.length})` : `Classes & Streams (${visibleClasses.length})`}
        </button>

        <button
          onClick={() => setActiveTab('YearsTerms')}
          className={`px-4 py-2 rounded-xl font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'YearsTerms'
              ? 'bg-blue-600 text-white shadow-md'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
          }`}
        >
          <Calendar className="w-4 h-4" /> Academic Years & {termsInfo.periodPlural}
        </button>

        <button
          onClick={() => setActiveTab('Departments')}
          className={`px-4 py-2 rounded-xl font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'Departments'
              ? 'bg-blue-600 text-white shadow-md'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
          }`}
        >
          <Building className="w-4 h-4" /> Departments ({departments.length})
        </button>

        {!termsInfo.isHigherEd && (
          <>
            <button
              onClick={() => setActiveTab('HousesClubs')}
              className={`px-4 py-2 rounded-xl font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                activeTab === 'HousesClubs'
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
              }`}
            >
              <Home className="w-4 h-4" /> Houses & Clubs ({houses.length + clubs.length})
            </button>

            <button
              onClick={() => setActiveTab('Curriculum')}
              className={`px-4 py-2 rounded-xl font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                activeTab === 'Curriculum'
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
              }`}
            >
              <Sparkles className="w-4 h-4" /> Curriculum Frameworks
            </button>
          </>
        )}
      </div>

      {pendingDelete && (
        <div className="p-3.5 rounded-xl bg-rose-950/70 border border-rose-700 text-rose-100 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span>
            Confirm deletion of <strong>{pendingDelete.name}</strong>? This action removes the item from your active structure.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setPendingDelete(null)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
            >
              Cancel
            </button>
            <button
              onClick={executePendingDelete}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold"
            >
              Confirm Delete
            </button>
          </div>
        </div>
      )}

      {/* HIGHER ED TAB 1: CAMPUSES & FACULTIES */}
      {activeTab === 'CampusesFaculties' && termsInfo.isHigherEd && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400" /> Campuses ({campuses.length})
            </h2>
            {campuses.length === 0 ? (
              <div className="py-6 text-center space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">No campuses registered yet. Add your Main Campus or load starter templates.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {campuses.map((c) => (
                  <div key={c.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300 font-mono text-[10px] font-bold">
                          {c.code}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{c.name}</h3>
                        {c.isMain && (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                            Main Campus
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{c.location}</p>
                    </div>
                    <button
                      onClick={() => setPendingDelete({ type: 'campus', id: c.id, name: c.name })}
                      className="p-1.5 rounded bg-slate-200 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400"
                      title="Delete Campus"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <Building className="w-4 h-4 text-purple-600 dark:text-purple-400" /> Faculties & Academic Schools ({faculties.length})
            </h2>
            {faculties.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">No faculties or schools created yet.</p>
            ) : (
              <div className="space-y-3">
                {faculties.map((f) => (
                  <div key={f.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-700 dark:text-purple-300 font-mono text-[10px] font-bold">
                          {f.code}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{f.name}</h3>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Dean / Head: <strong className="text-slate-800 dark:text-slate-200">{f.deanName || 'Pending'}</strong>
                      </p>
                    </div>
                    <button
                      onClick={() => setPendingDelete({ type: 'faculty', id: f.id, name: f.name })}
                      className="p-1.5 rounded bg-slate-200 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400"
                      title="Delete Faculty"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* HIGHER ED TAB 2: PROGRAMMES & CREDITS */}
      {activeTab === 'ProgrammesCredits' && termsInfo.isHigherEd && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {programmes.length === 0 ? (
            <div className="md:col-span-2 lg:col-span-3 p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400 space-y-3">
              <p>No academic programmes configured yet. Click "Add Academic Programme" or load starter Higher Education programmes.</p>
            </div>
          ) : (
            programmes.map((p) => (
              <div key={p.id} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-mono text-xs font-bold border border-emerald-500/20">
                    {p.programmeCode}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">{p.awardLevel}</span>
                    <button
                      onClick={() => setPendingDelete({ type: 'programme', id: p.id, name: p.programmeName })}
                      className="p-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">{p.programmeName}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{p.facultyName || 'General Faculty'}</p>
                </div>
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 block text-[10px] uppercase">Duration</span>
                    <strong className="text-slate-900 dark:text-white tabular-nums">{p.durationYears} Years</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px] uppercase">Min Graduation Credits</span>
                    <strong className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {p.minimumCredits} {termsInfo.creditUnitLabel}
                    </strong>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* HIGHER ED TAB 3: RESEARCH, INTERNSHIPS & TVET WORKSHOPS */}
      {activeTab === 'ResearchWorkshops' && termsInfo.isHigherEd && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400" /> Research & Dissertation Supervision ({researchRecords.length})
              </h2>
              {researchRecords.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">No research or thesis records logged.</p>
              ) : (
                <div className="space-y-2.5">
                  {researchRecords.map((r) => (
                    <div key={r.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 dark:text-white">{r.title}</span>
                        <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                          {r.stage}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-400">
                        {r.studentName} &bull; {r.researchType} &bull; Supervisor: {r.supervisorName}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-teal-600 dark:text-teal-400" /> Industrial Training & Internships ({internships.length})
              </h2>
              {internships.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">No industrial attachments recorded.</p>
              ) : (
                <div className="space-y-2.5">
                  {internships.map((i) => (
                    <div key={i.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-white">{i.hostOrganization}</span>
                        <span className="px-2 py-0.5 rounded bg-teal-500/15 text-teal-700 dark:text-teal-300 text-[10px] font-bold">
                          {i.competencyOutcome || i.status}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-400">
                        {i.studentName} &bull; {i.startDate} to {i.endDate}
                        {typeof (i as any).assessmentScore === 'number' ? ` · Score: ${(i as any).assessmentScore}%` : ''}
                      </p>
                      <div className="flex items-center justify-between pt-1 border-t border-slate-200 dark:border-slate-800">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Logbook entries: {Array.isArray((i as any).logbookEntries) ? (i as any).logbookEntries.length : 0}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveInternship(i);
                            setReviewForm({
                              assessmentScore: typeof (i as any).assessmentScore === 'number' ? (i as any).assessmentScore : 82,
                              competencyOutcome: i.competencyOutcome || 'Competent',
                              status: i.status || 'Completed',
                              supervisorRemarks: (i as any).supervisorRemarks || '',
                            });
                          }}
                          className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-bold text-[11px] cursor-pointer"
                        >
                          Logbook &amp; Supervisor Review
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <Wrench className="w-4 h-4 text-amber-600 dark:text-amber-400" /> TVET Practical Workshops & Labs ({workshops.length})
            </h2>
            {workshops.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">No TVET practical workshops configured.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {workshops.map((w) => (
                  <div key={w.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-amber-600 dark:text-amber-400 font-bold">{w.code}</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{w.safetyCompliant ? 'Safety Cleared' : 'Audit Due'}</span>
                    </div>
                    <h4 className="font-bold text-slate-900 dark:text-white text-sm">{w.workshopName}</h4>
                    <p className="text-slate-600 dark:text-slate-400">Trade: {w.tradeArea} &bull; Capacity: {w.capacity}</p>
                    <p className="text-slate-600 dark:text-slate-400">Instructor: {w.instructorName}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* V13 TVET Equipment, Consumables & Tool Checkout Ledger */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-blue-600 dark:text-blue-400" /> Workshop Equipment, Consumables &amp; Tool Checkout ({tvetAssets.length})
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Track PPE compliance, machine availability, and trainee tool issue/return records.
                </p>
              </div>
              <button
                type="button"
                id="add-tvet-asset-btn"
                onClick={() => setIsAssetModalOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Equipment / Consumable
              </button>
            </div>

            {tvetAssets.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                No TVET workshop tools or consumables catalogued yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {tvetAssets.map((a) => (
                  <div key={a.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">{a.itemName}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          a.condition === 'Good'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {a.condition}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {a.assetType} &bull; {a.workshopName || 'Workshop'} {a.assetCode ? `· ${a.assetCode}` : ''}
                    </p>
                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-200 dark:border-slate-800">
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                        Avail: {a.availableQuantity} / {a.totalQuantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCheckoutTarget(a);
                          setCheckoutForm({
                            borrowerStudentId: students[0]?.id || '',
                            borrowerName: students[0]?.fullName || '',
                            quantity: 1,
                            action: 'Checked Out',
                            safetyVerified: true,
                            notes: '',
                          });
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-blue-600 hover:text-white text-slate-800 dark:text-slate-200 font-bold text-[11px] cursor-pointer"
                      >
                        Issue / Return Tool
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {tvetCheckouts.length > 0 && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Recent Tool Checkout &amp; Return Audit</div>
                <div className="space-y-1 max-h-40 overflow-y-auto text-xs">
                  {tvetCheckouts.slice(0, 6).map((ck) => (
                    <div key={ck.id} className="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span className="text-slate-700 dark:text-slate-300">
                        <strong>{ck.itemName}</strong> &times; {ck.quantity} — {ck.borrowerName}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-700 dark:text-blue-300 font-bold text-[10px]">
                        {ck.action}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab Content: Classes & Streams */}
      {activeTab === 'ClassesStreams' && (
        <div className="space-y-4">
          {termsInfo.isPrimary && sectorInfo.subType === 'NURSERY_PRIMARY' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {(
                [
                  { id: 'ALL', label: 'All Nursery & Primary' },
                  { id: 'NURSERY', label: 'Nursery / Pre-Primary' },
                  { id: 'PRIMARY', label: 'Primary (P1 – P7)' },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setClassSubFilter(pill.id)}
                  className={`px-3 py-1.5 rounded-lg font-bold border transition ${
                    classSubFilter === pill.id
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          )}

          {sectorInfo.sector === 'SECONDARY' && sectorInfo.subType === 'O_AND_A_LEVEL' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {(
                [
                  { id: 'ALL', label: 'All Secondary (S1 – S6)' },
                  { id: 'O_LEVEL', label: 'O-Level (Lower Secondary S1 – S4)' },
                  { id: 'A_LEVEL', label: 'A-Level (Upper Secondary S5 – S6)' },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setClassSubFilter(pill.id)}
                  className={`px-3 py-1.5 rounded-lg font-bold border transition ${
                    classSubFilter === pill.id
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          )}

          {visibleClasses.length === 0 ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
              <Layers className="w-8 h-8 text-blue-600 dark:text-blue-400 mx-auto" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                No {termsInfo.isPrimary ? 'Nursery & Primary' : termsInfo.isHigherEd ? 'Higher Education Study Levels' : 'Secondary'} Classes Defined Yet
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {termsInfo.isPrimary
                  ? 'Load starter Nursery & Primary classes (Baby Class, Middle, Top, Primary 1 – Primary 7) or add custom class levels.'
                  : `Use "+ Add ${termsInfo.cohortSingular} & Streams" to configure your ${termsInfo.structureLabel}.`}
              </p>
              {termsInfo.isPrimary && (
                <button
                  type="button"
                  onClick={handleLoadPrimaryStarterClasses}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" /> Load Nursery &amp; Primary Classes (Baby – P.7)
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {visibleClasses.map((cls) => (
            <div key={cls.id} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-1 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 font-mono text-xs font-bold border border-blue-500/20">
                  {cls.classCode}
                </span>
                <div className="flex items-center gap-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mr-1">
                    {cls.level}
                  </span>
                  <button
                    onClick={() => handleOpenEditClassModal(cls)}
                    className="p-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-blue-600 dark:text-blue-400 transition-all"
                    title="Edit Class"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setPendingDelete({ type: 'class', id: cls.id, name: cls.className })}
                    className="p-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 transition-all"
                    title="Delete Class"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">{cls.className}</h3>
                <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                  Curriculum: {cls.curriculumType}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800/80">
                <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                  Active Streams / Cohorts ({cls.streams.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {cls.streams.map((st) => (
                    <span key={st} className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium border border-slate-200 dark:border-slate-700">
                      {st}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
            </div>
          )}
        </div>
      )}

      {/* Tab Content: Academic Years & Terms */}
      {activeTab === 'YearsTerms' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" /> Academic Years Registry
            </h2>
            <div className="space-y-3">
              {years.map((y) => (
                <div key={y.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">{y.yearName} Academic Year</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {y.startDate} to {y.endDate}
                    </p>
                  </div>
                  {y.isCurrent && (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 text-[10px] font-bold">
                      Active Year
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <Shield className="w-4 h-4 text-orange-600 dark:text-orange-400" /> {termsInfo.periodPlural} & Release Policy
            </h2>
            <div className="space-y-3">
              {terms.map((t) => (
                <div key={t.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {termsInfo.isHigherEd ? t.termName.replace('Term', 'Semester') : t.termName}
                    </h3>
                    {t.isCurrent && (
                      <span className="px-2.5 py-1 rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20 text-[10px] font-bold">
                        Current Active {termsInfo.periodSingular}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Duration: {t.startDate} to {t.endDate}
                  </p>
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-400">{termsInfo.reportLabel} Release Policy:</span>
                    <span className="font-bold text-orange-600 dark:text-orange-400">{t.reportReleaseFeePolicy}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab Content: Departments */}
      {activeTab === 'Departments' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {departments.map((d) => (
            <div key={d.id} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-0.5 rounded-md bg-purple-500/10 text-purple-700 dark:text-purple-400 text-[10px] font-mono font-bold border border-purple-500/20">
                  {d.code}
                </span>
                <button
                  onClick={() => setPendingDelete({ type: 'dept', id: d.id, name: d.name })}
                  className="p-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 transition-all"
                  title="Delete Department"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{d.name}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                HOD: <span className="text-slate-800 dark:text-slate-200 font-semibold">{d.headOfDepartmentName || 'Unassigned'}</span>
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Tab Content: Houses & Clubs (Primary & Secondary) */}
      {activeTab === 'HousesClubs' && !termsInfo.isHigherEd && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <Home className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> School Houses
            </h2>
            <div className="space-y-2">
              {houses.map((h) => (
                <div key={h.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-4 h-4 rounded-full border border-slate-300 dark:border-white/20 shadow-md" style={{ backgroundColor: h.colorHex }} />
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white">{h.houseName}</h4>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">Patron: {h.patronTeacherName}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setPendingDelete({ type: 'house', id: h.id, name: h.houseName })}
                    className="p-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 transition-all"
                    title="Delete House"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <Users className="w-4 h-4 text-cyan-600 dark:text-cyan-400" /> Co-Curricular Clubs
            </h2>
            <div className="space-y-2">
              {clubs.map((c) => (
                <div key={c.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">{c.clubName}</h4>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">Patron: {c.patronTeacherName}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-semibold">
                      {c.category}
                    </span>
                    <button
                      onClick={() => setPendingDelete({ type: 'club', id: c.id, name: c.clubName })}
                      className="p-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 transition-all"
                      title="Delete Club"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab Content: Curriculum Frameworks */}
      {activeTab === 'Curriculum' && !termsInfo.isHigherEd && (
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" /> Supported Curriculum Frameworks
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {termsInfo.isPrimary ? (
              <>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-blue-500/30 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-blue-700 dark:text-blue-400">Primary Thematic & Competency Curriculum</h3>
                    <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[10px] font-bold">ACTIVE</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Early Childhood (Baby, Middle, Top Class) and Primary 1–7 literacy, numeracy, thematic projects & PLE readiness assessment.
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Cambridge Primary & IB PYP</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    International inquiry-led learning progression across Primary Year stages.
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-blue-500/30 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-blue-700 dark:text-blue-400">Ugandan CBC (NCDC Lower Secondary)</h3>
                    <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[10px] font-bold">DEFAULT</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Competency-Based Curriculum introduced by NCDC. Features Activity of Integration (AOI) weighted at 20% Continuous Assessment + 80% Summative Exam, with 1-3 Descriptor scale.
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Ugandan UNEB Traditional (O/A-Level)</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Classic UNEB assessment with Distinction 1 (D1) to Fail 9 (F9) grading scale for O-Level, and Principal Passes A-E for A-Level.
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Primary Thematic Curriculum</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Integrated literacy, numeracy, and environmental studies for Primary 1 to Primary 7.
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Cambridge & International Baccalaureate (IB)</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Future-ready framework supporting IGCSE / A-Level letter grades and IB 1-7 scale.
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal: Add Campus */}
      {isCampusModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Register University / Institute Campus</h2>
              <button onClick={() => setIsCampusModalOpen(false)} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"><XCircle className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveCampus} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Campus Code *</label>
                <input type="text" required placeholder="MAIN" value={campusCode} onChange={(e) => setCampusCode(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Campus Name *</label>
                <input type="text" required placeholder="Main Kampala Campus" value={campusName} onChange={(e) => setCampusName(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Location / City</label>
                <input type="text" placeholder="Kampala, Central" value={campusLocation} onChange={(e) => setCampusLocation(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <input type="checkbox" checked={campusIsMain} onChange={(e) => setCampusIsMain(e.target.checked)} />
                Designate as Main Campus
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setIsCampusModalOpen(false)} className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-blue-600 text-white font-bold">Save Campus</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Faculty */}
      {isFacultyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Create Faculty / Academic School</h2>
              <button onClick={() => setIsFacultyModalOpen(false)} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"><XCircle className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveFaculty} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Faculty Code *</label>
                <input type="text" required placeholder="FSET" value={facultyCode} onChange={(e) => setFacultyCode(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Faculty / School Name *</label>
                <input type="text" required placeholder="Faculty of Science & Engineering" value={facultyName} onChange={(e) => setFacultyName(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              {campuses.length > 0 && (
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Campus</label>
                  <select value={facultyCampusId} onChange={(e) => setFacultyCampusId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                    {campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Dean / Director Name</label>
                <input type="text" placeholder="Prof. Okello Andrew" value={facultyDean} onChange={(e) => setFacultyDean(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setIsFacultyModalOpen(false)} className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-purple-600 text-white font-bold">Save Faculty</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Programme */}
      {isProgModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Create Academic Programme</h2>
              <button onClick={() => setIsProgModalOpen(false)} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"><XCircle className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveProgramme} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Programme Code *</label>
                  <input type="text" required placeholder="BSCS" value={progCode} onChange={(e) => setProgCode(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Award Level</label>
                  <select value={progAward} onChange={(e) => setProgAward(e.target.value as any)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                    <option value="Certificate">Certificate</option>
                    <option value="Diploma">Diploma</option>
                    <option value="Bachelor Degree">Bachelor Degree</option>
                    <option value="Postgraduate Diploma">Postgraduate Diploma</option>
                    <option value="Masters">Masters</option>
                    <option value="PhD">PhD</option>
                    <option value="TVET Trade Certificate">TVET Trade Certificate</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Programme Title *</label>
                <input type="text" required placeholder="BSc. Computer Science" value={progName} onChange={(e) => setProgName(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              {faculties.length > 0 && (
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Faculty / School</label>
                  <select value={progFacultyId} onChange={(e) => setProgFacultyId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                    {faculties.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Duration (Years)</label>
                  <input type="number" min={1} max={7} value={progDuration} onChange={(e) => setProgDuration(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Graduation Credits</label>
                  <input type="number" min={10} max={300} value={progMinCredits} onChange={(e) => setProgMinCredits(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Grading Model</label>
                <select value={progGradingModel} onChange={(e) => setProgGradingModel(e.target.value as any)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                  <option value="HIGHER_ED_GPA_5_0">GPA 5.0 Scale</option>
                  <option value="HIGHER_ED_GPA_4_0">GPA 4.0 Scale</option>
                  <option value="ECTS_GRADING">ECTS Grading Scale</option>
                  <option value="TVET_COMPETENCY_BASED">TVET Competency-Based</option>
                  <option value="PASS_FAIL">Pass / Fail Professional</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setIsProgModalOpen(false)} className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white font-bold">Save Programme</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Research Supervision */}
      {isResearchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Assign Research / Thesis Supervision</h2>
              <button onClick={() => setIsResearchModalOpen(false)} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"><XCircle className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveResearch} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">{termsInfo.learnerSingular} *</label>
                <select required value={resStudentId} onChange={(e) => setResStudentId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                  {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.admissionNumber})</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Research / Project Title *</label>
                <input type="text" required value={resTitle} onChange={(e) => setResTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Type</label>
                  <select value={resType} onChange={(e) => setResType(e.target.value as any)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                    <option value="Capstone Project">Capstone Project</option>
                    <option value="Dissertation">Dissertation</option>
                    <option value="Thesis">Thesis</option>
                    <option value="TVET Trade Project">TVET Trade Project</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Stage</label>
                  <select value={resStage} onChange={(e) => setResStage(e.target.value as any)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                    <option value="Proposal">Proposal</option>
                    <option value="Literature & Methodology">Methodology</option>
                    <option value="Data Collection">Data Collection</option>
                    <option value="Draft Review">Draft Review</option>
                    <option value="Viva / Defense">Viva / Defense</option>
                    <option value="Cleared">Cleared</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Supervisor Name</label>
                <input type="text" placeholder="Dr. Nabirye Sarah" value={resSupervisor} onChange={(e) => setResSupervisor(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setIsResearchModalOpen(false)} className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-indigo-600 text-white font-bold">Save Record</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Internship */}
      {isInternshipModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Record Industrial Training / Internship</h2>
              <button onClick={() => setIsInternshipModalOpen(false)} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"><XCircle className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveInternship} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">{termsInfo.learnerSingular} *</label>
                <select required value={intStudentId} onChange={(e) => setIntStudentId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                  {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.admissionNumber})</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Host Organization *</label>
                <input type="text" required placeholder="National Water / Tech Hub" value={intHostOrg} onChange={(e) => setIntHostOrg(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Industry Supervisor</label>
                <input type="text" placeholder="Eng. Mukasa" value={intIndustrySup} onChange={(e) => setIntIndustrySup(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Start Date</label>
                  <input type="date" value={intStartDate} onChange={(e) => setIntStartDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">End Date</label>
                  <input type="date" value={intEndDate} onChange={(e) => setIntEndDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setIsInternshipModalOpen(false)} className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-teal-600 text-white font-bold">Save Placement</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add TVET Workshop */}
      {isWorkshopModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Register TVET Practical Workshop</h2>
              <button onClick={() => setIsWorkshopModalOpen(false)} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"><XCircle className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveWorkshop} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Workshop Code *</label>
                  <input type="text" required placeholder="WS-ELEC-1" value={wsCode} onChange={(e) => setWsCode(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Capacity</label>
                  <input type="number" min={5} max={200} value={wsCapacity} onChange={(e) => setWsCapacity(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Workshop Name *</label>
                <input type="text" required placeholder="Electrical Installation Lab A" value={wsName} onChange={(e) => setWsName(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Trade Area</label>
                <input type="text" placeholder="Electrical & Solar Systems" value={wsTradeArea} onChange={(e) => setWsTradeArea(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Lead Instructor</label>
                <input type="text" placeholder="Eng. Kato Francis" value={wsInstructor} onChange={(e) => setWsInstructor(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setIsWorkshopModalOpen(false)} className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-amber-600 text-white font-bold">Save Workshop</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add TVET Asset */}
      {isAssetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Register TVET Tool / Equipment / Consumable</h2>
              <button onClick={() => setIsAssetModalOpen(false)} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"><XCircle className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveTvetAsset} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Assigned Workshop</label>
                <select value={assetForm.workshopId} onChange={(e) => setAssetForm({ ...assetForm, workshopId: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                  {workshops.length === 0 && <option value="ws-general">General Practical Workshop</option>}
                  {workshops.map((w) => <option key={w.id} value={w.id}>{w.workshopName} ({w.code})</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Equipment / Consumable Name *</label>
                <input type="text" required placeholder="Fluke Digital Multimeter" value={assetForm.itemName} onChange={(e) => setAssetForm({ ...assetForm, itemName: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Category</label>
                  <select value={assetForm.assetType} onChange={(e) => setAssetForm({ ...assetForm, assetType: e.target.value as any })} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                    <option value="Equipment">Equipment</option>
                    <option value="Hand Tool">Hand Tool</option>
                    <option value="Safety PPE">Safety PPE</option>
                    <option value="Consumable">Consumable</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Total Quantity</label>
                  <input type="number" min={1} max={1000} value={assetForm.totalQuantity} onChange={(e) => setAssetForm({ ...assetForm, totalQuantity: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Asset Code / SKU</label>
                  <input type="text" placeholder="AST-104" value={assetForm.assetCode} onChange={(e) => setAssetForm({ ...assetForm, assetCode: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Condition / Safety</label>
                  <select value={assetForm.condition} onChange={(e) => setAssetForm({ ...assetForm, condition: e.target.value as any })} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                    <option value="Good">Good (Safety Passed)</option>
                    <option value="Needs Calibration">Needs Calibration</option>
                    <option value="Out of Service">Out of Service</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setIsAssetModalOpen(false)} className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-blue-600 text-white font-bold">Save Asset</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Checkout / Return Tool */}
      {checkoutTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Issue / Return: {checkoutTarget.itemName}</h2>
              <button onClick={() => setCheckoutTarget(null)} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"><XCircle className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleCheckoutTvetAsset} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Action</label>
                  <select value={checkoutForm.action} onChange={(e) => setCheckoutForm({ ...checkoutForm, action: e.target.value as any })} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                    <option value="Checked Out">Check Out Tool</option>
                    <option value="Returned">Return Tool</option>
                    <option value="Consumed">Log Consumable Used</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Quantity (Avail: {checkoutTarget.availableQuantity})</label>
                  <input type="number" min={1} max={100} value={checkoutForm.quantity} onChange={(e) => setCheckoutForm({ ...checkoutForm, quantity: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Trainee / Staff Borrower *</label>
                <input required type="text" value={checkoutForm.borrowerName} onChange={(e) => setCheckoutForm({ ...checkoutForm, borrowerName: e.target.value })} placeholder="Borrower full name" className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white" />
              </div>
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <input type="checkbox" checked={checkoutForm.safetyVerified} onChange={(e) => setCheckoutForm({ ...checkoutForm, safetyVerified: e.target.checked })} />
                PPE &amp; Safety Briefing Verified
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setCheckoutTarget(null)} className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-blue-600 text-white font-bold">Record Transaction</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Internship Weekly Logbook & Supervisor Assessment Review */}
      {activeInternship && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-5 my-8 max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {activeInternship.studentName} — {activeInternship.hostOrganization}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Industrial Attachment Logbook &amp; Supervisor Assessment
                </p>
              </div>
              <button onClick={() => setActiveInternship(null)} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"><XCircle className="w-5 h-5" /></button>
            </div>

            <div className="space-y-2">
              <div className="font-bold text-slate-800 dark:text-slate-200 uppercase text-[10px] tracking-wider">
                Weekly Logbook Entries ({Array.isArray((activeInternship as any).logbookEntries) ? (activeInternship as any).logbookEntries.length : 0})
              </div>
              {Array.isArray((activeInternship as any).logbookEntries) && (activeInternship as any).logbookEntries.length > 0 ? (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {(activeInternship as any).logbookEntries.map((entry: any) => (
                    <div key={entry.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                        <span>{entry.weekLabel}</span>
                        <span className="text-teal-600 dark:text-teal-400 tabular-nums">{entry.hoursLogged} hrs</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">{entry.activitiesCompleted}</p>
                      {entry.supervisorComment && <p className="text-[11px] text-slate-500">Supervisor: {entry.supervisorComment}</p>}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-slate-500 py-2">No weekly logbook entries submitted yet.</p>
              )}

              <form onSubmit={handleAddLogbookEntry} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="font-bold text-slate-700 dark:text-slate-300">Add Weekly Logbook Entry</div>
                <div className="grid grid-cols-2 gap-2">
                  <input type="text" value={logbookForm.weekLabel} onChange={(e) => setLogbookForm({ ...logbookForm, weekLabel: e.target.value })} placeholder="Week 1" className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
                  <input type="number" min={1} max={80} value={logbookForm.hoursLogged} onChange={(e) => setLogbookForm({ ...logbookForm, hoursLogged: Number(e.target.value) })} placeholder="Hours" className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
                </div>
                <input required type="text" value={logbookForm.activitiesCompleted} onChange={(e) => setLogbookForm({ ...logbookForm, activitiesCompleted: e.target.value })} placeholder="Weekly practical tasks completed..." className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
                <div className="flex justify-end">
                  <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-teal-600 text-white font-bold">Add Logbook Entry</button>
                </div>
              </form>
            </div>

            <form onSubmit={handleReviewInternship} className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 space-y-3">
              <div className="font-bold text-blue-900 dark:text-blue-200 uppercase text-[10px] tracking-wider">
                Supervisor Industrial Assessment Review
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Score (0–100)</label>
                  <input type="number" min={0} max={100} value={reviewForm.assessmentScore} onChange={(e) => setReviewForm({ ...reviewForm, assessmentScore: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Outcome</label>
                  <select value={reviewForm.competencyOutcome} onChange={(e) => setReviewForm({ ...reviewForm, competencyOutcome: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <option value="Distinction">Distinction</option>
                    <option value="Competent">Competent</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Requires Remediation">Requires Remediation</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Status</label>
                  <select value={reviewForm.status} onChange={(e) => setReviewForm({ ...reviewForm, status: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <option value="Active">Active</option>
                    <option value="Completed">Completed</option>
                    <option value="Deferred">Deferred</option>
                  </select>
                </div>
              </div>
              <input type="text" value={reviewForm.supervisorRemarks} onChange={(e) => setReviewForm({ ...reviewForm, supervisorRemarks: e.target.value })} placeholder="Industry / academic supervisor assessment remarks..." className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setActiveInternship(null)} className="px-4 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 font-semibold">Close</button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-blue-600 text-white font-bold">Submit Supervisor Review</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add/Edit Class */}
      {isClassModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Layers className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                {editingClassId ? `Edit ${termsInfo.cohortSingular}` : `Create ${termsInfo.cohortSingular} & Assign Streams`}
              </h2>
              <button
                onClick={() => setIsClassModalOpen(false)}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-1"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveClass} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Title (e.g. {termsInfo.isPrimary ? 'Primary 1' : termsInfo.isHigherEd ? 'Year 1 - Semester 1' : 'Senior 1'})
                </label>
                <input
                  type="text"
                  required
                  placeholder={termsInfo.isPrimary ? 'Primary 1' : termsInfo.isHigherEd ? 'Year 1 Cohort' : 'Senior 1'}
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Code (e.g. {termsInfo.isPrimary ? 'P.1' : termsInfo.isHigherEd ? 'YR1' : 'S.1'})
                </label>
                <input
                  type="text"
                  required
                  placeholder={termsInfo.isPrimary ? 'P.1' : termsInfo.isHigherEd ? 'YR1' : 'S.1'}
                  value={newClassCode}
                  onChange={(e) => setNewClassCode(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Education Level</label>
                <select
                  value={newLevel}
                  onChange={(e) => setNewLevel(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                >
                  {termsInfo.isPrimary && <option value="Primary">Primary / Nursery</option>}
                  {sectorInfo.sector === 'SECONDARY' && (
                    <>
                      <option value="Lower Secondary">Lower Secondary</option>
                      <option value="Upper Secondary">Upper Secondary</option>
                    </>
                  )}
                  {termsInfo.isHigherEd && (
                    <>
                      <option value="Tertiary">Tertiary / University</option>
                      <option value="TVET">TVET / Technical</option>
                    </>
                  )}
                  {!termsInfo.isPrimary && !termsInfo.isHigherEd && sectorInfo.sector !== 'SECONDARY' && (
                    <option value="Primary">Primary</option>
                  )}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Curriculum Framework</label>
                <select
                  value={newCurriculum}
                  onChange={(e) => setNewCurriculum(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="Primary Thematic">Primary Thematic</option>
                  <option value="Ugandan CBC (NCDC)">Ugandan CBC (NCDC)</option>
                  <option value="Ugandan UNEB Traditional">Ugandan UNEB Traditional</option>
                  <option value="Cambridge International">Cambridge International</option>
                  <option value="IB World School">IB World School</option>
                  <option value="Custom Curriculum">Custom Curriculum</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Streams / Groups (Comma separated)</label>
                <input
                  type="text"
                  required
                  placeholder="North, South, East"
                  value={newStreams}
                  onChange={(e) => setNewStreams(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsClassModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold shadow-md shadow-blue-600/30 flex items-center gap-2"
                >
                  {editingClassId ? 'Update' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Department */}
      {isDeptModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Building className="w-5 h-5 text-purple-600 dark:text-purple-400" /> Create Academic Department
              </h2>
              <button
                onClick={() => setIsDeptModalOpen(false)}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-1"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDepartment} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Department Code (e.g. SCI)</label>
                <input
                  type="text"
                  required
                  placeholder="SCI"
                  value={deptCode}
                  onChange={(e) => setDeptCode(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Department Name</label>
                <input
                  type="text"
                  required
                  placeholder="Science Department"
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Head of Department (HOD) Name</label>
                <input
                  type="text"
                  placeholder="e.g. Dr. Nabirye Sarah"
                  value={deptHod}
                  onChange={(e) => setDeptHod(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsDeptModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold shadow-md shadow-purple-600/30 flex items-center gap-2"
                >
                  Save Department
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add House */}
      {isHouseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Home className="w-5 h-5 text-emerald-600 dark:text-emerald-400" /> Register School House
              </h2>
              <button
                onClick={() => setIsHouseModalOpen(false)}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-1"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveHouse} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">House Name (e.g. Mandela House)</label>
                <input
                  type="text"
                  required
                  placeholder="Mandela House"
                  value={houseName}
                  onChange={(e) => setHouseName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">House Color</label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={houseColor}
                    onChange={(e) => setHouseColor(e.target.value)}
                    className="w-10 h-8 rounded bg-transparent border-0 cursor-pointer"
                  />
                  <span className="font-mono text-slate-700 dark:text-slate-300">{houseColor}</span>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Patron / Housemaster Name</label>
                <input
                  type="text"
                  placeholder="e.g. Mr. Okello Patrick"
                  value={housePatron}
                  onChange={(e) => setHousePatron(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsHouseModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold shadow-md shadow-emerald-600/30 flex items-center gap-2"
                >
                  Save House
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Club */}
      {isClubModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-cyan-600 dark:text-cyan-400" /> Register Co-Curricular Club
              </h2>
              <button
                onClick={() => setIsClubModalOpen(false)}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-1"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveClub} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Club Name (e.g. Robotics Club)</label>
                <input
                  type="text"
                  required
                  placeholder="Robotics & Coding Club"
                  value={clubName}
                  onChange={(e) => setClubName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Category</label>
                <select
                  value={clubCategory}
                  onChange={(e) => setClubCategory(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="Academic">Academic</option>
                  <option value="Sports">Sports</option>
                  <option value="Social & Leadership">Social & Leadership</option>
                  <option value="Arts & Culture">Arts & Culture</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Patron Teacher Name</label>
                <input
                  type="text"
                  placeholder="e.g. Ssemwogerere David"
                  value={clubPatron}
                  onChange={(e) => setClubPatron(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsClubModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold shadow-md shadow-cyan-600/30 flex items-center gap-2"
                >
                  Save Club
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
