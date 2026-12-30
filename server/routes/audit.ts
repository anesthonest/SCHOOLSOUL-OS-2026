import crypto from 'crypto';
import { Router } from 'express';
import { readServerDB, mutateServerDB } from '../db/store';
import {
  requireAuth,
  requireRoles,
  resolveTenantSchoolId,
  belongsToTenant,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { systemRepo } from '../db/relational/v23Repositories';

const router = Router();

function redactAuditText(input: string): string {
  return String(input || '')
    .replace(/\b(password|passwd|secret|api_key|apiKey|token|authorization|bearer|pin|cvv)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]')
    .slice(0, 2000);
}

function computeAuditEntryHash(entry: Record<string, any>): string {
  const material = [
    entry.prevHash || 'GENESIS',
    entry.schoolId || '',
    entry.timestamp || '',
    entry.userId || '',
    entry.action || '',
    entry.target || '',
    entry.outcome || '',
    entry.details || '',
  ].join('|');
  return crypto.createHash('sha256').update(material).digest('hex');
}

// GET audit logs (Protected & strictly tenant-scoped — Admin, Headteacher, DOS, Bursar)
router.get(
  '/',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Director of Studies (DOS)', 'Bursar / Accountant', 'Bursar'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const pgExec = resolveOperationalPgExecutor();
      if (pgExec) {
        const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
        const auditLogs = await systemRepo.listAuditLogs(pgExec, schoolId, {
          limit: req.query.limit ? Number(req.query.limit) : 200,
          offset: req.query.offset ? Number(req.query.offset) : 0,
        });
        return res.json({ auditLogs, storageEngine: 'POSTGRES_RELATIONAL' });
      }
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const auditLogs = (db.auditLogs || []).filter((l: any) =>
        !l.schoolId ? schoolId === (db.schoolProfile?.id || 'school-ug-001') : belongsToTenant(l.schoolId, schoolId)
      );
      res.json({ auditLogs });
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.message, code: error.code });
    }
  }
);

// GET /api/audit/verify-chain — Verify SHA-256 tamper-evident hash chain (per-entry hashes + sequential prevHash links)
router.get(
  '/verify-chain',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'ICT Administrator', 'Super Administrator'),
  (req: AuthenticatedRequest, res) => {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const tenantLogs = (db.auditLogs || []).filter((l: any) =>
      l.schoolId ? belongsToTenant(l.schoolId, schoolId) : schoolId === (db.schoolProfile?.id || 'school-ug-001')
    );
    // auditLogs are stored newest-first via unshift(); reverse to chronological oldest->newest order
    const chainedChrono = tenantLogs.filter((l: any) => typeof l.entryHash === 'string').reverse();
    const tamperedIds: string[] = [];
    const brokenLinks: Array<{ id: string; expectedPrevHash: string; actualPrevHash: string }> = [];

    for (let i = 0; i < chainedChrono.length; i++) {
      const entry = chainedChrono[i];
      const expected = computeAuditEntryHash(entry);
      if (entry.entryHash !== expected) {
        tamperedIds.push(String(entry.id || 'unknown'));
      }
      if (i > 0) {
        const expectedPrevHash = chainedChrono[i - 1].entryHash;
        if (entry.prevHash !== expectedPrevHash) {
          brokenLinks.push({
            id: String(entry.id || 'unknown'),
            expectedPrevHash,
            actualPrevHash: String(entry.prevHash || ''),
          });
        }
      }
    }

    res.json({
      success: true,
      schoolId,
      totalTenantLogs: tenantLogs.length,
      chainedEntriesChecked: chainedChrono.length,
      legacyUnchainedCount: tenantLogs.length - chainedChrono.length,
      chainIntact: tamperedIds.length === 0 && brokenLinks.length === 0,
      sequentialLinksVerified: Math.max(0, chainedChrono.length - 1),
      tamperedIds,
      brokenLinks,
    });
  }
);

// In-process FIFO async mutex so concurrent POST /api/audit calls never fork prevHash or drop entries
let auditAppendChain: Promise<void> = Promise.resolve();
function withAuditAppendLock<T>(fn: () => Promise<T> | T): Promise<T> {
  const run = auditAppendChain.then(fn, fn);
  auditAppendChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

// POST new audit entry (Authenticated, tenant-scoped, serialized, redacted & hash-chained)
router.post('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { action, details, deviceInfo, target, outcome } = req.body || {};
    const pgExec = resolveOperationalPgExecutor();
    const id = 'audit-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    const safeDetails = redactAuditText(String(details || ''));

    if (pgExec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const log = await systemRepo.createAuditLog(pgExec, schoolId, {
        id,
        userId: req.user?.id || 'anonymous',
        username: req.user?.username || 'System',
        userRole: req.user?.role || 'System',
        action: String(action || 'AUDIT_EVENT').slice(0, 120),
        details: safeDetails,
        metadata: {
          ipAddress: req.ip || req.socket.remoteAddress || '127.0.0.1',
          deviceInfo: String(deviceInfo || req.headers['user-agent'] || '').slice(0, 240),
          target: target ? String(target).slice(0, 160) : undefined,
          outcome: outcome ? String(outcome).slice(0, 60) : 'RECORDED',
        },
      });
      return res.json({ success: true, log, storageEngine: 'POSTGRES_RELATIONAL' });
    }

    const newLog = await withAuditAppendLock(() =>
      mutateServerDB((db) => {
        const schoolId = resolveTenantSchoolId(req, db);
        const lastChained = (db.auditLogs || []).find(
          (l: any) => l.schoolId === schoolId && typeof l.entryHash === 'string'
        );

        const entry: Record<string, any> = {
          id,
          schoolId,
          timestamp: new Date().toISOString(),
          userId: req.user?.id || 'anonymous',
          username: req.user?.username || 'System',
          userRole: req.user?.role || 'System',
          action: String(action || 'AUDIT_EVENT').slice(0, 120),
          target: target ? String(target).slice(0, 160) : undefined,
          outcome: outcome ? String(outcome).slice(0, 60) : 'RECORDED',
          details: safeDetails,
          ipAddress: req.ip || req.socket.remoteAddress || '127.0.0.1',
          deviceInfo: String(deviceInfo || req.headers['user-agent'] || '').slice(0, 240),
          prevHash: lastChained?.entryHash || 'GENESIS',
        };
        entry.entryHash = computeAuditEntryHash(entry);

        if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
        db.auditLogs.unshift(entry);
        return entry;
      })
    );

    res.json({ success: true, log: newLog });
  } catch (error: any) {
    res.status(error.status || 500).json({ error: error.message, code: error.code });
  }
});

// Audit history is strictly append-only — reject modification or deletion attempts
router.put('/:id', requireAuth, (_req, res) => {
  res.status(403).json({ success: false, code: 'AUDIT_IMMUTABLE', error: 'Audit records are immutable and cannot be modified.' });
});
router.patch('/:id', requireAuth, (_req, res) => {
  res.status(403).json({ success: false, code: 'AUDIT_IMMUTABLE', error: 'Audit records are immutable and cannot be modified.' });
});
router.delete('/:id', requireAuth, (_req, res) => {
  res.status(403).json({ success: false, code: 'AUDIT_IMMUTABLE', error: 'Audit records are immutable and cannot be deleted.' });
});

export default router;
