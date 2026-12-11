import type { ShopClaimRequest } from '@backspace/shared';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { getDb, getRawDb, schema } from '../db/index.js';
import { recordMeaningfulActivity } from '../utils/foundersAnalytics.js';
import { authenticate, requireAdmin } from '../utils/auth.js';
import { sendError } from '../utils/httpErrors.js';
import { listUserInventory, claimFreeCosmetics } from '../utils/shopEntitlements.js';
import { importCosmeticPack, isSafePackAssetPath, listCatalogForScope, MAX_PACK_ASSET_BYTES } from '../utils/cosmeticCatalog.js';
import { CosmeticAssetValidationError, defaultCosmeticAssetStore, isMissingCosmeticAsset } from '../utils/cosmeticAssets.js';
import { connectionManager } from '../ws/handler.js';

const MAX_ASSET_BYTES = 2 * 1024 * 1024;
const MAX_PACK_BYTES = MAX_PACK_ASSET_BYTES;
const MAX_MANIFEST_BYTES = 1024 * 1024;
const MAX_IMPORT_BODY_BYTES = 18 * 1024 * 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function decodePackBody(body: unknown): { manifest: unknown; assets: Record<string, Buffer> } {
  if (!isRecord(body) || !isRecord(body.manifest) || !isRecord(body.assets) ||
      Buffer.byteLength(JSON.stringify(body.manifest)) > MAX_MANIFEST_BYTES) {
    throw new CosmeticAssetValidationError('Expected a manifest and an asset map');
  }
  const assets: Record<string, Buffer> = Object.create(null);
  let total = 0;
  for (const [filename, encoded] of Object.entries(body.assets)) {
    // Buffer.from itself accepts malformed base64, whitespace, missing padding,
    // and the URL-safe alphabet. Require a canonical standard-base64 spelling.
    if (!isSafePackAssetPath(filename) || typeof encoded !== 'string' || !encoded.length ||
        encoded.length > Math.ceil(MAX_ASSET_BYTES / 3) * 4 || encoded.length % 4 !== 0 ||
        /[^A-Za-z0-9+/=]/.test(encoded)) {
      throw new CosmeticAssetValidationError('Invalid encoded cosmetic asset');
    }
    const bytes = Buffer.from(encoded, 'base64');
    total += bytes.length;
    if (!bytes.length || bytes.length > MAX_ASSET_BYTES || total > MAX_PACK_BYTES || bytes.toString('base64') !== encoded) {
      throw new CosmeticAssetValidationError('Invalid base64 or cosmetic pack size');
    }
    assets[filename] = bytes;
  }
  return { manifest: body.manifest, assets };
}

function matchesEtag(header: string | undefined, etag: string): boolean {
  return Boolean(header?.split(',').some(value => value.trim() === '*' || value.trim().replace(/^W\//, '') === etag));
}

/** One byte range; suffix and open-ended forms are supported. */
function parseByteRange(header: string, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2]) || size <= 0) return null;
  const first = match[1] ? Number(match[1]) : null;
  const last = match[2] ? Number(match[2]) : null;
  if ((first !== null && !Number.isSafeInteger(first)) || (last !== null && !Number.isSafeInteger(last))) return null;
  if (first === null) {
    if (last === null || last === 0) return null;
    return { start: Math.max(0, size - last), end: size - 1 };
  }
  if (first >= size || (last !== null && last < first)) return null;
  return { start: first, end: last === null ? size - 1 : Math.min(size - 1, last) };
}

export async function shopRoutes(app: FastifyInstance): Promise<void> {
  // v is an optional cache-busting hint; the current catalog is authoritative.
  app.get<{ Querystring: { scope?: unknown; v?: string } }>('/api/shop/catalog', async (request, reply) => {
    const scope = request.query.scope ?? 'user';
    if (scope !== 'user' && scope !== 'space') return sendError(reply, 400, 'validation_failed');
    const catalog = listCatalogForScope(scope, getDb());
    const etag = `"${catalog.version}"`;
    reply.header('ETag', etag).header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    if (matchesEtag(request.headers['if-none-match'], etag)) return reply.code(304).send();
    return reply.send(catalog);
  });

  app.route<{ Params: { filename: string } }>({ method: ['GET', 'HEAD'], url: '/api/shop/assets/:filename', exposeHeadRoute: false, handler: async (request, reply) => {
    const match = /^([0-9a-f]{64})\.(webp|png|ogg)$/.exec(request.params.filename);
    if (!match || match[0] !== request.params.filename) return sendError(reply, 404, 'file_not_found');
    const asset = getDb().select().from(schema.cosmeticAssets).where(eq(schema.cosmeticAssets.sha256, match[1]!)).get();
    if (!asset || asset.ext !== match[2]) return sendError(reply, 404, 'file_not_found');

    const store = defaultCosmeticAssetStore();
    let opened;
    try {
      opened = await store.open(asset.sha256, asset.ext);
    } catch (err) {
      if (isMissingCosmeticAsset(err)) return sendError(reply, 404, 'file_not_found');
      throw err;
    }
    try {
      const { size } = opened;
      if (size !== asset.sizeBytes || size <= 0) return sendError(reply, 404, 'file_not_found');
      const etag = `"${asset.sha256}"`;
      const headers = {
        'Cache-Control': 'public, max-age=31536000, immutable',
        'ETag': etag,
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'",
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Accept-Ranges': 'bytes',
      };
      if (matchesEtag(request.headers['if-none-match'], etag)) return reply.headers(headers).code(304).send();

      const rangeHeader = request.headers.range;
      let range: { start: number; end: number } | undefined;
      // A stale If-Range validator asks for the full current representation instead.
      if (rangeHeader && (!request.headers['if-range'] || request.headers['if-range'] === etag)) {
        const parsed = parseByteRange(rangeHeader, size);
        if (!parsed) return reply.headers(headers).header('Content-Range', `bytes */${size}`).code(416).send();
        range = parsed;
      }
      // Only known image/audio MIME types; never use request-controlled MIME.
      const mime = asset.mimeType;
      reply.headers(headers).type(mime).header('Content-Length', range ? range.end - range.start + 1 : size);
      if (range) reply.code(206).header('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
      if (request.method === 'HEAD') return reply.send();
      const stream = opened.createReadStream(range);
      try {
        return reply.send(stream);
      } catch (err) {
        stream.destroy();
        throw err;
      }
    } finally {
      // After stream creation, the stream itself owns and closes the descriptor.
      opened.close();
    }
  } });

  app.post('/api/admin/shop/packs', {
    preHandler: [authenticate, requireAdmin],
    bodyLimit: MAX_IMPORT_BODY_BYTES,
  }, async (request, reply) => {
    try {
      const result = await importCosmeticPack(decodePackBody(request.body), getDb());
      connectionManager.sendToAll({ type: 'shop_catalog_updated', version: result.version });
      return reply.code(200).send(result);
    } catch (err) {
      if (err instanceof CosmeticAssetValidationError) return sendError(reply, 400, err.code);
      throw err;
    }
  });

  app.get('/api/shop/inventory', { preHandler: [authenticate] }, async (request, reply) => {
    const db = getDb();
    const user = db.select().from(schema.users).where(eq(schema.users.id, request.userId)).get();
    if (!user) return sendError(reply, 404, 'user_not_found');
    if (user.isDeleted) return sendError(reply, 401, 'account_deleted');
    const isManagedReplica = Boolean(user.homeInstance && user.federationHomeOrphaned !== 1);
    return reply.code(200).send(listUserInventory(user.id, isManagedReplica ? null : user.cosmetics, db));
  });

  app.post('/api/shop/claim', { preHandler: [authenticate] }, async (request, reply) => {
    const db = getDb();
    const user = db.select().from(schema.users).where(eq(schema.users.id, request.userId)).get();
    if (!user) return sendError(reply, 404, 'user_not_found');
    if (user.isDeleted) return sendError(reply, 401, 'account_deleted');
    if (user.homeInstance && user.federationHomeOrphaned !== 1) return sendError(reply, 403, 'profile_managed_by_home');
    const result = claimFreeCosmetics(user.id, request.body as ShopClaimRequest, db);
    if (result === 'validation_failed') return sendError(reply, 400, result);
    if (result === 'cosmetic_claim_not_free') return sendError(reply, 403, result);
    if (result.newlyClaimed.length > 0) {
      recordMeaningfulActivity(getRawDb(), user.id, 'shop_claim');
    }
    return reply.code(200).send(result);
  });
}
