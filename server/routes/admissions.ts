import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  requireAuth,
  requireRoles,
  requirePermission,
  resolveTenantSchoolId,
  belongsToTenant,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { operationsRepo } from '../db/relational/v23Repositories';
import { v25StudentRepo } from '../db/relational/v25Repositories';

const router = Router();

function matchesAdmissionTenant(recordSchoolId: string | undefined | null, tenantSchoolId: string, db: any): boolean {
  const defaultSchoolId = db.schoolProfile?.id || 'school-ug-001';
  if (!recordSchoolId) return tenantSchoolId === defaultSchoolId;
  return belongsToTenant(recordSchoolId, tenantSchoolId);
}

function generateNextAdmNumber(db: any, schoolId: string, year: number): string {
  const existingSet = new Set(
    (db.students || [])
      .filter((s: any) => belongsToTenant(s.schoolId, schoolId))
      .map((s: any) => String(s.admissionNumber || '').toUpperCase())
  );
  let seq = existingSet.size + 1;
  let candidate = `ADM-${year}-${String(seq).padStart(4, '0')}`;
  while (existingSet.has(candidate.toUpperCase())) {
    seq++;
    candidate = `ADM-${year}-${String(seq).padStart(4, '0')}`;
  }
  return candidate;
}

// GET all admissions (Protected, Tenant Isolated, V23 PostgreSQL-first)
router.get('/', requireAuth, requirePermission('Admissions Engine', 'View'), async (req: AuthenticatedRequest, res) => {
  try {
    const pgExec = resolveOperationalPgExecutor();
    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const admissions = await operationsRepo.listAdmissions(pgExec, schoolId, {
        status: req.query.status ? String(req.query.status) : undefined,
        grade: req.query.grade ? String(req.query.grade) : undefined,
        search: req.query.search ? String(req.query.search) : undefined,
      });
      return res.json({ admissions, storageEngine: 'POSTGRES_RELATIONAL' });
    }

    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { status, grade, intake, search } = req.query;
    let results = (db.admissions || []).filter((a: any) => matchesAdmissionTenant(a.schoolId, schoolId, db));

    if (status && status !== 'All') {
      results = results.filter((a: any) => a.status === status);
    }

    if (grade && grade !== 'All') {
      results = results.filter((a: any) => a.appliedGrade === grade);
    }

    if (intake && intake !== 'All') {
      results = results.filter((a: any) => String(a.academicIntake || '') === String(intake));
    }

    if (search && typeof search === 'string' && search.trim()) {
      const q = search.toLowerCase().trim();
      results = results.filter(
        (a: any) =>
          String(a.applicationNumber || '').toLowerCase().includes(q) ||
          String(a.applicantFullName || '').toLowerCase().includes(q) ||
          String(a.guardianName || '').toLowerCase().includes(q) ||
          String(a.guardianPhone || '').includes(q)
      );
    }

    res.json({ admissions: results });
  } catch (error: any) {
    res.status(error.status || 500).json({ error: error.message, code: error.code });
  }
});

// GET single admission by ID (Protected & Tenant Isolated)
router.get('/:id', requireAuth, requirePermission('Admissions Engine', 'View'), async (req: AuthenticatedRequest, res) => {
  try {
    const pgExec = resolveOperationalPgExecutor();
    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const application = await operationsRepo.getAdmissionById(pgExec, schoolId, req.params.id);
      if (!application) return res.status(404).json({ error: 'Admission application not found' });
      return res.json({ application, storageEngine: 'POSTGRES_RELATIONAL' });
    }

    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const application = (db.admissions || []).find(
      (a: any) => a.id === req.params.id && matchesAdmissionTenant(a.schoolId, schoolId, db)
    );
    if (!application) {
      return res.status(404).json({ error: 'Admission application not found' });
    }
    res.json({ application });
  } catch (error: any) {
    res.status(error.status || 500).json({ error: error.message, code: error.code });
  }
});

// POST create admission application (Protected & Tenant Scoped)
router.post('/', requireAuth, requirePermission('Admissions Engine', 'Create'), async (req: AuthenticatedRequest, res) => {
  try {
    const data = req.body;
    if (!data.applicantFirstName || !data.applicantLastName || !data.appliedGrade) {
      return res.status(400).json({ error: 'First name, last name, and applied class are required.' });
    }
    const now = new Date().toISOString();
    const year = new Date().getFullYear();

    const pgExec = resolveOperationalPgExecutor();
    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const existing = await operationsRepo.listAdmissions(pgExec, schoolId);
      const applicationNumber = `APP-${year}-${String(existing.length + 1).padStart(4, '0')}`;
      const newApplication = {
        id: 'app-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
        schoolId,
        applicationNumber,
        applicantFirstName: String(data.applicantFirstName).trim(),
        applicantMiddleName: data.applicantMiddleName ? String(data.applicantMiddleName).trim() : '',
        applicantLastName: String(data.applicantLastName).trim(),
        applicantFullName: `${data.applicantFirstName} ${data.applicantMiddleName ? data.applicantMiddleName + ' ' : ''}${data.applicantLastName}`.trim(),
        dateOfBirth: data.dateOfBirth || '',
        gender: data.gender || 'Male',
        appliedGrade: data.appliedGrade,
        residenceType: data.residenceType || 'Day',
        academicYear: data.academicYear || String(year),
        status: data.status || 'Submitted',
        guardianName: data.guardianName || '',
        guardianPhone: data.guardianPhone || '',
        createdAt: now,
        updatedAt: now,
      };
      const saved = await operationsRepo.createAdmissionWithAudit(pgExec, schoolId, newApplication, {
        userId: data.operatorUserId || req.user?.id,
        username: data.operatorUsername || req.user?.username,
        userRole: req.user?.role,
      });
      return res.json({ success: true, application: saved, storageEngine: 'POSTGRES_RELATIONAL' });
    }

    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);

    const tenantAdmissions = (db.admissions || []).filter((a: any) => matchesAdmissionTenant(a.schoolId, schoolId, db));
    const count = tenantAdmissions.length + 1;
    const applicationNumber = `APP-${year}-${String(count).padStart(4, '0')}`;

    const newApplication = {
      id: 'app-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
      schoolId,
      applicationNumber,
      applicantFirstName: String(data.applicantFirstName).trim(),
      applicantMiddleName: data.applicantMiddleName ? String(data.applicantMiddleName).trim() : '',
      applicantLastName: String(data.applicantLastName).trim(),
      applicantFullName: `${data.applicantFirstName} ${data.applicantMiddleName ? data.applicantMiddleName + ' ' : ''}${data.applicantLastName}`.trim(),
      dateOfBirth: data.dateOfBirth || '',
      gender: data.gender || 'Male',
      appliedGrade: data.appliedGrade,
      residenceType: data.residenceType || 'Day',
      academicYear: data.academicYear || String(year),
      status: data.status || 'Submitted',
      stage: data.stage || (data.status === 'Enquiry' ? 'Enquiry' : 'Application'),
      educationSector: data.educationSector || db.schoolProfile?.educationSector || 'SECONDARY',
      programmeId: data.programmeId || '',
      programmeName: data.programmeName || '',
      facultyName: data.facultyName || '',
      campusName: data.campusName || '',
      studyMode: data.studyMode || 'Full-Time',
      academicIntake: data.academicIntake || '',
      entryQualification: data.entryQualification || '',
      offerIssuedAt: data.offerIssuedAt || '',
      acceptedAt: data.acceptedAt || '',
      submissionDate: now,
      previousSchoolName: data.previousSchoolName || '',
      previousGrade: data.previousGrade || '',
      previousAggregate: data.previousAggregate || '',
      guardianName: data.guardianName || '',
      guardianPhone: data.guardianPhone || '',
      guardianRelationship: data.guardianRelationship || 'Parent',
      guardianEmail: data.guardianEmail || '',
      guardianAddress: data.guardianAddress || '',
      medicalNotes: data.medicalNotes || '',
      specialNeeds: data.specialNeeds || '',
      createdAt: now,
      updatedAt: now,
    };

    if (!db.admissions) db.admissions = [];
    db.admissions.unshift(newApplication);

    db.auditLogs.unshift({
      id: 'audit-' + Date.now(),
      schoolId,
      timestamp: now,
      userId: data.operatorUserId || req.user?.id || 'registrar',
      username: data.operatorUsername || req.user?.username || 'Registrar',
      userRole: req.user?.role || 'Registrar',
      action: 'ADMISSION_CREATE',
      details: `Created admission application ${newApplication.applicationNumber} for ${newApplication.applicantFullName}`,
    });

    writeServerDB(db);
    res.json({ success: true, application: newApplication });
  } catch (error: any) {
    res.status(error.status || 500).json({ error: error.message, code: error.code });
  }
});

// PUT update admission application details or status (Protected - Admin, Headteacher, Registrar, DOS)
router.put(
  '/:id',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor', 'Director of Studies (DOS)', 'Academic Administrator', 'Academic Registrar', 'Dean', 'Admissions Officer', 'Registrar'),
  requirePermission('Admissions Engine', 'Edit'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const updates = req.body;
      const pgExec = resolveOperationalPgExecutor();
      if (pgExec) {
        const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
        const existing = await operationsRepo.getAdmissionById(pgExec, schoolId, id);
        if (!existing) return res.status(404).json({ error: 'Application not found in your school' });
        const updated = { ...existing, ...updates, schoolId, updatedAt: new Date().toISOString() };
        const saved = await operationsRepo.createAdmissionWithAudit(pgExec, schoolId, updated, {
          userId: req.user?.id,
          username: req.user?.username,
          userRole: req.user?.role,
        });
        return res.json({ success: true, application: saved, storageEngine: 'POSTGRES_RELATIONAL' });
      }
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);

      const index = (db.admissions || []).findIndex(
        (a: any) => a.id === id && matchesAdmissionTenant(a.schoolId, schoolId, db)
      );
      if (index === -1) return res.status(404).json({ error: 'Application not found in your school' });

      const existing = db.admissions[index];
      const updated = {
        ...existing,
        ...updates,
        schoolId: existing.schoolId || schoolId,
        applicantFullName:
          updates.applicantFirstName || updates.applicantLastName
            ? `${updates.applicantFirstName || existing.applicantFirstName} ${
                updates.applicantMiddleName !== undefined
                  ? updates.applicantMiddleName
                    ? updates.applicantMiddleName + ' '
                    : ''
                  : existing.applicantMiddleName
                  ? existing.applicantMiddleName + ' '
                  : ''
              }${updates.applicantLastName || existing.applicantLastName}`.trim()
            : existing.applicantFullName,
        updatedAt: new Date().toISOString(),
      };

      db.admissions[index] = updated;

      db.auditLogs.unshift({
        id: 'audit-' + Date.now(),
        schoolId,
        timestamp: new Date().toISOString(),
        userId: updates.operatorUserId || req.user?.id || 'registrar',
        username: updates.operatorUsername || req.user?.username || 'Registrar',
        userRole: req.user?.role || 'Registrar',
        action: 'ADMISSION_UPDATE',
        details: `Updated admission application ${existing.applicationNumber} (${updated.status})`,
      });

      writeServerDB(db);
      res.json({ success: true, application: updated });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }
);

// POST enroll applicant -> automatically converts approved application into full Student Passport (Protected)
router.post(
  '/:id/enroll',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor', 'Academic Registrar', 'Admissions Officer', 'Registrar'),
  requirePermission('Admissions Engine', 'Edit'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const { classGrade, stream, houseOrDorm, programmeId, programmeName, facultyName, campusName, studyMode, operatorUserId, operatorUsername } = req.body;
      const pgExec = resolveOperationalPgExecutor();
      if (pgExec) {
        const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
        const enrolled = await v25StudentRepo.enrollAdmissionAtomically(
          pgExec,
          schoolId,
          id,
          { classGrade, stream, houseOrDorm, programmeId, programmeName, facultyName, campusName, studyMode },
          { userId: operatorUserId || req.user?.id, username: operatorUsername || req.user?.username, userRole: req.user?.role }
        );
        if (!enrolled) return res.status(404).json({ error: 'Application not found in your school' });
        return res.json({ success: true, ...enrolled, storageEngine: 'POSTGRES_RELATIONAL' });
      }
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);

      const application = (db.admissions || []).find(
        (a: any) => a.id === id && matchesAdmissionTenant(a.schoolId, schoolId, db)
      );
      if (!application) return res.status(404).json({ error: 'Application not found in your school' });

      const year = new Date().getFullYear();
      const studentId = `LIN-${year}-${String(Math.floor(1000 + Math.random() * 9000))}`;
      const admissionNumber = generateNextAdmNumber(db, schoolId, year);
      const qrVerificationHash = `UGA-SCH-${year}-${studentId}-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;

      const now = new Date().toISOString();
      const newStudent = {
        id: 'stu-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
        schoolId,
        studentId,
        admissionNumber,
        firstName: application.applicantFirstName,
        middleName: application.applicantMiddleName || '',
        lastName: application.applicantLastName,
        fullName: application.applicantFullName,
        gender: application.gender || 'Male',
        dateOfBirth: application.dateOfBirth || '',
        nationality: 'Ugandan',
        nationalIdOrBirthCert: `BC-${Math.floor(100000 + Math.random() * 900000)}`,
        classGrade: classGrade || application.appliedGrade,
        stream: stream || 'A',
        houseOrDorm: houseOrDorm || '',
        residenceType: application.residenceType || 'Day',
        educationSector: application.educationSector || db.schoolProfile?.educationSector || 'SECONDARY',
        programmeId: programmeId || application.programmeId || '',
        programmeName: programmeName || application.programmeName || '',
        facultyName: facultyName || application.facultyName || '',
        campusName: campusName || application.campusName || '',
        studyMode: studyMode || application.studyMode || 'Full-Time',
        academicIntake: application.academicIntake || '',
        enrolmentDate: now.split('T')[0],
        status: 'Active',
        previousSchool: {
          name: application.previousSchoolName || 'N/A',
          lastGradePassed: application.previousGrade || 'N/A',
          aggregateScore: application.previousAggregate || '',
        },
        medicalInfo: {
          allergies: application.medicalNotes || 'None reported',
          chronicConditions: 'None',
          emergencyInstructions: 'Contact Guardian immediately',
        },
        specialNeeds: application.specialNeeds || '',
        qrVerificationHash,
        createdAt: now,
        updatedAt: now,
      };

      const newGuardian =
        application.guardianName && application.guardianPhone
          ? {
              id: 'gdn-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
              schoolId,
              studentId: newStudent.id,
              fullName: application.guardianName,
              relationship: application.guardianRelationship || 'Parent',
              phoneNumber: application.guardianPhone,
              email: application.guardianEmail || '',
              nationalId: `CM-${Math.floor(10000000 + Math.random() * 90000000)}`,
              residentialAddress: application.guardianAddress || 'Kampala, Uganda',
              isPrimaryContact: true,
              isEmergencyContact: true,
              createdAt: now,
              updatedAt: now,
            }
          : null;

      const initialTimeline = {
        id: 'timeline-' + Date.now(),
        studentId: newStudent.id,
        eventType: 'ENROLMENT',
        title: 'Student Enrolled & Passport Created',
        description: `Enrolled into ${newStudent.classGrade} (${newStudent.stream}) from Admission Application ${application.applicationNumber}`,
        performedBy: operatorUsername || req.user?.username || 'Registrar',
        timestamp: now,
      };

      const digitalId = {
        id: 'id-' + Date.now(),
        schoolId,
        studentId: newStudent.id,
        cardSerialNumber: `ID-${year}-${Math.floor(100000 + Math.random() * 900000)}`,
        qrPayload: JSON.stringify({
          schoolId,
          studentId: newStudent.studentId,
          admissionNo: newStudent.admissionNumber,
          name: newStudent.fullName,
          grade: newStudent.classGrade,
          hash: qrVerificationHash,
        }),
        issuedAt: now,
        expiresAt: `${year + 1}-12-31`,
        status: 'Active',
        issuedBy: operatorUsername || req.user?.username || 'Registrar',
      };

      application.schoolId = application.schoolId || schoolId;
      application.status = 'Enrolled';
      application.createdStudentId = newStudent.id;
      application.updatedAt = now;

      if (!db.students) db.students = [];
      if (!db.guardians) db.guardians = [];
      if (!db.studentTimeline) db.studentTimeline = [];
      if (!db.digitalIdCards) db.digitalIdCards = [];

      db.students.unshift(newStudent);
      if (newGuardian) db.guardians.push(newGuardian);
      db.studentTimeline.unshift(initialTimeline);
      db.digitalIdCards.unshift(digitalId);

      db.auditLogs.unshift({
        id: 'audit-' + Date.now(),
        schoolId,
        timestamp: now,
        userId: operatorUserId || req.user?.id || 'registrar',
        username: operatorUsername || req.user?.username || 'Registrar',
        userRole: req.user?.role || 'Registrar',
        action: 'ADMISSION_APPROVE',
        details: `Enrolled student ${newStudent.fullName} (${newStudent.admissionNumber}) from admission ${application.applicationNumber}`,
      });

      writeServerDB(db);

      res.json({
        success: true,
        student: newStudent,
        guardian: newGuardian,
        digitalId,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }
);

export default router;
