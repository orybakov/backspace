import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { fileURLToPath } from 'node:url';
import * as schema from '../db/schema.js';
import { hashPassword, signJwt, verifyPassword } from '../utils/auth.js';
import { connectionManager } from '../ws/handler.js';
import { recoveryRoutes } from './recovery.js';

let sqlite: Database.Database;
let db: ReturnType<typeof drizzle<typeof schema>>;
let app: FastifyInstance;
let headers: { authorization: string };
const mail = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(null));
vi.mock('../db/index.js', () => ({ getDb: () => db, schema }));
vi.mock('../ws/handler.js', () => ({ connectionManager: { forceDisconnectUser: vi.fn() } }));
const base = '/api/auth/recovery';
const identity = { username: 'alice', email: 'alice@example.org' };
const currentPassword = 'current-test-password';
const newPassword = 'replacement-test-password';
function post(path: string, payload: Record<string, string>) {
  return app.inject({ method: 'POST', url: `${base}/${path}`, payload,
    headers: path === 'request' || path === 'reset' ? {} : headers });
}
function lastCode() {
  const body = JSON.parse(String(mail.mock.calls.at(-1)?.[1].body));
  return body.text.match(/Код: ([0-9a-f]{12})/)[1] as string;
}
async function bind() {
  expect((await post('bind', { ...identity, currentPassword })).statusCode).toBe(200);
  expect((await post('verify', { code: lastCode() })).json()).toEqual({ ok: true, email: identity.email });
}
beforeEach(async () => {
  vi.stubGlobal('fetch', mail.mockClear());
  vi.stubEnv('RECOVERY_RESEND_KEY', 'test');
  vi.stubEnv('RECOVERY_FROM', 'test@example.org');
  sqlite = new Database(':memory:');
  db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)) });
  db.insert(schema.users).values({ id: '1', username: identity.username, passwordHash: await hashPassword(currentPassword), createdAt: Date.now() }).run();
  headers = { authorization: `Bearer ${signJwt({ userId: '1', username: identity.username })}` };
  app = Fastify();
  await app.register(recoveryRoutes);
});
afterEach(async () => {
  await app.close();
  sqlite.close();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('requires password and mailbox proof; rejects replay and concurrent double use, revokes sessions', async () => {
  expect((await post('bind', { ...identity, currentPassword: 'wrong' })).statusCode).toBe(403);
  const unknown = await post('request', identity);
  expect(mail).not.toHaveBeenCalled();
  await bind();
  expect((await post('verify', { code: lastCode() })).statusCode).toBe(400);
  expect((await app.inject({ url: `${base}/email`, headers })).json()).toEqual({ email: identity.email });
  expect((await post('request', identity)).body).toBe(unknown.body);
  const reset = { ...identity, code: lastCode(), newPassword };
  const results = await Promise.all([post('reset', reset), post('reset', reset)]);
  expect(results.map(r => r.statusCode).sort()).toEqual([200, 400]);
  expect((await app.inject({ url: `${base}/email`, headers })).statusCode).toBe(401);
  expect(connectionManager.forceDisconnectUser).toHaveBeenCalledWith('1');
  expect(await verifyPassword(newPassword, db.select().from(schema.users).get()!.passwordHash)).toBe(true);
});

it('keeps unconfirmed addresses inactive and invalidates codes on unlink', async () => {
  await bind();
  await post('bind', { email: 'other@example.org', currentPassword });
  await post('request', { ...identity, email: 'other@example.org' });
  expect(mail).toHaveBeenCalledTimes(2);
  await post('request', identity);
  const code = lastCode();
  expect((await post('remove', { currentPassword })).statusCode).toBe(200);
  expect((await post('reset', { ...identity, code, newPassword })).statusCode).toBe(400);
  expect(db.select().from(schema.recoveryEmails).get()).toBeUndefined();
});

it('does not expose mail endpoints when no delivery provider is configured', async () => {
  await app.close();
  vi.stubEnv('RECOVERY_RESEND_KEY', '');
  app = Fastify();
  await app.register(recoveryRoutes);
  expect((await app.inject({ url: base })).json()).toEqual({ enabled: false });
  expect((await post('request', identity)).statusCode).toBe(404);
  expect(mail).not.toHaveBeenCalled();
});

it('invalidates pending codes after a separate password change', async () => {
  await bind();
  await post('request', identity);
  db.update(schema.users).set({ passwordHash: await hashPassword('changed-elsewhere') }).run();
  expect((await post('reset', { ...identity, code: lastCode(), newPassword })).statusCode).toBe(400);
});

it('preserves the previous code if resending fails', async () => {
  await post('bind', { ...identity, currentPassword });
  const code = lastCode();
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
  mail.mockResolvedValueOnce(new Response(null, { status: 503 }));
  expect((await post('bind', { ...identity, currentPassword })).statusCode).toBe(400);
  expect((await post('verify', { code })).statusCode).toBe(200);
});

it('expires codes and refuses replica and deleted accounts', async () => {
  await bind();
  await post('request', identity);
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 901_000);
  expect((await post('reset', { ...identity, code: lastCode(), newPassword })).statusCode).toBe(400);
  for (const change of [{ homeInstance: 'remote.example' }, { homeInstance: null, isDeleted: 1 }]) {
    db.update(schema.users).set(change).run();
    await post('request', identity);
  }
  expect(mail).toHaveBeenCalledTimes(2);
});
