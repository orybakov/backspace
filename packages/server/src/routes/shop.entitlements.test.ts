import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { eq } from 'drizzle-orm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from '../db/schema.js';
import { setWorkerId } from '../utils/snowflake.js';
import { signJwt } from '../utils/auth.js';
import { type CatalogAvailability, type CosmeticItemKey, NEON_REVENANT, type FederationRelayEvent } from '@backspace/shared';
import { ensureCatalogSeeded } from '../utils/cosmeticCatalog.js';
import { connectionManager } from '../ws/handler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
type TestDb = ReturnType<typeof drizzle<typeof schema>>;
let sqlite: Database.Database;
let testDb: TestDb;
let app: FastifyInstance;

vi.mock('../db/index.js', () => ({ getDb: () => testDb, getRawDb: () => sqlite, schema }));
vi.mock('../ws/handler.js', () => ({
  connectionManager: {
    sendToUser: vi.fn(), sendToSpace: vi.fn(), sendToDmMembers: vi.fn(),
    sendToAdmins: vi.fn(), getAllOnlineUserIds: () => [],
    setUserShowActivity: vi.fn(), clearUserActivities: vi.fn(),
    isUserOnline: vi.fn(() => false), getUserActivities: vi.fn(() => []),
    getUserStatus: vi.fn(() => 'online'), forceDisconnectUser: vi.fn(),
  },
}));

const LOCAL = 'local-1';
const OTHER = 'local-2';
const REPLICA = 'replica-1';
const DETACHED = 'detached-1';
const FRAME = 'frame:observatory';
const SOUND = 'sound:bell';
const NEON_KEYS = Object.entries(NEON_REVENANT).map(([slot, id]) => `${slot}:${id}`).sort();

function auth(id = LOCAL) {
  return { Authorization: `Bearer ${signJwt({ userId: id, username: id })}` };
}
function inventory(id = LOCAL) {
  return app.inject({ method: 'GET', url: '/api/shop/inventory', headers: auth(id) });
}
function claim(payload: object, id = LOCAL) {
  return app.inject({ method: 'POST', url: '/api/shop/claim', headers: auth(id), payload });
}
function patch(payload: object, id = LOCAL) {
  return app.inject({ method: 'PATCH', url: '/api/users/@me', headers: auth(id), payload });
}
function user(id = LOCAL) {
  return testDb.select().from(schema.users).where(eq(schema.users.id, id)).get()!;
}
function rows() {
  return testDb.select().from(schema.cosmeticEntitlements).all();
}
function seedEntitlement(id: string, itemKey: CosmeticItemKey, subjectId = LOCAL, revokedAt: number | null = null, subjectType: 'user' | 'space' = 'user') {
  testDb.insert(schema.cosmeticEntitlements).values({ id, subjectId, subjectType, itemKey, source: 'grant', grantedAt: 1, revokedAt }).run();
}
function restrict(key: CosmeticItemKey, availability: CatalogAvailability = 'entitlement_only') {
  ensureCatalogSeeded(testDb);
  testDb.update(schema.cosmeticItems).set({ availability }).where(eq(schema.cosmeticItems.key, key)).run();
}
function seedCatalogItem(slot: typeof schema.cosmeticItems.$inferInsert.slot, id: string, options: Partial<typeof schema.cosmeticItems.$inferInsert> = {}) {
  ensureCatalogSeeded(testDb);
  const key: CosmeticItemKey = `${slot}:${id}`;
  testDb.insert(schema.cosmeticItems).values({ key, slot, id, licenseKind: 'independent_pack', createdAt: 1, updatedAt: 1, ...options }).run();
  return key;
}

beforeEach(async () => {
  setWorkerId(28);
  sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  const dir = path.resolve(__dirname, '../../drizzle');
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    for (const stmt of fs.readFileSync(path.join(dir, f), 'utf8').split(/-->\s*statement-breakpoint/)) {
      if (stmt.trim()) sqlite.exec(stmt.trim());
    }
  }
  testDb = drizzle(sqlite, { schema });
  testDb.insert(schema.users).values([
    { id: LOCAL, username: LOCAL, passwordHash: 'x', createdAt: 1 },
    { id: OTHER, username: OTHER, passwordHash: 'x', createdAt: 1 },
    { id: REPLICA, username: REPLICA, passwordHash: 'x', createdAt: 1, homeInstance: 'orbit.test', homeUserId: 'home-1', profileUpdatedAt: 1000 },
    { id: DETACHED, username: DETACHED, passwordHash: 'x', createdAt: 1, federationHomeOrphaned: 1, detachedHomeInstance: 'orbit.test', detachedHomeUserId: 'old-home' },
  ]).run();
  const { shopRoutes } = await import('./shop.js');
  const { userRoutes } = await import('./users.js');
  app = Fastify({ logger: false });
  await app.register(shopRoutes);
  await app.register(userRoutes);
  await app.ready();
  vi.clearAllMocks();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
  sqlite.close();
});

describe('shop entitlements', () => {
  it('requires authentication for inventory and claims', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/shop/inventory' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/shop/claim', payload: { itemKey: FRAME } })).statusCode).toBe(401);
    expect(rows()).toEqual([]);
  });

  it('starts empty and claims a free item idempotently without equipping it or affecting another user', async () => {
    expect((await inventory()).json()).toEqual({ claimedItemKeys: [], grants: [] });
    expect((await claim({ itemKey: FRAME })).statusCode).toBe(200);
    const first = rows();
    expect(first).toEqual([expect.objectContaining({ subjectType: 'user', subjectId: LOCAL, itemKey: FRAME, source: 'free_claim', revokedAt: null })]);
    expect(testDb.select().from(schema.userActivationMilestones).all()).toEqual([
      expect.objectContaining({ userId: LOCAL, firstShopClaimAt: expect.any(Number) }),
    ]);
    expect(testDb.select().from(schema.userDailyActivity).all()).toEqual([
      expect.objectContaining({ userId: LOCAL, shopAction: 1, sentMessage: 0, joinedVoice: 0 }),
    ]);
    // Simulate a later UTC day: a no-op repeat must not generate a new flag.
    testDb.update(schema.userDailyActivity).set({ day: '2000-01-01' }).run();
    expect((await claim({ itemKey: FRAME })).statusCode).toBe(200);
    expect(testDb.select().from(schema.userDailyActivity).all()).toEqual([
      expect.objectContaining({ day: '2000-01-01', shopAction: 1 }),
    ]);
    expect(rows()).toEqual(first);
    expect((await inventory()).json().claimedItemKeys).toEqual([FRAME]);
    expect((await inventory(OTHER)).json()).toEqual({ claimedItemKeys: [], grants: [] });
    expect(user().cosmetics).toBeNull();
  });

  it('claims every collection item atomically, including previously claimed items exactly once', async () => {
    await claim({ itemKey: 'avatar:spectral-crown' });
    expect((await claim({ collectionTheme: 'neon' })).statusCode).toBe(200);
    const first = rows();
    expect(first.map(row => row.itemKey).sort()).toEqual(NEON_KEYS);
    expect(first.every(row => row.source === 'free_claim')).toBe(true);
    expect((await claim({ collectionTheme: 'neon' })).statusCode).toBe(200);
    expect(rows()).toEqual(first);
    expect((await inventory()).json().claimedItemKeys.sort()).toEqual(NEON_KEYS);
  });

  it.each([{}, { itemKey: 'frame:missing' }, { collectionTheme: 'missing' }, { itemKey: FRAME, collectionTheme: 'neon' }])('rejects invalid claim %j without writes', async payload => {
    const res = await claim(payload);
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('validation_failed');
    expect(rows()).toEqual([]);
  });

  it('rejects replica claims, skips replica inventory backfill, and lets detached users claim', async () => {
    testDb.update(schema.users).set({ cosmetics: JSON.stringify({ frame: 'observatory' }) }).where(eq(schema.users.id, REPLICA)).run();
    expect((await inventory(REPLICA)).json()).toEqual({ claimedItemKeys: [], grants: [] });
    expect(rows()).toEqual([]);
    const denied = await claim({ itemKey: FRAME }, REPLICA);
    expect(denied.statusCode).toBe(403);
    expect(denied.json().code).toBe('profile_managed_by_home');
    expect(rows()).toEqual([]);
    expect((await claim({ itemKey: FRAME }, DETACHED)).statusCode).toBe(200);
    expect(rows()).toEqual([expect.objectContaining({ subjectId: DETACHED, itemKey: FRAME })]);
  });

  it('backfills only valid free legacy equipment and preserves the exact stored cosmetics on repeated reads', async () => {
    const raw = JSON.stringify({ frame: 'observatory', sound: 'bell', avatar: 'unknown', cardFrom: '#123456', games: ['Portal 2'], gameApps: [{ id: 1, title: 'Portal 2' }] });
    testDb.update(schema.users).set({ cosmetics: raw }).where(eq(schema.users.id, LOCAL)).run();
    const first = await inventory();
    expect(first.statusCode).toBe(200);
    expect(first.json().claimedItemKeys.sort()).toEqual([FRAME, SOUND].sort());
    const backfill = rows();
    expect(backfill).toHaveLength(2);
    expect(backfill.every(row => row.source === 'legacy_equipped')).toBe(true);
    expect((await inventory()).json()).toEqual(first.json());
    expect(rows()).toEqual(backfill);
    expect(user().cosmetics).toBe(raw);
  });

  it('keeps revoked history, excludes revoked ownership, and allows free reclaim', async () => {
    seedEntitlement('revoked', FRAME, LOCAL, 2);
    expect((await inventory()).json().claimedItemKeys).toEqual([]);
    expect((await claim({ itemKey: FRAME })).statusCode).toBe(200);
    expect(rows()).toHaveLength(2);
    expect(rows().find(row => row.id === 'revoked')?.revokedAt).toBe(2);
    expect(rows().filter(row => row.revokedAt === null)).toEqual([expect.objectContaining({ source: 'free_claim', itemKey: FRAME })]);
  });

  it('legacy clients equip free visuals and sounds without preclaim and retain ownership on unequip', async () => {
    const cosmetics = { ...NEON_REVENANT, sound: 'bell', cardFrom: '#123456', cardTo: '#abcdef', font: 'serif', nameFx: 'glow', games: ['Portal 2'], gameApps: [{ id: 1, title: 'Portal 2' }] };
    const tag = { spaceId: 'space-1', text: 'TEST', badge: 'star', color: 'sky' };
    testDb.update(schema.users).set({ cosmetics: JSON.stringify({ tag }) }).where(eq(schema.users.id, LOCAL)).run();
    const res = await patch({ cosmetics });
    expect(res.statusCode).toBe(200);
    expect(res.json().cosmetics).toEqual({ ...cosmetics, tag });
    expect(JSON.parse(user().cosmetics!)).toEqual({ ...cosmetics, tag });
    const first = rows();
    expect(first.map(row => row.itemKey).sort()).toEqual([...NEON_KEYS, SOUND].sort());
    expect(first.every(row => row.source === 'free_claim')).toBe(true);
    expect((await patch({ cosmetics: null })).json().cosmetics).toEqual({ cardFrom: cosmetics.cardFrom, cardTo: cosmetics.cardTo, font: cosmetics.font, nameFx: cosmetics.nameFx, games: cosmetics.games, gameApps: cosmetics.gameApps, tag });
    expect(rows()).toEqual(first);
  });

  it('claims and equips newly added catalog items without built-in IDs', async () => {
    const avatar = seedCatalogItem('avatar', 'nebula-crown');
    const sound = seedCatalogItem('sound', 'nebula-sound');
    expect((await claim({ itemKey: avatar })).statusCode).toBe(200);
    expect((await patch({ cosmetics: { avatar: 'nebula-crown', sound: 'nebula-sound' } })).statusCode).toBe(200);
    expect((await inventory()).json().claimedItemKeys.sort()).toEqual([avatar, sound].sort());
    expect(JSON.parse(user().cosmetics!)).toEqual({ avatar: 'nebula-crown', sound: 'nebula-sound' });
  });

  it('requires ownership for dynamic restricted items and does not grant space-scoped items to users', async () => {
    const avatar = seedCatalogItem('avatar', 'nebula-crown', { availability: 'soft_currency' });
    const sound = seedCatalogItem('sound', 'nebula-sound', { scope: 'space' });
    const unowned = await patch({ cosmetics: { avatar: 'nebula-crown' } });
    expect(unowned.statusCode).toBe(403);
    expect(unowned.json().code).toBe('cosmetic_not_owned');
    expect((await claim({ itemKey: avatar })).statusCode).toBe(403);
    expect((await claim({ itemKey: sound })).statusCode).toBe(400);
    expect((await patch({ cosmetics: { sound: 'nebula-sound' } })).statusCode).toBe(400);
    expect(rows()).toEqual([]);
    testDb.update(schema.users).set({ cosmetics: JSON.stringify({ sound: 'nebula-sound' }) }).where(eq(schema.users.id, LOCAL)).run();
    expect((await inventory()).json().claimedItemKeys).toEqual([]);
    seedEntitlement('active', avatar);
    expect((await patch({ cosmetics: { avatar: 'nebula-crown' } })).statusCode).toBe(200);
    expect(rows()).toEqual([expect.objectContaining({ itemKey: avatar, source: 'grant' })]);
  });

  it('rejects unknown safe IDs absent from the user catalog', async () => {
    const before = user();
    for (const cosmetics of [{ avatar: 'nebula-crown' }, { sound: 'nebula-sound' }]) {
      const res = await patch({ cosmetics });
      expect(res.statusCode).toBe(400);
      expect(res.json().code).toBe('cosmetics_invalid');
    }
    expect(user()).toEqual(before);
    expect(rows()).toEqual([]);
  });

  it('does not overwrite an existing grant source during equip or claim', async () => {
    seedEntitlement('grant', FRAME);
    expect((await patch({ cosmetics: { frame: 'observatory' } })).statusCode).toBe(200);
    expect((await claim({ itemKey: FRAME })).statusCode).toBe(200);
    expect(rows()).toEqual([expect.objectContaining({ id: 'grant', source: 'grant' })]);
    expect((await inventory()).json().claimedItemKeys).toEqual([FRAME]);
  });

  it('rejects restricted claims and does not partially claim a mixed collection', async () => {
    restrict('avatar:spectral-crown');
    for (const target of [{ itemKey: 'avatar:spectral-crown' }, { collectionTheme: 'neon' }]) {
      const res = await claim(target);
      expect(res.statusCode).toBe(403);
      expect(res.json().code).toBe('cosmetic_claim_not_free');
      expect(rows()).toEqual([]);
    }
  });

  it('only claims visible free user items from a free dynamic collection', async () => {
    ensureCatalogSeeded(testDb);
    testDb.insert(schema.cosmeticCollections).values({ theme: 'nebula', title: 'Nebula', licenseKind: 'independent_pack', createdAt: 1, updatedAt: 1 }).run();
    const avatar = seedCatalogItem('avatar', 'nebula-crown', { collectionTheme: 'nebula' });
    const frame = seedCatalogItem('frame', 'nebula-frame', { collectionTheme: 'nebula', availability: 'archived' });
    seedCatalogItem('sound', 'nebula-sound', { collectionTheme: 'nebula', scope: 'space' });
    expect((await claim({ collectionTheme: 'nebula' })).json().newlyClaimed).toEqual([avatar]);
    expect((await claim({ itemKey: frame })).statusCode).toBe(403);
    restrict(avatar, 'archived');
    expect((await claim({ collectionTheme: 'nebula' })).statusCode).toBe(403);
    restrict(avatar, 'free');
    testDb.update(schema.cosmeticCollections).set({ availability: 'soft_currency' }).where(eq(schema.cosmeticCollections.theme, 'nebula')).run();
    expect((await claim({ collectionTheme: 'nebula' }, OTHER)).statusCode).toBe(403);
    expect(rows()).toEqual([expect.objectContaining({ itemKey: avatar, subjectId: LOCAL })]);
  });

  it('never grants archived items but allows active owners to equip them', async () => {
    const key = seedCatalogItem('frame', 'nebula-frame', { availability: 'archived' });
    const raw = JSON.stringify({ frame: 'nebula-frame' });
    testDb.update(schema.users).set({ cosmetics: raw }).where(eq(schema.users.id, LOCAL)).run();
    expect((await inventory()).json().claimedItemKeys).toEqual([]);
    expect(user().cosmetics).toBe(raw);
    expect((await claim({ itemKey: key })).statusCode).toBe(403);
    const denied = await patch({ cosmetics: { frame: 'nebula-frame' } });
    expect(denied.statusCode).toBe(403);
    expect(denied.json().code).toBe('cosmetic_not_owned');
    seedEntitlement('active', key);
    expect((await patch({ cosmetics: { frame: 'nebula-frame' } })).statusCode).toBe(200);
    expect(rows()).toEqual([expect.objectContaining({ itemKey: key, source: 'grant' })]);
  });

  it('treats a free item in an archived collection as archived for claims, equipment and legacy backfill', async () => {
    ensureCatalogSeeded(testDb);
    testDb.insert(schema.cosmeticCollections).values({ theme: 'nebula', title: 'Nebula', licenseKind: 'independent_pack', createdAt: 1, updatedAt: 1 }).run();
    const key = seedCatalogItem('frame', 'nebula-frame', { collectionTheme: 'nebula' });
    expect((await claim({ itemKey: key })).statusCode).toBe(200);
    testDb.update(schema.cosmeticCollections).set({ availability: 'archived' }).where(eq(schema.cosmeticCollections.theme, 'nebula')).run();
    const before = rows();
    for (const target of [{ itemKey: key }, { collectionTheme: 'nebula' }]) {
      const denied = await claim(target, OTHER);
      expect(denied.statusCode).toBe(403);
      expect(denied.json().code).toBe('cosmetic_claim_not_free');
    }
    const cosmetics = { frame: 'nebula-frame' };
    const denied = await patch({ cosmetics }, OTHER);
    expect(denied.statusCode).toBe(403);
    expect(denied.json().code).toBe('cosmetic_not_owned');
    testDb.update(schema.users).set({ cosmetics: JSON.stringify(cosmetics) }).where(eq(schema.users.id, OTHER)).run();
    expect((await inventory(OTHER)).json().claimedItemKeys).toEqual([]);
    expect((await patch({ cosmetics })).statusCode).toBe(200);
    expect((await inventory()).json().claimedItemKeys).toEqual([key]);
    expect(rows()).toEqual(before);
  });

  it('does not backfill restricted legacy items, but preserves their stored equipment', async () => {
    restrict(FRAME);
    const raw = JSON.stringify({ frame: 'observatory', sound: 'bell' });
    testDb.update(schema.users).set({ cosmetics: raw }).where(eq(schema.users.id, LOCAL)).run();
    expect((await inventory()).json().claimedItemKeys).toEqual([SOUND]);
    expect(user().cosmetics).toBe(raw);
  });

  it.each([['frame', 'observatory', FRAME], ['sound', 'bell', SOUND]] as const)('requires active user ownership to equip restricted %s', async (slot, id, key) => {
    restrict(key);
    seedEntitlement('other', key, OTHER);
    seedEntitlement('space', key, LOCAL, null, 'space');
    seedEntitlement('revoked', key, LOCAL, 2);
    const before = user();
    const beforeRows = rows();
    const res = await patch({ cosmetics: { avatar: 'spectral-crown', [slot]: id }, bio: 'Must not persist' });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('cosmetic_not_owned');
    expect(user()).toEqual(before);
    expect(rows()).toEqual(beforeRows);
    expect(connectionManager.sendToUser).not.toHaveBeenCalled();
    seedEntitlement('active', key);
    const saved = await patch({ cosmetics: { [slot]: id } });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().cosmetics).toEqual({ [slot]: id });
    expect((await inventory()).json()).toEqual({ claimedItemKeys: [key], grants: [{ itemKey: key, source: 'grant', grantedAt: 1 }] });
  });

  it('checks the merged outfit on metadata-only changes', async () => {
    restrict(FRAME);
    testDb.update(schema.users).set({ cosmetics: JSON.stringify({ frame: 'observatory' }) }).where(eq(schema.users.id, LOCAL)).run();
    const before = user();
    const res = await patch({ cosmetics: { games: ['Portal 2'] } });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('cosmetic_not_owned');
    expect(user()).toEqual(before);
    expect(rows()).toEqual([]);
  });

  it('receives restricted cosmetic equipment through the existing federation profile_update format without local grants', async () => {
    restrict(FRAME);
    restrict(SOUND);
    const { processProfileUpdateEvent } = await import('./federation.js');
    const cosmetics = { avatar: 'nebula-crown', frame: 'observatory', sound: 'bell' } as const;
    const event: FederationRelayEvent = {
      eventType: 'profile_update', contextType: 'profile', messageId: 'profile-2',
      encryptionVersion: 0, timestamp: 2000,
      profileUpdate: { homeUserId: 'home-1', homeInstance: 'orbit.test', profileUpdatedAt: 2000,
        username: REPLICA, displayName: 'Replica', avatar: null, banner: null, accentColor: null, avatarColor: null, bio: null, cosmetics },
    };
    const accepted: string[] = [];
    const rejected: { messageId: string; reason: string }[] = [];
    await processProfileUpdateEvent(event, 'orbit.test', testDb, accepted, rejected);
    expect(rejected).toEqual([]);
    expect(accepted).toEqual(['profile-2']);
    expect(JSON.parse(user(REPLICA).cosmetics!)).toEqual(cosmetics);
    expect(rows()).toEqual([]);
  });

  it('deletes only the tombstoned user entitlement rows including revoked history', async () => {
    seedEntitlement('active', FRAME);
    seedEntitlement('revoked', SOUND, LOCAL, 2);
    seedEntitlement('other', FRAME, OTHER);
    seedEntitlement('space', FRAME, LOCAL, null, 'space');
    const { tombstoneUser } = await import('../utils/userDeletion.js');
    tombstoneUser(LOCAL);
    expect(user().isDeleted).toBe(1);
    expect(rows().map(row => row.id).sort()).toEqual(['other', 'space']);
  });
});
