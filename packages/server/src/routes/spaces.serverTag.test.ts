import { readCosmetics } from '@backspace/shared';
import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import Fastify, { type FastifyInstance } from 'fastify';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '../db/schema.js';
import { signJwt } from '../utils/auth.js';
import { PermissionBits } from '../utils/permissions.js';
import { setWorkerId } from '../utils/snowflake.js';

setWorkerId(1);
let sqlite: Database.Database;
let testDb: ReturnType<typeof drizzle<typeof schema>>;
let app: FastifyInstance;
const sendToUser = vi.fn();
const sendToSpace = vi.fn();
vi.mock('../db/index.js', () => ({ getDb: () => testDb, getRawDb: () => sqlite, schema }));
vi.mock('../ws/handler.js', () => ({ connectionManager: { announceSpaceAccessChange: vi.fn(), sendToSpace: (...args: unknown[]) => sendToSpace(...args), sendToUser: (...args: unknown[]) => sendToUser(...args) } }));
vi.mock('../ws/events.js', () => ({ checkVoicePermissions: vi.fn() }));

const tag = { text: 'TEST', badge: 'star', color: 'sky' };
const nextTag = { text: 'NEXT', badge: 'moon', color: 'rose' };
const auth = (id: string) => ({ Authorization: `Bearer ${signJwt({ userId: id, username: id })}` });
const patchSpace = (serverTag: unknown, id = 'owner') => app.inject({ method: 'PATCH', url: '/api/spaces/space', headers: auth(id), payload: { serverTag } });
const patchMe = (id: string, cosmetics: Record<string, unknown>) => app.inject({ method: 'PATCH', url: '/api/users/@me', headers: auth(id), payload: { cosmetics } });
const user = (id: string) => testDb.select().from(schema.users).where(eq(schema.users.id, id)).get()!;
const worn = (id: string) => readCosmetics(user(id).cosmetics)?.tag;
const stored = () => testDb.select().from(schema.spaces).where(eq(schema.spaces.id, 'space')).get()!.serverTag;

beforeEach(async () => {
  sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  testDb = drizzle(sqlite, { schema });
  migrate(testDb, { migrationsFolder: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../drizzle') });
  sendToUser.mockClear();
  sendToSpace.mockClear();
  for (const id of ['owner', 'manager', 'member', 'outsider']) {
    testDb.insert(schema.users).values({ id, username: id, passwordHash: 'x', createdAt: 1 }).run();
  }
  for (const id of ['space', 'untagged']) {
    testDb.insert(schema.spaces).values({ id, name: id, ownerId: 'owner', createdAt: 1 }).run();
    for (const userId of ['owner', 'manager', 'member']) {
      testDb.insert(schema.spaceMembers).values({ spaceId: id, userId, joinedAt: 1 }).run();
    }
  }
  testDb.insert(schema.roles).values({ id: 'manager-role', spaceId: 'space', name: 'Manager', permissions: PermissionBits.MANAGE_SPACE.toString(), position: 1, createdAt: 1 }).run();
  testDb.insert(schema.memberRoles).values({ spaceId: 'space', userId: 'manager', roleId: 'manager-role' }).run();
  app = Fastify();
  await app.register((await import('./spaces.js')).spaceRoutes);
  await app.register((await import('./users.js')).userRoutes);
});

afterEach(async () => {
  await app.close();
  sqlite.close();
});

describe('space tags', () => {
  it('allows the owner to configure and clear a normalized tag, visible to members', async () => {
    const response = await patchSpace({ ...tag, text: ' test ' });
    expect(response.statusCode).toBe(200);
    expect(response.json().serverTag).toEqual(tag);
    expect(JSON.parse(stored()!)).toEqual(tag);
    expect(sendToSpace).toHaveBeenCalledWith('space', { type: 'space_updated', space: expect.objectContaining({ serverTag: tag }) });
    const fetched = await app.inject({ url: '/api/spaces/space', headers: auth('member') });
    expect(fetched.json().serverTag).toEqual(tag);
    expect((await patchSpace(null)).json().serverTag).toBeNull();
    expect(stored()).toBeNull();
  });

  it.each(['manager', 'member', 'outsider'])('rejects tag configuration by %s', async (id) => {
    const response = await patchSpace(tag, id);
    expect(response.statusCode).toBe(403);
    expect(response.json().code).toBe('space_owner_only');
    expect(stored()).toBeNull();
    expect(sendToSpace).not.toHaveBeenCalled();
  });

  it.each([{ ...tag, text: 'TOOLONG' }, { ...tag, badge: 'unknown' }, { ...tag, color: 'unknown' }])('rejects invalid tags without persisting', async (invalid) => {
    const response = await patchSpace(invalid);
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('space_tag_invalid');
    expect(stored()).toBeNull();
    expect(sendToSpace).not.toHaveBeenCalled();
  });

  it('requires membership and an existing tag, and uses the stored snapshot instead of client fields', async () => {
    expect((await patchSpace(tag)).statusCode).toBe(200);
    for (const [id, spaceId] of [['outsider', 'space'], ['member', 'missing'], ['member', 'untagged']]) {
      const response = await patchMe(id!, { tag: { spaceId } });
      expect(response.statusCode).toBe(400);
      expect(response.json().code).toBe('tag_invalid');
      expect(worn(id!)).toBeUndefined();
    }
    const response = await patchMe('member', { tag: { spaceId: 'space', ...nextTag } });
    expect(response.statusCode).toBe(200);
    expect(response.json().cosmetics.tag).toEqual({ spaceId: 'space', ...tag });
    expect(worn('member')).toEqual({ spaceId: 'space', ...tag });
    expect((await patchMe('member', { tag: null })).statusCode).toBe(200);
    expect(worn('member')).toBeUndefined();
  });

  it('refreshes wearers on tag edits, clears them when the owner removes the tag, and broadcasts profile updates', async () => {
    expect((await patchSpace(tag)).statusCode).toBe(200);
    for (const id of ['manager', 'member']) expect((await patchMe(id, { tag: { spaceId: 'space' } })).statusCode).toBe(200);
    const before = user('member').profileUpdatedAt!;
    sendToUser.mockClear();
    expect((await patchSpace(nextTag)).statusCode).toBe(200);
    for (const id of ['manager', 'member']) expect(worn(id)).toEqual({ spaceId: 'space', ...nextTag });
    expect(user('member').profileUpdatedAt).toBeGreaterThan(before);
    expect(worn('owner')).toBeUndefined();
    expect(sendToUser).toHaveBeenCalledWith('member', { type: 'user_updated', user: expect.objectContaining({ id: 'member', cosmetics: expect.objectContaining({ tag: { spaceId: 'space', ...nextTag } }) }) });
    expect((await patchSpace(null)).statusCode).toBe(200);
    for (const id of ['manager', 'member']) expect(worn(id)).toBeUndefined();
  });

  it('removes the departing member’s worn tag but leaves other members’ tags untouched', async () => {
    expect((await patchSpace(tag)).statusCode).toBe(200);
    for (const id of ['manager', 'member']) expect((await patchMe(id, { tag: { spaceId: 'space' } })).statusCode).toBe(200);
    const before = user('member').profileUpdatedAt!;
    sendToUser.mockClear();
    const response = await app.inject({ method: 'DELETE', url: '/api/spaces/space/members/member', headers: auth('member') });
    expect(response.statusCode).toBe(200);
    expect(worn('member')).toBeUndefined();
    expect(user('member').profileUpdatedAt).toBeGreaterThan(before);
    expect(worn('manager')).toEqual({ spaceId: 'space', ...tag });
    expect(sendToUser).toHaveBeenCalledWith('member', { type: 'user_updated', user: expect.objectContaining({ id: 'member', cosmetics: null }) });
    expect((await patchMe('member', { tag: { spaceId: 'space' } })).statusCode).toBe(400);
  });
});
