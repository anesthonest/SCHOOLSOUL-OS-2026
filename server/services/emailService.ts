/**
 * SchoolSoul OS — V37.0 Email Provider Integration, Templates, Queue, Idempotency & Honest Delivery Tracker
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * - Supports Resend HTTPS API (zero extra dependency) and detects SendGrid / SMTP configs honestly.
 * - Never exposes API keys in logs, API responses, or audit trails.
 * - Strictly distinguishes QUEUED | PROVIDER_ACCEPTED | DELIVERED_CONFIRMED | FAILED | BLOCKED_UNCONFIGURED.
 * - Never confuses a queued message with a delivered email.
 */

import crypto from 'crypto';

export type EmailDeliveryState =
  | 'QUEUED'
  | 'PROVIDER_ACCEPTED'
  | 'DELIVERED_CONFIRMED'
  | 'FAILED'
  | 'BLOCKED_UNCONFIGURED';

export type EmailTemplateKey =
  | 'ADMIN_TEST'
  | 'WELCOME_PILOT'
  | 'PASSWORD_RESET'
  | 'OFFICIAL_RECEIPT'
  | 'ATTENDANCE_ALERT';

export interface EmailTemplateDef {
  key: EmailTemplateKey;
  label: string;
  subjectTemplate: string;
  textTemplate: string;
}

export interface EmailQueueRecord {
  id: string;
  idempotencyKey: string;
  schoolId: string;
  templateKey: EmailTemplateKey;
  recipientMasked: string;
  subject: string;
  provider: string;
  status: EmailDeliveryState;
  attempts: number;
  maxAttempts: number;
  providerMessageId: string | null;
  lastError: string | null;
  queuedAt: string;
  updatedAt: string;
  acceptedAt: string | null;
  deliveredAt: string | null;
}

export interface EmailAuditEntry {
  id: string;
  queueId: string;
  action: string;
  status: EmailDeliveryState;
  provider: string;
  detail: string;
  timestamp: string;
}

export const EMAIL_TEMPLATES: EmailTemplateDef[] = [
  {
    key: 'ADMIN_TEST',
    label: 'Administrator Delivery Verification Test',
    subjectTemplate: 'SchoolSoul OS — Staging Email Verification',
    textTemplate: 'This is a verification email confirming SchoolSoul OS outbound email connectivity for {{schoolName}}.',
  },
  {
    key: 'WELCOME_PILOT',
    label: 'Pilot School Welcome & Onboarding',
    subjectTemplate: 'Welcome to SchoolSoul OS — {{schoolName}}',
    textTemplate: 'Your dedicated tenant for {{schoolName}} has been initialized. Follow your administrator onboarding steps to complete setup.',
  },
  {
    key: 'PASSWORD_RESET',
    label: 'Account Password Reset',
    subjectTemplate: 'SchoolSoul OS — Password Reset Request',
    textTemplate: 'A password reset was requested for your account. Reference: {{reference}}. If you did not request this, contact your administrator.',
  },
  {
    key: 'OFFICIAL_RECEIPT',
    label: 'Official School Fee Receipt',
    subjectTemplate: 'Official Fee Receipt — {{reference}}',
    textTemplate: 'Payment receipt {{reference}} has been recorded for {{schoolName}}. Amount: {{amount}}.',
  },
  {
    key: 'ATTENDANCE_ALERT',
    label: 'Guardian Attendance Alert',
    subjectTemplate: 'Attendance Notice — {{schoolName}}',
    textTemplate: 'An attendance update has been logged for {{studentName}} on {{date}}.',
  },
];

const emailQueue: EmailQueueRecord[] = [];
const emailByIdempotencyKey = new Map<string, EmailQueueRecord>();
const emailAuditLog: EmailAuditEntry[] = [];
const schoolSendTimestamps = new Map<string, number[]>();
const recipientSendTimestamps = new Map<string, number[]>();

export const EMAIL_RATE_LIMITS = {
  maxPerMinutePerSchool: 20,
  maxPerHourPerRecipient: 5,
};

function maskEmail(email: string): string {
  const clean = (email || '').trim();
  const at = clean.indexOf('@');
  if (at <= 1) return '***';
  return `${clean.slice(0, 2)}***${clean.slice(at)}`;
}

function renderTemplate(tpl: string, vars: Record<string, string>, stripNewlines = false): string {
  const rendered = tpl.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(vars[k] ?? ''));
  return stripNewlines ? rendered.replace(/[\r\n]+/g, ' ').trim() : rendered;
}

export function validateEmailTemplate(
  templateKey: EmailTemplateKey,
  vars: Record<string, string> = {}
): { valid: boolean; missingPlaceholders: string[] } {
  const tpl = EMAIL_TEMPLATES.find((t) => t.key === templateKey);
  if (!tpl) return { valid: false, missingPlaceholders: ['UNKNOWN_TEMPLATE'] };
  const required = new Set<string>();
  const combined = `${tpl.subjectTemplate} ${tpl.textTemplate}`;
  for (const m of combined.matchAll(/\{\{(\w+)\}\}/g)) {
    required.add(m[1]);
  }
  const missingPlaceholders = Array.from(required).filter((k) => !String(vars[k] ?? '').trim());
  return { valid: missingPlaceholders.length === 0, missingPlaceholders };
}

export function getEmailRateLimitStatus() {
  const now = Date.now();
  let activeSchoolWindows = 0;
  let activeRecipientWindows = 0;
  for (const list of schoolSendTimestamps.values()) {
    if (list.some((t) => now - t < 60_000)) activeSchoolWindows++;
  }
  for (const list of recipientSendTimestamps.values()) {
    if (list.some((t) => now - t < 3_600_000)) activeRecipientWindows++;
  }
  return {
    limits: EMAIL_RATE_LIMITS,
    activeSchoolWindows,
    activeRecipientWindows,
  };
}

function checkAndRecordRateLimit(schoolId: string, recipientLower: string): { allowed: boolean; reason?: string } {
  const now = Date.now();
  const schoolList = (schoolSendTimestamps.get(schoolId) || []).filter((t) => now - t < 60_000);
  if (schoolList.length >= EMAIL_RATE_LIMITS.maxPerMinutePerSchool) {
    return { allowed: false, reason: `Rate limit exceeded: max ${EMAIL_RATE_LIMITS.maxPerMinutePerSchool} emails/minute per school.` };
  }
  const recList = (recipientSendTimestamps.get(recipientLower) || []).filter((t) => now - t < 3_600_000);
  if (recList.length >= EMAIL_RATE_LIMITS.maxPerHourPerRecipient) {
    return { allowed: false, reason: `Rate limit exceeded: max ${EMAIL_RATE_LIMITS.maxPerHourPerRecipient} emails/hour per recipient.` };
  }
  schoolList.push(now);
  recList.push(now);
  schoolSendTimestamps.set(schoolId, schoolList);
  recipientSendTimestamps.set(recipientLower, recList);
  return { allowed: true };
}

export function getEmailProviderConfig(env: NodeJS.ProcessEnv = process.env) {
  const resendKey = (env.RESEND_API_KEY || '').trim();
  const sendgridKey = (env.SENDGRID_API_KEY || '').trim();
  const smtpHost = (env.SMTP_HOST || '').trim();
  const smtpUser = (env.SMTP_USER || '').trim();
  const smtpPass = (env.SMTP_PASS || '').trim();
  const fromEmail = (env.RESEND_FROM_EMAIL || env.EMAIL_FROM || '').trim();

  const resendReady = resendKey.length > 0 && fromEmail.length > 0;
  const sendgridReady = sendgridKey.length > 0 && fromEmail.length > 0;
  const smtpReady = smtpHost.length > 0 && smtpUser.length > 0 && smtpPass.length > 0 && fromEmail.length > 0;

  let activeProvider: 'RESEND' | 'SENDGRID' | 'SMTP' | 'NONE' = 'NONE';
  if (resendReady) activeProvider = 'RESEND';
  else if (sendgridReady) activeProvider = 'SENDGRID';
  else if (smtpReady) activeProvider = 'SMTP';

  const missingVars: string[] = [];
  if (activeProvider === 'NONE') {
    if (!resendKey && !sendgridKey && !smtpHost) missingVars.push('RESEND_API_KEY (or SMTP_HOST / SENDGRID_API_KEY)');
    if (!fromEmail) missingVars.push('RESEND_FROM_EMAIL (verified sender domain)');
  }

  return {
    configured: activeProvider !== 'NONE',
    status: activeProvider !== 'NONE' ? 'CONFIGURED_NOT_VERIFIED' : 'BLOCKED_UNCONFIGURED',
    activeProvider,
    senderConfigured: fromEmail.length > 0,
    senderDomain: fromEmail.includes('@') ? fromEmail.split('@')[1] : null,
    missingVars,
    supportedProviders: ['Resend (HTTPS API — recommended)', 'SendGrid (config detected)', 'SMTP (config detected)'],
    templatesCount: EMAIL_TEMPLATES.length,
    queueSummary: {
      total: emailQueue.length,
      queued: emailQueue.filter((q) => q.status === 'QUEUED').length,
      providerAccepted: emailQueue.filter((q) => q.status === 'PROVIDER_ACCEPTED').length,
      deliveredConfirmed: emailQueue.filter((q) => q.status === 'DELIVERED_CONFIRMED').length,
      failed: emailQueue.filter((q) => q.status === 'FAILED').length,
      blockedUnconfigured: emailQueue.filter((q) => q.status === 'BLOCKED_UNCONFIGURED').length,
    },
  };
}

export function getEmailQueueSnapshot(limit = 50) {
  return {
    records: emailQueue.slice(0, limit),
    auditLog: emailAuditLog.slice(0, limit),
  };
}

function appendAudit(queueId: string, action: string, status: EmailDeliveryState, provider: string, detail: string) {
  emailAuditLog.unshift({
    id: `ema-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    queueId,
    action,
    status,
    provider,
    detail,
    timestamp: new Date().toISOString(),
  });
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((email || '').trim());
}

/**
 * Queues and attempts outbound email delivery with idempotency deduplication and
 * bounded retry (max 3 attempts). Strictly rejects confusing queued/unconfigured
 * messages with delivered messages.
 */
export async function queueAndSendEmail(
  input: {
    schoolId: string;
    to: string;
    templateKey: EmailTemplateKey;
    variables?: Record<string, string>;
    idempotencyKey?: string;
    maxAttempts?: number;
  },
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch
): Promise<{
  ok: boolean;
  deduplicated: boolean;
  record: EmailQueueRecord;
}> {
  const recipient = (input.to || '').trim();
  if (!isValidEmail(recipient)) {
    throw new Error('Valid recipient email address is required.');
  }
  const tpl = EMAIL_TEMPLATES.find((t) => t.key === input.templateKey);
  if (!tpl) {
    throw new Error(`Unknown email template: ${input.templateKey}`);
  }

  const vars = input.variables || {};
  const subject = renderTemplate(tpl.subjectTemplate, vars, true);
  const textBody = renderTemplate(tpl.textTemplate, vars, false);
  const idemKey =
    (input.idempotencyKey || '').trim() ||
    crypto.createHash('sha256').update(`${input.schoolId}|${recipient.toLowerCase()}|${tpl.key}|${subject}`).digest('hex').slice(0, 24);

  const existing = emailByIdempotencyKey.get(idemKey);
  if (existing) {
    appendAudit(existing.id, 'DUPLICATE_SUPPRESSED', existing.status, existing.provider, `Idempotency key ${idemKey} already processed.`);
    return { ok: existing.status === 'PROVIDER_ACCEPTED' || existing.status === 'DELIVERED_CONFIRMED', deduplicated: true, record: existing };
  }

  const rateCheck = checkAndRecordRateLimit(input.schoolId, recipient.toLowerCase());
  const cfg = getEmailProviderConfig(env);
  const now = new Date().toISOString();
  const maxAttempts = Math.min(3, Math.max(1, input.maxAttempts ?? 3));

  const record: EmailQueueRecord = {
    id: `em-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    idempotencyKey: idemKey,
    schoolId: input.schoolId,
    templateKey: tpl.key,
    recipientMasked: maskEmail(recipient),
    subject,
    provider: cfg.activeProvider,
    status: 'QUEUED',
    attempts: 0,
    maxAttempts,
    providerMessageId: null,
    lastError: null,
    queuedAt: now,
    updatedAt: now,
    acceptedAt: null,
    deliveredAt: null,
  };

  emailQueue.unshift(record);
  emailByIdempotencyKey.set(idemKey, record);
  appendAudit(record.id, 'QUEUED', 'QUEUED', record.provider, `Template ${tpl.key} queued for ${record.recipientMasked}.`);

  if (!rateCheck.allowed) {
    record.status = 'FAILED';
    record.lastError = rateCheck.reason || 'Rate limit exceeded.';
    record.updatedAt = new Date().toISOString();
    appendAudit(record.id, 'RATE_LIMITED', 'FAILED', record.provider, record.lastError);
    return { ok: false, deduplicated: false, record };
  }

  if (!cfg.configured) {
    record.status = 'BLOCKED_UNCONFIGURED';
    record.lastError = `Email provider not configured. Missing: ${cfg.missingVars.join(', ')}`;
    record.updatedAt = new Date().toISOString();
    appendAudit(record.id, 'SEND_BLOCKED', 'BLOCKED_UNCONFIGURED', 'NONE', record.lastError);
    return { ok: false, deduplicated: false, record };
  }

  if (cfg.activeProvider === 'RESEND') {
    const apiKey = env.RESEND_API_KEY!.trim();
    const fromEmail = (env.RESEND_FROM_EMAIL || env.EMAIL_FROM || '').trim();
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      record.attempts = attempt;
      try {
        const res = await fetchImpl('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': idemKey,
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [recipient],
            subject,
            text: textBody,
          }),
        });
        if (res.ok) {
          const data: any = await res.json().catch(() => ({}));
          record.status = 'PROVIDER_ACCEPTED';
          record.providerMessageId = typeof data?.id === 'string' ? data.id : null;
          record.acceptedAt = new Date().toISOString();
          record.updatedAt = record.acceptedAt;
          record.lastError = null;
          appendAudit(record.id, 'PROVIDER_ACCEPTED', 'PROVIDER_ACCEPTED', 'RESEND', `Accepted by Resend (attempt ${attempt}/${maxAttempts}). Delivery confirmation requires webhook/inbox check.`);
          return { ok: true, deduplicated: false, record };
        }
        record.lastError = `Resend returned HTTP ${res.status}.`;
        appendAudit(record.id, 'ATTEMPT_FAILED', 'FAILED', 'RESEND', `Attempt ${attempt}/${maxAttempts} failed: HTTP ${res.status}.`);
        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
          break; // Do not retry non-transient 4xx auth/validation errors
        }
      } catch (err: any) {
        record.lastError = String(err?.message || 'Network error contacting Resend.');
        appendAudit(record.id, 'ATTEMPT_FAILED', 'FAILED', 'RESEND', `Attempt ${attempt}/${maxAttempts} error: ${record.lastError}`);
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 150 * attempt));
      }
    }
    record.status = 'FAILED';
    record.updatedAt = new Date().toISOString();
    return { ok: false, deduplicated: false, record };
  }

  // SendGrid / SMTP adapter wiring notice (honest — never fakes acceptance!)
  record.status = 'FAILED';
  record.lastError = `${cfg.activeProvider} credentials detected, but direct HTTPS adapter is active for RESEND_API_KEY first. Configure Resend or attach ${cfg.activeProvider} transport before live send.`;
  record.updatedAt = new Date().toISOString();
  appendAudit(record.id, 'TRANSPORT_PENDING', 'FAILED', cfg.activeProvider, record.lastError);
  return { ok: false, deduplicated: false, record };
}

export function __resetEmailQueueForTests() {
  emailQueue.length = 0;
  emailByIdempotencyKey.clear();
  emailAuditLog.length = 0;
  schoolSendTimestamps.clear();
  recipientSendTimestamps.clear();
}
