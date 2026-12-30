import { Router } from 'express';
import { attachV310PgDomainEndpoints } from '../db/relational/v310RouteMigrationHelper';
import { readServerDB, writeServerDB } from '../db/store';
import {
  requireAuth,
  normalizeServerRoleName,
  resolveTenantSchoolId,
  belongsToTenant,
  resolveAuthorizedStudentIdsForUser,
  resolveAuthoritativeSector,
  resolveAuthoritativeInstitution,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { getAiProviderHealth, runMinimizedAiCompletion } from '../services/aiProviderService';

const router = Router();
router.use(requireAuth);

router.get('/health', (_req: AuthenticatedRequest, res) => {
  res.json({ success: true, ...getAiProviderHealth() });
});

// Express server endpoint using live tenant-scoped DB metrics & honest LIVE_AI_RESPONSE vs RULE_BASED_RESPONSE classification
router.post('/query', async (req: AuthenticatedRequest, res) => {
  try {
    const { prompt, contextScope } = req.body || {};

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ error: 'Prompt is required' });
    }

    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const normalizedRole = normalizeServerRoleName(req.user?.role || '');
    const isRestrictedSelfScope = normalizedRole === 'student' || normalizedRole === 'parent';
    const activeSector = resolveAuthoritativeSector(db, schoolId);
    const tenantInst = resolveAuthoritativeInstitution(db, schoolId);
    const institutionName =
      tenantInst?.schoolName ||
      (db.schoolProfile?.id === schoolId ? db.schoolProfile?.schoolName || db.schoolProfile?.name : undefined) ||
      'SchoolSoul Institution';

    const students = (db.students || []).filter((s: any) => belongsToTenant(s.schoolId, schoolId));
    const attendance = (db.studentAttendance || []).filter((a: any) => belongsToTenant(a.schoolId, schoolId));
    const feeAccounts = (db.studentFeeAccounts || []).filter((f: any) => belongsToTenant(f.schoolId, schoolId));
    const incidents = (db.communityReports || []).filter(
      (r: any) => belongsToTenant(r.schoolId, schoolId) && r.status !== 'Resolved' && r.status !== 'Closed'
    );
    const publishedRules = (db.schoolRegulations || []).filter(
      (r: any) => belongsToTenant(r.schoolId, schoolId) && r.status === 'Published'
    );

    let scopedSummary = '';
    let dataSourcesCited: Array<{ title: string; category: string; count: number }> = [];

    if (isRestrictedSelfScope) {
      const authorizedIds = resolveAuthorizedStudentIdsForUser(db, schoolId, req.user);
      const myStudents = students.filter(
        (s: any) => authorizedIds.has(String(s.id)) || (s.studentId && authorizedIds.has(String(s.studentId)))
      );
      const myAttendance = attendance.filter((a: any) => authorizedIds.has(String(a.studentId)));
      const myPresent = myAttendance.filter((a: any) =>
        ['Present', 'Late', 'Authorised Absence', 'Excused', 'School Activity'].includes(a.status)
      ).length;
      const myAttRate = myAttendance.length > 0 ? Math.round((myPresent / myAttendance.length) * 1000) / 10 : null;
      const myFeeAccounts = feeAccounts.filter((f: any) => authorizedIds.has(String(f.studentId)));
      const myOutstandingUGX = myFeeAccounts.reduce((sum: number, f: any) => sum + Number(f.outstandingBalanceUGX || 0), 0);

      scopedSummary =
        `Self/Guardian Scoped Summary for ${institutionName} (${activeSector}):\n` +
        `- Linked learners visible to your account: ${myStudents.length}\n` +
        `- Linked attendance logs analyzed: ${myAttendance.length} (${myAttRate === null ? 'Not Recorded' : `${myAttRate}% positive attendance`})\n` +
        `- Linked outstanding fees balance: UGX ${myOutstandingUGX.toLocaleString()}\n` +
        `- Published SchoolSoul Rules available: ${publishedRules.length}`;

      dataSourcesCited = [
        { title: 'My Linked Learner Passports', category: 'Identity', count: myStudents.length },
        { title: 'My Linked Attendance Logs', category: 'Attendance', count: myAttendance.length },
        { title: 'My Linked Fee Statements', category: 'Finance', count: myFeeAccounts.length },
        { title: 'Published SchoolSoul Rules', category: 'Governance', count: publishedRules.length },
      ];
    } else {
      const presentCount = attendance.filter((a: any) =>
        ['Present', 'Late', 'Authorised Absence', 'Excused', 'School Activity'].includes(a.status)
      ).length;
      const attRate = attendance.length > 0 ? Math.round((presentCount / attendance.length) * 1000) / 10 : null;
      const totalBilled = feeAccounts.reduce((sum: number, f: any) => sum + Number(f.netBilledUGX || 0), 0);
      const totalPaid = feeAccounts.reduce((sum: number, f: any) => sum + Number(f.totalPaidUGX || 0), 0);
      const collectionRate = totalBilled > 0 ? Math.round((totalPaid / totalBilled) * 1000) / 10 : null;
      const marksCount = (db.studentMarks || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId)).length;

      scopedSummary =
        `Live Institutional Telemetry (${institutionName} | Sector: ${activeSector}):\n` +
        `- Enrolled learners (${schoolId}): ${students.length} student records\n` +
        `- Attendance logs analyzed: ${attendance.length} records (${attRate === null ? 'Not Recorded' : `${attRate}% attendance rate`})\n` +
        `- Fee collection progress: ${collectionRate === null ? 'Not Recorded (no fee invoices billed)' : `${collectionRate}% collected`} across ${feeAccounts.length} student fee accounts (UGX ${totalPaid.toLocaleString()} / UGX ${totalBilled.toLocaleString()})\n` +
        `- Open safeguarding/welfare notices: ${incidents.length}\n` +
        `- Active published SchoolSoul Rules: ${publishedRules.length}`;

      dataSourcesCited = [
        { title: 'Live Student Passport Registry', category: 'Identity', count: students.length },
        { title: 'Daily Attendance Register', category: 'Attendance', count: attendance.length },
        { title: 'Student Fee Accounts Ledger', category: 'Finance', count: feeAccounts.length },
        { title: 'Academic Assessment Gradebook', category: 'Academics', count: marksCount },
      ];
    }

    const humanReviewNotice =
      'Human-in-the-loop required: AI insights are advisory summaries from live tenant data and must be verified by an authorized academic, finance, or leadership officer before taking action.';

    const systemInstruction = `You are SchoolSoul OS Intelligence Assistant for ${institutionName} (${activeSector} sector).
You must base quantitative statements strictly on the provided tenant-scoped summary and NEVER invent student counts, academic results, attendance, payments, or peer statistics.
${isRestrictedSelfScope ? 'The requester is a Parent or Student; ONLY discuss their own linked learner context.' : 'You assist school leadership and educators with operational analysis.'}
Always remind the user that human review and approval are required for any official academic, financial, or disciplinary action.`;

    const aiResult = await runMinimizedAiCompletion({
      schoolId,
      userId: String(req.user?.id || 'anonymous'),
      featureKey: 'INTELLIGENCE_QUERY',
      systemInstruction,
      contextText: scopedSummary,
      userQuery: prompt.trim(),
      timeoutMs: 10_000,
    });

    const isLiveAi = Boolean(aiResult.ok && aiResult.aiGenerated && aiResult.text);
    const responseClassification = isLiveAi ? 'LIVE_AI_RESPONSE' : 'RULE_BASED_RESPONSE';

    // Log metadata only — NEVER persist confidential prompt text, PII, or secrets
    try {
      const latestDb = readServerDB();
      if (!Array.isArray((latestDb as any).aiUsageLogs)) (latestDb as any).aiUsageLogs = [];
      (latestDb as any).aiUsageLogs.unshift({
        id: `aiuse-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        schoolId,
        userId: req.user?.id || 'unknown',
        role: normalizedRole,
        sector: activeSector,
        responseClassification,
        providerStatus: aiResult.providerStatus,
        modelUsed: isLiveAi ? aiResult.modelName : 'RULE_BASED_ENGINE',
        promptSha256: aiResult.promptSha256,
        redactedFieldsCount: aiResult.redactedFieldsCount,
        latencyMs: aiResult.latencyMs,
        timestamp: new Date().toISOString(),
      });
      if ((latestDb as any).aiUsageLogs.length > 500) {
        (latestDb as any).aiUsageLogs.length = 500;
      }
      writeServerDB(latestDb);
    } catch {
      // Usage audit failure must never disrupt school operations
    }

    return res.json({
      text: isLiveAi
        ? aiResult.text
        : `[SchoolSoul Rule-Based Summary — Not AI-Generated]\nScope: ${contextScope || (isRestrictedSelfScope ? 'Self/Guardian Scope' : `${activeSector} Institution Scope`)}\nProvider Status: ${aiResult.providerStatus}\n\n${scopedSummary}\n\nAdvisory Note: ${humanReviewNotice}`,
      dataSourcesCited,
      responseClassification,
      aiGenerated: isLiveAi,
      modelUsed: isLiveAi ? aiResult.modelName : 'Deterministic Tenant Rules Engine (Not Live Gemini)',
      providerStatus: aiResult.providerStatus,
      fallbackMode: !isLiveAi,
      piiMinimized: aiResult.piiMinimized,
      redactedFieldsCount: aiResult.redactedFieldsCount,
      promptSha256: aiResult.promptSha256,
      requiresHumanReview: true,
      humanReviewNotice,
      roleScope: normalizedRole,
      sector: activeSector,
    });
  } catch (error: any) {
    console.error('AI Query Error:', error?.message || error);
    res.status(500).json({
      error: 'AI query processing error',
      responseClassification: 'RULE_BASED_RESPONSE',
      aiGenerated: false,
    });
  }
});

attachV310PgDomainEndpoints(router, {
  domain: 'ai-intelligence',
  table: 'ss_v306_integration_configs',
  defaultRecordType: 'INTEGRATION',
});

export default router;
