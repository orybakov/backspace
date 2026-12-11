import { and, eq, isNull, ne } from 'drizzle-orm';
import { equippedItemKeys, unownedRestrictedItems, type CosmeticItemKey, type CatalogAvailability, type ShopEntitlementSource, type ShopInventoryResponse, type ShopClaimRequest, type ShopClaimResponse } from '@backspace/shared';
import { schema, type DBHandle } from '../db/index.js';
import { ensureCatalogSeeded, getCatalogItemRecord, buildAvailabilityMap } from './cosmeticCatalog.js';
import { generateSnowflake } from './snowflake.js';

export type EntitlementSource = ShopEntitlementSource;
export type ShopInventory = ShopInventoryResponse;

function activeEntitlements(userId: string, db: DBHandle) {
  const table = schema.cosmeticEntitlements;
  return db.select().from(table).where(and(eq(table.subjectType, 'user'), eq(table.subjectId, userId), isNull(table.revokedAt))).all();
}

export function getShopInventory(userId: string, db: DBHandle): ShopInventory {
  const grants = activeEntitlements(userId, db).map(row => ({
    itemKey: row.itemKey as CosmeticItemKey,
    source: row.source as EntitlementSource,
    grantedAt: row.grantedAt,
  }));
  return { claimedItemKeys: grants.map(grant => grant.itemKey), grants };
}

function equippedFreeKeys(cosmetics: unknown, db: DBHandle): CosmeticItemKey[] {
  const keys = equippedItemKeys(cosmetics).filter(key => getCatalogItemRecord(key, db)?.scope === 'user');
  const availability = buildAvailabilityMap(keys, db);
  return keys.filter(key => availability.get(key) === 'free');
}

function recordFreeItems(userId: string, keys: readonly CosmeticItemKey[], source: EntitlementSource, db: DBHandle) {
  const owned = new Set(getShopInventory(userId, db).claimedItemKeys);
  const grantedAt = Date.now();
  const newlyClaimed: CosmeticItemKey[] = [];
  for (const key of keys) {
    if (owned.has(key)) continue;
    const result = db.insert(schema.cosmeticEntitlements).values({
      id: generateSnowflake(), subjectType: 'user', subjectId: userId, itemKey: key, source, grantedAt,
    }).onConflictDoNothing().run();
    if (result.changes > 0) newlyClaimed.push(key);
  }
  return newlyClaimed;
}

export function ensureEquippedEntitlements(userId: string, cosmetics: unknown, db: DBHandle): ShopInventory {
  ensureCatalogSeeded(db);
  return db.transaction(tx => {
    recordFreeItems(userId, equippedFreeKeys(cosmetics, tx), 'legacy_equipped', tx);
    return getShopInventory(userId, tx);
  });
}

export function claimFreeCosmetics(userId: string, target: ShopClaimRequest, db: DBHandle): ShopClaimResponse | 'validation_failed' | 'cosmetic_claim_not_free' {
  if (!target || typeof target !== 'object' || Array.isArray(target)) return 'validation_failed';
  const body = target as Record<string, unknown>;
  const hasItem = Object.hasOwn(body, 'itemKey');
  const hasCollection = Object.hasOwn(body, 'collectionTheme');
  if (hasItem === hasCollection) return 'validation_failed';
  ensureCatalogSeeded(db);
  return db.transaction(tx => {
    let keys: CosmeticItemKey[];
    if (hasItem) {
      if (typeof body.itemKey !== 'string') return 'validation_failed';
      const item = getCatalogItemRecord(body.itemKey as CosmeticItemKey, tx);
      if (!item || item.scope !== 'user') return 'validation_failed';
      if (item.availability !== 'free') return 'cosmetic_claim_not_free';
      keys = [item.key as CosmeticItemKey];
    } else {
      if (typeof body.collectionTheme !== 'string') return 'validation_failed';
      const collection = tx.select().from(schema.cosmeticCollections)
        .where(eq(schema.cosmeticCollections.theme, body.collectionTheme)).get();
      if (!collection || collection.scope !== 'user') return 'validation_failed';
      if (collection.availability !== 'free') return 'cosmetic_claim_not_free';
      const table = schema.cosmeticItems;
      const items = tx.select().from(table).where(and(
        eq(table.collectionTheme, collection.theme), eq(table.scope, 'user'), ne(table.availability, 'archived'),
      )).all();
      if (!items.length || items.some(item => item.availability !== 'free')) return 'cosmetic_claim_not_free';
      keys = items.map(item => item.key as CosmeticItemKey);
    }
    const newlyClaimed = recordFreeItems(userId, keys, 'free_claim', tx);
    return { ...getShopInventory(userId, tx), newlyClaimed };
  });
}

export type AvailabilityOverride = ReadonlyMap<CosmeticItemKey, CatalogAvailability>;

export function validateCosmeticsUpdate(userId: string, cosmetics: unknown, db: DBHandle, override?: AvailabilityOverride): CosmeticItemKey[] {
  const availability = buildAvailabilityMap(equippedItemKeys(cosmetics), db);
  return unownedRestrictedItems(cosmetics, new Set(getShopInventory(userId, db).claimedItemKeys), key => {
    const value = override?.get(key) ?? availability.get(key);
    // Archived items cannot be newly granted, but active owners can still equip them.
    return value === 'archived' ? 'entitlement_only' : value;
  });
}

/** Call only after validation succeeds, in the same transaction as saving the outfit. */
export function recordEquippedFreeEntitlements(userId: string, cosmetics: unknown, db: DBHandle) {
  recordFreeItems(userId, equippedFreeKeys(cosmetics, db), 'free_claim', db);
}

export function listUserInventory(userId: string, rawCosmetics: unknown, db: DBHandle): ShopInventoryResponse {
  return ensureEquippedEntitlements(userId, rawCosmetics, db);
}
