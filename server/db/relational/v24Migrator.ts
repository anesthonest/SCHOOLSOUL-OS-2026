/**
 * SchoolSoul OS — V24.0 Idempotent Identity & Institution JSON-to-PostgreSQL Migrator
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Extends V22/V23 migration safely:
 * - Never writes plaintext OTP codes or reset tokens (digests with SHA-256)
 * - Never fabricates missing password hashes or silently upgrades broken records
 * - Records explicit conflicts for empty password hashes or unrecognized statuses
 * - Re-running produces zero duplicates (100% idempotent ON CONFLICT semantics)
 */

import crypto from 'crypto';
import type { ServerDBData } from '../store';
import { type SqlExecutor, withTransaction } from './storageEngine';
import { normalizeMembershipStatus, sha256Digest } from './v24Repositories';
import { isSectorFailure, resolveInstitutionSectorRecord } from '../../services/sectorResolution';

export interface V24MigrationSummary {
  institutionsUpserted: number;
  usersUpdated: number;
  membershipsUpserted: number;
  accountRequestsMigrated: number;
  recoveryRequestsMigrated: number;
  headteacherHistoryMigrated: number;
  institutionVerificationsMigrated: number;
  academicYearsUpserted: number;
  academicTermsUpserted: number;
  departmentsUpserted: number;
  conflicts: Array<{ entity: string; id: string; severity: 'WARN' | 'BLOCKER'; reason: string }>;
  durationMs: number;
}



export async function migrateV24IdentityDataToPostgres(
  db: ServerDBData,
  exec: SqlExecutor
): Promise<V24MigrationSummary> {
  const started = Date.now();
  const conflicts: V24MigrationSummary['conflicts'] = [];
  const mainSchoolId = db.schoolProfile?.id || 'school-ug-001';

  let institutionsUpserted = 0;
  let usersUpdated = 0;
  let membershipsUpserted = 0;
  let accountRequestsMigrated = 0;
  let recoveryRequestsMigrated = 0;
  let headteacherHistoryMigrated = 0;
  let institutionVerificationsMigrated = 0;
  let academicYearsUpserted = 0;
  let academicTermsUpserted = 0;
  let departmentsUpserted = 0;

  await withTransaction(exec, async (tx) => {
    await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);

    // 1. Enrich registered V17 institutions & main schoolProfile with V24 columns
    const insts: any[] = Array.isArray((db as any).v17Institutions) ? (db as any).v17Institutions : [];
    const seenInst = new Set<string>();
    for (const inst of insts) {
      if (!inst?.id) continue;
      seenInst.add(inst.id);
      const sectorRes = resolveInstitutionSectorRecord(inst);
      if (isSectorFailure(sectorRes)) {
        conflicts.push({
          entity: 'v17Institutions',
          id: String(inst.id),
          severity: 'BLOCKER',
          reason: `${sectorRes.code}: ${sectorRes.message}`,
        });
        continue;
      }
      const sector = sectorRes.sector;
      const isMain = inst.id === mainSchoolId;
      const src = isMain && db.schoolProfile ? { ...db.schoolProfile, ...inst } : inst;
      await tx.query(
        `INSERT INTO ss_institutions (
           id, name, operating_sector, institution_sub_type, sector_locked, country_code, country,
           currency_code, region, district, address, motto, phone, email, website, registration_number,
           logo_url, preferred_language, academic_period_system, grading_model, higher_ed_roles_enabled,
           status, is_demo, is_legacy_test, metadata, version
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,'ACTIVE',$22,FALSE,$23::jsonb,1)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           country = EXCLUDED.country,
           region = EXCLUDED.region,
           district = EXCLUDED.district,
           address = EXCLUDED.address,
           motto = EXCLUDED.motto,
           phone = EXCLUDED.phone,
           email = EXCLUDED.email,
           website = EXCLUDED.website,
           registration_number = EXCLUDED.registration_number,
           logo_url = EXCLUDED.logo_url,
           preferred_language = EXCLUDED.preferred_language,
           academic_period_system = EXCLUDED.academic_period_system,
           grading_model = EXCLUDED.grading_model,
           higher_ed_roles_enabled = EXCLUDED.higher_ed_roles_enabled,
           updated_at = NOW()`,
        [
          inst.id,
          src.schoolName || src.name || inst.id,
          sector,
          src.institutionSubType || null,
          Boolean(src.sectorLocked ?? true),
          String(src.countryCode || 'UG').toUpperCase(),
          src.country || 'Uganda',
          src.currency || 'UGX',
          src.region || 'Central',
          src.district || null,
          src.physicalAddress || src.address || null,
          src.motto || null,
          src.telephone || src.phone || null,
          src.email || null,
          src.website || null,
          src.registrationNumber || null,
          src.logoUrl || null,
          src.preferredLanguage || 'en',
          src.academicPeriodSystem || (sector === 'HIGHER_EDUCATION' ? 'SEMESTERS' : 'TERMS'),
          src.gradingModel || null,
          Boolean(src.higherEdRolesEnabled || sector === 'HIGHER_EDUCATION'),
          inst.id.toLowerCase().includes('demo'),
          JSON.stringify({ isConfigured: Boolean(src.isConfigured ?? true), registrationReference: src.registrationReference || null }),
        ]
      );
      institutionsUpserted++;
    }

    // 2. Ensure users have V24 identity columns + tenant membership rows (1:1)
    const users = Array.isArray(db.users) ? db.users : [];
    const userIds = new Set<string>();
    const emptyHashCountIds: string[] = [];
    const unusualStatusIds: string[] = [];

    for (const u of users) {
      if (!u?.id) continue;
      userIds.add(u.id);
      const schoolId = u.schoolId || mainSchoolId;
      // Ensure FK institution row exists for legacy user schoolIds
      if (!seenInst.has(schoolId)) {
        await tx.query(
          `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked, country_code, currency_code, status, is_demo, is_legacy_test)
           VALUES ($1,$2,'SECONDARY',TRUE,'UG','UGX','ACTIVE',FALSE,TRUE)
           ON CONFLICT (id) DO NOTHING`,
          [schoolId, `Legacy Institution (${schoolId})`]
        );
        seenInst.add(schoolId);
      }

      if (!u.passwordHash || String(u.passwordHash).trim() === '') {
        emptyHashCountIds.push(u.id);
      }
      const rawStatus = String(u.status || '').trim().toUpperCase();
      if (!['ACTIVE', 'PENDING_APPROVAL', 'PENDING APPROVAL', 'PENDING_VERIFICATION', 'SUSPENDED', 'REJECTED', 'REVOKED', 'INACTIVE'].includes(rawStatus)) {
        unusualStatusIds.push(u.id);
      }

      const secRoles = Array.isArray((u as any).secondaryRoles) ? (u as any).secondaryRoles : [];
      const memStatus = normalizeMembershipStatus(u.status);

      await tx.query(
        `UPDATE ss_users
         SET phone = COALESCE($1, phone),
             employee_number = COALESCE($2, employee_number),
             campus_id = COALESCE($3, campus_id),
             department = COALESCE($4, department),
             secondary_roles = $5::jsonb,
             approval_status = $6,
             rejection_reason = COALESCE($7, rejection_reason),
             failed_login_attempts = COALESCE($8, 0),
             lockout_until = $9,
             password_changed_at = $10,
             last_login_at = $11,
             version = COALESCE(version, 1)
         WHERE id = $12`,
        [
          (u as any).phone || null,
          (u as any).employeeNumber || null,
          (u as any).campusId || null,
          (u as any).department || null,
          JSON.stringify(secRoles),
          (u as any).approvalStatus || (memStatus === 'ACTIVE' ? 'APPROVED' : memStatus),
          (u as any).rejectionReason || null,
          Number((u as any).failedLoginAttempts || 0),
          (u as any).lockoutUntil || null,
          (u as any).passwordChangedAt || null,
          (u as any).lastLoginAt || null,
          u.id,
        ]
      );
      usersUpdated++;

      await tx.query(
        `INSERT INTO ss_tenant_memberships (
           id, school_id, user_id, role_name, secondary_roles, campus_id, department, status, is_primary
         ) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,TRUE)
         ON CONFLICT (school_id, user_id) DO UPDATE SET
           role_name = EXCLUDED.role_name,
           secondary_roles = EXCLUDED.secondary_roles,
           status = EXCLUDED.status,
           updated_at = NOW()`,
        [
          `mem-${schoolId}-${u.id}`,
          schoolId,
          u.id,
          u.role || 'Staff',
          JSON.stringify(secRoles),
          (u as any).campusId || null,
          (u as any).department || null,
          memStatus,
        ]
      );
      membershipsUpserted++;
    }

    if (emptyHashCountIds.length > 0) {
      conflicts.push({
        entity: 'ss_users',
        id: `${emptyHashCountIds.length}_records`,
        severity: 'WARN',
        reason: `${emptyHashCountIds.length} user record(s) have empty password_hash; left null without fabricating credentials.`,
      });
    }
    if (unusualStatusIds.length > 0) {
      conflicts.push({
        entity: 'ss_users',
        id: `${unusualStatusIds.length}_records`,
        severity: 'WARN',
        reason: `${unusualStatusIds.length} user record(s) had blank or non-standard status; normalized to ACTIVE in ss_tenant_memberships.`,
      });
    }

    // 3. Account requests (only migrate those whose user_id exists to respect FK; record orphans explicitly)
    const acctReqs: any[] = Array.isArray(db.accountRequests) ? db.accountRequests : [];
    const orphanedAcctReqIds: string[] = [];
    for (const r of acctReqs) {
      if (!r?.id || !r.userId || !userIds.has(r.userId)) {
        if (r?.id) orphanedAcctReqIds.push(r.id);
        continue;
      }
      const schoolId = r.schoolId || mainSchoolId;
      if (!seenInst.has(schoolId)) {
        await tx.query(
          `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked, country_code, currency_code, status, is_demo, is_legacy_test)
           VALUES ($1,$2,'SECONDARY',TRUE,'UG','UGX','ACTIVE',FALSE,TRUE)
           ON CONFLICT (id) DO NOTHING`,
          [schoolId, `Legacy Institution (${schoolId})`]
        );
        seenInst.add(schoolId);
      }
      const rawSt = String(r.status || 'PENDING_APPROVAL').toUpperCase();
      const status = ['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED', 'REVOKED'].includes(rawSt)
        ? rawSt
        : rawSt === 'PENDING' || rawSt === 'PENDING_VERIFICATION'
        ? 'PENDING_APPROVAL'
        : 'PENDING_APPROVAL';
      const decider = r.approvedBy || r.reviewedBy || null;
      const safeDecider = decider && decider !== r.userId ? decider : null;

      await tx.query(
        `INSERT INTO ss_account_requests (
           id, school_id, user_id, full_name, username, email, phone, requested_role, approved_role,
           status, requested_at, decided_by_user_id, decided_by_username, decided_at, decision_reason, metadata
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [
          r.id,
          schoolId,
          r.userId,
          r.fullName || r.username || 'Applicant',
          r.username || r.userId,
          r.email || null,
          r.phone || null,
          r.requestedRole || 'Teacher',
          r.approvedRole || r.effectiveRole || null,
          status,
          r.requestedAt || new Date().toISOString(),
          safeDecider,
          r.approvedByUsername || r.reviewerUsername || null,
          r.approvedAt || r.reviewedAt || null,
          r.decisionReason || r.rejectionReason || null,
          JSON.stringify({ department: r.department || null, memberCategory: r.memberCategory || null }),
        ]
      );
      accountRequestsMigrated++;
    }
    if (orphanedAcctReqIds.length > 0) {
      conflicts.push({
        entity: 'ss_account_requests',
        id: `${orphanedAcctReqIds.length}_orphans`,
        severity: 'WARN',
        reason: `${orphanedAcctReqIds.length} legacy account request(s) reference missing user_id records not in db.users; preserved in JSON source and excluded from FK table without fabricating users.`,
      });
    }

    // 4. Account recovery requests — NEVER store plaintext OTPs or reset tokens!
    const recReqs: any[] = Array.isArray(db.accountRecoveryRequests) ? db.accountRecoveryRequests : [];
    for (const r of recReqs) {
      if (!r?.id) continue;
      const schoolId = r.schoolId || mainSchoolId;
      if (!seenInst.has(schoolId)) {
        await tx.query(
          `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked, country_code, currency_code, status, is_demo, is_legacy_test)
           VALUES ($1,$2,'SECONDARY',TRUE,'UG','UGX','ACTIVE',FALSE,TRUE)
           ON CONFLICT (id) DO NOTHING`,
          [schoolId, `Legacy Institution (${schoolId})`]
        );
        seenInst.add(schoolId);
      }
      const rawSt = String(r.status || 'PENDING_VERIFICATION').toUpperCase();
      const status = ['PENDING_VERIFICATION', 'OTP_VERIFIED', 'COMPLETED', 'EXPIRED', 'REJECTED'].includes(rawSt)
        ? rawSt
        : rawSt === 'VERIFIED'
        ? 'OTP_VERIFIED'
        : 'PENDING_VERIFICATION';
      const userId = r.targetUserId && userIds.has(r.targetUserId) ? r.targetUserId : null;
      const safeOtpHash = r.otpCodeHash
        ? String(r.otpCodeHash).length === 64 && /^[a-f0-9]+$/i.test(String(r.otpCodeHash))
          ? String(r.otpCodeHash)
          : sha256Digest(String(r.otpCodeHash))
        : null;
      const safeResetHash = r.resetTokenHash
        ? String(r.resetTokenHash).length === 64 && /^[a-f0-9]+$/i.test(String(r.resetTokenHash))
          ? String(r.resetTokenHash)
          : sha256Digest(String(r.resetTokenHash))
        : null;

      await tx.query(
        `INSERT INTO ss_account_recovery_requests (
           id, school_id, user_id, identifier, channel, status,
           otp_code_hash, otp_expires_at, otp_attempts, reset_token_hash, reset_token_expires_at,
           metadata, created_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13)
         ON CONFLICT (id) DO NOTHING`,
        [
          r.id,
          schoolId,
          userId,
          r.identifier || 'unknown',
          r.channel || 'EMAIL',
          status,
          safeOtpHash,
          r.otpExpiry || null,
          Number(r.otpAttempts || 0),
          safeResetHash,
          r.resetTokenExpiry || null,
          JSON.stringify({ recoveryType: r.recoveryType || 'FORGOT_PASSWORD', fullName: r.fullName || null }),
          r.createdAt || r.requestedAt || new Date().toISOString(),
        ]
      );
      recoveryRequestsMigrated++;
    }

    // 5. Headteacher tenure history
    const htHist: any[] = Array.isArray(db.headteacherHistory) ? db.headteacherHistory : [];
    for (const h of htHist) {
      if (!h?.id) continue;
      const schoolId = h.schoolId || mainSchoolId;
      if (!seenInst.has(schoolId)) {
        await tx.query(
          `INSERT INTO ss_institutions (id, name, operating_sector, sector_locked, country_code, currency_code, status, is_demo, is_legacy_test)
           VALUES ($1,$2,'SECONDARY',TRUE,'UG','UGX','ACTIVE',FALSE,TRUE)
           ON CONFLICT (id) DO NOTHING`,
          [schoolId, `Legacy Institution (${schoolId})`]
        );
        seenInst.add(schoolId);
      }
      await tx.query(
        `INSERT INTO ss_headteacher_history (
           id, school_id, headteacher_user_id, headteacher_name, start_date, end_date,
           appointment_reason, transition_type, is_current, recorded_by_user_id, metadata, created_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12)
         ON CONFLICT (id) DO NOTHING`,
        [
          h.id,
          schoolId,
          h.headteacherUserId || null,
          h.fullName || h.username || 'Headteacher',
          h.startDate || null,
          h.endDate || null,
          h.successionReason || h.handoverNotes || null,
          h.transitionType || 'SUCCESSION',
          Boolean(h.isCurrent),
          h.approvedByUserId || null,
          JSON.stringify({ username: h.username || null, email: h.email || null }),
          h.createdAt || new Date().toISOString(),
        ]
      );
      headteacherHistoryMigrated++;
    }

    // 6. V19 Institution verification records (if any)
    const verifications: any[] = Array.isArray((db as any).v19InstitutionVerifications)
      ? (db as any).v19InstitutionVerifications
      : [];
    for (const v of verifications) {
      if (!v?.id || !v?.schoolId || !seenInst.has(v.schoolId)) continue;
      const rawSt = String(v.status || 'PENDING').toUpperCase();
      const status = ['PENDING', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED'].includes(rawSt) ? rawSt : 'PENDING';
      await tx.query(
        `INSERT INTO ss_institution_verifications (id, school_id, verification_type, status, notes, evidence_metadata)
         VALUES ($1,$2,'INSTITUTION_IDENTITY',$3,$4,$5::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [v.id, v.schoolId, status, v.accreditationDisclaimer || null, JSON.stringify({ schoolName: v.schoolName || null })]
      );
      institutionVerificationsMigrated++;
    }

    // 7. Academic Years, Terms, Departments (idempotent upsert)
    const years: any[] = Array.isArray(db.academicYears) ? db.academicYears : [];
    for (const y of years) {
      const yName = y.year || y.yearName || y.name;
      if (!y?.id || !yName) continue;
      const schoolId = y.schoolId || mainSchoolId;
      await tx.query(
        `INSERT INTO ss_academic_years (id, school_id, year_name, is_active, start_date, end_date, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (school_id, year_name) DO UPDATE SET is_active = EXCLUDED.is_active`,
        [y.id, schoolId, String(yName), Boolean(y.isCurrent || y.isActive), y.startDate || null, y.endDate || null, y.status || 'ACTIVE']
      );
      academicYearsUpserted++;
    }

    const terms: any[] = Array.isArray(db.academicTerms) ? db.academicTerms : [];
    for (const t of terms) {
      const tName = t.termName || t.name;
      if (!t?.id || !tName) continue;
      const schoolId = t.schoolId || mainSchoolId;
      await tx.query(
        `INSERT INTO ss_academic_terms (id, school_id, term_name, academic_year, is_active, start_date, end_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO UPDATE SET is_active = EXCLUDED.is_active`,
        [t.id, schoolId, String(tName), t.academicYear || null, Boolean(t.isCurrent || t.isActive), t.startDate || null, t.endDate || null]
      );
      academicTermsUpserted++;
    }

    const depts: any[] = Array.isArray((db as any).academicDepartments) ? (db as any).academicDepartments : [];
    for (const d of depts) {
      if (!d?.id || !(d.name || d.departmentName)) continue;
      const schoolId = d.schoolId || mainSchoolId;
      await tx.query(
        `INSERT INTO ss_departments (id, school_id, code, name)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
        [d.id, schoolId, d.code || null, d.name || d.departmentName]
      );
      departmentsUpserted++;
    }

    // Record checksum event inside migrations metadata
    const checksum = crypto
      .createHash('sha256')
      .update(`${usersUpdated}:${membershipsUpserted}:${accountRequestsMigrated}:${recoveryRequestsMigrated}:${headteacherHistoryMigrated}`)
      .digest('hex');
    await tx.query(
      `UPDATE ss_schema_migrations SET checksum_sha256 = $1 WHERE version = '2026.24.0'`,
      [checksum]
    );
  });

  return {
    institutionsUpserted,
    usersUpdated,
    membershipsUpserted,
    accountRequestsMigrated,
    recoveryRequestsMigrated,
    headteacherHistoryMigrated,
    institutionVerificationsMigrated,
    academicYearsUpserted,
    academicTermsUpserted,
    departmentsUpserted,
    conflicts,
    durationMs: Date.now() - started,
  };
}
