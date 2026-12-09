/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';
import { devCspPreamble } from './src/build/devCsp';
import { preloadStartupChunks } from './src/build/startupChunks';
import { PRECACHE_GLOB_PATTERNS, PRECACHE_MAX_FILE_BYTES } from './src/build/precache';

const svgDir = path.resolve(import.meta.dirname, 'node_modules/@twemoji/svg');
// Twemoji is served as small raster images: Chrome keeps a whole SVG document per
// <img>, and the emoji picker's ~1900 SVGs took the tab to over 1 GB.
const TWEMOJI_SIZE = 96;
const TWEMOJI_WEBP = { quality: 90, alphaQuality: 100 };
const twemojiCache = path.resolve(import.meta.dirname, `node_modules/.cache/twemoji-webp-${TWEMOJI_SIZE}`);
// The cache key covers the SVG and every input of the conversion, so a changed
// source, sharp or setting never reuses a stale raster.
let converterFingerprint: string | undefined;
function converter(): string {
  const version = (pkg: string) => JSON.parse(readFileSync(path.resolve(import.meta.dirname, `node_modules/${pkg}/package.json`), 'utf8')).version;
  return converterFingerprint ??= JSON.stringify([version('sharp'), TWEMOJI_SIZE, TWEMOJI_WEBP]);
}
async function twemojiWebp(name: string): Promise<Buffer | null> {
  const svg = path.join(svgDir, `${name}.svg`);
  if (!existsSync(svg)) return null;
  const source = readFileSync(svg);
  const key = createHash('sha256').update(converter()).update(source).digest('hex').slice(0, 16);
  const cached = path.join(twemojiCache, `${name}.${key}.webp`);
  if (existsSync(cached)) return readFileSync(cached);
  const { default: sharp } = await import('sharp');
  const webp = await sharp(source, { density: 72 * TWEMOJI_SIZE / 36 }).resize(TWEMOJI_SIZE, TWEMOJI_SIZE).webp(TWEMOJI_WEBP).toBuffer();
  mkdirSync(twemojiCache, { recursive: true });
  // Publish atomically: an interrupted or concurrent build never leaves a partial file.
  const temporary = `${cached}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  writeFileSync(temporary, webp);
  renameSync(temporary, cached);
  return webp;
}
function twemojiAssets(): Plugin {
  return {
    name: 'self-hosted-twemoji',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const match = /^\/twemoji\/([a-f0-9-]+)\.webp(?:\?|$)/.exec(req.url ?? '');
        if (!match) return next();
        twemojiWebp(match[1]!).then(webp => {
          if (!webp) { res.statusCode = 404; res.end(); return; }
          res.setHeader('Content-Type', 'image/webp');
          res.end(webp);
        }, next);
      });
    },
    async generateBundle() {
      const names = readdirSync(svgDir).filter(file => file.endsWith('.svg')).map(file => file.slice(0, -4));
      for (let i = 0; i < names.length; i += 16) {
        await Promise.all(names.slice(i, i + 16).map(async name => {
          this.emitFile({ type: 'asset', fileName: `twemoji/${name}.webp`, source: (await twemojiWebp(name))! });
        }));
      }
    },
  };
}

export default defineConfig({
  plugins: [
    twemojiAssets(),
    devCspPreamble(),
    preloadStartupChunks(),
    react(),
    VitePWA({
      // 'prompt' keeps a new build waiting until SwAutoUpdate applies it, so an
      // update never reloads the page out from under a live voice session.
      registerType: 'prompt',
      includeAssets: ['icons/favicon.svg', 'icons/favicon-32.png', 'icons/favicon-16.png', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Shwift',
        short_name: 'Shwift',
        description: 'The self-hosted Discord and TeamSpeak alternative. HD voice, video, and screen share — open source and free (AGPL-3.0).',
        display: 'standalone',
        start_url: '/',
        theme_color: '#0B0B0E',
        background_color: '#0B0B0E',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api/, /^\/ws/, /^\/uploads/, /^\/desktop(\/|$)/, /^\/download(\/|$)/, /^\/source\//],
        // No skipWaiting: a new worker activates only on SwAutoUpdate's
        // SKIP_WAITING message. The one exception is replacing a worker from
        // before that flow, which public/sw-rollover.js handles.
        // clientsClaim only matters on the first install, where there is no
        // older worker to replace.
        importScripts: ['sw-rollover.js'],
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // The precached file types; the CI size check reads the same list.
        globPatterns: PRECACHE_GLOB_PATTERNS,
        // CI fails when a precached file nears this limit; see src/build/precache.ts.
        maximumFileSizeToCacheInBytes: PRECACHE_MAX_FILE_BYTES,
      },
    }),
  ],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
  resolve: {
    extensions: ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.mts', '.json'],
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3005',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:3005',
        ws: true,
      },
    },
  },
});
