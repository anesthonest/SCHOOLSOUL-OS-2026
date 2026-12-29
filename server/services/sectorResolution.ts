/**
 * SchoolSoul OS — Canonical Server-Authoritative Sector Resolution (V30.2)
 *
 * Single source of truth for resolving an institution's education sector across
 * runtime middleware, route handlers, community/market checks, and relational migrators.
 *
 * Safety & Conflict Policy (Fail-Closed):
 * - Inspects `operatingSector`, `educationSector`, and legacy `sector` independently.
 * - Never mutates stored institution records during reads.
 * - Never silently picks one field or defaults to `SECONDARY` when fields conflict
 *   or contain invalid/unrecognized values.
 */

export type CanonicalEducationSector = 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION';

export type SectorFieldKey = 'operatingSector' | 'educationSector' | 'sector';

export type SectorResolutionFailureCode =
  | 'SECTOR_FIELD_CONFLICT'
  | 'SECTOR_FIELD_INVALID'
  | 'SECTOR_MISSING';

export interface SectorResolutionSuccess {
  ok: true;
  sector: CanonicalEducationSector;
  sourceField: SectorFieldKey | 'settings';
  fieldsPresent: SectorFieldKey[];
  hasLegacySectorField: boolean;
}

export interface SectorResolutionFailure {
  ok: false;
  code: SectorResolutionFailureCode;
  message: string;
  httpStatus: 403 | 409;
  conflictingFields?: Partial<Record<SectorFieldKey, string>>;
  invalidFields?: Partial<Record<SectorFieldKey, string>>;
}

export type SectorResolutionResult = SectorResolutionSuccess | SectorResolutionFailure;

export class SectorResolutionError extends Error {
  public readonly code: SectorResolutionFailureCode;
  public readonly httpStatus: 403 | 409;
  public readonly conflictingFields?: Partial<Record<SectorFieldKey, string>>;
  public readonly invalidFields?: Partial<Record<SectorFieldKey, string>>;

  constructor(failure: SectorResolutionFailure) {
    super(failure.message);
    this.name = 'SectorResolutionError';
    this.code = failure.code;
    this.httpStatus = failure.httpStatus;
    this.conflictingFields = failure.conflictingFields;
    this.invalidFields = failure.invalidFields;
  }
}

/**
 * Strictly parses a raw sector string into a canonical education sector.
 * Returns `null` for empty, missing, or unrecognized values (never coerces to SECONDARY).
 */
export function parseStrictSector(raw?: unknown): CanonicalEducationSector | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (!cleaned) return null;

  if (
    cleaned === 'PRIMARY' ||
    cleaned === 'NURSERY' ||
    cleaned === 'PRIMARY_NURSERY' ||
    cleaned === 'PRIMARY_AND_NURSERY' ||
    cleaned === 'PRE_PRIMARY' ||
    cleaned === 'KINDERGARTEN'
  ) {
    return 'PRIMARY';
  }

  if (
    cleaned === 'SECONDARY' ||
    cleaned === 'HIGH_SCHOOL' ||
    cleaned === 'O_LEVEL' ||
    cleaned === 'A_LEVEL' ||
    cleaned === 'O_AND_A_LEVEL' ||
    cleaned === 'SECONDARY_O_A'
  ) {
    return 'SECONDARY';
  }

  if (
    cleaned === 'HIGHER_EDUCATION' ||
    cleaned === 'HIGHER_EDUCATION_TVET' ||
    cleaned === 'HIGHER_ED' ||
    cleaned === 'HIGHER_ED_TVET' ||
    cleaned === 'TVET' ||
    cleaned === 'UNIVERSITY' ||
    cleaned === 'COLLEGE' ||
    cleaned === 'TERTIARY' ||
    cleaned === 'VOCATIONAL'
  ) {
    return 'HIGHER_EDUCATION';
  }

  return null;
}

/**
 * Evaluates a single institution-like record across `operatingSector`, `educationSector`,
 * and legacy `sector`. Fails closed on invalid values or conflicting sectors.
 */
export function resolveInstitutionSectorRecord(record: any): SectorResolutionResult {
  if (!record || typeof record !== 'object') {
    return {
      ok: false,
      code: 'SECTOR_MISSING',
      httpStatus: 403,
      message: 'Institution sector configuration is missing.',
    };
  }

  const fieldKeys: SectorFieldKey[] = ['operatingSector', 'educationSector', 'sector'];
  const fieldsPresent: SectorFieldKey[] = [];
  const invalidFields: Partial<Record<SectorFieldKey, string>> = {};
  const parsedByField: Partial<Record<SectorFieldKey, CanonicalEducationSector>> = {};

  for (const key of fieldKeys) {
    const raw = record[key];
    if (raw === undefined || raw === null || String(raw).trim() === '') continue;
    fieldsPresent.push(key);
    const parsed = parseStrictSector(raw);
    if (!parsed) {
      invalidFields[key] = String(raw);
    } else {
      parsedByField[key] = parsed;
    }
  }

  if (Object.keys(invalidFields).length > 0) {
    return {
      ok: false,
      code: 'SECTOR_FIELD_INVALID',
      httpStatus: 409,
      invalidFields,
      message: `Institution contains invalid education sector value(s): ${JSON.stringify(invalidFields)}. Access blocked pending safe correction.`,
    };
  }

  if (fieldsPresent.length === 0) {
    return {
      ok: false,
      code: 'SECTOR_MISSING',
      httpStatus: 403,
      message: 'Institution has no configured education sector (`operatingSector`, `educationSector`, or `sector`).',
    };
  }

  const distinctSectors = new Set<CanonicalEducationSector>(Object.values(parsedByField) as CanonicalEducationSector[]);
  if (distinctSectors.size > 1) {
    const conflictingFields: Partial<Record<SectorFieldKey, string>> = {};
    for (const key of fieldsPresent) {
      conflictingFields[key] = String(record[key]);
    }
    return {
      ok: false,
      code: 'SECTOR_FIELD_CONFLICT',
      httpStatus: 409,
      conflictingFields,
      message: `Conflicting education sector fields detected (${JSON.stringify(conflictingFields)}). Access denied pending governed sector reconciliation.`,
    };
  }

  const resolvedSector = Array.from(distinctSectors)[0];
  return {
    ok: true,
    sector: resolvedSector,
    sourceField: fieldsPresent[0],
    fieldsPresent,
    hasLegacySectorField: fieldsPresent.includes('sector'),
  };
}

/**
 * Authoritatively resolves a tenant's operating sector from the server database
 * using a single conflict-aware, fail-closed policy.
 * Never trusts client headers, query params, or request bodies.
 */
export function isSectorSuccess(res: SectorResolutionResult): res is SectorResolutionSuccess {
  return res.ok === true;
}

export function isSectorFailure(res: SectorResolutionResult): res is SectorResolutionFailure {
  return res.ok === false;
}

export function resolveAuthoritativeSectorStrict(
  db: any,
  schoolId: string
): SectorResolutionResult {
  const fromRegistry = (Array.isArray(db?.v17Institutions) ? db.v17Institutions : []).find(
    (inst: any) => inst && (inst.id === schoolId || inst.schoolId === schoolId)
  );
  if (fromRegistry) {
    return resolveInstitutionSectorRecord(fromRegistry);
  }

  if (db?.schoolProfile && (!schoolId || db.schoolProfile.id === schoolId)) {
    const profileRes = resolveInstitutionSectorRecord(db.schoolProfile);
    if (isSectorSuccess(profileRes) || (isSectorFailure(profileRes) && profileRes.code !== 'SECTOR_MISSING')) {
      return profileRes;
    }
  }

  const tenantRule = (Array.isArray(db?.institutionalRulesConfig) ? db.institutionalRulesConfig : []).find(
    (r: any) => r && r.schoolId === schoolId && r.educationSector
  );
  if (tenantRule) {
    return resolveInstitutionSectorRecord(tenantRule);
  }

  if (!schoolId || !db?.schoolProfile?.id || db.schoolProfile.id === schoolId) {
    const settingsRes = resolveInstitutionSectorRecord(db?.settings);
    if (isSectorSuccess(settingsRes)) {
      return { ...settingsRes, sourceField: 'settings' };
    }
    if (isSectorFailure(settingsRes) && settingsRes.code !== 'SECTOR_MISSING') {
      return settingsRes;
    }
  }

  return {
    ok: false,
    code: 'SECTOR_MISSING',
    httpStatus: 403,
    message: `No authoritative education sector configured for institution '${schoolId || 'unknown'}'.`,
  };
}

/**
 * Convenience helper that returns the canonical sector or throws `SectorResolutionError`
 * on conflict, invalid value, or missing sector. Never silently defaults to SECONDARY.
 */
export function resolveAuthoritativeSectorOrThrow(
  db: any,
  schoolId: string
): CanonicalEducationSector {
  const result = resolveAuthoritativeSectorStrict(db, schoolId);
  if (isSectorFailure(result)) {
    throw new SectorResolutionError(result);
  }
  return result.sector;
}
