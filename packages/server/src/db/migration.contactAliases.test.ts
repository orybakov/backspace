import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));

describe('contact aliases migration', () => {
  it('upgrades the previous production journal without changing existing data or schemas', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backspace-contact-aliases-'));
    const legacy = path.join(dir, 'legacy');
    const db = new Database(':memory:');
    try {
      db.pragma('foreign_keys = ON');
      fs.mkdirSync(path.join(legacy, 'meta'), { recursive: true });
      const journal = JSON.parse(fs.readFileSync(path.join(migrationsFolder, 'meta/_journal.json'), 'utf8'));
      const index = journal.entries.findIndex((entry: { tag: string }) => entry.tag === '0038_contact_aliases');
      expect(index).toBeGreaterThan(0);
      expect(journal.entries[index - 1].tag).toBe('0037_auto_collect_games');
      const upTo0038 = path.join(dir, 'upTo0038');
      for (const [folder, end] of [[legacy, index], [upTo0038, index + 1]] as const) {
        const entries = journal.entries.slice(0, end);
        fs.mkdirSync(path.join(folder, 'meta'), { recursive: true });
        fs.writeFileSync(path.join(folder, 'meta/_journal.json'), JSON.stringify({ ...journal, entries }));
        for (const entry of entries) {
          fs.copyFileSync(path.join(migrationsFolder, `${entry.tag}.sql`), path.join(folder, `${entry.tag}.sql`));
        }
      }
      migrate(drizzle(db), { migrationsFolder: legacy });
      db.prepare('INSERT INTO users (id, username, display_name, password_hash, created_at, auto_collect_games) VALUES (?, ?, ?, ?, ?, ?)').run('alice', 'alice', 'Alice', 'x', 1, 0);
      db.prepare('INSERT INTO users (id, username, password_hash, home_instance, home_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').run('stub', 'remote@example.test', '!federation-replicated', 'example.test', 'remote', 2);
      db.prepare('INSERT INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?)').run('alice', 'stub', 3);
      db.prepare('INSERT INTO spaces (id, name, owner_id, created_at) VALUES (?, ?, ?, ?)').run('space', 'Space', 'alice', 4);
      db.prepare('INSERT OR REPLACE INTO instance_settings (id, instance_name, updated_at) VALUES (1, ?, ?)').run('Legacy instance', 5);
      const oldSchema = db.prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all() as { type: string; name: string; sql: string }[];
      const oldData = oldSchema.filter(row => row.type === 'table' && row.name !== '__drizzle_migrations').map(row => ({ name: row.name, rows: db.prepare(`SELECT * FROM \"${row.name}\"`).all() }));
      migrate(drizzle(db), { migrationsFolder: upTo0038 });
      expect(db.prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND tbl_name <> 'contact_aliases' ORDER BY name").all()).toEqual(oldSchema);
      for (const table of oldData) {
        expect(db.prepare(`SELECT * FROM \"${table.name}\"`).all(), table.name).toEqual(table.rows);
      }
      expect(db.prepare('SELECT * FROM contact_aliases').all()).toEqual([]);
      db.prepare('INSERT INTO contact_aliases (owner_id, target_id, alias) VALUES (?, ?, ?)').run('alice', 'stub', 'Kai');
      migrate(drizzle(db), { migrationsFolder: upTo0038 });
      expect(db.prepare('SELECT * FROM contact_aliases').all()).toEqual([{ owner_id: 'alice', target_id: 'stub', alias: 'Kai' }]);
      expect(db.pragma('foreign_key_check')).toEqual([]);
    } finally {
      db.close();
      fs.rmSync(dir, { recursive: true });
    }
  });
});
