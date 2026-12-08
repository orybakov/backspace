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

  it('keeps API, uploads, downloads and writes limited', () => {
    for (const url of ['/api/health', '/api/assets/x', '/uploads/a.png', '/desktop/latest.yml', '/source/backspace-custom.tar.gz',
      '/', '/login', '/assets', '/sw.js.map/x', '/ws']) {
      expect(isStaticAssetRequest(req(url)), url).toBe(false);
    }
    expect(isStaticAssetRequest(req('/assets/a.js', 'POST'))).toBe(false);
  });
});
