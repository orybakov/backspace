import { describe, expect, it } from 'vitest';
import {
  COSMETIC_CATALOG_BY_KEY, COSMETIC_CATALOG_COLLECTIONS, COSMETIC_CATALOG_ITEMS,
  COSMETIC_COLLECTIONS, COSMETIC_SLOTS, JOIN_SOUNDS, NEON_REVENANT,
  cosmeticTheme, encodeCosmetics, equippedItemKeys, getCatalogItem, isPremiumCosmetic,
  mergeCosmetics, parseCosmeticItemKey, readCosmetics, toCosmeticItemKey, unownedRestrictedItems,
} from './cosmetics.js';

describe('cosmetic catalog', () => {
  it('contains 103 unique free items and 19 complete collections', () => {
    expect(COSMETIC_CATALOG_ITEMS).toHaveLength(103);
    expect(new Set(COSMETIC_CATALOG_ITEMS.map(item => item.key)).size).toBe(103);
    expect(COSMETIC_CATALOG_BY_KEY.size).toBe(103);
    expect(COSMETIC_CATALOG_COLLECTIONS).toHaveLength(19);
    for (const collection of COSMETIC_COLLECTIONS) {
      const entry = COSMETIC_CATALOG_COLLECTIONS.find(item => item.theme === collection.theme)!;
      const tier = 'premium' in collection && collection.premium ? 'collector' : 'standard';
      expect(entry).toMatchObject({ title: collection.title, items: collection.items, tier, availability: 'free' });
      expect(entry.bundleItemKeys).toEqual(COSMETIC_SLOTS.map(slot => toCosmeticItemKey(slot, collection.items[slot])));
      for (const slot of COSMETIC_SLOTS) {
        const id = collection.items[slot];
        expect(getCatalogItem(toCosmeticItemKey(slot, id))).toMatchObject({ slot, id, collectionTheme: collection.theme, collectionTitle: collection.title, tier, availability: 'free' });
      }
    }
    for (const id of JOIN_SOUNDS) {
      expect(getCatalogItem(toCosmeticItemKey('sound', id))).toMatchObject({ slot: 'sound', id, collectionTheme: null, collectionTitle: null, tier: 'standard', availability: 'free' });
    }
  });

  it('parses only existing catalog keys', () => {
    for (const item of COSMETIC_CATALOG_ITEMS) {
      expect(parseCosmeticItemKey(item.key)).toEqual({ slot: item.slot, id: item.id });
      expect(getCatalogItem(item.key)).toBe(item);
    }
    for (const key of ['', 'chime', 'sound:', 'sound:unknown', 'avatar:chime', 'tag:chime', 'sound:chime:extra', 'Sound:chime']) {
      expect(parseCosmeticItemKey(key)).toBeNull();
      expect(getCatalogItem(key)).toBeUndefined();
    }
  });

  it('extracts only known equipped visual items and sounds', () => {
    expect(equippedItemKeys({ ...NEON_REVENANT, sound: 'chime', games: ['Game'], font: 'serif' })).toEqual([
      ...COSMETIC_SLOTS.map(slot => toCosmeticItemKey(slot, NEON_REVENANT[slot])), 'sound:chime',
    ]);
    expect(equippedItemKeys('{"avatar":"unknown","sound":"bell","cardFrom":"#abcdef"}')).toEqual(['sound:bell']);
    expect(equippedItemKeys(null)).toEqual([]);
    expect(equippedItemKeys('invalid JSON')).toEqual([]);
  });

  it('requires ownership only for restricted equipped items', () => {
    const outfit = { avatar: 'frost-star-ring', sound: 'bell', name: 'chromatic' };
    expect(unownedRestrictedItems(outfit, new Set())).toEqual([]);
    const override = (key: string) => key === 'name:chromatic' ? undefined : 'entitlement_only' as const;
    expect(unownedRestrictedItems(outfit, new Set(), override)).toEqual(['avatar:frost-star-ring', 'sound:bell']);
    expect(unownedRestrictedItems(outfit, new Set<string>(['sound:bell']), override)).toEqual(['avatar:frost-star-ring']);
    expect(unownedRestrictedItems(outfit, new Set(), () => 'free')).toEqual([]);
  });

  it('preserves the existing equipment wire format and merge behavior', () => {
    const previous = { ...NEON_REVENANT, sound: 'chime', cardFrom: '#abcdef', font: 'serif', games: ['Game'] };
    expect(readCosmetics(JSON.stringify(previous))).toEqual(previous);
    expect(readCosmetics({ ...previous, avatar: 'unknown' })).toEqual({ ...previous, avatar: undefined });
    const merged = mergeCosmetics(previous, { avatar: 'frost-star-ring', cardFrom: null });
    expect(merged).toEqual({ avatar: 'frost-star-ring', font: 'serif', games: ['Game'] });
    expect(readCosmetics(encodeCosmetics(merged))).toEqual(merged);
    expect(mergeCosmetics(previous, { games: [] })).toEqual({ ...previous, games: undefined });
    expect(cosmeticTheme('avatar', 'frost-star-ring')).toBe('midnight');
    expect(isPremiumCosmetic('avatar', 'frost-star-ring')).toBe(true);
    expect(isPremiumCosmetic('avatar', NEON_REVENANT.avatar)).toBe(false);
  });
});
