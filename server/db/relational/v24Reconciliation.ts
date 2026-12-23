/**
 * SchoolSoul OS — V24.0 Identity & Institution Reconciliation Service
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Compares live JSON source counts against migrated PostgreSQL relational tables,
 * verifies zero plaintext OTPs or reset tokens, zero FK orphans, zero cross-tenant
 * mismatches, and reports honest reconciliation discrepancies.
 */

import type { ServerDBData } from '../store';
import { type SqlExecutor, withTransaction } from './storageEngine';

export interface V24ReconciliationReport {
  checkedAt: string;
  sourceUsers: number;
  targetUsers: number;
  targetMemberships: number;
  sourceInstitutions: number;
  targetRegisteredInstitutions: number;
  targetTotalInstitutions: number;
  sourceAccountRequests: number;
  sourceLinkableAccountRequests: number;
  orphanedSourceAccountRequests: number;
  targetAccountRequests: number;
  sourceRecoveryRequests: number;
  targetRecoveryRequests: number;
  sourceHeadteacherHistory: number;
  targetHeadteacherHistory: number;
  sourceAcademicYears: number;
  targetAcademicYears: number;
  sourceAcademicTerms: number;
  targetAcademicTerms: number;
  sourceDepartments: number;
  targetDepartments: number;
  sourceRoles: number;
  targetRoles: number;
  plaintextOtpCount: number;
  plaintextResetTokenCount: number;
  fkOrphanCount: number;
  tenantMismatchCount: number;
  emptyPasswordHashUsers: number;
  unusualStatusUsers: number;
  discrepancies: string[];
  passed: boolean;
}

export async function runV24Reconciliation(
  db: ServerDBData,
  exec: SqlExecutor
): Promise<V24ReconciliationReport> {
  const sourceUsers = (db.users || []).length;
  const userIds = new Set((db.users || []).map((u) => u.id));
  const sourceInstitutions = Array.isArray((db as any).v17Institutions) ? (db as any).v17Institutions.length : 0;
  const sourceAccountRequests = (db.accountRequests || []).length;
  const sourceLinkableAccountRequests = (db.accountRequests || []).filter((r: any) => r?.id && r.userId && userIds.has(r.userId)).length;
  const orphanedSourceAccountRequests = sourceAccountRequests - sourceLinkableAccountRequests;
  const sourceRecoveryRequests = (db.accountRecoveryRequests || []).length;
  const sourceHeadteacherHistory = (db.headteacherHistory || []).length;
  const sourceAcademicYears = (db.academicYears || []).length;
  const sourceAcademicTerms = (db.academicTerms || []).length;
  const sourceDepartments = Array.isArray((db as any).academicDepartments) ? (db as any).academicDepartments.length : 0;
  const sourceRoles = (db.roles || []).length;

  const emptyPasswordHashUsers = (db.users || []).filter(
    (u) => !u.passwordHash || String(u.passwordHash).trim() === ''
  ).length;
  const unusualStatusUsers = (db.users || []).filter((u) => {
    const raw = String(u.status || '').trim().toUpperCase();
    return !['ACTIVE', 'PENDING_APPROVAL', 'PENDING APPROVAL', 'PENDING_VERIFICATION', 'SUSPENDED', 'REJECTED', 'REVOKED', 'INACTIVE'].includes(raw);
  }).length;

  const stats = await withTransaction(exec, async (tx) => {
    await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);

    const countOf = async (sql: string) => {
      const r = await tx.query<{ cnt: string }>(sql);
      return Number(r.rows[0]?.cnt || 0);
    };

    const targetUsers = await countOf(`SELECT COUNT(*)::text AS cnt FROM ss_users`);
    const targetMemberships = await countOf(`SELECT COUNT(*)::text AS cnt FROM ss_tenant_memberships`);
    const targetRegisteredInstitutions = await countOf(
      `SELECT COUNT(*)::text AS cnt FROM ss_institutions WHERE COALESCE(is_legacy_test, FALSE) = FALSE`
    );
    const targetTotalInstitutions = await countOf(`SELECT COUNT(*)::text AS cnt FROM ss_institutions`);
    const targetAccountRequests = await countOf(`SELECT COUNT(*)::text AS cnt FROM ss_account_requests`);
    const targetRecoveryRequests = await countOf(`SELECT COUNT(*)::text AS cnt FROM ss_account_recovery_requests`);
    const targetHeadteacherHistory = await countOf(`SELECT COUNT(*)::text AS cnt FROM ss_headteacher_history`);
    const targetAcademicYears = await countOf(`SELECT COUNT(*)::text AS cnt FROM ss_academic_years`);
    const targetAcademicTerms = await countOf(`SELECT COUNT(*)::text AS cnt FROM ss_academic_terms`);
    const targetDepartments = await countOf(`SELECT COUNT(*)::text AS cnt FROM ss_departments`);
    const targetRoles = await countOf(`SELECT COUNT(*)::text AS cnt FROM ss_roles`);

    // Security check: any OTP/reset token value that is NOT a 64-char hex SHA-256 digest counts as plaintext leak
    const plaintextOtpCount = await countOf(
      `SELECT COUNT(*)::text AS cnt FROM ss_account_recovery_requests
       WHERE otp_code_hash IS NOT NULL AND otp_code_hash !~ '^[a-fA-F0-9]{64}$'`
    );
    const plaintextResetTokenCount = await countOf(
      `SELECT COUNT(*)::text AS cnt FROM ss_account_recovery_requests
       WHERE reset_token_hash IS NOT NULL AND reset_token_hash !~ '^[a-fA-F0-9]{64}$'`
    );

    // Referential integrity & tenant match checks
    const orphanMemberships = await countOf(
      `SELECT COUNT(*)::text AS cnt FROM ss_tenant_memberships m
       LEFT JOIN ss_users u ON u.id = m.user_id
       WHERE u.id IS NULL`
    );
    const orphanAcctReqs = await countOf(
      `SELECT COUNT(*)::text AS cnt FROM ss_account_requests r
       LEFT JOIN ss_users u ON u.id = r.user_id
       WHERE u.id IS NULL`
    );
    const tenantMismatchCount = await countOf(
      `SELECT COUNT(*)::text AS cnt FROM ss_tenant_memberships m
       JOIN ss_users u ON u.id = m.user_id
       WHERE m.school_id <> u.school_id`
    );

    return {
      targetUsers,
      targetMemberships,
      targetRegisteredInstitutions,
      targetTotalInstitutions,
      targetAccountRequests,
      targetRecoveryRequests,
      targetHeadteacherHistory,
      targetAcademicYears,
      targetAcademicTerms,
      targetDepartments,
      targetRoles,
      plaintextOtpCount,
      plaintextResetTokenCount,
      fkOrphanCount: orphanMemberships + orphanAcctReqs,
      tenantMismatchCount,
    };
  });

  const discrepancies: string[] = [];
  if (stats.targetUsers !== sourceUsers) discrepancies.push(`Users mismatch: source=${sourceUsers}, target=${stats.targetUsers}`);
  if (stats.targetMemberships !== stats.targetUsers) discrepancies.push(`Memberships mismatch: users=${stats.targetUsers}, memberships=${stats.targetMemberships}`);
  if (stats.targetRegisteredInstitutions < sourceInstitutions) {
    discrepancies.push(`Registered institutions mismatch: source=${sourceInstitutions}, target=${stats.targetRegisteredInstitutions}`);
  }
  if (stats.targetAccountRequests !== sourceLinkableAccountRequests) {
    discrepancies.push(`Linkable account requests mismatch: linkable=${sourceLinkableAccountRequests}, target=${stats.targetAccountRequests}`);
  }
  if (stats.targetRecoveryRequests !== sourceRecoveryRequests) {
    discrepancies.push(`Recovery requests mismatch: source=${sourceRecoveryRequests}, target=${stats.targetRecoveryRequests}`);
  }
  if (stats.targetHeadteacherHistory !== sourceHeadteacherHistory) {
    discrepancies.push(`Headteacher history mismatch: source=${sourceHeadteacherHistory}, target=${stats.targetHeadteacherHistory}`);
  }
  if (stats.targetAcademicYears !== sourceAcademicYears) {
    discrepancies.push(`Academic years mismatch: source=${sourceAcademicYears}, target=${stats.targetAcademicYears}`);
  }
  if (stats.targetAcademicTerms !== sourceAcademicTerms) {
    discrepancies.push(`Academic terms mismatch: source=${sourceAcademicTerms}, target=${stats.targetAcademicTerms}`);
  }
  if (stats.targetDepartments !== sourceDepartments) {
    discrepancies.push(`Departments mismatch: source=${sourceDepartments}, target=${stats.targetDepartments}`);
  }
  if (stats.plaintextOtpCount > 0) discrepancies.push(`SECURITY: ${stats.plaintextOtpCount} plaintext OTP(s) detected.`);
  if (stats.plaintextResetTokenCount > 0) discrepancies.push(`SECURITY: ${stats.plaintextResetTokenCount} plaintext reset token(s) detected.`);
  if (stats.fkOrphanCount > 0) discrepancies.push(`FK orphan(s) detected: ${stats.fkOrphanCount}`);
  if (stats.tenantMismatchCount > 0) discrepancies.push(`Cross-tenant membership mismatch(es): ${stats.tenantMismatchCount}`);

  return {
    checkedAt: new Date().toISOString(),
    sourceUsers,
    sourceInstitutions,
    sourceAccountRequests,
    sourceLinkableAccountRequests,
    orphanedSourceAccountRequests,
    sourceRecoveryRequests,
    sourceHeadteacherHistory,
    sourceAcademicYears,
    sourceAcademicTerms,
    sourceDepartments,
    sourceRoles,
    ...stats,
    emptyPasswordHashUsers,
    unusualStatusUsers,
    discrepancies,
    passed: discrepancies.length === 0,
  };
}
