import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import * as schema from './schema.js';

const migrationsFolder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../drizzle');
let testDb: ReturnType<typeof drizzle<typeof schema>>;
vi.mock('./index.js', () => ({ getDb: () => testDb, schema }));
vi.mock('../ws/replicaPresence.js', () => ({ forgetReplicaProjection: vi.fn() }));

describe('cosmetic entitlements migration', () => {
  it('upgrades from 0038 without changing profile data, and keeps unique active grants and revoked history', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backspace-cosmetic-entitlements-'));
    const legacy = path.join(dir, 'legacy');
    const filename = path.join(dir, 'db.sqlite');
    let db = new Database(filename);
    try {
      fs.mkdirSync(path.join(legacy, 'meta'), { recursive: true });
      const journal = JSON.parse(fs.readFileSync(path.join(migrationsFolder, 'meta/_journal.json'), 'utf8'));
      const index = journal.entries.findIndex((entry: { tag: string }) => entry.tag === '0039_cosmetic_entitlements');
      expect(index).toBeGreaterThan(0);
      expect(journal.entries[index - 1].tag).toBe('0038_contact_aliases');
      journal.entries = journal.entries.slice(0, index);
      fs.writeFileSync(path.join(legacy, 'meta/_journal.json'), JSON.stringify(journal));
      for (const entry of journal.entries) {
        fs.copyFileSync(path.join(migrationsFolder, `${entry.tag}.sql`), path.join(legacy, `${entry.tag}.sql`));
      }
      migrate(drizzle(db), { migrationsFolder: legacy });
      const cosmetics = JSON.stringify({ frame: 'observatory', cardFrom: '#010203', cardTo: '#040506' });
      db.prepare('INSERT INTO users (id, username, password_hash, created_at, cosmetics, avatar, banner, auto_collect_games) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run('u1', 'alice', 'x', 1, cosmetics, 'avatar.png', 'banner.png', 1);
      db.prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)').run('u2', 'bob', 'x', 2);
      const before = db.prepare('SELECT *, NULL AS founder_number FROM users ORDER BY id').all();

      migrate(drizzle(db), { migrationsFolder });
      expect(db.prepare('SELECT * FROM users ORDER BY id').all()).toEqual(before);
      expect(db.prepare('SELECT * FROM cosmetic_entitlements').all()).toEqual([]);
      const insert = db.prepare('INSERT INTO cosmetic_entitlements (id, subject_id, item_key, source, granted_at) VALUES (?, ?, ?, ?, ?)');
      insert.run('g1', 'u1', 'frame:observatory', 'legacy_equipped', 1);
      expect(() => insert.run('g2', 'u1', 'frame:observatory', 'free_claim', 2)).toThrow(/UNIQUE/);
      db.prepare('UPDATE cosmetic_entitlements SET revoked_at = ? WHERE id = ?').run(2, 'g1');
      insert.run('g2', 'u1', 'frame:observatory', 'free_claim', 3);
      insert.run('g3', 'u2', 'frame:observatory', 'grant', 3);
      db.prepare("INSERT INTO cosmetic_entitlements VALUES ('g4', 'space', 'u1', 'frame:observatory', 'grant', 3, NULL)").run();
      const grants = db.prepare('SELECT * FROM cosmetic_entitlements ORDER BY id').all();
      expect(grants).toEqual([
        { id: 'g1', subject_type: 'user', subject_id: 'u1', item_key: 'frame:observatory', source: 'legacy_equipped', granted_at: 1, revoked_at: 2 },
        { id: 'g2', subject_type: 'user', subject_id: 'u1', item_key: 'frame:observatory', source: 'free_claim', granted_at: 3, revoked_at: null },
        { id: 'g3', subject_type: 'user', subject_id: 'u2', item_key: 'frame:observatory', source: 'grant', granted_at: 3, revoked_at: null },
        { id: 'g4', subject_type: 'space', subject_id: 'u1', item_key: 'frame:observatory', source: 'grant', granted_at: 3, revoked_at: null },
      ]);
      db.close();
      db = new Database(filename);
      migrate(drizzle(db), { migrationsFolder });
      expect(db.prepare('SELECT * FROM cosmetic_entitlements ORDER BY id').all()).toEqual(grants);
      expect(db.prepare('SELECT * FROM users ORDER BY id').all()).toEqual(before);
    } finally {
      db.close();
      fs.rmSync(dir, { recursive: true });
    }
  });

  it('tombstones both active and revoked user grants but not other subjects', async () => {
    const db = new Database(':memory:');
    try {
      migrate(drizzle(db), { migrationsFolder });
      testDb = drizzle(db, { schema });
      testDb.insert(schema.users).values([
        { id: 'u1', username: 'alice', passwordHash: 'x', createdAt: 1 },
        { id: 'u2', username: 'bob', passwordHash: 'x', createdAt: 2 },
      ]).run();
      testDb.insert(schema.cosmeticEntitlements).values([
        { id: 'g1', subjectId: 'u1', itemKey: 'frame:observatory', source: 'grant', grantedAt: 1, revokedAt: 2 },
        { id: 'g2', subjectId: 'u1', itemKey: 'frame:observatory', source: 'free_claim', grantedAt: 3 },
        { id: 'g3', subjectId: 'u2', itemKey: 'frame:observatory', source: 'free_claim', grantedAt: 3 },
        { id: 'g4', subjectType: 'space', subjectId: 'u1', itemKey: 'frame:observatory', source: 'grant', grantedAt: 3 },
      ]).run();
      const { tombstoneUser } = await import('../utils/userDeletion.js');
      tombstoneUser('u1', { purgeContent: false });
      expect(db.prepare('SELECT id FROM cosmetic_entitlements ORDER BY id').all()).toEqual([{ id: 'g3' }, { id: 'g4' }]);
      expect(db.prepare("SELECT is_deleted FROM users WHERE id = 'u1'").get()).toEqual({ is_deleted: 1 });
    } finally {
      db.close();
    }
  });
});
