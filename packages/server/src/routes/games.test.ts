import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gameRoutes } from './games.js';

vi.mock('../utils/auth.js', () => ({
  authenticate: async (request: { headers: { authorization?: string } }, reply: { code: (n: number) => { send: () => void } }) => {
    if (!request.headers.authorization) reply.code(401).send();
  },
}));

const asset = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1422450/88b400eca727f0547232b49b3e62827f07900c77/capsule_231x87.jpg';
const jpeg = Buffer.from([255, 216, 255, 224, 0, 255, 217]);
const image = () => new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } });
const auth = { authorization: 'Bearer test' };

let app: ReturnType<typeof Fastify>;
const upstream = vi.fn<typeof fetch>();
beforeEach(async () => {
  vi.stubGlobal('fetch', upstream);
  upstream.mockReset();
  app = Fastify();
  await app.register(rateLimit, { max: 200 });
  await app.register(gameRoutes);
});
afterEach(async () => { await app.close(); vi.unstubAllGlobals(); });

describe('Steam games', () => {
  it('requires search auth and rejects invalid input without fetching', async () => {
    expect((await app.inject('/api/games/search?q=deadlock')).statusCode).toBe(401);
    expect((await app.inject({ url: '/api/games/search?q=' + 'a'.repeat(101), headers: auth })).statusCode).toBe(400);
    expect((await app.inject({ url: '/api/games/search?q=a&q=b', headers: auth })).statusCode).toBe(400);
    expect((await app.inject({ url: '/api/games/search?q=a', headers: auth })).json()).toEqual({ games: [] });
    expect((await app.inject('/api/games/art/4294967296')).statusCode).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('returns only id/title, caches search, and serves hashed capsule without auth or query trackers', async () => {
    upstream.mockResolvedValueOnce(Response.json({ items: [
      { type: 'app', name: 'Deadlock', id: 1422450, tiny_image: asset + '?t=1790716179' },
      { type: 'app', name: 'duplicate', id: 1422450 },
      { type: 'bundle', name: 'bundle', id: 2 },
      { type: 'app', name: 'invalid', id: '3' },
    ] })).mockResolvedValueOnce(image());
    const response = await app.inject({ url: '/api/games/search?q=Deadlock%20%26', headers: auth });
    expect(response.json()).toEqual({ games: [{ id: 1422450, title: 'Deadlock' }] });
    expect(upstream.mock.calls[0]?.[0]).toBe('https://store.steampowered.com/api/storesearch/?term=Deadlock+%26&l=english&cc=us');
    expect((await app.inject({ url: '/api/games/search?q=deadlock%20%26', headers: auth })).json()).toEqual(response.json());
    const cover = await app.inject('/api/games/art/1422450');
    expect(cover.statusCode).toBe(200);
    expect(cover.headers['content-type']).toBe('image/jpeg');
    expect(cover.rawPayload).toEqual(jpeg);
    expect(upstream.mock.calls[1]?.[0]).toBe(asset);
    expect(upstream.mock.calls[1]?.[1]).toMatchObject({ redirect: 'error', headers: { Accept: 'image/jpeg' } });
    await app.inject('/api/games/art/1422450');
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it('resolves uncached app IDs using real appdetails shape, and rejects untrusted hosts', async () => {
    upstream.mockResolvedValueOnce(Response.json({ '1422450': { success: true, data: { capsule_image: asset } } })).mockResolvedValueOnce(image());
    expect((await app.inject('/api/games/art/1422450')).statusCode).toBe(200);
    expect(upstream.mock.calls[0]?.[0]).toContain('/api/appdetails?appids=1422450&filters=basic');
    upstream.mockResolvedValueOnce(Response.json({ '5': { success: true, data: { capsule_image: 'https://evil.example/apps/5/capsule_231x87.jpg' } } }));
    expect((await app.inject('/api/games/art/5')).statusCode).toBe(404);
    expect(upstream).toHaveBeenCalledTimes(3);
  });

  it('rejects non-image and oversized payloads', async () => {
    upstream.mockResolvedValueOnce(Response.json({ '1422450': { success: true, data: { capsule_image: asset } } })).mockResolvedValueOnce(new Response('<html>bad</html>', { headers: { 'content-type': 'text/html' } }));
    expect((await app.inject('/api/games/art/1422450')).statusCode).toBe(503);
    upstream.mockResolvedValueOnce(new Response(new Uint8Array(128 * 1024 + 1), { headers: { 'content-type': 'image/jpeg' } }));
    expect((await app.inject('/api/games/art/1422450')).statusCode).toBe(503);
  });

  it('limits searches per IP', async () => {
    upstream.mockResolvedValue(Response.json({ items: [] }));
    for (let i = 0; i < 30; i++) expect((await app.inject({ url: '/api/games/search?q=game', headers: auth })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/games/search?q=game', headers: auth })).statusCode).toBe(429);
    expect(upstream).toHaveBeenCalledTimes(1);
  });
});
