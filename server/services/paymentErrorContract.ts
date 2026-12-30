/**
 * SchoolSoul OS V49 — Unified Payment Error & Status Contract
 * Single source of truth for consistent HTTP status codes and client-safe
 * error/status payloads across MTN MoMo, Airtel Money, Flutterwave, Pesapal,
 * and Bank Payment adapters.
 */

import type { PaymentGatewayType } from './paymentTypes';

export type PaymentContractCode =
  | 'PROVIDER_NOT_CONFIGURED'
  | 'PAYMENTS_DISABLED'
  | 'INVALID_PAYMENT_REQUEST'
  | 'AUTHENTICATION_FAILED'
  | 'PROVIDER_UNAVAILABLE'
  | 'PAYMENT_PENDING'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_CANCELLED'
  | 'PAYMENT_CONFIRMED'
  | 'RECONCILIATION_REQUIRED';

export const PAYMENT_CONTRACT_HTTP_STATUS: Record<PaymentContractCode, number> = {
  PROVIDER_NOT_CONFIGURED: 503,
  PAYMENTS_DISABLED: 403,
  INVALID_PAYMENT_REQUEST: 400,
  AUTHENTICATION_FAILED: 401,
  PROVIDER_UNAVAILABLE: 503,
  PAYMENT_PENDING: 202,
  PAYMENT_FAILED: 402,
  PAYMENT_CANCELLED: 409,
  PAYMENT_CONFIRMED: 200,
  RECONCILIATION_REQUIRED: 409,
};

export type PaymentLedgerScope = 'SCHOOL_FEES' | 'SCHOOL_MARKET' | 'SAAS_SUBSCRIPTION';

export const VALID_LEDGER_SCOPES: ReadonlyArray<PaymentLedgerScope> = [
  'SCHOOL_FEES',
  'SCHOOL_MARKET',
  'SAAS_SUBSCRIPTION',
];

export type LedgerScopeExceptionCode =
  | 'MISSING_LEDGER_SCOPE'
  | 'INVALID_LEDGER_SCOPE'
  | 'CONFLICTING_LEDGER_SCOPE'
  | 'CROSS_LEDGER_SETTLEMENT_BLOCKED';

export interface LedgerScopeResolution {
  ok: boolean;
  ledgerScope: PaymentLedgerScope | null;
  source: 'EXPLICIT' | 'INVOICE_METADATA' | 'MARKET_ORDER' | 'SAAS_SUBSCRIPTION_RECORD' | 'FEE_RECORD' | 'UNRESOLVED';
  requiresManualReview: boolean;
  exceptionCode?: LedgerScopeExceptionCode;
  reason?: string;
}

/**
 * Strictly parses a ledger scope string. NEVER silently defaults missing or
 * invalid values to SCHOOL_FEES.
 */
export function parseExplicitLedgerScope(raw?: unknown): PaymentLedgerScope | null {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).toUpperCase().trim();
  if (!s) return null;
  if (s === 'SCHOOL_FEES' || s === 'FEES' || s === 'TUITION') return 'SCHOOL_FEES';
  if (s === 'SCHOOL_MARKET' || s === 'MARKET' || s === 'MARKETPLACE') return 'SCHOOL_MARKET';
  if (s === 'SAAS_SUBSCRIPTION' || s === 'PLATFORM_SUBSCRIPTION' || s === 'SUBSCRIPTION') return 'SAAS_SUBSCRIPTION';
  return null;
}

export function isValidLedgerScope(raw?: unknown): raw is PaymentLedgerScope {
  return parseExplicitLedgerScope(raw) !== null;
}

/**
 * Strict compatibility wrapper — returns null instead of defaulting to SCHOOL_FEES.
 */
export function normalizeLedgerScope(raw?: string): PaymentLedgerScope | null {
  return parseExplicitLedgerScope(raw);
}

/**
 * Authoritative server-side ledger scope resolver for payment transactions,
 * invoices, and legacy/historical compatibility.
 *
 * - Never trusts an unvalidated client scope when trusted server metadata conflicts.
 * - Never defaults ambiguous or missing scopes to SCHOOL_FEES.
 * - Safely establishes scope for historical records ONLY when unambiguous
 *   server-side evidence exists (linked invoice/order/subscription).
 */
export function resolveTrustedLedgerScope(
  db: Record<string, any> | null | undefined,
  record: {
    schoolId?: string;
    invoiceId?: string;
    studentId?: string;
    subscriptionId?: string;
    marketOrderId?: string;
    ledgerScope?: unknown;
    webhookLedgerScope?: unknown;
    paymentType?: unknown;
    purpose?: unknown;
    metadata?: Record<string, any>;
  }
): LedgerScopeResolution {
  const candidates = new Map<PaymentLedgerScope, LedgerScopeResolution['source']>();
  const rawExplicit = record.ledgerScope ?? record.metadata?.ledgerScope;
  const hasExplicitInput = rawExplicit !== undefined && rawExplicit !== null && String(rawExplicit).trim() !== '';
  const explicitParsed = parseExplicitLedgerScope(rawExplicit);

  if (hasExplicitInput && !explicitParsed) {
    return {
      ok: false,
      ledgerScope: null,
      source: 'UNRESOLVED',
      requiresManualReview: true,
      exceptionCode: 'INVALID_LEDGER_SCOPE',
      reason: `Invalid ledgerScope value '${String(rawExplicit)}'. Allowed: SCHOOL_FEES, SCHOOL_MARKET, SAAS_SUBSCRIPTION.`,
    };
  }
  if (explicitParsed) {
    candidates.set(explicitParsed, 'EXPLICIT');
  }

  // Webhook-provided scope validation (if supplied)
  const rawWebhook = record.webhookLedgerScope;
  const hasWebhookInput = rawWebhook !== undefined && rawWebhook !== null && String(rawWebhook).trim() !== '';
  if (hasWebhookInput) {
    const whParsed = parseExplicitLedgerScope(rawWebhook);
    if (!whParsed) {
      return {
        ok: false,
        ledgerScope: null,
        source: 'UNRESOLVED',
        requiresManualReview: true,
        exceptionCode: 'INVALID_LEDGER_SCOPE',
        reason: `Webhook supplied invalid ledgerScope '${String(rawWebhook)}'.`,
      };
    }
    if (explicitParsed && explicitParsed !== whParsed) {
      return {
        ok: false,
        ledgerScope: null,
        source: 'UNRESOLVED',
        requiresManualReview: true,
        exceptionCode: 'CONFLICTING_LEDGER_SCOPE',
        reason: `Conflicting ledger scopes: transaction=${explicitParsed}, webhook=${whParsed}.`,
      };
    }
    candidates.set(whParsed, 'EXPLICIT');
  }

  // Cross-check trusted server-side invoice / order / subscription records
  const invoiceId = String(record.invoiceId || '').trim();
  const schoolId = String(record.schoolId || '').trim();
  if (db && invoiceId) {
    const marketOrder = (Array.isArray(db.marketOrders) ? db.marketOrders : []).find(
      (o: any) =>
        (o?.id === invoiceId || o?.orderNumber === invoiceId || o?.invoiceId === invoiceId) &&
        (!schoolId || !o?.schoolId || o.schoolId === schoolId)
    );
    if (marketOrder) {
      candidates.set('SCHOOL_MARKET', 'MARKET_ORDER');
    }

    const saasInvoice = (Array.isArray(db.billingInvoices) ? db.billingInvoices : []).find(
      (inv: any) =>
        (inv?.id === invoiceId || inv?.invoiceNumber === invoiceId) &&
        (!schoolId || !inv?.schoolId || inv.schoolId === schoolId)
    );
    if (saasInvoice) {
      const invScope = parseExplicitLedgerScope(saasInvoice.ledgerScope) || 'SAAS_SUBSCRIPTION';
      candidates.set(invScope, 'SAAS_SUBSCRIPTION_RECORD');
    }

    const feeInvoice = (Array.isArray(db.feeInvoices) ? db.feeInvoices : []).find(
      (inv: any) =>
        (inv?.id === invoiceId || inv?.invoiceNumber === invoiceId) &&
        (!schoolId || !inv?.schoolId || inv.schoolId === schoolId)
    );
    if (feeInvoice) {
      const invScope = parseExplicitLedgerScope(feeInvoice.ledgerScope) || 'SCHOOL_FEES';
      candidates.set(invScope, 'FEE_RECORD');
    }
  }

  // Safe historical metadata cues ONLY when unambiguous
  const ptParsed = parseExplicitLedgerScope(record.paymentType ?? record.metadata?.paymentType);
  if (ptParsed && candidates.size === 0) {
    candidates.set(ptParsed, 'INVOICE_METADATA');
  } else if (ptParsed && !candidates.has(ptParsed)) {
    return {
      ok: false,
      ledgerScope: null,
      source: 'UNRESOLVED',
      requiresManualReview: true,
      exceptionCode: 'CONFLICTING_LEDGER_SCOPE',
      reason: `Conflicting paymentType (${ptParsed}) vs resolved ledger (${Array.from(candidates.keys()).join(', ')}).`,
    };
  }

  if (record.marketOrderId) {
    if (candidates.size > 0 && !candidates.has('SCHOOL_MARKET')) {
      return {
        ok: false,
        ledgerScope: null,
        source: 'UNRESOLVED',
        requiresManualReview: true,
        exceptionCode: 'CROSS_LEDGER_SETTLEMENT_BLOCKED',
        reason: `Transaction references marketOrderId '${record.marketOrderId}' but resolved ledger is ${Array.from(candidates.keys()).join(', ')}.`,
      };
    }
    candidates.set('SCHOOL_MARKET', 'MARKET_ORDER');
  }

  if (record.studentId && candidates.size === 0 && invoiceId.startsWith('fee-inv-')) {
    candidates.set('SCHOOL_FEES', 'FEE_RECORD');
  }
  if (record.subscriptionId && candidates.size === 0) {
    candidates.set('SAAS_SUBSCRIPTION', 'SAAS_SUBSCRIPTION_RECORD');
  }

  if (candidates.size === 0) {
    return {
      ok: false,
      ledgerScope: null,
      source: 'UNRESOLVED',
      requiresManualReview: true,
      exceptionCode: 'MISSING_LEDGER_SCOPE',
      reason: 'Transaction lacks an explicit or verifiable server-side ledgerScope. Manual reconciliation review required.',
    };
  }

  if (candidates.size > 1) {
    return {
      ok: false,
      ledgerScope: null,
      source: 'UNRESOLVED',
      requiresManualReview: true,
      exceptionCode: 'CONFLICTING_LEDGER_SCOPE',
      reason: `Conflicting ledger scopes detected across transaction and server metadata: ${Array.from(candidates.keys()).join(', ')}.`,
    };
  }

  const [[ledgerScope, source]] = Array.from(candidates.entries());
  return {
    ok: true,
    ledgerScope,
    source,
    requiresManualReview: false,
  };
}

export class PaymentContractError extends Error {
  public readonly code: PaymentContractCode;
  public readonly httpStatus: number;
  public readonly provider: PaymentGatewayType | string;
  public readonly retryable: boolean;

  constructor(
    code: PaymentContractCode,
    message: string,
    provider: PaymentGatewayType | string,
    httpStatus?: number,
    retryable = false
  ) {
    super(message);
    this.name = 'PaymentContractError';
    this.code = code;
    this.provider = provider;
    this.httpStatus = httpStatus ?? PAYMENT_CONTRACT_HTTP_STATUS[code];
    this.retryable = retryable;
  }
}

export function isLivePaymentsFlagEnabled(envVarSpecific?: string): boolean {
  if (process.env.PAYMENTS_ENABLED === 'true') return true;
  if (envVarSpecific && process.env[envVarSpecific] === 'true') return true;
  return false;
}

/**
 * Controlled simulated provider testing is strictly forbidden outside explicit
 * isolated test mode (never leaks into production or normal runtime).
 */
export function isIsolatedPaymentTestMode(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.SCHOOLSOUL_TEST_MODE === 'true';
}

/**
 * Harmonizes any thrown payment error into a consistent, client-safe HTTP status
 * and payload without ever returning 500 for intentionally disabled or
 * unconfigured providers.
 */
export function mapPaymentErrorToHttp(
  err: any,
  provider: PaymentGatewayType | string
): {
  status: number;
  body: {
    success: false;
    status: PaymentContractCode;
    code: PaymentContractCode;
    error: string;
    message: string;
    provider: string;
    retryable: boolean;
    livePaymentsEnabled: boolean;
  };
} {
  const livePaymentsEnabled = process.env.PAYMENTS_ENABLED === 'true';

  if (err instanceof PaymentContractError) {
    return {
      status: err.httpStatus,
      body: {
        success: false,
        status: err.code,
        code: err.code,
        error: err.code,
        message: err.message,
        provider: String(err.provider || provider),
        retryable: err.retryable,
        livePaymentsEnabled,
      },
    };
  }

  const msg = String(err?.message || 'Payment request could not be completed.');
  const lower = msg.toLowerCase();

  let code: PaymentContractCode = 'PROVIDER_UNAVAILABLE';
  let status = 503;
  let retryable = true;

  if (lower.includes('disabled')) {
    code = 'PAYMENTS_DISABLED';
    status = 403;
    retryable = false;
  } else if (
    lower.includes('not configured') ||
    lower.includes('not fully configured') ||
    lower.includes('ipn id is not configured') ||
    lower.includes('trusted app_url is not configured') ||
    lower.includes('missing mtn_momo_') ||
    lower.includes('missing airtel_') ||
    lower.includes('consumer key or secret')
  ) {
    code = 'PROVIDER_NOT_CONFIGURED';
    status = 503;
    retryable = false;
  } else if (lower.includes('invalid') || lower.includes('must be') || lower.includes('not supported') || lower.includes('required')) {
    code = 'INVALID_PAYMENT_REQUEST';
    status = 400;
    retryable = false;
  } else if (lower.includes('auth') || lower.includes('401') || lower.includes('unauthorized') || lower.includes('token exchange failed')) {
    code = 'AUTHENTICATION_FAILED';
    status = 401;
    retryable = false;
  } else if (lower.includes('reconcil')) {
    code = 'RECONCILIATION_REQUIRED';
    status = 409;
    retryable = false;
  } else if (lower.includes('cancel')) {
    code = 'PAYMENT_CANCELLED';
    status = 409;
    retryable = false;
  }

  return {
    status,
    body: {
      success: false,
      status: code,
      code,
      error: code,
      message: msg,
      provider: String(provider),
      retryable,
      livePaymentsEnabled,
    },
  };
}
