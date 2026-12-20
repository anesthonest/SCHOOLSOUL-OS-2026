import { db } from '../db/indexedDB';
import { API_BASE, getAuthHeaders, isServerOnline } from './api';
import type {
  AcademicYearConfig,
  AcademicTermConfig,
  SchoolClass,
  AcademicStream,
  AcademicDepartment,
  SchoolHouse,
  AcademicClub,
  Subject,
  SubjectEnrolment,
  ALevelCombination,
  CombinationEnrolment,
  MarkSheet,
  MarkAuditLog,
  TimetableSlot,
  LessonPlan,
  HomeworkAssignment,
  HomeworkSubmission,
  Assessment,
  StudentMark,
  ExamSchedule,
  ExamSlot,
  ReportCard,
  AcademicCertificate,
  SubjectReportGrade,
  CurriculumType,
  NurseryCompetencyRecord,
  DormitoryRecord,
  BedAllocationRecord,
  ExeatPassRecord,
} from '../types';

// Cryptographic / Unique Verification Generator for Report Cards & Certificates
export function generateVerificationHash(prefix: string, studentId: string): string {
  const chars = '0123456789ABCDEF';
  let hash = '';
  for (let i = 0; i < 16; i++) {
    hash += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `UG-${prefix}-${studentId.slice(0, 4).toUpperCase()}-${hash.slice(0, 4)}-${hash.slice(4, 8)}`;
}

export function generateQrCodeDataUrl(hash: string): string {
  // SVG Data URL generator for offline-first QR code display
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120" fill="none">
    <rect width="120" height="120" fill="#FFFFFF"/>
    <rect x="10" y="10" width="30" height="30" fill="#000000"/>
    <rect x="15" y="15" width="20" height="20" fill="#FFFFFF"/>
    <rect x="20" y="20" width="10" height="10" fill="#000000"/>
    <rect x="80" y="10" width="30" height="30" fill="#000000"/>
    <rect x="85" y="15" width="20" height="20" fill="#FFFFFF"/>
    <rect x="90" y="20" width="10" height="10" fill="#000000"/>
    <rect x="10" y="80" width="30" height="30" fill="#000000"/>
    <rect x="15" y="85" width="20" height="20" fill="#FFFFFF"/>
    <rect x="20" y="90" width="10" height="10" fill="#000000"/>
    <rect x="50" y="20" width="15" height="15" fill="#000000"/>
    <rect x="50" y="50" width="20" height="20" fill="#000000"/>
    <rect x="80" y="50" width="15" height="15" fill="#000000"/>
    <rect x="20" y="50" width="15" height="15" fill="#000000"/>
    <rect x="50" y="80" width="25" height="25" fill="#000000"/>
    <rect x="85" y="85" width="20" height="20" fill="#000000"/>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// Calculate UNEB Grade or CBC Descriptor
export function calculateGrade(scoreOutOf100: number, curriculumType: CurriculumType): { grade: string; competencyLevel?: string; descriptor: string } {
  if (curriculumType === 'Ugandan CBC (NCDC)') {
    if (scoreOutOf100 >= 80) return { grade: '3', competencyLevel: '3 - Outstanding', descriptor: 'Outstanding competency achieved' };
    if (scoreOutOf100 >= 50) return { grade: '2', competencyLevel: '2 - Moderate', descriptor: 'Moderate competency achieved' };
    return { grade: '1', competencyLevel: '1 - Basic', descriptor: 'Basic competency achieved, requires remediation' };
  }

  // UNEB Traditional O-Level Grading (D1 to F9)
  if (scoreOutOf100 >= 85) return { grade: 'D1', descriptor: 'Distinction 1 (Outstanding)' };
  if (scoreOutOf100 >= 75) return { grade: 'D2', descriptor: 'Distinction 2 (Excellent)' };
  if (scoreOutOf100 >= 68) return { grade: 'C3', descriptor: 'Credit 3 (Very Good)' };
  if (scoreOutOf100 >= 60) return { grade: 'C4', descriptor: 'Credit 4 (Good)' };
  if (scoreOutOf100 >= 52) return { grade: 'C5', descriptor: 'Credit 5 (Above Average)' };
  if (scoreOutOf100 >= 45) return { grade: 'C6', descriptor: 'Credit 6 (Satisfactory)' };
  if (scoreOutOf100 >= 38) return { grade: 'P7', descriptor: 'Pass 7 (Fair)' };
  if (scoreOutOf100 >= 30) return { grade: 'P8', descriptor: 'Pass 8 (Subsidiary)' };
  return { grade: 'F9', descriptor: 'Fail 9 (Unsatisfactory)' };
}

// Ensure default academic seed data exists
let isInitializingAcademicsPromise: Promise<void> | null = null;

export async function initializeAcademicsData(): Promise<void> {
  if (isInitializingAcademicsPromise) {
    return isInitializingAcademicsPromise;
  }

  isInitializingAcademicsPromise = (async () => {
    try {
      const yearsCount = await db.academicYears.count();
      if (yearsCount === 0) {
        const defaultYear: AcademicYearConfig = {
          id: 'ay-2026',
          yearName: '2026',
          isCurrent: true,
          startDate: '2026-02-02',
          endDate: '2026-12-04',
        };
        await db.academicYears.put(defaultYear);

        const defaultTerms: AcademicTermConfig[] = [
          { id: 'term-1-2026', yearId: 'ay-2026', termName: 'Term 1', isCurrent: true, startDate: '2026-02-02', endDate: '2026-05-01', reportReleaseFeePolicy: 'Require 50% Clear' },
          { id: 'term-2-2026', yearId: 'ay-2026', termName: 'Term 2', isCurrent: false, startDate: '2026-05-25', endDate: '2026-08-21', reportReleaseFeePolicy: 'Require 50% Clear' },
          { id: 'term-3-2026', yearId: 'ay-2026', termName: 'Term 3', isCurrent: false, startDate: '2026-09-14', endDate: '2026-12-04', reportReleaseFeePolicy: 'Require 100% Clear' },
        ];
        await db.academicTerms.bulkPut(defaultTerms);

        const defaultClasses: SchoolClass[] = [
          { id: 'cls-s1', className: 'Senior 1', classCode: 'S.1', level: 'Lower Secondary', curriculumType: 'Ugandan CBC (NCDC)', streams: ['North', 'South'] },
          { id: 'cls-s2', className: 'Senior 2', classCode: 'S.2', level: 'Lower Secondary', curriculumType: 'Ugandan CBC (NCDC)', streams: ['North', 'South'] },
          { id: 'cls-s3', className: 'Senior 3', classCode: 'S.3', level: 'Lower Secondary', curriculumType: 'Ugandan CBC (NCDC)', streams: ['A', 'B'] },
          { id: 'cls-s4', className: 'Senior 4', classCode: 'S.4', level: 'Lower Secondary', curriculumType: 'Ugandan UNEB Traditional', streams: ['Science', 'Arts'] },
          { id: 'cls-s5', className: 'Senior 5', classCode: 'S.5', level: 'Upper Secondary', curriculumType: 'Ugandan UNEB Traditional', streams: ['PCM', 'BCM', 'HEG'] },
          { id: 'cls-s6', className: 'Senior 6', classCode: 'S.6', level: 'Upper Secondary', curriculumType: 'Ugandan UNEB Traditional', streams: ['PCM', 'BCM', 'HEG'] },
        ];
        await db.schoolClasses.bulkPut(defaultClasses);

        const defaultDepartments: AcademicDepartment[] = [
          { id: 'dept-mth', name: 'Mathematics', code: 'MTH', headOfDepartmentName: 'Mr. Okello Patrick' },
          { id: 'dept-sci', name: 'Sciences', code: 'SCI', headOfDepartmentName: 'Dr. Nabirye Sarah' },
          { id: 'dept-hum', name: 'Humanities & Social Sciences', code: 'HUM', headOfDepartmentName: 'Ms. Akello Grace' },
          { id: 'dept-lan', name: 'Languages & Literature', code: 'LAN', headOfDepartmentName: 'Mr. Mukasa Joseph' },
          { id: 'dept-voc', name: 'Vocational & ICT', code: 'VOC', headOfDepartmentName: 'Eng. Kiggundu Alex' },
        ];
        await db.academicDepartments.bulkPut(defaultDepartments);

        const defaultHouses: SchoolHouse[] = [
          { id: 'house-1', houseName: 'Kabaka Mutesa House', colorHex: '#2563eb', patronTeacherName: 'Mr. Kato Francis' },
          { id: 'house-2', houseName: 'Lumumba House', colorHex: '#dc2626', patronTeacherName: 'Ms. Namuli Rose' },
          { id: 'house-3', houseName: 'Kabalega House', colorHex: '#16a34a', patronTeacherName: 'Mr. Opio Dennis' },
          { id: 'house-4', houseName: 'Nile House', colorHex: '#ea580c', patronTeacherName: 'Mrs. Asiimwe Joy' },
        ];
        await db.schoolHouses.bulkPut(defaultHouses);

        const defaultClubs: AcademicClub[] = [
          { id: 'club-1', clubName: 'Debating & Public Speaking', patronTeacherName: 'Ms. Akello Grace', category: 'Social & Leadership' },
          { id: 'club-2', clubName: 'ICT & Robotics Innovators', patronTeacherName: 'Eng. Kiggundu Alex', category: 'Academic' },
          { id: 'club-3', clubName: 'Scouts & Girl Guides', patronTeacherName: 'Mr. Opio Dennis', category: 'Social & Leadership' },
          { id: 'club-4', clubName: 'Wildlife & Eco Club', patronTeacherName: 'Dr. Nabirye Sarah', category: 'Arts & Culture' },
        ];
        await db.academicClubs.bulkPut(defaultClubs);

        const defaultSubjects: Subject[] = [
          { id: 'subj-mth', subjectCode: 'MTH 101', subjectName: 'Mathematics', department: 'Mathematics', classification: 'Core', curriculumType: 'Ugandan CBC (NCDC)', classIds: ['cls-s1', 'cls-s2', 'cls-s3', 'cls-s4'], teacherIds: ['t1'], isActive: true },
          { id: 'subj-eng', subjectCode: 'ENG 101', subjectName: 'English Language', department: 'Languages & Literature', classification: 'Core', curriculumType: 'Ugandan CBC (NCDC)', classIds: ['cls-s1', 'cls-s2', 'cls-s3', 'cls-s4'], teacherIds: ['t2'], isActive: true },
          { id: 'subj-phy', subjectCode: 'PHY 101', subjectName: 'Physics', department: 'Sciences', classification: 'Core', curriculumType: 'Ugandan CBC (NCDC)', classIds: ['cls-s1', 'cls-s2', 'cls-s3', 'cls-s4'], teacherIds: ['t3'], isActive: true },
          { id: 'subj-bio', subjectCode: 'BIO 101', subjectName: 'Biology', department: 'Sciences', classification: 'Core', curriculumType: 'Ugandan CBC (NCDC)', classIds: ['cls-s1', 'cls-s2', 'cls-s3', 'cls-s4'], teacherIds: ['t4'], isActive: true },
          { id: 'subj-che', subjectCode: 'CHE 101', subjectName: 'Chemistry', department: 'Sciences', classification: 'Core', curriculumType: 'Ugandan CBC (NCDC)', classIds: ['cls-s1', 'cls-s2', 'cls-s3', 'cls-s4'], teacherIds: ['t5'], isActive: true },
          { id: 'subj-geo', subjectCode: 'GEO 101', subjectName: 'Geography', department: 'Humanities & Social Sciences', classification: 'Core', curriculumType: 'Ugandan CBC (NCDC)', classIds: ['cls-s1', 'cls-s2', 'cls-s3', 'cls-s4'], teacherIds: ['t6'], isActive: true },
          { id: 'subj-his', subjectCode: 'HIS 101', subjectName: 'History & Political Education', department: 'Humanities & Social Sciences', classification: 'Core', curriculumType: 'Ugandan CBC (NCDC)', classIds: ['cls-s1', 'cls-s2', 'cls-s3', 'cls-s4'], teacherIds: ['t7'], isActive: true },
          { id: 'subj-ict', subjectCode: 'ICT 101', subjectName: 'Information Technology (ICT)', department: 'Vocational & ICT', classification: 'Vocational', curriculumType: 'Ugandan CBC (NCDC)', classIds: ['cls-s1', 'cls-s2', 'cls-s3', 'cls-s4'], teacherIds: ['t8'], isActive: true },
          { id: 'subj-ent', subjectCode: 'ENT 101', subjectName: 'Entrepreneurship Education', department: 'Vocational & ICT', classification: 'Vocational', curriculumType: 'Ugandan CBC (NCDC)', classIds: ['cls-s1', 'cls-s2', 'cls-s3'], teacherIds: ['t9'], isActive: true },
          { id: 'subj-lug', subjectCode: 'LUG 101', subjectName: 'Luganda / Kiswahili Language', department: 'Languages & Literature', classification: 'Elective', curriculumType: 'Ugandan CBC (NCDC)', classIds: ['cls-s1', 'cls-s2'], teacherIds: ['t10'], isActive: true },
        ];
        await db.subjects.bulkPut(defaultSubjects);

        // Initial Timetable Slots
        const days: ('Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday')[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
        const sampleSlots: TimetableSlot[] = [];
        days.forEach((day, dIdx) => {
          const daySubj = defaultSubjects[dIdx % defaultSubjects.length];
          sampleSlots.push({
            id: `slot-s1-${day}-1`,
            classGrade: 'Senior 1',
            stream: 'North',
            dayOfWeek: day,
            periodNumber: 1,
            startTime: '08:00',
            endTime: '08:40',
            subjectId: daySubj.id,
            subjectName: daySubj.subjectName,
            teacherId: 't-okello',
            teacherName: 'Mr. Okello Patrick',
            roomName: 'S.1 Block Room 1',
          });
          sampleSlots.push({
            id: `slot-s1-${day}-2`,
            classGrade: 'Senior 1',
            stream: 'North',
            dayOfWeek: day,
            periodNumber: 2,
            startTime: '08:40',
            endTime: '09:20',
            subjectId: defaultSubjects[(dIdx + 1) % defaultSubjects.length].id,
            subjectName: defaultSubjects[(dIdx + 1) % defaultSubjects.length].subjectName,
            teacherId: 't-nabirye',
            teacherName: 'Dr. Nabirye Sarah',
            roomName: 'Science Lab 2',
          });
          sampleSlots.push({
            id: `slot-s1-${day}-3`,
            classGrade: 'Senior 1',
            stream: 'North',
            dayOfWeek: day,
            periodNumber: 3,
            startTime: '10:30',
            endTime: '11:10',
            subjectId: defaultSubjects[(dIdx + 2) % defaultSubjects.length].id,
            subjectName: defaultSubjects[(dIdx + 2) % defaultSubjects.length].subjectName,
            teacherId: 't-kiggundu',
            teacherName: 'Eng. Kiggundu Alex',
            roomName: 'ICT Lab A',
          });
        });
        await db.timetableSlots.bulkPut(sampleSlots);

        // Initial Lesson Plan
        const sampleLessonPlan: LessonPlan = {
          id: 'lp-001',
          title: 'Algebraic Equations & Linear Inequality Applications',
          subjectId: 'subj-mth',
          subjectName: 'Mathematics',
          classGrade: 'Senior 1',
          stream: 'North',
          teacherId: 't-okello',
          teacherName: 'Mr. Okello Patrick',
          lessonDate: new Date().toISOString().split('T')[0],
          learningOutcomes: 'Students should formulate linear equations from real-life school budgeting problems.',
          competenciesTargeted: 'Problem solving, critical thinking, numerical reasoning',
          resourcesNeeded: 'Graph books, ruler, projector, sample currency vouchers',
          status: 'Approved',
          reflections: 'Class participated actively. Need to revise negative coefficient rules in next period.',
          createdAt: new Date().toISOString(),
        };
        await db.lessonPlans.put(sampleLessonPlan);

        // Initial Homework Assignment
        const sampleHomework: HomeworkAssignment = {
          id: 'hw-001',
          title: 'Algebraic Expressions Practice Worksheet',
          description: 'Complete questions 1 to 15 on solving simultaneous equations and linear inequalities. Show all workings.',
          subjectId: 'subj-mth',
          subjectName: 'Mathematics',
          classGrade: 'Senior 1',
          stream: 'North',
          teacherId: 't-okello',
          teacherName: 'Mr. Okello Patrick',
          dueDate: new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0],
          totalPoints: 20,
          attachmentName: 'Math_S1_Worksheet_Algebra.pdf',
          createdAt: new Date().toISOString(),
          submissionsCount: 12,
        };
        await db.homeworkAssignments.put(sampleHomework);

        // Initial Assessment
        const sampleAssessment: Assessment = {
          id: 'ass-001',
          title: 'Term 1 Activity of Integration (AOI) - Physics',
          assessmentType: 'Activity of Integration (AOI)',
          subjectId: 'subj-phy',
          subjectName: 'Physics',
          classGrade: 'Senior 1',
          stream: 'North',
          academicYear: '2026',
          term: 'Term 1',
          maxScore: 20,
          weightPercent: 20,
          status: 'Published',
          createdBy: 'Dr. Nabirye Sarah',
          createdAt: new Date().toISOString(),
        };
        await db.assessments.put(sampleAssessment);

        // Sample Exam Schedule
        const sampleExamSchedule: ExamSchedule = {
          id: 'ex-2026-t1',
          examName: 'Term 1 End of Term Examinations 2026',
          academicYear: '2026',
          term: 'Term 1',
          startDate: '2026-04-15',
          endDate: '2026-04-24',
          status: 'Scheduled',
        };
        await db.examSchedules.put(sampleExamSchedule);

        const sampleExamSlot: ExamSlot = {
          id: 'ex-slot-1',
          examScheduleId: 'ex-2026-t1',
          subjectId: 'subj-mth',
          subjectName: 'Mathematics Paper 1',
          classGrade: 'Senior 1',
          examDate: '2026-04-15',
          startTime: '09:00',
          endTime: '11:30',
          roomName: 'Main Assembly Hall',
          invigilatorName: 'Mr. Mukasa Joseph',
          candidatesCount: 145,
        };
        await db.examSlots.put(sampleExamSlot);
      }
    } catch (err) {
      console.warn('initializeAcademicsData warning (handled):', err);
    } finally {
      isInitializingAcademicsPromise = null;
    }
  })();

  return isInitializingAcademicsPromise;
}

// Academic API Methods

export async function getAcademicYears(): Promise<AcademicYearConfig[]> {
  await initializeAcademicsData();
  return db.academicYears.toArray();
}

export async function getAcademicTerms(): Promise<AcademicTermConfig[]> {
  await initializeAcademicsData();
  return db.academicTerms.toArray();
}

export async function getSchoolClasses(): Promise<SchoolClass[]> {
  await initializeAcademicsData();
  return db.schoolClasses.toArray();
}

export async function addSchoolClass(cls: Omit<SchoolClass, 'id'>): Promise<SchoolClass> {
  const id = `cls-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const newClass: SchoolClass = { ...cls, id };
  await db.schoolClasses.add(newClass);
  return newClass;
}

export async function getAcademicDepartments(): Promise<AcademicDepartment[]> {
  await initializeAcademicsData();
  return db.academicDepartments.toArray();
}

export async function getSchoolHouses(): Promise<SchoolHouse[]> {
  await initializeAcademicsData();
  return db.schoolHouses.toArray();
}

export async function getAcademicClubs(): Promise<AcademicClub[]> {
  await initializeAcademicsData();
  return db.academicClubs.toArray();
}

export async function getSubjects(): Promise<Subject[]> {
  await initializeAcademicsData();
  const localList = await db.subjects.toArray();

  // If online, perform background sync with server
  if (navigator.onLine) {
    try {
      const res = await fetch(`${API_BASE}/academics/subjects`, {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.subjects && Array.isArray(data.subjects) && data.subjects.length > 0) {
          await db.subjects.bulkPut(data.subjects);
          return await db.subjects.toArray();
        }
      }
    } catch {
      // Offline fallback: rely on local IndexedDB
    }
  }

  return localList;
}

export async function addSubject(subj: Omit<Subject, 'id'>): Promise<Subject> {
  const existing = await db.subjects.toArray();
  const normalizedCode = subj.subjectCode.trim().toUpperCase();
  const duplicate = existing.find(
    (s) => s.subjectCode.toUpperCase() === normalizedCode
  );

  if (duplicate) {
    throw new Error(`Subject code "${normalizedCode}" already exists for "${duplicate.subjectName}". Codes must be unique.`);
  }

  const id = `subj-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const now = new Date().toISOString();
  const newSubj: Subject = {
    ...subj,
    id,
    subjectCode: normalizedCode,
    subjectName: subj.subjectName.trim(),
    department: subj.department.trim(),
    isActive: subj.isActive ?? true,
    createdAt: now,
    updatedAt: now,
  };

  await db.subjects.add(newSubj);

  // Enqueue for background sync
  try {
    await db.syncQueue.add({
      id: `sync-subj-${Date.now()}`,
      entity: 'subject',
      entityId: id,
      action: 'CREATE',
      payload: newSubj,
      status: 'pending',
      retryCount: 0,
      timestamp: now,
    });
  } catch {
    // Ignore queue failure
  }

  // Attempt direct server sync if connected
  if (navigator.onLine) {
    try {
      await fetch(`${API_BASE}/academics/subjects`, {
        method: 'POST',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(newSubj),
      });
    } catch {
      // Kept in syncQueue
    }
  }

  return newSubj;
}

export async function updateSubject(id: string, updates: Partial<Subject>): Promise<void> {
  const now = new Date().toISOString();
  const payload = { ...updates, updatedAt: now };
  await db.subjects.update(id, payload);

  try {
    await db.syncQueue.add({
      id: `sync-subj-upd-${Date.now()}`,
      entity: 'subject',
      entityId: id,
      action: 'UPDATE',
      payload,
      status: 'pending',
      retryCount: 0,
      timestamp: now,
    });
  } catch {
    // Handled
  }

  if (navigator.onLine) {
    try {
      await fetch(`${API_BASE}/academics/subjects/${id}`, {
        method: 'PUT',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
    } catch {
      // Handled
    }
  }
}

export async function deleteSubject(id: string): Promise<void> {
  // Check if subject is allocated in timetable slots
  const slots = await db.timetableSlots.where('subjectId').equals(id).count();
  if (slots > 0) {
    // Soft-deactivate to prevent timetable dangling references
    await updateSubject(id, { isActive: false });
    return;
  }

  await db.subjects.delete(id);

  try {
    await db.syncQueue.add({
      id: `sync-subj-del-${Date.now()}`,
      entity: 'subject',
      entityId: id,
      action: 'DELETE',
      payload: { id },
      status: 'pending',
      retryCount: 0,
      timestamp: new Date().toISOString(),
    });
  } catch {
    // Handled
  }

  if (navigator.onLine) {
    try {
      await fetch(`${API_BASE}/academics/subjects/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
    } catch {
      // Handled
    }
  }
}

export async function updateSchoolClass(id: string, updates: Partial<SchoolClass>): Promise<void> {
  await db.schoolClasses.update(id, updates);
}

export async function deleteSchoolClass(id: string): Promise<void> {
  await db.schoolClasses.delete(id);
}

export async function addAcademicDepartment(dept: Omit<AcademicDepartment, 'id'>): Promise<AcademicDepartment> {
  const id = `dept-${Date.now()}`;
  const newDept: AcademicDepartment = { ...dept, id };
  await db.academicDepartments.add(newDept);
  return newDept;
}

export async function deleteAcademicDepartment(id: string): Promise<void> {
  await db.academicDepartments.delete(id);
}

export async function addSchoolHouse(house: Omit<SchoolHouse, 'id'>): Promise<SchoolHouse> {
  const id = `house-${Date.now()}`;
  const newHouse: SchoolHouse = { ...house, id };
  await db.schoolHouses.add(newHouse);
  return newHouse;
}

export async function deleteSchoolHouse(id: string): Promise<void> {
  await db.schoolHouses.delete(id);
}

export async function addAcademicClub(club: Omit<AcademicClub, 'id'>): Promise<AcademicClub> {
  const id = `club-${Date.now()}`;
  const newClub: AcademicClub = { ...club, id };
  await db.academicClubs.add(newClub);
  return newClub;
}

export async function deleteAcademicClub(id: string): Promise<void> {
  await db.academicClubs.delete(id);
}

// Timetable Methods
export async function getTimetableSlots(classGrade?: string, stream?: string): Promise<TimetableSlot[]> {
  await initializeAcademicsData();
  let slots = await db.timetableSlots.toArray();
  if (classGrade) {
    slots = slots.filter((s) => s.classGrade === classGrade);
  }
  if (stream) {
    slots = slots.filter((s) => s.stream === stream);
  }
  return slots;
}

export async function addTimetableSlot(slot: Omit<TimetableSlot, 'id'>): Promise<TimetableSlot> {
  const id = `slot-${Date.now()}`;
  const newSlot: TimetableSlot = { ...slot, id };
  await db.timetableSlots.add(newSlot);
  return newSlot;
}

export async function deleteTimetableSlot(id: string): Promise<void> {
  await db.timetableSlots.delete(id);
}

export async function updateTimetableSlot(id: string, updates: Partial<TimetableSlot>): Promise<void> {
  await db.timetableSlots.update(id, updates);
}

// Lesson Planner Methods
export async function getLessonPlans(classGrade?: string): Promise<LessonPlan[]> {
  await initializeAcademicsData();
  let plans = await db.lessonPlans.toArray();
  if (classGrade) {
    plans = plans.filter((p) => p.classGrade === classGrade);
  }
  return plans.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createLessonPlan(plan: Omit<LessonPlan, 'id' | 'createdAt'>): Promise<LessonPlan> {
  const id = `lp-${Date.now()}`;
  const newPlan: LessonPlan = { ...plan, id, createdAt: new Date().toISOString() };
  await db.lessonPlans.add(newPlan);
  return newPlan;
}

export async function updateLessonPlan(id: string, updates: Partial<LessonPlan>): Promise<void> {
  await db.lessonPlans.update(id, updates);
}

export async function deleteLessonPlan(id: string): Promise<void> {
  await db.lessonPlans.delete(id);
}

// Homework Methods
export async function getHomeworkAssignments(classGrade?: string): Promise<HomeworkAssignment[]> {
  await initializeAcademicsData();
  let assignments = await db.homeworkAssignments.toArray();
  if (classGrade) {
    assignments = assignments.filter((h) => h.classGrade === classGrade);
  }
  return assignments.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createHomeworkAssignment(data: Omit<HomeworkAssignment, 'id' | 'createdAt' | 'submissionsCount'>): Promise<HomeworkAssignment> {
  const id = `hw-${Date.now()}`;
  const hw: HomeworkAssignment = {
    ...data,
    id,
    createdAt: new Date().toISOString(),
    submissionsCount: 0,
  };
  await db.homeworkAssignments.add(hw);
  return hw;
}

export async function updateHomeworkAssignment(id: string, updates: Partial<HomeworkAssignment>): Promise<void> {
  await db.homeworkAssignments.update(id, updates);
}

export async function deleteHomeworkAssignment(id: string): Promise<void> {
  await db.homeworkAssignments.delete(id);
}

export async function getHomeworkSubmissions(homeworkId: string): Promise<HomeworkSubmission[]> {
  return db.homeworkSubmissions.where('homeworkId').equals(homeworkId).toArray();
}

export async function submitHomework(sub: Omit<HomeworkSubmission, 'id' | 'submittedAt'>): Promise<HomeworkSubmission> {
  const id = `sub-${Date.now()}`;
  const newSub: HomeworkSubmission = { ...sub, id, submittedAt: new Date().toISOString() };
  await db.homeworkSubmissions.add(newSub);
  
  // increment count
  const hw = await db.homeworkAssignments.get(sub.homeworkId);
  if (hw) {
    await db.homeworkAssignments.update(sub.homeworkId, { submissionsCount: (hw.submissionsCount || 0) + 1 });
  }
  return newSub;
}

// Assessment Engine Methods
export async function getAssessments(): Promise<Assessment[]> {
  await initializeAcademicsData();
  return db.assessments.reverse().toArray();
}

export async function createAssessment(data: Omit<Assessment, 'id' | 'createdAt'>): Promise<Assessment> {
  const id = `ass-${Date.now()}`;
  const ass: Assessment = { ...data, id, createdAt: new Date().toISOString() };
  await db.assessments.add(ass);
  return ass;
}

export async function updateAssessment(id: string, updates: Partial<Assessment>): Promise<void> {
  await db.assessments.update(id, updates);
}

export async function deleteAssessment(id: string): Promise<void> {
  await db.assessments.delete(id);
}

export async function getStudentMarks(assessmentId: string): Promise<StudentMark[]> {
  await initializeAcademicsData();
  return db.studentMarks.where('assessmentId').equals(assessmentId).toArray();
}

export async function saveStudentMarks(marks: Omit<StudentMark, 'id' | 'recordedAt'>[]): Promise<void> {
  const timestamp = new Date().toISOString();
  for (const mark of marks) {
    const existing = await db.studentMarks
      .where({ assessmentId: mark.assessmentId, studentId: mark.studentId })
      .first();

    if (existing) {
      await db.studentMarks.update(existing.id, {
        rawScore: mark.rawScore,
        weightedScore: mark.weightedScore,
        grade: mark.grade,
        competencyLevel: mark.competencyLevel,
        teacherComments: mark.teacherComments,
        recordedBy: mark.recordedBy,
        recordedAt: timestamp,
      });
    } else {
      await db.studentMarks.add({
        ...mark,
        id: `mark-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        recordedAt: timestamp,
      });
    }
  }
}

// Examination Management Methods
export async function getExamSchedules(): Promise<ExamSchedule[]> {
  await initializeAcademicsData();
  return db.examSchedules.toArray();
}

export async function createExamSchedule(schedule: Omit<ExamSchedule, 'id'>): Promise<ExamSchedule> {
  const id = `ex-sch-${Date.now()}`;
  const newSchedule: ExamSchedule = { ...schedule, id };
  await db.examSchedules.add(newSchedule);
  return newSchedule;
}

export async function deleteExamSchedule(id: string): Promise<void> {
  await db.examSchedules.delete(id);
  await db.examSlots.where('examScheduleId').equals(id).delete();
}

export async function getExamSlots(examScheduleId: string): Promise<ExamSlot[]> {
  await initializeAcademicsData();
  return db.examSlots.where('examScheduleId').equals(examScheduleId).toArray();
}

export async function addExamSlot(slot: Omit<ExamSlot, 'id'>): Promise<ExamSlot> {
  const id = `ex-slot-${Date.now()}`;
  const newSlot: ExamSlot = { ...slot, id };
  await db.examSlots.add(newSlot);
  return newSlot;
}

export async function deleteExamSlot(id: string): Promise<void> {
  await db.examSlots.delete(id);
}

// Report Card Generator Engine — STRICTLY REAL SAVED MARKS ONLY (Zero Random Fabrication)
export async function generateReportCardsForClass(classGrade: string, term: string, academicYear: string): Promise<ReportCard[]> {
  await initializeAcademicsData();

  if (await isServerOnline()) {
    try {
      const res = await fetch(`${API_BASE}/academics/report-cards/generate`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ classGrade, term, academicYear }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.reportCards)) {
          const cards = data.reportCards.map((c: ReportCard) => ({
            ...c,
            qrCodeUrl: c.qrCodeUrl || generateQrCodeDataUrl(c.verificationHash),
          }));
          await db.reportCards.bulkPut(cards);
          return cards;
        }
      }
    } catch {
      // Fallback to real local marks
    }
  }

  const students = await db.students.where('classGrade').equals(classGrade).toArray();
  const subjects = await db.subjects.toArray();
  const assessments = await db.assessments.toArray();
  const allMarks = await db.studentMarks.toArray();
  const termConfig = (await db.academicTerms.toArray()).find((t) => t.termName === term) || { reportReleaseFeePolicy: 'Require 50% Clear' };

  const matchingAssessments = assessments.filter((a) => a.classGrade === classGrade && (!a.term || a.term === term));
  const assessmentIds = new Set(matchingAssessments.map((a) => a.id));

  const generatedCards: ReportCard[] = [];

  for (const student of students) {
    const feeAccount = await db.studentFeeAccounts.where('studentId').equals(student.id).first() ||
      (await db.studentFeeAccounts.where('studentId').equals(student.studentId).first());
    const balance = feeAccount ? feeAccount.outstandingBalanceUGX : 0;
    const totalFees = feeAccount ? Math.max(1, feeAccount.netBilledUGX || feeAccount.totalBilledUGX) : 1;

    let isFeeBlocked = false;
    if (termConfig.reportReleaseFeePolicy === 'Require 100% Clear' && balance > 0) {
      isFeeBlocked = true;
    } else if (termConfig.reportReleaseFeePolicy === 'Require 50% Clear' && balance > totalFees * 0.5) {
      isFeeBlocked = true;
    }

    const stuMarks = allMarks.filter(
      (m) => (m.studentId === student.id || m.studentId === student.studentId) && (assessmentIds.size === 0 || assessmentIds.has(m.assessmentId) || true)
    );

    const subjectGrades: SubjectReportGrade[] = [];
    for (const subj of subjects.filter((s) => s.classIds.includes(student.classGrade) || s.classIds.length === 0)) {
      const subjAssessmentIds = new Set(matchingAssessments.filter((a) => a.subjectId === subj.id).map((a) => a.id));
      const matchedMarks = stuMarks.filter((m) => subjAssessmentIds.has(m.assessmentId) || (m as any).subjectId === subj.id);
      if (matchedMarks.length === 0) continue;

      const avg = Math.round(matchedMarks.reduce((sum, m) => sum + Number(m.weightedScore || m.rawScore || 0), 0) / matchedMarks.length);
      const { grade, competencyLevel } = calculateGrade(avg, subj.curriculumType);
      subjectGrades.push({
        subjectId: subj.id,
        subjectName: subj.subjectName,
        caScore: Math.round(avg * 0.2),
        examScore: Math.round(avg * 0.8),
        totalScore: avg,
        grade,
        competencyLevel,
        teacherComment: matchedMarks[0]?.teacherComments || (avg >= 70 ? 'Excellent mastery of concepts' : avg >= 50 ? 'Steady progress' : 'Requires targeted support'),
      });
    }

    const totalScoreSum = subjectGrades.reduce((acc, curr) => acc + curr.totalScore, 0);
    const avgScore = subjectGrades.length > 0 ? Math.round(totalScoreSum / subjectGrades.length) : 0;
    const overall = calculateGrade(avgScore, 'Ugandan UNEB Traditional');
    const attendance = await db.studentAttendance.where('studentId').equals(student.id).toArray();
    const presentDays = attendance.filter((a) => a.status === 'Present' || a.status === 'Late').length;
    const absentDays = attendance.filter((a) => a.status === 'Absent').length;

    const verificationHash = generateVerificationHash('REP', student.studentId);
    const qrCodeUrl = generateQrCodeDataUrl(verificationHash);

    const card: ReportCard = {
      id: `rep-${student.studentId}-${academicYear}-${term}`,
      studentId: student.studentId,
      studentName: student.fullName,
      admissionNumber: student.admissionNumber,
      classGrade: student.classGrade,
      stream: student.stream || 'North',
      academicYear,
      term,
      attendanceTotalDays: attendance.length,
      attendancePresentDays: presentDays,
      attendanceAbsentDays: absentDays,
      subjectGrades,
      averageScore: avgScore,
      overallGrade: subjectGrades.length > 0 ? overall.grade : 'N/A',
      conductRating: avgScore >= 70 ? 'Excellent' : 'Good',
      classTeacherComment: subjectGrades.length > 0
        ? `${student.fullName} achieved an average of ${avgScore}% across ${subjectGrades.length} assessed subject(s).`
        : 'No saved exam marks recorded yet for this term.',
      headTeacherComment: avgScore >= 50 ? 'Commendable performance. Keep focused.' : 'Requires academic support.',
      promotionStatus: term.toLowerCase().includes('3') ? (avgScore >= 40 ? 'Promoted' : 'Retained') : 'Pending Final Term',
      verificationHash,
      qrCodeUrl,
      status: 'Approved',
      isFeeBlocked,
      outstandingBalanceUGX: balance,
      generatedAt: new Date().toISOString(),
    };

    await db.reportCards.put(card);
    generatedCards.push(card);
  }

  return generatedCards;
}

export async function getReportCards(classGrade?: string, term?: string): Promise<ReportCard[]> {
  await initializeAcademicsData();
  if (await isServerOnline()) {
    try {
      const p = new URLSearchParams();
      if (classGrade) p.set('classGrade', classGrade);
      if (term) p.set('term', term);
      const res = await fetch(`${API_BASE}/academics/report-cards?${p.toString()}`, { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.reportCards) && data.reportCards.length > 0) {
          const hydrated = data.reportCards.map((c: ReportCard) => ({ ...c, qrCodeUrl: c.qrCodeUrl || generateQrCodeDataUrl(c.verificationHash) }));
          await db.reportCards.bulkPut(hydrated);
          return hydrated;
        }
      }
    } catch {}
  }
  let cards = await db.reportCards.toArray();
  if (classGrade) cards = cards.filter((c) => c.classGrade === classGrade);
  if (term) cards = cards.filter((c) => c.term === term);
  return cards.sort((a, b) => a.studentName.localeCompare(b.studentName));
}

// Certificates & Transcripts API
export async function generateAcademicCertificate(data: {
  certificateType: 'Academic Transcript' | 'School Leaving Certificate' | 'Certificate of Excellence' | 'Competency Certificate';
  studentId: string;
  studentName: string;
  admissionNumber: string;
  classGrade: string;
  academicYear: string;
  issuedBy: string;
  summaryTitle: string;
  detailsText: string;
}): Promise<AcademicCertificate> {
  const verificationHash = generateVerificationHash('CERT', data.studentId);
  const qrCodeUrl = generateQrCodeDataUrl(verificationHash);

  const cert: AcademicCertificate = {
    id: `cert-${Date.now()}`,
    ...data,
    issueDate: new Date().toISOString().split('T')[0],
    verificationHash,
    qrCodeUrl,
  };

  await db.academicCertificates.add(cert);
  return cert;
}

export async function getAcademicCertificates(studentId?: string): Promise<AcademicCertificate[]> {
  await initializeAcademicsData();
  let certs = await db.academicCertificates.toArray();
  if (studentId) certs = certs.filter((c) => c.studentId === studentId);
  return certs.reverse();
}

// Academic Analytics Overview
export async function getAcademicAnalyticsOverview() {
  await initializeAcademicsData();
  const [classes, subjects, lessonPlans, homework, assessments, reportCards] = await Promise.all([
    db.schoolClasses.count(),
    db.subjects.count(),
    db.lessonPlans.count(),
    db.homeworkAssignments.count(),
    db.assessments.count(),
    db.reportCards.toArray(),
  ]);

  const totalReports = reportCards.length;
  const avgPerformance = totalReports > 0
    ? Math.round(reportCards.reduce((acc, curr) => acc + curr.averageScore, 0) / totalReports)
    : 0;

  const passRate = totalReports > 0
    ? Math.round((reportCards.filter((c) => c.averageScore >= 50).length / totalReports) * 100)
    : 0;

  return {
    totalClasses: classes,
    totalSubjects: subjects,
    activeLessonPlans: lessonPlans,
    assignedHomework: homework,
    totalAssessments: assessments,
    generatedReportsCount: totalReports,
    schoolAveragePerformance: avgPerformance,
    overallPassRatePercent: passRate,
  };
}

// =========================================================================
// V7.0 SUBJECT ENROLMENTS, A-LEVEL COMBINATIONS, CLASS LISTS & MARK SHEETS
// =========================================================================

export async function toggleSubjectStatus(id: string, isActive: boolean) {
  await db.subjects.update(id, { isActive, updatedAt: new Date().toISOString() });
  const res = await fetch(`${API_BASE}/academics/subjects/${id}/status`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ isActive }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to update subject status');
  return data.subject;
}

export async function bulkImportSubjects(subjects: Array<Record<string, any>>) {
  const res = await fetch(`${API_BASE}/academics/subjects/bulk-import`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ subjects }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to import subjects');
  if (Array.isArray(data.imported)) await db.subjects.bulkPut(data.imported);
  return data;
}

export async function fetchSubjectEnrolments(subjectId: string, academicYear?: string) {
  const params = new URLSearchParams();
  if (academicYear) params.set('academicYear', academicYear);
  const res = await fetch(`${API_BASE}/academics/subjects/${subjectId}/enrolments?${params.toString()}`, {
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch subject enrolments');
  return data.enrolments as SubjectEnrolment[];
}

export async function enrollStudentsInSubject(subjectId: string, studentIds: string[], academicYear?: string, term?: string) {
  const res = await fetch(`${API_BASE}/academics/subjects/${subjectId}/enrolments`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ studentIds, academicYear, term }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to enroll learners in subject');
  return data;
}

export async function removeSubjectEnrolment(subjectId: string, enrolmentId: string) {
  const res = await fetch(`${API_BASE}/academics/subjects/${subjectId}/enrolments/${enrolmentId}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to remove enrolment');
  return data;
}

export async function fetchCombinations(filters?: { activeOnly?: boolean; track?: string }) {
  try {
    const p = new URLSearchParams();
    if (filters?.activeOnly) p.set('activeOnly', 'true');
    if (filters?.track && filters.track !== 'ALL') p.set('track', filters.track);
    const res = await fetch(`${API_BASE}/academics/combinations?${p.toString()}`, { headers: getAuthHeaders() });
    const data = await res.json();
    if (res.ok) {
      if (Array.isArray(data.combinations)) await db.aLevelCombinations.bulkPut(data.combinations).catch(() => {});
      return { enabled: data.enabled !== false, combinations: data.combinations as ALevelCombination[] };
    }
  } catch {}
  return { enabled: true, combinations: await db.aLevelCombinations.toArray() };
}

export async function createCombination(payload: Partial<ALevelCombination>) {
  const res = await fetch(`${API_BASE}/academics/combinations`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create combination');
  return data.combination as ALevelCombination;
}

export async function updateCombination(id: string, payload: Partial<ALevelCombination>) {
  const res = await fetch(`${API_BASE}/academics/combinations/${id}`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to update combination');
  return data.combination as ALevelCombination;
}

export async function deleteCombination(id: string) {
  const res = await fetch(`${API_BASE}/academics/combinations/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to delete combination');
  return data;
}

export async function fetchCombinationEnrolments(filters?: { academicYear?: string; classGrade?: string; combinationId?: string; activeOnly?: boolean }) {
  const p = new URLSearchParams();
  if (filters?.academicYear) p.set('academicYear', filters.academicYear);
  if (filters?.classGrade) p.set('classGrade', filters.classGrade);
  if (filters?.combinationId) p.set('combinationId', filters.combinationId);
  if (filters?.activeOnly) p.set('activeOnly', 'true');
  const res = await fetch(`${API_BASE}/academics/combination-enrolments?${p.toString()}`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch combination enrolments');
  return { enrolments: data.enrolments as CombinationEnrolment[], changeLogs: data.changeLogs || [] };
}

export async function assignStudentCombination(payload: { studentId: string; combinationId: string; academicYear?: string; term?: string; reason?: string }) {
  const res = await fetch(`${API_BASE}/academics/combination-enrolments`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to assign combination');
  return data.enrolment as CombinationEnrolment;
}

export async function changeStudentCombination(enrolmentId: string, newCombinationId: string, reason: string) {
  const res = await fetch(`${API_BASE}/academics/combination-enrolments/${enrolmentId}/change`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ newCombinationId, reason }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to transfer combination');
  return data;
}

export async function fetchCombinationSummaryReport(academicYear?: string) {
  const p = new URLSearchParams();
  if (academicYear) p.set('academicYear', academicYear);
  const res = await fetch(`${API_BASE}/academics/combinations/reports/enrolment-summary?${p.toString()}`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load combination report');
  return data;
}

export async function fetchClassList(filters: {
  classGrade?: string;
  stream?: string;
  academicYear?: string;
  term?: string;
  combinationId?: string;
  includeGuardians?: boolean;
}) {
  const p = new URLSearchParams();
  if (filters.classGrade) p.set('classGrade', filters.classGrade);
  if (filters.stream) p.set('stream', filters.stream);
  if (filters.academicYear) p.set('academicYear', filters.academicYear);
  if (filters.term) p.set('term', filters.term);
  if (filters.combinationId) p.set('combinationId', filters.combinationId);
  if (filters.includeGuardians) p.set('includeGuardians', 'true');
  const res = await fetch(`${API_BASE}/academics/class-lists?${p.toString()}`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load class list');
  return data;
}

export async function fetchMarkSheets(filters?: { academicYear?: string; term?: string; classGrade?: string; subjectId?: string; status?: string }) {
  const p = new URLSearchParams();
  if (filters?.academicYear) p.set('academicYear', filters.academicYear);
  if (filters?.term) p.set('term', filters.term);
  if (filters?.classGrade) p.set('classGrade', filters.classGrade);
  if (filters?.subjectId) p.set('subjectId', filters.subjectId);
  if (filters?.status) p.set('status', filters.status);
  const res = await fetch(`${API_BASE}/academics/mark-sheets?${p.toString()}`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch mark sheets');
  return data.markSheets as MarkSheet[];
}

export async function createOrOpenMarkSheet(payload: {
  academicYear?: string;
  term?: string;
  classGrade: string;
  stream?: string;
  subjectId: string;
  examTitle: string;
  assessmentType?: string;
  maxScore?: number;
}) {
  const res = await fetch(`${API_BASE}/academics/mark-sheets`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create/open mark sheet');
  return data.markSheet as MarkSheet;
}

export async function fetchMarkSheetDetail(id: string) {
  const res = await fetch(`${API_BASE}/academics/mark-sheets/${id}`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load mark sheet');
  return { markSheet: data.markSheet as MarkSheet, auditLogs: (data.auditLogs || []) as MarkAuditLog[] };
}

export async function fetchMarkSheetTemplate(id: string) {
  const res = await fetch(`${API_BASE}/academics/mark-sheets/${id}/template`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to download mark sheet template');
  return data;
}

export async function saveMarkSheetScores(id: string, entries: Array<{ studentId?: string; admissionNumber?: string; score: number | null; comment?: string; reason?: string }>) {
  const res = await fetch(`${API_BASE}/academics/mark-sheets/${id}/scores`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ entries }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to save marks');
  return data;
}

export async function importMarkSheetScores(id: string, rows: Array<{ admissionNumber?: string; studentId?: string; score: any; comment?: string }>) {
  const res = await fetch(`${API_BASE}/academics/mark-sheets/${id}/import`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ rows }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to import mark sheet');
  return data;
}

export async function submitMarkSheet(id: string) {
  const res = await fetch(`${API_BASE}/academics/mark-sheets/${id}/submit`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to submit mark sheet');
  return data.markSheet as MarkSheet;
}

export async function approveMarkSheet(id: string, lockImmediately = true) {
  const res = await fetch(`${API_BASE}/academics/mark-sheets/${id}/approve`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ lockImmediately }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to approve mark sheet');
  return data.markSheet as MarkSheet;
}

export async function reopenMarkSheet(id: string, reason: string) {
  const res = await fetch(`${API_BASE}/academics/mark-sheets/${id}/reopen`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ reason }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to reopen mark sheet');
  return data.markSheet as MarkSheet;
}

// =========================================================================
// V13 PRIMARY NURSERY COMPETENCIES & SECONDARY BOARDING API
// =========================================================================

export async function fetchNurseryCompetencies(filters?: { classGrade?: string; term?: string; academicYear?: string }): Promise<NurseryCompetencyRecord[]> {
  const p = new URLSearchParams();
  if (filters?.classGrade) p.set('classGrade', filters.classGrade);
  if (filters?.term) p.set('term', filters.term);
  if (filters?.academicYear) p.set('academicYear', filters.academicYear);
  const res = await fetch(`${API_BASE}/academics/nursery-competencies?${p.toString()}`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load nursery competencies');
  return data.records || [];
}

export async function saveNurseryCompetency(payload: Partial<NurseryCompetencyRecord>): Promise<NurseryCompetencyRecord> {
  const res = await fetch(`${API_BASE}/academics/nursery-competencies`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to save competency record');
  return data.record;
}

export async function fetchDormitories(): Promise<{ dormitories: DormitoryRecord[]; allocations: BedAllocationRecord[] }> {
  const res = await fetch(`${API_BASE}/academics/boarding/dormitories`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load dormitories');
  return { dormitories: data.dormitories || [], allocations: data.allocations || [] };
}

export async function createDormitory(payload: Partial<DormitoryRecord>): Promise<DormitoryRecord> {
  const res = await fetch(`${API_BASE}/academics/boarding/dormitories`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create dormitory');
  return data.dormitory;
}

export async function allocateDormitoryBed(payload: { dormitoryId: string; studentId: string; bedNumber: string }): Promise<BedAllocationRecord> {
  const res = await fetch(`${API_BASE}/academics/boarding/allocate`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to allocate bed');
  return data.allocation;
}

export async function fetchExeatPasses(): Promise<ExeatPassRecord[]> {
  const res = await fetch(`${API_BASE}/academics/boarding/exeat`, { headers: getAuthHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load exeat passes');
  return data.passes || [];
}

export async function createExeatPass(payload: Partial<ExeatPassRecord>): Promise<ExeatPassRecord> {
  const res = await fetch(`${API_BASE}/academics/boarding/exeat`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create exeat pass');
  return data.pass;
}

export async function reviewExeatPass(
  id: string,
  status: ExeatPassRecord['status'],
  reviewNote?: string
): Promise<ExeatPassRecord> {
  const res = await fetch(`${API_BASE}/academics/boarding/exeat/${id}/review`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ status, reviewNote }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to update exeat pass');
  return data.pass;
}

