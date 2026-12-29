import React, { useState, useEffect, Suspense } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SyncProvider, useSync } from './context/SyncContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { NavigationProvider } from './context/NavigationContext';
import { LocalizationProvider } from './context/LocalizationContext';
import { SchoolSetupWizard } from './pages/SchoolSetupWizard';
import { Login } from './pages/Login';
import { AppLayout } from './components/layout/AppLayout';
import { Dashboard } from './pages/Dashboard';
const UserManagement = React.lazy(() => import('./pages/UserManagement').then((m) => ({ default: m.UserManagement })));
const RolesAndPermissions = React.lazy(() => import('./pages/RolesAndPermissions').then((m) => ({ default: m.RolesAndPermissions })));
const AuditLogs = React.lazy(() => import('./pages/AuditLogs').then((m) => ({ default: m.AuditLogs })));
const SchoolSettings = React.lazy(() => import('./pages/SchoolSettings').then((m) => ({ default: m.SchoolSettings })));
const BackupRestore = React.lazy(() => import('./pages/BackupRestore').then((m) => ({ default: m.BackupRestore })));
const SystemHealth = React.lazy(() => import('./pages/SystemHealth').then((m) => ({ default: m.SystemHealth })));
const ProfileSettings = React.lazy(() => import('./pages/ProfileSettings').then((m) => ({ default: m.ProfileSettings })));
const AdmissionsPage = React.lazy(() => import('./pages/AdmissionsPage').then((m) => ({ default: m.AdmissionsPage })));
const StudentPassportListPage = React.lazy(() => import('./pages/StudentPassportListPage').then((m) => ({ default: m.StudentPassportListPage })));
const StudentPassportDetailPage = React.lazy(() => import('./pages/StudentPassportDetailPage').then((m) => ({ default: m.StudentPassportDetailPage })));
const DailyOperationsCentrePage = React.lazy(() => import('./pages/DailyOperationsCentrePage').then((m) => ({ default: m.DailyOperationsCentrePage })));
const StudentAttendancePage = React.lazy(() => import('./pages/StudentAttendancePage').then((m) => ({ default: m.StudentAttendancePage })));
const StaffAttendanceAndLeavePage = React.lazy(() => import('./pages/StaffAttendanceAndLeavePage').then((m) => ({ default: m.StaffAttendanceAndLeavePage })));
const DailySchoolRegisterPage = React.lazy(() => import('./pages/DailySchoolRegisterPage').then((m) => ({ default: m.DailySchoolRegisterPage })));
const VisitorManagementPage = React.lazy(() => import('./pages/VisitorManagementPage').then((m) => ({ default: m.VisitorManagementPage })));
const AttendanceAnalyticsPage = React.lazy(() => import('./pages/AttendanceAnalyticsPage').then((m) => ({ default: m.AttendanceAnalyticsPage })));
const AcademicCalendarPage = React.lazy(() => import('./pages/AcademicCalendarPage').then((m) => ({ default: m.AcademicCalendarPage })));
const FinanceOperationsHubPage = React.lazy(() => import('./pages/FinanceOperationsHubPage').then((m) => ({ default: m.FinanceOperationsHubPage })));
const FeeStructureManagementPage = React.lazy(() => import('./pages/FeeStructureManagementPage').then((m) => ({ default: m.FeeStructureManagementPage })));
const StudentFeeAccountsPage = React.lazy(() => import('./pages/StudentFeeAccountsPage').then((m) => ({ default: m.StudentFeeAccountsPage })));
const PaymentProcessingPage = React.lazy(() => import('./pages/PaymentProcessingPage').then((m) => ({ default: m.PaymentProcessingPage })));
const ScholarshipsDiscountsPage = React.lazy(() => import('./pages/ScholarshipsDiscountsPage').then((m) => ({ default: m.ScholarshipsDiscountsPage })));
const BudgetManagementPage = React.lazy(() => import('./pages/BudgetManagementPage').then((m) => ({ default: m.BudgetManagementPage })));
const IncomeExpenditurePage = React.lazy(() => import('./pages/IncomeExpenditurePage').then((m) => ({ default: m.IncomeExpenditurePage })));
const FinancialReportingPage = React.lazy(() => import('./pages/FinancialReportingPage').then((m) => ({ default: m.FinancialReportingPage })));
const FinancialDashboardsPage = React.lazy(() => import('./pages/FinancialDashboardsPage').then((m) => ({ default: m.FinancialDashboardsPage })));
const PaymentRemindersPage = React.lazy(() => import('./pages/PaymentRemindersPage').then((m) => ({ default: m.PaymentRemindersPage })));
const AcademicsHubPage = React.lazy(() => import('./pages/AcademicsHubPage').then((m) => ({ default: m.AcademicsHubPage })));
const AcademicStructurePage = React.lazy(() => import('./pages/AcademicStructurePage').then((m) => ({ default: m.AcademicStructurePage })));
const SubjectManagementPage = React.lazy(() => import('./pages/SubjectManagementPage').then((m) => ({ default: m.SubjectManagementPage })));
const TimetableEnginePage = React.lazy(() => import('./pages/TimetableEnginePage').then((m) => ({ default: m.TimetableEnginePage })));
const LessonPlannerPage = React.lazy(() => import('./pages/LessonPlannerPage').then((m) => ({ default: m.LessonPlannerPage })));
const HomeworkAssignmentsPage = React.lazy(() => import('./pages/HomeworkAssignmentsPage').then((m) => ({ default: m.HomeworkAssignmentsPage })));
const AssessmentExamsPage = React.lazy(() => import('./pages/AssessmentExamsPage').then((m) => ({ default: m.AssessmentExamsPage })));
const TeacherGradebookPage = React.lazy(() => import('./pages/TeacherGradebookPage').then((m) => ({ default: m.TeacherGradebookPage })));
const ReportCardEnginePage = React.lazy(() => import('./pages/ReportCardEnginePage').then((m) => ({ default: m.ReportCardEnginePage })));
const AcademicAnalyticsPage = React.lazy(() => import('./pages/AcademicAnalyticsPage').then((m) => ({ default: m.AcademicAnalyticsPage })));
const CertificatesTranscriptsPage = React.lazy(() => import('./pages/CertificatesTranscriptsPage').then((m) => ({ default: m.CertificatesTranscriptsPage })));
const ALevelCombinationsPage = React.lazy(() => import('./pages/ALevelCombinationsPage').then((m) => ({ default: m.ALevelCombinationsPage })));
const ClassListsAndMarkSheetsPage = React.lazy(() => import('./pages/ClassListsAndMarkSheetsPage').then((m) => ({ default: m.ClassListsAndMarkSheetsPage })));
const ReceiptsManagementPage = React.lazy(() => import('./pages/ReceiptsManagementPage').then((m) => ({ default: m.ReceiptsManagementPage })));
const ReportingDesignerPage = React.lazy(() => import('./pages/ReportingDesignerPage').then((m) => ({ default: m.ReportingDesignerPage })));
const ParentPortalPage = React.lazy(() => import('./pages/ParentPortalPage').then((m) => ({ default: m.ParentPortalPage })));
const StudentPortalPage = React.lazy(() => import('./pages/StudentPortalPage').then((m) => ({ default: m.StudentPortalPage })));
const DirectMessagingPage = React.lazy(() => import('./pages/DirectMessagingPage').then((m) => ({ default: m.DirectMessagingPage })));
const SmsEnginePage = React.lazy(() => import('./pages/SmsEnginePage').then((m) => ({ default: m.SmsEnginePage })));
const WhatsAppIntegrationPage = React.lazy(() => import('./pages/WhatsAppIntegrationPage').then((m) => ({ default: m.WhatsAppIntegrationPage })));
const AnnouncementsPage = React.lazy(() => import('./pages/AnnouncementsPage').then((m) => ({ default: m.AnnouncementsPage })));
const SchoolNewsPage = React.lazy(() => import('./pages/SchoolNewsPage').then((m) => ({ default: m.SchoolNewsPage })));
const EventsManagementPage = React.lazy(() => import('./pages/EventsManagementPage').then((m) => ({ default: m.EventsManagementPage })));
const ParentTeacherMeetingsPage = React.lazy(() => import('./pages/ParentTeacherMeetingsPage').then((m) => ({ default: m.ParentTeacherMeetingsPage })));
const DigitalConsentFormsPage = React.lazy(() => import('./pages/DigitalConsentFormsPage').then((m) => ({ default: m.DigitalConsentFormsPage })));
const FeedbackSurveysPage = React.lazy(() => import('./pages/FeedbackSurveysPage').then((m) => ({ default: m.FeedbackSurveysPage })));
const AdminFeedbackCentrePage = React.lazy(() => import('./pages/AdminFeedbackCentrePage').then((m) => ({ default: m.AdminFeedbackCentrePage })));
const SchoolHelpCentrePage = React.lazy(() => import('./pages/SchoolHelpCentrePage').then((m) => ({ default: m.SchoolHelpCentrePage })));
const DigitalCommunityPage = React.lazy(() => import('./pages/DigitalCommunityPage').then((m) => ({ default: m.DigitalCommunityPage })));
const CommunityGroupsPage = React.lazy(() => import('./pages/CommunityGroupsPage').then((m) => ({ default: m.CommunityGroupsPage })));
const EmergencyAlertPage = React.lazy(() => import('./pages/EmergencyAlertPage').then((m) => ({ default: m.EmergencyAlertPage })));
const CommunicationDashboardsPage = React.lazy(() => import('./pages/CommunicationDashboardsPage').then((m) => ({ default: m.CommunicationDashboardsPage })));
const CommunicationAnalyticsPage = React.lazy(() => import('./pages/CommunicationAnalyticsPage').then((m) => ({ default: m.CommunicationAnalyticsPage })));
const SafeguardingCentrePage = React.lazy(() => import('./pages/SafeguardingCentrePage').then((m) => ({ default: m.SafeguardingCentrePage })));
const StudentWelfarePage = React.lazy(() => import('./pages/StudentWelfarePage').then((m) => ({ default: m.StudentWelfarePage })));
const BehaviourDisciplinePage = React.lazy(() => import('./pages/BehaviourDisciplinePage').then((m) => ({ default: m.BehaviourDisciplinePage })));
const CounsellingServicesPage = React.lazy(() => import('./pages/CounsellingServicesPage').then((m) => ({ default: m.CounsellingServicesPage })));
const SchoolHealthCentrePage = React.lazy(() => import('./pages/SchoolHealthCentrePage').then((m) => ({ default: m.SchoolHealthCentrePage })));
const IncidentManagementPage = React.lazy(() => import('./pages/IncidentManagementPage').then((m) => ({ default: m.IncidentManagementPage })));
const StaffHrManagementPage = React.lazy(() => import('./pages/StaffHrManagementPage').then((m) => ({ default: m.StaffHrManagementPage })));
const StaffLeaveManagementPage = React.lazy(() => import('./pages/StaffLeaveManagementPage').then((m) => ({ default: m.StaffLeaveManagementPage })));
const StaffPerformanceAppraisalPage = React.lazy(() => import('./pages/StaffPerformanceAppraisalPage').then((m) => ({ default: m.StaffPerformanceAppraisalPage })));
const StaffCpdPage = React.lazy(() => import('./pages/StaffCpdPage').then((m) => ({ default: m.StaffCpdPage })));
const AssetManagementPage = React.lazy(() => import('./pages/AssetManagementPage').then((m) => ({ default: m.AssetManagementPage })));
const InventoryManagementPage = React.lazy(() => import('./pages/InventoryManagementPage').then((m) => ({ default: m.InventoryManagementPage })));
const PolicyDocumentCentrePage = React.lazy(() => import('./pages/PolicyDocumentCentrePage').then((m) => ({ default: m.PolicyDocumentCentrePage })));
const SchoolAdministrationPage = React.lazy(() => import('./pages/SchoolAdministrationPage').then((m) => ({ default: m.SchoolAdministrationPage })));
const ComplianceAuditPage = React.lazy(() => import('./pages/ComplianceAuditPage').then((m) => ({ default: m.ComplianceAuditPage })));
const AdministrationDashboardsPage = React.lazy(() => import('./pages/AdministrationDashboardsPage').then((m) => ({ default: m.AdministrationDashboardsPage })));
const SchoolIntelligenceHubPage = React.lazy(() => import('./pages/SchoolIntelligenceHubPage').then((m) => ({ default: m.SchoolIntelligenceHubPage })));
const ExecutiveGrowthCockpitPage = React.lazy(() => import('./pages/ExecutiveGrowthCockpitPage').then((m) => ({ default: m.ExecutiveGrowthCockpitPage })));
const AiAssistantPage = React.lazy(() => import('./pages/AiAssistantPage').then((m) => ({ default: m.AiAssistantPage })));
const StudentSuccessIntelligencePage = React.lazy(() => import('./pages/StudentSuccessIntelligencePage').then((m) => ({ default: m.StudentSuccessIntelligencePage })));
const TeacherIntelligencePage = React.lazy(() => import('./pages/TeacherIntelligencePage').then((m) => ({ default: m.TeacherIntelligencePage })));
const FinancialIntelligencePage = React.lazy(() => import('./pages/FinancialIntelligencePage').then((m) => ({ default: m.FinancialIntelligencePage })));
const SchoolPerformanceAnalyticsPage = React.lazy(() => import('./pages/SchoolPerformanceAnalyticsPage').then((m) => ({ default: m.SchoolPerformanceAnalyticsPage })));
const SchoolImprovementTrackerPage = React.lazy(() => import('./pages/SchoolImprovementTrackerPage').then((m) => ({ default: m.SchoolImprovementTrackerPage })));
const BoardReportingCentrePage = React.lazy(() => import('./pages/BoardReportingCentrePage').then((m) => ({ default: m.BoardReportingCentrePage })));
const KnowledgeCentrePage = React.lazy(() => import('./pages/KnowledgeCentrePage').then((m) => ({ default: m.KnowledgeCentrePage })));
const UserGuidePage = React.lazy(() => import('./pages/UserGuidePage').then((m) => ({ default: m.UserGuidePage })));
const AiGovernancePage = React.lazy(() => import('./pages/AiGovernancePage').then((m) => ({ default: m.AiGovernancePage })));

// Vision 9 Imports
const V9PublicEngagementHubPage = React.lazy(() => import('./pages/v9/V9PublicEngagementHubPage').then((m) => ({ default: m.V9PublicEngagementHubPage })));
const StudentVoicePage = React.lazy(() => import('./pages/v9/StudentVoicePage').then((m) => ({ default: m.StudentVoicePage })));
const StudentPortfolioPage = React.lazy(() => import('./pages/v9/StudentPortfolioPage').then((m) => ({ default: m.StudentPortfolioPage })));
const InnovationHubPage = React.lazy(() => import('./pages/v9/InnovationHubPage').then((m) => ({ default: m.InnovationHubPage })));
const SchoolClubsPage = React.lazy(() => import('./pages/v9/SchoolClubsPage').then((m) => ({ default: m.SchoolClubsPage })));
const StudentMarketplacePage = React.lazy(() => import('./pages/v9/StudentMarketplacePage').then((m) => ({ default: m.StudentMarketplacePage })));
const PublicWebsiteManagerPage = React.lazy(() => import('./pages/v9/PublicWebsiteManagerPage').then((m) => ({ default: m.PublicWebsiteManagerPage })));
const NewsMediaCentrePage = React.lazy(() => import('./pages/v9/NewsMediaCentrePage').then((m) => ({ default: m.NewsMediaCentrePage })));
const SchoolGalleryPage = React.lazy(() => import('./pages/v9/SchoolGalleryPage').then((m) => ({ default: m.SchoolGalleryPage })));
const AlumniNetworkPage = React.lazy(() => import('./pages/v9/AlumniNetworkPage').then((m) => ({ default: m.AlumniNetworkPage })));
const PartnershipsPage = React.lazy(() => import('./pages/v9/PartnershipsPage').then((m) => ({ default: m.PartnershipsPage })));
const CommunityEngagementPage = React.lazy(() => import('./pages/v9/CommunityEngagementPage').then((m) => ({ default: m.CommunityEngagementPage })));
const DonationsFundraisingPage = React.lazy(() => import('./pages/v9/DonationsFundraisingPage').then((m) => ({ default: m.DonationsFundraisingPage })));
const BrandManagementPage = React.lazy(() => import('./pages/v9/BrandManagementPage').then((m) => ({ default: m.BrandManagementPage })));
const RecognitionAwardsPage = React.lazy(() => import('./pages/v9/RecognitionAwardsPage').then((m) => ({ default: m.RecognitionAwardsPage })));
const PublicAnalyticsPage = React.lazy(() => import('./pages/v9/PublicAnalyticsPage').then((m) => ({ default: m.PublicAnalyticsPage })));
const Vision11StudentInnovationHubPage = React.lazy(() => import('./pages/v11/Vision11StudentInnovationHubPage').then((m) => ({ default: m.Vision11StudentInnovationHubPage })));
const SchoolSoulConnectPage = React.lazy(() => import('./pages/v13/SchoolSoulConnectPage').then((m) => ({ default: m.SchoolSoulConnectPage })));
const EnterpriseCommunicationSuitePage = React.lazy(() => import('./pages/v14/EnterpriseCommunicationSuitePage').then((m) => ({ default: m.EnterpriseCommunicationSuitePage })));
const EnterpriseLicenseManagementPage = React.lazy(() => import('./pages/v15/EnterpriseLicenseManagementPage').then((m) => ({ default: m.EnterpriseLicenseManagementPage })));
const MarketReadinessLaunchPage = React.lazy(() => import('./pages/v16/MarketReadinessLaunchPage').then((m) => ({ default: m.MarketReadinessLaunchPage })));
const MobileLicenseIntegrationPage = React.lazy(() => import('./pages/v18/MobileLicenseIntegrationPage').then((m) => ({ default: m.MobileLicenseIntegrationPage })));
const DeploymentCustomerSuccessPage = React.lazy(() => import('./pages/v19/DeploymentCustomerSuccessPage').then((m) => ({ default: m.DeploymentCustomerSuccessPage })));
const VinexsahControlCenterPage = React.lazy(() => import('./pages/v20/VinexsahControlCenterPage').then((m) => ({ default: m.VinexsahControlCenterPage })));
const FinalProductionReleasePage = React.lazy(() => import('./pages/v21/FinalProductionReleasePage').then((m) => ({ default: m.FinalProductionReleasePage })));
const LegacyQuarantineReconciliationPage = React.lazy(() => import('./pages/admin/LegacyQuarantineReconciliationPage').then((m) => ({ default: m.LegacyQuarantineReconciliationPage })));
const V40StagingPilotReadinessPage = React.lazy(() => import('./pages/admin/V40StagingPilotReadinessPage').then((m) => ({ default: m.V40StagingPilotReadinessPage })));
const UnifiedSubscriptionPage = React.lazy(() => import('./pages/subscription/UnifiedSubscriptionPage').then((m) => ({ default: m.UnifiedSubscriptionPage })));
const SchoolCommercialValueCenterPage = React.lazy(() => import('./pages/subscription/SchoolCommercialValueCenterPage').then((m) => ({ default: m.SchoolCommercialValueCenterPage })));
const UnifiedEducationOSPage = React.lazy(() => import('./pages/v23/UnifiedEducationOSPage').then((m) => ({ default: m.UnifiedEducationOSPage })));
const FinalPreDeploymentPilotPage = React.lazy(() => import('./pages/v24/FinalPreDeploymentPilotPage').then((m) => ({ default: m.FinalPreDeploymentPilotPage })));
const SchoolSoulLearnGuardPage = React.lazy(() => import('./pages/v25/SchoolSoulLearnGuardPage').then((m) => ({ default: m.SchoolSoulLearnGuardPage })));
const FinalSystemIntegrityHardeningPage = React.lazy(() => import('./pages/v26/FinalSystemIntegrityHardeningPage').then((m) => ({ default: m.FinalSystemIntegrityHardeningPage })));
const PilotReleaseCenterPage = React.lazy(() => import('./pages/pilot/PilotReleaseCenterPage').then((m) => ({ default: m.PilotReleaseCenterPage })));
const RealWorldActivationPage = React.lazy(() => import('./pages/pilot/RealWorldActivationPage').then((m) => ({ default: m.RealWorldActivationPage })));
const PesapalCallbackPage = React.lazy(() => import('./pages/billing/PesapalCallbackPage').then((m) => ({ default: m.PesapalCallbackPage })));
const LiveLearningPage = React.lazy(() => import('./pages/LiveLearningPage').then((m) => ({ default: m.LiveLearningPage })));
const OpportunityHubPage = React.lazy(() => import('./pages/opportunity/OpportunityHubPage').then((m) => ({ default: m.OpportunityHubPage })));
const SchoolSponsorshipPage = React.lazy(() => import('./pages/sponsorship/SchoolSponsorshipPage').then((m) => ({ default: m.SchoolSponsorshipPage })));
const GlobalEducationFrameworkPage = React.lazy(() => import('./pages/GlobalEducationFrameworkPage').then((m) => ({ default: m.GlobalEducationFrameworkPage })));
const ProcurementSuppliersPage = React.lazy(() => import('./pages/v15/ProcurementSuppliersPage').then((m) => ({ default: m.ProcurementSuppliersPage })));
const FacilitiesMaintenancePage = React.lazy(() => import('./pages/v15/FacilitiesMaintenancePage').then((m) => ({ default: m.FacilitiesMaintenancePage })));
const ServiceDeskPage = React.lazy(() => import('./pages/v15/ServiceDeskPage').then((m) => ({ default: m.ServiceDeskPage })));
const GovernanceRiskPage = React.lazy(() => import('./pages/v15/GovernanceRiskPage').then((m) => ({ default: m.GovernanceRiskPage })));
const EcosystemIntegrationsPage = React.lazy(() => import('./pages/v15/EcosystemIntegrationsPage').then((m) => ({ default: m.EcosystemIntegrationsPage })));
const CurriculumIntelligencePage = React.lazy(() => import('./pages/CurriculumIntelligencePage').then((m) => ({ default: m.CurriculumIntelligencePage })));
const QuestionBankModerationPage = React.lazy(() => import('./pages/QuestionBankModerationPage').then((m) => ({ default: m.QuestionBankModerationPage })));
const AcademicProgressionResearchPage = React.lazy(() => import('./pages/AcademicProgressionResearchPage').then((m) => ({ default: m.AcademicProgressionResearchPage })));
const GraduationClearancePage = React.lazy(() => import('./pages/GraduationClearancePage').then((m) => ({ default: m.GraduationClearancePage })));
const CredentialVerifyPage = React.lazy(() => import('./pages/CredentialVerifyPage').then((m) => ({ default: m.CredentialVerifyPage })));
const EducationNetworkPage = React.lazy(() => import('./pages/v18Ecosystem/EducationNetworkPage').then((m) => ({ default: m.EducationNetworkPage })));
const GroupHeadquartersPage = React.lazy(() => import('./pages/v18Ecosystem/GroupHeadquartersPage').then((m) => ({ default: m.GroupHeadquartersPage })));
const OpportunitiesExchangePage = React.lazy(() => import('./pages/v18Ecosystem/OpportunitiesExchangePage').then((m) => ({ default: m.OpportunitiesExchangePage })));
const StudentMobilityPage = React.lazy(() => import('./pages/v18Ecosystem/StudentMobilityPage').then((m) => ({ default: m.StudentMobilityPage })));
const AuthorityInteropPage = React.lazy(() => import('./pages/v18Ecosystem/AuthorityInteropPage').then((m) => ({ default: m.AuthorityInteropPage })));
const EcosystemBenchmarkingPage = React.lazy(() => import('./pages/v18Ecosystem/EcosystemBenchmarkingPage').then((m) => ({ default: m.EcosystemBenchmarkingPage })));
const GlobalCountryConfigPage = React.lazy(() => import('./pages/v19Global/GlobalCountryConfigPage').then((m) => ({ default: m.GlobalCountryConfigPage })));
const QualificationMappingPage = React.lazy(() => import('./pages/v19Global/QualificationMappingPage').then((m) => ({ default: m.QualificationMappingPage })));
const InstitutionVerificationPage = React.lazy(() => import('./pages/v19Global/InstitutionVerificationPage').then((m) => ({ default: m.InstitutionVerificationPage })));
const GlobalFinanceConfigPage = React.lazy(() => import('./pages/v19Global/GlobalFinanceConfigPage').then((m) => ({ default: m.GlobalFinanceConfigPage })));

import { InactivityLockModal } from './components/common/InactivityLockModal';
import { NavigationDebugOverlay } from './components/common/NavigationDebugOverlay';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { RouteAccessDenied } from './components/common/RouteAccessDenied';
import { checkRouteAccess } from './security/accessControl';
import { DemoModeProvider, useDemoMode } from './context/DemoModeContext';
import { DemoControlBar } from './components/demo/DemoControlBar';
import { TrialActivationModal } from './components/demo/TrialActivationModal';
import { InteractiveWorkflowModal } from './components/demo/InteractiveWorkflowModal';

// Master Array of registered views for route validation & navigation sync
export const KNOWN_VIEWS = new Set([
  'dashboard', 'live-learning', 'pesapal-callback', 'real-world-activation', 'commercial-value-center',
  'global-framework', 'country-frameworks', 'curriculum-config', 'emis-export', 'cross-border-transfer',
  'opportunity-hub', 'skills-passport', 'school-missions', 'opportunity-board', 'digital-portfolio', 'achievements-certs', 'school-showcase', 'clubs-mentorship', 'school-impact',
  'sponsorship-bridge', 'sponsor-dashboard', 'school-sponsorship', 'scholarships-grants',
  'v26-final-system-integrity', 'v25-learnguard', 'v24-final-pre-deployment-pilot', 'v23-unified-education-os', 'unified-subscription', 'v21-final-production-release', 'v37-quarantine-reconciliation', 'v40-staging-pilot-readiness', 'v20-vinexsah-control-center', 'v19-deployment-success', 'v18-mobile-license-integration', 'v16-market-readiness', 'pilot-release-center', 'v15-license-management', 'v14-communication-suite', 'v13-connect', 'v11-student-innovation-hub', 'v9-hub', 'v9-student-voice', 'v9-student-portfolio', 'v9-innovation-hub',
  'v9-school-clubs', 'v9-student-marketplace', 'v9-public-website', 'v9-news-media',
  'v9-school-gallery', 'v9-alumni-network', 'v9-partnerships', 'v9-community-engagement',
  'v9-donations-fundraising', 'v9-brand-management', 'v9-recognition-awards', 'v9-public-analytics',
  'v8-intelligence-hub', 'executive-cockpit', 'ai-assistant', 'student-intelligence',
  'teacher-intelligence', 'financial-intelligence', 'performance-analytics', 'improvement-tracker',
  'board-reporting', 'knowledge-centre', 'user-guide', 'ai-governance', 'safeguarding-centre', 'student-welfare',
  'behaviour-discipline', 'counselling-services', 'school-health-centre', 'incident-management',
  'staff-hr', 'staff-leave', 'staff-appraisals', 'staff-cpd', 'asset-management',
  'inventory-management', 'policy-centre', 'school-regulations', 'school-administration', 'compliance-audit',
  'administration-dashboards', 'parent-portal', 'student-portal', 'direct-messaging', 'sms-engine',
  'whatsapp-integration', 'announcements', 'school-news', 'events-management', 'ptm-meetings',
  'consent-forms', 'feedback-surveys', 'help-centre', 'digital-community', 'community-groups', 'emergency-alerts',
  'communication-dashboards', 'communication-analytics', 'academics-hub', 'academic-structure',
  'subject-management', 'timetable-engine', 'lesson-planner', 'homework-assignments',
  'assessment-exams', 'teacher-gradebook', 'class-lists-mark-sheets', 'report-cards', 'academic-analytics',
  'certificates-transcripts', 'a-level-combinations', 'finance-hub', 'fee-structures', 'student-fee-accounts',
  'payment-processing', 'receipts-management', 'scholarships-discounts', 'budget-management', 'income-expenditure',
  'financial-reports', 'financial-dashboards', 'payment-reminders', 'report-designer', 'daily-operations',
  'student-attendance', 'staff-attendance-leave', 'daily-register', 'visitor-management',
  'attendance-analytics', 'academic-calendar', 'admissions', 'students', 'student-detail',
  'users', 'roles', 'audit', 'settings', 'settings-sector', 'backup', 'health', 'profile', 'admin-feedback', 'feedback-centre',
  'procurement-suppliers', 'facilities-maintenance', 'service-desk', 'governance-risk', 'partnerships-ecosystem', 'integrations-api',
  'curriculum-intelligence', 'question-bank-moderation', 'progression-research', 'graduation-clearance', 'credential-verify',
  'education-network', 'group-headquarters', 'opportunities-exchange', 'student-mobility', 'authority-interop', 'ecosystem-benchmarking',
  'global-country-config', 'qualification-mapping', 'institution-verification', 'global-finance'
]);

const AppContent: React.FC = () => {
  const { isSetupComplete, isAuthenticated, isLocked, lockSession, loading, user, activeRole, schoolProfile, hasPermission } = useAuth();
  const {
    isDemoMode,
    isTrialModalOpen,
    closeTrialModal,
    isWorkflowModalOpen,
    closeWorkflowModal,
    activeWorkflowId,
  } = useDemoMode();
  
  // Persistent Navigation State (Synced with Hash & SessionStorage)
  const [currentView, setCurrentViewState] = useState<string>(() => {
    const hash = window.location.hash.replace(/^#\/?/, '');
    if (hash && KNOWN_VIEWS.has(hash)) return hash;
    const stored = sessionStorage.getItem('schoolsoul_current_view');
    if (stored && KNOWN_VIEWS.has(stored)) return stored;
    return 'dashboard';
  });

  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  const setCurrentView = (view: string) => {
    setCurrentViewState(view);
    sessionStorage.setItem('schoolsoul_current_view', view);
    if (window.location.hash !== `#${view}`) {
      window.history.pushState(null, '', `#${view}`);
    }
  };

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace(/^#\/?/, '');
      if (hash && KNOWN_VIEWS.has(hash)) {
        setCurrentViewState(hash);
        sessionStorage.setItem('schoolsoul_current_view', hash);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('popstate', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('popstate', handleHashChange);
    };
  }, []);

  const handleSelectStudent = (studentId: string) => {
    setSelectedStudentId(studentId);
    setCurrentView('student-detail');
  };

  // Inactivity Detection Timer (15 Minutes)
  useEffect(() => {
    if (!isAuthenticated || isLocked) return;

    let timeoutId: NodeJS.Timeout;
    const INACTIVITY_MS = 15 * 60 * 1000; // 15 mins

    const resetTimer = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        lockSession();
      }, INACTIVITY_MS);
    };

    // Listen to user interaction events
    window.addEventListener('mousemove', resetTimer);
    window.addEventListener('keydown', resetTimer);
    window.addEventListener('click', resetTimer);
    window.addEventListener('touchstart', resetTimer);

    resetTimer();

    return () => {
      clearTimeout(timeoutId);
      window.removeEventListener('mousemove', resetTimer);
      window.removeEventListener('keydown', resetTimer);
      window.removeEventListener('click', resetTimer);
      window.removeEventListener('touchstart', resetTimer);
    };
  }, [isAuthenticated, isLocked, lockSession]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-sm font-semibold tracking-wider text-slate-300">
          Loading SchoolSoul Operating System...
        </p>
      </div>
    );
  }

  // 0. Pesapal Callback Direct Route Check
  const isPesapalCallbackUrl = window.location.pathname.startsWith('/billing/pesapal') || 
                               window.location.search.includes('OrderTrackingId') ||
                               window.location.hash.includes('pesapal-callback');
  if (isPesapalCallbackUrl) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-slate-950 flex items-center justify-center"><div className="w-10 h-10 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>}>
        <PesapalCallbackPage />
      </Suspense>
    );
  }

  // 1. Unauthenticated Visitor Routing: Public Credential Verify or Auth Gateway
  if (!isAuthenticated) {
    if (window.location.hash === '#credential-verify' || window.location.hash.startsWith('#/verify')) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-8">
          <Suspense fallback={<div className="min-h-[40vh] flex items-center justify-center"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>}>
            <CredentialVerifyPage />
          </Suspense>
        </div>
      );
    }
    if (!isSetupComplete && window.location.hash === '#setup') {
      return <SchoolSetupWizard />;
    }
    return <Login />;
  }

  // 2. Authenticated but Setup Incomplete (e.g. freshly installed school system)
  if (!isSetupComplete) {
    return <SchoolSetupWizard />;
  }

  // 3. Main Operational App Layout
  const routeAccess = checkRouteAccess(user, activeRole, currentView, hasPermission, undefined, schoolProfile);

  return (
    <NavigationProvider activeView={currentView} onNavigate={setCurrentView}>
      <AppLayout activeView={currentView} onNavigate={setCurrentView} onViewChange={setCurrentView}>
        <ErrorBoundary>
          {!routeAccess.allowed ? (
            <RouteAccessDenied
              attemptedView={currentView}
              onNavigate={setCurrentView}
              customReason={routeAccess.reason}
            />
          ) : (
            <Suspense fallback={
              <div className="min-h-[40vh] flex flex-col items-center justify-center gap-3 p-8">
                <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
                <p className="text-xs font-medium tracking-wider text-slate-400">Loading module...</p>
              </div>
            }>
              {currentView === 'dashboard' && <Dashboard onNavigate={setCurrentView} />}

              {/* SchoolSoul Live Learning & Virtual Classroom Suite */}
              {currentView === 'live-learning' && <LiveLearningPage />}

              {/* SchoolSoul Pesapal Payment Verification Route */}
              {currentView === 'pesapal-callback' && <PesapalCallbackPage />}

              {/* SchoolSoul Real-World Ecosystem Activation Center */}
              {currentView === 'real-world-activation' && <RealWorldActivationPage />}

              {/* SchoolSoul Opportunity, Achievement, Skills & Innovation Engine */}
              {currentView === 'opportunity-hub' && <OpportunityHubPage initialTab="passport" onNavigate={setCurrentView} />}
              {currentView === 'skills-passport' && <OpportunityHubPage initialTab="passport" onNavigate={setCurrentView} />}
              {currentView === 'school-missions' && <OpportunityHubPage initialTab="missions" onNavigate={setCurrentView} />}
              {currentView === 'opportunity-board' && <OpportunityHubPage initialTab="board" onNavigate={setCurrentView} />}
              {currentView === 'digital-portfolio' && <OpportunityHubPage initialTab="portfolio" onNavigate={setCurrentView} />}
              {currentView === 'achievements-certs' && <OpportunityHubPage initialTab="achievements" onNavigate={setCurrentView} />}
              {currentView === 'school-showcase' && <OpportunityHubPage initialTab="showcase" onNavigate={setCurrentView} />}
              {currentView === 'clubs-mentorship' && <OpportunityHubPage initialTab="clubs" onNavigate={setCurrentView} />}
              {currentView === 'school-impact' && <OpportunityHubPage initialTab="impact" onNavigate={setCurrentView} />}

              {/* SchoolSoul Sponsorship & Student Opportunity Bridge */}
              {currentView === 'sponsorship-bridge' && (
                <SchoolSponsorshipPage
                  currentUserId={user?.id}
                  currentUserName={user?.fullName}
                  currentUserRole={activeRole as any}
                />
              )}
              {currentView === 'sponsor-dashboard' && (
                <SchoolSponsorshipPage
                  currentUserId={user?.id}
                  currentUserName={user?.fullName}
                  currentUserRole={activeRole as any}
                />
              )}
              {currentView === 'school-sponsorship' && (
                <SchoolSponsorshipPage
                  currentUserId={user?.id}
                  currentUserName={user?.fullName}
                  currentUserRole={activeRole as any}
                />
              )}
              {currentView === 'scholarships-grants' && (
                <SchoolSponsorshipPage
                  currentUserId={user?.id}
                  currentUserName={user?.fullName}
                  currentUserRole={activeRole as any}
                />
              )}

              {/* SchoolSoul Global Education Framework: Multi-Country & Multi-Curriculum Core */}
              {(currentView === 'global-framework' ||
                currentView === 'country-frameworks' ||
                currentView === 'curriculum-config' ||
                currentView === 'emis-export' ||
                currentView === 'cross-border-transfer') && (
                <GlobalEducationFrameworkPage onNavigate={setCurrentView} />
              )}

              {/* SchoolSoul OS Master System Integrity & Hardening Audit Console */}
              {currentView === 'v26-final-system-integrity' && <FinalSystemIntegrityHardeningPage />}

              {/* SchoolSoul LearnGuard: Controlled Student Phone & Digital Learning System */}
              {currentView === 'v25-learnguard' && <SchoolSoulLearnGuardPage />}

          {/* SchoolSoul OS Master Pre-Deployment Certification & Pilot Center */}
          {currentView === 'v24-final-pre-deployment-pilot' && <FinalPreDeploymentPilotPage />}

          {/* SchoolSoul Vision 23: Unified Education OS, Student-Based Subscription & Feedback Platform */}
          {currentView === 'v23-unified-education-os' && <UnifiedEducationOSPage />}

          {/* Vision 21: Final Production Hardening & Release Certification */}
          {currentView === 'v21-final-production-release' && <FinalProductionReleasePage />}
          {currentView === 'v37-quarantine-reconciliation' && <LegacyQuarantineReconciliationPage />}
          {currentView === 'v40-staging-pilot-readiness' && <V40StagingPilotReadinessPage />}

          {/* SchoolSoul Commercial Operating System & Recurring Value Center */}
          {currentView === 'commercial-value-center' && <SchoolCommercialValueCenterPage onNavigate={setCurrentView} />}

          {/* SchoolSoul Unified Monthly Subscription System */}
          {currentView === 'unified-subscription' && <UnifiedSubscriptionPage />}

          {/* Vision 20: VINEXSAH Control Center (VCC) Enterprise Console */}
          {currentView === 'v20-vinexsah-control-center' && <VinexsahControlCenterPage />}

          {/* Vision 19: Deployment, Support & Customer Success Platform */}
          {currentView === 'v19-deployment-success' && <DeploymentCustomerSuccessPage />}

          {/* Vision 18: Mobile License Manager & OS Integration */}
          {currentView === 'v18-mobile-license-integration' && <MobileLicenseIntegrationPage />}

          {/* Vision 16: Market Readiness, Product Validation & Launch Hardening */}
          {currentView === 'v16-market-readiness' && <MarketReadinessLaunchPage />}

          {/* Pilot Release Center: Hardening, Installer & Certification */}
          {currentView === 'pilot-release-center' && <PilotReleaseCenterPage />}

          {/* Vision 15: Enterprise License Management & Activation Platform */}
          {currentView === 'v15-license-management' && <EnterpriseLicenseManagementPage />}

          {/* Vision 14: Enterprise Communication, Collaboration & Mail Merge Suite */}
          {currentView === 'v14-communication-suite' && <EnterpriseCommunicationSuitePage />}

          {/* Vision 13: Enterprise LAN & Multi-Computer Collaboration */}
          {currentView === 'v13-connect' && <SchoolSoulConnectPage />}

          {/* Vision 11: Student Innovation Hub & Marketplace */}
          {currentView === 'v11-student-innovation-hub' && <Vision11StudentInnovationHubPage />}

        {/* Vision 9: Student Voice, Innovation Hub, Marketplace, Alumni & Public Engagement */}
        {currentView === 'v9-hub' && <V9PublicEngagementHubPage onNavigate={setCurrentView} />}
        {currentView === 'v9-student-voice' && <StudentVoicePage />}
        {currentView === 'v9-student-portfolio' && <StudentPortfolioPage />}
        {currentView === 'v9-innovation-hub' && <InnovationHubPage />}
        {currentView === 'v9-school-clubs' && <SchoolClubsPage />}
        {currentView === 'v9-student-marketplace' && <StudentMarketplacePage onNavigate={setCurrentView} />}
        {currentView === 'v9-public-website' && <PublicWebsiteManagerPage />}
        {currentView === 'v9-news-media' && <NewsMediaCentrePage />}
        {currentView === 'v9-school-gallery' && <SchoolGalleryPage />}
        {currentView === 'v9-alumni-network' && <AlumniNetworkPage />}
        {currentView === 'v9-partnerships' && <PartnershipsPage />}
        {currentView === 'v9-community-engagement' && <CommunityEngagementPage />}
        {currentView === 'v9-donations-fundraising' && <DonationsFundraisingPage />}
        {currentView === 'v9-brand-management' && <BrandManagementPage />}
        {currentView === 'v9-recognition-awards' && <RecognitionAwardsPage />}
        {currentView === 'v9-public-analytics' && <PublicAnalyticsPage />}

        {/* Vision 8: School Intelligence, Growth Cockpit, AI Assistant & Advanced Analytics */}
        {currentView === 'v8-intelligence-hub' && <SchoolIntelligenceHubPage onNavigate={setCurrentView} />}
        {currentView === 'executive-cockpit' && <ExecutiveGrowthCockpitPage onNavigate={setCurrentView} />}
        {currentView === 'ai-assistant' && <AiAssistantPage />}
        {currentView === 'student-intelligence' && <StudentSuccessIntelligencePage />}
        {currentView === 'teacher-intelligence' && <TeacherIntelligencePage />}
        {currentView === 'financial-intelligence' && <FinancialIntelligencePage />}
        {currentView === 'performance-analytics' && <SchoolPerformanceAnalyticsPage />}
        {currentView === 'improvement-tracker' && <SchoolImprovementTrackerPage />}
        {currentView === 'board-reporting' && <BoardReportingCentrePage />}
        {currentView === 'knowledge-centre' && <KnowledgeCentrePage />}
        {currentView === 'user-guide' && <UserGuidePage />}
        {currentView === 'ai-governance' && <AiGovernancePage />}

        {/* Vision 7: Safeguarding, Student Welfare, HR & School Administration */}
        {currentView === 'safeguarding-centre' && <SafeguardingCentrePage />}
        {currentView === 'student-welfare' && <StudentWelfarePage />}
        {currentView === 'behaviour-discipline' && <BehaviourDisciplinePage />}
        {currentView === 'counselling-services' && <CounsellingServicesPage />}
        {currentView === 'school-health-centre' && <SchoolHealthCentrePage />}
        {currentView === 'incident-management' && <IncidentManagementPage />}
        {currentView === 'staff-hr' && <StaffHrManagementPage />}
        {currentView === 'staff-leave' && <StaffLeaveManagementPage />}
        {currentView === 'staff-appraisals' && <StaffPerformanceAppraisalPage />}
        {currentView === 'staff-cpd' && <StaffCpdPage />}
        {currentView === 'asset-management' && <AssetManagementPage />}
        {currentView === 'inventory-management' && <InventoryManagementPage />}
        {(currentView === 'policy-centre' || currentView === 'school-regulations') && <PolicyDocumentCentrePage />}
        {currentView === 'school-administration' && <SchoolAdministrationPage />}
        {currentView === 'compliance-audit' && <ComplianceAuditPage />}
        {currentView === 'administration-dashboards' && <AdministrationDashboardsPage onNavigate={setCurrentView} />}

        {/* Vision 6: Parent Communication & Engagement */}
        {currentView === 'parent-portal' && <ParentPortalPage />}
        {currentView === 'student-portal' && <StudentPortalPage />}
        {currentView === 'direct-messaging' && <DirectMessagingPage />}
        {currentView === 'sms-engine' && <SmsEnginePage />}
        {currentView === 'whatsapp-integration' && <WhatsAppIntegrationPage />}
        {currentView === 'announcements' && <AnnouncementsPage />}
        {currentView === 'school-news' && <SchoolNewsPage />}
        {currentView === 'events-management' && <EventsManagementPage />}
        {currentView === 'ptm-meetings' && <ParentTeacherMeetingsPage />}
        {currentView === 'consent-forms' && <DigitalConsentFormsPage />}
        {currentView === 'feedback-surveys' && <FeedbackSurveysPage />}
        {currentView === 'help-centre' && <SchoolHelpCentrePage />}
        {currentView === 'digital-community' && <DigitalCommunityPage currentUser={user || undefined} />}
        {currentView === 'community-groups' && <CommunityGroupsPage />}
        {currentView === 'emergency-alerts' && <EmergencyAlertPage />}
        {currentView === 'communication-dashboards' && <CommunicationDashboardsPage onNavigate={setCurrentView} />}
        {currentView === 'communication-analytics' && <CommunicationAnalyticsPage />}

        {/* Vision 5: Academics & Report Cards */}
        {currentView === 'academics-hub' && <AcademicsHubPage onNavigate={setCurrentView} />}
        {currentView === 'academic-structure' && <AcademicStructurePage />}
        {currentView === 'subject-management' && <SubjectManagementPage />}
        {currentView === 'a-level-combinations' && <ALevelCombinationsPage />}
        {currentView === 'timetable-engine' && <TimetableEnginePage />}
        {currentView === 'lesson-planner' && <LessonPlannerPage />}
        {currentView === 'homework-assignments' && <HomeworkAssignmentsPage />}
        {currentView === 'assessment-exams' && <AssessmentExamsPage />}
        {currentView === 'teacher-gradebook' && <TeacherGradebookPage />}
        {currentView === 'class-lists-mark-sheets' && <ClassListsAndMarkSheetsPage />}
        {currentView === 'report-cards' && <ReportCardEnginePage />}
        {currentView === 'academic-analytics' && <AcademicAnalyticsPage onNavigate={setCurrentView} />}
        {currentView === 'certificates-transcripts' && <CertificatesTranscriptsPage />}
        {currentView === 'finance-hub' && <FinanceOperationsHubPage onNavigate={setCurrentView} />}
        {currentView === 'fee-structures' && <FeeStructureManagementPage />}
        {currentView === 'student-fee-accounts' && <StudentFeeAccountsPage />}
        {currentView === 'payment-processing' && <PaymentProcessingPage />}
        {currentView === 'receipts-management' && <ReceiptsManagementPage />}
        {currentView === 'scholarships-discounts' && <ScholarshipsDiscountsPage />}
        {currentView === 'budget-management' && <BudgetManagementPage />}
        {currentView === 'income-expenditure' && <IncomeExpenditurePage />}
        {currentView === 'financial-reports' && <FinancialReportingPage />}
        {currentView === 'financial-dashboards' && <FinancialDashboardsPage onNavigate={setCurrentView} />}
        {currentView === 'payment-reminders' && <PaymentRemindersPage />}
        {currentView === 'report-designer' && <ReportingDesignerPage />}
        {currentView === 'daily-operations' && <DailyOperationsCentrePage onNavigate={setCurrentView} />}
        {currentView === 'student-attendance' && <StudentAttendancePage />}
        {currentView === 'staff-attendance-leave' && <StaffAttendanceAndLeavePage />}
        {currentView === 'daily-register' && <DailySchoolRegisterPage />}
        {currentView === 'visitor-management' && <VisitorManagementPage />}
        {currentView === 'attendance-analytics' && <AttendanceAnalyticsPage onNavigate={setCurrentView} />}
        {currentView === 'academic-calendar' && <AcademicCalendarPage />}
        {currentView === 'admissions' && <AdmissionsPage onNavigateToStudent={handleSelectStudent} />}
        {currentView === 'students' && <StudentPassportListPage onSelectStudent={handleSelectStudent} />}
        {currentView === 'student-detail' && (
          selectedStudentId ? (
            <StudentPassportDetailPage
              studentId={selectedStudentId}
              onBack={() => setCurrentView('students')}
            />
          ) : (
            <StudentPassportListPage onSelectStudent={handleSelectStudent} />
          )
        )}
        {currentView === 'users' && <UserManagement />}
        {currentView === 'roles' && <RolesAndPermissions />}
        {currentView === 'audit' && <AuditLogs />}
        {currentView === 'settings' && <SchoolSettings />}
        {currentView === 'settings-sector' && <SchoolSettings initialTab="sector" />}
        {currentView === 'backup' && <BackupRestore />}
        {currentView === 'health' && <SystemHealth onNavigate={setCurrentView} />}
        {currentView === 'profile' && <ProfileSettings />}
        {(currentView === 'admin-feedback' || currentView === 'feedback-centre') && <AdminFeedbackCentrePage />}

        {/* V15.0 Enterprise Institutional Operating System Modules */}
        {currentView === 'procurement-suppliers' && <ProcurementSuppliersPage />}
        {currentView === 'facilities-maintenance' && <FacilitiesMaintenancePage />}
        {currentView === 'service-desk' && <ServiceDeskPage />}
        {currentView === 'governance-risk' && <GovernanceRiskPage />}
        {currentView === 'partnerships-ecosystem' && <EcosystemIntegrationsPage initialSection="ecosystem" />}
        {currentView === 'integrations-api' && <EcosystemIntegrationsPage initialSection="integrations" />}

        {/* V16.0 Learning Intelligence, Assessment, Credentials & Alumni Modules */}
        {currentView === 'curriculum-intelligence' && <CurriculumIntelligencePage />}
        {currentView === 'question-bank-moderation' && <QuestionBankModerationPage />}
        {currentView === 'progression-research' && <AcademicProgressionResearchPage />}
        {currentView === 'graduation-clearance' && <GraduationClearancePage onNavigate={setCurrentView} />}
        {currentView === 'credential-verify' && <CredentialVerifyPage />}

        {/* V18.0 Global Education Network, Group Management & National Interoperability Modules */}
        {currentView === 'education-network' && <EducationNetworkPage />}
        {currentView === 'group-headquarters' && <GroupHeadquartersPage />}
        {currentView === 'opportunities-exchange' && <OpportunitiesExchangePage />}
        {currentView === 'student-mobility' && <StudentMobilityPage />}
        {currentView === 'authority-interop' && <AuthorityInteropPage />}
        {currentView === 'ecosystem-benchmarking' && <EcosystemBenchmarkingPage />}

        {/* V19.0 Continental & Global Education Operating Framework Modules */}
        {currentView === 'global-country-config' && <GlobalCountryConfigPage />}
        {currentView === 'qualification-mapping' && <QualificationMappingPage />}
        {currentView === 'institution-verification' && <InstitutionVerificationPage />}
        {currentView === 'global-finance' && <GlobalFinanceConfigPage />}

        {/* Unmapped View Safety Fallback */}
        {!KNOWN_VIEWS.has(currentView) && (
          <div className="p-8 rounded-3xl bg-slate-900 border border-slate-800 text-center space-y-4 max-w-2xl mx-auto my-12 shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/20 text-amber-400 flex items-center justify-center mx-auto text-2xl font-black">
              !
            </div>
            <h2 className="text-xl font-bold text-white">Dashboard Module: "{currentView}"</h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              This module route target is registered in navigation and mapped to the central operations hub.
            </p>
            <button
              onClick={() => setCurrentView('dashboard')}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all shadow-lg shadow-blue-600/30"
            >
              Return to Master Dashboard
            </button>
          </div>
        )}
            </Suspense>
          )}
        </ErrorBoundary>
      </AppLayout>

      {/* Inactivity Security Lock Screen Overlay */}
      <InactivityLockModal />

      {/* Developer Navigation Inspector & Route Debug Overlay */}
      <NavigationDebugOverlay
        currentView={currentView}
        onNavigate={setCurrentView}
        knownViews={KNOWN_VIEWS}
      />

      {/* Demo Experience Floating Control Bar */}
      {isDemoMode && (
        <DemoControlBar
          onGoToRegisterSchool={() => {
            window.location.hash = '#setup';
          }}
          onNavigateToView={setCurrentView}
        />
      )}

      {/* Demo Experience Interactive Guided Workflows */}
      <InteractiveWorkflowModal
        isOpen={isWorkflowModalOpen}
        onClose={closeWorkflowModal}
        initialWorkflow={activeWorkflowId}
        onNavigateToView={setCurrentView}
      />

      {/* 30-Day Free Institutional Trial Activation Modal */}
      <TrialActivationModal
        isOpen={isTrialModalOpen}
        onClose={closeTrialModal}
        onGoToRegisterSchool={() => {
          window.location.hash = '#setup';
        }}
      />
    </NavigationProvider>
  );
};

export default function App() {
  return (
    <ThemeProvider>
      <LocalizationProvider>
        <ToastProvider>
          <AuthProvider>
            <SyncProvider>
              <DemoModeProvider>
                <AppContent />
              </DemoModeProvider>
            </SyncProvider>
          </AuthProvider>
        </ToastProvider>
      </LocalizationProvider>
    </ThemeProvider>
  );
}
