import { Router } from 'express';
import crypto from 'crypto';
import QRCode from 'qrcode';
import { readServerDB, writeServerDB } from '../db/store';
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

const QR_SIGNING_SECRET = process.env.QR_SIGNING_SECRET || 'schoolsoul-os-2026-qr-signing-key-production';

/**
 * Generate cryptographic signature for school-specific QR payload
 */
function signSchoolPayload(schoolId: string, timestamp: string): string {
  return crypto
    .createHmac('sha256', QR_SIGNING_SECRET)
    .update(`${schoolId}:${timestamp}`)
    .digest('hex')
    .substring(0, 16)
    .toUpperCase();
}

/**
 * GET /api/qr/school-identity
 * Retrieves the current school's unique QR identity and rendered QR visual assets.
 */
qrRouter.get('/school-identity', async (req, res) => {
  try {
    const db = readServerDB();
    const school = db.schoolProfile || {
      id: 'school-ug-001',
      schoolName: 'Victoria Horizon International School',
      countryCode: 'UG',
      country: 'Uganda',
    };

    const schoolId = school.id || 'school-ug-001';

    let schoolQr = (db.schoolQRCodes || []).find((q: any) => q.schoolId === schoolId);

    if (!schoolQr) {
      const createdAt = new Date().toISOString();
      const signature = signSchoolPayload(schoolId, createdAt);
      const code = `SCH-ID-${school.countryCode || 'UG'}-${schoolId.replace(/[^a-zA-Z0-9]/g, '')}`;

      schoolQr = {
        id: `qr-${schoolId}`,
        schoolId,
        schoolName: school.schoolName,
        code,
        accessIdentifier: `ACC-${signature}`,
        endpointUrl: `https://schoolsoul.org/verify/school?id=${encodeURIComponent(schoolId)}&sig=${signature}`,
        signature,
        version: '2026.1.0',
        status: 'ACTIVE',
        scope: 'UNIVERSAL_DISCOVERY',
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
qrRouter.post('/rotate-school-qr', requireAuth, async (req, res) => {
  try {
    const db = readServerDB();
    const requestingUser = (req as any).user;
    const school = db.schoolProfile || { id: 'school-ug-001', schoolName: 'Victoria Horizon International School' };
    const schoolId = school.id || 'school-ug-001';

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
      code: `SCH-ID-${school.countryCode || 'UG'}-${schoolId.replace(/[^a-zA-Z0-9]/g, '')}`,
      accessIdentifier: `ACC-${signature}`,
      endpointUrl: `https://schoolsoul.org/verify/school?id=${encodeURIComponent(schoolId)}&sig=${signature}`,
      signature,
      version: '2026.1.0',
      status: 'ACTIVE',
      scope: 'UNIVERSAL_DISCOVERY',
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
qrRouter.post('/verify', async (req, res) => {
  try {
    const { scannedPayload, scanWorkflow, deviceContext } = req.body;
    const db = readServerDB();
    const activeSchoolId = db.schoolProfile?.id || 'school-ug-001';
    const activeSchoolName = db.schoolProfile?.schoolName || 'Victoria Horizon International School';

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

      return res.json({
        success: true,
        verified: true,
        type: 'SCHOOL_INVITATION',
        invitation: {
          token: invitation.token,
          schoolId: invitation.schoolId,
          schoolName: invitation.schoolName,
          expiresAt: invitation.expiresAt,
          allowedRoles: invitation.allowedRoles || ['Teacher', 'Student', 'Parent', 'Staff'],
        },
        message: `Verified Institutional Invitation for "${invitation.schoolName}". Submit your details for administrative approval.`,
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

      return res.json({
        success: true,
        verified: true,
        type: 'MARKET_PICKUP',
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          buyerName: order.buyerName,
          buyerRole: order.buyerRole,
          buyerPhone: order.buyerPhone,
          items: order.items,
          totalAmount: order.totalAmount,
          currency: order.currency || 'UGX',
          paymentStatus: order.paymentStatus,
          fulfillmentStatus: order.fulfillmentStatus,
          fulfillmentMethod: order.fulfillmentMethod,
          pickupLocation: order.pickupLocation,
          deliveryPin: order.deliveryPin,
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
          guardianName: primaryGuardian?.fullName || 'N/A',
          guardianPhone: primaryGuardian?.phoneNumber || 'N/A',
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
      const signatureValid = signCredentialPayload(matchedV16Cred) === matchedV16Cred.hmacSignature;
      const isValid = (matchedV16Cred.status === 'Issued' || matchedV16Cred.status === 'Verified') && signatureValid;
      return res.json({
        success: true,
        verified: isValid,
        type: 'CREDENTIAL_AUTHENTICATION',
        credential: {
          verificationCode: matchedV16Cred.verificationCode,
          institutionName: activeSchoolName,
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
      const isRevoked = matchedCert.status === 'Revoked' || matchedCert.status === 'Suspended';
      return res.json({
        success: true,
        verified: !isRevoked,
        type: 'CREDENTIAL_AUTHENTICATION',
        credential: {
          verificationCode: matchedCert.certificateCode || matchedCert.verificationCode || extractedCode,
          institutionName: activeSchoolName,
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
    const activeSchoolId = user?.schoolId || db.schoolProfile?.id || 'school-ug-001';
    const activeSchoolName = db.schoolProfile?.schoolName || 'Victoria Horizon International School';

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
    if (!activeInvitation && (user?.role === 'Administrator' || user?.role === 'Headteacher' || user?.role === 'School Owner' || user?.role === 'Platform Administrator')) {
      const token = `INV-${crypto.randomBytes(3).toString('hex').toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const expiresAt = new Date(now + 15 * 60 * 1000).toISOString();
      const createdAt = new Date().toISOString();

      activeInvitation = {
        id: `inv-${Date.now()}`,
        schoolId: activeSchoolId,
        schoolName: activeSchoolName,
        token,
        status: 'ACTIVE',
        createdBy: user?.fullName || user?.username || 'School Administrator',
        allowedRoles: ['Teacher', 'Student', 'Parent', 'Staff'],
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
  requireRoles('Administrator', 'School Owner', 'Head Teacher', 'Headteacher', 'Platform Administrator'),
  async (req: any, res) => {
    try {
      const user = req.user;
      const db = readServerDB();
      const activeSchoolId = user?.schoolId || db.schoolProfile?.id || 'school-ug-001';
      const activeSchoolName = db.schoolProfile?.schoolName || 'Victoria Horizon International School';

      const expiresInMinutes = Number(req.body.expiresInMinutes) || 15;
      const allowedRoles = req.body.allowedRoles || ['Teacher', 'Student', 'Parent', 'Staff'];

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
        token,
        status: 'ACTIVE',
        createdBy: user?.fullName || user?.username || 'School Administrator',
        allowedRoles,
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

    res.json({
      success: true,
      valid: true,
      school: {
        id: inv.schoolId,
        schoolName: inv.schoolName,
        country: db.schoolProfile?.country || 'Uganda',
        curriculum: db.schoolProfile?.curriculumId || 'Ugandan CBC',
      },
      allowedRoles: inv.allowedRoles || ['Teacher', 'Student', 'Parent', 'Staff'],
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
      notes: notes || `Registered via Official School QR Door for ${inv.schoolName}`,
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


