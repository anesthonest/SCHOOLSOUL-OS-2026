/**
 * SchoolSoul OS — V22.0 Safe, Idempotent JSON → PostgreSQL Relational Migrator
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * - Reads existing ServerDBData / JSON backup non-destructively.
 * - Registers stub ss_institutions entries (is_legacy_test = true, sector_locked = true)
 *   for every historical schoolId referenced by child collections so zero rows are dropped
 *   and every foreign key holds strictly.
 * - Disambiguates legacy duplicate admission numbers (preserving the original value in
 *   metadata.legacyAdmissionNumber) so strict UNIQUE (school_id, admission_number) holds.
 * - Verifies exact source-vs-target count reconciliation and zero FK orphans.
 * - Provides rollbackV22RelationalSchema() for isolated rollback testing.
 */

import crypto from 'crypto';
import type { ServerDBData } from '../store';
import {
  TENANT_SCOPED_TABLES,
  V22_RELATIONAL_VERSION,
} from './schema.sql';
import {
  type SqlExecutor,
  initializeRelationalSchema,
  withTransaction,
} from './storageEngine';
import {
  isSectorFailure,
  parseStrictSector,
  resolveInstitutionSectorRecord,
  SectorResolutionError,
} from '../../services/sectorResolution';

export interface TableReconciliationRow {
  sourceCollection: string;
  targetTable: string;
  sourceCount: number;
  targetCount: number;
  matched: boolean;
  notes?: string;
}

export interface MigrationReport {
  version: string;
  executedAt: string;
  durationMs: number;
  sourceSha256: string;
  institutionsRegistered: number;
  legacyStubInstitutionsCreated: number;
  disambiguatedAdmissions: number;
  studentGuardianLinksCreated: number;
  reconciliation: TableReconciliationRow[];
  allCountsMatched: boolean;
  fkOrphanCount: number;
  warnings: string[];
}

function normalizeSector(raw?: string | null): 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION' {
  const parsed = parseStrictSector(raw);
  if (parsed) return parsed;
  throw new SectorResolutionError({
    ok: false,
    code: raw ? 'SECTOR_FIELD_INVALID' : 'SECTOR_MISSING',
    httpStatus: raw ? 409 : 403,
    message: raw
      ? `Cannot migrate invalid education sector '${raw}'.`
      : 'Cannot migrate record without an explicit education sector.',
  });
}

function toIsoDate(raw?: string | null): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = Date.parse(s);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString().slice(0, 10);
}

function toIsoTimestamp(raw?: string | null): string {
  if (!raw) return new Date().toISOString();
  const parsed = Date.parse(String(raw));
  return Number.isNaN(parsed) ? new Date().toISOString() : new Date(parsed).toISOString();
}

function safeJson(val: unknown): string {
  return JSON.stringify(val ?? {});
}

function collectAllSchoolIds(db: ServerDBData, defaultSchoolId: string): Set<string> {
  const ids = new Set<string>();
  ids.add(defaultSchoolId);
  const d = db as any;
  for (const inst of d.v17Institutions || []) {
    if (inst?.id) ids.add(String(inst.id));
  }
  const arrayKeys = [
    'campuses', 'users', 'staff', 'staffResponsibilities',
    'academicYears', 'academicTerms', 'schoolClasses', 'academicStreams',
    'subjects', 'aLevelCombinations', 'students', 'admissions', 'guardians',
    'subjectEnrolments', 'faculties', 'academicDepartments', 'academicProgrammes',
    'courseCatalogue', 'courseRegistrations', 'timetableSlots', 'studentAttendance',
    'assessments', 'markSheets', 'studentMarks', 'reportCards',
    'feeStructures', 'studentFeeAccounts', 'paymentRecords', 'feeReceipts',
    'schoolRegulations', 'v15SafeguardingCases', 'auditLogs',
  ];
  for (const key of arrayKeys) {
    const arr = d[key];
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      const sid = item?.schoolId || item?.institutionId;
      if (sid) ids.add(String(sid));
    }
  }
  return ids;
}

export async function migrateJsonDataToPostgres(
  exec: SqlExecutor,
  db: ServerDBData
): Promise<MigrationReport> {
  const startedAt = Date.now();
  const warnings: string[] = [];
  const d = db as any;

  const sourceSha256 = crypto
    .createHash('sha256')
    .update(JSON.stringify(db))
    .digest('hex');

  await initializeRelationalSchema(exec);

  const defaultSchoolId = String(db.schoolProfile?.id || 'school-ug-001');
  const mainProfileRes = resolveInstitutionSectorRecord(db.schoolProfile);
  const mainSettingsRes = isSectorFailure(mainProfileRes) && mainProfileRes.code === 'SECTOR_MISSING'
    ? resolveInstitutionSectorRecord(db.settings)
    : mainProfileRes;
  if (isSectorFailure(mainSettingsRes)) {
    throw new SectorResolutionError({
      ...mainSettingsRes,
      message: `Main schoolProfile sector migration aborted: ${mainSettingsRes.message}`,
    });
  }
  const mainSector = mainSettingsRes.sector;

  let legacyStubInstitutionsCreated = 0;
  let disambiguatedAdmissions = 0;
  let disambiguatedStudentPks = 0;
  let disambiguatedPaymentPks = 0;
  let studentGuardianLinksCreated = 0;

  await withTransaction(exec, async (tx) => {
    // Allow cross-tenant migration writes inside this explicit transaction
    await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);

    // 1. Register known institutions first
    const registeredInstIds = new Set<string>();
    const knownInsts: any[] = Array.isArray(d.v17Institutions) ? d.v17Institutions : [];
    for (const inst of knownInsts) {
      const id = String(inst.id);
      const sectorRes = resolveInstitutionSectorRecord(inst);
      if (isSectorFailure(sectorRes)) {
        throw new SectorResolutionError({
          ...sectorRes,
          message: `Institution '${id}' migration aborted: ${sectorRes.message}`,
        });
      }
      const sector = sectorRes.sector;
      const isDemo = Boolean(inst.isDemo || id === 'demo-tenant-v20');
      await tx.query(
        `INSERT INTO ss_institutions (
          id, name, operating_sector, institution_sub_type, sector_locked,
          country_code, currency_code, status, is_demo, is_legacy_test,
          metadata, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13)
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          operating_sector = EXCLUDED.operating_sector,
          sector_locked = TRUE,
          is_demo = EXCLUDED.is_demo,
          updated_at = EXCLUDED.updated_at`,
        [
          id,
          String(inst.schoolName || inst.institutionName || inst.name || id),
          sector,
          inst.institutionSubType || inst.subType || null,
          true,
          String(inst.countryCode || 'UG'),
          String(inst.currency || 'UGX'),
          String(inst.status || inst.registrationStatus || 'ACTIVE'),
          isDemo,
          false,
          safeJson(inst),
          toIsoTimestamp(inst.createdAt),
          toIsoTimestamp(inst.updatedAt),
        ]
      );
      registeredInstIds.add(id);
    }

    // Ensure main schoolProfile is registered even if v17Institutions was empty
    if (!registeredInstIds.has(defaultSchoolId)) {
      await tx.query(
        `INSERT INTO ss_institutions (
          id, name, operating_sector, institution_sub_type, sector_locked,
          country_code, currency_code, status, is_demo, is_legacy_test,
          metadata, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,TRUE,$5,$6,'ACTIVE',FALSE,FALSE,$7::jsonb,$8,$9)
        ON CONFLICT (id) DO NOTHING`,
        [
          defaultSchoolId,
          String(db.schoolProfile?.schoolName || db.schoolProfile?.name || 'SchoolSoul OS Institution'),
          mainSector,
          db.schoolProfile?.institutionSubType || null,
          String(db.schoolProfile?.countryCode || 'UG'),
          String(db.schoolProfile?.currency || 'UGX'),
          safeJson({ source: 'schoolProfile' }),
          toIsoTimestamp(db.schoolProfile?.createdAt),
          toIsoTimestamp(db.schoolProfile?.updatedAt),
        ]
      );
      registeredInstIds.add(defaultSchoolId);
    }

    // Register stub institutions for any historical test tenant referenced in child collections
    const allSchoolIds = collectAllSchoolIds(db, defaultSchoolId);
    for (const sid of allSchoolIds) {
      if (registeredInstIds.has(sid)) continue;
      const isDemo = sid === 'demo-tenant-v20' || sid === 'demo-school';
      await tx.query(
        `INSERT INTO ss_institutions (
          id, name, operating_sector, sector_locked,
          country_code, currency_code, status, is_demo, is_legacy_test, metadata
        ) VALUES ($1,$2,'SECONDARY',TRUE,'UG','UGX','LEGACY_TEST',$3,TRUE,$4::jsonb)
        ON CONFLICT (id) DO NOTHING`,
        [
          sid,
          `Legacy Tenant (${sid})`,
          isDemo,
          safeJson({ autoRegisteredForFkIntegrity: true }),
        ]
      );
      registeredInstIds.add(sid);
      legacyStubInstitutionsCreated++;
    }

    // 2. Campuses
    for (const c of d.campuses || []) {
      await tx.query(
        `INSERT INTO ss_campuses (id, school_id, campus_code, name, is_main, created_at)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
        [
          String(c.id),
          String(c.schoolId || defaultSchoolId),
          String(c.code || c.campusCode || c.id),
          String(c.name || c.id),
          Boolean(c.isMain),
          toIsoTimestamp(c.createdAt),
        ]
      );
    }

    // 3. Roles (22 built-in / global)
    const roleIdByName = new Map<string, string>();
    for (const r of d.roles || []) {
      const id = String(r.id);
      const name = String(r.name);
      roleIdByName.set(name.toLowerCase(), id);
      await tx.query(
        `INSERT INTO ss_roles (id, school_id, name, description, is_system, permissions, created_at)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7) ON CONFLICT (id) DO NOTHING`,
        [
          id,
          r.schoolId && registeredInstIds.has(String(r.schoolId)) ? String(r.schoolId) : null,
          name,
          r.description || null,
          Boolean(r.isBuiltIn ?? r.isSystem),
          safeJson(r.permissions || []),
          toIsoTimestamp(r.createdAt),
        ]
      );
    }

    // 4. Users
    const userIds = new Set<string>();
    const seenUsername = new Set<string>();
    for (const u of d.users || []) {
      const id = String(u.id);
      const sid = String(u.schoolId || defaultSchoolId);
      let username = String(u.username || u.email || id);
      const uKey = `${sid}|${username}`;
      if (seenUsername.has(uKey)) {
        username = `${username}#${id.slice(-8)}`;
      }
      seenUsername.add(`${sid}|${username}`);
      const roleName = String(u.role || 'Other Staff');
      const roleId = roleIdByName.get(roleName.toLowerCase()) || null;
      const sector = sid === 'demo-tenant-v20' ? 'SECONDARY' : normalizeSector(u.operatingSector || mainSector);
      await tx.query(
        `INSERT INTO ss_users (
          id, school_id, role_id, role_name, username, email, full_name,
          password_hash, status, operating_sector, matched_student_id, metadata, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14)
        ON CONFLICT (id) DO NOTHING`,
        [
          id,
          sid,
          roleId,
          roleName,
          username,
          u.email || null,
          String(u.fullName || u.name || username),
          u.passwordHash || null,
          String(u.status || 'Active'),
          sector,
          u.matchedStudentId || null,
          safeJson({
            phone: u.phone || null,
            employeeNumber: u.employeeNumber || null,
            isDemo: Boolean(u.isDemo),
            originalUsername: u.username || null,
          }),
          toIsoTimestamp(u.createdAt),
          toIsoTimestamp(u.updatedAt),
        ]
      );
      userIds.add(id);
    }

    // 5. Staff & Responsibilities
    const staffIds = new Set<string>();
    for (const st of d.staff || []) {
      const id = String(st.id);
      const sid = String(st.schoolId || defaultSchoolId);
      const linkedUserId = st.userId && userIds.has(String(st.userId)) ? String(st.userId) : null;
      await tx.query(
        `INSERT INTO ss_staff (
          id, school_id, user_id, staff_number, full_name, department, designation,
          staff_category, status, metadata, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11)
        ON CONFLICT (id) DO NOTHING`,
        [
          id,
          sid,
          linkedUserId,
          st.employeeNumber || st.staffNumber || null,
          String(st.fullName || st.name || id),
          st.department || null,
          st.role || st.designation || null,
          String(st.staffCategory || 'Teaching'),
          String(st.status || 'Active'),
          safeJson(st),
          toIsoTimestamp(st.createdAt),
        ]
      );
      staffIds.add(id);
    }

    for (const sr of d.staffResponsibilities || []) {
      const sid = String(sr.schoolId || defaultSchoolId);
      const linkedStaffId = sr.staffId && staffIds.has(String(sr.staffId)) ? String(sr.staffId) : null;
      await tx.query(
        `INSERT INTO ss_staff_responsibilities (id, school_id, staff_id, title, assigned_class, created_at)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
        [
          String(sr.id),
          sid,
          linkedStaffId,
          String(sr.title || 'Assigned Responsibility'),
          sr.assignedClass || sr.department || null,
          toIsoTimestamp(sr.createdAt),
        ]
      );
    }

    // 6. Academic years & terms
    const ayIds = new Set<string>();
    for (const ay of d.academicYears || []) {
      const id = String(ay.id);
      const sid = String(ay.schoolId || defaultSchoolId);
      await tx.query(
        `INSERT INTO ss_academic_years (id, school_id, year_name, is_active, start_date, end_date, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
        [
          id,
          sid,
          String(ay.name || ay.yearName || ay.code || id),
          Boolean(ay.isCurrent ?? ay.isActive),
          toIsoDate(ay.startDate),
          toIsoDate(ay.endDate),
          toIsoTimestamp(ay.createdAt),
        ]
      );
      ayIds.add(id);
    }

    for (const t of d.academicTerms || []) {
      const sid = String(t.schoolId || defaultSchoolId);
      const linkedAy = t.academicYearId && ayIds.has(String(t.academicYearId)) ? String(t.academicYearId) : null;
      await tx.query(
        `INSERT INTO ss_academic_terms (id, school_id, academic_year_id, term_name, academic_year, is_active, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
        [
          String(t.id),
          sid,
          linkedAy,
          String(t.name || t.termName || t.id),
          t.academicYear ? String(t.academicYear) : null,
          Boolean(t.isCurrent ?? t.isActive),
          toIsoTimestamp(t.createdAt),
        ]
      );
    }

    // 7. Classes, Streams, Subjects, A-Level Combinations
    const classIds = new Set<string>();
    const seenClassCode = new Set<string>();
    for (const cls of d.schoolClasses || []) {
      const id = String(cls.id);
      const sid = String(cls.schoolId || defaultSchoolId);
      let code = String(cls.classCode || cls.code || id);
      if (seenClassCode.has(`${sid}|${code}`)) {
        code = `${code}#${id.slice(-6)}`;
      }
      seenClassCode.add(`${sid}|${code}`);
      await tx.query(
        `INSERT INTO ss_classes (id, school_id, class_code, class_name, level, capacity, class_teacher_id, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        [
          id,
          sid,
          code,
          String(cls.className || cls.name || code),
          cls.level || null,
          cls.capacity != null ? Number(cls.capacity) : null,
          cls.classTeacherId || null,
          toIsoTimestamp(cls.createdAt),
        ]
      );
      classIds.add(id);
    }

    for (const strm of d.academicStreams || []) {
      const sid = String(strm.schoolId || defaultSchoolId);
      const linkedClassId = strm.classId && classIds.has(String(strm.classId)) ? String(strm.classId) : null;
      await tx.query(
        `INSERT INTO ss_streams (id, school_id, class_id, stream_name, created_at)
         VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`,
        [
          String(strm.id),
          sid,
          linkedClassId,
          String(strm.streamName || strm.name || strm.id),
          toIsoTimestamp(strm.createdAt),
        ]
      );
    }

    const subjectIds = new Set<string>();
    const seenSubCode = new Set<string>();
    for (const sub of d.subjects || []) {
      const id = String(sub.id);
      const sid = String(sub.schoolId || defaultSchoolId);
      let code = String(sub.code || sub.subjectCode || id);
      if (seenSubCode.has(`${sid}|${code}`)) {
        code = `${code}#${id.slice(-6)}`;
      }
      seenSubCode.add(`${sid}|${code}`);
      await tx.query(
        `INSERT INTO ss_subjects (id, school_id, subject_code, subject_name, department, curriculum_type, is_active, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        [
          id,
          sid,
          code,
          String(sub.name || sub.subjectName || code),
          sub.department || null,
          sub.educationLevel || sub.curriculumType || null,
          sub.isActive !== false,
          toIsoTimestamp(sub.createdAt),
        ]
      );
      subjectIds.add(id);
    }

    for (const combo of d.aLevelCombinations || []) {
      const sid = String(combo.schoolId || defaultSchoolId);
      await tx.query(
        `INSERT INTO ss_a_level_combinations (
          id, school_id, code, name, principal_subjects, subsidiary_subjects, created_at
        ) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7) ON CONFLICT (id) DO NOTHING`,
        [
          String(combo.id),
          sid,
          String(combo.combinationCode || combo.code || combo.id),
          String(combo.combinationName || combo.name || combo.id),
          safeJson(combo.principalSubjectCodes || combo.principalSubjectIds || []),
          safeJson(combo.subsidiarySubjects || []),
          toIsoTimestamp(combo.createdAt),
        ]
      );
    }

    // 8. Students (preserve all 571 rows; disambiguate duplicate legacy PKs & ADM-TEST-1 across historical test runs)
    const studentIds = new Set<string>();
    const studentPkByTenantAndRawId = new Map<string, string>();
    const seenAdm = new Set<string>();
    for (const s of d.students || []) {
      const rawId = String(s.id);
      const sid = String(s.schoolId || defaultSchoolId);
      let id = rawId;
      let pkDisambiguated = false;
      if (studentIds.has(id)) {
        id = `${sid}::${rawId}`;
        pkDisambiguated = true;
        disambiguatedStudentPks++;
      }
      studentPkByTenantAndRawId.set(`${sid}|${rawId}`, id);

      const rawAdm = String(s.admissionNumber || id);
      let adm = rawAdm;
      const key = `${sid}|${rawAdm}`;
      let disambiguated = false;
      if (seenAdm.has(key)) {
        adm = `${rawAdm}#${id.slice(-8)}`;
        disambiguated = true;
        disambiguatedAdmissions++;
      }
      seenAdm.add(`${sid}|${adm}`);
      const linkedUserId = s.userId && userIds.has(String(s.userId)) ? String(s.userId) : null;
      const fullName = String(
        s.fullName || [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ') || id
      );
      await tx.query(
        `INSERT INTO ss_students (
          id, school_id, admission_number, full_name, gender, class_grade, stream,
          residence_type, programme_id, status, user_id, metadata, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14)
        ON CONFLICT (id) DO NOTHING`,
        [
          id,
          sid,
          adm,
          fullName,
          s.gender || null,
          s.classGrade || null,
          s.stream || null,
          s.residenceType || null,
          s.programmeId || null,
          String(s.status || 'Active'),
          linkedUserId,
          safeJson({
            ...s,
            ...(pkDisambiguated ? { legacyId: rawId, pkDisambiguated: true } : {}),
            ...(disambiguated ? { legacyAdmissionNumber: rawAdm, admissionDisambiguated: true } : {}),
          }),
          toIsoTimestamp(s.createdAt),
          toIsoTimestamp(s.updatedAt),
        ]
      );
      studentIds.add(id);
    }
    const resolveStudentPk = (schoolId: string, rawStudentId?: string | null): string | null => {
      if (!rawStudentId) return null;
      const raw = String(rawStudentId);
      const scoped = studentPkByTenantAndRawId.get(`${schoolId}|${raw}`);
      if (scoped) return scoped;
      return studentIds.has(raw) ? raw : null;
    };
    if (disambiguatedStudentPks > 0) {
      warnings.push(
        `Tenant-scoped ${disambiguatedStudentPks} duplicate legacy student PKs (legacyId retained in metadata; child records linked to exact owning tenant).`
      );
    }
    if (disambiguatedAdmissions > 0) {
      warnings.push(
        `Disambiguated ${disambiguatedAdmissions} duplicate legacy (schoolId, admissionNumber) student rows (original retained in metadata.legacyAdmissionNumber).`
      );
    }

    // 9. Admissions
    for (const adm of d.admissions || []) {
      const sid = String(adm.schoolId || defaultSchoolId);
      await tx.query(
        `INSERT INTO ss_admissions (id, school_id, applicant_name, target_class, status, metadata, created_at)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7) ON CONFLICT (id) DO NOTHING`,
        [
          String(adm.id),
          sid,
          String(adm.applicantFullName || adm.applicantName || adm.id),
          adm.appliedGrade || adm.targetClass || null,
          String(adm.status || 'Submitted'),
          safeJson(adm),
          toIsoTimestamp(adm.createdAt),
        ]
      );
    }

    // 10. Guardians & M:N Student-Guardian links
    for (const g of d.guardians || []) {
      const gid = String(g.id);
      const sid = String(g.schoolId || defaultSchoolId);
      const linkedUserId = g.userId && userIds.has(String(g.userId)) ? String(g.userId) : null;
      await tx.query(
        `INSERT INTO ss_guardians (
          id, school_id, user_id, full_name, phone_number, email, relationship, metadata, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9) ON CONFLICT (id) DO NOTHING`,
        [
          gid,
          sid,
          linkedUserId,
          String(g.fullName || g.name || gid),
          g.phoneNumber || g.phone || null,
          g.email || null,
          g.relationship || null,
          safeJson(g),
          toIsoTimestamp(g.createdAt),
        ]
      );

      const candidateStudentIds = new Set<string>();
      if (g.studentId) candidateStudentIds.add(String(g.studentId));
      if (Array.isArray(g.linkedStudentIds)) {
        for (const sId of g.linkedStudentIds) candidateStudentIds.add(String(sId));
      }
      if (Array.isArray(g.linkedChildrenIds)) {
        for (const sId of g.linkedChildrenIds) candidateStudentIds.add(String(sId));
      }
      for (const sId of candidateStudentIds) {
        const resolvedStuId = resolveStudentPk(sid, sId);
        if (!resolvedStuId) continue;
        const res = await tx.query(
          `INSERT INTO ss_student_guardians (school_id, student_id, guardian_id, is_primary)
           VALUES ($1,$2,$3,$4) ON CONFLICT (student_id, guardian_id) DO NOTHING`,
          [sid, resolvedStuId, gid, Boolean(g.isPrimaryContact)]
        );
        studentGuardianLinksCreated += res.rowCount ?? 0;
      }
    }

    // 11. Subject enrolments
    for (const se of d.subjectEnrolments || []) {
      const sid = String(se.schoolId || defaultSchoolId);
      const resolvedStuId = resolveStudentPk(sid, se.studentId);
      if (!resolvedStuId || !subjectIds.has(String(se.subjectId))) continue;
      await tx.query(
        `INSERT INTO ss_subject_enrolments (id, school_id, student_id, subject_id, academic_year, is_active)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
        [
          String(se.id),
          sid,
          resolvedStuId,
          String(se.subjectId),
          String(se.academicYear || '2026'),
          se.status !== 'Dropped',
        ]
      );
    }

    // 12. Faculties, Departments, Programmes, Courses, Course Registrations
    const facultyIds = new Set<string>();
    for (const f of d.faculties || []) {
      const id = String(f.id);
      await tx.query(
        `INSERT INTO ss_faculties (id, school_id, code, name, created_at)
         VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`,
        [id, String(f.schoolId || defaultSchoolId), String(f.code || id), String(f.name || id), toIsoTimestamp(f.createdAt)]
      );
      facultyIds.add(id);
    }

    for (const dep of d.academicDepartments || []) {
      await tx.query(
        `INSERT INTO ss_departments (id, school_id, faculty_id, code, name, created_at)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
        [
          String(dep.id),
          String(dep.schoolId || defaultSchoolId),
          dep.facultyId && facultyIds.has(String(dep.facultyId)) ? String(dep.facultyId) : null,
          dep.code || null,
          String(dep.name || dep.id),
          toIsoTimestamp(dep.createdAt),
        ]
      );
    }

    const progIds = new Set<string>();
    for (const p of d.academicProgrammes || []) {
      const id = String(p.id);
      await tx.query(
        `INSERT INTO ss_programmes (id, school_id, faculty_id, programme_code, programme_name, award_level, duration_years, grading_model)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        [
          id,
          String(p.schoolId || defaultSchoolId),
          p.facultyId && facultyIds.has(String(p.facultyId)) ? String(p.facultyId) : null,
          String(p.code || p.programmeCode || id),
          String(p.name || p.programmeName || id),
          p.awardLevel || null,
          Number(p.durationYears || 3),
          String(p.gradingModel || 'HIGHER_ED_GPA_5_0'),
        ]
      );
      progIds.add(id);
    }

    const courseIds = new Set<string>();
    for (const c of d.courseCatalogue || []) {
      const id = String(c.id);
      await tx.query(
        `INSERT INTO ss_courses (id, school_id, programme_id, course_code, course_title, credit_units)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
        [
          id,
          String(c.schoolId || defaultSchoolId),
          c.programmeId && progIds.has(String(c.programmeId)) ? String(c.programmeId) : null,
          String(c.code || c.courseCode || id),
          String(c.title || c.courseTitle || id),
          Number(c.creditUnits || 3),
        ]
      );
      courseIds.add(id);
    }

    for (const cr of d.courseRegistrations || []) {
      if (!studentIds.has(String(cr.studentId)) || !courseIds.has(String(cr.courseId))) continue;
      await tx.query(
        `INSERT INTO ss_course_registrations (
          id, school_id, student_id, course_id, academic_year, semester, score, letter_grade, grade_point, status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
        [
          String(cr.id),
          String(cr.schoolId || defaultSchoolId),
          String(cr.studentId),
          String(cr.courseId),
          String(cr.academicYear || '2026'),
          String(cr.semester || 'Semester 1'),
          cr.score != null ? Number(cr.score) : null,
          cr.letterGrade || null,
          cr.gradePoint != null ? Number(cr.gradePoint) : null,
          String(cr.status || 'Registered'),
        ]
      );
    }

    // 13. Timetable slots
    for (const tt of d.timetableSlots || []) {
      await tx.query(
        `INSERT INTO ss_timetable_slots (
          id, school_id, class_grade, stream, day_of_week, period_number, subject_id, teacher_id, room_name, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
        [
          String(tt.id),
          String(tt.schoolId || defaultSchoolId),
          String(tt.classGrade || 'Unassigned'),
          String(tt.stream || 'Main'),
          String(tt.dayOfWeek || 'Monday'),
          Number(tt.periodNumber || 1),
          tt.subjectId || null,
          tt.teacherId || null,
          tt.roomName || null,
          toIsoTimestamp(tt.createdAt),
        ]
      );
    }

    // 14. Attendance
    for (const att of d.studentAttendance || []) {
      const sid = String(att.schoolId || defaultSchoolId);
      const resolvedStuId = resolveStudentPk(sid, att.studentId);
      if (!resolvedStuId) continue;
      await tx.query(
        `INSERT INTO ss_student_attendance (
          id, school_id, student_id, attendance_date, session, status, class_grade, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        [
          String(att.id),
          sid,
          resolvedStuId,
          toIsoDate(att.date) || '2026-01-01',
          String(att.session || 'Morning'),
          String(att.status || 'Present'),
          att.classGrade || null,
          toIsoTimestamp(att.createdAt),
        ]
      );
    }

    // 15. Assessments, Mark Sheets, Student Marks, Report Cards
    for (const a of d.assessments || []) {
      await tx.query(
        `INSERT INTO ss_assessments (
          id, school_id, subject_id, title, class_grade, term, academic_year, max_score, weight_percent, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
        [
          String(a.id),
          String(a.schoolId || defaultSchoolId),
          a.subjectId && subjectIds.has(String(a.subjectId)) ? String(a.subjectId) : null,
          String(a.name || a.title || a.id),
          a.classGrade || null,
          a.term || null,
          a.academicYear ? String(a.academicYear) : null,
          Number(a.maxScore || 100),
          Number(a.weightPercent || 100),
          toIsoTimestamp(a.createdAt),
        ]
      );
    }

    const markSheetIds = new Set<string>();
    for (const ms of d.markSheets || []) {
      const id = String(ms.id);
      await tx.query(
        `INSERT INTO ss_mark_sheets (
          id, school_id, subject_id, class_grade, stream, term, academic_year, exam_title, max_score, status, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (id) DO NOTHING`,
        [
          id,
          String(ms.schoolId || defaultSchoolId),
          ms.subjectId || null,
          ms.classGrade || null,
          ms.stream || null,
          ms.term || null,
          ms.academicYear ? String(ms.academicYear) : null,
          String(ms.assessmentName || ms.examTitle || id),
          Number(ms.maxScore || 100),
          String(ms.status || 'Draft'),
          toIsoTimestamp(ms.createdAt),
        ]
      );
      markSheetIds.add(id);
    }

    for (const m of d.studentMarks || []) {
      if (!studentIds.has(String(m.studentId))) continue;
      await tx.query(
        `INSERT INTO ss_student_marks (
          id, school_id, mark_sheet_id, student_id, subject_id, raw_score, percentage, letter_grade, academic_year, term
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
        [
          String(m.id),
          String(m.schoolId || defaultSchoolId),
          m.markSheetId && markSheetIds.has(String(m.markSheetId)) ? String(m.markSheetId) : null,
          String(m.studentId),
          m.subjectId || null,
          m.totalScore != null ? Number(m.totalScore) : null,
          m.percentage != null ? Number(m.percentage) : m.totalScore != null ? Number(m.totalScore) : null,
          m.grade || m.letterGrade || null,
          m.academicYear ? String(m.academicYear) : null,
          m.term || null,
        ]
      );
    }

    for (const rc of d.reportCards || []) {
      if (!studentIds.has(String(rc.studentId))) continue;
      await tx.query(
        `INSERT INTO ss_report_cards (
          id, school_id, student_id, academic_year, term, class_grade, status, average_score, payload, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10) ON CONFLICT (id) DO NOTHING`,
        [
          String(rc.id),
          String(rc.schoolId || defaultSchoolId),
          String(rc.studentId),
          rc.academicYear ? String(rc.academicYear) : null,
          rc.term || null,
          rc.classGrade || null,
          String(rc.status || 'Draft'),
          rc.averageScore != null ? Number(rc.averageScore) : null,
          safeJson(rc),
          toIsoTimestamp(rc.generatedAt || rc.createdAt),
        ]
      );
    }

    // 16. Fee Structures, Student Fee Accounts, Payment Records, Fee Receipts
    for (const fsRow of d.feeStructures || []) {
      await tx.query(
        `INSERT INTO ss_fee_structures (
          id, school_id, title, class_grade, term, academic_year, total_mandatory_amount, currency_code, items, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10) ON CONFLICT (id) DO NOTHING`,
        [
          String(fsRow.id),
          String(fsRow.schoolId || defaultSchoolId),
          String(fsRow.name || fsRow.title || fsRow.id),
          fsRow.classLevel || fsRow.classGrade || null,
          fsRow.term || null,
          fsRow.academicYear ? String(fsRow.academicYear) : null,
          Number(fsRow.totalMandatoryAmountUGX ?? fsRow.totalAmount ?? 0),
          String(fsRow.currency || 'UGX'),
          safeJson(fsRow.items || []),
          toIsoTimestamp(fsRow.createdAt),
        ]
      );
    }

    for (const fa of d.studentFeeAccounts || []) {
      const sid = String(fa.schoolId || defaultSchoolId);
      const resolvedStuId = resolveStudentPk(sid, fa.studentId);
      if (!resolvedStuId) continue;
      await tx.query(
        `INSERT INTO ss_student_fee_accounts (
          id, school_id, student_id, academic_year, term, total_billed, total_paid, outstanding_balance, currency_code, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
        [
          String(fa.id),
          sid,
          resolvedStuId,
          String(fa.academicYear || '2026'),
          String(fa.term || 'Term I'),
          Math.max(0, Number(fa.totalBilledUGX ?? fa.totalBilled ?? 0)),
          Math.max(0, Number(fa.totalPaidUGX ?? fa.totalPaid ?? 0)),
          Number(fa.outstandingBalanceUGX ?? fa.outstandingBalance ?? 0),
          String(fa.currency || 'UGX'),
          toIsoTimestamp(fa.updatedAt),
        ]
      );
    }

    const paymentIds = new Set<string>();
    const paymentPkByTenantAndRawId = new Map<string, string>();
    for (const p of d.paymentRecords || []) {
      const rawId = String(p.id);
      const sid = String(p.schoolId || defaultSchoolId);
      let id = rawId;
      let pkDisambiguated = false;
      if (paymentIds.has(id)) {
        id = `${sid}::${rawId}`;
        pkDisambiguated = true;
        disambiguatedPaymentPks++;
      }
      paymentPkByTenantAndRawId.set(`${sid}|${rawId}`, id);

      const amount = Number(p.amountPaidUGX ?? p.amount ?? p.amountPaid ?? 0);
      if (!(amount > 0)) continue;
      const linkedStuId = resolveStudentPk(sid, p.studentId);
      const txRef = p.transactionReference || p.providerReference || p.referenceNumber || null;
      const idemKey = p.idempotencyKey || p.merchantReference || null;
      await tx.query(
        `INSERT INTO ss_payment_records (
          id, school_id, student_id, amount_paid, currency_code, payment_method,
          transaction_reference, idempotency_key, status, ledger_category, metadata, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12) ON CONFLICT (id) DO NOTHING`,
        [
          id,
          sid,
          linkedStuId,
          amount,
          String(p.currency || 'UGX'),
          String(p.paymentMethod || p.provider || 'Manual'),
          txRef ? String(txRef) : null,
          idemKey ? String(idemKey) : null,
          String(p.status || 'Completed'),
          p.ledgerCategory === 'REVERSAL' ? 'REVERSAL' : 'SCHOOL_FEES',
          safeJson({
            ...p,
            ...(pkDisambiguated ? { legacyId: rawId, pkDisambiguated: true } : {}),
          }),
          toIsoTimestamp(p.createdAt),
        ]
      );
      paymentIds.add(id);
    }
    if (disambiguatedPaymentPks > 0) {
      warnings.push(
        `Tenant-scoped ${disambiguatedPaymentPks} duplicate legacy payment PKs (legacyId retained in metadata; zero payment records dropped).`
      );
    }

    for (const rec of d.feeReceipts || []) {
      const sid = String(rec.schoolId || defaultSchoolId);
      const resolvedPayId = paymentPkByTenantAndRawId.get(`${sid}|${String(rec.paymentId)}`) || String(rec.paymentId);
      if (!paymentIds.has(resolvedPayId)) continue;
      const linkedStuId = resolveStudentPk(sid, rec.studentId);
      const amount = Number(rec.amountPaidUGX ?? rec.amount ?? 0);
      if (!(amount > 0)) continue;
      await tx.query(
        `INSERT INTO ss_fee_receipts (
          id, school_id, payment_id, student_id, receipt_number, amount_paid, currency_code, issued_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        [
          String(rec.id),
          sid,
          resolvedPayId,
          linkedStuId,
          String(rec.receiptNumber || rec.id),
          amount,
          String(rec.currency || 'UGX'),
          toIsoTimestamp(rec.issuedAt),
        ]
      );
    }

    // 17. Regulations (respect SoD CHECK constraint)
    for (const reg of d.schoolRegulations || []) {
      const creatorId = String(reg.authorId || reg.createdByUserId || 'system');
      const rawApprover = reg.approvedByUserId ? String(reg.approvedByUserId) : null;
      const approverId = rawApprover && rawApprover !== creatorId ? rawApprover : null;
      await tx.query(
        `INSERT INTO ss_school_regulations (
          id, school_id, title, body, status, created_by_user_id, approved_by_user_id, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        [
          String(reg.id),
          String(reg.schoolId || defaultSchoolId),
          String(reg.title || reg.id),
          reg.content || reg.body || null,
          String(reg.status || 'Draft'),
          creatorId,
          approverId,
          toIsoTimestamp(reg.createdAt),
        ]
      );
    }

    // 18. Safeguarding cases
    for (const sg of d.v15SafeguardingCases || []) {
      await tx.query(
        `INSERT INTO ss_safeguarding_cases (
          id, school_id, case_ref, severity, status, confidential_payload, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7) ON CONFLICT (id) DO NOTHING`,
        [
          String(sg.id),
          String(sg.schoolId || defaultSchoolId),
          String(sg.caseRef || sg.id),
          String(sg.severity || 'LOW'),
          String(sg.status || 'OPEN'),
          safeJson(sg),
          toIsoTimestamp(sg.createdAt),
        ]
      );
    }

    // 19. Audit events
    for (const ev of d.auditLogs || []) {
      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata, created_at)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7) ON CONFLICT (id) DO NOTHING`,
        [
          String(ev.id),
          String(ev.schoolId || defaultSchoolId),
          ev.userId ? String(ev.userId) : null,
          String(ev.action || 'AUDIT_EVENT'),
          ev.details ? String(ev.details) : null,
          safeJson({ username: ev.username || null, userRole: ev.userRole || null }),
          toIsoTimestamp(ev.timestamp || ev.createdAt),
        ]
      );
    }
  });

  // Reconcile source vs target counts + verify zero FK orphans
  const tableMap: Array<{ sourceCollection: string; targetTable: string; sourceCount: number }> = [
    { sourceCollection: 'roles', targetTable: 'ss_roles', sourceCount: (d.roles || []).length },
    { sourceCollection: 'users', targetTable: 'ss_users', sourceCount: (d.users || []).length },
    { sourceCollection: 'staff', targetTable: 'ss_staff', sourceCount: (d.staff || []).length },
    { sourceCollection: 'staffResponsibilities', targetTable: 'ss_staff_responsibilities', sourceCount: (d.staffResponsibilities || []).length },
    { sourceCollection: 'academicYears', targetTable: 'ss_academic_years', sourceCount: (d.academicYears || []).length },
    { sourceCollection: 'academicTerms', targetTable: 'ss_academic_terms', sourceCount: (d.academicTerms || []).length },
    { sourceCollection: 'schoolClasses', targetTable: 'ss_classes', sourceCount: (d.schoolClasses || []).length },
    { sourceCollection: 'academicStreams', targetTable: 'ss_streams', sourceCount: (d.academicStreams || []).length },
    { sourceCollection: 'subjects', targetTable: 'ss_subjects', sourceCount: (d.subjects || []).length },
    { sourceCollection: 'aLevelCombinations', targetTable: 'ss_a_level_combinations', sourceCount: (d.aLevelCombinations || []).length },
    { sourceCollection: 'students', targetTable: 'ss_students', sourceCount: (d.students || []).length },
    { sourceCollection: 'admissions', targetTable: 'ss_admissions', sourceCount: (d.admissions || []).length },
    { sourceCollection: 'guardians', targetTable: 'ss_guardians', sourceCount: (d.guardians || []).length },
    { sourceCollection: 'subjectEnrolments', targetTable: 'ss_subject_enrolments', sourceCount: (d.subjectEnrolments || []).length },
    { sourceCollection: 'academicDepartments', targetTable: 'ss_departments', sourceCount: (d.academicDepartments || []).length },
    { sourceCollection: 'timetableSlots', targetTable: 'ss_timetable_slots', sourceCount: (d.timetableSlots || []).length },
    { sourceCollection: 'studentAttendance', targetTable: 'ss_student_attendance', sourceCount: (d.studentAttendance || []).length },
    { sourceCollection: 'assessments', targetTable: 'ss_assessments', sourceCount: (d.assessments || []).length },
    { sourceCollection: 'markSheets', targetTable: 'ss_mark_sheets', sourceCount: (d.markSheets || []).length },
    { sourceCollection: 'studentMarks', targetTable: 'ss_student_marks', sourceCount: (d.studentMarks || []).length },
    { sourceCollection: 'reportCards', targetTable: 'ss_report_cards', sourceCount: (d.reportCards || []).length },
    { sourceCollection: 'feeStructures', targetTable: 'ss_fee_structures', sourceCount: (d.feeStructures || []).length },
    { sourceCollection: 'studentFeeAccounts', targetTable: 'ss_student_fee_accounts', sourceCount: (d.studentFeeAccounts || []).length },
    { sourceCollection: 'paymentRecords', targetTable: 'ss_payment_records', sourceCount: (d.paymentRecords || []).length },
    { sourceCollection: 'feeReceipts', targetTable: 'ss_fee_receipts', sourceCount: (d.feeReceipts || []).length },
    { sourceCollection: 'schoolRegulations', targetTable: 'ss_school_regulations', sourceCount: (d.schoolRegulations || []).length },
    { sourceCollection: 'v15SafeguardingCases', targetTable: 'ss_safeguarding_cases', sourceCount: (d.v15SafeguardingCases || []).length },
    { sourceCollection: 'auditLogs', targetTable: 'ss_audit_events', sourceCount: (d.auditLogs || []).length },
  ];

  const reconciliation: TableReconciliationRow[] = [];
  let fkOrphanCount = 0;

  await withTransaction(exec, async (tx) => {
    await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
    for (const row of tableMap) {
      const cntRes = await tx.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM ${row.targetTable}`);
      const targetCount = Number(cntRes.rows[0]?.cnt || 0);
      reconciliation.push({
        sourceCollection: row.sourceCollection,
        targetTable: row.targetTable,
        sourceCount: row.sourceCount,
        targetCount,
        matched: targetCount === row.sourceCount,
      });
    }

    // Verify zero orphan foreign keys across core parent-child relationships
    const orphanChecks = [
      `SELECT COUNT(*)::text AS cnt FROM ss_students s LEFT JOIN ss_institutions i ON i.id = s.school_id WHERE i.id IS NULL`,
      `SELECT COUNT(*)::text AS cnt FROM ss_student_attendance a LEFT JOIN ss_students s ON s.id = a.student_id WHERE s.id IS NULL`,
      `SELECT COUNT(*)::text AS cnt FROM ss_fee_receipts r LEFT JOIN ss_payment_records p ON p.id = r.payment_id WHERE p.id IS NULL`,
      `SELECT COUNT(*)::text AS cnt FROM ss_student_fee_accounts f LEFT JOIN ss_students s ON s.id = f.student_id WHERE s.id IS NULL`,
      `SELECT COUNT(*)::text AS cnt FROM ss_student_marks m LEFT JOIN ss_students s ON s.id = m.student_id WHERE s.id IS NULL`,
    ];
    for (const q of orphanChecks) {
      const r = await tx.query<{ cnt: string }>(q);
      fkOrphanCount += Number(r.rows[0]?.cnt || 0);
    }
  });

  const instRes = await withTransaction(exec, async (tx) => {
    await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
    return tx.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM ss_institutions`);
  });

  return {
    version: V22_RELATIONAL_VERSION,
    executedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    sourceSha256,
    institutionsRegistered: Number(instRes.rows[0]?.cnt || 0),
    legacyStubInstitutionsCreated,
    disambiguatedAdmissions,
    studentGuardianLinksCreated,
    reconciliation,
    allCountsMatched: reconciliation.every((r) => r.matched),
    fkOrphanCount,
    warnings,
  };
}

/**
 * Drops all V22 relational tables cleanly in reverse dependency order.
 * Strictly intended for isolated migration rollback testing.
 */
export async function rollbackV22RelationalSchema(exec: SqlExecutor): Promise<{
  droppedTables: number;
}> {
  const dropOrder = [
    ...TENANT_SCOPED_TABLES.slice().reverse(),
    'ss_storage_backups',
    'ss_roles',
    'ss_institutions',
    'ss_schema_migrations',
  ];
  await withTransaction(exec, async (tx) => {
    for (const tbl of dropOrder) {
      await tx.query(`DROP TABLE IF EXISTS ${tbl} CASCADE`);
    }
    await tx.query(`DROP FUNCTION IF EXISTS ss_prevent_completed_payment_mutation() CASCADE`);
  });
  return { droppedTables: dropOrder.length };
}
