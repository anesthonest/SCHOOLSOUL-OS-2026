import crypto from 'crypto';
import type { SqlExecutor } from './storageEngine';
import { withTenantContext } from './storageEngine';

function safeJson(obj: any): string {
  return JSON.stringify(obj && typeof obj === 'object' ? obj : {});
}

function maskContact(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.includes('@')) {
    const [u, d] = s.split('@');
    return `${u.slice(0, 2)}***@${d}`;
  }
  if (s.length <= 4) return '****';
  return `${s.slice(0, 3)}****${s.slice(-3)}`;
}

function mapStudentRow(r: any) {
  const meta = r.metadata && typeof r.metadata === 'object' ? r.metadata : {};
  return {
    ...meta,
    id: r.id,
    schoolId: r.school_id,
    studentId: meta.studentId || r.id,
    admissionNumber: r.admission_number,
    fullName: r.full_name,
    gender: r.gender || meta.gender || 'Male',
    classGrade: r.class_grade || '',
    stream: r.stream || 'A',
    residenceType: r.residence_type || 'Day',
    programmeId: r.programme_id || meta.programmeId || '',
    status: r.status || 'Active',
    userId: r.user_id || undefined,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : meta.createdAt,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : meta.updatedAt,
  };
}

function mapGuardianRow(r: any) {
  const meta = r.metadata && typeof r.metadata === 'object' ? r.metadata : {};
  return {
    ...meta,
    id: r.id,
    schoolId: r.school_id,
    userId: r.user_id || undefined,
    studentId: r.linked_student_id || meta.studentId || undefined,
    fullName: r.full_name,
    phoneNumber: r.phone_number || '',
    email: r.email || '',
    relationship: r.relationship || 'Parent',
    isPrimaryContact: Boolean(r.is_primary ?? meta.isPrimaryContact),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : meta.createdAt,
  };
}

function mapDigitalIdRow(r: any) {
  return {
    id: r.id,
    schoolId: r.school_id,
    studentId: r.student_id,
    cardSerialNumber: r.card_serial_number,
    qrPayloadHash: r.qr_payload_hash,
    qrPayload: typeof r.qr_payload === 'string' ? r.qr_payload : JSON.stringify(r.qr_payload || {}),
    status: r.status,
    issuedAt: r.issued_at ? new Date(r.issued_at).toISOString() : undefined,
    expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : undefined,
    revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : undefined,
    revokedReason: r.revoked_reason || undefined,
    issuedBy: r.issued_by || undefined,
  };
}

export const v25StudentRepo = {
  async resolveAuthorizedStudentIdsForUser(
    exec: SqlExecutor,
    schoolId: string,
    user: { id: string; role: string; email?: string; phone?: string; fullName?: string }
  ): Promise<Set<string>> {
    const ids = new Set<string>();
    const role = String(user.role || '').toLowerCase();
    return withTenantContext(exec, schoolId, async (tx) => {
      if (role.includes('student') || role.includes('pupil') || role.includes('learner')) {
        const res = await tx.query(
          `SELECT id, admission_number, metadata FROM ss_students WHERE school_id = $1 AND user_id = $2`,
          [schoolId, user.id]
        );
        for (const r of res.rows) {
          ids.add(String(r.id));
          if (r.metadata?.studentId) ids.add(String(r.metadata.studentId));
        }
        return ids;
      }
      if (role.includes('parent') || role.includes('guardian')) {
        const res = await tx.query(
          `SELECT sg.student_id, s.metadata
           FROM ss_guardians g
           JOIN ss_student_guardians sg ON sg.guardian_id = g.id AND sg.school_id = g.school_id
           JOIN ss_students s ON s.id = sg.student_id AND s.school_id = sg.school_id
           WHERE g.school_id = $1 AND (g.user_id = $2 OR ($3 <> '' AND LOWER(COALESCE(g.email,'')) = LOWER($3)))`,
          [schoolId, user.id, String(user.email || '').trim()]
        );
        for (const r of res.rows) {
          ids.add(String(r.student_id));
          if (r.metadata?.studentId) ids.add(String(r.metadata.studentId));
        }
        return ids;
      }
      return ids;
    });
  },

  async listStudents(
    exec: SqlExecutor,
    schoolId: string,
    filters?: {
      search?: string;
      grade?: string;
      stream?: string;
      status?: string;
      residence?: string;
      allowedStudentIds?: Set<string> | null;
    }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const conds: string[] = ['school_id = $1'];
      const params: any[] = [schoolId];
      let idx = 2;

      if (filters?.status && !['all', 'ALL'].includes(filters.status)) {
        conds.push(`LOWER(status) = LOWER($${idx++})`);
        params.push(filters.status);
      }
      if (filters?.grade && !['all', 'ALL'].includes(filters.grade)) {
        conds.push(`class_grade = $${idx++}`);
        params.push(filters.grade);
      }
      if (filters?.stream && !['all', 'ALL'].includes(filters.stream)) {
        conds.push(`stream = $${idx++}`);
        params.push(filters.stream);
      }
      if (filters?.residence && !['all', 'ALL'].includes(filters.residence)) {
        conds.push(`residence_type = $${idx++}`);
        params.push(filters.residence);
      }
      if (filters?.search && filters.search.trim()) {
        conds.push(`(LOWER(full_name) LIKE $${idx} OR LOWER(admission_number) LIKE $${idx} OR LOWER(COALESCE(metadata->>'studentId','')) LIKE $${idx})`);
        params.push(`%${filters.search.trim().toLowerCase()}%`);
        idx++;
      }

      const res = await tx.query(
        `SELECT * FROM ss_students WHERE ${conds.join(' AND ')} ORDER BY created_at DESC`,
        params
      );
      let rows = res.rows.map(mapStudentRow);
      if (filters?.allowedStudentIds) {
        const allow = filters.allowedStudentIds;
        rows = rows.filter((s) => allow.has(String(s.id)) || (s.studentId && allow.has(String(s.studentId))));
      }
      return rows;
    });
  },

  async getStudentById(exec: SqlExecutor, schoolId: string, id: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT * FROM ss_students WHERE school_id = $1 AND (id = $2 OR admission_number = $2 OR metadata->>'studentId' = $2) LIMIT 1`,
        [schoolId, id]
      );
      if (!res.rows[0]) return null;
      const student = mapStudentRow(res.rows[0]);
      const gRes = await tx.query(
        `SELECT g.*, sg.is_primary, sg.student_id AS linked_student_id
         FROM ss_student_guardians sg
         JOIN ss_guardians g ON g.id = sg.guardian_id AND g.school_id = sg.school_id
         WHERE sg.school_id = $1 AND sg.student_id = $2
         ORDER BY sg.is_primary DESC, g.created_at ASC`,
        [schoolId, student.id]
      );
      const tRes = await tx.query(
        `SELECT * FROM ss_student_timeline WHERE school_id = $1 AND student_id = $2 ORDER BY created_at DESC LIMIT 100`,
        [schoolId, student.id]
      );
      const dRes = await tx.query(
        `SELECT * FROM ss_student_documents WHERE school_id = $1 AND student_id = $2 ORDER BY created_at DESC`,
        [schoolId, student.id]
      );
      const cRes = await tx.query(
        `SELECT * FROM ss_digital_id_cards WHERE school_id = $1 AND student_id = $2 ORDER BY issued_at DESC LIMIT 5`,
        [schoolId, student.id]
      );
      const lRes = await tx.query(
        `SELECT * FROM ss_class_assignment_logs WHERE school_id = $1 AND student_id = $2 ORDER BY created_at DESC`,
        [schoolId, student.id]
      );
      return {
        student,
        guardians: gRes.rows.map(mapGuardianRow),
        timeline: tRes.rows,
        documents: dRes.rows,
        digitalId: cRes.rows[0] ? mapDigitalIdRow(cRes.rows[0]) : null,
        classLogs: lRes.rows,
      };
    });
  },

  async createStudentTx(
    exec: SqlExecutor,
    schoolId: string,
    student: Record<string, any>,
    guardian: Record<string, any> | null,
    actor: { userId?: string; username?: string; userRole?: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const dup = await tx.query(
        `SELECT id, full_name, admission_number FROM ss_students
         WHERE school_id = $1 AND UPPER(admission_number) = UPPER($2) LIMIT 1`,
        [schoolId, student.admissionNumber]
      );
      if (dup.rows[0]) {
        const err: any = new Error(`Admission number "${student.admissionNumber}" is already assigned to ${dup.rows[0].full_name}.`);
        err.status = 409;
        err.code = 'DUPLICATE_STUDENT';
        throw err;
      }

      const meta = { ...student };
      const ins = await tx.query(
        `INSERT INTO ss_students
          (id, school_id, admission_number, full_name, gender, class_grade, stream, residence_type, programme_id, status, metadata)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)
         RETURNING *`,
        [
          student.id,
          schoolId,
          student.admissionNumber,
          student.fullName,
          student.gender || 'Male',
          student.classGrade || '',
          student.stream || 'A',
          student.residenceType || 'Day',
          student.programmeId || null,
          student.status || 'Active',
          safeJson(meta),
        ]
      );

      let savedGuardian: any = null;
      if (guardian && guardian.fullName) {
        const gRes = await tx.query(
          `INSERT INTO ss_guardians (id, school_id, user_id, full_name, phone_number, email, relationship, metadata)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
           RETURNING *`,
          [
            guardian.id,
            schoolId,
            guardian.userId || null,
            guardian.fullName,
            guardian.phoneNumber || '',
            guardian.email || null,
            guardian.relationship || 'Parent',
            safeJson(guardian),
          ]
        );
        await tx.query(
          `INSERT INTO ss_student_guardians (school_id, student_id, guardian_id, is_primary)
           VALUES ($1,$2,$3,$4) ON CONFLICT (student_id, guardian_id) DO NOTHING`,
          [schoolId, student.id, guardian.id, Boolean(guardian.isPrimaryContact ?? true)]
        );
        savedGuardian = mapGuardianRow({ ...gRes.rows[0], is_primary: true, linked_student_id: student.id });
      }

      await tx.query(
        `INSERT INTO ss_student_timeline (id, school_id, student_id, event_type, title, description, performed_by)
         VALUES ($1,$2,$3,'ENROLMENT','Student Registered',$4,$5)`,
        [
          `tl-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          schoolId,
          student.id,
          `Registered into ${student.classGrade || ''} (${student.stream || 'A'}) [${student.admissionNumber}]`,
          actor.username || 'Registrar',
        ]
      );

      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'STUDENT_CREATE',$4,$5::jsonb)`,
        [
          `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          schoolId,
          actor.userId || 'registrar',
          `Created student ${student.fullName} (${student.admissionNumber})`,
          safeJson({ username: actor.username || 'Registrar', userRole: actor.userRole || 'Registrar', entityType: 'ss_students', entityId: student.id }),
        ]
      );

      return { student: mapStudentRow(ins.rows[0]), guardian: savedGuardian };
    });
  },

  async updateStudentTx(
    exec: SqlExecutor,
    schoolId: string,
    studentId: string,
    updates: Record<string, any>,
    actor: { userId?: string; username?: string; userRole?: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const existingRes = await tx.query(
        `SELECT * FROM ss_students WHERE school_id = $1 AND id = $2 LIMIT 1`,
        [schoolId, studentId]
      );
      if (!existingRes.rows[0]) return null;
      const cur = existingRes.rows[0];
      const nextMeta = { ...(cur.metadata || {}), ...updates, schoolId };
      const fullName = updates.fullName || cur.full_name;
      const upd = await tx.query(
        `UPDATE ss_students
         SET full_name = $1, gender = $2, class_grade = $3, stream = $4, residence_type = $5,
             status = $6, metadata = $7::jsonb, updated_at = NOW()
         WHERE school_id = $8 AND id = $9
         RETURNING *`,
        [
          fullName,
          updates.gender ?? cur.gender,
          updates.classGrade ?? cur.class_grade,
          updates.stream ?? cur.stream,
          updates.residenceType ?? cur.residence_type,
          updates.status ?? cur.status,
          safeJson(nextMeta),
          schoolId,
          studentId,
        ]
      );
      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'STUDENT_UPDATE',$4,$5::jsonb)`,
        [
          `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          schoolId,
          actor.userId || 'registrar',
          `Updated student profile ${fullName}`,
          safeJson({ username: actor.username || 'Registrar', userRole: actor.userRole || 'Registrar', entityType: 'ss_students', entityId: studentId }),
        ]
      );
      return mapStudentRow(upd.rows[0]);
    });
  },

  async changeStatusTx(
    exec: SqlExecutor,
    schoolId: string,
    studentId: string,
    nextStatus: string,
    reason: string,
    actor: { userId?: string; username?: string; userRole?: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const curRes = await tx.query(
        `SELECT * FROM ss_students WHERE school_id = $1 AND id = $2 LIMIT 1`,
        [schoolId, studentId]
      );
      if (!curRes.rows[0]) return null;
      const prevStatus = curRes.rows[0].status;
      const upd = await tx.query(
        `UPDATE ss_students SET status = $1, updated_at = NOW() WHERE school_id = $2 AND id = $3 RETURNING *`,
        [nextStatus, schoolId, studentId]
      );
      await tx.query(
        `INSERT INTO ss_student_timeline (id, school_id, student_id, event_type, title, description, performed_by)
         VALUES ($1,$2,$3,'STATUS_CHANGE',$4,$5,$6)`,
        [
          `tl-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          schoolId,
          studentId,
          `Status Changed to ${nextStatus}`,
          `${prevStatus} -> ${nextStatus}. ${reason || ''}`.trim(),
          actor.username || 'Admin',
        ]
      );
      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'STUDENT_STATUS_CHANGE',$4,$5::jsonb)`,
        [
          `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          schoolId,
          actor.userId || 'admin',
          `Changed status from ${prevStatus} to ${nextStatus}`,
          safeJson({ username: actor.username || 'Admin', userRole: actor.userRole || 'Administrator', entityType: 'ss_students', entityId: studentId }),
        ]
      );
      return mapStudentRow(upd.rows[0]);
    });
  },

  async promoteOrTransferTx(
    exec: SqlExecutor,
    schoolId: string,
    input: {
      studentIds: string[];
      action: string;
      targetClass?: string;
      targetStream?: string;
      academicYear?: string;
      reason?: string;
    },
    actor: { userId?: string; username?: string; userRole?: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const updated: any[] = [];
      for (const sid of input.studentIds) {
        const res = await tx.query(
          `SELECT * FROM ss_students WHERE school_id = $1 AND (id = $2 OR metadata->>'studentId' = $2) LIMIT 1`,
          [schoolId, sid]
        );
        if (!res.rows[0]) continue;
        const cur = res.rows[0];
        let nextClass = cur.class_grade;
        let nextStream = cur.stream;
        let nextStatus = cur.status;
        if (input.action === 'PROMOTE' || input.action === 'TRANSFER') {
          if (!input.targetClass) continue;
          nextClass = input.targetClass;
          nextStream = input.targetStream || cur.stream;
          if (input.action === 'TRANSFER') nextStatus = 'Active';
        } else if (input.action === 'GRADUATE') nextStatus = 'Graduated';
        else if (input.action === 'WITHDRAW') nextStatus = 'Withdrawn';
        else if (input.action === 'TRANSFER_OUT') nextStatus = 'Transferred Out';

        const upd = await tx.query(
          `UPDATE ss_students SET class_grade = $1, stream = $2, status = $3, updated_at = NOW()
           WHERE school_id = $4 AND id = $5 RETURNING *`,
          [nextClass, nextStream, nextStatus, schoolId, cur.id]
        );
        await tx.query(
          `INSERT INTO ss_class_assignment_logs
            (id, school_id, student_id, action_type, previous_class, new_class, previous_stream, new_stream, academic_year, reason, assigned_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [
            `clg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
            schoolId,
            cur.id,
            input.action,
            cur.class_grade,
            nextClass,
            cur.stream,
            nextStream,
            input.academicYear || String(new Date().getFullYear()),
            input.reason || `Bulk ${input.action}`,
            actor.username || 'Registrar',
          ]
        );
        await tx.query(
          `INSERT INTO ss_student_timeline (id, school_id, student_id, event_type, title, description, performed_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [
            `tl-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
            schoolId,
            cur.id,
            input.action === 'PROMOTE' || input.action === 'TRANSFER' ? 'CLASS_ASSIGNMENT' : 'STATUS_CHANGE',
            `Student ${input.action.toLowerCase()}`,
            `${cur.class_grade} (${cur.stream}) -> ${nextClass} (${nextStream}) [${nextStatus}]`,
            actor.username || 'Registrar',
          ]
        );
        updated.push(mapStudentRow(upd.rows[0]));
      }
      return updated;
    });
  },

  async enrollAdmissionAtomically(
    exec: SqlExecutor,
    schoolId: string,
    admissionId: string,
    placement: Record<string, any>,
    actor: { userId?: string; username?: string; userRole?: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const admRes = await tx.query(
        `SELECT * FROM ss_admissions WHERE school_id = $1 AND id = $2 LIMIT 1`,
        [schoolId, admissionId]
      );
      if (!admRes.rows[0]) return null;
      const adm = admRes.rows[0];
      const meta = adm.metadata && typeof adm.metadata === 'object' ? adm.metadata : {};
      if (adm.status === 'Enrolled' && meta.createdStudentId) {
        const exStu = await tx.query(`SELECT * FROM ss_students WHERE school_id = $1 AND id = $2`, [schoolId, meta.createdStudentId]);
        if (exStu.rows[0]) {
          return { idempotentReplay: true, student: mapStudentRow(exStu.rows[0]), guardian: null, digitalId: null };
        }
      }

      const year = new Date().getFullYear();
      const cntRes = await tx.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM ss_students WHERE school_id = $1`, [schoolId]);
      const seq = Number(cntRes.rows[0]?.cnt || 0) + 1;
      const studentIdCode = `LIN-${year}-${String(Math.floor(1000 + Math.random() * 9000))}`;
      const admissionNumber = `ADM-${year}-${String(seq).padStart(4, '0')}-${crypto.randomBytes(1).toString('hex').toUpperCase()}`;
      const stuDbId = `stu-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const qrHash = crypto.createHash('sha256').update(`${schoolId}:${stuDbId}:${admissionNumber}:${Date.now()}`).digest('hex');

      const studentMeta = {
        studentId: studentIdCode,
        firstName: meta.applicantFirstName || adm.applicant_name.split(' ')[0] || adm.applicant_name,
        lastName: meta.applicantLastName || adm.applicant_name.split(' ').slice(1).join(' ') || '',
        dateOfBirth: meta.dateOfBirth || '',
        previousSchool: meta.previousSchoolName || '',
        programmeName: placement.programmeName || meta.programmeName || '',
        qrVerificationHash: qrHash,
        admissionApplicationId: admissionId,
      };

      const stuIns = await tx.query(
        `INSERT INTO ss_students
          (id, school_id, admission_number, full_name, gender, class_grade, stream, residence_type, programme_id, status, metadata)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'Active',$10::jsonb)
         RETURNING *`,
        [
          stuDbId,
          schoolId,
          admissionNumber,
          adm.applicant_name,
          meta.gender || 'Male',
          placement.classGrade || adm.target_class || '',
          placement.stream || 'A',
          meta.residenceType || 'Day',
          placement.programmeId || meta.programmeId || null,
          safeJson(studentMeta),
        ]
      );

      let guardianOut: any = null;
      if (meta.guardianName && meta.guardianPhone) {
        const gid = `gdn-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
        const gRes = await tx.query(
          `INSERT INTO ss_guardians (id, school_id, full_name, phone_number, email, relationship, metadata)
           VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb) RETURNING *`,
          [gid, schoolId, meta.guardianName, meta.guardianPhone, meta.guardianEmail || null, meta.guardianRelationship || 'Parent', safeJson({ isPrimaryContact: true })]
        );
        await tx.query(
          `INSERT INTO ss_student_guardians (school_id, student_id, guardian_id, is_primary)
           VALUES ($1,$2,$3,TRUE) ON CONFLICT DO NOTHING`,
          [schoolId, stuDbId, gid]
        );
        guardianOut = mapGuardianRow({ ...gRes.rows[0], is_primary: true, linked_student_id: stuDbId });
      }

      const cardId = `id-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const serial = `ID-${year}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const expiresAt = `${year + 1}-12-31T23:59:59.000Z`;
      const payload = { schoolId, studentId: studentIdCode, admissionNo: admissionNumber, name: adm.applicant_name, hash: qrHash };
      const cardIns = await tx.query(
        `INSERT INTO ss_digital_id_cards (id, school_id, student_id, card_serial_number, qr_payload_hash, qr_payload, status, expires_at, issued_by)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,'Active',$7,$8) RETURNING *`,
        [cardId, schoolId, stuDbId, serial, qrHash, safeJson(payload), expiresAt, actor.username || 'Registrar']
      );

      await tx.query(
        `INSERT INTO ss_student_timeline (id, school_id, student_id, event_type, title, description, performed_by)
         VALUES ($1,$2,$3,'ENROLMENT','Student Enrolled',$4,$5)`,
        [
          `tl-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          schoolId,
          stuDbId,
          `Enrolled from admission ${meta.applicationNumber || admissionId} into ${placement.classGrade || adm.target_class || ''}`,
          actor.username || 'Registrar',
        ]
      );

      const nextAdmMeta = { ...meta, createdStudentId: stuDbId, enrolledAt: new Date().toISOString() };
      await tx.query(
        `UPDATE ss_admissions SET status = 'Enrolled', metadata = $1::jsonb WHERE school_id = $2 AND id = $3`,
        [safeJson(nextAdmMeta), schoolId, admissionId]
      );

      await tx.query(
        `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
         VALUES ($1,$2,$3,'ADMISSION_ENROLL',$4,$5::jsonb)`,
        [
          `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          schoolId,
          actor.userId || 'registrar',
          `Atomically enrolled ${adm.applicant_name} (${admissionNumber})`,
          safeJson({ username: actor.username || 'Registrar', userRole: actor.userRole || 'Registrar', entityType: 'ss_admissions', entityId: admissionId }),
        ]
      );

      return {
        idempotentReplay: false,
        student: mapStudentRow(stuIns.rows[0]),
        guardian: guardianOut,
        digitalId: mapDigitalIdRow(cardIns.rows[0]),
      };
    });
  },

  async issueDigitalIdTx(
    exec: SqlExecutor,
    schoolId: string,
    studentId: string,
    expiresAt: string | undefined,
    actor: { userId?: string; username?: string; userRole?: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const stuRes = await tx.query(`SELECT * FROM ss_students WHERE school_id = $1 AND id = $2 LIMIT 1`, [schoolId, studentId]);
      if (!stuRes.rows[0]) return null;
      const stu = mapStudentRow(stuRes.rows[0]);
      await tx.query(
        `UPDATE ss_digital_id_cards SET status = 'Replaced' WHERE school_id = $1 AND student_id = $2 AND status = 'Active'`,
        [schoolId, studentId]
      );
      const year = new Date().getFullYear();
      const serial = `ID-${year}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const qrHash = crypto.createHash('sha256').update(`${schoolId}:${studentId}:${serial}:${Date.now()}`).digest('hex');
      const exp = expiresAt || `${year + 1}-12-31T23:59:59.000Z`;
      const payload = { schoolId, studentId: stu.studentId, admissionNo: stu.admissionNumber, name: stu.fullName, hash: qrHash };
      const ins = await tx.query(
        `INSERT INTO ss_digital_id_cards (id, school_id, student_id, card_serial_number, qr_payload_hash, qr_payload, status, expires_at, issued_by)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,'Active',$7,$8) RETURNING *`,
        [`id-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`, schoolId, studentId, serial, qrHash, safeJson(payload), exp, actor.username || 'Registrar']
      );
      await tx.query(
        `INSERT INTO ss_student_timeline (id, school_id, student_id, event_type, title, description, performed_by)
         VALUES ($1,$2,$3,'ID_ISSUED','Digital ID Card Issued',$4,$5)`,
        [`tl-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`, schoolId, studentId, `Serial ${serial}, expires ${exp}`, actor.username || 'Registrar']
      );
      return mapDigitalIdRow(ins.rows[0]);
    });
  },

  async revokeDigitalIdTx(
    exec: SqlExecutor,
    schoolId: string,
    studentId: string,
    reason: string,
    actor: { userId?: string; username?: string; userRole?: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const upd = await tx.query(
        `UPDATE ss_digital_id_cards
         SET status = 'Revoked', revoked_at = NOW(), revoked_reason = $1
         WHERE school_id = $2 AND student_id = $3 AND status = 'Active'
         RETURNING *`,
        [reason || 'Administrative revocation', schoolId, studentId]
      );
      if (upd.rows[0]) {
        await tx.query(
          `INSERT INTO ss_student_timeline (id, school_id, student_id, event_type, title, description, performed_by)
           VALUES ($1,$2,$3,'ID_REVOKED','Digital ID Revoked',$4,$5)`,
          [`tl-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`, schoolId, studentId, reason || 'Revoked by administrator', actor.username || 'Registrar']
        );
      }
      return upd.rows.map(mapDigitalIdRow);
    });
  },

  async verifyQr(exec: SqlExecutor, schoolId: string, qrString?: string, studentId?: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      let card: any = null;
      let stuRow: any = null;

      if (qrString) {
        let parsedHash: string | null = null;
        try {
          const parsed = JSON.parse(qrString);
          parsedHash = parsed?.hash || null;
          if (parsedHash) {
            const cRes = await tx.query(`SELECT * FROM ss_digital_id_cards WHERE school_id = $1 AND qr_payload_hash = $2 ORDER BY issued_at DESC LIMIT 1`, [schoolId, parsedHash]);
            card = cRes.rows[0] || null;
          }
        } catch {
          const cRes = await tx.query(`SELECT * FROM ss_digital_id_cards WHERE school_id = $1 AND (qr_payload_hash = $2 OR card_serial_number = $2) ORDER BY issued_at DESC LIMIT 1`, [schoolId, qrString]);
          card = cRes.rows[0] || null;
        }
      }

      if (card) {
        const sRes = await tx.query(`SELECT * FROM ss_students WHERE school_id = $1 AND id = $2 LIMIT 1`, [schoolId, card.student_id]);
        stuRow = sRes.rows[0] || null;
      } else if (studentId || qrString) {
        const key = String(studentId || qrString);
        const sRes = await tx.query(
          `SELECT * FROM ss_students WHERE school_id = $1 AND (LOWER(admission_number) = LOWER($2) OR LOWER(COALESCE(metadata->>'studentId','')) = LOWER($2) OR id = $2) LIMIT 1`,
          [schoolId, key]
        );
        stuRow = sRes.rows[0] || null;
        if (stuRow) {
          const cRes = await tx.query(`SELECT * FROM ss_digital_id_cards WHERE school_id = $1 AND student_id = $2 ORDER BY issued_at DESC LIMIT 1`, [schoolId, stuRow.id]);
          card = cRes.rows[0] || null;
        }
      }

      if (!stuRow) return null;
      const stu = mapStudentRow(stuRow);
      const isRevoked = card && card.status === 'Revoked';
      const isExpired = card && card.expires_at && new Date(card.expires_at).getTime() < Date.now();
      const verified = stu.status === 'Active' && !isRevoked && !isExpired;
      return {
        verified,
        status: isRevoked ? 'Revoked' : isExpired ? 'Expired' : stu.status,
        reason: isRevoked ? 'QR ID card has been revoked.' : isExpired ? 'QR ID card has expired.' : undefined,
        student: {
          id: stu.id,
          studentId: stu.studentId,
          admissionNumber: stu.admissionNumber,
          fullName: stu.fullName,
          classGrade: stu.classGrade,
          stream: stu.stream,
          status: stu.status,
        },
        digitalId: card ? mapDigitalIdRow(card) : null,
      };
    });
  },

  async listGuardians(exec: SqlExecutor, schoolId: string, studentId?: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      if (studentId) {
        const res = await tx.query(
          `SELECT g.*, sg.is_primary, sg.student_id AS linked_student_id
           FROM ss_student_guardians sg
           JOIN ss_guardians g ON g.id = sg.guardian_id AND g.school_id = sg.school_id
           WHERE sg.school_id = $1 AND sg.student_id = $2
           ORDER BY sg.is_primary DESC, g.created_at ASC`,
          [schoolId, studentId]
        );
        return res.rows.map(mapGuardianRow);
      }
      const res = await tx.query(
        `SELECT g.*, (SELECT sg.student_id FROM ss_student_guardians sg WHERE sg.guardian_id = g.id AND sg.school_id = g.school_id LIMIT 1) AS linked_student_id
         FROM ss_guardians g WHERE g.school_id = $1 ORDER BY g.created_at DESC`,
        [schoolId]
      );
      return res.rows.map(mapGuardianRow);
    });
  },

  async createGuardianTx(exec: SqlExecutor, schoolId: string, input: Record<string, any>) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = input.id || `gdn-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const ins = await tx.query(
        `INSERT INTO ss_guardians (id, school_id, user_id, full_name, phone_number, email, relationship, metadata)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb) RETURNING *`,
        [id, schoolId, input.userId || null, input.fullName, input.phoneNumber || '', input.email || null, input.relationship || 'Parent', safeJson(input)]
      );
      const linkedIds = Array.isArray(input.linkedStudentIds) && input.linkedStudentIds.length > 0
        ? input.linkedStudentIds
        : input.studentId ? [input.studentId] : [];
      for (const sid of linkedIds) {
        await tx.query(
          `INSERT INTO ss_student_guardians (school_id, student_id, guardian_id, is_primary)
           VALUES ($1,$2,$3,$4) ON CONFLICT (student_id, guardian_id) DO NOTHING`,
          [schoolId, sid, id, Boolean(input.isPrimaryContact)]
        );
      }
      return mapGuardianRow({ ...ins.rows[0], linked_student_id: linkedIds[0] });
    });
  },
};

export const v25AttendanceRepo = {
  async listStudentAttendance(
    exec: SqlExecutor,
    schoolId: string,
    filters?: { date?: string; studentId?: string; classGrade?: string; startDate?: string; endDate?: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const conds = ['school_id = $1'];
      const params: any[] = [schoolId];
      let i = 2;
      if (filters?.date) { conds.push(`attendance_date = $${i++}::date`); params.push(filters.date); }
      if (filters?.studentId) { conds.push(`student_id = $${i++}`); params.push(filters.studentId); }
      if (filters?.classGrade) { conds.push(`class_grade = $${i++}`); params.push(filters.classGrade); }
      if (filters?.startDate) { conds.push(`attendance_date >= $${i++}::date`); params.push(filters.startDate); }
      if (filters?.endDate) { conds.push(`attendance_date <= $${i++}::date`); params.push(filters.endDate); }
      const res = await tx.query(
        `SELECT * FROM ss_student_attendance WHERE ${conds.join(' AND ')} ORDER BY attendance_date DESC LIMIT 2000`,
        params
      );
      return res.rows.map((r: any) => ({
        id: r.id,
        schoolId: r.school_id,
        studentId: r.student_id,
        date: r.attendance_date ? new Date(r.attendance_date).toISOString().split('T')[0] : '',
        session: r.session,
        status: r.status,
        classGrade: r.class_grade,
      }));
    });
  },

  async bulkMarkAttendanceTx(
    exec: SqlExecutor,
    schoolId: string,
    records: Array<{ studentId: string; date: string; session?: string; status: string; classGrade?: string }>,
    actor: { userId?: string; username?: string; userRole?: string }
  ) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const saved: any[] = [];
      const absentStudentIds: string[] = [];
      for (const rec of records) {
        const stuCheck = await tx.query(`SELECT id, class_grade FROM ss_students WHERE school_id = $1 AND id = $2 LIMIT 1`, [schoolId, rec.studentId]);
        if (!stuCheck.rows[0]) continue;
        const session = rec.session || 'Morning';
        const id = `att-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
        const up = await tx.query(
          `INSERT INTO ss_student_attendance (id, school_id, student_id, attendance_date, session, status, class_grade)
           VALUES ($1,$2,$3,$4::date,$5,$6,$7)
           ON CONFLICT (school_id, student_id, attendance_date, session)
           DO UPDATE SET status = EXCLUDED.status, class_grade = EXCLUDED.class_grade
           RETURNING *`,
          [id, schoolId, rec.studentId, rec.date, session, rec.status, rec.classGrade || stuCheck.rows[0].class_grade]
        );
        saved.push(up.rows[0]);
        if (String(rec.status).toLowerCase() === 'absent') {
          absentStudentIds.push(rec.studentId);
        }
      }
      if (absentStudentIds.length > 0) {
        await tx.query(
          `INSERT INTO ss_communication_messages
            (id, school_id, channel, provider_name, provider_status, delivery_status, audience_scope, target_ref, message_body, consent_verified, created_by_user_id)
           VALUES ($1,$2,'SMS','NONE','NOT_CONFIGURED','PROVIDER_NOT_CONFIGURED','ABSENCE_ALERT',$3,$4,FALSE,$5)`,
          [
            `comm-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
            schoolId,
            `${absentStudentIds.length}_absent`,
            `Attendance absence alerts prepared for ${absentStudentIds.length} learner(s). Configure an SMS gateway to deliver.`,
            actor.userId || 'teacher',
          ]
        );
      }
      return { savedCount: saved.length, absenceAlertQueued: absentStudentIds.length };
    });
  },

  async getAttendanceSummary(exec: SqlExecutor, schoolId: string, startDate?: string, endDate?: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const conds = ['school_id = $1'];
      const params: any[] = [schoolId];
      let i = 2;
      if (startDate) { conds.push(`attendance_date >= $${i++}::date`); params.push(startDate); }
      if (endDate) { conds.push(`attendance_date <= $${i++}::date`); params.push(endDate); }
      const totRes = await tx.query(
        `SELECT status, COUNT(*)::int AS cnt FROM ss_student_attendance WHERE ${conds.join(' AND ')} GROUP BY status`,
        params
      );
      const counts: Record<string, number> = { Present: 0, Absent: 0, Late: 0, Excused: 0 };
      let total = 0;
      for (const r of totRes.rows) {
        const k = String(r.status || 'Present');
        counts[k] = (counts[k] || 0) + Number(r.cnt || 0);
        total += Number(r.cnt || 0);
      }
      const absPat = await tx.query(
        `SELECT student_id, COUNT(*)::int AS absences
         FROM ss_student_attendance
         WHERE ${conds.join(' AND ')} AND LOWER(status) = 'absent'
         GROUP BY student_id
         HAVING COUNT(*) >= 3
         ORDER BY absences DESC LIMIT 50`,
        params
      );
      const attendanceRate = total > 0 ? Math.round(((counts.Present + counts.Late) / total) * 1000) / 10 : 0;
      return { total, counts, attendanceRate, chronicAbsencePatterns: absPat.rows };
    });
  },
};

export const v25OpsRepo = {
  async upsertNurseryCompetency(exec: SqlExecutor, schoolId: string, input: Record<string, any>) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = input.id || `nc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const res = await tx.query(
        `INSERT INTO ss_nursery_competencies
          (id, school_id, student_id, class_grade, term, academic_year, language_literacy, numeracy_discovery, social_emotional, motor_skills_health, ple_readiness_status, teacher_observation, assessed_by, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW())
         ON CONFLICT (school_id, student_id, term, academic_year)
         DO UPDATE SET
           language_literacy = EXCLUDED.language_literacy,
           numeracy_discovery = EXCLUDED.numeracy_discovery,
           social_emotional = EXCLUDED.social_emotional,
           motor_skills_health = EXCLUDED.motor_skills_health,
           ple_readiness_status = EXCLUDED.ple_readiness_status,
           teacher_observation = EXCLUDED.teacher_observation,
           assessed_by = EXCLUDED.assessed_by,
           updated_at = NOW()
         RETURNING *`,
        [
          id, schoolId, input.studentId, input.classGrade || '', input.term, input.academicYear,
          input.languageLiteracy || 'Developing', input.numeracyDiscovery || 'Developing',
          input.socialEmotional || 'Proficient', input.motorSkillsHealth || 'Proficient',
          input.pleReadinessStatus || 'Not Applicable', input.teacherObservation || '', input.assessedBy || 'Teacher',
        ]
      );
      return res.rows[0];
    });
  },

  async createDormitory(exec: SqlExecutor, schoolId: string, input: Record<string, any>) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = input.id || `dorm-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const res = await tx.query(
        `INSERT INTO ss_dormitories (id, school_id, name, gender, level_scope, capacity, matron_or_warden)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [id, schoolId, input.name, input.gender || 'Mixed', input.levelScope || 'ALL', Math.max(1, Number(input.capacity || 40)), input.matronOrWarden || 'Warden']
      );
      return res.rows[0];
    });
  },

  async createExeatPass(exec: SqlExecutor, schoolId: string, input: Record<string, any>) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = input.id || `ex-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const res = await tx.query(
        `INSERT INTO ss_exeat_passes
          (id, school_id, student_id, reason, destination, escort_guardian, departure_date, expected_return_date, status, requested_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8::date,'Pending Approval',$9) RETURNING *`,
        [id, schoolId, input.studentId, input.reason, input.destination, input.escortGuardian || '', input.departureDate, input.expectedReturnDate, input.requestedByUserId]
      );
      return res.rows[0];
    });
  },

  async reviewExeatPass(exec: SqlExecutor, schoolId: string, exeatId: string, status: string, reviewerUserId: string, note: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `UPDATE ss_exeat_passes
         SET status = $1, reviewed_by_user_id = $2, review_note = $3, updated_at = NOW(),
             actual_return_date = CASE WHEN $1 = 'Returned' THEN CURRENT_DATE ELSE actual_return_date END
         WHERE school_id = $4 AND id = $5
         RETURNING *`,
        [status, reviewerUserId, note || '', schoolId, exeatId]
      );
      return res.rows[0] || null;
    });
  },

  async listCommunicationMessages(exec: SqlExecutor, schoolId: string, channel?: string) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = channel
        ? await tx.query(`SELECT * FROM ss_communication_messages WHERE school_id = $1 AND channel = $2 ORDER BY created_at DESC LIMIT 200`, [schoolId, channel])
        : await tx.query(`SELECT * FROM ss_communication_messages WHERE school_id = $1 ORDER BY created_at DESC LIMIT 200`, [schoolId]);
      return res.rows;
    });
  },

  async recordCommunicationMessage(exec: SqlExecutor, schoolId: string, input: Record<string, any>) {
    return withTenantContext(exec, schoolId, async (tx) => {
      const id = `comm-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const res = await tx.query(
        `INSERT INTO ss_communication_messages
          (id, school_id, channel, provider_name, provider_status, delivery_status, audience_scope, target_ref, recipient_contact_masked, subject, message_body, consent_verified, created_by_user_id, metadata)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb)
         RETURNING *`,
        [
          id, schoolId, input.channel, input.providerName || 'NONE',
          input.providerStatus || 'NOT_CONFIGURED', input.deliveryStatus || 'PROVIDER_NOT_CONFIGURED',
          input.audienceScope || 'INDIVIDUAL', input.targetRef || null, maskContact(input.recipientContact),
          input.subject || null, input.messageBody, Boolean(input.consentVerified), input.createdByUserId || null,
          safeJson(input.metadata || {}),
        ]
      );
      return res.rows[0];
    });
  },

  async postBalancedJournal(
    exec: SqlExecutor,
    schoolId: string,
    ledgerScope: 'SCHOOL_FEES' | 'PLATFORM_SUBSCRIPTION',
    entryDate: string,
    lines: Array<{ accountCode: string; accountName: string; accountType: string; debit: number; credit: number; description?: string; sourceRef?: string }>,
    actorUserId?: string
  ) {
    const totalDebit = Math.round(lines.reduce((s, l) => s + Number(l.debit || 0), 0) * 100) / 100;
    const totalCredit = Math.round(lines.reduce((s, l) => s + Number(l.credit || 0), 0) * 100) / 100;
    if (lines.length < 2 || Math.abs(totalDebit - totalCredit) > 0.005) {
      const err: any = new Error(`Unbalanced accounting journal: debits (${totalDebit}) must equal credits (${totalCredit}).`);
      err.status = 400;
      err.code = 'UNBALANCED_JOURNAL';
      throw err;
    }
    return withTenantContext(exec, schoolId, async (tx) => {
      const journalRef = `JRN-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const inserted: any[] = [];
      for (const l of lines) {
        const res = await tx.query(
          `INSERT INTO ss_accounting_entries
            (id, school_id, ledger_scope, journal_ref, entry_date, account_code, account_name, account_type, debit_amount, credit_amount, description, source_ref, created_by_user_id)
           VALUES ($1,$2,$3,$4,$5::date,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
          [
            `ae-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
            schoolId, ledgerScope, journalRef, entryDate, l.accountCode, l.accountName, l.accountType,
            Number(l.debit || 0), Number(l.credit || 0), l.description || null, l.sourceRef || null, actorUserId || null,
          ]
        );
        inserted.push(res.rows[0]);
      }
      return { journalRef, totalDebit, totalCredit, lines: inserted };
    });
  },

  async computeFinancialStatements(exec: SqlExecutor, schoolId: string, ledgerScope: 'SCHOOL_FEES' | 'PLATFORM_SUBSCRIPTION') {
    return withTenantContext(exec, schoolId, async (tx) => {
      const res = await tx.query(
        `SELECT account_code, account_name, account_type,
                SUM(debit_amount)::numeric(14,2) AS total_debit,
                SUM(credit_amount)::numeric(14,2) AS total_credit
         FROM ss_accounting_entries
         WHERE school_id = $1 AND ledger_scope = $2
         GROUP BY account_code, account_name, account_type
         ORDER BY account_code ASC`,
        [schoolId, ledgerScope]
      );
      let trialDebit = 0, trialCredit = 0;
      let totalIncome = 0, totalExpense = 0;
      let totalAssets = 0, totalLiabilities = 0, totalEquity = 0;
      let ar = 0, ap = 0, cashbookNet = 0;
      const trialBalance = res.rows.map((r: any) => {
        const d = Number(r.total_debit || 0);
        const c = Number(r.total_credit || 0);
        trialDebit += d;
        trialCredit += c;
        const t = String(r.account_type);
        if (t === 'INCOME') totalIncome += c - d;
        if (t === 'EXPENSE') totalExpense += d - c;
        if (t === 'ASSET') totalAssets += d - c;
        if (t === 'LIABILITY') totalLiabilities += c - d;
        if (t === 'EQUITY') totalEquity += c - d;
        if (String(r.account_code).startsWith('1200') || String(r.account_name).toLowerCase().includes('receivable')) ar += d - c;
        if (String(r.account_code).startsWith('2100') || String(r.account_name).toLowerCase().includes('payable')) ap += c - d;
        if (String(r.account_code).startsWith('1000') || String(r.account_code).startsWith('1100') || String(r.account_name).toLowerCase().includes('cash') || String(r.account_name).toLowerCase().includes('bank')) cashbookNet += d - c;
        return { accountCode: r.account_code, accountName: r.account_name, accountType: t, debit: d, credit: c };
      });
      const balanced = Math.abs(trialDebit - trialCredit) < 0.01;
      const netProfit = Math.round((totalIncome - totalExpense) * 100) / 100;
      return {
        ledgerScope,
        entryCount: trialBalance.length,
        balanced,
        incompleteDataWarning: trialBalance.length === 0 ? 'No posted double-entry journal lines for this ledger scope.' : !balanced ? 'Trial balance is out of balance; review journal entries.' : null,
        trialBalance: { totalDebit: Math.round(trialDebit * 100) / 100, totalCredit: Math.round(trialCredit * 100) / 100, accounts: trialBalance },
        profitAndLoss: { totalIncome, totalExpense, netProfit },
        balanceSheet: { totalAssets, totalLiabilities, totalEquity: totalEquity + netProfit },
        cashbookNet,
        accountsReceivable: ar,
        accountsPayable: ap,
      };
    });
  },
};
