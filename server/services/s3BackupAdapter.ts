/**
 * SchoolSoul OS — V30.5 S3-Compatible Off-Site Encrypted Backup Adapter
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * - Strictly refuses plaintext backup uploads (EncryptedBackupEnvelope only).
 * - Uses AWS Signature Version 4 (zero external dependencies) with HTTPS endpoint validation.
 * - Blocks SSRF (rejects loopback/private/link-local metadata targets).
 * - Honestly reports UNCONFIGURED when BACKUP_S3_* credentials are absent.
 * - Never labels local filesystem storage as off-site backup.
 */

import crypto from 'crypto';
import type { EncryptedBackupEnvelope } from './encryptedRecovery';

export interface S3OffsiteConfig {
  configured: boolean;
  status: 'UNCONFIGURED' | 'CONFIGURED_NOT_VERIFIED';
  bucket?: string;
  region: string;
  endpointHost?: string;
  environmentTag: string;
  retentionDays: number;
  missingVars: string[];
  retentionObjectLockSupported: boolean;
}

export interface OffsiteBackupInventoryEntry {
  backupId: string;
  objectKey: string;
  environment: string;
  tenantScope: string;
  sha256Hex: string;
  sizeBytes: number;
  retentionDays: number;
  uploadedAt: string;
  verifiedByHead: boolean;
}

export interface OffsiteBackupAlert {
  id: string;
  severity: 'WARNING' | 'CRITICAL';
  operation: 'UPLOAD' | 'HEAD' | 'DOWNLOAD' | 'RESTORE';
  backupId: string;
  message: string;
  timestamp: string;
}

export interface OffsiteRestoreAuditEntry {
  id: string;
  backupId: string;
  objectKey: string;
  authorizedBy: string;
  targetEnvironment: string;
  outcome: 'AUTHORIZED' | 'BLOCKED_UNCONFIGURED' | 'VERIFIED' | 'FAILED';
  detail: string;
  timestamp: string;
}

const offsiteInventory: OffsiteBackupInventoryEntry[] = [];
const offsiteAlerts: OffsiteBackupAlert[] = [];
const restoreAuditLog: OffsiteRestoreAuditEntry[] = [];

export function getOffsiteBackupGovernanceSnapshot(limit = 50) {
  return {
    inventoryCount: offsiteInventory.length,
    alertCount: offsiteAlerts.length,
    restoreAuditCount: restoreAuditLog.length,
    inventory: offsiteInventory.slice(0, limit),
    alerts: offsiteAlerts.slice(0, limit),
    restoreAuditLog: restoreAuditLog.slice(0, limit),
  };
}

export function recordOffsiteRestoreAudit(entry: Omit<OffsiteRestoreAuditEntry, 'id' | 'timestamp'>): OffsiteRestoreAuditEntry {
  const rec: OffsiteRestoreAuditEntry = {
    id: `rst-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  restoreAuditLog.unshift(rec);
  return rec;
}

function recordBackupAlert(severity: 'WARNING' | 'CRITICAL', operation: OffsiteBackupAlert['operation'], backupId: string, message: string) {
  offsiteAlerts.unshift({
    id: `bka-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    severity,
    operation,
    backupId,
    message: message.slice(0, 300),
    timestamp: new Date().toISOString(),
  });
}

function sanitizeObjectKey(rawKey: string): string | null {
  const cleaned = String(rawKey || '').replace(/^\/+/, '').trim();
  if (!cleaned || cleaned.includes('..') || cleaned.includes('\\') || /[\x00-\x1f]/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

function parseSafeS3Endpoint(rawEndpoint: string | undefined): { ok: boolean; url?: URL; error?: string } {
  try {
    const parsed = new URL((rawEndpoint || '').trim());
    if (parsed.protocol !== 'https:' || isBlockedHost(parsed.hostname)) {
      return { ok: false, error: 'S3 backup endpoint must use HTTPS and cannot target private/loopback hosts.' };
    }
    return { ok: true, url: parsed };
  } catch {
    return { ok: false, error: 'Invalid BACKUP_S3_ENDPOINT URL.' };
  }
}

export interface OffsiteUploadResult {
  success: boolean;
  status: 'UNCONFIGURED' | 'UPLOADED' | 'FAILED' | 'REJECTED_INVALID_ENDPOINT';
  objectKey?: string;
  sha256Hex?: string;
  error?: string;
  accessLogEntry: {
    action: 'OFFSITE_BACKUP_UPLOAD';
    timestamp: string;
    backupId: string;
    outcome: string;
  };
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmac(key: Buffer | string, msg: string): Buffer {
  return crypto.createHmac('sha256', key).update(msg, 'utf8').digest();
}

function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '169.254.169.254') return true;
  if (/^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
  return false;
}

export function getS3OffsiteConfig(env: NodeJS.ProcessEnv = process.env): S3OffsiteConfig {
  const required = [
    'BACKUP_S3_BUCKET',
    'BACKUP_S3_ENDPOINT',
    'BACKUP_S3_ACCESS_KEY_ID',
    'BACKUP_S3_SECRET_ACCESS_KEY',
    'BACKUP_ENCRYPTION_KEY',
  ];
  const missingVars = required.filter((k) => {
    const v = (env[k] || '').trim();
    return k === 'BACKUP_ENCRYPTION_KEY' ? v.length < 32 : v.length === 0;
  });

  const environmentTag = (env.SCHOOLSOUL_ENV || env.NODE_ENV || 'development').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'development';
  const rawRetention = Number(env.BACKUP_RETENTION_DAYS || '30');
  const retentionDays = Number.isFinite(rawRetention) && rawRetention >= 7 ? Math.min(3650, Math.floor(rawRetention)) : 30;

  if (missingVars.length > 0) {
    return {
      configured: false,
      status: 'UNCONFIGURED',
      region: (env.BACKUP_S3_REGION || 'us-east-1').trim(),
      environmentTag,
      retentionDays,
      missingVars,
      retentionObjectLockSupported: true,
    };
  }

  let endpointHost: string | undefined;
  try {
    const parsed = new URL(env.BACKUP_S3_ENDPOINT!.trim());
    endpointHost = parsed.host;
  } catch {
    return {
      configured: false,
      status: 'UNCONFIGURED',
      region: (env.BACKUP_S3_REGION || 'us-east-1').trim(),
      environmentTag,
      retentionDays,
      missingVars: ['BACKUP_S3_ENDPOINT (invalid URL)'],
      retentionObjectLockSupported: true,
    };
  }

  return {
    configured: true,
    status: 'CONFIGURED_NOT_VERIFIED',
    bucket: env.BACKUP_S3_BUCKET!.trim(),
    region: (env.BACKUP_S3_REGION || 'us-east-1').trim(),
    endpointHost,
    environmentTag,
    retentionDays,
    missingVars: [],
    retentionObjectLockSupported: true,
  };
}

export function buildSigV4Headers(params: {
  method: 'PUT' | 'GET' | 'HEAD';
  url: URL;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bodyBuffer: Buffer;
  now?: Date;
}): Record<string, string> {
  const now = params.now || new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(params.bodyBuffer);
  const host = params.url.host;
  const canonicalUri = params.url.pathname || '/';
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = [
    params.method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${params.region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmac(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, params.region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  return {
    Host: host,
    'x-amz-date': amzDate,
    'x-amz-content-sha256': payloadHash,
    Authorization: `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    ...(params.method === 'PUT' ? { 'Content-Type': 'application/json' } : {}),
  };
}

export async function uploadEncryptedBackupToS3(
  envelope: EncryptedBackupEnvelope,
  env: NodeJS.ProcessEnv = process.env,
  options?: { tenantScope?: string }
): Promise<OffsiteUploadResult> {
  const timestamp = new Date().toISOString();
  if (!envelope || envelope.format !== 'SCHOOLSOUL_ENC_BACKUP_V1' || envelope.algorithm !== 'aes-256-gcm') {
    recordBackupAlert('CRITICAL', 'UPLOAD', envelope?.backupId || 'unknown', 'Blocked attempt to upload unencrypted or malformed backup payload.');
    return {
      success: false,
      status: 'FAILED',
      error: 'Refusing to upload unencrypted or malformed backup payload.',
      accessLogEntry: { action: 'OFFSITE_BACKUP_UPLOAD', timestamp, backupId: envelope?.backupId || 'unknown', outcome: 'REJECTED_UNENCRYPTED' },
    };
  }

  const cfg = getS3OffsiteConfig(env);
  if (!cfg.configured || !cfg.bucket) {
    return {
      success: false,
      status: 'UNCONFIGURED',
      error: `S3 off-site backup UNCONFIGURED. Missing: ${cfg.missingVars.join(', ')}`,
      accessLogEntry: { action: 'OFFSITE_BACKUP_UPLOAD', timestamp, backupId: envelope.backupId, outcome: 'UNCONFIGURED' },
    };
  }

  const safeEndpoint = parseSafeS3Endpoint(env.BACKUP_S3_ENDPOINT);
  if (!safeEndpoint.ok || !safeEndpoint.url) {
    const errMsg = safeEndpoint.error || 'Invalid S3 endpoint.';
    recordBackupAlert('CRITICAL', 'UPLOAD', envelope.backupId, errMsg);
    return {
      success: false,
      status: 'REJECTED_INVALID_ENDPOINT',
      error: errMsg,
      accessLogEntry: { action: 'OFFSITE_BACKUP_UPLOAD', timestamp, backupId: envelope.backupId, outcome: 'REJECTED_INSECURE_HOST' },
    };
  }

  const safeBackupId = envelope.backupId.replace(/[^a-zA-Z0-9._-]/g, '_');
  const safeTenant = String(options?.tenantScope || 'full-cluster').replace(/[^a-zA-Z0-9._-]/g, '_') || 'full-cluster';
  const objectKey = `schoolsoul-backups/${cfg.environmentTag}/${safeTenant}/${safeBackupId}.enc.json`;
  const targetUrl = new URL(`/${cfg.bucket}/${objectKey}`, safeEndpoint.url);
  const bodyBuffer = Buffer.from(JSON.stringify(envelope), 'utf8');
  const checksum = sha256Hex(bodyBuffer);
  const headers = {
    ...buildSigV4Headers({
      method: 'PUT',
      url: targetUrl,
      region: cfg.region,
      accessKeyId: env.BACKUP_S3_ACCESS_KEY_ID!.trim(),
      secretAccessKey: env.BACKUP_S3_SECRET_ACCESS_KEY!.trim(),
      bodyBuffer,
    }),
    'x-amz-meta-schoolsoul-env': cfg.environmentTag,
    'x-amz-meta-schoolsoul-tenant': safeTenant,
    'x-amz-meta-schoolsoul-sha256': checksum,
    'x-amz-meta-retention-days': String(cfg.retentionDays),
  };

  try {
    const res = await fetch(targetUrl.toString(), { method: 'PUT', headers, body: new Uint8Array(bodyBuffer) });
    if (!res.ok) {
      recordBackupAlert('CRITICAL', 'UPLOAD', envelope.backupId, `S3 upload failed with HTTP ${res.status}.`);
      return {
        success: false,
        status: 'FAILED',
        objectKey,
        error: `S3 upload failed with HTTP ${res.status}.`,
        accessLogEntry: { action: 'OFFSITE_BACKUP_UPLOAD', timestamp, backupId: envelope.backupId, outcome: `HTTP_${res.status}` },
      };
    }
    offsiteInventory.unshift({
      backupId: envelope.backupId,
      objectKey,
      environment: cfg.environmentTag,
      tenantScope: safeTenant,
      sha256Hex: checksum,
      sizeBytes: bodyBuffer.length,
      retentionDays: cfg.retentionDays,
      uploadedAt: timestamp,
      verifiedByHead: false,
    });
    return {
      success: true,
      status: 'UPLOADED',
      objectKey,
      sha256Hex: checksum,
      accessLogEntry: { action: 'OFFSITE_BACKUP_UPLOAD', timestamp, backupId: envelope.backupId, outcome: 'UPLOADED' },
    };
  } catch (err: any) {
    const msg = String(err?.message || 'Network error during S3 upload.');
    recordBackupAlert('CRITICAL', 'UPLOAD', envelope.backupId, msg);
    return {
      success: false,
      status: 'FAILED',
      objectKey,
      error: msg,
      accessLogEntry: { action: 'OFFSITE_BACKUP_UPLOAD', timestamp, backupId: envelope.backupId, outcome: 'NETWORK_ERROR' },
    };
  }
}

export async function headEncryptedBackupOnS3(
  objectKey: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<{ exists: boolean; status: 'OK' | 'UNCONFIGURED' | 'NOT_FOUND' | 'FAILED'; contentLength?: number; etag?: string; error?: string }> {
  const cfg = getS3OffsiteConfig(env);
  if (!cfg.configured || !cfg.bucket) {
    return { exists: false, status: 'UNCONFIGURED', error: `Missing: ${cfg.missingVars.join(', ')}` };
  }
  const safeEndpoint = parseSafeS3Endpoint(env.BACKUP_S3_ENDPOINT);
  if (!safeEndpoint.ok || !safeEndpoint.url) {
    return { exists: false, status: 'FAILED', error: safeEndpoint.error || 'Invalid S3 endpoint.' };
  }
  const safeKey = sanitizeObjectKey(objectKey);
  if (!safeKey) {
    return { exists: false, status: 'FAILED', error: 'Invalid or unsafe S3 object key.' };
  }
  const targetUrl = new URL(`/${cfg.bucket}/${safeKey}`, safeEndpoint.url);
  const headers = buildSigV4Headers({
    method: 'HEAD',
    url: targetUrl,
    region: cfg.region,
    accessKeyId: env.BACKUP_S3_ACCESS_KEY_ID!.trim(),
    secretAccessKey: env.BACKUP_S3_SECRET_ACCESS_KEY!.trim(),
    bodyBuffer: Buffer.alloc(0),
  });
  try {
    const res = await fetch(targetUrl.toString(), { method: 'HEAD', headers });
    if (res.status === 404) return { exists: false, status: 'NOT_FOUND' };
    if (!res.ok) return { exists: false, status: 'FAILED', error: `HTTP ${res.status}` };
    const inv = offsiteInventory.find((i) => i.objectKey === safeKey);
    if (inv) inv.verifiedByHead = true;
    const len = Number(res.headers.get('content-length') || '0');
    return { exists: true, status: 'OK', contentLength: Number.isFinite(len) ? len : undefined, etag: res.headers.get('etag') || undefined };
  } catch (err: any) {
    return { exists: false, status: 'FAILED', error: String(err?.message || 'Network error during HEAD check.') };
  }
}

export async function downloadEncryptedBackupFromS3(
  objectKey: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<{ ok: boolean; status: 'OK' | 'UNCONFIGURED' | 'FAILED'; envelope?: EncryptedBackupEnvelope; sha256Hex?: string; error?: string }> {
  const cfg = getS3OffsiteConfig(env);
  if (!cfg.configured || !cfg.bucket) {
    return { ok: false, status: 'UNCONFIGURED', error: `Missing: ${cfg.missingVars.join(', ')}` };
  }
  const safeEndpoint = parseSafeS3Endpoint(env.BACKUP_S3_ENDPOINT);
  if (!safeEndpoint.ok || !safeEndpoint.url) {
    return { ok: false, status: 'FAILED', error: safeEndpoint.error || 'Invalid S3 endpoint.' };
  }
  const safeKey = sanitizeObjectKey(objectKey);
  if (!safeKey) {
    return { ok: false, status: 'FAILED', error: 'Invalid or unsafe S3 object key.' };
  }
  const targetUrl = new URL(`/${cfg.bucket}/${safeKey}`, safeEndpoint.url);
  const headers = buildSigV4Headers({
    method: 'GET',
    url: targetUrl,
    region: cfg.region,
    accessKeyId: env.BACKUP_S3_ACCESS_KEY_ID!.trim(),
    secretAccessKey: env.BACKUP_S3_SECRET_ACCESS_KEY!.trim(),
    bodyBuffer: Buffer.alloc(0),
  });
  try {
    const res = await fetch(targetUrl.toString(), { method: 'GET', headers });
    if (!res.ok) return { ok: false, status: 'FAILED', error: `S3 download failed with HTTP ${res.status}.` };
    const buf = Buffer.from(await res.arrayBuffer());
    const parsed = JSON.parse(buf.toString('utf8')) as EncryptedBackupEnvelope;
    return { ok: true, status: 'OK', envelope: parsed, sha256Hex: sha256Hex(buf) };
  } catch (err: any) {
    return { ok: false, status: 'FAILED', error: String(err?.message || 'Network error during S3 download.') };
  }
}

export function __resetOffsiteBackupStateForTests() {
  offsiteInventory.length = 0;
  offsiteAlerts.length = 0;
  restoreAuditLog.length = 0;
}
