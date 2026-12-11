import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '../db/schema.js';
import { CosmeticAssetValidationError, LocalCosmeticAssetStore, validateCosmeticAsset, validateAndStoreCosmeticAsset, type CosmeticAssetExt } from './cosmeticAssets.js';
import { JOIN_SOUNDS, isCosmeticAssetUrl } from '@backspace/shared';

const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));
const image = (width = 16, height = 8) => sharp({ create: { width, height, channels: 4, background: '#ff00ff' } });

let sqlite: Database.Database;
let dir: string;
let db: ReturnType<typeof drizzle<typeof schema>>;
let store: LocalCosmeticAssetStore;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cosmetic-assets-'));
  sqlite = new Database(':memory:');
  db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder });
  store = new LocalCosmeticAssetStore(dir);
  vi.stubEnv('COSMETIC_ASSET_BASE_URL', undefined);
});

afterEach(() => {
  sqlite.close();
  fs.rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

describe('LocalCosmeticAssetStore', () => {
  it.each(['png', 'webp'] as const)('validates, stores, and deduplicates %s assets', async ext => {
    const bytes = await image().toFormat(ext).toBuffer();
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    expect(await store.exists(sha256, ext)).toBe(false);
    const asset = await validateAndStoreCosmeticAsset(bytes, 'image', db, store);
    expect(asset).toMatchObject({ sha256, ext, kind: 'image', mimeType: `image/${ext}`, sizeBytes: bytes.length, width: 16, height: 8, frames: 1 });
    expect(await store.exists(sha256, ext)).toBe(true);
    expect((await store.stat(sha256, ext)).size).toBe(bytes.length);
    expect(fs.readFileSync(path.join(dir, 'cosmetics', `${sha256}.${ext}`))).toEqual(bytes);
    const chunks: Buffer[] = [];
    for await (const chunk of await store.createReadStream(sha256, ext, { start: 0, end: 7 })) chunks.push(chunk);
    expect(Buffer.concat(chunks)).toEqual(bytes.subarray(0, 8));
    expect(store.publicUrl(sha256, ext)).toBe(`/api/shop/assets/${sha256}.${ext}`);
    const now = vi.spyOn(Date, 'now').mockReturnValue(asset.createdAt + 1000);
    try {
      expect(await validateAndStoreCosmeticAsset(bytes, 'image', db, store)).toEqual(asset);
    } finally {
      now.mockRestore();
    }
    expect(db.select().from(schema.cosmeticAssets).all()).toEqual([asset]);
    expect(fs.readdirSync(path.join(dir, 'cosmetics'))).toEqual([`${sha256}.${ext}`]);
  });

  it.each(JOIN_SOUNDS)('accepts the bundled %s Ogg join sound', async id => {
    const bytes = fs.readFileSync(new URL(`../../../web/public/sounds/join_${id}.ogg`, import.meta.url));
    await expect(validateAndStoreCosmeticAsset(bytes, 'audio', db, store)).resolves.toMatchObject({ ext: 'ogg', sizeBytes: bytes.length });
    expect(await store.exists(createHash('sha256').update(bytes).digest('hex'), 'ogg')).toBe(true);
  });

  it('checks Ogg page framing and the audio identification packet', async () => {
    const valid = fs.readFileSync(new URL('../../../web/public/sounds/join_chime.ogg', import.meta.url));
    const changed = (offset: number, value: number) => {
      const bytes = Buffer.from(valid);
      bytes[offset] = value;
      return bytes;
    };
    for (const bytes of [Buffer.from('OggS'), valid.subarray(0, 27), valid.subarray(0, 40), valid.subarray(0, -1),
      changed(4, 1), changed(5, 0), changed(5, 3), changed(26, 0), changed(27, 255), changed(28, 0)]) {
      await expect(validateCosmeticAsset(bytes, 'audio')).rejects.toBeInstanceOf(CosmeticAssetValidationError);
    }
    // Real 20 ms mono Opus silence, encoded by ffmpeg/libopus (BOS, tags, audio).
    const opus = Buffer.from('T2dnUwACAAAAAAAAAAAxd5+TAAAAADTjc+YBE09wdXNIZWFkAQE4AYC7AAAAAABPZ2dTAAAAAAAAAAAAADF3n5MBAAAAhPGJXQE+T3B1c1RhZ3MNAAAATGF2ZjYzLjE2LjEwMAEAAAAdAAAAZW5jb2Rlcj1MYXZjNjMuMjQuMTAwIGxpYm9wdXNPZ2dTAAT4BAAAAAAAADF3n5MCAAAAejnFIAIDA/j//vj//g==', 'base64');
    await expect(validateAndStoreCosmeticAsset(opus, 'audio', db, store)).resolves.toMatchObject({ ext: 'ogg' });
    for (const stream of [valid, opus]) {
      const body = 27 + stream[26]!;
      const bosEnd = body + stream.subarray(27, body).reduce((sum, lace) => sum + lace, 0);
      const bos = stream.subarray(0, bosEnd);
      const wrongSerial = Buffer.from(stream);
      wrongSerial[bosEnd + 14] = wrongSerial[bosEnd + 14]! ^ 1;
      const emptyEos = Buffer.from(stream.subarray(0, 28));
      emptyEos[5] = 4;
      emptyEos.writeUInt32LE(1, 18);
      emptyEos[26] = 1;
      emptyEos[27] = 0;
      const secondBody = bosEnd + 27 + stream[bosEnd + 26]!;
      const secondEnd = secondBody + stream.subarray(bosEnd + 27, secondBody).reduce((sum, lace) => sum + lace, 0);
      const wrongSequence = Buffer.from(stream);
      wrongSequence.writeUInt32LE(2, bosEnd + 18);
      const wrongBosSequence = Buffer.from(stream);
      wrongBosSequence.writeUInt32LE(1, 18);
      const wrongContinuation = Buffer.from(stream);
      wrongContinuation[bosEnd + 5] = wrongContinuation[bosEnd + 5]! | 1;
      const earlyEos = Buffer.from(stream);
      earlyEos[bosEnd + 5] = earlyEos[bosEnd + 5]! | 4;
      for (const bytes of [bos, Buffer.concat([bos, Buffer.from('garbage')]), Buffer.concat([stream, Buffer.from('garbage')]),
        wrongSerial, Buffer.concat([bos, emptyEos]), stream.subarray(0, secondEnd), wrongSequence, wrongBosSequence, wrongContinuation, earlyEos]) {
        await expect(validateCosmeticAsset(bytes, 'audio')).rejects.toBeInstanceOf(CosmeticAssetValidationError);
      }
    }
    for (const invalid of [changed(39, 0), Buffer.from(valid).fill(0, 40, 44)]) {
      await expect(validateCosmeticAsset(invalid, 'audio')).rejects.toBeInstanceOf(CosmeticAssetValidationError);
    }
    for (const [offset, value] of [[36, 2], [37, 0]] as const) {
      const invalid = Buffer.from(opus);
      invalid[offset] = value;
      await expect(validateCosmeticAsset(invalid, 'audio')).rejects.toBeInstanceOf(CosmeticAssetValidationError);
    }
    for (const signature of ['Speex   ', '\x7fFLAC']) {
      const bytes = Buffer.from(opus);
      bytes.write(signature, 28, 'latin1');
      await expect(validateCosmeticAsset(bytes, 'audio')).rejects.toBeInstanceOf(CosmeticAssetValidationError);
    }
  });

  it('requires a continuation flag exactly when the previous page ends mid-packet', async () => {
    const valid = fs.readFileSync(new URL('../../../web/public/sounds/join_chime.ogg', import.meta.url));
    const body = 27 + valid[26]!;
    const bos = valid.subarray(0, body + valid.subarray(27, body).reduce((sum, lace) => sum + lace, 0));
    // Synthetic pages for the framing check only (no codec decoding or CRC check).
    const page = (sequence: number, flags: number, lace: number) => {
      const header = Buffer.from(bos.subarray(0, 28));
      header[5] = flags;
      header.writeUInt32LE(sequence, 18);
      header[26] = 1;
      header[27] = lace;
      return Buffer.concat([header, Buffer.alloc(lace)]);
    };
    await expect(validateCosmeticAsset(Buffer.concat([bos, page(1, 4, 1)]), 'audio')).resolves.toMatchObject({ ext: 'ogg' });
    await expect(validateCosmeticAsset(Buffer.concat([bos, page(1, 0, 255), page(2, 5, 1)]), 'audio')).resolves.toMatchObject({ ext: 'ogg' });
    await expect(validateCosmeticAsset(Buffer.concat([bos, page(1, 0, 255), page(2, 4, 1)]), 'audio')).rejects.toBeInstanceOf(CosmeticAssetValidationError);
    await expect(validateCosmeticAsset(Buffer.concat([bos, page(1, 4, 255)]), 'audio')).rejects.toBeInstanceOf(CosmeticAssetValidationError);
  });

  it('stores an existing Ogg join sound as audio', async () => {
    const bytes = fs.readFileSync(new URL('../../../web/public/sounds/join_chime.ogg', import.meta.url));
    const asset = await validateAndStoreCosmeticAsset(bytes, 'audio', db, store);
    expect(asset).toMatchObject({ kind: 'audio', ext: 'ogg', mimeType: 'audio/ogg', sizeBytes: bytes.length, width: null, height: null, frames: null });
    expect(fs.readFileSync(path.join(dir, 'cosmetics', `${asset.sha256}.ogg`))).toEqual(bytes);
    expect(db.select().from(schema.cosmeticAssets).all()).toEqual([asset]);
  });

  it('rejects invalid and unsupported files without publishing them', async () => {
    const validPng = await image().png().toBuffer();
    const invalid = [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'),
      Buffer.from('<html>not an image</html>'), Buffer.from('not an image'), Buffer.alloc(0),
      await image().gif().toBuffer(), Buffer.alloc(2 * 1024 * 1024 + 1), validPng.subarray(0, 40),
      await image(2049, 1).png().toBuffer(), await image(1, 2049).webp().toBuffer()];
    for (const bytes of invalid) {
      await expect(validateAndStoreCosmeticAsset(bytes, 'image', db, store)).rejects.toBeInstanceOf(CosmeticAssetValidationError);
    }
    for (const bytes of [Buffer.from('not Ogg'), validPng, Buffer.concat([Buffer.from('OggS'), Buffer.alloc(256 * 1024)])]) {
      await expect(validateAndStoreCosmeticAsset(bytes, 'audio', db, store)).rejects.toBeInstanceOf(CosmeticAssetValidationError);
    }
    expect(db.select().from(schema.cosmeticAssets).all()).toEqual([]);
    expect(fs.existsSync(path.join(dir, 'cosmetics'))).toBe(false);
  });

  it('rejects invalid filenames and mismatching hashes', async () => {
    const hash = 'a'.repeat(64);
    for (const [sha256, ext] of [['../x', 'png'], [hash, '../png'], [hash, 'svg'], [hash.toUpperCase(), 'png']] as const) {
      await expect(store.exists(sha256, ext as CosmeticAssetExt)).rejects.toBeInstanceOf(CosmeticAssetValidationError);
      expect(() => store.publicUrl(sha256, ext as CosmeticAssetExt)).toThrow(CosmeticAssetValidationError);
    }
    await expect(store.put(hash, 'png', Buffer.from('different bytes'))).rejects.toBeInstanceOf(CosmeticAssetValidationError);
    expect(fs.existsSync(path.join(dir, 'cosmetics'))).toBe(false);
  });

  it('uses only safe configured HTTP(S) origins for public URLs', () => {
    const hash = 'a'.repeat(64);
    const relative = `/api/shop/assets/${hash}.ogg`;
    for (const origin of ['https://cdn.example.test', 'http://localhost:8080/', 'http://127.0.0.1:8080', 'http://[::1]:8080']) {
      vi.stubEnv('COSMETIC_ASSET_BASE_URL', origin);
      expect(store.publicUrl(hash, 'ogg')).toBe(new URL(origin).origin + relative);
      expect(isCosmeticAssetUrl(store.publicUrl(hash, 'ogg'), 'audio')).toBe(true);
      expect(isCosmeticAssetUrl(store.publicUrl(hash, 'png'), 'image')).toBe(true);
    }
    for (const origin of ['javascript:alert(1)', '//cdn.example.test', 'https://user:pass@cdn.example.test', 'https://cdn.example.test/path', 'https://cdn.example.test?x=1', 'https://cdn.example.test#fragment', 'https://cdn.example.test\\x', 'not an origin', 'http://cdn.example.test', 'https://cdn.example.test:bad', 'https://cdn.example.test\n']) {
      vi.stubEnv('COSMETIC_ASSET_BASE_URL', origin);
      expect(store.publicUrl(hash, 'ogg')).toBe(relative);
      expect(isCosmeticAssetUrl(origin.replace(/\/$/, '') + relative, 'audio')).toBe(false);
    }
    expect(isCosmeticAssetUrl(relative, 'audio')).toBe(true);
    expect(isCosmeticAssetUrl(relative + '\n', 'audio')).toBe(false);
    expect(isCosmeticAssetUrl(relative, 'image')).toBe(false);
  });

  it('only accepts regular local assets and does not follow symbolic links', async () => {
    const bytes = await image().png().toBuffer();
    const hash = createHash('sha256').update(bytes).digest('hex');
    const filename = path.join(dir, 'cosmetics', `${hash}.png`);
    fs.mkdirSync(path.dirname(filename));
    const ordinaryFile = path.join(dir, 'ordinary.png');
    fs.writeFileSync(ordinaryFile, bytes);
    fs.symlinkSync(ordinaryFile, filename);
    expect(await store.exists(hash, 'png')).toBe(false);
    await expect(store.open(hash, 'png')).rejects.toThrow();
    await expect(store.put(hash, 'png', bytes)).rejects.toThrow();
    expect(fs.readFileSync(ordinaryFile)).toEqual(bytes);
    fs.unlinkSync(filename);
    fs.mkdirSync(filename);
    await expect(store.open(hash, 'png')).rejects.toThrow();
    fs.rmdirSync(filename);
    fs.writeFileSync(filename, Buffer.alloc(0));
    await expect(store.open(hash, 'png')).rejects.toThrow();
  });

  it('transfers the checked descriptor to its read stream or closes it explicitly', async () => {
    const bytes = await image().png().toBuffer();
    const hash = createHash('sha256').update(bytes).digest('hex');
    await store.put(hash, 'png', bytes);
    const opened = await store.open(hash, 'png');
    expect(opened.size).toBe(bytes.length);
    const stream = opened.createReadStream();
    opened.close(); // ownership has moved; must not close the stream's descriptor
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk);
    expect(Buffer.concat(chunks)).toEqual(bytes);
    const unused = await store.open(hash, 'png');
    unused.close();
    unused.close();
    expect(() => unused.createReadStream()).toThrow();
  });

  it('does not publish a row when writing fails', async () => {
    fs.writeFileSync(path.join(dir, 'cosmetics'), 'not a directory');
    await expect(validateAndStoreCosmeticAsset(await image().png().toBuffer(), 'image', db, store)).rejects.toThrow();
    expect(db.select().from(schema.cosmeticAssets).all()).toEqual([]);
  });
});
