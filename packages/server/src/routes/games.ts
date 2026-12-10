import type { FastifyInstance } from 'fastify';
import { authenticate } from '../utils/auth.js';
import { sendError } from '../utils/httpErrors.js';

const STORE = 'https://store.steampowered.com';
const ART_HOSTS = new Set(['shared.akamai.steamstatic.com', 'shared.fastly.steamstatic.com', 'shared.cloudflare.steamstatic.com', 'cdn.akamai.steamstatic.com', 'cdn.cloudflare.steamstatic.com']);
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const MAX_ART_BYTES = 128 * 1024;
interface Game { id: number; title: string }

class Cache<K, V> {
  private readonly entries = new Map<K, { value: V; expires: number }>();
  constructor(private readonly max: number) {}
  get(key: K): V | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    if (entry.expires <= Date.now()) return undefined;
    this.entries.set(key, entry);
    return entry.value;
  }
  set(key: K, value: V, ttl: number): void {
    this.entries.delete(key);
    this.entries.set(key, { value, expires: Date.now() + ttl });
    if (this.entries.size > this.max) this.entries.delete(this.entries.keys().next().value!);
  }
}

function validId(id: unknown): id is number {
  return typeof id === 'number' && Number.isInteger(id) && id > 0 && id <= 0xffffffff;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : undefined;
}

// Both old and new Steam listings use a capsule filename; the latter have a
// content hash in the path. Never follow arbitrary URLs or forward query data.
function artUrl(value: unknown, id: number): string | undefined {
  if (typeof value !== 'string' || value.length > 512) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !ART_HOSTS.has(url.hostname) || url.port || url.username || url.password) return undefined;
    if (!new RegExp(`^/(?:store_item_assets/steam/|steam/)?apps/${id}/(?:[a-f0-9]{40}/)?capsule_(?:231x87|184x69)\\.jpg$`).test(url.pathname)) return undefined;
    return `${url.origin}${url.pathname}`;
  } catch { return undefined; }
}

class UpstreamError extends Error {}
async function fetchBytes(url: string, max: number, accept: string): Promise<Buffer | null> {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000), headers: { Accept: accept } });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 404) return null;
    throw new UpstreamError();
  }
  if (response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== accept || Number(response.headers.get('content-length')) > max || !response.body) {
    await response.body?.cancel();
    throw new UpstreamError();
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) throw new UpstreamError();
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } finally { await reader.cancel().catch(() => {}); }
}

async function json(url: string): Promise<unknown> {
  const bytes = await fetchBytes(url, 512 * 1024, 'application/json');
  if (!bytes) throw new UpstreamError();
  return JSON.parse(bytes.toString('utf8')) as unknown;
}

// A shared upstream budget bounds cache misses even across different clients.
export async function gameRoutes(app: FastifyInstance): Promise<void> {
  const searches = new Cache<string, Game[]>(512);
  const assets = new Cache<number, string>(2048);
  const covers = new Cache<number, Buffer | null>(256);
  const searchPending = new Map<string, Promise<Game[]>>();
  const artPending = new Map<number, Promise<Buffer | null>>();
  let active = 0;
  let tokens = 120;
  let refilledAt = Date.now();
  async function bounded<T>(work: () => Promise<T>): Promise<T> {
    const now = Date.now();
    tokens = Math.min(120, tokens + Math.max(0, now - refilledAt) * 120 / MINUTE);
    refilledAt = now;
    if (active >= 8 || tokens < 1) throw new UpstreamError();
    tokens--;
    active++;
    try { return await work(); } finally { active--; }
  }

  app.get<{ Querystring: { q?: string } }>('/api/games/search', {
    preHandler: authenticate,
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    if (typeof request.query.q !== 'string' || request.query.q.length > 100) return sendError(reply, 400, 'validation_failed');
    const q = request.query.q.trim();
    if (q.length < 2) return { games: [] };
    const key = q.toLowerCase();
    const cached = searches.get(key);
    if (cached) return { games: cached };
    try {
      let pending = searchPending.get(key);
      if (!pending) {
        pending = bounded(async () => {
          const data = record(await json(`${STORE}/api/storesearch/?${new URLSearchParams({ term: q, l: 'english', cc: 'us' })}`));
          if (!Array.isArray(data?.items)) throw new UpstreamError();
          const games: Game[] = [];
          const seen = new Set<number>();
          for (const raw of data.items) {
            const item = record(raw);
            if (!item || item.type !== 'app' || !validId(item.id) || seen.has(item.id) || typeof item.name !== 'string' || !item.name.trim()) continue;
            seen.add(item.id);
            games.push({ id: item.id, title: item.name.slice(0, 200) });
            const asset = artUrl(item.tiny_image, item.id);
            if (asset) assets.set(item.id, asset, DAY);
            if (games.length >= 10) break;
          }
          searches.set(key, games, 5 * MINUTE);
          return games;
        }).finally(() => searchPending.delete(key));
        searchPending.set(key, pending);
      }
      return { games: await pending };
    } catch { return sendError(reply, 503, 'internal_error'); }
  });

  // Public by design: plain <img> loads cannot attach the bearer token. Only
  // numeric app IDs are accepted, and no client headers reach Steam.
  app.get<{ Params: { id: string } }>('/api/games/art/:id', {
    config: { rateLimit: { max: 90, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    if (!/^[1-9][0-9]{0,9}$/.test(request.params.id) || !validId(Number(request.params.id))) return sendError(reply, 400, 'validation_failed');
    const id = Number(request.params.id);
    try {
      let bytes = covers.get(id);
      if (bytes === undefined) {
        let pending = artPending.get(id);
        if (!pending) {
          pending = bounded(async () => {
            let asset = assets.get(id);
            if (!asset) {
              const details = record(await json(`${STORE}/api/appdetails?appids=${id}&filters=basic&l=english&cc=us`));
              const entry = record(details?.[String(id)]);
              const data = record(entry?.data);
              asset = entry?.success === true ? artUrl(data?.capsule_image, id) : undefined;
              if (asset) assets.set(id, asset, DAY);
            }
            const image = asset ? await fetchBytes(asset, MAX_ART_BYTES, 'image/jpeg') : null;
            if (image && (image.length < 4 || image[0] !== 0xff || image[1] !== 0xd8 || image[2] !== 0xff)) throw new UpstreamError();
            covers.set(id, image, image ? DAY : 5 * MINUTE);
            return image;
          }).finally(() => artPending.delete(id));
          artPending.set(id, pending);
        }
        bytes = await pending;
      }
      if (!bytes) return reply.header('Cache-Control', 'public, max-age=300').code(404).send();
      return reply.header('Cache-Control', 'public, max-age=86400').header('X-Content-Type-Options', 'nosniff').type('image/jpeg').send(bytes);
    } catch { return reply.header('Cache-Control', 'no-store').code(503).send(); }
  });
}
