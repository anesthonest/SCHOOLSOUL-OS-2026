import crypto from 'crypto';
import type { SqlExecutor } from './storageEngine';
import { withTransaction } from './storageEngine';
import { migrateJsonDataToPostgres } from './jsonToPostgresMigrator';
import { migrateV24IdentityDataToPostgres } from './v24Migrator';
import type { ServerDBData } from '../store';

export interface V25MigrationResult {
  version: string;
  migratedDigitalIds: number;
  migratedTimeline: number;
  migratedClassLogs: number;
  migratedDocuments: number;
  migratedNursery: number;
  migratedDormitories: number;
  migratedBedAllocations: number;
  migratedExeats: number;
  conflicts: Array<{ entity: string; id: string; severity: 'WARN' | 'ERROR'; reason: string }>;
}

export async function migrateV25DataToPostgres(
  exec: SqlExecutor,
  db: ServerDBData
): Promise<V25MigrationResult> {
  await migrateJsonDataToPostgres(exec, db);
  await migrateV24IdentityDataToPostgres(db, exec);

  const conflicts: V25MigrationResult['conflicts'] = [];
  let migratedDigitalIds = 0;
  let migratedTimeline = 0;
  let migratedClassLogs = 0;
  let migratedDocuments = 0;
  let migratedNursery = 0;
  let migratedDormitories = 0;
  let migratedBedAllocations = 0;
  let migratedExeats = 0;

  await withTransaction(exec, async (tx) => {
    await tx.query(`SELECT set_config('app.bypass_rls', 'on', true)`);

    const stuRows = await tx.query<{ id: string; school_id: string }>(`SELECT id, school_id FROM ss_students`);
    const stuSchoolMap = new Map<string, string>();
    for (const r of stuRows.rows) stuSchoolMap.set(r.id, r.school_id);

    for (const card of (db as any).digitalIdCards || []) {
      const sSchool = stuSchoolMap.get(card.studentId);
      if (!sSchool) {
        conflicts.push({ entity: 'ss_digital_id_cards', id: card.id || 'unknown', severity: 'WARN', reason: 'Student not found; skipped.' });
        continue;
      }
      const qrHash = card.qrPayloadHash || crypto.createHash('sha256').update(String(card.qrPayload || card.id)).digest('hex');
      const exp = card.expiresAt ? new Date(card.expiresAt).toISOString() : new Date(Date.now() + 365 * 86400_000).toISOString();
      await tx.query(
        `INSERT INTO ss_digital_id_cards (id, school_id, student_id, card_serial_number, qr_payload_hash, qr_payload, status, expires_at, issued_by)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9)
         ON CONFLICT (id) DO NOTHING`,
        [card.id, sSchool, card.studentId, card.cardSerialNumber || card.id, qrHash, JSON.stringify({ raw: card.qrPayload || '' }), card.status || 'Active', exp, card.issuedBy || 'Migrator']
      );
      migratedDigitalIds++;
    }

    for (const tl of (db as any).studentTimeline || []) {
      const sSchool = stuSchoolMap.get(tl.studentId);
      if (!sSchool) continue;
      await tx.query(
        `INSERT INTO ss_student_timeline (id, school_id, student_id, event_type, title, description, performed_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
        [tl.id, sSchool, tl.studentId, tl.eventType || 'EVENT', tl.title || 'Record Event', tl.description || '', tl.performedBy || 'System']
      );
      migratedTimeline++;
    }

    for (const cl of (db as any).classAssignmentLogs || []) {
      const sSchool = stuSchoolMap.get(cl.studentId);
      if (!sSchool) continue;
      await tx.query(
        `INSERT INTO ss_class_assignment_logs (id, school_id, student_id, action_type, previous_class, new_class, previous_stream, new_stream, academic_year, reason, assigned_by)
         VALUES ($1,$2,$3,'CLASS_TRANSFER',$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
        [cl.id, sSchool, cl.studentId, cl.previousClass || '', cl.newClass || '', cl.previousStream || '', cl.newStream || '', cl.academicYear || '', cl.reason || '', cl.assignedBy || 'System']
      );
      migratedClassLogs++;
    }

    for (const doc of (db as any).studentDocuments || []) {
      const sSchool = stuSchoolMap.get(doc.studentId);
      if (!sSchool) continue;
      await tx.query(
        `INSERT INTO ss_student_documents (id, school_id, student_id, title, category, file_name, file_type)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
        [doc.id, sSchool, doc.studentId, doc.title || 'Document', doc.category || 'GENERAL', doc.fileName || '', doc.fileType || '']
      );
      migratedDocuments++;
    }

    for (const nc of (db as any).nurseryCompetencies || []) {
      const sSchool = stuSchoolMap.get(nc.studentId);
      if (!sSchool) continue;
      await tx.query(
        `INSERT INTO ss_nursery_competencies (id, school_id, student_id, class_grade, term, academic_year, language_literacy, numeracy_discovery, social_emotional, motor_skills_health, ple_readiness_status, teacher_observation, assessed_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (school_id, student_id, term, academic_year) DO NOTHING`,
        [nc.id, sSchool, nc.studentId, nc.classGrade || '', nc.term || 'Term I', nc.academicYear || '2026', nc.languageLiteracy || 'Developing', nc.numeracyDiscovery || 'Developing', nc.socialEmotional || 'Proficient', nc.motorSkillsHealth || 'Proficient', nc.pleReadinessStatus || 'Not Applicable', nc.teacherObservation || '', nc.assessedBy || 'Teacher']
      );
      migratedNursery++;
    }

    for (const d of (db as any).dormitories || []) {
      await tx.query(
        `INSERT INTO ss_dormitories (id, school_id, name, gender, level_scope, capacity, matron_or_warden)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
        [d.id, d.schoolId, d.name, d.gender || 'Mixed', d.levelScope || 'ALL', Math.max(1, Number(d.capacity || 40)), d.matronOrWarden || 'Warden']
      );
      migratedDormitories++;
    }

    for (const ba of (db as any).bedAllocations || []) {
      const sSchool = stuSchoolMap.get(ba.studentId);
      if (!sSchool) continue;
      await tx.query(
        `INSERT INTO ss_bed_allocations (id, school_id, dormitory_id, student_id, bed_number, academic_year, status, allocated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        [ba.id, sSchool, ba.dormitoryId, ba.studentId, ba.bedNumber || 'B1', ba.academicYear || '2026', ba.status === 'Vacated' ? 'Vacated' : 'Active', ba.allocatedBy || 'Warden']
      );
      migratedBedAllocations++;
    }

    for (const ex of (db as any).exeatPasses || []) {
      const sSchool = stuSchoolMap.get(ex.studentId);
      if (!sSchool) continue;
      const reqBy = ex.requestedByUserId || 'warden';
      const revBy = ex.reviewedByUserId && ex.reviewedByUserId !== reqBy ? ex.reviewedByUserId : null;
      await tx.query(
        `INSERT INTO ss_exeat_passes (id, school_id, student_id, reason, destination, escort_guardian, departure_date, expected_return_date, status, requested_by_user_id, reviewed_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8::date,$9,$10,$11) ON CONFLICT (id) DO NOTHING`,
        [ex.id, sSchool, ex.studentId, ex.reason || 'Authorized Exeat', ex.destination || 'Home', ex.escortGuardian || '', ex.departureDate || '2026-01-01', ex.expectedReturnDate || '2026-01-02', ex.status || 'Pending Approval', reqBy, revBy]
      );
      migratedExeats++;
    }
  });

  return {
    version: '2026.25.0',
    migratedDigitalIds,
    migratedTimeline,
    migratedClassLogs,
    migratedDocuments,
    migratedNursery,
    migratedDormitories,
    migratedBedAllocations,
    migratedExeats,
    conflicts,
  };
}
