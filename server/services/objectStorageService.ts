/**
 * SchoolSoul OS — Provider-Neutral Durable Object & Media Storage Service
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Supports:
 *  - S3-compatible object storage (Cloudflare R2, AWS S3, Backblaze B2, MinIO, GCS S3 interop)
 *    using zero-dependency AWS Signature Version 4 over HTTPS with SSRF host blocking.
 *  - Durable local filesystem fallback under `data/uploads/objects/` when S3 env vars are unset.
 *
 * Security invariants:
 *  - Strictly refuses SVG, HTML, JS, scripts, executables, and MIME/magic-byte mismatches.
 *  - Enforces tenant-scoped prefixes and rejects cross-tenant access and path traversal.
 *  - Computes and verifies SHA-256 checksums on write and read.
 *  - Never reports local filesystem storage as cloud/off-site object storage.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  getMalwareScannerStatus,
  scanBufferForMalware,
  type MalwareScannerEngine,
  type MalwareScannerStatusSummary,
  type MalwareScanStatus,
} from './malwareScannerService';

export type ObjectStorageCategory =
  | 'student-photo'
  | 'staff-document'
  | 'report-card'
  | 'receipt'
  | 'market-media'
  | 'qr-media'
  | 'school-document';

export type ObjectStorageBackend = 'S3_COMPATIBLE' | 'LOCAL_DURABLE_DISK';

export interface StoredObjectRecord {
  id: string;
  schoolId: string;
  category: ObjectStorageCategory;
  objectKey: string;
  originalFileName: string;
  contentType: string;
  extension: string;
  sizeBytes: number;
  sha256Hex: string;
  backend: ObjectStorageBackend;
  uploadedByUserId: string;
  uploadedAt: string;
  retentionUntil: string | null;
  deletedAt: string | null;
  deletedByUserId: string | null;
  scanStatus: MalwareScanStatus;
  scanEngine: MalwareScannerEngine;
  scannedAt: string;
  scanAuditId: string;
  metadata?: Record<string, string>;
}

export interface ObjectStorageStatus {
  backend: ObjectStorageBackend;
  s3Configured: boolean;
  durableCloud: boolean;
  bucket?: string;
  region: string;
  endpointHost?: string;
  missingVars: string[];
  supportedCategories: ObjectStorageCategory[];
  malwareScanner: MalwareScannerStatusSummary;
  note: string;
}

export interface UploadObjectInput {
  schoolId: string;
  category: ObjectStorageCategory;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  uploadedByUserId: string;
  retentionDays?: number;
  metadata?: Record<string, string>;
}

const LIVE_OBJECTS_ROOT = path.resolve(process.cwd(), 'data', 'uploads', 'objects');

function getLocalObjectsRoot(): string {
  return process.env.SCHOOLSOUL_OBJECTS_DIR
    ? path.resolve(process.env.SCHOOLSOUL_OBJECTS_DIR)
    : LIVE_OBJECTS_ROOT;
}

function getIndexFile(): string {
  return path.join(getLocalObjectsRoot(), '_metadata_index.json');
}

function assertObjectStorageTestIsolation(targetPath: string): void {
  if (process.env.SCHOOLSOUL_TEST_MODE !== 'true') return;
  const resolvedTarget = path.resolve(targetPath);
  if (resolvedTarget === LIVE_OBJECTS_ROOT || resolvedTarget.startsWith(LIVE_OBJECTS_ROOT + path.sep)) {
    throw new Error(
      `[TEST_ISOLATION_GUARD] Refusing object storage write to live path "${resolvedTarget}" while SCHOOLSOUL_TEST_MODE=true. Set SCHOOLSOUL_OBJECTS_DIR to an isolated temporary directory.`
    );
  }
}

export const CATEGORY_MAX_BYTES: Record<ObjectStorageCategory, number> = {
  'student-photo': 5 * 1024 * 1024,
  'staff-document': 10 * 1024 * 1024,
  'report-card': 10 * 1024 * 1024,
  receipt: 5 * 1024 * 1024,
  'market-media': 30 * 1024 * 1024,
  'qr-media': 2 * 1024 * 1024,
  'school-document': 15 * 1024 * 1024,
};

const ALLOWED_EXTENSIONS_BY_MIME: Record<string, string[]> = {
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/webp': ['.webp'],
  'image/gif': ['.gif'],
  'application/pdf': ['.pdf'],
  'video/mp4': ['.mp4'],
  'video/webm': ['.webm'],
  'text/csv': ['.csv'],
  'text/plain': ['.txt'],
};

const DISALLOWED_EXTENSIONS = new Set([
  '.svg', '.html', '.htm', '.xhtml', '.xml', '.js', '.mjs', '.cjs', '.ts',
  '.php', '.py', '.rb', '.sh', '.bash', '.exe', '.bat', '.cmd', '.msi', '.dll', '.jar',
  '.jsp', '.asp', '.aspx', '.swf', '.ps1', '.vbs',
]);

const CATEGORY_ALLOWED_MIMES: Record<ObjectStorageCategory, Set<string>> = {
  'student-photo': new Set(['image/png', 'image/jpeg', 'image/webp']),
  'qr-media': new Set(['image/png', 'image/jpeg', 'image/webp']),
  'market-media': new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']),
  'report-card': new Set(['application/pdf', 'image/png', 'image/jpeg']),
  receipt: new Set(['application/pdf', 'image/png', 'image/jpeg']),
  'staff-document': new Set(['application/pdf', 'image/png', 'image/jpeg', 'text/plain', 'text/csv']),
  'school-document': new Set(['application/pdf', 'image/png', 'image/jpeg', 'text/plain', 'text/csv']),
};

function sanitizePathSegment(value: string): string {
  const cleaned = String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '_');
  return cleaned.slice(0, 120) || 'default';
}

function isValidCategory(raw: string): raw is ObjectStorageCategory {
  return raw in CATEGORY_MAX_BYTES;
}

function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h === '::1' || h === '0.0.0.0' || h.endsWith('.local')) return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  return false;
}

function hasValidMagicBytes(buf: Buffer, mime: string): boolean {
  if (buf.length < 4) return mime === 'text/plain' || mime === 'text/csv';
  switch (mime) {
    case 'image/png':
      return buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    case 'image/jpeg':
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case 'image/gif':
      return buf.subarray(0, 4).toString('ascii') === 'GIF8';
    case 'image/webp':
      return buf.length >= 12 &&
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP';
    case 'application/pdf':
      return buf.subarray(0, 5).toString('ascii') === '%PDF-';
    case 'video/mp4':
      return buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
    case 'video/webm':
      return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
    case 'text/plain':
    case 'text/csv': {
      // Reject binary null bytes and obvious HTML/script payloads
      if (buf.includes(0x00)) return false;
      const sample = buf.subarray(0, Math.min(buf.length, 512)).toString('utf8').toLowerCase();
      if (sample.includes('<script') || sample.includes('<!doctype html') || sample.includes('<svg')) {
        return false;
      }
      return true;
    }
    default:
      return false;
  }
}

function readS3Config() {
  const endpoint = (process.env.OBJECT_STORAGE_S3_ENDPOINT || '').trim();
  const bucket = (process.env.OBJECT_STORAGE_S3_BUCKET || '').trim();
  const region = (process.env.OBJECT_STORAGE_S3_REGION || 'us-east-1').trim();
  const accessKeyId = (process.env.OBJECT_STORAGE_S3_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.OBJECT_STORAGE_S3_SECRET_ACCESS_KEY || '').trim();

  const missingVars: string[] = [];
  if (!endpoint) missingVars.push('OBJECT_STORAGE_S3_ENDPOINT');
  if (!bucket) missingVars.push('OBJECT_STORAGE_S3_BUCKET');
  if (!accessKeyId) missingVars.push('OBJECT_STORAGE_S3_ACCESS_KEY_ID');
  if (!secretAccessKey) missingVars.push('OBJECT_STORAGE_S3_SECRET_ACCESS_KEY');

  const allowLocalLoopbackInTest =
    process.env.SCHOOLSOUL_TEST_MODE === 'true' &&
    process.env.OBJECT_STORAGE_ALLOW_LOOPBACK_TEST === 'true';

  let parsedEndpoint: URL | null = null;
  if (endpoint) {
    try {
      const u = new URL(endpoint);
      const validProtocol = u.protocol === 'https:' || (allowLocalLoopbackInTest && u.protocol === 'http:');
      const hostAllowed = !isBlockedHost(u.hostname) || (allowLocalLoopbackInTest && (u.hostname === '127.0.0.1' || u.hostname === 'localhost'));
      if (validProtocol && hostAllowed) {
        parsedEndpoint = u;
      }
    } catch {
      parsedEndpoint = null;
    }
  }

  const configured = missingVars.length === 0 && parsedEndpoint !== null;
  return {
    configured,
    endpoint,
    parsedEndpoint,
    bucket,
    region,
    accessKeyId,
    secretAccessKey,
    missingVars,
  };
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function signS3Request(params: {
  method: 'PUT' | 'GET' | 'DELETE' | 'HEAD';
  endpoint: URL;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  objectKey: string;
  payloadHash: string;
  contentType?: string;
}): { url: string; headers: Record<string, string> } {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const service = 's3';
  const encodedKey = params.objectKey
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const canonicalUri = `/${encodeURIComponent(params.bucket)}/${encodedKey}`;
  const host = params.endpoint.host;

  const headers: Record<string, string> = {
    host,
    'x-amz-content-sha256': params.payloadHash,
    'x-amz-date': amzDate,
  };
  if (params.contentType) {
    headers['content-type'] = params.contentType;
  }

  const sortedHeaderKeys = Object.keys(headers).sort();
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${headers[k]}\n`).join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    params.method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    params.payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${params.region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, params.region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url: `${params.endpoint.origin}${canonicalUri}`,
    headers: {
      Host: host,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': params.payloadHash,
      Authorization: authorization,
      ...(params.contentType ? { 'Content-Type': params.contentType } : {}),
    },
  };
}

function ensureLocalRoot(): void {
  const root = getLocalObjectsRoot();
  assertObjectStorageTestIsolation(root);
  if (!fs.existsSync(root)) {
    fs.mkdirSync(root, { recursive: true });
  }
}

function readIndex(): StoredObjectRecord[] {
  try {
    const indexFile = getIndexFile();
    if (!fs.existsSync(indexFile)) return [];
    const raw = fs.readFileSync(indexFile, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeIndex(records: StoredObjectRecord[]): void {
  ensureLocalRoot();
  const indexFile = getIndexFile();
  assertObjectStorageTestIsolation(indexFile);
  const tmpFile = `${indexFile}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(records, null, 2), 'utf8');
  fs.renameSync(tmpFile, indexFile);
}

function resolveLocalFilePath(objectKey: string): string {
  const rootResolved = path.resolve(getLocalObjectsRoot());
  const safeKey = objectKey.replace(/^\/+/, '');
  if (!safeKey || safeKey.includes('..') || safeKey.includes('\\')) {
    throw new Error('Invalid object storage key.');
  }
  const fullPath = path.resolve(rootResolved, safeKey);
  if (!fullPath.startsWith(rootResolved + path.sep)) {
    throw new Error('Path traversal blocked by object storage policy.');
  }
  return fullPath;
}

export function getObjectStorageStatus(): ObjectStorageStatus {
  const s3 = readS3Config();
  const malwareScanner = getMalwareScannerStatus();
  if (s3.configured && s3.parsedEndpoint) {
    return {
      backend: 'S3_COMPATIBLE',
      s3Configured: true,
      durableCloud: true,
      bucket: s3.bucket,
      region: s3.region,
      endpointHost: s3.parsedEndpoint.host,
      missingVars: [],
      supportedCategories: Object.keys(CATEGORY_MAX_BYTES) as ObjectStorageCategory[],
      malwareScanner,
      note: 'S3-compatible object storage configured via HTTPS SigV4. Live remote upload verification recommended on staging.',
    };
  }
  return {
    backend: 'LOCAL_DURABLE_DISK',
    s3Configured: false,
    durableCloud: false,
    region: s3.region,
    missingVars: s3.missingVars,
    supportedCategories: Object.keys(CATEGORY_MAX_BYTES) as ObjectStorageCategory[],
    malwareScanner,
    note: 'Using local filesystem storage (data/uploads/objects/). Configure OBJECT_STORAGE_S3_* for durable off-server media storage.',
  };
}

export function validateUploadPayload(input: {
  category: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}): { ok: true; category: ObjectStorageCategory; mimeType: string; extension: string; safeFileName: string } | { ok: false; error: string } {
  if (!isValidCategory(input.category)) {
    return { ok: false, error: `Unsupported storage category: ${input.category}` };
  }
  const category = input.category;
  const safeFileName = path.basename(String(input.fileName || '')).trim();
  if (!safeFileName || safeFileName.includes('\0')) {
    return { ok: false, error: 'A valid fileName is required.' };
  }
  const ext = path.extname(safeFileName).toLowerCase();
  if (!ext || DISALLOWED_EXTENSIONS.has(ext)) {
    return { ok: false, error: `Prohibited or missing file extension (${ext || 'none'}).` };
  }

  const mimeType = String(input.mimeType || '').split(';')[0].trim().toLowerCase();
  const allowedExts = ALLOWED_EXTENSIONS_BY_MIME[mimeType];
  if (!allowedExts || !allowedExts.includes(ext)) {
    return { ok: false, error: `MIME type '${mimeType}' does not match allowed extension '${ext}'.` };
  }
  if (!CATEGORY_ALLOWED_MIMES[category].has(mimeType)) {
    return { ok: false, error: `MIME type '${mimeType}' is not permitted for category '${category}'.` };
  }

  if (!Buffer.isBuffer(input.buffer) || input.buffer.length === 0) {
    return { ok: false, error: 'Uploaded file payload is empty.' };
  }
  const maxBytes = CATEGORY_MAX_BYTES[category];
  if (input.buffer.length > maxBytes) {
    return {
      ok: false,
      error: `File exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit for '${category}'.`,
    };
  }
  if (!hasValidMagicBytes(input.buffer, mimeType)) {
    return { ok: false, error: 'File contents do not match declared MIME type signature.' };
  }

  return { ok: true, category, mimeType, extension: ext, safeFileName };
}

export async function storeObject(input: UploadObjectInput): Promise<StoredObjectRecord> {
  const validated = validateUploadPayload({
    category: input.category,
    fileName: input.fileName,
    mimeType: input.mimeType,
    buffer: input.buffer,
  });
  if (validated.ok === false) {
    throw new Error((validated as { ok: false; error: string }).error);
  }

  const scanResult = await scanBufferForMalware({
    buffer: input.buffer,
    fileName: validated.safeFileName,
    mimeType: validated.mimeType,
  });
  if (scanResult.status === 'INFECTED') {
    throw new Error(
      `Upload rejected by malware security scan (${scanResult.signature || 'INFECTED'}, audit=${scanResult.scanAuditId}).`
    );
  }

  const safeSchoolId = sanitizePathSegment(input.schoolId);
  const id = `obj-${crypto.randomUUID()}`;
  const objectKey = `${safeSchoolId}/${validated.category}/${id}${validated.extension}`;
  const checksum = sha256Hex(input.buffer);
  const s3 = readS3Config();

  let backend: ObjectStorageBackend = 'LOCAL_DURABLE_DISK';

  if (s3.configured && s3.parsedEndpoint) {
    const signed = signS3Request({
      method: 'PUT',
      endpoint: s3.parsedEndpoint,
      bucket: s3.bucket,
      region: s3.region,
      accessKeyId: s3.accessKeyId,
      secretAccessKey: s3.secretAccessKey,
      objectKey,
      payloadHash: checksum,
      contentType: validated.mimeType,
    });
    const res = await fetch(signed.url, {
      method: 'PUT',
      headers: signed.headers,
      body: new Uint8Array(input.buffer),
    });
    if (!res.ok) {
      throw new Error(`S3 object upload failed with HTTP ${res.status}.`);
    }
    backend = 'S3_COMPATIBLE';
  } else {
    const fullPath = resolveLocalFilePath(objectKey);
    assertObjectStorageTestIsolation(fullPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, input.buffer);
  }

  const retentionUntil = input.retentionDays && input.retentionDays > 0
    ? new Date(Date.now() + input.retentionDays * 86400000).toISOString()
    : null;

  const record: StoredObjectRecord = {
    id,
    schoolId: input.schoolId,
    category: validated.category,
    objectKey,
    originalFileName: validated.safeFileName,
    contentType: validated.mimeType,
    extension: validated.extension,
    sizeBytes: input.buffer.length,
    sha256Hex: checksum,
    backend,
    uploadedByUserId: input.uploadedByUserId,
    uploadedAt: new Date().toISOString(),
    retentionUntil,
    deletedAt: null,
    deletedByUserId: null,
    scanStatus: scanResult.status,
    scanEngine: scanResult.engine,
    scannedAt: scanResult.scannedAt,
    scanAuditId: scanResult.scanAuditId,
    metadata: input.metadata,
  };

  if (backend === 'LOCAL_DURABLE_DISK') {
    const metaPath = `${resolveLocalFilePath(objectKey)}.meta.json`;
    assertObjectStorageTestIsolation(metaPath);
    fs.writeFileSync(metaPath, JSON.stringify(record, null, 2), 'utf8');
  }

  const index = readIndex();
  index.unshift(record);
  writeIndex(index);
  return record;
}

export function listTenantObjects(schoolId: string, options?: { category?: string; includeDeleted?: boolean }): StoredObjectRecord[] {
  const index = readIndex();
  return index.filter((rec) => {
    if (rec.schoolId !== schoolId) return false;
    if (!options?.includeDeleted && rec.deletedAt) return false;
    if (options?.category && rec.category !== options.category) return false;
    return true;
  });
}

export function getTenantObjectRecord(schoolId: string, objectId: string): StoredObjectRecord | null {
  const index = readIndex();
  const rec = index.find((r) => r.id === objectId);
  if (!rec) return null;
  if (rec.schoolId !== schoolId) return null;
  return rec;
}

export function findObjectRecordById(objectId: string): StoredObjectRecord | null {
  return readIndex().find((r) => r.id === objectId) || null;
}

export async function retrieveTenantObject(
  schoolId: string,
  objectId: string
): Promise<{ record: StoredObjectRecord; buffer: Buffer } | null> {
  const rec = getTenantObjectRecord(schoolId, objectId);
  if (!rec || rec.deletedAt) return null;

  let buffer: Buffer;
  if (rec.backend === 'S3_COMPATIBLE') {
    const s3 = readS3Config();
    if (!s3.configured || !s3.parsedEndpoint) {
      throw new Error('S3 object storage credentials are no longer configured for retrieval.');
    }
    const signed = signS3Request({
      method: 'GET',
      endpoint: s3.parsedEndpoint,
      bucket: s3.bucket,
      region: s3.region,
      accessKeyId: s3.accessKeyId,
      secretAccessKey: s3.secretAccessKey,
      objectKey: rec.objectKey,
      payloadHash: sha256Hex(''),
    });
    const res = await fetch(signed.url, { method: 'GET', headers: signed.headers });
    if (!res.ok) {
      throw new Error(`S3 object retrieval failed with HTTP ${res.status}.`);
    }
    buffer = Buffer.from(await res.arrayBuffer());
  } else {
    const fullPath = resolveLocalFilePath(rec.objectKey);
    if (!fs.existsSync(fullPath)) return null;
    buffer = fs.readFileSync(fullPath);
  }

  const actualHash = sha256Hex(buffer);
  if (actualHash !== rec.sha256Hex) {
    throw new Error('Object integrity check failed: SHA-256 mismatch.');
  }
  return { record: rec, buffer };
}

export async function softDeleteTenantObject(
  schoolId: string,
  objectId: string,
  deletedByUserId: string
): Promise<{ ok: boolean; reason?: 'NOT_FOUND' | 'FORBIDDEN' | 'RETENTION_LOCKED' | 'ALREADY_DELETED'; record?: StoredObjectRecord }> {
  const index = readIndex();
  const rec = index.find((r) => r.id === objectId);
  if (!rec) return { ok: false, reason: 'NOT_FOUND' };
  if (rec.schoolId !== schoolId) return { ok: false, reason: 'FORBIDDEN' };
  if (rec.deletedAt) return { ok: false, reason: 'ALREADY_DELETED', record: rec };
  if (rec.retentionUntil && Date.now() < new Date(rec.retentionUntil).getTime()) {
    return { ok: false, reason: 'RETENTION_LOCKED', record: rec };
  }

  rec.deletedAt = new Date().toISOString();
  rec.deletedByUserId = deletedByUserId;
  writeIndex(index);

  if (rec.backend === 'LOCAL_DURABLE_DISK') {
    const metaPath = `${resolveLocalFilePath(rec.objectKey)}.meta.json`;
    if (fs.existsSync(metaPath)) {
      fs.writeFileSync(metaPath, JSON.stringify(rec, null, 2), 'utf8');
    }
  }
  return { ok: true, record: rec };
}

/**
 * Raw key-based helpers used by cloudStorageService facade.
 * Always writes to S3 when configured, else durable local disk (never in-memory only).
 */
export async function putRawLocalOrS3Object(key: string, buffer: Buffer, contentType: string): Promise<{ backend: ObjectStorageBackend; sha256Hex: string }> {
  const cleanKey = key.replace(/^\/+/, '');
  if (!cleanKey || cleanKey.includes('..') || cleanKey.includes('\\')) {
    throw new Error('Invalid object key.');
  }
  const hash = sha256Hex(buffer);
  const s3 = readS3Config();
  if (s3.configured && s3.parsedEndpoint) {
    const signed = signS3Request({
      method: 'PUT',
      endpoint: s3.parsedEndpoint,
      bucket: s3.bucket,
      region: s3.region,
      accessKeyId: s3.accessKeyId,
      secretAccessKey: s3.secretAccessKey,
      objectKey: cleanKey,
      payloadHash: hash,
      contentType,
    });
    const res = await fetch(signed.url, {
      method: 'PUT',
      headers: signed.headers,
      body: new Uint8Array(buffer),
    });
    if (!res.ok) throw new Error(`S3 PUT failed with HTTP ${res.status}.`);
    return { backend: 'S3_COMPATIBLE', sha256Hex: hash };
  }
  const fullPath = resolveLocalFilePath(path.join('_facade', cleanKey));
  assertObjectStorageTestIsolation(fullPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, buffer);
  return { backend: 'LOCAL_DURABLE_DISK', sha256Hex: hash };
}

export async function getRawLocalOrS3Object(key: string): Promise<Buffer | null> {
  const cleanKey = key.replace(/^\/+/, '');
  const s3 = readS3Config();
  if (s3.configured && s3.parsedEndpoint) {
    const signed = signS3Request({
      method: 'GET',
      endpoint: s3.parsedEndpoint,
      bucket: s3.bucket,
      region: s3.region,
      accessKeyId: s3.accessKeyId,
      secretAccessKey: s3.secretAccessKey,
      objectKey: cleanKey,
      payloadHash: sha256Hex(''),
    });
    const res = await fetch(signed.url, { method: 'GET', headers: signed.headers });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`S3 GET failed with HTTP ${res.status}.`);
    return Buffer.from(await res.arrayBuffer());
  }
  const fullPath = resolveLocalFilePath(path.join('_facade', cleanKey));
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath);
}

export async function deleteRawLocalOrS3Object(key: string): Promise<boolean> {
  const cleanKey = key.replace(/^\/+/, '');
  const s3 = readS3Config();
  if (s3.configured && s3.parsedEndpoint) {
    const signed = signS3Request({
      method: 'DELETE',
      endpoint: s3.parsedEndpoint,
      bucket: s3.bucket,
      region: s3.region,
      accessKeyId: s3.accessKeyId,
      secretAccessKey: s3.secretAccessKey,
      objectKey: cleanKey,
      payloadHash: sha256Hex(''),
    });
    const res = await fetch(signed.url, { method: 'DELETE', headers: signed.headers });
    return res.ok;
  }
  const fullPath = resolveLocalFilePath(path.join('_facade', cleanKey));
  if (!fs.existsSync(fullPath)) return false;
  fs.unlinkSync(fullPath);
  return true;
}
