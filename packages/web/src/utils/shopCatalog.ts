import {
  COSMETIC_COLLECTIONS, COSMETIC_CATALOG_ITEMS, COSMETIC_CATALOG_COLLECTIONS, COSMETIC_CATALOG_BY_KEY,
  COSMETIC_SLOTS, JOIN_SOUNDS, toCosmeticItemKey, equippedItemKeys, readCosmetics,
  isSafeCosmeticId, isCosmeticAssetUrl, type CatalogSlot, type CosmeticSlot, type CatalogItem, type CatalogItemEntry, type CatalogCollectionEntry, type CosmeticsUpdate,
} from '@backspace/shared';
import type { TFunction } from 'i18next';
import { useShopStore } from '../stores/shopStore';

export {
  COSMETIC_COLLECTIONS, COSMETIC_CATALOG_ITEMS, COSMETIC_CATALOG_COLLECTIONS,
  COSMETIC_SLOTS, JOIN_SOUNDS, toCosmeticItemKey, equippedItemKeys, readCosmetics,
};

export type ShopCategoryFilter = 'all' | CosmeticSlot | 'sound';

type CollectionPalette = { accent: string; gradient: string; voiceRgb?: string };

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

export function resolveCatalogItem(slot: CatalogSlot, id: unknown): CatalogItemEntry | undefined {
  if (!isSafeCosmeticId(id)) return undefined;
  const key = toCosmeticItemKey(slot, id);
  const { items, archivedItems } = useShopStore.getState();
  return items.find(item => item.key === key && item.scope !== 'space')
    ?? archivedItems.find(item => item.key === key && item.scope !== 'space')
    ?? COSMETIC_CATALOG_ITEMS.find(item => item.key === key);
}

export function resolveCosmeticTheme(slot: CosmeticSlot, id: unknown): string | undefined {
  const theme = resolveCatalogItem(slot, id)?.collectionTheme;
  return isSafeCosmeticId(theme) ? theme : undefined;
}

/** Render identity is distinct from collection membership (used for voice/palette). */
export function cosmeticRenderIdentity(item: CatalogItemEntry | undefined): string | undefined {
  if (!item || item.scope === 'space' || !COSMETIC_SLOTS.some(slot => slot === item.slot)
    || !isSafeCosmeticId(item.id) || item.key !== toCosmeticItemKey(item.slot, item.id)) return undefined;
  const builtin = COSMETIC_CATALOG_BY_KEY.get(item.key);
  if (builtin || item.renderSpec?.builtinCss) {
    const theme = builtin?.collectionTheme ?? item.collectionTheme;
    return isSafeCosmeticId(theme) ? theme : undefined;
  }
  // ':' cannot occur in a collection theme. The CSS uses quoted attribute selectors.
  return `item:${item.id}`;
}

export function resolveCosmeticRenderIdentity(slot: CosmeticSlot, id: unknown): string | undefined {
  return cosmeticRenderIdentity(resolveCatalogItem(slot, id));
}

export function resolveIsCollector(slot: CatalogSlot, id: unknown): boolean {
  const item = resolveCatalogItem(slot, id);
  return item?.tier === 'collector' || item?.rarity === 'collector' || item?.rarity === 'legendary'
    || item?.renderSpec?.backdropMode === 'full_card' || item?.renderSpec?.effectMode === 'particles';
}

export function resolveCollectionPalette(theme: string | null | undefined): CollectionPalette | undefined {
  if (!isSafeCosmeticId(theme)) return undefined;
  const { collections, archivedCollections } = useShopStore.getState();
  const tokens = (collections.find(collection => collection.theme === theme && collection.scope !== 'space')
    ?? archivedCollections.find(collection => collection.theme === theme && collection.scope !== 'space'))?.palette;
  const hex = /^#[0-9a-f]{6}$/i;
  if (tokens && hex.test(tokens.accent) && hex.test(tokens.gradientFrom) && hex.test(tokens.gradientTo)) {
    return {
      ...palette(tokens.accent, tokens.gradientFrom, tokens.gradientTo),
      ...(/^\d{1,3} \d{1,3} \d{1,3}$/.test(tokens.voiceRgb) && tokens.voiceRgb.split(' ').every(n => Number(n) <= 255) ? { voiceRgb: tokens.voiceRgb } : {}),
    };
  }
  return Object.hasOwn(COLLECTION_PALETTES, theme) ? COLLECTION_PALETTES[theme as keyof typeof COLLECTION_PALETTES] : undefined;
}

export function formatCatalogItemDisplayTitle(item: Pick<CatalogItemEntry, 'id' | 'slot' | 'title' | 'i18n' | 'renderSpec'>, t: TFunction<'settings'>, lang?: string): string {
  if (item.slot === 'sound' && (item.renderSpec?.builtinCss || (!item.renderSpec && JOIN_SOUNDS.some(id => id === item.id)))) {
    return t(`collectibles.joinSound.${item.id}`, { defaultValue: formatCatalogItemTitle(item.id) });
  }
  return (lang && (item.i18n?.[lang]?.title || item.i18n?.[lang.split('-')[0] ?? '']?.title)) || item.title || formatCatalogItemTitle(item.id);
}

export function isCatalogImageUrl(url: unknown): url is string {
  return isCosmeticAssetUrl(url, 'image');
}

export function resolveJoinSoundUrl(soundId: unknown): string {
  const item = resolveCatalogItem('sound', soundId);
  if (isCosmeticAssetUrl(item?.renderSpec?.audioUrl, 'audio')) return item.renderSpec.audioUrl;
  if (item && JOIN_SOUNDS.some(id => id === item.id)) return `/sounds/join_${item.id}.ogg`;
  return '/sounds/user_join.ogg';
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
    (!search || [item.id, formatCatalogItemTitle(item.id), item.title, ...Object.values(item.i18n ?? {}).map(entry => entry.title), item.collectionTitle, item.collectionTheme, item.slot]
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
