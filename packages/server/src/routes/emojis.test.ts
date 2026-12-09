import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import * as schema from '../db/schema.js';
import { MAX_SPACE_EMOJIS } from '@backspace/shared/src/emojis.js';


const settings = vi.hoisted(() => ({ uploadDir: '' }));
let db: ReturnType<typeof drizzle<typeof schema>>;
let sqlite: Database.Database;
let app: FastifyInstance;
vi.mock('../db/index.js', () => ({ getDb: () => db, schema }));
vi.mock('../config.js', () => ({ config: settings }));
vi.mock('../utils/federationAuth.js', () => ({ getOurOrigin: () => 'https://chat.test' }));
vi.mock('../utils/auth.js', () => ({
  authenticate: async (request: { userId: string; headers: Record<string, string> }, reply: { code: (code: number) => { send: () => void } }) => {
    if (!request.headers.authorization) return reply.code(401).send();
    request.userId = request.headers.authorization;
  },
}));
vi.mock('../ws/handler.js', () => ({ connectionManager: { sendToSpace: vi.fn() } }));
import { emojiRoutes } from './emojis.js';
import { setWorkerId } from "../utils/snowflake.js";

beforeEach(async () => {
  setWorkerId(1);
  settings.uploadDir = await mkdtemp(path.join(tmpdir(), 'backspace-emojis-'));
  sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: path.resolve('drizzle') });
  for (const id of ['alice', 'bob']) {
    db.insert(schema.users).values({ id, username: id, passwordHash: 'test', createdAt: 1 }).run();
  }
  db.insert(schema.spaces).values({ id: 'space', name: 'Space', ownerId: 'alice', createdAt: 1 }).run();
  for (const userId of ['alice', 'bob']) db.insert(schema.spaceMembers).values({ spaceId: 'space', userId, joinedAt: 1 }).run();
  app = Fastify();
  await app.register(emojiRoutes);
});
afterEach(async () => {
  await app.close();
  sqlite.close();
  await rm(settings.uploadDir, { recursive: true, force: true });
});

const url = '/api/spaces/space/emojis';
async function upload(name = 'Happy', user = 'alice') {
  const frames = Buffer.alloc(8 * 16 * 4, 255);
  frames.fill(0, 8 * 8 * 4);
  const image = await sharp(frames, { raw: { width: 8, height: 16, channels: 4, pageHeight: 8 } }).gif({ delay: [100, 200], loop: 0 }).toBuffer();
  return app.inject({ method: 'POST', url, headers: { authorization: user }, payload: { name, image: image.toString('base64') } });
}
describe('space emojis', () => {
  it('requires permission, validates names and serves animated assets', async () => {
    expect((await upload('Happy', 'bob')).statusCode).toBe(403);
    expect((await upload('!')).json().code).toBe('emoji_name_invalid');
    const response = await upload();
    expect(response.statusCode, response.body).toBe(200);
    const emoji = response.json();
    expect((await upload()).json().code).toBe('emoji_name_taken');
    expect((await app.inject({ url, headers: { authorization: 'bob' } })).json()).toEqual([emoji]);
    const assetUrl = `/api/emojis/assets/${emoji.assetId}.webp`;
    const asset = await app.inject({ url: assetUrl });
    expect(asset.statusCode).toBe(200);
    expect((await sharp(asset.rawPayload, { animated: true }).metadata()).pages).toBe(2);
    expect((await app.inject({ url: '/api/emojis/assets/missing.webp' })).statusCode).toBe(404);
    const renamed = await app.inject({ method: 'PATCH', url: `${url}/${emoji.id}`, headers: { authorization: 'alice' }, payload: { name: 'NewName' } });
    expect(renamed.json().name).toBe('NewName');
    expect((await app.inject({ method: 'DELETE', url: `${url}/${emoji.id}`, headers: { authorization: 'alice' } })).statusCode).toBe(200);
    expect(db.select().from(schema.emojiAssets).get()?.releasedAt).not.toBeNull();
    expect((await app.inject({ url: assetUrl })).statusCode).toBe(200);
  });
  it('enforces the space limit', async () => {
    db.insert(schema.emojiAssets).values({ id: 'a', createdAt: 1 }).run();
    for (let i = 0; i < MAX_SPACE_EMOJIS; i++) db.insert(schema.spaceEmojis).values({ id: String(i), spaceId: 'space', assetId: 'a', name: `name${i}`, createdAt: 1 }).run();
    const result = await upload();
    expect(result.statusCode).toBe(409);
    expect(result.json()).toMatchObject({ code: 'emoji_limit_reached', details: { max: MAX_SPACE_EMOJIS } });
  });
  it('rolls back the asset and entry when publishing the file fails', async () => {
    const emoji = (await upload()).json();
    await app.inject({ method: 'DELETE', url: `${url}/${emoji.id}`, headers: { authorization: 'alice' } });
    const released = db.select().from(schema.emojiAssets).get()?.releasedAt;
    expect(released).not.toBeNull();
    // A non-empty directory at the final path makes the rename fail.
    const final = path.join(settings.uploadDir, 'emojis', `${emoji.assetId}.webp`);
    await rm(final);
    await mkdir(path.join(final, 'blocker'), { recursive: true });
    expect((await upload()).statusCode).toBe(500);
    expect(db.select().from(schema.emojiAssets).get()?.releasedAt).toBe(released);
    expect(db.select().from(schema.spaceEmojis).all()).toEqual([]);
    expect((await readdir(path.join(settings.uploadDir, 'emojis'))).filter(name => name.endsWith('.tmp'))).toEqual([]);
  });
});

it('rejects an animation with more than 300 frames', async () => {
  const frames = Buffer.alloc(301 * 3);
  for (let i = 0; i < 301; i++) frames[i * 3] = i % 2 ? 255 : 0;
  const image = await sharp(frames, { raw: { width: 1, height: 301, channels: 3, pageHeight: 1 } }).gif({ delay: 100 }).toBuffer();
  expect((await sharp(image, { animated: true }).metadata()).pages).toBe(301);
  const response = await app.inject({ method: 'POST', url, headers: { authorization: 'alice' }, payload: { name: 'Happy', image: image.toString('base64') } });
  expect(response.json().code).toBe('emoji_invalid_image');
});
