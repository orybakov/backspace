import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { fileURLToPath } from 'node:url';
import * as schema from '../db/schema.js';
import { signJwt } from '../utils/auth.js';
import { connectionManager } from '../ws/handler.js';

let sqlite: Database.Database;
let db: ReturnType<typeof drizzle<typeof schema>>;
let app: FastifyInstance;

vi.mock('../db/index.js', () => ({ getDb: () => db, getRawDb: () => sqlite, schema }));
vi.mock('../ws/handler.js', () => ({ connectionManager: { sendToUser: vi.fn(), sendToSpace: vi.fn() } }));

const url = '/api/users/me/contact-aliases';
const auth = (id: string) => ({ authorization: `Bearer ${signJwt({ userId: id, username: id })}` });
const get = (id: string) => app.inject({ method: 'GET', url, headers: auth(id) });
const put = (id: string, target: string, payload: Record<string, unknown>) => app.inject({
  method: 'PUT', url: `${url}/${target}`, headers: auth(id), payload,
});

beforeEach(async () => {
  vi.clearAllMocks();
  sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)) });
  for (const id of ['alice', 'bob', 'carol']) {
    db.insert(schema.users).values({ id, username: id, passwordHash: 'unused', createdAt: 1 }).run();
  }
  db.insert(schema.users).values({
    id: 'stub-kai', username: 'remote-kai@friend.example', passwordHash: '!federation-replicated',
    homeInstance: 'friend.example', homeUserId: 'remote-kai', createdAt: 1,
  }).run();
  app = Fastify();
  const { userRoutes } = await import('./users.js');
  await app.register(userRoutes);
  await app.ready();
});

afterEach(async () => {
  await app?.close();
  sqlite?.close();
});

describe('private contact aliases', () => {
  it('lists, creates, replaces, and idempotently deletes aliases using local IDs including stubs', async () => {
    expect((await get('alice')).json()).toEqual({ aliases: {} });
    expect((await put('alice', 'bob', { alias: 'Боб' })).statusCode).toBe(204);
    expect((await put('alice', 'stub-kai', { alias: 'Kai' })).statusCode).toBe(204);
    expect((await get('alice')).json()).toEqual({ aliases: { bob: 'Боб', 'stub-kai': 'Kai' } });
    expect((await put('alice', 'bob', { alias: 'Robert' })).statusCode).toBe(204);
    expect((await get('alice')).json()).toEqual({ aliases: { bob: 'Robert', 'stub-kai': 'Kai' } });
    expect((await put('alice', 'bob', { alias: '' })).statusCode).toBe(204);
    expect((await put('alice', 'bob', { alias: '' })).statusCode).toBe(204);
    expect((await get('alice')).json()).toEqual({ aliases: { 'stub-kai': 'Kai' } });
    expect((await put('alice', 'remote-kai', { alias: 'Wrong ID' })).statusCode).toBe(404);
  });

  it('isolates owners and never changes public profiles or emits profile updates', async () => {
    const profile = () => app.inject({ method: 'GET', url: '/api/users/bob', headers: auth('carol') });
    const before = (await profile()).json();
    expect((await put('alice', 'bob', { alias: 'Secret A', ownerId: 'carol' })).statusCode).toBe(204);
    expect((await get('bob')).json()).toEqual({ aliases: {} });
    expect((await get('carol')).json()).toEqual({ aliases: {} });
    expect((await put('carol', 'bob', { alias: 'Secret C' })).statusCode).toBe(204);
    expect((await get('alice')).json()).toEqual({ aliases: { bob: 'Secret A' } });
    expect((await put('carol', 'bob', { alias: '' })).statusCode).toBe(204);
    expect((await get('alice')).json()).toEqual({ aliases: { bob: 'Secret A' } });
    expect((await profile()).json()).toEqual(before);
    expect((await get('alice')).headers['cache-control']).toBe('no-store');
    expect(connectionManager.sendToUser).not.toHaveBeenCalled();
    expect(connectionManager.sendToSpace).not.toHaveBeenCalled();
  });

  it('normalizes aliases and rejects excessive length, multiline text and control characters without overwriting', async () => {
    expect((await put('alice', 'bob', { alias: '  Bob  ' })).statusCode).toBe(204);
    expect((await get('alice')).json()).toEqual({ aliases: { bob: 'Bob' } });
    const boundary = 'а'.repeat(64);
    expect((await put('alice', 'bob', { alias: ` ${boundary} ` })).statusCode).toBe(204);
    for (const alias of ['a'.repeat(65), 'a\nb', 'a\rb', 'a\tb', 'a\u0000b', 'a\u007fb', 'a\u0085b', 'a\u2028b', 'a\u2029b', 'a\u202eb', 'a\u2066b', 'a\u200fb', 'Bob\n']) {
      const res = await put('alice', 'bob', { alias });
      expect(res.statusCode, JSON.stringify(alias)).toBe(400);
      expect(res.json().code).toBe('invalid_body');
    }
    expect((await get('alice')).json()).toEqual({ aliases: { bob: boundary } });
    expect((await put('alice', 'bob', { alias: ' \t\n\u00a0 ' })).statusCode).toBe(204);
    expect((await get('alice')).json()).toEqual({ aliases: {} });
  });

  it('requires authentication and string aliases; rejects unknown target IDs', async () => {
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(401);
    expect((await app.inject({ method: 'PUT', url: `${url}/bob`, payload: { alias: 'x' } })).statusCode).toBe(401);
    for (const payload of [{}, { alias: null }, { alias: 123 }, { alias: ['x'] }]) {
      expect((await put('alice', 'bob', payload)).statusCode).toBe(400);
    }
    expect((await put('alice', 'missing', { alias: 'x' })).statusCode).toBe(404);
    expect((await get('alice')).json()).toEqual({ aliases: {} });
  });
});
