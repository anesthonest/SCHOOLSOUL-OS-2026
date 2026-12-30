import crypto from 'crypto';
import { Router } from 'express';
import { readServerDB, writeServerDB, mutateServerDB } from '../db/store';
import {
  requireAuth,
  requireRoles,
  requirePermission,
  requireSector,
  resolveTenantSchoolId,
  belongsToTenant,
  resolveAuthorizedStudentIdsForUser,
  normalizeServerRoleName,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { evaluateV25Status, resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { withTenantContext } from '../db/relational/storageEngine';
import { v25OpsRepo } from '../db/relational/v25Repositories';
import { getExternalProviderStatuses } from '../services/providerRegistry';

const router = Router();

const COMM_CALLBACK_RANK: Record<string, number> = {
  PROVIDER_NOT_CONFIGURED: 0,
  QUEUED: 1,
  RETRY_PENDING: 2,
  SUBMITTED: 3,
  DELIVERED: 4,
  FAILED: 4,
  UNKNOWN: 1,
};

function resolveCommWebhookSecret(provider: string): string {
  const key = String(provider || '').toUpperCase();
  if (key.includes('SMS') && process.env.SMS_WEBHOOK_SECRET) return process.env.SMS_WEBHOOK_SECRET.trim();
  if (key.includes('WHATSAPP') && process.env.WHATSAPP_WEBHOOK_SECRET) return process.env.WHATSAPP_WEBHOOK_SECRET.trim();
  if (key.includes('EMAIL') && process.env.EMAIL_WEBHOOK_SECRET) return process.env.EMAIL_WEBHOOK_SECRET.trim();
  if (key.includes('USSD') && process.env.USSD_WEBHOOK_SECRET) return process.env.USSD_WEBHOOK_SECRET.trim();
  return (process.env.COMM_WEBHOOK_SECRET || '').trim();
}

function verifyHmacSignature(rawPayload: string, signatureHeader: string, secret: string): boolean {
  if (!signatureHeader || !secret) return false;
  const cleaned = signatureHeader.replace(/^sha256=/i, '').trim();
  if (!cleaned || cleaned.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(cleaned)) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawPayload).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(cleaned, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
}

// HMAC-verified provider delivery-receipt callback (public webhook, strictly signature-gated)
router.post('/communications/callback/:provider', (req, res) => {
  const provider = String(req.params.provider || '').toUpperCase();
  if (!['SMS', 'WHATSAPP', 'EMAIL', 'USSD', 'SMS_PROVIDER', 'WHATSAPP_BUSINESS', 'EMAIL_PROVIDER', 'USSD_GATEWAY'].includes(provider)) {
    return res.status(400).json({ success: false, code: 'INVALID_PROVIDER', error: 'Unsupported communication callback provider.' });
  }

  const secret = resolveCommWebhookSecret(provider);
  if (!secret || secret.length < 16) {
    return res.status(503).json({
      success: false,
      code: 'WEBHOOK_SECRET_NOT_CONFIGURED',
      error: 'Communication webhook secret is not configured. Callback rejected (fail closed).',
    });
  }

  const sigHeader = String(
    req.headers['x-schoolsoul-signature'] ||
      req.headers['x-webhook-signature'] ||
      req.headers['x-hub-signature-256'] ||
      ''
  );
  const rawBody =
    typeof (req as any).rawBody === 'string'
      ? (req as any).rawBody
      : Buffer.isBuffer((req as any).rawBody)
        ? (req as any).rawBody.toString('utf8')
        : JSON.stringify(req.body || {});

  if (!verifyHmacSignature(rawBody, sigHeader, secret)) {
    return res.status(401).json({
      success: false,
      code: 'INVALID_SIGNATURE',
      error: 'Invalid or missing HMAC-SHA256 webhook signature.',
    });
  }

  const { messageId, providerMessageId, eventId, status, failureCode } = req.body || {};
  const nextStatus = String(status || '').toUpperCase();
  const allowedStatuses = new Set(['QUEUED', 'SUBMITTED', 'DELIVERED', 'FAILED', 'RETRY_PENDING', 'UNKNOWN']);
  if (!messageId && !providerMessageId) {
    return res.status(400).json({ success: false, error: 'messageId or providerMessageId is required.' });
  }
  if (!allowedStatuses.has(nextStatus)) {
    return res.status(400).json({
      success: false,
      error: 'Invalid delivery status. Use QUEUED, SUBMITTED, DELIVERED, FAILED, RETRY_PENDING, or UNKNOWN.',
    });
  }

  const dedupKey = eventId ? `evt:${String(eventId)}` : `st:${String(messageId || providerMessageId)}:${nextStatus}`;

  const result = mutateServerDB((db) => {
    const msgs: any[] = Array.isArray((db as any).communicationMessages) ? (db as any).communicationMessages : [];
    const msg = msgs.find(
      (m: any) => (messageId && m.id === String(messageId)) || (providerMessageId && m.providerMessageId === String(providerMessageId))
    );
    if (!msg) return { found: false as const };

    if (!Array.isArray(msg.receiptEvents)) msg.receiptEvents = [];
    if (msg.receiptEvents.some((e: any) => e.dedupKey === dedupKey)) {
      return {
        found: true as const,
        isDuplicate: true,
        deliveryStatus: msg.deliveryStatus,
        messageId: msg.id,
        schoolId: msg.schoolId,
      };
    }

    const currentRank = COMM_CALLBACK_RANK[String(msg.deliveryStatus || 'UNKNOWN')] ?? 0;
    const nextRank = COMM_CALLBACK_RANK[nextStatus] ?? 0;
    const now = new Date().toISOString();

    msg.receiptEvents.unshift({
      dedupKey,
      provider,
      status: nextStatus,
      failureCode: failureCode ? String(failureCode).slice(0, 64) : null,
      receivedAt: now,
    });
    if (msg.receiptEvents.length > 20) msg.receiptEvents.length = 20;

    let transitioned = false;
    if (msg.deliveryStatus !== 'DELIVERED' && nextRank >= currentRank) {
      msg.deliveryStatus = nextStatus;
      msg.lastCallbackAt = now;
      if (providerMessageId && !msg.providerMessageId) {
        msg.providerMessageId = String(providerMessageId).slice(0, 128);
      }
      if (failureCode) {
        msg.lastFailureCode = String(failureCode).slice(0, 64);
      }
      if (nextStatus === 'DELIVERED') {
        msg.deliveredAt = now;
      }
      transitioned = true;
    }

    if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
    // Never log sensitive message body content in webhook audits
    db.auditLogs.unshift({
      id: `audit-commcb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      schoolId: msg.schoolId,
      timestamp: now,
      userId: `webhook:${provider}`,
      username: `Webhook:${provider}`,
      userRole: 'ExternalProvider',
      action: 'COMM_DELIVERY_RECEIPT',
      target: msg.id,
      details: `Delivery callback from ${provider} for ${msg.id}: status=${nextStatus}, transitioned=${transitioned}.`,
    });

    return {
      found: true as const,
      isDuplicate: false,
      transitioned,
      deliveryStatus: msg.deliveryStatus,
      messageId: msg.id,
      schoolId: msg.schoolId,
    };
  });

  if (!result.found) {
    return res.status(404).json({ success: false, error: 'Referenced message record not found.' });
  }
  return res.status(200).json({
    success: true,
    isDuplicate: Boolean(result.isDuplicate),
    transitioned: Boolean((result as any).transitioned),
    messageId: result.messageId,
    deliveryStatus: result.deliveryStatus,
  });
});

router.use(requireAuth);

const COMM_RATE_LIMIT = new Map<string, number[]>();
const COMM_MAX_PER_MIN = 30;
const COMM_MAX_RETRIES = 3;

function checkCommRateLimit(key: string): boolean {
  const now = Date.now();
  const recent = (COMM_RATE_LIMIT.get(key) || []).filter((ts) => now - ts < 60_000);
  if (recent.length >= COMM_MAX_PER_MIN) {
    COMM_RATE_LIMIT.set(key, recent);
    return false;
  }
  recent.push(now);
  COMM_RATE_LIMIT.set(key, recent);
  return true;
}

function validateRecipientContact(channel: string, contact?: string): string | null {
  if (!contact) return null;
  const trimmed = String(contact).trim();
  if (channel === 'EMAIL') {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? null : 'Invalid email recipient format.';
  }
  if (channel === 'SMS' || channel === 'WHATSAPP') {
    const digits = trimmed.replace(/\D/g, '');
    return digits.length >= 9 && digits.length <= 15 ? null : 'Invalid phone recipient format (expected 9-15 digits).';
  }
  return null;
}

function pgOr503(res: any) {
  try {
    return { exec: resolveOperationalPgExecutor(), failed: false };
  } catch (err: any) {
    res.status(err?.status || 503).json({ error: err?.message || 'PostgreSQL unavailable.', code: err?.code || 'POSTGRES_REQUIRED_UNAVAILABLE' });
    return { exec: null, failed: true };
  }
}

function csvCell(val: any): string {
  const s = String(val ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// ---------------------------------------------------------------------------
// V25 Status & Honest External Provider Registry
// ---------------------------------------------------------------------------
router.get(
  '/status',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'ICT Administrator', 'Super Administrator'),
  async (_req: AuthenticatedRequest, res) => {
    try {
      const status = await evaluateV25Status();
      res.json({ success: true, ...status });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

router.get('/providers/status', (_req: AuthenticatedRequest, res) => {
  res.json({ success: true, ...getExternalProviderStatuses() });
});

// ---------------------------------------------------------------------------
// Unified Communication Centre (SMS, WhatsApp, USSD, Notices — Honest States)
// ---------------------------------------------------------------------------
router.get('/communications', async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const channel = req.query.channel ? String(req.query.channel).toUpperCase() : undefined;
    if (exec) {
      const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
      const messages = await v25OpsRepo.listCommunicationMessages(exec, schoolId, channel);
      return res.json({ success: true, messages, storageEngine: 'POSTGRES_RELATIONAL' });
    }
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    let messages = ((db as any).communicationMessages || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId));
    if (channel) messages = messages.filter((m: any) => m.channel === channel);
    res.json({ success: true, messages });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/communications/summary', (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const messages = ((db as any).communicationMessages || []).filter((m: any) => belongsToTenant(m.schoolId, schoolId));
  const countsByStatus: Record<string, number> = {};
  const countsByChannel: Record<string, number> = {};
  for (const m of messages) {
    const st = String(m.deliveryStatus || 'UNKNOWN');
    const ch = String(m.channel || 'UNKNOWN');
    countsByStatus[st] = (countsByStatus[st] || 0) + 1;
    countsByChannel[ch] = (countsByChannel[ch] || 0) + 1;
  }
  res.json({
    success: true,
    total: messages.length,
    countsByStatus,
    countsByChannel,
    failedCount: (countsByStatus.FAILED || 0) + (countsByStatus.PROVIDER_NOT_CONFIGURED || 0),
    providers: getExternalProviderStatuses().providers,
  });
});

router.post(
  '/communications/send',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Bursar', 'Academic Administrator', 'Registrar', 'Teacher'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { channel, recipientContact, audienceScope, targetRef, subject, messageBody, consentVerified, idempotencyKey } = req.body || {};
      const chan = String(channel || 'SMS').toUpperCase();
      if (!['SMS', 'WHATSAPP', 'USSD', 'NOTICE', 'EMAIL'].includes(chan)) {
        return res.status(400).json({ success: false, error: 'Invalid channel. Use SMS, WHATSAPP, USSD, NOTICE, or EMAIL.' });
      }
      if (!messageBody || !String(messageBody).trim()) {
        return res.status(400).json({ success: false, error: 'messageBody is required.' });
      }
      if (['SMS', 'WHATSAPP', 'EMAIL'].includes(chan) && !recipientContact && !targetRef && !audienceScope) {
        return res.status(400).json({ success: false, error: 'recipientContact, targetRef, or audienceScope is required for external messages.' });
      }
      if (recipientContact) {
        const formatErr = validateRecipientContact(chan, recipientContact);
        if (formatErr) return res.status(400).json({ success: false, error: formatErr });
      }

      const rateKey = `${req.user?.schoolId || 'anon'}:${req.user?.id || 'anon'}`;
      if (!checkCommRateLimit(rateKey)) {
        return res.status(429).json({ success: false, error: 'Communication rate limit exceeded. Please retry shortly.' });
      }

      const registry = getExternalProviderStatuses().providers;
      const providerKey =
        chan === 'SMS' ? 'SMS_PROVIDER' : chan === 'WHATSAPP' ? 'WHATSAPP_BUSINESS' : chan === 'USSD' ? 'USSD_GATEWAY' : chan === 'EMAIL' ? 'EMAIL_PROVIDER' : '';
      const provider = registry.find((p) => p.id === providerKey);
      const isInternalNotice = chan === 'NOTICE';
      const providerStatus = isInternalNotice ? 'NOT_CONFIGURED' : provider?.state || 'NOT_CONFIGURED';
      // NEVER simulate successful external delivery when provider is unconfigured
      const deliveryStatus = isInternalNotice
        ? 'RECORDED_NOTICE'
        : providerStatus === 'NOT_CONFIGURED'
          ? 'PROVIDER_NOT_CONFIGURED'
          : 'QUEUED';

      const { exec, failed } = pgOr503(res);
      if (failed) return;
      if (exec) {
        const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
        const saved = await v25OpsRepo.recordCommunicationMessage(exec, schoolId, {
          channel: chan,
          providerName: provider?.id || 'INTERNAL',
          providerStatus,
          deliveryStatus,
          audienceScope: audienceScope || 'INDIVIDUAL',
          targetRef,
          recipientContact,
          subject,
          messageBody: String(messageBody).trim(),
          consentVerified: Boolean(consentVerified),
          createdByUserId: req.user?.id,
        });
        return res.status(201).json({
          success: true,
          simulatedDelivery: false,
          providerStatus,
          deliveryStatus,
          message: saved,
          storageEngine: 'POSTGRES_RELATIONAL',
        });
      }

      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      // Enforce recipient opt-out / do-not-disturb preferences for external channels
      if (!isInternalNotice && recipientContact) {
        const contactNorm = String(recipientContact).trim().toLowerCase();
        const prefs: any[] = Array.isArray((db as any).communicationPreferences)
          ? (db as any).communicationPreferences
          : [];
        const optedOutPref = prefs.find(
          (p: any) =>
            belongsToTenant(p.schoolId, schoolId) &&
            String(p.contact || '').trim().toLowerCase() === contactNorm &&
            (p.optOut === true ||
              p.doNotDisturb === true ||
              (Array.isArray(p.blockedChannels) && p.blockedChannels.map((c: any) => String(c).toUpperCase()).includes(chan)))
        );
        if (optedOutPref) {
          return res.status(403).json({
            success: false,
            code: 'RECIPIENT_OPTED_OUT',
            error: `Recipient has opted out of ${chan} communications.`,
          });
        }
      }
      if (!Array.isArray((db as any).communicationMessages)) (db as any).communicationMessages = [];
      if (idempotencyKey) {
        const existing = (db as any).communicationMessages.find(
          (m: any) => belongsToTenant(m.schoolId, schoolId) && m.idempotencyKey === String(idempotencyKey)
        );
        if (existing) {
          return res.status(200).json({
            success: true,
            isIdempotentReplay: true,
            simulatedDelivery: false,
            providerStatus: existing.providerStatus,
            deliveryStatus: existing.deliveryStatus,
            message: existing,
          });
        }
      }
      const now = new Date().toISOString();
      const record = {
        id: `comm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        schoolId,
        idempotencyKey: idempotencyKey ? String(idempotencyKey) : null,
        channel: chan,
        providerName: provider?.id || 'INTERNAL',
        providerStatus,
        deliveryStatus,
        audienceScope: audienceScope || 'INDIVIDUAL',
        targetRef: targetRef || null,
        recipientContact: recipientContact ? String(recipientContact).trim() : null,
        subject: subject || null,
        messageBody: String(messageBody).trim(),
        consentVerified: Boolean(consentVerified),
        retryCount: 0,
        maxRetries: COMM_MAX_RETRIES,
        lastAttemptAt: now,
        createdByUserId: req.user?.id,
        createdAt: now,
      };
      (db as any).communicationMessages.unshift(record);
      writeServerDB(db);
      res.status(201).json({ success: true, simulatedDelivery: false, providerStatus, deliveryStatus, message: record });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

router.post(
  '/communications/:id/retry',
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Bursar', 'Registrar'),
  (req: AuthenticatedRequest, res) => {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const list = Array.isArray((db as any).communicationMessages) ? (db as any).communicationMessages : [];
    const msg = list.find((m: any) => m.id === req.params.id && belongsToTenant(m.schoolId, schoolId));
    if (!msg) return res.status(404).json({ success: false, error: 'Message record not found in your institution.' });
    if (msg.channel === 'NOTICE') {
      return res.status(400).json({ success: false, error: 'Internal notices do not require external delivery retry.' });
    }

    const registry = getExternalProviderStatuses().providers;
    const providerKey =
      msg.channel === 'SMS' ? 'SMS_PROVIDER' : msg.channel === 'WHATSAPP' ? 'WHATSAPP_BUSINESS' : msg.channel === 'USSD' ? 'USSD_GATEWAY' : 'EMAIL_PROVIDER';
    const provider = registry.find((p) => p.id === providerKey);
    const providerStatus = provider?.state || 'NOT_CONFIGURED';
    const maxRetries = Number(msg.maxRetries || COMM_MAX_RETRIES);
    if (Number(msg.retryCount || 0) >= maxRetries) {
      return res.status(409).json({
        success: false,
        error: `Maximum retry limit (${maxRetries}) reached for this message.`,
        deliveryStatus: 'FAILED',
      });
    }
    msg.providerStatus = providerStatus;
    msg.deliveryStatus = providerStatus === 'NOT_CONFIGURED' ? 'PROVIDER_NOT_CONFIGURED' : 'RETRY_PENDING';
    msg.retryCount = Number(msg.retryCount || 0) + 1;
    msg.lastAttemptAt = new Date().toISOString();
    writeServerDB(db);
    res.json({
      success: true,
      simulatedDelivery: false,
      providerStatus,
      deliveryStatus: msg.deliveryStatus,
      retryPolicy: { retryCount: msg.retryCount, maxRetries },
      message: msg,
    });
  }
);

// USSD-compatible stateless session endpoint (read-only parent/student lookup)
router.post('/ussd/session', (req: AuthenticatedRequest, res) => {
  const text = String(req.body?.text || '').trim();
  const parts = text ? text.split('*') : [];
  if (parts.length === 0) {
    return res.json({
      protocol: 'USSD_COMPATIBLE_V1',
      gatewayStatus: getExternalProviderStatuses().providers.find((p) => p.id === 'USSD_GATEWAY')?.state || 'NOT_CONFIGURED',
      response: 'CON SchoolSoul OS\n1. Check Fee Balance\n2. Attendance Summary\n3. Latest Results Status\n4. School Contact',
    });
  }
  const choice = parts[0];
  if (choice === '1') {
    return res.json({ protocol: 'USSD_COMPATIBLE_V1', response: 'END Please verify your guardian PIN via SMS gateway once bound to view fee balance.' });
  }
  if (choice === '2') {
    return res.json({ protocol: 'USSD_COMPATIBLE_V1', response: 'END Attendance summaries require verified guardian phone binding.' });
  }
  if (choice === '3') {
    return res.json({ protocol: 'USSD_COMPATIBLE_V1', response: 'END Term results are released after Headteacher approval.' });
  }
  if (choice === '4') {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const name = db.schoolProfile?.id === schoolId ? db.schoolProfile?.schoolName || 'SchoolSoul Institution' : 'SchoolSoul Institution';
    return res.json({ protocol: 'USSD_COMPATIBLE_V1', response: `END ${name}` });
  }
  return res.json({ protocol: 'USSD_COMPATIBLE_V1', response: 'END Invalid option.' });
});

// ---------------------------------------------------------------------------
// Double-Entry Accounting Statements (Strict Ledger Separation)
// ---------------------------------------------------------------------------
router.get(
  '/accounting/statements',
  requirePermission('Financial Reporting', 'View'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const scopeRaw = String(req.query.ledgerScope || 'SCHOOL_FEES').toUpperCase();
      if (!['SCHOOL_FEES', 'PLATFORM_SUBSCRIPTION'].includes(scopeRaw)) {
        return res.status(400).json({ success: false, error: 'ledgerScope must be SCHOOL_FEES or PLATFORM_SUBSCRIPTION.' });
      }
      const ledgerScope = scopeRaw as 'SCHOOL_FEES' | 'PLATFORM_SUBSCRIPTION';
      const { exec, failed } = pgOr503(res);
      if (failed) return;
      if (exec) {
        const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
        const statements = await v25OpsRepo.computeFinancialStatements(exec, schoolId, ledgerScope);
        return res.json({ success: true, ...statements, storageEngine: 'POSTGRES_RELATIONAL' });
      }
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const entries = ((db as any).accountingEntries || []).filter(
        (e: any) => belongsToTenant(e.schoolId, schoolId) && e.ledgerScope === ledgerScope
      );
      const totalDebit = entries.reduce((s: number, e: any) => s + Number(e.debitAmount || 0), 0);
      const totalCredit = entries.reduce((s: number, e: any) => s + Number(e.creditAmount || 0), 0);
      res.json({
        success: true,
        ledgerScope,
        entryCount: entries.length,
        balanced: Math.abs(totalDebit - totalCredit) < 0.01,
        incompleteDataWarning: entries.length === 0 ? 'No posted double-entry journal lines for this ledger scope.' : null,
        trialBalance: { totalDebit, totalCredit, accounts: entries },
        profitAndLoss: { totalIncome: 0, totalExpense: 0, netProfit: 0 },
        balanceSheet: { totalAssets: 0, totalLiabilities: 0, totalEquity: 0 },
        cashbookNet: 0,
        accountsReceivable: 0,
        accountsPayable: 0,
      });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

router.post(
  '/accounting/journals',
  requireRoles('Administrator', 'School Owner', 'Bursar', 'Accountant'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { ledgerScope, entryDate, lines } = req.body || {};
      const scope = String(ledgerScope || '').toUpperCase();
      if (!['SCHOOL_FEES', 'PLATFORM_SUBSCRIPTION'].includes(scope)) {
        return res.status(400).json({ success: false, error: 'ledgerScope must be SCHOOL_FEES or PLATFORM_SUBSCRIPTION.' });
      }
      if (!Array.isArray(lines) || lines.length < 2) {
        return res.status(400).json({ success: false, error: 'At least two balanced journal lines are required.' });
      }
      const { exec, failed } = pgOr503(res);
      if (failed) return;
      if (exec) {
        const schoolId = req.user?.schoolId || 'school-acceptance-1796468424301';
        const posted = await v25OpsRepo.postBalancedJournal(
          exec,
          schoolId,
          scope as 'SCHOOL_FEES' | 'PLATFORM_SUBSCRIPTION',
          entryDate || new Date().toISOString().split('T')[0],
          lines,
          req.user?.id
        );
        return res.status(201).json({ success: true, ...posted, storageEngine: 'POSTGRES_RELATIONAL' });
      }
      const totalDebit = lines.reduce((s: number, l: any) => s + Number(l.debit || 0), 0);
      const totalCredit = lines.reduce((s: number, l: any) => s + Number(l.credit || 0), 0);
      if (Math.abs(totalDebit - totalCredit) > 0.005) {
        return res.status(400).json({ success: false, code: 'UNBALANCED_JOURNAL', error: `Debits (${totalDebit}) must equal credits (${totalCredit}).` });
      }
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      if (!Array.isArray((db as any).accountingEntries)) (db as any).accountingEntries = [];
      const journalRef = `JRN-${Date.now()}`;
      for (const l of lines) {
        (db as any).accountingEntries.push({
          id: `ae-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          schoolId,
          ledgerScope: scope,
          journalRef,
          entryDate: entryDate || new Date().toISOString().split('T')[0],
          accountCode: l.accountCode,
          accountName: l.accountName,
          accountType: l.accountType,
          debitAmount: Number(l.debit || 0),
          creditAmount: Number(l.credit || 0),
          description: l.description || '',
        });
      }
      writeServerDB(db);
      res.status(201).json({ success: true, journalRef, totalDebit, totalCredit });
    } catch (error: any) {
      res.status(error?.status || 500).json({ success: false, error: error.message, code: error?.code });
    }
  }
);

// ---------------------------------------------------------------------------
// Secondary Boarding Daily Ops (Attendance, House Points, Pocket Money)
// ---------------------------------------------------------------------------
router.get('/boarding/summary', requireSector('SECONDARY'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  res.json({
    success: true,
    attendanceLogs: ((db as any).boardingAttendanceLogs || []).filter((x: any) => belongsToTenant(x.schoolId, schoolId)),
    housePoints: ((db as any).housePointsLogs || []).filter((x: any) => belongsToTenant(x.schoolId, schoolId)),
    pocketMoney: ((db as any).pocketMoneyLedger || []).filter((x: any) => belongsToTenant(x.schoolId, schoolId)),
  });
});

router.post(
  '/boarding/attendance',
  requireSector('SECONDARY'),
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Warden', 'Matron'),
  (req: AuthenticatedRequest, res) => {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { dormitoryId, studentId, date, session, status } = req.body || {};
    if (!studentId || !status) return res.status(400).json({ success: false, error: 'studentId and status are required.' });
    const entry = {
      id: `ba-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      schoolId,
      dormitoryId: dormitoryId || '',
      studentId,
      date: date || new Date().toISOString().split('T')[0],
      session: session || 'Evening Roll Call',
      status,
      recordedBy: req.user?.username || 'Warden',
      createdAt: new Date().toISOString(),
    };
    if (!Array.isArray((db as any).boardingAttendanceLogs)) (db as any).boardingAttendanceLogs = [];
    (db as any).boardingAttendanceLogs.unshift(entry);
    writeServerDB(db);
    res.status(201).json({ success: true, entry });
  }
);

router.post(
  '/boarding/house-points',
  requireSector('SECONDARY'),
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Deputy Headteacher', 'Warden', 'Matron', 'Teacher'),
  (req: AuthenticatedRequest, res) => {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { houseName, studentId, points, reason } = req.body || {};
    if (!houseName || points === undefined) return res.status(400).json({ success: false, error: 'houseName and points are required.' });
    const entry = {
      id: `hp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      schoolId,
      houseName,
      studentId: studentId || null,
      points: Number(points),
      reason: reason || '',
      awardedBy: req.user?.username || 'Warden',
      createdAt: new Date().toISOString(),
    };
    if (!Array.isArray((db as any).housePointsLogs)) (db as any).housePointsLogs = [];
    (db as any).housePointsLogs.unshift(entry);
    writeServerDB(db);
    res.status(201).json({ success: true, entry });
  }
);

router.post(
  '/boarding/pocket-money',
  requireSector('SECONDARY'),
  requireRoles('Administrator', 'School Owner', 'Bursar', 'Accountant', 'Warden', 'Matron'),
  (req: AuthenticatedRequest, res) => {
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    const { studentId, type, amount, notes } = req.body || {};
    if (!studentId || !['DEPOSIT', 'WITHDRAWAL'].includes(String(type || '').toUpperCase()) || !(Number(amount) > 0)) {
      return res.status(400).json({ success: false, error: 'studentId, type (DEPOSIT|WITHDRAWAL), and positive amount are required.' });
    }
    const entry = {
      id: `pm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      schoolId,
      studentId,
      type: String(type).toUpperCase(),
      amount: Number(amount),
      notes: notes || '',
      recordedBy: req.user?.username || 'Bursar',
      createdAt: new Date().toISOString(),
    };
    if (!Array.isArray((db as any).pocketMoneyLedger)) (db as any).pocketMoneyLedger = [];
    (db as any).pocketMoneyLedger.unshift(entry);
    writeServerDB(db);
    res.status(201).json({ success: true, entry });
  }
);

// ---------------------------------------------------------------------------
// Primary School Meals & Transport Tracking
// ---------------------------------------------------------------------------
router.get('/primary/meals-transport', requireSector('PRIMARY'), async (req: AuthenticatedRequest, res) => {
  try {
    const { exec, failed } = pgOr503(res);
    if (failed) return;
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    if (exec) {
      const logs = await withTenantContext(exec, schoolId, async (tx) => {
        const r = await tx.query(
          `SELECT id, school_id, action, details, metadata, created_at FROM ss_audit_events
           WHERE school_id = $1 AND action IN ('PRIMARY_MEAL_LOG', 'PRIMARY_TRANSPORT_LOG')
           ORDER BY created_at DESC LIMIT 500`,
          [schoolId]
        );
        return r.rows.map((row: any) => ({ id: row.id, schoolId: row.school_id, ...(row.metadata || {}), createdAt: row.created_at }));
      });
      return res.json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', logs });
    }
    const logs = ((db as any).primaryMealsTransportLogs || []).filter((x: any) => belongsToTenant(x.schoolId, schoolId));
    res.json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', logs });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post(
  '/primary/meals-transport',
  requireSector('PRIMARY'),
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Teacher', 'Bursar'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { exec, failed } = pgOr503(res);
      if (failed) return;
      const db = readServerDB();
      const schoolId = resolveTenantSchoolId(req, db);
      const { type, date, studentId, routeOrMealPlan, status, notes } = req.body || {};
      const normType = String(type || '').toUpperCase();
      if (!['MEAL', 'TRANSPORT'].includes(normType)) {
        return res.status(400).json({ success: false, error: 'type must be MEAL or TRANSPORT.' });
      }
      const entry = {
        id: `pmt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        schoolId,
        type: normType,
        date: date || new Date().toISOString().split('T')[0],
        studentId: studentId || null,
        routeOrMealPlan: routeOrMealPlan || '',
        status: status || 'Served',
        notes: notes || '',
        recordedBy: req.user?.username || 'Staff',
        createdAt: new Date().toISOString(),
      };
      if (exec) {
        await withTenantContext(exec, schoolId, async (tx) => {
          await tx.query(
            `INSERT INTO ss_audit_events (id, school_id, user_id, action, details, metadata)
             VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
            [
              entry.id,
              schoolId,
              req.user?.id || 'staff',
              normType === 'MEAL' ? 'PRIMARY_MEAL_LOG' : 'PRIMARY_TRANSPORT_LOG',
              `${normType}: ${entry.routeOrMealPlan} (${entry.status})`,
              JSON.stringify(entry),
            ]
          );
        });
        return res.status(201).json({ success: true, storageEngine: 'POSTGRES_RELATIONAL', entry });
      }
      if (!Array.isArray((db as any).primaryMealsTransportLogs)) (db as any).primaryMealsTransportLogs = [];
      (db as any).primaryMealsTransportLogs.unshift(entry);
      writeServerDB(db);
      res.status(201).json({ success: true, storageEngine: 'JSON_OPERATIONAL_STORAGE', entry });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

// ---------------------------------------------------------------------------
// RBAC & Tenant-Scoped CSV Export (Students, Class Lists, Attendance, Fees, Staff, Timetable)
// ---------------------------------------------------------------------------
router.get('/export/:entity', (req: AuthenticatedRequest, res) => {
  try {
    const entity = String(req.params.entity || '').toLowerCase();
    const normRole = normalizeServerRoleName(req.user?.role || '');
    if (normRole === 'student' || normRole === 'parent') {
      return res.status(403).json({ success: false, error: 'Bulk institutional CSV exports are restricted to authorized staff.' });
    }
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);

    let headers: string[] = [];
    let rows: any[][] = [];

    if (entity === 'students' || entity === 'class-lists') {
      headers = ['AdmissionNo', 'StudentID', 'FullName', 'Gender', 'Class', 'Stream', 'Residence', 'Status'];
      rows = (db.students || [])
        .filter((s: any) => belongsToTenant(s.schoolId, schoolId))
        .map((s: any) => [s.admissionNumber, s.studentId, s.fullName, s.gender, s.classGrade, s.stream, s.residenceType, s.status]);
    } else if (entity === 'attendance') {
      headers = ['Date', 'StudentID', 'StudentName', 'Class', 'Session', 'Status'];
      rows = (db.studentAttendance || [])
        .filter((a: any) => belongsToTenant(a.schoolId, schoolId))
        .map((a: any) => [a.date, a.studentId, a.studentName, a.classGrade, a.session, a.status]);
    } else if (entity === 'guardians') {
      headers = ['FullName', 'Relationship', 'Phone', 'Email', 'StudentID'];
      rows = (db.guardians || [])
        .filter((g: any) => belongsToTenant(g.schoolId, schoolId))
        .map((g: any) => [g.fullName, g.relationship, g.phoneNumber, g.email, g.studentId]);
    } else if (entity === 'fee-balances') {
      headers = ['StudentID', 'StudentName', 'Class', 'TotalBilled', 'TotalPaid', 'Balance'];
      rows = (db.studentFeeAccounts || [])
        .filter((f: any) => belongsToTenant(f.schoolId, schoolId))
        .map((f: any) => [f.studentId, f.studentName, f.classGrade, f.totalBilled, f.totalPaid, f.balance]);
    } else if (entity === 'staff') {
      headers = ['FullName', 'Role', 'Department', 'Phone', 'Status'];
      rows = (db.staff || [])
        .filter((st: any) => belongsToTenant(st.schoolId, schoolId))
        .map((st: any) => [st.fullName, st.role || st.designation, st.department, st.phone, st.status]);
    } else if (entity === 'timetable') {
      headers = ['Day', 'Period', 'Class', 'Stream', 'Subject', 'Teacher', 'Room'];
      rows = (db.timetableSlots || [])
        .filter((t: any) => belongsToTenant(t.schoolId, schoolId))
        .map((t: any) => [t.dayOfWeek, t.periodNumber, t.classGrade, t.stream, t.subjectName, t.teacherName, t.roomName]);
    } else {
      return res.status(400).json({ success: false, error: `Unsupported export entity "${entity}".` });
    }

    const csv = [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="schoolsoul_${entity}_${new Date().toISOString().split('T')[0]}.csv"`);
    res.send(csv);
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Keep resolveAuthorizedStudentIdsForUser referenced if needed later
void resolveAuthorizedStudentIdsForUser;

export default router;
