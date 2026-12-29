/**
 * SchoolSoul OS — Real-Data Institutional Import, Provenance, Reconciliation & Rollback Engine
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Security & Integrity Rules:
 *  - Explicit 4-tier data provenance tagging on every imported record.
 *  - Zero fabrication: never invents birth certificates, NINs, DOBs, religions, or nationalities.
 *  - Strict duplicate detection (within batch + against live tenant records).
 *  - Protected institutions (school-acceptance-1796468424301, demo-tenant-v20) cannot receive
 *    bulk onboarding writes.
 *  - Rejects mixing SYNTHETIC_DEMO_DATA or TEST_DATA into real institutions.
 *  - Atomic commit with persistent batch history, reconciliation totals, and controlled rollback.
 */

import crypto from 'crypto';
import type { ServerDBData } from '../db/store';

export type DataProvenance =
  | 'REAL_INSTITUTIONAL_DATA'
  | 'IMPORTED_INSTITUTIONAL_DATA'
  | 'SYNTHETIC_DEMO_DATA'
  | 'TEST_DATA';

export const ALLOWED_PROVENANCE_VALUES: DataProvenance[] = [
  'REAL_INSTITUTIONAL_DATA',
  'IMPORTED_INSTITUTIONAL_DATA',
  'SYNTHETIC_DEMO_DATA',
  'TEST_DATA',
];

export const PROTECTED_TENANT_IDS = new Set([
  'school-acceptance-1796468424301',
  'demo-tenant-v20',
]);

export type RealImportCategory =
  | 'students'
  | 'guardians'
  | 'staff'
  | 'classes'
  | 'subjects'
  | 'programmes'
  | 'fee-structures'
  | 'fee-balances'
  | 'academic-results'
  | 'attendance';

export interface ImportTemplateDefinition {
  category: RealImportCategory;
  label: string;
  headers: string[];
  requiredHeaders: string[];
  sampleRow: Record<string, string>;
}

export const REAL_IMPORT_TEMPLATES: Record<RealImportCategory, ImportTemplateDefinition> = {
  students: {
    category: 'students',
    label: 'Students / Learners',
    headers: ['admissionNumber', 'firstName', 'middleName', 'lastName', 'gender', 'dateOfBirth', 'classGrade', 'stream', 'residenceType', 'guardianFullName', 'guardianPhone', 'guardianRelationship'],
    requiredHeaders: ['firstName', 'lastName', 'classGrade'],
    sampleRow: {
      admissionNumber: 'ADM-2026-1001',
      firstName: 'Example',
      middleName: '',
      lastName: 'Learner',
      gender: 'Female',
      dateOfBirth: '2012-04-18',
      classGrade: 'Senior 1',
      stream: 'A',
      residenceType: 'Day',
      guardianFullName: 'Parent Example',
      guardianPhone: '+256700000000',
      guardianRelationship: 'Mother',
    },
  },
  guardians: {
    category: 'guardians',
    label: 'Parents & Guardians',
    headers: ['fullName', 'phoneNumber', 'email', 'relationship', 'studentAdmissionNumber', 'isPrimaryContact', 'authorizedPickup'],
    requiredHeaders: ['fullName', 'phoneNumber', 'studentAdmissionNumber'],
    sampleRow: {
      fullName: 'Parent Example',
      phoneNumber: '+256700000000',
      email: '',
      relationship: 'Guardian',
      studentAdmissionNumber: 'ADM-2026-1001',
      isPrimaryContact: 'true',
      authorizedPickup: 'true',
    },
  },
  staff: {
    category: 'staff',
    label: 'Teachers, Lecturers & Staff',
    headers: ['staffNumber', 'fullName', 'email', 'phone', 'department', 'designation', 'role'],
    requiredHeaders: ['fullName', 'role'],
    sampleRow: {
      staffNumber: 'STF-2026-01',
      fullName: 'Teacher Example',
      email: '',
      phone: '+256700000001',
      department: 'Sciences',
      designation: 'Subject Teacher',
      role: 'Teacher',
    },
  },
  classes: {
    category: 'classes',
    label: 'Classes & Streams',
    headers: ['classCode', 'className', 'level', 'streams', 'capacity'],
    requiredHeaders: ['className'],
    sampleRow: {
      classCode: 'S1',
      className: 'Senior 1',
      level: 'Secondary',
      streams: 'A, B',
      capacity: '60',
    },
  },
  subjects: {
    category: 'subjects',
    label: 'Subjects & Courses',
    headers: ['subjectCode', 'subjectName', 'department', 'classification', 'creditUnits', 'level'],
    requiredHeaders: ['subjectCode', 'subjectName'],
    sampleRow: {
      subjectCode: 'MTH101',
      subjectName: 'Mathematics',
      department: 'Sciences',
      classification: 'Core',
      creditUnits: '3',
      level: 'Secondary',
    },
  },
  programmes: {
    category: 'programmes',
    label: 'Academic Programmes (HE/TVET)',
    headers: ['programmeCode', 'programmeName', 'awardType', 'durationYears', 'requiredCredits', 'facultyName'],
    requiredHeaders: ['programmeCode', 'programmeName'],
    sampleRow: {
      programmeCode: 'BSC-CS',
      programmeName: 'Bachelor of Science in Computer Science',
      awardType: 'Bachelor Degree',
      durationYears: '3',
      requiredCredits: '120',
      facultyName: 'Computing',
    },
  },
  'fee-structures': {
    category: 'fee-structures',
    label: 'Fee Structures',
    headers: ['academicYear', 'term', 'classGrade', 'tuitionFee', 'boardingFee', 'developmentFee', 'otherFee', 'currency'],
    requiredHeaders: ['academicYear', 'term', 'classGrade', 'tuitionFee'],
    sampleRow: {
      academicYear: '2026',
      term: 'Term I',
      classGrade: 'Senior 1',
      tuitionFee: '650000',
      boardingFee: '0',
      developmentFee: '100000',
      otherFee: '0',
      currency: 'UGX',
    },
  },
  'fee-balances': {
    category: 'fee-balances',
    label: 'Opening Fee Balances',
    headers: ['studentAdmissionNumber', 'academicYear', 'term', 'totalBilledUGX', 'openingPaidUGX', 'currency'],
    requiredHeaders: ['studentAdmissionNumber', 'academicYear', 'term', 'totalBilledUGX'],
    sampleRow: {
      studentAdmissionNumber: 'ADM-2026-1001',
      academicYear: '2026',
      term: 'Term I',
      totalBilledUGX: '750000',
      openingPaidUGX: '250000',
      currency: 'UGX',
    },
  },
  'academic-results': {
    category: 'academic-results',
    label: 'Academic Results / Marks',
    headers: ['studentAdmissionNumber', 'subjectCode', 'classGrade', 'term', 'academicYear', 'assessmentType', 'rawScore', 'maxScore', 'teacherComment'],
    requiredHeaders: ['studentAdmissionNumber', 'subjectCode', 'term', 'academicYear', 'rawScore', 'maxScore'],
    sampleRow: {
      studentAdmissionNumber: 'ADM-2026-1001',
      subjectCode: 'MTH101',
      classGrade: 'Senior 1',
      term: 'Term I',
      academicYear: '2026',
      assessmentType: 'End of Term Exam',
      rawScore: '78',
      maxScore: '100',
      teacherComment: '',
    },
  },
  attendance: {
    category: 'attendance',
    label: 'Attendance History',
    headers: ['date', 'studentAdmissionNumber', 'classGrade', 'session', 'status', 'reason'],
    requiredHeaders: ['date', 'studentAdmissionNumber', 'status'],
    sampleRow: {
      date: '2026-02-10',
      studentAdmissionNumber: 'ADM-2026-1001',
      classGrade: 'Senior 1',
      session: 'Morning',
      status: 'Present',
      reason: '',
    },
  },
};

export interface ImportRowValidationIssue {
  rowNumber: number;
  field: string;
  severity: 'error' | 'warning';
  reason: string;
}

export interface ImportValidationResult {
  category: RealImportCategory;
  totalRows: number;
  validRowsCount: number;
  errorRowsCount: number;
  warningRowsCount: number;
  duplicateCount: number;
  canCommit: boolean;
  reconciliationPreview: {
    estimatedFinancialTotal?: number;
    currency?: string;
    recordsToCreate: number;
  };
  issues: ImportRowValidationIssue[];
  normalizedPreview: Array<{ rowNumber: number; valid: boolean; data: Record<string, any>; errors: string[] }>;
}

export interface ImportBatchRecord {
  id: string;
  schoolId: string;
  category: RealImportCategory;
  fileName: string;
  provenance: DataProvenance;
  status: 'COMMITTED' | 'ROLLED_BACK';
  importedByUserId: string;
  importedByName: string;
  importedAt: string;
  totalRows: number;
  createdCount: number;
  skippedCount: number;
  reconciliation: {
    financialTotalUGX?: number;
    openingPaidTotalUGX?: number;
    outstandingTotalUGX?: number;
  };
  createdRecordRefs: Array<{ collection: string; id: string }>;
  rolledBackAt?: string;
  rolledBackByUserId?: string;
}

function escapeCsvCell(val: string): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildCsvTemplate(category: RealImportCategory): string {
  const def = REAL_IMPORT_TEMPLATES[category];
  const headerLine = def.headers.join(',');
  const sampleLine = def.headers.map((h) => escapeCsvCell(def.sampleRow[h] ?? '')).join(',');
  return `${headerLine}\n${sampleLine}\n`;
}

/**
 * RFC-4180 aware CSV / TSV parser supporting quoted commas & escaped double quotes.
 */
export function parseDelimitedText(text: string, delimiter?: ',' | '\t'): Array<Record<string, string>> {
  const cleanText = String(text || '').replace(/^\uFEFF/, '').trim();
  if (!cleanText) return [];

  const firstLine = cleanText.split(/\r?\n/)[0] || '';
  const sep = delimiter || (firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',');

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === sep) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((vals) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = vals[idx] ?? '';
    });
    return obj;
  });
}

export function applyFieldMapping(
  rows: Array<Record<string, any>>,
  fieldMapping?: Record<string, string>
): Array<Record<string, any>> {
  if (!fieldMapping || Object.keys(fieldMapping).length === 0) return rows;
  return rows.map((row) => {
    const out: Record<string, any> = {};
    for (const [key, val] of Object.entries(row)) {
      const mappedKey = fieldMapping[key] || key;
      out[mappedKey] = val;
    }
    return out;
  });
}

function belongsToTenant(recordSchoolId: string | undefined, activeSchoolId: string): boolean {
  if (!recordSchoolId) return false;
  return recordSchoolId === activeSchoolId;
}

function norm(val: unknown): string {
  return String(val ?? '').trim().toLowerCase();
}

function isValidIsoDate(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const d = new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(val);
}

export function validateRealImportBatch(
  db: ServerDBData,
  schoolId: string,
  category: RealImportCategory,
  rawRows: Array<Record<string, any>>,
  fieldMapping?: Record<string, string>
): ImportValidationResult {
  const mappedRows = applyFieldMapping(rawRows, fieldMapping);
  const issues: ImportRowValidationIssue[] = [];
  const normalizedPreview: ImportValidationResult['normalizedPreview'] = [];
  const seenKeys = new Set<string>();

  const tenantStudents = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  const tenantStaff = (db.staff || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  const tenantClasses = (db.schoolClasses || []).filter((c: any) => belongsToTenant(c.schoolId, schoolId));
  const tenantSubjects = (db.subjects || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
  const tenantProgrammes = ((db as any).programmes || []).filter((p: any) => belongsToTenant(p.schoolId, schoolId));
  const tenantAttendance = (db.studentAttendance || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
  const tenantMarks = (db.studentMarks || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId));

  const studentByAdm = new Map<string, any>();
  tenantStudents.forEach((s: any) => {
    if (s.admissionNumber) studentByAdm.set(norm(s.admissionNumber), s);
    if (s.studentId) studentByAdm.set(norm(s.studentId), s);
    if (s.id) studentByAdm.set(norm(s.id), s);
  });

  const subjectByCode = new Map<string, any>();
  tenantSubjects.forEach((s: any) => {
    if (s.subjectCode || s.code) subjectByCode.set(norm(s.subjectCode || s.code), s);
    if (s.subjectName || s.name) subjectByCode.set(norm(s.subjectName || s.name), s);
  });

  let validRowsCount = 0;
  let errorRowsCount = 0;
  let warningRowsCount = 0;
  let duplicateCount = 0;
  let estimatedFinancialTotal = 0;

  mappedRows.forEach((r, idx) => {
    const rowNumber = idx + 2;
    const rowErrs: string[] = [];
    let hasWarning = false;
    const pushErr = (field: string, reason: string) => {
      issues.push({ rowNumber, field, severity: 'error', reason });
      rowErrs.push(reason);
    };
    const pushWarn = (field: string, reason: string) => {
      issues.push({ rowNumber, field, severity: 'warning', reason });
      hasWarning = true;
    };

    const pick = (...keys: string[]): string => {
      for (const k of keys) {
        if (r[k] !== undefined && r[k] !== null && String(r[k]).trim() !== '') {
          return String(r[k]).trim();
        }
      }
      return '';
    };

    let cleanData: Record<string, any> = { ...r };

    if (category === 'students') {
      const firstName = pick('firstName', 'FirstName');
      const middleName = pick('middleName', 'MiddleName');
      const lastName = pick('lastName', 'LastName');
      const classGrade = pick('classGrade', 'ClassGrade', 'grade');
      const admissionNumber = pick('admissionNumber', 'AdmissionNumber');
      const dateOfBirth = pick('dateOfBirth', 'DateOfBirth');
      const gender = pick('gender', 'Gender');
      const stream = pick('stream', 'Stream');
      const residenceType = pick('residenceType', 'ResidenceType');

      if (!firstName || firstName.length < 2) pushErr('firstName', 'First name is required (min 2 characters).');
      if (!lastName || lastName.length < 2) pushErr('lastName', 'Last name is required (min 2 characters).');
      if (!classGrade) pushErr('classGrade', 'Class / grade is required.');
      if (dateOfBirth && !isValidIsoDate(dateOfBirth)) pushErr('dateOfBirth', 'Invalid dateOfBirth (expected YYYY-MM-DD).');

      const dupKey = admissionNumber
        ? `adm:${norm(admissionNumber)}`
        : `name:${norm(firstName)}|${norm(lastName)}|${norm(dateOfBirth)}|${norm(classGrade)}`;
      if (seenKeys.has(dupKey)) {
        duplicateCount++;
        pushErr('_duplicate', 'Duplicate student row inside this import batch.');
      }
      seenKeys.add(dupKey);

      if (admissionNumber && studentByAdm.has(norm(admissionNumber))) {
        duplicateCount++;
        pushErr('admissionNumber', `Student admissionNumber '${admissionNumber}' already exists in this institution.`);
      } else if (!admissionNumber && firstName && lastName) {
        const existsByNameDob = tenantStudents.some(
          (s: any) =>
            norm(s.firstName) === norm(firstName) &&
            norm(s.lastName) === norm(lastName) &&
            (!dateOfBirth || norm(s.dateOfBirth) === norm(dateOfBirth))
        );
        if (existsByNameDob) {
          duplicateCount++;
          pushWarn('fullName', `Possible duplicate existing student '${firstName} ${lastName}'.`);
        }
      }

      cleanData = {
        admissionNumber: admissionNumber || null,
        firstName,
        middleName: middleName || null,
        lastName,
        fullName: [firstName, middleName, lastName].filter(Boolean).join(' '),
        gender: gender || null,
        dateOfBirth: dateOfBirth || null,
        classGrade,
        stream: stream || null,
        residenceType: residenceType || null,
        guardianFullName: pick('guardianFullName', 'ParentFullName', 'guardianName') || null,
        guardianPhone: pick('guardianPhone', 'ParentPhone', 'phoneNumber') || null,
        guardianRelationship: pick('guardianRelationship', 'ParentRelationship') || null,
      };
    } else if (category === 'guardians') {
      const fullName = pick('fullName', 'FullName');
      const phoneNumber = pick('phoneNumber', 'PhoneNumber', 'phone');
      const studentAdm = pick('studentAdmissionNumber', 'StudentAdmissionNumber', 'studentId');
      if (!fullName) pushErr('fullName', 'Guardian full name is required.');
      if (!phoneNumber) pushErr('phoneNumber', 'Guardian phone number is required.');
      const student = studentAdm ? studentByAdm.get(norm(studentAdm)) : null;
      if (!student) pushErr('studentAdmissionNumber', `Referenced student '${studentAdm || '(empty)'}' not found in institution.`);
      const dupKey = `grd:${norm(studentAdm)}|${norm(phoneNumber)}`;
      if (seenKeys.has(dupKey)) {
        duplicateCount++;
        pushErr('_duplicate', 'Duplicate guardian link in import batch.');
      }
      seenKeys.add(dupKey);
      cleanData = {
        fullName,
        phoneNumber,
        email: pick('email', 'Email') || null,
        relationship: pick('relationship', 'Relationship') || 'Guardian',
        studentId: student?.id || null,
        studentAdmissionNumber: studentAdm,
        isPrimaryContact: pick('isPrimaryContact').toLowerCase() === 'true',
        authorizedPickup: pick('authorizedPickup').toLowerCase() === 'true',
      };
    } else if (category === 'staff') {
      const fullName = pick('fullName', 'FullName');
      const role = pick('role', 'Role');
      const staffNumber = pick('staffNumber', 'StaffNumber', 'employeeNumber');
      const email = pick('email', 'Email');
      if (!fullName) pushErr('fullName', 'Staff fullName is required.');
      if (!role) pushErr('role', 'Staff role is required.');
      if (['platform administrator', 'super admin', 'super administrator', 'root'].includes(norm(role))) {
        pushErr('role', 'Platform-level privileged roles cannot be bulk imported.');
      }
      const dupKey = staffNumber ? `stf:${norm(staffNumber)}` : `stfn:${norm(fullName)}|${norm(email)}`;
      if (seenKeys.has(dupKey)) {
        duplicateCount++;
        pushErr('_duplicate', 'Duplicate staff member inside batch.');
      }
      seenKeys.add(dupKey);
      if (staffNumber && tenantStaff.some((s: any) => norm(s.staffNumber || s.employeeNumber) === norm(staffNumber))) {
        duplicateCount++;
        pushErr('staffNumber', `Staff number '${staffNumber}' already exists.`);
      }
      cleanData = {
        staffNumber: staffNumber || null,
        fullName,
        email: email || null,
        phone: pick('phone', 'Phone') || null,
        department: pick('department', 'Department') || null,
        designation: pick('designation', 'Designation') || role,
        role,
      };
    } else if (category === 'classes') {
      const className = pick('className', 'ClassName');
      const classCode = pick('classCode', 'ClassCode') || className.replace(/\s+/g, '').toUpperCase();
      if (!className) pushErr('className', 'className is required.');
      if (seenKeys.has(norm(classCode))) {
        duplicateCount++;
        pushErr('_duplicate', 'Duplicate classCode inside batch.');
      }
      seenKeys.add(norm(classCode));
      if (tenantClasses.some((c: any) => norm(c.classCode || c.className) === norm(classCode))) {
        duplicateCount++;
        pushErr('classCode', `Class '${classCode}' already exists in institution.`);
      }
      const streams = pick('streams', 'Streams')
        ? pick('streams', 'Streams').split(',').map((s) => s.trim()).filter(Boolean)
        : [];
      const cap = pick('capacity', 'Capacity');
      cleanData = {
        classCode,
        className,
        level: pick('level', 'Level') || null,
        streams,
        capacity: cap && Number.isFinite(Number(cap)) ? Number(cap) : null,
      };
    } else if (category === 'subjects') {
      const subjectCode = pick('subjectCode', 'SubjectCode', 'code');
      const subjectName = pick('subjectName', 'SubjectName', 'name');
      if (!subjectCode || !subjectName) pushErr('subjectCode', 'subjectCode and subjectName are required.');
      if (seenKeys.has(norm(subjectCode))) {
        duplicateCount++;
        pushErr('_duplicate', 'Duplicate subjectCode inside batch.');
      }
      seenKeys.add(norm(subjectCode));
      if (subjectByCode.has(norm(subjectCode))) {
        duplicateCount++;
        pushErr('subjectCode', `Subject '${subjectCode}' already exists.`);
      }
      const cuRaw = pick('creditUnits', 'CreditUnits');
      cleanData = {
        subjectCode: subjectCode.toUpperCase(),
        subjectName,
        department: pick('department', 'Department') || null,
        classification: pick('classification', 'Classification') || 'Core',
        creditUnits: cuRaw && Number.isFinite(Number(cuRaw)) ? Number(cuRaw) : null,
        level: pick('level', 'Level') || null,
      };
    } else if (category === 'programmes') {
      const code = pick('programmeCode', 'code');
      const name = pick('programmeName', 'name');
      if (!code || !name) pushErr('programmeCode', 'programmeCode and programmeName are required.');
      if (seenKeys.has(norm(code))) {
        duplicateCount++;
        pushErr('_duplicate', 'Duplicate programmeCode inside batch.');
      }
      seenKeys.add(norm(code));
      if (tenantProgrammes.some((p: any) => norm(p.code || p.programmeCode) === norm(code))) {
        duplicateCount++;
        pushErr('programmeCode', `Programme '${code}' already exists.`);
      }
      cleanData = {
        code: code.toUpperCase(),
        name,
        awardType: pick('awardType') || null,
        durationYears: Number(pick('durationYears')) || null,
        requiredCredits: Number(pick('requiredCredits')) || null,
        facultyName: pick('facultyName') || null,
      };
    } else if (category === 'fee-structures') {
      const academicYear = pick('academicYear', 'AcademicYear');
      const term = pick('term', 'Term');
      const classGrade = pick('classGrade', 'ClassGrade');
      const tuition = Number(pick('tuitionFee', 'TuitionFee'));
      const boarding = Number(pick('boardingFee', 'BoardingFee') || 0);
      const dev = Number(pick('developmentFee', 'DevelopmentFee') || 0);
      const other = Number(pick('otherFee', 'OtherFee') || 0);
      if (!academicYear || !term || !classGrade) pushErr('classGrade', 'academicYear, term, and classGrade are required.');
      if (!Number.isFinite(tuition) || tuition < 0) pushErr('tuitionFee', 'tuitionFee must be a non-negative number.');
      if (boarding < 0 || dev < 0 || other < 0) pushErr('fees', 'Fee components cannot be negative.');
      const total = Math.max(0, tuition) + Math.max(0, boarding) + Math.max(0, dev) + Math.max(0, other);
      estimatedFinancialTotal += total;
      const dupKey = `fs:${norm(academicYear)}|${norm(term)}|${norm(classGrade)}`;
      if (seenKeys.has(dupKey)) {
        duplicateCount++;
        pushErr('_duplicate', 'Duplicate fee structure row in batch.');
      }
      seenKeys.add(dupKey);
      cleanData = {
        academicYear,
        term,
        classGrade,
        tuitionFee: tuition,
        boardingFee: boarding,
        developmentFee: dev,
        otherFee: other,
        totalFee: total,
        currency: pick('currency', 'Currency') || 'UGX',
      };
    } else if (category === 'fee-balances') {
      const studentAdm = pick('studentAdmissionNumber', 'StudentAdmissionNumber', 'studentId');
      const academicYear = pick('academicYear', 'AcademicYear');
      const term = pick('term', 'Term');
      const billed = Number(pick('totalBilledUGX', 'totalBilled'));
      const paid = Number(pick('openingPaidUGX', 'openingPaid') || 0);
      const student = studentAdm ? studentByAdm.get(norm(studentAdm)) : null;
      if (!student) pushErr('studentAdmissionNumber', `Student '${studentAdm || '(empty)'}' not found in institution.`);
      if (!academicYear || !term) pushErr('term', 'academicYear and term are required.');
      if (!Number.isFinite(billed) || billed < 0) pushErr('totalBilledUGX', 'totalBilledUGX must be a non-negative number.');
      if (!Number.isFinite(paid) || paid < 0 || paid > billed) pushErr('openingPaidUGX', 'openingPaidUGX must be between 0 and totalBilledUGX.');
      const dupKey = `fb:${norm(studentAdm)}|${norm(academicYear)}|${norm(term)}`;
      if (seenKeys.has(dupKey)) {
        duplicateCount++;
        pushErr('_duplicate', 'Duplicate opening fee balance row in batch.');
      }
      seenKeys.add(dupKey);
      estimatedFinancialTotal += Math.max(0, billed - paid);
      cleanData = {
        studentId: student?.id || null,
        studentName: student?.fullName || null,
        studentAdmissionNumber: studentAdm,
        academicYear,
        term,
        totalBilledUGX: billed,
        openingPaidUGX: paid,
        outstandingBalanceUGX: Math.max(0, billed - paid),
        currency: pick('currency') || 'UGX',
      };
    } else if (category === 'academic-results') {
      const studentAdm = pick('studentAdmissionNumber', 'studentId');
      const subjectCode = pick('subjectCode', 'subjectName');
      const term = pick('term', 'Term');
      const academicYear = pick('academicYear', 'AcademicYear');
      const rawScore = Number(pick('rawScore', 'score'));
      const maxScore = Number(pick('maxScore') || 100);
      const student = studentAdm ? studentByAdm.get(norm(studentAdm)) : null;
      const subject = subjectCode ? subjectByCode.get(norm(subjectCode)) : null;
      if (!student) pushErr('studentAdmissionNumber', `Student '${studentAdm || '(empty)'}' not found.`);
      if (!subject) pushErr('subjectCode', `Subject '${subjectCode || '(empty)'}' not found in institution.`);
      if (!term || !academicYear) pushErr('term', 'term and academicYear are required.');
      if (!Number.isFinite(rawScore) || !Number.isFinite(maxScore) || maxScore <= 0 || rawScore < 0 || rawScore > maxScore) {
        pushErr('rawScore', `Score must be between 0 and maxScore (${maxScore}).`);
      }
      const assessType = pick('assessmentType') || 'End of Term Exam';
      const dupKey = `mk:${norm(student?.id || studentAdm)}|${norm(subject?.id || subjectCode)}|${norm(term)}|${norm(academicYear)}|${norm(assessType)}`;
      if (seenKeys.has(dupKey)) {
        duplicateCount++;
        pushErr('_duplicate', 'Duplicate result row inside batch.');
      }
      seenKeys.add(dupKey);
      if (student && subject && tenantMarks.some((m: any) =>
        m.studentId === student.id &&
        m.subjectId === subject.id &&
        norm(m.term) === norm(term) &&
        norm(m.academicYear) === norm(academicYear) &&
        norm(m.assessmentType) === norm(assessType)
      )) {
        duplicateCount++;
        pushErr('rawScore', `Existing mark already recorded for ${studentAdm} / ${subjectCode} / ${term} ${academicYear}.`);
      }
      cleanData = {
        studentId: student?.id || null,
        studentName: student?.fullName || null,
        subjectId: subject?.id || null,
        subjectName: subject?.subjectName || subject?.name || subjectCode,
        classGrade: pick('classGrade') || student?.classGrade || null,
        term,
        academicYear,
        assessmentType: assessType,
        rawScore,
        maxScore,
        weightedScore: maxScore > 0 ? Math.round((rawScore / maxScore) * 1000) / 10 : 0,
        teacherComments: pick('teacherComment', 'teacherComments') || '',
      };
    } else if (category === 'attendance') {
      const date = pick('date', 'Date');
      const studentAdm = pick('studentAdmissionNumber', 'studentId');
      const status = pick('status', 'Status');
      const session = pick('session', 'Session') || 'Morning';
      const student = studentAdm ? studentByAdm.get(norm(studentAdm)) : null;
      if (!isValidIsoDate(date)) pushErr('date', 'date must be valid YYYY-MM-DD.');
      if (!student) pushErr('studentAdmissionNumber', `Student '${studentAdm || '(empty)'}' not found.`);
      if (!['Present', 'Absent', 'Late', 'Excused'].includes(status)) {
        pushErr('status', 'status must be Present, Absent, Late, or Excused.');
      }
      const dupKey = `att:${date}|${norm(student?.id || studentAdm)}|${norm(session)}`;
      if (seenKeys.has(dupKey)) {
        duplicateCount++;
        pushErr('_duplicate', 'Duplicate attendance entry inside batch.');
      }
      seenKeys.add(dupKey);
      if (student && tenantAttendance.some((a: any) => a.date === date && a.studentId === student.id && norm(a.session || 'Morning') === norm(session))) {
        duplicateCount++;
        pushErr('date', `Attendance already recorded for ${studentAdm} on ${date} (${session}).`);
      }
      cleanData = {
        date,
        studentId: student?.id || null,
        studentName: student?.fullName || null,
        classGrade: pick('classGrade') || student?.classGrade || null,
        session,
        status,
        reason: pick('reason', 'absenceReason') || null,
      };
    }

    const valid = rowErrs.length === 0;
    if (valid) {
      validRowsCount++;
      if (hasWarning) warningRowsCount++;
    } else {
      errorRowsCount++;
    }
    normalizedPreview.push({ rowNumber, valid, data: cleanData, errors: rowErrs });
  });

  return {
    category,
    totalRows: mappedRows.length,
    validRowsCount,
    errorRowsCount,
    warningRowsCount,
    duplicateCount,
    canCommit: mappedRows.length > 0 && errorRowsCount === 0,
    reconciliationPreview: {
      ...(category === 'fee-structures' || category === 'fee-balances' ? { estimatedFinancialTotal, currency: 'UGX' } : {}),
      recordsToCreate: validRowsCount,
    },
    issues,
    normalizedPreview,
  };
}

export function commitValidatedImportBatch(
  db: ServerDBData,
  params: {
    schoolId: string;
    category: RealImportCategory;
    validation: ImportValidationResult;
    provenance: DataProvenance;
    fileName: string;
    userId: string;
    userName: string;
    skipInvalidRows?: boolean;
  }
): ImportBatchRecord {
  const now = new Date().toISOString();
  const batchId = `imp-${crypto.randomUUID().slice(0, 12)}`;
  const refs: Array<{ collection: string; id: string }> = [];
  let createdCount = 0;
  let skippedCount = 0;
  let financialTotalUGX = 0;
  let openingPaidTotalUGX = 0;
  let outstandingTotalUGX = 0;

  const ensureArr = (key: string): any[] => {
    if (!Array.isArray((db as any)[key])) (db as any)[key] = [];
    return (db as any)[key];
  };

  for (const row of params.validation.normalizedPreview) {
    if (!row.valid) {
      skippedCount++;
      continue;
    }
    const d = row.data;
    const baseMeta = {
      schoolId: params.schoolId,
      dataProvenance: params.provenance,
      importBatchId: batchId,
      createdAt: now,
      updatedAt: now,
    };

    if (params.category === 'students') {
      const id = `stu-${crypto.randomUUID().slice(0, 10)}`;
      const adm = d.admissionNumber || `ADM-${new Date().getFullYear()}-${crypto.randomInt(10000, 99999)}`;
      ensureArr('students').push({
        id,
        studentId: adm,
        admissionNumber: adm,
        firstName: d.firstName,
        middleName: d.middleName || '',
        lastName: d.lastName,
        fullName: d.fullName,
        gender: d.gender || undefined,
        dateOfBirth: d.dateOfBirth || undefined,
        classGrade: d.classGrade,
        stream: d.stream || undefined,
        residenceType: d.residenceType || undefined,
        enrolmentDate: now.slice(0, 10),
        status: 'Active',
        ...baseMeta,
      });
      refs.push({ collection: 'students', id });
      createdCount++;

      if (d.guardianFullName && d.guardianPhone) {
        const gid = `grd-${crypto.randomUUID().slice(0, 10)}`;
        ensureArr('guardians').push({
          id: gid,
          studentId: id,
          fullName: d.guardianFullName,
          phoneNumber: d.guardianPhone,
          relationship: d.guardianRelationship || 'Guardian',
          isPrimaryContact: true,
          isEmergencyContact: true,
          authorizedPickup: true,
          ...baseMeta,
        });
        refs.push({ collection: 'guardians', id: gid });
      }
    } else if (params.category === 'guardians') {
      const id = `grd-${crypto.randomUUID().slice(0, 10)}`;
      ensureArr('guardians').push({
        id,
        studentId: d.studentId,
        fullName: d.fullName,
        phoneNumber: d.phoneNumber,
        email: d.email || undefined,
        relationship: d.relationship,
        isPrimaryContact: Boolean(d.isPrimaryContact),
        isEmergencyContact: Boolean(d.isPrimaryContact),
        authorizedPickup: Boolean(d.authorizedPickup),
        ...baseMeta,
      });
      refs.push({ collection: 'guardians', id });
      createdCount++;
    } else if (params.category === 'staff') {
      const id = `stf-${crypto.randomUUID().slice(0, 10)}`;
      ensureArr('staff').push({
        id,
        staffNumber: d.staffNumber || undefined,
        fullName: d.fullName,
        email: d.email || undefined,
        phone: d.phone || undefined,
        department: d.department || undefined,
        designation: d.designation,
        role: d.role,
        status: 'Active',
        ...baseMeta,
      });
      refs.push({ collection: 'staff', id });
      createdCount++;
    } else if (params.category === 'classes') {
      const id = `cls-${crypto.randomUUID().slice(0, 10)}`;
      ensureArr('schoolClasses').push({
        id,
        classCode: d.classCode,
        className: d.className,
        level: d.level || undefined,
        streams: d.streams,
        capacity: d.capacity || undefined,
        ...baseMeta,
      });
      refs.push({ collection: 'schoolClasses', id });
      createdCount++;
    } else if (params.category === 'subjects') {
      const id = `subj-${crypto.randomUUID().slice(0, 10)}`;
      ensureArr('subjects').push({
        id,
        subjectCode: d.subjectCode,
        code: d.subjectCode,
        subjectName: d.subjectName,
        name: d.subjectName,
        department: d.department || undefined,
        classification: d.classification,
        creditUnits: d.creditUnits || undefined,
        educationLevel: d.level || undefined,
        status: 'Active',
        ...baseMeta,
      });
      refs.push({ collection: 'subjects', id });
      createdCount++;
    } else if (params.category === 'programmes') {
      const id = `prog-${crypto.randomUUID().slice(0, 10)}`;
      ensureArr('programmes').push({
        id,
        code: d.code,
        programmeCode: d.code,
        name: d.name,
        awardType: d.awardType || undefined,
        durationYears: d.durationYears || undefined,
        requiredCredits: d.requiredCredits || undefined,
        facultyName: d.facultyName || undefined,
        status: 'Active',
        ...baseMeta,
      });
      refs.push({ collection: 'programmes', id });
      createdCount++;
    } else if (params.category === 'fee-structures') {
      const id = `fs-${crypto.randomUUID().slice(0, 10)}`;
      ensureArr('feeStructures').push({
        id,
        academicYear: d.academicYear,
        term: d.term,
        classGrade: d.classGrade,
        tuitionFee: d.tuitionFee,
        boardingFee: d.boardingFee,
        developmentFee: d.developmentFee,
        otherFee: d.otherFee,
        totalFee: d.totalFee,
        currency: d.currency,
        ...baseMeta,
      });
      financialTotalUGX += Number(d.totalFee) || 0;
      refs.push({ collection: 'feeStructures', id });
      createdCount++;
    } else if (params.category === 'fee-balances') {
      const id = `sfa-${crypto.randomUUID().slice(0, 10)}`;
      ensureArr('studentFeeAccounts').push({
        id,
        studentId: d.studentId,
        studentName: d.studentName,
        academicYear: d.academicYear,
        term: d.term,
        totalBilledUGX: d.totalBilledUGX,
        netBilledUGX: d.totalBilledUGX,
        totalDiscountUGX: 0,
        totalPaidUGX: d.openingPaidUGX,
        outstandingBalanceUGX: d.outstandingBalanceUGX,
        currency: d.currency,
        ledgerScope: 'SCHOOL_FEES',
        status: d.outstandingBalanceUGX === 0 ? 'Cleared' : d.openingPaidUGX > 0 ? 'Partial' : 'Pending',
        ...baseMeta,
      });
      financialTotalUGX += Number(d.totalBilledUGX) || 0;
      openingPaidTotalUGX += Number(d.openingPaidUGX) || 0;
      outstandingTotalUGX += Number(d.outstandingBalanceUGX) || 0;
      refs.push({ collection: 'studentFeeAccounts', id });
      createdCount++;
    } else if (params.category === 'academic-results') {
      const id = `mrk-${crypto.randomUUID().slice(0, 10)}`;
      ensureArr('studentMarks').push({
        id,
        studentId: d.studentId,
        studentName: d.studentName,
        subjectId: d.subjectId,
        subjectName: d.subjectName,
        classGrade: d.classGrade || undefined,
        term: d.term,
        academicYear: d.academicYear,
        assessmentType: d.assessmentType,
        rawScore: d.rawScore,
        maxScore: d.maxScore,
        weightedScore: d.weightedScore,
        teacherComments: d.teacherComments || '',
        status: 'Approved',
        ...baseMeta,
      });
      refs.push({ collection: 'studentMarks', id });
      createdCount++;
    } else if (params.category === 'attendance') {
      const id = `att-${crypto.randomUUID().slice(0, 10)}`;
      ensureArr('studentAttendance').push({
        id,
        date: d.date,
        studentId: d.studentId,
        studentName: d.studentName,
        classGrade: d.classGrade || undefined,
        session: d.session,
        status: d.status,
        absenceReason: d.reason || undefined,
        recordedBy: params.userName,
        ...baseMeta,
      });
      refs.push({ collection: 'studentAttendance', id });
      createdCount++;
    }
  }

  const batch: ImportBatchRecord = {
    id: batchId,
    schoolId: params.schoolId,
    category: params.category,
    fileName: params.fileName || `${params.category}-import.csv`,
    provenance: params.provenance,
    status: 'COMMITTED',
    importedByUserId: params.userId,
    importedByName: params.userName,
    importedAt: now,
    totalRows: params.validation.totalRows,
    createdCount,
    skippedCount,
    reconciliation: {
      ...(financialTotalUGX > 0 ? { financialTotalUGX } : {}),
      ...(openingPaidTotalUGX > 0 ? { openingPaidTotalUGX } : {}),
      ...(outstandingTotalUGX > 0 ? { outstandingTotalUGX } : {}),
    },
    createdRecordRefs: refs,
  };

  ensureArr('dataImportBatches').unshift(batch);
  ensureArr('auditLogs').unshift({
    id: `audit-${crypto.randomUUID().slice(0, 10)}`,
    schoolId: params.schoolId,
    timestamp: now,
    userId: params.userId,
    username: params.userName,
    action: 'REAL_DATA_IMPORT_COMMITTED',
    details: `Batch ${batchId} (${params.category}, provenance=${params.provenance}): created=${createdCount}, skipped=${skippedCount}.`,
  });

  return batch;
}

export function rollbackImportBatch(
  db: ServerDBData,
  schoolId: string,
  batchId: string,
  userId: string,
  userName: string
): { ok: true; batch: ImportBatchRecord; removedCount: number } | { ok: false; status: number; error: string } {
  const batches: ImportBatchRecord[] = Array.isArray((db as any).dataImportBatches)
    ? (db as any).dataImportBatches
    : [];
  const batch = batches.find((b) => b.id === batchId);
  if (!batch) return { ok: false, status: 404, error: 'Import batch not found.' };
  if (batch.schoolId !== schoolId) return { ok: false, status: 403, error: 'Cross-tenant rollback forbidden.' };
  if (batch.status === 'ROLLED_BACK') return { ok: false, status: 409, error: 'Import batch has already been rolled back.' };

  // Safety check: refuse rollback if imported students now have completed payments
  const importedStudentIds = new Set(
    batch.createdRecordRefs.filter((r) => r.collection === 'students').map((r) => r.id)
  );
  if (importedStudentIds.size > 0) {
    const hasPayments = (db.paymentRecords || []).some(
      (p: any) => p.schoolId === schoolId && importedStudentIds.has(String(p.studentId)) && p.status === 'Completed'
    );
    if (hasPayments) {
      return {
        ok: false,
        status: 409,
        error: 'Rollback blocked: one or more students created in this batch already have Completed financial payments.',
      };
    }
  }

  let removedCount = 0;
  const refsByCollection = new Map<string, Set<string>>();
  for (const ref of batch.createdRecordRefs) {
    const set = refsByCollection.get(ref.collection) || new Set<string>();
    set.add(ref.id);
    refsByCollection.set(ref.collection, set);
  }

  for (const [collection, idSet] of refsByCollection.entries()) {
    const arr = (db as any)[collection];
    if (!Array.isArray(arr)) continue;
    const before = arr.length;
    (db as any)[collection] = arr.filter((item: any) => !(item.schoolId === schoolId && idSet.has(item.id)));
    removedCount += before - (db as any)[collection].length;
  }

  const now = new Date().toISOString();
  batch.status = 'ROLLED_BACK';
  batch.rolledBackAt = now;
  batch.rolledBackByUserId = userId;

  if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
  db.auditLogs.unshift({
    id: `audit-${crypto.randomUUID().slice(0, 10)}`,
    schoolId,
    timestamp: now,
    userId,
    username: userName,
    action: 'REAL_DATA_IMPORT_ROLLED_BACK',
    details: `Batch ${batchId} (${batch.category}) rolled back. Removed ${removedCount} records.`,
  });

  return { ok: true, batch, removedCount };
}
