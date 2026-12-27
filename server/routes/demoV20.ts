/**
 * SchoolSoul OS — V20.0 Dedicated Interactive Demo API Router
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Provides strictly isolated backend DEMO sessions bound to `demo-tenant-v20`
 * (`isDemo: true`, `sectorLocked: true`). Never touches St. Jude production
 * records, never bypasses server-side RBAC, and computes all counts live from
 * the saved database records.
 */

import express from 'express';
import { resolveOperationalPgExecutor } from '../db/relational/operationalAdapter';
import { readServerDB, writeServerDB } from '../db/store';
import {
  DEMO_TENANT_ID,
  DEMO_SCHOOL_NAME,
  V20_DEMO_PERSONAS,
  computeDemoCounts,
  seedV20DemoTenant,
} from '../db/v20DemoMigration';
import { generateJWT, AuthenticatedRequest } from '../middleware/authMiddleware';
import {
  SECTOR_DEMO_DEFINITIONS,
  getIsolatedSectorDemoSnapshot,
  type DemoSectorKey,
} from '../services/expandedSectorDemos';

const VALID_DEMO_SECTORS = new Set<DemoSectorKey>(['PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION']);

function parseDemoSectorKey(raw: unknown): DemoSectorKey | null {
  const key = String(raw || '').trim().toUpperCase();
  return VALID_DEMO_SECTORS.has(key as DemoSectorKey) ? (key as DemoSectorKey) : null;
}

const demoV20Router = express.Router();

// Public: list available synthetic demo personas (zero real credentials exposed)
demoV20Router.get('/personas', (_req, res) => {
  res.json({
    success: true,
    isDemo: true,
    schoolId: DEMO_TENANT_ID,
    schoolName: DEMO_SCHOOL_NAME,
    operatingSector: 'SECONDARY',
    sectorLocked: true,
    personas: V20_DEMO_PERSONAS.map((p) => ({
      key: p.key,
      label: p.label,
      roleName: p.roleName,
      fullName: p.fullName,
      title: p.title,
      badge: p.badge,
      email: p.email,
      phone: p.phone,
      avatarInitials: p.avatarInitials,
      themeColor: p.themeColor,
      focus: p.focus,
      defaultView: p.defaultView,
      employeeNumber: p.employeeNumber,
    })),
  });
});

// Public: compute live DEMO dataset summary directly from saved DB records
demoV20Router.get('/summary', (_req, res) => {
  const db = readServerDB();
  const demoInst = ((db as any).v17Institutions || []).find((i: any) => i.id === DEMO_TENANT_ID);
  if (!demoInst) {
    return res.json({
      success: true,
      isDemo: true,
      seeded: false,
      schoolId: DEMO_TENANT_ID,
      counts: computeDemoCounts(db),
    });
  }
  res.json({
    success: true,
    isDemo: true,
    seeded: true,
    schoolId: DEMO_TENANT_ID,
    schoolName: demoInst.name || DEMO_SCHOOL_NAME,
    operatingSector: demoInst.operatingSector || 'SECONDARY',
    sectorLocked: Boolean(demoInst.sectorLocked),
    counts: computeDemoCounts(db),
  });
});

// Public: issue a short-lived REAL server-signed JWT scoped strictly to DEMO_TENANT_ID
demoV20Router.post('/session', (req, res) => {
  const personaKey = String(req.body?.personaKey || 'headteacher').trim().toLowerCase();
  const persona = V20_DEMO_PERSONAS.find((p) => p.key === personaKey) || V20_DEMO_PERSONAS[0];

  const db = readServerDB();
  const demoInstExists = ((db as any).v17Institutions || []).some((i: any) => i.id === DEMO_TENANT_ID);
  if (!demoInstExists) {
    seedV20DemoTenant(db, false);
    writeServerDB(db);
  }

  // Strictly scoped JWT: schoolId is ALWAYS DEMO_TENANT_ID, isDemo is ALWAYS true
  const token = generateJWT(
    {
      id: persona.userId,
      username: persona.username,
      fullName: persona.fullName,
      email: persona.email,
      role: persona.roleName,
      roles: [persona.roleName],
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
    },
    '4h'
  );

  res.json({
    success: true,
    isDemo: true,
    token,
    schoolId: DEMO_TENANT_ID,
    schoolName: DEMO_SCHOOL_NAME,
    operatingSector: 'SECONDARY',
    sectorLocked: true,
    persona: {
      key: persona.key,
      label: persona.label,
      roleName: persona.roleName,
      fullName: persona.fullName,
      title: persona.title,
      email: persona.email,
      defaultView: persona.defaultView,
    },
    user: {
      id: persona.userId,
      username: persona.username,
      fullName: persona.fullName,
      email: persona.email,
      phone: persona.phone,
      employeeNumber: persona.employeeNumber,
      role: persona.roleName,
      roles: [persona.roleName],
      schoolId: DEMO_TENANT_ID,
      isDemo: true,
      status: 'Active',
      failedLoginAttempts: 0,
      createdAt: '2026-01-10T08:00:00.000Z',
      updatedAt: '2026-01-10T08:00:00.000Z',
    },
  });
});

// Scoped to DEMO sessions only: safely reset synthetic demo tenant records
demoV20Router.post('/reset', (req: AuthenticatedRequest, res) => {
  if (!req.user || !(req.user as any).isDemo || req.user.schoolId !== DEMO_TENANT_ID) {
    return res.status(403).json({
      success: false,
      error: 'Demo reset is only allowed from an active isolated DEMO session.',
    });
  }
  const db = readServerDB();
  const result = seedV20DemoTenant(db, true);
  writeServerDB(db);
  res.json({
    success: true,
    isDemo: true,
    message: 'Synthetic DEMO tenant reset to clean V20 baseline. Production records untouched.',
    counts: result.demoCounts,
  });
});

// Public: list all three isolated synthetic sector demo environments (V30.6)
demoV20Router.get('/sectors', (_req, res) => {
  res.json({
    success: true,
    isDemo: true,
    productionSectorLocksAffected: false,
    syntheticDisclaimer:
      'All sector demo environments contain synthetic data strictly isolated from registered institutions and never alter locked institutional sectors.',
    sectors: Object.values(SECTOR_DEMO_DEFINITIONS),
  });
});

// Public: return isolated synthetic snapshot for one sector without touching live DB
demoV20Router.get('/sector/:sectorKey/snapshot', (req, res) => {
  const sectorKey = parseDemoSectorKey(req.params.sectorKey);
  if (!sectorKey) {
    return res.status(400).json({
      success: false,
      error: 'Invalid demo sector. Allowed values: PRIMARY, SECONDARY, HIGHER_EDUCATION.',
    });
  }
  const definition = SECTOR_DEMO_DEFINITIONS[sectorKey];
  const snapshot = getIsolatedSectorDemoSnapshot(sectorKey);
  return res.json({
    success: true,
    isDemo: true,
    productionDataTouched: false,
    definition,
    snapshot,
  });
});

// Public: issue a short-lived JWT strictly bound to the chosen isolated synthetic demo tenant
demoV20Router.post('/sector-session', (req, res) => {
  const sectorKey = parseDemoSectorKey(req.body?.sectorKey);
  if (!sectorKey) {
    return res.status(400).json({
      success: false,
      error: 'Invalid demo sector. Allowed values: PRIMARY, SECONDARY, HIGHER_EDUCATION.',
    });
  }
  const definition = SECTOR_DEMO_DEFINITIONS[sectorKey];
  const requestedPersona = String(req.body?.personaKey || '').trim().toLowerCase();
  const persona =
    definition.personas.find((p) => p.key === requestedPersona) || definition.personas[0];

  const token = generateJWT(
    {
      id: persona.userId,
      username: persona.username,
      fullName: persona.fullName,
      email: persona.email,
      role: persona.roleName,
      roles: [persona.roleName],
      schoolId: definition.schoolId,
      isDemo: true,
    },
    '4h'
  );

  return res.json({
    success: true,
    isDemo: true,
    productionDataTouched: false,
    productionSectorLocksAffected: false,
    token,
    schoolId: definition.schoolId,
    schoolName: definition.schoolName,
    operatingSector: definition.sector,
    sectorLocked: true,
    syntheticLabel: definition.syntheticLabel,
    persona,
    user: {
      id: persona.userId,
      username: persona.username,
      fullName: persona.fullName,
      email: persona.email,
      role: persona.roleName,
      roles: [persona.roleName],
      schoolId: definition.schoolId,
      isDemo: true,
      status: 'Active',
    },
  });
});

// Public: honest storage status for isolated synthetic demo environments
demoV20Router.get('/pg-status', (_req, res) => {
  const exec = resolveOperationalPgExecutor();
  return res.json({
    success: true,
    isDemo: true,
    storage: exec ? 'POSTGRES_ISOLATED_DEMO_READY' : 'SYNTHETIC_IN_MEMORY_DEMO',
    productionDataTouched: false,
    productionSectorLocksAffected: false,
  });
});

export default demoV20Router;
