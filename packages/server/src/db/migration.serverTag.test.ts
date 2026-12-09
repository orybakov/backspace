import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const migrationsFolder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../drizzle');

describe('space server tag migration', () => {
  it('upgrades a journaled legacy database without changing existing spaces and preserves tags on reopen', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backspace-server-tag-'));
    const legacy = path.join(dir, 'legacy');
    const filename = path.join(dir, 'db.sqlite');
    let db = new Database(filename);
    try {
      fs.mkdirSync(path.join(legacy, 'meta'), { recursive: true });
      const journal = JSON.parse(fs.readFileSync(path.join(migrationsFolder, 'meta/_journal.json'), 'utf8'));
      const index = journal.entries.findIndex((entry: { tag: string }) => /^\d{4}_space_server_tag$/.test(entry.tag));
      expect(index).toBeGreaterThan(0);
      journal.entries = journal.entries.slice(0, index);
      fs.writeFileSync(path.join(legacy, 'meta/_journal.json'), JSON.stringify(journal));
      for (const entry of journal.entries) {
        fs.copyFileSync(path.join(migrationsFolder, `${entry.tag}.sql`), path.join(legacy, `${entry.tag}.sql`));
      }
      migrate(drizzle(db), { migrationsFolder: legacy });
      db.prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)').run('owner', 'owner', 'x', 1);
      db.prepare('INSERT INTO spaces (id, name, owner_id, owner_title, created_at) VALUES (?, ?, ?, ?, ?)').run('space', 'Space', 'owner', 'Captain', 1);
      migrate(drizzle(db), { migrationsFolder });
      expect(db.prepare('SELECT name, owner_id, owner_title, server_tag FROM spaces').get()).toEqual({ name: 'Space', owner_id: 'owner', owner_title: 'Captain', server_tag: null });
      const tag = JSON.stringify({ text: 'TEST', badge: 'star', color: 'sky' });
      db.prepare('UPDATE spaces SET server_tag = ? WHERE id = ?').run(tag, 'space');
      db.close();
      db = new Database(filename);
      migrate(drizzle(db), { migrationsFolder });
      expect(db.prepare('SELECT server_tag FROM spaces').get()).toEqual({ server_tag: tag });
    } finally {
      db.close();
      fs.rmSync(dir, { recursive: true });
    }
  });
});
