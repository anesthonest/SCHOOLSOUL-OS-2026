import { Router } from 'express';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { readServerDB, writeServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  belongsToCampus,
  belongsToTenant,
  getEffectiveRolesForRequest,
  normalizeServerRoleName,
  requireAuth,
  requirePermission,
  resolveTenantSchoolId,
  resolveUserCampusId,
} from '../middleware/authMiddleware';

import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v306GovernanceRepo, requirePgOrAllowDevJson, safeSector } from '../db/relational/v306Repositories';

const router = Router();
router.use(requireAuth);
router.use(requirePgOrAllowDevJson('knowledge-docs'));

export const DOC_STAGES = ['Draft', 'Review', 'Approved', 'Published', 'Archived', 'Disposed'] as const;

export function canUserAccessKnowledgeDoc(req: AuthenticatedRequest, db: any, doc: any): boolean {
  if (!doc) return false;
  const roles = getEffectiveRolesForRequest(req, db).map(normalizeServerRoleName);
  const isExecutive = roles.some((r) =>
    ['administrator', 'super administrator', 'school owner', 'headteacher', 'vice chancellor'].includes(r)
  );
  if (isExecutive) return true;

  // Draft/Review docs only visible to authors or editors with Knowledge Repository Create/Edit
  if (doc.status === 'Draft' || doc.status === 'Review') {
    const canEditDocs = roles.some((r) => ['human resource officer', 'ict officer', 'deputy headteacher', 'academic registrar', 'dean'].includes(r));
    if (!canEditDocs && doc.createdByUserId !== req.user?.id) return false;
  }

  if (doc.visibilityScope === 'Confidential') {
    const explicitAllowed = Array.isArray(doc.allowedRoles) ? doc.allowedRoles.map(normalizeServerRoleName) : [];
    return roles.some((r) => explicitAllowed.includes(r)) || doc.createdByUserId === req.user?.id;
  }
  if (doc.visibilityScope === 'Role' && Array.isArray(doc.allowedRoles) && doc.allowedRoles.length > 0) {
    const allowedNorm = doc.allowedRoles.map(normalizeServerRoleName);
    return roles.some((r) => allowedNorm.includes(r)) || doc.createdByUserId === req.user?.id;
  }
  if (doc.visibilityScope === 'Department' && doc.department) {
    const userDept = String(req.user?.department || '').trim().toLowerCase();
    return Boolean(userDept && userDept === String(doc.department).trim().toLowerCase()) || doc.createdByUserId === req.user?.id;
  }
  return true;
}

// GET /api/knowledge-docs — List permission-filtered versioned documents
router.get('/', requirePermission('Knowledge Repository', 'View'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    const rows = await v306GovernanceRepo.listBySchool(pgExec, schoolId, 'KNOWLEDGE_DOC');
    return res.json({
      success: true,
      storage: 'POSTGRES_RELATIONAL',
      documents: rows.map((r: any) => ({ id: r.id, schoolId: r.school_id, status: r.status, ...r.payload })),
      versions: [],
    });
  }
  const search = String(req.query.q || '').trim().toLowerCase();

  const docs = (db.v15KnowledgeDocuments || []).filter((d: any) => {
    if (!belongsToTenant(d.schoolId, schoolId) || !belongsToCampus(d.campusId, userCampusId)) return false;
    if (!canUserAccessKnowledgeDoc(req, db, d)) return false;
    if (search) {
      return (
        String(d.title || '').toLowerCase().includes(search) ||
        String(d.contentSummary || '').toLowerCase().includes(search) ||
        String(d.bodyText || '').toLowerCase().includes(search)
      );
    }
    return true;
  });

  const versions = (db.v15DocumentVersions || []).filter((v: any) =>
    docs.some((d: any) => d.id === v.documentId)
  );

  res.json({ success: true, documents: docs, versions });
});

// POST /api/knowledge-docs — Create versioned knowledge/policy document
router.post('/', requirePermission('Knowledge Repository', 'Create'), async (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { title, category, department, visibilityScope, allowedRoles, contentSummary, bodyText, status, campusId } = req.body || {};

  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: 'Document title is required.' });
  }

  const now = new Date().toISOString();
  const docStatus = DOC_STAGES.includes(status) ? status : 'Draft';
  const doc = {
    id: `kdoc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    campusId: userCampusId || (campusId ? String(campusId) : undefined),
    title: String(title).trim(),
    category: category || 'Policy',
    department: department || undefined,
    status: docStatus,
    versionNumber: 1,
    visibilityScope: visibilityScope || 'Institution',
    allowedRoles: Array.isArray(allowedRoles) ? allowedRoles : [],
    contentSummary: String(contentSummary || '').trim(),
    bodyText: String(bodyText || contentSummary || '').trim(),
    createdByUserId: req.user?.id || 'system',
    createdByName: req.user?.fullName || req.user?.username || 'Author',
    createdAt: now,
    updatedAt: now,
  };

  db.v15KnowledgeDocuments = db.v15KnowledgeDocuments || [];
  db.v15KnowledgeDocuments.unshift(doc);

  db.v15DocumentVersions = db.v15DocumentVersions || [];
  db.v15DocumentVersions.unshift({
    id: `kver-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    documentId: doc.id,
    versionNumber: 1,
    title: doc.title,
    bodyText: doc.bodyText,
    status: doc.status,
    savedBy: doc.createdByName,
    savedAt: now,
  });

  const pgExec = resolveOperationalPgExecutor();
  if (pgExec) {
    await v306GovernanceRepo.upsert(pgExec, {
      id: doc.id,
      schoolId,
      sector: safeSector(db.schoolProfile?.educationSector),
      recordType: 'KNOWLEDGE_DOC',
      title: doc.title,
      status: doc.status,
      payload: doc,
      createdBy: req.user?.id,
    });
    return res.status(201).json({ success: true, storage: 'POSTGRES_RELATIONAL', document: doc });
  }

  writeServerDB(db);
  res.status(201).json({ success: true, document: doc });
});

// POST /api/knowledge-docs/:id/version — Publish new version snapshot & advance lifecycle
router.post('/:id/version', requirePermission('Knowledge Repository', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);
  const { title, contentSummary, bodyText, status } = req.body || {};

  const doc = (db.v15KnowledgeDocuments || []).find((d: any) => d.id === req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found.' });
  if (!belongsToTenant(doc.schoolId, schoolId) || !belongsToCampus(doc.campusId, userCampusId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  if (!canUserAccessKnowledgeDoc(req, db, doc)) {
    return res.status(403).json({ error: 'Document confidentiality access denied.' });
  }

  const now = new Date().toISOString();
  doc.versionNumber = Number(doc.versionNumber || 1) + 1;
  if (title) doc.title = String(title).trim();
  if (contentSummary !== undefined) doc.contentSummary = String(contentSummary).trim();
  if (bodyText !== undefined) doc.bodyText = String(bodyText).trim();
  if (status && DOC_STAGES.includes(status)) doc.status = status;
  doc.updatedAt = now;

  db.v15DocumentVersions = db.v15DocumentVersions || [];
  const versionEntry = {
    id: `kver-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    documentId: doc.id,
    versionNumber: doc.versionNumber,
    title: doc.title,
    bodyText: doc.bodyText,
    status: doc.status,
    savedBy: req.user?.fullName || req.user?.username || 'Editor',
    savedAt: now,
  };
  db.v15DocumentVersions.unshift(versionEntry);

  writeServerDB(db);
  res.json({ success: true, document: doc, version: versionEntry });
});

// POST /api/knowledge-docs/assistant — Permission-filtered AI Knowledge Assistant (never cites unauthorized docs)
router.post('/assistant', requirePermission('Knowledge Repository', 'View'), async (req: AuthenticatedRequest, res) => {
  const { query } = req.body || {};
  if (!query || !String(query).trim()) {
    return res.status(400).json({ error: 'Query is required.' });
  }

  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const userCampusId = resolveUserCampusId(req, db);

  // Strict record-level permission filtering BEFORE AI search/context construction
  const accessibleDocs = (db.v15KnowledgeDocuments || []).filter(
    (d: any) =>
      belongsToTenant(d.schoolId, schoolId) &&
      belongsToCampus(d.campusId, userCampusId) &&
      d.status !== 'Disposed' &&
      canUserAccessKnowledgeDoc(req, db, d)
  );
  const accessibleRules = (db.schoolRegulations || []).filter(
    (r: any) => belongsToTenant(r.schoolId, schoolId) && r.status === 'Published'
  );

  const terms = String(query)
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const matchedDocs = accessibleDocs
    .map((d: any) => {
      const hay = `${d.title} ${d.contentSummary} ${d.bodyText} ${d.category}`.toLowerCase();
      const score = terms.reduce((s, t) => s + (hay.includes(t) ? 1 : 0), 0);
      return { doc: d, score };
    })
    .filter((x) => x.score > 0 || accessibleDocs.length <= 5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((x) => x.doc);

  const matchedRules = accessibleRules
    .filter((r: any) => {
      const hay = `${r.title} ${r.summary || ''} ${r.content || ''}`.toLowerCase();
      return terms.some((t) => hay.includes(t));
    })
    .slice(0, 3);

  const citations = [
    ...matchedDocs.map((d: any) => ({ id: d.id, title: d.title, type: 'KnowledgeDocument', version: d.versionNumber })),
    ...matchedRules.map((r: any) => ({ id: r.id, title: r.title, type: 'SchoolSoulRule' })),
  ];

  if (citations.length === 0) {
    return res.json({
      success: true,
      answer:
        'No authorized documents or published SchoolSoul Rules matching your query were found within your role access scope.',
      citations: [],
      modelUsed: 'Permission-Filtered Document Retrieval',
      accessibleDocumentCount: accessibleDocs.length,
    });
  }

  const excerpts = [
    ...matchedDocs.map((d: any) => `[Doc ${d.id}: ${d.title} v${d.versionNumber}] ${d.contentSummary || d.bodyText.slice(0, 400)}`),
    ...matchedRules.map((r: any) => `[Rule ${r.id}: ${r.title}] ${r.summary || String(r.content || '').slice(0, 300)}`),
  ].join('\n\n');

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.json({
      success: true,
      answer: `Grounded Policy & Knowledge Answer (${citations.length} authorized source(s)):\n\n${excerpts}`,
      citations,
      modelUsed: 'Permission-Filtered Document Retrieval',
      accessibleDocumentCount: accessibleDocs.length,
    });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Authorized Knowledge Excerpts:\n${excerpts}\n\nQuestion: ${String(query).trim()}\nAnswer strictly using the authorized excerpts above and cite document titles.`,
      config: {
        systemInstruction: 'Only use the authorized excerpts provided. Do not mention or infer any external or restricted policies.',
      },
    });
    return res.json({
      success: true,
      answer: response.text || excerpts,
      citations,
      modelUsed: 'gemini-4-hydrogen',
      accessibleDocumentCount: accessibleDocs.length,
    });
  } catch {
    return res.json({
      success: true,
      answer: `Grounded Policy & Knowledge Answer:\n\n${excerpts}`,
      citations,
      modelUsed: 'Permission-Filtered Document Retrieval',
      accessibleDocumentCount: accessibleDocs.length,
    });
  }
});

export default router;
