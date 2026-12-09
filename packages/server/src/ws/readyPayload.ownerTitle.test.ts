import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from '../db/schema.js';
import { setWorkerId } from '../utils/snowflake.js';
import type { SpaceWithChannelsAndMembers } from '@backspace/shared';

setWorkerId(1);

const __dirname = path.dirname(fileURLToPath(import.meta.url));

type TestDb = ReturnType<typeof drizzle<typeof schema>>;

let testDb: TestDb;

vi.mock('../db/index.js', () => ({
  getDb: () => testDb,
  schema,
}));

function applyMigrations(db: Database.Database): void {
  const migrationsDir = path.resolve(__dirname, '../../drizzle');
  const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();
  for (const f of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, f), 'utf8');
    for (const stmt of sql.split(/-->\s*statement-breakpoint/)) {
      const clean = stmt.trim();
      if (clean) db.exec(clean);
    }
  }
}

const OWNER_ID = 'owner';
const now = 1_700_000_000_000;

function seedSpace(spaceId: string, ownerTitle: string | null): void {
  testDb.insert(schema.spaces).values({
    id: spaceId,
    name: `Space ${spaceId}`,
    ownerId: OWNER_ID,
    ownerTitle,
    inviteCode: `inv-${spaceId}`,
    visibility: 'public',
    createdAt: now,
  }).run();
  testDb.insert(schema.spaceMembers).values({ spaceId, userId: OWNER_ID, joinedAt: now }).run();
}

interface ReadyMessage {
  type: string;
  spaces: SpaceWithChannelsAndMembers[];
}

beforeEach(() => {
  const sqlite = new Database(':memory:');
  testDb = drizzle(sqlite, { schema });
  applyMigrations(sqlite);
  testDb.insert(schema.users).values({
    id: OWNER_ID,
    username: OWNER_ID,
    passwordHash: 'x',
    homeUserId: OWNER_ID,
    homeInstance: null,
    createdAt: now,
  }).run();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ready payload ownerTitle projection', () => {
  it('carries the stored title, and an explicit null for the default heading', async () => {
    const { buildReadyPayload } = await import('./handler.js');
    seedSpace('sp-titled', 'Captain');
    seedSpace('sp-default', null);

    // Serialized as the socket sends it: a client tells a host that keeps
    // titles from an older one by whether the field is present at all.
    const message = JSON.parse(JSON.stringify({ type: 'ready', ...buildReadyPayload(OWNER_ID) })) as ReadyMessage;
    const titled = message.spaces.find(s => s.id === 'sp-titled');
    const plain = message.spaces.find(s => s.id === 'sp-default');
    expect(titled?.ownerTitle).toBe('Captain');
    expect(plain && 'ownerTitle' in plain).toBe(true);
    expect(plain?.ownerTitle).toBeNull();
  });
});

it('projects emoji tokens and an explicit empty list in ready', async () => {
  const { buildReadyPayload } = await import('./handler.js');
  const { emojiTokenFor } = await import('../utils/emojiAssets.js');
  seedSpace('with-emoji', null);
  seedSpace('empty', null);
  const assetId = 'a'.repeat(64);
  testDb.insert(schema.emojiAssets).values({ id: assetId, createdAt: now }).run();
  testDb.insert(schema.spaceEmojis).values({ id: 'emoji', spaceId: 'with-emoji', name: 'Happy', assetId, createdAt: now }).run();
  const ready = JSON.parse(JSON.stringify(buildReadyPayload(OWNER_ID))) as ReadyMessage;
  expect(ready.spaces.find(s => s.id === 'with-emoji')?.emojis).toEqual([expect.objectContaining({ name: 'Happy', assetId, token: emojiTokenFor('Happy', assetId) })]);
  expect(ready.spaces.find(s => s.id === 'empty')?.emojis).toEqual([]);
});

it('projects sticker tokens and an explicit empty list in ready', async () => {
  const { buildReadyPayload } = await import('./handler.js');
  const { tokenFor } = await import('../utils/stickerAssets.js');
  seedSpace('with-sticker', null);
  seedSpace('empty', null);
  const assetId = 'a'.repeat(64);
  testDb.insert(schema.stickerAssets).values({ id: assetId, createdAt: now }).run();
  testDb.insert(schema.spaceStickers).values({ id: 'sticker', spaceId: 'with-sticker', name: 'Happy', assetId, createdAt: now }).run();
  const ready = JSON.parse(JSON.stringify(buildReadyPayload(OWNER_ID))) as ReadyMessage;
  expect(ready.spaces.find(s => s.id === 'with-sticker')?.stickers).toEqual([expect.objectContaining({ name: 'Happy', assetId, token: tokenFor(assetId) })]);
  expect(ready.spaces.find(s => s.id === 'empty')?.stickers).toEqual([]);
});
