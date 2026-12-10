import { describe, it, expect, beforeEach, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { eq } from 'drizzle-orm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from '../db/schema.js';
import { setWorkerId } from '../utils/snowflake.js';
import { signJwt, hashPassword, verifyPassword } from '../utils/auth.js';
import { sanitizeUser } from '../utils/sanitize.js';
import { DEFAULT_PROFILE_STYLE, encodeProfileStyle, NEON_REVENANT } from '@backspace/shared';
import { connectionManager } from '../ws/handler.js';

setWorkerId(23);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

type TestDb = ReturnType<typeof drizzle<typeof schema>>;
let sqlite: Database.Database;
let testDb: TestDb;
let app: FastifyInstance;

vi.mock('../db/index.js', () => ({
  getDb: () => testDb,
  getRawDb: () => sqlite,
  schema,
}));

// Federation relay is disabled in these tests (no peers seeded) — but the PATCH
// handler's S2S block is also gated on `!homeInstance`, so detached/federated
// accounts never relay regardless. The ws layer is fully mocked.
vi.mock('../ws/handler.js', () => ({
  connectionManager: {
    sendToUser: vi.fn(),
    sendToSpace: vi.fn(),
    sendToDmMembers: vi.fn(),
    setUserShowActivity: vi.fn(),
    clearUserActivities: vi.fn(),
    isUserOnline: vi.fn(() => false),
    getUserActivities: vi.fn(() => []),
    getUserStatus: vi.fn(() => 'online'),
    forceDisconnectUser: vi.fn(),
  },
}));

function applyMigrations(db: Database.Database): void {
  const dir = path.resolve(__dirname, '../../drizzle');
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    const sqlText = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const stmt of sqlText.split(/-->\s*statement-breakpoint/)) {
      const clean = stmt.trim();
      if (clean) db.exec(clean);
    }
  }
}

async function buildApp(): Promise<FastifyInstance> {
  const { userRoutes } = await import('./users.js');
  const f = Fastify({ logger: false });
  await f.register(userRoutes);
  await f.ready();
  return f;
}

// A REAL federated account whose home domain was reset and has been detached
// (federationHomeOrphaned = 1): sovereign local account, manages profile +
// password locally.
const DETACHED_ID = 'detached-1';
const DETACHED_USERNAME = 'alice@orbit.test';
const DETACHED_PASSWORD = 'correct-horse-battery';

// A plain replicated (non-detached) federated account — still write-protected
// and still gets the federated change-password bypass.
const FEDERATED_ID = 'federated-1';
const FEDERATED_USERNAME = 'bob@orbit.test';

let detachedHash = '';

async function seedUsers(): Promise<void> {
  detachedHash = await hashPassword(DETACHED_PASSWORD);
  testDb.insert(schema.users).values([
    {
      id: DETACHED_ID,
      username: DETACHED_USERNAME,
      displayName: 'Alice',
      passwordHash: detachedHash,
      status: 'offline',
      isAdmin: 0,
      isDeleted: 0,
      // Detached: homed here, its former identity kept aside.
      homeInstance: null,
      homeUserId: null,
      detachedHomeInstance: 'orbit.test',
      detachedHomeUserId: 'old-home-uid',
      federationHomeOrphaned: 1,
      profileUpdatedAt: 1000,
      createdAt: Date.now(),
    },
    {
      id: FEDERATED_ID,
      username: FEDERATED_USERNAME,
      displayName: 'Bob',
      passwordHash: 'x',
      status: 'offline',
      isAdmin: 0,
      isDeleted: 0,
      homeInstance: 'orbit.test',
      homeUserId: 'bob-home-uid',
      federationHomeOrphaned: 0,
      profileUpdatedAt: 1000,
      createdAt: Date.now(),
    },
  ]).run();
}

function detachedToken(): string {
  return signJwt({ userId: DETACHED_ID, username: DETACHED_USERNAME });
}

function federatedToken(): string {
  return signJwt({ userId: FEDERATED_ID, username: FEDERATED_USERNAME });
}

beforeEach(async () => {
  sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  applyMigrations(sqlite);
  testDb = drizzle(sqlite, { schema });
  await seedUsers();
  app = await buildApp();
});

describe('PATCH /api/users/@me — durable-field write-protection', () => {
  it('detached account CAN edit durable profile fields', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/users/@me',
      headers: { Authorization: `Bearer ${detachedToken()}` },
      payload: { displayName: 'New Name' },
    });

    expect(res.statusCode).toBe(200);
    const row = testDb.select().from(schema.users).where(eq(schema.users.id, DETACHED_ID)).get();
    expect(row?.displayName).toBe('New Name');
  });

  it('non-detached federated account still CANNOT edit durable profile fields (403)', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/users/@me',
      headers: { Authorization: `Bearer ${federatedToken()}` },
      payload: { displayName: 'Hijacked' },
    });

    expect(res.statusCode).toBe(403);
    const row = testDb.select().from(schema.users).where(eq(schema.users.id, FEDERATED_ID)).get();
    expect(row?.displayName).toBe('Bob'); // unchanged
  });
});

describe('Profile Studio — existing PATCH flow', () => {
  const style = { ...DEFAULT_PROFILE_STYLE, background: 'ocean' } as const;
  const patch = (payload: Record<string, unknown>, token = detachedToken()) => app.inject({
    method: 'PATCH', url: '/api/users/@me', headers: { Authorization: `Bearer ${token}` }, payload,
  });
  const row = () => testDb.select().from(schema.users).where(eq(schema.users.id, DETACHED_ID)).get()!;
  it('saves independent public equipment, preserves unrelated fields and broadcasts reset', async () => {
    expect((await patch({ profileStyle: style, bio: 'Keep me' })).statusCode).toBe(200);
    expect((await patch({ cosmetics: NEON_REVENANT })).json().cosmetics).toEqual(NEON_REVENANT);
    await patch({ customStatus: 'Trying it on' });
    expect(JSON.parse(row().cosmetics!)).toEqual(NEON_REVENANT);
    const mixed = { ...NEON_REVENANT, frame: 'observatory', effect: 'sakura-rain', plate: 'petal-stream' };
    expect((await patch({ cosmetics: mixed })).json().cosmetics).toEqual(mixed);
    expect(JSON.parse(row().cosmetics!)).toEqual(mixed);
    expect((await patch({ cosmetics: { avatar: 'spectral-crown' } })).json().cosmetics).toEqual({ avatar: 'spectral-crown' });
    const reset = (await patch({ cosmetics: null })).json();
    expect(reset).toMatchObject({ cosmetics: null, profileStyle: style, bio: 'Keep me' });
    expect(row().cosmetics).toBeNull();
    expect(connectionManager.sendToUser).toHaveBeenCalledWith(DETACHED_ID, expect.objectContaining({ type: 'user_updated', user: expect.objectContaining({ cosmetics: null }) }));
    expect((await patch({ cosmetics: { avatar: 'ghostline' }, bio: 'discard' })).statusCode).toBe(400);
    expect(row().bio).toBe('Keep me');
    expect((await patch({ cosmetics: NEON_REVENANT }, federatedToken())).statusCode).toBe(403);
  });
  it('validates game titles, preserves legacy outfit changes and explicitly clears games', async () => {
    const games = ['Portal 2', 'Hades'];
    await patch({ cosmetics: NEON_REVENANT });
    expect((await patch({ cosmetics: { games } })).json().cosmetics).toEqual({ ...NEON_REVENANT, games });
    expect(JSON.parse(row().cosmetics!).games).toEqual(games);
    expect((await patch({ cosmetics: { games: ['Hades', 'hades'] }, bio: 'discard' })).statusCode).toBe(400);
    expect((await patch({ cosmetics: null })).json().cosmetics).toEqual({ games });
    expect((await patch({ cosmetics: { games: [] } })).json().cosmetics).toBeNull();
  });
  it('detached owner saves style; omission preserves; null resets and broadcasts', async () => {
    vi.mocked(connectionManager.sendToUser).mockClear();
    const save = await patch({ profileStyle: style });
    expect(save.statusCode).toBe(200);
    expect(save.json().profileStyle).toEqual(style);
    expect(row().profileStyle).toBe(encodeProfileStyle(style));
    const ts = row().profileUpdatedAt!;
    expect(ts).toBeGreaterThan(1000);
    expect(connectionManager.sendToUser).toHaveBeenCalledWith(DETACHED_ID, expect.objectContaining({ type: 'user_updated', user: expect.objectContaining({ profileStyle: style }) }));
    await patch({ bio: 'Preserve style' });
    expect(row().profileStyle).toBe(encodeProfileStyle(style));
    expect(row().profileUpdatedAt).toBeGreaterThan(ts);
    const reset = await patch({ profileStyle: null });
    expect(reset.json().profileStyle).toBeNull();
    expect(row().profileStyle).toBeNull();
  });
  it('non-detached replica cannot save/reset a home-owned style', async () => {
    for (const profileStyle of [style, null]) expect((await patch({ profileStyle }, federatedToken())).statusCode).toBe(403);
  });
  it('native owner may save and monotonic clock never goes backwards', async () => {
    const future = Date.now() + 10000;
    testDb.update(schema.users).set({ homeInstance: null, profileUpdatedAt: future }).where(eq(schema.users.id, DETACHED_ID)).run();
    expect((await patch({ profileStyle: style })).statusCode).toBe(200);
    expect(row().profileUpdatedAt).toBe(future + 1);
  });
  it.each([{ ...style, css: 'bad' }, { ...style, version: 2 }, { ...style, background: '<script>' }, [], 'aurora'])('invalid style %j rejects entire request before effects', async (profileStyle) => {
    const before = row();
    vi.mocked(connectionManager.sendToUser).mockClear();
    const res = await patch({ profileStyle, bio: 'Must not persist', status: 'dnd' });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('profile_style_invalid');
    expect(row()).toEqual(before);
    expect(connectionManager.sendToUser).not.toHaveBeenCalled();
  });
});

describe('POST /api/users/@me/change-password — local rule for detached accounts', () => {
  it('detached account change-password REQUIRES currentPassword (local rule)', async () => {
    // No currentPassword → 400
    const missing = await app.inject({
      method: 'POST',
      url: '/api/users/@me/change-password',
      headers: { Authorization: `Bearer ${detachedToken()}` },
      payload: { newPassword: 'brand-new-password' },
    });
    expect(missing.statusCode).toBe(400);

    // Wrong currentPassword → 403
    const wrong = await app.inject({
      method: 'POST',
      url: '/api/users/@me/change-password',
      headers: { Authorization: `Bearer ${detachedToken()}` },
      payload: { currentPassword: 'not-the-password', newPassword: 'brand-new-password' },
    });
    expect(wrong.statusCode).toBe(403);

    // Correct currentPassword → 200 and hash actually rotates
    const ok = await app.inject({
      method: 'POST',
      url: '/api/users/@me/change-password',
      headers: { Authorization: `Bearer ${detachedToken()}` },
      payload: { currentPassword: DETACHED_PASSWORD, newPassword: 'brand-new-password' },
    });
    expect(ok.statusCode).toBe(200);
    const row = testDb.select().from(schema.users).where(eq(schema.users.id, DETACHED_ID)).get();
    expect(row?.passwordHash).not.toBe(detachedHash);
    await expect(verifyPassword('brand-new-password', row!.passwordHash)).resolves.toBe(true);
  });

  it('non-detached federated account still gets the bypass (no currentPassword → 200)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/users/@me/change-password',
      headers: { Authorization: `Bearer ${federatedToken()}` },
      payload: { newPassword: 'bob-new-password' },
    });
    expect(res.statusCode).toBe(200);
    const row = testDb.select().from(schema.users).where(eq(schema.users.id, FEDERATED_ID)).get();
    await expect(verifyPassword('bob-new-password', row!.passwordHash)).resolves.toBe(true);
  });
});

describe('DELETE /api/users/@me — local rule for detached accounts', () => {
  it('detached self-delete REQUIRES the local password (local rule)', async () => {
    // No password → 400
    const missing = await app.inject({
      method: 'DELETE',
      url: '/api/users/@me',
      headers: { Authorization: `Bearer ${detachedToken()}` },
      payload: { username: DETACHED_USERNAME },
    });
    expect(missing.statusCode).toBe(400);
    expect(testDb.select().from(schema.users).where(eq(schema.users.id, DETACHED_ID)).get()!.isDeleted).toBe(0);

    // Wrong password → 403
    const wrong = await app.inject({
      method: 'DELETE',
      url: '/api/users/@me',
      headers: { Authorization: `Bearer ${detachedToken()}` },
      payload: { username: DETACHED_USERNAME, password: 'not-the-password' },
    });
    expect(wrong.statusCode).toBe(403);
    expect(testDb.select().from(schema.users).where(eq(schema.users.id, DETACHED_ID)).get()!.isDeleted).toBe(0);

    // Correct password → 200 and the account is tombstoned.
    const ok = await app.inject({
      method: 'DELETE',
      url: '/api/users/@me',
      headers: { Authorization: `Bearer ${detachedToken()}` },
      payload: { username: DETACHED_USERNAME, password: DETACHED_PASSWORD },
    });
    expect(ok.statusCode).toBe(200);
    expect(testDb.select().from(schema.users).where(eq(schema.users.id, DETACHED_ID)).get()!.isDeleted).toBe(1);
  });

  it('non-detached federated self-delete still works JWT-only (no password required)', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: '/api/users/@me',
      headers: { Authorization: `Bearer ${federatedToken()}` },
      payload: { username: FEDERATED_USERNAME },
    });
    expect(res.statusCode).toBe(200);
    expect(testDb.select().from(schema.users).where(eq(schema.users.id, FEDERATED_ID)).get()!.isDeleted).toBe(1);
  });
});

describe('sanitizeUser — federationHomeOrphaned is self-view only', () => {
  it('exposes federationHomeOrphaned only on self-view', () => {
    const detachedRow = testDb.select().from(schema.users).where(eq(schema.users.id, DETACHED_ID)).get()!;

    const self = sanitizeUser(detachedRow, true);
    expect(self.federationHomeOrphaned).toBe(true);

    const other = sanitizeUser(detachedRow);
    expect('federationHomeOrphaned' in other).toBe(false);
  });

  it('non-detached self-view reports federationHomeOrphaned false', () => {
    const federatedRow = testDb.select().from(schema.users).where(eq(schema.users.id, FEDERATED_ID)).get()!;
    const self = sanitizeUser(federatedRow, true);
    expect(self.federationHomeOrphaned).toBe(false);
  });

  it('tombstone (deleted) self-view never exposes federationHomeOrphaned', () => {
    testDb.update(schema.users).set({ isDeleted: 1 }).where(eq(schema.users.id, DETACHED_ID)).run();
    const deletedRow = testDb.select().from(schema.users).where(eq(schema.users.id, DETACHED_ID)).get()!;
    const self = sanitizeUser(deletedRow, true);
    expect('federationHomeOrphaned' in self).toBe(false);
  });
});

describe('autoCollectGames preference and collection', () => {
  const row = () => testDb.select().from(schema.users).where(eq(schema.users.id, DETACHED_ID)).get()!;
  const patch = (payload: object) => app.inject({ method: 'PATCH', url: '/api/users/@me', headers: { Authorization: `Bearer ${detachedToken()}` }, payload });
  it('defaults off, validates, persists and only broadcasts to self', async () => {
    expect(sanitizeUser(row(), true).autoCollectGames).toBe(false);
    expect((await patch({ autoCollectGames: 'true' })).statusCode).toBe(400);
    vi.mocked(connectionManager.sendToUser).mockClear();
    expect((await patch({ autoCollectGames: true })).json().autoCollectGames).toBe(true);
    expect(row().autoCollectGames).toBe(1);
    expect(sanitizeUser(row())).not.toHaveProperty('autoCollectGames');
    expect(vi.mocked(connectionManager.sendToUser).mock.calls).toEqual([[DETACHED_ID, expect.objectContaining({ type: 'user_updated', user: expect.objectContaining({ autoCollectGames: true }) })]]);
    expect((await patch({ autoCollectGames: false })).json().autoCollectGames).toBe(false);
  });

  it('rejects replica toggle, rejects stale collection basis, collects cached visible game on enable', async () => {
    const replica = await app.inject({ method: 'PATCH', url: '/api/users/@me', headers: { Authorization: `Bearer ${federatedToken()}` }, payload: { autoCollectGames: true } });
    expect(replica.statusCode).toBe(403);
    const { forgetCollectedGameSession } = await import('../ws/autoCollectGames.js');
    forgetCollectedGameSession(DETACHED_ID);
    testDb.update(schema.users).set({ status: 'online' }).where(eq(schema.users.id, DETACHED_ID)).run();
    vi.mocked(connectionManager.isUserOnline).mockReturnValueOnce(true);
    vi.mocked(connectionManager.getUserActivities).mockReturnValueOnce([{ type: 'playing', name: 'Cached' }]);
    expect((await patch({ autoCollectGames: true })).json().cosmetics.games).toEqual(['Cached']);
    const stale = await patch({ expectedGames: { games: [], gameApps: [] }, cosmetics: { games: ['Manual'] } });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe('game_collection_conflict');
    expect(JSON.parse(row().cosmetics!).games).toEqual(['Cached']);
    expect((await patch({ expectedGames: { games: ['Cached'], gameApps: [] }, cosmetics: { games: ['Cached', 'Manual'] } })).statusCode).toBe(200);
  });

  it('collects only eligible new playing names, preserves cosmetics and manual deletion', async () => {
    const { autoCollectPlayingGames, forgetCollectedGameSession } = await import('../ws/autoCollectGames.js');
    forgetCollectedGameSession(DETACHED_ID);
    const game = { type: 'playing' as const, name: 'New Game' };
    const cosmetics = { sound: 'bell', games: ['Manual'], gameApps: [{ id: 1, title: 'Manual' }] };
    testDb.update(schema.users).set({ status: 'online', cosmetics: JSON.stringify(cosmetics) }).where(eq(schema.users.id, DETACHED_ID)).run();
    autoCollectPlayingGames(DETACHED_ID, 'online', [game]);
    expect(JSON.parse(row().cosmetics!)).toEqual(cosmetics);
    await patch({ autoCollectGames: true });
    testDb.update(schema.users).set({ showActivity: 0 }).where(eq(schema.users.id, DETACHED_ID)).run();
    autoCollectPlayingGames(DETACHED_ID, 'online', [game]);
    testDb.update(schema.users).set({ showActivity: 1 }).where(eq(schema.users.id, DETACHED_ID)).run();
    autoCollectPlayingGames(DETACHED_ID, 'offline', [game]);
    expect(JSON.parse(row().cosmetics!)).toEqual(cosmetics);
    autoCollectPlayingGames(DETACHED_ID, 'online', [game, { ...game, name: 'NEW GAME' }, { type: 'listening', name: 'Music' }, { ...game, name: 'x'.repeat(61) }]);
    expect(JSON.parse(row().cosmetics!)).toEqual({ ...cosmetics, games: ['Manual', 'New Game'] });
    const stamp = row().profileUpdatedAt;
    autoCollectPlayingGames(DETACHED_ID, 'online', [game]);
    expect(row().profileUpdatedAt).toBe(stamp);
    await patch({ cosmetics: { games: ['Manual'] } });
    autoCollectPlayingGames(DETACHED_ID, 'online', [game]);
    expect(JSON.parse(row().cosmetics!)).toEqual(cosmetics);
    autoCollectPlayingGames(DETACHED_ID, 'invisible', []);
    autoCollectPlayingGames(DETACHED_ID, 'online', [game]);
    expect(JSON.parse(row().cosmetics!)).toEqual(cosmetics);
    autoCollectPlayingGames(DETACHED_ID, 'online', []);
    autoCollectPlayingGames(DETACHED_ID, 'online', [game]);
    expect(JSON.parse(row().cosmetics!).games).toEqual(['Manual', 'New Game']);
    testDb.update(schema.users).set({ status: 'online', autoCollectGames: 1 }).where(eq(schema.users.id, FEDERATED_ID)).run();
    autoCollectPlayingGames(FEDERATED_ID, 'online', [game]);
    expect(testDb.select().from(schema.users).where(eq(schema.users.id, FEDERATED_ID)).get()!.cosmetics).toBeNull();
    await patch({ cosmetics: { games: Array.from({ length: 10 }, (_, i) => `Game ${i}`) } });
    const full = row().cosmetics;
    autoCollectPlayingGames(DETACHED_ID, 'online', [{ ...game, name: 'Overflow' }]);
    expect(row().cosmetics).toBe(full);
  });
});
