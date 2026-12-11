import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';
import sharp from 'sharp';
import { eq } from 'drizzle-orm';
import { cosmeticAssetPublicOrigin } from '@backspace/shared';
import { config } from '../config.js';
import type { DBHandle } from '../db/index.js';
import { cosmeticAssets } from '../db/schema.js';

export type CosmeticAssetExt = 'webp' | 'png' | 'ogg';
export type CosmeticAssetKind = 'image' | 'audio';
export type CosmeticAsset = typeof cosmeticAssets.$inferSelect;

export interface OpenCosmeticAsset {
  size: number;
  // createReadStream transfers ownership to the stream; close() is otherwise required.
  createReadStream(range?: { start: number; end: number }): Readable;
  close(): void;
}

// Async storage operations leave room for a remote object-store adapter.
export interface CosmeticAssetStore {
  open(sha256: string, ext: CosmeticAssetExt): Promise<OpenCosmeticAsset>;
  put(sha256: string, ext: CosmeticAssetExt, bytes: Buffer): Promise<void>;
  exists(sha256: string, ext: CosmeticAssetExt): Promise<boolean>;
  stat(sha256: string, ext: CosmeticAssetExt): Promise<{ size: number }>;
  createReadStream(sha256: string, ext: CosmeticAssetExt, range?: { start: number; end: number }): Promise<Readable>;
  publicUrl(sha256: string, ext: CosmeticAssetExt): string;
}

export class CosmeticAssetValidationError extends Error {
  readonly code = 'cosmetic_pack_invalid';
  readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = 'CosmeticAssetValidationError';
  }
}

function assetFilename(sha256: string, ext: CosmeticAssetExt): string {
  if (!/^[0-9a-f]{64}$/.test(sha256) || !['webp', 'png', 'ogg'].includes(ext)) {
    throw new CosmeticAssetValidationError('Invalid cosmetic asset filename');
  }
  return `${sha256}.${ext}`;
}

export function isMissingCosmeticAsset(err: unknown): boolean {
  return err instanceof Error && 'code' in err && ['ENOENT', 'ENOTDIR', 'ELOOP'].some(code => code === err.code);
}

function notRegularFile(): NodeJS.ErrnoException {
  return Object.assign(new Error('Cosmetic asset is not a regular file'), { code: 'ENOENT' });
}

export class LocalCosmeticAssetStore implements CosmeticAssetStore {
  private readonly directory: string;

  constructor(uploadDir = config.uploadDir) {
    this.directory = path.join(uploadDir, 'cosmetics');
  }

  private filePath(sha256: string, ext: CosmeticAssetExt): string {
    return path.join(this.directory, assetFilename(sha256, ext));
  }

  async put(sha256: string, ext: CosmeticAssetExt, bytes: Buffer): Promise<void> {
    this.putSync(sha256, ext, bytes);
  }

  // Local catalog publication can hold a synchronous SQLite write transaction.
  // Return true only for a newly created physical path, not a reused path.
  putSync(sha256: string, ext: CosmeticAssetExt, bytes: Buffer): boolean {
    const filename = this.filePath(sha256, ext);
    if (createHash('sha256').update(bytes).digest('hex') !== sha256) {
      throw new CosmeticAssetValidationError('Cosmetic asset hash mismatch');
    }
    fs.mkdirSync(this.directory, { recursive: true });
    if (!fs.lstatSync(this.directory).isDirectory()) throw notRegularFile();
    const existing = fs.lstatSync(filename, { throwIfNoEntry: false });
    if (existing && !existing.isFile()) throw notRegularFile();
    const temporary = `${filename}.${randomUUID()}.tmp`;
    const fd = fs.openSync(temporary, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o644);
    try {
      try {
        fs.writeFileSync(fd, bytes);
      } finally {
        fs.closeSync(fd);
      }
      // Never overwrite a path that appeared after the existence check.
      // Existing regular assets can still be repaired atomically on re-import.
      if (existing) fs.renameSync(temporary, filename);
      else fs.linkSync(temporary, filename);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
    return !existing;
  }

  // Only call for a path created by this publication, under the catalog writer lock.
  removeCreatedSync(sha256: string, ext: CosmeticAssetExt): void {
    if (!fs.lstatSync(this.directory).isDirectory()) throw notRegularFile();
    fs.rmSync(this.filePath(sha256, ext), { force: true });
  }

  async open(sha256: string, ext: CosmeticAssetExt): Promise<OpenCosmeticAsset> {
    const filename = this.filePath(sha256, ext);
    if (!fs.lstatSync(this.directory).isDirectory()) throw notRegularFile();
    // O_NONBLOCK prevents a non-regular entry such as a FIFO from hanging open.
    const fd = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      const stat = fs.fstatSync(fd);
      if (!stat.isFile() || stat.size <= 0 || stat.size > (ext === 'ogg' ? MAX_AUDIO_BYTES : MAX_IMAGE_BYTES)) throw notRegularFile();
      let owned = true;
      return {
        size: stat.size,
        createReadStream(range) {
          if (!owned) throw new Error('Cosmetic asset descriptor is no longer available');
          const stream = fs.createReadStream(filename, { fd, autoClose: true, start: range?.start ?? 0, end: range?.end ?? stat.size - 1 });
          owned = false;
          return stream;
        },
        close() {
          if (owned) {
            owned = false;
            fs.closeSync(fd);
          }
        },
      };
    } catch (err) {
      fs.closeSync(fd);
      throw err;
    }
  }

  async exists(sha256: string, ext: CosmeticAssetExt): Promise<boolean> {
    try {
      const asset = await this.open(sha256, ext);
      asset.close();
      return true;
    } catch (err) {
      if (isMissingCosmeticAsset(err)) return false;
      throw err;
    }
  }

  async stat(sha256: string, ext: CosmeticAssetExt): Promise<{ size: number }> {
    const asset = await this.open(sha256, ext);
    try {
      return { size: asset.size };
    } finally {
      asset.close();
    }
  }

  async createReadStream(sha256: string, ext: CosmeticAssetExt, range?: { start: number; end: number }): Promise<Readable> {
    const asset = await this.open(sha256, ext);
    try {
      return asset.createReadStream(range);
    } finally {
      asset.close();
    }
  }

  publicUrl(sha256: string, ext: CosmeticAssetExt): string {
    return `${cosmeticAssetPublicOrigin(process.env.COSMETIC_ASSET_BASE_URL) ?? ''}/api/shop/assets/${assetFilename(sha256, ext)}`;
  }
}

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_AUDIO_BYTES = 256 * 1024;
const MAX_INPUT_PIXELS = 16_777_216;

// Validate page framing and the first (BOS) identification packet. This is a
// bounded container/codec check, not an audio decoder or CRC verification.
function isOggAudio(bytes: Buffer): boolean {
  if (bytes.length < 28 || bytes.length > MAX_AUDIO_BYTES) return false;
  const serial = bytes.readUInt32LE(14);
  let offset = 0;
  let pageCount = 0;
  let hasFollowingPayload = false;
  let previousEndedMidPacket = false;
  while (offset < bytes.length) {
    if (offset + 27 > bytes.length || !bytes.subarray(offset, offset + 4).equals(Buffer.from('OggS')) || bytes[offset + 4] !== 0) return false;
    const flags = bytes[offset + 5]!;
    if ((flags & ~7) !== 0 || (pageCount === 0 ? flags !== 2 : (flags & 2) !== 0)) return false;
    if (bytes.readUInt32LE(offset + 14) !== serial) return false;
    if (bytes.readUInt32LE(offset + 18) !== pageCount) return false;
    if (((flags & 1) !== 0) !== previousEndedMidPacket) return false;
    const segments = bytes[offset + 26]!;
    const body = offset + 27 + segments;
    if (segments === 0 || body > bytes.length) return false;
    let length = 0;
    let firstPacketLength: number | undefined;
    for (let i = offset + 27; i < body; i++) {
      const lace = bytes[i]!;
      length += lace;
      if (firstPacketLength === undefined && lace < 255) firstPacketLength = length;
    }
    const pageEnd = body + length;
    if (pageEnd > bytes.length) return false;
    if (((flags & 4) !== 0) !== (pageEnd === bytes.length)) return false;
    previousEndedMidPacket = bytes[body - 1] === 255;
    if (pageCount === 0) {
      if (!firstPacketLength) return false;
      const packet = bytes.subarray(body, body + firstPacketLength);
      const opus = packet.length >= 19 && packet.subarray(0, 8).equals(Buffer.from('OpusHead')) && packet[8] === 1 && packet[9]! > 0;
      const vorbis = packet.length >= 30 && packet.subarray(0, 7).equals(Buffer.from('\x01vorbis')) && packet.readUInt32LE(7) === 0 && packet[11]! > 0 && packet.readUInt32LE(12) > 0 && (packet[29]! & 1) === 1;
      if (!opus && !vorbis) return false;
    } else if (length > 0) {
      // An empty EOS page cannot turn an identification packet into a stream.
      hasFollowingPayload = true;
    }
    pageCount++;
    offset = pageEnd;
  }
  return offset === bytes.length && pageCount >= 2 && hasFollowingPayload && !previousEndedMidPacket;
}

export function defaultCosmeticAssetStore(): CosmeticAssetStore {
  return new LocalCosmeticAssetStore();
}

/** Pure validation, so pack imports can check every asset before publication. */
export async function validateCosmeticAsset(
  bytes: Buffer,
  expectedKind: CosmeticAssetKind,
): Promise<CosmeticAsset> {
  let ext: CosmeticAssetExt;
  let width: number | null = null;
  let height: number | null = null;
  let frames: number | null = null;

  if (expectedKind === 'image') {
    if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) {
      throw new CosmeticAssetValidationError('Cosmetic image exceeds size limit or is empty');
    }
    // Skip other decoders entirely, including SVG.
    const png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const webp = bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP';
    if (!png && !webp) throw new CosmeticAssetValidationError('Expected a PNG or WebP cosmetic image');
    try {
      const image = sharp(bytes, { animated: true, limitInputPixels: MAX_INPUT_PIXELS });
      const metadata = await image.metadata();
      if (metadata.format !== 'png' && metadata.format !== 'webp') {
        throw new CosmeticAssetValidationError('Expected a PNG or WebP cosmetic image');
      }
      ext = metadata.format;
      width = metadata.width ?? null;
      height = metadata.pageHeight ?? metadata.height ?? null;
      frames = metadata.pages ?? 1;
      if (!width || !height || width > 2048 || height > 2048 || frames < 1 || frames > 300 || width * height * frames > MAX_INPUT_PIXELS) {
        throw new CosmeticAssetValidationError('Cosmetic image exceeds dimension or frame limit');
      }
      // Metadata alone may succeed for truncated pixel data. Decode within
      // the pixel budget before accepting the original bytes.
      await image.raw().toBuffer();
    } catch (err) {
      if (err instanceof CosmeticAssetValidationError) throw err;
      throw new CosmeticAssetValidationError('Invalid cosmetic image');
    }
  } else if (expectedKind === 'audio') {
    if (!isOggAudio(bytes)) {
      throw new CosmeticAssetValidationError('Expected an Ogg cosmetic audio file of at most 256 KiB');
    }
    ext = 'ogg';
  } else {
    throw new CosmeticAssetValidationError('Invalid cosmetic asset kind');
  }

  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return {
    sha256, ext, kind: expectedKind, mimeType: ext === 'ogg' ? 'audio/ogg' : `image/${ext}`,
    sizeBytes: bytes.length, width, height, frames, createdAt: Date.now(),
  };
}

/** Validate before publishing a file or a row. Re-imports are content-addressed. */
export async function validateAndStoreCosmeticAsset(
  bytes: Buffer,
  expectedKind: CosmeticAssetKind,
  db: DBHandle,
  store: CosmeticAssetStore,
): Promise<CosmeticAsset> {
  const asset = await validateCosmeticAsset(bytes, expectedKind);
  const { sha256, ext } = asset;
  // Publish the complete file first: a failed write cannot leave a DB row
  // referring to a nonexistent file. A failed DB insert can be retried safely.
  await store.put(sha256, ext, bytes);
  db.insert(cosmeticAssets).values(asset).onConflictDoNothing().run();
  return db.select().from(cosmeticAssets).where(eq(cosmeticAssets.sha256, sha256)).get()!;
}
