import type { FastifyRequest } from 'fastify';

const STATIC_ASSET_PATH = /^\/(?:(?:assets|fonts|icons|sounds|season|twemoji)\/[^?]+|sw\.js|sw-rollover\.js|season\.js|workbox-[\w-]+\.js|manifest\.webmanifest)(?:\?|$)/;

/** Backspace Custom: web build files the rate limiter does not count. */
export function isStaticAssetRequest(request: Pick<FastifyRequest, 'method' | 'url'>): boolean {
  return (request.method === 'GET' || request.method === 'HEAD') && STATIC_ASSET_PATH.test(request.url);
}
