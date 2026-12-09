import type { FastifyInstance, FastifyReply } from 'fastify';
import { and, eq, asc } from 'drizzle-orm';
import sharp from 'sharp';
import { createHash, randomUUID } from 'node:crypto';
import { renameSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { MAX_SPACE_EMOJIS, MAX_EMOJI_BYTES, MAX_EMOJI_DIMENSION, EMOJI_ASSET_ID_PATTERN, EMOJI_UPLOADS_PER_MINUTE, normalizeEmojiName, type SpaceEmoji } from '@backspace/shared/src/emojis.js';
import { getDb, schema } from '../db/index.js';
import { authenticate } from '../utils/auth.js';
import { isMember, hasPermission, PermissionBits } from '../utils/permissions.js';
import { emojiAssetDir, emojiAssetPath as assetPath, emojiTokenFor } from '../utils/emojiAssets.js';
import { sendError } from '../utils/httpErrors.js';
import { createFixedWindowLimit } from '../utils/fixedWindowLimit.js';
import { generateSnowflake } from '../utils/snowflake.js';
import { connectionManager } from '../ws/handler.js';

const MAX_DECODED_PIXELS = 16_777_216;
const uploadLimit = createFixedWindowLimit({ max: EMOJI_UPLOADS_PER_MINUTE, windowMs: 60_000 });
class EmojiImageError extends Error {}
function serialize(row: typeof schema.spaceEmojis.$inferSelect): SpaceEmoji {
  return { ...row, token: emojiTokenFor(row.name, row.assetId) };
}
function list(spaceId: string): SpaceEmoji[] {
  return getDb().select().from(schema.spaceEmojis).where(eq(schema.spaceEmojis.spaceId, spaceId))
    .orderBy(asc(schema.spaceEmojis.createdAt)).all().map(serialize);
}
function broadcast(spaceId: string) {
  connectionManager.sendToSpace(spaceId, { type: 'space_emojis_updated', spaceId, emojis: list(spaceId) });
}
function denied(reply: FastifyReply) {
  return sendError(reply, 403, 'missing_permission', { permission: 'MANAGE_EXPRESSIONS' });
}
function canManage(userId: string, spaceId: string) {
  return hasPermission(userId, spaceId, PermissionBits.MANAGE_EXPRESSIONS);
}
function find(spaceId: string, id: string) {
  return getDb().select().from(schema.spaceEmojis).where(and(eq(schema.spaceEmojis.spaceId, spaceId), eq(schema.spaceEmojis.id, id))).get();
}
function checkNew(spaceId: string, name: string) {
  const rows = list(spaceId);
  if (rows.some(row => row.name === name)) return 'emoji_name_taken' as const;
  if (rows.length >= MAX_SPACE_EMOJIS) return 'emoji_limit_reached' as const;
}
function conflict(reply: FastifyReply, code: 'emoji_name_taken' | 'emoji_limit_reached') {
  return sendError(reply, 409, code, code === 'emoji_limit_reached' ? { max: MAX_SPACE_EMOJIS } : undefined);
}

export async function encodeEmoji(bytes: Buffer): Promise<Buffer> {
  if (!bytes.length || bytes.length > MAX_EMOJI_BYTES) throw new EmojiImageError();
  let encoded: Buffer;
  try {
    const image = sharp(bytes, { animated: true, limitInputPixels: MAX_DECODED_PIXELS });
    const metadata = await image.metadata();
    if (!metadata.format || !['png', 'jpeg', 'webp', 'gif'].includes(metadata.format)) {
      throw new EmojiImageError();
    }
    encoded = await image.rotate()
      .resize(MAX_EMOJI_DIMENSION, MAX_EMOJI_DIMENSION, { fit: 'inside', withoutEnlargement: true })
      .webp().toBuffer();
  } catch (error) {
    // Sharp's own messages name decoder internals; the caller only needs to know the image was refused.
    if (error instanceof EmojiImageError) throw error;
    throw new EmojiImageError();
  }
  if (encoded.length > MAX_EMOJI_BYTES) throw new EmojiImageError();
  return encoded;
}

export async function emojiRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Params: { spaceId: string } }>('/api/spaces/:spaceId/emojis', { preHandler: authenticate }, async (request, reply) => {
    if (!isMember(request.params.spaceId, request.userId)) return denied(reply);
    return list(request.params.spaceId);
  });
  app.post<{ Params: { spaceId: string }; Body: { name: string; image: string } }>('/api/spaces/:spaceId/emojis', {
    preHandler: authenticate,
    bodyLimit: Math.ceil(MAX_EMOJI_BYTES / 3) * 4 + 4096,
    schema: { body: { type: 'object', required: ['name', 'image'], additionalProperties: false, properties: { name: { type: 'string' }, image: { type: 'string' } } } },
  }, async (request, reply) => {
    const { spaceId } = request.params;
    if (!canManage(request.userId, spaceId)) return denied(reply);
    const name = normalizeEmojiName(request.body.name);
    if (!name) return sendError(reply, 400, 'emoji_name_invalid');
    const initial = checkNew(spaceId, name);
    if (initial) return conflict(reply, initial);
    if (!uploadLimit.consume(request.userId)) return sendError(reply, 429, 'rate_limited');
    const bytes = Buffer.from(request.body.image, 'base64');
    if (bytes.toString('base64') !== request.body.image) return sendError(reply, 400, 'emoji_invalid_image', { max: MAX_EMOJI_BYTES / 1024 });
    let encoded: Buffer;
    try { encoded = await encodeEmoji(bytes); }
    catch (error) {
      if (error instanceof EmojiImageError) return sendError(reply, 400, 'emoji_invalid_image', { max: MAX_EMOJI_BYTES / 1024 });
      throw error;
    }
    const assetId = createHash('sha256').update(encoded).digest('hex');
    await mkdir(emojiAssetDir(), { recursive: true });
    const temporaryPath = `${assetPath(assetId)}.${randomUUID()}.tmp`;
    await writeFile(temporaryPath, encoded);
    // Publish and insert synchronously so a concurrent delete or janitor cannot race publication.
    const db = getDb();
    const now = Date.now();
    db.insert(schema.emojiAssets).values({ id: assetId, createdAt: now, releasedAt: null })
      .onConflictDoUpdate({ target: schema.emojiAssets.id, set: { createdAt: now, releasedAt: null } }).run();
    renameSync(temporaryPath, assetPath(assetId));
    const failure = checkNew(spaceId, name);
    if (failure || !canManage(request.userId, spaceId)) {
      releaseIfUnused(assetId);
      return failure ? conflict(reply, failure) : denied(reply);
    }
    const row = { id: generateSnowflake(), spaceId, assetId, name, createdBy: request.userId, createdAt: now };
    db.insert(schema.spaceEmojis).values(row).run();
    broadcast(spaceId);
    return serialize(row);
  });
  app.patch<{ Params: { spaceId: string; emojiId: string }; Body: { name: string } }>('/api/spaces/:spaceId/emojis/:emojiId', {
    preHandler: authenticate,
    schema: { body: { type: 'object', required: ['name'], additionalProperties: false, properties: { name: { type: 'string' } } } },
  }, async (request, reply) => {
    const { spaceId, emojiId } = request.params;
    if (!canManage(request.userId, spaceId)) return denied(reply);
    const row = find(spaceId, emojiId);
    if (!row) return sendError(reply, 404, 'emoji_not_found');
    const name = normalizeEmojiName(request.body.name);
    if (!name) return sendError(reply, 400, 'emoji_name_invalid');
    if (list(spaceId).some(emoji => emoji.id !== emojiId && emoji.name === name)) return conflict(reply, 'emoji_name_taken');
    getDb().update(schema.spaceEmojis).set({ name }).where(eq(schema.spaceEmojis.id, emojiId)).run();
    broadcast(spaceId);
    return serialize({ ...row, name });
  });
  app.delete<{ Params: { spaceId: string; emojiId: string } }>('/api/spaces/:spaceId/emojis/:emojiId', { preHandler: authenticate }, async (request, reply) => {
    const { spaceId, emojiId } = request.params;
    if (!canManage(request.userId, spaceId)) return denied(reply);
    const row = find(spaceId, emojiId);
    if (!row) return sendError(reply, 404, 'emoji_not_found');
    getDb().delete(schema.spaceEmojis).where(eq(schema.spaceEmojis.id, emojiId)).run();
    releaseIfUnused(row.assetId);
    broadcast(spaceId);
    return { success: true };
  });

  // Same public-link access policy as existing uploads. Never accept a filesystem path or remote URL.
  app.get<{ Params: { filename: string } }>('/api/emojis/assets/:filename', async (request, reply) => {
    const id = request.params.filename.replace(/\.webp$/, '');
    if (!EMOJI_ASSET_ID_PATTERN.test(id) || request.params.filename !== `${id}.webp`) {
      return sendError(reply, 404, 'emoji_not_found');
    }
    const asset = getDb().select().from(schema.emojiAssets).where(eq(schema.emojiAssets.id, id)).get();
    // Resolve from the canonical stored key, never from the request path parameter.
    if (!asset || !EMOJI_ASSET_ID_PATTERN.test(asset.id)) return sendError(reply, 404, 'emoji_not_found');
    let bytes: Buffer;
    try {
      bytes = await readFile(assetPath(asset.id));
    } catch (error) {
      // A row whose file is gone (removed by hand, or lost with a restore) is a missing sticker, not a server fault.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return sendError(reply, 404, 'emoji_not_found');
      throw error;
    }
    // The same sandbox as a served upload (routes/uploads.ts): the bytes are
    // always a re-encoded WebP, but the response never runs as a document.
    return reply.type('image/webp')
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .header('X-Content-Type-Options', 'nosniff')
      .header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'")
      .header('X-Frame-Options', 'DENY')
      .send(bytes);
  });
}

function releaseIfUnused(assetId: string) {
  const db = getDb();
  if (!db.select().from(schema.spaceEmojis).where(eq(schema.spaceEmojis.assetId, assetId)).get()) {
    db.update(schema.emojiAssets).set({ releasedAt: Date.now() }).where(eq(schema.emojiAssets.id, assetId)).run();
  }
}
