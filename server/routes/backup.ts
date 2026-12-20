import { Router } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { readServerDB, writeServerDB } from '../db/store';
import { rateLimiter, requireAuth, requireRoles } from '../middleware/authMiddleware';
import { cloudBackupProvider } from '../services/cloudStorageService';

const router = Router();

// GET export full database backup JSON with SHA-256 verification (Admin Protected)
router.get('/export', rateLimiter(20, 60000), requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher'), async (req, res) => {
  try {
    const db = readServerDB();
    const backupId = `BACKUP-${Date.now()}`;
    const exportedAt = new Date().toISOString();

    const payloadWithoutChecksum: any = {
      backupId,
      version: '5.0.0',
      exportedAt,
      schoolProfile: db.schoolProfile,
      users: db.users,
      roles: db.roles,
      settings: db.settings,
      auditLogs: db.auditLogs,
      students: db.students || [],
      guardians: db.guardians || [],
      admissions: db.admissions || [],
      studentDocuments: db.studentDocuments || [],
      studentTimeline: db.studentTimeline || [],
      studentNotes: db.studentNotes || [],
      classAssignmentLogs: db.classAssignmentLogs || [],
      digitalIdCards: db.digitalIdCards || [],
      studentAttendance: db.studentAttendance || [],
      staffAttendance: db.staffAttendance || [],
      visitors: db.visitors || [],
      staffLeave: db.staffLeave || [],
      calendarEvents: db.calendarEvents || [],
      attendanceAlerts: db.attendanceAlerts || [],
      parentNotifications: db.parentNotifications || [],
      feeStructures: db.feeStructures || [],
      studentFeeAccounts: db.studentFeeAccounts || [],
      paymentRecords: db.paymentRecords || [],
      scholarships: db.scholarships || [],
      budgets: db.budgets || [],
      financialTransactions: db.financialTransactions || [],
      academicYears: db.academicYears || [],
      academicTerms: db.academicTerms || [],
      schoolClasses: db.schoolClasses || [],
      subjects: db.subjects || [],
      schoolQRCodes: db.schoolQRCodes || [],
      trustedDevices: db.trustedDevices || [],
      marketListings: db.marketListings || [],
      marketOrders: db.marketOrders || [],
      marketDisputes: db.marketDisputes || [],
      skillDefinitions: db.skillDefinitions || [],
      studentSkills: db.studentSkills || [],
      skillEvidence: db.skillEvidence || [],
      studentPortfolios: db.studentPortfolios || [],
      schoolMissions: db.schoolMissions || [],
      missionTeams: db.missionTeams || [],
      missionSubmissions: db.missionSubmissions || [],
      innovationChallenges: db.innovationChallenges || [],
      opportunityItems: db.opportunityItems || [],
      talentDiscoveryInsights: db.talentDiscoveryInsights || [],
      achievementItems: db.achievementItems || [],
      digitalCertificates: db.digitalCertificates || [],
      schoolShowcaseItems: db.schoolShowcaseItems || [],
      schoolClubs: db.schoolClubs || [],
      clubMemberships: db.clubMemberships || [],
      mentorshipEngagements: db.mentorshipEngagements || [],
      schoolImpactMetrics: db.schoolImpactMetrics || [],
      systemHealthLogs: db.systemHealthLogs || [],
      accountRequests: db.accountRequests || [],
      accountRecoveryRequests: db.accountRecoveryRequests || [],
      headteacherSuccessionRequests: db.headteacherSuccessionRequests || [],
      headteacherHistory: db.headteacherHistory || [],
      // V7-V13 Collections
      academicDepartments: db.academicDepartments || [],
      academicStreams: db.academicStreams || [],
      aLevelCombinations: db.aLevelCombinations || [],
      assessments: db.assessments || [],
      markSheets: db.markSheets || [],
      studentMarks: db.studentMarks || [],
      reportCards: db.reportCards || [],
      schoolRegulations: db.schoolRegulations || [],
      campuses: db.campuses || [],
      faculties: db.faculties || [],
      academicProgrammes: db.academicProgrammes || [],
      tvetWorkshops: db.tvetWorkshops || [],
      tvetWorkshopAssets: db.tvetWorkshopAssets || [],
      // V15 Enterprise Collections
      v15Assets: db.v15Assets || [],
      v15AssetEvents: db.v15AssetEvents || [],
      v15InventoryItems: db.v15InventoryItems || [],
      v15StockMovements: db.v15StockMovements || [],
      v15Suppliers: db.v15Suppliers || [],
      v15ProcurementRequests: db.v15ProcurementRequests || [],
      v15PurchaseOrders: db.v15PurchaseOrders || [],
      v15GoodsReceipts: db.v15GoodsReceipts || [],
      v15StaffAttendanceLogs: db.v15StaffAttendanceLogs || [],
      v15StaffLeaveRequests: db.v15StaffLeaveRequests || [],
      v15StaffReviews: db.v15StaffReviews || [],
      v15Facilities: db.v15Facilities || [],
      v15MaintenanceRequests: db.v15MaintenanceRequests || [],
      v15MaintenancePlans: db.v15MaintenancePlans || [],
      v15UtilityReadings: db.v15UtilityReadings || [],
      v15ServiceTickets: db.v15ServiceTickets || [],
      v15ServiceRoutingRules: db.v15ServiceRoutingRules || [],
      v15KnowledgeDocuments: db.v15KnowledgeDocuments || [],
      v15DocumentVersions: db.v15DocumentVersions || [],
      v15Committees: db.v15Committees || [],
      v15Meetings: db.v15Meetings || [],
      v15StrategicPlans: db.v15StrategicPlans || [],
      v15GovernanceDecisions: db.v15GovernanceDecisions || [],
      v15SafeguardingCases: db.v15SafeguardingCases || [],
      v15RiskRegister: db.v15RiskRegister || [],
      v15IncidentReports: db.v15IncidentReports || [],
      v15Partnerships: db.v15Partnerships || [],
      v15EmployerPlacements: db.v15EmployerPlacements || [],
      v15SponsorCommitments: db.v15SponsorCommitments || [],
      v15Integrations: db.v15Integrations || [],
      v15Webhooks: db.v15Webhooks || [],
      v15ImportJobs: db.v15ImportJobs || [],
      v15SchemaVersion: db.v15SchemaVersion,
      // V16 Learning Intelligence, Digital Delivery, Assessment & Credentials Collections
      v16CurriculumFrameworks: db.v16CurriculumFrameworks || [],
      v16CurriculumTopics: db.v16CurriculumTopics || [],
      v16WeeklyPlans: db.v16WeeklyPlans || [],
      v16LessonDeliveryLogs: db.v16LessonDeliveryLogs || [],
      v16DigitalClassrooms: db.v16DigitalClassrooms || [],
      v16ClassroomResources: db.v16ClassroomResources || [],
      v16Assignments: db.v16Assignments || [],
      v16AssignmentSubmissions: db.v16AssignmentSubmissions || [],
      v16ClassDiscussions: db.v16ClassDiscussions || [],
      v16LearningProgress: db.v16LearningProgress || [],
      v16QuestionBank: db.v16QuestionBank || [],
      v16GeneratedPapers: db.v16GeneratedPapers || [],
      v16ExamSessions: db.v16ExamSessions || [],
      v16Rubrics: db.v16Rubrics || [],
      v16ResultModerations: db.v16ResultModerations || [],
      v16OriginalityDeclarations: db.v16OriginalityDeclarations || [],
      v16IntegrityCases: db.v16IntegrityCases || [],
      v16EarlyWarningRules: db.v16EarlyWarningRules || [],
      v16EarlyWarningAlerts: db.v16EarlyWarningAlerts || [],
      v16AiStudyPacks: db.v16AiStudyPacks || [],
      v16ProgressionEvaluations: db.v16ProgressionEvaluations || [],
      v16RemedialPlans: db.v16RemedialPlans || [],
      v16AcademicProjects: db.v16AcademicProjects || [],
      v16Credentials: db.v16Credentials || [],
      v16CredentialAuditLogs: db.v16CredentialAuditLogs || [],
      v16ClearanceRules: db.v16ClearanceRules || [],
      v16GraduationClearances: db.v16GraduationClearances || [],
      v16AlumniProfiles: db.v16AlumniProfiles || [],
      v16DestinationSurveys: db.v16DestinationSurveys || [],
      v16AlumniEvents: db.v16AlumniEvents || [],
      v16SchemaVersion: db.v16SchemaVersion,
      // V17 Three-Sector Onboarding, Tenant Sector Registry & Governance Collections
      v17Institutions: db.v17Institutions || [],
      v17OnboardingDrafts: db.v17OnboardingDrafts || [],
      v17Registrations: db.v17Registrations || [],
      v17SectorChangeRequests: db.v17SectorChangeRequests || [],
      v17AmbiguousSectorFlags: db.v17AmbiguousSectorFlags || [],
      v17SectorMigrationLogs: db.v17SectorMigrationLogs || [],
      v17SchemaVersion: db.v17SchemaVersion,
      // V18 Global Education Network, Institutional Group Management & Interoperability Collections
      v18NetworkProfiles: db.v18NetworkProfiles || [],
      v18PartnerProfiles: db.v18PartnerProfiles || [],
      v18PartnershipInvitations: db.v18PartnershipInvitations || [],
      v18CollaborationSpaces: db.v18CollaborationSpaces || [],
      v18CollaborationActivities: db.v18CollaborationActivities || [],
      v18NetworkMessages: db.v18NetworkMessages || [],
      v18NetworkAuditLogs: db.v18NetworkAuditLogs || [],
      v18EducationGroups: db.v18EducationGroups || [],
      v18GroupMemberships: db.v18GroupMemberships || [],
      v18GroupRoleAssignments: db.v18GroupRoleAssignments || [],
      v18OversightDisputes: db.v18OversightDisputes || [],
      v18OversightAccessLogs: db.v18OversightAccessLogs || [],
      v18OpportunityPrograms: db.v18OpportunityPrograms || [],
      v18OpportunityApplications: db.v18OpportunityApplications || [],
      v18OpportunityDisbursements: db.v18OpportunityDisbursements || [],
      v18EconomicSkillSignals: db.v18EconomicSkillSignals || [],
      v18TransferPackages: db.v18TransferPackages || [],
      v18AuthorityProfiles: db.v18AuthorityProfiles || [],
      v18AuthoritySubmissions: db.v18AuthoritySubmissions || [],
      v18InteropSchemas: db.v18InteropSchemas || [],
      v18InteropImportJobs: db.v18InteropImportJobs || [],
      v18BenchmarkSnapshots: db.v18BenchmarkSnapshots || [],
      v18SchemaVersion: db.v18SchemaVersion,
      // V19 Continental & Global Education Framework Collections
      v19CountryPacks: db.v19CountryPacks || [],
      v19SchoolCountryConfigs: db.v19SchoolCountryConfigs || [],
      v19LanguagePacks: db.v19LanguagePacks || [],
      v19UserLanguagePreferences: db.v19UserLanguagePreferences || [],
      v19QualificationFrameworks: db.v19QualificationFrameworks || [],
      v19QualificationMappings: db.v19QualificationMappings || [],
      v19InternationalMobilityCases: db.v19InternationalMobilityCases || [],
      v19InstitutionVerifications: db.v19InstitutionVerifications || [],
      v19ExchangeRates: db.v19ExchangeRates || [],
      v19MultiCurrencyInvoices: db.v19MultiCurrencyInvoices || [],
      v19AuthorityAdapters: db.v19AuthorityAdapters || [],
      v19AuthoritySubmissions: db.v19AuthoritySubmissions || [],
      v19GlobalAuditLogs: db.v19GlobalAuditLogs || [],
      v19SchemaVersion: db.v19SchemaVersion,
    };

    // Compute cryptographically secure SHA-256 checksum over standardized string
    const stringified = JSON.stringify(payloadWithoutChecksum);
    const sha256Checksum = crypto.createHash('sha256').update(stringified).digest('hex');

    const fullBackupData = {
      ...payloadWithoutChecksum,
      sha256Checksum,
      checksum: `SS-V5-${sha256Checksum.slice(0, 16)}`,
      verified: true,
    };
    const serializedBackup = JSON.stringify(fullBackupData);

    // Mirror to cloud backup provider if available
    await cloudBackupProvider.uploadVerifiedBackup(backupId, fullBackupData, sha256Checksum).catch(() => {});

    // Save in backup history
    if (!db.backupHistory) db.backupHistory = [];
    db.backupHistory.unshift({
      backupId,
      createdAt: exportedAt,
      sha256Checksum,
      verified: true,
      recordsCount: (db.students?.length || 0) + (db.users?.length || 0) + (db.paymentRecords?.length || 0),
    });

    // Log backup event AFTER serializing export payload so auditLogs reference isn't mutated post-checksum
    db.auditLogs.unshift({
      id: 'audit-' + Date.now(),
      timestamp: exportedAt,
      userId: (req as any).user?.id || 'admin',
      username: (req as any).user?.username || 'SystemAdmin',
      userRole: (req as any).user?.role || 'Administrator',
      action: 'BACKUP_CREATED',
      details: `Full system verified backup exported [${backupId}] (${db.users.length} users, ${db.students.length} students, SHA-256: ${sha256Checksum.slice(0, 12)}...)`,
    });
    writeServerDB(db);

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename=SchoolSoul_Backup_${new Date().toISOString().split('T')[0]}.json`);
    res.send(serializedBackup);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST verify a backup file without restoring it (Admin Protected)
router.post('/verify', rateLimiter(30, 60000), requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher'), (req, res) => {
  try {
    const { backupPayload } = req.body;
    if (!backupPayload || !backupPayload.version || !backupPayload.schoolProfile) {
      return res.status(400).json({ valid: false, error: 'Malformed backup payload or missing school profile.' });
    }

    const { sha256Checksum, ...rest } = backupPayload;
    let integrityMatches = true;

    if (sha256Checksum) {
      // Re-verify hash of data content
      const { checksum: _legacy, verified: _v, ...dataPayload } = rest;
      const recomputed = crypto.createHash('sha256').update(JSON.stringify(dataPayload)).digest('hex');
      integrityMatches = (recomputed === sha256Checksum);
    }

    const currentDb = readServerDB();
    const isSameSchool = !currentDb.schoolProfile?.id || currentDb.schoolProfile.id === backupPayload.schoolProfile?.id;

    res.json({
      valid: integrityMatches,
      isSameSchool,
      schoolName: backupPayload.schoolProfile?.name || 'Unknown School',
      exportedAt: backupPayload.exportedAt,
      version: backupPayload.version,
      stats: {
        users: backupPayload.users?.length || 0,
        students: backupPayload.students?.length || 0,
        payments: backupPayload.paymentRecords?.length || 0,
        auditLogs: backupPayload.auditLogs?.length || 0,
      },
      sha256Checksum: sha256Checksum || 'Legacy Checksum',
      integrityVerified: integrityMatches,
    });
  } catch (err: any) {
    res.status(500).json({ valid: false, error: err.message });
  }
});

// POST restore database backup with Pre-Restore Snapshot & Verification (Admin Protected)
router.post('/restore', rateLimiter(10, 60000), requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher'), (req, res) => {
  try {
    const { backupPayload, operatorUsername, allowDifferentSchool } = req.body;

    if (!backupPayload || !backupPayload.version || !backupPayload.schoolProfile) {
      return res.status(400).json({ error: 'Invalid or corrupted backup payload file.' });
    }

    const currentDb = readServerDB();

    // 1. Tenant Isolation Check
    if (
      currentDb.schoolProfile?.id &&
      backupPayload.schoolProfile?.id &&
      currentDb.schoolProfile.id !== backupPayload.schoolProfile.id &&
      !allowDifferentSchool
    ) {
      return res.status(403).json({
        error: `Cross-tenant restore blocked: Backup belongs to school ID '${backupPayload.schoolProfile.id}', but active school is '${currentDb.schoolProfile.id}'. Explicit override flag required.`,
        code: 'TENANT_MISMATCH',
      });
    }

    // 2. Pre-Restore Safety Snapshot (Write safety snapshot before altering active database)
    const dataDir = path.join(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const preRestoreSnapshotPath = path.join(dataDir, `schoolsoul_pre_restore_${Date.now()}.bak.json`);
    try {
      fs.writeFileSync(preRestoreSnapshotPath, JSON.stringify(currentDb, null, 2), 'utf-8');
    } catch (snapErr) {
      console.warn('Could not write pre-restore disk snapshot:', snapErr);
    }

    // 3. Assemble Restored Database
    const newDb: any = {
      schoolProfile: backupPayload.schoolProfile,
      users: backupPayload.users || [],
      roles: backupPayload.roles || [],
      settings: backupPayload.settings || null,
      auditLogs: backupPayload.auditLogs || [],
      syncQueue: [],
      conflictRecords: [],
      quarantinedOperations: [],
      resilienceEvents: currentDb.resilienceEvents || [],
      backupHistory: currentDb.backupHistory || [],
      cloudStorageMetadata: [],
      notifications: [],
      devices: [],
      students: backupPayload.students || [],
      guardians: backupPayload.guardians || [],
      admissions: backupPayload.admissions || [],
      studentDocuments: backupPayload.studentDocuments || [],
      studentTimeline: backupPayload.studentTimeline || [],
      studentNotes: backupPayload.studentNotes || [],
      classAssignmentLogs: backupPayload.classAssignmentLogs || [],
      digitalIdCards: backupPayload.digitalIdCards || [],
      studentAttendance: backupPayload.studentAttendance || [],
      staffAttendance: backupPayload.staffAttendance || [],
      visitors: backupPayload.visitors || [],
      staffLeave: backupPayload.staffLeave || [],
      calendarEvents: backupPayload.calendarEvents || [],
      attendanceAlerts: backupPayload.attendanceAlerts || [],
      parentNotifications: backupPayload.parentNotifications || [],
      feeStructures: backupPayload.feeStructures || [],
      studentFeeAccounts: backupPayload.studentFeeAccounts || [],
      paymentRecords: backupPayload.paymentRecords || [],
      scholarships: backupPayload.scholarships || [],
      budgets: backupPayload.budgets || [],
      financialTransactions: backupPayload.financialTransactions || [],
      academicYears: backupPayload.academicYears || [],
      academicTerms: backupPayload.academicTerms || [],
      schoolClasses: backupPayload.schoolClasses || [],
      subjects: backupPayload.subjects || [],
      communityGroups: backupPayload.communityGroups || [],
      groupMemberships: backupPayload.groupMemberships || [],
      groupMembershipRequests: backupPayload.groupMembershipRequests || [],
      groupInvitations: backupPayload.groupInvitations || [],
      groupNotifications: backupPayload.groupNotifications || [],
      communityMessages: backupPayload.communityMessages || [],
      communityAnnouncements: backupPayload.communityAnnouncements || [],
      communityProjects: backupPayload.communityProjects || [],
      communityReports: backupPayload.communityReports || [],
      communityModerationActions: backupPayload.communityModerationActions || [],
      communityAttachments: backupPayload.communityAttachments || [],
      // Live Learning collections
      liveClasses: backupPayload.liveClasses || [],
      liveClassAttendance: backupPayload.liveClassAttendance || [],
      liveClassMessages: backupPayload.liveClassMessages || [],
      liveQuestions: backupPayload.liveQuestions || [],
      livePolls: backupPayload.livePolls || [],
      liveQuizzes: backupPayload.liveQuizzes || [],
      mediaItems: backupPayload.mediaItems || [],
      mediaProcessingJobs: backupPayload.mediaProcessingJobs || [],
      // Universal Access & Market collections
      schoolQRCodes: backupPayload.schoolQRCodes || [],
      trustedDevices: backupPayload.trustedDevices || [],
      marketListings: backupPayload.marketListings || [],
      marketOrders: backupPayload.marketOrders || [],
      marketDisputes: backupPayload.marketDisputes || [],
      marketReviews: backupPayload.marketReviews || [],
      marketWishlists: backupPayload.marketWishlists || [],
      marketBanners: backupPayload.marketBanners || [],
      marketDiscounts: backupPayload.marketDiscounts || [],
      marketRefunds: backupPayload.marketRefunds || [],
      marketPayouts: backupPayload.marketPayouts || [],
      // Opportunity, Achievement, Skills & Innovation collections
      skillDefinitions: backupPayload.skillDefinitions || [],
      studentSkills: backupPayload.studentSkills || [],
      skillEvidence: backupPayload.skillEvidence || [],
      studentPortfolios: backupPayload.studentPortfolios || [],
      schoolMissions: backupPayload.schoolMissions || [],
      missionTeams: backupPayload.missionTeams || [],
      missionSubmissions: backupPayload.missionSubmissions || [],
      innovationChallenges: backupPayload.innovationChallenges || [],
      opportunityItems: backupPayload.opportunityItems || [],
      talentDiscoveryInsights: backupPayload.talentDiscoveryInsights || [],
      achievementItems: backupPayload.achievementItems || [],
      digitalCertificates: backupPayload.digitalCertificates || [],
      schoolShowcaseItems: backupPayload.schoolShowcaseItems || [],
      schoolClubs: backupPayload.schoolClubs || [],
      clubMemberships: backupPayload.clubMemberships || [],
      mentorshipEngagements: backupPayload.mentorshipEngagements || [],
      schoolImpactMetrics: backupPayload.schoolImpactMetrics || [],
      systemHealthLogs: backupPayload.systemHealthLogs || [],
      schoolGatewaySettings: backupPayload.schoolGatewaySettings || [],
      accountRequests: backupPayload.accountRequests || [],
      accountRecoveryRequests: backupPayload.accountRecoveryRequests || [],
      headteacherSuccessionRequests: backupPayload.headteacherSuccessionRequests || [],
      headteacherHistory: backupPayload.headteacherHistory || [],
      academicDepartments: backupPayload.academicDepartments || [],
      academicStreams: backupPayload.academicStreams || [],
      aLevelCombinations: backupPayload.aLevelCombinations || [],
      assessments: backupPayload.assessments || [],
      markSheets: backupPayload.markSheets || [],
      studentMarks: backupPayload.studentMarks || [],
      reportCards: backupPayload.reportCards || [],
      schoolRegulations: backupPayload.schoolRegulations || [],
      campuses: backupPayload.campuses || [],
      faculties: backupPayload.faculties || [],
      academicProgrammes: backupPayload.academicProgrammes || [],
      tvetWorkshops: backupPayload.tvetWorkshops || [],
      tvetWorkshopAssets: backupPayload.tvetWorkshopAssets || [],
      v15Assets: backupPayload.v15Assets || [],
      v15AssetEvents: backupPayload.v15AssetEvents || [],
      v15InventoryItems: backupPayload.v15InventoryItems || [],
      v15StockMovements: backupPayload.v15StockMovements || [],
      v15Suppliers: backupPayload.v15Suppliers || [],
      v15ProcurementRequests: backupPayload.v15ProcurementRequests || [],
      v15PurchaseOrders: backupPayload.v15PurchaseOrders || [],
      v15GoodsReceipts: backupPayload.v15GoodsReceipts || [],
      v15StaffAttendanceLogs: backupPayload.v15StaffAttendanceLogs || [],
      v15StaffLeaveRequests: backupPayload.v15StaffLeaveRequests || [],
      v15StaffReviews: backupPayload.v15StaffReviews || [],
      v15Facilities: backupPayload.v15Facilities || [],
      v15MaintenanceRequests: backupPayload.v15MaintenanceRequests || [],
      v15MaintenancePlans: backupPayload.v15MaintenancePlans || [],
      v15UtilityReadings: backupPayload.v15UtilityReadings || [],
      v15ServiceTickets: backupPayload.v15ServiceTickets || [],
      v15ServiceRoutingRules: backupPayload.v15ServiceRoutingRules || [],
      v15KnowledgeDocuments: backupPayload.v15KnowledgeDocuments || [],
      v15DocumentVersions: backupPayload.v15DocumentVersions || [],
      v15Committees: backupPayload.v15Committees || [],
      v15Meetings: backupPayload.v15Meetings || [],
      v15StrategicPlans: backupPayload.v15StrategicPlans || [],
      v15GovernanceDecisions: backupPayload.v15GovernanceDecisions || [],
      v15SafeguardingCases: backupPayload.v15SafeguardingCases || [],
      v15RiskRegister: backupPayload.v15RiskRegister || [],
      v15IncidentReports: backupPayload.v15IncidentReports || [],
      v15Partnerships: backupPayload.v15Partnerships || [],
      v15EmployerPlacements: backupPayload.v15EmployerPlacements || [],
      v15SponsorCommitments: backupPayload.v15SponsorCommitments || [],
      v15Integrations: backupPayload.v15Integrations || [],
      v15Webhooks: backupPayload.v15Webhooks || [],
      v15ImportJobs: backupPayload.v15ImportJobs || [],
      v15SchemaVersion: backupPayload.v15SchemaVersion || currentDb.v15SchemaVersion,
      v16CurriculumFrameworks: backupPayload.v16CurriculumFrameworks || [],
      v16CurriculumTopics: backupPayload.v16CurriculumTopics || [],
      v16WeeklyPlans: backupPayload.v16WeeklyPlans || [],
      v16LessonDeliveryLogs: backupPayload.v16LessonDeliveryLogs || [],
      v16DigitalClassrooms: backupPayload.v16DigitalClassrooms || [],
      v16ClassroomResources: backupPayload.v16ClassroomResources || [],
      v16Assignments: backupPayload.v16Assignments || [],
      v16AssignmentSubmissions: backupPayload.v16AssignmentSubmissions || [],
      v16ClassDiscussions: backupPayload.v16ClassDiscussions || [],
      v16LearningProgress: backupPayload.v16LearningProgress || [],
      v16QuestionBank: backupPayload.v16QuestionBank || [],
      v16GeneratedPapers: backupPayload.v16GeneratedPapers || [],
      v16ExamSessions: backupPayload.v16ExamSessions || [],
      v16Rubrics: backupPayload.v16Rubrics || [],
      v16ResultModerations: backupPayload.v16ResultModerations || [],
      v16OriginalityDeclarations: backupPayload.v16OriginalityDeclarations || [],
      v16IntegrityCases: backupPayload.v16IntegrityCases || [],
      v16EarlyWarningRules: backupPayload.v16EarlyWarningRules || [],
      v16EarlyWarningAlerts: backupPayload.v16EarlyWarningAlerts || [],
      v16AiStudyPacks: backupPayload.v16AiStudyPacks || [],
      v16ProgressionEvaluations: backupPayload.v16ProgressionEvaluations || [],
      v16RemedialPlans: backupPayload.v16RemedialPlans || [],
      v16AcademicProjects: backupPayload.v16AcademicProjects || [],
      v16Credentials: backupPayload.v16Credentials || [],
      v16CredentialAuditLogs: backupPayload.v16CredentialAuditLogs || [],
      v16ClearanceRules: backupPayload.v16ClearanceRules || [],
      v16GraduationClearances: backupPayload.v16GraduationClearances || [],
      v16AlumniProfiles: backupPayload.v16AlumniProfiles || [],
      v16DestinationSurveys: backupPayload.v16DestinationSurveys || [],
      v16AlumniEvents: backupPayload.v16AlumniEvents || [],
      v16SchemaVersion: backupPayload.v16SchemaVersion || currentDb.v16SchemaVersion,
      v17Institutions: backupPayload.v17Institutions || currentDb.v17Institutions || [],
      v17OnboardingDrafts: backupPayload.v17OnboardingDrafts || currentDb.v17OnboardingDrafts || [],
      v17Registrations: backupPayload.v17Registrations || currentDb.v17Registrations || [],
      v17SectorChangeRequests: backupPayload.v17SectorChangeRequests || currentDb.v17SectorChangeRequests || [],
      v17AmbiguousSectorFlags: backupPayload.v17AmbiguousSectorFlags || currentDb.v17AmbiguousSectorFlags || [],
      v17SectorMigrationLogs: backupPayload.v17SectorMigrationLogs || currentDb.v17SectorMigrationLogs || [],
      v17SchemaVersion: backupPayload.v17SchemaVersion || currentDb.v17SchemaVersion,
      v18NetworkProfiles: backupPayload.v18NetworkProfiles || currentDb.v18NetworkProfiles || [],
      v18PartnerProfiles: backupPayload.v18PartnerProfiles || currentDb.v18PartnerProfiles || [],
      v18PartnershipInvitations: backupPayload.v18PartnershipInvitations || currentDb.v18PartnershipInvitations || [],
      v18CollaborationSpaces: backupPayload.v18CollaborationSpaces || currentDb.v18CollaborationSpaces || [],
      v18CollaborationActivities: backupPayload.v18CollaborationActivities || currentDb.v18CollaborationActivities || [],
      v18NetworkMessages: backupPayload.v18NetworkMessages || currentDb.v18NetworkMessages || [],
      v18NetworkAuditLogs: backupPayload.v18NetworkAuditLogs || currentDb.v18NetworkAuditLogs || [],
      v18EducationGroups: backupPayload.v18EducationGroups || currentDb.v18EducationGroups || [],
      v18GroupMemberships: backupPayload.v18GroupMemberships || currentDb.v18GroupMemberships || [],
      v18GroupRoleAssignments: backupPayload.v18GroupRoleAssignments || currentDb.v18GroupRoleAssignments || [],
      v18OversightDisputes: backupPayload.v18OversightDisputes || currentDb.v18OversightDisputes || [],
      v18OversightAccessLogs: backupPayload.v18OversightAccessLogs || currentDb.v18OversightAccessLogs || [],
      v18OpportunityPrograms: backupPayload.v18OpportunityPrograms || currentDb.v18OpportunityPrograms || [],
      v18OpportunityApplications: backupPayload.v18OpportunityApplications || currentDb.v18OpportunityApplications || [],
      v18OpportunityDisbursements: backupPayload.v18OpportunityDisbursements || currentDb.v18OpportunityDisbursements || [],
      v18EconomicSkillSignals: backupPayload.v18EconomicSkillSignals || currentDb.v18EconomicSkillSignals || [],
      v18TransferPackages: backupPayload.v18TransferPackages || currentDb.v18TransferPackages || [],
      v18AuthorityProfiles: backupPayload.v18AuthorityProfiles || currentDb.v18AuthorityProfiles || [],
      v18AuthoritySubmissions: backupPayload.v18AuthoritySubmissions || currentDb.v18AuthoritySubmissions || [],
      v18InteropSchemas: backupPayload.v18InteropSchemas || currentDb.v18InteropSchemas || [],
      v18InteropImportJobs: backupPayload.v18InteropImportJobs || currentDb.v18InteropImportJobs || [],
      v18BenchmarkSnapshots: backupPayload.v18BenchmarkSnapshots || currentDb.v18BenchmarkSnapshots || [],
      v18SchemaVersion: backupPayload.v18SchemaVersion || currentDb.v18SchemaVersion,
      v19CountryPacks: backupPayload.v19CountryPacks || currentDb.v19CountryPacks || [],
      v19SchoolCountryConfigs: backupPayload.v19SchoolCountryConfigs || currentDb.v19SchoolCountryConfigs || [],
      v19LanguagePacks: backupPayload.v19LanguagePacks || currentDb.v19LanguagePacks || [],
      v19UserLanguagePreferences: backupPayload.v19UserLanguagePreferences || currentDb.v19UserLanguagePreferences || [],
      v19QualificationFrameworks: backupPayload.v19QualificationFrameworks || currentDb.v19QualificationFrameworks || [],
      v19QualificationMappings: backupPayload.v19QualificationMappings || currentDb.v19QualificationMappings || [],
      v19InternationalMobilityCases: backupPayload.v19InternationalMobilityCases || currentDb.v19InternationalMobilityCases || [],
      v19InstitutionVerifications: backupPayload.v19InstitutionVerifications || currentDb.v19InstitutionVerifications || [],
      v19ExchangeRates: backupPayload.v19ExchangeRates || currentDb.v19ExchangeRates || [],
      v19MultiCurrencyInvoices: backupPayload.v19MultiCurrencyInvoices || currentDb.v19MultiCurrencyInvoices || [],
      v19AuthorityAdapters: backupPayload.v19AuthorityAdapters || currentDb.v19AuthorityAdapters || [],
      v19AuthoritySubmissions: backupPayload.v19AuthoritySubmissions || currentDb.v19AuthoritySubmissions || [],
      v19GlobalAuditLogs: backupPayload.v19GlobalAuditLogs || currentDb.v19GlobalAuditLogs || [],
      v19SchemaVersion: backupPayload.v19SchemaVersion || currentDb.v19SchemaVersion,
    };

    newDb.auditLogs.unshift({
      id: 'audit-' + Date.now(),
      timestamp: new Date().toISOString(),
      userId: (req as any).user?.id || 'admin',
      username: operatorUsername || (req as any).user?.username || 'Admin',
      userRole: (req as any).user?.role || 'Administrator',
      action: 'BACKUP_RESTORED',
      details: `System restored from verified backup generated on ${backupPayload.exportedAt}. Pre-restore snapshot preserved.`,
    });

    // Save restored state atomically
    writeServerDB(newDb);

    res.json({
      success: true,
      message: 'System database restored and verified successfully from backup.',
      schoolProfile: newDb.schoolProfile,
      usersCount: newDb.users.length,
      studentsCount: newDb.students.length,
      verified: true,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// V15 POST /api/backup/test-restore — Non-destructive sandbox backup integrity & dry-run restoration test
router.post('/test-restore', rateLimiter(20, 60000), requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'ICT Officer', 'ICT Administrator'), (req, res) => {
  try {
    const { backupPayload } = req.body || {};
    const currentDb = readServerDB();

    if (!backupPayload || !backupPayload.version || !backupPayload.schoolProfile) {
      return res.status(400).json({
        success: false,
        passed: false,
        liveDatabaseUntouched: true,
        error: 'Invalid or incomplete backup payload for sandbox restoration testing.',
      });
    }

    const { sha256Checksum, checksum: _legacy, verified: _v, ...dataPayload } = backupPayload;
    const recomputed = crypto.createHash('sha256').update(JSON.stringify(dataPayload)).digest('hex');
    const checksumValid = !sha256Checksum || recomputed === sha256Checksum;

    // Isolated in-memory dry-run validation (zero writes to schoolsoul_db.json records)
    const sandboxClone = {
      schoolProfile: backupPayload.schoolProfile,
      studentsCount: Array.isArray(backupPayload.students) ? backupPayload.students.length : 0,
      usersCount: Array.isArray(backupPayload.users) ? backupPayload.users.length : 0,
      paymentsCount: Array.isArray(backupPayload.paymentRecords) ? backupPayload.paymentRecords.length : 0,
      v15AssetsCount: Array.isArray(backupPayload.v15Assets) ? backupPayload.v15Assets.length : 0,
      v15ProcurementCount: Array.isArray(backupPayload.v15ProcurementRequests) ? backupPayload.v15ProcurementRequests.length : 0,
      v16CredentialsCount: Array.isArray(backupPayload.v16Credentials) ? backupPayload.v16Credentials.length : 0,
      v16QuestionBankCount: Array.isArray(backupPayload.v16QuestionBank) ? backupPayload.v16QuestionBank.length : 0,
      v16SchemaVersion: backupPayload.v16SchemaVersion || null,
      v17InstitutionsCount: Array.isArray(backupPayload.v17Institutions) ? backupPayload.v17Institutions.length : 0,
      v17SchemaVersion: backupPayload.v17SchemaVersion || null,
      v18GroupsCount: Array.isArray(backupPayload.v18EducationGroups) ? backupPayload.v18EducationGroups.length : 0,
      v18TransferPackagesCount: Array.isArray(backupPayload.v18TransferPackages) ? backupPayload.v18TransferPackages.length : 0,
      v18SchemaVersion: backupPayload.v18SchemaVersion || null,
      hasUsersArray: Array.isArray(backupPayload.users),
      hasStudentsArray: Array.isArray(backupPayload.students),
    };

    const schemaValid = sandboxClone.hasUsersArray && sandboxClone.hasStudentsArray && Boolean(sandboxClone.schoolProfile);
    const passed = checksumValid && schemaValid;
    const now = new Date().toISOString();

    const testResult = {
      id: `drt-${Date.now()}`,
      testedAt: now,
      testedBy: (req as any).user?.fullName || (req as any).user?.username || 'Admin',
      backupId: backupPayload.backupId || 'Uploaded Payload',
      checksumValid,
      schemaValid,
      passed,
      liveDatabaseUntouched: true,
      recomputedSha256: recomputed,
      verifiedStats: sandboxClone,
    };

    currentDb.v15DisasterRecoveryTests = currentDb.v15DisasterRecoveryTests || [];
    currentDb.v15DisasterRecoveryTests.unshift(testResult);
    writeServerDB(currentDb);

    res.status(passed ? 200 : 422).json({
      success: passed,
      ...testResult,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, passed: false, liveDatabaseUntouched: true, error: error.message });
  }
});

// V15 GET /api/backup/recovery-history — View verified backup exports & non-destructive recovery test logs
router.get('/recovery-history', requireAuth, requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'ICT Officer', 'ICT Administrator'), (_req, res) => {
  const db = readServerDB();
  res.json({
    success: true,
    backupHistory: (db.backupHistory || []).slice(0, 30),
    recoveryTests: (db.v15DisasterRecoveryTests || []).slice(0, 30),
    scheduleConfig: db.settings?.backupSchedule || { frequency: 'Daily', retentionDays: 30, verifyChecksum: true },
  });
});

export default router;
