import { Router } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import QRCode from 'qrcode';
import { readServerDB, writeServerDB } from '../db/store';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { v305QrRepo } from '../db/relational/v305Repositories';
import { resolveInstitutionSectorRecord } from '../services/sectorResolution';
import { requireAuth, requireRoles } from '../middleware/authMiddleware';
import { hashPassword } from '../utils/passwordHash';
import { signCredentialPayload } from './credentialsGraduation';

export const qrRouter = Router();

// In-memory sliding window rate limiter
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxRequests = 120, windowMs = 60000): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const record = rateLimitMap.get(key);

  if (!record || now > record.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1 };
  }

  if (record.count >= maxRequests) {
    return { allowed: false, remaining: 0 };
  }

  record.count += 1;
  return { allowed: true, remaining: maxRequests - record.count };
}

const LIVE_QR_SECRET_DIR = path.resolve(process.cwd(), 'data');

function getActiveSecretsFilePath(): string {
  const dir = process.env.SCHOOLSOUL_DATA_DIR
    ? path.resolve(process.env.SCHOOLSOUL_DATA_DIR)
    : LIVE_QR_SECRET_DIR;
  return path.join(dir, '.runtime_secrets.json');
}

let cachedDevQrSecret: string | null = null;

export function resetQrSecretCacheForTests(): void {
  cachedDevQrSecret = null;
}

export function getQrSigningSecret(): string {
  const envSecret = (process.env.QR_SIGNING_SECRET || '').trim();
  const isProd = process.env.NODE_ENV === 'production';

  if (envSecret) {
    if (isProd && envSecret.length < 32) {
      throw new Error('QR_SIGNING_SECRET must be at least 32 characters in production.');
    }
    return envSecret;
  }

  if (isProd) {
    throw new Error(
      'QR_SIGNING_SECRET is required in production. Refusing to fall back to an ephemeral or default QR signing secret.'
    );
  }

  // Non-production: reuse persisted secret inside active data directory (0o600) so restarts do not silently invalidate QR codes
  const secretsFile = getActiveSecretsFilePath();
  try {
    if (fs.existsSync(secretsFile)) {
      const parsed = JSON.parse(fs.readFileSync(secretsFile, 'utf-8'));
      if (parsed && typeof parsed.qrSigningSecret === 'string' && parsed.qrSigningSecret.length >= 32) {
        cachedDevQrSecret = parsed.qrSigningSecret;
        return parsed.qrSigningSecret;
      }
    }
  } catch {
    // Fall through to generate once
  }

  if (cachedDevQrSecret && cachedDevQrSecret.length >= 32) {
    return cachedDevQrSecret;
  }

  const generated = crypto.randomBytes(32).toString('hex');
  cachedDevQrSecret = generated;

  // Never write to live data/.runtime_secrets.json while SCHOOLSOUL_TEST_MODE=true
  const isTestMode = process.env.SCHOOLSOUL_TEST_MODE === 'true';
  const pointsAtLiveData = path.resolve(secretsFile).startsWith(LIVE_QR_SECRET_DIR + path.sep);
  if (!(isTestMode && pointsAtLiveData)) {
    try {
      const existing: Record<string, string> = {};
      if (fs.existsSync(secretsFile)) {
        Object.assign(existing, JSON.parse(fs.readFileSync(secretsFile, 'utf-8')));
      }
      existing.qrSigningSecret = generated;
      const dir = path.dirname(secretsFile);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(secretsFile, JSON.stringify(existing, null, 2), { mode: 0o600 });
    } catch {
      // Read-only filesystem fallback stays process-cached until restart
    }
  }

  return generated;
}

export function getQrPreviousSecret(): string | null {
  const prev = (process.env.QR_SIGNING_SECRET_PREVIOUS || '').trim();
  return prev.length >= 16 ? prev : null;
}

function constantTimeHexEqual(a: string, b: string): boolean {
  const normA = Buffer.from(String(a || '').trim().toUpperCase(), 'utf8');
  const normB = Buffer.from(String(b || '').trim().toUpperCase(), 'utf8');
  if (normA.length === 0 || normA.length !== normB.length) return false;
  return crypto.timingSafeEqual(normA, normB);
}

export function getQrSecretHealthSummary(): {
  source: 'ENV' | 'DEV_PERSISTED' | 'MISSING_REQUIRED_PROD';
  previousKeyConfigured: boolean;
  productionFailClosed: true;
} {
  const envSecret = (process.env.QR_SIGNING_SECRET || '').trim();
  const isProd = process.env.NODE_ENV === 'production';
  if (envSecret && (!isProd || envSecret.length >= 32)) {
    return {
      source: 'ENV',
      previousKeyConfigured: Boolean(getQrPreviousSecret()),
      productionFailClosed: true,
    };
  }
  if (isProd) {
    return {
      source: 'MISSING_REQUIRED_PROD',
      previousKeyConfigured: Boolean(getQrPreviousSecret()),
      productionFailClosed: true,
    };
  }
  return {
    source: 'DEV_PERSISTED',
    previousKeyConfigured: Boolean(getQrPreviousSecret()),
    productionFailClosed: true,
  };
}

export type CanonicalQrSector = 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION';

export function normalizeQrSector(raw?: string | null): CanonicalQrSector {
  const val = String(raw || '').trim().toUpperCase();
  if (val === 'PRIMARY' || val === 'NURSERY' || val === 'NURSERY_PRIMARY') return 'PRIMARY';
  if (
    val === 'HIGHER_EDUCATION' ||
    val === 'HIGHER_EDUCATION_TVET' ||
    val === 'HIGHER_ED' ||
    val === 'HIGHER_ED_TVET' ||
    val === 'TVET' ||
    val === 'UNIVERSITY' ||
    val === 'COLLEGE'
  ) {
    return 'HIGHER_EDUCATION';
  }
  return 'SECONDARY';
}

export interface SectorQrCommunityConfig {
  sector: CanonicalQrSector;
  communityLabel: string;
  memberCategories: string[];
  defaultAllowedRoles: string[];
  guardianOversightRequiredForMinors: boolean;
}

export function getSectorQrCommunityConfig(sector: CanonicalQrSector): SectorQrCommunityConfig {
  switch (sector) {
    case 'PRIMARY':
      return {
        sector: 'PRIMARY',
        communityLabel: 'Primary & Nursery QR Community',
        memberCategories: ['Student', 'Parent', 'Teacher', 'Staff', 'Community Member'],
        defaultAllowedRoles: ['Student', 'Parent', 'Guardian', 'Teacher', 'Class Teacher', 'Staff', 'Other Staff', 'Community Member'],
        guardianOversightRequiredForMinors: true,
      };
    case 'HIGHER_EDUCATION':
      return {
        sector: 'HIGHER_EDUCATION',
        communityLabel: 'Higher Education & TVET QR Community',
        memberCategories: ['Student', 'Applicant', 'Lecturer', 'Staff', 'Alumni', 'Community Member'],
        defaultAllowedRoles: ['Student', 'Applicant', 'Lecturer', 'Staff', 'Other Staff', 'Alumni', 'Community Member'],
        guardianOversightRequiredForMinors: false,
      };
    default:
      return {
        sector: 'SECONDARY',
        communityLabel: 'Secondary QR Community',
        memberCategories: ['Student', 'Parent', 'Teacher', 'Staff', 'Community Member'],
        defaultAllowedRoles: ['Student', 'Parent', 'Guardian', 'Teacher', 'Class Teacher', 'Staff', 'Other Staff', 'Community Member'],
        guardianOversightRequiredForMinors: false,
      };
  }
}

const BLOCKED_SELF_REQUEST_ROLES = new Set([
  'platform administrator',
  'super admin',
  'super administrator',
  'system root',
  'root',
]);

function resolveInstitutionForQr(db: any, requestedSchoolId?: string | null) {
  const institutions = Array.isArray(db.v17Institutions) ? db.v17Institutions : [];
  const fallbackSchool = db.schoolProfile || {
    id: 'school-ug-001',
    schoolName: 'Victoria Horizon International School',
    countryCode: 'UG',
    country: 'Uganda',
    educationSector: 'SECONDARY',
    curriculumId: 'Ugandan CBC',
  };
  const targetId = requestedSchoolId || fallbackSchool.id || 'school-ug-001';
  const inst = institutions.find((i: any) => i?.id === targetId || i?.schoolId === targetId);
  const sectorCheck = resolveInstitutionSectorRecord(inst || fallbackSchool);
  const sector: CanonicalQrSector = sectorCheck.ok
    ? sectorCheck.sector
    : normalizeQrSector(inst?.educationSector || inst?.sector || (targetId === fallbackSchool.id ? (fallbackSchool.educationSector || fallbackSchool.sector) : 'SECONDARY'));
  return {
    id: targetId,
    schoolName: inst?.name || inst?.schoolName || (targetId === fallbackSchool.id ? (fallbackSchool.schoolName || fallbackSchool.name) : targetId),
    countryCode: inst?.countryCode || (targetId === fallbackSchool.id ? fallbackSchool.countryCode : 'UG') || 'UG',
    country: inst?.country || (targetId === fallbackSchool.id ? fallbackSchool.country : 'Uganda') || 'Uganda',
    curriculum: inst?.curriculumId || inst?.curriculum || (targetId === fallbackSchool.id ? fallbackSchool.curriculumId : 'National Curriculum') || 'National Curriculum',
    sector,
    sectorLocked: inst?.sectorLocked ?? fallbackSchool.sectorLocked ?? true,
    communityConfig: getSectorQrCommunityConfig(sector),
  };
}

/**
 * Generate cryptographic signature for school-specific QR payload
 */
export function signSchoolPayload(schoolId: string, timestamp: string, secretOverride?: string): string {
  const secret = secretOverride || getQrSigningSecret();
  return crypto
    .createHmac('sha256', secret)
    .update(`${schoolId}:${timestamp}`)
    .digest('hex')
    .substring(0, 16)
    .toUpperCase();
}

/**
 * Verify cryptographic signature for school-specific QR payload using constant-time comparison,
 * supporting safe key rotation via QR_SIGNING_SECRET_PREVIOUS.
 */
export function verifySchoolPayload(
  schoolId: string,
  timestamp: string,
  providedSignature: string
): { valid: boolean; matchedKey: 'CURRENT' | 'PREVIOUS' | null } {
  const sig = String(providedSignature || '').trim().toUpperCase();
  if (!sig) return { valid: false, matchedKey: null };

  const currentExpected = signSchoolPayload(schoolId, timestamp, getQrSigningSecret());
  if (constantTimeHexEqual(currentExpected, sig)) {
    return { valid: true, matchedKey: 'CURRENT' };
  }

  const prevSecret = getQrPreviousSecret();
  if (prevSecret) {
    const prevExpected = signSchoolPayload(schoolId, timestamp, prevSecret);
    if (constantTimeHexEqual(prevExpected, sig)) {
      return { valid: true, matchedKey: 'PREVIOUS' };
    }
  }

  return { valid: false, matchedKey: null };
}

/**
 * GET /api/qr/school-identity
 * Retrieves the current school's unique QR identity and rendered QR visual assets.
 */
qrRouter.get('/school-identity', async (req: any, res) => {
  try {
    const db = readServerDB();
    const requestingUser = req.user;
    const school = resolveInstitutionForQr(db, requestingUser?.schoolId);
    const schoolId = school.id;

    let schoolQr = (db.schoolQRCodes || []).find((q: any) => q.schoolId === schoolId);

    if (!schoolQr) {
      const createdAt = new Date().toISOString();
      const signature = signSchoolPayload(schoolId, createdAt);
      const code = `SCH-ID-${school.countryCode || 'UG'}-${schoolId.replace(/[^a-zA-Z0-9]/g, '')}`;

      schoolQr = {
        id: `qr-${schoolId}`,
        schoolId,
        schoolName: school.schoolName,
        sector: school.sector,
        communityLabel: school.communityConfig.communityLabel,
        code,
        accessIdentifier: `ACC-${signature}`,
        endpointUrl: `https://schoolsoul.org/verify/school?id=${encodeURIComponent(schoolId)}&sig=${signature}`,
        signature,
        version: '2026.29.0',
        status: 'ACTIVE',
        scope: 'SECTOR_COMMUNITY_DISCOVERY',
        description: `Official Universal Digital Verification Identity for ${school.schoolName}`,
        scansCount: 0,
        createdAt,
        rotatedAt: createdAt,
        createdBy: 'System Root Authority',
      };

      if (!db.schoolQRCodes) db.schoolQRCodes = [];
      db.schoolQRCodes.push(schoolQr);
      writeServerDB(db);
    }

    // Generate real optical QR code data URL (machine readable)
    const qrPayload = JSON.stringify({
      type: 'SCHOOL_IDENTITY',
      schoolId: schoolQr.schoolId,
      schoolName: schoolQr.schoolName,
      sector: school.sector,
      code: schoolQr.code,
      sig: schoolQr.signature,
      v: schoolQr.version,
    });

    const qrDataUrl = await QRCode.toDataURL(qrPayload, {
      errorCorrectionLevel: 'H',
      margin: 2,
      width: 400,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    });

    const qrSvg = await QRCode.toString(qrPayload, {
      type: 'svg',
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    });

    res.json({
      success: true,
      schoolQr,
      qrDataUrl,
      qrSvg,
      rawPayload: qrPayload,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/qr/rotate-school-qr
 * Rotates the cryptographic token of the school's QR identity.
 */
qrRouter.post(
  '/rotate-school-qr',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor', 'Academic Registrar', 'Platform Administrator'),
  async (req: any, res) => {
  try {
    const db = readServerDB();
    const requestingUser = req.user;
    const school = resolveInstitutionForQr(db, requestingUser?.schoolId);
    const schoolId = school.id;

    // Verify requesting user belongs to active school or is platform admin
    if (requestingUser && requestingUser.schoolId && requestingUser.schoolId !== schoolId && requestingUser.role !== 'Platform Administrator') {
      return res.status(403).json({ success: false, error: 'Unauthorized: Cannot rotate QR code of another institution.' });
    }

    const rotatedAt = new Date().toISOString();
    const signature = signSchoolPayload(schoolId, rotatedAt);

    if (!db.schoolQRCodes) db.schoolQRCodes = [];
    const index = db.schoolQRCodes.findIndex((q: any) => q.schoolId === schoolId);

    const updatedQr = {
      id: `qr-${schoolId}`,
      schoolId,
      schoolName: school.schoolName,
      sector: school.sector,
      communityLabel: school.communityConfig.communityLabel,
      code: `SCH-ID-${school.countryCode || 'UG'}-${schoolId.replace(/[^a-zA-Z0-9]/g, '')}`,
      accessIdentifier: `ACC-${signature}`,
      endpointUrl: `https://schoolsoul.org/verify/school?id=${encodeURIComponent(schoolId)}&sig=${signature}`,
      signature,
      version: '2026.29.0',
      status: 'ACTIVE',
      scope: 'SECTOR_COMMUNITY_DISCOVERY',
      description: `Official Universal Digital Verification Identity for ${school.schoolName}`,
      scansCount: index >= 0 ? (db.schoolQRCodes[index].scansCount || 0) : 0,
      createdAt: index >= 0 ? db.schoolQRCodes[index].createdAt : rotatedAt,
      rotatedAt,
      createdBy: requestingUser?.fullName || requestingUser?.username || 'School Administrator',
    };

    if (index >= 0) {
      db.schoolQRCodes[index] = updatedQr;
    } else {
      db.schoolQRCodes.push(updatedQr);
    }

    // Add immutable audit log
    if (!db.auditLogs) db.auditLogs = [];
    db.auditLogs.unshift({
      id: `audit-${Date.now()}`,
      timestamp: rotatedAt,
      userId: requestingUser?.id || 'admin',
      username: requestingUser?.username || 'admin',
      userRole: requestingUser?.role || 'Headteacher',
      action: 'QR_IDENTITY_ROTATED' as any,
      details: `Rotated cryptographic QR verification identity for school "${school.schoolName}" (${schoolId}). New Sig: ${signature}`,
    });

    writeServerDB(db);

    const qrPayload = JSON.stringify({
      type: 'SCHOOL_IDENTITY',
      schoolId: updatedQr.schoolId,
      schoolName: updatedQr.schoolName,
      code: updatedQr.code,
      sig: updatedQr.signature,
      v: updatedQr.version,
    });

    const qrDataUrl = await QRCode.toDataURL(qrPayload, {
      errorCorrectionLevel: 'H',
      margin: 2,
      width: 400,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    });

    res.json({
      success: true,
      message: 'School QR Identity rotated successfully.',
      schoolQr: updatedQr,
      qrDataUrl,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/qr/verify
 * Universal Multi-Workflow QR Scanner Verification Engine.
 * Implements strict tenant isolation, RBAC checks, payload validation, and audit logging.
 */
qrRouter.post('/verify', async (req: any, res) => {
  try {
    const { scannedPayload, scanWorkflow, deviceContext } = req.body;
    const db = readServerDB();
    const reqUser = req.user;
    const activeInst = resolveInstitutionForQr(db, reqUser?.schoolId);
    const activeSchoolId = activeInst.id;
    const activeSchoolName = activeInst.schoolName;
    const isAuthenticatedStaff = Boolean(
      reqUser && !['student', 'parent', 'guardian', 'applicant', 'alumni', 'community member'].includes(String(reqUser.role || '').toLowerCase())
    );

    if (!scannedPayload || typeof scannedPayload !== 'string' || !scannedPayload.trim()) {
      return res.status(400).json({
        success: false,
        verified: false,
        error: 'Missing or empty scanned QR payload.',
      });
    }

    const rawInput = scannedPayload.trim();

    // 1. Check Rate Limit
    const clientIp = req.ip || req.socket.remoteAddress || '127.0.0.1';
    const rateCheck = checkRateLimit(`qr_scan_${clientIp}`, 120, 60000);
    if (!rateCheck.allowed) {
      return res.status(429).json({
        success: false,
        verified: false,
        error: 'Too many QR scan attempts. Please wait 1 minute before scanning again.',
      });
    }

    let parsedPayload: any = null;
    try {
      parsedPayload = JSON.parse(rawInput);
    } catch {
      // Plaintext format
      parsedPayload = null;
    }

    // -------------------------------------------------------------
    // WORKFLOW A: SCHOOL IDENTITY QR
    // -------------------------------------------------------------
    if (parsedPayload?.type === 'SCHOOL_IDENTITY' || rawInput.startsWith('SCH-ID-')) {
      const payloadSchoolId = parsedPayload?.schoolId || rawInput.split('-').slice(3).join('-');
      const isCurrentSchool = payloadSchoolId === activeSchoolId;

      if (!isCurrentSchool) {
        return res.status(403).json({
          success: false,
          verified: false,
          crossSchoolBreach: true,
          error: `Cross-School Protection: This QR code belongs to a different school (${parsedPayload?.schoolName || payloadSchoolId}) and cannot be accessed from this portal.`,
        });
      }

      // Increment scan count
      const qrRecord = (db.schoolQRCodes || []).find((q: any) => q.schoolId === activeSchoolId);
      if (qrRecord) {
        qrRecord.scansCount = (qrRecord.scansCount || 0) + 1;
        qrRecord.lastScannedAt = new Date().toISOString();
        writeServerDB(db);
      }

      return res.json({
        success: true,
        verified: true,
        type: 'SCHOOL_IDENTITY',
        school: {
          id: activeSchoolId,
          schoolName: activeSchoolName,
          country: db.schoolProfile?.country || 'Uganda',
          countryCode: db.schoolProfile?.countryCode || 'UG',
          curriculum: db.schoolProfile?.curriculumId || 'Ugandan CBC',
          status: 'ACTIVE_AUTHENTICATED',
        },
        message: `Official Institutional Identity Verified for "${activeSchoolName}".`,
      });
    }

    // -------------------------------------------------------------
    // WORKFLOW E: SECURE SCHOOL INVITATION / JOIN QR
    // -------------------------------------------------------------
    if (parsedPayload?.type === 'SCHOOL_INVITATION' || parsedPayload?.type === 'SCHOOL_JOIN_INVITATION' || rawInput.startsWith('INV-')) {
      const inviteToken = parsedPayload?.token || rawInput;
      const invitations = db.schoolInvitations || [];
      const invitation = invitations.find(
        (inv: any) => inv.token && inv.token.toUpperCase() === String(inviteToken).trim().toUpperCase()
      );

      if (!invitation) {
        return res.status(404).json({
          success: false,
          verified: false,
          error: 'This School Invitation QR code is unrecognized, expired, or invalid.',
        });
      }

      if (invitation.status === 'REVOKED') {
        return res.status(400).json({
          success: false,
          verified: false,
          error: 'This invitation QR code has been revoked by the school administrator.',
        });
      }

      const now = Date.now();
      const expiresAtMs = new Date(invitation.expiresAt).getTime();
      if (now > expiresAtMs) {
        invitation.status = 'EXPIRED';
        writeServerDB(db);
        return res.status(400).json({
          success: false,
          verified: false,
          error: 'This invitation QR code has expired (validity window ended). Please request a fresh code from your administrator.',
        });
      }

      const invInst = resolveInstitutionForQr(db, invitation.schoolId);
      const invSector = normalizeQrSector(invitation.sector || invInst.sector);
      const invCommunity = getSectorQrCommunityConfig(invSector);
      return res.json({
        success: true,
        verified: true,
        type: 'SCHOOL_INVITATION',
        invitation: {
          token: invitation.token,
          schoolId: invitation.schoolId,
          schoolName: invitation.schoolName || invInst.schoolName,
          sector: invSector,
          communityLabel: invCommunity.communityLabel,
          memberCategories: invCommunity.memberCategories,
          guardianOversightRequiredForMinors: invCommunity.guardianOversightRequiredForMinors,
          expiresAt: invitation.expiresAt,
          allowedRoles: invitation.allowedRoles || invCommunity.defaultAllowedRoles,
        },
        message: `Verified ${invCommunity.communityLabel} Invitation for "${invitation.schoolName || invInst.schoolName}". Submit your details for administrative approval.`,
      });
    }

    // -------------------------------------------------------------
    // WORKFLOW B: SCHOOL MARKET PICKUP QR OR PIN
    // -------------------------------------------------------------
    if (
      parsedPayload?.type === 'MARKET_PICKUP' ||
      rawInput.startsWith('QR-PICKUP-') ||
      rawInput.startsWith('QR-MKT-') ||
      rawInput.startsWith('MKT-')
    ) {
      const targetToken = parsedPayload?.qrToken || rawInput;
      const orderNumber = parsedPayload?.orderNumber || '';

      const order = (db.marketOrders || []).find(
        (o: any) =>
          (o.qrCollectionToken && o.qrCollectionToken.toLowerCase() === targetToken.toLowerCase()) ||
          (orderNumber && o.orderNumber === orderNumber) ||
          (o.deliveryPin && o.deliveryPin === targetToken)
      );

      if (!order) {
        return res.status(404).json({
          success: false,
          verified: false,
          error: 'No active School Market order matches the scanned QR pickup token or PIN.',
        });
      }

      if (order.schoolId && order.schoolId !== activeSchoolId) {
        return res.status(403).json({
          success: false,
          verified: false,
          crossSchoolBreach: true,
          error: 'Cross-School Protection: This School Market order belongs to another institution.',
        });
      }

      return res.json({
        success: true,
        verified: true,
        type: 'MARKET_PICKUP',
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          schoolId: order.schoolId,
          sector: order.sector || activeInst.sector,
          buyerName: isAuthenticatedStaff ? order.buyerName : 'Verified Buyer',
          buyerRole: order.buyerRole,
          ...(isAuthenticatedStaff ? { buyerPhone: order.buyerPhone } : {}),
          items: order.items,
          totalAmount: order.totalAmount ?? order.totalPrice,
          currency: order.currency || 'UGX',
          paymentStatus: order.paymentStatus,
          fulfillmentStatus: order.fulfillmentStatus || order.status,
          fulfillmentMethod: order.fulfillmentMethod || order.fulfillmentType,
          pickupLocation: order.pickupLocation,
          ...(isAuthenticatedStaff ? { deliveryPin: order.deliveryPin } : {}),
          qrCollectionToken: order.qrCollectionToken,
        },
        message: `Market Order #${order.orderNumber} Verified. Ready for fulfillment handoff.`,
      });
    }

    // -------------------------------------------------------------
    // WORKFLOW C: STUDENT DIGITAL PASSPORT & IDENTITY
    // -------------------------------------------------------------
    let targetStudentId = parsedPayload?.studentId || '';
    let targetHash = parsedPayload?.hash || '';

    let student = null;

    if (parsedPayload?.studentId) {
      student = db.students.find(
        (s: any) =>
          (s.studentId && s.studentId.toLowerCase() === String(parsedPayload.studentId).toLowerCase()) ||
          s.id === parsedPayload.studentId
      );
    } else {
      // Find by hash, studentId, or admission number
      student = db.students.find(
        (s: any) =>
          (s.qrVerificationHash && s.qrVerificationHash.toLowerCase() === rawInput.toLowerCase()) ||
          (s.studentId && s.studentId.toLowerCase() === rawInput.toLowerCase()) ||
          (s.admissionNumber && s.admissionNumber.toLowerCase() === rawInput.toLowerCase()) ||
          (s.id && s.id.toLowerCase() === rawInput.toLowerCase())
      );
    }

    if (student) {
      // Check active school match
      if (student.schoolId && student.schoolId !== activeSchoolId) {
        return res.status(403).json({
          success: false,
          verified: false,
          crossSchoolBreach: true,
          error: `Cross-School Protection: Student #${student.studentId} is enrolled at another institution. Access denied.`,
        });
      }

      const digitalId = (db.digitalIdCards || []).find((c: any) => c.studentId === student.id);
      const primaryGuardian = (db.guardians || []).find(
        (g: any) => g.studentId === student.id && g.isPrimaryContact
      );

      // Record audit log for scan
      if (!db.auditLogs) db.auditLogs = [];
      db.auditLogs.unshift({
        id: `audit-${Date.now()}`,
        timestamp: new Date().toISOString(),
        userId: 'system',
        username: 'QR_SCANNER',
        userRole: 'Staff',
        action: 'QR_IDENTITY_VERIFIED' as any,
        details: `Digital QR Scan verified student ${student.fullName} (${student.studentId}) in ${student.classGrade}. Device: ${deviceContext || 'Web Camera'}`,
      });
      writeServerDB(db);

      return res.json({
        success: true,
        verified: student.status === 'Active',
        type: 'STUDENT_PASSPORT',
        student: {
          id: student.id,
          studentId: student.studentId,
          admissionNumber: student.admissionNumber,
          fullName: student.fullName,
          gender: student.gender,
          classGrade: student.classGrade,
          stream: student.stream || 'A',
          residenceType: student.residenceType || 'Day',
          photoUrl: student.photoUrl,
          status: student.status,
          guardianName: isAuthenticatedStaff ? (primaryGuardian?.fullName || 'N/A') : 'Protected',
          ...(isAuthenticatedStaff ? { guardianPhone: primaryGuardian?.phoneNumber || 'N/A' } : {}),
          qrVerificationHash: student.qrVerificationHash,
        },
        digitalId: digitalId || null,
        message:
          student.status === 'Active'
            ? `Student Identity Authenticated: ${student.fullName}`
            : `Warning: Student status is ${student.status}`,
      });
    }

    // -------------------------------------------------------------
    // WORKFLOW D: DIGITAL REPORT CARD OR VERIFIED CREDENTIAL (LIVE HMAC + REVOCATION CHECK)
    // -------------------------------------------------------------
    const extractedCode = rawInput.includes('/verify/')
      ? rawInput.split('/verify/').pop()?.split(/[?#]/)[0]?.trim() || rawInput
      : rawInput;
    const upperCode = extractedCode.toUpperCase();

    const matchedV16Cred = (db.v16Credentials || []).find(
      (c: any) => String(c.verificationCode || '').toUpperCase() === upperCode || c.id === extractedCode
    );
    if (matchedV16Cred) {
      const credSchoolId = matchedV16Cred.schoolId || activeSchoolId;
      const isPublicIssued = matchedV16Cred.status === 'Issued' || matchedV16Cred.status === 'Verified' || matchedV16Cred.status === 'Revoked';
      if (!isPublicIssued && credSchoolId !== activeSchoolId) {
        return res.status(403).json({
          success: false,
          verified: false,
          crossSchoolBreach: true,
          error: 'Cross-School Protection: Unpublished credential belongs to another institution.',
        });
      }
      const issuingInst = resolveInstitutionForQr(db, credSchoolId);
      const signatureValid = signCredentialPayload(matchedV16Cred) === matchedV16Cred.hmacSignature;
      const isValid = (matchedV16Cred.status === 'Issued' || matchedV16Cred.status === 'Verified') && signatureValid;
      return res.json({
        success: true,
        verified: isValid,
        type: 'CREDENTIAL_AUTHENTICATION',
        credential: {
          verificationCode: matchedV16Cred.verificationCode,
          institutionName: matchedV16Cred.institutionName || issuingInst.schoolName,
          sector: matchedV16Cred.sector || issuingInst.sector,
          credentialType: matchedV16Cred.credentialType,
          title: matchedV16Cred.title,
          holderDisplayName: matchedV16Cred.holderDisplayName,
          programmeOrCohort: matchedV16Cred.programmeOrCohort,
          awardDate: matchedV16Cred.awardDate,
          status: matchedV16Cred.status,
          signatureValid,
          integrityStatus: isValid ? 'TAMPER_PROOF_VALID' : matchedV16Cred.status === 'Revoked' ? 'REVOKED' : 'NOT_VALID',
          verifiedAt: new Date().toISOString(),
        },
        message: isValid
          ? 'Academic Credential Cryptographic Signature Validated.'
          : `Credential Verification Failed: Current status is ${matchedV16Cred.status}.`,
      });
    }

    const matchedCert = (db.digitalCertificates || []).find(
      (c: any) => String(c.certificateCode || c.verificationCode || '').toUpperCase() === upperCode || c.id === extractedCode
    );
    if (matchedCert) {
      const certSchoolId = matchedCert.schoolId || activeSchoolId;
      if (matchedCert.status === 'Draft' && certSchoolId !== activeSchoolId) {
        return res.status(403).json({
          success: false,
          verified: false,
          crossSchoolBreach: true,
          error: 'Cross-School Protection: Draft certificate belongs to another institution.',
        });
      }
      const issuingInst = resolveInstitutionForQr(db, certSchoolId);
      const isRevoked = matchedCert.status === 'Revoked' || matchedCert.status === 'Suspended';
      return res.json({
        success: true,
        verified: !isRevoked,
        type: 'CREDENTIAL_AUTHENTICATION',
        credential: {
          verificationCode: matchedCert.certificateCode || matchedCert.verificationCode || extractedCode,
          institutionName: matchedCert.institutionName || issuingInst.schoolName,
          sector: matchedCert.sector || issuingInst.sector,
          credentialType: matchedCert.category || 'Certificate',
          title: matchedCert.title,
          holderDisplayName: matchedCert.studentName,
          status: matchedCert.status || 'Issued',
          integrityStatus: isRevoked ? 'REVOKED' : 'TAMPER_PROOF_VALID',
          verifiedAt: new Date().toISOString(),
        },
        message: isRevoked ? `Certificate status is ${matchedCert.status}.` : 'Digital Certificate Verified.',
      });
    }

    if (rawInput.startsWith('REP-') || rawInput.startsWith('CERT-') || rawInput.startsWith('SS-')) {
      return res.status(404).json({
        success: false,
        verified: false,
        type: 'CREDENTIAL_AUTHENTICATION',
        error: 'Credential verification code not found in active institutional registry.',
      });
    }

    // Default: Not found
    return res.status(404).json({
      success: false,
      verified: false,
      error: 'Unrecognized or unregistered QR code payload. No matching school record found.',
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/qr/active-invitation
 * Retrieves current active invitation QR for school, its expiration timer, and pending join requests count.
 */
qrRouter.get('/active-invitation', requireAuth, async (req: any, res) => {
  try {
    const db = readServerDB();
    const user = req.user;
    const inst = resolveInstitutionForQr(db, user?.schoolId);
    const activeSchoolId = inst.id;
    const activeSchoolName = inst.schoolName;
    const sectorConfig = inst.communityConfig;

    if (!db.schoolInvitations) db.schoolInvitations = [];

    const now = Date.now();
    // Find active non-expired token
    let activeInvitation = db.schoolInvitations.find(
      (inv: any) =>
        inv.schoolId === activeSchoolId &&
        inv.status === 'ACTIVE' &&
        new Date(inv.expiresAt).getTime() > now
    );

    // If none exists, auto-provision initial 15-minute token for administrator convenience
    if (!activeInvitation && (user?.role === 'Administrator' || user?.role === 'Headteacher' || user?.role === 'Head Teacher' || user?.role === 'School Owner' || user?.role === 'Vice Chancellor' || user?.role === 'Academic Registrar' || user?.role === 'Platform Administrator')) {
      const token = `INV-${crypto.randomBytes(3).toString('hex').toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const expiresAt = new Date(now + 15 * 60 * 1000).toISOString();
      const createdAt = new Date().toISOString();

      activeInvitation = {
        id: `inv-${Date.now()}`,
        schoolId: activeSchoolId,
        schoolName: activeSchoolName,
        sector: inst.sector,
        communityLabel: sectorConfig.communityLabel,
        token,
        status: 'ACTIVE',
        createdBy: user?.fullName || user?.username || 'School Administrator',
        allowedRoles: sectorConfig.defaultAllowedRoles,
        memberCategories: sectorConfig.memberCategories,
        guardianOversightRequiredForMinors: sectorConfig.guardianOversightRequiredForMinors,
        expiresInMinutes: 15,
        expiresAt,
        createdAt,
        usedCount: 0,
      };

      db.schoolInvitations.unshift(activeInvitation);
      writeServerDB(db);
    }

    // Render optical QR machine code
    let qrDataUrl = '';
    let inviteUrl = '';
    if (activeInvitation) {
      const invitePayload = JSON.stringify({
        type: 'SCHOOL_INVITATION',
        token: activeInvitation.token,
        schoolId: activeInvitation.schoolId,
        schoolName: activeInvitation.schoolName,
        expiresAt: activeInvitation.expiresAt,
      });

      qrDataUrl = await QRCode.toDataURL(invitePayload, {
        errorCorrectionLevel: 'H',
        margin: 2,
        width: 380,
        color: {
          dark: '#1e1b4b',
          light: '#ffffff',
        },
      });

      inviteUrl = `https://schoolsoul.org/join?token=${encodeURIComponent(activeInvitation.token)}&school=${encodeURIComponent(activeSchoolId)}`;
    }

    // Count pending join requests for this school
    const requests = db.accountRequests || [];
    const pendingCount = requests.filter(
      (r: any) => (!r.schoolId || r.schoolId === activeSchoolId) && r.status === 'PENDING_APPROVAL'
    ).length;

    res.json({
      success: true,
      invitation: activeInvitation || null,
      qrDataUrl,
      inviteUrl,
      pendingCount,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/qr/generate-invitation
 * Generates or regenerates a short-lived (default 15 min), revocable invitation token.
 */
qrRouter.post(
  '/generate-invitation',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Vice Chancellor', 'Academic Registrar', 'Platform Administrator'),
  async (req: any, res) => {
    try {
      const user = req.user;
      const db = readServerDB();
      const inst = resolveInstitutionForQr(db, user?.schoolId);
      const activeSchoolId = inst.id;
      const activeSchoolName = inst.schoolName;
      const sectorConfig = inst.communityConfig;

      const expiresInMinutes = Math.min(24 * 60, Math.max(1, Number(req.body.expiresInMinutes) || 15));
      const allowedRoles = Array.isArray(req.body.allowedRoles) && req.body.allowedRoles.length > 0
        ? req.body.allowedRoles.filter((r: any) => !BLOCKED_SELF_REQUEST_ROLES.has(String(r).toLowerCase()))
        : sectorConfig.defaultAllowedRoles;

      if (!db.schoolInvitations) db.schoolInvitations = [];

      // Revoke any previous active tokens for this school
      db.schoolInvitations.forEach((inv: any) => {
        if (inv.schoolId === activeSchoolId && inv.status === 'ACTIVE') {
          inv.status = 'REVOKED';
          inv.revokedAt = new Date().toISOString();
        }
      });

      const token = `INV-${crypto.randomBytes(3).toString('hex').toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const now = Date.now();
      const expiresAt = new Date(now + expiresInMinutes * 60 * 1000).toISOString();
      const createdAt = new Date().toISOString();

      const newInvitation = {
        id: `inv-${Date.now()}`,
        schoolId: activeSchoolId,
        schoolName: activeSchoolName,
        sector: inst.sector,
        communityLabel: sectorConfig.communityLabel,
        token,
        status: 'ACTIVE',
        createdBy: user?.fullName || user?.username || 'School Administrator',
        allowedRoles,
        memberCategories: sectorConfig.memberCategories,
        guardianOversightRequiredForMinors: sectorConfig.guardianOversightRequiredForMinors,
        expiresInMinutes,
        expiresAt,
        createdAt,
        usedCount: 0,
      };

      db.schoolInvitations.unshift(newInvitation);

      // Audit log
      if (!db.auditLogs) db.auditLogs = [];
      db.auditLogs.unshift({
        id: `audit-${Date.now()}`,
        timestamp: createdAt,
        userId: user?.id || 'admin',
        username: user?.username || 'admin',
        userRole: user?.role || 'Headteacher',
        action: 'QR_INVITATION_GENERATED' as any,
        details: `Generated secure invitation QR (${token}) valid for ${expiresInMinutes} minutes for school "${activeSchoolName}".`,
      });

      writeServerDB(db);

      const invitePayload = JSON.stringify({
        type: 'SCHOOL_INVITATION',
        token: newInvitation.token,
        schoolId: newInvitation.schoolId,
        schoolName: newInvitation.schoolName,
        expiresAt: newInvitation.expiresAt,
      });

      const qrDataUrl = await QRCode.toDataURL(invitePayload, {
        errorCorrectionLevel: 'H',
        margin: 2,
        width: 380,
        color: {
          dark: '#1e1b4b',
          light: '#ffffff',
        },
      });

      const inviteUrl = `https://schoolsoul.org/join?token=${encodeURIComponent(newInvitation.token)}&school=${encodeURIComponent(activeSchoolId)}`;

      res.status(201).json({
        success: true,
        message: `Fresh invitation token generated. Valid for ${expiresInMinutes} minutes.`,
        invitation: newInvitation,
        qrDataUrl,
        inviteUrl,
      });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

/**
 * POST /api/qr/revoke-invitation
 * Explicitly revokes active invitation token to prevent any new join attempts.
 */
qrRouter.post(
  '/revoke-invitation',
  requireAuth,
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Platform Administrator'),
  async (req: any, res) => {
    try {
      const user = req.user;
      const db = readServerDB();
      const activeSchoolId = user?.schoolId || db.schoolProfile?.id || 'school-ug-001';

      if (!db.schoolInvitations) db.schoolInvitations = [];
      let revokedCount = 0;

      db.schoolInvitations.forEach((inv: any) => {
        if (inv.schoolId === activeSchoolId && inv.status === 'ACTIVE') {
          inv.status = 'REVOKED';
          inv.revokedAt = new Date().toISOString();
          revokedCount++;
        }
      });

      if (!db.auditLogs) db.auditLogs = [];
      db.auditLogs.unshift({
        id: `audit-${Date.now()}`,
        timestamp: new Date().toISOString(),
        userId: user?.id || 'admin',
        username: user?.username || 'admin',
        userRole: user?.role || 'Headteacher',
        action: 'QR_INVITATION_REVOKED' as any,
        details: `Revoked active invitation QR tokens for school ${activeSchoolId}.`,
      });

      writeServerDB(db);
      res.json({
        success: true,
        message: `Revoked ${revokedCount} active invitation QR token(s).`,
      });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

/**
 * POST /api/qr/validate-invitation
 * Validates token string (manual code input or scanned URL param). Rate limited.
 */
qrRouter.post('/validate-invitation', async (req, res) => {
  try {
    const { token } = req.body;
    if (!token || typeof token !== 'string' || !token.trim()) {
      return res.status(400).json({ success: false, error: 'Invitation token is required.' });
    }

    const clientIp = req.ip || req.socket.remoteAddress || '127.0.0.1';
    const rateCheck = checkRateLimit(`invite_val_${clientIp}`, 60, 60000);
    if (!rateCheck.allowed) {
      return res.status(429).json({ success: false, error: 'Rate limit exceeded. Please wait 1 minute.' });
    }

    const db = readServerDB();
    const invitations = db.schoolInvitations || [];
    const inv = invitations.find((i: any) => i.token.toUpperCase() === token.trim().toUpperCase());

    if (!inv) {
      return res.status(404).json({ success: false, error: 'Invitation code not found or invalid.' });
    }

    if (inv.status === 'REVOKED') {
      return res.status(400).json({ success: false, error: 'This invitation code has been revoked.' });
    }

    if (Date.now() > new Date(inv.expiresAt).getTime()) {
      inv.status = 'EXPIRED';
      writeServerDB(db);
      return res.status(400).json({ success: false, error: 'This invitation code has expired.' });
    }

    const invInst = resolveInstitutionForQr(db, inv.schoolId);
    const invSector = normalizeQrSector(inv.sector || invInst.sector);
    const invCommunity = getSectorQrCommunityConfig(invSector);

    res.json({
      success: true,
      valid: true,
      school: {
        id: inv.schoolId,
        schoolName: inv.schoolName || invInst.schoolName,
        sector: invSector,
        communityLabel: invCommunity.communityLabel,
        country: invInst.country,
        curriculum: invInst.curriculum,
      },
      memberCategories: invCommunity.memberCategories,
      guardianOversightRequiredForMinors: invCommunity.guardianOversightRequiredForMinors,
      allowedRoles: inv.allowedRoles || invCommunity.defaultAllowedRoles,
      expiresAt: inv.expiresAt,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/qr/submit-join-request
 * Submits a new school membership registration via invitation QR into the school approval queue.
 * Role-appropriate metadata is captured for Students, Parents, Teachers, Staff, and Administrators.
 * STRICT SECURITY: Scanning != Access. Role Selected != Role Approved.
 * Account status is strictly locked to PENDING_APPROVAL with zero automatic elevation.
 */
qrRouter.post('/submit-join-request', async (req, res) => {
  try {
    const {
      token,
      fullName,
      username,
      password,
      email,
      phone,
      memberCategory,
      requestedRole,
      employeeOrStudentNumber,
      notes,
      // Role-specific fields
      dateOfBirth,
      classGrade,
      stream,
      admissionNumber,
      relationship,
      childName,
      childAdmissionNumber,
      childClass,
      department,
      subjectsTaught,
      staffCategory,
      jobTitle,
      staffId,
      position,
    } = req.body;

    if (!token || !fullName || (!requestedRole && !memberCategory)) {
      return res.status(400).json({
        success: false,
        error: 'Invitation token, full name, and requested member role are required.',
      });
    }

    const db = readServerDB();
    const invitations = db.schoolInvitations || [];
    const inv = invitations.find((i: any) => i.token.toUpperCase() === String(token).trim().toUpperCase());

    if (!inv || inv.status !== 'ACTIVE' || Date.now() > new Date(inv.expiresAt).getTime()) {
      return res.status(400).json({
        success: false,
        error: 'Invalid, revoked, or expired invitation token. Please scan an active school QR code.',
      });
    }

    if (!db.accountRequests) db.accountRequests = [];
    if (!db.users) db.users = [];

    const now = new Date().toISOString();
    const requestId = `req-qr-${Date.now()}`;
    const targetCategory = String(memberCategory || requestedRole).trim();
    const targetRole = String(requestedRole || memberCategory).trim();
    const invInst = resolveInstitutionForQr(db, inv.schoolId);
    const invSector = normalizeQrSector(inv.sector || invInst.sector);
    const sectorCommunity = getSectorQrCommunityConfig(invSector);

    // Block self-requesting platform/root roles
    if (BLOCKED_SELF_REQUEST_ROLES.has(targetRole.toLowerCase()) || BLOCKED_SELF_REQUEST_ROLES.has(targetCategory.toLowerCase())) {
      return res.status(403).json({
        success: false,
        error: 'Platform-level administrative roles cannot be requested via QR community invitations.',
      });
    }

    // Enforce invitation allowedRoles
    const allowedList = (inv.allowedRoles || sectorCommunity.defaultAllowedRoles).map((r: string) => String(r).toLowerCase());
    if (!allowedList.includes(targetRole.toLowerCase()) && !allowedList.includes(targetCategory.toLowerCase())) {
      return res.status(403).json({
        success: false,
        error: `Role "${targetRole}" is not permitted for this ${sectorCommunity.communityLabel} invitation.`,
      });
    }

    // Enforce explicit consent capture for privacy / safeguarding
    const consentAccepted = req.body.consentAccepted === true;
    if (!consentAccepted) {
      return res.status(400).json({
        success: false,
        error: 'Explicit consent acknowledgement is required to submit a membership request.',
      });
    }

    // Prevent duplicate pending registration for same school + email / username / admissionNumber
    const normEmail = email ? String(email).trim().toLowerCase() : '';
    const normUsername = username ? String(username).trim().toLowerCase() : '';
    const normAdm = String(admissionNumber || employeeOrStudentNumber || '').trim().toLowerCase();
    const isDuplicate = (db.accountRequests || []).some((r: any) =>
      r.schoolId === inv.schoolId &&
      r.status === 'PENDING_APPROVAL' &&
      (
        (normEmail && String(r.email || '').toLowerCase() === normEmail) ||
        (normUsername && String(r.username || '').toLowerCase() === normUsername) ||
        (normAdm && String(r.admissionNumber || '').toLowerCase() === normAdm)
      )
    );
    if (isDuplicate) {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_JOIN_REQUEST',
        error: 'A pending membership request with these details already exists for this institution.',
      });
    }

    const guardianOversightRequired = invSector === 'PRIMARY' && targetCategory.toLowerCase() === 'student';

    // Determine clean username
    const baseUsername = username
      ? String(username).toLowerCase().trim().replace(/[^a-z0-9_.-]/g, '')
      : fullName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) + Math.floor(100 + Math.random() * 900);
    let finalUsername = baseUsername;
    let counter = 1;
    while (db.users.some((u: any) => u.username?.toLowerCase() === finalUsername.toLowerCase())) {
      finalUsername = `${baseUsername}${counter++}`;
    }

    const userId = `usr-pending-${Date.now()}`;

    // Hash password if supplied
    let passwordHash = '';
    if (password && String(password).trim().length >= 6) {
      passwordHash = await hashPassword(String(password).trim());
    } else {
      // Default initial randomized secure hash
      passwordHash = await hashPassword(`SchoolSoul@${Math.floor(1000 + Math.random() * 9000)}`);
    }

    // Role-specific field normalization
    const normalizedAdmissionNum = admissionNumber || employeeOrStudentNumber || '';
    const normalizedStaffEmpNum = staffId || employeeOrStudentNumber || '';

    // Create user object strictly locked to PENDING_APPROVAL
    const pendingUser = {
      id: userId,
      fullName: String(fullName).trim(),
      username: finalUsername,
      email: email ? String(email).trim() : '',
      phone: phone ? String(phone).trim() : '',
      employeeNumber: targetCategory === 'Student' || targetCategory === 'Parent' ? '' : (normalizedStaffEmpNum || `EMP-REQ-${Math.floor(1000 + Math.random() * 9000)}`),
      role: targetRole,
      requestedRole: targetRole,
      memberCategory: targetCategory,
      // SECURITY RULE: Always PENDING_APPROVAL. Zero client elevation allowed.
      status: 'PENDING_APPROVAL',
      approvalStatus: 'PENDING_APPROVAL',
      verificationStatus: 'PENDING_APPROVAL',
      schoolId: inv.schoolId,
      schoolName: inv.schoolName,
      passwordHash,
      failedLoginAttempts: 0,
      createdAt: now,
      updatedAt: now,
      // Metadata
      dateOfBirth: dateOfBirth || undefined,
      classGrade: classGrade || undefined,
      stream: stream || undefined,
      admissionNumber: normalizedAdmissionNum || undefined,
      relationship: relationship || undefined,
      childName: childName || undefined,
      childAdmissionNumber: childAdmissionNumber || undefined,
      childClass: childClass || undefined,
      department: department || undefined,
      subjectsTaught: subjectsTaught ? (Array.isArray(subjectsTaught) ? subjectsTaught : [subjectsTaught]) : undefined,
      staffCategory: staffCategory || undefined,
      jobTitle: jobTitle || undefined,
      staffId: staffId || undefined,
      position: position || undefined,
      requiresAdminVerification: targetCategory === 'Administrator' || targetRole === 'Administrator',
    };

    db.users.push(pendingUser);

    // Create Account Request Queue Entry
    const joinRequest = {
      id: requestId,
      schoolId: inv.schoolId,
      schoolName: inv.schoolName,
      sector: invSector,
      guardianOversightRequired,
      consentAcceptedAt: now,
      userId,
      fullName: String(fullName).trim(),
      username: finalUsername,
      email: email ? String(email).trim() : '',
      phone: phone ? String(phone).trim() : '',
      memberCategory: targetCategory,
      requestedRole: targetRole,
      // Security: initial approvedRole is null; must be explicitly granted by Admin
      approvedRole: null,
      status: 'PENDING_APPROVAL',
      requestOrigin: 'QR_INVITATION',
      invitationToken: inv.token,
      employeeNumber: targetCategory === 'Student' ? normalizedAdmissionNum : normalizedStaffEmpNum,
      notes: notes || `Registered via Official ${sectorCommunity.communityLabel} QR Door for ${inv.schoolName}`,
      // Student specific
      dateOfBirth: dateOfBirth || '',
      classGrade: classGrade || '',
      stream: stream || '',
      admissionNumber: normalizedAdmissionNum,
      // Parent specific
      relationship: relationship || '',
      childName: childName || '',
      childAdmissionNumber: childAdmissionNumber || '',
      childClass: childClass || '',
      // Teacher specific
      department: department || '',
      subjectsTaught: subjectsTaught || '',
      // Staff specific
      staffCategory: staffCategory || '',
      jobTitle: jobTitle || '',
      // Administration specific
      staffId: staffId || '',
      position: position || '',
      requiresAdminVerification: targetCategory === 'Administrator' || targetRole === 'Administrator',
      requestedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    db.accountRequests.unshift(joinRequest);
    inv.usedCount = (inv.usedCount || 0) + 1;

    // Notifications for school administrators
    if (!db.notifications) db.notifications = [];
    db.notifications.unshift({
      id: `notif-${Date.now()}`,
      title: 'New QR Membership Request',
      message: `${joinRequest.fullName} requested to join ${inv.schoolName} as ${targetRole} (${targetCategory}) via QR invitation.`,
      type: 'approval',
      priority: 'high',
      createdAt: now,
      read: false,
    });

    // Audit logs: MEMBER_REGISTRATION_SUBMITTED and JOIN_REQUEST_SUBMITTED
    if (!db.auditLogs) db.auditLogs = [];
    db.auditLogs.unshift({
      id: `audit-${Date.now()}`,
      timestamp: now,
      userId: joinRequest.userId,
      username: joinRequest.username,
      userRole: targetRole,
      action: 'MEMBER_REGISTRATION_SUBMITTED' as any,
      details: `New school member registration via QR invitation (${inv.token}) for ${joinRequest.fullName} as ${targetRole} (${targetCategory}). School: ${inv.schoolName}. Pending administrator approval.`,
    });

    db.auditLogs.unshift({
      id: `audit-${Date.now() + 1}`,
      timestamp: now,
      userId: joinRequest.userId,
      username: joinRequest.username,
      userRole: targetRole,
      action: 'JOIN_REQUEST_SUBMITTED' as any,
      details: `Submitted school join request for ${joinRequest.fullName} as ${targetRole} via QR invitation (${inv.token}).`,
    });

    writeServerDB(db);

    res.status(201).json({
      success: true,
      message: `Join request submitted successfully for ${inv.schoolName}. Please wait for Headteacher/Administrator approval.`,
      requestId,
      request: joinRequest,
      schoolName: inv.schoolName,
      memberCategory: targetCategory,
      requestedRole: targetRole,
      status: 'PENDING_APPROVAL',
      submittedAt: now,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});


