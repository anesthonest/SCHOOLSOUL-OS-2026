/**
 * Tenant-, sector-, and user-scoped offline cache helper for School Market.
 *
 * Guarantees:
 * - No global shared cache keys across schools or education sectors.
 * - Every cached record stores a versioned envelope containing schoolId, sector,
 *   optional userId, and cachedAt timestamp.
 * - Reads verify envelope ownership so cross-tenant / cross-sector data is rejected.
 * - Writes refuse to overwrite a newer cached envelope with older server data.
 * - Logout / account switching clears session-bound caches and purges legacy global keys.
 */

export type MarketCacheSector = 'PRIMARY' | 'SECONDARY' | 'HIGHER_EDUCATION' | 'GENERAL';

export interface MarketCacheScope {
  schoolId: string;
  sector: MarketCacheSector;
  userId?: string;
}

export interface MarketCacheEnvelope<T> {
  version: 2;
  schoolId: string;
  sector: MarketCacheSector;
  userId?: string;
  cachedAt: number;
  data: T;
}

export type MarketCacheResource = 'items' | 'orders' | 'wishlist' | 'cart';

export const MARKET_CACHE_PREFIX = 'schoolsoul_mkt_v2:';

export const LEGACY_GLOBAL_MARKET_KEYS = [
  'schoolsoul_marketplace_items',
  'schoolsoul_marketplace_orders',
  'schoolsoul_market_cart',
  'schoolsoul_market_wishlist',
] as const;

export function normalizeCacheSector(raw?: string | null): MarketCacheSector {
  const value = String(raw || '').trim().toUpperCase();
  if (!value) return 'GENERAL';
  if (
    value === 'PRIMARY' ||
    value.includes('NURSERY') ||
    value.includes('KINDERGARTEN') ||
    value.includes('ECD') ||
    value.includes('ELEMENTARY') ||
    value.includes('PRIMARY')
  ) {
    return 'PRIMARY';
  }
  if (
    value === 'SECONDARY' ||
    value.includes('O-LEVEL') ||
    value.includes('A-LEVEL') ||
    value.includes('HIGH SCHOOL') ||
    value.includes('SECONDARY')
  ) {
    return 'SECONDARY';
  }
  if (
    value === 'HIGHER_EDUCATION' ||
    value === 'HIGHER' ||
    value.includes('UNIVERSITY') ||
    value.includes('COLLEGE') ||
    value.includes('TVET') ||
    value.includes('VOCATIONAL') ||
    value.includes('TERTIARY') ||
    value.includes('HIGHER')
  ) {
    return 'HIGHER_EDUCATION';
  }
  return 'GENERAL';
}

export function sanitizeCacheSegment(raw?: string | null, fallback = 'default'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned || fallback;
}

export function resolveMarketCacheScope(input?: {
  schoolId?: string | null;
  sector?: string | null;
  userId?: string | null;
  user?: { id?: string | null; schoolId?: string | null; sector?: string | null; educationSector?: string | null } | null;
  schoolProfile?: { id?: string | null; sector?: string | null; educationSector?: string | null; schoolType?: string | null; level?: string | null } | null;
}): MarketCacheScope {
  const schoolId = sanitizeCacheSegment(
    input?.schoolId || input?.schoolProfile?.id || input?.user?.schoolId || 'default',
    'default'
  );
  const sector = normalizeCacheSector(
    input?.sector ||
      input?.schoolProfile?.sector ||
      input?.schoolProfile?.educationSector ||
      input?.schoolProfile?.schoolType ||
      input?.schoolProfile?.level ||
      input?.user?.sector ||
      input?.user?.educationSector
  );
  const rawUserId = input?.userId || input?.user?.id || undefined;
  const userId = rawUserId ? sanitizeCacheSegment(rawUserId, 'anon') : undefined;

  return { schoolId, sector, userId };
}

export function buildMarketCacheKey(resource: MarketCacheResource, scope: MarketCacheScope): string {
  const schoolId = sanitizeCacheSegment(scope.schoolId, 'default');
  const sector = normalizeCacheSector(scope.sector);
  if (resource === 'cart' || resource === 'wishlist') {
    const userId = sanitizeCacheSegment(scope.userId, 'anon');
    return `${MARKET_CACHE_PREFIX}${schoolId}:${sector}:${userId}:${resource}`;
  }
  return `${MARKET_CACHE_PREFIX}${schoolId}:${sector}:${resource}`;
}

function getStorage(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage;
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function parseTimestamp(value?: number | string | null): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

export function readMarketCacheEnvelope<T>(
  resource: MarketCacheResource,
  scope: MarketCacheScope,
  options?: { storage?: Storage | null; maxAgeMs?: number }
): MarketCacheEnvelope<T> | null {
  const store = getStorage(options?.storage);
  if (!store) return null;

  const expectedSchoolId = sanitizeCacheSegment(scope.schoolId, 'default');
  const expectedSector = normalizeCacheSector(scope.sector);
  const requiresUser = resource === 'cart' || resource === 'wishlist';
  const expectedUserId = requiresUser ? sanitizeCacheSegment(scope.userId, 'anon') : undefined;

  const key = buildMarketCacheKey(resource, {
    schoolId: expectedSchoolId,
    sector: expectedSector,
    userId: expectedUserId,
  });

  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MarketCacheEnvelope<T>>;
    if (!parsed || parsed.version !== 2 || !('data' in parsed)) {
      return null;
    }
    if (parsed.schoolId !== expectedSchoolId || parsed.sector !== expectedSector) {
      return null;
    }
    if (requiresUser && parsed.userId !== expectedUserId) {
      return null;
    }
    const cachedAt = typeof parsed.cachedAt === 'number' && Number.isFinite(parsed.cachedAt) ? parsed.cachedAt : 0;
    if (options?.maxAgeMs && cachedAt > 0 && Date.now() - cachedAt > options.maxAgeMs) {
      return null;
    }
    return {
      version: 2,
      schoolId: expectedSchoolId,
      sector: expectedSector,
      ...(requiresUser ? { userId: expectedUserId } : {}),
      cachedAt,
      data: parsed.data as T,
    };
  } catch {
    return null;
  }
}

export function readMarketCache<T>(
  resource: MarketCacheResource,
  scope: MarketCacheScope,
  options?: { storage?: Storage | null; maxAgeMs?: number }
): T | null {
  const envelope = readMarketCacheEnvelope<T>(resource, scope, options);
  return envelope ? envelope.data : null;
}

export function writeMarketCache<T>(
  resource: MarketCacheResource,
  scope: MarketCacheScope,
  data: T,
  options?: { storage?: Storage | null; timestamp?: number | string | null; force?: boolean }
): boolean {
  const store = getStorage(options?.storage);
  if (!store) return false;

  const schoolId = sanitizeCacheSegment(scope.schoolId, 'default');
  const sector = normalizeCacheSector(scope.sector);
  const requiresUser = resource === 'cart' || resource === 'wishlist';
  const userId = requiresUser ? sanitizeCacheSegment(scope.userId, 'anon') : undefined;
  const incomingTimestamp = parseTimestamp(options?.timestamp) ?? Date.now();

  if (!options?.force) {
    const existing = readMarketCacheEnvelope<T>(resource, { schoolId, sector, userId }, { storage: store });
    // Prevent older/stale data from overwriting a newer cached server snapshot
    if (existing && existing.cachedAt > incomingTimestamp) {
      return false;
    }
  }

  const envelope: MarketCacheEnvelope<T> = {
    version: 2,
    schoolId,
    sector,
    ...(requiresUser ? { userId } : {}),
    cachedAt: incomingTimestamp,
    data,
  };

  try {
    const key = buildMarketCacheKey(resource, { schoolId, sector, userId });
    store.setItem(key, JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

export function removeMarketCache(
  resource: MarketCacheResource,
  scope: MarketCacheScope,
  options?: { storage?: Storage | null }
): void {
  const store = getStorage(options?.storage);
  if (!store) return;
  try {
    store.removeItem(buildMarketCacheKey(resource, scope));
  } catch {
    // ignore storage failures
  }
}

export function purgeLegacyGlobalMarketKeys(options?: { storage?: Storage | null }): number {
  const store = getStorage(options?.storage);
  if (!store) return 0;
  let removed = 0;
  for (const key of LEGACY_GLOBAL_MARKET_KEYS) {
    try {
      if (store.getItem(key) !== null) {
        store.removeItem(key);
        removed++;
      }
    } catch {
      // ignore storage failures
    }
  }
  return removed;
}

/**
 * Clears session-bound marketplace caches on logout or account switch.
 * By default removes all cart/wishlist entries across accounts and purges legacy
 * global keys; pass clearAllScoped=true to also drop school-scoped item/order caches.
 */
export function clearMarketSessionCaches(options?: {
  storage?: Storage | null;
  removeLegacyGlobalKeys?: boolean;
  clearAllScoped?: boolean;
  schoolId?: string;
  userId?: string;
}): number {
  const store = getStorage(options?.storage);
  if (!store) return 0;

  let removed = 0;
  if (options?.removeLegacyGlobalKeys !== false) {
    removed += purgeLegacyGlobalMarketKeys({ storage: store });
  }

  const keysToDelete: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (!key) continue;

    // Remove older v1 tenant-only keys from prior builds
    if (key.startsWith('schoolsoul_marketplace_items_') || key.startsWith('schoolsoul_market_wishlist_')) {
      keysToDelete.push(key);
      continue;
    }

    if (!key.startsWith(MARKET_CACHE_PREFIX)) continue;

    if (options?.clearAllScoped) {
      keysToDelete.push(key);
      continue;
    }

    if (options?.schoolId) {
      const targetSchool = sanitizeCacheSegment(options.schoolId, 'default');
      if (key.startsWith(`${MARKET_CACHE_PREFIX}${targetSchool}:`)) {
        keysToDelete.push(key);
        continue;
      }
    }

    if (key.endsWith(':cart') || key.endsWith(':wishlist')) {
      if (!options?.userId) {
        keysToDelete.push(key);
      } else {
        const targetUser = `:${sanitizeCacheSegment(options.userId, 'anon')}:`;
        if (key.includes(targetUser)) {
          keysToDelete.push(key);
        }
      }
    }
  }

  for (const key of keysToDelete) {
    try {
      store.removeItem(key);
      removed++;
    } catch {
      // ignore storage failures
    }
  }
  return removed;
}

/**
 * Extracts the latest timestamp from a list of records (if present) so stale
 * responses cannot overwrite newer cached server state.
 */
export function extractLatestRecordTimestamp(records: any[]): number | null {
  let latest: number | null = null;
  for (const rec of records || []) {
    if (!rec || typeof rec !== 'object') continue;
    const candidate = parseTimestamp(rec.updatedAt || rec.moderatedAt || rec.createdAt || rec.cachedAt);
    if (candidate !== null && (latest === null || candidate > latest)) {
      latest = candidate;
    }
  }
  return latest;
}
