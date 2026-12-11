import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { eq } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { COSMETIC_CATALOG_ITEMS, COSMETIC_COLLECTIONS, type ShopCatalogResponse } from '@backspace/shared';
import * as schema from '../db/schema.js';
import { LocalCosmeticAssetStore } from '../utils/cosmeticAssets.js';
import { signJwt } from '../utils/auth.js';
import { setWorkerId } from '../utils/snowflake.js';
import { connectionManager } from '../ws/handler.js';
import { getCatalogItemByKey, importCosmeticPack, listCatalogForScope, seedBuiltinCosmeticCatalog } from '../utils/cosmeticCatalog.js';
import { loadCosmeticPackFromDir } from '../scripts/import-cosmetic-pack.js';

let sqlite: Database.Database;
let db: ReturnType<typeof drizzle<typeof schema>>;
let tmpDir: string;
let uploadDir: string;
let store: LocalCosmeticAssetStore;
let app: FastifyInstance;
let png: Buffer;

vi.mock('../db/index.js', () => ({ getDb: () => db, getRawDb: () => sqlite, closeDatabase: vi.fn(), schema }));
vi.mock('../config.js', async importOriginal => {
  const real = await importOriginal<typeof import('../config.js')>();
  return { ...real, config: new Proxy(real.config, {
    get(target, prop) {
      return prop === 'uploadDir' ? uploadDir : Reflect.get(target, prop);
    },
  }) };
});
vi.mock('../ws/handler.js', () => ({
  connectionManager: {
    sendToUser: vi.fn(), sendToSpace: vi.fn(), sendToAdmins: vi.fn(),
    getAllOnlineUserIds: () => [], sendToAll: vi.fn(), sendToDmMembers: vi.fn(),
    setUserShowActivity: vi.fn(), clearUserActivities: vi.fn(),
    isUserOnline: vi.fn(() => false), getUserActivities: vi.fn(() => []),
    getUserStatus: vi.fn(() => 'online'), forceDisconnectUser: vi.fn(),
  },
}));

const LICENSE = {
  licenseKind: 'independent_pack', copyright: 'Example Artist',
  attribution: 'Artwork by Example Artist', licenseUrl: 'https://example.test/license',
} as const;
const { licenseKind, ...licenseMetadata } = LICENSE;
const PACK_LICENSE = { kind: licenseKind, ...licenseMetadata };
const PALETTE = { accent: '#ff00ff', gradientFrom: '#112233', gradientTo: '#334455', voiceRgb: '255 0 255' };
const KEY = 'avatar:sample-halo';
const THEME = 'sample-collection';
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

function manifest() {
  return {
    formatVersion: 1,
    license: PACK_LICENSE,
    collections: [{ theme: THEME, title: 'Sample collection', scope: 'user', rarity: 'rare', availability: 'free', palette: PALETTE }],
    items: [{ id: 'sample-halo', slot: 'avatar', collectionTheme: THEME, title: 'Sample halo', scope: 'user', rarity: 'rare', availability: 'free', renderSpec: { assetFile: 'halo.png' } }],
  };
}
function samplePack() {
  return { manifest: manifest(), assets: { 'halo.png': png } };
}
function assetFiles() {
  const dir = path.join(uploadDir, 'cosmetics');
  return fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
}
function dbSnapshot() {
  return {
    collections: db.select().from(schema.cosmeticCollections).all(),
    items: db.select().from(schema.cosmeticItems).all(),
    assets: db.select().from(schema.cosmeticAssets).all(),
  };
}
async function catalog(scope?: string, headers?: Record<string, string>) {
  return app.inject({ method: 'GET', url: `/api/shop/catalog${scope === undefined ? '' : `?scope=${scope}`}`, headers });
}

beforeEach(async () => {
  sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)) });
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-catalog-'));
  uploadDir = path.join(tmpDir, 'uploads');
  fs.mkdirSync(uploadDir);
  store = new LocalCosmeticAssetStore(uploadDir);
  vi.stubEnv('COSMETIC_ASSET_BASE_URL', undefined);
  png = await sharp({ create: { width: 16, height: 8, channels: 4, background: '#ff00ff' } }).png().toBuffer();
  setWorkerId(28);
  const { shopRoutes } = await import('./shop.js');
  const { userRoutes } = await import('./users.js');
  app = Fastify({ logger: false });
  await app.register(shopRoutes);
  await app.register(userRoutes);
  await app.ready();
});

afterEach(async () => {
  await app?.close();
  sqlite?.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('cosmetic catalog', () => {
  it('seeds all built-in collections and items idempotently without touching existing equipment', () => {
    const cosmetics = JSON.stringify({ avatar: 'spectral-crown', sound: 'bell', cardFrom: '#123456' });
    db.insert(schema.users).values({ id: 'user-1', username: 'user-1', passwordHash: 'x', createdAt: 1, cosmetics }).run();
    seedBuiltinCosmeticCatalog(db);
    const first = dbSnapshot();
    const seededCatalog = listCatalogForScope('user', db);
    expect(seededCatalog.version).toMatch(/^[a-f0-9]{16}$/);
    expect(first.collections).toHaveLength(19);
    expect(first.collections.map(row => row.theme).sort()).toEqual(COSMETIC_COLLECTIONS.map(collection => collection.theme).sort());
    expect(first.items).toHaveLength(103);
    expect(first.items.map(row => row.key).sort()).toEqual(COSMETIC_CATALOG_ITEMS.map(item => item.key).sort());
    for (const row of [...first.items, ...first.collections]) {
      expect(row).toMatchObject({ isBuiltin: 1, availability: 'free', scope: 'user', licenseKind: 'agpl_bundled' });
    }
    expect(first.assets).toEqual([]);
    seedBuiltinCosmeticCatalog(db);
    expect(dbSnapshot()).toEqual(first);
    expect(listCatalogForScope('user', db)).toEqual(seededCatalog);
    expect(db.select().from(schema.users).where(eq(schema.users.id, 'user-1')).get()?.cosmetics).toBe(cosmetics);
  });

  it('imports independent metadata, resolves assets to content-addressed URLs and reuses identical bytes', async () => {
    seedBuiltinCosmeticCatalog(db);
    const pack = samplePack();
    pack.manifest.items.push({ ...pack.manifest.items[0]!, id: 'second-halo', title: 'Second halo', renderSpec: { assetFile: 'alias.png' } });
    const assets = { ...pack.assets, 'alias.png': Buffer.from(png) };
    const hash = sha256(png);
    const url = `/api/shop/assets/${hash}.png`;
    const result = await importCosmeticPack({ manifest: pack.manifest, assets }, db, store);
    expect(result).toMatchObject({ version: expect.any(String), collections: 1, items: 2, assets: 1 });
    expect(getCatalogItemByKey(KEY, db)).toMatchObject({ key: KEY, collectionTheme: THEME, ...LICENSE, renderSpec: { assetUrl: url } });
    expect(getCatalogItemByKey('avatar:second-halo', db)).toMatchObject({ renderSpec: { assetUrl: url } });
    expect(dbSnapshot().assets).toEqual([expect.objectContaining({ sha256: hash, ext: 'png', kind: 'image', sizeBytes: png.length })]);
    expect(assetFiles()).toEqual([`${hash}.png`]);
    expect(fs.readFileSync(path.join(uploadDir, 'cosmetics', `${hash}.png`))).toEqual(png);
    const first = dbSnapshot();
    const repeated = await importCosmeticPack({ manifest: pack.manifest, assets }, db, store);
    expect(repeated.version).toBe(result.version);
    expect(dbSnapshot()).toEqual(first);
    expect(dbSnapshot().items).toHaveLength(105);
    expect(assetFiles()).toEqual([`${hash}.png`]);
  });

  it('validates the whole pack before publishing any files or database rows', async () => {
    seedBuiltinCosmeticCatalog(db);
    const before = dbSnapshot();
    const pack = samplePack();
    pack.manifest.items.push({ ...pack.manifest.items[0]!, id: 'bad-halo', renderSpec: { assetFile: 'bad.png' } });
    // A valid first asset must not leak if a later asset is invalid.
    const assets = { ...pack.assets, 'bad.png': Buffer.from('not a PNG') };
    await expect(importCosmeticPack({ manifest: pack.manifest, assets }, db, store)).rejects.toMatchObject({ code: 'cosmetic_pack_invalid' });
    expect(dbSnapshot()).toEqual(before);
    expect(assetFiles()).toEqual([]);
  });

  it('rolls back newly created physical assets on a database publication failure without removing shared files', async () => {
    await importCosmeticPack(samplePack(), db, store);
    const existing = await sharp(png).webp().toBuffer();
    // A preexisting physical asset can exist without a catalog row, e.g. after a crash.
    await store.put(sha256(existing), 'webp', existing);
    const before = dbSnapshot();
    const filesBefore = assetFiles();
    const fresh = await sharp(png).resize(8, 4).png().toBuffer();
    const pack = samplePack();
    pack.manifest.items.push(
      { ...pack.manifest.items[0]!, id: 'existing-halo', renderSpec: { assetFile: 'existing.webp' } },
      { ...pack.manifest.items[0]!, id: 'fail-halo', renderSpec: { assetFile: 'fresh.png' } },
    );
    sqlite.exec("CREATE TRIGGER fail_catalog_import BEFORE INSERT ON cosmetic_items WHEN NEW.key = 'avatar:fail-halo' BEGIN SELECT RAISE(ABORT, 'test publication failure'); END;");
    await expect(importCosmeticPack({ manifest: pack.manifest, assets: { ...pack.assets, 'existing.webp': existing, 'fresh.png': fresh } }, db, store)).rejects.toThrow('test publication failure');
    expect(dbSnapshot()).toEqual(before);
    expect(assetFiles()).toEqual(filesBefore);
    expect(fs.readFileSync(path.join(uploadDir, 'cosmetics', `${sha256(png)}.png`))).toEqual(png);
    expect(fs.readFileSync(path.join(uploadDir, 'cosmetics', `${sha256(existing)}.webp`))).toEqual(existing);
  });

  it('rolls back files already created if writing a later asset fails', async () => {
    const before = dbSnapshot();
    const fresh = await sharp(png).webp().toBuffer();
    const pack = samplePack();
    pack.manifest.items.push({ ...pack.manifest.items[0]!, id: 'second-halo', renderSpec: { assetFile: 'fresh.webp' } });
    const putSync = store.putSync.bind(store);
    vi.spyOn(store, 'putSync').mockImplementationOnce(putSync).mockImplementationOnce(() => { throw new Error('test write failure'); });
    await expect(importCosmeticPack({ manifest: pack.manifest, assets: { ...pack.assets, 'fresh.webp': fresh } }, db, store)).rejects.toThrow('test write failure');
    expect(dbSnapshot()).toEqual(before);
    expect(assetFiles()).toEqual([]);
  });

  it.each([
    ['unknown asset', { renderSpec: { assetFile: 'missing.png' } }],
    ['invalid ID', { id: 'Invalid ID' }],
    ['unknown slot', { slot: 'unknown' }],
    ['invalid availability', { availability: 'unknown' }],
    ['invalid color', { renderSpec: { glowHex: 'not-a-color' } }],
    ['unbounded numeric token', { renderSpec: { borderWidthPx: 100000 } }],
    ['unknown render token', { renderSpec: { unknownToken: true } }],
    ['unknown collection', { collectionTheme: 'missing-collection' }],
    ['scope mismatch', { scope: 'space' }],
  ] as const)('rejects %s without publishing changes', async (_label, override) => {
    seedBuiltinCosmeticCatalog(db);
    const before = dbSnapshot();
    const pack = samplePack();
    const invalid = { ...pack.manifest, items: [{ ...pack.manifest.items[0]!, ...override }] };
    await expect(importCosmeticPack({ ...pack, manifest: invalid }, db, store)).rejects.toMatchObject({ code: 'cosmetic_pack_invalid' });
    expect(dbSnapshot()).toEqual(before);
    expect(assetFiles()).toEqual([]);
  });

  it('rejects incomplete independent licenses and unreferenced assets', async () => {
    const before = dbSnapshot();
    for (const license of [{ kind: 'independent_pack', licenseUrl: LICENSE.licenseUrl }, { kind: 'independent_pack', copyright: LICENSE.copyright }]) {
      await expect(importCosmeticPack({ ...samplePack(), manifest: { ...manifest(), license } }, db, store)).rejects.toMatchObject({ code: 'cosmetic_pack_invalid' });
    }
    await expect(importCosmeticPack({ manifest: manifest(), assets: { 'halo.png': png, 'unused.png': png } }, db, store)).rejects.toMatchObject({ code: 'cosmetic_pack_invalid' });
    expect(dbSnapshot()).toEqual(before);
    expect(assetFiles()).toEqual([]);
  });

  it('reserves agpl_bundled licensing and requires open third-party license metadata', async () => {
    const before = dbSnapshot();
    const complete = { ...licenseMetadata, kind: 'open_third_party' };
    for (const license of [
      { ...licenseMetadata, kind: 'agpl_bundled' },
      { kind: 'open_third_party' },
      { kind: 'open_third_party', copyright: ' ', attribution: ' ', note: 'Not an attribution' },
      { ...complete, licenseUrl: 'file:///license' },
    ]) {
      await expect(importCosmeticPack({ ...samplePack(), manifest: { ...manifest(), license } }, db, store)).rejects.toMatchObject({ code: 'cosmetic_pack_invalid' });
      expect(dbSnapshot()).toEqual(before);
      expect(assetFiles()).toEqual([]);
    }
    for (const metadata of [{ copyright: LICENSE.copyright }, { attribution: LICENSE.attribution }, { licenseUrl: LICENSE.licenseUrl }]) {
      await importCosmeticPack({ ...samplePack(), manifest: { ...manifest(), license: { kind: 'open_third_party', ...metadata } } }, db, store);
      expect(getCatalogItemByKey(KEY, db)).toMatchObject({ ...metadata, licenseKind: 'open_third_party' });
    }
    await importCosmeticPack({ ...samplePack(), manifest: { ...manifest(), license: complete } }, db, store);
    expect(getCatalogItemByKey(KEY, db)).toMatchObject({ ...licenseMetadata, licenseKind: 'open_third_party' });
    expect(listCatalogForScope('user', db).collections.find(collection => collection.theme === THEME)).toMatchObject({ ...licenseMetadata, licenseKind: 'open_third_party' });
  });

  it('allows a later import to reference an already stored hash without resending bytes', async () => {
    await importCosmeticPack(samplePack(), db, store);
    const previous = dbSnapshot().assets;
    const next = manifest();
    const result = await importCosmeticPack({ manifest: { ...next, items: [{ ...next.items[0], id: 'hash-halo', renderSpec: { assetSha256: sha256(png) } }] }, assets: {} }, db, store);
    expect(result.assets).toBe(0);
    expect(getCatalogItemByKey('avatar:hash-halo', db)).toMatchObject({ renderSpec: { assetUrl: `/api/shop/assets/${sha256(png)}.png` } });
    expect(dbSnapshot().assets).toEqual(previous);
    expect(assetFiles()).toEqual([`${sha256(png)}.png`]);
  });

  it('does not allow importing a non-free replacement for a built-in item', async () => {
    seedBuiltinCosmeticCatalog(db);
    const before = dbSnapshot();
    const pack = samplePack();
    pack.manifest.items[0] = { ...pack.manifest.items[0]!, id: 'spectral-crown', availability: 'entitlement_only' };
    await expect(importCosmeticPack(pack, db, store)).rejects.toMatchObject({ code: 'cosmetic_pack_invalid' });
    expect(dbSnapshot()).toEqual(before);
    expect(assetFiles()).toEqual([]);
  });

  it('preserves archived item records and existing entitlements', async () => {
    const pack = samplePack();
    await importCosmeticPack(pack, db, store);
    db.insert(schema.cosmeticEntitlements).values({ id: 'grant-1', subjectType: 'user', subjectId: 'user-1', itemKey: KEY, source: 'grant', grantedAt: 1 }).run();
    const before = listCatalogForScope('user', db);
    pack.manifest.items[0]!.availability = 'archived';
    await importCosmeticPack(pack, db, store);
    expect(getCatalogItemByKey(KEY, db)).toMatchObject({ availability: 'archived' });
    const archived = listCatalogForScope('user', db);
    expect(archived.items.find(item => item.key === KEY)).toBeUndefined();
    expect(archived.collections.find(collection => collection.theme === THEME)).toMatchObject({ bundleItemKeys: [], items: {} });
    expect(archived.archivedItems).toEqual([expect.objectContaining({ key: KEY, availability: 'archived', renderSpec: { assetUrl: `/api/shop/assets/${sha256(png)}.png` } })]);
    expect(archived.archivedCollections).toEqual([expect.objectContaining({ theme: THEME, availability: 'free', palette: PALETTE, bundleItemKeys: [KEY] })]);
    expect(archived.version).not.toBe(before.version);
    expect(archived.updatedAt).toBeGreaterThan(before.updatedAt);

    // Metadata-only updates to a hidden item must invalidate cached catalogs too.
    const etag = (await catalog()).headers.etag as string;
    pack.manifest.items[0]!.title = 'Archived halo';
    await importCosmeticPack(pack, db, store);
    const refreshed = await catalog('user', { 'if-none-match': etag });
    expect(refreshed.statusCode).toBe(200);
    const updated = refreshed.json<ShopCatalogResponse>();
    expect(updated.items).toEqual(archived.items);
    expect(updated.collections).toEqual(archived.collections);
    expect(updated.version).not.toBe(archived.version);
    expect(updated.updatedAt).toBeGreaterThan(archived.updatedAt);
    expect(updated.archivedItems).toEqual([expect.objectContaining({ key: KEY, title: 'Archived halo' })]);
    expect(db.select().from(schema.cosmeticEntitlements).all()).toEqual([expect.objectContaining({ id: 'grant-1', itemKey: KEY })]);
    expect(assetFiles()).toEqual([`${sha256(png)}.png`]);
  });

  it('archives otherwise active items when only their parent collection is archived and restores their original availability on reopening', async () => {
    const pack = samplePack();
    pack.manifest.items.push({ ...pack.manifest.items[0]!, id: 'restricted-halo', availability: 'entitlement_only' });
    await importCosmeticPack(pack, db, store);
    const initial = await catalog();
    // Re-import only the collection; no item rows or files should need changing.
    pack.manifest.collections[0]!.availability = 'archived';
    await importCosmeticPack({ manifest: { ...pack.manifest, items: [] }, assets: {} }, db, store);
    const hidden = await catalog('user', { 'if-none-match': initial.headers.etag as string });
    expect(hidden.statusCode).toBe(200);
    const archived = hidden.json<ShopCatalogResponse>();
    expect(archived.version).not.toBe(initial.json<ShopCatalogResponse>().version);
    expect(archived.updatedAt).toBeGreaterThan(initial.json<ShopCatalogResponse>().updatedAt);
    expect(archived.items.some(item => item.collectionTheme === THEME)).toBe(false);
    expect(archived.collections.some(collection => collection.theme === THEME)).toBe(false);
    expect(archived.archivedItems).toEqual([
      expect.objectContaining({ key: 'avatar:restricted-halo', availability: 'archived' }),
      expect.objectContaining({ key: KEY, availability: 'archived', renderSpec: { assetUrl: `/api/shop/assets/${sha256(png)}.png` } }),
    ]);
    expect(archived.archivedCollections).toEqual([expect.objectContaining({ theme: THEME, availability: 'archived', bundleItemKeys: ['avatar:restricted-halo', KEY] })]);
    expect(getCatalogItemByKey(KEY, db)?.availability).toBe('archived');
    expect(db.select().from(schema.cosmeticItems).where(eq(schema.cosmeticItems.key, KEY)).get()?.availability).toBe('free');
    pack.manifest.collections[0]!.availability = 'free';
    await importCosmeticPack({ manifest: { ...pack.manifest, items: [] }, assets: {} }, db, store);
    expect(getCatalogItemByKey(KEY, db)?.availability).toBe('free');
    expect(getCatalogItemByKey('avatar:restricted-halo', db)?.availability).toBe('entitlement_only');
    expect(listCatalogForScope('user', db).archivedItems).toEqual([]);
  });

  it('includes fully archived collections and isolates archived metadata by scope', async () => {
    const pack = samplePack();
    pack.manifest.collections[0]!.availability = 'archived';
    pack.manifest.items[0]!.availability = 'archived';
    pack.manifest.collections.push({ ...pack.manifest.collections[0]!, theme: 'space-collection', scope: 'space' });
    pack.manifest.items.push({ ...pack.manifest.items[0]!, id: 'space-halo', scope: 'space', collectionTheme: 'space-collection' });
    await importCosmeticPack(pack, db, store);
    const user = listCatalogForScope('user', db);
    const space = listCatalogForScope('space', db);
    expect(user.collections.some(collection => collection.theme === THEME)).toBe(false);
    expect(user.archivedCollections).toEqual([expect.objectContaining({ theme: THEME, availability: 'archived' })]);
    expect(user.archivedItems).toEqual([expect.objectContaining({ key: KEY, scope: 'user' })]);
    expect(space.collections).toEqual([]);
    expect(space.items).toEqual([]);
    expect(space.archivedCollections).toEqual([expect.objectContaining({ theme: 'space-collection', scope: 'space' })]);
    expect(space.archivedItems).toEqual([expect.objectContaining({ key: 'avatar:space-halo', scope: 'space' })]);
    pack.manifest.collections[0]!.palette = { ...PALETTE, accent: '#123456' };
    await importCosmeticPack(pack, db, store);
    const updated = listCatalogForScope('user', db);
    expect(updated.version).not.toBe(user.version);
    expect(updated.updatedAt).toBeGreaterThan(user.updatedAt);
    expect(listCatalogForScope('space', db)).toEqual(space);
  });

  it('separates user and space scopes in the public catalog', async () => {
    seedBuiltinCosmeticCatalog(db);
    const pack = samplePack();
    pack.manifest.collections.push({ ...pack.manifest.collections[0]!, theme: 'space-collection', scope: 'space' });
    pack.manifest.items.push({ ...pack.manifest.items[0]!, id: 'space-halo', scope: 'space', collectionTheme: 'space-collection' });
    await importCosmeticPack(pack, db, store);
    const user = listCatalogForScope('user', db);
    const space = listCatalogForScope('space', db);
    expect(user.items).toHaveLength(104);
    expect(user.items.every(item => item.scope === 'user')).toBe(true);
    expect(user.collections).toHaveLength(20);
    expect(space.items).toEqual([expect.objectContaining({ key: 'avatar:space-halo', scope: 'space' })]);
    expect(space.collections).toEqual([expect.objectContaining({ theme: 'space-collection', scope: 'space' })]);
    expect((await catalog()).json<ShopCatalogResponse>()).toEqual(user);
    expect((await catalog('space')).json<ShopCatalogResponse>()).toEqual(space);
    expect((await catalog('bogus')).statusCode).toBe(400);
  });

  it('returns a stable public ETag, supports weak conditional requests and refreshes after an import', async () => {
    seedBuiltinCosmeticCatalog(db);
    const first = await catalog();
    expect(first.statusCode).toBe(200);
    const etag = first.headers.etag as string;
    expect(etag).toBeTruthy();
    expect((await catalog()).headers.etag).toBe(etag);
    for (const tag of [etag, `W/${etag.replace(/^W\//, '')}`, `"unrelated", ${etag}`, '*']) {
      const conditional = await catalog('user', { 'if-none-match': tag });
      expect(conditional.statusCode).toBe(304);
      expect(conditional.body).toBe('');
      expect(conditional.headers.etag).toBe(etag);
    }
    await importCosmeticPack(samplePack(), db, store);
    const updated = await catalog('user', { 'if-none-match': etag });
    expect(updated.statusCode).toBe(200);
    expect(updated.headers.etag).not.toBe(etag);
    expect(updated.json<ShopCatalogResponse>().version).not.toBe(first.json<ShopCatalogResponse>().version);
  });

  it('requires admin authorization for pack imports and notifies clients only on success', async () => {
    db.insert(schema.users).values([
      { id: 'admin-1', username: 'admin-1', passwordHash: 'x', createdAt: 1, isAdmin: 1 },
      { id: 'user-1', username: 'user-1', passwordHash: 'x', createdAt: 1 },
    ]).run();
    const auth = (id: string) => ({ authorization: `Bearer ${signJwt({ userId: id, username: id })}` });
    const webp = await sharp(png).webp().toBuffer();
    const ogg = fs.readFileSync(new URL('../../../web/public/sounds/join_chime.ogg', import.meta.url));
    const base = manifest();
    const payload = { manifest: { ...base, collections: [{ ...base.collections[0]!, heroAsset: 'hero.webp' }], items: [
      ...base.items, { slot: 'sound', id: 'sample-sound', collectionTheme: THEME, title: 'Sound', renderSpec: { audioFile: 'join.ogg' } },
      { slot: 'plate', id: 'sample-plate', collectionTheme: THEME, title: 'Plate', renderSpec: { assetFile: 'hero.webp' } },
    ] }, assets: { 'halo.png': png.toString('base64'), 'hero.webp': webp.toString('base64'), 'join.ogg': ogg.toString('base64') } };
    const before = await catalog();
    const request = { method: 'POST' as const, url: '/api/admin/shop/packs' };
    vi.mocked(connectionManager.sendToAll).mockClear();
    expect((await app.inject({ ...request, payload })).statusCode).toBe(401);
    expect((await app.inject({ ...request, payload, headers: auth('user-1') })).statusCode).toBe(403);
    const invalid = await app.inject({ ...request, headers: auth('admin-1'), payload: { ...payload, assets: { 'halo.png': 'invalid base64' } } });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ code: 'cosmetic_pack_invalid' });
    expect(dbSnapshot().assets).toEqual([]);
    expect(assetFiles()).toEqual([]);
    expect(connectionManager.sendToAll).not.toHaveBeenCalled();
    // The first page alone is a valid Vorbis identification packet, not an audio stream.
    const bosEnd = 27 + ogg[26]! + ogg.subarray(27, 27 + ogg[26]!).reduce((sum, lace) => sum + lace, 0);
    const secondBody = bosEnd + 27 + ogg[bosEnd + 26]!;
    const secondEnd = secondBody + ogg.subarray(bosEnd + 27, secondBody).reduce((sum, lace) => sum + lace, 0);
    const wrongSequence = Buffer.from(ogg);
    wrongSequence.writeUInt32LE(2, bosEnd + 18);
    const wrongContinuation = Buffer.from(ogg);
    wrongContinuation[bosEnd + 5] = wrongContinuation[bosEnd + 5]! | 1;
    const snapshot = dbSnapshot();
    for (const bytes of [ogg.subarray(0, bosEnd), Buffer.concat([ogg, Buffer.from('trailing bytes')]),
      ogg.subarray(0, secondEnd), wrongSequence, wrongContinuation]) {
      const rejected = await app.inject({ ...request, headers: auth('admin-1'), payload: { ...payload, assets: { ...payload.assets, 'join.ogg': bytes.toString('base64') } } });
      expect(rejected.statusCode).toBe(400);
      expect(rejected.json().code).toBe('cosmetic_pack_invalid');
      expect(dbSnapshot()).toEqual(snapshot);
      expect(assetFiles()).toEqual([]);
      expect(connectionManager.sendToAll).not.toHaveBeenCalled();
    }
    const accepted = await app.inject({ ...request, headers: auth('admin-1'), payload });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json()).toMatchObject({ collections: 1, items: 3, assets: 3 });
    const updated = await catalog('user', { 'if-none-match': before.headers.etag as string });
    expect(updated.statusCode).toBe(200);
    expect(updated.json<ShopCatalogResponse>().collections).toHaveLength(20);
    expect(updated.json<ShopCatalogResponse>().items).toHaveLength(106);
    expect(getCatalogItemByKey('sound:sample-sound', db)?.renderSpec?.audioUrl).toBe(`/api/shop/assets/${sha256(ogg)}.ogg`);
    expect((await catalog('user', { 'if-none-match': updated.headers.etag as string })).statusCode).toBe(304);
    expect(connectionManager.sendToAll).toHaveBeenCalledTimes(1);
    expect(connectionManager.sendToAll).toHaveBeenCalledWith({ type: 'shop_catalog_updated', version: accepted.json().version });
  });

  it('rejects malformed admin packs without publishing assets or metadata', async () => {
    db.insert(schema.users).values({ id: 'admin-1', username: 'admin-1', passwordHash: 'x', createdAt: 1, isAdmin: 1 }).run();
    const headers = { authorization: `Bearer ${signJwt({ userId: 'admin-1', username: 'admin-1' })}` };
    const before = dbSnapshot();
    for (const [override, bytes] of [
      [{}, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')],
      [{}, png.subarray(0, 20)],
      [{}, Buffer.alloc(2 * 1024 * 1024 + 1)],
      [{ renderSpec: { assetFile: '../halo.png' } }, png],
      [{ renderSpec: { assetFile: 'halo.png', glowHex: 'url(javascript:alert(1))' } }, png],
      [{ id: 'spectral-crown', availability: 'soft_currency' }, png],
    ] as const) {
      const base = manifest();
      const payload = { manifest: { ...base, items: [{ ...base.items[0]!, ...override }] }, assets: { 'halo.png': bytes.toString('base64') } };
      const response = await app.inject({ method: 'POST', url: '/api/admin/shop/packs', headers, payload });
      expect(response.statusCode).toBe(400);
      expect(response.json().code).toBe('cosmetic_pack_invalid');
      expect(dbSnapshot()).toEqual(before);
      expect(assetFiles()).toEqual([]);
    }
  });

  it('rechecks equipment in the final transaction after image resizing', async () => {
    const userId = 'race-user';
    db.insert(schema.users).values({ id: userId, username: userId, passwordHash: 'x', createdAt: 1 }).run();
    seedBuiltinCosmeticCatalog(db);
    await importCosmeticPack(samplePack(), db, store);
    const thumbnail = await import('../utils/thumbnail.js');
    const resize = vi.spyOn(thumbnail, 'resizeProfileImage').mockImplementation(async () => {
      db.update(schema.cosmeticItems).set({ availability: 'entitlement_only' }).where(eq(schema.cosmeticItems.key, KEY)).run();
    });
    const before = db.select().from(schema.users).where(eq(schema.users.id, userId)).get();
    const response = await app.inject({ method: 'PATCH', url: '/api/users/@me',
      headers: { authorization: `Bearer ${signJwt({ userId, username: userId })}` },
      payload: { avatar: '/api/uploads/test.png', cosmetics: { avatar: 'sample-halo', sound: 'bell' } },
    });
    expect(resize).toHaveBeenCalled();
    expect(response.statusCode).toBe(403);
    expect(response.json().code).toBe('cosmetic_not_owned');
    expect(db.select().from(schema.users).where(eq(schema.users.id, userId)).get()).toEqual(before);
    expect(db.select().from(schema.cosmeticEntitlements).where(eq(schema.cosmeticEntitlements.subjectId, userId)).all()).toEqual([]);
  });

  it('rejects a profile write if the account is deleted during image resizing', async () => {
    const userId = 'deleted-race-user';
    db.insert(schema.users).values({ id: userId, username: userId, passwordHash: 'x', createdAt: 1 }).run();
    seedBuiltinCosmeticCatalog(db);
    await importCosmeticPack(samplePack(), db, store);
    const before = db.select().from(schema.users).where(eq(schema.users.id, userId)).get();
    const thumbnail = await import('../utils/thumbnail.js');
    const resize = vi.spyOn(thumbnail, 'resizeProfileImage').mockImplementation(async () => {
      db.update(schema.users).set({ isDeleted: 1 }).where(eq(schema.users.id, userId)).run();
    });
    const response = await app.inject({ method: 'PATCH', url: '/api/users/@me',
      headers: { authorization: `Bearer ${signJwt({ userId, username: userId })}` },
      payload: { avatar: '/api/uploads/test.png', cosmetics: { avatar: 'sample-halo', sound: 'bell' } },
    });
    expect(resize).toHaveBeenCalled();
    expect(response.statusCode).toBe(401);
    expect(response.json().code).toBe('account_deleted');
    expect(db.select().from(schema.users).where(eq(schema.users.id, userId)).get()).toEqual({ ...before, isDeleted: 1 });
    expect(db.select().from(schema.cosmeticEntitlements).all()).toEqual([]);
  });

  it('enforces ownership of imported restricted items on claims and profile writes', async () => {
    db.insert(schema.users).values({ id: 'local-1', username: 'local-1', passwordHash: 'x', createdAt: 1 }).run();
    const pack = samplePack();
    pack.manifest.items[0]!.availability = 'entitlement_only';
    await importCosmeticPack(pack, db, store);
    const headers = { authorization: `Bearer ${signJwt({ userId: 'local-1', username: 'local-1' })}` };
    const claim = await app.inject({ method: 'POST', url: '/api/shop/claim', headers, payload: { itemKey: KEY } });
    expect(claim.statusCode).toBe(403);
    expect(claim.json().code).toBe('cosmetic_claim_not_free');
    const equip = (avatar: string) => app.inject({ method: 'PATCH', url: '/api/users/@me', headers, payload: { cosmetics: { avatar } } });
    const denied = await equip('sample-halo');
    expect(denied.statusCode).toBe(403);
    expect(denied.json().code).toBe('cosmetic_not_owned');
    db.insert(schema.cosmeticEntitlements).values({ id: 'grant-1', subjectType: 'user', subjectId: 'local-1', itemKey: KEY, source: 'grant', grantedAt: 1 }).run();
    expect((await equip('sample-halo')).statusCode).toBe(200);
    const missing = await equip('no-such-item');
    expect(missing.statusCode).toBe(400);
    expect(missing.json().code).toBe('cosmetics_invalid');
  });

  it('serves imported assets with immutable caching and byte ranges', async () => {
    await importCosmeticPack(samplePack(), db, store);
    const url = `/api/shop/assets/${sha256(png)}.png`;
    const response = await app.inject({ method: 'GET', url });
    expect(response.statusCode).toBe(200);
    expect(response.rawPayload).toEqual(png);
    expect(response.headers).toMatchObject({ 'content-type': 'image/png', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; img-src 'self'; media-src 'self'", 'accept-ranges': 'bytes' });
    const head = await app.inject({ method: 'HEAD', url });
    expect(head.statusCode).toBe(200);
    expect(head.body).toBe('');
    expect(Number(head.headers['content-length'])).toBe(png.length);
    const partial = await app.inject({ method: 'GET', url, headers: { range: 'bytes=0-7' } });
    expect(partial.statusCode).toBe(206);
    expect(partial.rawPayload).toEqual(png.subarray(0, 8));
    expect(partial.headers['content-range']).toBe(`bytes 0-7/${png.length}`);
    for (const range of [`bytes=0-${png.length + 10}`, `bytes=-${png.length + 10}`, 'bytes=0-']) {
      const clamped = await app.inject({ method: 'GET', url, headers: { range } });
      expect(clamped.statusCode).toBe(206);
      expect(clamped.rawPayload).toEqual(png);
      expect(clamped.headers['content-range']).toBe(`bytes 0-${png.length - 1}/${png.length}`);
    }
    const suffix = await app.inject({ method: 'GET', url, headers: { range: 'bytes=-8' } });
    expect(suffix.statusCode).toBe(206);
    expect(suffix.rawPayload).toEqual(png.subarray(-8));
    for (const range of ['bytes=-0', 'bytes=8-7', 'bytes=0-9007199254740992', 'bytes=0-1,2-3']) {
      expect((await app.inject({ method: 'GET', url, headers: { range } })).statusCode).toBe(416);
    }
    const unsatisfiable = await app.inject({ method: 'GET', url, headers: { range: `bytes=${png.length}-` } });
    expect(unsatisfiable.statusCode).toBe(416);
    expect((await app.inject({ method: 'GET', url: `/api/shop/assets/${'a'.repeat(64)}.png` })).statusCode).toBe(404);
    fs.unlinkSync(path.join(uploadDir, 'cosmetics', `${sha256(png)}.png`));
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(404);
  });

  it('keeps cosmetic files out of the storage janitor orphan sweep', async () => {
    await importCosmeticPack(samplePack(), db, store);
    const orphan = path.join(uploadDir, 'orphan.png');
    fs.writeFileSync(orphan, png);
    const { cleanupStorage, getOrphanedFiles } = await import('../utils/storageJanitor.js');
    expect(getOrphanedFiles().map(file => file.filename)).toEqual(['orphan.png']);
    const result = cleanupStorage(false);
    expect(result.deletedFiles).toBe(1);
    expect(fs.existsSync(orphan)).toBe(false);
    expect(assetFiles()).toEqual([`${sha256(png)}.png`]);
    expect(dbSnapshot().assets).toHaveLength(1);
  });
});

describe('cosmetic pack directory loader', () => {
  function writePack() {
    const packDir = path.join(tmpDir, 'pack');
    fs.mkdirSync(packDir);
    fs.writeFileSync(path.join(packDir, 'pack.json'), JSON.stringify(manifest()));
    fs.writeFileSync(path.join(packDir, 'halo.png'), png);
    fs.writeFileSync(path.join(packDir, 'LICENSE.txt'), 'Example independent artwork license');
    return packDir;
  }

  it('loads the manifest and binary assets for a real import', async () => {
    const packDir = writePack();
    const loaded = await loadCosmeticPackFromDir(packDir);
    expect(loaded.manifest).toEqual(manifest());
    expect(Object.keys(loaded.assets)).toEqual(['halo.png']);
    expect(loaded.assets['halo.png']).toEqual(png);
    await importCosmeticPack(loaded, db, store);
    expect(getCatalogItemByKey(KEY, db)).toMatchObject({ key: KEY, ...LICENSE });
  });

  it('rejects traversal and symlink references in a directory pack', () => {
    const packDir = writePack();
    const outside = path.join(tmpDir, 'outside.png');
    fs.writeFileSync(outside, png);
    const base = manifest();
    for (const assetFile of ['../outside.png', 'linked.png']) {
      if (assetFile === 'linked.png') fs.symlinkSync(outside, path.join(packDir, assetFile));
      fs.writeFileSync(path.join(packDir, 'pack.json'), JSON.stringify({ ...base, items: [{ ...base.items[0]!, renderSpec: { assetFile } }] }));
      expect(() => loadCosmeticPackFromDir(packDir)).toThrow();
    }
    expect(assetFiles()).toEqual([]);
  });

  it('fails when a referenced asset does not exist', async () => {
    const packDir = writePack();
    fs.unlinkSync(path.join(packDir, 'halo.png'));
    await expect(async () => await loadCosmeticPackFromDir(packDir)).rejects.toThrow();
    expect(dbSnapshot()).toEqual({ collections: [], items: [], assets: [] });
    expect(assetFiles()).toEqual([]);
  });
});
