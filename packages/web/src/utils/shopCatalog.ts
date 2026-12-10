import {
  COSMETIC_COLLECTIONS, COSMETIC_CATALOG_ITEMS, COSMETIC_CATALOG_COLLECTIONS,
  COSMETIC_SLOTS, JOIN_SOUNDS, toCosmeticItemKey, equippedItemKeys, readCosmetics,
  type CatalogSlot, type CosmeticSlot, type CatalogItem, type CatalogCollectionEntry, type CosmeticsUpdate,
} from '@backspace/shared';

export {
  COSMETIC_COLLECTIONS, COSMETIC_CATALOG_ITEMS, COSMETIC_CATALOG_COLLECTIONS,
  COSMETIC_SLOTS, JOIN_SOUNDS, toCosmeticItemKey, equippedItemKeys, readCosmetics,
};

export type ShopCategoryFilter = 'all' | CosmeticSlot | 'sound';

type CollectionPalette = { accent: string; gradient: string };

function palette(accent: string, from: string, to: string): CollectionPalette {
  return { accent, gradient: `linear-gradient(135deg, ${from}, ${to})` };
}

export const COLLECTION_PALETTES = {
  midnight: palette('#b9e8ff', '#101d40', '#325778'),
  void: palette('#c49aff', '#180e38', '#54318b'),
  inferno: palette('#ffad55', '#39120e', '#a53a19'),
  obsidian: palette('#ecc678', '#171717', '#594529'),
  lunar: palette('#d6dcff', '#20253d', '#59678a'),
  glitch: palette('#54f5e4', '#102539', '#642b78'),
  bloodmoon: palette('#ff797e', '#32111c', '#801e36'),
  neon: palette('#f46cff', '#201139', '#174c70'),
  sakura: palette('#ffadd9', '#401936', '#85476d'),
  frost: palette('#8eeeff', '#163a59', '#397da0'),
  dragon: palette('#ff9857', '#35190d', '#883d16'),
  abyss: palette('#55e5cb', '#092b38', '#176363'),
  pixel: palette('#b1f66b', '#25204c', '#466340'),
  clockwork: palette('#e2b47a', '#33241a', '#85603c'),
  aurora: palette('#77f5c5', '#182b48', '#355b79'),
  hollow: palette('#ffae60', '#23152f', '#5b3148'),
  dynasty: palette('#ffda80', '#382819', '#88703c'),
  cosmocat: palette('#c3a7ff', '#24204d', '#4e518f'),
  grove: palette('#a6df7b', '#1b3225', '#46623b'),
} satisfies Record<typeof COSMETIC_COLLECTIONS[number]['theme'], CollectionPalette>;

export function formatCatalogItemTitle(id: string): string {
  return id.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

interface CatalogFilters {
  items: readonly CatalogItem[];
  category: ShopCategoryFilter;
  collectionTheme?: string | null;
  query: string;
  ownedSet: ReadonlySet<string>;
  onlyOwned: boolean;
}

export function filterCatalogItems({ items, category, collectionTheme, query, ownedSet, onlyOwned }: CatalogFilters): CatalogItem[] {
  const search = query.trim().toLowerCase();
  return items.filter(item =>
    (category === 'all' || item.slot === category) &&
    (!collectionTheme || collectionTheme === 'all' || item.collectionTheme === collectionTheme) &&
    (!onlyOwned || ownedSet.has(item.key)) &&
    (!search || [item.id, formatCatalogItemTitle(item.id), item.collectionTitle, item.collectionTheme, item.slot]
      .some(value => value?.toLowerCase().includes(search))),
  );
}

export function collectionOwnedCount(collection: CatalogCollectionEntry, ownedSet: ReadonlySet<string>): number {
  return collection.bundleItemKeys.filter(key => ownedSet.has(key)).length;
}

export function isCollectionFullyOwned(collection: CatalogCollectionEntry, ownedSet: ReadonlySet<string>): boolean {
  return collectionOwnedCount(collection, ownedSet) === collection.bundleItemKeys.length;
}

/**
 * Build a cosmetics PATCH payload from the current outfit and a partial slot patch.
 * Keeps metadata (`tag`, `games`, `gameApps`, `cardFrom`/`cardTo`/`font`/`nameFx`),
 * while preventing `mergeCosmetics()` on the server from treating an equipment-clear
 * that leaves only `tag`/`games` as a metadata-only update.
 */
export function buildCosmeticEquipmentPatch(
  currentCosmetics: unknown,
  patch: Partial<Record<CatalogSlot, string | null>>,
): CosmeticsUpdate | null {
  const current = readCosmetics(currentCosmetics);
  const next = readCosmetics({ ...current, ...patch });
  if (!next) return null;
  const metadataOnly = Object.keys(next).every(
    key => key === 'tag' || key === 'games' || key === 'gameApps',
  );
  return metadataOnly ? { ...next, cardFrom: null } : next;
}
