import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { readServerDB, type ServerDBData } from '../db/store';
import { V7_UGANDA_BUILTIN_ROLES, V15_ENTERPRISE_BUILTIN_ROLES } from '../db/migrations';
import { normalizeEducationSector, resolveInstitutionSector } from '../../src/services/sectorConfig';
import type { EducationSector, InstitutionSubType } from '../../src/types';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { normalizeMembershipStatus, v24Repo } from '../db/relational/v24Repositories';
import {
  isSectorFailure,
  isSectorSuccess,
  parseStrictSector,
  resolveAuthoritativeSectorOrThrow,
  resolveAuthoritativeSectorStrict,
  resolveInstitutionSectorRecord,
  SectorResolutionError,
} from '../services/sectorResolution';

const SECRET_FILE = path.join(
  process.env.SCHOOLSOUL_DATA_DIR
    ? path.resolve(process.env.SCHOOLSOUL_DATA_DIR)
    : path.join(process.cwd(), 'data'),
  '.runtime_secrets.json'
);

function getOrCreateRuntimeSecret(key: 'jwtSecret' | 'refreshSecret'): string {
  try {
    if (fs.existsSync(SECRET_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SECRET_FILE, 'utf-8'));
      if (parsed && typeof parsed[key] === 'string' && parsed[key].length >= 32) {
        return parsed[key];
      }
    }
  } catch {
    // Fallback to generating a fresh runtime secret
  }
  const existing: Record<string, string> = {};
  try {
    if (fs.existsSync(SECRET_FILE)) {
      Object.assign(existing, JSON.parse(fs.readFileSync(SECRET_FILE, 'utf-8')));
    }
  } catch {}
  existing.jwtSecret = existing.jwtSecret || crypto.randomBytes(32).toString('hex');
  existing.refreshSecret = existing.refreshSecret || crypto.randomBytes(32).toString('hex');
  try {
    const dir = path.dirname(SECRET_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(SECRET_FILE, JSON.stringify(existing, null, 2), { mode: 0o600 });
  } catch {
    // Ephemeral fallback in read-only filesystems
  }
  return existing[key];
}

export const JWT_SECRET = process.env.JWT_SECRET || getOrCreateRuntimeSecret('jwtSecret');
export const REFRESH_SECRET = process.env.REFRESH_SECRET || getOrCreateRuntimeSecret('refreshSecret');

export function generateJWT(payload: any, expiresIn: string | number = '8h'): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn } as any);
}

export function generateRefreshToken(payload: any, expiresIn: string | number = '7d'): string {
  return jwt.sign(payload, REFRESH_SECRET, { expiresIn } as any);
}

export function verifyJWT(token: string): any {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    username: string;
    role: string;
    secondaryRoles?: string[];
    schoolId?: string;
    campusId?: string;
    department?: string;
    fullName?: string;
    jti?: string;
    iat?: number;
  };
}

/**
 * Controlled Temporary Development Access Mode (Strictly Fail-Closed in Production)
 * Returns true ONLY when NODE_ENV !== 'production' and SCHOOLSOUL_DEV_UNRESTRICTED_ACCESS !== 'false'.
 */
export function isDevUnrestrictedAccessEnabled(): boolean {
  if (process.env.NODE_ENV === 'production') return false;
  const flag = String(process.env.SCHOOLSOUL_DEV_UNRESTRICTED_ACCESS ?? 'true').trim().toLowerCase();
  return flag !== 'false' && flag !== '0' && flag !== 'off';
}

export function getDevPreviewRoleOverride(req: AuthenticatedRequest): string | null {
  if (!isDevUnrestrictedAccessEnabled() || !req.user) return null;
  const headerVal = req.headers['x-dev-preview-role'];
  if (typeof headerVal === 'string' && headerVal.trim().length > 0 && headerVal.trim().length <= 64) {
    return headerVal.trim();
  }
  return null;
}

// In-memory rate limiting map for sensitive endpoints
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();

export function rateLimiter(maxRequests = 60, windowMs = 60000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown-client';
    const key = `${ip}:${req.baseUrl || ''}${req.path}`;
    const now = Date.now();

    const record = rateLimitMap.get(key);
    if (!record || now > record.resetTime) {
      rateLimitMap.set(key, { count: 1, resetTime: now + windowMs });
      return next();
    }

    record.count++;
    if (record.count > maxRequests) {
      const retryAfterSec = Math.ceil((record.resetTime - now) / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Too many requests. Please slow down and try again shortly.',
        retryAfter: retryAfterSec,
      });
    }

    next();
  };
}

// Security Headers Middleware (preserves QR camera, uploads, PWA, fonts, and WebSockets)
export const SCHOOLSOUL_CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob:",
  "connect-src 'self' https: wss: ws:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
].join('; ');

export function applySecurityHeaders(req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  res.setHeader('Content-Security-Policy', SCHOOLSOUL_CSP_POLICY);
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  if (
    process.env.NODE_ENV === 'production' ||
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https'
  ) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

// Token Extraction & Verification Middleware
export function authenticateJWT(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    jwt.verify(token, JWT_SECRET, (err, decoded: any) => {
      if (err) {
        return res.status(401).json({ error: 'Authentication token expired or invalid.' });
      }
      req.user = decoded;
      next();
    });
  } else {
    // If no authorization token is provided, do NOT inject admin privileges
    req.user = undefined;
    next();
  }
}

// Strict Authentication Enforcement (V24 PostgreSQL-first session & membership check)
export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user || !req.user.id) {
    return res.status(401).json({ error: 'Authentication required to access this resource.' });
  }

  let pgExec: ReturnType<typeof resolveOperationalPgExecutor> = null;
  try {
    pgExec = resolveOperationalPgExecutor();
  } catch (err: any) {
    if (err?.code === 'POSTGRES_REQUIRED_UNAVAILABLE') {
      return res.status(503).json({ error: err.message, code: err.code });
    }
    return res.status(503).json({ error: 'Authentication store unavailable.' });
  }

  if (pgExec) {
    try {
      const schoolId = req.user.schoolId && req.user.schoolId !== 'default' ? req.user.schoolId : '';
      let state: { user: any; session: any } | null = null;
      if (schoolId) {
        state = await v24Repo.validateSessionState(pgExec, schoolId, req.user.id, req.user.jti);
      } else {
        const u = await v24Repo.findUserByIdBypassRls(pgExec, req.user.id);
        state = u ? { user: u, session: null } : null;
      }

      if (state?.session) {
        if (state.session.status === 'REVOKED') {
          return res.status(401).json({
            error: 'Session has been revoked. Please log in again.',
            sessionRevoked: true,
          });
        }
        if (state.session.status === 'EXPIRED' || (state.session.expires_at && new Date(state.session.expires_at) <= new Date())) {
          return res.status(401).json({
            error: 'Session has expired. Please log in again.',
            sessionExpired: true,
          });
        }
      }

      const pgUser = state?.user;
      if (pgUser) {
        if (req.user.iat && pgUser.password_changed_at) {
          const tokenIssuedAt = req.user.iat * 1000;
          const passwordChangedAtTime = new Date(pgUser.password_changed_at).getTime();
          if (tokenIssuedAt < passwordChangedAtTime) {
            return res.status(401).json({
              error: 'Session invalidated due to recent password reset. Please log in again.',
              sessionInvalidated: true,
            });
          }
        }
        const effectiveStatus = normalizeMembershipStatus(pgUser.membership_status || pgUser.status);
        if (effectiveStatus === 'PENDING_APPROVAL') {
          return res.status(403).json({ error: 'Account pending Headteacher approval. System access restricted.', status: 'PENDING_APPROVAL' });
        }
        if (effectiveStatus === 'SUSPENDED') {
          return res.status(403).json({ error: 'Account has been suspended by school administration.', status: 'SUSPENDED' });
        }
        if (effectiveStatus === 'REJECTED') {
          return res.status(403).json({ error: 'Account application has been rejected.', status: 'REJECTED' });
        }
        if (effectiveStatus === 'REVOKED') {
          return res.status(403).json({ error: 'Account access has been revoked.', status: 'REVOKED' });
        }
        if (effectiveStatus === 'INACTIVE') {
          return res.status(403).json({ error: 'Account is inactive.', status: 'INACTIVE' });
        }
      }
      return next();
    } catch (err: any) {
      return res.status(503).json({ error: 'Unable to validate session against PostgreSQL.', code: 'SESSION_VALIDATION_ERROR' });
    }
  }

  // Dynamic user status validation against JSON server state
  try {
    const db = readServerDB();
    const currentUser = db.users?.find((u) => u.id === req.user?.id);
    if (currentUser) {
      if (req.user && (req.user as any).iat && currentUser.passwordChangedAt) {
        const tokenIssuedAt = (req.user as any).iat * 1000;
        const passwordChangedAtTime = new Date(currentUser.passwordChangedAt).getTime();
        if (tokenIssuedAt < passwordChangedAtTime) {
          return res.status(401).json({
            error: 'Session invalidated due to recent password reset. Please log in again with your new password.',
            sessionInvalidated: true,
          });
        }
      }

      if (currentUser.status === 'PENDING_APPROVAL' || currentUser.status === 'Pending Approval') {
        return res.status(403).json({ error: 'Account pending Headteacher approval. System access restricted.', status: 'PENDING_APPROVAL' });
      }
      if (currentUser.status === 'Suspended' || currentUser.status === 'SUSPENDED') {
        return res.status(403).json({ error: 'Account has been suspended by school administration.', status: 'SUSPENDED' });
      }
      if (currentUser.status === 'REJECTED' || currentUser.status === 'Rejected') {
        return res.status(403).json({ error: 'Account application has been rejected.', status: 'REJECTED' });
      }
      if (currentUser.status === 'REVOKED' || currentUser.status === 'Revoked') {
        return res.status(403).json({ error: 'Account access has been revoked.', status: 'REVOKED' });
      }
      if (currentUser.status === 'Inactive') {
        return res.status(403).json({ error: 'Account is inactive.', status: 'INACTIVE' });
      }
    }
  } catch {
    // Non-blocking fallback for offline/isolated runtime
  }

  next();
}

export function normalizeServerRoleName(role: string): string {
  const clean = String(role || '').trim().toLowerCase();
  if (clean === 'former headteacher' || clean === 'former head teacher') return 'former headteacher';
  if (clean === 'head teacher' || clean === 'headteacher' || clean === 'principal') return 'headteacher';
  if (clean === 'school owner' || clean === 'owner' || clean === 'director') return 'school owner';
  if (clean === 'administrator' || clean === 'admin' || clean === 'school admin' || clean === 'school administrator') return 'administrator';
  if (clean === 'super administrator' || clean === 'super admin' || clean === 'super-admin' || clean === 'platform administrator' || clean === 'platform admin') return 'super administrator';
  if (clean === 'deputy headteacher' || clean === 'deputy') return 'deputy headteacher';
  if (clean === 'academic administrator' || clean === 'director of studies' || clean === 'director of studies (dos)' || clean === 'dos') return 'academic administrator';
  if (clean === 'bursar' || clean === 'finance officer') return 'bursar';
  if (clean === 'accountant') return 'accountant';
  if (clean === 'class teacher') return 'class teacher';
  if (clean === 'department head' || clean === 'hod') return 'department head';
  if (clean === 'teacher' || clean === 'educator') return 'teacher';
  if (clean === 'registrar') return 'registrar';
  if (clean === 'vice chancellor' || clean === 'vc' || clean === 'rector' || clean === 'provost') return 'vice chancellor';
  if (clean === 'academic registrar') return 'academic registrar';
  if (clean === 'dean' || clean === 'dean of faculty' || clean === 'dean of school') return 'dean';
  if (clean === 'faculty administrator' || clean === 'faculty admin') return 'faculty administrator';
  if (clean === 'lecturer' || clean === 'senior lecturer' || clean === 'professor' || clean === 'instructor') return 'lecturer';
  if (clean === 'course coordinator' || clean === 'programme coordinator') return 'course coordinator';
  if (clean === 'examinations officer' || clean === 'exam officer') return 'examinations officer';
  if (clean === 'research supervisor' || clean === 'thesis supervisor') return 'research supervisor';
  if (clean === 'student affairs officer' || clean === 'dean of students') return 'student affairs officer';
  if (clean === 'admissions officer') return 'admissions officer';
  if (clean === 'library staff' || clean === 'chief librarian' || clean === 'university librarian') return 'library staff';
  if (clean === 'parent' || clean === 'guardian') return 'parent';
  if (clean === 'student' || clean === 'pupil' || clean === 'learner') return 'student';
  if (clean === 'ict administrator' || clean === 'ict admin') return 'ict administrator';
  if (clean === 'procurement officer' || clean === 'procurement' || clean === 'purchasing officer') return 'procurement officer';
  if (clean === 'human resource officer' || clean === 'hr officer' || clean === 'hr manager' || clean === 'human resources') return 'human resource officer';
  if (clean === 'facilities manager' || clean === 'estates manager' || clean === 'maintenance manager') return 'facilities manager';
  if (clean === 'ict officer' || clean === 'it support officer') return 'ict officer';
  if (clean === 'safeguarding officer' || clean === 'child protection officer' || clean === 'safeguarding lead') return 'safeguarding officer';
  if (clean === 'group owner') return 'group owner';
  if (clean === 'group administrator' || clean === 'group admin') return 'group administrator';
  if (clean === 'group executive' || clean === 'group director') return 'group executive';
  if (clean === 'group finance officer' || clean === 'group bursar') return 'group finance officer';
  if (clean === 'group academic director') return 'group academic director';
  if (clean === 'institution head' || clean === 'institution administrator') return 'institution head';
  if (
    clean === 'other staff' ||
    clean === 'staff' ||
    clean === 'support staff' ||
    clean === 'librarian' ||
    clean === 'school nurse' ||
    clean === 'nurse' ||
    clean === 'security' ||
    clean === 'driver' ||
    clean === 'technician' ||
    clean === 'matron' ||
    clean === 'warden' ||
    clean === 'lab technician' ||
    clean === 'storekeeper'
  ) {
    return 'other staff';
  }
  return clean;
}

function normalizePhoneTail(phone: string | undefined | null): string {
  const digits = String(phone || '').replace(/\D+/g, '');
  return digits.length >= 9 ? digits.slice(-9) : digits;
}

export function resolveAuthorizedStudentIdsForUser(db: ServerDBData, schoolId: string, user: AuthenticatedRequest['user'] | undefined): Set<string> {
  const ids = new Set<string>();
  if (!user) return ids;
  const normalized = normalizeServerRoleName(user.role);
  const freshUser = (db.users || []).find((u: any) => u.id === user.id) || (user as any);
  const userEmail = String(freshUser.email || '').trim().toLowerCase();
  const userPhoneTail = normalizePhoneTail(freshUser.phone);
  const userFullName = String(freshUser.fullName || user.fullName || '').trim().toLowerCase();

  if (normalized === 'student') {
    if (freshUser.matchedStudentId) ids.add(String(freshUser.matchedStudentId));
    const linMatch = String(freshUser.studentIdOrLin || '').trim().toLowerCase();
    for (const s of db.students || []) {
      if (!belongsToTenant(s.schoolId, schoolId)) continue;
      if (
        s.userId === user.id ||
        s.id === freshUser.matchedStudentId ||
        (linMatch &&
          (String(s.studentId || '').toLowerCase() === linMatch ||
            String(s.admissionNumber || '').toLowerCase() === linMatch ||
            String(s.learnerIdentificationNumber || '').toLowerCase() === linMatch)) ||
        (userFullName && String(s.fullName || '').trim().toLowerCase() === userFullName)
      ) {
        ids.add(String(s.id));
        if (s.studentId) ids.add(String(s.studentId));
      }
    }
    return ids;
  }

  if (normalized === 'parent') {
    if (Array.isArray(freshUser.linkedChildrenIds)) {
      for (const cid of freshUser.linkedChildrenIds) {
        if (cid) ids.add(String(cid));
      }
    }
    for (const g of db.guardians || []) {
      if (!belongsToTenant(g.schoolId, schoolId)) continue;
      const guardianPhoneTail = normalizePhoneTail(g.phoneNumber || g.phone);
      const matchesGuardian =
        g.userId === user.id ||
        (userEmail && g.email && String(g.email).trim().toLowerCase() === userEmail) ||
        (userPhoneTail && guardianPhoneTail && guardianPhoneTail === userPhoneTail);
      if (matchesGuardian) {
        if (g.studentId) {
          ids.add(String(g.studentId));
        }
        if (Array.isArray(g.linkedStudentIds)) {
          for (const lid of g.linkedStudentIds) {
            if (lid) ids.add(String(lid));
          }
        }
      }
    }
    // Also map student.id <-> student.studentId for linked children
    for (const s of db.students || []) {
      if (!belongsToTenant(s.schoolId, schoolId)) continue;
      if (ids.has(String(s.id)) || (s.studentId && ids.has(String(s.studentId)))) {
        ids.add(String(s.id));
        if (s.studentId) ids.add(String(s.studentId));
      }
    }
    return ids;
  }

  return ids;
}

export function getEffectiveRolesForRequest(req: AuthenticatedRequest, db?: ServerDBData): string[] {
  if (!req.user) return [];
  const devPreviewRole = getDevPreviewRoleOverride(req);
  if (devPreviewRole) {
    return [devPreviewRole];
  }
  const data = db || readServerDB();
  const freshUser = (data.users || []).find((u: any) => u.id === req.user?.id);
  const rawList: string[] = [
    freshUser?.role || req.user.role,
    ...(Array.isArray(freshUser?.secondaryRoles) ? freshUser.secondaryRoles : Array.isArray(req.user.secondaryRoles) ? req.user.secondaryRoles : []),
  ].filter(Boolean);
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const r of rawList) {
    const k = normalizeServerRoleName(r);
    if (!seen.has(k)) {
      seen.add(k);
      unique.push(r);
    }
  }
  return unique;
}

// Role-Based Access Control (RBAC) Enforcement
export function requireRoles(...allowedRoles: string[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const db = readServerDB();
    const userRoles = getEffectiveRolesForRequest(req, db);
    const normalizedAllowed = allowedRoles.map((r) => normalizeServerRoleName(r));
    const lowerAllowed = allowedRoles.map((r) => r.toLowerCase());
    const devUnrestricted = isDevUnrestrictedAccessEnabled();

    const isAllowed = userRoles.some((r) => {
      const rawRole = String(r || '').toLowerCase();
      const userRole = normalizeServerRoleName(rawRole);
      const isSuperExecutive =
        userRole === 'administrator' ||
        userRole === 'school owner' ||
        userRole === 'headteacher' ||
        userRole === 'vice chancellor' ||
        userRole === 'super administrator' ||
        (devUnrestricted && userRole === 'former headteacher');
      return isSuperExecutive || normalizedAllowed.includes(userRole) || lowerAllowed.includes(rawRole);
    });

    if (!isAllowed) {
      return res.status(403).json({
        error: `Access Denied: Role '${req.user.role}' is not authorized to perform this operation.`,
      });
    }

    next();
  };
}

/**
 * Evaluates whether a role holds a granular permission (module + action) against db.roles
 * and V7/V8 defaults. Supports dynamic role permission configuration.
 */
export function hasServerPermission(db: ServerDBData, roleName: string, moduleName: string, action: string): boolean {
  const normalized = normalizeServerRoleName(roleName);

  // Full system & institutional owners
  if (normalized === 'school owner' || normalized === 'administrator' || normalized === 'super administrator') {
    return true;
  }

  // Check dynamic db.roles definitions first (allows admins to customize Headteacher or any role explicitly)
  const matchingRole = (db.roles || []).find(
    (r: any) => normalizeServerRoleName(r.name) === normalized || String(r.name).toLowerCase() === String(roleName).toLowerCase()
  );

  if (matchingRole && Array.isArray(matchingRole.permissions)) {
    const modRule = matchingRole.permissions.find(
      (p: any) => String(p.module).toLowerCase() === moduleName.toLowerCase()
    );
    if (modRule && Array.isArray(modRule.actions)) {
      if (modRule.actions.some((a: string) => a.toLowerCase() === action.toLowerCase())) {
        return true;
      }
      return false;
    }
  }

  // Headteacher baseline: school leadership, academics, staff, approvals, oversight — NOT direct cashier collections or system backups unless explicitly granted in db.roles
  if (normalized === 'headteacher') {
    if (moduleName === 'Payment Engine') {
      return ['View', 'Approve', 'Export', 'View Reports'].includes(action);
    }
    if (moduleName === 'Fee Structure' || moduleName === 'Fee Accounts' || moduleName === 'Income & Expenditure') {
      return ['View', 'Approve', 'Export', 'View Reports'].includes(action);
    }
    if (moduleName === 'System Backup' || moduleName === 'Manage Backup') {
      return action === 'View';
    }
    return true;
  }

  // Fallback to built-in baseline permission rules (V7 + V15)
  const builtin = [...V7_UGANDA_BUILTIN_ROLES, ...V15_ENTERPRISE_BUILTIN_ROLES].find(
    (r) => normalizeServerRoleName(r.name) === normalized
  );
  if (builtin) {
    const rule = builtin.permissions.find((p) => p.module.toLowerCase() === moduleName.toLowerCase());
    if (rule && rule.actions.some((a) => a.toLowerCase() === action.toLowerCase())) {
      return true;
    }
  }

  // Standard operational defaults for built-in roles when module rule not yet explicitly added to db.roles
  const v16TeachingModules = ['Curriculum Intelligence', 'Digital Learning', 'Question Bank & Exams', 'Progression & Research', 'AI Academic Intelligence'];
  const v16CredentialModules = ['Verified Credentials', 'Graduation & Clearance', 'Alumni & Outcomes'];
  const v18EcosystemModules = ['Education Network', 'Group Management', 'Opportunities Exchange', 'Student Mobility', 'Authority & Interop', 'Ecosystem Benchmarking', 'Platform Oversight'];
  const v19GlobalModules = ['Global Country Config', 'Qualification Mapping', 'Institution Verification', 'Global Finance Config'];

  if (['group owner', 'group administrator', 'group executive'].includes(normalized)) {
    if (['Education Network', 'Group Management', 'Opportunities Exchange', 'Authority & Interop', 'Ecosystem Benchmarking', 'Global Country Config', 'Qualification Mapping', 'Institution Verification', 'Global Finance Config'].includes(moduleName)) {
      return action !== 'Delete' || normalized === 'group owner' || normalized === 'group administrator';
    }
    if (moduleName === 'Dashboard') return ['View', 'View Reports'].includes(action);
    return false;
  }
  if (normalized === 'group finance officer') {
    return ['Group Management', 'Opportunities Exchange', 'Ecosystem Benchmarking', 'Financial Reporting', 'Global Finance Config'].includes(moduleName) && ['View', 'View Reports', 'Export', 'Create', 'Edit'].includes(action);
  }
  if (normalized === 'group academic director') {
    return ['Group Management', 'Education Network', 'Student Mobility', 'Authority & Interop', 'Ecosystem Benchmarking', 'Qualification Mapping', 'Global Country Config'].includes(moduleName) && ['View', 'View Reports', 'Export', 'Approve'].includes(action);
  }
  if (normalized === 'institution head') {
    return [...v18EcosystemModules.filter((m) => m !== 'Platform Oversight'), ...v19GlobalModules, 'Dashboard'].includes(moduleName) && action !== 'Delete';
  }

  if (normalized === 'deputy headteacher' || normalized === 'academic administrator') {
    if (['Fee Structure', 'Fee Accounts', 'Payment Engine', 'Receipt Engine'].includes(moduleName)) {
      return action === 'View' || action === 'View Reports';
    }
    if (['Safeguarding Confidential', 'Governance & Risk', 'Knowledge Repository', 'Service Desk', 'Asset & Inventory', 'Procurement', 'Facilities Management', 'Partnerships & Ecosystem'].includes(moduleName)) {
      return ['View', 'Create', 'Edit', 'View Reports'].includes(action) || (normalized === 'deputy headteacher' && action === 'Approve');
    }
    if ([...v16TeachingModules, ...v16CredentialModules, 'Education Network', 'Opportunities Exchange', 'Student Mobility', 'Authority & Interop', 'Ecosystem Benchmarking', 'Global Country Config', 'Qualification Mapping', 'Institution Verification'].includes(moduleName)) {
      return action !== 'Delete';
    }
    return ['Academic Structure', 'Subject Management', 'A-Level Combinations', 'Mark Sheets & Results', 'Report Card Engine', 'Attendance Engine', 'Student Passport', 'Admissions Engine', 'Report Designer', 'School Regulations', 'Staff HR Management'].includes(moduleName);
  }
  if (normalized === 'bursar' || normalized === 'accountant') {
    if (['Fee Structure', 'Fee Accounts', 'Payment Engine', 'Receipt Engine', 'Scholarships & Discounts', 'Budget Management', 'Income & Expenditure', 'Financial Reporting', 'Global Finance Config'].includes(moduleName)) {
      if (normalized === 'accountant' && action === 'Delete') return false;
      return true;
    }
    if (['Procurement', 'Asset & Inventory'].includes(moduleName)) {
      return ['View', 'Create', 'Edit', 'Approve', 'Export', 'View Reports'].includes(action);
    }
    if (['Partnerships & Ecosystem', 'Service Desk', 'Knowledge Repository'].includes(moduleName)) {
      return ['View', 'Create', 'Edit', 'View Reports'].includes(action);
    }
    if (['Graduation & Clearance'].includes(moduleName)) {
      // Bursar can inspect & update financial clearance status only, never academic mark sheets or exam papers
      return ['View', 'Edit', 'View Reports'].includes(action);
    }
    if (['Student Passport', 'Report Designer'].includes(moduleName)) {
      return ['View', 'Export', 'View Reports'].includes(action);
    }
    if (moduleName === 'School Regulations') return action === 'View';
    return false;
  }
  if (normalized === 'teacher' || normalized === 'class teacher' || normalized === 'department head') {
    if (moduleName === 'Mark Sheets & Results') {
      if (action === 'Approve') return normalized === 'department head';
      return ['View', 'Create', 'Edit', 'Export'].includes(action);
    }
    if (moduleName === 'Curriculum Intelligence' || moduleName === 'Digital Learning') {
      if (action === 'Approve') return normalized === 'department head';
      return ['View', 'Create', 'Edit', 'Export', 'View Reports'].includes(action);
    }
    if (moduleName === 'Question Bank & Exams') {
      if (action === 'Approve') return normalized === 'department head';
      return ['View', 'Create', 'Edit'].includes(action);
    }
    if (moduleName === 'AI Academic Intelligence' || moduleName === 'Progression & Research') {
      if (action === 'Approve') return normalized === 'department head';
      return ['View', 'Create', 'Edit', 'View Reports'].includes(action);
    }
    if (moduleName === 'Graduation & Clearance' || moduleName === 'Verified Credentials' || moduleName === 'Alumni & Outcomes') {
      return action === 'View';
    }
    if (moduleName === 'Report Card Engine') {
      return ['View', 'Edit', 'Export'].includes(action);
    }
    if (moduleName === 'Attendance Engine') {
      return ['View', 'Create', 'Edit', 'Export'].includes(action);
    }
    if (moduleName === 'Subject Management' || moduleName === 'A-Level Combinations' || moduleName === 'Academic Structure') {
      return action === 'View' || (normalized === 'department head' && action === 'Export');
    }
    if (moduleName === 'Procurement') {
      return ['View', 'Create'].includes(action) || (normalized === 'department head' && ['Edit', 'Approve'].includes(action));
    }
    if (moduleName === 'Service Desk' || moduleName === 'Knowledge Repository' || moduleName === 'Facilities Management') {
      return ['View', 'Create'].includes(action);
    }
    if (moduleName === 'Staff HR Management') {
      return ['View', 'Create'].includes(action);
    }
    if (moduleName === 'Student Passport') return ['View', 'Export'].includes(action);
    if (moduleName === 'School Regulations') return action === 'View';
    return false;
  }
  if (normalized === 'registrar') {
    if (['Student Passport', 'Admissions Engine', 'Attendance Engine', 'Report Designer', 'Verified Credentials', 'Graduation & Clearance', 'Alumni & Outcomes'].includes(moduleName)) {
      return action !== 'Delete';
    }
    if (['Academic Structure', 'Mark Sheets & Results', 'School Regulations', 'Dashboard', 'Knowledge Repository', 'Curriculum Intelligence'].includes(moduleName)) {
      return action === 'View' || action === 'Export' || action === 'View Reports';
    }
    if (moduleName === 'Service Desk') return ['View', 'Create', 'Edit'].includes(action);
    return false;
  }
  if (normalized === 'vice chancellor') {
    if (moduleName === 'Payment Engine') return ['View', 'Approve', 'Export', 'View Reports'].includes(action);
    if (moduleName === 'System Backup' || moduleName === 'Manage Backup') return action === 'View';
    return true;
  }
  if (normalized === 'academic registrar' || normalized === 'dean' || normalized === 'examinations officer') {
    if (['Fee Structure', 'Fee Accounts', 'Payment Engine', 'Receipt Engine'].includes(moduleName)) {
      return action === 'View' || action === 'View Reports';
    }
    if (['Partnerships & Ecosystem', 'Governance & Risk', 'Knowledge Repository', 'Service Desk', 'Procurement'].includes(moduleName)) {
      return ['View', 'Create', 'Edit', 'View Reports'].includes(action) || (normalized === 'dean' && action === 'Approve');
    }
    if ([...v16TeachingModules, ...v16CredentialModules, 'Education Network', 'Opportunities Exchange', 'Student Mobility', 'Authority & Interop', 'Ecosystem Benchmarking', 'Global Country Config', 'Qualification Mapping', 'Institution Verification'].includes(moduleName)) {
      return action !== 'Delete';
    }
    return ['Academic Structure', 'Subject Management', 'Mark Sheets & Results', 'Report Card Engine', 'Assessment Engine', 'Certificates & Transcripts', 'Attendance Engine', 'Student Passport', 'Admissions Engine', 'Report Designer', 'School Regulations', 'Staff HR Management', 'Dashboard'].includes(moduleName);
  }
  if (normalized === 'faculty administrator' || normalized === 'course coordinator') {
    return ['Dashboard', 'Academic Structure', 'Subject Management', 'Mark Sheets & Results', 'Attendance Engine', 'Student Passport', 'School Regulations', 'Service Desk', 'Knowledge Repository', 'Partnerships & Ecosystem', ...v16TeachingModules, 'Graduation & Clearance', 'Alumni & Outcomes'].includes(moduleName) && action !== 'Delete';
  }
  if (normalized === 'lecturer' || normalized === 'research supervisor') {
    if (moduleName === 'Mark Sheets & Results') return ['View', 'Create', 'Edit', 'Export'].includes(action);
    if (['Curriculum Intelligence', 'Digital Learning', 'Question Bank & Exams', 'Progression & Research', 'AI Academic Intelligence'].includes(moduleName)) {
      return ['View', 'Create', 'Edit', 'Export', 'View Reports'].includes(action);
    }
    if (moduleName === 'Attendance Engine') return ['View', 'Create', 'Edit', 'Export'].includes(action);
    if (['Service Desk', 'Knowledge Repository', 'Facilities Management'].includes(moduleName)) return ['View', 'Create'].includes(action);
    return ['Dashboard', 'Subject Management', 'Academic Structure', 'Student Passport', 'School Regulations'].includes(moduleName) && ['View', 'Export'].includes(action);
  }
  if (normalized === 'admissions officer') {
    return ['Dashboard', 'Admissions Engine', 'Student Passport', 'Academic Structure', 'School Regulations', 'Service Desk', 'Knowledge Repository'].includes(moduleName) && action !== 'Delete';
  }
  if (normalized === 'student affairs officer') {
    return ['Dashboard', 'Student Passport', 'Attendance Engine', 'School Regulations', 'Service Desk', 'Safeguarding Confidential', 'Knowledge Repository', 'Alumni & Outcomes'].includes(moduleName) && action !== 'Delete';
  }
  if (normalized === 'library staff' || normalized === 'librarian') {
    if (moduleName === 'Graduation & Clearance') return ['View', 'Edit'].includes(action);
    return (['Dashboard', 'Student Passport', 'School Regulations', 'Asset & Inventory', 'Knowledge Repository'].includes(moduleName) && action === 'View') || (moduleName === 'Service Desk' && ['View', 'Create'].includes(action));
  }
  if (normalized === 'other staff') {
    return (['Dashboard', 'School Regulations', 'Knowledge Repository'].includes(moduleName) && action === 'View') || (['Service Desk', 'Facilities Management', 'Staff HR Management'].includes(moduleName) && ['View', 'Create'].includes(action));
  }
  if (normalized === 'ict administrator') {
    return true;
  }
  if (normalized === 'former headteacher') {
    if (isDevUnrestrictedAccessEnabled()) {
      return true;
    }
    return ['Dashboard', 'School Regulations'].includes(moduleName) && action === 'View';
  }
  if (normalized === 'parent' || normalized === 'student') {
    if (moduleName === 'Service Desk') return ['View', 'Create'].includes(action);
    if (moduleName === 'Knowledge Repository') return action === 'View';
    if (moduleName === 'Digital Learning') {
      // Students may view & submit own assignments / discussion posts, never delete/approve
      return normalized === 'student' ? ['View', 'Create'].includes(action) : action === 'View';
    }
    if (['Curriculum Intelligence', 'Verified Credentials', 'Graduation & Clearance', 'Progression & Research', 'Alumni & Outcomes', 'Opportunities Exchange'].includes(moduleName)) {
      return moduleName === 'Opportunities Exchange' ? ['View', 'Create'].includes(action) : action === 'View';
    }
    if (moduleName === 'Student Mobility') {
      return ['View', 'Create'].includes(action);
    }
    return (moduleName === 'School Regulations' || moduleName === 'Dashboard') && action === 'View';
  }

  return false;
}

export function requirePermission(moduleName: string, action: string) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const db = readServerDB();
    const rolesToCheck = getEffectiveRolesForRequest(req, db);
    const permitted = rolesToCheck.some((r) => hasServerPermission(db, r, moduleName, action));
    if (!permitted) {
      return res.status(403).json({
        error: `Permission Denied: Role '${req.user.role}' lacks '${action}' permission for '${moduleName}'.`,
        module: moduleName,
        action,
      });
    }
    next();
  };
}

/**
 * Resolves the authoritative tenant school ID strictly from the authenticated JWT.
 * Never allows client headers/body to override the user's bound schoolId.
 */
export function resolveTenantSchoolId(req: AuthenticatedRequest, db: ServerDBData): string {
  if (req.user?.schoolId && req.user.schoolId !== 'default') {
    return req.user.schoolId;
  }
  return db.schoolProfile?.id || 'school-ug-001';
}

/**
 * Strict tenant ownership check. Returns true only when record belongs to tenantSchoolId.
 */
export function belongsToTenant(recordSchoolId: string | undefined | null, tenantSchoolId: string): boolean {
  if (!recordSchoolId) return false;
  return recordSchoolId === tenantSchoolId;
}

/**
 * Separation of Duties Guard: Prevents a user from approving/authorizing their own sensitive request.
 */
export function enforceSeparationOfDuties(
  req: AuthenticatedRequest,
  requesterUserId: string | undefined | null,
  res: Response,
  operationLabel: string
): boolean {
  if (requesterUserId && req.user?.id && requesterUserId === req.user.id) {
    res.status(403).json({
      error: `Separation of Duties Violation: You cannot self-approve your own ${operationLabel}. Another authorized officer must review and approve it.`,
      code: 'SEPARATION_OF_DUTIES_VIOLATION',
    });
    return false;
  }
  return true;
}

/**
 * Resolves a user's assigned campus scope. Returns null when the user holds central/multi-campus oversight.
 */
export function resolveUserCampusId(req: AuthenticatedRequest, db: ServerDBData): string | null {
  if (!req.user) return null;
  const freshUser = (db.users || []).find((u: any) => u.id === req.user?.id);
  const rawCampusId = freshUser?.campusId || req.user.campusId || null;
  if (!rawCampusId || rawCampusId === 'ALL' || rawCampusId === 'CENTRAL') {
    return null;
  }
  return String(rawCampusId);
}

/**
 * Evaluates strict campus isolation.
 * - If userCampusId is null (single-institution mode or central executive), all records in tenant are accessible.
 * - If userCampusId is set, records belonging to another explicit campusId are strictly blocked.
 */
export function belongsToCampus(recordCampusId: string | undefined | null, userCampusId: string | null): boolean {
  if (!userCampusId) return true;
  if (!recordCampusId) return false;
  return String(recordCampusId) === String(userCampusId);
}

// Tenant Isolation Enforcement
export function requireSchoolTenant(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required for tenant verification.' });
  }
  const requestedSchoolId = (req.headers['x-school-id'] as string) || req.body?.schoolId || req.query?.schoolId;
  if (requestedSchoolId && req.user.schoolId && req.user.schoolId !== requestedSchoolId) {
    return res.status(403).json({ error: 'Cross-school tenant isolation violation: Unauthorized access attempt.' });
  }
  next();
}

export function formatStudentDisplayName(student: any): string {
  if (!student) return 'Learner';
  return String(
    student.fullName ||
      [student.firstName, student.middleName, student.lastName].filter(Boolean).join(' ') ||
      student.name ||
      student.studentName ||
      student.admissionNumber ||
      student.id ||
      'Learner'
  ).trim();
}

export function normalizeSectorCode(raw?: string | null): EducationSector | null {
  return parseStrictSector(raw);
}

/**
 * Authoritatively resolves the tenant's institution record from the server-side
 * V17 institution registry first, falling back cleanly to db.schoolProfile when matching.
 */
export function resolveAuthoritativeInstitution(db: ServerDBData, schoolId: string): any | null {
  const fromRegistry = ((db as any).v17Institutions || []).find((inst: any) => inst.id === schoolId);
  if (fromRegistry) return fromRegistry;
  if (db.schoolProfile && (!schoolId || db.schoolProfile.id === schoolId)) {
    return db.schoolProfile;
  }
  const tenantRule = ((db as any).institutionalRulesConfig || []).find(
    (r: any) => r.schoolId === schoolId && r.educationSector
  );
  if (tenantRule) {
    return {
      id: schoolId,
      educationSector: normalizeEducationSector(tenantRule.educationSector),
      gradingModel: tenantRule.gradingModel,
      academicPeriodSystem: tenantRule.periodSystem,
      creditUnitLabel: tenantRule.creditUnitLabel,
    };
  }
  return db.schoolProfile || null;
}

/**
 * Authoritatively determines the active institution's permanent operating sector.
 * Uses the single canonical conflict-aware, fail-closed resolver.
 * Never trusts client headers (e.g., x-education-sector), query params, or request bodies.
 */
export function resolveAuthoritativeSector(db: ServerDBData, schoolId: string): EducationSector {
  return resolveAuthoritativeSectorOrThrow(db, schoolId);
}

export function resolveTenantSubType(
  db: ServerDBData,
  schoolId: string,
  _sectorOverride?: EducationSector
): InstitutionSubType {
  const inst = resolveAuthoritativeInstitution(db, schoolId);
  return resolveInstitutionSector(inst, db.settings).subType;
}

/**
 * Server-side sector isolation middleware. Rejects cross-sector API requests with HTTP 403
 * and fails closed with HTTP 409 on conflicting or invalid sector fields.
 */
export function requireSector(...allowedSectors: EducationSector[]) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Authentication required.' });
    }
    const db = readServerDB();
    const schoolId = resolveTenantSchoolId(req, db);
    let pgSector: EducationSector | null = null;
    try {
      const pgExec = resolveOperationalPgExecutor();
      if (pgExec && schoolId) {
        const instRes = await pgExec.query<{ operating_sector: string }>(
          `SELECT operating_sector FROM ss_institutions WHERE id = $1 LIMIT 1`,
          [schoolId]
        );
        const rawPg = instRes.rows[0]?.operating_sector;
        if (rawPg !== undefined && rawPg !== null && String(rawPg).trim() !== '') {
          pgSector = parseStrictSector(rawPg);
          if (!pgSector) {
            return res.status(409).json({
              success: false,
              code: 'SECTOR_FIELD_INVALID',
              error: `PostgreSQL institution sector '${rawPg}' is invalid. Access denied pending reconciliation.`,
            });
          }
        }
      }
    } catch {
      // Missing DATABASE_URL when STORAGE_ENGINE=postgres is enforced by requireAuth.
    }

    const strictRes = resolveAuthoritativeSectorStrict(db, schoolId);
    if (pgSector && strictRes.ok && strictRes.sector !== pgSector) {
      return res.status(409).json({
        success: false,
        code: 'SECTOR_FIELD_CONFLICT',
        error: `Sector mismatch between PostgreSQL ('${pgSector}') and institution record ('${strictRes.sector}'). Access denied pending governed reconciliation.`,
        conflictingFields: { postgres: pgSector, registry: strictRes.sector },
      });
    }

    let activeSector: EducationSector;
    if (pgSector && isSectorFailure(strictRes) && strictRes.code === 'SECTOR_MISSING') {
      activeSector = pgSector;
    } else if (isSectorFailure(strictRes)) {
      return res.status(strictRes.httpStatus).json({
        success: false,
        code: strictRes.code,
        error: strictRes.message,
        conflictingFields: strictRes.conflictingFields,
        invalidFields: strictRes.invalidFields,
      });
    } else {
      activeSector = strictRes.sector;
    }

    if (!allowedSectors.includes(activeSector)) {
      return res.status(403).json({
        success: false,
        code: 'SECTOR_ACCESS_DENIED',
        error: `Sector Access Denied: This endpoint is restricted to ${allowedSectors.join(' / ')} institutions. Active institution sector is ${activeSector}.`,
        activeSector,
        requiredSectors: allowedSectors,
      });
    }
    next();
  };
}

export { isSectorFailure, isSectorSuccess, resolveAuthoritativeSectorStrict, resolveInstitutionSectorRecord, SectorResolutionError };


