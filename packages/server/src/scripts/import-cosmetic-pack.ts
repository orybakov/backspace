import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { importCosmeticPack, isSafePackAssetPath, MAX_PACK_ASSET_BYTES } from '../utils/cosmeticCatalog.js';
import { CosmeticAssetValidationError } from '../utils/cosmeticAssets.js';
import { closeDatabase } from '../db/index.js';

const MAX_MANIFEST_BYTES = 1024 * 1024;
const MAX_ASSET_BYTES = 2 * 1024 * 1024;
const MAX_PACK_BYTES = MAX_PACK_ASSET_BYTES;

function invalid(message: string): never {
  throw new CosmeticAssetValidationError(message);
}

/** Read a bounded regular file, never following pack-internal symlinks. */
function readPackFile(root: string, relative: string, maxBytes: number): Buffer {
  if (relative !== 'pack.json' && !isSafePackAssetPath(relative)) invalid('Unsafe cosmetic pack asset path');
  let filename = root;
  const parts = relative.split('/');
  for (const [index, part] of parts.entries()) {
    filename = path.join(filename, part);
    const stat = fs.lstatSync(filename);
    if (stat.isSymbolicLink() || (index === parts.length - 1 ? !stat.isFile() : !stat.isDirectory())) {
      invalid('Expected a regular cosmetic pack file, without symlinks');
    }
  }
  const resolved = fs.realpathSync(filename);
  if (resolved !== filename || path.relative(root, resolved).startsWith('..' + path.sep)) invalid('Cosmetic pack file lies outside pack directory');
  const checked = fs.lstatSync(filename);
  // O_NOFOLLOW guards the final path component; O_NONBLOCK prevents a swapped
  // pipe from blocking the process before fstat rejects it.
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.ino !== checked.ino || stat.dev !== checked.dev || fs.realpathSync(filename) !== filename ||
        stat.size <= 0 || stat.size > maxBytes) invalid('Cosmetic pack file is invalid or exceeds the size limit');
    // Limit the read even if the file grows after the size check.
    const bytes = Buffer.alloc(stat.size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const read = fs.readSync(fd, bytes, offset, bytes.length - offset, null);
      if (read === 0) break;
      offset += read;
    }
    if (offset !== stat.size) invalid('Cosmetic pack file changed while being read');
    return bytes.subarray(0, offset);
  } finally {
    fs.closeSync(fd);
  }
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

/** Locate asset references in manifest render fields only, not arbitrary files. */
function referencedPaths(manifest: unknown): Set<string> {
  const paths = new Set<string>();
  const add = (reference: unknown) => {
    if (reference === undefined || reference === null) return;
    if (typeof reference === 'string' && /^[0-9a-f]{64}$/.test(reference)) return;
    if (!isSafePackAssetPath(reference)) invalid('Unsafe cosmetic pack asset reference');
    paths.add(reference);
  };
  const root = record(manifest);
  if (!root) invalid('Expected a cosmetic pack manifest object');
  for (const entries of [root.collections, root.items]) {
    if (!Array.isArray(entries)) continue;
    for (const raw of entries) {
      const entry = record(raw);
      if (!entry) continue;
      add(entry.heroAsset);
      const spec = record(entry.renderSpec);
      if (spec) {
        for (const key of ['assetFile', 'smallAssetFile', 'previewFile', 'audioFile']) add(spec[key]);
      }
    }
  }
  return paths;
}

/** Read only the manifest and the binary files it references. */
export function loadCosmeticPackFromDir(packDir: string): { manifest: unknown; assets: Record<string, Buffer> } {
  try {
    const requested = path.resolve(packDir);
    if (!fs.lstatSync(requested).isDirectory()) invalid('Expected a cosmetic pack directory, without symlinks');
    const root = fs.realpathSync(requested);
    const manifest: unknown = JSON.parse(readPackFile(root, 'pack.json', MAX_MANIFEST_BYTES).toString('utf8'));
    const assets: Record<string, Buffer> = Object.create(null);
    let remaining = MAX_PACK_BYTES;
    for (const relative of referencedPaths(manifest)) {
      const bytes = readPackFile(root, relative, Math.min(MAX_ASSET_BYTES, remaining));
      assets[relative] = bytes;
      remaining -= bytes.length;
    }
    return { manifest, assets };
  } catch (err) {
    if (err instanceof CosmeticAssetValidationError) throw err;
    throw new CosmeticAssetValidationError('Could not read cosmetic pack manifest or referenced asset');
  }
}

async function main(): Promise<void> {
  const [packDir, ...extra] = process.argv.slice(2);
  if (!packDir || extra.length) throw new Error('Usage: import-cosmetic-pack <packDir>');
  try {
    const result = await importCosmeticPack(loadCosmeticPackFromDir(packDir));
    console.log(JSON.stringify(result, null, 2));
  } finally {
    closeDatabase();
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch(err => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
