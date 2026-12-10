import { and, eq, isNull } from 'drizzle-orm';
import { COSMETIC_CATALOG_ITEMS, COSMETIC_CATALOG_COLLECTIONS, equippedItemKeys, unownedRestrictedItems, type CosmeticItemKey, type CatalogAvailability, type ShopEntitlementSource, type ShopInventoryResponse, type ShopClaimRequest, type ShopClaimResponse } from '@backspace/shared';
import { getDb, schema, type DBHandle } from '../db/index.js';
import { generateSnowflake } from './snowflake.js';

export type EntitlementSource = ShopEntitlementSource;
export type AvailabilityOverride = ReadonlyMap<CosmeticItemKey, CatalogAvailability>;
export type ShopInventory = ShopInventoryResponse;

function activeEntitlements(userId: string, db: DBHandle) {
  const table = schema.cosmeticEntitlements;
  return db.select().from(table).where(and(eq(table.subjectType, 'user'), eq(table.subjectId, userId), isNull(table.revokedAt))).all();
}

export function getShopInventory(userId: string, db: DBHandle = getDb()): ShopInventory {
  const grants = activeEntitlements(userId, db).map(row => ({
    itemKey: row.itemKey as CosmeticItemKey,
    source: row.source as EntitlementSource,
    grantedAt: row.grantedAt,
  }));
  return { claimedItemKeys: grants.map(grant => grant.itemKey), grants };
}

function availableAs(item: typeof COSMETIC_CATALOG_ITEMS[number], override?: AvailabilityOverride): CatalogAvailability {
  return override?.get(item.key) ?? item.availability;
}

function equippedItems(cosmetics: unknown) {
  const keys = new Set(equippedItemKeys(cosmetics));
  return COSMETIC_CATALOG_ITEMS.filter(item => keys.has(item.key));
}

function recordFreeItems(userId: string, items: readonly typeof COSMETIC_CATALOG_ITEMS[number][], source: EntitlementSource, db: DBHandle) {
  const owned = new Set(getShopInventory(userId, db).claimedItemKeys);
  const grantedAt = Date.now();
  const newlyClaimed: CosmeticItemKey[] = [];
  for (const item of items) {
    if (owned.has(item.key)) continue;
    const result = db.insert(schema.cosmeticEntitlements).values({
      id: generateSnowflake(), subjectType: 'user', subjectId: userId, itemKey: item.key, source, grantedAt,
    }).onConflictDoNothing().run();
    if (result.changes > 0) newlyClaimed.push(item.key);
  }
  return newlyClaimed;
}

export function ensureEquippedEntitlements(userId: string, cosmetics: unknown, db: DBHandle = getDb(), override?: AvailabilityOverride): ShopInventory {
  return db.transaction(tx => {
    recordFreeItems(userId, equippedItems(cosmetics).filter(item => availableAs(item, override) === 'free'), 'legacy_equipped', tx);
    return getShopInventory(userId, tx);
  });
}

export function claimFreeCosmetics(userId: string, target: ShopClaimRequest, override?: AvailabilityOverride, db: DBHandle = getDb()): ShopClaimResponse | 'validation_failed' | 'cosmetic_claim_not_free' {
  if (!target || typeof target !== 'object' || Array.isArray(target)) return 'validation_failed';
  const body = target as Record<string, unknown>;
  const hasItem = Object.hasOwn(body, 'itemKey');
  const hasCollection = Object.hasOwn(body, 'collectionTheme');
  if (hasItem === hasCollection) return 'validation_failed';
  let items: readonly typeof COSMETIC_CATALOG_ITEMS[number][];
  if (hasItem) {
    if (typeof body.itemKey !== 'string') return 'validation_failed';
    items = COSMETIC_CATALOG_ITEMS.filter(item => item.key === body.itemKey);
  } else {
    const collection = COSMETIC_CATALOG_COLLECTIONS.find(entry => entry.theme === body.collectionTheme);
    if (!collection) return 'validation_failed';
    const keys = new Set(collection.bundleItemKeys);
    items = COSMETIC_CATALOG_ITEMS.filter(item => keys.has(item.key));
  }
  if (!items.length) return 'validation_failed';
  if (items.some(item => availableAs(item, override) !== 'free')) return 'cosmetic_claim_not_free';
  return db.transaction(tx => {
    const newlyClaimed = recordFreeItems(userId, items, 'free_claim', tx);
    return { ...getShopInventory(userId, tx), newlyClaimed };
  });
}

export function validateCosmeticsUpdate(userId: string, cosmetics: unknown, override?: AvailabilityOverride, db: DBHandle = getDb()): CosmeticItemKey[] {
  return unownedRestrictedItems(cosmetics, new Set(getShopInventory(userId, db).claimedItemKeys), override);
}

/** Call only after validation succeeds, in the same transaction as saving the outfit. */
export function recordEquippedFreeEntitlements(userId: string, cosmetics: unknown, db: DBHandle = getDb(), override?: AvailabilityOverride) {
  recordFreeItems(userId, equippedItems(cosmetics).filter(item => availableAs(item, override) === 'free'), 'free_claim', db);
}


export function listUserInventory(userId: string, rawCosmetics: unknown): ShopInventoryResponse {
  return ensureEquippedEntitlements(userId, rawCosmetics);
}
