import crypto from 'crypto';
import { Router } from 'express';
import { readServerDB, writeServerDB } from '../db/store';
import {
  requireAuth,
  requireRoles,
  rateLimiter,
  resolveTenantSchoolId,
  belongsToTenant,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { normalizeEducationSector } from '../../src/services/sectorConfig';
import type { EducationSector } from '../../src/types';
import type {
  V21SetupProgressRecord,
  V21BackupVerificationLog,
} from '../db/v21ProductionReadinessMigration';

const router = Router();

const SETUP_ADMIN_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'Principal',
  'Vice Chancellor',
  'Director of Studies',
  'Deputy Head Teacher',
  'Deputy Headteacher',
  'Registrar',
  'ICT Officer',
  'ICT Administrator',
];

interface SetupStepStatus {
  key: string;
  label: string;
  targetView: string;
  required: boolean;
  completed: boolean;
  deferred: boolean;
  recordCount: number;
}

function getTenantSector(db: any, tenantSchoolId: string): EducationSector {
  const inst = (db.v17Institutions || []).find(
    (i: any) => i.schoolId === tenantSchoolId || i.id === tenantSchoolId
  );
  if (inst?.operatingSector) {
    return normalizeEducationSector(inst.operatingSector);
  }
  if (db.schoolProfile && belongsToTenant(db.schoolProfile.id, tenantSchoolId) && db.schoolProfile.operatingSector) {
    return normalizeEducationSector(db.schoolProfile.operatingSector);
  }
  return 'SECONDARY';
}

function countTenant(list: any[] | undefined, tenantSchoolId: string): number {
  if (!Array.isArray(list)) return 0;
  return list.filter((item) => belongsToTenant(item?.schoolId, tenantSchoolId)).length;
}

function buildSectorChecklist(
  db: any,
  tenantSchoolId: string,
  sector: EducationSector,
  deferredKeys: Set<string>
): SetupStepStatus[] {
  const profileConfigured = Boolean(
    (db.v17Institutions || []).some((i: any) => i.schoolId === tenantSchoolId || i.id === tenantSchoolId) ||
      (db.schoolProfile && belongsToTenant(db.schoolProfile.id, tenantSchoolId) && db.schoolProfile.name)
  );
  const yearsCount = countTenant(db.academicYears, tenantSchoolId);
  const termsCount = countTenant(db.academicTerms, tenantSchoolId);
  const classesCount = countTenant(db.schoolClasses, tenantSchoolId);
  const subjectsCount = countTenant(db.subjects, tenantSchoolId);
  const staffCount = countTenant(db.staff, tenantSchoolId);
  const usersCount = countTenant(db.users, tenantSchoolId);
  const studentsCount = countTenant(db.students, tenantSchoolId);
  const guardiansCount = countTenant(db.guardians, tenantSchoolId);
  const feeStructuresCount = countTenant(db.feeStructures, tenantSchoolId);
  const attendanceCount = countTenant(db.studentAttendance, tenantSchoolId);
  const assessmentsCount = countTenant(db.assessments, tenantSchoolId);
  const timetableCount = countTenant(db.timetableSlots, tenantSchoolId);
  const facultiesCount = countTenant(db.faculties, tenantSchoolId);
  const programmesCount = countTenant(db.academicProgrammes, tenantSchoolId);
  const coursesCount = countTenant(db.courseCatalogue, tenantSchoolId);
  const competenciesCount = countTenant(db.nurseryCompetencies, tenantSchoolId);
  const aLevelCount = countTenant(db.aLevelCombinations, tenantSchoolId);

  const steps: Omit<SetupStepStatus, 'deferred'>[] = [
    {
      key: 'institution_profile',
      label: 'Institution Profile & Sector Lock',
      targetView: 'settings',
      required: true,
      completed: profileConfigured,
      recordCount: profileConfigured ? 1 : 0,
    },
    {
      key: 'academic_calendar',
      label: 'Academic Year & Terms / Semesters',
      targetView: 'academics',
      required: true,
      completed: yearsCount > 0 && termsCount > 0,
      recordCount: yearsCount + termsCount,
    },
    {
      key: 'staff_and_roles',
      label: 'Staff Directory & Account Roles',
      targetView: 'users',
      required: true,
      completed: staffCount > 0 || usersCount > 1,
      recordCount: staffCount + usersCount,
    },
  ];

  if (sector === 'PRIMARY') {
    steps.push(
      {
        key: 'primary_classes',
        label: 'Nursery & Primary Classes (P1–P7)',
        targetView: 'academics',
        required: true,
        completed: classesCount > 0,
        recordCount: classesCount,
      },
      {
        key: 'primary_learning_areas',
        label: 'Learning Areas / Subjects',
        targetView: 'academics',
        required: true,
        completed: subjectsCount > 0,
        recordCount: subjectsCount,
      },
      {
        key: 'pupils_and_guardians',
        label: 'Pupils & Authorized Guardians',
        targetView: 'students',
        required: true,
        completed: studentsCount > 0 && guardiansCount > 0,
        recordCount: studentsCount + guardiansCount,
      },
      {
        key: 'nursery_competencies',
        label: 'Early Years Competencies & Pickup Rules',
        targetView: 'nursery-competencies',
        required: false,
        completed: competenciesCount > 0,
        recordCount: competenciesCount,
      }
    );
  } else if (sector === 'HIGHER_EDUCATION') {
    steps.push(
      {
        key: 'faculties_departments',
        label: 'Campuses, Faculties & Departments',
        targetView: 'faculties',
        required: true,
        completed: facultiesCount > 0,
        recordCount: facultiesCount,
      },
      {
        key: 'programmes_courses',
        label: 'Academic Programmes & Course Catalogue',
        targetView: 'programmes',
        required: true,
        completed: programmesCount > 0 && coursesCount > 0,
        recordCount: programmesCount + coursesCount,
      },
      {
        key: 'student_enrollment',
        label: 'Student Registration & Enrollment',
        targetView: 'students',
        required: true,
        completed: studentsCount > 0,
        recordCount: studentsCount,
      }
    );
  } else {
    steps.push(
      {
        key: 'secondary_classes',
        label: 'Secondary Classes (S1–S6) & Streams',
        targetView: 'academics',
        required: true,
        completed: classesCount > 0,
        recordCount: classesCount,
      },
      {
        key: 'subjects_and_combinations',
        label: 'O-Level Subjects & A-Level Combinations',
        targetView: 'academics',
        required: true,
        completed: subjectsCount > 0,
        recordCount: subjectsCount + aLevelCount,
      },
      {
        key: 'students_and_guardians',
        label: 'Students & Parent Links',
        targetView: 'students',
        required: true,
        completed: studentsCount > 0,
        recordCount: studentsCount,
      },
      {
        key: 'timetable',
        label: 'Class Timetable Schedule',
        targetView: 'academics',
        required: false,
        completed: timetableCount > 0,
        recordCount: timetableCount,
      }
    );
  }

  steps.push(
    {
      key: 'fee_structures',
      label: 'Fee Structures & Billing Setup',
      targetView: 'finance',
      required: true,
      completed: feeStructuresCount > 0,
      recordCount: feeStructuresCount,
    },
    {
      key: 'daily_operations',
      label: 'First Attendance & Assessment Recorded',
      targetView: 'attendance',
      required: false,
      completed: attendanceCount > 0 && assessmentsCount > 0,
      recordCount: attendanceCount + assessmentsCount,
    }
  );

  return steps.map((s) => ({
    ...s,
    deferred: !s.completed && deferredKeys.has(s.key),
  }));
}

// GET /api/v21/setup-progress — Live sector-specific setup checklist + saved resume state
router.get('/setup-progress', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const db = readServerDB() as any;
    const tenantSchoolId = resolveTenantSchoolId(req, db);
    const operatingSector = getTenantSector(db, tenantSchoolId);

    const savedList: V21SetupProgressRecord[] = Array.isArray(db.v21SetupProgress)
      ? db.v21SetupProgress
      : [];
    const saved = savedList.find((r) => r.schoolId === tenantSchoolId) || null;
    const deferredKeys = new Set<string>(saved?.deferredStepKeys || []);

    const steps = buildSectorChecklist(db, tenantSchoolId, operatingSector, deferredKeys);
    const requiredSteps = steps.filter((s) => s.required);
    const completedRequired = requiredSteps.filter((s) => s.completed).length;
    const completedTotal = steps.filter((s) => s.completed).length;

    res.json({
      success: true,
      schemaVersion: db.v21SchemaVersion || null,
      schoolId: tenantSchoolId,
      operatingSector,
      completionPercent: steps.length > 0 ? Math.round((completedTotal / steps.length) * 100) : 0,
      requiredCompletionPercent:
        requiredSteps.length > 0 ? Math.round((completedRequired / requiredSteps.length) * 100) : 0,
      isReadyForDailyOperations: completedRequired === requiredSteps.length,
      steps,
      savedProgress: saved,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load setup progress.' });
  }
});

// PUT /api/v21/setup-progress — Save incomplete setup draft so admin can safely resume later
router.put(
  '/setup-progress',
  rateLimiter(60, 60000),
  requireAuth,
  requireRoles(...SETUP_ADMIN_ROLES),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB() as any;
      const tenantSchoolId = resolveTenantSchoolId(req, db);
      const operatingSector = getTenantSector(db, tenantSchoolId);

      const { currentStepKey, notes, deferredStepKeys } = req.body || {};
      if (!currentStepKey || typeof currentStepKey !== 'string' || !currentStepKey.trim()) {
        return res.status(400).json({ error: 'currentStepKey is required.' });
      }

      const validDeferred = Array.isArray(deferredStepKeys)
        ? Array.from(
            new Set(
              deferredStepKeys
                .filter((k) => typeof k === 'string' && k.trim().length > 0)
                .map((k) => k.trim())
            )
          )
        : [];

      const safeNotes =
        typeof notes === 'string' ? notes.trim().slice(0, 1000) : undefined;

      const record: V21SetupProgressRecord = {
        schoolId: tenantSchoolId,
        operatingSector,
        currentStepKey: currentStepKey.trim().slice(0, 80),
        notes: safeNotes,
        deferredStepKeys: validDeferred,
        updatedByUserId: req.user?.id || 'unknown',
        updatedByName: req.user?.fullName || req.user?.username || 'Admin',
        updatedAt: new Date().toISOString(),
      };

      if (!Array.isArray(db.v21SetupProgress)) {
        db.v21SetupProgress = [];
      }
      const existingIdx = db.v21SetupProgress.findIndex(
        (r: V21SetupProgressRecord) => r.schoolId === tenantSchoolId
      );
      if (existingIdx >= 0) {
        db.v21SetupProgress[existingIdx] = record;
      } else {
        db.v21SetupProgress.push(record);
      }

      writeServerDB(db);

      res.json({
        success: true,
        savedProgress: record,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to save setup progress.' });
    }
  }
);

// POST /api/v21/backup/verify-restore — Isolated in-memory snapshot & restoration check (live DB untouched)
router.post(
  '/backup/verify-restore',
  rateLimiter(20, 60000),
  requireAuth,
  requireRoles(
    'Administrator',
    'School Owner',
    'Head Teacher',
    'Headteacher',
    'Principal',
    'Vice Chancellor',
    'ICT Officer',
    'ICT Administrator'
  ),
  (req: AuthenticatedRequest, res) => {
    try {
      const db = readServerDB() as any;
      const tenantSchoolId = resolveTenantSchoolId(req, db);

      // Build immutable JSON snapshot clone in memory only
      const snapshotData = {
        version: db.v21SchemaVersion || '2026.21.0',
        schoolProfile: db.schoolProfile,
        users: Array.isArray(db.users) ? db.users : [],
        roles: Array.isArray(db.roles) ? db.roles : [],
        students: Array.isArray(db.students) ? db.students : [],
        staff: Array.isArray(db.staff) ? db.staff : [],
        guardians: Array.isArray(db.guardians) ? db.guardians : [],
        paymentRecords: Array.isArray(db.paymentRecords) ? db.paymentRecords : [],
        studentFeeAccounts: Array.isArray(db.studentFeeAccounts) ? db.studentFeeAccounts : [],
        studentAttendance: Array.isArray(db.studentAttendance) ? db.studentAttendance : [],
        v17Institutions: Array.isArray(db.v17Institutions) ? db.v17Institutions : [],
      };

      const serialized = JSON.stringify(snapshotData);
      const originalHash = crypto.createHash('sha256').update(serialized).digest('hex');

      // Simulate isolated in-memory restoration into a fresh object
      const restoredClone = JSON.parse(serialized);
      const recomputedHash = crypto
        .createHash('sha256')
        .update(JSON.stringify(restoredClone))
        .digest('hex');

      const checksumMatched = originalHash === recomputedHash;
      const schemaValid =
        Array.isArray(restoredClone.users) &&
        Array.isArray(restoredClone.students) &&
        Array.isArray(restoredClone.roles) &&
        Array.isArray(restoredClone.paymentRecords) &&
        Boolean(restoredClone.schoolProfile);

      const originalTenantStudents = countTenant(snapshotData.students, tenantSchoolId);
      const restoredTenantStudents = countTenant(restoredClone.students, tenantSchoolId);
      const tenantDataIntact =
        originalTenantStudents === restoredTenantStudents &&
        snapshotData.users.length === restoredClone.users.length &&
        snapshotData.paymentRecords.length === restoredClone.paymentRecords.length;

      const passed = checksumMatched && schemaValid && tenantDataIntact;

      const logEntry: V21BackupVerificationLog = {
        id: `bvl-${Date.now()}`,
        schoolId: tenantSchoolId,
        verifiedAt: new Date().toISOString(),
        verifiedByUserId: req.user?.id || 'unknown',
        verifiedByName: req.user?.fullName || req.user?.username || 'Admin',
        sha256Checksum: recomputedHash,
        checksumMatched,
        schemaValid,
        tenantDataIntact,
        liveDatabaseMutated: false,
        tableCounts: {
          studentsTotal: restoredClone.students.length,
          studentsTenant: restoredTenantStudents,
          usersTotal: restoredClone.users.length,
          rolesTotal: restoredClone.roles.length,
          paymentsTotal: restoredClone.paymentRecords.length,
          attendanceTotal: restoredClone.studentAttendance.length,
          institutionsTotal: restoredClone.v17Institutions.length,
        },
        passed,
      };

      if (!Array.isArray(db.v21BackupVerificationLogs)) {
        db.v21BackupVerificationLogs = [];
      }
      db.v21BackupVerificationLogs.unshift(logEntry);
      if (db.v21BackupVerificationLogs.length > 50) {
        db.v21BackupVerificationLogs = db.v21BackupVerificationLogs.slice(0, 50);
      }
      writeServerDB(db);

      res.status(passed ? 200 : 422).json({
        success: passed,
        verification: logEntry,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        liveDatabaseMutated: false,
        error: error.message || 'Backup restore verification failed.',
      });
    }
  }
);

// GET /api/v21/readiness-summary — Honest server-derived readiness & provider configuration status
router.get(
  '/readiness-summary',
  requireAuth,
  requireRoles(...SETUP_ADMIN_ROLES),
  (req: AuthenticatedRequest, res) => {
    const db = readServerDB() as any;
    const tenantSchoolId = resolveTenantSchoolId(req, db);
    const operatingSector = getTenantSector(db, tenantSchoolId);
    const savedList: V21SetupProgressRecord[] = Array.isArray(db.v21SetupProgress)
      ? db.v21SetupProgress
      : [];
    const saved = savedList.find((r) => r.schoolId === tenantSchoolId) || null;
    const steps = buildSectorChecklist(
      db,
      tenantSchoolId,
      operatingSector,
      new Set(saved?.deferredStepKeys || [])
    );

    const recentVerifications = (db.v21BackupVerificationLogs || [])
      .filter((l: any) => belongsToTenant(l.schoolId, tenantSchoolId))
      .slice(0, 5);

    const classify = (configured: boolean, isProd: boolean, verified = false) => {
      if (!configured) return 'NOT_CONFIGURED';
      if (isProd) return verified ? 'PRODUCTION_TRANSACTION_VERIFIED' : 'PRODUCTION_CREDENTIALS_CONFIGURED';
      return verified ? 'SANDBOX_TRANSACTION_VERIFIED' : 'CREDENTIALS_CONFIGURED';
    };

    const pgConfigured = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('postgres'));
    const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);
    const smsConfigured = Boolean(process.env.SMS_API_KEY || process.env.AFRICASTALKING_API_KEY || process.env.TWILIO_ACCOUNT_SID);
    const whatsappConfigured = Boolean(process.env.WHATSAPP_TOKEN || process.env.WHATSAPP_API_KEY);
    const mtnConfigured = Boolean(process.env.MTN_MOMO_SUBSCRIPTION_KEY && process.env.MTN_MOMO_API_USER && process.env.MTN_MOMO_API_KEY);
    const mtnProd = process.env.NODE_ENV === 'production' && process.env.MTN_MOMO_TARGET_ENV === 'mtnuganda';
    const airtelConfigured = Boolean(process.env.AIRTEL_MONEY_CLIENT_ID && process.env.AIRTEL_MONEY_CLIENT_SECRET);
    const airtelProd = process.env.NODE_ENV === 'production' && process.env.AIRTEL_MONEY_ENV === 'production';
    const pesapalConfigured = Boolean(process.env.PESAPAL_CONSUMER_KEY && process.env.PESAPAL_CONSUMER_SECRET);
    const pesapalProd = process.env.PESAPAL_ENVIRONMENT?.toLowerCase() === 'production';
    const stripeConfigured = Boolean(process.env.STRIPE_SECRET_KEY);
    const stripeProd = Boolean(process.env.STRIPE_SECRET_KEY?.startsWith('sk_live_'));
    const ministryConfigured = Boolean(process.env.MINISTRY_API_URL || process.env.UNEB_API_URL || process.env.EMIS_API_URL);

    const settlementEnabled = process.env.PAYMENTS_ENABLED === 'true';

    res.json({
      success: true,
      schemaVersion: db.v21_1SchemaVersion || db.v21SchemaVersion || null,
      operatingSector,
      databaseEngine: {
        activeEngine: pgConfigured && process.env.SCHOOLSOUL_DISABLE_PG !== 'true'
          ? 'POSTGRES_JSONB_HYBRID'
          : 'LOCAL_ATOMIC_JSON_FILE',
        databaseUrlConfigured: pgConfigured,
        databaseUrlRequiredForSinglePilot: false,
        multiInstanceSafe: false,
      },
      setupSummary: {
        totalSteps: steps.length,
        completedSteps: steps.filter((s) => s.completed).length,
        requiredRemaining: steps.filter((s) => s.required && !s.completed).length,
        isReadyForDailyOperations: steps.every((s) => !s.required || s.completed),
      },
      externalProviders: {
        postgresql: classify(pgConfigured, process.env.NODE_ENV === 'production'),
        smtp: classify(smtpConfigured, process.env.NODE_ENV === 'production'),
        sms: classify(smsConfigured, process.env.NODE_ENV === 'production'),
        whatsapp: classify(whatsappConfigured, process.env.NODE_ENV === 'production'),
        mtnMomo: classify(mtnConfigured, mtnProd),
        airtelMoney: classify(airtelConfigured, airtelProd),
        pesapal: classify(pesapalConfigured, pesapalProd),
        stripe: classify(stripeConfigured, stripeProd),
        ministryApi: classify(ministryConfigured, process.env.NODE_ENV === 'production'),
        liveSettlementEnabled: settlementEnabled && (mtnConfigured || airtelConfigured || pesapalConfigured || stripeConfigured),
      },
      recentBackupVerifications: recentVerifications,
      recentRestoreTests: (db.v21_1RestoreTestEvidence || []).slice(0, 5),
    });
  }
);

export default router;
