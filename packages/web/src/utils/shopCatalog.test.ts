import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type CatalogItemEntry, type CatalogCollectionEntry } from '@backspace/shared';
import type { TFunction } from 'i18next';
import { useShopStore } from '../stores/shopStore';
import {
  COLLECTION_PALETTES, COSMETIC_CATALOG_COLLECTIONS, COSMETIC_CATALOG_ITEMS,
  resolveCatalogItem, resolveCosmeticTheme, resolveIsCollector, resolveCollectionPalette,
  formatCatalogItemDisplayTitle, resolveJoinSoundUrl, filterCatalogItems,
} from './shopCatalog';

const item: CatalogItemEntry = {
  key: 'avatar:aurora-crown', slot: 'avatar', id: 'aurora-crown', collectionTheme: 'new-aurora',
  collectionTitle: 'New Aurora', title: 'Aurora Crown', tier: 'standard', availability: 'free',
  i18n: { de: { title: 'Polarlichtkrone' }, 'de-AT': { title: 'Krone' } },
};
const collection: CatalogCollectionEntry = {
  ...COSMETIC_CATALOG_COLLECTIONS[0]!, theme: 'new-aurora', title: 'New Aurora',
  palette: { accent: '#abcdef', gradientFrom: '#112233', gradientTo: '#445566', voiceRgb: '171 205 239' },
};

beforeEach(() => useShopStore.getState().reset());

describe('catalog resolution', () => {
  it('resolves downloaded slot-specific items and falls back to bundled items', () => {
    useShopStore.setState({ items: [item] });
    expect(resolveCatalogItem('avatar', item.id)).toBe(item);
    expect(resolveCosmeticTheme('avatar', item.id)).toBe('new-aurora');
    expect(resolveCatalogItem('frame', item.id)).toBeUndefined();
    expect(resolveCatalogItem('avatar', 'spectral-crown')).toBe(COSMETIC_CATALOG_ITEMS.find(i => i.id === 'spectral-crown'));
    expect(resolveCosmeticTheme('avatar', '../bad')).toBeUndefined();
    expect(resolveIsCollector('avatar', 'frost-star-ring')).toBe(true);
    expect(resolveIsCollector('avatar', 'spectral-crown')).toBe(false);
  });

  it.each<Partial<CatalogItemEntry>>([
    { tier: 'collector' }, { rarity: 'collector' }, { rarity: 'legendary' },
    { renderSpec: { backdropMode: 'full_card' } }, { renderSpec: { effectMode: 'particles' } },
  ])('recognizes collector presentation from %j', metadata => {
    useShopStore.setState({ items: [{ ...item, ...metadata }] });
    expect(resolveIsCollector('avatar', item.id)).toBe(true);
  });

  it('uses a downloaded palette and falls back to a bundled palette or no palette', () => {
    useShopStore.setState({ collections: [collection] });
    expect(resolveCollectionPalette(collection.theme)).toEqual({ accent: '#abcdef', gradient: 'linear-gradient(135deg, #112233, #445566)', voiceRgb: '171 205 239' });
    expect(resolveCollectionPalette('neon')).toEqual(COLLECTION_PALETTES.neon);
    expect(resolveCollectionPalette('unknown')).toBeUndefined();
  });

  it('resolves archived items, palettes and sounds after active entries but before builtin fallback', () => {
    const archived: CatalogItemEntry = { ...item, availability: 'archived', rarity: 'legendary' };
    const audioUrl = `/api/shop/assets/${'a'.repeat(64)}.ogg`;
    const sound: CatalogItemEntry = { ...archived, key: 'sound:retired-tone', id: 'retired-tone', slot: 'sound', renderSpec: { audioUrl } };
    useShopStore.setState({ items: [], collections: [], archivedItems: [archived, sound], archivedCollections: [collection] });
    expect(resolveCatalogItem('avatar', item.id)).toBe(archived);
    expect(resolveCosmeticTheme('avatar', item.id)).toBe(collection.theme);
    expect(resolveIsCollector('avatar', item.id)).toBe(true);
    expect(resolveCollectionPalette(collection.theme)?.accent).toBe('#abcdef');
    expect(resolveJoinSoundUrl(sound.id)).toBe(audioUrl);
    expect(resolveJoinSoundUrl('chime')).toBe('/sounds/join_chime.ogg');
    useShopStore.setState({ items: [item], collections: [{ ...collection, palette: { ...collection.palette!, accent: '#ffffff' } }] });
    expect(resolveCatalogItem('avatar', item.id)).toBe(item);
    expect(resolveIsCollector('avatar', item.id)).toBe(false);
    expect(resolveCollectionPalette(collection.theme)?.accent).toBe('#ffffff');
  });

  it('uses localized dynamic titles, then default titles, while translating builtin sounds', () => {
    const t = vi.fn(() => 'Translated sound') as unknown as TFunction<'settings'>;
    expect(formatCatalogItemDisplayTitle(item, t, 'de-AT')).toBe('Krone');
    expect(formatCatalogItemDisplayTitle(item, t, 'de-DE')).toBe('Polarlichtkrone');
    expect(formatCatalogItemDisplayTitle(item, t, 'en')).toBe('Aurora Crown');
    expect(formatCatalogItemDisplayTitle({ ...item, title: null }, t)).toBe('Aurora Crown');
    expect(t).not.toHaveBeenCalled();
    expect(formatCatalogItemDisplayTitle(resolveCatalogItem('sound', 'chime')!, t)).toBe('Translated sound');
    expect(t).toHaveBeenCalledWith('collectibles.joinSound.chime', { defaultValue: 'Chime' });
  });

  it('resolves imported and bundled sound URLs, using the default for unknown or missing dynamic audio', () => {
    const audioUrl = `/api/shop/assets/${'a'.repeat(64)}.ogg`;
    const sound: CatalogItemEntry = { ...item, key: 'sound:aurora-tone', id: 'aurora-tone', slot: 'sound', renderSpec: { audioUrl } };
    useShopStore.setState({ items: [sound] });
    expect(resolveJoinSoundUrl(sound.id)).toBe(audioUrl);
    expect(resolveJoinSoundUrl('chime')).toBe('/sounds/join_chime.ogg');
    expect(resolveJoinSoundUrl('unknown')).toBe('/sounds/user_join.ogg');
    expect(resolveJoinSoundUrl(undefined)).toBe('/sounds/user_join.ogg');
    useShopStore.setState({ items: [{ ...sound, renderSpec: {} }] });
    expect(resolveJoinSoundUrl(sound.id)).toBe('/sounds/user_join.ogg');
  });

  it('includes dynamic titles and localized titles in search', () => {
    const filters = { items: [item], category: 'all' as const, ownedSet: new Set<string>(), onlyOwned: false };
    expect(filterCatalogItems({ ...filters, query: 'Polarlichtkrone' })).toEqual([item]);
  });
});
