/**
 * SchoolSoul OS — V30.4 Production Secrets, Strength Validation & Safe Rotation
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * - Never hardcodes production secrets.
 * - Never prints, returns, or logs secret values.
 * - Refuses production startup (NODE_ENV=production) when mandatory secrets are missing or weak.
 * - Supports graceful rotation via *_PREVIOUS variables and JWT_REVOKE_BEFORE cutoff.
 */

import crypto from 'crypto';

export interface SecretSlotStatus {
  name: 'JWT_SECRET' | 'QR_SIGNING_SECRET' | 'BACKUP_ENCRYPTION_KEY';
  configured: boolean;
  strengthOk: boolean;
  minLengthRequired: number;
  rotationPreviousConfigured: boolean;
  issue?: string;
}

export interface ProductionSecretsReport {
  nodeEnv: string;
  environmentTier: 'development' | 'staging' | 'production';
  isProduction: boolean;
  allMandatoryValid: boolean;
  distinctSecretsVerified: boolean;
  startupAllowed: boolean;
  revokeBeforeTimestamp: string | null;
  rotationPolicy: {
    jwtSupportsGracefulRotation: boolean;
    qrSupportsGracefulRotation: boolean;
    backupSupportsDecryptFallback: boolean;
    recommendedMinBytes: number;
    neverExposeValues: true;
  };
  slots: SecretSlotStatus[];
  errors: string[];
  warnings: string[];
  evaluatedAt: string;
}

const MIN_SECRET_LENGTH = 32;

const KNOWN_FORBIDDEN_VALUES = new Set([
  'schoolsoul-master-secret-key-2026',
  'changeme',
  'secret',
  'default',
  'password',
  '12345678901234567890123456789012',
  'schoolsoul-default-secret-do-not-use-prod',
  'test-secret',
]);

function hasSufficientVariety(value: string): boolean {
  const uniqueChars = new Set(value.split('')).size;
  return uniqueChars >= 8;
}

function evaluateSecretValue(
  name: SecretSlotStatus['name'],
  rawValue: string | undefined,
  prevValue: string | undefined
): SecretSlotStatus {
  const val = (rawValue || '').trim();
  const prevConfigured = Boolean((prevValue || '').trim().length >= MIN_SECRET_LENGTH);

  if (!val) {
    return {
      name,
      configured: false,
      strengthOk: false,
      minLengthRequired: MIN_SECRET_LENGTH,
      rotationPreviousConfigured: prevConfigured,
      issue: `${name} is not set.`,
    };
  }

  if (KNOWN_FORBIDDEN_VALUES.has(val.toLowerCase())) {
    return {
      name,
      configured: true,
      strengthOk: false,
      minLengthRequired: MIN_SECRET_LENGTH,
      rotationPreviousConfigured: prevConfigured,
      issue: `${name} uses a known placeholder or forbidden default value.`,
    };
  }

  if (val.length < MIN_SECRET_LENGTH) {
    return {
      name,
      configured: true,
      strengthOk: false,
      minLengthRequired: MIN_SECRET_LENGTH,
      rotationPreviousConfigured: prevConfigured,
      issue: `${name} is shorter than the required minimum of ${MIN_SECRET_LENGTH} characters.`,
    };
  }

  if (!hasSufficientVariety(val)) {
    return {
      name,
      configured: true,
      strengthOk: false,
      minLengthRequired: MIN_SECRET_LENGTH,
      rotationPreviousConfigured: prevConfigured,
      issue: `${name} has insufficient character diversity.`,
    };
  }

  return {
    name,
    configured: true,
    strengthOk: true,
    minLengthRequired: MIN_SECRET_LENGTH,
    rotationPreviousConfigured: prevConfigured,
  };
}

export function evaluateProductionSecrets(env: NodeJS.ProcessEnv = process.env): ProductionSecretsReport {
  const nodeEnv = env.NODE_ENV || 'development';
  const rawTier = (env.SCHOOLSOUL_ENV || '').trim().toLowerCase();
  const environmentTier: 'development' | 'staging' | 'production' =
    rawTier === 'staging'
      ? 'staging'
      : rawTier === 'production' || nodeEnv === 'production'
      ? 'production'
      : 'development';
  const isProduction = nodeEnv === 'production';

  const jwtSlot = evaluateSecretValue('JWT_SECRET', env.JWT_SECRET, env.JWT_SECRET_PREVIOUS);
  const qrSlot = evaluateSecretValue('QR_SIGNING_SECRET', env.QR_SIGNING_SECRET, env.QR_SIGNING_SECRET_PREVIOUS);
  const bkSlot = evaluateSecretValue('BACKUP_ENCRYPTION_KEY', env.BACKUP_ENCRYPTION_KEY, env.BACKUP_ENCRYPTION_KEY_PREVIOUS);

  const slots = [jwtSlot, qrSlot, bkSlot];
  const errors: string[] = [];
  const warnings: string[] = [];

  for (const s of slots) {
    if (!s.strengthOk && s.issue) {
      if (isProduction) errors.push(s.issue);
      else warnings.push(`${s.issue} (Acceptable only in non-production development.)`);
    }
  }

  // Reject identical reuse across distinct security domains in production
  const jwtVal = (env.JWT_SECRET || '').trim();
  const qrVal = (env.QR_SIGNING_SECRET || '').trim();
  const bkVal = (env.BACKUP_ENCRYPTION_KEY || '').trim();
  let distinctSecretsVerified = Boolean(jwtVal && qrVal && bkVal);
  if (jwtVal && qrVal && jwtVal === qrVal) {
    distinctSecretsVerified = false;
    const msg = 'JWT_SECRET and QR_SIGNING_SECRET must be distinct values.';
    if (isProduction) errors.push(msg);
    else warnings.push(msg);
  }
  if (jwtVal && bkVal && jwtVal === bkVal) {
    distinctSecretsVerified = false;
    const msg = 'JWT_SECRET and BACKUP_ENCRYPTION_KEY must be distinct values.';
    if (isProduction) errors.push(msg);
    else warnings.push(msg);
  }
  if (qrVal && bkVal && qrVal === bkVal) {
    distinctSecretsVerified = false;
    const msg = 'QR_SIGNING_SECRET and BACKUP_ENCRYPTION_KEY must be distinct values.';
    if (isProduction) errors.push(msg);
    else warnings.push(msg);
  }

  const rawRevoke = (env.JWT_REVOKE_BEFORE || '').trim();
  let revokeBeforeTimestamp: string | null = null;
  if (rawRevoke) {
    const parsed = Date.parse(rawRevoke);
    if (!Number.isNaN(parsed)) {
      revokeBeforeTimestamp = new Date(parsed).toISOString();
    } else {
      warnings.push('JWT_REVOKE_BEFORE is set but could not be parsed as an ISO timestamp.');
    }
  }

  const allMandatoryValid = slots.every((s) => s.strengthOk) && distinctSecretsVerified && errors.length === 0;
  return {
    nodeEnv,
    environmentTier,
    isProduction,
    allMandatoryValid,
    distinctSecretsVerified,
    startupAllowed: isProduction ? allMandatoryValid : true,
    revokeBeforeTimestamp,
    rotationPolicy: {
      jwtSupportsGracefulRotation: true,
      qrSupportsGracefulRotation: true,
      backupSupportsDecryptFallback: true,
      recommendedMinBytes: 48,
      neverExposeValues: true,
    },
    slots,
    errors,
    warnings,
    evaluatedAt: new Date().toISOString(),
  };
}

/**
 * Throws a safe, non-secret error in production when mandatory secrets are missing or weak.
 * Never logs actual secret values.
 */
export function enforceProductionSecretsOrThrow(env: NodeJS.ProcessEnv = process.env): ProductionSecretsReport {
  const report = evaluateProductionSecrets(env);
  if (report.isProduction && !report.startupAllowed) {
    const err: any = new Error(
      `PRODUCTION STARTUP REFUSED: Missing or weak mandatory security configuration (${report.errors.join(' ')}). Configure strong >=32-char secrets before starting in production.`
    );
    err.code = 'MISSING_PRODUCTION_SECRETS';
    throw err;
  }
  return report;
}

/**
 * Constant-time HMAC-SHA256 verifier supporting active + previous key rotation.
 */
export function verifyHmacWithKeyRotation(
  payload: string,
  signatureHex: string,
  primarySecret: string | undefined,
  previousSecret?: string | undefined
): { valid: boolean; matchedSlot: 'PRIMARY' | 'PREVIOUS' | 'NONE' } {
  const provided = (signatureHex || '').trim();
  if (!provided || !/^[0-9a-fA-F]+$/.test(provided)) {
    return { valid: false, matchedSlot: 'NONE' };
  }
  const providedBuf = Buffer.from(provided, 'hex');

  const checkKey = (secret: string | undefined): boolean => {
    const clean = (secret || '').trim();
    if (!clean) return false;
    const expected = crypto.createHmac('sha256', clean).update(payload, 'utf8').digest();
    if (expected.length !== providedBuf.length) return false;
    return crypto.timingSafeEqual(expected, providedBuf);
  };

  if (checkKey(primarySecret)) return { valid: true, matchedSlot: 'PRIMARY' };
  if (checkKey(previousSecret)) return { valid: true, matchedSlot: 'PREVIOUS' };
  return { valid: false, matchedSlot: 'NONE' };
}

/**
 * Checks whether a token issued-at timestamp (iat in seconds) falls before the active revocation cutoff.
 */
export function isTokenIssuedBeforeRevocation(
  iatSeconds: number | undefined,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  const raw = (env.JWT_REVOKE_BEFORE || '').trim();
  if (!raw || !iatSeconds) return false;
  const cutoffMs = Date.parse(raw);
  if (Number.isNaN(cutoffMs)) return false;
  return iatSeconds * 1000 < cutoffMs;
}
