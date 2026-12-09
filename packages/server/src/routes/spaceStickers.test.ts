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
import { MAX_SPACE_STICKERS } from '@backspace/shared/src/stickers.js';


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
import { PermissionBits, permissionsToString } from '../utils/permissions.js';
import { stickerAssetDir } from '../utils/stickerAssets.js';
import { spaceStickerRoutes } from './spaceStickers.js';
import { stickerRoutes, _resetStickerUploadLimit } from './stickers.js';
import { connectionManager } from '../ws/handler.js';
import { setWorkerId } from "../utils/snowflake.js";

beforeEach(async () => {
  setWorkerId(1);
  _resetStickerUploadLimit();
  vi.clearAllMocks();
  settings.uploadDir = await mkdtemp(path.join(tmpdir(), 'backspace-stickers-'));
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
  await app.register(stickerRoutes);
  await app.register(spaceStickerRoutes);
});
afterEach(async () => {
  await app.close();
  sqlite.close();
  await rm(settings.uploadDir, { recursive: true, force: true });
});

const url = '/api/spaces/space/stickers';
async function upload(name = 'Happy', user = 'alice') {
  const frames = Buffer.alloc(8 * 16 * 4, 255);
  frames.fill(0, 8 * 8 * 4);
  const image = await sharp(frames, { raw: { width: 8, height: 16, channels: 4, pageHeight: 8 } }).gif({ delay: [100, 200], loop: 0 }).toBuffer();
  return app.inject({ method: 'POST', url, headers: { authorization: user }, payload: { name, image: image.toString('base64') } });
}
describe('space stickers', () => {
  it('requires permission, validates names and serves animated assets', async () => {
    expect((await upload('Happy', 'bob')).statusCode).toBe(403);
    expect((await upload(' ')).json().code).toBe('sticker_name_invalid');
    const response = await upload();
    expect(response.statusCode, response.body).toBe(200);
    const sticker = response.json();
    expect(connectionManager.sendToSpace).toHaveBeenLastCalledWith('space', { type: 'space_stickers_updated', spaceId: 'space', stickers: [sticker] });
    expect((await app.inject({ url, headers: { authorization: 'outsider' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'PATCH', url: `${url}/${sticker.id}`, headers: { authorization: 'bob' }, payload: { name: 'No' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'DELETE', url: `${url}/${sticker.id}`, headers: { authorization: 'bob' } })).statusCode).toBe(403);
    expect((await app.inject({ url, headers: { authorization: 'bob' } })).json()).toEqual([sticker]);
    const assetUrl = `/api/stickers/assets/${sticker.assetId}.webp`;
    const asset = await app.inject({ url: assetUrl });
    expect(asset.statusCode).toBe(200);
    expect((await sharp(asset.rawPayload, { animated: true }).metadata()).pages).toBe(2);
    expect((await app.inject({ url: '/api/stickers/assets/missing.webp' })).statusCode).toBe(404);
    const renamed = await app.inject({ method: 'PATCH', url: `${url}/${sticker.id}`, headers: { authorization: 'alice' }, payload: { name: 'NewName' } });
    expect(renamed.json().name).toBe('NewName');
    expect(renamed.json().token).toBe(sticker.token);
    expect(connectionManager.sendToSpace).toHaveBeenLastCalledWith('space', { type: 'space_stickers_updated', spaceId: 'space', stickers: [renamed.json()] });
    expect((await app.inject({ method: 'DELETE', url: `${url}/${sticker.id}`, headers: { authorization: 'alice' } })).statusCode).toBe(200);
    expect(connectionManager.sendToSpace).toHaveBeenLastCalledWith('space', { type: 'space_stickers_updated', spaceId: 'space', stickers: [] });
    expect(db.select().from(schema.stickerAssets).get()?.id).toBe(sticker.assetId);
    expect((await app.inject({ url: assetUrl })).statusCode).toBe(200);
  });
  it('allows a non-owner with MANAGE_EXPRESSIONS to upload', async () => {
    db.insert(schema.roles).values({ id: 'expressions', spaceId: 'space', name: 'Expressions', position: 1, permissions: permissionsToString(PermissionBits.MANAGE_EXPRESSIONS), createdAt: 1 }).run();
    db.insert(schema.memberRoles).values({ spaceId: 'space', userId: 'bob', roleId: 'expressions' }).run();
    const response = await upload('Happy', 'bob');
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({ name: 'Happy', createdBy: 'bob', spaceId: 'space' });
  });
  it('scopes sticker mutations to their space', async () => {
    db.insert(schema.spaces).values({ id: 'other', name: 'Other', ownerId: 'bob', createdAt: 1 }).run();
    db.insert(schema.stickerAssets).values({ id: 'a', createdAt: 1 }).run();
    const sticker = { id: 'other-sticker', spaceId: 'other', assetId: 'a', name: 'Original', createdBy: 'bob', createdAt: 1 };
    db.insert(schema.spaceStickers).values(sticker).run();
    expect((await app.inject({ method: 'PATCH', url: `${url}/${sticker.id}`, headers: { authorization: 'alice' }, payload: { name: 'Changed' } })).statusCode).toBe(404);
    expect(db.select().from(schema.spaceStickers).all()).toEqual([sticker]);
    expect((await app.inject({ method: 'DELETE', url: `${url}/${sticker.id}`, headers: { authorization: 'alice' } })).statusCode).toBe(404);
    expect(db.select().from(schema.spaceStickers).all()).toEqual([sticker]);
    expect(connectionManager.sendToSpace).not.toHaveBeenCalled();
  });
  it('enforces the space limit', async () => {
    await mkdir(stickerAssetDir(), { recursive: true });
    db.insert(schema.stickerAssets).values({ id: 'a', createdAt: 1 }).run();
    for (let i = 0; i < MAX_SPACE_STICKERS; i++) db.insert(schema.spaceStickers).values({ id: String(i), spaceId: 'space', assetId: 'a', name: `name${i}`, createdAt: 1 }).run();
    const result = await upload();
    expect(result.statusCode).toBe(409);
    expect(result.json()).toMatchObject({ code: 'sticker_limit_reached', details: { max: MAX_SPACE_STICKERS } });
    expect(await readdir(stickerAssetDir())).toEqual([]);
  });
});

it('rejects invalid and noncanonical image data', async () => {
  for (const image of ['invalid!', Buffer.from('not an image').toString('base64')]) {
    const response = await app.inject({ method: 'POST', url, headers: { authorization: 'alice' }, payload: { name: 'Happy', image } });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('sticker_invalid_image');
  }
  expect(connectionManager.sendToSpace).not.toHaveBeenCalled();
});
