/**
 * SchoolSoul OS — V23.0 Complete Domain PostgreSQL Repository Layer
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Every repository method enforces:
 * - Parameterized SQL (zero string interpolation of user input)
 * - Server-authoritative tenant scoping via withTenantContext(exec, schoolId, ...)
 * - Automatic PostgreSQL RLS context cleanup on COMMIT / ROLLBACK (pool-safe)
 * - ACID transaction participation for multi-record mutations
 */

import { type SqlExecutor, withTenantContext } from './storageEngine';

export interface PaginationOptions {
  limit?: number;
  offset?: number;
  search?: string;
}

function clampLimit(raw?: number, fallback = 50, max = 500): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(Math.floor(n), max);
}

function clampOffset(raw?: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

// =========================================================================
// 1. INSTITUTION MANAGEMENT REPOSITORY
// =========================================================================
export const institutionRepo = {
  async getInstitution(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT id, name, operating_sector, institution_sub_type, sector_locked,
                country_code, currency_code, status, is_demo, is_legacy_test, metadata, created_at, updated_at
         FROM ss_institutions WHERE id = $1`,
        [schoolId]
      );
      return res.rows[0] || null;
    });
  },

  async listAcademicYears(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT * FROM ss_academic_years WHERE school_id = $1 ORDER BY year_name DESC`,
        [schoolId]
      );
      return res.rows;
    });
  },

  async createAcademicYear(
    exec: SqlExecutor,
    schoolId: string,
    input: { id: string; yearName: string; isActive?: boolean; startDate?: string | null; endDate?: string | null }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `INSERT INTO ss_academic_years (id, school_id, year_name, is_active, start_date, end_date)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [input.id, schoolId, input.yearName, Boolean(input.isActive), input.startDate || null, input.endDate || null]
      );
      return res.rows[0];
    });
  },

  async listTerms(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT * FROM ss_academic_terms WHERE school_id = $1 ORDER BY created_at DESC`,
        [schoolId]
      );
      return res.rows;
    });
  },

  async listCampuses(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT * FROM ss_campuses WHERE school_id = $1 ORDER BY is_main DESC, name ASC`,
        [schoolId]
      );
      return res.rows;
    });
  },

  async listDepartments(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT * FROM ss_departments WHERE school_id = $1 ORDER BY name ASC`,
        [schoolId]
      );
      return res.rows;
    });
  },

  async listFaculties(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT * FROM ss_faculties WHERE school_id = $1 ORDER BY name ASC`,
        [schoolId]
      );
      return res.rows;
    });
  },

  async listProgrammes(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT * FROM ss_programmes WHERE school_id = $1 ORDER BY programme_name ASC`,
        [schoolId]
      );
      return res.rows;
    });
  },
};

// =========================================================================
// 2. IDENTITY & ADMINISTRATION REPOSITORY
// =========================================================================
export const identityRepo = {
  async listRoles(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT id, school_id, name, description, is_system, permissions, created_at
         FROM ss_roles
         WHERE is_system = TRUE OR school_id IS NULL OR school_id = $1
         ORDER BY is_system DESC, name ASC`,
        [schoolId]
      );
      return res.rows.map((r: any) => ({
        id: r.id,
        schoolId: r.school_id,
        name: r.name,
        description: r.description || '',
        isBuiltIn: Boolean(r.is_system),
        permissions: Array.isArray(r.permissions) ? r.permissions : [],
        createdAt: r.created_at,
      }));
    });
  },

  async createRoleWithAudit(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      id: string;
      name: string;
      description?: string;
      permissions: any[];
      actorUserId?: string;
      actorUsername?: string;
      actorRole?: string;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `INSERT INTO ss_roles (id, school_id, name, description, is_system, permissions)
         VALUES ($1,$2,$3,$4,FALSE,$5::jsonb)
         RETURNING id, school_id, name, description, is_system, permissions, created_at`,
        [input.id, schoolId, input.name, input.description || '', JSON.stringify(input.permissions || [])]
      );
      const r = res.rows[0];
      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'ROLE_CREATE',$4,$5::jsonb)`,
        [
          `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          schoolId,
          input.actorUserId || 'admin',
          `Created new custom role: ${input.name}`,
          JSON.stringify({ username: input.actorUsername || 'Admin', userRole: input.actorRole || 'Administrator' }),
        ]
      );
      return {
        id: r.id,
        schoolId: r.school_id,
        name: r.name,
        description: r.description || '',
        isBuiltIn: Boolean(r.is_system),
        permissions: Array.isArray(r.permissions) ? r.permissions : [],
        createdAt: r.created_at,
        updatedAt: r.created_at,
      };
    });
  },

  async updateRoleWithAudit(
    exec: SqlExecutor,
    schoolId: string,
    roleId: string,
    input: {
      permissions?: any[];
      description?: string;
      actorUserId?: string;
      actorUsername?: string;
      actorRole?: string;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const existingRes = await tx.query(
        `SELECT * FROM ss_roles WHERE id = $1`,
        [roleId]
      );
      const existing = existingRes.rows[0];
      if (!existing) return { notFound: true as const };
      if (!existing.is_system && existing.school_id && existing.school_id !== schoolId) {
        return { forbidden: true as const };
      }
      const nextPerms = Array.isArray(input.permissions) ? input.permissions : existing.permissions || [];
      const nextDesc = input.description !== undefined ? input.description : existing.description || '';
      const upd = await tx.query(
        `UPDATE ss_roles SET permissions = $1::jsonb, description = $2 WHERE id = $3
         RETURNING id, school_id, name, description, is_system, permissions, created_at`,
        [JSON.stringify(nextPerms), nextDesc, roleId]
      );
      const r = upd.rows[0];
      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'ROLE_UPDATE',$4,$5::jsonb)`,
        [
          `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          schoolId,
          input.actorUserId || 'admin',
          `Updated permissions for role: ${r.name}`,
          JSON.stringify({ username: input.actorUsername || 'Admin', userRole: input.actorRole || 'Administrator' }),
        ]
      );
      return {
        role: {
          id: r.id,
          schoolId: r.school_id,
          name: r.name,
          description: r.description || '',
          isBuiltIn: Boolean(r.is_system),
          permissions: Array.isArray(r.permissions) ? r.permissions : [],
          createdAt: r.created_at,
          updatedAt: new Date().toISOString(),
        },
      };
    });
  },

  async listUsers(exec: SqlExecutor, schoolId: string, opts?: PaginationOptions) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const limit = clampLimit(opts?.limit);
      const offset = clampOffset(opts?.offset);
      const params: any[] = [schoolId];
      let where = `WHERE school_id = $1`;
      if (opts?.search?.trim()) {
        params.push(`%${opts.search.trim().toLowerCase()}%`);
        where += ` AND (LOWER(full_name) LIKE $${params.length} OR LOWER(username) LIKE $${params.length})`;
      }
      params.push(limit, offset);
      const res = await tx.query(
        `SELECT id, school_id, role_id, role_name, username, email, full_name, status, operating_sector, created_at
         FROM ss_users ${where} ORDER BY full_name ASC LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );
      return res.rows;
    });
  },

  async createUser(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      id: string;
      username: string;
      fullName: string;
      roleName: string;
      email?: string | null;
      passwordHash?: string | null;
      operatingSector: 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION';
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `INSERT INTO ss_users (id, school_id, role_name, username, email, full_name, password_hash, operating_sector, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Active')
         RETURNING id, school_id, role_name, username, email, full_name, operating_sector, status, created_at`,
        [
          input.id,
          schoolId,
          input.roleName,
          input.username,
          input.email || null,
          input.fullName,
          input.passwordHash || null,
          input.operatingSector,
        ]
      );
      return res.rows[0];
    });
  },

  async listStaff(exec: SqlExecutor, schoolId: string, opts?: PaginationOptions) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT * FROM ss_staff WHERE school_id = $1 ORDER BY full_name ASC LIMIT $2 OFFSET $3`,
        [schoolId, clampLimit(opts?.limit), clampOffset(opts?.offset)]
      );
      return res.rows;
    });
  },

  async listGuardians(exec: SqlExecutor, schoolId: string, opts?: PaginationOptions) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT * FROM ss_guardians WHERE school_id = $1 ORDER BY full_name ASC LIMIT $2 OFFSET $3`,
        [schoolId, clampLimit(opts?.limit), clampOffset(opts?.offset)]
      );
      return res.rows;
    });
  },

  async createApprovalRequest(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      id: string;
      entityType: string;
      entityId: string;
      action: string;
      requestedByUserId: string;
      payload?: Record<string, any>;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `INSERT INTO ss_approval_requests (id, school_id, entity_type, entity_id, action, requested_by_user_id, payload)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb) RETURNING *`,
        [
          input.id,
          schoolId,
          input.entityType,
          input.entityId,
          input.action,
          input.requestedByUserId,
          JSON.stringify(input.payload || {}),
        ]
      );
      return res.rows[0];
    });
  },

  async decideApprovalRequest(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      id: string;
      approverUserId: string;
      decision: 'APPROVED' | 'REJECTED';
      note?: string;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      // PostgreSQL CHECK chk_ss_approval_sod blocks self-approval directly at DB level
      const res = await tx.query(
        `UPDATE ss_approval_requests
         SET status = $1, approved_by_user_id = $2, decision_note = $3, decided_at = NOW()
         WHERE id = $4 AND school_id = $5
         RETURNING *`,
        [input.decision, input.approverUserId, input.note || null, input.id, schoolId]
      );
      return res.rows[0] || null;
    });
  },
};

// =========================================================================
// 3. ACADEMIC MANAGEMENT REPOSITORY
// =========================================================================
export const academicRepo = {
  async listStudents(
    exec: SqlExecutor,
    schoolId: string,
    opts?: PaginationOptions & { classGrade?: string; status?: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const params: any[] = [schoolId];
      let where = `WHERE school_id = $1`;
      if (opts?.classGrade && opts.classGrade !== 'All') {
        params.push(opts.classGrade);
        where += ` AND class_grade = $${params.length}`;
      }
      if (opts?.status && opts.status !== 'All') {
        params.push(opts.status);
        where += ` AND status = $${params.length}`;
      }
      if (opts?.search?.trim()) {
        params.push(`%${opts.search.trim().toLowerCase()}%`);
        where += ` AND (LOWER(full_name) LIKE $${params.length} OR LOWER(admission_number) LIKE $${params.length})`;
      }
      params.push(clampLimit(opts?.limit, 100), clampOffset(opts?.offset));
      const res = await tx.query(
        `SELECT * FROM ss_students ${where} ORDER BY full_name ASC LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );
      return res.rows;
    });
  },

  async getStudentWithGuardians(exec: SqlExecutor, schoolId: string, studentId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const stuRes = await tx.query(
        `SELECT * FROM ss_students WHERE id = $1 AND school_id = $2`,
        [studentId, schoolId]
      );
      const student = stuRes.rows[0];
      if (!student) return null;
      const gRes = await tx.query(
        `SELECT g.*, sg.is_primary
         FROM ss_student_guardians sg
         JOIN ss_guardians g ON g.id = sg.guardian_id
         WHERE sg.school_id = $1 AND sg.student_id = $2`,
        [schoolId, studentId]
      );
      return { ...student, guardians: gRes.rows };
    });
  },

  async transferStudentClassTx(
    exec: SqlExecutor,
    schoolId: string,
    input: { studentId: string; newClassGrade: string; newStream?: string; actorUserId?: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const upd = await tx.query(
        `UPDATE ss_students
         SET class_grade = $1, stream = COALESCE($2, stream), updated_at = NOW()
         WHERE id = $3 AND school_id = $4 RETURNING *`,
        [input.newClassGrade, input.newStream || null, input.studentId, schoolId]
      );
      if (!upd.rows[0]) return null;
      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details)
         VALUES ($1,$2,$3,'STUDENT_CLASS_TRANSFER',$4)`,
        [
          `audit-tr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          schoolId,
          input.actorUserId || 'admin',
          `Transferred ${input.studentId} to ${input.newClassGrade}`,
        ]
      );
      return upd.rows[0];
    });
  },

  async recordMarkSheetAndMarksTx(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      markSheetId: string;
      examTitle: string;
      classGrade: string;
      stream?: string;
      term?: string;
      academicYear?: string;
      subjectId?: string;
      maxScore?: number;
      marks: Array<{ id: string; studentId: string; rawScore: number; letterGrade?: string }>;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const maxScore = Number(input.maxScore || 100);
      await tx.query(
        `INSERT INTO ss_mark_sheets (id, school_id, subject_id, class_grade, stream, term, academic_year, exam_title, max_score, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'Submitted')
         ON CONFLICT (id) DO NOTHING`,
        [
          input.markSheetId,
          schoolId,
          input.subjectId || null,
          input.classGrade,
          input.stream || null,
          input.term || null,
          input.academicYear || '2026',
          input.examTitle,
          maxScore,
        ]
      );
      let recorded = 0;
      for (const m of input.marks) {
        const pct = maxScore > 0 ? Math.round((m.rawScore / maxScore) * 10000) / 100 : 0;
        await tx.query(
          `INSERT INTO ss_student_marks (id, school_id, mark_sheet_id, student_id, subject_id, raw_score, percentage, letter_grade, academic_year, term)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            m.id,
            schoolId,
            input.markSheetId,
            m.studentId,
            input.subjectId || null,
            m.rawScore,
            pct,
            m.letterGrade || null,
            input.academicYear || '2026',
            input.term || null,
          ]
        );
        recorded++;
      }
      return { markSheetId: input.markSheetId, marksRecorded: recorded };
    });
  },

  async listClasses(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(`SELECT * FROM ss_classes WHERE school_id = $1 ORDER BY class_code ASC`, [schoolId]);
      return res.rows;
    });
  },

  async listSubjects(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(`SELECT * FROM ss_subjects WHERE school_id = $1 ORDER BY subject_code ASC`, [schoolId]);
      return res.rows;
    });
  },
};

// =========================================================================
// 4. SCHOOL OPERATIONS REPOSITORY
// =========================================================================
export const operationsRepo = {
  async listAdmissions(
    exec: SqlExecutor,
    schoolId: string,
    opts?: { status?: string; grade?: string; search?: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const params: any[] = [schoolId];
      let where = `WHERE school_id = $1`;
      if (opts?.status && opts.status !== 'All') {
        params.push(opts.status);
        where += ` AND status = $${params.length}`;
      }
      if (opts?.grade && opts.grade !== 'All') {
        params.push(opts.grade);
        where += ` AND target_class = $${params.length}`;
      }
      if (opts?.search?.trim()) {
        params.push(`%${opts.search.trim().toLowerCase()}%`);
        where += ` AND LOWER(applicant_name) LIKE $${params.length}`;
      }
      const res = await tx.query(
        `SELECT id, school_id, applicant_name, target_class, status, metadata, created_at
         FROM ss_admissions ${where} ORDER BY created_at DESC`,
        params
      );
      return res.rows.map((r: any) => ({
        ...(r.metadata && typeof r.metadata === 'object' ? r.metadata : {}),
        id: r.id,
        schoolId: r.school_id,
        applicantFullName: r.applicant_name,
        appliedGrade: r.target_class,
        status: r.status,
        createdAt: r.created_at,
      }));
    });
  },

  async getAdmissionById(exec: SqlExecutor, schoolId: string, admissionId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT id, school_id, applicant_name, target_class, status, metadata, created_at
         FROM ss_admissions WHERE id = $1 AND school_id = $2`,
        [admissionId, schoolId]
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        ...(r.metadata && typeof r.metadata === 'object' ? r.metadata : {}),
        id: r.id,
        schoolId: r.school_id,
        applicantFullName: r.applicant_name,
        appliedGrade: r.target_class,
        status: r.status,
        createdAt: r.created_at,
      };
    });
  },

  async createAdmissionWithAudit(
    exec: SqlExecutor,
    schoolId: string,
    admission: Record<string, any>,
    actor: { userId?: string; username?: string; userRole?: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      await tx.query(
        `INSERT INTO ss_admissions (id, school_id, applicant_name, target_class, status, metadata, created_at)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)`,
        [
          admission.id,
          schoolId,
          admission.applicantFullName,
          admission.appliedGrade,
          admission.status || 'Submitted',
          JSON.stringify(admission),
          admission.createdAt || new Date().toISOString(),
        ]
      );
      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'ADMISSION_CREATE',$4,$5::jsonb)`,
        [
          `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          schoolId,
          actor.userId || 'registrar',
          `Created admission application ${admission.applicationNumber} for ${admission.applicantFullName}`,
          JSON.stringify({ username: actor.username || 'Registrar', userRole: actor.userRole || 'Registrar' }),
        ]
      );
      return admission;
    });
  },

  async listRegulations(exec: SqlExecutor, schoolId: string, status?: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const params: any[] = [schoolId];
      let where = `WHERE school_id = $1`;
      if (status && status !== 'ALL') {
        params.push(status);
        where += ` AND UPPER(status) = UPPER($${params.length})`;
      }
      const res = await tx.query(
        `SELECT * FROM ss_school_regulations ${where} ORDER BY created_at DESC`,
        params
      );
      return res.rows.map((r: any) => ({
        id: r.id,
        schoolId: r.school_id,
        title: r.title,
        content: r.body || '',
        status: r.status,
        authorId: r.created_by_user_id,
        approvedByUserId: r.approved_by_user_id,
        createdAt: r.created_at,
      }));
    });
  },

  async createNotice(
    exec: SqlExecutor,
    schoolId: string,
    input: { id: string; title: string; body: string; audience?: string; priority?: string; publishedBy?: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `INSERT INTO ss_notices (id, school_id, title, body, audience, priority, published_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [input.id, schoolId, input.title, input.body, input.audience || 'All', input.priority || 'Normal', input.publishedBy || null]
      );
      return res.rows[0];
    });
  },

  async recordDiscipline(
    exec: SqlExecutor,
    schoolId: string,
    input: { id: string; studentId: string; category: string; severity?: string; description: string; actionTaken?: string; reportedBy?: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `INSERT INTO ss_student_discipline (id, school_id, student_id, category, severity, description, action_taken, reported_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [
          input.id,
          schoolId,
          input.studentId,
          input.category,
          input.severity || 'Minor',
          input.description,
          input.actionTaken || null,
          input.reportedBy || null,
        ]
      );
      return res.rows[0];
    });
  },

  async listSafeguardingCases(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT * FROM ss_safeguarding_cases WHERE school_id = $1 ORDER BY created_at DESC`,
        [schoolId]
      );
      return res.rows;
    });
  },
};

// =========================================================================
// 5. FINANCIAL OPERATIONS REPOSITORY
// =========================================================================
export const financeRepo = {
  async createInvoice(
    exec: SqlExecutor,
    schoolId: string,
    input: { id: string; studentId: string; invoiceNumber: string; amountDue: number; currencyCode?: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `INSERT INTO ss_invoices (id, school_id, student_id, invoice_number, amount_due, currency_code, status)
         VALUES ($1,$2,$3,$4,$5,$6,'Issued') RETURNING *`,
        [input.id, schoolId, input.studentId, input.invoiceNumber, input.amountDue, input.currencyCode || 'UGX']
      );
      return res.rows[0];
    });
  },

  async recordAllocatedPaymentTx(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      paymentId: string;
      receiptId: string;
      allocationId: string;
      receiptNumber: string;
      studentId: string;
      feeAccountId: string;
      invoiceId?: string | null;
      amount: number;
      currencyCode?: string;
      paymentMethod: string;
      idempotencyKey: string;
      transactionReference?: string | null;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      // Idempotency guard: if already processed with same key, return existing cleanly (no duplicate receipt!)
      const existing = await tx.query(
        `SELECT p.id AS payment_id, r.id AS receipt_id, r.receipt_number
         FROM ss_payment_records p
         LEFT JOIN ss_fee_receipts r ON r.payment_id = p.id
         WHERE p.school_id = $1 AND p.idempotency_key = $2`,
        [schoolId, input.idempotencyKey]
      );
      if (existing.rows[0]) {
        return {
          paymentId: existing.rows[0].payment_id,
          receiptId: existing.rows[0].receipt_id,
          receiptNumber: existing.rows[0].receipt_number,
          deduplicated: true,
        };
      }

      await tx.query(
        `INSERT INTO ss_payment_records (
          id, school_id, student_id, amount_paid, currency_code, payment_method,
          transaction_reference, idempotency_key, status, ledger_category
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Completed','SCHOOL_FEES')`,
        [
          input.paymentId,
          schoolId,
          input.studentId,
          input.amount,
          input.currencyCode || 'UGX',
          input.paymentMethod,
          input.transactionReference || null,
          input.idempotencyKey,
        ]
      );

      await tx.query(
        `INSERT INTO ss_payment_allocations (id, school_id, payment_id, fee_account_id, invoice_id, allocated_amount)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [input.allocationId, schoolId, input.paymentId, input.feeAccountId, input.invoiceId || null, input.amount]
      );

      await tx.query(
        `INSERT INTO ss_fee_receipts (id, school_id, payment_id, student_id, receipt_number, amount_paid, currency_code)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [input.receiptId, schoolId, input.paymentId, input.studentId, input.receiptNumber, input.amount, input.currencyCode || 'UGX']
      );

      await tx.query(
        `UPDATE ss_student_fee_accounts
         SET total_paid = total_paid + $1,
             outstanding_balance = total_billed - (total_paid + $1),
             updated_at = NOW()
         WHERE id = $2 AND school_id = $3`,
        [input.amount, input.feeAccountId, schoolId]
      );

      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, action, details)
         VALUES ($1,$2,'PAYMENT_ALLOCATED_AND_RECEIPTED',$3)`,
        [
          `aud-pa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          schoolId,
          `Payment ${input.paymentId} allocated (${input.amount} ${input.currencyCode || 'UGX'}) receipt ${input.receiptNumber}`,
        ]
      );

      return {
        paymentId: input.paymentId,
        receiptId: input.receiptId,
        receiptNumber: input.receiptNumber,
        deduplicated: false,
      };
    });
  },

  async getTenantFinancialSummary(exec: SqlExecutor, schoolId: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query<{
        payment_count: string;
        total_collected: string;
        reversal_count: string;
        total_reversed: string;
      }>(
        `SELECT
           COUNT(*) FILTER (WHERE ledger_category = 'SCHOOL_FEES')::text AS payment_count,
           COALESCE(SUM(amount_paid) FILTER (WHERE ledger_category = 'SCHOOL_FEES' AND status <> 'Reversed'), 0)::text AS total_collected,
           COUNT(*) FILTER (WHERE ledger_category = 'REVERSAL')::text AS reversal_count,
           COALESCE(SUM(amount_paid) FILTER (WHERE ledger_category = 'REVERSAL'), 0)::text AS total_reversed
         FROM ss_payment_records
         WHERE school_id = $1`,
        [schoolId]
      );
      const r = res.rows[0];
      return {
        paymentCount: Number(r?.payment_count || 0),
        totalCollected: Number(r?.total_collected || 0),
        reversalCount: Number(r?.reversal_count || 0),
        totalReversed: Number(r?.total_reversed || 0),
      };
    });
  },
};

// =========================================================================
// 6. COMMUNICATION, SYNC, AUDIT & CONFIG REPOSITORY
// =========================================================================
export const systemRepo = {
  async listAuditLogs(exec: SqlExecutor, schoolId: string, opts?: PaginationOptions) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT id, school_id, user_id, action, details, metadata, created_at
         FROM ss_audit_events
         WHERE school_id = $1
         ORDER BY created_at DESC
         LIMIT $2 OFFSET $3`,
        [schoolId, clampLimit(opts?.limit, 200, 1000), clampOffset(opts?.offset)]
      );
      return res.rows.map((r: any) => ({
        id: r.id,
        schoolId: r.school_id,
        userId: r.user_id,
        username: r.metadata?.username || 'System',
        userRole: r.metadata?.userRole || 'System',
        action: r.action,
        details: r.details || '',
        timestamp: r.created_at,
      }));
    });
  },

  async createAuditLog(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      id: string;
      userId?: string;
      username?: string;
      userRole?: string;
      action: string;
      details?: string;
      metadata?: Record<string, any>;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const meta = {
        username: input.username || 'System',
        userRole: input.userRole || 'System',
        ...(input.metadata || {}),
      };
      const res = await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb)
         RETURNING id, school_id, user_id, action, details, metadata, created_at`,
        [input.id, schoolId, input.userId || null, input.action, input.details || '', JSON.stringify(meta)]
      );
      const r = res.rows[0];
      return {
        id: r.id,
        schoolId: r.school_id,
        userId: r.user_id,
        username: meta.username,
        userRole: meta.userRole,
        action: r.action,
        details: r.details,
        timestamp: r.created_at,
      };
    });
  },

  async getSystemConfig(exec: SqlExecutor, schoolId: string, key = 'settings') {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT config_value FROM ss_system_config WHERE school_id = $1 AND config_key = $2`,
        [schoolId, key]
      );
      return (res.rows[0]?.config_value || {}) as Record<string, any>;
    });
  },

  async setSystemConfig(
    exec: SqlExecutor,
    schoolId: string,
    key: string,
    value: Record<string, any>,
    actor?: { userId?: string; username?: string; userRole?: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `INSERT INTO ss_system_config (school_id, config_key, config_value, updated_by, updated_at)
         VALUES ($1,$2,$3::jsonb,$4,NOW())
         ON CONFLICT (school_id, config_key) DO UPDATE
           SET config_value = EXCLUDED.config_value,
               updated_by = EXCLUDED.updated_by,
               updated_at = NOW()
         RETURNING config_value`,
        [schoolId, key, JSON.stringify(value), actor?.userId || null]
      );
      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'SETTINGS_UPDATE',$4,$5::jsonb)`,
        [
          `audit-cfg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          schoolId,
          actor?.userId || 'admin',
          `System config '${key}' updated`,
          JSON.stringify({ username: actor?.username || 'Admin', userRole: actor?.userRole || 'Administrator' }),
        ]
      );
      return res.rows[0]?.config_value || value;
    });
  },

  async recordNotification(
    exec: SqlExecutor,
    schoolId: string,
    input: { id: string; recipientUserId?: string; channel: 'IN_APP' | 'SMS' | 'EMAIL' | 'WHATSAPP'; subject?: string; body: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `INSERT INTO ss_notifications (id, school_id, recipient_user_id, channel, subject, body)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [input.id, schoolId, input.recipientUserId || null, input.channel, input.subject || null, input.body]
      );
      return res.rows[0];
    });
  },

  async recordSyncOperationIdempotent(
    exec: SqlExecutor,
    schoolId: string,
    input: { id: string; idempotencyKey: string; entityType: string; action: string; payload: Record<string, any> }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `INSERT INTO ss_sync_operations (id, school_id, idempotency_key, entity_type, action, status, payload)
         VALUES ($1,$2,$3,$4,$5,'APPLIED',$6::jsonb)
         ON CONFLICT (school_id, idempotency_key) DO NOTHING
         RETURNING id`,
        [input.id, schoolId, input.idempotencyKey, input.entityType, input.action, JSON.stringify(input.payload)]
      );
      return { applied: (res.rowCount ?? 0) > 0, deduplicated: (res.rowCount ?? 0) === 0 };
    });
  },
};
