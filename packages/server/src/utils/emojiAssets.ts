import fs from 'fs';
import { getOurOrigin } from './federationAuth.js';
import path from 'path';
import { and, eq, isNull, like, lte } from 'drizzle-orm';
import { customEmojiAssetIdsIn, customEmojiToken } from '@backspace/shared/src/emojis.js';
import { config } from '../config.js';
import { getDb, schema } from '../db/index.js';

export function emojiAssetDir(): string {
  return path.join(config.uploadDir, 'emojis');
}

export function emojiAssetPath(id: string): string {
  return path.join(emojiAssetDir(), `${id}.webp`);
}

export const EMOJI_RELEASE_GRACE_MS = 90 * 24 * 60 * 60 * 1000;

const EMOJI_TEMP_FILE_AGE_MS = 60 * 60 * 1000;

export function getReferencedEmojiAssetIds(): Set<string> {
  const db = getDb();
  const ids = new Set<string>();
  for (const row of db.select({ id: schema.spaceEmojis.assetId }).from(schema.spaceEmojis).all()) {
    ids.add(row.id);
  }
  const values = [
    ...db.select({ value: schema.messages.content }).from(schema.messages)
      .where(like(schema.messages.content, '%/api/emojis/assets/%')).all(),
    ...db.select({ value: schema.dmMessages.content }).from(schema.dmMessages)
      .where(like(schema.dmMessages.content, '%/api/emojis/assets/%')).all(),
    ...db.select({ value: schema.reactions.emoji }).from(schema.reactions)
      .where(like(schema.reactions.emoji, '<:%')).all(),
    ...db.select({ value: schema.dmReactions.emoji }).from(schema.dmReactions)
      .where(like(schema.dmReactions.emoji, '<:%')).all(),
  ];
  for (const { value } of values) {
    for (const id of customEmojiAssetIdsIn(value ?? '')) ids.add(id);
  }
  return ids;
}

export interface EmojiCleanupResult {
  deletedFiles: number;
  freedBytes: number;
  errors: string[];
}

function fileSize(filePath: string): number {
  try {
    return fs.statSync(filePath).size;
  } catch {
    return 0;
  }
}

export function cleanupUnusedEmojiAssets(dryRun: boolean, now: number = Date.now()): EmojiCleanupResult {
  const db = getDb();
  const result: EmojiCleanupResult = { deletedFiles: 0, freedBytes: 0, errors: [] };
  const referenced = getReferencedEmojiAssetIds();
  const candidates = db.select({ id: schema.emojiAssets.id }).from(schema.emojiAssets)
    .where(lte(schema.emojiAssets.releasedAt, now - EMOJI_RELEASE_GRACE_MS)).all()
    .map(row => row.id)
    .filter(id => !referenced.has(id));

  for (const id of candidates) {
    const filePath = emojiAssetPath(id);
    const size = fileSize(filePath);
    if (!dryRun) {
      try {
        fs.rmSync(filePath, { force: true });
      } catch (err) {
        result.errors.push(`Failed to delete emoji ${id}: ${(err as Error).message}`);
        continue;
      }
    }
    if (!dryRun) db.delete(schema.emojiAssets).where(eq(schema.emojiAssets.id, id)).run();
    if (size > 0) result.deletedFiles += 1;
    result.freedBytes += size;
  }

  let names: string[];
  try {
    names = fs.readdirSync(emojiAssetDir());
  } catch {
    names = [];
  }
  for (const name of names) {
    if (!name.endsWith('.tmp')) continue;
    const filePath = path.join(emojiAssetDir(), name);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(filePath);
    } catch {
      continue;
    }
    if (now - stat.mtimeMs < EMOJI_TEMP_FILE_AGE_MS) continue;
    if (!dryRun) {
      try {
        fs.rmSync(filePath, { force: true });
      } catch (err) {
        result.errors.push(`Failed to delete ${name}: ${(err as Error).message}`);
        continue;
      }
    }
    result.deletedFiles += 1;
    result.freedBytes += stat.size;
  }
  return result;
}

export function emojiTokenFor(name: string, id: string): string {
  return customEmojiToken(name, `${getOurOrigin()}/api/emojis/assets/${id}.webp`);
}

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export function releaseIfUnused(assetId: string, db: Db | Tx = getDb()) {
  if (!db.select().from(schema.spaceEmojis).where(eq(schema.spaceEmojis.assetId, assetId)).get()) {
    db.update(schema.emojiAssets).set({ releasedAt: Date.now() }).where(and(eq(schema.emojiAssets.id, assetId), isNull(schema.emojiAssets.releasedAt))).run();
  }
}

export function listSpaceEmojis(spaceId: string) {
  return getDb().select().from(schema.spaceEmojis).where(eq(schema.spaceEmojis.spaceId, spaceId)).all().map(row => ({ ...row, token: emojiTokenFor(row.name, row.assetId) }));
}
