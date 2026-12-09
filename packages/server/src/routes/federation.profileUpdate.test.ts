import { describe, it, expect, beforeEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { safeFetch } from '../utils/ssrf.js';
import { setWorkerId } from '../utils/snowflake.js';
vi.mock('../utils/ssrf.js', () => ({ safeFetch: vi.fn() }));
import { DEFAULT_PROFILE_STYLE, encodeProfileStyle, type FederationRelayEvent, type ProfileStyle } from '@backspace/shared';
import { connectionManager } from '../ws/handler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
type TestDb = ReturnType<typeof drizzle<typeof schema>>;
let sqlite: Database.Database;
let testDb: TestDb;

vi.mock('../db/index.js', () => ({
  getDb: () => testDb,
  getRawDb: () => sqlite,
  schema,
}));

vi.mock('../ws/handler.js', () => ({
  connectionManager: {
    sendToUser: vi.fn(),
    sendToSpace: vi.fn(),
    sendToDmMembers: vi.fn(),
    sendToAdmins: vi.fn(),
    getAllOnlineUserIds: () => [],
    evictFederatedCallsForHost: vi.fn(),
    federatedCalls: new Map(),
    isUserOnline: vi.fn(),
    lateBindFederatedCall: vi.fn(),
  },
}));

function applyMigrations(db: Database.Database): void {
  const migrationsDir = path.resolve(__dirname, '../../drizzle');
  const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();
  for (const f of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, f), 'utf8');
    for (const stmt of sql.split(/-->\s*statement-breakpoint/)) {
      const clean = stmt.trim();
      if (clean) db.exec(clean);
    }
  }
}

beforeEach(() => {
  setWorkerId(27);
  sqlite = new Database(':memory:');
  testDb = drizzle(sqlite, { schema });
  applyMigrations(sqlite);
  // Stub seeded with displayName='pbtest3' (set previously by hydrateReplicatedUserProfile)
  testDb.insert(schema.users).values({
    id: 'stub-1',
    username: 'pbtest3@orbit.ddns.net',
    displayName: 'pbtest3',
    passwordHash: '!federation-replicated',
    status: 'offline',
    isAdmin: 0,
    homeInstance: 'orbit.ddns.net',
    homeUserId: 'home-1',
    profileUpdatedAt: 1000,
    createdAt: Date.now(),
  }).run();
});

const STYLE = { ...DEFAULT_PROFILE_STYLE, background: 'aurora', frame: 'orbit' } as const;
function styleEvent(version: number, profileStyle?: ProfileStyle | null): FederationRelayEvent {
  return {
    eventType: 'profile_update', contextType: 'profile', messageId: `style-${version}`,
    encryptionVersion: 0, timestamp: version,
    profileUpdate: { homeUserId: 'home-1', homeInstance: 'orbit.ddns.net', profileUpdatedAt: version,
      username: 'alice', displayName: 'Alice', avatar: null, banner: null, accentColor: null, avatarColor: null, bio: null,
      ...(profileStyle !== undefined ? { profileStyle } : {}),
    },
  };
}
function stub() { return testDb.select().from(schema.users).where(eq(schema.users.id, 'stub-1')).get()!; }

describe('Profile Studio federation contract', () => {
  it('stores game collections from federation snapshots and clears them on newer snapshots', async () => {
    const fed = await import('./federation.js');
    const event = styleEvent(2000);
    event.profileUpdate!.cosmetics = { games: ['Portal 2', 'Hades'] };
    await fed.processProfileUpdateEvent(event, 'orbit.ddns.net', testDb, [], []);
    expect(JSON.parse(stub().cosmetics!)).toEqual(event.profileUpdate!.cosmetics);
    await fed.processProfileUpdateEvent(styleEvent(3000), 'orbit.ddns.net', testDb, [], []);
    expect(JSON.parse(stub().cosmetics!)).toEqual(event.profileUpdate!.cosmetics);
    const clear = styleEvent(4000);
    clear.profileUpdate!.cosmetics = { games: [] };
    await fed.processProfileUpdateEvent(clear, 'orbit.ddns.net', testDb, [], []);
    expect(stub().cosmetics).toBeNull();
  });
  it('sets, preserves legacy omission, resets, ignores stale, never rehydrates reset', async () => {
    const fed = await import('./federation.js');
    await fed.processProfileUpdateEvent(styleEvent(2000, STYLE), 'orbit.ddns.net', testDb, [], []);
    expect(stub().profileStyle).toBe(encodeProfileStyle(STYLE));
    await fed.processProfileUpdateEvent(styleEvent(3000), 'orbit.ddns.net', testDb, [], []);
    expect(stub().profileStyle).toBe(encodeProfileStyle(STYLE));
    await fed.processProfileUpdateEvent(styleEvent(4000, null), 'orbit.ddns.net', testDb, [], []);
    await fed.processProfileUpdateEvent(styleEvent(3500, STYLE), 'orbit.ddns.net', testDb, [], []);
    expect(stub().profileStyle).toBeNull();
    await fed.hydrateReplicatedUserProfile(stub(), { profileStyle: STYLE }, testDb, { homeUserId: 'home-1', homeInstance: 'orbit.ddns.net', sourceInstance: 'https://orbit.ddns.net' });
    expect(stub().profileStyle).toBeNull();
  });
  it('hydrates only an initial empty replica and ignores invalid snapshots', async () => {
    const fed = await import('./federation.js');
    testDb.update(schema.users).set({ profileUpdatedAt: null }).where(eq(schema.users.id, 'stub-1')).run();
    await fed.hydrateReplicatedUserProfile(stub(), { profileStyle: { ...STYLE, css: 'bad' } as ProfileStyle }, testDb);
    expect(stub().profileStyle).toBeNull();
    await fed.hydrateReplicatedUserProfile(stub(), { profileStyle: STYLE }, testDb, { homeUserId: 'home-1', homeInstance: 'orbit.ddns.net', sourceInstance: 'https://orbit.ddns.net' });
    expect(stub().profileStyle).toBe(encodeProfileStyle(STYLE));
  });
  it('rejects spoofed/colliding/forwarded bootstrap ownership', async () => {
    const fed = await import('./federation.js');
    testDb.update(schema.users).set({ profileUpdatedAt: null }).where(eq(schema.users.id, 'stub-1')).run();
    for (const authority of [
      { homeUserId: 'home-1', homeInstance: 'evil.test', sourceInstance: 'evil.test' },
      { homeUserId: 'home-1', homeInstance: 'orbit.ddns.net', sourceInstance: 'evil.test' },
      { homeUserId: 'wrong-id', homeInstance: 'orbit.ddns.net', sourceInstance: 'orbit.ddns.net' },
    ]) {
      await fed.hydrateReplicatedUserProfile(stub(), { profileStyle: STYLE }, testDb, authority);
      expect(stub().profileStyle).toBeNull();
    }
  });
  it.each(['bootstrap', 'versioned'] as const)('commit-time fencing blocks delayed %s after a newer null reset', async (kind) => {
    const fed = await import('./federation.js');
    if (kind === 'bootstrap') testDb.update(schema.users).set({ profileUpdatedAt: null }).where(eq(schema.users.id, 'stub-1')).run();
    let release!: (response: Response) => void;
    const blocked = new Promise<Response>(resolve => { release = resolve; });
    let reached!: () => void;
    const started = new Promise<void>(resolve => { reached = resolve; });
    vi.mocked(safeFetch).mockImplementationOnce(() => { reached(); return blocked; });
    const authority = { homeUserId: 'home-1', homeInstance: 'orbit.ddns.net', sourceInstance: 'https://orbit.ddns.net' };
    const event = styleEvent(2000, STYLE);
    event.profileUpdate!.avatar = 'https://orbit.ddns.net/slow-avatar.webp';
    const pending = kind === 'bootstrap'
      ? fed.hydrateReplicatedUserProfile(stub(), { avatar: event.profileUpdate!.avatar, profileStyle: STYLE }, testDb, authority)
      : fed.processProfileUpdateEvent(event, authority.sourceInstance, testDb, [], []);
    await started;
    await fed.processProfileUpdateEvent(styleEvent(3000, null), authority.sourceInstance, testDb, [], []);
    release(new Response(null, { status: 503 }));
    await pending;
    expect(stub().profileStyle).toBeNull();
    expect(stub().profileUpdatedAt).toBe(3000);
    expect(stub().avatar).toBeNull();
  });
  it('cannot commit delayed bootstrap into a rebound home identity', async () => {
    const fed = await import('./federation.js');
    testDb.update(schema.users).set({ profileUpdatedAt: null }).where(eq(schema.users.id, 'stub-1')).run();
    let release!: (response: Response) => void;
    const blocked = new Promise<Response>(resolve => { release = resolve; });
    let reached!: () => void;
    const started = new Promise<void>(resolve => { reached = resolve; });
    vi.mocked(safeFetch).mockImplementationOnce(() => { reached(); return blocked; });
    const pending = fed.hydrateReplicatedUserProfile(stub(), { avatar: 'https://orbit.ddns.net/slow.webp', profileStyle: STYLE }, testDb,
      { homeUserId: 'home-1', homeInstance: 'orbit.ddns.net', sourceInstance: 'https://orbit.ddns.net' });
    await started;
    testDb.update(schema.users).set({ homeUserId: 'replacement-home-id' }).where(eq(schema.users.id, 'stub-1')).run();
    release(new Response(null, { status: 503 }));
    await pending;
    expect(stub().homeUserId).toBe('replacement-home-id');
    expect(stub().profileStyle).toBeNull();
  });
  it('matches canonical home domain despite a native/global-ID collision', async () => {
    const fed = await import('./federation.js');
    testDb.insert(schema.users).values({ id: 'native-collision', username: 'native', passwordHash: 'x', homeUserId: 'home-1', createdAt: 1 }).run();
    testDb.insert(schema.users).values({ id: 'wrong-home', username: 'alice@other.test', passwordHash: 'x', homeUserId: 'home-1', homeInstance: 'other.test', createdAt: 1 }).run();
    await fed.processProfileUpdateEvent(styleEvent(2000, STYLE), 'orbit.ddns.net', testDb, [], []);
    expect(stub().profileStyle).toBe(encodeProfileStyle(STYLE));
    for (const id of ['native-collision', 'wrong-home']) {
      expect(testDb.select().from(schema.users).where(eq(schema.users.id, id)).get()!.profileStyle).toBeNull();
    }
  });
  it('does not let any peer overwrite a native or detached profile', async () => {
    const fed = await import('./federation.js');
    for (const update of [{ homeInstance: null }, { homeInstance: 'orbit.ddns.net', federationHomeOrphaned: 1 }]) {
      testDb.update(schema.users).set(update).where(eq(schema.users.id, 'stub-1')).run();
      await fed.processProfileUpdateEvent(styleEvent(2000, STYLE), 'orbit.ddns.net', testDb, [], []);
      expect(stub().profileStyle).toBeNull();
    }
  });
  it.each([NaN, Infinity, -1, 0, 2.5, Number.MAX_SAFE_INTEGER + 1])('rejects invalid profile version %s without mutation', async (ts) => {
    const fed = await import('./federation.js');
    const rejected: Array<{ messageId: string; reason: string }> = [];
    await fed.processProfileUpdateEvent(styleEvent(ts, STYLE), 'orbit.ddns.net', testDb, [], rejected);
    expect(rejected[0]?.reason).toBe('invalid_payload');
    expect(stub().profileUpdatedAt).toBe(1000);
  });
  it('rejects injected preset shape and wrong home attribution before mutation', async () => {
    const fed = await import('./federation.js');
    const rejected: Array<{ messageId: string; reason: string }> = [];
    await fed.processProfileUpdateEvent(styleEvent(2000, { ...STYLE, css: 'bad' } as ProfileStyle), 'orbit.ddns.net', testDb, [], rejected);
    await fed.processProfileUpdateEvent(styleEvent(3000, STYLE), 'evil.test', testDb, [], rejected);
    expect(rejected.map(r => r.reason)).toEqual(['invalid_payload', 'attribution_mismatch']);
    expect(stub().profileStyle).toBeNull();
  });
});

describe('processProfileUpdateEvent — displayName fallback', () => {
  it('falls back to username when home displayName is null', async () => {
    const fed = await import('./federation.js');
    const event: FederationRelayEvent = {
      eventType: 'profile_update',
      contextType: 'profile',
      messageId: 'm1',
      encryptionVersion: 0,
      timestamp: Date.now(),
      profileUpdate: {
        homeUserId: 'home-1',
        homeInstance: 'orbit.ddns.net',
        profileUpdatedAt: 2000,
        username: 'pbtest3',
        displayName: null,
        avatar: null,
        banner: null,
        accentColor: null,
        avatarColor: null,
        bio: null,
      },
    };
    const accepted: string[] = [];
    const rejected: Array<{ messageId: string; reason: string }> = [];
    await fed.processProfileUpdateEvent(event, 'orbit.ddns.net', testDb, accepted, rejected);

    expect(rejected).toEqual([]);
    expect(accepted).toEqual(['m1']);
    const row = testDb.select().from(schema.users).where(eq(schema.users.id, 'stub-1')).get();
    expect(row!.displayName).toBe('pbtest3'); // fell back to username, not clobbered to null
  });

  it('uses home displayName when provided (not the fallback)', async () => {
    const fed = await import('./federation.js');
    const event: FederationRelayEvent = {
      eventType: 'profile_update',
      contextType: 'profile',
      messageId: 'm2',
      encryptionVersion: 0,
      timestamp: Date.now(),
      profileUpdate: {
        homeUserId: 'home-1',
        homeInstance: 'orbit.ddns.net',
        profileUpdatedAt: 3000,
        username: 'pbtest3',
        displayName: 'Peter B.',
        avatar: null,
        banner: null,
        accentColor: null,
        avatarColor: null,
        bio: null,
      },
    };
    await fed.processProfileUpdateEvent(event, 'orbit.ddns.net', testDb, [], []);
    const row = testDb.select().from(schema.users).where(eq(schema.users.id, 'stub-1')).get();
    expect(row!.displayName).toBe('Peter B.');
  });
});

/**
 * Profile fields of a remote user change only through the home's versioned
 * `profile_update`. A snapshot relayed with a DM or friend event may be built
 * by a third instance from its own replica, and it carries no version, so
 * hydration only fills a field that is still empty and never flips one.
 */
describe('relayed profile snapshots never overwrite a stored field', () => {
  function userUpdatedCount(): number {
    return vi.mocked(connectionManager.sendToUser).mock.calls
      .filter(([, event]) => (event as { type: string }).type === 'user_updated')
      .length;
  }

  function stub(): typeof schema.users.$inferSelect {
    return testDb.select().from(schema.users).where(eq(schema.users.id, 'stub-1')).get()!;
  }

  beforeEach(() => {
    vi.mocked(connectionManager.sendToUser).mockClear();
    testDb.insert(schema.users).values({ id: 'local-anna', username: 'anna', passwordHash: 'x', createdAt: Date.now() }).run();
    testDb.insert(schema.friends).values({ userId: 'local-anna', friendId: 'stub-1', createdAt: Date.now() }).run();
  });

  it('a stale snapshot from a third instance does not flip avatarColor set by the home, and announces nothing', async () => {
    const fed = await import('./federation.js');
    await fed.processProfileUpdateEvent({
      eventType: 'profile_update',
      contextType: 'profile',
      messageId: 'pu-mint',
      encryptionVersion: 0,
      timestamp: Date.now(),
      profileUpdate: {
        homeUserId: 'home-1',
        homeInstance: 'orbit.ddns.net',
        profileUpdatedAt: 5000,
        username: 'pbtest3',
        displayName: 'pbtest3',
        avatar: null,
        banner: null,
        accentColor: null,
        avatarColor: 'mint',
        bio: null,
      },
    }, 'orbit.ddns.net', testDb, [], []);
    expect(stub().avatarColor).toBe('mint');
    vi.mocked(connectionManager.sendToUser).mockClear();

    // Messages alternate between the home (current colour) and a third
    // instance whose replica still holds the old one.
    for (const colour of ['rose', 'mint', 'rose', 'mint']) {
      await fed.hydrateReplicatedUserProfile(stub(), { username: 'pbtest3@orbit.ddns.net', avatarColor: colour }, testDb);
      expect(stub().avatarColor).toBe('mint');
    }
    expect(userUpdatedCount()).toBe(0);
  });

  it('an empty avatarColor is filled once from a snapshot and announced once', async () => {
    const fed = await import('./federation.js');
    // Hydration fills only a row the home has not answered with a version.
    testDb.update(schema.users).set({ profileUpdatedAt: null }).where(eq(schema.users.id, 'stub-1')).run();
    expect(stub().avatarColor).toBeNull();
    await fed.hydrateReplicatedUserProfile(stub(), { avatarColor: 'rose' }, testDb);
    expect(stub().avatarColor).toBe('rose');
    expect(userUpdatedCount()).toBe(1);

    await fed.hydrateReplicatedUserProfile(stub(), { avatarColor: 'mint' }, testDb);
    await fed.hydrateReplicatedUserProfile(stub(), { avatarColor: 'rose' }, testDb);
    expect(stub().avatarColor).toBe('rose');
    expect(userUpdatedCount()).toBe(1);
  });

  it('the home\'s newer profile_update still replaces avatarColor and announces it', async () => {
    const fed = await import('./federation.js');
    testDb.update(schema.users).set({ profileUpdatedAt: null }).where(eq(schema.users.id, 'stub-1')).run();
    await fed.hydrateReplicatedUserProfile(stub(), { avatarColor: 'rose' }, testDb);
    expect(stub().avatarColor).toBe('rose');
    vi.mocked(connectionManager.sendToUser).mockClear();
    await fed.processProfileUpdateEvent({
      eventType: 'profile_update',
      contextType: 'profile',
      messageId: 'pu-sky',
      encryptionVersion: 0,
      timestamp: Date.now(),
      profileUpdate: {
        homeUserId: 'home-1',
        homeInstance: 'orbit.ddns.net',
        profileUpdatedAt: 6000,
        username: 'pbtest3',
        displayName: 'pbtest3',
        avatar: null,
        banner: null,
        accentColor: null,
        avatarColor: 'sky',
        bio: null,
      },
    }, 'orbit.ddns.net', testDb, [], []);
    expect(stub().avatarColor).toBe('sky');
    expect(userUpdatedCount()).toBeGreaterThan(0);
  });
});
