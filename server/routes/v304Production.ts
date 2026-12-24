/**
 * SchoolSoul OS — V30.4 Production Readiness, Postgres Inventory, Backup & Webhook Guard Routes
 * Mounted at /api/v304 — strictly authenticated & RBAC-gated. Never exposes secret values.
 */

import { Router, type Response } from 'express';
import {
  requireAuth,
  requireRoles,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import {
  evaluateV304PilotReadiness,
  resolveCommunicationChannelState,
  verifyAndGuardWebhook,
  type FinancialDomain,
} from '../services/v304OperationsHub';
import { getV304PostgresInventorySummary } from '../db/relational/v304MigrationTooling';
import {
  getOffsiteBackupConfiguration,
  evaluateBackupRetentionPreview,
} from '../services/backupOperationsService';
import { readServerDB } from '../db/store';

const router = Router();
const ADMIN_ROLES = [
  'Administrator',
  'School Owner',
  'Head Teacher',
  'Headteacher',
  'ICT Administrator',
  'Super Administrator',
];

const diagnosticIdempotencyKeys = new Set<string>();

router.get('/readiness', requireAuth, requireRoles(...ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  res.json({
    success: true,
    ...evaluateV304PilotReadiness(),
  });
});

router.get('/postgres/inventory', requireAuth, requireRoles(...ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  res.json({
    success: true,
    ...getV304PostgresInventorySummary(),
  });
});

router.get('/backups/inventory', requireAuth, requireRoles(...ADMIN_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  const db: any = readServerDB();
  const alerts = Array.isArray(db.backupFailureAlerts) ? db.backupFailureAlerts.slice(0, 25) : [];
  const entries = Array.isArray(db.v304BackupInventory) ? db.v304BackupInventory : [];
  res.json({
    success: true,
    offsite: getOffsiteBackupConfiguration(),
    inventoryCount: entries.length,
    inventory: entries,
    retentionPreview: evaluateBackupRetentionPreview(entries, 14),
    recentFailureAlerts: alerts,
  });
});

router.get('/communications/states', requireAuth, requireRoles(...ADMIN_ROLES, 'Bursar', 'Deputy Headteacher'), (_req: AuthenticatedRequest, res: Response) => {
  res.json({
    success: true,
    channels: [
      resolveCommunicationChannelState('IN_APP'),
      resolveCommunicationChannelState('SMS'),
      resolveCommunicationChannelState('WHATSAPP'),
      resolveCommunicationChannelState('EMAIL'),
    ],
  });
});

router.post('/payments/webhook-verify-check', requireAuth, requireRoles(...ADMIN_ROLES, 'Bursar'), (req: AuthenticatedRequest, res: Response) => {
  const body = req.body || {};
  const allowedDomains: FinancialDomain[] = ['SCHOOL_FEES', 'SCHOOL_MARKET', 'PLATFORM_SUBSCRIPTION'];
  const domain: FinancialDomain = allowedDomains.includes(body.domain) ? body.domain : 'SCHOOL_FEES';
  const provider = ['PESAPAL', 'MTN_MOMO', 'AIRTEL_MONEY', 'BANK_TRANSFER'].includes(body.provider)
    ? body.provider
    : 'PESAPAL';

  const result = verifyAndGuardWebhook(
    {
      domain,
      provider,
      rawBody: typeof body.payload === 'string' ? body.payload : JSON.stringify(body.payload || {}),
      signatureHeader: typeof body.signatureHeader === 'string' ? body.signatureHeader : undefined,
      idempotencyKey: typeof body.idempotencyKey === 'string' ? body.idempotencyKey : undefined,
      secretEnvValue:
        provider === 'PESAPAL'
          ? process.env.PESAPAL_WEBHOOK_SECRET
          : provider === 'MTN_MOMO'
          ? process.env.MTN_MOMO_WEBHOOK_SECRET
          : provider === 'AIRTEL_MONEY'
          ? process.env.AIRTEL_MONEY_WEBHOOK_SECRET
          : process.env.BANK_WEBHOOK_SECRET,
    },
    diagnosticIdempotencyKeys
  );

  res.status(result.httpStatus).json({
    success: false,
    diagnosticOnly: true,
    ...result,
  });
});

export default router;
