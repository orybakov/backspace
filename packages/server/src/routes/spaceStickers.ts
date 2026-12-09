import type { FastifyInstance, FastifyReply } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { createHash, randomUUID } from 'node:crypto';
import { renameSync, rmSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { MAX_SPACE_STICKERS, MAX_STICKER_BYTES, MAX_STICKER_NAME_LENGTH, normalizeStickerName } from '@backspace/shared/src/stickers.js';
import { getDb, schema } from '../db/index.js';
import { authenticate } from '../utils/auth.js';
import { isMember, hasPermission, PermissionBits } from '../utils/permissions.js';
import { stickerAssetDir, stickerAssetPath as assetPath, serializeSpaceSticker as serialize, listSpaceStickers as list } from '../utils/stickerAssets.js';
import { sendError } from '../utils/httpErrors.js';
import { encodeSticker, StickerImageError, uploadLimit } from './stickers.js';
import { generateSnowflake } from '../utils/snowflake.js';
import { connectionManager } from '../ws/handler.js';

function broadcast(spaceId: string) {
  connectionManager.sendToSpace(spaceId, { type: 'space_stickers_updated', spaceId, stickers: list(spaceId) });
}
function denied(reply: FastifyReply) {
  return sendError(reply, 403, 'missing_permission', { permission: 'MANAGE_EXPRESSIONS' });
}
function canManage(userId: string, spaceId: string) {
  return hasPermission(userId, spaceId, PermissionBits.MANAGE_EXPRESSIONS);
}
function find(spaceId: string, id: string) {
  return getDb().select().from(schema.spaceStickers).where(and(eq(schema.spaceStickers.spaceId, spaceId), eq(schema.spaceStickers.id, id))).get();
}
function checkNew(spaceId: string) {
  return list(spaceId).length >= MAX_SPACE_STICKERS;
}
function conflict(reply: FastifyReply) {
  return sendError(reply, 409, 'sticker_limit_reached', { max: MAX_SPACE_STICKERS });
}

export async function spaceStickerRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Params: { spaceId: string } }>('/api/spaces/:spaceId/stickers', { preHandler: authenticate }, async (request, reply) => {
    if (!isMember(request.params.spaceId, request.userId)) return denied(reply);
    return list(request.params.spaceId);
  });
  app.post<{ Params: { spaceId: string }; Body: { name: string; image: string } }>('/api/spaces/:spaceId/stickers', {
    preHandler: authenticate,
    bodyLimit: Math.ceil(MAX_STICKER_BYTES / 3) * 4 + 4096,
    schema: { body: { type: 'object', required: ['name', 'image'], additionalProperties: false, properties: { name: { type: 'string' }, image: { type: 'string' } } } },
  }, async (request, reply) => {
    const { spaceId } = request.params;
    if (!canManage(request.userId, spaceId)) return denied(reply);
    const name = normalizeStickerName(request.body.name);
    if (!name) return sendError(reply, 400, 'sticker_name_invalid', { max: MAX_STICKER_NAME_LENGTH });
    const initial = checkNew(spaceId);
    if (initial) return conflict(reply);
    if (!uploadLimit.consume(request.userId)) return sendError(reply, 429, 'rate_limited');
    const bytes = Buffer.from(request.body.image, 'base64');
    if (bytes.toString('base64') !== request.body.image) return sendError(reply, 400, 'sticker_invalid_image', { max: MAX_STICKER_BYTES / (1024 * 1024) });
    let encoded: Buffer;
    try { encoded = await encodeSticker(bytes); }
    catch (error) {
      if (error instanceof StickerImageError) return sendError(reply, 400, 'sticker_invalid_image', { max: MAX_STICKER_BYTES / (1024 * 1024) });
      throw error;
    }
    const assetId = createHash('sha256').update(encoded).digest('hex');
    await mkdir(stickerAssetDir(), { recursive: true });
    const temporaryPath = `${assetPath(assetId)}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporaryPath, encoded);
      // Recheck before publication, then publish and insert synchronously.
      const failure = checkNew(spaceId);
      if (failure) return conflict(reply);
      if (!canManage(request.userId, spaceId)) return denied(reply);
      const db = getDb();
      const now = Date.now();
      const row = { id: generateSnowflake(), spaceId, assetId, name, createdBy: request.userId, createdAt: now };
      // One transaction: a failed insert or rename leaves neither an unreferenced asset row nor a reset release date.
      db.transaction(tx => {
        tx.insert(schema.stickerAssets).values({ id: assetId, createdAt: now })
          .onConflictDoUpdate({ target: schema.stickerAssets.id, set: { createdAt: now } }).run();
        tx.insert(schema.spaceStickers).values(row).run();
        renameSync(temporaryPath, assetPath(assetId));
      });
      broadcast(spaceId);
      return serialize(row);
    } finally {
      rmSync(temporaryPath, { force: true });
    }
  });
  app.patch<{ Params: { spaceId: string; stickerId: string }; Body: { name: string } }>('/api/spaces/:spaceId/stickers/:stickerId', {
    preHandler: authenticate,
    schema: { body: { type: 'object', required: ['name'], additionalProperties: false, properties: { name: { type: 'string' } } } },
  }, async (request, reply) => {
    const { spaceId, stickerId } = request.params;
    if (!canManage(request.userId, spaceId)) return denied(reply);
    const row = find(spaceId, stickerId);
    if (!row) return sendError(reply, 404, 'sticker_not_found');
    const name = normalizeStickerName(request.body.name);
    if (!name) return sendError(reply, 400, 'sticker_name_invalid', { max: MAX_STICKER_NAME_LENGTH });
    getDb().update(schema.spaceStickers).set({ name }).where(eq(schema.spaceStickers.id, stickerId)).run();
    broadcast(spaceId);
    return serialize({ ...row, name });
  });
  app.delete<{ Params: { spaceId: string; stickerId: string } }>('/api/spaces/:spaceId/stickers/:stickerId', { preHandler: authenticate }, async (request, reply) => {
    const { spaceId, stickerId } = request.params;
    if (!canManage(request.userId, spaceId)) return denied(reply);
    const row = find(spaceId, stickerId);
    if (!row) return sendError(reply, 404, 'sticker_not_found');
    getDb().delete(schema.spaceStickers).where(eq(schema.spaceStickers.id, stickerId)).run();
    broadcast(spaceId);
    return { success: true };
  });

}
