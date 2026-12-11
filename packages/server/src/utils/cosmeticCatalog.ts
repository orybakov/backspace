import { createHash } from 'node:crypto';
import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import {
  COSMETIC_COLLECTIONS, COSMETIC_CATALOG_ITEMS, COSMETIC_SLOTS, isSafeCosmeticId,
  toCosmeticItemKey, type CatalogPalette, type CatalogScope, type CatalogSlot,
  type CatalogItemEntry, type CatalogCollectionEntry, type CatalogAvailability,
  type CosmeticItemKey, type CosmeticSlot, type ShopCatalogResponse,
} from '@backspace/shared';
import { getDb, type DBHandle } from '../db/index.js';
import { cosmeticAssets, cosmeticCollections, cosmeticItems } from '../db/schema.js';
import {
  CosmeticAssetValidationError, defaultCosmeticAssetStore, LocalCosmeticAssetStore, validateCosmeticAsset,
  type CosmeticAsset, type CosmeticAssetKind, type CosmeticAssetStore,
} from './cosmeticAssets.js';

const palette = (accent: string, gradientFrom: string, gradientTo: string, voiceRgb: string): CatalogPalette => ({ accent, gradientFrom, gradientTo, voiceRgb });
// Keep these in sync with the bundled artwork (shopCatalog.ts / voiceFlair.css).
export const BUILTIN_COLLECTION_PALETTES = {
  midnight: palette('#b9e8ff', '#101d40', '#325778', '150 200 255'),
  void: palette('#c49aff', '#180e38', '#54318b', '168 120 255'),
  inferno: palette('#ffad55', '#39120e', '#a53a19', '255 128 56'),
  obsidian: palette('#ecc678', '#171717', '#594529', '232 192 96'),
  lunar: palette('#d6dcff', '#20253d', '#59678a', '206 216 240'),
  glitch: palette('#54f5e4', '#102539', '#642b78', '0 240 220'),
  bloodmoon: palette('#ff797e', '#32111c', '#801e36', '236 64 72'),
  neon: palette('#f46cff', '#201139', '#174c70', '255 64 200'),
  sakura: palette('#ffadd9', '#401936', '#85476d', '255 150 200'),
  frost: palette('#8eeeff', '#163a59', '#397da0', '120 220 255'),
  dragon: palette('#ff9857', '#35190d', '#883d16', '255 96 40'),
  abyss: palette('#55e5cb', '#092b38', '#176363', '40 180 220'),
  pixel: palette('#b1f66b', '#25204c', '#466340', '120 230 90'),
  clockwork: palette('#e2b47a', '#33241a', '#85603c', '210 160 90'),
  aurora: palette('#77f5c5', '#182b48', '#355b79', '110 240 180'),
  hollow: palette('#ffae60', '#23152f', '#5b3148', '255 140 40'),
  dynasty: palette('#ffda80', '#382819', '#88703c', '245 200 80'),
  cosmocat: palette('#c3a7ff', '#24204d', '#4e518f', '190 140 255'),
  grove: palette('#a6df7b', '#1b3225', '#46623b', '140 210 110'),
} satisfies Record<typeof COSMETIC_COLLECTIONS[number]['theme'], CatalogPalette>;

type CollectionRow = typeof cosmeticCollections.$inferSelect;
type ItemRow = typeof cosmeticItems.$inferSelect;
type Metadata = Omit<CollectionRow, 'theme' | 'title' | 'createdAt' | 'updatedAt'>;
type CollectionData = Omit<CollectionRow, 'createdAt' | 'updatedAt'>;
type ItemData = Omit<ItemRow, 'createdAt' | 'updatedAt'>;

const defaults: Metadata = {
  scope: 'user', rarity: 'standard', availability: 'free', pricesJson: '[]', summary: null,
  i18nJson: '{}', paletteJson: null, heroAssetUrl: null, renderSpecJson: '{}',
  licenseKind: 'agpl_bundled', copyright: null, attribution: null, licenseUrl: null, isBuiltin: 0,
};
const builtin = { ...defaults, isBuiltin: 1, renderSpecJson: '{"builtinCss":true}' };
function changed<T extends object>(previous: T, data: Partial<T>): boolean {
  return (Object.keys(data) as (keyof T)[]).some(key => previous[key] !== data[key]);
}
function putCollection(db: DBHandle, data: CollectionData, now: number) {
  const old = db.select().from(cosmeticCollections).where(eq(cosmeticCollections.theme, data.theme)).get();
  if (!old) db.insert(cosmeticCollections).values({ ...data, createdAt: now, updatedAt: now }).run();
  else if (changed(old, data)) db.update(cosmeticCollections).set({ ...data, updatedAt: Math.max(now, old.updatedAt + 1) }).where(eq(cosmeticCollections.theme, data.theme)).run();
}
function putItem(db: DBHandle, data: ItemData, now: number) {
  const old = db.select().from(cosmeticItems).where(eq(cosmeticItems.key, data.key)).get();
  if (!old) db.insert(cosmeticItems).values({ ...data, createdAt: now, updatedAt: now }).run();
  else if (changed(old, data)) db.update(cosmeticItems).set({ ...data, updatedAt: Math.max(now, old.updatedAt + 1) }).where(eq(cosmeticItems.key, data.key)).run();
}

export function seedBuiltinCosmeticCatalog(db: DBHandle = getDb()): void {
  db.transaction(tx => {
    const now = Date.now();
    for (const collection of COSMETIC_COLLECTIONS) {
      putCollection(tx, { ...builtin, theme: collection.theme, title: collection.title,
        rarity: 'premium' in collection && collection.premium ? 'collector' : 'standard',
        paletteJson: JSON.stringify(BUILTIN_COLLECTION_PALETTES[collection.theme]) }, now);
    }
    for (const item of COSMETIC_CATALOG_ITEMS) {
      putItem(tx, { ...builtin, key: item.key, slot: item.slot, id: item.id,
        collectionTheme: item.collectionTheme, title: item.id.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' '), rarity: item.tier }, now);
    }
    // Also repair any older builtin rows no longer listed in the bundled manifest.
    tx.update(cosmeticCollections).set({ availability: 'free', updatedAt: now }).where(and(eq(cosmeticCollections.isBuiltin, 1), ne(cosmeticCollections.availability, 'free'))).run();
    tx.update(cosmeticItems).set({ availability: 'free', updatedAt: now }).where(and(eq(cosmeticItems.isBuiltin, 1), ne(cosmeticItems.availability, 'free'))).run();
  });
}

export function ensureCatalogSeeded(db: DBHandle = getDb()): void {
  if (!db.select({ key: cosmeticItems.key }).from(cosmeticItems).where(eq(cosmeticItems.isBuiltin, 1)).limit(1).get()) seedBuiltinCosmeticCatalog(db);
}

function metadata(row: CollectionRow | ItemRow) {
  return {
    scope: row.scope, rarity: row.rarity, tier: row.rarity === 'collector' ? 'collector' as const : 'standard' as const,
    availability: row.availability, prices: JSON.parse(row.pricesJson), summary: row.summary,
    i18n: JSON.parse(row.i18nJson), ...(row.paletteJson ? { palette: JSON.parse(row.paletteJson) } : {}),
    heroAssetUrl: row.heroAssetUrl, renderSpec: JSON.parse(row.renderSpecJson), licenseKind: row.licenseKind,
    copyright: row.copyright, attribution: row.attribution, licenseUrl: row.licenseUrl, updatedAt: row.updatedAt,
  };
}
function effectiveAvailability(item: CatalogAvailability, collection: CatalogAvailability | null | undefined): CatalogAvailability {
  return collection === 'archived' ? 'archived' : item;
}
function itemEntry(row: ItemRow, collection?: CollectionRow): CatalogItemEntry {
  return { key: row.key as CosmeticItemKey, slot: row.slot, id: row.id, collectionTheme: row.collectionTheme,
    collectionTitle: collection?.title ?? null, title: row.title, ...metadata(row),
    availability: effectiveAvailability(row.availability, collection?.availability) };
}
export function getCatalogItemRecord(key: string, db: DBHandle = getDb()): ItemRow | undefined {
  ensureCatalogSeeded(db);
  const record = db.select({ item: cosmeticItems, collectionAvailability: cosmeticCollections.availability })
    .from(cosmeticItems).leftJoin(cosmeticCollections, eq(cosmeticItems.collectionTheme, cosmeticCollections.theme))
    .where(eq(cosmeticItems.key, key)).get();
  if (!record) return undefined;
  return { ...record.item, availability: effectiveAvailability(record.item.availability, record.collectionAvailability) };
}
export function getCatalogItemByKey(key: string, db: DBHandle = getDb()): CatalogItemEntry | undefined {
  const row = getCatalogItemRecord(key, db);
  if (!row) return undefined;
  const collection = row.collectionTheme ? db.select().from(cosmeticCollections).where(eq(cosmeticCollections.theme, row.collectionTheme)).get() : undefined;
  return itemEntry(row, collection);
}
export function buildAvailabilityMap(keys: readonly CosmeticItemKey[], db: DBHandle = getDb()): Map<CosmeticItemKey, CatalogAvailability> {
  ensureCatalogSeeded(db);
  if (!keys.length) return new Map();
  return new Map(db.select({ key: cosmeticItems.key, availability: cosmeticItems.availability, collectionAvailability: cosmeticCollections.availability })
    .from(cosmeticItems).leftJoin(cosmeticCollections, eq(cosmeticItems.collectionTheme, cosmeticCollections.theme))
    .where(inArray(cosmeticItems.key, [...keys])).all()
    .map(row => [row.key as CosmeticItemKey, effectiveAvailability(row.availability, row.collectionAvailability)]));
}
export function listCatalogForScope(scope: CatalogScope = 'user', db: DBHandle = getDb()): ShopCatalogResponse {
  return db.transaction(tx => {
    ensureCatalogSeeded(tx);
    const rows = tx.select().from(cosmeticCollections).where(eq(cosmeticCollections.scope, scope)).orderBy(asc(cosmeticCollections.theme)).all();
    const collectionsByTheme = new Map(rows.map(row => [row.theme, row]));
    const allItems = tx.select().from(cosmeticItems).where(eq(cosmeticItems.scope, scope))
      .orderBy(asc(cosmeticItems.key)).all().map(row => itemEntry(row, collectionsByTheme.get(row.collectionTheme ?? '')));
    const items = allItems.filter(item => item.availability !== 'archived');
    const archivedItems = allItems.filter(item => item.availability === 'archived');
    const archivedThemes = new Set(archivedItems.map(item => item.collectionTheme));
    const collectionEntry = (row: CollectionRow, candidates: CatalogItemEntry[]): CatalogCollectionEntry => {
      const members = candidates.filter(item => item.collectionTheme === row.theme);
      return { theme: row.theme, title: row.title, ...metadata(row), bundleItemKeys: members.map(item => item.key),
        items: Object.fromEntries(members.filter(item => item.slot !== 'sound').map(item => [item.slot, item.id])) as Record<CosmeticSlot, string> };
    };
    const collections = rows.filter(row => row.availability !== 'archived').map(row => collectionEntry(row, items));
    // Archived metadata is for rendering/inventory, never for storefront bundles.
    const archivedCollections = rows.filter(row => row.availability === 'archived' || archivedThemes.has(row.theme))
      .map(row => collectionEntry(row, archivedItems));
    const catalog = { collections, items, archivedCollections, archivedItems };
    const updatedAt = Math.max(0, ...[...collections, ...items, ...archivedCollections, ...archivedItems].map(row => row.updatedAt!));
    const version = createHash('sha256').update(JSON.stringify(catalog)).digest('hex').slice(0, 16);
    return { version, updatedAt, scope, ...catalog };
  });
}

// Pack schema: reject unknown properties rather than silently accepting executable or URL fields.
function invalid(message: string): never { throw new CosmeticAssetValidationError(message); }
function object(value: unknown, keys?: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) invalid('Expected a pack object');
  const record = value as Record<string, unknown>;
  if (keys && Object.keys(record).some(key => !keys.includes(key))) invalid('Unknown pack property');
  return record;
}
function array(value: unknown, max = 1000): unknown[] {
  if (!Array.isArray(value) || value.length > max) invalid('Invalid pack array');
  return value;
}
function text(value: unknown, max = 4096): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[<>\p{Cc}]/u.test(value)) invalid('Invalid pack text');
  return value;
}
function optionalText(value: unknown): string | null { return value == null ? null : text(value); }
function choice<const T extends string>(value: unknown, values: readonly T[]): T {
  if (typeof value !== 'string' || !values.includes(value as T)) invalid('Invalid pack enum');
  return value as T;
}
function id(value: unknown): string { if (!isSafeCosmeticId(value)) invalid('Invalid cosmetic ID'); return value; }
function hex(value: unknown): string {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) invalid('Invalid hex colour');
  return value;
}
function range(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) invalid('Invalid render number');
  return value;
}
function parsePalette(value: unknown): CatalogPalette {
  const p = object(value, ['accent', 'gradientFrom', 'gradientTo', 'voiceRgb']);
  if (typeof p.voiceRgb !== 'string' || !/^\d{1,3} \d{1,3} \d{1,3}$/.test(p.voiceRgb) || p.voiceRgb.split(' ').some(v => Number(v) > 255)) invalid('Invalid voiceRgb');
  return palette(hex(p.accent), hex(p.gradientFrom), hex(p.gradientTo), p.voiceRgb);
}
function license(value: unknown) {
  const l = object(value, ['kind', 'copyright', 'attribution', 'licenseUrl', 'note', 'licenseNote']);
  // Bundled licensing is reserved for the authoritative built-in seed.
  const licenseKind = choice(l.kind, ['independent_pack', 'open_third_party']);
  const copyright = optionalText(l.copyright);
  let attribution = optionalText(l.attribution);
  const licenseUrl = optionalText(l.licenseUrl);
  const note = optionalText(l.licenseNote ?? l.note);
  if (licenseUrl) {
    try {
      const url = new URL(licenseUrl);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) invalid('Invalid license URL');
    } catch { invalid('Invalid license URL'); }
  }
  if (licenseKind === 'independent_pack' && (!(copyright || attribution) || !(licenseUrl || note))) invalid('Independent packs require attribution and a license');
  if (licenseKind === 'open_third_party' && !(copyright || attribution || licenseUrl)) invalid('Open third-party packs require copyright, attribution or a license URL');
  if (note) attribution = [attribution, note].filter(Boolean).join(' — ');
  return { licenseKind, copyright, attribution, licenseUrl };
}
const metadataKeys = ['title', 'scope', 'rarity', 'availability', 'tier', 'prices', 'summary', 'i18n'];
function parseMetadata(row: Record<string, unknown>): Metadata {
  const tier = row.tier === undefined ? undefined : choice(row.tier, ['standard', 'collector']);
  const rarity = row.rarity === undefined ? tier ?? 'standard' : choice(row.rarity, ['standard', 'rare', 'epic', 'collector', 'legendary']);
  // Tier is the legacy presentation of rarity; the DB stores rarity only.
  if (tier !== undefined && (rarity === 'collector' ? 'collector' : 'standard') !== tier) invalid('Conflicting tier and rarity');
  const prices = row.prices === undefined ? [] : array(row.prices, 100).map(raw => {
    const p = object(raw, ['currency', 'amount']);
    if (typeof p.currency !== 'string' || !/^[a-z0-9_]{1,24}$/.test(p.currency) || typeof p.amount !== 'number' || !Number.isSafeInteger(p.amount) || p.amount < 0) invalid('Invalid cosmetic price');
    return { currency: p.currency, amount: p.amount };
  });
  const i18n = row.i18n === undefined ? {} : object(row.i18n);
  const translations = Object.fromEntries(Object.keys(i18n).sort().map(locale => {
    if (!/^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(locale)) invalid('Invalid locale');
    const translation = object(i18n[locale], ['title', 'summary']);
    return [locale, { ...(translation.title !== undefined ? { title: text(translation.title, 256) } : {}), ...(translation.summary !== undefined ? { summary: text(translation.summary) } : {}) }];
  }));
  return { ...defaults, rarity, scope: row.scope === undefined ? 'user' : choice(row.scope, ['user', 'space']),
    availability: row.availability === undefined ? 'free' : choice(row.availability, ['free', 'soft_currency', 'entitlement_only', 'archived']),
    pricesJson: JSON.stringify(prices), summary: optionalText(row.summary), i18nJson: JSON.stringify(translations) };
}

const hashPattern = /^[a-f0-9]{64}$/;
export function isSafePackAssetPath(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 512 && !value.includes('..') &&
    /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*(?:\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)*$/.test(value);
}
const fileFields = { assetFile: 'assetUrl', smallAssetFile: 'smallAssetUrl', previewFile: 'previewUrl', audioFile: 'audioUrl' } as const;
const hashFields = { assetSha256: 'assetUrl', smallAssetSha256: 'smallAssetUrl', previewSha256: 'previewUrl', audioSha256: 'audioUrl' } as const;
const renderKeys = [...Object.keys(fileFields), ...Object.keys(hashFields), 'glowHex', 'accentHex', 'nameColorHex', 'nameGradientStops', 'nameAnimated', 'nameMonoFont', 'ornamentInset', 'ornamentInsetSmall', 'ornamentFit', 'borderSlice', 'borderWidthPx', 'driftSeconds', 'driftDirection', 'backdropMode', 'effectMode'];

type ResolveAsset = (value: unknown, kind: CosmeticAssetKind, hashOnly?: boolean) => Promise<string>;
async function renderSpec(value: unknown, resolve: ResolveAsset): Promise<string> {
  if (value === undefined) return '{}';
  const row = object(value, renderKeys);
  const result: Record<string, unknown> = {};
  for (const key of ['glowHex', 'accentHex', 'nameColorHex']) if (Object.hasOwn(row, key)) result[key] = hex(row[key]);
  if (Object.hasOwn(row, 'nameGradientStops')) {
    const stops = array(row.nameGradientStops, 16).map(hex);
    if (stops.length < 2) invalid('Invalid gradient stops');
    result.nameGradientStops = stops;
  }
  for (const key of ['nameAnimated', 'nameMonoFont']) if (Object.hasOwn(row, key)) {
    if (typeof row[key] !== 'boolean') invalid('Invalid render boolean');
    result[key] = row[key];
  }
  for (const key of ['ornamentInset', 'ornamentInsetSmall']) if (Object.hasOwn(row, key)) {
    const v = row[key];
    if (typeof v !== 'string' || !/^-?\d+(?:\.\d+)?%$/.test(v) || !Number.isFinite(Number(v.slice(0, -1)))) invalid('Invalid ornament inset');
    result[key] = v;
  }
  for (const [key, min, max] of [['ornamentFit', 0.5, 1.2], ['borderSlice', 8, 512], ['borderWidthPx', 4, 80], ['driftSeconds', 5, 180]] as const) {
    if (Object.hasOwn(row, key)) result[key] = range(row[key], min, max);
  }
  if (Object.hasOwn(row, 'driftDirection')) result.driftDirection = choice(row.driftDirection, ['normal', 'reverse']);
  if (Object.hasOwn(row, 'backdropMode')) result.backdropMode = choice(row.backdropMode, ['standard', 'full_card']);
  if (Object.hasOwn(row, 'effectMode')) result.effectMode = choice(row.effectMode, ['overlay', 'particles']);
  for (const [key, urlKey] of [...Object.entries(fileFields), ...Object.entries(hashFields)]) if (Object.hasOwn(row, key)) {
    if (Object.hasOwn(result, urlKey)) invalid('Duplicate asset reference');
    result[urlKey] = await resolve(row[key], urlKey === 'audioUrl' ? 'audio' : 'image', key.endsWith('Sha256'));
  }
  return JSON.stringify(result);
}

export interface CosmeticPackInput { manifest: unknown; assets: Record<string, Buffer> }
export const MAX_PACK_ASSET_BYTES = 12 * 1024 * 1024;

/** Validate the entire pack before any publication. Files are content-addressed;
 * only after they exist do their rows and catalog metadata become visible together. */
export async function importCosmeticPack(input: CosmeticPackInput, db: DBHandle = getDb(), store: CosmeticAssetStore = defaultCosmeticAssetStore()) {
  const manifest = object(input.manifest, ['formatVersion', 'license', 'collections', 'items']);
  if (manifest.formatVersion !== 1) invalid('Unsupported pack format');
  const licensing = license(manifest.license);
  const assets = object(input.assets);
  let total = 0;
  for (const [name, bytes] of Object.entries(assets)) {
    if (!isSafePackAssetPath(name) || !Buffer.isBuffer(bytes) || !bytes.length || bytes.length > 2 * 1024 * 1024) invalid('Invalid pack asset');
    total += bytes.length;
    if (total > MAX_PACK_ASSET_BYTES) invalid('Pack exceeds asset size limit');
  }
  const staged = new Map<string, { asset: CosmeticAsset; bytes: Buffer }>();
  const validatedFiles = new Map<string, CosmeticAsset>();
  const used = new Set<string>();
  const resolve: ResolveAsset = async (value, kind, hashOnly = false) => {
    if (typeof value !== 'string' || !isSafePackAssetPath(value) || (hashOnly && !hashPattern.test(value))) invalid('Invalid asset reference');
    if (hashPattern.test(value) && !Object.hasOwn(assets, value)) {
      const asset = staged.get(value)?.asset ?? db.select().from(cosmeticAssets).where(eq(cosmeticAssets.sha256, value)).get();
      if (!asset || asset.kind !== kind || (!staged.has(value) && !await store.exists(asset.sha256, asset.ext))) invalid('Unknown cosmetic asset');
      return store.publicUrl(asset.sha256, asset.ext);
    }
    if (!Object.hasOwn(assets, value)) invalid('Missing pack asset');
    const bytes = assets[value] as Buffer;
    const asset = validatedFiles.get(value) ?? await validateCosmeticAsset(bytes, kind);
    if (asset.kind !== kind) invalid('Cosmetic asset kind mismatch');
    validatedFiles.set(value, asset);
    if (hashOnly && asset.sha256 !== value) invalid('Asset hash mismatch');
    used.add(value);
    staged.set(asset.sha256, { asset, bytes });
    return store.publicUrl(asset.sha256, asset.ext);
  };
  const collections = new Map<string, CollectionData>();
  const items = new Map<string, ItemData>();
  const oldCollections = new Map(db.select().from(cosmeticCollections).all().map(row => [row.theme, row]));
  const oldItems = new Map(db.select().from(cosmeticItems).all().map(row => [row.key, row]));
  for (const raw of manifest.collections === undefined ? [] : array(manifest.collections)) {
    const row = object(raw, [...metadataKeys, 'theme', 'palette', 'heroAsset']);
    const theme = id(row.theme);
    if (collections.has(theme)) invalid('Duplicate collection');
    const data: CollectionData = { ...parseMetadata(row), ...licensing, theme, title: text(row.title, 256), paletteJson: JSON.stringify(parsePalette(row.palette)) };
    data.isBuiltin = oldCollections.get(theme)?.isBuiltin || Number(COSMETIC_COLLECTIONS.some(c => c.theme === theme));
    // The bundled manifest is authoritative on every boot. Reserve its IDs
    // rather than accepting an override that would be silently lost on restart.
    if (data.isBuiltin) invalid('Builtin collection IDs are reserved and must remain free');
    if (row.heroAsset !== undefined) data.heroAssetUrl = await resolve(row.heroAsset, 'image');
    collections.set(theme, data);
  }
  for (const raw of array(manifest.items)) {
    const row = object(raw, [...metadataKeys, 'slot', 'id', 'collectionTheme', 'renderSpec']);
    const slot = choice<CatalogSlot>(row.slot, [...COSMETIC_SLOTS, 'sound']);
    const itemId = id(row.id);
    const key = toCosmeticItemKey(slot, itemId);
    if (items.has(key)) invalid('Duplicate item');
    const collectionTheme = row.collectionTheme == null ? null : id(row.collectionTheme);
    const data: ItemData = { ...parseMetadata(row), ...licensing, key, slot, id: itemId, title: text(row.title, 256), collectionTheme };
    data.isBuiltin = oldItems.get(key)?.isBuiltin || Number(COSMETIC_CATALOG_ITEMS.some(item => item.key === key));
    if (data.isBuiltin) invalid('Builtin item IDs are reserved and must remain free');
    if (collectionTheme) {
      const collection = collections.get(collectionTheme) ?? oldCollections.get(collectionTheme) ?? (COSMETIC_COLLECTIONS.some(c => c.theme === collectionTheme) ? { scope: 'user' } : undefined);
      if (!collection || collection.scope !== data.scope) invalid('Unknown collection or scope mismatch');
    }
    data.renderSpecJson = await renderSpec(row.renderSpec, resolve);
    items.set(key, data);
  }
  if (used.size !== Object.keys(assets).length) invalid('Unreferenced pack assets');
  // Recheck against the live catalog at publication time: validation and image
  // decoding can yield to other imports, including CLI writers on another connection.
  function checkRelations(handle: DBHandle) {
    const currentCollections = new Map(handle.select().from(cosmeticCollections).all().map(row => [row.theme, row]));
    const currentItems = new Map(handle.select().from(cosmeticItems).all().map(row => [row.key, row]));
    for (const data of collections.values()) {
      if (currentCollections.get(data.theme)?.isBuiltin) invalid('Builtin collection IDs are reserved');
      currentCollections.set(data.theme, { ...data, createdAt: 0, updatedAt: 0 });
    }
    for (const data of items.values()) {
      if (currentItems.get(data.key)?.isBuiltin) invalid('Builtin item IDs are reserved');
      currentItems.set(data.key, { ...data, createdAt: 0, updatedAt: 0 });
    }
    for (const item of currentItems.values()) {
      if (!item.collectionTheme) continue;
      const collection = currentCollections.get(item.collectionTheme) ?? (COSMETIC_COLLECTIONS.some(c => c.theme === item.collectionTheme) ? { scope: 'user' } : undefined);
      if (!collection || collection.scope !== item.scope) invalid('Collection scope mismatch');
    }
  }
  checkRelations(db);
  // Local publication is synchronous under the SQLite writer lock. Future
  // remote stores may stage content-addressed blobs before committing rows.
  const localStore = store instanceof LocalCosmeticAssetStore ? store : undefined;
  if (!localStore) for (const { asset, bytes } of staged.values()) await store.put(asset.sha256, asset.ext, bytes);
  const created: CosmeticAsset[] = [];
  try {
    const version = db.transaction(tx => {
      checkRelations(tx);
      ensureCatalogSeeded(tx);
      const now = Date.now();
      for (const { asset, bytes } of staged.values()) {
        if (localStore?.putSync(asset.sha256, asset.ext, bytes)) created.push(asset);
        tx.insert(cosmeticAssets).values(asset).onConflictDoNothing().run();
      }
      for (const data of collections.values()) putCollection(tx, data, now);
      for (const data of items.values()) putItem(tx, data, now);
      return listCatalogForScope('user', tx).version;
    }, { behavior: 'immediate' });
    return { version, collections: collections.size, items: items.size, assets: staged.size };
  } catch (err) {
    // The failed transaction has rolled back. Reacquire its writer lock before
    // deleting files: a competing import may already have committed a reference.
    if (localStore && created.length) {
      try {
        db.transaction(tx => {
          for (const asset of created) {
            const published = tx.select({ hash: cosmeticAssets.sha256 }).from(cosmeticAssets)
              .where(eq(cosmeticAssets.sha256, asset.sha256)).get();
            if (!published) localStore.removeCreatedSync(asset.sha256, asset.ext);
          }
        }, { behavior: 'immediate' });
      } catch (cleanupError) {
        throw new AggregateError([err, cleanupError], 'Cosmetic pack import and asset rollback failed');
      }
    }
    throw err;
  }
}
