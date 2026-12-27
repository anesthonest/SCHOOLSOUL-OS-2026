/**
 * SchoolSoul OS — V30.6 Three Independent Interactive Sector Demo Environments
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Provides strictly isolated, clearly labeled synthetic demo tenants for:
 *   1. PRIMARY & Nursery (`demo-primary-v306`) — never touches production or live JSON DB
 *   2. SECONDARY O/A-Level (`demo-tenant-v20`) — preserves existing V20 demo tenant untouched
 *   3. HIGHER EDUCATION & TVET (`demo-highered-v306`) — never touches production or live JSON DB
 *
 * Exploring a demo sector NEVER weakens or modifies a registered institution's locked sector.
 */

export type DemoSectorKey = 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION';

export interface SectorDemoPersona {
  key: string;
  label: string;
  roleName: string;
  fullName: string;
  title: string;
  userId: string;
  username: string;
  email: string;
  defaultView: string;
}

export interface SectorDemoDefinition {
  sector: DemoSectorKey;
  schoolId: string;
  schoolName: string;
  syntheticLabel: string;
  sectorLocked: true;
  isDemo: true;
  highlights: string[];
  personas: SectorDemoPersona[];
}

export const PRIMARY_DEMO_TENANT_ID = 'demo-primary-v306';
export const SECONDARY_DEMO_TENANT_ID = 'demo-tenant-v20';
export const HIGHER_ED_DEMO_TENANT_ID = 'demo-highered-v306';

export const SECTOR_DEMO_DEFINITIONS: Record<DemoSectorKey, SectorDemoDefinition> = {
  PRIMARY: {
    sector: 'PRIMARY',
    schoolId: PRIMARY_DEMO_TENANT_ID,
    schoolName: 'BrightSteps Nursery & Primary School (Synthetic Demo)',
    syntheticLabel: 'SYNTHETIC DEMO DATA — Isolated from all production institutions',
    sectorLocked: true,
    isDemo: true,
    highlights: [
      'Nursery Baby, Middle & Top Class + P1–P7 registration',
      'Age-appropriate competency tracking & teacher observations',
      'Authorized guardian pickups, collection timestamps & sick bay visits',
      'Daily attendance, homework, timetable, parent portal & school fees',
    ],
    personas: [
      { key: 'headteacher', label: 'Headteacher', roleName: 'Headteacher', fullName: 'Grace Namukasa (Demo)', title: 'Headteacher', userId: 'demo-pri-ht', username: 'demo_pri_ht', email: 'ht@demo-primary.schoolsoul.local', defaultView: 'dashboard' },
      { key: 'teacher', label: 'Primary Teacher', roleName: 'Teacher', fullName: 'Samuel Okello (Demo)', title: 'P4 & Nursery Coordinator', userId: 'demo-pri-tch', username: 'demo_pri_tch', email: 'teacher@demo-primary.schoolsoul.local', defaultView: 'attendance' },
      { key: 'parent', label: 'Parent', roleName: 'Parent', fullName: 'Miriam Ssemwogerere (Demo)', title: 'Linked Guardian', userId: 'demo-pri-par', username: 'demo_pri_par', email: 'parent@demo-primary.schoolsoul.local', defaultView: 'dashboard' },
      { key: 'student', label: 'Pupil', roleName: 'Student', fullName: 'Amani Kizza (Demo)', title: 'Primary 6 East Pupil', userId: 'demo-pri-stu', username: 'demo_pri_stu', email: 'pupil@demo-primary.schoolsoul.local', defaultView: 'dashboard' },
    ],
  },
  SECONDARY: {
    sector: 'SECONDARY',
    schoolId: SECONDARY_DEMO_TENANT_ID,
    schoolName: 'SchoolSoul V20 Demo Secondary School (Isolated Demo)',
    syntheticLabel: 'SYNTHETIC DEMO DATA — Preserved existing V20 isolated tenant',
    sectorLocked: true,
    isDemo: true,
    highlights: [
      'S1–S4 O-Level & S5–S6 A-Level combinations (PCM, HEG, BCM)',
      'Daily attendance, continuous assessment & combined exam report cards',
      'Boarding dormitories, bed allocations, exeat approvals & return logs',
      'Fees, School Market, QR Community & Parent/Student portals',
    ],
    personas: [
      { key: 'headteacher', label: 'Headteacher', roleName: 'Headteacher', fullName: 'Demo Headteacher', title: 'Headteacher', userId: 'demo-sec-ht', username: 'demo_sec_ht', email: 'ht@demo-secondary.schoolsoul.local', defaultView: 'dashboard' },
      { key: 'teacher', label: 'Teacher', roleName: 'Teacher', fullName: 'Demo Teacher', title: 'Physics & Mathematics', userId: 'demo-sec-tch', username: 'demo_sec_tch', email: 'teacher@demo-secondary.schoolsoul.local', defaultView: 'academics' },
      { key: 'parent', label: 'Parent', roleName: 'Parent', fullName: 'Demo Parent', title: 'Linked Guardian', userId: 'demo-sec-par', username: 'demo_sec_par', email: 'parent@demo-secondary.schoolsoul.local', defaultView: 'dashboard' },
      { key: 'student', label: 'Student', roleName: 'Student', fullName: 'Demo Student', title: 'S5 PCM Student', userId: 'demo-sec-stu', username: 'demo_sec_stu', email: 'student@demo-secondary.schoolsoul.local', defaultView: 'dashboard' },
    ],
  },
  HIGHER_EDUCATION: {
    sector: 'HIGHER_EDUCATION',
    schoolId: HIGHER_ED_DEMO_TENANT_ID,
    schoolName: 'East Africa Polytechnic & University (Synthetic Demo)',
    syntheticLabel: 'SYNTHETIC DEMO DATA — Isolated from all production institutions',
    sectorLocked: true,
    isDemo: true,
    highlights: [
      'Faculties, departments, degree & TVET programmes with credit units',
      'Course registration with prerequisite checks & retake tracking',
      'Institution-configurable GPA (5.0 / 4.0) & authorized official transcripts',
      'Research supervision, industrial attachments & graduation clearance',
    ],
    personas: [
      { key: 'registrar', label: 'Academic Registrar', roleName: 'Academic Registrar', fullName: 'Dr. Henry Musoke (Demo)', title: 'Academic Registrar', userId: 'demo-he-reg', username: 'demo_he_reg', email: 'registrar@demo-highered.schoolsoul.local', defaultView: 'higher-ed' },
      { key: 'lecturer', label: 'Lecturer', roleName: 'Lecturer', fullName: 'Prof. Lillian Nabirye (Demo)', title: 'Senior Lecturer — Computing', userId: 'demo-he-lec', username: 'demo_he_lec', email: 'lecturer@demo-highered.schoolsoul.local', defaultView: 'higher-ed' },
      { key: 'student', label: 'Student', roleName: 'Student', fullName: 'Daniel Byaruhanga (Demo)', title: 'BSc Software Engineering Yr 3', userId: 'demo-he-stu', username: 'demo_he_stu', email: 'student@demo-highered.schoolsoul.local', defaultView: 'dashboard' },
      { key: 'parent', label: 'Sponsor / Guardian', roleName: 'Parent', fullName: 'Beatrice Byaruhanga (Demo)', title: 'Guardian / Fee Sponsor', userId: 'demo-he-par', username: 'demo_he_par', email: 'sponsor@demo-highered.schoolsoul.local', defaultView: 'dashboard' },
    ],
  },
};

export function getIsolatedSectorDemoSnapshot(sectorKey: DemoSectorKey) {
  if (sectorKey === 'PRIMARY') {
    return {
      syntheticDemo: true,
      schoolId: PRIMARY_DEMO_TENANT_ID,
      sector: 'PRIMARY' as const,
      sectorLocked: true,
      classes: [
        { id: 'dp-c1', name: 'Baby Class', section: 'Nursery', capacity: 25, enrolled: 18 },
        { id: 'dp-c2', name: 'Middle Class', section: 'Nursery', capacity: 25, enrolled: 20 },
        { id: 'dp-c3', name: 'Top Class', section: 'Nursery', capacity: 28, enrolled: 24 },
        { id: 'dp-c4', name: 'Primary 1', section: 'Lower Primary', capacity: 35, enrolled: 31 },
        { id: 'dp-c5', name: 'Primary 4', section: 'Upper Primary', capacity: 40, enrolled: 36 },
        { id: 'dp-c6', name: 'Primary 7', section: 'Candidate Class', capacity: 40, enrolled: 34 },
      ],
      students: [
        { id: 'dp-s1', admissionNumber: 'BS-2026-001', fullName: 'Maya Achieng', classGrade: 'Baby Class', guardianName: 'Miriam Ssemwogerere' },
        { id: 'dp-s2', admissionNumber: 'BS-2026-002', fullName: 'Amani Kizza', classGrade: 'Primary 6', guardianName: 'Miriam Ssemwogerere' },
        { id: 'dp-s3', admissionNumber: 'BS-2026-003', fullName: 'Ethan Kato', classGrade: 'Top Class', guardianName: 'David Kato' },
      ],
      nurseryCompetencies: [
        { studentId: 'dp-s1', category: 'Oral Language & Listening', level: 'Exceeding', observation: 'Names objects clearly and participates enthusiastically in story circles.' },
        { studentId: 'dp-s3', category: 'Pre-Numeracy & Shapes', level: 'Meeting', observation: 'Counts 1–30 confidently and sorts blocks by color and size.' },
      ],
      guardianPickups: [
        { id: 'dp-pk1', studentId: 'dp-s1', pickupPerson: 'Miriam Ssemwogerere', relationship: 'Mother', verifiedBy: 'Gate Warden', collectedAt: '2026-12-25T12:30:00Z', status: 'VERIFIED' },
      ],
      sickBayVisits: [
        { id: 'dp-sb1', studentId: 'dp-s2', reason: 'Mild headache after games', action: 'Rest & hydration; guardian notified', status: 'DISCHARGED_TO_CLASS', restricted: true },
      ],
      counts: { classes: 6, students: 3, nurseryCompetencies: 2, guardianPickups: 1, sickBayVisits: 1 },
    };
  }

  if (sectorKey === 'HIGHER_EDUCATION') {
    return {
      syntheticDemo: true,
      schoolId: HIGHER_ED_DEMO_TENANT_ID,
      sector: 'HIGHER_EDUCATION' as const,
      sectorLocked: true,
      faculties: [
        { id: 'dh-f1', name: 'Faculty of Computing & Engineering' },
        { id: 'dh-f2', name: 'School of Vocational & TVET Studies' },
      ],
      programmes: [
        { id: 'dh-p1', code: 'BSSE', name: 'BSc Software Engineering', gradingScaleMax: 5.0, minCredits: 120 },
        { id: 'dh-p2', code: 'DEEC', name: 'Diploma in Electrical & Electronics (TVET)', gradingScaleMax: 5.0, minCredits: 72 },
      ],
      courses: [
        { id: 'dh-c1', code: 'CS101', title: 'Foundations of Programming', creditUnits: 4, prerequisites: [] },
        { id: 'dh-c2', code: 'CS204', title: 'Database Systems & SQL', creditUnits: 4, prerequisites: ['CS101'] },
        { id: 'dh-c3', code: 'TV201', title: 'Industrial Wiring Practicum', creditUnits: 5, prerequisites: [] },
      ],
      students: [
        { id: 'dh-s1', studentNumber: 'EAPU/2024/0142', fullName: 'Daniel Byaruhanga', programme: 'BSc Software Engineering', cgpa: 4.38, standing: 'First Class Honours Track' },
        { id: 'dh-s2', studentNumber: 'EAPU/2025/0089', fullName: 'Sarah Tumusiime', programme: 'Diploma in Electrical & Electronics (TVET)', cgpa: 4.05, standing: 'Good Standing' },
      ],
      researchSupervisions: [
        { id: 'dh-r1', studentId: 'dh-s1', topic: 'Offline-First Synchronization for Rural School Systems', supervisor: 'Prof. Lillian Nabirye', stage: 'Proposal Approved' },
      ],
      internships: [
        { id: 'dh-i1', studentId: 'dh-s2', employer: 'National Grid Technical Services', durationWeeks: 12, status: 'Active — Site Visit Scheduled' },
      ],
      counts: { faculties: 2, programmes: 2, courses: 3, students: 2, researchSupervisions: 1, internships: 1 },
    };
  }

  return {
    syntheticDemo: true,
    schoolId: SECONDARY_DEMO_TENANT_ID,
    sector: 'SECONDARY' as const,
    sectorLocked: true,
    note: 'Uses preserved existing V20 isolated demo tenant (/api/demo/summary).',
    classes: [
      { id: 'ds-c1', name: 'Senior 1', section: 'O-Level' },
      { id: 'ds-c2', name: 'Senior 4', section: 'O-Level Candidate' },
      { id: 'ds-c3', name: 'Senior 5 (PCM)', section: 'A-Level' },
    ],
    combinations: ['PCM', 'BCM', 'HEG', 'MEG'],
    counts: { classes: 3, combinations: 4 },
  };
}
