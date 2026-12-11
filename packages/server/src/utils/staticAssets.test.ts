import { describe, expect, it } from 'vitest';
import { isStaticAssetRequest } from './staticAssets.js';

const req = (url: string, method = 'GET') => ({ method, url });

describe('isStaticAssetRequest', () => {
  it('exempts build output', () => {
    for (const url of ['/assets/authStore-CH-jGGms.js', '/assets/a.css?v=1', '/fonts/x.woff2', '/icons/icon-192.png',
      '/sounds/join.ogg', '/sw.js', '/sw-rollover.js', '/season.js', '/workbox-9c191d2f.js', '/manifest.webmanifest']) {
      expect(isStaticAssetRequest(req(url)), url).toBe(true);
    }
    expect(isStaticAssetRequest(req('/assets/a.js', 'HEAD'))).toBe(true);
  });

  it('exempts only immutable cosmetic asset GET and HEAD paths', () => {
    const hash = 'ab'.repeat(32);
    const base = `/api/shop/assets/${hash}`;
    for (const ext of ['webp', 'png', 'ogg']) {
      expect(isStaticAssetRequest(req(`${base}.${ext}`))).toBe(true);
      expect(isStaticAssetRequest(req(`${base}.${ext}?v=1`, 'HEAD'))).toBe(true);
      expect(isStaticAssetRequest(req(`${base}.${ext}`, 'POST'))).toBe(false);
    }
    for (const url of [`${base}.svg`, `${base}.gif`, `${base}.png/x`, `${base}.png.extra`,
      `/api/shop/assets/${hash.slice(1)}.png`, `/api/shop/assets/${hash}a.png`, `/api/shop/assets/${hash.toUpperCase()}.png`,
      `/api/shop/assets/../${hash}.png`, '/api/shop/assets/x', '/api/shop/catalog']) {
      expect(isStaticAssetRequest(req(url)), url).toBe(false);
    }
  });

  it('keeps API, uploads, downloads and writes limited', () => {
    for (const url of ['/api/health', '/api/assets/x', '/uploads/a.png', '/desktop/latest.yml', '/source/backspace-custom.tar.gz',
      '/', '/login', '/assets', '/sw.js.map/x', '/ws']) {
      expect(isStaticAssetRequest(req(url)), url).toBe(false);
    }
    expect(isStaticAssetRequest(req('/assets/a.js', 'POST'))).toBe(false);
  });
});
