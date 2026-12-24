import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildMarketCacheKey,
  clearMarketSessionCaches,
  LEGACY_GLOBAL_MARKET_KEYS,
  readMarketCache,
  writeMarketCache,
  resolveMarketCacheScope,
  MarketCacheScope,
} from '../src/services/marketplaceCache';
import {
  DEFAULT_MARKETPLACE_ITEMS,
  getMarketplaceItems,
  getMarketplaceOrders,
  submitStudentProjectForApproval,
  moderateMarketplaceItem,
} from '../src/services/marketplaceService';
import {
  fetchMarketListings,
  fetchMarketListingById,
  fetchMarketStats,
  fetchWishlist,
} from '../src/services/marketplaceApi';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
}

const results: Array<{ id: string; desc: string; status: 'PASS' | 'FAIL'; detail: string }> = [];

async function test(id: string, desc: string, fn: () => Promise<string> | string) {
  try {
    const detail = await fn();
    results.push({ id, desc, status: 'PASS', detail });
    console.log(`PASS [${id}] ${desc} — ${detail}`);
  } catch (err: any) {
    results.push({ id, desc, status: 'FAIL', detail: err?.message || String(err) });
    console.error(`FAIL [${id}] ${desc} — ${err?.message || String(err)}`);
  }
}

async function run() {
  const storage = new MemoryStorage();
  const sessionMock = new MemoryStorage();
  (globalThis as any).localStorage = storage;
  (globalThis as any).sessionStorage = sessionMock;

  await test(
    'CACHE-01',
    'Cache keys scope by schoolId, sector & userId; tampered cross-tenant envelopes rejected',
    () => {
      storage.clear();
      const primA: MarketCacheScope = { schoolId: 'sch-a', sector: 'PRIMARY', userId: 'u1' };
      const secA: MarketCacheScope = { schoolId: 'sch-a', sector: 'SECONDARY', userId: 'u1' };
      const primB: MarketCacheScope = { schoolId: 'sch-b', sector: 'PRIMARY', userId: 'u1' };
      const primAU2: MarketCacheScope = { schoolId: 'sch-a', sector: 'PRIMARY', userId: 'u2' };

      writeMarketCache('items', primA, [{ id: 'p-a-1' }], { storage, timestamp: 1000 });
      writeMarketCache('cart', primA, [{ id: 'c-u1' }], { storage, timestamp: 1000 });

      assert.equal(readMarketCache<any[]>('items', primA, { storage })?.length, 1);
      assert.equal(readMarketCache<any[]>('items', secA, { storage }), null, 'sector isolation failed');
      assert.equal(readMarketCache<any[]>('items', primB, { storage }), null, 'tenant isolation failed');
      assert.equal(readMarketCache<any[]>('cart', primAU2, { storage }), null, 'user cart isolation failed');

      // Manually copy primA envelope into primB key and verify envelope check rejects it
      const rawA = storage.getItem(buildMarketCacheKey('items', primA))!;
      storage.setItem(buildMarketCacheKey('items', primB), rawA);
      assert.equal(readMarketCache<any[]>('items', primB, { storage }), null, 'tampered envelope must be rejected');

      return `keysDistinct=true, tamperedRejected=true`;
    }
  );

  await test(
    'CACHE-02',
    'marketplaceService isolates 3 sectors & tenants, avoids mutating seed defaults & anonymizes minors',
    async () => {
      storage.clear();
      const origSeedCount = DEFAULT_MARKETPLACE_ITEMS.length;
      const primScope: MarketCacheScope = { schoolId: 'iso-prim', sector: 'PRIMARY' };
      const secScope: MarketCacheScope = { schoolId: 'iso-sec', sector: 'SECONDARY' };
      const heScope: MarketCacheScope = { schoolId: 'iso-he', sector: 'HIGHER_EDUCATION' };

      const primItem = await submitStudentProjectForApproval(
        {
          id: 'st-p1',
          firstName: 'Grace',
          lastName: 'Namukasa',
          classGrade: 'P.5',
          stream: 'East',
        } as any,
        {
          title: 'Primary Craft Mat',
          category: 'Art & Crafts',
          price: 15000,
          inventoryCount: 5,
          description: 'Handwoven mat',
        },
        primScope,
        { storage }
      );
      const heItem = await submitStudentProjectForApproval(
        {
          id: 'st-h1',
          firstName: 'David',
          lastName: 'Okello',
          classGrade: 'Year 2',
          stream: 'ICT',
        } as any,
        {
          title: 'Campus Sensor Kit',
          category: 'Innovation Product',
          price: 80000,
          inventoryCount: 3,
          description: 'IoT kit',
        },
        heScope,
        { storage }
      );

      assert.equal(primItem.studentCreator, 'Grace N.');
      assert.equal(primItem.isPublished, false);
      assert.equal(heItem.studentCreator, 'David Okello');
      assert.equal(DEFAULT_MARKETPLACE_ITEMS.length, origSeedCount, 'seed defaults must not be mutated');

      const secItems = getMarketplaceItems(secScope, { storage });
      assert.equal(secItems.some((i) => i.id === primItem.id), false, 'PRIMARY item leaked to SECONDARY');
      assert.equal(secItems.some((i) => i.id === heItem.id), false, 'HE item leaked to SECONDARY');

      const crossMod = await moderateMarketplaceItem(
        primItem.id,
        'Approve',
        { id: 'rev-1', username: 'adm', role: 'Headteacher', fullName: 'Admin Sec', schoolId: 'iso-sec' } as any,
        secScope,
        { storage }
      );
      assert.equal(crossMod.success, false, 'cross-school moderation must fail');
      assert.equal(getMarketplaceOrders(secScope, { storage }).length, 0);

      return `primCreator=${primItem.studentCreator}, heCreator=${heItem.studentCreator}, seedUnchanged=${DEFAULT_MARKETPLACE_ITEMS.length}, crossModBlocked=true`;
    }
  );

  await test(
    'CACHE-03',
    'Logout & account switch clears carts, wishlists, v1 tenant keys & legacy global keys',
    () => {
      storage.clear();
      const sA: MarketCacheScope = { schoolId: 'sch-a', sector: 'SECONDARY', userId: 'user-a' };
      const sB: MarketCacheScope = { schoolId: 'sch-b', sector: 'PRIMARY', userId: 'user-b' };

      for (const legacy of LEGACY_GLOBAL_MARKET_KEYS) {
        storage.setItem(legacy, JSON.stringify([{ leaked: true }]));
      }
      storage.setItem('schoolsoul_marketplace_items_sch-a', JSON.stringify([{ v1: true }]));
      storage.setItem('schoolsoul_market_wishlist_sch-a', JSON.stringify([{ v1: true }]));
      writeMarketCache('cart', sA, [{ id: 'cart-a' }], { storage });
      writeMarketCache('wishlist', sA, [{ id: 'wish-a' }], { storage });
      writeMarketCache('cart', sB, [{ id: 'cart-b' }], { storage });
      writeMarketCache('items', sA, [{ id: 'item-a' }], { storage });

      const removed = clearMarketSessionCaches({ storage, removeLegacyGlobalKeys: true });
      assert.equal(storage.getItem('schoolsoul_marketplace_items'), null);
      assert.equal(storage.getItem('schoolsoul_marketplace_orders'), null);
      assert.equal(storage.getItem('schoolsoul_market_cart'), null);
      assert.equal(storage.getItem('schoolsoul_marketplace_items_sch-a'), null);
      assert.equal(readMarketCache('cart', sA, { storage }), null);
      assert.equal(readMarketCache('wishlist', sA, { storage }), null);
      assert.equal(readMarketCache('cart', sB, { storage }), null);
      assert.equal(readMarketCache<any[]>('items', sA, { storage })?.length, 1, 'non-session catalog retained');

      return `removed=${removed}, legacyPurged=true, cartsCleared=true`;
    }
  );

  await test(
    'CACHE-04',
    'Stale cached/server snapshot cannot overwrite a newer cached envelope',
    () => {
      storage.clear();
      const scope = resolveMarketCacheScope({ schoolId: 'sch-ts', sector: 'SECONDARY' });
      const newerWrite = writeMarketCache('items', scope, [{ id: 'fresh', title: 'Updated Price' }], {
        storage,
        timestamp: '2026-12-24T12:00:00.000Z',
      });
      const staleWrite = writeMarketCache('items', scope, [{ id: 'stale', title: 'Old Price' }], {
        storage,
        timestamp: '2026-12-24T10:00:00.000Z',
      });
      const fresherWrite = writeMarketCache('items', scope, [{ id: 'newest', title: 'Final Price' }], {
        storage,
        timestamp: '2026-12-24T13:00:00.000Z',
      });

      assert.equal(newerWrite, true);
      assert.equal(staleWrite, false, 'stale write must be rejected');
      assert.equal(fresherWrite, true);
      assert.equal(readMarketCache<any[]>('items', scope, { storage })?.[0]?.id, 'newest');

      return `newer=true, stale=false, freshest=true`;
    }
  );

  await test(
    'CACHE-05',
    'marketplaceApi offline fallback ignores global legacy keys, isolates tenants/sectors & protects catalog from partial filters',
    async () => {
      storage.clear();
      storage.setItem('schoolsoul_marketplace_items', JSON.stringify([{ id: 'global-leak', title: 'SHOULD NEVER APPEAR' }]));

      const origFetch = globalThis.fetch;
      try {
        // 1. Online unfiltered response for sch-one / PRIMARY
        globalThis.fetch = async (url: any) => {
          const u = String(url);
          if (u.includes('/api/market/listings?')) {
            if (u.includes('search=honey')) {
              return new Response(
                JSON.stringify({
                  success: true,
                  data: [{ id: 'partial-only', title: 'Honey Search Result', updatedAt: '2026-12-24T15:00:00.000Z' }],
                  meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
                }),
                { status: 200, headers: { 'content-type': 'application/json' } }
              );
            }
            return new Response(
              JSON.stringify({
                success: true,
                data: [
                  { id: 'one-1', title: 'Primary Book', isPublished: true, orders: [{ totalPrice: 20000 }], updatedAt: '2026-12-24T14:00:00.000Z' },
                  { id: 'one-2', title: 'Primary Badge', isPublished: true, orders: [], updatedAt: '2026-12-24T14:00:00.000Z' },
                ],
                meta: { total: 2, page: 1, limit: 20, totalPages: 1 },
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          if (u.includes('/api/market/wishlist')) {
            return new Response(JSON.stringify({ success: true, data: [{ itemId: 'one-1' }] }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          throw new Error('Unexpected fetch');
        };

        const userOne = { id: 'u-one', schoolId: 'sch-one', role: 'Student', fullName: 'Pupil One' } as any;
        const userTwo = { id: 'u-two', schoolId: 'sch-two', role: 'Student', fullName: 'Student Two' } as any;

        await fetchMarketListings({ schoolId: 'sch-one', sector: 'PRIMARY' }, userOne);
        // Filtered query must NOT overwrite the full offline catalog
        await fetchMarketListings({ schoolId: 'sch-one', sector: 'PRIMARY', search: 'honey' }, userOne);
        await fetchWishlist(userOne, 'sch-one', 'PRIMARY');

        // 2. Switch to offline mode
        globalThis.fetch = async () => {
          throw new Error('Network offline');
        };

        const oneOffline = await fetchMarketListings({ schoolId: 'sch-one', sector: 'PRIMARY' }, userOne);
        const oneSecOffline = await fetchMarketListings({ schoolId: 'sch-one', sector: 'SECONDARY' }, userOne);
        const twoOffline = await fetchMarketListings({ schoolId: 'sch-two', sector: 'PRIMARY' }, userTwo);
        const oneDetail = await fetchMarketListingById('one-1', userOne, 'sch-one', 'PRIMARY');
        const oneStats = await fetchMarketStats(userOne, 'sch-one', 'PRIMARY');
        const twoStats = await fetchMarketStats(userTwo, 'sch-two', 'PRIMARY');
        const oneWish = await fetchWishlist(userOne, 'sch-one', 'PRIMARY');
        const twoWish = await fetchWishlist(userTwo, 'sch-two', 'PRIMARY');

        assert.equal(oneOffline.data.length, 2, 'filtered query must not clobber catalog');
        assert.equal(oneSecOffline.data.length, 0, 'sector mismatch must return empty offline');
        assert.equal(twoOffline.data.length, 0, 'global legacy key must never leak into sch-two');
        assert.equal(oneDetail.success, true);
        assert.equal(oneStats.data?.totalProducts, 2);
        assert.equal(oneStats.data?.totalRevenue, 20000);
        assert.equal(twoStats.data?.totalProducts, 0, 'stats offline fallback leaked global key');
        assert.equal(oneWish.data?.length, 1);
        assert.equal(twoWish.data?.length, 0, 'wishlist leaked across users/tenants');

        return `oneOffline=2, twoOffline=0, statsIso=2/0, wishIso=1/0, partialSearchBlocked=true`;
      } finally {
        globalThis.fetch = origFetch;
      }
    }
  );

  await test(
    'CACHE-06',
    'Static scan confirms zero remaining global marketplace localStorage key usages outside purge list',
    () => {
      const filesToCheck = [
        'src/services/marketplaceService.ts',
        'src/services/marketplaceApi.ts',
        'src/pages/v9/StudentMarketplacePage.tsx',
      ];
      const forbidden = [
        "'schoolsoul_marketplace_items'",
        "'schoolsoul_marketplace_orders'",
        "'schoolsoul_market_cart'",
        '`schoolsoul_marketplace_items_',
        '`schoolsoul_market_wishlist_',
      ];
      const hits: string[] = [];
      for (const rel of filesToCheck) {
        const content = fs.readFileSync(path.resolve(rel), 'utf8');
        for (const pat of forbidden) {
          if (content.includes(pat)) {
            hits.push(`${rel}:${pat}`);
          }
        }
      }
      assert.equal(hits.length, 0, `Found legacy global cache references: ${hits.join(', ')}`);
      return `checked=${filesToCheck.length}, legacyHits=0`;
    }
  );

  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`=== V29.0 MARKET CACHE ISOLATION SUITE: ${results.length - failed}/${results.length} PASSED, ${failed} FAILED ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
