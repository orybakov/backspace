import { readWornSpaceTag, type WornSpaceTag } from './spaceTag.js';
/** Public equipment contains catalog identifiers, never URLs, markup or styles. */
export const NEON_REVENANT = Object.freeze({
  avatar: 'spectral-crown', effect: 'neon-storm', frame: 'revenant-chassis',
  plate: 'ghostline', name: 'chromatic',
} as const);
export type CosmeticSlot = keyof typeof NEON_REVENANT;
/** Premium collections use painted artwork: a full-card background, a transparent avatar frame, animated particles, an ornate card border and a colour theme. */
export const COSMETIC_COLLECTIONS = [
  { theme: 'midnight', title: 'MIDNIGHT FROST', premium: true, items: {
    avatar: 'frost-star-ring', effect: 'midnight-snow', frame: 'pine-garland', plate: 'frost-panorama', name: 'winter-gold',
  } },
  { theme: 'void', title: 'VOID SOVEREIGN', premium: true, items: {
    avatar: 'astral-diadem', effect: 'void-portal', frame: 'observatory', plate: 'event-horizon', name: 'holographic',
  } },
  { theme: 'inferno', title: 'INFERNO', premium: true, items: {
    avatar: 'phoenix-crest', effect: 'ember-drift', frame: 'forged-iron', plate: 'burning-sky', name: 'molten-core',
  } },
  { theme: 'obsidian', title: 'OBSIDIAN', premium: true, items: {
    avatar: 'kintsugi-star', effect: 'gold-dust', frame: 'art-deco', plate: 'obsidian-hall', name: 'gilded',
  } },
  { theme: 'lunar', title: 'LUNAR', premium: true, items: {
    avatar: 'crescent-wreath', effect: 'moon-mist', frame: 'silver-filigree', plate: 'moonlit-lake', name: 'moonlight',
  } },
  { theme: 'glitch', title: 'GLITCH', premium: true, items: {
    avatar: 'shard-halo', effect: 'data-rain', frame: 'holo-shard', plate: 'wire-city', name: 'rgb-split',
  } },
  { theme: 'bloodmoon', title: 'BLOOD MOON', premium: true, items: {
    avatar: 'kitsune-mask', effect: 'falling-maple', frame: 'lacquer-knot', plate: 'crimson-shrine', name: 'blood-ink',
  } },
  { theme: 'neon', title: 'NEON REVENANT', items: NEON_REVENANT },
  { theme: 'sakura', title: 'SAKURA.EXE', items: {
    avatar: 'circuit-blossom', effect: 'sakura-rain', frame: 'lacquer-garden', plate: 'petal-stream', name: 'blossom-gradient',
  } },
  { theme: 'frost', title: 'FROST TALE', items: {
    avatar: 'snow-diadem', effect: 'blizzard-veil', frame: 'ice-palace', plate: 'hoarfrost', name: 'frostbite',
  } },
  { theme: 'dragon', title: 'DRAGONFIRE', items: {
    avatar: 'dragon-horns', effect: 'ember-storm', frame: 'scale-armor', plate: 'molten-path', name: 'inferno',
  } },
  { theme: 'abyss', title: 'ABYSSAL TIDE', items: {
    avatar: 'coral-crown', effect: 'bioluminescence', frame: 'kraken-hull', plate: 'sunken-reef', name: 'tidal',
  } },
  { theme: 'pixel', title: 'PIXEL QUEST', items: {
    avatar: 'pixel-crown', effect: 'power-up', frame: 'cartridge', plate: 'level-one', name: 'arcade',
  } },
  { theme: 'clockwork', title: 'CLOCKWORK', items: {
    avatar: 'brass-goggles', effect: 'steam-vent', frame: 'gearwork', plate: 'copper-rail', name: 'brass-etched',
  } },
  { theme: 'aurora', title: 'AURORA BOREALIS', items: {
    avatar: 'polar-halo', effect: 'northern-veil', frame: 'glacier-rim', plate: 'tundra-night', name: 'aurora-shift',
  } },
  { theme: 'hollow', title: 'NIGHTMARE HOLLOW', items: {
    avatar: 'pumpkin-crown', effect: 'ghost-fog', frame: 'haunted-gate', plate: 'graveyard', name: 'witchfire',
  } },
  { theme: 'dynasty', title: 'GOLDEN DYNASTY', items: {
    avatar: 'pharaoh-nemes', effect: 'sandstorm', frame: 'temple-gold', plate: 'nile-dusk', name: 'hieroglyph',
  } },
  { theme: 'cosmocat', title: 'COSMO CAT', items: {
    avatar: 'astro-ears', effect: 'stardust-paws', frame: 'space-capsule', plate: 'milky-way', name: 'nebula-purr',
  } },
  { theme: 'grove', title: 'FOREST SPIRIT', items: {
    avatar: 'antler-wreath', effect: 'firefly-glow', frame: 'ancient-grove', plate: 'mossy-trail', name: 'verdant',
  } },
] as const;
type Collection = typeof COSMETIC_COLLECTIONS[number];
/** Built-in sounds others hear when this person joins a voice channel. Played from `/sounds/join_<id>.ogg`. */
export const JOIN_SOUNDS = ['chime', 'bell', 'pop', 'sparkle', 'arcade', 'harp', 'snow', 'warp'] as const;
export type JoinSound = typeof JOIN_SOUNDS[number];
export function isJoinSound(value: unknown): value is JoinSound {
  return typeof value === 'string' && (JOIN_SOUNDS as readonly string[]).includes(value);
}
/** Display-name typefaces, bundled under `/fonts/names/`. */
export const NAME_FONTS = ['default', 'rounded', 'serif', 'mono', 'display', 'hand', 'pixel', 'script'] as const;
export type NameFont = typeof NAME_FONTS[number];
/** Display-name treatments; a collection name item takes precedence. */
export const NAME_EFFECTS = ['none', 'gradient', 'shimmer', 'neon', 'glow'] as const;
export type NameEffect = typeof NAME_EFFECTS[number];
/** Card theme colours are plain lowercase #rrggbb; anything else is dropped. */
function isCardColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/.test(value);
}
function isNameFont(value: unknown): value is NameFont {
  return typeof value === 'string' && value !== 'default' && (NAME_FONTS as readonly string[]).includes(value);
}
function isNameEffect(value: unknown): value is NameEffect {
  return typeof value === 'string' && value !== 'none' && (NAME_EFFECTS as readonly string[]).includes(value);
}
export interface CardStyle { cardFrom?: string; cardTo?: string; font?: NameFont; nameFx?: NameEffect }
export const CARD_STYLE_KEYS = ['cardFrom', 'cardTo', 'font', 'nameFx'] as const;
const CARD_STYLE_CHECKS: Record<typeof CARD_STYLE_KEYS[number], (value: unknown) => boolean> = {
  cardFrom: isCardColor, cardTo: isCardColor, font: isNameFont, nameFx: isNameEffect,
};
/** Valid card-style fields only; defaults (`default`, `none`) are omitted. */
export function readCardStyle(raw: unknown): CardStyle {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const record = raw as Record<string, unknown>;
  return Object.fromEntries(CARD_STYLE_KEYS.filter(key => CARD_STYLE_CHECKS[key](record[key])).map(key => [key, record[key]])) as CardStyle;
}
export function sameCardStyle(a: unknown, b: unknown): boolean {
  const left = readCardStyle(a);
  const right = readCardStyle(b);
  return CARD_STYLE_KEYS.every(key => left[key] === right[key]);
}
export const GAME_COLLECTION_MAX = 10;
export const GAME_TITLE_MAX = 60;
export function isGameCollection(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= GAME_COLLECTION_MAX &&
    value.every(title => typeof title === 'string' && title.length > 0 && title.length <= GAME_TITLE_MAX &&
      title === title.trim() && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(title)) &&
    new Set(value.map(title => title.toLowerCase())).size === value.length;
}
export function readGameCollection(raw: unknown): string[] {
  return readCosmetics(raw)?.games ?? [];
}
export function sameGameCollection(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((title, index) => title === b[index]);
}
export interface GameApp { id: number; title: string }
export function isGameApp(value: unknown): value is GameApp {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { id, title } = value as Record<string, unknown>;
  return typeof id === 'number' && Number.isInteger(id) && id > 0 && id <= 0xffffffff && isGameCollection([title]);
}
export function isGameApps(value: unknown): value is GameApp[] {
  return Array.isArray(value) && value.length <= GAME_COLLECTION_MAX && value.every(isGameApp) &&
    isGameCollection(value.map(game => game.title)) && new Set(value.map(game => game.id)).size === value.length;
}
export function readGameApps(raw: unknown): GameApp[] {
  return readCosmetics(raw)?.gameApps ?? [];
}
export function sameGameApps(a: GameApp[], b: GameApp[]): boolean {
  return a.length === b.length && a.every(game => b.some(other => other.id === game.id && other.title === game.title));
}
export const SAFE_COSMETIC_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
export function isSafeCosmeticId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_COSMETIC_ID_PATTERN.test(value);
}

export type Cosmetics = { [K in CosmeticSlot]?: string } & { sound?: string; tag?: WornSpaceTag } & CardStyle & { games?: string[]; gameApps?: GameApp[] };
/**
 * What a client may send: card fields can be null to clear them. `tag` names
 * the space whose tag to wear (the server fills in the rest) or null to take it off.
 */
export type CosmeticsUpdate = Omit<Cosmetics, keyof CardStyle | 'tag'> & { [K in keyof CardStyle]?: CardStyle[K] | null } & { tag?: { spaceId: string } | WornSpaceTag | null };
export const COSMETIC_SLOTS = Object.keys(NEON_REVENANT) as CosmeticSlot[];

export type CatalogSlot = CosmeticSlot | 'sound';
export type CosmeticItemKey = `${CatalogSlot}:${string}`;
export type CatalogScope = 'user' | 'space';
export type CatalogRarity = 'standard' | 'rare' | 'epic' | 'collector' | 'legendary';
export type CatalogAvailability = 'free' | 'soft_currency' | 'entitlement_only' | 'archived';
export type CatalogLicenseKind = 'agpl_bundled' | 'open_third_party' | 'independent_pack';
export type CatalogPrice = { currency: string; amount: number };
export type CatalogPalette = { accent: string; gradientFrom: string; gradientTo: string; voiceRgb: string };
/** Data-only render tokens. Pack imports must validate their values before use. */
export interface CatalogItemRenderSpec {
  builtinCss?: boolean;
  assetUrl?: string;
  smallAssetUrl?: string;
  previewUrl?: string;
  backdropMode?: 'standard' | 'full_card';
  effectMode?: 'overlay' | 'particles';
  glowHex?: string;
  accentHex?: string;
  nameColorHex?: string;
  nameGradientStops?: string[];
  nameAnimated?: boolean;
  nameMonoFont?: boolean;
  ornamentInset?: string;
  ornamentInsetSmall?: string;
  ornamentFit?: number;
  borderSlice?: number;
  borderWidthPx?: number;
  driftSeconds?: number;
  driftDirection?: 'normal' | 'reverse';
  audioUrl?: string;
}
interface CatalogMetadata {
  scope?: CatalogScope;
  rarity?: CatalogRarity;
  prices?: readonly CatalogPrice[];
  summary?: string | null;
  i18n?: Record<string, { title?: string; summary?: string }>;
  palette?: CatalogPalette;
  heroAssetUrl?: string | null;
  renderSpec?: CatalogItemRenderSpec;
  licenseKind?: CatalogLicenseKind;
  copyright?: string | null;
  attribution?: string | null;
  licenseUrl?: string | null;
  updatedAt?: number;
}
export type CatalogTier = 'collector' | 'standard';
export type CatalogCollectionTheme = Collection['theme'];
export interface CatalogItemEntry extends CatalogMetadata {
  key: CosmeticItemKey;
  slot: CatalogSlot;
  id: string;
  collectionTheme: string | null;
  collectionTitle: string | null;
  title?: string | null;
  tier: CatalogTier;
  availability: CatalogAvailability;
}
export interface CatalogCollectionEntry extends CatalogMetadata {
  theme: string;
  title: string;
  tier: CatalogTier;
  availability: CatalogAvailability;
  bundleItemKeys: readonly CosmeticItemKey[];
  items: Record<CosmeticSlot, string>;
}
export type CatalogItem = CatalogItemEntry;
export interface CatalogCollection extends CatalogCollectionEntry {
  readonly itemKeys: readonly CosmeticItemKey[];
}

export function toCosmeticItemKey(slot: CatalogSlot, id: string): CosmeticItemKey {
  return `${slot}:${id}`;
}

export function getCatalogItem(key: string): CatalogItemEntry | undefined {
  return COSMETIC_CATALOG_BY_KEY.get(key as CosmeticItemKey);
}

export function parseCosmeticItemKey(key: string): { slot: CatalogSlot; id: string } | null {
  const item = getCatalogItem(key);
  return item ? { slot: item.slot, id: item.id } : null;
}

/** Collector is a presentation tier, not an ownership restriction. */
function collectionTier(collection: Collection): CatalogTier {
  return 'premium' in collection && collection.premium ? 'collector' : 'standard';
}
const visualCatalogItems = COSMETIC_COLLECTIONS.flatMap(collection => COSMETIC_SLOTS.map((slot): CatalogItem => ({
  key: toCosmeticItemKey(slot, collection.items[slot]),
  slot,
  id: collection.items[slot],
  collectionTheme: collection.theme,
  collectionTitle: collection.title,
  tier: collectionTier(collection),
  availability: 'free',
  scope: 'user',
  rarity: collectionTier(collection),
  prices: [],
  licenseKind: 'agpl_bundled',
  renderSpec: { builtinCss: true },
})));
export const COSMETIC_CATALOG_ITEMS: readonly CatalogItem[] = [
  ...visualCatalogItems,
  ...JOIN_SOUNDS.map((id): CatalogItem => ({
    key: toCosmeticItemKey('sound', id), slot: 'sound', id, collectionTheme: null, collectionTitle: null, tier: 'standard', availability: 'free',
    scope: 'user', rarity: 'standard', prices: [], licenseKind: 'agpl_bundled', renderSpec: { builtinCss: true },
  })),
];
export const COSMETIC_CATALOG_BY_KEY: ReadonlyMap<CosmeticItemKey, CatalogItem> = new Map(
  COSMETIC_CATALOG_ITEMS.map(item => [item.key, item]),
);
export const COSMETIC_CATALOG_COLLECTIONS: readonly CatalogCollection[] = COSMETIC_COLLECTIONS.map(collection => ({
  theme: collection.theme,
  title: collection.title,
  tier: collectionTier(collection),
  availability: 'free',
  scope: 'user',
  rarity: collectionTier(collection),
  prices: [],
  licenseKind: 'agpl_bundled',
  renderSpec: { builtinCss: true },
  items: { ...collection.items },
  bundleItemKeys: COSMETIC_SLOTS.map(slot => toCosmeticItemKey(slot, collection.items[slot])),
  itemKeys: COSMETIC_SLOTS.map(slot => toCosmeticItemKey(slot, collection.items[slot])),
}));

export type { ShopInventoryResponse, ShopClaimRequest, ShopEntitlementSource as CosmeticEntitlementSource, ShopInventoryGrant as CosmeticGrant } from './types.js';

/** Only catalog equipment counts; card styling, tags and games are not owned items. */
export function equippedItemKeys(cosmetics: unknown): CosmeticItemKey[] {
  const equipment = readCosmetics(cosmetics);
  if (!equipment) return [];
  const slots: readonly CatalogSlot[] = [...COSMETIC_SLOTS, 'sound'];
  return slots.flatMap(slot => {
    const id = equipment[slot];
    return id ? [toCosmeticItemKey(slot, id)] : [];
  });
}
export const equippedCosmeticItemKeys = equippedItemKeys;

/** Ownership checks apply to local writes, never to reading federated equipment. */
export function unownedRestrictedItems(
  cosmetics: unknown,
  ownedKeys: ReadonlySet<string>,
  availabilityOverride?: ((key: CosmeticItemKey) => CatalogAvailability | undefined) | ReadonlyMap<CosmeticItemKey, CatalogAvailability>,
): CosmeticItemKey[] {
  return equippedItemKeys(cosmetics).filter(key => {
    const item = getCatalogItem(key);
    const availability = (typeof availabilityOverride === 'function' ? availabilityOverride(key) : availabilityOverride?.get(key)) ?? item?.availability;
    return (availability === 'entitlement_only' || availability === 'soft_currency') && !ownedKeys.has(key);
  });
}

export function cosmeticTheme(slot: CosmeticSlot, id: unknown) {
  return COSMETIC_COLLECTIONS.find(collection => collection.items[slot] === id)?.theme;
}

export function isPremiumCosmetic(slot: CosmeticSlot, id: unknown) {
  return COSMETIC_COLLECTIONS.some(collection => 'premium' in collection && collection.items[slot] === id);
}

export function isCosmetics(value: unknown): value is Cosmetics {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, id]) => key === 'sound'
    ? isSafeCosmeticId(id)
    : key === 'games'
      ? isGameCollection(id)
    : key === 'gameApps'
      ? isGameApps(id)
    : key === 'tag'
      ? id === null || isTagRequest(id)
    : Object.hasOwn(CARD_STYLE_CHECKS, key)
      // null clears that card field (see mergeCosmetics).
      ? id === null || CARD_STYLE_CHECKS[key as keyof typeof CARD_STYLE_CHECKS](id)
      : Object.hasOwn(NEON_REVENANT, key) && isSafeCosmeticId(id));
}

function isTagRequest(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const spaceId = (value as Record<string, unknown>).spaceId;
  return typeof spaceId === 'string' && spaceId.length > 0 && spaceId.length <= 64;
}

/** Ignore malformed peer items independently, retaining safe IDs in known slots. */
export function readCosmetics(raw: unknown): Cosmetics | null {
  if (typeof raw === 'string') {
    if (raw.length > 4096) return null;
    try { raw = JSON.parse(raw); } catch { return null; }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const entries: [string, unknown][] = COSMETIC_SLOTS.filter(key => isSafeCosmeticId(record[key])).map(key => [key, record[key]]);
  if (isSafeCosmeticId(record.sound)) entries.push(['sound', record.sound]);
  const tag = readWornSpaceTag(record.tag);
  if (tag) entries.push(['tag', tag]);
  entries.push(...Object.entries(readCardStyle(record)));
  if (isGameCollection(record.games) && record.games.length) {
    entries.push(['games', record.games]);
    if (isGameApps(record.gameApps)) {
      const apps = record.gameApps.filter(game => (record.games as string[]).includes(game.title));
      if (apps.length) entries.push(['gameApps', apps.map(({ id, title }) => ({ id, title }))]);
    }
  }
  return entries.length ? Object.fromEntries(entries) as Cosmetics : null;
}

/**
 * Apply a saved cosmetics update. Collection items and the join sound are
 * replaced as sent; card-style fields are merged per key (null clears), so
 * clients that predate them, or panels that only manage collection items,
 * never wipe the card.
 */
export function mergeCosmetics(previous: unknown, update: unknown): Cosmetics | null {
  const record = update && typeof update === 'object' && !Array.isArray(update) ? update as Record<string, unknown> : {};
  const card: Record<string, unknown> = { ...readCardStyle(readCosmetics(previous)) };
  for (const key of CARD_STYLE_KEYS) if (Object.hasOwn(record, key)) card[key] = record[key];
  const metadataOnly = Object.keys(record).length > 0 && Object.keys(record).every(key => key === 'tag' || key === 'games' || key === 'gameApps');
  const items = Object.fromEntries(Object.entries(readCosmetics(metadataOnly ? previous : update) ?? {}).filter(([key]) => key !== 'tag' && key !== 'games' && key !== 'gameApps' && !(CARD_STYLE_KEYS as readonly string[]).includes(key)));
  // The worn tag is kept unless the update names one (a full snapshot) or clears it with null.
  const tag = Object.hasOwn(record, 'tag') ? readWornSpaceTag(record.tag) : readCosmetics(previous)?.tag;
  // Omission (including legacy null outfit resets) never clears the public game list.
  const games = Object.hasOwn(record, 'games') ? record.games : readGameCollection(previous);
  const gameApps = Object.hasOwn(record, 'gameApps') ? record.gameApps : readGameApps(previous);
  return readCosmetics({ ...items, ...card, games, gameApps, ...(tag ? { tag } : {}) });
}

export function encodeCosmetics(value: Cosmetics | null): string | null {
  const equipment = readCosmetics(value);
  return equipment ? JSON.stringify(equipment) : null;
}
