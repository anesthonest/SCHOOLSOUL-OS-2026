/**
 * SchoolSoul OS — V24.0 Identity, Institution & Access Management PostgreSQL Repositories
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Enforces:
 * - Parameterized SQL (zero string interpolation of user input)
 * - Server-authoritative tenant scoping via withTenantContext(exec, schoolId, ...)
 * - Non-plaintext storage for passwords, refresh tokens, OTP codes, and reset tokens (SHA-256 digests)
 * - Optimistic concurrency (version column) on users & institutions
 * - Database-enforced Segregation of Duties (chk_ss_acct_req_sod)
 * - Automatic session revocation on logout, suspend, revoke, password change, and password reset
 */

import crypto from 'crypto';
import { type SqlExecutor, withTenantContext, withTransaction } from './storageEngine';

export function sha256Digest(raw: string): string {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

export function maskIdentifier(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return 'unknown';
  if (s.includes('@')) {
    const [local, domain] = s.split('@');
    return `${(local || '').slice(0, 2)}***@${domain || ''}`;
  }
  if (s.length <= 4) return '***';
  return `${s.slice(0, 2)}***${s.slice(-2)}`;
}

export function normalizeMembershipStatus(raw?: string | null): string {
  const s = String(raw || 'ACTIVE').trim().toUpperCase();
  if (s === 'ACTIVE' || s === 'APPROVED') return 'ACTIVE';
  if (s === 'PENDING_APPROVAL' || s === 'PENDING APPROVAL' || s === 'PENDING') return 'PENDING_APPROVAL';
  if (s === 'PENDING_VERIFICATION' || s === 'PENDING VERIFICATION') return 'PENDING_VERIFICATION';
  if (s === 'SUSPENDED') return 'SUSPENDED';
  if (s === 'REJECTED') return 'REJECTED';
  if (s === 'REVOKED') return 'REVOKED';
  if (s === 'INACTIVE') return 'INACTIVE';
  return 'ACTIVE';
}

export function mapDbUserToSafe(r: any) {
  if (!r) return null;
  const meta = r.metadata && typeof r.metadata === 'object' ? r.metadata : {};
  return {
    id: r.id,
    schoolId: r.school_id,
    roleId: r.role_id || undefined,
    role: r.role_name,
    secondaryRoles: Array.isArray(r.secondary_roles) ? r.secondary_roles : [],
    username: r.username,
    email: r.email || '',
    phone: r.phone || '',
    fullName: r.full_name,
    employeeNumber: r.employee_number || '',
    campusId: r.campus_id || undefined,
    department: r.department || undefined,
    status: r.status,
    approvalStatus: r.approval_status || (r.status === 'Active' ? 'APPROVED' : r.status),
    rejectionReason: r.rejection_reason || undefined,
    operatingSector: r.operating_sector,
    matchedStudentId: r.matched_student_id || undefined,
    linkedChildrenIds: Array.isArray(meta.linkedChildrenIds) ? meta.linkedChildrenIds : undefined,
    failedLoginAttempts: Number(r.failed_login_attempts || 0),
    lockoutUntil: r.lockout_until ? new Date(r.lockout_until).toISOString() : undefined,
    passwordChangedAt: r.password_changed_at ? new Date(r.password_changed_at).toISOString() : undefined,
    lastLoginAt: r.last_login_at ? new Date(r.last_login_at).toISOString() : undefined,
    preferences: r.preferences && typeof r.preferences === 'object' ? r.preferences : {},
    version: Number(r.version || 1),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : undefined,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : undefined,
  };
}

export function mapDbInstitutionToProfile(r: any) {
  if (!r) return null;
  const meta = r.metadata && typeof r.metadata === 'object' ? r.metadata : {};
  const sector = r.operating_sector;
  return {
    ...meta,
    id: r.id,
    schoolName: r.name,
    name: r.name,
    operatingSector: sector,
    educationSector: sector,
    supportedSectors: [sector],
    institutionSubType: r.institution_sub_type || meta.institutionSubType,
    sectorLocked: Boolean(r.sector_locked ?? true),
    countryCode: r.country_code || 'UG',
    country: r.country || meta.country || 'Uganda',
    currency: r.currency_code || meta.currency || 'UGX',
    currencyCode: r.currency_code || meta.currency || 'UGX',
    region: r.region || meta.region || '',
    district: r.district || meta.district || '',
    physicalAddress: r.address || meta.physicalAddress || '',
    address: r.address || meta.physicalAddress || '',
    motto: r.motto || meta.motto || '',
    telephone: r.phone || meta.telephone || '',
    phone: r.phone || meta.telephone || '',
    email: r.email || meta.email || '',
    website: r.website || meta.website || '',
    registrationNumber: r.registration_number || meta.registrationNumber || '',
    logoUrl: r.logo_url || meta.logoUrl || '',
    preferredLanguage: r.preferred_language || meta.preferredLanguage || 'en',
    academicPeriodSystem: r.academic_period_system || meta.academicPeriodSystem || 'TERMS',
    gradingModel: r.grading_model || meta.gradingModel,
    higherEdRolesEnabled: Boolean(r.higher_ed_roles_enabled ?? sector === 'HIGHER_EDUCATION'),
    status: r.status || 'ACTIVE',
    isDemo: Boolean(r.is_demo),
    isConfigured: Boolean(meta.isConfigured ?? r.status === 'ACTIVE'),
    version: Number(r.version || 1),
    verifiedAt: r.verified_at ? new Date(r.verified_at).toISOString() : undefined,
    provisionedAt: r.provisioned_at ? new Date(r.provisioned_at).toISOString() : undefined,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : undefined,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : undefined,
  };
}

function mapDbAccountRequest(r: any) {
  const meta = r.metadata && typeof r.metadata === 'object' ? r.metadata : {};
  return {
    ...meta,
    id: r.id,
    schoolId: r.school_id,
    userId: r.user_id,
    fullName: r.full_name,
    username: r.username,
    email: r.email || '',
    phone: r.phone || '',
    requestedRole: r.requested_role,
    approvedRole: r.approved_role || undefined,
    effectiveRole: r.approved_role || undefined,
    status: r.status,
    requestedAt: r.requested_at ? new Date(r.requested_at).toISOString() : undefined,
    reviewedBy: r.decided_by_user_id || undefined,
    reviewerUsername: r.decided_by_username || undefined,
    reviewedAt: r.decided_at ? new Date(r.decided_at).toISOString() : undefined,
    decisionReason: r.decision_reason || undefined,
    rejectionReason: r.status === 'REJECTED' ? r.decision_reason || undefined : undefined,
  };
}

function mapDbRecoveryRequest(r: any) {
  const meta = r.metadata && typeof r.metadata === 'object' ? r.metadata : {};
  return {
    ...meta,
    id: r.id,
    schoolId: r.school_id,
    targetUserId: r.user_id || undefined,
    identifier: r.identifier,
    channel: r.channel,
    status: r.status,
    otpAttempts: Number(r.otp_attempts || 0),
    otpExpiry: r.otp_expires_at ? new Date(r.otp_expires_at).toISOString() : undefined,
    resetTokenExpiry: r.reset_token_expires_at ? new Date(r.reset_token_expires_at).toISOString() : undefined,
    verifiedAt: r.verified_at ? new Date(r.verified_at).toISOString() : undefined,
    completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : undefined,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : undefined,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : undefined,
  };
}

export const v24Repo = {
  // -------------------------------------------------------------------------
  // Auth Security Events (append-only, never logs secrets)
  // -------------------------------------------------------------------------
  async logAuthSecurityEvent(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      userId?: string | null;
      eventType: string;
      outcome: 'SUCCESS' | 'FAILURE' | 'BLOCKED' | 'INFO';
      identifier?: string | null;
      ipAddress?: string | null;
      details?: string;
      metadata?: Record<string, any>;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = `ase-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      await tx.query(
        `INSERT INTO ss_auth_security_events
           (id, school_id, user_id, event_type, outcome, identifier_masked, ip_address, details, metadata)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
        [
          id,
          schoolId,
          input.userId || null,
          input.eventType,
          input.outcome,
          maskIdentifier(input.identifier),
          input.ipAddress || null,
          input.details || null,
          JSON.stringify(input.metadata || {}),
        ]
      );
      return id;
    });
  },

  // -------------------------------------------------------------------------
  // User lookup & authentication (bypassRls scoped strictly to credential lookup)
  // -------------------------------------------------------------------------
  async findUserForLogin(exec: SqlExecutor, identifier: string, schoolId?: string) {
    const clean = String(identifier || '').trim().toLowerCase();
    return withTransaction(exec, async (tx) => {
      await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
      const params: any[] = [clean];
      let where = `(LOWER(u.username) = $1 OR (u.email IS NOT NULL AND LOWER(u.email) = $1))`;
      if (schoolId) {
        params.push(schoolId);
        where += ` AND u.school_id = $2`;
      }
      const res = await tx.query(
        `SELECT u.*, m.status AS membership_status, m.role_name AS membership_role, m.secondary_roles AS membership_secondary_roles
         FROM ss_users u
         LEFT JOIN ss_tenant_memberships m ON m.school_id = u.school_id AND m.user_id = u.id
         WHERE ${where}
         ORDER BY u.created_at ASC
         LIMIT 1`,
        params
      );
      return res.rows[0] || null;
    });
  },

  async findUserByIdInTenant(exec: SqlExecutor, schoolId: string, userId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT * FROM ss_users WHERE id = $1 AND school_id = $2`,
        [userId, schoolId]
      );
      return res.rows[0] || null;
    });
  },

  async findUserByIdBypassRls(exec: SqlExecutor, userId: string) {
    return withTransaction(exec, async (tx) => {
      await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
      const res = await tx.query(
        `SELECT u.*, m.status AS membership_status
         FROM ss_users u
         LEFT JOIN ss_tenant_memberships m ON m.school_id = u.school_id AND m.user_id = u.id
         WHERE u.id = $1`,
        [userId]
      );
      return res.rows[0] || null;
    });
  },

  async recordFailedLoginTx(
    exec: SqlExecutor,
    schoolId: string,
    userId: string,
    identifier: string,
    ipAddress?: string
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `UPDATE ss_users
         SET failed_login_attempts = COALESCE(failed_login_attempts, 0) + 1,
             lockout_until = CASE
               WHEN COALESCE(failed_login_attempts, 0) + 1 >= 5 THEN NOW() + INTERVAL '15 minutes'
               ELSE lockout_until
             END,
             updated_at = NOW()
         WHERE id = $1 AND school_id = $2
         RETURNING failed_login_attempts, lockout_until, username, role_name`,
        [userId, schoolId]
      );
      const row = res.rows[0];
      const attempts = Number(row?.failed_login_attempts || 1);
      const locked = Boolean(row?.lockout_until && new Date(row.lockout_until) > new Date());
      await tx.query(
        `INSERT INTO ss_auth_security_events
           (id, school_id, user_id, event_type, outcome, identifier_masked, ip_address, details)
         VALUES ($1,$2,$3,$4,'FAILURE',$5,$6,$7)`,
        [
          `ase-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          schoolId,
          userId,
          locked ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED',
          maskIdentifier(identifier),
          ipAddress || null,
          `Failed login attempt (${attempts}/5).${locked ? ' Locked for 15 minutes.' : ''}`,
        ]
      );
      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'LOGIN_FAILED',$4,$5::jsonb)`,
        [
          `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          schoolId,
          userId,
          `Failed login attempt (${attempts}/5).`,
          JSON.stringify({ username: row?.username || 'user', userRole: row?.role_name || 'User' }),
        ]
      );
      return { failedAttempts: attempts, locked, lockoutUntil: row?.lockout_until || null };
    });
  },

  async completeLoginWithSessionTx(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      userId: string;
      username: string;
      roleName: string;
      tokenJti: string;
      refreshTokenRaw: string;
      expiresAt: Date;
      rehashedPassword?: string;
      ipAddress?: string;
      userAgent?: string;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      if (input.rehashedPassword) {
        await tx.query(
          `UPDATE ss_users
           SET password_hash = $1, failed_login_attempts = 0, lockout_until = NULL, last_login_at = NOW(), updated_at = NOW()
           WHERE id = $2 AND school_id = $3`,
          [input.rehashedPassword, input.userId, schoolId]
        );
      } else {
        await tx.query(
          `UPDATE ss_users
           SET failed_login_attempts = 0, lockout_until = NULL, last_login_at = NOW(), updated_at = NOW()
           WHERE id = $1 AND school_id = $2`,
          [input.userId, schoolId]
        );
      }

      const sessionId = `ses-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      await tx.query(
        `INSERT INTO ss_user_sessions
           (id, school_id, user_id, token_jti, refresh_token_hash, status, ip_address, user_agent, expires_at)
         VALUES ($1,$2,$3,$4,$5,'ACTIVE',$6,$7,$8)`,
        [
          sessionId,
          schoolId,
          input.userId,
          input.tokenJti,
          sha256Digest(input.refreshTokenRaw),
          input.ipAddress || null,
          input.userAgent || null,
          input.expiresAt.toISOString(),
        ]
      );

      await tx.query(
        `INSERT INTO ss_auth_security_events
           (id, school_id, user_id, event_type, outcome, identifier_masked, ip_address, details)
         VALUES ($1,$2,$3,'LOGIN_SUCCESS','SUCCESS',$4,$5,$6)`,
        [
          `ase-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          schoolId,
          input.userId,
          maskIdentifier(input.username),
          input.ipAddress || null,
          `Authenticated (${input.roleName}) with session ${sessionId}`,
        ]
      );

      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'LOGIN_SUCCESS',$4,$5::jsonb)`,
        [
          `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          schoolId,
          input.userId,
          `User logged in successfully (${input.roleName})`,
          JSON.stringify({ username: input.username, userRole: input.roleName }),
        ]
      );

      return { sessionId };
    });
  },

  // -------------------------------------------------------------------------
  // Session validation, rotation, and revocation
  // -------------------------------------------------------------------------
  async validateSessionState(exec: SqlExecutor, schoolId: string, userId: string, tokenJti?: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const migRes = await tx.query(
        `SELECT 1 FROM ss_schema_migrations WHERE version = '2026.24.0' LIMIT 1`
      );
      const hasV24Schema = (migRes.rows?.length || 0) > 0;

      if (!hasV24Schema) {
        // Pre-V24 (V23.0) schema compatibility: still validate user status directly in PostgreSQL
        const userRes = await tx.query(
          `SELECT id, status FROM ss_users WHERE id = $1 AND school_id = $2`,
          [userId, schoolId]
        );
        return { user: userRes.rows[0] || null, session: null };
      }

      const userRes = await tx.query(
        `SELECT u.id, u.status, u.password_changed_at, m.status AS membership_status
         FROM ss_users u
         LEFT JOIN ss_tenant_memberships m ON m.school_id = u.school_id AND m.user_id = u.id
         WHERE u.id = $1 AND u.school_id = $2`,
        [userId, schoolId]
      );
      const user = userRes.rows[0] || null;
      let session: any = null;
      if (tokenJti) {
        const sesRes = await tx.query(
          `SELECT id, status, expires_at, revoked_at FROM ss_user_sessions
           WHERE token_jti = $1 AND school_id = $2 AND user_id = $3`,
          [tokenJti, schoolId, userId]
        );
        session = sesRes.rows[0] || null;
      }
      return { user, session };
    });
  },

  async revokeSessionByJti(
    exec: SqlExecutor,
    schoolId: string,
    tokenJti: string,
    actorUserId: string,
    reason = 'LOGOUT'
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `UPDATE ss_user_sessions
         SET status = 'REVOKED', revoked_at = NOW(), revoked_by_user_id = $1, revoked_reason = $2
         WHERE token_jti = $3 AND school_id = $4 AND status = 'ACTIVE'
         RETURNING id, user_id`,
        [actorUserId, reason, tokenJti, schoolId]
      );
      if (res.rows[0]) {
        await tx.query(
          `INSERT INTO ss_auth_security_events
             (id, school_id, user_id, event_type, outcome, details)
           VALUES ($1,$2,$3,'SESSION_REVOKED','INFO',$4)`,
          [
            `ase-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
            schoolId,
            res.rows[0].user_id,
            `Session ${res.rows[0].id} revoked (${reason})`,
          ]
        );
      }
      return { revoked: (res.rowCount ?? 0) > 0 };
    });
  },

  async rotateRefreshSessionTx(
    exec: SqlExecutor,
    schoolId: string,
    userId: string,
    oldRefreshTokenRaw: string,
    newTokenJti: string,
    newRefreshTokenRaw: string,
    newExpiresAt: Date
  ) {
    const oldHash = sha256Digest(oldRefreshTokenRaw);
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT s.id, s.status, s.expires_at, u.status AS user_status, u.role_name, u.secondary_roles, u.username
         FROM ss_user_sessions s
         JOIN ss_users u ON u.id = s.user_id
         WHERE s.refresh_token_hash = $1 AND s.school_id = $2 AND s.user_id = $3`,
        [oldHash, schoolId, userId]
      );
      const ses = res.rows[0];
      if (!ses) return { ok: false as const, reason: 'SESSION_NOT_FOUND' as const };
      if (ses.status !== 'ACTIVE') return { ok: false as const, reason: 'SESSION_REVOKED' as const };
      if (new Date(ses.expires_at) <= new Date()) {
        await tx.query(`UPDATE ss_user_sessions SET status = 'EXPIRED' WHERE id = $1`, [ses.id]);
        return { ok: false as const, reason: 'SESSION_EXPIRED' as const };
      }
      const normStatus = normalizeMembershipStatus(ses.user_status);
      if (normStatus !== 'ACTIVE') return { ok: false as const, reason: 'ACCOUNT_INACTIVE' as const };

      // Single-use refresh rotation: revoke previous session & insert new session atomically
      await tx.query(
        `UPDATE ss_user_sessions
         SET status = 'REVOKED', revoked_at = NOW(), revoked_reason = 'ROTATED'
         WHERE id = $1`,
        [ses.id]
      );
      const newSessionId = `ses-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      await tx.query(
        `INSERT INTO ss_user_sessions
           (id, school_id, user_id, token_jti, refresh_token_hash, status, expires_at)
         VALUES ($1,$2,$3,$4,$5,'ACTIVE',$6)`,
        [
          newSessionId,
          schoolId,
          userId,
          newTokenJti,
          sha256Digest(newRefreshTokenRaw),
          newExpiresAt.toISOString(),
        ]
      );
      return {
        ok: true as const,
        sessionId: newSessionId,
        user: {
          id: userId,
          username: ses.username,
          role: ses.role_name,
          secondaryRoles: Array.isArray(ses.secondary_roles) ? ses.secondary_roles : [],
          schoolId,
        },
      };
    });
  },

  // -------------------------------------------------------------------------
  // Password change & admin reset (revokes all prior sessions atomically)
  // -------------------------------------------------------------------------
  async updatePasswordAndRevokeSessionsTx(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      userId: string;
      newPasswordHash: string;
      actorUserId: string;
      actorUsername: string;
      actorRole: string;
      action: 'PASSWORD_CHANGE' | 'PASSWORD_RESET_ADMIN';
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `UPDATE ss_users
         SET password_hash = $1,
             password_changed_at = NOW(),
             failed_login_attempts = 0,
             lockout_until = NULL,
             version = COALESCE(version, 1) + 1,
             updated_at = NOW()
         WHERE id = $2 AND school_id = $3
         RETURNING id, username, role_name`,
        [input.newPasswordHash, input.userId, schoolId]
      );
      if (!res.rows[0]) return null;
      await tx.query(
        `UPDATE ss_user_sessions
         SET status = 'REVOKED', revoked_at = NOW(), revoked_by_user_id = $1, revoked_reason = $2
         WHERE user_id = $3 AND school_id = $4 AND status = 'ACTIVE'`,
        [input.actorUserId, input.action, input.userId, schoolId]
      );
      await tx.query(
        `INSERT INTO ss_auth_security_events (id, school_id, user_id, event_type, outcome, details)
         VALUES ($1,$2,$3,$4,'SUCCESS',$5)`,
        [
          `ase-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          schoolId,
          input.userId,
          input.action,
          `Password updated and active sessions revoked by ${input.actorUsername}`,
        ]
      );
      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'PASSWORD_CHANGE',$4,$5::jsonb)`,
        [
          `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          schoolId,
          input.actorUserId,
          `${input.action} executed for @${res.rows[0].username} (Argon2id, sessions revoked)`,
          JSON.stringify({ username: input.actorUsername, userRole: input.actorRole }),
        ]
      );
      return res.rows[0];
    });
  },

  // -------------------------------------------------------------------------
  // Users CRUD & Membership management (optimistic locking, safe projections)
  // -------------------------------------------------------------------------
  async listUsersInTenant(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT id, school_id, role_id, role_name, secondary_roles, username, email, phone,
                full_name, employee_number, campus_id, department, status, approval_status,
                rejection_reason, operating_sector, matched_student_id, failed_login_attempts,
                lockout_until, password_changed_at, last_login_at, preferences, metadata,
                version, created_at, updated_at
         FROM ss_users
         WHERE school_id = $1
         ORDER BY created_at ASC`,
        [schoolId]
      );
      return res.rows.map(mapDbUserToSafe);
    });
  },

  async createUserWithMembershipTx(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      id: string;
      fullName: string;
      username: string;
      email?: string;
      phone?: string;
      employeeNumber?: string;
      campusId?: string | null;
      department?: string | null;
      role: string;
      secondaryRoles?: string[];
      status?: string;
      passwordHash: string;
      operatingSector: 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION';
      actorUserId?: string;
      actorUsername?: string;
      actorRole?: string;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const dup = await tx.query(
        `SELECT id FROM ss_users WHERE school_id = $1 AND LOWER(username) = LOWER($2)`,
        [schoolId, input.username]
      );
      if (dup.rows[0]) {
        return { duplicate: true as const };
      }

      const roleRes = await tx.query(
        `SELECT id FROM ss_roles WHERE LOWER(name) = LOWER($1) AND (is_system = TRUE OR school_id IS NULL OR school_id = $2) LIMIT 1`,
        [input.role, schoolId]
      );
      const roleId = roleRes.rows[0]?.id || null;
      const status = input.status || 'Active';
      const memStatus = normalizeMembershipStatus(status);
      const secRoles = Array.isArray(input.secondaryRoles) ? input.secondaryRoles : [];

      const ins = await tx.query(
        `INSERT INTO ss_users (
           id, school_id, role_id, role_name, secondary_roles, username, email, phone,
           full_name, employee_number, campus_id, department, password_hash, status,
           approval_status, operating_sector, failed_login_attempts, version
         ) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,0,1)
         RETURNING id, school_id, role_id, role_name, secondary_roles, username, email, phone,
                   full_name, employee_number, campus_id, department, status, approval_status,
                   rejection_reason, operating_sector, matched_student_id, failed_login_attempts,
                   lockout_until, password_changed_at, last_login_at, preferences, metadata,
                   version, created_at, updated_at`,
        [
          input.id,
          schoolId,
          roleId,
          input.role,
          JSON.stringify(secRoles),
          input.username,
          input.email || null,
          input.phone || null,
          input.fullName,
          input.employeeNumber || null,
          input.campusId || null,
          input.department || null,
          input.passwordHash,
          status,
          memStatus === 'ACTIVE' ? 'APPROVED' : memStatus,
          input.operatingSector,
        ]
      );

      await tx.query(
        `INSERT INTO ss_tenant_memberships
           (id, school_id, user_id, role_id, role_name, secondary_roles, campus_id, department, status, is_primary, approved_by_user_id, approved_at)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,TRUE,$10,NOW())
         ON CONFLICT (school_id, user_id) DO NOTHING`,
        [
          `mem-${schoolId}-${input.id}`,
          schoolId,
          input.id,
          roleId,
          input.role,
          JSON.stringify(secRoles),
          input.campusId || null,
          input.department || null,
          memStatus,
          input.actorUserId || null,
        ]
      );

      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'USER_CREATE',$4,$5::jsonb)`,
        [
          `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          schoolId,
          input.actorUserId || 'admin',
          `Created new user ${input.username} (${input.role}) with Argon2id`,
          JSON.stringify({ username: input.actorUsername || 'Admin', userRole: input.actorRole || 'Administrator' }),
        ]
      );

      return { user: mapDbUserToSafe(ins.rows[0]) };
    });
  },

  async updateUserTx(
    exec: SqlExecutor,
    schoolId: string,
    userId: string,
    updates: {
      fullName?: string;
      email?: string;
      phone?: string;
      employeeNumber?: string;
      campusId?: string | null;
      department?: string | null;
      role?: string;
      secondaryRoles?: string[];
      preferences?: Record<string, any>;
      expectedVersion?: number;
      actorUserId?: string;
      actorUsername?: string;
      actorRole?: string;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const exRes = await tx.query(
        `SELECT * FROM ss_users WHERE id = $1 AND school_id = $2`,
        [userId, schoolId]
      );
      const ex = exRes.rows[0];
      if (!ex) return { notFound: true as const };

      if (updates.expectedVersion !== undefined && Number(ex.version || 1) !== Number(updates.expectedVersion)) {
        return { conflict: true as const, currentVersion: Number(ex.version || 1) };
      }

      const nextRole = updates.role || ex.role_name;
      const nextSecondary =
        updates.secondaryRoles !== undefined ? updates.secondaryRoles : ex.secondary_roles || [];
      const roleChanged =
        (updates.role && updates.role !== ex.role_name) ||
        (updates.secondaryRoles !== undefined &&
          JSON.stringify(updates.secondaryRoles) !== JSON.stringify(ex.secondary_roles || []));

      const upd = await tx.query(
        `UPDATE ss_users
         SET full_name = $1,
             email = $2,
             phone = $3,
             employee_number = $4,
             campus_id = $5,
             department = $6,
             role_name = $7,
             secondary_roles = $8::jsonb,
             preferences = $9::jsonb,
             version = COALESCE(version, 1) + 1,
             updated_at = NOW()
         WHERE id = $10 AND school_id = $11
         RETURNING id, school_id, role_id, role_name, secondary_roles, username, email, phone,
                   full_name, employee_number, campus_id, department, status, approval_status,
                   rejection_reason, operating_sector, matched_student_id, failed_login_attempts,
                   lockout_until, password_changed_at, last_login_at, preferences, metadata,
                   version, created_at, updated_at`,
        [
          updates.fullName ?? ex.full_name,
          updates.email ?? ex.email,
          updates.phone ?? ex.phone,
          updates.employeeNumber ?? ex.employee_number,
          updates.campusId !== undefined ? updates.campusId : ex.campus_id,
          updates.department !== undefined ? updates.department : ex.department,
          nextRole,
          JSON.stringify(nextSecondary),
          JSON.stringify(updates.preferences ?? ex.preferences ?? {}),
          userId,
          schoolId,
        ]
      );

      await tx.query(
        `UPDATE ss_tenant_memberships
         SET role_name = $1, secondary_roles = $2::jsonb, campus_id = $3, department = $4,
             version = COALESCE(version, 1) + 1, updated_at = NOW()
         WHERE school_id = $5 AND user_id = $6`,
        [
          nextRole,
          JSON.stringify(nextSecondary),
          updates.campusId !== undefined ? updates.campusId : ex.campus_id,
          updates.department !== undefined ? updates.department : ex.department,
          schoolId,
          userId,
        ]
      );

      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
        [
          `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          schoolId,
          updates.actorUserId || 'admin',
          roleChanged ? 'ROLE_ASSIGNED' : 'USER_UPDATE',
          roleChanged
            ? `Updated role assignments for ${ex.username}: Primary '${nextRole}'`
            : `Updated user profile for ${ex.username}`,
          JSON.stringify({ username: updates.actorUsername || 'Admin', userRole: updates.actorRole || 'Administrator' }),
        ]
      );

      return { user: mapDbUserToSafe(upd.rows[0]) };
    });
  },

  async changeUserStatusTx(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      userId: string;
      status: string;
      reason?: string;
      actorUserId: string;
      actorUsername: string;
      actorRole: string;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const exRes = await tx.query(`SELECT * FROM ss_users WHERE id = $1 AND school_id = $2`, [
        input.userId,
        schoolId,
      ]);
      const ex = exRes.rows[0];
      if (!ex) return { notFound: true as const };

      if (
        ex.role_name === 'Headteacher' &&
        input.actorUserId !== ex.id &&
        input.actorRole !== 'Platform Administrator' &&
        input.actorRole !== 'Super Administrator'
      ) {
        return { protectedHeadteacher: true as const };
      }

      const memStatus = normalizeMembershipStatus(input.status);
      const approvalStatus = memStatus === 'ACTIVE' ? 'APPROVED' : memStatus;

      await tx.query(
        `UPDATE ss_users
         SET status = $1::text, approval_status = $2::text, rejection_reason = COALESCE($3::text, rejection_reason),
             version = COALESCE(version, 1) + 1, updated_at = NOW()
         WHERE id = $4 AND school_id = $5`,
        [input.status, approvalStatus, input.reason || null, input.userId, schoolId]
      );

      await tx.query(
        `UPDATE ss_tenant_memberships
         SET status = $1::text,
             revoked_by_user_id = CASE WHEN $1::text IN ('REVOKED','SUSPENDED') THEN $2::text ELSE revoked_by_user_id END,
             revoked_at = CASE WHEN $1::text IN ('REVOKED','SUSPENDED') THEN NOW() ELSE revoked_at END,
             revocation_reason = CASE WHEN $1::text IN ('REVOKED','SUSPENDED') THEN COALESCE($3::text, revocation_reason) ELSE revocation_reason END,
             version = COALESCE(version, 1) + 1,
             updated_at = NOW()
         WHERE school_id = $4 AND user_id = $5`,
        [memStatus, input.actorUserId, input.reason || null, schoolId, input.userId]
      );

      // Immediately revoke active sessions whenever access is suspended, revoked, rejected, or inactivated
      let revokedSessions = 0;
      if (['SUSPENDED', 'REVOKED', 'REJECTED', 'INACTIVE'].includes(memStatus)) {
        const rev = await tx.query(
          `UPDATE ss_user_sessions
           SET status = 'REVOKED', revoked_at = NOW(), revoked_by_user_id = $1, revoked_reason = $2
           WHERE user_id = $3 AND school_id = $4 AND status = 'ACTIVE'`,
          [input.actorUserId, `STATUS_${memStatus}`, input.userId, schoolId]
        );
        revokedSessions = rev.rowCount ?? 0;
      }

      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'USER_STATUS_CHANGE',$4,$5::jsonb)`,
        [
          `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          schoolId,
          input.actorUserId,
          `Changed status of ${ex.username} to ${input.status}${input.reason ? ` (Reason: ${input.reason})` : ''}. Sessions revoked: ${revokedSessions}.`,
          JSON.stringify({ username: input.actorUsername, userRole: input.actorRole }),
        ]
      );

      return { status: input.status, membershipStatus: memStatus, revokedSessions };
    });
  },

  // -------------------------------------------------------------------------
  // Account Registration Requests & SoD Approvals
  // -------------------------------------------------------------------------
  async submitRegisterRequestTx(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      userId: string;
      requestId: string;
      fullName: string;
      username: string;
      email?: string;
      phone?: string;
      employeeNumber?: string;
      requestedRole: string;
      passwordHash: string;
      operatingSector: 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION';
      metadata?: Record<string, any>;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const dup = await tx.query(
        `SELECT id FROM ss_users WHERE school_id = $1 AND LOWER(username) = LOWER($2)`,
        [schoolId, input.username]
      );
      if (dup.rows[0]) return { duplicate: true as const };

      await tx.query(
        `INSERT INTO ss_users (
           id, school_id, role_name, username, email, phone, full_name, employee_number,
           password_hash, status, approval_status, operating_sector, metadata
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'PENDING_APPROVAL','PENDING_APPROVAL',$10,$11::jsonb)`,
        [
          input.userId,
          schoolId,
          input.requestedRole,
          input.username,
          input.email || null,
          input.phone || null,
          input.fullName,
          input.employeeNumber || null,
          input.passwordHash,
          input.operatingSector,
          JSON.stringify(input.metadata || {}),
        ]
      );

      await tx.query(
        `INSERT INTO ss_tenant_memberships
           (id, school_id, user_id, role_name, status, is_primary)
         VALUES ($1,$2,$3,$4,'PENDING_APPROVAL',TRUE)`,
        [`mem-${schoolId}-${input.userId}`, schoolId, input.userId, input.requestedRole]
      );

      await tx.query(
        `INSERT INTO ss_account_requests
           (id, school_id, user_id, full_name, username, email, phone, requested_role, status, metadata)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'PENDING_APPROVAL',$9::jsonb)`,
        [
          input.requestId,
          schoolId,
          input.userId,
          input.fullName,
          input.username,
          input.email || null,
          input.phone || null,
          input.requestedRole,
          JSON.stringify(input.metadata || {}),
        ]
      );

      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'ACCOUNT_REQUEST_SUBMIT',$4,$5::jsonb)`,
        [
          `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          schoolId,
          input.userId,
          `Submitted account request for role ${input.requestedRole} at school ${schoolId}`,
          JSON.stringify({ username: input.username, userRole: input.requestedRole }),
        ]
      );

      return { ok: true as const, userId: input.userId, requestId: input.requestId };
    });
  },

  async listAccountRequests(exec: SqlExecutor, schoolId: string, statusFilter = 'ALL') {
    return withTenantContext(exec, schoolId, async (tx) => {
      const f = String(statusFilter || 'ALL').toUpperCase();
      const params: any[] = [schoolId];
      let where = `WHERE school_id = $1`;
      if (f !== 'ALL') {
        if (f === 'PENDING' || f === 'PENDING_APPROVAL') {
          where += ` AND UPPER(status) IN ('PENDING_APPROVAL','PENDING')`;
        } else {
          params.push(f);
          where += ` AND UPPER(status) = $2`;
        }
      }
      const res = await tx.query(
        `SELECT * FROM ss_account_requests ${where} ORDER BY requested_at DESC`,
        params
      );
      return res.rows.map(mapDbAccountRequest);
    });
  },

  async approveAccountRequestTx(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      requestId: string;
      approvedRole?: string;
      secondaryRoles?: string[];
      comment?: string;
      actorUserId: string;
      actorUsername: string;
      actorRole: string;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const reqRes = await tx.query(
        `SELECT * FROM ss_account_requests WHERE id = $1 AND school_id = $2`,
        [input.requestId, schoolId]
      );
      const reqRow = reqRes.rows[0];
      if (!reqRow) return { notFound: true as const };

      // SoD check enforced both here AND via PostgreSQL CHECK chk_ss_acct_req_sod
      if (reqRow.user_id === input.actorUserId) {
        return { sodViolation: true as const };
      }

      const finalRole = input.approvedRole || reqRow.requested_role || 'Teacher';
      const secRoles = Array.isArray(input.secondaryRoles)
        ? Array.from(new Set(input.secondaryRoles.map(String).filter((r) => r && r !== finalRole)))
        : [];
      const reason = input.comment || 'Approved by School Administration';

      const updReq = await tx.query(
        `UPDATE ss_account_requests
         SET status = 'APPROVED', approved_role = $1, decided_by_user_id = $2,
             decided_by_username = $3, decided_at = NOW(), decision_reason = $4
         WHERE id = $5 AND school_id = $6
         RETURNING *`,
        [finalRole, input.actorUserId, input.actorUsername, reason, input.requestId, schoolId]
      );

      const updUser = await tx.query(
        `UPDATE ss_users
         SET status = 'Active', approval_status = 'APPROVED', role_name = $1,
             secondary_roles = $2::jsonb, version = COALESCE(version, 1) + 1, updated_at = NOW()
         WHERE id = $3 AND school_id = $4
         RETURNING id, school_id, role_id, role_name, secondary_roles, username, email, phone,
                   full_name, employee_number, campus_id, department, status, approval_status,
                   rejection_reason, operating_sector, matched_student_id, failed_login_attempts,
                   lockout_until, password_changed_at, last_login_at, preferences, metadata,
                   version, created_at, updated_at`,
        [finalRole, JSON.stringify(secRoles), reqRow.user_id, schoolId]
      );

      await tx.query(
        `UPDATE ss_tenant_memberships
         SET status = 'ACTIVE', role_name = $1, secondary_roles = $2::jsonb,
             approved_by_user_id = $3, approved_at = NOW(), version = COALESCE(version, 1) + 1, updated_at = NOW()
         WHERE school_id = $4 AND user_id = $5`,
        [finalRole, JSON.stringify(secRoles), input.actorUserId, schoolId, reqRow.user_id]
      );

      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'ACCOUNT_APPROVED',$4,$5::jsonb)`,
        [
          `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          schoolId,
          input.actorUserId,
          `Approved account request for ${reqRow.full_name} (${reqRow.username}) as '${finalRole}'`,
          JSON.stringify({ username: input.actorUsername, userRole: input.actorRole }),
        ]
      );

      return {
        request: mapDbAccountRequest(updReq.rows[0]),
        approvedRole: finalRole,
        user: mapDbUserToSafe(updUser.rows[0]),
      };
    });
  },

  async rejectAccountRequestTx(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      requestId: string;
      reason: string;
      actorUserId: string;
      actorUsername: string;
      actorRole: string;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const reqRes = await tx.query(
        `SELECT * FROM ss_account_requests WHERE id = $1 AND school_id = $2`,
        [input.requestId, schoolId]
      );
      const reqRow = reqRes.rows[0];
      if (!reqRow) return { notFound: true as const };

      if (reqRow.user_id === input.actorUserId) {
        return { sodViolation: true as const };
      }

      const updReq = await tx.query(
        `UPDATE ss_account_requests
         SET status = 'REJECTED', decided_by_user_id = $1, decided_by_username = $2,
             decided_at = NOW(), decision_reason = $3
         WHERE id = $4 AND school_id = $5
         RETURNING *`,
        [input.actorUserId, input.actorUsername, input.reason, input.requestId, schoolId]
      );

      await tx.query(
        `UPDATE ss_users
         SET status = 'REJECTED', approval_status = 'REJECTED', rejection_reason = $1,
             version = COALESCE(version, 1) + 1, updated_at = NOW()
         WHERE id = $2 AND school_id = $3`,
        [input.reason, reqRow.user_id, schoolId]
      );

      await tx.query(
        `UPDATE ss_tenant_memberships
         SET status = 'REJECTED'::text,
             revoked_by_user_id = $1::text,
             revoked_at = NOW(),
             revocation_reason = $2::text,
             version = COALESCE(version, 1) + 1,
             updated_at = NOW()
         WHERE school_id = $3 AND user_id = $4`,
        [input.actorUserId, input.reason, schoolId, reqRow.user_id]
      );

      await tx.query(
        `UPDATE ss_user_sessions
         SET status = 'REVOKED', revoked_at = NOW(), revoked_by_user_id = $1, revoked_reason = 'ACCOUNT_REJECTED'
         WHERE user_id = $2 AND school_id = $3 AND status = 'ACTIVE'`,
        [input.actorUserId, reqRow.user_id, schoolId]
      );

      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'ACCOUNT_REJECTED',$4,$5::jsonb)`,
        [
          `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          schoolId,
          input.actorUserId,
          `Rejected account request for ${reqRow.full_name} (${reqRow.username}): ${input.reason}`,
          JSON.stringify({ username: input.actorUsername, userRole: input.actorRole }),
        ]
      );

      return { request: mapDbAccountRequest(updReq.rows[0]) };
    });
  },

  async suspendOrRevokeRequestTx(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      idOrUserId: string;
      targetStatus: 'SUSPENDED' | 'REVOKED';
      reason: string;
      actorUserId: string;
      actorUsername: string;
      actorRole: string;
    }
  ) {
    const reqRow = await withTenantContext(exec, schoolId, async (tx) => {
      const reqRes = await tx.query(
        `SELECT id, user_id FROM ss_account_requests WHERE id = $1 AND school_id = $2`,
        [input.idOrUserId, schoolId]
      );
      return reqRes.rows[0] || null;
    });
    const targetUserId = reqRow ? reqRow.user_id : input.idOrUserId;

    const statusRes = await this.changeUserStatusTx(exec, schoolId, {
      userId: targetUserId,
      status: input.targetStatus === 'SUSPENDED' ? 'Suspended' : 'REVOKED',
      reason: input.reason,
      actorUserId: input.actorUserId,
      actorUsername: input.actorUsername,
      actorRole: input.actorRole,
    });

    if ('notFound' in statusRes || 'protectedHeadteacher' in statusRes) {
      return statusRes;
    }

    if (reqRow) {
      await withTenantContext(exec, schoolId, async (tx) => {
        await tx.query(
          `UPDATE ss_account_requests SET status = $1::text, decision_reason = $2::text WHERE id = $3 AND school_id = $4`,
          [input.targetStatus, input.reason, reqRow.id, schoolId]
        );
      });
    }
    return { ok: true as const, userId: targetUserId, revokedSessions: statusRes.revokedSessions };
  },

  // -------------------------------------------------------------------------
  // Account Recovery (OTP & Reset Token stored strictly as SHA-256 digests)
  // -------------------------------------------------------------------------
  async createRecoveryRequestTx(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      id: string;
      userId?: string | null;
      identifier: string;
      channel?: string;
      otpRaw: string;
      otpExpiresAt: Date;
      ipAddress?: string;
      metadata?: Record<string, any>;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      await tx.query(
        `INSERT INTO ss_account_recovery_requests (
           id, school_id, user_id, identifier, channel, status,
           otp_code_hash, otp_expires_at, otp_attempts, ip_address, metadata
         ) VALUES ($1,$2,$3,$4,$5,'PENDING_VERIFICATION',$6,$7,0,$8,$9::jsonb)`,
        [
          input.id,
          schoolId,
          input.userId || null,
          input.identifier,
          input.channel || 'EMAIL',
          sha256Digest(input.otpRaw),
          input.otpExpiresAt.toISOString(),
          input.ipAddress || null,
          JSON.stringify(input.metadata || {}),
        ]
      );
      return { id: input.id, status: 'PENDING_VERIFICATION' };
    });
  },

  async findRecoveryByIdBypassRls(exec: SqlExecutor, requestId: string) {
    return withTransaction(exec, async (tx) => {
      await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
      const res = await tx.query(
        `SELECT * FROM ss_account_recovery_requests WHERE id = $1`,
        [requestId]
      );
      return res.rows[0] || null;
    });
  },

  async verifyRecoveryOtpTx(
    exec: SqlExecutor,
    schoolId: string,
    requestId: string,
    otpRaw: string,
    resetTokenRaw: string
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT * FROM ss_account_recovery_requests WHERE id = $1 AND school_id = $2`,
        [requestId, schoolId]
      );
      const r = res.rows[0];
      if (!r) return { notFound: true as const };
      if (r.status === 'COMPLETED') return { error: 'This recovery request has already been completed.', status: 400 };
      if (r.status !== 'PENDING_VERIFICATION') return { error: 'This recovery session is not awaiting OTP verification.', status: 400 };
      if (r.otp_expires_at && new Date(r.otp_expires_at) <= new Date()) {
        await tx.query(`UPDATE ss_account_recovery_requests SET status = 'EXPIRED', updated_at = NOW() WHERE id = $1`, [requestId]);
        return { error: 'Verification code has expired.', status: 400 };
      }

      const nextAttempts = Number(r.otp_attempts || 0) + 1;
      if (nextAttempts > 5) {
        await tx.query(
          `UPDATE ss_account_recovery_requests SET status = 'REJECTED', otp_attempts = $1, updated_at = NOW() WHERE id = $2`,
          [nextAttempts, requestId]
        );
        return { error: 'Too many invalid attempts. Recovery session terminated.', status: 403 };
      }

      const submittedHash = sha256Digest(otpRaw);
      const expectedHash = String(r.otp_code_hash || '');
      const valid =
        submittedHash.length === expectedHash.length &&
        expectedHash.length > 0 &&
        crypto.timingSafeEqual(Buffer.from(submittedHash), Buffer.from(expectedHash));

      if (!valid) {
        await tx.query(
          `UPDATE ss_account_recovery_requests SET otp_attempts = $1, updated_at = NOW() WHERE id = $2`,
          [nextAttempts, requestId]
        );
        return { error: `Invalid verification code. ${Math.max(0, 5 - nextAttempts)} attempts remaining.`, status: 400 };
      }

      await tx.query(
        `UPDATE ss_account_recovery_requests
         SET status = 'OTP_VERIFIED',
             otp_code_hash = NULL,
             otp_attempts = $1,
             reset_token_hash = $2,
             reset_token_expires_at = NOW() + INTERVAL '30 minutes',
             verified_at = NOW(),
             updated_at = NOW()
         WHERE id = $3`,
        [nextAttempts, sha256Digest(resetTokenRaw), requestId]
      );
      return { ok: true as const, requestId };
    });
  },

  async completeRecoveryResetTx(
    exec: SqlExecutor,
    schoolId: string,
    requestId: string,
    resetTokenRaw: string,
    newPasswordHash: string
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT * FROM ss_account_recovery_requests WHERE id = $1 AND school_id = $2`,
        [requestId, schoolId]
      );
      const r = res.rows[0];
      if (!r || r.status !== 'OTP_VERIFIED' || !r.reset_token_hash) {
        return { error: 'Invalid, unverified, or already used reset token.', status: 403 };
      }
      if (r.reset_token_expires_at && new Date(r.reset_token_expires_at) <= new Date()) {
        await tx.query(`UPDATE ss_account_recovery_requests SET status = 'EXPIRED', updated_at = NOW() WHERE id = $1`, [requestId]);
        return { error: 'Reset token has expired.', status: 403 };
      }
      const submittedHash = sha256Digest(resetTokenRaw);
      const expectedHash = String(r.reset_token_hash);
      const match =
        submittedHash.length === expectedHash.length &&
        crypto.timingSafeEqual(Buffer.from(submittedHash), Buffer.from(expectedHash));
      if (!match) {
        return { error: 'Invalid reset token.', status: 403 };
      }
      if (!r.user_id) {
        return { error: 'Associated user account not found.', status: 404 };
      }

      const uRes = await tx.query(
        `UPDATE ss_users
         SET password_hash = $1, password_changed_at = NOW(), failed_login_attempts = 0,
             lockout_until = NULL, version = COALESCE(version, 1) + 1, updated_at = NOW()
         WHERE id = $2 AND school_id = $3
         RETURNING id, username, role_name`,
        [newPasswordHash, r.user_id, schoolId]
      );
      if (!uRes.rows[0]) {
        return { error: 'Associated user account no longer exists.', status: 404 };
      }

      await tx.query(
        `UPDATE ss_user_sessions
         SET status = 'REVOKED', revoked_at = NOW(), revoked_reason = 'PASSWORD_RESET_SELF'
         WHERE user_id = $1 AND school_id = $2 AND status = 'ACTIVE'`,
        [r.user_id, schoolId]
      );
      await tx.query(
        `UPDATE ss_account_recovery_requests
         SET status = 'COMPLETED', reset_token_hash = NULL, completed_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        [requestId]
      );
      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'PASSWORD_RESET_SELF',$4,$5::jsonb)`,
        [
          `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          schoolId,
          r.user_id,
          `User @${uRes.rows[0].username} completed self-service password reset via OTP`,
          JSON.stringify({ username: uRes.rows[0].username, userRole: uRes.rows[0].role_name }),
        ]
      );
      return { ok: true as const, username: uRes.rows[0].username };
    });
  },

  async listRecoveryRequests(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT * FROM ss_account_recovery_requests WHERE school_id = $1 ORDER BY created_at DESC`,
        [schoolId]
      );
      return res.rows.map(mapDbRecoveryRequest);
    });
  },

  // -------------------------------------------------------------------------
  // Institution Profiles, Duplicate Checks, Memberships & Headteacher History
  // -------------------------------------------------------------------------
  async getInstitutionProfile(exec: SqlExecutor, schoolId: string) {
    return withTransaction(exec, async (tx) => {
      await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
      const res = await tx.query(`SELECT * FROM ss_institutions WHERE id = $1`, [schoolId]);
      return mapDbInstitutionToProfile(res.rows[0]);
    });
  },

  async updateInstitutionProfileTx(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      updates: Record<string, any>;
      requestedSector?: string | null;
      expectedVersion?: number;
      actorUserId: string;
      actorUsername: string;
      actorRole: string;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(`SELECT * FROM ss_institutions WHERE id = $1`, [schoolId]);
      const cur = res.rows[0];
      if (!cur) return { notFound: true as const };

      if (
        cur.sector_locked &&
        input.requestedSector &&
        input.requestedSector.toUpperCase() !== String(cur.operating_sector).toUpperCase()
      ) {
        return {
          sectorLocked: true as const,
          activeSector: cur.operating_sector,
          requestedSector: input.requestedSector,
        };
      }

      if (input.expectedVersion !== undefined && Number(cur.version || 1) !== Number(input.expectedVersion)) {
        return { conflict: true as const, currentVersion: Number(cur.version || 1) };
      }

      const u = input.updates || {};
      const nextMeta = {
        ...(cur.metadata && typeof cur.metadata === 'object' ? cur.metadata : {}),
        ...(u.schoolName ? { schoolName: u.schoolName } : {}),
        ...(u.country ? { country: u.country } : {}),
      };

      const upd = await tx.query(
        `UPDATE ss_institutions
         SET name = $1,
             motto = $2,
             address = $3,
             district = $4,
             region = $5,
             country = $6,
             phone = $7,
             email = $8,
             website = $9,
             registration_number = $10,
             logo_url = $11,
             preferred_language = $12,
             metadata = $13::jsonb,
             version = COALESCE(version, 1) + 1,
             updated_at = NOW()
         WHERE id = $14
         RETURNING *`,
        [
          u.schoolName || u.name || cur.name,
          u.motto !== undefined ? u.motto : cur.motto,
          u.physicalAddress ?? u.address ?? cur.address,
          u.district !== undefined ? u.district : cur.district,
          u.region !== undefined ? u.region : cur.region,
          u.country !== undefined ? u.country : cur.country,
          u.telephone ?? u.phone ?? cur.phone,
          u.email !== undefined ? u.email : cur.email,
          u.website !== undefined ? u.website : cur.website,
          u.registrationNumber !== undefined ? u.registrationNumber : cur.registration_number,
          u.logoUrl !== undefined ? u.logoUrl : cur.logo_url,
          u.preferredLanguage !== undefined ? u.preferredLanguage : cur.preferred_language,
          JSON.stringify(nextMeta),
          schoolId,
        ]
      );

      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'SCHOOL_UPDATE',$4,$5::jsonb)`,
        [
          `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          schoolId,
          input.actorUserId,
          `Updated school profile configuration for ${upd.rows[0].name}`,
          JSON.stringify({ username: input.actorUsername, userRole: input.actorRole }),
        ]
      );

      return { schoolProfile: mapDbInstitutionToProfile(upd.rows[0]) };
    });
  },

  async findDuplicateInstitutions(exec: SqlExecutor, nameQuery: string) {
    return withTransaction(exec, async (tx) => {
      await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
      const res = await tx.query(
        `SELECT id, name, country, country_code, registration_number
         FROM ss_institutions
         WHERE LOWER(name) LIKE $1 AND COALESCE(is_legacy_test, FALSE) = FALSE
         LIMIT 20`,
        [`%${nameQuery.toLowerCase()}%`]
      );
      return res.rows.map((r: any) => ({
        id: r.id,
        schoolName: r.name,
        country: r.country || 'Uganda',
        countryCode: r.country_code || 'UG',
        registrationNumber: r.registration_number || undefined,
      }));
    });
  },

  async listMembershipsForUser(exec: SqlExecutor, schoolId: string, userId?: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      if (userId) {
        const res = await tx.query(
          `SELECT m.school_id, m.role_name, m.status, m.is_primary,
                  i.name AS school_name, i.country_code, i.country, i.currency_code, i.operating_sector
           FROM ss_tenant_memberships m
           JOIN ss_institutions i ON i.id = m.school_id
           WHERE m.school_id = $1 AND m.user_id = $2`,
          [schoolId, userId]
        );
        if (res.rows.length > 0) return res.rows;
      }
      const instRes = await tx.query(
        `SELECT id AS school_id, name AS school_name, country_code, country, currency_code, operating_sector
         FROM ss_institutions WHERE id = $1`,
        [schoolId]
      );
      return instRes.rows.map((r: any) => ({ ...r, role_name: 'Headteacher', status: 'ACTIVE', is_primary: true }));
    });
  },

  async listHeadteacherHistory(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT * FROM ss_headteacher_history WHERE school_id = $1 ORDER BY created_at DESC`,
        [schoolId]
      );
      return res.rows.map((r: any) => ({
        ...(r.metadata && typeof r.metadata === 'object' ? r.metadata : {}),
        id: r.id,
        schoolId: r.school_id,
        headteacherUserId: r.headteacher_user_id,
        fullName: r.headteacher_name,
        startDate: r.start_date,
        endDate: r.end_date,
        appointmentReason: r.appointment_reason,
        transitionType: r.transition_type,
        isCurrent: Boolean(r.is_current),
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : undefined,
      }));
    });
  },

  // -------------------------------------------------------------------------
  // V17 Onboarding Registrations (idempotent, hashed challenge, atomic provision)
  // -------------------------------------------------------------------------
  async createOnboardingRegistration(
    exec: SqlExecutor,
    input: {
      id: string;
      referenceCode: string;
      idempotencyKey?: string | null;
      sector: 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION';
      institutionSubType: string;
      schoolName: string;
      countryCode: string;
      country: string;
      region?: string;
      district?: string;
      preferredLanguage?: string;
      officialEmail: string;
      officialPhone?: string;
      ownerFullName: string;
      ownerUsername: string;
      ownerEmail: string;
      ownerPhone?: string;
      ownerRole: string;
      ownerPasswordHash: string;
      verificationChallengeHash: string;
      verificationExpiresAt: Date;
      metadata?: Record<string, any>;
    }
  ) {
    return withTransaction(exec, async (tx) => {
      await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
      if (input.idempotencyKey) {
        const existing = await tx.query(
          `SELECT * FROM ss_institution_registrations WHERE idempotency_key = $1`,
          [input.idempotencyKey]
        );
        if (existing.rows[0]) {
          return { deduplicated: true as const, registration: existing.rows[0] };
        }
      }
      const dupInst = await tx.query(
        `SELECT id FROM ss_institutions WHERE LOWER(name) = LOWER($1) AND UPPER(country_code) = UPPER($2) AND COALESCE(is_legacy_test, FALSE) = FALSE`,
        [input.schoolName, input.countryCode]
      );
      if (dupInst.rows[0]) return { duplicateInstitution: true as const };

      const dupUser = await tx.query(
        `SELECT id FROM ss_users WHERE LOWER(username) = LOWER($1)`,
        [input.ownerUsername]
      );
      if (dupUser.rows[0]) return { duplicateUsername: true as const };

      const ins = await tx.query(
        `INSERT INTO ss_institution_registrations (
           id, reference_code, idempotency_key, sector, institution_sub_type, school_name,
           country_code, country, region, district, preferred_language, official_email,
           official_phone, owner_full_name, owner_username, owner_email, owner_phone,
           owner_role, owner_password_hash, status, verification_challenge_hash,
           verification_expires_at, metadata
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'PENDING_VERIFICATION',$20,$21,$22::jsonb)
         RETURNING *`,
        [
          input.id,
          input.referenceCode,
          input.idempotencyKey || null,
          input.sector,
          input.institutionSubType,
          input.schoolName,
          input.countryCode,
          input.country,
          input.region || 'Central',
          input.district || 'Central',
          input.preferredLanguage || 'en',
          input.officialEmail,
          input.officialPhone || null,
          input.ownerFullName,
          input.ownerUsername,
          input.ownerEmail,
          input.ownerPhone || null,
          input.ownerRole,
          input.ownerPasswordHash,
          input.verificationChallengeHash,
          input.verificationExpiresAt.toISOString(),
          JSON.stringify(input.metadata || {}),
        ]
      );
      return { deduplicated: false as const, registration: ins.rows[0] };
    });
  },

  async findOnboardingRegistration(exec: SqlExecutor, idOrRef: string) {
    return withTransaction(exec, async (tx) => {
      await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
      const res = await tx.query(
        `SELECT * FROM ss_institution_registrations
         WHERE id = $1 OR UPPER(reference_code) = UPPER($1)
         LIMIT 1`,
        [String(idOrRef || '').trim()]
      );
      return res.rows[0] || null;
    });
  },

  async verifyOnboardingRegistrationTx(exec: SqlExecutor, idOrRef: string, codeRaw: string) {
    return withTransaction(exec, async (tx) => {
      await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
      const res = await tx.query(
        `SELECT * FROM ss_institution_registrations
         WHERE id = $1 OR UPPER(reference_code) = UPPER($1) LIMIT 1`,
        [idOrRef]
      );
      const reg = res.rows[0];
      if (!reg) return { notFound: true as const };
      if (reg.status === 'VERIFIED' || reg.status === 'PROVISIONED') {
        return { alreadyVerified: true as const, registration: reg };
      }
      if (reg.verification_expires_at && new Date(reg.verification_expires_at) <= new Date()) {
        await tx.query(`UPDATE ss_institution_registrations SET status = 'EXPIRED', updated_at = NOW() WHERE id = $1`, [reg.id]);
        return { expired: true as const };
      }
      const submittedHash = sha256Digest(codeRaw);
      const expectedHash = String(reg.verification_challenge_hash || '');
      const valid =
        submittedHash.length === expectedHash.length &&
        expectedHash.length > 0 &&
        crypto.timingSafeEqual(Buffer.from(submittedHash), Buffer.from(expectedHash));
      if (!valid) return { invalidCode: true as const };

      const upd = await tx.query(
        `UPDATE ss_institution_registrations
         SET status = 'VERIFIED', verification_challenge_hash = NULL, verified_at = NOW(), updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [reg.id]
      );
      return { verified: true as const, registration: upd.rows[0] };
    });
  },

  async provisionOnboardingRegistrationTx(exec: SqlExecutor, idOrRef: string, currencyCode = 'UGX') {
    return withTransaction(exec, async (tx) => {
      await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
      const res = await tx.query(
        `SELECT * FROM ss_institution_registrations
         WHERE id = $1 OR UPPER(reference_code) = UPPER($1) LIMIT 1`,
        [idOrRef]
      );
      const reg = res.rows[0];
      if (!reg) return { notFound: true as const };
      if (reg.status !== 'VERIFIED' && reg.status !== 'PROVISIONED') {
        return { verificationRequired: true as const };
      }
      if (reg.status === 'PROVISIONED' && reg.provisioned_school_id) {
        const inst = await tx.query(`SELECT * FROM ss_institutions WHERE id = $1`, [reg.provisioned_school_id]);
        const usr = await tx.query(
          `SELECT id, school_id, role_id, role_name, secondary_roles, username, email, phone, full_name,
                  status, approval_status, operating_sector, version, created_at, updated_at
           FROM ss_users WHERE id = $1`,
          [reg.provisioned_owner_user_id]
        );
        return {
          alreadyProvisioned: true as const,
          institution: mapDbInstitutionToProfile(inst.rows[0]),
          ownerUser: mapDbUserToSafe(usr.rows[0]),
          registration: reg,
        };
      }

      const schoolId = `inst-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const ownerUserId = `usr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const meta = reg.metadata && typeof reg.metadata === 'object' ? reg.metadata : {};
      const periodSystem = meta.sectorDetails?.academicPeriodSystem || (reg.sector === 'HIGHER_EDUCATION' ? 'SEMESTERS' : 'TERMS');
      const gradingModel = meta.sectorDetails?.gradingModel || (reg.sector === 'HIGHER_EDUCATION' ? 'HIGHER_ED_GPA_5_0' : 'UGANDA_CBC');

      const instRes = await tx.query(
        `INSERT INTO ss_institutions (
           id, name, operating_sector, institution_sub_type, sector_locked, country_code, country,
           currency_code, region, district, phone, email, preferred_language, academic_period_system,
           grading_model, higher_ed_roles_enabled, status, is_demo, is_legacy_test, metadata,
           verified_at, provisioned_at, version
         ) VALUES ($1,$2,$3,$4,TRUE,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'ACTIVE',FALSE,FALSE,$16::jsonb,$17,NOW(),1)
         RETURNING *`,
        [
          schoolId,
          reg.school_name,
          reg.sector,
          reg.institution_sub_type,
          reg.country_code,
          reg.country || reg.country_code,
          currencyCode,
          reg.region || 'Central',
          reg.district || 'Central',
          reg.official_phone || null,
          reg.official_email,
          reg.preferred_language || 'en',
          periodSystem,
          gradingModel,
          reg.sector === 'HIGHER_EDUCATION',
          JSON.stringify({ isConfigured: true, registrationReference: reg.reference_code, sectorDetails: meta.sectorDetails || {} }),
          reg.verified_at || new Date().toISOString(),
        ]
      );

      const usrRes = await tx.query(
        `INSERT INTO ss_users (
           id, school_id, role_name, secondary_roles, username, email, phone, full_name,
           employee_number, password_hash, status, approval_status, operating_sector, version
         ) VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,'EMP-001',$9,'Active','APPROVED',$10,1)
         RETURNING id, school_id, role_id, role_name, secondary_roles, username, email, phone,
                   full_name, employee_number, status, approval_status, operating_sector, version, created_at, updated_at`,
        [
          ownerUserId,
          schoolId,
          reg.owner_role || 'School Owner',
          JSON.stringify(['School Owner']),
          reg.owner_username,
          reg.owner_email,
          reg.owner_phone || reg.official_phone || null,
          reg.owner_full_name,
          reg.owner_password_hash,
          reg.sector,
        ]
      );

      await tx.query(
        `INSERT INTO ss_tenant_memberships
           (id, school_id, user_id, role_name, secondary_roles, status, is_primary, approved_by_user_id, approved_at)
         VALUES ($1,$2,$3,$4,$5::jsonb,'ACTIVE',TRUE,$3,NOW())`,
        [`mem-${schoolId}-${ownerUserId}`, schoolId, ownerUserId, reg.owner_role || 'School Owner', JSON.stringify(['School Owner'])]
      );

      await tx.query(
        `INSERT INTO ss_institution_verifications
           (id, school_id, verification_type, status, submitted_by_user_id, reference_number, notes)
         VALUES ($1,$2,'INSTITUTION_IDENTITY','PENDING',$3,$4,'Provisioned awaiting institutional document submission.')`,
        [`vfy-${schoolId}`, schoolId, ownerUserId, reg.reference_code]
      );

      const updReg = await tx.query(
        `UPDATE ss_institution_registrations
         SET status = 'PROVISIONED', provisioned_school_id = $1, provisioned_owner_user_id = $2,
             provisioned_at = NOW(), updated_at = NOW()
         WHERE id = $3
         RETURNING *`,
        [schoolId, ownerUserId, reg.id]
      );

      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'INSTITUTION_PROVISIONED',$4,$5::jsonb)`,
        [
          `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          schoolId,
          ownerUserId,
          `Provisioned ${reg.sector} institution '${reg.school_name}' (${schoolId}) via ${reg.reference_code}`,
          JSON.stringify({ username: reg.owner_username, userRole: reg.owner_role || 'School Owner' }),
        ]
      );

      return {
        alreadyProvisioned: false as const,
        institution: mapDbInstitutionToProfile(instRes.rows[0]),
        ownerUser: mapDbUserToSafe(usrRes.rows[0]),
        registration: updReg.rows[0],
      };
    });
  },
};
