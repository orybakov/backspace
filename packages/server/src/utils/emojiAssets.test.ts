import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import fs from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as schema from '../db/schema.js';

const settings = vi.hoisted(() => ({ uploadDir: '' }));
let db: ReturnType<typeof drizzle<typeof schema>>;
let sqlite: Database.Database;
vi.mock('../db/index.js', () => ({ getDb: () => db, schema }));
vi.mock('./federationAuth.js', () => ({ getOurOrigin: () => 'https://chat.test' }));
vi.mock('../config.js', () => ({ config: settings }));
import { cleanupUnusedEmojiAssets, emojiAssetDir, emojiAssetPath, EMOJI_RELEASE_GRACE_MS, releaseIfUnused } from './emojiAssets.js';

const NOW = 10 * EMOJI_RELEASE_GRACE_MS;
const OLD = NOW - EMOJI_RELEASE_GRACE_MS - 1;
const idOf = (n: number) => n.toString(16).padStart(64, '0');
const tokenOf = (id: string, origin = 'https://chat.test') => `<:name:${origin}/api/emojis/assets/${id}.webp>`;

function addAsset(id: string, createdAt = OLD): void {
  db.insert(schema.emojiAssets).values({ id, createdAt: 1, releasedAt: createdAt }).run();
  fs.writeFileSync(emojiAssetPath(id), Buffer.alloc(10));
}

beforeEach(async () => {
  settings.uploadDir = await mkdtemp(path.join(tmpdir(), 'backspace-emoji-janitor-'));
  fs.mkdirSync(emojiAssetDir(), { recursive: true });
  sqlite = new Database(':memory:');
  db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: path.resolve('drizzle') });
  sqlite.prepare("INSERT INTO users (id, username, password_hash, created_at) VALUES ('alice', 'alice', 'x', 1)").run();
  sqlite.prepare("INSERT INTO spaces (id, name, owner_id, created_at) VALUES ('space', 'Space', 'alice', 1)").run();
  sqlite.prepare("INSERT INTO channels (id, space_id, name, type, position, created_at) VALUES ('channel', 'space', 'general', 'text', 0, 1)").run();
  sqlite.prepare("INSERT INTO dm_channels (id, created_at) VALUES ('dm', 1)").run();
});

afterEach(async () => {
  sqlite.close();
  await rm(settings.uploadDir, { recursive: true, force: true });
});

describe('cleanupUnusedEmojiAssets', () => {
  it('keeps every asset something on this instance names and removes the rest', () => {
    for (let n = 1; n <= 7; n += 1) addAsset(idOf(n));
    db.insert(schema.spaceEmojis).values({ id: 'emoji', spaceId: 'space', assetId: idOf(1), name: 'Kept', createdAt: 1 }).run();
    sqlite.prepare("INSERT INTO messages (id, channel_id, user_id, content, created_at) VALUES ('m1', 'channel', 'alice', ?, 1)").run(tokenOf(idOf(2)));
    sqlite.prepare("INSERT INTO dm_messages (id, dm_channel_id, user_id, content, created_at) VALUES ('d1', 'dm', 'alice', ?, 1)").run(tokenOf(idOf(3), 'https://peer.test'));
    sqlite.prepare("INSERT INTO reactions (id, message_id, user_id, emoji, created_at) VALUES ('r1', 'm1', 'alice', ?, 1)").run(tokenOf(idOf(4)));
    sqlite.prepare("INSERT INTO dm_reactions (id, dm_message_id, user_id, emoji, created_at) VALUES ('r2', 'd1', 'alice', ?, 1)").run(tokenOf(idOf(5)));
    // A token embedded in surrounding text retains its asset.
    sqlite.prepare("INSERT INTO messages (id, channel_id, user_id, content, created_at) VALUES ('m2', 'channel', 'alice', ?, 1)").run(`look ${tokenOf(idOf(6))}`);

    const dry = cleanupUnusedEmojiAssets(true, NOW);
    expect(dry).toEqual({ deletedFiles: 1, freedBytes: 10, errors: [] });
    expect(fs.existsSync(emojiAssetPath(idOf(6)))).toBe(true);

    const result = cleanupUnusedEmojiAssets(false, NOW);
    expect(result).toEqual({ deletedFiles: 1, freedBytes: 10, errors: [] });
    for (const n of [1, 2, 3, 4, 5, 6]) expect(fs.existsSync(emojiAssetPath(idOf(n)))).toBe(true);
    for (const n of [7]) expect(fs.existsSync(emojiAssetPath(idOf(n)))).toBe(false);
    expect(db.select().from(schema.emojiAssets).all().map(row => row.id).sort()).toEqual([1, 2, 3, 4, 5, 6].map(idOf));
  });

  it('leaves assets inside the grace period alone', () => {
    addAsset(idOf(1), NOW - EMOJI_RELEASE_GRACE_MS + 1);
    expect(cleanupUnusedEmojiAssets(false, NOW).deletedFiles).toBe(0);
    expect(fs.existsSync(emojiAssetPath(idOf(1)))).toBe(true);
  });

  it('removes a row whose file is already gone and old temporary files only', () => {
    db.insert(schema.emojiAssets).values({ id: idOf(1), createdAt: 1, releasedAt: OLD }).run();
    const stale = path.join(emojiAssetDir(), `${idOf(2)}.webp.a.tmp`);
    const fresh = path.join(emojiAssetDir(), `${idOf(3)}.webp.b.tmp`);
    fs.writeFileSync(stale, Buffer.alloc(4));
    fs.writeFileSync(fresh, Buffer.alloc(4));
    fs.utimesSync(stale, new Date(0), new Date(0));
    fs.utimesSync(fresh, new Date(NOW), new Date(NOW));
    const result = cleanupUnusedEmojiAssets(false, NOW);
    expect(result).toEqual({ deletedFiles: 1, freedBytes: 4, errors: [] });
    expect(db.select().from(schema.emojiAssets).all()).toEqual([]);
    expect(fs.existsSync(stale)).toBe(false);
    expect(fs.existsSync(fresh)).toBe(true);
  });
});

it('preserves the original release timestamp when released repeatedly', () => {
  addAsset(idOf(1), OLD);
  releaseIfUnused(idOf(1));
  expect(db.select().from(schema.emojiAssets).get()?.releasedAt).toBe(OLD);
});

it('rolls back the release timestamp when the transaction fails', () => {
  db.insert(schema.emojiAssets).values({ id: idOf(1), createdAt: 1 }).run();
  db.insert(schema.spaceEmojis).values({ id: 'emoji', spaceId: 'space', assetId: idOf(1), name: 'Kept', createdAt: 1 }).run();
  expect(() => db.transaction(tx => {
    tx.delete(schema.spaceEmojis).run();
    releaseIfUnused(idOf(1), tx);
    expect(tx.select().from(schema.emojiAssets).get()?.releasedAt).not.toBeNull();
    throw new Error('rollback');
  })).toThrow('rollback');
  expect(db.select().from(schema.emojiAssets).get()?.releasedAt).toBeNull();
  expect(db.select().from(schema.spaceEmojis).all()).toHaveLength(1);
});
