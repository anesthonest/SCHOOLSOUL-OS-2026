import fs from 'fs';
import path from 'path';
import { 
  getPostgresPool, 
  initializePostgresSchema, 
  loadStateFromPostgres, 
  saveStateToPostgres 
} from './postgresStore';
import { CURRENT_SCHEMA_VERSION, runServerMigrations } from './migrations';

const LIVE_DATA_DIR = path.resolve(process.cwd(), 'data');
const LIVE_DB_FILE = path.join(LIVE_DATA_DIR, 'schoolsoul_db.json');

function getActiveDataDir(): string {
  return process.env.SCHOOLSOUL_DATA_DIR
    ? path.resolve(process.env.SCHOOLSOUL_DATA_DIR)
    : LIVE_DATA_DIR;
}

const DATA_DIR = getActiveDataDir();
const DB_FILE = path.join(DATA_DIR, 'schoolsoul_db.json');

export function assertTestWriteIsolation(targetFilePath: string): void {
  if (process.env.SCHOOLSOUL_TEST_MODE !== 'true') return;
  const resolvedTarget = path.resolve(targetFilePath);
  if (resolvedTarget === LIVE_DB_FILE || resolvedTarget.startsWith(LIVE_DATA_DIR + path.sep)) {
    throw new Error(
      `[TEST_ISOLATION_GUARD] Refusing write to live data path "${resolvedTarget}" while SCHOOLSOUL_TEST_MODE=true. Set SCHOOLSOUL_DATA_DIR to an isolated temporary directory.`
    );
  }
}

export interface ServerDBData {
  schoolProfile: any | null;
  users: any[];
  roles: any[];
  settings: any | null;
  auditLogs: any[];
  syncQueue: any[];
  notifications: any[];
  devices: any[];
  students: any[];
  staff: any[];
  guardians: any[];
  admissions: any[];
  studentDocuments: any[];
  studentTimeline: any[];
  studentNotes: any[];
  classAssignmentLogs: any[];
  digitalIdCards: any[];
  studentAttendance: any[];
  staffAttendance: any[];
  visitors: any[];
  staffLeave: any[];
  calendarEvents: any[];
  attendanceAlerts: any[];
  parentNotifications: any[];
  feeStructures: any[];
  studentFeeAccounts: any[];
  paymentRecords: any[];
  scholarships: any[];
  budgets: any[];
  financialTransactions: any[];
  academicYears: any[];
  academicTerms: any[];
  schoolClasses: any[];
  subjects: any[];
  timetableSlots: any[];
  schoolInvitations: any[];
  // Digital Community & Safeguarding collections
  communityGroups: any[];
  groupMemberships: any[];
  groupMembershipRequests: any[];
  groupInvitations: any[];
  groupNotifications: any[];
  communityMessages: any[];
  communityAnnouncements: any[];
  communityProjects: any[];
  communityReports: any[];
  communityModerationActions: any[];
  communityAttachments: any[];
  // Live Learning & Virtual Classroom collections
  liveClasses: any[];
  liveClassAttendance: any[];
  liveClassMessages: any[];
  liveQuestions: any[];
  livePolls: any[];
  liveQuizzes: any[];
  mediaItems: any[];
  mediaProcessingJobs: any[];
  // Universal School Access & QR Discovery
  schoolQRCodes: any[];
  trustedDevices: any[];
  // Universal School Market & Canteen
  marketListings: any[];
  marketOrders: any[];
  marketDisputes: any[];
  marketReviews: any[];
  marketWishlists: any[];
  marketBanners: any[];
  marketDiscounts: any[];
  marketRefunds: any[];
  marketPayouts: any[];
  // Opportunity, Achievement, Skills & Innovation Engine Collections
  skillDefinitions: any[];
  studentSkills: any[];
  skillEvidence: any[];
  studentPortfolios: any[];
  schoolMissions: any[];
  missionTeams: any[];
  missionSubmissions: any[];
  innovationChallenges: any[];
  opportunityItems: any[];
  talentDiscoveryInsights: any[];
  achievementItems: any[];
  digitalCertificates: any[];
  schoolShowcaseItems: any[];
  schoolClubs: any[];
  clubMemberships: any[];
  mentorshipEngagements: any[];
  schoolImpactMetrics: any[];
  // System Health & Performance
  systemHealthLogs: any[];
  // Multi-Gateway Payment Settings
  schoolGatewaySettings: any[];
  // Account Approval Requests
  accountRequests: any[];
  // Account Recovery & Security Escalations
  accountRecoveryRequests: any[];
  // Headteacher Leadership Succession & Handover
  headteacherSuccessionRequests: any[];
  headteacherHistory: any[];
  // Feedback & Error Diagnostic Reports
  systemFeedback: any[];
  systemErrors: any[];
  // V5 Dual-Storage, Sync & Resilience Collections
  conflictRecords: any[];
  quarantinedOperations: any[];
  resilienceEvents: any[];
  backupHistory: any[];
  cloudStorageMetadata: any[];
  // V7.0 Complete School Operations & Academic Administration
  schemaVersion?: string;
  migrationHistory?: any[];
  academicDepartments?: any[];
  academicStreams?: any[];
  subjectEnrolments?: any[];
  aLevelCombinations?: any[];
  combinationEnrolments?: any[];
  combinationChangeLogs?: any[];
  assessments?: any[];
  examSchedules?: any[];
  examSlots?: any[];
  markSheets?: any[];
  studentMarks?: any[];
  markAuditLogs?: any[];
  reportCards?: any[];
  feeReceipts?: any[];
  feeAdjustments?: any[];
  attendanceCorrectionRequests?: any[];
  staffResponsibilities?: any[];
  staffResponsibilityHistory?: any[];
  schoolRegulations?: any[];
  regulationAcknowledgements?: any[];
  regulationHistory?: any[];
  reportTemplates?: any[];
  // V9.0 Three-Sector Universal Education Collections
  campuses?: any[];
  faculties?: any[];
  academicProgrammes?: any[];
  courseCatalogue?: any[];
  courseRegistrations?: any[];
  studentAcademicPlans?: any[];
  academicStandingRules?: any[];
  researchSupervisions?: any[];
  internshipPlacements?: any[];
  tvetWorkshops?: any[];
  institutionalRulesConfig?: any[];
  unifiedDocuments?: any[];
  // V13.0 Sector Expansion & Operations Collections
  guardianPickups?: any[];
  sickBayVisits?: any[];
  nurseryCompetencies?: any[];
  dormitories?: any[];
  bedAllocations?: any[];
  exeatPasses?: any[];
  tvetWorkshopAssets?: any[];
  tvetToolCheckouts?: any[];
  v13SchemaVersion?: string;
  v13MigrationHistory?: any[];
  // V15.0 Institutional Intelligence, Enterprise Automation & Ecosystem Collections
  v15Assets?: any[];
  v15AssetEvents?: any[];
  v15InventoryItems?: any[];
  v15StockMovements?: any[];
  v15Suppliers?: any[];
  v15ProcurementRequests?: any[];
  v15PurchaseOrders?: any[];
  v15GoodsReceipts?: any[];
  v15StaffAttendanceLogs?: any[];
  v15StaffLeaveRequests?: any[];
  v15StaffReviews?: any[];
  v15Facilities?: any[];
  v15MaintenanceRequests?: any[];
  v15MaintenancePlans?: any[];
  v15UtilityReadings?: any[];
  v15ServiceTickets?: any[];
  v15ServiceRoutingRules?: any[];
  v15KnowledgeDocuments?: any[];
  v15DocumentVersions?: any[];
  v15Committees?: any[];
  v15Meetings?: any[];
  v15StrategicPlans?: any[];
  v15GovernanceDecisions?: any[];
  v15SafeguardingCases?: any[];
  v15RiskRegister?: any[];
  v15IncidentReports?: any[];
  v15Partnerships?: any[];
  v15EmployerPlacements?: any[];
  v15SponsorCommitments?: any[];
  v15Integrations?: any[];
  v15ApiCredentials?: any[];
  v15Webhooks?: any[];
  v15ApiUsageLogs?: any[];
  v15ImportJobs?: any[];
  v15DisasterRecoveryTests?: any[];
  v15SchemaVersion?: string;
  v15MigrationHistory?: any[];
  // V16.0 Learning Intelligence, Digital Academic Delivery, Assessment, Verified Credentials & Outcomes
  v16CurriculumFrameworks?: any[];
  v16CurriculumTopics?: any[];
  v16WeeklyPlans?: any[];
  v16LessonDeliveryLogs?: any[];
  v16DigitalClassrooms?: any[];
  v16ClassroomResources?: any[];
  v16Assignments?: any[];
  v16AssignmentSubmissions?: any[];
  v16ClassDiscussions?: any[];
  v16LearningProgress?: any[];
  v16QuestionBank?: any[];
  v16GeneratedPapers?: any[];
  v16ExamSessions?: any[];
  v16Rubrics?: any[];
  v16ResultModerations?: any[];
  v16OriginalityDeclarations?: any[];
  v16IntegrityCases?: any[];
  v16EarlyWarningRules?: any[];
  v16EarlyWarningAlerts?: any[];
  v16AiStudyPacks?: any[];
  v16ProgressionEvaluations?: any[];
  v16RemedialPlans?: any[];
  v16AcademicProjects?: any[];
  v16Credentials?: any[];
  v16CredentialAuditLogs?: any[];
  v16ClearanceRules?: any[];
  v16GraduationClearances?: any[];
  v16AlumniProfiles?: any[];
  v16DestinationSurveys?: any[];
  v16AlumniEvents?: any[];
  v16SchemaVersion?: string;
  v16MigrationHistory?: any[];
  // V17.0 Three-Sector Intelligent Onboarding, Dedicated Environments & Sector Governance
  v17Institutions?: any[];
  v17OnboardingDrafts?: any[];
  v17Registrations?: any[];
  v17SectorChangeRequests?: any[];
  v17AmbiguousSectorFlags?: any[];
  v17SectorMigrationLogs?: any[];
  v17SchemaVersion?: string;
  v17MigrationHistory?: any[];
  // V18.0 Global Education Network, Institutional Group Management & National Interoperability
  v18NetworkProfiles?: any[];
  v18PartnerProfiles?: any[];
  v18PartnershipInvitations?: any[];
  v18CollaborationSpaces?: any[];
  v18CollaborationActivities?: any[];
  v18NetworkMessages?: any[];
  v18NetworkAuditLogs?: any[];
  v18EducationGroups?: any[];
  v18GroupMemberships?: any[];
  v18GroupRoleAssignments?: any[];
  v18OversightDisputes?: any[];
  v18OversightAccessLogs?: any[];
  v18OpportunityPrograms?: any[];
  v18OpportunityApplications?: any[];
  v18OpportunityDisbursements?: any[];
  v18EconomicSkillSignals?: any[];
  v18TransferPackages?: any[];
  v18AuthorityProfiles?: any[];
  v18AuthoritySubmissions?: any[];
  v18InteropSchemas?: any[];
  v18InteropImportJobs?: any[];
  v18BenchmarkSnapshots?: any[];
  v18SchemaVersion?: string;
  v18MigrationHistory?: any[];
  // V19.0 Continental & Global Education Operating Framework Collections
  v19CountryPacks?: any[];
  v19SchoolCountryConfigs?: any[];
  v19LanguagePacks?: any[];
  v19UserLanguagePreferences?: any[];
  v19QualificationFrameworks?: any[];
  v19QualificationMappings?: any[];
  v19InternationalMobilityCases?: any[];
  v19InstitutionVerifications?: any[];
  v19ExchangeRates?: any[];
  v19MultiCurrencyInvoices?: any[];
  v19AuthorityAdapters?: any[];
  v19AuthoritySubmissions?: any[];
  v19GlobalAuditLogs?: any[];
  v19SchemaVersion?: string;
  v19MigrationHistory?: any[];
  v20SchemaVersion?: string;
  v20MigrationHistory?: any[];
  v21SetupProgress?: any[];
  v21BackupVerificationLogs?: any[];
  v21SchemaVersion?: string;
  v21MigrationHistory?: any[];
  v21_1SchemaVersion?: string;
  v21_1MigrationHistory?: any[];
  v21_1RestoreTestEvidence?: any[];
  v22SchemaVersion?: string;
  v22MigrationHistory?: any[];
  v23SchemaVersion?: string;
  v23MigrationHistory?: any[];
  v24SchemaVersion?: string;
  v24MigrationHistory?: any[];
  v24UserSessions?: any[];
  v25SchemaVersion?: string;
  v25MigrationHistory?: any[];
  communicationMessages?: any[];
  accountingEntries?: any[];
  boardingAttendanceLogs?: any[];
  housePointsLogs?: any[];
  pocketMoneyLedger?: any[];
  primaryMealsTransportLogs?: any[];
  v26SchemaVersion?: string;
  v26MigrationHistory?: any[];
  v26GradingScales?: any[];
  v26PleReadinessRecords?: any[];
  v26Transcripts?: any[];
  v26TvetAssessments?: any[];
  v26TimetableVersions?: any[];
  v26ChartOfAccounts?: any[];
  v26FinancialPeriods?: any[];
  v26BankReconciliations?: any[];
  v27SchemaVersion?: string;
  v27MigrationHistory?: any[];
  v27EarlyWarningRules?: any[];
  v27IntelligenceAlerts?: any[];
  v27LearnerInterventions?: any[];
  v27ForecastSnapshots?: any[];
  v27AiAuditLogs?: any[];
  v27AiActionProposals?: any[];
  v27AutomationRules?: any[];
  v27AutomationJobs?: any[];
  v28SchemaVersion?: string;
  v28MigrationHistory?: any[];
  v29SchemaVersion?: string;
  v29MigrationHistory?: any[];
}

const initialData: ServerDBData = {
  schoolProfile: null,
  users: [],
  roles: [],
  settings: null,
  auditLogs: [],
  syncQueue: [],
  notifications: [],
  accountRequests: [],
  accountRecoveryRequests: [],
  headteacherSuccessionRequests: [],
  headteacherHistory: [],
  systemFeedback: [],
  systemErrors: [],
  conflictRecords: [],
  quarantinedOperations: [],
  resilienceEvents: [],
  backupHistory: [],
  cloudStorageMetadata: [],
  devices: [],
  students: [],
  staff: [],
  guardians: [],
  admissions: [],
  studentDocuments: [],
  studentTimeline: [],
  studentNotes: [],
  classAssignmentLogs: [],
  digitalIdCards: [],
  studentAttendance: [],
  staffAttendance: [],
  visitors: [],
  staffLeave: [],
  calendarEvents: [],
  attendanceAlerts: [],
  parentNotifications: [],
  feeStructures: [],
  studentFeeAccounts: [],
  paymentRecords: [],
  scholarships: [],
  budgets: [],
  financialTransactions: [],
  academicYears: [],
  academicTerms: [],
  schoolClasses: [],
  subjects: [],
  timetableSlots: [],
  schoolInvitations: [],
  communityGroups: [],
  groupMemberships: [],
  groupMembershipRequests: [],
  groupInvitations: [],
  groupNotifications: [],
  communityMessages: [],
  communityAnnouncements: [],
  communityProjects: [],
  communityReports: [],
  communityModerationActions: [],
  communityAttachments: [],
  // Live Learning & Media collections
  liveClasses: [],
  liveClassAttendance: [],
  liveClassMessages: [],
  liveQuestions: [],
  livePolls: [],
  liveQuizzes: [],
  mediaItems: [],
  mediaProcessingJobs: [],
  // Universal School Access & QR Discovery
  schoolQRCodes: [],
  trustedDevices: [],
  // Universal School Market & Canteen
  marketListings: [],
  marketOrders: [],
  marketDisputes: [],
  marketReviews: [],
  marketWishlists: [],
  marketBanners: [],
  marketDiscounts: [],
  marketRefunds: [],
  marketPayouts: [],
  // Opportunity, Achievement, Skills & Innovation Collections
  skillDefinitions: [],
  studentSkills: [],
  skillEvidence: [],
  studentPortfolios: [],
  schoolMissions: [],
  missionTeams: [],
  missionSubmissions: [],
  innovationChallenges: [],
  opportunityItems: [],
  talentDiscoveryInsights: [],
  achievementItems: [],
  digitalCertificates: [],
  schoolShowcaseItems: [],
  schoolClubs: [],
  clubMemberships: [],
  mentorshipEngagements: [],
  schoolImpactMetrics: [],
  // System Health & Performance
  systemHealthLogs: [],
  // Multi-Gateway Payment Settings
  schoolGatewaySettings: [],
  // V7.0 Complete School Operations & Academic Administration
  schemaVersion: CURRENT_SCHEMA_VERSION,
  migrationHistory: [],
  academicDepartments: [],
  academicStreams: [],
  subjectEnrolments: [],
  aLevelCombinations: [],
  combinationEnrolments: [],
  combinationChangeLogs: [],
  assessments: [],
  examSchedules: [],
  examSlots: [],
  markSheets: [],
  studentMarks: [],
  markAuditLogs: [],
  reportCards: [],
  feeReceipts: [],
  feeAdjustments: [],
  attendanceCorrectionRequests: [],
  staffResponsibilities: [],
  staffResponsibilityHistory: [],
  schoolRegulations: [],
  regulationAcknowledgements: [],
  regulationHistory: [],
  reportTemplates: [],
  // V9.0 Three-Sector Universal Education Collections
  campuses: [],
  faculties: [],
  academicProgrammes: [],
  courseCatalogue: [],
  courseRegistrations: [],
  studentAcademicPlans: [],
  academicStandingRules: [],
  researchSupervisions: [],
  internshipPlacements: [],
  tvetWorkshops: [],
  institutionalRulesConfig: [],
  unifiedDocuments: [],
  // V13.0 Sector Expansion & Operations Collections
  guardianPickups: [],
  sickBayVisits: [],
  nurseryCompetencies: [],
  dormitories: [],
  bedAllocations: [],
  exeatPasses: [],
  tvetWorkshopAssets: [],
  tvetToolCheckouts: [],
  v13SchemaVersion: undefined,
  v13MigrationHistory: [],
  // V15.0 Enterprise Collections
  v15Assets: [],
  v15AssetEvents: [],
  v15InventoryItems: [],
  v15StockMovements: [],
  v15Suppliers: [],
  v15ProcurementRequests: [],
  v15PurchaseOrders: [],
  v15GoodsReceipts: [],
  v15StaffAttendanceLogs: [],
  v15StaffLeaveRequests: [],
  v15StaffReviews: [],
  v15Facilities: [],
  v15MaintenanceRequests: [],
  v15MaintenancePlans: [],
  v15UtilityReadings: [],
  v15ServiceTickets: [],
  v15ServiceRoutingRules: [],
  v15KnowledgeDocuments: [],
  v15DocumentVersions: [],
  v15Committees: [],
  v15Meetings: [],
  v15StrategicPlans: [],
  v15GovernanceDecisions: [],
  v15SafeguardingCases: [],
  v15RiskRegister: [],
  v15IncidentReports: [],
  v15Partnerships: [],
  v15EmployerPlacements: [],
  v15SponsorCommitments: [],
  v15Integrations: [],
  v15ApiCredentials: [],
  v15Webhooks: [],
  v15ApiUsageLogs: [],
  v15ImportJobs: [],
  v15DisasterRecoveryTests: [],
  v15SchemaVersion: undefined,
  v15MigrationHistory: [],
  // V16.0 Collections
  v16CurriculumFrameworks: [],
  v16CurriculumTopics: [],
  v16WeeklyPlans: [],
  v16LessonDeliveryLogs: [],
  v16DigitalClassrooms: [],
  v16ClassroomResources: [],
  v16Assignments: [],
  v16AssignmentSubmissions: [],
  v16ClassDiscussions: [],
  v16LearningProgress: [],
  v16QuestionBank: [],
  v16GeneratedPapers: [],
  v16ExamSessions: [],
  v16Rubrics: [],
  v16ResultModerations: [],
  v16OriginalityDeclarations: [],
  v16IntegrityCases: [],
  v16EarlyWarningRules: [],
  v16EarlyWarningAlerts: [],
  v16AiStudyPacks: [],
  v16ProgressionEvaluations: [],
  v16RemedialPlans: [],
  v16AcademicProjects: [],
  v16Credentials: [],
  v16CredentialAuditLogs: [],
  v16ClearanceRules: [],
  v16GraduationClearances: [],
  v16AlumniProfiles: [],
  v16DestinationSurveys: [],
  v16AlumniEvents: [],
  v16SchemaVersion: undefined,
  v16MigrationHistory: [],
  // V17.0 Collections
  v17Institutions: [],
  v17OnboardingDrafts: [],
  v17Registrations: [],
  v17SectorChangeRequests: [],
  v17AmbiguousSectorFlags: [],
  v17SectorMigrationLogs: [],
  v17SchemaVersion: undefined,
  v17MigrationHistory: [],
  // V18.0 Collections
  v18NetworkProfiles: [],
  v18PartnerProfiles: [],
  v18PartnershipInvitations: [],
  v18CollaborationSpaces: [],
  v18CollaborationActivities: [],
  v18NetworkMessages: [],
  v18NetworkAuditLogs: [],
  v18EducationGroups: [],
  v18GroupMemberships: [],
  v18GroupRoleAssignments: [],
  v18OversightDisputes: [],
  v18OversightAccessLogs: [],
  v18OpportunityPrograms: [],
  v18OpportunityApplications: [],
  v18OpportunityDisbursements: [],
  v18EconomicSkillSignals: [],
  v18TransferPackages: [],
  v18AuthorityProfiles: [],
  v18AuthoritySubmissions: [],
  v18InteropSchemas: [],
  v18InteropImportJobs: [],
  v18BenchmarkSnapshots: [],
  v18SchemaVersion: undefined,
  v18MigrationHistory: [],
  // V19.0 Collections
  v19CountryPacks: [],
  v19SchoolCountryConfigs: [],
  v19LanguagePacks: [],
  v19UserLanguagePreferences: [],
  v19QualificationFrameworks: [],
  v19QualificationMappings: [],
  v19InternationalMobilityCases: [],
  v19InstitutionVerifications: [],
  v19ExchangeRates: [],
  v19MultiCurrencyInvoices: [],
  v19AuthorityAdapters: [],
  v19AuthoritySubmissions: [],
  v19GlobalAuditLogs: [],
  v19SchemaVersion: undefined,
  v19MigrationHistory: [],
  v20SchemaVersion: undefined,
  v20MigrationHistory: [],
  v21SetupProgress: [],
  v21BackupVerificationLogs: [],
  v21SchemaVersion: undefined,
  v21MigrationHistory: [],
  v21_1SchemaVersion: undefined,
  v21_1MigrationHistory: [],
  v21_1RestoreTestEvidence: [],
  v22SchemaVersion: undefined,
  v22MigrationHistory: [],
  v23SchemaVersion: undefined,
  v23MigrationHistory: [],
  v24SchemaVersion: undefined,
  v24MigrationHistory: [],
  v24UserSessions: [],
  v25SchemaVersion: undefined,
  v25MigrationHistory: [],
  communicationMessages: [],
  accountingEntries: [],
  boardingAttendanceLogs: [],
  housePointsLogs: [],
  pocketMoneyLedger: [],
  primaryMealsTransportLogs: [],
  v26SchemaVersion: undefined,
  v26MigrationHistory: [],
  v26GradingScales: [],
  v26PleReadinessRecords: [],
  v26Transcripts: [],
  v26TvetAssessments: [],
  v26TimetableVersions: [],
  v26ChartOfAccounts: [],
  v26FinancialPeriods: [],
  v26BankReconciliations: [],
  v27SchemaVersion: undefined,
  v27MigrationHistory: [],
  v27EarlyWarningRules: [],
  v27IntelligenceAlerts: [],
  v27LearnerInterventions: [],
  v27ForecastSnapshots: [],
  v27AiAuditLogs: [],
  v27AiActionProposals: [],
  v27AutomationRules: [],
  v27AutomationJobs: [],
  v28SchemaVersion: undefined,
  v28MigrationHistory: [],
  v29SchemaVersion: undefined,
  v29MigrationHistory: [],
};

// In-Memory Fast Cache for high-performance route resolution
let inMemoryCache: ServerDBData | null = null;
let lastDbMtime: number = 0;
let isPostgresSynced = false;

export async function initServerDatabase(): Promise<void> {
  const storageMode = String(process.env.STORAGE_ENGINE || 'auto').trim().toLowerCase();
  const requirePg =
    storageMode === 'postgres' ||
    storageMode === 'postgresql' ||
    (process.env.NODE_ENV === 'production' && Boolean(process.env.DATABASE_URL?.startsWith('postgres')));

  const hasPg = process.env.SCHOOLSOUL_DISABLE_PG !== 'true' && Boolean(getPostgresPool());

  if (requirePg && !hasPg) {
    throw new Error(
      'DATABASE_STARTUP_FAILED: STORAGE_ENGINE=postgres requires a valid DATABASE_URL. Silent fallback to JSON is disabled.'
    );
  }

  if (hasPg && storageMode !== 'json') {
    try {
      const schemaOk = await initializePostgresSchema();
      if (!schemaOk && requirePg) {
        throw new Error('DATABASE_STARTUP_FAILED: PostgreSQL schema initialization failed. Silent fallback to JSON is disabled.');
      }
      const pgData = await loadStateFromPostgres('schoolsoul_main_state');
      if (pgData) {
        inMemoryCache = {
          ...initialData,
          ...pgData,
        };
        const { migrated } = runServerMigrations(inMemoryCache);
        if (migrated) {
          await saveStateToPostgres('schoolsoul_main_state', inMemoryCache);
        }
        isPostgresSynced = true;
        console.log('✅ Synchronized state from PostgreSQL database.');
        return;
      }
      if (requirePg) {
        isPostgresSynced = true;
        console.log('✅ PostgreSQL authoritative engine connected (relational repositories active).');
        return;
      }
    } catch (err) {
      if (requirePg) {
        throw err;
      }
      console.warn('Could not load initial state from PostgreSQL, falling back to local dev store:', err);
    }
  }

  // Explicitly authorized local JSON storage (development / migration source only)
  readServerDB();
}

export function readServerDB(): ServerDBData {
  try {
    if (fs.existsSync(DB_FILE)) {
      const stat = fs.statSync(DB_FILE);
      if (inMemoryCache && stat.mtimeMs === lastDbMtime) {
        return inMemoryCache;
      }
    }
  } catch {}

  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_FILE)) {
      writeAtomicFile(DB_FILE, initialData);
      try {
        lastDbMtime = fs.statSync(DB_FILE).mtimeMs;
      } catch {}
      inMemoryCache = { ...initialData };
      return inMemoryCache;
    }

    const stat = fs.statSync(DB_FILE);
    if (stat.size === 0) {
      console.warn('Zero-byte schoolsoul_db.json detected, safely recovering to clean initialData');
      try {
        fs.renameSync(DB_FILE, `${DB_FILE}.corrupt-zero-${Date.now()}`);
      } catch {}
      writeAtomicFile(DB_FILE, initialData);
      try {
        lastDbMtime = fs.statSync(DB_FILE).mtimeMs;
      } catch {}
      inMemoryCache = { ...initialData };
      return inMemoryCache;
    }

    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    if (!raw || !raw.trim()) {
      writeAtomicFile(DB_FILE, initialData);
      inMemoryCache = { ...initialData };
      return inMemoryCache;
    }
    let parsed: any;
    try {
      parsed = JSON.parse(raw);
    } catch (parseErr) {
      console.warn('Malformed schoolsoul_db.json detected, preserving corrupt backup and recovering:', parseErr);
      try {
        fs.writeFileSync(`${DB_FILE}.corrupt-bak-${Date.now()}`, raw);
      } catch {}
      writeAtomicFile(DB_FILE, initialData);
      inMemoryCache = { ...initialData };
      return inMemoryCache;
    }
    if (!parsed || typeof parsed !== 'object') {
      parsed = {};
    }
    inMemoryCache = {
      ...initialData,
      ...parsed,
      students: parsed.students || [],
      guardians: parsed.guardians || [],
      admissions: parsed.admissions || [],
      studentDocuments: parsed.studentDocuments || [],
      studentTimeline: parsed.studentTimeline || [],
      studentNotes: parsed.studentNotes || [],
      classAssignmentLogs: parsed.classAssignmentLogs || [],
      digitalIdCards: parsed.digitalIdCards || [],
      studentAttendance: parsed.studentAttendance || [],
      staffAttendance: parsed.staffAttendance || [],
      visitors: parsed.visitors || [],
      staffLeave: parsed.staffLeave || [],
      calendarEvents: parsed.calendarEvents || [],
      attendanceAlerts: parsed.attendanceAlerts || [],
      parentNotifications: parsed.parentNotifications || [],
      feeStructures: parsed.feeStructures || [],
      studentFeeAccounts: parsed.studentFeeAccounts || [],
      paymentRecords: parsed.paymentRecords || [],
      scholarships: parsed.scholarships || [],
      budgets: parsed.budgets || [],
      financialTransactions: parsed.financialTransactions || [],
      academicYears: parsed.academicYears || [],
      academicTerms: parsed.academicTerms || [],
      schoolClasses: parsed.schoolClasses || [],
      subjects: parsed.subjects || [],
      communityGroups: parsed.communityGroups || [],
      groupMemberships: parsed.groupMemberships || [],
      groupMembershipRequests: parsed.groupMembershipRequests || [],
      groupInvitations: parsed.groupInvitations || [],
      groupNotifications: parsed.groupNotifications || [],
      communityMessages: parsed.communityMessages || [],
      communityAnnouncements: parsed.communityAnnouncements || [],
      communityProjects: parsed.communityProjects || [],
      communityReports: parsed.communityReports || [],
      communityModerationActions: parsed.communityModerationActions || [],
      communityAttachments: parsed.communityAttachments || [],
      liveClasses: parsed.liveClasses || [],
      liveClassAttendance: parsed.liveClassAttendance || [],
      liveClassMessages: parsed.liveClassMessages || [],
      liveQuestions: parsed.liveQuestions || [],
      livePolls: parsed.livePolls || [],
      liveQuizzes: parsed.liveQuizzes || [],
      mediaItems: parsed.mediaItems || [],
      mediaProcessingJobs: parsed.mediaProcessingJobs || [],
      schoolQRCodes: parsed.schoolQRCodes || [],
      trustedDevices: parsed.trustedDevices || [],
      marketListings: parsed.marketListings || [],
      marketOrders: parsed.marketOrders || [],
      marketDisputes: parsed.marketDisputes || [],
      skillDefinitions: parsed.skillDefinitions || [],
      studentSkills: parsed.studentSkills || [],
      skillEvidence: parsed.skillEvidence || [],
      studentPortfolios: parsed.studentPortfolios || [],
      schoolMissions: parsed.schoolMissions || [],
      missionTeams: parsed.missionTeams || [],
      missionSubmissions: parsed.missionSubmissions || [],
      innovationChallenges: parsed.innovationChallenges || [],
      opportunityItems: parsed.opportunityItems || [],
      talentDiscoveryInsights: parsed.talentDiscoveryInsights || [],
      achievementItems: parsed.achievementItems || [],
      digitalCertificates: parsed.digitalCertificates || [],
      schoolShowcaseItems: parsed.schoolShowcaseItems || [],
      schoolClubs: parsed.schoolClubs || [],
      clubMemberships: parsed.clubMemberships || [],
      mentorshipEngagements: parsed.mentorshipEngagements || [],
      schoolImpactMetrics: parsed.schoolImpactMetrics || [],
      systemHealthLogs: parsed.systemHealthLogs || [],
      accountRequests: parsed.accountRequests || [],
      accountRecoveryRequests: parsed.accountRecoveryRequests || [],
      headteacherSuccessionRequests: parsed.headteacherSuccessionRequests || [],
      headteacherHistory: parsed.headteacherHistory || [],
      marketReviews: parsed.marketReviews || [],
      marketWishlists: parsed.marketWishlists || [],
      marketBanners: parsed.marketBanners || [],
      marketDiscounts: parsed.marketDiscounts || [],
      marketRefunds: parsed.marketRefunds || [],
      marketPayouts: parsed.marketPayouts || [],
      schoolGatewaySettings: parsed.schoolGatewaySettings || [],
      conflictRecords: parsed.conflictRecords || [],
      quarantinedOperations: parsed.quarantinedOperations || [],
      resilienceEvents: parsed.resilienceEvents || [],
      backupHistory: parsed.backupHistory || [],
      cloudStorageMetadata: parsed.cloudStorageMetadata || [],
      schemaVersion: parsed.schemaVersion,
      migrationHistory: parsed.migrationHistory || [],
      academicDepartments: parsed.academicDepartments || [],
      academicStreams: parsed.academicStreams || [],
      subjectEnrolments: parsed.subjectEnrolments || [],
      aLevelCombinations: parsed.aLevelCombinations || [],
      combinationEnrolments: parsed.combinationEnrolments || [],
      combinationChangeLogs: parsed.combinationChangeLogs || [],
      assessments: parsed.assessments || [],
      examSchedules: parsed.examSchedules || [],
      examSlots: parsed.examSlots || [],
      markSheets: parsed.markSheets || [],
      studentMarks: parsed.studentMarks || [],
      markAuditLogs: parsed.markAuditLogs || [],
      reportCards: parsed.reportCards || [],
      feeReceipts: parsed.feeReceipts || [],
      feeAdjustments: parsed.feeAdjustments || [],
      attendanceCorrectionRequests: parsed.attendanceCorrectionRequests || [],
      staffResponsibilities: parsed.staffResponsibilities || [],
      staffResponsibilityHistory: parsed.staffResponsibilityHistory || [],
      schoolRegulations: parsed.schoolRegulations || [],
      regulationAcknowledgements: parsed.regulationAcknowledgements || [],
      regulationHistory: parsed.regulationHistory || [],
      reportTemplates: parsed.reportTemplates || [],
      guardianPickups: parsed.guardianPickups || [],
      sickBayVisits: parsed.sickBayVisits || [],
      nurseryCompetencies: parsed.nurseryCompetencies || [],
      dormitories: parsed.dormitories || [],
      bedAllocations: parsed.bedAllocations || [],
      exeatPasses: parsed.exeatPasses || [],
      tvetWorkshopAssets: parsed.tvetWorkshopAssets || [],
      tvetToolCheckouts: parsed.tvetToolCheckouts || [],
      v13SchemaVersion: parsed.v13SchemaVersion,
      v13MigrationHistory: parsed.v13MigrationHistory || [],
      v15Assets: parsed.v15Assets || [],
      v15AssetEvents: parsed.v15AssetEvents || [],
      v15InventoryItems: parsed.v15InventoryItems || [],
      v15StockMovements: parsed.v15StockMovements || [],
      v15Suppliers: parsed.v15Suppliers || [],
      v15ProcurementRequests: parsed.v15ProcurementRequests || [],
      v15PurchaseOrders: parsed.v15PurchaseOrders || [],
      v15GoodsReceipts: parsed.v15GoodsReceipts || [],
      v15StaffAttendanceLogs: parsed.v15StaffAttendanceLogs || [],
      v15StaffLeaveRequests: parsed.v15StaffLeaveRequests || [],
      v15StaffReviews: parsed.v15StaffReviews || [],
      v15Facilities: parsed.v15Facilities || [],
      v15MaintenanceRequests: parsed.v15MaintenanceRequests || [],
      v15MaintenancePlans: parsed.v15MaintenancePlans || [],
      v15UtilityReadings: parsed.v15UtilityReadings || [],
      v15ServiceTickets: parsed.v15ServiceTickets || [],
      v15ServiceRoutingRules: parsed.v15ServiceRoutingRules || [],
      v15KnowledgeDocuments: parsed.v15KnowledgeDocuments || [],
      v15DocumentVersions: parsed.v15DocumentVersions || [],
      v15Committees: parsed.v15Committees || [],
      v15Meetings: parsed.v15Meetings || [],
      v15StrategicPlans: parsed.v15StrategicPlans || [],
      v15GovernanceDecisions: parsed.v15GovernanceDecisions || [],
      v15SafeguardingCases: parsed.v15SafeguardingCases || [],
      v15RiskRegister: parsed.v15RiskRegister || [],
      v15IncidentReports: parsed.v15IncidentReports || [],
      v15Partnerships: parsed.v15Partnerships || [],
      v15EmployerPlacements: parsed.v15EmployerPlacements || [],
      v15SponsorCommitments: parsed.v15SponsorCommitments || [],
      v15Integrations: parsed.v15Integrations || [],
      v15ApiCredentials: parsed.v15ApiCredentials || [],
      v15Webhooks: parsed.v15Webhooks || [],
      v15ApiUsageLogs: parsed.v15ApiUsageLogs || [],
      v15ImportJobs: parsed.v15ImportJobs || [],
      v15DisasterRecoveryTests: parsed.v15DisasterRecoveryTests || [],
      v15SchemaVersion: parsed.v15SchemaVersion,
      v15MigrationHistory: parsed.v15MigrationHistory || [],
      v16CurriculumFrameworks: parsed.v16CurriculumFrameworks || [],
      v16CurriculumTopics: parsed.v16CurriculumTopics || [],
      v16WeeklyPlans: parsed.v16WeeklyPlans || [],
      v16LessonDeliveryLogs: parsed.v16LessonDeliveryLogs || [],
      v16DigitalClassrooms: parsed.v16DigitalClassrooms || [],
      v16ClassroomResources: parsed.v16ClassroomResources || [],
      v16Assignments: parsed.v16Assignments || [],
      v16AssignmentSubmissions: parsed.v16AssignmentSubmissions || [],
      v16ClassDiscussions: parsed.v16ClassDiscussions || [],
      v16LearningProgress: parsed.v16LearningProgress || [],
      v16QuestionBank: parsed.v16QuestionBank || [],
      v16GeneratedPapers: parsed.v16GeneratedPapers || [],
      v16ExamSessions: parsed.v16ExamSessions || [],
      v16Rubrics: parsed.v16Rubrics || [],
      v16ResultModerations: parsed.v16ResultModerations || [],
      v16OriginalityDeclarations: parsed.v16OriginalityDeclarations || [],
      v16IntegrityCases: parsed.v16IntegrityCases || [],
      v16EarlyWarningRules: parsed.v16EarlyWarningRules || [],
      v16EarlyWarningAlerts: parsed.v16EarlyWarningAlerts || [],
      v16AiStudyPacks: parsed.v16AiStudyPacks || [],
      v16ProgressionEvaluations: parsed.v16ProgressionEvaluations || [],
      v16RemedialPlans: parsed.v16RemedialPlans || [],
      v16AcademicProjects: parsed.v16AcademicProjects || [],
      v16Credentials: parsed.v16Credentials || [],
      v16CredentialAuditLogs: parsed.v16CredentialAuditLogs || [],
      v16ClearanceRules: parsed.v16ClearanceRules || [],
      v16GraduationClearances: parsed.v16GraduationClearances || [],
      v16AlumniProfiles: parsed.v16AlumniProfiles || [],
      v16DestinationSurveys: parsed.v16DestinationSurveys || [],
      v16AlumniEvents: parsed.v16AlumniEvents || [],
      v16SchemaVersion: parsed.v16SchemaVersion,
      v16MigrationHistory: parsed.v16MigrationHistory || [],
      v17Institutions: parsed.v17Institutions || [],
      v17OnboardingDrafts: parsed.v17OnboardingDrafts || [],
      v17Registrations: parsed.v17Registrations || [],
      v17SectorChangeRequests: parsed.v17SectorChangeRequests || [],
      v17AmbiguousSectorFlags: parsed.v17AmbiguousSectorFlags || [],
      v17SectorMigrationLogs: parsed.v17SectorMigrationLogs || [],
      v17SchemaVersion: parsed.v17SchemaVersion,
      v17MigrationHistory: parsed.v17MigrationHistory || [],
      v18NetworkProfiles: parsed.v18NetworkProfiles || [],
      v18PartnerProfiles: parsed.v18PartnerProfiles || [],
      v18PartnershipInvitations: parsed.v18PartnershipInvitations || [],
      v18CollaborationSpaces: parsed.v18CollaborationSpaces || [],
      v18CollaborationActivities: parsed.v18CollaborationActivities || [],
      v18NetworkMessages: parsed.v18NetworkMessages || [],
      v18NetworkAuditLogs: parsed.v18NetworkAuditLogs || [],
      v18EducationGroups: parsed.v18EducationGroups || [],
      v18GroupMemberships: parsed.v18GroupMemberships || [],
      v18GroupRoleAssignments: parsed.v18GroupRoleAssignments || [],
      v18OversightDisputes: parsed.v18OversightDisputes || [],
      v18OversightAccessLogs: parsed.v18OversightAccessLogs || [],
      v18OpportunityPrograms: parsed.v18OpportunityPrograms || [],
      v18OpportunityApplications: parsed.v18OpportunityApplications || [],
      v18OpportunityDisbursements: parsed.v18OpportunityDisbursements || [],
      v18EconomicSkillSignals: parsed.v18EconomicSkillSignals || [],
      v18TransferPackages: parsed.v18TransferPackages || [],
      v18AuthorityProfiles: parsed.v18AuthorityProfiles || [],
      v18AuthoritySubmissions: parsed.v18AuthoritySubmissions || [],
      v18InteropSchemas: parsed.v18InteropSchemas || [],
      v18InteropImportJobs: parsed.v18InteropImportJobs || [],
      v18BenchmarkSnapshots: parsed.v18BenchmarkSnapshots || [],
      v18SchemaVersion: parsed.v18SchemaVersion,
      v18MigrationHistory: parsed.v18MigrationHistory || [],
      v20SchemaVersion: parsed.v20SchemaVersion,
      v20MigrationHistory: parsed.v20MigrationHistory || [],
      v21SetupProgress: parsed.v21SetupProgress || [],
      v21BackupVerificationLogs: parsed.v21BackupVerificationLogs || [],
      v21SchemaVersion: parsed.v21SchemaVersion,
      v21MigrationHistory: parsed.v21MigrationHistory || [],
      v21_1SchemaVersion: parsed.v21_1SchemaVersion,
      v21_1MigrationHistory: parsed.v21_1MigrationHistory || [],
      v21_1RestoreTestEvidence: parsed.v21_1RestoreTestEvidence || [],
      v22SchemaVersion: parsed.v22SchemaVersion,
      v22MigrationHistory: parsed.v22MigrationHistory || [],
      v23SchemaVersion: parsed.v23SchemaVersion,
      v23MigrationHistory: parsed.v23MigrationHistory || [],
      v24SchemaVersion: parsed.v24SchemaVersion,
      v24MigrationHistory: parsed.v24MigrationHistory || [],
      v24UserSessions: parsed.v24UserSessions || [],
      v25SchemaVersion: parsed.v25SchemaVersion,
      v25MigrationHistory: parsed.v25MigrationHistory || [],
      communicationMessages: parsed.communicationMessages || [],
      accountingEntries: parsed.accountingEntries || [],
      boardingAttendanceLogs: parsed.boardingAttendanceLogs || [],
      housePointsLogs: parsed.housePointsLogs || [],
      pocketMoneyLedger: parsed.pocketMoneyLedger || [],
      primaryMealsTransportLogs: parsed.primaryMealsTransportLogs || [],
      v26SchemaVersion: parsed.v26SchemaVersion,
      v26MigrationHistory: parsed.v26MigrationHistory || [],
      v26GradingScales: parsed.v26GradingScales || [],
      v26PleReadinessRecords: parsed.v26PleReadinessRecords || [],
      v26Transcripts: parsed.v26Transcripts || [],
      v26TvetAssessments: parsed.v26TvetAssessments || [],
      v26TimetableVersions: parsed.v26TimetableVersions || [],
      v26ChartOfAccounts: parsed.v26ChartOfAccounts || [],
      v26FinancialPeriods: parsed.v26FinancialPeriods || [],
      v26BankReconciliations: parsed.v26BankReconciliations || [],
      v27SchemaVersion: parsed.v27SchemaVersion,
      v27MigrationHistory: parsed.v27MigrationHistory || [],
      v27EarlyWarningRules: parsed.v27EarlyWarningRules || [],
      v27IntelligenceAlerts: parsed.v27IntelligenceAlerts || [],
      v27LearnerInterventions: parsed.v27LearnerInterventions || [],
      v27ForecastSnapshots: parsed.v27ForecastSnapshots || [],
      v27AiAuditLogs: parsed.v27AiAuditLogs || [],
      v27AiActionProposals: parsed.v27AiActionProposals || [],
      v27AutomationRules: parsed.v27AutomationRules || [],
      v27AutomationJobs: parsed.v27AutomationJobs || [],
      v28SchemaVersion: parsed.v28SchemaVersion,
      v28MigrationHistory: parsed.v28MigrationHistory || [],
      v29SchemaVersion: parsed.v29SchemaVersion,
      v29MigrationHistory: parsed.v29MigrationHistory || [],
    };
    const { migrated } = runServerMigrations(inMemoryCache);
    if (migrated) {
      try {
        writeAtomicFile(DB_FILE, inMemoryCache);
      } catch {}
    }
    try {
      lastDbMtime = fs.statSync(DB_FILE).mtimeMs;
    } catch {}
    return inMemoryCache;
  } catch (error) {
    console.error('Failed to read server DB:', error);
    inMemoryCache = { ...initialData };
    return inMemoryCache;
  }
}

export function writeAtomicFile(filePath: string, data: any): void {
  assertTestWriteIsolation(filePath);
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tempPath = `${filePath}.tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tempPath, filePath);
}

export function getServerDB(): ServerDBData {
  return readServerDB();
}

export function mutateServerDB<T>(mutator: (db: ServerDBData) => T): T {
  const db = readServerDB();
  const res = mutator(db);
  writeServerDB(db);
  return res;
}

export function writeServerDB(data: ServerDBData): void {
  const targetDbFile = path.join(getActiveDataDir(), 'schoolsoul_db.json');
  assertTestWriteIsolation(targetDbFile);

  // Memory bounded queues & audit logs to prevent RAM exhaustion
  if (data.auditLogs && data.auditLogs.length > 5000) {
    data.auditLogs = data.auditLogs.slice(0, 5000);
  }
  if (data.syncQueue && data.syncQueue.length > 5000) {
    data.syncQueue = data.syncQueue.slice(0, 5000);
  }
  if (data.resilienceEvents && data.resilienceEvents.length > 500) {
    data.resilienceEvents = data.resilienceEvents.slice(0, 500);
  }

  inMemoryCache = { ...data };

  // Write atomically to local file system
  try {
    writeAtomicFile(targetDbFile, data);
    try {
      lastDbMtime = fs.statSync(targetDbFile).mtimeMs;
    } catch {}
  } catch (error: any) {
    if (String(error?.message || '').includes('TEST_ISOLATION_GUARD')) {
      throw error;
    }
    console.error('Failed to write server DB locally atomically:', error);
  }

  // Only mirror to PostgreSQL blob state in explicit 'auto' compatibility mode.
  // In STORAGE_ENGINE=json (isolated dev/tests) or STORAGE_ENGINE=postgres (relational authoritative),
  // prevent mixed-authority shadow writes.
  const storageMode = String(process.env.STORAGE_ENGINE || 'auto').trim().toLowerCase();
  if (
    storageMode === 'auto' &&
    process.env.SCHOOLSOUL_DISABLE_PG !== 'true' &&
    process.env.SCHOOLSOUL_TEST_MODE !== 'true' &&
    getPostgresPool()
  ) {
    saveStateToPostgres('schoolsoul_main_state', data).catch((err) => {
      console.error('Asynchronous PostgreSQL save failed:', err);
    });
  }
}
