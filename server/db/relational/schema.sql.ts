/**
 * SchoolSoul OS — V22.0 Normalized Relational PostgreSQL Schema (2026.22.0)
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Replaces single-blob JSONB operational storage with 39 normalized relational
 * tables, strict foreign keys, tenant-scoped unique constraints, composite
 * indexes, Segregation-of-Duties CHECK constraints, an immutable completed
 * payment trigger, and PostgreSQL Row-Level Security (RLS) policies.
 */

export const V22_RELATIONAL_VERSION = '2026.22.0';
export const V23_RELATIONAL_VERSION = '2026.23.0';
export const V24_RELATIONAL_VERSION = '2026.24.0';

export const V22_TENANT_SCOPED_TABLES = [
  'ss_campuses',
  'ss_users',
  'ss_staff',
  'ss_staff_responsibilities',
  'ss_academic_years',
  'ss_academic_terms',
  'ss_classes',
  'ss_streams',
  'ss_subjects',
  'ss_a_level_combinations',
  'ss_students',
  'ss_admissions',
  'ss_guardians',
  'ss_student_guardians',
  'ss_subject_enrolments',
  'ss_faculties',
  'ss_departments',
  'ss_programmes',
  'ss_courses',
  'ss_course_registrations',
  'ss_timetable_slots',
  'ss_student_attendance',
  'ss_assessments',
  'ss_mark_sheets',
  'ss_student_marks',
  'ss_report_cards',
  'ss_fee_structures',
  'ss_student_fee_accounts',
  'ss_invoices',
  'ss_payment_records',
  'ss_fee_receipts',
  'ss_school_regulations',
  'ss_safeguarding_cases',
  'ss_audit_events',
  'ss_sync_operations',
  'ss_provider_transactions',
] as const;

export const V23_TENANT_SCOPED_TABLES = [
  'ss_notices',
  'ss_notifications',
  'ss_payment_allocations',
  'ss_student_discipline',
  'ss_system_config',
  'ss_approval_requests',
] as const;

export const TENANT_SCOPED_TABLES = [
  ...V22_TENANT_SCOPED_TABLES,
  ...V23_TENANT_SCOPED_TABLES,
] as const;

export const V24_TENANT_SCOPED_TABLES = [
  'ss_tenant_memberships',
  'ss_user_sessions',
  'ss_auth_security_events',
  'ss_account_requests',
  'ss_account_recovery_requests',
  'ss_institution_verifications',
  'ss_headteacher_history',
  'ss_academic_calendar_events',
] as const;

export const ALL_V24_TENANT_SCOPED_TABLES = [
  ...TENANT_SCOPED_TABLES,
  ...V24_TENANT_SCOPED_TABLES,
] as const;

export const V25_RELATIONAL_VERSION = '2026.25.0';

export const V25_TENANT_SCOPED_TABLES = [
  'ss_student_documents',
  'ss_student_timeline',
  'ss_digital_id_cards',
  'ss_class_assignment_logs',
  'ss_nursery_competencies',
  'ss_dormitories',
  'ss_bed_allocations',
  'ss_exeat_passes',
  'ss_communication_messages',
  'ss_accounting_entries',
] as const;

export const ALL_V25_TENANT_SCOPED_TABLES = [
  ...ALL_V24_TENANT_SCOPED_TABLES,
  ...V25_TENANT_SCOPED_TABLES,
] as const;

export const V26_RELATIONAL_VERSION = '2026.26.0';

export const V26_TENANT_SCOPED_TABLES = [
  'ss_grading_scales',
  'ss_ple_readiness_records',
  'ss_transcripts',
  'ss_tvet_assessments',
  'ss_timetable_versions',
  'ss_chart_of_accounts',
  'ss_financial_periods',
  'ss_bank_reconciliations',
] as const;

export const ALL_V26_TENANT_SCOPED_TABLES = [
  ...ALL_V25_TENANT_SCOPED_TABLES,
  ...V26_TENANT_SCOPED_TABLES,
] as const;

export const V27_RELATIONAL_VERSION = '2026.27.0';

export const V27_TENANT_SCOPED_TABLES = [
  'ss_early_warning_rules',
  'ss_intelligence_alerts',
  'ss_learner_interventions',
  'ss_forecast_snapshots',
  'ss_ai_audit_logs',
  'ss_ai_action_proposals',
  'ss_automation_rules',
  'ss_automation_jobs',
] as const;

export const ALL_V27_TENANT_SCOPED_TABLES = [
  ...ALL_V26_TENANT_SCOPED_TABLES,
  ...V27_TENANT_SCOPED_TABLES,
] as const;

export const V22_CORE_DDL_SQL = `
CREATE TABLE IF NOT EXISTS ss_schema_migrations (
  version VARCHAR(64) PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  checksum_sha256 VARCHAR(128)
);

CREATE TABLE IF NOT EXISTS ss_institutions (
  id VARCHAR(160) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  operating_sector VARCHAR(32) NOT NULL CHECK (operating_sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  institution_sub_type VARCHAR(64),
  sector_locked BOOLEAN NOT NULL DEFAULT TRUE,
  country_code VARCHAR(16) NOT NULL DEFAULT 'UG',
  currency_code VARCHAR(16) NOT NULL DEFAULT 'UGX',
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_legacy_test BOOLEAN NOT NULL DEFAULT FALSE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ss_campuses (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  campus_code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  is_main BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, campus_code)
);

CREATE TABLE IF NOT EXISTS ss_roles (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) REFERENCES ss_institutions(id) ON DELETE CASCADE,
  name VARCHAR(128) NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_ss_roles_scope_name
  ON ss_roles (COALESCE(school_id, '__GLOBAL__'), LOWER(name));

CREATE TABLE IF NOT EXISTS ss_users (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  role_id VARCHAR(160) REFERENCES ss_roles(id) ON DELETE SET NULL,
  role_name VARCHAR(128) NOT NULL,
  username VARCHAR(160) NOT NULL,
  email VARCHAR(255),
  full_name VARCHAR(255) NOT NULL,
  password_hash TEXT,
  status VARCHAR(32) NOT NULL DEFAULT 'Active',
  operating_sector VARCHAR(32) NOT NULL CHECK (operating_sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  matched_student_id VARCHAR(160),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, username)
);
CREATE INDEX IF NOT EXISTS idx_ss_users_school_email ON ss_users (school_id, LOWER(email));
CREATE INDEX IF NOT EXISTS idx_ss_users_school_role ON ss_users (school_id, role_name);

CREATE TABLE IF NOT EXISTS ss_staff (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  user_id VARCHAR(160) REFERENCES ss_users(id) ON DELETE SET NULL,
  staff_number VARCHAR(128),
  full_name VARCHAR(255) NOT NULL,
  department VARCHAR(128),
  designation VARCHAR(128),
  staff_category VARCHAR(64) NOT NULL DEFAULT 'Teaching',
  status VARCHAR(32) NOT NULL DEFAULT 'Active',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_staff_school ON ss_staff (school_id, status);

CREATE TABLE IF NOT EXISTS ss_staff_responsibilities (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  staff_id VARCHAR(160) REFERENCES ss_staff(id) ON DELETE SET NULL,
  title VARCHAR(255) NOT NULL,
  assigned_class VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ss_academic_years (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  year_name VARCHAR(64) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  start_date DATE,
  end_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, year_name)
);

CREATE TABLE IF NOT EXISTS ss_academic_terms (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  academic_year_id VARCHAR(160) REFERENCES ss_academic_years(id) ON DELETE CASCADE,
  term_name VARCHAR(128) NOT NULL,
  academic_year VARCHAR(64),
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_terms_school ON ss_academic_terms (school_id, is_active);

CREATE TABLE IF NOT EXISTS ss_classes (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  class_code VARCHAR(64) NOT NULL,
  class_name VARCHAR(160) NOT NULL,
  level VARCHAR(128),
  capacity INTEGER,
  class_teacher_id VARCHAR(160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, class_code)
);

CREATE TABLE IF NOT EXISTS ss_streams (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  class_id VARCHAR(160) REFERENCES ss_classes(id) ON DELETE CASCADE,
  stream_name VARCHAR(128) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_streams_school_class ON ss_streams (school_id, class_id);

CREATE TABLE IF NOT EXISTS ss_subjects (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  subject_code VARCHAR(64) NOT NULL,
  subject_name VARCHAR(255) NOT NULL,
  department VARCHAR(128),
  curriculum_type VARCHAR(128),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, subject_code)
);

CREATE TABLE IF NOT EXISTS ss_a_level_combinations (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  principal_subjects JSONB NOT NULL DEFAULT '[]'::jsonb,
  subsidiary_subjects JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, code)
);

CREATE TABLE IF NOT EXISTS ss_students (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  admission_number VARCHAR(128) NOT NULL,
  full_name VARCHAR(255) NOT NULL,
  gender VARCHAR(32),
  class_grade VARCHAR(128),
  stream VARCHAR(64),
  residence_type VARCHAR(64),
  programme_id VARCHAR(160),
  status VARCHAR(32) NOT NULL DEFAULT 'Active',
  user_id VARCHAR(160) REFERENCES ss_users(id) ON DELETE SET NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, admission_number)
);
CREATE INDEX IF NOT EXISTS idx_ss_students_school_class ON ss_students (school_id, class_grade, status);

CREATE TABLE IF NOT EXISTS ss_admissions (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  applicant_name VARCHAR(255) NOT NULL,
  target_class VARCHAR(128),
  status VARCHAR(32) NOT NULL DEFAULT 'Pending',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ss_guardians (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  user_id VARCHAR(160) REFERENCES ss_users(id) ON DELETE SET NULL,
  full_name VARCHAR(255) NOT NULL,
  phone_number VARCHAR(64),
  email VARCHAR(255),
  relationship VARCHAR(64),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_guardians_school ON ss_guardians (school_id);

CREATE TABLE IF NOT EXISTS ss_student_guardians (
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  guardian_id VARCHAR(160) NOT NULL REFERENCES ss_guardians(id) ON DELETE CASCADE,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (student_id, guardian_id)
);
CREATE INDEX IF NOT EXISTS idx_ss_sg_school_guardian ON ss_student_guardians (school_id, guardian_id);

CREATE TABLE IF NOT EXISTS ss_subject_enrolments (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  subject_id VARCHAR(160) NOT NULL REFERENCES ss_subjects(id) ON DELETE CASCADE,
  academic_year VARCHAR(64) NOT NULL DEFAULT '2026',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_se_school_student ON ss_subject_enrolments (school_id, student_id);

CREATE TABLE IF NOT EXISTS ss_faculties (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, code)
);

CREATE TABLE IF NOT EXISTS ss_departments (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  faculty_id VARCHAR(160) REFERENCES ss_faculties(id) ON DELETE CASCADE,
  code VARCHAR(64),
  name VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ss_programmes (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  faculty_id VARCHAR(160) REFERENCES ss_faculties(id) ON DELETE SET NULL,
  programme_code VARCHAR(64) NOT NULL,
  programme_name VARCHAR(255) NOT NULL,
  award_level VARCHAR(128),
  duration_years INTEGER DEFAULT 3,
  grading_model VARCHAR(64) DEFAULT 'HIGHER_ED_GPA_5_0',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, programme_code)
);

CREATE TABLE IF NOT EXISTS ss_courses (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  programme_id VARCHAR(160) REFERENCES ss_programmes(id) ON DELETE SET NULL,
  course_code VARCHAR(64) NOT NULL,
  course_title VARCHAR(255) NOT NULL,
  credit_units NUMERIC(5,2) NOT NULL DEFAULT 3,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, course_code)
);

CREATE TABLE IF NOT EXISTS ss_course_registrations (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  course_id VARCHAR(160) NOT NULL REFERENCES ss_courses(id) ON DELETE RESTRICT,
  academic_year VARCHAR(64) NOT NULL,
  semester VARCHAR(64) NOT NULL,
  score NUMERIC(6,2),
  letter_grade VARCHAR(16),
  grade_point NUMERIC(4,2),
  status VARCHAR(32) NOT NULL DEFAULT 'Registered',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, student_id, course_id, academic_year, semester)
);

CREATE TABLE IF NOT EXISTS ss_timetable_slots (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  class_grade VARCHAR(128) NOT NULL,
  stream VARCHAR(64) NOT NULL,
  day_of_week VARCHAR(32) NOT NULL,
  period_number INTEGER NOT NULL,
  subject_id VARCHAR(160),
  teacher_id VARCHAR(160),
  room_name VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_ss_tt_class_slot
  ON ss_timetable_slots (school_id, class_grade, stream, day_of_week, period_number);

CREATE TABLE IF NOT EXISTS ss_student_attendance (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  session VARCHAR(32) NOT NULL DEFAULT 'Morning',
  status VARCHAR(32) NOT NULL,
  class_grade VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, student_id, attendance_date, session)
);
CREATE INDEX IF NOT EXISTS idx_ss_att_school_date ON ss_student_attendance (school_id, attendance_date);

CREATE TABLE IF NOT EXISTS ss_assessments (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  subject_id VARCHAR(160) REFERENCES ss_subjects(id) ON DELETE SET NULL,
  title VARCHAR(255) NOT NULL,
  class_grade VARCHAR(128),
  term VARCHAR(64),
  academic_year VARCHAR(64),
  max_score NUMERIC(6,2) NOT NULL DEFAULT 100,
  weight_percent NUMERIC(5,2) NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ss_mark_sheets (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  subject_id VARCHAR(160),
  class_grade VARCHAR(128),
  stream VARCHAR(64),
  term VARCHAR(64),
  academic_year VARCHAR(64),
  exam_title VARCHAR(255) NOT NULL,
  max_score NUMERIC(6,2) NOT NULL DEFAULT 100,
  status VARCHAR(32) NOT NULL DEFAULT 'Draft',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ss_student_marks (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  mark_sheet_id VARCHAR(160) REFERENCES ss_mark_sheets(id) ON DELETE CASCADE,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  subject_id VARCHAR(160),
  raw_score NUMERIC(6,2),
  percentage NUMERIC(6,2),
  letter_grade VARCHAR(16),
  academic_year VARCHAR(64),
  term VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_marks_school_student ON ss_student_marks (school_id, student_id);

CREATE TABLE IF NOT EXISTS ss_report_cards (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  academic_year VARCHAR(64),
  term VARCHAR(64),
  class_grade VARCHAR(128),
  status VARCHAR(32) NOT NULL DEFAULT 'Draft',
  average_score NUMERIC(6,2),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_rc_school_student ON ss_report_cards (school_id, student_id);

CREATE TABLE IF NOT EXISTS ss_fee_structures (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  title VARCHAR(255) NOT NULL,
  class_grade VARCHAR(128),
  term VARCHAR(64),
  academic_year VARCHAR(64),
  total_mandatory_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  currency_code VARCHAR(16) NOT NULL DEFAULT 'UGX',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ss_student_fee_accounts (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  academic_year VARCHAR(64),
  term VARCHAR(64),
  total_billed NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (total_billed >= 0),
  total_paid NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (total_paid >= 0),
  outstanding_balance NUMERIC(14,2) NOT NULL DEFAULT 0,
  currency_code VARCHAR(16) NOT NULL DEFAULT 'UGX',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, student_id, academic_year, term)
);

CREATE TABLE IF NOT EXISTS ss_invoices (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) REFERENCES ss_students(id) ON DELETE SET NULL,
  invoice_number VARCHAR(128) NOT NULL,
  amount_due NUMERIC(14,2) NOT NULL CHECK (amount_due >= 0),
  currency_code VARCHAR(16) NOT NULL DEFAULT 'UGX',
  status VARCHAR(32) NOT NULL DEFAULT 'Issued',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, invoice_number)
);

CREATE TABLE IF NOT EXISTS ss_payment_records (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) REFERENCES ss_students(id) ON DELETE RESTRICT,
  amount_paid NUMERIC(14,2) NOT NULL CHECK (amount_paid > 0),
  currency_code VARCHAR(16) NOT NULL DEFAULT 'UGX',
  payment_method VARCHAR(64) NOT NULL,
  transaction_reference VARCHAR(160),
  idempotency_key VARCHAR(160),
  status VARCHAR(32) NOT NULL DEFAULT 'Completed',
  reversed_by_payment_id VARCHAR(160),
  ledger_category VARCHAR(32) NOT NULL DEFAULT 'SCHOOL_FEES' CHECK (ledger_category IN ('SCHOOL_FEES', 'REVERSAL')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_ss_pay_idempotency
  ON ss_payment_records (school_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_ss_pay_tx_ref
  ON ss_payment_records (school_id, transaction_reference) WHERE transaction_reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ss_pay_school_student ON ss_payment_records (school_id, student_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ss_fee_receipts (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  payment_id VARCHAR(160) NOT NULL REFERENCES ss_payment_records(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) REFERENCES ss_students(id) ON DELETE RESTRICT,
  receipt_number VARCHAR(128) NOT NULL,
  amount_paid NUMERIC(14,2) NOT NULL CHECK (amount_paid > 0),
  currency_code VARCHAR(16) NOT NULL DEFAULT 'UGX',
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, receipt_number)
);

CREATE TABLE IF NOT EXISTS ss_school_regulations (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  title VARCHAR(255) NOT NULL,
  body TEXT,
  status VARCHAR(32) NOT NULL DEFAULT 'Draft',
  created_by_user_id VARCHAR(160) NOT NULL,
  approved_by_user_id VARCHAR(160),
  CONSTRAINT chk_ss_reg_sod CHECK (approved_by_user_id IS NULL OR approved_by_user_id <> created_by_user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ss_safeguarding_cases (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  case_ref VARCHAR(128) NOT NULL,
  severity VARCHAR(32) NOT NULL DEFAULT 'Medium',
  status VARCHAR(32) NOT NULL DEFAULT 'Open',
  confidential_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, case_ref)
);

CREATE TABLE IF NOT EXISTS ss_audit_events (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  user_id VARCHAR(160),
  action VARCHAR(128) NOT NULL,
  details TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_audit_school_created ON ss_audit_events (school_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ss_sync_operations (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  idempotency_key VARCHAR(160) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  action VARCHAR(32) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'APPLIED',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS ss_provider_transactions (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  category VARCHAR(32) NOT NULL CHECK (category IN ('SAAS_SUBSCRIPTION', 'PROVIDER_SETTLEMENT', 'RECONCILIATION')),
  provider VARCHAR(64) NOT NULL,
  external_ref VARCHAR(160),
  amount NUMERIC(14,2) NOT NULL,
  currency_code VARCHAR(16) NOT NULL DEFAULT 'UGX',
  status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ss_storage_backups (
  id VARCHAR(160) PRIMARY KEY,
  backup_location TEXT NOT NULL,
  sha256_checksum VARCHAR(128) NOT NULL,
  encrypted BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(32) NOT NULL DEFAULT 'VERIFIED',
  table_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

export const V22_IMMUTABILITY_TRIGGER_SQL = `
CREATE OR REPLACE FUNCTION ss_prevent_completed_payment_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.status IN ('Completed', 'Reversed') THEN
    RAISE EXCEPTION 'IMMUTABLE_PAYMENT: Completed or reversed payment % cannot be deleted', OLD.id;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'Completed' THEN
    IF NEW.amount_paid <> OLD.amount_paid OR NEW.student_id IS DISTINCT FROM OLD.student_id OR NEW.currency_code <> OLD.currency_code THEN
      RAISE EXCEPTION 'IMMUTABLE_PAYMENT: Financial fields on completed payment % cannot be altered', OLD.id;
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ss_immutable_payments ON ss_payment_records;
CREATE TRIGGER trg_ss_immutable_payments
  BEFORE UPDATE OR DELETE ON ss_payment_records
  FOR EACH ROW
  EXECUTE FUNCTION ss_prevent_completed_payment_mutation();
`;

export const V23_ADDITIVE_DDL_SQL = `
CREATE TABLE IF NOT EXISTS ss_notices (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  title VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  audience VARCHAR(64) NOT NULL DEFAULT 'All',
  priority VARCHAR(32) NOT NULL DEFAULT 'Normal',
  published_by VARCHAR(160),
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_notices_school_pub ON ss_notices (school_id, published_at DESC);

CREATE TABLE IF NOT EXISTS ss_notifications (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  recipient_user_id VARCHAR(160),
  channel VARCHAR(32) NOT NULL DEFAULT 'IN_APP' CHECK (channel IN ('IN_APP', 'SMS', 'EMAIL', 'WHATSAPP')),
  subject VARCHAR(255),
  body TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'QUEUED',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_notif_school_recipient ON ss_notifications (school_id, recipient_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ss_payment_allocations (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  payment_id VARCHAR(160) NOT NULL REFERENCES ss_payment_records(id) ON DELETE RESTRICT,
  fee_account_id VARCHAR(160) REFERENCES ss_student_fee_accounts(id) ON DELETE RESTRICT,
  invoice_id VARCHAR(160) REFERENCES ss_invoices(id) ON DELETE RESTRICT,
  allocated_amount NUMERIC(14,2) NOT NULL CHECK (allocated_amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_pay_alloc_school_pay ON ss_payment_allocations (school_id, payment_id);

CREATE TABLE IF NOT EXISTS ss_student_discipline (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  category VARCHAR(128) NOT NULL,
  severity VARCHAR(32) NOT NULL DEFAULT 'Minor',
  description TEXT NOT NULL,
  action_taken TEXT,
  reported_by_user_id VARCHAR(160),
  incident_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status VARCHAR(32) NOT NULL DEFAULT 'Open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_disc_school_student ON ss_student_discipline (school_id, student_id);

CREATE TABLE IF NOT EXISTS ss_system_config (
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  config_key VARCHAR(160) NOT NULL,
  config_value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by VARCHAR(160),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (school_id, config_key)
);

CREATE TABLE IF NOT EXISTS ss_approval_requests (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  entity_type VARCHAR(64) NOT NULL,
  entity_id VARCHAR(160) NOT NULL,
  action VARCHAR(64) NOT NULL,
  requested_by_user_id VARCHAR(160) NOT NULL,
  approved_by_user_id VARCHAR(160),
  status VARCHAR(32) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  decision_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ,
  CONSTRAINT chk_ss_approval_sod CHECK (approved_by_user_id IS NULL OR approved_by_user_id <> requested_by_user_id)
);
CREATE INDEX IF NOT EXISTS idx_ss_approval_school_status ON ss_approval_requests (school_id, status);
`;

export function buildRlsPoliciesSql(tables: readonly string[] = TENANT_SCOPED_TABLES): string {
  const statements: string[] = [];
  for (const tbl of tables) {
    statements.push(`ALTER TABLE ${tbl} ENABLE ROW LEVEL SECURITY;`);
    statements.push(`ALTER TABLE ${tbl} FORCE ROW LEVEL SECURITY;`);
    statements.push(`DROP POLICY IF EXISTS ${tbl}_tenant_isolation ON ${tbl};`);
    statements.push(`
      CREATE POLICY ${tbl}_tenant_isolation ON ${tbl}
      USING (
        current_setting('app.bypass_rls', true) = 'on'
        OR school_id = current_setting('app.current_school_id', true)
      )
      WITH CHECK (
        current_setting('app.bypass_rls', true) = 'on'
        OR school_id = current_setting('app.current_school_id', true)
      );
    `);
  }
  return statements.join('\n');
}

export const V24_ADDITIVE_DDL_SQL = `
-- V24.0 additive columns on existing V22/V23 tables (idempotent, non-destructive)
ALTER TABLE ss_institutions ADD COLUMN IF NOT EXISTS motto TEXT;
ALTER TABLE ss_institutions ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE ss_institutions ADD COLUMN IF NOT EXISTS district VARCHAR(160);
ALTER TABLE ss_institutions ADD COLUMN IF NOT EXISTS region VARCHAR(160);
ALTER TABLE ss_institutions ADD COLUMN IF NOT EXISTS country VARCHAR(128);
ALTER TABLE ss_institutions ADD COLUMN IF NOT EXISTS phone VARCHAR(64);
ALTER TABLE ss_institutions ADD COLUMN IF NOT EXISTS email VARCHAR(255);
ALTER TABLE ss_institutions ADD COLUMN IF NOT EXISTS website TEXT;
ALTER TABLE ss_institutions ADD COLUMN IF NOT EXISTS registration_number VARCHAR(160);
ALTER TABLE ss_institutions ADD COLUMN IF NOT EXISTS logo_url TEXT;
ALTER TABLE ss_institutions ADD COLUMN IF NOT EXISTS preferred_language VARCHAR(16) NOT NULL DEFAULT 'en';
ALTER TABLE ss_institutions ADD COLUMN IF NOT EXISTS academic_period_system VARCHAR(32) NOT NULL DEFAULT 'TERMS';
ALTER TABLE ss_institutions ADD COLUMN IF NOT EXISTS grading_model VARCHAR(64);
ALTER TABLE ss_institutions ADD COLUMN IF NOT EXISTS higher_ed_roles_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE ss_institutions ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE ss_institutions ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE ss_institutions ADD COLUMN IF NOT EXISTS provisioned_at TIMESTAMPTZ;

ALTER TABLE ss_users ADD COLUMN IF NOT EXISTS phone VARCHAR(64);
ALTER TABLE ss_users ADD COLUMN IF NOT EXISTS employee_number VARCHAR(128);
ALTER TABLE ss_users ADD COLUMN IF NOT EXISTS campus_id VARCHAR(160);
ALTER TABLE ss_users ADD COLUMN IF NOT EXISTS department VARCHAR(160);
ALTER TABLE ss_users ADD COLUMN IF NOT EXISTS secondary_roles JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE ss_users ADD COLUMN IF NOT EXISTS approval_status VARCHAR(48);
ALTER TABLE ss_users ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE ss_users ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ss_users ADD COLUMN IF NOT EXISTS lockout_until TIMESTAMPTZ;
ALTER TABLE ss_users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;
ALTER TABLE ss_users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
ALTER TABLE ss_users ADD COLUMN IF NOT EXISTS preferences JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE ss_users ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE ss_academic_years ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE ss_academic_years ADD COLUMN IF NOT EXISTS end_date DATE;
ALTER TABLE ss_academic_years ADD COLUMN IF NOT EXISTS status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE';

ALTER TABLE ss_academic_terms ADD COLUMN IF NOT EXISTS academic_year VARCHAR(64);
ALTER TABLE ss_academic_terms ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE ss_academic_terms ADD COLUMN IF NOT EXISTS end_date DATE;

-- V24 Global Onboarding Registrations Table (pre-provisioning, not tenant-locked yet)
CREATE TABLE IF NOT EXISTS ss_institution_registrations (
  id VARCHAR(160) PRIMARY KEY,
  reference_code VARCHAR(64) NOT NULL UNIQUE,
  idempotency_key VARCHAR(160) UNIQUE,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  institution_sub_type VARCHAR(64),
  school_name VARCHAR(255) NOT NULL,
  country_code VARCHAR(16) NOT NULL DEFAULT 'UG',
  country VARCHAR(128),
  region VARCHAR(160),
  district VARCHAR(160),
  preferred_language VARCHAR(16) NOT NULL DEFAULT 'en',
  official_email VARCHAR(255) NOT NULL,
  official_phone VARCHAR(64),
  owner_full_name VARCHAR(255) NOT NULL,
  owner_username VARCHAR(160) NOT NULL,
  owner_email VARCHAR(255) NOT NULL,
  owner_phone VARCHAR(64),
  owner_role VARCHAR(128) NOT NULL DEFAULT 'School Owner',
  owner_password_hash TEXT NOT NULL,
  status VARCHAR(48) NOT NULL DEFAULT 'PENDING_VERIFICATION'
    CHECK (status IN ('PENDING_VERIFICATION', 'VERIFIED', 'PROVISIONED', 'REJECTED', 'EXPIRED')),
  verification_challenge_hash VARCHAR(128),
  verification_expires_at TIMESTAMPTZ,
  verified_at TIMESTAMPTZ,
  provisioned_school_id VARCHAR(160) REFERENCES ss_institutions(id) ON DELETE SET NULL,
  provisioned_owner_user_id VARCHAR(160),
  provisioned_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_inst_reg_status ON ss_institution_registrations (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ss_inst_reg_email ON ss_institution_registrations (LOWER(official_email));

-- V24 Tenant-Scoped Tables (8 new tables, all FORCE ROW LEVEL SECURITY)
CREATE TABLE IF NOT EXISTS ss_tenant_memberships (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  user_id VARCHAR(160) NOT NULL REFERENCES ss_users(id) ON DELETE CASCADE,
  role_id VARCHAR(160) REFERENCES ss_roles(id) ON DELETE SET NULL,
  role_name VARCHAR(128) NOT NULL,
  secondary_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
  campus_id VARCHAR(160),
  department VARCHAR(160),
  status VARCHAR(48) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'PENDING_APPROVAL', 'PENDING_VERIFICATION', 'SUSPENDED', 'REJECTED', 'REVOKED', 'INACTIVE')),
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  approved_by_user_id VARCHAR(160),
  approved_at TIMESTAMPTZ,
  revoked_by_user_id VARCHAR(160),
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_ss_memberships_school_status ON ss_tenant_memberships (school_id, status);
CREATE INDEX IF NOT EXISTS idx_ss_memberships_user ON ss_tenant_memberships (user_id);

CREATE TABLE IF NOT EXISTS ss_user_sessions (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  user_id VARCHAR(160) NOT NULL REFERENCES ss_users(id) ON DELETE CASCADE,
  token_jti VARCHAR(160) NOT NULL UNIQUE,
  refresh_token_hash VARCHAR(128) NOT NULL UNIQUE,
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REVOKED', 'EXPIRED')),
  ip_address VARCHAR(128),
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revoked_by_user_id VARCHAR(160),
  revoked_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_ss_sessions_school_user ON ss_user_sessions (school_id, user_id, status);
CREATE INDEX IF NOT EXISTS idx_ss_sessions_expires ON ss_user_sessions (expires_at);

CREATE TABLE IF NOT EXISTS ss_auth_security_events (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  user_id VARCHAR(160),
  event_type VARCHAR(64) NOT NULL,
  outcome VARCHAR(32) NOT NULL CHECK (outcome IN ('SUCCESS', 'FAILURE', 'BLOCKED', 'INFO')),
  identifier_masked VARCHAR(255),
  ip_address VARCHAR(128),
  details TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_auth_events_school_time ON ss_auth_security_events (school_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ss_account_requests (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  user_id VARCHAR(160) NOT NULL REFERENCES ss_users(id) ON DELETE CASCADE,
  full_name VARCHAR(255) NOT NULL,
  username VARCHAR(160) NOT NULL,
  email VARCHAR(255),
  phone VARCHAR(64),
  requested_role VARCHAR(128) NOT NULL,
  approved_role VARCHAR(128),
  status VARCHAR(48) NOT NULL DEFAULT 'PENDING_APPROVAL'
    CHECK (status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED', 'REVOKED')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_by_user_id VARCHAR(160),
  decided_by_username VARCHAR(160),
  decided_at TIMESTAMPTZ,
  decision_reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT chk_ss_acct_req_sod CHECK (decided_by_user_id IS NULL OR decided_by_user_id <> user_id)
);
CREATE INDEX IF NOT EXISTS idx_ss_acct_req_school_status ON ss_account_requests (school_id, status);

CREATE TABLE IF NOT EXISTS ss_account_recovery_requests (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  user_id VARCHAR(160) REFERENCES ss_users(id) ON DELETE SET NULL,
  identifier VARCHAR(255) NOT NULL,
  channel VARCHAR(32) NOT NULL DEFAULT 'EMAIL',
  status VARCHAR(48) NOT NULL DEFAULT 'PENDING_VERIFICATION'
    CHECK (status IN ('PENDING_VERIFICATION', 'OTP_VERIFIED', 'COMPLETED', 'EXPIRED', 'REJECTED')),
  otp_code_hash VARCHAR(128),
  otp_expires_at TIMESTAMPTZ,
  otp_attempts INTEGER NOT NULL DEFAULT 0,
  reset_token_hash VARCHAR(128),
  reset_token_expires_at TIMESTAMPTZ,
  verified_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  ip_address VARCHAR(128),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_recovery_school_status ON ss_account_recovery_requests (school_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS ss_institution_verifications (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  verification_type VARCHAR(64) NOT NULL DEFAULT 'INSTITUTION_IDENTITY',
  status VARCHAR(48) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED')),
  submitted_by_user_id VARCHAR(160),
  reviewed_by_user_id VARCHAR(160),
  reference_number VARCHAR(160),
  notes TEXT,
  evidence_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_ss_inst_verify_school ON ss_institution_verifications (school_id, status);

CREATE TABLE IF NOT EXISTS ss_headteacher_history (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  headteacher_user_id VARCHAR(160),
  headteacher_name VARCHAR(255) NOT NULL,
  start_date VARCHAR(64),
  end_date VARCHAR(64),
  appointment_reason TEXT,
  transition_type VARCHAR(64) DEFAULT 'SUCCESSION',
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  recorded_by_user_id VARCHAR(160),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_ht_hist_school ON ss_headteacher_history (school_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ss_academic_calendar_events (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  academic_year_id VARCHAR(160) REFERENCES ss_academic_years(id) ON DELETE SET NULL,
  term_id VARCHAR(160) REFERENCES ss_academic_terms(id) ON DELETE SET NULL,
  title VARCHAR(255) NOT NULL,
  event_type VARCHAR(64) NOT NULL DEFAULT 'GENERAL',
  start_date DATE NOT NULL,
  end_date DATE,
  description TEXT,
  created_by_user_id VARCHAR(160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_cal_events_school_date ON ss_academic_calendar_events (school_id, start_date ASC);
`;

export const V25_ADDITIVE_DDL_SQL = `
CREATE TABLE IF NOT EXISTS ss_student_documents (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  category VARCHAR(80) NOT NULL DEFAULT 'GENERAL',
  file_name VARCHAR(255),
  file_type VARCHAR(120),
  file_size BIGINT,
  storage_ref TEXT,
  is_confidential BOOLEAN NOT NULL DEFAULT FALSE,
  uploaded_by_user_id VARCHAR(160),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_stu_docs_school_stu ON ss_student_documents (school_id, student_id);

CREATE TABLE IF NOT EXISTS ss_student_timeline (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  event_type VARCHAR(80) NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  performed_by VARCHAR(160),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_stu_tl_school_stu ON ss_student_timeline (school_id, student_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ss_digital_id_cards (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  card_serial_number VARCHAR(120) NOT NULL UNIQUE,
  qr_payload_hash VARCHAR(128) NOT NULL,
  qr_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(32) NOT NULL DEFAULT 'Active'
    CHECK (status IN ('Active', 'Revoked', 'Expired', 'Replaced')),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revoked_reason TEXT,
  issued_by VARCHAR(160)
);
CREATE INDEX IF NOT EXISTS idx_ss_dig_id_school_stu ON ss_digital_id_cards (school_id, student_id, status);

CREATE TABLE IF NOT EXISTS ss_class_assignment_logs (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  action_type VARCHAR(48) NOT NULL DEFAULT 'CLASS_TRANSFER',
  previous_class VARCHAR(120),
  new_class VARCHAR(120),
  previous_stream VARCHAR(120),
  new_stream VARCHAR(120),
  academic_year VARCHAR(32),
  reason TEXT,
  assigned_by VARCHAR(160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_cls_log_school_stu ON ss_class_assignment_logs (school_id, student_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ss_nursery_competencies (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  class_grade VARCHAR(80),
  term VARCHAR(64) NOT NULL,
  academic_year VARCHAR(32) NOT NULL,
  language_literacy VARCHAR(64) NOT NULL DEFAULT 'Developing',
  numeracy_discovery VARCHAR(64) NOT NULL DEFAULT 'Developing',
  social_emotional VARCHAR(64) NOT NULL DEFAULT 'Proficient',
  motor_skills_health VARCHAR(64) NOT NULL DEFAULT 'Proficient',
  ple_readiness_status VARCHAR(64) DEFAULT 'Not Applicable',
  teacher_observation TEXT,
  assessed_by VARCHAR(160),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, student_id, term, academic_year)
);
CREATE INDEX IF NOT EXISTS idx_ss_nurs_comp_school ON ss_nursery_competencies (school_id, academic_year, term);

CREATE TABLE IF NOT EXISTS ss_dormitories (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  name VARCHAR(160) NOT NULL,
  gender VARCHAR(32) NOT NULL DEFAULT 'Mixed',
  level_scope VARCHAR(64) NOT NULL DEFAULT 'ALL',
  capacity INT NOT NULL CHECK (capacity >= 1),
  matron_or_warden VARCHAR(160),
  status VARCHAR(32) NOT NULL DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_dorms_school ON ss_dormitories (school_id, status);

CREATE TABLE IF NOT EXISTS ss_bed_allocations (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  dormitory_id VARCHAR(160) NOT NULL REFERENCES ss_dormitories(id) ON DELETE CASCADE,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  bed_number VARCHAR(64) NOT NULL,
  academic_year VARCHAR(32),
  status VARCHAR(32) NOT NULL DEFAULT 'Active'
    CHECK (status IN ('Active', 'Vacated')),
  allocated_by VARCHAR(160),
  allocated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_beds_school_dorm ON ss_bed_allocations (school_id, dormitory_id, status);

CREATE TABLE IF NOT EXISTS ss_exeat_passes (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  destination VARCHAR(255) NOT NULL,
  escort_guardian VARCHAR(255),
  departure_date DATE NOT NULL,
  expected_return_date DATE NOT NULL,
  actual_return_date DATE,
  status VARCHAR(48) NOT NULL DEFAULT 'Pending Approval'
    CHECK (status IN ('Pending Approval', 'Approved', 'Rejected', 'Departed', 'Returned', 'Cancelled')),
  requested_by_user_id VARCHAR(160) NOT NULL,
  reviewed_by_user_id VARCHAR(160),
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (reviewed_by_user_id IS NULL OR reviewed_by_user_id <> requested_by_user_id OR status <> 'Approved')
);
CREATE INDEX IF NOT EXISTS idx_ss_exeat_school ON ss_exeat_passes (school_id, status);

CREATE TABLE IF NOT EXISTS ss_communication_messages (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  channel VARCHAR(32) NOT NULL
    CHECK (channel IN ('SMS', 'WHATSAPP', 'USSD', 'NOTICE', 'EMAIL')),
  provider_name VARCHAR(80) NOT NULL DEFAULT 'NONE',
  provider_status VARCHAR(48) NOT NULL
    CHECK (provider_status IN ('NOT_CONFIGURED', 'CONFIGURED_NOT_VERIFIED', 'SANDBOX_VERIFIED', 'LIVE_VERIFIED', 'FAILED_OR_SUSPENDED')),
  delivery_status VARCHAR(48) NOT NULL
    CHECK (delivery_status IN ('PROVIDER_NOT_CONFIGURED', 'QUEUED_PENDING_GATEWAY', 'FAILED', 'RECORDED_NOTICE', 'SANDBOX_LOGGED', 'SENT')),
  audience_scope VARCHAR(64) NOT NULL DEFAULT 'INDIVIDUAL',
  target_ref VARCHAR(160),
  recipient_contact_masked VARCHAR(160),
  subject VARCHAR(255),
  message_body TEXT NOT NULL,
  consent_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_by_user_id VARCHAR(160),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_comm_school_chan ON ss_communication_messages (school_id, channel, created_at DESC);

CREATE TABLE IF NOT EXISTS ss_accounting_entries (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  ledger_scope VARCHAR(32) NOT NULL
    CHECK (ledger_scope IN ('SCHOOL_FEES', 'PLATFORM_SUBSCRIPTION')),
  journal_ref VARCHAR(120) NOT NULL,
  entry_date DATE NOT NULL,
  account_code VARCHAR(32) NOT NULL,
  account_name VARCHAR(160) NOT NULL,
  account_type VARCHAR(32) NOT NULL
    CHECK (account_type IN ('ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE')),
  debit_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (debit_amount >= 0),
  credit_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (credit_amount >= 0),
  description TEXT,
  source_ref VARCHAR(160),
  created_by_user_id VARCHAR(160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((debit_amount > 0 AND credit_amount = 0) OR (credit_amount > 0 AND debit_amount = 0))
);
CREATE INDEX IF NOT EXISTS idx_ss_acct_school_scope ON ss_accounting_entries (school_id, ledger_scope, entry_date DESC);

ALTER TABLE ss_timetable_slots
  ADD COLUMN IF NOT EXISTS approval_status VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN IF NOT EXISTS approved_by_user_id VARCHAR(160),
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_double_period BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS duration_periods INT NOT NULL DEFAULT 1;
`;

export const V26_ADDITIVE_DDL_SQL = `
ALTER TABLE ss_academic_terms
  ADD COLUMN IF NOT EXISTS period_type VARCHAR(24) NOT NULL DEFAULT 'TERM';

ALTER TABLE ss_mark_sheets
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS published_by_user_id VARCHAR(160),
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS ss_grading_scales (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  name VARCHAR(160) NOT NULL,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  scale_type VARCHAR(32) NOT NULL CHECK (scale_type IN ('NUMERIC_PERCENT', 'AGGREGATE_POINTS', 'GPA_4', 'GPA_5', 'CUSTOM_GPA')),
  max_gpa NUMERIC(4,2),
  boundaries JSONB NOT NULL DEFAULT '[]'::jsonb,
  ranking_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  tie_policy VARCHAR(32) NOT NULL DEFAULT 'COMPETITION_1224',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  approved_by_user_id VARCHAR(160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_grad_scale_school_sec ON ss_grading_scales (school_id, sector);

CREATE TABLE IF NOT EXISTS ss_ple_readiness_records (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  academic_year VARCHAR(32) NOT NULL,
  term VARCHAR(64) NOT NULL,
  subject_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
  practice_aggregate NUMERIC(5,2),
  readiness_band VARCHAR(48) NOT NULL DEFAULT 'DEVELOPING',
  data_source VARCHAR(48) NOT NULL DEFAULT 'INTERNAL_PRACTICE_ONLY',
  teacher_notes TEXT,
  recorded_by_user_id VARCHAR(160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, student_id, academic_year, term)
);
CREATE INDEX IF NOT EXISTS idx_ss_ple_school_year ON ss_ple_readiness_records (school_id, academic_year);

CREATE TABLE IF NOT EXISTS ss_transcripts (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  programme_id VARCHAR(160),
  reference_number VARCHAR(128) NOT NULL UNIQUE,
  verification_hash VARCHAR(128) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REVOKED')),
  gpa NUMERIC(4,2),
  cgpa NUMERIC(4,2),
  max_scale_gpa NUMERIC(4,2),
  credits_earned NUMERIC(6,2) NOT NULL DEFAULT 0,
  academic_standing VARCHAR(48),
  snapshot_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  generated_by_user_id VARCHAR(160) NOT NULL,
  approved_by_user_id VARCHAR(160),
  approved_at TIMESTAMPTZ,
  revoked_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (approved_by_user_id IS NULL OR approved_by_user_id <> generated_by_user_id)
);
CREATE INDEX IF NOT EXISTS idx_ss_trans_school_stu ON ss_transcripts (school_id, student_id, status);

CREATE TABLE IF NOT EXISTS ss_tvet_assessments (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  assessment_type VARCHAR(48) NOT NULL
    CHECK (assessment_type IN ('PRACTICAL', 'WORKSHOP', 'SKILLS_DEMO', 'INDUSTRIAL_ATTACHMENT', 'WORKPLACE_EVAL')),
  module_or_unit VARCHAR(200) NOT NULL,
  competency_status VARCHAR(48) NOT NULL
    CHECK (competency_status IN ('COMPETENT', 'NOT_YET_COMPETENT', 'IN_PROGRESS', 'WITH_DISTINCTION')),
  equipment_used TEXT,
  supervisor_name VARCHAR(160),
  supervisor_evaluation TEXT,
  assessed_date DATE NOT NULL,
  recorded_by_user_id VARCHAR(160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_tvet_school_stu ON ss_tvet_assessments (school_id, student_id);

CREATE TABLE IF NOT EXISTS ss_timetable_versions (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  version_label VARCHAR(120) NOT NULL,
  academic_year VARCHAR(32),
  period_label VARCHAR(64),
  solver_engine VARCHAR(64) NOT NULL DEFAULT 'CONSTRAINT_SOLVER_DETERMINISTIC',
  conflict_count INT NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL DEFAULT 'PUBLISHED'
    CHECK (status IN ('DRAFT', 'PUBLISHED', 'SUPERSEDED', 'ARCHIVED')),
  slots_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by_user_id VARCHAR(160),
  approved_by_user_id VARCHAR(160),
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_tt_ver_school ON ss_timetable_versions (school_id, published_at DESC);

CREATE TABLE IF NOT EXISTS ss_chart_of_accounts (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  ledger_scope VARCHAR(32) NOT NULL
    CHECK (ledger_scope IN ('SCHOOL_FEES', 'PLATFORM_SUBSCRIPTION')),
  account_code VARCHAR(32) NOT NULL,
  account_name VARCHAR(160) NOT NULL,
  account_type VARCHAR(32) NOT NULL
    CHECK (account_type IN ('ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, ledger_scope, account_code)
);
CREATE INDEX IF NOT EXISTS idx_ss_coa_school_scope ON ss_chart_of_accounts (school_id, ledger_scope);

CREATE TABLE IF NOT EXISTS ss_financial_periods (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  period_label VARCHAR(80) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  accounting_basis VARCHAR(24) NOT NULL DEFAULT 'ACCRUAL'
    CHECK (accounting_basis IN ('ACCRUAL', 'CASH')),
  status VARCHAR(24) NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'CLOSED', 'REOPENED')),
  closed_by_user_id VARCHAR(160),
  closed_at TIMESTAMPTZ,
  reopen_reason TEXT,
  reopened_by_user_id VARCHAR(160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, period_label),
  CHECK (end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS idx_ss_fin_per_school ON ss_financial_periods (school_id, start_date DESC);

CREATE TABLE IF NOT EXISTS ss_bank_reconciliations (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  ledger_scope VARCHAR(32) NOT NULL DEFAULT 'SCHOOL_FEES'
    CHECK (ledger_scope IN ('SCHOOL_FEES', 'PLATFORM_SUBSCRIPTION')),
  account_label VARCHAR(160) NOT NULL,
  statement_date DATE NOT NULL,
  statement_balance NUMERIC(14,2) NOT NULL,
  cashbook_balance NUMERIC(14,2) NOT NULL,
  variance NUMERIC(14,2) NOT NULL,
  unmatched_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  status VARCHAR(32) NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'RECONCILED', 'DISCREPANCY_OPEN')),
  prepared_by_user_id VARCHAR(160),
  approved_by_user_id VARCHAR(160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_bank_rec_school ON ss_bank_reconciliations (school_id, statement_date DESC);
`;

export const V27_ADDITIVE_DDL_SQL = `
CREATE TABLE IF NOT EXISTS ss_early_warning_rules (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  attendance_min_pct NUMERIC(5,2) NOT NULL DEFAULT 80.00 CHECK (attendance_min_pct >= 40 AND attendance_min_pct <= 99),
  consecutive_absences_threshold INT NOT NULL DEFAULT 3 CHECK (consecutive_absences_threshold >= 2 AND consecutive_absences_threshold <= 30),
  repeated_lateness_threshold INT NOT NULL DEFAULT 4 CHECK (repeated_lateness_threshold >= 2 AND repeated_lateness_threshold <= 30),
  failing_mark_threshold_pct NUMERIC(5,2) NOT NULL DEFAULT 50.00 CHECK (failing_mark_threshold_pct >= 20 AND failing_mark_threshold_pct <= 80),
  grade_decline_delta_pct NUMERIC(5,2) NOT NULL DEFAULT 12.00 CHECK (grade_decline_delta_pct >= 5 AND grade_decline_delta_pct <= 40),
  updated_by_user_id VARCHAR(160),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id)
);

CREATE TABLE IF NOT EXISTS ss_intelligence_alerts (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(160) REFERENCES ss_students(id) ON DELETE CASCADE,
  sector VARCHAR(32) NOT NULL CHECK (sector IN ('PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION')),
  alert_category VARCHAR(48) NOT NULL
    CHECK (alert_category IN ('ATTENDANCE', 'ACADEMIC', 'COMBINED', 'FINANCE_ANOMALY', 'TIMETABLE_WORKLOAD', 'PROGRESSION')),
  severity VARCHAR(24) NOT NULL CHECK (severity IN ('LOW', 'MODERATE', 'HIGH', 'CRITICAL')),
  title VARCHAR(240) NOT NULL,
  evidence_summary TEXT NOT NULL,
  indicators JSONB NOT NULL DEFAULT '[]'::jsonb,
  non_punitive_support_only BOOLEAN NOT NULL DEFAULT TRUE,
  safeguarding_excluded BOOLEAN NOT NULL DEFAULT TRUE,
  review_status VARCHAR(32) NOT NULL DEFAULT 'OPEN'
    CHECK (review_status IN ('OPEN', 'UNDER_REVIEW', 'INTERVENTION_ACTIVE', 'RESOLVED', 'DISMISSED')),
  reviewed_by_user_id VARCHAR(160),
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_intel_alerts_school_status ON ss_intelligence_alerts (school_id, review_status, severity);
CREATE INDEX IF NOT EXISTS idx_ss_intel_alerts_student ON ss_intelligence_alerts (school_id, student_id);

CREATE TABLE IF NOT EXISTS ss_learner_interventions (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  alert_id VARCHAR(160) REFERENCES ss_intelligence_alerts(id) ON DELETE SET NULL,
  student_id VARCHAR(160) NOT NULL REFERENCES ss_students(id) ON DELETE CASCADE,
  intervention_type VARCHAR(64) NOT NULL,
  action_plan TEXT NOT NULL,
  assigned_staff_user_id VARCHAR(160),
  follow_up_date DATE,
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'COMPLETED', 'CANCELLED', 'FOLLOW_UP_DUE')),
  outcome_notes TEXT,
  created_by_user_id VARCHAR(160) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_interv_school_stu ON ss_learner_interventions (school_id, student_id, status);

CREATE TABLE IF NOT EXISTS ss_forecast_snapshots (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  forecast_type VARCHAR(64) NOT NULL,
  horizon_label VARCHAR(80) NOT NULL,
  baseline_value NUMERIC(16,2),
  projected_value NUMERIC(16,2),
  unit VARCHAR(32) NOT NULL DEFAULT 'UGX',
  coverage_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  confidence_level VARCHAR(24) NOT NULL CHECK (confidence_level IN ('LOW', 'MEDIUM', 'HIGH')),
  assumptions JSONB NOT NULL DEFAULT '[]'::jsonb,
  limitations JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_forecast BOOLEAN NOT NULL DEFAULT TRUE,
  generated_by_user_id VARCHAR(160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_fc_school_type ON ss_forecast_snapshots (school_id, forecast_type, created_at DESC);

CREATE TABLE IF NOT EXISTS ss_ai_audit_logs (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  user_id VARCHAR(160) NOT NULL,
  user_role VARCHAR(80) NOT NULL,
  sector VARCHAR(32) NOT NULL,
  feature_key VARCHAR(80) NOT NULL,
  provider VARCHAR(48) NOT NULL,
  model_name VARCHAR(80) NOT NULL,
  prompt_sha256 VARCHAR(64) NOT NULL,
  latency_ms INT NOT NULL DEFAULT 0,
  token_estimate INT NOT NULL DEFAULT 0,
  estimated_cost_usd NUMERIC(10,6) NOT NULL DEFAULT 0,
  fallback_used BOOLEAN NOT NULL DEFAULT FALSE,
  ai_generated BOOLEAN NOT NULL DEFAULT FALSE,
  requires_human_review BOOLEAN NOT NULL DEFAULT TRUE,
  pii_minimized BOOLEAN NOT NULL DEFAULT TRUE,
  outcome_status VARCHAR(32) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_ai_audit_school_time ON ss_ai_audit_logs (school_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ss_ai_action_proposals (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  proposed_by_user_id VARCHAR(160) NOT NULL,
  proposed_by_role VARCHAR(80) NOT NULL,
  action_type VARCHAR(80) NOT NULL,
  summary TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(24) NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'CONFIRMED', 'REJECTED', 'BLOCKED')),
  blocked_reason TEXT,
  confirmed_by_user_id VARCHAR(160),
  confirmed_at TIMESTAMPTZ,
  execution_result JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_ai_prop_school_status ON ss_ai_action_proposals (school_id, status);

CREATE TABLE IF NOT EXISTS ss_automation_rules (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  rule_name VARCHAR(160) NOT NULL,
  trigger_event VARCHAR(64) NOT NULL,
  channel VARCHAR(32) NOT NULL CHECK (channel IN ('IN_APP', 'SMS', 'WHATSAPP', 'EMAIL')),
  requires_consent BOOLEAN NOT NULL DEFAULT TRUE,
  frequency_cap_per_week INT NOT NULL DEFAULT 3 CHECK (frequency_cap_per_week >= 1 AND frequency_cap_per_week <= 20),
  cooldown_hours INT NOT NULL DEFAULT 24 CHECK (cooldown_hours >= 1 AND cooldown_hours <= 720),
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_user_id VARCHAR(160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ss_auto_rule_school ON ss_automation_rules (school_id, trigger_event);

CREATE TABLE IF NOT EXISTS ss_automation_jobs (
  id VARCHAR(160) PRIMARY KEY,
  school_id VARCHAR(160) NOT NULL REFERENCES ss_institutions(id) ON DELETE RESTRICT,
  rule_id VARCHAR(160) REFERENCES ss_automation_rules(id) ON DELETE SET NULL,
  dedupe_key VARCHAR(200) NOT NULL,
  trigger_event VARCHAR(64) NOT NULL,
  channel VARCHAR(32) NOT NULL CHECK (channel IN ('IN_APP', 'SMS', 'WHATSAPP', 'EMAIL')),
  recipient_ref VARCHAR(160) NOT NULL,
  consent_verified BOOLEAN NOT NULL DEFAULT FALSE,
  delivery_status VARCHAR(40) NOT NULL DEFAULT 'QUEUED'
    CHECK (delivery_status IN ('QUEUED', 'PROVIDER_NOT_CONFIGURED', 'SKIPPED_NO_CONSENT', 'SKIPPED_DUPLICATE', 'DELIVERED_IN_APP', 'FAILED_RETRYABLE', 'FAILED_PERMANENT')),
  provider_status VARCHAR(40) NOT NULL DEFAULT 'NOT_CONFIGURED',
  retry_count INT NOT NULL DEFAULT 0,
  max_retries INT NOT NULL DEFAULT 3,
  scheduled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_attempt_at TIMESTAMPTZ,
  message_summary TEXT,
  error_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS idx_ss_auto_job_school_status ON ss_automation_jobs (school_id, delivery_status);
`;


