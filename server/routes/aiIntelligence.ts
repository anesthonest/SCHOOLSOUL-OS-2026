import { Router } from 'express';
import { attachV310PgDomainEndpoints } from '../db/relational/v310RouteMigrationHelper';
import { GoogleGenAI } from '@google/genai';
import { readServerDB } from '../db/store';
import {
  requireAuth,
  normalizeServerRoleName,
  resolveTenantSchoolId,
  belongsToTenant,
  resolveAuthorizedStudentIdsForUser,
  resolveAuthoritativeSector,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';

const router = Router();
router.use(requireAuth);

// Express server endpoint using live tenant-scoped DB metrics & human-in-the-loop governance
router.post('/query', async (req: AuthenticatedRequest, res) => {
  try {
    const { prompt, contextScope } = req.body;

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ error: 'Prompt is required' });
    }

    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const normalizedRole = normalizeServerRoleName(req.user?.role || '');
    const isRestrictedSelfScope = normalizedRole === 'student' || normalizedRole === 'parent';
    const activeSector = resolveAuthoritativeSector(db, schoolId);
    const institutionName = db.schoolProfile?.schoolName || db.schoolProfile?.name || 'SchoolSoul Institution';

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
      const myPresent = myAttendance.filter((a: any) => ['Present', 'Late', 'Authorised Absence', 'Excused', 'School Activity'].includes(a.status)).length;
      const myAttRate = myAttendance.length > 0 ? Math.round((myPresent / myAttendance.length) * 1000) / 10 : 100;
      const myFeeAccounts = feeAccounts.filter((f: any) => authorizedIds.has(String(f.studentId)));
      const myOutstandingUGX = myFeeAccounts.reduce((sum: number, f: any) => sum + Number(f.outstandingBalanceUGX || 0), 0);

      scopedSummary =
        `Self/Guardian Scoped Summary for ${institutionName} (${activeSector}):\n` +
        `- Linked learners visible to your account: ${myStudents.length}\n` +
        `- Linked attendance logs analyzed: ${myAttendance.length} (${myAttRate}% positive attendance)\n` +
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
      const attRate = attendance.length > 0 ? Math.round((presentCount / attendance.length) * 1000) / 10 : 100;
      const totalBilled = feeAccounts.reduce((sum: number, f: any) => sum + Number(f.netBilledUGX || 0), 0);
      const totalPaid = feeAccounts.reduce((sum: number, f: any) => sum + Number(f.totalPaidUGX || 0), 0);
      const collectionRate = totalBilled > 0 ? Math.round((totalPaid / totalBilled) * 1000) / 10 : 0;
      const marksCount = (db.studentMarks || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId)).length;

      scopedSummary =
        `Live Institutional Telemetry (${institutionName} | Sector: ${activeSector}):\n` +
        `- Enrolled learners (${schoolId}): ${students.length} student records\n` +
        `- Attendance logs analyzed: ${attendance.length} records (${attRate}% attendance rate)\n` +
        `- Fee collection progress: ${collectionRate}% collected across ${feeAccounts.length} student fee accounts (UGX ${totalPaid.toLocaleString()} / UGX ${totalBilled.toLocaleString()})\n` +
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

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.json({
        text: `[SchoolSoul Intelligence Engine — Live Tenant Rules Engine]\nScope: ${contextScope || (isRestrictedSelfScope ? 'Self/Guardian Scope' : `${activeSector} Institution Scope`)}\n\nQuery: "${prompt.trim()}"\n\n${scopedSummary}\n\nAdvisory Note: ${humanReviewNotice}`,
        dataSourcesCited,
        modelUsed: 'Live Tenant Rules Engine (Offline Fallback)',
        fallbackMode: true,
        requiresHumanReview: true,
        humanReviewNotice,
        roleScope: normalizedRole,
        sector: activeSector,
      });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const systemInstruction = `You are SchoolSoul OS Intelligence Assistant for ${institutionName} (${activeSector} sector).
You must base quantitative statements strictly on the provided tenant-scoped summary and NEVER invent student counts or peer statistics.
${isRestrictedSelfScope ? 'The requester is a Parent or Student; ONLY discuss their own linked learner context.' : 'You assist school leadership and educators with operational analysis.'}
Always remind the user that human review and approval are required for any official academic, financial, or disciplinary action.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Authorized Live Context:\n${scopedSummary}\n\nUser Query:\n${prompt.trim()}`,
        config: {
          systemInstruction,
          abortSignal: AbortSignal.timeout(10000),
        },
      });

      return res.json({
        text: response.text || scopedSummary,
        dataSourcesCited,
        modelUsed: 'gemini-4-hydrogen',
        fallbackMode: false,
        requiresHumanReview: true,
        humanReviewNotice,
        roleScope: normalizedRole,
        sector: activeSector,
      });
    } catch (aiErr: any) {
      console.warn('Gemini AI transient unavailable, serving live deterministic tenant summary:', aiErr?.message || aiErr);
      return res.json({
        text: `[SchoolSoul Intelligence Engine — Live Tenant Rules Fallback]\nScope: ${contextScope || (isRestrictedSelfScope ? 'Self/Guardian Scope' : `${activeSector} Institution Scope`)}\n\nQuery: "${prompt.trim()}"\n\n${scopedSummary}\n\nAdvisory Note: ${humanReviewNotice}`,
        dataSourcesCited,
        modelUsed: 'Live Tenant Rules Engine (Resilient Fallback)',
        fallbackMode: true,
        requiresHumanReview: true,
        humanReviewNotice,
        roleScope: normalizedRole,
        sector: activeSector,
      });
    }
  } catch (error: any) {
    console.error('AI Query Error:', error);
    res.status(500).json({
      error: 'AI query processing error',
      details: error?.message || 'Server error',
    });
  }
});

attachV310PgDomainEndpoints(router, {
  domain: 'ai-intelligence',
  table: 'ss_v306_integration_configs',
  defaultRecordType: 'INTEGRATION',
});

export default router;
