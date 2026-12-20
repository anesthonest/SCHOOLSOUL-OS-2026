import React, { useState, useEffect, useCallback } from 'react';
import {
  FileCheck,
  Search,
  Plus,
  CheckCircle2,
  Download,
  History,
  Archive,
  Send,
  Edit3,
  AlertCircle,
  ShieldCheck,
  X,
  Users,
  Calendar,
  Paperclip,
  ClipboardCheck,
  Clock,
  RotateCcw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchRegulations,
  createRegulation,
  updateRegulation,
  submitRegulationForApproval,
  approveRegulation,
  rejectRegulation,
  publishRegulation,
  archiveRegulation,
  acknowledgeRegulation,
  fetchRegulationHistory,
  fetchRegulationsComplianceReport,
  type RegulationComplianceRow,
} from '../services/regulationsApi';
import { getSectorTerminology, resolveInstitutionSector } from '../services/sectorConfig';
import { exportTableToPDF, exportToExcelXLS, exportToCSV } from '../utils/exportUtils';
import type { SchoolRegulation } from '../types';

type EnrichedRegulation = SchoolRegulation & {
  acknowledgementCount?: number;
  acknowledgedByMe?: boolean;
  publishedBy?: string;
  archivedAt?: string;
  expiryDate?: string;
  reviewDate?: string;
  sectorScope?: string;
  enforcementArea?: string;
  enforcementNote?: string;
  attachments?: Array<{ name: string; url: string }>;
  approvedBy?: string;
  rejectionReason?: string;
};

const CATEGORIES = [
  'Academic',
  'Conduct & Discipline',
  'Finance & Fees',
  'Attendance',
  'Staff Code of Conduct',
  'Boarding & Welfare',
  'Safeguarding',
  'Health & Safety',
  'Examination Regulations',
  'Research Ethics & Plagiarism',
  'Workshop & Lab Safety',
  'General',
];

const AUDIENCES = ['All', 'Administration', 'Staff', 'Teachers', 'Parents', 'Students'];
const ENFORCEMENT_AREAS = ['', 'Attendance', 'Examinations', 'Finance', 'Progression', 'Admissions', 'Safeguarding', 'General'];

export const PolicyDocumentCentrePage: React.FC = () => {
  const { activeRole, schoolProfile, isDevUnrestrictedAccess } = useAuth();
  const sectorInfo = resolveInstitutionSector(schoolProfile);
  const terminology = getSectorTerminology(schoolProfile);
  const isTvet = sectorInfo.sector === 'HIGHER_EDUCATION' && sectorInfo.subType === 'TECHNICAL_VOCATIONAL';
  const roleLower = (activeRole || '').toLowerCase();
  const canManage =
    isDevUnrestrictedAccess ||
    [
      'administrator',
      'school owner',
      'head teacher',
      'headteacher',
      'vice chancellor',
      'deputy headteacher',
      'academic administrator',
      'academic registrar',
      'dean',
      'student affairs officer',
      'super administrator',
    ].includes(roleLower);
  const canApprove =
    isDevUnrestrictedAccess ||
    [
      'administrator',
      'school owner',
      'head teacher',
      'headteacher',
      'vice chancellor',
      'deputy headteacher',
      'academic registrar',
      'dean',
    ].includes(roleLower);

  const [activeTab, setActiveTab] = useState<'register' | 'compliance'>('register');
  const [complianceReport, setComplianceReport] = useState<RegulationComplianceRow[]>([]);
  const [complianceLoading, setComplianceLoading] = useState(false);

  const [regulations, setRegulations] = useState<EnrichedRegulation[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sectorFilter, setSectorFilter] = useState<string>('ALL');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create / Edit Modal
  const [showModal, setShowModal] = useState<boolean>(false);
  const [editingReg, setEditingReg] = useState<EnrichedRegulation | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formData, setFormData] = useState({
    code: '',
    title: '',
    category: 'Academic',
    summary: '',
    content: '',
    effectiveDate: new Date().toISOString().split('T')[0],
    expiryDate: '',
    reviewDate: '',
    sectorScope: 'ALL',
    enforcementArea: '',
    enforcementNote: '',
    attachmentName: '',
    attachmentUrl: '',
    audience: ['All'] as string[],
    requiresAcknowledgement: true,
    status: 'Published' as 'Draft' | 'Pending Approval' | 'Published',
    changeNote: '',
  });

  // History Modal
  const [historyTarget, setHistoryTarget] = useState<EnrichedRegulation | null>(null);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [historyData, setHistoryData] = useState<{ history: any[]; acknowledgements: any[] }>({
    history: [],
    acknowledgements: [],
  });

  // Reader Drawer / Modal
  const [viewTarget, setViewTarget] = useState<EnrichedRegulation | null>(null);

  const loadRegulations = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchRegulations({
        category: categoryFilter,
        status: statusFilter,
      });
      setRegulations((Array.isArray(data) ? data : []) as EnrichedRegulation[]);
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Failed to load regulations.' });
      setRegulations([]);
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, statusFilter]);

  const loadCompliance = useCallback(async () => {
    setComplianceLoading(true);
    try {
      const data = await fetchRegulationsComplianceReport();
      setComplianceReport(data.report || []);
    } catch {
      setComplianceReport([]);
    } finally {
      setComplianceLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRegulations();
  }, [loadRegulations]);

  useEffect(() => {
    if (activeTab === 'compliance') {
      loadCompliance();
    }
  }, [activeTab, loadCompliance]);

  const openCreateModal = () => {
    setEditingReg(null);
    setFormData({
      code: `RULE-${new Date().getFullYear()}-${String(regulations.length + 1).padStart(3, '0')}`,
      title: '',
      category: 'Academic',
      summary: '',
      content: '',
      effectiveDate: new Date().toISOString().split('T')[0],
      expiryDate: '',
      reviewDate: '',
      sectorScope: terminology.sector,
      enforcementArea: '',
      enforcementNote: '',
      attachmentName: '',
      attachmentUrl: '',
      audience: ['All'],
      requiresAcknowledgement: true,
      status: 'Published',
      changeNote: '',
    });
    setShowModal(true);
  };

  const openEditModal = (reg: EnrichedRegulation) => {
    setEditingReg(reg);
    const firstAtt = Array.isArray(reg.attachments) && reg.attachments.length > 0 ? reg.attachments[0] : null;
    setFormData({
      code: reg.code || '',
      title: reg.title || '',
      category: reg.category || 'Academic',
      summary: reg.summary || '',
      content: reg.content || '',
      effectiveDate: reg.effectiveDate || new Date().toISOString().split('T')[0],
      expiryDate: reg.expiryDate || '',
      reviewDate: reg.reviewDate || '',
      sectorScope: reg.sectorScope || 'ALL',
      enforcementArea: reg.enforcementArea || '',
      enforcementNote: reg.enforcementNote || '',
      attachmentName: firstAtt?.name || '',
      attachmentUrl: firstAtt?.url || '',
      audience: Array.isArray(reg.audience) && reg.audience.length > 0 ? reg.audience : ['All'],
      requiresAcknowledgement: Boolean(reg.requiresAcknowledgement),
      status: (reg.status === 'Draft' || reg.status === 'Pending Approval' ? reg.status : 'Published') as any,
      changeNote: '',
    });
    setShowModal(true);
  };

  const toggleAudience = (aud: string) => {
    setFormData((prev) => {
      if (aud === 'All') {
        return { ...prev, audience: ['All'] };
      }
      const withoutAll = prev.audience.filter((a) => a !== 'All');
      const exists = withoutAll.includes(aud);
      const next = exists ? withoutAll.filter((a) => a !== aud) : [...withoutAll, aud];
      return { ...prev, audience: next.length > 0 ? next : ['All'] };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim() || !formData.content.trim()) {
      setNotice({ type: 'error', text: 'Title and regulation content are required.' });
      return;
    }
    setSubmitting(true);
    setNotice(null);
    const attachments = formData.attachmentName.trim()
      ? [{ name: formData.attachmentName.trim(), url: formData.attachmentUrl.trim() || '#policy-attachment' }]
      : [];
    try {
      if (editingReg) {
        await updateRegulation(editingReg.id, {
          code: formData.code,
          title: formData.title,
          category: formData.category as SchoolRegulation['category'],
          summary: formData.summary,
          content: formData.content,
          effectiveDate: formData.effectiveDate,
          expiryDate: formData.expiryDate,
          reviewDate: formData.reviewDate,
          sectorScope: formData.sectorScope,
          enforcementArea: formData.enforcementArea,
          enforcementNote: formData.enforcementNote,
          attachments,
          audience: formData.audience,
          requiresAcknowledgement: formData.requiresAcknowledgement,
          changeNote: formData.changeNote || 'Policy revision saved',
        });
        setNotice({ type: 'success', text: `Updated "${formData.title}" and logged revision v${(editingReg.version || 1) + 1}.` });
      } else {
        await createRegulation({
          code: formData.code,
          title: formData.title,
          category: formData.category as SchoolRegulation['category'],
          summary: formData.summary,
          content: formData.content,
          effectiveDate: formData.effectiveDate,
          expiryDate: formData.expiryDate,
          reviewDate: formData.reviewDate,
          sectorScope: formData.sectorScope,
          enforcementArea: formData.enforcementArea,
          enforcementNote: formData.enforcementNote,
          attachments,
          audience: formData.audience,
          requiresAcknowledgement: formData.requiresAcknowledgement,
          status: formData.status,
        });
        setNotice({ type: 'success', text: `Rule "${formData.title}" saved (${formData.status}).` });
      }
      setShowModal(false);
      await loadRegulations();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Unable to save regulation.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitApproval = async (reg: EnrichedRegulation) => {
    setNotice(null);
    try {
      await submitRegulationForApproval(reg.id);
      setNotice({ type: 'success', text: `Submitted "${reg.title}" for executive approval.` });
      await loadRegulations();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Failed to submit for approval.' });
    }
  };

  const handleApproveAndPublish = async (reg: EnrichedRegulation) => {
    setNotice(null);
    try {
      await approveRegulation(reg.id, 'Approved via Policy Centre');
      setNotice({ type: 'success', text: `Approved and published "${reg.title}".` });
      await loadRegulations();
    } catch (err: any) {
      const msg = String(err.message || 'Failed to approve rule.');
      setNotice({
        type: 'error',
        text: msg.toLowerCase().includes('self') || msg.toLowerCase().includes('separation')
          ? `${msg} (Tip: Ask a second authorized Headteacher/Owner/Registrar to approve, or configure Single-Admin Self-Approval in School Settings → Sector & Rules Engine.)`
          : msg,
      });
    }
  };

  const handleReturnToDraft = async (reg: EnrichedRegulation) => {
    setNotice(null);
    try {
      await rejectRegulation(reg.id, 'Returned for revision before publication.');
      setNotice({ type: 'success', text: `Returned "${reg.title}" to Draft for revision.` });
      await loadRegulations();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Failed to return rule.' });
    }
  };

  const handlePublish = async (reg: EnrichedRegulation) => {
    setNotice(null);
    try {
      await publishRegulation(reg.id);
      setNotice({ type: 'success', text: `Published "${reg.title}" to target audiences.` });
      await loadRegulations();
    } catch (err: any) {
      const msg = String(err.message || 'Failed to publish regulation.');
      setNotice({
        type: 'error',
        text: msg.toLowerCase().includes('self') || msg.toLowerCase().includes('separation')
          ? `${msg} (Submit for approval by another authorized executive or configure Institutional Settings.)`
          : msg,
      });
    }
  };

  const handleArchive = async (reg: EnrichedRegulation) => {
    setNotice(null);
    try {
      await archiveRegulation(reg.id);
      setNotice({ type: 'success', text: `Archived "${reg.title}".` });
      await loadRegulations();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Failed to archive regulation.' });
    }
  };

  const handleLoadStarterRules = async () => {
    setSubmitting(true);
    setNotice(null);
    const today = new Date().toISOString().split('T')[0];

    let starterTemplates: Array<Parameters<typeof createRegulation>[0]> = [];
    if (sectorInfo.sector === 'PRIMARY') {
      starterTemplates = [
        {
          code: 'PRI-SAFE-001',
          title: 'Child Safeguarding, Gate Drop-Off & Parent Collection Policy',
          category: 'Safeguarding',
          summary: 'Governs Nursery & Primary gate custody, authorized guardian pickup verification, and child protection.',
          content: 'Pupils in Nursery (Baby, Middle, Top Class) and Primary 1–7 may only be released to verified guardians listed in the SchoolSoul Passport Registry. Late collections and visitor access must be logged at the Daily School Register.',
          effectiveDate: today,
          sectorScope: 'PRIMARY',
          enforcementArea: 'Safeguarding',
          enforcementNote: 'Linked to Daily Operations visitor & guardian pickup checks.',
          audience: ['All'],
          requiresAcknowledgement: true,
          status: 'Published',
        },
        {
          code: 'PRI-ATT-002',
          title: 'Nursery & Primary Daily Roll Call & Welfare Check Standard',
          category: 'Attendance',
          summary: 'Defines morning & afternoon pupil roll call, health alerts, and guardian SMS notification.',
          content: 'Class teachers must record morning roll call across Nursery and Primary 1–7 by 08:30 AM. Unexplained absences trigger guardian contact and safeguarding welfare review.',
          effectiveDate: today,
          sectorScope: 'PRIMARY',
          enforcementArea: 'Attendance',
          audience: ['Teachers', 'Parents'],
          requiresAcknowledgement: true,
          status: 'Published',
        },
        {
          code: 'PRI-COMP-003',
          title: 'Primary Thematic Competency & Pupil Progress Assessment Rule',
          category: 'Academic',
          summary: 'Establishes formative thematic assessments, literacy/numeracy milestones, and PLE readiness.',
          content: 'Lower Primary (P1–P3) and Nursery pupils are evaluated via developmental & thematic competencies; Upper Primary (P4–P7) reports track termly progress and PLE preparedness.',
          effectiveDate: today,
          sectorScope: 'PRIMARY',
          enforcementArea: 'Examinations',
          audience: ['Administration', 'Teachers', 'Parents'],
          requiresAcknowledgement: false,
          status: 'Published',
        },
      ];
    } else if (isTvet) {
      starterTemplates = [
        {
          code: 'TVET-PPE-001',
          title: 'Workshop, Laboratory & Practical PPE Safety Regulation',
          category: 'Workshop & Lab Safety',
          summary: 'Mandates personal protective equipment, machine sign-off, and workshop hazard compliance.',
          content: 'All trainees and instructors entering mechanical, electrical, ICT, or hospitality workshops must wear certified PPE, complete safety briefings, and log tool issuance in the Workshop Management ledger.',
          effectiveDate: today,
          sectorScope: 'HIGHER_EDUCATION',
          enforcementArea: 'Safeguarding',
          enforcementNote: 'Enforced before practical workshop session check-ins.',
          audience: ['All'],
          requiresAcknowledgement: true,
          status: 'Published',
        },
        {
          code: 'TVET-IND-002',
          title: 'Industrial Attachment, Apprenticeship & Logbook Assessment Policy',
          category: 'Academic',
          summary: 'Governs field placements, supervisor sign-offs, and practical competency verification.',
          content: 'Certificate and Diploma trainees must complete verified industrial attachment hours with weekly supervisor logbook reviews prior to final trade certification.',
          effectiveDate: today,
          sectorScope: 'HIGHER_EDUCATION',
          enforcementArea: 'Progression',
          audience: ['Staff', 'Teachers', 'Students'],
          requiresAcknowledgement: true,
          status: 'Published',
        },
        {
          code: 'TVET-CBET-003',
          title: 'Competency-Based Assessment (CBET) & Bursary Clearance Rule',
          category: 'Finance & Fees',
          summary: 'Links tuition installment compliance, practical materials fees, and trade exam clearance.',
          content: 'Practical trade exam permits and CBET competency transcripts require verified Bursar tuition clearance and completed practical module assessments.',
          effectiveDate: today,
          sectorScope: 'HIGHER_EDUCATION',
          enforcementArea: 'Finance',
          audience: ['Administration', 'Students'],
          requiresAcknowledgement: false,
          status: 'Published',
        },
      ];
    } else if (sectorInfo.sector === 'HIGHER_EDUCATION') {
      starterTemplates = [
        {
          code: 'UNI-SEN-001',
          title: 'Senate Academic Integrity, Research Ethics & Anti-Plagiarism Policy',
          category: 'Research Ethics & Plagiarism',
          summary: 'Governs coursework originality, thesis supervision ethics, and examination malpractice sanctions.',
          content: 'All university & college students must uphold strict academic integrity across coursework, laboratory practicals, semester examinations, and research dissertations. Plagiarism or impersonation invokes Senate Disciplinary Board review.',
          effectiveDate: today,
          sectorScope: 'HIGHER_EDUCATION',
          enforcementArea: 'Examinations',
          enforcementNote: 'Advised by Academic Rules Engine assessment integrity checks.',
          audience: ['All'],
          requiresAcknowledgement: true,
          status: 'Published',
        },
        {
          code: 'UNI-CRED-002',
          title: 'Semester Credit Load Caps, Prerequisites & GPA Progression Statute',
          category: 'Academic',
          summary: 'Defines minimum/maximum credit units per semester, prerequisite enforcement, and CGPA standing.',
          content: 'Students must register within Faculty-approved semester credit caps, satisfy prerequisite course passes, and maintain minimum CGPA standing (Good Standing vs Academic Probation) for progression and graduation audit.',
          effectiveDate: today,
          sectorScope: 'HIGHER_EDUCATION',
          enforcementArea: 'Progression',
          audience: ['Administration', 'Teachers', 'Students'],
          requiresAcknowledgement: true,
          status: 'Published',
        },
        {
          code: 'UNI-FIN-003',
          title: 'Semester Tuition Clearance, Exam Permit & Transcript Release Regulation',
          category: 'Finance & Fees',
          summary: 'Establishes semester tuition payment schedules, Bursar clearance, and official transcript issuance.',
          content: 'Semester examination permits and official GPA/CGPA transcripts are issued upon verified tuition settlement or approved Bursar installment/scholarship waivers.',
          effectiveDate: today,
          sectorScope: 'HIGHER_EDUCATION',
          enforcementArea: 'Finance',
          audience: ['Administration', 'Students'],
          requiresAcknowledgement: false,
          status: 'Published',
        },
      ];
    } else {
      starterTemplates = [
        {
          code: 'SEC-NCDC-001',
          title: 'NCDC Competence-Based Curriculum & Examination Integrity Code',
          category: 'Examination Regulations',
          summary: 'Governs continuous assessment, attendance threshold eligibility, and UNEB examination conduct across S1–S6.',
          content: 'All Secondary learners across O-Level (Senior 1–Senior 4) and A-Level (Senior 5–Senior 6) must satisfy institutional attendance requirements and uphold strict honesty during coursework, practicals, and terminal examinations.',
          effectiveDate: today,
          sectorScope: 'SECONDARY',
          enforcementArea: 'Examinations',
          enforcementNote: 'Advised by Academic Rules Engine attendance & assessment checks.',
          audience: ['All'],
          requiresAcknowledgement: true,
          status: 'Published',
        },
        {
          code: 'SEC-ATT-002',
          title: 'Termly Attendance, A-Level Subject Load & Punctuality Standard',
          category: 'Attendance',
          summary: 'Defines roll-call expectations, authorised absence documentation, and subject combination attendance.',
          content: 'Students and teachers are expected to maintain regular attendance across scheduled lessons and practical labs. Medical or official absences must be documented for DOS and administration review.',
          effectiveDate: today,
          sectorScope: 'SECONDARY',
          enforcementArea: 'Attendance',
          audience: ['Teachers', 'Students', 'Parents'],
          requiresAcknowledgement: true,
          status: 'Published',
        },
        {
          code: 'SEC-FIN-003',
          title: 'School Fees, Boarding & Bursary Clearance Policy',
          category: 'Finance & Fees',
          summary: 'Establishes termly fee schedules, Bursar clearance review, and official receipt verification.',
          content: 'Fee balances are reconciled through official SchoolSoul receipts. Exam or report card clearance holds flagged by finance rules are reviewed by the Bursar and Headteacher.',
          effectiveDate: today,
          sectorScope: 'SECONDARY',
          enforcementArea: 'Finance',
          audience: ['Administration', 'Parents', 'Students'],
          requiresAcknowledgement: false,
          status: 'Published',
        },
      ];
    }

    const packLabel =
      sectorInfo.sector === 'PRIMARY'
        ? 'Primary'
        : isTvet
        ? 'TVET'
        : sectorInfo.sector === 'HIGHER_EDUCATION'
        ? 'University / Higher Education'
        : 'Secondary';

    try {
      const existingCodes = new Set(regulations.map((r) => String(r.code || '').toUpperCase()));
      const missingTemplates = starterTemplates.filter((t) => !existingCodes.has(String(t.code || '').toUpperCase()));
      if (missingTemplates.length === 0) {
        setNotice({ type: 'success', text: `All ${packLabel} starter SchoolSoul Rules are already loaded.` });
        return;
      }
      for (const tpl of missingTemplates) {
        await createRegulation(tpl);
      }
      setNotice({ type: 'success', text: `Loaded ${missingTemplates.length} ${packLabel} SchoolSoul Rules starter template(s).` });
      await loadRegulations();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Unable to load starter SchoolSoul Rules.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcknowledge = async (reg: EnrichedRegulation) => {
    setNotice(null);
    try {
      await acknowledgeRegulation(reg.id);
      setNotice({ type: 'success', text: `Recorded your acknowledgement for "${reg.title}".` });
      await loadRegulations();
      if (viewTarget?.id === reg.id) {
        setViewTarget({ ...reg, acknowledgedByMe: true, acknowledgementCount: (reg.acknowledgementCount || 0) + (reg.acknowledgedByMe ? 0 : 1) });
      }
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Failed to record acknowledgement.' });
    }
  };

  const openHistoryModal = async (reg: EnrichedRegulation) => {
    setHistoryTarget(reg);
    setHistoryLoading(true);
    try {
      const data = await fetchRegulationHistory(reg.id);
      setHistoryData(data);
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Failed to load history.' });
    } finally {
      setHistoryLoading(false);
    }
  };

  const filtered = regulations.filter((r) => {
    if (sectorFilter !== 'ALL') {
      const scope = (r.sectorScope || 'ALL').toUpperCase();
      if (scope !== 'ALL' && scope !== sectorFilter) return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (r.title || '').toLowerCase().includes(q) ||
      (r.code || '').toLowerCase().includes(q) ||
      (r.content || '').toLowerCase().includes(q) ||
      (r.category || '').toLowerCase().includes(q)
    );
  });

  const handleExportPDF = async () => {
    const schoolName = schoolProfile?.schoolName || 'SchoolSoul OS Institution';
    await exportTableToPDF('school_regulations_register', {
      title: 'School Rules & Policies Register',
      subtitle: `Filtered by Category: ${categoryFilter} | Status: ${statusFilter} | Role: ${activeRole}`,
      schoolName,
      columns: [
        { key: 'code', label: 'Code' },
        { key: 'title', label: 'Policy / Regulation Title' },
        { key: 'category', label: 'Category' },
        { key: 'status', label: 'Status' },
        { key: 'version', label: 'Ver' },
        { key: 'audienceText', label: 'Audience' },
        { key: 'effectiveDate', label: 'Effective Date' },
        { key: 'ackCount', label: 'Acks' },
      ],
      rows: filtered.map((r) => ({
        code: r.code || 'REG',
        title: r.title,
        category: r.category,
        status: r.status,
        version: `v${r.version || 1}`,
        audienceText: (r.audience || ['All']).join(', '),
        effectiveDate: r.effectiveDate || '',
        ackCount: r.acknowledgementCount || 0,
      })),
      orientation: 'landscape',
    });
  };

  const handleExportExcel = () => {
    const schoolName = schoolProfile?.schoolName || 'SchoolSoul OS Institution';
    exportToExcelXLS(
      'school_regulations_register',
      'School Rules & Policies Register',
      schoolName,
      [
        { key: 'code', label: 'Code' },
        { key: 'title', label: 'Title' },
        { key: 'category', label: 'Category' },
        { key: 'status', label: 'Status' },
        { key: 'version', label: 'Version' },
        { key: 'audienceText', label: 'Audience' },
        { key: 'effectiveDate', label: 'Effective Date' },
        { key: 'ackCount', label: 'Acknowledgements' },
        { key: 'content', label: 'Policy Content' },
      ],
      filtered.map((r) => ({
        code: r.code || 'REG',
        title: r.title,
        category: r.category,
        status: r.status,
        version: `v${r.version || 1}`,
        audienceText: (r.audience || ['All']).join(', '),
        effectiveDate: r.effectiveDate || '',
        ackCount: r.acknowledgementCount || 0,
        content: r.content,
      }))
    );
  };

  const handleExportCSV = () => {
    exportToCSV(
      'school_regulations_register',
      [
        { key: 'code', label: 'Code' },
        { key: 'title', label: 'Title' },
        { key: 'category', label: 'Category' },
        { key: 'status', label: 'Status' },
        { key: 'version', label: 'Version' },
        { key: 'audienceText', label: 'Audience' },
        { key: 'effectiveDate', label: 'Effective Date' },
        { key: 'ackCount', label: 'Acknowledgements' },
      ],
      filtered.map((r) => ({
        code: r.code || 'REG',
        title: r.title,
        category: r.category,
        status: r.status,
        version: `v${r.version || 1}`,
        audienceText: (r.audience || ['All']).join(', '),
        effectiveDate: r.effectiveDate || '',
        ackCount: r.acknowledgementCount || 0,
      }))
    );
  };

  const handleExportSingleRegulationPDF = async (reg: EnrichedRegulation) => {
    await exportTableToPDF(`regulation_${(reg.code || reg.id).toLowerCase()}`, {
      title: `${reg.title} (v${reg.version || 1})`,
      subtitle: `Category: ${reg.category} | Effective: ${reg.effectiveDate} | Target Audience: ${(reg.audience || ['All']).join(', ')}`,
      schoolName: schoolProfile?.schoolName || 'SchoolSoul OS Institution',
      columns: [
        { key: 'section', label: 'Policy Section' },
        { key: 'details', label: 'Official Institutional Mandate' },
      ],
      rows: [
        { section: 'Reference Code & Status', details: `${reg.code || reg.id} — ${reg.status}` },
        { section: 'Summary', details: reg.summary || reg.content.slice(0, 140) },
        { section: 'Full Regulation Text', details: reg.content },
        { section: 'Approvals & Acknowledgements', details: `Created by ${reg.createdByName} | ${reg.acknowledgementCount || 0} recorded acknowledgements` },
      ],
    });
  };

  const publishedCount = regulations.filter((r) => r.status === 'Published').length;
  const draftCount = regulations.filter((r) => r.status === 'Draft').length;
  const pendingAckCount = regulations.filter(
    (r) => r.status === 'Published' && r.requiresAcknowledgement && !r.acknowledgedByMe
  ).length;

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="bg-white dark:bg-[#0b1429] p-6 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col 2xl:flex-row justify-between items-start 2xl:items-center gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-semibold text-xs uppercase tracking-wider mb-1">
            <FileCheck className="w-4 h-4" />
            <span>SchoolSoul Rules &amp; Institutional Governance</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            SchoolSoul Rules — {terminology.rulesPageTitle}
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl mt-1">
            {schoolProfile?.schoolName || terminology.institutionNoun} — Versioned rules, approval queue, effective &amp; expiry dates, workflow links, and compliance tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setActiveTab('register')}
            className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
              activeTab === 'register'
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
            }`}
          >
            Rules Register
          </button>
          <button
            onClick={() => setActiveTab('compliance')}
            className={`px-3 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === 'compliance'
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" /> Compliance Report
          </button>
          <button
            onClick={handleExportPDF}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            onClick={handleExportExcel}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Excel (.xls)
          </button>
          <button
            onClick={handleExportCSV}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          {canManage && (
            <>
              <button
                type="button"
                disabled={submitting}
                onClick={handleLoadStarterRules}
                className="px-3 py-2 min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold border border-slate-200 dark:border-slate-700 cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Loading...' : `Load ${sectorInfo.sector === 'PRIMARY' ? 'Primary' : isTvet ? 'TVET' : sectorInfo.sector === 'HIGHER_EDUCATION' ? 'Higher Ed' : 'Secondary'} Pack`}
              </button>
              <button
                onClick={openCreateModal}
                className="px-4 py-2 min-h-[40px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Create Rule
              </button>
            </>
          )}
        </div>
      </div>

      {/* Inline Feedback Notice */}
      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            notice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-700 text-rose-900 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" /> : <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />}
            <span>{notice.text}</span>
          </div>
          <button onClick={() => setNotice(null)} className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">Visible Regulations</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 font-mono tabular-nums">{regulations.length}</p>
        </div>
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">Published &amp; Active</span>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 font-mono tabular-nums">{publishedCount}</p>
        </div>
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">{canManage ? 'Draft Rules' : 'Your Role'}</span>
          <p className="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1 font-mono tabular-nums">
            {canManage ? draftCount : activeRole}
          </p>
        </div>
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">Need Your Confirmation</span>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1 font-mono tabular-nums">{pendingAckCount}</p>
        </div>
      </div>

      {activeTab === 'compliance' ? (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Mandatory Rules Acknowledgement &amp; Expiry Compliance Report</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Tracks pending member confirmations, expiry warnings, and policy workflow bindings.</p>
            </div>
            <button
              onClick={loadCompliance}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Refresh Report
            </button>
          </div>
          {complianceLoading ? (
            <p className="text-xs text-slate-500 py-6 text-center">Calculating compliance metrics...</p>
          ) : complianceReport.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No published rules currently require member acknowledgement tracking.</p>
          ) : (
            <>
              <div className="md:hidden space-y-3">
                {complianceReport.map((row) => (
                  <div key={row.regulationId} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white">{row.title}</div>
                        <div className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400">{row.code} · {row.category}</div>
                      </div>
                      <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">{row.complianceRatePercent}%</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                      <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">Confirmed: {row.acknowledgedCount}/{row.totalTargetUsers}</span>
                      <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400">Pending: {row.pendingCount}</span>
                      {row.expiryDate && <span>Expires: {row.expiryDate}</span>}
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="py-2 pr-3">Rule</th>
                      <th className="py-2 pr-3">Category / Binding</th>
                      <th className="py-2 pr-3">Confirmed</th>
                      <th className="py-2 pr-3">Pending</th>
                      <th className="py-2 pr-3">Compliance</th>
                      <th className="py-2">Review / Expiry</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {complianceReport.map((row) => (
                      <tr key={row.regulationId}>
                        <td className="py-2.5 pr-3">
                          <div className="font-bold text-slate-900 dark:text-white">{row.title}</div>
                          <div className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400">{row.code}</div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="text-slate-700 dark:text-slate-300">{row.category}</span>
                          {row.enforcementArea && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-[10px] font-semibold">
                              {row.enforcementArea}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                          {row.acknowledgedCount} / {row.totalTargetUsers}
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-amber-600 dark:text-amber-400">
                          {row.pendingCount}
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                          {row.complianceRatePercent}%
                        </td>
                        <td className="py-2.5 text-[11px]">
                          {row.isExpired ? (
                            <span className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 font-bold">
                              Expired ({row.expiryDate})
                            </span>
                          ) : row.expiryDate || row.reviewDate ? (
                            <span className="text-slate-500 dark:text-slate-400">
                              {row.reviewDate ? `Review: ${row.reviewDate}` : `Expires: ${row.expiryDate}`}
                            </span>
                          ) : (
                            <span className="text-slate-400">Standing Policy</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      ) : (
        <>
          {/* Filters */}
          <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row gap-3 justify-between items-center">
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search rule title, code, or text..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 pl-9 pr-4 py-2 rounded-xl focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex flex-wrap gap-2 w-full md:w-auto">
              <select
                aria-label="Sector Scope Filter"
                value={sectorFilter}
                onChange={(e) => setSectorFilter(e.target.value)}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 px-3 py-2 min-h-[40px] rounded-xl focus:outline-none"
              >
                <option value="ALL">All Sectors</option>
                <option value="PRIMARY">Primary Rules</option>
                <option value="SECONDARY">Secondary Rules</option>
                <option value="HIGHER_EDUCATION">Higher Ed &amp; TVET Rules</option>
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 px-3 py-2 min-h-[40px] rounded-xl focus:outline-none"
              >
                <option value="ALL">All Categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>

              {canManage && (
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 px-3 py-2 min-h-[40px] rounded-xl focus:outline-none"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="Published">Published</option>
                  <option value="Pending Approval">Waiting for Approval</option>
                  <option value="Draft">Draft</option>
                  <option value="Archived">Archived</option>
                </select>
              )}
            </div>
          </div>

          {/* Regulations Grid */}
          {loading ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400 bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 rounded-2xl">
              Loading institutional rules and policies...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3">
              <ShieldCheck className="w-8 h-8 text-slate-400 dark:text-slate-600 mx-auto" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300">No Rules Match Current Filters</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {canManage
                  ? 'Use "Create Rule" to draft custom rules, or load recommended baseline SchoolSoul Rules templates for your sector.'
                  : 'No published rules apply to your role right now.'}
              </p>
              {canManage && regulations.length === 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    id="rules-load-starter-templates-btn"
                    type="button"
                    disabled={submitting}
                    onClick={handleLoadStarterRules}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? 'Loading Templates...' : 'Load Recommended SchoolSoul Rules'}
                  </button>
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold border border-slate-200 dark:border-slate-700 cursor-pointer"
                  >
                    Create Custom Rule
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filtered.map((reg) => {
                const statusLabel = reg.status === 'Pending Approval' ? 'Waiting for Approval' : reg.status;
                const statusTone =
                  reg.status === 'Published'
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    : reg.status === 'Pending Approval'
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                    : reg.status === 'Draft'
                    ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700';
                return (
                  <div key={reg.id} className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3 flex flex-col justify-between">
                    <div className="space-y-3">
                      <div className="flex justify-between items-start gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{reg.code || 'RULE'}</span>
                            <span>&middot;</span>
                            <span className="font-semibold text-slate-700 dark:text-slate-300">{reg.category}</span>
                            {reg.enforcementArea && (
                              <>
                                <span>&middot;</span>
                                <span className="font-medium text-blue-600 dark:text-blue-400">Bound: {reg.enforcementArea}</span>
                              </>
                            )}
                          </div>
                          <h3 className="text-base font-bold text-slate-900 dark:text-white mt-1 leading-snug">{reg.title}</h3>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${statusTone}`}>
                            {statusLabel}
                          </span>
                          <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400">
                            v{reg.version || 1}
                          </span>
                        </div>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-4">
                        {reg.content}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                        <span className="flex items-center gap-1">
                          <Users className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                          {(reg.audience || ['All']).join(', ')}
                        </span>
                        <span className="flex items-center gap-1 font-mono tabular-nums">
                          <Calendar className="w-3 h-3 text-slate-400" />
                          Effective: {reg.effectiveDate}
                        </span>
                        {reg.expiryDate && (
                          <span className="flex items-center gap-1 font-mono tabular-nums">
                            <Clock className="w-3 h-3 text-amber-500" />
                            Expires: {reg.expiryDate}
                          </span>
                        )}
                        {Array.isArray(reg.attachments) && reg.attachments.length > 0 && (
                          <span className="flex items-center gap-1">
                            <Paperclip className="w-3 h-3 text-blue-500" />
                            {reg.attachments[0].name}
                          </span>
                        )}
                        <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">
                          {reg.acknowledgementCount || 0} Confirmed
                        </span>
                      </div>

                      {reg.status === 'Pending Approval' && (
                        <div className="px-2.5 py-1.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 text-[11px] text-blue-800 dark:text-blue-200 flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                          <span>
                            Separation of Duties: Drafted/submitted by <strong>{reg.createdByName || 'Author'}</strong>; independent executive sign-off required unless single-admin override is enabled.
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap justify-between items-center gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          onClick={() => setViewTarget(reg)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold"
                        >
                          Read Full Text
                        </button>
                        <button
                          onClick={() => openHistoryModal(reg)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center gap-1"
                        >
                          <History className="w-3.5 h-3.5" /> History
                        </button>
                        <button
                          onClick={() => handleExportSingleRegulationPDF(reg)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" /> PDF
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {reg.status === 'Published' && (
                          reg.acknowledgedByMe ? (
                            <span className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-bold flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Confirmed
                            </span>
                          ) : (
                            <button
                              onClick={() => handleAcknowledge(reg)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Acknowledge
                            </button>
                          )
                        )}

                        {canManage && (
                          <>
                            <button
                              onClick={() => openEditModal(reg)}
                              className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950 dark:hover:bg-indigo-900 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold flex items-center gap-1"
                            >
                              <Edit3 className="w-3.5 h-3.5" /> Edit
                            </button>
                            {reg.status === 'Draft' && (
                              <>
                                <button
                                  onClick={() => handleSubmitApproval(reg)}
                                  className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1"
                                >
                                  <Clock className="w-3.5 h-3.5" /> Submit Approval
                                </button>
                                {canApprove && (
                                  <button
                                    onClick={() => handlePublish(reg)}
                                    className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1"
                                  >
                                    <Send className="w-3.5 h-3.5" /> Publish
                                  </button>
                                )}
                              </>
                            )}
                            {reg.status === 'Pending Approval' && canApprove && (
                              <>
                                <button
                                  onClick={() => handleApproveAndPublish(reg)}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Publish
                                </button>
                                <button
                                  onClick={() => handleReturnToDraft(reg)}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-amber-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" /> Return
                                </button>
                              </>
                            )}
                            {reg.status !== 'Archived' && (
                              <button
                                onClick={() => handleArchive(reg)}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-950 text-slate-700 hover:text-rose-700 dark:text-slate-300 dark:hover:text-rose-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1"
                              >
                                <Archive className="w-3.5 h-3.5" /> Archive
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl p-6 space-y-4 text-slate-900 dark:text-white shadow-2xl my-6">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-bold text-base flex items-center gap-2">
                <FileCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <span>{editingReg ? `Edit Regulation (${editingReg.code || editingReg.title})` : 'Create School Regulation'}</span>
              </h3>
              <button onClick={() => setShowModal(false)} className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white text-xs">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Code</label>
                  <input
                    type="text"
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200 font-mono"
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Regulation Title</label>
                  <input
                    type="text"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    placeholder="e.g., Examination & Grading Rules"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Category</label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Effective Date</label>
                  <input
                    type="date"
                    value={formData.effectiveDate}
                    onChange={(e) => setFormData({ ...formData, effectiveDate: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200"
                  />
                </div>

                {!editingReg && (
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Initial Status</label>
                    <select
                      value={formData.status}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value as 'Draft' | 'Pending Approval' | 'Published' })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200"
                    >
                      <option value="Published">Publish Immediately</option>
                      <option value="Pending Approval">Submit for Approval</option>
                      <option value="Draft">Save as Draft</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Review Date</label>
                  <input
                    type="date"
                    value={formData.reviewDate}
                    onChange={(e) => setFormData({ ...formData, reviewDate: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Expiry Date</label>
                  <input
                    type="date"
                    value={formData.expiryDate}
                    onChange={(e) => setFormData({ ...formData, expiryDate: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Workflow Enforcement Link</label>
                  <select
                    value={formData.enforcementArea}
                    onChange={(e) => setFormData({ ...formData, enforcementArea: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200"
                  >
                    {ENFORCEMENT_AREAS.map((area) => (
                      <option key={area || 'none'} value={area}>{area || 'Informational Policy Only'}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Sector Scope</label>
                  <select
                    value={formData.sectorScope}
                    onChange={(e) => setFormData({ ...formData, sectorScope: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200"
                  >
                    <option value="ALL">All Education Sectors</option>
                    <option value="PRIMARY">Primary Education</option>
                    <option value="SECONDARY">Secondary Education</option>
                    <option value="HIGHER_EDUCATION">Higher Education &amp; TVET</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Policy Attachment Title</label>
                  <input
                    type="text"
                    value={formData.attachmentName}
                    onChange={(e) => setFormData({ ...formData, attachmentName: e.target.value })}
                    placeholder="e.g. Exam Handbook 2026.pdf"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1.5">Who Can See This Rule</label>
                <div className="flex flex-wrap gap-2">
                  {AUDIENCES.map((aud) => {
                    const checked = formData.audience.includes(aud);
                    return (
                      <button
                        type="button"
                        key={aud}
                        onClick={() => toggleAudience(aud)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all ${
                          checked
                            ? 'bg-indigo-600 text-white border-indigo-500'
                            : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {aud}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Short Summary</label>
                <input
                  type="text"
                  value={formData.summary}
                  onChange={(e) => setFormData({ ...formData, summary: e.target.value })}
                  placeholder="Short one-line summary..."
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200"
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Full Rule / Policy Details</label>
                <textarea
                  rows={5}
                  value={formData.content}
                  onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                  placeholder="Write clear school rules and procedures..."
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200 focus:outline-none focus:border-indigo-500"
                  required
                />
              </div>

              {editingReg && (
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">Note on This Change</label>
                  <input
                    type="text"
                    value={formData.changeNote}
                    onChange={(e) => setFormData({ ...formData, changeNote: e.target.value })}
                    placeholder="Reason for updating this rule..."
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-slate-900 dark:text-slate-200"
                  />
                </div>
              )}

              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={formData.requiresAcknowledgement}
                  onChange={(e) => setFormData({ ...formData, requiresAcknowledgement: e.target.checked })}
                  className="rounded border-slate-300 dark:border-slate-700"
                />
                <span>Ask members to confirm they have read this rule</span>
              </label>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold"
                >
                  {submitting ? 'Saving...' : editingReg ? 'Save Update' : 'Save Regulation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Full Policy Reader Modal */}
      {viewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl p-6 space-y-4 text-slate-900 dark:text-white shadow-2xl my-6">
            <div className="flex justify-between items-start border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <span className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400 font-bold">{viewTarget.code} • v{viewTarget.version}</span>
                <h3 className="font-bold text-lg text-slate-900 dark:text-white mt-0.5">{viewTarget.title}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {viewTarget.category} • Audience: {(viewTarget.audience || ['All']).join(', ')} • Effective: {viewTarget.effectiveDate}
                </p>
              </div>
              <button onClick={() => setViewTarget(null)} className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap max-h-80 overflow-y-auto">
              {viewTarget.content}
            </div>

            <div className="flex justify-between items-center pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                Created by {viewTarget.createdByName || 'School Leadership'} • {viewTarget.acknowledgementCount || 0} confirmed
              </span>
              <div className="flex gap-2">
                {viewTarget.status === 'Published' && !viewTarget.acknowledgedByMe && (
                  <button
                    onClick={() => handleAcknowledge(viewTarget)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Confirm Rule
                  </button>
                )}
                <button
                  onClick={() => handleExportSingleRegulationPDF(viewTarget)}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" /> Download PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Revision & Acknowledgement History Modal */}
      {historyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl p-6 space-y-4 text-slate-900 dark:text-white shadow-2xl my-6">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-base flex items-center gap-2">
                  <History className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                  Change History &amp; Confirmations — {historyTarget.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Record of rule updates and members who confirmed reading</p>
              </div>
              <button onClick={() => setHistoryTarget(null)} className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            {historyLoading ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">Loading history...</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs max-h-96 overflow-y-auto">
                <div className="space-y-2">
                  <h4 className="font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px]">Revision Log ({historyData.history.length})</h4>
                  {historyData.history.length === 0 ? (
                    <p className="text-slate-500 italic">No revision history entries recorded.</p>
                  ) : (
                    historyData.history.map((h: any) => (
                      <div key={h.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                        <div className="flex justify-between items-center">
                          <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">v{h.version} • {h.status}</span>
                          <span className="text-[10px] text-slate-500">{String(h.timestamp || '').split('T')[0]}</span>
                        </div>
                        <p className="font-semibold text-slate-900 dark:text-white">{h.changeNote || 'Policy revision'}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">By: {h.changedBy}</p>
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px]">Member Confirmations ({historyData.acknowledgements.length})</h4>
                  {historyData.acknowledgements.length === 0 ? (
                    <p className="text-slate-500 italic">No members have confirmed this rule yet.</p>
                  ) : (
                    historyData.acknowledgements.map((a: any) => (
                      <div key={a.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex justify-between items-center">
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">{a.userName}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{a.userRole} • v{a.version}</p>
                        </div>
                        <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                          {String(a.acknowledgedAt || '').split('T')[0]}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
